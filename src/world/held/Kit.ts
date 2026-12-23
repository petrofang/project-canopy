import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { GrainKind } from './Grain';

export type V2 = [number, number];
export type V3 = [number, number, number];

/** Printed things, drawn by Prints.ts. */
export type PrintName = 'card' | 'tape' | 'dial' | 'scale' | 'depth' | 'mark' | 'map' | 'cover';

/** What a part is made of. */
export interface Finish {
  color: number;
  rough: number;
  metal?: number;
  grain?: GrainKind;
  print?: PrintName;
  /** Clear or gauzy, 0 to 1 opaque. In the hand these share one see-through material. */
  alpha?: number;
  /** How the pictures treat it: a solid lens, a clear plate, an open netting, or something thin that light comes through. */
  through?: 'lens' | 'plate' | 'net' | 'thin';
  /** Share of a clear plate's face that is clouded by wear, in the pictures. */
  haze?: number;
  /** A leaf whose veins the pictures paint in: its shape's name, how deep they are cut, and the colour of a midrib that stands out. */
  veins?: string;
  deep?: number;
  rib?: number;
  /** Gives off light, in the pictures only. */
  glow?: number;
}

export interface Part {
  geometry: THREE.BufferGeometry;
  finish: Finish;
}

export const F = {
  ash: { color: 0xb48a58, rough: 0.55, grain: 'wood' },
  darkWood: { color: 0x7a4c2c, rough: 0.5, grain: 'wood' },
  steel: { color: 0xc2c4c3, rough: 0.27, metal: 1, grain: 'steel' },
  bright: { color: 0xdedfdb, rough: 0.14, metal: 1 },
  brass: { color: 0xc9994a, rough: 0.27, metal: 1, grain: 'brass' },
  black: { color: 0x25241f, rough: 0.55, grain: 'enamel' },
  leather: { color: 0x7c4a29, rough: 0.6, grain: 'leather' },
  glove: { color: 0x7d6040, rough: 0.82, grain: 'leather' },
  canvas: { color: 0x9c8d63, rough: 0.95, grain: 'weave' },
  burlap: { color: 0xbd9763, rough: 1, grain: 'burlap' },
  cord: { color: 0xc2ab7c, rough: 0.95, grain: 'cord' },
  clay: { color: 0xb4623a, rough: 0.9, grain: 'clay' },
  soil: { color: 0x34231a, rough: 1, grain: 'soil' },
  plaster: { color: 0xeee9dc, rough: 0.92, grain: 'plaster' },
} satisfies Record<string, Finish>;

/** Collects the parts of one object. `fine` scales how closely curves are cut up: 1 in the hand, more in the pictures. */
export class Kit {
  readonly parts: Part[] = [];
  readonly fine: number;
  private at = new THREE.Matrix4();

  constructor(fine = 1) {
    this.fine = fine;
  }

  seg(n: number): number {
    return Math.max(3, Math.round(n * this.fine));
  }

