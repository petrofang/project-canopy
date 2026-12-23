import { describe, expect, it } from 'vitest';
import { OPEN_ENV, TreeGrowth, type TreeEnv, type TreeForm, type TreeSkeleton } from '../src/world/trees/TreeGrower';
import trees from '../src/data/trees.json';
import * as THREE from 'three/webgpu';
import { barkGeometry, farGeometry, leafGeometry, puffGeometry } from '../src/world/trees/TreeMesher';
import { BARK_FOR_TREE } from '../src/world/Textures';
import { RENDER_TREES } from '../src/world/trees/TreeMaterials';

const forms = Object.fromEntries(trees.trees.map((t) => [t.id, t.form as TreeForm]));
const oak = forms.northern_red_oak;
const spruce = forms.red_spruce;

function leafCentroid(sk: TreeSkeleton): [number, number] {
  let x = 0;
  let z = 0;
  for (const l of sk.leaves) {
    x += l.p[0];
    z += l.p[2];
  }
  return [x / sk.leaves.length, z / sk.leaves.length];
}

function lowestLeaf(sk: TreeSkeleton): number {
  return Math.min(...sk.leaves.map((l) => l.p[1]));
}

/** Where branches leave the trunk, following the thickest wood up from the root. */
function limbOrigins(sk: TreeSkeleton): number[][] {
  const children = new Map<number, number[]>();
  sk.nodes.forEach((n, i) => children.set(n.parent, [...(children.get(n.parent) ?? []), i]));
  const out: number[][] = [];
  for (let at = 0; ; ) {
    const next = children.get(at) ?? [];
    if (!next.length) return out;
    if (at && next.length > 1) out.push(sk.nodes[at].p);
    at = next.reduce((a, b) => (sk.nodes[a].r >= sk.nodes[b].r ? a : b));
  }
}

describe('TreeGrower', () => {
  it('is deterministic for a given seed', () => {
    const a = new TreeGrowth(oak, 42).growTo(0.6);
    const b = new TreeGrowth(oak, 42).growTo(0.6);
    expect(a.nodes.length).toBe(b.nodes.length);
    expect(a.leaves.map((l) => l.p)).toEqual(b.leaves.map((l) => l.p));
  });

  it('grows taller and more branched with age, and never shrinks', () => {
    const g = new TreeGrowth(oak, 7);
    const young = g.growTo(0.3);
    const old = g.growTo(0.9);
    expect(old.height).toBeGreaterThan(young.height * 2);
    expect(old.nodes.length).toBeGreaterThan(young.nodes.length);
    expect(g.growTo(0.5).height).toBeCloseTo(old.height);
  });

  it('keeps every limb in its place on the trunk until the rising crown sheds it', () => {
    for (const t of trees.trees) {
      const g = new TreeGrowth(t.form as TreeForm, 7);
      const first = g.growTo(0.6);
      // Above this the trunk divides, and those leaders do change as the tree grows on.
      const form = t.form as TreeForm;
      const divides = form.kind === 'conifer' ? 0.8 : (form.crownBase + (1 - form.crownBase) * form.leader) * 0.95;
      const young = limbOrigins(first).filter((p) => p[1] < first.height * divides);
      const old = limbOrigins(g.growTo(0.7));
      const lowest = Math.min(...old.map((p) => p[1]));
      const kept = young.filter((p) => p[1] > lowest - 1e-6);
      const moved = kept.filter((p) => !old.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6));
      expect(kept.length, t.id).toBeGreaterThan(0);
      expect(moved.length, t.id).toBe(0);
    }
  });

  it('leans its crown away from a crowding neighbour toward the light', () => {
    const crowded: TreeEnv = { openness: 0.6, lightX: 0, lightZ: 0, neighbors: [{ x: 4, z: 0, r: 5 }] };
    const sk = new TreeGrowth(oak, 3).growTo(0.8, crowded);
    expect(leafCentroid(sk)[0]).toBeLessThan(-0.5);
    const sp = new TreeGrowth(spruce, 3).growTo(0.8, crowded);
    expect(leafCentroid(sp)[0]).toBeLessThan(-0.1);
  });

  it('forest-grown trees are narrower with a higher crown base than open-grown', () => {
    const forest: TreeEnv = { openness: 0, lightX: 0, lightZ: 0, neighbors: [] };
    for (const form of [oak, spruce]) {
      const open = new TreeGrowth(form, 11).growTo(0.8, OPEN_ENV);
      const closed = new TreeGrowth(form, 11).growTo(0.8, forest);
      expect(closed.crownRadius).toBeLessThan(open.crownRadius);
      expect(lowestLeaf(closed)).toBeGreaterThan(lowestLeaf(open));
    }
  });

  it('every species grows a plausible skeleton', () => {
    for (const t of trees.trees) {
      const sk = new TreeGrowth(t.form as TreeForm, 5).growTo(1);
      expect(sk.height, t.id).toBeGreaterThan(10);
      expect(sk.leaves.length, t.id).toBeGreaterThan(40);
      expect(sk.nodes.every((n) => Number.isFinite(n.r) && n.r > 0), t.id).toBe(true);
    }
  });
});

describe('tree meshes', () => {
  const triangles = (g: THREE.BufferGeometry) => (g.index ?? g.getAttribute('position')).count / 3;
  const white = new THREE.Color(1, 1, 1);

  it('stay within the triangle budget at every detail level, for every species', { timeout: 30000 }, () => {
    for (const t of RENDER_TREES) {
      const conifer = t.type === 'conifer';
      for (const seed of [2, 808]) {
        for (const openness of [0.15, 1]) {
          const label = `${t.id} seed ${seed} openness ${openness}`;
          const sk = new TreeGrowth(t.form, seed).growTo(1.1, { ...OPEN_ENV, openness });
          const near = triangles(barkGeometry(sk, 0.012, BARK_FOR_TREE[t.id], seed)) + triangles(leafGeometry(sk, seed));
          const far = farGeometry(sk, conifer, white, seed);
          const puff = puffGeometry(sk, conifer, white, seed);
          expect(near, label).toBeLessThanOrEqual(7000);
          expect(triangles(leafGeometry(sk, seed, 3)), label).toBeLessThan(near * 0.3);
          expect(triangles(far), label).toBeLessThanOrEqual(400);
          expect(triangles(puff), label).toBeLessThanOrEqual(30);
          expect(Object.keys(puff.attributes), label).toEqual(Object.keys(far.attributes));
        }
      }
    }
  });
});
