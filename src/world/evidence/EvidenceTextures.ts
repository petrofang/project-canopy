import * as THREE from 'three/webgpu';
import { rng } from '../trees/TreeGrower';

/**
 * Tiling surface textures computed in plain JavaScript (no canvas, so they also build under Node).
 * RGB multiplies the vertex colour (128 = unchanged), A is relief height.
 */
export type SurfaceId =
  | 'stone' | 'ledge' | 'furrowed' | 'plated' | 'scaly' | 'smooth' | 'papery' | 'striped' | 'diseased'
  | 'wood' | 'endgrain' | 'rust' | 'litter' | 'noise';

const SIZE = 256;
const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrap = (i: number, n: number) => ((i % n) + n) % n;

/** Value noise over the unit square, repeating every `px` × `py` cells. */
function noise(u: number, v: number, px: number, py: number, s: number): number {
  const x = u * px;
  const y = v * py;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = wrap(xi, px);
  const x1 = wrap(xi + 1, px);
  const y0 = wrap(yi, py);
  const y1 = wrap(yi + 1, py);
  return lerp(lerp(hash(x0, y0, s), hash(x1, y0, s), fx), lerp(hash(x0, y1, s), hash(x1, y1, s), fx), fy);
}

function fbm(u: number, v: number, px: number, py: number, s: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(u, v, px << o, py << o, s + o * 17);
    total += amp;
    amp *= 0.5;
  }
  return sum / total;
}

/** Cellular noise: distance to the nearest point, gap to the second nearest, and the cell's own random number. */
function cells(u: number, v: number, px: number, py: number, s: number, out: [number, number, number]): void {
  const x = u * px;
  const y = v * py;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(xi + i, px);
      const cy = wrap(yi + j, py);
      const dx = xi + i + 0.15 + hash(cx, cy, s) * 0.7 - x;
      const dy = yi + j + 0.15 + hash(cx, cy, s + 1) * 0.7 - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash(cx, cy, s + 2);
      } else if (d < f2) f2 = d;
    }
  }
  out[0] = f1;
  out[1] = f2 - f1;
  out[2] = id;
}

type Texel = [number, number, number, number];
type Shader = (u: number, v: number, out: Texel) => void;
const grey = (out: Texel, shade: number, height: number, warm = 0) => {
  out[0] = shade * (1 + warm);
  out[1] = shade;
  out[2] = shade * (1 - warm * 1.4);
  out[3] = height;
};

const c: [number, number, number] = [0, 0, 0];

/** Bark broken into plates by dark fissures. */
function plates(nu: number, nv: number, gap: number, seed: number, floor: number): Shader {
  return (u, v, out) => {
    const du = (fbm(u, v, 5, 4, seed + 3) - 0.5) * 0.09;
    const dv = (fbm(u, v, 5, 4, seed + 9) - 0.5) * 0.09;
    cells(u + du, v + dv, nu, nv, seed, c);
    const ridge = smooth(0.02, gap, c[1]);
    const id = c[2];
    const fine = fbm(u, v, 24, 10, seed + 5, 3);
    const flake = fbm(u, v, 12, 40, seed + 6, 2);
    grey(out, lerp(floor, 0.88 + id * 0.24, ridge) * (0.72 + fine * 0.36 + flake * 0.2), ridge * 0.75 + fine * 0.25, (1 - ridge) * 0.1);
  };
}

/** Bark in long ridges that wander, fork and rejoin, broken here and there across the grain. */
function furrows(ridges: number, breaks: number, seed: number, floor: number): Shader {
  return (u, v, out) => {
    const w = ridges * u + 1.5 * fbm(u, v, 3, 2, seed, 3) + 0.45 * noise(u, v, 16, 6, seed + 2);
    const ridge = smooth(0.08, 0.6, Math.abs(Math.sin(w * Math.PI)));
    const gap = smooth(0.0, 0.1, Math.abs(noise(u + v * 0.13, v, ridges, breaks, seed + 6) - 0.5));
    const fine = fbm(u, v, 36, 10, seed + 8, 2);
    const flake = noise(u, v, ridges * 2, 22, seed + 9);
    const h = ridge * lerp(0.6, 1, gap);
    grey(out, lerp(floor, 1.0, h) * (0.66 + fine * 0.36 + flake * 0.18 + noise(u, v, 6, 5, seed + 12) * 0.18), h * 0.75 + fine * 0.2 + flake * 0.1, (1 - h) * 0.07);
  };
}

