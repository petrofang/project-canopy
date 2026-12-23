/** Field sketches of landscape evidence, one per kind, each drawn to show the feature that identifies it. */
import type { EvidenceId } from '../../../nature/types';
import { frond, leaf } from './botany';
import { INK, dark, light, mix, type P, type Pen, type Pt } from './pen';
import { BARK, LEAF, PINE, STONE, conifer, crown, endGrain, floor, log, rootPlate, stone, trunk, water, woods } from './scene';

const WOOD = '#d2b888';
const SILVER = '#b5b0a4';
const RUST = '#8f5230';

const flatFloor = (y: number) => () => y;

/** A wound or window in the bark showing bare wood, with a healed rim. */
function wound(pen: Pen, pts: P[], color = WOOD): Pt[] {
  const p = pen.curve(pts, true);
  pen.wash(p, color, { shade: 0.15 });
  pen.detail(() => pen.clip(p, () => { for (let i = 0; i < 9; i++) { const [x, y] = p[Math.floor(pen.rand() * p.length)]; pen.ink([[x, y], [x + pen.jit(2), y + 20], [x, y + 44]], 0.9, dark(color, 0.55), 0.5); } }));
  pen.outline(p, 4.6, light(BARK, 0.25), 0.95);
  pen.outline(p, 1.2);
  return p;
}

function brokenLimb(pen: Pen, x: number, y: number, a: number, l: number, w: number, color = BARK): Pt {
  const e: Pt = [x + Math.cos(a) * l, y + Math.sin(a) * l];
  pen.limb([[x, y, w], [(x + e[0]) / 2, (y + e[1]) / 2, w * 0.8], [e[0], e[1], w * 0.6]], color, { line: 1.1 });
  const n: Pt = [-Math.sin(a), Math.cos(a)];
  for (const k of [-0.5, 0, 0.5]) pen.ink([[e[0] + n[0] * w * k, e[1] + n[1] * w * k], [e[0] + n[0] * w * k + Math.cos(a) * 5, e[1] + n[1] * w * k + Math.sin(a) * 5], [e[0] + n[0] * w * k + Math.cos(a) * pen.range(7, 14), e[1] + n[1] * w * k + Math.sin(a) * pen.range(7, 14)]], 2, WOOD, 1);
  return e;
}

function jagged(pen: Pen, x: number, y: number, w: number, h: number): void {
  const pts: P[] = [[x - w, y + 4, 1]];
  for (let i = 0; i <= 7; i++) pts.push([x - w + (i / 7) * w * 2, y - (i % 2 ? pen.range(0.12, 0.45) : pen.range(0.35, 0.7) + (i === 2 ? 0.4 : 0)) * h, 1]);
  pts.push([x + w, y + 4, 1]);
  const p = pen.curve(pts, true);
  pen.wash(p, WOOD, { shade: 0.2 });
  pen.coat(p, 24, Math.PI / 2, 14, dark(WOOD, 0.5), 0.5);
  pen.outline(p, 1.2);
}

function wall(pen: Pen, small: boolean): void {
  woods(pen, 170);
  floor(pen, (x) => 226 + Math.sin(x * 0.02) * 4);
  if (small) trunk(pen, 330, 206, -14, 9);
  const top = (x: number) => 142 + Math.sin(x * 0.016 + 1) * 9;
  if (small) {
    // Two faces of large stones with rubble heaped between them.
    for (let x = 24; x < 384; x += 32) stone(pen, x + pen.jit(4), top(x) + 24, 19, 14);
    for (let i = 0; i < 125; i++) { const x = pen.range(18, 384); stone(pen, x, top(x) + pen.range(20, 48), pen.range(4, 8.6), pen.range(3.4, 6.6)); }
    for (let x = 14; x < 392; x += 34) stone(pen, x + pen.jit(5), top(x) + 64, 21, 15);
    for (let x = 2; x < 396; x += 40) stone(pen, x + pen.jit(5), top(x) + 88, 24, 16);
    for (let i = 0; i < 40; i++) stone(pen, pen.range(20, 380), pen.range(232, 250), pen.range(3.4, 7), pen.range(3, 5));
  } else {
    for (let x = 36; x < 380; x += 62) stone(pen, x + pen.jit(8), top(x) + 14, pen.range(27, 35), pen.range(17, 22));
    for (let x = 10; x < 396; x += 68) stone(pen, x + pen.jit(8), top(x) + 45, pen.range(33, 39), pen.range(19, 23));
    for (let x = 42; x < 380; x += 76) stone(pen, x + pen.jit(8), top(x) + 77, pen.range(37, 44), pen.range(20, 24));
  }
  if (!small) trunk(pen, 78, 246, -14, 10);
}

function pits(pen: Pen): void {
  woods(pen, 156);
  const y = (x: number) => 196 - 46 * Math.exp(-(((x - 118) / 44) ** 2)) + 40 * Math.exp(-(((x - 204) / 34) ** 2)) - 34 * Math.exp(-(((x - 306) / 38) ** 2)) + 28 * Math.exp(-(((x - 374) / 26) ** 2));
  floor(pen, y, '#a4955f', 110);
  if (pen.flat) return void pen.fill([...pen.curve(Array.from({ length: 49 }, (_, i) => [8 + i * 8, y(8 + i * 8)] as P)), [392, 280], [8, 280]], '#000');
  for (const [x, w] of [[118, 44], [306, 38]] as Pt[]) pen.blush(x, y(x) + 20, w, 22, '#84924c', 0.65);
  water(pen, [[180, 229], [206, 225], [230, 229], [222, 237], [190, 237]], '#6f7d78');
  for (let i = 0; i < 26; i++) { const x = pen.range(172, 236); leaf(pen, [x, y(x) + pen.range(-3, 6)], pen.jit(3), pen.range(8, 13), 'oval', ['#6a4a30', '#8a6038', '#5a4030'][i % 3], { line: 0.6 }); }
  trunk(pen, 114, y(114) + 4, 8, 7, '#ddd6c6', { bark: 'birch', flare: 2.1 });
  for (const s of [-1, 1]) pen.ink(pen.curve([[114 + s * 8, y(114)], [114 + s * 26, y(114 + s * 26) + 2], [114 + s * 46, y(114 + s * 46) + 6]]), 5, '#b3a78e', 1);
  frond(pen, [322, y(322) + 4], -2.0, 54, LEAF, { pairs: 9, width: 0.24, bend: -0.6 });
  frond(pen, [326, y(326) + 4], -1.0, 54, LEAF, { pairs: 9, width: 0.24, bend: 0.6 });
}

function stumpFlat(pen: Pen): void {
  woods(pen, 150);
  floor(pen, flatFloor(214));
  const p = pen.shape([[116, 150], [118, 200], [96, 226], [70, 242], [118, 244], [160, 254], [214, 250], [270, 256], [330, 240], [296, 224], [284, 198], [286, 150]], BARK, { line: 1.4, shade: 0.4 });
  pen.coat(p, 80, 1.5, 24, INK, 0.45, 1.2);
  endGrain(pen, 201, 148, 86, 28);
  pen.detail(() => {
    // The hinge: a ridge of torn wood between the notch and the back cut.
    const lip = pen.curve([[134, 156, 1], [150, 146], [166, 152], [184, 143], [204, 150], [224, 141], [244, 148], [262, 140, 1], [262, 150, 1], [134, 164, 1]], true);
    pen.wash(lip, light(WOOD, 0.25), { shade: 0.3 });
    pen.outline(lip, 1.2);
    for (let i = 0; i < 26; i++) pen.dot(pen.range(90, 330), pen.range(240, 262), pen.range(1, 2.6), '#d9c08c', 0.9);
  });
}

