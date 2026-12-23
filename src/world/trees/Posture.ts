/**
 * How a grown tree carries itself: how stout it is for its height, how far it leans, whether it lost its top or bears an
 * open burn. The stand history knows all of this; here it becomes something the player can see and reason from.
 */
import * as THREE from 'three/webgpu';
import { attribute, mix, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import type { GrownTree } from '../../nature/Forest';
import { rnd } from '../../nature/noise';
import { surfaceTexture } from '../evidence/EvidenceTextures';
import { MatteMaterial } from '../MatteMaterial';
import { rng, type TreeNode, type TreeSkeleton, type Vec3 } from './TreeGrower';
import { RENDER_TREES } from './TreeMaterials';

/** Trunk diameter (cm) of each kind as drawn in the forest, at full size. */
const DRAWN_CM = new Map(RENDER_TREES.map((r) => [r.id, r.form.girth * (0.012 + 0.0098 * r.form.height * 0.95) * 170]));
/** Steepest leans (rad): trees the great wind pushed over, shoots from a stump, birches bowed by ice. */
const LEAN = { wind: 0.2, shoot: 0.1, ice: 0.3 };

type Stance = Pick<GrownTree, 'id' | 'scale' | 'seed'> & Partial<Pick<GrownTree, 'dbhCm' | 'lean' | 'sprout'>>;

/** Width of trunk and crown relative to the usual for its height. */
export function girthOf(t: Stance): number {
  const drawn = (DRAWN_CM.get(t.id) ?? 40) * t.scale;
  // Crowns are drawn from the same shape, so the difference is kept to what a crown can bear.
  return t.dbhCm === undefined ? 1 : Math.min(1.36, Math.max(0.88, 0.64 + (0.46 * t.dbhCm) / drawn));
}

/** Radius (m) of the trunk as drawn where it meets the ground, leaving out the flare of the roots. */
export function footOf(t: Stance): number {
  return ((DRAWN_CM.get(t.id) ?? 40) / 170) * 1.116 * t.scale * girthOf(t);
}

/** Metres the trunk moves sideways for each metre it rises: [east, south]. */
export function leanOf(t: Stance): [number, number] {
  if (t.lean == null) return [0, 0];
  const most = t.sprout ? LEAN.shoot : t.id.endsWith('birch') && (t.dbhCm ?? 99) < 30 && t.scale < 0.8 ? LEAN.ice : LEAN.wind;
  const slope = Math.tan(most * (0.65 + 0.35 * rnd(t.seed * 1.7 + 3)));
  return [Math.cos(t.lean) * slope, Math.sin(t.lean) * slope];
}

const UP = new THREE.Vector3(0, 1, 0);

/** Sets a tree up where it stands. `turn` is about its own trunk, in radians. */
export function stand(t: Stance & { x: number; y: number; z: number }, turn: number, stretch: number, out: THREE.Matrix4): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, turn);
  const [lx, lz] = leanOf(t);
  if (lx || lz) q.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(lx, 1, lz).normalize()));
  const wide = t.scale * girthOf(t);
  return out.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(wide, t.scale * stretch, wide));
}

/** Share of its height at which a tree's top snapped, and where the side branch that took over now ends. */
const SNAP = 0.7;
const NEW_TOP = 0.8;

/** The same tree, a quarter of a century after ice took its top: a splintered stub, and a side branch turned leader. */
export function breakTop(sk: TreeSkeleton, seed: number): TreeSkeleton {
  const { nodes, height: H } = sk;
  const snap = H * SNAP;
  const tip = nodes.reduce((best, n, i) => (n.p[1] > nodes[best].p[1] ? i : best), 0);
  const leader: number[] = [];
  for (let i = tip; i >= 0; i = nodes[i].parent) leader.unshift(i);
  const rand = rng(seed + 77);

  const kept: TreeNode[] = [];
  const now = new Int32Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => {
    if (i && (now[n.parent] < 0 || n.p[1] > snap || (n.p[1] > snap - H * 0.13 && !leader.includes(i)))) return;
    now[i] = kept.push({ ...n, parent: i ? now[n.parent] : -1 }) - 1;
  });
  // Bare for a couple of metres below the break, where the limbs came down with the top.
  const leaves = sk.leaves.filter((l) => l.p[1] < snap - H * 0.13);

  // The stub ends in a spike of torn wood, well above the last living branch.
  const stub = leader.filter((i) => now[i] >= 0).at(-1)!;
  const top = nodes[stub];
  kept.push({ p: [top.p[0] + (rand() - 0.5) * 0.1, snap + H * 0.02, top.p[2]], parent: now[stub], r: top.r * 0.85, alive: true });

  // What was the tip of the tree, a little smaller, now stands on an elbow of what was a branch.
  const crownFrom = H * 0.76;
  const old = leader.find((i) => nodes[i].p[1] >= crownFrom) ?? tip;
  const from = leader.findLast((i) => now[i] >= 0 && nodes[i].p[1] < snap - H * 0.17) ?? stub;
  const turn = rand() * 6.28;
  const out: Vec3 = [Math.cos(turn), 0, Math.sin(turn)];
  const reach = H * 0.1;
  const base = nodes[from].p;
  const stout = nodes[from].r * 0.5;
  let last = now[from];
  for (const [along, rise] of [[0.5, 0.1], [0.92, 0.42], [1.02, 1]] as const) {
    last = kept.push({ p: [base[0] + out[0] * reach * along, base[1] + rise * H * 0.09, base[2] + out[2] * reach * along], parent: last, r: stout * (1.1 - rise * 0.25), alive: true }) - 1;
  }
  const foot = kept[last].p;
  const size = (H * NEW_TOP - foot[1]) / Math.max(0.1, H - nodes[old].p[1]);
  const carry = (p: Vec3): Vec3 => [foot[0] + (p[0] - nodes[old].p[0]) * size * 0.9, foot[1] + (p[1] - nodes[old].p[1]) * size, foot[2] + (p[2] - nodes[old].p[2]) * size * 0.9];
  const moved = new Int32Array(nodes.length).fill(-1);
  moved[old] = last;
  nodes.forEach((n, i) => {
    if (i <= old || n.parent < 0 || moved[n.parent] < 0) return;
    moved[i] = kept.push({ p: carry(n.p), parent: moved[n.parent], r: Math.min(n.r * size, stout * 0.9), alive: n.alive }) - 1;
  });
  for (const l of sk.leaves) if (l.p[1] > nodes[old].p[1]) leaves.push({ ...l, p: carry(l.p), s: l.s * Math.min(1, size) });
  return { nodes: kept, leaves, height: H, crownRadius: sk.crownRadius };
}

