/**
 * The ground the simulated forest grows on: how well each species does at every point, blended softly
 * between natural communities, and where no tree can stand.
 */
import { LAND_HALF, type Land } from './Land';
import { fbm, lerp, smoothstep } from './noise';
import { STAND_SPECIES } from './StandSpecies';
import type { HabitatId } from './types';

/** The cut-over reach is left bare for the player to restore. */
export const REACH_HALF = 99;
/** Ground steeper than this is ledge or cliff. */
export const MAX_SLOPE = 1.15;

export interface Bounds {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export const WHOLE_LAND: Bounds = { x0: -LAND_HALF, z0: -LAND_HALF, x1: LAND_HALF, z1: LAND_HALF };

/**
 * How readily each species becomes established in each community (rows follow STAND_SPECIES). Compiled from
 * the habitat descriptions in Silvics of North America and the community profiles of Sperduto & Kimball,
 * The Nature of New Hampshire (2011), for soil and moisture; light and history are simulated.
 *                sug  bch  ybi  pbi  rok  wok  chs  elm  hem  wpi  rsp  bfi  bsp  tam  sil
 */
const AFFINITY: Record<HabitatId, readonly number[]> = {
  hardwood:       [0.85, 1.2, 1.1, 1.4, 0.45, 0.16, 0.24, 0.1, 0.8, 0.14, 0.08, 0.04, 0, 0, 0.01],
  rich_cove:      [1.3, 0.45, 0.8, 0.12, 0.08, 0, 0.05, 2, 0.05, 0.02, 0, 0, 0, 0, 0.04],
  hemlock_ravine: [0.05, 0.14, 2.2, 0.15, 0.02, 0, 0.01, 0.02, 1.6, 0.07, 0.9, 0.12, 0, 0, 0],
  oak_ridge:      [0.04, 0.05, 0.03, 0.35, 1.4, 2.1, 0.55, 0, 0.05, 1, 0.06, 0, 0, 0, 0],
  spruce_fir:     [0.01, 0.01, 0.2, 1.2, 0, 0, 0, 0, 0.01, 0.02, 1.2, 1.5, 0.03, 0, 0],
  krummholz:      [0, 0, 0, 0.02, 0, 0, 0, 0, 0, 0, 0.03, 1.2, 1.5, 0, 0],
  alpine:         [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.6, 0, 0],
  bog:            [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.02, 0.03, 1.8, 1.4, 0],
  old_field:      [0.3, 0.02, 0.08, 1.4, 0.12, 0.03, 0.02, 0.08, 0.02, 1.2, 0.08, 0.03, 0, 0, 0],
  alder_bank:     [0.1, 0.03, 0.9, 0.15, 0.02, 0, 0.01, 1, 0.25, 0.03, 0.05, 0.08, 0, 0.03, 2.4],
  stream:         [0.1, 0.03, 0.9, 0.15, 0.02, 0, 0.01, 1, 0.25, 0.03, 0.05, 0.08, 0, 0.03, 2.4],
  meadow:         [0.4, 0.2, 0.5, 0.4, 0.3, 0.05, 0.1, 0.5, 0.2, 0.1, 0.05, 0.05, 0, 0, 0.8],
  beaver_pond:    [0.03, 0, 0.3, 0.1, 0, 0, 0, 0.8, 0.15, 0.06, 0.35, 0.4, 0.15, 0.6, 1.6],
  vernal_pool:    [0.15, 0.05, 1.1, 0.1, 0.03, 0, 0, 0.6, 0.35, 0.03, 0.05, 0.05, 0, 0, 1.6],
};

/** Growth rate and tree height on each community's soils, relative to a good upland site. */
const VIGOUR: Record<HabitatId, [growth: number, height: number]> = {
  hardwood: [0.86, 0.95],
  rich_cove: [1.15, 1.1],
  hemlock_ravine: [0.8, 1.02],
  oak_ridge: [0.66, 0.74],
  spruce_fir: [0.92, 0.78],
  krummholz: [0.13, 0.15],
  alpine: [0.06, 0.06],
  bog: [0.3, 0.5],
  old_field: [0.8, 0.72],
  alder_bank: [0.95, 0.95],
  stream: [0.95, 0.95],
  meadow: [0.9, 0.95],
  beaver_pond: [0.7, 0.85],
  vernal_pool: [0.8, 0.92],
};

const CELL = 4;

/** Three box passes: close to a Gaussian, with no grid pattern. */
export function blur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  let a: Float32Array = Float32Array.from(src);
  let b: Float32Array = new Float32Array(src.length);
  if (radius < 1) return a;
  for (let pass = 0; pass < 6; pass++) {
    const horizontal = pass % 2 === 0;
    const lines = horizontal ? h : w;
    const len = horizontal ? w : h;
    const step = horizontal ? 1 : w;
    for (let l = 0; l < lines; l++) {
      const start = horizontal ? l * w : l;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += a[start + Math.min(len - 1, Math.max(0, k)) * step];
      for (let i = 0; i < len; i++) {
        b[start + i * step] = sum / (radius * 2 + 1);
        sum += a[start + Math.min(len - 1, i + radius + 1) * step] - a[start + Math.max(0, i - radius) * step];
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

export class StandSite {
  readonly bounds: Bounds;
  readonly width: number;
  readonly depth: number;
  readonly land: Land;
  readonly habitats: HabitatId[];
  /** Ground height (m) at each node. */
  readonly ground: Float32Array;
  readonly growth: Float32Array;
  readonly stature: Float32Array;
  readonly affinity: Float32Array[];
  private readonly tricky: Uint8Array;
  private readonly streamDistance: (x: number, z: number) => number;

  constructor(land: Land, streamDistance: (x: number, z: number) => number, bounds: Bounds) {
    this.land = land;
    this.streamDistance = streamDistance;
    this.bounds = bounds;
    const w = (this.width = Math.ceil((bounds.x1 - bounds.x0) / CELL) + 1);
    const d = (this.depth = Math.ceil((bounds.z1 - bounds.z0) / CELL) + 1);
    const n = w * d;
    this.habitats = new Array(n);
    this.ground = new Float32Array(n);
    const raw = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const [x, z] = this.node(k);
      this.habitats[k] = land.habitatAt(x, z);
      this.ground[k] = land.height(x, z);
    }

    // Communities grade into each other over some tens of metres.
    const soften = (value: (h: HabitatId) => number, metres: number): Float32Array => {
      for (let k = 0; k < n; k++) raw[k] = value(this.habitats[k]);
      return blur(raw, w, d, Math.round(metres / CELL / 1.7));
    };
    this.growth = soften((h) => VIGOUR[h][0], 9);
    this.stature = soften((h) => VIGOUR[h][1], 9);
    const north = blur(this.ground, w, d, 3);
    this.affinity = STAND_SPECIES.map((sp, s) => {
      const field = soften((h) => AFFINITY[h][s], 22);
      const near = soften((h) => AFFINITY[h][s], 7);
      for (let k = 0; k < n; k++) {
        const [x, z] = this.node(k);
        // Wet and stony ground has sharper edges than the upland gradients.
        const sharp = SHARP.has(this.habitats[k]);
        const i = k % w;
        const j = (k - i) / w;
        const gz = (north[Math.min(d - 1, j + 1) * w + i] - north[Math.max(0, j - 1) * w + i]) / (2 * CELL);
        const patch = Math.exp((fbm(x * 0.011 + s * 13.7, z * 0.011 - s * 5.1) - 0.47) * 3.2);
        const mixed = sharp ? lerp(near[k], AFFINITY[this.habitats[k]][s], 0.7) : lerp(field[k], near[k], 0.35);
        field[k] = mixed * climate(sp.id, this.ground[k], Math.max(-1, Math.min(1, gz * 4))) * patch;
      }
      return field;
    });
    // The highest woods are progressively shorter.
    for (let k = 0; k < n; k++) {
      const h = this.ground[k];
      if (this.habitats[k] === 'spruce_fir') this.stature[k] *= lerp(1.12, 0.62, smoothstep(105, 200, h));
      if (this.habitats[k] === 'krummholz') this.stature[k] *= lerp(1.35, 0.6, smoothstep(198, 226, h));
    }

    // Exact water and slope tests are slow, so note where they could matter.
    this.tricky = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const i = k % w;
      const j = (k - i) / w;
      const [x, z] = this.node(k);
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const ii = Math.min(w - 1, Math.max(0, i + a));
          const jj = Math.min(d - 1, Math.max(0, j + b));
          const o = jj * w + ii;
          if (Math.abs(this.ground[o] - this.ground[k]) > CELL * 0.55 || WET.has(this.habitats[o])) this.tricky[k] = 1;
        }
      }
      if (streamDistance(x, z) < 12) this.tricky[k] = 1;
    }
  }

