/**
 * The shape of the whole watershed and what grows where: one continuous piece of northern New England,
 * from an alpine summit through spruce and hardwoods to a stream, a beaver pond and a kettle bog.
 * Pure functions of position, shared by rendering, walking, placement and tests.
 *
 * Distances are true metres. Heights are compressed so a mountain fits in a walk: one metre here
 * stands for VERTICAL_SCALE metres on the altimeter, which is what sets the vegetation zones.
 */
import type { Season } from '../sim/Types';
import { clamp01, fbm, hash2, lerp, smoothstep } from './noise';
import type { HabitatId } from './types';

/** Half-width (m) of the walkable world. */
export const WORLD_HALF = 760;
/** Half-width (m) of the ground that has terrain and trees. */
export const LAND_HALF = 800;

export const BASE_ELEVATION_M = 300;
export const VERTICAL_SCALE = 5;

/** Z of the waterfall lip, just upstream of the restorable reach. */
export const FALL_Z = -122;
const FALL_HEIGHT = 7;
const WATER_BELOW_GRADE = 0.55;

/** The beaver dam crosses the valley here and floods the stream behind it. */
export const DAM_Z = 470;
const DAM_HEAD = 1.35;

/** Zone boundaries, as compressed height (m). */
const SPRUCE_LINE = 105;
const KRUMMHOLZ_LINE = 203;
const ALPINE_LINE = 224;

export type PlaceId =
  | 'reach' | 'falls' | 'ravine' | 'farm' | 'sugarbush' | 'vernal' | 'blowdown' | 'cove' | 'bog' | 'beaver' | 'erratic'
  | 'ridge' | 'talus' | 'spruce' | 'summit';

export interface Place {
  id: PlaceId;
  name: string;
  x: number;
  z: number;
  /** Radius (m) within which the player has arrived. */
  radius: number;
}

/** Elevation of the valley floor along the channel, stepping up at the falls and steepening above them. */
export function valleyGrade(z: number): number {
  return -z * 0.02 + FALL_HEIGHT * (1 - smoothstep(FALL_Z - 1.5, FALL_Z + 1.5, z)) + Math.max(0, -160 - z) * 0.05;
}

const POND_LEVEL = valleyGrade(DAM_Z) - WATER_BELOW_GRADE + DAM_HEAD;

/** Water surface of the stream, backed up level behind the beaver dam. */
export function streamLevel(z: number): number {
  const natural = valleyGrade(z) - WATER_BELOW_GRADE;
  return z <= DAM_Z ? Math.max(natural, POND_LEVEL) : natural;
}

export interface WaterBody {
  id: 'beaver_pond' | 'bog_pool' | 'vernal_pool' | 'tarn';
  x: number;
  z: number;
  /** Half-axes (m) of its outline before the shoreline wobble. */
  rx: number;
  rz: number;
  level: number;
  depth: number;
}

/** The dam's crest stands this far (m) above the water it holds, and the wet meadow below lies this far under it. */
const DAM_FREEBOARD = 0.62;
const DAM_DROP = 1.1;
const DAM_HALF = 33;

const FARM = { x: 320, z: 170, level: 27 };
/**
 * The cellar of the vanished farmhouse, squared to the compass: half its width and breadth inside the walls, how deep it
 * still is, and the steps that led down into it from the south.
 */
export const CELLAR = { x: FARM.x - 14, z: FARM.z - 26, ax: 2.8, az: 2.3, depth: 1.55, steps: { x: 1.45, half: 0.6, run: 2.3 } };
/** Pasture and woodlot over the farm's east wall, where no plough ever went. */
const UNPLOUGHED = { x0: FARM.x + 53, x1: FARM.x + 104, z0: FARM.z - 34, z1: FARM.z + 70 };

