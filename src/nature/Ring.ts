/**
 * Turning the ring of the compass by hand, and knowing when what it says is worth writing down. Pure rules.
 *
 * The ring carries the dial, so turning it clockwise, as seen from above, brings lower bearings to the travel arrow.
 */
import { turn, wrap360 } from './Bearing';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Degrees moved by a tap, and how long (s) a press may last and still be one. */
export const TAP = 1;
const TAP_TIME = 0.16;
/** Degrees per second at the start and at full speed, and the seconds it takes to get from one to the other. */
const CREEP = TAP / TAP_TIME;
const FULL = 135;
const GATHER = 1.15;
/** Red coming home is felt as a slight drag: speed is held toward this over so many degrees before it and after. */
const DRAG = 36;
const BEFORE = 12;
const AFTER = 3;
/** Let go this near home (degrees) after a turn of some length, the ring settles into it. */
const SETTLE = 2;
const LONG_TURN = 5;

/** 1 is clockwise as seen from above, -1 anticlockwise. */
export type Way = 1 | -1;

/** The ring under the thumb while a key is held. */
export class RingTurn {
  way: Way | 0 = 0;
  /** Bearing at the travel arrow. */
  bezel = 0;
  /** Whether red came home during the last step, or on letting go. */
  cameHome = false;
  private from = 0;
  private turned = 0;
  private held = 0;

  start(way: Way, bezel: number): void {
    this.way = way;
    this.from = this.bezel = Math.round(bezel);
    this.turned = this.held = 0;
  }

  /** `home`: the bearing at which red would lie in the shed, or null while the needle swings. */
  advance(seconds: number, home: number | null): void {
    this.cameHome = false;
    if (!this.way) return;
    for (let left = seconds; left > 1e-9; ) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      this.held += h;
      let speed = CREEP + (FULL - CREEP) * smooth(clamp01((this.held - TAP_TIME) / GATHER));
      const ahead = this.ahead(home);
      if (speed > DRAG && ahead < BEFORE && ahead > -AFTER) speed = DRAG + (speed - DRAG) * smooth(ahead > 0 ? ahead / BEFORE : -ahead / AFTER);
      this.turned += speed * h;
      this.bezel = wrap360(this.from - this.way * this.turned);
      if (ahead > 0 && ahead < BEFORE && this.ahead(home) <= 0) this.cameHome = true;
    }
  }

  /** Lets go. The ring stops at the next whole degree, or in the shed if it is as good as there. */
  stop(home: number | null): number {
    const away = (at: number) => (home === null ? Infinity : Math.abs(turn(at, home)));
    const before = this.bezel;
    const whole = Math.max(TAP, Math.ceil(this.turned - 0.05));
    this.bezel = wrap360(this.from - this.way * whole);
    if (home !== null && whole >= LONG_TURN && away(this.bezel) <= SETTLE) this.bezel = wrap360(Math.round(home));
    this.cameHome = away(this.bezel) <= 0.5 && away(before) > 0.5;
    this.way = 0;
    return this.bezel;
  }

  /** Degrees still to go, the way it is turning, until red is home. */
  private ahead(home: number | null): number {
    return home === null ? Infinity : turn(home, this.bezel) * this.way;
  }
}

/** Degrees by which the needle may miss the outline and still be called home. */
export const LINED_UP = 4;
/** Seconds of standing steady that make a bearing. */
const STEADY = 1;
/** Slower than this (m/s) is standing still. */
const STILL = 0.3;
/** Degrees of drift allowed while holding steady. */
const WAVER = 1.5;
/** Turning the body this far (degrees), or walking this far (m), means it was not the ring that brought red home. */
const TURNED_AWAY = 6;
const WALKED_AWAY = 1.5;
/** Seconds of trying in vain before a word of help, and before the next. */
const VAIN = 6;
const PATIENCE = 40;
/** A touch of the ring this recent (s), with red this near home (degrees), is somebody trying. */
const RECENT = 3;
const NEAR = 30;

export interface Stance {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Degrees between red and the shed. */
  off: number;
  /** Whether the needle has stopped swinging. */
  steady: boolean;
}

/**
 * Tells a bearing being taken from one being followed. A bearing is taken when the player turns the ring, not
 * themselves, until red is home, and then holds steady. Each turn of the ring is good for one.
 */
export class SteadyHand {
  private touched: { x: number; z: number; heading: number } | null = null;
  private since = Infinity;
  private from = 0;
  private calm = 0;
  private vain = 0;

  /** Whether the ring has been turned here and not yet read. */
  get waiting(): boolean {
    return this.touched !== null;
  }

  /** The player turned the ring. */
  touch(x: number, z: number, heading: number): void {
    this.touched = { x, z, heading };
    this.since = this.calm = 0;
  }

  /** Drops whatever was begun, as when the compass goes back in the pocket. */
  forget(): void {
    this.touched = null;
    this.since = Infinity;
    this.calm = this.vain = 0;
  }

  /** Call every frame while nothing is turning. `note`: write the bearing down. `restless`: they could do with a word of help. */
  update(dt: number, s: Stance): 'note' | 'restless' | null {
    this.since += dt;
    const unsettled = !s.steady || s.speed >= STILL;
    if (unsettled && this.since < RECENT && Math.abs(s.off) < NEAR) {
      this.vain += dt;
      if (this.vain > VAIN) {
        this.vain = -PATIENCE;
        return 'restless';
      }
    }
    const t = this.touched;
    if (!t) return null;
    if (Math.hypot(s.x - t.x, s.z - t.z) > WALKED_AWAY || Math.abs(turn(t.heading, s.heading)) > TURNED_AWAY) {
      this.touched = null;
      return null;
    }
    if (unsettled || Math.abs(s.off) >= LINED_UP || Math.abs(turn(this.from, s.heading)) > WAVER) {
      this.calm = 0;
      this.from = s.heading;
      return null;
    }
    this.calm += dt;
    if (this.calm < STEADY) return null;
    this.touched = null;
    this.calm = this.vain = 0;
    return 'note';
  }
}
