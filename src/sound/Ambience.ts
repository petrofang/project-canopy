import type { DayPart, HabitatId } from '../nature/types';
import { cricketChirps } from '../nature/Weather';
import type { Season } from '../sim/Types';
import { limiter, loopBuffer, noteBuffer } from './graph';
import { seededRng, Take, type Note } from './Score';

type Making = Generator<void, AudioBuffer>;
/** Milliseconds of each timer tick spent preparing loops while the game is already running. */
const SLICE = 4;

export interface AmbienceState {
  dt: number;
  habitat: HabitatId;
  /** 0–1 leaf and branch cover overhead. */
  canopy: number;
  season: Season;
  dayPart: DayPart;
  /** ~1 breeze, ~2.6 storm, as in Soundscape. */
  wind: number;
  /** The gust passing over just now, about 0.1 – 1.6. Left out, gusts are made up. */
  gust?: number;
  /** Air temperature (C), which sets the crickets' tempo. */
  tempC?: number;
  /** Rain, 0–1. */
  storm: number;
  /** Metres to running water, and to the nearest pond or vernal pool. */
  waterDistance: number;
  pondDistance: number;
  /** 0 valley floor – 1 summit. */
  elevation: number;
  /** 0–1 snow on the ground. */
  snow: number;
  /** 0–1 watershed health. */
  health: number;
}

/** What the wind has to play on in each habitat, 0–1. */
interface Voicing {
  leaves: number;
  needles: number;
  open: number;
  creak: number;
  /** Daytime grasshoppers and bees; night crickets. */
  insects: number;
}

const HABITAT: Readonly<Record<HabitatId, Voicing>> = {
  stream: { leaves: 0.6, needles: 0.25, open: 0.1, creak: 0.3, insects: 0.4 },
  alder_bank: { leaves: 0.8, needles: 0.05, open: 0.15, creak: 0.1, insects: 0.6 },
  meadow: { leaves: 0.3, needles: 0, open: 0.45, creak: 0, insects: 1 },
  old_field: { leaves: 0.35, needles: 0.15, open: 0.4, creak: 0.05, insects: 1 },
  hardwood: { leaves: 1, needles: 0.05, open: 0, creak: 0.8, insects: 0.3 },
  rich_cove: { leaves: 0.8, needles: 0, open: 0, creak: 0.6, insects: 0.3 },
  hemlock_ravine: { leaves: 0.12, needles: 0.9, open: 0, creak: 1, insects: 0.15 },
  oak_ridge: { leaves: 0.95, needles: 0.2, open: 0.25, creak: 0.6, insects: 0.5 },
  spruce_fir: { leaves: 0.05, needles: 1, open: 0.1, creak: 1, insects: 0.1 },
  krummholz: { leaves: 0, needles: 0.6, open: 0.75, creak: 0.1, insects: 0.05 },
  alpine: { leaves: 0, needles: 0, open: 1, creak: 0, insects: 0.03 },
  bog: { leaves: 0.15, needles: 0.45, open: 0.35, creak: 0.15, insects: 0.7 },
  beaver_pond: { leaves: 0.4, needles: 0.2, open: 0.35, creak: 0.2, insects: 0.8 },
  vernal_pool: { leaves: 0.8, needles: 0.05, open: 0, creak: 0.5, insects: 0.5 },
};

/** Beech and oak keep some dead leaves all winter, so hardwoods are never quite silent. */
const LEAFINESS: Readonly<Record<Season, number>> = { spring: 0.55, summer: 1, autumn: 0.8, winter: 0.1 };
const WARMTH: Readonly<Record<Season, number>> = { spring: 0.3, summer: 0.9, autumn: 0.45, winter: 0 };
const DRONE: Readonly<Record<Season, number>> = { spring: 0.12, summer: 1, autumn: 0.45, winter: 0 };
const CRICKET: Readonly<Record<Season, number>> = { spring: 0, summer: 1, autumn: 0.65, winter: 0 };
const DAY_INSECTS: Readonly<Record<DayPart, number>> = { dawn: 0.15, day: 1, dusk: 0.35, night: 0 };
const NIGHT_INSECTS: Readonly<Record<DayPart, number>> = { dawn: 0.3, day: 0.05, dusk: 0.8, night: 1 };
const PEEPING: Readonly<Record<DayPart, number>> = { dawn: 0.35, day: 0.05, dusk: 0.8, night: 1 };

