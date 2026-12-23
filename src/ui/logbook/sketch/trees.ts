/** Tree portraits: the whole habit on the left, a leaf or needle spray and the bark on the right. */
import type { FloraRecord } from '../../../nature/types';
import { leafOutline, type LeafKind } from '../../../world/trees/LeafAtlas';
import { INK, dark, light, type P, type Pen, type Pt } from './pen';
import { conifer } from './scene';

const UP = -Math.PI / 2;
const GROUND = 276;

interface Habit {
  kind: 'cone' | 'spire' | 'layers' | 'oval' | 'round' | 'vase' | 'slim';
  leaf: LeafKind | 'pine' | 'larch' | 'silver_maple';
  bark: 'furrowed' | 'scaly' | 'papery' | 'smooth' | 'ridged' | 'shaggy' | 'gold';
  barkColor: string;
}

const HABIT: Record<string, Habit> = {
  eastern_hemlock: { kind: 'cone', leaf: 'hemlock', bark: 'furrowed', barkColor: '#7d6455' },
  red_spruce: { kind: 'cone', leaf: 'spruce', bark: 'scaly', barkColor: '#8a6a58' },
  black_spruce: { kind: 'spire', leaf: 'spruce', bark: 'scaly', barkColor: '#7d6a5a' },
  balsam_fir: { kind: 'spire', leaf: 'fir', bark: 'smooth', barkColor: '#9a988c' },
  eastern_white_pine: { kind: 'layers', leaf: 'pine', bark: 'furrowed', barkColor: '#76695c' },
  tamarack: { kind: 'spire', leaf: 'larch', bark: 'scaly', barkColor: '#8f7362' },
  paper_birch: { kind: 'slim', leaf: 'birch', bark: 'papery', barkColor: '#ece7db' },
  yellow_birch: { kind: 'oval', leaf: 'birch', bark: 'gold', barkColor: '#c9a45c' },
  northern_red_oak: { kind: 'round', leaf: 'redOak', bark: 'ridged', barkColor: '#7d766c' },
  white_oak: { kind: 'round', leaf: 'whiteOak', bark: 'shaggy', barkColor: '#a59d8e' },
  american_beech: { kind: 'oval', leaf: 'beech', bark: 'smooth', barkColor: '#a9a69c' },
  american_chestnut: { kind: 'round', leaf: 'chestnut', bark: 'ridged', barkColor: '#80705f' },
  american_elm: { kind: 'vase', leaf: 'elm', bark: 'furrowed', barkColor: '#857a6b' },
  sugar_maple: { kind: 'oval', leaf: 'maple', bark: 'shaggy', barkColor: '#8a8175' },
  silver_maple: { kind: 'vase', leaf: 'silver_maple', bark: 'shaggy', barkColor: '#9a9284' },
};

const habitOf = (r: FloraRecord): Habit =>
  HABIT[r.id] ??
  (r.leafShape === 'needle'
    ? { kind: 'cone', leaf: 'spruce', bark: 'scaly', barkColor: '#86705e' }
    : { kind: 'oval', leaf: r.leafShape === 'palmate' ? 'maple' : 'birch', bark: 'ridged', barkColor: '#857a6c' });

function foliage(pen: Pen, x: number, y: number, rx: number, ry: number, c: string): void {
  const n = 11;
  const p = pen.curve(Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283; const k = pen.range(0.84, 1.14); return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k] as P; }), true);
  pen.wash(p, c, { shade: 0.42, glow: 0.4, edge: 0.12, alpha: 0.86 });
  pen.detail(() => {
    // Leaf edges scribbled along the outline and lower side.
    for (let i = 0; i < p.length; i += 2) {
      const [px, py] = p[i];
      if (pen.rand() < 0.3) continue;
      const s = pen.range(2, 4);
      pen.ink(pen.curve([[px - s, py + pen.jit(2)], [px, py - s * 0.7], [px + s, py + pen.jit(2)]]), 0.8, dark(c, 0.62), 0.65);
    }
    pen.clip(p, () => { for (let i = 0; i < rx * 0.9; i++) { const px = x + pen.jit(rx); const py = y + pen.jit(ry); pen.ink([[px - 2.4, py], [px, py - 1.8], [px + 2.4, py + 0.4]], 0.7, i % 3 ? dark(c, 0.5) : light(c, 0.45), 0.5); } });
  });
}

