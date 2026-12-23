import * as THREE from 'three/webgpu';

/**
 * A small modelling kit for anatomically profiled, skinned animals. Bodies are lofted through rings given by
 * their dorsal and ventral outline in side view, so a species is described the way a field guide draws it.
 * Everything lands in one skinned mesh per animal, painted per vertex.
 *
 * Modelling space: +Z forward, +Y up, +X the animal's left, feet at y = 0.
 */

export type Rgb = readonly [number, number, number];
export type V3 = [number, number, number];

const scratch = new THREE.Color();

/** sRGB hex to linear components. */
export function rgb(hex: number | string): Rgb {
  scratch.set(hex as THREE.ColorRepresentation);
  return [scratch.r, scratch.g, scratch.b];
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

export const shade = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Smooth 0 – 1 ramp between two edges (either order). */
export const ramp = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Surface colour at a vertex: a soft base plus one crisp-edged marking, and fine pattern strengths. */
export interface Paint {
  c: Rgb;
  /** Marking colour, shown where `d` > 0. `d` is a signed distance, so edges stay sharp on coarse meshes. */
  m?: Rgb;
  d?: number;
  /** 0 matt – 1 wet eye. Negative values are fur: matt, with that much soft sheen on guard hairs at grazing light. */
  gloss?: number;
  /** Fine hair or feather texture. */
  grain?: number;
  /** Procedural fine patterns; positive darkens, negative lightens. */
  bars?: number;
  streaks?: number;
  spots?: number;
}

export interface SurfacePoint {
  /** Position along the loft in station units. */
  t: number;
  /** 0 along the back – 1 along the belly. */
  s: number;
  /** +1 left, −1 right, 0 on the midline. */
  side: number;
  x: number;
  y: number;
  z: number;
}

/** What blending one part into its neighbours changes about a vertex. */
export interface Adjusted {
  p?: V3;
  paint?: Paint;
  w?: Weights;
  /** Shading normal and how far (0 – 1) it replaces the mesh normal. */
  n?: V3;
  nw?: number;
}

export type PaintFn = (p: SurfacePoint) => Paint;
export type SheetPaint = (u: number, v: number, p: V3) => Paint;
export type Weights = Array<[string, number]>;

/** Ring outline: dorsal point (z, y), ventral point (z, y), half width, optional x offset of the centre. */
export type Station = readonly number[];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export class Loft {
  readonly st: readonly Station[];
  readonly bones: ReadonlyArray<string | Weights>;

  /** `bones` names the bone (or blend of bones) that carries each station. */
  constructor(st: readonly Station[], bones: string | ReadonlyArray<string | Weights>) {
    this.st = st;
    this.bones = typeof bones === 'string' ? st.map(() => bones) : bones;
    if (this.bones.length !== st.length) throw new Error(`Loft has ${st.length} stations but ${this.bones.length} bones`);
  }

  get end(): number {
    return this.st.length - 1;
  }

  station(t: number): number[] {
    const n = this.st.length;
    const i = Math.min(n - 2, Math.max(0, Math.floor(t)));
    const f = Math.min(1, Math.max(0, t - i));
    const p0 = this.st[Math.max(0, i - 1)];
    const p1 = this.st[i];
    const p2 = this.st[i + 1];
    const p3 = this.st[Math.min(n - 1, i + 2)];
    const out: number[] = [];
    for (let k = 0; k < 6; k++) {
      const a = p0[k] ?? 0;
      const b = p1[k] ?? 0;
      const c = p2[k] ?? 0;
      const d = p3[k] ?? 0;
      out.push(b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))));
    }
    out[4] = Math.max(1e-5, out[4]);
    return out;
  }

  /** Point at station `t` and angle `a` (0 = back, π = belly, positive on the animal's left), pushed out by `off`. */
  at(t: number, a: number, off = 0): V3 {
    const [za, ya, zb, yb, w, x0] = this.station(t);
    const cz = (za + zb) / 2;
    const cy = (ya + yb) / 2;
    const hz = (za - zb) / 2;
    const hy = (ya - yb) / 2;
    const h = Math.hypot(hz, hy) || 1e-5;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let nh = c / h;
    let nw = s / w;
    const l = Math.hypot(nh, nw) || 1;
    nh /= l;
    nw /= l;
    return [x0 + w * s + nw * off, cy + hy * c + (hy / h) * nh * off, cz + hz * c + (hz / h) * nh * off];
  }

  normal(t: number, a: number): V3 {
    const e = 0.02;
    const du = sub(this.at(Math.min(this.end, t + e), a), this.at(Math.max(0, t - e), a));
    const dv = sub(this.at(t, a + e), this.at(t, a - e));
    const n = unit(cross(du, dv));
    const out = sub(this.at(t, a, 0.01), this.at(t, a));
    return dot(n, out) < 0 ? [-n[0], -n[1], -n[2]] : n;
  }

  weights(t: number): Weights {
    const i = Math.min(this.st.length - 2, Math.max(0, Math.floor(t)));
    const f = Math.min(1, Math.max(0, t - i));
    const out = new Map<string, number>();
    for (const [b, k] of [[this.bones[i], 1 - f], [this.bones[i + 1], f]] as const) {
      for (const [name, w] of typeof b === 'string' ? ([[b, 1]] as Weights) : b) if (w * k > 1e-4) out.set(name, (out.get(name) ?? 0) + w * k);
    }
    return [...out].sort((p, q) => q[1] - p[1]).slice(0, 4);
  }

  /** Surface parameters of the left-side point that projects to (z, y) in side view. */
  find(z: number, y: number, tMin = 0, tMax = this.end): { t: number; a: number } {
    let best = { t: tMin, a: Math.PI / 2 };
    let bd = Infinity;
    const search = (t0: number, t1: number, a0: number, a1: number, n: number) => {
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n; j++) {
          const t = t0 + ((t1 - t0) * i) / n;
          const a = a0 + ((a1 - a0) * j) / n;
          const p = this.at(t, a);
          const d = (p[2] - z) ** 2 + (p[1] - y) ** 2;
          if (d < bd) {
            bd = d;
            best = { t, a };
          }
        }
      }
    };
    search(tMin, tMax, 0.02, Math.PI - 0.02, 40);
    const dt = (tMax - tMin) / 40;
    search(Math.max(tMin, best.t - dt), Math.min(tMax, best.t + dt), Math.max(0.02, best.a - 0.08), Math.min(Math.PI - 0.02, best.a + 0.08), 12);
    return best;
  }
}

