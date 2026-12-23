/** Everything the player has pencilled on the map. Pure state, saved with the expedition. */
import { bearingTo, wrap360 } from '../../nature/Bearing';
import { WORLD_HALF } from '../../nature/Land';
import { pathLength, simplify, type Pt } from '../../nature/Topo';
import type { BearingLine } from './plotting';

/** Metres in one pace: two steps, counted each time the same foot lands. Matches the walking stride in world/Player. */
export const PACE_M = 1.25;
export const paces = (metres: number): number => Math.round(metres / PACE_M);

export interface PencilMark extends Pt {
  label: string;
}

export interface PencilLine {
  points: Pt[];
}

/** "I think I am here": the guess, and the truth it is quietly held against until the player finds out. */
export interface Pin extends Pt {
  truth: Pt;
  day: number;
  /** Set once a certain landmark has settled it. */
  settled: { metres: number; landmark: string } | null;
}

/** Somewhere that leaves no doubt where you are. */
export interface Landmark extends Pt {
  id: string;
  name: string;
}

const LIMIT = { marks: 80, lines: 40, points: 400, bearings: 12, label: 40 };
const VERSION = 1;

type Snapshot = { marks: PencilMark[]; lines: PencilLine[]; bearings: BearingLine[]; pin: Pin | null };

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const point = (v: unknown): Pt | null => {
  const r = record(v);
  if (!r || typeof r.x !== 'number' || typeof r.z !== 'number' || !Number.isFinite(r.x) || !Number.isFinite(r.z)) return null;
  const c = (n: number) => Math.max(-WORLD_HALF - 200, Math.min(WORLD_HALF + 200, Math.round(n * 10) / 10));
  return { x: c(r.x), z: c(r.z) };
};

export class MapNotes {
  marks: PencilMark[] = [];
  lines: PencilLine[] = [];
  bearings: BearingLine[] = [];
  pin: Pin | null = null;
  private readonly past: string[] = [];

  private remember(): void {
    this.past.push(this.serialize());
    if (this.past.length > 40) this.past.shift();
  }

  addMark(p: Pt, label = ''): PencilMark {
    this.remember();
    const mark = { x: p.x, z: p.z, label: label.slice(0, LIMIT.label) };
    this.marks = [...this.marks, mark].slice(-LIMIT.marks);
    return mark;
  }

  setLabel(mark: PencilMark, label: string): void {
    mark.label = label.replace(/\s+/g, ' ').trim().slice(0, LIMIT.label);
  }

  addLine(points: readonly Pt[]): PencilLine | null {
    const tidy = simplify(points, 1).slice(0, LIMIT.points);
    if (tidy.length < 2 || pathLength(tidy) < 3) return null;
    this.remember();
    const line = { points: tidy };
    this.lines = [...this.lines, line].slice(-LIMIT.lines);
    return line;
  }

  addBearing(l: BearingLine): void {
    this.remember();
    this.bearings = [...this.bearings, { ...l, bearing: wrap360(l.bearing) }].slice(-LIMIT.bearings);
  }

  setPin(guess: Pt, truth: Pt, day: number): void {
    this.remember();
    this.pin = { x: guess.x, z: guess.z, truth: { x: truth.x, z: truth.z }, day, settled: null };
  }

  /** Rubs out whatever lies nearest within `reach` (m). Returns what it was. */
  erase(p: Pt, reach: number): 'mark' | 'line' | 'bearing' | 'pin' | null {
    let best: { d: number; kind: 'mark' | 'line' | 'bearing' | 'pin'; drop: () => void } | null = null;
    const offer = (d: number, kind: 'mark' | 'line' | 'bearing' | 'pin', drop: () => void) => {
      if (d < reach && (!best || d < best.d)) best = { d, kind, drop };
    };
    for (const m of this.marks) offer(Math.hypot(m.x - p.x, m.z - p.z), 'mark', () => (this.marks = this.marks.filter((o) => o !== m)));
    for (const l of this.lines) offer(distanceToPath(p, l.points), 'line', () => (this.lines = this.lines.filter((o) => o !== l)));
    for (const b of this.bearings) offer(Math.hypot(b.x - p.x, b.z - p.z), 'bearing', () => (this.bearings = this.bearings.filter((o) => o !== b)));
    const pin = this.pin;
    if (pin) offer(Math.hypot(pin.x - p.x, pin.z - p.z), 'pin', () => (this.pin = null));
    // Assigned inside a callback, which control flow analysis cannot see.
    const found = best as { kind: 'mark' | 'line' | 'bearing' | 'pin'; drop: () => void } | null;
    if (!found) return null;
    this.remember();
    found.drop();
    return found.kind;
  }

