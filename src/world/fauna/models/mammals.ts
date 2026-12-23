import type { Season } from '../../../sim/Types';
import { Loft, MeshKit, mixRgb, ramp, rgb, shade, type Loft as LoftType, type Paint, type PaintFn, type Rgb, type Station, type V3, type Weights } from './MeshKit';
import { buildQuad, EYE, quad, quadAnimator, type QuadSpec } from './quadKit';
import { glance, type AnimalModel, type Animator } from './Rig';

const INK = rgb(0x14110f);
const fur = (c: Rgb, extra: Omit<Paint, 'c'> = {}): Paint => ({ c, grain: 0.42, ...extra });

/* ---------------------------------------------------------------- white-tailed deer */

function deer(winter: boolean): QuadSpec {
  const coat = rgb(winter ? 0x6f6152 : 0x845f43);
  const dark = rgb(winter ? 0x54493e : 0x6d4629);
  const white = rgb(0xd9d3c6);
  const leg: PaintFn = (p) => {
    const hoof = p.y < 0.045;
    const inner = p.t < 3 ? ramp(0.03, 0.06, 0.1 - Math.abs(p.x)) : 0;
    return hoof ? { c: INK, gloss: 0.3 } : fur(mixRgb(mixRgb(coat, dark, 0.15), white, inner * 0.6));
  };
  return {
    ref: 164,
    tile: 0.42,
    chest: 4,
    neck: 7,
    head: 10,
    st: [
      [-0.6, 0.84, -0.6, 0.7, 0.05],
      [-0.52, 0.92, -0.55, 0.57, 0.115],
      [-0.36, 0.965, -0.38, 0.535, 0.145],
      [-0.12, 0.94, -0.15, 0.545, 0.15],
      [0.1, 0.925, 0.08, 0.5, 0.158],
      [0.3, 0.955, 0.27, 0.475, 0.14],
      [0.42, 0.985, 0.47, 0.56, 0.112],
      [0.49, 1.04, 0.585, 0.735, 0.085],
      [0.575, 1.16, 0.675, 0.945, 0.063],
      [0.65, 1.285, 0.735, 1.095, 0.053],
      [0.715, 1.36, 0.785, 1.14, 0.058],
      [0.795, 1.355, 0.84, 1.15, 0.06],
      [0.87, 1.3, 0.89, 1.143, 0.045],
      [0.96, 1.222, 0.955, 1.115, 0.031],
      [1.018, 1.18, 1, 1.108, 0.026],
      [1.035, 1.155, 1.02, 1.12, 0.012],
    ],
    paint: (p) => {
      let c = mixRgb(mixRgb(dark, coat, ramp(0, 0.3, p.s)), white, ramp(0.8, 0.95, p.s) * ramp(6, 5, p.t));
      c = mixRgb(c, white, ramp(0.86, 0.95, p.s) * ramp(8.4, 9.2, p.t));
      // White throat patch, muzzle band and chin; black nose.
      c = mixRgb(c, white, Math.max(ramp(0.7, 0.8, p.s) * ramp(9, 9.6, p.t) * ramp(12.4, 11.8, p.t), ramp(13.1, 13.5, p.t) * ramp(14.2, 13.9, p.t) * 0.7, ramp(12.4, 13, p.t) * ramp(0.66, 0.78, p.s)));
      c = mixRgb(c, white, ramp(0.6, 0.3, p.t) * ramp(0.35, 0.5, p.s));
      return fur(c, { m: INK, d: Math.min((p.t - 14) * 0.05, (0.8 - p.s) * 0.1), gloss: p.t > 14.2 ? 0.45 : 0.05 });
    },
    fore: {
      x: 0.085,
      joints: [2, 4],
      pts: [
        [0.36, 0.76, 0.1, 0.05, 0.08],
        [0.33, 0.62, 0.078, 0.048, 0.092],
        [0.285, 0.51, 0.046, 0.034],
        [0.295, 0.38, 0.032, 0.024],
        [0.303, 0.29, 0.028, 0.024],
        [0.296, 0.18, 0.016, 0.014],
        [0.297, 0.085, 0.02, 0.018],
        [0.32, 0.04, 0.024, 0.022],
        [0.335, 0.0, 0.034, 0.026],
      ],
      paint: leg,
    },
    hind: {
      x: 0.085,
      joints: [2, 4],
      pts: [
        [-0.44, 0.84, 0.13, 0.055, 0.075],
        [-0.4, 0.68, 0.125, 0.055, 0.092],
        [-0.36, 0.55, 0.075, 0.042],
        [-0.47, 0.42, 0.04, 0.026],
        [-0.535, 0.335, 0.034, 0.022],
        [-0.51, 0.2, 0.019, 0.015],
        [-0.495, 0.09, 0.021, 0.018],
        [-0.468, 0.04, 0.025, 0.022],
        [-0.455, 0.0, 0.034, 0.026],
      ],
      paint: leg,
    },
    tail: {
      pts: [
        [0, 0.875, -0.575, 0.02, 0.028],
        [0, 0.82, -0.635, 0.03, 0.05],
        [0, 0.7, -0.665, 0.028, 0.055],
        [0, 0.6, -0.665, 0.006, 0.012],
      ],
      paint: (p) => fur(p.s < 0.42 ? coat : white, { m: white, d: (p.s - 0.36) * 0.1 }),
    },
    ear: { at: [0.045, 1.35, 0.715], h: 0.165, w: 0.045, out: 0.85, back: 0.3, round: 0.2, outer: coat, inner: rgb(0xb9aa98) },
    eye: { at: [0.838, 1.272], r: 0.0145, ring: mixRgb(coat, white, 0.4) },
  };
}

/* ---------------------------------------------------------------- moose */

