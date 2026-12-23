/**
 * Who went where in the last few days, and what they were about. Each day writes a set of small stories on the
 * land: a deer from bed to food to water, a fox that crossed a hare, an owl that heard a vole. The same day of
 * the same world always tells the same stories, so nothing is saved. New snow wipes them out; age softens them.
 */
import { Rng } from '../sim/Rng';
import { SEASON_LENGTH, YEAR_LENGTH, seasonOf } from '../sim/Seasons';
import type { Season } from '../sim/Types';
import { gaitOf, layPrints, type GaitId, type RoutePoint, type StampId } from './Gait';
import { WORLD_HALF, type Land } from './Land';
import { clamp01, rnd } from './noise';
import { footingAt, printDepth, snowDepthAt, wetAt, type Footing, type Substrate, type TrackMoment, type TrackWorld } from './TrackGround';
import { HOURS, STORIES, type Kit, type Resting, type Story, type StoryKind, type Trail } from './TrackStories';
import { streamside } from './TrackWays';
import { HABITATS, type HabitatId } from './types';

export type { Sign, SignKind, Story, Trail } from './TrackStories';

/** A story not yet worked out: cheap to list, built when the player comes near. */
export interface Episode {
  id: string;
  kind: string;
  x: number;
  z: number;
  reach: number;
  madeAt: number;
  build(): Story;
}

/** One print, or one tile of a strip, ready to draw. */
export interface Mark {
  stamp: StampId;
  x: number;
  z: number;
  heading: number;
  right: boolean;
  scale: number;
  /** How far it sinks, in metres. */
  depth: number;
  substrate: Substrate;
  /** 0 - 1, how well this ground took it. */
  clarity: number;
  madeAt: number;
  maker: string;
  seed: number;
  gait?: GaitId;
  /** 0 - 1, how nearly it goes through the snow to the ground. */
  through: number;
  /** 0 where a strip begins or ends, 1 where another tile follows. */
  fade0?: number;
  fade1?: number;
}

/** Days a story stays legible at most. */
const MEMORY = 3;
/** How long (days) an animal stays put at the end of its trail. */
const STAYS = 0.34;
const SEASON_INDEX: Record<Season, number> = { spring: 0, summer: 1, autumn: 2, winter: 3 };

const STRIP_DEPTH: Partial<Record<StampId, number>> = { slide: 0.07, trough: 0.075, tunnel: 0.055, drag: 0.018 };
/** Length (m) of one tile of each strip as painted. */
const STRIP_TILE: Partial<Record<StampId, number>> = { slide: 0.72, trough: 0.66, tunnel: 0.16, drag: 0.128 };
/** Sizes the tunnel stamp up to a vole's true run. */
export const STRIP_SCALE: Partial<Record<StampId, number>> = { tunnel: 1.25 };

/** Turns a trail into marks on the ground as it is now. Prints the ground did not take are left out. */
export function marksOf(t: Trail, world: TrackWorld, snow: TrackMoment['snow']): Mark[] {
  const out: Mark[] = [];
  const first = t.route.points[0];
  const seed = first.x * 3.1 + first.z * 1.7;
  // Footing changes slowly beside the length of a stride, so it is looked up once a metre.
  let spot = -1;
  let here: Footing = { substrate: 'soil', clarity: 0, snow: 0 };
  const footing = (at: number): Footing => {
    const i = Math.floor(at);
    if (i !== spot) {
      spot = i;
      const p = t.route.sample(i + 0.5);
      here = wetAt(world, p.x, p.z) ? { substrate: 'mud', clarity: 0, snow: 0 } : footingAt(world, p.x, p.z, snow(p.x, p.z));
    }
    return here;
  };
  const through = (f: Footing, depth: number): number => (f.substrate === 'snow' ? clamp01(1 - (f.snow - depth) / 0.05) : 0);
  for (const s of t.strips) {
    const scale = s.width * (STRIP_SCALE[s.stamp] ?? 1);
    const tile = STRIP_TILE[s.stamp]! * s.width;
    const n = Math.max(1, Math.round((s.to - s.from) / tile));
    for (let i = 0; i < n; i++) {
      const at = s.from + (i + 0.5) * tile;
      const f = footing(at);
      if (f.clarity < 0.3 || (s.stamp !== 'drag' && f.substrate !== 'snow')) continue;
      const p = t.route.sample(at);
      const depth = Math.min(STRIP_DEPTH[s.stamp]!, f.substrate === 'snow' ? f.snow : 0.012);
      out.push({
        stamp: s.stamp, x: p.x, z: p.z, heading: p.heading, right: true, scale, depth, through: through(f, depth),
        substrate: f.substrate, clarity: f.clarity, madeAt: t.madeAt, maker: t.maker, seed: seed + i, fade0: i ? 1 : 0, fade1: i < n - 1 ? 1 : 0,
      });
    }
  }
  let patch = -Infinity;
  for (const s of t.stretches) {
    for (const p of layPrints(gaitOf(t.maker, s.gait), t.route, s.from, Math.min(s.to, t.route.length), seed + s.from)) {
      const f = footing(p.at);
      const bite = f.clarity * (1 + 0.36 * (rnd(p.seed * 1.7) - 0.5));
      if (bite < 0.3) continue;
      const depth = printDepth(t.maker, f) * (s.gait === 'gallop' ? 1.3 : 1);
      // Prints only take where there is bare mud, so show it.
      if (f.substrate === 'mud' && Math.abs(p.at - patch) > 0.8) {
        patch = p.at;
        out.push({ stamp: 'mud', x: p.x, z: p.z, heading: rnd(p.seed) * 6.28, right: rnd(p.seed + 2) < 0.5, scale: 0.75 + rnd(p.seed + 1) * 0.5, depth: 0.012, through: 0, substrate: 'mud', clarity: f.clarity * 0.62, madeAt: t.madeAt, maker: '', seed: p.seed });
      }
      out.push({
        stamp: p.stamp, x: p.x, z: p.z, heading: p.heading, right: p.right, scale: t.size * (p.registered ? 1.03 : 1), depth, through: through(f, depth),
        substrate: f.substrate, clarity: Math.min(1, bite), madeAt: t.madeAt, maker: t.maker, seed: p.seed, gait: s.gait,
      });
    }
  }
  return out;
}

