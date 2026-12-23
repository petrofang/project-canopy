import { describe, expect, it } from 'vitest';
import { tendStands, EVEN_STAND } from '../src/nature/EvenStand';
import { evidenceOpenings, planEvidence } from '../src/nature/EvidencePlan';
import { loadForest, type GrownTree } from '../src/nature/Forest';
import { CELLAR, DAM_Z, FINE_GROUND, streamLevel } from '../src/nature/Land';
import { createValley } from '../src/nature/StreamLine';

// The project carries no node typings, so name just what is used.
const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array<ArrayBuffer> };
const { land } = createValley();
const forest = loadForest(new Uint8Array(readFileSync(new URL('../public/data/forest.bin', import.meta.url))).buffer, land);
const spread = (v: number[]) => {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((s, q) => s + (q - mean) ** 2, 0) / v.length) / mean;
};

describe('clues a walker can read unaided', () => {
  it('the dam holds the pond a good metre above the meadow below it, from bank to bank', () => {
    const pond = streamLevel(DAM_Z);
    const middle = land.place('beaver').x + 4;
    for (let x = middle - 16; x <= middle + 16; x += 4) {
      const crest = DAM_Z - land.damAt(x, DAM_Z).below;
      expect(land.height(x, crest)).toBeGreaterThan(pond + 0.1);
      expect(land.waterAt(x, crest - 2.5)).toBeCloseTo(pond, 5);
      expect(land.height(x, crest + 5)).toBeLessThan(pond - 0.9);
      expect(land.waterAt(x, crest + 1.2) ?? -Infinity).toBeLessThan(pond - 0.5);
    }
    // It can be walked along, as the case asks.
    for (let x = middle - 28; x < middle + 28; x += 0.5) {
      const crest = (q: number) => land.height(q, DAM_Z - land.damAt(q, DAM_Z).below);
      expect(Math.abs(crest(x + 0.5) - crest(x)) / 0.5).toBeLessThan(0.8);
    }
  });

  it('the cellar is a hole one can look into, sheer on three sides, with a way down that can be walked', () => {
    const { x, z, ax, az, depth, steps } = CELLAR;
    const lawn = land.height(x, z - az - 2);
    expect(lawn - land.height(x, z)).toBeGreaterThan(1.2);
    for (const [dx, dz] of [[ax, 0], [-ax, 0], [0, -az]]) expect(land.height(x + dx * 1.15, z + dz * 1.15) - land.height(x + dx * 0.9, z + dz * 0.9)).toBeGreaterThan(depth * 0.7);
    for (let q = z + az + steps.run + 0.6; q > z; q -= 0.2) expect(Math.abs(land.height(x + steps.x, q - 0.2) - land.height(x + steps.x, q)) / 0.2).toBeLessThan(1.1);
  });

  it('the ploughed field is level and the ground across its wall is not', () => {
    const rough = (x0: number) => {
      // Height left over once the lie of the land is taken out, along a line down the field.
      const h = Array.from({ length: 40 }, (_, i) => land.height(x0, land.place('farm').z - 5 + i));
      return Math.max(...h.slice(2, -2).map((v, i) => Math.abs(v - (h[i] + h[i + 4]) / 2)));
    };
    const f = land.place('farm');
    expect(rough(f.x + 42)).toBeLessThan(0.16);
    expect(Math.max(rough(f.x + 62), rough(f.x + 68))).toBeGreaterThan(0.3);
  });

  it('plots of fine ground fit the coarse grid they are laid into', () => {
    for (const q of FINE_GROUND) {
      for (const v of [q.x0, q.x1, q.z0, q.z1]) expect(v % 2).toBeCloseTo(0);
      for (const n of [(q.x1 - q.x0) / q.dx, (q.z1 - q.z0) / q.dz]) expect(n).toBe(Math.round(n));
    }
  });

  it('one generation of birches stands beside a wood of every age', () => {
    const tended = tendStands(forest, land);
    const b = land.place('blowdown');
    const [cx, cz] = [b.x + EVEN_STAND.dx, b.z + EVEN_STAND.dz];
    const stand = tended.trees.filter((t) => Math.hypot(t.x - cx, t.z - cz) < EVEN_STAND.radius);
    const old = tended.trees.filter((t: GrownTree) => Math.abs(t.x - cx) < 22 && t.z < cz - 18 && t.z > cz - 40);
    expect(stand.length).toBeGreaterThan(30);
    expect(spread(stand.map((t) => t.dbhCm))).toBeLessThan(0.08);
    expect(spread(stand.map((t) => t.scale))).toBeLessThan(0.05);
    expect(new Set(stand.map((t) => t.id)).size).toBe(1);
    expect(Math.max(...stand.map((t) => t.birthYear)) - Math.min(...stand.map((t) => t.birthYear))).toBeLessThan(8);
    expect(spread(old.map((t) => t.dbhCm))).toBeGreaterThan(0.45);
    expect(old.filter((t) => t.dbhCm > 50).length).toBeGreaterThan(2);
    // Nothing outside is moved, so cores taken before still hold.
    expect(tended.trees.length).toBeGreaterThan(forest.trees.length - 60);
  });

  it('keeps tall growth off the pieces it would hide', () => {
    const plan = planEvidence(land, (z) => (land as unknown as { axisX(z: number): number }).axisX(z));
    const open = evidenceOpenings(plan);
    for (const id of ['moose_browse', 'ice_storm_crown', 'decayed_stump'] as const) {
      for (const e of plan.filter((p) => p.id === id)) expect(open.some((o) => o.x === e.x && o.z === e.z && o.tallest <= 60 && o.radius >= 3), id).toBe(true);
    }
    const summit = land.place('summit');
    expect(plan.filter((e) => e.id === 'flag_trees' && Math.hypot(e.x - summit.x, e.z - summit.z) < 70).length).toBeGreaterThanOrEqual(3);
  });
});
