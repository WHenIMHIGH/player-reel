// Lyrics: read LRC ("[mm:ss.xx] line"), find the current line, write LRC back, look up synced lyrics on LRCLIB.

const STAMP = /^\s*\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/;
const META = /^\s*\[[a-z#]+:[^\]]*\]\s*$/i;

export function parseLyrics(text) {
  const timed = [], plain = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    let line = raw, m;
    const stamps = [];
    while ((m = STAMP.exec(line))) {
      stamps.push(+m[1] * 60 + parseFloat(m[2].replace(':', '.')));
      line = line.slice(m[0].length);
    }
    if (stamps.length) for (const t of stamps) timed.push({ t, text: line.trim() });
    else if (META.test(raw)) continue;
    else if (raw.trim()) plain.push({ t: NaN, text: raw.trim() });
  }
  if (timed.length) return { synced: true, lines: timed.sort((a, b) => a.t - b.t) };
  return { synced: false, lines: plain };
}

// index of the last line that has started by time t (-1 before the first line)
export function currentIndex(lines, t) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export function stamp(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `[${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}]`;
}

export function stripTimes(text) {
  return String(text || '')
    .split(/\r?\n/)
    .filter((l) => !META.test(l))
    .map((l) => { let m; while ((m = STAMP.exec(l))) l = l.slice(m[0].length); return l.trim(); })
    .filter(Boolean);
}

export async function fetchLRCLIB({ title, artist, album, duration }) {
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const pick = (d) => ({
    text: d.syncedLyrics || d.plainLyrics || '',
    synced: !!d.syncedLyrics,
    info: `${d.artistName} – ${d.trackName}${d.albumName ? ` (${d.albumName})` : ''}, ${fmt(d.duration || 0)}`,
  });
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  if (album) q.set('album_name', album);
  if (duration > 0) q.set('duration', Math.round(duration));
  let r = await fetch('https://lrclib.net/api/get?' + q);
  if (r.ok) {
    const d = await r.json();
    if (d.syncedLyrics) return pick(d);
  }
  r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: title, artist_name: artist }));
  if (!r.ok) throw new Error(`LRCLIB answered ${r.status}`);
  const list = (await r.json()).filter((d) => d.syncedLyrics || d.plainLyrics);
  if (!list.length) throw new Error('nothing found for that title + artist');
  const score = (d) => (d.syncedLyrics ? 0 : 1000) + (duration > 0 ? Math.abs((d.duration || 0) - duration) : 0);
  list.sort((a, b) => score(a) - score(b));
  return pick(list[0]);
}
