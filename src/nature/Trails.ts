/**
 * The old footpaths: a small network laid over the real ground by least-cost routing, the way feet and oxen
 * would have found it. It keeps to gentle grades, goes round wet ground and cliffs, and crosses the brook only
 * at a log bridge and a ford. Several places are left off it on purpose, to be found with map and compass.
 *
 * Pure geometry in world metres. src/world/trails draws it; src/ui/map prints it.
 */
import { bearingTo, turn } from './Bearing';
import type { PlacedEvidence } from './EvidencePlan';
import { WORLD_HALF, streamLevel, type Land, type PlaceId } from './Land';
import { clamp01, fbm, lerp, rnd, smoothstep } from './noise';
import { Relief, pathLength, smoothLine, type Pt } from './Topo';
import type { HabitatId } from './types';

export interface Trunk {
  x: number;
  z: number;
  /** Radius (m) at the ground. */
  radius: number;
  height: number;
}

export interface TrailNode extends Pt {
  id: string;
  kind: 'station' | 'junction' | 'place' | 'roadhead';
  name: string;
  place?: PlaceId;
}

export type BlazeColor = 'yellow' | 'blue' | 'white';

export interface Trail {
  id: string;
  kind: 'path' | 'road';
  from: string;
  to: string;
  /** Centre of the tread, a point about every two metres. */
  points: Pt[];
  length: number;
  /** Width (m) of bare tread. */
  width: number;
  /** How worn it is, 0 – 1. */
  wear: number;
  blaze: BlazeColor | null;
}

/** A way over water: walked from a to b at the given height. */
export interface Crossing {
  id: string;
  kind: 'bridge' | 'stones';
  name: string;
  a: Pt;
  b: Pt;
  /** Height (m) of the walking surface at each end, and of the water between. */
  ya: number;
  yb: number;
  water: number;
}

export interface BogBridge {
  a: Pt;
  b: Pt;
}

export type Arrow = 'left' | 'right' | 'ahead' | 'back';

export interface SignBoard {
  text: string;
  /** Walking distance (m), or null for a board that only names the spot. */
  metres: number | null;
  arrow: Arrow | null;
}

export interface TrailSign extends Pt {
  id: string;
  /** Where one stands to read it. */
  node: string;
  /** True bearing (degrees) its face looks toward. */
  faces: number;
  boards: SignBoard[];
}

export interface Cairn extends Pt {
  height: number;
  seed: number;
}

export interface Blaze {
  /** Foot of the trunk it is painted on. */
  x: number;
  z: number;
  /** True bearing (degrees) the paint faces, toward someone walking up to it. */
  faces: number;
  color: BlazeColor;
  /** 0 = nearly gone, 1 = fresh. */
  fresh: number;
  /** Two stacked marks warn of a turn. */
  double: boolean;
  seed: number;
}

/** Places the paths lead to. The rest must be reached across country. */
export const TRAIL_PLACES: readonly PlaceId[] = ['reach', 'falls', 'farm', 'sugarbush', 'erratic', 'ridge', 'beaver', 'summit'];

const CELL = 10;
/** Steepest a path is meant to climb, as rise over run. */
export const MAX_GRADE = 0.3;
/** Share of the remaining walk home that counts against joining the network at a point: walking on a path is easier than making one. */
const JOIN_PRICE = 0.55;
/** Half-width (m) of ground that counts as the brook's channel. */
const CHANNEL = 4.5;

/** Extra effort of walking, and building a path, through each kind of country. */
const GOING: Record<HabitatId, number> = {
  stream: 3, alder_bank: 1.5, meadow: 1, old_field: 0.95, hardwood: 1, rich_cove: 1.2, hemlock_ravine: 1.5, oak_ridge: 1,
  spruce_fir: 1.15, krummholz: 1.3, alpine: 1.05, bog: 9, beaver_pond: 3.5, vernal_pool: 6,
};

export interface TrailOptions {
  /** The field station's doorstep. */
  station: Pt;
  /** The brook's centre line, head to foot. */
  course: readonly Pt[];
  evidence?: readonly PlacedEvidence[];
  /** Standing trunks near a point, so the tread bends round them. */
  trunksNear?: (x: number, z: number, radius: number) => Trunk[];
  relief?: Relief;
}

/** The 16 directions of travel over the grid, in order round the compass. */
const STEPS: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [1, -2], [1, -1], [2, -1], [1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2],
];
/** Cost (m) of turning by 0 – 8 sixteenths of a circle: easy bends are free, switchbacks are not. */
const TURN_COST = [0, 1.5, 7, 18, 34, 48, 60, 70, 78];

const cross2 = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const intersects = (a: Pt, b: Pt, c: Pt, d: Pt) => cross2(a, b, c) * cross2(a, b, d) < 0 && cross2(c, d, a) * cross2(c, d, b) < 0;

/** Binary heap of state numbers ordered by cost. */
class Heap {
  private readonly ids: number[] = [];
  private readonly keys: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, key: number): void {
    const { ids, keys } = this;
    let i = ids.length;
    ids.push(id);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      ids[i] = ids[p];
      keys[i] = keys[p];
      i = p;
    }
    ids[i] = id;
    keys[i] = key;
  }

  pop(): [number, number] {
    const { ids, keys } = this;
    const top: [number, number] = [ids[0], keys[0]];
    const id = ids.pop()!;
    const key = keys.pop()!;
    const n = ids.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        ids[i] = ids[c];
        keys[i] = keys[c];
        i = c;
      }
      ids[i] = id;
      keys[i] = key;
    }
    return top;
  }
}

