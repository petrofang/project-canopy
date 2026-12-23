/** Small landscape pieces shared by the evidence and place sketches. */
import { INK, dark, light, mix, type P, type Pen, type Pt } from './pen';

export const BARK = '#8a7c69';
export const LEAF = '#7d8c52';
export const PINE = '#5b7055';
export const STONE = '#a39e92';
export const LITTER = '#a08a62';

/** Rolling ground from x0 to x1 with leaf litter; returns nothing in silhouettes. */
export function floor(pen: Pen, y: (x: number) => number, color = LITTER, leaves = 70): void {
  if (pen.flat) return;
  const top: P[] = [];
  for (let x = -20; x <= 420; x += 20) top.push([x, y(x)]);
  const line = pen.curve(top);
  pen.wash([...line, [420, 320], [-20, 320]], color, { alpha: 0.42, shade: 0.1, glow: 0.3, edge: 0.1 });
  pen.ink(line, 1, INK, 0.55);
  for (let i = 0; i < leaves; i++) {
    const x = pen.range(-10, 410);
    const yy = y(x) + pen.range(5, Math.max(8, 300 - y(x)));
    const s = pen.range(2, 5);
    pen.ink(pen.curve([[x - s, yy], [x, yy - s * 0.6], [x + s, yy]]), 0.9, i % 3 ? INK : '#8a5a34', 0.4);
  }
}

export function trunk(pen: Pen, x: number, y0: number, y1: number, w: number, color = BARK, o: { lean?: number; bark?: 'furrow' | 'smooth' | 'birch'; flare?: number } = {}): Pt[] {
  const lean = o.lean ?? 0;
  const flare = o.flare ?? 1.55;
  const m = (y0 + y1) / 2;
  const p = pen.curve([[x + lean - w * 0.78, y1, 1], [x + lean / 2 - w * 0.88, m], [x - w, y0 - w * 1.2], [x - w * flare, y0, 1], [x, y0 + w * 0.22], [x + w * flare, y0, 1], [x + w, y0 - w * 1.2], [x + lean / 2 + w * 0.88, m], [x + lean + w * 0.78, y1, 1]], true);
  pen.wash(p, color, { shade: 0.5, glow: 0.4 });
  pen.detail(() => pen.clip(p, () => {
    const h = y0 - y1;
    if (o.bark === 'birch') for (let i = 0; i < h / 7; i++) { const px = x + (lean * i * 7) / h + pen.jit(w * 0.8); const py = y0 - i * 7; pen.ink([[px - 4, py], [px, py + 0.5], [px + pen.range(3, w * 0.8), py]], 1.8, '#4a4038', 0.7); }
    else if (o.bark === 'smooth') for (let i = 0; i < h / 16; i++) pen.ink(pen.curve([[x - w + (lean * i * 16) / h, y0 - i * 16], [x + (lean * i * 16) / h, y0 - i * 16 + 2], [x + w + (lean * i * 16) / h, y0 - i * 16]]), 0.7, INK, 0.2);
    else for (let i = 0; i < w * 0.9; i++) { const u = pen.jit(0.9); const s = pen.range(0, 0.8); const at = (t: number): Pt => [x + lean * t + u * w * (1 - t * 0.15), y0 - h * t]; pen.ink([at(s), at(s + 0.06), at(Math.min(1, s + pen.range(0.1, 0.26)))], 1.1, INK, 0.45); }
  }));
  pen.ink(p, 1.2, INK, 0.85);
  return p;
}

/** Leafy crown made of a few masses. */
export function crown(pen: Pen, x: number, y: number, rx: number, ry: number, color = LEAF, lumps = 7): void {
  for (let i = 0; i < lumps; i++) {
    const a = (i / lumps) * 6.283;
    const cx = x + Math.cos(a) * rx * 0.55 * (i ? 1 : 0);
    const cy = y + Math.sin(a) * ry * 0.5 * (i ? 1 : 0);
    const p = pen.curve(Array.from({ length: 9 }, (_, k) => [cx + Math.cos(k * 0.698) * rx * 0.55 * pen.range(0.84, 1.14), cy + Math.sin(k * 0.698) * ry * 0.55 * pen.range(0.84, 1.14)] as P), true);
    pen.wash(p, pen.rand() < 0.5 ? color : pen.rand() < 0.5 ? light(color, 0.12) : dark(color, 0.12), { alpha: 0.8, shade: 0.35, edge: 0.12 });
    pen.detail(() => { for (let k = 0; k < p.length; k += 3) if (pen.rand() < 0.7) pen.ink([[p[k][0] - 2.4, p[k][1]], [p[k][0], p[k][1] - 1.8], [p[k][0] + 2.4, p[k][1] + 0.6]], 0.8, INK, 0.5); });
  }
}

