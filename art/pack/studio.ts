/**
 * The studio: poses each model on a table, lights it as every other, has the workers trace it, and develops the result.
 * Driven from bake.mjs through `window.studio`.
 */
import * as THREE from 'three/webgpu';
import { borer, card, cast, clinometer, corer, horn, loupe, net, spade, tapeCase, treeCore } from '../../src/world/held/Instruments';
import { SPECIES, leafShape, pot, seedling } from '../../src/world/held/Growing';
import { Kit, type Finish, type V3 } from '../../src/world/held/Kit';
import { cobbles, sack } from '../../src/world/held/Loads';
import { PRINTS } from '../../src/world/held/Prints';
import { EXTRA_SHEETS, PAPER, binoculars, bundle, camera, compass, fieldbook, flashlight, kit, map, specimen, tent } from './carried';
import type { Job, Sheet } from './tracer';

interface Shot {
  make(k: Kit): void;
  /** Turned about x, then about the upright, then about the line of sight (radians). */
  turn?: V3;
  /** Height of the eye above the table (radians): things that stand are seen from the side, things that lie from above. */
  eye?: number;
  fine?: number;
  /** Share of the frame filled by the larger dimension. */
  fill?: number;
  /** Nudges the picture in its frame, in shares of it. */
  shift?: [number, number];
  /** Light thrown by the flashlight. */
  beam?: 'white' | 'red';
  exposure?: number;
}

const STAND = 0.4;
const LIE = 1.0;
/** Lays something long and upright down on the table, facing the ceiling. */
const DOWN = -Math.PI / 2;

/** Turned until its switch is uppermost. */
const light = (k: Kit, state: string) => k.group([0, 0, 0], [0, Math.PI - 0.35, 0], () => flashlight(k, state));

const planted = (id: string): Shot => ({
  make: (k) => {
    pot(k);
    seedling(k, id);
  },
  eye: 0.34, fine: 2,
});

export const SHOTS: Record<string, Shot> = {
  fieldbook: { make: fieldbook, turn: [DOWN, 0.42, 0], eye: 0.86, fill: 0.9 },
  map: { make: map, turn: [DOWN, 0.3, 0], eye: 0.72 },
  compass: { make: compass, turn: [DOWN, 0.42, 0], eye: 1.05 },
  flashlight_white: { make: (k) => light(k, 'white'), turn: [Math.PI / 2 + 0.1, -0.84, 0], eye: 0.36, beam: 'white' },
  flashlight_red: { make: (k) => light(k, 'red'), turn: [Math.PI / 2 + 0.1, -0.84, 0], eye: 0.36, beam: 'red' },
  flashlight_off: { make: (k) => light(k, 'off'), turn: [Math.PI / 2 + 0.1, -0.84, 0], eye: 0.36 },
  tent: { make: tent, turn: [0, -0.58, 0], eye: 0.32 },
  binoculars: { make: binoculars, turn: [DOWN, -0.34, 0], eye: 0.42 },
  net: { make: (k) => net(k, 0.4), turn: [DOWN, -0.7, 0], eye: LIE },
  corer: { make: (k) => k.group([0, 0, 0], [0, -0.42, 0], () => corer(k)), turn: [DOWN, -0.74, 0], eye: LIE },
  borer: {
    make: (k) => {
      borer(k, { core: false });
      // The core it brought out, laid beside it large enough to count.
      k.group([0.062, -0.232, 0.004], [0, 0, 0], () => treeCore(k, 0.215, 0.0125));
    },
    turn: [DOWN, -0.74, 0], eye: LIE,
  },
  loupe: {
    make: (k) => {
      loupe(k);
      specimen(k);
    },
    turn: [DOWN, -0.35, 0], eye: LIE,
  },
  tape: {
    make: (k) => {
      tapeCase(k);
      k.group([0.094, -0.0175, -0.044], [0, -0.42, 0], () => clinometer(k), 1.25);
    },
    turn: [0, 0.32, 0], eye: STAND,
  },
  ear: { make: horn, turn: [DOWN, 0.95, 0], eye: 0.7 },
  tracks: {
    make: (k) => {
      cast(k);
      k.group([0.012, -0.068, 0.018], [0.32, 0, 0.16], () => card(k));
    },
    turn: [DOWN, -0.1, 0], eye: 0.95,
  },
  camera: { make: camera, turn: [0, -0.36, 0], eye: 0.3 },
  kit: { make: kit, turn: [0, -0.3, 0], eye: STAND },
  ...Object.fromEntries(SPECIES.map((id) => [`seed_${id}`, planted(id)])),
  cobble: { make: cobbles, eye: 0.5 },
  amend_pine_needles: { make: (k) => sack(k, 'pine_needles'), eye: 0.56 },
  amend_crushed_limestone: { make: (k) => sack(k, 'crushed_limestone'), eye: 0.56 },
  amend_leaf_compost: { make: (k) => sack(k, 'leaf_compost'), eye: 0.56 },
  clear: { make: (k) => spade(k, 0.33), turn: [DOWN, -0.72, 0], eye: LIE },
  bundle: { make: bundle, turn: [0, 0.4, 0], eye: STAND },
};