function moose(antlers: boolean): QuadSpec {
  const coat = rgb(0x3b2c22);
  const black = rgb(0x261d18);
  const pale = rgb(0x7d6f60);
  const leg: PaintFn = (p) => (p.y < 0.07 ? { c: INK, gloss: 0.3 } : fur(mixRgb(coat, pale, ramp(1.05, 0.75, p.y))));
  return {
    ref: 311,
    tile: 0.7,
    chest: 4,
    neck: 7,
    head: 9,
    st: [
      [-1.02, 1.42, -1.02, 1.25, 0.07],
      [-0.93, 1.58, -0.96, 1.03, 0.19],
      [-0.62, 1.69, -0.68, 0.99, 0.255],
      [-0.2, 1.7, -0.25, 0.94, 0.285],
      [0.2, 1.81, 0.15, 0.89, 0.295],
      [0.48, 1.95, 0.45, 0.87, 0.245],
      [0.73, 1.93, 0.78, 1, 0.19],
      [0.93, 1.85, 0.99, 1.24, 0.145],
      [1.12, 1.84, 1.16, 1.4, 0.12],
      [1.3, 1.88, 1.32, 1.47, 0.115],
      [1.46, 1.86, 1.47, 1.46, 0.115],
      [1.65, 1.74, 1.62, 1.4, 0.09],
      [1.85, 1.62, 1.78, 1.32, 0.083],
      [2, 1.52, 1.91, 1.235, 0.092],
      [2.075, 1.41, 2.01, 1.215, 0.078],
      [2.09, 1.33, 2.06, 1.25, 0.035],
    ],
    paint: (p) => {
      let c = mixRgb(rgb(0x4d3a2c), black, ramp(0.25, 0.75, p.s));
      c = mixRgb(c, rgb(0x5c4636), ramp(4, 5, p.t) * ramp(7, 6, p.t) * ramp(0.4, 0.1, p.s) * 0.7);
      c = mixRgb(c, rgb(0x5b4a3c), ramp(11.5, 13.2, p.t) * 0.75);
      return fur(c, { m: INK, d: p.t > 13.4 ? 0.012 - Math.abs(p.s - 0.44) * 0.1 - Math.abs(p.t - 14.1) * 0.02 : -1, grain: 0.55 });
    },
    fore: {
      x: 0.16,
      joints: [2, 4],
      pts: [
        [0.56, 1.42, 0.2, 0.09, 0.15],
        [0.53, 1.18, 0.16, 0.09, 0.18],
        [0.45, 0.95, 0.09, 0.062],
        [0.465, 0.74, 0.062, 0.046],
        [0.48, 0.55, 0.06, 0.05],
        [0.465, 0.34, 0.035, 0.03],
        [0.465, 0.15, 0.042, 0.036],
        [0.5, 0.07, 0.048, 0.042],
        [0.525, 0, 0.07, 0.05],
      ],
      paint: leg,
    },
    hind: {
      x: 0.16,
      joints: [2, 4],
      pts: [
        [-0.72, 1.48, 0.24, 0.1, 0.14],
        [-0.66, 1.22, 0.21, 0.1, 0.17],
        [-0.58, 0.98, 0.12, 0.075],
        [-0.76, 0.78, 0.07, 0.048],
        [-0.875, 0.61, 0.066, 0.045],
        [-0.83, 0.37, 0.04, 0.032],
        [-0.8, 0.16, 0.044, 0.038],
        [-0.76, 0.07, 0.05, 0.043],
        [-0.735, 0, 0.07, 0.05],
      ],
      paint: leg,
    },
    tail: {
      seg: 5,
      pts: [
        [0, 1.47, -1.0, 0.03, 0.04],
        [0, 1.4, -1.05, 0.03, 0.04],
        [0, 1.33, -1.06, 0.02, 0.03],
        [0, 1.28, -1.06, 0.006, 0.01],
      ],
      paint: () => fur(coat),
    },
    ear: { at: [0.085, 1.87, 1.27], h: 0.25, w: 0.065, out: 0.75, back: 0.35, round: 0.2, outer: coat, inner: rgb(0x8a7a68) },
    eye: { at: [1.5, 1.72], r: 0.021 },
    extra: (k, body) => {
      // Dewlap (bell).
      const p = body.at(8.7, Math.PI, 0);
      k.tube(
        [
          [0, p[1] + 0.06, p[2], 0.07, 0.03],
          [0, p[1] - 0.08, p[2] - 0.01, 0.05, 0.026],
          [0, p[1] - 0.24, p[2] - 0.02, 0.028, 0.018],
          [0, p[1] - 0.33, p[2] - 0.025, 0.006, 0.005],
        ],
        ['neck', 'neck', 'neck', 'neck'],
        6,
        1,
        () => fur(black),
      );
      if (!antlers) return;
      const bone = rgb(0x8a7355);
      const tip = rgb(0xb5a383);
      for (const s of [1, -1]) {
        k.tube([[s * 0.06, 1.85, 1.38, 0.035], [s * 0.2, 1.9, 1.37, 0.03], [s * 0.32, 1.95, 1.34, 0.032]], 'head', 5, 1, () => ({ c: bone, grain: 0.3 }));
        // Palmate antler: a cupped blade whose outer edge breaks into tines, with brow tines in front.
        k.sheet(
          3,
          8,
          (u, v) => {
            const tine = u > 0.99 ? (Math.round(v * 8) % 2 ? 0.17 : -0.01) : 0;
            const a = (v - 0.62) * 2.1;
            const r = 0.06 + u * (0.5 + 0.1 * Math.sin(v * Math.PI)) + tine;
            const out = Math.cos(a) * r;
            const fore = -Math.sin(a) * r * 1.05;
            return [s * (0.27 + out * 0.8), 1.93 + out * 0.42 + u * u * 0.12 + Math.abs(fore) * 0.12, 1.34 + fore];
          },
          'head',
          [0, 1, 0],
          (u) => ({ c: mixRgb(bone, tip, u * u), grain: 0.35 }),
          (u) => ({ c: mixRgb(shade(bone, 0.8), tip, u * u), grain: 0.35 }),
        );
      }
    },
  };
}

/* ---------------------------------------------------------------- black bear */

const bearBlack = rgb(0x1c1918);
const bearLeg: PaintFn = () => fur(bearBlack, { gloss: 0.18, grain: 0.6 });
const bear: QuadSpec = {
  ref: 179,
  tile: 0.4,
  chest: 4,
  neck: 6,
  head: 8,
  legSeg: 8,
  st: [
    [-0.72, 0.6, -0.72, 0.46, 0.07],
    [-0.66, 0.75, -0.68, 0.36, 0.19],
    [-0.45, 0.87, -0.48, 0.31, 0.255],
    [-0.15, 0.85, -0.18, 0.3, 0.265],
    [0.15, 0.83, 0.12, 0.31, 0.255],
    [0.36, 0.83, 0.36, 0.35, 0.225],
    [0.52, 0.83, 0.56, 0.43, 0.175],
    [0.64, 0.86, 0.68, 0.53, 0.142],
    [0.74, 0.895, 0.77, 0.59, 0.13],
    [0.84, 0.885, 0.855, 0.605, 0.118],
    [0.915, 0.82, 0.92, 0.615, 0.086],
    [0.99, 0.76, 0.98, 0.628, 0.056],
    [1.055, 0.733, 1.04, 0.638, 0.045],
    [1.075, 0.71, 1.065, 0.655, 0.02],
  ],
  paint: (p) => {
    const muzzle = ramp(10, 10.7, p.t);
    return fur(mixRgb(mixRgb(rgb(0x25201e), bearBlack, p.s), rgb(0x7d5c40), muzzle), { m: INK, d: (p.t - 12.15) * 0.05, gloss: p.t > 12.3 ? 0.5 : 0.2 * (1 - muzzle), grain: 0.6 });
  },
  fore: {
    x: 0.15,
    joints: [2, 3],
    pts: [
      [0.36, 0.68, 0.17, 0.09, 0.14],
      [0.35, 0.52, 0.135, 0.09, 0.16],
      [0.3, 0.38, 0.09, 0.08],
      [0.325, 0.18, 0.068, 0.068],
      [0.34, 0.06, 0.066, 0.07],
    ],
    paw: { r: [0.08, 0.045, 0.115], z: 0.045 },
    paint: bearLeg,
  },
  hind: {
    x: 0.155,
    joints: [2, 3],
    pts: [
      [-0.46, 0.68, 0.2, 0.09, 0.14],
      [-0.42, 0.5, 0.175, 0.1, 0.165],
      [-0.38, 0.34, 0.11, 0.085],
      [-0.47, 0.16, 0.07, 0.066],
      [-0.47, 0.06, 0.066, 0.066],
    ],
    paw: { r: [0.075, 0.045, 0.15], z: 0.07 },
    paint: bearLeg,
  },
  tail: { seg: 5, pts: [[0, 0.62, -0.7, 0.03], [0, 0.58, -0.75, 0.035], [0, 0.53, -0.77, 0.025], [0, 0.5, -0.77, 0.008]], paint: bearLeg },
  ear: { at: [0.085, 0.865, 0.755], h: 0.095, w: 0.05, out: 0.35, back: 0.15, round: 1, outer: bearBlack, inner: rgb(0x2c2421) },
  eye: { at: [0.91, 0.765], r: 0.011 },
  extra: (k) => {
    for (const s of [1, -1]) {
      for (const [z, x] of [[0.49, 0.15], [-0.26, 0.155]] as const) {
        for (let i = 0; i < 4; i++) {
          const cx = s * x + (i - 1.5) * 0.034;
          k.spike([cx, 0.045, z], [cx, 0.014, z + 0.032], 0.007, `${z > 0 ? 'f' : 'h'}${s > 0 ? 'L' : 'R'}3`, { c: rgb(0x2b2622), gloss: 0.3 });
        }
      }
    }
  },
};

