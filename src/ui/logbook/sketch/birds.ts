/** Field sketches of birds: one outline per build, plumage laid over it from a description of each species' marks. */
import type { FaunaRecord } from '../../../nature/types';
import { finishSongbird, NEIGHBOUR_BIRDS, NEIGHBOUR_PLUMAGE } from './neighbourBirds';
import { INK, dark, light, luma, mix, type P, type Pen, type Pt } from './pen';

export type BirdPlan = 'songbird' | 'owl' | 'woodpecker' | 'heron' | 'duck' | 'gamebird' | 'hawk';

/** What tells one small bird from another. Colours left out fall back to the record's own. */
export interface Plumage {
  crown?: string;
  /** Pale and dark stripes along the crown. */
  crownStripes?: [string, string];
  brow?: string;
  mask?: string;
  cheek?: string;
  bib?: string;
  hood?: string;
  nape?: string;
  breast?: string;
  belly?: string;
  flank?: string;
  /** Round spots or fine streaks on the breast. */
  marks?: 'bold' | 'round' | 'faint' | 'streaks' | 'none';
  eyeRing?: number;
  wingBars?: number;
  wingPatch?: string;
  wing?: string;
  tail?: string;
  tailEdge?: string;
  rump?: string;
  band?: string;
  lore?: string;
  bill?: { len?: number; deep?: number; color?: string };
  legs?: string;
  crest?: number;
  /** Multiplies the tail's length. */
  tailLen?: number;
  /** Tail lifted this far (radians) from the line of the back. */
  cock?: number;
  /** Head size. */
  head?: number;
  /** Extra roundness of the belly. */
  plump?: number;
  onGround?: boolean;
  barred?: boolean;
  shaggy?: boolean;
}

const PLUMAGE: Record<string, Plumage> = {
  hermit_thrush: { tail: '#9c5a34', rump: '#9c5a34', marks: 'bold', eyeRing: 0.8, onGround: true, legs: '#c49a86' },
  wood_thrush: { crown: '#a8623a', marks: 'round', eyeRing: 1, tailLen: 0.8, plump: 7, legs: '#d8a894' },
  veery: { marks: 'faint', legs: '#d8a894' },
  bicknells_thrush: { tail: '#7d4a32', cheek: '#8a8578', marks: 'bold', bill: { color: '#c9a848' } },
  black_throated_blue_warbler: { mask: '#1c1c22', bib: '#1c1c22', flank: '#1c1c22', belly: '#f3f2ec', wingPatch: '#f6f5f0', marks: 'none', bill: { len: 0.75, deep: 0.7 } },
  black_throated_green_warbler: { cheek: '#e0c23c', brow: '#e6cc4e', bib: '#1c1a18', marks: 'none', flank: '#55503c', wing: '#6f7274', wingBars: 2, belly: '#f2efe2', bill: { len: 0.72, deep: 0.7 } },
  ovenbird: { crownStripes: ['#c47a35', '#2a2620'], marks: 'bold', eyeRing: 1.2, onGround: true, legs: '#dba895', bill: { len: 0.85 } },
  winter_wren: { cock: 1.25, tailLen: 0.42, brow: '#c2a884', barred: true, plump: 14, marks: 'none', onGround: true, bill: { len: 0.95, deep: 0.55 }, legs: '#a8805c' },
  white_throated_sparrow: { crownStripes: ['#f2f0e8', '#241f1c'], brow: '#f2f0e8', bib: '#f6f4ec', lore: '#e2c23c', cheek: '#a5a198', wingBars: 2, marks: 'none', breast: '#b0aca2', bill: { len: 0.72, deep: 1.35, color: '#8d8a88' }, onGround: true },
  dark_eyed_junco: { hood: '#4a4d52', flank: '#5d6066', belly: '#f6f5f0', tailEdge: '#f6f5f0', marks: 'none', bill: { len: 0.68, deep: 1.3, color: '#e3b9a8' }, onGround: true },
  boreal_chickadee: { crown: '#6b4a34', bib: '#1f1c1b', cheek: '#c9c5bb', flank: '#a8714a', marks: 'none', head: 1.14, plump: 8, bill: { len: 0.5, deep: 0.9 } },
  black_capped_chickadee: { crown: '#1b1b1d', bib: '#1b1b1d', cheek: '#fbf9f2', flank: '#d8b88e', wingBars: 1, marks: 'none', head: 1.14, plump: 8, bill: { len: 0.5, deep: 0.9 } },
  canada_jay: { crown: '#e9e8e2', cheek: '#efeee8', nape: '#43464a', bib: '#efeee8', marks: 'none', plump: 8, head: 1.05, tailEdge: '#e9e8e2', bill: { len: 0.72, deep: 1.1 } },
  bobolink: { hood: '#1f1e1f', nape: '#dcc17c', wingPatch: '#efece0', rump: '#efece0', belly: '#26241f', breast: '#211f1f', marks: 'none', bill: { len: 0.72, deep: 1.25 } },
  american_pipit: { marks: 'streaks', brow: '#dcc9a8', tailEdge: '#f1efe8', onGround: true, bill: { len: 0.95, deep: 0.6 }, plump: -5, wingBars: 2 },
  belted_kingfisher: { band: '#56728a', bib: '#f4f3ee', nape: '#f4f3ee', belly: '#f4f3ee', crest: 1, head: 1.35, tailLen: 0.62, marks: 'none', lore: '#f4f3ee', bill: { len: 2.35, deep: 1.9 }, legs: '#6a4a40' },
  common_raven: { shaggy: true, marks: 'none', head: 1.05, tailLen: 1.05, bill: { len: 1.75, deep: 1.95 }, legs: '#26262a', onGround: true, belly: '#1f2126' },
};

const HEAD: Pt = [118, 92];

/** Reads colour placement out of the identification text for species not described above. */
function plumageFromText(r: FaunaRecord): Plumage {
  const t = r.idTips.toLowerCase();
  const has = (...w: string[]) => w.some((x) => t.includes(x));
  return {
    crown: has('cap', 'crown') ? r.colors.accent : undefined,
    bib: has('throat', 'bib') ? r.colors.accent : undefined,
    mask: has('mask', 'face') ? r.colors.accent : undefined,
    tail: has('tail') ? r.colors.accent : undefined,
    wingBars: has('wing bar', 'wingbar') ? 2 : 0,
    marks: has('streak') ? 'streaks' : has('spot') ? 'bold' : 'none',
    eyeRing: has('eye-ring', 'eye ring') ? 1 : 0,
    crest: has('crest') ? 1 : 0,
  };
}

