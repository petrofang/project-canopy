import { mixRgb, ramp, rgb, type PaintFn } from './MeshKit';
import { mustelid } from './mustelids';
import { fur, type QuadSpec } from './quadKit';

/** Middle-sized mammals of field, brook and dooryard. */

const INK = rgb(0x1b1613);

/* ---------------------------------------------------------------- coyote (outline in metres) */

const yoteGrey = rgb(0x8f8171);
const yoteTan = rgb(0xa67f59);
const yotePale = rgb(0xd6cab5);
const yoteDark = rgb(0x3b332d);
const yoteLeg: PaintFn = (p) => fur(mixRgb(rgb(0xb08a63), yoteGrey, ramp(0.36, 0.5, p.y)), { m: yoteDark, d: p.s < 0.22 && p.y > 0.1 && p.y < 0.3 && p.z > 0 ? 0.004 : -0.03 });
export const coyote: QuadSpec = {
  ref: 100,
  tile: 0.15,
  chest: 4,
  neck: 6,
  head: 9,
  seg: 14,
  legSeg: 7,
  rings: [1, 2, 2, 2, 2, 2, 2, 2, 1, 2, 2, 1, 1, 1],
  // Taller on its legs than a fox and deeper in the chest, with a long wedge of a muzzle.
  st: [
    [-0.385, 0.525, -0.38, 0.45, 0.03],
    [-0.345, 0.572, -0.355, 0.385, 0.062],
    [-0.225, 0.592, -0.235, 0.352, 0.077],
    [-0.065, 0.582, -0.075, 0.342, 0.078],
    [0.09, 0.58, 0.08, 0.305, 0.087],
    [0.2, 0.592, 0.22, 0.31, 0.083],
    [0.265, 0.615, 0.31, 0.385, 0.075],
    [0.315, 0.655, 0.368, 0.468, 0.068],
    [0.36, 0.69, 0.41, 0.522, 0.066],
    [0.41, 0.708, 0.443, 0.546, 0.07],
    [0.462, 0.69, 0.48, 0.553, 0.061],
    [0.508, 0.648, 0.515, 0.556, 0.042],
    [0.562, 0.622, 0.561, 0.555, 0.029],
    [0.618, 0.606, 0.612, 0.559, 0.0215],
    [0.634, 0.594, 0.627, 0.565, 0.009],
  ],
  paint: (p) => {
    // Grizzled saddle of black-tipped hairs, tawny face and shanks, pale throat and belly.
    const c = mixRgb(mixRgb(rgb(0x6f6459), yoteGrey, ramp(0.05, 0.34, p.s)), yoteTan, Math.max(ramp(8.6, 10.5, p.t) * ramp(0.65, 0.45, p.s), ramp(0.5, 0.66, p.s) * ramp(6, 4.5, p.t) * 0.4));
    const pale = Math.max(ramp(0.74, 0.88, p.s), ramp(9.8, 11, p.t) * ramp(0.58, 0.7, p.s));
    return p.t > 13.2 ? { c: INK, gloss: 0.4 } : fur(mixRgb(c, yotePale, pale), { grain: 0.42, streaks: ramp(0.42, 0.1, p.s) * ramp(9, 7, p.t) * 0.6 });
  },
  mounds: [
    { c: [0.042, 0.602, 0.43], r: [0.03, 0.045, 0.032], k: 0.022 },
    { c: [0, 0.42, 0.275], r: [0.055, 0.085, 0.045], k: 0.04 },
  ],
  fore: {
    x: 0.052,
    joints: [2, 4],
    blend: 0.045,
    pts: [
      [0.205, 0.47, 0.072, 0.033, 0.046],
      [0.195, 0.385, 0.056, 0.031, 0.052],
      [0.172, 0.3, 0.034, 0.0245],
      [0.184, 0.2, 0.021, 0.0175],
      [0.189, 0.1, 0.018, 0.0165],
      [0.193, 0.034, 0.017, 0.018],
    ],
    foot: { len: 0.052, w: 0.022, h: 0.023 },
    paint: yoteLeg,
  },
  hind: {
    x: 0.053,
    joints: [2, 3],
    blend: 0.05,
    pts: [
      [-0.27, 0.5, 0.086, 0.036, 0.04],
      [-0.248, 0.41, 0.078, 0.035, 0.048],
      [-0.212, 0.315, 0.045, 0.027],
      [-0.302, 0.182, 0.0205, 0.0165],
      [-0.282, 0.082, 0.0168, 0.0155],
      [-0.276, 0.033, 0.0168, 0.0175],
    ],
    foot: { len: 0.051, w: 0.021, h: 0.023 },
    paint: yoteLeg,
  },
  tail: {
    seg: 8,
    blend: 0.03,
    // Carried low, bottle-shaped, tipped with black: never white.
    pts: [
      [0, 0.505, -0.345, 0.03],
      [0, 0.465, -0.415, 0.036],
      [0, 0.392, -0.468, 0.05],
      [0, 0.305, -0.502, 0.053],
      [0, 0.222, -0.525, 0.043],
      [0, 0.165, -0.54, 0.024],
      [0, 0.142, -0.546, 0.003],
    ],
    paint: (p) => fur(mixRgb(yoteGrey, yoteTan, ramp(0.4, 0.8, p.s) * 0.6), { m: INK, d: (p.t - 4.4) * 0.03, grain: 0.5, streaks: 0.4 }),
  },
  ear: { at: [0.041, 0.695, 0.388], h: 0.104, w: 0.043, out: 0.32, back: 0.06, turn: 0.4, round: 0, outer: rgb(0x8f6847), inner: rgb(0xcfc2ac) },
  eye: { at: [0.487, 0.632], r: 0.0084, lift: 0.0004 },
};

