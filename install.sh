#!/usr/bin/env bash
# Add Player Reel to the app menu and the desktop, and add a `player-reel` terminal command.
#   ./install.sh           install (safe to run again, e.g. after moving the folder)
#   ./install.sh --remove  take it all away again
set -euo pipefail
DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
APPS="$HOME/.local/share/applications"
BIN="$HOME/.local/bin"
DESK="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
NAME="player-reel.desktop"

if [[ "${1:-}" == "--remove" ]]; then
  rm -f "$APPS/$NAME" "$DESK/$NAME" "$BIN/player-reel"
  echo "Removed the Player Reel launcher, desktop icon and command."
  exit 0
fi

mkdir -p "$APPS" "$BIN"
cat > "$APPS/$NAME" <<EOF
[Desktop Entry]
Type=Application
Name=Player Reel
Comment=Make music player Reels: lyrics, beat visuals, records 1080x1920
Exec="$DIR/launch.sh"
Icon=$DIR/icon.svg
Terminal=false
Categories=AudioVideo;Video;
StartupNotify=false
EOF
chmod +x "$APPS/$NAME" "$DIR/launch.sh"

if [[ -d "$DESK" && "$DESK" != "$HOME" ]]; then
  cp "$APPS/$NAME" "$DESK/$NAME"
  chmod +x "$DESK/$NAME"
  gio set "$DESK/$NAME" metadata::trusted true 2>/dev/null || true
fi

ln -sf "$DIR/launch.sh" "$BIN/player-reel"
update-desktop-database "$APPS" >/dev/null 2>&1 || true

echo "Done:"
echo "  • App menu: Player Reel"
[[ -d "$DESK" && "$DESK" != "$HOME" ]] && echo "  • Desktop icon: $DESK/$NAME (if the desktop asks, choose 'trust'/'allow launching')"
echo "  • Terminal: player-reel"