/* ------------------------------------------------------------------- burns */

/** Height (m, on a full-sized tree) and half-width (rad, at the ground) of an open burn. */
const SCAR_H = 2;
const SCAR_HALF = 0.85;
const ROWS = 16;
const COLS = 14;

/**
 * An open burn fitted to the foot of a trunk, facing its local +x: silvered wood, char at the edges, and the lip of
 * live wood that has been closing over it. It lies on the bark, found by looking in at the trunk from outside.
 */
export function scarGeometry(bark: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = bark.attributes.position;
  const idx = bark.index!;
  const tris: THREE.Triangle[] = [];
  for (let k = 0; k < idx.count; k += 3) {
    const v = [0, 1, 2].map((o) => new THREE.Vector3().fromBufferAttribute(at, idx.getX(k + o)));
    if (v.some((p) => p.y < SCAR_H + 1 && Math.hypot(p.x, p.z) < 1.8) && Math.min(...v.map((p) => p.y)) < SCAR_H + 0.2) tris.push(new THREE.Triangle(v[0], v[1], v[2]));
  }
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const surface = (angle: number, h: number): number => {
    const dir = new THREE.Vector3(-Math.cos(angle), 0, -Math.sin(angle));
    ray.set(new THREE.Vector3(Math.cos(angle) * 3, h, Math.sin(angle) * 3), dir);
    let r = 0;
    for (const t of tris) if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) r = Math.max(r, Math.hypot(hit.x, hit.z));
    return r;
  };
  const pos: number[] = [];
  const aux: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= ROWS; j++) {
    const v = j / ROWS;
    const h = 0.02 + v * SCAR_H;
    // Nothing burns to a ruled line.
    const half = SCAR_HALF * Math.max(0.05, 1 - v) ** 0.7 * (1 + 0.09 * Math.sin(h * 7.3) + 0.06 * Math.sin(h * 15 + 1));
    for (let i = 0; i <= COLS; i++) {
      const u = (i / COLS) * 2 - 1;
      const a = u * half * 1.28;
      const across = Math.abs(u) * 1.28;
      // The lip stands proud of the bark; the wood within sits just on it.
      const lip = Math.exp(-(((across - 1.02) / 0.13) ** 2)) * (1 - v * 0.5);
      const edge = i === 0 || i === COLS || j === ROWS;
      const r = Math.max(0.1, surface(a, h)) + (edge ? -0.03 : 0.012 + 0.055 * lip);
      pos.push(Math.cos(a) * r, h, Math.sin(a) * r);
      const char = Math.max(THREE.MathUtils.smoothstep(across + 0.08 * Math.sin(h * 11), 0.45, 0.8), 1 - THREE.MathUtils.smoothstep(h + 0.16 * Math.sin(a * 9), 0.3, 1.05), 0.8 * THREE.MathUtils.smoothstep(v, 0.7, 0.95));
      aux.push(char, THREE.MathUtils.smoothstep(across, 0.9, 1.04));
      uvs.push(a * r, h);
    }
  }
  const n = COLS + 1;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) index.push(j * n + i, (j + 1) * n + i, j * n + i + 1, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('burn', new THREE.Float32BufferAttribute(aux, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

let burn: MatteMaterial | null = null;

export function scarMaterial(): MatteMaterial {
  if (burn) return burn;
  burn = new MatteMaterial({ side: THREE.DoubleSide });
  const marks = attribute('burn', 'vec2');
  const grain = texture(surfaceTexture('wood'), uv().div(vec2(0.32, 1.7))).rgb;
  const bare = grain.mul(vec3(0.62, 0.55, 0.47));
  const burnt = grain.mul(0.11).add(0.004);
  const lip = grain.mul(vec3(0.5, 0.42, 0.35));
  burn.colorNode = mix(mix(bare, burnt, marks.x), lip, smoothstep(0.3, 0.9, marks.y));
  burn.name = 'fire-scar';
  return burn;
}