/* ---------------------------------------------------------------- raccoon (outline in metres of a 60 cm animal) */

const coonGrey = rgb(0x7d766c);
const coonPale = rgb(0xd8d3c6);
const coonDark = rgb(0x231e1c);
const coonLeg: PaintFn = (p) => fur(mixRgb(rgb(0x55504a), coonGrey, ramp(0.05, 0.13, p.y)), { grain: 0.4 });
export const raccoon: QuadSpec = {
  ref: 62,
  tile: 0.1,
  chest: 4,
  neck: 6,
  head: 7,
  seg: 14,
  legSeg: 7,
  rings: [1, 2, 2, 2, 2, 1, 1, 2, 2, 1, 1],
  // Rump high, back arched, head low: it walks like a small bear.
  st: [
    [-0.265, 0.205, -0.255, 0.14, 0.03],
    [-0.235, 0.262, -0.235, 0.098, 0.072],
    [-0.155, 0.296, -0.155, 0.082, 0.098],
    [-0.04, 0.292, -0.045, 0.082, 0.102],
    [0.075, 0.262, 0.07, 0.085, 0.093],
    [0.15, 0.238, 0.16, 0.095, 0.078],
    [0.2, 0.236, 0.222, 0.112, 0.064],
    [0.245, 0.24, 0.262, 0.118, 0.064],
    [0.288, 0.222, 0.293, 0.118, 0.056],
    [0.32, 0.184, 0.317, 0.12, 0.033],
    [0.35, 0.162, 0.345, 0.125, 0.0195],
    [0.36, 0.152, 0.355, 0.132, 0.008],
  ],
  paint: (p) => {
    const face = ramp(6.7, 7.4, p.t);
    const coat = mixRgb(mixRgb(rgb(0x5f5850), coonGrey, ramp(0.05, 0.35, p.s)), rgb(0xa09788), ramp(0.7, 0.92, p.s));
    // White brows and muzzle round a black mask that runs back from each eye and down the cheek.
    const pale = Math.max(ramp(0.198, 0.212, p.y) * ramp(0.262, 0.28, p.z), ramp(9.2, 9.8, p.t), ramp(0.158, 0.142, p.y) * ramp(0.27, 0.285, p.z)) * face;
    const mask = 0.021 - Math.hypot((p.z - 0.298) * 0.55, p.y - 0.178 + (0.3 - p.z) * 0.35);
    if (p.t > 10.5 && p.s < 0.75) return { c: INK, gloss: 0.4 };
    return fur(mixRgb(coat, coonPale, pale), { m: coonDark, d: p.t > 6.9 && p.t < 9.7 && Math.abs(p.x) > 0.012 ? mask : p.t >= 9.7 ? 0.007 - Math.abs(p.x) - Math.max(0, p.y - 0.2) : -0.03, grain: 0.45, streaks: (1 - face) * ramp(0.45, 0.15, p.s) * 0.4 });
  },
  mounds: [{ c: [0.043, 0.158, 0.262], r: [0.032, 0.042, 0.034], k: 0.022 }],
  fore: {
    x: 0.052,
    joints: [1, 2],
    blend: 0.04,
    pts: [
      [0.12, 0.158, 0.05, 0.026, 0.044],
      [0.112, 0.096, 0.029, 0.021, 0.056],
      [0.12, 0.04, 0.0165, 0.0155, 0.056],
      [0.123, 0.022, 0.0145, 0.015, 0.056],
    ],
    foot: { len: 0.05, w: 0.0195, h: 0.016 },
    paint: coonLeg,
  },
  hind: {
    x: 0.058,
    joints: [1, 2],
    blend: 0.045,
    pts: [
      [-0.165, 0.178, 0.077, 0.034, 0.05],
      [-0.132, 0.11, 0.05, 0.029, 0.062],
      [-0.178, 0.045, 0.021, 0.0185, 0.064],
      [-0.176, 0.022, 0.0175, 0.018, 0.064],
    ],
    foot: { len: 0.082, w: 0.0225, h: 0.0175, heel: 0.012 },
    paint: coonLeg,
  },
  tail: {
    seg: 8,
    rings: 2,
    blend: 0.03,
    pts: [
      [0, 0.175, -0.235, 0.034],
      [0, 0.155, -0.285, 0.039],
      [0, 0.125, -0.34, 0.043],
      [0, 0.1, -0.395, 0.043],
      [0, 0.083, -0.445, 0.039],
      [0, 0.074, -0.49, 0.029],
      [0, 0.071, -0.52, 0.004],
    ],
    // Black rings, one to each joint of the walk along it, ending in a black tip.
    paint: (p) => fur(rgb(0xa99e8c), { m: coonDark, d: Math.max((Math.abs((p.t % 1) - 0.5) - 0.25) * 0.05 * (p.t > 0.4 ? 1 : -1), (p.t - 5.2) * 0.05), grain: 0.5 }),
  },
  ear: { cup: 0.5, at: [0.047, 0.228, 0.248], h: 0.037, w: 0.0235, out: 0.55, back: 0.1, turn: 0.4, round: 1, outer: rgb(0x6d665d), inner: rgb(0xd0c8b8), tip: coonPale },
  eye: { at: [0.306, 0.178], r: 0.0072, lift: 0.0008 },
};

