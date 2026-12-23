/**
 * What lies on the ground at every point: leaf litter, needle duff, moss, turf, mud, bare granite. Chosen from the
 * natural community, the trees overhead, the slope and the water nearby. No rendering here, so it can be tested.
 */
import { CELLAR, DAM_Z, type Land } from './Land';
import { clamp01, fbm, lerp, smoothstep } from './noise';
import type { HabitatId } from './types';

/** Covers the land can wear, in the order of the texture array's layers. Snow and char are laid on top by the renderer. */
export const COVERS = [
  'hardwood_litter', 'needle_duff', 'feather_moss', 'sphagnum', 'meadow_turf', 'alpine_turf', 'farm_soil', 'stream_gravel',
  'wet_mud', 'granite', 'fieldstone',
] as const;
export type CoverId = (typeof COVERS)[number];
export const COVER_COUNT = COVERS.length;
const ID = Object.fromEntries(COVERS.map((id, i) => [id, i])) as Record<CoverId, number>;

export interface GroundPoint {
  /** Weight of each cover, in COVERS order. They need not add up to one. */
  weights: Float32Array;
  /** Colour multiplier, 1 = as the texture was painted. */
  tint: [number, number, number];
  /** 0 dry – 1 soaked. */
  wet: number;
  /** Shade of evergreen crowns, and of crowns that are bare in winter, 0 – 1. */
  evergreen: number;
  deciduous: number;
  /** Slow natural variation, 0 – 1. */
  drift: number;
}

export const groundPoint = (): GroundPoint => ({ weights: new Float32Array(COVER_COUNT), tint: [1, 1, 1], wet: 0, evergreen: 0, deciduous: 0, drift: 0.5 });

const EVERGREENS = new Set(['eastern_hemlock', 'red_spruce', 'black_spruce', 'balsam_fir', 'white_pine', 'eastern_white_pine']);
const CELL = 4;

/** Leaf cover overhead, on a coarse grid: a tree drops its litter where its crown hangs. */
export class CanopyMap {
  private readonly half: number;
  private readonly n: number;
  private readonly data: [Float32Array, Float32Array];

  constructor(trees: Iterable<{ id: string; x: number; z: number; scale: number }>, half: number) {
    this.half = half;
    this.n = Math.ceil((half * 2) / CELL) + 1;
    this.data = [new Float32Array(this.n * this.n), new Float32Array(this.n * this.n)];
    for (const t of trees) {
      const grid = this.data[EVERGREENS.has(t.id) ? 0 : 1];
      const reach = 2.2 + 3.2 * t.scale;
      const fx = (t.x + half) / CELL;
      const fz = (t.z + half) / CELL;
      const r = reach / CELL;
      for (let j = Math.max(0, Math.ceil(fz - r)); j <= Math.min(this.n - 1, fz + r); j++) {
        for (let i = Math.max(0, Math.ceil(fx - r)); i <= Math.min(this.n - 1, fx + r); i++) {
          const d = Math.hypot(i - fx, j - fz) / r;
          if (d < 1) grid[j * this.n + i] += (1 - d * d) * Math.min(1, 0.25 + t.scale);
        }
      }
    }
  }

  /** Evergreen and deciduous cover over a point, each 0 – 1. */
  at(x: number, z: number): [number, number] {
    const fx = Math.min(this.n - 1.001, Math.max(0, (x + this.half) / CELL));
    const fz = Math.min(this.n - 1.001, Math.max(0, (z + this.half) / CELL));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const k = j * this.n + i;
    const read = (g: Float32Array) => clamp01(lerp(lerp(g[k], g[k + 1], fx - i), lerp(g[k + this.n], g[k + this.n + 1], fx - i), fz - j));
    return [read(this.data[0]), read(this.data[1])];
  }
}

type Recipe = Partial<Record<CoverId, number>>;
/** The floor of each community, before trees, slope and water have their say. */
const FLOOR: Record<HabitatId, Recipe> = {
  stream: { stream_gravel: 1, wet_mud: 0.15 },
  alder_bank: { meadow_turf: 0.6, hardwood_litter: 0.42, wet_mud: 0.36, feather_moss: 0.15 },
  meadow: { meadow_turf: 1 },
  old_field: { meadow_turf: 1, feather_moss: 0.12 },
  hardwood: { hardwood_litter: 1, feather_moss: 0.16, farm_soil: 0.08 },
  rich_cove: { hardwood_litter: 0.95, feather_moss: 0.34, farm_soil: 0.2 },
  hemlock_ravine: { needle_duff: 0.95, hardwood_litter: 0.15, feather_moss: 0.46 },
  oak_ridge: { hardwood_litter: 1, meadow_turf: 0.2, feather_moss: 0.14 },
  spruce_fir: { needle_duff: 0.85, feather_moss: 0.6, sphagnum: 0.1 },
  krummholz: { needle_duff: 0.5, alpine_turf: 0.55, feather_moss: 0.42 },
  alpine: { alpine_turf: 1, feather_moss: 0.12 },
  bog: { sphagnum: 1, needle_duff: 0.08 },
  beaver_pond: { meadow_turf: 0.8, wet_mud: 0.42 },
  vernal_pool: { hardwood_litter: 0.75, wet_mud: 0.45, feather_moss: 0.1 },
};
/** Communities whose floor is made by the trees that stand on it, rather than by what grows in the open. */
const WOODED = new Set<HabitatId>(['hardwood', 'rich_cove', 'hemlock_ravine', 'oak_ridge', 'spruce_fir', 'vernal_pool']);
/** Standing damp of each community, 0 – 1. */
const DAMP: Partial<Record<HabitatId, number>> = { alder_bank: 0.25, hemlock_ravine: 0.15, bog: 0.35, beaver_pond: 0.4, vernal_pool: 0.4, spruce_fir: 0.08 };

