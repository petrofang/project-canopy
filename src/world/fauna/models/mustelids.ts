import { mixRgb, ramp, rgb, type PaintFn, type Rgb } from './MeshKit';
import { fur, type LegSpec, type QuadSpec } from './quadKit';

const INK = rgb(0x1b1613);

/** Everything a weasel can vary in: each species has its own outline, limbs, tail and coat. */
interface Build extends Pick<QuadSpec, 'st' | 'paint' | 'mounds' | 'tail' | 'ear' | 'eye' | 'tile'> {
  fore: Omit<LegSpec, 'paint' | 'joints'>;
  hind: Omit<LegSpec, 'paint' | 'joints'>;
  leg: Rgb;
  coat: Rgb;
  /** Height by which the leg takes on the coat colour. */
  legTop: number;
}

export const mustelid = (b: Build): QuadSpec => {
  const paint: PaintFn = (p) => fur(mixRgb(b.leg, b.coat, ramp(b.legTop * 0.3, b.legTop * 0.9, p.y)));
  return {
    ref: 100,
    tile: b.tile,
    chest: 4,
    neck: 7,
    head: 9,
    seg: 14,
    legSeg: 7,
    rings: [1, 2, 2, 2, 2, 2, 2, 1, 1, 2, 2, 1, 1],
    st: b.st,
    paint: b.paint,
    mounds: b.mounds,
    fore: { ...b.fore, joints: [1, 2], paint },
    hind: { ...b.hind, joints: [1, 2], paint },
    tail: b.tail,
    ear: b.ear,
    eye: b.eye,
  };
};

const nose = (t: number, from: number): number => (t - from) * 0.02;

/* River otter: a swimmer. Neck as thick as the skull, broad flat head, low belly, tail like a second spine. */
const otterTop = rgb(0x64503f);
const otterPale = rgb(0xbba892);
export const otter = mustelid({
  tile: 0.13,
  st: [
    [-0.55, 0.16, -0.53, 0.085, 0.045],
    [-0.47, 0.222, -0.475, 0.062, 0.077],
    [-0.35, 0.275, -0.36, 0.05, 0.098],
    [-0.2, 0.29, -0.21, 0.05, 0.1],
    [-0.05, 0.27, -0.055, 0.05, 0.096],
    [0.09, 0.245, 0.085, 0.05, 0.092],
    [0.2, 0.236, 0.205, 0.062, 0.085],
    [0.285, 0.245, 0.31, 0.092, 0.075],
    [0.35, 0.256, 0.375, 0.12, 0.071],
    [0.405, 0.256, 0.42, 0.133, 0.075],
    [0.45, 0.238, 0.457, 0.133, 0.069],
    [0.487, 0.208, 0.488, 0.133, 0.053],
    [0.512, 0.184, 0.51, 0.138, 0.04],
    [0.525, 0.168, 0.522, 0.148, 0.019],
  ],
  paint: (p) => {
    const throat = ramp(0.52, 0.68, p.s) * ramp(5.6, 7.6, p.t);
    const cheek = ramp(9.6, 11, p.t) * ramp(0.38, 0.55, p.s);
    const c = mixRgb(mixRgb(otterTop, rgb(0x7d6552), ramp(0.6, 0.9, p.s)), otterPale, Math.max(throat, cheek) * 0.9);
    // Broad bare nose pad.
    return fur(c, { m: INK, d: Math.min(nose(p.t, 12.1), (0.56 - p.s) * 0.06), gloss: -0.75, grain: 0.22 });
  },
  mounds: [{ c: [0.034, 0.157, 0.492], r: [0.022, 0.018, 0.024], k: 0.014 }],
  leg: rgb(0x59443a),
  coat: rgb(0x6e5645),
  legTop: 0.12,
  fore: {
    x: 0.065,
    blend: 0.05,
    pts: [
      [0.19, 0.165, 0.055, 0.03, 0.05],
      [0.165, 0.095, 0.036, 0.027, 0.07],
      [0.18, 0.045, 0.025, 0.025, 0.075],
      [0.183, 0.028, 0.022, 0.024, 0.075],
    ],
    foot: { len: 0.07, w: 0.04, h: 0.022 },
  },
  hind: {
    x: 0.07,
    blend: 0.06,
    pts: [
      [-0.36, 0.175, 0.09, 0.038, 0.055],
      [-0.31, 0.105, 0.056, 0.036, 0.076],
      [-0.37, 0.05, 0.029, 0.027, 0.08],
      [-0.37, 0.03, 0.025, 0.026, 0.08],
    ],
    foot: { len: 0.105, w: 0.05, h: 0.022, heel: 0.012 },
  },
  tail: {
    seg: 9,
    blend: 0.05,
    pts: [
      [0, 0.155, -0.46, 0.07, 0.07],
      [0, 0.128, -0.57, 0.055, 0.06],
      [0, 0.1, -0.69, 0.042, 0.047],
      [0, 0.075, -0.81, 0.031, 0.035],
      [0, 0.056, -0.93, 0.02, 0.023],
      [0, 0.046, -1.04, 0.01, 0.011],
      [0, 0.044, -1.09, 0.002, 0.002],
    ],
    paint: () => fur(rgb(0x634b3c), { gloss: -0.75, grain: 0.22 }),
  },
  ear: { at: [0.054, 0.229, 0.376], cup: 0.5, h: 0.023, w: 0.021, out: 0.8, back: 0.5, round: 1, outer: otterTop, inner: rgb(0x55433a) },
  eye: { at: [0.468, 0.2], r: 0.0068, lift: 0.001 },
});