interface Leg {
  a: number;
  b: number;
  cells: number[];
  kind: 'path' | 'road';
  route: string;
}

/** Walking costs over a coarse grid, and the search for the cheapest way across it. */
class Router {
  readonly n = Math.floor((WORLD_HALF * 2) / CELL) + 1;
  readonly rough: Float32Array;
  readonly height: Float32Array;
  private readonly step: Float32Array;
  private readonly best: Float32Array;
  private readonly from: Int32Array;
  /** Cells joined across the brook, and the crossing between them. */
  readonly portals = new Map<number, { to: number; cost: number; crossing: Crossing }>();
  private readonly walls: Array<[Pt, Pt]>;
  private readonly course: readonly Pt[];
  private readonly nearBrook: Uint8Array;

  constructor(land: Land, relief: Relief, course: readonly Pt[], evidence: readonly PlacedEvidence[]) {
    const { n } = this;
    this.course = course;
    this.rough = new Float32Array(n * n);
    this.height = new Float32Array(n * n);
    this.nearBrook = new Uint8Array(n * n);
    this.step = new Float32Array(n * n * 16).fill(Infinity);
    this.best = new Float32Array(n * n * 16);
    this.from = new Int32Array(n * n * 16);
    this.walls = evidence.filter((e) => e.id.startsWith('stone_wall')).map((e) => {
      const dx = Math.cos(e.yaw) * 6;
      const dz = -Math.sin(e.yaw) * 6;
      return [{ x: e.x - dx, z: e.z - dz }, { x: e.x + dx, z: e.z + dz }];
    });
    const quiet = land.places.filter((p) => !TRAIL_PLACES.includes(p.id));
    const solid = evidence.filter((e) => !['logging_road', 'skid_scars', 'smooth_forest_floor'].includes(e.id) && !e.id.startsWith('stone_wall'));
    for (let k = 0; k < n * n; k++) {
      const { x, z } = this.at(k);
      this.height[k] = relief.at(x, z);
      const brook = brookDistance(course, x, z, CELL * 3);
      if (brook < CELL * 2.5) this.nearBrook[k] = 1;
      const g = relief.gradient(x, z);
      const slope = Math.hypot(g.x, g.z);
      if (brook < CHANNEL || slope > 1.25 || land.waters.some((w) => Math.hypot((x - w.x) / (w.rx + 5), (z - w.z) / (w.rz + 5)) < 1.12)) {
        this.rough[k] = Infinity;
        continue;
      }
      let c = GOING[land.habitatAt(x, z)] * (1 + (slope / 0.5) ** 2 * 0.7);
      for (const p of quiet) c *= 1 + 6 * (1 - smoothstep(p.radius * 0.9, p.radius * 1.5, Math.hypot(x - p.x, z - p.z)));
      for (const e of solid) if (Math.hypot(x - e.x, z - e.z) < e.clear + 2) c *= 4;
      // Boulders, blowdown and brush no map shows: enough to keep a path from running ruler-straight.
      c *= 0.7 + 0.64 * fbm(x * 0.024 + 5, z * 0.024 - 9);
      const edge = WORLD_HALF - Math.max(Math.abs(x), Math.abs(z));
      if (edge < 40) c *= 3;
      this.rough[k] = c;
    }
    this.priceSteps(relief);
  }

  at(k: number): Pt {
    return { x: -WORLD_HALF + (k % this.n) * CELL, z: -WORLD_HALF + Math.floor(k / this.n) * CELL };
  }

  cell(x: number, z: number): number {
    return Math.round((z + WORLD_HALF) / CELL) * this.n + Math.round((x + WORLD_HALF) / CELL);
  }

