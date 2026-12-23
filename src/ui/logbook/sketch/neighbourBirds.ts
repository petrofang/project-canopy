/** Field sketches of the everyday birds: plumage for those of songbird build, and drawings of their own for the rest. */
import type { FaunaRecord } from '../../../nature/types';
import { feather, perch, type Plumage } from './birds';
import { INK, dark, light, mix, type P, type Pen, type Pt } from './pen';

export const NEIGHBOUR_PLUMAGE: Record<string, Plumage> = {
  blue_jay: { crown: '#4a73b4', cheek: '#f6f4ee', bib: '#f3f1ea', wing: '#3d69b0', tail: '#3d69b0', belly: '#e6e4de', marks: 'none', wingBars: 1, tailLen: 1.12, plump: 4, bill: { len: 0.95, deep: 1.05, color: '#1f1f22' }, legs: '#26262a', wingPatch: '#f4f2ea' },
  american_robin: { hood: '#2c2b2d', breast: '#b9562c', belly: '#b9562c', marks: 'none', eyeRing: 1, plump: 9, bill: { len: 1, deep: 0.9, color: '#d8aa3a' }, legs: '#5d4b40', onGround: true, tail: '#2f2e30' },
  american_goldfinch: { crown: '#1b1a1c', belly: '#ecd24a', breast: '#ecd24a', cheek: '#e8cb2c', wing: '#1f1e20', tail: '#1f1e20', tailEdge: '#f1eee4', rump: '#f3f0e4', wingBars: 1, marks: 'none', plump: 9, tailLen: 0.78, bill: { len: 0.62, deep: 1.5, color: '#dba06a' }, legs: '#a98270' },
  red_winged_blackbird: { marks: 'none', belly: '#222226', breast: '#1e1e22', tailLen: 1.02, bill: { len: 1.12, deep: 0.95, color: '#1c1c1f' }, legs: '#232326', head: 0.95 },
  song_sparrow: { crownStripes: ['#a5a198', '#6f4a30'], brow: '#aca89e', cheek: '#a29d92', marks: 'streaks', tailLen: 1.15, tail: '#80573a', bill: { len: 0.72, deep: 1.2, color: '#77706a' }, legs: '#c29c88' },
  american_crow: { marks: 'none', belly: '#222227', bill: { len: 1.5, deep: 1.4, color: '#18181b' }, legs: '#1f1f23', onGround: true, plump: -2 },
  mourning_dove: { marks: 'none', head: 0.76, plump: 11, tailLen: 1.2, tailEdge: '#f0ece2', belly: '#cdb09c', breast: '#c9a893', bill: { len: 0.7, deep: 0.6, color: '#2a282c' }, legs: '#b85a56' },
};

/** Marks laid over the finished songbird. */
const FINISH: Record<string, (pen: Pen) => void> = {
  blue_jay: (pen) => {
    pen.shape([[96, 74, 1], [108, 54], [132, 40], [168, 34, 1], [156, 54], [154, 76, 1]], '#4a73b4', { line: 1.2 });
    pen.detail(() => {
      pen.ink(pen.curve([[150, 72], [156, 92], [150, 116], [130, 136], [104, 142]]), 6, '#1c1c20', 0.95);
      for (let i = 0; i < 7; i++) pen.line(222 + i * 9, 172 + i * 4.4, 232 + i * 9, 162 + i * 5, 1.9, '#17171b', 0.8);
      for (let i = 0; i < 8; i++) pen.line(284 + i * 8, 194 + i * 7, 294 + i * 7, 182 + i * 7, 1.9, '#17171b', 0.75);
    });
  },
  // Only the forehead is black.
  american_goldfinch: (pen) => pen.detail(() => pen.fill(pen.curve([[127, 66], [142, 71], [155, 87], [158, 97], [144, 92], [130, 82]], true), '#e3c21f', 1)),
  red_winged_blackbird: (pen) =>
    pen.detail(() => {
      pen.fill(pen.curve([[146, 130], [168, 122], [196, 132], [204, 146], [188, 158], [162, 152]], true), '#c8281c', 0.96);
      pen.ink(pen.curve([[158, 156], [182, 163], [206, 151]]), 6, '#e6c878', 1);
    }),
  song_sparrow: (pen) =>
    pen.detail(() => {
      pen.fill(pen.ellipse(118, 160, 7, 9, -0.4), '#4a3021', 0.92);
      pen.ink(pen.curve([[98, 108], [110, 116], [124, 118]]), 3.2, '#5d3d28', 0.85);
    }),
  mourning_dove: (pen) =>
    pen.detail(() => {
      for (const [x, y] of [[196, 142], [214, 156], [204, 166], [226, 172]] as Pt[]) pen.fill(pen.ellipse(x, y, 4.6, 3.4, 0.5, 10), '#1e1d20', 0.92);
      pen.fill(pen.ellipse(128, 100, 3.4, 2.4, 0.4, 10), '#1e1d20', 0.85);
    }),
};
export const finishSongbird = (pen: Pen, id: string): void => FINISH[id]?.(pen);

