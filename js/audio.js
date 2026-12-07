// Plays the song and measures it: bass / mid / high levels and beats for the visuals.
// With no song loaded it runs a demo clock with a steady 112 BPM pulse, so the look can be previewed.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class AudioEngine {
  constructor() {
    this.el = new Audio();
    this.el.preload = 'auto';
    this.hasFile = false;
    this.ctx = null;
    this.demo = { time: 0, playing: false };
    this.fx = { bass: 0, bassN: 0, mid: 0, high: 0, pulse: 0, beat: false, peak: 0.5, floor: 0.2, hist: [], prev: 0, last: -9, clock: 0 };
  }

  load(blob) {
    return new Promise((resolve, reject) => {
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = URL.createObjectURL(blob);
      this.el.onloadedmetadata = () => { this.hasFile = true; resolve(); };
      this.el.onerror = () => reject(new Error('this browser could not read that audio file'));
      this.el.src = this.url;
    });
  }

  ensureCtx() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.src = this.ctx.createMediaElementSource(this.el);
      this.an = this.ctx.createAnalyser();
      this.an.fftSize = 2048;
      this.an.smoothingTimeConstant = 0.25;
      this.src.connect(this.an);
      this.an.connect(this.ctx.destination);
      this.dest = this.ctx.createMediaStreamDestination();
      this.src.connect(this.dest);
      this.bins = new Float32Array(this.an.frequencyBinCount);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  get time() { return this.hasFile ? this.el.currentTime : this.demo.time; }
  get duration() { return this.hasFile ? this.el.duration : NaN; }
  get playing() { return this.hasFile ? !this.el.paused && !this.el.ended : this.demo.playing; }

  async play() {
    if (this.hasFile) { this.ensureCtx(); await this.el.play(); }
    else this.demo.playing = true;
  }
  pause() { if (this.hasFile) this.el.pause(); this.demo.playing = false; }
  seek(t) {
    t = Math.max(0, t || 0);
    if (!this.hasFile) { this.demo.time = t; return Promise.resolve(); }
    return new Promise((resolve) => {
      const done = () => { this.el.removeEventListener('seeked', done); resolve(); };
      this.el.addEventListener('seeked', done);
      this.el.currentTime = isFinite(this.el.duration) ? Math.min(t, this.el.duration) : t;
      setTimeout(done, 1500);
    });
  }
  tick(dt, maxT) {
    if (this.hasFile || !this.demo.playing) return;
    this.demo.time += dt;
    if (maxT && this.demo.time >= maxT) { this.demo.time = maxT; this.demo.playing = false; }
  }
  recordTrack() { this.ensureCtx(); return this.dest.stream.getAudioTracks()[0]; }

  analyse(dt, sens = 1) {
    const f = this.fx;
    f.clock += dt; f.beat = false;
    // bass/mid/high: 0..1 loudness for the visuals; energy: linear bass power for beat detection
    let bass = 0, mid = 0, high = 0, energy = 0, bands = [0, 0, 0, 0];
    if (this.hasFile && this.ctx && this.playing) {
      this.an.getFloatFrequencyData(this.bins); // dB per bin
      const hz = this.ctx.sampleRate / 2 / this.bins.length;
      const band = (lo, hi) => {
        let db = 0, pw = 0, n = 0;
        for (let i = Math.max(1, Math.floor(lo / hz)); i <= Math.ceil(hi / hz) && i < this.bins.length; i++) {
          const v = Math.max(-100, this.bins[i]); db += v; pw += Math.pow(10, v / 10); n++;
        }
        return n ? [clamp((db / n + 90) / 65), pw / n] : [0, 0];
      };
      [bass, energy] = band(40, 150); [mid] = band(300, 2000); [high] = band(4000, 11000);
      bands = [bass, band(150, 600)[0], band(600, 2500)[0], band(2500, 10000)[0]];
    } else if (!this.hasFile && this.demo.playing) {
      const t = this.demo.time, ph = (t * 112) / 60, fr = ph - Math.floor(ph);
      bass = 0.25 + 0.6 * Math.exp(-fr * 5) * (Math.floor(ph) % 4 === 3 ? 0.7 : 1);
      energy = Math.pow(10, bass * 4);
      mid = 0.35 + 0.15 * Math.sin(t * 2.1);
      high = 0.25 + 0.2 * Math.abs(Math.sin(t * 7.3));
      bands = [bass, 0.4 + 0.3 * Math.abs(Math.sin(t * 3.1)), mid + 0.2 * Math.sin(t * 5.3), high];
    }
    f.bands = bands.map((v) => clamp(v));
    const att = 1 - Math.exp(-dt * 28), rel = 1 - Math.exp(-dt * 5);
    f.bass += (bass - f.bass) * (bass > f.bass ? att : rel);
    f.mid += (mid - f.mid) * rel;
    f.high += (high - f.high) * (1 - Math.exp(-dt * 10));
    // auto gain, so quiet and loud songs both move the visuals
    f.peak = Math.max(bass, f.peak - dt * 0.05);
    f.floor = Math.min(bass, f.floor + dt * 0.03);
    f.bassN = clamp((f.bass - f.floor) / Math.max(0.15, f.peak - f.floor));
    // beat = bass energy jumps well above its average over the last second
    f.hist.push([f.clock, energy]);
    while (f.hist.length && f.clock - f.hist[0][0] > 1) f.hist.shift();
    const mean = f.hist.reduce((a, h) => a + h[1], 0) / f.hist.length;
    const ratio = energy / Math.max(1e-9, mean);
    if (ratio > 1 + 0.45 / sens && bass > 0.2 && energy >= f.prev && f.clock - f.last > 0.25) {
      f.beat = true; f.last = f.clock;
      f.pulse = clamp(0.5 + (ratio - 1) * 0.5);
    }
    f.prev = energy;
    f.ratio = ratio;
    f.pulse *= Math.exp(-dt * 5);
    return f;
  }
}