function stumpOld(pen: Pen): void {
  woods(pen, 160);
  floor(pen, flatFloor(206));
  const p = pen.shape([[104, 236], [116, 204], [112, 176], [134, 184], [148, 166], [170, 184], [198, 172], [222, 186], [246, 168], [262, 188], [284, 178], [286, 210], [304, 238], [204, 254]], '#7a5c40', { line: 1.3, shade: 0.45 });
  pen.detail(() => {
    pen.clip(p, () => {
      pen.fill(pen.curve([[132, 196], [170, 188], [222, 190], [266, 198], [250, 214], [200, 218], [150, 214]], true), '#3c2b1e', 0.75);
      for (let i = 0; i < 15; i++) pen.blush(pen.range(108, 296), pen.range(196, 246), 24, 13, '#84974a', 0.8);
      pen.stipple(p, 90, '#5f3a22', 1, 3, 0.5);
    });
    // Hard knots outlast the wood around them, like spokes.
    for (const a of [-2.5, -1.9, -1.2, -0.6]) pen.ink([[202, 206], [202 + Math.cos(a) * 26, 206 + Math.sin(a) * 18], [202 + Math.cos(a) * 52, 206 + Math.sin(a) * 38]], 5, '#a8794a', 1);
    conifer(pen, 262, 186, 52, 15);
    frond(pen, [130, 236], -2.2, 60, LEAF, { pairs: 9, width: 0.24, bend: -0.5 });
    frond(pen, [128, 238], -1.3, 52, LEAF, { pairs: 9, width: 0.24, bend: 0.5 });
  });
}

function beaverStump(pen: Pen): void {
  pen.detail(() => water(pen, [[-20, 150, 1], [120, 142], [260, 146], [420, 138, 1], [420, 184, 1], [240, 188], [-20, 186, 1]]));
  floor(pen, (x) => 190 + Math.sin(x * 0.02) * 4, '#94905f', 40);
  const one = (x: number, y: number, s: number) => {
    const base = pen.shape([[x - 40 * s, y - 34 * s, 1], [x - 42 * s, y - 6 * s], [x - 60 * s, y + 10 * s], [x, y + 17 * s], [x + 60 * s, y + 10 * s], [x + 42 * s, y - 6 * s], [x + 40 * s, y - 34 * s, 1]], '#8f8a6c', { line: 1.3, shade: 0.45 });
    pen.coat(base, 26, 1.5, 14, INK, 0.4);
    const cone = pen.shape([[x - 41 * s, y - 32 * s], [x - 26 * s, y - 62 * s], [x - 9 * s, y - 104 * s], [x + 2 * s, y - 116 * s], [x + 12 * s, y - 104 * s], [x + 27 * s, y - 62 * s], [x + 41 * s, y - 32 * s], [x, y - 22 * s]], WOOD, { line: 1.4, shade: 0.35 });
    pen.detail(() => pen.clip(cone, () => {
      for (let row = 0; row < 8; row++) for (let k = -4; k <= 4; k++) {
        const w = (row + 1.5) * 4.6 * s;
        const px = x + (k / 4) * w;
        const py = y - 106 * s + row * 10.4 * s + Math.abs(k) * -0.6;
        for (const d of [0, 3.4]) pen.ink([[px + d * s - 1, py - 4 * s], [px + d * s, py + 1], [px + d * s + 1, py + 5 * s]], 1.6, dark(WOOD, 0.55), 0.65);
      }
    }));
  };
  one(312, 206, 0.62);
  one(172, 238, 1.36);
  for (let i = 0; i < 26; i++) {
    const x = pen.range(60, 340);
    const y = pen.range(238, 280);
    pen.shape([[x, y, 1], [x + 11, y - 3, 1], [x + 14, y + 2, 1], [x + 3, y + 5, 1]], light(WOOD, 0.25), { line: 0.9 });
  }
}

function dam(pen: Pen): void {
  pen.detail(() => { conifer(pen, 30, 112, 84, 20); conifer(pen, 62, 108, 62, 16); conifer(pen, 366, 106, 78, 19); trunk(pen, 300, 122, 34, 3, SILVER); trunk(pen, 248, 120, 52, 2.6, SILVER); });
  water(pen, [[-20, 112, 1], [120, 104], [280, 104], [420, 110, 1], [420, 176, 1], [300, 160], [200, 158], [90, 168], [-20, 188, 1]]);
  if (!pen.flat) floor(pen, (x) => 226 + ((x - 200) / 200) ** 2 * -12, '#94905f', 40);
  const ridge = (x: number) => 160 + ((x - 200) / 200) ** 2 * 16;
  const face = pen.curve([...Array.from({ length: 13 }, (_, i) => [6 + i * 32.3, ridge(6 + i * 32.3)] as P), [394, 238], [200, 252], [6, 246]], true);
  pen.wash(face, '#7d6a4e', { shade: 0.4 });
  for (let i = 0; i < 150; i++) {
    const x = pen.range(8, 380);
    const y = ridge(x) + pen.range(-3, 76);
    const a = pen.rand() < 0.62 ? pen.range(0.75, 1.4) : pen.jit(0.45);
    const l = pen.range(24, 60);
    const e: Pt = [x + Math.cos(a) * l * (x > 200 ? 1 : -1), Math.min(262, y + Math.sin(a) * l)];
    const c = ['#a8906a', '#8f7a5c', '#c9b48a', '#75634c'][i % 4];
    pen.ink([[x, y], [(x + e[0]) / 2, (y + e[1]) / 2], e], 4.6, INK, 0.75, false);
    pen.ink([[x, y], [(x + e[0]) / 2, (y + e[1]) / 2], e], 3.2, c, 1, false);
    if (i % 5 === 0) pen.dot(x, y, 2.4, light(WOOD, 0.3), 1);
  }
  pen.detail(() => { for (let i = 0; i < 9; i++) pen.blush(30 + i * 42, ridge(30 + i * 42) + 4, 22, 7, '#5f4a34', 0.75); });
}

function clawed(pen: Pen): void {
  woods(pen, 262);
  floor(pen, flatFloor(270), '#a08a62', 30);
  const t = trunk(pen, 200, 282, -6, 56, '#b4b0a4', { bark: 'smooth', flare: 1.35 });
  pen.detail(() => pen.clip(t, () => {
    for (const [x, y, d] of [[168, 60, -1], [226, 96, 1], [176, 148, -1], [230, 190, 1], [186, 232, -1]] as Array<[number, number, number]>) {
      for (let k = 0; k < 5; k++) {
        const cx = x + (k - 2) * 11;
        const cy = y + ((k - 2) * d) ** 2 * 1.2 - (k - 2) * d * 3;
        const c = pen.curve([[cx, cy - 11], [cx + d * 3, cy], [cx + d * 2, cy + 13]]);
        pen.ink(c, 7, '#7d776a', 0.75);
        pen.ink(c, 4.2, '#2f2822', 0.95);
      }
    }
    pen.blush(160, 120, 16, 22, '#8f9a84', 0.6);
    pen.blush(238, 36, 18, 18, '#8f9a84', 0.6);
  }));
}

