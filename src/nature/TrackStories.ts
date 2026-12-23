/** The small stories animals write on the ground. TrackPlan decides where and when; this says what happened. */
import type { Rng } from '../sim/Rng';
import type { Season } from '../sim/Types';
import { gaitOf, Route, type GaitId, type RoutePoint, type StampId } from './Gait';
import { rnd } from './noise';
import { wetAt, type TrackWorld } from './TrackGround';
import { findWay, followBank, streamside } from './TrackWays';
import type { HabitatId } from './types';

/** Something left behind that is not a line of prints. 'mark' is pressed into the ground, or is only a point to read. */
export type SignKind = 'pellets' | 'moose_pellets' | 'hare_pellets' | 'scat' | 'bear_scat' | 'otter_scat' | 'owl_pellet' | 'porcupine_scat' | 'nip_twigs' | 'browse_torn' | 'browse_cut' | 'cones' | 'chewed_sticks' | 'mark';

export interface Sign {
  kind: SignKind;
  /** Fauna id of the maker. */
  maker: string;
  /** Matches an entry of tracks.json `sign`. */
  state: string;
  x: number;
  z: number;
  heading: number;
  scale: number;
  seed: number;
  madeAt: number;
  stamp?: StampId;
}

export interface Stretch {
  gait: GaitId;
  /** Metres along the route. */
  from: number;
  to: number;
}

export type Resting = 'bedded' | 'feeding' | 'up a tree' | 'in the water';

export interface Trail {
  id: string;
  maker: string;
  route: Route;
  stretches: Stretch[];
  /** Strips along the route: slides, tunnels, ploughed snow. */
  strips: Array<{ stamp: StampId; from: number; to: number; width: number }>;
  madeAt: number;
  /** What it left, and what it was going to. */
  from: string;
  to: string;
  /** The maker stopped at the end and is still there for a while. */
  resting: Resting | null;
  /** Size against the average of its kind. */
  size: number;
}

export interface Story {
  id: string;
  kind: string;
  /** One line telling what happened. */
  tale: string;
  trails: Trail[];
  signs: Sign[];
}

export interface Kit {
  world: TrackWorld;
  r: Rng;
  id: string;
  at: RoutePoint;
  madeAt: number;
  season: Season;
  snowy: boolean;
  site(near: RoutePoint, min: number, max: number, habitats: readonly HabitatId[]): RoutePoint | null;
  tree(near: RoutePoint, min: number, max: number, test?: (id: string) => boolean): { x: number; z: number; r: number } | null;
}

/** Times of day at which each kind of animal is about, as offsets from dawn in days. */
export const HOURS = {
  twilight: [[-0.05, 0.1], [0.47, 0.62]],
  night: [[0.5, 0.97]],
  day: [[0.04, 0.46]],
  any: [[0, 0.98]],
} as const;

export interface StoryKind {
  kind: string;
  /** How many a day in spring, summer, autumn and winter. */
  perDay: [number, number, number, number];
  starts: readonly HabitatId[];
  hours: keyof typeof HOURS;
  /** Everything in it lies within this distance (m) of its start. */
  reach: number;
  /** Only where snow lies. */
  snow?: boolean;
  /** Starts beside the stream. */
  bank?: boolean;
  /** The same place every day of the season. */
  fixed?: boolean;
  tell(k: Kit): Pick<Story, 'tale' | 'trails' | 'signs'> | null;
}

const FOREST: HabitatId[] = ['hardwood', 'rich_cove', 'hemlock_ravine', 'oak_ridge'];
const OPEN: HabitatId[] = ['meadow', 'old_field'];
const HARE: HabitatId[] = ['spruce_fir', 'krummholz', 'alder_bank', 'bog'];

function trail(k: Kit, name: string, maker: string, points: RoutePoint[], from: string, to: string, extra: Partial<Trail> = {}): Trail {
  const route = new Route(points);
  return {
    id: `${k.id}:${name}`, maker, route, stretches: [{ gait: gaitOf(maker).id, from: 0, to: route.length }], strips: [], madeAt: k.madeAt, from, to, resting: null,
    size: 0.93 + k.r.next() * 0.14, ...extra,
  };
}
const sign = (k: Kit, kind: SignKind, maker: string, state: string, p: RoutePoint, extra: Partial<Sign> = {}): Sign => ({
  kind, maker, state, x: p.x, z: p.z, heading: k.r.next() * 6.28, scale: 0.9 + k.r.next() * 0.2, seed: Math.floor(k.r.next() * 1e5), madeAt: k.madeAt, ...extra,
});
const beside = (k: Kit, p: RoutePoint, d: number): RoutePoint => {
  const a = k.r.next() * 6.28;
  return { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d };
};
/** A little to one side, unless that is in the water. */
const nudged = (k: Kit, p: RoutePoint, dx: number, dz: number): RoutePoint => (wetAt(k.world, p.x + dx, p.z + dz) ? p : { x: p.x + dx, z: p.z + dz });
const end = (t: Trail): RoutePoint => t.route.sample(t.route.length);
const long = (points: RoutePoint[], metres = 8): boolean => points.length > 2 && new Route(points).length >= metres;
const maybe = <T>(k: Kit, chance: number, v: T): T | null => (k.r.next() < chance ? v : null);

