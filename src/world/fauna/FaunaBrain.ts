/**
 * Who lives where, and what each animal is doing. Pure TypeScript: no rendering, no global randomness, so
 * the same seed and the same player always meet the same animals.
 */
import type { DayPart, FaunaRecord, HabitatId, WorldQuery } from '../../nature/types';
import { Rng } from '../../sim/Rng';
import type { Season } from '../../sim/Types';
import { traitsOf, type Traits } from './FaunaTraits';
import type { Pose } from './models/Rig';

export interface FaunaContext {
  x: number;
  y: number;
  z: number;
  forwardX: number;
  forwardZ: number;
  /** Player speed (m/s). */
  speed: number;
  crouching: boolean;
  season: Season;
  dayPart: DayPart;
  /** 0 – 1, or whether a storm is blowing. */
  storm: number | boolean;
  /** 0 – 1 condition of the brook. */
  health: number;
}

export type Activity = 'perched' | 'singing' | 'foraging' | 'in flight' | 'swimming' | 'resting' | 'alert' | 'walking' | 'fleeing' | 'climbing' | 'basking';

/** What a perched animal is sitting on, so it can be drawn. */
export interface Support {
  kind: 'branch' | 'stem' | 'trunk';
  /** Where it springs from: the trunk surface, or the ground. */
  x: number;
  y: number;
  z: number;
  /** End beyond the animal. */
  tipX: number;
  tipY: number;
  tipZ: number;
}

interface Spot {
  x: number;
  y: number;
  z: number;
  heading: number;
  tilt: number;
  support: Support | null;
}

type Task =
  | { kind: 'stay'; pose: Pose; state: Activity }
  | { kind: 'go'; x: number; z: number; speed: number; state: Activity; stuck: number }
  | { kind: 'fly'; from: Spot; to: Spot; f: number; dist: number; arc: number; speed: number; pose: Pose; state: Activity }
  | { kind: 'soar'; x: number; z: number; r: number; h: number; angle: number; dir: number }
  | { kind: 'flutter'; x: number; y: number; z: number }
  | { kind: 'climb'; y: number; speed: number }
  | { kind: 'dive' };

export interface Individual {
  readonly key: number;
  readonly record: FaunaRecord;
  readonly traits: Traits;
  readonly flock: number;
  readonly rng: Rng;
  x: number;
  y: number;
  z: number;
  /** rotation.y, facing +Z at 0. */
  heading: number;
  /** Body pitch (radians, nose up negative) and roll. */
  tilt: number;
  bank: number;
  speed: number;
  pose: Pose;
  state: Activity;
  /** Under water or in a hole: present but not visible. */
  hidden: boolean;
  support: Support | null;
  task: Task;
  timer: number;
  homeX: number;
  homeZ: number;
  /** 0 wary – 1 used to a quiet observer. */
  calm: number;
  /** Seconds until it reacts to a companion's alarm; Infinity when none. */
  alarm: number;
  callIn: number;
  age: number;
  life: number;
  size: number;
  /** Placed on purpose: stays whatever the season or hour. */
  pinned: boolean;
}

/* ---------------------------------------------------------------- who can be here */

const RARITY_WEIGHT = [1, 1, 0.68, 0.42, 0.2, 0.09];

const wet = (storm: number | boolean): number => Math.min(1, Math.max(0, Number(storm)));

/** Relative likelihood of meeting a species in a habitat right now; 0 when it cannot be here. */
export function abundance(record: FaunaRecord, habitat: HabitatId, c: Pick<FaunaContext, 'season' | 'dayPart' | 'storm' | 'health'>): number {
  if (!record.habitats.includes(habitat) || !record.seasons.includes(c.season)) return 0;
  const t = traitsOf(record);
  const hour = record.active.includes(c.dayPart) ? 1 : t.roosts;
  const weather = 1 + (t.rain - 1) * wet(c.storm);
  const brook = Math.min(1, Math.max(0, (c.health - 0.15) / 0.6));
  return hour * weather * (1 - t.waterNeed + t.waterNeed * brook) * (RARITY_WEIGHT[Math.round(record.rarity)] ?? 0.2);
}

/** Distance (m) at which an animal gives way to the player. Slow, low and quiet gets much closer. */
export function flightDistance(t: Traits, speed: number, crouching: boolean, calm: number): number {
  const haste = 0.32 + 0.68 * Math.min(1, speed / 3) + (speed > 4.5 ? 0.5 : 0);
  return t.wary * haste * (crouching ? 0.45 : 1) * (1 - 0.45 * calm);
}

/* ---------------------------------------------------------------- behaviour */

const TAU = Math.PI * 2;
const MIN_SPAWN = 12;
const DESPAWN = 130;
/** Large animals and birds of open ground may also be about well beyond that, for those who look with glasses. */
const FAR_OFF = 260;
const FAR_CAST = 4;
const TARGET = 18;
const CEILING = 22;
const VIEW_RANGE = 45;
/** Share of the living cast each broad kind may fill, so no walk is all sparrows. */
const KIND_LIMIT = { bird: 9, mammal: 6, cold: 6, small: 7 } as const;

type Kind = keyof typeof KIND_LIMIT;
const kindOf = (r: FaunaRecord): Kind => (r.group === 'bird' ? 'bird' : r.group === 'mammal' ? 'mammal' : r.group === 'insect' || r.group === 'other_invertebrate' ? 'small' : 'cold');

const OPEN_GROUND: ReadonlySet<HabitatId> = new Set(['meadow', 'old_field', 'alder_bank', 'bog', 'beaver_pond', 'alpine', 'krummholz', 'stream']);
/** Kinds that can be watched from right across the valley. */
const seenFar = (a: Individual): boolean => a.pinned || a.traits.near >= 90;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Approximate trunk radius (m) of a tree at a height above its base. */
export const trunkRadius = (treeHeight: number, h: number): number => 0.02 + 0.013 * treeHeight * Math.max(0.1, 1 - h / treeHeight);

export class FaunaBrain {
  readonly animals: Individual[] = [];
  /** Heard calls: who, where, and how loud (0 – 1) at the player's ear. */
  onCall: ((record: FaunaRecord, position: { x: number; y: number; z: number }, volume: number) => void) | null = null;

  private readonly records: readonly FaunaRecord[];
  private readonly byId: Map<string, FaunaRecord>;
  private readonly world: WorldQuery;
  private readonly rng: Rng;
  private readonly farRng: Rng;
  private readonly recent: string[] = [];
  private nextKey = 1;
  private nextFlock = 1;
  private spawnIn = 0;
  private censusIn = 0;
  private farIn = 6;
  private started = false;

