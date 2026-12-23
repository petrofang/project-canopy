import type { Season } from '../../../sim/Types';
import { Loft, mixRgb, ramp, rgb, type MeshKit, type PaintFn, type Station, type V3 } from './MeshKit';
import { fur, type QuadSpec } from './quadKit';

const INK = rgb(0x1b1613);

/** Hooved leg colours: coat above, `low` below the knee, dark cloven hoof. */
const hooved =
  (coat: ReturnType<typeof rgb>, low: ReturnType<typeof rgb>, from: number, to: number, hoof: number): PaintFn =>
  (p) =>
    p.y < hoof ? { c: INK, gloss: 0.25 } : fur(mixRgb(coat, low, ramp(from, to, p.y)));

/* ---------------------------------------------------------------- white-tailed deer */

/** Where the head is carried, from where its outline was drawn (m). */
const HEAD = { y: -0.075, z: -0.04 };

/** Adult doe, or a buck with hard antlers; reddish in summer, grey-brown from autumn. */
export function deer(look: { grey: boolean; buck: boolean }): QuadSpec {
  const coat = rgb(look.grey ? 0x83735f : 0x9a7150);
  const back = rgb(look.grey ? 0x695b4b : 0x835b3e);
  const white = rgb(0xdcd7ca);
  const thick = look.buck ? 1.22 : 1;
  const st: Station[] = [
    [-0.625, 0.79, -0.6, 0.68, 0.045],
    [-0.57, 0.9, -0.575, 0.6, 0.102],
    [-0.445, 0.962, -0.475, 0.585, 0.136],
    [-0.25, 0.957, -0.275, 0.605, 0.132],
    [-0.06, 0.936, -0.08, 0.572, 0.146],
    [0.12, 0.932, 0.11, 0.508, 0.163],
    [0.28, 0.957, 0.27, 0.482, 0.15],
    [0.4, 0.985, 0.44, 0.54, 0.12],
    // A slim neck, about a third as long as the trunk and little more than a hand deep behind the jaw.
    [0.468, 1.02, 0.535, 0.745, 0.078 * thick],
    [0.534, 1.09, 0.606, 0.908, 0.055 * thick],
    [0.594, 1.178, 0.654, 1.044, 0.043 * thick],
    ...[
      [0.678, 1.33, 0.755, 1.138, 0.051],
      [0.752, 1.355, 0.815, 1.132, 0.0615],
      [0.825, 1.327, 0.862, 1.133, 0.056],
      [0.895, 1.268, 0.912, 1.13, 0.0385],
      [0.962, 1.219, 0.957, 1.118, 0.0315],
      [1.014, 1.184, 0.994, 1.109, 0.0285],
      [1.035, 1.158, 1.018, 1.121, 0.014],
    ].map(([z, y, z1, y1, w]) => [z + HEAD.z, y + HEAD.y, z1 + HEAD.z, y1 + HEAD.y, w]),
    // Swollen with the rut in autumn.
  ].map((s, i) => (look.buck && i >= 8 && i <= 10 ? [s[0], s[1] + 0.014, s[2] + 0.02, s[3] - 0.032, s[4]] : s));
  return {
    ref: 166,
    tile: 0.24,
    chest: 5,
    neck: 8,
    head: 11,
    st,
    seg: 16,
    rings: [1, 2, 2, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 1, 1],
    paint: (p) => {
      let c = mixRgb(back, coat, ramp(0.02, 0.32, p.s));
      // Belly, inner rump, throat patch, chin, and the ring behind the black nose.
      c = mixRgb(c, white, ramp(0.8, 0.94, p.s) * ramp(6.6, 5.6, p.t));
      c = mixRgb(c, white, ramp(0.7, 0.2, p.t) * ramp(0.3, 0.5, p.s));
      c = mixRgb(c, white, ramp(0.7, 0.82, p.s) * ramp(9.9, 10.7, p.t) * ramp(12.6, 11.9, p.t));
      c = mixRgb(c, white, ramp(0.62, 0.76, p.s) * ramp(13.2, 14.2, p.t));
      c = mixRgb(c, white, ramp(14.7, 15.2, p.t) * ramp(16.1, 15.6, p.t) * 0.9);
      c = mixRgb(c, rgb(0x54422f), ramp(11.8, 12.6, p.t) * ramp(14.6, 13.6, p.t) * ramp(0.24, 0.06, p.s) * 0.6);
      const nose = Math.min((p.t - 15.75) * 0.03, (0.74 - p.s) * 0.08);
      return fur(c, { m: INK, d: nose, gloss: p.t > 15.9 && p.s < 0.74 ? 0.4 : -0.5 });
    },
    mounds: [
      { c: [0.105, 0.72, 0.13], r: [0.062, 0.17, 0.24], k: 0.09 },
      { c: [0.036, 1.19 + HEAD.y, 0.79 + HEAD.z], r: [0.03, 0.05, 0.055], k: 0.03 },
    ],
    fore: {
      x: 0.09,
      joints: [2, 4],
      blend: 0.075,
      pts: [
        [0.36, 0.79, 0.1, 0.045, 0.075],
        [0.345, 0.655, 0.088, 0.046, 0.09],
        [0.292, 0.535, 0.053, 0.037, 0.092],
        [0.296, 0.4, 0.033, 0.026, 0.085],
        [0.306, 0.302, 0.029, 0.0265, 0.083],
        [0.298, 0.19, 0.0165, 0.0155, 0.081],
        [0.299, 0.09, 0.021, 0.02, 0.081],
        [0.322, 0.04, 0.022, 0.022, 0.081],
        [0.338, 0.0, 0.033, 0.026, 0.081],
      ],
      paint: hooved(coat, mixRgb(coat, rgb(0xb8a68c), 0.35), 0.5, 0.2, 0.042),
    },
    hind: {
      x: 0.088,
      joints: [2, 4],
      blend: 0.085,
      pts: [
        [-0.45, 0.84, 0.14, 0.055, 0.066],
        [-0.415, 0.7, 0.128, 0.056, 0.082],
        [-0.36, 0.565, 0.075, 0.044, 0.09],
        [-0.455, 0.44, 0.042, 0.028, 0.086],
        [-0.54, 0.345, 0.036, 0.0235, 0.082],
        [-0.515, 0.2, 0.02, 0.017, 0.08],
        [-0.5, 0.092, 0.0215, 0.02, 0.08],
        [-0.472, 0.04, 0.024, 0.022, 0.08],
        [-0.458, 0.0, 0.033, 0.026, 0.08],
      ],
      paint: hooved(coat, mixRgb(coat, rgb(0xb8a68c), 0.35), 0.55, 0.2, 0.042),
    },
    tail: {
      blend: 0.03,
      pts: [
        [0, 0.88, -0.565, 0.03, 0.03],
        [0, 0.825, -0.632, 0.028, 0.046],
        [0, 0.72, -0.665, 0.026, 0.052],
        [0, 0.635, -0.668, 0.018, 0.034],
        [0, 0.59, -0.664, 0.004, 0.007],
      ],
      // Brown above, white below: the flag only shows when it is raised.
      paint: (p) => fur(back, { m: white, d: (p.s - 0.42) * 0.1 }),
    },
    ear: { at: [0.042, 1.335 + HEAD.y, 0.716 + HEAD.z], h: 0.19, w: 0.05, out: 1.02, back: 0.34, turn: 0.35, round: 0.2, outer: back, inner: rgb(0xc9bca8) },
    eye: { at: [0.842 + HEAD.z, 1.262 + HEAD.y], r: 0.0148, ring: mixRgb(coat, white, 0.35), lift: 0.002 },
    extra: look.buck ? buckAntlers : undefined,
  };
}