export function feather(pen: Pen, base: Pt, tip: Pt, w: number, color: string, line = 0.8): void {
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const l = Math.hypot(dx, dy) || 1;
  const nx = (-dy / l) * w;
  const ny = (dx / l) * w;
  const poly = pen.curve(
    [
      [base[0], base[1], 1],
      [base[0] + dx * 0.5 + nx, base[1] + dy * 0.5 + ny],
      [base[0] + dx * 0.9 + nx * 0.8, base[1] + dy * 0.9 + ny * 0.8],
      [tip[0], tip[1]],
      [base[0] + dx * 0.9 - nx * 0.8, base[1] + dy * 0.9 - ny * 0.8],
      [base[0] + dx * 0.5 - nx, base[1] + dy * 0.5 - ny],
    ],
    true,
  );
  pen.wash(poly, color, { shade: 0.12, glow: 0.2, edge: 0.2 });
  if (line) pen.outline(poly, line, INK, 0.7);
}

export function perch(pen: Pen, y: number, x0 = 40, x1 = 360, tilt = -8): void {
  if (pen.flat) return;
  const top: P[] = [];
  const bottom: P[] = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const x = x0 + (x1 - x0) * t;
    const yy = y + tilt * t + Math.sin(t * 8) * 1.6;
    const w = 7.5 - 3.5 * t;
    top.push([x, yy - w * 0.5 + pen.jit(0.8)]);
    bottom.push([x, yy + w * 0.6 + pen.jit(0.8)]);
  }
  const poly = [...pen.curve(top), ...pen.curve(bottom.reverse())];
  pen.wash(poly, '#8d7a60', { shade: 0.45 });
  pen.outline(poly, 1.1);
  for (let i = 0; i < 9; i++) {
    const x = pen.range(x0 + 10, x1 - 10);
    pen.line(x, y - 2 + (tilt * (x - x0)) / (x1 - x0), x + pen.range(6, 16), y - 1 + (tilt * (x - x0)) / (x1 - x0), 0.7, INK, 0.45);
  }
}

function toes(pen: Pen, x: number, y: number, s: number, color: string): void {
  for (const [dx, dy] of [[-9, 3], [-6, 5], [7, 3]] as Pt[]) {
    pen.ink([[x, y], [x + dx * s * 0.6, y + dy * s * 0.3], [x + dx * s, y + dy * s]], 2.3 * s, dark(color, 0.2), 0.95);
  }
}