  /** Everything added inside `make` is moved, turned (radians, XYZ) and scaled together. */
  group(position: V3, turn: V3, make: () => void, scale: number | V3 = 1): void {
    const before = this.at;
    const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
    this.at = before.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), s));
    make();
    this.at = before;
  }

  /** `tint` is an optional colour multiplier per vertex, already in the geometry as `tint`. */
  add(geometry: THREE.BufferGeometry, finish: Finish, position: V3 = [0, 0, 0], turn: V3 = [0, 0, 0]): void {
    const g = geometry;
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    if (!g.attributes.rest) g.setAttribute('rest', g.attributes.position.clone());
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.tint) g.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
    g.applyMatrix4(this.at);
    this.parts.push({ geometry: g, finish });
  }

  /**
   * Something turned on a lathe about y. The profile runs from the bottom up on the outside; corners sharper than about
   * 40 degrees stay crisp.
   */
  turn(profile: V2[], finish: Finish, position: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], sides = 24, arc: V2 = [0, Math.PI * 2]): void {
    const n = this.seg(sides);
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const slope = profile.slice(1).map(([r, y], i): V2 => {
      const [r0, y0] = profile[i];
      const l = Math.hypot(r - r0, y - y0) || 1;
      return [(y - y0) / l, -(r - r0) / l];
    });
    const soft = (a: V2, b: V2 | undefined): V2 => {
      if (!b || a[0] * b[0] + a[1] * b[1] < 0.77) return a;
      const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    };
    let run = 0;
    for (let i = 0; i < slope.length; i++) {
      const ends: Array<[V2, V2, number]> = [
        [profile[i], soft(slope[i], slope[i - 1]), run],
        [profile[i + 1], soft(slope[i], slope[i + 1]), (run += Math.hypot(profile[i + 1][0] - profile[i][0], profile[i + 1][1] - profile[i][1]))],
      ];
      const base = pos.length / 3;
      for (const [[r, y], [nr, ny], l] of ends) {
        for (let k = 0; k <= n; k++) {
          const a = arc[0] + ((arc[1] - arc[0]) * k) / n;
          pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
          nor.push(Math.sin(a) * nr, ny, Math.cos(a) * nr);
          uv.push((a / 6.2832) * 6.2832 * Math.max(profile[0][0], profile[profile.length - 1][0], 0.02), l);
        }
      }
      for (let k = 0; k < n; k++) idx.push(base + k, base + k + 1, base + n + 2 + k, base + k, base + n + 2 + k, base + n + 1 + k);
    }
    this.add(mesh(pos, nor, uv, idx), finish, position, turn);
  }

  /** Something round drawn along a curve. `flat` squashes it across its second axis. */
  tube(points: V3[], radius: number | ((t: number) => number), finish: Finish, options: { sides?: number; steps?: number; flat?: number; closed?: boolean; cap?: boolean; up?: V3; tint?: (t: number) => V3 } = {}): void {
    const { sides = 10, steps = points.length === 2 && typeof radius === 'number' ? 1 : Math.max(4, points.length * 5), flat = 1, closed = false, cap = true, up, tint } = options;
    const curve: THREE.Curve<THREE.Vector3> = points.length === 2 ? new THREE.LineCurve3(new THREE.Vector3(...points[0]), new THREE.Vector3(...points[1])) : new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
    const n = steps === 1 ? 1 : this.seg(steps);
    const m = Math.max(3, this.seg(sides));
    const length = curve.getLength();
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const rest: number[] = [];
    const tints: number[] = [];
    const idx: number[] = [];
    const frames = up ? null : curve.computeFrenetFrames(n, closed);
    const r = (t: number) => (typeof radius === 'number' ? radius : radius(t));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const c = curve.getPointAt(t);
      const along = curve.getTangentAt(t);
      const a = up ? new THREE.Vector3(...up).cross(along).normalize() : frames!.normals[i];
      const b = new THREE.Vector3().crossVectors(along, a);
      const lean = (r(Math.min(1, t + 0.01)) - r(Math.max(0, t - 0.01))) / (0.02 * length);
      for (let k = 0; k <= m; k++) {
        const q = (k / m) * Math.PI * 2;
        const [cq, sq] = [Math.cos(q), Math.sin(q)];
        const w = r(t);
        pos.push(c.x + (a.x * cq + b.x * sq * flat) * w, c.y + (a.y * cq + b.y * sq * flat) * w, c.z + (a.z * cq + b.z * sq * flat) * w);
        const nv = a.clone().multiplyScalar(cq * flat).addScaledVector(b, sq).normalize().addScaledVector(along, -lean).normalize();
        nor.push(nv.x, nv.y, nv.z);
        uv.push(k / m, t);
        rest.push(cq * w, t * length, sq * w * flat);
        tints.push(...(tint ? tint(t) : [1, 1, 1]));
      }
      if (i < n) for (let k = 0; k < m; k++) idx.push(i * (m + 1) + k, i * (m + 1) + k + 1, (i + 1) * (m + 1) + k + 1, i * (m + 1) + k, (i + 1) * (m + 1) + k + 1, (i + 1) * (m + 1) + k);
    }
    if (cap && !closed) {
      for (const end of [0, 1]) {
        const c = curve.getPointAt(end);
        const along = curve.getTangentAt(end).multiplyScalar(end ? 1 : -1);
        const base = pos.length / 3;
        const ring = end * n * (m + 1);
        for (let k = 0; k <= m; k++) {
          pos.push(...pos.slice((ring + k) * 3, (ring + k) * 3 + 3));
          nor.push(along.x, along.y, along.z);
          uv.push(0.5, end);
          rest.push(...rest.slice((ring + k) * 3, (ring + k) * 3 + 3));
          tints.push(...(tint ? tint(end) : [1, 1, 1]));
        }
        pos.push(c.x, c.y, c.z);
        nor.push(along.x, along.y, along.z);
        uv.push(0.5, end);
        rest.push(0, end * length, 0);
        tints.push(...(tint ? tint(end) : [1, 1, 1]));
        for (let k = 0; k < m; k++) idx.push(...(end ? [base + k, base + k + 1, base + m + 1] : [base + k + 1, base + k, base + m + 1]));
      }
    }
    const g = mesh(pos, nor, uv, idx);
    g.setAttribute('rest', new THREE.Float32BufferAttribute(rest, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
    this.add(g, finish);
  }

  box(w: number, h: number, d: number, finish: Finish, position: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], bevel = 0.002): void {
    this.add(new RoundedBoxGeometry(w, h, d, Math.max(1, Math.round(this.fine * 1.5)), Math.min(bevel, w / 2.01, h / 2.01, d / 2.01)), finish, position, turn);
  }

  ball(r: number, finish: Finish, position: V3 = [0, 0, 0], squash: V3 = [1, 1, 1], turn: V3 = [0, 0, 0], sides = 12): void {
    const g = new THREE.SphereGeometry(r, this.seg(sides), Math.max(4, this.seg(sides * 0.7)));
    g.scale(...squash);
    this.add(g, finish, position, turn);
  }

  ring(radius: number, thick: number, finish: Finish, position: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], sides = 28, arc = Math.PI * 2): void {
    this.add(new THREE.TorusGeometry(radius, thick, this.seg(8), this.seg(sides), arc), finish, position, turn);
  }

  /** A surface laid out by a function of two shares, 0 to 1. `metres` is its size, for anything woven or printed at true scale. */
  sheet(nu: number, nv: number, at: (u: number, v: number) => V3, finish: Finish, options: { metres?: V2; tint?: (u: number, v: number) => V3; rest?: (u: number, v: number) => V3; print?: (u: number, v: number) => V2 } = {}): void {
    const { metres = [1, 1], tint, rest, print } = options;
    const [n, m] = [this.seg(nu), this.seg(nv)];
    const pos: number[] = [];
    const uv: number[] = [];
    const tints: number[] = [];
    const rests: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= m; j++) {
      for (let i = 0; i <= n; i++) {
        const p = at(i / n, j / m);
        pos.push(...p);
        uv.push(...(print ? print(i / n, j / m) : [(i / n) * metres[0], (j / m) * metres[1]]));
        tints.push(...(tint ? tint(i / n, j / m) : [1, 1, 1]));
        rests.push(...(rest ? rest(i / n, j / m) : p));
        if (i < n && j < m) {
          const a = j * (n + 1) + i;
          idx.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
        }
      }
    }
    const g = mesh(pos, null, uv, idx);
    g.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
    g.setAttribute('rest', new THREE.Float32BufferAttribute(rests, 3));
    this.add(g, finish);
  }

  /** A flat piece cut to an outline in the xy plane, with softened edges; its middle lies at z = 0. */
  plate(outline: V2[], thick: number, finish: Finish, position: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], bevel = 0.0006, holes: V2[][] = []): void {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes = holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const b = Math.min(bevel, thick * 0.45);
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: Math.max(1, Math.round(this.fine)), bevelOffset: -b });
    g.translate(0, 0, -(thick - 2 * b) / 2);
    this.add(g, finish, position, turn);
  }
}

function mesh(pos: number[], nor: number[] | null, uv: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  return g;
}

export const arc = (cx: number, cy: number, r: number, from: number, to: number, steps: number): V2[] =>
  Array.from({ length: steps + 1 }, (_, i): V2 => {
    const a = from + ((to - from) * i) / steps;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
