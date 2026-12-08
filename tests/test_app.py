"""Automated end-to-end API & filesystem tests for Local Image Viewer."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app


def make_test_image(path: Path, color: tuple[int, int, int] = (80, 140, 220)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (640, 480), color=color)
    img.save(path, format="JPEG")
    return path


@pytest.fixture()
def env(tmp_path: Path):
    photos = tmp_path / "photos"
    make_test_image(photos / "alpha.jpg", (200, 50, 50))
    make_test_image(photos / "sub" / "beta.jpg", (50, 200, 50))
    make_test_image(photos / "sub" / "deep" / "gamma.jpg", (50, 50, 200))

    db_path = tmp_path / "test.db"
    thumb_dir = tmp_path / "thumbs"
    app = create_app(db_path=db_path, thumb_dir=thumb_dir, initial_root_dir=str(photos))
    client = TestClient(app)
    return {"client": client, "photos": photos, "db_path": db_path, "tmp": tmp_path}


def test_config_and_recursive_scan(env):
    client: TestClient = env["client"]

    cfg = client.get("/api/config").json()
    assert cfg["total_count"] == 3
    assert cfg["marked_count"] == 0
    folder_names = {f["folder"] for f in cfg["folders"]}
    assert folder_names == {"", "sub", "sub/deep"}

    # Recursive listing
    all_imgs = client.get("/api/images").json()["images"]
    assert len(all_imgs) == 3

    # Non-recursive filter for "sub"
    sub_only = client.get("/api/images", params={"folder": "sub", "recursive": False}).json()["images"]
    assert [i["filename"] for i in sub_only] == ["beta.jpg"]


def test_tag_lifecycle_and_sqlite_persistence(env):
    client: TestClient = env["client"]
    imgs = client.get("/api/images").json()["images"]
    img_id = imgs[0]["id"]

    # Create tag
    t1 = client.post("/api/tags", json={"name": "Favorites"}).json()["tag"]
    assert t1["name"] == "Favorites"

    # Attach existing tag
    resp = client.post(f"/api/images/{img_id}/tags", json={"tag_id": t1["id"]})
    assert resp.status_code == 200
    assert [t["name"] for t in resp.json()["image"]["tags"]] == ["Favorites"]

    # Create & attach in one call
    resp2 = client.post(f"/api/images/{img_id}/tags", json={"tag_name": "Travel"})
    assert resp2.status_code == 200
    assert {t["name"] for t in resp2.json()["image"]["tags"]} == {"Favorites", "Travel"}

    # Verify directly in SQLite that filename, file_path, and tags are persisted
    conn = sqlite3.connect(str(env["db_path"]))
    rows = conn.execute(
        """
        SELECT i.filename, i.file_path, t.name
        FROM images i
        JOIN image_tags it ON it.image_id = i.id
        JOIN tags t ON t.id = it.tag_id
        WHERE i.id = ?
        """,
        (img_id,),
    ).fetchall()
    conn.close()
    assert len(rows) == 2
    assert rows[0][0] == imgs[0]["filename"]
    assert rows[0][1] == imgs[0]["file_path"]

    # Filter by tag
    filtered = client.get("/api/images", params={"tag_id": t1["id"]}).json()["images"]
    assert len(filtered) == 1 and filtered[0]["id"] == img_id

    # Detach tag
    det = client.delete(f"/api/images/{img_id}/tags/{t1['id']}").json()["image"]
    assert [t["name"] for t in det["tags"]] == ["Travel"]

    # Delete tag
    del_resp = client.delete(f"/api/tags/{t1['id']}")
    assert del_resp.status_code == 200
    remaining_tags = [t["name"] for t in client.get("/api/tags").json()["tags"]]
    assert remaining_tags == ["Travel"]


def test_file_and_thumbnail_serving(env):
    client: TestClient = env["client"]
    img = client.get("/api/images").json()["images"][0]

    file_resp = client.get(f"/api/images/{img['id']}/file")
    assert file_resp.status_code == 200
    assert file_resp.headers["content-type"].startswith("image/")

    thumb_resp = client.get(f"/api/images/{img['id']}/thumb")
    assert thumb_resp.status_code == 200
    assert thumb_resp.headers["content-type"] == "image/jpeg"


def test_soft_mark_and_apply_delete_trash_and_permanent(env):
    client: TestClient = env["client"]
    imgs = client.get("/api/images").json()["images"]
    img_trash = imgs[0]
    img_perm = imgs[1]

    # Create companion .txt sidecar files with the same base name
    txt_trash = Path(img_trash["file_path"]).with_suffix(".txt")
    txt_trash.write_text("trash sidecar", encoding="utf-8")
    txt_perm = Path(img_perm["file_path"]).with_suffix(".txt")
    txt_perm.write_text("perm sidecar", encoding="utf-8")

    # Soft-mark first image and move to _trash (moves companion .txt too)
    client.post(f"/api/images/{img_trash['id']}/mark-delete", json={"marked": True})
    res_trash = client.post("/api/images/apply-delete", json={"mode": "trash"}).json()
    assert res_trash["deleted_count"] == 1
    assert not Path(img_trash["file_path"]).exists()
    assert not txt_trash.exists()
    assert (env["photos"] / "_trash" / img_trash["filename"]).exists()
    assert (env["photos"] / "_trash" / txt_trash.name).exists()

    # Soft-mark second image and permanently delete (deletes companion .txt too)
    client.post(f"/api/images/{img_perm['id']}/mark-delete", json={"marked": True})
    res_perm = client.post("/api/images/apply-delete", json={"mode": "permanent"}).json()
    assert res_perm["deleted_count"] == 1
    assert not Path(img_perm["file_path"]).exists()
    assert not txt_perm.exists()

    # Only 1 image remains
    assert len(client.get("/api/images").json()["images"]) == 1


def test_move_by_tag_updates_disk_and_db(env):
    client: TestClient = env["client"]
    img = client.get("/api/images").json()["images"][0]
    tag = client.post("/api/tags", json={"name": "Nature"}).json()["tag"]
    client.post(f"/api/images/{img['id']}/tags", json={"tag_id": tag["id"]})

    # Create both <stem>.txt and <filename>.txt sidecars
    txt_stem = Path(img["file_path"]).with_suffix(".txt")
    txt_stem.write_text("stem caption", encoding="utf-8")
    txt_full = Path(f"{img['file_path']}.txt")
    txt_full.write_text("full caption", encoding="utf-8")

    target_base = env["photos"] / "sorted"
    move_res = client.post(
        "/api/images/move-by-tag",
        json={
            "target_base_dir": str(target_base),
            "items": [{"image_id": img["id"], "tag_id": tag["id"]}],
        },
    ).json()

    assert move_res["moved_count"] == 1
    dest_file = target_base / "Nature" / img["filename"]
    assert dest_file.exists()
    assert not Path(img["file_path"]).exists()
    assert not txt_stem.exists()
    assert not txt_full.exists()
    assert dest_file.with_suffix(".txt").exists()
    assert Path(f"{dest_file}.txt").exists()

    # Tag association is still preserved after moving
    updated = move_res["moved"][0]["image"]
    assert Path(updated["file_path"]).resolve() == dest_file.resolve()
    assert [t["name"] for t in updated["tags"]] == ["Nature"]


def test_frontend_index_served(env):
    client: TestClient = env["client"]
    resp = client.get("/")
    assert resp.status_code == 200
    assert "ImageView" in resp.text


def test_images_pagination(env):
    client: TestClient = env["client"]

    # Page 1: limit=2, offset=0 -> 2 of 3 images, has_more=True
    p1 = client.get("/api/images", params={"limit": 2, "offset": 0}).json()
    assert p1["total"] == 3
    assert len(p1["images"]) == 2
    assert p1["has_more"] is True

    # Page 2: limit=2, offset=2 -> remaining 1 of 3 images, has_more=False
    p2 = client.get("/api/images", params={"limit": 2, "offset": 2}).json()
    assert p2["total"] == 3
    assert len(p2["images"]) == 1
    assert p2["has_more"] is False

    # No overlap between pages
    ids_p1 = {i["id"] for i in p1["images"]}
    ids_p2 = {i["id"] for i in p2["images"]}
    assert ids_p1.isdisjoint(ids_p2)


def test_settings_persisted_across_sessions(env):
    client: TestClient = env["client"]

    # Update configurable preferences
    res = client.post(
        "/api/config",
        json={
            "page_size": 20,
            "default_sort": "date_desc",
            "default_view": "carousel",
            "default_recursive": False,
            "folder_view": "flat",
            "sidebar_side": "right",
            "sidebar_width": 340,
            "slideshow_interval": 7,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["page_size"] == 20
    assert body["default_sort"] == "date_desc"
    assert body["default_view"] == "carousel"
    assert body["default_recursive"] is False
    assert body["folder_view"] == "flat"
    assert body["sidebar_side"] == "right"
    assert body["sidebar_width"] == 340
    assert body["slideshow_interval"] == 7

    # Simulate a fresh app reload against the same SQLite DB
    reloaded_app = create_app(
        db_path=env["db_path"],
        thumb_dir=env["tmp"] / "thumbs",
    )
    reloaded_client = TestClient(reloaded_app)
    cfg = reloaded_client.get("/api/config").json()
    assert cfg["page_size"] == 20
    assert cfg["default_sort"] == "date_desc"
    assert cfg["default_view"] == "carousel"
    assert cfg["default_recursive"] is False
    assert cfg["folder_view"] == "flat"
    assert cfg["sidebar_side"] == "right"
    assert cfg["sidebar_width"] == 340
    assert cfg["slideshow_interval"] == 7


def test_seeded_shuffle_pagination(env):
    client: TestClient = env["client"]

    p1 = client.get(
        "/api/images", params={"sort": "shuffle", "seed": 42, "limit": 2, "offset": 0}
    ).json()
    p2 = client.get(
        "/api/images", params={"sort": "shuffle", "seed": 42, "limit": 2, "offset": 2}
    ).json()

    ids_p1 = [i["id"] for i in p1["images"]]
    ids_p2 = [i["id"] for i in p2["images"]]
    assert len(ids_p1) == 2
    assert len(ids_p2) == 1
    assert set(ids_p1).isdisjoint(set(ids_p2))

    # Same seed returns deterministic order
    p1_repeat = client.get(
        "/api/images", params={"sort": "shuffle", "seed": 42, "limit": 2, "offset": 0}
    ).json()
    assert [i["id"] for i in p1_repeat["images"]] == ids_p1


def test_open_folder_in_file_manager(env, monkeypatch):
    import app.main as main_mod

    opened: list[Path] = []
    monkeypatch.setattr(main_mod, "open_in_file_manager", lambda p: opened.append(p))

    client: TestClient = env["client"]
    resp = client.post("/api/folders/open", json={"folder": "sub/deep"})
    assert resp.status_code == 200
    assert opened == [(env["photos"] / "sub" / "deep").resolve()]

    # Path traversal outside root_dir is rejected
    bad = client.post("/api/folders/open", json={"folder": "../../"})
    assert bad.status_code == 400


def test_tag_shortcut_keys(env):
    client: TestClient = env["client"]

    t1 = client.post("/api/tags", json={"name": "One"}).json()["tag"]
    t2 = client.post("/api/tags", json={"name": "Two"}).json()["tag"]
    assert t1["shortcut_key"] == "1"
    assert t2["shortcut_key"] == "2"

    # Reassign key "1" to t2 -> automatically clears "1" from t1
    upd = client.patch(f"/api/tags/{t2['id']}", json={"shortcut_key": "1"}).json()["tag"]
    assert upd["shortcut_key"] == "1"

    tags = {t["id"]: t["shortcut_key"] for t in client.get("/api/tags").json()["tags"]}
    assert tags[t2["id"]] == "1"
    assert tags[t1["id"]] is None

    # Clear shortcut key with empty string
    clr = client.patch(f"/api/tags/{t2['id']}", json={"shortcut_key": ""}).json()["tag"]
    assert clr["shortcut_key"] is None