const VOICINGS = Object.keys(HABITAT.stream) as Array<keyof Voicing>;

/** Seconds between parameter updates; gains glide between them. */
const TICK = 0.12;

/** A looping sound with a filter and a level that glides instead of jumping. Silent until its loop is ready. */
class Bed {
  readonly filter: BiquadFilterNode;
  private readonly ctx: BaseAudioContext;
  private readonly gain: GainNode;
  private source: AudioBufferSourceNode | null = null;
  private level = 0;

  constructor(ctx: BaseAudioContext, output: AudioNode, type: BiquadFilterType, hz: number, q: number, pan = 0) {
    this.ctx = ctx;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = type;
    this.filter.frequency.value = hz;
    this.filter.Q.value = q;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.filter.connect(this.gain);
    if (pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      this.gain.connect(panner).connect(output);
    } else this.gain.connect(output);
  }

  load(buffer: AudioBuffer): void {
    this.source = this.ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.source.connect(this.filter);
    this.source.start(0, Math.random() * buffer.duration);
  }

  /** Plays the loop faster or slower. */
  hurry(rate: number, seconds: number): void {
    this.source?.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, seconds);
  }

  /** Glides to a level over about three times `seconds`. */
  to(level: number, seconds: number): void {
    const target = level < 0.0004 ? 0 : level;
    if (Math.abs(target - this.level) < 0.00005) return;
    this.level = target;
    this.gain.gain.setTargetAtTime(target, this.ctx.currentTime, seconds);
  }

  tune(hz: number, seconds: number): void {
    this.filter.frequency.setTargetAtTime(hz, this.ctx.currentTime, seconds);
  }
}

/**
 * The air of each habitat: what the wind plays on, insects, distant frogs, a pond's edge, trunks and drips.
 * Runs beside Soundscape, which owns running water, rain, thunder, fire and footsteps.
 */
export class Ambience {
  private readonly ctx: BaseAudioContext;
  private readonly out: GainNode;
  private readonly damp: BiquadFilterNode;
  private readonly leavesL: Bed;
  private readonly leavesR: Bed;
  private readonly needlesL: Bed;
  private readonly needlesR: Bed;
  private readonly open: Bed;
  private readonly moan: Bed;
  private readonly drone: Bed;
  private readonly crickets: Bed;
  private readonly peepers: Bed;
  private readonly pond: Bed;
  private readonly creaks: AudioBuffer[] = [];
  private readonly drips: AudioBuffer[] = [];
  private readonly cracks: AudioBuffer[] = [];
  private readonly making: Array<[Making, (buffer: AudioBuffer) => void]> = [];
  /** The habitat being heard: a blend that follows the walker from one place into the next. */
  private readonly around: Voicing = { leaves: 0, needles: 0, open: 0, creak: 0, insects: 0 };
  private arrived = false;
  private sinceTick = TICK;
  private gustL = 0.3;
  private gustR = 0.3;
  private gustTarget = 0.4;
  private gustTimer = 0;
  private wetness = 0;
  private creakTimer = 6;
  private dripTimer = 1;
  private crackTimer = 40;
  private readonly chirps: AudioBuffer[] = [];
  private chirpTimer = 0;
  private chorus = 0;

