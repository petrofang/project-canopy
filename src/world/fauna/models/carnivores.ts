import { mixRgb, ramp, rgb, type PaintFn, type Rgb } from './MeshKit';
import { fur, type QuadSpec } from './quadKit';

const INK = rgb(0x1b1613);

/* ---------------------------------------------------------------- black bear */

const bearCoat = rgb(0x352c27);
const bearLeg: PaintFn = (p) => fur(p.y < 0.035 && p.s > 0.5 ? rgb(0x2c2724) : bearCoat, { gloss: -0.9, grain: 0.42 });
export const bear: QuadSpec = {
  ref: 182,
  tile: 0.24,
  chest: 5,
  neck: 8,
  head: 10,
  seg: 18,
  legSeg: 9,
  rings: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1],
  st: [
    [-0.755, 0.6, -0.725, 0.46, 0.085],
    [-0.72, 0.725, -0.705, 0.375, 0.17],
    [-0.6, 0.845, -0.6, 0.325, 0.245],
    [-0.42, 0.9, -0.435, 0.3, 0.278],
    [-0.19, 0.898, -0.205, 0.285, 0.285],
    [0.04, 0.87, 0.025, 0.28, 0.275],
    [0.23, 0.862, 0.215, 0.3, 0.255],
    [0.39, 0.866, 0.415, 0.36, 0.225],
    [0.52, 0.872, 0.58, 0.465, 0.19],
    [0.63, 0.89, 0.685, 0.555, 0.162],
    [0.735, 0.925, 0.765, 0.6, 0.148],
    [0.825, 0.925, 0.83, 0.612, 0.14],
    [0.9, 0.865, 0.895, 0.615, 0.112],
    [0.955, 0.788, 0.955, 0.618, 0.074],
    [1.02, 0.756, 1.015, 0.625, 0.057],
    [1.068, 0.733, 1.06, 0.64, 0.043],
    [1.082, 0.708, 1.074, 0.66, 0.02],
  ],
  paint: (p) => {
    const muzzle = ramp(12.4, 13.3, p.t);
    const brown = mixRgb(rgb(0x9c7a58), rgb(0x7d5f45), ramp(0.35, 0.1, p.s));
    // Brown muzzle with a black nose pad, and a faint warm bloom along the back.
    const c = mixRgb(mixRgb(rgb(0x3f352f), bearCoat, ramp(0.05, 0.5, p.s)), brown, muzzle);
    return fur(c, { m: INK, d: Math.min((p.t - 14.7) * 0.05, (0.66 - p.s) * 0.12), gloss: p.t > 14.8 ? 0.35 : -0.9 + muzzle * 0.4, grain: 0.42 - muzzle * 0.2 });
  },
  mounds: [
    { c: [0.0, 0.72, -0.44], r: [0.25, 0.19, 0.24], k: 0.12 },
    { c: [0.085, 0.69, 0.8], r: [0.07, 0.075, 0.075], k: 0.05 },
    { c: [0.12, 0.62, 0.38], r: [0.12, 0.17, 0.15], k: 0.1 },
  ],
  fore: {
    x: 0.17,
    joints: [2, 3],
    blend: 0.12,
    // Bowed out at the elbow, toes turned in.
    pts: [
      [0.36, 0.67, 0.17, 0.085, 0.13],
      [0.35, 0.51, 0.142, 0.088, 0.16],
      [0.315, 0.37, 0.1, 0.083, 0.187],
      [0.332, 0.21, 0.076, 0.073, 0.182],
      [0.345, 0.095, 0.066, 0.07, 0.168],
    ],
    foot: { len: 0.16, w: 0.08, h: 0.062 },
    paint: bearLeg,
  },
  hind: {
    x: 0.165,
    joints: [2, 3],
    blend: 0.13,
    pts: [
      [-0.5, 0.66, 0.225, 0.11, 0.115],
      [-0.455, 0.49, 0.2, 0.108, 0.15],
      [-0.39, 0.34, 0.128, 0.09, 0.175],
      [-0.48, 0.19, 0.082, 0.073, 0.172],
      [-0.5, 0.095, 0.068, 0.067, 0.168],
    ],
    foot: { len: 0.2, w: 0.078, h: 0.06, heel: 0.03 },
    paint: bearLeg,
  },
  tail: { seg: 6, blend: 0.05, pts: [[0, 0.62, -0.68, 0.06], [0, 0.59, -0.75, 0.045], [0, 0.545, -0.785, 0.032], [0, 0.51, -0.785, 0.006]], paint: bearLeg },
  ear: { at: [0.104, 0.875, 0.762], h: 0.082, w: 0.05, out: 0.72, back: 0.2, turn: 0.35, round: 1, outer: bearCoat, inner: rgb(0x5a4e48), cup: 0.6 },
  eye: { at: [0.925, 0.775], r: 0.0105, lift: 0.002 },
  extra: (k) => {
    for (const [z, x, b] of [[0.5, 0.168, 'f'], [-0.302, 0.168, 'h']] as const) {
      for (const [n, s] of [['L', 1], ['R', -1]] as const) {
        for (let i = 0; i < 4; i++) {
          const cx = s * x + (i - 1.5) * 0.031;
          const back = Math.abs(i - 1.5) * 0.01;
          k.spike([cx, 0.026, z - 0.012 - back], [cx, 0.008, z + 0.016 - back], 0.0065, `${b}${n}3`, { c: rgb(0x4a423c), gloss: 0.15 });
        }
      }
    }
  },
};

