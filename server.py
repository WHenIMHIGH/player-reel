#!/usr/bin/env python3
"""Player Reel, local version: serves the app at http://127.0.0.1:8765/ and opens it in your browser.

    python3 server.py               (Windows: py server.py, or double-click start.bat; macOS: start.command)
    python3 server.py --no-browser  only start the server
    python3 server.py --port 9000   another port (the browser keeps settings per address, so stick to one)
    python3 server.py --stay        keep running until Ctrl+C (default: stops 5 min after the app is closed)

Needs only Python 3.8+. If ffmpeg is installed (and on the PATH), recordings can also be saved as MOV, and MP4s get
tidied up by ffmpeg (steady 30 fps, H.264 + AAC): POST /api/convert?format=mp4|mov with the recorded video as body.
Only this computer can reach the server (127.0.0.1).
"""
import argparse
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
FORMATS = {"mp4": "video/mp4", "mov": "video/quicktime"}
MAX_UPLOAD = 4 * 1024**3
# Some Windows setups map .js to text/plain, which stops the app from loading: set the types ourselves.
TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
         ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ttf": "font/ttf",
         ".woff": "font/woff", ".woff2": "font/woff2", ".json": "application/json", ".txt": "text/plain"}
last_ping = time.time()


def ffmpeg_ok():
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def has_audio(path):
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", path],
        capture_output=True, text=True,
    )
    return bool(probe.stdout.strip())


def convert(src, dst):
    """Same settings as to_mp4.sh: 1080x1920, steady 30 fps, H.264 (+ AAC when there is sound)."""
    audio = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"] if has_audio(src) else ["-an"]
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", src,
        "-vf", "scale=1080:1920:flags=lanczos,fps=30,format=yuv420p",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-profile:v", "high", "-movflags", "+faststart",
        *audio, dst,
    ]
    return subprocess.run(cmd, capture_output=True, text=True, timeout=3600)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TYPES}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # always load the newest app files
        super().end_headers()

    def send_json(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        global last_ping
        if self.path.split("?")[0] == "/api/ping":
            last_ping = time.time()
            return self.send_json(200, {"ok": True, "app": "player-reel", "convert": sorted(FORMATS) if ffmpeg_ok() else []})
        super().do_GET()

    def do_POST(self):
        global last_ping
        url = urllib.parse.urlparse(self.path)
        if url.path != "/api/convert":
            return self.send_json(404, {"error": "unknown address"})
        fmt = urllib.parse.parse_qs(url.query).get("format", ["mp4"])[0]
        if fmt not in FORMATS:
            return self.send_json(400, {"error": "format must be mp4 or mov"})
        if not ffmpeg_ok():
            return self.send_json(501, {"error": "ffmpeg isn't installed"})
        size = int(self.headers.get("Content-Length") or 0)
        if not 0 < size <= MAX_UPLOAD:
            return self.send_json(400, {"error": "no video received"})
        last_ping = time.time()
        ext = "mp4" if "mp4" in (self.headers.get("Content-Type") or "") else "webm"
        with tempfile.TemporaryDirectory(prefix="player-reel-") as tmp:
            src, dst = os.path.join(tmp, "in." + ext), os.path.join(tmp, "out." + fmt)
            with open(src, "wb") as f:
                left = size
                while left:
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        break
                    f.write(chunk)
                    left -= len(chunk)
            if left:
                return self.send_json(400, {"error": "the video arrived incomplete"})
            result = convert(src, dst)
            last_ping = time.time()
            if result.returncode != 0 or not os.path.exists(dst):
                return self.send_json(500, {"error": (result.stderr or "ffmpeg failed").strip()[-400:]})
            self.send_response(200)
            self.send_header("Content-Type", FORMATS[fmt])
            self.send_header("Content-Length", str(os.path.getsize(dst)))
            self.end_headers()
            with open(dst, "rb") as f:
                shutil.copyfileobj(f, self.wfile)


def stop_when_idle(server, limit):
    while True:
        time.sleep(min(15, limit / 2))
        if time.time() - last_ping > limit:
            server.shutdown()
            return


def running_here(url):
    """'ours' if a Player Reel server already answers at url, 'other' if something else does, None if free."""
    try:
        with urllib.request.urlopen(url + "api/ping", timeout=1) as r:
            return "ours" if json.load(r).get("ok") else "other"
    except Exception:
        try:
            urllib.request.urlopen(url, timeout=1)
            return "other"
        except Exception:
            return None


def main():
    ap = argparse.ArgumentParser(description="Player Reel, local version.")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    ap.add_argument("--no-browser", action="store_true", help="don't open the app in the browser")
    ap.add_argument("--stay", action="store_true", help="keep running until Ctrl+C")
    args = ap.parse_args()
    url = f"http://127.0.0.1:{args.port}/"

    state = running_here(url)
    if state == "ours":
        print(f"Player Reel is already running: {url}")
        if not args.no_browser:
            webbrowser.open(url)
        return
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        sys.exit(f"Port {args.port} is busy with another program. Try: python3 server.py --port 8766")

    idle = int(os.environ.get("PLAYER_REEL_IDLE", "300"))  # seconds without a ping before it stops
    if not args.stay:
        threading.Thread(target=stop_when_idle, args=(server, idle), daemon=True).start()
    print(f"Player Reel: {url}")
    print("ffmpeg found: MP4 and MOV get converted." if ffmpeg_ok()
          else "No ffmpeg: MP4 is recorded by the browser (Chrome, Edge, Safari); MOV is off.")
    print("Ctrl+C to stop." if args.stay else "It stops by itself 5 minutes after you close the app.", flush=True)
    if not args.no_browser:
        threading.Timer(0.3, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