function browse(pen: Pen): void {
  floor(pen, flatFloor(262), '#a08a62', 40);
  const t = trunk(pen, 300, 268, -4, 24, '#8a9070', { bark: 'smooth', flare: 1.3 });
  pen.detail(() => pen.clip(t, () => {
    for (const [x, y, h] of [[292, 74, 64], [308, 92, 58], [296, 156, 46]] as Array<[number, number, number]>) {
      const s = pen.shape([[x - 7, y], [x + 5, y - 5], [x + 8, y + h * 0.5], [x + 5, y + h], [x - 6, y + h - 8], [x - 8, y + h * 0.4]], WOOD, { line: 1.2 });
      pen.hatch(s, 1.5, 4, 0.5, dark(WOOD, 0.6));
    }
  }));
  // Torn twig ends on a browsed sapling: ragged, never cut.
  const twigs: Array<[Pt, Pt]> = [[[132, 268], [128, 136]], [[130, 212], [80, 142]], [[130, 190], [178, 112]], [[129, 166], [98, 92]], [[128, 140], [150, 74]], [[104, 176], [62, 176]], [[156, 150], [200, 146]]];
  for (const [a, b] of twigs) {
    const w = a[1] > 260 ? 6 : 3.6;
    const m: Pt = [(a[0] + b[0]) / 2 + pen.jit(4), (a[1] + b[1]) / 2 + 5];
    const c = pen.curve([a, m, b]);
    pen.ink(c, w + 1.6, INK, 0.9, false);
    pen.ink(c, w, '#8f6a50', 1, false);
    const d = Math.atan2(b[1] - m[1], b[0] - m[0]);
    for (const k of [-0.42, -0.14, 0.12, 0.4]) pen.ink([b, [b[0] + Math.cos(d + k) * 7, b[1] + Math.sin(d + k) * 7], [b[0] + Math.cos(d + k) * pen.range(11, 19), b[1] + Math.sin(d + k) * pen.range(11, 19)]], 2.2, k > 0 ? light(WOOD, 0.2) : '#7a5a44', 1);
  }
}

function browseLine(pen: Pen): void {
  floor(pen, flatFloor(248), '#a4945f', 60);
  pen.detail(() => { for (let i = 0; i < 8; i++) pen.ink([[30 + i * 48, 176], [32 + i * 48, 214], [30 + i * 48, 246]], 2.4, '#a59a84', 0.6); });
  for (const [x, w] of [[46, 7], [110, 10], [182, 7], [246, 11], [318, 8], [366, 6]] as Pt[]) trunk(pen, x, 252, 20, w);
  const lower = 160;
  // Foliage trimmed off as if along a string.
  for (let i = 0; i < 28; i++) {
    const x = pen.range(20, 380);
    const y = pen.range(30, lower - 22);
    crown(pen, x, y, 32, 20, i % 2 ? LEAF : dark(LEAF, 0.12), 3);
  }
  for (let x = 12; x < 390; x += 7) leaf(pen, [x, lower - 13], 1.57 + pen.jit(0.5), 15, 'oval', pen.rand() < 0.5 ? LEAF : light(LEAF, 0.15), { line: 0.6 });
  pen.detail(() => { for (let x = 14; x < 388; x += 15) pen.ink([[x, lower + 4], [x + 4, lower + 4], [x + 8, lower + 4]], 1, '#a5402c', 0.75); });
  for (let i = 0; i < 11; i++) { const x = 28 + i * 34; pen.ink(pen.curve([[x, 250], [x + 3, 226], [x + pen.jit(8), 206]]), 1.6, '#6f5a44', 0.9); }
}

function snags(pen: Pen): void {
  pen.detail(() => { for (let i = 0; i < 15; i++) conifer(pen, 14 + i * 27, 128, pen.range(26, 48), 9, '#7f8d78'); });
  water(pen, [[-20, 128, 1], [200, 124], [420, 128, 1], [420, 320, 1], [-20, 320, 1]]);
  for (const [x, h, w, lean] of [[74, 158, 5.4, 4], [132, 206, 8, -6], [196, 132, 5, 8], [252, 214, 8.6, 3], [316, 164, 6, -9], [362, 112, 4.4, 5]] as Array<[number, number, number, number]>) {
    const y = 190 + w * 5.5;
    trunk(pen, x, y, y - h, w, SILVER, { lean, flare: 1.15 });
    for (let i = 0; i < 6; i++) { const t = 0.35 + i * 0.1; const s = i % 2 ? 1 : -1; pen.ink(pen.curve([[x + lean * t, y - h * t], [x + lean * t + s * 13, y - h * t - 3], [x + lean * t + s * pen.range(18, 32), y - h * t + pen.range(-9, 5)]]), 2.4, dark(SILVER, 0.35), 0.95); }
    pen.detail(() => { pen.outline(pen.ellipse(x, y, w * 2.6, 3.4), 0.9, '#4a6672', 0.7); for (let k = 0; k < 6; k++) pen.ink([[x - w, y + 7 + k * 7], [x + pen.jit(3), y + 8 + k * 7], [x + w, y + 7 + k * 7]], 2.2, '#d9d4c6', 0.5); });
  }
}

function ice(pen: Pen): void {
  floor(pen, flatFloor(270), '#a08a62', 30);
  for (const [x, top, w] of [[70, 98, 7], [166, 66, 10], [258, 90, 8.4], [344, 78, 7.4]] as Array<[number, number, number]>) {
    trunk(pen, x, 276, top, w);
    jagged(pen, x, top + 3, w * 0.8, 22);
    for (const [t, s] of [[0.28, -1], [0.36, 1], [0.5, -1], [0.56, 1]] as Pt[]) {
      const y = top + (276 - top) * t * 0.7;
      const [ex, ey] = brokenLimb(pen, x, y, s > 0 ? -0.6 : Math.PI + 0.6, pen.range(20, 36), 3.8);
      for (let k = 0; k < 4; k++) { const q = pen.curve([[ex - s * k * 5, ey + k * 3], [ex - s * k * 5 + pen.jit(3), ey - 22], [ex - s * k * 5 + pen.jit(6), ey - pen.range(38, 58)]]); pen.ink(q, 1.7, '#7a6a4a', 1); for (let j = 4; j < q.length; j += 4) leaf(pen, q[j], -1.57 + (j % 8 ? 0.7 : -0.7), 9, 'oval', light(LEAF, 0.12), { line: 0.5 }); }
    }
    for (let k = 0; k < 6; k++) { const q = pen.curve([[x + (k - 2.5) * 3.4, top + 16], [x + (k - 2.5) * 6, top - 12], [x + (k - 2.5) * 8, top - pen.range(30, 56)]]); pen.ink(q, 1.7, '#7a6a4a', 1); for (let j = 4; j < q.length; j += 4) leaf(pen, q[j], -1.57 + (j % 8 ? 0.7 : -0.7), 10, 'oval', light(LEAF, 0.12), { line: 0.5 }); }
  }
}

function fireScar(pen: Pen): void {
  woods(pen, 220);
  floor(pen, (x) => 270 - x * 0.09, '#a08a62', 50);
  trunk(pen, 200, 280, -6, 62, '#7d7060', { flare: 1.5 });
  const s = pen.curve([[158, 276], [168, 214], [186, 132], [198, 82, 1], [212, 136], [232, 214], [246, 274], [204, 284]], true);
  pen.wash(s, '#8f7450', { shade: 0.15 });
  pen.detail(() => {
    pen.clip(s, () => {
      pen.fill(pen.curve([[172, 284], [184, 206], [200, 118], [216, 206], [230, 284]], true), '#231c18', 0.9);
      for (let i = 0; i < 26; i++) pen.ink([[pen.range(168, 236), pen.range(120, 260)], [pen.range(180, 226), pen.range(180, 270)], [pen.range(168, 236), pen.range(220, 284)]], 1, '#5a4632', 0.55);
      for (let i = 0; i < 9; i++) pen.line(176, 178 + i * 12, 228, 174 + i * 12, 1, '#8a7a68', 0.5);
    });
    // Rolls of new wood closing in from either side.
    for (const k of [[[156, 278], [165, 212], [184, 130], [197, 78]], [[248, 276], [235, 212], [214, 132], [199, 78]]] as Pt[][]) { pen.ink(pen.curve(k), 12, dark('#7d7060', 0.15), 1); pen.ink(pen.curve(k), 6, light('#7d7060', 0.3), 0.9); }
  });
  pen.outline(s, 1.3);
}