const smoothBark: Shader = (u, v, out) => {
  const blotch = fbm(u, v, 4, 5, 11);
  const wrinkle = fbm(u, v, 5, 60, 13, 2);
  const crust = smooth(0.56, 0.63, fbm(u, v, 7, 6, 19));
  const shade = 0.8 + blotch * 0.3 + (wrinkle - 0.5) * 0.12 + crust * 0.16;
  grey(out, shade, 0.5 + (wrinkle - 0.5) * 0.3 + blotch * 0.2, (0.5 - blotch) * 0.08);
};

const SHADERS: Record<Exclude<SurfaceId, 'ledge' | 'litter'>, Shader> = {
  noise: (u, v, out) => {
    out[0] = fbm(u, v, 5, 5, 41, 5);
    out[1] = fbm(u, v, 24, 24, 43, 3);
    cells(u, v, 9, 9, 47, c);
    out[2] = c[0];
    out[3] = fbm(u, v, 3, 3, 53, 3);
  },
  stone: (u, v, out) => {
    const big = fbm(u, v, 4, 4, 61);
    const mid = fbm(u, v, 14, 14, 67, 3);
    const grainy = noise(u, v, 110, 110, 71) * 0.6 + noise(u, v, 64, 64, 72) * 0.4;
    cells(u + (big - 0.5) * 0.12, v + (mid - 0.5) * 0.08, 3, 4, 73, c);
    // A few hairline joints that fade in and out rather than closing into cells.
    const crack = c[2] > 0.45 ? 1 - (1 - smooth(0.003, 0.02, c[1])) * smooth(0.5, 0.66, noise(u, v, 7, 7, 79)) : 1;
    const mica = grainy > 0.78 ? 0.18 : grainy < 0.24 ? -0.22 : 0;
    grey(out, (0.72 + big * 0.3 + mid * 0.24 + mica) * lerp(0.62, 1, crack), mid * 0.5 + big * 0.35 + grainy * 0.15 - (1 - crack) * 0.3, (big - 0.5) * 0.14);
  },
  furrowed: furrows(11, 7, 101, 0.36),
  plated: furrows(7, 9, 131, 0.34),
  scaly: plates(17, 13, 0.16, 151, 0.66),
  smooth: smoothBark,
  papery: (u, v, out) => {
    const sheet = fbm(u, v, 3, 9, 171);
    const lenticel = (() => {
      cells(u, v + (sheet - 0.5) * 0.02, 5, 26, 173, c);
      return c[2] > 0.38 ? 1 - smooth(0.1 + c[2] * 0.12, 0.2 + c[2] * 0.16, Math.abs(c[0])) : 0;
    })();
    cells(u + (fbm(u, v, 6, 6, 181) - 0.5) * 0.2, v, 2, 5, 177, c);
    const curl = 1 - smooth(0.0, 0.05, c[1]);
    const peeled = c[2] > 0.86 ? smooth(0.05, 0.1, c[1]) : 0;
    const shade = (0.92 + sheet * 0.2) * (1 - lenticel * 0.68) * (1 - curl * 0.55);
    out[0] = shade * (1 + peeled * 0.06);
    out[1] = shade * (1 - peeled * 0.12);
    out[2] = shade * (1 - peeled * 0.3);
    out[3] = 0.6 - lenticel * 0.25 - curl * 0.5 + sheet * 0.2;
  },
  striped: (u, v, out) => {
    // Striped maple: green to olive bark with wavering chalk-white lines.
    const w = (fbm(u, v, 3, 3, 191) - 0.5) * 0.1;
    const line = Math.abs(Math.sin((u + w) * Math.PI * 7));
    const broken = fbm(u, v, 9, 7, 193);
    const white = (1 - smooth(0.2, 0.42, line)) * smooth(0.3, 0.42, broken);
    const g = 0.78 + fbm(u, v, 8, 16, 197) * 0.4;
    out[0] = lerp(0.78 * g, 2.3, white);
    out[1] = lerp(1.05 * g, 1.95, white);
    out[2] = lerp(0.62 * g, 2.6, white);
    out[3] = 0.5 + white * 0.15;
  },
  diseased: (u, v, out) => {
    smoothBark(u, v, out);
    // Round lens-shaped Neonectria cankers: dark sunken pits inside swollen rims.
    const colony = smooth(0.36, 0.6, fbm(u, v, 2, 2, 229, 3)) * 0.85 + 0.12;
    for (const [n, s] of [[6, 211], [11, 223]]) {
      const wobble = (noise(u, v, 26, 26, 227) - 0.5) * 0.03;
      cells(u + wobble, v - wobble, n, n, s, c);
      if (c[2] < 1 - colony) continue;
      const r = 0.13 + c[2] * 0.2;
      const pit = 1 - smooth(r * 0.55, r * 0.8, c[0]);
      const rim = smooth(r * 0.6, r * 0.95, c[0]) * (1 - smooth(r, r * 1.75, c[0]));
      const shade = (1 - pit * 0.72) * (1 + rim * 0.16);
      out[0] *= shade * (1 + pit * 0.25);
      out[1] *= shade;
      out[2] *= shade * (1 - pit * 0.2);
      out[3] += rim * 0.55 - pit * 0.5;
    }
  },
  wood: (u, v, out) => {
    const sway = (fbm(u, v, 3, 2, 231) - 0.5) * 0.06;
    const streak = fbm(u + sway, v, 40, 2, 233, 3);
    cells(u + sway, v, 13, 2, 239, c);
    const check = c[2] > 0.35 ? 1 - smooth(0.0, 0.07, c[1]) : 0;
    const stain = fbm(u, v, 3, 4, 241);
    grey(out, (0.62 + streak * 0.55 + stain * 0.22) * (1 - check * 0.7), streak * 0.5 - check * 0.7 + 0.4, (stain - 0.5) * 0.18);
  },
  endgrain: (u, v, out) => {
    const x = u - 0.5;
    const y = v - 0.5;
    const r = Math.hypot(x, y) * 2;
    const a = Math.atan2(y, x) / TAU + 0.5;
    const ring = Math.sin((r + (fbm(a, 0.3, 6, 1, 251) - 0.5) * 0.09) * 95);
    const rays = noise(a, r * 0.2, 9, 4, 253);
    const check = 1 - smooth(0.0, 0.1 * (1.05 - r * 0.6), Math.abs(rays - 0.5));
    // Straight, close-set marks left by the saw.
    const saw = noise(u + v * 0.12, v, 4, 70, 257);
    const bruise = fbm(u, v, 4, 4, 259);
    grey(out, (0.86 + ring * 0.13 + (saw - 0.5) * 0.2 + (bruise - 0.5) * 0.4) * (1 - check * 0.55) * (r > 0.93 ? 0.6 : 1), 0.5 + ring * 0.12 + saw * 0.14 - check * 0.6, 0.05);
  },
  rust: (u, v, out) => {
    const a = fbm(u, v, 5, 5, 271, 5);
    const b = fbm(u, v, 18, 18, 277, 3);
    const bare = smooth(0.58, 0.66, a);
    out[0] = lerp(1.08, 0.86, bare) * (0.55 + b * 0.8);
    out[1] = lerp(0.88, 0.88, bare) * (0.5 + b * 0.85);
    out[2] = lerp(0.74, 0.9, bare) * (0.5 + b * 0.8);
    out[3] = b * 0.7;
  },
};