/** Alternates two ways of going, as weasels do. */
function mixed(length: number, r: Rng, a: GaitId, b: GaitId): Stretch[] {
  const out: Stretch[] = [];
  for (let at = 0, i = 0; at < length; i++) {
    const to = Math.min(length, at + (i % 2 ? 6 + r.next() * 12 : 14 + r.next() * 26));
    out.push({ gait: i % 2 ? b : a, from: at, to });
    at = to;
  }
  return out;
}

/** A trail from tree to tree, touching each trunk. */
function treeRound(k: Kit, maker: string, legs: number, min: number, max: number, wander: number): { trail: Trail; trees: RoutePoint[] } | null {
  const first = k.tree(k.at, 0, 25);
  if (!first) return null;
  const trees = [first];
  const points: RoutePoint[] = [];
  for (let i = 0; i < legs; i++) {
    const from = trees[trees.length - 1];
    const next = k.tree(from, min, max);
    if (!next || trees.some((t) => t.x === next.x && t.z === next.z)) continue;
    const a = Math.atan2(next.z - from.z, next.x - from.x);
    const off = (t: { x: number; z: number; r: number }, s: number) => ({ x: t.x + s * Math.cos(a) * (t.r + 0.2), z: t.z + s * Math.sin(a) * (t.r + 0.2) });
    points.push(...findWay(k.world, off(from, 1), off(next, -1), { seed: k.r.next() * 90, wander, step: 1.8 }));
    trees.push(next);
  }
  return long(points) ? { trail: trail(k, 'a', maker, points, 'a tree', 'another tree'), trees } : null;
}

const deerDay: StoryKind = {
  kind: 'deer_day', perDay: [8, 7, 9, 11], starts: [...FOREST, 'old_field'], hours: 'twilight', reach: 330,
  tell(k) {
    const food = k.site(k.at, 45, 150, k.snowy ? ['hemlock_ravine', 'alder_bank', 'hardwood', 'old_field'] : [...OPEN, 'oak_ridge', 'alder_bank'])
      ?? k.site(k.at, 45, 150, ['hardwood', 'rich_cove']);
    if (!food) return null;
    const trails: Trail[] = [];
    const signs: Sign[] = [];
    const water = streamside(k.world, food, 170);
    const company = 1 + Math.floor(k.r.next() * 2.4);
    for (let i = 0; i < company; i++) {
      const bed = i ? beside(k, k.at, 2 + i * 1.6) : k.at;
      const there = i ? beside(k, food, 3) : food;
      const seed = k.r.next() * 80;
      const points = findWay(k.world, bed, there, { seed, wander: 0.75 });
      if (water && (i === 0 || k.r.next() < 0.6)) points.push(...findWay(k.world, points[points.length - 1], { x: water.x + i, z: water.z + i * 0.7 }, { seed: seed + 3, wander: 0.6 }).slice(1));
      if (!long(points, 20)) continue;
      const t = trail(k, `d${i}`, 'white_tailed_deer', points, 'its bed', water ? 'water' : 'food', { size: i ? 0.82 + k.r.next() * 0.1 : 1.02, resting: i ? null : maybe(k, 0.35, 'feeding') });
      // Now and then something startles one.
      if (k.r.next() < 0.22) {
        const at = t.route.length * (0.3 + k.r.next() * 0.4);
        t.stretches = [{ gait: 'walk', from: 0, to: at }, { gait: 'gallop', from: at, to: at + 24 }, { gait: 'walk', from: at + 25, to: t.route.length }];
      }
      trails.push(t);
      signs.push(sign(k, 'mark', 'white_tailed_deer', 'bed', bed, { stamp: 'bed', scale: i ? 0.8 : 0.95 }), sign(k, 'pellets', 'white_tailed_deer', 'scat', beside(k, i ? there : bed, 1.6)));
    }
    signs.push(sign(k, 'browse_torn', 'white_tailed_deer', 'browse', beside(k, food, 1.2)), sign(k, 'browse_torn', 'white_tailed_deer', 'browse', beside(k, food, 3.4)));
    return trails.length ? { tale: water ? 'Deer rose from their beds, fed, and went down to drink.' : 'Deer rose from their beds and went to feed.', trails, signs } : null;
  },
};

