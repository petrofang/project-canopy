import { mixRgb, ramp, rgb, type Loft, type MeshKit, type Paint, type PaintFn, type Rgb, type SheetPaint, type Station } from './MeshKit';
import { bird, DARK_EYE, foldPaint, girth, INK, openTop, openUnder, plain, type BirdSpec } from './birdKit';
import type { AnimalModel } from './Rig';

const WHITE = rgb(0xe2dfd6);

/* ---------------------------------------------------------------- raven */

const ravenBlack = rgb(0x1d1e23);
const raven: BirdSpec = {
  st: [
    [-0.21, 0.27, -0.2, 0.215, 0.03],
    [-0.15, 0.32, -0.13, 0.185, 0.068],
    [-0.04, 0.375, 0, 0.16, 0.098],
    [0.06, 0.42, 0.115, 0.19, 0.098],
    [0.125, 0.47, 0.195, 0.275, 0.076],
    [0.16, 0.52, 0.245, 0.35, 0.06],
    [0.21, 0.55, 0.275, 0.4, 0.056],
    [0.265, 0.54, 0.297, 0.43, 0.045],
    [0.305, 0.512, 0.312, 0.445, 0.028],
    [0.322, 0.5, 0.322, 0.458, 0.018],
  ],
  neck: 4,
  head: 5,
  pitch: 28,
  body: [-0.02, 0.27],
  leg: { x: 0.05, top: [-0.02, 0.2], heel: [-0.045, 0.12], r: 0.0105, tibia: 0.042, toe: 0.075, c: rgb(0x17171a), feather: ravenBlack },
  bill: { from: [0.31, 0.482], to: [0.435, 0.465], h: 0.05, w: 0.024, hook: 0.014, upper: rgb(0x16161a) },
  eye: { at: [0.268, 0.502], r: 0.0095, c: { c: rgb(0x2a1a12), gloss: 0.95 } },
  tail: { base: [-0.18, 0.255], dir: 22, len: 0.35, w0: 0.03, w1: 0.075, shape: 0.32, n: 6, top: plain(ravenBlack, { gloss: 0.45, streaks: 0.3 }), under: plain(ravenBlack, { gloss: 0.2 }) },
  wing: { span: 0.93, chord: 0.36, kind: 'long', root: [0.03, 0.375], top: plain(ravenBlack, { gloss: 0.4, streaks: 0.2 }), under: plain(rgb(0x1f2023), { gloss: 0.2 }) },
  fold: { t0: 3.7, t1: 0.1, back: [0.16, 0.05], belly: [0.62, 0.45], proj: 0.2, paint: (u) => ({ c: mixRgb(rgb(0x171a21), rgb(0x121318), u), gloss: 0.5, grain: 0.5, streaks: 0.35 }) },
  paint: (p) => ({ c: mixRgb(rgb(0x23272f), ravenBlack, ramp(0.2, 0.7, p.s)), gloss: 0.4, grain: 0.6 }),
  extra: (k, body) => {
    // Shaggy throat hackles.
    for (let i = 0; i < 7; i++) {
      const t = 4.7 + (i % 4) * 0.4;
      const p = body.at(t, Math.PI + (i - 3) * 0.17, -0.004);
      k.spike(p, [p[0] * 1.1, p[1] - 0.045, p[2] - 0.006], 0.012, t > 5 ? 'head' : 'neck', { c: ravenBlack, gloss: 0.3 });
    }
  },
};

/* ---------------------------------------------------------------- broad-winged hawk */

const hawkBrown = rgb(0x54402f);
const hawkTail: SheetPaint = (u) => ({ c: rgb(0x2b2421), m: rgb(0xcfc8ba), d: Math.abs(u - 0.5) < 0.1 ? 0.04 : -0.05, grain: 0.3 });
const hawk: BirdSpec = {
  st: [
    [-0.2, 0.16, -0.17, 0.11, 0.035],
    [-0.175, 0.26, -0.1, 0.115, 0.08],
    [-0.135, 0.4, 0.01, 0.16, 0.12],
    [-0.075, 0.54, 0.1, 0.29, 0.135],
    [-0.02, 0.64, 0.14, 0.44, 0.112],
    [0.01, 0.71, 0.155, 0.56, 0.085],
    [0.05, 0.765, 0.175, 0.615, 0.08],
    [0.115, 0.768, 0.205, 0.64, 0.068],
    [0.175, 0.725, 0.225, 0.665, 0.04],
    [0.205, 0.702, 0.235, 0.675, 0.018],
  ],
  neck: 5,
  head: 6,
  pitch: 62,
  body: [-0.06, 0.32],
  leg: { x: 0.058, top: [-0.03, 0.2], heel: [-0.03, 0.09], r: 0.012, tibia: 0.05, toe: 0.085, c: rgb(0xb7993c), feather: rgb(0xb98f6c) },
  bill: { from: [0.215, 0.692], to: [0.268, 0.675], h: 0.036, w: 0.02, hook: 0.03, upper: rgb(0x25262a), lower: rgb(0x4a4a4a) },
  eye: { at: [0.165, 0.71], r: 0.0135, c: { c: rgb(0x3b220f), gloss: 0.95 } },
  tail: { base: [-0.165, 0.15], dir: 62, len: 0.32, w0: 0.04, w1: 0.075, shape: 0.06, rows: 2, top: hawkTail, under: hawkTail },
  wing: {
    span: 0.98,
    chord: 0.44,
    kind: 'broad',
    root: [-0.02, 0.5],
    top: openTop(hawkBrown, rgb(0x46362a), { bars: 0.15 }),
    // Pale underwing outlined in dark.
    under: (u, v) => ({ c: mixRgb(rgb(0xd8cbb6), rgb(0xcfc6b8), v), m: rgb(0x2a2320), d: Math.max((v - 0.86) * 0.3, (u - 0.93) * 0.4), bars: v < 0.4 ? 0.22 : 0.05, grain: 0.3 }),
  },
  fold: { t0: 4, t1: 0.1, back: [0.16, 0.05], belly: [0.6, 0.5], proj: 0.16, paint: foldPaint(hawkBrown, rgb(0x3f3127), rgb(0x7c634b)) },
  paint: (p) => {
    const cream = rgb(0xdccfb9);
    const breast = mixRgb(cream, rgb(0xa4694a), ramp(2.6, 3.6, p.t) * 0.85);
    const c = mixRgb(hawkBrown, breast, ramp(0.52, 0.64, p.s) * ramp(7, 5.4, p.t));
    return { c: mixRgb(c, cream, ramp(5, 5.6, p.t) * ramp(0.78, 0.88, p.s)), grain: 0.4, bars: ramp(0.56, 0.68, p.s) * ramp(4.6, 3.6, p.t) * 0.7 };
  },
};

