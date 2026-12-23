import { describe, expect, it } from 'vitest';
import casesData from '../src/data/cases.json';
import { FAUNA_RECORDS } from '../src/nature/Expedition';
import { identifyRange } from '../src/nature/Field';
import type { PlaceId } from '../src/nature/Land';
import { Hush, WAKE_SECONDS, flightDistance, footingAt, noiseOf, notice, perceive, scentRatio, windVector, type Approach, type Situation } from '../src/nature/Senses';
import type { DayPart } from '../src/nature/types';
import { WARINESS_SOURCES, warinessOf } from '../src/nature/Wariness';
import type { Season } from '../src/sim/Types';
import { FaunaBrain, type FaunaContext } from '../src/world/fauna/FaunaBrain';
import { traitsOf } from '../src/world/fauna/FaunaTraits';
import { outing, valley, type Gait } from './outings';

const record = (id: string) => FAUNA_RECORDS.find((r) => r.id === id)!;
const wary = (id: string) => warinessOf(record(id), traitsOf(record(id)).wary);
const deer = wary('white_tailed_deer');

/** A person 60 m due west of an animal, walking, on a still-ish summer day in the open. */
const scene = (o: Partial<Situation> = {}): Situation => ({ dx: 60, dz: 0, distance: 60, speed: 3.2, crouching: false, noise: 0.4, blocked: false, open: 1, dark: 0, shade: 0, outlined: 0, windFrom: 90, windMs: 2.5, rain: 0, fog: 0, rush: 0, ahead: 1, busy: false, glare: 0, ...o });
const approach = (o: Partial<Approach> = {}): Approach => ({ speed: 3.2, crouching: false, direct: 1, calm: 0, cover: 0.5, company: 0, resting: false, scented: false, ...o });

