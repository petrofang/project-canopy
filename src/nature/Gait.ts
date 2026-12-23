/**
 * How each animal puts its feet down: where every print of a stride falls, from the shape of the gait and the
 * size of the animal. Pure numbers, in metres; checked against data/tracks.json by the tests.
 */
import { rnd } from './noise';

export type StampId =
  | 'deer' | 'deer_run' | 'moose' | 'bear_front' | 'bear_hind' | 'red_fox' | 'fox_hind' | 'bobcat' | 'fisher' | 'marten' | 'mink'
  | 'river_otter' | 'beaver_front' | 'beaver_hind' | 'hare_front' | 'hare_hind' | 'raccoon_front' | 'raccoon_hind' | 'porcupine_front'
  | 'porcupine_hind' | 'squirrel_front' | 'squirrel_hind' | 'ruffed_grouse' | 'wild_turkey' | 'great_blue_heron' | 'raven' | 'vole' | 'boot'
  | 'roost' | 'mud' | 'scratch' | 'tunnel' | 'drag' | 'slide' | 'trough' | 'bed' | 'scuffle' | 'wings' | 'scrape' | 'sapsucker' | 'pileated' | 'rub';

export type GaitId = 'walk' | 'trot' | 'two_by_two' | 'three_by' | 'hop' | 'bound' | 'paired' | 'waddle' | 'scurry' | 'strut' | 'stalk' | 'gallop';

/** One foot of a repeating group: `along` and `across` in metres, `across` positive to the animal's right. */
export interface Footfall {
  stamp: StampId;
  along: number;
  across: number;
  /** Turned out (positive) or in, in radians. */
  splay: number;
  right: boolean;
  /** The hind foot came down in this print too, and blurred it. */
  registered?: boolean;
}

export interface Gait {
  id: GaitId;
  /** Metres from one group to the next. */
  stride: number;
  feet: Footfall[];
  /** How far strides wander from the average, 0 - 1. */
  vary: number;
  /** Something dragged between the feet. */
  drag?: 'drag' | 'trough';
}

const D = Math.PI / 180;

/** Two single prints, right then left, hind in front. `step` is print to print, `straddle` outside to outside less a foot's width. */
function register(id: GaitId, stamp: StampId, step: number, across: number, splay: number, vary: number): Gait {
  return {
    id, stride: step * 2, vary,
    feet: [
      { stamp, along: 0, across, splay: splay * D, right: true, registered: true },
      { stamp, along: step, across: -across, splay: splay * D, right: false, registered: true },
    ],
  };
}

/** The weasels' lope, seen as slanting pairs: each hind foot lands in the print of the front. */
function pairs(stamp: StampId, stride: number, across: number, lead: number): Gait {
  return {
    id: 'two_by_two', stride, vary: 0.16,
    feet: [
      { stamp, along: 0, across: -across, splay: 0, right: false, registered: true },
      { stamp, along: lead, across, splay: 0, right: true, registered: true },
    ],
  };
}

/** The same lope on firmer ground, with one hind foot missing its mark: three prints, now and then four. */
function threes(stamp: StampId, stride: number, across: number, size: number): Gait {
  return {
    id: 'three_by', stride, vary: 0.14,
    feet: [
      { stamp, along: 0, across: -across, splay: -4 * D, right: false },
      { stamp, along: size * 1.5, across: across * 0.4, splay: 0, right: true, registered: true },
      { stamp, along: size * 3.1, across: across * 1.15, splay: 5 * D, right: true },
    ],
  };
}

/** Front feet land first; the hind feet swing outside and past them. */
function leap(id: GaitId, front: StampId, hind: StampId, stride: number, g: { frontApart: number; frontGap: number; hindApart: number; hindAhead: number; hindGap?: number; splay?: number }, vary = 0.2): Gait {
  const splay = (g.splay ?? 4) * D;
  return {
    id, stride, vary,
    feet: [
      { stamp: front, along: 0, across: -g.frontApart / 2, splay, right: false },
      { stamp: front, along: g.frontGap, across: g.frontApart / 2, splay, right: true },
      { stamp: hind, along: g.frontGap + g.hindAhead, across: -g.hindApart / 2, splay, right: false },
      { stamp: hind, along: g.frontGap + g.hindAhead + (g.hindGap ?? 0), across: g.hindApart / 2, splay, right: true },
    ],
  };
}