function trunk(pen: Pen, x: number, w: number): void {
  pen.detail(() => {
    const poly = pen.curve([[x, -8, 1], [x + w, -8, 1], [x + w - 4, 80], [x + w + 4, 170], [x + w - 1, 308, 1], [x - 8, 308, 1], [x - 2, 180]], true);
    pen.wash(poly, '#9a8a72', { shade: 0.35 });
    pen.outline(poly, 1.1, INK, 0.7);
    for (let i = 0; i < 26; i++) {
      const px = pen.range(x + 2, x + w - 20);
      const y = pen.range(4, 280);
      pen.ink(pen.curve([[px, y], [px + pen.jit(3), y + 12], [px + pen.jit(3), y + pen.range(20, 38)]]), 1, INK, 0.4);
    }
  });
}

/** Toes hooked into bark. */
function grip(pen: Pen, x: number, y: number): void {
  for (const d of [-11, -3, 7]) {
    pen.ink([[x + 20, y], [x + 11, y + d * 0.4], [x, y + d]], 3.6, INK, 0.8);
    pen.ink([[x + 20, y], [x + 11, y + d * 0.4], [x, y + d]], 2.4, '#7a7468', 1);
  }
}

/** Downy and hairy: the same bird but for the size of the bill and the ticks on the tail. */
function pied(pen: Pen, r: FaunaRecord): void {
  const small = /downy/.test(r.id);
  const { main, second, accent } = r.colors;
  trunk(pen, 66, 76);
  for (const [dx, l, c] of [[0, 78, main], [-6, 70, main], [10, 62, '#f2efe6']] as Array<[number, number, string]>) feather(pen, [186 + dx * 0.4, 204], [142 + dx, 204 + l], 7, c);
  if (small) pen.detail(() => { for (const k of [0.45, 0.62, 0.8]) pen.line(190 - 38 * k - 5, 204 + 62 * k - 3, 190 - 38 * k + 7, 204 + 62 * k + 3, 2.6, main, 0.9); });
  const body = pen.curve([[136, 78], [146, 62], [166, 56], [186, 64], [196, 84], [208, 108], [224, 140], [222, 178], [202, 212], [180, 218], [166, 198], [150, 160], [144, 124], [148, 104], [141, 92]], true);
  pen.wash(body, second, { shade: 0.16 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[130, 74], [150, 52], [190, 54], [204, 84], [178, 74], [150, 72]], true), main, 0.95);
    pen.fill(pen.curve([[138, 82], [160, 80], [182, 88], [206, 112], [186, 104], [160, 92], [140, 90]], true), main, 0.95);
    pen.fill(pen.curve([[140, 96], [156, 104], [172, 122], [182, 142], [166, 136], [150, 112]], true), main, 0.85);
    pen.fill(pen.curve([[190, 96], [214, 104], [236, 150], [214, 214], [196, 200], [202, 150]], true), main, 0.95);
    pen.ink(pen.curve([[206, 100], [222, 136], [220, 176], [206, 206]]), 9, '#f4f1e8', 1);
    pen.blush(190, 66, 11, 9, accent, 1);
    pen.blush(188, 64, 7, 6, accent, 1);
  }));
  pen.outline(body, 1.5);
  const wing = pen.curve([[182, 112], [200, 112], [212, 136], [212, 176], [198, 220], [190, 212], [186, 164]], true);
  pen.wash(wing, main, { glow: 0.45 });
  pen.detail(() => pen.clip(wing, () => { for (let row = 0; row < 9; row++) for (let k = 0; k < 3; k++) pen.fill(pen.ellipse(186 + k * 10 + (row % 2) * 4, 128 + row * 10, 3.2, 2.2, 0.3, 8), '#f4f1e8', 0.95); }));
  pen.outline(wing, 1.1);
  const long = small ? 15 : 46;
  const deep = small ? 5 : 7.5;
  const bill = pen.curve([[140, 80 - deep, 1], [140 - long * 0.5, 80 - deep * 0.6], [140 - long, 82, 1], [140 - long * 0.4, 81 + deep * 0.6], [140, 81 + deep, 1]], true);
  pen.wash(bill, '#5a5753', { glow: 0.5 });
  pen.outline(bill, 1.1);
  pen.detail(() => {
    pen.eye(158, 79, 4.6);
    for (const y of [150, 178]) grip(pen, 138, y);
  });
}

