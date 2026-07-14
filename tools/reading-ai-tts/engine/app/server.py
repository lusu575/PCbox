from __future__ import annotations

import json
import os
import sys
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Iterator

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

if __package__:
    from .generation_service import GenerationHandle, GenerationService
    from .model_runtime import auxiliary_model_paths, missing_model_files
    from .process_state import ProcessStateManager
    from .runtime_core import (
        AuthenticationError,
        BearerTokenAuth,
        CacheStore,
        GenerationSnapshot,
        GenerationTask,
        PrecachePolicy,
        QueueFullError,
        atomic_write_json,
        atomic_write_text,
        model_directory_fingerprint,
    )
    from .text_utils import clean_text as _clean_text
    from .text_utils import content_fingerprint as _content_fingerprint
    from .text_utils import extract_text_from_body as _extract_text_from_body
else:
    from generation_service import GenerationHandle, GenerationService  # type: ignore[no-redef]
    from model_runtime import auxiliary_model_paths, missing_model_files  # type: ignore[no-redef]
    from process_state import ProcessStateManager  # type: ignore[no-redef]
    from runtime_core import (  # type: ignore[no-redef]
        AuthenticationError,
        BearerTokenAuth,
        CacheStore,
        GenerationSnapshot,
        GenerationTask,
        PrecachePolicy,
        QueueFullError,
        atomic_write_json,
        atomic_write_text,
        model_directory_fingerprint,
    )
    from text_utils import clean_text as _clean_text  # type: ignore[no-redef]
    from text_utils import content_fingerprint as _content_fingerprint  # type: ignore[no-redef]
    from text_utils import extract_text_from_body as _extract_text_from_body  # type: ignore[no-redef]


TOOL_ROOT = Path(os.environ.get("READING_TTS_TOOL_ROOT", Path(__file__).resolve().parents[1])).resolve()
DATA_ROOT = Path(os.environ.get("READING_TTS_DATA_ROOT", TOOL_ROOT)).resolve()
ROOT = TOOL_ROOT
VENDOR = TOOL_ROOT / "vendor" / "index-tts"
MODEL_DIR = Path(os.environ.get("INDEXTTS2_MODEL_DIR", DATA_ROOT / "models" / "IndexTTS-2")).resolve()
VOICES_DIR = Path(os.environ.get("READING_TTS_VOICE_ROOT", DATA_ROOT / "voices")).resolve()
VOICE_CATALOG = VOICES_DIR / "voices.json"
SELECTED_VOICE_FILE = VOICES_DIR / "selected_voice.txt"
SETTINGS_FILE = ROOT / "runtime" / "settings.json"
VERSION_FILE = ROOT / "VERSION"
TOKEN_FILE = ROOT / "runtime" / "remote-token.txt"
CACHE_DIR = Path(os.environ.get("READING_TTS_CACHE", DATA_ROOT / "cache")).resolve()
HOST = os.environ.get("READING_TTS_HOST", "0.0.0.0")
PORT = int(os.environ.get("READING_TTS_PORT", "7865"))
MAX_CHARS = max(1, int(os.environ.get("READING_TTS_MAX_CHARS", "2000")))
MAX_PRECACHE_TEXT_CHARS = max(
    MAX_CHARS,
    int(os.environ.get("READING_TTS_PRECACHE_MAX_CHARS", "1000000")),
)
MAX_PRECACHE_BODY_BYTES = max(
    MAX_CHARS * 4,
    int(os.environ.get("READING_TTS_PRECACHE_BODY_BYTES", str(4 * 1024 * 1024))),
)
MAX_TTS_BODY_BYTES = max(16 * 1024, MAX_CHARS * 4 + 4096)
MAX_COMMAND_BODY_BYTES = 64 * 1024
USE_EMOTION_TEXT = os.environ.get("READING_TTS_USE_EMOTION_TEXT", "0") in {"1", "true", "True"}
ROLE_SPLIT = False
AUTO_WARMUP = os.environ.get("READING_TTS_AUTO_WARMUP", "1") in {"1", "true", "True"}
STREAM_DEFAULT = os.environ.get("READING_TTS_STREAM", "1") in {"1", "true", "True"}
DIFFUSION_STEPS = int(os.environ.get("READING_TTS_DIFFUSION_STEPS", "12"))
STREAM_SEGMENT_TOKENS = int(os.environ.get("READING_TTS_STREAM_SEGMENT_TOKENS", "120"))
INFERENCE_CFG_RATE = float(os.environ.get("READING_TTS_CFG_RATE", "0"))
DEFAULT_SPEED = float(os.environ.get("READING_TTS_SPEED", "1.0"))
CACHE_MAX_BYTES = int(float(os.environ.get("READING_TTS_CACHE_MAX_GB", "12")) * 1024**3)
GENERATION_CAPACITY = max(1, min(32, int(os.environ.get("READING_TTS_QUEUE_CAPACITY", "8"))))
FIRST_AUDIO_TIMEOUT_SECONDS = max(
    10.0,
    float(os.environ.get("READING_TTS_FIRST_AUDIO_TIMEOUT", "180")),
)
SAMPLE_RATE = 22_050
PIPELINE_REVISION = "canonical-index-tts2-stream-v3"
APP_VERSION = VERSION_FILE.read_text(encoding="utf-8").strip() if VERSION_FILE.is_file() else "unknown"


