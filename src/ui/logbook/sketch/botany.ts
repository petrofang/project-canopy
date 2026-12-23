/** Leaves, flowers, fruit and stems: the parts from which the plant sketches are composed. */
import type { FloraRecord } from '../../../nature/types';
import { INK, dark, light, mix, type P, type Pen, type Pt } from './pen';

export type LeafShape = FloraRecord['leafShape'];
export type FlowerShape = FloraRecord['flowerShape'];

export interface LeafOptions {
  /** Width relative to the natural proportion. */
  width?: number;
  teeth?: number;
  /** Veins run from base to tip instead of branching off a midrib. */
  ribbed?: boolean;
  line?: number;
  mottle?: string;
  /** Foreshortening across the blade, 0 – 1, for leaves seen from the side. */
  tilt?: number;
  gloss?: boolean;
}

/** Maps leaf space (x along the midrib 0 – 1, y across) onto the sheet. */
export function frame(base: Pt, angle: number, len: number, bend = 0): (x: number, y: number) => Pt {
  return (x, y) => {
    const a = angle + bend * (x - 0.3);
    const m = angle + bend * (x * 0.5 - 0.3);
    return [base[0] + Math.cos(m) * x * len - Math.sin(a) * y * len, base[1] + Math.sin(m) * x * len + Math.cos(a) * y * len];
  };
}

const HALF_WIDTH: Partial<Record<LeafShape, (t: number) => number>> = {
  oval: (t) => 0.27 * Math.sin(Math.PI * t ** 0.86) ** 0.9,
  lance: (t) => 0.13 * Math.sin(Math.PI * t ** 0.72),
  strap: (t) => 0.075 * Math.min(1, t * 9) * Math.min(1, (1 - t) * 4) ** 0.7,
  needle: (t) => 0.035 * Math.min(1, (1 - t) * 6),
  scale: (t) => 0.2 * Math.sin(Math.PI * t ** 0.6),
};

/** One leaf blade growing from `base` toward `angle` (0 = right, −π/2 = up). */
export function leaf(pen: Pen, base: Pt, angle: number, len: number, shape: LeafShape, color: string, o: LeafOptions = {}): void {
  const w = (o.width ?? 1) * (o.tilt ?? 1);
  if (shape === 'none') return;
  if (shape === 'three_lobed') {
    for (const [d, l] of [[-1.05, 0.62], [1.05, 0.62], [0, 0.78]] as Pt[]) {
      const start = frame(base, angle, len)(0.18, 0);
      leaf(pen, start, angle + d * (o.tilt ? 0.8 : 1), len * l, 'oval', color, { ...o, width: (o.width ?? 1) * 1.15 });
    }
    pen.ink([base, frame(base, angle, len)(0.09, 0), frame(base, angle, len)(0.2, 0)], 1.4, dark(color, 0.3), 0.9, false);
    return;
  }
  if (shape === 'frond') {
    frond(pen, base, angle, len, color, { pairs: 9, width: 0.3 * w });
    return;
  }
  const bend = pen.jit(0.18);
  const f = frame(base, angle, len, bend);
  let poly: Pt[];
  if (shape === 'heart') {
    const half: P[] = [[0.06, 0.0, 1], [-0.1, 0.12], [-0.08, 0.27], [0.1, 0.38], [0.34, 0.37], [0.6, 0.24], [0.84, 0.09], [1, 0, 1]];
    poly = pen.curve([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y] as P)], true).map(([x, y]) => f(x, y * w));
  } else if (shape === 'round') {
    const half: P[] = [[0.12, 0, 1], [-0.02, 0.16], [0.02, 0.36], [0.25, 0.5], [0.55, 0.5], [0.84, 0.34], [0.97, 0]];
    poly = pen.curve([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y] as P)], true).map(([x, y]) => f(x, y * w));
  } else if (shape === 'palmate') {
    // Rounded lobes about a central point, cut deepest at the stalk.
    const pts: P[] = [[0.16, 0, 1]];
    const lobes = 7;
    for (let i = 0; i <= lobes * 6; i++) {
      const t = i / (lobes * 6);
      const a = -2.75 + t * 5.5;
      const r = (0.36 + 0.16 * Math.abs(Math.sin(t * lobes * Math.PI))) * (1 - 0.12 * Math.abs(a) / 2.75);
      pts.push([0.45 + Math.cos(a) * r, Math.sin(a) * r]);
    }
    poly = pen.curve(pts, true).map(([x, y]) => f(x, y * w));
  } else {
    const hw = HALF_WIDTH[shape] ?? HALF_WIDTH.oval!;
    const n = Math.max(10, Math.round(len / 3));
    const side = (s: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const tooth = o.teeth ? 1 + 0.12 * ((t * o.teeth) % 1) : 1;
      return f(t, s * hw(t) * w * tooth);
    });
    poly = [...side(1), ...side(-1).reverse()];
  }
  pen.wash(poly, color, { shade: 0.2, glow: o.gloss ? 0.65 : 0.35, edge: 0.3 });
  pen.detail(() => {
    if (o.mottle) pen.clip(poly, () => { for (let i = 0; i < 12; i++) { const [x, y] = f(pen.range(0.1, 0.9), pen.jit(0.16)); pen.blush(x, y, len * 0.07, len * 0.04, o.mottle!, 0.85, angle); } });
    if (shape === 'needle') return;
    const vein = light(color, 0.45);
    pen.clip(poly, () => {
      if (o.ribbed) {
        for (const s of [-0.66, -0.36, 0.36, 0.66]) pen.ink(pen.curve([f(0, 0), f(0.35, s * 0.24 * w), f(0.7, s * 0.17 * w), f(1, 0)]), 0.9, dark(color, 0.4), 0.55, false);
      } else if (shape === 'palmate' || shape === 'round') {
        for (const a of [-1.7, -1, -0.45, 0.45, 1, 1.7]) pen.ink([f(0.16, 0), f(0.3 + Math.cos(a) * 0.2, Math.sin(a) * 0.26 * w), f(0.45 + Math.cos(a) * 0.4, Math.sin(a) * 0.44 * w)], 0.9, vein, 0.7);
      } else if (shape !== 'strap') {
        const n = shape === 'lance' ? 6 : 7;
        for (let i = 1; i <= n; i++) for (const s of [-1, 1]) {
          const t = i / (n + 1.2);
          pen.ink([f(t * 0.92, 0), f(t + 0.06, s * 0.13 * w), f(t + 0.14, s * (shape === 'heart' ? 0.32 : 0.25) * w)], 0.8, vein, 0.6);
        }
      }
    });
    pen.ink([f(0.02, 0), f(0.5, 0), f(0.94, 0)], 1.2, vein, 0.85);
  });
  pen.outline(poly, o.line ?? 1.05);
}