function shadeTexels(shader: Shader): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(SIZE * SIZE * 4);
  const t: Texel = [0, 0, 0, 0];
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      shader(i / SIZE, j / SIZE, t);
      const o = (j * SIZE + i) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = clamp(t[k] / 2) * 255;
      data[o + 3] = clamp(t[3]) * 255;
    }
  }
  return data;
}

/** Glacially polished bedrock: long scratches, all within a degree or two of one direction (V). */
function ledgeTexels(): Uint8Array<ArrayBuffer> {
  const height = new Float32Array(SIZE * SIZE).fill(0);
  const rand = rng(811);
  for (let n = 0; n < 105; n++) {
    let x = rand() * SIZE;
    const y0 = rand() * SIZE;
    const len = SIZE * (0.35 + rand() * 1.1);
    const slope = (rand() - 0.5) * 0.05;
    const half = 0.4 + rand() ** 4 * 2.8;
    const depth = 0.25 + rand() * 0.6;
    for (let s = 0; s < len; s++) {
      const fade = Math.min(1, s / 24, (len - s) / 24);
      for (let k = -4; k <= 4; k++) {
        const cut = Math.max(0, 1 - Math.abs(k) / (half + 0.6)) * depth * fade;
        const o = wrap(Math.round(y0 + s), SIZE) * SIZE + wrap(Math.round(x + k), SIZE);
        height[o] = Math.max(height[o], cut);
      }
      x += slope;
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const u = (i % SIZE) / SIZE;
    const v = Math.floor(i / SIZE) / SIZE;
    const flute = noise(u, v, 9, 1, 821) * 0.15;
    const fleck = noise(u, v, 100, 120, 823) * 0.6 + noise(u, v, 60, 70, 825) * 0.4;
    const stain = fbm(u, v, 4, 3, 827);
    const shade = (0.84 + stain * 0.3 + (fleck - 0.5) * 0.6 + flute * 0.14) * (1 - height[i] * 0.55);
    data[i * 4] = clamp((shade * (1.02 + (stain - 0.5) * 0.12)) / 2) * 255;
    data[i * 4 + 1] = clamp(shade / 2) * 255;
    data[i * 4 + 2] = clamp((shade * 0.97) / 2) * 255;
    data[i * 4 + 3] = clamp(0.62 + flute * 0.3 - height[i] * 0.6) * 255;
  }
  return data;
}

type Outline = (t: number, a: number) => number;

/** Paints one leaf (or needle) into an RGBA buffer. `half` gives its half-width at t = 0 (stalk) – 1 (tip). */
function paintLeaf(
  data: Uint8Array, w: number, region: [number, number, number, number], tile: boolean,
  x: number, y: number, dir: number, length: number, half: Outline, rgb: [number, number, number], height: number | null,
): void {
  const [rx, ry, rw, rh] = region;
  const ca = Math.cos(dir);
  const sa = Math.sin(dir);
  const r = Math.ceil(length);
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) {
      const t = (i * ca + j * sa) / length;
      if (t < 0 || t > 1) continue;
      const s = (-i * sa + j * ca) / length;
      const edge = half(t, s);
      if (Math.abs(s) > edge) continue;
      let px = Math.round(x + i);
      let py = Math.round(y + j);
      if (tile) {
        px = wrap(px, rw);
        py = wrap(py, rh);
      } else if (px < 1 || py < 1 || px >= rw - 1 || py >= rh - 1) continue;
      const o = ((ry + py) * w + rx + px) * 4;
      const rib = Math.abs(s) < 0.018 ? 1.22 : 1 - 0.16 * Math.abs(Math.sin((t * 5 - Math.abs(s) * 6) * Math.PI)) * (edge > 0.1 ? 1 : 0);
      const fold = (s > 0 ? 1.07 : 0.92) * rib;
      data[o] = clamp(rgb[0] * fold, 0, 255);
      data[o + 1] = clamp(rgb[1] * fold, 0, 255);
      data[o + 2] = clamp(rgb[2] * fold, 0, 255);
      data[o + 3] = height === null ? 255 : clamp(height + 40 * (1 - Math.abs(s) / Math.max(edge, 0.01)), 0, 255);
    }
  }
}