  /** The best open cell close to a point: near, and easy going. */
  nearest(x: number, z: number, radius: number, accept: (p: Pt) => boolean = () => true): number {
    let best = -1;
    let bestScore = Infinity;
    const r = Math.ceil(radius / CELL) + 1;
    const c = this.cell(x, z);
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const k = c + dj * this.n + di;
        if (!(this.rough[k] < Infinity)) continue;
        const p = this.at(k);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d > radius || !accept(p)) continue;
        const score = d + this.rough[k] * 6;
        if (score < bestScore) {
          bestScore = score;
          best = k;
        }
      }
    }
    return best;
  }

  addPortal(crossing: Crossing): void {
    const bank = (from: Pt, away: Pt) => {
      const l = Math.hypot(from.x - away.x, from.z - away.z);
      const ux = (from.x - away.x) / l;
      const uz = (from.z - away.z) / l;
      return this.nearest(from.x + ux * 4, from.z + uz * 4, 15, (p) => (p.x - from.x) * ux + (p.z - from.z) * uz > 0);
    };
    const a = bank(crossing.a, crossing.b);
    const b = bank(crossing.b, crossing.a);
    if (a < 0 || b < 0) return;
    const cost = 25;
    this.portals.set(a, { to: b, cost, crossing });
    this.portals.set(b, { to: a, cost, crossing });
  }

  /** Price of each step between cells; Infinity where the brook, a wall or a pitch bars the way. */
  private priceSteps(relief: Relief): void {
    const { n, step } = this;
    const walls = this.walls.map(([c, d]) => ({ c, d, x: (c.x + d.x) / 2, z: (c.z + d.z) / 2 }));
    for (let k = 0; k < n * n; k++) {
      const i = k % n;
      const j = (k - i) / n;
      if (this.rough[k] === Infinity) continue;
      const p = this.at(k);
      const near = walls.filter((w) => Math.abs(w.x - p.x) < 32 && Math.abs(w.z - p.z) < 32);
      const brook = this.nearBrook[k] ? this.course.filter((c) => Math.abs(c.z - p.z) < 45) : null;
      for (let d = 0; d < 16; d++) {
        const [di, dj] = STEPS[d];
        if (i + di < 1 || j + dj < 1 || i + di >= n - 1 || j + dj >= n - 1) continue;
        const to = (j + dj) * n + i + di;
        if (this.rough[to] === Infinity) continue;
        const length = Math.hypot(di, dj) * CELL;
        const q = this.at(to);
        // The steepest pitch along the way, not the average: a short ledge stops an ox as surely as a long hill.
        const parts = Math.round(length / 4.5);
        let grade = 0;
        let last = this.height[k];
        for (let m = 1; m <= parts; m++) {
          const h = m === parts ? this.height[to] : relief.at(p.x + ((q.x - p.x) * m) / parts, p.z + ((q.z - p.z) * m) / parts);
          grade = Math.max(grade, (Math.abs(h - last) * parts) / length);
          last = h;
        }
        if (grade > MAX_GRADE * 1.5) continue;
        if (near.some((w) => intersects(p, q, w.c, w.d))) continue;
        if (brook && (brook.some((c, m) => m > 0 && intersects(p, q, brook[m - 1], c)) || brookDistance(brook, (p.x + q.x) / 2, (p.z + q.z) / 2, CHANNEL + 1) < CHANNEL)) continue;
        const over = Math.max(0, grade - MAX_GRADE * 0.85) / 0.03;
        step[k * 16 + d] = length * ((this.rough[k] + this.rough[to]) / 2) * (1 + (grade / 0.22) ** 2 + 2 * over * over);
      }
    }
  }

  /** Cheapest path from a cell to any target. Each target has a price for joining there. */
  route(start: number, targets: ReadonlyMap<number, number>, toward: number): number[] | null {
    const { n, step, best, from } = this;
    // No way home can be shorter than this, which keeps the search from wandering off.
    const aim = this.at(toward);
    const ahead = (k: number) => {
      const p = this.at(k);
      return JOIN_PRICE * Math.hypot(p.x - aim.x, p.z - aim.z);
    };
    best.fill(Infinity);
    from.fill(-1);
    const heap = new Heap();
    for (let d = 0; d < 16; d++) {
      best[start * 16 + d] = 0;
      heap.push(start * 16 + d, ahead(start));
    }
    let goal = -1;
    let goalCost = Infinity;
    const relax = (to: number, cost: number, prev: number) => {
      if (cost >= best[to] || cost >= goalCost) return;
      best[to] = cost;
      from[to] = prev;
      heap.push(to, cost + ahead(Math.floor(to / 16)));
    };
    while (heap.size) {
      const [s, key] = heap.pop();
      if (key >= goalCost) break;
      const k = Math.floor(s / 16);
      const cost = best[s];
      if (key > cost + ahead(k) + 0.01) continue;
      const dir = s % 16;
      const join = targets.get(k);
      if (join !== undefined && cost + join < goalCost) {
        goalCost = cost + join;
        goal = s;
      }
      const portal = this.portals.get(k);
      if (portal) {
        const p = this.at(k);
        const q = this.at(portal.to);
        const out = Math.round(bearingTo(p.x, p.z, q.x, q.z) / 22.5) % 16;
        const bend = Math.min((out - dir + 16) % 16, (dir - out + 16) % 16);
        relax(portal.to * 16 + out, cost + portal.cost + TURN_COST[bend] * 0.3, s);
      }
      for (let d = 0; d < 16; d++) {
        const bend = Math.min((d - dir + 16) % 16, (dir - d + 16) % 16);
        const price = step[k * 16 + d];
        if (price < Infinity) relax((k + STEPS[d][1] * n + STEPS[d][0]) * 16 + d, cost + price + (cost ? TURN_COST[bend] : 0), s);
      }
    }
    if (goal < 0) return null;
    const path: number[] = [];
    for (let s = goal; s >= 0; s = from[s]) path.push(Math.floor(s / 16));
    return path.reverse();
  }
}

/** Metres from a point to the brook's centre line, or `limit` if it is further off than that. */
export function brookDistance(course: readonly Pt[], x: number, z: number, limit = Infinity): number {
  let best = limit;
  for (let i = 1; i < course.length; i++) {
    const a = course[i - 1];
    const b = course[i];
    if (Math.abs((a.z + b.z) / 2 - z) - Math.abs(a.z - b.z) / 2 > best) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
}

/** The narrowest, evenest pair of banks along a stretch of the brook. */
function findCrossing(land: Land, course: readonly Pt[], z0: number, z1: number, kind: Crossing['kind'], name: string): Crossing | null {
  let best: Crossing | null = null;
  let bestScore = Infinity;
  for (let i = 3; i < course.length - 3; i++) {
    const p = course[i];
    if (p.z < z0 || p.z > z1) continue;
    const tx = course[i + 3].x - course[i - 3].x;
    const tz = course[i + 3].z - course[i - 3].z;
    const tl = Math.hypot(tx, tz) || 1;
    const nx = tz / tl;
    const nz = -tx / tl;
    const water = streamLevel(p.z);
    const bank = (side: number): { p: Pt; y: number; rise: number } | null => {
      for (let s = 2; s < 8; s += 0.25) {
        const q = { x: p.x + nx * side * s, z: p.z + nz * side * s };
        const y = land.height(q.x, q.z);
        if (y > water + 0.22) return { p: q, y, rise: land.height(q.x + nx * side * 9, q.z + nz * side * 9) - y };
      }
      return null;
    };
    const a = bank(1);
    const b = bank(-1);
    if (!a || !b) continue;
    const span = Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z);
    // A straight run of water crosses more cleanly than a bend.
    const bend = Math.abs(turn(bearingTo(course[i - 3].x, course[i - 3].z, p.x, p.z), bearingTo(p.x, p.z, course[i + 3].x, course[i + 3].z)));
    const score = span + Math.abs(a.y - b.y) * 4 + (Math.max(0, a.rise) + Math.max(0, b.rise)) * 1.5 + bend * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = { id: kind, kind, name, a: a.p, b: b.p, ya: a.y, yb: b.y, water };
    }
  }
  return best;
}

