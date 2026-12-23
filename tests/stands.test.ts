import { MeshBasicMaterial } from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { WatershedSim } from '../src/sim/WatershedSim';
import { loadForest, ringsFor, type Forest, type GrownTree } from '../src/nature/Forest';
import type { PlaceId } from '../src/nature/Land';
import { growStands, type StandResult } from '../src/nature/StandSim';
import { MAX_SLOPE, REACH_HALF, slopeAt } from '../src/nature/StandSite';
import { createValley } from '../src/nature/StreamLine';
import type { HabitatId } from '../src/nature/types';
import { TerrainMesh } from '../src/world/TerrainMesh';

// Ground paint needs a canvas; only the shape of the ground matters here.
vi.mock('../src/world/GroundMaterial', () => ({ groundMaterial: () => new MeshBasicMaterial(), wildGround: () => 0 }));

// The project carries no node typings, so name just what is used.
const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array<ArrayBuffer> };

const file = new Uint8Array(readFileSync(new URL('../public/data/forest.bin', import.meta.url)));
const valley = createValley();
const { land } = valley;
const forest: Forest = loadForest(file.buffer, land);

/** An ordinary piece of hardwood forest, every stem of it, grown afresh. */
const PLOT = { x0: -700, z0: 540, x1: -540, z1: 700 };
const PLOT_HA = ((PLOT.x1 - PLOT.x0) * (PLOT.z1 - PLOT.z0)) / 1e4;
let plot: StandResult;
beforeAll(() => {
  plot = growStands(valley, { bounds: PLOT });
}, 60_000);

const inPlace = (id: PlaceId, radius: number): GrownTree[] => {
  const p = land.place(id);
  return forest.trees.filter((t) => Math.hypot(t.x - p.x, t.z - p.z) < radius);
};
const poles = <T extends { dbhCm: number }>(trees: readonly T[]) => trees.filter((t) => t.dbhCm >= 10);
const count = (trees: readonly { dbhCm: number }[], from: number, to: number) => trees.filter((t) => t.dbhCm >= from && t.dbhCm < to).length;
const share = <T>(items: readonly T[], test: (t: T) => boolean) => items.filter(test).length / items.length;
const released = (trees: readonly GrownTree[], year: number) => trees.filter((t) => t.releases.includes(year)).length;

/** Share of basal area by species. */
function mixOf(trees: readonly GrownTree[]): Record<string, number> {
  const total = trees.reduce((s, t) => s + t.dbhCm ** 2, 0);
  const mix: Record<string, number> = {};
  for (const t of trees) mix[t.id] = (mix[t.id] ?? 0) + t.dbhCm ** 2 / total;
  return mix;
}
const sum = (mix: Record<string, number>, ...ids: string[]) => ids.reduce((s, id) => s + (mix[id] ?? 0), 0);

/** Mean distance to the nearest neighbour, over what scattering the same number at random gives. Above 1 is even, below 1 clumped. */
function evenness(points: ReadonlyArray<{ x: number; z: number }>): number {
  const mean = (p: ReadonlyArray<{ x: number; z: number }>) =>
    p.reduce((s, a) => s + Math.min(...p.map((b) => (a === b ? Infinity : Math.hypot(a.x - b.x, a.z - b.z)))), 0) / p.length;
  let state = 7;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const scattered = Array.from({ length: 12 }, () =>
    mean(points.map(() => ({ x: PLOT.x0 + random() * (PLOT.x1 - PLOT.x0), z: PLOT.z0 + random() * (PLOT.z1 - PLOT.z0) }))));
  return mean(points) / (scattered.reduce((a, b) => a + b, 0) / scattered.length);
}

/** Variance over mean of counts in 8 m squares: about 1 when scattered at random, more when clumped. */
function patchiness(points: ReadonlyArray<{ x: number; z: number }>): number {
  const n = (PLOT.x1 - PLOT.x0) / 8;
  const counts = new Array<number>(n * n).fill(0);
  for (const p of points) counts[Math.floor((p.z - PLOT.z0) / 8) * n + Math.floor((p.x - PLOT.x0) / 8)]++;
  const mean = points.length / counts.length;
  return counts.reduce((s, c) => s + (c - mean) ** 2, 0) / (counts.length - 1) / mean;
}