  constructor(records: readonly FaunaRecord[], world: WorldQuery, seed = 20_240_501) {
    this.records = records;
    this.byId = new Map(records.map((r) => [r.id, r]));
    this.world = world;
    this.rng = new Rng(seed);
    this.farRng = new Rng(seed + 77);
  }

  update(dt: number, ctx: FaunaContext): void {
    const step = Math.min(dt, 0.1);
    this.populate(step, ctx);
    for (const a of this.animals) this.step(a, step, ctx);
  }

  /** Places a species near a point regardless of season or habitat; null when the id is unknown or no footing exists. */
  spawn(id: string, x: number, z: number): Individual | null {
    const record = this.byId.get(id);
    const one = record ? this.place(record, x, z, this.nextFlock++) : null;
    if (one) one.pinned = true;
    return one;
  }

  /* ---- terrain ---- */

  private depth(x: number, z: number): number {
    const w = this.world.waterAt(x, z);
    return w === null ? 0 : Math.max(0, w - this.world.heightAt(x, z));
  }

  private floats(t: Traits, x: number, z: number): boolean {
    return this.world.waterAt(x, z) !== null && this.depth(x, z) >= t.float;
  }

  /** Whether a species may stand or swim at a point: this is what keeps deer dry and fish wet. */
  allowed(t: Traits, x: number, z: number): boolean {
    const w = this.world.waterAt(x, z);
    const swims = t.niche === 'surface' || t.niche === 'underwater';
    if (swims && !t.amphibious) return this.floats(t, x, z);
    if (w === null) return !swims || this.shoreWithin(x, z, 5);
    return t.amphibious ? true : t.wade > 0 && this.depth(x, z) <= t.wade;
  }

