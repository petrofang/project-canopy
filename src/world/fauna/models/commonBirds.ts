import { mixRgb, ramp, rgb, type Paint, type SheetPaint } from './MeshKit';
import { bird, foldPaint, girth, INK, openTop, openUnder, plain, type BirdSpec } from './birdKit';
import { posed, twoTone } from './posed';
import type { AnimalModel } from './Rig';
import { motion, SONG, song, THRUSH } from './songbirds';

/** Birds of dooryards, old fields and wet edges. */

const WHITE = rgb(0xeae8e0);
const clear = -0.05;

/* ---------------------------------------------------------------- blue jay */

const jayBlue = rgb(0x3f6cae);
const jay: BirdSpec = {
  ...song({
    st: girth(SONG, 0.95, 0, 4),
    back: 0x5a7bb0,
    belly: 0xd3d2ce,
    wing: 0x3f6cae,
    flight: 0x2f5da4,
    tailTop: (u, v) => ({ c: rgb(0x2f62ad), m: WHITE, d: Math.min(u - 0.86, Math.abs(v - 0.5) - 0.2) * 0.4, bars: 0.62, grain: 0.3 }),
    tailUnder: 0xa9acb0,
    tailLen: 0.43,
    tailW: 0.062,
    shape: 0.12,
    bill: 0x1b1b1e,
    billLen: 0.085,
    billH: 0.038,
    leg: 0x1f2023,
    eyeR: 0.0125,
    span: 0.67,
    bars: [0.34],
    // Black ladder across blue, one broad white bar and white tips to the secondaries.
    fold: (u, v) => ({ c: mixRgb(jayBlue, rgb(0x2a58a2), u), m: WHITE, d: Math.abs(u - 0.34) < 0.02 && v > 0.25 ? 0.05 : u > 0.8 && u < 1.1 && v < 0.4 ? 0.02 : clear, bars: u > 0.38 ? 0.75 : 0.05, grain: 0.35 }),
    mark: (p, base) => {
      const face = ramp(5.2, 5.6, p.t) * ramp(0.36, 0.46, p.s);
      const crown = ramp(4.6, 5.2, p.t) * ramp(0.42, 0.34, p.s);
      const c = mixRgb(mixRgb(base.c, jayBlue, crown), WHITE, face);
      // Necklace from behind the crest, down the neck and round the throat; black lores.
      const collar = 0.026 - Math.abs(p.t - 5 + ramp(0.55, 0.9, p.s) * 0.5) * 0.05;
      const lores = p.t > 6.6 ? 0.02 - Math.hypot(p.z - 0.278, p.y - 0.485) : clear;
      return { ...base, c, m: INK, d: Math.max(p.s > 0.26 ? collar : clear, lores) };
    },
  }),
  extra: (k) =>
    void k.tube([[0, 0.5, 0.264, 0.022, 0.034], [0, 0.545, 0.215, 0.052, 0.046], [0, 0.594, 0.16, 0.038, 0.03], [0, 0.63, 0.115, 0.004, 0.004]], 'head', 7, 1, () => ({ c: rgb(0x4a74b6), grain: 0.5 })),
};

jay.wing.top = (u, v) => ({ c: rgb(0x3a69ae), m: WHITE, d: u < 0.55 && v > 0.9 ? 0.03 : clear, bars: v > 0.4 ? 0.6 : 0, grain: 0.3 });

/* ---------------------------------------------------------------- American robin */

const robin = song({
  st: THRUSH,
  back: 0x5b5751,
  belly: 0xb0481d,
  flight: 0x3a3836,
  tail: 0x2b2a2b,
  edge: 0x8a8580,
  bill: 0xd0a02e,
  lower: 0xd8aa3a,
  billLen: 0.08,
  billH: 0.03,
  leg: 0x54443a,
  legLen: 0.122,
  eyeR: 0.0135,
  eyeRing: 0xeae8e0,
  tailLen: 0.36,
  span: 0.7,
  split: [0.44, 0.54],
  pitch: 46,
  mark: (p, base) => {
    const head = ramp(4.35, 4.9, p.t);
    let c = mixRgb(base.c, rgb(0x29282a), head);
    // White from the legs back, and a white throat streaked with black.
    c = mixRgb(c, WHITE, ramp(1.9, 1.2, p.t) * ramp(0.55, 0.68, p.s));
    const throat = ramp(4.7, 5.1, p.t) * ramp(0.78, 0.88, p.s);
    return { ...base, c: mixRgb(c, WHITE, throat), streaks: throat * 1.2 };
  },
});

