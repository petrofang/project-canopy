import { describe, expect, it } from 'vitest';
import { bearingTo, trueToMagnetic } from '../src/nature/Bearing';
import type { Pt } from '../src/nature/Topo';
import { MapNotes, PACE_M, paces } from '../src/ui/map/MapNotes';
import { MAP_LESSONS } from '../src/ui/map/lessons';
import { crossLines, describeFix, resect, type BearingLine } from '../src/ui/map/plotting';

const summit = { x: -520, z: -500 };
const farm = { x: 320, z: 170 };
const stone = { x: 130, z: 262 };
const ridge = { x: 480, z: -330 };

/** A sighting as the hand compass would give it from `eye`, misread by `slip` degrees. */
const sight = (eye: Pt, at: Pt, slip = 0): BearingLine => ({ ...at, bearing: trueToMagnetic(bearingTo(eye.x, eye.z, at.x, at.z)) + slip, north: 'magnetic', use: 'sighting' });

describe('resection', () => {
  const eye = { x: 90, z: -40 };

  it('finds where the player stood from two magnetic sightings', () => {
    const fix = resect([sight(eye, summit), sight(eye, farm)])!;
    expect(fix.at.x).toBeCloseTo(eye.x, 3);
    expect(fix.at.z).toBeCloseTo(eye.z, 3);
    expect(fix.error).toBeNull();
  });

  it('is thrown off by reading the needle as true north', () => {
    const wrong = [sight(eye, summit), sight(eye, ridge)].map((l) => ({ ...l, north: 'true' as const }));
    const fix = resect(wrong)!;
    expect(Math.hypot(fix.at.x - eye.x, fix.at.z - eye.z)).toBeGreaterThan(60);
  });

  it('shows a triangle that grows with careless reading, with the fix near the truth', () => {
    const error = (slip: number) => resect([sight(eye, summit, slip), sight(eye, ridge, -slip), sight(eye, stone, slip)])!;
    expect(error(0).error).toBeLessThan(0.01);
    expect(error(1).error!).toBeGreaterThan(1);
    expect(error(4).error!).toBeGreaterThan(error(1).error! * 2);
    expect(Math.hypot(error(1).at.x - eye.x, error(1).at.z - eye.z)).toBeLessThan(25);
  });

  it('refuses lines that run apart or alongside each other', () => {
    expect(crossLines(sight(eye, farm), sight(eye, { x: 550, z: 380 }, 0.5))).toBeNull();
    const a: BearingLine = { x: 0, z: 0, bearing: 90, north: 'true', use: 'heading' };
    expect(crossLines(a, { x: 0, z: 50, bearing: 135, north: 'true', use: 'heading' })).toBeNull();
    expect(crossLines(a, { x: 0, z: 50, bearing: 45, north: 'true', use: 'heading' })).toMatchObject({ angle: 45 });
  });

  it('says plainly what the lines are worth', () => {
    expect(describeFix(null, 0)).toMatch(/Sight something/);
    expect(describeFix(null, 1)).toMatch(/One line/);
    expect(describeFix(null, 2)).toMatch(/do not cross/);
    expect(describeFix(resect([sight(eye, summit), sight(eye, farm), sight(eye, stone)]), 3)).toMatch(/tight/);
  });
});

describe('pencil work', () => {
  it('survives saving and loading, and shrugs off damage', () => {
    const notes = new MapNotes();
    notes.addMark({ x: 10, z: 20 }, 'spring <b>');
    notes.addLine([{ x: 0, z: 0 }, { x: 30, z: 5 }, { x: 60, z: 0 }]);
    notes.addBearing({ ...farm, bearing: 372, north: 'magnetic', use: 'sighting' });
    notes.setPin({ x: 5, z: 5 }, { x: 40, z: 5 }, 3);
    const back = new MapNotes();
    back.load(notes.serialize());
    expect(back.serialize()).toBe(notes.serialize());
    expect(back.bearings[0].bearing).toBe(12);

    for (const bad of [null, undefined, '', 'not json', '[]', '{"marks":7,"lines":[{}],"pin":{"x":1}}']) {
      back.load(bad);
      expect([back.marks, back.lines, back.bearings, back.pin]).toEqual([[], [], [], null]);
    }
    back.load(JSON.stringify({ marks: [{ x: 1, z: 2 }, { x: 'far', z: 2 }, null], bearings: [{ x: 0, z: 0, bearing: 40, north: 'grid', use: 'x' }], future: true }));
    expect(back.marks).toEqual([{ x: 1, z: 2, label: '' }]);
    expect(back.bearings[0]).toMatchObject({ north: 'magnetic', use: 'sighting' });
  });

  it('rubs out the nearest thing and can bring it back', () => {
    const notes = new MapNotes();
    notes.addMark({ x: 0, z: 0 }, 'a');
    notes.addMark({ x: 9, z: 0 }, 'b');
    expect(notes.erase({ x: 7, z: 0 }, 5)).toBe('mark');
    expect(notes.marks.map((m) => m.label)).toEqual(['a']);
    expect(notes.erase({ x: 100, z: 0 }, 5)).toBeNull();
    expect(notes.undo()).toBe(true);
    expect(notes.marks.map((m) => m.label)).toEqual(['a', 'b']);
  });

  it('settles a pin once, against where the player really stood when they placed it', () => {
    const notes = new MapNotes();
    expect(notes.settle({ id: 'bridge', name: 'Log Bridge', x: 0, z: 0 })).toBeNull();
    notes.setPin({ x: 100, z: 0 }, { x: 20, z: 0 }, 1);
    expect(notes.settle({ id: 'bridge', name: 'Log Bridge', x: 500, z: 500 })).toMatch(/80 m too far east/);
    expect(notes.pin!.settled).toEqual({ metres: 80, landmark: 'Log Bridge' });
    expect(notes.settle({ id: 'farm', name: 'The Old Farm', x: 0, z: 0 })).toBeNull();
  });

  it('counts a pace every second step', () => {
    expect(paces(100)).toBe(80);
    expect(PACE_M).toBe(1.25);
  });
});

describe('map lessons', () => {
  it('are complete, distinct and sourced', () => {
    expect(new Set(MAP_LESSONS.map((l) => l.id)).size).toBe(MAP_LESSONS.length);
    for (const l of MAP_LESSONS) {
      expect(l.title && l.body && l.tryIt, l.id).toBeTruthy();
      expect(l.sources.length, l.id).toBeGreaterThan(0);
      for (const s of l.sources) expect(s).toMatch(/^https:\/\//);
    }
  });
});
