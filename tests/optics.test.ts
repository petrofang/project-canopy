import { describe, expect, it } from 'vitest';
import { FocusWheel, Hands, markRange, misfocus, namingRange, sharpness, usefulPower, type Holder } from '../src/nature/Optics';
import { pickSubject, type Eye } from '../src/nature/Field';
import { crownProfile, firstScreen, shareSeen, ENOUGH, type Screen } from '../src/nature/Sightline';
import type { Observable } from '../src/nature/types';
import { jovianMoons } from '../src/sky/JovianMoons';

/** Widest swing of the view over a few seconds, after the hands have had time to settle. */
function swing(h: Holder, before: Array<[seconds: number, h: Holder]> = []): number {
  const hands = new Hands();
  const run = (s: number, now: Holder, each = () => {}) => {
    for (let t = 0; t < s; t += 1 / 60) {
      hands.step(1 / 60, now);
      each();
    }
  };
  for (const [s, was] of before) run(s, was);
  run(before.length ? 0.5 : 4, h);
  let widest = 0;
  run(4, h, () => (widest = Math.max(widest, Math.hypot(hands.x, hands.y))));
  return widest;
}

describe('field glasses', () => {
  const standing: Holder = { speed: 0, crouching: false, braced: false };

  it('steady in order: braced, crouched, standing, winded, walking', () => {
    const order = [
      swing({ ...standing, braced: true }),
      swing({ ...standing, crouching: true }),
      swing(standing),
      swing(standing, [[8, { ...standing, speed: 6 }]]),
      swing({ ...standing, speed: 3 }),
    ];
    for (let i = 1; i < order.length; i++) expect(order[i], `step ${i} of ${order.map((v) => v.toFixed(3))}`).toBeGreaterThan(order[i - 1] * 1.2);
    // Standing quietly, the wander is a small part of a 7.5 degree field.
    expect(order[2]).toBeLessThan(0.2);
  });

  it('are worth about six times in the hand, more on a trunk, less at night', () => {
    const settle = (h: Holder) => {
      const hands = new Hands();
      for (let i = 0; i < 400; i++) hands.step(1 / 60, h);
      return hands.sway;
    };
    const hand = usefulPower(settle(standing));
    expect(hand).toBeGreaterThan(5);
    expect(hand).toBeLessThan(7);
    expect(usefulPower(settle({ ...standing, braced: true }))).toBeGreaterThan(hand + 0.5);
    expect(usefulPower(settle(standing), 0)).toBeLessThan(hand / 2);
    // A thrush by eye across a path, with glasses across a clearing.
    expect(namingRange(0.09)).toBeCloseTo(11, 0);
    expect(namingRange(0.09, { power: hand })).toBeGreaterThan(55);
    expect(namingRange(0.09, { power: hand })).toBeLessThan(80);
    // Eye ring, 1.5 mm: arm's length and a little by eye, a few metres off with glasses.
    expect(markRange(0.0015)).toBeLessThan(3);
    expect(markRange(0.0015, { power: hand })).toBeGreaterThan(12);
  });

  it('help only while raised', () => {
    const eye: Eye = { x: 0, y: 1.65, z: 0, dx: 0, dy: 0, dz: -1 };
    const bird: Observable = { kind: 'fauna', id: 'hermit_thrush', x: 0, y: 1.65, z: -45, radius: 0.09 };
    const crown: Observable = { kind: 'flora', id: 'sugar_maple', x: 0, y: 1.7, z: -45, radius: 5 };
    const owned = new Set(['binoculars' as const]);
    expect(pickSubject(eye, [bird], owned)?.obstacle).toBe('too_far');
    expect(pickSubject(eye, [crown, bird], owned, undefined, undefined, undefined, { power: 6 })).toMatchObject({ subject: { id: 'hermit_thrush' }, obstacle: null });
    // Aim is as much finer: a degree off is another part of the view.
    expect(pickSubject(eye, [{ ...bird, x: 0.8 }], owned, undefined, undefined, undefined, { power: 6 })).toBeNull();
  });
});

