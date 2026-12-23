/**
 * Grows the valley's forest year by year, one tree at a time, from the old woods the first settlers found to
 * today. A gap model in the line of JABOWA (Botkin et al. 1972), FORET (Shugart & West 1977) and SORTIE
 * (Pacala et al. 1996): seed falls around its parents, seedlings take where light and seedbed allow, trees
 * grow by the light their neighbours leave them, the shaded die, and the fall of the old lets in the young.
 * Seeded and deterministic. Pure data in and out; run offline by art/grow-forest.mjs.
 */
import { fbm, lerp, smoothstep } from './noise';
import { HURRICANE_FALL, ValleyHistory, tipUpPits, type StandEvent } from './StandHistory';
import { REACH_HALF, StandSite, WHOLE_LAND, blur, type Bounds } from './StandSite';
import { SPECIES_INDEX, STAND_SPECIES } from './StandSpecies';
import type { Valley } from './StreamLine';

/** The old forest runs from this early, so that by 1775 its ages and gaps are its own. */
const START_YEAR = 1640;
export const PRESENT_YEAR = 2025;

export interface StandTree {
  species: number;
  x: number;
  z: number;
  dbhCm: number;
  /** Height (m); for a broken top, the height before it broke. */
  height: number;
  /** Year of the innermost ring at breast height. */
  birthYear: number;
  /** Years of the first wide ring after a neighbour died, at most two, oldest first. */
  releases: number[];
  /** Stump-sprout clump the stem belongs to, or 0. */
  sprout: number;
  brokenTop: boolean;
  /** Direction of lean (radians, atan2(z, x)), or null for an upright trunk. */
  lean: number | null;
  /** 0 – 1 light reaching the crown. */
  light: number;
}

export interface StandSnag {
  species: number;
  x: number;
  z: number;
  dbhCm: number;
  height: number;
  /** Share of the trunk still standing. */
  standing: number;
  deathYear: number;
}

export type FallCause = 'wind' | 'hurricane' | 'decay';

export interface StandLog {
  species: number;
  /** The root end. */
  x: number;
  z: number;
  /** Direction of the top (radians, atan2(z, x)). */
  angle: number;
  length: number;
  dbhCm: number;
  fellYear: number;
  cause: FallCause;
  /** 0 sound … 1 sunk into the ground. */
  decay: number;
}

export interface StandResult {
  year: number;
  bounds: Bounds;
  trees: StandTree[];
  snags: StandSnag[];
  logs: StandLog[];
}

export interface StandOptions {
  seed?: number;
  bounds?: Bounds;
  startYear?: number;
  onYear?: (year: number, living: number) => void;
}

function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const S = STAND_SPECIES.length;
const CROWN_CELL = 5;
const SEED_CELL = 16;
const SKY_CELL = 10;
const PINE = SPECIES_INDEX.eastern_white_pine;
const BIRTH_DBH = 0.6;
/** Years of ring widths kept to find releases: ten before against ten after (Nowacki & Abrams 1997). */
const RINGS = 20;
const FLAG_BROKEN = 1;
const FLAG_LEAN = 2;

/** Everything species-specific the yearly loop needs, as flat arrays. */
const TABLE = {
  maxHeight: Float64Array.from(STAND_SPECIES, (s) => s.maxHeight),
  maxDbh: Float64Array.from(STAND_SPECIES, (s) => s.maxDbh),
  heightRate: Float64Array.from(STAND_SPECIES, (s) => s.heightRate),
  growth: Float64Array.from(STAND_SPECIES, (s) => s.growth),
  tolerance: Float64Array.from(STAND_SPECIES, (s) => s.tolerance),
  maxAge: Float64Array.from(STAND_SPECIES, (s) => s.maxAge),
  crown0: Float64Array.from(STAND_SPECIES, (s) => s.crown[0]),
  crown1: Float64Array.from(STAND_SPECIES, (s) => s.crown[1]),
  crownDepth: Float64Array.from(STAND_SPECIES, (s) => s.crown[2]),
  leafArea: Float64Array.from(STAND_SPECIES, (s) => s.leafArea),
};

/** Growth against light, between the shade-tolerant and intolerant curves of JABOWA. */
function lightResponse(light: number, tolerance: number): number {
  const shade = 1 - Math.exp(-4.64 * (light - 0.035));
  const sun = 2.24 * (1 - Math.exp(-1.136 * (light - 0.08)));
  const v = shade * tolerance + sun * (1 - tolerance);
  return v < 0 ? 0 : v > 1.1 ? 1.1 : v;
}

/** Chance that a seedling gets away at a given light: tolerant species under canopy, pioneers only in gaps. */
function establishment(light: number, tolerance: number): number {
  const t = Math.sqrt(tolerance);
  // Full sun and drought cost the shade-lovers some of their seedlings.
  return smoothstep(lerp(0.3, 0.012, t), lerp(0.62, 0.07, t), light) * (1 - 0.55 * tolerance * tolerance * smoothstep(0.35, 0.95, light));
}

/** Most a favourable patch of ground multiplies seedling success. */
const MAX_PATCH = Math.exp(0.47 * 4.5);

/** Trial seedlings per sky cell a year. */
const trialsPerCell = (light: number): number => 0.35 + 3.4 * light;