function songbird(pen: Pen, r: FaunaRecord): void {
  const main = r.colors.main;
  const p: Plumage = PLUMAGE[r.id] ?? NEIGHBOUR_PLUMAGE[r.id] ?? plumageFromText(r);
  const belly = p.belly ?? light(r.colors.second, 0.15);
  const breast = p.breast ?? belly;
  const hs = p.head ?? 1;
  const plump = p.plump ?? 0;
  const [hx, hy] = HEAD;
  const at = (x: number, y: number): P => [hx + (x - hx) * hs, hy + (y - hy) * hs];
  const legColor = p.legs ?? '#5a4a42';
  const standY = 252;

  if (p.onGround) pen.ground(standY + 2, 70, 330);

  // Tail first: it passes behind the wings.
  const base: Pt = [266, 180];
  const angle = 0.72 - (p.cock ?? 0);
  const len = 104 * (p.tailLen ?? 1);
  const tail = p.tail ?? mix(main, '#2c2620', 0.18);
  const count = 5;
  for (let i = 0; i < count; i++) {
    const spread = (i - 2) * 0.045 * (p.cock ? 2 : 1);
    const a = angle + spread;
    const l = len * (1 - Math.abs(i - 2) * (r.id === 'common_raven' ? 0.09 : 0.02));
    const edge = p.tailEdge && (i === count - 1 || i === 0);
    feather(pen, [base[0] + (i - 2) * -1.5, base[1] + (i - 2) * 4], [base[0] + Math.cos(a) * l, base[1] + Math.sin(a) * l + (i - 2) * 3], 8.5, edge ? p.tailEdge! : tail);
    if (p.barred) pen.detail(() => {
      for (let k = 2; k < 6; k++) pen.line(base[0] + Math.cos(a) * l * k * 0.16 - 5, base[1] + Math.sin(a) * l * k * 0.16, base[0] + Math.cos(a) * l * k * 0.16 + 6, base[1] + Math.sin(a) * l * k * 0.16 + 3, 1.2, dark(main, 0.6), 0.6);
    });
  }
  if (!p.onGround) perch(pen, standY);

  for (const [x, dx] of [[206, -6], [184, -12]] as Pt[]) {
    pen.ink([[x + 8, 200], [x + 4, 222], [x + dx * 0.4, standY - 14], [x + dx * 0.3, standY - 1]], 4.2, dark(legColor, 0.25), 1, false);
    pen.ink([[x + 8, 200], [x + 4, 222], [x + dx * 0.4, standY - 14], [x + dx * 0.3, standY - 1]], 2.6, legColor, 1, false);
    toes(pen, x + dx * 0.3, standY - 1, 1.25, legColor);
  }

  const crest: P[] = p.crest
    ? [at(98, 66), at(100, 44), at(112, 54), at(118, 36), at(128, 52), at(142, 40), at(146, 60), at(162, 62), at(156, 80)]
    : [at(97, 71), at(118, 60), at(144, 69), at(158, 88)];
  const contour: P[] = [
    at(88, 87),
    ...crest,
    [176 + plump * 0.3, 104],
    [208, 118 - plump * 0.4],
    [246, 146 - plump * 0.3],
    [276, 172],
    [284, 188],
    [264, 204],
    [230, 216 + plump * 0.5],
    [186, 215 + plump],
    [146, 199 + plump],
    [114, 170 + plump * 0.7],
    [98, 142 + plump * 0.3],
    p.shaggy ? [88, 122] : [94, 120],
    at(88, 101),
  ];
  const body = pen.curve(contour, true);
  pen.wash(body, main, { shade: 0.1 });

  pen.detail(() =>
    pen.clip(body, () => {
      const patch = (pts: P[], color: string, alpha = 0.95) => pen.fill(pen.curve(pts, true), color, alpha);
      // Underparts, from the chin to under the tail.
      patch([at(80, 102), at(98, 104), at(112, 112), [128, 132], [146, 156], [176, 186], [228, 200], [290, 190], [290, 240], [150, 240], [80, 180]], belly);
      patch([at(80, 102), at(98, 105), at(112, 114), [130, 136], [150, 162], [140, 196], [90, 170]], breast, 0.8);
      pen.blush(190, 214 + plump, 74, 22, dark(belly, 0.55), 0.3, 0.12);
      if (p.flank) pen.blush(182, 184, 52, 15, p.flank, 0.95, 0.42);
      if (p.hood) patch([at(70, 60), at(110, 50), at(150, 62), [176, 96], [166, 138], [140, 158], [112, 168], [80, 160]], p.hood);
      if (p.nape) patch([at(128, 62), at(150, 68), at(162, 88), [168, 108], [146, 108], at(134, 90)], p.nape);
      if (p.crown) patch([at(80, 86), at(84, 60), at(118, 50), at(152, 62), at(163, 92), at(140, 86), at(112, 82)], p.crown);
      if (p.cheek) patch([at(94, 92), at(108, 84), at(130, 86), at(146, 94), at(140, 110), at(118, 113), at(100, 106)], p.cheek);
      if (p.mask) patch([at(80, 84), at(104, 80), at(130, 84), at(144, 98), at(134, 118), at(100, 118), at(80, 104)], p.mask);
      if (p.brow) patch([at(88, 84), at(104, 77), at(126, 77), at(148, 88), at(126, 83), at(106, 82)], p.brow);
      if (p.crownStripes) {
        const [pale, deep] = p.crownStripes;
        patch([at(84, 82), at(92, 62), at(118, 50), at(150, 60), at(164, 90), at(140, 80), at(110, 74)], deep);
        patch([at(90, 71), at(118, 57), at(150, 70), at(160, 88), at(140, 74), at(114, 65)], pale);
      }
      if (p.bib) patch([at(80, 99), at(97, 103), at(112, 110), at(118, 122), [116, 142], [100, 146], [80, 130]], p.bib);
      if (p.band) patch([[80, 136], [120, 134], [150, 150], [146, 172], [112, 168], [84, 154]], p.band);
      if (p.lore) pen.blush(...(at(97, 84).slice(0, 2) as Pt), 8, 5, p.lore, 1);
      if (p.rump) pen.blush(262, 172, 28, 18, p.rump, 0.85, 0.6);
      // Eye line, and the shaded edge of the ear coverts.
      if (!p.mask && !p.hood && luma(main) > 0.18) pen.ink(pen.curve([at(90, 91), at(104, 90), at(118, 88), at(138, 92)]), 2, dark(main, 0.5), 0.45);

      const marks = p.marks ?? 'none';
      if (marks !== 'none') {
        const color = marks === 'faint' ? mix(main, belly, 0.35) : dark(main, 0.65);
        for (let row = 0; row < 8; row++) {
          for (let k = 0; k < 9; k++) {
            const x = 100 + row * 13 + k * 9 + pen.jit(3);
            const y = 122 + row * 12 + k * 7 - row * 3 + pen.jit(3);
            const fade = 1 - row / (marks === 'faint' ? 4 : 9);
            if (fade <= 0 || pen.rand() > 0.85) continue;
            const s = marks === 'round' ? 4 : marks === 'bold' ? 3.3 : 2.6;
            if (marks === 'streaks') pen.ink([[x, y - 5], [x + 2, y], [x + 5, y + 6]], 2.4, color, 0.7 * fade);
            else pen.fill(pen.ellipse(x, y, s * 0.8, s * 1.15, -0.4, 10), color, (marks === 'faint' ? 0.4 : 0.85) * Math.min(1, fade + 0.25));
          }
        }
      }
      pen.coat(body, 170, 0.7, 7, dark(main, 0.5), 0.16);
    }),
  );
  pen.outline(body, 1.5);
  if (p.shaggy) pen.fur(pen.curve([[88, 108], [92, 130], [102, 150]]), 12, 5, 0.4, INK, 1.2, 0.8);
  if (plump > 5) pen.fur(body.slice(Math.floor(body.length * 0.62), Math.floor(body.length * 0.85)), 6, 7, 0.4, INK, 0.7, 0.4);

  // Folded wing: coverts in rows, then the long flight feathers.
  const wing = p.wing ?? mix(main, '#2a241e', 0.12);
  const flight: Array<[Pt, Pt]> = [
    [[206, 176], [262, 206]],
    [[202, 168], [278, 206]],
    [[198, 160], [292, 206]],
    [[196, 152], [300, 203]],
    [[200, 146], [286, 190]],
    [[204, 142], [270, 176]],
  ];
  for (const [b, t] of flight) feather(pen, b, t, 6.5, mix(wing, '#241f1a', 0.22), 0.8);
  const shoulder = pen.curve([[140, 128], [168, 120], [206, 132], [228, 152], [230, 176], [204, 184], [170, 174], [146, 152]], true);
  pen.wash(shoulder, wing, { edge: 0.15, shade: 0.25 });
  pen.ink([...shoulder, shoulder[0]].slice(Math.floor(shoulder.length * 0.3)), 1.1, INK, 0.7);
  pen.detail(() => {
    pen.clip(shoulder, () => {
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 6; k++) {
          const x = 152 + row * 19 + k * 4;
          const y = 124 + k * 11 + row * 5;
          pen.ink(pen.curve([[x - 6, y - 4], [x + 5, y], [x + 1, y + 8]]), 0.9, dark(wing, 0.55), 0.5);
        }
      }
      if (p.barred) for (let k = 0; k < 9; k++) pen.line(150 + k * 9, 120 + k * 3, 144 + k * 10, 170, 1.4, dark(wing, 0.5), 0.45);
    });
    if (p.wingBars) {
      for (let b = 0; b < p.wingBars; b++) {
        const off = b * -22;
        pen.ink(pen.curve([[222 + off, 140 + off * 0.3], [230 + off, 158 + off * 0.2], [214 + off, 180 + off * 0.3]]), 4.5, '#f3efe2', 0.95);
      }
    }
    if (p.wingPatch) pen.fill(pen.curve([[212, 160], [234, 168], [240, 178], [222, 180], [208, 172]], true), p.wingPatch, 1);
  });

  // Bill.
  const b = p.bill ?? {};
  const bl = 27 * (b.len ?? 1);
  const bd = 5.2 * (b.deep ?? 1) * Math.sqrt(hs);
  const [bx, by] = at(91, 93);
  const billColor = b.color ?? '#3a332e';
  const heavy = (b.len ?? 1) > 1.6;
  const bill = pen.curve([[bx + 4, by - bd, 1], [bx - bl * 0.5, by - bd * (heavy ? 0.85 : 0.5) + 1], [bx - bl, by + 3 + (heavy ? 1 : 0), 1], [bx - bl * 0.45, by + bd * 0.75 + 2], [bx + 4, by + bd + 1, 1]], true);
  pen.wash(bill, billColor, { shade: 0.3, glow: 0.5 });
  pen.outline(bill, 1.1);
  pen.line(bx - bl + 2, by + 2.6, bx + 5, by + 1.6, 0.8);
  if (r.id === 'common_raven') pen.detail(() => pen.fur([[bx - 12, by - bd + 1], [bx - 2, by - bd - 1], [bx + 8, by - bd]], 14, 3, Math.PI, INK, 1, 0.7));

  const [ex, ey] = at(110, 86);
  pen.detail(() => {
    if (p.eyeRing) {
      pen.fill(pen.ellipse(ex, ey, 6.8 + p.eyeRing, 6.5 + p.eyeRing), '#f4efdf', 0.95);
      pen.outline(pen.ellipse(ex, ey, 7 + p.eyeRing, 6.7 + p.eyeRing), 0.5, INK, 0.4);
    } else if (luma(p.hood ?? p.mask ?? p.crown ?? main) < 0.25) {
      pen.fill(pen.ellipse(ex, ey, 7.4, 7), light(main, 0.35), 0.8);
    }
    pen.eye(ex, ey, 5.4);
  });
  finishSongbird(pen, r.id);
}

