/** Everything the soundscape needs to know about the listener's surroundings each frame. */
export interface SoundParams {
  dt: number;
  /** Metres to the stream centreline. */
  streamDist: number;
  /** 0–1 flow of the nearest reach. */
  flow: number;
  /** 0–1 proximity to a built riffle. */
  riffle: number;
  /** Metres to the headwater falls. */
  fallsDist: number;
  /** Metres to the campfire. */
  campDist: number;
  /** ~1 breeze, ~2.6 storm. */
  wind: number;
  daylight: number;
  golden: number;
  night: number;
  /** 0–1 watershed health; more life, more song. */
  health: number;
  storm: number;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
}

type Surface = 'grass' | 'water' | 'gravel';

/** Procedural WebAudio ambience: no audio files, everything synthesised from noise and oscillators. */
export class Soundscape {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private wind!: GainNode;
  private windFilter!: BiquadFilterNode;
  private stream!: GainNode;
  private riffle!: GainNode;
  private falls!: GainNode;
  private rain!: GainNode;
  private crickets!: GainNode;
  private birdTimer = 1;
  private frogTimer = 2;
  private crackleTimer = 0;
  private gust = 0;
  private gustTarget = 0;
  private volume = 0.8;

  get started(): boolean {
    return this.ctx !== null;
  }

