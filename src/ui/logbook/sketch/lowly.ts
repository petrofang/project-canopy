/** Field sketches of mosses, lichens and fungi, drawn as if through a hand lens. */
import type { FloraRecord } from '../../../nature/types';
import { leaf } from './botany';
import { INK, dark, light, mix, type P, type Pen, type Pt } from './pen';

const UP = -Math.PI / 2;
const tone = (pen: Pen, c: string) => (pen.rand() < 0.5 ? c : pen.rand() < 0.5 ? dark(c, 0.14) : light(c, 0.16));

/** A slab of bark, log or rock for things that grow on it. */
function backing(pen: Pen, kind: 'bark' | 'log' | 'rock' | 'birch'): void {
  if (pen.flat) return;
  if (kind === 'rock') {
    const p = pen.shape([[34, 214], [52, 120], [112, 60], [214, 42], [312, 66], [362, 140], [370, 224], [300, 266], [160, 274], [66, 256]], '#a9a498', { line: 1.3, alpha: 0.75, shade: 0.4 });
    pen.stipple(p, 200, '#5f5a50', 0.5, 1.6, 0.45);
    pen.ink(pen.curve([[90, 96], [150, 132], [170, 190], [160, 262]]), 1.2, INK, 0.4);
    pen.ink(pen.curve([[300, 74], [286, 128], [320, 176]]), 1, INK, 0.35);
    return;
  }
  if (kind === 'log') {
    const p = pen.shape([[14, 186], [120, 178], [270, 180], [388, 170], [392, 216], [384, 262], [250, 272], [110, 270], [16, 264]], '#8f7a5e', { line: 1.3, shade: 0.45 });
    for (let i = 0; i < 22; i++) { const x = pen.range(20, 330); const y = pen.range(188, 262); pen.ink(pen.curve([[x, y], [x + 24, y + pen.jit(3)], [x + pen.range(40, 70), y + pen.jit(3)]]), 1.1, INK, 0.4); }
    pen.hatch(p, 0.02, 7, 0.12);
    return;
  }
  const c = kind === 'birch' ? '#e6e0d2' : '#8f8370';
  const p = pen.shape([[116, -6, 1], [286, -6, 1], [292, 90], [284, 190], [292, 306, 1], [108, 306, 1], [116, 200], [110, 100]], c, { line: 1.3, shade: 0.35 });
  if (kind === 'birch') {
    pen.clip(p, () => { for (let i = 0; i < 26; i++) { const x = pen.range(112, 280); const y = pen.range(0, 300); pen.ink([[x, y], [x + 8, y + 1], [x + pen.range(14, 34), y]], pen.range(1.4, 3.4), '#4a4038', 0.7); } });
  } else for (let i = 0; i < 34; i++) { const x = pen.range(118, 280); const y = pen.range(0, 250); pen.ink(pen.curve([[x, y], [x + pen.jit(5), y + 18], [x + pen.jit(5), y + pen.range(32, 58)]]), 1.3, INK, 0.45); }
}

/* ---------- mosses ---------- */

