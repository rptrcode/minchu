"""Filesystem scanner and file operations (move by tag, trash/permanent delete)."""

from __future__ import annotations

import os
import re
import shutil
import stat
from pathlib import Path
from typing import Any

from app.config import IGNORED_DIR_NAMES, SUPPORTED_EXTENSIONS
from app.database import Database

INVALID_FOLDER_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]+')


def sanitize_folder_name(name: str) -> str:
    """Convert a tag name into a safe cross-platform directory name."""
    cleaned = INVALID_FOLDER_CHARS.sub("_", name.strip()).strip(" .")
    return cleaned or "untagged"


def unique_destination(dest_dir: Path, filename: str) -> Path:
    """Return a non-colliding file path inside dest_dir."""
    candidate = dest_dir / filename
    if not candidate.exists():
        return candidate
    stem = candidate.stem
    suffix = candidate.suffix
    counter = 1
    while True:
        candidate = dest_dir / f"{stem}_{counter}{suffix}"
        if not candidate.exists():
            return candidate
        counter += 1


def scan_directory(root_dir: str, db: Database) -> int:
    """Recursively scan root_dir for supported images and sync with SQLite."""
    root = Path(root_dir).resolve()
    if not root.exists() or not root.is_dir():
        raise FileNotFoundError(f"Directory does not exist: {root}")

    records: list[dict[str, Any]] = []
    for dirpath, dirnames, filenames in os.walk(root):
        # Skip ignored / hidden / trash folders in-place
        dirnames[:] = [
            d for d in dirnames if d not in IGNORED_DIR_NAMES and not d.startswith(".")
        ]
        current_dir = Path(dirpath)
        rel_dir = current_dir.relative_to(root)
        folder_str = "" if str(rel_dir) == "." else rel_dir.as_posix()

        for fname in filenames:
            ext = Path(fname).suffix.lower()
            if ext not in SUPPORTED_EXTENSIONS:
                continue
            full_path = (current_dir / fname).resolve()
            try:
                stat = full_path.stat()
            except OSError:
                continue
            rel_path = f"{folder_str}/{fname}" if folder_str else fname
            records.append(
                {
                    "filename": fname,
                    "file_path": str(full_path),
                    "rel_path": rel_path,
                    "folder": folder_str,
                    "file_size": stat.st_size,
                    "mtime": stat.st_mtime,
                }
            )

    return db.upsert_scanned_images(str(root), records)


def _unlink_force(path: Path) -> None:
    """Remove a file, clearing Windows read-only attribute if necessary."""
    try:
        path.unlink()
    except PermissionError:
        os.chmod(path, stat.S_IWRITE)
        path.unlink()


def _find_sidecar_txts(image_path: Path) -> list[Path]:
    """Return companion .txt files matching <stem>.txt or <filename>.txt in the same directory."""
    candidates = [
        image_path.with_suffix(".txt"),
        Path(f"{image_path}.txt"),
    ]
    found: list[Path] = []
    seen: set[Path] = set()
    for c in candidates:
        if c.exists() and c.is_file():
            resolved = c.resolve()
            if resolved not in seen:
                seen.add(resolved)
                found.append(c)
    return found


def _sidecar_dest_name(sidecar: Path, original_image: Path, dest_image: Path) -> str:
    """Preserve whether the sidecar was named <stem>.txt or <filename>.txt."""
    if sidecar.name.lower() == f"{original_image.name}.txt".lower():
        return f"{dest_image.name}.txt"
    return f"{dest_image.stem}.txt"


