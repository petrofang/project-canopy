/** Field sketches of flowering plants, shrubs, ferns and grasses, composed by growth form. */
import type { FloraRecord, PlantForm } from '../../../nature/types';
import { along, berries, flower, frame, frond, leaf, raceme, stem, type LeafOptions } from './botany';
import { INK, dark, light, mix, type P, type Pen, type Pt } from './pen';

const UP = -Math.PI / 2;
const G = 268;

const LEAF_DETAIL: Record<string, LeafOptions> = {
  hobblebush: { teeth: 16 },
  witch_hazel: { teeth: 7, width: 1.2 },
  beaked_hazelnut: { teeth: 14, width: 1.15 },
  speckled_alder: { teeth: 14, width: 1.2 },
  winterberry: { teeth: 11 },
  meadowsweet: { teeth: 14 },
  labrador_tea: { width: 1.25 },
  leatherleaf: { width: 0.75 },
  common_milkweed: { width: 0.85 },
  trout_lily: { mottle: '#6a4038', width: 1.5 },
  bluebead_lily: { width: 0.78, ribbed: true, gloss: true },
  pink_ladys_slipper: { width: 0.95, ribbed: true },
  joe_pye_weed: { teeth: 14, width: 1.2 },
  goldthread: { teeth: 5, gloss: true, width: 1.2 },
  robbins_cinquefoil: { teeth: 4, width: 1.2 },
  painted_trillium: { width: 0.95 },
  red_trillium: { width: 1.35 },
  starflower: { width: 1.1 },
  bunchberry: { ribbed: true },
  indian_cucumber_root: { ribbed: true, width: 1.25 },
  mountain_cranberry: { gloss: true, width: 1.1 },
};

const leafFor = (r: FloraRecord): LeafOptions => LEAF_DETAIL[r.id] ?? {};
const greens = (pen: Pen, c: string) => (pen.rand() < 0.5 ? c : pen.rand() < 0.5 ? dark(c, 0.1) : light(c, 0.12));

/* ---------- shrubs: a flowering or fruiting branch ---------- */

function shrub(pen: Pen, r: FloraRecord, tall: boolean): void {
  const wood = r.id === 'striped_maple' ? '#6f8a55' : '#86705a';
  const o = leafFor(r);
  const opposite = /hobblebush|lilac|striped_maple/.test(r.id);
  const len = r.leafShape === 'needle' ? 24 : tall ? 66 : 46;
  const main = stem(pen, tall ? [[60, 284], [120, 220], [186, 150], [250, 100], [318, 62]] : [[168, 290], [180, 220], [196, 150], [206, 96]], tall ? 6 : 4.5, wood);
  const sides: Array<{ c: Pt[]; w: number }> = [];
  const fork = (t: number, a: number, l: number) => {
    const { p } = along(main, t);
    const c = stem(pen, [p, [p[0] + Math.cos(a) * l * 0.5, p[1] + Math.sin(a) * l * 0.5 + 4], [p[0] + Math.cos(a) * l, p[1] + Math.sin(a) * l]], 3, wood);
    sides.push({ c, w: 3 });
  };
  if (tall) {
    fork(0.36, -1.75, 96);
    fork(0.52, 0.12, 110);
  } else {
    fork(0.22, -2.15, 128);
    fork(0.3, -0.95, 130);
    fork(0.52, -2.25, 84);
    fork(0.56, -0.8, 84);
  }
  const twigs = [main, ...sides.map((s) => s.c)];

  if (r.leafShape === 'three_lobed') {
    // Goose-foot leaves, broad and drawn few.
    for (const [x, y, a, s] of [[186, 152, -2.3, 92], [250, 100, 0.55, 100], [128, 214, -2.9, 74]] as Array<[number, number, number, number]>) gooseFoot(pen, [x, y], a, s, r.colors.leaf);
    const { p } = along(main, 0.97);
    for (let i = 0; i < 8; i++) flower(pen, p[0] + 6 + Math.sin(i) * 5, p[1] + 6 + i * 11, 10, 'bell', r.colors.flower ?? '#c9c66a', 5);
    return;
  }
  for (const [k, c] of twigs.entries()) {
    const step = r.leafShape === 'needle' ? 0.075 : opposite ? 0.36 : tall ? 0.21 : 0.13;
    let side = 1;
    for (let t = k ? 0.22 : 0.34; t <= 1.001; t += step) {
      const { p, a } = along(c, t);
      const shrink = r.id === 'leatherleaf' ? 1.15 - t * 0.55 : 0.8 + 0.25 * Math.sin(t * 3);
      const put = (s: number) => {
        const la = a + s * ((opposite ? 1.05 : 0.85) + pen.jit(0.2));
        const stalk = tall ? 7 : 3;
        const b: Pt = [p[0] + Math.cos(la) * stalk, p[1] + Math.sin(la) * stalk];
        pen.ink([p, b], 1.8, dark(r.colors.leaf, 0.2), 0.9);
        leaf(pen, b, la, len * shrink * pen.range(0.85, 1.1), r.leafShape, greens(pen, r.colors.leaf), o);
      };
      if (r.leafShape === 'needle') [-1.3, -0.5, 0.5, 1.3].forEach(put);
      else if (opposite) [-1, 1].forEach(put);
      else put((side = -side));
    }
  }
  const tips = twigs.map((c) => c[c.length - 1]);
  const color = r.colors.flower;
  const fruit = r.colors.fruit;
  switch (r.id) {
    case 'beaked_hazelnut': {
      const { p } = along(main, 0.62);
      for (const d of [-14, 14]) {
        pen.shape([[p[0] + d, p[1] + 4], [p[0] + d + 11, p[1] + 16], [p[0] + d + 7, p[1] + 32], [p[0] + d + 3, p[1] + 58, 1], [p[0] + d - 3, p[1] + 56, 1], [p[0] + d - 7, p[1] + 32], [p[0] + d - 11, p[1] + 16]], fruit ?? '#8fa05a', { line: 1.1 });
      }
      break;
    }
    case 'witch_hazel':
      for (const t of [0.3, 0.55, 0.8]) {
        const { p } = along(main, t);
        for (let i = 0; i < 8; i++) {
          const a = i * 0.8;
          pen.ink(pen.curve([p, [p[0] + Math.cos(a) * 9, p[1] + Math.sin(a) * 9 + 3], [p[0] + Math.cos(a) * 17, p[1] + Math.sin(a) * 17 - 2], [p[0] + Math.cos(a) * 24, p[1] + Math.sin(a) * 24 + 3]]), 3, color ?? '#d9bf3f', 1, false);
        }
        pen.dot(p[0], p[1], 5, '#8a4a32', 1);
      }
      break;
    case 'speckled_alder':
      for (const [x, y] of [[300, 80], [312, 84], [324, 82]] as Pt[]) for (let i = 0; i < 9; i++) pen.shape(pen.ellipse(x + Math.sin(i) * 1.5, y + i * 7, 5, 4.6, 0, 9), color ?? '#8c5a3a', { line: 0.6 });
      for (const [x, y] of [[196, 160], [208, 170]] as Pt[]) { const cone = pen.shape(pen.ellipse(x, y, 8, 11), fruit ?? '#4a3a2c', { line: 1 }); pen.hatch(cone, 0.7, 4, 0.5, '#e6d8bc'); }
      break;
    case 'winterberry':
    case 'common_juniper':
      for (const c of twigs) for (const t of [0.42, 0.56, 0.7, 0.84]) { const { p } = along(c, t); berries(pen, [[p[0] + 7, p[1] + 5], [p[0] - 5, p[1] + 9]], 5.4, fruit ?? '#4a5570'); }
      break;
    case 'lowbush_blueberry':
      for (const tip of tips.slice(1)) berries(pen, [[tip[0] - 8, tip[1] + 14], [tip[0] + 6, tip[1] + 18], [tip[0], tip[1] + 26]], 7, fruit ?? '#4a5a86');
      break;
    case 'leatherleaf':
      for (const c of [main, ...sides.map((s) => s.c)]) for (let t = 0.5; t < 1; t += 0.11) { const { p } = along(c, t); flower(pen, p[0] + 2, p[1] + 4, 13, 'bell', color ?? '#f1eee3', 5); }
      break;
    default:
      if (!color) break;
      if (r.flowerShape === 'spike') for (const tip of tips) raceme(pen, [tip[0], tip[1] + 8], UP, 56, color, 17, 8);
      else if (r.id === 'common_lilac') for (const tip of [tips[0], tips[1]]) { for (let row = 0; row < 7; row++) for (let i = 0; i < 6 - row * 0.7; i++) flower(pen, tip[0] + (i - (5 - row * 0.7) / 2) * 11 + pen.jit(3), tip[1] + 14 - row * 11, 6.4, 'cross', greens(pen, color), 4); }
      else if (r.id === 'hobblebush') {
        const [x, y] = tips[0];
        flower(pen, x - 4, y + 4, 26, 'cluster', mix(color, '#b9c08a', 0.35), 5);
        for (let i = 0; i < 9; i++) flower(pen, x - 4 + Math.cos(i * 0.7) * 36, y + 4 + Math.sin(i * 0.7) * 25, 12, 'star', color, 5, { petal: 0.5 });
      } else if (r.id === 'sheep_laurel') for (const c of twigs) { const { p } = along(c, 0.72); for (let i = 0; i < 6; i++) flower(pen, p[0] + Math.cos(i * 1.05) * 14, p[1] + Math.sin(i * 1.05) * 9, 8.5, 'star', color, 5, { petal: 0.52, center: light(color, 0.6) }); }
      else for (const tip of tips.slice(0, tall ? 2 : 5)) flower(pen, tip[0], tip[1] - 2, tall ? 26 : 21, r.flowerShape, color, r.petals);
  }
}