function single(id: GaitId, stamp: StampId, step: number, across: number, splay: number): Gait {
  return {
    id, stride: step * 2, vary: 0.1,
    feet: [{ stamp, along: 0, across, splay: splay * D, right: true }, { stamp, along: step, across: -across, splay: splay * D, right: false }],
  };
}

/** Every gait an animal is shown using, the usual one first. */
export const GAITS: Record<string, Gait[]> = {
  white_tailed_deer: [
    register('walk', 'deer', 0.46, 0.055, 7, 0.1),
    leap('gallop', 'deer_run', 'deer_run', 3.4, { frontApart: 0.16, frontGap: 0.3, hindApart: 0.26, hindAhead: 0.45, hindGap: 0.12 }, 0.12),
  ],
  moose: [register('walk', 'moose', 0.82, 0.12, 6, 0.08)],
  black_bear: [
    {
      id: 'walk', stride: 0.98, vary: 0.1,
      feet: [
        { stamp: 'bear_front', along: 0, across: 0.11, splay: -8 * D, right: true },
        { stamp: 'bear_hind', along: 0.17, across: 0.1, splay: 6 * D, right: true },
        { stamp: 'bear_front', along: 0.49, across: -0.11, splay: -8 * D, right: false },
        { stamp: 'bear_hind', along: 0.66, across: -0.1, splay: 6 * D, right: false },
      ],
    },
  ],
  red_fox: [
    register('trot', 'red_fox', 0.37, 0.014, 0, 0.05),
    leap('gallop', 'red_fox', 'fox_hind', 1.9, { frontApart: 0.06, frontGap: 0.32, hindApart: 0.1, hindAhead: 0.34, hindGap: 0.26 }, 0.14),
  ],
  bobcat: [register('walk', 'bobcat', 0.3, 0.032, 3, 0.12)],
  fisher: [pairs('fisher', 0.76, 0.055, 0.07), threes('fisher', 0.82, 0.06, 0.09)],
  american_marten: [pairs('marten', 0.6, 0.04, 0.05), threes('marten', 0.62, 0.042, 0.06)],
  american_mink: [pairs('mink', 0.42, 0.024, 0.03), threes('mink', 0.45, 0.024, 0.036)],
  river_otter: [threes('river_otter', 0.6, 0.048, 0.085), pairs('river_otter', 0.55, 0.05, 0.05)],
  american_beaver: [
    {
      id: 'waddle', stride: 0.42, vary: 0.14, drag: 'drag',
      feet: [
        { stamp: 'beaver_front', along: 0, across: 0.085, splay: -8 * D, right: true },
        { stamp: 'beaver_hind', along: 0.07, across: 0.1, splay: -14 * D, right: true },
        { stamp: 'beaver_front', along: 0.21, across: -0.085, splay: -8 * D, right: false },
        { stamp: 'beaver_hind', along: 0.28, across: -0.1, splay: -14 * D, right: false },
      ],
    },
  ],
  raccoon: [
    {
      id: 'paired', stride: 0.62, vary: 0.1,
      feet: [
        { stamp: 'raccoon_front', along: 0, across: -0.062, splay: 4 * D, right: false },
        { stamp: 'raccoon_hind', along: -0.015, across: 0.058, splay: 6 * D, right: true },
        { stamp: 'raccoon_front', along: 0.31, across: 0.062, splay: 4 * D, right: true },
        { stamp: 'raccoon_hind', along: 0.295, across: -0.058, splay: 6 * D, right: false },
      ],
    },
  ],
  snowshoe_hare: [
    leap('hop', 'hare_front', 'hare_hind', 0.72, { frontApart: 0.026, frontGap: 0.085, hindApart: 0.12, hindAhead: 0.15, splay: 3 }, 0.24),
    leap('gallop', 'hare_front', 'hare_hind', 1.9, { frontApart: 0.03, frontGap: 0.16, hindApart: 0.13, hindAhead: 0.3, hindGap: 0.03, splay: 5 }, 0.2),
  ],
  porcupine: [
    {
      id: 'waddle', stride: 0.36, vary: 0.1, drag: 'trough',
      feet: [
        { stamp: 'porcupine_front', along: 0, across: 0.075, splay: -16 * D, right: true },
        { stamp: 'porcupine_hind', along: -0.055, across: 0.07, splay: -12 * D, right: true },
        { stamp: 'porcupine_front', along: 0.18, across: -0.075, splay: -16 * D, right: false },
        { stamp: 'porcupine_hind', along: 0.125, across: -0.07, splay: -12 * D, right: false },
      ],
    },
  ],
  red_squirrel: [leap('bound', 'squirrel_front', 'squirrel_hind', 0.58, { frontApart: 0.036, frontGap: 0.004, hindApart: 0.078, hindAhead: 0.05, splay: 12 }, 0.24)],
  meadow_vole: [{ id: 'scurry', stride: 0.085, vary: 0.2, feet: [{ stamp: 'vole', along: 0, across: 0, splay: 0, right: true }] }],
  ruffed_grouse: [single('strut', 'ruffed_grouse', 0.115, 0.008, -5)],
  wild_turkey: [single('strut', 'wild_turkey', 0.28, 0.025, -3)],
  great_blue_heron: [single('stalk', 'great_blue_heron', 0.36, 0.03, -2)],
};

