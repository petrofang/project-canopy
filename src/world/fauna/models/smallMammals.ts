import { mixRgb, ramp, rgb, shade, type Loft, type MeshKit, type Paint, type PaintFn, type Rgb, type Station, type V3 } from './MeshKit';
import { fur, type QuadSpec } from './quadKit';

const INK = rgb(0x1b1613);

/* ---------------------------------------------------------------- snowshoe hare */

export function hare(winter: boolean): QuadSpec {
  const top = winter ? rgb(0xdcdbd6) : rgb(0x8d7356);
  const back = winter ? rgb(0xd2d0ca) : rgb(0x745d45);
  const under = winter ? rgb(0xe4e3de) : rgb(0xd6cfc1);
  const foot = winter ? rgb(0xe0dfda) : rgb(0xb09b80);
  return {
    ref: 41.5,
    tile: 0.075,
    chest: 4,
    neck: 6,
    head: 7,
    seg: 14,
    legSeg: 7,
    rings: [1, 2, 2, 2, 2, 2, 1, 2, 2, 1, 1],
    // Sitting: high rounded rump, shoulders low, head up.
    st: [
      [-0.178, 0.098, -0.17, 0.048, 0.03],
      [-0.166, 0.158, -0.16, 0.028, 0.056],
      [-0.112, 0.21, -0.112, 0.022, 0.071],
      [-0.035, 0.213, -0.035, 0.035, 0.067],
      [0.035, 0.187, 0.045, 0.052, 0.056],
      [0.083, 0.181, 0.105, 0.08, 0.046],
      [0.108, 0.204, 0.134, 0.12, 0.036],
      [0.138, 0.235, 0.156, 0.135, 0.0355],
      [0.178, 0.231, 0.185, 0.141, 0.0345],
      [0.212, 0.2, 0.21, 0.146, 0.025],
      [0.229, 0.178, 0.225, 0.153, 0.0165],
      [0.234, 0.168, 0.23, 0.16, 0.006],
    ],
    paint: (p) => {
      const c = mixRgb(mixRgb(back, top, ramp(0.02, 0.3, p.s)), under, Math.max(ramp(0.72, 0.9, p.s), ramp(9.3, 10.2, p.t) * ramp(0.5, 0.7, p.s)));
      return fur(c, { grain: 0.4, streaks: winter ? 0 : ramp(0.5, 0.1, p.s) * 0.22 });
    },
    mounds: [{ c: [0.021, 0.17, 0.187], r: [0.016, 0.024, 0.026], k: 0.014 }],
    fore: {
      x: 0.026,
      joints: [1, 2],
      blend: 0.026,
      pts: [
        [0.08, 0.125, 0.034, 0.017, 0.027],
        [0.076, 0.077, 0.0205, 0.0145, 0.03],
        [0.09, 0.036, 0.0128, 0.0115, 0.028],
        [0.093, 0.016, 0.0115, 0.0115, 0.027],
      ],
      foot: { len: 0.031, w: 0.0135, h: 0.0145 },
      paint: () => fur(foot, { grain: 0.35 }),
    },
    hind: {
      x: 0.05,
      joints: [1, 2],
      blend: 0.042,
      // Folded: thigh forward to the knee, shank back to the heel, then the long snowshoe foot flat on the ground.
      pts: [
        [-0.095, 0.128, 0.068, 0.032, 0.038],
        [-0.062, 0.082, 0.056, 0.032, 0.047],
        [-0.108, 0.038, 0.026, 0.0195, 0.054],
        [-0.122, 0.022, 0.0165, 0.0165, 0.055],
      ],
      foot: { len: 0.142, w: 0.021, h: 0.0215, heel: 0.006 },
      paint: (p) => fur(mixRgb(foot, top, ramp(0.03, 0.06, p.y)), { grain: 0.38 }),
    },
    tail: { seg: 7, blend: 0.012, pts: [[0, 0.08, -0.16, 0.014], [0, 0.088, -0.183, 0.022], [0, 0.098, -0.2, 0.02], [0, 0.106, -0.215, 0.003]], paint: () => fur(rgb(0xd9d3c7), { grain: 0.45 }) },
    ear: { at: [0.0165, 0.226, 0.147], h: 0.104, w: 0.0195, out: 0.24, back: 0.36, turn: 0.75, round: 0.3, outer: top, inner: winter ? rgb(0xcfc4ba) : rgb(0xb59c82), tip: rgb(0x2a2320) },
    eye: { at: [0.187, 0.2], r: 0.0074, ring: winter ? undefined : rgb(0xb5a085), lift: 0.0005 },
  };
}

