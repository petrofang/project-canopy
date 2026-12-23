import { clamp01, Loft, MeshKit, mixRgb, ramp, rgb, type Paint, type PaintFn, type Rgb, type Station, type V3 } from './MeshKit';
import { gait, glance, pulse, type AnimalModel, type Animator } from './Rig';

const INK = rgb(0x15120f);
export const wet = (c: Rgb, extra: Omit<Paint, 'c'> = {}): Paint => ({ c, gloss: 0.42, grain: 0.05, ...extra });

/* ---------------------------------------------------------------- frogs (unit = snout to vent) */

interface FrogOpts {
  paint: PaintFn;
  leg: PaintFn;
  /** Width and bulk relative to a wood frog. */
  bulk?: number;
  legR?: number;
  pads?: number;
  iris: Rgb;
  /** Throat pouch radius when calling. */
  sac: number;
  sacColor: Rgb;
  decor?: (k: MeshKit, body: Loft) => void;
}

/** Round sticky toe disc. */
const pad = (k: MeshKit, at: V3, r: number, bone: string, paint: Paint): void =>
  k.poly(Array.from({ length: 7 }, (_, i) => [at[0] + Math.cos((i / 7) * 6.283) * r, 0.012, at[2] + Math.sin((i / 7) * 6.283) * r] as V3), bone, [0, 1, 0], paint, true);

function buildFrog(o: FrogOpts, lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.45);
  const w = o.bulk ?? 1;
  const st: Station[] = [
    [-0.46, 0.14, -0.46, 0.06, 0.07],
    [-0.36, 0.25, -0.38, 0.04, 0.165],
    [-0.18, 0.375, -0.2, 0.05, 0.225],
    [0.02, 0.43, 0.02, 0.085, 0.245],
    [0.18, 0.455, 0.2, 0.15, 0.232],
    [0.3, 0.46, 0.32, 0.2, 0.212],
    [0.41, 0.425, 0.41, 0.235, 0.165],
    [0.49, 0.365, 0.48, 0.258, 0.095],
    [0.52, 0.325, 0.505, 0.275, 0.035],
  ].map((s) => [s[0], s[1], s[2], s[3], s[4] * w]);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, 0.1, -0.2);
  k.bone('head', 'body', 0, 0.28, 0.16);
  k.bone('sac', 'head', 0, 0.21, 0.34);
  for (const [n, s] of [['L', 1], ['R', -1]] as const) {
    k.bone(`h${n}1`, 'body', s * 0.12 * w, 0.13, -0.34);
    k.bone(`h${n}2`, `h${n}1`, s * 0.36 * w, 0.17, 0.04);
    k.bone(`h${n}3`, `h${n}2`, s * 0.31 * w, 0.05, -0.33);
    k.bone(`f${n}1`, 'body', s * 0.17 * w, 0.2, 0.16);
    k.bone(`f${n}2`, `f${n}1`, s * 0.29 * w, 0.13, 0.1);
  }
  const body = k.loft(new Loft(st, st.map((_, i) => (i < 5 ? 'body' : 'head'))), 14, [1, 1, 1, 1, 1, 2, 1, 1], o.paint);
  const r = o.legR ?? 1;
  for (const s of [1, -1]) {
    const n = s > 0 ? 'L' : 'R';
    const x = s * w;
    k.rod([[x * 0.06, 0.13, -0.38, 0.05], [x * 0.15, 0.15, -0.28, 0.1 * r], [x * 0.27, 0.18, -0.1, 0.085 * r], [x * 0.365, 0.17, 0.045, 0.05 * r]], `h${n}1`, 6, o.leg);
    k.rod([[x * 0.365, 0.175, 0.05, 0.045 * r], [x * 0.375, 0.13, -0.1, 0.062 * r], [x * 0.335, 0.075, -0.25, 0.042 * r], [x * 0.31, 0.045, -0.34, 0.028 * r]], `h${n}2`, 6, o.leg);
    const foot: V3 = [x * 0.4, 0.02, -0.08];
    k.rod([[x * 0.31, 0.04, -0.34, 0.028 * r], [x * 0.35, 0.026, -0.2, 0.026 * r], [...foot, 0.024 * r]], `h${n}3`, 5, o.leg);
    const skin = o.leg({ t: 1, s: 0.2, side: s, x: 0, y: 0, z: 0 });
    for (const [a, l] of [[-0.35, 0.16], [0.05, 0.25], [0.45, 0.2], [0.9, 0.12]] as const) {
      const tip: V3 = [foot[0] + s * Math.sin(a) * l, 0.006, foot[2] + Math.cos(a) * l];
      k.spike(foot, tip, 0.015 * r, `h${n}3`, skin, 0.006);
      if (o.pads) pad(k, tip, o.pads, `h${n}3`, skin);
    }
    k.rod([[x * 0.12, 0.23, 0.17, 0.04 * r], [x * 0.21, 0.2, 0.15, 0.055 * r], [x * 0.3, 0.125, 0.1, 0.036 * r]], `f${n}1`, 5, o.leg);
    const hand: V3 = [x * 0.27, 0.02, 0.26];
    k.rod([[x * 0.3, 0.13, 0.1, 0.036 * r], [x * 0.3, 0.07, 0.17, 0.034 * r], [...hand, 0.022 * r]], `f${n}2`, 5, o.leg);
    for (const a of [-0.9, -0.25, 0.4]) {
      const tip: V3 = [hand[0] + s * Math.sin(a) * 0.095, 0.006, hand[2] + Math.cos(a) * 0.095];
      k.spike(hand, tip, 0.013 * r, `f${n}2`, skin, 0.006);
      if (o.pads) pad(k, tip, o.pads, `f${n}2`, skin);
    }
    // Eye: raised lid, gold iris and dark oval pupil.
    const ex = s * 0.135 * w;
    const eye = k.blob([ex, 0.425, 0.31], [0.046, 0.046, 0.056], 'head', 8, 5, (p) => (p.s > 0.24 && p.side === s ? { c: o.iris, gloss: 0.9 } : o.paint({ ...p, s: 0.15, t: 5 })));
    k.patch(eye, 2.75, s * 1.5, 0.022, { c: INK, gloss: 0.95 }, { n: 8, lift: 0.004, dome: 0.2, stretch: 1.4 });
  }
  k.blob([0, 0.2, 0.36], [o.sac, o.sac, o.sac], 'sac', 8, 6, () => ({ c: o.sacColor, gloss: 0.5 }));
  o.decor?.(k, body);
  return k.build();
}

