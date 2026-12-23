import type { LeafSite, TreeNode, TreeSkeleton, Vec3 } from './TreeGrower';

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a·x + b·y + c·z for vectors x, y, z. */
export const blend = (a: number, x: Vec3, b: number, y: Vec3, c = 0, z: Vec3 = x): Vec3 => [
  a * x[0] + b * y[0] + c * z[0],
  a * x[1] + b * y[1] + c * z[1],
  a * x[2] + b * y[2] + c * z[2],
];
export const along = (p: Vec3, d: Vec3, l: number): Vec3 => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];

/** A horizontal direction square to `d`. */
export function sideways(d: Vec3): Vec3 {
  const l = Math.hypot(d[0], d[2]);
  return l < 1e-3 ? [1, 0, 0] : [-d[2] / l, 0, d[0] / l];
}

/** A place foliage could grow, before thinning to the tree's spray count. */
export interface Shoot {
  node: number;
  p: Vec3;
  d: Vec3;
  f: Vec3;
  m: number;
  size: number;
}

/** Wood under construction: nodes are always appended after their parent. */
export class Wood {
  readonly nodes: TreeNode[] = [{ p: [0, 0, 0], parent: -1, r: 0, alive: true }];
  readonly shoots: Shoot[] = [];

  add(p: Vec3, parent: number): number {
    this.nodes.push({ p, parent, r: 0, alive: true });
    return this.nodes.length - 1;
  }

  at(i: number): Vec3 {
    return this.nodes[i].p;
  }

  /**
   * Thins the possible shoots evenly to `count` sprays, sizes the wood by the foliage it feeds
   * (da Vinci's rule: a branch's cross-section matches the sum of those it carries), and returns
   * the finished skeleton.
   */
  finish(opts: { count: number; trunkRadius: number; exponent: number; twig: number; height: number; crownRadius: number; crownBase: number; onTrunk: Uint8Array | null; trunkCount: number }): TreeSkeleton {
    const { nodes, shoots } = this;
    const step = Math.max(1, shoots.length / Math.max(1, opts.count));
    // Fewer shoots than wanted: enlarge them slightly so the crown is still covered.
    const grow = Math.min(1.25, Math.sqrt(Math.max(1, opts.count / Math.max(1, shoots.length))));
    const leaves: LeafSite[] = [];
    const load = new Float64Array(nodes.length).fill(0.12);
    for (let k = 0; k < shoots.length; k += step) {
      const s = shoots[Math.floor(k)];
      leaves.push({ p: s.p, d: s.d, f: s.f, s: s.size * grow, m: s.m });
      load[s.node] += 1;
    }
    for (let i = nodes.length - 1; i > 0; i--) load[nodes[i].parent] += load[i];
    // The root feeds everything; the trunk's own radius is set at the foot of the crown.
    const whole = load[0] / Math.max(1, opts.trunkCount);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const share = Math.pow(Math.min(1, load[i] / whole), 1 / opts.exponent);
      // Boles taper steadily even where they carry no branches.
      const bole = opts.onTrunk?.[i] ? 1 + 0.28 * clamp01(1 - n.p[1] / Math.max(0.1, opts.crownBase)) : 1;
      n.r = Math.max(opts.twig, opts.trunkRadius * share * bole);
    }
    return { nodes, leaves, height: opts.height, crownRadius: opts.crownRadius };
  }
}
