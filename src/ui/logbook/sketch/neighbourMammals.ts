/** Field sketches of the everyday mammals that no existing build suits. All face left. */
import type { FaunaRecord } from '../../../nature/types';
import { ear, paw } from './mammals';
import { INK, dark, light, mix, type Pen, type Pt } from './pen';

const GROUND = 262;

function whiskers(pen: Pen, x: number, y: number, l: number): void {
  for (const d of [-4, 1, 6]) pen.ink([[x, y], [x - l * 0.5, y + d], [x - l, y + d * 2.4]], 0.7, INK, 0.5);
}

function raccoon(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(GROUND, 70, 340);
  pen.limb([[176, 200, 15], [184, 232, 9], [182, 254, 7]], dark(main, 0.35), { openTop: false });
  paw(pen, 180, GROUND - 2, 1, dark(main, 0.4));
  pen.limb([[270, 192, 22], [258, 226, 12], [262, 252, 8]], dark(main, 0.35), { openTop: false });
  paw(pen, 258, GROUND - 2, 1, dark(main, 0.4));
  const tail = pen.curve([[284, 172], [314, 184], [346, 206], [372, 232], [370, 246], [350, 244], [318, 228], [286, 206]], true);
  pen.wash(tail, light(main, 0.3), { shade: 0.3 });
  pen.detail(() => pen.clip(tail, () => {
    for (let i = 0; i < 5; i++) pen.ink(pen.curve([[310 + i * 14, 168 + i * 11], [302 + i * 14, 196 + i * 10], [290 + i * 15, 222 + i * 9]]), 9, accent, 0.92);
    pen.blush(368, 238, 14, 12, accent, 1);
  }));
  pen.outline(tail, 1.2);
  pen.fur(tail, 8, 4, 0.6, dark(main, 0.5), 0.9, 0.6);
  const body = pen.curve([[96, 164], [112, 148], [138, 142], [168, 130], [206, 114], [250, 114], [286, 134], [302, 168], [294, 200], [262, 214], [214, 214], [174, 216], [142, 204], [118, 190]], true);
  pen.wash(body, main, { shade: 0.34, glow: 0.4 });
  pen.detail(() => pen.clip(body, () => {
    pen.coat(body, 340, 0.4, 13, dark(main, 0.6), 0.34);
    pen.coat(body, 150, 0.4, 12, light(second, 0.2), 0.36);
  }));
  pen.outline(body, 1.5);
  pen.fur(pen.curve([[168, 130], [206, 114], [250, 114], [286, 134]]), 8, 5, -0.5, INK, 0.9, 0.6);
  pen.limb([[152, 190, 16], [148, 226, 9], [142, 252, 7]], mix(main, accent, 0.25), { from: main });
  paw(pen, 139, GROUND + 1, 1.15, accent, true);
  pen.limb([[276, 184, 25], [270, 222, 14], [286, 240, 9], [284, 253, 8]], mix(main, accent, 0.15), { from: main });
  paw(pen, 280, GROUND + 1, 1.3, accent, true);
  ear(pen, [[118, 138, 1], [114, 120], [122, 110], [134, 116], [136, 136, 1]], light(main, 0.25), dark(main, 0.3));
  ear(pen, [[142, 136, 1], [146, 118], [156, 112], [164, 122], [158, 140, 1]], light(main, 0.25), dark(main, 0.3));
  const head = pen.curve([[62, 178], [76, 164], [92, 150], [112, 134], [138, 130], [160, 140], [172, 164], [166, 188], [146, 202], [118, 202], [94, 196], [74, 190]], true);
  pen.wash(head, main, { shade: 0.2 });
  pen.detail(() => pen.clip(head, () => {
    pen.fill(pen.curve([[56, 176], [84, 158], [108, 142], [134, 144], [150, 158], [150, 190], [120, 210], [70, 200]], true), light(second, 0.25), 0.97);
    // The mask, and a dark stripe up the forehead.
    pen.fill(pen.curve([[84, 168], [102, 154], [126, 156], [146, 166], [168, 184], [150, 192], [128, 184], [106, 178], [90, 180]], true), accent, 0.95);
    pen.ink(pen.curve([[78, 170], [100, 146], [122, 128]]), 6, accent, 0.75);
  }));
  pen.outline(head, 1.4);
  pen.fur(head.slice(Math.floor(head.length * 0.5), Math.floor(head.length * 0.75)), 9, 4, 0.6, INK, 0.9, 0.6);
  pen.detail(() => {
    pen.fill(pen.ellipse(114, 168, 6, 5.4), light(main, 0.3), 0.6);
    pen.eye(114, 168, 4.2, '#0f0c0b');
    pen.fill(pen.ellipse(64, 178, 6, 4.8), '#17120f', 1);
    pen.ink(pen.curve([[68, 188], [84, 192], [102, 188]]), 1, INK, 0.75);
    whiskers(pen, 80, 184, 38);
  });
}

