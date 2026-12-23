/** Field sketches of mammals, facing left, built like an artist's drawing: far limbs, body, near limbs, then the head. */
import type { FaunaRecord } from '../../../nature/types';
import { NEIGHBOUR_MAMMALS } from './neighbourMammals';
import { INK, dark, light, luma, mix, type Joint, type P, type Pen, type Pt } from './pen';

export type MammalPlan =
  | 'deer' | 'moose' | 'bear' | 'fox' | 'cat' | 'weasel' | 'rodent' | 'hare' | 'porcupine' | 'beaver' | 'bat';

const GROUND = 268;

function hoof(pen: Pen, x: number, y: number, s: number): void {
  const poly = pen.curve([[x - 5 * s, y - 8 * s, 1], [x + 4 * s, y - 8 * s, 1], [x + 4 * s, y, 1], [x - 8 * s, y, 1]], true);
  pen.fill(poly, '#2a221c', 0.95);
}

export function paw(pen: Pen, x: number, y: number, s: number, color: string, claws = false): void {
  const poly = pen.curve([[x + 8 * s, y - 9 * s], [x - 4 * s, y - 9 * s], [x - 13 * s, y - 4 * s], [x - 13 * s, y], [x + 8 * s, y + 0.5]], true);
  pen.wash(poly, color, { shade: 0.2, edge: 0.1 });
  pen.outline(poly, 1.1);
  pen.detail(() => {
    for (const d of [-9, -5, -1]) pen.line(x + d * s, y - 5 * s, x + (d - 1) * s, y, 0.8, INK, 0.7);
    if (claws) for (const d of [-14, -11, -7]) pen.ink([[x + d * s, y - 3 * s], [x + (d - 3) * s, y - 1 * s], [x + (d - 5) * s, y + 1]], 1.7, '#d8ccb0', 0.95);
  });
}

export function ear(pen: Pen, pts: P[], color: string, inner?: string): void {
  const poly = pen.shape(pts, color, { line: 1.2, shade: 0.15 });
  if (inner && !pen.flat) {
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    pen.fill(poly.map(([x, y]) => [cx + (x - cx) * 0.56, cy + (y - cy) * 0.66] as Pt), inner, 0.75);
  }
}

function antler(pen: Pen, beam: Pt[], tines: Array<[number, Pt]>, color: string, w = 5): void {
  const c = pen.curve(beam);
  pen.ink(c, w + 1.8, INK, 0.9);
  for (const [i, tip] of tines) pen.ink(pen.curve([beam[i], [(beam[i][0] + tip[0]) / 2 - 3, (beam[i][1] + tip[1]) / 2 + 2], tip]), w * 0.75 + 1.6, INK, 0.9);
  pen.ink(c, w, color, 1);
  for (const [i, tip] of tines) pen.ink(pen.curve([beam[i], [(beam[i][0] + tip[0]) / 2 - 3, (beam[i][1] + tip[1]) / 2 + 2], tip]), w * 0.75, color, 1);
}

function deer(pen: Pen, r: FaunaRecord): void {
  const { main, second } = r.colors;
  const far = dark(main, 0.32);
  pen.ground(GROUND + 2, 110, 330);
  pen.grass(330, GROUND + 6, 8, 26);
  const foreFar: Joint[] = [[192, 166, 14], [196, 200, 7], [199, 222, 5.5], [201, 246, 4], [203, 260, 4]];
  const hindFar: Joint[] = [[286, 150, 22], [272, 184, 13], [289, 214, 6.4], [281, 244, 4.2], [278, 260, 4.2]];
  pen.limb(foreFar, far, { openTop: false });
  hoof(pen, 203, GROUND - 2, 0.9);
  pen.limb(hindFar, far, { openTop: false });
  hoof(pen, 278, GROUND - 2, 0.9);

  antler(pen, [[122, 42], [130, 26], [122, 8], [100, 4]], [[1, [116, 14]], [2, [112, -10]]], '#a08a68', 4);
  const body = pen.curve(
    [[62, 82], [68, 73], [84, 65], [98, 53], [110, 46], [124, 48], [134, 62], [146, 84], [166, 100], [190, 106], [226, 112], [262, 107], [288, 112], [304, 128], [308, 152], [298, 176], [272, 186], [236, 190], [200, 194], [174, 188], [156, 168], [142, 142], [128, 116], [114, 100], [100, 96], [84, 97], [68, 95]],
    true,
  );
  pen.wash(body, main, { shade: 0.32 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[150, 176], [200, 186], [262, 180], [292, 182], [280, 206], [160, 206]], true), second, 0.75);
    pen.blush(116, 104, 14, 10, second, 0.9);
    pen.blush(66, 90, 12, 8, second, 0.9);
    pen.blush(132, 124, 8, 16, light(main, 0.5), 0.5, -0.5);
    pen.blush(302, 144, 12, 20, second, 0.7);
    pen.coat(body, 260, 0.25, 9, dark(main, 0.5), 0.22);
    pen.blush(176, 140, 16, 34, dark(main, 0.5), 0.18);
  }));
  pen.outline(body, 1.5);
  const tail = pen.shape([[300, 118], [312, 122], [320, 142], [316, 160], [308, 154], [302, 136]], main, {});
  pen.detail(() => pen.clip(tail, () => pen.blush(318, 148, 7, 18, second, 1)));

  pen.limb([[178, 164, 17], [175, 198, 8], [174, 222, 6], [172, 246, 4.4], [170, 260, 4.6]], main);
  hoof(pen, 170, GROUND, 1);
  pen.limb([[284, 146, 22], [274, 178, 18], [296, 212, 7.4], [292, 242, 4.8], [288, 260, 4.8]], main);
  hoof(pen, 288, GROUND, 1);
  pen.detail(() => pen.ink(pen.curve([[262, 154], [260, 172], [268, 186]]), 1, INK, 0.35));

  // Head: ears, eye, nose.
  antler(pen, [[114, 46], [116, 28], [104, 12], [82, 12]], [[1, [98, 20]], [2, [94, -6]]], '#b8a27c', 4.6);
  ear(pen, [[118, 50, 1], [132, 36], [152, 32], [150, 44], [134, 56]], main, light(second, 0.1));
  pen.detail(() => {
    pen.fill(pen.ellipse(97, 66, 5.4, 4.6, -0.3), second, 0.4);
    pen.eye(97, 66, 3.7);
    pen.fill(pen.curve([[60, 80], [68, 74], [72, 80], [66, 86]], true), '#241c18', 0.95);
    pen.ink(pen.curve([[64, 89], [74, 90], [84, 88]]), 1, INK, 0.7);
  });
}

