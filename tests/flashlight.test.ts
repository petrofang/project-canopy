import { describe, expect, it } from 'vitest';
import { pickSubject, sightRange, type Eye, type FieldTool } from '../src/nature/Field';
import { ADAPT_SECONDS, BEAM_ANGLE, BEAM_REACH, NightVision, beamStrength, clearHold, nextMode, type Beam } from '../src/nature/NightSight';
import type { Observable } from '../src/nature/types';

describe('the switch', () => {
  it('goes from off to white to red and off again', () => {
    expect(nextMode('off')).toBe('white');
    expect(nextMode('white')).toBe('red');
    expect(nextMode('red')).toBe('off');
  });
});

describe('the hand', () => {
  const held = () => ({ right: -0.27, ahead: 0.5 });
  /** Where the shadow of a trunk's near edge falls on the ground at some distance, and where the eye sees past it. */
  const gap = (t: { right: number; ahead: number; radius: number }, h: { right: number; ahead: number }, at: number) => {
    const edge = t.right + t.radius;
    return h.right + ((edge - h.right) * (at - h.ahead)) / (t.ahead - h.ahead) - (edge * at) / t.ahead;
  };

  it('moves so that no trunk throws its shadow over ground the eye can see', () => {
    const trunk = { right: -0.62, ahead: 1.2, radius: 0.08 };
    expect(gap(trunk, held(), 6)).toBeGreaterThan(0.3);
    expect(gap(trunk, clearHold([trunk], held()), 6)).toBeLessThan(0.01);
  });

  it('stays put in the open and for trunks on the other side, and never goes into the wood', () => {
    expect(clearHold([], held())).toEqual(held());
    expect(clearHold([{ right: 0.7, ahead: 1, radius: 0.2 }], held())).toEqual(held());
    const wide = clearHold([{ right: -0.2, ahead: 0.75, radius: 0.35 }], held());
    expect(Math.hypot(wide.right + 0.2, wide.ahead - 0.75)).toBeGreaterThan(0.35);
  });
});

describe('the beam', () => {
  const beam: Beam = { x: 0, y: 1.4, z: 0, dx: 0, dy: 0, dz: -1 };

  it('fades with distance and ends at its reach', () => {
    const [near, middle, far] = [3, 15, 30].map((d) => beamStrength(beam, 0, 1.4, -d));
    expect(near).toBeGreaterThan(0.95);
    expect(middle).toBeLessThan(near);
    expect(far).toBeLessThan(middle);
    expect(far).toBeGreaterThan(0);
    expect(beamStrength(beam, 0, 1.4, -BEAM_REACH)).toBe(0);
  });

  it('is brightest in the middle, spills to the sides and stops at the rim', () => {
    const aside = (angle: number) => beamStrength(beam, Math.sin(angle) * 5, 1.4, -Math.cos(angle) * 5);
    expect(aside(0)).toBeGreaterThan(aside(0.2));
    expect(aside(0.2)).toBeGreaterThan(aside(0.45));
    expect(aside(0.45)).toBeGreaterThan(0.1);
    expect(aside(BEAM_ANGLE + 0.01)).toBe(0);
    expect(beamStrength(beam, 0, 1.4, 5)).toBe(0);
  });
});

describe('night vision', () => {
  const wait = (v: NightVision, seconds: number, darkness: number, mode: 'off' | 'white' | 'red') => {
    for (let t = 0; t < seconds; t += 0.05) v.update(0.05, darkness, mode);
  };

  it('opens slowly in the dark, up to a modest limit', () => {
    const v = new NightVision();
    expect(v.exposure).toBe(1);
    wait(v, ADAPT_SECONDS / 2, 1, 'off');
    const half = v.exposure;
    expect(half).toBeGreaterThan(1.1);
    wait(v, ADAPT_SECONDS, 1, 'off');
    expect(v.level).toBe(1);
    expect(v.exposure).toBeGreaterThan(half);
    expect(v.exposure).toBeLessThan(2);
  });

  it('survives red light but not white', () => {
    const v = new NightVision();
    wait(v, ADAPT_SECONDS + 1, 1, 'red');
    expect(v.level).toBe(1);
    v.update(0.016, 1, 'white');
    expect(v.exposure).toBe(1);
  });

  it('fades in daylight and beside a fire', () => {
    const v = new NightVision();
    wait(v, ADAPT_SECONDS + 1, 1, 'off');
    wait(v, 3, 0, 'off');
    expect(v.level).toBe(0);
  });
});

describe('looking closely in the dark', () => {
  const eye: Eye = { x: 0, y: 1.65, z: 0, dx: 0, dy: 0, dz: -1 };
  const moose = (z: number): Observable => ({ kind: 'fauna', id: 'moose', x: 0, y: 1.65, z, radius: 1.3 });
  const none = new Set<FieldTool>();
  const obstacle = (subject: Observable, light?: number, tools = none) => pickSubject(eye, [subject], tools, undefined, undefined, light === undefined ? undefined : () => light)?.obstacle;

  it('is no different by day', () => {
    expect(obstacle(moose(-60))).toBeNull();
    expect(obstacle(moose(-60), 1)).toBeNull();
  });

  it('shows only what is within a couple of metres without light', () => {
    expect(obstacle(moose(-6), 0)).toBe('too_dark');
    expect(obstacle(moose(-2), 0)).toBeNull();
    // Field glasses gather no light of their own here.
    expect(obstacle(moose(-6), 0, new Set<FieldTool>(['binoculars']))).toBe('too_dark');
  });

  it('gains a little from the moon and much from the beam', () => {
    expect(sightRange(0.13)).toBeGreaterThan(sightRange(0) + 1);
    expect(sightRange(0.13)).toBeLessThan(8);
    const beam: Beam = { x: 0, y: 1.4, z: 0, dx: 0, dy: 0, dz: -1 };
    expect(obstacle(moose(-15), beamStrength(beam, 0, 1.65, -15))).toBeNull();
    expect(obstacle(moose(-34), beamStrength(beam, 0, 1.65, -34))).toBe('too_dark');
  });

  it('says the distance is the trouble when light would not help', () => {
    const bird: Observable = { kind: 'fauna', id: 'hermit_thrush', x: 0, y: 1.65, z: -30, radius: 0.09, state: 'singing' };
    expect(obstacle(bird, 0)).toBe('too_far');
    // A voice needs no light.
    expect(pickSubject(eye, [bird], new Set<FieldTool>(['ear']), undefined, undefined, () => 0)).toMatchObject({ obstacle: null, byEar: true });
    expect(pickSubject(eye, [{ ...moose(-10), state: 'calling' }], new Set<FieldTool>(['ear']), undefined, undefined, () => 0)).toMatchObject({ obstacle: null, byEar: true });
  });
});