function gooseFoot(pen: Pen, base: Pt, a: number, s: number, color: string): void {
  const b: Pt = [base[0] + Math.cos(a) * 16, base[1] + Math.sin(a) * 16];
  pen.ink([base, b], 2.6, '#8a5a44', 1);
  const f = frame(b, a, s);
  const half: P[] = [[0, 0.02], [-0.03, 0.2], [0.12, 0.36], [0.4, 0.43], [0.72, 0.5, 1], [0.64, 0.3], [0.72, 0.17], [1, 0, 1]];
  const poly = pen.curve([...half, ...half.slice(1, -1).reverse().map(([x, y, c]) => (c ? [x, -y, c] : [x, -y]) as P)], true).map(([x, y]) => f(x, y));
  pen.wash(poly, color, { shade: 0.2 });
  pen.detail(() => pen.clip(poly, () => {
    for (const e of [[0.98, 0], [0.7, 0.48], [0.7, -0.48]] as Pt[]) {
      pen.ink([f(0, 0), f(e[0] / 2, e[1] / 2), f(e[0], e[1])], 1.4, light(color, 0.45), 0.85);
      for (let i = 1; i < 6; i++) pen.ink([f((e[0] * i) / 7, (e[1] * i) / 7), f((e[0] * i) / 7 + 0.12, (e[1] * i) / 7 + 0.1), f((e[0] * i) / 7 + 0.2, (e[1] * i) / 7 + 0.2)], 0.7, light(color, 0.4), 0.5);
    }
  }));
  pen.outline(poly, 1.2);
}

/* ---------- herbs ---------- */

interface Rosette {
  leaves: number;
  len: number;
  /** Stalk length below each blade. */
  stalk: number;
  /** Fan half-angle from vertical. */
  fan: number;
  scapes: Array<{ x: number; h: number; heads: number; size: number; arch?: boolean }>;
}

const ROSETTE: Record<string, Rosette> = {
  trout_lily: { leaves: 2, len: 150, stalk: 8, fan: 0.75, scapes: [{ x: 6, h: 176, heads: 1, size: 40, arch: true }] },
  bloodroot: { leaves: 1, len: 128, stalk: 66, fan: -0.42, scapes: [{ x: 44, h: 176, heads: 1, size: 40 }] },
  dutchmans_breeches: { leaves: 3, len: 128, stalk: 26, fan: 0.85, scapes: [{ x: 40, h: 206, heads: 7, size: 24, arch: true }] },
  wild_ginger: { leaves: 2, len: 116, stalk: 96, fan: 0.6, scapes: [{ x: 0, h: 16, heads: 1, size: 34 }] },
  bluebead_lily: { leaves: 4, len: 156, stalk: 4, fan: 0.95, scapes: [{ x: 6, h: 200, heads: 5, size: 25 }] },
  pink_ladys_slipper: { leaves: 2, len: 150, stalk: 4, fan: 0.98, scapes: [{ x: 4, h: 196, heads: 1, size: 48, arch: true }] },
  round_leaved_sundew: { leaves: 9, len: 40, stalk: 62, fan: 1.32, scapes: [{ x: 10, h: 206, heads: 6, size: 9, arch: true }] },
  marsh_marigold: { leaves: 7, len: 66, stalk: 82, fan: 1.05, scapes: [{ x: -34, h: 190, heads: 1, size: 25 }, { x: 34, h: 206, heads: 1, size: 26 }, { x: 78, h: 150, heads: 1, size: 23 }, { x: -78, h: 146, heads: 1, size: 22 }] },
  swamp_violet: { leaves: 6, len: 66, stalk: 78, fan: 1, scapes: [{ x: -22, h: 206, heads: 1, size: 21, arch: true }, { x: 40, h: 190, heads: 1, size: 21, arch: true }] },
};
const DEFAULT_ROSETTE: Rosette = { leaves: 6, len: 84, stalk: 30, fan: 1.1, scapes: [{ x: 4, h: 196, heads: 1, size: 28 }] };

