import { describe, expect, it } from 'vitest';
import { DECLINATION, bearingTo, turn, wrap360 } from '../src/nature/Bearing';
import {
  Apprenticeship, DeadReckoning, IRON_STRENGTH, Journey, LESSONS, PACES_PER_100M, PaceCounter, WayfindingBook, backBearing, bearingText, byCrescent, byOrion, byPolaris,
  dialReading, dialToTrue, localAttraction, naturalMethods, noonShadow, offCourse, shadowStick, stepNeedle, trueToDial, watchMethod,
  type Direction, type Iron, type Needle, type NeedleForces, type Situation,
} from '../src/nature/Wayfinding';

const RAD = Math.PI / 180;
const calm: NeedleForces = { north: DECLINATION, turnRate: 0, shake: 0, tilt: 0, time: 0 };

/** Runs a needle for a while and returns its error from north at the end of each frame. */
function swing(n: Needle, seconds: number, f: Partial<NeedleForces> = {}, dt = 1 / 60): number[] {
  const out: number[] = [];
  for (let t = 0; t < seconds; t += dt) {
    stepNeedle(n, dt, { ...calm, ...f, time: t });
    out.push(turn(f.north ?? DECLINATION, n.angle));
  }
  return out;
}

describe('the needle', () => {
  it('swings past north and settles there in two or three seconds', () => {
    const n = { angle: DECLINATION + 90, rate: 0 };
    const errors = swing(n, 4);
    expect(Math.min(...errors)).toBeLessThan(-5);
    const settled = errors.length - [...errors].reverse().findIndex((e) => Math.abs(e) > 3);
    expect(settled / 60).toBeGreaterThan(1.2);
    expect(settled / 60).toBeLessThan(3);
    expect(Math.abs(errors.at(-1)!)).toBeLessThan(0.5);
  });

  it('behaves the same at a low frame rate', () => {
    const a = { angle: 80, rate: 0 };
    const b = { angle: 80, rate: 0 };
    swing(a, 1.2, {}, 1 / 120);
    swing(b, 1.2, {}, 1 / 20);
    expect(Math.abs(turn(a.angle, b.angle))).toBeLessThan(2);
  });

  it('is dragged along by a turn, then comes back', () => {
    const n = { angle: wrap360(DECLINATION), rate: 0 };
    const dragged = swing(n, 0.5, { turnRate: 180 });
    expect(Math.max(...dragged)).toBeGreaterThan(6);
    expect(Math.max(...dragged)).toBeLessThan(45);
    expect(Math.abs(swing(n, 3).at(-1)!)).toBeLessThan(1);
  });

  it('needs a steadier hand the faster you go', () => {
    const wobble = (shake: number) => Math.max(...swing({ angle: DECLINATION, rate: 0 }, 6, { shake }).map(Math.abs));
    expect(wobble(0)).toBeLessThan(0.1);
    expect(wobble(1)).toBeGreaterThan(0.8);
    expect(wobble(1)).toBeLessThan(5);
    expect(wobble(1.9)).toBeGreaterThan(wobble(1) * 2);
  });

  it('sticks to the capsule when held steeply', () => {
    const drag = (tilt: number) => Math.max(...swing({ angle: DECLINATION, rate: 0 }, 0.4, { turnRate: 120, tilt }));
    expect(drag(70)).toBeGreaterThan(drag(0) * 1.5);
  });
});

describe('local attraction', () => {
  const pan = [{ x: 0, z: 0, strength: IRON_STRENGTH.sugarhouse_ruin }];
  const wire = [{ x: 0, z: 0, strength: IRON_STRENGTH.barbed_wire_tree }];
  const worst = (irons: Iron[], d: number) => Math.max(...Array.from({ length: 72 }, (_, i) => Math.abs(localAttraction(Math.cos(i * 5 * RAD) * d, Math.sin(i * 5 * RAD) * d, irons))));

  it('is strong beside the iron and gone a few steps away', () => {
    expect(worst(pan, 2.1)).toBeGreaterThan(15);
    expect(worst(pan, 2.1)).toBeLessThan(45);
    expect(worst(pan, 4)).toBeGreaterThan(2);
    expect(worst(pan, 10)).toBeLessThan(0.6);
    expect(worst(wire, 0.8)).toBeGreaterThan(6);
    expect(worst(wire, 3)).toBeLessThan(1);
    expect(localAttraction(50, 50, pan)).toBeCloseTo(0);
  });

  it('pulls to either side, depending on where you stand', () => {
    const around = Array.from({ length: 24 }, (_, i) => localAttraction(Math.cos(i * 15 * RAD) * 3, Math.sin(i * 15 * RAD) * 3, pan));
    expect(Math.max(...around)).toBeGreaterThan(4);
    expect(Math.min(...around)).toBeLessThan(-4);
  });
});

