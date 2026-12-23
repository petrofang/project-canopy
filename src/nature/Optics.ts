/**
 * What a pair of 8x42 field glasses does for the eye: how steady hands hold them, where they are in focus,
 * how much light they gather, and how small a thing can be made out at a distance, with and without.
 * Pure logic; the world draws what this works out.
 */
import { clamp01, lerp, smoothstep } from './noise';

export const MAGNIFICATION = 8;
/** Width of country seen through them, degrees. */
export const TRUE_FIELD = 7.5;
export const OBJECTIVE_MM = 42;
/** Nearest distance (m) an old pair will focus to. */
export const CLOSEST_FOCUS = 4;

/* ---------------------------------------------------------------- resolving */

/**
 * Finest detail a good eye separates is about 1 arcminute. Markings in the field have softer contrast than an
 * eye chart, so a wing bar or an eye ring has to span about 2.
 */
const MARK_ANGLE = ((2 / 60) * Math.PI) / 180;
/** Naming a whole animal takes some 25 to 30 such steps along its body. */
const BODY_ANGLE = 0.016;
/** Haze, heat shimmer and coarse knowledge set a limit whatever the size. */
const NAKED_LIMIT = 110;
const GLASS_LIMIT = 420;
/** Unsteadiness (degrees of true field) at which half the power is lost. */
const SHAKE = 0.33;

/** How a thing is being looked at. Without one, by eye. */
export interface Seeing {
  /** Times nearer it looks for the purpose of telling detail; 1 for the naked eye. */
  power: number;
}
export const NAKED: Seeing = { power: 1 };

/**
 * What 8x is really worth in the hand. Rested on a trunk nearly all of it; standing, about six times; walking,
 * hardly better than looking. In poor light the eye runs short before the glass does.
 * @param sway how far the view is wandering, degrees (see {@link Hands})
 * @param light 0 (moonless night) – 1 (day)
 */
export function usefulPower(sway: number, light = 1): number {
  const held = 1 / (1 + sway / SHAKE);
  return Math.max(1, MAGNIFICATION * held * (0.3 + 0.7 * smoothstep(0, 0.6, light)));
}

/** Greatest distance (m) at which something of this radius can be told for what it is. */
export function namingRange(radius: number, { power }: Seeing = NAKED): number {
  return Math.min(power > 1 ? GLASS_LIMIT : NAKED_LIMIT, Math.max(2.4, ((radius * 2) / BODY_ANGLE) * power));
}

/** Smallest field mark (m) that shows at a distance: an eye ring, a tail spot, the fork in a tail. */
export const smallestMark = (distance: number, { power }: Seeing = NAKED): number => (distance * MARK_ANGLE) / power;

/** Greatest distance (m) at which a field mark of a given size (m) still shows. */
export const markRange = (size: number, { power }: Seeing = NAKED): number => (size * power) / MARK_ANGLE;

/**
 * How much brighter to draw the view than the bare eye finds it. No glass makes a meadow brighter than it is, but
 * by day the eye opens a little to a bright disc in the dark, and at dusk a wide exit pupil and a larger image make
 * plain what was lost in gloom.
 */
export const lightGain = (light: number): number => lerp(2.5, 1.3, smoothstep(0, 0.7, light));

/** Extra magnitudes of star: the area of a 42 mm glass against that of a dark-adapted eye, less losses in the glass. */
export const STAR_GAIN = 2.5 * Math.log10((OBJECTIVE_MM / 6.5) ** 2 * 0.8);

/* ---------------------------------------------------------------- hands */

export interface Holder {
  /** Walking speed, m/s. */
  speed: number;
  crouching: boolean;
  /** Shoulder or barrel against a trunk. */
  braced: boolean;
}

const TAU = Math.PI * 2;
const WALK = 3.2;
/** Slow wander, as [cycles per second, share, phase]. The periods share no factor, so it never seems to repeat. */
const WANDER_X = [[0.23, 0.55, 0], [0.61, 0.3, 1.7], [1.37, 0.15, 4.1]] as const;
const WANDER_Y = [[0.19, 0.5, 2.3], [0.53, 0.32, 0.4], [1.19, 0.18, 5.2]] as const;

/** Hands, lungs and feet: where the glasses point relative to where the player means them to, in degrees. */
export class Hands {
  x = 0;
  y = 0;
  /** 0 rested – 1 out of breath. */
  winded = 0;
  /** Seconds since last on the move. */
  still = 0;
  /** Size of the present wander, degrees. */
  sway = 0.2;
  private time = 0;
  private stride = 0;
  private walking = 0;

