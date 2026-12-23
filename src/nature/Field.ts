/**
 * Looking closely: which thing the player is aiming at, whether they can make it out from here, and what
 * would help if not. Size over distance decides, as it does for a real eye. Pure logic.
 */
import { NAKED, namingRange, type Seeing } from './Optics';
import type { Observable } from './types';

export type FieldTool = 'loupe' | 'binoculars' | 'ear' | 'borer' | 'camera';

export interface ToolInfo {
  id: FieldTool;
  name: string;
  gives: string;
}

export const FIELD_TOOLS: readonly ToolInfo[] = [
  { id: 'loupe', name: 'Hand lens', gives: 'Kneel and look: mosses, lichens and other small lives can now be told apart.' },
  { id: 'borer', name: 'Increment borer', gives: 'Stand by any good-sized tree and press B to draw out a core and count back through its years.' },
  { id: 'binoculars', name: 'Field glasses', gives: 'Press G to raise them. A bird across the pond comes as near as one across the path.' },
  { id: 'ear', name: 'Listening horn', gives: 'Name a singing bird or calling frog by ear, without seeing it.' },
  { id: 'camera', name: 'Trail camera', gives: 'Stand close to a trunk and press <kbd>H</kbd> to strap it there, looking back past you. Then go away, and let the shy ones come.' },
];

export interface Eye {
  x: number;
  y: number;
  z: number;
  /** Unit view direction. */
  dx: number;
  dy: number;
  dz: number;
}

/** Why a subject cannot be recorded yet; null means it can. */
export type Obstacle = 'too_far' | 'needs_loupe' | 'hidden' | 'too_dark' | 'wrong_side';

export interface FocusTarget {
  subject: Observable;
  distance: number;
  obstacle: Obstacle | null;
  /** Identified by its voice alone. */
  byEar: boolean;
}

/** Subjects this small (m) need the hand lens. */
const TINY = 0.035;
const EAR_RANGE = 70;
const EAR_CONE = 0.2;
/** An animal is noticed for one at this many times the distance at which it can be named. */
const NOTICED = 4.5;

/** Greatest distance (m) at which something of this radius can be identified, by eye or through raised glasses. */
export function identifyRange(radius: number, seeing: Seeing = NAKED): number {
  return namingRange(radius, seeing);
}

/** Greatest distance (m) at which anything can be made out in this much light, 0 (pitch dark) to 1. */
export function sightRange(light: number): number {
  return light >= 0.5 ? Infinity : 2.2 + 18 * light + 60 * light * light;
}

/**
 * Picks the subject nearest the centre of view.
 * @param tiny whether a subject is of a kind that only shows its marks under the lens
 * @param blocked line-of-sight test against the ground and trees
 * @param light how well lit a subject is, 0 (pitch dark) to 1
 * @param seeing what the glasses are worth while they are up; owning them is no help
 */
export function pickSubject(
  eye: Eye,
  subjects: Iterable<Observable>,
  tools: ReadonlySet<FieldTool>,
  tiny: (s: Observable) => boolean = (s) => s.radius < TINY,
  blocked: (s: Observable) => boolean = () => false,
  light: (s: Observable) => number = () => 1,
  seeing: Seeing = NAKED,
): FocusTarget | null {
  let best: FocusTarget | null = null;
  let bestScore = Infinity;
  // Through glasses everything is larger, so aiming can be as much finer.
  const glasses = seeing.power > 1;
  const fine = glasses ? 0.25 : 1;
  for (const s of subjects) {
    const x = s.x - eye.x;
    const y = s.y - eye.y;
    const z = s.z - eye.z;
    const distance = Math.hypot(x, y, z);
    if (distance < 0.05 || distance > (glasses ? 450 : 260)) continue;
    const cos = (x * eye.dx + y * eye.dy + z * eye.dz) / distance;
    if (cos <= 0.5) continue;
    const off = Math.acos(Math.min(1, cos));
    const body = Math.atan2(s.radius, distance);
    const singing = s.state === 'singing' || s.state === 'calling';
    const byEar = singing && tools.has('ear') && distance <= EAR_RANGE && off < EAR_CONE;
    // A little generosity around small or distant bodies, so the reticle need not be pixel-perfect.
    const aimed = off < Math.max(body * 1.15, 0.028 * fine, (0.055 * fine) / Math.max(1, distance));
    if (!aimed && !byEar) continue;
    const needsLens = tiny(s);
    const range = needsLens ? 1.9 : identifyRange(s.radius, seeing);
    // Well beyond where it could be named, an animal is a dot among dots, and nothing should point it out.
    if (s.kind === 'fauna' && !singing && distance > range * NOTICED) continue;
    let obstacle: Obstacle | null = null;
    if (!aimed || blocked(s)) obstacle = 'hidden';
    else if (needsLens && !tools.has('loupe')) obstacle = 'needs_loupe';
    else if (distance > range) obstacle = 'too_far';
    else if (distance > sightRange(light(s)) * seeing.power) obstacle = 'too_dark';
    // Marks on one side of a trunk, or lichen on a rock face, cannot be read from behind it.
    if (!obstacle && s.kind !== 'fauna' && s.facing && x * s.facing.x + z * s.facing.z > 0) obstacle = 'wrong_side';
    const heard = obstacle !== null && byEar;
    if (heard) obstacle = null;
    // Prefer what is centred and small in front of what is large and behind.
    // Glasses are raised to look at what is alive, not at the leaves round it.
    const score = off / Math.max(body, 0.02 * fine) - (glasses && s.kind === 'fauna' ? 3 : 0) + distance * 0.02 + (obstacle ? 2 : 0) + (heard ? 1.5 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { subject: s, distance, obstacle, byEar: heard };
    }
  }
  return best;
}

/** Seconds of steady looking needed: quick for old friends, longer for something new or distant. */
export function studySeconds(isNew: boolean, distance: number): number {
  return (isNew ? 1.1 : 0.55) + Math.min(0.6, distance * 0.01);
}

export const OBSTACLE_TEXT: Record<Obstacle, string> = {
  too_far: 'Too far off to be sure. Move closer, slowly.',
  needs_loupe: 'Too small to tell apart by eye. A hand lens would do it.',
  hidden: 'Something is in the way.',
  wrong_side: 'Whatever it is, it is on the other side. Walk round.',
  too_dark: 'Too dark to be sure. Try your flashlight.',
};