describe('the ground trees were grown on', () => {
  it('is exactly the terrain the player walks', () => {
    const mesh = new TerrainMesh(new WatershedSim());
    let worst = 0;
    for (let x = -795; x < 800; x += 17.3) {
      for (let z = -795; z < 800; z += 16.1) worst = Math.max(worst, Math.abs(land.height(x, z) - mesh.heightAt(x, z)));
    }
    expect(worst).toBe(0);
  }, 30_000);
});

describe('growing a plot', () => {
  it('gives the same forest every time, and another for another seed', () => {
    expect(growStands(valley, { bounds: PLOT })).toEqual(plot);
    const corner = { ...PLOT, x1: PLOT.x0 + 60, z1: PLOT.z0 + 60 };
    expect(growStands(valley, { bounds: corner, seed: 2 }).trees).not.toEqual(growStands(valley, { bounds: corner, seed: 1 }).trees);
  }, 90_000);

  it('stocks hardwoods as densely as real second growth', () => {
    const perHa = poles(plot.trees).length / PLOT_HA;
    expect(perHa).toBeGreaterThan(230);
    expect(perHa).toBeLessThan(450);
    const basalArea = poles(plot.trees).reduce((s, t) => s + 0.0000785 * t.dbhCm ** 2, 0) / PLOT_HA;
    expect(basalArea).toBeGreaterThan(20);
    expect(basalArea).toBeLessThan(40);
  });

  it('has many small trees for every big one', () => {
    const [small, pole, big, huge] = [count(plot.trees, 0, 10), count(plot.trees, 10, 30), count(plot.trees, 30, 50), count(plot.trees, 50, 200)];
    expect(small).toBeGreaterThan(pole);
    expect(small + pole).toBeGreaterThan(big * 2);
    expect(big).toBeGreaterThan(huge);
    expect(huge).toBeGreaterThan(0);
  });

  it('spaces big trees by competition while seedlings come up in clumps', () => {
    expect(evenness(plot.trees.filter((t) => t.dbhCm >= 30))).toBeGreaterThan(1.1);
    expect(patchiness(plot.trees.filter((t) => t.dbhCm < 6))).toBeGreaterThan(1.6);
  });
});