describe('the senses', () => {
  it('blow scent downwind only', () => {
    // A westerly blows toward the east.
    expect(windVector(270).x).toBeCloseTo(1);
    expect(windVector(0).z).toBeCloseTo(1);
    const at = (dx: number, dz: number, from = 270, ms = 2.5) => scentRatio(dx, dz, deer.scent, from, ms, 0);
    expect(at(100, 0)).toBeGreaterThan(1);
    expect(at(-100, 0)).toBeLessThan(0.2);
    expect(at(0, 100)).toBeLessThan(0.4);
    expect(at(100, 0, 270, 11)).toBeLessThan(at(100, 0));
    expect(scentRatio(5, 0, wary('wild_turkey').scent, 270, 2.5, 0)).toBe(0);
  });

  it('tell quiet ground and slow feet from loud and fast', () => {
    const leaves = footingAt('hardwood', 'autumn', 0, 0, false);
    const moss = footingAt('spruce_fir', 'autumn', 0, 0, false);
    expect(noiseOf(3.2, false, leaves)).toBeGreaterThan(3 * noiseOf(3.2, false, moss));
    expect(noiseOf(3.2, false, footingAt('hardwood', 'autumn', 0, 0.6, false))).toBeLessThan(0.5 * noiseOf(3.2, false, leaves));
    expect(noiseOf(6.2, false, leaves)).toBeGreaterThan(noiseOf(3.2, false, leaves));
    expect(noiseOf(1.6, true, leaves)).toBeLessThan(0.35 * noiseOf(3.2, false, leaves));
    expect(noiseOf(0, false, leaves)).toBe(0);
  });

  it('miss the still, the low and the hidden, and lose sounds in rain and rushing water', () => {
    const sees = (o: Partial<Situation>) => perceive(deer, scene(o)).sight;
    expect(sees({})).toBeGreaterThan(1);
    expect(sees({ speed: 0 })).toBeLessThan(0.8);
    expect(sees({ speed: 1.6, crouching: true })).toBeLessThan(0.65 * sees({}));
    expect(sees({ blocked: true })).toBe(0);
    expect(sees({ outlined: 1 })).toBeGreaterThan(sees({}));
    expect(sees({ shade: 1 })).toBeLessThan(sees({}));
    const hears = (o: Partial<Situation>) => perceive(deer, scene(o)).hearing;
    expect(hears({ rain: 1 })).toBeLessThan(0.5 * hears({}));
    expect(hears({ rush: 1 })).toBeLessThan(0.5 * hears({}));
  });

  it('build awareness on good evidence, stall on a mere hint and fade in peace', () => {
    const run = (sight: number, seconds: number, from = 0) => {
      let a = from;
      for (let t = 0; t < seconds; t += 0.1) a = notice(a, { sight, hearing: 0, scent: 0 }, 0.1);
      return a;
    };
    expect(run(1.5, 2)).toBeGreaterThan(0.5);
    expect(run(0.85, 20)).toBeLessThan(0.5);
    expect(run(0.3, 40, 0.8)).toBe(0);
  });

  it('make haste, a straight line and a known scent cost distance; patience earns it', () => {
    const d = (o: Partial<Approach> = {}) => flightDistance(deer.flight, approach(o));
    expect(d({ speed: 6.2 })).toBeGreaterThan(d());
    expect(d({ direct: 0 })).toBeLessThan(d());
    expect(d({ scented: true })).toBeGreaterThan(d());
    expect(d({ cover: 0 })).toBeGreaterThan(d({ cover: 1 }));
    expect(d({ resting: true })).toBeLessThan(d());
    expect(d({ speed: 1.6, crouching: true })).toBeLessThan(0.6 * d());
    expect(d({ speed: 0, calm: 0.5 })).toBeLessThan(0.3 * d());
  });

  it('let the woods settle about ten minutes after someone sits down', () => {
    const h = new Hush();
    const run = (seconds: number, speed: number, crouching = false) => {
      for (let t = 0; t < seconds; t += 0.1) h.update(0.1, speed, crouching, speed / 8);
    };
    run(30, 3.2);
    expect(h.level).toBeGreaterThan(0.7);
    expect(h.ease(deer.settles)).toBe(0);
    run(WAKE_SECONDS / 4, 0);
    expect(h.ease(wary('black_capped_chickadee').settles)).toBe(1);
    expect(h.ease(deer.settles)).toBeLessThan(0.5);
    run((WAKE_SECONDS * 3) / 4, 0);
    expect(h.level).toBeLessThan(0.08);
    expect(h.ease(deer.settles)).toBeGreaterThan(0.9);
    // Creeping disturbs far less than striding.
    const creep = new Hush();
    for (let t = 0; t < 60; t += 0.1) creep.update(0.1, 1.6, true, 0.15);
    expect(creep.level).toBeLessThan(0.3);
  });
});

describe('the wariness table', () => {
  it('gives every species sane distances from a listed source', () => {
    for (const r of FAUNA_RECORDS) {
      const w = warinessOf(r, traitsOf(r).wary);
      expect(w.flight, r.id).toBeGreaterThan(0);
      expect(w.flight, r.id).toBeLessThan(140);
      if (!w.holds) expect(Math.max(w.sight, w.hearing, w.scent), r.id).toBeGreaterThan(w.flight);
      expect(WARINESS_SOURCES[w.source], r.id).toBeDefined();
    }
    expect(wary('white_tailed_deer').flight).toBeGreaterThan(wary('hermit_thrush').flight * 4);
  });

  it('makes a fair guess at a species without a row', () => {
    const raccoon = warinessOf({ ...record('red_fox'), id: 'raccoon', lengthCm: 60 }, 14);
    expect(raccoon.flight).toBeGreaterThan(14);
    expect(raccoon.flight).toBeLessThan(45);
    expect(warinessOf({ ...record('veery'), id: 'white_breasted_nuthatch' }, 6).sentinel).toBe(true);
  });
});