function moose(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const leg = light(second, 0.24);
  pen.ground(GROUND + 6, 90, 340);
  pen.limb([[184, 156, 17], [192, 190, 9.5], [196, 220, 7.4], [196, 252, 5.4], [198, 266, 5.6]], dark(leg, 0.25), { openTop: false });
  hoof(pen, 198, GROUND + 4, 1.1);
  pen.limb([[290, 140, 25], [276, 180, 14], [298, 214, 8], [288, 248, 5.6], [286, 266, 5.6]], dark(leg, 0.25), { openTop: false });
  hoof(pen, 286, GROUND + 4, 1.1);

  // Far palm, behind the head.
  const palm = (dx: number, dy: number, c: string) => {
    const poly = pen.curve(
      [[112 + dx, 64 + dy], [104 + dx, 50 + dy], [84 + dx, 50 + dy], [70 + dx, 40 + dy, 1], [84 + dx, 40 + dy], [92 + dx, 32 + dy], [84 + dx, 14 + dy, 1], [100 + dx, 26 + dy], [106 + dx, 4 + dy, 1], [116 + dx, 22 + dy], [130 + dx, -2 + dy, 1], [132 + dx, 20 + dy], [152 + dx, 4 + dy, 1], [146 + dx, 26 + dy], [168 + dx, 18 + dy, 1], [150 + dx, 40 + dy], [130 + dx, 52 + dy], [120 + dx, 66 + dy]],
      true,
    );
    pen.wash(poly, c, { shade: 0.25 });
    pen.outline(poly, 1.3);
    pen.detail(() => pen.clip(poly, () => {
      for (let i = 0; i < 7; i++) pen.ink(pen.curve([[114 + dx, 58 + dy], [112 + dx + i * 4, 40 + dy], [92 + dx + i * 11, 18 + dy]]), 0.9, dark(c, 0.6), 0.4);
    }));
  };
  palm(20, 12, dark(accent, 0.25));

  const body = pen.curve(
    [[46, 122], [48, 108], [62, 96], [80, 82], [98, 70], [116, 68], [130, 78], [146, 84], [166, 76], [186, 74], [208, 86], [240, 100], [272, 102], [298, 110], [310, 128], [308, 154], [294, 174], [262, 178], [226, 184], [192, 184], [166, 176], [146, 156], [130, 134], [112, 122], [96, 120], [80, 128], [64, 138], [50, 136]],
    true,
  );
  pen.wash(body, main, { shade: 0.35, glow: 0.45 });
  pen.detail(() => pen.clip(body, () => {
    pen.coat(body, 300, 0.35, 11, light(main, 0.35), 0.24);
    pen.blush(60, 122, 20, 16, light(second, 0.25), 0.55);
    pen.blush(182, 92, 30, 16, light(main, 0.4), 0.35);
    pen.blush(178, 140, 18, 36, dark(main, 0.5), 0.35);
  }));
  pen.outline(body, 1.6);
  pen.fur(pen.curve([[134, 78], [160, 78], [186, 73], [206, 84]]), 9, 5, -0.6, INK, 1, 0.65);
  // The bell under the throat.
  const bell = pen.shape([[112, 120], [122, 124], [124, 144], [118, 162], [112, 146]], main, { line: 1.1 });
  pen.fur(bell.slice(0, Math.floor(bell.length * 0.7)), 8, 5, 1, INK, 0.9, 0.5);
  pen.shape([[304, 118], [314, 126], [314, 140], [306, 136]], main, { line: 1 });

  pen.limb([[170, 150, 21], [170, 188, 11], [170, 220, 8.4], [168, 252, 6], [166, 266, 6.2]], leg, { from: main });
  hoof(pen, 166, GROUND + 7, 1.2);
  pen.limb([[284, 138, 24], [274, 176, 18], [302, 214, 9], [300, 248, 6.2], [296, 266, 6.2]], leg, { from: main });
  hoof(pen, 296, GROUND + 7, 1.2);
  pen.detail(() => {
    pen.ink(pen.curve([[258, 146], [258, 166], [264, 184]]), 1.1, INK, 0.4);
    pen.ink(pen.curve([[152, 146], [152, 166], [158, 186]]), 1.1, INK, 0.4);
  });

  palm(0, 0, accent);
  ear(pen, [[122, 72, 1], [138, 58], [158, 58], [152, 70], [136, 80]], main, light(second, 0.3));
  pen.detail(() => {
    pen.eye(97, 84, 3.6);
    pen.ink(pen.curve([[88, 82], [96, 78], [104, 82]]), 1.2, INK, 0.7);
    pen.ink(pen.curve([[51, 112], [56, 108], [62, 112], [58, 117]]), 2.6, '#1c1512', 0.95);
    pen.ink(pen.curve([[50, 128], [62, 128], [76, 120]]), 1.3, INK, 0.8);
  });
}

function bear(pen: Pen, r: FaunaRecord): void {
  const { main, accent } = r.colors;
  const far = dark(main, 0.25);
  const lit = mix(main, '#6a6a78', 0.22);
  pen.ground(GROUND + 2, 80, 340);
  pen.limb([[176, 180, 24], [190, 218, 17], [196, 248, 14], [196, 260, 13]], far, { openTop: false });
  paw(pen, 194, GROUND - 2, 1.5, far, true);
  pen.limb([[286, 170, 32], [266, 214, 22], [262, 246, 15], [258, 260, 14]], far, { openTop: false });
  paw(pen, 256, GROUND - 2, 1.5, far, true);
  const body = pen.curve(
    [[44, 142], [50, 130], [68, 120], [80, 102], [98, 90], [118, 90], [142, 98], [172, 92], [206, 84], [246, 86], [284, 98], [310, 122], [320, 156], [312, 190], [284, 208], [240, 216], [200, 214], [168, 206], [144, 192], [122, 172], [100, 162], [80, 160], [62, 158], [48, 154]],
    true,
  );
  pen.wash(body, lit, { shade: 0.4, glow: 0.4 });
  pen.detail(() => pen.clip(body, () => {
    pen.coat(body, 380, 0.45, 11, light(main, 0.38), 0.26, 0.9);
    pen.coat(body, 200, 0.45, 11, '#0f0c0c', 0.4, 1);
    pen.blush(60, 144, 22, 15, accent, 0.98);
    pen.blush(160, 160, 16, 40, '#0f0c0c', 0.35);
  }));
  pen.outline(body, 1.6);
  pen.fur(pen.curve([[240, 214], [200, 214], [168, 206]]), 9, 5, 0.6, main, 1.2, 0.7);
  pen.fur(pen.curve([[142, 98], [172, 92], [206, 84], [246, 86], [284, 98]]), 6, 7, -0.5, main, 1.1, 0.6);

  pen.limb([[158, 176, 29], [150, 218, 19], [146, 246, 16], [144, 260, 15]], lit);
  paw(pen, 142, GROUND + 1, 1.7, lit, true);
  pen.limb([[284, 168, 30], [282, 212, 26], [298, 244, 17], [296, 260, 16]], lit);
  paw(pen, 292, GROUND + 1, 1.7, lit, true);
  pen.detail(() => {
    pen.coat(pen.ellipse(290, 190, 34, 60), 90, 1.4, 11, light(main, 0.38), 0.22);
    pen.coat(pen.ellipse(152, 206, 22, 46), 60, 1.5, 11, light(main, 0.38), 0.22);
  });

  ear(pen, [[92, 94, 1], [88, 80], [96, 72], [108, 76], [108, 92, 1]], lit, dark(accent, 0.4));
  ear(pen, [[116, 94, 1], [118, 80], [130, 78], [136, 90], [128, 100]], lit, dark(accent, 0.4));
  pen.detail(() => {
    pen.fill(pen.curve([[42, 140], [50, 131], [58, 136], [52, 145]], true), '#120f0f', 1);
    pen.dot(49, 137, 1.4, '#7a7470', 0.9);
    pen.ink(pen.curve([[50, 151], [62, 152], [78, 146]]), 1.2, '#120f0f', 0.8);
    pen.eye(82, 122, 3.2, '#2a1a10');
    pen.dot(82, 122, 1.6, '#0c0909', 1);
  });
}