const frogMotion =
  (rate: number, burst: number): Animator =>
  (r, s) => {
    const { w, time, seed } = s;
    const moving = clamp01(s.speed / (r.unit * 1.5));
    const hop = Math.max(w.walk, w.run, w.forage) * moving;
    const f = s.phase - Math.floor(s.phase);
    const air = Math.sin(f * Math.PI) * hop;
    const kick = w.swim * (0.5 + 0.5 * Math.sin(time * 5 + seed)) * clamp01(s.speed / (r.unit * 0.5) + 0.15);
    const ext = Math.min(1, air * 1.3 + kick);
    r.move('root', 0, air * 0.55 - w.swim * 0.27, 0);
    const throat = Math.sin(time * 9 + seed) * 0.5 + 0.5;
    r.rot('body', -air * 0.35 * Math.cos(f * Math.PI) + w.swim * 0.3 - w.alert * 0.08, glance(time, seed, 5) * 0.06 * (1 - hop));
    r.rot('head', w.swim * -0.12 + w.alert * -0.05);
    // Calls come in bouts; the pouch swells with each note.
    const bout = pulse(time, seed, 5, burst) > 0 ? 1 : 0;
    const note = Math.max(0, Math.sin(time * rate * Math.PI * 2)) ** 0.5;
    r.scale('sac', w.sing * bout * (0.45 + 0.55 * note) + 0.05 * throat);
    for (const [n, side] of [['L', 1], ['R', -1]] as const) {
      r.rot(`h${n}1`, 0, side * ext * 2.0, 0);
      r.rot(`h${n}2`, 0, side * ext * -2.1, 0);
      r.rot(`h${n}3`, ext * 0.2, side * ext * 2.7, 0);
      r.rot(`f${n}1`, air * -0.5 + kick * 0.8, side * kick * 0.6);
      r.rot(`f${n}2`, air * 0.6);
    }
  };

export const frog = (o: FrogOpts, rate: number, burst: number): AnimalModel => ({ build: (cm) => buildFrog(o, cm), animate: frogMotion(rate, burst), stride: 3.2, blend: 10 });

export const legBars =
  (c: Rgb, under: Rgb, bars: number): PaintFn =>
  (p) =>
    wet(mixRgb(c, under, ramp(0.55, 0.85, p.s)), { bars: bars * ramp(0.6, 0.4, p.s) });

const woodFrogTop = rgb(0x85604a);
const cream = rgb(0xd9d2bf);
const woodFrog = frog(
  {
    iris: rgb(0x8a6a35),
    sac: 0.13,
    sacColor: cream,
    leg: legBars(rgb(0x80604a), cream, 0.45),
    paint: (p) => {
      const c = mixRgb(mixRgb(woodFrogTop, rgb(0x96704f), ramp(0.2, 0.3, p.s) * ramp(0.4, 0.3, p.s)), cream, ramp(0.6, 0.72, p.s));
      // Robber's mask from the snout through the eye to behind the eardrum, above a white lip.
      const mask = p.t > 3.7 ? Math.min(0.06 - Math.abs(p.s - (p.t > 6.5 ? 0.44 : 0.43)) * 0.7, (p.t - 4) * 0.06) : -0.05;
      const lip = p.t > 4 && p.s > 0.55 && p.s < 0.68 ? 1 : 0;
      return wet(mixRgb(c, rgb(0xe3ddcc), lip), { m: rgb(0x2a1d17), d: mask });
    },
    decor: (k, body) => {
      for (const s of [1, -1]) k.strip(body, [[0.9, s * 0.62], [1.8, s * 0.66], [2.8, s * 0.7], [3.8, s * 0.76], [4.6, s * 0.85]], 0.028, wet(rgb(0xa37a55)), 0.006);
    },
  },
  2.4,
  0.35,
);

const peeperTan = rgb(0x977350);
const springPeeper = frog(
  {
    iris: rgb(0x9a7340),
    bulk: 0.95,
    legR: 0.85,
    pads: 0.018,
    sac: 0.19,
    sacColor: rgb(0xc5b48c),
    leg: legBars(rgb(0x94704e), rgb(0xcdbfa2), 0.4),
    paint: (p) => wet(mixRgb(peeperTan, rgb(0xcbbd9f), ramp(0.58, 0.75, p.s)), { grain: 0.25 }),
    decor: (k, body) => {
      // The dark X that gives it the name crucifer.
      const m = wet(rgb(0x553c29));
      k.strip(body, [[1.4, 0.75], [2, 0.42], [2.7, 0], [3.4, -0.42], [4.1, -0.8]], 0.05, m, 0.006);
      k.strip(body, [[1.4, -0.75], [2, -0.42], [2.7, 0], [3.4, 0.42], [4.1, 0.8]], 0.05, m, 0.007);
      k.strip(body, [[5.1, 0.5], [5.2, 0], [5.1, -0.5]], 0.035, m, 0.006);
    },
  },
  1.1,
  0.8,
);

