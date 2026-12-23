import { bird, INK, openTop, openUnder, plain, type BirdSpec } from './birdKit';
import { mixRgb, ramp, rgb } from './MeshKit';
import { posed } from './posed';
import type { AnimalModel } from './Rig';

/** Mallard, Canada goose and common loon, drawn afloat. */

const WHITE = rgb(0xe8e5dc);
const clear = -0.05;

/* ---------------------------------------------------------------- mallard drake */

const bottle = rgb(0x0e5a3a);
const grey = rgb(0xa9a7a1);
const mallard: BirdSpec = posed({
  start: [-0.31, 0.165],
  steps: [
    [0, 12, 0.034, 0.036, 0.045],
    [0.085, 7, 0.07, 0.08, 0.105],
    [0.155, 2, 0.092, 0.108, 0.146],
    [0.155, 0, 0.094, 0.11, 0.148],
    [0.115, 10, 0.086, 0.098, 0.116],
    [0.075, 48, 0.062, 0.076, 0.072],
    [0.075, 76, 0.045, 0.05, 0.046],
    [0.075, 58, 0.05, 0.05, 0.049],
    [0.056, 14, 0.052, 0.048, 0.053],
    [0.045, -8, 0.045, 0.036, 0.042],
    [0.028, -14, 0.027, 0.022, 0.026],
  ],
  neck: 5,
  head: 7,
  seg: 12,
  rings: [1, 1, 1, 1, 1, 2, 1, 1, 1, 1],
  pitch: 3,
  leg: { x: 0.06, top: [-0.06, 0.08], heel: [-0.075, 0.045], r: 0.01, tibia: 0.035, toe: 0.085, c: rgb(0xd0702c), feather: grey },
  // Long, flat and as broad at the tip as at the base.
  bill: { len: 0.098, h: 0.03, w: 0.04, tilt: 0, upper: rgb(0xc9b534), lower: rgb(0xb09a34) },
  eye: { t: 8.35, up: 0.2, r: 0.0098 },
  tail: { dir: 2, len: 0.17, w0: 0.045, w1: 0.05, shape: 0.35, top: plain(WHITE), under: plain(rgb(0xd5d2ca)) },
  wing: {
    span: 0.745,
    chord: 0.31,
    kind: 'point',
    // Blue speculum between two white bars.
    top: (u, v) => ({ c: v > 0.6 && u < 0.5 ? rgb(0x2b4f9c) : mixRgb(rgb(0x8a857d), rgb(0x5f5a54), u), m: WHITE, d: u < 0.52 ? 0.012 - Math.abs(v - 0.52) * 0.35 : clear, gloss: v > 0.6 && u < 0.5 ? 0.4 : 0.1, grain: 0.3 }),
    under: openUnder(WHITE, rgb(0xb3afa8)),
  },
  fold: { t0: 4.1, t1: 0.35, back: [0.1, 0.05], belly: [0.46, 0.34], proj: 0.02, paint: (u, v) => ({ c: mixRgb(rgb(0x9a948a), rgb(0x6a625a), ramp(0.3, 0.9, u)), m: rgb(0x2b4f9c), d: Math.abs(u - 0.66) < 0.03 && v > 0.6 ? 0.03 : clear, grain: 0.35 }) },
  paint: ({ t, s }) => {
    // The white ring sits low, where the green stops.
    const ring = 0.013 - Math.abs(t - 5.5) * 0.062;
    if (t > 5.4) return { c: bottle, m: WHITE, d: ring, gloss: 0.5, grain: 0.3 };
    let c = mixRgb(rgb(0x8f8a81), grey, ramp(0.25, 0.45, s));
    c = mixRgb(c, rgb(0x54301f), ramp(3.45, 3.95, t));
    // Black stern against the white tail.
    c = mixRgb(c, INK, ramp(1.35, 0.95, t));
    return { c, m: WHITE, d: ring, grain: 0.35, bars: t < 3.4 && t > 1.2 && s > 0.3 ? 0.14 : 0 };
  },
  extra: (k) => {
    // Two curls of the tail coverts.
    for (const s of [1, -1]) k.tube([[s * 0.015, 0.19, -0.285, 0.012, 0.012], [s * 0.015, 0.208, -0.325, 0.01, 0.01], [s * 0.015, 0.23, -0.322, 0.007, 0.008], [s * 0.015, 0.228, -0.3, 0.002, 0.002]], 'tail', 4, 1, () => ({ c: INK, gloss: 0.3 }));
  },
});