/** Ground too finely shaped for the ordinary grid, and the spacing (m) it needs. Edges lie on even metres. */
export const FINE_GROUND: ReadonlyArray<{ x0: number; z0: number; x1: number; z1: number; dx: number; dz: number }> = [
  { x0: CELLAR.x - 6, z0: CELLAR.z - 6, x1: CELLAR.x + 6, z1: CELLAR.z + 8, dx: 0.25, dz: 0.25 },
  { x0: -32, z0: DAM_Z - 12, x1: 40, z1: DAM_Z + 6, dx: 1, dz: 0.5 },
  { x0: UNPLOUGHED.x0 - 1, z0: UNPLOUGHED.z0 + 28, x1: UNPLOUGHED.x0 + 25, z1: UNPLOUGHED.z0 + 84, dx: 1, dz: 1 },
];

const BOG = { x: -380, z: 360, level: 44 };
const SUMMIT = { x: -520, z: -500, height: 140, spread: 190 };
const RIDGE = { x: 480, z: -330 };
const COVE = { x: -240, z: 90 };
const BLOWDOWN = { x: -250, z: -120, radius: 75 };
const VERNAL = { x: 205, z: -20 };
const CLIFF_X = 405;

export class Land {
  readonly places: readonly Place[];
  readonly waters: readonly WaterBody[];
  /** 0 – 1 fill of the vernal pool: brim-full after snowmelt, dry by late summer. */
  vernalFill = 1;
  private readonly axisX: (z: number) => number;
  private readonly streamDistance: (x: number, z: number) => number;
  private readonly fallsX: number;
  /** Small basins on sloping ground, eased level so their pools lie in a bowl rather than a pit. */
  private readonly basins: Array<{ x: number; z: number; level: number; inner: number; outer: number }> = [];

  /**
   * @param axisX stream x at a given z
   * @param streamDistance metres to the stream centreline
   */
  constructor(axisX: (z: number) => number, streamDistance: (x: number, z: number) => number) {
    this.axisX = axisX;
    this.streamDistance = streamDistance;
    this.fallsX = axisX(FALL_Z);
    const tarn = { x: SUMMIT.x + 62, z: SUMMIT.z + 58 };
    this.basins.push(
      { ...VERNAL, level: this.hills(VERNAL.x, VERNAL.z), inner: 17, outer: 52 },
      { ...tarn, level: this.hills(tarn.x, tarn.z), inner: 22, outer: 60 },
    );
    const vernalLevel = this.hills(VERNAL.x, VERNAL.z) - 0.3;
    this.waters = [
      { id: 'beaver_pond', x: axisX(DAM_Z - 34), z: DAM_Z - 36, rx: 40, rz: 37, level: POND_LEVEL, depth: 1.5 },
      { id: 'bog_pool', x: BOG.x, z: BOG.z, rx: 24, rz: 19, level: BOG.level - 0.12, depth: 2 },
      { id: 'vernal_pool', x: VERNAL.x, z: VERNAL.z, rx: 10, rz: 7.5, level: vernalLevel, depth: 0.7 },
      { id: 'tarn', ...tarn, rx: 15, rz: 10, level: this.hills(tarn.x, tarn.z) - 0.5, depth: 1.2 },
    ];
    this.places = [
      { id: 'reach', name: 'The Cut-Over Reach', x: axisX(0), z: 0, radius: 70 },
      { id: 'falls', name: 'Headwater Falls', x: this.fallsX, z: FALL_Z + 6, radius: 22 },
      { id: 'ravine', name: 'Hemlock Ravine', x: axisX(-250), z: -250, radius: 45 },
      { id: 'farm', name: 'The Old Farm', x: FARM.x, z: FARM.z, radius: 80 },
      { id: 'sugarbush', name: 'The Sugarbush', x: 255, z: -95, radius: 55 },
      { id: 'vernal', name: 'The Vanishing Pool', x: VERNAL.x, z: VERNAL.z, radius: 22 },
      { id: 'blowdown', name: 'The Tumbled Slope', x: BLOWDOWN.x, z: BLOWDOWN.z, radius: 60 },
      { id: 'cove', name: 'The Rich Cove', x: COVE.x, z: COVE.z, radius: 55 },
      { id: 'bog', name: 'Kettle Bog', x: BOG.x, z: BOG.z, radius: 75 },
      { id: 'beaver', name: 'Beaver Meadow', x: axisX(DAM_Z - 34), z: DAM_Z - 36, radius: 62 },
      { id: 'erratic', name: "The Traveller's Stone", x: 130, z: 262, radius: 45 },
      { id: 'ridge', name: 'Oak Ridge', x: RIDGE.x, z: RIDGE.z, radius: 85 },
      { id: 'talus', name: 'The Rockfall', x: CLIFF_X - 14, z: -285, radius: 28 },
      { id: 'spruce', name: 'The Dark Woods', x: -375, z: -325, radius: 65 },
      { id: 'summit', name: 'Bald Summit', x: SUMMIT.x, z: SUMMIT.z, radius: 140 },
    ];
  }

