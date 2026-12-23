import { describe, expect, it } from 'vitest';
import { bearingOfYaw, bearingTo, magneticToTrue, trueToMagnetic, turn } from '../src/nature/Bearing';

describe('bearings', () => {
  it('match the world axes and the way the player faces', () => {
    expect(bearingTo(0, 0, 0, -10)).toBeCloseTo(0);
    expect(bearingTo(0, 0, 10, 0)).toBeCloseTo(90);
    expect(bearingTo(0, 0, -10, 10)).toBeCloseTo(225);
    // The player looks along (−sin yaw, −cos yaw).
    for (const yaw of [0, 0.7, 2, -1.2, 5]) expect(turn(bearingOfYaw(yaw), bearingTo(0, 0, -Math.sin(yaw), -Math.cos(yaw)))).toBeCloseTo(0);
  });

  it('correct for a needle that points west of true north', () => {
    // Facing true north, the needle swings left and the dial reads about 14 degrees.
    expect(trueToMagnetic(0)).toBeCloseTo(14);
    expect(magneticToTrue(trueToMagnetic(200))).toBeCloseTo(200);
  });
});