/* ---------------------------------------------------------------- barred owl */

const owlBrown = rgb(0x6b5a4a);
const owlDark = rgb(0x33251c);
const owl: BirdSpec = {
  st: [
    [-0.13, 0.12, -0.1, 0.07, 0.04],
    [-0.165, 0.21, -0.04, 0.06, 0.12],
    [-0.17, 0.35, 0.1, 0.12, 0.17],
    [-0.155, 0.48, 0.14, 0.28, 0.183],
    [-0.145, 0.575, 0.13, 0.455, 0.172],
    [-0.155, 0.645, 0.118, 0.555, 0.17],
    [-0.17, 0.755, 0.115, 0.69, 0.195],
    [-0.125, 0.855, 0.1, 0.8, 0.17],
    [-0.055, 0.905, 0.05, 0.87, 0.1],
    [-0.005, 0.902, 0.02, 0.89, 0.025],
  ],
  neck: 4,
  head: 5,
  seg: 16,
  rings: [1, 1, 1, 1, 1, 2, 2, 1, 1],
  pitch: 74,
  body: [-0.03, 0.3],
  leg: { x: 0.06, top: [0, 0.14], heel: [0, 0.05], r: 0.018, tibia: 0.05, toe: 0.07, c: rgb(0xa8966f), feather: rgb(0xb9a98c) },
  bill: { from: [0.108, 0.715], to: [0.134, 0.684], h: 0.028, w: 0.017, hook: 0.02, upper: rgb(0xc2a24a) },
  eye: null,
  tail: { base: [-0.115, 0.12], dir: 72, len: 0.27, w0: 0.06, w1: 0.09, shape: 0.1, top: plain(owlBrown, { bars: 1 }), under: plain(rgb(0x9b8b76), { bars: 0.7 }) },
  wing: { span: 0.98, chord: 0.5, kind: 'round', root: [-0.04, 0.47], top: openTop(owlBrown, rgb(0x5b4b3d), { bars: 0.75 }), under: openUnder(rgb(0xc6b99f), rgb(0xa3947d), { bars: 0.5 }) },
  fold: { t0: 4.1, t1: 0.2, back: [0.16, 0.05], belly: [0.55, 0.46], proj: 0.14, paint: (u, v) => ({ c: mixRgb(owlBrown, rgb(0x5c4b3d), u), grain: 0.5, bars: 0.8, spots: v < 0.6 && u < 0.5 ? -0.5 : 0 }) },
  paint: (p) => {
    const front = ramp(0.46, 0.62, p.s);
    if (p.t > 5.05) {
      // Facial disc: pale rings around each dark eye, edged in dark brown.
      const r = p.z > 0 ? Math.hypot(Math.abs(p.x) - 0.066, p.y - 0.735) : 0.2;
      const pale = mixRgb(rgb(0xc9bda8), rgb(0x8d7d6b), ramp(0.055, 0.03, r));
      return { c: mixRgb(pale, owlDark, ramp(0.078, 0.1, r)), m: rgb(0x655443), d: r - 0.104, grain: 0.4, bars: r > 0.104 ? 0.8 : 0 };
    }
    // Bars across the upper breast, streaks down the belly.
    const ruff = ramp(3.6, 4.2, p.t);
    return { c: mixRgb(owlBrown, rgb(0xcdc1ac), front), grain: 0.45, bars: (1 - front) * 0.75 + front * ruff * 0.85, streaks: front * (1 - ruff) * 1.15 };
  },
  extra: (k, body) => {
    for (const s of [1, -1]) k.patch(body, 5.95, s * (Math.PI - 0.36), 0.0235, DARK_EYE, { n: 10, lift: 0.004, dome: 0.4 });
  },
};

/* ---------------------------------------------------------------- woodpeckers (drawn clinging, bark at z = 0) */

export const WOODPECKER: Station[] = [
  [-0.18, -0.13, -0.13, -0.14, 0.03],
  [-0.235, -0.05, -0.113, -0.07, 0.064],
  [-0.28, 0.07, -0.1, 0.05, 0.086],
  [-0.282, 0.19, -0.105, 0.17, 0.084],
  [-0.255, 0.28, -0.133, 0.255, 0.054],
  [-0.243, 0.345, -0.145, 0.305, 0.043],
  [-0.217, 0.408, -0.125, 0.328, 0.046],
  [-0.16, 0.418, -0.095, 0.345, 0.041],
  [-0.105, 0.395, -0.075, 0.355, 0.025],
  [-0.08, 0.382, -0.07, 0.36, 0.012],
];

interface WoodpeckerOpts {
  st: Station[];
  billLen: number;
  back: Rgb;
  paint: PaintFn;
  fold: SheetPaint;
  under: SheetPaint;
  tail: SheetPaint;
  eye: Paint;
  extra?: (k: MeshKit, body: Loft) => void;
}

