/**
 * The arithmetic of finding yourself on a map: lines of bearing, where they cross, and how far to trust it.
 * Map positions are world metres with true north up (−z). Bearings are degrees clockwise.
 */
import { magneticToTrue, turn, wrap360 } from '../../nature/Bearing';
import type { Pt } from '../../nature/Topo';

export type North = 'magnetic' | 'true';

/** A pencilled line of bearing. */
export interface BearingLine {
  /** The point on the map it is laid from. */
  x: number;
  z: number;
  /** Degrees as read or typed, measured from the given north. */
  bearing: number;
  north: North;
  /** `sighting`: looked at from where the player stands, so the line runs back from it. `heading`: a way to walk from here. */
  use: 'sighting' | 'heading';
}

/** The bearing as the map, drawn to true north, needs it. */
export const trueOf = (l: Pick<BearingLine, 'bearing' | 'north'>): number => wrap360(l.north === 'magnetic' ? magneticToTrue(l.bearing) : l.bearing);

/** True bearing the pencil line runs from its point: a sighting is drawn backward, toward the eye that took it. */
export const drawnBearing = (l: Omit<BearingLine, 'x' | 'z'>): number => wrap360(trueOf(l) + (l.use === 'sighting' ? 180 : 0));

export const alongBearing = (p: Pt, bearing: number, metres: number): Pt => {
  const r = (bearing * Math.PI) / 180;
  return { x: p.x + Math.sin(r) * metres, z: p.z - Math.cos(r) * metres };
};

export interface Cut extends Pt {
  /** Angle (0 – 90°) at which the two lines meet. Near 90 is firm; near 0 slides about. */
  angle: number;
}

/** Below this angle (degrees) two lines are too nearly parallel to say anything. */
export const MIN_CUT = 4;

/** Where two lines of bearing cross, or null if they run apart or almost alongside each other. */
export function crossLines(a: BearingLine, b: BearingLine): Cut | null {
  const da = alongBearing({ x: 0, z: 0 }, drawnBearing(a), 1);
  const db = alongBearing({ x: 0, z: 0 }, drawnBearing(b), 1);
  const det = da.x * db.z - da.z * db.x;
  const between = Math.abs(turn(drawnBearing(a), drawnBearing(b)));
  const angle = Math.min(between, 180 - between);
  if (angle < MIN_CUT) return null;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const s = (dx * db.z - dz * db.x) / det;
  const t = (dx * da.z - dz * da.x) / det;
  // Both lines run one way from their landmarks; a crossing behind either is not where anyone stood.
  if (s < 0 || t < 0) return null;
  return { x: a.x + da.x * s, z: a.z + da.z * s, angle };
}

export interface Fix {
  /** Every crossing found, one for two lines and up to three for three. */
  cuts: Cut[];
  /** The point that lies least far from all the lines. */
  at: Pt;
  /** Longest side (m) of the triangle of error; null with fewer than three crossings. */
  error: number | null;
  /** Smallest angle among the crossings. */
  weakest: number;
}

/** Resection: sightings on known landmarks give the place they were taken from. Uses the last three. */
export function resect(lines: readonly BearingLine[]): Fix | null {
  const use = lines.filter((l) => l.use === 'sighting').slice(-3);
  const cuts: Cut[] = [];
  for (let i = 0; i < use.length; i++) {
    for (let j = i + 1; j < use.length; j++) {
      const c = crossLines(use[i], use[j]);
      if (c) cuts.push(c);
    }
  }
  if (!cuts.length) return null;
  // Least squares over the perpendicular distance to each line.
  let xx = 0;
  let xz = 0;
  let zz = 0;
  let bx = 0;
  let bz = 0;
  for (const l of use) {
    const d = alongBearing({ x: 0, z: 0 }, drawnBearing(l), 1);
    const n = { x: -d.z, z: d.x };
    const c = n.x * l.x + n.z * l.z;
    xx += n.x * n.x;
    xz += n.x * n.z;
    zz += n.z * n.z;
    bx += n.x * c;
    bz += n.z * c;
  }
  const det = xx * zz - xz * xz;
  const at = cuts.length === 1 || Math.abs(det) < 1e-9 ? { x: cuts[0].x, z: cuts[0].z } : { x: (bx * zz - bz * xz) / det, z: (bz * xx - bx * xz) / det };
  const error = cuts.length < 3 ? null : Math.max(...cuts.flatMap((a, i) => cuts.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
  return { cuts, at, error, weakest: Math.min(...cuts.map((c) => c.angle)) };
}

/** What the crossing is worth, said plainly. */
export function describeFix(fix: Fix | null, sightings: number): string {
  if (sightings === 0) return 'Sight something you can name on the ground and on the map, then lay its bearing here.';
  if (sightings === 1) return 'One line. You are somewhere along it. Now sight something well off to one side.';
  if (!fix) return 'These lines do not cross. One of them is on the wrong landmark, or was read from the wrong north.';
  const cut = Math.round(fix.weakest);
  if (fix.error === null) {
    if (sightings > 2) return 'Not all of these cross. Check the odd one out before you trust the rest.';
    return cut < 30 ? `They cross at only ${cut}°, a thin cut: one degree wrong moves it a long way. Try a third.` : `They cross at ${cut}°, a good firm cut. A third line would tell you how good.`;
  }
  const side = Math.round(fix.error);
  if (side >= 25 && cut < 25) return `A long, thin triangle, ${side} m from end to end, because two of your lines meet at only ${cut}°. Choose landmarks better spread around you.`;
  if (side < 25) return `A tight triangle, ${side} m on its longest side. You can trust that.`;
  if (side < 80) return `The triangle is ${side} m on its longest side. You are most likely in it, or just outside.`;
  return `The triangle is ${side} m on its longest side. That is too big to be bad luck. Check each landmark, and which north you read from.`;
}