function fox(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(GROUND, 90, 330);
  pen.limb([[178, 178, 12], [192, 208, 6.5], [204, 232, 5], [212, 254, 4.4], [208, 262, 5]], dark(accent, 0.1), { openTop: false });
  pen.limb([[262, 176, 17], [250, 208, 9], [266, 230, 5.4], [256, 256, 4.4], [252, 262, 5]], dark(accent, 0.1), { openTop: false });
  // Brush, as long as the body: tipped with white on the fox, black on the coyote.
  const tip = /coyote/.test(r.id) ? '#211b18' : '#f4efe2';
  const brush = pen.curve([[264, 150], [290, 152], [320, 170], [348, 200], [366, 232], [362, 244], [340, 236], [314, 218], [290, 194], [266, 170]], true);
  pen.wash(brush, main, { shade: 0.35 });
  pen.detail(() => pen.clip(brush, () => {
    pen.fill(pen.curve([[340, 212], [354, 206], [372, 236], [362, 250], [336, 236]], true), tip, 1);
    pen.coat(brush, 120, 0.8, 13, dark(main, 0.55), 0.35);
    pen.blush(316, 204, 26, 9, accent, 0.35, 0.75);
  }));
  pen.outline(brush, 1.2);
  pen.fur(brush.slice(Math.floor(brush.length * 0.5)), 8, 5, 0.5, dark(main, 0.5), 0.9, 0.6);
  const body = pen.curve(
    [[58, 120], [74, 112], [90, 100], [106, 90], [122, 94], [136, 110], [154, 126], [184, 134], [222, 136], [254, 138], [276, 152], [276, 176], [254, 188], [222, 184], [194, 192], [168, 194], [148, 180], [134, 160], [120, 142], [102, 134], [84, 130], [66, 128]],
    true,
  );
  pen.wash(body, main, { shade: 0.3 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[58, 124], [84, 126], [108, 128], [124, 140], [140, 160], [154, 182], [150, 200], [120, 170], [90, 146], [60, 134]], true), second, 0.98);
    pen.fill(pen.curve([[160, 188], [200, 184], [250, 184], [240, 200], [170, 204]], true), second, 0.7);
    pen.coat(body, 260, 0.35, 9, dark(main, 0.5), 0.25);
    pen.blush(200, 138, 60, 8, dark(main, 0.5), 0.25);
  }));
  pen.outline(body, 1.4);
  pen.fur(pen.curve([[122, 144], [136, 164], [152, 184]]), 9, 4, 0.5, INK, 0.8, 0.5);

  const sock = (joints: Joint[]) => void pen.limb(joints, accent, { from: main });
  sock([[170, 170, 15], [164, 204, 8], [156, 230, 5.6], [146, 256, 4.8], [142, 263, 5.4]]);
  sock([[262, 166, 22], [258, 200, 12], [284, 226, 6], [290, 254, 4.8], [286, 263, 5.4]]);
  for (const x of [141, 285]) paw(pen, x, GROUND - 1, 0.75, accent);
  for (const x of [207, 251]) paw(pen, x, GROUND - 3, 0.7, dark(accent, 0.1));

  ear(pen, [[116, 98, 1], [120, 78], [130, 62, 1], [140, 84], [136, 106, 1]], accent, dark(main, 0.2));
  ear(pen, [[98, 96, 1], [98, 76], [106, 58, 1], [120, 78], [120, 98, 1]], main, second);
  pen.detail(() => {
    pen.fill(pen.curve([[96, 78], [106, 59], [113, 70], [104, 74]], true), accent, 0.9);
    pen.fill(pen.ellipse(59, 121, 5, 4.2), '#17120f', 1);
    pen.ink(pen.curve([[62, 127], [76, 128], [90, 124]]), 1, INK, 0.75);
    pen.fill(pen.ellipse(95, 109, 5, 3.4, -0.4), '#c8923c', 1);
    pen.dot(95, 109, 2.3, '#120d0b', 1);
    pen.ink(pen.curve([[86, 114], [94, 105], [104, 105]]), 1.4, INK, 0.85);
    pen.ink(pen.curve([[90, 116], [80, 120], [68, 121]]), 1.8, accent, 0.4);
  });
}