/* ---------------------------------------------------------------- striped skunk (outline unit = metres of a 45 cm animal) */

const skunkBlack = rgb(0x1c191b);
const skunkWhite = rgb(0xe6e2d8);
const skunkLeg: PaintFn = () => fur(skunkBlack, { m: skunkWhite, d: -0.03, gloss: -0.9 });
export const skunk: QuadSpec = {
  ref: 46,
  tile: 0.09,
  chest: 4,
  neck: 6,
  head: 7,
  seg: 16,
  legSeg: 6,
  rings: [1, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1],
  // Broad low rump tapering to a small pointed head.
  st: [
    [-0.215, 0.135, -0.205, 0.085, 0.03],
    [-0.19, 0.185, -0.19, 0.05, 0.064],
    [-0.12, 0.206, -0.12, 0.04, 0.081],
    [-0.03, 0.194, -0.035, 0.042, 0.077],
    [0.05, 0.168, 0.05, 0.045, 0.066],
    [0.105, 0.146, 0.115, 0.05, 0.053],
    [0.145, 0.135, 0.158, 0.057, 0.042],
    [0.178, 0.13, 0.188, 0.06, 0.037],
    [0.208, 0.115, 0.211, 0.061, 0.03],
    [0.232, 0.096, 0.231, 0.062, 0.02],
    [0.25, 0.084, 0.247, 0.065, 0.0125],
    [0.256, 0.078, 0.252, 0.069, 0.005],
  ],
  paint: (p) => {
    // White cap on the nape that forks over the shoulders and runs back along each side; thin blaze down the nose.
    const none = -0.03;
    const cap = p.t < 7.6 && p.t > 5 ? (0.2 - p.s) * 0.14 : none;
    const fork = p.t <= 5.3 ? 0.0125 - Math.abs(p.s - (0.125 + 0.125 * ramp(5.2, 2.6, p.t))) * 0.13 : none;
    const blaze = p.t > 7.6 && p.t < 9.6 ? 0.0035 - Math.abs(p.x) - Math.max(0, 0.09 - p.y) : none;
    return p.t > 10.4 ? { c: INK, m: skunkWhite, d: none, gloss: 0.4 } : fur(skunkBlack, { m: skunkWhite, d: Math.max(none, cap, fork, blaze), gloss: -0.9, grain: 0.4 });
  },
  fore: {
    x: 0.038,
    joints: [1, 2],
    blend: 0.028,
    pts: [
      [0.075, 0.098, 0.034, 0.02, 0.032],
      [0.07, 0.058, 0.02, 0.0155, 0.041],
      [0.077, 0.025, 0.0125, 0.012, 0.042],
      [0.079, 0.016, 0.0115, 0.012, 0.042],
    ],
    foot: { len: 0.032, w: 0.014, h: 0.0125 },
    paint: skunkLeg,
  },
  hind: {
    x: 0.046,
    joints: [1, 2],
    blend: 0.034,
    pts: [
      [-0.13, 0.115, 0.058, 0.027, 0.04],
      [-0.105, 0.068, 0.036, 0.022, 0.05],
      [-0.138, 0.028, 0.0165, 0.0145, 0.052],
      [-0.136, 0.016, 0.0135, 0.014, 0.052],
    ],
    foot: { len: 0.054, w: 0.016, h: 0.0125, heel: 0.008 },
    paint: skunkLeg,
  },
  tail: {
    seg: 8,
    rings: 1,
    blend: 0.03,
    // A great plume, held up and arching over.
    pts: [
      [0, 0.12, -0.19, 0.03, 0.03],
      [0, 0.142, -0.245, 0.042, 0.042],
      [0, 0.182, -0.3, 0.056, 0.055],
      [0, 0.232, -0.345, 0.063, 0.062],
      [0, 0.277, -0.395, 0.06, 0.058],
      [0, 0.292, -0.45, 0.044, 0.042],
      [0, 0.282, -0.495, 0.018, 0.018],
      [0, 0.274, -0.51, 0.002, 0.002],
    ],
    paint: (p) => fur(skunkBlack, { m: skunkWhite, d: Math.max((Math.abs(p.s - 0.5) < 0.3 ? 0.006 : -0.006), (p.t - 6) * 0.02), grain: 0.7, streaks: 0.5, gloss: -0.9 }),
  },
  ear: { cup: 0.5, at: [0.026, 0.122, 0.182], h: 0.018, w: 0.0145, out: 0.7, back: 0.3, round: 1, outer: skunkBlack, inner: rgb(0x3a3235) },
  eye: { at: [0.217, 0.094], r: 0.0044, lift: 0.0005 },
};