function habit(pen: Pen, r: FloraRecord, h: Habit): void {
  const c = r.colors.leaf;
  const cx = 116;
  pen.ground(GROUND, 40, 200);
  pen.grass(56, GROUND + 4, 5, 9);
  pen.grass(176, GROUND + 4, 5, 9);
  const trunk = (top: number, w: number) => {
    pen.limb([[cx, GROUND + 2, w * 1.5], [cx, GROUND - 20, w], [cx, (GROUND + top) / 2, w * 0.7], [cx + 1, top, 1]], h.barkColor, { openTop: false, line: 1.1 });
  };
  if (h.kind === 'cone' || h.kind === 'spire' || h.kind === 'layers') {
    const top = 16;
    const width = h.kind === 'cone' ? 66 : h.kind === 'spire' ? 38 : 84;
    trunk(top, h.kind === 'layers' ? 7 : 5.4);
    if (h.kind === 'layers') {
      // White pine: well-spaced tiers of long level limbs carrying soft plumes.
      const tiers = 9;
      for (let i = tiers - 1; i >= 0; i--) {
        for (const s of [-1, 1]) {
          const t = (i + (s > 0 ? 0.5 : 0.15)) / tiers;
          const y = top + 10 + 190 * t + pen.jit(4);
          const l = width * (0.24 + 0.78 * Math.sin(Math.min(1, t * 1.1 + 0.05) * 2.2)) * pen.range(0.74, 1.08);
          const bough = pen.curve([[cx, y], [cx + s * l * 0.5, y - 3], [cx + s * l, y - 13]]);
          pen.ink(bough, 2.4, dark(h.barkColor, 0.3), 0.95);
          for (let k = 0; k < 4; k++) {
            const [bx, by] = bough[Math.floor((0.32 + k * 0.22) * (bough.length - 1))];
            foliage(pen, bx, by - 5, l * 0.2 + 3, 7.5, k % 2 ? c : dark(c, 0.1));
          }
        }
      }
      foliage(pen, cx, top + 6, 9, 12, c);
      return;
    }
    conifer(pen, cx, GROUND - 4, GROUND - 20, width, c, 0, h.leaf === 'hemlock' ? 0.03 : h.kind === 'spire' ? 0.08 : 0.1);
    if (h.leaf === 'hemlock') pen.ink(pen.curve([[cx, top + 12], [cx + 3, top + 1], [cx + 12, top + 3]]), 1.6, dark(c, 0.3), 1);
    return;
  }
  // Broadleaf: limbs first, then masses of foliage hung on them, back to front.
  const vase = h.kind === 'vase';
  const forkY = h.kind === 'slim' ? 176 : vase ? 190 : 204;
  const limb = (x: number, y: number, a: number, l: number, w: number, depth: number) => {
    const e: Pt = [x + Math.cos(a) * l, y + Math.sin(a) * l];
    pen.ink(pen.curve([[x, y], [(x + e[0]) / 2 + Math.cos(a + 1.57) * l * 0.08, (y + e[1]) / 2], e]), w, dark(h.barkColor, 0.3), 1);
    if (depth > 0) for (const d of [-0.45, 0.4]) limb(e[0], e[1], a + d + (UP - a) * 0.15, l * 0.72, w * 0.62, depth - 1);
  };
  trunk(forkY - 70, h.kind === 'round' ? 9 : h.kind === 'slim' ? 5 : 7.4);
  if (h.kind === 'slim') pen.detail(() => { for (let i = 0; i < 9; i++) pen.line(cx - 5, GROUND - 12 - i * 11, cx + pen.range(0, 5), GROUND - 12 - i * 11, 1.8, '#4a4038', 0.7); });
  for (const a of vase ? [-0.5, -0.24, 0.24, 0.5] : [-0.85, -0.32, 0.36, 0.9]) limb(cx, forkY + Math.abs(a) * 14, UP + a, vase ? 66 : h.kind === 'slim' ? 34 : 46, h.kind === 'slim' ? 3 : 4.6, h.kind === 'slim' ? 1 : 2);
  const mass: Array<[number, number, number, number]> =
    h.kind === 'round'
      ? [[116, 62, 42, 26], [68, 84, 36, 24], [166, 84, 36, 24], [46, 126, 32, 24], [188, 126, 32, 24], [92, 112, 38, 26], [146, 114, 38, 26], [66, 166, 32, 18], [168, 166, 32, 18], [116, 150, 40, 22]]
      : vase
        ? [[116, 44, 38, 20], [70, 58, 36, 20], [164, 58, 36, 20], [42, 88, 30, 20], [192, 88, 30, 20], [94, 84, 34, 22], [142, 86, 34, 22], [58, 124, 24, 16], [176, 124, 24, 16], [116, 118, 28, 18]]
        : h.kind === 'slim'
          ? [[118, 36, 24, 20], [98, 66, 24, 20], [138, 72, 24, 20], [88, 104, 24, 20], [144, 112, 25, 20], [116, 96, 24, 20], [98, 144, 24, 18], [138, 150, 22, 16]]
          : [[116, 40, 30, 22], [84, 68, 32, 24], [148, 70, 32, 24], [66, 106, 30, 26], [166, 108, 30, 26], [116, 94, 36, 28], [76, 152, 32, 24], [158, 154, 32, 24], [116, 144, 38, 26], [98, 188, 30, 16], [140, 188, 28, 16]];
  // A shadowed core ties the leaf masses into one crown.
  for (const [x, y, rx, ry] of mass) pen.fill(pen.ellipse(cx + (x - cx) * 0.9, y + 4, rx * 1.02, ry * 1.04), dark(c, 0.34), 0.9);
  for (const [x, y, rx, ry] of mass) foliage(pen, x, y, rx, ry, pen.rand() < 0.5 ? c : pen.rand() < 0.5 ? light(c, 0.12) : dark(c, 0.1));
}

