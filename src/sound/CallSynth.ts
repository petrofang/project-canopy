import type { FaunaRecord, HabitatId } from '../nature/types';
import { limiter, noteBuffer } from './graph';
import { scoreDuration, splitScore } from './Score';
import { compose } from './voices';

export interface CallOptions {
  /** World position of the animal (m). */
  x: number;
  y: number;
  z: number;
  /** 0–1, before distance. */
  volume: number;
  /** Identifies the individual: it keeps its own pitch and tempo from song to song. */
  seed: number;
}

interface Singer {
  x: number;
  y: number;
  z: number;
  volume: number;
  wetness: number;
  loudness: number;
  dry: GainNode;
  tone: BiquadFilterNode;
  pan: StereoPannerNode;
  send: GainNode;
  sources: AudioBufferSourceNode[];
  pending: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  leaving: boolean;
}

const MAX_SINGERS = 6;
/** Seconds of song rendered at a time. */
const CHUNK = 0.3;

/** How much each place answers back: trunks and rock walls scatter sound, open ground swallows it. */
const WETNESS: Readonly<Record<HabitatId, number>> = {
  hemlock_ravine: 1, rich_cove: 0.8, hardwood: 0.7, spruce_fir: 0.62, vernal_pool: 0.6, oak_ridge: 0.55, beaver_pond: 0.5,
  stream: 0.5, alder_bank: 0.4, bog: 0.3, krummholz: 0.2, old_field: 0.2, meadow: 0.14, alpine: 0.08,
};

/** Performs the voices of the animals in fauna.json at places in the world. */
export class CallSynth {
  private readonly ctx: BaseAudioContext;
  private readonly bus: GainNode;
  private readonly forest: ConvolverNode;
  private readonly offline: boolean;
  private readonly singers: Singer[] = [];
  /** Songs sung so far by each individual. */
  private readonly takes = new Map<number, number>();
  private readonly ear = { x: 0, y: 1.65, z: 0, rightX: 1, rightZ: 0 };
  private lastMove = -1;
  private place: HabitatId | null = null;

  constructor(ctx: BaseAudioContext, output: AudioNode) {
    this.ctx = ctx;
    this.offline = 'startRendering' in ctx;
    this.bus = limiter(ctx, output);
    this.forest = ctx.createConvolver();
    this.forest.normalize = false;
    this.forest.buffer = forestImpulse(ctx);
    this.forest.connect(this.bus);
  }

  /** Calls sounding now. */
  get active(): number {
    return this.singers.length;
  }

  /** Where the listener stands, which sets the reverberation. Without it, each animal's own habitat is used. */
  setHabitat(habitat: HabitatId): void {
    this.place = habitat;
  }

  setListener(x: number, y: number, z: number, forwardX: number, forwardZ: number): void {
    const length = Math.hypot(forwardX, forwardZ) || 1;
    this.ear.x = x;
    this.ear.y = y;
    this.ear.z = z;
    this.ear.rightX = -forwardZ / length;
    this.ear.rightZ = forwardX / length;
    const now = this.ctx.currentTime;
    if (now - this.lastMove < 0.05) return;
    this.lastMove = now;
    for (const s of this.singers) if (!s.leaving) this.locate(s, 0.06);
  }

  /** Starts a call and returns its length in seconds, or 0 if it has no voice or six louder animals are calling. */
  play(record: FaunaRecord, opts: CallOptions): number {
    const take = this.takes.get(opts.seed) ?? 0;
    const notes = record.call ? compose(record.id, opts.seed, take) : [];
    if (!notes.length) return 0;

    const { ctx } = this;
    const singer: Singer = {
      x: opts.x, y: opts.y, z: opts.z,
      volume: Math.min(1, Math.max(0, opts.volume)),
      wetness: WETNESS[this.place ?? record.habitats[0]] ?? 0.4,
      loudness: 0,
      dry: ctx.createGain(),
      tone: ctx.createBiquadFilter(),
      pan: ctx.createStereoPanner(),
      send: ctx.createGain(),
      sources: [],
      pending: 0,
      timer: undefined,
      leaving: false,
    };
    this.locate(singer, 0);
    if (!this.makeRoom(singer.loudness)) return 0;
    this.takes.set(opts.seed, take + 1);
    singer.tone.type = 'lowpass';
    singer.tone.Q.value = 0;
    singer.tone.connect(singer.dry).connect(singer.pan).connect(this.bus);
    singer.tone.connect(singer.send).connect(this.forest);
    this.singers.push(singer);

    const chunks = splitScore(notes, CHUNK);
    singer.pending = chunks.length;
    const start = ctx.currentTime + 0.03;
    const next = (i: number): void => {
      const source = ctx.createBufferSource();
      source.buffer = noteBuffer(ctx, chunks[i], (opts.seed * 31 + take * 977 + i) | 0);
      source.connect(singer.tone);
      source.onended = () => {
        source.disconnect();
        if (--singer.pending <= 0) this.finish(singer);
      };
      source.start(Math.max(ctx.currentTime, start + chunks[i][0].t));
      singer.sources.push(source);
      if (i + 1 >= chunks.length) return;
      if (this.offline) next(i + 1);
      // One chunk per timer tick keeps rendering out of any single frame, yet far ahead of the music.
      else singer.timer = setTimeout(() => next(i + 1), 30);
    };
    next(0);
    return scoreDuration(notes);
  }