const lichenGrey = rgb(0x7c8076);
const grayTreefrog = frog(
  {
    iris: rgb(0x8d8354),
    bulk: 1.08,
    pads: 0.03,
    sac: 0.17,
    sacColor: rgb(0xb5b2a0),
    leg: (p) => wet(mixRgb(lichenGrey, rgb(0xb8862f), ramp(0.55, 0.75, p.s) * (p.z < 0.1 ? 0.8 : 0)), { bars: ramp(0.6, 0.4, p.s) * 0.55 }),
    paint: (p) => {
      const c = mixRgb(lichenGrey, rgb(0xcfccbd), ramp(0.62, 0.78, p.s));
      return wet(c, { gloss: 0.25, spots: -0.18 * ramp(0.6, 0.45, p.s), grain: 0.5 });
    },
    decor: (k, body) => {
      // Dark lichen-like blotch over the shoulders; pale patch below the eye.
      const m = wet(rgb(0x3f4139), { gloss: 0.25, grain: 0.5 });
      for (const [t, a, r] of [[3.2, 0.25, 0.1], [3.4, -0.3, 0.1], [2.5, 0.05, 0.095], [2.1, 0.45, 0.07], [2.2, -0.45, 0.07], [3.9, 0.55, 0.06], [3.9, -0.6, 0.06], [1.3, 0.1, 0.06]]) k.patch(body, t, a, r, m, { n: 7, lift: 0.006 });
      for (const s of [1, -1]) k.patch(body, 5.75, s * 1.62, 0.036, wet(rgb(0xd5d2bd)), { n: 6, lift: 0.005 });
    },
  },
  14,
  0.3,
);

const greenFrog = frog(
  {
    iris: rgb(0xa98a3c),
    bulk: 1.02,
    legR: 1.12,
    sac: 0.1,
    sacColor: rgb(0xb9ab55),
    leg: legBars(rgb(0x5a5c38), rgb(0xd0cbb0), 0.55),
    paint: (p) => {
      // Green upper lip and head shading to olive-bronze on the back.
      const green = rgb(0x5f7a34);
      const c = mixRgb(mixRgb(rgb(0x5e5c37), green, Math.max(ramp(3.2, 5.2, p.t), ramp(0.35, 0.5, p.s) * ramp(3, 4.5, p.t))), rgb(0xd3cfb6), ramp(0.62, 0.72, p.s));
      return wet(c, { spots: ramp(4, 2.5, p.t) * ramp(0.7, 0.5, p.s) * 0.5 });
    },
    decor: (k, body) => {
      for (const s of [1, -1]) {
        k.strip(body, [[1.8, s * 0.66], [2.6, s * 0.7], [3.4, s * 0.74], [4.3, s * 0.85]], 0.03, wet(rgb(0x7d7a4a)), 0.012);
        // Eardrum larger than the eye (male).
        k.patch(body, 4.72, s * 1.3, 0.06, wet(rgb(0x6b5433)), { n: 9, lift: 0.004 });
        k.patch(body, 4.72, s * 1.3, 0.025, wet(rgb(0x8a7a48)), { n: 6, lift: 0.008 });
      }
    },
  },
  0.9,
  0.12,
);

/* ---------------------------------------------------------------- salamanders (unit = total length) */

interface SalamanderOpts {
  fat: number;
  legs: number;
  paint: PaintFn;
  leg: Paint;
  gloss: number;
  eye?: Paint;
  decor?: (k: MeshKit, body: Loft) => void;
}

const TAIL_BONES = ['tail4', 'tail3', 'tail2', 'tail1'];

