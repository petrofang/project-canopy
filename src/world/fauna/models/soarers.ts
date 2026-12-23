import { bird, openTop, openUnder, plain, foldPaint } from './birdKit';
import { mixRgb, ramp, rgb, type Paint } from './MeshKit';
import { posed, twoTone } from './posed';
import type { AnimalModel } from './Rig';

/** Big birds known first by their shape against the sky: wing outline, how the wings are held, and the tail. */

const WHITE = rgb(0xe9e6dd);

/** Rounded-off leading edge that comes to full width by `full` of the span. */
const swell = (u: number, full: number): number => Math.sin(Math.min(1, u / full) * Math.PI * 0.5);

/* ---------------------------------------------------------------- American crow */

const crowBlack = rgb(0x1a1a1e);
const crow = posed({
  // Slimmer and flatter-headed than a raven, with a smooth throat and a plain, straight bill.
  start: [-0.19, 0.245],
  steps: [
    [0, 26, 0.026, 0.028, 0.032],
    [0.075, 26, 0.06, 0.07, 0.066],
    [0.105, 28, 0.088, 0.1, 0.092],
    [0.11, 31, 0.09, 0.106, 0.092],
    [0.085, 38, 0.072, 0.084, 0.072],
    [0.055, 40, 0.056, 0.06, 0.055],
    [0.045, 28, 0.05, 0.05, 0.05],
    [0.042, 12, 0.044, 0.042, 0.043],
    [0.032, 2, 0.03, 0.028, 0.027],
    [0.016, -2, 0.017, 0.016, 0.015],
  ],
  neck: 4,
  head: 6,
  rings: [1, 1, 1, 1, 1, 1, 1, 1, 1],
  leg: { x: 0.05, top: [-0.01, 0.222], heel: [-0.045, 0.128], r: 0.0095, tibia: 0.038, toe: 0.075, c: rgb(0x18181a), feather: crowBlack },
  bill: { len: 0.1, h: 0.034, w: 0.019, tilt: -5, hook: 0.006, upper: rgb(0x151518) },
  eye: { t: 7.1, up: 0.1, r: 0.0098, c: { c: rgb(0x24160f), gloss: 0.95 } },
  tail: { dir: 22, len: 0.36, w0: 0.03, w1: 0.082, shape: 0.08, n: 6, fan: true, top: plain(crowBlack, { gloss: 0.4, streaks: 0.25 }), under: plain(rgb(0x1c1c1f), { gloss: 0.2 }) },
  wing: {
    span: 0.99,
    hand: [0.2, 0.17],
    chord: 0.37,
    kind: 'broad',
    // Broad all along with a blunt tip: no bend at the wrist, no pinch at the base.
    outline: (u) => [0.27 + 0.32 * swell(u, 0.5) - 0.56 * u ** 3.4, -0.63 - 0.05 * Math.sin(u * Math.PI) + 0.26 * u ** 4],
    top: plain(crowBlack, { gloss: 0.36, streaks: 0.2 }),
    under: plain(rgb(0x202023), { gloss: 0.15 }),
  },
  fold: { t0: 3.7, t1: 0.1, back: [0.16, 0.05], belly: [0.62, 0.45], proj: 0.22, paint: (u) => ({ c: mixRgb(rgb(0x1b1d26), rgb(0x121216), u), gloss: 0.46, grain: 0.45, streaks: 0.3 }) },
  paint: (p) => ({ c: mixRgb(rgb(0x212430), crowBlack, ramp(0.2, 0.7, p.s)), gloss: 0.36, grain: 0.4 }),
});

/* ---------------------------------------------------------------- red-tailed hawk */