/* ---------------------------------------------------------------- red fox */

const foxRed = rgb(0xb0744a);
const foxBlack = rgb(0x352d2a);
const foxWhite = rgb(0xe0dace);
/** Black "stockings" that fade into the coat. */
const stocking =
  (from: number): PaintFn =>
  (p) =>
    fur(mixRgb(foxRed, foxBlack, ramp(from, from - 0.08, p.y)));
export const fox: QuadSpec = {
  ref: 79.5,
  tile: 0.12,
  chest: 4,
  neck: 6,
  head: 9,
  seg: 14,
  legSeg: 7,
  rings: [1, 2, 2, 2, 2, 2, 2, 2, 1, 2, 2, 1, 1, 1],
  st: [
    [-0.305, 0.345, -0.3, 0.285, 0.026],
    [-0.27, 0.38, -0.278, 0.235, 0.052],
    [-0.175, 0.397, -0.185, 0.218, 0.063],
    [-0.05, 0.387, -0.06, 0.226, 0.061],
    [0.07, 0.383, 0.065, 0.204, 0.068],
    [0.16, 0.392, 0.175, 0.202, 0.065],
    [0.215, 0.414, 0.25, 0.25, 0.06],
    [0.258, 0.45, 0.3, 0.315, 0.055],
    [0.293, 0.482, 0.335, 0.352, 0.054],
    [0.332, 0.499, 0.362, 0.37, 0.059],
    [0.37, 0.482, 0.386, 0.379, 0.051],
    [0.405, 0.447, 0.41, 0.385, 0.031],
    [0.443, 0.427, 0.442, 0.387, 0.0185],
    [0.482, 0.414, 0.478, 0.388, 0.013],
    [0.494, 0.404, 0.488, 0.392, 0.006],
  ],
  paint: (p) => {
    // Grizzled rump, white bib running up the throat onto cheeks and upper lip.
    const c = mixRgb(mixRgb(foxRed, rgb(0x916443), ramp(0.3, 0, p.s) * 0.55), rgb(0xc9b9a4), ramp(0.82, 1, p.s) * ramp(5, 4, p.t) * 0.6);
    const bib = Math.min((p.s - (p.t > 9.6 ? 0.6 : p.t > 6.5 ? 0.68 : 0.8)) * 0.1, (p.t - 4.6) * 0.02);
    return p.t > 13.2 ? { c: INK, gloss: 0.4 } : fur(c, { m: foxWhite, d: bib });
  },
  mounds: [
    // Cheek ruff and chest fur.
    { c: [0.034, 0.415, 0.353], r: [0.026, 0.04, 0.026], k: 0.018 },
    { c: [0, 0.29, 0.23], r: [0.045, 0.06, 0.035], k: 0.03 },
  ],
  fore: {
    x: 0.038,
    joints: [2, 4],
    blend: 0.035,
    pts: [
      [0.165, 0.315, 0.056, 0.026, 0.034],
      [0.157, 0.255, 0.045, 0.025, 0.039],
      [0.139, 0.2, 0.027, 0.02],
      [0.149, 0.135, 0.017, 0.0145],
      [0.153, 0.072, 0.0148, 0.0138],
      [0.156, 0.026, 0.0138, 0.0148],
    ],
    foot: { len: 0.041, w: 0.0175, h: 0.018 },
    paint: stocking(0.21),
  },
  hind: {
    x: 0.04,
    joints: [2, 3],
    blend: 0.04,
    pts: [
      [-0.21, 0.335, 0.068, 0.028, 0.03],
      [-0.193, 0.275, 0.062, 0.028, 0.037],
      [-0.166, 0.21, 0.036, 0.022],
      [-0.237, 0.12, 0.0168, 0.0138],
      [-0.221, 0.055, 0.0138, 0.0128],
      [-0.216, 0.025, 0.0138, 0.0145],
    ],
    foot: { len: 0.041, w: 0.0168, h: 0.018 },
    paint: stocking(0.14),
  },
  tail: {
    seg: 9,
    blend: 0.025,
    pts: [
      [0, 0.33, -0.27, 0.026],
      [0, 0.312, -0.325, 0.034],
      [0, 0.272, -0.392, 0.052],
      [0, 0.222, -0.465, 0.061],
      [0, 0.183, -0.545, 0.058],
      [0, 0.162, -0.62, 0.043],
      [0, 0.155, -0.678, 0.022],
      [0, 0.153, -0.705, 0.003],
    ],
    paint: (p) => fur(mixRgb(foxRed, rgb(0x5d4334), ramp(2, 4.2, p.t) * ramp(0.7, 0.2, p.s) * 0.7), { m: foxWhite, d: (p.t - 5.1) * 0.03, grain: 0.45 }),
  },
  ear: { at: [0.034, 0.484, 0.312], h: 0.092, w: 0.04, out: 0.36, back: 0.12, turn: 0.4, round: 0, outer: foxBlack, inner: rgb(0xcbbca8) },
  eye: { at: [0.395, 0.441], r: 0.0074, lift: 0.0004 },
};