/* ---------------------------------------------------------------- red fox */

const foxRed = rgb(0x9a5b34);
const foxBlack = rgb(0x1f1a18);
const foxWhite = rgb(0xdcd6c9);
const foxLeg =
  (from: number): PaintFn =>
  (p) =>
    fur(mixRgb(foxRed, foxBlack, ramp(from, from - 0.07, p.y)));
const fox: QuadSpec = {
  ref: 78.7,
  tile: 0.2,
  chest: 4,
  neck: 6,
  head: 8,
  st: [
    [-0.3, 0.345, -0.3, 0.285, 0.025],
    [-0.265, 0.378, -0.275, 0.228, 0.056],
    [-0.17, 0.39, -0.18, 0.21, 0.068],
    [-0.04, 0.378, -0.05, 0.218, 0.066],
    [0.08, 0.378, 0.07, 0.2, 0.07],
    [0.165, 0.388, 0.18, 0.205, 0.064],
    [0.22, 0.412, 0.255, 0.268, 0.055],
    [0.262, 0.455, 0.3, 0.336, 0.05],
    [0.302, 0.488, 0.335, 0.363, 0.055],
    [0.345, 0.488, 0.36, 0.372, 0.053],
    [0.385, 0.46, 0.39, 0.379, 0.036],
    [0.43, 0.43, 0.43, 0.385, 0.02],
    [0.475, 0.416, 0.47, 0.388, 0.0135],
    [0.487, 0.406, 0.482, 0.392, 0.006],
  ],
  paint: (p) => {
    // Grizzled rump, white throat, cheeks and belly tip.
    const c = mixRgb(foxRed, rgb(0x7f4a2a), ramp(0.3, 0, p.s) * 0.6);
    const throat = Math.min((p.s - (p.t > 9.5 ? 0.62 : 0.72)) * 0.12, (p.t - 5.2) * 0.03);
    const nose = (p.t - 12.3) * 0.02;
    return p.t > 12 ? fur(mixRgb(c, foxWhite, ramp(0.45, 0.6, p.s)), { m: INK, d: nose, gloss: p.t > 12.4 ? 0.5 : 0.05 }) : fur(mixRgb(c, foxWhite, ramp(0.85, 1, p.s) * 0.5), { m: foxWhite, d: throat });
  },
  fore: {
    x: 0.04,
    joints: [2, 4],
    pts: [
      [0.165, 0.31, 0.056, 0.03, 0.04],
      [0.155, 0.25, 0.044, 0.026],
      [0.138, 0.2, 0.026, 0.02],
      [0.148, 0.135, 0.0165, 0.0135],
      [0.152, 0.075, 0.0145, 0.013],
      [0.156, 0.02, 0.014, 0.014],
    ],
    paw: { r: [0.018, 0.014, 0.027], z: 0.01 },
    paint: foxLeg(0.19),
  },
  hind: {
    x: 0.042,
    joints: [2, 3],
    pts: [
      [-0.205, 0.33, 0.066, 0.03, 0.036],
      [-0.185, 0.27, 0.06, 0.03],
      [-0.16, 0.205, 0.036, 0.022],
      [-0.232, 0.115, 0.0165, 0.013],
      [-0.215, 0.05, 0.0135, 0.012],
      [-0.21, 0.018, 0.014, 0.014],
    ],
    paw: { r: [0.017, 0.014, 0.027], z: 0.012 },
    paint: foxLeg(0.13),
  },
  tail: {
    seg: 8,
    pts: [
      [0, 0.325, -0.285, 0.018],
      [0, 0.3, -0.335, 0.035],
      [0, 0.255, -0.4, 0.05],
      [0, 0.205, -0.47, 0.055],
      [0, 0.17, -0.545, 0.05],
      [0, 0.155, -0.61, 0.033],
      [0, 0.15, -0.66, 0.006],
    ],
    paint: (p) => fur(mixRgb(foxRed, foxBlack, ramp(2.4, 4, p.t) * 0.5), { m: foxWhite, d: (p.t - 4.45) * 0.04, grain: 0.6 }),
  },
  ear: { at: [0.034, 0.475, 0.31], h: 0.08, w: 0.039, out: 0.3, back: 0.08, round: 0, outer: foxBlack, inner: rgb(0xb8a894) },
  eye: { at: [0.385, 0.441], r: 0.0068 },
};

/* ---------------------------------------------------------------- bobcat */