  constructor(ctx: BaseAudioContext, output: AudioNode) {
    this.ctx = ctx;
    this.out = limiter(ctx, output);
    this.damp = ctx.createBiquadFilter();
    this.damp.type = 'lowpass';
    this.damp.frequency.value = 16000;
    this.damp.Q.value = 0;
    this.damp.connect(this.out);

    this.leavesL = new Bed(ctx, this.damp, 'bandpass', 3000, 0.45, -0.6);
    this.leavesR = new Bed(ctx, this.damp, 'bandpass', 3400, 0.45, 0.6);
    this.needlesL = new Bed(ctx, this.damp, 'bandpass', 560, 0.55, -0.5);
    this.needlesR = new Bed(ctx, this.damp, 'bandpass', 640, 0.55, 0.5);
    this.open = new Bed(ctx, this.damp, 'lowpass', 260, 0.3);
    this.moan = new Bed(ctx, this.damp, 'bandpass', 480, 9);
    this.drone = new Bed(ctx, this.damp, 'highpass', 90, 0);
    this.crickets = new Bed(ctx, this.damp, 'highpass', 900, 0);
    this.peepers = new Bed(ctx, this.damp, 'lowpass', 9000, 0);
    this.pond = new Bed(ctx, this.damp, 'lowpass', 1500, 0);

    const make = (making: Making, ...beds: Bed[]) => this.making.push([making, (buffer) => beds.forEach((b) => b.load(buffer))]);
    make(noiseLoop(ctx, 9, true), this.leavesL, this.leavesR);
    make(noiseLoop(ctx, 8, false, 0.8), this.needlesL, this.needlesR);
    make(noiseLoop(ctx, 7, false), this.open, this.moan);
    make(loopBuffer(ctx, pondEdge(), 13, 6), this.pond);
    make(loopBuffer(ctx, peeperChorus(), 11, 5), this.peepers);
    make(loopBuffer(ctx, nightCrickets(), 12, 4), this.crickets);
    make(loopBuffer(ctx, summerField(), 14, 3), this.drone);
    for (let i = 0; i < 4; i++) this.making.push([single(ctx, drip(i), 30 + i), (buffer) => this.drips.push(buffer)]);
    for (let i = 0; i < 4; i++) this.making.push([single(ctx, creak(i), 20 + i), (buffer) => this.creaks.push(buffer)]);
    this.making.push([single(ctx, frostCrack(), 40), (buffer) => this.cracks.push(buffer)]);
    this.making.push([single(ctx, treeCrickets(), 41), (buffer) => this.chirps.push(buffer)]);
    this.prepare('startRendering' in ctx ? Infinity : SLICE);
  }

  /** Works through the waiting loops a few milliseconds at a time. */
  private prepare(budget: number): void {
    const until = performance.now() + budget;
    while (this.making.length) {
      const [making, done] = this.making[0];
      const step = making.next();
      if (step.done) {
        done(step.value);
        this.making.shift();
      }
      if (performance.now() > until) break;
    }
    if (this.making.length) setTimeout(() => this.prepare(budget), 12);
  }

  update(p: AmbienceState): void {
    const dt = Math.min(0.25, p.dt);
    this.gustTimer -= dt;
    if (this.gustTimer <= 0) {
      this.gustTimer = 1.5 + Math.random() * 5;
      this.gustTarget = Math.random();
    }
    if (p.gust !== undefined) this.gustTarget = Math.min(1, Math.max(0, (p.gust - 0.2) / 1.1));
    // The two ears hear the same gust arrive a moment apart, so it seems to cross the wood.
    this.gustL += (this.gustTarget - this.gustL) * Math.min(1, dt * 0.9);
    this.gustR += (this.gustL - this.gustR) * Math.min(1, dt * 1.6);
    const raining = p.storm > 0.05;
    this.wetness = Math.min(1, Math.max(0, this.wetness + (raining ? dt / 12 : -dt / 100)));
    const blend = this.arrived ? 1 - Math.exp(-dt / 1.8) : 1;
    this.arrived = true;
    const target = HABITAT[p.habitat];
    for (const key of VOICINGS) this.around[key] += (target[key] - this.around[key]) * blend;
    this.events(p, dt);

    this.sinceTick += dt;
    if (this.sinceTick < TICK) return;
    this.sinceTick = 0;
    this.mix(p);
  }