function buildSalamander(o: SalamanderOpts, lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.25);
  const f = o.fat;
  // z, height of the underside, half height, half width
  const prof: Array<[number, number, number, number]> = [
    [-0.5, 0.022, 0.004, 0.003],
    [-0.4, 0.014, 0.014 * f, 0.01 * f],
    [-0.28, 0.01, 0.022 * f, 0.016 * f],
    [-0.15, 0.01, 0.029 * f, 0.023 * f],
    [-0.05, 0.012, 0.034 * f, 0.034 * f],
    [0.03, 0.013, 0.036 * f, 0.041 * f],
    [0.12, 0.013, 0.037 * f, 0.044 * f],
    [0.21, 0.014, 0.036 * f, 0.043 * f],
    [0.29, 0.017, 0.033 * f, 0.038 * f],
    [0.345, 0.02, 0.029 * f, 0.032 * f],
    [0.395, 0.018, 0.031 * f, 0.043 * f],
    [0.445, 0.018, 0.027 * f, 0.04 * f],
    [0.485, 0.02, 0.018 * f, 0.024 * f],
    [0.5, 0.024, 0.009 * f, 0.009 * f],
  ];
  const st = prof.map(([z, y, h, w]) => [z, y + h * 2, z, y, w]);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, 0.045, 0.03);
  k.bone('tail1', 'body', 0, 0.045, -0.09);
  k.bone('tail2', 'tail1', 0, 0.04, -0.2);
  k.bone('tail3', 'tail2', 0, 0.035, -0.3);
  k.bone('tail4', 'tail3', 0, 0.03, -0.4);
  k.bone('chest', 'body', 0, 0.05, 0.16);
  k.bone('head', 'chest', 0, 0.05, 0.34);
  const bones = prof.map(([z], i) => (i < 4 ? TAIL_BONES[i] : z < 0.1 ? 'body' : z < 0.34 ? 'chest' : 'head'));
  const legs = [['f', 0.26, 'chest', 0.09, 0.02], ['h', -0.03, 'body', 0.085, -0.03]] as const;
  for (const [n, z, parent] of legs) {
    for (const [m, s] of [['L', 1], ['R', -1]] as const) {
      k.bone(`${n}${m}1`, parent, s * 0.03 * f, 0.035, z);
      k.bone(`${n}${m}2`, `${n}${m}1`, s * (0.03 * f + 0.045 * o.legs), 0.045, z + (n === 'f' ? -0.012 : 0.012));
    }
  }
  const body = k.loft(new Loft(st, bones), 12, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], o.paint);
  const lr = 0.0125 * f * Math.min(1, o.legs + 0.1);
  for (const [n, z, , , lean] of legs) {
    for (const [m, s] of [['L', 1], ['R', -1]] as const) {
      const x0 = 0.022 * f;
      const x1 = 0.03 * f + 0.045 * o.legs;
      const zk = z + (n === 'f' ? -0.012 : 0.012);
      const foot: V3 = [s * (x1 + 0.012 * o.legs), 0.007, zk + lean * o.legs];
      k.rod([[s * x0, 0.034, z, lr * 1.15], [s * x1, 0.04, zk, lr]], `${n}${m}1`, 5, () => o.leg);
      k.rod([[s * x1, 0.042, zk, lr], [...foot, lr * 0.75]], `${n}${m}2`, 5, () => o.leg);
      for (const a of [-0.6, 0, 0.6, 1.2]) k.spike(foot, [foot[0] + s * Math.sin(a) * 0.024 * o.legs, 0.002, foot[2] + Math.cos(a) * 0.026 * o.legs], 0.0042 * f, `${n}${m}2`, o.leg, 0.002);
    }
  }
  for (const s of [1, -1]) {
    const e = body.find(0.445, 0.018 + 0.042 * f, 9);
    k.patch(body, e.t, s * e.a, 0.0085 * f, o.eye ?? { c: INK, gloss: 0.95 }, { n: 7, lift: 0.002, dome: 0.7 });
  }
  o.decor?.(k, body);
  return k.build();
}

const salamanderMotion: Animator = (r, s) => {
  const { w, time, seed } = s;
  const moving = clamp01(s.speed / (r.unit * 0.25));
  const go = moving * Math.max(w.walk, w.run, w.forage);
  const ph = s.phase * Math.PI * 2;
  const swim = w.swim;
  const swimPh = time * 5 + seed;
  const wave = (lag: number): number => Math.sin(ph - lag) * 0.26 * go + Math.sin(swimPh - lag * 1.3) * 0.38 * swim;
  r.move('root', 0, -0.05 * swim, 0);
  r.rot('body', 0, wave(0) * 0.7);
  r.rot('chest', 0, -wave(0.6) * 1.1);
  r.rot('head', -w.alert * 0.2 - 0.05, wave(1) * 0.5 + glance(time, seed, 4.5) * 0.4 * (1 - go) * (1 - swim));
  const curl = glance(time, seed + 0.3, 11) * 0.22 * (1 - go);
  for (let i = 1; i <= 4; i++) r.rot(`tail${i}`, 0, wave(-0.9 * i) * (0.9 + swim * 0.4) + curl);
  for (const [n, side, off] of [['fL', 1, 0], ['hR', -1, 0.08], ['fR', -1, 0.5], ['hL', 1, 0.58]] as const) {
    const [sw, lift] = gait(s.phase + off, 0.6);
    // Sprawling limbs row fore and aft; in water they fold back along the body.
    r.rot(`${n}1`, 0, -side * sw * 0.55 * go + side * 1.2 * swim, side * lift * 0.4 * go);
    r.rot(`${n}2`, 0, -side * sw * 0.2 * go + side * 0.5 * swim);
  }
};

const salamander = (o: SalamanderOpts): AnimalModel => ({ build: (cm) => buildSalamander(o, cm), animate: salamanderMotion, stride: 0.32, blend: 5 });

const spottedBlack = rgb(0x24252a);
const spotted = salamander({
  fat: 1.3,
  legs: 1.15,
  gloss: 0.6,
  leg: { c: rgb(0x2b2c31), gloss: 0.6 },
  paint: (p) => ({ c: mixRgb(spottedBlack, rgb(0x5c6068), ramp(0.6, 0.85, p.s)), gloss: 0.62, grain: 0.1 }),
  decor: (k, body) => {
    // Two uneven rows of round spots from the eyes to the tail tip.
    const yellow: Paint = { c: rgb(0xd2a82a), gloss: 0.5 };
    const orange: Paint = { c: rgb(0xd08a2a), gloss: 0.5 };
    const row = [1.3, 2.05, 2.75, 3.45, 4.15, 4.9, 5.7, 6.55, 7.4, 8.2, 9.7, 10.6];
    row.forEach((t, i) => {
      for (const s of [1, -1]) {
        const j = Math.sin(i * 5.1 + s) * 0.5;
        const size = (0.0125 + 0.0045 * Math.abs(Math.sin(i * 3.7 + s * 2))) * (t < 3 ? 0.62 + t * 0.12 : 1);
        k.patch(body, t + j * 0.28, s * (0.55 + j * 0.24), size, i > 9 ? orange : yellow, { n: 8, lift: 0.0026 });
      }
    });
  },
});