/** A stem or stalk through points: dark edge, coloured core. */
export function stem(pen: Pen, pts: readonly P[], w: number, color: string): Pt[] {
  const c = pen.curve(pts);
  pen.ink(c, w + 1.5, INK, 0.85, false);
  pen.ink(c, w, color, 1, false);
  return c;
}

/** Point and direction part of the way along a sampled curve. */
export function along(c: readonly Pt[], t: number): { p: Pt; a: number } {
  const i = Math.max(0, Math.min(c.length - 1, Math.round(t * (c.length - 1))));
  const a = c[Math.max(0, i - 1)];
  const b = c[Math.min(c.length - 1, i + 1)];
  return { p: c[i], a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

export interface FrondOptions {
  pairs: number;
  /** Length of the longest leaflet relative to the frond. */
  width: number;
  /** Where along the frond leaflets are longest, 0 – 1. */
  widest?: number;
  /** Leaflets divided again. */
  lacy?: boolean;
  /** Leaflets joined along the stalk and deeply lobed. */
  joined?: boolean;
  bend?: number;
  /** Bare or brown stretch in the middle, as [from, to]. */
  fertile?: [number, number];
  stalk?: number;
  stalkColor?: string;
}

export function frond(pen: Pen, base: Pt, angle: number, len: number, color: string, o: FrondOptions): void {
  const bend = o.bend ?? 0;
  const pts: P[] = [];
  let x = base[0];
  let y = base[1];
  let a = angle;
  for (let i = 0; i <= 12; i++) {
    pts.push([x, y]);
    x += Math.cos(a) * (len / 12);
    y += Math.sin(a) * (len / 12);
    a += bend / 12;
  }
  const c = pen.curve(pts);
  const from = o.stalk ?? 0.16;
  const widest = o.widest ?? 0.3;
  for (let i = 0; i < o.pairs; i++) {
    const u = i / (o.pairs - 1);
    const t = from + u * (0.985 - from);
    const { p, a: dir } = along(c, t);
    const grow = u < widest ? 0.45 + 0.55 * (u / widest) : ((1 - u) / (1 - widest)) ** 0.8;
    const l = Math.max(3, len * o.width * grow);
    const brown = o.fertile && u > o.fertile[0] && u < o.fertile[1];
    for (const s of [-1, 1]) {
      const la = dir + s * (1.22 - u * 0.35);
      if (brown) {
        for (let k = 1; k < 5; k++) pen.dot(p[0] + Math.cos(la) * l * 0.12 * k, p[1] + Math.sin(la) * l * 0.12 * k, 2.4, '#6a4a2c', 0.95);
      } else if (o.lacy && l > 14) {
        const tip: Pt = [p[0] + Math.cos(la + s * 0.15) * l, p[1] + Math.sin(la + s * 0.15) * l];
        const mid: Pt = [p[0] + Math.cos(la) * l * 0.5, p[1] + Math.sin(la) * l * 0.5];
        const n = Math.max(4, Math.round(l / 6));
        for (let k = 1; k <= n; k++) for (const q of [-1, 1]) {
          const v = k / (n + 1);
          const px = p[0] + (tip[0] - p[0]) * v;
          const py = p[1] + (tip[1] - p[1]) * v;
          const pl = l * 0.24 * (1 - v * 0.7) + 2;
          const pa = la + q * 1.05;
          const tri: Pt[] = pen.ellipse(px + Math.cos(pa) * pl * 0.5, py + Math.sin(pa) * pl * 0.5, pl * 0.58, pl * 0.26, pa, 8);
          pen.wash(tri, color, { shade: 0.15, edge: 0.2 });
          pen.outline(tri, 0.5, INK, 0.6);
        }
        pen.ink([p, mid, tip], 0.9, dark(color, 0.35), 0.8);
      } else {
        const lw = o.joined ? 0.26 : 0.17;
        const f = frame(p, la, l, s * -0.3);
        const blade: Pt[] = [f(0, lw * (o.joined ? 1 : 0.6)), f(0.25, lw), f(0.65, lw * 0.75), f(1, 0), f(0.65, -lw * 0.65), f(0.25, -lw * 0.85), f(0, -lw * (o.joined ? 1 : 0.5))];
        const poly = pen.curve(blade.map(([bx, by], k) => (k === 3 ? [bx, by, 1] : [bx, by]) as P), true);
        pen.wash(poly, u % 0.2 < 0.1 ? color : dark(color, 0.08), { shade: 0.2, edge: 0.25 });
        pen.outline(poly, 0.75, INK, 0.75);
        pen.detail(() => pen.ink([f(0.02, 0), f(0.5, 0), f(0.9, 0)], 0.6, light(color, 0.4), 0.7));
      }
    }
  }
  pen.ink(c, 2.6, INK, 0.8);
  pen.ink(c, 1.5, o.stalkColor ?? dark(color, 0.15), 1);
}

/* ---------- flowers ---------- */

export interface FlowerOptions {
  /** Squash of a face-on flower, 0 – 1. */
  tilt?: number;
  /** Direction a bell or trumpet hangs: π/2 = straight down. */
  hang?: number;
  center?: string;
  throat?: string;
  /** Petal width relative to normal. */
  petal?: number;
}

export function flower(pen: Pen, x: number, y: number, s: number, shape: FlowerShape, color: string, petals: number | null, o: FlowerOptions = {}): void {
  const tilt = o.tilt ?? 0.82;
  const petalAt = (a: number, l: number, w: number, c: string, notch = false) => {
    const px = Math.cos(a);
    const py = Math.sin(a) * tilt;
    const nx = -Math.sin(a) * w;
    const ny = Math.cos(a) * w * tilt;
    const at = (u: number, v: number): P => [x + px * l * u + nx * v, y + py * l * u + ny * v];
    const poly = pen.curve(notch ? [at(0.08, 0), at(0.5, 0.9), at(0.94, 0.7), at(0.86, 0), at(0.94, -0.7), at(0.5, -0.9)] : [at(0.05, 0), at(0.45, 0.95), at(0.82, 0.62), [...at(1.02, 0).slice(0, 2), 0] as unknown as P, at(0.82, -0.62), at(0.45, -0.95)], true);
    pen.wash(poly, c, { shade: 0.12, glow: 0.3, edge: 0.18 });
    pen.outline(poly, Math.min(0.85, s * 0.05), INK, s < 10 ? 0.45 : 0.75);
    if (s >= 10) pen.detail(() => pen.ink([at(0.15, 0) as Pt, at(0.45, 0.05) as Pt, at(0.7, 0) as Pt], 0.6, dark(c, 0.35), 0.45));
  };
  const n = petals ?? 5;
  const start = -Math.PI / 2;
  switch (shape) {
    case 'trillium':
      for (let i = 0; i < 3; i++) petalAt(start + Math.PI / 3 + (i * Math.PI * 2) / 3, s * 0.85, s * 0.2, '#6d8a55');
      for (let i = 0; i < 3; i++) petalAt(start + (i * Math.PI * 2) / 3, s, s * 0.4, color);
      pen.detail(() => {
        if (o.throat) for (let i = 0; i < 3; i++) {
          const a = start + (i * Math.PI * 2) / 3;
          pen.blush(x + Math.cos(a) * s * 0.2, y + Math.sin(a) * s * 0.2 * tilt, s * 0.24, s * 0.16, o.throat!, 0.95, a);
        }
        for (let i = 0; i < 6; i++) pen.ink([[x, y], [x + Math.cos(i) * s * 0.16, y + Math.sin(i) * s * 0.13]], 2, o.center ?? '#d8bd62', 1);
      });
      break;
    case 'star':
    case 'cross': {
      const count = shape === 'cross' ? (petals ?? 4) : n;
      for (let i = 0; i < count; i++) petalAt(start + (i * Math.PI * 2) / count, s, s * (o.petal ?? Math.min(0.42, 1.7 / count)), color);
      pen.detail(() => {
        pen.dot(x, y, s * 0.17, o.center ?? '#b9b45c', 1);
        // Stamens only muddy a floret drawn this small.
        if (s < 10) return;
        for (let i = 0; i < count * 2; i++) {
          const a = (i / count) * Math.PI;
          pen.ink([[x, y], [x + Math.cos(a) * s * 0.3, y + Math.sin(a) * s * 0.3 * tilt]], 0.7, dark(color, 0.3), 0.6);
          pen.dot(x + Math.cos(a) * s * 0.33, y + Math.sin(a) * s * 0.33 * tilt, s * 0.045, '#c9983a', 1);
        }
      });
      break;
    }
    case 'daisy':
      for (let i = 0; i < 26; i++) petalAt((i / 26) * Math.PI * 2 + 0.1, s * pen.range(0.92, 1.06), s * 0.085, i % 2 ? color : light(color, 0.18));
      {
        const disc = pen.ellipse(x, y, s * 0.29, s * 0.29 * tilt);
        pen.wash(disc, o.center ?? '#d2a03a', { shade: 0.35 });
        pen.stipple(disc, 26, '#7d5520', 0.6, 1.1, 0.7);
        pen.outline(disc, 0.8);
      }
      break;
    case 'bell': {
      const f = frame([x, y], o.hang ?? Math.PI / 2, s);
      const poly = pen.curve([f(0, 0.1), f(0.2, 0.3), f(0.62, 0.34), f(0.95, 0.5), [...f(0.9, 0.24), 1] as P, f(1.04, 0), [...f(0.9, -0.24), 1] as P, f(0.95, -0.5), f(0.62, -0.34), f(0.2, -0.3), f(0, -0.1)], true);
      pen.wash(poly, color, { shade: 0.22, glow: 0.35 });
      pen.outline(poly, 0.9);
      pen.detail(() => {
        for (const v of [-0.15, 0.15]) pen.ink([f(0.1, v * 0.6), f(0.5, v), f(0.85, v * 1.3)], 0.6, dark(color, 0.35), 0.5);
        pen.ink([f(0.9, 0), f(1.1, 0), f(1.2, 0)], 1.2, dark(color, 0.35), 0.9);
      });
      break;
    }
    case 'slipper': {
      const sepal = dark(mix(color, '#7a5a44', 0.75), 0.05);
      for (const [a, l, w] of [[-1.75, 0.85, 0.15], [0.25, 0.8, 0.1], [2.75, 0.8, 0.1], [1.75, 0.5, 0.14]] as Array<[number, number, number]>) leaf(pen, [x, y - s * 0.2], a, s * l, 'lance', sepal, { width: w * 9, line: 0.9 });
      const pouch = pen.curve([[x, y - s * 0.22], [x + s * 0.36, y - s * 0.02], [x + s * 0.42, y + s * 0.46], [x + s * 0.18, y + s * 0.88], [x - s * 0.14, y + s * 0.88], [x - s * 0.4, y + s * 0.46], [x - s * 0.34, y - s * 0.02]], true);
      pen.wash(pouch, color, { shade: 0.3, glow: 0.45 });
      pen.detail(() => pen.clip(pouch, () => {
        for (const v of [-0.34, -0.22, -0.1, 0.12, 0.24, 0.36]) pen.ink(pen.curve([[x + v * s * 0.4, y - s * 0.2], [x + v * s * 1.1, y + s * 0.3], [x + v * s * 0.5, y + s * 0.86]]), 0.9, dark(color, 0.45), 0.55);
        pen.ink(pen.curve([[x, y - s * 0.1], [x + s * 0.03, y + s * 0.35], [x, y + s * 0.84]]), 2.2, dark(color, 0.6), 0.75);
      }));
      pen.outline(pouch, 1.1);
      break;
    }
    case 'ball':
      for (let i = 0; i < 70; i++) {
        const a = pen.range(0, 6.28);
        const l = s * pen.range(0.5, 1.05);
        pen.ink([[x, y], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5], [x + Math.cos(a + 0.2) * l, y + Math.sin(a + 0.2) * l]], 1.3, i % 4 ? color : dark(color, 0.35), 0.85);
      }
      break;
    case 'umbel':
    case 'cluster': {
      const count = shape === 'umbel' ? 22 : 26;
      const heads: Pt[] = [];
      for (let i = 0; i < count; i++) {
        const a = i * 2.4;
        const q = Math.sqrt((i + 0.5) / count);
        heads.push([x + Math.cos(a) * s * q, y + Math.sin(a) * s * q * tilt * 0.7 + (q * q - 0.5) * s * 0.2]);
      }
      if (shape === 'umbel') for (const h of heads) pen.ink([[x, y + s * 0.7], [(x + h[0]) / 2, (y + s * 0.7 + h[1]) / 2], h], 0.8, '#7d8a5c', 0.8);
      heads.sort((p, q) => p[1] - q[1]);
      for (const [hx, hy] of heads) {
        const r = s * 0.17;
        for (let k = 0; k < 5; k++) {
          const a = k * 1.257 + hx;
          pen.fill(pen.ellipse(hx + Math.cos(a) * r * 0.62, hy + Math.sin(a) * r * 0.55, r * 0.52, r * 0.42, a, 8), k % 2 ? color : dark(color, 0.1), 1);
        }
        pen.detail(() => {
          pen.outline(pen.ellipse(hx, hy, r * 1.05, r * 0.95, 0, 10), 0.5, INK, 0.5);
          pen.dot(hx, hy, r * 0.2, o.center ?? '#c9a84a', 1);
        });
      }
      break;
    }
    case 'spike':
      raceme(pen, [x, y], start, s * 2, color, s * 0.32);
      break;
    case 'none':
      break;
  }
}

/** Flowers crowded up an axis, opening from the bottom. */
export function raceme(pen: Pen, base: Pt, angle: number, len: number, color: string, w: number, rows = 9): void {
  const f = frame(base, angle, len);
  pen.ink([f(0, 0), f(0.5, 0), f(1, 0)], 1.8, '#6f7d4c', 1);
  for (let i = rows - 1; i >= 0; i--) {
    const t = i / rows;
    const spread = (w / len) * (1.15 - t * 0.85);
    for (const s of [-1, 0.1, 1]) {
      const [px, py] = f(t + pen.jit(0.045), s * spread * pen.range(0.7, 1.15));
      const r = Math.max(1.6, w * 0.42 * (1.1 - t * 0.6));
      const blob = pen.ellipse(px, py, r, r * 0.8, pen.jit(1), 10);
      pen.wash(blob, i % 2 ? color : light(color, 0.12), { shade: 0.25, edge: 0.2 });
      pen.outline(blob, 0.6, INK, 0.6);
    }
  }
}

export function berries(pen: Pen, pts: readonly Pt[], r: number, color: string): void {
  for (const [x, y] of pts) {
    const b = pen.ellipse(x, y, r, r * 0.96, 0, 16);
    pen.wash(b, color, { shade: 0.45, glow: 0.2 });
    pen.outline(b, 0.9);
    pen.detail(() => {
      pen.dot(x - r * 0.35, y - r * 0.38, r * 0.2, '#fffaf0', 0.85);
      pen.dot(x + r * 0.3, y + r * 0.5, r * 0.14, INK, 0.7);
    });
  }
}