describe('meeting people', () => {
  const ctx = (o: Partial<FaunaContext>): FaunaContext => ({ x: 0, y: 0, z: 0, forwardX: 1, forwardZ: 0, speed: 0, crouching: false, season: 'summer', dayPart: 'dusk', storm: 0, health: 1, ...o });
  /** A wild deer in the old field, and someone walking up to it from a side. */
  const stalk = (fromAngle: number, speed: number, crouching: boolean, seed = 3) => {
    const brain = new FaunaBrain(FAUNA_RECORDS, valley, seed);
    Object.assign(brain, { populate: () => {} });
    const a = brain.spawn('white_tailed_deer', 330, 190)!;
    a.nerve = 1;
    a.pinned = false;
    const lessons: string[] = [];
    brain.onLesson = (id) => lessons.push(id);
    const ux = Math.cos(fromAngle);
    const uz = Math.sin(fromAngle);
    for (let d = 170; d > 4; d -= speed * 0.1) {
      const x = a.x + ux * d;
      const z = a.z + uz * d;
      brain.update(0.1, ctx({ x, z, y: valley.heightAt(x, z), forwardX: -ux, forwardZ: -uz, speed, crouching, weather: { windFrom: 270, windMs: 3, rain: 0, fog: 0 } }));
      if (a.leaving) return { at: d, a, brain, lessons };
    }
    return { at: 0, a, brain, lessons };
  };

  it('a deer lets someone creeping up into the wind far closer than one striding down it', () => {
    // From the east the wind is in your face; from the west it carries your scent ahead of you.
    const mean = (angle: number, speed: number, crouching: boolean) => [3, 4, 5].reduce((n, s) => n + stalk(angle, speed, crouching, s).at / 3, 0);
    const careless = mean(Math.PI, 3.2, false);
    const careful = mean(0, 1.6, true);
    expect(careless).toBeGreaterThan(55);
    expect(careful).toBeLessThan(45);
    expect(careful).toBeGreaterThan(8);
  });

  it('a fright takes it right out of sight, and it returns once all is quiet', () => {
    const { a, brain } = stalk(Math.PI, 3.2, false);
    const x = a.x - 60;
    const z = a.z;
    const here = ctx({ x, z, y: valley.heightAt(x, z), forwardX: -1, speed: 0 });
    let farthest = 0;
    for (let t = 0; t < 60; t += 0.1) {
      brain.update(0.1, here);
      if (brain.animals.includes(a)) farthest = Math.max(farthest, Math.hypot(a.x - x, a.z - z));
    }
    expect(farthest).toBeGreaterThan(110);
    expect(brain.animals).not.toContain(a);
    // The census is off with the arrivals, so ask it directly.
    let back = null;
    for (let t = 0; t < 1200 && !back; t += 0.5) {
      brain.update(0.1, here);
      brain.hush.level = 0;
      (brain as unknown as { clock: number }).clock += 0.4;
      (brain as unknown as { comeBack(c: FaunaContext): void }).comeBack(here);
      back = brain.animals.find((o) => o.who === a.who);
    }
    expect(back).toBeTruthy();
  });

  it('a scolding squirrel makes the neighbours look up', () => {
    const brain = new FaunaBrain(FAUNA_RECORDS, valley, 9);
    Object.assign(brain, { populate: () => {} });
    const p = { x: 250, z: -90 };
    const squirrel = brain.spawn('red_squirrel', p.x, p.z)!;
    const far = brain.spawn('white_tailed_deer', p.x + 34, p.z + 6)!;
    let most = 0;
    for (let t = 0; t < 25; t += 0.1) {
      const x = squirrel.x - 13;
      const z = squirrel.z;
      // Deer behind a screen: it cannot see, hear or smell for itself.
      far.sense.sight = far.sense.hearing = far.sense.scent = 0;
      far.lookIn = 9;
      brain.update(0.1, ctx({ x, z, y: valley.heightAt(x, z), dayPart: 'day', speed: 1.5 }));
      most = Math.max(most, far.awareness);
    }
    expect(most).toBeGreaterThan(0.1);
  });

  it('white light holds a deer and then drives it off; red does not', () => {
    const night = (glare: number) => {
      const brain = new FaunaBrain(FAUNA_RECORDS, valley, 5);
      Object.assign(brain, { populate: () => {} });
      const a = brain.spawn('white_tailed_deer', 330, 190)!;
      const x = a.x + 26;
      const states = new Set<string>();
      for (let t = 0; t < 12; t += 0.1) {
        brain.update(0.1, ctx({ x, z: a.z, y: valley.heightAt(x, a.z), dayPart: 'night', crouching: true, glare: () => glare }));
        states.add(a.leaving ? 'leaving' : a.state);
      }
      return states;
    };
    expect([...night(0.7)]).toEqual(expect.arrayContaining(['alert', 'leaving']));
    expect(night(0.08).has('leaving')).toBe(false);
  });
});