/* ---------------------------------------------------------------- woodchuck (outline unit = head and body) */

const chuck = rgb(0x7e6349);
const chuckLeg: PaintFn = (p) => fur(mixRgb(rgb(0x2f2520), rgb(0x86583a), ramp(0.05, 0.14, p.y)));
export const woodchuck: QuadSpec = {
  ref: 90,
  tile: 0.12,
  chest: 4,
  neck: 5,
  head: 7,
  seg: 14,
  legSeg: 7,
  rings: [1, 2, 2, 2, 2, 1, 1, 2, 2, 1, 1],
  // A furry sandbag on short legs, flat-headed and blunt.
  st: [
    [-0.42, 0.17, -0.41, 0.085, 0.06],
    [-0.385, 0.262, -0.38, 0.048, 0.122],
    [-0.27, 0.328, -0.27, 0.036, 0.162],
    [-0.1, 0.33, -0.1, 0.038, 0.164],
    [0.06, 0.308, 0.06, 0.052, 0.143],
    [0.17, 0.296, 0.18, 0.082, 0.118],
    [0.25, 0.3, 0.265, 0.115, 0.1],
    [0.32, 0.302, 0.33, 0.13, 0.09],
    [0.385, 0.28, 0.388, 0.14, 0.074],
    [0.432, 0.245, 0.43, 0.148, 0.053],
    [0.455, 0.22, 0.45, 0.158, 0.034],
    [0.463, 0.205, 0.458, 0.175, 0.012],
  ],
  paint: (p) => {
    const grizzle = ramp(0.6, 0.3, p.s) * ramp(8, 6, p.t);
    let c = mixRgb(mixRgb(rgb(0x8d755b), chuck, ramp(0.1, 0.5, p.s)), rgb(0x9b6843), ramp(0.6, 0.85, p.s));
    // Dark crown, pale round the nose and chin.
    c = mixRgb(c, rgb(0x3f3028), ramp(7, 8, p.t) * ramp(0.42, 0.26, p.s));
    c = mixRgb(c, rgb(0xbfae96), ramp(9, 10, p.t));
    return fur(c, { m: INK, d: p.t > 10 ? 0.021 - Math.hypot(p.x * 0.8, p.y - 0.216) : -0.04, grain: 0.55, streaks: grizzle * -0.24 });
  },
  mounds: [{ c: [0.052, 0.19, 0.36], r: [0.04, 0.05, 0.05], k: 0.03 }],
  fore: {
    x: 0.08,
    joints: [1, 2],
    blend: 0.05,
    pts: [
      [0.14, 0.16, 0.06, 0.036, 0.068],
      [0.13, 0.094, 0.04, 0.031, 0.082],
      [0.15, 0.044, 0.026, 0.0245, 0.083],
      [0.154, 0.028, 0.023, 0.024, 0.083],
    ],
    foot: { len: 0.062, w: 0.0265, h: 0.022 },
    paint: chuckLeg,
  },
  hind: {
    x: 0.11,
    joints: [1, 2],
    blend: 0.06,
    pts: [
      [-0.26, 0.17, 0.1, 0.05, 0.09],
      [-0.21, 0.1, 0.072, 0.045, 0.112],
      [-0.264, 0.048, 0.036, 0.031, 0.116],
      [-0.266, 0.028, 0.028, 0.028, 0.116],
    ],
    foot: { len: 0.1, w: 0.031, h: 0.024, heel: 0.012 },
    paint: chuckLeg,
  },
  tail: {
    seg: 7,
    blend: 0.04,
    pts: [
      [0, 0.12, -0.38, 0.042, 0.046],
      [0, 0.1, -0.46, 0.04, 0.046],
      [0, 0.082, -0.54, 0.038, 0.044],
      [0, 0.07, -0.6, 0.025, 0.03],
      [0, 0.066, -0.635, 0.003, 0.004],
    ],
    paint: () => fur(rgb(0x3c2f28), { grain: 0.6 }),
  },
  ear: { cup: 0.5, at: [0.066, 0.29, 0.315], h: 0.028, w: 0.024, out: 0.6, back: 0.3, round: 1, outer: rgb(0x6b523d), inner: rgb(0x7d6450) },
  eye: { at: [0.402, 0.236], r: 0.0095, lift: 0.0006 },
};