  private mix(p: AmbienceState): void {
    const v = this.around;
    const force = Math.pow(Math.max(0, p.wind) / 1.8, 1.35) * (0.75 + 0.6 * p.elevation);
    const gl = force * (0.22 + 0.78 * this.gustL);
    const gr = force * (0.22 + 0.78 * this.gustR);
    const cover = 0.25 + 0.75 * p.canopy;
    // Snow drinks up the high notes and most of the rest.
    const quiet = 1 - 0.6 * p.snow;
    // Beside a stream or falls, leave the room to Soundscape's water.
    const aside = 1 - 0.35 * Math.exp(-Math.max(0, p.waterDistance) / 10);
    const wind = quiet * aside;
    this.damp.frequency.setTargetAtTime(16000 - 11500 * p.snow, this.ctx.currentTime, 1.5);

    const leaf = 0.42 * v.leaves * cover * LEAFINESS[p.season] * wind;
    this.leavesL.to(leaf * gl, 0.5);
    this.leavesR.to(leaf * gr, 0.5);
    // Dead leaves rattle higher and drier than green ones.
    const bright = p.season === 'autumn' || p.season === 'winter' ? 1000 : 0;
    this.leavesL.tune(2500 + bright + 900 * this.gustL, 0.6);
    this.leavesR.tune(2800 + bright + 900 * this.gustR, 0.6);

    const needle = 0.4 * v.needles * cover * wind;
    // Even a windless winter wood breathes a little.
    const still = 0.012 * p.snow * (1 - 0.7 * p.elevation);
    this.needlesL.to(needle * (0.05 + gl) + still, 0.8);
    this.needlesR.to(needle * (0.05 + gr) + still, 0.8);
    this.needlesL.tune(380 + 420 * this.gustL * Math.min(1.5, force), 0.9);
    this.needlesR.tune(430 + 420 * this.gustR * Math.min(1.5, force), 0.9);

    const bare = v.open * wind;
    this.open.to(0.2 * bare * gl, 0.7);
    this.open.tune(170 + 260 * this.gustL * Math.min(1.6, force), 0.7);
    // Rock and wire start to moan only once it really blows.
    this.moan.to(0.3 * bare * p.elevation * Math.max(0, gl - 0.45), 0.9);
    this.moan.tune(330 + 330 * this.gustR, 1.1);

    const warm = Math.max(0, WARMTH[p.season] - 0.35 * p.elevation - (p.dayPart === 'night' ? 0.1 : 0));
    const life = (0.4 + 0.6 * p.health) * (1 - 0.85 * p.storm) * (1 - p.snow) * (1 - 0.8 * p.elevation) * (1 - 0.6 * this.wetness) * v.insects;
    this.drone.to(0.32 * life * DRONE[p.season] * DAY_INSECTS[p.dayPart], 2.5);
    this.crickets.to(0.42 * life * CRICKET[p.season] * NIGHT_INSECTS[p.dayPart], 2.5);
    // Field crickets, too, chirp slower and a little lower in the cold.
    this.crickets.hurry(Math.min(1.12, Math.max(0.7, 0.76 + 0.3 * (p.tempC === undefined ? warm : (p.tempC - 10) / 15))), 3);
    this.chorus = this.chirps.length ? 0.3 * life * CRICKET[p.season] * NIGHT_INSECTS[p.dayPart] * cover : 0;

    const pond = Math.max(0, p.pondDistance);
    const chorus = p.season === 'spring' ? PEEPING[p.dayPart] * (0.3 + 0.7 * p.health) * (1 - p.snow) : 0;
    this.peepers.to(0.34 * chorus * Math.exp(-pond / 65), 2);
    this.peepers.tune(2600 + 7000 * Math.exp(-pond / 50), 1);
    const water = p.season === 'winter' ? 0 : Math.exp(-pond / 9);
    this.pond.to(water * (0.16 + 0.2 * Math.min(1.5, gl)), 0.8);
  }