  place(id: PlaceId): Place {
    return this.places.find((p) => p.id === id)!;
  }

  /** The place the player is standing in, if any. */
  placeAt(x: number, z: number): Place | null {
    let best: Place | null = null;
    let bestR = 1;
    for (const p of this.places) {
      const r = Math.hypot(x - p.x, z - p.z) / p.radius;
      if (r < bestR) {
        bestR = r;
        best = p;
      }
    }
    return best;
  }

  /** Valley floor away from the channel: the falls' lip curves back and softens with distance. */
  private floorGrade(x: number, z: number): number {
    const off = Math.abs(x - this.fallsX);
    const lip = FALL_Z - off * 0.35 + (fbm(x * 0.05, 3.7) - fbm(this.fallsX * 0.05, 3.7)) * 10;
    const width = 1.5 + Math.min(5, off * 0.15);
    return -z * 0.02 + FALL_HEIGHT * (1 - smoothstep(lip - width, lip + width, z)) + Math.max(0, -160 - z) * 0.05;
  }

  /** Hills and mountains, without the channel or ponds. */
  private hills(x: number, z: number): number {
    const side = x - this.axisX(z);
    const ax = Math.abs(side);
    // The west side climbs to the mountain; the east side is lower farm and oak country.
    const reach = clamp01((ax - 55) / 465);
    let h = this.floorGrade(x, z) + (side < 0 ? 95 : 52) * reach * reach * (3 - 2 * reach);
    const open = smoothstep(70, 260, ax);
    h += (fbm(x * 0.0042 + 9, z * 0.0042 - 4) - 0.47) * 40 * open;
    h += (fbm(x * 0.016, z * 0.016) - 0.47) * lerp(4.5, 9, open) * smoothstep(8, 40, ax);

    // Above the falls the stream has cut a ravine.
    const gorge = smoothstep(FALL_Z - 6, FALL_Z - 40, z) * (1 - smoothstep(-400, -520, z));
    if (gorge > 0) h += 24 * gorge * smoothstep(9, 62, ax) * (1 - smoothstep(120, 300, ax));

    const sx = x - SUMMIT.x;
    const sz = z - SUMMIT.z;
    h += SUMMIT.height * Math.exp(-(sx * sx + sz * sz) / (2 * SUMMIT.spread * SUMMIT.spread));

    // Oak ridge: a long low back with a west-facing cliff.
    const rx = (x - RIDGE.x) / 120;
    const rz = (z - RIDGE.z) / 230;
    h += 26 * Math.exp(-(rx * rx + rz * rz));
    const along = Math.exp(-(((z + 285) / 62) ** 4));
    if (along > 0.01) {
      const face = CLIFF_X + (fbm(z * 0.05, 1.3) - 0.47) * 16;
      h += 9 * along * (smoothstep(face - 3, face + 3, x) - smoothstep(face, face + 90, x));
    }

    h = this.level(h, x, z, FARM.x, FARM.z, FARM.level + (x - FARM.x) * 0.03 - (z - FARM.z) * 0.02, 85, 190);
    h = this.level(h, x, z, BOG.x, BOG.z, BOG.level, 78, 185);
    for (const b of this.basins) {
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < b.outer) h = lerp(b.level, h, smoothstep(b.inner, b.outer, d));
    }
    return h + this.tipUps(x, z) + this.oldPits(x, z);
  }

  private level(h: number, x: number, z: number, cx: number, cz: number, target: number, inner: number, outer: number): number {
    const raw = Math.hypot(x - cx, z - cz);
    if (raw > outer + 18) return h;
    const d = raw + (fbm(x * 0.02, z * 0.02) - 0.47) * 36;
    return d > outer ? h : lerp(target, h, smoothstep(inner, outer, d));
  }

  /**
   * Pillows and cradles. The hurricane of 1938 blew from the southeast, so each tree fell northwest: its
   * roots tore a pit (cradle) and dropped the soil on the northwest side of it (pillow).
   */
  private tipUps(x: number, z: number): number {
    const r = Math.hypot(x - BLOWDOWN.x, z - BLOWDOWN.z);
    if (r > BLOWDOWN.radius) return 0;
    const fade = 1 - smoothstep(BLOWDOWN.radius * 0.6, BLOWDOWN.radius, r);
    const cell = 9;
    const ci = Math.floor(x / cell);
    const cj = Math.floor(z / cell);
    let h = 0;
    for (let j = cj - 1; j <= cj + 1; j++) {
      for (let i = ci - 1; i <= ci + 1; i++) {
        if (hash2(i + 0.5, j - 7.5) < 0.3) continue;
        const px = (i + 0.2 + hash2(i, j) * 0.6) * cell;
        const pz = (j + 0.2 + hash2(j + 3, i) * 0.6) * cell;
        const dx = x - px;
        const dz = z - pz;
        h -= 0.68 * Math.exp(-(dx * dx + dz * dz) / 3.2);
        const mx = dx + 1.75;
        const mz = dz + 1.75;
        h += 0.85 * Math.exp(-(mx * mx + mz * mz) / 3.4);
      }
    }
    return h * fade;
  }

  /**
   * Humps and hollows left by centuries of single falls, each its own way, worn down by hooves and never ploughed.
   */
  private oldPits(x: number, z: number): number {
    const { x0, x1, z0, z1 } = UNPLOUGHED;
    if (x < x0 || x > x1 || z < z0 || z > z1) return 0;
    const fade = smoothstep(x0, x0 + 2.5, x) * (1 - smoothstep(x1 - 16, x1, x)) * smoothstep(z0, z0 + 12, z) * (1 - smoothstep(z1 - 12, z1, z));
    const cell = 7.4;
    const ci = Math.floor(x / cell);
    const cj = Math.floor(z / cell);
    let h = 0;
    for (let j = cj - 1; j <= cj + 1; j++) {
      for (let i = ci - 1; i <= ci + 1; i++) {
        if (hash2(i + 11.5, j + 4.5) < 0.1) continue;
        const px = x - (i + 0.15 + hash2(i + 3, j) * 0.7) * cell;
        const pz = z - (j + 0.15 + hash2(j, i + 9) * 0.7) * cell;
        const a = hash2(i - 5, j + 2) * 6.283;
        const size = 0.7 + hash2(i + 1, j + 8) * 0.6;
        h -= 0.55 * size * Math.exp(-(px * px + pz * pz) / (4 * size));
        const mx = px - Math.cos(a) * 2.7 * size;
        const mz = pz - Math.sin(a) * 2.7 * size;
        h += 0.72 * size * Math.exp(-(mx * mx + mz * mz) / (4.4 * size));
      }
    }
    return h * fade;
  }

  /** How far (m) the ground stands above (+) or below (−) its general lie, where trees have torn it up. */
  relief(x: number, z: number): number {
    return this.tipUps(x, z) + this.oldPits(x, z);
  }

  /** The home field inside the small-stone walls: turned every spring for a lifetime, its stones picked and carried off. */
  ploughed(x: number, z: number): boolean {
    return x > FARM.x - 9 && x < FARM.x + 49.5 && z > FARM.z - 7.5 && z < FARM.z + 41.5;
  }

  /** Loose stone lies thick over the wall, where none was ever cleared. */
  unploughed(x: number, z: number): boolean {
    return x > UNPLOUGHED.x0 && x < UNPLOUGHED.x1 && z > UNPLOUGHED.z0 && z < UNPLOUGHED.z1;
  }

  /** Depth (m) of the farmhouse cellar at a point: sheer behind its stone lining, with a flight of steps on the south side. */
  cellarAt(x: number, z: number): number {
    const { ax, az, depth, steps } = CELLAR;
    const lx = x - CELLAR.x;
    const lz = z - CELLAR.z;
    if (Math.abs(lx) > ax + 1 || Math.abs(lz) > az + steps.run + 0.5) return 0;
    const out = Math.max(Math.abs(lx) - ax, Math.abs(lz) - az);
    // Leaves and fallen stone have rounded the floor up toward the walls.
    const floor = depth - 0.2 * smoothstep(-1.3, 0, out) - 0.07 * Math.sin(lx * 2.1 + 1) * Math.sin(lz * 1.7);
    const pit = floor * (1 - smoothstep(0.02, 0.24, out));
    const slot = 1 - smoothstep(steps.half, steps.half + 0.2, Math.abs(lx - steps.x));
    return Math.max(pit, lz > az - 0.2 ? depth * 0.88 * slot * clamp01(1 - (lz - az) / steps.run) : 0);
  }

  /** Where a point lies against the beaver dam: metres below (+) or above (−) its crest line, and along it from the middle. */
  damAt(x: number, z: number): { below: number; along: number } {
    const along = x - this.axisX(DAM_Z);
    return { below: z - (DAM_Z - 1 - 4 * (along / DAM_HALF) ** 2), along };
  }

  /** Raises the dam, deepens the water behind it and lets the old brook meadow lie low below it. */
  private dammed(h: number, raw: number, x: number, z: number): number {
    if (z < DAM_Z - 32 || z > DAM_Z + 36) return h;
    const { below, along } = this.damAt(x, z);
    const side = Math.abs(along);
    if (side > 46) return h;
    const rough = (fbm(x * 0.6 + 7, z * 0.6) - 0.47) * 0.16;
    if (below < 0) {
      const near = smoothstep(-26, -14, below);
      h = Math.min(h, lerp(h, POND_LEVEL + lerp(-0.85, 0.3, smoothstep(18, DAM_HALF, side)), near));
      // Still water has dropped its silt here and filled the old channel, so the dam can be waded up to.
      h = Math.max(h, lerp(h, POND_LEVEL - 1.02 + rough, near));
    } else h = lerp(h, Math.min(raw, POND_LEVEL - DAM_DROP - (z - DAM_Z) * 0.004 + rough), (1 - smoothstep(18, DAM_HALF - 1, side)) * (1 - smoothstep(18, 36, below)));
    // Mud packed steep against the water and laid long down the dry side.
    const crest = POND_LEVEL + DAM_FREEBOARD + rough - 0.8 * smoothstep(DAM_HALF - 4, DAM_HALF + 5, side);
    return Math.max(h, crest - Math.max(0, -below - 0.4) * 0.95 - Math.max(0, below - 0.5) * 0.7);
  }

  /** Metres to the stream's centreline. */
  streamAt(x: number, z: number): number {
    return this.streamDistance(x, z);
  }

  /** 0 at a pond's centre, 1 at its shoreline. */
  private shore(w: WaterBody, x: number, z: number): number {
    const dx = (x - w.x) / w.rx;
    const dz = (z - w.z) / w.rz;
    const r = Math.sqrt(dx * dx + dz * dz);
    if (r > 1.8) return r;
    const a = Math.atan2(dz, dx);
    return r / (1 + 0.13 * Math.sin(a * 3 + w.x) + 0.08 * Math.sin(a * 5 + w.z));
  }

  height(x: number, z: number, d = this.streamDistance(x, z)): number {
    let h = this.hills(x, z);
    // Close to the stream use the channel's own grade, so bed and water stay consistent.
    if (d < 10) h = lerp(valleyGrade(z), h, smoothstep(4, 10, d));
    h += -1.3 * (1 - smoothstep(0, 3.4, d)) + 0.8 * smoothstep(2.6, 9, d);
    h += (fbm(x * 0.35, z * 0.35) - 0.47) * 0.22;
    const raw = h;
    for (const w of this.waters) {
      const s = this.shore(w, x, z);
      if (s > 1.7) continue;
      // Shelve down from a low bank into the basin.
      const bed = w.level - w.depth * (1 - smoothstep(0.35, 1.02, s)) + 0.06;
      const bank = lerp(bed, Math.max(h, w.level + 0.12), smoothstep(0.98, 1.3, s));
      h = s < 1 ? Math.min(h, bed) : lerp(bank, h, smoothstep(1.3, 1.7, s));
    }
    return this.dammed(h, raw, x, z) - this.cellarAt(x, z);
  }

  /** 1 close behind the dam, where water stands up to the sticks; −1 below it, where none does; 0 anywhere else. */
  private sideOfDam(x: number, z: number): -1 | 0 | 1 {
    if (z < DAM_Z - 30 || z > DAM_Z + 12) return 0;
    const { below, along } = this.damAt(x, z);
    return Math.abs(along) > DAM_HALF + 3 ? 0 : below > 0 ? -1 : 1;
  }

  /** Water surface at a point, or null where it is dry. */
  waterAt(x: number, z: number, d = this.streamDistance(x, z)): number | null {
    for (const w of this.waters) {
      const side = w.id === 'beaver_pond' ? this.sideOfDam(x, z) : 0;
      if (side < 0 || (side === 0 && this.shore(w, x, z) > 1.12)) continue;
      const level = w.id === 'vernal_pool' ? w.level - (1 - this.vernalFill) * (w.depth + 0.1) : w.level;
      if (this.height(x, z, d) < level) return level;
    }
    if (d < 2.6) return streamLevel(this.sideOfDam(x, z) < 0 ? Math.max(z, DAM_Z + 0.01) : z);
    return null;
  }

  /** Altimeter reading. */
  elevationM(x: number, z: number): number {
    return Math.round(BASE_ELEVATION_M + this.height(x, z) * VERTICAL_SCALE);
  }

  habitatAt(x: number, z: number): HabitatId {
    const d = this.streamDistance(x, z);
    for (const w of this.waters) {
      const s = this.shore(w, x, z);
      if (w.id === 'beaver_pond' && s < 1.7) return 'beaver_pond';
      if (w.id === 'vernal_pool' && s < 1.7) return 'vernal_pool';
      if (w.id === 'tarn' && s < 1.3) return 'alpine';
    }
    if (d < 3) return 'stream';
    const patch = (fbm(x * 0.02 + 31, z * 0.02 - 12) - 0.47) * 2;
    if (Math.hypot(x - BOG.x, z - BOG.z) + patch * 14 < 84) return 'bog';
    if (z > DAM_Z - 95 && z < DAM_Z + 50 && Math.abs(x - this.axisX(z)) + patch * 10 < 52) return 'beaver_pond';
    if (Math.abs(x) < 100 && Math.abs(z) < 100) return d < 14 ? 'alder_bank' : 'meadow';

    const h = this.hills(x, z) + patch * 12;
    if (h > ALPINE_LINE) return 'alpine';
    if (h > KRUMMHOLZ_LINE) return 'krummholz';
    if (h > SPRUCE_LINE) return 'spruce_fir';
    if (Math.hypot(x - FARM.x, z - FARM.z) + patch * 22 < 105) return 'old_field';
    const ax = Math.abs(x - this.axisX(z));
    if (z < FALL_Z + 4 && z > -520 && ax + patch * 14 < 58) return 'hemlock_ravine';
    if (Math.hypot(x - COVE.x, z - COVE.z) + patch * 16 < 82) return 'rich_cove';
    const rx = (x - RIDGE.x) / 135;
    const rz = (z - RIDGE.z) / 190;
    if (Math.hypot(rx, rz) + patch * 0.2 < 1) return 'oak_ridge';
    if (d < 14) return 'alder_bank';
    return 'hardwood';
  }

  /** Typical soil and light for a wild place, with local variation. */
  soilAt(x: number, z: number): { ph: number; moisture: number; organicMatter: number; sunlight: number; nitrogen: number } {
    const [ph, moisture, organicMatter, sunlight, nitrogen] = HABITAT_SOIL[this.habitatAt(x, z)];
    const n = (s: number) => fbm(x * 0.05 + s, z * 0.05 - s) - 0.47;
    return {
      ph: ph + n(3) * 0.5,
      moisture: clamp01(moisture + n(11) * 0.18),
      organicMatter: clamp01(organicMatter + n(23) * 0.2),
      sunlight: clamp01(sunlight + n(37) * 0.2),
      nitrogen: clamp01(nitrogen + n(5) * 0.15),
    };
  }
}

