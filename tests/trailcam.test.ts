import { describe, expect, it } from 'vitest';
import faunaData from '../src/data/fauna.json';
import { planEvidence } from '../src/nature/EvidencePlan';
import { DAM_Z, Land } from '../src/nature/Land';
import { activityAt, findSpots, hoursAt, lessons, levelTilt, pointInView, readSite, rollHour, type Card, type CamWorld, type Frame, type Mount } from '../src/nature/TrailCam';
import { TrailCamBook, photoSubject } from '../src/nature/TrailCamBook';
import type { FaunaRecord } from '../src/nature/types';

const land = new Land(() => 0, (x) => Math.abs(x));
const records = faunaData.fauna as unknown as FaunaRecord[];
const record = (id: string) => records.find((r) => r.id === id)!;
const world: CamWorld = {
  heightAt: (x, z) => land.height(x, z),
  waterAt: (x, z) => land.waterAt(x, z),
  habitatAt: (x, z) => land.habitatAt(x, z),
  treesNear: () => [],
  spots: findSpots(planEvidence(land, () => 0), land, () => 0),
};
const mild = { tempC: 12, sky: 'fair' as const, windMs: 2.5 };

const mountAt = (x: number, z: number, heading: number, height = 0.9): Mount => {
  const y = land.height(x, z) + height;
  return { x, y, z, heading, tilt: levelTilt(world, x, y, z, heading), height };
};
/** A mount a few metres from a point, looking at it from the given side. */
const watching = (x: number, z: number, from: number, distance = 5, height = 0.9) => {
  const a = (from * Math.PI) / 180;
  return mountAt(x + Math.sin(a) * distance, z - Math.cos(a) * distance, (from + 180) % 360, height);
};
const card = (mount: Mount, seed = 7): Card => ({ seed, mount, site: readSite(mount, world) });
function run(c: Card, days: number, from = 0): Frame[] {
  const out: Frame[] = [];
  for (let h = from * 24; h < (from + days) * 24; h++) out.push(...rollHour(c, h, records, mild, world));
  return out;
}
const visits = (frames: Frame[], ids?: string[]) => new Set(frames.filter((f) => f.species && (!ids || ids.includes(f.species))).map((f) => f.visit)).size;

const openWoods = [mountAt(150, 120, 0), mountAt(-140, 210, 0), mountAt(190, 90, 0), mountAt(-150, 40, 0)];
const dam = watching(0, DAM_Z - 1, 150, 6);

describe('trail camera', () => {
  it('takes the same pictures however the hours are counted, and other pictures with another seed', () => {
    const c = card(dam);
    expect(run(c, 6)).toEqual([...run(c, 2), ...run(c, 3, 2), ...run(c, 1, 5)]);
    expect(run(card(dam, 8), 6)).not.toEqual(run(c, 6));

    const once = new TrailCamBook();
    const often = new TrailCamBook();
    for (const b of [once, often]) b.strap(dam, { x: 0, z: 0 }, 'the dam', 3.2, world, mild);
    once.advance(150, records, world, () => mild, () => 0);
    for (let t = 4; t <= 150; t += 0.7) often.advance(t, records, world, () => mild, () => 0);
    often.advance(150, records, world, () => mild, () => 0);
    expect(often.deployments[0].frames).toEqual(once.deployments[0].frames);
  });

  it('keeps plausible rates: common things common, a fisher an event, and many empty pictures', () => {
    const woods = openWoods.map((m, i) => run(card(m, 20 + i), 240));
    const all = woods.flat();
    const perDay = (n: number) => n / (240 * openWoods.length);
    expect(perDay(visits(all))).toBeGreaterThan(0.4);
    expect(perDay(visits(all))).toBeLessThan(3);
    expect(all.filter((f) => !f.species).length).toBeGreaterThan(visits(all) * 0.6);
    expect(visits(all, ['red_squirrel', 'eastern_chipmunk'])).toBeGreaterThan(visits(all, ['white_tailed_deer']));
    expect(visits(all, ['white_tailed_deer'])).toBeGreaterThan(8 * visits(all, ['fisher']));
    expect(visits(all, ['fisher'])).toBeGreaterThan(0);
    expect(perDay(visits(all, ['fisher']))).toBeLessThan(0.06);
  });

  it('rewards aiming where animals have a reason to walk', () => {
    const plain = openWoods.reduce((n, m) => n + visits(run(card(m), 60)), 0) / openWoods.length;
    const good = visits(run(card(dam), 60));
    expect(good).toBeGreaterThan(plain * 2);
    // The same tree, turned the other way, does worse and says why.
    const away = card({ ...dam, heading: (dam.heading + 180) % 360 });
    const poor = run(away, 60);
    expect(visits(poor)).toBeLessThan(good * 0.7);
    expect(readSite(dam, world).spots.map((s) => s.kind)).toContain('dam');
  });

  it('wastes frames on waving grass and the low sun, and teaches both', () => {
    const north = card(mountAt(300, 200, 0));
    const west = card(mountAt(300, 200, 265));
    expect(north.site.habitat).toBe('old_field');
    const n = run(north, 20, 15);
    const w = run(west, 20, 15);
    const cause = (f: Frame[], c: string) => f.filter((x) => x.cause === c).length;
    expect(cause(n, 'grass')).toBeGreaterThan(visits(n) * 2);
    expect(cause(w, 'sun')).toBeGreaterThan(cause(n, 'sun') * 4 + 5);
    expect(lessons(w, west, 20).join(' ')).toMatch(/glare/);
    expect(lessons(n, north, 20).join(' ')).toMatch(/only grass/);
    for (const f of w.filter((x) => x.cause === 'sun')) expect((f.at + 6) % 24, 'west-facing glare comes late in the day').toBeGreaterThan(15);
  });

  it('keeps each animal to its season, its hours and dry ground', () => {
    const frames = [card(dam), card(dam, 3), ...openWoods.map((m) => card(m))].flatMap((c) => run(c, 180).map((f) => ({ f, c })));
    for (const { f, c } of frames) {
      if (!f.species) continue;
      const winter = Math.floor((f.at / 24) % 60) >= 45;
      if (f.species === 'black_bear' || f.species === 'eastern_chipmunk') expect(winter, f.species).toBe(false);
      const p = pointInView(c.mount, f.distance!, f.off!);
      const water = world.waterAt(p.x, p.z);
      if (f.species === 'white_tailed_deer' && water !== null) expect(water - world.heightAt(p.x, p.z)).toBeLessThan(0.35);
      if (f.pose === 'swim') expect(water).not.toBeNull();
    }
    const day = frames.filter(({ f }) => f.species === 'red_squirrel').map(({ f }) => (f.at + 6) % 24);
    expect(day.length).toBeGreaterThan(20);
    expect(day.filter((h) => h > 22 || h < 3)).toEqual([]);
    const glider: FaunaRecord = { ...record('red_squirrel'), id: 'northern_flying_squirrel', active: ['night'] };
    expect(activityAt(glider, 20.5, 6, 18.5)).toBeGreaterThan(2);
    expect(activityAt(glider, 12, 6, 18.5)).toBe(0);
  });

  it('looks over small animals when hung high', () => {
    const count = (height: number) => [1, 2, 3].reduce((n, seed) => n + visits(run(card(watching(0, DAM_Z - 1, 150, 6, height), seed), 120), ['red_squirrel', 'eastern_chipmunk', 'american_mink', 'fisher']), 0);
    expect(count(1.7)).toBeLessThan(count(0.6) * 0.7);
  });
});