/* ---------------------------------------------------------------- American goldfinch */

/** The cock is lemon and black only from the April moult to September. */
function goldfinch(gold: boolean): BirdSpec {
  const wing = rgb(gold ? 0x18181a : 0x2f2b28);
  const bar = gold ? WHITE : rgb(0xc9b694);
  const spec = song({
    st: girth(SONG, 1.08, 0, 7),
    back: gold ? 0xe8c412 : 0x8b7d58,
    belly: gold ? 0xf0cf22 : 0xb5aa8e,
    tailTop: (u, v) => ({ c: wing, m: WHITE, d: Math.min(Math.abs(v - 0.5) - 0.24, 0.8 - u) * 0.3, grain: 0.3 }),
    tailUnder: 0xc4c2ba,
    tailLen: 0.31,
    tailW: 0.05,
    shape: -0.18,
    bill: gold ? 0xd88a4a : 0x5f5146,
    billLen: 0.07,
    billH: 0.05,
    leg: 0x9a7560,
    span: 0.775,
    bars: [0.2, 0.34],
    fold: (u, v) => ({ c: wing, m: bar, d: (Math.abs(u - 0.34) < 0.02 && v > 0.05) || (!gold && Math.abs(u - 0.2) < 0.02) ? 0.05 : u > 0.5 && Math.abs(v - 1 / 3) < 0.1 ? 0.008 : clear, grain: 0.3 }),
    mark: (p, base) => {
      const rump = ramp(1.5, 0.8, p.t);
      if (!gold) {
        const face = ramp(4.6, 5.4, p.t) * ramp(0.42, 0.6, p.s);
        return { ...base, c: mixRgb(mixRgb(base.c, rgb(0xc3a93e), face * 0.75), rgb(0xd0ccc0), rump * 0.7) };
      }
      const cap = Math.min(p.y - 0.502, (p.z - 0.185) * 0.7);
      return { ...base, c: mixRgb(base.c, WHITE, rump), m: INK, d: p.t > 5.2 ? cap : clear };
    },
  });
  spec.wing.top = (u, v) => ({ c: wing, m: bar, d: u < 0.62 && Math.abs(v - 0.5) < 0.1 ? 0.012 : clear, grain: 0.3 });
  spec.wing.under = openUnder(gold ? rgb(0xd9cf8e) : rgb(0xb9b19c), rgb(0x7b7974));
  return spec;
}
const gold = goldfinch(true);
const drab = goldfinch(false);

/* ---------------------------------------------------------------- red-winged blackbird */

const glossBlack = rgb(0x17171b);
const redwing = song({
  st: girth(girth(SONG, 0.95, 0, 4), 0.93, 5, 7),
  back: 0x17171b,
  belly: 0x161619,
  tailTop: plain(glossBlack, { gloss: 0.3, streaks: 0.2 }),
  tailUnder: 0x1c1c1f,
  tailLen: 0.38,
  tailW: 0.055,
  shape: 0.1,
  bill: 0x1c1c1e,
  billLen: 0.105,
  billH: 0.036,
  leg: 0x1f1e20,
  span: 0.73,
  bars: [0.34],
  // Scarlet shoulder with a buff-yellow lower border.
  fold: (u, v) => {
    const patch = v < 0.75 && u < 0.3;
    return { c: patch ? rgb(0xd01f12) : glossBlack, m: rgb(0xe6c36a), d: v < 0.75 && Math.abs(u - 0.34) < 0.02 ? 0.05 : clear, gloss: patch ? 0.05 : 0.35, grain: 0.35 };
  },
  mark: (_p, base) => ({ ...base, gloss: 0.32 }),
});
redwing.wing.top = (u, v) => ({ c: u < 0.38 && v < 0.35 ? rgb(0xd01f12) : glossBlack, m: rgb(0xe6c36a), d: u < 0.4 && Math.abs(v - 0.5) < 0.1 ? 0.012 : clear, gloss: 0.2, grain: 0.3 });
redwing.wing.under = plain(rgb(0x26262a));

/* ---------------------------------------------------------------- song sparrow */