export function broadleaf(pen: Pen, x: number, y: number, h: number, w: number, color = LEAF): void {
  trunk(pen, x, y, y - h * 0.72, Math.max(2, h * 0.03), BARK, { flare: 1.3 });
  crown(pen, x, y - h * 0.68, w, h * 0.34, color);
}

export function conifer(pen: Pen, x: number, y: number, h: number, w: number, color = PINE, flag = 0, bare = 0.12): void {
  pen.ink([[x, y], [x, y - h / 2], [x, y - h]], Math.max(1.6, h * 0.026), dark(BARK, 0.35), 1);
  const n = Math.max(7, Math.round(h / 8));
  for (let i = n - 1; i >= 0; i--) {
    const t = (i + 0.5) / n;
    const yy = y - h + h * (1 - bare) * t;
    for (const s of [-1, 1]) {
      const side = flag ? (s === flag ? 1.5 : 0.12) : 1;
      const l = w * t ** 0.8 * side * pen.range(0.8, 1.15);
      if (l < 1.5) { pen.ink([[x, yy], [x + s * 3, yy], [x + s * 6, yy + 1]], 0.8, INK, 0.7); continue; }
      const b = pen.curve([[x, yy - 3, 1], [x + s * l * 0.6, yy + 1], [x + s * l, yy + h * 0.02 + 2, 1], [x + s * l * 0.5, yy + h * 0.035 + 3], [x, yy + h * 0.03 + 2, 1]], true);
      pen.wash(b, i % 2 ? color : dark(color, 0.14), { shade: 0.2, glow: 0.15, edge: 0.15 });
      pen.fur(pen.curve([[x + s * l, yy + 3], [x + s * l * 0.5, yy + h * 0.035 + 2], [x, yy + h * 0.03 + 1]]), Math.max(2.5, h * 0.022), 3, s * 1.4, INK, 0.7, 0.55);
    }
  }
}

export function stone(pen: Pen, x: number, y: number, rx: number, ry: number, color = STONE): Pt[] {
  const n = 8;
  const p = pen.curve(Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283 + 0.3; const k = pen.range(0.86, 1.08); return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k] as P; }), true);
  pen.wash(p, mix(color, ['#8f9088', '#b3a890', '#9a9a9a'][Math.floor(pen.rand() * 3)], pen.rand() * 0.6), { shade: 0.5, glow: 0.45 });
  pen.stipple(p, rx * 0.7, INK, 0.4, 1, 0.35);
  pen.outline(p, 1.2);
  return p;
}

/** A trunk lying down, cut or broken end toward the viewer at (x0, y0). */
export function log(pen: Pen, x0: number, y0: number, x1: number, y1: number, w: number, color = BARK, moss = 0): Pt[] {
  const p = pen.limb([[x0, y0, w], [(x0 + x1) / 2, (y0 + y1) / 2, w * 0.86], [x1, y1, w * 0.6]], color, { openTop: false, line: 1.3, shade: 0.5 });
  const a = Math.atan2(y1 - y0, x1 - x0);
  pen.coat(p, w * 2.4, a, 24, INK, 0.38, 1);
  if (moss) pen.detail(() => pen.clip(p, () => { for (let i = 0; i < 9; i++) { const t = pen.rand(); pen.blush(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - w * 0.6, 26, w * 0.7, '#7f9148', moss, a); } }));
  return p;
}