export class TrailNetwork {
  readonly nodes: TrailNode[] = [];
  readonly trails: Trail[] = [];
  readonly crossings: Crossing[] = [];
  readonly bogBridges: BogBridge[] = [];
  readonly signs: TrailSign[] = [];
  readonly cairns: Cairn[] = [];
  /** The sampled ground the paths were laid over, kept for the map-maker. */
  readonly relief: Relief;
  private readonly buckets = new Map<number, Array<{ a: Pt; b: Pt; trail: Trail }>>();

  constructor(relief: Relief) {
    this.relief = relief;
  }

  node(id: string): TrailNode | undefined {
    return this.nodes.find((n) => n.id === id);
  }

  /** Call once the trails are final. */
  index(): void {
    this.buckets.clear();
    for (const trail of this.trails) {
      for (let i = 1; i < trail.points.length; i++) {
        const a = trail.points[i - 1];
        const b = trail.points[i];
        const seg = { a, b, trail };
        // Reach one bucket out so a lookup needs only its own.
        const keys = new Set<number>();
        for (const dx of [-3, 0, 3]) for (const dz of [-3, 0, 3]) keys.add(bucketKey((a.x + b.x) / 2 + dx, (a.z + b.z) / 2 + dz));
        for (const k of keys) {
          const list = this.buckets.get(k);
          if (list) list.push(seg);
          else this.buckets.set(k, [seg]);
        }
      }
    }
  }

  /** The nearest tread within about 3 m, how far (m) its centre is, and which way it runs. */
  nearest(x: number, z: number): { trail: Trail; distance: number; dx: number; dz: number } | null {
    let best: { trail: Trail; distance: number; dx: number; dz: number } | null = null;
    for (const { a, b, trail } of this.buckets.get(bucketKey(x, z)) ?? []) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l2 = dx * dx + dz * dz || 1;
      const t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / l2);
      const distance = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      if (!best || distance < best.distance) best = { trail, distance, dx: dx / Math.sqrt(l2), dz: dz / Math.sqrt(l2) };
    }
    return best;
  }

  /**
   * How worn the ground is by feet, 0 – 1: 1 in the middle of a well-used path, fading to 0 at its edges.
   * Cheap enough to call while building terrain or scattering plants.
   */
  treadAt(x: number, z: number): number {
    const near = this.nearest(x, z);
    if (!near) return 0;
    const half = near.trail.width / 2;
    return near.trail.wear * (1 - smoothstep(half * 0.55, half * 1.25, near.distance));
  }

  /** Whether something this wide (m, radius) would stand in the way of walkers. */
  blocks(x: number, z: number, radius: number): boolean {
    const near = this.nearest(x, z);
    return !!near && near.distance < radius + Math.min(0.45, near.trail.width / 2);
  }

  /** Walking distance (m) along the paths from one node to every node it reaches, by the leg taken first. */
  distancesFrom(id: string): Map<string, { metres: number; first: Trail }> {
    const out = new Map<string, { metres: number; first: Trail }>();
    const queue: Array<{ id: string; metres: number; first: Trail | null }> = [{ id, metres: 0, first: null }];
    while (queue.length) {
      queue.sort((a, b) => a.metres - b.metres);
      const at = queue.shift()!;
      if (at.first) {
        if (out.has(at.id) || at.id === id) continue;
        out.set(at.id, { metres: at.metres, first: at.first });
      }
      for (const t of this.trails) {
        const to = t.from === at.id ? t.to : t.to === at.id ? t.from : null;
        if (to && to !== id && !out.has(to)) queue.push({ id: to, metres: at.metres + t.length, first: at.first ?? t });
      }
    }
    return out;
  }
}

const bucketKey = (x: number, z: number) => (Math.floor(x / 6) + 2048) * 4096 + Math.floor(z / 6) + 2048;

/** Lettering for a sign: no article, and the brook as it was before anyone cut it over. */
export const signName = (name: string): string => (name === 'The Cut-Over Reach' ? 'The Brook' : name.replace(/^The /, ''));

interface RouteSpec {
  id: string;
  goal: number;
  kind?: 'path' | 'road';
  /** Must start from this node instead of wherever is cheapest. */
  from?: string;
  node: Omit<TrailNode, 'x' | 'z'>;
}

const BLAZE: Record<string, BlazeColor> = { summit: 'blue', beaver: 'white', falls: 'white' };

