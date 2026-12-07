// Player Reel: the form, the play/record loop, auto view and keyboard shortcuts.
import { Renderer, LAYOUTS, SHOW_DEFAULTS, fmtTime } from './render.js';
import { AudioEngine } from './audio.js';
import { parseLyrics, stamp, stripTimes, fetchLRCLIB } from './lyrics.js';
import { searchSongs, fetchCover } from './lookup.js';
import { loadSettings, saveSettings, putFile, getFile } from './store.js';
import { Recorder, pickType } from './recorder.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const TEST = [...params.keys()].length > 0; // test links (?shot, ?t=…) never change your saved settings

const PURPLE = '#c99dce';
const DEFAULTS = {
  title: 'Song Title', artist: 'Artist', album: 'Album', durationOverride: '', lookupDuration: 0, liked: false,
  topLabel: 'NOW PLAYING', lyrics: '', offset: 0, layout: 'playerLyrics', viewMode: 'manual', vocalLayout: 'playerLyrics',
  bg: 'noir', accent: PURPLE, sensitivity: 1, showGuides: false, recStart: '0:00', clipLength: '', withAudio: false, saveFormat: 'mp4',
  show: { ...SHOW_DEFAULTS },
};
const S = loadSettings(DEFAULTS);
S.show = { ...SHOW_DEFAULTS, ...(S.show || {}) };
delete S.recLength; // old fixed 30 s length; now clipLength ('' = whole song)
const canvas = $('view');
const R = new Renderer(canvas);
const A = new AudioEngine();
let lyr = null, lyrVersion = 0;
const clip = { active: false, running: false, record: false, end: 0, rec: null, converting: false, plan: null };
// The local version (server.py) can convert recordings with ffmpeg; the online version has no server.
const server = { local: false, convert: [] };
const tap = { active: false, lines: [], times: [] };

// ---------- helpers ----------
function parseTime(v) {
  const s = String(v ?? '').trim();
  if (!s) return NaN;
  const parts = s.split(':').map(Number);
  return parts.some(isNaN) ? NaN : parts.reduce((acc, x) => acc * 60 + x, 0);
}
function durationNow() {
  const o = parseTime(S.durationOverride);
  if (o > 0) return o;
  if (A.hasFile && isFinite(A.duration)) return A.duration;
  if (S.lookupDuration > 0) return S.lookupDuration;
  return 293;
}
const slug = (s) => (String(s || 'song').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'song').slice(0, 40);
const nowStamp = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
let saveT = 0;
function save() {
  if (TEST) return;
  clearTimeout(saveT);
  saveT = setTimeout(() => saveSettings(S), 250);
}
const status = (id) => (msg, cls = '') => { const el = $(id); el.textContent = msg; el.className = 'hint ' + cls; };
const lyricsStatus = status('lyricsStatus'), recStatus = status('recStatus'), songStatus = status('songStatus'), viewStatus = status('viewStatus');
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

// ---------- lyrics + auto view ----------
// Auto view: Player while it's only music, the vocal view while someone sings.
// A "singing part" runs from a line's start to the next line (at most 8 s); parts less than 6 s apart are
// joined so short breaths don't flip the view. The switch starts 1 s early so it's done when the line starts.
const LEAD = 1.0, TAIL = 0.4, MIN_GAP = 6, MAX_LINE = 8;
let vocalSegs = [], autoLast = null;
const sung = (text) => /[\p{L}\p{N}]/u.test(text || '');
function buildVocalSegments() {
  vocalSegs = [];
  if (!lyr.synced) return;
  const L = lyr.lines;
  for (let i = 0; i < L.length; i++) {
    if (!sung(L[i].text)) continue;
    const s = L[i].t, n = i + 1 < L.length ? L[i + 1].t : s + 5, e = Math.min(n, s + MAX_LINE);
    const last = vocalSegs[vocalSegs.length - 1];
    if (last && s - last[1] < MIN_GAP) last[1] = Math.max(last[1], e);
    else vocalSegs.push([s, e]);
  }
}
const autoLayoutAt = (t) => (vocalSegs.some(([s, e]) => t >= s - LEAD && t < e + TAIL) ? S.vocalLayout : 'player');
function setLyrics(text, persist = true) {
  S.lyrics = text;
  lyr = parseLyrics(text);
  lyr.version = ++lyrVersion;
  buildVocalSegments();
  autoLast = null;
  if (persist) save();
  const n = lyr.lines.length;
  lyricsStatus(n ? (lyr.synced ? `${n} timed lines.` : `${n} lines without times: use Tap sync (or Find synced lyrics).`) : '', lyr.synced ? 'ok' : n ? 'warn' : '');
  syncView();
}
async function findLyrics(ask = true) {
  if (ask && S.lyrics.trim() && !confirm('Replace the lyrics in the box?')) return;
  lyricsStatus('Looking up LRCLIB…');
  try {
    const dur = A.hasFile ? A.duration : S.lookupDuration;
    const r = await fetchLRCLIB({ title: S.title, artist: S.artist, album: S.album, duration: dur });
    $('lyrics').value = r.text;
    setLyrics(r.text);
    lyricsStatus(r.synced ? `Synced lyrics found: ${r.info}. Check the timing against your file.` : `Only plain lyrics found (${r.info}): use Tap sync.`, r.synced ? 'ok' : 'warn');
  } catch (err) { lyricsStatus('No lyrics found: ' + err.message, 'warn'); }
}

