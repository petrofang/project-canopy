import * as THREE from 'three/webgpu';
import { SPRAY_CELLS } from './LeafAtlas';
import { BARK_MEAN, barkUv, type BarkId } from '../Textures';
import { rng, type LeafSite, type TreeSkeleton, type Vec3 } from './TreeGrower';

const UP = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
/** Most triangles spent on wood; the thinnest twigs go first. */
const BARK_BUDGET = 2250;
/** Bark of young twigs, whatever the trunk looks like (paper birch twigs are dark, for one). */
const TWIG_BARK = new THREE.Color('#54443a');

const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

// ---------------------------------------------------------------------------------------- bark

/** An unbroken run of wood from where it leaves its parent to its tip. */
interface Chain {
  nodes: number[];
  /** Trunk: starts at the root rather than on another branch. */
  root: boolean;
  /** Radius where it starts, and of the wood it grows from. */
  r: number;
  parentR: number;
  /** Distance along it from the parent's core to where it breaks the surface. */
  buried: number;
}

/** Cosine of the angle a node's wood makes with the wood it grows from. */
function turnCosine(sk: TreeSkeleton, i: number): number {
  const c = sk.nodes[i];
  const b = sk.nodes[c.parent];
  if (b.parent < 0) return 1;
  const a = sk.nodes[b.parent];
  const u = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]];
  const v = [c.p[0] - b.p[0], c.p[1] - b.p[1], c.p[2] - b.p[2]];
  return (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / Math.max(1e-6, Math.hypot(u[0], u[1], u[2]) * Math.hypot(v[0], v[1], v[2]));
}

function chainsOf(sk: TreeSkeleton, minRadius: number): Chain[] {
  const { nodes } = sk;
  const main = new Int32Array(nodes.length).fill(-1);
  const best = new Float32Array(nodes.length);
  for (let i = 1; i < nodes.length; i++) {
    const p = nodes[i].parent;
    if (!nodes[i].alive) continue;
    // Wood runs on into its thickest child, unless that one turns off sharply and another goes straight.
    const lead = nodes[i].r * (0.25 + 0.75 * Math.max(0, turnCosine(sk, i)) ** 2);
    if (main[p] < 0 || lead > best[p]) {
      main[p] = i;
      best[p] = lead;
    }
  }
  const chains: Chain[] = [];
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    // Each stem of a clump is a trunk of its own, so none is treated as another's side branch.
    if (!n.alive || n.r < minRadius || (n.parent > 0 && main[n.parent] === i)) continue;
    const run = [n.parent, i];
    for (let k = main[i]; k > 0 && nodes[k].r >= minRadius * 0.75; k = main[k]) run.push(k);
    const parentR = nodes[n.parent].r;
    // Limbs at a narrow angle run inside the wood for longer before they emerge.
    const cos = turnCosine(sk, i);
    chains.push({ nodes: run, root: n.parent === 0, r: n.r, parentR, buried: parentR / Math.max(0.35, Math.sqrt(1 - Math.min(1, cos * cos))) });
  }
  return chains.sort((a, b) => b.r - a.r);
}

/** Smooth curve through a chain's nodes, with radius. */
class Curve {
  readonly at: number[] = [0];
  private readonly pts: Vec3[];
  private readonly radii: number[];