/* ---------------------------------------------------------------- setting up */

function print(name: string): Sheet {
  const made = EXTRA_SHEETS[name];
  if (made) return made;
  const p = PRINTS[name as keyof typeof PRINTS] ?? PAPER[name];
  const c = document.createElement('canvas');
  c.width = p.w;
  c.height = p.h;
  const g = c.getContext('2d')!;
  p.draw(g, p.w, p.h);
  return (EXTRA_SHEETS[name] = { w: p.w, h: p.h, data: g.getImageData(0, 0, p.w, p.h).data });
}

function setUp(shot: Shot, size: number, spp: number): Job {
  const k = new Kit(shot.fine ?? 2.4);
  shot.make(k);
  const [tilt, turn, roll] = shot.turn ?? [0, 0, 0];
  const pose = new THREE.Matrix4().makeRotationZ(roll).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeRotationX(tilt));

  let corners = 0;
  for (const p of k.parts) corners += p.geometry.index!.count;
  const position = new Float32Array(corners * 3);
  const normal = new Float32Array(corners * 3);
  const uv = new Float32Array(corners * 2);
  const rest = new Float32Array(corners * 3);
  const tint = new Float32Array(corners * 3);
  const finish = new Uint16Array(corners / 3);
  const finishes: Finish[] = [];
  let at = 0;
  for (const { geometry: g, finish: f } of k.parts) {
    g.applyMatrix4(pose);
    let id = finishes.indexOf(f);
    if (id < 0) id = finishes.push(f) - 1;
    const index = g.index!;
    for (let i = 0; i < index.count; i++, at++) {
      const j = index.getX(i);
      for (const [to, from, n] of [[position, g.attributes.position, 3], [normal, g.attributes.normal, 3], [uv, g.attributes.uv, 2], [rest, g.attributes.rest, 3], [tint, g.attributes.tint, 3]] as Array<[Float32Array, THREE.BufferAttribute, number]>) {
        for (let m = 0; m < n; m++) to[at * n + m] = from.getComponent(j, m);
      }
      if (i % 3 === 0) finish[at / 3] = id;
    }
  }

  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i++) {
    low[i % 3] = Math.min(low[i % 3], position[i]);
    high[i % 3] = Math.max(high[i % 3], position[i]);
  }
  const centre = low.map((v, i) => (v + high[i]) / 2) as V3;
  const reach = Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  const e = shot.eye ?? STAND;
  const forward: V3 = [0, -Math.sin(e), -Math.cos(e)];
  const up: V3 = [0, Math.cos(e), -Math.sin(e)];
  const right: V3 = [1, 0, 0];
  // A long lens, always the same number of lengths away.
  const eye = centre.map((v, i) => v - forward[i] * reach * 4.2) as V3;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < position.length; i += 3) {
    const d = [position[i] - eye[0], position[i + 1] - eye[1], position[i + 2] - eye[2]];
    const z = d[0] * forward[0] + d[1] * forward[1] + d[2] * forward[2];
    const x = d[0] / z;
    const y = (d[1] * up[1] + d[2] * up[2]) / z;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const span = Math.max(x1 - x0, y1 - y0) / (shot.fill ?? 0.94);
  const [sx, sy] = shot.shift ?? [0, 0];
  const names = new Set(finishes.flatMap((f) => (f.print ? [f.print as string] : [])));
  const leaves = new Set(finishes.flatMap((f) => (f.veins ? [f.veins] : [])));
  const veins = Object.fromEntries([...leaves].map((name) => {
    const list: number[] = [];
    leafShape(name).veins.forEach((line, i) => {
      for (let j = 1; j < line.length; j++) list.push(...line[j - 1], ...line[j], i ? 0.0135 : 0.024);
    });
    return [name, new Float32Array(list)];
  }));
  const half = (span * reach * 4.2) / 2;
  return {
    size, spp, seed: 1, position, normal, uv, rest, tint, finish, finishes,
    sheets: Object.fromEntries([...names].map((n) => [n, print(n)])), veins,
    camera: { eye, right, up, forward, x0: (x0 + x1) / 2 - span * (0.5 + sx), y0: (y0 + y1) / 2 + span * (0.5 + sy), span },
    ground: { point: [0, low[1] - reach * 0.0008, 0], normal: [0, 1, 0], centre: [centre[0], low[1], centre[2]], fade: [half * 0.62, half * 1.06] },
    exposure: shot.exposure ?? 1,
  };
}

