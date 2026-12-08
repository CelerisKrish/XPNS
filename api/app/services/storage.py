"""Private receipt storage on local disk. Swap for object storage once hosting is chosen."""

import hashlib
import uuid
from pathlib import Path

from app.core.config import get_settings

ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}

_MAGIC = {
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/webp": (b"RIFF",),
    "application/pdf": (b"%PDF",),
}


def sniff_matches(mime: str, data: bytes) -> bool:
    prefixes = _MAGIC.get(mime, ())
    if not any(data.startswith(p) for p in prefixes):
        return False
    return mime != "image/webp" or data[8:12] == b"WEBP"


def _root() -> Path:
    root = get_settings().storage_dir / "receipts"
    root.mkdir(parents=True, exist_ok=True)
    return root


def save(data: bytes, mime: str) -> tuple[str, str]:
    """Returns (storage_key, sha256)."""
    key = f"{uuid.uuid4().hex}{ALLOWED_TYPES[mime]}"
    (_root() / key).write_bytes(data)
    return key, hashlib.sha256(data).hexdigest()


def path_for(key: str) -> Path:
    path = (_root() / key).resolve()
    if path.parent != _root().resolve():
        raise ValueError("Invalid storage key")
    return path


def delete(key: str) -> None:
    path_for(key).unlink(missing_ok=True)
