/**
 * What people, wind, fire, ice and beavers did to this valley, and when. Every event is dated to the end of
 * a growing season, so survivors show their first wide ring the year after.
 */
import { fbm, hash2, smoothstep } from './noise';
import type { StandSite } from './StandSite';

export type StandEvent =
  /** Trees felled and the ground kept open by plough or grazing. */
  | { kind: 'clear'; year: number; mask: Float32Array | null; lot: number }
  /** The last crop or flock leaves; `sod` is how thick a turf stays behind. */
  | { kind: 'abandon'; year: number; mask: Float32Array | null; lot: number; sod: number }
  /** Shares of the big and small trees taken or crushed. `sugar` spares the maples; `final` lets nothing grow back. */
  | { kind: 'cut'; year: number; mask: Float32Array | null; lot: number; big: number; small: number; sugar?: boolean; final?: boolean }
  | { kind: 'fire' | 'hurricane' | 'ice' | 'flood'; year: number; mask: Float32Array };

/** Hurricane winds came from the southeast, so trees fell northwest (−x, −z). */
export const HURRICANE_FALL = Math.atan2(-1, -1);

const HURRICANE = 1938;
const FIRE = 1912;
const LOGGING = 1947;
/** The ice fell in January 1998, before that year's growth. */
const ICE = 1997;
const BEAVERS_RETURN = 2003;
const REACH_CUT = 2021;

const LOT_CELL = 20;

export class ValleyHistory {
  readonly events: StandEvent[] = [];
  /** 0 – 1 share of a point that belongs to one of the places with its own story. */
  readonly told: Float32Array;
  /** How firmly the old farm's turf holds trees off: it was mown long after the ploughing stopped. */
  readonly meadow: Float32Array;
  /** Where old fence-line pines stood ready to seed an abandoned pasture. */
  readonly pines: Float32Array;
  readonly lots: Array<{ x: number; z: number }> = [];
  private readonly lotGrid: number[][] = [];
  private readonly lotGridWidth: number;
  private readonly site: StandSite;

  constructor(site: StandSite, random: () => number, reachHalf: number) {
    this.site = site;
    this.lotGridWidth = Math.ceil((site.bounds.x1 - site.bounds.x0) / LOT_CELL);
    const land = site.land;
    const blob = (id: Parameters<typeof land.place>[0], inner: number, outer: number, wobble: number): Float32Array => {
      const p = land.place(id);
      return site.field((x, z) => 1 - smoothstep(inner, outer, Math.hypot(x - p.x, z - p.z) + (fbm(x * 0.025 + 5, z * 0.025 + 17) - 0.47) * wobble));
    };
    const farm = site.communityMask(['old_field'], 5);
    const sheep = blob('erratic', 66, 80, 46);
    this.pines = sheep;
    const sugarbush = blob('sugarbush', 60, 80, 34);
    const blowdown = blob('blowdown', 56, 84, 26);
    const ridge = site.communityMask(['oak_ridge'], 12);
    const ravine = site.communityMask(['hemlock_ravine'], 8);
    const cove = site.communityMask(['rich_cove'], 12);
    const high = site.communityMask(['spruce_fir', 'krummholz', 'alpine'], 16);
    const wet = site.communityMask(['bog', 'beaver_pond'], 8);
    const pond = site.field((_x, _z, k) => (site.habitats[k] === 'beaver_pond' ? 1 : 0));
    const reach = site.field((x, z) => (Math.abs(x) < reachHalf && Math.abs(z) < reachHalf ? 1 : 0));

    this.told = site.field((_x, _z, k) => Math.min(1, farm[k] + sheep[k] + sugarbush[k] + ridge[k] + ravine[k] + cove[k] + high[k] + wet[k]));
    const yard = land.place('farm');
    this.meadow = site.field((x, z, k) => {
      // The woods creep in unevenly: bays of turf, tongues of pine.
      const r = Math.hypot(x - yard.x, z - yard.z) + (fbm(x * 0.024 - 8, z * 0.024 + 2) - 0.47) * 170;
      return farm[k] * (1 - 0.35 * smoothstep(60, 96, r));
    });

    const everywhere = { lot: -1 };
    this.events.push(
      { kind: 'clear', year: 1790, mask: farm, ...everywhere },
      { kind: 'abandon', year: 1880, mask: farm, ...everywhere, sod: 1 },
      { kind: 'clear', year: 1810, mask: sheep, ...everywhere },
      { kind: 'abandon', year: 1890, mask: sheep, ...everywhere, sod: 1 },
      { kind: 'cut', year: 1840, mask: wet, ...everywhere, big: 0.4, small: 0.2 },
      { kind: 'cut', year: 1845, mask: ridge, ...everywhere, big: 0.7, small: 0.3 },
      { kind: 'cut', year: 1858, mask: sugarbush, ...everywhere, big: 0.6, small: 0.55, sugar: true },
      // Kept as a sugarbush: other kinds were weeded out for firewood.
      { kind: 'cut', year: 1889, mask: sugarbush, ...everywhere, big: 0.5, small: 0.5, sugar: true },
      { kind: 'cut', year: 1921, mask: sugarbush, ...everywhere, big: 0.4, small: 0.45, sugar: true },
      { kind: 'cut', year: 1868, mask: cove, ...everywhere, big: 0.5, small: 0.25, sugar: true },
      { kind: 'fire', year: FIRE, mask: ridge },
      // One slope went flat; exposed woods facing the wind were thinned.
      {
        kind: 'hurricane',
        year: HURRICANE,
        mask: site.field((x, z, k) => {
          const [dx, dz] = site.downhill(x, z);
          const facing = Math.max(0, Math.min(1, (dx + dz) * 1.6));
          const gust = smoothstep(0.55, 0.72, fbm(x * 0.013 + 40, z * 0.013 - 9));
          return Math.max(blowdown[k], (0.02 + 0.3 * facing * gust) * (1 - 0.8 * ravine[k]));
        }),
      },
      { kind: 'cut', year: LOGGING, mask: sugarbush, ...everywhere, big: 0.74, small: 0.45 },
      { kind: 'ice', year: ICE, mask: site.field((_x, _z, k) => iceBand(site.ground[k]) * high[k]) },
      { kind: 'flood', year: BEAVERS_RETURN, mask: pond },
      { kind: 'cut', year: REACH_CUT, mask: reach, ...everywhere, big: 1, small: 1, final: true },
    );
    this.layLots(random);
    this.events.sort((a, b) => a.year - b.year);
  }