const OVAL: Outline = (t) => 0.3 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8);
const HEART: Outline = (t) => 0.42 * Math.pow(1 - t, 0.75) * (t < 0.16 ? 0.6 + t * 2.5 : 1);
const LOBED: Outline = (t) => 0.34 * Math.sin(Math.PI * Math.pow(t, 0.7)) * (0.62 + 0.38 * Math.cos(t * TAU * 3.4));
const MAPLE: Outline = (t) => (t < 0.12 ? 0.12 : 0.5 * Math.pow(1 - t, 0.7)) * (0.7 + 0.3 * Math.abs(Math.cos(t * Math.PI * 2.5)));
const NEEDLE: Outline = () => 0.075;

function litterTexels(size: number): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * size * 4);
  const rand = rng(907);
  for (let i = 0; i < size * size; i++) {
    const s = 34 + hash(i % size, Math.floor(i / size), 5) * 26;
    data.set([s * 1.15, s * 0.92, s * 0.7, 20], i * 4);
  }
  const shapes = [OVAL, OVAL, LOBED, MAPLE];
  const count = 1500;
  for (let n = 0; n < count; n++) {
    const up = n / count;
    const v = (0.35 + 0.65 * up) * (0.65 + rand() * 0.6) * 128;
    const hue = rand();
    paintLeaf(data, size, [0, 0, size, size], true, rand() * size, rand() * size, rand() * TAU, size * (0.045 + rand() * 0.045), shapes[Math.floor(rand() * 4)], [v * (0.98 + hue * 0.1), v * (0.92 + hue * 0.02), v * (0.86 - hue * 0.12)], 40 + up * 170);
  }
  return data;
}

