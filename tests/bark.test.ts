import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import trees from '../src/data/trees.json';
import { OPEN_ENV, TreeGrowth, type TreeEnv, type TreeForm } from '../src/world/trees/TreeGrower';
import { BARK_FOR_TREE } from '../src/world/Textures';
import { barkGeometry } from '../src/world/trees/TreeMesher';

const FOREST: TreeEnv = { openness: 0.15, lightX: 0.6, lightZ: 0.8, neighbors: [] };
const SEEDS = [1, 7, 42, 303, 1919];
const broadleaves = trees.trees.filter((t) => t.type === 'broadleaf');
const deg = THREE.MathUtils.radToDeg;

interface Ring {
  first: number;
  /** Vertices round the ring; the last repeats the first so the texture can wrap. */
  points: THREE.Vector3[];
  center: THREE.Vector3;
  normal: THREE.Vector3;
}

/** Reads rings back from the finished mesh: a ring is a run of vertices at one height of the bark texture. */
function tubesOf(g: THREE.BufferGeometry): Ring[][] {
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const index = g.index!.array;
  const ringOf = new Int32Array(pos.count);
  const rings: Ring[] = [];
  for (let i = 0; i < pos.count; ) {
    const points: THREE.Vector3[] = [];
    const first = i;
    do {
      ringOf[i] = rings.length;
      points.push(new THREE.Vector3().fromBufferAttribute(pos, i++));
    } while (i < pos.count && uv.getY(i) === uv.getY(first));
    const center = new THREE.Vector3();
    for (const p of points.slice(1)) center.addScaledVector(p, 1 / (points.length - 1));
    const normal = new THREE.Vector3();
    for (let k = 1; k < points.length; k++) normal.add(points[k - 1].clone().sub(center).cross(points[k].clone().sub(center)));
    rings.push({ first, points, center, normal: normal.normalize() });
  }
  // Rings belong to one tube only where triangles really join them.
  const joined = new Set<number>();
  for (let t = 0; t < index.length; t += 3) {
    const r = [ringOf[index[t]], ringOf[index[t + 1]], ringOf[index[t + 2]]];
    const lo = Math.min(...r);
    if (Math.max(...r) - lo !== 1) throw new Error('a triangle must join two neighbouring rings');
    joined.add(lo);
  }
  const tubes: Ring[][] = [];
  rings.forEach((ring, i) => (i && joined.has(i - 1) ? tubes[tubes.length - 1].push(ring) : tubes.push([ring])));
  return tubes;
}

/** Largest turn (degrees) of a vertex about the limb between two rings, beyond the limb's own bend. */
function twist(a: Ring, b: Ring): number {
  const bend = new THREE.Quaternion().setFromUnitVectors(a.normal, b.normal);
  let worst = 0;
  for (let k = 0; k < a.points.length; k++) {
    const p = a.points[k].clone().sub(a.center).applyQuaternion(bend).projectOnPlane(b.normal);
    const q = b.points[k].clone().sub(b.center).projectOnPlane(b.normal);
    worst = Math.max(worst, deg(p.angleTo(q)));
  }
  return worst;
}

function forEachTree(check: (tubes: Ring[][], g: THREE.BufferGeometry, label: string) => void): void {
  for (const t of broadleaves) {
    for (const seed of SEEDS) {
      for (const env of [OPEN_ENV, FOREST]) {
        const sk = new TreeGrowth(t.form as TreeForm, seed).growTo(1, env);
        for (const minRadius of [0.012, 0.035, 0.08]) {
          const g = barkGeometry(sk, minRadius, BARK_FOR_TREE[t.id], seed);
          check(tubesOf(g), g, `${t.id} seed ${seed} openness ${env.openness} detail ${minRadius}`);
        }
      }
    }
  }
}

describe('barkGeometry', () => {
  it('never twists a trunk or limb into a ribbon', { timeout: 30000 }, () => {
    forEachTree((tubes, _g, label) => {
      let worst = 0;
      for (const tube of tubes) for (let k = 1; k < tube.length; k++) worst = Math.max(worst, twist(tube[k - 1], tube[k]));
      expect(worst, label).toBeLessThan(15);
    });
  });

  it('builds each trunk as one closed tube from the ground to its top', { timeout: 30000 }, () => {
    forEachTree((tubes, g, label) => {
      const [trunk] = tubes;
      expect(trunk[0].center.y, label).toBeLessThan(0);
      expect(trunk.length, label).toBeGreaterThan(4);
      // The bark texture's join must be exactly closed all the way up.
      const seam = Math.max(...trunk.map((ring) => ring.points[0].distanceTo(ring.points[ring.points.length - 1])));
      expect(seam, label).toBeLessThan(1e-5);
      // Every edge round an inner ring is shared by the segment below and the one above.
      const used = new Map<string, number>();
      const index = g.index!.array;
      for (let t = 0; t < index.length; t += 3) {
        for (let e = 0; e < 3; e++) {
          const [a, b] = [index[t + e], index[t + ((e + 1) % 3)]];
          const key = a < b ? `${a},${b}` : `${b},${a}`;
          used.set(key, (used.get(key) ?? 0) + 1);
        }
      }
      let open = 0;
      for (const ring of trunk.slice(1, -1)) for (let k = 1; k < ring.points.length; k++) if (used.get(`${ring.first + k - 1},${ring.first + k}`) !== 2) open++;
      expect(open, label).toBe(0);
    });
  });
});
