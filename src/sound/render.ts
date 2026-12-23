/**
 * Listening with the eyes: renders calls, cues and ambience offline and draws them as labelled spectrograms.
 * Used only by tests/sound-sheet.html; the game does not import it.
 */
import faunaData from '../data/fauna.json';
import type { FaunaRecord, HabitatId } from '../nature/types';
import { Ambience, type AmbienceState } from './Ambience';
import { CallSynth } from './CallSynth';
import { CUES, Cues, type CueName } from './Cues';
import { compose, VOICES } from './voices';
import { scoreDuration } from './Score';

const RATE = 44100;
const FAUNA = faunaData.fauna as unknown as FaunaRecord[];

export interface Clip {
  title: string;
  note: string;
  buffer: AudioBuffer;
  /** Top of the frequency axis (Hz). */
  top: number;
}

export interface Levels {
  title: string;
  seconds: number;
  peak: number;
  /** Loudness of the loudest 200 ms (dB re full scale). */
  loudDb: number;
}

const callers = FAUNA.filter((f) => f.call);
const caller = (id: string): FaunaRecord => callers.find((f) => f.id === id)!;

export async function renderCall(id: string, seed: number, x = 0, z = -5, habitat?: HabitatId): Promise<AudioBuffer> {
  const seconds = 0.6 + scoreDuration(compose(id, seed, 0));
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const synth = new CallSynth(ctx, ctx.destination);
  synth.setListener(0, 1.65, 0, 0, -1);
  if (habitat) synth.setHabitat(habitat);
  synth.play(caller(id), { x, y: 1.65, z, volume: 1, seed });
  return ctx.startRendering();
}

export async function renderCue(name: CueName): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 3.2 * RATE, RATE);
  new Cues(ctx, ctx.destination).play(name);
  return ctx.startRendering();
}

/** Runs the ambience for a while, stepping its clock at 20 Hz. `change` may alter the state as time passes. */
export async function renderAmbience(seconds: number, state: Omit<AmbienceState, 'dt'>, change?: (time: number, s: AmbienceState) => void): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, seconds * RATE, RATE);
  const ambience = new Ambience(ctx, ctx.destination);
  const s: AmbienceState = { ...state, dt: 0.05 };
  // Let slow fades settle before the part that is kept.
  for (let i = 1; i < seconds * 20; i++) {
    const time = i / 20;
    void ctx.suspend(time).then(() => {
      change?.(time, s);
      ambience.update(s);
      void ctx.resume();
    });
  }
  ambience.update(s);
  return ctx.startRendering();
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** Two performances of each species, chosen to show both kinds where it has two. */
export async function callClips(ids: readonly string[]): Promise<Clip[]> {
  const clips: Clip[] = [];
  for (const id of ids) {
    const shapes = SEEDS.map((seed) => {
      const notes = compose(id, seed, 0);
      const mean = notes.reduce((sum, n) => sum + (typeof n.f === 'number' ? n.f : n.f[0]), 0) / notes.length;
      return { seed, key: Math.log(mean) + Math.log(notes.length) * 0.35 };
    }).sort((a, b) => a.key - b.key);
    for (const pick of [shapes[0], shapes[shapes.length - 1]]) {
      const top = caller(id).call!.highHz;
      clips.push({
        title: `${id} #${pick.seed}`,
        note: VOICES[id].look,
        // In the open, so the reverberation of a wood does not blur the notes being checked.
        buffer: await renderCall(id, pick.seed, 0, -5, 'alpine'),
        top: top < 300 ? 400 : top < 1000 ? 1500 : top < 3000 ? 4000 : 10000,
      });
    }
  }
  return clips;
}

export async function cueClips(): Promise<Clip[]> {
  const clips: Clip[] = [];
  for (const name of Object.keys(CUES) as CueName[]) clips.push({ title: name, note: 'interface cue', buffer: await renderCue(name), top: 6000 });
  return clips;
}

/** One hermit thrush heard from different places. */
export async function distanceClips(): Promise<Clip[]> {
  const at = async (title: string, id: string, x: number, z: number): Promise<Clip> => ({ title, note: 'top half left ear, bottom half right ear', buffer: await renderCall(id, 3, x, z), top: 9000 });
  return [
    await at('hermit thrush, 5 m ahead', 'hermit_thrush', 0, -5),
    await at('hermit thrush, 40 m to the left', 'hermit_thrush', -40, 0),
    await at('hermit thrush, 100 m to the right', 'hermit_thrush', 100, 0),
    await at('bobolink (meadow), 40 m', 'bobolink', 0, -40),
  ];
}