function woodpecker(pen: Pen, r: FaunaRecord): void {
  const big = r.lengthCm > 30;
  const main = r.colors.main;
  // The trunk it clings to.
  pen.detail(() => {
    const trunk = pen.curve([[66, -8, 1], [142, -8, 1], [138, 80], [146, 170], [141, 308, 1], [58, 308, 1], [64, 180]], true);
    pen.wash(trunk, '#9a8a72', { shade: 0.35 });
    pen.ink(pen.curve([[142, -8], [138, 80], [146, 170], [141, 308]]), 1.4);
    pen.ink(pen.curve([[66, -8], [62, 100], [64, 180], [58, 308]]), 1);
    for (let i = 0; i < 26; i++) {
      const x = pen.range(64, 118);
      const y = pen.range(4, 280);
      pen.ink(pen.curve([[x, y], [x + pen.jit(3), y + 12], [x + pen.jit(3), y + pen.range(20, 38)]]), 1, INK, 0.4);
    }
    // Its own work: deep oblongs, or neat rows of sap wells.
    if (big) {
      for (const [x, y] of [[92, 150], [90, 224]] as Pt[]) {
        const hole = pen.curve([[x - 9, y - 18], [x + 8, y - 18], [x + 9, y + 18], [x - 8, y + 19]], true);
        pen.fill(hole, '#3b2a1c', 0.85);
        pen.outline(hole, 1);
      }
    } else {
      for (let row = 0; row < 4; row++) for (let k = 0; k < 5; k++) pen.dot(72 + k * 10, 128 + row * 13 + k * 0.6, 2.3, '#3b2a1c', 0.8);
    }
  });

  // Tail props the bird against the bark.
  for (const [dx, l] of [[0, 78], [-6, 70], [8, 66]] as Pt[]) feather(pen, [186 + dx * 0.4, 204], [142 + dx, 204 + l], 7, mix(main, '#1a1716', 0.4));

  const body = pen.curve(
    [[136, 78, 0], [146, 62], [166, 56], [184, 66], [192, 86], [206, 108], [222, 140], [220, 178], [200, 212], [180, 218], [168, 198], [152, 160], [146, 124], [150, 104], [142, 92]],
    true,
  );
  pen.wash(body, main, { shade: 0.12, glow: 0.4 });
  pen.detail(() =>
    pen.clip(body, () => {
      if (big) {
        pen.fill(pen.curve([[132, 86], [150, 88], [172, 92], [184, 110], [190, 132], [178, 128], [166, 106], [150, 98], [134, 94]], true), '#f0ece0', 0.95);
        pen.fill(pen.curve([[136, 78], [150, 74], [170, 78], [186, 86], [170, 84], [150, 82]], true), '#f0ece0', 0.8);
      } else {
        pen.fill(pen.curve([[144, 110], [160, 118], [172, 150], [186, 196], [178, 222], [150, 190], [140, 140]], true), r.colors.second, 0.95);
        pen.fill(pen.curve([[132, 78], [152, 72], [176, 74], [194, 92], [174, 82], [152, 80]], true), '#f2ede0', 0.95);
        pen.fill(pen.curve([[130, 88], [152, 88], [174, 98], [186, 122], [168, 108], [150, 98]], true), '#f2ede0', 0.95);
        pen.fill(pen.curve([[134, 92], [146, 96], [154, 112], [146, 118], [138, 108]], true), r.colors.accent, 0.95);
        for (let i = 0; i < 12; i++) pen.line(196 + pen.jit(14), 104 + i * 9, 206 + pen.jit(14), 109 + i * 9, 2.2, '#f2ede0', 0.75);
      }
      pen.coat(body, 90, 1.3, 7, light(main, 0.4), 0.22);
    }),
  );
  pen.outline(body, 1.5);

  // Wing.
  for (const [b, t, w] of [[[196, 132], [196, 226], 8], [[202, 130], [206, 228], 8], [[208, 128], [214, 222], 7.5], [[212, 126], [220, 206], 7]] as Array<[Pt, Pt, number]>) feather(pen, b, t, w, mix(main, '#151313', 0.25));
  const shoulder = pen.curve([[182, 104], [206, 110], [222, 136], [220, 168], [202, 170], [186, 146]], true);
  pen.wash(shoulder, main, { glow: 0.45 });
  pen.outline(shoulder, 1);
  pen.detail(() => {
    if (!big) pen.fill(pen.curve([[186, 126], [194, 128], [200, 160], [202, 190], [194, 186], [187, 156]], true), '#f4f0e4', 0.95);
    else pen.fill(pen.curve([[186, 146], [193, 150], [196, 168], [190, 166]], true), '#f0ece0', 0.9);
  });

  // Crest or red forehead.
  const cap: P[] = big
    ? [[138, 72], [146, 52], [164, 36], [186, 26], [204, 28, 1], [196, 46], [192, 66], [178, 66], [156, 66]]
    : [[138, 72], [144, 58], [160, 52], [176, 60], [168, 68], [152, 70]];
  const crest = pen.curve(cap, true);
  pen.wash(crest, r.colors.accent, { shade: 0.3 });
  pen.outline(crest, 1.1);
  if (big) pen.detail(() => pen.coat(crest, 30, -0.7, 14, dark(r.colors.accent, 0.5), 0.45));

  const long = big ? 42 : 24;
  const bill = pen.curve([[140, 74, 1], [140 - long * 0.5, 77], [140 - long, 82, 1], [140 - long * 0.4, 86], [140, 87, 1]], true);
  pen.wash(bill, '#7d776e', { glow: 0.5 });
  pen.outline(bill, 1.1);
  pen.detail(() => {
    pen.fill(pen.ellipse(158, 76, 6, 5.6), big ? '#e0c878' : '#6a5a4a', 0.9);
    pen.eye(158, 76, big ? 4 : 4.8);
    // Feet: two toes forward, two back, gripping bark.
    for (const y of [150, 178]) for (const d of [-13, -5, 6]) {
      pen.ink([[160, y], [150, y + d * 0.4], [138, y + d]], 3.6, INK, 0.8);
      pen.ink([[160, y], [150, y + d * 0.4], [138, y + d]], 2.4, '#7a7468', 1);
    }
  });
}