/** An animal still at the end of its own fresh trail. */
export interface TrailEnd {
  trail: string;
  /** Fauna id. */
  id: string;
  x: number;
  z: number;
  heading: number;
  doing: Resting;
}

interface Site extends RoutePoint {
  h: HabitatId;
}

/** Heights on a 3 m lattice, kept: finding a way asks for the same slopes over and over. */
function remembered(height: (x: number, z: number) => number, cell = 3): (x: number, z: number) => number {
  const known = new Map<number, number>();
  const at = (i: number, j: number): number => {
    const key = (i + 4096) * 8192 + j + 4096;
    let h = known.get(key);
    if (h === undefined) known.set(key, (h = height(i * cell, j * cell)));
    return h;
  };
  return (x, z) => {
    const fx = x / cell;
    const fz = z / cell;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    return (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - tz) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * tz;
  };
}

const phaseOf = (day: number): number => (((day % YEAR_LENGTH) + YEAR_LENGTH) % YEAR_LENGTH) / YEAR_LENGTH;

export class TrackPlanner {
  private readonly world: TrackWorld;
  private readonly seed: number;
  private readonly sites: Site[] = [];
  private readonly byHabitat = new Map<HabitatId, Site[]>(HABITATS.map((h) => [h, []]));
  private readonly banks: RoutePoint[] = [];
  private readonly days = new Map<number, Episode[]>();