const sparrow = song({
  st: girth(SONG, 1.02, 0, 4),
  back: 0x6d5238,
  belly: 0xd9d5c9,
  wing: 0x754f33,
  flight: 0x4e3a2b,
  edge: 0xa98d68,
  tail: 0x7a5033,
  tailLen: 0.42,
  tailW: 0.056,
  shape: 0.16,
  bill: 0x5d564f,
  lower: 0x8d847a,
  billLen: 0.058,
  billH: 0.04,
  leg: 0xb98f78,
  span: 0.655,
  mark: (p, base) => {
    const head = ramp(4.6, 5.1, p.t);
    const grey = rgb(0x8b887f);
    let c = mixRgb(base.c, grey, head * ramp(0.24, 0.3, p.s) * ramp(0.72, 0.62, p.s));
    c = mixRgb(c, WHITE, head * ramp(0.8, 0.88, p.s));
    // Rusty crown with a grey middle line, a line behind the eye and a broad moustache.
    const crown = 0.03 - Math.abs(p.s - 0.143) * 0.42;
    const eyeline = p.t < 6.4 ? 0.022 - Math.abs(p.s - 0.43) * 0.4 : clear;
    const malar = p.t < 7.3 ? 0.016 - Math.abs(p.s - 0.714) * 0.3 : clear;
    // The streaks run together into a stickpin in the middle of the breast.
    const pin = Math.min(0.026 - Math.abs(p.t - 4) * 0.05, (p.s - 0.9) * 0.3);
    const breast = ramp(0.52, 0.6, p.s) * ramp(5, 4.5, p.t) * ramp(0.9, 1.9, p.t) * (1 - 0.55 * ramp(0.86, 1, p.s) * ramp(2.6, 1.8, p.t));
    return { ...base, c, m: rgb(0x5a3521), d: head > 0.5 ? Math.max(crown, eyeline, malar) : pin, streaks: Math.max(breast * 1.35, ramp(0.44, 0.3, p.s) * ramp(4.8, 4.2, p.t) * 0.85) };
  },
});

/* ---------------------------------------------------------------- mourning dove */

const doveFawn = rgb(0x8f7f6f);
const dove = posed({
  start: [-0.155, 0.127],
  steps: [
    [0, 26, 0.022, 0.024, 0.026],
    [0.08, 27, 0.058, 0.07, 0.066],
    [0.1, 30, 0.086, 0.106, 0.096],
    [0.11, 38, 0.088, 0.12, 0.102],
    [0.075, 54, 0.066, 0.092, 0.078],
    [0.055, 64, 0.043, 0.05, 0.046],
    [0.042, 44, 0.04, 0.041, 0.04],
    [0.036, 12, 0.039, 0.036, 0.038],
    [0.028, -2, 0.027, 0.023, 0.025],
    [0.012, -6, 0.011, 0.011, 0.01],
  ],
  neck: 4,
  head: 6,
  seg: 12,
  rings: [1, 1, 1, 1, 1, 1, 1, 1, 1],
  leg: { x: 0.036, top: [-0.02, 0.1], heel: [-0.03, 0.06], r: 0.0085, tibia: 0.032, toe: 0.055, c: rgb(0xb04a4a), feather: rgb(0xb79f8d) },
  bill: { len: 0.05, h: 0.018, w: 0.011, tilt: -6, upper: rgb(0x26242a) },
  eye: { t: 7.05, up: 0.18, r: 0.0085, ring: rgb(0x7fa3b4) },
  tail: { dir: 24, len: 0.5, w0: 0.03, w1: 0.075, shape: 0.62, n: 6, fan: true, top: (u, v) => ({ c: rgb(0x85776a), m: WHITE, d: Math.min(u - 0.72, Math.abs(v - 0.5) - 0.12) * 0.3, grain: 0.3 }), under: (u) => ({ c: mixRgb(rgb(0x5b524c), WHITE, ramp(0.5, 0.9, u)), grain: 0.3 }) },
  wing: { span: 0.63, chord: 0.27, kind: 'point', top: openTop(doveFawn, rgb(0x5d5650)), under: openUnder(rgb(0x9fa0a2), rgb(0x8c8a88)) },
  fold: { t0: 3.7, t1: 0.1, back: [0.18, 0.05], belly: [0.62, 0.46], proj: 0.1, paint: (u) => ({ c: mixRgb(rgb(0x94836f), rgb(0x5f564d), ramp(0.6, 1.2, u)), grain: 0.3 }) },
  paint: twoTone(doveFawn, rgb(0xbd9f8c), 0.42, 0.62, (p, base) => ({ ...base, c: mixRgb(base.c, rgb(0xb99580), ramp(4, 5, p.t) * 0.7) })),
  extra: (k, body) => {
    for (const s of [1, -1]) {
      k.patch(body, 6.55, s * 1.75, 0.009, { c: INK }, { n: 5, lift: 0.002, stretch: 1.4 });
      // Black drops on the wing.
      for (const [t, a] of [[2.6, 0.95], [2.0, 1.15], [2.05, 0.75], [1.45, 0.95], [1.3, 0.62]]) k.patch(body, t, s * a, 0.0115, { c: INK }, { n: 6, lift: 0.021, stretch: 1.4 });
    }
  },
});

