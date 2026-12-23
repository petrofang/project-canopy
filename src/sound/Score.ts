import { Rng } from '../sim/Rng';

/**
 * One sound in a score. Everything is optional except when it happens, how long it lasts and its pitch,
 * so a whistle is one line and a croak is three.
 */
export interface Note {
  /** Start and duration (s). */
  t: number;
  d: number;
  /** Pitch (Hz): steady, or points evenly spaced through the note joined by glides. Also steers `noise`. */
  f: number | readonly number[];
  /** Loudness 0–1 and its shape through the note (evenly spaced points). */
  a?: number;
  amp?: readonly number[];
  /** Fades (s), and an exponential ring-down for struck sounds. */
  attack?: number;
  release?: number;
  decay?: number;
  /** Strength of harmonics 1, 2, 3… Defaults to a pure tone. */
  h?: readonly number[];
  /** Vocal-tract resonances [Hz, bandwidth, gain]: turns `f` into a voice instead of a whistle. */
  formants?: ReadonlyArray<readonly [number, number, number]>;
  /** Vibrato and buzz: [rate Hz, depth as a fraction of pitch]. */
  fm?: readonly [number, number];
  /** Tremolo and pulsing: [rate Hz, depth 0–1]. */
  am?: readonly [number, number];
  /** Irregularity of a hoarse voice, 0–1. */
  rough?: number;
  /** Share of breath noise 0–1, in a band around `f` of sharpness `q`. */
  noise?: number;
  q?: number;
  /** Stereo offset −1…1. Thrushes sing two of these at once, one from each side of the syrinx. */
  pan?: number;
}

export interface Rendered {
  /** Time of the first sample within the score (s). */
  start: number;
  left: Float32Array<ArrayBuffer>;
  /** Absent when nothing in the score is panned. */
  right: Float32Array<ArrayBuffer> | null;
}

const TABLE = 8192;
const SINE = new Float32Array(TABLE);
for (let i = 0; i < TABLE; i++) SINE[i] = Math.sin((i / TABLE) * Math.PI * 2);
const BLOCK = 32;
const FORMANT_HARMONICS = 40;

/** Straight lines between evenly spaced points. */
function along(points: readonly number[], u: number): number {
  const x = Math.min(0.99999, Math.max(0, u)) * (points.length - 1);
  const i = Math.floor(x);
  return points[i] + ((points[i + 1] ?? points[i]) - points[i]) * (x - i);
}

/** A smooth curve through evenly spaced pitches, bending the way a voice does instead of turning corners. */
function contour(points: readonly number[], u: number): number {
  if (points.length < 2) return points[0];
  const x = Math.min(0.99999, Math.max(0, u)) * (points.length - 1);
  const i = Math.floor(x);
  const s = x - i;
  const p1 = Math.log(points[i]);
  const p2 = Math.log(points[i + 1]);
  const p0 = i > 0 ? Math.log(points[i - 1]) : p1 * 2 - p2;
  const p3 = i + 2 < points.length ? Math.log(points[i + 2]) : p2 * 2 - p1;
  const m1 = (p2 - p0) / 2;
  const m2 = (p3 - p1) / 2;
  return Math.exp(p1 + s * (m1 + s * (3 * (p2 - p1) - 2 * m1 - m2 + s * (2 * (p1 - p2) + m1 + m2))));
}

export function scoreDuration(notes: readonly Note[]): number {
  let end = 0;
  for (const n of notes) end = Math.max(end, n.t + n.d);
  return end;
}

/** Splits a score into runs of about `span` seconds, so a long song never has to be rendered in one frame. */
export function splitScore(notes: readonly Note[], span: number): Note[][] {
  const groups: Note[][] = [];
  let until = -1;
  for (const n of [...notes].sort((a, b) => a.t - b.t)) {
    if (n.t >= until) {
      groups.push([]);
      until = n.t + span;
    }
    groups[groups.length - 1].push(n);
  }
  return groups;
}

