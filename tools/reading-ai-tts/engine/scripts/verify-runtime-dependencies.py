from __future__ import annotations

import argparse
import importlib
import importlib.metadata
import re
import sys
from pathlib import Path


RUNTIME_IMPORTS = (
    "anyio",
    "fastapi",
    "httpx",
    "idna",
    "psutil",
    "pydantic",
    "pydantic_core",
    "soundfile",
    "starlette",
    "uvicorn",
)


def canonicalize_package_name(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def read_exact_pins(path: Path) -> dict[str, str]:
    pins: dict[str, str] = {}
    for line_number, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.count("==") != 1:
            raise ValueError(f"line {line_number} is not an exact package pin")
        name, version = (part.strip() for part in line.split("==", 1))
        canonical_name = canonicalize_package_name(name)
        if not name or not version or canonical_name in pins:
            raise ValueError(f"line {line_number} is empty or duplicates a package")
        pins[canonical_name] = version
    if not pins:
        raise ValueError("the dependency manifest contains no package pins")
    return pins


def verify_runtime_imports() -> list[str]:
    failures: list[str] = []
    for module_name in RUNTIME_IMPORTS:
        try:
            importlib.import_module(module_name)
        except Exception as exc:  # Import-time native loader errors are part of this smoke test.
            failures.append(f"{module_name}: import failed ({type(exc).__name__}: {exc})")
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify the locked Reading AI TTS runtime")
    parser.add_argument("--requirements", required=True, type=Path)
    args = parser.parse_args()

    try:
        expected = read_exact_pins(args.requirements)
    except (OSError, UnicodeError, ValueError) as exc:
        print(f"Invalid dependency manifest: {exc}", file=sys.stderr)
        return 2

    failures: list[str] = []
    for package, expected_version in sorted(expected.items()):
        try:
            actual_version = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            failures.append(f"{package}: missing (expected {expected_version})")
            continue
        if actual_version != expected_version:
            failures.append(
                f"{package}: installed {actual_version}, expected {expected_version}"
            )

    failures.extend(verify_runtime_imports())

    if failures:
        print("Locked runtime dependency verification failed:", file=sys.stderr)
        for failure in failures:
            print(f"  - {failure}", file=sys.stderr)
        return 1

    print(
        f"Verified {len(expected)} locked application runtime dependencies "
        f"and {len(RUNTIME_IMPORTS)} runtime imports."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