  /** Woodlots with uneven borders, each cut over or grazed in its own year of the 1800s. */
  private layLots(random: () => number): void {
    const b = this.site.bounds;
    const width = b.x1 - b.x0;
    const depth = b.z1 - b.z0;
    for (let tries = 0; tries < (width * depth) / 1200; tries++) {
      const x = b.x0 + random() * width;
      const z = b.z0 + random() * depth;
      if (this.lots.every((l) => Math.hypot(l.x - x, l.z - z) > 88)) this.lots.push({ x, z });
    }
    const farm = this.site.land.place('farm');
    this.lots.forEach((l, lot) => {
      const near = 1 - smoothstep(180, 560, Math.hypot(l.x - farm.x, l.z - farm.z));
      const low = 1 - smoothstep(35, 85, this.site.sample(this.site.ground, l.x, l.z));
      if (random() < 0.12 + 0.5 * near * low && low > 0.2) {
        this.events.push({ kind: 'clear', year: 1800 + Math.floor(random() * 32), mask: null, lot });
        this.events.push({ kind: 'abandon', year: 1846 + Math.floor(random() * 44), mask: null, lot, sod: 0.55 });
        return;
      }
      const first = Math.floor(1812 + 45 * random() + 22 * (1 - low));
      this.events.push({ kind: 'cut', year: first, mask: null, lot, big: 0.45 + 0.5 * random() * (0.4 + 0.6 * low), small: 0.35 });
      if (random() < 0.55) this.events.push({ kind: 'cut', year: Math.min(1899, first + 28 + Math.floor(random() * 30)), mask: null, lot, big: 0.35 + 0.45 * random(), small: 0.3 });
    });

    // For each patch of ground, the few lots it could belong to.
    for (let j = 0; j * LOT_CELL < depth; j++) {
      for (let i = 0; i < this.lotGridWidth; i++) {
        const d = this.lots.map((l) => Math.hypot(l.x - b.x0 - (i + 0.5) * LOT_CELL, l.z - b.z0 - (j + 0.5) * LOT_CELL));
        const nearest = Math.min(...d);
        this.lotGrid.push(d.flatMap((v, k) => (v < nearest + 100 ? [k] : [])));
      }
    }
  }

  /** The woodlot a point lies in; borders wander like old pasture lines. */
  lotAt(x: number, z: number): number {
    const b = this.site.bounds;
    const w = this.lotGridWidth;
    const i = Math.min(w - 1, Math.max(0, Math.floor((x - b.x0) / LOT_CELL)));
    const j = Math.max(0, Math.min(this.lotGrid.length / w - 1, Math.floor((z - b.z0) / LOT_CELL)));
    const wx = x + (fbm(x * 0.02, z * 0.02 + 61) - 0.47) * 50;
    const wz = z + (fbm(x * 0.02 + 71, z * 0.02) - 0.47) * 50;
    let best = 0;
    let bestD = Infinity;
    for (const k of this.lotGrid[j * w + i]) {
      const d = (this.lots[k].x - wx) ** 2 + (this.lots[k].z - wz) ** 2;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best;
  }
}

/** Freezing rain fell between about 1,000 and 1,250 m on the altimeter (140 – 190 compressed metres). */
export function iceBand(ground: number): number {
  return smoothstep(135, 146, ground) * (1 - smoothstep(184, 194, ground));
}

/**
 * The pits (cradles) of the 1938 blowdown, from the same hash as Land.tipUps, so that fallen trunks lie
 * where the ground shows their roots tore out.
 */
export function tipUpPits(cx: number, cz: number, radius: number): Array<{ x: number; z: number }> {
  const cell = 9;
  const out: Array<{ x: number; z: number }> = [];
  for (let j = Math.floor((cz - radius) / cell); j <= (cz + radius) / cell; j++) {
    for (let i = Math.floor((cx - radius) / cell); i <= (cx + radius) / cell; i++) {
      if (hash2(i + 0.5, j - 7.5) < 0.3) continue;
      const x = (i + 0.2 + hash2(i, j) * 0.6) * cell;
      const z = (j + 0.2 + hash2(j + 3, i) * 0.6) * cell;
      if (Math.hypot(x - cx, z - cz) < radius) out.push({ x, z });
    }
  }
  return out;
}
