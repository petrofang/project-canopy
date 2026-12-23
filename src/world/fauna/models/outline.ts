import type { Station } from './MeshKit';

/**
 * One ring of a body described by walking along its spine: distance from the previous ring, heading of the spine
 * (degrees above level), depth above and below it, and half width.
 */
export type Step = readonly [along: number, heading: number, above: number, below: number, half: number];

const RAD = Math.PI / 180;

/**
 * Turns a walk along the spine into loft stations. Posture then lives in the headings and build in the depths, so
 * a measured profile can be stood up, crouched or hung head down without redrawing it.
 */
export function walk(start: readonly [z: number, y: number], steps: readonly Step[]): Station[] {
  let [z, y] = start;
  return steps.map(([along, heading, above, below, half], i) => {
    if (i) {
      const mean = ((heading + steps[i - 1][1]) / 2) * RAD;
      z += Math.cos(mean) * along;
      y += Math.sin(mean) * along;
    }
    const s = Math.sin(heading * RAD);
    const c = Math.cos(heading * RAD);
    return [z - s * above, y + c * above, z + s * below, y - c * below, half];
  });
}

/** Middle of a ring in side view (z, y). */
export const middle = (s: Station): [number, number] => [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2];
