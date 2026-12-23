/**
 * Potted seedlings for the planting kit. Each plant has its own species' leaves and way of growing at a year or two
 * old, drawn a little large for its pot. The soil's surface is at y = 0, and the reader looks along -z.
 */
import * as THREE from 'three/webgpu';
import { leafOutline, type LeafKind } from '../trees/LeafShapes';
import { fbm3 } from './Grain';
import { F, type Finish, type Kit, type V2, type V3 } from './Kit';

export interface LeafShape {
  poly: V2[];
  veins: V2[][];
}

export const seeded = (seed: number) => {
  let a = seed * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/* ---------------------------------------------------------------- leaves */

/** An untoothed blade from its half-width along the way, with side veins that arch forward. */
function smoothLeaf(half: (t: number) => number, veins: number, lift: number): LeafShape {
  const n = 22;
  const right = Array.from({ length: n + 1 }, (_, i): V2 => [half(i / n), i / n]);
  const left = right.slice(1, -1).map(([x, y]): V2 => [-x, y]).reverse();
  const lines: V2[][] = veins ? [[[0, 0], [0, 0.97]]] : [];
  for (let i = 1; i <= veins; i++) {
    const t = 0.05 + ((i - 0.5) / veins) * 0.78;
    const e = Math.min(0.97, t + lift);
    for (const s of [-1, 1]) lines.push([[0, t], [s * half(t + lift * 0.6) * 0.6, t + lift * 0.42], [s * half(e) * 0.86, e]]);
  }
  return { poly: [...right, ...left], veins: lines };
}

const HEART: LeafShape = (() => {
  const right: V2[] = [[0, 0.02], [0.05, -0.07], [0.15, -0.14], [0.27, -0.14], [0.38, -0.06], [0.44, 0.07], [0.44, 0.22], [0.4, 0.38], [0.32, 0.55], [0.22, 0.71], [0.11, 0.87], [0, 1]];
  const curve = new THREE.CatmullRomCurve3(right.map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(34).map((p, i): V2 => [Math.max(0, p.x) * (1 + 0.03 * Math.sin(i * 2.1)), p.y]);
  const veins: V2[][] = [[[0, 0], [0, 0.96]]];
  for (const s of [-1, 1]) veins.push([[0, 0.01], [s * 0.2, 0.12], [s * 0.33, 0.36]], [[0, 0.01], [s * 0.22, -0.02], [s * 0.38, 0.1]], [[0, 0.3], [s * 0.2, 0.52]], [[0, 0.5], [s * 0.13, 0.7]]);
  return { poly: [...curve, ...curve.slice(1, -1).map(([x, y]): V2 => [-x, y]).reverse()], veins };
})();

const hump = (t: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
const SHAPES: Record<string, LeafShape> = {
  milkweed: smoothLeaf((t) => 0.225 * hump(t * 0.97 + 0.03) ** 0.52, 12, 0.07),
  blueberry: smoothLeaf((t) => 0.25 * hump(t ** 0.9) ** 0.85, 5, 0.16),
  violet: HEART,
  petal: smoothLeaf((t) => 0.3 * hump(t ** 1.7 * 0.93 + 0.02) ** 0.75, 0, 0),
  fall: smoothLeaf((t) => 0.05 + (t > 0.2 ? 0.3 * hump(Math.min(0.97, ((t - 0.2) / 0.8) ** 0.95)) ** 0.75 : 0), 0, 0),
};
/** The outline and veins of a leaf by name; the pictures paint the veins from these. */
export const leafShape = (name: string): LeafShape => SHAPES[name] ?? leafOutline(name as LeafKind);

interface Cut {
  points: V2[];
  tris: number[];
}
const cuts = new Map<string, Cut>();

/** A blade cut into triangles small enough to bend. Every edge longer than the limit is halved, so no cracks open. */
function cut(name: string, limit: number): Cut {
  const key = `${name}:${limit.toFixed(3)}`;
  const hit = cuts.get(key);
  if (hit) return hit;
  let { poly } = leafShape(name);
  // In the hand, half the points of a finely toothed edge are enough; lobes need all of theirs.
  if (limit > 0.25 && poly.length > 90 && !/oak|maple/i.test(name)) poly = poly.filter((_, i) => i % 2 === 0);
  const points: V2[] = poly.map(([x, y]): V2 => [x, y]);
  let tris = THREE.ShapeUtils.triangulateShape(points.map(([x, y]) => new THREE.Vector2(x, y)), []).flat();
  for (let pass = 0; pass < 5; pass++) {
    const mids = new Map<number, number>();
    const next: number[] = [];
    let split = false;
    const mid = (a: number, b: number): number => {
      const [p, q] = [points[a], points[b]];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < limit) return -1;
      const id = Math.min(a, b) * 65536 + Math.max(a, b);
      let m = mids.get(id);
      if (m === undefined) {
        m = points.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) - 1;
        mids.set(id, m);
      }
      split = true;
      return m;
    };
    for (let i = 0; i < tris.length; i += 3) {
      let [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
      let [x, y, z] = [mid(a, b), mid(b, c), mid(c, a)];
      const n = Number(x >= 0) + Number(y >= 0) + Number(z >= 0);
      if (!n) next.push(a, b, c);
      else if (n === 3) next.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else {
        // Turn the triangle until its first edge is split and, with two splits, its last is whole.
        while (x < 0 || (n === 2 && z >= 0)) [a, b, c, x, y, z] = [b, c, a, y, z, x];
        if (n === 1) next.push(a, x, c, x, b, c);
        else next.push(a, x, c, x, y, c, x, b, y);
      }
    }
    tris = next;
    if (!split) break;
  }
  const made = { points, tris };
  cuts.set(key, made);
  return made;
}

const v3 = (p: V3) => new THREE.Vector3(...p);

export interface LeafPose {
  size: number;
  /** Angle the two halves are raised (rad), bend along the length (rad, downward), and ripple of the edge. */
  fold?: number;
  curl?: number;
  ripple?: number;
  seed?: number;
  tint?: (x: number, y: number) => V3;
}

/** One blade, growing from `base` toward `along`, its upper face toward `face`. */
export function blade(k: Kit, name: string, finish: Finish, base: V3, along: V3, face: V3, pose: LeafPose): void {
  const { size, fold = 0.25, curl = 0.5, ripple = 0.02, seed = 1, tint } = pose;
  const { points, tris } = cut(name, k.fine > 1 ? 0.11 : 0.3);
  const d = v3(along).normalize();
  const up = v3(face).addScaledVector(d, -v3(face).dot(d)).normalize();
  const side = new THREE.Vector3().crossVectors(d, up);
  const pos: number[] = [];
  const uv: number[] = [];
  const tints: number[] = [];
  const bend = Math.abs(curl) < 1e-3 ? 1e-3 : curl;
  for (const [x, y] of points) {
    const q = bend * y;
    const p = v3(base).addScaledVector(d, (Math.sin(q) / bend) * size).addScaledVector(up, (-(1 - Math.cos(q)) / bend) * size);
    const over = up.clone().multiplyScalar(Math.cos(q)).addScaledVector(d, Math.sin(q));
    const lift = Math.abs(x) * Math.sin(fold) + ripple * Math.sin(y * 17 + seed * 5 + Math.sign(x)) * Math.min(1, Math.abs(x) * 6);
    p.addScaledVector(side, x * Math.cos(fold) * size).addScaledVector(over, lift * size);
    pos.push(p.x, p.y, p.z);
    uv.push(x, y);
    const c = tint ? tint(x, y) : [1, 1, 1];
    // Where veins are not painted, a pale midrib and one half brighter than the other still say leaf.
    const rib = k.fine > 1 ? 1 : 0.9 + 0.12 * Math.sign(x) + 0.2 * Math.max(0, 1 - Math.abs(x) * 24);
    tints.push(c[0] * rib, c[1] * rib, c[2] * rib);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
  g.setIndex([...tris]);
  g.computeVertexNormals();
  k.add(g, finish);
}

const green = (color: number, leaf: string, rough = 0.5): Finish => ({ color, rough, grain: 'leaf', through: 'thin', veins: leaf });

/** Up and toward the reader, so that a plant shows its leaves rather than their edges. */
const FACE: V3 = [0, 0.7, 0.72];

interface Growth {
  size: number;
  /** Which way it points round the stem (0 is toward the reader), and how steeply the stalk rises. */
  turn: number;
  rise?: number;
  petiole?: number;
  /** How far the blade falls from the line of its stalk (rad). */
  sag?: number;
  stalk?: Finish;
  face?: V3;
}

/** A leaf on its stalk. */
function grow(k: Kit, name: string, finish: Finish, base: V3, g: Growth & Partial<LeafPose>): void {
  const { turn, rise = 0.5, petiole = 0.01, sag = 0.5, stalk, face = FACE } = g;
  const at = (e: number): V3 => [Math.sin(turn) * Math.cos(e), Math.sin(e), Math.cos(turn) * Math.cos(e)];
  const out = at(rise);
  const end: V3 = [base[0] + out[0] * petiole, base[1] + out[1] * petiole, base[2] + out[2] * petiole];
  if (petiole > 0.003) {
    const mid: V3 = [base[0] + out[0] * petiole * 0.5, base[1] + out[1] * petiole * 0.55 + petiole * 0.06, base[2] + out[2] * petiole * 0.5];
    k.tube([base, mid, end], 0.0011, stalk ?? { color: 0x8fa35c, rough: 0.5 }, { sides: 6, steps: 5, cap: false });
  }
  blade(k, name, finish, end, at(rise - sag), face, g);
}

/** Many small stiff blades in one mesh. */
export class Needles {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly tint: number[] = [];
  private readonly idx: number[] = [];

  add(base: THREE.Vector3, along: THREE.Vector3, face: THREE.Vector3, length: number, width: number, shade: number, bend = 0): void {
    const side = new THREE.Vector3().crossVectors(along, face).normalize().multiplyScalar(width / 2);
    const n = new THREE.Vector3().crossVectors(side, along).normalize();
    const at = this.pos.length / 3;
    const mid = base.clone().addScaledVector(along, length * 0.6).addScaledVector(n, bend * length * 0.2);
    const tip = base.clone().addScaledVector(along, length).addScaledVector(n, -bend * length * 0.3);
    for (const [p, w] of [[base, 0.7], [mid, 1], [tip, 0.25]] as Array<[THREE.Vector3, number]>) {
      for (const s of [-1, 1]) {
        this.pos.push(p.x + side.x * s * w, p.y + side.y * s * w, p.z + side.z * s * w);
        // Rounded across, so each one catches a line of light.
        const v = n.clone().addScaledVector(side, (s * 0.7) / (width / 2)).normalize();
        this.nor.push(v.x, v.y, v.z);
        this.tint.push(shade, shade, shade);
      }
    }
    this.idx.push(at, at + 1, at + 3, at, at + 3, at + 2, at + 2, at + 3, at + 5, at + 2, at + 5, at + 4);
  }

  into(k: Kit, finish: Finish): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3));
    g.setIndex(this.idx);
    k.add(g, finish);
  }
}