/* ---------------------------------------------------------------- developing */

const encode = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Exposure, a soft shoulder, and a slight warmth in the lights. */
function develop(v: number, k: number): number {
  const x = Math.max(0, v) * 0.78 * k;
  // Straight in the shadows and middle, rolling over near white.
  return x < 0.5 ? x : 0.5 + 0.5 * (1 - Math.exp(-(x - 0.5) / 0.5));
}

function blur(a: Float32Array, size: number, radius: number): Float32Array {
  const r = Math.ceil(radius * 2.5);
  const w = Array.from({ length: r + 1 }, (_, i) => Math.exp((-i * i) / (2 * radius * radius)));
  const total = w.reduce((s, v, i) => s + (i ? 2 * v : v), 0);
  let from = a;
  for (const step of [1, size]) {
    const to = new Float32Array(a.length);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = y * size + x;
      const c = step === 1 ? x : y;
      let s = from[o] * w[0];
      for (let i = 1; i <= r; i++) s += w[i] * ((c - i >= 0 ? from[o - i * step] : 0) + (c + i < size ? from[o + i * step] : 0));
      to[o] = s / total;
    }
    from = to;
  }
  return from;
}

/** Premultiplied, display-linear RGBA. */
interface Plate {
  size: number;
  data: Float32Array;
}

function composite(sum: Float32Array, size: number, shot: Shot): Plate {
  const n = size * size;
  const stopped = new Float32Array(n);
  const all = new Float32Array(n);
  const glow = [0, 1, 2].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    stopped[i] = sum[i * 7 + 4];
    all[i] = sum[i * 7 + 5];
    if (shot.beam) for (let c = 0; c < 3; c++) glow[c][i] = Math.max(0, sum[i * 7 + c] / sum[i * 7 + 6] - 1.4);
  }
  const soft = size / 170;
  const [s1, a1] = [blur(stopped, size, soft), blur(all, size, soft)];
  const halo = shot.beam ? [glow.map((g) => blur(g, size, size * 0.018)), glow.map((g) => blur(g, size, size * 0.075))] : null;
  const data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const samples = sum[i * 7 + 6];
    const cover = sum[i * 7 + 3] / samples;
    const shadow = a1[i] > 1e-6 ? Math.min(1, s1[i] / a1[i]) : 0;
    // A shadow must not be cut off by the edge of the frame.
    const rim = Math.min(i % size, size - 1 - (i % size), Math.floor(i / size), size - 1 - Math.floor(i / size)) / size;
    const dark = 0.74 * Math.max(0, shadow - 0.02) * (1 - cover) * Math.min(1, rim / 0.11);
    let alpha = cover + dark;
    const rgb = [0, 1, 2].map((c) => (cover > 1e-4 ? develop(sum[i * 7 + c] / samples / cover, 1) * cover : 0));
    if (halo) {
      const lit = [0, 1, 2].map((c) => 0.16 * halo[0][c][i] + 0.5 * halo[1][c][i]);
      const most = Math.max(...lit);
      const a = 1 - Math.exp(-most * 1.1);
      for (let c = 0; c < 3; c++) rgb[c] = rgb[c] * (1 - a * 0.4) + a * Math.min(1, (lit[c] / (most + 1e-6)) * 1.02);
      alpha = Math.min(1, alpha + a * (1 - alpha));
    }
    for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.min(rgb[c], alpha);
    data[i * 4 + 3] = Math.min(1, alpha);
  }
  return { size, data };
}