function broadLeaf(pen: Pen, kind: LeafKind, x: number, y: number, a: number, len: number, color: string): void {
  const { poly, veins } = leafOutline(kind);
  const co = Math.cos(a);
  const si = Math.sin(a);
  const at = ([px, py]: readonly [number, number]): Pt => [x + (px * co + py * si) * len, y + (px * si - py * co) * len];
  const p = poly.map(at);
  const start = kind === 'maple' ? 0.34 : 0;
  pen.ink([at([0, -0.14]), at([0, start * 0.5]), at([0, start])], 2.4, '#8a5a40', 1, false);
  pen.wash(p, color, { shade: 0.22, glow: 0.4, edge: 0.35 });
  pen.detail(() => pen.clip(p, () => {
    for (const v of veins) pen.ink([at(v[0]), at([(v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2]), at(v[1])], Math.hypot(v[1][0] - v[0][0], v[1][1] - v[0][1]) > 0.5 ? 1.7 : 1, light(color, 0.55), 0.8);
  }));
  pen.outline(p, 1.1);
}

function silverMaple(pen: Pen, x: number, y: number, len: number, color: string): void {
  const poly: Pt[] = [];
  const lobes: Pt[] = [[-2.05, 0.46], [-1.0, 0.8], [0, 1], [1.0, 0.8], [2.05, 0.46]];
  for (let i = 0; i <= 200; i++) {
    const a = -2.7 + (i / 200) * 5.4;
    let q = 0.15;
    for (const [la, l] of lobes) q = Math.max(q, l * Math.max(0, 1 - Math.abs(a - la) / 0.46) ** 0.72);
    q *= 1 + 0.12 * Math.max(0, Math.sin(a * 17)) ** 2;
    poly.push([x + Math.sin(a) * q * len * 0.62, y - Math.cos(a) * q * len * 0.62]);
  }
  pen.ink([[x, y + len * 0.42], [x - 2, y + len * 0.2], [x, y]], 2.4, '#a85a4c', 1, false);
  pen.wash(poly, color, { shade: 0.22, edge: 0.35 });
  pen.detail(() => pen.clip(poly, () => { for (const [a, l] of lobes) pen.ink([[x, y], [x + Math.sin(a) * l * len * 0.3, y - Math.cos(a) * l * len * 0.3], [x + Math.sin(a) * l * len * 0.58, y - Math.cos(a) * l * len * 0.58]], 1.6, light(color, 0.6), 0.85); }));
  pen.outline(poly, 1.1);
}

function spray(pen: Pen, h: Habit, color: string): void {
  const x0 = 236;
  const y0 = 160;
  if (h.leaf === 'pine' || h.leaf === 'larch') {
    const twig = pen.curve([[x0, y0 + 14], [282, 106], [340, 44]]);
    pen.ink(twig, 5, INK, 0.85);
    pen.ink(twig, 3.6, '#9a7a5a', 1);
    for (let i = 2; i < twig.length; i += h.leaf === 'pine' ? 5 : 3) {
      const [x, y] = twig[i];
      const s = (i / (h.leaf === 'pine' ? 5 : 3)) % 2 < 1 ? -1 : 1;
      if (h.leaf === 'pine') for (const q of [-1, 1]) for (let k = 0; k < 5; k++) {
        const a = -0.86 + q * 0.85 + (k - 2) * 0.12;
        const l = 58;
        pen.ink(pen.curve([[x, y], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + 1], [x + Math.cos(a + 0.05) * l, y + Math.sin(a + 0.05) * l]]), 1.5, k % 2 ? color : dark(color, 0.25), 0.95);
      }
      else {
        const bx = x + s * 7;
        const by = y + 3;
        for (let k = 0; k < 16; k++) { const a = k * 0.393; pen.ink([[bx, by], [bx + Math.cos(a) * 8, by + Math.sin(a) * 7], [bx + Math.cos(a) * 16, by + Math.sin(a) * 14]], 1.4, k % 2 ? color : dark(color, 0.25), 0.95); }
        pen.dot(bx, by, 2.6, '#8a6a4a', 1);
      }
    }
    return;
  }
  const flat = h.leaf !== 'spruce';
  const shoot = (x: number, y: number, a: number, l: number, depth: number) => {
    const n = Math.round(l / (flat ? 3.4 : 2.6));
    const e: Pt = [x + Math.cos(a) * l, y + Math.sin(a) * l];
    pen.ink([[x, y], [(x + e[0]) / 2, (y + e[1]) / 2 + 2], e], 2.6 - depth * 0.6, '#8f6f52', 1);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const px = x + (e[0] - x) * t;
      const py = y + (e[1] - y) * t;
      const nl = (h.leaf === 'fir' ? 17 : h.leaf === 'hemlock' ? 10.5 * pen.range(0.65, 1.1) : 13) * (1 - t * 0.35);
      for (const s of flat ? [-1, 1] : [-1, 1, pen.jit(0.8)]) {
        const na = a + s * (h.leaf === 'fir' ? 1.15 : h.leaf === 'hemlock' ? 1.3 : 0.8 + pen.jit(0.25));
        pen.ink([[px, py], [px + Math.cos(na) * nl * 0.5, py + Math.sin(na) * nl * 0.5], [px + Math.cos(na) * nl, py + Math.sin(na) * nl]], flat ? 2.3 : 1.5, i % 3 ? color : i % 2 ? dark(color, 0.22) : light(color, 0.18), 0.95);
      }
      if (depth < 2 && i > 2 && i % (depth ? 8 : 6) === 0 && t < 0.86) shoot(px, py, a + ((i / 6) % 2 < 1 ? -0.72 : 0.72), l * (0.5 - t * 0.22), depth + 1);
    }
  };
  shoot(x0, y0 + 6, -0.72, 154, 0);
}