const catTan = rgb(0x86704f);
const catGrey = rgb(0x77695a);
const catWhite = rgb(0xd5cbb9);
const catLeg: PaintFn = (p) => fur(mixRgb(catTan, catWhite, ramp(0.25, 0.05, p.y) * 0.3), { spots: 0.5 });
const bobcat: QuadSpec = {
  ref: 88.5,
  tile: 0.27,
  chest: 4,
  neck: 6,
  head: 8,
  st: [
    [-0.37, 0.44, -0.37, 0.36, 0.04],
    [-0.325, 0.49, -0.34, 0.285, 0.076],
    [-0.2, 0.508, -0.22, 0.268, 0.09],
    [-0.03, 0.478, -0.05, 0.262, 0.086],
    [0.12, 0.478, 0.1, 0.248, 0.09],
    [0.22, 0.49, 0.24, 0.26, 0.08],
    [0.29, 0.51, 0.325, 0.335, 0.067],
    [0.335, 0.552, 0.366, 0.39, 0.078],
    [0.382, 0.585, 0.4, 0.398, 0.087],
    [0.43, 0.577, 0.436, 0.42, 0.068],
    [0.47, 0.537, 0.472, 0.428, 0.047],
    [0.502, 0.497, 0.5, 0.437, 0.031],
    [0.515, 0.477, 0.51, 0.45, 0.012],
  ],
  paint: (p) => {
    let c = mixRgb(mixRgb(catGrey, catTan, ramp(0.05, 0.4, p.s)), catWhite, ramp(0.76, 0.92, p.s));
    // White muzzle, dark cheek bars and forehead streaks.
    c = mixRgb(c, catWhite, ramp(9.4, 10.4, p.t) * ramp(0.42, 0.58, p.s));
    const cheek = p.t > 7.6 && p.t < 9.7 ? 0.006 - Math.abs((p.z - 0.41) * 0.7 + (p.y - 0.47) * 0.7) * 0.6 - Math.max(0, p.y - 0.52) * 0.4 : -1;
    const nose = p.t > 11.2 && p.s < 0.5 ? 0.01 : -1;
    const head = ramp(6.8, 7.8, p.t);
    return fur(c, { m: nose > 0 ? rgb(0x6d4238) : rgb(0x2a211c), d: Math.max(cheek, nose), spots: (1 - head) * ramp(0.05, 0.4, p.s) * 0.6, streaks: head * ramp(0.3, 0.1, p.s) * 0.8, grain: 0.5 });
  },
  fore: {
    x: 0.055,
    joints: [2, 4],
    pts: [
      [0.225, 0.4, 0.07, 0.036, 0.052],
      [0.215, 0.32, 0.058, 0.034],
      [0.19, 0.25, 0.038, 0.029],
      [0.2, 0.165, 0.028, 0.0235],
      [0.205, 0.085, 0.024, 0.022],
      [0.208, 0.03, 0.022, 0.022],
    ],
    paw: { r: [0.028, 0.02, 0.038], z: 0.014 },
    paint: catLeg,
  },
  hind: {
    x: 0.058,
    joints: [2, 3],
    pts: [
      [-0.24, 0.43, 0.088, 0.038, 0.048],
      [-0.215, 0.35, 0.082, 0.04, 0.056],
      [-0.18, 0.27, 0.05, 0.032],
      [-0.27, 0.145, 0.025, 0.02],
      [-0.25, 0.07, 0.021, 0.019],
      [-0.245, 0.028, 0.021, 0.021],
    ],
    paw: { r: [0.027, 0.02, 0.04], z: 0.016 },
    paint: catLeg,
  },
  tail: {
    pts: [
      [0, 0.45, -0.355, 0.022],
      [0, 0.42, -0.41, 0.026],
      [0, 0.385, -0.45, 0.025],
      [0, 0.365, -0.485, 0.022],
      [0, 0.36, -0.505, 0.005],
    ],
    paint: (p) => fur(mixRgb(catTan, catWhite, ramp(0.5, 0.75, p.s)), { m: INK, d: Math.min((p.t - 2.6) * 0.04, (0.5 - p.s) * 0.1), bars: 0.4 }),
  },
  ear: { at: [0.05, 0.572, 0.385], h: 0.064, w: 0.036, out: 0.34, back: 0.05, round: 0.3, outer: rgb(0x2a2320), inner: rgb(0xb5a48c) },
  eye: { at: [0.458, 0.518], r: 0.0075, ring: rgb(0xb3a48c) },
  extra: (k) => {
    for (const s of [1, -1]) {
      const e = `ear${s > 0 ? 'L' : 'R'}`;
      k.spike([s * 0.068, 0.63, 0.384], [s * 0.078, 0.662, 0.378], 0.0045, e, { c: INK });
    }
  },
};

/* ---------------------------------------------------------------- weasel family */

const MUSTELID: Station[] = [
  [-0.5, 0.225, -0.49, 0.17, 0.026],
  [-0.41, 0.28, -0.42, 0.135, 0.06],
  [-0.28, 0.32, -0.29, 0.12, 0.08],
  [-0.1, 0.3, -0.1, 0.125, 0.075],
  [0.08, 0.275, 0.08, 0.105, 0.075],
  [0.19, 0.275, 0.2, 0.11, 0.068],
  [0.26, 0.295, 0.285, 0.155, 0.055],
  [0.32, 0.33, 0.345, 0.2, 0.05],
  [0.37, 0.355, 0.385, 0.215, 0.055],
  [0.415, 0.35, 0.425, 0.222, 0.052],
  [0.455, 0.315, 0.46, 0.225, 0.034],
  [0.49, 0.28, 0.49, 0.232, 0.02],
  [0.5, 0.262, 0.5, 0.24, 0.009],
];

interface MustelidOpts {
  st: readonly Station[];
  paint: PaintFn;
  leg: Rgb;
  coat: Rgb;
  legR: number;
  foot: number;
  tail: ReadonlyArray<readonly [number, number, number, number, number?]>;
  tailPaint: PaintFn;
  ear: { h: number; w: number; c: Rgb; inner: Rgb; at: V3 };
  eyeR: number;
  eye?: [number, number];
}

const mustelid = (o: MustelidOpts): QuadSpec => {
  const paint: PaintFn = (p) => fur(mixRgb(o.leg, o.coat, ramp(0.09, 0.2, p.y) * 0.85), { gloss: 0.12 });
  const r = o.legR;
  return {
    ref: 96,
    tile: 0.24,
    chest: 4,
    neck: 6,
    head: 8,
    st: o.st,
    paint: o.paint,
    fore: {
      x: 0.05,
      joints: [1, 2],
      pts: [
        [0.18, 0.2, 0.055 * r, 0.034 * r, 0.045],
        [0.155, 0.125, 0.034 * r, 0.026 * r],
        [0.165, 0.055, 0.021 * r, 0.02 * r],
        [0.17, 0.02, 0.02 * r, 0.021 * r],
      ],
      paw: { r: [0.026 * o.foot, 0.015, 0.038 * o.foot], z: 0.014 },
      paint,
    },
    hind: {
      x: 0.056,
      joints: [1, 2],
      pts: [
        [-0.3, 0.22, 0.075 * r, 0.036 * r, 0.048],
        [-0.265, 0.13, 0.05 * r, 0.032 * r],
        [-0.33, 0.058, 0.023 * r, 0.02 * r],
        [-0.325, 0.02, 0.02 * r, 0.021 * r],
      ],
      paw: { r: [0.026 * o.foot, 0.015, 0.05 * o.foot], z: 0.026 },
      paint,
    },
    tail: { seg: 7, pts: o.tail, paint: o.tailPaint },
    ear: { at: o.ear.at, h: o.ear.h, w: o.ear.w, out: 0.45, back: 0.12, round: 1, outer: o.ear.c, inner: o.ear.inner },
    eye: { at: o.eye ?? [0.444, 0.29], r: o.eyeR },
  };
};

const thick = (st: readonly Station[], k: number, w = k): Station[] =>
  st.map((s) => {
    const cz = (s[0] + s[2]) / 2;
    const cy = (s[1] + s[3]) / 2;
    return [cz + (s[0] - cz) * k, cy + (s[1] - cy) * k, cz + (s[2] - cz) * k, cy + (s[3] - cy) * k, s[4] * w];
  });

const noseDark = (t: number): number => (t - 11.3) * 0.02;

const fisherDark = rgb(0x2f231b);
const fisher = mustelid({
  st: MUSTELID,
  leg: rgb(0x1f1814),
  coat: fisherDark,
  legR: 1.05,
  foot: 1.15,
  paint: (p) => {
    // Grizzled head, nape and shoulders fade to blackish-brown hindquarters.
    const grizzle = ramp(3.6, 6.2, p.t) * ramp(0.75, 0.4, p.s);
    return fur(mixRgb(fisherDark, rgb(0x7d6a54), grizzle * 0.75), { m: INK, d: noseDark(p.t), grain: 0.6, gloss: 0.12, streaks: grizzle * 0.35 });
  },
  tail: [[0, 0.215, -0.38, 0.05], [0, 0.205, -0.52, 0.052], [0, 0.17, -0.63, 0.054], [0, 0.135, -0.75, 0.044], [0, 0.11, -0.88, 0.028], [0, 0.1, -0.98, 0.005]],
  tailPaint: () => fur(rgb(0x231a15), { grain: 0.7 }),
  ear: { h: 0.034, w: 0.027, c: fisherDark, inner: rgb(0x8a7860), at: [0.04, 0.325, 0.37] },
  eyeR: 0.0062,
});