function skunk(pen: Pen, r: FaunaRecord): void {
  const { second } = r.colors;
  const main = light(r.colors.main, 0.08);
  pen.ground(GROUND - 4, 70, 330);
  for (const x of [168, 256]) paw(pen, x, GROUND - 6, 0.85, dark(main, 0.3));
  // Plume held up and falling over.
  const tail = pen.curve([[272, 186], [288, 160], [292, 122], [304, 84], [330, 58], [356, 62], [366, 90], [356, 120], [344, 156], [322, 190], [292, 212]], true);
  pen.wash(tail, main, { shade: 0.2 });
  pen.detail(() => pen.clip(tail, () => {
    pen.ink(pen.curve([[284, 190], [304, 150], [316, 108], [334, 74]]), 17, second, 0.92);
    pen.coat(tail, 130, -1.2, 22, light(main, 0.5), 0.45);
    pen.coat(tail, 60, -1.2, 22, second, 0.7);
  }));
  pen.outline(tail, 1.2);
  pen.fur(tail, 14, 4, 0.5, INK, 1, 0.7);
  const body = pen.curve([[62, 208], [74, 196], [92, 184], [112, 176], [140, 172], [176, 158], [216, 146], [254, 152], [280, 176], [286, 206], [270, 232], [226, 240], [178, 240], [138, 234], [108, 226], [80, 220]], true);
  pen.wash(body, main, { shade: 0.2, glow: 0.5 });
  pen.detail(() => pen.clip(body, () => {
    pen.ink(pen.curve([[104, 182], [128, 172], [156, 170], [196, 162], [240, 166], [282, 190]]), 15, second, 0.97);
    pen.ink(pen.curve([[138, 166], [160, 160], [200, 148], [250, 150]]), 6, main, 1);
    pen.ink(pen.curve([[68, 204], [84, 192], [98, 182]]), 3, second, 0.95);
    pen.coat(body, 220, 0.3, 12, light(main, 0.45), 0.3);
  }));
  pen.outline(body, 1.5);
  pen.limb([[142, 216, 13], [138, 240, 8], [134, 252, 7]], main);
  paw(pen, 131, GROUND, 1, main, true);
  pen.limb([[252, 210, 20], [250, 238, 11], [248, 252, 8]], main);
  paw(pen, 244, GROUND, 1.1, main, true);
  ear(pen, [[106, 188, 1], [102, 178], [110, 172], [118, 178], [118, 188, 1]], main);
  pen.detail(() => {
    pen.fill(pen.ellipse(88, 202, 4.8, 4.4), light(main, 0.4), 0.7);
    pen.eye(88, 202, 3.4, '#0c0a0b');
    pen.fill(pen.ellipse(62, 208, 5, 4.2), '#2b2324', 1);
    pen.ink(pen.curve([[68, 216], [80, 219], [94, 216]]), 1, light(main, 0.5), 0.7);
  });
}

