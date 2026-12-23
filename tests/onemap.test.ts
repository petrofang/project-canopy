import { describe, expect, it } from 'vitest';
import type { PlaceId } from '../src/nature/Land';
import { kindsAt, tellWhere, whereabouts, type Ground } from '../src/nature/RecordPlaces';
import { WatershedSim } from '../src/sim/WatershedSim';
import { readingAt, reachInView, stepOf } from '../src/ui/map/tracing';
import { TerrainMesh } from '../src/world/TerrainMesh';

const { land } = new TerrainMesh(new WatershedSim({ mode: 'naturalist' }));
const trails = { nearest: () => null };
const station = { x: 14, z: -92 };

const ground = (...visited: PlaceId[]): Ground => ({ land, trails, station, visited: new Set(visited) });
const farm = land.place('farm');
const at = (dx: number, dz: number, n = 1) => ({ x: farm.x + dx, z: farm.z + dz, n });

describe('where things were recorded', () => {
  it('gathers records by the visited place they were made at', () => {
    const w = whereabouts([at(5, 9), at(-30, 12, 2), { x: land.place('erratic').x, z: land.place('erratic').z }], ground('farm', 'erratic'));
    expect(w).toEqual({ places: [{ id: 'farm', name: 'The Old Farm', n: 3 }, { id: 'erratic', name: "The Traveller's Stone", n: 1 }], elsewhere: [] });
    expect(tellWhere(w)).toBe("The Old Farm, 3 times; the Traveller's Stone, once.");
  });

  it('tells the rest in words, and never names a place the player has not reached', () => {
    const w = whereabouts([at(5, 9), at(0, 0)], ground('reach'));
    expect(w.places).toEqual([]);
    expect(w.elsewhere.reduce((n, e) => n + e.n, 0)).toBe(2);
    expect(tellWhere(w)).toMatch(/^(Once|Twice) .*(off the paths|near a path)\.$/);
    expect(JSON.stringify(w)).not.toMatch(/farm/i);
  });

  it('gives nothing away about the spot itself', () => {
    const spots = [at(-31, 22), { x: -190.4, z: 40.7 }];
    const told = JSON.stringify(whereabouts(spots, ground('farm')));
    expect(told).toBe(JSON.stringify(whereabouts([at(14, -40), { x: -190.4, z: 40.7 }], ground('farm'))));
    for (const s of spots) for (const v of [s.x, s.z]) expect(told).not.toContain(String(Math.trunc(Math.abs(v))));
  });

  it('counts each subject once at a place, however often it was seen there', () => {
    const counts = kindsAt([[at(0, 0), at(10, 10)], [at(4, 4)], [{ x: -600, z: 700 }]], ground('farm'));
    expect([...counts]).toEqual([['farm', 2]]);
  });
});

describe('the survey tracing', () => {
  const sim = new WatershedSim({ mode: 'sandbox' });
  const grid = { tile: 12, grid: 16 };

  it('is offered by what the map shows, not by where the player is', () => {
    expect(reachInView({ x: 0, z: 0, scale: 2.4 }, 1280, 720)).toBe(true);
    expect(reachInView({ x: 0, z: 100, scale: 0.35 }, 1280, 720)).toBe(false);
    expect(reachInView({ x: 480, z: -330, scale: 2.4 }, 1280, 720)).toBe(false);
  });

  it('reads a tile true at its middle, and leaves the brook out of the soil', () => {
    const ordered = Array.from({ length: 256 }, (_, i) => sim.tile(i % 16, Math.floor(i / 16))!);
    const dry = ordered.find((t) => !t.water)!;
    const middle = (v: number) => (v + 0.5) * 12 - 96;
    expect(readingAt((t) => (t.water ? null : t.soil.ph), grid, ordered, middle(dry.x), middle(dry.z))).toBeCloseTo(dry.soil.ph);
    const wet = ordered.find((t) => t.water)!;
    expect(readingAt((t) => (t.water ? null : t.soil.ph), grid, ordered, middle(wet.x), middle(wet.z))).toBeNull();
  });

  it('puts a value on the edge of a step into the step above', () => {
    expect([stepOf('temp', 21.9), stepOf('temp', 22), stepOf('ph', 6.5), stepOf('turbidity', 0.3)]).toEqual([5, 6, 5, 3]);
  });
});
