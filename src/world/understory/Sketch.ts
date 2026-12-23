import * as THREE from 'three/webgpu';

export type Point = [number, number, number];
export type Detail = 'near' | 'far';
/** Colour across a leaf: `t` runs base to tip, `u` from −1 (left edge) to 1 (right edge). */
export type Paint = (t: number, u: number) => THREE.Color;

const UP = new THREE.Vector3(0, 1, 0);

/** Half-width of a leaf along its length, as a fraction of its greatest half-width. */
export const OUTLINES = {
  oval: (t: number) => Math.sin(Math.PI * t ** 0.86) ** 0.75,
  /** Broadest below the middle, drawn out to a point. */
  ovate: (t: number) => Math.sin(Math.PI * t ** 0.62) ** 0.85,
  /** Broadest above the middle. */
  obovate: (t: number) => Math.sin(Math.PI * t ** 1.5) ** 0.7,
  /** Trillium: wide, almost diamond-shaped. */
  rhombic: (t: number) => (t < 0.38 ? (t / 0.38) ** 0.8 : ((1 - t) / 0.62) ** 0.85),
  lance: (t: number) => Math.sin(Math.PI * t ** 0.62),
  strap: (t: number) => Math.min(1, 0.45 + t * 2.5) * (1 - t ** 5) ** 0.8,
  round: (t: number) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)),
  heart: (t: number) => (t < 0.22 ? 0.62 + t * 1.7 : ((1 - t) / 0.78) ** 0.72),
  /** Shamrock leaflet: widens all the way to a notched end. */
  obcordate: (t: number) => t ** 0.7 * (t > 0.9 ? 0.66 : 1),
  needle: (t: number) => 1 - t,
} satisfies Record<string, (t: number) => number>;
export type Outline = keyof typeof OUTLINES;

export interface LeafStyle {
  outline?: Outline;
  /** 1 draws a two-triangle kite. */
  segments?: number;
  /** Columns in each half; 2 shows raised, parallel veins. */
  ribs?: 1 | 2;
  /** Angle (rad) each half is raised from flat. */
  fold?: number;
  /** Total downward bend (rad) from base to tip; negative curls upward. */
  arch?: number;
  /** Edge ripple, as a fraction of the half-width. */
  wave?: number;
  /** Depth of alternate marginal teeth, 0 – 1. */
  teeth?: number;
  vein?: THREE.Color;
  edge?: THREE.Color;
  /** Darkens every other row, reading as side veins. */
  stripes?: number;
  paint?: Paint;
  /** How far normals lean toward the soft direction, 0 – 1. */
  soft?: number;
}

export const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
export const tone = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
export const hex = (c: string | number) => new THREE.Color(c);

/** Placement of a leaf or branch: grows along +Z, turned by `yaw` and raised by `pitch`. */
export function frame(p: Point, yaw = 0, pitch = 0, roll = 0, scale = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw, roll, 'YXZ')),
    new THREE.Vector3(scale, scale, scale),
  );
}

/** Placement of a flower or cap: opens along +Y, tipped by `tilt` from upright toward `yaw`. */
export function facing(p: Point, yaw = 0, tilt = 0, scale = 1): THREE.Matrix4 {
  return frame(p, yaw, -tilt, 0, scale);
}

/** Accumulates one plant's triangles. In far detail every primitive collapses to a few triangles. */
export class Sketch {
  readonly far: boolean;
  /** Soft-light direction for leaf normals: up for ground plants, outward on a trunk. */
  readonly light = UP.clone();
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private base = new THREE.Matrix4();
  private state: number;
  private readonly v = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();

  constructor(detail: Detail, seed: number) {
    this.far = detail === 'far';
    this.state = seed >>> 0;
  }

