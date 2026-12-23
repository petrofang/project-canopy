/** The ways animals take across the ground: easy slopes, dry feet, along the bank, never quite straight. */
import type { RoutePoint } from './Gait';
import { WORLD_HALF } from './Land';
import { fbm } from './noise';
import { wetAt, type TrackWorld } from './TrackGround';

export interface WalkOptions {
  seed: number;
  /** How much it strays from the straight line. */
  wander?: number;
  /** Goes through water rather than around it. */
  wades?: boolean;
  step?: number;
}

const TURNS = [0, -0.3, 0.3, -0.65, 0.65, -1.05, 1.05, -1.6, 1.6];

/** Picks a way over the ground from one point toward another, stopping early at water it will not cross. */
export function findWay(world: TrackWorld, a: RoutePoint, b: RoutePoint, { seed, wander = 0.5, wades = false, step = 2.2 }: WalkOptions): RoutePoint[] {
  const out: RoutePoint[] = [{ x: a.x, z: a.z }];
  let { x, z } = a;
  let y = world.heightAt(x, z);
  let heading = Math.atan2(b.x - x, -(b.z - z));
  const limit = Math.ceil((Math.hypot(b.x - x, b.z - z) / step) * 1.7) + 4;
  for (let i = 0; i < limit; i++) {
    if (Math.hypot(b.x - x, b.z - z) < step * 1.2) {
      if (wades || !wetAt(world, b.x, b.z)) out.push({ x: b.x, z: b.z });
      break;
    }
    const goal = Math.atan2(b.x - x, -(b.z - z));
    let best = { cost: Infinity, x, y, z, heading };
    for (const t of TURNS) {
      const h = goal + t;
      const px = x + Math.sin(h) * step;
      const pz = z - Math.cos(h) * step;
      const turn = Math.atan2(Math.sin(h - heading), Math.cos(h - heading));
      let cost = t * t * 0.7 + turn * turn * 0.9 + wander * 2.6 * fbm(px * 0.06 + seed, pz * 0.06 - seed);
      // Looking at the ground costs far more than the rest, so hopeless turns are dropped first.
      if (cost > best.cost) continue;
      if (!wades && wetAt(world, px, pz)) cost += 60;
      const py = world.heightAt(px, pz);
      const slope = Math.abs(py - y) / step;
      cost += slope * 1.8 + (slope > 0.6 ? 8 : 0);
      if (cost < best.cost) best = { cost, x: px, y: py, z: pz, heading: h };
    }
    // Hemmed in by water: this is as far as it goes.
    if (best.cost >= 55) break;
    ({ x, y, z, heading } = best);
    out.push({ x, z });
  }
  return out;
}

/** Unit vector away from the stream, by finite difference. */
function away(world: TrackWorld, x: number, z: number, e: number): [number, number] {
  const gx = world.streamDistance(x + e, z) - world.streamDistance(x - e, z);
  const gz = world.streamDistance(x, z + e) - world.streamDistance(x, z - e);
  const g = Math.hypot(gx, gz) || 1;
  return [gx / g, gz / g];
}

/** Follows the stream's edge at a set distance from its middle, up or down the valley. */
export function followBank(world: TrackWorld, a: RoutePoint, length: number, down: boolean, distance: number, seed: number, step = 1.5): RoutePoint[] {
  const out: RoutePoint[] = [];
  let { x, z } = a;
  for (let i = 0; i <= length / step; i++) {
    const want = distance + Math.sin(i * 0.41 + seed) * 0.28 + Math.sin(i * 0.17 + seed * 2) * 0.22;
    let g: [number, number] = [0, 0];
    // Two corrections settle it on the line even on a bend.
    for (let k = 0; k < 2; k++) {
      g = away(world, x, z, 0.5);
      const pull = Math.max(-2, Math.min(2, want - world.streamDistance(x, z)));
      x += g[0] * pull;
      z += g[1] * pull;
    }
    if (Math.abs(x) > WORLD_HALF || Math.abs(z) > WORLD_HALF) break;
    if (!wetAt(world, x, z)) out.push({ x, z });
    else if (out.length > 3) break;
    // Along the bank: whichever tangent runs down the valley (+z), or up.
    const s = (g[0] > 0 ? 1 : -1) * (down ? 1 : -1);
    x += -g[1] * s * step;
    z += g[0] * s * step;
  }
  return out;
}

/** The nearest point beside the stream, or null when it is farther than `reach`. */
export function streamside(world: TrackWorld, p: RoutePoint, reach: number, distance = 2.7): RoutePoint | null {
  let { x, z } = p;
  if (world.streamDistance(x, z) > reach) return null;
  for (let i = 0; i < 8; i++) {
    const d = world.streamDistance(x, z);
    if (Math.abs(d - distance) < 0.3) break;
    const g = away(world, x, z, Math.max(0.5, Math.min(12, d * 0.3)));
    x += g[0] * (distance - d);
    z += g[1] * (distance - d);
  }
  return Math.abs(world.streamDistance(x, z) - distance) < 1.5 ? { x, z } : null;
}