/* ---------------------------------------------------------------- squirrels (outline unit = head and body) */

export const RODENT: Station[] = [
  [-0.44, 0.2, -0.425, 0.115, 0.048],
  [-0.395, 0.315, -0.39, 0.06, 0.108],
  [-0.26, 0.42, -0.26, 0.045, 0.148],
  [-0.08, 0.425, -0.09, 0.07, 0.142],
  [0.07, 0.4, 0.08, 0.11, 0.116],
  [0.165, 0.41, 0.19, 0.165, 0.095],
  [0.235, 0.445, 0.265, 0.225, 0.085],
  [0.305, 0.472, 0.325, 0.247, 0.088],
  [0.375, 0.445, 0.38, 0.256, 0.077],
  [0.435, 0.385, 0.43, 0.266, 0.052],
  [0.475, 0.34, 0.468, 0.278, 0.033],
  [0.49, 0.318, 0.484, 0.291, 0.012],
];

export const rodentLegs = (c: Rgb, r: number, under: Rgb): Pick<QuadSpec, 'fore' | 'hind'> => {
  const paint: PaintFn = (p) => fur(mixRgb(c, under, p.side * p.x < 0 ? 0.6 : 0));
  return {
    fore: {
      x: 0.07,
      joints: [1, 2],
      blend: 0.06,
      pts: [
        [0.115, 0.255, 0.062 * r, 0.034 * r, 0.062],
        [0.082, 0.15, 0.035 * r, 0.028 * r, 0.074],
        [0.115, 0.062, 0.02 * r, 0.018 * r, 0.072],
        [0.122, 0.036, 0.0175 * r, 0.018 * r, 0.072],
      ],
      foot: { len: 0.062, w: 0.022, h: 0.024 },
      paint,
    },
    hind: {
      x: 0.115,
      joints: [1, 2],
      blend: 0.075,
      pts: [
        [-0.235, 0.25, 0.135 * r, 0.05 * r, 0.09],
        [-0.165, 0.15, 0.096 * r, 0.05 * r, 0.108],
        [-0.265, 0.072, 0.042 * r, 0.03 * r, 0.115],
        [-0.285, 0.036, 0.026 * r, 0.026 * r, 0.115],
      ],
      foot: { len: 0.15, w: 0.028, h: 0.03, heel: 0.01 },
      paint,
    },
  };
};

const squirrelRed = rgb(0x9a694a);
const cream = rgb(0xded8cc);
export const redSquirrel: QuadSpec = {
  ref: 93,
  tile: 0.14,
  chest: 4,
  neck: 5,
  head: 6,
  seg: 14,
  legSeg: 7,
  rings: [1, 2, 2, 2, 2, 2, 1, 2, 2, 1, 1],
  st: RODENT,
  paint: (p) => {
    // Rusty along the spine, olive-brown sides, blackish line above the white belly.
    const c = mixRgb(rgb(0xa8653c), squirrelRed, ramp(0.05, 0.3, p.s));
    const line = ramp(0.5, 0.57, p.s) * ramp(5, 4, p.t) * ramp(0.8, 1.6, p.t);
    const edge = p.t > 6.5 ? 0.7 : 0.6;
    return fur(mixRgb(c, rgb(0x3a2d26), line * 0.85), { m: cream, d: p.t > 10.2 && p.s < 0.6 ? -1 : (p.s - edge) * 0.2 });
  },
  mounds: [{ c: [0.05, 0.31, 0.375], r: [0.036, 0.045, 0.05], k: 0.03 }],
  ...rodentLegs(rgb(0xa06f50), 1, cream),
  tail: {
    seg: 8,
    rings: 2,
    blend: 0.05,
    // Flat plume, broader than deep, curling over the back.
    pts: [
      [0, 0.165, -0.38, 0.045, 0.045],
      [0, 0.165, -0.5, 0.05, 0.07],
      [0, 0.24, -0.615, 0.058, 0.105],
      [0, 0.4, -0.665, 0.06, 0.125],
      [0, 0.575, -0.63, 0.057, 0.12],
      [0, 0.71, -0.54, 0.045, 0.095],
      [0, 0.765, -0.44, 0.022, 0.045],
      [0, 0.765, -0.4, 0.003, 0.006],
    ],
    // Rusty centre, a dark band, then a pale frosted fringe.
    paint: (p) => {
      const edge = 1 - Math.abs(p.s - 0.5) * 2;
      return fur(mixRgb(mixRgb(rgb(0xa8683f), rgb(0x4a382e), ramp(0.35, 0.7, edge) * 0.8), rgb(0xc9a67c), ramp(0.85, 1, edge) * 0.8), { grain: 0.6 });
    },
  },
  ear: { at: [0.052, 0.452, 0.275], h: 0.098, w: 0.043, out: 0.4, back: 0.12, turn: 0.55, round: 0.4, outer: squirrelRed, inner: rgb(0xc4a78c) },
  eye: { at: [0.385, 0.377], r: 0.018, ring: rgb(0xd3c9b6), lift: 0.001 },
};