function charcoal(pen: Pen): void {
  // A spit of soil lifted out: litter, black band, grey ash layer, brown earth.
  const block = pen.curve([[70, 92, 1], [330, 84, 1], [336, 240, 1], [200, 262], [66, 246, 1]], true);
  pen.wash(block, '#9a6e44', { shade: 0.3 });
  pen.detail(() => pen.clip(block, () => {
    const band = (y: number, h: number, c: string, a = 1) => pen.fill([...pen.curve(Array.from({ length: 11 }, (_, i) => [56 + i * 30, y + Math.sin(i * 1.3) * 3.4] as P)), ...pen.curve(Array.from({ length: 11 }, (_, i) => [356 - i * 30, y + h + Math.sin(i * 1.7) * 3.4] as P))], c, a);
    band(84, 24, '#6b4c2e');
    band(106, 22, '#241d1a');
    band(128, 26, '#b3a692', 0.9);
    band(152, 40, '#a06a3a', 0.8);
    for (let i = 0; i < 70; i++) { const x = pen.range(70, 334); const y = pen.range(102, 142); const q = pen.range(2.6, 7); pen.shape([[x - q, y - q * 0.5, 1], [x + q * 0.7, y - q * 0.7, 1], [x + q, y + q * 0.5, 1], [x - q * 0.6, y + q * 0.7, 1]], '#191412', { line: 0.7, glow: 0.8 }); }
    for (let i = 0; i < 16; i++) stone(pen, pen.range(80, 326), pen.range(170, 246), pen.range(3, 9), pen.range(2.4, 6));
    for (let i = 0; i < 12; i++) { const x = pen.range(80, 320); pen.ink(pen.curve([[x, 96], [x + pen.jit(20), 140], [x + pen.jit(30), pen.range(180, 236)]]), 1.3, '#e0cda4', 0.75); }
  }));
  pen.outline(block, 1.4);
  for (let i = 0; i < 34; i++) leaf(pen, [pen.range(66, 332), 90 + pen.jit(7)], pen.jit(3), pen.range(15, 27), 'oval', ['#9a7042', '#7a5232', '#b08a50', '#6a4a30'][i % 4], { line: 0.75 });
  for (const [x, y, s] of [[116, 274, 9], [146, 280, 7], [282, 276, 10]] as Array<[number, number, number]>) pen.shape([[x - s, y - s * 0.5, 1], [x + s * 0.8, y - s * 0.7, 1], [x + s, y + s * 0.5, 1], [x - s * 0.7, y + s * 0.6, 1]], '#1c1614', { line: 1, glow: 0.9 });
}

function sickBeech(pen: Pen): void {
  woods(pen, 270);
  floor(pen, flatFloor(272), '#a08a62', 30);
  const t = trunk(pen, 184, 284, -6, 58, '#b0ac9f', { bark: 'smooth', flare: 1.3 });
  pen.detail(() => pen.clip(t, () => {
    for (let i = 0; i < 38; i++) {
      const x = pen.range(130, 238);
      const y = pen.range(4, 270);
      const s = pen.range(5, 13);
      const pit = pen.curve(Array.from({ length: 7 }, (_, k) => [x + Math.cos(k * 0.9) * s * pen.range(0.7, 1.1), y + Math.sin(k * 0.9) * s * 0.72 * pen.range(0.7, 1.1)] as P), true);
      pen.wash(pit, '#7a6654', { shade: 0.1 });
      pen.outline(pit, 2.6, '#c9c4b4', 0.8);
      pen.outline(pit, 1, INK, 0.8);
      for (let k = 0; k < 4; k++) pen.dot(x + pen.jit(s * 0.6), y + pen.jit(s * 0.5), 1.5, '#b3261c', 0.95);
    }
    for (let i = 0; i < 64; i++) { const x = pen.range(130, 240); const y = pen.range(4, 270); pen.dot(x, y, pen.range(1.5, 3.4), '#fffdf6', 0.95); }
  }));
  for (const x of [282, 306, 330, 354, 60, 84]) { const c = pen.curve([[x, 274], [x + pen.jit(4), 220], [x + pen.jit(9), pen.range(136, 176)]]); pen.ink(c, 2.4, '#8f8a7c', 1); for (let i = 3; i < c.length; i += 4) leaf(pen, c[i], -1.57 + (i % 8 < 4 ? 0.95 : -0.95) + pen.jit(0.3), pen.range(15, 22), 'oval', i % 3 ? LEAF : light(LEAF, 0.15), { teeth: 9, line: 0.7 }); }
}

