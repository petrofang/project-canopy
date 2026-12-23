import * as THREE from 'three/webgpu';
import type { Land } from '../nature/Land';
import { fbm, rnd, smoothstep as ease } from '../nature/noise';
import type { HabitatId } from '../nature/types';
import type { Season } from '../sim/Types';
import { slicked, weathered } from './weather/WeatherNodes';
import { attribute, float, mix, normalWorld, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';

/** Height (m) above which snow lies, driven by the season. */
export const snowLineUniform = uniform(400);
/** Seasonal multiplier on living ground cover. */
export const coverTint = uniform(new THREE.Color(1, 1, 1));
export const COVER_TINT: Record<Season, [number, number, number]> = {
  spring: [0.95, 1.12, 0.8],
  summer: [0.9, 1.02, 0.78],
  autumn: [1.35, 1.02, 0.72],
  winter: [1.25, 1.02, 0.86],
};

const TEXTURE_SIZE = 512;
let groundTex: THREE.CanvasTexture | null = null;

/**
 * Tiling detail painted once at startup: red = soft mottling, green = scattered fallen leaves,
 * blue = warm / cool leaf hue. Far cheaper per pixel than evaluating noise in the shader.
 */
export function groundTexture(): THREE.CanvasTexture {
  if (groundTex) return groundTex;
  const n = TEXTURE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(n, n);
  const lattice = (size: number, seed: number) => (x: number, y: number) => {
    const at = (i: number, j: number) => rnd((((i % size) + size) % size) * 7.3 + (((j % size) + size) % size) * 131.7 + seed);
    const fx = (x / n) * size;
    const fy = (y / n) * size;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = ease(0, 1, fx - i);
    const v = ease(0, 1, fy - j);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const octaves = [lattice(8, 1), lattice(16, 2), lattice(32, 3), lattice(128, 4)];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const m = octaves[0](x, y) * 0.4 + octaves[1](x, y) * 0.28 + octaves[2](x, y) * 0.2 + octaves[3](x, y) * 0.12;
      img.data.set([m * 255, 96 + octaves[3](x, y) * 50, 128, 255], (y * n + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  // Leaves only touch green and blue, so the mottling underneath survives.
  for (let k = 0; k < 2600; k++) {
    const x = rnd(k * 3.1) * n;
    const y = rnd(k * 5.7 + 1) * n;
    const len = 5 + rnd(k + 2) * 7;
    const light = 60 + rnd(k + 3) * 190;
    const hue = rnd(k + 4) * 255;
    for (const ox of [-n, 0, n]) {
      for (const oy of [-n, 0, n]) {
        if (x + ox < -16 || x + ox > n + 16 || y + oy < -16 || y + oy > n + 16) continue;
        g.save();
        g.translate(x + ox, y + oy);
        g.rotate(rnd(k + 5) * 6.28);
        for (const [mode, color] of [['multiply', 'rgb(255,0,0)'], ['lighter', `rgb(0,${light | 0},${hue | 0})`]] as const) {
          g.globalCompositeOperation = mode;
          g.fillStyle = color;
          g.beginPath();
          g.ellipse(0, 0, len, len * (0.35 + rnd(k + 6) * 0.25), 0, 0, 6.3);
          g.fill();
        }
        g.restore();
      }
    }
  }
  groundTex = new THREE.CanvasTexture(canvas);
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.anisotropy = 4;
  return groundTex;
}

/** Amount of snow lying on a surface: above the snow line, on ground flat enough to hold it. */
export function snowMask() {
  const p = positionWorld;
  const drift = texture(groundTexture(), p.xz.mul(1 / 23)).r.sub(0.5).mul(0.5);
  return smoothstep(snowLineUniform.sub(15), snowLineUniform.add(30), p.y).mul(smoothstep(0.5, 0.78, normalWorld.y.add(drift)));
}

/**
 * Vertex-coloured ground with procedural grain and seasonal snow. The `cover` attribute says how much of
 * the surface is living cover that greens and browns through the year.
 */
export function groundMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const p = positionWorld;
  const cover = attribute('cover', 'float');
  const broad = texture(groundTexture(), p.xz.mul(1 / 17)).r;
  const fine = texture(groundTexture(), p.xz.mul(1 / 2.6));
  // Bare forest floor shows its fallen leaves; living cover only shows soft mottling.
  const litter = float(1).sub(cover).mul(0.85);
  const grain = broad.mul(0.7).add(0.65).mul(mix(fine.r.mul(0.5).add(0.75), fine.g.mul(1.25).add(0.42), litter));
  const hue = mix(vec3(1, 1, 1), mix(vec3(1.18, 0.95, 0.72), vec3(0.88, 0.98, 0.95), fine.b), litter.mul(0.8));
  const ground = attribute('color', 'vec3').mul(grain).mul(hue).mul(mix(vec3(1, 1, 1), coverTint, cover));
  mat.colorNode = mix(weathered(ground, fine.r), vec3(0.78, 0.82, 0.88), snowMask().mul(0.94));
  mat.roughnessNode = slicked(0.95, broad);
  return mat;
}

/** Ground colour and how much of it is living cover. */
const GROUND: Record<HabitatId, [number, number]> = {
  stream: [0x625b4b, 0],
  alder_bank: [0x474b2a, 0.7],
  meadow: [0x5f6a34, 1],
  old_field: [0x77783f, 1],
  hardwood: [0x6f5a3b, 0.2],
  rich_cove: [0x5a5232, 0.4],
  hemlock_ravine: [0x57432e, 0.1],
  oak_ridge: [0x79623f, 0.2],
  spruce_fir: [0x4b5230, 0.55],
  krummholz: [0x4a4d30, 0.3],
  alpine: [0x6c6a48, 0.7],
  bog: [0x6a6236, 0.5],
  beaver_pond: [0x535b30, 0.9],
  vernal_pool: [0x43382a, 0.1],
};
const ROCK = new THREE.Color(0x6f6a62);
const PALETTE = Object.fromEntries(Object.entries(GROUND).map(([k, [c]]) => [k, new THREE.Color(c)])) as Record<HabitatId, THREE.Color>;

/** Colour of wild ground at a point; returns how much of it is living cover. */
export function wildGround(land: Land, x: number, z: number, flat: number, out: THREE.Color): number {
  // Sampling through noise frays the borders between communities.
  const jx = (fbm(x * 0.21, z * 0.21) - 0.47) * 16;
  const jz = (fbm(x * 0.21 + 50, z * 0.21) - 0.47) * 16;
  const habitat = land.habitatAt(x + jx, z + jz);
  out.copy(PALETTE[habitat]);
  const n = fbm(x * 0.09, z * 0.09);
  let rock = 1 - ease(0.68, 0.84, flat);
  if (habitat === 'alpine') rock = Math.max(rock, ease(0.44, 0.6, n));
  if (habitat === 'krummholz' || habitat === 'oak_ridge') rock = Math.max(rock, ease(0.6, 0.72, n) * 0.8);
  out.lerp(ROCK, rock).multiplyScalar(0.8 + n * 0.42);
  return GROUND[habitat][1] * (1 - rock);
}