/* ---------------------------------------------------------------- plants */

const POT = { rim: 0.047, foot: 0.032, height: 0.072 };

/** A clay pot full of soil. */
export function pot(k: Kit): void {
  const { rim, foot, height } = POT;
  const y = -height + 0.01;
  k.turn([[0, y], [foot - 0.002, y], [foot, y + 0.002], [rim - 0.0065, -0.011], [rim - 0.0005, -0.0105], [rim, -0.009], [rim + 0.0022, 0.0075], [rim + 0.0012, 0.0095], [rim - 0.001, 0.01], [rim - 0.0045, 0.0085], [rim - 0.0055, -0.004]], F.clay, undefined, undefined, 44);
  k.sheet(26, 7, (u, v) => {
    const r = (rim - 0.005) * v;
    const [x, z] = [Math.sin(u * 6.2832) * r, Math.cos(u * 6.2832) * r];
    return [x, 0.0035 * (1 - v * v) + 0.003 * (fbm3(x * 190, 4, z * 190) - 0.5), z];
  }, F.soil);
}

const RED_BROWN: Finish = { color: 0x7b4a33, rough: 0.5, grain: 'fleck' };
const GREY_BROWN: Finish = { color: 0x6d5a4a, rough: 0.7, grain: 'fleck' };
const SILVER: Finish = { color: 0x9b978c, rough: 0.5, grain: 'fleck' };
const OLIVE: Finish = { color: 0x7f7a48, rough: 0.5, grain: 'fleck' };

