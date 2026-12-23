import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { EVIDENCE_IDS, type EvidenceId } from '../src/nature/types';
import { buildEvidence } from '../src/world/evidence/EvidenceModels';

const slope = (x: number, z: number) => 0.16 * x - 0.11 * z + 0.05 * Math.sin(x * 0.7 + z * 0.4);

/** Stumps and patches of floor; everything else is a tree, a group or a structure. */
const SMALL = new Set<EvidenceId>(['smooth_forest_floor', 'pillow_and_cradle', 'cut_stump', 'decayed_stump', 'beaver_stump', 'logging_road', 'snapped_trunk']);
/** Long pieces that must follow the ground all along their length (X). */
const DRAPED: Partial<Record<EvidenceId, number>> = { stone_wall_large: 6, stone_wall_small: 6, nurse_log: 3, beaver_dam: 6.5, logging_road: 3 };

const meshes = (o: THREE.Object3D) => o.children as THREE.Mesh[];
const sameShape = (a: THREE.Object3D, b: THREE.Object3D) =>
  meshes(a).length === meshes(b).length &&
  meshes(a).every((m, i) => {
    const [p, q] = [m, meshes(b)[i]].map((x) => x.geometry.attributes.position.array);
    return p.length === q.length && p.every((v, k) => v === q[k]);
  });
const triangles = (o: THREE.Object3D) => meshes(o).reduce((n, m) => n + m.geometry.index!.count / 3, 0);

function* vertices(o: THREE.Object3D, only?: RegExp): Generator<[number, number, number]> {
  for (const m of meshes(o)) {
    if (only && !only.test(m.name)) continue;
    const a = m.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) yield [a[i], a[i + 1], a[i + 2]];
  }
}

describe('landscape evidence', () => {
  it.each(EVIDENCE_IDS)('%s builds, sits on sloping ground and stays within budget', (id) => {
    const { object, focus, viewFrom } = buildEvidence(id, 11, slope);
    for (const m of meshes(object)) {
      for (const [name, attribute] of Object.entries(m.geometry.attributes)) {
        expect(attribute.array.every(Number.isFinite), `${m.name} ${name}`).toBe(true);
      }
    }
    expect(triangles(object)).toBeLessThanOrEqual(SMALL.has(id) ? 2000 : 6000);

    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeLessThan(24);
    expect(box.expandByScalar(0.2).containsPoint(new THREE.Vector3(focus.x, focus.y, focus.z))).toBe(true);
    expect(meshes(object).every((m) => m.receiveShadow) && meshes(object).some((m) => m.castShadow)).toBe(true);
    expect(focus.radius).toBeGreaterThan(0.3);
    expect(Math.hypot(viewFrom.x, viewFrom.z)).toBeCloseTo(1);

    let lowest = Infinity;
    for (const [x, y, z] of vertices(object)) lowest = Math.min(lowest, y - slope(x, z));
    expect(lowest, 'floats').toBeLessThan(0.02);
    expect(lowest, 'buried').toBeGreaterThan(-1.7);

    const reach = DRAPED[id];
    if (reach) {
      for (let x = -reach; x <= reach; x++) {
        let gap = Infinity;
        for (const [vx, vy, vz] of vertices(object)) if (Math.abs(vx - x) < 0.6) gap = Math.min(gap, vy - slope(vx, vz));
        expect(gap, `gap under x = ${x}`).toBeLessThan(0.05);
      }
    }
  });

  it('is deterministic, varies with the seed and shares its materials', () => {
    for (const id of EVIDENCE_IDS) {
      const a = buildEvidence(id, 3, slope);
      const b = buildEvidence(id, 3, slope);
      expect(sameShape(a.object, b.object), id).toBe(true);
      expect(a.focus).toEqual(b.focus);
      expect(sameShape(buildEvidence(id, 4, slope).object, a.object), id).toBe(false);
      meshes(a.object).forEach((m, i) => expect(m.material).toBe(meshes(b.object)[i].material));
    }
  });

  it('stays within budget whatever the seed', () => {
    for (const id of EVIDENCE_IDS) {
      for (let seed = 20; seed < 25; seed++) {
        const n = triangles(buildEvidence(id, seed, () => 0).object);
        expect(n, `${id} seed ${seed}`).toBeLessThanOrEqual(SMALL.has(id) ? 2100 : 6300);
      }
    }
  }, 30000);

  it('puts the fire scar on the uphill side', () => {
    for (const [gx, gz] of [[0.2, 0], [-0.1, 0.2], [0, -0.3]]) {
      const { focus, viewFrom } = buildEvidence('fire_scar', 5, (x, z) => gx * x + gz * z);
      expect(viewFrom.x * gx + viewFrom.z * gz).toBeCloseTo(Math.hypot(gx, gz));
      expect(focus.x * gx + focus.z * gz).toBeGreaterThan(0);
    }
  });

  it('leaves no foliage between hedged seedlings and the browse line', () => {
    const { object } = buildEvidence('deer_browse_line', 9, slope);
    const heights = [...vertices(object, /leaves|needles/)].map(([x, y, z]) => y - slope(x, z));
    expect(heights.filter((h) => h > 0.6 && h < 1.1)).toHaveLength(0);
    expect(heights.filter((h) => h > 1.4 && h < 2).length).toBeGreaterThan(50);
  });
});
