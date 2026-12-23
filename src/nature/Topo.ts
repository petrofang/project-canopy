/**
 * A survey of the land as a map-maker would draw it: contours at a fixed interval, water, wet ground, cliffs
 * and where the woods are open. Everything is plain polylines and polygons in world metres, true north up (−z).
 */
import { BASE_ELEVATION_M, VERTICAL_SCALE, WORLD_HALF, type Land, type WaterBody } from './Land';
import type { HabitatId } from './types';

export interface Pt {
  x: number;
  z: number;
}

/** Metres of altitude between contours, and how many make up an index contour. */
export const CONTOUR_INTERVAL = 20;
export const INDEX_EVERY = 5;

export interface Contour {
  /** Altitude (m) as the altimeter reads it. */
  elevation: number;
  index: boolean;
  closed: boolean;
  /** Higher ground lies to the left of the direction of travel. */
  points: Pt[];
}

export interface ContourLabel extends Pt {
  elevation: number;
  /** Radians, screen sense (x right, z down). The figures' tops point uphill. */
  angle: number;
}

export interface Pond {
  id: string;
  points: Pt[];
}

export interface SpotHeight extends Pt {
  elevation: number;
}

export interface TopoSheet {
  half: number;
  relief: Relief;
  contours: Contour[];
  labels: ContourLabel[];
  /** The brook, head to foot. */
  stream: Pt[];
  ponds: Pond[];
  /** Peat and marsh. Fill all rings together, even-odd. */
  marsh: Pt[][];
  /** Ground without a closed canopy, and the dwarf forest below the summit. Fill even-odd. */
  open: Pt[][];
  scrub: Pt[][];
  /** Top edges of cliffs; lower ground lies to the right of the direction of travel. */
  cliffs: Pt[][];
  summits: SpotHeight[];
}

/** Ground heights (m) on a regular grid, for work that would be slow against the exact land. */
export class Relief {
  readonly half: number;
  readonly step: number;
  /** Samples along each side. */
  readonly n: number;
  readonly h: Float32Array;

  constructor(half: number, step: number, height: (x: number, z: number) => number) {
    this.half = half;
    this.step = step;
    this.n = Math.round((half * 2) / step) + 1;
    this.h = new Float32Array(this.n * this.n);
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) this.h[j * this.n + i] = height(-half + i * step, -half + j * step);
  }

  at(x: number, z: number): number {
    const { n, h } = this;
    const fx = Math.min(n - 1.001, Math.max(0, (x + this.half) / this.step));
    const fz = Math.min(n - 1.001, Math.max(0, (z + this.half) / this.step));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const k = j * n + i;
    const a = h[k] + (h[k + 1] - h[k]) * (fx - i);
    const b = h[k + n] + (h[k + n + 1] - h[k + n]) * (fx - i);
    return a + (b - a) * (fz - j);
  }

  /** Rise per metre toward +x and +z. */
  gradient(x: number, z: number, e = this.step): Pt {
    return { x: (this.at(x + e, z) - this.at(x - e, z)) / (2 * e), z: (this.at(x, z + e) - this.at(x, z - e)) / (2 * e) };
  }

  /** The same ground with its smallest bumps smoothed away. */
  softened(passes = 1): Relief {
    const out = new Relief(this.half, this.step, () => 0);
    out.h.set(this.h);
    for (let p = 0; p < passes; p++) blur(out.h, this.n);
    return out;
  }
}

/** Binomial 3 × 3 blur in place, holding the edges. */
function blur(f: Float32Array, n: number): void {
  const tmp = new Float32Array(f.length);
  const c = (v: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) tmp[j * n + i] = (f[j * n + c(i - 1)] + 2 * f[j * n + i] + f[j * n + c(i + 1)]) / 4;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f[j * n + i] = (tmp[c(j - 1) * n + i] + 2 * tmp[j * n + i] + tmp[c(j + 1) * n + i]) / 4;
}

/** For each marching-squares case, the cell edges (0 top, 1 right, 2 bottom, 3 left) a line runs from and to, high side left. */
const CASES: Array<Array<[number, number]>> = [
  [], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
  [[2, 3]], [[2, 0]], [[0, 1], [2, 3]], [[2, 1]], [[1, 3]], [[1, 0]], [[0, 3]], [],
];

export interface IsoLine {
  level: number;
  closed: boolean;
  points: Pt[];
}