  /** Must be called from a user gesture (browsers block autoplay). */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    // Pinkish noise (Paul Kellet's filter) reads as natural rather than hiss.
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }

    const bed = (filterType: BiquadFilterType, freq: number, q: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.8 + Math.random() * 0.4;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start(0, Math.random() * 3);
      return { gain: g, filter: f };
    };
    const w = bed('lowpass', 420, 0.5);
    this.wind = w.gain;
    this.windFilter = w.filter;
    this.stream = bed('bandpass', 1100, 0.6).gain;
    this.riffle = bed('highpass', 2600, 0.4).gain;
    this.falls = bed('lowpass', 900, 0.3).gain;
    this.rain = bed('highpass', 1800, 0.3).gain;

    // Crickets: a high carrier gated by a fast pulse train.
    const carrier = ctx.createOscillator();
    carrier.frequency.value = 4400;
    const gate = ctx.createGain();
    gate.gain.value = 0;
    const pulse = ctx.createOscillator();
    pulse.type = 'square';
    pulse.frequency.value = 28;
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.5;
    pulse.connect(pulseDepth).connect(gate.gain);
    this.crickets = ctx.createGain();
    this.crickets.gain.value = 0;
    carrier.connect(gate).connect(this.crickets).connect(this.master);
    carrier.start();
    pulse.start();
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  private ramp(g: GainNode, value: number, tc = 0.4): void {
    g.gain.setTargetAtTime(value, this.ctx!.currentTime, tc);
  }

  update(p: SoundParams): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (Math.random() < p.dt * 0.4) this.gustTarget = Math.random();
    this.gust += (this.gustTarget - this.gust) * Math.min(1, p.dt * 0.8);
    this.ramp(this.wind, (0.05 + 0.1 * this.gust) * p.wind * (0.6 + 0.4 * p.daylight), 0.6);
    this.windFilter.frequency.setTargetAtTime(300 + 500 * this.gust * p.wind, ctx.currentTime, 0.5);

    const near = Math.exp(-Math.max(0, p.streamDist - 2) / 8);
    this.ramp(this.stream, near * (0.12 + 0.35 * p.flow));
    this.ramp(this.riffle, near * p.riffle * 0.22);
    this.ramp(this.falls, Math.exp(-p.fallsDist / 35) * 0.9, 0.6);
    this.ramp(this.rain, p.storm * 0.35, 1.2);
    const insects = p.season === 'winter' ? 0 : p.night * (0.2 + p.health) * 0.012;
    this.ramp(this.crickets, insects, 1.5);

    // Birdsong: richer and more frequent as the watershed recovers, peaking at the dawn chorus.
    if (p.season !== 'winter' || Math.random() < 0.3) {
      const rate = p.daylight * (0.12 + p.health * 1.1) * (1 + p.golden * 2) * (1 - p.storm * 0.8);
      this.birdTimer -= p.dt * rate;
      if (this.birdTimer <= 0) {
        this.birdTimer = 0.6 + Math.random() * 2.5;
        this.bird(p.health);
      }
    }
    if (p.night > 0.5 && p.season === 'spring' && p.streamDist < 40) {
      this.frogTimer -= p.dt * (0.5 + p.health * 2);
      if (this.frogTimer <= 0) {
        this.frogTimer = 0.3 + Math.random() * 1.2;
        this.peeper(Math.exp(-p.streamDist / 20));
      }
    }
    if (p.campDist < 15) {
      this.crackleTimer -= p.dt * 9;
      if (this.crackleTimer <= 0) {
        this.crackleTimer = Math.random();
        this.click(Math.exp(-p.campDist / 4) * 0.25);
      }
    }
  }

  private envelope(peak: number, attack: number, release: number, pan = 0): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    g.connect(panner).connect(this.master);
    return g;
  }

  private bird(health: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pan = Math.random() * 2 - 1;
    const loud = 0.03 + Math.random() * 0.05;
    const kind = Math.floor(Math.random() * (health > 0.5 ? 4 : 2));
    const notes = kind === 0 ? 1 : kind === 1 ? 3 + Math.floor(Math.random() * 4) : kind === 2 ? 2 : 8;
    const base = 2200 + Math.random() * 2200;
    for (let n = 0; n < notes; n++) {
      const start = t + n * (kind === 3 ? 0.05 : 0.14 + Math.random() * 0.06);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const len = kind === 3 ? 0.04 : 0.09 + Math.random() * 0.12;
      const f0 = base * (kind === 2 ? 1.3 : 1 + (Math.random() - 0.5) * 0.25);
      osc.frequency.setValueAtTime(f0, start);
      // Whistles slur down, warbles wobble.
      if (kind === 2) osc.frequency.exponentialRampToValueAtTime(f0 * 0.72, start + len);
      else osc.frequency.exponentialRampToValueAtTime(f0 * (0.85 + Math.random() * 0.4), start + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(loud, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + len);
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      osc.connect(g).connect(panner).connect(this.master);
      osc.start(start);
      osc.stop(start + len + 0.02);
    }
  }

  private peeper(level: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(2700, t);
    osc.frequency.linearRampToValueAtTime(3150, t + 0.12);
    osc.connect(this.envelope(0.02 * level, 0.02, 0.12, Math.random() * 2 - 1));
    osc.start(t);
    osc.stop(t + 0.2);
  }

  private burst(filterType: BiquadFilterType, freq: number, peak: number, attack: number, release: number, pan = 0, rate = 1): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    src.connect(f).connect(this.envelope(peak, attack, release, pan));
    src.start(0, Math.random() * 3, attack + release + 0.1);
  }

  private click(level: number): void {
    this.burst('highpass', 2500, level, 0.002, 0.03 + Math.random() * 0.05, Math.random() - 0.5, 1.5);
  }

  footstep(surface: Surface, intensity = 1): void {
    if (surface === 'water') this.burst('bandpass', 600, 0.28 * intensity, 0.01, 0.32, (Math.random() - 0.5) * 0.3, 0.7);
    else if (surface === 'gravel') this.burst('bandpass', 2000, 0.16 * intensity, 0.005, 0.12, (Math.random() - 0.5) * 0.3, 1.2);
    else this.burst('bandpass', 900, 0.1 * intensity, 0.01, 0.14, (Math.random() - 0.5) * 0.3, 0.9);
  }

  thunder(distance: number): void {
    const level = Math.max(0.15, 1 - distance / 3);
    this.burst('lowpass', 160, 0.9 * level, 0.08, 3.5 + Math.random() * 2, Math.random() - 0.5, 0.45);
    this.burst('lowpass', 420, 0.4 * level, 0.02, 1.2, Math.random() - 0.5, 0.6);
  }

  /** Short tactile cue for tool use (soil, water, stone, leaves, or the click of a switch). */
  toolSound(kind: 'soil' | 'water' | 'stone' | 'leaves' | 'switch'): void {
    if (kind === 'switch') {
      this.burst('bandpass', 2600, 0.12, 0.001, 0.018, -0.2, 1.6);
      setTimeout(() => this.burst('bandpass', 1700, 0.07, 0.001, 0.025, -0.2, 1.4), 45);
    } else if (kind === 'water') this.burst('bandpass', 700, 0.3, 0.01, 0.5, 0, 0.8);
    else if (kind === 'stone') {
      this.burst('bandpass', 1800, 0.35, 0.002, 0.08, 0, 1.4);
      setTimeout(() => this.burst('bandpass', 1400, 0.25, 0.002, 0.1, 0, 1.3), 120);
    } else if (kind === 'leaves') this.burst('highpass', 3000, 0.2, 0.02, 0.3, 0, 1.2);
    else this.burst('lowpass', 500, 0.35, 0.01, 0.25, 0, 0.7);
  }
}