function rosette(pen: Pen, r: FloraRecord): void {
  const h = ROSETTE[r.id] ?? DEFAULT_ROSETTE;
  const o = leafFor(r);
  const color = r.colors.flower ?? '#e6dcc8';
  pen.ground(G, 120, 280);
  const petiole = r.id === 'round_leaved_sundew' ? '#a86a50' : dark(mix(r.colors.leaf, '#8a7a4c', 0.3), 0.05);
  // Outer leaves lie behind; the middle ones come last.
  const order = Array.from({ length: h.leaves }, (_, i) => (h.leaves === 1 ? 1 : (i / (h.leaves - 1)) * 2 - 1)).sort((a, b) => Math.abs(b) - Math.abs(a));
  const drawLeaf = (u: number) => {
    const a = UP + u * h.fan + pen.jit(0.05);
    const base: Pt = [200 + u * 6, G];
    const tip: Pt = [base[0] + Math.cos(a) * h.stalk, base[1] + Math.sin(a) * h.stalk];
    const c = stem(pen, [base, [(base[0] + tip[0]) / 2 - u * 5, (base[1] + tip[1]) / 2], tip], 2.6, petiole);
    const out = along(c, 1).a;
    const hang = h.stalk > 60 && r.leafShape !== 'frond' ? out + u * 0.7 : out + u * 0.15;
    if (r.leafShape === 'frond') frond(pen, tip, hang, h.len, r.colors.leaf, { pairs: 9, width: 0.42, lacy: true, stalk: 0.05, bend: u * 0.5 });
    else leaf(pen, tip, hang, h.len * pen.range(0.92, 1.06), r.id === 'bluebead_lily' ? 'oval' : r.leafShape, greens(pen, r.colors.leaf), { ...o, tilt: h.stalk > 60 ? 0.78 : 1 });
    if (r.id === 'round_leaved_sundew') {
      const f = frame(tip, hang, h.len);
      for (let i = 0; i < 26; i++) {
        const b = i * 0.2417 * 2;
        const q: Pt = f(0.5 + Math.cos(b) * 0.5, Math.sin(b) * 0.42);
        const e: Pt = f(0.5 + Math.cos(b) * 0.8, Math.sin(b) * 0.7);
        pen.ink([q, [(q[0] + e[0]) / 2, (q[1] + e[1]) / 2], e], 0.9, '#a8382f', 0.95);
        pen.dot(e[0], e[1], 1.7, '#c2453a', 1);
      }
    }
  };
  order.forEach(drawLeaf);
  for (const s of h.scapes) {
    const base: Pt = [200 + s.x * 0.12, G];
    const lean = s.x * 0.7;
    const top: Pt = [200 + s.x + lean * 0.2, G - s.h];
    const pts: P[] = s.arch
      ? [base, [200 + s.x * 0.5, G - s.h * 0.6], [200 + s.x * 0.9, G - s.h * 0.94], [top[0] + 16, G - s.h - 4], [top[0] + 28, G - s.h + 12]]
      : [base, [200 + s.x * 0.55, G - s.h * 0.55], top];
    const c = stem(pen, pts, 2.4, r.id === 'round_leaved_sundew' ? '#a86a50' : mix(r.colors.leaf, '#8a6a4c', 0.35));
    const end = c[c.length - 1];
    if (r.id === 'trout_lily') troutBell(pen, end, s.size, color);
    else if (r.id === 'dutchmans_breeches') {
      for (let i = 0; i < s.heads; i++) {
        const { p } = along(c, 0.62 + i * 0.062);
        breeches(pen, [p[0] + 3, p[1] + 5], s.size * (1 - i * 0.05), color);
      }
    } else if (r.id === 'wild_ginger') gingerCup(pen, [222, G - 14], s.size, color);
    else if (r.id === 'swamp_violet') violet(pen, end, s.size, color);
    else if (s.heads > 1) {
      for (let i = 0; i < s.heads; i++) {
        const a = -2.7 + (i / (s.heads - 1)) * 2.4;
        if (r.id === 'round_leaved_sundew') {
          const { p } = along(c, 0.72 + i * 0.05);
          flower(pen, p[0], p[1] - 4, i < 3 ? s.size : s.size * 0.5, 'star', color, 5);
        } else {
          const e: Pt = [end[0] + Math.cos(a) * 26, end[1] + Math.sin(a) * 14 + 4];
          pen.ink(pen.curve([end, [(end[0] + e[0]) / 2, end[1] - 10], e]), 1.8, dark(r.colors.leaf, 0.1), 1);
          flower(pen, e[0], e[1], s.size, r.flowerShape, color, r.petals, { hang: Math.PI / 2 - Math.cos(a) * 0.5 });
        }
      }
      if (r.colors.fruit && r.id === 'bluebead_lily') {
        stem(pen, [[204, G], [262, 190], [292, 118]], 2.2, r.colors.leaf);
        for (const [x, y] of [[282, 104], [304, 104], [294, 90]] as Pt[]) pen.ink([[292, 118], [x, y + 5]], 1.4, dark(r.colors.leaf, 0.1), 1);
        berries(pen, [[282, 102], [304, 102], [294, 88]], 8, r.colors.fruit);
      }
    } else flower(pen, end[0], end[1], s.size, r.flowerShape, color, r.petals, { tilt: 0.72, center: r.id === 'bloodroot' ? '#d8a83a' : undefined, petal: r.id === 'marsh_marigold' ? 0.46 : undefined });
  }
}

function troutBell(pen: Pen, [x, y]: Pt, s: number, color: string): void {
  for (const a of [2.7, 0.5, 2.15, 1.0, -2.95, -0.2]) {
    const tip: Pt = [x + Math.cos(a) * s * 0.95, y + Math.sin(a) * s * 0.55 - (Math.abs(Math.cos(a)) > 0.7 ? s * 0.22 : 0) + s * 0.3];
    const ang = Math.atan2(tip[1] - y - 6, tip[0] - x);
    leaf(pen, [x, y + 4], ang, Math.hypot(tip[0] - x, tip[1] - y - 4), 'lance', a > 1.2 && a < 2.4 ? dark(color, 0.12) : color, { width: 1.5, line: 0.95 });
  }
  for (const d of [-5, -2, 1, 4]) pen.ink([[x + d * 0.4, y + 6], [x + d, y + s * 0.5], [x + d * 1.5, y + s * 0.92]], 2.6, '#8a4a2c', 0.95);
}

function breeches(pen: Pen, [x, y]: Pt, s: number, color: string): void {
  for (const k of [-1, 1]) pen.shape([[x, y + s * 0.95], [x + k * s * 0.2, y + s * 0.6], [x + k * s * 0.52, y + s * 0.02], [x + k * s * 0.42, y - s * 0.16], [x + k * s * 0.18, y], [x, y + s * 0.24]], color, { line: 0.95, shade: 0.2 });
  pen.shape([[x - s * 0.16, y + s * 0.86], [x + s * 0.16, y + s * 0.86], [x + s * 0.2, y + s * 1.1], [x, y + s * 1.02], [x - s * 0.2, y + s * 1.1]], '#d8b44a', { line: 0.8 });
}

function gingerCup(pen: Pen, [x, y]: Pt, s: number, color: string): void {
  for (const a of [-2.5, -0.6, 1.5]) leaf(pen, [x, y], a, s * 0.95, 'lance', color, { width: 2.1, line: 1 });
  pen.shape(pen.ellipse(x, y, s * 0.36, s * 0.32), dark(color, 0.1), { line: 1.1 });
  pen.detail(() => { pen.fill(pen.ellipse(x, y, s * 0.2, s * 0.17), '#2c1414', 0.9); pen.dot(x, y, 2.4, '#d8c8a0', 1); });
}