/* American mink: small, slim and short-legged, sleek dark brown with a white chin. */
const minkBrown = rgb(0x4b372c);
export const mink = mustelid({
  tile: 0.13,
  st: [
    [-0.51, 0.175, -0.5, 0.125, 0.026],
    [-0.44, 0.222, -0.445, 0.098, 0.05],
    [-0.33, 0.262, -0.34, 0.088, 0.063],
    [-0.19, 0.272, -0.195, 0.095, 0.061],
    [-0.04, 0.248, -0.045, 0.09, 0.057],
    [0.1, 0.216, 0.09, 0.08, 0.056],
    [0.2, 0.208, 0.205, 0.083, 0.052],
    [0.285, 0.218, 0.305, 0.105, 0.047],
    [0.35, 0.235, 0.37, 0.13, 0.044],
    [0.405, 0.24, 0.415, 0.139, 0.046],
    [0.445, 0.22, 0.45, 0.14, 0.037],
    [0.48, 0.19, 0.48, 0.142, 0.023],
    [0.5, 0.172, 0.499, 0.147, 0.013],
    [0.507, 0.163, 0.505, 0.152, 0.006],
  ],
  paint: (p) => {
    const chin = Math.min((p.s - 0.77) * 0.12, (p.t - 9.6) * 0.03, (12.3 - p.t) * 0.03);
    const c = mixRgb(rgb(0x58412f), minkBrown, p.s);
    return p.t > 12.1 && p.s < 0.7 ? { c: INK, gloss: 0.35 } : fur(c, { m: rgb(0xe2ddd1), d: chin, gloss: -0.8, grain: 0.24 });
  },
  leg: rgb(0x3f2f27),
  coat: minkBrown,
  legTop: 0.13,
  fore: {
    x: 0.038,
    blend: 0.035,
    pts: [
      [0.185, 0.155, 0.042, 0.022, 0.034],
      [0.165, 0.092, 0.025, 0.019, 0.042],
      [0.176, 0.042, 0.0155, 0.0155, 0.044],
      [0.178, 0.026, 0.0145, 0.0155, 0.044],
    ],
    foot: { len: 0.05, w: 0.021, h: 0.018 },
  },
  hind: {
    x: 0.042,
    blend: 0.045,
    pts: [
      [-0.35, 0.18, 0.068, 0.028, 0.038],
      [-0.3, 0.108, 0.041, 0.025, 0.047],
      [-0.36, 0.045, 0.0185, 0.017, 0.048],
      [-0.358, 0.027, 0.0165, 0.017, 0.048],
    ],
    foot: { len: 0.074, w: 0.024, h: 0.018, heel: 0.008 },
  },
  tail: {
    seg: 8,
    blend: 0.03,
    pts: [
      [0, 0.16, -0.46, 0.034, 0.034],
      [0, 0.148, -0.55, 0.032, 0.033],
      [0, 0.125, -0.67, 0.034, 0.036],
      [0, 0.105, -0.79, 0.031, 0.033],
      [0, 0.095, -0.9, 0.021, 0.022],
      [0, 0.092, -0.985, 0.003, 0.003],
    ],
    paint: (p) => fur(mixRgb(minkBrown, rgb(0x352825), ramp(1, 4.5, p.t)), { grain: 0.4 }),
  },
  ear: { at: [0.032, 0.223, 0.372], cup: 0.5, h: 0.028, w: 0.023, out: 0.6, back: 0.3, round: 1, outer: minkBrown, inner: rgb(0x6f5747) },
  eye: { at: [0.45, 0.193], r: 0.0063, lift: 0.0005 },
});