const DRAW: Record<EvidenceId, (pen: Pen) => void> = {
  stone_wall_large: (p) => wall(p, false),
  stone_wall_small: (p) => wall(p, true),
  barbed_wire_tree(pen) {
    woods(pen, 266);
    floor(pen, flatFloor(270), '#a08a62', 30);
    const wire = (y: number, a: number, b: number) => {
      const s = pen.curve([[a, y + (a < 100 ? -5 : 0)], [(a + b) / 2, y + 7], [b, y + (b > 300 ? -4 : 0)]]);
      pen.ink(s, 3.4, INK, 0.9, false);
      pen.ink(s, 2.2, RUST, 1, false);
      for (let i = 8; i < s.length - 3; i += 13) { const [x, yy] = s[i]; for (const [dx, dy] of [[-5, -8], [6, -7], [-4, 8], [7, 7]] as Pt[]) pen.ink([[x, yy], [x + dx * 0.5, yy + dy * 0.5], [x + dx, yy + dy]], 1.9, RUST, 1); pen.outline(pen.ellipse(x, yy, 3, 3.6), 1.6, dark(RUST, 0.3), 1); }
    };
    trunk(pen, 200, 284, -6, 54, BARK, { flare: 1.35 });
    for (const y of [76, 134, 196]) {
      wire(y, 6, 152);
      wire(y, 248, 394);
      for (const [x, s] of [[152, 1], [248, -1]] as Pt[]) {
        const lip = pen.shape([[x - s * 4, y - 17], [x + s * 15, y - 9], [x + s * 20, y + 2], [x + s * 14, y + 13], [x - s * 4, y + 19], [x + s * 2, y + 2]], light(BARK, 0.2), { line: 1.3 });
        pen.detail(() => { pen.clip(lip, () => pen.blush(x + s * 2, y + 2, 8, 6, '#2a1f18', 0.95)); });
      }
      pen.detail(() => pen.ink(pen.curve([[166, y], [200, y + 5], [234, y]]), 6, dark(BARK, 0.35), 0.45));
    }
  },
  cellar_hole(pen) {
    woods(pen, 120);
    floor(pen, flatFloor(118), '#a4945f', 60);
    const pit = pen.curve([[70, 142, 1], [326, 136, 1], [376, 250, 1], [28, 258, 1]], true);
    pen.fill(pit, '#4f4232', 0.92);
    // Back and side walls of laid stone.
    pen.clip(pit, () => {
      for (let row = 0; row < 4; row++) for (let k = 0; k < 13; k++) stone(pen, 78 + k * 21 + (row % 2) * 10, 146 + row * 13, 12, 7.4);
      for (let row = 0; row < 7; row++) for (let k = 0; k < 4 - row * 0.4; k++) { stone(pen, 66 - row * 6 + k * 13, 154 + row * 15, 10, 7.6, dark(STONE, 0.15)); stone(pen, 332 + row * 7 - k * 13, 150 + row * 15, 10, 7.6, dark(STONE, 0.05)); }
      pen.detail(() => { pen.fill(pen.curve([[96, 206], [300, 202], [350, 264], [50, 270]], true), '#86704c', 0.95); for (let i = 0; i < 44; i++) leaf(pen, [pen.range(80, 324), pen.range(208, 252)], pen.jit(3), pen.range(7, 13), 'oval', ['#9a7042', '#7a5232', '#b08a50'][i % 3], { line: 0.55 }); });
    });
    pen.outline(pit, 1.4);
    for (let i = 0; i < 24; i++) stone(pen, 206 + pen.jit(34 - i), 222 - i * 1.9, 9, 6.4, '#a8684e');
    trunk(pen, 118, 236, -6, 8);
    trunk(pen, 296, 232, -6, 6.4, '#ddd6c6', { bark: 'birch' });
  },
  dooryard_lilac(pen) {
    woods(pen, 236);
    floor(pen, flatFloor(246));
    for (const [x, top, l] of [[176, 104, -56], [192, 72, -24], [208, 64, 14], [222, 86, 46], [234, 118, 76], [166, 146, -84]] as Array<[number, number, number]>) {
      const c = pen.curve([[200 + (x - 200) * 0.4, 256], [x, 190], [x + l * 0.6, (top + 160) / 2], [x + l, top]]);
      pen.ink(c, 8, INK, 0.85);
      pen.ink(c, 6, '#a09a8c', 1);
      for (let i = Math.floor(c.length * 0.42); i < c.length; i += 3) for (const s of [-1, 1]) leaf(pen, c[i], -1.57 + s * pen.range(0.7, 1.5), pen.range(20, 29), 'heart', pen.rand() < 0.5 ? '#6a8a55' : '#7d9a64', { line: 0.7 });
      const [x1, y1] = c[c.length - 1];
      for (let row = 0; row < 6; row++) for (let k = 0; k < 5 - row * 0.7; k++) pen.shape(pen.ellipse(x1 + (k - (4 - row * 0.7) / 2) * 7, y1 - row * 7, 4.2, 3.8, 0, 8), k % 2 ? '#a98bb5' : '#c3aacb', { line: 0.55 });
    }
    stone(pen, 330, 258, 38, 11);
    stone(pen, 302, 266, 30, 9);
  },
  old_apple(pen) {
    woods(pen, 220);
    floor(pen, flatFloor(262));
    const c = '#8d8577';
    const t = pen.shape([[128, 270], [156, 250], [158, 206], [146, 168], [166, 150], [196, 162], [208, 204], [206, 250], [232, 268], [180, 276]], c, { line: 1.4, shade: 0.45 });
    pen.coat(t, 60, 1.5, 16, INK, 0.45);
    pen.detail(() => { for (let row = 0; row < 4; row++) for (let k = 0; k < 5; k++) pen.dot(166 + k * 7.4, 192 + row * 11 + k, 2, '#2c2018', 0.95); });
    const limb = (pts: P[], w: number, alive: boolean) => {
      const q = pen.curve(pts);
      pen.ink(q, w + 1.8, INK, 0.9);
      pen.ink(q, w, alive ? c : '#aaa498', 1);
      for (let i = Math.floor(q.length * 0.4); i < q.length; i += 5) {
        const [x, y] = q[i];
        for (const s of [-1, 1]) {
          const e: Pt = [x + s * pen.range(8, 16), y - pen.range(8, 22)];
          pen.ink([[x, y], [(x + e[0]) / 2 + 2, (y + e[1]) / 2], e], 2, alive ? '#7d7566' : '#99938a', 1);
          if (alive) for (let k = 0; k < 4; k++) leaf(pen, e, -1.57 + (k - 1.5) * 0.8, 16, 'oval', k % 2 ? LEAF : light(LEAF, 0.16), { line: 0.6 });
        }
      }
      return q[q.length - 1];
    };
    limb([[160, 168], [112, 136], [76, 146], [42, 120]], 9, false);
    limb([[172, 154], [178, 108], [150, 74], [158, 40]], 9, false);
    const e = limb([[196, 166], [246, 118], [300, 98], [352, 52]], 12, true);
    limb([[244, 120], [262, 84], [252, 48]], 7, true);
    for (const [x, y] of [[e[0] - 22, e[1] + 26], [286, 116], [262, 74]] as Pt[]) pen.shape(pen.ellipse(x, y, 7.6, 7), '#b0483a', { line: 1, glow: 0.6 });
    for (let i = 0; i < 3; i++) pen.shape(pen.ellipse(246 + i * 26, 268 + pen.jit(5), 6, 5), '#a85a3c', { line: 0.9 });
  },
  wolf_tree(pen) {
    floor(pen, flatFloor(262));
    pen.detail(() => { for (const x of [16, 40, 66, 334, 360, 384]) { trunk(pen, x, 262, 24, 3.4, light(BARK, 0.15)); crown(pen, x, 30, 18, 20, light(LEAF, 0.15), 3); } });
    const c = '#83786a';
    crown(pen, 200, 78, 122, 58, LEAF, 10);
    trunk(pen, 200, 270, 96, 25, c, { flare: 1.7 });
      for (const [y, a, l, w, dead] of [[196, 0.02, 122, 9, 1], [188, Math.PI - 0.05, 124, 9.4, 1], [160, -0.24, 134, 11, 0], [152, Math.PI + 0.26, 132, 11, 0], [124, -0.72, 96, 9, 0], [120, Math.PI + 0.76, 98, 9, 0], [106, -1.5, 66, 10, 0]] as Array<[number, number, number, number, number]>) {
      const e: Pt = [200 + Math.cos(a) * l, y + Math.sin(a) * l];
      pen.limb([[200, y, w], [200 + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 - 5, w * 0.7], [e[0], e[1], w * 0.24]], dead ? '#aca698' : c, { line: 1.2 });
      for (let k = 1; k < 5; k++) { const p: Pt = [200 + Math.cos(a) * l * k * 0.22, y + Math.sin(a) * l * k * 0.22 - 3]; pen.ink(pen.curve([p, [p[0] + Math.sign(Math.cos(a)) * 9, p[1] - 12], [p[0] + Math.sign(Math.cos(a)) * 14, p[1] - 26]]), 2, dead ? '#99938a' : dark(c, 0.3), 1); }
      if (!dead) crown(pen, e[0], e[1] - 8, 28, 17, pen.rand() < 0.5 ? LEAF : light(LEAF, 0.12), 3);
    }
  },
  pasture_juniper(pen) {
    woods(pen, 190, 12);
    floor(pen, (x) => 206 + Math.sin(x * 0.02) * 5);
    const patch = (cx: number, cy: number, s: number, c: string) => {
      for (let i = 0; i < 26; i++) {
        const a = -Math.PI + (i / 25) * Math.PI;
        const l = s * (0.72 + 0.36 * Math.abs(Math.cos(a))) * pen.range(0.7, 1.08);
        const e: Pt = [cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.62];
        const q = pen.curve([[cx + Math.cos(a) * 6, cy], [cx + Math.cos(a) * l * 0.6, cy + Math.sin(a) * l * 0.34 - 2], e]);
        pen.ink(q, 2, '#7a5f48', 1);
        for (let k = 2; k < q.length; k += 1) for (const d of [-0.9, 0.9, 0]) pen.ink([q[k], [q[k][0] + Math.cos(a + d) * 4.5, q[k][1] + Math.sin(a + d) * 4.5], [q[k][0] + Math.cos(a + d) * 9, q[k][1] + Math.sin(a + d) * 9]], 1.5, pen.rand() < 0.6 ? c : dark(c, 0.3), 0.95);
      }
    };
    patch(306, 224, 62, '#a59c84');
    patch(140, 252, 104, '#6f8a72');
    pen.detail(() => { for (let i = 0; i < 16; i++) pen.shape(pen.ellipse(140 + pen.jit(78), 226 + pen.jit(16), 3.6, 3.4, 0, 9), '#5a6684', { line: 0.7 }); });
  },
  weeviled_pine(pen) {
    floor(pen, flatFloor(274), '#a08a62', 30);
    const c = '#7f7264';
    const lead = [[[188, 172], [156, 146], [150, 96], [148, 26]], [[212, 172], [246, 148], [252, 96], [254, 20]], [[200, 172], [204, 130], [203, 80], [204, 36]]] as P[][];
    for (const [i, l] of lead.entries()) pen.limb(l.map(([x, y], k) => [x, y, [12, 10, 7, 2][k]]), i === 2 ? dark(c, 0.15) : c, { line: 1.2, openTop: false });
    trunk(pen, 200, 282, 168, 19, c);
    pen.blush(200, 172, 17, 12, c, 1);
    for (const l of lead) for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const x = l[1][0] + (l[3][0] - l[1][0]) * t;
      const y = l[1][1] + (l[3][1] - l[1][1]) * t;
      for (const s of [-1, 1]) {
        const r = (l === lead[2] ? 20 : 46) * (1 - t * 0.6);
        const e: Pt = [x + s * r, y - 9];
        pen.ink(pen.curve([[x, y], [x + s * r * 0.5, y - 1], e]), 1.8, dark(c, 0.25), 1);
        for (let j = 0; j < 11; j++) { const a = -1.57 + (j - 5) * 0.27; const bx = x + s * r * (0.5 + (j % 3) * 0.25); pen.ink([[bx, y - 5], [bx + Math.cos(a) * 7, y - 5 + Math.sin(a) * 7], [bx + Math.cos(a) * 14, y - 5 + Math.sin(a) * 13]], 1.3, j % 2 ? PINE : light(PINE, 0.25), 0.9); }
      }
    }
    for (const [x, y] of [[172, 230], [228, 222], [174, 200]] as Pt[]) brokenLimb(pen, x < 200 ? 184 : 216, y, x < 200 ? Math.PI + 0.1 : -0.1, 25, 3, '#a59c8c');
  },
  smooth_forest_floor(pen) {
    woods(pen, 172, 7);
    floor(pen, flatFloor(172), '#a99a66', 150);
    if (pen.flat) pen.fill([[8, 180], [392, 180], [392, 284], [8, 284]], '#000');
    for (const [x, y, w] of [[48, 208, 8], [110, 186, 6], [178, 232, 11], [246, 190, 6.4], [318, 218, 9.4], [368, 184, 5]] as Array<[number, number, number]>) { trunk(pen, x, y, -6, w, BARK, { flare: 1.35 }); pen.blush(x + 20, y + 2, 30, 5, INK, 0.25); }
    pen.detail(() => { for (const [x, y] of [[90, 252], [262, 262], [352, 258], [216, 206]] as Pt[]) for (const a of [-2.4, -1.9, -1.2, -0.7]) frond(pen, [x, y], a, 27, LEAF, { pairs: 7, width: 0.25 }); });
  },
  even_aged_canopy(pen) {
    floor(pen, flatFloor(262));
    pen.detail(() => pen.ink(pen.curve([[10, 36], [200, 30], [390, 36]]), 1.1, '#a5402c', 0.6));
    for (let i = 0; i < 9; i++) { const x = 26 + i * 43.5; crown(pen, x, 72 + pen.jit(4), 27, 38, i % 2 ? LEAF : light(LEAF, 0.13), 5); trunk(pen, x, 264, 74, 5.4 + pen.jit(0.8), BARK, { flare: 1.3 }); for (const s of [-1, 1]) pen.ink(pen.curve([[x, 118], [x + s * 10, 98], [x + s * 15, 78]]), 2.4, dark(BARK, 0.25), 1); }
  },
  pillow_and_cradle: pits,
  aligned_deadfalls(pen) {
    woods(pen, 130, 8);
    floor(pen, (x) => 140 + Math.sin(x * 0.02) * 4, '#a4945f', 90);
    for (const [x, y, l, s] of [[92, 156, 214, 24], [54, 202, 280, 34], [106, 256, 268, 42]] as Array<[number, number, number, number]>) {
      pen.blush(x - s * 0.9, y + s * 0.38, s * 0.8, s * 0.26, '#3f3222', 0.7);
      log(pen, x + 4, y, x + l, y - 22, s * 0.36, '#8f7d64', 0.8);
      for (let i = 0; i < 4; i++) pen.ink(pen.curve([[x + l * (0.5 + i * 0.12), y - 10 - i * 3], [x + l * (0.55 + i * 0.12), y - 22 - i * 3], [x + l * (0.6 + i * 0.12), y - 40]]), 2.6, '#8f8574', 0.95);
      rootPlate(pen, x, y, s, 1);
    }
  },
  snapped_trunk(pen) {
    woods(pen, 210);
    floor(pen, flatFloor(224));
    log(pen, 196, 238, 392, 204, 17, BARK);
    jagged(pen, 188, 240, 9, 18);
    for (const s of [-1, 1]) pen.ink(pen.curve([[120 + s * 24, 246], [120 + s * 48, 252], [120 + s * 70, 262]]), 8, BARK, 1);
    trunk(pen, 120, 256, 92, 25, BARK, { flare: 1.7 });
    jagged(pen, 120, 94, 20, 62);
  },
  cut_stump: stumpFlat,
  decayed_stump: stumpOld,
  coppiced_trunks(pen) {
    woods(pen, 240);
    floor(pen, flatFloor(256));
    const c = '#877b6a';
    for (const [x1, x2, w] of [[150, 122, 11], [258, 292, 11], [178, 176, 12], [226, 234, 13]] as Array<[number, number, number]>) {
      const p = pen.limb([[200 + (x1 - 200) * 0.5, 252, w * 1.35], [x1, 206, w], [(x1 + x2) / 2 + (x2 - x1) * 0.4, 120, w * 0.86], [x2, -6, w * 0.72]], w > 11 ? c : dark(c, 0.14), { openTop: false, line: 1.3, shade: 0.45 });
      pen.coat(p, 44, 1.57, 20, INK, 0.42);
    }
    const base = pen.shape([[128, 270], [152, 246], [176, 236], [202, 242], [230, 234], [254, 246], [276, 270], [204, 280]], c, { line: 1.3, shade: 0.4 });
    pen.coat(base, 34, 1.4, 14, INK, 0.42);
    pen.detail(() => { for (let i = 0; i < 7; i++) pen.blush(140 + i * 21, 264, 15, 7, '#84974a', 0.75); pen.fill(pen.curve([[190, 246], [204, 240], [214, 248], [203, 258]], true), '#3c2b1e', 0.8); });
  },
  skid_scars(pen) {
    pen.detail(() => { const path = pen.curve([[194, 150, 1], [216, 150, 1], [248, 196], [336, 312, 1], [84, 312, 1], [166, 196]], true); pen.fill(path, '#b09a6a', 0.55); for (const k of [-1, 1]) pen.ink(pen.curve([[205 + k * 5, 152], [206 + k * 22, 206], [212 + k * 68, 306]]), 7, '#86704c', 0.45); });
    floor(pen, flatFloor(150), '#a4945f', 60);
    trunk(pen, 146, 178, -4, 7);
    trunk(pen, 262, 172, -4, 6.4);
    wound(pen, [[150, 166], [152, 148], [150, 132], [146, 142], [146, 160]]);
    trunk(pen, 76, 256, -6, 25);
    trunk(pen, 336, 248, -6, 22);
    // Bare wood always on the side facing the trail.
    wound(pen, [[92, 246], [84, 206], [90, 160], [99, 174], [102, 222]]);
    wound(pen, [[322, 238], [330, 200], [326, 164], [317, 178], [314, 218]]);
  },
  logging_road(pen) {
    woods(pen, 140);
    if (!pen.flat) floor(pen, (x) => 118 + x * 0.1, '#a4945f', 40);
    const bench = pen.curve([[-20, 206, 1], [150, 172], [300, 128], [420, 90, 1], [420, 134, 1], [310, 176], [180, 230], [-20, 278, 1]], true);
    pen.wash(bench, '#b3a878', { shade: 0.1, alpha: 0.95 });
    pen.outline(bench, 1.3);
    pen.detail(() => {
      const cut = pen.curve([[-20, 172, 1], [150, 146], [300, 106], [420, 68, 1], [420, 92, 1], [300, 130], [150, 174], [-20, 208, 1]], true);
      pen.wash(cut, '#8f7450', { shade: 0.35 });
      pen.outline(cut, 0.9);
      for (let i = 0; i < 24; i++) { const x = pen.range(10, 388); stone(pen, x, 182 - x * 0.22 + pen.jit(7), pen.range(3, 7), pen.range(2, 5)); }
      for (const k of [0.3, 0.68]) pen.ink(pen.curve([[6, 206 + k * 60], [150, 178 + k * 56], [300, 132 + k * 46], [394, 98 + k * 42]]), 6, '#86704c', 0.5);
    });
    for (let i = 0; i < 16; i++) { const x = pen.range(20, 380); const y = 236 - x * 0.31 + pen.jit(14); if (i % 3) pen.grass(x, y, 9, 20, '#7f8f50'); else for (const a of [-2.3, -1.57, -0.9]) frond(pen, [x, y], a, 27, LEAF, { pairs: 7, width: 0.26 }); }
    for (const [x, h] of [[126, 78], [226, 66], [316, 54]] as Pt[]) { const y = 236 - x * 0.31; pen.ink([[x, y], [x + 1, y - h / 2], [x, y - h]], 2.6, '#cfc8b6', 1); crown(pen, x, y - h, 14, 18, light(LEAF, 0.2), 3); }
    trunk(pen, 58, 160, -6, 11);
    trunk(pen, 350, 252, -6, 15);
  },
  sugarhouse_ruin(pen) {
    woods(pen, 170);
    floor(pen, flatFloor(196));
    trunk(pen, 56, 216, -6, 20, '#8a8175');
    pen.detail(() => { pen.ink([[74, 128], [84, 130]], 3, '#5a5550', 1); });
    pen.shape([[72, 132], [100, 132], [96, 166], [76, 166]], '#9aa09c', { line: 1.2 });
    // The long arch, with one pan rusting on it.
    const face = pen.curve([[118, 182, 1], [354, 172, 1], [360, 244, 1], [112, 256, 1]], true);
    pen.fill(face, '#6a4a3a', 0.9);
    for (let row = 0; row < 5; row++) for (let k = 0; k < 15; k++) { if (row === 0 && (k < 2 || k > 11) && k % 2) continue; const x = 116 + k * 16.4 + (row % 2) * 8; const y = 184 + row * 14 - k * 0.6; if (x > 356 || (k > 5 && k < 9 && row > 1 && row < 5)) continue; pen.shape([[x, y, 1], [x + 14, y - 1, 1], [x + 14.4, y + 11, 1], [x, y + 12, 1]], ['#a8583c', '#96503a', '#b56a4a'][(row + k) % 3], { line: 0.9 }); }
    pen.fill(pen.curve([[208, 256], [208, 226], [232, 212], [258, 224], [262, 254]], true), '#1f1814', 0.92);
    const pan = pen.shape([[150, 168, 1], [300, 160, 1], [294, 181, 1], [158, 189, 1]], '#7d4a30', { line: 1.4, glow: 0.4 });
    pen.stipple(pan, 60, '#b0683c', 0.8, 2.6, 0.6);
    pen.outline(pen.ellipse(330, 268, 27, 9), 3, RUST, 1);
    pen.outline(pen.ellipse(330, 268, 28.6, 10.4), 0.9, INK, 0.8);
    for (let i = 0; i < 9; i++) pen.shape([[92 + i * 8, 262 + pen.jit(8), 1], [105 + i * 8, 260, 1], [106 + i * 8, 270, 1], [94 + i * 8, 272, 1]], '#a8583c', { line: 0.9 });
  },
  fire_scar: fireScar,
  charcoal_soil: charcoal,
  beech_bark_disease: sickBeech,
  bear_claw_marks: clawed,
  moose_browse: browse,
  deer_browse_line: browseLine,
  beaver_stump: beaverStump,
  beaver_dam: dam,
  drowned_snags: snags,
  ice_storm_crown: ice,
  frost_crack(pen) {
    woods(pen, 268);
    floor(pen, flatFloor(272), '#a08a62', 30);
    trunk(pen, 200, 284, -6, 60, BARK, { flare: 1.35 });
    const seam: Pt[] = [[204, -4], [200, 60], [206, 128], [201, 196], [207, 268]];
    const c = pen.curve(seam);
    pen.ink(c, 22, light(BARK, 0.26), 1, false);
    for (const s of [-1, 1]) pen.ink(c.map(([x, y]) => [x + s * 11, y] as Pt), 1.8, INK, 0.75, false);
    pen.detail(() => { for (let i = 3; i < c.length; i += 3) for (const s of [-1, 1]) pen.ink([[c[i][0] + s * 3, c[i][1]], [c[i][0] + s * 7, c[i][1] + 2], [c[i][0] + s * 11, c[i][1] + 6]], 1, INK, 0.5); });
    pen.ink(c, 5, '#231a14', 0.95);
    if (!pen.flat) pen.blush(220, 140, 12, 90, '#e8dcc0', 0.35);
  },
  nurse_log(pen) {
    woods(pen, 190);
    floor(pen, flatFloor(226));
    const l = pen.shape([[20, 206], [44, 184], [130, 180], [250, 184], [370, 192], [388, 214], [378, 242], [260, 252], [120, 256], [36, 246]], '#7d6448', { line: 1.4, shade: 0.5 });
    pen.detail(() => pen.clip(l, () => { pen.coat(l, 60, 0.02, 40, INK, 0.4, 1.1); for (let i = 0; i < 26; i++) pen.blush(pen.range(30, 384), pen.range(180, 206), 25, 12, i % 3 ? '#7f9648' : '#97a85a', 0.85); }));
    endGrain(pen, 30, 222, 13, 26, 0.05, '#a3845c');
    for (const [x, h, w] of [[84, 66, 19], [128, 112, 28], [174, 50, 15], [214, 142, 33], [262, 72, 20], [304, 104, 26], [346, 54, 16]] as Array<[number, number, number]>) conifer(pen, x, 190, h, w, x % 4 ? PINE : light(PINE, 0.15), 0, 0.06);
    for (const x of [128, 214, 304]) for (const s of [-1, 1]) pen.ink(pen.curve([[x + s * 2, 188], [x + s * 10, 206], [x + s * 15, 240]]), 3.4, dark(BARK, 0.2), 1);
  },
  stilt_rooted_birch(pen) {
    woods(pen, 236);
    floor(pen, flatFloor(256));
    const c = '#c0a062';
    pen.detail(() => pen.blush(200, 226, 48, 34, '#3f3020', 0.45));
    for (const [x, w, k] of [[118, 9, 0], [282, 9, 0], [158, 7, 1], [240, 7, 1], [200, 6, 1]] as Array<[number, number, number]>) {
      const p = pen.limb([[200 + (x - 200) * 0.14, 148, w * 1.4], [200 + (x - 200) * 0.6, 182, w], [x, 226, w * 0.86], [x + (x - 200) * 0.2, 266, w * 0.7]], k ? dark(c, 0.28) : c, { openTop: false, line: 1.3, shade: 0.4 });
      pen.coat(p, 16, 1.2, 12, INK, 0.4);
    }
    trunk(pen, 200, 160, -6, 22, c, { bark: 'birch', flare: 1.3 });
    pen.detail(() => { for (const [x, y] of [[186, 40], [204, 84], [190, 118]] as Pt[]) pen.ink(pen.curve([[x, y], [x + 18, y - 4], [x + 28, y + 4], [x + 20, y + 8]]), 1.9, INK, 0.8); });
  },
  glacial_erratic(pen) {
    pen.detail(() => { for (let i = 0; i < 12; i++) conifer(pen, 14 + i * 34, 170, pen.range(44, 92), 15, '#8a9880'); });
    floor(pen, (x) => 206 + Math.sin(x * 0.014) * 6, '#a0a07a', 40);
    const b = pen.shape([[84, 230], [78, 166], [104, 108], [162, 74], [230, 70], [292, 98], [324, 156], [318, 222], [270, 244], [150, 248]], STONE, { line: 1.6, shade: 0.5, glow: 0.5 });
    pen.detail(() => pen.clip(b, () => {
      pen.stipple(b, 260, '#6a655a', 0.6, 2, 0.45);
      pen.stipple(b, 90, '#e8e4d8', 0.6, 1.8, 0.6);
      pen.ink(pen.curve([[166, 74], [186, 128], [176, 190], [194, 246]]), 2.4, INK, 0.65);
      pen.ink(pen.curve([[186, 128], [246, 142], [322, 150]]), 1.6, INK, 0.5);
      for (const [x, y, s] of [[126, 128, 22], [250, 104, 25], [282, 188, 20], [142, 206, 18]] as Array<[number, number, number]>) { pen.blush(x, y, s, s * 0.7, '#8a9a7c', 0.6); pen.outline(pen.ellipse(x, y, s * 0.8, s * 0.56, 0.3), 0.8, '#5f6a54', 0.4); }
      for (let i = 0; i < 6; i++) pen.blush(130 + i * 28, 82 + Math.abs(i - 3) * 6, 21, 9, '#7f9148', 0.75);
    }));
    // A walker's staff for scale.
    pen.detail(() => { pen.ink([[346, 252], [350, 200], [354, 146]], 3.6, INK, 0.9, false); pen.ink([[346, 252], [350, 200], [354, 146]], 2.2, '#b0864c', 1, false); });
  },
  glacial_striations(pen) {
    const slab = pen.shape([[14, 180], [60, 104], [170, 70], [300, 76], [384, 132], [390, 214], [320, 262], [170, 274], [50, 250]], '#a7a8a4', { line: 1.4, shade: 0.35, glow: 0.6 });
    pen.detail(() => pen.clip(slab, () => {
      for (let i = 0; i < 62; i++) {
        const y = pen.range(60, 290);
        const x = pen.range(-20, 300);
        const l = pen.range(60, 250);
        const e: Pt = [x + l, y - l * 0.24];
        pen.ink([[x, y], [(x + e[0]) / 2, (y + e[1]) / 2], e], i % 6 ? 1.3 : 4, i % 6 ? '#4f504c' : '#74756f', 0.62);
        if (i % 6 === 0) pen.ink([[x, y + 2.4], [(x + e[0]) / 2, (y + e[1]) / 2 + 2.4], [e[0], e[1] + 2.4]], 1.2, '#f3f1e6', 0.7);
      }
      pen.ink(pen.curve([[70, 96], [130, 160], [120, 268]]), 2, INK, 0.6);
      for (const [x, y] of [[96, 226], [318, 116]] as Pt[]) pen.blush(x, y, 20, 13, '#a9ad5c', 0.7);
    }));
    // Pencil lies along the grooves.
    pen.detail(() => { pen.limb([[214, 206, 5], [290, 188, 5]], '#c9962f', { openTop: false, line: 1.1 }); pen.shape([[290, 183, 1], [304, 184.5, 1], [291, 193, 1]], '#e6cfa0', { line: 1 }); });
    pen.grass(60, 262, 9, 24, '#7f8f50');
    pen.grass(350, 256, 9, 20, '#7f8f50');
  },
  talus_slope(pen) {
    const cliff = pen.shape([[-20, -14, 1], [150, -14, 1], [168, 34, 1], [146, 66, 1], [170, 104, 1], [128, 156, 1], [-20, 176, 1]], '#a39c90', { line: 1.4, shade: 0.3 });
    pen.detail(() => pen.clip(cliff, () => { for (let i = 0; i < 10; i++) { const x = 12 + i * 16; pen.ink([[x, 4], [x + pen.jit(5), 80], [x + pen.jit(6), 172]], 1.6, INK, 0.5); } for (const y of [44, 90, 132]) pen.ink([[6, y], [80, y + 6], [170, y - 4]], 1.6, INK, 0.5); }));
    const spots: Array<[number, number, number]> = [];
    for (let i = 0; i < 130; i++) { const x = pen.range(14, 390); const top = 140 + x * 0.26; const y = pen.range(top, 288); spots.push([x, y, 9 + ((y - 140) / 150) * 20 * pen.range(0.6, 1.2)]); }
    spots.sort((a, b) => a[1] - b[1]);
    for (const [x, y, s] of spots) {
      const c = pen.rand() < 0.5 ? STONE : pen.rand() < 0.5 ? '#918c82' : '#b3ab9a';
      const p = pen.shape([[x - s, y - s * 0.3 + pen.jit(3), 1], [x - s * 0.3, y - s * 0.8, 1], [x + s * 0.8, y - s * 0.55 + pen.jit(3), 1], [x + s, y + s * 0.3, 1], [x + s * 0.2, y + s * 0.75, 1], [x - s * 0.8, y + s * 0.5, 1]], c, { line: 1.2, shade: 0.45 });
      pen.detail(() => { pen.ink([[x - s, y - s * 0.3], [x + s * 0.1, y - s * 0.05], [x + s * 0.2, y + s * 0.75]], 1, INK, 0.6); pen.clip(p, () => { if (pen.rand() < 0.4) pen.blush(x, y, s * 0.6, s * 0.4, '#8f9a78', 0.7); }); });
    }
    conifer(pen, 350, 214, 70, 15);
  },
  flag_trees(pen) {
    pen.detail(() => { for (let i = 0; i < 7; i++) pen.ink(pen.curve([[20 + i * 22, 24 + i * 17], [120 + i * 24, 16 + i * 17], [220 + i * 22, 26 + i * 17]]), 0.9, '#8a9a9c', 0.45); });
    floor(pen, (x) => 236 - x * 0.05 + Math.sin(x * 0.03) * 5, '#9a9a72', 40);
    for (const [x, y, s] of [[40, 250, 20], [150, 264, 28], [262, 252, 22], [364, 238, 24]] as Array<[number, number, number]>) stone(pen, x, y, s, s * 0.5);
    for (const [x, h] of [[76, 138], [146, 176], [224, 154], [292, 186], [350, 122]] as Pt[]) conifer(pen, x, 240 - x * 0.05, h, 24, x % 4 ? PINE : dark(PINE, 0.1), 1, 0.06);
    for (let i = 0; i < 9; i++) crown(pen, 24 + i * 44, 244 - i * 2, 20, 9, mix(PINE, LEAF, 0.4), 3);
  },
};

export function drawEvidence(pen: Pen, id: EvidenceId): void {
  (DRAW[id] ?? DRAW.smooth_forest_floor)(pen);
}
