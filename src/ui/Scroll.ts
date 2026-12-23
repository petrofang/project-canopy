/** The parts of a WheelEvent that matter here. */
export interface ScrollTick {
  deltaY: number;
  deltaMode?: number;
  /** Only browsers built on Chromium or WebKit say this. A wheel's click is always a whole 120. */
  wheelDeltaY?: number;
  timeStamp: number;
}

/** Quiet (ms) that ends one swipe of the fingers. */
const LULL = 130;
/** Pixels of swipe before it counts as meant. */
const MEANT = 14;
/** Pixels of swipe that turn a dial as far as one click of a wheel. */
const PER_CLICK = 45;

/**
 * Makes sense of scrolling. A mouse wheel sends one event a click, but a trackpad sends dozens for a single
 * swipe and goes on sending them after the fingers have lifted. Counting events makes a trackpad unusable.
 */
export class Scroll {
  private last = -Infinity;
  private dir = 0;
  private size = 0;
  private peak = 0;
  private dying = false;
  private run = 0;
  private spent = false;
  private fingers = false;
  private carry = 0;

  /** For choosing from a list: -1, 0 or 1. One click of a wheel is one step, and so is one swipe, however long. */
  pick(e: ScrollTick): number {
    this.read(e);
    if (!this.fingers) return Math.sign(e.deltaY);
    if (this.spent || Math.abs(this.run) < MEANT) return 0;
    this.spent = true;
    return this.dir;
  }

  /** For turning something round: whole clicks, in proportion to how far the fingers went. */
  dial(e: ScrollTick): number {
    this.read(e);
    if (!this.fingers) return Math.sign(e.deltaY);
    this.carry += e.deltaY / PER_CLICK;
    const clicks = Math.trunc(this.carry);
    this.carry -= clicks;
    return clicks;
  }

  private read(e: ScrollTick): void {
    const dir = Math.sign(e.deltaY);
    const size = Math.abs(e.deltaY);
    const going = e.timeStamp - this.last < LULL;
    this.last = e.timeStamp;
    if (!going) this.fingers = !isClick(e);
    // A swipe only ever dies away, so a sudden surge is a second one begun before the first ran out.
    const fresh = !going || (dir !== 0 && dir !== this.dir) || (this.dying && size > 12 && size > this.size * 2);
    if (fresh) {
      this.run = this.carry = 0;
      this.spent = false;
      this.size = this.peak = size;
      this.dying = false;
    }
    if (dir) this.dir = dir;
    this.run += e.deltaY;
    this.size = this.size * 0.6 + size * 0.4;
    this.peak = Math.max(this.peak, size);
    if (this.size < this.peak * 0.6) this.dying = true;
  }
}

function isClick(e: ScrollTick): boolean {
  if (e.deltaMode) return true;
  if (e.wheelDeltaY !== undefined) return e.wheelDeltaY !== 0 && e.wheelDeltaY % 120 === 0;
  return Math.abs(e.deltaY) >= 50;
}

/** How much to magnify for one event of scrolling: the same for a click of a wheel as for a swipe of that length. */
export function zoomFactor(e: { deltaY: number; deltaMode?: number; ctrlKey?: boolean }): number {
  const px = e.deltaMode ? Math.sign(e.deltaY) * 100 : e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 6 : 1);
  return Math.exp((-Math.max(-100, Math.min(100, px)) / 100) * 0.16);
}