describe('the focus wheel', () => {
  const run = (f: FocusWheel, seconds: number, subject: number, swing = 0) => {
    for (let t = 0; t < seconds; t += 1 / 60) f.step(1 / 60, subject, swing);
  };

  it('blurs what is near when set far, and forgives what is nearly right', () => {
    expect(sharpness(80, 120)).toBe(1);
    expect(sharpness(6, 120)).toBe(0);
    expect(misfocus(5, 120)).toBeGreaterThan(misfocus(10, 120));
  });

  it('finds the subject by itself within half a second', () => {
    const f = new FocusWheel();
    f.raise(70);
    expect(sharpness(70, f.distance)).toBeLessThan(0.6);
    run(f, 0.5, 70);
    expect(sharpness(70, f.distance)).toBe(1);
    run(f, 0.6, 9);
    expect(sharpness(9, f.distance)).toBe(1);
  });

  it('leaves a setting of the player\'s own alone until they look elsewhere', () => {
    const f = new FocusWheel();
    f.raise(100);
    run(f, 1, 100);
    for (let i = 0; i < 12; i++) f.turn(-1);
    const set = f.distance;
    expect(sharpness(100, set)).toBe(0);
    run(f, 3, 100, 0.004);
    expect(f.distance).toBe(set);
    run(f, 1.2, 100, 0.1);
    expect(sharpness(100, f.distance)).toBe(1);
  });
});

describe('seeing through the woods', () => {
  const eye = { x: 0, y: 1.65, z: 0 };
  const deer = { x: 0, y: 1, z: -60, radius: 0.9 };
  // A spruce: foliage from near the ground, narrowing upward. A maple: clear bole under a high crown.
  const spruce = crownProfile(Array.from({ length: 2000 }, (_, i) => ({ p: [Math.cos(i) * (1 - i / 2000) * 2.8 * ((i % 7) / 6), 0.3 + (i / 2000) * 19, Math.sin(i) * (1 - i / 2000) * 2.8 * ((i % 7) / 6)], s: 1 })), 20);
  const maple = crownProfile(Array.from({ length: 2000 }, (_, i) => ({ p: [Math.cos(i) * 6 * ((i % 7) / 6), 13 + (i % 100) / 10, Math.sin(i) * 6 * ((i % 7) / 6)], s: 1 })), 24);
  const tree = (x: number, z: number, crown: typeof spruce | null, trunk = 0.2): Screen => ({ x, y: 0, z, scale: 1, trunk, crown, leaf: 1 });

  it('is stopped by a spruce but not by a crown overhead or one thin stem', () => {
    expect(shareSeen(eye, deer, [])).toBe(1);
    expect(shareSeen(eye, deer, [tree(0.3, -30, spruce)])).toBeLessThan(ENOUGH);
    expect(shareSeen(eye, deer, [tree(3, -30, maple)])).toBeGreaterThan(0.95);
    expect(shareSeen(eye, deer, [tree(0, -30, maple, 0.12)])).toBeGreaterThan(ENOUGH);
    expect(shareSeen(eye, deer, [tree(0, -30, maple, 0.6)])).toBeLessThan(ENOUGH);
    expect(shareSeen(eye, deer, [tree(0, -80, spruce)])).toBe(1);
  });

  it('tells a woodpecker on the near side of a trunk from one behind it', () => {
    const trunk = tree(0, -20, maple, 0.3);
    const bird = (z: number) => ({ x: 0, y: 4, z, radius: 0.12 });
    expect(shareSeen(eye, bird(-19.68), [trunk])).toBeGreaterThan(0.9);
    expect(shareSeen(eye, bird(-20.32), [trunk])).toBeLessThan(ENOUGH);
  });

  it('gives the focus a trunk to rest on', () => {
    expect(firstScreen(eye, { x: 0, y: 0, z: -1 }, 100, [tree(0, -40, maple, 0.3), tree(4, -10, maple)])).toBeCloseTo(40, 0);
    expect(firstScreen(eye, { x: 0, y: 0, z: -1 }, 100, [tree(4, -10, null)])).toBe(Infinity);
  });
});

describe('the moons of Jupiter', () => {
  it('stand where JPL Horizons puts them', () => {
    // Geocentric offsets from Jupiter, 2023-02-25 and -27, arcseconds west along the line of the moons.
    const seen = { 2460000.5: { Io: -32.6, Europa: 90.4, Ganymede: -136.3, Callisto: 384.8 }, 2460002.5: { Io: 47.5, Europa: -130.3, Ganymede: 238.4, Callisto: 120 } };
    for (const [jd, moons] of Object.entries(seen)) for (const m of jovianMoons(Number(jd) - 2451545)) expect(Math.abs(m.west - moons[m.name]), `${m.name} at ${jd}`).toBeLessThan(5);
  });
});