function cat(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(GROUND, 90, 330);
  pen.limb([[184, 170, 17], [196, 206, 10], [202, 238, 7.4], [202, 258, 7]], dark(main, 0.28), { openTop: false });
  pen.limb([[276, 160, 24], [260, 202, 14], [270, 234, 8], [260, 258, 7]], dark(main, 0.28), { openTop: false });
  paw(pen, 200, GROUND - 3, 1.05, dark(main, 0.2));
  paw(pen, 258, GROUND - 3, 1.05, dark(main, 0.2));
  // Bobbed tail, black only on top of the tip.
  const tail = pen.shape([[288, 122], [306, 122], [324, 134], [328, 150], [318, 152], [304, 144], [290, 142]], main, { line: 1.2 });
  pen.detail(() => pen.clip(tail, () => {
    pen.blush(322, 134, 11, 8, accent, 1);
    pen.blush(320, 150, 9, 5, second, 1);
    for (const x of [300, 308]) pen.line(x, 120, x - 3, 134, 3, accent, 0.7);
  }));
  const body = pen.curve(
    [[80, 128], [84, 110], [98, 94], [118, 88], [138, 94], [154, 108], [180, 112], [216, 114], [254, 106], [284, 110], [302, 128], [304, 154], [290, 178], [258, 186], [224, 188], [190, 196], [164, 188], [144, 170], [124, 160], [102, 156], [86, 144]],
    true,
  );
  pen.wash(body, main, { shade: 0.3 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[150, 186], [200, 184], [270, 178], [280, 200], [150, 210]], true), second, 0.85);
    pen.blush(100, 146, 20, 14, second, 1);
    for (let i = 0; i < 74; i++) {
      const x = pen.range(150, 300);
      const y = pen.range(114, 188);
      pen.fill(pen.ellipse(x, y, pen.range(1.6, 3.4), pen.range(1.4, 2.4), 0.3, 8), accent, 0.5);
    }
    pen.coat(body, 240, 0.3, 8, dark(main, 0.5), 0.24);
  }));
  pen.outline(body, 1.5);
  const spotted = (joints: Joint[]) => {
    const poly = pen.limb(joints, main);
    pen.detail(() => {
      pen.stipple(poly, 26, accent, 1.2, 2.6, 0.55);
      pen.clip(poly, () => { for (const y of [206, 218, 230]) pen.ink([[joints[0][0] - 40, y - 2], [joints[0][0], y + 2], [joints[0][0] + 40, y - 2]], 2.4, accent, 0.4); });
    });
  };
  spotted([[166, 164, 21], [160, 206, 12], [156, 238, 8.4], [154, 258, 8]]);
  spotted([[276, 154, 25], [268, 198, 19], [294, 230, 9.4], [292, 258, 8]]);
  paw(pen, 152, GROUND, 1.2, light(main, 0.15));
  paw(pen, 290, GROUND, 1.2, light(main, 0.15));

  // Head, three-quarter: ruffed cheeks, tufted ears.
  ear(pen, [[86, 100, 1], [82, 82], [84, 64, 1], [98, 74], [106, 90, 1]], main, light(second, 0.1));
  ear(pen, [[122, 90, 1], [128, 74], [142, 62, 1], [146, 82], [142, 100, 1]], dark(main, 0.15), accent);
  pen.ink([[84, 66], [82, 58], [79, 50]], 2, accent, 1);
  pen.ink([[142, 64], [145, 56], [147, 49]], 2, accent, 1);
  const head = pen.curve([[80, 118], [86, 98], [102, 86], [122, 87], [138, 98], [146, 118], [152, 140], [136, 146], [124, 158, 1], [112, 152], [98, 154], [86, 152, 1], [82, 140], [72, 134]], true);
  pen.wash(head, main, { shade: 0.2 });
  pen.detail(() => pen.clip(head, () => {
    pen.blush(94, 142, 20, 14, second, 1);
    pen.blush(132, 138, 16, 12, second, 0.8);
    for (const [a, b, c] of [[[92, 90], [94, 100], [92, 110]], [[104, 86], [105, 96], [103, 108]], [[116, 87], [115, 97], [112, 108]]] as Pt[][]) pen.ink([a, b, c], 2.4, accent, 0.55);
    pen.ink(pen.curve([[122, 126], [134, 134], [146, 148]]), 2.4, accent, 0.7);
    pen.ink(pen.curve([[120, 136], [128, 144], [134, 156]]), 2, accent, 0.55);
  }));
  pen.outline(head, 1.4);
  pen.fur(head.slice(Math.floor(head.length * 0.42), Math.floor(head.length * 0.62)), 8, 4, 0.8, INK, 0.9, 0.6);
  pen.detail(() => {
    for (const [x, y, tilt] of [[88, 118, 0.35], [112, 118, -0.35]] as Array<[number, number, number]>) {
      pen.fill(pen.ellipse(x, y, 5, 3.4, tilt), '#b89c4c', 1);
      pen.dot(x - 0.4, y - 0.2, 2.3, '#120d0b', 1);
      pen.outline(pen.ellipse(x, y, 5.3, 3.7, tilt), 1.5, INK, 0.95);
      pen.ink([[x - 6, y - 4 - tilt * 6], [x, y - 5], [x + 6, y - 4 + tilt * 6]], 1.4, INK, 0.7);
    }
    pen.fill(pen.curve([[92, 132], [102, 132], [97, 139, 1]], true), '#a8665a', 1);
    pen.outline(pen.curve([[92, 132], [102, 132], [97, 139, 1]], true), 0.9);
    pen.ink(pen.curve([[97, 139], [92, 146], [84, 144]]), 1.1, INK, 0.8);
    pen.ink(pen.curve([[97, 139], [104, 146], [112, 144]]), 1.1, INK, 0.8);
    for (const d of [-3, 2, 7]) {
      pen.ink([[88, 140 + d * 0.4], [70, 140 + d], [54, 138 + d * 2]], 0.7, '#f6f1e2', 0.9);
      pen.ink([[106, 140 + d * 0.4], [122, 142 + d], [136, 142 + d * 2]], 0.7, '#f6f1e2', 0.9);
    }
  });
}

function weasel(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const otter = /otter/.test(r.id);
  const marten = /marten/.test(r.id);
  const fisher = /fisher/.test(r.id);
  const legColor = marten ? second : dark(main, 0.18);
  const f = otter ? 1.28 : fisher ? 1.14 : marten ? 1.04 : 0.92;
  const leg = marten || fisher ? 1.25 : 0.9;
  const G = 246;
  pen.ground(G + 4, 60, 340);
  if (marten) perchLog(pen, G);

  // Tail: a thick rudder in the otter, a brush in its cousins.
  const tw = otter ? 14 : fisher || marten ? 13 : 9;
  const tail = pen.limb(
    otter
      ? [[262, 180, 25], [296, 198, 16], [330, 222, 9], [366, 238, 3]]
      : [[266, 176, 9], [296, 190, tw * 0.8], [326, 212, tw], [350, 230, tw * 0.8], [368, 240, 2]],
    otter ? main : mix(main, second, 0.5),
    { openTop: false },
  );
  if (!otter) {
    pen.fur(tail, 8, 4, 0.5, dark(main, 0.5), 0.9, 0.6);
    pen.coat(tail, 60, 0.6, 12, dark(main, 0.6), 0.4);
  }
  const far = dark(legColor, 0.25);
  pen.limb([[164, 188, 12 * f], [172, 210, 7 * f], [178, G - 6, 5 * f]], far, { openTop: false });
  paw(pen, 176, G - 1, 0.95 * f, far);
  pen.limb([[258, 182, 17 * f], [246, 212, 9 * f], [250, G - 6, 5.4 * f]], far, { openTop: false });
  paw(pen, 246, G - 1, 0.95 * f, far);

  const up = (y: number) => 172 + (y - 172) * f - (leg - 0.9) * 26;
  const body = pen.curve(
    [[70, up(146)], [80, up(138)], [94, up(128)], [110, up(124)], [126, up(128)], [144, up(138)], [172, up(140)], [206, up(128)], [240, up(130)], [268, up(150)], [282, up(174)], [276, up(194)], [250, up(200)], [214, up(192)], [180, up(196)], [152, up(194)], [130, up(180)], [112, up(166)], [96, up(162)], [78, up(158)]],
    true,
  );
  pen.wash(body, main, { shade: 0.32, glow: 0.45 });
  pen.detail(() => pen.clip(body, () => {
    if (marten) pen.fill(pen.curve([[92, up(156)], [112, up(160)], [132, up(172)], [150, up(186)], [142, up(204)], [110, up(186)]], true), accent, 0.95);
    else if (otter) pen.fill(pen.curve([[68, up(152)], [96, up(154)], [124, up(166)], [160, up(188)], [140, up(206)], [80, up(176)]], true), accent, 0.75);
    else if (fisher) pen.blush(116, up(140), 48, 20, accent, 0.65, 0.2);
    else pen.blush(82, up(160), 12, 6, accent, 1);
    pen.coat(body, 260, 0.15, 10, dark(main, 0.6), 0.32);
    pen.coat(body, 90, 0.15, 10, light(main, 0.5), 0.25);
    if (otter) pen.blush(210, up(136), 50, 6, light(main, 0.7), 0.4);
  }));
  pen.outline(body, 1.5);
  if (fisher || marten) pen.fur(pen.curve([[144, up(138)], [172, up(140)], [206, up(128)], [240, up(130)]]), 5, 6, -0.5, INK, 0.8, 0.5);

  pen.limb([[150, up(180), 14 * f], [144, 206, 8 * f], [140, G - 4, 5.8 * f]], legColor);
  paw(pen, 137, G + 1, 1.05 * f, legColor, fisher);
  pen.limb([[262, up(172), 23 * f], [252, 206, 12 * f], [272, 226, 6.6 * f], [274, G - 4, 5.6 * f]], legColor);
  paw(pen, 270, G + 1, 1.05 * f, legColor, fisher);

  const ey = up(marten ? 121 : 127);
  const es = marten ? 1.55 : fisher ? 1.15 : 0.85;
  ear(pen, [[106, ey + 6, 1], [102, ey - 5 * es], [110, ey - 11 * es], [120, ey - 5 * es], [120, ey + 7, 1]], light(main, 0.12), light(second, 0.3));
  pen.detail(() => {
    pen.fill(pen.ellipse(71, up(147), 5, 4), '#17110e', 1);
    pen.eye(92, up(140), 3.2);
    pen.ink(pen.curve([[73, up(154)], [84, up(155)], [96, up(150)]]), 1, INK, 0.75);
    for (const d of [-2, 2, 6]) pen.ink([[80, up(151)], [66, up(153) + d], [52, up(154) + d * 2.4]], 0.7, light(second, 0.55), 0.8);
  });
}

