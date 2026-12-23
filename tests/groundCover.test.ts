import { describe, expect, it } from 'vitest';
import { COVERS, CanopyMap, GroundCover, groundPoint, reachCover, type CoverId } from '../src/nature/GroundCover';
import { createValley } from '../src/nature/StreamLine';
import type { PlaceId } from '../src/nature/Land';
import { GroundWear } from '../src/world/GroundWear';

const { land } = createValley();
const weight = (w: Float32Array, id: CoverId) => w[COVERS.indexOf(id)];

/** Share of each cover over a patch of ground around a place. */
function around(cover: GroundCover, id: PlaceId, radius: number): Record<CoverId, number> {
  const { x, z } = land.place(id);
  const sum = new Float32Array(COVERS.length);
  const p = groundPoint();
  for (let i = -6; i <= 6; i++) {
    for (let j = -6; j <= 6; j++) {
      const [px, pz] = [x + (i / 6) * radius, z + (j / 6) * radius];
      cover.at(px, pz, land.height(px, pz), 1, p);
      const total = p.weights.reduce((a, b) => a + b, 0);
      expect(total).toBeGreaterThan(0.4);
      p.weights.forEach((w, k) => (sum[k] += w / total / 169));
    }
  }
  return Object.fromEntries(COVERS.map((c, k) => [c, sum[k]])) as Record<CoverId, number>;
}

describe('ground cover', () => {
  const bare = new GroundCover(land);

  it('gives each community its own floor', () => {
    expect(around(bare, 'cove', 30).hardwood_litter).toBeGreaterThan(0.5);
    const spruce = around(bare, 'spruce', 40);
    expect(spruce.needle_duff + spruce.feather_moss).toBeGreaterThan(0.7);
    expect(around(bare, 'farm', 40).meadow_turf).toBeGreaterThan(0.6);
    const summit = around(bare, 'summit', 50);
    expect(summit.alpine_turf + summit.granite).toBeGreaterThan(0.75);
    expect(around(bare, 'bog', 45).sphagnum).toBeGreaterThan(0.35);
  });

  it('lays needles under hemlocks and leaves under maples', () => {
    const { x, z } = land.place('sugarbush');
    const under = (id: string) => {
      const p = groundPoint();
      const cover = new GroundCover(land, new CanopyMap([{ id, x, z, scale: 1 }], 800));
      return cover.at(x, z, land.height(x, z), 1, p);
    };
    const hemlock = under('eastern_hemlock');
    const maple = under('sugar_maple');
    expect(weight(hemlock.weights, 'needle_duff')).toBeGreaterThan(weight(hemlock.weights, 'hardwood_litter'));
    expect(weight(maple.weights, 'hardwood_litter')).toBeGreaterThan(5 * weight(maple.weights, 'needle_duff'));
    expect(hemlock.evergreen).toBeGreaterThan(0.5);
    expect(maple.deciduous).toBeGreaterThan(0.5);
  });

  it('bares rock where the ground is too steep for soil', () => {
    const { x, z } = land.place('cove');
    const p = bare.at(x, z, land.height(x, z), 0.6, groundPoint());
    expect(weight(p.weights, 'granite') + weight(p.weights, 'fieldstone')).toBeGreaterThan(5 * weight(p.weights, 'hardwood_litter'));
  });

  it('closes the turf over raw soil as the reach heals', () => {
    const before = new Float32Array(COVERS.length);
    const after = new Float32Array(COVERS.length);
    reachCover({ grass: 0.1, moisture: 0.3, organic: 0.2, invasive: 0, stream: false }, before);
    reachCover({ grass: 0.6, moisture: 0.5, organic: 0.4, invasive: 0, stream: false }, after);
    expect(weight(before, 'farm_soil')).toBeGreaterThan(weight(before, 'meadow_turf'));
    expect(weight(after, 'meadow_turf')).toBeGreaterThan(5 * weight(after, 'farm_soil'));
  });
});

describe('ground wear', () => {
  it('keeps worn ground in its place as the map follows the walker', () => {
    const wear = new GroundWear();
    wear.set('trail', (x) => (Math.abs(x - 7) < 0.6 ? 1 : 0));
    wear.set('camp', (x, z) => (Math.hypot(x + 20, z) < 2 ? 0.5 : 0));
    const read = (x: number, z: number) => wear.at(x, z);
    for (const [vx, vz] of [[0, 0], [31, -18], [-12, 60]]) {
      wear.update(vx, vz);
      expect(read(7, vz + 9)).toBeCloseTo(1, 1);
      expect(read(9, vz + 9)).toBe(0);
    }
    wear.update(0, 0);
    expect(read(-20, 0)).toBeCloseTo(0.5, 1);
    wear.set('trail', null);
    wear.update(0, 0);
    expect(read(7, 9)).toBe(0);
  });
});
