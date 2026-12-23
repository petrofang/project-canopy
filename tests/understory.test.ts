import { describe, expect, it } from 'vitest';
import type { FloraRecord, HabitatId, WorldQuery } from '../src/nature/types';
import floraRecords from '../src/data/flora.json';
import { CELL, placeCell, stageFor, trunkRadius, type PlantSite } from '../src/world/understory/Placement';
import { buildPlant, triangleCount } from '../src/world/understory/PlantModels';

const record = (id: string, o: Partial<FloraRecord>): FloraRecord => ({
  id, name: id, latin: id, group: 'wildflower', form: 'stalk', heightCm: 20,
  colors: { leaf: '#5d7f45', flower: '#f0ece0', fruit: null, autumn: null },
  flowerShape: 'star', petals: 5, leafShape: 'oval', habitats: ['hardwood'], substrate: 'soil',
  seasons: ['spring', 'summer', 'autumn'], bloom: ['spring'], evergreen: false, ph: null, moisture: [0, 1], light: [0, 1],
  idTips: '', indicates: '', fact: '', caution: null, rarity: 1, verified: false, sources: [], ...o,
});
const ALL_YEAR: FloraRecord['seasons'] = ['spring', 'summer', 'autumn', 'winter'];

const RECORDS: FloraRecord[] = [
  record('red_trillium', { form: 'whorl', heightCm: 35, seasons: ['spring', 'summer'], petals: 3, flowerShape: 'trillium' }),
  record('trout_lily', { form: 'rosette', heightCm: 15, seasons: ['spring'] }),
  record('pitcher_plant', { form: 'pitcher', substrate: 'sphagnum', habitats: ['bog'], seasons: ALL_YEAR, bloom: ['summer'], evergreen: true }),
  record('marsh_marigold', { form: 'rosette', habitats: ['stream'] }),
  record('water_plant', { form: 'rosette', habitats: ['stream'], substrate: 'water' }),
  record('christmas_fern', { group: 'fern', form: 'fern_vase', heightCm: 50, seasons: ALL_YEAR, bloom: [], evergreen: true }),
  record('hobblebush', { group: 'shrub', form: 'shrub_tall', heightCm: 200, seasons: ALL_YEAR }),
  record('schrebers_moss', { group: 'moss', form: 'carpet', heightCm: 8, seasons: ALL_YEAR, bloom: [], habitats: ['hardwood', 'bog'] }),
  record('lungwort', { group: 'lichen', form: 'leafy_lichen', substrate: 'bark', seasons: ALL_YEAR, bloom: [], evergreen: true }),
  record('birch_polypore', { group: 'fungus', form: 'bracket', substrate: 'dead_wood', seasons: ALL_YEAR, bloom: [] }),
  record('map_lichen', { group: 'lichen', form: 'crust', substrate: 'rock', seasons: ALL_YEAR, bloom: [], evergreen: true }),
  record('chanterelle', { group: 'fungus', form: 'gilled_mushroom', heightCm: 7, seasons: ['summer', 'autumn'], bloom: [] }),
  record('new_england_aster', { heightCm: 120, seasons: ['spring', 'summer', 'autumn'], bloom: ['summer', 'autumn'], flowerShape: 'daisy' }),
  record('yellow_birch', { group: 'tree', form: 'tree', seasons: ALL_YEAR }),
];
const byId = (id: string) => RECORDS.find((r) => r.id === id)!;

/** West of x = 0 is hardwood, east is bog; a stream 6 m wide runs along z = 40. */
const TREES = Array.from({ length: 900 }, (_, k) => {
  const [x, z] = [-3 - (k % 30) * 4.3, -60 + Math.floor(k / 30) * 4.1];
  // One maple in five is an old giant.
  return { x, y: x * 0.05, z, height: 14 + (k % 7), id: k % 3 ? 'sugar_maple' : 'paper_birch', ...(k % 5 === 1 ? { radius: 0.36 } : {}) };
}).filter((t) => Math.abs(t.z - 40) > 4);
const inStream = (z: number) => Math.abs(z - 40) < 3;
const world: WorldQuery = {
  heightAt: (x, z) => x * 0.05 - (inStream(z) ? 0.3 : 0),
  waterAt: (x, z) => (inStream(z) ? x * 0.05 - 0.05 : null),
  habitatAt: (x, z): HabitatId => (Math.abs(z - 40) < 7 ? 'stream' : x < 0 ? 'hardwood' : 'bog'),
  treesNear: (x, z, r) => TREES.filter((t) => Math.hypot(t.x - x, t.z - z) < r),
};

const cells: Array<[number, number]> = [];
for (let j = -12; j < 12; j++) for (let i = -20; i < 10; i++) cells.push([i, j]);
const everything = cells.flatMap(([i, j]) => placeCell(RECORDS, world, i, j).plants);
const of = (p: PlantSite) => RECORDS[p.species];