describe('the dial', () => {
  it('reads magnetic bearings until the declination screw is set, and true ones after', () => {
    // Facing due east with a settled needle.
    expect(dialReading(90, DECLINATION, 0)).toBeCloseTo(104);
    expect(dialReading(90, DECLINATION, DECLINATION)).toBeCloseTo(90);
    for (const adjustment of [0, DECLINATION]) for (const b of [0, 77, 200, 359]) expect(turn(b, dialToTrue(trueToDial(b, adjustment), adjustment))).toBeCloseTo(0);
    expect(dialToTrue(104, 0)).toBeCloseTo(90);
  });

  it('has red in the shed only when the holder faces along the bearing', () => {
    const set = trueToDial(210, 0);
    expect(offCourse(set, 210, DECLINATION, 0)).toBeCloseTo(0);
    expect(offCourse(set, 190, DECLINATION, 0)).toBeCloseTo(20);
    expect(Math.abs(offCourse(set, 30, DECLINATION, 0))).toBeCloseTo(180);
    expect(backBearing(224)).toBeCloseTo(44);
  });

  it('writes bearings with three figures', () => {
    expect([bearingText(7.4), bearingText(359.7), bearingText(118)]).toEqual(['007°', '000°', '118°']);
  });
});

describe('dead reckoning', () => {
  it('turns paces into metres and a square walk into home', () => {
    const pace = new PaceCounter();
    for (let i = 0; i < PACES_PER_100M * 2; i++) pace.step();
    expect(pace.doublePaces).toBe(PACES_PER_100M);
    expect(pace.metres()).toBeCloseTo(100);
    const dr = new DeadReckoning();
    dr.leg(90, PACES_PER_100M);
    dr.leg(180, PACES_PER_100M);
    expect(dr.homeDistance).toBeCloseTo(141.4, 0);
    expect(dr.homeBearing).toBeCloseTo(315);
    expect(dr.uncertainty).toBeGreaterThan(8);
    dr.leg(270, PACES_PER_100M);
    dr.leg(0, PACES_PER_100M);
    expect(dr.homeDistance).toBeCloseTo(0);
  });
});

/** Where the sun stands over the valley (44.2° N) for a solar declination and solar hour. */
function sunAt(declination: number, hour: number): Direction {
  const [lat, dec, h] = [44.2 * RAD, declination * RAD, (hour - 12) * 15 * RAD];
  const east = -Math.cos(dec) * Math.sin(h);
  const north = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(h);
  const up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h);
  return { azimuth: bearingTo(0, 0, east, -north), altitude: Math.asin(up) / RAD };
}
const [MIDSUMMER, EQUINOX, MIDWINTER] = [23.4, 0, -23.4];

describe('natural navigation', () => {
  it('trusts the noon shadow at noon, and less in summer when the clock is out', () => {
    for (const d of [MIDSUMMER, EQUINOX, MIDWINTER]) expect(noonShadow(sunAt(d, 12)).error).toBeCloseTo(0);
    expect(Math.abs(noonShadow(sunAt(MIDSUMMER, 12.5)).error)).toBeGreaterThan(10);
    expect(Math.abs(noonShadow(sunAt(MIDWINTER, 12.5)).error)).toBeLessThan(8);
  });

  it('knows when the shadow stick leans', () => {
    const stick = (d: number, h: number) => shadowStick(sunAt(d, h), sunAt(d, h + 0.25));
    for (const h of [8, 10, 12, 15]) expect(Math.abs(stick(EQUINOX, h).error)).toBeLessThan(0.5);
    expect(stick(MIDSUMMER, 11.9).grade).toBe('good');
    expect(Math.abs(stick(MIDSUMMER, 7).error)).toBeGreaterThan(18);
    expect(Math.abs(stick(MIDWINTER, 9).error)).toBeGreaterThan(10);
  });

  it('knows the watch method is fair in winter and misleading in summer', () => {
    expect(watchMethod(sunAt(EQUINOX, 12), 12).error).toBeCloseTo(0);
    expect(Math.abs(watchMethod(sunAt(MIDWINTER, 9.5), 9.5).error)).toBeLessThan(10);
    expect(Math.abs(watchMethod(sunAt(MIDSUMMER, 9.5), 9.5).error)).toBeGreaterThan(20);
    expect(watchMethod(sunAt(MIDSUMMER, 9.5), 9.5).grade).toBe('misleading');
  });

  it('holds Polaris above all, and Orion only near the horizon', () => {
    expect(byPolaris({ azimuth: 359.2, altitude: 44 })).toMatchObject({ grade: 'good' });
    expect(byOrion({ azimuth: 91, altitude: 2 })!.error).toBeCloseTo(1);
    expect(byOrion({ azimuth: 269, altitude: 2 })!.error).toBeCloseTo(-1);
    expect(byOrion({ azimuth: 180, altitude: 45 })).toBeNull();
    expect(byCrescent({ azimuth: 200, altitude: 30, lit: 0.95 })).toBeNull();
    // A moon in the southwest whose horns lean back toward the south.
    expect(Math.abs(byCrescent({ azimuth: 215, altitude: 35, lit: 0.2, tilt: 40 })!.error)).toBeLessThan(10);
  });

  it('lists what can be used now, best first', () => {
    expect(naturalMethods({ hour: 12, sun: null })).toEqual([]);
    const noon = naturalMethods({ hour: 12, sun: sunAt(MIDSUMMER, 12) }, sunAt(MIDSUMMER, 12.25));
    expect(noon.map((m) => m.method).sort()).toEqual(['noon_shadow', 'shadow_stick', 'watch']);
    const morning = naturalMethods({ hour: 9.5, sun: sunAt(MIDSUMMER, 9.5) }, sunAt(MIDSUMMER, 9.75));
    expect(morning[0].method).toBe('shadow_stick');
    expect(naturalMethods({ hour: 23, polaris: { azimuth: 0.5, altitude: 44 }, orion: { azimuth: 95, altitude: 6 } })[0].method).toBe('polaris');
  });
});