export const woodpecker = (o: WoodpeckerOpts): BirdSpec => ({
  st: o.st,
  neck: 4,
  head: 6,
  seg: 14,
  pitch: 80,
  body: [-0.17, 0.02],
  leg: { x: 0.05, top: [-0.12, -0.03], heel: [-0.05, -0.02], r: 0.011, tibia: 0.035, toe: 0.06, c: rgb(0x4a4c50), feather: o.back },
  bill: { from: [-0.08, 0.372], to: [-0.08 + o.billLen, 0.362], h: 0.032, w: 0.018, upper: rgb(0x3a3b3f), lower: rgb(0x77736a) },
  eye: { at: [-0.128, 0.378], r: 0.0115, c: o.eye },
  tail: { base: [-0.15, -0.12], dir: 66, len: 0.33, w0: 0.03, w1: 0.05, shape: 0.35, top: o.tail, under: o.tail },
  wing: { span: 0.72, chord: 0.38, kind: 'round', root: [-0.17, 0.16], top: openTop(o.back, INK), under: o.under },
  fold: { t0: 3.8, t1: 0.2, back: [0.14, 0.05], belly: [0.62, 0.5], proj: 0.1, paint: o.fold },
  paint: o.paint,
  extra: o.extra,
});

const pileatedRed = rgb(0xa8261f);
const pileated = woodpecker({
  st: WOODPECKER,
  billLen: 0.115,
  back: rgb(0x1b1a1b),
  eye: { c: rgb(0x9a7a2a), gloss: 0.9 },
  under: (_u, v) => ({ c: mixRgb(rgb(0xd9d6cc), INK, ramp(0.35, 0.5, v)), grain: 0.3 }),
  tail: plain(rgb(0x191819), { streaks: 0.2 }),
  fold: (u) => ({ c: mixRgb(rgb(0x1e1d1e), rgb(0x171617), u), grain: 0.35, gloss: 0.15 }),
  paint: ({ t, s }) => {
    // Long white stripe from the bill across the cheek and down the side of the neck.
    const stripe = t > 3.7 ? 0.035 - Math.abs(s - (t > 6 ? 0.66 : 0.6)) * 0.22 : -0.05;
    const throat = t > 5.4 ? (s - 0.86) * 0.2 : -0.05;
    const crown = ramp(5.8, 6.2, t) * ramp(0.36, 0.26, s);
    const mustache = ramp(6.9, 7.3, t) * ramp(0.7, 0.76, s) * ramp(0.86, 0.8, s);
    return { c: mixRgb(rgb(0x1b1a1b), pileatedRed, Math.max(crown, mustache)), m: rgb(0xdad7cd), d: Math.max(stripe, throat), grain: 0.35 };
  },
  extra: (k) => {
    // Swept-back pointed crest.
    k.tube([[0, 0.4, -0.105, 0.016, 0.018], [0, 0.42, -0.165, 0.034, 0.026], [0, 0.45, -0.23, 0.026, 0.016], [0, 0.472, -0.29, 0.003, 0.003]], 'head', 6, 1, () => ({ c: pileatedRed, grain: 0.6 }));
  },
});

const sapsucker = woodpecker({
  st: girth(WOODPECKER, 1.12, 0, 8),
  billLen: 0.09,
  back: rgb(0x2a2928),
  eye: DARK_EYE,
  under: openUnder(rgb(0xc9c5b8), rgb(0x4a4744), { bars: 0.5 }),
  tail: (_u, v) => ({ c: rgb(0x222122), m: rgb(0xd8d4c8), d: 0.12 - Math.abs(v - 0.5), bars: 0.5 }),
  // The long white shoulder patch shows as a vertical slash on the closed wing.
  fold: (u, v) => ({ c: rgb(0x242323), m: rgb(0xe2dfd4), d: Math.min(0.24 - Math.abs(v - 0.7), (0.78 - u) * 0.6, (u - 0.04) * 0.6), bars: u > 0.7 ? -0.55 : 0, grain: 0.3 }),
  paint: ({ t, s }) => {
    if (t > 4.6) {
      const red = Math.max(ramp(6.1, 6.5, t) * ramp(0.24, 0.18, s), ramp(5.8, 6.3, t) * ramp(0.82, 0.88, s));
      const white = t < 7.8 ? Math.max(0.035 - Math.abs(s - 0.36) * 0.5, 0.035 - Math.abs(s - 0.68) * 0.5) : -0.05;
      return { c: mixRgb(rgb(0x222122), rgb(0x9e2a24), red), m: rgb(0xdcd9cd), d: white, grain: 0.3 };
    }
    const back = ramp(0.5, 0.36, s);
    const yellow = mixRgb(rgb(0xd4c78c), rgb(0xdad6c6), ramp(0.7, 0.95, s) * 0.4);
    const bib = Math.min((s - 0.7) * 0.2, (t - 3.55) * 0.06);
    return { c: mixRgb(yellow, rgb(0x2a2928), back), m: INK, d: bib, bars: back * -0.85, streaks: (1 - back) * ramp(0.86, 0.66, s) * 0.8, grain: 0.3 };
  },
});

/* ---------------------------------------------------------------- belted kingfisher */