function moss(pen: Pen, r: FloraRecord): void {
  const c = r.colors.leaf;
  if (r.form === 'cushion') {
    pen.ground(240, 50, 350);
    const lumps: P[][] = [
      [[190, 236], [206, 182], [252, 158], [306, 172], [334, 214], [328, 242], [250, 248]],
      [[56, 236], [66, 172], [116, 126], [184, 122], [232, 164], [242, 224], [226, 246], [130, 250]],
    ];
    for (const l of lumps) {
      const p = pen.curve(l, true);
      pen.wash(p, c, { shade: 0.45 });
      pen.detail(() => pen.clip(p, () => {
        const xs = l.map((q) => q[0]);
        const ys = l.map((q) => q[1]);
        for (let i = 0; i < 760; i++) {
          const x = pen.range(Math.min(...xs), Math.max(...xs));
          const y = pen.range(Math.min(...ys), Math.max(...ys));
          const a = UP + (x - (Math.min(...xs) + Math.max(...xs)) / 2) * 0.009 + pen.jit(0.5);
          pen.ink([[x, y], [x + Math.cos(a) * 5, y + Math.sin(a) * 5], [x + Math.cos(a) * 9, y + Math.sin(a) * 9]], 1.2, i % 2 ? light(c, 0.35) : dark(c, 0.42), 0.6);
        }
      }));
      pen.fur(p, 6, 3, -1.4, dark(c, 0.5), 0.9, 0.8);
      pen.outline(p, 0.8, INK, 0.4);
    }
    return;
  }
  const base = 262;
  pen.ground(base, 40, 360);
  if (r.id === 'haircap_moss') {
    for (let k = 0; k < 11; k++) {
      const x = 62 + k * 28 + pen.jit(6);
      const h = pen.range(96, 146);
      for (let i = 0; i < 17; i++) for (const s of [-1, 1]) leaf(pen, [x, base - (h * i) / 17], UP + s * (1.05 - i * 0.045) + pen.jit(0.12), 23, 'needle', light(tone(pen, c), 0.1), { width: 2.1, line: 0.4 });
      if (k % 2) {
        const top = base - h - pen.range(62, 92);
        pen.ink(pen.curve([[x, base - h], [x + 3, (base - h + top) / 2], [x + 6, top]]), 1.9, '#a8542c', 1);
        pen.shape([[x, top - 2], [x + 11, top - 4], [x + 13, top + 11], [x + 3, top + 13]], '#b9863a', { line: 0.9 });
        pen.shape([[x - 1, top + 5], [x + 2, top - 10], [x + 10, top - 24, 1], [x + 12, top - 8], [x + 15, top + 3]], '#d8bc72', { line: 0.8 });
      }
    }
    return;
  }
  if (r.id === 'sphagnum_moss') {
    const bed = pen.curve([[40, 262], [44, 150], [120, 112], [220, 108], [320, 120], [366, 164], [364, 262]], true);
    pen.wash(bed, dark(c, 0.3), { alpha: 0.75 });
    for (let row = 0; row < 4; row++) for (let k = 0; k < 9; k++) {
      const x = 58 + k * 35 + (row % 2) * 15 + pen.jit(8);
      const y = 118 + row * 32 + Math.abs(k - 4) * 3 + pen.jit(9);
      for (let i = 1; i < (row === 3 ? 4 : 2); i++) for (const s of [-1, 1]) {
        const yy = y + 12 + i * 11;
        const br = pen.curve([[x, yy], [x + s * 11, yy + 2], [x + s * 17, yy + 13]]);
        pen.ink(br, 5, INK, 0.45);
        pen.ink(br, 3.8, light(c, 0.12), 1);
      }
      for (let i = 0; i < 24; i++) {
        const a = i * 2.4;
        const q = Math.sqrt(i / 24) * 17;
        leaf(pen, [x + Math.cos(a) * q * 0.4, y + Math.sin(a) * q * 0.3], a, 6 + q * 0.62, 'scale', i % 5 === 0 ? mix(c, '#b0604a', 0.4) : tone(pen, c), { line: 0.6, width: 1.3 });
      }
      pen.blush(x, y, 7, 6, light(c, 0.5), 0.6);
    }
    return;
  }
  // Feather mosses: stairstep climbs in tiers, the others branch from a red stem.
  const stair = r.id === 'stairstep_moss';
  const red = '#a4442c';
  const plume = (x: number, y: number, a: number, l: number) => {
    const e: Pt = [x + Math.cos(a) * l, y + Math.sin(a) * l];
    for (let i = 1; i <= 15; i++) {
      const t = i / 15;
      const px = x + (e[0] - x) * t;
      const py = y + (e[1] - y) * t - Math.sin(t * Math.PI) * l * 0.08;
      const bl = l * 0.36 * Math.sin(Math.PI * Math.min(0.96, t * 0.88 + 0.1));
      for (const s of [-1, 1]) {
        const ba = a + s * 0.95;
        const q: Pt = [px + Math.cos(ba) * bl, py + Math.sin(ba) * bl];
        pen.ink([[px, py], [(px + q[0]) / 2, (py + q[1]) / 2 + 1], q], stair ? 3.4 : 4.6, INK, 0.55);
        pen.ink([[px, py], [(px + q[0]) / 2, (py + q[1]) / 2 + 1], q], stair ? 2.4 : 3.5, tone(pen, c), 1);
      }
    }
    pen.ink([[x, y], [(x + e[0]) / 2, (y + e[1]) / 2 - l * 0.08], e], 2, red, 0.95);
  };
  if (stair) for (const [x0, s] of [[70, 0.9], [176, 1.15], [286, 0.95]] as Pt[]) {
    let [x, y] = [x0, base];
    for (let k = 0; k < 4; k++) {
      const nx = x + 9 * s;
      const ny = y - 44 * s;
      pen.ink(pen.curve([[x, y], [x + 1, ny + 20], [nx, ny]]), 2.6, red, 1);
      plume(nx, ny, -0.42, 62 * s * (1 - k * 0.1));
      plume(nx, ny, Math.PI + 0.42, 34 * s * (1 - k * 0.1));
      [x, y] = [nx, ny];
    }
  } else for (const [x, a, l] of [[70, -1.05, 150], [130, -1.35, 176], [196, UP, 188], [262, -1.85, 172], [330, -2.15, 146]] as Array<[number, number, number]>) plume(x, base, a, l);
}