  node(k: number): [number, number] {
    const i = k % this.width;
    return [this.bounds.x0 + i * CELL, this.bounds.z0 + ((k - i) / this.width) * CELL];
  }

  contains(x: number, z: number): boolean {
    const b = this.bounds;
    return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
  }

  sample(field: Float32Array, x: number, z: number): number {
    const fx = Math.max(0, Math.min(this.width - 1.001, (x - this.bounds.x0) / CELL));
    const fz = Math.max(0, Math.min(this.depth - 1.001, (z - this.bounds.z0) / CELL));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const k = j * this.width + i;
    const w = this.width;
    return (field[k] * (1 - tx) + field[k + 1] * tx) * (1 - tz) + (field[k + w] * (1 - tx) + field[k + w + 1] * tx) * tz;
  }

  nearest(x: number, z: number): number {
    const i = Math.max(0, Math.min(this.width - 1, Math.round((x - this.bounds.x0) / CELL)));
    const j = Math.max(0, Math.min(this.depth - 1, Math.round((z - this.bounds.z0) / CELL)));
    return j * this.width + i;
  }

  /** Builds a field from a function of position. */
  field(f: (x: number, z: number, k: number) => number): Float32Array {
    const out = new Float32Array(this.width * this.depth);
    for (let k = 0; k < out.length; k++) {
      const [x, z] = this.node(k);
      out[k] = f(x, z, k);
    }
    return out;
  }

