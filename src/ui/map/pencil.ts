/** Draws the player's own pencil work. One hand for the paper map and for every copy of it in the books. */
import { wrap360 } from '../../nature/Bearing';
import { pathLength, type Pt } from '../../nature/Topo';
import { paces, type MapNotes, type PencilMark, type Pin } from './MapNotes';
import { alongBearing, drawnBearing, resect, type BearingLine } from './plotting';
import type { PencilColor, SheetArt } from './sheet';

export interface PencilOptions {
  /** Half-width of the mapped land (m); pencil work stops at its edge. */
  half: number;
  /** Pixels to a metre, so that nothing gets too fine to see. */
  scale: number;
  /** Smallest lettering, in pixels. 0 leaves the words out. */
  letter?: number;
  /** Leaves out the working figures on lines and bearings. */
  plain?: boolean;
  /** A line still being drawn. */
  drawing?: readonly Pt[];
  /** A bearing still being laid off. */
  pending?: BearingLine | null;
  /** A mark whose words are being written. */
  writing?: PencilMark | null;
}

export function ring(g: CanvasRenderingContext2D, art: SheetArt, p: Pt, r: number, lead: number, color: PencilColor, seed: number): void {
  const pts = Array.from({ length: 19 }, (_, i) => ({ x: p.x + Math.cos(i * 0.37) * r, z: p.z + Math.sin(i * 0.37) * r }));
  art.scrawl(g, pts, lead, seed, color, 0.35);
}

export function paintNotes(g: CanvasRenderingContext2D, art: SheetArt, notes: MapNotes, o: PencilOptions): void {
  const { half, scale, letter = 12.5 } = o;
  // Pencil is a real width on the paper, but never too fine to see.
  const lead = Math.max(1.5, 1.3 / scale);
  const text = letter && Math.max(14, letter / scale);
  g.save();
  g.beginPath();
  g.rect(-half, -half, half * 2, half * 2);
  g.clip();
  notes.lines.forEach((l, i) => {
    art.scrawl(g, l.points, lead * 1.15, i + 3, 'graphite', 0.4);
    if (!text || o.plain) return;
    const mid = l.points[Math.floor(l.points.length / 2)];
    const m = pathLength(l.points);
    art.write(g, `${Math.round(m)} m, ${paces(m)} p`, mid.x + text * 0.6, mid.z - text * 0.9, text * 0.95);
  });
  if (o.drawing && o.drawing.length > 1) art.scrawl(g, o.drawing, lead * 1.15, 1, 'graphite', 0.4);

  const fix = resect(notes.bearings);
  if (fix && fix.cuts.length === 3) {
    g.save();
    g.beginPath();
    fix.cuts.forEach((c) => g.lineTo(c.x, c.z));
    g.closePath();
    g.globalAlpha = 0.3;
    g.fillStyle = art.pencilStyle(g, 'red');
    g.fill();
    g.restore();
    art.scrawl(g, [...fix.cuts, fix.cuts[0]], lead, 71, 'red', 0.3);
  }
  notes.bearings.forEach((b, i) => paintBearing(g, art, b, half, scale, lead, o.plain ? 0 : text, i + 11));
  if (o.pending) paintBearing(g, art, o.pending, half, scale, lead, text, 99);
  if (fix) ring(g, art, fix.at, Math.max(7, 7 / scale), lead, 'red', 83);

  for (const [i, m] of notes.marks.entries()) {
    const r = Math.max(4.5, (text ? 5 : 3.5) / scale);
    art.scrawl(g, [{ x: m.x - r, z: m.z - r }, { x: m.x + r, z: m.z + r }], lead * 1.2, i, 'graphite', 0.4);
    art.scrawl(g, [{ x: m.x + r, z: m.z - r }, { x: m.x - r, z: m.z + r }], lead * 1.2, i + 50, 'graphite', 0.4);
    if (text && m.label && m !== o.writing) art.write(g, m.label, m.x + r * 1.9, m.z - r * 0.4, text * 1.15, -2);
  }
  if (notes.pin) paintPin(g, art, notes.pin, scale, lead, text);
  g.restore();
}