/** Traces lines of equal value through a grid of samples. Values above a level lie to the left of its lines. */
export function isolines(f: Float32Array, n: number, half: number, levels: readonly number[]): IsoLine[] {
  const step = (half * 2) / (n - 1);
  const sorted = [...levels].sort((a, b) => a - b);
  /** Per level: starting edge → ending edge. Each edge is left at most once and entered at most once. */
  const next: Array<Map<number, number>> = sorted.map(() => new Map());
  const edge = (i: number, j: number, e: number) => (e === 0 ? 2 * (j * n + i) : e === 1 ? 2 * (j * n + i + 1) + 1 : e === 2 ? 2 * ((j + 1) * n + i) : 2 * (j * n + i) + 1);
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const k = j * n + i;
      const a = f[k];
      const b = f[k + 1];
      const c = f[k + n + 1];
      const d = f[k + n];
      const lo = Math.min(a, b, c, d);
      const hi = Math.max(a, b, c, d);
      if (hi < sorted[0] || lo > sorted[sorted.length - 1]) continue;
      for (let q = 0; q < sorted.length; q++) {
        const v = sorted[q];
        if (v < lo) continue;
        if (v >= hi) break;
        const kind = (a > v ? 1 : 0) | (b > v ? 2 : 0) | (c > v ? 4 : 0) | (d > v ? 8 : 0);
        let lines = CASES[kind];
        // A saddle: join the two high corners when the middle is high.
        if ((kind === 5 || kind === 10) && (a + b + c + d) / 4 > v) {
          lines = kind === 5 ? [[1, 0], [3, 2]] : [[0, 3], [2, 1]];
        }
        for (const [from, to] of lines) next[q].set(edge(i, j, from), edge(i, j, to));
      }
    }
  }
  const out: IsoLine[] = [];
  sorted.forEach((level, q) => {
    const at = (e: number): Pt => {
      const k = e >> 1;
      const i = k % n;
      const j = (k - i) / n;
      const other = e & 1 ? k + n : k + 1;
      const t = (level - f[k]) / (f[other] - f[k] || 1);
      return e & 1 ? { x: -half + i * step, z: -half + (j + t) * step } : { x: -half + (i + t) * step, z: -half + j * step };
    };
    const links = next[q];
    const entered = new Set(links.values());
    const trace = (start: number) => {
      const points = [at(start)];
      let e = links.get(start);
      links.delete(start);
      while (e !== undefined && e !== start) {
        points.push(at(e));
        const on = links.get(e);
        links.delete(e);
        e = on;
      }
      const closed = e === start;
      if (closed) points.push({ ...points[0] });
      out.push({ level, closed, points });
    };
    // Lines that run off the sheet first, then the rings.
    for (const e of [...links.keys()]) if (!entered.has(e)) trace(e);
    for (const e of [...links.keys()]) if (links.has(e)) trace(e);
  });
  return out;
}

export const pathLength = (pts: readonly Pt[]): number => {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return sum;
};

/** Rounds a line's corners, keeping its ends. */
export function smoothLine(pts: readonly Pt[], closed = false, passes = 1): Pt[] {
  let line = [...pts];
  for (let p = 0; p < passes; p++) {
    if (line.length < 3) return line;
    const next: Pt[] = closed ? [] : [line[0]];
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    next.push(closed ? { ...next[0] } : line[line.length - 1]);
    line = next;
  }
  return line;
}

/** Drops points that lie within `tolerance` (m) of the line through their neighbours. */
export function simplify(pts: readonly Pt[], tolerance: number): Pt[] {
  if (pts.length < 3) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const p = pts[a];
    const dx = pts[b].x - p.x;
    const dz = pts[b].z - p.z;
    const len = Math.hypot(dx, dz);
    let worst = tolerance;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const ex = pts[i].x - p.x;
      const ez = pts[i].z - p.z;
      const off = len < 1e-6 ? Math.hypot(ex, ez) : Math.abs(ex * dz - ez * dx) / len;
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    stack.push([a, at], [at, b]);
  }
  return pts.filter((_, i) => keep[i]);
}

/** Outlines of ground where a test holds. The sheet's edge closes any region that runs off it. */
function regions(half: number, side: number, inside: (i: number, j: number) => boolean, minLength: number): Pt[][] {
  // A border of empty cells outside the sheet, so every ring closes.
  const n = side + 2;
  const f = new Float32Array(n * n);
  const reach = half + (half * 2) / (side - 1);
  const edge = (v: number) => Math.max(0, Math.min(side - 1, v - 1));
  const c = (v: number) => Math.max(-half, Math.min(half, v));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f[j * n + i] = inside(edge(i), edge(j)) ? 1 : 0;
  blur(f, n);
  for (let k = 0; k < n; k++) f[k] = f[(n - 1) * n + k] = f[k * n] = f[k * n + n - 1] = 0;
  return isolines(f, n, reach, [0.5])
    .filter((l) => pathLength(l.points) > minLength)
    .map((l) => smoothLine(l.points, true, 2).map((p) => ({ x: c(p.x), z: c(p.z) })));
}