/* Fisher: a long, heavy marten. Wedge face, low round ears, grizzled mantle, near-black legs and a thick tail. */
const fisherDark = rgb(0x4d3b30);
export const fisher = mustelid({
  tile: 0.15,
  st: [
    [-0.52, 0.27, -0.505, 0.2, 0.034],
    [-0.445, 0.335, -0.45, 0.15, 0.068],
    [-0.325, 0.382, -0.335, 0.135, 0.088],
    [-0.17, 0.385, -0.175, 0.142, 0.086],
    [-0.01, 0.35, -0.015, 0.136, 0.081],
    [0.12, 0.316, 0.11, 0.128, 0.08],
    [0.215, 0.314, 0.225, 0.14, 0.073],
    [0.29, 0.334, 0.32, 0.178, 0.062],
    [0.35, 0.357, 0.375, 0.207, 0.057],
    [0.405, 0.362, 0.415, 0.216, 0.058],
    [0.445, 0.336, 0.45, 0.217, 0.045],
    [0.482, 0.293, 0.482, 0.22, 0.027],
    [0.507, 0.268, 0.505, 0.227, 0.017],
    [0.516, 0.255, 0.513, 0.236, 0.008],
  ],
  paint: (p) => {
    const mantle = ramp(3.8, 6.8, p.t) * ramp(0.72, 0.42, p.s);
    const face = ramp(10, 11.6, p.t);
    const c = mixRgb(mixRgb(rgb(0x5a4537), fisherDark, ramp(0.2, 0.7, p.s)), rgb(0xa08b70), mantle * 0.72 * (1 - face * 0.6));
    return p.t > 12.1 ? { c: INK, gloss: 0.35 } : fur(c, { grain: 0.3 + mantle * 0.18, streaks: mantle * -0.18 });
  },
  leg: rgb(0x362a24),
  coat: fisherDark,
  legTop: 0.2,
  fore: {
    x: 0.052,
    blend: 0.05,
    pts: [
      [0.2, 0.235, 0.064, 0.03, 0.045],
      [0.178, 0.14, 0.038, 0.027, 0.056],
      [0.19, 0.06, 0.0235, 0.0225, 0.057],
      [0.193, 0.032, 0.021, 0.022, 0.057],
    ],
    foot: { len: 0.068, w: 0.031, h: 0.024 },
  },
  hind: {
    x: 0.056,
    blend: 0.06,
    pts: [
      [-0.355, 0.26, 0.098, 0.038, 0.046],
      [-0.3, 0.16, 0.06, 0.034, 0.06],
      [-0.375, 0.068, 0.027, 0.0235, 0.061],
      [-0.372, 0.034, 0.023, 0.0235, 0.061],
    ],
    foot: { len: 0.1, w: 0.034, h: 0.024, heel: 0.01 },
  },
  tail: {
    seg: 9,
    blend: 0.04,
    pts: [
      [0, 0.24, -0.46, 0.05, 0.05],
      [0, 0.222, -0.56, 0.056, 0.058],
      [0, 0.185, -0.68, 0.062, 0.065],
      [0, 0.148, -0.81, 0.055, 0.058],
      [0, 0.12, -0.94, 0.038, 0.04],
      [0, 0.108, -1.05, 0.018, 0.018],
      [0, 0.105, -1.11, 0.002, 0.002],
    ],
    paint: (p) => fur(mixRgb(fisherDark, rgb(0x33282a), ramp(0.5, 3, p.t)), { grain: 0.45 }),
  },
  ear: { at: [0.04, 0.335, 0.374], cup: 0.55, h: 0.044, w: 0.039, out: 0.75, back: 0.25, round: 1, outer: rgb(0x453429), inner: rgb(0x9a8468) },
  eye: { at: [0.452, 0.29], r: 0.0066, lift: 0.0005 },
});