const kfBlue = rgb(0x4b6679);
const kingfisher: BirdSpec = {
  st: [
    [-0.19, 0.13, -0.165, 0.085, 0.03],
    [-0.145, 0.215, -0.1, 0.065, 0.068],
    [-0.075, 0.315, 0, 0.06, 0.102],
    [-0.012, 0.405, 0.095, 0.135, 0.108],
    [0.015, 0.465, 0.135, 0.265, 0.094],
    [0.015, 0.53, 0.155, 0.345, 0.084],
    [0.055, 0.59, 0.182, 0.385, 0.078],
    [0.13, 0.585, 0.21, 0.405, 0.066],
    [0.2, 0.53, 0.235, 0.425, 0.044],
    [0.235, 0.492, 0.242, 0.44, 0.022],
  ],
  neck: 4,
  head: 5,
  seg: 14,
  pitch: 48,
  body: [-0.03, 0.2],
  leg: { x: 0.04, top: [0, 0.09], heel: [-0.01, 0.05], r: 0.01, tibia: 0.03, toe: 0.05, c: rgb(0x5a4038), feather: WHITE },
  bill: { from: [0.232, 0.467], to: [0.415, 0.45], h: 0.048, w: 0.024, upper: rgb(0x24262a), lower: rgb(0x4b4a48) },
  eye: { at: [0.185, 0.49], r: 0.0135 },
  tail: { base: [-0.155, 0.12], dir: 42, len: 0.24, w0: 0.03, w1: 0.055, shape: 0.05, top: plain(kfBlue, { bars: -0.35 }), under: plain(rgb(0x9da2a3), { bars: 0.5 }) },
  wing: { span: 0.72, chord: 0.36, kind: 'point', root: [0, 0.33], top: openTop(kfBlue, rgb(0x2f3a43)), under: openUnder(WHITE, rgb(0x8b9094)) },
  fold: { t0: 3.7, t1: 0.15, back: [0.18, 0.06], belly: [0.62, 0.44], proj: 0.09, paint: (u, v) => ({ c: mixRgb(kfBlue, rgb(0x2f3942), ramp(0.6, 1.1, u + v * 0.3)), grain: 0.35, spots: u < 0.7 ? -0.35 : 0 }) },
  paint: (p) => {
    const { t, s } = p;
    // Clean white collar, blue breast band and, on the female, a rusty band below it.
    const under = ramp(0.5, 0.56, s);
    let c = mixRgb(kfBlue, WHITE, t < 5.1 ? under : 0);
    c = mixRgb(c, rgb(0x9a5638), under * ramp(1.9, 2.3, t) * ramp(3.2, 2.9, t));
    const throat = t > 5 ? (s - 0.74 - Math.max(0, t - 6.5) * 0.02) * 0.2 : -0.05;
    const collar = t > 4.15 && t < 5.4 ? Math.min((s - 0.36) * 0.2, 0.05) : -0.05;
    const lore = 0.012 - Math.hypot(p.z - 0.222, p.y - 0.497);
    const band = t > 3.2 && t < 4.1 && s > 0.5;
    return { c: band ? kfBlue : c, m: rgb(0xe6e4dc), d: band ? -0.05 : Math.max(throat, collar, lore), grain: 0.4, streaks: t > 5 && s < 0.4 ? 0.55 : 0 };
  },
  extra: (k, body) => {
    // Ragged double crest.
    for (let i = 0; i < 12; i++) {
      const t = 5.2 + (i % 6) * 0.42;
      const p = body.at(t, (i < 6 ? 1 : -1) * (0.12 + (i % 2) * 0.3), -0.008);
      const lean = 0.055 - (t - 5.2) * 0.012;
      k.spike(p, [p[0] * 1.15, p[1] + 0.055 - Math.abs(t - 6.4) * 0.012, p[2] - lean], 0.021, 'head', { c: mixRgb(kfBlue, INK, 0.25 + (i % 3) * 0.12), grain: 0.5 });
    }
  },
};

/* ---------------------------------------------------------------- great blue heron */

const heronBlue = rgb(0x65737f);
const heron: BirdSpec = {
  st: [
    [-0.24, 0.5, -0.235, 0.455, 0.02],
    [-0.17, 0.56, -0.15, 0.425, 0.048],
    [-0.06, 0.618, -0.01, 0.435, 0.066],
    [0.03, 0.65, 0.085, 0.49, 0.056],
    [0.075, 0.685, 0.125, 0.585, 0.034],
    [0.086, 0.745, 0.134, 0.69, 0.021],
    [0.076, 0.815, 0.112, 0.793, 0.016],
    [0.068, 0.88, 0.102, 0.873, 0.0145],
    [0.08, 0.94, 0.114, 0.914, 0.0165],
    [0.115, 0.97, 0.138, 0.928, 0.019],
    [0.155, 0.966, 0.165, 0.93, 0.018],
    [0.19, 0.957, 0.19, 0.936, 0.012],
  ],
  neck: 4,
  head: 9,
  longNeck: true,
  pitch: 34,
  body: [-0.03, 0.52],
  leg: { x: 0.034, top: [-0.02, 0.44], heel: [-0.035, 0.22], r: 0.0072, tibia: 0.022, toe: 0.085, c: rgb(0x6b6656), feather: rgb(0x7a6a5e) },
  bill: { from: [0.185, 0.946], to: [0.325, 0.928], h: 0.023, w: 0.011, upper: rgb(0x8d7a45), lower: rgb(0xb59a4a) },
  eye: { at: [0.163, 0.95], r: 0.0056, c: { c: rgb(0xb59a35), gloss: 0.9 } },
  tail: { base: [-0.225, 0.478], dir: 40, len: 0.13, w0: 0.02, w1: 0.036, shape: 0.05, top: plain(heronBlue), under: plain(rgb(0x7d868d)) },
  wing: {
    span: 0.84,
    chord: 0.36,
    kind: 'long',
    root: [0, 0.6],
    top: (u, v) => ({ c: mixRgb(rgb(0x71808c), rgb(0x2e3338), ramp(0.35, 0.7, v * 0.8 + u * 0.45)), grain: 0.35 }),
    under: (u, v) => ({ c: mixRgb(rgb(0x78828a), rgb(0x3f444a), ramp(0.3, 0.8, v * 0.7 + u * 0.4)), grain: 0.3 }),
  },
  fold: { t0: 3.6, t1: 0.05, back: [0.1, 0.03], belly: [0.66, 0.6], proj: 0.09, paint: (u, v) => ({ c: mixRgb(rgb(0x6d7b86), rgb(0x3b4248), ramp(0.7, 1.2, u + v * 0.25)), grain: 0.5, streaks: 0.25 }) },
  paint: ({ t, s }) => {
    let c = mixRgb(heronBlue, rgb(0x5a6067), ramp(0.6, 0.95, s) * 0.4);
    c = mixRgb(c, rgb(0x1d2024), ramp(2.6, 3.1, t) * ramp(4, 3.4, t) * ramp(0.45, 0.6, s) * 0.8);
    c = mixRgb(c, rgb(0x8c8078), ramp(3.4, 4.6, t));
    // White face and crown with a broad black stripe over the eye; streaked foreneck.
    c = mixRgb(c, rgb(0xdedbd2), Math.max(ramp(8.3, 9, t), ramp(4, 4.6, t) * ramp(0.72, 0.9, s) * 0.8));
    const brow = t > 8.6 && t < 10.6 ? 0.03 - Math.abs(s - 0.25) * 0.24 : -0.05;
    return { c, m: rgb(0x1d2024), d: brow, streaks: ramp(3.8, 4.6, t) * ramp(8.6, 8, t) * ramp(0.7, 0.92, s) * 1.1, grain: 0.35 };
  },
  extra: (k, body) => {
    // Black occipital plumes, shaggy breast and back plumes.
    for (const s of [1, -1]) {
      const p = body.at(8.9, s * 0.6);
      k.spike(p, [p[0] * 1.4, p[1] - 0.035, p[2] - 0.135], 0.007, 'head', { c: rgb(0x1a1c20) });
      for (let i = 0; i < 4; i++) {
        const q = body.at(4 + i * 0.13, s * (Math.PI - 0.35 - i * 0.12), -0.003);
        k.spike(q, [q[0] * 1.1, q[1] - 0.12 - i * 0.012, q[2] + 0.004 - i * 0.012], 0.006, 'neck0', { c: rgb(0xa9a9a4), grain: 0.4 });
        const b = body.at(2.7 - i * 0.35, s * (0.5 + i * 0.12), 0.014);
        k.spike(b, [b[0] * 1.06, b[1] - 0.105, b[2] - 0.15], 0.009, 'fold' + (s > 0 ? 'L' : 'R'), { c: rgb(0x8f9aa2), grain: 0.4 });
      }
    }
  },
};