const martenGold = rgb(0x7f5a38);
const marten = mustelid({
  st: thick(MUSTELID, 0.93),
  leg: rgb(0x3a281c),
  coat: rgb(0x6c4b30),
  legR: 1.0,
  foot: 1.2,
  paint: (p) => {
    const face = ramp(7.2, 9, p.t);
    const c = mixRgb(mixRgb(martenGold, rgb(0x5f4129), p.s * 0.6), rgb(0xa58c6c), face * 0.8);
    const bib = Math.min((p.s - 0.68) * 0.12, (p.t - 5) * 0.03, (9.6 - p.t) * 0.03);
    return fur(c, { m: p.t > 11 ? INK : rgb(0xc78a45), d: Math.max(p.t > 11 ? noseDark(p.t) : -1, bib), grain: 0.55 });
  },
  tail: [[0, 0.212, -0.38, 0.044], [0, 0.2, -0.51, 0.048], [0, 0.17, -0.61, 0.052], [0, 0.14, -0.71, 0.046], [0, 0.12, -0.81, 0.03], [0, 0.115, -0.88, 0.005]],
  tailPaint: (p) => fur(mixRgb(martenGold, rgb(0x33241a), ramp(0.5, 3.5, p.t)), { grain: 0.7 }),
  ear: { h: 0.062, w: 0.036, c: rgb(0x5a4230), inner: rgb(0xc4b08e), at: [0.036, 0.322, 0.375] },
  eyeR: 0.0075,
});

const minkBrown = rgb(0x33241b);
const mink = mustelid({
  st: thick(MUSTELID, 0.82),
  leg: rgb(0x2a1d16),
  coat: minkBrown,
  legR: 0.85,
  foot: 0.95,
  paint: (p) => {
    const chin = Math.min((p.s - 0.84) * 0.12, (p.t - 9.1) * 0.03);
    return fur(mixRgb(rgb(0x3e2c21), minkBrown, p.s), { m: p.t > 11 ? INK : rgb(0xd8d2c5), d: Math.max(chin, p.t > 11 ? noseDark(p.t) : -1), gloss: 0.32, grain: 0.45 });
  },
  tail: [[0, 0.21, -0.38, 0.038], [0, 0.19, -0.52, 0.034], [0, 0.16, -0.63, 0.032], [0, 0.135, -0.74, 0.027], [0, 0.12, -0.84, 0.017], [0, 0.115, -0.9, 0.004]],
  tailPaint: () => fur(rgb(0x241813), { gloss: 0.25, grain: 0.5 }),
  ear: { h: 0.022, w: 0.022, c: minkBrown, inner: rgb(0x4a382c), at: [0.036, 0.315, 0.378] },
  eyeR: 0.0062,
  eye: [0.44, 0.29],
});

const otterBrown = rgb(0x44322a);
const otter = mustelid({
  // Heavier body, broad flat head, thick neck.
  st: thick(MUSTELID, 1.02, 1.12).map((s, i) => (i >= 6 ? [s[0], s[1] - 0.012 * Math.min(1, (i - 5) / 3), s[2], s[3] + (i > 9 ? 0.004 : 0), s[4] * (i > 8 ? 1.3 : 1.15)] : s)),
  leg: rgb(0x3b2a22),
  coat: otterBrown,
  legR: 1.05,
  foot: 1.4,
  paint: (p) => {
    const throat = ramp(0.58, 0.74, p.s) * ramp(5.5, 7, p.t);
    return fur(mixRgb(mixRgb(otterBrown, rgb(0x5d4a3b), ramp(0.6, 0.9, p.s)), rgb(0x9b8872), throat), { m: INK, d: (p.t - 11.05) * 0.02, gloss: 0.4, grain: 0.35 });
  },
  // Tail as thick as the hips where it starts, tapering to a point.
  tail: [[0, 0.205, -0.36, 0.07, 0.066], [0, 0.17, -0.54, 0.047, 0.05], [0, 0.125, -0.68, 0.033, 0.038], [0, 0.095, -0.82, 0.022, 0.026], [0, 0.08, -0.94, 0.012, 0.014], [0, 0.075, -1.0, 0.003]],
  tailPaint: () => fur(rgb(0x3e2d25), { gloss: 0.4, grain: 0.35 }),
  ear: { h: 0.02, w: 0.019, c: otterBrown, inner: rgb(0x55443a), at: [0.05, 0.302, 0.372] },
  eyeR: 0.0065,
  eye: [0.45, 0.285],
});

/* ---------------------------------------------------------------- snowshoe hare */

function hare(winter: boolean): QuadSpec {
  const top = winter ? rgb(0xd9d8d3) : rgb(0x74593f);
  const under = winter ? rgb(0xe2e1dc) : rgb(0xcfc7b8);
  const foot = winter ? rgb(0xdddcd6) : rgb(0xa08a70);
  const paint: PaintFn = (p) => fur(mixRgb(mixRgb(top, shade(top, 0.8), ramp(0.3, 0, p.s)), under, ramp(0.7, 0.9, p.s)), { grain: 0.6, streaks: winter ? 0 : ramp(0.5, 0.1, p.s) * 0.25 });
  return {
    ref: 40.2,
    tile: 0.13,
    chest: 4,
    neck: 6,
    head: 7,
    st: [
      [-0.17, 0.1, -0.165, 0.05, 0.03],
      [-0.155, 0.165, -0.15, 0.03, 0.062],
      [-0.1, 0.21, -0.1, 0.025, 0.076],
      [-0.02, 0.21, -0.02, 0.04, 0.07],
      [0.05, 0.19, 0.06, 0.06, 0.057],
      [0.095, 0.192, 0.115, 0.09, 0.044],
      [0.122, 0.218, 0.14, 0.13, 0.036],
      [0.152, 0.236, 0.163, 0.136, 0.037],
      [0.193, 0.222, 0.193, 0.141, 0.032],
      [0.223, 0.188, 0.218, 0.148, 0.021],
      [0.232, 0.172, 0.228, 0.155, 0.009],
    ],
    paint,
    fore: {
      x: 0.028,
      joints: [1, 2],
      pts: [[0.09, 0.12, 0.034, 0.02, 0.03], [0.085, 0.075, 0.021, 0.0155], [0.095, 0.035, 0.0135, 0.012], [0.1, 0.012, 0.012, 0.012]],
      paw: { r: [0.013, 0.01, 0.022], z: 0.01 },
      paint: () => fur(foot, { grain: 0.5 }),
    },
    hind: {
      x: 0.052,
      joints: [1, 2],
      pts: [[-0.085, 0.13, 0.068, 0.03, 0.045], [-0.055, 0.075, 0.056, 0.03], [-0.1, 0.028, 0.02, 0.018], [-0.098, 0.016, 0.014, 0.017]],
      // The namesake snowshoe hind foot.
      paw: { r: [0.021, 0.013, 0.062], z: 0.048 },
      paint: (p) => fur(p.y > 0.05 ? mixRgb(top, under, ramp(0.6, 1, p.s) * 0.2) : foot, { grain: 0.55 }),
      pawPaint: () => fur(foot, { grain: 0.5 }),
    },
    tail: { seg: 6, pts: [[0, 0.085, -0.155, 0.012], [0, 0.092, -0.175, 0.02], [0, 0.1, -0.19, 0.018], [0, 0.105, -0.203, 0.004]], paint: () => fur(rgb(0xd5cfc2), { grain: 0.6 }) },
    ear: { at: [0.017, 0.228, 0.142], h: 0.082, w: 0.0165, out: 0.2, back: 0.42, round: 0.2, outer: top, inner: winter ? rgb(0xcbbfb4) : rgb(0x9c826a), tip: rgb(0x1d1816) },
    eye: { at: [0.187, 0.2], r: 0.0066, ring: winter ? undefined : rgb(0xa08c70) },
  };
}

