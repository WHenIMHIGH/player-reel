// Draws the whole player on one 1080×1920 canvas. Everything here ends up in the recording.
import { currentIndex } from './lyrics.js';

export const W = 1080, H = 1920;
const CX = W / 2, COL_L = 130, COL_R = 950, TAU = Math.PI * 2;
const FONT = "'Figtree', 'Inter', sans-serif";
const HEAD_FONT = "'Michroma', 'Figtree', sans-serif";
const BG = [17, 15, 21];
const DARK = [19, 16, 23];
const WHITE = [255, 255, 255];
const TOP_Y = 200;           // top row: moon · label · equalizer
const ARC_Y = 1835;          // centre of the arcs at the bottom
const SPARK_Y = 1748;        // bottom sparkle

// Three layouts; switching between them animates every number below.
// Content stays inside x 130–950 so the Reels/TikTok buttons on the right don't cover it.
export const LAYOUTS = {
  player: {
    cover: { x: 130, y: 262, s: 820, r: 22 },
    title: { x: 130, y: 1162, size: 58, maxW: 730 },
    artist: { x: 130, y: 1216, size: 36 },
    album: { x: 130, y: 1260, size: 28 },
    heart: { x: 920, y: 1188, s: 54 },
    bar: { y: 1320 }, times: { y: 1366 },
    ctrl: { y: 1472, outer: 385, inner: 205, play: 150, icon: 52 },
    extra: { y: 1594, a: 1 },
    block: { y: 1560, a: 0 },
    full: { top: 460, bottom: 1290, a: 0 },
  },
  playerLyrics: {
    cover: { x: 250, y: 262, s: 580, r: 18 },
    title: { x: 130, y: 918, size: 52, maxW: 730 },
    artist: { x: 130, y: 968, size: 34 },
    album: { x: 130, y: 1008, size: 26 },
    heart: { x: 920, y: 940, s: 50 },
    bar: { y: 1064 }, times: { y: 1106 },
    ctrl: { y: 1194, outer: 385, inner: 200, play: 128, icon: 48 },
    extra: { y: 1310, a: 0 },
    block: { y: 1390, a: 1 },
    full: { top: 460, bottom: 1290, a: 0 },
  },
  lyrics: {
    cover: { x: 130, y: 258, s: 156, r: 12 },
    title: { x: 310, y: 312, size: 44, maxW: 560 },
    artist: { x: 310, y: 356, size: 30 },
    album: { x: 310, y: 396, size: 24 },
    heart: { x: 920, y: 330, s: 48 },
    bar: { y: 1366 }, times: { y: 1410 },
    ctrl: { y: 1496, outer: 385, inner: 200, play: 124, icon: 46 },
    extra: { y: 1610, a: 0 },
    block: { y: 1560, a: 0 },
    full: { top: 462, bottom: 1300, a: 1 },
  },
};

export const SHOW_DEFAULTS = {
  topIcons: true, topLabel: true, album: true, heart: true, shuffleRepeat: true, bottomRow: true,
  coverBeat: false, controlsBeat: true,
};

// ---------- small helpers ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clone = (o) => JSON.parse(JSON.stringify(o));
function lerpObj(a, b, t) {
  if (typeof b === 'number') return a + (b - a) * t;
  const o = {};
  for (const k in b) o[k] = lerpObj(a[k] ?? b[k], b[k], t);
  return o;
}
function off(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function noise1(rand, n) {
  const p = Array.from({ length: n + 2 }, rand);
  return (x) => {
    const f = (((x % 1) + 1) % 1) * n, i = Math.floor(f), t = f - i, s = t * t * (3 - 2 * t);
    return p[i] * (1 - s) + p[i + 1] * s;
  };
}
export function hexToRgb(h) {
  h = String(h).replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = (c) => '#' + c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h, s, l) {
  const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [f(0), f(8), f(4)];
}
export function fmtTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function fitText(ctx, text, weight, size, family, maxW, minSize) {
  let sz = size;
  ctx.font = `${weight} ${sz}px ${family}`;
  let w = ctx.measureText(text).width;
  if (w > maxW) {
    sz = Math.max(minSize, (size * maxW) / w);
    ctx.font = `${weight} ${sz}px ${family}`;
    w = ctx.measureText(text).width;
  }
  if (w <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}
function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/).filter(Boolean), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || ctx.measureText(t).width <= maxW) cur = t;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