  constructor(pts: Vec3[], radii: number[]) {
    this.pts = pts;
    this.radii = radii;
    for (let i = 1; i < pts.length; i++) this.at.push(this.at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  }

  get length(): number {
    return this.at[this.at.length - 1];
  }

  /** Position into `out`; returns the radius. */
  sample(s: number, out: THREE.Vector3): number {
    const { at, pts, radii } = this;
    let i = 0;
    while (i < at.length - 2 && at[i + 1] < s) i++;
    const t = Math.min(1, Math.max(0, (s - at[i]) / Math.max(1e-5, at[i + 1] - at[i])));
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    const c = (k: 0 | 1 | 2) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
    out.set(c(0), c(1), c(2));
    return radii[i] + (radii[i + 1] - radii[i]) * t;
  }
}

/**
 * Bark: one continuous tube per trunk, limb and branch, following a smooth curve, tapering, with
 * a swollen collar where a branch leaves its parent and buttressed roots at the ground. Wood
 * thinner than `minRadius` is left out (foliage hides it). Bigger `minRadius` also means coarser
 * tubes, for trees seen from further away.
 *
 * Vertex colour multiplies the painted bark; its alpha is how readily moss climbs the foot of the trunk.
 */
export function barkGeometry(sk: TreeSkeleton, minRadius: number, bark: BarkId, seed: number): THREE.BufferGeometry {
  const mean = new THREE.Color(BARK_MEAN[bark]);
  const twig = [TWIG_BARK.r / mean.r, TWIG_BARK.g / mean.g, TWIG_BARK.b / mean.b];
  const pos: number[] = [];
  const nrm: number[] = [];
  const uvs: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const rand = rng(seed ^ 0x2545f491);
  const coarse = minRadius > 0.05;
  const lobes = 4 + Math.floor(rand() * 3);
  const lobeTurn = rand() * 6.28;

  const p = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const lastDir = new THREE.Vector3();
  const bend = new THREE.Quaternion();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const out = new THREE.Vector3();
  let triangles = 0;

  for (const chain of chainsOf(sk, minRadius)) {
    const { root } = chain;
    const pts = chain.nodes.map((i) => sk.nodes[i].p);
    const radii = chain.nodes.map((i) => sk.nodes[i].r);
    if (!root) radii[0] = chain.r;
    // Roots reach below ground so trunks never hover over a slope.
    if (root) {
      pts.unshift([pts[0][0], -0.5, pts[0][2]]);
      radii[0] = radii[1];
      radii.unshift(radii[0]);
    }
    const curve = new Curve(pts, radii);
    const L = curve.length;
    if (L < 1e-3) continue;
    const r = chain.r;
    const sides = root && r > 0.05 ? (coarse ? 8 : 14) : r > 0.09 ? (coarse ? 5 : 8) : r > 0.035 ? (coarse ? 4 : 5) : 3;
    // Rings: close together where the shape changes (roots, collar), wider along the limb.
    const stops: number[] = [];
    let s = 0;
    if (root) {
      for (const h of coarse ? [0, 0.5, 1.1] : [0, 0.45, 0.62, 0.85, 1.25, 1.9]) if (h < L * 0.6) stops.push(h < 0.5 ? h : 0.5 + (h - 0.5) * Math.min(1.2, r / 0.24));
      s = stops[stops.length - 1];
    } else {
      stops.push(0);
      const collar = Math.min(chain.buried + r * 0.4, L * 0.4);
      if (!coarse && r > 0.02) stops.push(collar, Math.min(collar + r * 2.4, L * 0.6));
      s = stops[stops.length - 1];
    }
    const gap = Math.max(r * (root ? 4 : 7), L / (coarse ? 4 : root ? 14 : sides === 3 ? 2.2 : sides > 5 ? 10 : 6));
    const more = Math.max(1, Math.round((L - s) / gap));
    for (let k = 1; k <= more; k++) stops.push(s + ((L - s) * k) / more);

    const cost = (stops.length - 1) * sides * 2;
    if (triangles + cost > BARK_BUDGET) continue;
    triangles += cost;

    const [around, perMetre] = barkUv(bark, r, 1, 1);
    const mossy = root ? smooth(0.05, 0.14, r) : 0;
    const shade = 0.93 + rand() * 0.14;
    let v0 = rand() * 3;
    let last = 0;
    let first = -1;
    stops.forEach((at, k) => {
      let rad = curve.sample(at, p);
      curve.sample(Math.min(L, at + 0.02 + r * 0.5), ahead);
      if (at >= L - 1e-4) {
        ahead.copy(p);
        curve.sample(L - 0.05 - r * 0.5 > 0 ? L - 0.05 - r * 0.5 : 0, dir);
        dir.subVectors(ahead, dir).normalize();
      } else dir.subVectors(ahead, p).normalize();
      if (root && at < 1) dir.lerp(UP, 1 - at).normalize();
      if (k === 0) {
        u.crossVectors(dir, Math.abs(dir.y) < 0.95 ? UP : X).normalize();
      } else {
        // Turn the last ring's frame by exactly the bend between the two, so the tube never twists.
        u.applyQuaternion(bend.setFromUnitVectors(lastDir, dir));
        u.addScaledVector(dir, -u.dot(dir)).normalize();
      }
      lastDir.copy(dir);
      v.crossVectors(dir, u);
      let slope = 0;
      if (!root) {
        const past = Math.max(0, at - chain.buried * 0.9);
        const collar = 0.62 * Math.exp(-past / (r * 1.6));
        rad = Math.min(rad * (1 + collar), Math.max(rad, chain.parentR * 0.92));
        // The first ring hides inside the parent, so no cut end ever shows.
        if (k === 0) rad = Math.min(rad, chain.parentR * 0.55);
        slope = collar * 1.1;
      }
      // Tips close to a point.
      if (k === stops.length - 1) rad *= 0.3;
      const ground = Math.max(0, at - 0.5);
      const flare = root ? 0.62 * Math.exp(-ground / Math.max(0.05, r * 1.25)) : 0;
      if (root) slope = flare * 0.75;
      const start = pos.length / 3;
      if (first < 0) first = start;
      const young = 1 - smooth(0.014, 0.045, rad);
      const cr = THREE.MathUtils.lerp(1, twig[0], young) * shade;
      const cg = THREE.MathUtils.lerp(1, twig[1], young) * shade;
      const cb = THREE.MathUtils.lerp(1, twig[2], young) * shade;
      // As wood narrows the same number of plates must fit round it, so they shorten to keep their shape.
      v0 += (at - last) * perMetre * (r / Math.max(rad, r * 0.45));
      last = at;
      // Damp and dirt darken the foot of the trunk.
      const foot = root ? 0.72 + 0.28 * smooth(0, 1.2, ground) : 1;
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const lobe = Math.cos(a * lobes + lobeTurn);
        const swell = root ? 1 + flare * (1 + 0.42 * lobe) + 0.03 * Math.cos(a * 3 + lobeTurn) : 1;
        const turn = root ? (flare * 0.42 * lobes * Math.sin(a * lobes + lobeTurn)) / swell : 0;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        out.copy(u).multiplyScalar(ca).addScaledVector(v, sa);
        pos.push(p.x + out.x * rad * swell, p.y + out.y * rad * swell, p.z + out.z * rad * swell);
        out.addScaledVector(dir, slope).addScaledVector(u, -sa * turn).addScaledVector(v, ca * turn).normalize();
        nrm.push(out.x, out.y, out.z);
        uvs.push((i / sides) * around, v0);
        col.push(cr * foot, cg * foot, cb * foot, mossy);
      }
      if (k > 0) {
        const below = start - sides - 1;
        for (let i = 0; i < sides; i++) idx.push(below + i, below + i + 1, start + i, below + i + 1, start + i + 1, start + i);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------------------------------- foliage

/** Light and outward direction at every spray, worked out once per grown tree. */
interface CrownLight {
  /** 0 buried in the crown – 1 open to the sky. */
  sky: Float32Array;
  /** Unit vectors away from the foliage mass each spray belongs to. */
  out: Float32Array;
  center: THREE.Vector3;
  lowest: number;
}

const crowns = new WeakMap<TreeSkeleton, CrownLight>();

function crownLight(sk: TreeSkeleton): CrownLight {
  const hit = crowns.get(sk);
  if (hit) return hit;
  const { leaves } = sk;
  const n = leaves.length;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const center = new THREE.Vector3();
  const masses = new Map<number, [number, number, number, number]>();
  for (const l of leaves) {
    for (let k = 0; k < 3; k++) {
      const c = l.p[k] + l.d[k] * l.s * 0.5;
      min[k] = Math.min(min[k], c);
      max[k] = Math.max(max[k], c);
    }
    center.x += l.p[0] / n;
    center.y += l.p[1] / n;
    center.z += l.p[2] / n;
    const m = masses.get(l.m) ?? [0, 0, 0, 0];
    m[0] += l.p[0];
    m[1] += l.p[1];
    m[2] += l.p[2];
    m[3]++;
    masses.set(l.m, m);
  }
  // March from each spray toward several parts of the sky through a coarse grid of leaf density.
  const cell = Math.max(0.35, (max[1] - min[1]) / 14, (max[0] - min[0]) / 14);
  const dims = [0, 1, 2].map((k) => Math.max(1, Math.ceil((max[k] - min[k]) / cell) + 1));
  const grid = new Float32Array(dims[0] * dims[1] * dims[2]);
  const at = (x: number, y: number, z: number) => {
    const i = Math.floor((x - min[0]) / cell);
    const j = Math.floor((y - min[1]) / cell);
    const k = Math.floor((z - min[2]) / cell);
    return i < 0 || j < 0 || k < 0 || i >= dims[0] || j >= dims[1] || k >= dims[2] ? -1 : (k * dims[1] + j) * dims[0] + i;
  };
  for (const l of leaves) {
    const g = at(l.p[0] + l.d[0] * l.s * 0.5, l.p[1] + l.d[1] * l.s * 0.5, l.p[2] + l.d[2] * l.s * 0.5);
    if (g >= 0) grid[g] += (l.s * l.s * 0.5) / (cell * cell * cell);
  }
  const rays: Array<[number, number, number, number]> = [[0, 1, 0, 1.6]];
  for (let k = 0; k < 5; k++) rays.push([Math.cos(k * 1.2566) * 0.77, 0.64, Math.sin(k * 1.2566) * 0.77, 1]);
  const sky = new Float32Array(n);
  const out = new Float32Array(n * 3);
  leaves.forEach((l, i) => {
    let light = 0;
    let weight = 0;
    for (const [dx, dy, dz, w] of rays) {
      let tau = 0;
      for (let s = cell * 0.9; s < cell * 9; s += cell) {
        const g = at(l.p[0] + l.d[0] * l.s * 0.5 + dx * s, l.p[1] + l.d[1] * l.s * 0.5 + dy * s, l.p[2] + l.d[2] * l.s * 0.5 + dz * s);
        if (g < 0) break;
        tau += grid[g] * cell;
      }
      light += w * Math.exp(-tau * 0.42);
      weight += w;
    }
    sky[i] = light / weight;
    const m = masses.get(l.m)!;
    const own = new THREE.Vector3(l.p[0] + l.d[0] * l.s * 0.6 - m[0] / m[3], l.p[1] + l.d[1] * l.s * 0.6 - m[1] / m[3], l.p[2] + l.d[2] * l.s * 0.6 - m[2] / m[3]).normalize();
    const whole = new THREE.Vector3(l.p[0] - center.x, (l.p[1] - center.y) * 0.8, l.p[2] - center.z).normalize();
    own.multiplyScalar(0.55).add(whole.multiplyScalar(0.6)).addScaledVector(UP, 0.3).normalize();
    out.set([own.x, own.y, own.z], i * 3);
  });
  const result = { sky, out, center, lowest: min[1] };
  crowns.set(sk, result);
  return result;
}

/** Cheap repeatable random number for spray `i`, the same at every detail level. */
const scatter = (seed: number, i: number, k: number): number => {
  let h = Math.imul(seed ^ (i * 0x9e3779b1), 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/**
 * Foliage: one card per spray, holding a painted branchlet with dozens of leaves. Shading comes
 * from the light that reaches each spray through the crown, and normals follow the rounded masses
 * of foliage on each limb. `stride` keeps every nth spray, enlarged to cover for the missing
 * ones: the same crown at a fraction of the cost.
 */
export function leafGeometry(sk: TreeSkeleton, seed: number, stride = 1): THREE.BufferGeometry {
  const { leaves } = sk;
  const { sky, out } = crownLight(sk);
  const count = Math.ceil(leaves.length / stride);
  const pos = new Float32Array(count * 12);
  const nrm = new Float32Array(count * 12);
  const uvs = new Float32Array(count * 8);
  const col = new Float32Array(count * 12);
  const seeds = new Float32Array(count * 4);
  const idx = new Uint16Array(count * 6);
  const d = new THREE.Vector3();
  const side = new THREE.Vector3();
  const face = new THREE.Vector3();
  const soft = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const grow = Math.pow(stride, 0.46);

  for (let q = 0; q < count; q++) {
    const i = q * stride;
    const l: LeafSite = leaves[i];
    const s = l.s * grow;
    d.set(l.d[0], l.d[1], l.d[2]).normalize();
    side.crossVectors(d, face.set(l.f[0], l.f[1], l.f[2]));
    if (side.lengthSq() < 1e-4) side.crossVectors(d, X);
    side.normalize();
    face.crossVectors(side, d).normalize();
    const own = scatter(seed, i, 0);
    const flip = scatter(seed, i, 1) < 0.5 ? 1 : 0;
    const cell = Math.floor(scatter(seed, i, 2) * SPRAY_CELLS);
    const twist = (scatter(seed, i, 3) - 0.5) * 0.24;
    const cup = 0.06 + 0.1 * scatter(seed, i, 4);
    const light = sky[i];
    const shade = (0.64 + 0.36 * Math.pow(light, 0.75)) * (0.95 + 0.1 * scatter(seed, i, 5));
    // Sun leaves are a little yellower, shade leaves deeper and cooler.
    const warm = 0.93 + 0.14 * light;
    for (let c = 0; c < 4; c++) {
      const cu = c & 1;
      const cv = c >> 1;
      // Not quite flat: the tip droops and the sheet twists, so no card is ever perfectly edge-on.
      const bend = (cu - 0.5) * (cv - 0.5) * twist * 4 - cv * cup;
      corner.set(l.p[0], l.p[1], l.p[2]).addScaledVector(side, (cu - 0.5) * s).addScaledVector(d, (cv - 0.07) * s).addScaledVector(face, bend * s);
      const o = q * 4 + c;
      pos.set([corner.x, corner.y, corner.z], o * 3);
      soft.set(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
      const facing = face.dot(soft) < 0 ? -1 : 1;
      soft.addScaledVector(face, facing * 0.16).addScaledVector(side, (cu - 0.5) * 0.3).normalize();
      nrm.set([soft.x, soft.y, soft.z], o * 3);
      uvs.set([(cell + (flip ? 1 - cu : cu)) / SPRAY_CELLS, cv], o * 2);
      col.set([shade * warm, shade, shade * (2 - warm)], o * 3);
      seeds[o] = own;
    }
    const v0 = q * 4;
    idx.set([v0, v0 + 1, v0 + 2, v0 + 2, v0 + 1, v0 + 3], q * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// ------------------------------------------------------------------------------------ distance

/** Loose triangles with the attributes the distant-tree materials read. */
class Silhouette {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly leafy: number[] = [];

  corner(p: THREE.Vector3, n: THREE.Vector3, r: number, g: number, b: number, leafy: number): void {
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.col.push(r, g, b);
    this.leafy.push(leafy);
  }

  /** A bare tapering stick: `sides` triangles from base to point. */
  stick(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, sides: number, c: THREE.Color): void {
    const d = new THREE.Vector3().subVectors(b, a).normalize();
    const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.95 ? UP : X).normalize();
    const v = new THREE.Vector3().crossVectors(d, u);
    const rim = (o: THREE.Vector3, r: number, i: number): [THREE.Vector3, THREE.Vector3] => {
      const t = (i / sides) * Math.PI * 2;
      const n = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
      return [o.clone().addScaledVector(n, r), n];
    };
    for (let i = 0; i < sides; i++) {
      const [p, pn] = rim(a, ra, i);
      const [q, qn] = rim(a, ra, i + 1);
      const [s, sn] = rim(b, rb, i);
      this.corner(p, pn, c.r, c.g, c.b, 0);
      this.corner(q, qn, c.r, c.g, c.b, 0);
      this.corner(s, sn, c.r, c.g, c.b, 0);
      if (rb <= 0) continue;
      const [t, tn] = rim(b, rb, i + 1);
      this.corner(s, sn, c.r, c.g, c.b, 0);
      this.corner(q, qn, c.r, c.g, c.b, 0);
      this.corner(t, tn, c.r, c.g, c.b, 0);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('leafy', new THREE.Float32BufferAttribute(this.leafy, 1));
    return g;
  }
}

/** Foliage masses gathered from sprays: one per branch on conifers, one per clump on broadleaves. */
interface Mass {
  center: THREE.Vector3;
  tip: THREE.Vector3;
  root: THREE.Vector3;
  out: THREE.Vector3;
  light: number;
  spread: number;
  n: number;
}

function massesOf(sk: TreeSkeleton, key: (l: LeafSite) => number | string): Mass[] {
  const { sky, out } = crownLight(sk);
  const groups = new Map<number | string, number[]>();
  sk.leaves.forEach((l, i) => {
    const k = key(l);
    const g = groups.get(k);
    if (g) g.push(i);
    else groups.set(k, [i]);
  });
  return [...groups.values()].map((ids) => {
    const m: Mass = { center: new THREE.Vector3(), tip: new THREE.Vector3(), root: new THREE.Vector3(), out: new THREE.Vector3(), light: 0, spread: 0, n: ids.length };
    let far = -1;
    let near = Infinity;
    for (const i of ids) {
      const l = sk.leaves[i];
      const p = new THREE.Vector3(l.p[0] + l.d[0] * l.s * 0.5, l.p[1] + l.d[1] * l.s * 0.5, l.p[2] + l.d[2] * l.s * 0.5);
      m.center.addScaledVector(p, 1 / ids.length);
      m.out.add(new THREE.Vector3(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]));
      m.light += sky[i] / ids.length;
      const r = Math.hypot(p.x, p.z);
      if (r > far) {
        far = r;
        m.tip.set(l.p[0] + l.d[0] * l.s * 0.85, l.p[1] + l.d[1] * l.s * 0.85, l.p[2] + l.d[2] * l.s * 0.85);
      }
      if (r < near) {
        near = r;
        m.root.set(l.p[0], l.p[1], l.p[2]);
      }
    }
    m.out.normalize();
    for (const i of ids) m.spread += Math.hypot(sk.leaves[i].p[0] - m.center.x, sk.leaves[i].p[1] - m.center.y, sk.leaves[i].p[2] - m.center.z) / ids.length;
    m.spread += sk.leaves[ids[0]].s * 0.35;
    return m;
  });
}

const tint = (light: number, vary: number): [number, number, number] => {
  const s = (0.64 + 0.36 * Math.pow(light, 0.75)) * vary;
  const warm = 0.93 + 0.14 * light;
  return [s * warm, s, s * (2 - warm)];
};

/** Trunk and main limbs, drawn as plain sticks. */
function sticks(sk: TreeSkeleton, shape: Silhouette, color: THREE.Color, limbs: number, sides: number): void {
  const chains = chainsOf(sk, Math.max(0.02, sk.nodes[0].r * 0.12));
  const p = (i: number) => new THREE.Vector3(...sk.nodes[i].p);
  let trunks = 0;
  let drawn = 0;
  for (const c of chains) {
    const a = p(c.nodes[0]);
    const b = p(c.nodes[c.nodes.length - 1]);
    if (c.root) {
      if (trunks++ > 2) continue;
      const mid = p(c.nodes[Math.floor(c.nodes.length * 0.5)]);
      a.y -= 0.5;
      const r = Math.max(0.09, c.r);
      if (sides > 3) {
        shape.stick(a, mid, r * 1.15, r * 0.72, sides, color);
        shape.stick(mid, b, r * 0.72, 0, sides, color);
      } else if (trunks === 1) shape.stick(a, b, r * 1.35, 0, sides, color);
    } else if (drawn < limbs) {
      drawn++;
      shape.stick(a, b, Math.max(0.05, c.r), 0, 2, color);
    }
  }
}

/**
 * Distant tree in 200–400 opaque triangles. Broadleaf crowns are loose overlapping flakes set
 * where the real foliage masses are, so the outline is ragged and sky shows through; conifers are
 * drooping blades, one for every few branches. `leafy` marks foliage so the material can colour
 * it by season.
 */
export function farGeometry(sk: TreeSkeleton, conifer: boolean, barkColor: THREE.Color, seed: number): THREE.BufferGeometry {
  const shape = new Silhouette();
  const rand = rng(seed ^ 0x1b873593);
  sticks(sk, shape, barkColor, conifer ? 0 : 9, 4);
  if (conifer) {
    const all = massesOf(sk, (l) => l.m).sort((p, q) => p.center.y - q.center.y);
    const keep = Math.min(1, 125 / all.length);
    const widen = Math.pow(1 / keep, 0.6);
    let due = 0;
    for (const m of all) {
      due += keep;
      if (due < 1) continue;
      due -= 1;
      blade(shape, m, widen, rand);
    }
  } else {
    // Clumps about a metre and a half across on a full-grown tree.
    const cell = Math.max(0.5, sk.crownRadius * 0.24);
    const all = massesOf(sk, (l) => `${Math.floor(l.p[0] / cell)},${Math.floor(l.p[1] / (cell * 0.8))},${Math.floor(l.p[2] / cell)}`).sort((p, q) => q.n - p.n);
    const kept = all.slice(0, 165);
    const share = kept[Math.floor(kept.length / 2)]?.n ?? 1;
    for (const m of kept) {
      const size = cell * (0.62 + 0.24 * Math.min(1.8, m.n / share)) * (0.85 + 0.3 * rand());
      flake(shape, m, size * 1.2, rand, rand() < 0.5);
    }
  }
  return shape.build();
}

/** A ragged four-cornered scrap of crown: two triangles, lying flat-ish or standing. */
function flake(shape: Silhouette, m: Mass, size: number, rand: () => number, lying: boolean): void {
  const turn = rand() * 6.28;
  const n = new THREE.Vector3(rand() - 0.5, (lying ? 0.7 : 0) + rand() - 0.5, rand() - 0.5).addScaledVector(m.out, 0.5).normalize();
  const a = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? UP : X).normalize();
  const b = new THREE.Vector3().crossVectors(n, a);
  const rim: THREE.Vector3[] = [];
  for (let c = 0; c < 4; c++) {
    const t = turn + (c / 4) * 6.283 + (rand() - 0.5) * 0.7;
    const r = size * (0.62 + 0.75 * rand());
    rim.push(new THREE.Vector3().copy(m.center).addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r * 0.85).addScaledVector(n, (rand() - 0.5) * size * 0.5));
  }
  const color = tint(m.light, 0.82 + 0.3 * rand());
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const soft = new THREE.Vector3().subVectors(rim[i], m.center).normalize().multiplyScalar(0.4).add(m.out).normalize();
    shape.corner(rim[i], soft, ...color, 1);
  }
}

/** One conifer branch as a drooping kite from the trunk to its tip. */
function blade(shape: Silhouette, m: Mass, widen: number, rand: () => number): void {
  const axis = new THREE.Vector3().subVectors(m.tip, m.root);
  const L = Math.max(0.15, axis.length());
  axis.divideScalar(L);
  const side = new THREE.Vector3().crossVectors(axis, UP);
  if (side.lengthSq() < 0.02) side.set(1, 0, 0);
  side.normalize();
  const half = Math.min(L * 0.62, Math.max(0.16, m.spread * 0.95)) * widen * (0.85 + 0.3 * rand());
  const roll = (rand() - 0.5) * 0.9;
  const lift = new THREE.Vector3().crossVectors(side, axis).normalize();
  const mid = m.root.clone().addScaledVector(axis, L * (0.5 + 0.2 * rand()));
  const back = m.root.clone().addScaledVector(axis, -L * 0.12);
  const l = mid.clone().addScaledVector(side, half * Math.cos(roll)).addScaledVector(lift, half * Math.sin(roll) - half * 0.22);
  const r = mid.clone().addScaledVector(side, -half * Math.cos(roll)).addScaledVector(lift, -half * Math.sin(roll) - half * 0.22);
  const vary = 0.84 + 0.3 * rand();
  const inner = tint(m.light * 0.55, vary);
  const outer = tint(Math.min(1, m.light * 1.05), vary);
  const rim = tint(m.light * 0.85, vary);
  const n = m.out.clone().addScaledVector(UP, 0.4).normalize();
  const nl = n.clone().addScaledVector(side, 0.4).normalize();
  const nr = n.clone().addScaledVector(side, -0.4).normalize();
  shape.corner(back, n, ...inner, 1);
  shape.corner(l, nl, ...rim, 1);
  shape.corner(m.tip, n, ...outer, 1);
  shape.corner(back, n, ...inner, 1);
  shape.corner(m.tip, n, ...outer, 1);
  shape.corner(r, nr, ...rim, 1);
}

/**
 * The furthest trees: at most 30 triangles, with the same attributes as {@link farGeometry}. The
 * crown is a handful of loose overlapping scraps hung where the real foliage is, so even a speck on
 * a far hillside has an uneven edge.
 */
export function puffGeometry(sk: TreeSkeleton, conifer: boolean, barkColor: THREE.Color, seed: number): THREE.BufferGeometry {
  const shape = new Silhouette();
  const rand = rng(seed ^ 0x7f4a7c15);
  const { lowest } = crownLight(sk);
  const H = sk.height;
  sticks(sk, shape, barkColor, 0, 3);

  if (conifer) {
    // Overlapping hanging scraps, each as wide as the branches at its height really reach.
    const span = Math.max(0.4, H - lowest);
    const rows = 9;
    for (let k = 0; k < rows * 3; k++) {
      const row = Math.floor(k / 3);
      const y = lowest + (span * (row + 0.7 * rand())) / rows;
      const az = k * 2.0944 + row * 1.1 + (rand() - 0.5) * 0.6;
      let reach = 0.12;
      for (const l of sk.leaves) {
        if (Math.abs(l.p[1] - y) > span * 0.07) continue;
        const x = l.p[0] + l.d[0] * l.s * 0.6;
        const z = l.p[2] + l.d[2] * l.s * 0.6;
        const along = x * Math.cos(az) + z * Math.sin(az);
        if (along > reach) reach = along;
      }
      const top = new THREE.Vector3((rand() - 0.5) * 0.15, Math.min(H, y + (span / rows) * (1.7 + 0.5 * rand())), (rand() - 0.5) * 0.15);
      const width = 0.75 + 0.35 * rand();
      const light = 0.4 + 0.3 * (row / rows);
      const vary = 0.8 + 0.3 * rand();
      const ends = [az - width, az + width].map((a) => {
        const r = reach * (0.68 + 0.42 * rand());
        return new THREE.Vector3(Math.cos(a) * r, y - reach * (0.05 + 0.2 * rand()), Math.sin(a) * r);
      });
      for (const c of [top, ends[1], ends[0]]) {
        const a = c === top ? az : Math.atan2(c.z, c.x);
        shape.corner(c, new THREE.Vector3(Math.cos(a), 0.6, Math.sin(a)).normalize(), ...tint(c === top ? light * 0.8 : light, vary), 1);
      }
    }
    return shape.build();
  }

  // Thirteen ragged flakes over the crown's real foliage masses, together big enough to fill it.
  const flakeSize = Math.sqrt((sk.crownRadius * (H - lowest) * 2.1) / 13);
  const cell = Math.max(0.6, sk.crownRadius * 0.62);
  const all = massesOf(sk, (l) => `${Math.floor(l.p[0] / cell + 0.5)},${Math.floor(l.p[1] / cell)},${Math.floor(l.p[2] / cell + 0.5)}`).sort((p, q) => q.n - p.n);
  for (let k = 0; k < 13; k++) flake(shape, all[k % all.length], flakeSize * (k < all.length ? 1 : 0.8), rand, k % 3 === 0);
  return shape.build();
}