// ---------- files ----------
async function setCover(blob, name, persist = true) {
  const bmp = await createImageBitmap(blob);
  const side = Math.min(bmp.width, bmp.height), size = Math.min(1200, side);
  const c = document.createElement('canvas'); c.width = c.height = size;
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  R.setCover(c);
  $('coverName').textContent = name + (bmp.width !== bmp.height ? ' (centre square)' : '');
  if (persist && !TEST) await putFile('cover', blob, name);
}
async function setAudio(blob, name, persist = true) {
  A.pause();
  await A.load(blob);
  $('audioName').textContent = `${name} · ${fmtTime(A.duration)}`;
  if (persist && !TEST) await putFile('audio', blob, name);
}

// ---------- song search ----------
async function doSearch() {
  const q = $('songQuery').value.trim();
  if (!q) return songStatus('Type a song name first.', 'warn');
  songStatus('Searching…');
  try {
    const list = await searchSongs(q);
    showResults(list);
    songStatus(list.length ? `${list.length} results: click the right one.` : 'Nothing found. Try adding the artist name.', list.length ? '' : 'warn');
  } catch (err) { songStatus('Search failed: ' + err.message, 'warn'); }
}
function showResults(list) {
  const ul = $('songResults');
  ul.replaceChildren();
  ul.hidden = !list.length;
  for (const it of list) {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.src = it.thumb; img.alt = ''; img.loading = 'lazy';
    const box = document.createElement('div');
    const t = document.createElement('div'); t.className = 't'; t.textContent = it.title;
    const s = document.createElement('div'); s.className = 's';
    s.textContent = `${it.artist} · ${it.album}${it.year ? ' · ' + it.year : ''} · ${fmtTime(it.duration)}`;
    box.append(t, s); li.append(img, box);
    li.onclick = () => applySong(it);
    ul.append(li);
  }
}
async function applySong(it) {
  $('songResults').hidden = true;
  for (const k of ['title', 'artist', 'album']) { S[k] = it[k]; $(k).value = it[k]; }
  S.lookupDuration = it.duration;
  save();
  songStatus(`Getting the cover for ${it.title}…`);
  let coverOk = false;
  for (const url of [it.cover, it.cover.replace(/\d+x\d+bb/, '600x600bb')]) {
    try { await setCover(await fetchCover(url), `${it.album || it.title} (found online)`); coverOk = true; break; } catch { /* try the next size */ }
  }
  songStatus(`Filled in: ${it.title} – ${it.artist} · ${it.album} · ${fmtTime(it.duration)}${coverOk ? '' : ' (cover not found: pick one below)'}.`, coverOk ? 'ok' : 'warn');
  if (!S.lyrics.trim() || confirm(`Also replace the lyrics with the ones for “${it.title}”?`)) await findLyrics(false);
}