/* ---------- lichens ---------- */

function lichen(pen: Pen, r: FloraRecord): void {
  const c = r.colors.leaf;
  switch (r.id) {
    case 'map_lichen':
      backing(pen, 'rock');
      return crust(pen, c, r.colors.fruit ?? '#2c2b28');
    case 'reindeer_lichen':
      return tufts(pen, c);
  }
  if (r.form === 'hanging_lichen') {
    // A dead spruce twig hung with strands.
    const twig = pen.curve([[10, 62], [120, 48], [250, 54], [392, 34]]);
    pen.ink(twig, 11, INK, 0.85, false);
    pen.ink(twig, 9, '#8a7a66', 1, false);
    pen.detail(() => { for (let i = 0; i < 20; i++) pen.ink([[20 + i * 19, 55], [27 + i * 19, 53], [34 + i * 19, 52]], 0.9, INK, 0.5); });
    for (let k = 0; k < 40; k++) {
      const x = pen.range(40, 360);
      const l = pen.range(70, 214) * (1 - Math.abs(x - 210) / 420);
      const sway = pen.jit(24);
      const strand = pen.curve([[x, 54], [x + sway * 0.3, 54 + l * 0.35], [x + sway, 54 + l * 0.7], [x + sway * 0.7, 54 + l]]);
      pen.ink(strand, 2.7, dark(c, 0.55), 0.7);
      pen.ink(strand, 1.8, tone(pen, c), 1);
      for (let i = 3; i < strand.length; i += 2) for (const s of [-1, 1]) {
        const [sx, sy] = strand[i];
        const q = pen.range(6, 15) * (1 - (i / strand.length) * 0.5);
        pen.ink([[sx, sy], [sx + s * q * 0.6, sy + q * 0.4], [sx + s * q, sy + q]], 0.9, i % 4 ? c : dark(c, 0.3), 0.85);
      }
    }
    return;
  }
  if (r.form === 'cup_lichen') {
    backing(pen, 'log');
    for (let i = 0; i < 90; i++) { const x = pen.range(60, 340); leaf(pen, [x, 192 + pen.range(-4, 26)], UP + pen.jit(1.3), pen.range(8, 15), 'scale', tone(pen, c), { line: 0.6, width: 1.6 }); }
    const red = r.colors.fruit ?? '#b5322a';
    for (const [x, h] of [[96, 78], [128, 116], [160, 88], [190, 138], [222, 106], [252, 128], [286, 84], [312, 102]] as Pt[]) {
      const y = 200;
      const stalk = pen.limb([[x, y, 6], [x + 3, y - h * 0.5, 5], [x + pen.jit(5), y - h, 7]], c, { openTop: false, line: 1.1 });
      pen.stipple(stalk, 26, dark(c, 0.45), 0.7, 1.5, 0.6);
      pen.stipple(stalk, 12, light(c, 0.6), 0.8, 1.6, 0.8);
      const t = y - h;
      if (h > 100) {
        const fork = pen.limb([[x + 2, y - h * 0.66, 4], [x + 15, y - h * 0.8, 4], [x + 18, y - h * 0.92, 5]], c, { line: 1 });
        pen.stipple(fork, 8, dark(c, 0.45), 0.7, 1.3);
        pen.shape([[x + 11, y - h * 0.9], [x + 14, y - h * 0.98], [x + 21, y - h], [x + 27, y - h * 0.94], [x + 22, y - h * 0.88]], red, { line: 1, glow: 0.6 });
      }
      pen.shape([[x - 11, t + 4], [x - 9, t - 9], [x, t - 15], [x + 9, t - 11], [x + 13, t + 1], [x + 7, t + 8], [x - 5, t + 9]], red, { line: 1.1, glow: 0.6 });
    }
    return;
  }
  // Leafy lichens: lungwort's netted lobes, rock tripe's curling sheets.
  const lung = r.id === 'lungwort';
  backing(pen, lung ? 'bark' : 'rock');
  const sheet = (cx: number, cy: number, s: number, lobes: number) => {
    const pts: P[] = [];
    const deep = lung ? 0.42 : 0.16;
    for (let i = 0; i < lobes * 4; i++) {
      const a = (i / (lobes * 4)) * Math.PI * 2;
      const k = 1 - deep * (0.5 - 0.5 * Math.cos(a * lobes)) + pen.jit(0.07);
      pts.push([cx + Math.cos(a) * s * k, cy + Math.sin(a) * s * 0.84 * k]);
    }
    const p = pen.shape(pts, tone(pen, c), { line: 1.3, shade: 0.35, glow: 0.45 });
    pen.detail(() => {
      pen.clip(p, () => {
        if (lung) {
          for (let i = 0; i < 95; i++) {
            const a = i * 2.4;
            const q = Math.sqrt(i / 95) * s;
            const cell = pen.curve(Array.from({ length: 6 }, (_, k) => [cx + Math.cos(a) * q + Math.cos(k * 1.047) * s * 0.1 * pen.range(0.8, 1.2), cy + Math.sin(a) * q * 0.84 + Math.sin(k * 1.047) * s * 0.085 * pen.range(0.8, 1.2)] as P), true);
            pen.fill(cell, dark(c, 0.28), 0.5);
            pen.outline(cell, 1.5, light(c, 0.35), 0.75);
          }
        } else {
          pen.dot(cx, cy, 3.4, dark(c, 0.6), 0.85);
          for (let i = 0; i < 11; i++) { const a = i * 0.571; pen.ink(pen.curve([[cx, cy], [cx + Math.cos(a + 0.12) * s * 0.4, cy + Math.sin(a + 0.12) * s * 0.34], [cx + Math.cos(a) * s * 0.86, cy + Math.sin(a) * s * 0.72]]), 1, dark(c, 0.45), 0.45); }
        }
      });
      // Where the margin turns up, the underside shows: pale in lungwort, black in tripe.
      for (let i = 0; i < 3; i++) {
        const k = Math.floor(pen.range(0.05, 0.86) * p.length);
        pen.ink(p.slice(k, k + Math.floor(p.length * 0.09)), 5, lung ? '#d8cda6' : '#191512', 0.95);
      }
    });
  };
  if (lung) for (const [x, y, s] of [[176, 62, 48], [240, 92, 56], [162, 134, 60], [232, 172, 64], [172, 224, 56], [244, 246, 42]] as Array<[number, number, number]>) sheet(x, y, s, 6);
  else for (const [x, y, s] of [[116, 128, 46], [286, 116, 50], [204, 98, 54], [152, 200, 56], [262, 204, 60], [90, 206, 32], [330, 186, 30]] as Array<[number, number, number]>) sheet(x, y, s, 5);
}