function owl(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  perch(pen, 262, 60, 340, -4);
  for (const dx of [-14, 0, 14]) feather(pen, [206 + dx * 0.6, 222], [208 + dx, 294], 9, mix(main, '#2a2018', 0.2));
  const body = pen.curve(
    [[200, 26], [232, 30], [256, 50], [264, 80], [262, 108], [274, 146], [270, 200], [248, 244], [214, 260], [178, 256], [148, 232], [136, 190], [136, 144], [144, 108], [140, 80], [146, 50], [168, 32]],
    true,
  );
  pen.wash(body, second, { shade: 0.22 });
  pen.detail(() =>
    pen.clip(body, () => {
      // Brown over the crown and shoulders.
      pen.fill(pen.curve([[130, 20], [270, 20], [274, 100], [250, 70], [232, 46], [200, 60], [168, 46], [152, 70], [132, 104]], true), main, 0.8);
      // Bars across the neck, streaks down the belly: the mark of the species.
      for (let row = 0; row < 5; row++) {
        const y = 112 + row * 9;
        pen.ink(pen.curve([[138, y - 6], [166, y + 3], [200, y + 6], [236, y + 3], [268, y - 6]]), 4, main, 0.62);
      }
      for (let k = 0; k < 9; k++) for (let row = 0; row < 5; row++) {
        const x = 152 + k * 13 + (row % 2) * 6;
        const y = 162 + row * 19 + pen.jit(3);
        pen.ink(pen.curve([[x, y], [x + 1, y + 8], [x, y + 16]]), 4.4, mix(main, accent, 0.4), 0.72);
      }
    }),
  );
  pen.outline(body, 1.6);

  // Wings folded along the sides, mottled and barred.
  for (const s of [-1, 1]) {
    const x = (v: number) => 203 + s * v;
    const wing = pen.curve([[x(60), 112], [x(72), 150], [x(70), 200], [x(50), 244], [x(34), 262], [x(40), 214], [x(46), 160]], true);
    pen.wash(wing, main, { shade: 0.25 });
    pen.detail(() => pen.clip(wing, () => {
      for (let i = 0; i < 9; i++) pen.ink(pen.curve([[x(30), 128 + i * 16], [x(52), 122 + i * 16], [x(76), 128 + i * 16]]), 4.4, light(second, 0.3), 0.75);
      pen.coat(wing, 50, 1.5, 10, dark(main, 0.6), 0.35);
    }));
    pen.outline(wing, 1.2);
  }

  // Facial discs.
  for (const s of [-1, 1]) {
    const cx = 202 + s * 25;
    const disc = pen.ellipse(cx, 78, 26, 30, s * 0.14);
    pen.wash(disc, light(second, 0.25), { shade: 0.1, edge: 0.2 });
    pen.detail(() => {
      for (let k = 1; k <= 4; k++) pen.outline(pen.ellipse(cx - s * 2, 78, 5 + k * 5, 6 + k * 5.6, s * 0.14), 1.5, main, 0.42);
    });
    pen.outline(disc, 1.4, accent, 0.8);
  }
  pen.detail(() => {
    for (const s of [-1, 1]) {
      pen.fill(pen.ellipse(202 + s * 21, 76, 10.5, 10.5), accent, 0.95);
      pen.eye(202 + s * 21, 76, 8.6, '#15100d');
    }
  });
  const bill = pen.curve([[195, 80], [202, 77], [209, 80], [206, 96], [202, 103, 1], [198, 96]], true);
  pen.wash(bill, '#d6b056', { shade: 0.25 });
  pen.outline(bill, 1.1);
  for (const x of [184, 220]) for (const d of [-7, 0, 7]) {
    pen.ink([[x + d * 0.8, 250], [x + d, 258], [x + d * 1.1, 267]], 5.5, '#bca878', 1);
    pen.ink([[x + d * 1.1, 264], [x + d * 1.1, 271]], 2.2, INK, 0.9);
  }
}

function heron(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.detail(() => {
    for (let i = 0; i < 6; i++) pen.ink(pen.curve([[90 + i * 8, 276 + i * 3], [190, 274 + i * 4], [300 - i * 10, 277 + i * 3]]), 0.9, '#5d7884', 0.45);
    pen.grass(320, 284, 12, 74, '#76835a');
  });
  // Stilt legs, one mid-step.
  for (const [x, k] of [[214, 0], [232, 1]] as Pt[]) {
    const c = k ? '#5a5648' : '#6d6856';
    pen.limb([[x + 6, 176, 5], [x + 2, 200, 2.8], [x - (k ? -14 : 0), 226, 3.4], [x - (k ? -2 : 2), 256, 2.2], [x - (k ? 0 : 3), 280, 2.2]], c, { line: 0.9 });
    pen.detail(() => {
      for (const d of [-16, -9, 10]) pen.line(x - 3, 279, x - 3 + d, 283, 1.6, dark(c, 0.3), 0.9);
    });
  }
  for (const d of [0, 7]) feather(pen, [262, 166 + d], [312, 200 + d], 8, dark(main, 0.15));
  const body = pen.curve([[176, 116], [200, 108], [236, 122], [268, 148], [282, 172], [262, 186], [226, 188], [194, 174], [176, 146]], true);
  pen.wash(body, main, { shade: 0.3 });
  pen.outline(body, 1.4);

  // The S of the neck, painted as a tapering ribbon.
  const neck = pen.limb([[190, 134, 15], [168, 128, 12.5], [160, 112, 10], [172, 92, 8.6], [178, 72, 7.6], [168, 52, 7.4], [152, 42, 8]], light(second, 0.25), { openTop: true, shade: 0.2, line: 1.2 });
  pen.detail(() => pen.clip(neck, () => {
    pen.ink(pen.curve([[178, 140], [160, 124], [158, 108], [168, 92], [172, 72], [162, 54]]), 3, '#8a7a72', 0.5);
    pen.coat(neck, 40, 1.4, 9, dark(second, 0.5), 0.3);
  }));
  // Long breast plumes.
  for (let i = 0; i < 6; i++) pen.ink(pen.curve([[172 + i * 5, 134], [170 + i * 4, 154], [164 + i * 5, 172 + i * 2]]), 1.6, i % 2 ? light(second, 0.4) : dark(second, 0.3), 0.8);

  const wing = pen.curve([[186, 122], [220, 118], [256, 142], [292, 178], [276, 186], [240, 178], [204, 164], [188, 144]], true);
  pen.wash(wing, mix(main, '#5a6a78', 0.2), { shade: 0.25 });
  pen.outline(wing, 1.2);
  pen.blush(190, 128, 13, 10, accent, 0.8);
  for (let i = 0; i < 5; i++) pen.ink(pen.curve([[210 + i * 5, 134 + i * 9], [244 + i * 5, 150 + i * 7], [282 - i * 3, 178 + i * 2]]), 1.1, dark(main, 0.55), 0.7);
  for (let i = 0; i < 4; i++) pen.ink(pen.curve([[228 + i * 8, 126 + i * 7], [262 + i * 6, 150 + i * 8], [290 + i * 3, 184 + i * 5]]), 1, light(second, 0.4), 0.85);

  const head = pen.curve([[134, 38], [148, 30], [164, 32], [172, 42], [166, 52], [150, 54], [136, 48]], true);
  pen.wash(head, '#f1efe6', { shade: 0.12 });
  pen.detail(() => pen.clip(head, () => pen.fill(pen.curve([[142, 36], [158, 30], [178, 34], [176, 44], [160, 38], [146, 40]], true), accent, 0.9)));
  pen.outline(head, 1.2);
  pen.ink(pen.curve([[166, 36], [184, 42], [206, 58]]), 3, accent, 0.95);
  pen.ink(pen.curve([[168, 39], [182, 48], [196, 66]]), 2, accent, 0.9);
  const bill = pen.curve([[140, 38, 1], [104, 43], [66, 50, 1], [104, 52], [140, 50, 1]], true);
  pen.wash(bill, '#d2a94c', { shade: 0.3 });
  pen.outline(bill, 1.1);
  pen.line(70, 49.5, 140, 45, 0.8);
  pen.detail(() => {
    pen.fill(pen.ellipse(150, 42, 4.6, 4.4), '#e8c95a', 1);
    pen.eye(150, 42, 2.8);
  });
}