/** Turns notes into samples. Pure arithmetic: no WebAudio, so it runs in tests and is repeatable. */
export function renderNotes(notes: readonly Note[], rate: number, seed: number): Rendered {
  const job = renderSteps(notes, rate, seed);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

/** The same, pausing after every note so a long score can be spread over many frames. */
export function* renderSteps(notes: readonly Note[], rate: number, seed: number): Generator<void, Rendered> {
  let start = Infinity;
  let end = 0;
  let stereo = false;
  for (const n of notes) {
    start = Math.min(start, n.t);
    end = Math.max(end, n.t + n.d);
    stereo ||= !!n.pan;
  }
  if (!notes.length) start = 0;
  const length = Math.max(1, Math.ceil((end - start) * rate) + 2);
  const left = new Float32Array(length);
  const right = stereo ? new Float32Array(length) : null;
  const rng = new Rng(seed ^ 0x5bd1e995);
  for (const n of notes) {
    addNote(n, Math.round((n.t - start) * rate), rate, rng, left, right);
    yield;
  }
  return { start, left, right };
}

function addNote(n: Note, offset: number, rate: number, rng: Rng, left: Float32Array, right: Float32Array | null): void {
  const count = Math.min(Math.floor(n.d * rate), left.length - offset);
  if (count < 2) return;
  const level = n.a ?? 1;
  const attack = Math.min(n.attack ?? 0.008, n.d / 3);
  const release = Math.min(n.release ?? 0.02, n.d / 2);
  const noiseMix = n.noise ?? 0;
  const q = n.q ?? 3;
  const pan = n.pan ?? 0;
  const gainL = pan > 0 ? 1 - pan : 1;
  const gainR = pan < 0 ? 1 + pan : 1;
  const formants = n.formants;
  const harmonics = n.h ?? (formants ? null : [1]);
  const lowest = typeof n.f === 'number' ? n.f : Math.min(...n.f);
  const partials = noiseMix >= 1 ? 0 : harmonics ? harmonics.length : Math.min(FORMANT_HARMONICS, Math.floor(6000 / lowest));
  const strengths = new Float32Array(partials);
  const offsets = new Float32Array(partials);
  /** The harmonics loud enough to matter just now. */
  const audible = new Int32Array(partials);
  /** Band, low and random state of the noise filter. */
  const filter = new Float64Array([0, 0, (rng.next() * 0xffffffff) | 1]);
  // Spreading the harmonic phases keeps a rich voice from becoming a train of spikes.
  if (formants) for (let k = 0; k < partials; k++) offsets[k] = ((k * k * 0.31) % 1) * TABLE;

  let power = 0;
  let sum = 0;
  let voices = 0;
  let phase = 0;
  let glide = typeof n.f === 'number' ? n.f : n.f[0];
  let step = -1;
  let lastAmp = 0;
  let wobble = 0;
  let drift = 0;
  for (let i = 0; i < count; i += BLOCK) {
    const size = Math.min(BLOCK, count - i);
    const time = (i + size) / rate;
    const u = time / n.d;
    const target = typeof n.f === 'number' ? n.f : contour(n.f, u);
    // Rounds the corners between pitch points over about a millisecond.
    glide += (target - glide) * 0.5;
    // No throat holds a pitch perfectly.
    drift += (rng.next() * 2 - 1 - drift) * 0.06;
    let pitch = glide * (1 + 0.009 * drift);
    if (n.fm) pitch *= 1 + n.fm[1] * Math.sin(2 * Math.PI * n.fm[0] * time);
    let amp = level * (n.amp ? along(n.amp, u) : 1);
    if (time < attack) amp *= 0.5 - 0.5 * Math.cos((Math.PI * time) / attack);
    const remaining = n.d - time;
    if (remaining < release) amp *= 0.5 - 0.5 * Math.cos((Math.PI * Math.max(0, remaining)) / release);
    if (n.decay) amp *= Math.exp(-time / n.decay);
    if (n.am) amp *= 1 - n.am[1] * (0.5 + 0.5 * Math.cos(2 * Math.PI * n.am[0] * time));
    if (n.rough) {
      wobble += (rng.next() * 2 - 1 - wobble) * 0.4;
      pitch *= 1 + n.rough * 0.09 * wobble;
      amp *= 1 - n.rough * 0.7 * Math.abs(wobble);
    }

    // The balance of harmonics changes slowly, so it is worked out only every few blocks.
    if (i % (BLOCK * 4) === 0) {
      let loudest = 0;
      power = 0;
      sum = 0;
      for (let k = 0; k < partials; k++) {
        const hz = pitch * (k + 1);
        let s = harmonics ? harmonics[k] : 1 / Math.sqrt(k + 1);
        if (formants) {
          let r = 0.004;
          for (const [centre, width, gain] of formants) {
            const off = (hz - centre) / width;
            const fall = 1 + off * off * 2;
            r += gain / (fall * Math.sqrt(fall));
          }
          s *= r;
        }
        s *= Math.min(1, Math.max(0, (rate * 0.46 - hz) / 1500));
        strengths[k] = s;
        if (s > loudest) loudest = s;
        power += s * s;
        sum += s;
      }
      voices = 0;
      for (let k = 0; k < partials; k++) if (strengths[k] > loudest * 0.003) audible[voices++] = k;
    }
    const tone = (1 - noiseMix) / (formants ? Math.sqrt(power) * 1.7 + 1e-6 : Math.max(sum, 1e-6));

    const nextStep = (pitch * TABLE) / rate;
    if (step < 0) step = nextStep;
    const dStep = (nextStep - step) / size;
    const dAmp = (amp - lastAmp) / size;
    const g = Math.tan(Math.PI * Math.min(0.45, pitch / rate));
    const damping = g + 1 / q;
    const scale = 1 / (1 + g * damping);
    const hiss = (noiseMix * Math.min(14, 0.34 * Math.sqrt((q * rate) / pitch))) / q;
    BLOCK_SUM.fill(0);
    for (let s = 0; s < size; s++) {
      step += dStep;
      phase += step;
      if (phase >= TABLE) phase -= TABLE;
      BLOCK_PHASE[s] = phase;
    }
    for (let j = 0; j < voices; j++) addPartial(audible[j] + 1, offsets[audible[j]], strengths[audible[j]] * tone, size);
    if (noiseMix > 0) addHiss(filter, g, damping, scale, hiss, size);
    addBlock(left, offset + i, size, lastAmp * gainL, dAmp * gainL);
    if (right) addBlock(right, offset + i, size, lastAmp * gainR, dAmp * gainR);
    lastAmp = amp;
  }
}

/** Scratch for one block: where the fundamental is in its cycle, and the sound so far. */
const BLOCK_PHASE = new Float64Array(BLOCK);
const BLOCK_SUM = new Float64Array(BLOCK);

// The innermost loops live in small functions of their own, which the browser compiles far better than one large one.
function addPartial(multiple: number, shift: number, strength: number, size: number): void {
  for (let s = 0; s < size; s++) BLOCK_SUM[s] += strength * SINE[(BLOCK_PHASE[s] * multiple + shift) & (TABLE - 1)];
}

/** White noise through a state-variable band-pass, which stays stable while its centre sweeps. */
function addHiss(filter: Float64Array, g: number, damping: number, scale: number, gain: number, size: number): void {
  let band = filter[0];
  let low = filter[1];
  let random = filter[2] | 0;
  for (let s = 0; s < size; s++) {
    random ^= random << 13;
    random ^= random >>> 17;
    random ^= random << 5;
    const high = (random * 4.6566e-10 - low - damping * band) * scale;
    const mid = g * high + band;
    band = g * high + mid;
    const bottom = g * mid + low;
    low = g * mid + bottom;
    BLOCK_SUM[s] += mid * gain;
  }
  filter[0] = band;
  filter[1] = low;
  filter[2] = random;
}

function addBlock(out: Float32Array, at: number, size: number, from: number, slope: number): void {
  for (let s = 0; s < size; s++) out[at + s] += BLOCK_SUM[s] * (from + slope * (s + 1));
}

export function seededRng(seed: number, salt = 0): Rng {
  const rng = new Rng(Math.imul(seed ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b) ^ (seed >>> 13) ^ salt);
  rng.next();
  return rng;
}

/** One performance being composed: a cursor in time plus the singer's own randomness. */
export class Take {
  readonly notes: Note[] = [];
  /** Cursor (s). */
  at = 0;
  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  /** Uniform number in a range. */
  n(low: number, high: number): number {
    return low + (high - low) * this.rng.next();
  }

  /** Whole number in a range, ends included. */
  i(low: number, high: number): number {
    return Math.floor(this.n(low, high + 1));
  }

  chance(p: number): boolean {
    return this.rng.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.rng.next() * items.length)];
  }

  /** Adds a note at the cursor (or `later` seconds after it) without moving on. */
  add(note: Omit<Note, 't'>, later = 0): void {
    this.notes.push({ ...note, t: this.at + later });
  }

  /** Adds a note and moves past it and the gap that follows. */
  put(note: Omit<Note, 't'>, gap = 0): void {
    this.add(note);
    this.at += note.d + gap;
  }

  rest(seconds: number): void {
    this.at += seconds;
  }
}
