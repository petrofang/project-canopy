import { clamp01, mixRgb, ramp, type Loft, type Paint, type V3 } from './MeshKit';

/** Where a point lies relative to one body part. */
export interface Nearest {
  /** Approximate signed distance: negative inside. */
  d: number;
  /** Station and angle on the part's surface. */
  t: number;
  a: number;
}

/** Distance query; past `limit` it may answer with a cheap lower bound. */
export type Field = (p: V3, limit?: number) => Nearest;

/**
 * Distance to a lofted part, treating it as the solid swept by its elliptical rings. Both sides of an animal
 * are alike, so queries on the right are folded onto the left.
 */
export function loftField(loft: Loft, steps = 2): Field {
  const n = loft.end * steps;
  // Per ring: centre z y, half-height vector z y, half width, x offset, plane normal z y.
  const S = 8;
  const g = new Float64Array((n + 1) * S);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i <= n; i++) {
    const [za, ya, zb, yb, w, x] = loft.station(i / steps);
    const ax = Math.abs(x);
    g.set([(za + zb) / 2, (ya + yb) / 2, (za - zb) / 2, (ya - yb) / 2, w, ax], i * S);
    lo[0] = Math.min(lo[0], ax - w);
    hi[0] = Math.max(hi[0], ax + w);
    lo[1] = Math.min(lo[1], ya, yb);
    hi[1] = Math.max(hi[1], ya, yb);
    lo[2] = Math.min(lo[2], za, zb);
    hi[2] = Math.max(hi[2], za, zb);
  }
  for (let i = 0; i <= n; i++) {
    const o = i * S;
    const a = Math.max(0, i - 1) * S;
    const b = Math.min(n, i + 1) * S;
    const h = Math.hypot(g[o + 2], g[o + 3]) || 1e-5;
    let nz = g[o + 3] / h;
    let ny = -g[o + 2] / h;
    if (nz * (g[b] - g[a]) + ny * (g[b + 1] - g[a + 1]) < 0) {
      nz = -nz;
      ny = -ny;
    }
    g[o + 6] = nz;
    g[o + 7] = ny;
  }
  return ([px, y, z], limit = Infinity) => {
    const x = Math.abs(px);
    const bx = Math.max(lo[0] - x, 0, x - hi[0]);
    const by = Math.max(lo[1] - y, 0, y - hi[1]);
    const bz = Math.max(lo[2] - z, 0, z - hi[2]);
    const box = Math.sqrt(bx * bx + by * by + bz * bz);
    if (box > limit) return { d: box, t: 0, a: Math.PI / 2 };
    let d = Infinity;
    let t = 0;
    let up = 0;
    let out = 1;
    let prev = 0;
    for (let i = 0; i <= n; i++) {
      const o = i * S;
      const s = (z - g[o]) * g[o + 6] + (y - g[o + 1]) * g[o + 7];
      if (i && prev >= 0 && s <= 0) {
        // Between two rings: measure against the ellipse interpolated at this point.
        const f = prev / (prev - s || 1);
        const q = o - S;
        const cz = g[q] + (g[o] - g[q]) * f;
        const cy = g[q + 1] + (g[o + 1] - g[q + 1]) * f;
        const hz = g[q + 2] + (g[o + 2] - g[q + 2]) * f;
        const hy = g[q + 3] + (g[o + 3] - g[q + 3]) * f;
        const w = g[q + 4] + (g[o + 4] - g[q + 4]) * f;
        const h = Math.sqrt(hz * hz + hy * hy) || 1e-5;
        const u = ((z - cz) * hz + (y - cy) * hy) / h;
        const v = x - g[q + 5] - (g[o + 5] - g[q + 5]) * f;
        const e = Math.sqrt((u / h) ** 2 + (v / w) ** 2);
        const c = e < 1e-4 ? -Math.min(h, w) : Math.sqrt(u * u + v * v) * (1 - 1 / e);
        if (c < d) {
          d = c;
          t = (i - 1 + f) / steps;
          up = u / h;
          out = v / w;
        }
      }
      prev = s;
      if (i === 0 || i === n) {
        // Rounded ends.
        const r = Math.min(Math.hypot(g[o + 2], g[o + 3]), g[o + 4]);
        const c = Math.hypot(x - g[o + 5], y - g[o + 1], z - g[o]) - r;
        if (c < d) {
          d = c;
          t = i / steps;
          up = 0;
          out = 1;
        }
      }
    }
    return { d, t, a: Math.atan2(out, up) };
  };
}