const redback = salamander({
  fat: 0.72,
  legs: 0.55,
  gloss: 0.5,
  leg: { c: rgb(0x4a4340), gloss: 0.5 },
  paint: (p) => ({ c: mixRgb(rgb(0x3d3936), rgb(0x8b8a86), ramp(0.55, 0.75, p.s)), m: mixRgb(rgb(0x8d4329), rgb(0xa35a34), ramp(4, 1, p.t)), d: (0.25 - p.s) * 0.1, gloss: 0.5, spots: ramp(0.55, 0.7, p.s) * 0.5 }),
});

const eftOrange = rgb(0xb5561c);
const newt = salamander({
  fat: 0.92,
  legs: 1.1,
  gloss: 0.1,
  leg: { c: rgb(0xab501c), gloss: 0.12, grain: 0.2 },
  eye: { c: rgb(0x2a160c), gloss: 0.9 },
  paint: (p) => ({ c: mixRgb(eftOrange, rgb(0xc98a3c), ramp(0.6, 0.85, p.s)), gloss: 0.12, grain: 0.25, spots: ramp(0.65, 0.85, p.s) * 0.2 }),
  decor: (k, body) => {
    // Red spots ringed in black, the terrestrial eft's badge.
    [3.4, 4.6, 5.5, 6.4, 7.3, 8.2].forEach((t, i) => {
      for (const s of [1, -1]) {
        const a = s * (0.62 + Math.sin(i * 4 + s) * 0.1);
        const tt = t + s * 0.16;
        k.patch(body, tt, a, 0.0098, { c: rgb(0x231511), gloss: 0.1 }, { n: 8, lift: 0.0012 });
        k.patch(body, tt, a, 0.006, { c: rgb(0xa8231a), gloss: 0.1 }, { n: 7, lift: 0.0022 });
      }
    });
  },
});

/* ---------------------------------------------------------------- wood turtle (unit = shell length) */

function buildTurtle(lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.35);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, 0.2, 0);
  k.bone('neck', 'body', 0, 0.22, 0.36);
  k.bone('head', 'neck', 0, 0.25, 0.56);
  k.bone('tail1', 'body', 0, 0.14, -0.42);
  const shellBrown = rgb(0x5a4632);
  const horn = rgb(0x85694a);
  const st: Station[] = [
    [-0.52, 0.17, -0.5, 0.115, 0.1],
    [-0.47, 0.235, -0.45, 0.095, 0.26],
    [-0.36, 0.315, -0.35, 0.08, 0.355],
    [-0.18, 0.385, -0.18, 0.075, 0.385],
    [0, 0.4, 0, 0.075, 0.385],
    [0.18, 0.38, 0.18, 0.08, 0.37],
    [0.35, 0.31, 0.34, 0.09, 0.31],
    [0.45, 0.24, 0.43, 0.105, 0.21],
    [0.49, 0.185, 0.47, 0.125, 0.09],
  ];
  const shell = k.loft(new Loft(st, 'body'), 20, 1, (p) =>
    p.s > 0.62
      ? { c: rgb(0xb59a52), m: rgb(0x231d18), d: 0.06 - Math.abs(Math.abs(p.x) - 0.24) * 0.6, gloss: 0.3 }
      : { c: rgb(0x382b21), gloss: 0.25, grain: 0.3 },
  );
  // Each scute is its own low pyramid of growth rings, separated by dark grooves.
  const scute = (z: number, a: number, r: number, stretch: number, dome: number) => {
    const t = shell.find(z, 0.3).t;
    const rim: Paint = { c: rgb(0x554330), gloss: 0.28, grain: 0.4 };
    const top: Paint = { c: horn, gloss: 0.28, grain: 0.4 };
    k.patch(shell, t, a, r, rim, { n: 8, lift: 0.006, stretch, dome, centre: { ...top, c: shellBrown } });
    k.patch(shell, t, a, r * 0.66, { ...rim, c: shellBrown }, { n: 8, lift: 0.006 + r * dome * 0.42, stretch, dome: dome * 0.9, centre: top });
  };
  for (const [z, r] of [[-0.38, 0.1], [-0.2, 0.118], [0, 0.122], [0.195, 0.115], [0.36, 0.1]]) scute(z, 0, r, 0.92, 0.26);
  for (const s of [1, -1]) {
    for (const [z, r] of [[-0.31, 0.12], [-0.11, 0.148], [0.12, 0.148], [0.32, 0.12]]) scute(z, s * 0.86, r, 0.86, 0.26);
    for (let i = 0; i < 9; i++) scute(-0.42 + i * 0.105, s * (1.5 + (i === 0 || i === 8 ? -0.12 : 0)), 0.062, 0.95, 0.2);
  }
  const orange = rgb(0xa9582c);
  const black = rgb(0x272320);
  const head = k.loft(
    new Loft(
      [
        [0.3, 0.27, 0.3, 0.13, 0.09],
        [0.42, 0.28, 0.43, 0.16, 0.075],
        [0.52, 0.305, 0.53, 0.2, 0.066],
        [0.6, 0.325, 0.605, 0.205, 0.07],
        [0.67, 0.31, 0.67, 0.21, 0.062],
        [0.72, 0.275, 0.715, 0.222, 0.036],
        [0.735, 0.255, 0.73, 0.232, 0.014],
      ],
      ['neck', 'neck', 'head', 'head', 'head', 'head', 'head'],
    ),
    9,
    1,
    (p) => ({ c: mixRgb(mixRgb(rgb(0x4d4034), orange, ramp(0.3, 0.55, p.s)), black, ramp(2, 2.8, p.t) * ramp(0.85, 0.6, p.s)), gloss: 0.25, grain: 0.5, spots: p.t < 2.4 ? 0.4 : 0 }),
  );
  for (const s of [1, -1]) {
    const e = head.find(0.675, 0.28, 3);
    k.patch(head, e.t, s * e.a, 0.0135, { c: rgb(0x1a130c), gloss: 0.95 }, { n: 7, lift: 0.003, dome: 0.4 });
    const n = s > 0 ? 'L' : 'R';
    for (const [f, z, fz] of [['f', 0.3, 0.42], ['h', -0.3, -0.38]] as const) {
      k.bone(`${f}${n}1`, 'body', s * 0.24, 0.13, z);
      const skin: PaintFn = (p) => ({ c: mixRgb(rgb(0x3b332b), orange, ramp(0.35, 0.7, p.s)), gloss: 0.15, grain: 0.6, spots: 0.45 });
      k.rod([[s * 0.2, 0.15, z * 0.9, 0.075], [s * 0.34, 0.12, z * 1.06, 0.07], [s * 0.4, 0.04, fz, 0.052], [s * 0.41, 0.015, fz + 0.03, 0.05]], `${f}${n}1`, 7, skin);
      for (let i = 0; i < 4; i++) k.spike([s * (0.375 + i * 0.022), 0.018, fz + 0.06], [s * (0.375 + i * 0.026), 0.002, fz + 0.115], 0.011, `${f}${n}1`, { c: rgb(0x4a4036), gloss: 0.4 });
    }
  }
  k.tube([[0, 0.14, -0.38, 0.05], [0, 0.11, -0.5, 0.034], [0, 0.07, -0.62, 0.018], [0, 0.045, -0.72, 0.004]], 'tail1', 6, 1, (p) => ({ c: mixRgb(rgb(0x3b332b), orange, ramp(0.5, 0.8, p.s)), grain: 0.5 }));
  return k.build();
}