class StandModel {
  readonly site: StandSite;
  readonly history: ValleyHistory;
  private readonly snags: StandSnag[] = [];
  private readonly logs: StandLog[] = [];
  private readonly random: () => number;
  private readonly bounds: Bounds;
  private readonly areaHa: number;
  private readonly capacity: number;
  private readonly startYear: number;
  private year: number;
  private n = 0;
  /** Trees that are in the crown grid as trees, not as trial seedlings. */
  private gridLiving = 0;

  // One entry per tree.
  private readonly x: Float32Array;
  private readonly z: Float32Array;
  private readonly dbh: Float32Array;
  private readonly height: Float32Array;
  private readonly radius: Float32Array;
  private readonly species: Uint8Array;
  private readonly vigour: Float32Array;
  private readonly stature: Float32Array;
  private readonly birth: Int16Array;
  private readonly clump: Int32Array;
  private readonly lot: Int16Array;
  private readonly flags: Uint8Array;
  private readonly lean: Float32Array;
  private readonly shade: Float32Array;
  private readonly recent: Float32Array;
  private readonly before: Float32Array;
  private readonly releaseA: Int16Array;
  private readonly releaseB: Int16Array;
  private readonly strengthA: Float32Array;
  private readonly strengthB: Float32Array;
  private readonly rings: Float32Array;
  private readonly perTree: Array<Float32Array | Int16Array | Int32Array | Uint8Array>;

  private readonly gridW: number;
  private readonly gridD: number;
  private readonly cellStart: Int32Array;
  private readonly cellItems: Int32Array;
  private readonly cellOf: Int32Array;

  private readonly seedW: number;
  private readonly seedD: number;
  private readonly rain: Float32Array[];

  /** Bare or burned soil, turf, and land kept open, per site node and per woodlot. */
  private readonly bare: Float32Array;
  private readonly sod: Float32Array;
  private readonly open: Float32Array;
  private readonly lotBare: Float32Array;
  private readonly lotSod: Float32Array;
  private readonly lotOpen: Uint8Array;
  /** Recent light at the ground, coarse: only aims trial seedlings where some could live. */
  private readonly sky: Float32Array;
  private readonly skyW: number;
  private readonly pits: Array<{ x: number; z: number }>;
  private nextClump = 1;
  private pondFull = false;
  private reachCut = false;

  constructor(valley: Valley, options: StandOptions) {
    this.random = mulberry(options.seed ?? 1775);
    const b = (this.bounds = options.bounds ?? WHOLE_LAND);
    this.startYear = this.year = options.startYear ?? START_YEAR;
    this.site = new StandSite(valley.land, valley.streamDistance, b);
    this.history = new ValleyHistory(this.site, this.random, REACH_HALF);
    this.areaHa = ((b.x1 - b.x0) * (b.z1 - b.z0)) / 1e4;
    const cap = (this.capacity = Math.ceil(this.areaHa * 3600) + 4000);

    const f32 = () => new Float32Array(cap);
    this.x = f32();
    this.z = f32();
    this.dbh = f32();
    this.height = f32();
    this.radius = f32();
    this.species = new Uint8Array(cap);
    this.vigour = f32();
    this.stature = f32();
    this.birth = new Int16Array(cap);
    this.clump = new Int32Array(cap);
    this.lot = new Int16Array(cap);
    this.flags = new Uint8Array(cap);
    this.lean = f32();
    this.shade = f32();
    this.recent = f32();
    this.before = f32();
    this.releaseA = new Int16Array(cap);
    this.releaseB = new Int16Array(cap);
    this.strengthA = f32();
    this.strengthB = f32();
    this.rings = new Float32Array(cap * RINGS);
    this.perTree = [
      this.x, this.z, this.dbh, this.height, this.radius, this.species, this.vigour, this.stature, this.birth, this.clump, this.lot,
      this.flags, this.lean, this.shade, this.recent, this.before, this.releaseA, this.releaseB, this.strengthA, this.strengthB,
    ];

    this.gridW = Math.ceil((b.x1 - b.x0) / CROWN_CELL);
    this.gridD = Math.ceil((b.z1 - b.z0) / CROWN_CELL);
    this.cellStart = new Int32Array(this.gridW * this.gridD + 1);
    this.cellItems = new Int32Array(cap);
    this.cellOf = new Int32Array(cap);

    this.seedW = Math.ceil((b.x1 - b.x0) / SEED_CELL);
    this.seedD = Math.ceil((b.z1 - b.z0) / SEED_CELL);
    this.rain = STAND_SPECIES.map(() => new Float32Array(this.seedW * this.seedD));

    const nodes = this.site.width * this.site.depth;
    this.bare = new Float32Array(nodes);
    this.sod = new Float32Array(nodes);
    this.open = new Float32Array(nodes);
    this.lotBare = new Float32Array(this.history.lots.length);
    this.lotSod = new Float32Array(this.history.lots.length);
    this.lotOpen = new Uint8Array(this.history.lots.length);
    this.skyW = Math.ceil((b.x1 - b.x0) / SKY_CELL);
    this.sky = new Float32Array(this.skyW * Math.ceil((b.z1 - b.z0) / SKY_CELL)).fill(0.3);

    const storm = valley.land.place('blowdown');
    this.pits = tipUpPits(storm.x, storm.z, 75);
    this.plantOldForest();
  }