function crust(pen: Pen, c: string, line: string): void {
  for (const [cx, cy, s] of [[140, 130, 66], [250, 112, 60], [208, 206, 68], [306, 196, 46], [100, 212, 40]] as Array<[number, number, number]>) {
    const p = pen.curve(Array.from({ length: 15 }, (_, i) => { const a = (i / 15) * 6.283; const k = pen.range(0.84, 1.1); return [cx + Math.cos(a) * s * k, cy + Math.sin(a) * s * 0.86 * k] as P; }), true);
    pen.wash(p, c, { shade: 0.1, edge: 0.1 });
    pen.detail(() => {
      pen.outline(p, 6, line, 0.95);
      pen.clip(p, () => {
        for (let i = 0; i < 110; i++) {
          const a = i * 2.4;
          const q = Math.sqrt(i / 110) * s;
          const cell = pen.curve(Array.from({ length: 5 }, (_, k) => [cx + Math.cos(a) * q + Math.cos(k * 1.257 + i) * s * 0.075, cy + Math.sin(a) * q * 0.86 + Math.sin(k * 1.257 + i) * s * 0.068] as P), true);
          pen.fill(cell, tone(pen, c), 0.9);
          pen.outline(cell, 0.7, line, 0.7);
          if (i % 4 === 0) pen.dot(cx + Math.cos(a + 0.2) * q, cy + Math.sin(a + 0.2) * q * 0.86, 2.3, line, 0.95);
        }
      });
    });
  }
}