  private events(p: AmbienceState, dt: number): void {
    const v = this.around;
    // Snowy tree crickets sing all together, at a rate fixed by the warmth of the air: count them and you have it.
    const rate = cricketChirps(p.tempC ?? 20);
    this.chirpTimer -= dt;
    if (rate > 0 && this.chorus > 0.004 && this.chirpTimer <= 0) {
      this.chirpTimer = Math.max(-0.05, this.chirpTimer) + 60 / rate;
      this.strike(this.chirps, this.chorus, 0.86 + 0.007 * (p.tempC ?? 20));
    } else if (this.chirpTimer <= 0) this.chirpTimer = 0;
    const strain = Math.max(0, p.wind * (0.6 + 0.8 * this.gustL) - 1.1) * v.creak * p.canopy;
    this.creakTimer -= dt * strain;
    if (this.creakTimer <= 0) {
      this.creakTimer = 3 + Math.random() * 9;
      this.strike(this.creaks, 0.1 + 0.14 * Math.random(), 0.75 + Math.random() * 0.5);
    }
    // Leaves go on dripping for a minute or two after the rain has stopped.
    this.dripTimer -= dt * this.wetness * p.canopy * (1 - 0.8 * p.storm) * 7;
    if (this.dripTimer <= 0) {
      this.dripTimer = 0.2 + Math.random() * 1.6;
      this.strike(this.drips, 0.04 + 0.16 * Math.random() ** 2, 0.7 + Math.random() * 0.7);
    }
    // On the coldest nights a trunk splits now and then.
    if (p.season === 'winter' && p.dayPart === 'night') {
      this.crackTimer -= dt * v.creak * p.canopy;
      if (this.crackTimer <= 0) {
        this.crackTimer = 50 + Math.random() * 90;
        this.strike(this.cracks, 0.12 + 0.1 * Math.random(), 0.8 + Math.random() * 0.4);
      }
    }
  }

  private strike(from: readonly AudioBuffer[], level: number, rate: number): void {
    if (!from.length) return;
    const source = this.ctx.createBufferSource();
    source.buffer = from[Math.floor(Math.random() * from.length)];
    source.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    source.connect(gain).connect(pan).connect(this.damp);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      pan.disconnect();
    };
    source.start();
  }
}

/** Seamless stereo noise: smooth air, or a grainy rustle whose loudness flickers like many small leaves. */
function* noiseLoop(ctx: BaseAudioContext, seconds: number, grainy: boolean, softness = 0): Making {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const blend = Math.floor(rate * 0.5);
  const buffer = ctx.createBuffer(2, length, rate);
  const flicker = 1 - Math.exp((-2 * Math.PI * 11) / rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let slow = 0;
    let slower = 0;
    let soft = 0;
    for (let i = 0; i < length + blend; i++) {
      if (i % 48000 === 0) yield;
      const w = Math.random() * 2 - 1;
      let s: number;
      if (grainy) {
        slow += (Math.random() * 2 - 1 - slow) * flicker;
        slower += (slow - slower) * flicker;
        const grain = Math.min(2.5, Math.abs(slower) * 70);
        s = w * (0.25 + 0.75 * grain) * 0.5;
      } else {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        s = (b0 + b1 + b2 + w * 0.1848) * 0.2;
      }
      soft = soft * softness + s * (1 - softness);
      s = soft;
      if (i < length) data[i] = s;
      else {
        // Fade the overrun into the beginning so the loop has no seam.
        const u = (i - length) / blend;
        data[i - length] = data[i - length] * Math.sqrt(u) + s * Math.sqrt(1 - u);
      }
    }
  }
  return buffer;
}