def _initial_api_token() -> str:
    configured = os.environ.get("READING_TTS_TOKEN", "").strip()
    if configured:
        return configured
    try:
        return TOKEN_FILE.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


API_TOKEN = _initial_api_token()
_auth = BearerTokenAuth(API_TOKEN) if API_TOKEN else None

if str(VENDOR) not in sys.path:
    sys.path.insert(0, str(VENDOR))

_model_lock = threading.Lock()
_model_fingerprint_lock = threading.Lock()
_pipeline_fingerprint_lock = threading.Lock()
_settings_lock = threading.RLock()
_voice_lock = threading.RLock()
_cache_store_lock = threading.Lock()
_generation_service_lock = threading.Lock()
_tts: Any | None = None
_model_fingerprint_value: str | None = None
_pipeline_fingerprint_value: str | None = None
_warmup_error: str | None = None
_started_at = time.time()
_process_state = ProcessStateManager(DATA_ROOT, CACHE_DIR)
_cache_store_instance: CacheStore | None = None
_generation_service_instance: GenerationService | None = None


def _require_token(authorization: str | None) -> None:
    if _auth is None:
        raise HTTPException(status_code=401, detail="Access token is not configured")
    try:
        _auth.require(authorization)
    except AuthenticationError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


def _coerce_number(value: object, fallback: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return fallback


def _settings() -> dict[str, Any]:
    with _settings_lock:
        loaded: dict[str, Any] = {}
        try:
            candidate = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            if isinstance(candidate, dict):
                loaded = candidate
        except (OSError, json.JSONDecodeError):
            pass

        speed = max(0.75, min(1.35, _coerce_number(loaded.get("speed"), DEFAULT_SPEED)))
        diffusion_steps = int(
            max(6, min(25, _coerce_number(loaded.get("diffusionSteps"), DIFFUSION_STEPS)))
        )
        segment_source = loaded.get("segmentTokens")
        if segment_source is None:
            segment_source = loaded.get("chunkTargetTokens")
        segment_tokens = int(
            max(20, min(120, _coerce_number(segment_source, STREAM_SEGMENT_TOKENS)))
        )
        cfg_rate = max(0.0, min(1.0, _coerce_number(loaded.get("cfgRate"), INFERENCE_CFG_RATE)))
        return {
            "speed": speed,
            "diffusionSteps": diffusion_steps,
            "segmentTokens": segment_tokens,
            "cfgRate": cfg_rate,
        }


def _save_settings(settings: dict[str, Any]) -> None:
    normalized = {
        "speed": max(0.75, min(1.35, float(settings["speed"]))),
        "diffusionSteps": max(6, min(25, int(settings["diffusionSteps"]))),
        "segmentTokens": max(20, min(120, int(settings["segmentTokens"]))),
        "cfgRate": max(0.0, min(1.0, float(settings["cfgRate"]))),
    }
    with _settings_lock:
        atomic_write_json(SETTINGS_FILE, normalized)


def _update_settings(changes: dict[str, Any]) -> dict[str, Any]:
    """Merge and persist one settings version without a lost-update window."""
    with _settings_lock:
        settings = _settings()
        settings.update(changes)
        _save_settings(settings)
        return _settings()


def _load_voice_catalog() -> list[dict[str, Any]]:
    try:
        data = json.loads(VOICE_CATALOG.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            voices = data.get("voices", [])
        elif isinstance(data, list):
            voices = data
        else:
            voices = []
        if isinstance(voices, list):
            return [voice for voice in voices if isinstance(voice, dict)]
    except (OSError, json.JSONDecodeError):
        pass
    return [
        {"id": wav.stem, "name": wav.stem, "gender": "unknown", "style": "custom", "file": wav.name}
        for wav in sorted(VOICES_DIR.glob("*.wav"))
    ]


def _voice_by_id(voice_id: str) -> dict[str, Any] | None:
    return next((voice for voice in _load_voice_catalog() if str(voice.get("id")) == voice_id), None)


def _voice_path(voice: dict[str, Any]) -> Path:
    filename = str(voice.get("file") or (str(voice.get("id") or "default") + ".wav"))
    if Path(filename).name != filename:
        raise ValueError("Invalid voice filename")
    candidate = (VOICES_DIR / filename).resolve()
    try:
        candidate.relative_to(VOICES_DIR.resolve())
    except ValueError as exc:
        raise ValueError("Voice file must stay inside the voices directory") from exc
    return candidate


def _selected_voice_id() -> str:
    with _voice_lock:
        try:
            selected = SELECTED_VOICE_FILE.read_text(encoding="utf-8", errors="strict").strip()
            if selected:
                return selected
        except (OSError, UnicodeError):
            pass
        return "male-story-qbj"


def _active_voice() -> dict[str, Any]:
    with _voice_lock:
        return _voice_by_id(_selected_voice_id()) or _voice_by_id("male-story-qbj") or {
            "id": "default",
            "name": "默认声音",
            "file": "default.wav",
        }


def _active_voice_path() -> Path:
    with _voice_lock:
        return _voice_path(_active_voice())


def _select_voice(voice_id: str) -> tuple[dict[str, Any], Path]:
    with _voice_lock:
        voice = _voice_by_id(voice_id)
        if voice is None:
            raise LookupError("Voice not found")
        path = _voice_path(voice)
        if not path.is_file():
            raise FileNotFoundError("Voice file is missing")
        atomic_write_text(SELECTED_VOICE_FILE, voice_id)
        return voice, path


def _missing_runtime_items() -> list[str]:
    missing = missing_model_files(MODEL_DIR, include_text_emotion=USE_EMOTION_TEXT)
    try:
        voice_path = _active_voice_path()
        if not voice_path.is_file():
            missing.append(str(voice_path))
    except ValueError as exc:
        missing.append(str(exc))
    return missing


def _load_tts() -> Any:
    global _tts, _warmup_error
    if _tts is not None:
        _warmup_error = None
        return _tts
    missing = _missing_runtime_items()
    if missing:
        raise RuntimeError("Missing required files: " + "; ".join(missing))
    with _model_lock:
        if _tts is not None:
            return _tts
        import torch
        from indextts.infer_v2 import IndexTTS2

        if torch.cuda.is_available():
            torch.backends.cuda.matmul.allow_tf32 = True
            torch.backends.cudnn.allow_tf32 = True
            torch.backends.cudnn.benchmark = True
            torch.set_float32_matmul_precision("high")
        _tts = IndexTTS2(
            cfg_path=str(MODEL_DIR / "config.yaml"),
            model_dir=str(MODEL_DIR),
            use_fp16=os.environ.get("READING_TTS_FP16", "1") not in {"0", "false", "False"},
            device=os.environ.get("READING_TTS_DEVICE") or None,
            use_cuda_kernel=os.environ.get("READING_TTS_CUDA_KERNEL", "0") in {"1", "true", "True"},
            use_deepspeed=False,
            use_accel=False,
            use_torch_compile=False,
            aux_paths=auxiliary_model_paths(MODEL_DIR),
        )
        _warmup_error = None
        return _tts


def _warmup_background() -> None:
    global _warmup_error
    try:
        _load_tts()
        _warmup_error = None
    except Exception as exc:
        _warmup_error = str(exc)
        print(f"Reading AI TTS warmup failed: {exc}", file=sys.stderr)


def _model_fingerprint() -> str:
    global _model_fingerprint_value
    if _model_fingerprint_value is not None:
        return _model_fingerprint_value
    with _model_fingerprint_lock:
        if _model_fingerprint_value is None:
            _model_fingerprint_value = (
                model_directory_fingerprint(MODEL_DIR)
                if MODEL_DIR.is_dir()
                else _content_fingerprint((), salt=f"missing-model:{MODEL_DIR.name}")
            )
        return _model_fingerprint_value


def _pipeline_fingerprint() -> str:
    global _pipeline_fingerprint_value
    if _pipeline_fingerprint_value is not None:
        return _pipeline_fingerprint_value
    with _pipeline_fingerprint_lock:
        if _pipeline_fingerprint_value is None:
            _pipeline_fingerprint_value = _content_fingerprint(
                (
                    Path(__file__),
                    ROOT / "app" / "generation_service.py",
                    ROOT / "app" / "runtime_core.py",
                    ROOT / "app" / "text_utils.py",
                    VENDOR / "indextts" / "infer_v2.py",
                ),
                salt=PIPELINE_REVISION,
            )
        return _pipeline_fingerprint_value


def _generation_snapshot() -> GenerationSnapshot:
    settings = _settings()
    with _voice_lock:
        voice_path = _active_voice_path()
        voice_fingerprint = (
            _content_fingerprint((voice_path,), salt="voice-v1")
            if voice_path.is_file()
            else f"missing:{voice_path}"
        )
    return GenerationSnapshot(
        model_fingerprint=_model_fingerprint(),
        voice_fingerprint=voice_fingerprint,
        pipeline_fingerprint=_pipeline_fingerprint(),
        voice_path=voice_path,
        speed=float(settings["speed"]),
        diffusion_steps=int(settings["diffusionSteps"]),
        cfg_rate=float(settings["cfgRate"]),
        segment_tokens=int(settings["segmentTokens"]),
        do_sample=False,
        use_emotion_text=USE_EMOTION_TEXT,
    )


def _cache_store() -> CacheStore:
    global _cache_store_instance
    if _cache_store_instance is None:
        with _cache_store_lock:
            if _cache_store_instance is None:
                _cache_store_instance = CacheStore(CACHE_DIR, max_bytes=CACHE_MAX_BYTES)
    return _cache_store_instance


def _clear_warmup_error() -> None:
    global _warmup_error
    _warmup_error = None


def _generation_service() -> GenerationService:
    global _generation_service_instance
    if _generation_service_instance is None:
        with _generation_service_lock:
            if _generation_service_instance is None:
                _generation_service_instance = GenerationService(
                    cache=_cache_store(),
                    work_dir=_process_state.work_dir,
                    capacity=GENERATION_CAPACITY,
                    first_audio_timeout=FIRST_AUDIO_TIMEOUT_SECONDS,
                    sample_rate=SAMPLE_RATE,
                    load_tts=_load_tts,
                    on_model_success=_clear_warmup_error,
                )
    return _generation_service_instance


def _request_generation(
    text: str,
    snapshot: GenerationSnapshot | None = None,
) -> GenerationHandle:
    return _generation_service().request(text, snapshot or _generation_snapshot())


def _wait_for_first_audio(handle: GenerationHandle) -> None:
    _generation_service().wait_for_first_audio(handle)


def _task_wav_chunks(task: GenerationTask) -> Iterator[bytes]:
    return _generation_service().task_wav_chunks(task)


def _precache_impl(
    text: str,
    limit: int,
    max_chunk_chars: int,
    request_body_bytes: int | None = None,
) -> dict[str, Any]:
    body_size = request_body_bytes if request_body_bytes is not None else len(text.encode("utf-8"))
    policy = PrecachePolicy(MAX_CHARS, MAX_PRECACHE_TEXT_CHARS, MAX_PRECACHE_BODY_BYTES)
    plan = policy.plan(
        text,
        limit=limit,
        max_chunk_chars=max_chunk_chars,
        request_body_bytes=body_size,
    )
    snapshot = _generation_snapshot()
    started = time.perf_counter()
    generated = 0
    cached = 0
    errors: list[str] = []
    chunks = list(plan.chunks)
    for chunk in chunks:
        try:
            handle = _request_generation(_clean_text(chunk), snapshot)
            if handle.cached_path is not None:
                cached += 1
            else:
                if handle.task is None:
                    raise RuntimeError("Generation task is missing")
                handle.task.result()
                generated += int(handle.is_owner)
        except QueueFullError:
            raise
        except Exception as exc:
            errors.append(str(exc))
            if len(errors) >= 3:
                break
    return {
        "ok": not errors,
        "chunks": len(chunks),
        "generated": generated,
        "cached": cached,
        "errors": errors,
        "seconds": round(time.perf_counter() - started, 2),
    }


def _clear_cache() -> None:
    _cache_store().clear()


def _cache_summary() -> dict[str, Any]:
    return _cache_store().summary()


def _release_cache_lease(lease: Any) -> None:
    lease.__exit__(None, None, None)


def _file_response(path: Path, cache_hit: bool = True) -> FileResponse:
    digest = path.stem
    lease = _cache_store().lease(digest)
    leased_path = lease.__enter__()
    if leased_path is None:
        lease.__exit__(None, None, None)
        raise HTTPException(status_code=503, detail="Cached audio is unavailable")
    return FileResponse(
        str(leased_path),
        media_type="audio/wav",
        background=BackgroundTask(_release_cache_lease, lease),
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0",
            "Content-Disposition": 'inline; filename="legado-tts.wav"',
            "X-TTS-Cache": "hit" if cache_hit else "miss",
            "X-TTS-Streaming": "0",
        },
    )


def _health_state() -> tuple[str, bool, list[str]]:
    missing = _missing_runtime_items()
    if missing:
        return "missing", False, missing
    if _warmup_error and _tts is None:
        return "error", False, missing
    if _tts is not None:
        return "ready", True, missing
    return "starting", False, missing


@asynccontextmanager
async def _lifespan(_: FastAPI):
    _process_state.start()
    _cache_store()
    _model_fingerprint()
    _pipeline_fingerprint()
    _generation_service().start()
    if AUTO_WARMUP:
        threading.Thread(target=_warmup_background, daemon=True, name="tts-model-warmup").start()
    try:
        yield
    finally:
        _generation_service().stop()
        _process_state.stop()


class ServerRuntimeAdapter:
    """Typed API boundary; routes do not depend on server module internals."""

    max_chars = MAX_CHARS
    max_precache_text_chars = MAX_PRECACHE_TEXT_CHARS
    max_precache_body_bytes = MAX_PRECACHE_BODY_BYTES
    max_tts_body_bytes = MAX_TTS_BODY_BYTES
    max_command_body_bytes = MAX_COMMAND_BODY_BYTES
    stream_default = STREAM_DEFAULT

    def require_token(self, authorization: str | None) -> None:
        _require_token(authorization)

    def require_legado_link(self, link_token: str | None) -> None:
        if _auth is None:
            raise HTTPException(status_code=401, detail="Access token is not configured")
        try:
            _auth.require_legado_link(link_token)
        except AuthenticationError as exc:
            raise HTTPException(status_code=401, detail=str(exc)) from exc

    def health_payload(self) -> dict[str, object]:
        state, ready, missing = _health_state()
        with _voice_lock:
            voice = _active_voice()
            voice_path = _active_voice_path()
        settings = _settings()
        generation = _generation_service()
        performance = generation.stats_snapshot()
        in_flight = generation.task_count
        pending = generation.pending_count
        return {
            "ok": state in {"starting", "ready"},
            "state": state,
            "ready": ready,
            "version": APP_VERSION,
            "uptimeSeconds": int(time.time() - _started_at),
            "modelDir": str(MODEL_DIR),
            "voicePath": str(voice_path),
            "selectedVoiceId": voice.get("id"),
            "selectedVoiceName": voice.get("name"),
            "cacheDir": str(CACHE_DIR),
            "cache": _cache_summary(),
            "missing": missing,
            "maxChars": MAX_CHARS,
            "modelLoaded": _tts is not None,
            "tokenEnabled": _auth is not None,
            "autoWarmup": AUTO_WARMUP,
            "warmupError": None if ready else _warmup_error,
            "lastError": performance.get("lastError"),
            "fastMode": not USE_EMOTION_TEXT,
            "roleSplit": ROLE_SPLIT,
            "autoRoleVoice": False,
            "speed": settings["speed"],
            "streaming": {
                "enabled": STREAM_DEFAULT,
                "segmentTokens": settings["segmentTokens"],
                "diffusionSteps": settings["diffusionSteps"],
                "cfgRate": settings["cfgRate"],
                "sampling": "greedy",
                "canonical": True,
            },
            "queue": {
                "capacity": GENERATION_CAPACITY,
                "inFlight": in_flight,
                "pending": pending,
                "active": bool(performance.get("active")),
            },
            "performance": performance,
        }

    def settings(self) -> dict[str, Any]:
        return _settings()

    def update_settings(self, changes: dict[str, Any]) -> dict[str, Any]:
        return _update_settings(changes)

    def list_voices(self) -> dict[str, object]:
        with _voice_lock:
            selected = _selected_voice_id()
            voices: list[dict[str, Any]] = []
            for voice in _load_voice_catalog():
                try:
                    exists = _voice_path(voice).is_file()
                except ValueError:
                    exists = False
                item = dict(voice)
                item["selected"] = str(voice.get("id")) == selected
                item["exists"] = exists
                voices.append(item)
            return {"selected": selected, "voices": voices}

    def select_voice(self, voice_id: str) -> dict[str, object]:
        _, path = _select_voice(voice_id)
        return {
            "ok": True,
            "selected": voice_id,
            "voicePath": str(path),
            "cacheCleared": False,
        }

    def clear_cache(self) -> None:
        _clear_cache()

    def warmup(self) -> dict[str, object]:
        started = time.perf_counter()
        _load_tts()
        return {
            "ok": True,
            "seconds": round(time.perf_counter() - started, 2),
            "modelLoaded": True,
        }

    def precache(
        self,
        text: str,
        limit: int,
        max_chunk_chars: int,
        request_body_bytes: int,
    ) -> dict[str, Any]:
        return _precache_impl(text, limit, max_chunk_chars, request_body_bytes)

    def extract_text(self, body: object) -> str:
        return _extract_text_from_body(body)

    def clean_text(self, text: str) -> str:
        return _clean_text(text)

    def request_generation(self, text: str) -> GenerationHandle:
        return _request_generation(text)

    def wait_for_first_audio(self, handle: GenerationHandle) -> None:
        _wait_for_first_audio(handle)

    def stream_chunks(self, task: GenerationTask) -> Iterator[bytes]:
        return _task_wav_chunks(task)

    def file_response(self, path: Path, cache_hit: bool) -> FileResponse:
        return _file_response(path, cache_hit)


app = FastAPI(
    title="手机AI朗读小说",
    version=APP_VERSION,
    lifespan=_lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

if __package__:
    from .api_routes import register_routes
else:
    from api_routes import register_routes  # type: ignore[no-redef]

register_routes(app, ServerRuntimeAdapter())


if __name__ == "__main__":
    import uvicorn

    # Legado places novel text in the query string; access logs must never persist it.
    uvicorn.run(
        "server:app",
        host=HOST,
        port=PORT,
        reload=False,
        access_log=False,
        server_header=False,
    )
