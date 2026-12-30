/** All sound is made in code: engine, surf, effects and a small original tune. */
const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const BASS = [38, 38, 45, 43, 36, 36, 43, 41];
const TUNE = [74, 0, 69, 72, 0, 69, 67, 0, 65, 0, 67, 69, 0, 0, 62, 0, 74, 0, 77, 76, 0, 72, 69, 0, 67, 0, 69, 72, 0, 0, 69, 0];

export class Audio {
  private ctx?: AudioContext;
  private master!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private engine?: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode; gain: GainNode };
  private surf?: { gain: GainNode; filter: BiquadFilterNode };
  private step = 0;
  private nextStep = 0;
  private racing = false;
  private paused = false;
  on = true;

  /** Browsers and iOS only allow sound after a tap. */
  unlock() {
    if (this.ctx) {
      if (!this.paused && this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const c = this.ctx;
    // Play a 1-sample silent buffer to reliably wake iOS WKWebView audio on first tap.
    try {
      const kick = c.createBufferSource();
      kick.buffer = c.createBuffer(1, 1, c.sampleRate);
      kick.connect(c.destination);
      kick.start(0);
    } catch {
      // Ignore if already unlocked.
    }
    c.addEventListener('statechange', () => {
      if (!this.paused && (c.state === 'suspended' || (c.state as string) === 'interrupted')) {
        void c.resume().catch(() => {});
      } else if (c.state === 'running') {
        this.nextStep = c.currentTime + 0.05;
      }
    });
    this.master = c.createGain();
    this.master.gain.value = this.on ? 0.7 : 0;
    const squash = c.createDynamicsCompressor();
    this.master.connect(squash).connect(c.destination);
    this.music = c.createGain();
    this.music.gain.value = 0.34;
    this.music.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const a = c.createOscillator();
    const b = c.createOscillator();
    a.type = 'sawtooth';
    b.type = 'square';
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = c.createGain();
    gain.gain.value = 0;
    a.connect(filter);
    b.connect(filter);
    filter.connect(gain).connect(this.master);
    a.start();
    b.start();
    this.engine = { a, b, filter, gain };

    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const sf = c.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 420;
    const sg = c.createGain();
    sg.gain.value = 0;
    src.connect(sf).connect(sg).connect(this.master);
    src.start();
    this.surf = { gain: sg, filter: sf };
    this.nextStep = c.currentTime + 0.1;
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.05);
  }

  suspend(paused: boolean) {
    this.paused = paused;
    if (!this.ctx) return;
    if (!paused) this.nextStep = this.ctx.currentTime + 0.05;
    void (paused ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  /** Recover audio after iOS phone calls, notifications, or Control Center interruptions. */
  resumeIfActive() {
    if (!this.ctx || this.paused) return;
    if (this.ctx.state !== 'running') {
      this.nextStep = this.ctx.currentTime + 0.05;
      void this.ctx.resume().catch(() => {});
    }
  }

  /** `rev` 0 to 1.4, `danger` 0 to 1 for how close the wave is. */
  frame(racing: boolean, rev: number, danger: number) {
    const c = this.ctx;
    if (!c || !this.engine || !this.surf || c.state !== 'running') return;
    const t = c.currentTime;
    const f = 46 + rev * 78;
    this.engine.a.frequency.setTargetAtTime(f, t, 0.06);
    this.engine.b.frequency.setTargetAtTime(f * 0.502, t, 0.06);
    this.engine.filter.frequency.setTargetAtTime(240 + rev * 900, t, 0.08);
    this.engine.gain.gain.setTargetAtTime(racing ? 0.045 + rev * 0.05 : 0, t, 0.12);
    this.surf.gain.gain.setTargetAtTime(0.05 + danger * 0.5, t, 0.3);
    this.surf.filter.frequency.setTargetAtTime(380 + danger * 700, t, 0.3);
    this.racing = racing;
    this.playMusic(danger);
  }

  private playMusic(danger: number) {
    const c = this.ctx!;
    const beat = 60 / (this.racing ? 132 + danger * 14 : 96) / 2;
    if (this.nextStep < c.currentTime - 0.5) this.nextStep = c.currentTime;
    while (this.nextStep < c.currentTime + 0.14) {
      const t = this.nextStep;
      const i = this.step++;
      const bar = Math.floor(i / 8) % 8;
      const n = TUNE[i % 32];
      const lift = Math.floor(i / 64) % 2 ? 5 : 0;
      if (n) this.pluck(NOTE(n + (i % 128 > 95 ? lift : 0)), t, 0.2, 0.32);
      if (i % 4 === 0 || (this.racing && i % 4 === 3)) this.pluck(NOTE(BASS[bar]), t, 0.42, 0.3, 'triangle');
      if (this.racing) {
        if (i % 4 === 0) this.thump(t, 0.5, this.music);
        if (i % 4 === 2) this.hiss(t, 0.09, 1900, 0.22, this.music);
        this.hiss(t, 0.03, 7000, 0.08, this.music);
      }
      this.nextStep += beat;
    }
  }

  private pluck(freq: number, t: number, gain: number, len: number, type: OscillatorType = 'sine') {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const o2 = c.createOscillator();
    const g2 = c.createGain();
    g2.gain.value = 0.22;
    o2.frequency.value = freq * 4;
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(this.music);
    o.start(t);
    o2.start(t);
    o.stop(t + len);
    o2.stop(t + len * 0.4);
  }

  private thump(t: number, gain: number, out: AudioNode = this.master, from = 150) {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.22);
  }

  private hiss(t: number, len: number, freq: number, gain: number, out: AudioNode = this.master, type: BiquadFilterType = 'bandpass', to = freq) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + len);
  }

  play(name: 'tap' | 'count' | 'go' | 'shove' | 'miss' | 'knock' | 'crash' | 'splash' | 'shell' | 'close' | 'surge' | 'jump' | 'land' | 'warn' | 'win' | 'washed') {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    switch (name) {
      case 'tap': this.pluck(660, t, 0.35, 0.1); break;
      case 'count': this.pluck(440, t, 0.9, 0.3); break;
      case 'go': [440, 660, 880].forEach((f) => this.pluck(f, t, 0.7, 0.6)); break;
      case 'shove': this.thump(t, 0.9, this.master, 220); this.hiss(t, 0.09, 1200, 0.5); break;
      case 'miss': this.hiss(t, 0.16, 900, 0.3, this.master, 'bandpass', 2600); break;
      case 'knock': this.thump(t, 1, this.master, 190); this.hiss(t + 0.04, 0.5, 2400, 0.5, this.master, 'lowpass', 300); [660, 880].forEach((f, i) => this.pluck(f, t + 0.1 + i * 0.07, 0.6, 0.3)); break;
      case 'crash': this.thump(t, 1.2, this.master, 260); this.hiss(t, 0.6, 3000, 0.7, this.master, 'lowpass', 200); break;
      case 'splash': this.hiss(t, 0.35, 2600, 0.35, this.master, 'lowpass', 500); break;
      case 'shell': this.pluck(1175, t, 0.4, 0.18); this.pluck(1568, t + 0.05, 0.35, 0.2); break;
      case 'close': this.hiss(t, 0.25, 500, 0.5, this.master, 'bandpass', 3000); break;
      case 'surge': this.hiss(t, 0.9, 300, 0.7, this.master, 'bandpass', 3600); this.thump(t, 0.6); break;
      case 'jump': this.hiss(t, 0.3, 400, 0.3, this.master, 'bandpass', 1800); break;
      case 'land': this.thump(t, 0.6); this.hiss(t, 0.12, 900, 0.3); break;
      case 'warn': [784, 784].forEach((f, i) => this.pluck(f, t + i * 0.11, 0.7, 0.1, 'triangle')); break;
      case 'win': [587, 740, 880, 1175].forEach((f, i) => this.pluck(f, t + i * 0.12, 0.8, 0.7)); break;
      case 'washed': this.hiss(t, 2.2, 1800, 1, this.master, 'lowpass', 160); break;
    }
  }
}