// ---------- layout / view / look ----------
function setLayout(name, animate = true) {
  if (!LAYOUTS[name]) return;
  S.layout = name; save();
  R.setLayout(name, animate);
  for (const b of document.querySelectorAll('#layoutSeg button')) b.classList.toggle('on', b.dataset.layout === name);
}
function setViewMode(mode) {
  S.viewMode = mode; save();
  autoLast = null;
  syncView();
}
function setVocalLayout(name) {
  S.vocalLayout = name; save();
  autoLast = null;
  syncView();
}
function syncView() {
  for (const b of document.querySelectorAll('#viewSeg button')) b.classList.toggle('on', b.dataset.view === S.viewMode);
  for (const b of document.querySelectorAll('#vocalSeg button')) b.classList.toggle('on', b.dataset.vocal === S.vocalLayout);
  $('autoOpts').hidden = S.viewMode !== 'auto';
  if (S.viewMode !== 'auto') viewStatus('Switch with the buttons or keys 1 2 3, also while recording.');
  else if (!vocalSegs.length) viewStatus('Auto needs timed lyrics: use Find synced lyrics or Tap sync.', 'warn');
  else viewStatus(`Auto: ${vocalSegs.length} singing part${vocalSegs.length > 1 ? 's' : ''} found; Player shows in between. Keys 1 2 3 still override.`, 'ok');
}
function setBg(name) {
  S.bg = name; save();
  R.setBg(name);
  for (const b of document.querySelectorAll('#bgSeg button')) b.classList.toggle('on', b.dataset.bg === name);
}
function setAccent(hex) {
  S.accent = hex; save();
  $('accent').value = hex;
  R.setAccent(hex);
  document.documentElement.style.setProperty('--accent', hex);
}