function duck(pen: Pen, r: FaunaRecord): void {
  const { main, accent } = r.colors;
  const wood = /wood/.test(r.id);
  const y = 204;
  for (const [t, w] of [[[352, 178], 9], [[348, 190], 8]] as Array<[Pt, number]>) feather(pen, [290, 178], t, w, dark(main, 0.25));
  const body = pen.curve([[124, 158], [146, 148], [184, 142], [236, 140], [282, 152], [312, 174], [296, 194], [250, 212], [190, 216], [142, 206], [116, 184]], true);
  pen.wash(body, wood ? '#c8b58f' : r.colors.second, { shade: 0.3 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[110, 150], [150, 150], [162, 176], [150, 208], [110, 206]], true), wood ? accent : main, 0.95);
    if (wood) {
      pen.ink(pen.curve([[156, 152], [168, 178], [158, 208]]), 5, '#f3eee0', 1);
      pen.ink(pen.curve([[163, 152], [176, 178], [166, 208]]), 3, '#1f1c1a', 1);
      pen.stipple(pen.ellipse(136, 180, 20, 24), 28, '#f0e6d6', 0.8, 1.6, 0.8);
      for (let i = 0; i < 26; i++) pen.ink(pen.curve([[184 + i * 4, 176], [187 + i * 4, 192], [184 + i * 4, 208]]), 0.8, '#6b5638', 0.4);
    }
    pen.blush(290, 180, 34, 20, dark(main, 0.4), 0.8);
  }));
  pen.outline(body, 1.5);
  const wing = pen.curve([[170, 150], [206, 138], [252, 140], [296, 156], [322, 172], [286, 180], [236, 182], [192, 176]], true);
  pen.wash(wing, main, { shade: 0.3 });
  pen.outline(wing, 1.2);
  pen.detail(() => {
    pen.blush(250, 160, 38, 11, '#3a5a80', 0.7, 0.12);
    for (let i = 0; i < 5; i++) pen.ink(pen.curve([[196 + i * 8, 158 + i * 4], [246 + i * 6, 158 + i * 4], [308 - i * 6, 172 + i * 1.6]]), 1, INK, 0.5);
    if (wood) for (let i = 0; i < 3; i++) pen.ink(pen.curve([[192 + i * 5, 179 + i], [240, 184 + i], [280, 181]]), 1.4, '#f3eee0', 0.8);
  });

  // Head with its swept-back crest.
  const head = pen.curve(wood
    ? [[92, 108], [98, 90], [116, 78], [140, 80], [164, 94], [180, 118], [178, 142], [164, 136], [156, 150], [140, 162], [120, 156], [112, 140], [102, 126]]
    : [[92, 108], [98, 88], [118, 78], [142, 86], [152, 108], [152, 136], [140, 160], [120, 156], [112, 140], [102, 126]], true);
  pen.wash(head, wood ? '#2f5a48' : main, { shade: 0.3, glow: 0.5 });
  pen.detail(() => pen.clip(head, () => {
    if (!wood) return;
    pen.blush(150, 104, 26, 16, '#5a3f78', 0.6, 0.6);
    pen.fill(pen.curve([[98, 126], [116, 120], [124, 106], [130, 122], [152, 128], [130, 132], [134, 158], [108, 150]], true), '#f6f2e8', 1);
    pen.ink(pen.curve([[100, 94], [124, 84], [150, 96], [176, 126]]), 2.2, '#f6f2e8', 0.95);
    pen.ink(pen.curve([[126, 98], [148, 108], [172, 138]]), 2, '#f6f2e8', 0.9);
  }));
  pen.outline(head, 1.4);
  const bill = pen.curve([[98, 102, 1], [82, 110], [64, 116], [62, 122], [78, 124], [100, 122, 1]], true);
  pen.wash(bill, wood ? '#c0583c' : '#8a8a5a', { shade: 0.25 });
  pen.detail(() => {
    if (wood) pen.fill(pen.curve([[74, 113], [86, 110], [92, 116], [80, 119]], true), '#f3eee0', 0.9);
    pen.dot(65, 118, 2.4, '#1f1c1a', 0.9);
  });
  pen.outline(bill, 1.1);
  pen.detail(() => {
    pen.fill(pen.ellipse(117, 103, 6.6, 6), wood ? '#b8382c' : '#5a4a3a', 1);
    pen.eye(117, 103, 4);
    // Waterline and wake.
    pen.fill(pen.curve([[60, y], [200, y - 4], [350, y + 2], [350, y + 30], [60, y + 30]], true), '#ece3cb', 0.75);
    for (let i = 0; i < 9; i++) pen.ink(pen.curve([[70 + i * 7 + pen.jit(8), y + i * 5], [200 + pen.jit(20), y - 3 + i * 5.4], [342 - i * 9 + pen.jit(8), y + 1 + i * 5]]), 1.2, '#5d7884', 0.55 - i * 0.045);
  });
}