export class GroundCover {
  private readonly land: Land;
  private readonly canopy: CanopyMap | null;

  constructor(land: Land, canopy: CanopyMap | null = null) {
    this.land = land;
    this.canopy = canopy;
  }

  /** Cover of wild ground. `y` is the ground's height and `flat` its normal's upward part (1 = level). */
  at(x: number, z: number, y: number, flat: number, out: GroundPoint): GroundPoint {
    const { land } = this;
    // Sampling through noise frays the borders between communities.
    const jx = (fbm(x * 0.21, z * 0.21) - 0.47) * 16;
    const jz = (fbm(x * 0.21 + 50, z * 0.21) - 0.47) * 16;
    const habitat = land.habitatAt(x + jx, z + jz);
    const n = fbm(x * 0.09, z * 0.09);
    const w = out.weights.fill(0);
    const floor = FLOOR[habitat];
    for (const id in floor) w[ID[id as CoverId]] = floor[id as CoverId]!;

    const [ever, decid] = this.canopy?.at(x, z) ?? (WOODED.has(habitat) ? [habitat === 'spruce_fir' || habitat === 'hemlock_ravine' ? 1 : 0, habitat === 'spruce_fir' ? 0 : 1] : [0, 0]);
    const shade = clamp01(ever + decid);
    if (WOODED.has(habitat)) {
      // Whoever hangs overhead decides between leaves and needles.
      const needles = ever / Math.max(0.15, ever + decid);
      const fallen = w[ID.hardwood_litter] + w[ID.needle_duff];
      const share = shade > 0.05 ? lerp(w[ID.needle_duff] / fallen, needles, 0.8) : w[ID.needle_duff] / fallen;
      w[ID.needle_duff] = fallen * share;
      w[ID.hardwood_litter] = fallen * (1 - share);
      w[ID.feather_moss] *= 0.75 + 0.6 * share;
    } else if (habitat !== 'stream' && shade > 0) {
      // Trees in the open shade the turf out and lay their own litter beneath them.
      const open = habitat === 'bog' ? 0.35 : 0.8;
      for (const id of ['meadow_turf', 'alpine_turf', 'sphagnum'] as const) w[ID[id]] *= 1 - shade * open;
      w[ID.needle_duff] += ever * open * 1.05;
      w[ID.hardwood_litter] += decid * open * 0.95;
    }

    // Steep ground sheds its soil; ridges and the summit wear through to bedrock.
    let rock = 1 - smoothstep(0.68, 0.84, flat);
    if (habitat === 'alpine') rock = Math.max(rock, smoothstep(0.44, 0.6, n));
    if (habitat === 'krummholz' || habitat === 'oak_ridge') rock = Math.max(rock, smoothstep(0.6, 0.72, n) * 0.8);
    if (rock > 0) {
      for (let i = 0; i < COVER_COUNT; i++) w[i] *= 1 - rock * (i === ID.feather_moss ? 0.5 : 0.95);
      const weathered = habitat === 'hemlock_ravine' || habitat === 'rich_cove' ? 0.75 : 0.25;
      w[ID.granite] = rock * (1 - weathered) * 1.1;
      w[ID.fieldstone] = rock * weathered * 1.1;
    }

    // A century of leaves lies in the cellar, on earth and moss.
    const cellar = smoothstep(0.1, 0.5, land.cellarAt(CELLAR.x + (x - CELLAR.x) * 0.92, CELLAR.z + (z - CELLAR.z) * 0.92));
    if (cellar > 0) {
      for (let i = 0; i < COVER_COUNT; i++) w[i] *= 1 - cellar;
      w[ID.hardwood_litter] += cellar;
      w[ID.farm_soil] += cellar * 0.45;
      w[ID.feather_moss] += cellar * 0.3;
    }

    let wet = DAMP[habitat] ?? 0;
    // Where trees once tore the ground up, leaves and wet gather in the hollows and moss takes the humps.
    const relief = land.relief(x, z);
    if (relief > 0.12) {
      const hump = smoothstep(0.12, 0.4, relief) * 0.85;
      for (let i = 0; i < COVER_COUNT; i++) w[i] *= 1 - hump;
      w[ID.feather_moss] += hump;
    } else if (relief < -0.1) {
      const hollow = smoothstep(0.1, 0.4, -relief);
      w[ID.feather_moss] *= 1 - hollow;
      w[ID.meadow_turf] *= 1 - hollow * 0.85;
      w[ID.hardwood_litter] += hollow * 0.8;
      wet = Math.max(wet, hollow * 0.75);
    }
    // The dam is mud and rotted sticks, and the brook's old bed behind it is silt; the meadow under it stays sodden.
    let brook = land.streamAt(x, z);
    if (z > DAM_Z - 14 && z < DAM_Z + 20) {
      const { below, along } = land.damAt(x, z);
      if (Math.abs(along) < 34) {
        const bank = smoothstep(-2.6, -0.8, below) * (1 - smoothstep(1.2, 3, below));
        for (let i = 0; i < COVER_COUNT; i++) w[i] *= 1 - bank;
        if (below < 2.2) brook = Infinity;
        w[ID.wet_mud] += bank + 0.4 * smoothstep(0.5, 2, below) * (1 - smoothstep(3, 9, below));
        wet = Math.max(wet, bank * 0.6, 0.7 * smoothstep(0.5, 2, below) * (1 - smoothstep(8, 20, below)));
      }
    }
    for (const pool of land.waters) {
      if (((x - pool.x) / pool.rx) ** 2 + ((z - pool.z) / pool.rz) ** 2 > 3.6) continue;
      const above = y - pool.level;
      const shore = 1 - smoothstep(0.05, 0.5, above);
      if (shore <= 0) continue;
      const bed = pool.id === 'tarn' ? ID.stream_gravel : ID.wet_mud;
      const dry = pool.id === 'bog_pool' ? 0.45 : 0.85;
      for (let i = 0; i < COVER_COUNT; i++) if (i !== bed) w[i] *= 1 - shore * dry;
      w[bed] += shore;
      // The vernal pool's bed is drowned leaves.
      if (pool.id === 'vernal_pool') w[ID.hardwood_litter] += shore * 0.7;
      wet = Math.max(wet, shore);
    }
    out.wet = streamEdge(brook, w, wet);

    const light = 0.88 + n * 0.26;
    out.tint[0] = out.tint[1] = out.tint[2] = light;
    out.evergreen = ever;
    out.deciduous = decid;
    out.drift = clamp01((n - 0.47) * 1.6 + 0.5);
    return out;
  }
}

