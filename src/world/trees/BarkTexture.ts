import * as THREE from 'three/webgpu';
import { rng } from './TreeGrower';

/** Width and height (m) of trunk covered by one repeat of a bark texture. */
export const BARK_TILE: [number, number] = [0.6, 1.2];
const SIZE = 256;

type Field = (u: number, v: number) => number;

/** Seamlessly tiling smooth noise with the given number of cells across and up. */
function tiling(rand: () => number, cu: number, cv: number): Field {
  const lattice = Float32Array.from({ length: cu * cv }, rand);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const at = (i: number, j: number) => lattice[(((j % cv) + cv) % cv) * cu + (((i % cu) + cu) % cu)];
  return (u, v) => {
    const x = u * cu;
    const y = v * cv;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const tx = ease(x - i);
    const ty = ease(y - j);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * tx;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * tx;
    return a + (b - a) * ty;
  };
}

const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height and brightness (0.5 = average) of each bark style. */
function pattern(style: string, rand: () => number): { height: Field; light: Field; relief: number } {
  const fine = tiling(rand, 40, 40);
  const grain = tiling(rand, 64, 20);
  const warpU = tiling(rand, 3, 5);
  const warp2 = tiling(rand, 7, 12);
  const patch = tiling(rand, 4, 5);
  /** Vertical ridges that wander, split and rejoin. */
  const ridges = (count: number, wander: number): Field => {
    const lift = tiling(rand, count, 9);
    return (u, v) => {
      const x = u * count + (warpU(u, v) - 0.5) * wander + (warp2(u, v) - 0.5) * wander * 0.55;
      const f = Math.abs(x - Math.floor(x) - 0.5) * 2;
      return step(0.08, 0.62, 1 - f) * (0.62 + 0.38 * lift(u, v));
    };
  };
  /** Cells separated by cracks; returns distance to the nearest crack. */
  const plates = (cu: number, cv: number): Field => {
    const px = tiling(rand, cu, cv);
    const pts = Array.from({ length: cu * cv }, () => [rand(), rand(), rand()]);
    return (u, v) => {
      const x = u * cu + (px(u, v) - 0.5) * 0.5;
      const y = v * cv;
      const i = Math.floor(x);
      const j = Math.floor(y);
      let a = 9;
      let b = 9;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const p = pts[(((j + dj) % cv) + cv) % cv * cu + ((((i + di) % cu) + cu) % cu)];
          const d = Math.hypot(i + di + p[0] - x, j + dj + p[1] - y);
          if (d < a) {
            b = a;
            a = d;
          } else if (d < b) b = d;
        }
      }
      return step(0.02, 0.24, b - a);
    };
  };
  switch (style) {
    case 'papery': {
      // Paper birch: chalk white sheets, dark dashes of lenticels, black scars where bark tore away.
      const dash = tiling(rand, 7, 90);
      const where = tiling(rand, 5, 12);
      const sheet = tiling(rand, 2, 14);
      return {
        relief: 0.5,
        height: (u, v) => 0.5 + 0.3 * sheet(u, v) - 0.5 * step(0.7, 0.8, dash(u, v)) * step(0.4, 0.6, where(u, v)),
        light: (u, v) => {
          const lent = step(0.72, 0.8, dash(u, v)) * step(0.42, 0.55, where(u, v));
          const scar = step(0.86, 0.93, patch(u, v) * 0.8 + 0.2 * fine(u, v));
          return (0.5 + 0.09 * (sheet(u, v) - 0.5) + 0.05 * (fine(u, v) - 0.5)) * (1 - 0.68 * lent) * (1 - 0.8 * scar);
        },
      };
    }
    case 'curly': {
      // Yellow birch: satin bronze bark fraying into thin horizontal curls.
      const strip = tiling(rand, 3, 34);
      const curl = tiling(rand, 9, 60);
      return {
        relief: 1.1,
        height: (u, v) => 0.5 * strip(u, v) + 0.5 * step(0.55, 0.85, curl(u, v)),
        light: (u, v) => 0.4 + 0.18 * strip(u, v) + 0.3 * step(0.66, 0.8, curl(u, v)) - 0.24 * step(0.7, 0.85, curl(u, v + 0.012)),
      };
    }
    case 'lenticelled': {
      const dot = tiling(rand, 16, 70);
      return { relief: 0.4, height: (u, v) => 0.5 + 0.5 * step(0.74, 0.86, dot(u, v)), light: (u, v) => 0.46 + 0.08 * (patch(u, v) - 0.5) + 0.3 * step(0.76, 0.88, dot(u, v)) };
    }
    case 'smooth': {
      // Beech and young fir: smooth skin, cloudy lichen blotches, faint cross wrinkles.
      const wrinkle = tiling(rand, 4, 46);
      const cloud = tiling(rand, 6, 9);
      return { relief: 0.28, height: (u, v) => 0.5 + 0.3 * wrinkle(u, v) + 0.12 * fine(u, v), light: (u, v) => 0.44 + 0.16 * (patch(u, v) - 0.5) + 0.12 * step(0.55, 0.7, cloud(u, v)) + 0.06 * (fine(u, v) - 0.5) + 0.05 * (wrinkle(u, v) - 0.5) };
    }
    case 'scaly': {
      const cells = plates(9, 20);
      return { relief: 1.2, height: (u, v) => cells(u, v) * (0.7 + 0.3 * patch(u, v)) + 0.15 * fine(u, v), light: (u, v) => 0.28 + 0.2 * cells(u, v) + 0.14 * (warp2(u, v) - 0.5) + 0.1 * (fine(u, v) - 0.5) };
    }
    case 'plated': {
      // White oak and silver maple: long loose strips, lifted at the edges.
      const cells = plates(11, 5);
      const strips = ridges(10, 0.8);
      return { relief: 1.4, height: (u, v) => 0.45 * cells(u, v) + 0.55 * strips(u, v) + 0.12 * grain(u, v), light: (u, v) => 0.27 + 0.1 * cells(u, v) + 0.14 * strips(u, v) + 0.12 * (grain(u, v) - 0.5) };
    }
    default: {
      const deep = style === 'furrowed';
      const long = ridges(deep ? 8 : 10, deep ? 1.1 : 0.75);
      const cracks = plates(deep ? 8 : 7, deep ? 14 : 8);
      // Long flat ridges, broken across here and there.
      const main: Field = (u, v) => long(u, v) * (0.62 + 0.38 * cracks(u, v));
      return { relief: deep ? 2 : 1.6, height: (u, v) => main(u, v) + 0.16 * grain(u, v), light: (u, v) => (deep ? 0.2 : 0.25) + 0.27 * main(u, v) + 0.12 * (grain(u, v) - 0.5) + 0.08 * (patch(u, v) - 0.5) };
    }
  }
}

const cache = new Map<string, THREE.DataTexture>();

/** Tiling bark for a style: R brightness, GB surface slope. */
export function barkTexture(style: string): THREE.DataTexture {
  const hit = cache.get(style);
  if (hit) return hit;
  const { height, light, relief } = pattern(style, rng(style.length * 7919 + style.charCodeAt(0) * 131 + style.charCodeAt(1)));
  const h = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) h[j * SIZE + i] = height(i / SIZE, j / SIZE);
  const data = new Uint8Array(SIZE * SIZE * 4);
  const wrap = (i: number) => (i + SIZE) % SIZE;
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const o = (j * SIZE + i) * 4;
      const du = h[j * SIZE + wrap(i + 1)] - h[j * SIZE + wrap(i - 1)];
      const dv = (h[wrap(j + 1) * SIZE + i] - h[wrap(j - 1) * SIZE + i]) * (BARK_TILE[0] / BARK_TILE[1]);
      data[o] = 255 * Math.min(1, Math.max(0, light(i / SIZE, j / SIZE)));
      data[o + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, -du * relief));
      data[o + 2] = 127.5 + 127.5 * Math.max(-1, Math.min(1, -dv * relief));
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cache.set(style, tex);
  return tex;
}