/** Winter in a yard: the same few paths, trodden over and over under the hemlocks. */
const deerYard: StoryKind = {
  kind: 'deer_yard', perDay: [0, 0, 0, 3], starts: ['hemlock_ravine'], hours: 'any', reach: 75, snow: true, fixed: true,
  tell(k) {
    const hubs = Array.from({ length: 6 }, (_, i) => {
      const a = (i / 5) * 6.28 + 0.7;
      const d = i ? 14 + 14 * rnd(i * 7 + Math.round(k.at.x)) : 0;
      return { x: k.at.x + Math.cos(a) * d, z: k.at.z + Math.sin(a) * d };
    }).filter((p) => !wetAt(k.world, p.x, p.z) && k.world.habitatAt(p.x, p.z) === 'hemlock_ravine');
    if (hubs.length < 3) return null;
    const trails: Trail[] = [];
    const signs: Sign[] = [];
    for (let i = 0; i < 18; i++) {
      const a = hubs[i % hubs.length];
      const b = hubs[(i * 2 + 1 + Math.floor(i / 6)) % hubs.length];
      if (a === b) continue;
      // A shared seed keeps every deer to nearly the same path.
      const points = findWay(k.world, a, b, { seed: 11 + (i % 3) * 0.02, wander: 0.5 });
      if (long(points)) trails.push(trail(k, `y${i}`, 'white_tailed_deer', points, 'the yard', 'the yard', { madeAt: k.madeAt - k.r.next() * 0.5, size: 0.8 + k.r.next() * 0.25 }));
    }
    // Many hooves make a trench of the main paths.
    for (const t of trails.slice(0, 6)) t.strips = [{ stamp: 'trough', from: 0, to: t.route.length, width: 1.35 }];
    for (const h of hubs) {
      signs.push(sign(k, 'mark', 'white_tailed_deer', 'bed', beside(k, h, 2.4), { stamp: 'bed', scale: 0.75 + k.r.next() * 0.25 }));
      signs.push(sign(k, 'pellets', 'white_tailed_deer', 'scat', beside(k, h, 1.5)), sign(k, 'browse_torn', 'white_tailed_deer', 'browse', beside(k, h, 3)));
    }
    if (trails.length) trails[0].resting = maybe(k, 0.5, 'bedded');
    return trails.length ? { tale: 'A deer yard. The hemlocks hold the snow off, and the deer share the work of keeping paths open.', trails, signs } : null;
  },
};