describe('understory placement', () => {
  it('gives the same cell the same plants, whatever was visited before', () => {
    const again = placeCell(RECORDS.map((r) => ({ ...r })), world, -4, 2);
    expect(again).toEqual(placeCell(RECORDS, world, -4, 2));
    expect(again.plants.length).toBeGreaterThan(0);
    expect(placeCell(RECORDS, world, -5, 2)).not.toEqual(again);
  });

  it('keeps every plant in its own habitat and out of the tree list', () => {
    expect(new Set(everything.map((p) => of(p).id)).size).toBeGreaterThanOrEqual(12);
    for (const p of everything) {
      expect(of(p).form).not.toBe('tree');
      if (p.mount === 'ground') expect(of(p).habitats).toContain(world.habitatAt(p.x, p.z));
    }
  });

  it('covers the forest floor at a natural density', () => {
    const forest = cells.filter(([i, j]) => i < -1 && j < 5);
    const n = forest.reduce((sum, [i, j]) => sum + placeCell(RECORDS, world, i, j).plants.length, 0);
    const density = n / (forest.length * CELL * CELL);
    expect(density).toBeGreaterThan(0.5);
    expect(density).toBeLessThan(2);
  });

  it('puts only water plants in open water', () => {
    const wet = everything.filter((p) => p.mount === 'ground' && world.waterAt(p.x, p.z) !== null);
    expect(wet.length).toBeGreaterThan(0);
    expect(new Set(wet.map((p) => of(p).id))).toEqual(new Set(['water_plant']));
    expect(everything.filter((p) => of(p).id === 'water_plant').every((p) => world.waterAt(p.x, p.z) !== null)).toBe(true);
  });

  it('hangs bark-dwellers on a trunk, facing out, within reach of the eye', () => {
    const climbers = everything.filter((p) => p.mount === 'trunk');
    expect(new Set(climbers.map((p) => of(p).id))).toEqual(new Set(['lungwort', 'birch_polypore']));
    for (const p of climbers) {
      const [tree] = world.treesNear(p.x, p.z, 1);
      const above = p.y - tree.y;
      expect(above).toBeGreaterThan(0.3);
      expect(above).toBeLessThan(3.6);
      expect(Math.hypot(p.x - tree.x, p.z - tree.z)).toBeCloseTo(trunkRadius(tree, above), 1);
      expect(Math.sin(p.yaw) * (p.x - tree.x) + Math.cos(p.yaw) * (p.z - tree.z)).toBeGreaterThan(0);
      if (of(p).id === 'birch_polypore') expect(tree.id).toBe('paper_birch');
      if (of(p).id === 'lungwort') expect(tree.radius, 'lungwort wants old bark').toBeGreaterThan(0.3);
    }
    expect(everything.filter((p) => of(p).substrate === 'bark').every((p) => p.mount === 'trunk')).toBe(true);
  });

  it('gives rock-dwellers a stone to sit on', () => {
    const crusts = cells.flatMap(([i, j]) => {
      const { plants, props } = placeCell(RECORDS, world, i, j);
      return plants.filter((p) => of(p).substrate === 'rock').map((p) => ({ p, stones: props.filter((s) => s.kind === 'stone') }));
    });
    expect(crusts.length).toBeGreaterThan(3);
    for (const { p, stones } of crusts) {
      expect(p.mount).toBe('stone');
      expect(stones.some((s) => Math.hypot(p.x - s.x, p.z - s.z) <= Math.max(...s.size) && p.y > s.y)).toBe(true);
    }
  });
});

describe('damaged ground', () => {
  it('carries fewer plants and recovers them with its vigour', () => {
    const count = (vigor: number) => {
      const w = { ...({ heightAt: () => 0, waterAt: () => null, habitatAt: () => 'meadow', treesNear: () => [] } as WorldQuery), vigorAt: () => vigor };
      let n = 0;
      for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) n += placeCell(floraRecords.flora as unknown as FloraRecord[], w, i, j).plants.length;
      return n;
    };
    expect(count(0.1)).toBeLessThan(count(1) * 0.4);
    expect(count(0.6)).toBeGreaterThan(count(0.1));
  });
});

describe('understory seasons', () => {
  it('lets spring ephemerals bloom before the canopy closes and vanish by summer', () => {
    const lily = byId('trout_lily');
    expect(stageFor(lily, 'spring', 1)).toBeNull();
    expect(stageFor(lily, 'spring', 8)).toBe('bloom');
    expect(stageFor(lily, 'spring', 15)).toBe('autumn');
    for (const season of ['summer', 'autumn', 'winter'] as const) for (let d = 1; d <= 15; d++) expect(stageFor(lily, season, d)).toBeNull();
  });

  it('keeps evergreens and bare shrubs through winter, but not summer herbs', () => {
    expect(stageFor(byId('christmas_fern'), 'winter', 8)).toBe('winter');
    expect(stageFor(byId('hobblebush'), 'winter', 8)).toBe('winter');
    expect(stageFor(byId('red_trillium'), 'winter', 8)).toBeNull();
    expect(stageFor(byId('chanterelle'), 'spring', 8)).toBeNull();
  });

  it('carries asters from late summer into autumn', () => {
    const aster = byId('new_england_aster');
    expect(stageFor(aster, 'summer', 3)).toBe('leaf');
    expect(stageFor(aster, 'summer', 14)).toBe('bloom');
    expect(stageFor(aster, 'autumn', 5)).toBe('bloom');
  });
});

describe('plant models', () => {
  it('stay on the ground and within their triangle budgets', () => {
    for (const r of RECORDS.filter((x) => x.form !== 'tree')) {
      for (const stage of ['leaf', 'bloom', 'winter'] as const) {
        const near = buildPlant(r, 'near', stage);
        near.computeBoundingBox();
        expect(near.boundingBox!.min.y, r.id).toBeGreaterThanOrEqual(0);
        expect(near.attributes.position.array.every(Number.isFinite), r.id).toBe(true);
        expect(triangleCount(near), r.id).toBeLessThanOrEqual(r.group === 'shrub' ? 1260 : 770);
        expect(triangleCount(buildPlant(r, 'far', stage)), r.id).toBeLessThanOrEqual(80);
      }
    }
  });
});