function tufts(pen: Pen, c: string): void {
  pen.ground(250, 40, 360);
  const branch = (x: number, y: number, a: number, l: number, w: number, depth: number) => {
    const e: Pt = [x + Math.cos(a) * l, y + Math.sin(a) * l];
    const m: Pt = [(x + e[0]) / 2 + pen.jit(2), (y + e[1]) / 2 + pen.jit(2)];
    pen.ink([[x, y], m, e], w + 1.3, INK, 0.6, false);
    pen.ink([[x, y], m, e], w, tone(pen, c), 1, false);
    if (depth <= 0) {
      for (const d of [-0.7, 0, 0.7]) pen.ink([e, [e[0] + Math.cos(a + d) * 2.4, e[1] + Math.sin(a + d) * 2.4], [e[0] + Math.cos(a + d) * 4.6, e[1] + Math.sin(a + d) * 4.6]], 1.1, '#8a7a68', 0.9);
      return;
    }
    for (const d of depth > 2 ? [-0.62, 0.05, 0.62] : [-0.6, 0.55]) branch(e[0], e[1], a + d + pen.jit(0.2), l * 0.7, w * 0.74, depth - 1);
  };
  for (const [x, l, lean] of [[104, 36, -0.12], [300, 38, 0.12], [160, 44, -0.05], [246, 44, 0.05], [204, 48, 0]] as Array<[number, number, number]>) for (const d of [-0.42, 0, 0.42]) branch(x + d * 22, 252, UP + d + lean, l, 4.4, 4);
}

/* ---------- fungi ---------- */

