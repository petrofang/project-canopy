import * as THREE from 'three/webgpu';

/** Degrees either side of the galactic plane covered by the Milky Way texture. */
export const MILKY_WAY_LATITUDE = 42;
const W = 900;
const H = 210;

const gauss = (v: number, w: number) => Math.exp(-((v / w) ** 2));
/** Shortest way round between two galactic longitudes. */
const arc = (l: number, at: number) => ((l - at + 900) % 360) - 180;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth01 = (v: number) => clamp01(v) ** 2 * (3 - 2 * clamp01(v));

/** Smooth value noise that repeats every `px` cells across. */
function periodic(px: number, seed: number): (x: number, y: number) => number {
  const rows = 256;
  const t = new Float32Array(px * rows);
  for (let i = 0; i < t.length; i++) {
    const v = Math.sin((i + 1) * 12.9898 + seed * 37.719) * 43758.5453;
    t[i] = v - Math.floor(v);
  }
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    let u = x - i;
    let v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = ((i % px) + px) % px;
    const b = (a + 1) % px;
    const r = (((j % rows) + rows) % rows) * px;
    const q = ((((j + 1) % rows) + rows) % rows) * px;
    return (t[r + a] * (1 - u) + t[r + b] * u) * (1 - v) + (t[q + a] * (1 - u) + t[q + b] * u) * v;
  };
}

type Patch = readonly [longitude: number, latitude: number, halfLength: number, halfWidth: number, strength: number];

/** Strength of a soft-edged patch at an offset from its middle. Most patches are far away, and cost nothing. */
function patch(p: Patch, along: number, across: number): number {
  const d = (along / p[2]) ** 2 + (across / p[3]) ** 2;
  return d > 9 ? 0 : p[4] * Math.exp(-d);
}

/** Bright star clouds along the plane. */
const CLOUDS: readonly Patch[] = [
  [0, -3, 14, 8, 0.75], [5, -5, 9, 5, 0.3], [13, -1.5, 3.5, 2, 0.4], [27, -2.5, 6, 3.5, 0.5], [45, -2, 16, 6, 0.2], [72, 1.5, 11, 5, 0.5], [88, -1, 10, 5, 0.22], [112, -1, 14, 5, 0.18], [135, -3.7, 3, 2, 0.12], [205, -2, 18, 6, 0.1], [238, -3, 18, 6, 0.2], [285, -1, 18, 5, 0.45], [340, 0, 14, 6, 0.35],
];
/** The Great Rift, from Cygnus down to the galaxy's heart, and lesser dark clouds. */
const DUST: readonly Patch[] = [
  [96, 1.5, 7, 2.4, 0.6], [82, 1.5, 9, 1.8, 0.55], [68, 0.2, 10, 1.7, 0.7], [54, 0.8, 10, 2.1, 0.78], [40, 2.2, 10, 2.8, 0.85], [27, 3.6, 9, 3.4, 0.85], [14, 5, 9, 4, 0.8], [2, 4.6, 9, 4, 0.75], [352, 7, 9, 5, 0.65], [356, 1, 12, 1.4, 0.55], [12, 0.6, 12, 1.1, 0.5], [340, 2, 12, 2.5, 0.5], [170, -14, 9, 5, 0.3], [150, 1, 14, 2, 0.35], [212, -14, 7, 4, 0.2],
];
/** Not the Milky Way, but faint patches the eye can find: the Andromeda Galaxy, the Beehive, the Double Cluster. */
const SMUDGES: readonly Patch[] = [
  [121.17, -21.57, 0.7, 0.45, 0.42], [205.9, 32.5, 0.6, 0.6, 0.6], [134.9, -3.7, 0.5, 0.45, 0.6],
];

let galaxy: THREE.DataTexture | null = null;

/** The Milky Way's light by galactic longitude (across; the centre at both ends) and latitude. Square-root encoded. */
export function milkyWayTexture(): THREE.DataTexture {
  if (galaxy) return galaxy;
  const data = new Uint8Array(W * H * 4);
  const broad = periodic(24, 1);
  const mid = periodic(60, 2);
  const fine = periodic(144, 3);
  const grain = periodic(360, 4);
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H) * 2 * MILKY_WAY_LATITUDE - MILKY_WAY_LATITUDE;
    for (let i = 0; i < W; i++) {
      const l = ((i + 0.5) / W) * 360;
      const n1 = broad(l / 15, lat / 11 + 60);
      const n2 = mid(l / 6, lat / 5 + 90);
      const n3 = fine(l / 2.5, lat / 2.2 + 120);
      const n4 = grain(l, lat + 100);
      const b = lat + (n1 - 0.5) * 3 + (n2 - 0.5) * 2.4;
      const inner = gauss(arc(l, 0), 60);
      const width = 7 + 5 * gauss(arc(l, 0), 28);
      let light = (0.19 + 0.34 * inner + 0.05 * gauss(arc(l, 75), 45)) * (0.6 * gauss(b, width) + 0.4 * Math.exp(-Math.abs(b) / (width * 1.25)));
      let core = 0;
      for (const c of CLOUDS) {
        const v = patch(c, arc(l, c[0]) + (n2 - 0.5) * c[2] * 0.5, b - c[1]);
        light += v * 0.62;
        if (c[0] < 30 || c[0] > 330) core += v;
      }
      light *= 0.62 + 0.5 * n2 + 0.32 * n3;
      // Dust edges are ragged: shift where we look for it.
      const wl = l + (n2 - 0.5) * 8 + (n3 - 0.5) * 4;
      const wb = lat + (n1 - 0.5) * 2.5 + (n2 - 0.5) * 2.2 + (n3 - 0.5) * 1.8 + (n4 - 0.5) * 1.2;
      let dust = 0;
      for (const d of DUST) dust += patch(d, arc(wl, d[0]) / 1.1, (wb - d[1]) / 1.12);
      // It thins and breaks up into islands rather than ending at a line.
      dust = 0.84 * (1 - Math.exp(-1.15 * dust * (0.5 + 0.75 * n3 + 0.2 * n4)));
      const threads = clamp01((n3 * 0.6 + n4 * 0.4 - 0.55) * 4) * gauss(b, 7) * 0.4 * inner;
      light *= (1 - dust) * (1 - threads) * (0.93 + 0.14 * n4);
      for (const s of SMUDGES) light += 0.3 * patch(s, arc(l, s[0]) * Math.cos((s[1] * Math.PI) / 180) + (lat - s[1]) * 0.6, lat - s[1]);
      light *= 1 - clamp01((Math.abs(lat) - 30) / 11) ** 2;
      const warm = clamp01(core * 1.3 + dust * 0.4);
      const k = (j * W + i) * 4;
      data[k] = 255 * clamp01(Math.sqrt(light * (0.88 + 0.22 * warm)));
      data[k + 1] = 255 * clamp01(Math.sqrt(light * (0.93 - 0.02 * warm)));
      data[k + 2] = 255 * clamp01(Math.sqrt(light * (1.06 - 0.36 * warm)));
      data[k + 3] = 255;
    }
  }
  galaxy = new THREE.DataTexture(data, W, H);
  galaxy.wrapS = THREE.RepeatWrapping;
  galaxy.magFilter = galaxy.minFilter = THREE.LinearFilter;
  galaxy.needsUpdate = true;
  return galaxy;
}