export const gaitOf = (id: string, gait?: GaitId): Gait => GAITS[id].find((g) => g.id === gait) ?? GAITS[id][0];

export interface Print {
  stamp: StampId;
  x: number;
  z: number;
  /** Compass-style heading in radians, 0 along -z, growing clockwise. */
  heading: number;
  right: boolean;
  registered: boolean;
  /** Metres along the route. */
  at: number;
  seed: number;
}

export interface RoutePoint {
  x: number;
  z: number;
}

/** A polyline measured by distance, so prints can be laid along it. */
export class Route {
  readonly points: readonly RoutePoint[];
  readonly length: number;
  private readonly at: Float64Array;

  constructor(points: readonly RoutePoint[]) {
    this.points = points;
    this.at = new Float64Array(points.length);
    for (let i = 1; i < points.length; i++) this.at[i] = this.at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    this.length = points.length ? this.at[points.length - 1] : 0;
  }

  private segment(d: number): number {
    let lo = 0;
    let hi = this.points.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.at[mid] <= d) lo = mid;
      else hi = mid - 1;
    }
    return Math.max(0, lo);
  }

  /** Position and heading at a distance; headings ease through corners as an animal's do. */
  sample(d: number): { x: number; z: number; heading: number } {
    const n = this.points.length;
    if (n < 2) return { x: this.points[0]?.x ?? 0, z: this.points[0]?.z ?? 0, heading: 0 };
    const i = this.segment(d);
    const a = this.points[i];
    const b = this.points[i + 1];
    const len = this.at[i + 1] - this.at[i] || 1;
    const t = Math.min(1, Math.max(0, (d - this.at[i]) / len));
    const dir = (k: number) => {
      const p = this.points[Math.max(0, Math.min(n - 2, k))];
      const q = this.points[Math.max(0, Math.min(n - 2, k)) + 1];
      return Math.atan2(q.x - p.x, -(q.z - p.z));
    };
    const here = dir(i);
    const other = t < 0.5 ? dir(i - 1) : dir(i + 1);
    const w = Math.abs(t - 0.5);
    const turn = Math.atan2(Math.sin(other - here), Math.cos(other - here));
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: here + turn * w };
  }
}

/** Lays a gait along part of a route. The same seed always gives the same prints. */
export function layPrints(gait: Gait, route: Route, from: number, to: number, seed: number, pace = 1): Print[] {
  const out: Print[] = [];
  let group = 0;
  for (let d = from; d < to; group++) {
    const h = rnd(seed + group * 1.37);
    gait.feet.forEach((f, i) => {
      const r1 = rnd(seed + group * 5.1 + i * 2.3) - 0.5;
      const r2 = rnd(seed + group * 3.7 + i * 7.9 + 1) - 0.5;
      const jitter = gait.vary * 0.1 * gait.stride;
      const at = d + f.along + r1 * Math.min(jitter, 0.05);
      if (at < from || at > to) return;
      const p = route.sample(at);
      const s = Math.sin(p.heading);
      const c = Math.cos(p.heading);
      const across = f.across * (1 + r2 * gait.vary);
      // Heading 0 is -z, so forward is (s, -c) and right is (c, s).
      out.push({ stamp: f.stamp, x: p.x + c * across, z: p.z + s * across, heading: p.heading + (f.right ? f.splay : -f.splay) + r2 * 0.1, right: f.right, registered: !!f.registered, at, seed: seed + group * 11 + i });
    });
    d += gait.stride * pace * (1 + (h - 0.5) * 2 * gait.vary);
  }
  return out;
}