/** Round limb along any 3D path, for sprawling legs that leave the side plane. */
export class Rod extends Loft {
  private readonly pts: ReadonlyArray<readonly [number, number, number, number]>;

  constructor(pts: ReadonlyArray<readonly [number, number, number, number]>, bones: string | readonly string[]) {
    super(pts.map((p) => [p[2], p[1], p[2], p[1], p[3], p[0]]), bones);
    this.pts = pts;
  }

  override at(t: number, a: number, off = 0): V3 {
    const s = this.station(t);
    const i = Math.min(this.end - 1, Math.max(0, Math.floor(t)));
    const f = Math.min(1, Math.max(0, t - i));
    const seg = (j: number): V3 => {
      const c = Math.min(this.end - 1, Math.max(0, j));
      return unit(sub(this.pts[c + 1].slice(0, 3) as V3, this.pts[c].slice(0, 3) as V3));
    };
    // Tangent bends smoothly through each joint.
    const [d0, d1, d2] = [seg(i - 1), seg(i), seg(i + 1)];
    const w0 = (1 - f) / 2;
    const w2 = f / 2;
    const d = unit([0, 1, 2].map((k) => d0[k] * w0 + d1[k] * (1 - w0 - w2) + d2[k] * w2) as V3);
    const side = unit(cross(d, Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [0, 0, 1]));
    const up = cross(side, d);
    const r = s[4] + off;
    const c = Math.cos(a) * r;
    const e = Math.sin(a) * r;
    return [s[5] + up[0] * c + side[0] * e, s[1] + up[1] * c + side[1] * e, s[0] + up[2] * c + side[2] * e];
  }
}