/** Nuthatches, head down as they are always met. */
function nuthatch(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const red = /red/.test(r.id);
  trunk(pen, 58, 82);
  for (const [dx, c] of [[-9, accent], [0, main], [8, accent]] as Array<[number, string]>) feather(pen, [176 + dx * 0.5, 96], [172 + dx, 30], 8, c);
  pen.detail(() => { for (const dx of [-9, 8]) pen.line(172 + dx - 6, 42, 172 + dx + 6, 46, 4, '#f4f1e8', 0.95); });
  const body = pen.curve([[164, 86], [184, 82], [206, 104], [224, 138], [230, 172], [226, 200], [220, 220], [206, 240], [190, 246], [174, 236], [158, 214], [148, 184], [146, 150], [150, 114]], true);
  pen.wash(body, second, { shade: 0.2 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[176, 76], [214, 90], [244, 160], [232, 210], [214, 196], [204, 150], [188, 112]], true), main, 0.96);
    pen.fill(pen.curve([[172, 186], [206, 182], [230, 200], [214, 250], [176, 246], [156, 214]], true), '#f3f1ea', 0.96);
    pen.fill(pen.curve([[212, 172], [240, 176], [236, 214], [218, 240], [204, 252], [212, 224], [210, 198]], true), accent, 0.97);
    if (red) pen.ink(pen.curve([[190, 246], [198, 226], [200, 206], [202, 178]]), 9, accent, 0.96);
    else pen.blush(162, 100, 16, 18, '#a8623c', 0.7);
    pen.coat(body, 120, 1.7, 7, dark(main, 0.4), 0.16);
  }));
  pen.outline(body, 1.5);
  const wing = pen.curve([[190, 88], [206, 108], [216, 142], [216, 172], [204, 186], [190, 168], [182, 132]], true);
  pen.wash(wing, mix(main, '#2c3038', 0.22), { shade: 0.25 });
  pen.outline(wing, 1.1);
  pen.detail(() => { for (let i = 0; i < 4; i++) pen.ink(pen.curve([[190 + i * 4, 96 + i * 8], [196 + i * 4, 130 + i * 8], [204 + i * 2, 166 + i * 3]]), 0.9, INK, 0.5); });
  const long = red ? 24 : 32;
  const bill = pen.curve([[192, 238, 1], [202, 240], [206 + long * 0.6, 242 + long * 0.45], [206 + long, 244 + long * 0.55, 1], [200 + long * 0.4, 248 + long * 0.45], [190, 248, 1]], true);
  pen.wash(bill, '#4a4d52', { glow: 0.5 });
  pen.outline(bill, 1.1);
  pen.detail(() => {
    if (red) pen.fill(pen.ellipse(199, 222, 6, 5.6), light(main, 0.2), 0.7);
    pen.eye(199, 222, 4.6);
    for (const y of [140, 188]) grip(pen, 136, y);
  });
}