export const turtleMotion: Animator = (r, s) => {
  const { w, time, seed } = s;
  const go = clamp01(s.speed / (r.unit * 0.15)) * Math.max(w.walk, w.run, w.forage);
  const look = glance(time, seed, 5);
  const tuck = w.alert;
  r.move('root', 0, -0.2 * w.swim, 0);
  r.rot('body', -0.03 * w.idle, 0, Math.sin(s.phase * Math.PI * 2) * 0.05 * go + 0.1 * w.perch);
  // Alarmed turtles draw the head back under the rim of the shell.
  r.move('neck', 0, -0.03 * tuck, -0.2 * tuck);
  r.rot('neck', w.forage * 0.45 - w.idle * 0.15 - w.perch * 0.2, look * 0.3 * (1 - tuck));
  r.rot('head', -w.forage * 0.05 + w.idle * 0.1, look * 0.35 * (1 - tuck));
  for (const [n, side, off] of [['fL', 1, 0], ['hR', -1, 0.1], ['fR', -1, 0.5], ['hL', 1, 0.6]] as const) {
    const [sw, lift] = gait(s.phase + off, 0.68);
    r.rot(`${n}1`, w.swim * Math.sin(time * 4 + off * 6.28) * 0.6, -side * sw * 0.45 * go + (n[0] === 'f' ? side * 0.3 * tuck : -side * 0.3 * tuck), side * lift * 0.25 * go);
  }
  r.rot('tail1', 0, Math.sin(s.phase * 6.28) * 0.15 * go);
};

/* ---------------------------------------------------------------- garter snake (unit = total length) */

const SNAKE_JOINTS = 9;

function buildSnake(lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.075);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, 0.012, 0);
  let parent = 'body';
  for (let i = 1; i <= SNAKE_JOINTS; i++) {
    k.bone(`front${i}`, parent, 0, 0.012, i * 0.05);
    parent = `front${i}`;
  }
  parent = 'body';
  for (let i = 1; i <= SNAKE_JOINTS; i++) {
    k.bone(`rear${i}`, parent, 0, 0.012, -i * 0.05);
    parent = `rear${i}`;
  }
  const st: Station[] = [];
  const bones: string[] = [];
  const N = 26;
  for (let i = 0; i <= N; i++) {
    const z = -0.5 + (i / N) * 0.93;
    const f = i / N;
    const r = 0.0155 * Math.min(1, 0.06 + f * 2.6) * (f > 0.9 ? 1 - (f - 0.9) * 2.6 : 1);
    st.push([z, r * 1.85, z, 0, r]);
  }
  st.push([0.45, 0.0215, 0.45, 0.001, 0.0125], [0.472, 0.0215, 0.472, 0.002, 0.0135], [0.49, 0.017, 0.489, 0.004, 0.0095], [0.5, 0.012, 0.499, 0.006, 0.0045]);
  for (const s of st) {
    const j = Math.round(s[0] / 0.05);
    bones.push(j === 0 ? 'body' : j > 0 ? `front${Math.min(SNAKE_JOINTS, j)}` : `rear${Math.min(SNAKE_JOINTS, -j)}`);
  }
  const dark = rgb(0x35332a);
  const pale = rgb(0xb7b07c);
  const body = k.loft(new Loft(st, bones), 12, 1, (p) => {
    const t = p.t;
    const headScale = ramp(N, N + 1, t);
    const c = mixRgb(mixRgb(dark, rgb(0x5e5a44), ramp(0.3, 0.45, p.s) * 0.5), pale, ramp(0.6, 0.78, p.s));
    // Three pale stripes: spine and low on each flank, with a checkered ground between.
    const spine = t < N ? 0.045 - p.s * 0.45 : -0.05;
    const flank = t < N ? 0.035 - Math.abs(p.s - 0.5) * 0.42 : -0.05;
    return { c: mixRgb(c, rgb(0x4a4a36), headScale * ramp(0.6, 0.45, p.s)), m: rgb(0xbfae5c), d: Math.max(spine, flank), spots: ramp(0.55, 0.45, p.s) * 0.75 * (1 - headScale), gloss: 0.32, grain: 0.4 };
  });
  for (const s of [1, -1]) {
    const e = body.find(0.478, 0.0155, N + 1);
    k.patch(body, e.t, s * e.a, 0.0032, { c: rgb(0x120d09), gloss: 0.95 }, { n: 7, lift: 0.0004, dome: 0.4 });
  }
  k.bone('tongue', `front${SNAKE_JOINTS}`, 0, 0.007, 0.494);
  for (const s of [1, -1]) k.spike([0, 0.007, 0.494], [s * 0.003, 0.0055, 0.525], 0.0009, 'tongue', { c: rgb(0x7d211b) });
  return k.build();
}

