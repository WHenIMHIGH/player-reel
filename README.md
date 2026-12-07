# Player Reel

Turn any song into a vertical **"now playing" video** for Reels, TikTok and Shorts: a music player with the
cover, synced lyrics and a background that moves with the beat, recorded straight to a 1080×1920 video.

<p align="center">
  <img src="docs/reel.png" width="270" alt="A Player Reel frame: the player with cover, title, controls and a lyric line">
</p>

![Player Reel: the settings on the left, the live 1080×1920 preview on the right](docs/screenshot.png)

## Use it online: nothing to install

**👉 https://whenimhigh.github.io/player-reel/**

Open it in **Chrome, Edge or Safari** on a computer and record MP4 videos right away. Firefox works too but records
WebM. Your song file never leaves your computer (see [Privacy](#privacy)).

## Or run it on your computer

Download this project (green **Code** button → **Download ZIP**, then unzip it) and:

| System | Start it | Needs |
|---|---|---|
| Windows | double-click **`start.bat`** | [Python 3](https://www.python.org/downloads/) (tick *Add python.exe to PATH* when installing) |
| macOS | double-click **`start.command`** (the first time: right-click → **Open**) | Python 3 (macOS offers to install it, or get it from python.org) |
| Linux | `python3 server.py`, or `./install.sh` once for an app-menu entry, desktop icon and `player-reel` command | Python 3 (usually already there) |

It opens in your browser at `http://127.0.0.1:8765/`. Only your computer can reach it, and it stops by itself
5 minutes after you close the page.

**Optional: ffmpeg.** If [ffmpeg](https://ffmpeg.org/download.html) is installed, the local version can also save
**MOV**, and it tidies every MP4 up (steady 30 fps, H.264 + AAC sound) after recording.
Install it with `winget install ffmpeg` (Windows), `brew install ffmpeg` (macOS) or your package manager (Linux).

| | Online | On your computer | + ffmpeg |
|---|---|---|---|
| Install | nothing | Python 3.8 or newer | ffmpeg |
| MP4 | ✓ recorded by the browser | ✓ recorded by the browser | ✓ tidied by ffmpeg |
| MOV | – | – | ✓ |
| WebM | ✓ | ✓ | ✓ |

## How to use it

1. **Song**: type the song name (and artist) in the search box, press Enter and pick the right result. Title,
   artist, album, length and cover are filled in, plus synced lyrics when they exist. You can edit everything or
   pick your own cover. Choose the **song file** (mp3, m4a, ogg, wav) for the music and the beat; without one a
   demo beat plays. Your choices are remembered next time.
2. **Lyrics**: **Find synced lyrics** fetches timed lines. No luck? Paste plain lines and use **Tap sync**: the
   song plays and you press Space as each line starts. **Timing** moves all lines earlier or later.
3. **View**: 1 Player · 2 Player + lyrics · 3 Lyrics. **Auto** follows the song: the player during music-only
   parts, your chosen lyrics view when the singing starts.
4. **Look** and **Show**: background (Noir sky or Cover glow), accent colour (or taken from the cover), how
   strongly it reacts to the beat, and which parts of the player are shown. **Show where Reels/TikTok buttons
   cover the video** marks the areas the apps cover (preview only).
5. **Record**: set **Start at** (e.g. 1:02 for the chorus) and a **Length** (or leave it empty for the rest of the
   song), try **Preview clip**, then **Record**. Keep the window in front while it records. Pick **Save as** MP4,
   MOV or WebM; the video lands in your download folder as `player-reel-<song>-<date>-<time>.mp4`.

Keys (when not typing): Space play/pause · 1 2 3 switch view (also while recording) · A auto view · ← → 5 s · Esc stop.

## Music and copyright

By default the video is **silent**. Upload it, then add the same song from the app's own music library (Instagram,
TikTok, YouTube) and start it at the time shown in the first frame. That way the music is licensed and the video
doesn't get muted. Tick **Put the song inside the video file** only for your own use or where you have the rights.
You're responsible for the songs, covers and lyrics you use.

## Privacy

Everything happens in your browser. The song file, cover and settings are kept in your browser's own storage and
are never uploaded. The only things sent anywhere are the song search (to Apple's
[iTunes Search API](https://performance-partners.apple.com/search-api)) and the lyrics lookup (to
[LRCLIB](https://lrclib.net)). No account, no tracking. The local version's server only listens on your own computer.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `js/` | the app (`render.js` drawing, `audio.js` beat detection, `lyrics.js` LRC + LRCLIB, `lookup.js` song search, `recorder.js` recording, `store.js` saved settings and files, `app.js` the rest) |
| `server.py` | the local version: serves the app, opens the browser, converts with ffmpeg if it's there |
| `start.bat`, `start.command`, `launch.sh`, `install.sh` | starters for Windows, macOS and Linux (Linux: own app window + menu entry) |
| `to_mp4.sh` | converts older recordings by hand: `./to_mp4.sh [--mov] [--silent] [-o folder] [file]` (needs ffmpeg) |
| `fonts/` | Figtree and Michroma (SIL Open Font License, see `OFL-*.txt`) |

For testing, `?shot&layout=lyrics&t=1:05&play` shows only the video at full size (settings aren't saved).

## Licence

Code: [MIT](LICENSE) © 2026 WHenIMHIGH. Fonts: SIL Open Font License 1.1 (in `fonts/`).
Player Reel isn't affiliated with Apple, LRCLIB or any music service.
