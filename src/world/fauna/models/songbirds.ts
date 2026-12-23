import { mixRgb, ramp, rgb, shade, type Paint, type SheetPaint, type Station } from './MeshKit';
import { bird, foldPaint, girth, INK, openTop, openUnder, plain, type BirdMotion, type BirdSpec } from './birdKit';
import type { AnimalModel } from './Rig';

export const SONG: Station[] = [
  [-0.27, 0.202, -0.25, 0.164, 0.022],
  [-0.17, 0.282, -0.15, 0.126, 0.07],
  [-0.06, 0.37, -0.005, 0.096, 0.108],
  [0.028, 0.438, 0.13, 0.142, 0.116],
  [0.078, 0.484, 0.204, 0.258, 0.1],
  [0.112, 0.531, 0.222, 0.347, 0.092],
  [0.187, 0.568, 0.258, 0.382, 0.09],
  [0.257, 0.539, 0.287, 0.401, 0.063],
  [0.292, 0.482, 0.297, 0.431, 0.022],
];

export const THRUSH: Station[] = [
  [-0.225, 0.208, -0.205, 0.17, 0.022],
  [-0.145, 0.298, -0.12, 0.148, 0.063],
  [-0.055, 0.388, 0.005, 0.128, 0.098],
  [0.03, 0.463, 0.13, 0.184, 0.107],
  [0.083, 0.519, 0.192, 0.3, 0.087],
  [0.117, 0.564, 0.202, 0.386, 0.076],
  [0.18, 0.602, 0.234, 0.424, 0.074],
  [0.246, 0.575, 0.263, 0.443, 0.052],
  [0.283, 0.518, 0.278, 0.473, 0.02],
];

const WHITE = rgb(0xe2dfd6);
const BAR_ROWS = [0, 0.1, 0.2, 0.27, 0.34, 0.41, 0.6, 0.85, 1] as const;

export interface SongOpts {
  st?: readonly Station[];
  back: number;
  belly: number;
  /** Paints over the default back-to-belly gradient. */
  mark?: (p: { t: number; s: number; y: number; z: number }, base: Paint) => Paint;
  wing?: number;
  flight?: number;
  edge?: number;
  bars?: readonly number[];
  fold?: SheetPaint;
  tail?: number;
  tailTop?: SheetPaint;
  tailUnder?: number;
  tailLen?: number;
  tailDir?: number;
  tailW?: number;
  shape?: number;
  bill: number;
  lower?: number;
  billLen?: number;
  billH?: number;
  leg: number;
  legLen?: number;
  eyeRing?: number;
  eyeR?: number;
  span?: number;
  /** Where (0 back – 1 belly) the back colour gives way to the underside. */
  split?: [number, number];
  pitch?: number;
}

export function song(o: SongOpts): BirdSpec {
  const st = o.st ?? SONG;
  const isThrush = st === THRUSH;
  const back = rgb(o.back);
  const belly = rgb(o.belly);
  const wing = rgb(o.wing ?? o.back);
  const flight = rgb(o.flight ?? 0x3f3b36);
  const [s0, s1] = o.split ?? [0.42, 0.62];
  const bill0: [number, number] = [st[8][0] - 0.008, (st[8][1] + st[8][3]) / 2];
  const h = o.billH ?? 0.032;
  return {
    st,
    neck: 4,
    head: 5,
    seg: 14,
    rings: [1, 1, 1, 1, 1, 2, 2, 1],
    pitch: o.pitch ?? 40,
    body: [-0.03, 0.24],
    leg: { x: 0.042, top: [-0.02, 0.15], heel: [-0.045, o.legLen ?? 0.105], r: 0.0075, tibia: 0.034, toe: 0.075, c: rgb(o.leg), feather: mixRgb(belly, back, 0.35) },
    bill: { from: bill0, to: [bill0[0] + (o.billLen ?? 0.07), bill0[1] - 0.012], h, w: h * 0.62, upper: rgb(o.bill), lower: rgb(o.lower ?? o.bill) },
    eye: { at: isThrush ? [0.222, 0.52] : [0.235, 0.488], r: o.eyeR ?? 0.0138, ring: o.eyeRing === undefined ? undefined : rgb(o.eyeRing) },
    tail: {
      base: [st[0][0] + 0.055, (st[0][1] + st[0][3]) / 2 + 0.034],
      dir: o.tailDir ?? 38,
      len: o.tailLen ?? 0.34,
      w0: 0.022,
      w1: o.tailW ?? 0.05,
      shape: o.shape ?? 0.05,
      top: o.tailTop ?? plain(rgb(o.tail ?? o.flight ?? o.back), { streaks: 0.25 }),
      under: plain(rgb(o.tailUnder ?? 0x8d8a84)),
    },
    wing: {
      span: o.span ?? 0.72,
      chord: 0.36,
      kind: 'round',
      root: [0, isThrush ? 0.41 : 0.385],
      top: openTop(wing, flight),
      under: openUnder(mixRgb(belly, wing, 0.3), rgb(0x8a857c)),
    },
    fold: { t0: 3.75, t1: 0.15, back: [0.2, 0.06], belly: [0.64, 0.42], proj: 0.09, rows: o.bars ? BAR_ROWS : undefined, paint: o.fold ?? foldPaint(wing, flight, rgb(o.edge ?? 0xa9a08e), o.bars) },
    paint: (p) => {
      const base: Paint = { c: mixRgb(back, belly, ramp(s0, s1, p.s)), grain: 0.35 };
      return o.mark ? o.mark(p, base) : base;
    },
  };
}