function mushroom(pen: Pen, r: FloraRecord): void {
  const c = r.colors.leaf;
  const pale = r.colors.fruit ?? '#f1e8d2';
  const fly = r.id === 'fly_agaric';
  const angel = r.id === 'destroying_angel';
  pen.ground(266, 70, 340);
  for (let i = 0; i < 6; i++) leaf(pen, [pen.range(70, 330), 272 + pen.jit(5)], pen.jit(3), pen.range(24, 38), 'oval', ['#9a7a4a', '#8a6038', '#a8905c'][i % 3], { line: 0.7 });
  if (r.id === 'chanterelle') {
    for (const [x, h, s] of [[284, 92, 0.72], [118, 108, 0.82], [200, 158, 1.16]] as Array<[number, number, number]>) {
      const y = 266 - h;
      const w = 66 * s;
      const body = pen.shape([[x - w, y - 4], [x - w * 0.62, y + 20 * s], [x - 15 * s, y + 62 * s], [x - 11 * s, 266], [x + 11 * s, 266], [x + 15 * s, y + 62 * s], [x + w * 0.64, y + 18 * s], [x + w, y - 8]], light(c, 0.14), { line: 1.2 });
      // Blunt ridges fork and run down the stem.
      pen.detail(() => pen.clip(body, () => { for (let i = -7; i <= 7; i++) { pen.ink(pen.curve([[x + i * w * 0.14, y - 2], [x + i * 5.4 * s, y + 34 * s], [x + i * 1.5 * s, y + 84 * s]]), 2, dark(c, 0.36), 0.7); pen.ink(pen.curve([[x + i * w * 0.14 + 4, y], [x + i * 6.4 * s + 1, y + 16 * s], [x + i * 5.4 * s, y + 32 * s]]), 1.2, dark(c, 0.36), 0.55); } }));
      const cap = pen.shape([[x - w - 3, y], [x - w * 0.7, y - 14 * s], [x - w * 0.2, y - 7 * s], [x + w * 0.3, y - 13 * s], [x + w * 0.8, y - 17 * s], [x + w + 4, y - 7], [x + w * 0.66, y + 7 * s], [x + w * 0.16, y + 12 * s], [x - w * 0.4, y + 9 * s]], c, { line: 1.3 });
      pen.detail(() => pen.clip(cap, () => pen.blush(x, y, w * 0.6, 8 * s, dark(c, 0.3), 0.55)));
    }
    return;
  }
  const one = (x: number, h: number, s: number, button: boolean) => {
    const y = 266 - h;
    const w = 11 * s;
    if (angel) {
      const sac = pen.shape([[x - 22 * s, 272], [x - 25 * s, 250], [x - 17 * s, 234 - 6 * s], [x - 8 * s, 246], [x + 6 * s, 234], [x + 19 * s, 226], [x + 24 * s, 252], [x + 20 * s, 272]], '#e9e3d0', { line: 1.2 });
      pen.hatch(sac, 1.4, 6, 0.18);
    }
    const st = pen.limb([[x, y - 8, w * 0.8], [x + 2, y + h * 0.5, w], [x, 262, w * (fly ? 1.75 : 1.25)]], angel ? c : pale, { openTop: false, line: 1.2 });
    pen.hatch(st, 1.5, 4, 0.16);
    if (fly) for (let i = 0; i < 3; i++) for (let k = -3; k <= 3; k++) pen.shape(pen.ellipse(x + k * 5.6 * s, 240 + i * 8, 4.2 * s, 3.2 * s, 0, 8), pale, { line: 0.7 });
    if (!button) {
      // Gills seen just under the rim.
      const under = pen.shape(pen.ellipse(x, y, 66 * s, 14 * s), light(pale, 0.3), { line: 1.1 });
      pen.detail(() => pen.clip(under, () => { for (let i = -20; i <= 20; i++) pen.ink([[x + i * 0.5 * s, y - 3], [x + i * 1.9 * s, y + 5], [x + i * 3.4 * s, y + 14 * s]], 0.8, INK, 0.5); }));
      const ring = pen.shape([[x - w * 0.9, y + 30 * s], [x + w * 0.9, y + 30 * s], [x + w * 2.1, y + 50 * s], [x + w * 0.7, y + 47 * s], [x - w * 0.6, y + 51 * s], [x - w * 2, y + 47 * s]], light(pale, 0.35), { line: 1 });
      pen.hatch(ring, 1.5, 4, 0.3);
    }
    const cw = (button ? 36 : 70) * s;
    const ch = (button ? 40 : 50) * s;
    const cap = pen.shape([[x - cw, y + 2], [x - cw * 0.86, y - ch * 0.5], [x - cw * 0.4, y - ch * 0.94], [x + cw * 0.1, y - ch], [x + cw * 0.6, y - ch * 0.8], [x + cw * 0.93, y - ch * 0.36], [x + cw, y + 2], [x + cw * 0.5, y + 9 * s], [x - cw * 0.5, y + 9 * s]], c, { line: 1.4, glow: 0.65 });
    if (fly) pen.detail(() => pen.clip(cap, () => {
      for (let i = 0; i < 34; i++) {
        const a = i * 2.4;
        const q = Math.sqrt(i / 34);
        const wx = x + Math.cos(a) * q * cw * 0.96;
        const wy = y - ch * 0.52 + Math.sin(a) * q * ch * 0.52;
        const wart = pen.curve(Array.from({ length: 6 }, (_, k) => [wx + Math.cos(k * 1.05) * 5 * s * pen.range(0.7, 1.2), wy + Math.sin(k * 1.05) * 3.8 * s * pen.range(0.7, 1.2)] as P), true);
        pen.wash(wart, '#f3ead0', {});
        pen.outline(wart, 0.7);
      }
    }));
  };
  one(292, 88, 0.72, true);
  one(178, 158, 1.12, false);
}