const chipBrown = rgb(0x9b7857);
export const chipmunk: QuadSpec = {
  ...redSquirrel,
  seg: 18,
  tile: 0.14,
  rings: [1, 2, 1, 1, 1, 2, 1, 2, 2, 1, 1],
  paint: (p) => {
    let c = mixRgb(mixRgb(chipBrown, rgb(0xa5683f), ramp(2, 0.9, p.t)), cream, ramp(0.68, 0.82, p.s));
    // Dark spine; a white stripe between two black ones on each flank; pale brow and cheek stripes around a dark eyeline.
    const back = ramp(1.1, 1.8, p.t) * ramp(5.6, 5, p.t);
    const near = (a: number) => Math.abs(p.s - a) < 0.03;
    if (near(0.333)) c = mixRgb(c, rgb(0xded4c0), back);
    const stripes = back > 0.3 && (near(0) || near(0.222) || near(0.444)) ? 0.028 : -0.03;
    const face = p.t > 6 && p.t < 9.8;
    if (face && (near(0.333) || near(0.556))) c = rgb(0xdbcfb6);
    return fur(c, { m: rgb(0x352a24), d: face && near(0.444) ? 0.018 : stripes });
  },
  mounds: [{ c: [0.056, 0.3, 0.37], r: [0.045, 0.05, 0.055], k: 0.03 }],
  ...rodentLegs(rgb(0xa58162), 0.92, cream),
  tail: {
    seg: 8,
    rings: 1,
    blend: 0.04,
    pts: [
      [0, 0.165, -0.39, 0.036, 0.036],
      [0, 0.19, -0.5, 0.032, 0.045],
      [0, 0.265, -0.6, 0.034, 0.058],
      [0, 0.38, -0.675, 0.034, 0.062],
      [0, 0.52, -0.725, 0.03, 0.055],
      [0, 0.65, -0.75, 0.016, 0.028],
      [0, 0.7, -0.755, 0.003, 0.005],
    ],
    paint: (p) => fur(mixRgb(rgb(0x8d6a4c), rgb(0x4d3d33), ramp(0.3, 0.8, 1 - Math.abs(p.s - 0.5) * 2) * 0.7), { grain: 0.6 }),
  },
  ear: { at: [0.054, 0.448, 0.28], h: 0.078, w: 0.041, out: 0.5, back: 0.15, turn: 0.5, round: 1, outer: chipBrown, inner: rgb(0xc4a78c) },
  eye: { at: [0.385, 0.377], r: 0.018, lift: 0.001 },
};

/* ---------------------------------------------------------------- porcupine */