function paintBearing(g: CanvasRenderingContext2D, art: SheetArt, b: BearingLine, half: number, scale: number, lead: number, text: number, seed: number): void {
  const way = drawnBearing(b);
  // As far as the edge of the map.
  const d = alongBearing({ x: 0, z: 0 }, way, 1);
  const reach = Math.min(d.x ? ((d.x > 0 ? half : -half) - b.x) / d.x : Infinity, d.z ? ((d.z > 0 ? half : -half) - b.z) / d.z : Infinity);
  art.scrawl(g, [b, alongBearing(b, way, reach)], lead * 0.85, seed, 'graphite', 0.25);
  ring(g, art, b, Math.max(5, 5 / scale), lead, 'graphite', seed + 20);
  const out = Math.min(reach * 0.6, 120 / scale);
  if (b.use === 'heading') {
    const tip = alongBearing(b, way, out * 1.5);
    const barb = Math.max(9, 9 / scale);
    art.scrawl(g, [alongBearing(tip, way + 155, barb), tip, alongBearing(tip, way + 205, barb)], lead, seed + 5, 'graphite', 0.2);
  }
  if (!text) return;
  const at = alongBearing(b, way, out);
  // Written along the line, and never upside down on the sheet.
  const tilt = wrap360(way - 90 + 90) - 90;
  const flip = tilt > 90 ? 180 : 0;
  const lift = alongBearing(at, tilt + flip, text * 0.75);
  art.write(g, `${Math.round(b.bearing)}° ${b.north === 'magnetic' ? 'mag' : 'true'}`, lift.x, lift.z, text * 0.95, tilt + flip, 'center');
}

function paintPin(g: CanvasRenderingContext2D, art: SheetArt, pin: Pin, scale: number, lead: number, text: number): void {
  const r = Math.max(8, 9 / scale);
  ring(g, art, pin, r, lead * 1.3, 'graphite', 61);
  ring(g, art, pin, r * 0.22, lead * 1.5, 'graphite', 62);
  if (text) art.write(g, 'here?', pin.x + r * 1.5, pin.z - r * 0.7, text * 1.2, -3);
  if (!pin.settled) return;
  // The truth, in red, once it can no longer spoil anything.
  ring(g, art, pin.truth, r * 0.8, lead * 1.2, 'red', 63);
  const l = Math.hypot(pin.truth.x - pin.x, pin.truth.z - pin.z);
  if (l > r * 2.2) {
    const at = (k: number) => ({ x: pin.x + (pin.truth.x - pin.x) * k, z: pin.z + (pin.truth.z - pin.z) * k });
    art.scrawl(g, [at(r / l), at(1 - (r * 0.8) / l)], lead, 64, 'red', 0.4);
  }
  if (text) art.write(g, `was here, ${pin.settled.metres} m`, pin.truth.x + r * 1.3, pin.truth.z + r * 1.1, text, -2, 'left', 'red');
}

/** A tick where the player has been, and how many things they have recorded there. */
export function paintTicks(g: CanvasRenderingContext2D, art: SheetArt, ticks: ReadonlyArray<Pt & { n: number }>, scale: number, letter = 12.5): void {
  const r = Math.max(7, (letter * 0.42) / scale);
  const lead = Math.max(1.9, 1.7 / scale);
  ticks.forEach((t, i) => {
    art.scrawl(g, [{ x: t.x - r * 0.75, z: t.z }, { x: t.x - r * 0.2, z: t.z + r * 0.65 }, { x: t.x + r, z: t.z - r }], lead, i + 31, 'graphite', 0.2);
    if (t.n) art.write(g, String(t.n), t.x + r * 1.1, t.z + r * 0.35, Math.max(14, letter / scale), -2);
  });
}

/** What only guided wayfinding shows: the player, their tent, and exactly where records were made. */
export interface Exact {
  player: Pt & { bearing: number };
  tent: Pt | null;
  records?: readonly Pt[];
}

export function paintExact(g: CanvasRenderingContext2D, { player: p, tent, records }: Exact, scale: number): void {
  const blob = (points: readonly Pt[], alpha: number) => {
    g.beginPath();
    for (const q of points) g.lineTo(q.x, q.z);
    g.closePath();
    g.globalAlpha = alpha;
    g.fill();
  };
  g.save();
  g.fillStyle = '#a8331f';
  for (const s of records ?? []) {
    g.beginPath();
    g.arc(s.x, s.z, 2.6 / scale, 0, 7);
    g.globalAlpha = 0.75;
    g.fill();
  }
  const r = Math.min(13, 9 + scale * 4) / scale;
  if (tent) {
    g.fillStyle = '#7a4a24';
    blob([{ x: tent.x, z: tent.z - r * 0.8 }, { x: tent.x + r * 0.9, z: tent.z + r * 0.6 }, { x: tent.x - r * 0.9, z: tent.z + r * 0.6 }], 0.85);
  }
  g.fillStyle = '#a8331f';
  const tip = (turn: number, k: number) => alongBearing(p, p.bearing + turn, r * k);
  blob([tip(0, 1.3), tip(142, 1), tip(180, 0.4), tip(218, 1)], 0.85);
  g.restore();
}
