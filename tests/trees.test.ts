import { describe, expect, it } from 'vitest';
import { OPEN_ENV, TreeGrowth, type TreeEnv, type TreeForm, type TreeSkeleton } from '../src/world/trees/TreeGrower';
import trees from '../src/data/trees.json';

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

describe('TreeGrower', () => {
  it('is deterministic for a given seed', () => {
    const a = new TreeGrowth(oak, 42).growTo(0.6);
    const b = new TreeGrowth(oak, 42).growTo(0.6);
    expect(a.nodes.length).toBe(b.nodes.length);
    expect(a.leaves.map((l) => l.p)).toEqual(b.leaves.map((l) => l.p));
  });

  it('grows taller and more branched with age, keeping existing wood', () => {
    const g = new TreeGrowth(oak, 7);
    const young = g.growTo(0.3);
    const firstNodes = young.nodes.slice(0, young.nodes.length).map((n) => [...n.p]);
    const youngHeight = young.height;
    const youngCount = young.nodes.length;
    const old = g.growTo(0.9);
    expect(old.height).toBeGreaterThan(youngHeight * 2);
    expect(old.nodes.length).toBeGreaterThan(youngCount);
    // Incremental: earlier nodes are still in place.
    firstNodes.forEach((p, i) => expect(old.nodes[i].p).toEqual(p));
    // Never shrinks.
    expect(g.growTo(0.5).height).toBeCloseTo(old.height);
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
