"""FastAPI backend for the Local Image Viewer web application."""

from __future__ import annotations

import os
import socket
import subprocess
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.config import BASE_DIR, DEFAULT_DB_PATH, DEFAULT_ROOT_DIR, THUMBNAIL_CACHE_DIR
from app.database import Database
from app.scanner import apply_deletes, move_images_by_tag, scan_directory
from app.thumbnails import get_or_create_thumbnail


# ── Request Schemas ───────────────────────────────────────────────────────


class ConfigUpdate(BaseModel):
    root_dir: str | None = None
    target_base_dir: str | None = None
    page_size: int | None = Field(default=None, ge=1, le=500)
    default_sort: str | None = Field(
        default=None,
        pattern="^(name_asc|name_desc|date_desc|date_asc|size_desc|size_asc)$",
    )
    default_view: str | None = Field(default=None, pattern="^(grid|carousel)$")
    default_recursive: bool | None = None
    folder_view: str | None = Field(default=None, pattern="^(tree|flat)$")
    sidebar_side: str | None = Field(default=None, pattern="^(left|right)$")
    sidebar_width: int | None = Field(default=None, ge=180, le=560)
    slideshow_interval: int | None = Field(default=None, ge=1, le=120)


class TagCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    color: str | None = None
    shortcut_key: str | None = Field(default=None, pattern="^([1-9])?$")


class TagUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    color: str | None = None
    shortcut_key: str | None = Field(default=None, pattern="^([1-9])?$")


class AttachTagRequest(BaseModel):
    tag_id: int | None = None
    tag_name: str | None = None
    color: str | None = None


class MarkDeleteRequest(BaseModel):
    marked: bool


class ApplyDeleteRequest(BaseModel):
    mode: str = Field(default="trash", pattern="^(trash|permanent)$")
    image_ids: list[int] | None = None


class MoveItem(BaseModel):
    image_id: int
    tag_id: int


class MoveByTagRequest(BaseModel):
    target_base_dir: str | None = None
    items: list[MoveItem] = Field(..., min_length=1)


class OpenFolderRequest(BaseModel):
    folder: str = ""


# ── Helpers ───────────────────────────────────────────────────────────────