/* ---------------------------------------------------------------- squirrels */

const RODENT: Station[] = [
  [-0.42, 0.21, -0.41, 0.12, 0.05],
  [-0.36, 0.34, -0.36, 0.06, 0.12],
  [-0.22, 0.44, -0.22, 0.05, 0.155],
  [-0.04, 0.435, -0.05, 0.085, 0.145],
  [0.1, 0.42, 0.11, 0.125, 0.118],
  [0.19, 0.44, 0.22, 0.185, 0.095],
  [0.26, 0.472, 0.285, 0.245, 0.088],
  [0.335, 0.468, 0.345, 0.25, 0.085],
  [0.41, 0.41, 0.405, 0.262, 0.061],
  [0.465, 0.345, 0.455, 0.277, 0.035],
  [0.48, 0.32, 0.475, 0.287, 0.012],
];

const rodentLegs = (c: Rgb, r = 1): Pick<QuadSpec, 'fore' | 'hind'> => {
  const paint: PaintFn = () => fur(c);
  return {
    fore: {
      x: 0.07,
      joints: [1, 2],
      pts: [[0.13, 0.25, 0.06 * r, 0.036 * r, 0.068], [0.1, 0.15, 0.036 * r, 0.028 * r], [0.13, 0.06, 0.02 * r, 0.018 * r], [0.14, 0.025, 0.018 * r, 0.018 * r]],
      paw: { r: [0.024, 0.018, 0.042], z: 0.02 },
      paint,
    },
    hind: {
      x: 0.115,
      joints: [1, 2],
      pts: [[-0.2, 0.25, 0.13 * r, 0.05 * r, 0.1], [-0.13, 0.14, 0.09 * r, 0.046 * r], [-0.24, 0.055, 0.03 * r, 0.024 * r], [-0.235, 0.028, 0.024 * r, 0.022 * r]],
      paw: { r: [0.028, 0.02, 0.085], z: 0.055 },
      paint,
    },
  };
};

const squirrelRed = rgb(0x7f4a2c);
const redSquirrel: QuadSpec = {
  ref: 90,
  tile: 0.24,
  chest: 4,
  neck: 5,
  head: 6,
  st: RODENT,
  paint: (p) => {
    const c = mixRgb(mixRgb(rgb(0x8a4c2a), squirrelRed, ramp(0, 0.3, p.s)), rgb(0x75543a), ramp(0.3, 0.55, p.s) * 0.5);
    // Clean white belly below a blackish side line.
    const line = ramp(0.52, 0.57, p.s) * ramp(4.8, 4, p.t) * ramp(0.8, 1.6, p.t);
    return fur(mixRgb(c, rgb(0x2a201b), line * 0.85), { m: rgb(0xdbd5c9), d: p.t > 9.6 && p.s < 0.6 ? -1 : (p.s - (p.t > 7 ? 0.74 : 0.62)) * 0.2 });
  },
  ...rodentLegs(rgb(0x8a5434)),
  tail: {
    seg: 8,
    pts: [
      [0, 0.17, -0.4, 0.035],
      [0, 0.17, -0.5, 0.06, 0.07],
      [0, 0.26, -0.6, 0.085, 0.1],
      [0, 0.43, -0.63, 0.095, 0.11],
      [0, 0.61, -0.57, 0.09, 0.105],
      [0, 0.73, -0.47, 0.07, 0.08],
      [0, 0.76, -0.38, 0.012],
    ],
    paint: (p) => fur(mixRgb(rgb(0x8f5530), rgb(0x3d281b), ramp(0.6, 0.95, Math.abs(p.s - 0.5) < 0.3 ? 1 : 0) * 0.45), { grain: 0.9 }),
  },
  ear: { at: [0.05, 0.45, 0.29], h: 0.085, w: 0.034, out: 0.25, back: 0.1, round: 0.4, outer: squirrelRed, inner: rgb(0xa98a70) },
  eye: { at: [0.385, 0.375], r: 0.0165, ring: rgb(0xc9bda8) },
};

const chipBrown = rgb(0x86603f);
const chipmunk: QuadSpec = {
  ...redSquirrel,
  st: thick(RODENT, 0.97),
  seg: 18,
  paint: (p) => {
    const rust = rgb(0x91562f);
    let c = mixRgb(mixRgb(chipBrown, rust, ramp(2, 0.9, p.t)), rgb(0xdcd4c4), ramp(0.68, 0.82, p.s));
    // Black-white-black flank stripes, dark spine; pale brow and cheek stripes edged in dark.
    const back = ramp(0.9, 1.5, p.t) * ramp(5.6, 5, p.t);
    const near = (a: number) => Math.abs(p.s - a) < 0.03;
    if (near(0.333)) c = mixRgb(c, rgb(0xd9ceb8), back);
    const stripes = back > 0.3 && (near(0) || near(0.222) || near(0.444)) ? 0.03 : -0.03;
    const face = p.t > 6 && p.t < 9.2;
    if (face && (near(0.333) || near(0.556))) c = rgb(0xd3c5aa);
    return fur(c, { m: rgb(0x241b17), d: face && near(0.444) ? 0.02 : stripes });
  },
  ...rodentLegs(rgb(0x94694a), 0.92),
  tail: {
    seg: 6,
    pts: [[0, 0.17, -0.4, 0.03], [0, 0.2, -0.5, 0.035, 0.045], [0, 0.28, -0.6, 0.04, 0.055], [0, 0.4, -0.68, 0.04, 0.055], [0, 0.54, -0.73, 0.032, 0.045], [0, 0.66, -0.75, 0.006]],
    paint: () => fur(rgb(0x5d4532), { grain: 0.9 }),
  },
  ear: { at: [0.05, 0.445, 0.295], h: 0.07, w: 0.032, out: 0.3, back: 0.12, round: 1, outer: chipBrown, inner: rgb(0xa98a70) },
  eye: { at: [0.385, 0.375], r: 0.0165 },
};

/* ---------------------------------------------------------------- porcupine */