/* American marten: fine-boned and leggy, fox-like face, big upright ears, apricot bib, bushy tail. */
const martenGold = rgb(0x96704c);
export const marten = mustelid({
  tile: 0.14,
  st: [
    [-0.49, 0.285, -0.48, 0.225, 0.028],
    [-0.425, 0.337, -0.43, 0.18, 0.056],
    [-0.31, 0.375, -0.32, 0.165, 0.07],
    [-0.165, 0.377, -0.17, 0.172, 0.066],
    [-0.01, 0.348, -0.015, 0.167, 0.062],
    [0.11, 0.323, 0.1, 0.16, 0.061],
    [0.195, 0.333, 0.212, 0.18, 0.055],
    [0.258, 0.365, 0.292, 0.226, 0.048],
    [0.315, 0.398, 0.345, 0.257, 0.046],
    [0.37, 0.405, 0.382, 0.268, 0.049],
    [0.41, 0.375, 0.416, 0.269, 0.036],
    [0.455, 0.328, 0.455, 0.272, 0.02],
    [0.492, 0.303, 0.49, 0.277, 0.012],
    [0.501, 0.295, 0.498, 0.283, 0.006],
  ],
  paint: (p) => {
    const face = ramp(7.4, 9, p.t);
    let c = mixRgb(mixRgb(martenGold, rgb(0x7b5a3e), ramp(0.2, 0.9, p.s) * 0.7), rgb(0xb7a184), face * 0.85);
    c = mixRgb(c, rgb(0x6b5340), ramp(9.6, 10.6, p.t) * ramp(12.4, 11.4, p.t) * ramp(0.4, 0.2, p.s) * 0.6);
    const bib = Math.min((p.s - 0.62) * 0.12, (p.t - 5.1) * 0.03, (9.3 - p.t) * 0.03);
    return p.t > 12.2 ? { c: INK, gloss: 0.35 } : fur(c, { m: rgb(0xd69a50), d: bib, grain: 0.32 });
  },
  leg: rgb(0x4a372b),
  coat: martenGold,
  legTop: 0.19,
  fore: {
    x: 0.04,
    blend: 0.055,
    pts: [
      [0.19, 0.255, 0.058, 0.026, 0.032],
      [0.172, 0.165, 0.036, 0.022, 0.042],
      [0.181, 0.062, 0.017, 0.0165, 0.044],
      [0.184, 0.032, 0.0165, 0.0175, 0.044],
    ],
    foot: { len: 0.062, w: 0.027, h: 0.024 },
  },
  hind: {
    x: 0.043,
    blend: 0.05,
    pts: [
      [-0.335, 0.27, 0.08, 0.029, 0.036],
      [-0.285, 0.175, 0.046, 0.025, 0.047],
      [-0.362, 0.076, 0.0195, 0.0175, 0.048],
      [-0.358, 0.035, 0.0175, 0.0185, 0.048],
    ],
    foot: { len: 0.09, w: 0.029, h: 0.024, heel: 0.008 },
  },
  tail: {
    seg: 9,
    blend: 0.03,
    pts: [
      [0, 0.262, -0.44, 0.036, 0.036],
      [0, 0.25, -0.52, 0.046, 0.048],
      [0, 0.222, -0.62, 0.06, 0.064],
      [0, 0.192, -0.73, 0.063, 0.068],
      [0, 0.172, -0.84, 0.05, 0.054],
      [0, 0.165, -0.93, 0.026, 0.027],
      [0, 0.165, -0.985, 0.002, 0.002],
    ],
    paint: (p) => fur(mixRgb(rgb(0x856244), rgb(0x47352b), ramp(1, 4.6, p.t)), { grain: 0.48 }),
  },
  ear: { at: [0.031, 0.38, 0.349], cup: 0.6, h: 0.08, w: 0.043, out: 0.42, back: 0.12, turn: 0.45, round: 1, outer: rgb(0x6d5340), inner: rgb(0xd9c8a8) },
  eye: { at: [0.424, 0.33], r: 0.0076, lift: 0.0006 },
});
