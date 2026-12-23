/**
 * Whether one thing can be seen from another through the woods: hills, trunks and foliage. Pure logic.
 * A handful of sight lines to different parts of the body are followed past each tree near them, so an animal
 * is hidden by a thick trunk or a spruce, half hidden by a sapling, and seen under a high crown.
 */

const SLICES = 12;

/** Where one kind of tree carries its leaves, for a tree at its modelled size. */
export interface CrownProfile {
  /** Metres. */
  height: number;
  /** Reach (m) of the foliage, and how much it hides per metre, in equal slices from the ground up. */
  radius: Float32Array;
  thickness: Float32Array;
}

/** Measures the crown of a modelled tree from its sprays. */
export function crownProfile(leaves: ReadonlyArray<{ p: readonly number[]; s: number }>, height: number): CrownProfile {
  const radius = new Float32Array(SLICES);
  const thickness = new Float32Array(SLICES);
  const reach: number[][] = Array.from({ length: SLICES }, () => []);
  const area = new Float32Array(SLICES);
  for (const { p, s } of leaves) {
    const i = Math.min(SLICES - 1, Math.max(0, Math.floor((p[1] / height) * SLICES)));
    reach[i].push(Math.hypot(p[0], p[2]) + s * 0.4);
    area[i] += s * s;
  }
  for (let i = 0; i < SLICES; i++) {
    if (!reach[i].length) continue;
    reach[i].sort((a, b) => a - b);
    radius[i] = reach[i][Math.floor(reach[i].length * 0.85)];
    // Half of each spray is gaps, and it lies at every angle to the view.
    thickness[i] = (area[i] * 0.25) / (Math.PI * radius[i] ** 2 * (height / SLICES));
  }
  return { height, radius, thickness };
}

/** A standing tree as the sight line meets it. */
export interface Screen {
  x: number;
  y: number;
  z: number;
  /** Size relative to the modelled tree. */
  scale: number;
  /** Trunk radius (m) at breast height. */
  trunk: number;
  crown: CrownProfile | null;
  /** 1 in full leaf – about 0.1 with bare twigs. */
  leaf: number;
}

interface Point {
  x: number;
  y: number;
  z: number;
}

/** How much of the light along one line is stopped by a tree: a depth of 1 leaves about a third of it. */
function depthThrough(eye: Point, to: Point, t: Screen, short: number): number {
  const dx = to.x - eye.x;
  const dz = to.z - eye.z;
  const flat2 = dx * dx + dz * dz;
  if (flat2 < 1e-6) return 0;
  const flat = Math.sqrt(flat2);
  const k = ((t.x - eye.x) * dx + (t.z - eye.z) * dz) / flat2;
  const miss = Math.hypot(eye.x + dx * k - t.x, eye.z + dz * k - t.z);
  const top = (t.crown?.height ?? 20) * t.scale;
  const heightAt = (at: number) => eye.y + (to.y - eye.y) * at - t.y;

  const h = heightAt(Math.min(1, Math.max(0, k)));
  if (h > -0.5 && h < top) {
    const trunk = t.trunk * Math.max(0.08, 1.04 - h / top);
    const half = trunk > miss ? Math.sqrt(trunk * trunk - miss * miss) / flat : -1;
    // A bird holding to the near side of a trunk, or the player leaning on one, is not behind it.
    if (half >= 0 && k - half > 0.15 / flat && k - half < 1 - short / flat) return 9;
  }
  const { crown } = t;
  if (!crown || t.leaf <= 0) return 0;
  // Step along the chord through the crown; it is widest where the line passes closest.
  const wide = crown.radius.reduce((a, b) => Math.max(a, b), 0) * t.scale;
  if (miss >= wide) return 0;
  const reach = Math.sqrt(wide * wide - miss * miss) / flat;
  const from = Math.max(0.3 / flat, k - reach);
  const until = Math.min(1 - short / flat, k + reach);
  if (until <= from) return 0;
  const steps = 5;
  const length = ((until - from) / steps) * Math.hypot(flat, to.y - eye.y);
  let depth = 0;
  for (let i = 0; i < steps; i++) {
    const at = from + ((i + 0.5) / steps) * (until - from);
    const up = heightAt(at) / top;
    if (up < 0 || up >= 1) continue;
    const s = Math.floor(up * SLICES);
    if (Math.hypot(eye.x + dx * at - t.x, eye.z + dz * at - t.z) < crown.radius[s] * t.scale) depth += (length * crown.thickness[s]) / t.scale;
  }
  return depth * t.leaf;
}

/** Parts of a body that are looked for: middle, sides, head and foot, in body radii across and up. */
const PARTS = [[0, 0], [-0.6, 0.1], [0.6, 0.1], [0.15, 0.6], [-0.15, -0.5]] as const;

/** Share of a body (0 – 1) that shows past the trees. */
export function shareSeen(eye: Point, body: Point & { radius: number }, trees: readonly Screen[]): number {
  const dx = body.x - eye.x;
  const dz = body.z - eye.z;
  const flat = Math.hypot(dx, dz) || 1;
  const short = Math.max(0.12, body.radius * 0.8);
  let seen = 0;
  const at = { x: 0, y: 0, z: 0 };
  for (const [across, up] of PARTS) {
    at.x = body.x - (dz / flat) * across * body.radius;
    at.z = body.z + (dx / flat) * across * body.radius;
    at.y = body.y + up * body.radius;
    let depth = 0;
    for (const t of trees) {
      depth += depthThrough(eye, at, t, short);
      if (depth > 4) break;
    }
    seen += Math.exp(-depth);
  }
  return seen / PARTS.length;
}

/** Below this share an animal is only a shape behind the leaves. */
export const ENOUGH = 0.34;

/** Distance (m) along a view at which trees close it off, or Infinity. `reach` is how far to follow it. */
export function firstScreen(eye: Point, dir: Point, reach: number, trees: readonly Screen[]): number {
  const flat = Math.hypot(dir.x, dir.z);
  if (flat < 1e-3) return Infinity;
  const near = trees
    .map((t) => ({ t, at: ((t.x - eye.x) * dir.x + (t.z - eye.z) * dir.z) / (flat * flat) }))
    .filter((o) => o.at > 0.3 && o.at < reach)
    .sort((a, b) => a.at - b.at);
  const end = { x: eye.x + dir.x * reach, y: eye.y + dir.y * reach, z: eye.z + dir.z * reach };
  let depth = 0;
  for (const { t, at } of near) {
    depth += depthThrough(eye, end, t, 0);
    if (depth > 1.1) return at;
  }
  return Infinity;
}