/* ---------------------------------------------------------------- Canada goose */

const gooseBrown = rgb(0x7b6b59);
const goose: BirdSpec = posed({
  start: [-0.34, 0.15],
  steps: [
    [0, 12, 0.03, 0.03, 0.04],
    [0.08, 8, 0.062, 0.07, 0.095],
    [0.14, 2, 0.086, 0.1, 0.13],
    [0.15, 0, 0.088, 0.104, 0.132],
    [0.11, 12, 0.076, 0.094, 0.104],
    [0.07, 52, 0.042, 0.06, 0.05],
    [0.075, 82, 0.0265, 0.031, 0.028],
    [0.085, 92, 0.0225, 0.0225, 0.0225],
    [0.075, 78, 0.0245, 0.0245, 0.0245],
    [0.042, 26, 0.03, 0.0265, 0.0275],
    [0.032, -4, 0.0265, 0.0225, 0.0235],
    [0.018, -10, 0.018, 0.0155, 0.016],
  ],
  neck: 5,
  head: 9,
  longNeck: true,
  seg: 12,
  rings: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  pitch: 3,
  leg: { x: 0.052, top: [-0.05, 0.08], heel: [-0.065, 0.045], r: 0.009, tibia: 0.032, toe: 0.075, c: rgb(0x1f1e1f), feather: rgb(0xb7ab98) },
  bill: { len: 0.055, h: 0.024, w: 0.021, tilt: -2, upper: rgb(0x171719) },
  eye: { t: 9.85, up: 0.16, r: 0.0055 },
  tail: { dir: 4, len: 0.15, w0: 0.04, w1: 0.055, shape: 0.15, top: (u) => ({ c: INK, m: WHITE, d: (0.3 - u) * 0.2 }), under: plain(rgb(0x2a2827)) },
  wing: {
    span: 0.8,
    chord: 0.29,
    kind: 'point',
    outline: (u) => [0.28 + 0.34 * Math.sin(Math.min(1, u * 2) * Math.PI * 0.5) - 0.78 * u ** 3.4, -0.64 + 0.04 * u + 0.1 * u ** 4],
    top: openTop(gooseBrown, rgb(0x4d443b)),
    under: openUnder(rgb(0x857a6c), rgb(0x6d665e)),
  },
  fold: { t0: 4.2, t1: 0.3, back: [0.1, 0.04], belly: [0.52, 0.4], proj: 0.03, paint: (u, v) => ({ c: mixRgb(gooseBrown, rgb(0x4f463d), ramp(0.5, 1.1, u)), m: rgb(0xb3a48e), d: v > 0.05 && v < 0.95 && Math.abs(u - 0.42) < 0.03 ? 0.008 : clear, bars: -0.22, grain: 0.35 }) },
  paint: ({ t, s }) => {
    if (t > 5.35) {
      // Black stocking with a white chinstrap up each cheek.
      const strap = Math.min(0.02 - Math.abs(t - 9.1) * 0.03, (s - 0.42) * 0.12);
      return { c: rgb(0x1b1a1b), m: WHITE, d: t > 8 ? strap : clear, gloss: 0.12, grain: 0.3 };
    }
    let c = mixRgb(gooseBrown, rgb(0xa39581), ramp(0.35, 0.7, s));
    c = mixRgb(c, rgb(0xcabfaa), ramp(3.5, 4.6, t) * ramp(0.4, 0.6, s));
    c = mixRgb(c, WHITE, ramp(1.5, 0.9, t) * ramp(0.35, 0.55, s));
    return { c, m: rgb(0x1b1a1b), d: (t - 5.1) * 0.05, grain: 0.35, bars: t > 1.4 && t < 4 && s > 0.35 ? -0.3 : 0 };
  },
});

/* ---------------------------------------------------------------- common loon */

