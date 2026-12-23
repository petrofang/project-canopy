/**
 * Seeing at night: the flashlight's modes and reach, and how the eye adapts to the dark. Pure logic.
 */
export type TorchMode = 'off' | 'white' | 'red';

const NEXT: Record<TorchMode, TorchMode> = { off: 'white', white: 'red', red: 'off' };

/** What the next press of the switch gives. */
export const nextMode = (mode: TorchMode): TorchMode => NEXT[mode];

/** Farthest (m) the beam shows anything. */
export const BEAM_REACH = 35;
/** Half-angle (radians) of the whole beam, spill included. */
export const BEAM_ANGLE = 0.66;

export interface Beam {
  x: number;
  y: number;
  z: number;
  /** Unit direction. */
  dx: number;
  dy: number;
  dz: number;
}

const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Brightness across the beam, 0 to 1: a hotspot, its corona, and a wide spill that thins toward the rim. */
export function beamProfile(angle: number): number {
  if (angle >= BEAM_ANGLE) return 0;
  const hotspot = Math.exp(-((angle / 0.125) ** 2));
  const corona = Math.exp(-((angle / 0.3) ** 2));
  const spill = (1 - angle / BEAM_ANGLE) ** 1.2;
  return (hotspot * 0.55 + corona * 0.25 + spill * 0.2) * (1 - ease(BEAM_ANGLE * 0.72, BEAM_ANGLE, angle));
}

/**
 * How well the beam shows a point, 0 to 1. Perceived rather than physical: 1 is plain to see, and
 * it fades to nothing at the end of the beam's reach. Ignores anything standing in the way.
 */
export function beamStrength(beam: Beam, x: number, y: number, z: number): number {
  const rx = x - beam.x;
  const ry = y - beam.y;
  const rz = z - beam.z;
  const distance = Math.hypot(rx, ry, rz);
  if (distance >= BEAM_REACH) return 0;
  if (distance < 0.01) return 1;
  const cos = (rx * beam.dx + ry * beam.dy + rz * beam.dz) / distance;
  const angle = Math.acos(Math.min(1, Math.max(-1, cos)));
  return Math.min(1, Math.sqrt(beamProfile(angle)) * 1.05) * (1 - (distance / BEAM_REACH) ** 2);
}

/** Seconds in the dark until the eye has opened up as far as it will. */
export const ADAPT_SECONDS = 40;
/** How much brighter the night looks to a fully adapted eye. */
const ADAPTED_GAIN = 0.6;

/** The eye's slow adaptation to the dark. White light undoes it at once; red light leaves it alone. */
export class NightVision {
  /** 0 (dazzled) to 1 (fully adapted). */
  level = 0;

  /** @param darkness 0 (daylight, or beside a fire) to 1 (night) */
  update(dt: number, darkness: number, mode: TorchMode): void {
    if (mode === 'white') this.level = 0;
    else if (darkness > this.level) this.level = Math.min(darkness, this.level + dt / ADAPT_SECONDS);
    else this.level = Math.max(darkness, this.level - dt / 2);
  }

  /** Multiplier for the scene's exposure. */
  get exposure(): number {
    return 1 + ADAPTED_GAIN * ease(0, 1, this.level);
  }
}

/** Where the lens is held, in metres to the right of the eye and ahead of it. */
export interface Hold {
  right: number;
  ahead: number;
}

/**
 * Moves the hand so that a trunk close by does not cut the beam. A light held out to the left throws the shadow of a trunk
 * on that side across what the eye can see past it: a dead straight edge with no cause in view. Holding the lens on the
 * line from the eye past the trunk's near side, as anyone would without thinking, puts the shadow behind the trunk itself.
 * Trunks are given relative to the eye; `out` holds the usual hold on entry.
 */
export function clearHold(trunks: ReadonlyArray<{ right: number; ahead: number; radius: number }>, out: Hold): Hold {
  const usual = out.right;
  for (const t of trunks) {
    if (t.ahead < -0.2 || t.ahead > 3) continue;
    const away = Math.hypot(t.right, t.ahead);
    if (away <= t.radius) continue;
    // The sight line that just grazes the near side of the trunk, where it passes the lens.
    const grazing = Math.atan2(t.right, t.ahead) + Math.asin(t.radius / away);
    const want = out.ahead * Math.tan(Math.min(1.4, grazing)) + 0.03;
    // Farther over than this and there is nothing to see past the trunk anyway.
    if (want > out.right && want < 0.3) out.right = want;
  }
  for (const t of trunks) {
    // Never inside the wood: with a trunk square ahead, the light is held back in front of it.
    const aside = Math.abs(t.right - out.right);
    if (aside < t.radius + 0.04 && t.ahead > 0) out.ahead = Math.min(out.ahead, Math.max(0.12, t.ahead - Math.sqrt(Math.max(0, (t.radius + 0.04) ** 2 - aside * aside)) - 0.06));
  }
  if (out.right < usual) out.right = usual;
  return out;
}