const hawkBrown = rgb(0x59402c);
const cream = rgb(0xe3d8c4);
const brick = rgb(0xb5502a);
const redtail = posed({
  start: [-0.2, 0.135],
  steps: [
    [0, 62, 0.034, 0.036, 0.04],
    [0.085, 62, 0.085, 0.09, 0.096],
    [0.11, 63, 0.122, 0.132, 0.14],
    [0.12, 65, 0.128, 0.145, 0.152],
    [0.105, 68, 0.11, 0.128, 0.132],
    [0.075, 68, 0.084, 0.094, 0.098],
    [0.055, 54, 0.078, 0.078, 0.082],
    [0.045, 26, 0.068, 0.064, 0.072],
    [0.042, 4, 0.05, 0.046, 0.05],
    [0.026, -4, 0.032, 0.03, 0.03],
    [0.01, -4, 0.016, 0.016, 0.013],
  ],
  neck: 5,
  head: 6,
  seg: 12,
  rings: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  leg: { x: 0.062, top: [-0.045, 0.2], heel: [-0.04, 0.085], r: 0.0125, tibia: 0.056, toe: 0.08, c: rgb(0xd0aa3c), feather: cream },
  bill: { len: 0.05, h: 0.036, w: 0.02, tilt: -6, hook: 0.026, upper: rgb(0x2a2a2e), lower: rgb(0x55534f) },
  eye: { t: 8.0, up: 0.26, r: 0.0122, c: { c: rgb(0x2c170b), gloss: 0.95 } },
  tail: {
    dir: 63,
    len: 0.36,
    w0: 0.045,
    w1: 0.092,
    shape: 0.12,
    n: 6,
    rows: 2,
    fan: true,
    top: (u) => ({ c: mixRgb(brick, rgb(0xd9b896), ramp(0.94, 1, u)), m: rgb(0x2a1a14), d: 0.012 - Math.abs(u - 0.9) * 0.4, grain: 0.3 }),
    under: (u) => ({ c: rgb(0xd3a68b), m: rgb(0x6d4634), d: 0.006 - Math.abs(u - 0.9) * 0.4, grain: 0.25 }),
  },
  wing: {
    span: 1.17,
    hand: [0.2, 0.145],
    chord: 0.47,
    kind: 'broad',
    // Bulging secondaries and a squared hand.
    outline: (u) => [0.26 + 0.3 * swell(u, 0.5) - 0.3 * u ** 4, -0.62 - 0.2 * Math.sin(Math.min(1, u * 1.25) * Math.PI) * (1 - u * 0.4) + 0.12 * u ** 4],
    top: openTop(hawkBrown, rgb(0x4c3829), { bars: 0.2 }),
    // Pale below with the dark bar along the front of the inner wing that no other hawk here shows.
    under: (u, v) => ({ c: mixRgb(rgb(0xdccbb0), rgb(0xd2c8b8), v), m: rgb(0x35231a), d: Math.max(Math.min((0.2 - v) * 0.4, (0.46 - u) * 0.5, (u - 0.02) * 0.5), (v - 0.93) * 0.3, (u - 0.95) * 0.4), bars: v > 0.5 ? 0.28 : 0.08, grain: 0.3 }),
  },
  fold: { t0: 4.2, t1: 0.1, back: [0.16, 0.05], belly: [0.58, 0.48], proj: 0.2, paint: (u, v) => ({ ...foldPaint(hawkBrown, rgb(0x3f2f24), rgb(0x8a6c50))(u, v, [0, 0, 0]), spots: u < 0.5 && v < 0.6 ? -0.45 : 0 }) },
  paint: twoTone(hawkBrown, cream, 0.5, 0.6, (p, base) => {
    const head = ramp(5.4, 6.2, p.t);
    const c = mixRgb(mixRgb(base.c, rgb(0x64452f), head * ramp(0.86, 0.7, p.s)), cream, ramp(5, 5.6, p.t) * ramp(0.86, 0.95, p.s) * 0.8);
    // Streaks crowded into a belt across a clean pale front.
    const belt = ramp(1.5, 2.1, p.t) * ramp(3.4, 2.8, p.t) * ramp(0.52, 0.6, p.s);
    return { ...base, c: mixRgb(c, rgb(0x54382a), belt * 0.45), streaks: belt * 1.6 + ramp(4, 5, p.t) * (1 - head) * ramp(0.6, 0.5, p.s) * 0.5 };
  }),
});

/* ---------------------------------------------------------------- bald eagle */

const eagleBrown = rgb(0x3f2f26);
const eagle = posed({
  start: [-0.19, 0.16],
  steps: [
    [0, 58, 0.03, 0.034, 0.038],
    [0.085, 58, 0.074, 0.084, 0.084],
    [0.11, 59, 0.108, 0.122, 0.124],
    [0.125, 61, 0.114, 0.132, 0.134],
    [0.11, 64, 0.1, 0.118, 0.118],
    [0.085, 62, 0.076, 0.086, 0.086],
    [0.065, 48, 0.066, 0.068, 0.068],
    [0.052, 22, 0.058, 0.058, 0.06],
    [0.05, 3, 0.047, 0.047, 0.048],
    [0.032, -4, 0.036, 0.036, 0.032],
    [0.012, -5, 0.022, 0.022, 0.017],
  ],
  neck: 5,
  head: 6,
  seg: 12,
  rings: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  leg: { x: 0.056, top: [-0.05, 0.245], heel: [-0.035, 0.07], r: 0.0135, tibia: 0.058, toe: 0.085, c: rgb(0xe0b02c), feather: eagleBrown },
  bill: { len: 0.082, h: 0.05, w: 0.026, tilt: -5, hook: 0.036, upper: rgb(0xe3b130), lower: rgb(0xd6a52c) },
  eye: { t: 8, up: 0.28, r: 0.0095, c: { c: rgb(0x8f7d3c), gloss: 0.9 } },
  tail: { dir: 60, len: 0.31, w0: 0.045, w1: 0.09, shape: 0.12, n: 6, fan: true, top: plain(WHITE), under: plain(WHITE) },
  wing: {
    span: 1.12,
    hand: [0.29, 0.11],
    chord: 0.37,
    kind: 'long',
    // A plank: both edges straight and parallel from body to fingers.
    outline: (u) => [0.28 + 0.24 * swell(u, 0.3) - 0.14 * u ** 5, -0.66 - 0.06 * Math.sin(u * Math.PI) + 0.06 * u ** 4],
    top: openTop(rgb(0x4a382d), rgb(0x2f2520), { streaks: 0.15 }),
    under: openUnder(eagleBrown, rgb(0x4d4139), { streaks: 0.15 }),
  },
  fold: { t0: 4.2, t1: 0.1, back: [0.16, 0.05], belly: [0.6, 0.5], proj: 0.2, paint: foldPaint(rgb(0x4a382d), rgb(0x2c231e), rgb(0x6f5a48)) },
  paint: (p) => {
    const brown: Paint = { c: mixRgb(rgb(0x47352a), rgb(0x382a22), ramp(0.3, 0.7, p.s)), grain: 0.5, streaks: 0.25 };
    return { ...brown, m: WHITE, d: Math.max((p.t - 4.55) * 0.05, (0.5 - p.t) * 0.06), streaks: p.t > 4.5 ? 0 : 0.25 };
  },
});