function gamebird(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const turkey = r.lengthCm > 80;
  const woodcock = /woodcock|snipe/.test(r.id);
  const spruce = /spruce/.test(r.id);
  const ground = 262;
  pen.ground(ground, 60, 340);

  if (turkey) {
    for (let i = 0; i < 7; i++) {
      const a = 0.36 + i * 0.05;
      feather(pen, [270, 150 + i * 3], [270 + Math.cos(a) * 112, 150 + Math.sin(a) * 112], 9, i % 2 ? '#6b4a30' : '#54392a');
      pen.detail(() => pen.ink([[270 + Math.cos(a) * 98, 146 + Math.sin(a) * 98], [270 + Math.cos(a) * 98 - 3, 154 + Math.sin(a) * 98]], 7, '#9a6a3c', 0.8));
    }
  } else if (!woodcock) {
    // Fan half spread, with the band that names the bird.
    for (let i = 0; i < 9; i++) {
      const a = -0.62 + i * 0.15;
      const tip: Pt = [268 + Math.cos(a) * 92, 158 + Math.sin(a) * 92];
      feather(pen, [262, 152 + i * 2.4], tip, 10, spruce ? '#2a2522' : mix(main, second, 0.25));
      pen.detail(() => {
        const cross = (t: number, w: number, c: string, al: number) => {
          const cx = 268 + Math.cos(a) * 92 * t;
          const cy = 158 + Math.sin(a) * 92 * t;
          pen.ink([[cx - Math.sin(a) * -9, cy - Math.cos(a) * 9], [cx, cy], [cx - Math.sin(a) * 9, cy + Math.cos(a) * 9]], w, c, al);
        };
        if (spruce) cross(0.93, 6, '#a8683c', 0.9);
        else {
          cross(0.8, 9, accent, 0.9);
          cross(0.93, 3, light(second, 0.3), 0.9);
          cross(0.55, 2, dark(main, 0.5), 0.5);
        }
      });
    }
  } else {
    for (const d of [-6, 2, 9]) feather(pen, [270, 178 + d], [306, 196 + d * 1.2], 8, dark(main, 0.3));
  }

  const legTop = turkey ? 196 : 206;
  for (const x of [196, 222]) {
    const c = turkey ? '#a8705c' : woodcock ? '#c49a80' : '#8a7a62';
    pen.limb([[x + 4, legTop, turkey ? 11 : 8], [x + 2, legTop + 20, turkey ? 5 : 4.5], [x - 2, ground - 8, 3], [x - 2, ground, 3]], c, { line: 1 });
    for (const d of [-15, -7, 9]) pen.ink([[x - 2, ground - 2], [x - 2 + d * 0.6, ground + 1], [x - 2 + d, ground + 4]], 3, dark(c, 0.2), 0.95);
  }

  const contour: P[] = turkey
    ? [[96, 48], [104, 40], [114, 42], [120, 52], [122, 74], [132, 98], [156, 112], [196, 112], [240, 124], [280, 148], [288, 170], [262, 194], [222, 210], [180, 208], [144, 190], [120, 158], [110, 120], [106, 84], [102, 64]]
    : woodcock
      ? [[104, 118], [112, 100], [130, 92], [150, 98], [166, 112], [200, 122], [244, 142], [280, 172], [286, 188], [258, 208], [214, 220], [168, 216], [132, 196], [112, 166], [106, 140]]
      : [[98, 92], [104, 78], [118, 66], [128, 58], [132, 70], [146, 84], [154, 106], [176, 120], [214, 120], [252, 134], [280, 158], [278, 186], [250, 208], [206, 218], [164, 212], [132, 190], [118, 156], [118, 126], [108, 110]];
  const body = pen.curve(contour, true);
  pen.wash(body, main, { shade: 0.2 });
  pen.detail(() => pen.clip(body, () => {
    if (turkey) {
      pen.fill(pen.curve([[90, 36], [126, 36], [128, 84], [122, 104], [104, 100]], true), '#a8998e', 1);
      pen.blush(108, 78, 12, 22, accent, 0.8);
      pen.blush(110, 48, 12, 9, '#7d8fa0', 0.6);
      pen.blush(200, 150, 70, 34, '#8a5f34', 0.45, 0.3);
      pen.blush(160, 160, 40, 30, '#4f6a58', 0.3);
    } else {
      pen.fill(pen.curve([[108, 126], [128, 134], [150, 176], [214, 198], [290, 176], [280, 230], [140, 230], [100, 170]], true), spruce ? second : light(second, 0.1), 0.92);
      if (spruce) for (let i = 0; i < 26; i++) pen.dot(140 + pen.range(0, 120), 178 + pen.range(0, 34), 2.2, '#efe9da', 0.85);
    }
    // Barred and scalloped plumage.
    const rows = turkey ? 9 : 8;
    for (let row = 0; row < rows; row++) {
      for (let k = 0; k < 12; k++) {
        const x = (turkey ? 116 : 122) + k * 14 + (row % 2) * 7;
        const y = (turkey ? 104 : 116) + row * 12 + k * 3.4;
        pen.ink(pen.curve([[x - 6, y - 2], [x, y + 4], [x + 6, y - 1]]), turkey ? 1.8 : 1.5, dark(main, 0.6), 0.55);
        if (!spruce && row % 2) pen.dot(x, y + 1, 1.5, light(second, 0.25), 0.6);
      }
    }
    if (woodcock) for (let i = 0; i < 4; i++) pen.ink(pen.curve([[158 + i * 4, 112 + i * 10], [204, 126 + i * 12], [270, 170 + i * 8]]), 3, i % 2 ? '#3a2c22' : '#b9b0a0', 0.7);
    if (/ruffed/.test(r.id)) pen.fill(pen.curve([[118, 108], [136, 104], [150, 116], [146, 136], [128, 134]], true), accent, 0.92);
  }));
  pen.outline(body, 1.5);
  if (!turkey && !woodcock) pen.fur([[112, 70], [120, 62], [128, 60], [134, 70]], 12, 5, -0.9, INK, 1.4, 0.7);

  // Wing.
  const w0 = turkey ? 150 : woodcock ? 160 : 158;
  const wing = pen.curve([[w0, 138], [w0 + 34, 128], [w0 + 78, 142], [w0 + 112, 172], [w0 + 106, 188], [w0 + 66, 192], [w0 + 26, 180], [w0 + 4, 160]], true);
  pen.wash(wing, mix(main, turkey ? '#6a4a30' : second, 0.18), { shade: 0.28 });
  pen.detail(() => pen.clip(wing, () => {
    for (let i = 0; i < 7; i++) pen.ink(pen.curve([[w0 + 30, 146 + i * 7], [w0 + 70, 154 + i * 6], [w0 + 112, 176 + i * 3]]), 1, INK, 0.55);
    for (let i = 0; i < 16; i++) pen.line(w0 + 10 + i * 6.5, 134 + i * 2, w0 + 6 + i * 6.5, 146 + i * 2.4, 1.6, i % 2 ? light(second, 0.2) : dark(main, 0.55), 0.55);
  }));
  pen.outline(wing, 1.2);

  // Head.
  const [hx, hy]: Pt = turkey ? [107, 51] : woodcock ? [130, 110] : [114, 86];
  if (woodcock) {
    const bill = pen.curve([[108, 114, 1], [70, 130], [36, 147, 1], [40, 151], [74, 137], [108, 127, 1]], true);
    pen.wash(bill, '#b8906a', { shade: 0.3 });
    pen.outline(bill, 1.1);
    pen.detail(() => { for (let i = 0; i < 3; i++) pen.ink([[138 + i * 7, 93 + i * 4], [136 + i * 8, 102 + i * 4]], 5, accent, 0.9); });
  } else {
    const [bx, by]: Pt = turkey ? [98, 50] : [100, 90];
    const bill = pen.curve([[bx + 2, by - 5, 1], [bx - 9, by - 3], [bx - 15, by + 5, 1], [bx - 5, by + 5], [bx + 3, by + 6, 1]], true);
    pen.wash(bill, turkey ? '#cbb48a' : '#3a332e', { shade: 0.25 });
    pen.outline(bill, 1.1);
    if (turkey) {
      const snood = pen.curve([[96, 48], [90, 56], [90, 68], [94, 68], [97, 58]], true);
      pen.wash(snood, accent, {});
      pen.outline(snood, 0.9);
      for (const [x, y, s] of [[112, 86, 5], [114, 95, 6], [110, 101, 5]] as Array<[number, number, number]>) pen.shape(pen.ellipse(x, y, s, s * 0.9, 0, 10), accent, { line: 0.8 });
      pen.ink(pen.curve([[126, 134], [120, 158], [118, 180]]), 4, '#211c19', 0.95);
    }
    if (spruce) pen.detail(() => pen.fill(pen.curve([[106, 78], [116, 74], [124, 79], [115, 81]], true), accent, 1));
  }
  pen.detail(() => {
    pen.fill(pen.ellipse(hx, hy, woodcock ? 8.6 : 6, woodcock ? 8.2 : 5.6), light(turkey ? '#a8998e' : main, 0.45), 0.8);
    pen.eye(hx, hy, woodcock ? 6.6 : 4.2);
  });
}