/* ---------------------------------------------------------------- wood duck */

const duckGreen = rgb(0x1f3a30);
const duck: BirdSpec = {
  st: [
    [-0.3, 0.235, -0.285, 0.165, 0.045],
    [-0.22, 0.262, -0.21, 0.1, 0.108],
    [-0.06, 0.278, -0.06, 0.055, 0.145],
    [0.1, 0.275, 0.115, 0.07, 0.14],
    [0.178, 0.3, 0.23, 0.135, 0.1],
    [0.2, 0.365, 0.262, 0.25, 0.058],
    [0.2, 0.445, 0.282, 0.335, 0.05],
    [0.238, 0.505, 0.302, 0.39, 0.054],
    [0.3, 0.505, 0.33, 0.415, 0.044],
    [0.348, 0.468, 0.35, 0.428, 0.026],
  ],
  neck: 5,
  head: 6,
  seg: 14,
  rings: [1, 1, 2, 2, 1, 1, 1, 1, 1],
  pitch: 6,
  body: [-0.03, 0.15],
  leg: { x: 0.06, top: [-0.06, 0.09], heel: [-0.075, 0.05], r: 0.009, tibia: 0.035, toe: 0.08, c: rgb(0x9a8448), feather: rgb(0xb9a67c) },
  bill: { from: [0.345, 0.445], to: [0.425, 0.42], h: 0.034, w: 0.032, upper: rgb(0x9c4236), lower: rgb(0x2a2523) },
  eye: { at: [0.298, 0.462], r: 0.0115, ring: rgb(0x8f2d22), c: { c: rgb(0x2a0c08), gloss: 0.95 } },
  tail: { base: [-0.27, 0.215], dir: -4, len: 0.25, w0: 0.045, w1: 0.05, shape: 0.2, top: plain(rgb(0x1e2422), { gloss: 0.25 }), under: plain(rgb(0x4b4038)) },
  wing: { span: 0.68, chord: 0.32, kind: 'point', root: [0.02, 0.24], top: (_u, v) => ({ c: mixRgb(rgb(0x3a4744), rgb(0x2b3a4d), ramp(0.5, 0.8, v)), gloss: 0.3, grain: 0.3 }), under: openUnder(rgb(0x9a958a), rgb(0x7c7a76)) },
  fold: { t0: 3.4, t1: 0.2, back: [0.1, 0.04], belly: [0.5, 0.36], proj: 0.07, paint: (u) => ({ c: mixRgb(rgb(0x2c3230), rgb(0x22303f), ramp(0.4, 0.8, u)), gloss: 0.35, grain: 0.35, streaks: 0.15 }) },
  paint: (p) => {
    const { t, s } = p;
    // Drake: green crested head with a white throat that forks up the cheek, chestnut breast, golden flanks.
    if (t > 4.55) {
      const chin = Math.max((s - 0.76) * 0.22, Math.min(0.016 - Math.abs(p.z - 0.242) * 0.7, (s - 0.5) * 0.2));
      const collar = t < 5.3 ? Math.min((s - 0.45) * 0.2, (5.05 - t) * 0.05) : -0.05;
      const c = mixRgb(rgb(0x4a2438), duckGreen, ramp(5.6, 6.5, t));
      return { c: mixRgb(c, rgb(0x2c2340), ramp(0.36, 0.48, s) * ramp(6, 6.8, t) * 0.7), m: rgb(0xe3e1d8), d: Math.max(t > 5.2 ? chin : -0.05, collar), gloss: 0.4, grain: 0.35 };
    }
    let c = mixRgb(rgb(0x2b2f2c), rgb(0xa88f58), ramp(0.36, 0.46, s));
    c = mixRgb(c, rgb(0xd9d4c6), ramp(0.8, 0.92, s));
    c = mixRgb(c, rgb(0x5a2a26), ramp(3.25, 3.6, t) * ramp(0.25, 0.4, s));
    c = mixRgb(c, rgb(0x4c2440), ramp(0.9, 0.5, t) * ramp(0.3, 0.5, s));
    const bar = Math.abs(t - 3) < 0.05 && s > 0.33 && s < 0.7;
    return { c, m: rgb(0xdedbd0), d: bar ? 0.03 : -0.05, spots: ramp(3.3, 3.7, t) * ramp(0.6, 0.8, s) * -0.6, grain: 0.35, bars: s > 0.42 && s < 0.7 && t < 2.6 ? 0.12 : 0 };
  },
  extra: (k) => {
    // Drooping mane swept back from the crown, with its white pencil lines.
    k.tube([[0, 0.485, 0.29, 0.02, 0.03], [0, 0.488, 0.225, 0.046, 0.044], [0, 0.44, 0.165, 0.042, 0.04], [0, 0.375, 0.13, 0.03, 0.03], [0, 0.32, 0.12, 0.004, 0.006]], 'head', 9, 1, (p) => ({ c: mixRgb(duckGreen, rgb(0x33244a), ramp(1.5, 3, p.t)), m: rgb(0xd6d4ca), d: p.t < 3.6 ? 0.02 - Math.abs(p.s - 0.44) * 0.18 : -0.03, gloss: 0.4, grain: 0.5 }));
  },
};