/** A shoreline, found where the basin's ground meets its water level. */
function pondOutline(land: Land, w: WaterBody): Pond[] {
  const half = Math.max(w.rx, w.rz) * 1.5;
  const step = Math.max(0.75, half / 40);
  const n = Math.round((half * 2) / step) + 1;
  const f = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -half + (i * half * 2) / (n - 1);
      const z = -half + (j * half * 2) / (n - 1);
      const r = Math.hypot(x / w.rx, z / w.rz);
      // The brook leaves its pond below the same level; stop the outline at the basin, or at the dam.
      f[j * n + i] = Math.min(w.level - land.height(w.x + x, w.z + z), (1.24 - r) * 2, w.id === 'beaver_pond' ? -land.damAt(w.x + x, w.z + z).below : Infinity);
    }
  }
  const ring = isolines(f, n, half, [0]).filter((l) => l.closed).sort((a, b) => b.points.length - a.points.length)[0];
  return ring ? [{ id: w.id, points: smoothLine(ring.points, true, 2).map((p) => ({ x: p.x + w.x, z: p.z + w.z })) }] : [];
}

/** Steepness (rise per metre) that a map shows as a cliff, and a pitch too short to matter. */
const CLIFF_GRADE = 1;
const MIN_CLIFF = 14;

function* cliffEdges(land: Land, relief: Relief): Generator<void, Pt[][]> {
  const { n, half, step } = relief;
  const f = new Float32Array(n * n);
  const e = 1.5;
  const grade = (x: number, z: number) => Math.hypot(land.height(x + e, z) - land.height(x - e, z), land.height(x, z + e) - land.height(x, z - e)) / (2 * e);
  for (let j = 1; j < n - 1; j++) {
    for (let i = 1; i < n - 1; i++) {
      const x = -half + i * step;
      const z = -half + j * step;
      const g = relief.gradient(x, z);
      if (Math.hypot(g.x, g.z) > CLIFF_GRADE * 0.45) f[j * n + i] = grade(x, z);
    }
    if (j % 8 === 0) yield;
  }
  const out: Pt[][] = [];
  for (const ring of isolines(f, n, half, [CLIFF_GRADE])) {
    // Steep ground is on the left, so the upper edge is where the left-hand side is downhill.
    let run: Pt[] = [];
    const flush = () => {
      if (pathLength(run) > MIN_CLIFF) out.push(smoothLine(run, false, 2).reverse());
      run = [];
    };
    for (let i = 1; i < ring.points.length; i++) {
      const a = ring.points[i - 1];
      const b = ring.points[i];
      const g = relief.gradient(b.x, b.z);
      const left = (b.z - a.z) * g.x - (b.x - a.x) * g.z;
      if (left < 0) run.push(b);
      else flush();
    }
    flush();
  }
  return out;
}

/** High points that stand clear of everything within `radius` (m). */
function findSummits(land: Land, relief: Relief, radius: number): SpotHeight[] {
  const { n, h, half, step } = relief;
  const r = Math.round(radius / step);
  const out: SpotHeight[] = [];
  for (let j = 4; j < n - 4; j++) {
    for (let i = 4; i < n - 4; i++) {
      const v = h[j * n + i];
      let top = true;
      for (let dj = -r; dj <= r && top; dj += 2) {
        for (let di = -r; di <= r && top; di += 2) {
          const a = i + di;
          const b = j + dj;
          if (a < 0 || b < 0 || a >= n || b >= n || (!di && !dj)) continue;
          if (h[b * n + a] > v) top = false;
        }
      }
      for (let dj = -1; dj <= 1 && top; dj++) for (let di = -1; di <= 1 && top; di++) if (h[(j + dj) * n + i + di] > v) top = false;
      if (top) out.push({ x: -half + i * step, z: -half + j * step, elevation: land.elevationM(-half + i * step, -half + j * step) });
    }
  }
  return out.sort((a, b) => b.elevation - a.elevation);
}