export function endGrain(pen: Pen, x: number, y: number, rx: number, ry: number, rot = 0, color = '#d6bd8c'): void {
  const p = pen.ellipse(x, y, rx, ry, rot);
  pen.wash(p, color, { shade: 0.2 });
  pen.detail(() => {
    for (let k = 0.86; k > 0.1; k -= 0.15) pen.outline(pen.ellipse(x + pen.jit(0.6), y, rx * k, ry * k, rot), 0.8, '#7d5c34', 0.65);
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5; pen.ink([[x, y], [x + Math.cos(a) * rx * 0.5, y + Math.sin(a) * ry * 0.5], [x + Math.cos(a) * rx * 0.92, y + Math.sin(a) * ry * 0.92]], 1, INK, 0.5); }
  });
  pen.outline(p, 1.3);
}

export function rootPlate(pen: Pen, x: number, y: number, s: number, dir = 1): void {
  const p = pen.shape([[x, y + s * 0.5], [x - s * 0.3 * dir, y + s * 0.2], [x - s * 0.36 * dir, y - s * 0.5], [x - s * 0.1 * dir, y - s], [x + s * 0.24 * dir, y - s * 0.72], [x + s * 0.32 * dir, y], [x + s * 0.2 * dir, y + s * 0.42]], '#86694a', { line: 1.3, shade: 0.45 });
  pen.stipple(p, s * 0.9, '#3f2f20', 0.6, 2, 0.6);
  for (let i = 0; i < 13; i++) {
    const a = -Math.PI / 2 - dir * (-0.7 + i * 0.25);
    const l = s * pen.range(0.62, 1.12);
    pen.ink(pen.curve([[x - s * 0.02, y - s * 0.24], [x + Math.cos(a) * l * 0.6, y - s * 0.24 + Math.sin(a) * l * 0.6], [x + Math.cos(a + pen.jit(0.4)) * l, y - s * 0.24 + Math.sin(a + pen.jit(0.4)) * l]]), 2.6, dark('#86694a', 0.4), 0.95);
  }
}

export function water(pen: Pen, poly: readonly P[], color = '#8fa6a8'): Pt[] {
  const p = pen.curve(poly, true);
  if (pen.flat) return p;
  pen.wash(p, color, { alpha: 0.62, shade: 0.1, glow: 0.4, edge: 0.3 });
  pen.clip(p, () => {
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = 0; i < (y1 - y0) / 4; i++) { const x = pen.range(x0, x1); const y = pen.range(y0, y1); const l = pen.range(14, 44); pen.ink([[x - l, y], [x, y + pen.jit(1)], [x + l, y]], 0.9, i % 3 ? '#4a6672' : '#f6f2e4', 0.5); }
  });
  pen.outline(p, 0.9, INK, 0.5);
  return p;
}

/** Faint trunks standing behind the subject. */
export function woods(pen: Pen, y: number, n = 9, color = '#a59a84'): void {
  pen.detail(() => {
    for (let i = 0; i < n; i++) {
      const x = 14 + (i / n) * 380 + pen.jit(12);
      const w = pen.range(2.4, 6);
      pen.g.globalAlpha = 0.4;
      pen.fill([[x - w, -14], [x + w, -14], [x + w * 1.2, y], [x - w * 1.2, y]], color, 1);
      pen.g.globalAlpha = 1;
    }
  });
}

/** A brook winding toward the viewer, widening as it comes. */
export function brook(pen: Pen, top = 134, color?: string): void {
  const n = 13;
  const side = (s: number): Pt[] => Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return [204 + Math.sin(t * 6.4 + 0.4) * (10 + 50 * t) + s * (3 + 62 * t ** 1.7), top + (312 - top) * t ** 1.35];
  });
  const banks = [...side(1), ...side(-1).reverse()];
  water(pen, banks.map(([x, y], i): P => (i % n === 0 || i % n === n - 1 ? [x, y, 1] : [x, y])), color);
}

export function hills(pen: Pen, y: number): void {
  pen.detail(() => {
    for (const [k, c, a] of [[0, '#a9b0a8', 0.5], [18, '#94a08c', 0.55]] as Array<[number, string, number]>) {
      const top = pen.curve([[6, y - 18 + k], [70, y - 46 + k], [130, y - 26 + k], [200, y - 62 + k * 1.4], [272, y - 30 + k], [334, y - 48 + k], [394, y - 20 + k]]);
      pen.fill([...top, [394, y + 6], [6, y + 6]], c, a);
      pen.ink(top, 0.8, INK, 0.4);
    }
  });
}