export function planTrails(land: Land, options: TrailOptions): TrailNetwork {
  const { station, course } = options;
  const evidence = options.evidence ?? [];
  const relief = options.relief ?? new Relief(WORLD_HALF, 4, (x, z) => land.height(x, z));
  const net = new TrailNetwork(relief);
  const router = new Router(land, relief, course, evidence);

  const bridge = findCrossing(land, course, -117, -100, 'bridge', 'Log Bridge');
  const ford = findCrossing(land, course, 235, 350, 'stones', 'Stepping Stones');
  const open = (c: Crossing | null) => {
    if (!c) return;
    net.crossings.push(c);
    router.addPortal(c);
  };
  // The mountain path is the older one, and had the bridge built for it; the ford came later.
  open(bridge);

  // ---------------------------------------------------------------- routes, on the grid

  const legs: Leg[] = [];
  const nodeAt = new Map<number, TrailNode>();
  const addNode = (cell: number, node: Omit<TrailNode, 'x' | 'z'>): TrailNode => {
    const n: TrailNode = { ...node, ...router.at(cell) };
    net.nodes.push(n);
    nodeAt.set(cell, n);
    return n;
  };
  const start = router.nearest(station.x, station.z, 24, (p) => Math.hypot(p.x - station.x, p.z - station.z) > 4 && brookDistance(course, p.x, p.z) > 7);
  addNode(start, { id: 'station', kind: 'station', name: 'Field Station' });

  /** Every cell of the network with the price of joining there: part of the walk home from it. */
  const joins = (): Map<number, number> => {
    const home = new Map<number, number>([[start, 0]]);
    const queue = [start];
    while (queue.length) {
      const c = queue.shift()!;
      for (const l of legs) {
        if (l.a !== c && l.b !== c) continue;
        const cells = l.a === c ? l.cells : [...l.cells].reverse();
        let sum = home.get(c)!;
        for (let i = 1; i < cells.length; i++) {
          const p = router.at(cells[i - 1]);
          const q = router.at(cells[i]);
          sum += Math.hypot(p.x - q.x, p.z - q.z);
          if (!(home.get(cells[i])! <= sum)) {
            home.set(cells[i], sum);
            if (i === cells.length - 1) queue.push(cells[i]);
          }
        }
      }
    }
    const out = new Map<number, number>();
    for (const [c, d] of home) {
      if (!nodeAt.has(c)) {
        // Junctions keep their distance from each other and from the brook crossings.
        const p = router.at(c);
        if (net.nodes.some((n) => Math.hypot(n.x - p.x, n.z - p.z) < 45) || net.crossings.some((x) => Math.hypot(x.a.x - p.x, x.a.z - p.z) < 25)) continue;
      }
      out.set(c, d * JOIN_PRICE);
    }
    return out;
  };

  const add = (spec: RouteSpec): boolean => {
    if (spec.goal < 0) return false;
    const targets = spec.from ? new Map([[router.cell(net.node(spec.from)!.x, net.node(spec.from)!.z), 0]]) : joins();
    const cells = router.route(spec.goal, targets, spec.from ? [...targets.keys()][0] : start);
    if (!cells || cells.length < 2) return false;
    const end = cells[cells.length - 1];
    if (!nodeAt.has(end)) {
      // Split the leg it joins.
      const k = legs.findIndex((l) => l.cells.includes(end));
      const l = legs[k];
      const at = l.cells.indexOf(end);
      legs.splice(k, 1, { ...l, b: end, cells: l.cells.slice(0, at + 1) }, { ...l, a: end, cells: l.cells.slice(at) });
      addNode(end, { id: `fork-${net.nodes.filter((n) => n.kind === 'junction').length + 1}`, kind: 'junction', name: 'Fork' });
    }
    addNode(spec.goal, spec.node);
    legs.push({ a: spec.goal, b: end, cells, kind: spec.kind ?? 'path', route: spec.id });
    return true;
  };

  const goalNear = (id: PlaceId, x: number, z: number, radius: number, accept?: (p: Pt) => boolean) => ({
    goal: router.nearest(x, z, radius, accept),
    node: { id, kind: 'place' as const, name: land.place(id).name, place: id },
  });
  const place = (id: PlaceId) => land.place(id);
  const brookX = (z: number) => course.reduce((b, p) => (Math.abs(p.z - z) < Math.abs(b.z - z) ? p : b), course[0]).x;

  const falls = place('falls');
  add({ id: 'falls', ...goalNear('falls', falls.x + 9, falls.z + 3, 20, (p) => p.x > brookX(p.z) && p.z > falls.z - 5) });

  // The loggers' road leaves the reach eastward; the farm lane it became is the way up to the old fields.
  const road = evidence.filter((e) => e.place === 'reach' && e.id === 'logging_road').sort((a, b) => a.x - b.x);
  const head = road[0] ?? { x: brookX(26) + 34, z: 26 };
  if (add({ id: 'haul', goal: router.nearest(head.x, head.z, 14), node: { id: 'roadhead', kind: 'roadhead', name: 'Haul road' } })) {
    const farm = place('farm');
    add({ id: 'farm', from: 'roadhead', kind: 'road', ...goalNear('farm', farm.x - 26, farm.z - 4, 24) });
  }
  add({ id: 'reach', ...goalNear('reach', brookX(8) + 12, 8, 22, (p) => p.x > brookX(p.z)) });
  const erratic = place('erratic');
  add({ id: 'erratic', ...goalNear('erratic', erratic.x - 9, erratic.z - 11, 20, (p) => Math.hypot(p.x - erratic.x, p.z - erratic.z) > 9) });

  // Up through the maples on the haul road, whose foot is wherever the hill let the logs go.
  const haul = evidence.filter((e) => e.place === 'sugarbush' && (e.id === 'logging_road' || e.id === 'skid_scars'));
  const bush = place('sugarbush');
  const foot = haul[haul.length - 1] ?? bush;
  add({ id: 'sugarbush', ...goalNear('sugarbush', foot.x, foot.z, 16) });
  const ridge = place('ridge');
  add({ id: 'ridge', ...goalNear('ridge', ridge.x, ridge.z, 30) });
  const summit = place('summit');
  add({ id: 'summit', ...goalNear('summit', summit.x, summit.z, 24) });
  open(ford);
  const beaver = place('beaver');
  add({ id: 'beaver', from: net.node('erratic') ? 'erratic' : undefined, ...goalNear('beaver', beaver.x - 58, beaver.z - 12, 40, (p) => p.x < brookX(p.z) - 30) });

  // ---------------------------------------------------------------- from grid to ground

  for (const l of legs) {
    const a = nodeAt.get(l.a)!;
    const b = nodeAt.get(l.b)!;
    const points = layTread(land, router, l, a, b, net.crossings, evidence, options.trunksNear);
    const length = pathLength(points);
    const near = Math.min(Math.hypot(a.x - station.x, a.z - station.z), Math.hypot(b.x - station.x, b.z - station.z));
    net.trails.push({
      id: `${a.id}-${b.id}`,
      kind: l.kind,
      from: a.id,
      to: b.id,
      points,
      length,
      width: l.kind === 'road' ? 2.5 : 1.05,
      wear: l.kind === 'road' ? 0.7 : lerp(1, 0.62, clamp01(near / 420)),
      blaze: l.kind === 'road' ? null : (BLAZE[l.route] ?? 'yellow'),
    });
  }
  // The sugar road itself climbs on from its foot as a dead end.
  if (haul.length > 3 && net.node('sugarbush')) {
    const base = net.node('sugarbush')!;
    const top = haul[0];
    net.nodes.push({ id: 'sugar-road', kind: 'roadhead', name: 'Haul road', x: top.x, z: top.z });
    const points = resample(smoothLine([base, ...haul.slice(0, -1).reverse()].map((p) => ({ x: p.x, z: p.z })), false, 2), 2);
    net.trails.push({ id: 'sugar-road', kind: 'road', from: 'sugarbush', to: 'sugar-road', points, length: pathLength(points), width: 2.5, wear: 0.45, blaze: null });
  }
  net.index();
  placeBogBridges(land, net);
  placeCairns(land, net);
  placeSigns(land, net, options.trunksNear);
  return net;
}

