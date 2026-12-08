"""SQLite database layer for images, tags, and application settings."""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from app.config import DEFAULT_DB_PATH, TAG_COLORS

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS images (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    filename          TEXT NOT NULL,
    file_path         TEXT NOT NULL UNIQUE,
    rel_path          TEXT NOT NULL DEFAULT '',
    folder            TEXT NOT NULL DEFAULT '',
    file_size         INTEGER NOT NULL DEFAULT 0,
    mtime             REAL NOT NULL DEFAULT 0,
    marked_for_delete INTEGER NOT NULL DEFAULT 0,
    created_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_images_folder ON images(folder);
CREATE INDEX IF NOT EXISTS idx_images_marked ON images(marked_for_delete);

CREATE TABLE IF NOT EXISTS tags (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    color        TEXT NOT NULL DEFAULT '#6366f1',
    shortcut_key TEXT DEFAULT NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS image_tags (
    image_id   INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
    tag_id     INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (image_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_image_tags_tag ON image_tags(tag_id);
"""


class Database:
    """Thin, synchronous SQLite wrapper with foreign keys and WAL mode."""

    def __init__(self, db_path: Path | str = DEFAULT_DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self.connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(SCHEMA_SQL)
            # Lightweight migration for existing databases
            cols = {
                r["name"] for r in conn.execute("PRAGMA table_info(tags)").fetchall()
            }
            if "shortcut_key" not in cols:
                conn.execute("ALTER TABLE tags ADD COLUMN shortcut_key TEXT DEFAULT NULL")
                # Auto-assign keys 1-9 to existing tags in order so shortcuts work right away
                existing_tags = conn.execute(
                    "SELECT id FROM tags ORDER BY name COLLATE NOCASE ASC LIMIT 9"
                ).fetchall()
                for idx, row in enumerate(existing_tags, start=1):
                    conn.execute(
                        "UPDATE tags SET shortcut_key = ? WHERE id = ?",
                        (str(idx), row["id"]),
                    )

    # ── Settings ──────────────────────────────────────────────────────────

    def get_setting(self, key: str, default: str = "") -> str:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT value FROM settings WHERE key = ?", (key,)
            ).fetchone()
            return row["value"] if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO settings (key, value) VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (key, value),
            )

    # ── Images ────────────────────────────────────────────────────────────

    def upsert_scanned_images(
        self, root_dir: str, records: list[dict[str, Any]]
    ) -> int:
        """Upsert discovered images and prune missing files under root_dir."""
        normalized_root = str(Path(root_dir).resolve())
        seen_paths = {r["file_path"] for r in records}

        with self.connect() as conn:
            for rec in records:
                conn.execute(
                    """
                    INSERT INTO images (filename, file_path, rel_path, folder, file_size, mtime)
                    VALUES (:filename, :file_path, :rel_path, :folder, :file_size, :mtime)
                    ON CONFLICT(file_path) DO UPDATE SET
                        filename = excluded.filename,
                        rel_path = excluded.rel_path,
                        folder = excluded.folder,
                        file_size = excluded.file_size,
                        mtime = excluded.mtime,
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    rec,
                )

            # Remove stale rows that belonged to this root_dir but no longer exist on disk
            prefix_slash = normalized_root.rstrip("\\/") + "\\"
            prefix_fwd = normalized_root.rstrip("\\/") + "/"
            existing = conn.execute(
                "SELECT id, file_path FROM images WHERE file_path LIKE ? OR file_path LIKE ?",
                (prefix_slash + "%", prefix_fwd + "%"),
            ).fetchall()
            stale_ids = [
                row["id"] for row in existing if row["file_path"] not in seen_paths
            ]
            if stale_ids:
                placeholders = ",".join("?" for _ in stale_ids)
                conn.execute(
                    f"DELETE FROM images WHERE id IN ({placeholders})", stale_ids
                )

        return len(records)

    def _attach_tags(
        self, conn: sqlite3.Connection, image_rows: list[sqlite3.Row]
    ) -> list[dict[str, Any]]:
        if not image_rows:
            return []
        ids = [r["id"] for r in image_rows]
        placeholders = ",".join("?" for _ in ids)
        tag_rows = conn.execute(
            f"""
            SELECT it.image_id, t.id, t.name, t.color, t.shortcut_key
            FROM image_tags it
            JOIN tags t ON t.id = it.tag_id
            WHERE it.image_id IN ({placeholders})
            ORDER BY t.name COLLATE NOCASE
            """,
            ids,
        ).fetchall()

        tags_by_image: dict[int, list[dict[str, Any]]] = {i: [] for i in ids}
        for tr in tag_rows:
            tags_by_image[tr["image_id"]].append(
                {
                    "id": tr["id"],
                    "name": tr["name"],
                    "color": tr["color"],
                    "shortcut_key": tr["shortcut_key"],
                }
            )

        result: list[dict[str, Any]] = []
        for r in image_rows:
            item = dict(r)
            item["marked_for_delete"] = bool(item["marked_for_delete"])
            item["tags"] = tags_by_image.get(item["id"], [])
            result.append(item)
        return result

    def list_images(
        self,
        root_dir: str | None = None,
        folder: str | None = None,
        recursive: bool = True,
        tag_id: int | None = None,
        untagged_only: bool = False,
        marked_filter: str = "all",  # "all" | "marked" | "unmarked"
        search: str = "",
        sort: str = "name_asc",
        limit: int | None = None,
        offset: int = 0,
        seed: int | None = None,
    ) -> list[dict[str, Any]]:
        images, _ = self.list_images_page(
            root_dir=root_dir,
            folder=folder,
            recursive=recursive,
            tag_id=tag_id,
            untagged_only=untagged_only,
            marked_filter=marked_filter,
            search=search,
            sort=sort,
            limit=limit,
            offset=offset,
            seed=seed,
        )
        return images

    def list_images_page(
        self,
        root_dir: str | None = None,
        folder: str | None = None,
        recursive: bool = True,
        tag_id: int | None = None,
        untagged_only: bool = False,
        marked_filter: str = "all",  # "all" | "marked" | "unmarked"
        search: str = "",
        sort: str = "name_asc",
        limit: int | None = None,
        offset: int = 0,
        seed: int | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        clauses: list[str] = []
        params: list[Any] = []

        if root_dir:
            norm = str(Path(root_dir).resolve()).rstrip("\\/")
            clauses.append("(i.file_path LIKE ? OR i.file_path LIKE ?)")
            params.extend([norm + "\\%", norm + "/%"])

        if folder is not None:
            clean_folder = folder.strip("/")
            if recursive:
                if clean_folder:
                    clauses.append("(i.folder = ? OR i.folder LIKE ?)")
                    params.extend([clean_folder, clean_folder + "/%"])
            else:
                clauses.append("i.folder = ?")
                params.append(clean_folder)

        if tag_id is not None:
            clauses.append(
                "EXISTS (SELECT 1 FROM image_tags it WHERE it.image_id = i.id AND it.tag_id = ?)"
            )
            params.append(tag_id)
        elif untagged_only:
            clauses.append(
                "NOT EXISTS (SELECT 1 FROM image_tags it WHERE it.image_id = i.id)"
            )

        if marked_filter == "marked":
            clauses.append("i.marked_for_delete = 1")
        elif marked_filter == "unmarked":
            clauses.append("i.marked_for_delete = 0")

        if search:
            clauses.append("(i.filename LIKE ? OR i.rel_path LIKE ?)")
            like = f"%{search}%"
            params.extend([like, like])

        where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""

        order_map = {
            "name_asc": "i.folder ASC, i.filename COLLATE NOCASE ASC",
            "name_desc": "i.folder DESC, i.filename COLLATE NOCASE DESC",
            "date_desc": "i.mtime DESC, i.filename COLLATE NOCASE ASC",
            "date_asc": "i.mtime ASC, i.filename COLLATE NOCASE ASC",
            "size_desc": "i.file_size DESC",
            "size_asc": "i.file_size ASC",
        }
        order_params: list[Any] = []
        if sort == "shuffle":
            s = abs(int(seed or 1)) % 2147483647
            # Deterministic two-step LCG/Knuth hash for stable paginated shuffling
            order_sql = (
                "(((((i.id * 2654435761) + ?) & 2147483647) * 1103515245 + 12345) & 2147483647) ASC, "
                "i.id ASC"
            )
            order_params.append(s)
        else:
            order_sql = order_map.get(sort, order_map["name_asc"])

        with self.connect() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) FROM images i {where_sql}",
                params,
            ).fetchone()[0]

            query = f"SELECT i.* FROM images i {where_sql} ORDER BY {order_sql}"
            query_params = list(params) + order_params
            if limit is not None:
                query += " LIMIT ? OFFSET ?"
                query_params.extend([limit, max(0, offset)])

            rows = conn.execute(query, query_params).fetchall()
            return self._attach_tags(conn, rows), total

    def get_image(self, image_id: int) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM images WHERE id = ?", (image_id,)
            ).fetchone()
            if not row:
                return None
            return self._attach_tags(conn, [row])[0]

    def get_images_by_ids(self, image_ids: list[int]) -> list[dict[str, Any]]:
        if not image_ids:
            return []
        placeholders = ",".join("?" for _ in image_ids)
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM images WHERE id IN ({placeholders})", image_ids
            ).fetchall()
            return self._attach_tags(conn, rows)

    def list_folders(self, root_dir: str) -> list[dict[str, Any]]:
        norm = str(Path(root_dir).resolve()).rstrip("\\/")
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT folder, COUNT(*) AS count
                FROM images
                WHERE file_path LIKE ? OR file_path LIKE ?
                GROUP BY folder
                ORDER BY folder COLLATE NOCASE ASC
                """,
                (norm + "\\%", norm + "/%"),
            ).fetchall()
            return [{"folder": r["folder"], "count": r["count"]} for r in rows]

    def set_marked_for_delete(self, image_id: int, marked: bool) -> dict[str, Any] | None:
        with self.connect() as conn:
            conn.execute(
                """
                UPDATE images
                SET marked_for_delete = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (1 if marked else 0, image_id),
            )
            row = conn.execute(
                "SELECT * FROM images WHERE id = ?", (image_id,)
            ).fetchone()
            if not row:
                return None
            return self._attach_tags(conn, [row])[0]

    def get_marked_images(self, root_dir: str | None = None) -> list[dict[str, Any]]:
        return self.list_images(root_dir=root_dir, marked_filter="marked")

    def delete_image_records(self, image_ids: list[int]) -> int:
        if not image_ids:
            return 0
        placeholders = ",".join("?" for _ in image_ids)
        with self.connect() as conn:
            cur = conn.execute(
                f"DELETE FROM images WHERE id IN ({placeholders})", image_ids
            )
            return cur.rowcount

    def update_image_path(
        self, image_id: int, new_path: str, new_rel_path: str, new_folder: str
    ) -> dict[str, Any] | None:
        new_name = Path(new_path).name
        with self.connect() as conn:
            conn.execute(
                """
                UPDATE images
                SET filename = ?, file_path = ?, rel_path = ?, folder = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (new_name, new_path, new_rel_path, new_folder, image_id),
            )
            row = conn.execute(
                "SELECT * FROM images WHERE id = ?", (image_id,)
            ).fetchone()
            if not row:
                return None
            return self._attach_tags(conn, [row])[0]

    # ── Tags ──────────────────────────────────────────────────────────────

    @staticmethod
    def _normalize_shortcut(key: str | None) -> str | None:
        if key is None:
            return None
        cleaned = str(key).strip()
        if not cleaned:
            return None
        if cleaned not in {"1", "2", "3", "4", "5", "6", "7", "8", "9"}:
            raise ValueError("Shortcut key must be a digit from 1 to 9.")
        return cleaned

    def list_tags(self, root_dir: str | None = None) -> list[dict[str, Any]]:
        with self.connect() as conn:
            if root_dir:
                norm = str(Path(root_dir).resolve()).rstrip("\\/")
                rows = conn.execute(
                    """
                    SELECT t.id, t.name, t.color, t.shortcut_key, t.created_at,
                           COUNT(CASE WHEN i.file_path LIKE ? OR i.file_path LIKE ? THEN 1 END) AS image_count
                    FROM tags t
                    LEFT JOIN image_tags it ON it.tag_id = t.id
                    LEFT JOIN images i ON i.id = it.image_id
                    GROUP BY t.id
                    ORDER BY CASE WHEN t.shortcut_key IS NULL THEN 1 ELSE 0 END,
                             t.shortcut_key ASC,
                             t.name COLLATE NOCASE ASC
                    """,
                    (norm + "\\%", norm + "/%"),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT t.id, t.name, t.color, t.shortcut_key, t.created_at,
                           COUNT(it.image_id) AS image_count
                    FROM tags t
                    LEFT JOIN image_tags it ON it.tag_id = t.id
                    GROUP BY t.id
                    ORDER BY CASE WHEN t.shortcut_key IS NULL THEN 1 ELSE 0 END,
                             t.shortcut_key ASC,
                             t.name COLLATE NOCASE ASC
                    """
                ).fetchall()
            return [dict(r) for r in rows]

    def get_tag(self, tag_id: int) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT id, name, color, shortcut_key, created_at FROM tags WHERE id = ?",
                (tag_id,),
            ).fetchone()
            return dict(row) if row else None

    def create_tag(
        self, name: str, color: str | None = None, shortcut_key: str | None = None
    ) -> dict[str, Any]:
        clean = name.strip()
        if not clean:
            raise ValueError("Tag name cannot be empty.")

        norm_key = self._normalize_shortcut(shortcut_key)

        with self.connect() as conn:
            existing = conn.execute(
                "SELECT id, name, color, shortcut_key, created_at FROM tags WHERE name = ?",
                (clean,),
            ).fetchone()
            if existing:
                return dict(existing)

            if not color:
                count = conn.execute("SELECT COUNT(*) FROM tags").fetchone()[0]
                color = TAG_COLORS[count % len(TAG_COLORS)]

            if norm_key is None:
                used = {
                    r["shortcut_key"]
                    for r in conn.execute(
                        "SELECT shortcut_key FROM tags WHERE shortcut_key IS NOT NULL"
                    ).fetchall()
                }
                for candidate in ("1", "2", "3", "4", "5", "6", "7", "8", "9"):
                    if candidate not in used:
                        norm_key = candidate
                        break
            else:
                conn.execute(
                    "UPDATE tags SET shortcut_key = NULL WHERE shortcut_key = ?",
                    (norm_key,),
                )

            cur = conn.execute(
                "INSERT INTO tags (name, color, shortcut_key) VALUES (?, ?, ?)",
                (clean, color, norm_key),
            )
            row = conn.execute(
                "SELECT id, name, color, shortcut_key, created_at FROM tags WHERE id = ?",
                (cur.lastrowid,),
            ).fetchone()
            return dict(row)

    def rename_tag(
        self,
        tag_id: int,
        name: str | None = None,
        color: str | None = None,
        shortcut_key: str | None = None,
        update_shortcut: bool = False,
    ) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT id, name, color, shortcut_key FROM tags WHERE id = ?", (tag_id,)
            ).fetchone()
            if not row:
                return None
            new_name = name.strip() if name is not None else row["name"]
            if not new_name:
                raise ValueError("Tag name cannot be empty.")
            new_color = color if color else row["color"]
            new_shortcut = row["shortcut_key"]
            if update_shortcut:
                new_shortcut = self._normalize_shortcut(shortcut_key)
                if new_shortcut is not None:
                    conn.execute(
                        "UPDATE tags SET shortcut_key = NULL WHERE shortcut_key = ? AND id != ?",
                        (new_shortcut, tag_id),
                    )
            conn.execute(
                "UPDATE tags SET name = ?, color = ?, shortcut_key = ? WHERE id = ?",
                (new_name, new_color, new_shortcut, tag_id),
            )
            updated = conn.execute(
                "SELECT id, name, color, shortcut_key, created_at FROM tags WHERE id = ?",
                (tag_id,),
            ).fetchone()
            return dict(updated)

    def delete_tag(self, tag_id: int) -> bool:
        with self.connect() as conn:
            cur = conn.execute("DELETE FROM tags WHERE id = ?", (tag_id,))
            return cur.rowcount > 0

    def attach_tag(self, image_id: int, tag_id: int) -> dict[str, Any] | None:
        with self.connect() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO image_tags (image_id, tag_id) VALUES (?, ?)",
                (image_id, tag_id),
            )
            conn.execute(
                "UPDATE images SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (image_id,),
            )
            row = conn.execute(
                "SELECT * FROM images WHERE id = ?", (image_id,)
            ).fetchone()
            if not row:
                return None
            return self._attach_tags(conn, [row])[0]

    def detach_tag(self, image_id: int, tag_id: int) -> dict[str, Any] | None:
        with self.connect() as conn:
            conn.execute(
                "DELETE FROM image_tags WHERE image_id = ? AND tag_id = ?",
                (image_id, tag_id),
            )
            conn.execute(
                "UPDATE images SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (image_id,),
            )
            row = conn.execute(
                "SELECT * FROM images WHERE id = ?", (image_id,)
            ).fetchone()
            if not row:
                return None
            return self._attach_tags(conn, [row])[0]