/** Perched birds of prey. */
function raptor(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const eagle = /eagle/.test(r.id);
  perch(pen, 250, 60, 340, -6);
  for (let i = 0; i < 4; i++) {
    feather(pen, [226 + i * 6, 206], [252 + i * 9, 294 - i * 2], 9, eagle ? second : accent);
    if (!eagle) pen.detail(() => pen.ink([[242 + i * 8, 282 - i * 2], [250 + i * 8, 280 - i * 2], [258 + i * 8, 277 - i * 2]], 3, '#2b1a14', 0.85));
  }
  const body = pen.curve([[150, 62], [158, 44], [178, 34], [202, 40], [214, 60], [224, 84], [244, 116], [252, 160], [242, 206], [216, 228], [186, 226], [162, 202], [148, 164], [148, 124], [156, 96], [152, 80]], true);
  pen.wash(body, main, { shade: 0.2 });
  pen.detail(() => pen.clip(body, () => {
    if (eagle) {
      pen.fill(pen.curve([[140, 30], [220, 28], [222, 70], [226, 92], [206, 108], [190, 102], [176, 114], [160, 104], [146, 92]], true), second, 0.98);
      for (let i = 0; i < 40; i++) pen.ink(pen.curve([[150 + pen.range(0, 90), 116 + i * 2.6], [156 + pen.range(0, 80), 124 + i * 2.6]]), 1.6, light(main, 0.25), 0.35);
      return;
    }
    pen.fill(pen.curve([[146, 86], [168, 88], [184, 112], [192, 160], [206, 206], [200, 236], [146, 222], [136, 140]], true), light(second, 0.15), 0.97);
    // The belt of streaks.
    for (let row = 0; row < 4; row++) for (let k = 0; k < 6; k++) pen.ink(pen.curve([[150 + k * 9 + row * 2, 146 + row * 12], [152 + k * 9 + row * 2, 153 + row * 12], [151 + k * 9 + row * 2, 159 + row * 12]]), 4, dark(main, 0.15), 0.8);
    pen.fill(pen.curve([[150, 78], [162, 76], [168, 90], [154, 94]], true), '#f0e8d8', 0.85);
  }));
  pen.outline(body, 1.6);
  for (const [b, t] of [[[212, 140], [246, 246]], [[218, 136], [256, 240]], [[224, 132], [264, 228]]] as Array<[Pt, Pt]>) feather(pen, b, t, 9, dark(main, 0.25));
  const wing = pen.curve([[200, 94], [228, 98], [252, 130], [260, 176], [248, 210], [226, 202], [208, 160], [198, 122]], true);
  pen.wash(wing, main, { shade: 0.25 });
  pen.detail(() => pen.clip(wing, () => { for (let row = 0; row < 7; row++) for (let k = 0; k < 4; k++) pen.ink(pen.curve([[200 + k * 14 + row * 3, 102 + row * 15], [208 + k * 14 + row * 3, 110 + row * 15], [214 + k * 14 + row * 3, 101 + row * 15]]), 1.2, light(main, 0.45), 0.55); }));
  pen.outline(wing, 1.2);
  for (const x of [184, 208]) {
    pen.limb([[x + 2, 206, 12], [x, 226, 7], [x, 240, 5]], eagle ? main : light(second, 0.05), { line: 1 });
    for (const d of [-9, -2, 8]) {
      pen.ink([[x, 238], [x + d * 0.6, 243], [x + d, 249]], 5, '#d8ac34', 1);
      pen.ink([[x + d, 247], [x + d - 1, 255]], 2.6, INK, 0.95);
    }
  }
  const k = eagle ? 1.65 : 1;
  const at = (x: number, y: number, corner = false): P => (corner ? [158 + (x - 158) * k, 64 + (y - 64) * k, 1] : [158 + (x - 158) * k, 64 + (y - 64) * k]);
  const bill = pen.curve([at(156, 58, true), at(142, 58), at(134, 68), at(136, 80, true), at(143, 73), at(156, 74, true)], true);
  pen.wash(bill, eagle ? accent : '#3d3732', { glow: 0.5 });
  pen.outline(bill, 1.2);
  pen.detail(() => {
    if (!eagle) pen.fill(pen.curve([[158, 57], [148, 57], [148, 64], [158, 68]], true), '#d8b44a', 0.95);
    pen.fill(pen.ellipse(172, 58, 6.4, 6), eagle ? '#d8c070' : '#6b4226', 1);
    pen.eye(172, 58, 4.2);
    pen.ink(pen.curve([[160, 51], [172, 49], [184, 55]]), 3, eagle ? '#a9a596' : dark(main, 0.5), 0.95);
  });
}