function buckAntlers(k: MeshKit): void {
  const base = rgb(0x6d5438);
  const ivory = rgb(0xc2b393);
  const paint: PaintFn = (p) => ({ c: mixRgb(base, ivory, ramp(0.6, 4, p.t)), grain: 0.25, gloss: 0.12 });
  for (const s of [1, -1]) {
    // One main beam sweeping out, back and then forward over the face, with tines rising from it.
    k.rod(
      [
        [s * 0.034, 1.34, 0.755, 0.021],
        [s * 0.062, 1.42, 0.705, 0.018],
        [s * 0.13, 1.51, 0.665, 0.017],
        [s * 0.2, 1.565, 0.72, 0.0155],
        [s * 0.225, 1.585, 0.83, 0.0125],
        [s * 0.195, 1.6, 0.93, 0.008],
        [s * 0.16, 1.62, 0.985, 0.002],
      ].map(([x, y, z, r]) => [x, y + HEAD.y, z + HEAD.z, r] as const),
      'head',
      6,
      paint,
    );
    const tines: Array<[V3, V3, number]> = [
      [[s * 0.05, 1.385, 0.728], [s * 0.052, 1.475, 0.795], 0.01],
      [[s * 0.15, 1.525, 0.67], [s * 0.165, 1.685, 0.715], 0.0135],
      [[s * 0.21, 1.57, 0.755], [s * 0.215, 1.715, 0.82], 0.0125],
      [[s * 0.222, 1.588, 0.865], [s * 0.205, 1.7, 0.9], 0.01],
    ];
    const on = ([x, y, z]: V3): V3 => [x, y + HEAD.y, z + HEAD.z];
    for (const [a, b, r] of tines) k.spike(on(a), on(b), r, 'head', { c: mixRgb(base, ivory, 0.5), gloss: 0.12 }, 0, { c: ivory, gloss: 0.15 });
  }
}