function perchLog(pen: Pen, y: number): void {
  if (pen.flat) return;
  const log = pen.curve([[40, y - 4], [140, y - 1], [260, y], [366, y - 6], [372, y + 12], [360, y + 30], [240, y + 36], [120, y + 34], [44, y + 28], [34, y + 12]], true);
  pen.wash(log, '#9a8a6e', { shade: 0.4 });
  pen.hatch(log, 0.02, 5, 0.22);
  pen.outline(log, 1.3);
  pen.blush(110, y, 50, 9, '#7c8f4a', 0.8);
  pen.blush(300, y, 40, 8, '#7c8f4a', 0.7);
}

function rodent(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const t = `${r.id} ${r.name}`.toLowerCase();
  const chipmunk = /chipmunk/.test(t);
  const mouse = /mouse|vole|shrew|lemming|jumping/.test(t);
  const flying = /flying/.test(t);
  pen.ground(260, 80, 330);
  if (mouse) {
    const vole = /vole|shrew|lemming/.test(t);
    pen.ink(pen.curve(vole ? [[288, 226], [316, 236], [340, 242]] : [[288, 224], [330, 238], [360, 220], [376, 196]]), 5, INK, 0.7);
    pen.ink(pen.curve(vole ? [[288, 226], [316, 236], [340, 242]] : [[288, 224], [330, 238], [360, 220], [376, 196]]), 3.6, light(main, 0.25), 1);
    for (const x of [166, 256]) paw(pen, x, 259, 0.9, '#c8a894');
    const body = pen.curve([[82, 214], [98, 196], [124, 180], [154, 174], [196, 164], [244, 166], [280, 186], [294, 218], [284, 244], [248, 256], [190, 256], [140, 250], [108, 238], [88, 226]], true);
    pen.wash(body, main, { shade: 0.3 });
    pen.detail(() => pen.clip(body, () => {
      pen.fill(pen.curve([[80, 224], [120, 234], [180, 246], [280, 244], [280, 270], [90, 270]], true), second, 0.95);
      pen.coat(body, 280, 0.2, 9, dark(main, 0.5), 0.3);
    }));
    pen.outline(body, 1.5);
    const e = vole ? 0.6 : 1.25;
    ear(pen, [[134, 184, 1], [128, 184 - 20 * e], [142, 184 - 30 * e], [158, 184 - 20 * e], [156, 186, 1]], light(main, 0.2), '#d0a898');
    paw(pen, 134, 260, 0.9, '#d2b2a0');
    paw(pen, 244, 260, 1.3, '#d2b2a0');
    pen.detail(() => {
      pen.eye(112, 204, vole ? 3.6 : 6);
      pen.dot(83, 214, 3.4, '#b0786c', 1);
      for (const d of [-5, 0, 6]) pen.ink([[92, 220], [74, 220 + d], [58, 218 + d * 2.6]], 0.7, INK, 0.55);
    });
    return;
  }

  // Squirrels: sitting up with a morsel, tail over the back.
  const tail = pen.curve(
    chipmunk
      ? [[270, 226], [292, 210], [306, 176], [312, 132], [310, 96], [318, 90], [328, 104], [330, 144], [324, 190], [304, 228], [280, 242]]
      : [[258, 230], [282, 214], [286, 176], [272, 134], [270, 92], [290, 62], [320, 60], [334, 84], [324, 100], [336, 130], [334, 178], [318, 220], [286, 246]],
    true,
  );
  pen.wash(tail, chipmunk || /gray/.test(r.id) ? main : mix(main, '#a8482c', 0.25), { shade: 0.3 });
  pen.detail(() => pen.clip(tail, () => pen.coat(tail, 130, -1.4, 15, dark(main, 0.6), 0.45)));
  pen.outline(tail, 1.1);
  pen.fur(tail, 9, 4, 0.7, chipmunk ? dark(main, 0.4) : light(second, 0), 1, 0.8);
  pen.fur(tail, 6, 6, 0.6, INK, 0.8, 0.5);

  paw(pen, 192, 260, 1.4, dark(main, 0.12));
  const body = pen.curve(
    [[116, 120], [122, 104], [136, 92], [156, 88], [176, 96], [190, 112], [210, 126], [240, 146], [264, 178], [272, 214], [258, 244], [226, 256], [192, 254], [172, 238], [166, 212], [162, 184], [158, 158], [146, 146], [128, 140], [116, 132]],
    true,
  );
  pen.wash(body, main, { shade: 0.3 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[114, 134], [138, 138], [160, 148], [176, 176], [182, 214], [194, 250], [160, 260], [150, 170]], true), second, 0.96);
    if (chipmunk) {
      const stripe = (d: number, c: string, w: number) => pen.ink(pen.curve([[178, 108 + d], [212, 134 + d], [242, 166 + d * 0.8], [256, 212 + d * 0.3]]), w, c, 0.95);
      stripe(-1, accent, 5);
      stripe(9, '#8a7a6a', 7);
      stripe(17, accent, 5);
      stripe(25, second, 6);
      stripe(32, accent, 5);
      pen.ink(pen.curve([[120, 112], [142, 108], [166, 114]]), 5, second, 0.95);
      pen.ink(pen.curve([[118, 118], [140, 116], [166, 122]]), 3, accent, 0.9);
      pen.ink(pen.curve([[122, 128], [142, 126], [164, 132]]), 4, second, 0.95);
    } else if (!flying) {
      pen.ink(pen.curve([[166, 156], [184, 180], [190, 224]]), 5, accent, 0.75);
    }
    pen.coat(body, 260, 0.9, 8, dark(main, 0.5), 0.26);
  }));
  pen.outline(body, 1.5);
  // Haunch and hind foot.
  const haunch = pen.curve([[214, 184], [242, 188], [262, 212], [256, 242], [228, 254], [204, 242], [198, 212]], true);
  pen.wash(haunch, main, { edge: 0.06, shade: 0.25, glow: 0.25 });
  pen.coat(haunch, 60, 1, 8, dark(main, 0.5), 0.26);
  pen.ink(haunch.slice(Math.floor(haunch.length * 0.55)), 1.2);
  const foot = pen.shape([[232, 246], [210, 246], [186, 250], [178, 258], [196, 262], [230, 262]], light(main, 0.1), { line: 1.2 });
  pen.detail(() => pen.clip(foot, () => { for (const x of [184, 190, 196]) pen.line(x, 252, x - 4, 262, 0.8); }));

  // Forepaws holding food to the mouth.
  pen.limb([[176, 170, 10], [156, 178, 6.4], [134, 162, 4.6], [126, 152, 4]], light(main, 0.06), { line: 1.1 });
  const nut = pen.shape(pen.ellipse(120, 150, 9, 8), '#8f6a3c', { line: 1.1 });
  pen.hatch(nut, 0.8, 3, 0.4);
  pen.detail(() => { for (const d of [-3, 0, 3]) pen.ink([[130, 154 + d], [124, 152 + d], [119, 153 + d]], 1.8, dark(main, 0.3), 0.9); });

  ear(pen, [[150, 94, 1], [146, 76], [156, 66], [168, 76], [170, 96, 1]], main, light(second, 0.1));
  pen.detail(() => {
    pen.fill(pen.ellipse(138, 110, 6.8, 6), light(second, 0.2), chipmunk ? 0 : 0.9);
    pen.eye(138, 110, 4.4);
    pen.dot(117, 121, 2.8, '#2a1c18', 1);
    pen.ink(pen.curve([[118, 131], [126, 134], [134, 132]]), 1, INK, 0.7);
    for (const d of [-4, 1, 6]) pen.ink([[124, 127], [106, 126 + d], [90, 122 + d * 2.4]], 0.7, INK, 0.55);
  });
}