  run(until: number, onYear?: StandOptions['onYear']): void {
    const { events } = this.history;
    let next = events.findIndex((e) => e.year >= this.year);
    if (next < 0) next = events.length;
    for (; this.year <= until; this.year++) {
      if ((this.year - this.startYear) % 4 === 0) {
        this.compact();
        this.scatterSeed();
      }
      const seedlings = this.sowCandidates();
      this.castShade(seedlings);
      this.establish(seedlings);
      this.grow();
      this.windThrows();
      this.decay();
      while (next < events.length && events[next].year === this.year) this.happen(events[next++]);
      onYear?.(this.year, this.n);
    }
    this.compact();
    this.castShade(0);
  }

  // ------------------------------------------------------------------ planting

  /** A rough all-aged forest to start from: more small trees than big, species by site and tolerance. */
  private plantOldForest(): void {
    const b = this.bounds;
    const { site } = this;
    const weights = new Float64Array(S);
    for (let k = 0; k < this.areaHa * 520; k++) {
      const x = b.x0 + this.random() * (b.x1 - b.x0);
      const z = b.z0 + this.random() * (b.z1 - b.z0);
      const node = site.nearest(x, z);
      let total = 0;
      for (let s = 0; s < S; s++) total += weights[s] = site.affinity[s][node] * (0.15 + TABLE.tolerance[s]);
      if (total <= 0 || !site.canRoot(x, z, true)) continue;
      const s = this.draw(weights, total);
      const age = Math.min(TABLE.maxAge[s] * 0.8, -Math.log(1 - this.random() * 0.97) * 75);
      const i = this.add(s, x, z, this.year - Math.round(age));
      if (i < 0) continue;
      this.dbh[i] = Math.max(BIRTH_DBH, Math.min(TABLE.maxDbh[s] * 0.75, this.vigour[i] * TABLE.growth[s] * age * 0.55));
    }
  }

  private draw(weights: Float64Array, total: number): number {
    let pick = this.random() * total;
    let s = 0;
    while (s < S - 1 && (pick -= weights[s]) > 0) s++;
    return s;
  }

  private add(species: number, x: number, z: number, birth: number, clump = 0): number {
    if (this.n >= this.capacity - 1) return -1;
    const i = this.n++;
    const { site } = this;
    this.x[i] = x;
    this.z[i] = z;
    this.dbh[i] = BIRTH_DBH;
    this.species[i] = species;
    this.birth[i] = birth;
    this.clump[i] = clump;
    this.lot[i] = this.history.lotAt(x, z);
    this.flags[i] = this.lean[i] = this.shade[i] = this.recent[i] = this.before[i] = 0;
    this.releaseA[i] = this.releaseB[i] = this.strengthA[i] = this.strengthB[i] = 0;
    this.rings.fill(0, i * RINGS, (i + 1) * RINGS);
    // Trees differ in inherited vigour, and do better on ground that suits their kind.
    const luck = 0.72 + 0.56 * this.random() * (0.6 + 0.4 * this.random());
    const suits = 0.7 + 0.3 * Math.min(1, site.sample(site.affinity[species], x, z) / 0.35);
    this.vigour[i] = site.sample(site.growth, x, z) * suits * luck * (clump ? 1.2 : 1);
    this.stature[i] = site.sample(site.stature, x, z) * (0.93 + 0.14 * this.random());
    return i;
  }

  // ------------------------------------------------------------------- light

  /** Sorts trees (and trial seedlings stored beyond them) into cells, then sums the leaves above each. */
  private castShade(extra: number): void {
    const { n, x, z, dbh, height, radius, species, stature, shade, cellStart, cellItems, cellOf, gridW, gridD, flags, clump } = this;
    const total = n + extra;
    const { x0, z0 } = this.bounds;
    this.gridLiving = n;
    cellStart.fill(0);
    for (let i = 0; i < total; i++) {
      shade[i] = 0;
      const c = Math.min(gridD - 1, Math.floor((z[i] - z0) / CROWN_CELL)) * gridW + Math.min(gridW - 1, Math.floor((x[i] - x0) / CROWN_CELL));
      cellOf[i] = c;
      cellStart[c + 1]++;
      if (i >= n) {
        height[i] = 1.2;
        radius[i] = 0.3;
        continue;
      }
      const s = species[i];
      const h = stature[i];
      height[i] = 0.3 + TABLE.maxHeight[s] * h * (1 - Math.exp((-TABLE.heightRate[s] * dbh[i]) / Math.max(0.1, h)));
      radius[i] = (TABLE.crown0[s] + TABLE.crown1[s] * dbh[i]) * (flags[i] & FLAG_BROKEN ? 0.72 : 1) * (clump[i] ? 0.85 : 1);
      if (height[i] < 4) radius[i] = Math.min(radius[i], 0.35 + height[i] * 0.28);
    }
    const cells = cellStart.length - 1;
    for (let c = 0; c < cells; c++) cellStart[c + 1] += cellStart[c];
    for (let i = total - 1; i >= 0; i--) cellItems[--cellStart[cellOf[i] + 1]] = i;
    // Filling from the back leaves each start one place too late.
    for (let c = 0; c < cells; c++) cellStart[c] = cellStart[c + 1];
    cellStart[cells] = total;

    for (let j = 0; j < n; j++) {
      const hj = height[j];
      // The smallest seedlings shade nothing that matters, except in the dwarf woods.
      if (dbh[j] <= 0 || (hj < 2 && stature[j] > 0.3)) continue;
      const s = species[j];
      const r = radius[j];
      const depth = hj * TABLE.crownDepth[s];
      const leaves = TABLE.leafArea[s] * (0.55 + 0.45 * Math.min(1, dbh[j] / 12)) * (flags[j] & FLAG_BROKEN ? 0.55 : 1);
      const lowest = hj + 0.3 * depth;
      const reach = r * 1.725;
      const xj = x[j];
      const zj = z[j];
      const cj = clump[j];
      const i0 = Math.max(0, Math.floor((xj - reach - x0) / CROWN_CELL));
      const i1 = Math.min(gridW - 1, Math.floor((xj + reach - x0) / CROWN_CELL));
      const k0 = Math.max(0, Math.floor((zj - reach - z0) / CROWN_CELL));
      const k1 = Math.min(gridD - 1, Math.floor((zj + reach - z0) / CROWN_CELL));
      for (let k = k0; k <= k1; k++) {
        const end = cellStart[k * gridW + i1 + 1];
        for (let q = cellStart[k * gridW + i0]; q < end; q++) {
          const i = cellItems[q];
          if (i === j || height[i] >= lowest) continue;
          const dx = x[i] - xj;
          const dz = z[i] - zj;
          const d2 = dx * dx + dz * dz;
          if (d2 >= reach * reach) continue;
          // Crowns that merely touch cost each other little; a trunk under the middle of a crown is in full shade.
          let w = (1.15 - Math.sqrt(d2) / (r + 0.5 * Math.min(r, radius[i]))) / 0.6;
          if (w <= 0) continue;
          if (w > 1) w = 1;
          let f = ((hj - height[i]) / depth + 0.3) / 1.2;
          if (f > 1) f = 1;
          const own = cj !== 0 && cj === clump[i] ? 0.15 : 1;
          shade[i] += leaves * own * w * w * (3 - 2 * w) * f * f * (3 - 2 * f);
        }
      }
    }
  }

