from __future__ import annotations

import queue
import shutil
import struct
import threading
import time
import uuid
import wave
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Iterator

import librosa
import numpy as np

if __package__:
    from .runtime_core import (
        CacheStore,
        CanonicalTaskCoordinator,
        GenerationSnapshot,
        GenerationTask,
        QueueFullError,
    )
    from .text_utils import ordered_transform_pipeline
else:
    from runtime_core import (  # type: ignore[no-redef]
        CacheStore,
        CanonicalTaskCoordinator,
        GenerationSnapshot,
        GenerationTask,
        QueueFullError,
    )
    from text_utils import ordered_transform_pipeline  # type: ignore[no-redef]


@dataclass(frozen=True)
class GenerationHandle:
    text: str
    snapshot: GenerationSnapshot
    digest: str
    task: GenerationTask | None
    cached_path: Path | None
    is_owner: bool


@dataclass(frozen=True)
class _GenerationJob:
    text: str
    snapshot: GenerationSnapshot
    digest: str
    task: GenerationTask


def pcm_bytes(chunk: Any, speed: float) -> bytes:
    if hasattr(chunk, "detach"):
        values = chunk.detach().cpu().numpy()
    else:
        values = np.asarray(chunk)
    values = values.reshape(-1).astype(np.float32)
    if values.size == 0:
        return b""
    peak = float(np.max(np.abs(values)))
    if 0.0 < peak <= 1.5:
        values = values * 32767.0
    if abs(speed - 1.0) >= 0.01 and values.size > 1:
        try:
            values = librosa.effects.time_stretch(values, rate=speed)
        except (ValueError, TypeError):
            target_size = max(1, int(round(values.size / speed)))
            positions = np.linspace(0, values.size - 1, target_size)
            values = np.interp(positions, np.arange(values.size), values).astype(np.float32)
    return np.clip(values, -32767.0, 32767.0).astype("<i2").tobytes()


def wav_stream_header(sample_rate: int) -> bytes:
    channels = 1
    bits_per_sample = 16
    block_align = channels * bits_per_sample // 8
    byte_rate = sample_rate * block_align
    data_size = 0x7FFFF000
    return struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        data_size + 36,
        b"WAVE",
        b"fmt ",
        16,
        1,
        channels,
        sample_rate,
        byte_rate,
        block_align,
        bits_per_sample,
        b"data",
        data_size,
    )


