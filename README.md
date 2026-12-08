# Minchu (ImageView) — Local Image Viewer & Tagger

A lightweight, self-hosted web application for browsing, tagging, organizing, and cleaning up local image folders from both desktop and mobile browsers.

## Features

- **Recursive Folder Browsing**: Configure any local root folder via CLI, environment variable, or the in-app Settings dialog, with subfolder tree/flat views and recursive toggle.
- **Grid, Carousel & Fullscreen Views**:
  - **Grid** with server-cached thumbnails for fast loading over Wi-Fi on mobile.
  - **Carousel** with filmstrip navigation, keyboard arrows, and touch swipe support.
  - **Fullscreen Lightbox** with keyboard shortcuts (`←`/`→`, `1`–`9` tag shortcuts, `D` mark delete, `M` move, `Esc` close) and native fullscreen mode.
- **Tagging Stored in SQLite**: Create, attach, detach, filter, and delete tags with customizable colors and keyboard shortcuts. Every image's metadata, tag assignments, and delete status are persisted in a local SQLite database (`data/imageview.db`).
- **Safe Soft-Delete Workflow**: Mark images for deletion in the DB, review them in the **Trash** modal, then either move them to `<root>/_trash/` or permanently delete them (including companion `.txt` sidecar files).
- **Move by Tag**: Move individual or bulk tagged images into `<target_dir>/<tag_name>/`, prompting you to pick the destination tag whenever an image has multiple tags.
- **Mobile Ready**: Responsive dark UI, touch swipe gestures, slide-over sidebar drawer, and binds to `0.0.0.0` so any phone on the same Wi-Fi can open it.

## Tech Stack

- **Backend**: Python + FastAPI + Uvicorn
- **Database**: Python built-in `sqlite3` (no ORM boilerplate)
- **Thumbnails**: Pillow (cached on disk in `data/thumbs/`)
- **Frontend**: Plain HTML, CSS, and Vanilla JavaScript (zero Node/build step)

## Quick Start

1. **Clone the repository:**
   ```bash
   git clone https://github.com/rptrcode/minchu.git
   cd minchu
   ```

2. **Create a virtual environment and install dependencies:**
   ```powershell
   # Windows (PowerShell)
   python -m venv .venv
   .\.venv\Scripts\pip install -r requirements.txt
   ```
   ```bash
   # macOS / Linux
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

3. **Run the server:**
   ```powershell
   # Windows
   .\.venv\Scripts\python run.py --dir "C:\path\to\your\images"
   ```
   ```bash
   # macOS / Linux
   python run.py --dir "/path/to/your/images"
   ```
   You can also start without `--dir` and configure the folder from the ⚙ **Settings** button in the UI.

4. **Open in your browser:**
   - Desktop: `http://127.0.0.1:8169`
   - Mobile (same Wi-Fi): open the LAN URL printed in the terminal (also visible in ⚙ Settings).

## Configuration

### Environment Variables

See [`.env.example`](.env.example) for supported environment variables:

| Variable | Description | Default |
| --- | --- | --- |
| `IMAGEVIEW_ROOT_DIR` | Root directory of local images to browse | `""` (set via CLI or UI) |
| `IMAGEVIEW_DB_PATH` | Path to the SQLite database file | `./data/imageview.db` |
| `IMAGEVIEW_THUMB_DIR` | Directory for cached JPEG thumbnails | `./data/thumbs` |

### CLI Options

```text
python run.py [--dir PATH] [--host 0.0.0.0] [--port 8169] [--reload] [--access-log]
```

### App Settings (`POST /api/config`)

Runtime preferences (persisted in SQLite and editable from the UI Settings dialog) follow the schema shown in [`config.example.json`](config.example.json).

## Project Structure

```text
minchu/
├── app/
│   ├── config.py          # Paths, supported extensions, thumbnail settings
│   ├── database.py        # SQLite schema & CRUD helpers
│   ├── scanner.py         # Recursive scan, move-by-tag, trash/permanent delete
│   ├── thumbnails.py      # Cached Pillow thumbnail generation
│   └── main.py            # FastAPI routes & static file serving
├── static/
│   ├── index.html         # Single-page UI
│   ├── css/styles.css     # Responsive dark theme
│   └── js/
│       ├── api.js         # Backend API wrapper
│       └── app.js         # UI state, views, gestures, modals
├── tests/
│   └── test_app.py        # Pytest suite
├── .env.example           # Example environment variables
├── config.example.json    # Example runtime settings payload
├── pyproject.toml         # Pytest configuration
├── requirements.txt       # Python dependencies
└── run.py                 # CLI launcher
```

## Running Tests

```powershell
.\.venv\Scripts\pytest -v
```