/** Shrinks by area, then sharpens a little, as a print is when it is made small. */
function shrink(p: Plate, size: number, sharpen: number): Plate {
  const k = p.size / size;
  const small = new Float32Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let total = 0;
    const o = (y * size + x) * 4;
    for (let j = Math.floor(y * k); j < (y + 1) * k; j++) {
      const wy = Math.min(j + 1, (y + 1) * k) - Math.max(j, y * k);
      for (let i = Math.floor(x * k); i < (x + 1) * k; i++) {
        const w = wy * (Math.min(i + 1, (x + 1) * k) - Math.max(i, x * k));
        total += w;
        for (let c = 0; c < 4; c++) small[o + c] += w * p.data[(j * p.size + i) * 4 + c];
      }
    }
    for (let c = 0; c < 4; c++) small[o + c] /= total;
  }
  const data = small.slice();
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) for (let c = 0; c < 4; c++) {
    const o = (y * size + x) * 4 + c;
    const round = (small[o - 4] + small[o + 4] + small[o - size * 4] + small[o + size * 4]) / 4;
    data[o] = Math.max(0, small[o] + (small[o] - round) * sharpen);
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i + 3] = Math.min(1, data[i + 3]);
    for (let c = 0; c < 3; c++) data[i + c] = Math.min(data[i + c], data[i + 3]);
  }
  return { size, data };
}

async function save(p: Plate, quality: number, type = 'image/webp'): Promise<string> {
  const c = new OffscreenCanvas(p.size, p.size);
  const g = c.getContext('2d')!;
  const img = g.createImageData(p.size, p.size);
  for (let i = 0; i < p.data.length; i += 4) {
    const a = p.data[i + 3];
    for (let k = 0; k < 3; k++) img.data[i + k] = a > 1e-4 ? 255 * encode(Math.min(1, p.data[i + k] / a)) + 0.5 : 0;
    img.data[i + 3] = 255 * a + 0.5;
  }
  g.putImageData(img, 0, 0);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type, quality })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

const crew = new Map<number, Worker>();

async function trace(job: Job, workers: number): Promise<Float32Array> {
  const parts = await Promise.all(Array.from({ length: workers }, (_, i) => new Promise<Float32Array>((resolve, reject) => {
    const w = crew.get(i) ?? new Worker(new URL('./tracer.ts', import.meta.url), { type: 'module' });
    crew.set(i, w);
    w.onmessage = (e: MessageEvent<Float32Array>) => resolve(e.data);
    w.onerror = (e) => reject(new Error(e.message));
    w.postMessage({ ...job, seed: i * 101 + 7 });
  })));
  const sum = parts[0];
  for (const p of parts.slice(1)) for (let i = 0; i < sum.length; i++) sum[i] += p[i];
  return sum;
}

const studio = {
  names: Object.keys(SHOTS),
  /** @returns base64 images: one for each of `sizes` */
  async shoot(name: string, o: { size: number; spp: number; workers: number; sizes: Array<{ size: number; quality: number; sharpen: number }>; type?: string }): Promise<{ images: string[]; triangles: number; ms: number }> {
    const start = performance.now();
    const shot = SHOTS[name];
    const job = setUp(shot, o.size, Math.max(1, Math.round(o.spp / o.workers)));
    const sum = await trace(job, o.workers);
    const plate = composite(sum, o.size, shot);
    const images: string[] = [];
    for (const s of o.sizes) images.push(await save(shrink(plate, s.size, s.sharpen), s.quality, o.type));
    return { images, triangles: job.finish.length, ms: performance.now() - start };
  },
};
(window as unknown as { studio: typeof studio }).studio = studio;