/** Half of the deer met in autumn are antlered bucks. */
export const deerLook = (season: Season, seed: number): string => {
  const grey = season === 'autumn' || season === 'winter';
  const buck = season === 'autumn' && Math.floor(Math.abs(seed) * 7.13) % 2 === 1;
  return `${grey ? 'grey' : 'red'}${buck ? '_buck' : ''}`;
};

/* ---------------------------------------------------------------- moose */

export function moose(antlers: boolean): QuadSpec {
  const coat = rgb(0x584538);
  const dark = rgb(0x44352b);
  const pale = rgb(0xa39480);
  const leg = hooved(coat, pale, 1.12, 0.78, 0.075);
  return {
    ref: 309,
    tile: 0.36,
    chest: 5,
    neck: 8,
    head: 11,
    seg: 16,
    legSeg: 7,
    rings: [1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 2, 1, 2, 2, 1, 1, 1],
    st: [
      [-1.0, 1.36, -0.98, 1.22, 0.06],
      [-0.95, 1.5, -0.95, 1.09, 0.155],
      [-0.75, 1.61, -0.78, 1.02, 0.215],
      [-0.45, 1.645, -0.48, 1.0, 0.24],
      [-0.1, 1.68, -0.12, 0.965, 0.272],
      [0.2, 1.785, 0.16, 0.925, 0.288],
      [0.44, 1.935, 0.42, 0.905, 0.262],
      [0.66, 1.955, 0.7, 0.98, 0.215],
      [0.87, 1.865, 0.94, 1.17, 0.168],
      [1.06, 1.795, 1.13, 1.345, 0.135],
      [1.23, 1.81, 1.27, 1.425, 0.12],
      [1.38, 1.84, 1.4, 1.44, 0.118],
      [1.53, 1.785, 1.53, 1.425, 0.1],
      [1.69, 1.695, 1.66, 1.385, 0.08],
      [1.85, 1.615, 1.78, 1.32, 0.08],
      [1.985, 1.525, 1.88, 1.235, 0.09],
      [2.065, 1.42, 1.965, 1.185, 0.083],
      [2.085, 1.33, 2.03, 1.205, 0.045],
    ],
    paint: (p) => {
      let c = mixRgb(coat, dark, ramp(0.35, 0.85, p.s));
      // Grizzled hump and nape, paler muzzle, dark face.
      c = mixRgb(c, rgb(0x6f5a48), ramp(4.4, 5.8, p.t) * ramp(10, 8.5, p.t) * ramp(0.42, 0.08, p.s) * 0.8);
      c = mixRgb(c, rgb(0x7a6756), ramp(13.2, 15.4, p.t) * 0.75);
      const nostril = p.t > 15 && p.t < 16.8 && Math.abs(p.x) > 0.03 ? 0.012 - Math.hypot((p.z - 2.03) * 0.8, p.y - 1.4) * 0.35 : -1;
      return fur(c, { m: INK, d: nostril, grain: 0.36, gloss: -0.65 });
    },
    mounds: [
      { c: [0.0, 1.8, 0.55], r: [0.11, 0.2, 0.26], k: 0.12 },
      { c: [0.17, 1.3, 0.15], r: [0.11, 0.3, 0.4], k: 0.12 },
    ],
    fore: {
      x: 0.17,
      joints: [2, 4],
      blend: 0.13,
      pts: [
        [0.54, 1.44, 0.2, 0.08, 0.15],
        [0.52, 1.2, 0.155, 0.08, 0.175],
        [0.45, 0.98, 0.088, 0.062, 0.175],
        [0.458, 0.74, 0.058, 0.047, 0.165],
        [0.48, 0.56, 0.056, 0.05, 0.162],
        [0.466, 0.36, 0.036, 0.033, 0.16],
        [0.464, 0.17, 0.043, 0.04, 0.16],
        [0.498, 0.075, 0.046, 0.044, 0.16],
        [0.525, 0, 0.068, 0.052, 0.16],
      ],
      paint: leg,
    },
    hind: {
      x: 0.165,
      joints: [2, 4],
      blend: 0.13,
      pts: [
        [-0.72, 1.42, 0.21, 0.085, 0.12],
        [-0.67, 1.2, 0.18, 0.085, 0.15],
        [-0.585, 0.99, 0.108, 0.068, 0.165],
        [-0.74, 0.79, 0.064, 0.049, 0.16],
        [-0.865, 0.63, 0.06, 0.046, 0.158],
        [-0.825, 0.4, 0.04, 0.035, 0.156],
        [-0.805, 0.17, 0.044, 0.041, 0.156],
        [-0.768, 0.075, 0.049, 0.045, 0.156],
        [-0.742, 0, 0.068, 0.052, 0.156],
      ],
      paint: leg,
    },
    tail: {
      seg: 6,
      blend: 0.05,
      pts: [
        [0, 1.42, -0.94, 0.05, 0.05],
        [0, 1.37, -1.02, 0.034, 0.045],
        [0, 1.3, -1.045, 0.024, 0.032],
        [0, 1.24, -1.045, 0.005, 0.008],
      ],
      paint: () => fur(dark),
    },
    ear: { at: [0.075, 1.85, 1.29], h: 0.27, w: 0.068, out: 0.78, back: 0.42, turn: 0.5, round: 0.2, outer: coat, inner: rgb(0x9a8a76) },
    eye: { at: [1.545, 1.675], r: 0.0195, lift: 0.001 },
    extra: (k) => {
      // The bell: a soft flap of hide and hair hanging from the throat.
      k.tube(
        [
          [0, 1.45, 1.2, 0.1, 0.035],
          [0, 1.34, 1.2, 0.085, 0.034],
          [0, 1.22, 1.185, 0.062, 0.03],
          [0, 1.12, 1.175, 0.044, 0.024],
          [0, 1.055, 1.172, 0.018, 0.012],
        ],
        'neck',
        7,
        1,
        () => fur(dark, { grain: 0.5 }),
      );
      if (antlers) palms(k);
    },
  };
}