const quillDark = rgb(0x453b34);
export const porcupine: QuadSpec = {
  ref: 79,
  tile: 0.13,
  chest: 4,
  neck: 6,
  head: 7,
  seg: 12,
  legSeg: 7,
  rings: [1, 1, 2, 2, 2, 1, 1, 2, 2, 1, 1],
  st: [
    [-0.375, 0.19, -0.365, 0.09, 0.05],
    [-0.335, 0.285, -0.33, 0.06, 0.105],
    [-0.215, 0.375, -0.215, 0.052, 0.147],
    [-0.055, 0.4, -0.055, 0.056, 0.155],
    [0.1, 0.37, 0.1, 0.066, 0.138],
    [0.2, 0.315, 0.215, 0.09, 0.106],
    [0.27, 0.28, 0.285, 0.115, 0.078],
    [0.325, 0.268, 0.335, 0.125, 0.067],
    [0.37, 0.248, 0.373, 0.128, 0.055],
    [0.402, 0.215, 0.4, 0.13, 0.039],
    [0.418, 0.19, 0.415, 0.14, 0.026],
    [0.424, 0.175, 0.42, 0.153, 0.01],
  ],
  paint: (p) => {
    const face = ramp(7, 8.6, p.t);
    return fur(mixRgb(quillDark, rgb(0x57493d), face), { m: INK, d: p.t > 9.6 ? 0.02 - Math.hypot(p.x * 0.8, p.y - 0.178) : -1, grain: 0.4, streaks: -0.07 * (1 - face) });
  },
  mounds: [{ c: [0.034, 0.175, 0.362], r: [0.028, 0.035, 0.035], k: 0.02 }],
  fore: {
    x: 0.085,
    joints: [1, 2],
    blend: 0.05,
    pts: [
      [0.15, 0.18, 0.06, 0.042, 0.072],
      [0.14, 0.105, 0.046, 0.036, 0.088],
      [0.158, 0.052, 0.033, 0.03, 0.09],
      [0.162, 0.034, 0.03, 0.03, 0.09],
    ],
    foot: { len: 0.074, w: 0.031, h: 0.03 },
    paint: () => fur(rgb(0x3a302a)),
  },
  hind: {
    x: 0.1,
    joints: [1, 2],
    blend: 0.06,
    pts: [
      [-0.22, 0.18, 0.09, 0.048, 0.085],
      [-0.185, 0.105, 0.065, 0.043, 0.102],
      [-0.225, 0.054, 0.039, 0.033, 0.104],
      [-0.222, 0.034, 0.033, 0.032, 0.104],
    ],
    foot: { len: 0.1, w: 0.034, h: 0.03, heel: 0.012 },
    paint: () => fur(rgb(0x3a302a)),
  },
  tail: {
    seg: 8,
    blend: 0.05,
    pts: [
      [0, 0.14, -0.33, 0.055, 0.07],
      [0, 0.11, -0.43, 0.046, 0.064],
      [0, 0.08, -0.52, 0.037, 0.053],
      [0, 0.06, -0.59, 0.024, 0.035],
      [0, 0.052, -0.63, 0.004, 0.006],
    ],
    paint: () => fur(quillDark, { grain: 0.6 }),
  },
  ear: { cup: 0.5, at: [0.052, 0.235, 0.318], h: 0.034, w: 0.026, out: 0.7, back: 0.25, round: 1, outer: rgb(0x4d4138), inner: rgb(0x63554a) },
  eye: { at: [0.39, 0.196], r: 0.0082, lift: 0.0006 },
  extra: (k, body) => quills(k, body),
};

/** Long guard hairs and pale-tipped quills lying back from crown to rump. */
function quills(k: MeshKit, body: Loft): void {
  const pale: Paint = { c: rgb(0xcfc4a8), gloss: 0.1 };
  const mid: Paint = { c: rgb(0x8d7f69), gloss: 0.1 };
  const root: Paint = { c: quillDark, gloss: -0.4 };
  let n = 0;
  for (let i = 0; i < 15; i++) {
    const t = 0.5 + (i / 14) * 5.7;
    const across = 10 + (i % 2);
    for (let j = 0; j < across; j++) {
      n++;
      const jitter = Math.sin(n * 12.9) * 0.5;
      const a = ((j + 0.5 + jitter * 0.6) / across - 0.5) * 2 * Math.PI * 0.64;
      const p = body.at(Math.max(0, t + jitter * 0.2), a, -0.008);
      const o = body.at(Math.max(0, t + jitter * 0.2), a, 1);
      const d: V3 = [o[0] - p[0], o[1] - p[1], o[2] - p[2]];
      const l = (0.072 + 0.035 * Math.abs(Math.sin(n * 7.7))) * ramp(8.2, 5.5, t);
      const q: V3 = [p[0] + d[0] * l * 0.34, p[1] + d[1] * l * 0.38, p[2] + d[2] * l * 0.3 - l * 0.95];
      k.spike(p, q, 0.0068, t < 3.5 ? 'hips' : t < 5.5 ? 'chest' : 'neck', root, 0, n % 3 ? pale : mid);
    }
  }
}

/* ---------------------------------------------------------------- beaver */