/** Points at even spacing (m) along a line, keeping both ends. */
export function resample(pts: readonly Pt[], spacing: number): Pt[] {
  const total = pathLength(pts);
  const n = Math.max(1, Math.round(total / spacing));
  const out: Pt[] = [{ x: pts[0].x, z: pts[0].z }];
  let i = 1;
  let run = 0;
  for (let k = 1; k < n; k++) {
    const want = (total * k) / n;
    let seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    while (run + seg < want && i < pts.length - 1) {
      run += seg;
      i++;
      seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    const t = seg ? clamp01((want - run) / seg) : 0;
    out.push({ x: lerp(pts[i - 1].x, pts[i].x, t), z: lerp(pts[i - 1].z, pts[i].z, t) });
  }
  const last = pts[pts.length - 1];
  out.push({ x: last.x, z: last.z });
  return out;
}

/** Eases a line toward the average of its neighbours, holding its ends. */
function relax(pts: readonly Pt[], passes: number): Pt[] {
  let line = [...pts];
  for (let k = 0; k < passes; k++) line = line.map((p, i) => (i === 0 || i === line.length - 1 ? p : { x: p.x * 0.5 + (line[i - 1].x + line[i + 1].x) * 0.25, z: p.z * 0.5 + (line[i - 1].z + line[i + 1].z) * 0.25 }));
  return line;
}

/** Turns a chain of cells into a tread: rounded, wandering a little, straight over water, clear of trunks and ruins. */
function layTread(land: Land, router: Router, leg: Leg, a: Pt, b: Pt, crossings: readonly Crossing[], evidence: readonly PlacedEvidence[], trunksNear: TrailOptions['trunksNear']): Pt[] {
  const parts: Array<{ pts: Pt[]; crossing: boolean }> = [{ pts: [{ x: a.x, z: a.z }], crossing: false }];
  for (let i = 1; i < leg.cells.length; i++) {
    const portal = router.portals.get(leg.cells[i - 1]);
    if (portal && portal.to === leg.cells[i]) {
      const c = portal.crossing;
      const from = router.at(leg.cells[i - 1]);
      const near = Math.hypot(c.a.x - from.x, c.a.z - from.z) < Math.hypot(c.b.x - from.x, c.b.z - from.z);
      const [p, q] = near ? [c.a, c.b] : [c.b, c.a];
      parts[parts.length - 1].pts.push({ ...p });
      parts.push({ pts: [{ ...p }, { ...q }], crossing: true }, { pts: [{ ...q }], crossing: false });
    }
    parts[parts.length - 1].pts.push(i === leg.cells.length - 1 ? { x: b.x, z: b.z } : router.at(leg.cells[i]));
  }
  const solid = evidence.filter((e) => e.clear > 0 && !['logging_road', 'skid_scars', 'smooth_forest_floor', 'even_aged_canopy', 'aligned_deadfalls'].includes(e.id));
  const near = (p: Pt) => Math.min(...crossings.map((c) => Math.min(Math.hypot(p.x - c.a.x, p.z - c.a.z), Math.hypot(p.x - c.b.x, p.z - c.b.z))));
  const out: Pt[] = [];
  for (const part of parts) {
    if (part.pts.length < 2 && !out.length) out.push(part.pts[0]);
    if (part.pts.length < 2) continue;
    let pts = resample(part.crossing ? part.pts : smoothLine(relax(part.pts, 2), false, 3), 2);
    if (!part.crossing) {
      // Feet never go quite straight.
      const n = pts.length;
      pts = pts.map((p, i) => {
        const fade = Math.min(1, i / 9, (n - 1 - i) / 9);
        const q = pts[Math.min(n - 1, i + 1)];
        const o = pts[Math.max(0, i - 1)];
        const l = Math.hypot(q.x - o.x, q.z - o.z) || 1;
        const w = ((fbm(p.x * 0.09 + 7, p.z * 0.09 - 3) - 0.47) * 2.4 + (fbm(p.x * 0.03 - 4, p.z * 0.03 + 8) - 0.47) * 6) * fade;
        return { x: p.x - ((q.z - o.z) / l) * w, z: p.z + ((q.x - o.x) / l) * w };
      });
      const gap = leg.kind === 'road' ? 1.5 : 0.8;
      const stepAside = () => {
        for (let i = 1; i < pts.length - 1; i++) {
          const p = pts[i];
          let px = 0;
          let pz = 0;
          const push = (x: number, z: number, reach: number) => {
            const d = Math.hypot(p.x - x, p.z - z);
            if (d >= reach) return;
            const k = (reach - d) / (d || 0.1);
            px += (p.x - x) * k;
            pz += (p.z - z) * k;
          };
          for (const t of trunksNear?.(p.x, p.z, 3) ?? []) push(t.x, t.z, t.radius + gap);
          for (const e of solid) if (Math.abs(e.x - p.x) < 14 && Math.abs(e.z - p.z) < 14 && !e.id.startsWith('stone_wall')) push(e.x, e.z, Math.min(e.clear, 7) * 0.8);
          // The brook's edge crumbles; stand back from it except where the path crosses.
          if (near(p) > 9) {
            const c = land.waterAt(p.x, p.z);
            if (c !== null) pushFromWater(land, p);
          }
          p.x += px * 0.8;
          p.z += pz * 0.8;
        }
      };
      for (let pass = 0; pass < 8; pass++) {
        stepAside();
        for (let i = 1; i < n - 1; i++) {
          pts[i].x = pts[i].x * 0.7 + (pts[i - 1].x + pts[i + 1].x) * 0.15;
          pts[i].z = pts[i].z * 0.7 + (pts[i - 1].z + pts[i + 1].z) * 0.15;
        }
      }
      pts = resample(pts, 2);
      stepAside();
      stepAside();
    }
    out.push(...(out.length ? pts.slice(1) : pts));
  }
  return out;
}

function pushFromWater(land: Land, p: Pt): void {
  for (let r = 0.6; r < 7; r += 0.6) {
    for (let k = 0; k < 12; k++) {
      const x = p.x + Math.cos((k * Math.PI) / 6) * r;
      const z = p.z + Math.sin((k * Math.PI) / 6) * r;
      if (land.waterAt(x, z) !== null) continue;
      p.x = x;
      p.z = z;
      return;
    }
  }
}

const WET: ReadonlySet<HabitatId> = new Set(['alder_bank', 'beaver_pond', 'bog', 'vernal_pool']);
const PLANK = 2.5;

/** Split logs laid end to end where the path cannot help crossing soft ground. */
function placeBogBridges(land: Land, net: TrailNetwork): void {
  for (const t of net.trails) {
    if (t.kind === 'road') continue;
    let run = 0;
    for (let i = 3; i < t.points.length - 5; i++) {
      const p = t.points[i];
      const wet = WET.has(land.habitatAt(p.x, p.z)) && Math.max(Math.abs(p.x), Math.abs(p.z)) > 100;
      const level = Math.abs(land.height(t.points[i + 2].x, t.points[i + 2].z) - land.height(p.x, p.z)) < 0.55;
      if (!wet || !level || net.crossings.some((c) => Math.min(Math.hypot(p.x - c.a.x, p.z - c.a.z), Math.hypot(p.x - c.b.x, p.z - c.b.z)) < 5)) {
        run = 0;
        continue;
      }
      // Laid where someone had the energy: a few, then a gap of mud.
      if (fbm(p.x * 0.045 + 21, p.z * 0.045) < 0.42) continue;
      const a = p;
      let j = i;
      while (j < t.points.length - 1 && Math.hypot(t.points[j].x - a.x, t.points[j].z - a.z) < PLANK) j++;
      const q = t.points[j];
      const l = Math.hypot(q.x - a.x, q.z - a.z);
      net.bogBridges.push({ a: { ...a }, b: { x: a.x + ((q.x - a.x) / l) * PLANK, z: a.z + ((q.z - a.z) / l) * PLANK } });
      i = j - 1;
      if (++run % 6 === 0) i += 4;
    }
  }
}

/** Rock shows through the thin soil here (matching the ground's own colouring). */
export const bareLedge = (habitat: HabitatId, x: number, z: number): boolean => {
  const n = fbm(x * 0.09, z * 0.09);
  return habitat === 'alpine' ? n > 0.4 : (habitat === 'krummholz' || habitat === 'oak_ridge') && n > 0.62;
};

/** Heaps of stones where there are no trees to paint: above treeline, and over open ledge. */
function placeCairns(land: Land, net: TrailNetwork): void {
  for (const t of net.trails) {
    if (t.kind === 'road') continue;
    let since = 1000;
    for (let i = 6; i < t.points.length - 4; i++) {
      const p = t.points[i];
      since += 2;
      const habitat = land.habitatAt(p.x, p.z);
      const wanted = habitat === 'alpine' ? 24 : bareLedge(habitat, p.x, p.z) ? 20 : Infinity;
      if (since < wanted) continue;
      const q = t.points[i + 1];
      const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const side = rnd(p.x * 3.3 + p.z) < 0.5 ? -1 : 1;
      const off = t.width / 2 + 0.75;
      const x = p.x - ((q.z - p.z) / l) * side * off;
      const z = p.z + ((q.x - p.x) / l) * side * off;
      if (net.cairns.some((c) => Math.hypot(c.x - x, c.z - z) < 13)) continue;
      net.cairns.push({ x, z, height: 0.7 + rnd(p.x + p.z * 1.7) * 0.6, seed: 1 + Math.floor(rnd(p.x * 2.1 + p.z * 5.3) * 9999) });
      since = 0;
    }
  }
}

const towards = (t: Trail, from: string): number => {
  const pts = t.from === from ? t.points : [...t.points].reverse();
  const p = pts[0];
  const q = pts[Math.min(pts.length - 1, 6)];
  return bearingTo(p.x, p.z, q.x, q.z);
};

export const arrowFor = (forward: number, leg: number): Arrow => {
  const d = turn(forward, leg);
  return Math.abs(d) < 35 ? 'ahead' : Math.abs(d) > 145 ? 'back' : d > 0 ? 'right' : 'left';
};

/** A post at every fork and at the end of each path. */
function placeSigns(land: Land, net: TrailNetwork, trunksNear: TrailOptions['trunksNear']): void {
  for (const n of net.nodes) {
    if (n.kind === 'roadhead') continue;
    const legs = net.trails.filter((t) => t.from === n.id || t.to === n.id);
    if (!legs.length) continue;
    const ways = legs.map((t) => towards(t, n.id));
    // Stand it in the widest gap between the paths, clear of trunks and water.
    let stand = 0;
    let bestGap = -Infinity;
    const off = Math.max(...legs.map((t) => t.width)) / 2 + 1.15;
    for (let b = 0; b < 360; b += 6) {
      const r = (b * Math.PI) / 180;
      const x = n.x + Math.sin(r) * off;
      const z = n.z - Math.cos(r) * off;
      let gap = Math.min(...ways.map((w) => Math.abs(turn(w, b))));
      if (legs.length === 1) gap = Math.min(gap, 130);
      if (land.waterAt(x, z) !== null) gap -= 200;
      for (const t of trunksNear?.(x, z, 2) ?? []) gap -= Math.max(0, t.radius + 0.9 - Math.hypot(t.x - x, t.z - z)) * 90;
      if (gap > bestGap) {
        bestGap = gap;
        stand = b;
      }
    }
    const r = (stand * Math.PI) / 180;
    const boards: SignBoard[] = [];
    if (n.kind === 'place') boards.push({ text: signName(n.name), metres: null, arrow: null });
    const beyond = [...net.distancesFrom(n.id)].flatMap(([id, d]) => {
      const node = net.node(id)!;
      return node.kind === 'place' || node.kind === 'station' ? [{ node, ...d }] : [];
    });
    legs.forEach((t, i) => {
      const along = beyond.filter((b) => b.first === t).sort((a, b) => a.metres - b.metres);
      const home = along.find((b) => b.node.kind === 'station');
      const picks = n.kind === 'place' ? (home ? [home] : along.slice(0, 1)) : n.kind === 'station' ? along.slice(0, 3) : home ? [home] : along.slice(0, 2);
      for (const p of picks) boards.push({ text: signName(p.node.name), metres: Math.max(10, Math.round(p.metres / 10) * 10), arrow: arrowFor(stand, ways[i]) });
    });
    net.signs.push({ id: `sign-${n.id}`, node: n.id, x: n.x + Math.sin(r) * off, z: n.z - Math.cos(r) * off, faces: (stand + 180) % 360, boards: boards.slice(0, 5) });
  }
}

/** Chooses real trunks beside the paths for paint blazes, facing whoever walks up to them from either side. */
export function planBlazes(net: TrailNetwork, trunksNear: (x: number, z: number, radius: number) => Trunk[]): Blaze[] {
  const out: Blaze[] = [];
  const used = new Set<string>();
  for (const t of net.trails) {
    if (!t.blaze) continue;
    let since = 14;
    for (let i = 4; i < t.points.length - 4; i++) {
      since += 2;
      const p = t.points[i];
      const ahead = t.points[Math.min(t.points.length - 1, i + 7)];
      const behind = t.points[Math.max(0, i - 7)];
      const way = bearingTo(t.points[i - 2].x, t.points[i - 2].z, t.points[i + 2].x, t.points[i + 2].z);
      const bend = Math.abs(turn(bearingTo(behind.x, behind.z, p.x, p.z), bearingTo(p.x, p.z, ahead.x, ahead.z)));
      if (since < (bend > 55 ? 12 : 26)) continue;
      const tree = trunksNear(p.x, p.z, 3.6)
        .filter((w) => w.height > 8 && !used.has(`${w.x},${w.z}`))
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (!tree) continue;
      used.add(`${tree.x},${tree.z}`);
      since = 0;
      const seed = 1 + Math.floor(rnd(tree.x * 1.3 + tree.z * 7.1) * 9999);
      // Turned a little toward the tread so it can be seen from the path.
      const side = Math.sign((tree.x - p.x) * Math.cos((way * Math.PI) / 180) + (tree.z - p.z) * Math.sin((way * Math.PI) / 180)) || 1;
      for (const [k, faces] of [way + 180 + side * 24, way - side * 24].entries()) {
        const fresh = rnd(seed + k * 3.7);
        // The odd one has weathered away, or the bark has flaked.
        if (fresh < 0.12) continue;
        out.push({ x: tree.x, z: tree.z, faces: (faces + 720) % 360, color: t.blaze, fresh, double: bend > 60, seed: seed + k });
      }
    }
  }
  return out;
}