/* ---------------------------------------------------------------- turkey vulture */

const vultureBrown = rgb(0x2b2320);
const redSkin = rgb(0xb04440);
const vulture = posed({
  // Hunched, all shoulder, with a small bare head: "headless" from a distance.
  start: [-0.2, 0.195],
  steps: [
    [0, 44, 0.03, 0.032, 0.036],
    [0.085, 45, 0.072, 0.08, 0.082],
    [0.115, 48, 0.108, 0.114, 0.12],
    [0.12, 50, 0.114, 0.124, 0.126],
    [0.095, 50, 0.094, 0.104, 0.102],
    [0.05, 44, 0.064, 0.07, 0.066],
    [0.03, 30, 0.03, 0.033, 0.028],
    [0.04, 4, 0.031, 0.031, 0.028],
    [0.036, -8, 0.028, 0.027, 0.024],
    [0.02, -12, 0.019, 0.018, 0.015],
  ],
  neck: 5,
  head: 6,
  seg: 12,
  rings: [1, 1, 1, 1, 1, 1, 1, 1, 1],
  leg: { x: 0.05, top: [-0.03, 0.225], heel: [-0.045, 0.09], r: 0.0105, tibia: 0.042, toe: 0.075, c: rgb(0xb99a92), feather: vultureBrown },
  bill: { len: 0.045, h: 0.028, w: 0.017, tilt: -4, hook: 0.018, upper: rgb(0xe0d8c4) },
  eye: { t: 7.6, up: 0.2, r: 0.0068, c: { c: rgb(0x33241c), gloss: 0.9 } },
  tail: { dir: 46, len: 0.38, w0: 0.036, w1: 0.07, shape: 0.12, n: 6, fan: true, top: plain(rgb(0x2f2724)), under: plain(rgb(0x5d5450)) },
  wing: {
    span: 1.23,
    hand: [0.27, 0.12],
    chord: 0.4,
    kind: 'long',
    outline: (u) => [0.27 + 0.26 * swell(u, 0.42) - 0.2 * u ** 4, -0.62 - 0.1 * Math.sin(u * Math.PI) + 0.08 * u ** 4],
    top: openTop(rgb(0x352a25), rgb(0x2a2320)),
    // Black in front, silver behind.
    under: (u, v) => ({ c: rgb(0xa9a29c), m: rgb(0x201a18), d: Math.max((0.44 - v) * 0.4, (0.04 - u) * 0.5), streaks: 0.25, grain: 0.3 }),
  },
  fold: { t0: 4.4, t1: 0, back: [0.15, 0.04], belly: [0.6, 0.5], proj: 0.3, paint: foldPaint(rgb(0x3a2e28), rgb(0x241d1a), rgb(0x5d4d42)) },
  paint: (p) => ({ c: mixRgb(rgb(0x322824), vultureBrown, p.s), m: redSkin, d: (p.t - 5.72) * 0.04, grain: 0.4, gloss: p.t > 5.5 ? 0.12 : 0.1 }),
});

/** Under-surfaces of soaring birds are seen lit from above through the feathers, so none are painted fully black. */
export const SOARERS: Record<string, AnimalModel> = {
  // Rows steadily; a glide lasts a second or two, never a soaring circle.
  american_crow: bird(crow, { pitch: 28, hz: 3.8, amp: 0.72, glide: 0.12, forage: [0.5, 0.45, 0.4], raise: [0.12, 0.02], fan: 0.1 }, 0.5),
  red_tailed_hawk: bird(redtail, { pitch: 63, hz: 3, amp: 0.55, glide: 1, forage: [0.5, 0.4, 0.4], still: true, raise: [0.17, 0.02], fan: 0.42 }, 0.4),
  bald_eagle: bird(eagle, { pitch: 59, hz: 2.4, amp: 0.45, glide: 1, forage: [0.5, 0.45, 0.4], still: true, raise: [0.03, 0], fan: 0.34 }, 0.4),
  turkey_vulture: bird(vulture, { pitch: 48, facePitch: 62, hz: 2.4, amp: 0.4, glide: 1, forage: [0.45, 0.7, 0.4], still: true, raise: [0.36, -0.03], fan: 0.1 }, 0.4),
};