describe('the forest file', () => {
  it('is small and holds a forest the game can draw', () => {
    expect(file.length).toBeLessThan(330_000);
    expect(forest.trees.length).toBeGreaterThan(15_000);
    expect(forest.trees.length).toBeLessThanOrEqual(22_000);
    expect(forest.snags.length).toBeGreaterThan(300);
    expect(forest.logs.length).toBeGreaterThan(200);
    expect(share(forest.trees, (t) => t.sapling)).toBeLessThan(0.12);
    expect(() => loadForest(new ArrayBuffer(64), land)).toThrow();
  });

  it('roots no tree in water, on a cliff, on the bare summit or in the cut-over reach', () => {
    const wrong = forest.trees.filter((t) => {
      const habitat = land.habitatAt(t.x, t.z);
      return (Math.abs(t.x) < REACH_HALF && Math.abs(t.z) < REACH_HALF) || habitat === 'alpine' || habitat === 'stream' ||
        // Positions are rounded to a few centimetres.
        land.waterAt(t.x, t.z) !== null || slopeAt(land, t.x, t.z) > MAX_SLOPE + 0.06;
    });
    expect(wrong).toEqual([]);
    expect([...forest.snags, ...forest.logs].filter((d) => Math.abs(d.x) < REACH_HALF && Math.abs(d.z) < REACH_HALF)).toEqual([]);
  });

  it('gives each community its own trees', () => {
    const by = new Map<HabitatId, GrownTree[]>();
    for (const t of forest.trees) {
      const h = land.habitatAt(t.x, t.z);
      const list = by.get(h);
      if (list) list.push(t);
      else by.set(h, [t]);
    }
    const mix = (h: HabitatId) => mixOf(by.get(h)!);
    const hardwood = mix('hardwood');
    expect(sum(hardwood, 'sugar_maple', 'american_beech', 'yellow_birch')).toBeGreaterThan(0.5);
    expect(hardwood.sugar_maple).toBeLessThan(0.6);
    expect(Object.values(hardwood).filter((v) => v > 0.02).length).toBeGreaterThanOrEqual(6);
    expect(sum(mix('rich_cove'), 'sugar_maple', 'american_elm')).toBeGreaterThan(0.75);
    expect(mix('hemlock_ravine').eastern_hemlock).toBeGreaterThan(0.5);
    expect(mix('hemlock_ravine').yellow_birch).toBeGreaterThan(0.08);
    expect(sum(mix('oak_ridge'), 'northern_red_oak', 'white_oak', 'american_chestnut', 'eastern_white_pine')).toBeGreaterThan(0.85);
    expect(sum(mix('spruce_fir'), 'red_spruce', 'balsam_fir')).toBeGreaterThan(0.65);
    expect(share(by.get('krummholz')!, (t) => t.id === 'balsam_fir' || t.id === 'black_spruce')).toBeGreaterThan(0.9);
    expect(share(by.get('bog')!, (t) => t.id === 'black_spruce' || t.id === 'tamarack')).toBeGreaterThan(0.85);
    expect(sum(mix('alder_bank'), 'silver_maple', 'american_elm', 'yellow_birch', 'eastern_hemlock')).toBeGreaterThan(0.5);
    const median = (h: HabitatId) => by.get(h)!.map((t) => t.scale).sort((a, b) => a - b)[Math.floor(by.get(h)!.length / 2)];
    expect(median('krummholz')).toBeLessThan(0.25);
    expect(median('bog')).toBeLessThan(0.6);
    expect(median('hardwood')).toBeGreaterThan(0.7);
  });

  it('keeps every stem over 10 cm where people stop to count', () => {
    const perHa = (id: PlaceId, r: number) => poles(inPlace(id, r)).length / ((Math.PI * r * r) / 1e4);
    for (const [id, r, low, high] of [['ravine', 34, 180, 500], ['cove', 28, 150, 450], ['sugarbush', 36, 250, 650], ['blowdown', 38, 300, 650], ['erratic', 36, 250, 550], ['ridge', 34, 250, 600]] as const) {
      expect(perHa(id, r), id).toBeGreaterThan(low);
      expect(perHa(id, r), id).toBeLessThan(high);
    }
  });
});