/** Seen as it nearly always is: overhead, wings up in a shallow V. */
function vulture(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  for (const s of [-1, 1]) {
    const x = (v: number) => 200 + s * v;
    for (let i = 0; i < 6; i++) feather(pen, [x(140), 100 + i * 7], [x(184 - i * 7), 52 + i * 15], 6, i < 3 ? main : mix(second, main, 0.3));
    const wing = pen.curve([[x(12), 158, 1], [x(48), 128], [x(98), 96], [x(150), 78], [x(160), 92], [x(146), 124], [x(104), 152], [x(56), 178], [x(14), 192, 1]], true);
    pen.wash(wing, second, { shade: 0.2 });
    pen.detail(() => pen.clip(wing, () => {
      pen.fill(pen.curve([[x(0), 150], [x(48), 122], [x(98), 90], [x(160), 70], [x(158), 96], [x(104), 118], [x(56), 148], [x(0), 176]], true), main, 0.96);
      for (let i = 0; i < 9; i++) pen.line(x(30 + i * 13), 160 - i * 5, x(38 + i * 13), 188 - i * 7, 1, dark(second, 0.4), 0.55);
    }));
    pen.outline(wing, 1.4);
  }
  for (const d of [-14, -5, 5, 14]) feather(pen, [200 + d * 0.5, 206], [200 + d * 1.3, 274 - Math.abs(d) * 0.4], 8, mix(main, second, 0.25));
  const body = pen.shape([[200, 138], [216, 150], [220, 178], [212, 206], [200, 216], [188, 206], [180, 178], [184, 150]], main, { line: 1.5, shade: 0.3 });
  pen.coat(body, 80, 1.57, 8, light(main, 0.3), 0.35);
  pen.shape([[200, 118], [209, 124], [210, 136], [204, 145], [196, 145], [190, 136], [191, 124]], accent, { line: 1.3 });
  pen.shape([[196, 119], [204, 119], [202, 110], [199, 106, 1]], '#e8dfc8', { line: 1 });
  pen.detail(() => { for (const s of [-1, 1]) pen.dot(200 + s * 6.5, 126, 2, '#1c1512', 1); });
}

/** Horned and saw-whet, face on. */
function owl(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const horned = /horned/.test(r.id);
  perch(pen, 262, 60, 340, -4);
  for (const dx of [-12, 0, 12]) feather(pen, [206 + dx * 0.6, 222], [208 + dx, horned ? 294 : 284], 9, dark(main, 0.15));
  if (horned) for (const s of [-1, 1]) {
    const tuft = pen.shape([[202 + s * 18, 44, 1], [202 + s * 34, 20], [202 + s * 58, 2, 1], [202 + s * 56, 30], [202 + s * 48, 54, 1]], dark(main, 0.25), { line: 1.3 });
    pen.coat(tuft, 26, s > 0 ? -1.1 : -2, 12, INK, 0.5);
  }
  const body = pen.curve(
    horned
      ? [[202, 30], [234, 34], [256, 54], [262, 84], [264, 108], [280, 146], [276, 202], [250, 246], [214, 260], [178, 256], [146, 234], [130, 192], [130, 146], [142, 108], [142, 84], [148, 54], [170, 34]]
      : [[202, 28], [242, 32], [272, 58], [280, 92], [268, 124], [276, 156], [268, 208], [246, 246], [214, 260], [180, 256], [150, 236], [136, 196], [136, 156], [140, 124], [126, 92], [134, 58], [162, 32]],
    true,
  );
  pen.wash(body, second, { shade: 0.22 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[110, 16], [296, 16], [292, 104], [264, 66], [236, 46], [202, 60], [168, 46], [142, 66], [114, 104]], true), main, 0.85);
    if (horned) {
      for (let row = 0; row < 14; row++) {
        const y = 128 + row * 9.4;
        pen.ink(pen.curve([[134, y - 5], [164, y + 3], [202, y + 6], [240, y + 3], [272, y - 5]]), 2.8, dark(main, 0.35), 0.72);
      }
      pen.blush(202, 118, 32, 13, '#f7f3e8', 1);
      return;
    }
    for (let k = 0; k < 7; k++) for (let row = 0; row < 5; row++) {
      const x = 156 + k * 15 + (row % 2) * 6;
      pen.ink(pen.curve([[x, 142 + row * 22], [x + 1, 152 + row * 22], [x, 162 + row * 22]]), 7, mix(main, '#a85c30', 0.35), 0.7);
    }
    for (let i = 0; i < 40; i++) pen.dot(pen.range(136, 270), pen.range(28, 52), 1.3, '#f7f3e8', 0.85);
  }));
  pen.outline(body, 1.6);
  for (const s of [-1, 1]) {
    const x = (v: number) => 203 + s * v;
    const wing = pen.curve([[x(62), 122], [x(74), 156], [x(70), 204], [x(50), 246], [x(36), 262], [x(42), 214], [x(50), 164]], true);
    pen.wash(wing, main, { shade: 0.25 });
    pen.detail(() => pen.clip(wing, () => {
      for (let i = 0; i < 9; i++) {
        if (horned) pen.ink(pen.curve([[x(30), 134 + i * 15], [x(52), 129 + i * 15], [x(78), 134 + i * 15]]), 3, dark(main, 0.5), 0.6);
        else pen.fill(pen.ellipse(x(50 + (i % 2) * 10), 136 + i * 13, 4, 3.4, 0, 9), '#f4efe2', 0.95);
      }
    }));
    pen.outline(wing, 1.2);
  }
  const spread = horned ? 23 : 28;
  for (const s of [-1, 1]) {
    const cx = 202 + s * spread;
    const disc = pen.ellipse(cx, 82, horned ? 24 : 30, horned ? 27 : 32, s * 0.14);
    pen.wash(disc, horned ? '#b97f52' : '#e9dfca', { shade: 0.1, edge: 0.2 });
    if (!horned) pen.detail(() => {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * 6.28;
        const at = (q: number): Pt => [cx + Math.cos(a) * q, 82 + Math.sin(a) * q * 1.06];
        pen.ink([at(16), at(22), at(28)], 2, main, 0.4);
      }
    });
    pen.outline(disc, horned ? 2.6 : 1.2, horned ? '#2b201a' : main, 0.8);
  }
  pen.detail(() => {
    for (const s of [-1, 1]) {
      const cx = 202 + s * (spread - 4);
      pen.ink(pen.curve([[202 + s * 4, 78], [202 + s * 16, 60], [202 + s * 34, 54]]), horned ? 5 : 7, '#f7f3e8', 0.95);
      pen.fill(pen.ellipse(cx, 80, 11.5, 11.5), '#17120f', 1);
      pen.fill(pen.ellipse(cx, 80, 10, 10), accent, 1);
      pen.eye(cx, 80, 5.2, '#15100d');
    }
  });
  const bill = pen.curve([[195, 84], [202, 81], [209, 84], [206, 99], [202, 106, 1], [198, 99]], true);
  pen.wash(bill, '#34302d', { shade: 0.25 });
  pen.outline(bill, 1.1);
  for (const x of [184, 220]) for (const d of [-7, 0, 7]) {
    pen.ink([[x + d * 0.8, 250], [x + d, 258], [x + d * 1.1, 267]], 5.5, '#cbb590', 1);
    pen.ink([[x + d * 1.1, 264], [x + d * 1.1, 271]], 2.2, INK, 0.9);
  }
}