function violet(pen: Pen, [x, y]: Pt, s: number, color: string): void {
  for (const [a, l] of [[-2.2, 0.95], [-0.95, 0.95], [2.75, 0.9], [0.4, 0.9], [1.57, 1]] as Pt[]) leaf(pen, [x, y], a, s * l, 'oval', a === 1.57 ? light(color, 0.1) : color, { width: 1.35, line: 0.9 });
  pen.detail(() => { for (const d of [-3, 0, 3]) pen.ink([[x, y + 2], [x + d, y + s * 0.55]], 1, '#2f2a5a', 0.85); pen.blush(x, y, 5, 4, '#f3efdf', 1); });
}

function whorl(pen: Pen, r: FloraRecord): void {
  const trillium = r.flowerShape === 'trillium';
  const cucumber = r.id === 'indian_cucumber_root';
  const n = trillium ? 3 : r.id === 'bunchberry' ? 6 : 7;
  const y = trillium ? 158 : cucumber ? 176 : 188;
  const color = r.colors.flower ?? '#e8e2d2';
  pen.ground(G + 4, 130, 270);
  stem(pen, [[196, G + 6], [200, (G + y) / 2], [200, y]], 3.4, mix(r.colors.leaf, '#8a5a4a', 0.35));
  const ring = (cx: number, cy: number, count: number, len: number, phase: number) => {
    // An ellipse of leaves in perspective: far ones first, foreshortened toward and away from the eye.
    const at = Array.from({ length: count }, (_, i) => phase + (i / count) * Math.PI * 2).sort((a, b) => Math.sin(a) - Math.sin(b));
    for (const a of at) {
      const ex = Math.cos(a);
      const ey = Math.sin(a) * 0.46 + 0.05;
      const k = r.id === 'starflower' ? pen.range(0.62, 1.1) : 1;
      leaf(pen, [cx + ex * 4, cy + ey * 4], Math.atan2(ey, ex), len * Math.hypot(ex, ey) * k, r.leafShape, greens(pen, r.colors.leaf), { ...leafFor(r), width: (leafFor(r).width ?? 1) * (0.62 / Math.hypot(ex, ey) + 0.36) });
    }
  };
  ring(200, y, n, trillium ? 134 : 112, trillium ? 0.35 : 0.2);
  if (cucumber) {
    stem(pen, [[200, y], [202, 120], [203, 84]], 2.8, mix(r.colors.leaf, '#8a5a4a', 0.35));
    ring(203, 84, 3, 78, 0.5);
    for (const [dx, dy] of [[-24, 22], [2, 30], [26, 20]] as Pt[]) {
      pen.ink(pen.curve([[203, 84], [203 + dx * 0.8, 84 + dy * 0.3], [203 + dx, 84 + dy]]), 1.5, dark(r.colors.leaf, 0.1), 1);
      for (let i = 0; i < 6; i++) leaf(pen, [203 + dx, 84 + dy], -2.6 + i * 0.42, 12, 'lance', color, { width: 1.6, line: 0.7 });
      for (const d of [-7, 0, 7]) pen.ink(pen.curve([[203 + dx, 85 + dy], [203 + dx + d * 0.6, 94 + dy], [203 + dx + d * 1.4, 101 + dy]]), 1.6, '#8a3a34', 1);
    }
  } else if (trillium) {
    const nod = r.id === 'red_trillium';
    const e: Pt = nod ? [236, 106] : [206, 92];
    stem(pen, nod ? [[200, y], [208, 122], [226, 94], [236, 104]] : [[200, y], [202, 122], [206, 96]], 2.4, mix(r.colors.leaf, '#8a5a4a', 0.35));
    flower(pen, e[0], e[1], 54, 'trillium', color, 3, { tilt: nod ? 0.74 : 0.86, throat: r.id === 'painted_trillium' ? '#a83248' : undefined, center: nod ? '#5a2430' : '#d9a8a8' });
  } else if (r.id === 'bunchberry') {
    stem(pen, [[200, y], [201, 146], [201, 124]], 2.4, r.colors.leaf);
    flower(pen, 201, 116, 40, 'cross', color, 4, { tilt: 0.58, petal: 0.5, center: '#6a7a4a' });
    pen.detail(() => { for (let i = 0; i < 18; i++) pen.dot(201 + Math.cos(i * 2.4) * Math.sqrt(i) * 2.2, 115 + Math.sin(i * 2.4) * Math.sqrt(i) * 1.5, 1.7, i % 3 ? '#8a9a5c' : '#5a3a48', 1); });
    if (r.colors.fruit) {
      stem(pen, [[214, y], [270, 158], [288, 124]], 2, r.colors.leaf);
      berries(pen, [[279, 120], [292, 122], [285, 110], [298, 111], [288, 100]], 7, r.colors.fruit);
    }
  } else {
    for (const [dx, h] of [[-18, 92], [22, 104]] as Pt[]) {
      stem(pen, [[200, y], [200 + dx * 0.7, y - h * 0.55], [200 + dx, y - h]], 1.5, r.colors.leaf);
      flower(pen, 200 + dx, y - h, 27, 'star', color, r.petals ?? 7, { tilt: 0.78 });
    }
  }
}