const foxAndHare: StoryKind = {
  kind: 'fox_and_hare', perDay: [0, 0, 0, 5], starts: HARE, hours: 'night', reach: 200, snow: true,
  tell(k) {
    const meet = k.site(k.at, 35, 80, [...HARE, 'hardwood', ...OPEN]);
    const lair = meet && k.site(meet, 45, 120, [...OPEN, 'hardwood', 'alpine', 'spruce_fir']);
    if (!meet || !lair) return null;
    const seed = k.r.next() * 70;
    const hops = findWay(k.world, k.at, meet, { seed, wander: 1.1, step: 1.6 });
    if (!long(hops, 28)) return null;
    const hare = trail(k, 'hare', 'snowshoe_hare', hops, 'its form', 'the place the fox caught up');
    const L = hare.route.length;
    const chase = Math.min(16, L * 0.35);
    hare.stretches = [{ gait: 'hop', from: 0, to: L - chase }, { gait: 'gallop', from: L - chase, to: L }];
    // The fox cuts the hare's line part way along, turns, and follows it by nose.
    const cut = Math.floor(hops.length * (0.25 + k.r.next() * 0.2));
    const along = hops.slice(cut).map((p, i) => nudged(k, p, 0.35 * Math.sin(i * 0.5), 0.35 * Math.cos(i * 0.7)));
    const fox = trail(k, 'fox', 'red_fox', [...findWay(k.world, lair, hops[cut], { seed: seed + 9, wander: 0.3 }), ...along.slice(1)], 'the open', 'the hare', { madeAt: k.madeAt + 0.002 });
    const F = fox.route.length;
    fox.stretches = [{ gait: 'trot', from: 0, to: F - chase * 0.85 }, { gait: 'gallop', from: F - chase * 0.85, to: F }];
    const spot = end(hare);
    const trails = [hare, fox];
    const signs: Sign[] = [];
    const leaving = findWay(k.world, spot, k.site(spot, 40, 110, [...OPEN, 'hardwood', 'spruce_fir', 'alder_bank']) ?? k.at, { seed: seed + 21, wander: 0.3 });
    const caught = k.r.next() < 0.5;
    if (caught) {
      signs.push(sign(k, 'mark', 'red_fox', 'scuffle', spot, { stamp: 'scuffle' }));
      if (long(leaving)) {
        const t = trail(k, 'fox2', 'red_fox', leaving, 'the hare', 'shelter', { madeAt: k.madeAt + 0.01, resting: maybe(k, 0.4, 'bedded') });
        // The hare's legs trail in the snow beside it.
        t.strips = [{ stamp: 'drag', from: 0.8, to: Math.min(t.route.length, 14), width: 0.8 }];
        trails.push(t);
      }
    } else {
      const flee = findWay(k.world, spot, k.site(spot, 25, 70, [...HARE, 'hardwood']) ?? k.at, { seed: seed + 33, wander: 0.9, step: 1.6 });
      if (long(flee)) {
        const t = trail(k, 'hare2', 'snowshoe_hare', flee, 'the fox', 'thick cover', { madeAt: k.madeAt + 0.004, resting: maybe(k, 0.5, 'bedded') });
        t.stretches = [{ gait: 'gallop', from: 0, to: Math.min(22, t.route.length) }, { gait: 'hop', from: 23, to: t.route.length }];
        trails.push(t);
      }
      if (long(leaving)) trails.push(trail(k, 'fox2', 'red_fox', leaving, 'the hare that got away', 'elsewhere', { madeAt: k.madeAt + 0.01 }));
    }
    return { tale: caught ? 'A fox crossed a hare’s trail, followed it, and caught it here.' : 'A fox crossed a hare’s trail and followed it. The hare doubled away and lived.', trails, signs };
  },
};

const foxRound: StoryKind = {
  kind: 'fox_round', perDay: [3, 3, 3, 5], starts: [...OPEN, 'hardwood', 'alpine'], hours: 'twilight', reach: 260,
  tell(k) {
    const mid = k.site(k.at, 50, 120, [...OPEN, 'hardwood', 'alder_bank']);
    const to = mid && k.site(mid, 50, 120, [...OPEN, 'hardwood', 'alder_bank', 'alpine']);
    if (!mid || !to) return null;
    const seed = k.r.next() * 60;
    const points = [...findWay(k.world, k.at, mid, { seed, wander: 0.25 }), ...findWay(k.world, mid, to, { seed: seed + 5, wander: 0.25 }).slice(1)];
    if (!long(points, 30)) return null;
    const t = trail(k, 'a', 'red_fox', points, 'one side of its range', 'the other', { resting: maybe(k, 0.3, 'bedded') });
    return { tale: 'A fox trotted its round, and left its mark where others would find it.', trails: [t], signs: [sign(k, 'scat', 'red_fox', 'scat', t.route.sample(t.route.length * 0.55))] };
  },
};

const owlAndVole: StoryKind = {
  kind: 'owl_and_vole', perDay: [0, 0, 0, 8], starts: [...OPEN, 'beaver_pond'], hours: 'night', reach: 30, snow: true,
  tell(k) {
    const points = findWay(k.world, k.at, beside(k, k.at, 6 + k.r.next() * 9), { seed: k.r.next() * 50, wander: 1.4, step: 0.6 });
    if (!long(points, 4)) return null;
    const t = trail(k, 'a', 'meadow_vole', points, 'its tunnel', 'the owl');
    const L = t.route.length;
    t.strips = [{ stamp: 'tunnel', from: 0, to: L * 0.55, width: 1 }];
    t.stretches = [{ gait: 'scurry', from: L * 0.55, to: L - 0.2 }];
    const heading = t.route.sample(L).heading + (k.r.next() - 0.5) * 2;
    return { tale: 'A vole left its tunnel to cross the open. An owl was listening.', trails: [t], signs: [sign(k, 'mark', 'barred_owl', 'wing marks', end(t), { stamp: 'wings', heading, scale: 0.95 })] };
  },
};

