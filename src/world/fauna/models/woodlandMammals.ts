import { mixRgb, ramp, rgb, type MeshKit, type PaintFn, type Station, type V3 } from './MeshKit';
import { buildQuad, fur, quadAnimator, type QuadSpec } from './quadKit';
import type { AnimalModel, Animator } from './Rig';
import { redSquirrel, RODENT, rodentLegs } from './smallMammals';

/** Small mammals. All are drawn with the head and body one unit long, as the red squirrel is. */

const pink = rgb(0xc99a8b);

/** Takes an outline and changes height, width and head: `head` swells the last rings about their middles. */
const build = (st: readonly Station[], tall: number, wide: number, head: number, from: number): Station[] =>
  st.map((s, i) => {
    const k = i >= from ? head : 1;
    const cy = ((s[1] + s[3]) / 2) * tall;
    const cz = (s[0] + s[2]) / 2;
    return [cz + (s[0] - cz) * k, cy + (s[1] * tall - cy) * k, cz + (s[2] - cz) * k, Math.max(0.02, cy + (s[3] * tall - cy) * k), s[4] * wide * k];
  });

/* ---------------------------------------------------------------- eastern gray squirrel */

const grey = rgb(0x85817a);
const belly = rgb(0xe3e1da);
export const graySquirrel: QuadSpec = {
  ...redSquirrel,
  st: build(RODENT, 1.02, 0.97, 0.98, 7),
  paint: (p) => {
    // Pepper-and-salt grey, washed with brown on the face, back and feet; no dark line at the white belly.
    const c = mixRgb(mixRgb(rgb(0x7a6a56), grey, ramp(0.02, 0.24, p.s)), rgb(0x9c7f5e), ramp(6.6, 8.6, p.t) * ramp(0.2, 0.4, p.s) * 0.6);
    return fur(c, { m: belly, d: p.t > 10.2 && p.s < 0.6 ? -1 : (p.s - (p.t > 6.5 ? 0.7 : 0.62)) * 0.2, grain: 0.45, streaks: ramp(0.6, 0.2, p.s) * -0.12 });
  },
  ...rodentLegs(rgb(0x8d8374), 1.02, belly),
  tail: {
    seg: 8,
    rings: 2,
    blend: 0.05,
    // As long as the body and wider than it.
    pts: [
      [0, 0.17, -0.38, 0.05, 0.05],
      [0, 0.17, -0.52, 0.058, 0.085],
      [0, 0.255, -0.66, 0.068, 0.135],
      [0, 0.44, -0.73, 0.07, 0.165],
      [0, 0.65, -0.7, 0.067, 0.16],
      [0, 0.82, -0.6, 0.054, 0.13],
      [0, 0.89, -0.48, 0.03, 0.07],
      [0, 0.885, -0.43, 0.003, 0.006],
    ],
    // Grey-brown core, dark band, then the broad frost of white hair tips that rims it like smoke.
    paint: (p) => {
      const edge = 1 - Math.abs(p.s - 0.5) * 2;
      return fur(mixRgb(mixRgb(rgb(0x8a7f70), rgb(0x3e3a37), ramp(0.3, 0.55, edge) * 0.7), rgb(0xe6e3dc), ramp(0.68, 0.95, edge)), { grain: 0.7 });
    },
  },
  ear: { at: [0.052, 0.462, 0.275], h: 0.1, w: 0.042, out: 0.35, back: 0.12, turn: 0.55, round: 0.65, outer: rgb(0x8c7c69), inner: rgb(0xd4cbbb) },
  eye: { at: [0.385, 0.384], r: 0.0165, ring: rgb(0xd8d0c0), lift: 0.001 },
};

/* ---------------------------------------------------------------- northern flying squirrel */