const surfaces = new Map<SurfaceId, THREE.DataTexture>();

function dataTexture(data: Uint8Array<ArrayBuffer>, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** A surface texture, built on first use and shared from then on. */
export function surfaceTexture(id: SurfaceId): THREE.DataTexture {
  let t = surfaces.get(id);
  if (!t) {
    if (id === 'litter') t = dataTexture(litterTexels(512), 512, 512);
    else t = dataTexture(id === 'ledge' ? ledgeTexels() : shadeTexels(SHADERS[id]), SIZE, SIZE);
    surfaces.set(id, t);
  }
  return t;
}

/** Cells of the foliage atlas. */
export const SPRAYS = ['oval', 'heart', 'lobed', 'maple', 'spruce', 'pine', 'fern', 'panicle', 'fallen', 'sedge'] as const;
export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 3;
export type SprayId = (typeof SPRAYS)[number];
const CELL = 192;

function atlasTexels(): Uint8Array<ArrayBuffer> {
  const w = CELL * ATLAS_COLS;
  const h = CELL * ATLAS_ROWS;
  const data = new Uint8Array(w * h * 4);
  // Unpainted texels keep a mid tone so filtering doesn't fringe the leaves.
  for (let i = 0; i < w * h; i++) data.set([110, 110, 110, 0], i * 4);
  const rand = rng(1009);
  SPRAYS.forEach((id, k) => {
    const region: [number, number, number, number] = [(k % 4) * CELL, Math.floor(k / 4) * CELL, CELL, CELL];
    const put = (x: number, y: number, dir: number, len: number, half: Outline, v: number, warm = 1) =>
      paintLeaf(data, w, region, false, x * CELL, y * CELL, dir, len * CELL, half, [v * warm, v, v * (warm > 1 ? 0.7 : 1)], null);
    const twig = (x0: number, y0: number, x1: number, y1: number) => put(x0, y0, Math.atan2(y1 - y0, x1 - x0), Math.hypot(x1 - x0, y1 - y0), () => 0.012, 82, 1.2);
    const UP = Math.PI / 2;
    if (id === 'spruce' || id === 'pine') {
      // Needles clothe a branching twig: short all round (spruce, juniper), long in tufts (pine).
      const long = id === 'pine';
      const axes: Array<[number, number, number, number]> = [[0.5, 0.02, 0.5, 0.93]];
      for (let i = 0; i < 6; i++) {
        const y = 0.09 + i * 0.125;
        const s = i % 2 ? 1 : -1;
        const l = 0.42 - i * 0.04;
        axes.push([0.5, y, 0.5 + s * l * 0.86, y + l * 0.62]);
      }
      for (const [x0, y0, x1, y1] of axes) {
        twig(x0, y0, x1, y1);
        const a = Math.atan2(y1 - y0, x1 - x0);
        const l = Math.hypot(x1 - x0, y1 - y0);
        const n = Math.round(l * (long ? 66 : 125));
        for (let i = 0; i < n; i++) {
          const t = long ? 0.3 + 0.7 * Math.sqrt(rand()) : rand();
          const side = rand() < 0.5 ? -1 : 1;
          put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, a + side * (long ? 0.15 + rand() * 0.6 : 0.5 + rand() * 0.6), long ? 0.12 + rand() * 0.09 : 0.055 + rand() * 0.025, long ? () => 0.035 : NEEDLE, 90 + rand() * 90);
        }
      }
    } else if (id === 'fern') {
      for (const [bend, reach] of [[0.06, 0.94]]) {
        for (let i = 0; i < 13; i++) {
          const t = i / 13;
          const a = UP - bend * t * 1.5;
          const x = 0.5 + bend * t * t * 0.75;
          const y = 0.03 + reach * t * (1 - Math.abs(bend) * t * 0.35);
          const l = 0.23 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) + 0.02;
          put(x, y, a + 1.15, l, () => 0.1, 105 + rand() * 40);
          put(x, y, a - 1.15, l, () => 0.1, 105 + rand() * 40);
          put(x, y, a, 0.07, () => 0.07, 90);
        }
      }
    } else if (id === 'fallen') {
      // Separate leaves lying as they dropped.
      const shapes = [OVAL, MAPLE, LOBED, OVAL];
      for (let i = 0; i < 9; i++) put(0.2 + (i % 3) * 0.3 + (rand() - 0.5) * 0.2, 0.2 + Math.floor(i / 3) * 0.3 + (rand() - 0.5) * 0.2, rand() * TAU, 0.2 + rand() * 0.12, shapes[i % 4], 85 + rand() * 70);
    } else if (id === 'sedge') {
      for (let i = 0; i < 46; i++) {
        const lean = (rand() - 0.5) * 1.5;
        put(0.5 + (rand() - 0.5) * 0.16, 0.02, UP + lean, (0.95 - Math.abs(lean) * 0.35) * (0.6 + rand() * 0.4), (t) => 0.012 * (1 - t * 0.8), 90 + rand() * 80);
      }
    } else if (id === 'panicle') {
      // Conical flower cluster (lilac): many small florets, widest near the base.
      for (let i = 0; i < 420; i++) {
        const t = rand();
        const r = 0.3 * Math.pow(1 - t, 0.7) * Math.min(1, 0.35 + t * 5);
        put(0.5 + (rand() * 2 - 1) * r, 0.05 + t * 0.88, rand() * TAU, 0.032, () => 0.4, 100 + rand() * 80);
      }
    } else {
      const shape = { oval: OVAL, heart: HEART, lobed: LOBED, maple: MAPLE }[id];
      const scale = { oval: 0.135, heart: 0.125, lobed: 0.17, maple: 0.15 }[id];
      const twigs: Array<[number, number, number, number]> = [[0.5, 0, 0.5, 0.84]];
      for (let i = 0; i < 6; i++) {
        const s = i % 2 ? 1 : -1;
        const y = 0.1 + i * 0.1;
        twigs.push([0.5, y, 0.5 + s * (0.38 - i * 0.03), y + 0.14 + rand() * 0.12]);
      }
      for (const [x0, y0, x1, y1] of twigs) {
        twig(x0, y0, x1, y1);
        const a = Math.atan2(y1 - y0, x1 - x0);
        const l = Math.hypot(x1 - x0, y1 - y0);
        const n = Math.max(4, Math.round(l * 13));
        for (let i = 0; i <= n; i++) {
          const t = 0.22 + (0.78 * i) / n;
          const s = i % 2 ? 1 : -1;
          put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, i === n ? a : a + s * (0.55 + rand() * 0.7), scale * (0.8 + rand() * 0.45), shape, 88 + rand() * 70);
        }
      }
    }
  });
  return data;
}

let atlas: THREE.DataTexture | null = null;
export function foliageAtlas(): THREE.DataTexture {
  if (!atlas) {
    atlas = dataTexture(atlasTexels(), CELL * ATLAS_COLS, CELL * ATLAS_ROWS);
    atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  }
  return atlas;
}
