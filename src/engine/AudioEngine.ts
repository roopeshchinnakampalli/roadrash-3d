/**
 * Spatial Web Audio API Sound Engine:
 * - Layered 5-gear RPM superbike synth with off-throttle exhaust crackles
 * - Stereo-panned police siren (pans left/right relative to cop position!)
 * - Doppler-shifted oncoming car whoosh
 * - Combat impacts, weapon steal, crash crunch, Nitro roar, and toggleable synthwave groove
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPan: StereoPannerNode | null = null;

  public muted: boolean = false;
  public musicEnabled: boolean = true;
  private unlocked: boolean = false;
  private sirenPhase: number = 0;
  private musicTimer: number = 0;
  private musicStep: number = 0;

  public suspend() {
    this.ctx?.suspend().catch(() => {});
  }

  public resume() {
    if (this.unlocked) this.ctx?.resume().catch(() => {});
  }

  public unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.4;
      this.masterGain.connect(this.ctx.destination);

      // Multi-oscillator superbike engine
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.Q.value = 3.2;
      this.engineFilter.frequency.value = 360;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 54;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 108;

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.45;
      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(subGain);
      subGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Stereo-panned police siren
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 680;
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenPan = this.ctx.createStereoPanner();
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.sirenPan);
      this.sirenPan.connect(this.masterGain);
      this.sirenOsc.start();

      this.unlocked = true;
    } catch {
      // AudioContext blocked
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.4, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  public updateContinuous(
    dt: number,
    activeRacing: boolean,
    rpm: number,
    gear: number,
    speedRatio: number,
    nitroActive: boolean,
    crashed: boolean,
    policeProximity: number,
    policePan: number // -1..1
  ) {
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.engineFilter) return;
    const now = this.ctx.currentTime;

    if (!activeRacing || crashed) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    } else {
      const nitroPitch = nitroActive ? 1.24 : 1.0;
      const baseFreq = (48 + gear * 13 + rpm * 138) * nitroPitch;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.04);
      this.engineFilter.frequency.setTargetAtTime(
        (280 + rpm * 850 + speedRatio * 340) * nitroPitch,
        now,
        0.05
      );
      this.engineGain.gain.setTargetAtTime(0.08 + speedRatio * 0.12 + (nitroActive ? 0.04 : 0), now, 0.05);
    }

    if (this.sirenOsc && this.sirenGain && this.sirenPan) {
      if (activeRacing && policeProximity > 0.04) {
        this.sirenPhase += dt * 5.0;
        this.sirenOsc.frequency.setTargetAtTime(660 + Math.sin(this.sirenPhase) * 240, now, 0.02);
        this.sirenGain.gain.setTargetAtTime(policeProximity * 0.14, now, 0.05);
        this.sirenPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, policePan)), now, 0.06);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    // Driving OutRun / Synthwave bassline loop
    if (activeRacing && this.musicEnabled && !this.muted) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        this.musicTimer = 0.138;
        this.playSynthwaveStep(this.musicStep);
        this.musicStep = (this.musicStep + 1) % 32;
      }
    }
  }

  private playSynthwaveStep(step: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const bass = [
      65.41, 65.41, 130.81, 65.41, 77.78, 77.78, 155.56, 77.78,
      87.31, 87.31, 174.61, 87.31, 98.0, 98.0, 146.83, 98.0,
      65.41, 65.41, 130.81, 65.41, 77.78, 77.78, 155.56, 77.78,
      116.54, 116.54, 98.0, 98.0, 87.31, 0, 98.0, 73.42
    ];
    const freq = bass[step];
    if (freq > 0) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(760, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.12);
      g.gain.setValueAtTime(0.085, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.13);
    }
    if (step % 4 === 0) {
      this.playTone(130, 0.09, 'sine', 0.14, 0, 38);
    } else if (step % 4 === 2) {
      this.playNoise(0.04, 0.04, 2800, 0);
    }
  }

  public playDopplerWhoosh(pan: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const p = this.ctx.createStereoPanner();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.24);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    p.pan.value = Math.max(-1, Math.min(1, pan));
    osc.connect(g);
    g.connect(p);
    p.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
    this.playNoise(0.18, 0.09, 1100, pan);
  }

  public playSwing() {
    this.playNoise(0.08, 0.12, 960, 0);
  }

  public playHit(heavy: boolean, pan: number = 0) {
    this.playTone(heavy ? 230 : 175, heavy ? 0.19 : 0.12, heavy ? 'sawtooth' : 'triangle', heavy ? 0.34 : 0.26, 0, 40);
    this.playNoise(0.1, heavy ? 0.24 : 0.16, heavy ? 1500 : 850, pan);
  }

  public playWeaponSteal() {
    this.playTone(523.25, 0.08, 'square', 0.18, 0);
    this.playTone(783.99, 0.15, 'square', 0.2, 0.07);
  }

  public playNitro() {
    this.playNoise(0.4, 0.26, 1750, 0);
    this.playTone(170, 0.34, 'sawtooth', 0.22, 0, 560);
  }

  public playCrash() {
    this.playNoise(0.48, 0.36, 620, 0);
    this.playTone(115, 0.36, 'sawtooth', 0.26, 0, 30);
  }

  public playLand() {
    this.playTone(110, 0.12, 'triangle', 0.2, 0, 44);
  }

  public playCountdown(go: boolean) {
    this.playTone(go ? 880 : 440, go ? 0.34 : 0.14, 'square', 0.22, 0);
  }

  public playFinish() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.playTone(n, 0.17, 'square', 0.2, i * 0.1));
  }

  public playBusted() {
    this.playTone(740, 0.2, 'sawtooth', 0.24, 0, 460);
    this.playTone(740, 0.26, 'sawtooth', 0.24, 0.22, 340);
  }

  public playClick() {
    this.playTone(640, 0.045, 'square', 0.11, 0);
  }

  public playPurchase() {
    this.playTone(587.33, 0.09, 'square', 0.18, 0);
    this.playTone(880, 0.17, 'square', 0.22, 0.08);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay: number,
    endFreq?: number
  ) {
    if (!this.ctx || !this.masterGain) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    g.gain.setValueAtTime(volume, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private playNoise(duration: number, volume: number, filterFreq: number, pan: number) {
    if (!this.ctx || !this.masterGain) return;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));

    src.connect(filter);
    filter.connect(g);
    g.connect(p);
    p.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.01);
  }
}