def get_lan_ip() -> str:
    """Best-effort detection of local LAN IPv4 address for mobile access."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def open_in_file_manager(target: Path) -> None:
    """Open a local directory in the host OS file manager."""
    if os.name == "nt":
        try:
            subprocess.Popen(["explorer.exe", str(target)])
        except OSError:
            os.startfile(str(target))  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(target)])
    else:
        subprocess.Popen(["xdg-open", str(target)])


# ── App Factory ───────────────────────────────────────────────────────────


def create_app(
    db_path: Path | str = DEFAULT_DB_PATH,
    thumb_dir: Path | str = THUMBNAIL_CACHE_DIR,
    initial_root_dir: str | None = None,
) -> FastAPI:
    db = Database(db_path=db_path)
    thumbs = Path(thumb_dir)

    def _sync_initial_root() -> None:
        chosen_root = initial_root_dir or DEFAULT_ROOT_DIR or db.get_setting("root_dir", "")
        if chosen_root:
            p = Path(chosen_root).expanduser()
            if p.exists() and p.is_dir():
                resolved = str(p.resolve())
                db.set_setting("root_dir", resolved)
                scan_directory(resolved, db)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        _sync_initial_root()
        yield

    app = FastAPI(title="Local Image Viewer", version="1.0.0", lifespan=lifespan)

    @app.middleware("http")
    async def no_cache_ui_assets(request: Request, call_next):
        response = await call_next(request)
        if request.url.path == "/" or request.url.path.startswith("/static/"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"
        return response

    # When an explicit initial_root_dir is passed (e.g. in tests), scan immediately
    if initial_root_dir:
        _sync_initial_root()

    def current_root() -> str:
        return db.get_setting("root_dir", "")

    # ── Config & Scanning ─────────────────────────────────────────────

    @app.get("/api/config")
    def get_config() -> dict[str, Any]:
        root_dir = current_root()
        target_base_dir = db.get_setting("target_base_dir", "") or root_dir
        try:
            page_size = max(1, min(500, int(db.get_setting("page_size", "48"))))
        except ValueError:
            page_size = 48
        default_sort = db.get_setting("default_sort", "name_asc") or "name_asc"
        default_view = db.get_setting("default_view", "grid") or "grid"
        default_recursive = db.get_setting("default_recursive", "true").lower() != "false"
        folder_view = db.get_setting("folder_view", "tree") or "tree"
        sidebar_side = db.get_setting("sidebar_side", "left") or "left"
        try:
            sidebar_width = max(180, min(560, int(db.get_setting("sidebar_width", "270"))))
        except ValueError:
            sidebar_width = 270
        try:
            slideshow_interval = max(
                1, min(120, int(db.get_setting("slideshow_interval", "4")))
            )
        except ValueError:
            slideshow_interval = 4
        folders = db.list_folders(root_dir) if root_dir else []
        marked_count = len(db.get_marked_images(root_dir=root_dir)) if root_dir else 0
        total_count = sum(f["count"] for f in folders)
        return {
            "root_dir": root_dir,
            "target_base_dir": target_base_dir,
            "page_size": page_size,
            "default_sort": default_sort,
            "default_view": default_view,
            "default_recursive": default_recursive,
            "folder_view": folder_view,
            "sidebar_side": sidebar_side,
            "sidebar_width": sidebar_width,
            "slideshow_interval": slideshow_interval,
            "folders": folders,
            "total_count": total_count,
            "marked_count": marked_count,
            "lan_ip": get_lan_ip(),
        }

    @app.post("/api/config")
    def update_config(payload: ConfigUpdate) -> dict[str, Any]:
        scanned_count: int | None = None
        if payload.root_dir is not None:
            p = Path(payload.root_dir.strip()).expanduser()
            if not p.exists() or not p.is_dir():
                raise HTTPException(
                    status_code=400, detail=f"Directory not found: {payload.root_dir}"
                )
            resolved = str(p.resolve())
            previous_root = current_root()
            db.set_setting("root_dir", resolved)
            if resolved != previous_root:
                scanned_count = scan_directory(resolved, db)

        if payload.target_base_dir is not None:
            cleaned = payload.target_base_dir.strip()
            if cleaned:
                db.set_setting("target_base_dir", str(Path(cleaned).expanduser().resolve()))
            else:
                db.set_setting("target_base_dir", "")

        if payload.page_size is not None:
            db.set_setting("page_size", str(payload.page_size))
        if payload.default_sort is not None:
            db.set_setting("default_sort", payload.default_sort)
        if payload.default_view is not None:
            db.set_setting("default_view", payload.default_view)
        if payload.default_recursive is not None:
            db.set_setting("default_recursive", "true" if payload.default_recursive else "false")
        if payload.folder_view is not None:
            db.set_setting("folder_view", payload.folder_view)
        if payload.sidebar_side is not None:
            db.set_setting("sidebar_side", payload.sidebar_side)
        if payload.sidebar_width is not None:
            db.set_setting("sidebar_width", str(payload.sidebar_width))
        if payload.slideshow_interval is not None:
            db.set_setting("slideshow_interval", str(payload.slideshow_interval))

        cfg = get_config()
        if scanned_count is not None:
            cfg["scanned_count"] = scanned_count
        return cfg

    @app.post("/api/scan")
    def rescan() -> dict[str, Any]:
        root_dir = current_root()
        if not root_dir:
            raise HTTPException(status_code=400, detail="No root directory configured.")
        try:
            count = scan_directory(root_dir, db)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        cfg = get_config()
        cfg["scanned_count"] = count
        return cfg

    @app.post("/api/folders/open")
    def open_folder(payload: OpenFolderRequest) -> dict[str, Any]:
        root_dir = current_root()
        if not root_dir:
            raise HTTPException(status_code=400, detail="No root directory configured.")
        root = Path(root_dir).resolve()
        rel = payload.folder.strip().strip("/\\")
        target = (root / rel).resolve() if rel else root
        if not target.is_relative_to(root):
            raise HTTPException(status_code=400, detail="Invalid folder path.")
        if not target.exists() or not target.is_dir():
            raise HTTPException(status_code=404, detail="Folder not found on disk.")
        try:
            open_in_file_manager(target)
        except OSError as exc:
            raise HTTPException(
                status_code=500, detail=f"Could not open folder: {exc}"
            ) from exc
        return {"opened": str(target)}

    # ── Images ────────────────────────────────────────────────────────

    @app.get("/api/images")
    def list_images(
        folder: str | None = Query(default=None),
        recursive: bool = Query(default=True),
        tag_id: int | None = Query(default=None),
        untagged: bool = Query(default=False),
        marked: str = Query(default="all", pattern="^(all|marked|unmarked)$"),
        search: str = Query(default=""),
        sort: str = Query(default="name_asc"),
        seed: int | None = Query(default=None),
        limit: int | None = Query(default=None, ge=1, le=500),
        offset: int = Query(default=0, ge=0),
    ) -> dict[str, Any]:
        root_dir = current_root()
        if not root_dir:
            return {"images": [], "total": 0, "limit": limit, "offset": offset, "has_more": False}
        images, total = db.list_images_page(
            root_dir=root_dir,
            folder=folder,
            recursive=recursive,
            tag_id=tag_id,
            untagged_only=untagged,
            marked_filter=marked,
            search=search,
            sort=sort,
            limit=limit,
            offset=offset,
            seed=seed,
        )
        has_more = (offset + len(images)) < total
        return {
            "images": images,
            "total": total,
            "limit": limit,
            "offset": offset,
            "has_more": has_more,
        }

    @app.get("/api/images/{image_id}/file")
    def serve_image_file(image_id: int) -> FileResponse:
        img = db.get_image(image_id)
        if not img:
            raise HTTPException(status_code=404, detail="Image not found.")
        file_path = Path(img["file_path"])
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Image file missing on disk.")
        return FileResponse(
            path=file_path,
            headers={"Cache-Control": "public, max-age=3600"},
        )

    @app.get("/api/images/{image_id}/thumb")
    def serve_image_thumb(image_id: int) -> FileResponse:
        img = db.get_image(image_id)
        if not img:
            raise HTTPException(status_code=404, detail="Image not found.")
        file_path = Path(img["file_path"])
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Image file missing on disk.")
        thumb_path = get_or_create_thumbnail(file_path, cache_dir=thumbs)
        return FileResponse(
            path=thumb_path or file_path,
            headers={"Cache-Control": "public, max-age=86400"},
        )

    @app.post("/api/images/{image_id}/mark-delete")
    def mark_image_delete(image_id: int, payload: MarkDeleteRequest) -> dict[str, Any]:
        updated = db.set_marked_for_delete(image_id, payload.marked)
        if not updated:
            raise HTTPException(status_code=404, detail="Image not found.")
        return {"image": updated}

    @app.post("/api/images/apply-delete")
    def apply_marked_deletes(payload: ApplyDeleteRequest) -> dict[str, Any]:
        root_dir = current_root()
        if not root_dir:
            raise HTTPException(status_code=400, detail="No root directory configured.")
        result = apply_deletes(
            db=db, root_dir=root_dir, mode=payload.mode, image_ids=payload.image_ids
        )
        return result

    @app.post("/api/images/move-by-tag")
    def move_by_tag(payload: MoveByTagRequest) -> dict[str, Any]:
        root_dir = current_root()
        if not root_dir:
            raise HTTPException(status_code=400, detail="No root directory configured.")
        target_base = (
            payload.target_base_dir.strip()
            if payload.target_base_dir
            else (db.get_setting("target_base_dir", "") or root_dir)
        )
        pairs = [(item.image_id, item.tag_id) for item in payload.items]
        return move_images_by_tag(
            db=db,
            root_dir=root_dir,
            target_base_dir=target_base,
            image_tag_pairs=pairs,
        )

    # ── Tags ──────────────────────────────────────────────────────────

    @app.get("/api/tags")
    def list_tags() -> dict[str, Any]:
        root_dir = current_root()
        return {"tags": db.list_tags(root_dir=root_dir or None)}

    @app.post("/api/tags", status_code=201)
    def create_tag(payload: TagCreate) -> dict[str, Any]:
        try:
            tag = db.create_tag(
                payload.name, payload.color, shortcut_key=payload.shortcut_key
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"tag": tag}

    @app.patch("/api/tags/{tag_id}")
    def update_tag(tag_id: int, payload: TagUpdate) -> dict[str, Any]:
        update_shortcut = "shortcut_key" in payload.model_fields_set
        try:
            tag = db.rename_tag(
                tag_id,
                name=payload.name,
                color=payload.color,
                shortcut_key=payload.shortcut_key,
                update_shortcut=update_shortcut,
            )
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not tag:
            raise HTTPException(status_code=404, detail="Tag not found.")
        return {"tag": tag}

    @app.delete("/api/tags/{tag_id}")
    def delete_tag(tag_id: int) -> dict[str, Any]:
        deleted = db.delete_tag(tag_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Tag not found.")
        return {"deleted": True, "tag_id": tag_id}

    @app.post("/api/images/{image_id}/tags")
    def attach_tag_to_image(image_id: int, payload: AttachTagRequest) -> dict[str, Any]:
        if not db.get_image(image_id):
            raise HTTPException(status_code=404, detail="Image not found.")

        tag_id = payload.tag_id
        created_tag = None
        if tag_id is None:
            if not payload.tag_name or not payload.tag_name.strip():
                raise HTTPException(
                    status_code=400, detail="Provide either tag_id or tag_name."
                )
            created_tag = db.create_tag(payload.tag_name, payload.color)
            tag_id = created_tag["id"]
        elif not db.get_tag(tag_id):
            raise HTTPException(status_code=404, detail="Tag not found.")

        updated = db.attach_tag(image_id, tag_id)
        return {"image": updated, "tag": created_tag or db.get_tag(tag_id)}

    @app.delete("/api/images/{image_id}/tags/{tag_id}")
    def detach_tag_from_image(image_id: int, tag_id: int) -> dict[str, Any]:
        updated = db.detach_tag(image_id, tag_id)
        if not updated:
            raise HTTPException(status_code=404, detail="Image not found.")
        return {"image": updated}

    # ── Static Frontend ───────────────────────────────────────────────

    static_dir = BASE_DIR / "static"
    if static_dir.exists():
        app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

    @app.get("/", include_in_schema=False)
    def serve_index() -> FileResponse:
        return FileResponse(
            static_dir / "index.html",
            headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
        )

    return app


app = create_app()