/** A chain of round-ish sections: [x, y, z, radius in the side plane, half width]. */
export type TubePoint = readonly [number, number, number, number, number?];

/** Turns a limb centre line into loft stations; the front or upper edge becomes the "back" of the loft. */
export function tubeStations(points: readonly TubePoint[]): Station[] {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const l = Math.hypot(dy, dz) || 1;
    const ny = dz / l;
    const nz = -dy / l;
    return [p[2] + nz * p[3], p[1] + ny * p[3], p[2] - nz * p[3], p[1] - ny * p[3], p[4] ?? p[3], p[0]];
  });
}

interface BoneDef {
  name: string;
  parent: number;
  world: THREE.Matrix4;
}

/** A finished, shareable animal: geometry, bind pose and triangle count. */
export interface BuiltModel {
  geometry: THREE.BufferGeometry;
  /** Glassy parts (insect wings, webs), drawn with the translucent material; same skeleton. */
  glass: THREE.BufferGeometry | null;
  bones: BoneDef[];
  inverses: THREE.Matrix4[];
  triangles: number;
  size: number;
  /** Metres per modelling unit. */
  unit: number;
}

/** Every skeleton is padded to this many bones so all species share one compiled shader. */
export const BONE_COUNT = 24;

export class MeshKit {
  /** Metres per modelling unit. */
  readonly scale: number;
  /** Length (modelling units) covered by one repeat of the fine hair and feather texture. */
  tile: number;
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uvs: number[] = [];
  private readonly paintA: number[] = [];
  private readonly paintB: number[] = [];
  private readonly pattern: number[] = [];
  private readonly skinI: number[] = [];
  private readonly skinW: number[] = [];
  private readonly idx: number[] = [];
  private readonly bones: BoneDef[] = [];
  private glassKit: MeshKit | null = null;

  constructor(scale: number, tile: number) {
    this.scale = scale;
    this.tile = tile;
  }

  /** Adds a bone at an absolute modelling position; `pitch` tilts its rest axes (radians, nose down positive). */
  bone(name: string, parent: string | null, x: number, y: number, z: number, pitch = 0): void {
    const world = new THREE.Matrix4().makeRotationX(pitch).setPosition(x * this.scale, y * this.scale, z * this.scale);
    this.bones.push({ name, parent: parent === null ? -1 : this.boneIndex(parent), world });
  }

  private boneIndex(name: string): number {
    const i = this.bones.findIndex((b) => b.name === name);
    if (i < 0) throw new Error(`Unknown bone ${name}`);
    return i;
  }