// ---------- icons (centred on x,y; s = size) ----------
function heartPath(ctx, x, y, s) {
  const w = s / 2, h = s * 0.46;
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.95);
  ctx.bezierCurveTo(x - w * 0.25, y + h * 0.62, x - w, y + h * 0.2, x - w, y - h * 0.3);
  ctx.bezierCurveTo(x - w, y - h * 0.88, x - w * 0.3, y - h * 1.08, x, y - h * 0.48);
  ctx.bezierCurveTo(x + w * 0.3, y - h * 1.08, x + w, y - h * 0.88, x + w, y - h * 0.3);
  ctx.bezierCurveTo(x + w, y + h * 0.2, x + w * 0.25, y + h * 0.62, x, y + h * 0.95);
  ctx.closePath();
}
function arrowHead(ctx, x, y, d, a) { // d = 1 points right, -1 left
  ctx.beginPath(); ctx.moveTo(x - d * a, y - a); ctx.lineTo(x, y); ctx.lineTo(x - d * a, y + a); ctx.stroke();
}
function shuffle(ctx, x, y, s) {
  const w = s / 2, h = s * 0.3, a = s * 0.17, e = x + w * 0.95;
  ctx.beginPath(); ctx.moveTo(x - w, y - h); ctx.bezierCurveTo(x - w * 0.15, y - h, x + w * 0.05, y + h, e, y + h); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - w, y + h); ctx.bezierCurveTo(x - w * 0.15, y + h, x + w * 0.05, y - h, e, y - h); ctx.stroke();
  arrowHead(ctx, e, y - h, 1, a); arrowHead(ctx, e, y + h, 1, a);
}
function skip(ctx, x, y, s, d) { // d = 1 next, -1 previous
  const h = s * 0.46;
  ctx.beginPath();
  ctx.moveTo(x - d * s * 0.4, y - h); ctx.lineTo(x + d * s * 0.26, y); ctx.lineTo(x - d * s * 0.4, y + h);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(d > 0 ? x + s * 0.26 : x - s * 0.36, y - h, s * 0.1, h * 2, s * 0.03); ctx.fill();
}
function repeat(ctx, x, y, s) {
  const w = s * 0.46, h = s * 0.26, r = s * 0.13, a = s * 0.13;
  ctx.beginPath(); ctx.moveTo(x - w, y + h * 0.2); ctx.lineTo(x - w, y - h + r); ctx.arcTo(x - w, y - h, x - w + r, y - h, r); ctx.lineTo(x + w * 0.82, y - h); ctx.stroke();
  arrowHead(ctx, x + w * 0.82, y - h, 1, a);
  ctx.beginPath(); ctx.moveTo(x + w, y - h * 0.2); ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x - w * 0.82, y + h); ctx.stroke();
  arrowHead(ctx, x - w * 0.82, y + h, -1, a);
}
function devices(ctx, x, y, s) {
  ctx.beginPath(); ctx.roundRect(x - s * 0.5, y - s * 0.36, s * 0.38, s * 0.72, s * 0.08); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x - s * 0.02, y - s * 0.44, s * 0.48, s * 0.88, s * 0.1); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + s * 0.22, y - s * 0.2, s * 0.05, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + s * 0.22, y + s * 0.13, s * 0.13, 0, TAU); ctx.stroke();
}
function queue(ctx, x, y, s) {
  ctx.beginPath(); ctx.moveTo(x - s * 0.46, y - s * 0.44); ctx.lineTo(x - s * 0.2, y - s * 0.28); ctx.lineTo(x - s * 0.46, y - s * 0.12); ctx.closePath(); ctx.fill();
  for (const [x0, yy] of [[-0.08, -0.28], [-0.46, 0.06], [-0.46, 0.38]]) {
    ctx.beginPath(); ctx.moveTo(x + s * x0, y + s * yy); ctx.lineTo(x + s * 0.46, y + s * yy); ctx.stroke();
  }
}
function disc(ctx, x, y, s) { // small record for the album line
  ctx.beginPath(); ctx.arc(x, y, s * 0.42, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, s * 0.12, 0, TAU); ctx.fill();
}
function sparkle(ctx, x, y, s, col, glow) {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 0, x, y, s * 1.7);
  g.addColorStop(0, rgba(col, 0.32 * glow)); g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g; ctx.fillRect(x - s * 1.7, y - s * 1.7, s * 3.4, s * 3.4);
  const k = s * 0.08, hw = s * 0.58;
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x + k, y - k, x + hw, y);
  ctx.quadraticCurveTo(x + k, y + k, x, y + s);
  ctx.quadraticCurveTo(x - k, y + k, x - hw, y);
  ctx.quadraticCurveTo(x - k, y - k, x, y - s);
  ctx.closePath();
  ctx.fillStyle = rgba(mix(col, WHITE, 0.35));
  ctx.shadowColor = rgba(col, 0.9); ctx.shadowBlur = 16 * glow;
  ctx.fill();
  ctx.restore();
}