  /** Beer's law, plus the flecks and side light that reach even a deep forest floor. */
  private lightOf(i: number): number {
    return 0.025 + 0.975 * Math.exp(-0.47 * this.shade[i]);
  }

  // ------------------------------------------------------------ regeneration

  /** Spreads each species' seed around its bearing trees: a near kernel plus a long tail. */
  private scatterSeed(): void {
    const { seedW, seedD, bounds, n } = this;
    const bearing = STAND_SPECIES.map(() => new Float32Array(seedW * seedD));
    const perHa = 1e4 / (SEED_CELL * SEED_CELL);
    for (let i = 0; i < n; i++) {
      const s = this.species[i];
      const d = this.dbh[i];
      if (this.height[i] < TABLE.maxHeight[s] * this.stature[i] * 0.45) continue;
      const cx = Math.min(seedW - 1, Math.floor((this.x[i] - bounds.x0) / SEED_CELL));
      const cz = Math.min(seedD - 1, Math.floor((this.z[i] - bounds.z0) / SEED_CELL));
      // Basal area (m²/ha), with a floor so that dwarfed timberline trees still count.
      bearing[s][cz * seedW + cx] += (0.0000785 * d * d + 0.0004) * perHa;
    }
    STAND_SPECIES.forEach((sp, s) => {
      const [near, far, share] = sp.dispersal;
      const close = blur(bearing[s], seedW, seedD, Math.max(1, Math.round(near / SEED_CELL)));
      const wide = blur(bearing[s], seedW, seedD, Math.max(1, Math.round(far / SEED_CELL)));
      const out = this.rain[s];
      for (let k = 0; k < out.length; k++) out[k] = sp.seed * (close[k] * (1 - share) + wide[k] * share) + sp.seedRain;
      // Seed is soon plentiful near parents, where their own pests and browsers thin it (Comita et al. 2014).
      for (let k = 0; k < out.length; k++) out[k] /= out[k] + 1.5;
    });
  }