  /** Goes on all the time, so that a run is remembered when the glasses come up after it. */
  step(dt: number, h: Holder): void {
    this.time += dt;
    const running = h.speed > WALK * 1.25;
    this.winded = clamp01(this.winded + (running ? dt / 7 : -dt / (h.speed < 0.3 ? 9 : 16)));
    this.still = h.speed < 0.25 ? this.still + dt : 0;
    this.walking += (Math.min(2, h.speed / WALK) - this.walking) * (1 - Math.exp(-dt * 5));

    const settled = 1 - 0.45 * smoothstep(0.2, 3, this.still);
    const base = 0.17 * settled * (h.crouching ? 0.6 : 1) * (h.braced ? 0.4 : 1);
    const breath = 0.3 * this.winded * (h.braced ? 0.6 : 1);
    const gait = 0.75 * this.walking;
    const want = base + breath + gait;
    this.sway += (want - this.sway) * (1 - Math.exp(-dt * 4));

    const t = this.time;
    const drift = (waves: typeof WANDER_X | typeof WANDER_Y) => waves.reduce((s, [f, a, p]) => s + a * Math.sin(TAU * f * t + p), 0);
    const calm = Math.min(this.sway, base);
    // The fine shake of muscle, eight or nine times a second, is a hair's breadth next to the wander.
    const fine = 0.055 * calm * (1 + this.winded);
    this.stride += dt * (1.5 + 0.45 * this.walking) * TAU * (this.walking > 0.02 ? 1 : 0);
    // Breathing hard lifts and drops the view; a step jolts it and swings it from side to side.
    this.x = calm * drift(WANDER_X) + fine * Math.sin(TAU * 8.3 * t) + breath * 0.25 * Math.sin(TAU * 0.27 * t) + gait * 0.75 * Math.sin(this.stride / 2);
    this.y = calm * drift(WANDER_Y) + fine * Math.sin(TAU * 9.1 * t + 1) + breath * 0.8 * Math.sin(TAU * 0.52 * t) + gait * 0.6 * Math.sin(this.stride);
  }
}

/* ---------------------------------------------------------------- focus */

/** Dioptres of misfocus the eye takes up by itself without noticing. */
const EYE_TAKES_UP = 1;
/** One notch of the wheel, in dioptres as the eye meets them. */
const NOTCH = 0.55;
/** Degrees the aim must swing before the assist takes over from the player's own setting. */
const NEW_AIM = 2.5;
const SQUARED = MAGNIFICATION * MAGNIFICATION;

/** Misfocus the eye is left with (dioptres) for something at one distance with the glasses set to another (m). */
export const misfocus = (distance: number, focused: number): number => Math.max(0, SQUARED * Math.abs(1 / distance - 1 / focused) - EYE_TAKES_UP);

/** How sharp something looks, 1 (crisp) – 0 (a blur). */
export const sharpness = (distance: number, focused: number): number => 1 - smoothstep(0.2, 2.2, misfocus(distance, focused));

/** Turns the focus wheel: by itself, quickly, to whatever is ahead, unless the player has turned it. */
export class FocusWheel {
  /** Reciprocal of the distance focused on, which is what the wheel really moves. */
  private setting = 1 / 60;
  private wait = 0;
  private own: { swung: number } | null = null;

  /** Metres. */
  get distance(): number {
    return 1 / Math.max(this.setting, 1e-4);
  }

  /** Whether the player has taken over. */
  get manual(): boolean {
    return this.own !== null;
  }

  /** The hands start a little off, as they always do. */
  raise(subject: number): void {
    this.own = null;
    this.wait = 0;
    const true_ = 1 / Math.max(CLOSEST_FOCUS, subject);
    this.setting = Math.min(1 / CLOSEST_FOCUS, true_ + 3.2 / SQUARED);
  }

  /** Forgets the player's own setting. */
  release(): void {
    this.own = null;
  }

  /** Turns the wheel by hand: positive for farther off. */
  turn(notches: number): void {
    this.own = { swung: 0 };
    this.setting = Math.min(1 / CLOSEST_FOCUS, Math.max(1e-4, this.setting - (notches * NOTCH) / SQUARED));
  }

  /**
   * @param subject distance (m) of what the glasses point at
   * @param swing degrees the aim moved since last time
   * @returns whether the assist is turning the wheel perceptibly
   */
  step(dt: number, subject: number, swing: number): boolean {
    if (this.own) {
      this.own.swung = Math.max(0, this.own.swung + swing - dt * 0.4);
      if (this.own.swung < NEW_AIM) return false;
      this.own = null;
    }
    const want = 1 / Math.max(CLOSEST_FOCUS, subject);
    const off = SQUARED * Math.abs(want - this.setting);
    // Nothing is hunted for while the view is nearly right.
    if (off < 0.3) {
      this.wait = 0;
      this.setting += (want - this.setting) * (1 - Math.exp(-dt * 3));
      return false;
    }
    this.wait += dt;
    if (this.wait < 0.1) return false;
    this.setting += (want - this.setting) * (1 - Math.exp(-dt * 8));
    return off > 1;
  }
}