const glideBrown = rgb(0x8d6f55);
const underGrey = rgb(0xd0cbc2);
const flyingSquirrel: QuadSpec = {
  ...redSquirrel,
  st: build(RODENT, 0.9, 1.08, 1.06, 6),
  paint: (p) => fur(mixRgb(rgb(0x7d6350), glideBrown, ramp(0.05, 0.35, p.s)), { m: underGrey, d: p.t > 10.2 && p.s < 0.6 ? -1 : (p.s - 0.6) * 0.2, grain: 0.32, streaks: Math.max(0, 0.03 - Math.abs(p.s - 0.57)) * 14 }),
  ...rodentLegs(rgb(0x8f7763), 0.9, rgb(0x8f7763)),
  tail: {
    seg: 8,
    rings: 1,
    blend: 0.04,
    // Flat as a feather and carried straight out.
    pts: [
      [0, 0.14, -0.38, 0.04, 0.045],
      [0, 0.13, -0.5, 0.028, 0.068],
      [0, 0.125, -0.65, 0.024, 0.088],
      [0, 0.125, -0.85, 0.023, 0.092],
      [0, 0.125, -1.04, 0.021, 0.084],
      [0, 0.125, -1.16, 0.014, 0.055],
      [0, 0.125, -1.21, 0.003, 0.012],
    ],
    paint: (p) => fur(mixRgb(rgb(0x7b6350), rgb(0xa8988a), ramp(0.55, 0.8, p.s)), { grain: 0.6 }),
  },
  ear: { at: [0.056, 0.41, 0.28], h: 0.09, w: 0.044, out: 0.5, back: 0.15, turn: 0.55, round: 0.9, outer: rgb(0x8a7260), inner: rgb(0xc8b19f) },
  // Night eyes, half as wide again as a day squirrel's.
  eye: { at: [0.382, 0.345], r: 0.0285, lift: 0.001 },
  extra: (k) => patagium(k),
};

const SIDES = [['L', 1], ['R', -1]] as const;
/** The gliding skin from wrist to ankle, on bones of its own so it can be put away. */
function patagium(k: MeshKit): void {
  for (const [n, s] of SIDES) {
    k.bone(`glide${n}`, 'hips', s * 0.09, 0.2, -0.06);
    const edge = (u: number): [number, number] => [0.285 + 0.06 * u - 0.075 * Math.sin(u * Math.PI), 0.275 - u * 0.7];
    k.sheet(
      5,
      2,
      (u, v) => {
        const [x, z] = edge(u);
        const root = 0.05 + 0.05 * Math.sin(u * Math.PI);
        return [s * (root + (x - root) * v), 0.205 + 0.03 * Math.sin(v * Math.PI) + 0.012 * v, z * (0.94 + 0.06 * v)];
      },
      `glide${n}`,
      [0, 1, 0],
      (_u, v) => fur(mixRgb(glideBrown, rgb(0x4a3d33), ramp(0.7, 1, v)), { grain: 0.35 }),
      () => fur(underGrey, { grain: 0.3 }),
    );
  }
}

const flyingWalk = quadAnimator(flyingSquirrel, { sitsUp: true, swing: 0.6, bounds: true, arch: 0.35, tailUp: -0.1, tailSway: 0.08 });
/** In the air it is a kite: limbs flung wide, skin taut, tail a rudder. */
const flyingMotion: Animator = (r, s) => {
  flyingWalk(r, s);
  const f = ramp(0.08, 0.6, s.w.fly);
  for (const [n, side] of SIDES) {
    r.scale(`glide${n}`, f);
    if (f < 0.01) continue;
    const trim = Math.sin(s.time * 3 + s.seed) * 0.05;
    r.rot(`glide${n}`, 0, 0, side * (0.1 + trim) * f);
    r.rot(`f${n}1`, 0, side * -0.62 * f, side * 1.5 * f);
    r.rot(`f${n}2`, 0, 0, side * 0.1 * f);
    r.rot(`h${n}1`, 0, side * 0.55 * f, side * 1.5 * f);
    r.rot(`h${n}2`, 0, 0, side * 0.1 * f);
    r.rot(`h${n}3`, 0, 0, side * 0.1 * f);
  }
  if (f < 0.01) return;
  r.rot('hips', -0.12 * f);
  r.rot('tail1', -0.06 * f, Math.sin(s.time * 2.3 + s.seed) * 0.12 * f);
};
export const flying: AnimalModel = { build: (cm) => buildQuad(flyingSquirrel, cm), animate: flyingMotion, stride: (0.8 * flyingSquirrel.ref) / 100 };

/* ---------------------------------------------------------------- deer mouse */