// ---------- play / preview / record ----------
async function togglePlay() {
  if (clip.active) return endClip(true);
  if (A.playing) A.pause();
  else {
    if (!A.hasFile && A.time >= durationNow()) await A.seek(0);
    try { await A.play(); } catch (e) { recStatus('Could not play: ' + e.message, 'warn'); }
  }
}
async function startClip(record) {
  if (clip.active) return endClip(true);
  if (clip.converting) return recStatus('Still saving the last recording, one moment…', 'warn');
  if (tap.active) finishTap();
  const start = Math.max(0, parseTime(S.recStart) || 0);
  const lenSet = parseTime(S.clipLength);
  const len = lenSet > 0 ? Math.min(3600, Math.max(3, lenSet)) : Infinity; // empty = until the song ends or Stop
  const howLong = isFinite(len) ? `${Math.round(len)} s` : 'until the song ends (Stop / Esc to end sooner)';
  A.pause();
  await A.seek(start);
  if (S.viewMode === 'auto' && vocalSegs.length) { autoLast = autoLayoutAt(start + (+S.offset || 0)); setLayout(autoLast, false); }
  Object.assign(clip, { active: true, running: false, record, end: start + len, rec: null });
  if (record) {
    const track = S.withAudio && A.hasFile ? A.recordTrack() : null;
    clip.plan = recordPlan();
    clip.rec = new Recorder();
    clip.rec.start(canvas, track, clip.plan.container);
    document.body.classList.add('recording');
    recStatus(`Recording ${howLong} from ${fmtTime(start)}${track ? ' with the song' : ' (silent)'}… keep this window in front.`);
  } else recStatus(`Previewing ${howLong} from ${fmtTime(start)}…`);
  updateButtons();
  try { await A.play(); } catch (e) { recStatus('Could not play: ' + e.message, 'warn'); return endClip(true); }
  clip.running = true;
}
async function endClip(early = false) {
  if (!clip.active) return null;
  clip.active = false; clip.running = false;
  A.pause();
  document.body.classList.remove('recording');
  updateButtons();
  if (!clip.record || !clip.rec) { recStatus(early ? 'Preview stopped.' : 'Preview done.'); return null; }
  const raw = await clip.rec.stop();
  clip.rec = null;
  const base = `player-reel-${slug(S.title)}-${nowStamp()}`;
  const plan = clip.plan || {};
  let out = raw, ext = raw.type.includes('mp4') ? 'mp4' : 'webm', note = plan.note || '';
  if (plan.convert) {
    clip.converting = true;
    recStatus(`Recorded. Converting to ${plan.convert.toUpperCase()}…`);
    try { out = await convertVideo(raw, plan.convert); ext = plan.convert; }
    catch (err) { note = ` Couldn't convert (${err.message}), so it's the raw ${ext.toUpperCase()}: to_mp4.sh can convert it.`; }
    clip.converting = false;
  } else if (S.saveFormat !== 'webm' && ext !== 'mp4') {
    note = ' This browser only records WebM: for MP4 use Chrome, Edge or Safari, or the local version with ffmpeg.';
  }
  const name = `${base}.${ext}`;
  if (!TEST) download(out, name);
  window.__reel.last = { blob: out, name };
  recStatus(`${early ? 'Stopped early. ' : ''}Saved ${name} (${(out.size / 1e6).toFixed(1)} MB) to your download folder.${note}`, note ? 'warn' : 'ok');
  return { blob: out, name };
}
// What to record and whether to convert, for the chosen Save as:
// local server with ffmpeg → record WebM and let ffmpeg make a clean MP4/MOV (steady 30 fps, H.264 + AAC);
// otherwise → record MP4 straight from the browser (Chrome, Edge, Safari), or WebM where that's all it has.
function recordPlan() {
  const fmt = S.saveFormat;
  if (fmt !== 'webm' && server.convert.includes(fmt)) return { container: 'webm', convert: fmt };
  if (fmt === 'mov') return { container: 'mp4', convert: null, note: ' MOV needs the local version with ffmpeg, so it\'s an MP4.' };
  return { container: fmt === 'webm' ? 'webm' : 'mp4', convert: null };
}
// The local server (server.py) turns a recording into MP4/MOV with ffmpeg.
async function convertVideo(blob, format) {
  const r = await fetch(`api/convert?format=${format}`, { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || 'video/webm' } });
  if (!r.ok) {
    let msg = `server answered ${r.status}`;
    try { msg = (await r.json()).error || msg; } catch { /* not our server */ }
    throw new Error(msg);
  }
  return r.blob();
}
function setSaveFormat(fmt) {
  S.saveFormat = fmt; save();
  for (const b of document.querySelectorAll('#saveSeg button')) b.classList.toggle('on', b.dataset.format === fmt);
}
// Shows which formats work here (after the first ping, so the local server has had a chance to answer).
function updateSaveOptions() {
  const mov = server.convert.includes('mov');
  const movBtn = document.querySelector('#saveSeg [data-format="mov"]');
  movBtn.disabled = !mov;
  movBtn.title = mov ? '' : 'MOV needs the local version with ffmpeg installed';
  if (!mov && S.saveFormat === 'mov') setSaveFormat('mp4');
  const nativeMp4 = pickType('mp4', false).startsWith('video/mp4');
  $('saveHint').textContent = server.convert.includes('mp4')
    ? 'MP4 works everywhere (TikTok, Instagram, YouTube, phones); MOV is the same video for Apple apps. ' +
      'After recording, ffmpeg tidies it up (a few seconds) and it lands in your download folder.'
    : nativeMp4
      ? 'MP4 works everywhere (TikTok, Instagram, YouTube, phones). This browser records it directly into your ' +
        'download folder. (MOV needs the local version with ffmpeg.)'
      : 'This browser can only record WebM. For MP4, open Player Reel in Chrome, Edge or Safari, ' +
        'or use the local version with ffmpeg installed.';
}
function updateButtons() {
  $('record').textContent = clip.active && clip.record ? '■ Stop' : '● Record';
  $('previewClip').textContent = clip.active && !clip.record ? '■ Stop' : '▶ Preview clip';
}

// ---------- tap sync ----------
function startTap() {
  const lines = stripTimes(S.lyrics);
  if (!lines.length) return lyricsStatus('Paste the lyric lines first, one per line.', 'warn');
  document.activeElement?.blur();
  Object.assign(tap, { active: true, lines, times: [] });
  $('tapSync').textContent = 'Finish tap sync';
  A.play().catch(() => {});
  tapStatus();
}
function tapStatus() {
  const i = tap.times.length;
  lyricsStatus(`Tap sync: press Space as each line starts (Backspace = undo, Esc = finish). ` +
    `Line ${i + 1}/${tap.lines.length}: “${tap.lines[i] ?? ''}”`, 'warn');
}
function tapNow() {
  tap.times.push(A.time);
  if (tap.times.length >= tap.lines.length) finishTap(); else tapStatus();
}
function finishTap() {
  if (!tap.active) return;
  tap.active = false;
  $('tapSync').textContent = 'Tap sync';
  A.pause();
  const text = tap.lines.map((l, i) => (i < tap.times.length ? `${stamp(tap.times[i])} ${l}` : l)).join('\n');
  $('lyrics').value = text;
  setLyrics(text);
}

