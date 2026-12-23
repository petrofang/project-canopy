import * as THREE from 'three/webgpu';
import { rng, type TreeSkeleton, type Vec3 } from './TreeGrower';

export interface TreeGeometries {
  bark: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
}

const UP = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);

function basis(dir: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3): void {
  u.crossVectors(dir, Math.abs(dir.y) < 0.95 ? UP : X).normalize();
  v.crossVectors(dir, u).normalize();
}

/**
 * Bark: a tapered tube per skeleton segment, skipping twigs thinner than `minRadius`
 * (foliage hides them). Each limb starts at its own radius, the main axis at its parent's.
 */
export function barkGeometry(sk: TreeSkeleton, minRadius: number, color: THREE.Color, seed: number): THREE.BufferGeometry {
  const nodes = sk.nodes;
  const mainChild = new Int32Array(nodes.length).fill(-1);
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n.alive || n.parent < 0) continue;
    const m = mainChild[n.parent];
    if (m < 0 || n.r > nodes[m].r) mainChild[n.parent] = i;
  }
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const rand = rng(seed ^ 0x2545f491);
  const dir = new THREE.Vector3();
  const prevDir = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const ring = (c: Vec3, d: THREE.Vector3, r: number, sides: number, shade: number) => {
    basis(d, u, v);
    const start = pos.length / 3;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      tmp.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      pos.push(c[0] + tmp.x * r, c[1] + tmp.y * r, c[2] + tmp.z * r);
      nrm.push(tmp.x, tmp.y, tmp.z);
      col.push(color.r * shade, color.g * shade, color.b * shade);
    }
    return start;
  };
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n.alive || n.parent < 0 || n.r < minRadius) continue;
    const par = nodes[n.parent];
    const P = par.p;
    const C = n.p;
    dir.set(C[0] - P[0], C[1] - P[1], C[2] - P[2]);
    const L = dir.length();
    if (L < 1e-4) continue;
    dir.divideScalar(L);
    const main = mainChild[n.parent] === i;
    let r0 = main ? par.r : Math.min(par.r, n.r * 1.12);
    // Root flare where the trunk meets the ground.
    if (n.parent === 0) r0 *= 1.35;
    const sides = r0 > 0.14 ? 9 : r0 > 0.05 ? 6 : 4;
    // Main-axis rings bend halfway between segments to close joint gaps.
    if (main && par.parent >= 0) {
      const gp = nodes[par.parent].p;
      prevDir.set(P[0] - gp[0], P[1] - gp[1], P[2] - gp[2]).normalize().add(dir).normalize();
    } else prevDir.copy(dir);
    const shade = 0.86 + rand() * 0.2;
    const a = ring(P, prevDir, r0, sides, shade);
    const b = ring(C, dir, n.r, sides, shade);
    for (let s = 0; s < sides; s++) idx.push(a + s, b + s, a + s + 1, a + s + 1, b + s, b + s + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/**
 * Foliage cards: two crossed quads per leaf site (broadleaf shoots, spruce brush), or a flat
 * spray plus a tilted one (hemlock, fir). Normals bend toward the crown's outside so the
 * canopy shades as a soft volume, darker within. `stride` keeps every nth leaf site, enlarged to
 * cover for the missing ones: the same crown at a fraction of the cost.
 */
export function leafGeometry(sk: TreeSkeleton, seed: number, stride = 1): THREE.BufferGeometry {
  const leaves = sk.leaves;
  const pos: number[] = [];
  const nrm: number[] = [];
  const uvs: number[] = [];
  const col: number[] = [];
  const seeds: number[] = [];
  const idx: number[] = [];
  const rand = rng(seed ^ 0x68e31da4);
  const center = new THREE.Vector3();
  for (const l of leaves) center.add(tmpV(l.p));
  center.divideScalar(Math.max(1, leaves.length));
  let reach = 0.5;
  for (const l of leaves) reach = Math.max(reach, tmpV(l.p).distanceTo(center));

  const d = new THREE.Vector3();
  const side = new THREE.Vector3();
  const face = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const base = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const quad = (s: number, shade: number, cardSeed: number) => {
    face.crossVectors(side, d).normalize();
    const start = pos.length / 3;
    for (const [cu, cv] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      corner.copy(base).addScaledVector(side, (cu - 0.5) * s).addScaledVector(d, cv * s);
      pos.push(corner.x, corner.y, corner.z);
      radial.copy(corner).sub(center).normalize();
      // Face normal oriented outward, then bent strongly toward the crown radial.
      const f = face.dot(radial) < 0 ? -1 : 1;
      radial.multiplyScalar(0.7).addScaledVector(face, f * 0.3).normalize();
      nrm.push(radial.x, radial.y, radial.z);
      uvs.push(cu, cv);
      col.push(shade, shade, shade);
      seeds.push(cardSeed);
    }
    idx.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  };

  const grow = Math.sqrt(stride);
  for (let li = 0; li < leaves.length; li++) {
    const l = leaves[li];
    if (li % stride) {
      // Spend the same random numbers, so the cards that stay look identical at every detail level.
      for (let k = 0; k < 3; k++) rand();
      continue;
    }
    d.set(l.d[0], l.d[1], l.d[2]).normalize();
    const s = l.s * grow;
    base.set(l.p[0], l.p[1], l.p[2]).addScaledVector(d, -s * 0.12);
    // Interior foliage is shaded by the outer crown.
    const depth = tmpV(l.p).distanceTo(center) / reach;
    const shade = (0.5 + 0.5 * Math.min(1, depth)) * (0.9 + rand() * 0.2);
    const cardSeed = rand();
    if (l.flat) {
      side.crossVectors(d, UP);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      quad(s, shade, cardSeed);
      q.setFromAxisAngle(d, 1.05 + rand() * 0.3);
      side.applyQuaternion(q);
      quad(s * 0.85, shade * 0.92, cardSeed);
    } else {
      side.crossVectors(d, Math.abs(d.y) < 0.95 ? UP : X).normalize();
      q.setFromAxisAngle(d, rand() * Math.PI);
      side.applyQuaternion(q);
      quad(s, shade, cardSeed);
      q.setFromAxisAngle(d, Math.PI / 2);
      side.applyQuaternion(q);
      quad(s, shade, cardSeed);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  g.setIndex(idx);
  return g;
}

const _v = new THREE.Vector3();
function tmpV(p: Vec3): THREE.Vector3 {
  return _v.set(p[0], p[1], p[2]);
}

/**
 * Distant silhouette (a few hundred triangles): crown blobs clustered from the grown foliage
 * for broadleaves, stacked ragged cones for conifers, on a simple trunk. `leafy` marks crown
 * vertices so the material can tint them by season.
 */
export function farGeometry(sk: TreeSkeleton, conifer: boolean, barkColor: THREE.Color, seed: number): THREE.BufferGeometry {
  const parts: Array<{ g: THREE.BufferGeometry; leafy: number; color: THREE.Color; center?: THREE.Vector3 }> = [];
  const rand = rng(seed ^ 0x1b873593);
  const H = sk.height;
  const leaves = sk.leaves;
  let lowest = H;
  for (const l of leaves) lowest = Math.min(lowest, l.p[1]);
  const trunkTop = conifer ? H * 0.9 : Math.max(lowest + (H - lowest) * 0.35, H * 0.4);
  const trunkR = Math.max(0.12, sk.nodes[0].r * 0.9);
  parts.push({ g: new THREE.CylinderGeometry(trunkR * 0.35, trunkR, trunkTop, 6, 1, true).translate(0, trunkTop / 2, 0), leafy: 0, color: barkColor });

  if (conifer) {
    // Measure the crown's radius in height bands and stack a cone per band.
    const bands = 4;
    const span = Math.max(1, H - lowest);
    for (let b = 0; b < bands; b++) {
      const y0 = lowest + (span * b) / bands;
      const y1 = b === bands - 1 ? H + 0.4 : lowest + (span * (b + 1.35)) / bands;
      let r = 0.3;
      for (const l of leaves) if (l.p[1] >= y0 - 0.5 && l.p[1] < y0 + span / bands) r = Math.max(r, Math.hypot(l.p[0], l.p[2]) + l.s * 0.3);
      const cone = new THREE.ConeGeometry(r, y1 - y0, 8, 1, true).translate(0, (y0 + y1) / 2 - 0.2, 0);
      jitter(cone, rand, r * 0.12);
      parts.push({ g: cone, leafy: 1, color: new THREE.Color(1, 1, 1) });
    }
  } else {
    // Cluster foliage into coarse cells; each becomes one low-poly blob.
    const cell = Math.max(1.6, sk.crownRadius * 0.85);
    const cells = new Map<string, { x: number; y: number; z: number; n: number; s: number }>();
    for (const l of leaves) {
      const key = `${Math.floor(l.p[0] / cell)},${Math.floor(l.p[1] / cell)},${Math.floor(l.p[2] / cell)}`;
      const c = cells.get(key) ?? { x: 0, y: 0, z: 0, n: 0, s: 0 };
      c.x += l.p[0];
      c.y += l.p[1];
      c.z += l.p[2];
      c.s += l.s;
      c.n++;
      cells.set(key, c);
    }
    const blobs = [...cells.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 16);
    for (const c of blobs) {
      const r = Math.min(cell * 0.95, cell * 0.45 + (c.s / c.n) * 0.5);
      const center = new THREE.Vector3(c.x / c.n, c.y / c.n, c.z / c.n);
      const blob = new THREE.IcosahedronGeometry(r, 0).translate(center.x, center.y, center.z);
      jitter(blob, rand, r * 0.18);
      parts.push({ g: blob, leafy: 1, color: new THREE.Color(1, 1, 1), center });
    }
  }

  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const leafy: number[] = [];
  const center = new THREE.Vector3(0, (lowest + H) / 2, 0);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const radial = new THREE.Vector3();
  for (const part of parts) {
    // Smooth normals: indexed parts share vertices; blobs take normals from their own centre.
    if (part.g.index) part.g.computeVertexNormals();
    const g = part.g.index ? part.g.toNonIndexed() : part.g;
    if (!g.attributes.normal) g.computeVertexNormals();
    const gp = g.attributes.position as THREE.BufferAttribute;
    const gn = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < gp.count; i++) {
      p.fromBufferAttribute(gp, i);
      n.fromBufferAttribute(gn, i);
      let shade = 1;
      if (part.leafy) {
        if (part.center) n.copy(p).sub(part.center).normalize();
        // Soft crown lighting: normals lean toward the whole crown's outward direction.
        radial.copy(p).sub(center).normalize();
        n.lerp(radial, 0.55).normalize();
        shade = 0.6 + 0.4 * THREE.MathUtils.clamp(n.y * 0.5 + 0.5, 0, 1);
      }
      pos.push(p.x, p.y, p.z);
      nrm.push(n.x, n.y, n.z);
      col.push(part.color.r * shade, part.color.g * shade, part.color.b * shade);
      leafy.push(part.leafy);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('leafy', new THREE.Float32BufferAttribute(leafy, 1));
  return g;
}

function jitter(g: THREE.BufferGeometry, rand: () => number, amount: number): void {
  const pos = g.attributes.position as THREE.BufferAttribute;
  // Displace shared positions identically so the low-poly surface stays closed.
  const offsets = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = offsets.get(key);
    if (!o) offsets.set(key, (o = [(rand() - 0.5) * amount * 2, (rand() - 0.5) * amount, (rand() - 0.5) * amount * 2]));
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
}