class GenerationService:
    """Single-model worker, bounded canonical task queue, and ordered audio pipeline."""

    def __init__(
        self,
        *,
        cache: CacheStore,
        work_dir: Path,
        capacity: int,
        first_audio_timeout: float,
        sample_rate: int,
        load_tts: Callable[[], Any],
        on_model_success: Callable[[], None] | None = None,
    ) -> None:
        self.cache = cache
        self.work_dir = Path(work_dir)
        self.capacity = capacity
        self.first_audio_timeout = first_audio_timeout
        self.sample_rate = sample_rate
        self._load_tts = load_tts
        self._on_model_success = on_model_success
        self._coordinator = CanonicalTaskCoordinator(capacity=capacity)
        self._queue: queue.Queue[_GenerationJob | None] = queue.Queue(maxsize=capacity)
        self._worker_lock = threading.Lock()
        self._worker_stop = threading.Event()
        self._worker: threading.Thread | None = None
        self._stats_lock = threading.Lock()
        self._stats: dict[str, Any] = {
            "active": False,
            "waiting": 0,
            "generatedCount": 0,
            "cacheHitCount": 0,
            "lastGenerationSeconds": None,
            "lastFirstAudioSeconds": None,
            "lastAudioSeconds": None,
            "lastRealtimeFactor": None,
            "lastQueueWaitSeconds": None,
            "lastTextChars": 0,
            "lastError": None,
        }

    @property
    def task_count(self) -> int:
        return self._coordinator.task_count

    @property
    def pending_count(self) -> int:
        return self._queue.qsize()

    def stats_snapshot(self) -> dict[str, Any]:
        with self._stats_lock:
            result = dict(self._stats)
        result["waiting"] = max(0, self.task_count - int(bool(result.get("active"))))
        return result

    def start(self) -> None:
        with self._worker_lock:
            if self._worker is not None and self._worker.is_alive():
                return
            self._worker_stop.clear()
            self._worker = threading.Thread(
                target=self._worker_main,
                daemon=True,
                name="reading-tts-model-worker",
            )
            self._worker.start()

    def stop(self) -> None:
        self._worker_stop.set()
        while True:
            try:
                queued = self._queue.get_nowait()
            except queue.Empty:
                break
            try:
                if queued is not None:
                    queued.task.fail(RuntimeError("TTS service is shutting down"))
            finally:
                self._queue.task_done()
        thread = self._worker
        if thread is None or not thread.is_alive():
            self._worker = None
            return
        self._queue.put_nowait(None)
        thread.join(timeout=2.0)
        if not thread.is_alive():
            self._worker = None

    def request(self, text: str, snapshot: GenerationSnapshot) -> GenerationHandle:
        digest = snapshot.cache_digest(text)
        cached_path = self.cache.get(digest)
        if cached_path is not None:
            self._record_cache_hit(len(text))
            return GenerationHandle(text, snapshot, digest, None, cached_path, False)

        self.start()
        task, is_owner = self._coordinator.acquire(digest)
        if is_owner:
            cached_path = self.cache.get(digest)
            if cached_path is not None:
                task.complete(cached_path)
                self._record_cache_hit(len(text))
                return GenerationHandle(text, snapshot, digest, task, cached_path, False)
            try:
                self._queue.put_nowait(_GenerationJob(text, snapshot, digest, task))
            except queue.Full as exc:
                error = QueueFullError("generation queue is full")
                task.fail(error)
                raise error from exc
        with self._stats_lock:
            self._stats["waiting"] = max(
                0,
                self.task_count - int(bool(self._stats["active"])),
            )
            self._stats["lastTextChars"] = len(text)
        return GenerationHandle(text, snapshot, digest, task, None, is_owner)

    def wait_for_first_audio(self, handle: GenerationHandle) -> None:
        if handle.cached_path is not None:
            return
        if handle.task is None:
            raise RuntimeError("Generation handle has neither cache nor task")
        available = handle.task.wait_for_first_chunk(self.first_audio_timeout)
        if not available:
            if handle.task.done:
                handle.task.result()
                raise RuntimeError("Generation completed without audio")
            raise TimeoutError("Timed out waiting for first audio")

    def task_wav_chunks(self, task: GenerationTask) -> Iterator[bytes]:
        yield wav_stream_header(self.sample_rate)
        yield from task.iter_chunks()

    @staticmethod
    def wav_file_chunks(path: Path, chunk_bytes: int = 16_384) -> Iterator[bytes]:
        with path.open("rb") as source:
            while True:
                chunk = source.read(chunk_bytes)
                if not chunk:
                    return
                yield chunk

    def render(self, text: str, snapshot: GenerationSnapshot) -> tuple[Path, bool]:
        handle = self.request(text, snapshot)
        if handle.cached_path is not None:
            return handle.cached_path, True
        if handle.task is None:
            raise RuntimeError("Generation task is missing")
        return handle.task.result(), False

    def _worker_main(self) -> None:
        while True:
            job = self._queue.get()
            try:
                if job is None:
                    return
                if self._worker_stop.is_set():
                    job.task.fail(RuntimeError("TTS service is shutting down"))
                else:
                    self._run_job(job)
            finally:
                self._queue.task_done()

    def _run_job(self, job: _GenerationJob) -> None:
        started = time.perf_counter()
        first_audio_at: float | None = None
        bytes_written = 0
        work_dir = self.work_dir / f"{job.digest}.{uuid.uuid4().hex}"
        temporary_wav = work_dir / "audio.wav"
        with self._stats_lock:
            self._stats["active"] = True
            self._stats["waiting"] = max(0, self.task_count - 1)
            self._stats["lastQueueWaitSeconds"] = round(started - job.task.created_at, 3)
            self._stats["lastTextChars"] = len(job.text)
            self._stats["lastError"] = None
        try:
            work_dir.mkdir(parents=True, exist_ok=False)
            tts = self._load_tts()
            inferred = (
                yielded[-1] if isinstance(yielded, tuple) and yielded else yielded
                for yielded in tts.infer(**self._infer_kwargs(job.snapshot, job.text))
            )
            with wave.open(str(temporary_wav), "wb") as output:
                output.setnchannels(1)
                output.setsampwidth(2)
                output.setframerate(self.sample_rate)
                with ThreadPoolExecutor(max_workers=1, thread_name_prefix="tts-audio") as executor:
                    transformed = ordered_transform_pipeline(
                        inferred,
                        lambda chunk: pcm_bytes(chunk, job.snapshot.speed),
                        executor,
                    )
                    for pcm in transformed:
                        if not pcm:
                            continue
                        output.writeframesraw(pcm)
                        bytes_written += len(pcm)
                        if first_audio_at is None:
                            first_audio_at = time.perf_counter()
                            with self._stats_lock:
                                self._stats["lastFirstAudioSeconds"] = round(
                                    first_audio_at - job.task.created_at,
                                    3,
                                )
                        job.task.publish(pcm)
            if bytes_written <= 0:
                raise RuntimeError("Model completed without producing audio")
            final_path = self.cache.commit(job.digest, temporary_wav)
            finished = time.perf_counter()
            audio_seconds = bytes_written / 2 / self.sample_rate
            with self._stats_lock:
                generation_seconds = finished - started
                self._stats["generatedCount"] += 1
                self._stats["lastGenerationSeconds"] = round(generation_seconds, 3)
                self._stats["lastFirstAudioSeconds"] = round(
                    (first_audio_at or finished) - job.task.created_at,
                    3,
                )
                self._stats["lastAudioSeconds"] = round(audio_seconds, 3)
                self._stats["lastRealtimeFactor"] = round(generation_seconds / audio_seconds, 3)
                self._stats["lastError"] = None
            if self._on_model_success is not None:
                self._on_model_success()
            job.task.complete(final_path)
        except BaseException as exc:
            with self._stats_lock:
                self._stats["lastError"] = str(exc)
            job.task.fail(exc)
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)
            with self._stats_lock:
                self._stats["active"] = False
                self._stats["waiting"] = max(0, self.task_count)

    @staticmethod
    def _infer_kwargs(snapshot: GenerationSnapshot, text: str) -> dict[str, Any]:
        kwargs: dict[str, Any] = {
            "spk_audio_prompt": str(snapshot.voice_path),
            "text": text,
            "output_path": None,
            "verbose": False,
            "max_text_tokens_per_segment": snapshot.segment_tokens,
            "interval_silence": 20,
            "num_beams": 1,
            "diffusion_steps": snapshot.diffusion_steps,
            "inference_cfg_rate": snapshot.cfg_rate,
            "do_sample": snapshot.do_sample,
            "stream_return": True,
        }
        if snapshot.use_emotion_text:
            kwargs.update(
                {
                    "use_emo_text": True,
                    "emo_text": "calm Chinese web novel narrator voice",
                    "emo_alpha": 0.45,
                }
            )
        return kwargs

    def _record_cache_hit(self, text_chars: int) -> None:
        with self._stats_lock:
            self._stats["cacheHitCount"] += 1
            self._stats["lastTextChars"] = text_chars
            self._stats["lastGenerationSeconds"] = 0.0
            self._stats["lastFirstAudioSeconds"] = 0.0
            self._stats["lastError"] = None