function hare(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(258, 70, 340);
  pen.shape(pen.ellipse(312, 218, 15, 13), light(second, 0.2), { line: 1 });
  paw(pen, 176, 256, 1.2, dark(main, 0.15));
  const body = pen.curve(
    [[76, 154], [82, 138], [98, 126], [118, 122], [136, 130], [150, 148], [176, 150], [212, 136], [256, 138], [294, 162], [314, 200], [306, 238], [274, 252], [222, 252], [176, 250], [150, 234], [138, 206], [126, 184], [104, 178], [84, 170]],
    true,
  );
  pen.wash(body, main, { shade: 0.3 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[136, 200], [160, 226], [220, 242], [300, 240], [290, 264], [140, 260]], true), second, 0.85);
    pen.blush(94, 172, 18, 8, second, 0.95);
    pen.coat(body, 380, 0.4, 10, dark(main, 0.5), 0.28);
    pen.coat(body, 130, 0.4, 10, light(second, 0.3), 0.35);
  }));
  pen.outline(body, 1.5);
  pen.fur(pen.curve([[176, 150], [212, 136], [256, 138], [294, 162]]), 6, 6, -0.5, INK, 0.8, 0.5);
  const haunch = pen.curve([[226, 168], [266, 164], [298, 190], [302, 228], [274, 248], [236, 244], [214, 216], [212, 188]], true);
  pen.wash(haunch, main, { edge: 0.05, glow: 0.25, shade: 0.25 });
  pen.coat(haunch, 110, 0.7, 10, dark(main, 0.5), 0.28);
  pen.ink(haunch.slice(Math.floor(haunch.length * 0.56), Math.floor(haunch.length * 0.98)), 1.2);
  // The snowshoe itself: a hind foot as long as the head.
  const foot = pen.shape([[284, 238], [250, 238], [206, 242], [182, 250], [184, 260], [216, 264], [272, 262], [292, 254]], light(second, 0.05), { line: 1.4 });
  pen.fur(foot.slice(Math.floor(foot.length * 0.1), Math.floor(foot.length * 0.45)), 4, 5, -0.6, INK, 0.7, 0.5);
  pen.detail(() => { for (const x of [188, 195, 203]) pen.line(x, 249, x - 5, 260, 0.9); });
  pen.limb([[152, 214, 13], [150, 236, 7.4], [144, 254, 5.4]], main);
  paw(pen, 141, 260, 1.15, light(second, 0.05));

  for (const [dx, c] of [[12, dark(main, 0.18)], [0, main]] as Array<[number, string]>) {
    const e = pen.shape([[112 + dx, 128, 1], [112 + dx, 102], [122 + dx * 1.4, 74], [134 + dx * 1.6, 54], [142 + dx * 1.6, 58], [140 + dx * 1.4, 84], [130 + dx, 130, 1]], c, { line: 1.3 });
    pen.detail(() => pen.clip(e, () => {
      if (!dx) pen.fill(pen.curve([[118, 124], [120, 100], [130, 74], [134, 78], [126, 124]], true), light(second, 0.1), 0.75);
      pen.blush(140 + dx * 1.6, 56, 14, 14, accent, 1);
    }));
  }
  pen.detail(() => {
    pen.fill(pen.ellipse(100, 144, 6.8, 5.6), light(second, 0.1), 0.5);
    pen.eye(100, 144, 4.8);
    pen.fill(pen.curve([[75, 153], [82, 150], [84, 156], [79, 160]], true), '#8a6258', 1);
    pen.ink(pen.curve([[79, 160], [84, 166], [92, 164]]), 1, INK, 0.75);
    for (const d of [-5, 1, 7]) pen.ink([[86, 160], [68, 160 + d], [50, 156 + d * 2.4]], 0.7, INK, 0.5);
  });
}

