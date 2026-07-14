from __future__ import annotations

import json
import os
import shutil
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import BinaryIO

import psutil

if __package__:
    from .runtime_core import atomic_write_json, atomic_write_text
else:
    from runtime_core import atomic_write_json, atomic_write_text  # type: ignore[no-redef]


class ProcessStateManager:
    """Own the cross-process lock and verifiable launcher state."""

    def __init__(self, root: Path, cache_dir: Path) -> None:
        self.root = Path(root).resolve()
        self.cache_dir = Path(cache_dir)
        self.runtime_dir = self.root / "runtime"
        self.pid_file = self.runtime_dir / "server.pid"
        self.state_file = self.runtime_dir / "server-state.json"
        self.lock_file = self.runtime_dir / "server.lock"
        self.work_dir = self.runtime_dir / "generation-work"
        self.instance_id, self.instance_root = self._instance_identity()
        try:
            process = psutil.Process(os.getpid())
            process_started_at = process.create_time()
            self.actual_executable = Path(process.exe()).resolve()
        except (psutil.Error, OSError) as exc:
            raise RuntimeError("Cannot verify the running Python process identity") from exc
        self.launcher_executable = Path(sys.executable).resolve()
        self.process_started_iso = datetime.fromtimestamp(
            process_started_at,
            timezone.utc,
        ).isoformat()
        self._lock_handle: BinaryIO | None = None

    def _instance_identity(self) -> tuple[str, Path]:
        configured_id = os.environ.get("READING_TTS_INSTANCE_ID", "").strip()
        if configured_id:
            try:
                instance_id = str(uuid.UUID(configured_id))
            except ValueError as exc:
                raise RuntimeError("READING_TTS_INSTANCE_ID must be a valid UUID") from exc
        else:
            instance_id = str(uuid.uuid4())
        configured_root = os.environ.get("READING_TTS_INSTANCE_ROOT", "").strip()
        instance_root = Path(configured_root).resolve() if configured_root else self.root
        if os.path.normcase(str(instance_root)) != os.path.normcase(str(self.root)):
            raise RuntimeError("READING_TTS_INSTANCE_ROOT does not match the application root")
        return instance_id, instance_root

    def start(self) -> None:
        if self._lock_handle is not None:
            return
        handle = self._acquire_lock()
        try:
            self._prepare_work_dir()
            atomic_write_text(self.pid_file, str(os.getpid()), encoding="ascii")
            atomic_write_json(
                self.state_file,
                {
                    "schemaVersion": 2,
                    "pid": os.getpid(),
                    "startTime": self.process_started_iso,
                    "root": str(self.instance_root),
                    "launcherExecutable": str(self.launcher_executable),
                    "actualExecutable": str(self.actual_executable),
                    "instanceId": self.instance_id,
                },
            )
        except BaseException:
            self._remove_own_state()
            self._release_lock(handle)
            raise
        self._lock_handle = handle

    def stop(self) -> None:
        self._remove_own_state()
        handle, self._lock_handle = self._lock_handle, None
        if handle is not None:
            self._release_lock(handle)

    def _prepare_work_dir(self) -> None:
        shutil.rmtree(self.cache_dir / "_segments", ignore_errors=True)
        self.work_dir.mkdir(parents=True, exist_ok=True)
        for item in self.work_dir.iterdir():
            try:
                if item.is_dir():
                    shutil.rmtree(item)
                else:
                    item.unlink(missing_ok=True)
            except OSError:
                continue

    def _acquire_lock(self) -> BinaryIO:
        self.runtime_dir.mkdir(parents=True, exist_ok=True)
        handle = self.lock_file.open("a+b")
        handle.seek(0)
        if handle.read(1) == b"":
            handle.seek(0)
            handle.write(b"0")
            handle.flush()
        handle.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            handle.close()
            raise RuntimeError("Another 手机AI朗读小说 service instance is already running") from exc
        return handle

    @staticmethod
    def _release_lock(handle: BinaryIO) -> None:
        try:
            handle.seek(0)
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl

                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
        finally:
            handle.close()

    def _remove_own_state(self) -> None:
        try:
            state = json.loads(self.state_file.read_text(encoding="utf-8"))
            if isinstance(state, dict) and state.get("instanceId") == self.instance_id:
                self.state_file.unlink(missing_ok=True)
        except (OSError, json.JSONDecodeError):
            pass
        try:
            if self.pid_file.read_text(encoding="ascii").strip() == str(os.getpid()):
                self.pid_file.unlink(missing_ok=True)
        except OSError:
            pass
