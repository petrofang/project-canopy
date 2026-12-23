/**
 * The winding stream the land is built around, as pure maths. The renderer's TerrainMesh builds the same
 * line with three.js; tests/stands.test.ts checks that both give identical ground, so trees grown offline
 * stand exactly on the terrain the player walks.
 */
import { LAND_HALF, Land } from './Land';
import { clamp01 } from './noise';

const GRID = 16;
const TILE = 12;
const HALF_EXTENT = (GRID * TILE) / 2;
const TERRAIN_HALF = HALF_EXTENT + 64;
const FAR_LIMIT = 900;

type Point = [x: number, z: number];

/** Channel column of a tile row, as in WatershedSim. */
const channelColumn = (row: number): number => Math.round(7.5 + 3.2 * Math.sin(row * 0.42 + 0.6));

function reachPoints(): Point[] {
  const cells: Point[] = [];
  let x = channelColumn(0);
  cells.push([x, 0]);
  for (let z = 0; z < GRID; z++) {
    if (z > 0) cells.push([x, z]);
    const target = channelColumn(z);
    while (x !== target) {
      x += Math.sign(target - x);
      cells.push([x, z]);
    }
  }
  return cells.map(([cx, cz]) => [(cx + 0.5) * TILE - HALF_EXTENT, (cz + 0.5) * TILE - HALF_EXTENT]);
}

function centerline(): Point[] {
  const reach = reachPoints();
  const [fx, fz] = reach[0];
  const [lx, lz] = reach[reach.length - 1];
  const head: Point[] = [];
  for (let z = fz - TILE; z > -FAR_LIMIT; z -= 18) {
    const t = (fz - z) / 120;
    head.unshift([fx + Math.sin(t * 2.1) * 14 * Math.min(1, t), z]);
  }
  const tail: Point[] = [];
  for (let z = lz + TILE; z < FAR_LIMIT; z += 18) {
    const t = (z - lz) / 120;
    tail.push([lx + Math.sin(t * 1.7) * 18 * Math.min(1, t), z]);
  }
  let pts = [...head, ...reach, ...tail];
  const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let iter = 0; iter < 3; iter++) {
    const next: Point[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) next.push(mix(pts[i], pts[i + 1], 0.25), mix(pts[i], pts[i + 1], 0.75));
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

/** Distance to the centreline, precomputed on a grid and sampled bilinearly. */
class DistanceGrid {
  private readonly segs: Float32Array;
  private readonly min: number;
  private readonly cell: number;
  private readonly n: number;
  private readonly data: Float32Array;

  constructor(segs: Float32Array, min: number, cell: number, size: number) {
    this.segs = segs;
    this.min = min;
    this.cell = cell;
    this.n = Math.ceil(size / cell) + 1;
    this.data = new Float32Array(this.n * this.n);
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) this.data[j * this.n + i] = this.exact(min + i * cell, min + j * cell);
  }

  exact(x: number, z: number, window = Infinity): number {
    const s = this.segs;
    let best = Infinity;
    for (let k = 0; k < s.length; k += 4) {
      if (Math.abs(s[k + 1] - z) > window) continue;
      const ax = s[k];
      const az = s[k + 1];
      const abx = s[k + 2] - ax;
      const abz = s[k + 3] - az;
      const t = clamp01(((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz || 1));
      const dx = x - (ax + abx * t);
      const dz = z - (az + abz * t);
      const d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }

  covers(x: number, z: number): boolean {
    const max = this.min + (this.n - 1) * this.cell;
    return x >= this.min && z >= this.min && x <= max && z <= max;
  }

  sample(x: number, z: number): number {
    const { data: d, n } = this;
    const fx = (x - this.min) / this.cell;
    const fz = (z - this.min) / this.cell;
    const i = Math.min(n - 2, Math.max(0, Math.floor(fx)));
    const j = Math.min(n - 2, Math.max(0, Math.floor(fz)));
    const tx = clamp01(fx - i);
    const tz = clamp01(fz - j);
    const a = d[j * n + i] + (d[j * n + i + 1] - d[j * n + i]) * tx;
    const b = d[(j + 1) * n + i] + (d[(j + 1) * n + i + 1] - d[(j + 1) * n + i]) * tx;
    return a + (b - a) * tz;
  }
}

export interface Valley {
  land: Land;
  /** Metres to the stream centreline. */
  streamDistance: (x: number, z: number) => number;
}

/** The land with its real winding stream, without a renderer. */
export function createValley(): Valley {
  const line = centerline();
  const segs = new Float32Array((line.length - 1) * 4);
  for (let i = 0; i < line.length - 1; i++) segs.set([...line[i], ...line[i + 1]], i * 4);
  const near = new DistanceGrid(segs, -TERRAIN_HALF - 4, 2, TERRAIN_HALF * 2 + 8);
  const far = new DistanceGrid(segs, -FAR_LIMIT, 10, FAR_LIMIT * 2);

  const axis = new Float32Array(FAR_LIMIT + 1);
  for (let i = 0; i <= FAR_LIMIT; i++) {
    const z = -FAR_LIMIT + i * 2;
    let best = Infinity;
    for (const p of line) {
      const d = Math.abs(p[1] - z);
      if (d < best) {
        best = d;
        axis[i] = p[0];
      }
    }
  }
  const axisX = (z: number): number => {
    const f = Math.min(FAR_LIMIT - 1, Math.max(0, (z + FAR_LIMIT) / 2));
    const i = Math.floor(f);
    return axis[i] + (axis[i + 1] - axis[i]) * (f - i);
  };
  const streamDistance = (x: number, z: number): number => {
    if (near.covers(x, z)) return near.sample(x, z);
    // The coarse grid would blur the channel away, so measure exactly close to it.
    if (Math.abs(x - axisX(z)) < 45) return near.exact(x, z, Math.abs(z) < LAND_HALF ? 60 : Infinity);
    return far.sample(x, z);
  };
  return { land: new Land(axisX, streamDistance), streamDistance };
}