function hawk(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  perch(pen, 250, 60, 340, -6);
  // Broad tail bands hang below the perch.
  for (let i = 0; i < 4; i++) {
    const b: Pt = [226 + i * 6, 206];
    const t: Pt = [252 + i * 9, 294 - i * 2];
    feather(pen, b, t, 9, '#2f2620');
    pen.detail(() => {
      for (const k of [0.45, 0.72, 0.97]) {
        const x = b[0] + (t[0] - b[0]) * k;
        const y = b[1] + (t[1] - b[1]) * k;
        pen.ink([[x - 8, y + 2], [x, y], [x + 8, y - 2]], k > 0.9 ? 2.5 : 8, '#ece4d2', 0.95);
      }
    });
  }
  const body = pen.curve([[150, 62], [158, 44], [178, 34], [202, 40], [214, 60], [222, 84], [240, 116], [248, 160], [240, 204], [216, 226], [188, 224], [166, 200], [154, 164], [152, 124], [158, 96], [152, 80]], true);
  pen.wash(body, main, { shade: 0.15 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[148, 82], [168, 86], [184, 112], [192, 160], [206, 206], [200, 236], [150, 220], [140, 140]], true), light(second, 0.15), 0.96);
    for (let row = 0; row < 11; row++) for (let k = 0; k < 4; k++) {
      const x = 156 + k * 12 + row * 1.6 + (row % 2) * 5;
      const y = 104 + row * 10 + pen.jit(2);
      const a = row < 4 ? 0.85 : 0.6;
      pen.ink(pen.curve([[x - 6, y - 2], [x, y + 3], [x + 6, y - 2]]), row < 4 ? 5 : 3, accent, a);
    }
    pen.fill(pen.curve([[148, 80], [160, 78], [168, 90], [156, 94]], true), '#f0e8d8', 0.85);
  }));
  pen.outline(body, 1.6);
  for (const [b, t] of [[[212, 140], [246, 244]], [[218, 136], [256, 238]], [[224, 132], [262, 226]]] as Array<[Pt, Pt]>) feather(pen, b, t, 9, dark(main, 0.25));
  const wing = pen.curve([[200, 92], [226, 96], [250, 130], [258, 176], [246, 208], [226, 200], [208, 160], [198, 120]], true);
  pen.wash(wing, main, { shade: 0.25 });
  pen.detail(() => pen.clip(wing, () => {
    for (let row = 0; row < 7; row++) for (let k = 0; k < 4; k++) pen.ink(pen.curve([[200 + k * 14 + row * 3, 100 + row * 15], [208 + k * 14 + row * 3, 108 + row * 15], [214 + k * 14 + row * 3, 99 + row * 15]]), 1.2, light(second, 0.1), 0.55);
  }));
  pen.outline(wing, 1.2);
  for (const x of [184, 208]) {
    pen.limb([[x + 2, 204, 11], [x, 226, 6], [x, 240, 4]], x < 190 ? light(second, 0.1) : dark(second, 0.12), { line: 1 });
    for (const d of [-9, -2, 8]) {
      pen.ink([[x, 238], [x + d * 0.6, 243], [x + d, 249]], 4.4, '#d2ac48', 1);
      pen.ink([[x + d, 247], [x + d - 1, 254]], 2.4, INK, 0.95);
    }
  }
  const bill = pen.curve([[156, 58, 1], [142, 58], [134, 68], [136, 78, 1], [143, 72], [156, 74, 1]], true);
  pen.wash(bill, '#3d3732', { glow: 0.5 });
  pen.detail(() => pen.fill(pen.curve([[158, 57], [148, 57], [148, 64], [158, 68]], true), '#d8b44a', 0.95));
  pen.outline(bill, 1.2);
  pen.detail(() => {
    pen.fill(pen.ellipse(168, 60, 7, 6.6), '#c78a3a', 1);
    pen.eye(168, 60, 4.6);
    pen.ink(pen.curve([[156, 54], [168, 52], [180, 57]]), 3, dark(main, 0.5), 0.95);
  });
}

const DRAW: Record<BirdPlan, (pen: Pen, r: FaunaRecord) => void> = { songbird, owl, woodpecker, heron, duck, gamebird, hawk };

export function birdPlan(r: FaunaRecord): BirdPlan {
  const t = `${r.id} ${r.name}`.toLowerCase();
  if (/owl/.test(t) && !/fowl/.test(t)) return 'owl';
  if (/woodpecker|sapsucker|flicker/.test(t)) return 'woodpecker';
  if (/heron|egret|bittern/.test(t)) return 'heron';
  if (/duck|merganser|mallard|goose|loon|teal|grebe/.test(t)) return 'duck';
  if (/grouse|turkey|woodcock|snipe|partridge|quail/.test(t)) return 'gamebird';
  if (/hawk|falcon|eagle|osprey|kestrel|harrier|merlin|vulture/.test(t)) return 'hawk';
  return 'songbird';
}

export function drawBird(pen: Pen, r: FaunaRecord): void {
  (NEIGHBOUR_BIRDS[r.id] ?? DRAW[birdPlan(r)])(pen, r);
}