const quillDark = rgb(0x2b2521);
const porcupine: QuadSpec = {
  ref: 78,
  tile: 0.2,
  chest: 4,
  neck: 6,
  head: 7,
  seg: 12,
  legSeg: 6,
  st: [
    [-0.36, 0.2, -0.36, 0.09, 0.05],
    [-0.31, 0.3, -0.31, 0.06, 0.11],
    [-0.19, 0.385, -0.19, 0.055, 0.15],
    [-0.03, 0.4, -0.03, 0.065, 0.155],
    [0.12, 0.365, 0.12, 0.075, 0.135],
    [0.22, 0.31, 0.235, 0.1, 0.1],
    [0.29, 0.275, 0.3, 0.12, 0.076],
    [0.345, 0.255, 0.35, 0.128, 0.064],
    [0.39, 0.22, 0.39, 0.132, 0.045],
    [0.415, 0.185, 0.412, 0.14, 0.022],
  ],
  paint: (p) => fur(mixRgb(quillDark, rgb(0x3d332b), ramp(7, 8.5, p.t)), { grain: 0.7, streaks: -0.1 * ramp(8, 6, p.t) }),
  fore: {
    x: 0.085,
    joints: [1, 2],
    pts: [[0.16, 0.18, 0.055, 0.045, 0.08], [0.15, 0.1, 0.045, 0.036], [0.165, 0.045, 0.032, 0.03], [0.17, 0.02, 0.028, 0.03]],
    paw: { r: [0.032, 0.018, 0.05], z: 0.02 },
    paint: () => fur(rgb(0x231d1a)),
  },
  hind: {
    x: 0.1,
    joints: [1, 2],
    pts: [[-0.2, 0.18, 0.08, 0.05, 0.095], [-0.17, 0.1, 0.06, 0.042], [-0.205, 0.045, 0.036, 0.032], [-0.2, 0.02, 0.03, 0.032]],
    paw: { r: [0.034, 0.02, 0.065], z: 0.03 },
    paint: () => fur(rgb(0x231d1a)),
  },
  tail: { seg: 7, pts: [[0, 0.15, -0.34, 0.05, 0.065], [0, 0.11, -0.43, 0.045, 0.062], [0, 0.075, -0.52, 0.036, 0.05], [0, 0.055, -0.6, 0.012, 0.018]], paint: () => fur(quillDark, { grain: 0.8 }) },
  ear: { at: [0.055, 0.225, 0.325], h: 0.025, w: 0.02, out: 0.6, back: 0.2, round: 1, outer: quillDark, inner: quillDark },
  eye: { at: [0.385, 0.187], r: 0.0075 },
  extra: (k, body) => {
    // Long guard hairs and pale-tipped quills, swept back from the crown to the rump.
    const pale = rgb(0xb3a78c);
    let n = 0;
    const quills = (loft: LoftType, t0: number, t1: number, rows: number, bone: (t: number) => string, len: number) => {
      for (let i = 0; i < rows; i++) {
        const t = t0 + ((t1 - t0) * i) / (rows - 1);
        const across = 9 + (i % 2);
        for (let j = 0; j < across; j++) {
          n++;
          const jitter = Math.sin(n * 12.9) * 0.5;
          const a = ((j + 0.5 + jitter * 0.6) / across - 0.5) * 2 * Math.PI * 0.62;
          const p = loft.at(t + jitter * 0.15, a, -0.01);
          const o = loft.at(t + jitter * 0.15, a, 1);
          const d: V3 = [o[0] - p[0], o[1] - p[1], o[2] - p[2]];
          const l = len * (0.75 + 0.5 * Math.abs(Math.sin(n * 7.7)));
          const q: V3 = [p[0] + d[0] * l * 0.5, p[1] + d[1] * l * 0.55, p[2] + d[2] * l * 0.4 - l * 0.85];
          k.spike(p, q, 0.0085, bone(t), { c: quillDark }, 0, { c: n % 3 ? pale : quillDark });
        }
      }
    };
    quills(body, 0.6, 6.6, 12, (t) => (t < 3.5 ? 'hips' : t < 5.5 ? 'chest' : 'neck'), 0.1);
  },
};

/* ---------------------------------------------------------------- beaver */

const beaverBrown = rgb(0x4f3524);
const beaver: QuadSpec = {
  ref: 84,
  tile: 0.2,
  chest: 4,
  neck: 5,
  head: 6,
  legSeg: 6,
  st: [
    [-0.4, 0.17, -0.4, 0.06, 0.07],
    [-0.35, 0.27, -0.35, 0.035, 0.13],
    [-0.21, 0.345, -0.21, 0.03, 0.165],
    [-0.03, 0.335, -0.03, 0.035, 0.155],
    [0.12, 0.29, 0.12, 0.05, 0.125],
    [0.22, 0.27, 0.225, 0.075, 0.1],
    [0.29, 0.275, 0.295, 0.095, 0.088],
    [0.355, 0.265, 0.355, 0.1, 0.078],
    [0.41, 0.235, 0.41, 0.108, 0.058],
    [0.445, 0.205, 0.44, 0.115, 0.038],
    [0.455, 0.185, 0.45, 0.13, 0.016],
  ],
  paint: (p) => fur(mixRgb(mixRgb(rgb(0x5d3f2a), beaverBrown, ramp(0, 0.4, p.s)), rgb(0x67503c), ramp(0.7, 1, p.s) * 0.7), { m: INK, d: p.t > 9 ? (0.36 - p.s) * 0.08 : -1, grain: 0.5, gloss: 0.18 }),
  fore: {
    x: 0.07,
    joints: [1, 2],
    pts: [[0.15, 0.15, 0.05, 0.036, 0.068], [0.14, 0.085, 0.034, 0.028], [0.155, 0.035, 0.022, 0.022], [0.16, 0.018, 0.02, 0.022]],
    paw: { r: [0.024, 0.014, 0.036], z: 0.014 },
    paint: () => fur(rgb(0x3a281d)),
  },
  hind: {
    x: 0.11,
    joints: [1, 2],
    pts: [[-0.21, 0.17, 0.095, 0.045, 0.1], [-0.16, 0.1, 0.07, 0.042], [-0.23, 0.04, 0.032, 0.03], [-0.225, 0.02, 0.026, 0.03]],
    // Webbed hind foot.
    paw: { r: [0.045, 0.013, 0.085], z: 0.05 },
    paint: () => fur(rgb(0x35251c)),
  },
  tail: {
    seg: 8,
    pts: [
      [0, 0.105, -0.37, 0.045, 0.06],
      [0, 0.075, -0.45, 0.022, 0.05],
      [0, 0.05, -0.54, 0.013, 0.08],
      [0, 0.04, -0.63, 0.011, 0.088],
      [0, 0.035, -0.71, 0.009, 0.075],
      [0, 0.032, -0.77, 0.005, 0.03],
    ],
    // Broad scaly paddle.
    paint: (p) => (p.t < 0.8 ? fur(beaverBrown) : { c: rgb(0x2c2623), bars: 0.3, spots: 0.5, gloss: 0.3 }),
  },
  ear: { at: [0.062, 0.245, 0.305], h: 0.026, w: 0.02, out: 0.5, back: 0.2, round: 1, outer: rgb(0x33231a), inner: rgb(0x33231a) },
  eye: { at: [0.395, 0.2], r: 0.0075 },
  extra: (k) => {
    for (const s of [0.5, -0.5]) k.spike([s * 0.012, 0.135, 0.437], [s * 0.012, 0.108, 0.447], 0.006, 'head', { c: rgb(0xb3682a), gloss: 0.4 }, 0.0045);
  },
};

/* ---------------------------------------------------------------- little brown bat (unit = head and body) */