describe('lessons', () => {
  it('are complete, distinct and plainly written', () => {
    expect(LESSONS.length).toBeGreaterThanOrEqual(14);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) {
      for (const text of [l.title, l.body, l.tryIt, l.truth, l.unlock]) expect(text.length, l.id).toBeGreaterThan(4);
      expect(l.sources.length, l.id).toBeGreaterThan(0);
      for (const s of l.sources) expect(s).toMatch(/^https:\/\//);
      const words = l.body.split(/\s+/).length;
      expect(words, l.id).toBeLessThan(110);
      expect(words / (l.body.match(/[.?!](\s|$)/g) ?? []).length, l.id).toBeLessThan(20);
    }
  });

  it('open once each and survive a save', () => {
    const book = new WayfindingBook();
    expect(book.lessons.filter((l) => l.unlocked).map((l) => l.id)).toEqual(['reading_compass', 'lost']);
    expect(book.learn('polaris')?.id).toBe('polaris');
    expect(book.learn('polaris')).toBeNull();
    expect(book.learn('nonsense')).toBeNull();
    book.setBearing(118, 4, -9);
    book.adjustment = DECLINATION;
    book.write({ day: 2, hour: 9, dial: 118, reference: 'magnetic', from: 'Kettle Bog', toward: null, x: 4, z: -9 });
    expect(book.achieve('sun', 'bog', 3)).toBe(true);
    expect(book.achieve('sun', 'cove', 4)).toBe(false);
    const again = new WayfindingBook();
    again.load(book.serialize());
    expect(again.bearing).toEqual({ dial: 118, reference: 'true', true: 118, x: 4, z: -9 });
    expect(again.knows('polaris')).toBe(true);
    expect(again.notes).toEqual(book.notes);
    expect(again.feats.get('sun')).toEqual({ place: 'bog', day: 3 });
    for (const bad of ['', 'not json', '{"bezel":"x","notes":[null,3],"known":7,"feats":[1]}', null]) {
      again.load(bad);
      expect(again.bearing).toBeNull();
      expect(again.notes).toEqual([]);
      expect(again.knows('lost')).toBe(true);
    }
  });
});