const voleRuns: StoryKind = {
  kind: 'vole_runs', perDay: [0, 0, 0, 8], starts: [...OPEN, 'beaver_pond', 'alder_bank'], hours: 'any', reach: 30, snow: true,
  tell(k) {
    const trails: Trail[] = [];
    for (let i = 0; i < 3; i++) {
      const points = findWay(k.world, beside(k, k.at, 2), beside(k, k.at, 7 + k.r.next() * 6), { seed: k.r.next() * 50, wander: 1.8, step: 0.6 });
      if (!long(points, 3)) continue;
      const t = trail(k, `v${i}`, 'meadow_vole', points, 'a grass nest', 'food');
      const open = t.route.length * (0.45 + k.r.next() * 0.3);
      t.strips = [{ stamp: 'tunnel', from: 0, to: open, width: 1 }];
      t.stretches = i === 1 ? [{ gait: 'scurry', from: open, to: t.route.length }] : [];
      trails.push(t);
    }
    if (!trails.length) return null;
    return { tale: 'Voles are at home under here. The roofs of their runs show from above.', trails, signs: [sign(k, 'mark', 'meadow_vole', 'tunnel', trails[0].route.sample(trails[0].route.length * 0.25))] };
  },
};

const fisherRound: StoryKind = {
  kind: 'fisher_round', perDay: [0, 0, 0, 5], starts: ['hemlock_ravine', 'hardwood', 'spruce_fir', 'oak_ridge'], hours: 'any', reach: 260, snow: true,
  tell(k) {
    const round = treeRound(k, 'fisher', 6, 22, 48, 0.55);
    if (!round) return null;
    const t = round.trail;
    t.stretches = mixed(t.route.length, k.r, 'two_by_two', 'three_by');
    t.resting = maybe(k, 0.35, 'up a tree');
    return { tale: 'A fisher worked from tree to tree, looking for a squirrel, a hare or a porcupine.', trails: [t], signs: [sign(k, 'scat', 'fisher', 'scat', beside(k, round.trees[2] ?? round.trees[0], 0.7))] };
  },
};

const martenRound: StoryKind = {
  kind: 'marten_round', perDay: [0, 0, 0, 4], starts: ['spruce_fir', 'krummholz'], hours: 'night', reach: 200, snow: true,
  tell(k) {
    const round = treeRound(k, 'american_marten', 6, 14, 34, 0.7);
    if (!round) return null;
    round.trail.stretches = mixed(round.trail.route.length, k.r, 'two_by_two', 'three_by');
    return { tale: 'A marten went from tree to tree across the top of the snow.', trails: [round.trail], signs: [] };
  },
};

const squirrelErrands: StoryKind = {
  kind: 'squirrel_errands', perDay: [0, 0, 0, 16], starts: ['spruce_fir', 'hemlock_ravine', 'hardwood', 'oak_ridge'], hours: 'day', reach: 70, snow: true,
  tell(k) {
    const round = treeRound(k, 'red_squirrel', 5, 4, 14, 0.12);
    return round && { tale: 'A squirrel crossed from trunk to trunk, never long on the ground.', trails: [{ ...round.trail, resting: maybe(k, 0.3, 'up a tree') }], signs: [] };
  },
};

const hareRunway: StoryKind = {
  kind: 'hare_runway', perDay: [1, 0, 1, 10], starts: HARE, hours: 'night', reach: 130,
  tell(k) {
    const trails: Trail[] = [];
    const signs: Sign[] = [];
    let from = k.at;
    for (let i = 0; i < 4; i++) {
      const to = k.site(from, 10, 34, [...HARE, 'hardwood']) ?? beside(k, from, 16);
      const points = findWay(k.world, from, to, { seed: 3 + (i % 2), wander: 1.2, step: 1.5 });
      if (!long(points)) continue;
      const t = trail(k, `h${i}`, 'snowshoe_hare', points, 'cover', 'twigs to eat');
      trails.push(t);
      from = end(t);
      signs.push(sign(k, 'browse_cut', 'snowshoe_hare', 'browse', beside(k, from, 0.7)), sign(k, 'hare_pellets', 'snowshoe_hare', 'scat', beside(k, from, 0.6)));
    }
    if (!trails.length) return null;
    // A second trip over the same ground starts a runway.
    if (k.r.next() < 0.6) trails.push({ ...trails[0], id: `${trails[0].id}+`, route: new Route(trails[0].route.points.map((p) => nudged(k, p, 0.16, -0.12))), madeAt: k.madeAt + 0.05 });
    trails[trails.length - 1].resting = maybe(k, 0.4, 'bedded');
    return { tale: 'A hare fed from thicket to thicket along paths it knows.', trails, signs };
  },
};