const MOON = 192;
/** The dark lava plains. */
const MARIA: readonly Patch[] = [
  [-17, 34, 19, 16, 1], [18, 28, 11, 10, 1], [31, 9, 14, 11, 1], [59, 17, 7, 6, 1], [52, -6, 8, 13, 0.85], [35, -15, 6, 6, 0.8], [-16, -20, 12, 10, 0.8], [-39, -24, 7, 7, 0.95], [-56, 22, 13, 22, 0.85], [-46, -3, 16, 14, 0.75], [-31, 7, 13, 9, 0.6], [-22, -10, 9, 7, 0.6], [4, 13, 7, 5, 0.65], [-5, 57, 36, 3.5, 0.55], [30, 56, 14, 4, 0.4], [-2, 2, 6, 4, 0.4],
];
/** Young craters with bright rays: longitude, latitude, half-size, strength. Tycho comes first. */
const RAYED: ReadonlyArray<readonly [number, number, number, number]> = [[-11, -43, 3.2, 1], [-20, 10, 3.4, 0.55], [-38, 8, 2.2, 0.5], [-47, 24, 1.8, 0.6], [61, -9, 2.2, 0.35], [30, -11, 1.5, 0.25]];

let moon: THREE.DataTexture | null = null;

/** Brightness of the moon's near side as we see it: north up, Mare Crisium toward the right. */
export function moonTexture(): THREE.DataTexture {
  if (moon) return moon;
  const data = new Uint8Array(MOON * MOON * 4);
  const rough = periodic(64, 9);
  const rad = Math.PI / 180;
  const rays = RAYED.map(([lon, lat, size, k]) => ({ x: Math.cos(lat * rad) * Math.sin(lon * rad), y: Math.sin(lat * rad), z: Math.cos(lat * rad) * Math.cos(lon * rad), size, k }));
  for (let j = 0; j < MOON; j++) {
    for (let i = 0; i < MOON; i++) {
      const x = ((i + 0.5) / MOON) * 2 - 1;
      const y = ((j + 0.5) / MOON) * 2 - 1;
      const z = Math.sqrt(1 - Math.min(0.999, x * x + y * y));
      const n1 = rough(x * 5 + 20, y * 5 + 20);
      const n2 = rough(x * 13 + 40, y * 13 + 40);
      const n3 = rough(x * 34 + 90, y * 34 + 90);
      const lat = Math.asin(y) / rad + (n1 - 0.5) * 9 + (n2 - 0.5) * 6;
      const lon = Math.atan2(x, z) / rad + (n2 - 0.5) * 8 + (n1 - 0.5) * 8;
      let dark = 0;
      for (const [ml, mb, a, b, k] of MARIA) dark = Math.max(dark, k * smooth01((1.32 - Math.hypot((lon - ml) / a, (lat - mb) / b)) / 0.62));
      let v = 0.86 + 0.16 * (n2 - 0.5) + 0.14 * (n3 - 0.5) - dark * (0.5 + 0.12 * n2);
      for (const c of rays) {
        const d = Math.acos(Math.min(1, x * c.x + y * c.y + z * c.z)) / rad;
        const angle = Math.atan2(y - c.y, x - c.x);
        const streak = 0.5 + 0.5 * Math.sin(angle * 9 + c.x * 40) * Math.sin(angle * 5 + 1.3);
        v += c.k * (0.3 * Math.exp(-((d / c.size) ** 2)) + 0.17 * Math.exp(-d / (c.size * 5)) * (0.4 + streak));
      }
      data.set([255 * clamp01(v), 0, 0, 255], (j * MOON + i) * 4);
    }
  }
  moon = new THREE.DataTexture(data, MOON, MOON);
  moon.magFilter = THREE.LinearFilter;
  moon.minFilter = THREE.LinearMipmapLinearFilter;
  moon.generateMipmaps = true;
  moon.needsUpdate = true;
  return moon;
}