/** Mallard, goose and loon, afloat. */
function water(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const kind = /goose/.test(r.id) ? 'goose' : /loon/.test(r.id) ? 'loon' : 'mallard';
  const white = '#f4f1e8';
  const y = kind === 'loon' ? 196 : 204;
  if (kind !== 'loon') for (const [t, w] of [[[352, 176], 9], [[348, 188], 8]] as Array<[Pt, number]>) feather(pen, [298, 178], t, w, kind === 'goose' ? '#1f1d1d' : '#efece3');
  const body = pen.curve([[124, 164], [146, 152], [184, 146], [236, 142], [286, 152], [320, 172], [304, 194], [250, 212], [190, 216], [142, 208], [114, 188]], true);
  pen.wash(body, kind === 'loon' ? main : second, { shade: 0.28 });
  pen.detail(() => pen.clip(body, () => {
    if (kind === 'mallard') {
      pen.fill(pen.curve([[104, 148], [148, 148], [164, 176], [154, 214], [104, 214]], true), '#6b3c28', 0.95);
      pen.fill(pen.curve([[288, 146], [334, 156], [326, 206], [290, 206], [300, 176]], true), '#1f1d1f', 0.95);
      for (let i = 0; i < 30; i++) pen.ink(pen.curve([[172 + i * 4, 176], [174 + i * 4, 192], [172 + i * 4, 208]]), 0.7, '#6f6a62', 0.35);
    } else if (kind === 'goose') {
      pen.blush(130, 184, 34, 26, '#ded3bf', 0.95);
      pen.blush(306, 190, 30, 14, white, 1);
      for (let i = 0; i < 14; i++) pen.ink(pen.curve([[172 + i * 9, 168], [177 + i * 9, 186], [172 + i * 9, 206]]), 3, main, 0.45);
    } else {
      for (let row = 0; row < 5; row++) for (let k = 0; k < 17; k++) pen.fill(pen.ellipse(140 + k * 10 + (row % 2) * 5, 152 + row * 9, 3.4 - row * 0.25, 2.6, 0, 8), white, 0.95);
      pen.blush(122, 190, 24, 16, white, 1);
    }
  }));
  pen.outline(body, 1.5);
  if (kind !== 'loon') {
    const wing = pen.curve([[170, 154], [206, 142], [252, 142], [296, 156], [324, 170], [286, 180], [236, 184], [192, 178]], true);
    pen.wash(wing, main, { shade: 0.3 });
    pen.outline(wing, 1.2);
    pen.detail(() => {
      for (let i = 0; i < 5; i++) pen.ink(pen.curve([[196 + i * 8, 160 + i * 4], [246 + i * 6, 160 + i * 4], [308 - i * 6, 172 + i * 1.6]]), 1, INK, 0.5);
      if (kind !== 'mallard') return;
      pen.fill(pen.curve([[240, 164], [280, 164], [284, 174], [244, 178]], true), white, 1);
      pen.fill(pen.curve([[243, 166], [278, 166], [281, 172], [247, 175]], true), '#2f54a4', 1);
    });
    if (kind === 'mallard') for (const d of [0, 7]) pen.ink(pen.curve([[312 + d, 166], [324 + d, 152], [320 + d, 142], [312 + d, 146]]), 3, '#1f1d1f', 0.95);
  }
  const neckColor = kind === 'loon' ? '#16201f' : accent;
  const [hx, hy]: Pt = kind === 'goose' ? [112, 52] : [118, 112];
  const neck = kind === 'goose'
    ? pen.limb([[146, 178, 26], [138, 142, 14], [126, 100, 10.5], [120, 66, 11.5]], neckColor, { openTop: true, from: second, line: 1.3 })
    : pen.limb([[142, 180, 24], [134, 148, 17], [126, 122, 15]], neckColor, { openTop: false, line: 1.3 });
  pen.detail(() => pen.clip(neck, () => {
    if (kind === 'mallard') {
      pen.fill(pen.curve([[90, 158], [180, 150], [190, 220], [90, 220]], true), '#6b3c28', 1);
      pen.ink(pen.curve([[112, 158], [134, 162], [158, 152]]), 6, white, 1);
    } else if (kind === 'loon') {
      for (let i = 0; i < 9; i++) pen.line(114 + i * 5, 142 - i * 0.8, 115 + i * 5, 154 - i * 0.8, 2.8, white, 1);
      pen.fill(pen.curve([[96, 164], [170, 160], [180, 220], [90, 220]], true), '#f0ede4', 0.95);
      for (let i = 0; i < 8; i++) pen.line(112 + i * 7, 166, 108 + i * 7, 186, 1.6, main, 0.6);
    }
  }));
  const head = pen.curve([[hx - 26, hy - 2], [hx - 18, hy - 16], [hx + 2, hy - 22], [hx + 20, hy - 12], [hx + 24, hy + 6], [hx + 12, hy + 18], [hx - 10, hy + 16], [hx - 24, hy + 10]], true);
  pen.wash(head, neckColor, { shade: 0.3, glow: kind === 'goose' ? 0.3 : 0.55 });
  if (kind === 'goose') pen.detail(() => pen.clip(head, () => pen.fill(pen.curve([[hx - 12, hy + 24], [hx - 8, hy + 6], [hx + 4, hy - 8], [hx + 12, hy + 2], [hx + 4, hy + 24]], true), '#f6f3ea', 1)));
  pen.outline(head, 1.4);
  const bills: Record<typeof kind, P[]> = {
    loon: [[hx - 24, hy - 5, 1], [hx - 48, hy - 2], [hx - 72, hy + 4, 1], [hx - 46, hy + 8], [hx - 22, hy + 9, 1]],
    goose: [[hx - 22, hy - 7, 1], [hx - 36, hy - 1], [hx - 47, hy + 6], [hx - 36, hy + 9], [hx - 22, hy + 10, 1]],
    mallard: [[hx - 22, hy - 8, 1], [hx - 38, hy + 1], [hx - 58, hy + 6], [hx - 60, hy + 12], [hx - 40, hy + 13], [hx - 20, hy + 11, 1]],
  };
  const bill = pen.curve(bills[kind], true);
  pen.wash(bill, kind === 'mallard' ? '#cdb83c' : '#1e1e21', { shade: 0.25, glow: 0.5 });
  pen.outline(bill, 1.1);
  pen.detail(() => {
    pen.fill(pen.ellipse(hx - 6, hy - 4.5, 5.4, 5), kind === 'loon' ? '#a01c18' : '#6b675f', kind === 'loon' ? 1 : 0.7);
    pen.eye(hx - 6, hy - 4.5, 3.4);
    pen.fill(pen.curve([[60, y], [200, y - 4], [350, y + 2], [350, y + 34], [60, y + 34]], true), '#ece3cb', 0.75);
    for (let i = 0; i < 9; i++) pen.ink(pen.curve([[70 + i * 7 + pen.jit(8), y + i * 5], [200 + pen.jit(20), y - 3 + i * 5.4], [342 - i * 9 + pen.jit(8), y + 1 + i * 5]]), 1.2, '#5d7884', 0.55 - i * 0.045);
  });
}