const mouseBrown = rgb(0x8d6a4e);
const mouseLimb = (r: number): Pick<QuadSpec, 'fore' | 'hind'> => {
  const { fore, hind } = rodentLegs(belly, r, belly);
  const paint: PaintFn = (p) => fur(mixRgb(pink, belly, ramp(0.03, 0.12, p.y)));
  return { fore: { ...fore, paint }, hind: { ...hind, paint } };
};
export const deerMouse: QuadSpec = {
  ...redSquirrel,
  st: build(RODENT, 1.02, 1.02, 1.2, 6),
  paint: (p) => fur(mixRgb(rgb(0x6e523e), mouseBrown, ramp(0.05, 0.4, p.s)), { m: belly, d: (p.s - (p.t > 7 ? 0.62 : 0.58)) * 0.2, grain: 0.3 }),
  mounds: [{ c: [0.055, 0.32, 0.37], r: [0.036, 0.045, 0.05], k: 0.03 }],
  ...mouseLimb(0.82),
  tail: {
    seg: 5,
    rings: 1,
    blend: 0.03,
    // As long as the mouse, thin, dark above and white below.
    pts: [
      [0, 0.15, -0.41, 0.03],
      [0, 0.1, -0.54, 0.0195],
      [0, 0.055, -0.74, 0.0165],
      [0, 0.04, -0.98, 0.0135],
      [0, 0.055, -1.2, 0.0105],
      [0, 0.085, -1.36, 0.004],
    ],
    paint: (p) => fur(p.s < 0.5 ? rgb(0x59463a) : belly, { m: belly, d: (p.s - 0.45) * 0.1 }),
  },
  ear: { cup: 0.7, at: [0.075, 0.46, 0.255], h: 0.165, w: 0.082, out: 0.55, back: 0.2, turn: 0.5, round: 1, outer: rgb(0x84695a), inner: rgb(0xc7a393) },
  eye: { at: [0.392, 0.392], r: 0.0315, lift: 0.001 },
};

/* ---------------------------------------------------------------- meadow vole */

const voleBrown = rgb(0x5f4c3b);
export const meadowVole: QuadSpec = {
  ...redSquirrel,
  // A furred sausage: no neck, blunt nose, ears sunk in the coat, half a tail.
  st: [
    [-0.44, 0.17, -0.43, 0.09, 0.055],
    [-0.395, 0.27, -0.39, 0.045, 0.118],
    [-0.26, 0.345, -0.26, 0.032, 0.157],
    [-0.08, 0.36, -0.09, 0.034, 0.16],
    [0.08, 0.35, 0.08, 0.044, 0.15],
    [0.19, 0.342, 0.19, 0.062, 0.138],
    [0.27, 0.338, 0.275, 0.09, 0.128],
    [0.34, 0.326, 0.345, 0.115, 0.118],
    [0.4, 0.296, 0.4, 0.128, 0.099],
    [0.447, 0.254, 0.445, 0.138, 0.07],
    [0.475, 0.22, 0.47, 0.15, 0.042],
    [0.486, 0.2, 0.482, 0.168, 0.014],
  ],
  paint: (p) => fur(mixRgb(mixRgb(rgb(0x4d3d30), voleBrown, ramp(0.05, 0.4, p.s)), rgb(0x9a948a), ramp(0.6, 0.82, p.s)), { grain: 0.55, streaks: ramp(0.5, 0.2, p.s) * 0.2 }),
  mounds: [],
  ...(() => {
    const { fore, hind } = rodentLegs(rgb(0x5d5148), 0.8, rgb(0x6d645b));
    const low = (y: number) => y * 0.72;
    return { fore: { ...fore, pts: fore.pts.map((p) => [p[0], low(p[1]), p[2], p[3], p[4]] as const) }, hind: { ...hind, pts: hind.pts.map((p) => [p[0], low(p[1]), p[2], p[3], p[4]] as const), foot: { ...hind.foot!, len: 0.12 } } };
  })(),
  tail: {
    seg: 5,
    blend: 0.03,
    pts: [
      [0, 0.12, -0.41, 0.03],
      [0, 0.085, -0.5, 0.02],
      [0, 0.05, -0.62, 0.0165],
      [0, 0.036, -0.75, 0.012],
      [0, 0.034, -0.82, 0.003],
    ],
    paint: (p) => fur(mixRgb(rgb(0x43362c), rgb(0x8a8078), ramp(0.5, 0.75, p.s))),
  },
  ear: { cup: 0.6, at: [0.085, 0.3, 0.285], h: 0.036, w: 0.042, out: 0.6, back: 0.4, round: 1, outer: rgb(0x54453a), inner: rgb(0x83705f) },
  eye: { at: [0.408, 0.236], r: 0.0135, lift: 0.001 },
};

/* ---------------------------------------------------------------- star-nosed mole */