// ---------- form binding ----------
const FIELDS = {
  title: 'text', artist: 'text', album: 'text', topLabel: 'text', durationOverride: 'text', liked: 'check',
  offset: 'num', sensitivity: 'num', showGuides: 'check', recStart: 'text', clipLength: 'text', withAudio: 'check',
};
function syncOutputs() {
  $('offsetOut').textContent = `${S.offset > 0 ? '+' : ''}${(+S.offset).toFixed(2)} s`;
  $('sensOut').textContent = `${(+S.sensitivity).toFixed(2)}×`;
  $('guideLayer').hidden = !S.showGuides;
}
function bindForm() {
  for (const [k, type] of Object.entries(FIELDS)) {
    const el = $(k);
    if (type === 'check') el.checked = !!S[k]; else el.value = S[k];
    el.addEventListener('input', () => {
      S[k] = type === 'check' ? el.checked : type === 'num' ? parseFloat(el.value) || 0 : el.value;
      syncOutputs(); save();
    });
  }
  for (const k of Object.keys(SHOW_DEFAULTS)) {
    const el = $('show_' + k);
    el.checked = !!S.show[k];
    el.addEventListener('input', () => { S.show[k] = el.checked; save(); });
  }
  $('lyrics').value = S.lyrics;
  $('lyrics').addEventListener('input', (e) => setLyrics(e.target.value));
  $('accent').value = S.accent;
  $('accent').addEventListener('input', (e) => setAccent(e.target.value));
  $('accentFromCover').onclick = () => { const h = R.coverAccent(); if (h) setAccent(h); else recStatus('Pick a cover image first.', 'warn'); };
  $('accentReset').onclick = () => setAccent(PURPLE);
  for (const b of document.querySelectorAll('#layoutSeg button')) b.onclick = () => setLayout(b.dataset.layout);
  for (const b of document.querySelectorAll('#viewSeg button')) b.onclick = () => setViewMode(b.dataset.view);
  for (const b of document.querySelectorAll('#vocalSeg button')) b.onclick = () => setVocalLayout(b.dataset.vocal);
  for (const b of document.querySelectorAll('#bgSeg button')) b.onclick = () => setBg(b.dataset.bg);
  for (const b of document.querySelectorAll('#saveSeg button')) b.onclick = () => setSaveFormat(b.dataset.format);
  $('songQuery').value = [S.title, S.artist].filter(Boolean).join(' ');
  $('songQuery').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
  $('songSearch').onclick = doSearch;
  $('coverFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { await setCover(f, f.name); } catch { $('coverName').textContent = 'could not read that image'; }
  };
  $('audioFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { await setAudio(f, f.name); } catch (err) { $('audioName').textContent = err.message; }
  };
  $('findLyrics').onclick = () => findLyrics(true);
  $('tapSync').onclick = () => (tap.active ? finishTap() : startTap());
  $('previewClip').onclick = () => startClip(false);
  $('record').onclick = () => startClip(true);
  $('playBtn').onclick = togglePlay;
  $('seek').addEventListener('input', (e) => A.seek((e.target.value / 1000) * durationNow()));
  syncOutputs();
}

function onKey(e) {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !['range', 'checkbox'].includes(e.target.type);
  if (tap.active) {
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); tapNow(); }
    else if (e.code === 'Backspace') { e.preventDefault(); tap.times.pop(); tapStatus(); }
    else if (e.code === 'Escape') finishTap();
    return;
  }
  if (e.code === 'Escape') { if (clip.active) endClip(true); else A.pause(); return; }
  if (typing) return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.key === '1') setLayout('player');
  else if (e.key === '2') setLayout('playerLyrics');
  else if (e.key === '3') setLayout('lyrics');
  else if (e.key === 'a' || e.key === 'A') setViewMode(S.viewMode === 'auto' ? 'manual' : 'auto');
  else if (e.code === 'ArrowRight' && !clip.active) A.seek(A.time + 5);
  else if (e.code === 'ArrowLeft' && !clip.active) A.seek(A.time - 5);
}