/** Hanging in front of a jewelweed. */
function hummingbird(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.detail(() => {
    pen.ink(pen.curve([[40, 300], [52, 220], [48, 150], [66, 112]]), 3, '#6d7f4a', 0.9);
    const bloom = pen.shape([[58, 112], [70, 100], [92, 98], [104, 106], [96, 116], [78, 122], [64, 124]], '#d8862f', { line: 1.1 });
    pen.clip(bloom, () => { for (let i = 0; i < 8; i++) pen.dot(pen.range(74, 98), pen.range(102, 116), 1.4, '#a8401c', 0.9); });
    pen.ink(pen.curve([[60, 118], [52, 130], [60, 138]]), 2.2, '#d8862f', 0.95);
  });
  // Wings a blur, thrown forward and back.
  for (const [a, l, alpha] of [[-1.05, 128, 0.62], [-0.72, 122, 0.4], [-1.42, 120, 0.4], [0.32, 118, 0.3]]) {
    const at = (turn: number, k: number): Pt => [232 + Math.cos(a + turn) * l * k, 130 + Math.sin(a + turn) * l * k];
    const wing = pen.curve([[222, 126, 1], at(-0.12, 0.55), at(0, 1), at(0.16, 0.6), [230, 142, 1]], true);
    pen.wash(wing, '#6b6660', { alpha, shade: 0.05, edge: 0.1 });
    if (alpha < 0.5) continue;
    pen.outline(wing, 1.1);
    pen.detail(() => { for (let i = 0; i < 5; i++) pen.ink([[228, 134], at(i * 0.04 - 0.06, 0.5), at(i * 0.03 - 0.05, 0.88)], 0.8, INK, 0.45); });
  }
  for (const [t, w] of [[[288, 252], 7], [[272, 262], 7], [[300, 240], 6]] as Array<[Pt, number]>) feather(pen, [250, 196], t, w, '#2b2d33');
  const body = pen.curve([[166, 96], [176, 80], [196, 74], [216, 84], [232, 110], [248, 146], [260, 188], [250, 204], [226, 196], [200, 170], [184, 138], [172, 118]], true);
  pen.wash(body, main, { shade: 0.2, glow: 0.5 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[160, 106], [180, 112], [200, 132], [222, 168], [240, 200], [220, 214], [184, 180], [160, 130]], true), second, 0.96);
    pen.fill(pen.curve([[162, 98], [178, 100], [198, 112], [202, 130], [188, 142], [172, 124]], true), accent, 0.97);
    pen.stipple(pen.ellipse(186, 118, 16, 18), 30, '#e85a5e', 0.7, 1.4, 0.8);
    for (let i = 0; i < 40; i++) {
      const x = pen.range(196, 256);
      const top = 76 + (x - 196) * 1.5;
      pen.ink(pen.curve([[x - 3, top], [x + 1, top + 4], [x + 4, top + 1]]), 0.9, dark(main, 0.5), 0.45);
    }
  }));
  pen.outline(body, 1.4);
  const bill = pen.curve([[168, 92, 1], [136, 97], [100, 104, 1], [136, 101], [168, 99, 1]], true);
  pen.wash(bill, '#1f1e20', {});
  pen.outline(bill, 1);
  pen.detail(() => pen.eye(186, 90, 4.4));
}

export const NEIGHBOUR_BIRDS: Record<string, (pen: Pen, r: FaunaRecord) => void> = {
  downy_woodpecker: pied,
  hairy_woodpecker: pied,
  white_breasted_nuthatch: nuthatch,
  red_breasted_nuthatch: nuthatch,
  red_tailed_hawk: raptor,
  bald_eagle: raptor,
  turkey_vulture: vulture,
  great_horned_owl: owl,
  northern_saw_whet_owl: owl,
  mallard: water,
  canada_goose: water,
  common_loon: water,
  ruby_throated_hummingbird: hummingbird,
};