  /** Share of each point's surroundings that belongs to a community. */
  communityMask(ids: readonly HabitatId[], metres: number): Float32Array {
    return blur(this.field((_x, _z, k) => (ids.includes(this.habitats[k]) ? 1 : 0)), this.width, this.depth, Math.round(metres / CELL / 1.7));
  }

  /** Downhill direction and steepness. */
  downhill(x: number, z: number): [number, number] {
    const e = 5;
    return [
      -(this.sample(this.ground, x + e, z) - this.sample(this.ground, x - e, z)) / (2 * e),
      -(this.sample(this.ground, x, z + e) - this.sample(this.ground, x, z - e)) / (2 * e),
    ];
  }

  /** Can a tree root here? Before the beavers returned, the pond was wet woods along the stream. */
  canRoot(x: number, z: number, beforePond = false): boolean {
    if (!this.contains(x, z)) return false;
    const k = this.nearest(x, z);
    if (!this.tricky[k]) return this.habitats[k] !== 'alpine';
    const habitat = this.land.habitatAt(x, z);
    if (habitat === 'alpine' || habitat === 'stream') return false;
    if (this.streamDistance(x, z) < 3.2) return false;
    if (this.land.waterAt(x, z) !== null) return beforePond && habitat === 'beaver_pond';
    return slopeAt(this.land, x, z) <= MAX_SLOPE;
  }
}

const SHARP = new Set<HabitatId>(['bog', 'beaver_pond', 'vernal_pool', 'krummholz', 'alpine', 'alder_bank', 'stream', 'old_field']);
const WET = new Set<HabitatId>(['stream', 'bog', 'beaver_pond', 'vernal_pool', 'alpine']);

export function slopeAt(land: Land, x: number, z: number): number {
  const e = 1.5;
  return Math.hypot((land.height(x + e, z) - land.height(x - e, z)) / (2 * e), (land.height(x, z + e) - land.height(x, z - e)) / (2 * e));
}

/**
 * Climate over height (compressed metres: 100 is about 800 m on the altimeter) and northness. Hardwoods give
 * way to spruce and fir at about 750 – 850 m in the White Mountains (Bormann & Likens 1979).
 */
function climate(id: string, h: number, north: number): number {
  const warm = (1 - smoothstep(30, 95, h)) * (1 - 0.45 * Math.max(0, north)) + 0.35 * Math.max(0, -north);
  switch (id) {
    case 'northern_red_oak': case 'white_oak': case 'american_chestnut': return 0.12 + 1.5 * warm + 0.9 * smoothstep(60, 80, h) * (1 - smoothstep(110, 130, h)) * Math.max(0, 0.5 - north);
    case 'eastern_white_pine': return 0.3 + warm;
    case 'american_elm': case 'silver_maple': return 1 - smoothstep(40, 90, h);
    case 'sugar_maple': return 1 - 0.95 * smoothstep(80, 116, h);
    case 'american_beech': return (1 + 0.3 * Math.max(0, north)) * (1 - 0.95 * smoothstep(86, 118, h));
    case 'eastern_hemlock': return (1 + 0.9 * Math.max(0, north)) * (1 - 0.9 * smoothstep(60, 105, h));
    case 'yellow_birch': return (0.6 + 0.8 * smoothstep(20, 95, h)) * (1 - 0.9 * smoothstep(118, 150, h));
    case 'paper_birch': return (0.7 + 0.6 * smoothstep(40, 110, h) + 0.4 * Math.max(0, north)) * (1 - 0.85 * smoothstep(165, 200, h));
    case 'red_spruce': return (0.35 + 5 * smoothstep(72, 104, h)) * (1 - 0.85 * smoothstep(165, 205, h)) / (1 + 4 * smoothstep(104, 112, h));
    case 'balsam_fir': return (0.4 + 5 * smoothstep(86, 112, h)) / (1 + 3.6 * smoothstep(108, 118, h)) * (0.75 + 0.7 * smoothstep(130, 195, h));
    default: return 1;
  }
}