/** Lays the brook's gravel bed and muddy margin, `d` metres from its centreline. Returns the wetness. */
export function streamEdge(d: number, w: Float32Array, wet: number): number {
  if (d > 6) return wet;
  const bed = 1 - smoothstep(2, 3.3, d);
  const margin = (1 - smoothstep(3.1, 6, d)) * (1 - bed);
  for (let i = 0; i < COVER_COUNT; i++) w[i] *= 1 - Math.max(bed, margin * 0.5);
  w[ID.stream_gravel] += bed + margin * 0.18;
  w[ID.wet_mud] += margin * 0.62;
  return Math.max(wet, bed, margin * 0.85);
}

/** Wears a point down to bare, trodden earth: `amount` 0 – 1. */
export function trample(w: Float32Array, amount: number): void {
  for (let i = 0; i < COVER_COUNT; i++) w[i] *= 1 - amount;
  w[ID.farm_soil] += amount;
}

/** State of one tile of the restorable reach, as far as its surface shows it. */
export interface ReachSurface {
  grass: number;
  moisture: number;
  organic: number;
  invasive: number;
  stream: boolean;
}

/** Cover of a reach tile: turf closes over raw soil as it heals; wet, bare ground is mud. */
export function reachCover(s: ReachSurface, w: Float32Array): void {
  w.fill(0);
  if (s.stream) {
    w[ID.stream_gravel] = 1;
    return;
  }
  const turf = clamp01(s.grass * 1.6) * (1 - s.invasive * 0.5);
  const mud = (1 - turf) * smoothstep(0.55, 0.9, s.moisture);
  w[ID.meadow_turf] = turf;
  w[ID.wet_mud] = mud;
  w[ID.farm_soil] = Math.max(0.06, 1 - turf - mud);
  w[ID.hardwood_litter] = s.invasive * 0.4 + s.organic * 0.12;
}

/** Blends two points of ground. */
export function mixGround(a: GroundPoint, b: GroundPoint, t: number, out: GroundPoint): GroundPoint {
  for (let i = 0; i < COVER_COUNT; i++) out.weights[i] = lerp(a.weights[i], b.weights[i], t);
  for (let k = 0; k < 3; k++) out.tint[k] = lerp(a.tint[k], b.tint[k], t);
  out.wet = lerp(a.wet, b.wet, t);
  out.evergreen = lerp(a.evergreen, b.evergreen, t);
  out.deciduous = lerp(a.deciduous, b.deciduous, t);
  out.drift = lerp(a.drift, b.drift, t);
  return out;
}

/** Ground at the middle of a grid square, from its four corners. */
export function gridGround(corner: (i: number, j: number) => GroundPoint, fx: number, fz: number, out: GroundPoint): GroundPoint {
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  mixGround(corner(i, j), corner(i + 1, j), fx - i, out);
  const low = mixGround(corner(i, j + 1), corner(i + 1, j + 1), fx - i, groundPoint());
  return mixGround(out, low, fz - j, out);
}