describe('ten minutes in the woods', () => {
  const total = (gait: Gait) => {
    const sum = { good: 0, unaware: 0, large: 0, largeUnaware: 0 };
    for (const place of ['farm', 'cove'] as const) {
      for (const seed of [1, 2]) {
        const o = outing({ gait, place, seed, seconds: 360, season: seed === 1 ? 'summer' : 'autumn' });
        sum.good += o.good / 4;
        sum.unaware += o.unaware / 4;
        sum.large += o.large / 4;
        sum.largeUnaware += o.largeUnaware / 4;
      }
    }
    return sum;
  };

  it('repays care: the runner sees little that is not leaving, the careful see animals at their ease', () => {
    const runner = total('runner');
    const stalker = total('stalker');
    const sitter = total('sitter');
    expect(stalker.unaware).toBeGreaterThan(2 * runner.unaware);
    expect(sitter.unaware).toBeGreaterThan(1.5 * runner.unaware);
    expect(stalker.unaware).toBeGreaterThan(4);
    // Seen, but earned: no zoo.
    expect(stalker.large).toBeLessThan(5);
  }, 180_000);
});

describe('a sit spot', () => {
  it('comes back to life round someone who walks in, sits down and waits', () => {
    for (const place of ['farm', 'sugarbush'] as const) {
      let level = 1;
      // Songs struck up, not songs going on: those begun before the disturbance are let finish.
      const begun = { early: 0, late: 0 };
      for (const seed of [4, 5, 6]) {
        let before = new Set<number>();
        outing({
          gait: 'sitter', place, season: 'summer', dayPart: 'dawn', seed, seconds: WAKE_SECONDS + 45,
          each: (brain, _c, t) => {
            if (t < 0.05) brain.hush.level = 0.8;
            level = brain.hush.level;
            const now = new Set(brain.animals.filter((a) => a.state === 'singing').map((a) => a.who));
            const fresh = [...now].filter((who) => !before.has(who)).length;
            before = now;
            if (t > 1 && t < 26) begun.early += fresh;
            else if (t > WAKE_SECONDS && t < WAKE_SECONDS + 25) begun.late += fresh;
          },
        });
        expect(level, place).toBeLessThan(0.12);
      }
      expect(begun.late, place).toBeGreaterThan(begun.early * 1.5);
    }
  }, 60_000);
});

describe('clues that are animals', () => {
  const clues = casesData.cases.flatMap((c) => c.clues.filter((id) => record(id)).map((id) => [id, c.place] as const));
  it.each(clues)('%s can be found at %s', (id, place) => {
    const r = record(id);
    const season: Season = r.seasons[0];
    const dayPart: DayPart = r.active[0];
    const small = r.lengthCm < 30;
    let minutes = 0;
    let found = false;
    for (let seed = 1; seed <= 8 && !found; seed++) {
      const range = small ? 40 : Math.min(110, identifyRange(r.lengthCm / 200, { power: 5 }));
      outing({
        gait: seed % 2 ? 'walker' : 'sitter', place: place as PlaceId, season, dayPart, seed, seconds: 300,
        each: (brain, c, t) => {
          if (!found && brain.animals.some((a) => a.record === r && !a.hidden && !a.leaving && Math.hypot(a.x - c.x, a.z - c.z) < range)) {
            found = true;
            minutes += t / 60;
          }
        },
      });
      if (!found) minutes += 5;
    }
    expect(found, `${id} after ${minutes.toFixed(0)} min`).toBe(true);
  }, 120_000);
});