function bracket(pen: Pen, r: FloraRecord): void {
  const c = r.colors.leaf;
  if (r.id === 'turkey_tail') {
    backing(pen, 'log');
    for (const [x, y, s] of [[92, 170, 46], [160, 146, 54], [240, 148, 58], [316, 164, 48], [122, 206, 50], [204, 200, 60], [286, 208, 52]] as Array<[number, number, number]>) {
      const fan = (k: number): Pt[] => pen.curve([[x - s * k, y + 2], [x - s * 0.8 * k, y + s * 0.36 * k], [x - s * 0.36 * k, y + s * 0.5 * k], [x, y + s * 0.6 * k], [x + s * 0.42 * k, y + s * 0.5 * k], [x + s * 0.84 * k, y + s * 0.34 * k], [x + s * k, y], [x + s * 0.5 * k, y - s * 0.07 * k], [x - s * 0.5 * k, y - s * 0.07 * k]], true);
      const bands = ['#efe6cf', dark(c, 0.15), '#c9a878', '#5a4638', mix(c, '#7a8a94', 0.6), '#a5683a', '#6a5240', '#b59a78'];
      bands.forEach((b, i) => {
        const p = fan(1 - i * 0.115);
        pen.wash(p, b, { shade: i ? 0 : 0.25, glow: 0, edge: 0.18, alpha: 1 });
        if (!i) pen.outline(p, 1.3);
      });
      pen.detail(() => { for (let i = 0; i < 24; i++) { const a = 0.12 + (i / 24) * 2.9; pen.ink([[x + Math.cos(a) * s * 0.3, y + Math.sin(a) * s * 0.18], [x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.36], [x + Math.cos(a) * s * 0.93, y + Math.sin(a) * s * 0.55]], 0.6, INK, 0.22); } });
    }
    return;
  }
  const birch = r.id === 'birch_polypore';
  const conk = r.id === 'tinder_conk';
  backing(pen, birch ? 'birch' : 'bark');
  for (const [x, y, s] of [[214, 216, 0.72], [206, 96, 1.12]] as Array<[number, number, number]>) {
    if (conk) {
      const p = pen.shape([[x - 62 * s, y - 26 * s], [x - 26 * s, y - 58 * s], [x + 34 * s, y - 56 * s], [x + 68 * s, y - 18 * s], [x + 78 * s, y + 34 * s], [x + 66 * s, y + 50 * s], [x, y + 60 * s], [x - 62 * s, y + 48 * s], [x - 76 * s, y + 28 * s]], c, { line: 1.5, shade: 0.35 });
      pen.detail(() => pen.clip(p, () => {
        [0.16, 0.34, 0.5, 0.66, 0.82].forEach((k, i) => pen.ink(pen.curve([[x - 84 * s, y + (k * 96 - 44) * s], [x - 20 * s, y + (k * 96 - 32) * s], [x + 40 * s, y + (k * 96 - 32) * s], [x + 86 * s, y + (k * 96 - 42) * s]]), i % 2 ? 5 : 2.6, i % 2 ? dark(c, 0.35) : '#a5744c', 0.55, false));
        pen.fill(pen.curve([[x - 80 * s, y + 38 * s], [x, y + 48 * s], [x + 84 * s, y + 36 * s], [x + 84 * s, y + 70 * s], [x - 80 * s, y + 70 * s]], true), '#8f6a48', 0.9);
      }));
    } else {
      const thick = birch ? 32 : 24;
      const p = pen.shape([[x - 86 * s, y + 2], [x - 60 * s, y - 32 * s], [x, y - 44 * s], [x + 62 * s, y - 32 * s], [x + 90 * s, y + 2], [x + 78 * s, y + thick * 0.7 * s], [x + 40 * s, y + thick * s], [x - 40 * s, y + thick * s], [x - 76 * s, y + thick * 0.7 * s]], c, { line: 1.5, shade: 0.3, glow: 0.5 });
      const under = pen.curve([[x - 80 * s, y + 9 * s], [x - 40 * s, y + 16 * s], [x + 40 * s, y + 16 * s], [x + 82 * s, y + 9 * s], [x + 58 * s, y + (thick + 5) * s], [x, y + (thick + 11) * s], [x - 56 * s, y + (thick + 5) * s]], true);
      pen.wash(under, birch ? '#efe7d2' : '#ece6d8', { shade: 0.25 });
      pen.stipple(under, 200, '#7a6a52', 0.4, 0.8, 0.5);
      pen.outline(under, 1.2);
      if (!birch) pen.detail(() => {
        pen.clip(p, () => { for (const k of [0.25, 0.45, 0.65, 0.85]) pen.ink(pen.curve([[x - 88 * s * k, y + 4], [x - 50 * s * k, y - 34 * s * k], [x + 54 * s * k, y - 34 * s * k], [x + 90 * s * k, y + 4]]), 2.6, dark(c, 0.4), 0.6); });
        // The scratch that turns brown: how it got its name.
        if (s > 1) { pen.ink(pen.curve([[x - 30, y + 28], [x - 14, y + 20], [x - 2, y + 30], [x + 16, y + 22], [x + 30, y + 30]]), 1.7, '#6a4426', 0.95); }
      });
    }
  }
}