/** Flattened, cupped blade that follows a spine: a moose's palm. */
class Blade extends Loft {
  private readonly spine: ReadonlyArray<readonly [V3, V3, number, number, number]>;

  /** Each entry: centre, width direction, half width, half thickness, cup depth (towards the inner side). */
  constructor(spine: ReadonlyArray<readonly [V3, V3, number, number, number]>, bone: string) {
    super(spine.map(([c, , w]) => [c[2], c[1] + w, c[2], c[1] - w, w * 0.2, c[0]]), bone);
    this.spine = spine;
  }

  override at(t: number, a: number, off = 0): V3 {
    const i = Math.min(this.spine.length - 2, Math.max(0, Math.floor(t)));
    const f = Math.min(1, Math.max(0, t - i));
    const ease = f * f * (3 - 2 * f);
    const lerp = (u: number, v: number, k = f) => u + (v - u) * k;
    const [c0, w0, h0, e0, u0] = this.spine[i];
    const [c1, w1, h1, e1, u1] = this.spine[i + 1];
    const c = c0.map((v, k) => lerp(v, c1[k])) as V3;
    const w = w0.map((v, k) => lerp(v, w1[k])) as V3;
    const d = c1.map((v, k) => v - c0[k]) as V3;
    const n: V3 = [d[1] * w[2] - d[2] * w[1], d[2] * w[0] - d[0] * w[2], d[0] * w[1] - d[1] * w[0]];
    const l = Math.hypot(...n) || 1;
    const inward = n[0] * c[0] > 0 ? -1 : 1;
    const half = lerp(h0, h1, ease) + off;
    const thick = lerp(e0, e1, ease) + off;
    const cup = lerp(u0, u1, ease);
    const across = Math.cos(a);
    const out = (thick * Math.sin(a) + cup * across * across) * inward;
    return [0, 1, 2].map((k) => c[k] + w[k] * half * across + (n[k] / l) * out) as V3;
  }
}