/* ---------------------------------------------------------------- ermine: a weasel no longer than a hand */

const ermineBrown = rgb(0x7a5136);
const ermineWhite = rgb(0xe9e7e0);
export function ermine(winter: boolean): QuadSpec {
  const top = winter ? ermineWhite : ermineBrown;
  return mustelid({
    tile: 0.12,
    // As thick at the neck as at the hips, back humped, on the shortest of legs.
    st: [
      [-0.5, 0.15, -0.495, 0.108, 0.02],
      [-0.44, 0.19, -0.445, 0.082, 0.041],
      [-0.33, 0.224, -0.335, 0.078, 0.052],
      [-0.19, 0.236, -0.195, 0.086, 0.05],
      [-0.04, 0.22, -0.045, 0.084, 0.047],
      [0.1, 0.196, 0.09, 0.078, 0.047],
      [0.2, 0.196, 0.205, 0.088, 0.045],
      [0.285, 0.215, 0.305, 0.118, 0.042],
      [0.35, 0.236, 0.37, 0.142, 0.042],
      [0.405, 0.243, 0.415, 0.15, 0.047],
      [0.445, 0.226, 0.45, 0.15, 0.04],
      [0.48, 0.196, 0.48, 0.15, 0.024],
      [0.5, 0.179, 0.499, 0.154, 0.013],
      [0.507, 0.17, 0.505, 0.159, 0.006],
    ],
    paint: (p) => {
      if (p.t > 12.2 && p.s < 0.7) return { c: winter ? rgb(0x6b4a44) : INK, gloss: 0.35 };
      // Clean line from the lip to the vent between brown and cream.
      return fur(winter ? mixRgb(ermineWhite, rgb(0xd6d2c4), ramp(0.3, 0, p.s) * 0.4) : mixRgb(rgb(0x84593c), top, p.s), { m: rgb(0xe8dfc6), d: winter ? -0.04 : (p.s - (p.t > 9 ? 0.56 : 0.6)) * 0.12, gloss: -0.7, grain: 0.24 });
    },
    leg: winter ? ermineWhite : rgb(0xcbb898),
    coat: top,
    legTop: winter ? 0.13 : 0.07,
    fore: {
      x: 0.034,
      blend: 0.032,
      pts: [
        [0.185, 0.145, 0.036, 0.019, 0.03],
        [0.165, 0.086, 0.021, 0.0165, 0.038],
        [0.176, 0.038, 0.0135, 0.0135, 0.04],
        [0.178, 0.024, 0.0125, 0.0135, 0.04],
      ],
      foot: { len: 0.046, w: 0.0185, h: 0.016 },
    },
    hind: {
      x: 0.037,
      blend: 0.04,
      pts: [
        [-0.35, 0.16, 0.058, 0.024, 0.033],
        [-0.3, 0.098, 0.035, 0.0215, 0.042],
        [-0.36, 0.041, 0.0165, 0.015, 0.043],
        [-0.358, 0.025, 0.0145, 0.015, 0.043],
      ],
      foot: { len: 0.07, w: 0.021, h: 0.016, heel: 0.008 },
    },
    tail: {
      seg: 7,
      blend: 0.024,
      pts: [
        [0, 0.138, -0.46, 0.022, 0.022],
        [0, 0.132, -0.54, 0.0165, 0.0165],
        [0, 0.122, -0.63, 0.0155, 0.0155],
        [0, 0.114, -0.71, 0.0185, 0.0185],
        [0, 0.11, -0.79, 0.0205, 0.0205],
        [0, 0.108, -0.86, 0.013, 0.013],
        [0, 0.108, -0.9, 0.002, 0.002],
      ],
      // Black tip all year round.
      paint: (p) => fur(top, { m: INK, d: (p.t - 3) * 0.05, grain: 0.4 }),
    },
    ear: { at: [0.033, 0.228, 0.37], cup: 0.5, h: 0.034, w: 0.025, out: 0.65, back: 0.25, round: 1, outer: top, inner: rgb(0xc9b3a0) },
    eye: { at: [0.45, 0.2], r: 0.0082, lift: 0.0005 },
  });
}