export const motion = (extra: Partial<BirdMotion> = {}): BirdMotion => ({ pitch: 40, hz: 13, amp: 0.95, glide: 0.25, hop: true, forage: [0.75, 0.35, 0.3], ...extra });

/** Forest thrushes: spotted breast, plain back, thin legs, large eye. */
function thrush(back: number, tail: number, crown: number, spots: number, flank: number, extra: Partial<SongOpts> = {}): BirdSpec {
  const cr = rgb(crown);
  const fl = rgb(flank);
  const buff = rgb(0xd8c39c);
  return song({
    st: THRUSH,
    back,
    belly: 0xe3ddcd,
    tail,
    flight: tail,
    edge: 0x8f7a5c,
    bill: 0x3a2d25,
    lower: 0xb58f6a,
    billLen: 0.085,
    billH: 0.026,
    leg: 0xb08a72,
    legLen: 0.12,
    eyeR: 0.016,
    tailLen: 0.31,
    span: 0.78,
    split: [0.46, 0.58],
    pitch: 46,
    mark: (p, base) => {
      let c = mixRgb(base.c, cr, ramp(4, 5.2, p.t) * ramp(0.42, 0.3, p.s));
      c = mixRgb(c, fl, ramp(0.72, 0.6, p.s) * ramp(0.5, 0.58, p.s) * ramp(3.6, 2.6, p.t) * 0.8);
      const breast = ramp(2.3, 3.2, p.t) * ramp(6.2, 4.8, p.t) * ramp(0.52, 0.64, p.s);
      c = mixRgb(c, buff, breast * 0.4);
      const face = ramp(5.4, 6, p.t) * ramp(0.42, 0.5, p.s) * ramp(0.72, 0.6, p.s);
      const lowerFlank = ramp(1.2, 2.2, p.t) * ramp(0.56, 0.66, p.s) * ramp(0.95, 0.8, p.s) * 0.7;
      return { ...base, c: mixRgb(c, shade(rgb(back), 1.15), face * 0.55), spots: spots * Math.max(breast, lowerFlank) };
    },
    ...extra,
  });
}

/** Signed distance to a chickadee's cap (crown to eye, down the nape) and bib. */
const cap = (t: number, y: number, z: number): number => Math.min(y - (0.475 - Math.max(0, 0.2 - z) * 0.28), (t - 4.15) * 0.05);
const bib = (t: number, s: number): number => Math.min((s - 0.76) * 0.18, (t - 4.35) * 0.05);

const warblerBody = girth(SONG, 0.9, 0, 4);
const chickadeeBody = girth(SONG, 1.06, 0, 5);
const whiteEdgedTail =
  (c: number, width: number): SheetPaint =>
  (_u, v) => ({ c: rgb(c), m: WHITE, d: Math.abs(v - 0.5) - width, grain: 0.3 });

