"""CLI launcher for the Local Image Viewer web application."""

from __future__ import annotations

import argparse
import os
import socket

import uvicorn


def detect_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run the Local Image Viewer web application."
    )
    parser.add_argument(
        "--dir",
        dest="root_dir",
        default="",
        help="Root directory of local images to browse (can also be changed in the UI).",
    )
    parser.add_argument(
        "--host",
        default="0.0.0.0",
        help="Host interface to bind (default: 0.0.0.0 for LAN/mobile access).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=8169,
        help="Port to listen on (default: 8169).",
    )
    parser.add_argument(
        "--reload",
        action="store_true",
        help="Enable auto-reload for development.",
    )
    parser.add_argument(
        "--access-log",
        action="store_true",
        help="Enable per-request HTTP access logs (disabled by default).",
    )
    args = parser.parse_args()

    if args.root_dir:
        os.environ["IMAGEVIEW_ROOT_DIR"] = args.root_dir

    lan_ip = detect_lan_ip()
    print("\nLocal Image Viewer starting:")
    print(f"  Desktop: http://127.0.0.1:{args.port}")
    if args.host == "0.0.0.0":
        print(f"  Mobile (same Wi-Fi): http://{lan_ip}:{args.port}")
    print()

    uvicorn.run(
        "app.main:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
        access_log=args.access_log,
    )


if __name__ == "__main__":
    main()