  private shoreWithin(x: number, z: number, r: number): boolean {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      if (this.world.waterAt(x + Math.cos(a) * r, z + Math.sin(a) * r) !== null) return true;
      if (r > 3 && this.world.waterAt(x + Math.cos(a) * r * 0.5, z + Math.sin(a) * r * 0.5) !== null) return true;
    }
    return false;
  }

  /** First point in widening rings that satisfies a test. */
  private search(rng: Rng, x: number, z: number, reach: number, test: (x: number, z: number) => boolean): [number, number] | null {
    if (test(x, z)) return [x, z];
    const turn = rng.next() * TAU;
    for (let r = 1.2; r <= reach; r *= 1.45) {
      for (let i = 0; i < 10; i++) {
        const a = turn + (i / 10) * TAU;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (test(px, pz)) return [px, pz];
      }
    }
    return null;
  }

  private surfaceY(t: Traits, x: number, z: number): number {
    const ground = this.world.heightAt(x, z);
    const w = this.world.waterAt(x, z);
    if (w === null) return ground;
    if (t.niche === 'underwater') {
      const d = Math.max(0, w - ground);
      // Bottom huggers rest on the gravel; the rest hold in mid-water.
      return t.swim === 0.35 ? ground + 0.005 : ground + d * 0.45;
    }
    return t.amphibious || t.niche === 'surface' ? (this.floats(t, x, z) ? w : Math.max(ground, w - 0.02)) : ground;
  }

  private groundSpot(a: Pick<Individual, 'traits' | 'rng'>, x: number, z: number): Spot | null {
    const p = this.search(a.rng, x, z, 14, (px, pz) => this.allowed(a.traits, px, pz));
    return p && { x: p[0], y: this.surfaceY(a.traits, p[0], p[1]), z: p[1], heading: a.rng.next() * TAU, tilt: 0, support: null };
  }

  private stemSpot(a: Pick<Individual, 'traits' | 'rng'>, x: number, z: number): Spot | null {
    const p = this.search(a.rng, x, z, 14, (px, pz) => this.world.waterAt(px, pz) === null);
    if (!p) return null;
    const [lo, hi] = a.traits.height;
    const h = Math.min(1.3, lo + (hi - lo) * a.rng.next());
    const y = this.world.heightAt(p[0], p[1]);
    const heading = a.rng.next() * TAU;
    return { x: p[0], y: y + h, z: p[1], heading, tilt: 0, support: { kind: 'stem', x: p[0] - 0.05, y, z: p[1] - 0.03, tipX: p[0] + 0.008, tipY: y + h + 0.05, tipZ: p[1] + 0.005 } };
  }

  /** A perch on a side branch, or a hold on the bark for climbers and clingers. */
  private treeSpot(a: Pick<Individual, 'traits' | 'rng' | 'record' | 'size'>, x: number, z: number, radius: number, cling = a.traits.niche === 'trunk'): Spot | null {
    const trees = this.world.treesNear(x, z, radius).filter((t) => t.height > 2.5);
    const tree = a.rng.pick(trees);
    if (!tree) return null;
    const [lo, hi] = a.traits.height;
    const h = Math.max(0.5, Math.min(tree.height * 0.72, (lo || 2) + ((hi || 5) - (lo || 2)) * a.rng.next()));
    const r = trunkRadius(tree.height, h);
    const angle = a.rng.next() * TAU;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const y = tree.y + h;
    if (cling) {
      // Woodpeckers and roosting bats are modelled upright; everything else is tipped up against the bark.
      const upright = a.record.group === 'bird' || a.record.group === 'mammal';
      const roost = upright && a.traits.niche === 'air';
      const support: Support = { kind: 'trunk', x: tree.x, y: tree.y, z: tree.z, tipX: tree.x, tipY: tree.y + tree.height, tipZ: tree.z };
      return { x: tree.x + dx * r, y, z: tree.z + dz * r, heading: roost ? angle : angle + Math.PI, tilt: upright ? 0 : -Math.PI / 2, support };
    }
    const reach = r + 0.3 + a.size * 0.7 + a.rng.next() * 0.5;
    const end = reach + 0.25 + a.size * 0.5;
    const support: Support = { kind: 'branch', x: tree.x + dx * r * 0.6, y: y - (reach - r * 0.6) * 0.12, z: tree.z + dz * r * 0.6, tipX: tree.x + dx * end, tipY: y + (end - reach) * 0.12, tipZ: tree.z + dz * end };
    return { x: tree.x + dx * reach, y, z: tree.z + dz * reach, heading: angle + (a.rng.next() < 0.5 ? 1 : -1) * (Math.PI / 2 + (a.rng.next() - 0.5) * 0.7), tilt: 0, support };
  }

  /** A natural starting place for a species near a point. */
  private site(a: Pick<Individual, 'traits' | 'rng' | 'record' | 'size'>, x: number, z: number): Spot | null {
    const { traits: t, rng } = a;
    const at = (p: [number, number] | null, y?: (px: number, pz: number) => number): Spot | null =>
      p && { x: p[0], y: y ? y(p[0], p[1]) : this.surfaceY(t, p[0], p[1]), z: p[1], heading: rng.next() * TAU, tilt: 0, support: null };
    switch (t.niche) {
      case 'surface':
      case 'underwater':
        return at(this.search(rng, x, z, 16, (px, pz) => this.floats(t, px, pz)));
      case 'shore':
        return at(this.search(rng, x, z, 16, (px, pz) => this.world.waterAt(px, pz) === null && this.shoreWithin(px, pz, 2.2)));
      case 'tree':
        return (t.waterNeed > 0.4 ? this.waterTreeSpot(a, x, z) : this.treeSpot(a, x, z, 14)) ?? (t.groundFeeder ? this.groundSpot(a, x, z) : null);
      case 'trunk':
        return this.treeSpot(a, x, z, 14);
      case 'stem':
        return this.stemSpot(a, x, z);
      case 'web': {
        const [lo, hi] = t.height;
        const h = lo + (hi - lo) * rng.next();
        return at(this.search(rng, x, z, 8, (px, pz) => this.world.waterAt(px, pz) === null), (px, pz) => this.world.heightAt(px, pz) + h);
      }
      case 'air':
      case 'sky': {
        const p = t.waterNeed > 0.4 ? this.search(rng, x, z, 16, (px, pz) => this.shoreWithin(px, pz, 2.5)) : ([x, z] as [number, number]);
        const h = t.height[0] + (t.height[1] - t.height[0]) * rng.next();
        return at(p, (px, pz) => this.airBase(px, pz) + h);
      }
      default:
        return this.groundSpot(a, x, z);
    }
  }

  private waterTreeSpot(a: Pick<Individual, 'traits' | 'rng' | 'record' | 'size'>, x: number, z: number): Spot | null {
    const w = this.search(a.rng, x, z, 18, (px, pz) => this.world.waterAt(px, pz) !== null);
    return w && this.treeSpot(a, w[0], w[1], 7);
  }

  private airBase(x: number, z: number): number {
    return Math.max(this.world.heightAt(x, z), this.world.waterAt(x, z) ?? -Infinity);
  }

  /* ---- population ---- */

  private inView(ctx: FaunaContext, x: number, z: number): boolean {
    const dx = x - ctx.x;
    const dz = z - ctx.z;
    const d = Math.hypot(dx, dz);
    const f = Math.hypot(ctx.forwardX, ctx.forwardZ) || 1;
    return d < VIEW_RANGE && (d < 1 || (dx * ctx.forwardX + dz * ctx.forwardZ) / (d * f) > 0.3);
  }

  private populate(dt: number, ctx: FaunaContext): void {
    this.censusIn -= dt;
    if (this.censusIn <= 0) {
      this.censusIn = 0.5;
      this.census(ctx);
    }
    this.farIn -= dt;
    if (this.farIn <= 0) {
      this.farIn = 5 + this.farRng.next() * 9;
      this.distantArrival(ctx);
    }
    this.spawnIn -= dt;
    if (this.started && (this.spawnIn > 0 || this.closeBy(ctx) >= TARGET)) return;
    let tries = this.started ? 5 : 220;
    const goal = this.started ? this.animals.length + 1 : TARGET - 2;
    const about = this.started ? this.closeBy(ctx) : 0;
    this.started = true;
    this.spawnIn = about < 14 ? 0.15 : 1.5 + this.rng.next() * 3;
    while (tries-- > 0 && this.animals.length < goal) this.tryArrival(ctx);
  }

  private census(ctx: FaunaContext): void {
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      const d = Math.hypot(a.x - ctx.x, a.z - ctx.z);
      const seen = !a.hidden && this.inView(ctx, a.x, a.z);
      const inSeason = a.record.seasons.includes(ctx.season);
      const rightHour = a.record.active.includes(ctx.dayPart) || a.traits.roosts > 0.25;
      const stale = !a.pinned && !seen && d > 20 && (!inSeason || (!rightHour && a.age > 8) || a.age > a.life);
      if (d > (seenFar(a) ? FAR_OFF : DESPAWN) || stale) this.animals.splice(i, 1);
    }
  }

  /** Animals within ordinary range: those far off do not take the place of any near by. */
  private closeBy(ctx: FaunaContext): number {
    let n = 0;
    for (const a of this.animals) if (Math.hypot(a.x - ctx.x, a.z - ctx.z) < DESPAWN) n++;
    return n;
  }

  /**
   * Now and then something large steps out on open ground far across the valley. It keeps its own dice, so the
   * animals near the player are the same with or without it.
   */
  private distantArrival(ctx: FaunaContext): void {
    if (this.animals.length - this.closeBy(ctx) >= FAR_CAST || this.animals.length >= CEILING + FAR_CAST) return;
    const rng = this.farRng;
    for (let i = 0; i < 12; i++) {
      const angle = rng.next() * TAU;
      const d = 135 + 95 * rng.next();
      const x = ctx.x + Math.cos(angle) * d;
      const z = ctx.z + Math.sin(angle) * d;
      const habitat = this.world.habitatAt(x, z);
      if (!OPEN_GROUND.has(habitat)) continue;
      const able = this.records.filter((r) => traitsOf(r).near >= 90 && !this.animals.some((a) => a.record.id === r.id));
      const weights = able.map((r) => abundance(r, habitat, ctx));
      let pick = rng.next() * weights.reduce((s, w) => s + w, 0);
      const record = able.find((_, k) => (pick -= weights[k]) < 0 && weights[k] > 0);
      if (!record) continue;
      const [lo, hi] = traitsOf(record).group;
      const flock = this.nextFlock++;
      for (let k = lo + Math.floor(rng.next() * (Math.min(3, hi) - lo + 1)); k > 0; k--) this.place(record, x + rng.next() * 7, z + rng.next() * 7, flock, undefined, rng);
      return;
    }
  }

  private tryArrival(ctx: FaunaContext): void {
    const { rng } = this;
    const angle = rng.next() * TAU;
    // Denser close by: small creatures only count if the player can walk up to them.
    const d = MIN_SPAWN + 2 + (95 - MIN_SPAWN - 4) * rng.next() ** 1.7;
    let x = ctx.x + Math.cos(angle) * d;
    let z = ctx.z + Math.sin(angle) * d;
    // Brooks and pools are narrow, so look for them on purpose.
    if (rng.next() < 0.35) {
      const w = this.search(rng, x, z, 16, (px, pz) => this.world.waterAt(px, pz) !== null);
      if (w) [x, z] = w;
    }
    const habitat = this.world.habitatAt(x, z);
    const dist = Math.hypot(x - ctx.x, z - ctx.z);
    const present = new Map<string, number>();
    const kinds: Record<Kind, number> = { bird: 0, mammal: 0, cold: 0, small: 0 };
    for (const a of this.animals) {
      present.set(a.record.id, (present.get(a.record.id) ?? 0) + 1);
      kinds[kindOf(a.record)]++;
    }
    let total = 0;
    const weights = this.records.map((r) => {
      const t = traitsOf(r);
      if (dist > t.near || kinds[kindOf(r)] >= KIND_LIMIT[kindOf(r)]) return 0;
      if (present.has(r.id)) return 0;
      const again = this.recent.includes(r.id) ? 0.25 : 1;
      const w = abundance(r, habitat, ctx) * again;
      total += w;
      return w;
    });
    let record: FaunaRecord | undefined;
    if (total > 0) {
      let pick = rng.next() * total;
      record = this.records.find((_, i) => (pick -= weights[i]) < 0 && weights[i] > 0);
    } else if (this.animals.length < 14) {
      // A poor season or hour: let the few species that are about appear more than once.
      // Large and solitary animals stay single: three moose in one clearing would be a zoo.
      const able = this.records.filter((r) => {
        const t = traitsOf(r);
        const social = t.group[1] > 1 && r.lengthCm < 60;
        return (present.get(r.id) ?? 0) < (social ? 6 : r.lengthCm < 35 ? 2 : 0) && dist <= t.near && abundance(r, habitat, ctx) > 0;
      });
      record = rng.pick(able);
    }
    if (!record) return;
    const t = traitsOf(record);
    const [lo, hi] = t.group;
    const size = Math.min(CEILING - this.animals.length, lo + Math.floor(rng.next() * (hi - lo + 1)));
    const flock = this.nextFlock++;
    let first: Individual | null = null;
    for (let i = 0; i < size; i++) {
      const spread = i ? 1.5 + (t.near / 60) * 4 * rng.next() : 0;
      const a = rng.next() * TAU;
      const px: number = (first?.x ?? x) + Math.cos(a) * spread;
      const pz: number = (first?.z ?? z) + Math.sin(a) * spread;
      const made = this.place(record, px, pz, flock, (sx, sz) => {
        const far = Math.hypot(sx - ctx.x, sz - ctx.z);
        return far >= MIN_SPAWN && far <= 95 && !this.inView(ctx, sx, sz);
      });
      if (!made && !first) return;
      first ??= made;
    }
    this.recent.push(record.id);
    if (this.recent.length > 8) this.recent.shift();
  }

  private place(record: FaunaRecord, x: number, z: number, flock: number, fits: (x: number, z: number) => boolean = () => true, dice = this.rng): Individual | null {
    const traits = traitsOf(record);
    const rng = new Rng(Math.floor(dice.next() * 4294967296));
    const size = record.lengthCm / 100;
    const s = this.site({ traits, rng, record, size }, x, z);
    if (!s || !fits(s.x, s.z)) return null;
    const a: Individual = {
      key: this.nextKey++,
      record,
      traits,
      flock,
      rng,
      x: s.x,
      y: s.y,
      z: s.z,
      heading: s.heading,
      tilt: s.tilt,
      bank: 0,
      speed: 0,
      pose: 'idle',
      state: 'resting',
      hidden: false,
      support: s.support,
      task: { kind: 'stay', pose: 'idle', state: 'resting' },
      timer: 0,
      homeX: s.x,
      homeZ: s.z,
      calm: 0,
      alarm: Infinity,
      callIn: 1 + rng.next() * 5,
      age: 0,
      life: 110 + rng.next() * 200,
      size,
      pinned: false,
    };
    if (traits.niche === 'web') this.stay(a, 'idle', 'resting', 1e6);
    this.animals.push(a);
    return a;
  }

  /* ---- one animal ---- */

  private leader(a: Individual): Individual {
    return this.animals.find((o) => o.flock === a.flock) ?? a;
  }

  private stay(a: Individual, pose: Pose, state: Activity, seconds: number): void {
    a.task = { kind: 'stay', pose, state };
    a.timer = seconds;
  }

  private go(a: Individual, x: number, z: number, speed: number, state: Activity): void {
    a.task = { kind: 'go', x, z, speed, state, stuck: 0 };
    a.timer = Math.hypot(x - a.x, z - a.z) / Math.max(0.01, speed) + 4;
    a.support = null;
  }

  private fly(a: Individual, to: Spot, state: Activity = 'in flight', pose: Pose = 'fly', speed = a.traits.fly): void {
    const dist = Math.hypot(to.x - a.x, to.y - a.y, to.z - a.z);
    const from: Spot = { x: a.x, y: a.y, z: a.z, heading: a.heading, tilt: a.tilt, support: null };
    a.task = { kind: 'fly', from, to, f: 0, dist: Math.max(0.05, dist), arc: Math.min(5, dist * 0.12), speed: Math.max(0.5, speed), pose, state };
    a.timer = Infinity;
    a.support = null;
  }

  private step(a: Individual, dt: number, ctx: FaunaContext): void {
    a.age += dt;
    a.timer -= dt;
    this.react(a, dt, ctx);
    if (a.timer <= 0) this.decide(a, ctx);
    this.act(a, dt);
    this.speak(a, dt, ctx);
  }

  /** Watches the player: settle, look up, or leave. */
  private react(a: Individual, dt: number, ctx: FaunaContext): void {
    const t = a.traits;
    const dx = a.x - ctx.x;
    const dz = a.z - ctx.z;
    const d = Math.hypot(dx, a.y - ctx.y > 3 ? a.y - ctx.y : 0, dz);
    const quiet = ctx.speed < (ctx.crouching ? 1.7 : 0.8);
    a.calm = Math.min(1, Math.max(0, a.calm + (d < t.wary * 2.5 ? (quiet ? dt / 25 : -dt / 6) : -dt / 60)));
    if (a.alarm < Infinity) {
      a.alarm -= dt;
      if (a.alarm <= 0) {
        a.alarm = Infinity;
        this.flee(a, ctx);
      }
      return;
    }
    const busy = a.state === 'fleeing' || a.task.kind === 'dive' || a.task.kind === 'soar' || a.task.kind === 'climb' || (a.task.kind === 'fly' && a.task.f < 0.9);
    if (busy) return;
    const near = flightDistance(t, ctx.speed, ctx.crouching, a.calm);
    if (d < near) {
      if (t.escape === 'freeze') {
        if (a.state !== 'alert') this.stay(a, 'alert', 'alert', 4 + a.rng.next() * 4);
        return;
      }
      this.flee(a, ctx);
      for (const o of this.animals) if (o !== a && o.flock === a.flock && o.alarm === Infinity) o.alarm = 0.08 + a.rng.next() * 0.55;
    } else if (d < near * 1.8 && ctx.speed > 0.4 && t.niche !== 'air' && t.niche !== 'underwater' && a.task.kind !== 'fly') {
      if (a.state !== 'alert') this.stay(a, 'alert', 'alert', 2.5 + a.rng.next() * 3);
      // Quadrupeds and ground birds turn to face what worries them.
      if (!a.support) a.heading += wrap(Math.atan2(-dx, -dz) - a.heading) * Math.min(1, dt * 2.5);
    }
  }

  private flee(a: Individual, ctx: FaunaContext): void {
    const { traits: t, rng } = a;
    const away = Math.atan2(a.z - ctx.z, a.x - ctx.x) + (rng.next() - 0.5) * 1.1;
    const reach = Math.min(70, Math.max(3, t.wary * 2.2) * (0.8 + rng.next() * 0.6));
    const x = a.x + Math.cos(away) * reach;
    const z = a.z + Math.sin(away) * reach;
    a.calm = 0;
    if (a.record.call && rng.next() < 0.4) a.callIn = Math.min(a.callIn, 0.2);
    switch (t.escape) {
      case 'fly': {
        const down = t.niche === 'ground' || t.niche === 'shore' || t.niche === 'surface' || t.niche === 'stem';
        const to = t.niche === 'air' ? this.airSpot(a, x, z) : down ? this.site(a, x, z) : (this.treeSpot(a, x, z, 14) ?? this.site(a, x, z));
        if (to) this.fly(a, to, 'fleeing');
        else this.go(a, x, z, t.run, 'fleeing');
        a.homeX = x;
        a.homeZ = z;
        return;
      }
      case 'climb': {
        const tree = this.world.treesNear(a.x, a.z, 14).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
        if (tree && a.support?.kind !== 'trunk') {
          // Swing round to the far side of the trunk before climbing.
          const side = Math.atan2(tree.x - ctx.x, tree.z - ctx.z);
          const r = trunkRadius(tree.height, 0.5);
          const gx = tree.x + Math.sin(side) * r;
          const gz = tree.z + Math.cos(side) * r;
          if (this.world.waterAt(gx, gz) === null) {
            this.go(a, gx, gz, t.run, 'fleeing');
            a.support = null;
            a.homeX = tree.x;
            a.homeZ = tree.z;
            this.pendingClimb.set(a.key, tree);
            return;
          }
        }
        if (a.support) {
          a.task = { kind: 'climb', y: a.y + 2 + rng.next() * 2, speed: t.run * 0.4 };
          a.timer = 8;
          return;
        }
        break;
      }
      case 'dive':
        if (t.niche === 'surface' && this.floats(t, a.x, a.z)) {
          a.task = { kind: 'dive' };
          a.timer = 7 + rng.next() * 9;
          return;
        }
        break;
      case 'leap': {
        const w = this.search(rng, a.x, a.z, 3.2, (px, pz) => this.floats(t, px, pz));
        if (w && !this.floats(t, a.x, a.z)) {
          this.fly(a, { x: w[0], y: this.surfaceY(t, w[0], w[1]), z: w[1], heading: a.heading, tilt: 0, support: null }, 'fleeing', 'run', 2.6);
          return;
        }
        if (w) {
          a.task = { kind: 'dive' };
          a.timer = 6 + rng.next() * 8;
          return;
        }
        break;
      }
    }
    const swims = t.niche === 'underwater' || t.niche === 'surface';
    const [gx, gz] = this.openTarget(a, away, reach);
    this.go(a, gx, gz, swims ? Math.max(t.run * 0.6, t.swim * 3.5) : t.run, 'fleeing');
    a.homeX = gx;
    a.homeZ = gz;
  }

  private readonly pendingClimb = new Map<number, { x: number; y: number; z: number; height: number }>();

  /** Farthest reachable point near a bearing, without crossing onto forbidden ground. */
  private openTarget(a: Individual, bearing: number, reach: number): [number, number] {
    let best: [number, number] = [a.x, a.z];
    let bestD = 0;
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
      const c = Math.cos(bearing + turn);
      const s = Math.sin(bearing + turn);
      let d = 0;
      const stride = Math.max(0.4, reach / 14);
      while (d < reach && this.allowed(a.traits, a.x + c * (d + stride), a.z + s * (d + stride))) d += stride;
      const score = d * (1 - Math.abs(turn) * 0.2);
      if (score > bestD) {
        bestD = score;
        best = [a.x + c * d, a.z + s * d];
      }
      if (d >= reach) break;
    }
    return best;
  }

  private airSpot(a: Individual, x: number, z: number): Spot {
    const [lo, hi] = a.traits.height;
    return { x, y: this.airBase(x, z) + lo + (hi - lo) * a.rng.next(), z, heading: a.heading, tilt: 0, support: null };
  }

  /** Picks the next thing to do. */
  private decide(a: Individual, ctx: FaunaContext): void {
    const { traits: t, rng, record } = a;
    const climb = this.pendingClimb.get(a.key);
    if (climb) this.pendingClimb.delete(a.key);
    const awake = record.active.includes(ctx.dayPart) && !(wet(ctx.storm) > 0.5 && t.rain < 0.5);
    const lead = this.leader(a);
    const roll = rng.next();
    // Followers keep to their leader; leaders drift around home.
    if (lead !== a) {
      a.homeX = lead.x;
      a.homeZ = lead.z;
    }
    const near = (r: number): [number, number] => {
      const ang = rng.next() * TAU;
      const d = r * (0.35 + 0.65 * rng.next());
      return [a.homeX + Math.cos(ang) * d, a.homeZ + Math.sin(ang) * d];
    };
    if (a.task.kind === 'dive') this.surface(a);

    switch (t.niche) {
      case 'web':
        this.stay(a, 'idle', 'resting', 30);
        return;

      case 'sky': {
        if (!awake) {
          if (a.support) this.stay(a, 'perch', 'resting', 20 + rng.next() * 20);
          else this.toTree(a, a.homeX, a.homeZ, 40);
          return;
        }
        if (a.support && roll < 0.55) {
          this.stay(a, roll < 0.2 && record.call ? 'sing' : 'perch', roll < 0.2 && record.call ? 'singing' : 'perched', 12 + rng.next() * 18);
          return;
        }
        if (!a.support && a.task.kind === 'soar' && roll < 0.25 && this.toTree(a, a.x, a.z, 25)) return;
        // Circle on rising air, keeping the player's part of the valley below.
        const [lo, hi] = t.height;
        const cx = ctx.x + (rng.next() - 0.5) * 50;
        const cz = ctx.z + (rng.next() - 0.5) * 50;
        a.task = { kind: 'soar', x: cx, z: cz, r: 16 + rng.next() * 16, h: lo + (hi - lo) * rng.next(), angle: Math.atan2(a.z - cz, a.x - cx), dir: rng.next() < 0.5 ? 1 : -1 };
        a.timer = 30 + rng.next() * 30;
        a.support = null;
        return;
      }

      case 'air': {
        const land = !awake || roll < (record.id === 'common_green_darner' || record.group === 'mammal' ? 0.06 : 0.42);
        const landed = a.support !== null || a.y < this.airBase(a.x, a.z) + 0.05;
        if (land && !landed) {
          const low = t.height[1] < 1.9;
          const bark = t.onBark && (record.group === 'mammal' || rng.next() < 0.75) ? this.treeSpot(a, a.x, a.z, 14, true) : null;
          const s = bark ?? (rng.next() < 0.6 || !low ? this.stemSpot(a, a.x, a.z) : this.search(rng, a.x, a.z, 6, (px, pz) => this.world.waterAt(px, pz) === null));
          const to: Spot | null = Array.isArray(s) ? { x: s[0], y: this.world.heightAt(s[0], s[1]), z: s[1], heading: rng.next() * TAU, tilt: 0, support: null } : s;
          if (to) {
            this.fly(a, to);
            return;
          }
        }
        if (landed && (!awake || roll < 0.3)) {
          this.stay(a, roll < 0.15 && awake ? 'forage' : 'perch', !awake ? 'resting' : ctx.dayPart === 'day' ? 'basking' : 'perched', 5 + rng.next() * 12);
          return;
        }
        const [x, z] = near(record.group === 'mammal' ? 16 : 3.5 + t.fly);
        const s = this.airSpot(a, x, z);
        a.task = { kind: 'flutter', x: s.x, y: s.y, z: s.z };
        a.timer = 1 + rng.next() * 2.4;
        a.support = null;
        return;
      }

      case 'surface':
      case 'underwater': {
        if (!awake || roll < 0.3) {
          this.stay(a, this.floats(t, a.x, a.z) ? 'swim' : 'idle', this.floats(t, a.x, a.z) ? (awake ? 'swimming' : 'resting') : 'resting', 3 + rng.next() * 7);
          return;
        }
        if (t.amphibious && t.escape === 'dive' && roll > 0.93) {
          a.task = { kind: 'dive' };
          a.timer = 4 + rng.next() * 6;
          return;
        }
        const leash = Math.hypot(a.homeX - a.x, a.homeZ - a.z) > 14;
        const bearing = leash || lead !== a ? Math.atan2(a.homeZ - a.z, a.homeX - a.x) + (rng.next() - 0.5) * 1.5 : rng.next() * TAU;
        const [x, z] = this.openTarget(a, bearing, 1 + t.swim * 6 * (0.5 + rng.next()));
        this.go(a, x, z, t.swim * (0.6 + rng.next() * 0.5), 'swimming');
        return;
      }

      case 'shore': {
        if (!awake) {
          this.stay(a, 'idle', 'resting', 15);
          return;
        }
        if (t.sings && record.call && roll < 0.42 && ctx.season !== 'autumn') {
          this.stay(a, 'sing', 'singing', 8 + rng.next() * 14);
          return;
        }
        if (roll < 0.66) {
          this.stay(a, roll < 0.55 ? 'forage' : 'idle', roll < 0.55 ? 'foraging' : 'resting', 5 + rng.next() * 12);
          return;
        }
        const next = this.alongShore(a);
        this.go(a, next[0], next[1], t.walk, 'walking');
        return;
      }

      case 'trunk':
      case 'tree':
      case 'stem': {
        if (climb) break;
        const flies = t.fly > 0;
        const move = (): boolean => {
          const [x, z] = near(16);
          const s = t.niche === 'stem' ? this.stemSpot(a, x, z) : t.waterNeed > 0.4 && t.niche === 'tree' ? this.waterTreeSpot(a, x, z) : this.treeSpot(a, x, z, 9);
          if (!s) return false;
          if (flies) this.fly(a, s);
          return flies;
        };
        if (!a.support && a.state !== 'foraging' && flies && move()) return;
        if (!awake) {
          if (!a.support && move()) return;
          this.stay(a, 'perch', 'resting', 20 + rng.next() * 20);
          return;
        }
        const breeding = ctx.season === 'spring' || ctx.season === 'summer';
        const voice = t.sings && record.call ? (breeding ? 0.36 : 0.1) + (ctx.dayPart === 'dawn' ? 0.2 : 0) : 0;
        if (a.support && roll < voice) {
          this.stay(a, 'sing', 'singing', 10 + rng.next() * 16);
          return;
        }
        if (a.support && t.niche === 'trunk' && roll < voice + 0.4) {
          this.stay(a, t.escape === 'freeze' ? 'idle' : 'forage', t.escape === 'freeze' ? 'resting' : 'foraging', 6 + rng.next() * 10);
          return;
        }
        if (t.groundFeeder && roll < voice + 0.32) {
          // Down to the leaf litter, then a few short hops while feeding.
          if (a.support) {
            const [x, z] = near(9);
            const s = this.search(rng, x, z, 8, (px, pz) => this.world.waterAt(px, pz) === null);
            if (s) {
              this.fly(a, { x: s[0], y: this.world.heightAt(s[0], s[1]), z: s[1], heading: rng.next() * TAU, tilt: 0, support: null });
              return;
            }
          }
        }
        if (!a.support && roll < 0.8) {
          if (a.task.kind === 'stay' && a.task.pose === 'forage') {
            const [x, z] = this.openTarget(a, rng.next() * TAU, 0.6 + rng.next() * 1.6);
            this.go(a, x, z, t.walk, 'foraging');
          } else this.stay(a, 'forage', 'foraging', 2 + rng.next() * 4);
          return;
        }
        if (roll < 0.88 && move()) return;
        this.stay(a, 'perch', 'perched', 4 + rng.next() * 9);
        return;
      }

      case 'ground':
        break;
    }

    if (climb && Math.hypot(climb.x - a.x, climb.z - a.z) < 1) {
      const side = Math.atan2(a.x - climb.x, a.z - climb.z);
      const r = trunkRadius(climb.height, 1);
      a.x = climb.x + Math.sin(side) * r;
      a.z = climb.z + Math.cos(side) * r;
      a.heading = side + Math.PI;
      a.tilt = -Math.PI / 2;
      a.support = { kind: 'trunk', x: climb.x, y: climb.y, z: climb.z, tipX: climb.x, tipY: climb.y + climb.height, tipZ: climb.z };
      a.task = { kind: 'climb', y: climb.y + Math.min(climb.height * 0.6, 2.5 + rng.next() * 4), speed: Math.min(2.2, t.run * 0.5) };
      a.timer = 12;
      return;
    }
    if (a.support?.kind === 'trunk') {
      // Wait up the tree, scolding, until the way down is clear.
      const clear = Math.hypot(a.x - ctx.x, a.z - ctx.z) > t.wary * 1.6;
      if (!clear || roll < 0.5) this.stay(a, 'idle', record.call && roll < 0.5 ? 'singing' : 'perched', 5 + rng.next() * 8);
      else {
        a.task = { kind: 'climb', y: a.support.y, speed: Math.min(1.2, t.walk) };
        a.timer = 20;
      }
      return;
    }
    if (!awake) {
      this.stay(a, 'idle', 'resting', 15 + rng.next() * 15);
      return;
    }
    if (t.sings && record.call && t.fly > 0 && ctx.season === 'spring' && roll < 0.2) {
      this.stay(a, 'sing', 'singing', 6 + rng.next() * 8);
      return;
    }
    // In herds and flocks one animal usually has its head up.
    const guard = lead !== a || roll > 0.2 ? roll : 0.7;
    if (guard < 0.5) this.stay(a, 'forage', 'foraging', 6 + rng.next() * 12);
    else if (guard < 0.62) this.stay(a, rng.next() < 0.3 ? 'alert' : 'idle', 'resting', 2 + rng.next() * 5);
    else {
      const small = Math.min(1, 0.25 + a.size);
      const range = lead === a ? 14 * small + 3 : 3 + a.size * 2;
      const [tx, tz] = near(range);
      const [x, z] = this.openTarget(a, Math.atan2(tz - a.z, tx - a.x), Math.hypot(tx - a.x, tz - a.z));
      this.go(a, x, z, t.walk * (0.75 + rng.next() * 0.4), 'walking');
      if (lead === a) {
        a.homeX += (x - a.homeX) * 0.4;
        a.homeZ += (z - a.homeZ) * 0.4;
      }
    }
  }

  private toTree(a: Individual, x: number, z: number, radius: number): boolean {
    const s = this.treeSpot(a, x, z, radius, false);
    if (!s) {
      this.stay(a, a.pose, a.state, 6);
      return false;
    }
    this.fly(a, s);
    return true;
  }

  /** Comes up somewhere else after a dive. */
  private surface(a: Individual): void {
    const ang = a.rng.next() * TAU;
    const [x, z] = this.openTarget(a, ang, 9);
    if (this.floats(a.traits, x, z)) {
      a.x = x;
      a.z = z;
    }
    a.y = this.surfaceY(a.traits, a.x, a.z);
    a.hidden = false;
    a.state = 'swimming';
  }

  /** Next step along the water's edge, preferring to keep going the same way. */
  private alongShore(a: Individual): [number, number] {
    let best: [number, number] = [a.x, a.z];
    let score = -Infinity;
    const leash = Math.hypot(a.homeX - a.x, a.homeZ - a.z) > 30;
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * TAU;
      const r = 1.5 + Math.min(5, a.traits.walk * 7) * a.rng.next();
      const x = a.x + Math.sin(ang) * r;
      const z = a.z + Math.cos(ang) * r;
      if (!this.allowed(a.traits, x, z)) continue;
      const edge = this.shoreWithin(x, z, 1.8) || this.world.waterAt(x, z) !== null ? 2 : this.shoreWithin(x, z, 4) ? 0.5 : -2;
      const onward = Math.cos(wrap(ang - a.heading));
      const homeward = leash ? -Math.hypot(a.homeX - x, a.homeZ - z) * 0.2 : 0;
      const s = edge + onward + homeward + a.rng.next() * 0.5;
      if (s > score) {
        score = s;
        best = [x, z];
      }
    }
    return best;
  }

  private turnTo(a: Individual, heading: number, rate: number): number {
    const diff = wrap(heading - a.heading);
    a.heading = wrap(a.heading + Math.sign(diff) * Math.min(Math.abs(diff), rate));
    return Math.abs(wrap(heading - a.heading));
  }

  /** Carries out the current task for one time step. */
  private act(a: Individual, dt: number): void {
    const { task, traits: t } = a;
    const swims = this.world.waterAt(a.x, a.z) !== null && (t.niche === 'surface' || t.niche === 'underwater' || t.amphibious) && this.floats(t, a.x, a.z);
    a.hidden = task.kind === 'dive';
    if (task.kind !== 'soar') a.bank *= Math.exp(-dt * 3);
    switch (task.kind) {
      case 'stay':
        a.speed = 0;
        a.pose = swims && !a.support && t.niche !== 'air' ? 'swim' : task.pose;
        a.state = task.state;
        if (!a.support && t.niche !== 'air' && t.niche !== 'sky' && t.niche !== 'web') this.settle(a, dt);
        return;

      case 'go': {
        const dx = task.x - a.x;
        const dz = task.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < Math.max(0.03, task.speed * dt)) {
          a.speed = 0;
          a.timer = 0;
          if (a.state === 'fleeing') a.state = 'alert';
          return;
        }
        const off = this.turnTo(a, Math.atan2(dx, dz), dt * (task.state === 'fleeing' ? 9 : 3.2));
        const v = task.speed * (off > 0.9 ? 0.25 : 1) * Math.min(1, 0.35 + d / (task.speed * 0.6 + 0.05));
        const step = Math.min(d, v * dt);
        const nx = a.x + Math.sin(a.heading) * step;
        const nz = a.z + Math.cos(a.heading) * step;
        if (this.allowed(t, nx, nz)) {
          a.x = nx;
          a.z = nz;
          a.speed = v;
          task.stuck = 0;
        } else {
          a.speed = 0;
          task.stuck += dt;
          if (task.stuck > 0.6) a.timer = 0;
        }
        a.state = task.state === 'swimming' && !swims ? 'walking' : task.state;
        a.pose = swims ? 'swim' : task.state === 'fleeing' || v > t.walk * 1.7 ? 'run' : 'walk';
        this.settle(a, dt);
        return;
      }

      case 'fly': {
        task.f = Math.min(1, task.f + (task.speed * dt) / task.dist);
        const f = task.f;
        const { from, to } = task;
        const px = a.x;
        const py = a.y;
        const pz = a.z;
        a.x = from.x + (to.x - from.x) * f;
        a.z = from.z + (to.z - from.z) * f;
        // Leave steeply, arrive with a swoop.
        const rise = to.y > from.y ? f ** 0.8 : f ** 1.3;
        a.y = from.y + (to.y - from.y) * rise + Math.sin(f * Math.PI) * task.arc;
        a.y = Math.max(a.y, this.airBase(a.x, a.z) + Math.min(f, 1 - f) * 0.6);
        a.speed = task.speed;
        a.state = task.state;
        a.pose = task.pose;
        const flat = Math.hypot(a.x - px, a.z - pz);
        if (flat > 1e-4) this.turnTo(a, Math.atan2(a.x - px, a.z - pz), dt * 10);
        a.tilt += (-Math.atan2(a.y - py, Math.max(flat, 1e-3)) * 0.5 - a.tilt) * Math.min(1, dt * 6);
        if (f >= 1) {
          Object.assign(a, { x: to.x, y: to.y, z: to.z, tilt: to.tilt, support: to.support, speed: 0 });
          if (to.support) a.heading = to.heading;
          const frog = task.pose !== 'fly';
          if (frog) {
            a.task = { kind: 'dive' };
            a.timer = 5 + a.rng.next() * 8;
          } else this.stay(a, t.niche === 'surface' ? 'swim' : to.support ? 'perch' : 'idle', t.niche === 'surface' ? 'swimming' : 'perched', 1.5 + a.rng.next() * 3);
        }
        return;
      }

      case 'soar': {
        const v = t.fly;
        task.angle += (task.dir * v * dt) / task.r;
        const x = task.x + Math.cos(task.angle) * task.r;
        const z = task.z + Math.sin(task.angle) * task.r;
        // Glide in from wherever it was, then hold the circle.
        const dx = x - a.x;
        const dz = z - a.z;
        const d = Math.hypot(dx, dz);
        const step = Math.min(d, v * 1.25 * dt);
        if (d > 1e-5) {
          a.x += (dx / d) * step;
          a.z += (dz / d) * step;
          this.turnTo(a, Math.atan2(dx, dz), dt * 2.5);
        }
        const y = this.airBase(task.x, task.z) + task.h + Math.sin(task.angle * 0.7) * 2;
        a.y += Math.max(-2.5 * dt, Math.min(2.5 * dt, y - a.y));
        a.y = Math.max(a.y, this.airBase(a.x, a.z) + 4);
        a.bank += (task.dir * 0.32 - a.bank) * Math.min(1, dt);
        a.tilt *= Math.exp(-dt * 2);
        a.speed = v;
        a.pose = 'fly';
        a.state = 'in flight';
        return;
      }

      case 'flutter': {
        const dx = task.x - a.x;
        const dy = task.y - a.y;
        const dz = task.z - a.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < 0.15) a.timer = Math.min(a.timer, 0);
        const v = Math.min(t.fly, d * 2.5);
        this.turnTo(a, Math.atan2(dx, dz), dt * (t.fly > 4 ? 6 : 4));
        const along = Math.max(0.15, Math.cos(wrap(Math.atan2(dx, dz) - a.heading)));
        const flat = Math.hypot(dx, dz) || 1;
        const h = v * along * (flat / Math.max(d, 1e-3)) * dt;
        a.x += Math.sin(a.heading) * h;
        a.z += Math.cos(a.heading) * h;
        // Butterflies bob; the wobble comes from their age so it stays deterministic.
        a.y += (dy / Math.max(d, 1e-3)) * v * dt + Math.sin(a.age * 7.3) * 0.25 * dt * Math.min(1, t.fly);
        a.y = Math.max(a.y, this.airBase(a.x, a.z) + 0.08);
        a.tilt *= Math.exp(-dt * 4);
        a.speed = v;
        a.pose = 'fly';
        a.state = 'in flight';
        return;
      }

      case 'climb': {
        const dy = task.y - a.y;
        const step = Math.min(Math.abs(dy), task.speed * dt);
        a.y += Math.sign(dy) * step;
        a.tilt = dy < 0 ? Math.PI / 2 : -Math.PI / 2;
        if (a.support) a.heading = Math.atan2(a.support.x - a.x, a.support.z - a.z) + (dy < 0 ? Math.PI : 0);
        a.speed = task.speed;
        a.pose = 'walk';
        a.state = 'climbing';
        if (step < 1e-4 || Math.abs(dy) < 0.02) {
          a.tilt = -Math.PI / 2;
          if (a.support) a.heading = Math.atan2(a.support.x - a.x, a.support.z - a.z);
          if (a.support && a.y <= a.support.y + 0.1) {
            a.support = null;
            a.tilt = 0;
            a.heading = wrap(a.heading + Math.PI);
            const back = this.groundSpot(a, a.x + Math.sin(a.heading) * 0.8, a.z + Math.cos(a.heading) * 0.8);
            if (back) this.go(a, back.x, back.z, t.walk, 'walking');
            else a.timer = 0;
          } else this.stay(a, 'idle', 'perched', 6 + a.rng.next() * 10);
        }
        return;
      }

      case 'dive':
        a.speed = 0;
        a.pose = 'swim';
        a.state = 'swimming';
        a.y = this.surfaceY(t, a.x, a.z);
        return;
    }
  }

  /** Keeps feet on the ground (or belly at the waterline) and larger bodies level with the slope. */
  private settle(a: Individual, dt: number): void {
    const y = this.surfaceY(a.traits, a.x, a.z);
    a.y += (y - a.y) * (Math.abs(y - a.y) > 0.6 ? 1 : Math.min(1, dt * 12));
    let slope = 0;
    if (this.world.waterAt(a.x, a.z) === null) {
      const r = Math.max(0.12, a.size * 0.5);
      const s = Math.sin(a.heading) * r;
      const c = Math.cos(a.heading) * r;
      slope = Math.atan2(this.world.heightAt(a.x + s, a.z + c) - this.world.heightAt(a.x - s, a.z - c), 2 * r);
    }
    a.tilt += (-Math.max(-0.7, Math.min(0.7, slope)) - a.tilt) * Math.min(1, dt * 6);
  }

  private speak(a: Individual, dt: number, ctx: FaunaContext): void {
    const call = a.record.call;
    if (!call || a.hidden) return;
    a.callIn -= dt;
    if (a.callIn > 0) return;
    const phrase = (call.notes * (call.noteMs + call.gapMs)) / 1000;
    const singing = a.state === 'singing';
    a.callIn = singing ? phrase + 2.5 + a.rng.next() * 6 : 25 + a.rng.next() * 60;
    // Outside song bouts most animals keep quiet; those on the wing give an occasional call.
    if (!singing && a.state !== 'in flight' && a.state !== 'fleeing') return;
    if (!singing && a.record.group !== 'bird' && a.state !== 'fleeing') return;
    const d = Math.hypot(a.x - ctx.x, a.y - ctx.y, a.z - ctx.z);
    const reach = 45 + Math.min(70, a.size * 160);
    const volume = Math.max(0, 1 - d / reach) ** 1.4;
    if (volume > 0.01) this.onCall?.(a.record, { x: a.x, y: a.y, z: a.z }, volume);
  }
}