  /** @param keepOff ground that people use, left free of stories */
  constructor(world: TrackWorld, land: Pick<Land, 'places'>, seed = 1938, keepOff: ReadonlyArray<{ x: number; z: number; radius: number }> = []) {
    this.world = { ...world, heightAt: remembered(world.heightAt), isWet: (x, z) => wetAt(world, x, z) };
    this.seed = seed;
    const add = (x: number, z: number): Site | null => {
      if (keepOff.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius)) return null;
      const h = world.habitatAt(x, z);
      if (h === 'stream' || wetAt(world, x, z)) return null;
      const s = { x, z, h };
      this.sites.push(s);
      this.byHabitat.get(h)!.push(s);
      return s;
    };
    const cell = 26;
    const n = Math.floor((WORLD_HALF - 20) / cell);
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const s = add((i + (rnd(i * 3.3 + j * 7.7) - 0.5) * 0.8) * cell, (j + (rnd(i * 5.9 - j * 2.1) - 0.5) * 0.8) * cell);
        if (!s || world.streamDistance(s.x, s.z) > cell) continue;
        const b = streamside(world, s, cell * 1.5);
        if (b && !wetAt(world, b.x, b.z)) this.banks.push(b);
      }
    }
    // The places players are drawn to should have a little more to read.
    for (const p of land.places) for (let i = 0; i < 3; i++) add(p.x + 9 - i * 12, p.z + 7 + i * 9);
  }

  /** The stories of one day. */
  day(day: number): readonly Episode[] {
    const known = this.days.get(day);
    if (known) return known;
    const out: Episode[] = [];
    const season = seasonOf(day);
    STORIES.forEach((s, kind) => {
      // What stays put belongs to the season, and is told again each day under the same name.
      const era = s.fixed ? Math.floor(day / SEASON_LENGTH) : day;
      const r = new Rng((this.seed * 131 + era * 977 + kind * 7919) >>> 0);
      const starts = s.bank ? this.banks : s.starts.flatMap((h) => this.byHabitat.get(h)!);
      for (let i = 0; i < s.perDay[SEASON_INDEX[season]] && starts.length; i++) {
        const at = r.pick(starts)!;
        const [from, to] = r.pick<readonly [number, number]>(HOURS[s.hours])!;
        const madeAt = day + from + (to - from) * r.next();
        const seed = Math.floor(r.next() * 1e9);
        const snowy = snowDepthAt(this.world, at.x, at.z, phaseOf(day)) > 0.05;
        if (s.snow && !snowy) continue;
        const id = `${s.kind}@${era}#${i}`;
        let story: Story | null = null;
        out.push({ id, kind: s.kind, x: at.x, z: at.z, reach: s.reach, madeAt, build: () => (story ??= this.tell(s, { id, at, madeAt, season, snowy }, seed)) });
      }
    });
    this.days.set(day, out);
    if (this.days.size > MEMORY + 4) for (const k of this.days.keys()) if (Math.abs(k - day) > MEMORY + 1) this.days.delete(k);
    return out;
  }

  private tell(s: StoryKind, about: Pick<Kit, 'id' | 'at' | 'madeAt' | 'season' | 'snowy'>, seed: number): Story {
    const r = new Rng(seed);
    const { world } = this;
    const apart = (a: RoutePoint, b: RoutePoint) => Math.hypot(a.x - b.x, a.z - b.z);
    const told = s.tell({
      ...about, world, r,
      site: (near, min, max, habitats) => {
        const fits = this.sites.filter((q) => habitats.includes(q.h) && apart(q, near) >= min && apart(q, near) <= max);
        return r.pick(fits) ?? null;
      },
      tree: (near, min, max, test) => {
        const fits = world.treesNear(near.x, near.z, max).filter((t) => t.height > 5 && apart(t, near) >= min && (!test || test(t.id)));
        const t = r.pick(fits);
        return t ? { x: t.x, z: t.z, r: t.radius ?? 0.02 + 0.013 * t.height } : null;
      },
    });
    return { id: about.id, kind: s.kind, tale: told?.tale ?? '', trails: told?.trails ?? [], signs: told?.signs ?? [] };
  }

  /** Stories that can still be read near a point, newest first. */
  episodes(m: TrackMoment, x: number, z: number, range: number): Episode[] {
    const out: Episode[] = [];
    const seen = new Set<string>();
    const today = Math.floor(m.now);
    for (let day = today + 1; day >= today - MEMORY; day--) {
      for (const e of this.day(day)) {
        if (e.madeAt > m.now || seen.has(e.id) || Math.hypot(e.x - x, e.z - z) > e.reach + range) continue;
        // Snow covers whatever lay there before it fell.
        if (e.madeAt < m.lastSnow && m.snow(e.x, e.z) > 0.03) continue;
        seen.add(e.id);
        out.push(e);
      }
    }
    return out;
  }

  /** The animals that can still be found where their own trails stop, near a point. */
  makers(m: TrackMoment, x: number, z: number, range: number): TrailEnd[] {
    return this.episodes(m, x, z, range).filter((e) => m.now - e.madeAt < STAYS).flatMap((e) =>
      e.build().trails.flatMap((t) => {
        if (!t.resting) return [];
        const p = t.route.sample(t.route.length);
        return Math.hypot(p.x - x, p.z - z) <= range ? [{ trail: t.id, id: t.maker, x: p.x, z: p.z, heading: p.heading, doing: t.resting }] : [];
      }),
    );
  }
}

export interface BarkSign {
  stamp: 'sapsucker' | 'pileated' | 'rub';
  maker: string;
  state: string;
  /** Height of its middle (m), and which way it faces (radians, atan2(z, x)). */
  height: number;
  facing: number;
  scale: number;
}

const SAPPY = /birch|maple|hemlock/;
const ANT_WOOD = /pine|hemlock|maple|beech|elm|spruce/;
const RUT: readonly HabitatId[] = ['hardwood', 'old_field', 'oak_ridge', 'rich_cove'];

/** The mark a tree carries, if any: fixed by the tree, except for the rubs of the autumn rut. */
export function barkSignOf(t: { id: string; x: number; z: number; dbhCm: number }, habitat: HabitatId, season: Season): BarkSign | null {
  const h = rnd(t.x * 7.13 + t.z * 3.77);
  const facing = rnd(t.x * 1.9 - t.z * 5.3) * 6.28;
  if (t.dbhCm >= 4 && t.dbhCm <= 13) {
    const rut = RUT.includes(habitat) && (season === 'autumn' || season === 'winter');
    return rut && h < 0.035 ? { stamp: 'rub', maker: 'white_tailed_deer', state: 'rub', height: 0.62, facing, scale: 0.9 + h * 4 } : null;
  }
  if (t.dbhCm >= 16 && SAPPY.test(t.id) && h > 0.5 && h < 0.545) return { stamp: 'sapsucker', maker: 'yellow_bellied_sapsucker', state: 'sap wells', height: 1.35 + clamp01((h - 0.5) * 20) * 0.6, facing, scale: 1 };
  if (t.dbhCm >= 38 && ANT_WOOD.test(t.id) && h > 0.8 && h < 0.83) return { stamp: 'pileated', maker: 'pileated_woodpecker', state: 'feeding holes', height: 1.5 + (h - 0.8) * 40, facing, scale: 1 };
  return null;
}