function* single(ctx: BaseAudioContext, notes: readonly Note[], seed: number): Making {
  yield;
  return noteBuffer(ctx, notes, seed);
}

function peeperChorus(): Note[] {
  const s = new Take(seededRng(11));
  for (let frog = 0; frog < 34; frog++) {
    // A few near voices and many far ones, each on its own pitch and beat: sleigh bells.
    const a = frog < 4 ? s.n(0.16, 0.24) : s.n(0.03, 0.09);
    const f = s.n(2650, 3180);
    const pan = s.n(-0.9, 0.9);
    const calls = s.i(8, 12);
    s.at = s.n(0, 11);
    for (let i = 0; i < calls; i++) {
      s.add({ d: s.n(0.11, 0.15), f: [f * 0.94, f, f * 1.05], a, amp: [0.6, 1, 0.8], attack: 0.02, release: 0.04, pan }, s.n(-0.02, 0.02));
      s.rest(11 / calls);
    }
  }
  return s.notes.map((n) => ({ ...n, t: Math.max(0, n.t) }));
}

function nightCrickets(): Note[] {
  const s = new Take(seededRng(12));
  // Fall field crickets: chirps of three or four pulses.
  for (let k = 0; k < 5; k++) {
    const f = s.n(4350, 4900);
    const a = k ? s.n(0.05, 0.12) : 0.2;
    const pan = s.n(-0.9, 0.9);
    const chirps = s.i(17, 24);
    for (let i = 0; i < chirps; i++) {
      s.at = ((i + s.n(0, 0.15)) * 12) / chirps + k * 0.13;
      for (let pulse = 0; pulse < 3; pulse++) s.put({ d: 0.021, f: [f * 1.01, f * 0.985], a: a * (0.7 + 0.15 * pulse), attack: 0.005, release: 0.01, pan }, 0.014);
    }
  }
  // Ground crickets: a thin continuous trill, laid end over end.
  for (const [f, pan, a, rate] of [[6100, -0.7, 0.022, 24], [6450, 0.7, 0.018, 27]]) {
    for (s.at = 0; s.at < 12; s.rest(1)) s.add({ d: 1.25, f, a, am: [rate, 0.8], attack: 0.25, release: 0.25, pan });
  }
  // A bush katydid now and then: a few dry ticks.
  for (let k = 0; k < 3; k++) {
    s.at = s.n(0, 10);
    const pan = s.n(-0.8, 0.8);
    for (let i = s.i(3, 6); i > 0; i--) s.put({ d: 0.02, f: 7200, a: 0.12, noise: 0.9, q: 3, attack: 0.002, decay: 0.006, pan }, 0.16);
  }
  return s.notes;
}

function summerField(): Note[] {
  const s = new Take(seededRng(13));
  // Meadow katydids and grasshoppers: soft whirring washes, tick-tick-buzzzz.
  for (let k = 0; k < 11; k++) {
    s.at = s.n(0, 13);
    const pan = s.n(-0.9, 0.9);
    const f = s.n(6200, 8200);
    const a = s.n(0.1, 0.26);
    for (let i = s.i(2, 4); i > 0; i--) s.put({ d: 0.02, f, a: a * 0.8, noise: 1, q: 2, attack: 0.002, decay: 0.006, pan }, s.n(0.09, 0.14));
    s.put({ d: s.n(1.2, 3), f, a, amp: [0.3, 1, 1, 0.9, 0.2], noise: 1, q: 2.2, am: [s.n(34, 56), 0.65], attack: 0.5, release: 0.9, pan });
  }
  // One dog-day cicada far off, swelling and dying.
  s.at = 3;
  s.add({ d: 9, f: [5900, 6100, 6150, 6000], a: 0.05, amp: [0.1, 0.7, 1, 0.9, 0], noise: 0.55, q: 9, am: [94, 0.6], attack: 1.5, release: 1.5, pan: 0.35 });
  // Bees going by.
  for (let k = 0; k < 4; k++) {
    s.at = (k * 14) / 4 + s.n(0, 2);
    const f = s.n(165, 225);
    s.add({ d: s.n(1.4, 2.8), f: [f * 1.04, f * 1.05, f * 0.97, f * 0.95], a: s.n(0.05, 0.13), amp: [0, 0.4, 1, 0.4, 0], h: [1, 0.7, 0.5, 0.35, 0.2, 0.12], fm: [5, 0.012], rough: 0.08, attack: 0.3, release: 0.4, pan: s.n(-0.8, 0.8) });
  }
  return s.notes;
}