/* ---------------------------------------------------------------- bobcat */

const catTan = rgb(0xa08a69);
const catGrey = rgb(0x8d7e6c);
const catWhite = rgb(0xddd4c3);
const catDark = rgb(0x3a2f28);
const catLeg: PaintFn = (p) => {
  // Bars on the inner forearm, spots elsewhere, pale toes.
  return fur(mixRgb(catTan, catWhite, ramp(0.12, 0.03, p.y) * 0.45), { spots: 0.45 * ramp(0.03, 0.08, p.y), bars: p.side * p.x < 0 ? 0.3 : 0 });
};
export const bobcat: QuadSpec = {
  ref: 88,
  tile: 0.26,
  chest: 4,
  neck: 6,
  head: 8,
  seg: 14,
  legSeg: 7,
  rings: [1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1],
  st: [
    [-0.375, 0.455, -0.37, 0.375, 0.04],
    [-0.335, 0.508, -0.345, 0.3, 0.07],
    [-0.215, 0.53, -0.23, 0.285, 0.083],
    [-0.05, 0.5, -0.06, 0.28, 0.079],
    [0.1, 0.483, 0.085, 0.256, 0.087],
    [0.205, 0.49, 0.225, 0.252, 0.081],
    [0.275, 0.512, 0.315, 0.32, 0.071],
    [0.33, 0.55, 0.365, 0.385, 0.068],
    [0.376, 0.582, 0.398, 0.4, 0.077],
    [0.42, 0.581, 0.432, 0.403, 0.077],
    [0.455, 0.555, 0.461, 0.407, 0.067],
    [0.482, 0.519, 0.484, 0.412, 0.049],
    [0.505, 0.499, 0.501, 0.421, 0.034],
    [0.518, 0.485, 0.512, 0.441, 0.017],
  ],
  paint: (p) => {
    const head = ramp(6.8, 7.8, p.t);
    let c = mixRgb(mixRgb(catGrey, catTan, ramp(0.05, 0.4, p.s)), catWhite, ramp(0.74, 0.9, p.s));
    // Pale muzzle, chin and spectacles; small brick-pink nose.
    c = mixRgb(c, catWhite, ramp(9.7, 10.9, p.t) * ramp(0.488, 0.466, p.y));
    c = mixRgb(c, catWhite, ramp(0.03, 0.017, Math.hypot(p.z - 0.462, p.y - 0.518)) * 0.6);
    if (p.t > 11.3 && Math.hypot(p.x * 0.8, p.y - 0.49) < 0.013) return { c: rgb(0x9a6455), gloss: 0.15 };
    // Dark bars curve down the ruff behind the cheek.
    const r = Math.hypot(p.z - 0.45, p.y - 0.5);
    const bar = p.t > 7.2 && p.t < 9.6 && p.s > 0.36 ? 0.0055 - Math.abs(r - 0.078) * 0.8 - Math.max(0, p.y - 0.53) * 0.4 : -1;
    return fur(c, { m: catDark, d: bar, spots: (1 - head) * (0.18 + 0.34 * ramp(0.05, 0.4, p.s)), streaks: head * ramp(0.32, 0.1, p.s) * 0.75 });
  },
  mounds: [
    // Ruff flaring below the ears, whisker pads, chin.
    { c: [0.066, 0.447, 0.372], r: [0.032, 0.064, 0.026], k: 0.02 },
    { c: [0.018, 0.458, 0.496], r: [0.018, 0.017, 0.019], k: 0.012 },
  ],
  fore: {
    x: 0.052,
    joints: [2, 4],
    blend: 0.05,
    pts: [
      [0.225, 0.405, 0.07, 0.034, 0.045],
      [0.215, 0.325, 0.058, 0.034, 0.053],
      [0.19, 0.25, 0.038, 0.029],
      [0.201, 0.165, 0.028, 0.0245],
      [0.206, 0.085, 0.0235, 0.0225],
      [0.209, 0.038, 0.0215, 0.023],
    ],
    foot: { len: 0.06, w: 0.0285, h: 0.028 },
    paint: catLeg,
  },
  hind: {
    x: 0.054,
    joints: [2, 3],
    blend: 0.055,
    pts: [
      [-0.255, 0.445, 0.092, 0.038, 0.04],
      [-0.23, 0.365, 0.084, 0.039, 0.05],
      [-0.195, 0.285, 0.051, 0.032],
      [-0.288, 0.155, 0.0255, 0.0215],
      [-0.268, 0.075, 0.021, 0.02],
      [-0.262, 0.036, 0.021, 0.022],
    ],
    foot: { len: 0.062, w: 0.0275, h: 0.027 },
    paint: catLeg,
  },
  tail: {
    seg: 8,
    blend: 0.03,
    pts: [
      [0, 0.465, -0.345, 0.026],
      [0, 0.447, -0.4, 0.025],
      [0, 0.418, -0.445, 0.0245],
      [0, 0.392, -0.482, 0.0225],
      [0, 0.38, -0.506, 0.015],
      [0, 0.376, -0.517, 0.003],
    ],
    // Black only on the upper side of the tip.
    paint: (p) => fur(mixRgb(catTan, catWhite, ramp(0.5, 0.75, p.s)), { m: catDark, d: Math.min((p.t - 3) * 0.03, (0.52 - p.s) * 0.1), bars: 0.45 }),
  },
  ear: { at: [0.049, 0.572, 0.383], h: 0.063, w: 0.037, out: 0.45, back: 0.1, turn: 0.35, round: 0.35, outer: catDark, inner: rgb(0xc7b8a2) },
  eye: { at: [0.463, 0.52], r: 0.009, ring: rgb(0xcfc3ac), lift: 0.0008 },
  extra: (k) => {
    for (const [n, s] of [['L', 1], ['R', -1]] as const) k.spike([s * 0.075, 0.626, 0.377], [s * 0.081, 0.648, 0.373], 0.0035, `ear${n}`, fur(catDark as Rgb));
  },
};