function stalk(pen: Pen, r: FloraRecord): void {
  const color = r.colors.flower ?? '#d9d0bc';
  const green = r.colors.leaf;
  if (r.id === 'ghost_pipe') {
    pen.ground(G, 110, 290);
    pen.blush(200, G, 70, 14, '#6a5a44', 0.45);
    for (const [x, h, d] of [[152, 120, -1], [186, 178, -1], [214, 196, 1], [246, 142, 1], [172, 84, 1]] as Array<[number, number, number]>) {
      const c = pen.curve([[x, G + 2], [x + d * 4, G - h * 0.6], [x + d * 8, G - h], [x + d * 24, G - h - 10], [x + d * 33, G - h + 10]]);
      pen.ink(c, 11, INK, 0.85, false);
      pen.ink(c, 9, green, 1, false);
      pen.detail(() => pen.ink(c.map(([a, b]) => [a + 2, b] as Pt), 2, dark(green, 0.25), 0.4, false));
      for (let i = 1; i < 7; i++) { const { p } = along(c, i * 0.1); leaf(pen, [p[0] + (i % 2 ? 4 : -4), p[1]], UP + (i % 2 ? 0.4 : -0.4), 15, 'scale', light(green, 0.1), { line: 0.7 }); }
      flower(pen, x + d * 33, G - h + 6, 30, 'bell', color, 5, { hang: Math.PI / 2 - d * 0.1 });
    }
    return;
  }
  if (r.id === 'jack_in_the_pulpit') {
    pen.ground(G, 130, 280);
    stem(pen, [[196, G], [168, 170], [148, 96]], 5, mix(green, '#7a5a5a', 0.3));
    leaf(pen, [148, 96], -2.5, 92, 'oval', green, { width: 0.95 });
    leaf(pen, [148, 96], 0.12, 92, 'oval', green, { width: 0.95 });
    leaf(pen, [148, 96], UP - 0.15, 88, 'oval', green, { width: 0.95 });
    stem(pen, [[204, G], [220, 226], [230, 200]], 5, mix(green, '#7a5a5a', 0.3));
    pen.shape([[236, 116], [243, 118], [246, 170], [238, 190], [230, 170]], '#c8cf9a', { line: 1.1 });
    const tube = pen.shape([[206, 138], [222, 146], [246, 146], [264, 136], [256, 170], [240, 202], [228, 204], [214, 174]], color, { line: 1.3 });
    pen.detail(() => pen.clip(tube, () => { for (let i = 0; i < 6; i++) pen.ink(pen.curve([[208 + i * 10, 136], [216 + i * 7, 170], [228 + i * 2, 204]]), 3, i % 2 ? '#5a2c34' : '#dfe4bc', 0.75, false); }));
    const hood = pen.shape([[262, 138], [268, 108], [252, 84], [222, 78], [190, 92], [174, 104, 1], [206, 106], [232, 112], [244, 126]], color, { line: 1.3 });
    pen.detail(() => pen.clip(hood, () => { for (let i = 0; i < 6; i++) pen.ink(pen.curve([[262 - i * 2, 138], [254 - i * 5, 98 + i * 3], [184 + i * 3, 98 + i * 2]]), 2, i % 2 ? '#5a2c34' : '#dfe4bc', 0.65); }));
    if (r.colors.fruit) { stem(pen, [[210, G], [296, 240], [318, 208]], 3.4, green); for (let row = 0; row < 5; row++) berries(pen, [-1, 0, 1].slice(row > 3 ? 1 : 0).map((k) => [318 + k * 8 + (row % 2) * 3, 204 - row * 9] as Pt), 5.6, r.colors.fruit); }
    return;
  }
  if (r.id === 'spring_beauty') {
    pen.ground(G, 130, 270);
    for (const [x, d, h] of [[178, -1, 178], [214, 1, 200]] as Array<[number, number, number]>) {
      const c = stem(pen, [[x, G], [x + d * 6, G - h * 0.5], [x + d * 26, G - h]], 2.4, mix(green, '#a86a5c', 0.4));
      const { p } = along(c, 0.48);
      leaf(pen, p, -2.55, 96, 'lance', green, { width: 1.5 });
      leaf(pen, p, -0.6, 96, 'lance', light(green, 0.08), { width: 1.5 });
      for (let i = 0; i < 4; i++) {
        const e: Pt = [x + d * (10 + i * 13), G - h + 16 - Math.sin(i * 1.2) * 20 + i * 5];
        pen.ink(pen.curve([along(c, 0.86).p, [(along(c, 0.86).p[0] + e[0]) / 2, e[1] - 4], e]), 1.4, '#a86a5c', 1);
        flower(pen, e[0], e[1], i > 2 ? 9 : 17, 'star', color, 5, { petal: 0.44, center: '#d8c86a' });
        pen.detail(() => { for (let k = 0; k < 15; k++) { const a = UP + k * 0.419; pen.ink([[e[0] + Math.cos(a) * 5, e[1] + Math.sin(a) * 4], [e[0] + Math.cos(a) * 14, e[1] + Math.sin(a) * 11.4]], 0.6, '#b0506a', 0.7); } });
      }
    }
    return;
  }
  // Upright leafy stems with the flowers on top.
  pen.ground(G + 8, 130, 270);
  const opposite = /milkweed/.test(r.id);
  const whorled = r.id === 'joe_pye_weed';
  const compound = r.id === 'blue_cohosh';
  const top = r.flowerShape === 'spike' ? (r.id === 'canada_goldenrod' ? 104 : 142) : 88;
  const stemColor = whorled ? '#7a4a5c' : mix(green, '#8a7a4c', 0.25);
  const c = stem(pen, [[196, G + 8], [202, 200], [200, 140], [203, top]], 4.2, stemColor);
  if (compound) {
    for (const [t, d] of [[0.52, -1], [0.62, 1]] as Pt[]) {
      const { p } = along(c, t);
      for (const [a, l] of [[0.1, 86], [-0.62, 92], [-1.2, 78]] as Pt[]) {
        const e: Pt = [p[0] + d * Math.cos(a) * l * 0.6, p[1] + Math.sin(a) * l * 0.6];
        stem(pen, [p, e], 1.6, stemColor);
        leaf(pen, e, d > 0 ? a : Math.PI - a, l * 0.86, 'three_lobed', greens(pen, green), { width: 1.3 });
      }
    }
  } else {
    const rows = whorled ? 4 : opposite ? 5 : 11;
    for (let i = 0; i < rows; i++) {
      const t = 0.1 + (i / rows) * 0.78;
      const { p } = along(c, t);
      const l = (whorled ? 92 : opposite ? 88 : 84) * (1.05 - t * 0.55);
      const sides = whorled ? [-1, 1, -0.45, 0.45] : opposite ? [-1, 1] : [i % 2 ? 1 : -1];
      for (const s of sides) {
        const droop = -0.42 + t * -0.3 + (Math.abs(s) < 1 ? 0.75 : 0);
        leaf(pen, p, s > 0 ? droop : Math.PI - droop, l * (Math.abs(s) < 1 ? 0.7 : 1), r.leafShape, greens(pen, green), leafFor(r));
      }
    }
  }
  const [tx, ty] = c[c.length - 1];
  if (r.id === 'canada_goldenrod') {
    for (let i = 0; i < 9; i++) {
      const s = i % 2 ? 1 : -1;
      const { p } = along(c, 0.8 + i * 0.024);
      const l = 66 - i * 5;
      const plume = pen.curve([[p[0], p[1] - 4], [p[0] + s * l * 0.5, p[1] - 28], [p[0] + s * l, p[1] - 22], [p[0] + s * l * 1.2, p[1] - 6]]);
      pen.ink(plume, 1.6, stemColor, 1);
      for (let k = 2; k < plume.length; k += 2) for (let q = 0; q < 2; q++) { const [x, y] = plume[k]; const b = pen.ellipse(x + pen.jit(3), y - 4 + pen.jit(3.5), 3.8, 3.4, 0, 8); pen.fill(b, q ? color : dark(color, 0.18), 1); pen.outline(b, 0.45, INK, 0.45); }
    }
  } else if (r.id === 'cardinal_flower') {
    raceme(pen, [tx, ty + 40], UP, 148, dark(color, 0.1), 7, 13);
    for (let i = 0; i < 10; i++) {
      const s = i % 2 ? 1 : -1;
      const y = ty + 34 - i * 11;
      const x = tx + s * (22 - i * 0.9);
      pen.ink(pen.curve([[tx, y + 6], [tx + s * 10, y - 1], [x, y]]), 3.6, color, 1);
      for (const a of [-1.9, -1.2]) leaf(pen, [x, y], s > 0 ? a + 0.5 : Math.PI - a - 0.5, 12, 'lance', color, { line: 0.6, width: 1.1 });
      for (const a of [0.2, 0.8, 1.4]) leaf(pen, [x, y], s > 0 ? a : Math.PI - a, 15, 'lance', color, { line: 0.65, width: 1.9 });
    }
  } else if (r.flowerShape === 'daisy') {
    for (const [dx, dy, s] of [[-50, 26, 25], [48, 20, 26], [-24, -14, 26], [28, -20, 25], [2, 16, 29]] as Array<[number, number, number]>) {
      stem(pen, [[tx, ty + 44], [tx + dx * 0.6, ty + 26 + dy * 0.4], [tx + dx, ty + dy]], 2.2, stemColor);
      flower(pen, tx + dx, ty + dy, s, 'daisy', color, null, { tilt: 0.8 });
    }
  } else if (whorled) {
    for (const [dx, dy] of [[-52, 8], [52, 8], [-28, -6], [28, -6], [0, -12], [0, 8]] as Pt[]) {
      stem(pen, [[tx, ty + 36], [tx + dx * 0.7, ty + 18], [tx + dx, ty + dy + 8]], 1.8, stemColor);
      flower(pen, tx + dx, ty + dy - 2, 24, 'cluster', color, null, { center: light(color, 0.4) });
    }
  } else if (compound) {
    for (let i = 0; i < 9; i++) flower(pen, tx + Math.cos(i * 0.9) * (12 + i * 2), ty - 6 + Math.sin(i * 0.9) * 15, 8, 'star', color, 6);
    if (r.colors.fruit) { stem(pen, [[tx, ty + 30], [250, 84], [272, 62]], 2, stemColor); berries(pen, [[266, 56], [280, 60], [272, 46], [286, 48]], 7, r.colors.fruit); }
  } else if (opposite) {
    flower(pen, tx, ty - 8, 36, 'umbel', color, 5, { center: light(color, 0.6) });
    const { p } = along(c, 0.78);
    stem(pen, [p, [p[0] + 22, p[1] - 14]], 2, stemColor);
    flower(pen, p[0] + 26, p[1] - 28, 23, 'umbel', light(color, 0.1), 5, { center: light(color, 0.6) });
  } else if (r.flowerShape === 'spike') raceme(pen, [tx, ty + 20], UP, 96, color, 15, 10);
  else flower(pen, tx, ty - 6, 34, r.flowerShape, color, r.petals);
}