const grouseMorning: StoryKind = {
  kind: 'grouse_morning', perDay: [0, 0, 0, 7], starts: ['hardwood', 'old_field', 'alder_bank', 'oak_ridge'], hours: 'day', reach: 60, snow: true,
  tell(k) {
    const points = findWay(k.world, k.at, beside(k, k.at, 12 + k.r.next() * 20), { seed: k.r.next() * 50, wander: 1.6, step: 0.9 });
    if (!long(points, 6)) return null;
    const t = trail(k, 'a', 'ruffed_grouse', points, 'its bed under the snow', 'buds to eat', { resting: maybe(k, 0.35, 'feeding') });
    const p = t.route.sample(0);
    const hole = { x: p.x - Math.sin(p.heading) * 0.25, z: p.z + Math.cos(p.heading) * 0.25 };
    return { tale: 'A grouse slept in the drift, burst out, and walked off to find buds.', trails: [t], signs: [sign(k, 'mark', 'ruffed_grouse', 'snow roost', hole, { stamp: 'roost', heading: p.heading })] };
  },
};

const turkeyFlock: StoryKind = {
  kind: 'turkey_flock', perDay: [3, 2, 4, 3], starts: ['oak_ridge', 'hardwood', 'old_field'], hours: 'day', reach: 120,
  tell(k) {
    const to = k.site(k.at, 25, 70, ['oak_ridge', 'hardwood', ...OPEN]);
    if (!to) return null;
    const seed = k.r.next() * 60;
    const flock = 3 + Math.floor(k.r.next() * 4);
    const trails: Trail[] = [];
    const signs: Sign[] = [];
    for (let i = 0; i < flock; i++) {
      const off = (i - flock / 2) * (1.1 + k.r.next() * 0.7);
      const points = findWay(k.world, { x: k.at.x + off, z: k.at.z - off * 0.6 }, { x: to.x + off * 1.3, z: to.z - off }, { seed: seed + i * 0.7, wander: 0.9 });
      if (!long(points)) continue;
      const t = trail(k, `t${i}`, 'wild_turkey', points, 'the roost', 'acorns');
      trails.push(t);
      for (let j = 0; j < 2; j++) {
        const p = t.route.sample(t.route.length * (0.55 + k.r.next() * 0.42));
        signs.push(sign(k, 'mark', 'wild_turkey', 'scratchings', p, { stamp: 'scratch', scale: 0.8 + k.r.next() * 0.5, heading: p.heading + k.r.next() - 0.5 }));
      }
    }
    if (!trails.length) return null;
    trails[0].resting = maybe(k, 0.4, 'feeding');
    return { tale: 'A flock of turkeys walked through, raking the leaves for nuts.', trails, signs };
  },
};

const porcupineSupper: StoryKind = {
  kind: 'porcupine_supper', perDay: [2, 1, 2, 5], starts: ['hemlock_ravine', 'hardwood', 'oak_ridge'], hours: 'night', reach: 80,
  tell(k) {
    const food = k.tree(k.at, 10, 48, (id) => id === 'eastern_hemlock') ?? k.tree(k.at, 10, 40);
    if (!food) return null;
    const points = findWay(k.world, k.at, { x: food.x + food.r + 0.3, z: food.z }, { seed: k.r.next() * 50, wander: 0.5, step: 1.4 });
    if (!long(points)) return null;
    const t = trail(k, 'a', 'porcupine', points, 'its den', 'its feeding tree', { resting: maybe(k, 0.6, 'up a tree') });
    if (k.snowy) t.strips = [{ stamp: 'trough', from: 0, to: t.route.length, width: 1 }];
    const nips = Array.from({ length: 5 }, () => sign(k, 'nip_twigs', 'porcupine', 'nip twigs', beside(k, food, 0.8 + k.r.next() * 2.4)));
    return { tale: 'A porcupine waddled from its den to its feeding tree, and dropped a litter of twigs.', trails: [t], signs: [sign(k, 'porcupine_scat', 'porcupine', 'scat', k.at), ...nips] };
  },
};