const loonBlack = rgb(0x16181c);
const loon: BirdSpec = posed({
  // Long and low, back almost awash, dagger held level.
  start: [-0.34, 0.12],
  steps: [
    [0, 4, 0.03, 0.03, 0.04],
    [0.09, 3, 0.062, 0.07, 0.095],
    [0.17, 1, 0.08, 0.1, 0.132],
    [0.17, 0, 0.08, 0.102, 0.13],
    [0.12, 8, 0.07, 0.092, 0.1],
    [0.07, 48, 0.048, 0.064, 0.06],
    [0.06, 78, 0.037, 0.043, 0.039],
    [0.055, 58, 0.04, 0.042, 0.039],
    [0.046, 14, 0.043, 0.039, 0.04],
    [0.044, 0, 0.037, 0.034, 0.033],
    [0.028, -2, 0.022, 0.022, 0.018],
  ],
  neck: 5,
  head: 7,
  seg: 12,
  rings: [1, 1, 1, 1, 1, 2, 1, 1, 1, 1],
  pitch: 2,
  leg: { x: 0.05, top: [-0.05, 0.07], heel: [-0.025, 0.04], r: 0.011, tibia: 0.026, toe: 0.095, c: rgb(0x33363a), feather: rgb(0x26282b) },
  bill: { len: 0.1, h: 0.03, w: 0.016, tilt: 0, upper: rgb(0x151618) },
  eye: { t: 8.7, up: 0.18, r: 0.0088, c: { c: rgb(0x8c1512), gloss: 0.95 } },
  tail: { dir: 6, len: 0.07, w0: 0.04, w1: 0.045, shape: 0.2, top: plain(loonBlack), under: plain(rgb(0x2a2c2e)) },
  wing: {
    span: 0.8,
    chord: 0.19,
    kind: 'point',
    outline: (u) => [0.36 + 0.34 * Math.sin(Math.min(1, u * 1.9) * Math.PI * 0.5) - 0.95 * u ** 3, -0.56 + 0.08 * u - 0.1 * u ** 4],
    top: (u, v) => ({ c: rgb(0x212429), spots: u < 0.5 && v < 0.5 ? -0.8 : 0, grain: 0.3 }),
    under: openUnder(rgb(0xe3e1da), rgb(0x9da0a2)),
  },
  fold: { t0: 4.3, t1: 0.3, back: [0.12, 0.04], belly: [0.44, 0.34], proj: 0.01, paint: (u) => ({ c: loonBlack, spots: u < 0.7 ? -1.25 : -0.4, grain: 0.25, gloss: 0.2 }) },
  paint: ({ t, s }) => {
    if (t > 5.45) {
      // Barred white necklace on a green-black neck.
      const collar = Math.min(0.02 - Math.abs(t - 6) * 0.06, (s - 0.22) * 0.12);
      return { c: rgb(0x10191a), m: WHITE, d: collar, bars: 0, gloss: 0.4, grain: 0.25 };
    }
    return { c: loonBlack, m: WHITE, d: Math.max((s - 0.58 + ramp(3.6, 4.6, t) * 0.06) * 0.2, t > 4.5 ? (s - 0.5) * 0.2 : clear), spots: t > 0.8 && t < 4.4 && s < 0.5 ? -1.25 : 0, streaks: t > 4.2 && s > 0.45 && s < 0.75 ? 0.8 : 0, gloss: 0.2, grain: 0.25 };
  },
});

export const WATERFOWL: Record<string, AnimalModel> = {
  mallard: bird(mallard, { pitch: 3, hz: 7, amp: 0.75, forage: [0.35, 0.7, 0.5], draft: 0.1, tail: 'flick', stretch: [0.62, -0.5] }, 0.35),
  canada_goose: bird(goose, { pitch: 3, hz: 3.6, amp: 0.6, forage: [0.15, 1.7, -0.9], neckBones: 4, draft: 0.075, stretch: [1.6, -1.62], raise: [0.08, 0] }, 0.4),
  // Neck and bill sag below the line of the back; the feet trail behind like a second tail.
  common_loon: bird(loon, { pitch: 2, hz: 4.4, amp: 0.5, forage: [0.1, 0.4, 0.3], draft: 0.09, stretch: [0.98, -0.78], trailLegs: true, trail: 0.27, raise: [0.05, 0] }, 0.35),
};
