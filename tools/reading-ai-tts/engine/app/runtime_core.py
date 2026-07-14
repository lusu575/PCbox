from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
import wave
from contextlib import contextmanager
from dataclasses import dataclass
from itertools import islice
from pathlib import Path
from typing import Any, Callable, Iterator


class AuthenticationError(PermissionError):
    """Raised when a protected endpoint receives no valid bearer token."""


def derive_legado_link_token(token: str) -> str:
    normalized = (token or "").strip()
    if not normalized:
        raise ValueError("A non-empty access token is required")
    digest = hmac.new(
        normalized.encode("utf-8"),
        b"pcbox-legado-link-v1",
        hashlib.sha256,
    ).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")


class BearerTokenAuth:
    def __init__(self, token: str) -> None:
        normalized = (token or "").strip()
        if not normalized:
            raise ValueError("A non-empty access token is required")
        self._expected = f"Bearer {normalized}"
        self._expected_legado_link = derive_legado_link_token(normalized)

    def require(self, authorization: str | None, **_: Any) -> None:
        candidate = (authorization or "").strip()
        if not secrets.compare_digest(candidate, self._expected):
            raise AuthenticationError("Missing or invalid bearer token")

    def require_legado_link(self, link_token: str | None) -> None:
        candidate = (link_token or "").strip()
        if not secrets.compare_digest(candidate, self._expected_legado_link):
            raise AuthenticationError("Missing or invalid Legado link token")


class PrecacheValidationError(ValueError):
    status_code = 422


@dataclass(frozen=True)
class PrecachePlan:
    limit: int
    max_chunk_chars: int
    chunks: tuple[str, ...]


