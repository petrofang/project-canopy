/**
 * Clouds painted once at startup into two tiling pictures, so that a sky with every kind of cloud in it still costs
 * two texture reads a pixel. Plain arrays, no canvas, so the game can ask them what hides a star.
 */
import * as THREE from 'three/webgpu';

const N = 512;
const TAU = Math.PI * 2;

const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (v: number, n: number): number => ((v % n) + n) % n;
const tables = new Map<number, Float32Array>();
/** Fixed random numbers on a lattice that repeats after `period` cells. */
function lattice(period: number, seed: number): Float32Array {
  const key = period * 1000 + seed;
  let t = tables.get(key);
  if (!t) {
    t = new Float32Array(period * period);
    for (let k = 0; k < t.length; k++) t[k] = random(k * 1.37 + seed * 74.7);
    tables.set(key, t);
  }
  return t;
}
const random = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Cell index brought back into the tile; coordinates never stray more than a tile outside it. */
const fold = (i: number, n: number): number => (i < 0 ? i + n : i >= n ? i - n : i);

/** Smooth noise with a whole number of cells across the tile. */
function smooth(u: number, v: number, period: number, seed: number): number {
  const t = lattice(period, seed);
  const x = u * period;
  const y = v * period;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const a = fx * fx * (3 - 2 * fx);
  const b = fy * fy * (3 - 2 * fy);
  const [i0, i1, j0, j1] = [fold(i, period), fold(i + 1, period), fold(j, period) * period, fold(j + 1, period) * period];
  return (t[j0 + i0] * (1 - a) + t[j0 + i1] * a) * (1 - b) + (t[j1 + i0] * (1 - a) + t[j1 + i1] * a) * b;
}

/** Rounded heads: 1 at the middle of each cell of a scattered pattern, falling to 0 between them. */
function heads(u: number, v: number, period: number, seed: number): number {
  const px = lattice(period, seed);
  const py = lattice(period, seed + 500);
  const x = u * period;
  const y = v * period;
  const i = Math.floor(x);
  const j = Math.floor(y);
  let best = 9;
  for (let b = j - 1; b <= j + 1; b++) {
    const row = fold(b, period) * period;
    for (let a = i - 1; a <= i + 1; a++) {
      const k = row + fold(a, period);
      const dx = a + px[k] - x;
      const dy = b + py[k] - y;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
  }
  return Math.max(0, 1 - Math.sqrt(best));
}

/** Spreads values evenly over 0 – 1, so that cutting at `1 - c` leaves exactly the share `c` of the sky covered. */
function even(values: Float32Array): void {
  const bins = 8192;
  const count = new Float64Array(bins + 1);
  const bin = (v: number) => Math.min(bins - 1, Math.floor(v * bins));
  for (const v of values) count[bin(v) + 1]++;
  for (let k = 1; k <= bins; k++) count[k] += count[k - 1];
  values.forEach((v, i) => (values[i] = (count[bin(v)] + (count[bin(v) + 1] - count[bin(v)]) * (v * bins - Math.floor(v * bins))) / values.length));
}

function finish(data: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let low: THREE.DataTexture | null = null;
/** Heaped cloud from below: red = where it stands, by rank; green, blue = slope of its flank (east, south); alpha = ragged scud. */
export function lowClouds(): THREE.DataTexture {
  if (low) return low;
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const [u, v] = [x / N, y / N];
      const mass = smooth(u, v, 5, 1) * 0.6 + smooth(u, v, 11, 2) * 0.4;
      h[y * N + x] = mass * 0.52 + heads(u, v, 13, 3) * 0.27 + heads(u, v, 29, 4) * 0.13 + heads(u, v, 61, 5) * 0.08;
    }
  }
  even(h);
  const data = new Uint8Array(N * N * 4);
  const at = (x: number, y: number) => h[wrap(y, N) * N + wrap(x, N)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const gx = (at(x - 3, y) - at(x + 3, y) + at(x - 7, y) - at(x + 7, y)) * 1.5;
      const gy = (at(x, y - 3) - at(x, y + 3) + at(x, y - 7) - at(x, y + 7)) * 1.5;
      const [u, v] = [x / N, y / N];
      const scud = smooth(u, v, 7, 6) * 0.45 + smooth(u, v, 17, 7) * 0.3 + heads(u, v, 23, 8) * 0.25;
      data.set([h[y * N + x] * 255, ease(-1, 1, gx) * 255, ease(-1, 1, gy) * 255, scud * 255], (y * N + x) * 4);
    }
  }
  return (low = finish(data));
}