/** Bolt upright beside its hole. */
function woodchuck(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(GROUND + 2, 90, 320);
  pen.detail(() => pen.shape([[270, 264], [292, 248], [322, 242], [352, 250], [372, 266]], '#8a6a4a', { line: 1.1 }));
  pen.grass(318, GROUND + 4, 9, 34);
  const tail = pen.shape([[252, 236], [278, 234], [304, 242], [312, 254], [290, 260], [258, 256]], accent, { line: 1.2 });
  pen.fur(tail, 9, 4, 0.4, INK, 0.9, 0.6);
  const body = pen.curve([[142, 72], [154, 56], [176, 48], [198, 56], [210, 76], [222, 104], [246, 142], [260, 188], [256, 232], [232, 258], [190, 262], [160, 252], [146, 222], [148, 182], [156, 142], [156, 112], [146, 96]], true);
  pen.wash(body, main, { shade: 0.32, glow: 0.4 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[138, 110], [164, 116], [178, 160], [178, 220], [184, 268], [136, 268], [136, 170]], true), second, 0.7);
    pen.fill(pen.curve([[140, 64], [170, 40], [206, 52], [212, 84], [186, 70], [158, 68]], true), dark(accent, 0.05), 0.6);
    pen.coat(body, 360, 1.2, 12, light(main, 0.6), 0.4);
    pen.coat(body, 200, 1.2, 12, dark(main, 0.6), 0.32);
    pen.blush(146, 82, 14, 12, light(second, 0.4), 0.85);
  }));
  pen.outline(body, 1.6);
  pen.ink(pen.curve([[246, 186], [218, 198], [208, 228], [222, 256]]), 1.2, INK, 0.55);
  paw(pen, 196, GROUND + 3, 1.5, accent, true);
  pen.limb([[178, 128, 13], [166, 154, 8], [150, 162, 6]], mix(main, second, 0.3), { from: main });
  pen.detail(() => { for (const d of [-5, 0, 5]) pen.ink([[152, 162 + d * 0.5], [144, 166 + d * 0.7], [139, 172 + d]], 3, accent, 1); });
  ear(pen, [[186, 60, 1], [184, 48], [194, 44], [202, 52], [198, 64, 1]], dark(main, 0.15), dark(second, 0.2));
  pen.detail(() => {
    pen.eye(168, 72, 4.2);
    pen.fill(pen.curve([[138, 76], [146, 70], [150, 78], [142, 84]], true), '#1c1412', 1);
    pen.ink(pen.curve([[146, 92], [156, 94], [166, 90]]), 1.1, INK, 0.75);
    whiskers(pen, 150, 84, 30);
  });
}

function ermine(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(250, 70, 340);
  const tail = pen.limb([[264, 196, 6.5], [296, 208, 5], [330, 226, 6], [360, 238, 2]], main, { openTop: false, line: 1.1 });
  pen.detail(() => pen.clip(tail, () => pen.fill([[322, 200], [380, 200], [380, 260], [316, 260]], accent, 0.97)));
  const leg = light(second, 0.1);
  for (const [x, y] of [[172, 206], [256, 208]] as Pt[]) {
    pen.limb([[x, y, 7], [x + 4, y + 20, 4], [x + 2, 243, 3.6]], dark(leg, 0.25), { openTop: false });
    paw(pen, x + 1, 247, 0.62, dark(leg, 0.2));
  }
  const body = pen.curve([[82, 132], [92, 120], [108, 112], [126, 114], [140, 128], [152, 150], [176, 166], [206, 162], [238, 160], [262, 174], [272, 196], [260, 214], [228, 212], [196, 206], [168, 208], [148, 196], [134, 174], [122, 154], [104, 146], [90, 142]], true);
  pen.wash(body, main, { shade: 0.25, glow: 0.45 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[80, 138], [104, 138], [126, 146], [140, 172], [156, 192], [196, 200], [256, 206], [250, 226], [160, 222], [130, 186], [110, 156], [84, 150]], true), second, 0.98);
    pen.coat(body, 200, 0.4, 8, dark(main, 0.5), 0.26);
  }));
  pen.outline(body, 1.4);
  pen.limb([[156, 196, 8.5], [150, 220, 4.8], [146, 243, 4]], leg, { from: main });
  paw(pen, 144, 250, 0.72, leg);
  pen.limb([[254, 194, 12], [246, 220, 6], [260, 234, 4.4], [260, 244, 4]], main);
  paw(pen, 257, 250, 0.76, leg);
  ear(pen, [[114, 120, 1], [112, 108], [120, 102], [130, 108], [128, 122, 1]], light(main, 0.15), light(second, 0.1));
  pen.detail(() => {
    pen.eye(102, 126, 3.6);
    pen.fill(pen.ellipse(83, 132, 3.8, 3.2), '#2a1c18', 1);
    pen.ink(pen.curve([[85, 138], [94, 140], [104, 137]]), 0.9, INK, 0.7);
    whiskers(pen, 92, 136, 26);
    // Winter dress, noted small in the corner.
    const white = '#f7f5ee';
    pen.limb([[300, 74, 11], [326, 70, 12], [354, 78, 10], [372, 88, 4]], white, { openTop: false, line: 1.1 });
    pen.shape([[284, 72], [290, 62], [304, 60], [312, 70], [304, 82], [290, 80]], white, { line: 1.1 });
    for (const x of [312, 350]) pen.limb([[x, 80, 5], [x - 1, 96, 3.4]], white, { openTop: false, line: 1 });
    pen.ink(pen.curve([[368, 88], [382, 92], [392, 90]]), 5, INK, 0.7);
    pen.ink(pen.curve([[368, 88], [382, 92], [388, 91]]), 3.6, white, 1);
    pen.ink([[384, 92], [390, 91], [398, 88]], 5.4, accent, 1);
    pen.dot(292, 69, 1.6, INK, 1);
  });
}