const snakeMotion: Animator = (r, s) => {
  const { w, time, seed } = s;
  const go = clamp01(s.speed / (r.unit * 0.12)) * Math.max(w.walk, w.run, w.forage, w.swim);
  const amp = 0.95 - 0.2 * go;
  // Heading along the body; a travelling wave carries every part through the same curves.
  const heading = (z: number): number => amp * Math.sin(z * 11 + s.phase * Math.PI * 2 + seed) * (1 - 0.35 * Math.max(0, z)) + (1 - go) * z * 2.6 * Math.sin(seed * 3);
  r.move('root', 0, -0.008 * w.swim, 0);
  r.rot('body', 0, heading(0));
  const raise = w.alert * 0.16 + w.idle * 0.02 + w.swim * 0.03;
  for (let i = 1; i <= SNAKE_JOINTS; i++) {
    const lift = i === SNAKE_JOINTS - 3 ? -raise * 2.2 : i === SNAKE_JOINTS - 2 ? -raise : i === SNAKE_JOINTS ? raise * 2.6 : 0;
    r.rot(`front${i}`, lift, heading(i * 0.05) - heading((i - 1) * 0.05));
    r.rot(`rear${i}`, 0, heading(-i * 0.05) - heading(-(i - 1) * 0.05));
  }
  r.scale('tongue', pulse(time, seed, 2.6, 0.18));
  r.rot('tongue', Math.sin(time * 40) * 0.4);
};

/* ---------------------------------------------------------------- stream fish (unit = length) */

interface FishOpts {
  st: Station[];
  paint: PaintFn;
  fin: Paint;
  pectoral: { at: V3; len: number; spread: number; fan: number };
  dorsal: Array<[number, number, number]>;
  anal: [number, number, number];
  eye: [number, number, number];
  tail: number;
  seg?: number;
}

function buildFish(o: FishOpts, lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.2);
  const y = 0.11;
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, y, 0.12);
  k.bone('head', 'body', 0, y, 0.2);
  k.bone('tail1', 'body', 0, y, 0);
  k.bone('tail2', 'tail1', 0, y, -0.17);
  k.bone('tail3', 'tail2', 0, y, -0.34);
  for (const [n, s] of [['L', 1], ['R', -1]] as const) k.bone(`pec${n}`, 'head', s * o.pectoral.at[0], o.pectoral.at[1], o.pectoral.at[2]);
  const boneAt = (z: number): string => (z < -0.3 ? 'tail3' : z < -0.13 ? 'tail2' : z < 0.04 ? 'tail1' : z < 0.22 ? 'body' : 'head');
  const body = k.loft(new Loft(o.st, o.st.map((s) => boneAt(s[0]))), o.seg ?? 12, 1, o.paint);
  const base = o.st[0];
  const cy = (base[1] + base[3]) / 2;
  // Forked or rounded caudal fin.
  k.sheet(2, 4, (u, v) => [0, cy + (v - 0.5) * (0.05 + u * 0.12), base[0] + 0.02 - u * (0.13 - o.tail * (1 - Math.abs(v - 0.5) * 2))], 'tail3', [1, 0, 0], () => ({ ...o.fin }));
  const vertical = (z0: number, z1: number, h: number, a: number) => {
    k.sheet(
      3,
      1,
      (u, v) => {
        const z = z0 + (z1 - z0) * u;
        const e = body.find(z, 1);
        const p = body.at(e.t, a, -0.006);
        return [0, p[1] + (a ? -1 : 1) * v * h * Math.sin(Math.min(1, u * 1.2 + 0.25) * Math.PI * 0.62), z - v * h * 0.55];
      },
      (u) => [[boneAt(z0 + (z1 - z0) * u), 1]],
      [1, 0, 0],
      () => ({ ...o.fin }),
    );
  };
  for (const [z0, z1, h] of o.dorsal) vertical(z0, z1, h, 0);
  vertical(o.anal[0], o.anal[1], o.anal[2], Math.PI);
  for (const s of [1, -1]) {
    const { at, len, spread, fan } = o.pectoral;
    k.sheet(2, 4, (u, v) => [s * (at[0] + u * len * spread), at[1] - 0.01 + (v - 0.5) * 0.05 * u * fan - u * 0.012, at[2] - u * len * (0.55 + 0.45 * Math.sin(v * Math.PI)) * 0.8 + (v - 0.5) * 0.05 * fan], `pec${s > 0 ? 'L' : 'R'}`, [s, 1, 0], () => ({ ...o.fin }));
    const e = body.find(o.eye[0], o.eye[1], o.st.length * 0.6);
    k.patch(body, e.t, s * e.a, o.eye[2], { c: rgb(0x9a8a5c), gloss: 0.8 }, { n: 8, lift: 0.001 });
    k.patch(body, e.t, s * e.a, o.eye[2] * 0.65, { c: INK, gloss: 0.95 }, { n: 8, lift: 0.002, dome: 0.3 });
  }
  return k.build();
}

