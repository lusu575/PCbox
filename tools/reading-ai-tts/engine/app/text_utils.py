from __future__ import annotations

import hashlib
import re
from collections.abc import AsyncIterator, Mapping
from concurrent.futures import Executor
from pathlib import Path
from typing import Callable, Iterable, Iterator, Protocol, TypeVar


InputT = TypeVar("InputT")
OutputT = TypeVar("OutputT")


class StreamingRequest(Protocol):
    headers: Mapping[str, str]

    def stream(self) -> AsyncIterator[bytes]: ...


class BodyTooLargeError(ValueError):
    status_code = 413


class InvalidUtf8Error(ValueError):
    status_code = 400


async def read_limited_body(
    request: StreamingRequest,
    max_bytes: int,
    *,
    require_utf8: bool = False,
) -> bytes:
    """Read an ASGI request body without ever buffering past ``max_bytes``."""
    if max_bytes < 0:
        raise ValueError("max_bytes must not be negative")
    declared = request.headers.get("content-length")
    if declared:
        try:
            declared_size = int(declared)
        except (TypeError, ValueError) as exc:
            raise ValueError("Invalid Content-Length") from exc
        if declared_size < 0:
            raise ValueError("Invalid Content-Length")
        if declared_size > max_bytes:
            raise BodyTooLargeError(f"Request body exceeds {max_bytes} bytes")

    body = bytearray()
    async for chunk in request.stream():
        if not chunk:
            continue
        if len(body) + len(chunk) > max_bytes:
            raise BodyTooLargeError(f"Request body exceeds {max_bytes} bytes")
        body.extend(chunk)
    data = bytes(body)
    if require_utf8:
        decode_utf8_body(data)
    return data


def decode_utf8_body(data: bytes) -> str:
    try:
        return data.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise InvalidUtf8Error("Request body must be valid UTF-8") from exc


def ordered_transform_pipeline(
    source: Iterable[InputT],
    transform: Callable[[InputT], OutputT],
    executor: Executor,
) -> Iterator[OutputT]:
    """Overlap producing item N+1 with transforming item N while preserving order."""
    iterator = iter(source)
    try:
        first = next(iterator)
    except StopIteration:
        return
    pending = executor.submit(transform, first)
    while True:
        try:
            following_item = next(iterator)
        except StopIteration:
            yield pending.result()
            return
        except BaseException:
            pending.cancel()
            raise
        following = executor.submit(transform, following_item)
        try:
            result = pending.result()
        except BaseException:
            following.cancel()
            raise
        yield result
        pending = following


def content_fingerprint(paths: Iterable[Path], *, salt: str = "") -> str:
    """Hash actual file bytes without making installation paths part of the digest."""
    digest = hashlib.sha256()
    digest.update(salt.encode("utf-8"))
    for index, value in enumerate(paths):
        path = Path(value)
        digest.update(f"\0{index}:{path.name}\0".encode("utf-8"))
        try:
            with path.open("rb") as source:
                while True:
                    chunk = source.read(1024 * 1024)
                    if not chunk:
                        break
                    digest.update(chunk)
        except OSError:
            digest.update(f"missing:{path.name}".encode("utf-8"))
    return digest.hexdigest()


def clean_text(text: str) -> str:
    paragraph_break = "\ue000"
    cjk = "\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff"

    text = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\u201c", '"').replace("\u201d", '"')
    text = text.replace("\u2018", "'").replace("\u2019", "'")
    text = re.sub(r"[\t\f\v ]*\n(?:[\t\f\v ]*\n)+[\t\f\v ]*", paragraph_break, text)
    text = re.sub(rf"(?<=[{cjk}])[\t ]*\n[\t ]*(?=[{cjk}])", "", text)
    text = re.sub(r"[\t ]*\n[\t ]*", " ", text)
    text = re.sub(rf"(?<=[{cjk}])[\t ]+(?=[{cjk}])", "", text)
    text = re.sub(rf"([。！？!?；;][\"'）》】」』]*){paragraph_break}", r"\1", text)
    text = text.strip().strip(paragraph_break).strip()
    text = text.replace(paragraph_break, "。")
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\.{2,}|\u3002{2,}|\u2026+", "\uff0c", text)
    text = re.sub(r"[,\uFF0C\u3001;\uFF1B:\uFF1A]{2,}", "\uff0c", text)
    return re.sub(r"([!?\uFF01\uFF1F])\1+", r"\1", text)


def extract_text_from_body(body: object) -> str:
    if isinstance(body, dict):
        for key in ("text", "speakText", "content"):
            value = body.get(key)
            if isinstance(value, str) and value.strip():
                return value
    return body if isinstance(body, str) else ""