function creeper(pen: Pen, r: FloraRecord): void {
  const color = r.colors.flower ?? '#eee6d6';
  const green = r.colors.leaf;
  const o = leafFor(r);
  const y0 = 232;
  pen.ground(y0 + 6, 40, 360);
  const paired = /partridge|twinflower/.test(r.id);
  if (paired || r.id === 'mountain_cranberry') {
    const runners = [[[36, y0 - 6], [130, y0 + 4], [220, y0 - 12], [364, y0 - 2]], [[90, y0 + 26], [190, y0 + 18], [300, y0 + 28]]] as P[][];
    for (const run of runners) {
      const c = stem(pen, run, 2.4, '#8a6a4c');
      for (let t = 0.04; t < 1; t += paired ? 0.105 : 0.06) {
        const { p } = along(c, t);
        if (paired) for (const s of [-1, 1]) leaf(pen, p, s > 0 ? -0.35 + pen.jit(0.3) : Math.PI + 0.35 + pen.jit(0.3), 25, 'round', greens(pen, green), { gloss: true, width: 0.8 });
        else if (Math.round(t * 100) % 12 < 6) {
          const up = stem(pen, [p, [p[0] + 5, p[1] - 26], [p[0] + 3, p[1] - 50 + pen.jit(8)]], 1.8, '#8a6a4c');
          for (let k = 1; k <= 7; k++) { const q = along(up, k / 7); leaf(pen, q.p, UP + (k % 2 ? 0.95 : -0.95), 20, 'oval', greens(pen, green), o); }
        }
      }
    }
    if (r.id === 'twinflower') for (const [x, h] of [[120, 118], [214, 142], [296, 112]] as Pt[]) {
      stem(pen, [[x, y0], [x + 3, y0 - h * 0.7], [x, y0 - h]], 1.4, '#a07a5c');
      for (const s of [-1, 1]) { pen.ink(pen.curve([[x, y0 - h], [x + s * 10, y0 - h - 10], [x + s * 18, y0 - h - 2]]), 1.4, '#a07a5c', 1); flower(pen, x + s * 18, y0 - h - 2, 30, 'bell', color, 5, { hang: Math.PI / 2 - s * 0.18 }); }
    } else if (r.id === 'partridgeberry') {
      for (const x of [136, 256]) for (const s of [-1, 1]) { pen.ink([[x, y0 - 4], [x + s * 5, y0 - 22]], 4, light(color, 0.1), 1); flower(pen, x + s * 8, y0 - 30, 13, 'cross', color, 4, { petal: 0.34 }); }
      berries(pen, [[196, y0 - 16], [322, y0 - 12], [70, y0 - 12]], 9, r.colors.fruit ?? '#b5352f');
    } else {
      for (const x of [118, 250]) for (const d of [-7, 4, 14]) flower(pen, x + d, y0 - 62 + Math.abs(d), 13, 'bell', color, 4);
      berries(pen, [[176, y0 - 50], [186, y0 - 40], [172, y0 - 36], [318, y0 - 46], [328, y0 - 38]], 7, r.colors.fruit ?? '#a62f2f');
    }
    return;
  }
  // Upright shoots from a hidden runner: goldthread, mayflower, wood sorrel.
  const runner = r.id === 'goldthread' ? '#d2a62e' : '#b09a70';
  stem(pen, [[70, y0 + 24], [150, y0 + 18], [240, y0 + 28], [336, y0 + 20]], 2.2, runner);
  for (const x of [96, 150, 204, 258, 308]) pen.ink([[x, y0 + 22], [x + 3, y0 + 33], [x - 2, y0 + 44]], 1.2, runner, 0.9);
  const shoots: Array<[number, number, number]> = [[88, 58, -0.35], [132, 84, -0.12], [178, 60, 0.12], [226, 88, -0.1], [270, 64, 0.2], [312, 80, 0.3]];
  for (const [i, [x, h, lean]] of shoots.entries()) {
    const tip: Pt = [x + lean * h, y0 + 14 - h];
    stem(pen, [[x, y0 + 22], [x + lean * h * 0.3, y0 - h * 0.4], tip], 1.8, mix(green, '#8a5a4a', 0.25));
    if (r.id === 'wood_sorrel') for (const a of [-2.8, UP, -0.34]) leaf(pen, [tip[0] + Math.cos(a) * 30, tip[1] + Math.sin(a) * 24], a + Math.PI, a === UP ? 25 : 31, 'heart', greens(pen, green), { width: 1.2 });
    else if (r.leafShape === 'three_lobed') leaf(pen, tip, UP + lean, 56, 'three_lobed', greens(pen, green), { ...o, width: 1.35 });
    else {
      leaf(pen, tip, UP + lean + (i % 2 ? 0.7 : -0.7), 64, r.leafShape, greens(pen, green), { ...o, ribbed: true });
      if (i % 2) leaf(pen, [tip[0], tip[1] - 16], UP - 0.8, 52, r.leafShape, greens(pen, green), { ...o, ribbed: true });
    }
  }
  if (r.flowerShape === 'spike') for (const x of [126, 220, 334]) { stem(pen, [[x, y0 - 40], [x + 4, y0 - 98]], 1.8, green); raceme(pen, [x + 4, y0 - 96], UP, 62, color, 9, 8); }
  else for (const [x, h] of [[158, 156], [244, 170], [292, 136]] as Pt[]) {
    stem(pen, [[x, y0 + 20], [x + 3, y0 - h * 0.5], [x, y0 + 14 - h]], 1.5, mix(green, '#8a5a4a', 0.35));
    flower(pen, x, y0 + 12 - h, 22, 'star', color, r.petals ?? 5, { petal: r.id === 'wood_sorrel' ? 0.46 : undefined });
    if (r.id === 'wood_sorrel') pen.detail(() => { for (let k = 0; k < 15; k++) { const a = UP + k * 0.419; pen.ink([[x + Math.cos(a) * 6, y0 + 12 - h + Math.sin(a) * 5], [x + Math.cos(a) * 18, y0 + 12 - h + Math.sin(a) * 14.6]], 0.7, '#b05a86', 0.75); } });
  }
}