/** pH, moisture, organic matter, sunlight, nitrogen. */
const HABITAT_SOIL: Record<HabitatId, [number, number, number, number, number]> = {
  stream: [6.8, 1, 0.1, 0.5, 0.2],
  alder_bank: [6.1, 0.72, 0.4, 0.55, 0.5],
  meadow: [6.2, 0.45, 0.25, 0.95, 0.3],
  old_field: [5.7, 0.42, 0.28, 0.9, 0.3],
  hardwood: [5.1, 0.52, 0.45, 0.18, 0.4],
  rich_cove: [6.7, 0.64, 0.65, 0.16, 0.75],
  hemlock_ravine: [4.4, 0.62, 0.5, 0.07, 0.2],
  oak_ridge: [4.7, 0.26, 0.25, 0.4, 0.2],
  spruce_fir: [3.9, 0.6, 0.6, 0.14, 0.15],
  krummholz: [4, 0.62, 0.5, 0.75, 0.1],
  alpine: [4.2, 0.5, 0.35, 1, 0.08],
  bog: [3.9, 0.97, 0.95, 0.85, 0.05],
  beaver_pond: [6, 0.92, 0.6, 0.85, 0.5],
  vernal_pool: [5.4, 0.9, 0.7, 0.22, 0.4],
};

