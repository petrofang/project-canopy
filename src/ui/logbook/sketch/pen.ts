/**
 * Pencil-and-wash drawing kit for the field sketches: an ink line that swells and tapers, watercolour that pools at
 * its edges, and shading that follows a form. Drawing happens in a nominal 400 × 300 sheet.
 */
import { Rng } from '../../../sim/Rng';

export type Pt = [number, number];
/** A curve point; a third value of 1 makes it a sharp corner. */
export type P = [number, number] | [number, number, number];

export const SHEET_W = 400;
export const SHEET_H = 300;
export const INK = '#33291d';

export type Rgb = [number, number, number];

export function rgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  return Number.isNaN(n) ? [120, 110, 90] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const hex = (c: Rgb): string => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

export const dark = (c: string, t = 0.3): string => mix(c, '#231c18', t);
export const light = (c: string, t = 0.3): string => mix(c, '#fbf6e8', t);
export const luma = (c: string): number => {
  const [r, g, b] = rgb(c);
  return (0.3 * r + 0.59 * g + 0.11 * b) / 255;
};

const rgba = (c: string, a: number): string => {
  const [r, g, b] = rgb(c);
  return `rgba(${r},${g},${b},${a})`;
};

export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** [left, top, right, bottom] */
export function bounds(poly: readonly Pt[]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

export interface WashOptions {
  /** Opacity of the paint, 0 – 1. */
  alpha?: number;
  /** Strength of the shadow along the lower right. */
  shade?: number;
  /** Strength of the light along the upper left. */
  glow?: number;
  /** Strength of the darker rim where the paint pools. */
  edge?: number;
  /** Outline width; 0 for none. */
  line?: number;
  lineColor?: string;
}

/** A joint of a limb: centre and half width. */
export type Joint = [number, number, number];

export class Pen {
  readonly g: CanvasRenderingContext2D;
  /** Device pixels per sheet unit. */
  readonly px: number;
  /** Solid mask instead of paint and detail. */
  readonly flat: boolean;
  private readonly rng: Rng;

  constructor(g: CanvasRenderingContext2D, seed: number, px: number, flat = false) {
    this.g = g;
    this.px = px;
    this.flat = flat;
    this.rng = new Rng(seed);
  }

  rand = (): number => this.rng.next();

  /** Uniform in [a, b). */
  range(a: number, b: number): number {
    return a + (b - a) * this.rng.next();
  }

  /** Random offset within ±v. */
  jit(v: number): number {
    return (this.rng.next() - 0.5) * 2 * v;
  }

  /** Smooth curve through points (Catmull–Rom), breaking at corners. */
  curve(pts: readonly P[], closed = false): Pt[] {
    const n = pts.length;
    if (n < 3) return pts.map((p) => [p[0], p[1]]);
    const out: Pt[] = [];
    const segments = closed ? n : n - 1;
    const at = (i: number): P => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < segments; i++) {
      const p1 = at(i);
      const p2 = at(i + 1);
      // A corner has no tangent of its own: the curve on each side starts from the corner itself.
      const p0 = p1[2] ? p1 : at(i - 1);
      const p3 = p2[2] ? p2 : at(i + 2);
      const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const steps = Math.max(2, Math.min(18, Math.ceil(d / 4)));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        const f = (k: 0 | 1) =>
          0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
        out.push([f(0), f(1)]);
      }
    }
    if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]]);
    return out;
  }

  private trace(poly: readonly Pt[], dx = 0, dy = 0): void {
    poly.forEach(([x, y], i) => (i ? this.g.lineTo(x + dx, y + dy) : this.g.moveTo(x + dx, y + dy)));
    this.g.closePath();
  }

  fill(poly: readonly Pt[], color: string, alpha = 1): void {
    if (!poly.length) return;
    this.g.fillStyle = this.flat ? '#000' : rgba(color, alpha);
    this.g.beginPath();
    this.trace(poly);
    this.g.fill();
  }

  clip(poly: readonly Pt[], draw: () => void): void {
    this.g.save();
    this.g.beginPath();
    this.trace(poly);
    this.g.clip();
    draw();
    this.g.restore();
  }

  /** Detail that only makes sense in full colour: skipped in silhouettes. */
  detail(draw: () => void): void {
    if (!this.flat) draw();
  }

  /** Watercolour over a closed outline. */
  wash(poly: readonly Pt[], color: string, o: WashOptions = {}): void {
    const { alpha = 0.92, shade = 0.3, glow = 0.35, edge = 0.28 } = o;
    this.fill(poly, color, alpha);
    if (this.flat || !poly.length) return;
    const g = this.g;
    const [x0, y0, x1, y1] = bounds(poly);
    const w = x1 - x0;
    const h = y1 - y0;
    const size = Math.min(w, h);
    this.clip(poly, () => {
      // Light and shadow: crescents left where the outline is slid off itself.
      const crescent = (dx: number, dy: number, style: string) => {
        g.fillStyle = style;
        g.beginPath();
        g.rect(x0 - 40, y0 - 40, w + 80, h + 80);
        this.trace(poly, dx, dy);
        g.fill('evenodd');
      };
      if (shade > 0) for (const k of [0.07, 0.15, 0.26]) crescent(-size * k * 0.6, -size * k, rgba(dark(color, 0.75), shade * 0.4));
      if (glow > 0) for (const k of [0.06, 0.14]) crescent(size * k * 0.6, size * k, rgba(light(color, 0.75), glow * 0.45));
      // Granulation: paint drying unevenly.
      const blots = Math.min(7, 2 + Math.round((w * h) / 2500));
      for (let i = 0; i < blots; i++) {
        const r = size * this.range(0.15, 0.4) + 2;
        const x = this.range(x0, x1);
        const y = this.range(y0, y1);
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        const c = i % 2 ? dark(color, 0.35) : light(color, 0.5);
        grad.addColorStop(0, rgba(c, 0.16));
        grad.addColorStop(0.8, rgba(c, 0.1));
        grad.addColorStop(1, rgba(c, 0));
        g.fillStyle = grad;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      if (edge > 0) {
        g.strokeStyle = rgba(dark(color, 0.5), edge);
        g.lineWidth = Math.max(1.2, Math.min(5, size * 0.09));
        g.beginPath();
        this.trace(poly);
        g.stroke();
      }
    });
  }

  /** Pen line that swells in the middle and thins to its ends. */
  ink(line: readonly Pt[], width = 1.2, color = INK, alpha = 0.85, taper = true): void {
    const n = line.length;
    if (n < 2) return;
    const g = this.g;
    // Never thinner than a fine nib, however small the sketch is reproduced.
    const w = Math.max(width, 0.55 / this.px);
    g.fillStyle = this.flat ? '#000' : rgba(color, alpha);
    const left: Pt[] = [];
    const right: Pt[] = [];
    const phase = this.rand() * 6;
    for (let i = 0; i < n; i++) {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(n - 1, i + 1)];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const t = i / (n - 1);
      const swell = (taper ? 0.3 + 0.7 * Math.sqrt(Math.sin(Math.PI * t)) : 1) * (0.86 + 0.24 * Math.sin(t * 9 + phase));
      const hw = (w * swell) / 2;
      const nx = (-(b[1] - a[1]) / d) * hw;
      const ny = ((b[0] - a[0]) / d) * hw;
      left.push([line[i][0] + nx, line[i][1] + ny]);
      right.push([line[i][0] - nx, line[i][1] - ny]);
    }
    g.beginPath();
    this.trace([...left, ...right.reverse()]);
    g.fill();
  }

  /** Inked closed outline. */
  outline(poly: readonly Pt[], width = 1.3, color = INK, alpha = 0.85): void {
    if (poly.length) this.ink([...poly, poly[0]], width, color, alpha, false);
  }

  line(x0: number, y0: number, x1: number, y1: number, width = 1, color = INK, alpha = 0.8): void {
    this.ink([[x0, y0], [(x0 + x1) / 2, (y0 + y1) / 2], [x1, y1]], width, color, alpha);
  }

  /** Curve, wash and outline in one go. Returns the outline for further detail. */
  shape(pts: readonly P[], color: string, o: WashOptions = {}): Pt[] {
    const poly = this.curve(pts, true);
    this.wash(poly, color, o);
    if (o.line !== 0) this.outline(poly, o.line ?? 1.3, o.lineColor);
    return poly;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0, steps = 28): Pt[] {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return Array.from({ length: steps }, (_, i) => {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      return [cx + x * c - y * s, cy + x * s + y * c] as Pt;
    });
  }

  /** Paint that dissolves toward a limb's root, so the limb shares the body's own surface there. */
  private fade(poly: readonly Pt[], joints: readonly Joint[], from: string, color: string): void {
    const g = this.g;
    const [ax, ay] = joints[0];
    const [bx, by, bw] = joints[joints.length - 1];
    const ramp = (stops: Array<[number, string, number]>) => {
      const grad = g.createLinearGradient(ax, ay, bx, by);
      for (const [t, c, a] of stops) grad.addColorStop(t, rgba(c, a));
      return grad;
    };
    g.fillStyle = ramp([[0, from, 0], [0.1, from, 0.3], [0.24, from, 1], [0.6, color, 1], [1, color, 1]]);
    g.beginPath();
    this.trace(poly);
    g.fill();
    this.clip(poly, () => {
      const [x0, y0, x1, y1] = bounds(poly);
      const w = Math.max(3, Math.min(x1 - x0, bw * 5));
      const shadow = dark(color, 0.75);
      for (const [k, a] of [[0.12, 0.13], [0.26, 0.12], [0.42, 0.1]]) {
        g.fillStyle = ramp([[0, shadow, 0], [0.3, shadow, 0], [0.55, shadow, a], [1, shadow, a]]);
        g.beginPath();
        g.rect(x0 - 60, y0 - 40, x1 - x0 + 120, y1 - y0 + 80);
        this.trace(poly, -w * k, -1);
        g.fill('evenodd');
      }
    });
  }

  /** Outline of a tapering limb through its joints, open at the top so it grows out of the body. */
  limb(joints: readonly Joint[], color: string, o: WashOptions & { openTop?: boolean; from?: string } = {}): Pt[] {
    const n = joints.length;
    const left: P[] = [];
    const right: P[] = [];
    joints.forEach(([x, y, w], i) => {
      const a = joints[Math.max(0, i - 1)];
      const b = joints[Math.min(n - 1, i + 1)];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (-(b[1] - a[1]) / d) * w;
      const ny = ((b[0] - a[0]) / d) * w;
      left.push([x + nx, y + ny]);
      right.push([x - nx, y - ny]);
    });
    const l = this.curve(left);
    const r = this.curve(right);
    const poly = [...l, ...[...r].reverse()];
    if (o.openTop === false || this.flat) this.wash(poly, color, { edge: 0.12, glow: 0.2, shade: 0.22, ...o });
    else this.fade(poly, joints, o.from ?? color, color);
    if (o.line !== 0) {
      const skip = o.openTop === false ? 0 : 0.22;
      this.ink(l.slice(Math.floor(l.length * skip)), o.line ?? 1.2, o.lineColor);
      this.ink(r.slice(Math.floor(r.length * skip)), o.line ?? 1.2, o.lineColor);
    }
    return poly;
  }

  /** Parallel pencil strokes inside an outline. */
  hatch(poly: readonly Pt[], angle: number, gap: number, alpha = 0.25, color = INK, width = 0.7): void {
    if (this.flat || !poly.length) return;
    const [x0, y0, x1, y1] = bounds(poly);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const R = Math.hypot(x1 - x0, y1 - y0) / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const g = this.g;
    this.clip(poly, () => {
      g.strokeStyle = rgba(color, alpha);
      g.lineWidth = Math.max(width, 0.4 / this.px);
      g.beginPath();
      for (let d = -R; d < R; d += gap) {
        const j = this.jit(gap * 0.3);
        g.moveTo(cx + c * -R - s * (d + j), cy + s * -R + c * (d + j));
        g.lineTo(cx + c * R - s * (d - j), cy + s * R + c * (d - j));
      }
      g.stroke();
    });
  }

  /** Scattered dots inside an outline. */
  stipple(poly: readonly Pt[], n: number, color: string, r0: number, r1: number, alpha = 0.7): void {
    if (this.flat || !poly.length) return;
    const [x0, y0, x1, y1] = bounds(poly);
    this.clip(poly, () => {
      for (let i = 0; i < n; i++) this.dot(this.range(x0, x1), this.range(y0, y1), this.range(r0, r1), color, alpha);
    });
  }

  dot(x: number, y: number, r: number, color = INK, alpha = 0.9): void {
    this.g.fillStyle = this.flat ? '#000' : rgba(color, alpha);
    this.g.beginPath();
    this.g.arc(x, y, Math.max(r, 0.4 / this.px), 0, Math.PI * 2);
    this.g.fill();
  }

  /** Short hairs along a line, leaning by `lean` radians from its direction. */
  fur(line: readonly Pt[], length: number, gap: number, lean: number, color = INK, width = 0.8, alpha = 0.6): void {
    let carry = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      carry += Math.hypot(bx - ax, by - ay);
      if (carry < gap) continue;
      carry = 0;
      const a = Math.atan2(by - ay, bx - ax) + lean + this.jit(0.25);
      const l = length * this.range(0.6, 1.2);
      this.ink([[bx, by], [bx + Math.cos(a) * l * 0.55, by + Math.sin(a) * l * 0.55], [bx + Math.cos(a) * l, by + Math.sin(a) * l]], width, color, alpha);
    }
  }

  /** Coat texture: short strokes all over a form, all lying the same way. */
  coat(poly: readonly Pt[], n: number, angle: number, length: number, color: string, alpha = 0.3, width = 0.8): void {
    if (this.flat || !poly.length) return;
    const [x0, y0, x1, y1] = bounds(poly);
    const g = this.g;
    this.clip(poly, () => {
      g.strokeStyle = rgba(color, alpha);
      g.lineWidth = Math.max(width, 0.4 / this.px);
      g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const x = this.range(x0, x1);
        const y = this.range(y0, y1);
        const a = angle + this.jit(0.3);
        const l = length * this.range(0.6, 1.3);
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
      }
      g.stroke();
    });
  }

  /** Soft-edged patch of colour, for markings that blend into what surrounds them. */
  blush(x: number, y: number, rx: number, ry: number, color: string, alpha = 0.6, rot = 0): void {
    if (this.flat) return;
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(rx, ry);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, rgba(color, alpha));
    grad.addColorStop(0.55, rgba(color, alpha * 0.75));
    grad.addColorStop(1, rgba(color, 0));
    g.fillStyle = grad;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  eye(x: number, y: number, r: number, color = '#1c1613'): void {
    if (this.flat) return;
    this.dot(x, y, r, color, 1);
    this.dot(x - r * 0.35, y - r * 0.38, r * 0.32, '#fffaf0', 0.95);
  }

  /** Loose ground under a subject. */
  ground(y: number, x0: number, x1: number, color = '#8a7b5c'): void {
    if (this.flat) return;
    const mid = (x0 + x1) / 2;
    this.blush(mid, y + 5, (x1 - x0) / 1.8, 13, color, 0.3);
    for (let i = 0; i < 7; i++) {
      const x = this.range(x0, x1);
      const l = this.range(12, 38);
      this.ink([[x - l / 2, y + this.jit(5) + 3], [x, y + 3 + this.jit(4)], [x + l / 2, y + 3 + this.jit(5)]], 0.7, INK, 0.3);
    }
  }

  grass(x: number, y: number, n: number, h: number, color = '#6d7a4a'): void {
    if (this.flat) return;
    for (let i = 0; i < n; i++) {
      const bx = x + this.jit(n * 1.6);
      const lean = this.jit(h * 0.45);
      const hh = h * this.range(0.5, 1);
      this.ink(this.curve([[bx, y], [bx + lean * 0.25, y - hh * 0.6], [bx + lean, y - hh]]), 1.1, color, 0.6);
    }
  }
}
