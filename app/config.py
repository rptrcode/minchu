"""Application configuration and constants."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DEFAULT_DB_PATH = Path(os.environ.get("IMAGEVIEW_DB_PATH", str(DATA_DIR / "imageview.db")))
THUMBNAIL_CACHE_DIR = Path(
    os.environ.get("IMAGEVIEW_THUMB_DIR", str(DATA_DIR / "thumbs"))
)
DEFAULT_ROOT_DIR = os.environ.get("IMAGEVIEW_ROOT_DIR", "")

SUPPORTED_EXTENSIONS: frozenset[str] = frozenset(
    {
        ".jpg",
        ".jpeg",
        ".png",
        ".gif",
        ".webp",
        ".bmp",
        ".tiff",
        ".tif",
        ".svg",
        ".ico",
        ".avif",
    }
)

# Directories skipped during recursive scanning
IGNORED_DIR_NAMES: frozenset[str] = frozenset(
    {
        "_trash",
        ".git",
        ".venv",
        "__pycache__",
        "node_modules",
        "$RECYCLE.BIN",
        "System Volume Information",
    }
)

THUMBNAIL_MAX_SIZE = (480, 480)
THUMBNAIL_QUALITY = 80

# Nice palette for auto-assigned tag colors
TAG_COLORS: tuple[str, ...] = (
    "#6366f1",
    "#ec4899",
    "#10b981",
    "#f59e0b",
    "#3b82f6",
    "#8b5cf6",
    "#ef4444",
    "#14b8a6",
    "#f97316",
    "#06b6d4",
)