// ---------- main loop ----------
let last = performance.now(), uiT = 0;
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const dur = durationNow();
  A.tick(dt, dur);
  const time = A.time, lyTime = time + (+S.offset || 0);
  if (S.viewMode === 'auto' && vocalSegs.length) {
    const want = autoLayoutAt(lyTime);
    if (want !== autoLast) { autoLast = want; setLayout(want); }
  }
  const au = A.analyse(dt, S.sensitivity);
  R.draw({
    dt, now: now / 1000, time, duration: dur, playing: A.playing, au, liked: S.liked, show: S.show,
    meta: { title: S.title, artist: S.artist, album: S.album, label: S.topLabel },
    lyrics: lyr, lyTime,
  });
  if (clip.active && clip.running && (time >= clip.end || !A.playing)) endClip();
  uiT += dt;
  if (uiT > 0.1) {
    uiT = 0;
    $('tNow').textContent = fmtTime(time);
    $('tDur').textContent = fmtTime(dur);
    if (document.activeElement !== $('seek')) $('seek').value = Math.round((time / dur) * 1000) || 0;
    $('playBtn').textContent = A.playing ? '❚❚' : '▶';
  }
  requestAnimationFrame(frame);
}

// ---------- start ----------
async function loadFonts() {
  const faces = [
    new FontFace('Figtree', 'url(fonts/Figtree-Variable.ttf)', { weight: '300 900' }),
    new FontFace('Michroma', 'url(fonts/Michroma-Regular.ttf)'),
  ];
  for (const f of faces) { try { await f.load(); document.fonts.add(f); } catch (e) { console.warn('font not loaded', e); } }
}
async function restoreFiles() {
  if (TEST) return;
  try {
    const c = await getFile('cover'); if (c) await setCover(c.blob, c.name, false);
    const a = await getFile('audio'); if (a) await setAudio(a.blob, a.name, false);
  } catch (e) { console.warn('could not restore files', e); }
}
// Test hooks: ?shot (canvas only, full size) &layout= &view=auto &bg= &t= &play &accent= &cover=URL &audio=URL
// &lrc=URL &liked &title= &album= &hide=key,key
async function applyTestParams() {
  if (!TEST) return;
  if (params.has('shot')) document.body.classList.add('shot');
  const get = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.blob(); });
  if (params.get('cover')) await setCover(await get(params.get('cover')), 'test cover', false);
  if (params.get('audio')) await setAudio(await get(params.get('audio')), 'test audio', false);
  if (params.get('lrc')) { const t = await (await get(params.get('lrc'))).text(); $('lyrics').value = t; setLyrics(t, false); }
  for (const k of ['title', 'artist', 'album']) if (params.get(k)) S[k] = params.get(k);
  for (const k of (params.get('hide') || '').split(',').filter(Boolean)) S.show[k] = false;
  if (params.get('accent')) setAccent('#' + params.get('accent'));
  if (params.get('bg')) setBg(params.get('bg'));
  if (params.get('layout')) setLayout(params.get('layout'), false);
  if (params.get('view')) setViewMode(params.get('view'));
  if (params.has('liked')) S.liked = true;
  if (params.get('t')) await A.seek(parseTime(params.get('t')));
  if (params.has('play')) await A.play();
}
// The local server answers api/ping: it says what it can convert, and it stops by itself a few minutes after the
// window closes, so the app pings it every 20 s. The online version has no server, so the first ping fails quietly.
async function keepAlive() {
  const ping = async () => {
    const d = await fetch('api/ping', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    server.local = !!d.ok;
    server.convert = server.local ? d.convert || [] : [];
    updateSaveOptions();
  };
  await ping();
  if (server.local) setInterval(ping, 20_000);
}

await loadFonts();
bindForm();
setAccent(S.accent);
setBg(S.bg);
setSaveFormat(S.saveFormat);
setLayout(S.layout, false);
setLyrics(S.lyrics, false);
document.addEventListener('keydown', onKey);
window.__reel = { A, R, S, startClip, endClip, setLayout, setViewMode, searchSongs, applySong };
keepAlive();
await restoreFiles();
await applyTestParams();
requestAnimationFrame(frame);