  /** Collects translucent geometry (wings, webs) bound to the same skeleton. */
  get glass(): MeshKit {
    if (!this.glassKit) {
      this.glassKit = new MeshKit(this.scale, this.tile);
      this.glassKit.bones.push(...this.bones);
    }
    return this.glassKit;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  vertex(p: V3, u: number, v: number, paint: Paint, w: Weights): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(0, 0, 0);
    this.uvs.push(u, v);
    this.paintA.push(paint.c[0], paint.c[1], paint.c[2], paint.m ? (paint.d ?? -1) : -1);
    const m = paint.m ?? paint.c;
    this.paintB.push(m[0], m[1], m[2], paint.gloss ?? 0.05);
    this.pattern.push(paint.grain ?? 0, paint.bars ?? 0, paint.streaks ?? 0, paint.spots ?? 0);
    const total = w.reduce((s, b) => s + b[1], 0);
    for (let k = 0; k < 4; k++) {
      this.skinI.push(w[k] ? this.boneIndex(w[k][0]) : 0);
      this.skinW.push(w[k] ? w[k][1] / total : 0);
    }
    return this.vertexCount - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  private p(i: number): V3 {
    return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]];
  }

  private flip(from: number): void {
    for (let i = from; i < this.idx.length; i += 3) {
      const t = this.idx[i + 1];
      this.idx[i + 1] = this.idx[i + 2];
      this.idx[i + 2] = t;
    }
  }

  /** Smooth normals over one part, welding coincident vertices along texture seams. */
  private smooth(fromVertex: number, fromIndex: number): void {
    const count = this.vertexCount - fromVertex;
    const ids = new Map<string, number>();
    const weld = new Int32Array(count);
    for (let v = 0; v < count; v++) {
      const o = (fromVertex + v) * 3;
      const key = `${Math.round(this.pos[o] * 1e6)},${Math.round(this.pos[o + 1] * 1e6)},${Math.round(this.pos[o + 2] * 1e6)}`;
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = v));
      weld[v] = id;
    }
    const acc = new Float64Array(count * 3);
    for (let i = fromIndex; i < this.idx.length; i += 3) {
      const a = this.idx[i];
      const b = this.idx[i + 1];
      const c = this.idx[i + 2];
      const n = cross(sub(this.p(b), this.p(a)), sub(this.p(c), this.p(a)));
      for (const v of [a, b, c]) {
        const o = weld[v - fromVertex] * 3;
        acc[o] += n[0];
        acc[o + 1] += n[1];
        acc[o + 2] += n[2];
      }
    }
    for (let v = 0; v < count; v++) {
      const o = weld[v] * 3;
      const n = unit([acc[o], acc[o + 1], acc[o + 2]]);
      for (let k = 0; k < 3; k++) this.nor[(fromVertex + v) * 3 + k] = n[k];
    }
  }

  private finishSolid(fromVertex: number, fromIndex: number): void {
    let vol = 0;
    const o = this.p(fromVertex);
    for (let i = fromIndex; i < this.idx.length; i += 3) {
      vol += dot(sub(this.p(this.idx[i]), o), cross(sub(this.p(this.idx[i + 1]), o), sub(this.p(this.idx[i + 2]), o)));
    }
    if (vol < 0) this.flip(fromIndex);
    this.smooth(fromVertex, fromIndex);
  }

  /**
   * Skins a loft with quads. `rings` is the number of rings per station interval (one number, or one per
   * interval); `adjust` may move, repaint, reweight or relight each vertex, to blend parts together.
   */
  loft(loft: Loft, seg: number, rings: number | readonly number[], paint: PaintFn, adjust?: (p: SurfacePoint) => Adjusted): Loft {
    const v0 = this.vertexCount;
    const i0 = this.idx.length;
    const ts: number[] = [];
    for (let i = 0; i < loft.end; i++) {
      const n = typeof rings === 'number' ? rings : rings[i];
      for (let k = 0; k < n; k++) ts.push(i + k / n);
    }
    ts.push(loft.end);
    let girth = 0;
    for (const t of ts) {
      const s = loft.station(t);
      girth = Math.max(girth, Math.PI * (s[4] + Math.hypot(s[0] - s[2], s[1] - s[3]) / 2));
    }
    const around = Math.max(1, Math.round(girth / this.tile));
    let u = 0;
    let prev: V3 | null = null;
    const lit: Array<[number, V3, number]> = [];
    const point = (t: number, a: number, q: V3): SurfacePoint => {
      const wrapped = a > Math.PI ? a - Math.PI * 2 : a;
      return { t, s: Math.abs(wrapped) / Math.PI, side: Math.abs(Math.sin(a)) < 1e-6 ? 0 : Math.sign(wrapped), x: q[0], y: q[1], z: q[2] };
    };
    const centre = (t: number): V3 => {
      const s = loft.station(t);
      return [s[5], (s[1] + s[3]) / 2, (s[0] + s[2]) / 2];
    };
    // Rings start at the belly so the texture seam is out of sight.
    ts.forEach((t) => {
      const c = centre(t);
      if (prev) u += Math.hypot(...sub(c, prev)) / this.tile;
      prev = c;
      for (let k = 0; k <= seg; k++) {
        const a = Math.PI + (k / seg) * Math.PI * 2;
        const ang = a % (Math.PI * 2);
        const q = loft.at(t, ang);
        const sp = point(t, ang, q);
        const fix = adjust?.(sp);
        const v = this.vertex(fix?.p ?? q, u, (k / seg) * around, fix?.paint ?? paint(sp), fix?.w ?? loft.weights(t));
        if (fix?.n) lit.push([v, fix.n, fix.nw ?? 1]);
      }
    });
    const row = seg + 1;
    for (let r = 0; r < ts.length - 1; r++) {
      for (let k = 0; k < seg; k++) {
        const a = v0 + r * row + k;
        this.tri(a, a + 1, a + row);
        this.tri(a + 1, a + row + 1, a + row);
      }
    }
    for (const r of [0, ts.length - 1]) {
      const c = centre(ts[r]);
      const mid = point(ts[r], Math.PI / 2, c);
      const pole = this.vertex(c, r ? u : 0, around / 2, paint({ ...mid, side: 0 }), loft.weights(ts[r]));
      for (let k = 0; k < seg; k++) {
        const a = v0 + r * row + k;
        if (r === 0) this.tri(a + 1, a, pole);
        else this.tri(a, a + 1, pole);
      }
    }
    this.finishSolid(v0, i0);
    for (const [v, n, w] of lit) {
      const m = unit([0, 1, 2].map((k) => this.nor[v * 3 + k] * (1 - w) + n[k] * w) as V3);
      for (let k = 0; k < 3; k++) this.nor[v * 3 + k] = m[k];
    }
    return loft;
  }

  /** Limb, neck or tail along a centre line. */
  tube(points: readonly TubePoint[], bones: string | readonly string[], seg: number, rings: number | readonly number[], paint: PaintFn): Loft {
    return this.loft(new Loft(tubeStations(points), bones), seg, rings, paint);
  }

  /** Sprawling limb through 3D points [x, y, z, radius]. */
  rod(points: ReadonlyArray<readonly [number, number, number, number]>, bones: string | readonly string[], seg: number, paint: PaintFn): Loft {
    return this.loft(new Rod(points, bones), seg, 1, paint);
  }

  /** Ribbon marking laid along a loft through (t, angle) points. */
  strip(loft: Loft, points: ReadonlyArray<readonly [number, number]>, width: number, paint: Paint, lift = width * 0.08): void {
    const v0 = this.vertexCount;
    const i0 = this.idx.length;
    points.forEach(([t, a], i) => {
      const p = loft.at(t, a, lift);
      const q0 = loft.at(...points[Math.max(0, i - 1)]);
      const q1 = loft.at(...points[Math.min(points.length - 1, i + 1)]);
      const n = loft.normal(t, a);
      const d = unit(cross(n, unit(sub(q1, q0))));
      const h = (width / 2) * (i === 0 || i === points.length - 1 ? 0.45 : 1);
      for (const s of [1, -1]) this.vertex([p[0] + d[0] * h * s, p[1] + d[1] * h * s, p[2] + d[2] * h * s], i * 0.1, 0, paint, loft.weights(t));
    });
    for (let i = 0; i < points.length - 1; i++) {
      const a = v0 + i * 2;
      this.tri(a, a + 1, a + 2);
      this.tri(a + 1, a + 3, a + 2);
    }
    const mid = points[0];
    const fn = cross(sub(this.p(v0 + 1), this.p(v0)), sub(this.p(v0 + 2), this.p(v0)));
    if (dot(fn, loft.normal(mid[0], mid[1])) < 0) this.flip(i0);
    this.smooth(v0, i0);
  }

  /** Flat convex polygon, drawn on both faces unless `single`. */
  poly(points: readonly V3[], bone: string, up: V3, paint: Paint, single = false): void {
    for (const sign of single ? [1] : [1, -1]) {
      const v0 = this.vertexCount;
      const i0 = this.idx.length;
      for (const p of points) this.vertex(p, p[0], p[2], paint, [[bone, 1]]);
      for (let i = 1; i < points.length - 1; i++) this.tri(v0, v0 + i, v0 + i + 1);
      const fn = cross(sub(points[1], points[0]), sub(points[2], points[0]));
      if (dot(fn, up) * sign < 0) this.flip(i0);
      this.smooth(v0, i0);
    }
  }

  /** Ellipsoid, long axis along Z. */
  blob(c: V3, r: V3, bone: string, seg: number, rings: number, paint: PaintFn): Loft {
    const st: Station[] = [];
    for (let i = 0; i <= rings; i++) {
      const f = 0.1 + (i / rings) * (Math.PI - 0.2);
      const z = c[2] - r[2] * Math.cos(f);
      const s = Math.sin(f);
      st.push([z, c[1] + r[1] * s, z, c[1] - r[1] * s, r[0] * s, c[0]]);
    }
    return this.loft(new Loft(st, bone), seg, 1, paint);
  }

  /** Thin three-sided spine: claws, toes, quills, legs of insects. */
  spike(a: V3, b: V3, r: number, bone: string, paint: Paint, tip = 0, tipPaint: Paint = paint): void {
    const v0 = this.vertexCount;
    const i0 = this.idx.length;
    const d = unit(sub(b, a));
    const s = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const n = cross(s, d);
    const w: Weights = [[bone, 1]];
    const ring = (o: V3, rad: number, shown: Paint) => {
      for (let k = 0; k < 3; k++) {
        const f = (k / 3) * Math.PI * 2 + Math.PI / 2;
        const c = Math.cos(f) * rad;
        const e = Math.sin(f) * rad;
        this.vertex([o[0] + s[0] * c + n[0] * e, o[1] + s[1] * c + n[1] * e, o[2] + s[2] * c + n[2] * e], k / 3, 0, shown, w);
      }
    };
    ring(a, r, paint);
    if (tip > 0) {
      ring(b, tip, tipPaint);
      for (let k = 0; k < 3; k++) {
        const m = (k + 1) % 3;
        this.tri(v0 + k, v0 + m, v0 + 3 + k);
        this.tri(v0 + m, v0 + 3 + m, v0 + 3 + k);
      }
    } else {
      const t = this.vertex(b, 0.5, 1, tipPaint, w);
      for (let k = 0; k < 3; k++) this.tri(v0 + k, v0 + ((k + 1) % 3), t);
    }
    this.finishSolid(v0, i0);
  }

  /** Two-sided grid (wings, tails, ears, webs). `up` points to the side painted by `top`. */
  sheet(
    nu: number,
    nv: number,
    f: (u: number, v: number) => V3,
    bone: string | ((u: number, v: number) => Weights),
    up: V3,
    top: SheetPaint,
    bottom: SheetPaint | null = top,
    uv: (u: number, v: number) => [number, number] = (u, v) => [u, v],
  ): void {
    const weights = typeof bone === 'string' ? (): Weights => [[bone, 1]] : bone;
    for (const [paint, sign] of [[top, 1], [bottom, -1]] as const) {
      if (!paint) continue;
      const v0 = this.vertexCount;
      const i0 = this.idx.length;
      for (let i = 0; i <= nu; i++) {
        for (let j = 0; j <= nv; j++) {
          const u = i / nu;
          const v = j / nv;
          const p = f(u, v);
          this.vertex(p, ...uv(u, v), paint(u, v, p), weights(u, v));
        }
      }
      const row = nv + 1;
      const sum: V3 = [0, 0, 0];
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const a = v0 + i * row + j;
          this.tri(a, a + row, a + 1);
          this.tri(a + 1, a + row, a + row + 1);
          const n = cross(sub(this.p(a + row), this.p(a)), sub(this.p(a + 1), this.p(a)));
          sum[0] += n[0];
          sum[1] += n[1];
          sum[2] += n[2];
        }
      }
      if (dot(sum, up) * sign < 0) this.flip(i0);
      this.smooth(v0, i0);
    }
  }

  /** Small patch lying on a loft: spots, eye rings, eyes (when domed). Radius in modelling units. */
  patch(
    loft: Loft,
    t: number,
    a: number,
    r: number,
    paint: Paint,
    opts: { n?: number; lift?: number; dome?: number; stretch?: number; centre?: Paint } = {},
  ): void {
    const { n = 6, lift = r * 0.08, dome = 0, stretch = 1 } = opts;
    const e = 0.03;
    const lt = Math.hypot(...sub(loft.at(Math.min(loft.end, t + e), a), loft.at(Math.max(0, t - e), a))) / (2 * e) || 1;
    const la = Math.hypot(...sub(loft.at(t, a + e), loft.at(t, a - e))) / (2 * e) || 1;
    const w = loft.weights(t);
    const nrm = loft.normal(t, a);
    const c0 = loft.at(t, a, lift + dome * r);
    const v0 = this.vertexCount;
    const centre = this.vertex(c0, 0.5, 0.5, opts.centre ?? paint, w);
    const normals: V3[] = [nrm];
    for (let k = 0; k < n; k++) {
      const f = (k / n) * Math.PI * 2;
      const tt = Math.min(loft.end, Math.max(0, t + (Math.cos(f) * r * stretch) / lt));
      const aa = a + (Math.sin(f) * r) / la;
      const q = loft.at(tt, aa, lift);
      this.vertex(q, 0.5 + (Math.cos(f) * r) / this.tile, 0.5 + (Math.sin(f) * r) / this.tile, paint, w);
      const rad = unit(sub(q, c0));
      const local = loft.normal(tt, aa);
      normals.push(dome ? unit([nrm[0] * 0.5 + rad[0], nrm[1] * 0.5 + rad[1], nrm[2] * 0.5 + rad[2]]) : local);
    }
    normals.forEach((q, i) => q.forEach((c, k) => (this.nor[(v0 + i) * 3 + k] = c)));
    for (let k = 0; k < n; k++) {
      const b = v0 + 1 + k;
      const c = v0 + 1 + ((k + 1) % n);
      const fn = cross(sub(this.p(b), this.p(centre)), sub(this.p(c), this.p(centre)));
      if (dot(fn, nrm) >= 0) this.tri(centre, b, c);
      else this.tri(centre, c, b);
    }
  }

  private geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const s = this.scale;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos.map((c) => c * s), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('paintA', new THREE.Float32BufferAttribute(this.paintA, 4));
    g.setAttribute('paintB', new THREE.Float32BufferAttribute(this.paintB, 4));
    g.setAttribute('pattern', new THREE.Float32BufferAttribute(this.pattern, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinW, 4));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  build(): BuiltModel {
    if (this.bones.length > BONE_COUNT) throw new Error(`${this.bones.length} bones exceed ${BONE_COUNT}`);
    while (this.bones.length < BONE_COUNT) this.bones.push({ name: `pad${this.bones.length}`, parent: 0, world: this.bones[0].world.clone() });
    const geometry = this.geometry();
    const glass = this.glassKit ? this.glassKit.geometry() : null;
    const box = geometry.boundingBox!.clone();
    if (glass) box.union(glass.boundingBox!);
    return {
      geometry,
      glass,
      bones: this.bones,
      inverses: this.bones.map((b) => b.world.clone().invert()),
      triangles: (this.idx.length + (this.glassKit?.idx.length ?? 0)) / 3,
      size: Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z),
      unit: this.scale,
    };
  }
}
