from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterator, Protocol, TypeVar

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.responses import Response

if __package__:
    from .request_security import is_direct_lan_request
    from .runtime_core import QueueFullError
    from .text_utils import (
        BodyTooLargeError,
        InvalidUtf8Error,
        decode_utf8_body,
        read_limited_body,
    )
else:
    from request_security import is_direct_lan_request  # type: ignore[no-redef]
    from runtime_core import QueueFullError  # type: ignore[no-redef]
    from text_utils import (  # type: ignore[no-redef]
        BodyTooLargeError,
        InvalidUtf8Error,
        decode_utf8_body,
        read_limited_body,
    )


class GenerationTaskService(Protocol):
    def result(self, timeout: float | None = None) -> Path: ...


class GenerationHandleService(Protocol):
    cached_path: Path | None
    task: GenerationTaskService | None


class RuntimeServices(Protocol):
    max_chars: int
    max_precache_text_chars: int
    max_precache_body_bytes: int
    max_tts_body_bytes: int
    max_command_body_bytes: int
    stream_default: bool

    def require_token(self, authorization: str | None) -> None: ...
    def require_legado_link(self, link_token: str | None) -> None: ...
    def health_payload(self) -> dict[str, object]: ...
    def settings(self) -> dict[str, Any]: ...
    def update_settings(self, changes: dict[str, Any]) -> dict[str, Any]: ...
    def list_voices(self) -> dict[str, object]: ...
    def select_voice(self, voice_id: str) -> dict[str, object]: ...
    def clear_cache(self) -> None: ...
    def warmup(self) -> dict[str, object]: ...
    def precache(
        self,
        text: str,
        limit: int,
        max_chunk_chars: int,
        request_body_bytes: int,
    ) -> dict[str, Any]: ...
    def extract_text(self, body: object) -> str: ...
    def clean_text(self, text: str) -> str: ...
    def request_generation(self, text: str) -> GenerationHandleService: ...
    def wait_for_first_audio(self, handle: GenerationHandleService) -> None: ...
    def stream_chunks(self, task: GenerationTaskService) -> Iterator[bytes]: ...
    def file_response(self, path: Path, cache_hit: bool) -> Response: ...


class _StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SettingsUpdate(_StrictBody):
    speed: float | None = Field(default=None, ge=0.75, le=1.35)
    diffusionSteps: int | None = Field(default=None, ge=6, le=25)
    segmentTokens: int | None = Field(default=None, ge=20, le=120)
    cfgRate: float | None = Field(default=None, ge=0.0, le=1.0)


class VoiceSelection(_StrictBody):
    id: str = Field(min_length=1, max_length=128)


class PrecacheRequest(_StrictBody):
    text: str
    limit: int = Field(default=30, ge=1, le=200)
    maxChunkChars: int = Field(default=260, ge=60)


ModelT = TypeVar("ModelT", bound=BaseModel)


def _validation_detail(exc: ValidationError) -> object:
    try:
        return json.loads(exc.json())
    except (TypeError, ValueError, json.JSONDecodeError):
        return str(exc)


def _validate_body(model: type[ModelT], value: dict[str, Any]) -> ModelT:
    try:
        validator = getattr(model, "model_validate", None)
        return validator(value) if validator is not None else model.parse_obj(value)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=_validation_detail(exc)) from exc


def _model_values(value: BaseModel) -> dict[str, Any]:
    dumper = getattr(value, "model_dump", None)
    return dumper(exclude_none=True) if dumper is not None else value.dict(exclude_none=True)


async def _read_json_object(request: Request, max_bytes: int) -> tuple[dict[str, Any], int]:
    try:
        body = await read_limited_body(request, max_bytes, require_utf8=True)
        decoded = decode_utf8_body(body)
    except BodyTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except InvalidUtf8Error as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not body:
        return {}, 0
    try:
        value = json.loads(decoded)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Malformed JSON request body") from exc
    if not isinstance(value, dict):
        raise HTTPException(status_code=422, detail="JSON request body must be an object")
    return value, len(body)