  /** Fades out and releases every call. */
  stopAll(): void {
    for (const s of this.singers) this.dismiss(s);
  }

  private locate(s: Singer, glide: number): void {
    const dx = s.x - this.ear.x;
    const dy = s.y - this.ear.y;
    const dz = s.z - this.ear.z;
    const distance = Math.hypot(dx, dy, dz);
    const near = 1 / (1 + Math.pow(distance / 15, 1.3));
    s.loudness = s.volume * near;
    const side = (dx * this.ear.rightX + dz * this.ear.rightZ) / Math.max(distance, 0.001);
    const ahead = dx * this.ear.rightZ - dz * this.ear.rightX;
    // Air and leaves take the high notes first; the head shades sounds from behind a little.
    const cutoff = Math.max(1600, 17000 * Math.exp(-distance / 85) * (ahead < 0 ? 0.75 : 1));
    // Reverberation falls off slower than the direct sound, which is most of what makes a voice seem far away.
    const wet = s.wetness * s.volume * Math.pow(near, 0.6) * (0.1 + 0.2 * Math.min(1, distance / 40));
    this.steer(s.dry.gain, s.loudness * 0.7, glide);
    this.steer(s.tone.frequency, cutoff, glide);
    this.steer(s.pan.pan, side * 0.9 * Math.min(1, distance / 2.5), glide);
    this.steer(s.send.gain, wet, glide);
  }

  private steer(param: AudioParam, value: number, glide: number): void {
    if (glide > 0) param.setTargetAtTime(value, this.ctx.currentTime, glide);
    else param.value = value;
  }

  private makeRoom(loudness: number): boolean {
    let staying = 0;
    let faintest: Singer | null = null;
    for (const s of this.singers) {
      if (s.leaving) continue;
      staying++;
      if (!faintest || s.loudness < faintest.loudness) faintest = s;
    }
    if (staying < MAX_SINGERS || !faintest) return true;
    if (faintest.loudness >= loudness) return false;
    this.dismiss(faintest);
    return true;
  }

  private dismiss(s: Singer): void {
    if (s.leaving) return;
    s.leaving = true;
    clearTimeout(s.timer);
    const now = this.ctx.currentTime;
    s.dry.gain.setTargetAtTime(0, now, 0.04);
    s.send.gain.setTargetAtTime(0, now, 0.04);
    for (const source of s.sources) source.stop(now + 0.25);
    // Unrendered chunks never report that they ended, so release on a timer instead.
    setTimeout(() => this.finish(s), 400);
  }

  private finish(s: Singer): void {
    const i = this.singers.indexOf(s);
    if (i < 0) return;
    this.singers.splice(i, 1);
    clearTimeout(s.timer);
    s.tone.disconnect();
    s.dry.disconnect();
    s.pan.disconnect();
    s.send.disconnect();
    s.sources.length = 0;
  }
}

/** Sound scattered back by a wood: no walls, just hundreds of trunks answering at random, duller with every bounce. */
function forestImpulse(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * 1.1);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let smooth = 0;
    let energy = 0;
    for (let i = Math.floor(rate * (0.011 + ch * 0.004)); i < length; i++) {
      const t = i / rate;
      const density = Math.min(1, 0.02 + t * 5);
      const hit = Math.random() < density ? (Math.random() * 2 - 1) / Math.sqrt(density) : 0;
      const dull = 0.25 + 0.6 * Math.min(1, t / 0.7);
      smooth = smooth * dull + hit * (1 - dull);
      data[i] = smooth * Math.exp(-t / 0.17);
      energy += data[i] * data[i];
    }
    const gain = 0.8 / Math.sqrt(energy);
    for (let i = 0; i < length; i++) data[i] *= gain;
  }
  return buffer;
}
