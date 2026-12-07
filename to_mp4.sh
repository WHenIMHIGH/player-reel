#!/usr/bin/env bash
# Turn a Player Reel recording into an upload-ready MP4 (or MOV): 1080×1920, 30 fps, H.264 (+ AAC if it has sound).
# Needs ffmpeg. Usage: ./to_mp4.sh [--silent] [--mov] [-o folder] [recording.webm]
#   no file    = newest player-reel-* recording in ~/Downloads, ~/Music, ~/Videos or ~/Desktop
#   --silent   = leave the sound out (<name>-silent.mp4), for adding the song inside TikTok/Instagram
#   --mov      = QuickTime .mov instead of .mp4 (same video inside)
#   -o folder  = where to save it (default: $PLAYER_REEL_OUT if set, else next to the recording)
set -euo pipefail
shopt -s nullglob

silent=0 ext=mp4 in="" out_dir="${PLAYER_REEL_OUT:-}"
while (( $# )); do
  case "$1" in
    --silent) silent=1 ;;
    --mov) ext=mov ;;
    -o) out_dir="${2:?-o needs a folder}"; shift ;;
    *) in="$1" ;;
  esac
  shift
done
command -v ffmpeg >/dev/null || { echo "to_mp4.sh needs ffmpeg (https://ffmpeg.org/download.html)." >&2; exit 1; }

if [[ -z "$in" ]]; then
  files=()
  for d in ~/Downloads ~/Music ~/Videos ~/Desktop; do files+=("$d"/player-reel-*.webm "$d"/player-reel-*.mp4 "$d"/player-reel-*.mov); done
  (( ${#files[@]} )) || { echo "No player-reel-* recording in Downloads, Music, Videos or Desktop." >&2; exit 1; }
  in="$(ls -t "${files[@]}" | head -n1)"
  echo "Using the newest recording: $in"
fi
[[ -f "$in" ]] || { echo "Not found: $in" >&2; exit 1; }

[[ -n "$out_dir" ]] || out_dir="$(dirname "$in")"
mkdir -p "$out_dir"
name="$(basename "${in%.*}")"
audio=(-an)
if (( silent )); then
  name="$name-silent"
elif [[ -n "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$in")" ]]; then
  audio=(-c:a aac -b:a 192k -ar 48000)
fi
out="$out_dir/$name.$ext"
[[ "$(readlink -f "$out")" == "$(readlink -f "$in")" ]] && out="$out_dir/$name-converted.$ext"

ffmpeg -hide_banner -loglevel warning -y -i "$in" \
  -vf "scale=1080:1920:flags=lanczos,fps=30,format=yuv420p" \
  -c:v libx264 -preset slow -crf 17 -profile:v high -movflags +faststart \
  "${audio[@]}" "$out"

echo "Ready to upload: $out"
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate -of compact=p=0 "$out"