def _strict_int(value: object, field: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise PrecacheValidationError(f"{field} must be an integer")
    return value


def iter_precache_text(text: str, max_chunk_chars: int) -> Iterator[str]:
    if max_chunk_chars <= 0:
        raise PrecacheValidationError("maxChunkChars must be positive")
    punctuation = "。！？!?；;，,"
    for paragraph_match in re.finditer(r"[^\r\n]+", text or ""):
        paragraph = paragraph_match.group(0).strip()
        while paragraph:
            if len(paragraph) <= max_chunk_chars:
                yield paragraph
                break
            lower = max(1, min(60, max_chunk_chars // 2))
            cut = -1
            for mark in punctuation:
                cut = max(cut, paragraph.rfind(mark, lower, max_chunk_chars))
            take = cut + 1 if cut >= lower else max_chunk_chars
            if take <= 0:
                raise RuntimeError("precache splitter did not advance")
            yield paragraph[:take]
            next_paragraph = paragraph[take:]
            if len(next_paragraph) >= len(paragraph):
                raise RuntimeError("precache splitter did not advance")
            paragraph = next_paragraph


def split_precache_text(text: str, max_chunk_chars: int) -> list[str]:
    """Compatibility wrapper for callers that explicitly need all chunks."""
    return list(iter_precache_text(text, max_chunk_chars))


@dataclass(frozen=True)
class PrecachePolicy:
    max_chars: int
    max_total_text_chars: int
    max_request_body_bytes: int

    def plan(
        self,
        text: str,
        *,
        limit: object,
        max_chunk_chars: object,
        request_body_bytes: int,
    ) -> PrecachePlan:
        parsed_limit = _strict_int(limit, "limit")
        parsed_chunk_chars = _strict_int(max_chunk_chars, "maxChunkChars")
        if not 1 <= parsed_limit <= 200:
            raise PrecacheValidationError("limit must be between 1 and 200")
        if not 60 <= parsed_chunk_chars <= self.max_chars:
            raise PrecacheValidationError(
                f"maxChunkChars must be between 60 and {self.max_chars}"
            )
        if request_body_bytes < 0 or request_body_bytes > self.max_request_body_bytes:
            raise PrecacheValidationError("request body is too large")
        if len(text or "") > self.max_total_text_chars:
            raise PrecacheValidationError("precache text is too long")
        chunks = tuple(islice(iter_precache_text(text, parsed_chunk_chars), parsed_limit))
        return PrecachePlan(parsed_limit, parsed_chunk_chars, chunks)


@dataclass(frozen=True)
class GenerationSnapshot:
    model_fingerprint: str
    voice_fingerprint: str
    pipeline_fingerprint: str
    voice_path: Path
    speed: float
    diffusion_steps: int
    cfg_rate: float
    segment_tokens: int
    do_sample: bool
    use_emotion_text: bool

    def _audio_payload(self, text: str) -> dict[str, Any]:
        return {
            "text": text,
            "modelFingerprint": self.model_fingerprint,
            "voiceFingerprint": self.voice_fingerprint,
            "pipelineFingerprint": self.pipeline_fingerprint,
            "voicePath": str(self.voice_path.resolve()),
            "speed": self.speed,
            "diffusionSteps": self.diffusion_steps,
            "cfgRate": self.cfg_rate,
            "segmentTokens": self.segment_tokens,
            "doSample": self.do_sample,
            "useEmotionText": self.use_emotion_text,
        }

    def cache_digest(self, text: str) -> str:
        encoded = json.dumps(
            self._audio_payload(text), ensure_ascii=False, sort_keys=True, separators=(",", ":")
        ).encode("utf-8")
        return hashlib.sha256(encoded).hexdigest()

    def execution_parameters(self, *, text: str, output_path: Path) -> dict[str, Any]:
        return {
            "voice_path": self.voice_path,
            "output_path": output_path,
            "text": text,
            "speed": self.speed,
            "diffusion_steps": self.diffusion_steps,
            "cfg_rate": self.cfg_rate,
            "segment_tokens": self.segment_tokens,
            "do_sample": self.do_sample,
            "use_emotion_text": self.use_emotion_text,
        }


class QueueFullError(RuntimeError):
    status_code = 429


class GenerationTask:
    def __init__(
        self,
        digest: str,
        on_terminal: Callable[["GenerationTask"], None] | None = None,
    ) -> None:
        self.digest = digest
        self.created_at = time.perf_counter()
        self._condition = threading.Condition()
        self._chunks: list[bytes] = []
        self._done = False
        self._result_path: Path | None = None
        self._error: BaseException | None = None
        self._on_terminal = on_terminal
        self._terminal_notified = False

    @property
    def done(self) -> bool:
        with self._condition:
            return self._done

    @property
    def succeeded(self) -> bool:
        with self._condition:
            return self._done and self._error is None and self._result_path is not None

    @property
    def error(self) -> BaseException | None:
        with self._condition:
            return self._error

    def publish(self, chunk: bytes) -> None:
        if not chunk:
            return
        with self._condition:
            if self._done:
                raise RuntimeError("cannot publish to a completed generation task")
            self._chunks.append(bytes(chunk))
            self._condition.notify_all()

    def _finish(self, *, path: Path | None, error: BaseException | None) -> None:
        callback: Callable[[GenerationTask], None] | None = None
        with self._condition:
            if self._done:
                return
            self._result_path = path
            self._error = error
            self._done = True
            self._condition.notify_all()
            if not self._terminal_notified:
                self._terminal_notified = True
                callback = self._on_terminal
        if callback is not None:
            callback(self)

    def complete(self, path: Path) -> None:
        self._finish(path=Path(path), error=None)

    def fail(self, error: BaseException) -> None:
        self._finish(path=None, error=error)

    def wait_for_first_chunk(self, timeout: float | None = None) -> bool:
        deadline = None if timeout is None else time.monotonic() + timeout
        with self._condition:
            while not self._chunks and not self._done:
                remaining = None if deadline is None else deadline - time.monotonic()
                if remaining is not None and remaining <= 0:
                    return False
                self._condition.wait(remaining)
            if self._error is not None and not self._chunks:
                raise self._error
            return bool(self._chunks)

    def iter_chunks(self, start_index: int = 0) -> Iterator[bytes]:
        index = start_index
        while True:
            with self._condition:
                while index >= len(self._chunks) and not self._done:
                    self._condition.wait()
                if index < len(self._chunks):
                    chunk = self._chunks[index]
                    index += 1
                elif self._error is not None:
                    raise self._error
                else:
                    return
            yield chunk

    def chunks_from(self, start_index: int) -> tuple[list[bytes], int, bool, BaseException | None]:
        with self._condition:
            chunks = list(self._chunks[start_index:])
            return chunks, len(self._chunks), self._done, self._error

    def result(self, timeout: float | None = None) -> Path:
        deadline = None if timeout is None else time.monotonic() + timeout
        with self._condition:
            while not self._done:
                remaining = None if deadline is None else deadline - time.monotonic()
                if remaining is not None and remaining <= 0:
                    raise TimeoutError("generation task timed out")
                self._condition.wait(remaining)
            if self._error is not None:
                raise self._error
            if self._result_path is None:
                raise RuntimeError("generation task completed without a result")
            return self._result_path


class CanonicalTaskCoordinator:
    def __init__(self, capacity: int) -> None:
        if capacity < 1:
            raise ValueError("capacity must be positive")
        self.capacity = capacity
        self._lock = threading.Lock()
        self._tasks: dict[str, GenerationTask] = {}

    @property
    def task_count(self) -> int:
        with self._lock:
            return len(self._tasks)

    def _task_finished(self, task: GenerationTask) -> None:
        with self._lock:
            if self._tasks.get(task.digest) is task:
                self._tasks.pop(task.digest, None)

    def acquire(self, digest: str) -> tuple[GenerationTask, bool]:
        with self._lock:
            existing = self._tasks.get(digest)
            if existing is not None and not existing.done:
                return existing, False
            if existing is not None:
                self._tasks.pop(digest, None)
            if len(self._tasks) >= self.capacity:
                raise QueueFullError("generation queue is full")
            task = GenerationTask(digest, self._task_finished)
            self._tasks[digest] = task
            return task, True


def is_valid_wav(path: Path, *, sample_rate: int = 22_050) -> bool:
    try:
        if not path.is_file() or path.stat().st_size <= 44:
            return False
        with wave.open(str(path), "rb") as source:
            return (
                source.getnchannels() == 1
                and source.getsampwidth() == 2
                and source.getframerate() == sample_rate
                and source.getnframes() > 0
                and source.getcomptype() == "NONE"
            )
    except (OSError, EOFError, wave.Error):
        return False


class CacheStore:
    def __init__(self, root: Path, max_bytes: int | None = None) -> None:
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.max_bytes = max_bytes
        self._lock = threading.RLock()
        self._entries: dict[str, tuple[int, float]] = {}
        self._readers: dict[str, int] = {}
        self._pending_delete: set[str] = set()
        self._scan_once()

    def _scan_once(self) -> None:
        with self._lock:
            for path in self.root.glob("*.wav"):
                digest = path.stem
                if len(digest) != 64 or not is_valid_wav(path):
                    continue
                stat = path.stat()
                self._entries[digest] = (stat.st_size, stat.st_mtime)

    def path_for(self, digest: str) -> Path:
        if not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise ValueError("invalid cache digest")
        return self.root / f"{digest}.wav"

    def get(self, digest: str) -> Path | None:
        with self._lock:
            return self._get_locked(digest)

    def _get_locked(self, digest: str) -> Path | None:
        """Return a valid entry while the caller holds ``_lock``."""
        path = self.path_for(digest)
        if digest in self._pending_delete:
            return None
        if not is_valid_wav(path):
            self._entries.pop(digest, None)
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
            return None
        stat = path.stat()
        self._entries[digest] = (stat.st_size, time.time())
        return path

    @contextmanager
    def lease(self, digest: str) -> Iterator[Path | None]:
        with self._lock:
            path = self._get_locked(digest)
            if path is not None:
                self._readers[digest] = self._readers.get(digest, 0) + 1
        if path is None:
            yield None
            return
        try:
            yield path
        finally:
            should_delete = False
            with self._lock:
                remaining = self._readers.get(digest, 1) - 1
                if remaining <= 0:
                    self._readers.pop(digest, None)
                    should_delete = digest in self._pending_delete
                else:
                    self._readers[digest] = remaining
            if should_delete:
                deleted = False
                try:
                    path.unlink(missing_ok=True)
                    deleted = True
                except OSError:
                    pass
                if deleted:
                    with self._lock:
                        self._pending_delete.discard(digest)

    def commit(self, digest: str, temporary_path: Path) -> Path:
        if not is_valid_wav(temporary_path):
            raise ValueError("cannot commit an invalid WAV")
        target = self.path_for(digest)
        with self._lock:
            os.replace(temporary_path, target)
            stat = target.stat()
            self._entries[digest] = (stat.st_size, time.time())
        self.prune_if_needed()
        return target

    def clear(self) -> int:
        removed = 0
        with self._lock:
            for digest in list(self._entries):
                if self._readers.get(digest, 0) > 0:
                    self._pending_delete.add(digest)
                    self._entries.pop(digest, None)
                    continue
                try:
                    self.path_for(digest).unlink(missing_ok=True)
                    removed += 1
                except OSError:
                    continue
                self._entries.pop(digest, None)
        return removed

    def prune_if_needed(self) -> int:
        if self.max_bytes is None:
            return 0
        removed = 0
        with self._lock:
            total = sum(size for size, _ in self._entries.values())
            if total <= self.max_bytes:
                return 0
            target = int(self.max_bytes * 0.9)
            for digest, (size, _) in sorted(self._entries.items(), key=lambda item: item[1][1]):
                if total <= target:
                    break
                if self._readers.get(digest, 0) > 0:
                    continue
                try:
                    self.path_for(digest).unlink(missing_ok=True)
                except OSError:
                    continue
                self._entries.pop(digest, None)
                total -= size
                removed += 1
        return removed

    def summary(self) -> dict[str, Any]:
        with self._lock:
            total = sum(size for size, _ in self._entries.values())
            return {
                "files": len(self._entries),
                "bytes": total,
                "gigabytes": round(total / 1024**3, 2),
                "limitGigabytes": (
                    round(self.max_bytes / 1024**3, 1) if self.max_bytes is not None else None
                ),
            }


def file_fingerprint(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while True:
            chunk = source.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def model_directory_fingerprint(path: Path) -> str:
    records: list[str] = []
    for item in sorted(candidate for candidate in path.rglob("*") if candidate.is_file()):
        stat = item.stat()
        records.append(f"{item.relative_to(path)}:{stat.st_size}:{stat.st_mtime_ns}")
    return hashlib.sha256("\n".join(records).encode("utf-8")).hexdigest()


def atomic_write_text(path: Path, value: str, *, encoding: str = "utf-8") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{os.getpid()}.{threading.get_ident()}.tmp")
    temporary.write_text(value, encoding=encoding)
    os.replace(temporary, path)


def atomic_write_json(path: Path, value: object) -> None:
    atomic_write_text(path, json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
