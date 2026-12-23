/**
 * Who lives where, and what each animal is doing. Pure TypeScript: no rendering, no global randomness, so
 * the same seed and the same player always meet the same animals.
 */
import { Hush, coverOf, flightDistance, footingAt, noiseOf, notice, openness, perceive, sightline, windVector, type Perception, type Situation } from '../../nature/Senses';
import type { DayPart, FaunaRecord, HabitatId, WorldQuery, StandingTree } from '../../nature/types';
import { warinessOf, type AlarmSound, type LessonId, type Wariness } from '../../nature/Wariness';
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
  /** The air, for scent and hearing. Without it: a light westerly, and rain when it storms. */
  weather?: { windFrom: number; windMs: number; rain: number; fog: number };
  /** Snow on the ground, 0 – 1. */
  snow?: number;
  /** Canopy over the player, 0 – 1. */
  shade?: number;
  /** Light thrown on a point that would trouble an animal there, 0 – 1. */
  glare?: (x: number, y: number, z: number) => number;
}

export type Activity =
  | 'perched' | 'singing' | 'foraging' | 'in flight' | 'swimming' | 'resting' | 'alert' | 'walking' | 'fleeing' | 'climbing' | 'basking'
  | 'frozen' | 'scolding' | 'hunting' | 'grooming' | 'courting' | 'gathering food' | 'feeding young';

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
  | { kind: 'soar'; x: number; z: number; r: number; h: number; angle: number; dir: number; state?: Activity }
  /** Down a burrow or under a log. */
  | { kind: 'hide' }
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
  readonly wariness: Wariness;
  /** This one's own boldness or nerves: multiplies its flight distance. */
  nerve: number;
  /** Which animal it is, kept when it leaves and comes back. */
  who: number;
  /** 0 unaware – 0.5 knows and watches – 1 leaving. */
  awareness: number;
  sense: Perception;
  /** Seconds until it next takes stock of the person. */
  lookIn: number;
  /** Seconds it has been staring, and until it may look up or raise the alarm again. */
  stare: number;
  glanceIn: number;
  signalIn: number;
  /** Seconds of nerves left after a fright. */
  shaken: number;
  /** Seconds it stands transfixed by a light. */
  dazzled: number;
  /** On its way out of sight: how far it means to get, and how many legs it has run. */
  leaving: { goal: number; legs: number } | null;
  /** Gone for now; drops out of the cast. */
  left: boolean;
  /** Never minds people: placed for a portrait. */
  tame: boolean;
  /** Its own alarm call is due. */
  cry: boolean;
  /** What it does when the current task is done. */
  then: (() => void) | null;
  /** Young to feed, up a tree. */
  nest: Spot | null;
  /** Habitat it stands in, looked up now and then. */
  habitat: HabitatId;
  /** What was last found underfoot, and where. */
  readonly ground: { x: number; z: number; heading: number; y: number; slope: number; swims: boolean };
  /** Turning aside for a trunk (radians), and when to look for the next one. */
  veer: number;
  veerUntil: number;
  /** Whether the ground hides the player from it, and when to check again. */
  screened: boolean;
  screenedUntil: number;
  /** Time not yet simulated, for animals nobody can see. */
  lag: number;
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

/* ---------------------------------------------------------------- behaviour */

const TAU = Math.PI * 2;
/** Half-width (m) of the ground animals keep to. */
const EDGE = 785;
/** Nearest and usual farthest (m) for creatures that only count when walked up to. */
const MIN_SPAWN = 12;
const TARGET = 21;
const CEILING = 27;
/** Families or loners among the cast that are large or range far, and are met at natural distances. */
const FAR_PLACES = 4;
/** A body smaller than this share of its distance is a speck nobody would see arrive. */
const SPECK = 1 / 260;
/** Share of the living cast each broad kind may fill, so no walk is all sparrows. */
const KIND_LIMIT = { bird: 12, mammal: 9, cold: 8, small: 7 } as const;
/** Farther than this in one step (m) and the player has been set down somewhere new. */
const JUMP = 60;
const STREAMSIDE: ReadonlySet<HabitatId> = new Set(['stream', 'beaver_pond', 'vernal_pool']);
/** Animals whose recorded call is an alarm, never given at ease. */
const ONLY_ALARM: ReadonlySet<string> = new Set(['white_tailed_deer', 'american_beaver', 'great_blue_heron']);
/** Animals that vanish down a hole or under a log. */
const BURROWS = /chipmunk|snake|shrew|vole|mole|mouse|weasel|ermine|skink|woodchuck/;
/** Animals with something to watch beyond feeding and resting. */
const HABITS: Record<string, 'stand_and_strike' | 'pounce' | 'plunge' | 'swoop' | 'sky_dance' | 'haul_out'> = {
  great_blue_heron: 'stand_and_strike', red_fox: 'pounce', bobcat: 'pounce', belted_kingfisher: 'plunge', barred_owl: 'swoop', american_woodcock: 'sky_dance', american_beaver: 'haul_out',
};

/** How far off (m) a species is met. */
const rangeOf = (t: Traits): number => (t.near >= 80 ? 235 : t.near >= 70 ? 120 : t.near);
const isFar = (t: Traits): boolean => rangeOf(t) > 100;