const minkPatrol: StoryKind = {
  kind: 'mink_patrol', perDay: [5, 5, 5, 5], starts: [], hours: 'night', reach: 130, bank: true,
  tell(k) {
    const points = followBank(k.world, k.at, 50 + k.r.next() * 60, k.r.next() < 0.5, 2.6 + k.r.next() * 0.6, k.r.next() * 9);
    if (!long(points, 12)) return null;
    const t = trail(k, 'a', 'american_mink', points, 'one hole in the bank', 'the next');
    t.stretches = mixed(t.route.length, k.r, 'two_by_two', 'three_by');
    return { tale: 'A mink ran the bank, looking into every hole.', trails: [t], signs: [] };
  },
};

const otterJourney: StoryKind = {
  kind: 'otter_journey', perDay: [3, 2, 3, 4], starts: [], hours: 'any', reach: 150, bank: true,
  tell(k) {
    const points = followBank(k.world, k.at, 60 + k.r.next() * 60, k.r.next() < 0.7, 3.2, k.r.next() * 9);
    if (!long(points, 16)) return null;
    const t = trail(k, 'a', 'river_otter', points, 'the stream', 'the next pool', { resting: maybe(k, 0.35, 'in the water') });
    const signs = [sign(k, 'otter_scat', 'river_otter', 'latrine', t.route.sample(t.route.length * 0.5))];
    if (k.snowy) {
      t.stretches = [];
      for (let at = 0; at < t.route.length; ) {
        const run = at + 3 + k.r.next() * 5;
        const slid = run + 2 + k.r.next() * 5;
        t.stretches.push({ gait: 'three_by', from: at, to: Math.min(t.route.length, run) });
        if (slid < t.route.length) t.strips.push({ stamp: 'slide', from: run + 0.3, to: slid, width: 1 });
        at = slid + 0.2;
      }
      if (t.strips.length) signs.push(sign(k, 'mark', 'river_otter', 'slide', t.route.sample((t.strips[0].from + t.strips[0].to) / 2)));
    } else t.stretches = mixed(t.route.length, k.r, 'three_by', 'two_by_two');
    return { tale: k.snowy ? 'An otter travelled the stream, running a little and sliding a lot.' : 'An otter came along the bank and left word for the next one.', trails: [t], signs };
  },
};

/** A plain walk along the water's edge. */
const shoreWalk = (kind: string, maker: string, perDay: StoryKind['perDay'], hours: StoryKind['hours'], length: number, off: number, from: string, to: string, tale: string): StoryKind => ({
  kind, perDay, starts: [], hours, reach: length * 1.6 + 20, bank: true,
  tell(k) {
    const points = followBank(k.world, k.at, length * (0.6 + k.r.next()), k.r.next() < 0.5, off, k.r.next() * 9);
    return long(points, 6) ? { tale, trails: [trail(k, 'a', maker, points, from, to)], signs: [] } : null;
  },
});

const beaverHaul: StoryKind = {
  kind: 'beaver_haul', perDay: [6, 5, 8, 2], starts: ['beaver_pond'], hours: 'night', reach: 60,
  tell(k) {
    const points = findWay(k.world, beside(k, k.at, 9 + k.r.next() * 8), k.at, { seed: k.r.next() * 40, wander: 0.4, step: 1.1 });
    if (!long(points, 5)) return null;
    const t = trail(k, 'a', 'american_beaver', points, 'a felled tree', 'the pond');
    t.strips = [{ stamp: 'drag', from: 0, to: t.route.length, width: 1.9 }];
    return { tale: 'A beaver dragged its supper down toward the water.', trails: [t], signs: [sign(k, 'chewed_sticks', 'american_beaver', 'chew', end(t))] };
  },
};

const mooseWalk: StoryKind = {
  kind: 'moose_walk', perDay: [3, 3, 3, 3], starts: ['bog', 'beaver_pond', 'spruce_fir', 'alder_bank'], hours: 'any', reach: 240,
  tell(k) {
    const to = k.site(k.at, 60, 170, ['bog', 'beaver_pond', 'spruce_fir', 'alder_bank', 'hardwood']);
    if (!to) return null;
    const t = trail(k, 'a', 'moose', findWay(k.world, k.at, to, { seed: k.r.next() * 60, wander: 0.35, wades: true, step: 2.6 }), 'a wet place', 'the next', { resting: maybe(k, 0.3, 'feeding') });
    if (t.route.length < 30) return null;
    return { tale: 'A moose walked straight across country that would have slowed a deer.', trails: [t], signs: [sign(k, 'moose_pellets', 'moose', 'scat', beside(k, t.route.sample(t.route.length * 0.4), 0.8))] };
  },
};