function porcupine(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(258, 70, 340);
  for (const [x, c] of [[162, dark(main, 0.3)], [250, dark(main, 0.3)]] as Array<[number, string]>) {
    pen.limb([[x, 214, 14], [x, 248, 9]], c, { openTop: false });
    paw(pen, x - 2, 256, 1.1, c, true);
  }
  const tail = pen.limb([[280, 206, 24], [318, 226, 18], [350, 244, 9]], main, { openTop: false });
  const body = pen.curve(
    [[76, 200], [84, 184], [102, 172], [124, 160], [150, 138], [188, 118], [232, 114], [272, 132], [300, 168], [306, 208], [290, 236], [246, 246], [190, 246], [146, 240], [112, 228], [86, 218]],
    true,
  );
  pen.wash(body, main, { shade: 0.35, glow: 0.35 });
  pen.detail(() => pen.clip(body, () => pen.coat(body, 260, 0.3, 14, light(second, 0.2), 0.4)));
  // Quills: pale shafts with dark tips, longest over the rump, lying back until alarmed.
  const quill = (x: number, y: number, a: number, l: number) => {
    const tip: Pt = [x + Math.cos(a) * l, y + Math.sin(a) * l];
    const m: Pt = [x + Math.cos(a) * l * 0.72, y + Math.sin(a) * l * 0.72];
    pen.ink([[x, y], [(x + m[0]) / 2, (y + m[1]) / 2], m], 1.9, accent, 0.95);
    pen.ink([m, [(m[0] + tip[0]) / 2, (m[1] + tip[1]) / 2], tip], 1.3, INK, 0.95);
  };
  for (let row = 0; row < 9; row++) {
    for (let k = 0; k < 26; k++) {
      const t = k / 25;
      const x = 138 + t * 160 + pen.jit(5);
      const top = 130 - Math.sin(Math.min(1, t * 1.25) * Math.PI) * 20 + t * t * 42;
      const y = top + row * 11 + pen.jit(4);
      if (y > 226 - (1 - t) * 26) continue;
      quill(x, y, -0.75 + t * 1.05 + row * 0.07 + pen.jit(0.22), 20 + t * 16);
    }
  }
  for (let i = 0; i < 34; i++) quill(286 + pen.range(0, 54), 206 + pen.range(0, 34), 0.3 + pen.jit(0.5), 15);
  if (pen.flat) pen.fur(body, 20, 5, -0.8, INK, 1.6, 1);
  pen.ink(tail.slice(0, Math.floor(tail.length / 2)), 1, INK, 0.5);
  pen.ink(pen.curve([[86, 218], [112, 228], [146, 240], [190, 246], [246, 246]]), 1.4);

  pen.limb([[140, 214, 17], [136, 250, 10]], main);
  paw(pen, 133, 259, 1.3, dark(second, 0.1), true);
  pen.limb([[264, 214, 22], [266, 250, 12]], main);
  paw(pen, 262, 259, 1.4, dark(second, 0.1), true);
  // Blunt face.
  const face = pen.curve([[74, 202], [80, 184], [98, 172], [120, 168], [134, 184], [132, 208], [112, 222], [90, 220]], true);
  pen.wash(face, mix(main, '#6a5a4a', 0.35), { shade: 0.3 });
  pen.coat(face, 60, 0.3, 8, accent, 0.4);
  pen.outline(face, 1.4);
  pen.fur(pen.curve([[92, 176], [112, 166], [130, 172]]), 18, 4, -0.7, INK, 1.1, 0.7);
  pen.detail(() => {
    pen.blush(80, 200, 11, 11, light(second, 0.3), 0.6);
    pen.eye(98, 190, 4);
    pen.dot(76, 197, 3.4, '#17110f', 1);
    pen.ink(pen.curve([[80, 210], [88, 213], [98, 210]]), 1.1, INK, 0.8);
    pen.fill(pen.curve([[80, 209], [85, 210], [84, 216], [80, 215]], true), '#d08a3c', 1);
    pen.shape(pen.ellipse(120, 180, 6, 7), dark(main, 0.1), { line: 1 });
  });
}

function beaver(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(256, 60, 350);
  // Paddle of a tail, scaled like a fish.
  const tail = pen.curve([[270, 226], [298, 220], [334, 224], [368, 238], [376, 250], [356, 258], [318, 256], [276, 248]], true);
  pen.wash(tail, accent, { shade: 0.3, glow: 0.5 });
  pen.hatch(tail, 0.7, 6, 0.55, light(accent, 0.6), 0.9);
  pen.hatch(tail, -0.6, 6, 0.55, light(accent, 0.6), 0.9);
  pen.outline(tail, 1.4);

  const body = pen.curve(
    [[84, 160], [88, 142], [102, 126], [122, 120], [142, 126], [160, 136], [190, 130], [228, 134], [264, 156], [288, 190], [292, 226], [272, 248], [228, 254], [184, 252], [156, 240], [142, 216], [132, 194], [112, 186], [92, 178]],
    true,
  );
  pen.wash(body, main, { shade: 0.35, glow: 0.45 });
  pen.detail(() => pen.clip(body, () => {
    pen.coat(body, 380, 0.7, 13, dark(main, 0.6), 0.36, 1);
    pen.coat(body, 170, 0.7, 13, light(second, 0.35), 0.4);
    pen.blush(100, 176, 26, 12, light(second, 0.25), 0.6);
  }));
  pen.outline(body, 1.6);
  pen.fur(pen.curve([[160, 136], [190, 130], [228, 134], [264, 156], [288, 190]]), 7, 5, -0.4, INK, 0.9, 0.6);
  const haunch = pen.curve([[216, 180], [256, 184], [280, 212], [274, 242], [240, 250], [212, 236], [204, 206]], true);
  pen.ink(haunch.slice(Math.floor(haunch.length * 0.5), Math.floor(haunch.length * 0.95)), 1.3, INK, 0.7);
  // Webbed hind foot.
  const web = pen.shape([[250, 240], [222, 240], [184, 248], [172, 256], [188, 262], [226, 264], [256, 258]], '#5a4a3e', { line: 1.3 });
  pen.detail(() => pen.clip(web, () => { for (let i = 0; i < 4; i++) pen.line(236, 246 + i, 174 + i * 5, 251 + i * 4, 1.2, INK, 0.8); }));

  // A peeled aspen stick between the hands.
  const stick = pen.limb([[52, 232, 5], [100, 210, 5.6], [166, 178, 5]], '#d8c79c', { openTop: false, line: 1.1 });
  pen.detail(() => {
    pen.clip(stick, () => { for (let i = 0; i < 12; i++) pen.line(58 + i * 9, 236 - i * 5, 62 + i * 9, 222 - i * 5, 1, '#8f7648', 0.6); });
    pen.fill(pen.ellipse(52, 232, 3, 5.6, -0.4), '#f0e4c2', 1);
    pen.outline(pen.ellipse(52, 232, 3, 5.6, -0.4), 0.9);
  });
  pen.limb([[156, 200, 12], [134, 214, 7.4], [116, 206, 5.4]], mix(main, accent, 0.25));
  pen.detail(() => { for (const d of [-4, 0, 4, 8]) pen.ink([[118 + d, 210], [112 + d, 204], [110 + d, 198]], 2.6, dark(accent, 0.05), 1); });

  ear(pen, [[134, 130, 1], [130, 118], [140, 110], [150, 118], [148, 134, 1]], dark(main, 0.15), dark(second, 0.3));
  pen.detail(() => {
    pen.eye(108, 143, 3.8);
    pen.fill(pen.curve([[82, 156], [90, 150], [96, 158], [88, 164]], true), '#1c1412', 1);
    pen.ink(pen.curve([[90, 170], [100, 174], [116, 170]]), 1.3, INK, 0.85);
    pen.fill(pen.curve([[90, 170, 1], [100, 172, 1], [98, 184, 1], [91, 182, 1]], true), '#d0782c', 1);
    pen.outline(pen.curve([[90, 170, 1], [100, 172, 1], [98, 184, 1], [91, 182, 1]], true), 1);
    pen.line(95, 171, 94.5, 183, 0.8);
    for (const d of [-4, 2, 8]) pen.ink([[98, 164], [80, 166 + d], [64, 164 + d * 2.2]], 0.7, INK, 0.6);
  });
}