export const SONGBIRDS: Record<string, AnimalModel> = {
  hermit_thrush: bird(thrush(0x6a5a42, 0x8a4c2c, 0x6a5940, 0.95, 0x9c9180, { eyeRing: 0xd8cdb2 }), motion({ pitch: 46, tail: 'flick' })),
  wood_thrush: bird(thrush(0x775138, 0x6d523d, 0x8f5833, 1.3, 0xd9d2c2, { eyeRing: 0xded6c6, tailLen: 0.27, belly: 0xe9e4d8 }), motion({ pitch: 46 })),
  veery: bird(thrush(0x8a603f, 0x885c3c, 0x8a603f, 0.28, 0xa9a69c, { belly: 0xdfdacd }), motion({ pitch: 46 })),
  bicknells_thrush: bird(thrush(0x62563f, 0x744532, 0x62563f, 0.75, 0x97907f, { lower: 0xc7a24a }), motion({ pitch: 46 })),

  black_throated_blue_warbler: bird(
    song({
      st: warblerBody,
      back: 0x36516f,
      belly: 0xe4e2da,
      wing: 0x33485f,
      flight: 0x23262c,
      tail: 0x262b33,
      bill: 0x1b1a1c,
      billLen: 0.075,
      billH: 0.025,
      leg: 0x4a3f3c,
      split: [0.6, 0.68],
      // White "handkerchief" at the base of the primaries.
      fold: (u, v, p) => ({ ...foldPaint(rgb(0x33485f), rgb(0x1f2228), rgb(0x4d6a86))(u, v, p), m: WHITE, d: Math.abs(u - 0.66) < 0.02 && v > 0.6 ? 0.05 : -0.05 }),
      mark: (p, base) => {
        const face = Math.min(0.505 - p.y + Math.max(0, p.z - 0.24) * 0.6, (p.t - 4.35) * 0.06, 0.05);
        const sides = Math.min((0.67 - p.s) * 0.2, (p.s - 0.47) * 0.2, (p.t - 0.9) * 0.05);
        return { ...base, m: INK, d: Math.max(p.t > 4.2 ? face : -1, p.t < 4.8 ? sides : -1) };
      },
    }),
    motion(),
  ),

  black_throated_green_warbler: bird(
    song({
      st: warblerBody,
      back: 0x6a7440,
      belly: 0xe2dfd0,
      wing: 0x5a5e58,
      flight: 0x33363a,
      edge: 0xdcdcd2,
      bars: [0.2, 0.34],
      tail: 0x3b3e42,
      bill: 0x1b1a1c,
      billH: 0.025,
      leg: 0x40362f,
      mark: (p, base) => {
        const yellow = ramp(4.6, 5.3, p.t) * ramp(0.24, 0.33, p.s);
        let c = mixRgb(base.c, rgb(0xccb136), yellow);
        // Faint olive line through the cheek.
        c = mixRgb(c, rgb(0x7c7a34), yellow * ramp(0.09, 0.02, Math.hypot((p.z - 0.2) * 0.7, p.y - 0.47)) * 0.5);
        const throat = Math.min((p.s - 0.7) * 0.2, (p.t - 3.55) * 0.05);
        return { ...base, c, m: INK, d: throat, streaks: ramp(0.55, 0.62, p.s) * ramp(0.88, 0.76, p.s) * ramp(4.2, 3.4, p.t) * 1.1 };
      },
    }),
    motion(),
  ),

  ovenbird: bird(
    song({
      back: 0x62643f,
      belly: 0xe6e3d7,
      flight: 0x55563a,
      edge: 0x7b7c55,
      tail: 0x5a5c3c,
      bill: 0x5d4a3c,
      lower: 0xb99682,
      leg: 0xc79a8c,
      legLen: 0.12,
      eyeRing: 0xe6e3d9,
      billH: 0.027,
      split: [0.48, 0.56],
      mark: (p, base) => {
        const crown = ramp(4.6, 5.1, p.t) * ramp(8, 7.2, p.t);
        const c = mixRgb(base.c, rgb(0xb0682c), crown * ramp(0.12, 0.04, p.s));
        const stripe = crown > 0.5 ? 0.045 - Math.abs(p.s - 0.143) * 0.6 : -0.05;
        const malar = p.t > 4.4 && p.t < 7.4 ? 0.02 - Math.abs(p.s - 0.786) * 0.5 : -0.05;
        const breast = ramp(0.54, 0.62, p.s) * ramp(0.98, 0.86, p.s) * ramp(1, 1.8, p.t) * ramp(5, 4.4, p.t);
        return { ...base, c, m: rgb(0x1f1b17), d: Math.max(stripe, malar), streaks: breast * 1.2 };
      },
    }),
    motion({ hop: false, tail: 'pump' }),
    0.45,
  ),

  winter_wren: bird(
    song({
      st: girth(SONG, 1.1, 0, 4),
      back: 0x5f4230,
      belly: 0x8a7055,
      flight: 0x523827,
      tailTop: plain(rgb(0x5a3d2b), { bars: 0.7 }),
      tailLen: 0.2,
      tailDir: -62,
      tailW: 0.03,
      bill: 0x3b2c22,
      lower: 0x9a7e62,
      billLen: 0.09,
      billH: 0.022,
      leg: 0x8a6a50,
      fold: (u, v, p) => ({ ...foldPaint(rgb(0x5f4230), rgb(0x523827), rgb(0x7a5d43))(u, v, p), bars: 0.6 }),
      mark: (p, base) => ({
        ...base,
        m: rgb(0xb29a78),
        d: p.t > 4.8 && p.t < 7.8 ? 0.024 - Math.abs(p.s - 0.286) * 0.5 : -0.05,
        bars: ramp(4.4, 2.6, p.t) * (0.25 + 0.6 * ramp(0.5, 0.7, p.s)),
      }),
    }),
    motion({ hz: 18, glide: 0, tail: 'flick' }),
  ),

  white_throated_sparrow: bird(
    song({
      back: 0x77563a,
      belly: 0xc9c6bc,
      wing: 0x7a5436,
      flight: 0x4d3c2e,
      edge: 0xc4b498,
      bars: [0.2, 0.34],
      tail: 0x5d4836,
      tailLen: 0.36,
      bill: 0x6d7178,
      billLen: 0.052,
      billH: 0.042,
      leg: 0xb3907c,
      mark: (p, base) => {
        const head = ramp(4.7, 5.2, p.t);
        const breast = ramp(5, 4.4, p.t) * ramp(2.2, 3.3, p.t) * ramp(0.5, 0.64, p.s);
        let c = mixRgb(base.c, rgb(0x85837d), Math.max(breast * 0.95, head * ramp(0.42, 0.5, p.s)));
        c = mixRgb(c, rgb(0xe6e3da), head * Math.max(ramp(0.4, 0.33, p.s), ramp(0.72, 0.8, p.s)));
        c = mixRgb(c, rgb(0xc9ab2e), ramp(0.032, 0.012, Math.hypot(p.z - 0.272, p.y - 0.497)));
        // Black crown stripes either side of a white centre line, and a black line behind the eye.
        const crown = 0.05 - Math.abs(p.s - 0.143) * 0.66;
        const eyeline = p.t < 6.4 ? 0.026 - Math.abs(p.s - 0.43) * 0.5 : -0.05;
        return { ...base, c, m: INK, d: head > 0.5 && p.t < 7.6 ? Math.max(crown, eyeline) : -0.05, streaks: ramp(0.42, 0.3, p.s) * ramp(5, 4.2, p.t) * 0.85 };
      },
    }),
    motion(),
  ),

  dark_eyed_junco: bird(
    song({
      back: 0x4b4d51,
      belly: 0x4b4d51,
      wing: 0x4a4b4e,
      flight: 0x35363a,
      edge: 0x6c6e72,
      tailTop: whiteEdgedTail(0x2c2d31, 0.32),
      tailUnder: 0xd9d8d2,
      bill: 0xc59a90,
      billLen: 0.05,
      billH: 0.04,
      leg: 0x6b5048,
      mark: (p, base) => ({ ...base, m: rgb(0xe4e2dc), d: Math.min((p.s - 0.6 - Math.max(0, p.t - 2.6) * 0.16) * 0.3, (3.95 - p.t) * 0.06) }),
    }),
    motion({ tail: 'flick' }),
  ),

  boreal_chickadee: bird(
    song({
      st: chickadeeBody,
      back: 0x766858,
      belly: 0xd9d3c6,
      wing: 0x666461,
      flight: 0x55544f,
      edge: 0x8d8a84,
      tail: 0x5a5954,
      bill: 0x1f1c1b,
      billLen: 0.045,
      billH: 0.03,
      leg: 0x46505a,
      mark: (p, base) => {
        const flank = ramp(0.5, 0.6, p.s) * ramp(0.88, 0.72, p.s) * ramp(3.7, 2.8, p.t);
        let c = mixRgb(base.c, rgb(0x8a5b3e), flank * 0.9);
        c = mixRgb(c, rgb(0xb9b5ab), ramp(4.4, 5, p.t) * ramp(0.4, 0.5, p.s));
        c = mixRgb(c, rgb(0x5d4837), ramp(-0.012, 0.012, cap(p.t, p.y, p.z)));
        return { ...base, c, m: rgb(0x1c1a1a), d: bib(p.t, p.s) };
      },
    }),
    motion({ hz: 16 }),
  ),

  black_capped_chickadee: bird(
    song({
      st: chickadeeBody,
      back: 0x80827a,
      belly: 0xe2ded0,
      wing: 0x6b6d6c,
      flight: 0x4b4d50,
      edge: 0xc9c9c4,
      tail: 0x5a5c5e,
      bill: 0x1b1a1b,
      billLen: 0.045,
      billH: 0.03,
      leg: 0x47525c,
      mark: (p, base) => {
        const flank = ramp(0.5, 0.6, p.s) * ramp(0.9, 0.74, p.s) * ramp(3.8, 2.8, p.t);
        let c = mixRgb(base.c, rgb(0xc3a479), flank * 0.85);
        c = mixRgb(c, rgb(0xe8e6de), ramp(4.3, 4.9, p.t) * ramp(0.36, 0.46, p.s));
        return { ...base, c, m: rgb(0x17171a), d: Math.max(cap(p.t, p.y, p.z), bib(p.t, p.s)) };
      },
    }),
    motion({ hz: 16 }),
  ),

  canada_jay: bird(
    song({
      st: girth(SONG, 0.98, 0, 4),
      back: 0x5f6468,
      belly: 0xa5a6a2,
      wing: 0x595e62,
      flight: 0x4c5054,
      edge: 0xa7aaa9,
      tailTop: (u) => ({ c: mixRgb(rgb(0x54595d), WHITE, ramp(0.6, 1.05, u)), grain: 0.35 }),
      tailLen: 0.42,
      tailW: 0.055,
      shape: 0.12,
      bill: 0x1e1d1e,
      billLen: 0.06,
      billH: 0.034,
      leg: 0x26282b,
      eyeR: 0.0125,
      mark: (p, base) => {
        const c = mixRgb(base.c, rgb(0xdcdad2), ramp(4.4, 5.1, p.t) * Math.max(ramp(0.38, 0.5, p.s), ramp(6.4, 6.9, p.t)));
        const nape = Math.min((0.44 - p.s) * 0.2, (6.5 - p.t) * 0.05, (p.t - 4) * 0.05);
        return { ...base, c, m: rgb(0x33373b), d: nape, grain: 0.5 };
      },
    }),
    motion({ hz: 6, glide: 0.5 }),
  ),

  bobolink: bird(
    song({
      back: 0x232223,
      belly: 0x1d1c1d,
      wing: 0x2a2828,
      flight: 0x262424,
      tailUnder: 0x3a3633,
      bill: 0x2a2726,
      billLen: 0.055,
      billH: 0.042,
      leg: 0x6a4d40,
      fold: (u, v, p) => ({ ...foldPaint(rgb(0x2a2828), rgb(0x262424), rgb(0x9c8a62))(u, v, p), m: rgb(0xd6d2c4), d: u > 0.05 && u < 0.3 && v < 0.2 ? 0.05 : -0.05 }),
      mark: (p, base) => {
        const nape = Math.min((0.46 - p.s) * 0.25, (6.35 - p.t) * 0.05, (p.t - 4.1) * 0.05);
        const rump = ramp(1.9, 1.2, p.t) * ramp(0.4, 0.28, p.s);
        return { ...base, c: mixRgb(base.c, rgb(0xcfccc0), rump), m: rgb(0xd0b36c), d: nape };
      },
    }),
    motion({ hz: 11 }),
  ),

  american_pipit: bird(
    song({
      st: girth(girth(SONG, 0.84, 0, 4), 0.9, 5, 7),
      back: 0x777160,
      belly: 0xd6c29c,
      flight: 0x4c473f,
      edge: 0xb9aa8c,
      bars: [0.2, 0.34],
      tailTop: whiteEdgedTail(0x3c3833, 0.36),
      tailLen: 0.38,
      bill: 0x2f2925,
      billLen: 0.075,
      billH: 0.022,
      leg: 0x2f2623,
      legLen: 0.125,
      pitch: 30,
      mark: (p, base) => {
        const brow = ramp(5.2, 5.8, p.t) * ramp(0.36, 0.29, p.s) * ramp(0.2, 0.26, p.s);
        const breast = ramp(0.54, 0.64, p.s) * ramp(1.4, 2.4, p.t) * ramp(5, 4.5, p.t) * ramp(1, 0.84, p.s) * 1.05;
        return { ...base, c: mixRgb(base.c, rgb(0xd9c8a4), brow), streaks: Math.max(breast, ramp(0.42, 0.3, p.s) * 0.3) };
      },
    }),
    motion({ hop: false, tail: 'pump' }),
    0.45,
  ),
};