export async function ambienceClips(): Promise<Clip[]> {
  const base: Omit<AmbienceState, 'dt'> = {
    habitat: 'hardwood', canopy: 0.9, season: 'summer', dayPart: 'day', wind: 1, storm: 0,
    waterDistance: 200, pondDistance: 400, elevation: 0.3, snow: 0, health: 0.8,
  };
  const scene = async (title: string, change: Partial<AmbienceState>, top = 9000, over?: (time: number, s: AmbienceState) => void): Promise<Clip> => ({
    title, note: JSON.stringify(change), top, buffer: await renderAmbience(20, { ...base, ...change }, over),
  });
  return [
    await scene('hardwood, summer breeze', {}),
    await scene('spruce-fir, breeze', { habitat: 'spruce_fir', elevation: 0.6 }),
    await scene('spruce-fir, storm wind (creaks)', { habitat: 'spruce_fir', elevation: 0.6, wind: 2.6 }),
    await scene('alpine summit, blowing', { habitat: 'alpine', canopy: 0, elevation: 1, wind: 2.2 }, 3000),
    await scene('snowy hardwood, winter night', { season: 'winter', dayPart: 'night', snow: 1 }),
    await scene('meadow, summer day', { habitat: 'meadow', canopy: 0.05, elevation: 0.1 }, 11000),
    await scene('meadow, summer night', { habitat: 'meadow', canopy: 0.05, elevation: 0.1, dayPart: 'night' }, 9000),
    await scene('meadow, autumn night', { habitat: 'meadow', canopy: 0.05, elevation: 0.1, dayPart: 'night', season: 'autumn' }, 9000),
    await scene('beaver pond, spring night', { habitat: 'beaver_pond', canopy: 0.1, elevation: 0.2, dayPart: 'night', season: 'spring', pondDistance: 3 }, 6000),
    await scene('pond edge, summer day', { habitat: 'beaver_pond', canopy: 0.1, wind: 0.8, pondDistance: 1 }, 3000),
    await scene('rich cove, rain ends at 8 s', { habitat: 'rich_cove', wind: 0.6, storm: 1 }, 6000, (t, s) => { s.storm = t < 8 ? 1 : 0; }),
    await scene('walk: hardwood to spruce at 10 s', { wind: 1.4 }, 9000, (t, s) => { s.habitat = t < 10 ? 'hardwood' : 'spruce_fir'; }),
  ];
}

export function levels(clip: Clip): Levels {
  const data = [clip.buffer.getChannelData(0), clip.buffer.getChannelData(1)];
  let peak = 0;
  let loudest = 0;
  const window = Math.floor(RATE * 0.2);
  for (let i = 0; i < clip.buffer.length; i += window) {
    let sum = 0;
    const end = Math.min(clip.buffer.length, i + window);
    for (const d of data) {
      for (let k = i; k < end; k++) {
        peak = Math.max(peak, Math.abs(d[k]));
        sum += d[k] * d[k];
      }
    }
    loudest = Math.max(loudest, sum / (window * 2));
  }
  const round = (x: number) => Math.round(x * 100) / 100;
  return { title: clip.title, seconds: round(clip.buffer.duration), peak: round(peak), loudDb: round(10 * Math.log10(loudest + 1e-12)) };
}

const FFT = 1024;
const WINDOW = Float32Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT));

/** In-place radix-2 transform. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const c = Math.cos(angle * k);
      const s = Math.sin(angle * k);
      for (let i = k; i < n; i += size) {
        const j = i + size / 2;
        const x = re[j] * c - im[j] * s;
        const y = re[j] * s + im[j] * c;
        re[j] = re[i] - x;
        im[j] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
}

/** Resamples by averaging, so low voices get a frequency axis of their own. */
function decimate(data: Float32Array, by: number): Float32Array {
  if (by === 1) return data;
  const out = new Float32Array(Math.floor(data.length / by));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let k = 0; k < by; k++) sum += data[i * by + k];
    out[i] = sum / by;
  }
  return out;
}

function drawEar(g: CanvasRenderingContext2D, source: Float32Array, top: number, x: number, y: number, w: number, h: number): void {
  const by = Math.max(1, Math.floor(RATE / 2 / (top * 2.2)));
  const data = decimate(source, by);
  const rate = RATE / by;
  const image = g.createImageData(w, h);
  const re = new Float32Array(FFT);
  const im = new Float32Array(FFT);
  // Short windows for fast song, long ones for low voices.
  const span = 2 ** Math.round(Math.log2(rate * (top > 5000 ? 0.0085 : top > 2000 ? 0.022 : top > 600 ? 0.05 : 0.09)));
  for (let px = 0; px < w; px++) {
    const centre = Math.floor((px / w) * data.length);
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < span; i++) re[i] = (data[centre - span / 2 + i] ?? 0) * WINDOW[Math.floor((i * FFT) / span)];
    fft(re, im);
    for (let py = 0; py < h; py++) {
      const bin = ((1 - py / h) * top * FFT) / rate;
      const b = Math.min(FFT / 2 - 1, Math.floor(bin));
      const magnitude = Math.hypot(re[b], im[b]) * (1 - (bin - b)) + Math.hypot(re[b + 1], im[b + 1]) * (bin - b);
      const db = 20 * Math.log10(magnitude / (span / 4) + 1e-7);
      const ink = Math.min(1, Math.max(0, (db + 72) / 58));
      const o = (py * w + px) * 4;
      const shade = 255 * (1 - ink);
      image.data[o] = shade;
      image.data[o + 1] = shade;
      image.data[o + 2] = 30 * ink + shade;
      image.data[o + 3] = 255;
    }
  }
  g.putImageData(image, x, y);
}