function palms(k: MeshKit): void {
  const bone = rgb(0x8f7a5c);
  const tip = rgb(0xcdbf9f);
  for (const s of [1, -1]) {
    // Thick beam straight out from the brow…
    k.rod([[s * 0.05, 1.84, 1.375, 0.05], [s * 0.16, 1.875, 1.385, 0.043], [s * 0.29, 1.905, 1.375, 0.04], [s * 0.4, 1.95, 1.345, 0.036]], 'head', 7, () => ({ c: bone, grain: 0.3, gloss: 0.08 }));
    // …opening into a broad palm that sweeps outward, back and up, cupped towards the head.
    const u = (x: number, y: number, z: number): V3 => {
      const l = Math.hypot(x, y, z);
      return [(s * x) / l, y / l, z / l];
    };
    const blade = new Blade(
      [
        [[s * 0.35, 1.93, 1.36], u(0.05, 0.3, 1), 0.045, 0.034, 0],
        [[s * 0.47, 1.97, 1.31], u(0.25, 0.22, 1), 0.16, 0.028, 0.02],
        [[s * 0.59, 2.05, 1.2], u(0.42, 0.2, 0.9), 0.25, 0.024, 0.06],
        [[s * 0.7, 2.18, 1.04], u(0.5, 0.24, 0.8), 0.29, 0.022, 0.08],
        [[s * 0.76, 2.33, 0.88], u(0.55, 0.3, 0.75), 0.25, 0.018, 0.06],
        [[s * 0.78, 2.45, 0.77], u(0.55, 0.3, 0.75), 0.13, 0.011, 0.01],
      ],
      'head',
    );
    k.loft(blade, 10, [1, 2, 2, 2, 1], (p) => ({ c: mixRgb(bone, tip, ramp(0.5, 5, p.t) * 0.6 + Math.abs(Math.cos(p.s * Math.PI)) ** 4 * 0.3), grain: 0.35, gloss: 0.08 }));
    // Short tines along the front, top and rear edges of the palm.
    const tine = (t: number, a: number, len: number, r: number) => {
      const root = blade.at(t, a, -r * 0.9);
      const edge = blade.at(t, a, 0.02);
      const l = Math.hypot(edge[0] - root[0], edge[1] - root[1], edge[2] - root[2]) || 1;
      const along = blade.at(Math.min(5, t + 0.2), a);
      const here = blade.at(t, a);
      const end: V3 = [0, 1, 2].map((i) => here[i] + ((edge[i] - root[i]) / l) * len + (along[i] - here[i]) * 0.7) as V3;
      end[1] += len * 0.3;
      k.spike(root, end, r, 'head', { c: mixRgb(bone, tip, 0.45), gloss: 0.08 }, r * 0.2, { c: tip, gloss: 0.12 });
    };
    for (const [t, len] of [[1.6, 0.07], [2.25, 0.11], [2.95, 0.085], [3.65, 0.12]] as const) tine(t, 0, len, 0.056);
    for (const [t, len] of [[3.5, 0.08], [4.3, 0.1]] as const) tine(t, Math.PI, len, 0.036);
    tine(4.5, 0.35, 0.11, 0.05);
    tine(4.7, 2.5, 0.09, 0.045);
    // Brow palm: a small fork reaching forward over the face.
    k.rod([[s * 0.33, 1.915, 1.38, 0.032], [s * 0.38, 1.94, 1.5, 0.028], [s * 0.4, 2.0, 1.61, 0.018], [s * 0.39, 2.07, 1.67, 0.003]], 'head', 5, () => ({ c: mixRgb(bone, tip, 0.35), gloss: 0.08 }));
    k.spike([s * 0.385, 1.95, 1.51], [s * 0.49, 2.04, 1.62], 0.022, 'head', { c: mixRgb(bone, tip, 0.4), gloss: 0.08 }, 0, { c: tip, gloss: 0.12 });
  }
}