/* ---------------------------------------------------------------- grouse */

interface GrouseOpts {
  paint: PaintFn;
  tail: SheetPaint;
  tailUnder: SheetPaint;
  tailW: number;
  fold: SheetPaint;
  wing: Rgb;
  feather: Rgb;
  extra: (k: MeshKit, body: Loft) => void;
}

const grouse = (o: GrouseOpts): BirdSpec => ({
  st: [
    [-0.31, 0.262, -0.305, 0.215, 0.034],
    [-0.19, 0.315, -0.19, 0.135, 0.095],
    [-0.05, 0.36, -0.05, 0.085, 0.132],
    [0.07, 0.37, 0.09, 0.1, 0.126],
    [0.145, 0.4, 0.19, 0.2, 0.09],
    [0.185, 0.46, 0.235, 0.31, 0.055],
    [0.21, 0.53, 0.262, 0.4, 0.045],
    [0.25, 0.555, 0.285, 0.445, 0.044],
    [0.295, 0.535, 0.308, 0.46, 0.033],
    [0.323, 0.505, 0.323, 0.475, 0.013],
  ],
  neck: 5,
  head: 6,
  seg: 14,
  pitch: 24,
  body: [-0.02, 0.23],
  leg: { x: 0.05, top: [-0.01, 0.12], heel: [-0.03, 0.055], r: 0.011, tibia: 0.045, toe: 0.07, c: rgb(0x7d6e60), feather: o.feather },
  bill: { from: [0.32, 0.488], to: [0.36, 0.47], h: 0.028, w: 0.016, hook: 0.01, upper: rgb(0x2f2a27) },
  eye: { at: [0.275, 0.507], r: 0.01 },
  tail: { base: [-0.24, 0.25], dir: 8, len: 0.27, w0: 0.045, w1: o.tailW, shape: 0.2, n: 6, rows: 2, top: o.tail, under: o.tailUnder },
  wing: { span: 0.56, chord: 0.36, kind: 'round', root: [0.02, 0.33], top: openTop(o.wing, rgb(0x4d4236), { bars: 0.5 }), under: openUnder(rgb(0xb3a68f), rgb(0x7d7467), { bars: 0.3 }) },
  fold: { t0: 3.7, t1: 0.35, back: [0.17, 0.08], belly: [0.58, 0.44], proj: 0.02, paint: o.fold },
  paint: o.paint,
  tile: 0.28,
  extra: o.extra,
});

const ruffed = grouse({
  wing: rgb(0x7a6046),
  feather: rgb(0xb09c7e),
  tailW: 0.1,
  tail: (u) => ({ c: mixRgb(rgb(0x86684a), rgb(0x9a8a74), u), m: rgb(0x1f1916), d: u > 0.9 ? 0.02 : -0.05, bars: 0.55, grain: 0.3 }),
  tailUnder: plain(rgb(0x98846a), { bars: 0.4 }),
  fold: (u, v) => ({ c: mixRgb(rgb(0x7d6146), rgb(0x6d5641), u), grain: 0.5, bars: 0.45, spots: v < 0.7 ? -0.55 : 0 }),
  paint: (p) => {
    const under = ramp(0.52, 0.66, p.s);
    const head = ramp(5, 5.8, p.t);
    const c = mixRgb(rgb(0x7b5f45), rgb(0xcdbd9f), under * (1 - head * 0.5));
    return { c: mixRgb(c, rgb(0xb79d78), head * ramp(0.6, 0.85, p.s)), grain: 0.5, bars: under * (1 - head) * 0.75 + (1 - under) * 0.35, spots: (1 - under) * (1 - head) * -0.45, streaks: head * 0.3 };
  },
  extra: (k, body) => {
    for (let i = 0; i < 4; i++) {
      const p = body.at(6.5 + i * 0.33, 0, -0.006);
      k.spike(p, [0, p[1] + 0.045 - i * 0.006, p[2] - 0.045], 0.014, 'head', { c: rgb(0x6b5039), grain: 0.5 });
    }
    for (const s of [1, -1]) {
      for (let i = 0; i < 5; i++) {
        const p = body.at(5.1 + (i % 2) * 0.25, s * (0.9 + i * 0.2), -0.004);
        k.spike(p, [p[0] * 1.35, p[1] - 0.075, p[2] - 0.03], 0.019, 'neck', { c: rgb(0x1f1a18), gloss: 0.25 });
      }
    }
  },
});