/** Figures on the index contours: on straight runs, spread over the sheet, reading uphill. */
function placeLabels(contours: readonly Contour[], relief: Relief, apart = 150): ContourLabel[] {
  const out: ContourLabel[] = [];
  const reach = 5;
  for (const c of contours) {
    if (!c.index || c.points.length < reach * 4) continue;
    const spots: Array<{ i: number; bend: number }> = [];
    for (let i = reach; i < c.points.length - reach; i += 3) {
      const p = c.points[i];
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > relief.half - 30) continue;
      const a = c.points[i - reach];
      const b = c.points[i + reach];
      const chord = Math.hypot(b.x - a.x, b.z - a.z);
      const off = Math.hypot((a.x + b.x) / 2 - p.x, (a.z + b.z) / 2 - p.z);
      if (chord > 12) spots.push({ i, bend: off / chord });
    }
    spots.sort((a, b) => a.bend - b.bend);
    let placed = 0;
    const most = Math.max(1, Math.round(pathLength(c.points) / 900));
    for (const { i, bend } of spots) {
      if (placed >= most || bend > 0.12) break;
      const p = c.points[i];
      if (out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < (o.elevation === c.elevation ? apart * 2.4 : apart * 0.32))) continue;
      const a = c.points[i - reach];
      const b = c.points[i + reach];
      // Uphill is on the left of the line, which is the top of figures written along it.
      out.push({ x: p.x, z: p.z, elevation: c.elevation, angle: Math.atan2(b.z - a.z, b.x - a.x) });
      placed++;
    }
  }
  return out;
}

const OPEN: ReadonlySet<HabitatId> = new Set(['meadow', 'old_field', 'alpine', 'beaver_pond', 'bog', 'stream', 'alder_bank']);

/** Altitude (m) of a height in the land's own compressed metres. */
export const altitude = (height: number): number => BASE_ELEVATION_M + height * VERTICAL_SCALE;

export interface SurveyOptions {
  half?: number;
  /** The brook's centre line, head to foot. */
  course: readonly Pt[];
  relief?: Relief;
}

/** Draws up the whole sheet in one go. Takes a noticeable fraction of a second. */
export function surveyLand(land: Land, options: SurveyOptions): TopoSheet {
  const steps = surveySteps(land, options);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** The same work in small steps, so a game can carry on while its map is drawn. */
export function* surveySteps(land: Land, options: SurveyOptions): Generator<void, TopoSheet> {
  const half = options.half ?? WORLD_HALF;
  const relief = options.relief ?? new Relief(half, 4, (x, z) => land.height(x, z));
  const soft = relief.softened(1);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of soft.h) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  yield;
  const levels: number[] = [];
  for (let e = Math.ceil(altitude(lo) / CONTOUR_INTERVAL) * CONTOUR_INTERVAL; e < altitude(hi); e += CONTOUR_INTERVAL) levels.push(e);
  const contours: Contour[] = isolines(soft.h, soft.n, half, levels.map((e) => (e - BASE_ELEVATION_M) / VERTICAL_SCALE))
    // Boulder-sized knolls and hollows are below what a survey records.
    .filter((l) => !l.closed || pathLength(l.points) > 60)
    .map((l) => {
      const elevation = Math.round(altitude(l.level));
      return { elevation, index: elevation % (CONTOUR_INTERVAL * INDEX_EVERY) === 0, closed: l.closed, points: smoothLine(simplify(l.points, 0.35), l.closed, 2) };
    });

  yield;

  const cell = 8;
  const side = Math.round((half * 2) / cell) + 1;
  const cover: HabitatId[] = [];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) cover.push(land.habitatAt(-half + i * cell, -half + j * cell));
    yield;
  }
  const where = (test: (h: HabitatId) => boolean, minLength: number) => regions(half, side, (i, j) => test(cover[j * side + i]), minLength);
  const labels = placeLabels(contours, relief);
  yield;
  const cliffs = yield* cliffEdges(land, relief);
  yield;
  const ponds: Pond[] = [];
  for (const w of land.waters) {
    ponds.push(...pondOutline(land, w));
    yield;
  }
  const inside = (p: Pt) => Math.abs(p.x) <= half && Math.abs(p.z) <= half;
  return {
    half,
    relief,
    contours,
    labels,
    stream: options.course.filter(inside).map((p) => ({ x: p.x, z: p.z })),
    ponds,
    marsh: where((h) => h === 'bog' || h === 'beaver_pond', 90),
    open: where((h) => OPEN.has(h), 110),
    scrub: where((h) => h === 'krummholz', 110),
    cliffs,
    summits: findSummits(land, soft, 90),
  };
}