const bearWalk: StoryKind = {
  kind: 'bear_walk', perDay: [4, 4, 5, 0], starts: ['hardwood', 'rich_cove', 'oak_ridge', 'beaver_pond', 'spruce_fir'], hours: 'twilight', reach: 260,
  tell(k) {
    const water = streamside(k.world, k.at, 200, 2.9);
    const to = water ?? k.site(k.at, 50, 150, ['rich_cove', 'oak_ridge', 'beaver_pond']);
    if (!to) return null;
    const points = findWay(k.world, k.at, to, { seed: k.r.next() * 60, wander: 0.6 });
    if (water) points.push(...followBank(k.world, end(trail(k, 'x', 'black_bear', points, '', '')), 22, k.r.next() < 0.5, 2.9, 4).slice(1));
    if (!long(points, 25)) return null;
    const t = trail(k, 'a', 'black_bear', points, 'the slopes', water ? 'the stream' : 'food');
    return { tale: 'A bear ambled down from the slopes.', trails: [t], signs: [sign(k, 'bear_scat', 'black_bear', 'scat', t.route.sample(t.route.length * 0.35))] };
  },
};

const bobcatRound: StoryKind = {
  kind: 'bobcat_round', perDay: [2, 2, 2, 4], starts: ['oak_ridge', 'hardwood', 'hemlock_ravine', 'old_field'], hours: 'twilight', reach: 240,
  tell(k) {
    const to = k.site(k.at, 60, 160, ['oak_ridge', 'hardwood', 'hemlock_ravine', 'old_field', 'alder_bank']);
    if (!to) return null;
    const points = findWay(k.world, k.at, to, { seed: k.r.next() * 60, wander: 1.5, step: 1.8 });
    if (!long(points, 30)) return null;
    const t = trail(k, 'a', 'bobcat', points, 'the ledges', 'a place to wait', { resting: maybe(k, 0.25, 'bedded') });
    return { tale: 'A bobcat went by, in no hurry, looking into everything.', trails: [t], signs: [sign(k, 'scat', 'bobcat', 'scat', t.route.sample(t.route.length * 0.6))] };
  },
};

const midden: StoryKind = {
  kind: 'midden', perDay: [16, 16, 16, 16], starts: ['spruce_fir', 'hemlock_ravine'], hours: 'any', reach: 16, fixed: true,
  tell(k) {
    const t = k.tree(k.at, 0, 14, (id) => /spruce|hemlock|fir|pine/.test(id));
    return t && { tale: 'A squirrel’s table.', trails: [], signs: [sign(k, 'cones', 'red_squirrel', 'midden', { x: t.x + t.r + 0.35, z: t.z + 0.2 }, { stamp: 'mud' })] };
  },
};

const owlRoost: StoryKind = {
  kind: 'owl_roost', perDay: [6, 6, 6, 6], starts: ['hemlock_ravine', 'hardwood', 'spruce_fir'], hours: 'any', reach: 16, fixed: true,
  tell(k) {
    const t = k.tree(k.at, 0, 14);
    return t && { tale: 'An owl’s roost.', trails: [], signs: Array.from({ length: 3 }, () => sign(k, 'owl_pellet', 'barred_owl', 'pellet', beside(k, t, t.r + 0.4 + k.r.next() * 0.6))) };
  },
};

const buckScrape: StoryKind = {
  kind: 'scrape', perDay: [0, 0, 10, 0], starts: ['hardwood', 'oak_ridge', 'old_field'], hours: 'night', reach: 12, fixed: true,
  tell: (k) => ({ tale: 'A buck’s scrape.', trails: [], signs: [sign(k, 'mark', 'white_tailed_deer', 'scrape', k.at, { stamp: 'scrape', scale: 0.7 + k.r.next() * 0.3 })] }),
};

export const STORIES: readonly StoryKind[] = [
  deerDay, deerYard, foxAndHare, foxRound, owlAndVole, voleRuns, fisherRound, martenRound, squirrelErrands, hareRunway, grouseMorning, turkeyFlock, porcupineSupper,
  minkPatrol, otterJourney,
  shoreWalk('raccoon_supper', 'raccoon', [8, 9, 8, 0], 'night', 50, 2.5, 'the woods', 'the shallows', 'A raccoon felt its way along the shallows for crayfish.'),
  shoreWalk('heron_stalk', 'great_blue_heron', [4, 5, 4, 0], 'day', 20, 2.1, 'where it landed', 'where it rose', 'A heron walked the edge of the water, slowly, and stood.'),
  beaverHaul, mooseWalk, bearWalk, bobcatRound, midden, owlRoost, buckScrape,
];