function pondEdge(): Note[] {
  const s = new Take(seededRng(14));
  let side = -0.4;
  for (let k = 0; k < 10; k++) {
    s.at = k * 1.3 + s.n(0, 0.9);
    side = -side * s.n(0.6, 1.3);
    const f = s.n(260, 400);
    s.add({ d: s.n(0.8, 1.5), f: [f, f * 1.7, f * 1.1, f * 0.8], a: s.n(0.25, 0.6), amp: [0, 0.6, 1, 0.45, 0.15, 0], noise: 1, q: 1.7, attack: 0.2, release: 0.4, pan: side });
    for (let i = s.i(0, 3); i > 0; i--) {
      const b = s.n(380, 800);
      s.add({ d: 0.06, f: [b, b * 1.5], a: s.n(0.08, 0.26), attack: 0.005, decay: 0.022, pan: side }, s.n(0.15, 0.7));
    }
  }
  return s.notes;
}

/** Two trunks leaning together: wood sticking and slipping. */
function creak(kind: number): Note[] {
  const s = new Take(seededRng(15, kind));
  const f = [62, 88, 120, 74][kind];
  for (let i = kind % 2 ? 2 : 1; i > 0; i--) {
    const formants: Note['formants'] = [[340 + 90 * kind, 90, 1], [780 + 120 * kind, 140, 0.55], [1500, 260, 0.2]];
    s.put({ d: s.n(0.7, 1.5), f: [f * 0.8, f, f * 1.5, f * 1.3, f * 0.9], a: 0.8, amp: [0.15, 0.7, 1, 0.8, 0.2], attack: 0.1, release: 0.25, rough: 0.55, formants }, 0.15);
  }
  return s.notes;
}

function drip(kind: number): Note[] {
  const f = [820, 1050, 1320, 700][kind];
  return [
    { t: 0, d: 0.012, f: 2600, a: 0.5, noise: 1, q: 1, attack: 0.001, decay: 0.003 },
    { t: 0.006, d: 0.08, f: [f, f * 1.35, f * 1.6], a: 0.8, attack: 0.002, decay: 0.016 },
  ];
}

/** One chirp of all the snowy tree crickets within earshot, soft and low, near enough together to sound as one. */
function treeCrickets(): Note[] {
  return [[2700, -0.5, 0.5, 0], [2760, 0.6, 0.4, 0.012], [2650, 0.1, 0.3, 0.026]].map(([f, pan, a, t]) => ({ t, d: 0.2, f, a, amp: [0.4, 1, 1, 0.3], am: [38, 0.9] as [number, number], attack: 0.03, release: 0.05, pan }));
}

function frostCrack(): Note[] {
  return [
    { t: 0, d: 0.03, f: 1900, a: 0.8, noise: 1, q: 0.8, attack: 0.001, decay: 0.005 },
    { t: 0, d: 0.12, f: 520, a: 0.6, attack: 0.001, decay: 0.022 },
    { t: 0, d: 0.16, f: 230, a: 0.6, attack: 0.001, decay: 0.035 },
  ];
}