def apply_deletes(
    db: Database,
    root_dir: str,
    mode: str = "trash",  # "trash" | "permanent"
    image_ids: list[int] | None = None,
) -> dict[str, Any]:
    """Apply soft-marked deletes: move to <root_dir>/_trash or permanently unlink.

    Also moves or deletes any companion .txt file with the same base name in the same directory.
    """
    if mode not in ("trash", "permanent"):
        raise ValueError("Delete mode must be 'trash' or 'permanent'.")

    if image_ids is not None:
        images = [img for img in db.get_images_by_ids(image_ids) if img["marked_for_delete"]]
    else:
        images = db.get_marked_images(root_dir=root_dir)

    root = Path(root_dir).resolve()
    trash_dir = root / "_trash"
    if mode == "trash" and images:
        trash_dir.mkdir(parents=True, exist_ok=True)

    processed_ids: list[int] = []
    errors: list[dict[str, Any]] = []

    for img in images:
        src = Path(img["file_path"])
        sidecars = _find_sidecar_txts(src)
        try:
            if src.exists():
                if mode == "trash":
                    dest = unique_destination(trash_dir, src.name)
                    shutil.move(str(src), str(dest))
                    for sidecar in sidecars:
                        if sidecar.exists():
                            sc_name = _sidecar_dest_name(sidecar, src, dest)
                            shutil.move(str(sidecar), str(unique_destination(trash_dir, sc_name)))
                else:
                    _unlink_force(src)
                    for sidecar in sidecars:
                        if sidecar.exists():
                            _unlink_force(sidecar)
            else:
                for sidecar in sidecars:
                    if sidecar.exists():
                        if mode == "trash":
                            shutil.move(str(sidecar), str(unique_destination(trash_dir, sidecar.name)))
                        else:
                            _unlink_force(sidecar)
            processed_ids.append(img["id"])
        except OSError as exc:
            errors.append({"id": img["id"], "file_path": img["file_path"], "error": str(exc)})

    deleted_count = db.delete_image_records(processed_ids)
    return {
        "mode": mode,
        "deleted_count": deleted_count,
        "trash_dir": str(trash_dir) if mode == "trash" else None,
        "errors": errors,
    }


def move_images_by_tag(
    db: Database,
    root_dir: str,
    target_base_dir: str,
    image_tag_pairs: list[tuple[int, int]],
) -> dict[str, Any]:
    """Move each (image_id, tag_id) into <target_base_dir>/<tag_name>/ and update SQLite."""
    target_root = Path(target_base_dir).resolve()
    target_root.mkdir(parents=True, exist_ok=True)
    current_root = Path(root_dir).resolve()

    moved: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []

    for image_id, tag_id in image_tag_pairs:
        img = db.get_image(image_id)
        tag = db.get_tag(tag_id)
        if not img or not tag:
            errors.append(
                {"image_id": image_id, "tag_id": tag_id, "error": "Image or tag not found"}
            )
            continue

        src = Path(img["file_path"]).resolve()
        if not src.exists():
            errors.append(
                {"image_id": image_id, "file_path": str(src), "error": "Source file not found"}
            )
            continue

        tag_folder = sanitize_folder_name(tag["name"])
        dest_dir = (target_root / tag_folder).resolve()
        dest_dir.mkdir(parents=True, exist_ok=True)

        # Skip if already inside destination directory
        if src.parent == dest_dir:
            skipped.append({"image_id": image_id, "reason": "Already in target folder"})
            continue

        sidecars = _find_sidecar_txts(src)
        dest = unique_destination(dest_dir, src.name)
        try:
            shutil.move(str(src), str(dest))
            for sidecar in sidecars:
                if sidecar.exists():
                    sc_name = _sidecar_dest_name(sidecar, src, dest)
                    shutil.move(str(sidecar), str(unique_destination(dest_dir, sc_name)))
        except OSError as exc:
            errors.append({"image_id": image_id, "file_path": str(src), "error": str(exc)})
            continue

        # Compute updated relative path & folder relative to current_root
        try:
            rel = dest.relative_to(current_root)
            new_rel_path = rel.as_posix()
            new_folder = "" if str(rel.parent) == "." else rel.parent.as_posix()
        except ValueError:
            # Moved outside current_root: keep DB record updated with new absolute path
            new_rel_path = dest.name
            new_folder = tag_folder

        updated = db.update_image_path(image_id, str(dest), new_rel_path, new_folder)
        moved.append(
            {
                "image_id": image_id,
                "from": str(src),
                "to": str(dest),
                "tag": tag["name"],
                "image": updated,
            }
        )

    return {
        "moved_count": len(moved),
        "skipped_count": len(skipped),
        "moved": moved,
        "skipped": skipped,
        "errors": errors,
    }