describe('the camera book', () => {
  const book = () => {
    const b = new TrailCamBook();
    b.reset(5);
    b.strap(dam, { x: 1, z: 2 }, 'the dam', hoursAt(8, 7), world, mild);
    b.advance(hoursAt(20, 7), records, world, () => mild, () => 0);
    return b;
  };

  it('survives a save, and shrugs off a damaged one', () => {
    const b = book();
    b.collect(1, hoursAt(20, 7));
    b.pictures.find((p) => p.frame.species)!.pasted = true;
    b.advance(hoursAt(23, 7), records, world, () => mild, () => 0);
    const copy = new TrailCamBook();
    copy.load(b.serialize(), world, 1);
    expect(copy.serialize()).toBe(b.serialize());
    expect(copy.hanging[0].site.spots.length).toBeGreaterThan(0);
    for (const bad of ['{', 'null', '{"deployments":[{"id":1}],"pictures":[{"from":9}]}']) {
      copy.load(bad, world, 1);
      expect(copy.deployments).toEqual([]);
      expect(copy.inHand).toBe(0);
    }
  });

  it('takes nothing wild while someone stands there', () => {
    const b = new TrailCamBook();
    b.strap(dam, { x: 1, z: 2 }, 'the dam', hoursAt(8, 7), world, mild);
    b.advance(hoursAt(20, 7), records, world, () => mild, () => 1);
    expect(b.deployments[0].frames.filter((f) => f.species)).toEqual([]);
  });

  it('counts a visit once in the activity chart, and only what has been named rightly', () => {
    const b = book();
    const { pictures } = b.collect(1, hoursAt(20, 7))!;
    const animal = pictures.filter((p) => p.frame.species);
    const id = animal[0].frame.species!;
    expect(b.name(animal[0], id === 'moose' ? 'fisher' : 'moose')).toBe(false);
    expect(b.activity(id).reduce((a, n) => a + n)).toBe(0);
    for (const p of animal) if (p.frame.species === id) b.name(p, id);
    const seen = new Set(animal.filter((p) => p.frame.species === id).map((p) => p.frame.visit)).size;
    expect(b.activity(id).reduce((a, n) => a + n)).toBe(seen);
    expect(b.occupancy(id, hoursAt(20, 7))).toMatchObject({ tried: 1, found: 1, nights: 12 });
    expect(b.occupancy('nobody', hoursAt(20, 7)).found).toBe(0);
  });

  it('hands over the spare once five kinds are named', () => {
    const b = book();
    const { pictures } = b.collect(1, hoursAt(20, 7))!;
    const base = pictures[0];
    b.pictures = ['a', 'b', 'c', 'd'].map((s, i) => ({ ...base, named: s, frame: { ...base.frame, species: s, visit: i } }));
    expect(b.findSpare()).toBe(false);
    expect(b.inHand).toBeNull();
    b.pictures.push({ ...base, named: 'e', frame: { ...base.frame, species: 'e', visit: 9 } });
    expect(b.findSpare()).toBe(true);
    expect(b.findSpare()).toBe(false);
    expect(b.inHand).toBe(1);
  });

  it('works out which side of the animal shows', () => {
    const north = { mount: mountAt(150, 120, 0) };
    const at = (facing: number, off = 0) => photoSubject(north, { id: 1, at: 1, tempC: 1, sky: 'fair', species: 'red_fox', seed: 1, distance: 5, off, facing, pose: 'walk', speed: 1 }, record('red_fox'), true, () => 0);
    expect([at(180).side, at(0).side, at(90).side, at(270).side]).toEqual(['front', 'back', 'right', 'left']);
    expect(at(90).inFrame).toBe(1);
    expect(at(90, 26).inFrame).toBeCloseTo(0.5, 1);
  });
});