function whip(k: Kit, points: V3[], thick: number, finish: Finish): (t: number) => V3 {
  k.tube(points, (t) => thick * (1 - 0.62 * t), finish, { sides: 9, steps: 16 });
  const curve = new THREE.CatmullRomCurve3(points.map(v3));
  return (t) => curve.getPointAt(Math.min(1, t)).toArray() as V3;
}

interface Rank {
  turn: number;
  rise: number;
  length: number;
  leaves: number;
  size: number;
  bark: Finish;
  zig: number;
  sag: number;
  petiole: number;
  /** Angle of the leaves to the twig, and how far the twig bends down by its tip. */
  spread: number;
  droop: number;
  curl: number;
  fold?: number;
}

/** A side twig zigzagging out flat with leaves in two ranks, as elm, beech and birch carry them. */
function rank(k: Kit, name: string, finish: Finish, from: V3, o: Rank, r: () => number): void {
  const pts: V3[] = [from];
  const n = o.leaves;
  const step = o.length / n;
  let p = from;
  for (let i = 1; i <= n; i++) {
    const e = o.rise - o.droop * (i / n);
    const a = o.turn + (i % 2 ? 1 : -1) * o.zig;
    p = [p[0] + Math.sin(a) * Math.cos(e) * step, p[1] + Math.sin(e) * step, p[2] + Math.cos(a) * Math.cos(e) * step];
    pts.push(p);
  }
  k.tube(pts, (t) => 0.0014 * (1 - 0.5 * t), o.bark, { sides: 6, steps: n * 4 });
  for (let i = 1; i <= n; i++) {
    const s = i % 2 ? 1 : -1;
    grow(k, name, finish, pts[i], {
      size: o.size * (0.82 + 0.3 * Math.sin((Math.PI * (i + 0.6)) / (n + 1))) * (0.94 + 0.12 * r()), turn: o.turn + (i === n ? 0 : s * o.spread),
      rise: o.rise - o.droop * (i / n) + 0.1, sag: o.sag, petiole: o.petiole, curl: o.curl, fold: o.fold ?? 0.22, seed: r() * 9,
    });
  }
}

function acorn(k: Kit, p: V3, r: number, color: number): void {
  k.group(p, [0.35, 0.4, -1.25], () => {
    k.ball(r, { color, rough: 0.28, grain: 'stone' }, [0, 0.003, 0], [0.86, 1.18, 0.86], undefined, 18);
    k.turn([[0, -r * 1.16], [r * 0.4, -r * 1.12], [r * 0.9, -r * 0.8], [r * 1.03, -r * 0.35], [r * 0.98, -r * 0.1]], { color: 0x8a7050, rough: 1, grain: 'bark' }, undefined, undefined, 18);
    k.tube([[0, r * 1.35, 0], [0, r * 1.62, 0]], 0.0008, { color: 0x4c3424, rough: 0.6 }, { sides: 5 });
  });
}

function oakTop(k: Kit, name: string, leaf: Finish, young: Finish, at: (t: number) => V3, r: () => number, size: number): void {
  const spread: Array<[number, number, number, number]> = [[0.72, -1.5, 0.3, 1], [0.8, 1.45, 0.35, 1.02], [0.88, -0.72, 0.42, 0.94], [0.94, 0.62, 0.46, 0.96], [0.97, -1.35, 0.98, 0.94], [1, 1.2, 1.0, 0.92]];
  spread.forEach(([t, turn, rise, q], i) => grow(k, name, leaf, at(t), { turn, rise, size: size * q * (0.96 + 0.08 * r()), petiole: 0.01, sag: 0.35, curl: 0.5, fold: 0.16, ripple: 0.028, seed: i, face: [0, 0.62, 0.8] }));
  grow(k, name, young, at(1), { turn: 0.1, rise: 1.4, size: size * 0.52, petiole: 0.005, sag: 0.3, curl: 0.3, fold: 0.4, face: [0, 0.3, 1] });
}

type Grower = (k: Kit, r: () => number) => void;