export function drawSheet(clips: readonly Clip[], columns: number, panelW: number, panelH: number, bothEars = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const cellW = panelW + 52;
  const cellH = panelH + 50;
  canvas.width = columns * cellW + 10;
  canvas.height = Math.ceil(clips.length / columns) * cellH + 6;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  clips.forEach((clip, i) => {
    const x = (i % columns) * cellW + 40;
    const y = Math.floor(i / columns) * cellH + 32;
    if (bothEars) {
      drawEar(g, clip.buffer.getChannelData(0), clip.top, x, y, panelW, panelH / 2 - 1);
      drawEar(g, clip.buffer.getChannelData(1), clip.top, x, y + panelH / 2 + 1, panelW, panelH / 2 - 1);
    } else {
      const mono = new Float32Array(clip.buffer.length);
      for (const ch of [0, 1]) clip.buffer.getChannelData(ch).forEach((v, k) => { mono[k] += v * 0.7; });
      drawEar(g, mono, clip.top, x, y, panelW, panelH);
    }
    g.strokeStyle = '#888';
    g.strokeRect(x - 0.5, y - 0.5, panelW + 1, panelH + 1);
    const l = levels(clip);
    g.fillStyle = '#000';
    g.font = 'bold 13px sans-serif';
    g.fillText(`${clip.title}   ${l.seconds}s  pk ${l.peak}  ${l.loudDb} dB`, x, y - 17);
    g.font = '10.5px sans-serif';
    g.fillText(clip.note, x, y - 5, panelW);
    g.font = '10px sans-serif';
    const ears = bothEars ? 2 : 1;
    const stepHz = clip.top > 6000 ? 2000 : clip.top > 2000 ? 1000 : clip.top > 600 ? 500 : 100;
    for (let ear = 0; ear < ears; ear++) {
      for (let hz = 0; hz <= clip.top; hz += stepHz) {
        const py = y + (panelH / ears) * (ear + 1 - hz / clip.top);
        g.fillText(stepHz >= 1000 ? `${hz / 1000}k` : String(hz), x - 30, py + 3);
        g.fillRect(x - 4, py, 4, 1);
      }
    }
    const every = clip.buffer.duration > 5 ? 1 : 0.5;
    for (let t = 0; t <= clip.buffer.duration; t += every) {
      const px = x + (t / clip.buffer.duration) * panelW;
      g.fillRect(px, y + panelH, 1, 4);
      g.fillText(String(t), px - 4, y + panelH + 14);
    }
  });
  return canvas;
}

/** Plays through a live context to check that calls are limited, rendered quickly and released. */
export async function engineCheck(): Promise<Record<string, number | string>> {
  const ctx = new AudioContext();
  await ctx.resume();
  const mute = ctx.createGain();
  mute.gain.value = 0;
  mute.connect(ctx.destination);
  const time = (work: () => void) => {
    const start = performance.now();
    work();
    return Math.round((performance.now() - start) * 100) / 100;
  };
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  let ambience!: Ambience;
  let synth!: CallSynth;
  const ambienceMs = time(() => { ambience = new Ambience(ctx, mute); });
  // The longest gap between timer ticks while the loops are being prepared shows any stutter.
  let stutterMs = 0;
  for (let i = 0, last = performance.now(); i < 250; i++) {
    await wait(4);
    stutterMs = Math.max(stutterMs, Math.round(performance.now() - last));
    last = performance.now();
  }
  const synthMs = time(() => { synth = new CallSynth(ctx, mute); });
  let slowest = 0;
  let slowestId = '';
  for (let round = 0; round < 2; round++) {
    for (const record of callers) {
      const ms = time(() => synth.play(record, { x: 5, y: 2, z: 0, volume: 1, seed: 9 }));
      synth.stopAll();
      if (round && ms > slowest) [slowest, slowestId] = [ms, record.id];
      await wait(5);
    }
  }
  await wait(600);
  const afterStop = synth.active;
  const lengths = ['ovenbird', 'spring_peeper', 'dark_eyed_junco', 'barred_owl', 'red_squirrel', 'wood_frog', 'gray_treefrog', 'green_frog']
    .map((id, i) => synth.play(caller(id), { x: 30 - i * 3, y: 2, z: 0, volume: 1, seed: i }));
  await wait(450);
  const together = synth.active;
  const state = { dt: 0.016, habitat: 'spruce_fir' as const, canopy: 0.8, season: 'summer' as const, dayPart: 'day' as const, wind: 1.2, storm: 0, waterDistance: 60, pondDistance: 80, elevation: 0.5, snow: 0, health: 0.7 };
  const updateMs = time(() => { for (let i = 0; i < 1000; i++) { ambience.update(state); synth.setListener(i * 0.01, 1.6, 0, 0, -1); } }) / 1000;
  await wait(Math.max(...lengths) * 1000 + 600);
  const afterEnd = synth.active;
  await ctx.close();
  return { ambienceMs, stutterMs, synthMs, slowestPlayMs: slowest, slowestId, afterStop, together, updateMs, afterEnd };
}

export const CALLER_IDS: readonly string[] = callers.map((c) => c.id);