function buildBat(lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.5);
  const coat = rgb(0x5a3f2b);
  const skin = rgb(0x2a211e);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, 0.2, 0);
  k.bone('head', 'body', 0, 0.24, 0.27);
  for (const [n, s] of [['L', 1], ['R', -1]] as const) {
    k.bone(`w${n}1`, 'body', s * 0.12, 0.25, 0.12);
    k.bone(`w${n}2`, `w${n}1`, s * 0.52, 0.25, 0.12);
    k.bone(`fold${n}`, 'body', s * 0.1, 0.2, 0.05);
  }
  const st: Station[] = [
    [-0.42, 0.24, -0.42, 0.15, 0.05],
    [-0.3, 0.31, -0.3, 0.1, 0.115],
    [-0.1, 0.34, -0.1, 0.06, 0.15],
    [0.1, 0.34, 0.1, 0.07, 0.15],
    [0.22, 0.33, 0.24, 0.12, 0.115],
    [0.3, 0.35, 0.32, 0.15, 0.1],
    [0.4, 0.33, 0.4, 0.16, 0.088],
    [0.48, 0.27, 0.47, 0.17, 0.052],
    [0.51, 0.235, 0.5, 0.185, 0.02],
  ];
  const body = k.loft(new Loft(st, st.map((_, i) => (i < 4 ? 'body' : 'head'))), 10, 1, (p) => fur(mixRgb(coat, rgb(0x8a6f54), ramp(0.55, 0.8, p.s)), { m: skin, d: (p.t - 7) * 0.05, grain: 0.7, gloss: 0.12 }));
  for (const s of [1, -1]) {
    const n = s > 0 ? 'L' : 'R';
    const finger = [0, 0.3, 0.52, 0.72, 0.88, 1];
    // Membrane from the ankle to the long finger tips, scalloped between the finger bones.
    k.sheet(
      8,
      3,
      (u, v) => {
        const x = 0.1 + u * 1.3;
        const lead = 0.18 + 0.2 * Math.sin(Math.min(1, u * 2.4) * Math.PI * 0.5) - 0.42 * u ** 2.4;
        const near = Math.min(...finger.map((q) => Math.abs(q - u)));
        const trail = -0.34 + 0.05 * u + 0.22 * u ** 3 + near * 0.7;
        return [s * x, 0.25 + 0.03 * Math.sin(v * Math.PI), lead + (trail - lead) * v];
      },
      (u): Weights => {
        const t = ramp(0.22, 0.42, u);
        return [[`w${n}1`, 1 - t], [`w${n}2`, t]];
      },
      [0, 1, 0],
      (u, v) => ({ c: mixRgb(skin, rgb(0x3b2f2a), v), m: rgb(0x4d3c33), d: v < 0.1 ? 0.03 : -0.03, streaks: 0.15 + u * 0.1, gloss: 0.12 }),
      undefined,
      (u, v) => [v * 0.8, u * 2],
    );
    k.tube([[s * 0.11, 0.27, 0.14, 0.035], [s * 0.175, 0.2, -0.05, 0.05, 0.03], [s * 0.15, 0.16, -0.3, 0.03, 0.02], [s * 0.1, 0.16, -0.42, 0.008]], `fold${n}`, 5, 1, () => ({ c: skin, gloss: 0.15 }));
    k.sheet(2, 2, (u, v) => [s * (0.055 + 0.03 * u + (v - 0.5) * 0.085 * Math.sqrt(1 - (u * 0.9) ** 2)), 0.32 + 0.12 * u, 0.36 - Math.sin(v * Math.PI) * 0.02], 'head', [0, 0, 1], () => ({ c: skin }));
    const e = body.find(0.45, 0.255, 5);
    k.patch(body, e.t, s * e.a, 0.014, EYE, { n: 6, dome: 0.4 });
  }
  return k.build();
}

const batMotion: Animator = (r, s) => {
  const { w, time, seed } = s;
  const fly = ramp(0.1, 0.6, w.fly);
  const f = time * 11 * Math.PI * 2 + seed * 11;
  r.move('root', 0, Math.sin(f) * -0.05 * fly, 0);
  // Roosting bats cling head-down against bark in front of them.
  r.rot('body', (1 - fly) * 1.45, glance(time, seed, 1.1) * 0.15 * fly);
  r.rot('head', (1 - fly) * -0.5, glance(time, seed, 2.3) * 0.5 * (1 - fly));
  for (const [n, side] of [['L', 1], ['R', -1]] as const) {
    r.scale(`w${n}1`, fly);
    r.scale(`fold${n}`, 1 - fly);
    r.rot(`w${n}1`, Math.cos(f) * 0.25, 0, side * (Math.sin(f) * 0.8 + 0.12));
    r.rot(`w${n}2`, 0, side * -0.15, side * (Math.sin(f - 1) * 0.6));
  }
};

const seasonal = (specs: Record<string, QuadSpec>, variant: (s: Season) => string, motion: Parameters<typeof quadAnimator>[1], stride: number): AnimalModel => {
  const base = Object.values(specs)[0];
  return { build: (cm, v) => buildQuad(specs[v] ?? base, cm), animate: quadAnimator(base, motion), stride: (stride * base.ref) / 100, variant };
};

export const MAMMALS: Record<string, AnimalModel> = {
  white_tailed_deer: seasonal({ summer: deer(false), winter: deer(true) }, (s) => (s === 'winter' || s === 'autumn' ? 'winter' : 'summer'), { headFollow: -0.32, swing: 0.36, tailUp: 2.1, alertNeck: 0.12, arch: 0.2 }, 0.75),
  moose: seasonal({ antlered: moose(true), bare: moose(false) }, (s) => (s === 'winter' || s === 'spring' ? 'bare' : 'antlered'), { headFollow: -0.1, forageY: 0.75, swing: 0.32, draft: 1.15, tailUp: 0.2, alertNeck: 0.15, arch: 0.12 }, 0.7),
  black_bear: quad(bear, { headFollow: -0.35, swing: 0.36, draft: 0.5, arch: 0.25, stands: false, tailSway: 0.04 }, 0.6),
  red_fox: quad(fox, { headFollow: -0.35, swing: 0.4, draft: 0.26, tailUp: 0.35, arch: 0.22 }, 0.62),
  bobcat: quad(bobcat, { headFollow: -0.4, swing: 0.36, draft: 0.33, tailUp: 0.3, arch: 0.28 }, 0.6),
  fisher: quad(fisher, { headFollow: -0.4, swing: 0.5, draft: 0.17, bounds: true, tailUp: 0.2, arch: 0.4 }, 0.6),
  american_marten: quad(marten, { headFollow: -0.4, swing: 0.5, draft: 0.17, bounds: true, tailUp: 0.2, arch: 0.4 }, 0.65),
  american_mink: quad(mink, { headFollow: -0.4, swing: 0.5, draft: 0.2, bounds: true, tailUp: 0.15, arch: 0.42 }, 0.6),
  river_otter: quad(otter, { headFollow: -0.4, swing: 0.45, draft: 0.22, bounds: true, tailUp: 0.1, arch: 0.36 }, 0.5),
  snowshoe_hare: seasonal({ summer: hare(false), winter: hare(true) }, (s) => (s === 'winter' ? 'winter' : 'summer'), { headFollow: -0.5, forageY: 0.03, swing: 0.55, bounds: true, arch: 0.35, tailUp: 0.2 }, 1.1),
  red_squirrel: quad(redSquirrel, { sitsUp: true, swing: 0.6, bounds: true, arch: 0.35, tailUp: -0.4, tailSway: 0.06 }, 0.8),
  eastern_chipmunk: quad(chipmunk, { sitsUp: true, swing: 0.6, bounds: true, arch: 0.3, tailUp: -0.25, tailSway: 0.06 }, 0.8),
  porcupine: quad(porcupine, { headFollow: -0.5, forageY: 0.05, swing: 0.32, arch: 0.05, draft: 0.2, tailSway: 0.18 }, 0.35),
  american_beaver: quad(beaver, { headFollow: -0.5, forageY: 0.05, swing: 0.35, arch: 0.05, draft: 0.185, tailSway: 0.03 }, 0.35),
  little_brown_bat: { build: (cm) => buildBat(cm), animate: batMotion, stride: 1 },
};