const spruceTail: SheetPaint = (u) => ({ c: mixRgb(rgb(0x201d1b), rgb(0x8a5634), ramp(0.86, 1, u)), grain: 0.3 });
const spruce = grouse({
  wing: rgb(0x5c564d),
  feather: rgb(0x6b6359),
  tailW: 0.085,
  tail: spruceTail,
  tailUnder: spruceTail,
  fold: (u, v) => ({ c: mixRgb(rgb(0x5d564c), rgb(0x54483b), u), grain: 0.5, bars: 0.7, spots: v > 0.6 ? -0.4 : 0 }),
  paint: (p) => {
    const under = ramp(0.55, 0.64, p.s);
    // Male: black throat and breast framed in white scallops.
    const black = Math.min((p.s - 0.62) * 0.2, (p.t - 2.6) * 0.06);
    const edge = ramp(0.52, 0.6, p.s) * ramp(0.7, 0.62, p.s) * ramp(3, 3.8, p.t);
    const c = mixRgb(rgb(0x67635b), rgb(0x4a4640), under);
    return { c: mixRgb(c, rgb(0xb8b2a4), edge * 0.7), m: rgb(0x1a1817), d: black, grain: 0.45, bars: (1 - under) * 0.75, spots: p.t < 3 ? -under : 0 };
  },
  extra: (k, body) => {
    const e = body.find(0.272, 0.528, 6.5);
    for (const s of [1, -1]) k.patch(body, e.t, s * e.a, 0.012, { c: rgb(0xa8281f) }, { n: 6, lift: 0.004, stretch: 1.6 });
  },
});

/* ---------------------------------------------------------------- woodcock */

const woodcock: BirdSpec = {
  st: [
    [-0.27, 0.2, -0.26, 0.15, 0.035],
    [-0.19, 0.275, -0.18, 0.085, 0.1],
    [-0.06, 0.33, -0.04, 0.055, 0.138],
    [0.06, 0.36, 0.09, 0.09, 0.13],
    [0.13, 0.4, 0.17, 0.18, 0.1],
    [0.17, 0.44, 0.21, 0.25, 0.08],
    [0.23, 0.45, 0.25, 0.285, 0.07],
    [0.288, 0.41, 0.285, 0.305, 0.044],
    [0.318, 0.366, 0.306, 0.325, 0.018],
  ],
  neck: 4,
  head: 5,
  seg: 14,
  pitch: 20,
  body: [-0.02, 0.19],
  leg: { x: 0.05, top: [-0.01, 0.1], heel: [-0.03, 0.06], r: 0.01, tibia: 0.035, toe: 0.09, c: rgb(0xa98874), feather: rgb(0xb0825a) },
  bill: { from: [0.305, 0.345], to: [0.545, 0.262], h: 0.026, w: 0.014, upper: rgb(0x8d7159), lower: rgb(0xa98a70) },
  eye: { at: [0.205, 0.4], r: 0.0165, ring: rgb(0x9d8362) },
  tail: { base: [-0.25, 0.185], dir: 10, len: 0.13, w0: 0.035, w1: 0.06, shape: 0.2, top: (u) => ({ c: mixRgb(rgb(0x241d18), rgb(0xa9a294), ramp(0.8, 1, u)), grain: 0.3 }), under: plain(rgb(0x3a2e25)) },
  wing: { span: 0.66, chord: 0.36, kind: 'round', root: [0.02, 0.31], top: openTop(rgb(0x7a5e44), rgb(0x5b4a3b), { bars: 0.4 }), under: openUnder(rgb(0xa87850), rgb(0x84715d)) },
  fold: { t0: 3.6, t1: 0.3, back: [0.2, 0.06], belly: [0.58, 0.42], proj: 0.05, paint: (u, v) => ({ c: mixRgb(rgb(0x8a6a4b), rgb(0x7c5f44), u), grain: 0.5, bars: 0.75, spots: v < 0.4 ? 0.5 : 0 }) },
  paint: (p) => {
    const under = ramp(0.5, 0.62, p.s);
    // Dead-leaf back with silvery lines; black bars across the hind crown; plain orange-buff underside.
    const c = mixRgb(rgb(0x6c543d), rgb(0xb4825a), under);
    const grey = p.t < 4.4 ? ramp(0.1, 0.03, Math.abs(p.s - 0.215)) : 0;
    const crown = p.t > 4.7 && p.t < 6.6 && p.s < 0.24 ? Math.sin((p.t - 4.7) * Math.PI * 1.6) * 0.03 : -0.05;
    return { c: mixRgb(c, rgb(0x9a9486), grey * 0.85), m: rgb(0x1d1613), d: crown, grain: 0.45, bars: (1 - under) * (p.t < 4.4 ? 0.7 : 0.1), spots: p.t < 4.2 ? (1 - under) * 0.7 : 0 };
  },
  tile: 0.3,
};

/* ---------------------------------------------------------------- wild turkey */