  undo(): boolean {
    const last = this.past.pop();
    if (!last) return false;
    this.restore(last);
    return true;
  }

  clear(): void {
    this.remember();
    this.marks = [];
    this.lines = [];
    this.bearings = [];
    this.pin = null;
  }

  /** Called when the player reaches somewhere certain. Settles an open pin, and says how it went. */
  settle(landmark: Landmark): string | null {
    const pin = this.pin;
    if (!pin || pin.settled) return null;
    const metres = Math.round(Math.hypot(pin.x - pin.truth.x, pin.z - pin.truth.z));
    pin.settled = { metres, landmark: landmark.name };
    const way = COMPASS[Math.round(bearingTo(pin.truth.x, pin.truth.z, pin.x, pin.z) / 45) % 8];
    if (metres <= 20) return `Now you can be sure: when you pinned the map you were right, to within ${Math.max(5, metres)} m.`;
    if (metres <= 60) return `Your pin was ${metres} m too far ${way}. Close enough to walk by.`;
    if (metres <= 150) return `Your pin was ${metres} m too far ${way}. The right hillside, if not the right tree.`;
    return `Your pin was ${metres} m too far ${way}. Look at the map again and see what misled you.`;
  }

  serialize(): string {
    const { marks, lines, bearings, pin } = this;
    return JSON.stringify({ version: VERSION, marks, lines, bearings, pin });
  }

  load(saved: string | null | undefined): void {
    this.past.length = 0;
    this.restore(saved);
  }

  /** Takes what it can read and drops the rest. */
  private restore(saved: string | null | undefined): void {
    let raw: Record<string, unknown> = {};
    try {
      raw = record(JSON.parse(saved ?? '{}')) ?? {};
    } catch {
      // Unreadable: a clean sheet.
    }
    const next: Snapshot = { marks: [], lines: [], bearings: [], pin: null };
    for (const v of list(raw.marks).slice(-LIMIT.marks)) {
      const p = point(v);
      const label = record(v)?.label;
      if (p) next.marks.push({ ...p, label: typeof label === 'string' ? label.slice(0, LIMIT.label) : '' });
    }
    for (const v of list(raw.lines).slice(-LIMIT.lines)) {
      const points = list(record(v)?.points).slice(0, LIMIT.points).flatMap((q) => point(q) ?? []);
      if (points.length > 1) next.lines.push({ points });
    }
    for (const v of list(raw.bearings).slice(-LIMIT.bearings)) {
      const p = point(v);
      const r = record(v)!;
      if (!p || typeof r.bearing !== 'number' || !Number.isFinite(r.bearing)) continue;
      next.bearings.push({ ...p, bearing: wrap360(r.bearing), north: r.north === 'true' ? 'true' : 'magnetic', use: r.use === 'heading' ? 'heading' : 'sighting' });
    }
    const pin = point(raw.pin);
    const r = record(raw.pin);
    const truth = point(r?.truth);
    if (pin && truth && r) {
      const s = record(r.settled);
      next.pin = {
        ...pin,
        truth,
        day: typeof r.day === 'number' ? r.day : 0,
        settled: s && typeof s.metres === 'number' && typeof s.landmark === 'string' ? { metres: s.metres, landmark: s.landmark.slice(0, 60) } : null,
      };
    }
    Object.assign(this, next);
  }
}

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

export function distanceToPath(p: Pt, pts: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const dx = pts[i].x - a.x;
    const dz = pts[i].z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t));
  }
  return best;
}