describe('what the trees remember', () => {
  /** Share of canopy-age trees that began within a span of years. */
  const born = (trees: readonly GrownTree[], from: number, to: number) => share(poles(trees), (t) => t.birthYear >= from && t.birthYear < to);

  it('the ravine: every age, back to before the settlers', () => {
    const trees = poles(inPlace('ravine', 60)).filter((t) => land.habitatAt(t.x, t.z) === 'hemlock_ravine');
    for (let from = 1650; from < 1975; from += 65) expect(born(trees, from, from + 65), `${from}`).toBeGreaterThan(0.02);
    for (let from = 1700; from < 2000; from += 20) expect(born(trees, from, from + 20)).toBeLessThan(0.4);
    const old = trees.filter((t) => t.birthYear < 1725);
    expect(old.length).toBeGreaterThan(5);
    expect(old.some((t) => t.id === 'eastern_hemlock' && t.dbhCm > 60)).toBe(true);
    expect(old.some((t) => t.id === 'yellow_birch')).toBe(true);
    expect(count(trees, 10, 30)).toBeGreaterThan(count(trees, 30, 50));
    expect(trees.every((t) => t.sprout === 0)).toBe(true);
    const p = land.place('ravine');
    expect(forest.logs.filter((l) => Math.hypot(l.x - p.x, l.z - p.z) < 60 && l.dbhCm > 45).length).toBeGreaterThan(4);
  });

  it('the blowdown: one generation since 1938, and a few survivors that leapt in 1939', () => {
    const trees = inPlace('blowdown', 45);
    expect(born(trees, 1938, 1960)).toBeGreaterThan(0.65);
    const survivors = trees.filter((t) => t.birthYear < 1920);
    expect(survivors.length).toBeGreaterThan(3);
    expect(survivors.length / poles(trees).length).toBeLessThan(0.2);
    expect(released(trees, 1939)).toBeGreaterThan(4);
    const p = land.place('blowdown');
    const thrown = forest.logs.filter((l) => l.cause === 'hurricane' && Math.hypot(l.x - p.x, l.z - p.z) < 70);
    expect(thrown.length).toBeGreaterThan(8);
    for (const l of thrown) {
      expect(l.fellYear).toBe(1938);
      expect(Math.cos(l.angle)).toBeLessThan(0);
      expect(Math.sin(l.angle)).toBeLessThan(0);
    }
  });

  it('the old pasture: white pine that all came in when the sheep left in 1890', () => {
    const trees = inPlace('erratic', 45);
    expect(Math.min(...trees.map((t) => t.birthYear))).toBeGreaterThanOrEqual(1890);
    expect(born(trees, 1890, 1920)).toBeGreaterThan(0.75);
    expect(mixOf(trees).eastern_white_pine).toBeGreaterThan(0.6);
    // Hardwoods wait beneath.
    expect(share(trees.filter((t) => t.dbhCm < 20), (t) => t.id !== 'eastern_white_pine')).toBeGreaterThan(0.6);
  });

  it('the sugarbush: stumps that sprouted in 1948 among maples released that year', () => {
    const trees = inPlace('sugarbush', 50);
    const clumps = new Map<number, GrownTree[]>();
    for (const t of trees) if (t.sprout && t.birthYear === 1948) clumps.set(t.sprout, [...(clumps.get(t.sprout) ?? []), t]);
    expect(clumps.size).toBeGreaterThan(15);
    for (const stems of clumps.values()) {
      expect(new Set(stems.map((t) => t.id)).size).toBe(1);
      for (const s of stems) expect(Math.hypot(s.x - stems[0].x, s.z - stems[0].z)).toBeLessThan(2);
    }
    expect(trees.filter((t) => t.id === 'sugar_maple' && t.birthYear < 1900 && t.releases.includes(1948)).length).toBeGreaterThan(5);
    expect(mixOf(trees).sugar_maple).toBeGreaterThan(0.4);
  });

  it('the ridge: sprouts and seedlings after the 1912 fire, with scarred oaks released', () => {
    const trees = inPlace('ridge', 60);
    expect(born(trees, 1912, 1935)).toBeGreaterThan(0.5);
    expect(trees.some((t) => t.birthYear < 1900 && t.releases.includes(1913))).toBe(true);
    expect(trees.filter((t) => t.sprout && t.birthYear === 1913).length).toBeGreaterThan(20);
  });

  it('the dark woods: tops lost in 1998, only in the ice belt', () => {
    const broken = forest.trees.filter((t) => t.brokenTop);
    expect(broken.length).toBeGreaterThan(200);
    for (const t of broken) {
      const elevation = land.elevationM(t.x, t.z);
      expect(elevation).toBeGreaterThan(950);
      expect(elevation).toBeLessThan(1300);
      expect(t.birthYear).toBeLessThan(1998);
    }
    expect(released(inPlace('spruce', 50), 1998)).toBeGreaterThan(8);
  });

  it('the farm: still mostly open, with nothing older than the last haying', () => {
    const trees = inPlace('farm', 50);
    const perHa = poles(trees).length / ((Math.PI * 50 * 50) / 1e4);
    expect(perHa).toBeGreaterThan(3);
    expect(perHa).toBeLessThan(110);
    expect(Math.min(...inPlace('farm', 70).map((t) => t.birthYear))).toBeGreaterThanOrEqual(1880);
  });

  it('shows it all in a core', () => {
    const maple = inPlace('sugarbush', 50).find((t) => t.id === 'sugar_maple' && t.birthYear < 1900 && t.releases[0] === 1948)!;
    const core = ringsFor(maple);
    expect(core.rings).toBe(2025 - maple.birthYear + 1);
    expect(core.widths.length).toBe(core.rings);
    expect(core.widths.reduce((a, b) => a + b, 0)).toBeCloseTo(maple.dbhCm * 5 * 0.95, 3);
    const decade = (from: number) => core.widths.slice(from - core.birthYear, from - core.birthYear + 10).reduce((a, b) => a + b, 0);
    expect(decade(1948)).toBeGreaterThan(decade(1938) * 1.8);
    expect(core.events).toContainEqual({ year: 1948, kind: 'released' });
  });
});