/** Height (m) of the snow line over the year: the summit whitens first in autumn and holds snow into spring. */
export function snowLine(yearPhase: number): number {
  const p = ((yearPhase % 1) + 1) % 1;
  return p < 0.12 ? lerp(60, 330, p / 0.12) : p < 0.6 ? 400 : p < 0.77 ? lerp(330, -40, (p - 0.6) / 0.17) : p < 0.95 ? -60 : lerp(-60, 60, (p - 0.95) / 0.05);
}

/** Snow cover 0 – 1 at a height. */
export function snowAt(height: number, yearPhase: number): number {
  const line = snowLine(yearPhase);
  return smoothstep(line - 15, line + 30, height);
}

/** Fill of the vernal pool over the year (0 = first day of spring). */
export function vernalFillAt(yearPhase: number): number {
  const p = ((yearPhase % 1) + 1) % 1;
  return p < 0.22 ? 1 : p < 0.45 ? 1 - (p - 0.22) / 0.23 : p < 0.7 ? 0 : (p - 0.7) / 0.3;
}

/** Part of the day, from the hours of sunrise and sunset. */
export function dayPart(hour: number, sunrise = 6, sunset = 18.5): 'dawn' | 'day' | 'dusk' | 'night' {
  if (hour < sunrise - 1.5 || hour >= sunset + 2) return 'night';
  if (hour < sunrise + 1.5) return 'dawn';
  if (hour < sunset - 1) return 'day';
  return 'dusk';
}

export const SEASON_NAMES: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