function pitcher(pen: Pen, r: FloraRecord): void {
  const c0 = r.colors.leaf;
  pen.ground(G, 80, 320);
  pen.blush(200, G + 4, 130, 14, '#a3ad68', 0.65);
  stem(pen, [[204, G], [210, 150], [206, 54], [226, 40], [240, 54]], 4, '#8a5a4a');
  for (const a of [2.7, 2.1, 1.0, 0.4, 1.55]) leaf(pen, [240, 56], a, 38, 'oval', r.colors.flower ?? '#7d2f3c', { width: 1.25 });
  pen.shape([[222, 78], [240, 72], [258, 78], [252, 88], [228, 88]], '#a8a060', { line: 1 });
  for (const [x, lean, s] of [[126, -46, 0.92], [286, 50, 0.95], [164, -20, 1.06], [246, 22, 1.08], [204, -4, 0.9]] as Array<[number, number, number]>) {
    const bx = 200 + (x - 200) * 0.3;
    const d = Math.sign(lean) || 1;
    const top = G - 112 * s;
    const jug = pen.shape([[bx, G + 2], [bx + lean * 0.4 - 9, G - 26], [x + lean * 0.5 - 24 * s, G - 66 * s], [x + lean * 0.5 - 17 * s, top + 4], [x + lean * 0.5 + 17 * s, top + 4], [x + lean * 0.5 + 24 * s, G - 62 * s], [bx + lean * 0.4 + 9, G - 22]], c0, { line: 1.3, shade: 0.35 });
    pen.detail(() => pen.clip(jug, () => {
      pen.blush(x + lean * 0.5, G - 50, 26, 40, '#7d9050', 0.5);
      for (let i = 0; i < 7; i++) pen.ink(pen.curve([[bx + (i - 3) * 2, G], [x + lean * 0.5 + (i - 3) * 8, G - 60 * s], [x + lean * 0.5 + (i - 3) * 6, top]]), 1.3, '#8a2434', 0.6);
    }));
    const cx = x + lean * 0.5;
    const lip = pen.shape([[cx - 17 * s, top + 4], [cx - 27 * s, top - 14], [cx - 18 * s + d * 4, top - 34 * s], [cx + d * 5, top - 28 * s], [cx + 19 * s + d * 4, top - 34 * s], [cx + 27 * s, top - 14], [cx + 17 * s, top + 4]], mix(c0, '#a84a4a', 0.3), { line: 1.2 });
    pen.detail(() => pen.clip(lip, () => { for (let i = 0; i < 9; i++) pen.ink(pen.curve([[cx, top + 4], [cx + (i - 4) * 4, top - 12], [cx + (i - 4) * 8, top - 36]]), 1.2, '#8a2434', 0.75); }));
    pen.detail(() => { pen.fill(pen.ellipse(cx, top + 4, 17 * s, 5.4), '#2c1a18', 0.88); pen.fill(pen.ellipse(cx, top + 6, 13 * s, 3), '#8fa0a0', 0.55); });
    pen.outline(pen.ellipse(cx, top + 4, 17 * s, 5.6), 1.1);
  }
}

function tussock(pen: Pen, r: FloraRecord): void {
  const green = r.colors.leaf;
  const iris = r.id === 'blue_flag_iris';
  const cotton = r.form === 'cotton_tuft';
  pen.ground(G, 110, 290);
  const n = iris ? 11 : 46;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1 + pen.jit(0.12);
    const h = (iris ? 190 : cotton ? 110 : 128) * pen.range(0.68, 1.05) * (1 - Math.abs(u) * 0.25);
    const base: Pt = [200 + u * (iris ? 26 : 30), G];
    const w = iris ? 8 : 2.6;
    const c = pen.curve([base, [base[0] + u * h * 0.22, G - h * 0.62], [base[0] + u * h * (iris ? 0.4 : 0.8), G - h * (iris ? 1 : 0.92)]]);
    const tone = i % 5 ? greens(pen, green) : mix(green, '#b59a5c', 0.65);
    pen.ink(c, w + 1.2, INK, 0.75);
    pen.ink(c, w, tone, 1);
    if (iris) pen.ink(c, 0.8, dark(green, 0.4), 0.6);
  }
  if (iris) {
    for (const [x, y] of [[210, 66], [262, 98]] as Pt[]) {
      stem(pen, [[202, G], [(x + 200) / 2, 170], [x, y + 22]], 4, green);
      for (const a of [-1.95, -1.2]) leaf(pen, [x, y + 8], a, 40, 'oval', light(r.colors.flower!, 0.12), { width: 0.85 });
      for (const a of [2.85, 0.3, 1.35]) { leaf(pen, [x, y + 6], a, 52, 'oval', r.colors.flower!, { width: 1.35 }); pen.blush(x + Math.cos(a) * 17, y + 6 + Math.sin(a) * 17, 13, 6, '#e2c84a', 1, a); }
    }
    return;
  }
  const stems: Array<[number, number]> = [[132, 88], [166, 58], [202, 40], [236, 62], [272, 92]];
  for (const [x, y] of stems) {
    stem(pen, [[200 + (x - 200) * 0.2, G], [200 + (x - 200) * 0.7, (G + y) / 2], [x, y]], 1.9, mix(green, '#8a7a4c', 0.3));
    if (cotton) {
      pen.blush(x, y - 8, 27, 24, '#fffdf4', 1);
      flower(pen, x, y - 8, 24, 'ball', '#f4eee0', null);
      pen.detail(() => pen.outline(pen.ellipse(x, y - 8, 20, 18), 0.6, INK, 0.25));
      pen.shape([[x - 5, y + 9], [x, y + 3], [x + 5, y + 9], [x, y + 16]], '#5a5346', { line: 0.8 });
    } else for (const [dy, l] of [[0, 27], [22, 20], [40, 17]] as Pt[]) {
      const sp = pen.shape([[x + (dy ? 5 : 0), y + dy - l / 2], [x + (dy ? 11 : 6), y + dy], [x + (dy ? 5 : 0), y + dy + l / 2], [x + (dy ? -1 : -6), y + dy]], r.colors.flower ?? '#3f3a30', { line: 1 });
      pen.hatch(sp, 0.6, 3.4, 0.55, '#b0a070');
    }
  }
}

