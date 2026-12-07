#!/bin/sh
# macOS: double-click to open Player Reel (first time: right-click → Open, because it was downloaded).
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then
  exec python3 server.py "$@"
fi
echo "Player Reel needs Python 3 for the local version: https://www.python.org/downloads/"
echo "Or use it online, nothing to install: https://whenimhigh.github.io/player-reel/"
read -r _