def register_routes(app: FastAPI, services: RuntimeServices) -> None:
    def _require_token(authorization: str | None) -> None:
        services.require_token(authorization)

    def _require_read_access(
        request: Request,
        authorization: str | None,
        legado_link_token: str | None = None,
    ) -> None:
        if is_direct_lan_request(request):
            return
        if legado_link_token:
            services.require_legado_link(legado_link_token)
            return
        _require_token(authorization)

    @app.get("/health")
    def health(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> JSONResponse:
        _require_read_access(request, authorization)
        return JSONResponse(services.health_payload())

    @app.get("/api/settings")
    def get_settings(authorization: str | None = Header(default=None)) -> JSONResponse:
        _require_token(authorization)
        return JSONResponse(services.settings())

    @app.post("/api/settings")
    async def update_settings(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> JSONResponse:
        _require_token(authorization)
        body, _ = await _read_json_object(request, services.max_command_body_bytes)
        for numeric_field in ("speed", "diffusionSteps", "segmentTokens", "cfgRate"):
            if numeric_field in body and (
                isinstance(body[numeric_field], bool)
                or not isinstance(body[numeric_field], (int, float))
            ):
                raise HTTPException(status_code=422, detail=f"{numeric_field} must be numeric")
        update = _validate_body(SettingsUpdate, body)
        settings = await run_in_threadpool(services.update_settings, _model_values(update))
        return JSONResponse({"ok": True, **settings, "cacheCleared": False})

    @app.get("/api/voices")
    def list_voices(authorization: str | None = Header(default=None)) -> JSONResponse:
        _require_token(authorization)
        return JSONResponse(services.list_voices())

    @app.post("/api/voices/select")
    async def select_voice(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> JSONResponse:
        _require_token(authorization)
        body, _ = await _read_json_object(request, services.max_command_body_bytes)
        selection = _validate_body(VoiceSelection, body)
        voice_id = selection.id.strip()
        if not voice_id:
            raise HTTPException(status_code=422, detail="Voice id must not be blank")
        try:
            result = await run_in_threadpool(services.select_voice, voice_id)
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except (FileNotFoundError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return JSONResponse(result)

    @app.post("/api/cache/clear")
    async def clear_cache(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> JSONResponse:
        _require_token(authorization)
        body, _ = await _read_json_object(request, services.max_command_body_bytes)
        if body:
            raise HTTPException(status_code=422, detail="Cache clear does not accept options")
        await run_in_threadpool(services.clear_cache)
        return JSONResponse({"ok": True})

    @app.post("/api/warmup")
    async def warmup(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> JSONResponse:
        _require_token(authorization)
        body, _ = await _read_json_object(request, services.max_command_body_bytes)
        if body:
            raise HTTPException(status_code=422, detail="Warmup does not accept options")
        try:
            result = await run_in_threadpool(services.warmup)
        except Exception as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return JSONResponse(result)

    @app.post("/api/precache")
    async def precache(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> JSONResponse:
        _require_token(authorization)
        body, body_size = await _read_json_object(request, services.max_precache_body_bytes)
        for integer_field in ("limit", "maxChunkChars"):
            if integer_field in body and (
                isinstance(body[integer_field], bool) or not isinstance(body[integer_field], int)
            ):
                raise HTTPException(status_code=422, detail=f"{integer_field} must be an integer")
        value = _validate_body(PrecacheRequest, body)
        if value.maxChunkChars > services.max_chars:
            raise HTTPException(
                status_code=422,
                detail=f"maxChunkChars must be between 60 and {services.max_chars}",
            )
        if not value.text.strip():
            raise HTTPException(status_code=400, detail="Missing text")
        if len(value.text) > services.max_precache_text_chars:
            raise HTTPException(
                status_code=413,
                detail=(
                    "Precache text is too long; maximum is "
                    f"{services.max_precache_text_chars} characters"
                ),
            )
        try:
            result = await run_in_threadpool(
                services.precache,
                value.text,
                value.limit,
                value.maxChunkChars,
                body_size,
            )
        except QueueFullError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return JSONResponse(result)

    @app.api_route("/legado/tts", methods=["GET", "POST"], response_model=None)
    async def legado_tts(
        request: Request,
        text: str = "",
        speakText: str = "",
        stream: int | None = Query(default=None, ge=0, le=1),
        key: str | None = Query(default=None, min_length=43, max_length=43),
        authorization: str | None = Header(default=None),
    ):
        _require_read_access(request, authorization, key)
        requested_text = text or speakText
        if request.method == "POST":
            try:
                raw = await read_limited_body(
                    request,
                    services.max_tts_body_bytes,
                    require_utf8=True,
                )
                decoded = decode_utf8_body(raw)
            except BodyTooLargeError as exc:
                raise HTTPException(status_code=413, detail=str(exc)) from exc
            except InvalidUtf8Error as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            if not requested_text:
                if "application/json" in request.headers.get("content-type", "").lower():
                    try:
                        requested_text = services.extract_text(json.loads(decoded))
                    except json.JSONDecodeError as exc:
                        raise HTTPException(status_code=400, detail="Malformed JSON request body") from exc
                else:
                    requested_text = services.extract_text(decoded)

        requested_text = services.clean_text(requested_text)
        if not requested_text:
            raise HTTPException(status_code=400, detail="Missing text")
        if len(requested_text) > services.max_chars:
            raise HTTPException(
                status_code=413,
                detail=f"Text is too long; maximum is {services.max_chars} characters",
            )
        try:
            handle = await run_in_threadpool(services.request_generation, requested_text)
        except QueueFullError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        if handle.cached_path is not None:
            return services.file_response(handle.cached_path, True)

        use_stream = services.stream_default if stream is None else bool(stream)
        if use_stream:
            try:
                await run_in_threadpool(services.wait_for_first_audio, handle)
            except TimeoutError as exc:
                raise HTTPException(status_code=504, detail=str(exc)) from exc
            except QueueFullError as exc:
                raise HTTPException(status_code=429, detail=str(exc)) from exc
            except Exception as exc:
                raise HTTPException(status_code=503, detail=str(exc)) from exc
            if handle.task is None:
                raise HTTPException(status_code=503, detail="Generation task is unavailable")
            return StreamingResponse(
                services.stream_chunks(handle.task),
                media_type="audio/wav",
                headers={
                    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
                    "Pragma": "no-cache",
                    "Expires": "0",
                    "X-Accel-Buffering": "no",
                    "X-TTS-Cache": "miss",
                    "X-TTS-Streaming": "1",
                    "Content-Disposition": 'inline; filename="legado-tts.wav"',
                },
            )

        if handle.task is None:
            raise HTTPException(status_code=503, detail="Generation task is unavailable")
        try:
            out_path = await run_in_threadpool(handle.task.result)
        except QueueFullError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return services.file_response(out_path, False)

    @app.get("/")
    def index(authorization: str | None = Header(default=None)) -> PlainTextResponse:
        _require_token(authorization)
        return PlainTextResponse("手机AI朗读小说服务正在运行。")