const turkeyBronze = rgb(0x47382a);
const turkey: BirdSpec = {
  st: [
    [-0.26, 0.345, -0.255, 0.295, 0.03],
    [-0.15, 0.425, -0.14, 0.232, 0.09],
    [-0.03, 0.472, -0.01, 0.2, 0.12],
    [0.08, 0.472, 0.105, 0.225, 0.11],
    [0.145, 0.5, 0.18, 0.315, 0.068],
    [0.175, 0.56, 0.205, 0.44, 0.035],
    [0.19, 0.64, 0.216, 0.57, 0.02],
    [0.207, 0.7, 0.232, 0.637, 0.0195],
    [0.236, 0.718, 0.25, 0.653, 0.021],
    [0.263, 0.702, 0.264, 0.668, 0.012],
  ],
  neck: 5,
  head: 7,
  pitch: 30,
  body: [-0.02, 0.33],
  leg: { x: 0.05, top: [-0.01, 0.25], heel: [-0.035, 0.145], r: 0.009, tibia: 0.042, toe: 0.07, c: rgb(0x94685a), feather: rgb(0x3e3228) },
  bill: { from: [0.26, 0.685], to: [0.295, 0.668], h: 0.018, w: 0.01, hook: 0.006, upper: rgb(0x9c8a68) },
  eye: { at: [0.244, 0.692], r: 0.0045 },
  tail: { base: [-0.19, 0.345], dir: 24, len: 0.32, w0: 0.045, w1: 0.08, shape: 0.12, rows: 2, top: (u) => ({ c: mixRgb(rgb(0x5d4431), rgb(0x93653f), ramp(0.8, 1, u)), bars: 0.7, grain: 0.3 }), under: plain(rgb(0x5a4534), { bars: 0.5 }) },
  wing: { span: 0.62, chord: 0.38, kind: 'round', root: [0.02, 0.43], top: openTop(turkeyBronze, rgb(0x5a5147), { bars: 0.4 }), under: openUnder(rgb(0x5d5348), rgb(0x857b6e), { bars: 0.9 }) },
  fold: {
    t0: 3.6,
    t1: 0.3,
    back: [0.18, 0.08],
    belly: [0.62, 0.5],
    proj: 0.03,
    // Barred black-and-white primaries under coppery secondaries.
    paint: (u, v) => ({ c: mixRgb(rgb(0x4f3c2a), rgb(0x8d867a), ramp(0.55, 0.8, u) * ramp(0.4, 0.7, v)), grain: 0.4, gloss: 0.35, bars: ramp(0.5, 0.8, u) * 0.9 + 0.15 }),
  },
  paint: ({ t, s }) => {
    const bronze = mixRgb(turkeyBronze, rgb(0x5e4329), ramp(0.2, 0.6, s));
    const skin = mixRgb(rgb(0x93433b), rgb(0x7d8c98), ramp(6.4, 7.4, t));
    const bare = ramp(5.1, 5.7, t);
    return { c: mixRgb(bronze, mixRgb(skin, rgb(0x9a4038), ramp(0.7, 0.95, s) * 0.7), bare), gloss: 0.32 * (1 - bare) + bare * 0.2, grain: 0.35, bars: (1 - bare) * 0.5 };
  },
  extra: (k, body) => {
    // Snood, wattles and the hair-like breast beard of a tom.
    k.spike([0, 0.712, 0.258], [0.008, 0.655, 0.278], 0.006, 'head', { c: rgb(0x9a4038), gloss: 0.2 });
    for (let i = 0; i < 3; i++) {
      const p = body.at(5.6 + i * 0.5, Math.PI, -0.004);
      k.spike(p, [0, p[1] - 0.03, p[2] + 0.004], 0.011, i > 1 ? 'head' : 'neck', { c: rgb(0x963a33), gloss: 0.25 }, 0.006);
    }
    k.spike(body.at(3.7, Math.PI, -0.03), [0, 0.13, 0.175], 0.012, 'body', { c: rgb(0x191513) });
  },
};

export const LARGE_BIRDS: Record<string, AnimalModel> = {
  common_raven: bird(raven, { pitch: 28, hz: 3.4, amp: 0.7, glide: 0.6, forage: [0.5, 0.5, 0.4] }, 0.5),
  broad_winged_hawk: bird(hawk, { pitch: 62, hz: 3.6, amp: 0.6, glide: 1, forage: [0.5, 0.4, 0.4], still: true }, 0.4),
  barred_owl: bird(owl, { pitch: 74, hz: 2.6, amp: 0.75, glide: 0.45, forage: [0.3, 0, 0.35], still: true }, 0.35),
  pileated_woodpecker: bird(pileated, { pitch: 80, hz: 4.2, amp: 0.85, glide: 0.4, forage: [0, 0, 0], clings: true }, 0.4),
  yellow_bellied_sapsucker: bird(sapsucker, { pitch: 80, hz: 7.5, amp: 0.85, glide: 0.45, forage: [0, 0, 0], clings: true }, 0.4),
  belted_kingfisher: bird(kingfisher, { pitch: 48, hz: 5.5, amp: 0.8, glide: 0.3, forage: [0.3, 0.3, 0.35], still: true, tail: 'flick' }, 0.4),
  great_blue_heron: bird(heron, { pitch: 34, hz: 2.1, amp: 0.55, glide: 0.1, forage: [0.35, 2.0, -1.35], neckBones: 5, trailLegs: true, still: true }, 0.42),
  wood_duck: bird(duck, { pitch: 6, hz: 7.5, amp: 0.75, forage: [0.35, 0.7, 0.5], draft: 0.105, tail: 'flick' }, 0.35),
  ruffed_grouse: bird(ruffed, { pitch: 24, hz: 9, amp: 0.8, glide: 0.35, forage: [0.45, 0.65, 0.4] }, 0.4),
  spruce_grouse: bird(spruce, { pitch: 24, hz: 9, amp: 0.8, glide: 0.35, forage: [0.45, 0.65, 0.4] }, 0.4),
  american_woodcock: bird(woodcock, { pitch: 20, hz: 10, amp: 0.8, forage: [0.4, 0.2, 0.25] }, 0.35),
  wild_turkey: bird(turkey, { pitch: 30, hz: 4.6, amp: 0.7, glide: 0.4, forage: [0.5, 1.6, -0.75] }, 0.55),
};
