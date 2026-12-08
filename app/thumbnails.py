"""On-demand thumbnail generator and disk cache for fast mobile & desktop browsing."""

from __future__ import annotations

import hashlib
from pathlib import Path

from PIL import Image, ImageOps

from app.config import THUMBNAIL_CACHE_DIR, THUMBNAIL_MAX_SIZE, THUMBNAIL_QUALITY


def get_or_create_thumbnail(
    image_path: Path, cache_dir: Path = THUMBNAIL_CACHE_DIR
) -> Path | None:
    """Return path to a cached JPEG thumbnail, or None if original should be served."""
    if not image_path.exists():
        return None

    # SVGs and animated GIFs are served directly
    if image_path.suffix.lower() in {".svg", ".gif"}:
        return None

    cache_dir.mkdir(parents=True, exist_ok=True)
    stat = image_path.stat()
    key = f"{image_path.resolve()}|{stat.st_mtime_ns}|{stat.st_size}"
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()
    thumb_path = cache_dir / f"{digest}.jpg"

    if thumb_path.exists():
        return thumb_path

    try:
        with Image.open(image_path) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode in ("RGBA", "LA", "P"):
                bg = Image.new("RGB", im.size, (24, 24, 27))
                if im.mode == "P":
                    im = im.convert("RGBA")
                bg.paste(im, mask=im.split()[-1] if im.mode in ("RGBA", "LA") else None)
                im = bg
            elif im.mode != "RGB":
                im = im.convert("RGB")

            im.thumbnail(THUMBNAIL_MAX_SIZE, Image.Resampling.LANCZOS)
            im.save(thumb_path, format="JPEG", quality=THUMBNAIL_QUALITY, optimize=True)
        return thumb_path
    except Exception:
        return None