let high: THREE.DataTexture | null = null;
/** High cloud: red = mares' tails, green = the ripples of a mackerel sky, blue = soft mottling of a veil or grey sheet. */
export function highClouds(): THREE.DataTexture {
  if (high) return high;
  const hair = new Float32Array(N * N);
  const dab = (x: number, y: number, strength: number, size: number) => {
    const r = Math.ceil(size * 2);
    const [i, j] = [Math.round(x), Math.round(y)];
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) hair[wrap(j + b, N) * N + wrap(i + a, N)] += strength * Math.exp(-((i + a - x) ** 2 + (j + b - y) ** 2) / (size * size));
  };
  // Each tail is a small hooked head from which falling ice is drawn out far behind by the wind.
  for (let k = 0; k < 46; k++) {
    const r = (s: number) => random(k * 3.1 + s * 17.7 + 71);
    const [x0, y0] = [r(1) * N, r(2) * N];
    const length = 90 + r(3) * 190;
    const curl = 10 + r(4) * 22;
    const lean = (r(5) - 0.5) * 0.3;
    const strands = 7 + Math.floor(r(6) * 9);
    for (let s = 0; s < strands; s++) {
      const q = (n: number) => random(k * 31.7 + s * 2.3 + n * 19.1 + 73);
      const spread = (q(1) - 0.5) * (12 + r(7) * 20);
      const reach = length * (0.45 + 0.55 * q(2));
      const start = q(3) * 14;
      for (let d = 0; d < reach; d += 1.3) {
        const t = d / reach;
        // The hook: strands leave the head steeply and bend into the wind.
        const hook = curl * (1 - Math.exp(-d / 26));
        const wave = Math.sin(d * 0.03 + s * 0.7 + k) * 2.5 * t;
        dab(x0 + start + d, y0 + spread * (0.35 + 0.65 * t) + hook + lean * d + wave, 0.055 * (1 - t) ** 0.8 * Math.min(1, d / 5 + 0.5), 0.9 + 1.7 * t);
      }
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const [u, v] = [x / N, y / N];
      // Rolls of cloud a few degrees apart, bent by the wind and broken into grains along their length.
      const bend = (smooth(u, v, 3, 11) - 0.5) * 0.16 + (smooth(u, v, 9, 12) - 0.5) * 0.035;
      const across = Math.sin((u + bend) * TAU * 34 + v * TAU * 8);
      const grains = heads(u + bend * 0.7, v + bend, 46, 19);
      const patches = ease(0.3, 0.66, smooth(u, v, 5, 13) * 0.65 + smooth(u, v, 11, 14) * 0.35);
      const scale = ease(-0.12, 0.72, across * 0.36 * (0.5 + smooth(u, v, 6, 20)) + (grains - 0.46) * 1.5 + (smooth(u, v, 90, 15) - 0.5) * 0.3 + patches * 0.22) * patches;
      const soft = smooth(u, v, 3, 16) * 0.45 + smooth(u, v * 1, 8, 17) * 0.33 + smooth(u, v, 24, 18) * 0.22;
      data.set([Math.min(1, hair[y * N + x]) * 255, scale * 255, soft * 255, 255], (y * N + x) * 4);
    }
  }
  return (high = finish(data));
}

/** One channel of a painted picture at a texture coordinate, 0 – 1. */
export function readMap(map: THREE.DataTexture, u: number, v: number, channel: number): number {
  const data = map.image.data as Uint8Array;
  const x = u * N - 0.5;
  const y = v * N - 0.5;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const at = (a: number, b: number) => data[(wrap(b, N) * N + wrap(a, N)) * 4 + channel];
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * (x - i);
  const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * (x - i);
  return (top + (bottom - top) * (y - j)) / 255;
}