  private rainAt(s: number, x: number, z: number): number {
    const { seedW, seedD, bounds } = this;
    const f = this.rain[s];
    const fx = Math.max(0, Math.min(seedW - 1.001, (x - bounds.x0) / SEED_CELL - 0.5));
    const fz = Math.max(0, Math.min(seedD - 1.001, (z - bounds.z0) / SEED_CELL - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const k = j * seedW + i;
    return (f[k] * (1 - tx) + f[k + 1] * tx) * (1 - tz) + (f[k + seedW] * (1 - tx) + f[k + seedW + 1] * tx) * tz;
  }

  /** Lays trial seedlings beyond the living trees, more where the ground was light. Returns how many. */
  private sowCandidates(): number {
    const { sky, skyW, bounds, n } = this;
    let k = n;
    for (let c = 0; c < sky.length; c++) {
      const expected = trialsPerCell(sky[c]);
      let count = Math.floor(expected);
      if (this.random() < expected - count) count++;
      for (let q = 0; q < count && k < this.capacity - 1; q++) {
        const x = bounds.x0 + ((c % skyW) + this.random()) * SKY_CELL;
        const z = bounds.z0 + (Math.floor(c / skyW) + this.random()) * SKY_CELL;
        if (!this.site.contains(x, z)) continue;
        this.x[k] = x;
        this.z[k++] = z;
      }
    }
    return k - n;
  }

  private establish(count: number): void {
    const { site, sky, skyW, bounds, history } = this;
    const first = this.n;
    const weights = new Float64Array(S);
    const sum = new Float32Array(sky.length);
    const hits = new Uint16Array(sky.length);
    const born: Array<[species: number, x: number, z: number]> = [];
    for (let k = first; k < first + count; k++) {
      const x = this.x[k];
      const z = this.z[k];
      const light = this.lightOf(k);
      const c = Math.floor((z - bounds.z0) / SKY_CELL) * skyW + Math.floor((x - bounds.x0) / SKY_CELL);
      sum[c] += light;
      hits[c]++;
      // Most trials fail on light and luck alone, before any slower question is asked.
      const draw = this.random() * trialsPerCell(sky[c]) * 100;
      const best = 7 + 240 * light;
      if (draw > best * MAX_PATCH || (this.reachCut && inReach(x, z))) continue;
      const inLot = site.sample(history.told, x, z) < 0.5;
      const lot = inLot ? history.lotAt(x, z) : 0;
      if (site.sample(this.open, x, z) > 0.5 || (inLot && this.lotOpen[lot])) continue;
      const bare = Math.min(1, site.sample(this.bare, x, z) + (inLot ? this.lotBare[lot] : 0));
      const sod = Math.min(1, site.sample(this.sod, x, z) + (inLot ? this.lotSod[lot] : 0));

      let total = 0;
      for (let s = 0; s < S; s++) {
        const a = site.sample(site.affinity[s], x, z);
        const bed = STAND_SPECIES[s].seedbed;
        weights[s] = a < 0.002 ? 0 : a * lerp(lerp(bed[0], bed[1], bare), bed[2], sod) * establishment(light, TABLE.tolerance[s]) * this.rainAt(s, x, z);
        if (s === PINE) weights[s] *= 1 + 7 * site.sample(history.pines, x, z);
        total += weights[s];
      }
      if (total <= 0) continue;
      // Seedlings come up in patches: good seed years, rotten logs, thin litter.
      const turf = 1 - 0.9991 * site.sample(history.meadow, x, z) * (this.year > 1880 ? 1 : 0);
      const perHa = best * (total / (total + 0.12)) * turf;
      if (draw > perHa * MAX_PATCH || draw > perHa * Math.exp((fbm(x * 0.09 + 3, z * 0.09 + this.year * 0.21) - 0.47) * 4.5)) continue;
      if (!site.canRoot(x, z, !this.pondFull) || this.trunkWithin(x, z, 0.55)) continue;
      born.push([this.draw(weights, total), x, z]);
    }
    for (const [s, x, z] of born) this.add(s, x, z, this.year);
    for (let c = 0; c < sky.length; c++) if (hits[c]) sky[c] = lerp(sky[c], sum[c] / hits[c], 0.4);
    this.sucker();
  }

  /** Beech suckers from its roots, and low spruce and fir branches take root where they touch the ground. */
  private sucker(): void {
    const n = this.gridLiving;
    for (let i = 0; i < n; i++) {
      if (this.dbh[i] <= 0) continue;
      const id = STAND_SPECIES[this.species[i]].id;
      const beech = id === 'american_beech';
      const layers = (id === 'black_spruce' || id === 'balsam_fir') && this.stature[i] < 0.6;
      if ((!beech && !layers) || this.dbh[i] < (beech ? 14 : 3) || this.random() > (beech ? 0.0022 : 0.012)) continue;
      const a = this.random() * Math.PI * 2;
      const d = this.radius[i] * 0.5 + this.random() * (beech ? 6 : 0.9);
      const x = this.x[i] + Math.cos(a) * d;
      const z = this.z[i] + Math.sin(a) * d;
      if (!this.site.canRoot(x, z, !this.pondFull) || this.trunkWithin(x, z, 0.5) || (this.reachCut && inReach(x, z))) continue;
      this.add(this.species[i], x, z, this.year);
    }
  }

  /** Is there a trunk within `gap` metres of bark? */
  private trunkWithin(x: number, z: number, gap: number): boolean {
    let hit = false;
    this.near(x, z, gap + 0.7, (i, d) => {
      if (d < gap + this.dbh[i] * 0.006) hit = true;
    });
    return hit;
  }

  /** Visits living trees near a point. Uses this year's grid, so trees born since are not seen. */
  private near(x: number, z: number, reach: number, visit: (i: number, d: number) => void): void {
    const { gridW, gridD, cellStart, cellItems } = this;
    const { x0, z0 } = this.bounds;
    for (let k = Math.max(0, Math.floor((z - reach - z0) / CROWN_CELL)); k <= Math.min(gridD - 1, Math.floor((z + reach - z0) / CROWN_CELL)); k++) {
      for (let i = Math.max(0, Math.floor((x - reach - x0) / CROWN_CELL)); i <= Math.min(gridW - 1, Math.floor((x + reach - x0) / CROWN_CELL)); i++) {
        for (let q = cellStart[k * gridW + i]; q < cellStart[k * gridW + i + 1]; q++) {
          const t = cellItems[q];
          if (t >= this.gridLiving || this.dbh[t] <= 0) continue;
          const d = Math.hypot(this.x[t] - x, this.z[t] - z);
          if (d < reach) visit(t, d);
        }
      }
    }
  }

  // -------------------------------------------------------- growth and death

  private grow(): void {
    const { n, dbh, species, vigour, stature, birth, year, rings, recent, before, flags } = this;
    const slot = year % RINGS;
    const mid = (year + RINGS - 10) % RINGS;
    for (let i = 0; i < n; i++) {
      const d = dbh[i];
      if (d <= 0) continue;
      const s = species[i];
      const tolerance = TABLE.tolerance[s];
      const response = lightResponse(this.lightOf(i), tolerance);
      const limit = TABLE.maxDbh[s] * Math.min(1, 0.25 + 0.75 * stature[i]);
      const size = (0.4 + 0.6 * Math.min(1, d / 11)) * Math.max(0, 1 - (d / limit) ** 1.1);
      const ring = TABLE.growth[s] * vigour[i] * response * size * (flags[i] & FLAG_BROKEN ? 0.7 : 1);
      dbh[i] = d + ring;

      const r = i * RINGS;
      recent[i] += ring - rings[r + mid];
      before[i] += rings[r + mid] - rings[r + slot];
      rings[r + slot] = ring;
      const age = year - birth[i];
      if (age >= 26 && year > this.startYear + 40 && before[i] > 0.12 && recent[i] > 0.6) {
        const jump = recent[i] / before[i];
        if (jump > (d > 18 ? 1.5 : 1.9)) this.noteRelease(i, year - 9, jump);
      }

      // About 2 % of trees reach their greatest age; the shaded and the very old die faster.
      const lived = age / TABLE.maxAge[s];
      let p = 2.1 / TABLE.maxAge[s] + (lived > 0.4 ? 0.07 * lived ** 7 : 0);
      p += lerp(0.34, 0.085, tolerance) * Math.exp(-response * lerp(7, 15, tolerance));
      if (d < 6) p += 0.012;
      if (stature[i] < 0.3) p *= 0.6;
      if (this.random() < p) this.die(i, response < 0.25 ? 0.75 : 0.42);
    }
  }

  /** Keeps the two strongest releases, at least 15 years apart. */
  private noteRelease(i: number, year: number, strength: number): void {
    const { releaseA: a, releaseB: b, strengthA: sa, strengthB: sb } = this;
    const nearA = a[i] !== 0 && Math.abs(a[i] - year) < 15;
    const nearB = b[i] !== 0 && Math.abs(b[i] - year) < 15;
    const useA = nearA || (!nearB && (a[i] === 0 || (b[i] !== 0 && sa[i] < sb[i])));
    const years = useA ? a : b;
    const best = useA ? sa : sb;
    if (years[i] !== 0 && strength <= best[i]) return;
    years[i] = year;
    best[i] = strength;
  }

  /** Natural death: some stand as snags, others are blown over and take smaller neighbours with them. */
  private die(i: number, standing: number): void {
    if (this.dbh[i] < 9 || this.random() < standing) {
      this.stand(i);
      return;
    }
    // Ordinary storms here blow from the west, so tops point east; on steep ground trees also fall downhill.
    this.fall(i, 0.35 + (this.random() - 0.5) * 2, 'wind', 1.6);
  }

  private stand(i: number, standing = this.flags[i] & FLAG_BROKEN ? 0.65 : 1, year = this.year): void {
    if (this.year > 1880 && this.dbh[i] >= 11) {
      this.snags.push({ species: this.species[i], x: this.x[i], z: this.z[i], dbhCm: this.dbh[i], height: this.height[i], standing, deathYear: year });
    }
    this.dbh[i] = 0;
  }

  private fall(i: number, wind: number, cause: FallCause, slopePull: number): void {
    const x = this.x[i];
    const z = this.z[i];
    const h = this.height[i];
    const [sx, sz] = this.site.downhill(x, z);
    const a = Math.atan2(Math.sin(wind) + sz * slopePull, Math.cos(wind) + sx * slopePull);
    this.leaveLog(this.species[i], x, z, a, h * 0.92, this.dbh[i], cause);
    const wide = this.radius[i] * 0.8;
    this.dbh[i] = 0;
    if (cause !== 'wind') return;
    for (const t of [0.35, 0.65, 0.92]) {
      this.near(x + Math.cos(a) * h * t, z + Math.sin(a) * h * t, wide, (o) => {
        if (this.height[o] < h * 0.6 && this.random() < 0.4) this.dbh[o] = 0;
      });
    }
    this.scarify(x, z, 0.7);
  }

  private leaveLog(species: number, x: number, z: number, angle: number, length: number, dbhCm: number, cause: FallCause): void {
    if (dbhCm >= 16 && this.year > 1850) this.logs.push({ species, x, z, angle, length, dbhCm, fellYear: this.year, cause, decay: 0 });
  }

  /** Turns litter over to bare soil where roots tore out. */
  private scarify(x: number, z: number, amount: number): void {
    const k = this.site.nearest(x, z);
    this.bare[k] = Math.max(this.bare[k], amount);
  }

  /** Thunderstorm gusts open small gaps. */
  private windThrows(): void {
    const { bounds: b } = this;
    for (let gusts = this.areaHa * 0.03; this.random() < gusts; gusts--) {
      const x = b.x0 + this.random() * (b.x1 - b.x0);
      const z = b.z0 + this.random() * (b.z1 - b.z0);
      const r = 5 + 13 * this.random() ** 2;
      const angle = 0.35 + (this.random() - 0.5) * 1.2;
      this.near(x, z, r, (i, d) => {
        if (this.dbh[i] < 14 || this.random() > 0.8 * STAND_SPECIES[this.species[i]].wind * (1.15 - d / r)) return;
        this.fall(i, angle + (this.random() - 0.5) * 0.5, 'wind', 0.8);
      });
    }
  }

  private decay(): void {
    for (let k = 0; k < this.bare.length; k++) {
      this.bare[k] = fade(this.bare[k], 0.84);
      this.sod[k] = fade(this.sod[k], 0.955);
    }
    for (let l = 0; l < this.lotBare.length; l++) {
      this.lotBare[l] = fade(this.lotBare[l], 0.84);
      this.lotSod[l] = fade(this.lotSod[l], 0.945);
    }
    let kept = 0;
    for (const s of this.snags) {
      // Dead trees lose their tops first, then go over. Big ones last longest.
      const life = STAND_SPECIES[s.species].snagYears * (0.55 + s.dbhCm / 55);
      if (this.random() < 0.69 / life) {
        this.leaveLog(s.species, s.x, s.z, 0.35 + (this.random() - 0.5) * 3.4, s.height * s.standing * 0.95, s.dbhCm, 'decay');
        continue;
      }
      if (this.random() < 1.1 / life) s.standing = Math.max(0.12, s.standing * (0.55 + 0.4 * this.random()));
      this.snags[kept++] = s;
    }
    this.snags.length = kept;
  }

  // ------------------------------------------------------------------ history

  private happen(e: StandEvent): void {
    const { site, history, n } = this;
    const mask = e.mask;
    const lot = 'lot' in e ? e.lot : -1;
    /** Visits every living tree the event touches, with its strength there. */
    const each = (visit: (i: number, strength: number) => void): void => {
      for (let i = 0; i < n; i++) {
        if (this.dbh[i] <= 0 || (!mask && this.lot[i] !== lot)) continue;
        const m = mask ? site.sample(mask, this.x[i], this.z[i]) : site.sample(history.told, this.x[i], this.z[i]) < 0.5 ? 1 : 0;
        if (m > 0.01) visit(i, m);
      }
    };
    const raise = (field: Float32Array, amount: number): void => {
      if (mask) for (let k = 0; k < field.length; k++) field[k] = Math.max(field[k], mask[k] * amount);
    };
    switch (e.kind) {
      case 'clear':
        each((i, m) => {
          if (m > 0.5) this.dbh[i] = 0;
        });
        if (mask) raise(this.open, 1);
        else this.lotOpen[lot] = 1;
        break;
      case 'abandon':
        if (mask) {
          for (let k = 0; k < mask.length; k++) this.open[k] = Math.max(0, this.open[k] - mask[k]);
          raise(this.sod, e.sod);
        } else {
          this.lotOpen[lot] = 0;
          this.lotSod[lot] = e.sod;
        }
        break;
      case 'cut':
        if (e.final) {
          each((i) => {
            if (inReach(this.x[i], this.z[i])) this.dbh[i] = 0;
          });
          this.reachCut = true;
          break;
        }
        each((i, m) => {
          let p = lerp(e.small, e.big, smoothstep(9, 20, this.dbh[i]));
          if (e.sugar) p = STAND_SPECIES[this.species[i]].id === 'sugar_maple' ? p * 0.4 : Math.min(1, p * 1.7);
          if (this.random() < p * m) this.fell(i);
        });
        if (mask) raise(this.bare, 0.45);
        else this.lotBare[lot] = 0.45;
        break;
      case 'fire':
        each((i, m) => {
          // Thick bark saves the big oaks and pines; ledges and damp hollows leave cool spots where others live.
          const survives = 1 / (1 + Math.exp(-(this.dbh[i] - STAND_SPECIES[this.species[i]].fireDbh) / 4.5));
          const heat = lerp(0.55, 1, smoothstep(0.34, 0.48, fbm(this.x[i] * 0.045 - 20, this.z[i] * 0.045 + 7)));
          if (this.random() < (1 - survives) * m * heat) this.fell(i);
        });
        raise(this.bare, 1);
        break;
      case 'hurricane':
        this.hurricane(each);
        break;
      case 'ice':
        each((i, m) => {
          const sp = STAND_SPECIES[this.species[i]];
          if (this.dbh[i] < 5) return;
          // Damage was patchy: some stands lost most of their crowns, others a few branches.
          const load = m * sp.ice * smoothstep(4, 14, this.dbh[i]) * (0.35 + 1.5 * smoothstep(0.36, 0.6, fbm(this.x[i] * 0.03 + 12, this.z[i] * 0.03)));
          const roll = this.random();
          if (roll < 0.17 * load) this.stand(i, 0.15 + 0.45 * this.random(), e.year + 1);
          else if (roll < 0.52 * load) this.flags[i] |= FLAG_BROKEN;
          else if (sp.id.endsWith('birch') && this.dbh[i] < 16 && this.random() < 0.5 * m) this.bend(i, this.random() * Math.PI * 2);
        });
        break;
      case 'flood':
        each((i, m) => {
          if (m < 0.5) return;
          // Drowned trees stand dead in the water; on the banks the beavers cut what they could reach.
          if (!site.canRoot(this.x[i], this.z[i])) this.stand(i);
          else if (this.random() < (this.dbh[i] < 30 ? 0.85 : 0.35)) this.dbh[i] = 0;
        });
        this.pondFull = true;
        raise(this.open, 1);
        break;
    }
  }

  private hurricane(each: (visit: (i: number, strength: number) => void) => void): void {
    const pits = [...this.pits];
    each((i, m) => {
      const tall = smoothstep(5, 17, this.height[i]);
      // Where the whole canopy went over, it crushed most of what stood beneath.
      const p = m > 0.45 ? m * lerp(0.86, 0.93, tall) : m * tall * STAND_SPECIES[this.species[i]].wind;
      if (this.random() > p) {
        if (m > 0.3 && this.random() < 0.3) this.bend(i, HURRICANE_FALL + (this.random() - 0.5) * 0.5);
        return;
      }
      const pit = this.dbh[i] > 22 ? nearestPit(pits, this.x[i], this.z[i]) : -1;
      this.scarify(this.x[i], this.z[i], 0.9);
      if (pit >= 0) {
        // The trunk lies out from its root mound, just northwest of the pit.
        this.x[i] = pits[pit].x - 1.5;
        this.z[i] = pits[pit].z - 1.5;
        pits.splice(pit, 1);
      } else if (this.dbh[i] > 14 && this.random() < 0.2) {
        this.sproutFrom(i, 0.5);
        this.stand(i, 0.15 + 0.35 * this.random());
        return;
      }
      this.fall(i, HURRICANE_FALL + (this.random() - 0.5) * 0.45, 'hurricane', 0);
    });
  }

  private bend(i: number, angle: number): void {
    this.flags[i] |= FLAG_LEAN;
    this.lean[i] = angle;
  }

  /** Cut or burned to the ground; hardwoods come back from the stump. */
  private fell(i: number): void {
    this.sproutFrom(i, 1);
    this.dbh[i] = 0;
  }

  private sproutFrom(i: number, chance: number): void {
    const s = this.species[i];
    const [likely, half] = STAND_SPECIES[s].sprout;
    const d = this.dbh[i];
    if (d < 5 || this.random() > (chance * likely) / (1 + Math.exp((d - half) / (half * 0.22)))) return;
    const id = this.nextClump++;
    const stems = 2 + Math.floor(this.random() * 2.99);
    const turn = this.random() * Math.PI * 2;
    // Shoots ring the stump and lean out from it.
    const ring = 0.28 + d * 0.006;
    for (let k = 0; k < stems; k++) {
      const a = turn + ((k + (this.random() - 0.5) * 0.5) / stems) * Math.PI * 2;
      const x = this.x[i] + Math.cos(a) * ring;
      const z = this.z[i] + Math.sin(a) * ring;
      const t = this.site.canRoot(x, z, !this.pondFull) ? this.add(s, x, z, this.year + 1, id) : -1;
      if (t < 0) continue;
      this.dbh[t] = 1.1;
      this.bend(t, a);
    }
  }

  // ------------------------------------------------------------- bookkeeping

  /** Drops the dead and stores the living in the order of their cells, which keeps the yearly loop fast. */
  private compact(): void {
    const { gridW, n } = this;
    const { x0, z0 } = this.bounds;
    const key = new Int32Array(n);
    const alive: number[] = [];
    for (let i = 0; i < n; i++) {
      if (this.dbh[i] <= 0) continue;
      alive.push(i);
      key[i] = Math.floor((this.z[i] - z0) / CROWN_CELL) * gridW + Math.floor((this.x[i] - x0) / CROWN_CELL);
    }
    alive.sort((a, b) => key[a] - key[b] || a - b);
    for (const field of this.perTree) {
      const copy = field.slice(0, n);
      for (let k = 0; k < alive.length; k++) field[k] = copy[alive[k]];
    }
    const rings = this.rings.slice(0, n * RINGS);
    for (let k = 0; k < alive.length; k++) {
      const from = alive[k] * RINGS;
      for (let r = 0; r < RINGS; r++) this.rings[k * RINGS + r] = rings[from + r];
    }
    this.n = alive.length;
  }

  result(): StandResult {
    const stems = new Map<number, number>();
    for (let i = 0; i < this.n; i++) if (this.clump[i]) stems.set(this.clump[i], (stems.get(this.clump[i]) ?? 0) + 1);
    const trees: StandTree[] = [];
    for (let i = 0; i < this.n; i++) {
      trees.push({
        species: this.species[i],
        x: this.x[i],
        z: this.z[i],
        dbhCm: this.dbh[i],
        height: this.height[i],
        birthYear: this.birth[i],
        releases: [this.releaseA[i], this.releaseB[i]].filter((y) => y > 0).sort((a, b) => a - b),
        sprout: (stems.get(this.clump[i]) ?? 0) > 1 ? this.clump[i] : 0,
        brokenTop: (this.flags[i] & FLAG_BROKEN) !== 0,
        lean: this.flags[i] & FLAG_LEAN ? this.lean[i] : null,
        light: this.lightOf(i),
      });
    }
    const end = this.year - 1;
    const logs = this.logs
      .map((l) => ({ ...l, decay: (end - l.fellYear) / (STAND_SPECIES[l.species].logYears * (0.55 + l.dbhCm / 65)) }))
      .filter((l) => l.decay < 1);
    return { year: end, bounds: this.bounds, trees, snags: this.snags, logs };
  }
}

const fade = (v: number, rate: number): number => (v < 0.005 ? 0 : v * rate);

function inReach(x: number, z: number): boolean {
  return Math.abs(x) < REACH_HALF && Math.abs(z) < REACH_HALF;
}

function nearestPit(pits: ReadonlyArray<{ x: number; z: number }>, x: number, z: number): number {
  let best = -1;
  let bestD = 5.5;
  pits.forEach((p, k) => {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  });
  return best;
}

export function growStands(valley: Valley, options: StandOptions = {}): StandResult {
  const model = new StandModel(valley, options);
  model.run(PRESENT_YEAR, options.onYear);
  return model.result();
}