function barkPatch(pen: Pen, h: Habit): void {
  const c = h.barkColor;
  const p = pen.curve([[238, 196], [256, 190], [330, 188], [374, 194], [378, 236], [372, 276], [318, 280], [250, 278], [234, 270], [232, 230]], true);
  pen.wash(p, c, { shade: 0.25 });
  pen.detail(() => pen.clip(p, () => {
    switch (h.bark) {
      case 'papery':
      case 'gold':
        for (let i = 0; i < 24; i++) { const x = pen.range(234, 366); const y = pen.range(192, 278); pen.ink([[x, y], [x + 6, y + 0.6], [x + pen.range(9, 24), y]], pen.range(1, 2.8), h.bark === 'gold' ? '#6a4a24' : '#4a4038', 0.7); }
        for (const [x, y] of [[262, 214], [322, 232], [286, 256]] as Pt[]) {
          pen.ink(pen.curve([[x, y], [x + 20, y - 4], [x + 38, y + 3], [x + 33, y + 10], [x + 26, y + 5]]), 1.7, INK, 0.8);
          pen.blush(x + 20, y + 5, 21, 5, h.bark === 'gold' ? '#8a5a2c' : '#d0a080', 0.7);
        }
        break;
      case 'smooth':
        for (let i = 0; i < 12; i++) { const y = 194 + i * 7; pen.ink(pen.curve([[230, y], [290, y + pen.jit(3)], [380, y]]), 0.8, INK, 0.2); }
        for (let i = 0; i < 9; i++) pen.outline(pen.ellipse(pen.range(244, 368), pen.range(200, 270), 4, 2.4), 0.9, INK, 0.5);
        break;
      case 'scaly':
      case 'shaggy':
        for (let i = 0; i < (h.bark === 'shaggy' ? 62 : 92); i++) {
          const long = h.bark === 'shaggy';
          const y = 184 + (i / (long ? 62 : 92)) * 92;
          const x = pen.range(226, 372);
          const w = long ? pen.range(8, 14) : pen.range(9, 17);
          const l = long ? pen.range(26, 46) : pen.range(8, 15);
          const f = pen.curve([[x, y], [x + w, y + pen.jit(3)], [x + w + pen.jit(2), y + l * 0.7], [x + w * 0.5, y + l], [x + pen.jit(2), y + l * 0.75]], true);
          pen.wash(f, i % 3 ? c : i % 2 ? light(c, 0.14) : dark(c, 0.12), { shade: 0.4 });
          pen.ink(f.slice(Math.floor(f.length * 0.35), Math.floor(f.length * 0.9)), 1.2, INK, 0.75);
        }
        break;
      default:
        for (let k = 0; k < 10; k++) {
          const x = 236 + k * 15;
          pen.ink(pen.curve([[x, 186], [x + 5 + pen.jit(3), 214], [x - 3 + pen.jit(3), 244], [x + 4, 284]]), h.bark === 'furrowed' ? 4.2 : 2.6, dark(c, 0.6), 0.7);
          for (let j = 0; j < 4; j++) pen.ink([[x + 3, 200 + j * 20 + pen.jit(6)], [x + 9, 207 + j * 20], [x + 15, 204 + j * 20 + pen.jit(6)]], 1.7, dark(c, 0.6), 0.6);
        }
    }
  }));
  pen.outline(p, 1.1);
}

export function drawTree(pen: Pen, r: FloraRecord): void {
  const h = habitOf(r);
  // The silhouette of an unrecorded tree is its habit alone, centred.
  if (pen.flat) pen.g.translate(84, 0);
  habit(pen, r, h);
  if (pen.flat) return;
  const c = r.colors.leaf;
  if (h.leaf === 'silver_maple') silverMaple(pen, 304, 112, 150, c);
  else if (['pine', 'larch', 'hemlock', 'spruce', 'fir'].includes(h.leaf)) spray(pen, h, c);
  else broadLeaf(pen, h.leaf as LeafKind, h.leaf === 'maple' ? 302 : 268, h.leaf === 'maple' ? 156 : 164, h.leaf === 'maple' ? 0 : 0.5, 150, c);
  barkPatch(pen, h);
}
