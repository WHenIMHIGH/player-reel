#!/usr/bin/env bash
# Linux: open Player Reel in its own app window (starts the local server if it isn't running).
# Used by the desktop icon, the app-menu entry and the `player-reel` command (see install.sh).
# Other systems: double-click start.bat (Windows) or start.command (macOS), or run `python3 server.py`.
DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
PORT="${PORT:-8765}"   # keep one port: the browser remembers your song, cover and settings per address
URL="http://127.0.0.1:$PORT/"

say() { echo "$1"; command -v notify-send >/dev/null && notify-send "Player Reel" "$1"; }
ping() { curl -fsS -m 1 "${URL}api/ping" 2>/dev/null; }
alive() { ping >/dev/null; }

# A Player Reel server from before an update (its ping doesn't say "app") is stopped and started fresh.
if alive && ! ping | grep -q '"app"'; then
  pkill -f "python3 $DIR/server.py" 2>/dev/null
  for _ in $(seq 1 30); do alive || break; sleep 0.1; done
fi

if ! alive; then
  if curl -s -m 1 -o /dev/null "$URL"; then
    say "Port $PORT is busy with another program. Close it, or run: PORT=8766 $0"
    exit 1
  fi
  setsid nohup python3 "$DIR/server.py" --no-browser --port "$PORT" >/dev/null 2>&1 < /dev/null &
  for _ in $(seq 1 50); do alive && break; sleep 0.1; done
  alive || { say "Could not start the Player Reel server (is python3 installed?)."; exit 1; }
fi

# Its own window in a Chromium-family browser if there is one, else the default browser.
for b in brave-browser google-chrome google-chrome-stable chromium chromium-browser microsoft-edge; do
  if command -v "$b" >/dev/null; then "$b" --app="$URL" >/dev/null 2>&1 & exit 0; fi
done
xdg-open "$URL" >/dev/null 2>&1 &
