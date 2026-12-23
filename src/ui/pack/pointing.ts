/** Pointing at things laid out on canvas, by hand or by arrow key, and telling a tap from a hold. Pure logic. */
export interface Spot {
  id: string;
  /** Centre, in pixels. */
  x: number;
  y: number;
}

/** What the pointer means: the nearest thing, so that no aim is ever too poor. */
export function nearest(spots: readonly Spot[], x: number, y: number): Spot | null {
  let best: Spot | null = null;
  let least = Infinity;
  for (const s of spots) {
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d >= least) continue;
    least = d;
    best = s;
  }
  return best;
}

/** The next thing over in the direction of an arrow key, or the same one at the edge. */
export function neighbour(spots: readonly Spot[], from: string | null, dx: number, dy: number): Spot | null {
  const at = spots.find((s) => s.id === from);
  if (!at) return spots[0] ?? null;
  let best: Spot = at;
  let least = Infinity;
  for (const s of spots) {
    const ahead = (s.x - at.x) * dx + (s.y - at.y) * dy;
    const aside = Math.abs((s.x - at.x) * dy) + Math.abs((s.y - at.y) * dx);
    // Along a row, stay in it; from row to row, land as nearly beneath as can be.
    if (ahead < 4 || (dx && aside > Math.max(4, ahead * 0.5))) continue;
    const cost = ahead + aside * (dy ? 0.35 : 3);
    if (cost >= least) continue;
    least = cost;
    best = s;
  }
  return best;
}

/** The next thing in reading order, round and round. */
export function following(spots: readonly Spot[], from: string | null, by: number): Spot | null {
  if (!spots.length) return null;
  const i = spots.findIndex((s) => s.id === from);
  return i < 0 ? spots[0] : spots[(i + by + spots.length) % spots.length];
}

/** Held longer than this (ms), letting go of the key means something. */
const HOLD = 280;
/** Held this long without pointing at anything, the player was only having a look. */
const LOOKED = 900;

/** The key that opened the pack: tapped, it stays open; held while pointing, letting go takes what was pointed at. */
export class HoldToPick {
  private since = NaN;
  private pointed = false;

  down(at: number): void {
    this.since = at;
    this.pointed = false;
  }

  point(): void {
    this.pointed = true;
  }

  up(at: number): 'stay' | 'take' | 'close' {
    const held = at - this.since;
    this.since = NaN;
    if (!(held > HOLD)) return 'stay';
    if (this.pointed) return 'take';
    return held > LOOKED ? 'close' : 'stay';
  }
}