const fishMotion =
  (benthic: boolean): Animator =>
  (r, s) => {
    const { w, time, seed } = s;
    const go = benthic ? clamp01(s.speed / (r.unit * 0.8)) : 0.35 + 0.65 * clamp01(s.speed / (r.unit * 3));
    const f = time * (benthic ? 9 : 6 + go * 7) + seed;
    r.move('root', 0, Math.sin(time * 1.3 + seed) * (benthic ? 0 : 0.02), 0);
    r.rot('body', 0, Math.sin(f) * 0.06 * go);
    r.rot('head', w.forage * (benthic ? 0.05 : 0.25), -Math.sin(f) * 0.07 * go);
    r.rot('tail1', 0, Math.sin(f - 0.8) * 0.16 * go);
    r.rot('tail2', 0, Math.sin(f - 1.6) * 0.26 * go);
    r.rot('tail3', 0, Math.sin(f - 2.5) * 0.38 * go);
    for (const [n, side] of [['L', 1], ['R', -1]] as const) r.rot(`pec${n}`, 0, side * ((benthic ? -0.2 : 0.35) + Math.sin(time * 5 + seed + side) * 0.18), side * (benthic ? -0.15 : 0.1));
  };

const daceTop = rgb(0x5f5439);
const dace: AnimalModel = {
  build: (cm) =>
    buildFish(
      {
        st: [
          [-0.38, 0.135, -0.38, 0.09, 0.012],
          [-0.27, 0.145, -0.27, 0.08, 0.022],
          [-0.12, 0.17, -0.12, 0.058, 0.04],
          [0.04, 0.188, 0.04, 0.042, 0.054],
          [0.18, 0.188, 0.18, 0.042, 0.058],
          [0.3, 0.175, 0.3, 0.052, 0.054],
          [0.4, 0.15, 0.4, 0.062, 0.043],
          [0.47, 0.122, 0.465, 0.078, 0.027],
          [0.5, 0.105, 0.49, 0.085, 0.01],
        ],
        paint: (p) => ({ c: mixRgb(mixRgb(daceTop, rgb(0x8d7c52), ramp(0.25, 0.42, p.s) * 0.6), rgb(0xc9c5b2), ramp(0.54, 0.64, p.s)), m: rgb(0x1e1a16), d: 0.034 - Math.abs(p.s - 0.5) * 0.42, spots: ramp(0.45, 0.3, p.s) * 0.55, gloss: 0.6 }),
        fin: { c: rgb(0xb0a47c), gloss: 0.5, streaks: 0.3 },
        pectoral: { at: [0.045, 0.075, 0.27], len: 0.14, spread: 0.7, fan: 1 },
        dorsal: [[0.04, -0.09, 0.09]],
        anal: [-0.12, -0.22, 0.075],
        eye: [0.41, 0.115, 0.017],
        tail: 0.055,
      },
      cm,
    ),
  animate: fishMotion(false),
  stride: 1,
};

const sculpin: AnimalModel = {
  build: (cm) =>
    buildFish(
      {
        st: [
          [-0.38, 0.09, -0.38, 0.05, 0.012],
          [-0.27, 0.1, -0.27, 0.042, 0.02],
          [-0.12, 0.125, -0.12, 0.03, 0.036],
          [0.04, 0.155, 0.04, 0.018, 0.058],
          [0.17, 0.175, 0.17, 0.012, 0.085],
          [0.28, 0.172, 0.28, 0.012, 0.112],
          [0.37, 0.15, 0.37, 0.016, 0.115],
          [0.44, 0.118, 0.44, 0.024, 0.09],
          [0.49, 0.082, 0.485, 0.038, 0.05],
          [0.5, 0.065, 0.497, 0.045, 0.02],
        ],
        seg: 14,
        paint: (p) => {
          const saddle = Math.sin(p.t * 2.7 + 0.6) > 0.35 && p.s < 0.42 ? 0.65 : 0;
          return { c: mixRgb(mixRgb(rgb(0x5d5340), rgb(0x3a3228), saddle), rgb(0xb5ab92), ramp(0.6, 0.78, p.s)), spots: ramp(0.7, 0.5, p.s) * 0.7, bars: ramp(0.6, 0.45, p.s) * 0.35, gloss: 0.4, grain: 0.4 };
        },
        fin: { c: rgb(0xa09372), gloss: 0.35, bars: 0.6, streaks: 0.2 },
        pectoral: { at: [0.095, 0.06, 0.2], len: 0.23, spread: 0.95, fan: 2.6 },
        dorsal: [[0.13, 0.0, 0.055], [-0.01, -0.3, 0.075]],
        anal: [-0.03, -0.28, 0.055],
        eye: [0.385, 0.146, 0.016],
        tail: -0.02,
      },
      cm,
    ),
  animate: fishMotion(true),
  stride: 1,
};

export const HERPS: Record<string, AnimalModel> = {
  wood_frog: woodFrog,
  spring_peeper: springPeeper,
  gray_treefrog: grayTreefrog,
  green_frog: greenFrog,
  spotted_salamander: spotted,
  red_backed_salamander: redback,
  eastern_newt: newt,
  wood_turtle: { build: buildTurtle, animate: turtleMotion, stride: 0.3, blend: 4 },
  garter_snake: { build: buildSnake, animate: snakeMotion, stride: 0.57, blend: 4 },
  blacknose_dace: dace,
  slimy_sculpin: sculpin,
};