function chaga(pen: Pen, r: FloraRecord): void {
  backing(pen, 'birch');
  const c = r.colors.leaf;
  const lump = pen.shape([[150, 118], [142, 84], [170, 60], [206, 52], [244, 64], [258, 104], [252, 152], [262, 192], [226, 222], [184, 218], [154, 190], [160, 150]], c, { line: 1.6, glow: 0.3 });
  pen.detail(() => pen.clip(lump, () => {
    for (let i = 0; i < 74; i++) {
      const x = pen.range(144, 258);
      const y = pen.range(54, 220);
      const s = pen.range(6, 14);
      const chunk = pen.curve(Array.from({ length: 5 }, (_, k) => [x + Math.cos(k * 1.257 + i) * s, y + Math.sin(k * 1.257 + i) * s * 0.8, 1] as P), true);
      pen.wash(chunk, i % 3 ? c : light(c, 0.14), { glow: 0.5, shade: 0.3 });
      pen.outline(chunk, 1.1, '#120e0c', 0.8);
    }
    const inside = pen.shape([[206, 172], [226, 158], [252, 164], [256, 192], [234, 210], [212, 200]], r.colors.fruit ?? '#b0703a', { line: 1.2 });
    pen.stipple(inside, 40, '#e0b070', 0.7, 1.8, 0.7);
  }));
  pen.outline(lump, 1.6);
}

function coral(pen: Pen, r: FloraRecord): void {
  backing(pen, 'log');
  const c = r.colors.leaf;
  const branch = (x: number, y: number, a: number, l: number, w: number, depth: number) => {
    const e: Pt = [x + Math.cos(a) * l, y + Math.sin(a) * l];
    pen.ink([[x, y], [(x + e[0]) / 2 - Math.cos(a) * 2, (y + e[1]) / 2], e], w + 1.6, INK, 0.75, false);
    pen.ink([[x, y], [(x + e[0]) / 2 - Math.cos(a) * 2, (y + e[1]) / 2], e], w, depth % 2 ? c : light(c, 0.2), 1, false);
    if (depth <= 0) {
      for (const d of [-0.9, -0.3, 0.3, 0.9]) pen.ink([e, [e[0] + Math.cos(a + d) * 3, e[1] + Math.sin(a + d) * 3], [e[0] + Math.cos(a + d) * 7, e[1] + Math.sin(a + d) * 7]], 2, dark(c, 0.25), 1);
      return;
    }
    // Branches turn upright again above each fork, like a candelabrum.
    const n = depth > 2 ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const d = (k / (n - 1)) * 2 - 1;
      if (depth < 3 && pen.rand() < 0.16) continue;
      const q: Pt = [e[0] + d * w * pen.range(0.8, 1.6), e[1] - pen.range(2, 7)];
      pen.ink([e, q], w * 0.95, light(c, 0.1), 1, false);
      branch(q[0], q[1], UP + (a - UP) * 0.5 + d * 0.28 + pen.jit(0.14), l * pen.range(0.6, 0.98), w * 0.74, depth - 1);
    }
  };
  for (const [x, a] of [[146, -0.4], [252, 0.4], [174, -0.2], [226, 0.2], [200, 0]] as Pt[]) branch(x, 206, UP + a, 42, 9, 4);
}

export function drawLowly(pen: Pen, r: FloraRecord): void {
  if (r.group === 'moss') return moss(pen, r);
  if (r.group === 'lichen') return lichen(pen, r);
  switch (r.form) {
    case 'bracket': return bracket(pen, r);
    case 'coral': return coral(pen, r);
    case 'crust': return chaga(pen, r);
    default: return mushroom(pen, r);
  }
}