function cushionHerb(pen: Pen, r: FloraRecord): void {
  const dome = pen.curve([[62, 226], [84, 178], [138, 146], [206, 136], [272, 148], [322, 182], [340, 226], [300, 238], [200, 242], [100, 238]], true);
  pen.ground(236, 40, 360);
  for (const [x, y, s] of [[48, 236, 20], [348, 238, 24], [316, 250, 13]] as Array<[number, number, number]>) pen.shape(pen.ellipse(x, y, s, s * 0.6, 0.2, 9), '#a8a294', { line: 1 });
  pen.wash(dome, dark(r.colors.leaf, 0.35), {});
  const spots: Pt[] = [];
  for (let i = 0; i < 190; i++) {
    const a = pen.range(Math.PI, Math.PI * 2);
    const q = Math.sqrt(pen.rand());
    spots.push([200 + Math.cos(a) * 134 * q, 234 + Math.sin(a) * 92 * q]);
  }
  spots.sort((p, q) => p[1] - q[1]);
  for (const [x, y] of spots) {
    if (r.leafShape === 'three_lobed') leaf(pen, [x, y], UP + (x - 200) * 0.006 + pen.jit(0.4), 26, 'three_lobed', greens(pen, r.colors.leaf), { ...leafFor(r), line: 0.7 });
    else for (const d of [-0.9, 0, 0.9]) leaf(pen, [x, y], UP + (x - 200) * 0.006 + d, 13, 'oval', greens(pen, r.colors.leaf), { line: 0.65, gloss: true, width: 0.9 });
  }
  pen.outline(dome, 0.8, INK, 0.35);
  const color = r.colors.flower ?? '#f1eee6';
  for (const [x, y] of [[112, 164], [148, 130], [186, 112], [226, 116], [262, 132], [300, 170], [170, 160], [240, 164]] as Pt[]) {
    stem(pen, [[x, y + 30], [x, y + 6]], 1.8, '#8a5a44');
    flower(pen, x, y, 18, 'star', color, 5, { petal: 0.55, tilt: 0.74, center: r.id === 'diapensia' ? '#d8b84a' : dark(color, 0.2) });
  }
}

function fern(pen: Pen, r: FloraRecord): void {
  const c = r.colors.leaf;
  if (r.id === 'maidenhair_fern') {
    pen.ground(G, 150, 250);
    stem(pen, [[200, G + 4], [196, 200], [200, 142]], 3, '#2c1c16');
    // The stalk forks, and each fork curls back bearing fingers all on its outer side.
    for (const s of [-1, 1]) {
      const rim = pen.curve([[200, 142], [200 + s * 34, 124], [200 + s * 70, 136], [200 + s * 80, 166], [200 + s * 64, 186]]);
      for (let i = 0; i < 6; i++) {
        const { p } = along(rim, 0.05 + i * 0.17);
        const a = UP + s * (0.18 + i * 0.44);
        frond(pen, p, a, 104 - i * 10, greens(pen, c), { pairs: 10, width: 0.21, widest: 0.25, stalk: 0.06, joined: true, bend: s * 0.3, stalkColor: '#2c1c16' });
      }
      pen.ink(rim, 2.6, '#2c1c16', 1);
    }
    return;
  }
  if (r.id === 'shining_clubmoss') {
    pen.ground(G, 80, 320);
    for (const [x, h, lean] of [[112, 128, -0.12], [156, 178, -0.05], [204, 204, 0.02], [250, 172, 0.08], [292, 132, 0.16]] as Array<[number, number, number]>) {
      const axis = pen.curve([[x, G], [x + lean * h * 0.4, G - h * 0.5], [x + lean * h, G - h]]);
      for (let i = 0; i < 44; i++) {
        const t = i / 43;
        const { p } = along(axis, t);
        const pinch = 0.62 + 0.38 * Math.abs(Math.sin(t * Math.PI * 3.2));
        for (const k of [-1, 1, pen.jit(0.6)]) leaf(pen, p, UP + k * (1.15 - t * 0.5), 21 * pinch, 'lance', greens(pen, c), { line: 0.55, width: 0.95, gloss: true });
      }
    }
    return;
  }
  if (r.form === 'fern_carpet') {
    pen.ground(G, 50, 350);
    const sensitive = r.id === 'sensitive_fern';
    for (const [x, h, lean, bend] of [[96, 176, -0.24, -0.5], [306, 184, 0.24, 0.5], [160, 210, -0.1, -0.35], [244, 214, 0.12, 0.35]] as Array<[number, number, number, number]>) {
      frond(pen, [x, G + 2], UP + lean, h, greens(pen, c), sensitive ? { pairs: 9, width: 0.36, joined: true, bend, stalk: 0.36, widest: 0.12, stalkColor: '#a08a5c' } : { pairs: 15, width: 0.27, lacy: true, bend, stalk: 0.24, widest: 0.12, stalkColor: '#a07a4c' });
    }
    if (sensitive) {
      stem(pen, [[202, G + 4], [206, 180], [204, 130]], 3.2, '#5a4030');
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) pen.shape(pen.ellipse(204 + s * (5 + k * 5.4), 172 - i * 9 - k * 4.5, 3.3, 3.2, 0, 9), '#6a4a34', { line: 0.7 });
    }
    return;
  }
  // Vase of fronds from one crown.
  pen.ground(G + 4, 120, 280);
  const ostrich = r.id === 'ostrich_fern';
  const interrupted = r.id === 'interrupted_fern';
  const fan = ostrich ? 0.62 : 0.98;
  const n = 9;
  const order = Array.from({ length: n }, (_, i) => (i / (n - 1)) * 2 - 1).sort((a, b) => Math.abs(b) - Math.abs(a));
  for (const [i, u] of order.entries()) {
    const fertile = interrupted && Math.abs(u) < 0.3;
    frond(pen, [200 + u * 14, G + 4], UP + u * fan * 0.72, (ostrich ? 250 : 216) * (fertile ? 1.1 : pen.range(0.88, 1)), i % 2 ? c : greens(pen, c), {
      pairs: ostrich ? 27 : 19,
      width: ostrich ? 0.19 : r.id === 'christmas_fern' ? 0.17 : 0.21,
      widest: ostrich ? 0.62 : 0.38,
      bend: u * 1.05,
      stalk: ostrich ? 0.05 : 0.16,
      fertile: fertile ? [0.26, 0.5] : undefined,
      stalkColor: '#8a7048',
    });
  }
  if (ostrich) for (const u of [-1, 0.2, 1]) frond(pen, [200 + u * 14, G + 4], UP + u * 0.16, 92, '#6a4a2c', { pairs: 12, width: 0.12, widest: 0.6, stalk: 0.2 });
  for (const x of [186, 200, 214]) { const k = pen.curve([[x, G + 4], [x + 2, G - 16], [x + 9, G - 21], [x + 11, G - 14], [x + 6, G - 13]]); pen.ink(k, 4, INK, 0.8); pen.ink(k, 2.8, light(c, 0.25), 1); }
}

const DRAW: Partial<Record<PlantForm, (pen: Pen, r: FloraRecord) => void>> = {
  rosette, whorl, stalk, pitcher,
  shrub_low: (p, r) => shrub(p, r, false),
  shrub_tall: (p, r) => shrub(p, r, true),
  carpet: creeper,
  vine: creeper,
  cushion: cushionHerb,
  sedge_clump: tussock,
  cotton_tuft: tussock,
  fern_vase: fern,
  fern_carpet: fern,
};

/** Draws a vascular plant; returns false when its form belongs to another sheet. */
export function drawPlant(pen: Pen, r: FloraRecord): boolean {
  const draw = r.id === 'jack_in_the_pulpit' ? stalk : DRAW[r.form];
  draw?.(pen, r);
  return !!draw;
}