describe('learning by doing', () => {
  const here: Situation = {
    x: 200, z: 0, heading: 0, pitch: 0, speed: 0, compassUp: false, off: null, bearingsTaken: 0, paces: 0, streamDistance: 200,
    sky: { hour: 10 }, open: true, iron: 0, found: () => false,
  };
  const earned = (s: Partial<Situation>, seconds = 15): string[] => {
    const a = new Apprenticeship();
    const out = new Set<string>();
    for (let t = 0; t < seconds; t += 0.2) for (const id of a.update(0.2, { ...here, ...s })) out.add(id);
    return [...out];
  };

  it('teaches nothing to someone standing idle in the woods', () => {
    expect(earned({ open: false })).toEqual([]);
  });

  it('teaches the compass to someone using it', () => {
    expect(earned({ compassUp: true, off: 2 })).toEqual(['red_in_shed']);
    expect(earned({ compassUp: true, off: 2 }, 0.5)).toEqual([]);
    expect(earned({ compassUp: true, off: -178 })).toEqual(['back_bearing']);
    expect(earned({ compassUp: true, iron: -9 })).toEqual(['local_attraction']);
    expect(earned({ bearingsTaken: 2 })).toEqual(['declination']);
    expect(earned({ off: 40, paces: 90 })).toEqual(['pacing']);
  });

  it('teaches the sky to someone looking at it', () => {
    const polaris = { azimuth: 0, altitude: 44 };
    expect(earned({ pitch: 40, sky: { hour: 23, polaris } })).toEqual(['polaris']);
    expect(earned({ pitch: 40, sky: { hour: 23, polaris }, open: false })).toEqual([]);
    expect(earned({ pitch: 40, heading: 120, sky: { hour: 23, polaris } })).toEqual([]);
    expect(earned({ heading: 92, pitch: 5, sky: { hour: 20, orion: { azimuth: 91, altitude: 5 } } })).toEqual(['orion']);
    expect(earned({ heading: 180, pitch: 10, sky: { hour: 12, sun: { azimuth: 180, altitude: 40 } } })).toEqual(['noon_sun']);
    expect(earned({ heading: 0, pitch: -30, sky: { hour: 12, sun: { azimuth: 180, altitude: 40 } } }, 5)).toEqual(['noon_sun']);
    expect(earned({ heading: 0, pitch: -5, sky: { hour: 12, sun: { azimuth: 180, altitude: 40 } } })).toEqual([]);
    expect(earned({ pitch: -35, sky: { hour: 10, sun: { azimuth: 140, altitude: 40 } } })).toEqual(['shadow_stick']);
    expect(earned({ heading: 140, pitch: 30, sky: { hour: 10, sun: { azimuth: 140, altitude: 40 } } })).toEqual(['watch']);
    expect(earned({ found: (id) => id === 'moss' })).toEqual(['moss']);
  });

  it('teaches handrails beside the brook, and aiming off on coming down to it', () => {
    const a = new Apprenticeship();
    const out = new Set<string>();
    for (let z = 0; z < 200; z += 1) for (const id of a.update(0.3, { ...here, z, streamDistance: 6 })) out.add(id);
    expect([...out]).toEqual(['handrail']);
    const b = new Apprenticeship();
    out.clear();
    for (let x = 150; x > 2; x -= 1) for (const id of b.update(0.3, { ...here, x, streamDistance: x, off: 30, paces: 79 })) out.add(id);
    expect([...out]).toEqual(['aiming_off']);
  });
});

describe('noticing skill', () => {
  const bog = { id: 'bog' as const, x: 0, z: -400, radius: 60 };
  /** Walks north from the origin to the bog, straying sideways as told. */
  const walk = (j: Journey, options: { compassUp?: boolean; sky?: 'sun' | 'stars' | null; stream?: number; stray?: (z: number) => number } = {}) => {
    const { compassUp = false, sky = 'sun', stream = 200, stray = () => 0 } = options;
    for (let z = 0; z > -400; z--) {
      const x = stray(z);
      const inside = Math.hypot(x - bog.x, z - bog.z) < bog.radius;
      const feat = j.step({ x, z, compassUp, sky, streamDistance: stream }, inside ? bog : null);
      if (feat) return feat;
    }
    return null;
  };

  it('knows a walk by the sun or the stars from one by compass or by brook', () => {
    expect(walk(new Journey())).toBe('sun');
    expect(walk(new Journey(), { sky: 'stars' })).toBe('stars');
    expect(walk(new Journey(), { sky: null })).toBeNull();
    expect(walk(new Journey(), { compassUp: true })).toBeNull();
    expect(walk(new Journey(), { stream: 8 })).toBeNull();
    expect(walk(new Journey(), { stray: (z) => 60 * Math.sin(z / 15) })).toBeNull();
  });

  it('credits a bearing that was followed, not one that was ignored', () => {
    const follow = (bearing: number) => {
      const j = new Journey();
      j.step({ x: 0, z: 0, compassUp: true, sky: null, streamDistance: 200 }, null);
      j.setCourse(0, 0, bearing);
      return walk(j, { compassUp: true, sky: null });
    };
    expect(follow(3)).toBe('bearing');
    expect(follow(60)).toBeNull();
  });

  it('is not fooled by a jump to somewhere else', () => {
    const j = new Journey();
    j.step({ x: 0, z: 0, compassUp: false, sky: 'sun', streamDistance: 200 }, null);
    expect(j.step({ x: 0, z: -390, compassUp: false, sky: 'sun', streamDistance: 200 }, bog)).toBeNull();
  });
});
