/**
 * Directions on the land. In world space true north is −z and east is +x. Bearings are degrees clockwise.
 *
 * A compass needle points to magnetic north, which in the White Mountains lies well west of true north.
 * Maps are drawn to true north, so walking a map bearing by compass means correcting for the difference.
 */

/** Magnetic declination (degrees); negative is west of true north. */
export const DECLINATION = -14;

export const wrap360 = (degrees: number): number => ((degrees % 360) + 360) % 360;

/** Smallest signed turn (−180 – 180) from one bearing to another. */
export const turn = (from: number, to: number): number => wrap360(to - from + 180) - 180;

/** True bearing from one point to another. */
export const bearingTo = (x0: number, z0: number, x1: number, z1: number): number => wrap360((Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI);

/** True bearing of a view with the given yaw (radians), as used by Player. */
export const bearingOfYaw = (yaw: number): number => wrap360((-yaw * 180) / Math.PI);

/** What a compass reads for a true bearing, and back again. */
export const trueToMagnetic = (bearing: number): number => wrap360(bearing - DECLINATION);
export const magneticToTrue = (bearing: number): number => wrap360(bearing + DECLINATION);