/** Gliding, seen from the branch it left. */
function flyingSquirrel(pen: Pen, r: FaunaRecord): void {
  const { main, second } = r.colors;
  const tail = pen.curve([[262, 158], [296, 158], [340, 172], [376, 194], [384, 212], [360, 216], [318, 208], [278, 194], [258, 180]], true);
  pen.wash(tail, mix(main, second, 0.3), { shade: 0.2 });
  pen.detail(() => pen.clip(tail, () => {
    pen.ink(pen.curve([[262, 170], [320, 188], [380, 208]]), 2, dark(main, 0.4), 0.7);
    for (let i = 0; i < 22; i++) {
      const x = 272 + i * 5;
      const y = 173 + i * 1.6;
      pen.ink([[x, y], [x + 6, y - 9], [x + 13, y - 15]], 0.9, INK, 0.4);
      pen.ink([[x, y], [x + 8, y + 7], [x + 16, y + 11]], 0.9, INK, 0.4);
    }
  }));
  pen.outline(tail, 1.2);
  // Skin stretched from wrist to ankle on both sides.
  const skin = pen.curve([[118, 72, 1], [150, 98], [196, 112], [244, 104], [290, 78, 1], [280, 124], [268, 168], [286, 214], [304, 256, 1], [258, 236], [206, 224], [158, 232], [112, 252, 1], [132, 206], [138, 164], [132, 118]], true);
  pen.wash(skin, mix(main, second, 0.35), { shade: 0.15, glow: 0.4 });
  pen.detail(() => pen.clip(skin, () => {
    for (let i = 0; i < 13; i++) {
      pen.ink(pen.curve([[146 + i * 10, 92], [150 + i * 10, 122], [148 + i * 10, 146]]), 0.8, dark(main, 0.5), 0.35);
      pen.ink(pen.curve([[146 + i * 10, 184], [150 + i * 10, 206], [146 + i * 10, 234]]), 0.8, dark(main, 0.5), 0.35);
    }
  }));
  pen.outline(skin, 1.4);
  for (const [x0, y0, x1, y1] of [[150, 142, 116, 72], [150, 184, 110, 252], [256, 146, 292, 76], [256, 186, 306, 258]]) {
    pen.limb([[x0, y0, 9], [(x0 + x1) / 2 + 3, (y0 + y1) / 2, 6], [x1, y1, 4.4]], light(main, 0.08), { line: 1.1, from: main });
    const down = Math.sign(y1 - 160);
    const out = Math.sign(x1 - 200);
    pen.detail(() => { for (const d of [-5, 0, 5]) pen.ink([[x1, y1], [x1 + out * 5 + d * 0.6, y1 + down * 5], [x1 + out * 8 + d, y1 + down * 9]], 2.4, '#c9a08e', 1); });
  }
  const body = pen.curve([[92, 164], [106, 146], [130, 138], [170, 134], [220, 136], [256, 148], [270, 170], [252, 188], [214, 198], [166, 196], [128, 190], [104, 182]], true);
  pen.wash(body, main, { shade: 0.3 });
  pen.coat(body, 260, 0.05, 9, dark(main, 0.5), 0.28);
  pen.outline(body, 1.4);
  for (const s of [-1, 1]) ear(pen, [[134, 164 + s * 22, 1], [130, 164 + s * 36], [142, 164 + s * 42], [152, 164 + s * 34], [150, 164 + s * 24, 1]], light(main, 0.1), second);
  pen.detail(() => {
    for (const s of [-1, 1]) {
      pen.fill(pen.ellipse(114, 164 + s * 15, 8, 6.6), light(second, 0.2), 0.7);
      pen.eye(113, 164 + s * 15, 6.4);
      for (const d of [4, 10]) pen.ink([[98, 164 + s * 6], [82, 164 + s * (10 + d)], [68, 164 + s * (14 + d * 2)]], 0.7, INK, 0.5);
    }
    pen.fill(pen.ellipse(92, 164, 3.6, 4), '#a8756a', 1);
  });
}