type Kind = keyof typeof KIND_LIMIT;
const kindOf = (r: FaunaRecord): Kind => (r.group === 'bird' ? 'bird' : r.group === 'mammal' ? 'mammal' : r.group === 'insect' || r.group === 'other_invertebrate' ? 'small' : 'cold');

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
  private readonly recent: string[] = [];
  private nextKey = 1;
  private nextFlock = 1;
  private spawnIn = 0;
  /** Seconds until another large animal may wander into range. */
  private farIn = 0;
  private censusIn = 0;
  private started = false;
  /** How disturbed the woods around the player are. */
  readonly hush = new Hush();
  /** An alarm that is a noise rather than a call. */
  onAlarm: ((sound: AlarmSound, record: FaunaRecord, position: { x: number; y: number; z: number }, volume: number) => void) | null = null;
  /** Something worth explaining has just happened, for the first time. */
  onLesson: ((id: LessonId) => void) | null = null;
  /** How loudly the player moves, 0 – 1.6. */
  noise = 0;
  /** Above 1 while the player looks through glasses. */
  zoom = 1;
  private clock = 0;
  private stillFor = 0;
  private lastX = Infinity;
  private lastZ = Infinity;
  private here: HabitatId = 'meadow';
  private surveyIn = 0;
  private lessonIn = 6;
  private wasHushed = false;
  /** Has sat still long enough for the woods to carry on around them. */
  private get waited(): boolean {
    return this.stillFor > 60 && this.hush.level < 0.4;
  }
  private readonly taught = new Set<LessonId>();
  /** Animals frightened off, waiting to come back. */
  private readonly away: Array<{ record: FaunaRecord; count: number; x: number; z: number; since: number; who: number; calm: number }> = [];
  private readonly at: Situation = { dx: 0, dz: 0, distance: 1, speed: 0, crouching: false, noise: 0, blocked: false, open: 1, dark: 0, shade: 0, outlined: 0, windFrom: 270, windMs: 2.5, rain: 0, fog: 0, rush: 0, ahead: 1, busy: false, glare: 0 };

  constructor(records: readonly FaunaRecord[], world: WorldQuery, seed = 20_240_501) {
    this.records = records;
    this.byId = new Map(records.map((r) => [r.id, r]));
    this.world = world;
    this.rng = new Rng(seed);
  }

  update(dt: number, ctx: FaunaContext): void {
    const step = Math.min(dt, 0.1);
    this.clock += step;
    if (Math.hypot(ctx.x - this.lastX, ctx.z - this.lastZ) > JUMP) {
      this.started = false;
      this.surveyIn = 0;
      this.hush.level = 0;
    }
    this.lastX = ctx.x;
    this.lastZ = ctx.z;
    this.survey(step, ctx);
    this.populate(step, ctx);
    for (const a of this.animals) {
      a.lag += step;
      // Nobody can see it move, so it may move in longer strides.
      if (a.lag < 0.2 && !this.inCone(ctx, a.x, a.z) && Math.hypot(a.x - ctx.x, a.z - ctx.z) > 60) continue;
      const elapsed = a.lag;
      a.lag = 0;
      this.step(a, elapsed, ctx);
    }
    for (let i = this.animals.length - 1; i >= 0; i--) if (this.animals[i].left) this.animals.splice(i, 1);
  }

  /** Takes in the air, the ground underfoot and how much the player is disturbing the place. */
  private survey(dt: number, ctx: FaunaContext): void {
    const { at } = this;
    this.surveyIn -= dt;
    if (this.surveyIn <= 0) {
      this.surveyIn = 0.4;
      this.here = this.world.habitatAt(ctx.x, ctx.z);
      const w = ctx.weather;
      const storm = wet(ctx.storm);
      at.windFrom = w?.windFrom ?? 270;
      at.windMs = w?.windMs ?? 2.5 + storm * 6;
      at.rain = w?.rain ?? storm;
      at.fog = w?.fog ?? 0;
      at.dark = ctx.dayPart === 'night' ? 1 : ctx.dayPart === 'day' ? 0 : 0.35;
      at.shade = ctx.shade ?? Math.max(0, 1 - openness(this.here, ctx.season));
    }
    this.noise = noiseOf(ctx.speed, ctx.crouching, footingAt(this.here, ctx.season, ctx.snow ?? 0, at.rain, this.world.waterAt(ctx.x, ctx.z) !== null));
    at.speed = ctx.speed;
    at.crouching = ctx.crouching;
    at.noise = this.noise;
    this.stillFor = ctx.speed < 0.1 ? this.stillFor + dt : 0;
    this.hush.update(dt, ctx.speed, ctx.crouching, this.noise);

    this.lessonIn -= dt;
    if (this.hush.level > 0.55) {
      this.wasHushed = true;
      if (this.stillFor > 4) this.teach('hush');
    } else if (this.wasHushed && this.hush.level < 0.33 && this.stillFor > 20) {
      this.wasHushed = false;
      this.teach('waking');
    }
  }

  /** Each lesson once, and never two in a rush. */
  private teach(id: LessonId): void {
    if (this.taught.has(id) || this.lessonIn > 0) return;
    this.taught.add(id);
    this.lessonIn = 25;
    this.onLesson?.(id);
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
    if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) return false;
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
    const r = trunkRadius(tree.height, h) * (tree.girth ?? 1);
    // Where the trunk has got to at that height, if it leans.
    const tx = tree.x + (tree.leanX ?? 0) * h;
    const tz = tree.z + (tree.leanZ ?? 0) * h;
    const angle = a.rng.next() * TAU;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const y = tree.y + h;
    if (cling) {
      // Woodpeckers and roosting bats are modelled upright; everything else is tipped up against the bark.
      const upright = a.record.group === 'bird' || a.record.group === 'mammal';
      const roost = upright && a.traits.niche === 'air';
      const support: Support = { kind: 'trunk', x: tree.x, y: tree.y, z: tree.z, tipX: tree.x + (tree.leanX ?? 0) * tree.height, tipY: tree.y + tree.height, tipZ: tree.z + (tree.leanZ ?? 0) * tree.height };
      return { x: tx + dx * r, y, z: tz + dz * r, heading: roost ? angle : angle + Math.PI, tilt: upright ? 0 : -Math.PI / 2, support };
    }
    const reach = r + 0.3 + a.size * 0.7 + a.rng.next() * 0.5;
    const end = reach + 0.25 + a.size * 0.5;
    const support: Support = { kind: 'branch', x: tx + dx * r * 0.6, y: y - (reach - r * 0.6) * 0.12, z: tz + dz * r * 0.6, tipX: tx + dx * end, tipY: y + (end - reach) * 0.12, tipZ: tz + dz * end };
    return { x: tx + dx * reach, y, z: tz + dz * reach, heading: angle + (a.rng.next() < 0.5 ? 1 : -1) * (Math.PI / 2 + (a.rng.next() - 0.5) * 0.7), tilt: 0, support };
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

  private inCone(ctx: FaunaContext, x: number, z: number): boolean {
    const dx = x - ctx.x;
    const dz = z - ctx.z;
    const d = Math.hypot(dx, dz);
    return d < 1 || (dx * ctx.forwardX + dz * ctx.forwardZ) / (d * (Math.hypot(ctx.forwardX, ctx.forwardZ) || 1)) > 0.3;
  }

  /** Whether the ground rises between the player's eye and a point. */
  private blocked(ctx: FaunaContext, x: number, y: number, z: number): boolean {
    const d = Math.hypot(x - ctx.x, z - ctx.z);
    if (d < 14) return false;
    const eye = ctx.y + (ctx.crouching ? 0.95 : 1.65);
    const n = Math.min(12, Math.ceil(d / 9));
    for (let i = 1; i < n; i++) {
      const f = i / n;
      if (this.world.heightAt(ctx.x + (x - ctx.x) * f, ctx.z + (z - ctx.z) * f) > eye + (y - eye) * f + 0.15) return true;
    }
    return false;
  }

  /** Whether the player could notice a body of this size appear or vanish at a point. */
  private couldSee(ctx: FaunaContext, x: number, z: number, size: number): boolean {
    const d = Math.hypot(x - ctx.x, z - ctx.z);
    if (d < 1) return true;
    if (!this.inCone(ctx, x, z)) return false;
    if (d * SPECK > size) {
      // Too small for the eye alone, but not for glasses pointed straight at it.
      const on = ((x - ctx.x) * ctx.forwardX + (z - ctx.z) * ctx.forwardZ) / (d * (Math.hypot(ctx.forwardX, ctx.forwardZ) || 1));
      if (this.zoom <= 1 || on < 0.985 || d * SPECK > size * this.zoom) return false;
    }
    const between = Math.max(openness(this.here, ctx.season), openness(this.world.habitatAt(x, z), ctx.season));
    if (between <= 1 && d > 1.9 * Math.max(sightline(this.here, ctx.season), sightline(this.world.habitatAt(x, z), ctx.season))) return false;
    return !this.blocked(ctx, x, this.airBase(x, z) + size * 0.6, z);
  }

  private populate(dt: number, ctx: FaunaContext): void {
    this.censusIn -= dt;
    if (this.censusIn <= 0) {
      this.censusIn = 0.5;
      this.census(ctx);
      this.comeBack(ctx);
    }
    this.spawnIn -= dt;
    this.farIn -= dt;
    if (this.started && (this.spawnIn > 0 || this.animals.length >= TARGET)) return;
    // Whatever is here when the player first arrives was here already, in plain view or not.
    const fresh = !this.started;
    let tries = fresh ? 260 : 4;
    const goal = fresh ? TARGET - 2 : this.animals.length + 1;
    this.started = true;
    const { length } = this.animals;
    while (tries-- > 0 && this.animals.length < goal) this.tryArrival(ctx, fresh);
    // A valley refills slowly behind a hurrying walker.
    this.spawnIn = this.animals.length === length ? 0.4 : (this.animals.length < 9 ? 2 : 5) + this.rng.next() * 6;
    if (fresh) this.farIn = 15 + this.rng.next() * 25;
  }

  private census(ctx: FaunaContext): void {
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      const d = Math.hypot(a.x - ctx.x, a.z - ctx.z);
      const inSeason = a.record.seasons.includes(ctx.season);
      const rightHour = a.record.active.includes(ctx.dayPart) || a.traits.roosts > 0.25;
      const due = !a.pinned && d > 20 && (!inSeason || (!rightHour && a.age > 8) || a.age > a.life);
      if (d > rangeOf(a.traits) + 100 || (due && (a.hidden || !this.couldSee(ctx, a.x, a.z, a.size)))) this.animals.splice(i, 1);
    }
  }

  /** Brings back what was frightened off, once the woods have settled enough for its kind. */
  private comeBack(ctx: FaunaContext): void {
    for (let i = this.away.length - 1; i >= 0; i--) {
      const g = this.away[i];
      const d = Math.hypot(g.x - ctx.x, g.z - ctx.z);
      const gone = this.clock - g.since;
      const t = traitsOf(g.record);
      if (d > 320 || gone > 1500 || abundance(g.record, this.world.habitatAt(g.x, g.z), ctx) <= 0) {
        this.away.splice(i, 1);
        continue;
      }
      const w = warinessOf(g.record, t.wary);
      if (gone < 40 || this.animals.length > CEILING - g.count || this.hush.ease(w.settles) < 0.5 || this.rng.next() > 0.12) continue;
      // It turns up some way off and works its way back to where it was.
      const turn = this.rng.next() * TAU;
      const r = 25 + this.rng.next() * 40;
      if (!this.settleGroup(ctx, g.record, g.x + Math.cos(turn) * r, g.z + Math.sin(turn) * r, g.count, Math.max(20, w.flight * 0.8), false, g)) continue;
      this.away.splice(i, 1);
    }
  }

  /** How inviting a spot is for a large animal at this hour: edges and openings in poor light, cover by day. */
  private appeal(record: FaunaRecord, x: number, z: number, ctx: FaunaContext): number {
    const h = this.world.habitatAt(x, z);
    if (!record.habitats.includes(h)) return -1;
    const o = openness(h, ctx.season);
    let edge = 0;
    for (let i = 0; i < 4 && !edge; i++) {
      const n = this.world.habitatAt(x + Math.cos(i * 1.571) * 16, z + Math.sin(i * 1.571) * 16);
      if (Math.abs(openness(n, ctx.season) - o) > 0.28) edge = 1;
      if (STREAMSIDE.has(n)) edge = 0.8;
    }
    return edge * 0.6 + (ctx.dayPart === 'day' ? 0.4 * (1 - o * 0.5) : 0.4 * Math.min(1, o)) + this.rng.next() * 0.4 + (this.waited && Math.abs(Math.hypot(x - ctx.x, z - ctx.z) - 38) < 16 ? 0.3 : 0);
  }

  private tryArrival(ctx: FaunaContext, fresh: boolean): void {
    const { rng } = this;
    const far = new Set<number>();
    const present = new Map<string, number>();
    const kinds: Record<Kind, number> = { bird: 0, mammal: 0, cold: 0, small: 0 };
    for (const a of this.animals) {
      present.set(a.record.id, (present.get(a.record.id) ?? 0) + 1);
      kinds[kindOf(a.record)]++;
      if (isFar(a.traits)) far.add(a.flock);
    }
    for (const g of this.away) present.set(g.record.id, (present.get(g.record.id) ?? 0) + g.count);
    const distant = far.size < FAR_PLACES && (fresh || this.farIn <= 0) && rng.next() < 0.45;

    let x = 0;
    let z = 0;
    const cast = (): void => {
      const angle = rng.next() * TAU;
      // Small creatures are denser close by: they only count if the player can walk up to them.
      // Large ones may be right across the valley, for whoever looks with glasses.
      const d = distant ? 38 + 190 * rng.next() ** 1.15 : MIN_SPAWN + 2 + 46 * rng.next() ** 1.5;
      x = ctx.x + Math.cos(angle) * d;
      z = ctx.z + Math.sin(angle) * d;
    };
    cast();
    // Brooks and pools are narrow, so look for them on purpose.
    const bank = STREAMSIDE.has(this.here);
    if (rng.next() < (bank && !distant ? 0.6 : 0.35)) {
      const w = this.search(rng, x, z, distant ? 40 : 16, (px, pz) => this.world.waterAt(px, pz) !== null);
      if (w) [x, z] = w;
    }
    const habitat = this.world.habitatAt(x, z);
    const dist = Math.hypot(x - ctx.x, z - ctx.z);
    // Spring brings every frog for a mile to the pools at once.
    const chorus = ctx.season === 'spring' && STREAMSIDE.has(habitat);
    let total = 0;
    const weights = this.records.map((r) => {
      const t = traitsOf(r);
      if (isFar(t) !== distant || dist > rangeOf(t) || kinds[kindOf(r)] >= KIND_LIMIT[kindOf(r)] || present.has(r.id)) return 0;
      const again = this.recent.includes(r.id) ? 0.25 : 1;
      // Nothing shy walks in on a commotion.
      const ease = fresh || dist > 110 ? 1 : 0.1 + 0.9 * this.hush.ease(warinessOf(r, t.wary).settles);
      // A creature of one habitat only is thick on the ground where that habitat is.
      const w = abundance(r, habitat, ctx) * again * ease * warinessOf(r, t.wary).shows * (r.habitats.length === 1 ? 3 : 1) * (bank && kindOf(r) === 'cold' ? 2 : 1) * (chorus && r.group === 'amphibian' && r.call ? 3 : 1);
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
        return (present.get(r.id) ?? 0) < (social ? 6 : r.lengthCm < 35 ? 2 : 0) && dist <= rangeOf(t) && abundance(r, habitat, ctx) > 0;
      });
      record = rng.pick(able);
    }
    if (!record) return;
    const t = traitsOf(record);
    // Large animals choose their ground.
    if (distant && t.waterNeed < 0.5 && t.niche === 'ground') {
      let best = this.appeal(record, x, z, ctx);
      for (let i = 0; i < 3; i++) {
        const [ox, oz] = [x, z];
        cast();
        const a = this.appeal(record, x, z, ctx);
        if (a > best) best = a;
        else [x, z] = [ox, oz];
      }
    }
    const [lo, hi] = t.group;
    const size = Math.min(CEILING - this.animals.length, lo + Math.floor(rng.next() * (hi - lo + 1)));
    const w = warinessOf(record, t.wary);
    if (!this.settleGroup(ctx, record, x, z, size, Math.max(MIN_SPAWN, Math.min(45, w.flight * 0.8)), fresh, null)) return;
    // More comes by for someone who sits quietly than for someone who goes looking.
    if (distant) this.farIn = (this.waited ? 18 : 40) + rng.next() * (this.waited ? 25 : 60);
    this.recent.push(record.id);
    if (this.recent.length > 8) this.recent.shift();
  }

  /** Puts a family or flock down out of sight; false if there is no good place. */
  private settleGroup(ctx: FaunaContext, record: FaunaRecord, x: number, z: number, count: number, nearest: number, fresh: boolean, back: { x: number; z: number; who: number; calm: number } | null): boolean {
    const { rng } = this;
    const t = traitsOf(record);
    const flock = this.nextFlock++;
    const farthest = Math.max(60, rangeOf(t) + 20);
    let first: Individual | null = null;
    for (let i = 0; i < count; i++) {
      const spread = i ? 1.5 + (Math.min(95, t.near) / 60) * 4 * rng.next() : 0;
      const a = rng.next() * TAU;
      const px: number = (first?.x ?? x) + Math.cos(a) * spread;
      const pz: number = (first?.z ?? z) + Math.sin(a) * spread;
      const made = this.place(record, px, pz, flock, (sx, sz) => {
        const d = Math.hypot(sx - ctx.x, sz - ctx.z);
        return d >= nearest && d <= farthest && (fresh || !this.couldSee(ctx, sx, sz, record.lengthCm / 100));
      });
      if (!made && !first) return false;
      if (made && back) {
        made.homeX = back.x;
        made.homeZ = back.z;
        made.calm = back.calm;
        if (!first) made.who = back.who;
      }
      first ??= made;
    }
    return true;
  }

  private place(record: FaunaRecord, x: number, z: number, flock: number, fits: (x: number, z: number) => boolean = () => true): Individual | null {
    const traits = traitsOf(record);
    const rng = new Rng(Math.floor(this.rng.next() * 4294967296));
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
      wariness: warinessOf(record, traits.wary),
      // Some are bold and some are nervous: roughly a factor of two either way.
      nerve: 1,
      who: Math.floor(rng.next() * 1e9),
      awareness: 0,
      sense: { sight: 0, hearing: 0, scent: 0 },
      lookIn: rng.next() * 0.4,
      stare: 0,
      glanceIn: 0,
      signalIn: 0,
      shaken: 0,
      dazzled: 0,
      leaving: null,
      left: false,
      tame: false,
      cry: false,
      then: null,
      nest: null,
      habitat: this.world.habitatAt(s.x, s.z),
      ground: { x: Infinity, z: Infinity, heading: 0, y: 0, slope: 0, swims: false },
      veer: 0,
      veerUntil: 0,
      screened: false,
      screenedUntil: 0,
      lag: 0,
      alarm: Infinity,
      callIn: 1 + rng.next() * 5,
      age: 0,
      life: isFar(traits) ? 280 + rng.next() * 400 : 160 + rng.next() * 260,
      size,
      pinned: false,
    };
    const spread = Math.sqrt(-2 * Math.log(Math.max(1e-6, rng.next()))) * Math.cos(TAU * rng.next());
    a.nerve = Math.min(2.2, Math.max(0.45, Math.exp(spread * a.wariness.spread)));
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
    a.task = { kind: 'fly', from, to, f: 0, dist: Math.max(0.05, dist), arc: Math.min(a.size > 0.35 ? 15 : 5, dist * 0.12), speed: Math.max(0.5, speed), pose, state };
    a.timer = Infinity;
    a.support = null;
  }

  private step(a: Individual, dt: number, ctx: FaunaContext): void {
    a.age += dt;
    a.timer -= dt;
    this.react(a, dt, ctx);
    if (a.timer <= 0) {
      const next = a.then;
      a.then = null;
      if (a.leaving && this.keepLeaving(a, ctx)) a.then = null;
      else if (next && a.awareness < 0.5) next();
      else this.decide(a, ctx);
    }
    this.act(a, dt);
    this.speak(a, dt, ctx);
  }

  /** 0 – 1 readiness of an animal to go about its business, given how disturbed the woods are near the player. */
  private easeOf(a: Individual, ctx: FaunaContext): number {
    if (a.tame) return 1;
    const far = Math.min(1, Math.max(0, (Math.hypot(a.x - ctx.x, a.z - ctx.z) - 60) / 80));
    return Math.max(far, this.hush.ease(a.wariness.settles)) * (a.shaken > 0 ? 0.3 : 1);
  }

  /** What eyes, ears and nose tell it about the player just now. */
  private takeStock(a: Individual, ctx: FaunaContext, d: number): void {
    const { at, world } = this;
    const near = d < 60;
    a.lookIn = d < 12 ? 0.12 : near ? 0.25 : 0.6;
    if (!near || a.rng.next() < 0.1) a.habitat = world.habitatAt(a.x, a.z);
    at.dx = a.x - ctx.x;
    at.dz = a.z - ctx.z;
    at.distance = d;
    at.open = (openness(this.here, ctx.season) + openness(a.habitat, ctx.season)) / 2;
    // The lie of the land between them changes slowly; it is by far the dearest thing to look up.
    if (this.clock >= a.screenedUntil) {
      a.screened = this.blocked(ctx, a.x, a.y + a.size * 0.6, a.z);
      a.screenedUntil = this.clock + (ctx.speed > 0.1 || a.speed > 0.1 ? 0.9 : 4) * (0.8 + a.rng.next() * 0.4);
    }
    at.blocked = a.screened;
    at.rush = STREAMSIDE.has(a.habitat) && a.habitat === 'stream' ? 1 : a.habitat === 'alder_bank' ? 0.35 : 0;
    at.ahead = -(at.dx * Math.sin(a.heading) + at.dz * Math.cos(a.heading)) / Math.max(0.5, d);
    at.busy = a.pose === 'forage';
    at.glare = at.dark > 0.2 && ctx.glare && d < 40 ? ctx.glare(a.x, a.y + a.size * 0.4, a.z) : 0;
    at.outlined = 0;
    if (at.open > 0.85 && !at.blocked && d > 12) {
      // Is there sky, or snow, behind the player's head as seen from here?
      const eye = a.y + a.size * 0.6;
      const slope = (ctx.y + (ctx.crouching ? 1 : 1.7) - eye) / d;
      const behind = (r: number): boolean => world.heightAt(ctx.x - (at.dx / d) * r, ctx.z - (at.dz / d) * r) < eye + slope * (d + r);
      at.outlined = behind(25) && behind(70) ? 1 : (ctx.snow ?? 0) * 0.6;
    }
    const { sense } = a;
    perceive(a.wariness, at, sense);
    // Someone who has sat there quietly long enough becomes part of the scenery.
    if (ctx.speed < 0.15) sense.sight /= 1 + 1.6 * a.calm;
    // Nobody fails to notice being nearly trodden on.
    if (d < Math.min(2.5, a.wariness.flight * 0.5) && ctx.speed > 0.3) sense.sight = 2;

    if (at.glare > 0.3 && a.dazzled <= 0 && a.awareness < 0.5 && a.record.group === 'mammal') {
      a.dazzled = 2 + a.rng.next() * 3.5;
      this.teach('dazzled');
    }
    if (a.wariness.scent > 80 && d < 190 && at.windMs > 1 && ctx.speed > 0.3) {
      const w = windVector(at.windFrom);
      if ((w.x * at.dx + w.z * at.dz) / d > 0.75 && w.x * ctx.forwardX + w.z * ctx.forwardZ > 0.6) this.teach('wind');
    }
  }

  /** Watches the player: carry on, look up, raise the alarm, or leave. */
  private react(a: Individual, dt: number, ctx: FaunaContext): void {
    if (a.tame) return;
    const { traits: t, wariness: w, rng } = a;
    const dx = a.x - ctx.x;
    const dz = a.z - ctx.z;
    const d = Math.hypot(dx, a.y - ctx.y > 3 ? a.y - ctx.y : 0, dz);
    a.lookIn -= dt;
    if (a.lookIn <= 0) this.takeStock(a, ctx, Math.max(0.3, d));
    a.shaken = Math.max(0, a.shaken - dt);
    a.glanceIn -= dt;
    a.signalIn -= dt;
    if (a.leaving) a.awareness = 1;
    else a.awareness = notice(a.awareness, a.sense, dt);

    const quiet = ctx.speed < 0.15 || (ctx.crouching && ctx.speed < 1);
    if (a.awareness > 0.25 && d < Math.max(w.sight * 0.7, 6)) {
      a.calm = quiet ? Math.min(Math.max(w.tames, a.calm), a.calm + dt / (ctx.speed < 0.15 ? 90 : 220)) : Math.max(0, a.calm - (dt * ctx.speed) / 40);
    } else a.calm = Math.max(0, a.calm - dt / 900);

    if (a.alarm < Infinity) {
      a.alarm -= dt;
      if (a.alarm <= 0) {
        a.alarm = Infinity;
        this.leave(a, ctx);
      }
      return;
    }
    const busy = a.state === 'fleeing' || a.leaving !== null || a.task.kind === 'dive' || a.task.kind === 'hide' || a.task.kind === 'climb' || (a.task.kind === 'fly' && a.task.f < 0.9);
    if (busy) return;

    if (a.dazzled > 0) {
      a.dazzled -= dt;
      a.awareness = Math.max(a.awareness, 0.55);
      if (a.state !== 'alert') this.stay(a, 'alert', 'alert', a.dazzled + 0.5);
      this.face(a, dx, dz, dt);
      if (a.dazzled <= 0 && d < w.flight * 1.2) this.leave(a, ctx);
      return;
    }
    const usual = w.flight * a.nerve * (w.seasons[ctx.season] ?? 1) * (a.shaken > 0 ? 1.3 : 1);
    const gives = flightDistance(usual, {
      speed: ctx.speed,
      crouching: ctx.crouching,
      direct: ctx.speed > 0.1 ? (dx * ctx.forwardX + dz * ctx.forwardZ) / Math.max(0.5, d) : 1,
      calm: a.calm,
      cover: t.niche === 'ground' ? coverOf(a.habitat, ctx.season) : 0.55,
      company: this.company(a),
      resting: a.state === 'resting' && !a.record.active.includes(ctx.dayPart),
      scented: a.sense.scent >= 1,
    });
    if (t.niche === 'sky' && a.task.kind === 'soar') {
      a.awareness = Math.min(a.awareness, 0.4);
      return;
    }
    if (a.awareness >= 0.5) {
      if (d < gives) {
        if (t.escape === 'freeze') {
          if (a.state !== 'alert') this.stay(a, 'alert', 'alert', 4 + rng.next() * 4);
          return;
        }
        this.leave(a, ctx);
        for (const o of this.animals) if (o !== a && o.flock === a.flock && o.alarm === Infinity && !o.leaving && !o.tame) o.alarm = 0.08 + rng.next() * 0.55;
        return;
      }
      this.watch(a, dt, ctx, d, gives);
      return;
    }
    a.stare = Math.max(0, a.stare - dt * 0.5);
    if (a.awareness >= 0.22 && a.glanceIn <= 0 && a.task.kind !== 'fly' && t.niche !== 'air' && t.niche !== 'underwater') {
      if (w.holds && d < w.flight * 7) {
        a.glanceIn = 5;
        this.stay(a, 'idle', 'frozen', 6 + rng.next() * 6);
        return;
      }
      if (a.state !== 'alert') this.stay(a, 'alert', 'alert', 2 + rng.next() * 3.5);
      this.face(a, dx, dz, dt);
      if (a.timer <= dt) a.glanceIn = 3 + rng.next() * 8;
      if (w.flight > 30 && d < 110 && ctx.speed > 0.2 && this.inCone(ctx, a.x, a.z)) this.teach('noticed');
    }
  }

  /** Quadrupeds and ground birds turn to what worries them. */
  private face(a: Individual, dx: number, dz: number, dt: number): void {
    if (!a.support) a.heading += wrap(Math.atan2(-dx, -dz) - a.heading) * Math.min(1, dt * 2.5);
  }

  private company(a: Individual): number {
    let n = 0;
    for (const o of this.animals) if (o !== a && o.flock === a.flock) n++;
    return n;
  }

  /** It knows about the player, who is not yet too close: stare, warn, edge away, or get on with things. */
  private watch(a: Individual, dt: number, ctx: FaunaContext, d: number, gives: number): void {
    const { traits: t, wariness: w, rng } = a;
    const dx = a.x - ctx.x;
    const dz = a.z - ctx.z;
    a.stare += dt;
    if (t.niche === 'air' || t.niche === 'underwater' || a.task.kind === 'fly') return;
    if (w.holds) {
      if (a.state !== 'frozen') this.stay(a, 'idle', 'frozen', 5 + rng.next() * 6);
      return;
    }
    if (w.sentinel && a.signalIn <= 0 && d < 28 && (ctx.speed > 0.4 || this.stillFor < 12)) {
      a.signalIn = 35 + rng.next() * 50;
      this.stay(a, 'alert', 'scolding', 6 + rng.next() * 8);
      a.callIn = 0.1;
      this.warn(a, 42, 0.3);
      this.disturb(0.12);
      this.teach('scolded');
      return;
    }
    if (a.state === 'scolding') {
      if (a.timer < 0.1 && a.support && /chickadee|canada_jay/.test(a.record.id) && rng.next() < 0.5) {
        // Bold ones come closer for a better look.
        this.toTree(a, ctx.x + dx * 0.5, ctx.z + dz * 0.5, 7);
      }
      return;
    }
    // Nothing can stare for ever; a person who does not move is let be for a while.
    const patience = (ctx.speed < 0.15 ? 9 : 20) * (1 - 0.6 * a.calm);
    if (a.stare > patience) {
      if (d < gives * 1.7 && ctx.speed > 0.3 && t.niche === 'ground') {
        // Too close for comfort without being worth a dash: it simply walks off.
        a.stare = 0;
        const [x, z] = this.openTarget(a, Math.atan2(dz, dx) + (rng.next() - 0.5) * 1.2, 14 + w.flight * 0.4);
        a.homeX = x;
        a.homeZ = z;
        this.go(a, x, z, t.walk * 1.3, 'walking');
      } else if (a.stare > patience + 14) a.stare = 0;
      return;
    }
    if (a.task.kind === 'go' && a.state === 'walking' && a.stare > 1) return;
    if (a.state !== 'alert') this.stay(a, 'alert', 'alert', 2.5 + rng.next() * 3);
    this.face(a, dx, dz, dt);
    if (a.signalIn > 0) return;
    if (/deer/.test(a.record.id) && d < gives * 1.7) {
      // The stamp of a forefoot, and now and then a snort at something it cannot quite make out.
      a.signalIn = 2.2 + rng.next() * 4;
      this.noiseFrom(a, 'bound', ctx, 0.5, 60);
      if (rng.next() < 0.25) {
        a.cry = true;
        this.warn(a, 70, 0.25);
      }
    } else if (a.record.id === 'american_beaver' && d < gives * 1.6 && this.floats(t, a.x, a.z)) {
      a.signalIn = 12 + rng.next() * 10;
      a.cry = true;
      this.warn(a, 60, 0.3);
      a.task = { kind: 'dive' };
      a.timer = 8 + rng.next() * 10;
    }
  }

  private noiseFrom(a: Individual, sound: AlarmSound, ctx: FaunaContext, loud: number, reach: number): void {
    const volume = this.loudness(a, ctx, reach) * loud;
    if (volume > 0.02) this.onAlarm?.(sound, a.record, { x: a.x, y: a.y, z: a.z }, volume);
  }

  /** One alarm more or less hardly matters once the cause of it has long sat still. */
  private disturb(amount: number): void {
    this.hush.startle(amount * (this.stillFor < 20 ? 1 : 0.15));
  }

  /** Everything within earshot of an alarm looks up. */
  private warn(a: Individual, reach: number, amount: number): void {
    for (const o of this.animals) {
      if (o === a || o.tame || o.wariness.settles >= 1 || o.record.group === 'fish') continue;
      const d = Math.hypot(o.x - a.x, o.z - a.z);
      if (d > reach) continue;
      o.awareness = Math.min(0.49, Math.max(o.awareness, o.awareness + amount * (1 - (0.5 * d) / reach)));
      o.shaken = Math.max(o.shaken, 18);
      if (o.state === 'singing') o.timer = Math.min(o.timer, 0.5);
    }
  }

  /** It has had enough: out of sight, with whatever noise its kind makes about it. */
  private leave(a: Individual, ctx: FaunaContext): void {
    const { wariness: w, rng, sense } = a;
    const d = Math.hypot(a.x - ctx.x, a.z - ctx.z);
    a.leaving = { goal: w.flight >= 30 ? Math.max(95, w.flight * 1.9) : w.flight >= 5 ? 26 + rng.next() * 22 : w.flight * 4, legs: 0 };
    a.awareness = 1;
    a.shaken = 60;
    a.stare = 0;
    a.then = null;
    a.nest = null;
    if (w.alarm === 'call') a.cry = rng.next() < 0.75;
    else if (w.alarm !== 'none') this.noiseFrom(a, w.alarm, ctx, 1, 45);
    if (/deer/.test(a.record.id)) this.noiseFrom(a, 'bound', ctx, 0.9, 80);
    if (w.sentinel || a.cry || w.alarm === 'wings') this.warn(a, 45, 0.25);
    if (w.flight > 5) this.disturb(0.08);
    if (w.flight >= 30 && d < 130) {
      const top = Math.max(sense.sight, sense.hearing, sense.scent);
      if (sense.scent === top && sense.sight < 0.9) this.teach('scented');
      else if (ctx.speed > 2) this.teach('haste');
      else if (sense.hearing === top) this.teach('heard');
      if (a.record.id === 'white_tailed_deer' && this.inCone(ctx, a.x, a.z)) this.teach('flag');
    }
    this.flee(a, ctx);
  }

  /** Between legs of its escape: far enough and hidden, or on again. Returns whether that settled what it does next. */
  private keepLeaving(a: Individual, ctx: FaunaContext): boolean {
    const { leaving: l, wariness: w } = a;
    if (!l || this.pendingClimb.has(a.key) || a.support?.kind === 'trunk') {
      a.leaving = null;
      a.awareness = 0.6;
      return false;
    }
    if (a.task.kind === 'dive') this.surface(a);
    const d = Math.hypot(a.x - ctx.x, a.z - ctx.z);
    const unseen = a.hidden || !this.couldSee(ctx, a.x, a.z, a.size);
    if ((d >= l.goal && (unseen || d > l.goal * 1.7)) || l.legs >= 7) {
      a.leaving = null;
      a.awareness = 0.45;
      if (w.flight >= 16 && unseen && d > 45 && !a.pinned) {
        const group = this.away.find((g) => g.record === a.record && this.clock - g.since < 25);
        if (group) group.count++;
        else this.away.push({ record: a.record, count: 1, x: a.homeX, z: a.homeZ, since: this.clock, who: a.who, calm: a.calm * 0.7 });
        a.left = true;
      }
      a.homeX = a.x;
      a.homeZ = a.z;
      this.stay(a, a.support ? 'perch' : a.traits.niche === 'surface' ? 'swim' : 'alert', 'alert', 3 + a.rng.next() * 6);
      return true;
    }
    l.legs++;
    this.flee(a, ctx);
    return true;
  }

  /** Somewhere to run: away from the player, and into cover or behind the lie of the land. */
  private refuge(a: Individual, ctx: FaunaContext, away: number, reach: number): number {
    let best = away;
    let most = -Infinity;
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
      const x = a.x + Math.cos(away + turn) * reach;
      const z = a.z + Math.sin(away + turn) * reach;
      if (!this.allowed(a.traits, x, z)) continue;
      const s = Math.cos(turn) + coverOf(this.world.habitatAt(x, z), ctx.season) * 0.7 + (this.blocked(ctx, x, this.world.heightAt(x, z) + a.size * 0.6, z) ? 0.45 : 0) + a.rng.next() * 0.2;
      if (s > most) {
        most = s;
        best = away + turn;
      }
    }
    return best;
  }

  private flee(a: Individual, ctx: FaunaContext): void {
    const { traits: t, rng } = a;
    const big = isFar(t);
    const d = Math.hypot(a.x - ctx.x, a.z - ctx.z);
    const left = (a.leaving?.goal ?? t.wary * 2.2) - d;
    const legs = a.leaving?.legs ?? 0;
    let away = Math.atan2(a.z - ctx.z, a.x - ctx.x);
    const reach = Math.min(t.fly > 0 ? 130 : 60, Math.max(t.wary > 5 ? 9 : 3, left + 8) * (0.9 + rng.next() * 0.4));
    if (big && t.niche === 'ground') away = this.refuge(a, ctx, away, Math.min(reach, 45));
    else away += (rng.next() - 0.5) * 1.1;
    let x = a.x + Math.cos(away) * reach;
    let z = a.z + Math.sin(away) * reach;
    switch (t.escape) {
      case 'fly': {
        if (big && t.waterNeed >= 0.5) {
          // Follow the water rather than vanish into the trees.
          for (let i = 0; i < 8; i++) {
            const ang = away + ((i % 2 ? -1 : 1) * Math.ceil(i / 2)) * 0.35;
            const px = a.x + Math.cos(ang) * reach;
            const pz = a.z + Math.sin(ang) * reach;
            const w = this.search(rng, px, pz, 14, (qx, qz) => this.world.waterAt(qx, qz) !== null);
            if (!w || Math.hypot(w[0] - ctx.x, w[1] - ctx.z) < d + 12) continue;
            [x, z] = w;
            break;
          }
        }
        const down = t.niche === 'ground' || t.niche === 'shore' || t.niche === 'surface' || t.niche === 'stem';
        const to = t.niche === 'air' ? this.airSpot(a, x, z) : down ? this.site(a, x, z) : (this.treeSpot(a, x, z, 14) ?? this.site(a, x, z));
        if (to) this.fly(a, to, 'fleeing');
        else {
          // No good landing in reach: any clear ground that way will do.
          const [gx, gz] = this.openTarget(a, away, reach);
          this.go(a, gx, gz, t.run, 'fleeing');
        }
        a.homeX = x;
        a.homeZ = z;
        return;
      }
      case 'climb': {
        const tree = this.world.treesNear(a.x, a.z, 14).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
        if (tree && a.support?.kind !== 'trunk') {
          // Swing round to the far side of the trunk before climbing.
          const side = Math.atan2(tree.x - ctx.x, tree.z - ctx.z);
          const r = trunkRadius(tree.height, 0.5) * (tree.girth ?? 1);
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
          a.task = { kind: 'climb', y: Math.min(a.y + 2 + rng.next() * 2, a.support.y + (a.support.tipY - a.support.y) * 0.7), speed: t.run * 0.4 };
          a.timer = 8;
          return;
        }
        break;
      }
      case 'dive':
        if (t.niche === 'surface' && this.floats(t, a.x, a.z) && legs % 2 === 0) {
          a.task = { kind: 'dive' };
          a.timer = 7 + rng.next() * 9;
          return;
        }
        break;
      case 'leap': {
        const w = this.search(rng, a.x, a.z, 3.2, (px, pz) => this.floats(t, px, pz));
        if (w && !this.floats(t, a.x, a.z)) {
          this.fly(a, { x: w[0], y: this.surfaceY(t, w[0], w[1]), z: w[1], heading: a.heading, tilt: 0, support: null }, 'fleeing', 'run', 2.6);
          a.leaving = null;
          return;
        }
        if (w) {
          a.task = { kind: 'dive' };
          a.timer = 6 + rng.next() * 8;
          a.leaving = null;
          return;
        }
        break;
      }
    }
    const swims = t.niche === 'underwater' || t.niche === 'surface';
    const [gx, gz] = this.openTarget(a, away, reach);
    // A dash first, then an easier pace once there is some distance in hand.
    this.go(a, gx, gz, swims ? Math.max(t.run * 0.6, t.swim * 3.5) : t.run * (legs > 1 ? 0.55 : 1), 'fleeing');
    a.homeX = gx;
    a.homeZ = gz;
  }

  /** Whatever its kind does that is worth watching. Returns whether it is now doing it. */
  private habit(a: Individual, ctx: FaunaContext): boolean {
    const { traits: t, rng, record } = a;
    const kind = HABITS[record.id];
    if (!kind) return this.feedYoung(a, ctx);
    if (rng.next() > 0.45) return false;
    switch (kind) {
      case 'stand_and_strike':
        this.stay(a, 'alert', 'hunting', 6 + rng.next() * 12);
        a.then = () => {
          this.stay(a, 'forage', 'hunting', 0.9);
          a.then = () => this.stay(a, 'idle', 'hunting', 2 + rng.next() * 2);
        };
        return true;

      case 'pounce': {
        // Creep, listen, and go in from above, nose first.
        const [x, z] = this.openTarget(a, a.heading + (rng.next() - 0.5) * 1.6, 3 + rng.next() * 5);
        this.go(a, x, z, t.walk * 0.45, 'hunting');
        a.then = () => {
          this.stay(a, 'alert', 'hunting', 2.5 + rng.next() * 3);
          a.then = () => {
            const [px, pz] = this.openTarget(a, Math.atan2(Math.cos(a.heading), Math.sin(a.heading)), 2.6);
            this.fly(a, { x: px, y: this.surfaceY(t, px, pz), z: pz, heading: a.heading, tilt: 0, support: null }, 'hunting', 'run', 3.4);
            if (a.task.kind === 'fly') a.task.arc = 0.85;
            a.then = () => this.stay(a, 'forage', 'hunting', 3 + rng.next() * 3);
          };
        };
        return true;
      }

      case 'plunge': {
        if (!a.support) return false;
        const w = this.search(rng, a.x, a.z, 14, (px, pz) => this.world.waterAt(px, pz) !== null);
        if (!w) return false;
        const back: Spot = { x: a.x, y: a.y, z: a.z, heading: a.heading, tilt: a.tilt, support: a.support };
        this.stay(a, 'perch', 'hunting', 6 + rng.next() * 14);
        a.then = () => {
          this.fly(a, { x: w[0], y: (this.world.waterAt(w[0], w[1]) ?? 0) + 0.05, z: w[1], heading: a.heading, tilt: 0.6, support: null }, 'hunting', 'fly', 10);
          a.then = () => {
            this.noiseFrom(a, 'splash', ctx, 0.7, 45);
            this.fly(a, back, 'in flight');
          };
        };
        return true;
      }

      case 'swoop': {
        if (!a.support || ctx.dayPart === 'day') return false;
        const p = this.search(rng, a.x + (rng.next() - 0.5) * 24, a.z + (rng.next() - 0.5) * 24, 8, (px, pz) => this.world.waterAt(px, pz) === null);
        if (!p) return false;
        this.stay(a, 'perch', 'hunting', 12 + rng.next() * 20);
        a.then = () => {
          this.fly(a, { x: p[0], y: this.world.heightAt(p[0], p[1]), z: p[1], heading: a.heading, tilt: 0, support: null }, 'hunting');
          a.then = () => {
            this.stay(a, 'forage', 'hunting', 2 + rng.next() * 4);
            a.then = () => void this.toTree(a, a.homeX, a.homeZ, 16);
          };
        };
        return true;
      }

      case 'sky_dance': {
        if (ctx.season !== 'spring' || (ctx.dayPart !== 'dusk' && ctx.dayPart !== 'dawn')) return false;
        // Buzzes on the ground, spirals up out of sight, and drops back to the same spot.
        const ground: Spot = { x: a.homeX, y: this.world.heightAt(a.homeX, a.homeZ), z: a.homeZ, heading: a.heading, tilt: 0, support: null };
        this.stay(a, 'sing', 'singing', 14 + rng.next() * 12);
        a.then = () => {
          a.task = { kind: 'soar', x: a.x + 8, z: a.z, r: 13, h: 45, angle: Math.PI, dir: 1, state: 'courting' };
          a.timer = 22;
          a.then = () => this.fly(a, ground, 'courting', 'fly', 11);
        };
        return true;
      }

      case 'haul_out': {
        if (!this.floats(t, a.x, a.z)) {
          this.stay(a, 'forage', rng.next() < 0.6 ? 'foraging' : 'grooming', 12 + rng.next() * 22);
          return true;
        }
        const p = this.search(rng, a.x, a.z, 13, (px, pz) => this.world.waterAt(px, pz) === null && this.shoreWithin(px, pz, 2));
        if (!p || rng.next() < 0.5) return false;
        this.go(a, p[0], p[1], t.swim * 0.8, 'swimming');
        a.then = () => this.stay(a, 'forage', 'foraging', 16 + rng.next() * 22);
        return true;
      }
    }
  }

  /** Songbirds with a nest go back and forth with food, over and over from the same few places. */
  private feedYoung(a: Individual, ctx: FaunaContext): boolean {
    const { traits: t, rng } = a;
    if (t.niche !== 'tree' || t.fly <= 0 || a.size > 0.25 || ctx.season !== 'summer' || ctx.dayPart === 'night') return false;
    // About a third of them have young at any time.
    if (!a.nest) {
      if (a.who % 3 !== 0 || !a.support) return false;
      a.nest = { x: a.x, y: a.y, z: a.z, heading: a.heading, tilt: a.tilt, support: a.support };
    }
    const { nest } = a;
    if (rng.next() < 0.3) return false;
    const turn = rng.next() * TAU;
    const r = 5 + rng.next() * 9;
    const x = nest.x + Math.cos(turn) * r;
    const z = nest.z + Math.sin(turn) * r;
    const p = t.groundFeeder ? this.search(rng, x, z, 8, (px, pz) => this.world.waterAt(px, pz) === null) : null;
    const to = p ? { x: p[0], y: this.world.heightAt(p[0], p[1]), z: p[1], heading: turn, tilt: 0, support: null } : this.treeSpot(a, x, z, 8);
    if (!to) return false;
    this.fly(a, to);
    a.then = () => {
      this.stay(a, 'forage', 'gathering food', 5 + rng.next() * 9);
      a.then = () => {
        this.fly(a, nest);
        a.then = () => this.stay(a, 'forage', 'feeding young', 3 + rng.next() * 3);
      };
    };
    return true;
  }

  private readonly pendingClimb = new Map<number, StandingTree>();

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
    const ease = this.easeOf(a, ctx);
    if (a.task.kind === 'hide' && ease < 0.4) {
      a.timer = 8 + roll * 12;
      return;
    }
    if (awake && !climb && ease > 0.3 && this.habit(a, ctx)) return;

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
        if (t.sings && record.call && !ONLY_ALARM.has(record.id) && roll < 0.42 * ease && ctx.season !== 'autumn') {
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
          // Small birds work their way right up to someone who has become part of the place.
          const [x, z] = this.waited && !a.nest && rng.next() < 0.2 ? [ctx.x + (rng.next() - 0.5) * 14, ctx.z + (rng.next() - 0.5) * 14] : near(16);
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
        const voice = t.sings && record.call ? ((breeding ? 0.36 : 0.1) + (ctx.dayPart === 'dawn' ? 0.2 : 0)) * ease : 0;
        // While the woods are uneasy, small birds sit tight and say nothing.
        if (a.support && ease < 0.5 && rng.next() > ease + 0.25) {
          this.stay(a, 'perch', 'perched', 5 + rng.next() * 9);
          return;
        }
        if (a.support && roll < voice) {
          this.stay(a, 'sing', 'singing', 10 + rng.next() * 16);
          return;
        }
        if (a.support && t.niche === 'trunk' && roll < voice + 0.4) {
          this.stay(a, t.escape === 'freeze' ? 'idle' : 'forage', t.escape === 'freeze' ? 'resting' : 'foraging', 6 + rng.next() * 10);
          return;
        }
        if (t.groundFeeder && ease > 0.4 && roll < voice + 0.32) {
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
      const r = trunkRadius(climb.height, 1) * (climb.girth ?? 1);
      a.x = climb.x + Math.sin(side) * r;
      a.z = climb.z + Math.cos(side) * r;
      a.heading = side + Math.PI;
      a.tilt = -Math.PI / 2;
      a.support = { kind: 'trunk', x: climb.x, y: climb.y, z: climb.z, tipX: climb.x + (climb.leanX ?? 0) * climb.height, tipY: climb.y + climb.height, tipZ: climb.z + (climb.leanZ ?? 0) * climb.height };
      a.task = { kind: 'climb', y: climb.y + Math.min(climb.height * 0.6, 2.5 + rng.next() * 4), speed: Math.min(2.2, t.run * 0.5) };
      a.timer = 12;
      return;
    }
    if (a.support?.kind === 'trunk') {
      // Wait up the tree, scolding, until the way down is clear.
      const clear = a.tame || (a.awareness < 0.5 && ease > 0.35) || Math.hypot(a.x - ctx.x, a.z - ctx.z) > a.wariness.flight * 4;
      if (!clear || roll < 0.4) this.stay(a, 'idle', a.awareness > 0.5 && a.wariness.sentinel && roll < 0.6 ? 'scolding' : 'perched', 5 + rng.next() * 8);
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
    if (t.sings && record.call && t.fly > 0 && ctx.season === 'spring' && roll < 0.2 * ease) {
      this.stay(a, 'sing', 'singing', 6 + rng.next() * 8);
      return;
    }
    if (lead === a && isFar(t) && !a.tame && roll > 0.86) {
      // Moves on to better ground, which is how it comes past someone sitting still.
      let best: [number, number] | null = null;
      let most = this.appeal(record, a.x, a.z, ctx) * 0.6;
      for (let i = 0; i < 4; i++) {
        const ang = rng.next() * TAU;
        const r = 22 + rng.next() * 40;
        const p: [number, number] = [a.x + Math.cos(ang) * r, a.z + Math.sin(ang) * r];
        const score = this.appeal(record, p[0], p[1], ctx);
        if (score > most) {
          most = score;
          best = p;
        }
      }
      if (best) {
        const [x, z] = this.openTarget(a, Math.atan2(best[1] - a.z, best[0] - a.x), Math.hypot(best[0] - a.x, best[1] - a.z));
        a.homeX = x;
        a.homeZ = z;
        this.go(a, x, z, t.walk * 0.9, 'walking');
        return;
      }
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

  /** Radians to turn aside so that a large animal goes round trunks instead of through them. */
  private veer(a: Individual, left: number): number {
    if (a.size < 0.35 || a.traits.niche !== 'ground' || this.pendingClimb.has(a.key)) return 0;
    if (this.clock < a.veerUntil) return a.veer;
    a.veerUntil = this.clock + 0.2;
    a.veer = 0;
    const s = Math.sin(a.heading);
    const c = Math.cos(a.heading);
    const look = Math.min(left, 1.5 + a.speed * 0.7);
    let nearest = Infinity;
    for (const t of this.world.treesNear(a.x + (s * look) / 2, a.z + (c * look) / 2, look / 2 + 1)) {
      const along = (t.x - a.x) * s + (t.z - a.z) * c;
      const across = (t.x - a.x) * c - (t.z - a.z) * s;
      const room = trunkRadius(t.height, 1) + 0.15 + a.size * 0.14;
      if (along < 0.1 || along > look || along > nearest || Math.abs(across) > room) continue;
      nearest = along;
      a.veer = -Math.sign(across || 1) * Math.min(0.9, Math.atan2(room - Math.abs(across) + 0.25, along) + 0.1);
    }
    return a.veer;
  }

  /** Carries out the current task for one time step. */
  private act(a: Individual, dt: number): void {
    const { task, traits: t } = a;
    const { swims } = this.underfoot(a);
    a.hidden = task.kind === 'dive' || task.kind === 'hide';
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
          if (a.leaving && BURROWS.test(a.record.id)) {
            a.leaving = null;
            a.task = { kind: 'hide' };
            a.timer = 15 + a.rng.next() * 30;
          }
          return;
        }
        const off = this.turnTo(a, Math.atan2(dx, dz) + this.veer(a, d), dt * (task.state === 'fleeing' ? 9 : 3.2));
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
          const frog = task.pose !== 'fly' && t.escape === 'leap';
          if (a.then || a.leaving) {
            this.stay(a, to.support ? 'perch' : t.niche === 'surface' ? 'swim' : 'alert', a.leaving ? 'alert' : task.state, 0.2);
          } else if (frog) {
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
        a.state = task.state ?? 'in flight';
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
        if (a.support?.kind === 'trunk') {
          // Keep to the bark of a leaning trunk.
          const rise = (Math.sign(dy) * step) / Math.max(0.1, a.support.tipY - a.support.y);
          a.x += (a.support.tipX - a.support.x) * rise;
          a.z += (a.support.tipZ - a.support.z) * rise;
        }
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

      case 'hide':
        a.speed = 0;
        a.state = 'resting';
        return;

      case 'dive':
        a.speed = 0;
        a.pose = 'swim';
        a.state = 'swimming';
        a.y = this.surfaceY(t, a.x, a.z);
        return;
    }
  }

  /** The surface it stands or floats on, looked up again only once it has moved or turned. */
  private underfoot(a: Individual): Individual['ground'] {
    const { ground: g, traits: t } = a;
    const slack = Math.min(0.08, a.size * 0.08);
    if (Math.abs(g.x - a.x) + Math.abs(g.z - a.z) <= slack && Math.abs(wrap(g.heading - a.heading)) < 0.15) return g;
    g.x = a.x;
    g.z = a.z;
    g.heading = a.heading;
    const wet = this.world.waterAt(a.x, a.z) !== null;
    g.swims = wet && (t.niche === 'surface' || t.niche === 'underwater' || t.amphibious) && this.floats(t, a.x, a.z);
    g.y = this.surfaceY(t, a.x, a.z);
    g.slope = 0;
    if (!wet && !a.support && t.niche !== 'air' && t.niche !== 'sky') {
      const r = Math.max(0.12, a.size * 0.5);
      const s = Math.sin(a.heading) * r;
      const c = Math.cos(a.heading) * r;
      g.slope = Math.atan2(this.world.heightAt(a.x + s, a.z + c) - this.world.heightAt(a.x - s, a.z - c), 2 * r);
    }
    return g;
  }

  /** Keeps feet on the ground (or belly at the waterline) and larger bodies level with the slope. */
  private settle(a: Individual, dt: number): void {
    const { y, slope } = this.underfoot(a);
    a.y += (y - a.y) * (Math.abs(y - a.y) > 0.6 ? 1 : Math.min(1, dt * 12));
    a.tilt += (-Math.max(-0.7, Math.min(0.7, slope)) - a.tilt) * Math.min(1, dt * 6);
  }

  private speak(a: Individual, dt: number, ctx: FaunaContext): void {
    const call = a.record.call;
    if (!call || (a.hidden && !a.cry)) return;
    a.callIn -= dt;
    if (a.callIn > 0 && !a.cry) return;
    const phrase = (call.notes * (call.noteMs + call.gapMs)) / 1000;
    const singing = a.state === 'singing';
    const scolding = a.state === 'scolding';
    const cry = a.cry;
    a.cry = false;
    a.callIn = singing ? phrase + 2.5 + a.rng.next() * 6 : scolding ? phrase + 0.8 + a.rng.next() * 2 : 25 + a.rng.next() * 60;
    // Outside song bouts animals keep quiet, but for birds on the wing giving an occasional call.
    const passing = a.state === 'in flight' && a.record.group === 'bird' && call.pattern !== 'drum' && !ONLY_ALARM.has(a.record.id);
    if (!singing && !scolding && !cry && !passing) return;
    const volume = this.loudness(a, ctx, 45 + Math.min(70, a.size * 160));
    if (volume > 0.01) this.onCall?.(a.record, { x: a.x, y: a.y, z: a.z }, volume);
  }

  private loudness(a: Individual, ctx: FaunaContext, reach: number): number {
    return Math.max(0, 1 - Math.hypot(a.x - ctx.x, a.y - ctx.y, a.z - ctx.z) / reach) ** 1.4;
  }
}