const PLANTS: Record<string, Grower> = {
  // Several stems from the root, blunt round leaves with sunken veins, pale pores on dark bark.
  speckled_alder(k, r) {
    const leaf: Finish = { ...green(0x4f7d3a, 'alder', 0.62), deep: 1.8 };
    const bark: Finish = { color: 0x5c4a3e, rough: 0.65, grain: 'fleck' };
    const stems: Array<[V3[], number]> = [
      [[[0, 0, 0], [0.004, 0.06, 0], [-0.004, 0.115, 0.004], [0.002, 0.165, 0]], 0.0032],
      [[[-0.006, 0, 0.002], [-0.024, 0.04, 0.006], [-0.048, 0.078, 0.004], [-0.062, 0.115, 0]], 0.0028],
      [[[0.006, 0, 0], [0.026, 0.036, 0.004], [0.046, 0.072, 0.004], [0.066, 0.1, 0.002]], 0.0028],
    ];
    stems.forEach(([pts, thick], j) => {
      const at = whip(k, pts, thick, bark);
      const lean = [0, -0.7, 0.7][j];
      const n = j ? 4 : 5;
      for (let i = 0; i < n; i++) {
        const t = 0.42 + (0.58 * i) / (n - 1);
        const s = (i + j) % 2 ? 1 : -1;
        grow(k, 'alder', leaf, at(t), { size: 0.05 + 0.007 * r(), turn: lean + s * (i === n - 1 ? 0.35 : 1.15), rise: 0.55, petiole: 0.008, sag: 0.62, curl: 0.35, fold: 0.16, ripple: 0.03, seed: i + j });
      }
    });
  },
  // One stout stalk, thick oblong leaves in crossed pairs with a pink rib, a ball of pink flowers.
  common_milkweed(k, r) {
    const leaf: Finish = { ...green(0x86a874, 'milkweed', 0.68), rib: 0xe3b7a4 };
    const stalk: Finish = { color: 0x9aae78, rough: 0.6, grain: 'leaf' };
    const at = whip(k, [[0, 0, 0], [0.002, 0.06, 0], [-0.002, 0.125, 0], [0, 0.172, 0.004]], 0.0044, stalk);
    [[0.2, 0.068, 1.25], [0.43, 0.082, 0.2], [0.64, 0.078, 1.45], [0.83, 0.056, 0.45]].forEach(([t, size, turn], i) => {
      for (const s of [0, Math.PI]) grow(k, 'milkweed', leaf, at(t), { size, turn: turn + s, rise: 0.62, petiole: 0.005, sag: 0.32, curl: 0.42, fold: 0.26, ripple: 0.022, seed: i });
    });
    const pink: Finish = { color: 0xdc93a0, rough: 0.6, through: 'thin' };
    const c: V3 = [0.004, 0.19, 0.016];
    const n = Math.round(46 * Math.min(1.4, k.fine));
    k.ball(0.0125, { color: 0x94606c, rough: 0.8 }, c);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const a = i * 2.39996;
      const q = Math.sqrt(1 - y * y);
      const d: V3 = [Math.cos(a) * q, y, Math.sin(a) * q];
      const out = 0.023 + 0.004 * r();
      const p: V3 = [c[0] + d[0] * out, c[1] + d[1] * out * 0.92, c[2] + d[2] * out];
      // Five petals folded back, and a paler crown standing up from them.
      k.tube([c, p], 0.0006, stalk, { sides: 4, cap: false });
      const turned: V3 = [Math.acos(Math.max(-1, Math.min(1, d[1]))), Math.atan2(d[0], d[2]), 0];
      k.group(p, [0, turned[1], 0], () => k.group([0, 0, 0], [turned[0], 0, 0], () => {
        k.turn([[0.0052, -0.0034], [0.0042, -0.0004], [0.0018, 0.0006]], r() > 0.35 ? pink : { ...pink, color: 0xc97688 }, undefined, undefined, 10);
        k.turn([[0.0022, 0], [0.0029, 0.0026], [0.0012, 0.0036], [0, 0.0037]], { color: 0xefbcbd, rough: 0.5 }, undefined, undefined, 8);
      }));
    }
    k.tube([at(1), [0.003, 0.18, 0.012], c], 0.002, stalk, { sides: 6 });
  },
  // Flat fans of sword leaves, and one blue-violet flower with a veined yellow throat.
  blue_flag_iris(k) {
    const leaf: Finish = { color: 0x74a065, rough: 0.5, grain: 'leaf', through: 'thin' };
    const swords: Array<[number, number, number, number]> = [[-0.026, -0.62, 0.15, 0.004], [-0.016, -0.3, 0.19, -0.004], [-0.004, -0.1, 0.165, 0.006], [0.01, 0.16, 0.2, -0.008], [0.02, 0.42, 0.165, 0.004], [0.03, 0.8, 0.125, 0]];
    for (const [x, lean, h, z] of swords) {
      const w = 0.0082;
      k.sheet(4, 18, (u, v) => {
        const s = (u - 0.5) * 2 * w * Math.min(1, (1 - v) * 3.2) ** 0.8 * (1 - 0.25 * v);
        const a = lean * (0.35 + 0.75 * v);
        const bow = 0.02 * v * v * Math.sign(lean);
        return [x + Math.sin(a) * h * v + bow + s * Math.cos(a), Math.cos(a) * h * v - s * Math.sin(a), z + 0.012 * v + 0.0022 * (1 - (u * 2 - 1) ** 2)];
      }, leaf, { tint: (u, v) => {
        const q = 0.86 + 0.22 * v + 0.12 * Math.sin(u * 22);
        return [q, q, q * (1 - 0.1 * v)];
      } });
    }
    const top: V3 = [-0.036, 0.205, 0.03];
    k.tube([[0, 0, 0.008], [-0.012, 0.09, 0.016], [-0.03, 0.17, 0.026], top], 0.0024, { color: 0x7d9c62, rough: 0.5 }, { sides: 8, steps: 14 });
    k.ball(0.0055, { color: 0x86a06a, rough: 0.6 }, [top[0], top[1] - 0.004, top[2]], [0.8, 1.7, 0.8]);
    const violet: Finish = { color: 0x6d62c4, rough: 0.55, through: 'thin' };
    const throat = (x: number, y: number): V3 => {
      const vein = Math.abs(Math.sin(Math.atan2(x, y + 0.2) * 26)) > 0.72 ? 0.62 : 1;
      if (y < 0.34) return [2.3 * vein, 2.0 * vein, 0.6];
      return y < 0.52 ? [1.9 * vein, 1.95 * vein, 1.22] : [vein, vein * 0.98, 1];
    };
    for (let i = 0; i < 3; i++) {
      const a = 0.25 + (i * Math.PI * 2) / 3;
      blade(k, 'fall', violet, top, [Math.sin(a), 0.42, Math.cos(a)], [-Math.sin(a) * 0.3, 1, -Math.cos(a) * 0.3 + 0.3], { size: 0.058, curl: 1.75, fold: 0.05, ripple: 0.03, seed: i, tint: throat });
      const b = a + Math.PI / 3;
      blade(k, 'petal', { ...violet, color: 0x8176d6 }, top, [Math.sin(b) * 0.42, 1, Math.cos(b) * 0.42], [-Math.sin(b), 0.2, -Math.cos(b)], { size: 0.036, curl: -0.4, fold: 0.2, seed: i });
      blade(k, 'petal', { ...violet, color: 0x9a90de }, top, [Math.sin(a), 0.62, Math.cos(a)], [0, 1, 0.2], { size: 0.024, curl: 0.7, fold: -0.3, seed: i });
    }
  },
  // Heart-shaped leaves in a low tuft, violets standing clear above them.
  swamp_violet(k) {
    const leaf = green(0x5c9145, 'violet', 0.5);
    const stalk: Finish = { color: 0x86a45a, rough: 0.5 };
    const tuft: Array<[number, number, number, number]> = [[-1.75, 0.5, 0.052, 0.05], [1.75, 0.5, 0.05, 0.05], [-0.95, 0.62, 0.055, 0.052], [0.98, 0.62, 0.054, 0.05], [-0.3, 0.5, 0.038, 0.047], [0.55, 0.3, 0.036, 0.043], [2.9, 0.95, 0.062, 0.048], [-2.6, 0.95, 0.06, 0.046]];
    tuft.forEach(([turn, rise, petiole, size], i) => grow(k, 'violet', leaf, [Math.sin(turn) * 0.004, 0, Math.cos(turn) * 0.004], { turn, rise, petiole, size, sag: 0.85, curl: 0.45, fold: 0.3, ripple: 0.02, stalk, seed: i }));
    const flowers: Array<[V3, number]> = [[[-0.03, 0.118, 0.022], -0.35], [[0.034, 0.132, 0.012], 0.3], [[0.004, 0.092, 0.05], 0.05]];
    for (const [p, a] of flowers) {
      k.tube([[p[0] * 0.1, 0, 0], [p[0] * 0.6, p[1] * 0.62, p[2] * 0.4], [p[0] * 0.96, p[1] + 0.012, p[2] * 0.7], [p[0], p[1] + 0.004, p[2] - 0.002]], 0.0012, stalk, { sides: 6, steps: 14 });
      const petal: Finish = { color: 0x7a55bd, rough: 0.5, through: 'thin' };
      const fwd: V3 = [Math.sin(a), 0.12, Math.cos(a)];
      const dir = (x: number, y: number): V3 => [Math.cos(a) * x + fwd[0] * 0.14, y, -Math.sin(a) * x + fwd[2] * 0.14];
      const pale = (_: number, y: number): V3 => (y < 0.34 ? [1.7, 2.3, 1.3] : [1, 1, 1]);
      const lined = (x: number, y: number): V3 => (y < 0.42 ? (Math.abs(Math.sin(x * 60)) > 0.75 ? [0.5, 0.4, 0.8] : [1.95, 2.8, 1.35]) : [0.94, 0.9, 1]);
      const petals: Array<[V3, number, number, LeafPose['tint']]> = [[dir(0.5, 1), 0.0235, 0.35, undefined], [dir(-0.5, 1), 0.0235, 0.35, undefined], [dir(1, -0.12), 0.0225, 0.15, pale], [dir(-1, -0.12), 0.0225, 0.15, pale], [dir(0, -1), 0.0245, 0.1, lined]];
      petals.forEach(([d, size, curl, tint], i) => blade(k, 'petal', petal, p, d, fwd, { size, curl, fold: 0.1, seed: i, tint }));
      k.ball(0.0018, { color: 0xe9a53c, rough: 0.6 }, [p[0] + fwd[0] * 0.0022, p[1] + 0.0008, p[2] + fwd[2] * 0.0022], undefined, undefined, 6);
    }
  },
  // Low, twiggy and dense; small neat leaves, some already reddening, and dusty blue berries.
  lowbush_blueberry(k, r) {
    const leaf = green(0x6f9a50, 'blueberry', 0.45);
    const red = green(0xa85a3c, 'blueberry', 0.45);
    const twig: Finish = { color: 0x86603e, rough: 0.6, grain: 'fleck' };
    for (let j = 0; j < 9; j++) {
      const a = (j / 9) * Math.PI * 2 + 0.3;
      const out = j % 3 === 0 ? 0.024 : 0.056;
      const h = j % 3 === 0 ? 0.125 : 0.085 + 0.02 * r();
      const at = whip(k, [[Math.sin(a) * 0.008, 0, Math.cos(a) * 0.008], [Math.sin(a) * out * 0.4, h * 0.5, Math.cos(a) * out * 0.35], [Math.sin(a) * out, h, Math.cos(a) * out * 0.8]], 0.002, twig);
      for (let i = 0; i < 9; i++) {
        const t = 0.3 + (0.7 * i) / 8;
        grow(k, 'blueberry', r() > 0.82 ? red : leaf, at(t), { size: 0.021 + 0.005 * r(), turn: a + i * 2.4, rise: 0.75, petiole: 0.002, sag: 0.5, curl: 0.3, fold: 0.3, seed: i });
      }
    }
    const berry: Finish = { color: 0x4d5f93, rough: 0.72, grain: 'stone' };
    const bunches: V3[] = [[-0.036, 0.072, 0.05], [0.03, 0.09, 0.046], [0.056, 0.05, 0.034], [-0.004, 0.044, 0.062]];
    bunches.forEach(([x, y, z], j) => {
      const n = j === 3 ? 4 : 5;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + j;
        const p: V3 = [x + Math.sin(a) * 0.0078, y - 0.005 * (i % 3), z + Math.cos(a) * 0.0058];
        k.ball(0.0066, i === 3 ? { ...berry, color: 0x6d5a8c } : berry, p, [1, 0.92, 1], undefined, 12);
        k.ring(0.0024, 0.0008, { color: 0x2f3a5c, rough: 0.8 }, [p[0], p[1] - 0.0018, p[2] + 0.0061], [0.3, 0, 0], 8);
      }
    });
  },
  // Lacy and drooping: tiny flat needles in two ranks, and a leader that nods over.
  eastern_hemlock(k, r) {
    const needles = new Needles();
    const bark: Finish = { color: 0x7d6247, rough: 0.8, grain: 'fleck' };
    const at = whip(k, [[0, 0, 0], [0.003, 0.06, 0], [-0.002, 0.12, 0], [0.008, 0.168, 0.004], [0.032, 0.188, 0.01], [0.054, 0.178, 0.016]], 0.0034, bark);
    const spray = (from: V3, turn: number, length: number, rise: number, twigs: boolean) => {
      const pts: V3[] = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const e = rise - 0.75 * t;
        const l = length * t;
        pts.push([from[0] + Math.sin(turn) * l * Math.cos(e * 0.6), from[1] + Math.sin(rise) * l - 0.42 * length * t * t, from[2] + Math.cos(turn) * l * Math.cos(e * 0.6)]);
      }
      k.tube(pts, (t) => 0.0011 * (1 - 0.6 * t), bark, { sides: 5, steps: 8, cap: false });
      const curve = new THREE.CatmullRomCurve3(pts.map(v3));
      const n = Math.round((length / 0.0021) * Math.min(1, 0.45 + 0.3 * k.fine));
      const side = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const p = curve.getPointAt(t);
        const along = curve.getTangentAt(t);
        const face = new THREE.Vector3().crossVectors(side, along).normalize();
        if (face.y < 0) face.negate();
        for (const s of [-1, 1]) {
          const d = side.clone().multiplyScalar(s).addScaledVector(along, 0.5 + 0.2 * r()).addScaledVector(face, 0.16 * r()).normalize();
          // New growth at the tips is paler.
          needles.add(p, d, face, 0.0098 * (1 - 0.45 * t * t) * (0.8 + 0.3 * r()), 0.0021 / Math.min(1.25, k.fine), 0.78 + 0.62 * t ** 3 + 0.16 * r());
        }
      }
      if (!twigs) return;
      for (let i = 1; i <= 3; i++) for (const s of [-1, 1]) spray(curve.getPointAt(0.18 + 0.2 * i).toArray() as V3, turn + s * 0.75, length * (0.5 - 0.09 * i), 0, false);
    };
    const n = 13;
    for (let i = 0; i < n; i++) spray(at(0.17 + (0.62 * i) / (n - 1)), i * 2.4 + 0.5, 0.036 + 0.05 * (1 - i / (n - 1)) ** 0.8, 0.3, true);
    spray(at(0.82), 1.9, 0.036, 0.1, false);
    spray(at(0.88), 0.6, 0.032, 0.1, false);
    spray(at(0.95), 1.45, 0.028, -0.2, false);
    needles.into(k, { color: 0x6b9c52, rough: 0.5, through: 'thin' });
  },
  // Stiff and bristling: needles all round every twig like a bottlebrush, on orange-brown wood.
  red_spruce(k, r) {
    const needles = new Needles();
    const bark: Finish = { color: 0x9a6338, rough: 0.8, grain: 'fleck' };
    const brush = (pts: V3[], thick: number, needle: number) => {
      k.tube(pts, (t) => thick * (1 - 0.6 * t), bark, { sides: 6, steps: 8 });
      const curve = new THREE.CatmullRomCurve3(pts.map(v3));
      const n = Math.round((curve.getLength() / 0.00052) * Math.min(1, 0.3 + 0.36 * k.fine));
      for (let i = 0; i < n; i++) {
        const t = Math.min(1, (i + r()) / n);
        const p = curve.getPointAt(t);
        const along = curve.getTangentAt(t);
        const a = i * 2.39996;
        const u = new THREE.Vector3(0, 0, 1).cross(along).normalize();
        const w = new THREE.Vector3().crossVectors(along, u);
        const out = u.multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
        const d = out.clone().addScaledVector(along, 0.75 + 0.5 * t).normalize();
        needles.add(p, d, along, needle * (0.85 + 0.3 * r()), 0.0016 / Math.min(1.25, k.fine), 0.74 + 0.34 * t + 0.24 * r() + (out.y > 0.3 ? 0.14 : 0), 0.3);
      }
    };
    brush([[0, 0.014, 0], [0.001, 0.09, 0], [0, 0.185, 0]], 0.0036, 0.0135);
    for (let i = 0; i < 6; i++) {
      const y = 0.03 + (i / 6) * 0.128;
      const reach = 0.066 * (1 - i / 6) ** 0.85 + 0.012;
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * Math.PI * 2 + i * 0.7;
        const q = reach * (0.88 + 0.24 * r());
        const tip: V3 = [Math.sin(a) * q, y + q * 0.42, Math.cos(a) * q];
        brush([[0, y, 0], [tip[0] * 0.55, y + q * 0.12, tip[2] * 0.55], tip], 0.0016, 0.0118);
      }
    }
    needles.into(k, { color: 0x93a94a, rough: 0.42, through: 'thin' });
  },
  // As even as a drawing of a tree: level tiers of flat, blunt, dark needles, and a crown of resinous buds.
  balsam_fir(k, r) {
    const needles = new Needles();
    const under = new Needles();
    const bark: Finish = { color: 0x8c8270, rough: 0.6, grain: 'fleck' };
    const comb = (pts: V3[], thick: number, needle: number, pale = true) => {
      k.tube(pts, (t) => thick * (1 - 0.6 * t), bark, { sides: 6, steps: 6 });
      const curve = new THREE.CatmullRomCurve3(pts.map(v3));
      const n = Math.round((curve.getLength() / 0.0016) * Math.min(1, 0.12 + 0.36 * k.fine));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const p = curve.getPointAt(t);
        const along = curve.getTangentAt(t);
        const side = new THREE.Vector3(0, 1, 0.01).cross(along).normalize();
        const face = new THREE.Vector3().crossVectors(along, side);
        for (const s of [-1, 1]) for (const up of [0.08, 0.62]) {
          const d = side.clone().multiplyScalar(s).addScaledVector(face, up).addScaledVector(along, 0.35).normalize();
          const l = needle * (1 - 0.35 * t) * (0.92 + 0.16 * r());
          needles.add(p, d, face, l, 0.0025 / Math.min(1.2, k.fine), 0.8 + 0.3 * up + 0.2 * r());
          if (pale && up < 0.1 && k.fine > 1) under.add(p.clone().addScaledVector(face, -0.0005), d, face, l, 0.0022, 1);
        }
      }
      k.ball(0.0021, { color: 0xb8703c, rough: 0.25 }, pts[pts.length - 1], undefined, undefined, 7);
    };
    const tiers: V2[] = [[0.036, 0.078], [0.076, 0.062], [0.112, 0.045], [0.145, 0.028]];
    const top = 0.192;
    k.tube([[0, 0, 0], [0, 0.1, 0], [0, 0.17, 0]], (t) => 0.004 * (1 - 0.5 * t), bark, { sides: 9 });
    comb([[0, 0.147, 0], [0, 0.17, 0.0005], [0, top, 0.001]], 0.002, 0.0105, false);
    tiers.forEach(([y, reach], i) => {
      for (let j = 0; j < 6; j++) {
        const a = ((j + (i % 2) * 0.5) / 6) * Math.PI * 2;
        const [x, z] = [Math.sin(a) * reach, Math.cos(a) * reach];
        const elbow: V3 = [x * 0.5, y + reach * 0.13, z * 0.5];
        comb([[0, y, 0], elbow, [x, y + reach * 0.16, z]], 0.0017, 0.0165);
        if (i < 3) for (const s of [-1, 1]) {
          const b = a + s * 0.62;
          const q = reach * 0.4;
          comb([elbow, [x * 0.5 + Math.sin(b) * q, y + reach * 0.15, z * 0.5 + Math.cos(b) * q]], 0.0011, 0.0135);
        }
      }
    });
    for (const [x, z] of [[0, 0.0015], [0.0034, -0.001], [-0.0034, -0.001]]) k.ball(0.0029, { color: 0xc07a42, rough: 0.2 }, [x, top + 0.0015, z], [0.85, 1.3, 0.85], undefined, 8);
    needles.into(k, { color: 0x4a7f66, rough: 0.34, through: 'thin' });
    if (k.fine > 1) under.into(k, { color: 0xa9c4b4, rough: 0.6 });
  },
  // A thin red-brown whip with airy side twigs and small pointed leaves. The white bark comes years later.
  paper_birch(k, r) {
    const leaf = green(0x93b24c, 'birch', 0.45);
    const at = whip(k, [[0, 0, 0], [0.006, 0.06, 0], [-0.004, 0.125, 0], [0.006, 0.2, 0.002]], 0.0027, RED_BROWN);
    const arms: Array<[number, number, number, number]> = [[0.3, -1.25, 0.062, 4], [0.4, 1.15, 0.064, 4], [0.54, -0.7, 0.05, 3], [0.62, 1.5, 0.052, 3], [0.74, -1.45, 0.04, 3], [0.84, 0.8, 0.034, 2]];
    for (const [t, turn, length, leaves] of arms) rank(k, 'birch', leaf, at(t), { turn, rise: 0.72, length, leaves, size: 0.0345, bark: RED_BROWN, zig: 0.2, sag: 1.05, petiole: 0.009, spread: 0.95, droop: 0.45, curl: 0.3 }, r);
    grow(k, 'birch', leaf, at(1), { size: 0.034, turn: 0.4, rise: 1.1, petiole: 0.008, sag: 0.6, curl: 0.2 });
    grow(k, 'birch', leaf, at(0.94), { size: 0.032, turn: -1.2, rise: 0.8, petiole: 0.008, sag: 0.8, curl: 0.2 });
  },
  // A handful of big leaves at the top of a short stem, every lobe ending in a bristle; the acorn still at its foot.
  northern_red_oak(k, r) {
    const at = whip(k, [[0, 0, 0], [-0.003, 0.05, 0], [0.003, 0.105, 0]], 0.0036, OLIVE);
    oakTop(k, 'redOak', green(0x5f8c3c, 'redOak', 0.36), green(0xb2613c, 'redOak', 0.42), at, r, 0.098);
    acorn(k, [0.024, 0.008, 0.026], 0.0098, 0x8c4f26);
  },
  // Rounded fingers and no bristles, on a paler, bluer leaf.
  white_oak(k, r) {
    const at = whip(k, [[0, 0, 0], [0.004, 0.05, 0], [-0.002, 0.1, 0]], 0.0036, SILVER);
    oakTop(k, 'whiteOak', green(0x93b489, 'whiteOak', 0.6), green(0xd2a59a, 'whiteOak', 0.7), at, r, 0.09);
    acorn(k, [-0.026, 0.008, 0.024], 0.0098, 0xa8824a);
  },
  // Flat layers on a zigzag grey stem; ribbed oval leaves and long, sharp copper buds.
  american_beech(k, r) {
    const leaf: Finish = { ...green(0x78ab4e, 'beech', 0.3), deep: 1.7 };
    const at = whip(k, [[0, 0, 0], [0.006, 0.045, 0], [-0.003, 0.09, 0], [0.012, 0.15, 0.002]], 0.0033, SILVER);
    const flat = { bark: SILVER, zig: 0.3, petiole: 0.004, spread: 1.0, curl: 0.22, fold: 0.12 };
    const arms: Array<[number, number, number, number, number]> = [[0.42, -1.42, 0.098, 4, 0.22], [0.6, 1.38, 0.094, 4, 0.24], [0.8, -1.1, 0.068, 3, 0.32]];
    for (const [t, turn, length, leaves, rise] of arms) rank(k, 'beech', leaf, at(t), { ...flat, turn, rise, length, leaves, size: 0.063, sag: 0.32, droop: 0.22 }, r);
    rank(k, 'beech', leaf, at(0.94), { ...flat, turn: 1.1, rise: 0.75, length: 0.06, leaves: 3, size: 0.06, sag: 0.5, droop: 0.2 }, r);
    const bud = (p: V3, d: V3) => k.tube([0, 0.011, 0.024].map((l): V3 => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]), (t) => 0.0024 * Math.sin(Math.PI * Math.min(0.97, 0.18 + 0.82 * t)) + 0.0002, { color: 0xb3703a, rough: 0.3 }, { sides: 8, steps: 8 });
    bud(at(1), [0.35, 0.9, 0.25]);
    bud(at(0.66), [-0.6, 0.6, 0.5]);
    bud(at(0.5), [0.7, 0.5, 0.5]);
  },
  // Very long narrow leaves with hooked teeth, arching over all round like a fountain; a glossy nut at its foot.
  american_chestnut(k) {
    const leaf: Finish = { ...green(0x9ab444, 'chestnut', 0.34), deep: 1.3 };
    const at = whip(k, [[0, 0, 0], [0.003, 0.05, 0], [-0.002, 0.11, 0], [0.002, 0.138, 0]], 0.0036, { color: 0x86583a, rough: 0.5, grain: 'fleck' });
    const spread: Array<[number, number, number, number]> = [[0.42, -1.45, 0.6, 0.118], [0.5, 1.4, 0.65, 0.122], [0.6, -0.62, 0.5, 0.112], [0.68, 0.72, 0.55, 0.116], [0.78, -2.0, 0.95, 0.118], [0.84, 2.05, 1.0, 0.118], [0.9, -1.2, 1.12, 0.13], [0.96, 1.1, 1.15, 0.126], [1, 0.1, 1.3, 0.1]];
    spread.forEach(([t, turn, rise, size], i) => grow(k, 'chestnut', leaf, at(t), { turn, rise, size, petiole: 0.008, sag: 0.08, curl: 1.5, fold: 0.3, ripple: 0.012, seed: i, face: [0, 1, 0.22] }));
    // The nut, with its pale scar and tufted point.
    k.group([0.022, 0.009, 0.03], [0.5, 0.3, -0.7], () => {
      k.ball(0.0118, { color: 0x5b2a16, rough: 0.16 }, undefined, [1, 0.95, 0.72], undefined, 20);
      k.ball(0.0085, { color: 0xc9a675, rough: 0.8 }, [0, -0.0062, 0], [1, 0.6, 0.72], undefined, 14);
      k.tube([[0, 0.01, 0], [0, 0.0165, 0]], (q) => 0.0022 * (1 - 0.8 * q), { color: 0xcbb68c, rough: 0.9 }, { sides: 6 });
    });
  },
  // Stems parting low like a vase and arching out; dark leaves in two flat ranks, lopsided at the base.
  american_elm(k, r) {
    const leaf = green(0x55813c, 'elm', 0.62);
    const base = whip(k, [[0, 0, 0], [0.001, 0.02, 0], [0, 0.036, 0]], 0.0038, GREY_BROWN);
    const arms: Array<[number, number, number, number]> = [[-1.45, 1.36, 0.17, 7], [1.5, 1.38, 0.175, 7], [-0.6, 1.62, 0.165, 6], [0.8, 1.66, 0.15, 6]];
    for (const [turn, rise, length, leaves] of arms) rank(k, 'elm', leaf, base(1), { turn, rise, length, leaves, size: 0.044, bark: GREY_BROWN, zig: 0.12, sag: 0.45, petiole: 0.003, spread: 1.12, droop: 0.86, curl: 0.3, fold: 0.18 }, r);
  },
  // Opposite pairs of hand-shaped leaves held out on long red stalks.
  sugar_maple(k, r) {
    const leaf = green(0x6f9f3e, 'maple', 0.46);
    const stalk: Finish = { color: 0xb0523c, rough: 0.45 };
    const at = whip(k, [[0, 0, 0], [0.002, 0.06, 0], [-0.002, 0.12, 0], [0, 0.155, 0]], 0.0032, { color: 0x8a6a4c, rough: 0.6, grain: 'fleck' });
    const pairs: Array<[number, number, number, number, number]> = [[0.42, 1.42, 0.072, 0.044, 0.5], [0.68, 0.38, 0.068, 0.036, 0.5], [0.86, 1.5, 0.062, 0.036, 0.85], [1, 0.3, 0.046, 0.022, 1.0]];
    pairs.forEach(([t, turn, size, petiole, rise], i) => {
      for (const s of [0, Math.PI]) grow(k, 'maple', leaf, at(t), { size: size * (0.95 + 0.1 * r()), turn: turn + s, rise, petiole, sag: 1.0, curl: 0.35, fold: 0.12, ripple: 0.025, stalk, seed: i });
    });
    k.ball(0.0024, { color: 0x7c4a30, rough: 0.5 }, at(1), [1, 1.8, 1], undefined, 8);
  },
};

export const SPECIES = Object.keys(PLANTS);

export function seedling(k: Kit, species: string): void {
  (PLANTS[species] ?? PLANTS.speckled_alder)(k, seeded(SPECIES.indexOf(species) + 3));
}