function bat(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const cx = 200;
  const membrane = mix(accent, '#6a5444', 0.45);
  for (const s of [-1, 1]) {
    const x = (v: number) => cx + s * v;
    const wrist: Pt = [x(72), 74];
    const tips: Pt[] = [[x(182), 92], [x(158), 176], [x(104), 196]];
    const wing = pen.curve(
      [[x(16), 116, 1], [x(40), 106], [wrist[0], wrist[1], 1], [x(128), 66], [tips[0][0], tips[0][1], 1], [x(158), 128], [tips[1][0], tips[1][1], 1], [x(126), 168], [tips[2][0], tips[2][1], 1], [x(68), 176], [x(26), 214, 1], [x(12), 190]],
      true,
    );
    pen.wash(wing, membrane, { alpha: 0.78, shade: 0.12, glow: 0.35 });
    pen.outline(wing, 1.2);
    pen.detail(() => {
      for (const t of tips) pen.ink(pen.curve([wrist, [(wrist[0] + t[0]) / 2 + s * 8, (wrist[1] + t[1]) / 2 - 7], t]), 2.2, dark(accent, 0.1), 0.95);
      pen.clip(wing, () => {
        for (let i = 0; i < 12; i++) pen.ink(pen.curve([[x(20 + i * 5), 120 + i * 3], [x(44 + i * 8), 140 + i * 4], [x(62 + i * 9), 172 - i * 3]]), 0.6, INK, 0.28);
      });
    });
    pen.ink(pen.curve([[x(12), 122], [x(40), 126], [wrist[0], wrist[1]]]), 5.4, INK, 0.9);
    pen.ink(pen.curve([[x(12), 122], [x(40), 126], [wrist[0], wrist[1]]]), 3.8, mix(main, accent, 0.4), 1);
    pen.ink([wrist, [x(69), 66], [x(66), 60]], 2.4, INK, 0.95);
    pen.ink(pen.curve([[x(7), 186], [x(18), 200], [x(26), 214]]), 3, dark(accent, 0.1), 0.95);
  }
  const tail = pen.curve([[cx - 26, 214, 1], [cx - 8, 184], [cx + 8, 184], [cx + 26, 214, 1], [cx + 10, 226], [cx, 240, 1], [cx - 10, 226]], true);
  pen.wash(tail, membrane, { alpha: 0.8 });
  pen.outline(tail, 1.1);
  pen.ink([[cx, 188], [cx, 214], [cx, 240]], 1.6, dark(accent, 0.1), 0.95);
  const body = pen.curve([[cx, 100], [cx + 20, 112], [cx + 22, 146], [cx + 12, 184], [cx, 194], [cx - 12, 184], [cx - 22, 146], [cx - 20, 112]], true);
  pen.wash(body, main, { shade: 0.2 });
  pen.coat(body, 170, 1.57, 10, dark(main, 0.5), 0.4);
  pen.coat(body, 50, 1.57, 9, light(second, 0.3), 0.4);
  pen.outline(body, 1.2);
  pen.fur(body, 5, 5, 0.5, INK, 0.8, 0.5);
  for (const s of [-1, 1]) {
    ear(pen, [[cx + s * 5, 88, 1], [cx + s * 9, 70], [cx + s * 17, 60], [cx + s * 21, 74], [cx + s * 17, 94, 1]], accent, mix(accent, second, 0.45));
    pen.detail(() => pen.ink([[cx + s * 13, 92], [cx + s * 13, 82], [cx + s * 14, 76]], 2, dark(accent, 0.2), 0.95));
  }
  const head = pen.shape([[cx, 80], [cx + 14, 86], [cx + 17, 98], [cx + 8, 110], [cx, 114], [cx - 8, 110], [cx - 17, 98], [cx - 14, 86]], main, { line: 1.2 });
  pen.coat(head, 50, 1.57, 6, dark(main, 0.5), 0.4);
  pen.detail(() => {
    pen.fill(pen.ellipse(cx, 107, 8, 6), dark(accent, 0.05), 0.85);
    pen.eye(cx - 7, 98, 2.4);
    pen.eye(cx + 7, 98, 2.4);
    pen.dot(cx - 2.5, 106, 1.1, '#0d0a09', 1);
    pen.dot(cx + 2.5, 106, 1.1, '#0d0a09', 1);
  });
}

const DRAW: Record<MammalPlan, (pen: Pen, r: FaunaRecord) => void> = { deer, moose, bear, fox, cat, weasel, rodent, hare, porcupine, beaver, bat };

export function mammalPlan(r: FaunaRecord): MammalPlan {
  const t = `${r.id} ${r.name}`.toLowerCase();
  if (/moose/.test(t)) return 'moose';
  if (/deer(?!.?mouse)|elk|caribou/.test(t)) return 'deer';
  if (/bear/.test(t)) return 'bear';
  if (/fox|coyote|wolf/.test(t)) return 'fox';
  if (/bobcat|lynx|\bcat\b|cougar/.test(t)) return 'cat';
  if (/otter|mink|fisher|marten|weasel|ermine|skunk|raccoon/.test(t)) return 'weasel';
  if (/hare|rabbit|cottontail/.test(t)) return 'hare';
  if (/porcupine/.test(t)) return 'porcupine';
  if (/beaver|muskrat|woodchuck|marmot/.test(t)) return 'beaver';
  if (/\bbat\b|_bat$/.test(t)) return 'bat';
  return 'rodent';
}

export function drawMammal(pen: Pen, r: FaunaRecord): void {
  const plan = mammalPlan(r);
  // Black animals still need their form to read against the ink.
  const main = luma(r.colors.main) < 0.12 && plan !== 'bear' ? light(r.colors.main, 0.12) : r.colors.main;
  (NEIGHBOUR_MAMMALS[r.id] ?? DRAW[plan])(pen, { ...r, colors: { ...r.colors, main } });
}