const moleBlack = rgb(0x322d2c);
const paddle = rgb(0xb98a7c);
export const starNosedMole: QuadSpec = {
  ...redSquirrel,
  seg: 12,
  st: [
    [-0.46, 0.15, -0.45, 0.09, 0.05],
    [-0.41, 0.235, -0.405, 0.05, 0.11],
    [-0.28, 0.292, -0.28, 0.036, 0.148],
    [-0.1, 0.302, -0.1, 0.034, 0.156],
    [0.07, 0.29, 0.07, 0.04, 0.15],
    [0.19, 0.27, 0.19, 0.055, 0.135],
    [0.27, 0.246, 0.275, 0.075, 0.108],
    [0.335, 0.216, 0.34, 0.09, 0.08],
    [0.39, 0.186, 0.395, 0.1, 0.055],
    [0.44, 0.166, 0.44, 0.106, 0.036],
    [0.478, 0.158, 0.478, 0.11, 0.0265],
    [0.49, 0.155, 0.49, 0.113, 0.024],
  ],
  paint: (p) => (p.t > 10.6 ? { c: rgb(0xd08a86), gloss: 0.2 } : fur(mixRgb(moleBlack, rgb(0x4a423d), ramp(0.6, 0.9, p.s)), { grain: 0.3, gloss: -0.9 })),
  mounds: [],
  fore: {
    x: 0.1,
    joints: [1, 2],
    blend: 0.05,
    // Spades for hands, set close behind the head and turned palm out.
    pts: [
      [0.24, 0.15, 0.06, 0.05, 0.085],
      [0.262, 0.1, 0.045, 0.042, 0.135],
      [0.285, 0.055, 0.034, 0.03, 0.165],
      [0.29, 0.04, 0.032, 0.026, 0.17],
    ],
    foot: { len: 0.095, w: 0.055, h: 0.024 },
    paint: (p) => ({ c: mixRgb(paddle, moleBlack, ramp(0.06, 0.11, p.y)), grain: 0.3, gloss: 0.08 }),
  },
  hind: {
    x: 0.09,
    joints: [1, 2],
    blend: 0.05,
    pts: [
      [-0.3, 0.13, 0.065, 0.04, 0.08],
      [-0.27, 0.08, 0.042, 0.033, 0.1],
      [-0.31, 0.038, 0.024, 0.022, 0.108],
      [-0.312, 0.025, 0.021, 0.021, 0.108],
    ],
    foot: { len: 0.13, w: 0.03, h: 0.018, heel: 0.008 },
    paint: (p) => ({ c: mixRgb(paddle, moleBlack, ramp(0.04, 0.08, p.y)), grain: 0.3, gloss: 0.08 }),
  },
  tail: {
    seg: 7,
    blend: 0.02,
    // Pinched at the root, fat in the middle where winter fat is kept.
    pts: [
      [0, 0.12, -0.42, 0.024],
      [0, 0.095, -0.5, 0.026],
      [0, 0.07, -0.62, 0.044],
      [0, 0.055, -0.76, 0.046],
      [0, 0.05, -0.9, 0.034],
      [0, 0.05, -1.02, 0.017],
      [0, 0.052, -1.1, 0.003],
    ],
    paint: () => fur(rgb(0x3f3632), { grain: 0.6, bars: 0.35 }),
  },
  // No ear shows; the flap is lost in the fur.
  ear: { cup: 0.3, at: [0.09, 0.2, 0.25], h: 0.008, w: 0.008, out: 0.6, back: 0.4, round: 1, outer: moleBlack, inner: moleBlack },
  eye: { at: [0.375, 0.158], r: 0.0058, lift: 0.0008 },
  extra: (k) => {
    // Twenty-two pink feelers, eleven to a side, ringing the nostrils.
    for (let i = 0; i < 22; i++) {
      const a = ((i + 0.5) / 22) * Math.PI * 2;
      const long = 0.046 + 0.008 * Math.sin(i * 2.4);
      const at = (r: number, z: number): V3 => [Math.sin(a) * r, 0.134 + Math.cos(a) * r, z];
      k.spike(at(0.017, 0.488), at(0.017 + long, 0.515), 0.0072, 'head', { c: rgb(0xdb8f8c), gloss: 0.3 }, 0.0035);
    }
    for (const [n, s] of SIDES) for (let j = 0; j < 4; j++) k.spike([s * (0.135 + j * 0.024), 0.022, 0.375], [s * (0.13 + j * 0.029), 0.006, 0.425 - Math.abs(j - 1.5) * 0.008], 0.008, `f${n}3`, { c: rgb(0xcdb9a6), gloss: 0.3 });
  },
};