  /** Deterministic random number in [a, b). */
  rand(a = 0, b = 1): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a);
  }

  pick<T>(near: T, far: T): T {
    return this.far ? far : near;
  }

  /** Slight natural variation of a colour. */
  vary(c: THREE.Color, amount = 0.12): THREE.Color {
    const k = 1 + this.rand(-amount, amount);
    return new THREE.Color(c.r * k * (1 + this.rand(-amount, amount) * 0.4), c.g * k, c.b * k * (1 + this.rand(-amount, amount) * 0.4));
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  /** Draws `fn` as one member of a group, moved by `m`. */
  within(m: THREE.Matrix4, fn: () => void): void {
    const outer = this.base;
    this.base = outer.clone().multiply(m);
    fn();
    this.base = outer;
  }

  private vertex(m: THREE.Matrix4, x: number, y: number, z: number, c: THREE.Color): number {
    this.v.set(x, y, z).applyMatrix4(m);
    this.pos.push(this.v.x, this.v.y, this.v.z);
    this.nrm.push(0, 0, 0);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }

  private tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** Smooth normals over one primitive, leaning toward the light direction by `soft`. */
  private seal(firstVertex: number, firstIndex: number, soft: number): void {
    const { pos, nrm, idx } = this;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = firstIndex; i < idx.length; i += 3) {
      a.fromArray(pos, idx[i] * 3);
      b.fromArray(pos, idx[i + 1] * 3).sub(a);
      c.fromArray(pos, idx[i + 2] * 3).sub(a);
      b.cross(c);
      for (let k = 0; k < 3; k++) {
        const o = idx[i + k] * 3;
        nrm[o] += b.x;
        nrm[o + 1] += b.y;
        nrm[o + 2] += b.z;
      }
    }
    for (let i = firstVertex; i < pos.length / 3; i++) {
      a.fromArray(nrm, i * 3).normalize();
      // Thin leaves glow from either side, so light them on whichever face the sky sees.
      if (soft > 0) {
        if (a.dot(this.light) < 0) a.negate();
        a.lerp(this.light, soft).normalize();
      }
      if (a.lengthSq() < 0.5) a.copy(this.light);
      a.toArray(nrm, i * 3);
    }
  }

  leaf(at: THREE.Matrix4, length: number, width: number, color: THREE.Color, style: LeafStyle = {}): void {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    const m = this.m.multiplyMatrices(this.base, at);
    const outline = OUTLINES[style.outline ?? 'oval'];
    const heart = style.outline === 'heart';
    const notched = style.outline === 'obcordate';
    const ribs = this.far ? 1 : (style.ribs ?? 1);
    const segments = this.far ? 1 : (style.segments ?? 4);
    const fold = style.fold ?? 0.2;
    const arch = style.arch ?? 0.4;
    const vein = style.vein ?? color;
    const edge = style.edge ?? color;
    const half = width / 2;
    const c = new THREE.Color();
    const paint = (t: number, u: number, row: number) => {
      if (style.paint) return c.copy(style.paint(t, u));
      c.copy(vein).lerp(edge, Math.abs(u));
      if (style.stripes && !this.far && row % 2) c.multiplyScalar(1 - style.stripes * (0.4 + Math.abs(u) * 0.6));
      return c;
    };

    if (segments === 1) {
      // A folded kite, broadest where the real leaf is.
      let wide = 0.3;
      for (let t = 0.1; t < 1; t += 0.1) if (outline(t) > outline(wide)) wide = t;
      const [cy, sy] = [Math.cos(fold), Math.sin(fold)];
      const drop = (t: number) => -length * arch * 0.5 * t * t;
      const b = this.vertex(m, 0, 0, 0, paint(0.1, 0.4, 0));
      const l = this.vertex(m, -half * cy, half * sy + drop(wide), length * wide, paint(wide, -0.7, 0));
      const r = this.vertex(m, half * cy, half * sy + drop(wide), length * wide, paint(wide, 0.7, 0));
      const e = this.vertex(m, 0, drop(1), length * (1 - Math.min(0.3, Math.abs(arch) * 0.12)), paint(0.95, 0.4, 0));
      this.tri(b, l, r);
      this.tri(l, e, r);
      this.seal(v0, i0, style.soft ?? 0.45);
      return;
    }

    let y = 0;
    let z = 0;
    let prev: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      if (i > 0) {
        const angle = arch * (t - 0.5 / segments) - arch * 0.15;
        y -= (Math.sin(angle) * length) / segments;
        z += (Math.cos(angle) * length) / segments;
      }
      let hw = half * outline(t);
      if (style.teeth && i % 2 === 0 && i < segments) hw *= 1 - style.teeth;
      const row: number[] = [];
      if (hw < half * 0.03) row.push(this.vertex(m, 0, y, z, paint(t, 0, i)));
      else {
        for (let j = -ribs; j <= ribs; j++) {
          const u = j / ribs;
          const x = u * hw;
          // Heart-shaped bases fall back past the stalk in two rounded lobes; notched tips pull in.
          const lobe = ribs === 2 ? [0, 0.34, 0.2][Math.abs(j)] : Math.abs(u) * 0.27;
          const back = heart ? (1 - t) ** 3 * lobe * length : notched && i === segments && j === 0 ? length * 0.36 : 0;
          const ripple = style.wave ? Math.sin(i * 2.2 + (u > 0 ? 1.3 : 0)) * style.wave * hw * Math.abs(u) : 0;
          const corrugate = ribs === 2 && Math.abs(j) === 1 ? hw * 0.07 : 0;
          row.push(this.vertex(m, x * Math.cos(fold), y + Math.abs(x) * Math.sin(fold) + ripple + corrugate, z - back, paint(t, u, i)));
        }
      }
      if (i > 0) this.stitch(prev, row);
      prev = row;
    }
    this.seal(v0, i0, style.soft ?? 0.45);
  }

  /** Joins two rows of vertices, either of which may be a single point. */
  private stitch(a: number[], b: number[]): void {
    if (a.length === 1 && b.length === 1) return;
    if (a.length === 1) for (let j = 0; j + 1 < b.length; j++) this.tri(a[0], b[j], b[j + 1]);
    else if (b.length === 1) for (let j = 0; j + 1 < a.length; j++) this.tri(a[j], b[0], a[j + 1]);
    else {
      for (let j = 0; j + 1 < a.length; j++) {
        this.tri(a[j], b[j], a[j + 1]);
        this.tri(a[j + 1], b[j], b[j + 1]);
      }
    }
  }

  /**
   * Flat shape around a centre point given as [angle, radius] pairs (angle 0 is +Z, away from the
   * stalk), such as a lobed leaf or a lichen disc.
   */
  fan(
    at: THREE.Matrix4,
    outline: Array<[number, number]>,
    center: THREE.Color,
    rim: THREE.Color | ((i: number) => THREE.Color),
    opts: { cup?: number; closed?: boolean; soft?: number; lift?: (i: number) => number } = {},
  ): void {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    const m = this.m.multiplyMatrices(this.base, at);
    const hub = this.vertex(m, 0, 0, 0, center);
    const ring = outline.map(([a, r], i) => this.vertex(m, Math.sin(a) * r, (opts.cup ?? 0) * r + (opts.lift?.(i) ?? 0), Math.cos(a) * r, typeof rim === 'function' ? rim(i) : rim));
    for (let i = 0; i + 1 < ring.length; i++) this.tri(hub, ring[i], ring[i + 1]);
    if (opts.closed) this.tri(hub, ring[ring.length - 1], ring[0]);
    this.seal(v0, i0, opts.soft ?? 0.45);
  }

  /** Stem, stalk or twig along a path. */
  tube(points: Point[], radii: number | [number, number], color: THREE.Color, tip = color, sides = 4): void {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    const [r0, r1] = typeof radii === 'number' ? [radii, radii] : radii;
    if (this.far) {
      if (points.length > 2) points = [points[0], points[points.length - 1]];
      sides = 2;
    }
    const n = points.length;
    const dir = new THREE.Vector3();
    const side = new THREE.Vector3();
    const other = new THREE.Vector3();
    const p = points.map((q) => new THREE.Vector3(...q));
    const rings: number[][] = [];
    for (let i = 0; i < n; i++) {
      dir.subVectors(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)]).normalize();
      side.set(dir.z, 0, -dir.x);
      if (side.lengthSq() < 0.02) side.set(1, 0, 0.35);
      side.addScaledVector(dir, -side.dot(dir)).normalize();
      other.crossVectors(dir, side);
      const t = i / (n - 1);
      const r = r0 + (r1 - r0) * t;
      const c = mix(color, tip, t);
      const ring: number[] = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        ring.push(this.vertex(this.base, p[i].x + side.x * x + other.x * y, p[i].y + side.y * x + other.y * y, p[i].z + side.z * x + other.z * y, c));
      }
      rings.push(ring);
    }
    const wrap = sides === 2 ? 1 : sides;
    for (let i = 0; i + 1 < n; i++) {
      for (let k = 0; k < wrap; k++) {
        const k1 = (k + 1) % sides;
        this.tri(rings[i][k], rings[i][k1], rings[i + 1][k]);
        this.tri(rings[i + 1][k], rings[i][k1], rings[i + 1][k1]);
      }
    }
    this.seal(v0, i0, sides === 2 ? 0.6 : 0.35);
  }

  /** Berry, bud or bead: `round` −1 has 6 faces, 0 has 8 and 1 has 20. */
  blob(at: THREE.Matrix4, rx: number, ry: number, rz: number, color: THREE.Color, round: -1 | 0 | 1 = 0, under = tone(color, 0.6)): void {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    const m = this.m.multiplyMatrices(this.base, at);
    const rows: Array<[number, number, number]> = this.far || round < 0
      ? [[0, 1, 3]]
      : round > 0
        ? [[0.45, 0.87, 5], [-0.45, 0.87, 5]]
        : [[0, 1, 4]];
    const c = new THREE.Color();
    let prev = [this.vertex(m, 0, ry, 0, color)];
    for (const [y, r, n] of [...rows, [-1, 0, 1] as [number, number, number]]) {
      const ring: number[] = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        ring.push(this.vertex(m, Math.sin(a) * r * rx, y * ry, Math.cos(a) * r * rz, c.copy(under).lerp(color, Math.min(1, (y + 1) * 0.6 + 0.1))));
      }
      this.ringStitch(prev, ring);
      prev = ring;
    }
    this.seal(v0, i0, 0);
  }

  private ringStitch(a: number[], b: number[]): void {
    const n = Math.max(a.length, b.length);
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      if (a.length === 1) this.tri(a[0], b[k], b[k1]);
      else if (b.length === 1) this.tri(a[k], b[0], a[k1]);
      else {
        this.tri(a[k], b[k], a[k1]);
        this.tri(a[k1], b[k], b[k1]);
      }
    }
  }

  /**
   * Turned shape (cap, bell, cup) from [radius, height] pairs listed top to bottom. `arc` below 2π
   * leaves it open at the back, as for a shelf on a trunk. `warp` scales each radius.
   */
  lathe(
    at: THREE.Matrix4,
    profile: Array<[number, number]>,
    sides: number,
    color: (row: number, k: number) => THREE.Color,
    opts: { arc?: number; warp?: (row: number, k: number) => number; lift?: (row: number, k: number) => number; soft?: number } = {},
  ): void {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    const m = this.m.multiplyMatrices(this.base, at);
    const arc = opts.arc ?? Math.PI * 2;
    const open = arc < Math.PI * 2;
    if (this.far) sides = Math.min(sides, open ? 4 : 5);
    const count = open ? sides + 1 : sides;
    let prev: number[] = [];
    profile.forEach(([r, y], row) => {
      const ring: number[] = [];
      if (r === 0) ring.push(this.vertex(m, 0, y, 0, color(row, 0)));
      else {
        for (let k = 0; k < count; k++) {
          const a = (k / sides) * arc - (open ? arc / 2 : 0);
          const rr = r * (opts.warp?.(row, k) ?? 1);
          ring.push(this.vertex(m, Math.sin(a) * rr, y + (opts.lift?.(row, k) ?? 0), Math.cos(a) * rr, color(row, k)));
        }
      }
      if (prev.length) {
        if (open) this.stitch(prev, ring);
        else this.ringStitch(prev, ring);
      }
      prev = ring;
    });
    this.seal(v0, i0, opts.soft ?? 0);
  }

  /** Rows of points joined into a surface (pitchers, slippers, moss mounds). */
  surface(at: THREE.Matrix4, rows: Point[][], color: (row: number, k: number) => THREE.Color, closed: boolean, soft = 0): void {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    const m = this.m.multiplyMatrices(this.base, at);
    let prev: number[] = [];
    rows.forEach((row, i) => {
      const ring = row.map((p, k) => this.vertex(m, p[0], p[1], p[2], color(i, k)));
      if (prev.length) {
        if (closed) this.ringStitch(prev, ring);
        else this.stitch(prev, ring);
      }
      prev = ring;
    });
    this.seal(v0, i0, soft);
  }

  /** Single pointed triangle: a hair, needle or moss leaf. */
  spine(at: THREE.Matrix4, length: number, width: number, color: THREE.Color, tip = color, soft = 0.5): void {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    const m = this.m.multiplyMatrices(this.base, at);
    this.tri(this.vertex(m, -width / 2, 0, 0, color), this.vertex(m, 0, 0, length, tip), this.vertex(m, width / 2, 0, 0, color));
    this.seal(v0, i0, soft);
  }

  /** Finished geometry, standing on y = 0 and shaded darker toward the ground. */
  finish(depth = 0.45): THREE.BufferGeometry {
    const { pos, col } = this;
    let top = 0.001;
    let bottom = Infinity;
    for (let i = 1; i < pos.length; i += 3) {
      top = Math.max(top, pos[i]);
      bottom = Math.min(bottom, pos[i]);
    }
    for (let i = 0; i < pos.length; i += 3) {
      pos[i + 1] = Math.max(0, pos[i + 1] - (bottom > 0 ? bottom : 0));
      const t = Math.min(1, pos[i + 1] / (top * 0.55));
      const k = 1 - depth * (1 - t) * (1 - t);
      // Shade under trees is lit by blue sky; a warm bias keeps greens green and whites white.
      col[i] *= k * 1.22;
      col[i + 1] *= k * 1.08;
      col[i + 2] *= k * 0.78;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