/* ---------------------------------------------------------------- ruby-throated hummingbird */

const emerald = rgb(0x2f7a3c);
const hummer = posed({
  start: [-0.105, -0.012],
  steps: [
    [0, 50, 0.018, 0.02, 0.02],
    [0.065, 50, 0.05, 0.058, 0.054],
    [0.08, 51, 0.072, 0.09, 0.082],
    [0.075, 53, 0.074, 0.09, 0.083],
    [0.055, 58, 0.06, 0.068, 0.065],
    [0.045, 48, 0.055, 0.058, 0.057],
    [0.045, 18, 0.056, 0.052, 0.056],
    [0.035, 4, 0.036, 0.032, 0.034],
    [0.02, 2, 0.013, 0.013, 0.012],
  ],
  neck: 4,
  head: 5,
  seg: 12,
  rings: [1, 1, 1, 1, 2, 1, 1, 1],
  leg: { x: 0.02, top: [-0.01, 0.045], heel: [-0.012, 0.022], r: 0.005, tibia: 0.014, toe: 0.03, c: rgb(0x1c1b1c), feather: rgb(0xb9bab0) },
  bill: { len: 0.215, h: 0.014, w: 0.009, tilt: 2, upper: rgb(0x151417) },
  eye: { t: 6.35, up: 0.1, r: 0.0125 },
  tail: { dir: 52, len: 0.29, w0: 0.022, w1: 0.062, shape: -0.24, n: 4, top: plain(rgb(0x23262e), { gloss: 0.2 }), under: plain(rgb(0x25262b)) },
  wing: {
    span: 0.545,
    chord: 0.17,
    kind: 'point',
    outline: (u) => [0.42 + 0.16 * Math.sin(u * Math.PI * 0.6) - 0.5 * u ** 4, -0.55 + 0.12 * u + 0.1 * u ** 5],
    top: plain(rgb(0x3b3836)),
    under: plain(rgb(0x4a4744)),
  },
  fold: { t0: 3.6, t1: 0.1, back: [0.24, 0.16], belly: [0.5, 0.36], proj: 0.17, paint: foldPaint(emerald, rgb(0x2b2928), rgb(0x3f3c39)) },
  paint: twoTone(emerald, rgb(0xd6d5cc), 0.6, 0.72, (p, base) => {
    const green = p.s < 0.66 ? 0.5 : 0.1;
    // The gorget flames only when the light strikes it square; a thin velvet-black chin above.
    const gorget = Math.min((p.s - 0.5) * 0.12, (p.t - 3.7) * 0.04, (7.4 - p.t) * 0.04);
    return { ...base, c: mixRgb(base.c, emerald, ramp(3.4, 2.8, p.t) * ramp(0.9, 0.74, p.s) * 0.35), m: rgb(0xb8102a), d: gorget, gloss: gorget > 0 ? 0.55 : green } satisfies Paint;
  }),
});

const sheen: SheetPaint = openTop(emerald, rgb(0x2b2928));
hummer.wing.top = (u, v, p) => (u < 0.12 ? sheen(u, v, p) : { c: rgb(0x3b3836), grain: 0.2 });

export const COMMON_BIRDS: Record<string, AnimalModel> = {
  blue_jay: bird(jay, motion({ hz: 6.5, glide: 0.35 })),
  american_robin: bird(robin, motion({ pitch: 46, hz: 9, glide: 0.15 }), 0.55),
  american_goldfinch: { ...bird(gold, motion({ hz: 16, glide: 0.45 })), build: (cm, look) => bird(look === 'drab' ? drab : gold, motion()).build(cm, look), variant: (season) => (season === 'spring' || season === 'summer' ? 'gold' : 'drab') },
  red_winged_blackbird: bird(redwing, motion({ hz: 9, glide: 0.3, hop: false }), 0.5),
  song_sparrow: bird(sparrow, motion({ hz: 14, tail: 'pump' })),
  mourning_dove: bird(dove, { pitch: 30, hz: 7, amp: 0.95, glide: 0.1, forage: [0.4, 0.7, 0.35], fan: 0.3, raise: [0.12, 0] }, 0.35),
  // It never lies level in the air: the body hangs while the wings scull.
  ruby_throated_hummingbird: bird(hummer, { pitch: 8, facePitch: 4, hz: 21, amp: 1.15, forage: [0.1, 0.1, 0.1], raise: [0.15, 0] }, 0.3),
};