const beaverBrown = rgb(0x6d4f3a);
const paddle = rgb(0x4b4240);
export const beaver: QuadSpec = {
  ref: 87,
  tile: 0.13,
  chest: 4,
  neck: 5,
  head: 7,
  seg: 16,
  legSeg: 7,
  rings: [1, 2, 2, 2, 2, 1, 1, 2, 2, 1, 1],
  st: [
    [-0.42, 0.15, -0.41, 0.06, 0.065],
    [-0.385, 0.25, -0.38, 0.032, 0.128],
    [-0.27, 0.338, -0.27, 0.024, 0.172],
    [-0.1, 0.352, -0.1, 0.024, 0.176],
    [0.06, 0.312, 0.06, 0.034, 0.15],
    [0.17, 0.278, 0.18, 0.056, 0.12],
    [0.25, 0.275, 0.26, 0.076, 0.1],
    [0.32, 0.28, 0.325, 0.088, 0.09],
    [0.385, 0.255, 0.385, 0.096, 0.075],
    [0.43, 0.218, 0.425, 0.104, 0.052],
    [0.452, 0.19, 0.446, 0.116, 0.033],
    [0.459, 0.176, 0.454, 0.135, 0.013],
  ],
  paint: (p) => {
    const c = mixRgb(mixRgb(rgb(0x7c5c43), beaverBrown, ramp(0, 0.4, p.s)), rgb(0x86705a), Math.max(ramp(0.7, 1, p.s), ramp(7.5, 9, p.t) * ramp(0.4, 0.7, p.s)) * 0.7);
    return fur(c, { m: INK, d: p.t > 9.4 ? 0.021 - Math.hypot(p.x * 0.75, p.y - 0.184) : -1, grain: 0.34, gloss: p.t > 10 && p.s < 0.4 ? 0.3 : -0.7 });
  },
  mounds: [{ c: [0.05, 0.165, 0.375], r: [0.038, 0.055, 0.05], k: 0.03 }],
  fore: {
    x: 0.075,
    joints: [1, 2],
    blend: 0.05,
    pts: [
      [0.13, 0.15, 0.056, 0.034, 0.062],
      [0.12, 0.085, 0.036, 0.028, 0.076],
      [0.14, 0.042, 0.024, 0.0225, 0.077],
      [0.144, 0.026, 0.021, 0.022, 0.077],
    ],
    foot: { len: 0.055, w: 0.0245, h: 0.02 },
    paint: () => fur(rgb(0x523c2e)),
  },
  hind: {
    x: 0.12,
    joints: [1, 2],
    blend: 0.07,
    pts: [
      [-0.25, 0.165, 0.105, 0.05, 0.1],
      [-0.2, 0.1, 0.075, 0.046, 0.125],
      [-0.262, 0.05, 0.04, 0.034, 0.13],
      [-0.266, 0.028, 0.03, 0.03, 0.13],
    ],
    // Large webbed hind foot.
    foot: { len: 0.142, w: 0.05, h: 0.022, heel: 0.012 },
    paint: (p) => fur(mixRgb(rgb(0x443630), beaverBrown, ramp(0.03, 0.09, p.y))),
  },
  tail: {
    seg: 12,
    blend: 0.05,
    pts: [
      [0, 0.1, -0.37, 0.06, 0.075],
      [0, 0.073, -0.455, 0.029, 0.052],
      [0, 0.055, -0.52, 0.016, 0.076],
      [0, 0.045, -0.6, 0.0125, 0.1],
      [0, 0.038, -0.69, 0.011, 0.104],
      [0, 0.032, -0.765, 0.009, 0.08],
      [0, 0.03, -0.81, 0.006, 0.04],
      [0, 0.03, -0.822, 0.002, 0.008],
    ],
    // Furred root, then a broad leathery paddle covered in small scales.
    paint: (p) => {
      const scale = ramp(0.9, 1.5, p.t);
      return { c: mixRgb(beaverBrown, shade(paddle, 1.05), scale), grain: 0.34 * (1 - scale), bars: 0.4 * scale, spots: 0.5 * scale, streaks: 0.2 * scale, gloss: -0.6 * (1 - scale) + 0.18 * scale };
    },
  },
  ear: { cup: 0.5, at: [0.065, 0.264, 0.302], h: 0.034, w: 0.026, out: 0.65, back: 0.3, round: 1, outer: rgb(0x4d392c), inner: rgb(0x5d483a) },
  eye: { at: [0.405, 0.205], r: 0.0078, lift: 0.0006 },
  extra: (k) => {
    for (const s of [0.5, -0.5]) k.spike([s * 0.012, 0.135, 0.445], [s * 0.012, 0.104, 0.452], 0.0055, 'head', { c: rgb(0xbf7a3c), gloss: 0.35 }, 0.004);
  },
};