function mole(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(254, 60, 330);
  pen.detail(() => {
    const heap = pen.shape([[288, 260], [306, 236], [334, 224], [362, 236], [380, 260]], '#4f4032', { line: 1.1 });
    pen.stipple(heap, 60, '#1f1813', 0.8, 2.2, 0.7);
  });
  const tail = pen.limb([[270, 212, 5], [292, 222, 9], [318, 226, 8], [344, 224, 2]], mix(main, second, 0.5), { openTop: false, line: 1.1 });
  pen.detail(() => pen.clip(tail, () => { for (let i = 0; i < 13; i++) pen.line(276 + i * 5, 206, 274 + i * 5, 240, 0.9, INK, 0.5); }));
  pen.fur(tail, 5, 6, 0.6, INK, 0.7, 0.5);
  pen.limb([[254, 226, 10], [262, 242, 7], [248, 250, 5]], accent, { openTop: false, line: 1.1 });
  const body = pen.curve([[82, 208], [98, 196], [120, 182], [156, 170], [202, 164], [246, 174], [272, 198], [274, 224], [250, 242], [204, 248], [158, 246], [120, 236], [96, 224]], true);
  pen.wash(body, main, { shade: 0.2, glow: 0.55 });
  pen.detail(() => pen.clip(body, () => {
    pen.coat(body, 420, 1.2, 7, light(main, 0.45), 0.34);
    pen.coat(body, 200, 1.2, 7, '#0f0c0b', 0.4);
  }));
  pen.outline(body, 1.5);
  // Spade of a hand, palm turned out.
  const hand = pen.shape([[146, 222], [128, 224], [112, 234], [108, 246], [120, 256], [142, 256], [156, 244]], accent, { line: 1.4 });
  pen.hatch(hand, 0.7, 5, 0.3);
  pen.detail(() => {
    for (const [x, y, dx, dy] of [[112, 234, -13, -2], [108, 241, -15, 3], [110, 249, -14, 8], [118, 255, -10, 11], [130, 257, -4, 11]]) {
      const claw: Pt[] = [[x, y], [x + dx * 0.6, y + dy * 0.5], [x + dx, y + dy]];
      pen.ink(claw, 4.6, INK, 0.7);
      pen.ink(claw, 3.4, '#e6d5bc', 1);
    }
  });
  // Twenty-two feelers round the nostrils.
  const [nx, ny]: Pt = [74, 208];
  for (let i = 0; i < 22; i++) {
    const a = ((i + 0.5) / 22) * Math.PI * 2;
    const l = 17 + (i % 3) * 2.4;
    const line: Pt[] = [[nx + Math.cos(a) * 5, ny + Math.sin(a) * 6], [nx + Math.cos(a) * l * 0.55 - 2, ny + Math.sin(a) * l * 0.7], [nx + Math.cos(a) * l * 0.8 - 5, ny + Math.sin(a) * l]];
    pen.ink(line, 4.6, INK, 0.75, false);
    pen.ink(line, 3, i % 2 ? accent : light(accent, 0.2), 1, false);
  }
  pen.shape(pen.ellipse(nx, ny, 7, 8), light(accent, 0.1), { line: 1 });
  pen.detail(() => {
    for (const d of [-2, 3]) pen.dot(nx - 3, ny + d, 1.4, '#3a1c1a', 1);
    pen.dot(112, 198, 1.8, '#0c0a09', 1);
  });
}

export const NEIGHBOUR_MAMMALS: Record<string, (pen: Pen, r: FaunaRecord) => void> = {
  raccoon,
  striped_skunk: skunk,
  woodchuck,
  ermine,
  northern_flying_squirrel: flyingSquirrel,
  star_nosed_mole: mole,
};