// ---------- renderer ----------
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layoutName = 'playerLyrics';
    this.L = clone(LAYOUTS.playerLyrics);
    this.from = this.L; this.to = LAYOUTS.playerLyrics; this.lt = 1;
    this.bg = 'noir';
    this.cover = null; this.blurCover = null;
    const r = rng(7);
    this.stars = Array.from({ length: 170 }, () => ({
      x: r() * W, y: r() * H, r: 0.5 + Math.pow(r(), 3) * 2.4, ph: r() * TAU, sp: 0.5 + r() * 1.8, vy: 3 + r() * 9,
    }));
    this.rand = rng(99);
    this.rings = [];
    this.eq = [0, 0, 0, 0];
    this.blk = { idx: -2, prev: '', t: 1 };
    this.full = { scroll: null, key: '', items: [], can: off(W, 1000) };
    this.mq = {}; this.mqCan = off(1100, 200);
    this.vignette = this.makeVignette();
    this.setAccent('#c99dce');
  }

  setAccent(hex) {
    const a = hexToRgb(hex), text = mix(a, WHITE, 0.45);
    this.P = { a, text, sub: mix(text, BG, 0.38) };
    const g = this.ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgba(mix(BG, a, 0.02)));
    g.addColorStop(0.6, rgba(mix(BG, a, 0.05)));
    g.addColorStop(1, rgba(mix(BG, a, 0.14)));
    this.bgGrad = g;
    this.glow = this.makeGlow(a);
    this.clouds = this.makeClouds(a);
    this.mountains = this.makeMountains(a);
    this.moon = this.makeMoon(a, text);
  }
  setBg(name) { this.bg = name; }
  setCover(img) {
    this.cover = img;
    this.blurCover = null;
    if (!img) return;
    const c = off(540, 960), x = c.getContext('2d');
    x.fillStyle = rgba(BG); x.fillRect(0, 0, 540, 960);
    x.filter = 'blur(26px) saturate(1.25)';
    const s = 1120; x.drawImage(img, (540 - s) / 2, (960 - s) / 2, s, s);
    this.blurCover = c;
  }
  coverAccent() {
    if (!this.cover) return null;
    const c = off(48, 48), x = c.getContext('2d');
    x.drawImage(this.cover, 0, 0, 48, 48);
    const d = x.getImageData(0, 0, 48, 48).data;
    const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    for (let i = 0; i < d.length; i += 4) {
      const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      const w = s * s * (l > 0.18 && l < 0.92 ? 1 : 0);
      const b = bins[Math.floor(h * 24) % 24];
      b.w += w; b.r += d[i] * w; b.g += d[i + 1] * w; b.b += d[i + 2] * w;
    }
    const best = bins.reduce((m, b) => (b.w > m.w ? b : m));
    if (best.w < 0.5) return '#c99dce';
    const [h, s] = rgbToHsl(best.r / best.w, best.g / best.w, best.b / best.w);
    return rgbToHex(hslToRgb(h, clamp(s, 0.35, 0.62), 0.74));
  }
  setLayout(name, animate = true) {
    if (!LAYOUTS[name]) return;
    this.layoutName = name;
    this.to = LAYOUTS[name];
    if (animate) { this.from = clone(this.L); this.lt = 0; } else { this.L = clone(this.to); this.from = this.L; this.lt = 1; }
  }
  stepLayout(dt) {
    if (this.lt < 1) {
      this.lt = Math.min(1, this.lt + dt / 0.7);
      this.L = lerpObj(this.from, this.to, easeIO(this.lt));
    }
    return this.L;
  }

  // ---- sprites made once per accent ----
  makeGlow(a) {
    const c = off(600, 600), x = c.getContext('2d');
    x.shadowColor = rgba(a, 0.95); x.shadowBlur = 70; x.shadowOffsetX = 3000;
    x.fillStyle = rgba(a); x.beginPath(); x.roundRect(100 - 3000, 100, 400, 400, 22); x.fill();
    return c;
  }
  makeMoon(a, text) {
    const shape = off(80, 80), s = shape.getContext('2d');
    s.fillStyle = rgba(mix(text, WHITE, 0.2));
    s.beginPath(); s.arc(40, 40, 19, 0, TAU); s.fill();
    s.globalCompositeOperation = 'destination-out';
    s.beginPath(); s.arc(49, 33, 16, 0, TAU); s.fill();
    const c = off(80, 80), x = c.getContext('2d');
    x.shadowColor = rgba(a, 0.9); x.shadowBlur = 14;
    x.drawImage(shape, 0, 0);
    return c;
  }
  makeVignette() {
    const c = off(W, H), x = c.getContext('2d');
    const g = x.createRadialGradient(CX, H * 0.45, H * 0.22, CX, H * 0.45, H * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.62)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    return c;
  }
  makeClouds(a) {
    const c = off(W, H), x = c.getContext('2d'), r = rng(31);
    const col = mix(a, WHITE, 0.12), rim = mix(a, WHITE, 0.45);
    const puff = (px, py, rad, al, colr) => {
      const g = x.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, rgba(colr, al)); g.addColorStop(1, rgba(colr, 0));
      x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    };
    const bank = (cx, cy, sx, sy, n, sc) => {
      for (let i = 0; i < n; i++) {
        const dx = (r() - 0.5) * sx, px = cx + dx;
        const py = cy + (r() - 0.5) * sy * (1 - (Math.abs(dx) / sx) * 0.6);
        puff(px, py, (22 + r() * 90) * sc, 0.03 + r() * 0.06, col);
        if (r() < 0.35) puff(px + (r() - 0.5) * 30, py - 20 - r() * 30, (6 + r() * 16) * sc, 0.05 + r() * 0.07, rim);
      }
    };
    bank(40, 1540, 380, 320, 120, 1);
    bank(1040, 1520, 380, 300, 120, 1);
    bank(-10, 820, 200, 320, 45, 0.8);
    bank(1090, 620, 200, 300, 45, 0.8);
    return c;
  }
  makeMountains(a) {
    const MH = 480, r = rng(5);
    const n1 = noise1(r, 9), n2 = noise1(r, 40), n3 = noise1(r, 150);
    const pk = (x, c, w, h) => h * Math.exp(-(((x - c) / w) ** 2));
    const jag = (x) => (n1(x / W) - 0.5) * 80 + (n2(x / W) - 0.5) * 34 + (n3(x / W) - 0.5) * 12;
    const far = (x) => 64 + pk(x, 300, 150, 250) + pk(x, 790, 150, 240) + pk(x, -20, 120, 120) + pk(x, 1100, 120, 130) + jag(x);
    const near = (x) => 16 + pk(x, 70, 200, 180) + pk(x, 1015, 200, 195) + jag(x + 517) * 0.55;
    const layer = (hf, top, bot, rimA) => {
      const c = off(W, MH), x = c.getContext('2d');
      const ys = []; for (let px = 0; px <= W; px += 3) ys.push([px, MH - Math.max(0, hf(px))]);
      x.beginPath(); x.moveTo(0, MH); for (const [px, y] of ys) x.lineTo(px, y); x.lineTo(W, MH); x.closePath();
      const g = x.createLinearGradient(0, MH - 380, 0, MH);
      g.addColorStop(0, rgba(top)); g.addColorStop(1, rgba(bot));
      x.fillStyle = g; x.fill();
      // soft light just under the ridge line
      x.save(); x.clip();
      x.beginPath(); ys.forEach(([px, y], i) => (i ? x.lineTo(px, y + 10) : x.moveTo(px, y + 10)));
      x.strokeStyle = rgba(a, rimA * 0.35); x.lineWidth = 22; x.filter = 'blur(8px)'; x.stroke();
      x.restore();
      x.beginPath(); ys.forEach(([px, y], i) => (i ? x.lineTo(px, y) : x.moveTo(px, y)));
      x.strokeStyle = rgba(mix(a, WHITE, 0.3), rimA); x.lineWidth = 2; x.stroke();
      return c;
    };
    return { MH, far: layer(far, mix(BG, a, 0.2), mix(BG, a, 0.05), 0.35), near: layer(near, mix(BG, a, 0.08), [8, 7, 10], 0.16) };
  }

  // ---- per-frame ----
  updateFx(dt, au) {
    if (au.beat) this.rings.push({ r: 200, a: 0.22 + 0.3 * au.pulse });
    for (const g of this.rings) { g.r += dt * 360; g.a *= Math.exp(-dt * 1.4); }
    this.rings = this.rings.filter((g) => g.a > 0.015 && g.r < 1300);
    const sp = 1 + au.bassN * 2.5;
    for (const s of this.stars) {
      s.y -= s.vy * dt * sp;
      if (s.y < -4) { s.y = H + 4; s.x = this.rand() * W; }
    }
    const k = 1 - Math.exp(-dt * 14);
    for (let i = 0; i < 4; i++) this.eq[i] += ((au.bands?.[i] || 0) - this.eq[i]) * k;
  }

  draw(st) {
    const ctx = this.ctx, L = this.stepLayout(st.dt);
    st.show = { ...SHOW_DEFAULTS, ...(st.show || {}) };
    this.updateFx(st.dt, st.au);
    ctx.save();
    this.background(ctx, st, L);
    ctx.globalAlpha = 1 - 0.2 * st.au.pulse;
    ctx.drawImage(this.vignette, 0, 0);
    ctx.globalAlpha = 1;
    this.topRow(ctx, st);
    this.lyricsFull(ctx, st, L);   // lyrics first: during a layout switch the cover passes over them
    this.lyricsBlock(ctx, st, L);
    this.coverArt(ctx, st, L);
    this.meta(ctx, st, L);
    this.progress(ctx, st, L);
    this.controls(ctx, st, L);
    if (st.show.bottomRow) this.extra(ctx, L);
    ctx.restore();
  }

  background(ctx, st, L) {
    const au = st.au, P = this.P, noir = !(this.bg === 'cover' && this.blurCover);
    if (noir) {
      ctx.fillStyle = this.bgGrad; ctx.fillRect(0, 0, W, H);
    } else {
      const z = 2 * (1.1 + 0.05 * au.bassN + 0.03 * Math.sin(st.now * 0.07));
      ctx.save();
      ctx.translate(CX, H / 2); ctx.rotate(Math.sin(st.now * 0.05) * 0.05); ctx.scale(z, z);
      ctx.drawImage(this.blurCover, -270, -480);
      ctx.restore();
      ctx.fillStyle = `rgba(12,10,15,${0.52 - 0.1 * au.pulse})`; ctx.fillRect(0, 0, W, H);
    }
    // glow behind the cover
    const c = L.cover, gx = c.x + c.s / 2, gy = c.y + c.s / 2, gr = Math.max(380, c.s) * (0.85 + 0.25 * au.bassN);
    let g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, rgba(P.a, 0.1 + 0.18 * au.bassN + 0.1 * au.pulse)); g.addColorStop(1, rgba(P.a, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // stars
    for (const s of this.stars) {
      const tw = 0.5 + 0.5 * Math.sin(st.now * s.sp + s.ph);
      ctx.fillStyle = rgba(P.text, clamp(0.12 + 0.5 * tw + au.high * 0.5 * tw, 0, 0.95));
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r * (1 + 0.4 * au.pulse * tw), 0, TAU); ctx.fill();
    }
    if (noir) {
      ctx.globalAlpha = clamp(0.5 + 0.5 * au.bassN);
      ctx.drawImage(this.clouds, Math.sin(st.now * 0.15) * 8, 0);
      ctx.globalAlpha = 1;
    }
    // arcs + beat ripples
    ctx.lineWidth = 2;
    for (const [i, rad] of [250, 365, 480].entries()) {
      ctx.strokeStyle = rgba(P.a, 0.2 - i * 0.03 + 0.12 * au.bassN);
      ctx.beginPath(); ctx.arc(CX, ARC_Y, rad * (1 + 0.02 * au.bassN), Math.PI, TAU); ctx.stroke();
    }
    for (const r of this.rings) {
      ctx.strokeStyle = rgba(P.a, r.a); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(CX, ARC_Y, r.r, Math.PI, TAU); ctx.stroke();
    }
    // valley mist + mountains
    const M = this.mountains;
    if (noir) ctx.drawImage(M.far, 0, H - M.MH);
    g = ctx.createRadialGradient(CX, H - 40, 0, CX, H - 40, 430);
    g.addColorStop(0, rgba(mix(P.a, WHITE, 0.2), 0.16 + 0.3 * au.bassN + 0.14 * au.pulse)); g.addColorStop(1, rgba(P.a, 0));
    ctx.fillStyle = g; ctx.fillRect(0, H - 480, W, 480);
    if (noir) ctx.drawImage(M.near, 0, H - M.MH);
    // vertical line down to the bottom sparkle
    const y0 = L.ctrl.y + L.ctrl.play / 2 + 34, y1 = SPARK_Y - 10;
    if (y1 > y0) {
      g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, rgba(P.a, 0)); g.addColorStop(1, rgba(P.a, 0.55));
      ctx.strokeStyle = g; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(CX, y0); ctx.lineTo(CX, y1); ctx.stroke();
    }
    sparkle(ctx, CX, SPARK_Y, 58 * (1 + 0.35 * au.pulse), P.a, 0.7 + 0.6 * au.pulse);
    // top arc + sparkle
    ctx.strokeStyle = rgba(P.a, 0.16); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(CX, 330, 228, Math.PI * 1.14, Math.PI * 1.86); ctx.stroke();
    sparkle(ctx, CX, 108, 44 * (1 + 0.2 * au.pulse), P.a, 0.6 + 0.4 * au.pulse);
  }

  // Top row: crescent moon (left), "NOW PLAYING" label (centre), live equalizer bars (right).
  topRow(ctx, st) {
    const P = this.P, y = TOP_Y, show = st.show;
    ctx.save();
    if (show.topIcons) {
      ctx.drawImage(this.moon, COL_L + 6 - 40, y - 40);
      ctx.fillStyle = rgba(P.a);
      ctx.shadowColor = rgba(P.a, 0.7); ctx.shadowBlur = 8;
      const bw = 7, gap = 6, x0 = COL_R - (4 * bw + 3 * gap), rest = [0.3, 0.65, 0.2, 0.45];
      this.eq.forEach((v, i) => {
        const h = 9 + 33 * clamp(Math.max(v, rest[i] * 0.8));
        ctx.beginPath(); ctx.roundRect(x0 + i * (bw + gap), y + 19 - h, bw, h, 3.5); ctx.fill();
      });
      ctx.shadowBlur = 0;
    }
    const label = (st.meta.label || '').toUpperCase();
    if (show.topLabel && label) {
      ctx.letterSpacing = '8px';
      ctx.fillStyle = rgba(P.text, 0.92);
      const t = fitText(ctx, label, 400, 23, HEAD_FONT, 440, 15);
      const w = ctx.measureText(t).width;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = rgba(P.a, 0.6); ctx.shadowBlur = 12;
      ctx.fillText(t, CX + 4, y);
      ctx.shadowBlur = 0;
      for (const d of [-1, 1]) {
        const x0 = CX + d * (w / 2 + 24), x1 = x0 + d * 110;
        const g = ctx.createLinearGradient(x0, 0, x1, 0);
        g.addColorStop(0, rgba(P.a, 0.7)); g.addColorStop(1, rgba(P.a, 0));
        ctx.strokeStyle = g; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      }
    }
    ctx.restore();
  }

  coverArt(ctx, st, L) {
    const c = L.cover, P = this.P, beat = st.show.coverBeat;
    const p = beat ? st.au.pulse : 0;
    const s = c.s * (1 + 0.012 * p), x = c.x + (c.s - s) / 2, y = c.y + (c.s - s) / 2, k = s / 400;
    ctx.save();
    ctx.globalAlpha = beat ? clamp(0.4 + 0.35 * st.au.bassN + 0.3 * p) : 0.55;
    ctx.drawImage(this.glow, x - 100 * k, y - 100 * k, 600 * k, 600 * k);
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.roundRect(x, y, s, s, c.r);
    ctx.save(); ctx.clip();
    if (this.cover) ctx.drawImage(this.cover, x, y, s, s);
    else {
      const g = ctx.createLinearGradient(x, y, x + s, y + s);
      g.addColorStop(0, rgba(mix(BG, P.a, 0.35))); g.addColorStop(1, rgba(mix(BG, P.a, 0.08)));
      ctx.fillStyle = g; ctx.fillRect(x, y, s, s);
      ctx.fillStyle = rgba(P.text, 0.5); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${s * 0.32}px ${FONT}`; ctx.fillText('♪', x + s / 2, y + s * 0.47);
    }
    ctx.restore();
    ctx.strokeStyle = rgba(mix(P.a, WHITE, 0.35), 0.95);
    ctx.lineWidth = Math.max(2, s / 260);
    ctx.shadowColor = rgba(P.a, 0.9); ctx.shadowBlur = 12 + 14 * p;
    ctx.stroke();
    ctx.restore();
  }

  // Text that doesn't fit slides sideways (pause, scroll, repeat), like a music app's title.
  marquee(ctx, key, text, x, y, maxW, font, size, color, now) {
    ctx.font = font;
    const w = ctx.measureText(text).width;
    if (w <= maxW) { ctx.fillStyle = color; ctx.fillText(text, x, y); return; }
    let m = this.mq[key];
    if (!m || m.text !== text) m = this.mq[key] = { text, t0: now };
    const gap = 90, speed = 55, pause = 2.5, cycle = w + gap;
    const t = (now - m.t0) % (pause + cycle / speed);
    const o = t < pause ? 0 : (t - pause) * speed;
    const h = Math.ceil(size * 1.6), by = Math.ceil(size * 1.2), mw = Math.min(this.mqCan.width, Math.ceil(maxW));
    const c = this.mqCan.getContext('2d');
    c.clearRect(0, 0, this.mqCan.width, this.mqCan.height);
    c.font = font; c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillText(text, -o, by); c.fillText(text, -o + cycle, by);
    c.globalCompositeOperation = 'destination-in';
    const g = c.createLinearGradient(0, 0, mw, 0);
    g.addColorStop(0, `rgba(0,0,0,${o > 0 ? 0 : 1})`); g.addColorStop(30 / mw, 'rgba(0,0,0,1)');
    g.addColorStop(1 - 44 / mw, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, mw, h);
    c.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.mqCan, 0, 0, mw, h, x, y - by, mw, h);
  }

  // Title, artist, album and heart: during a layout switch they fade out where they were and fade in where
  // they go, so the text never slides across the shrinking cover.
  meta(ctx, st, L) {
    if (this.lt >= 1) return this.metaAt(ctx, st, L, 1);
    const t = easeIO(this.lt);
    if (t < 0.5) this.metaAt(ctx, st, this.from, 1 - 2 * t);
    else this.metaAt(ctx, st, this.to, 2 * t - 1);
  }
  metaAt(ctx, st, L, alpha) {
    const P = this.P, T = L.title, A = L.artist, B = L.album, h = L.heart, show = st.show;
    if (alpha < 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    this.marquee(ctx, 'title', st.meta.title || '', T.x, T.y, T.maxW, `700 ${T.size}px ${FONT}`, T.size, rgba(P.text), st.now);
    this.marquee(ctx, 'artist', st.meta.artist || '', A.x, A.y, T.maxW, `500 ${A.size}px ${FONT}`, A.size, rgba(P.sub), st.now);
    if (show.album && st.meta.album) {
      ctx.strokeStyle = rgba(P.sub, 0.85); ctx.fillStyle = rgba(P.sub, 0.85); ctx.lineWidth = Math.max(1.6, B.size * 0.08);
      disc(ctx, B.x + B.size * 0.42, B.y - B.size * 0.34, B.size);
      const tx = B.x + B.size * 1.12;
      this.marquee(ctx, 'album', st.meta.album, tx, B.y, T.maxW - (tx - B.x), `500 ${B.size}px ${FONT}`, B.size, rgba(P.sub, 0.85), st.now);
    }
    if (show.heart) {
      heartPath(ctx, h.x, h.y, h.s);
      ctx.lineWidth = Math.max(3, h.s * 0.075); ctx.lineJoin = 'round';
      ctx.strokeStyle = rgba(P.a);
      if (st.liked) {
        ctx.fillStyle = rgba(P.a);
        ctx.shadowColor = rgba(P.a, 0.8); ctx.shadowBlur = show.controlsBeat ? 14 * st.au.pulse : 6;
        ctx.fill();
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  progress(ctx, st, L) {
    const P = this.P, y = L.bar.y, f = st.duration > 0 ? clamp(st.time / st.duration) : 0;
    const xk = COL_L + f * (COL_R - COL_L), p = st.show.controlsBeat ? st.au.pulse : 0;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineWidth = 5;
    ctx.strokeStyle = rgba(P.text, 0.26);
    ctx.beginPath(); ctx.moveTo(COL_L, y); ctx.lineTo(COL_R, y); ctx.stroke();
    ctx.strokeStyle = rgba(P.a);
    ctx.beginPath(); ctx.moveTo(COL_L, y); ctx.lineTo(xk, y); ctx.stroke();
    ctx.fillStyle = rgba(mix(P.a, WHITE, 0.1));
    ctx.shadowColor = rgba(P.a, 0.9); ctx.shadowBlur = 10 + 16 * p;
    ctx.beginPath(); ctx.arc(xk, y, 13, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = `500 28px ${FONT}`; ctx.fillStyle = rgba(P.sub); ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; ctx.fillText(fmtTime(st.time), COL_L, L.times.y);
    ctx.textAlign = 'right'; ctx.fillText(fmtTime(st.duration), COL_R, L.times.y);
    ctx.restore();
  }

  controls(ctx, st, L) {
    const P = this.P, C = L.ctrl, y = C.y, s = C.icon, p = st.show.controlsBeat ? st.au.pulse : 0;
    ctx.save();
    ctx.strokeStyle = rgba(P.a); ctx.fillStyle = rgba(P.a);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (st.show.shuffleRepeat) {
      ctx.lineWidth = s * 0.08;
      shuffle(ctx, CX - C.outer, y, s);
      repeat(ctx, CX + C.outer, y, s);
    }
    ctx.lineWidth = s * 0.06; skip(ctx, CX - C.inner, y, s * 1.05, -1); skip(ctx, CX + C.inner, y, s * 1.05, 1);
    // play / pause button (glows with the beat, never changes size)
    const r = C.play / 2;
    ctx.shadowColor = rgba(P.a, 0.35 + 0.45 * p); ctx.shadowBlur = 18 + 30 * p;
    ctx.fillStyle = rgba(P.a);
    ctx.beginPath(); ctx.arc(CX, y, r, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = rgba(DARK); ctx.strokeStyle = rgba(DARK); ctx.lineWidth = r * 0.08;
    if (st.playing) {
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.roundRect(CX + d * r * 0.2 - r * 0.09, y - r * 0.36, r * 0.18, r * 0.72, r * 0.05); ctx.fill(); }
    } else {
      ctx.beginPath(); ctx.moveTo(CX - r * 0.24, y - r * 0.36); ctx.lineTo(CX + r * 0.4, y); ctx.lineTo(CX - r * 0.24, y + r * 0.36); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  extra(ctx, L) {
    const E = L.extra, P = this.P;
    if (E.a < 0.01) return;
    ctx.save();
    ctx.globalAlpha = E.a;
    ctx.strokeStyle = rgba(P.a); ctx.fillStyle = rgba(P.a);
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    devices(ctx, COL_L + 26, E.y, 50);
    queue(ctx, COL_R - 26, E.y, 50);
    ctx.restore();
  }

  // Player + lyrics: the current line big, the next one dim under it.
  lyricsBlock(ctx, st, L) {
    const B = L.block, ly = st.lyrics, P = this.P, fade = B.a ** 3;
    if (fade < 0.01 || !ly.lines.length) return;
    const idx = ly.synced ? currentIndex(ly.lines, st.lyTime) : 0;
    const textAt = (i) => (i >= 0 && i < ly.lines.length ? ly.lines[i].text || '♪' : '♪');
    if (idx !== this.blk.idx) { this.blk.prev = this.blk.idx === -2 ? '' : textAt(this.blk.idx); this.blk.idx = idx; this.blk.t = 0; }
    this.blk.t = Math.min(1, this.blk.t + st.dt / 0.4);
    const e = easeOut(this.blk.t), cur = textAt(idx);
    const next = ly.synced && idx + 1 < ly.lines.length ? ly.lines[idx + 1].text : '';
    const maxW = COL_R - COL_L;
    const lay = (text) => {
      for (const size of [52, 44, 38]) {
        ctx.font = `800 ${size}px ${FONT}`;
        const lines = wrap(ctx, text, maxW);
        if (lines.length <= 2 || size === 38) return { size, lines: lines.slice(0, 3) };
      }
    };
    const put = (text, alpha, dy, glow) => {
      if (alpha < 0.01 || !text) return;
      const { size, lines } = lay(text), lh = size * 1.18, top = B.y - (lines.length * lh) / 2 + dy;
      ctx.globalAlpha = alpha * fade;
      ctx.fillStyle = rgba(mix(P.text, WHITE, 0.25));
      ctx.shadowColor = rgba(P.a, 0.8); ctx.shadowBlur = glow;
      lines.forEach((l, i) => ctx.fillText(l, CX, top + lh * (i + 0.5)));
      ctx.shadowBlur = 0;
    };
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    put(this.blk.prev, Math.max(0, 1 - e * 1.8), -90 * e, 0);
    put(cur, Math.min(1, e * 1.25), 60 * (1 - e), 8 + 22 * st.au.pulse);
    if (next) {
      ctx.globalAlpha = 0.42 * e * fade;
      ctx.fillStyle = rgba(P.sub);
      ctx.fillText(fitText(ctx, next, 600, 34, FONT, maxW, 26), CX, B.y + 112);
    }
    ctx.restore();
  }

  // Lyrics view: big scrolling lines like a music app's lyrics screen.
  lyricsFull(ctx, st, L) {
    const F = L.full, ly = st.lyrics, P = this.P, fade = F.a ** 3;
    if (fade < 0.01 || !ly.lines.length) return;
    const areaH = Math.min(1000, F.bottom - F.top), maxW = COL_R - COL_L, size = 64, lh = 76, gap = 30;
    const o = this.full.can.getContext('2d');
    o.font = `800 ${size}px ${FONT}`;
    const key = `${ly.version}|${size}`;
    if (this.full.key !== key) {
      let y = 0;
      this.full.items = ly.lines.map((l) => {
        const lines = wrap(o, l.text || '♪', maxW), it = { lines, y0: y, h: lines.length * lh };
        y += it.h + gap;
        return it;
      });
      this.full.key = key;
      this.full.scroll = null;
    }
    const items = this.full.items;
    const idx = ly.synced ? currentIndex(ly.lines, st.lyTime) : -1;
    const target = idx >= 0 ? items[idx].y0 : -80;
    if (this.full.scroll === null) this.full.scroll = target;
    this.full.scroll += (target - this.full.scroll) * (1 - Math.exp(-st.dt * 6));
    const anchor = areaH * 0.3;
    o.clearRect(0, 0, W, 1000);
    o.textAlign = 'left'; o.textBaseline = 'top';
    items.forEach((it, i) => {
      const y = it.y0 - this.full.scroll + anchor;
      if (y > areaH || y + it.h < 0) return;
      const alpha = !ly.synced ? 0.85 : i === idx ? 1 : i < idx ? 0.3 : Math.max(0.3, 0.55 - 0.06 * (i - idx - 1));
      o.globalAlpha = alpha;
      o.fillStyle = rgba(i === idx ? mix(P.text, WHITE, 0.3) : P.text);
      if (i === idx) { o.shadowColor = rgba(P.a, 0.85); o.shadowBlur = 10 + 24 * st.au.pulse; }
      it.lines.forEach((l, j) => o.fillText(l, COL_L, y + j * lh));
      o.shadowBlur = 0;
    });
    o.globalAlpha = 1;
    o.globalCompositeOperation = 'destination-in';
    const g = o.createLinearGradient(0, 0, 0, areaH);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.12, 'rgba(0,0,0,1)');
    g.addColorStop(0.84, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    o.fillStyle = g; o.fillRect(0, 0, W, areaH);
    o.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.drawImage(this.full.can, 0, 0, W, areaH, 0, F.top, W, areaH);
    ctx.restore();
  }
}