/** A muscle, ruff or cheek: an ellipsoid melted into the body, mirrored on both sides. */
export interface Mound {
  c: V3;
  r: V3;
  /** Blend width. */
  k: number;
}

const moundDistance = (m: Mound, p: V3): number => {
  const dx = Math.abs(p[0]) - m.c[0];
  const dy = p[1] - m.c[1];
  const dz = p[2] - m.c[2];
  const q = Math.hypot(dx / m.r[0], dy / m.r[1], dz / m.r[2]);
  return q < 1e-4 ? -Math.min(...m.r) : Math.hypot(dx, dy, dz) * (1 - 1 / q);
};

const softMin = (a: number, b: number, k: number): number => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

export interface Part {
  field: Field;
  k: number;
}

/** The whole animal as one soft solid: trunk, limbs, tail and mounds flowing into each other. */
export class Flesh {
  readonly trunk: Field;
  readonly parts: readonly Part[];
  private readonly mounds: readonly Mound[];

  constructor(trunk: Field, parts: readonly Part[], mounds: readonly Mound[]) {
    this.trunk = trunk;
    this.parts = parts;
    this.mounds = mounds;
  }

  distance(p: V3): number {
    let d = this.trunk(p).d;
    for (const m of this.mounds) d = softMin(d, moundDistance(m, p), m.k);
    // A part farther off than its fillet cannot pull on the skin.
    for (const part of this.parts) d = softMin(d, part.field(p, d + part.k).d, part.k);
    return d;
  }

  /** Four-sample gradient on a small tetrahedron. */
  gradient([x, y, z]: V3, e: number): V3 {
    const a = this.distance([x + e, y - e, z - e]);
    const b = this.distance([x - e, y - e, z + e]);
    const c = this.distance([x - e, y + e, z - e]);
    const d = this.distance([x + e, y + e, z + e]);
    const g: V3 = [a - b - c + d, c + d - a - b, b + d - a - c];
    const l = Math.hypot(g[0], g[1], g[2]) || 1;
    return [g[0] / l, g[1] / l, g[2] / l];
  }

  private readonly settled = new Map<string, { p: V3; n: V3; moved: number }>();

  /** Slides a point that lies on one part out to the common skin; returns it with the skin's normal. */
  settle(p: V3, own: number, e: number): { p: V3; n: V3; moved: number } {
    // Left and right mirror each other, so each pair of points is solved once.
    const s = p[0] < 0 ? -1 : 1;
    const key = `${Math.round((p[0] * s) / e / 0.01)},${Math.round(p[1] / e / 0.01)},${Math.round(p[2] / e / 0.01)}`;
    let fit = this.settled.get(key);
    if (!fit) {
      const start: V3 = [p[0] * s, p[1], p[2]];
      let q = start;
      const miss = this.distance(q) - own;
      let n = this.gradient(q, e);
      if (Math.abs(miss) > e * 0.05) {
        let step = miss;
        for (let i = 0; i < 4 && Math.abs(step) > e * 0.05; i++) {
          q = [q[0] - n[0] * step, q[1] - n[1] * step, q[2] - n[2] * step];
          step = this.distance(q) - own;
        }
        n = this.gradient(q, e);
      }
      fit = { p: q, n, moved: Math.hypot(q[0] - start[0], q[1] - start[1], q[2] - start[2]) };
      this.settled.set(key, fit);
    }
    return { p: [fit.p[0] * s, fit.p[1], fit.p[2]], n: [fit.n[0] * s, fit.n[1], fit.n[2]], moved: fit.moved };
  }
}

/** Fades the trunk's coat `a` into a limb's coat `b`, keeping the trunk's marking edge where it was. */
export function mixPaint(a: Paint, b: Paint, t: number): Paint {
  const k = clamp01(t);
  if (k <= 0) return a;
  const num = (u = 0, v = 0) => u + (v - u) * k;
  const flat = (p: Paint) => (p.m ? mixRgb(p.c, p.m, ramp(-0.004, 0.004, p.d ?? -1)) : p.c);
  const c = mixRgb(flat(a), flat(b), k);
  // Both sides of the edge keep their sign of `d`; otherwise a thread of base colour shows along the join.
  const marked = (a.d ?? -1) > 0;
  return { c, m: a.m ? (marked ? c : a.m) : undefined, d: a.d, gloss: num(a.gloss, b.gloss), grain: num(a.grain, b.grain), bars: num(a.bars, b.bars), streaks: num(a.streaks, b.streaks), spots: num(a.spots, b.spots) };
}
