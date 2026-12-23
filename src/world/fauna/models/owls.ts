import { bird, DARK_EYE, INK, openTop, openUnder, plain, type BirdSpec } from './birdKit';
import { mixRgb, ramp, rgb, type Loft, type MeshKit, type Paint } from './MeshKit';
import type { AnimalModel } from './Rig';

/** The great horned owl, big and horned, and the saw-whet, a round head on a robin-sized body. */

const WHITE = rgb(0xe6e1d4);

/** Yellow iris round a wide pupil, set on the front of the face. */
function stare(k: MeshKit, body: Loft, t: number, spread: number, r: number, iris: Paint): void {
  for (const s of [1, -1]) {
    const a = s * (Math.PI - spread);
    k.patch(body, t, a, r * 1.22, { c: rgb(0x17120f) }, { n: 8, lift: 0.003 });
    k.patch(body, t, a, r, iris, { n: 8, lift: 0.0055 });
    k.patch(body, t, a, r * 0.56, DARK_EYE, { n: 8, lift: 0.0085, dome: 0.3 });
  }
}

/* ---------------------------------------------------------------- great horned owl */

const hornBrown = rgb(0x6a5440);
const horned: BirdSpec = {
  st: [
    [-0.135, 0.13, -0.11, 0.075, 0.045],
    [-0.18, 0.215, -0.045, 0.062, 0.13],
    [-0.19, 0.355, 0.105, 0.12, 0.183],
    [-0.178, 0.49, 0.15, 0.275, 0.2],
    [-0.165, 0.59, 0.142, 0.45, 0.19],
    [-0.158, 0.655, 0.128, 0.56, 0.166],
    [-0.158, 0.755, 0.12, 0.69, 0.168],
    [-0.12, 0.845, 0.102, 0.8, 0.15],
    [-0.06, 0.885, 0.05, 0.86, 0.1],
    [-0.01, 0.884, 0.015, 0.872, 0.025],
  ],
  neck: 4,
  head: 5,
  seg: 14,
  rings: [1, 1, 1, 1, 1, 2, 2, 1, 1],
  pitch: 74,
  body: [-0.03, 0.3],
  leg: { x: 0.066, top: [0, 0.15], heel: [0, 0.05], r: 0.021, tibia: 0.056, toe: 0.08, c: rgb(0xb8a27e), feather: rgb(0xbda581) },
  bill: { from: [0.112, 0.712], to: [0.138, 0.678], h: 0.03, w: 0.018, hook: 0.022, upper: rgb(0x2b2a2c) },
  eye: null,
  tail: { base: [-0.12, 0.13], dir: 72, len: 0.24, w0: 0.06, w1: 0.1, shape: 0.1, top: plain(hornBrown, { bars: 0.9 }), under: plain(rgb(0xa08a6e), { bars: 0.75 }) },
  wing: { span: 1.06, chord: 0.5, kind: 'round', root: [-0.04, 0.48], top: openTop(hornBrown, rgb(0x5d4a39), { bars: 0.8 }), under: openUnder(rgb(0xc4ac88), rgb(0xab9676), { bars: 0.65 }) },
  fold: { t0: 4.1, t1: 0.2, back: [0.16, 0.05], belly: [0.55, 0.46], proj: 0.12, paint: (u, v) => ({ c: mixRgb(hornBrown, rgb(0x584636), u), grain: 0.6, bars: 0.75, spots: v < 0.6 && u < 0.6 ? 0.35 : 0 }) },
  paint: (p) => {
    const front = ramp(0.46, 0.62, p.s);
    if (p.t > 5.05) {
      // Rusty disc edged in black, with a white bib below the bill.
      const r = p.z > 0 ? Math.hypot(Math.abs(p.x) - 0.06, p.y - 0.73) : 0.2;
      const rust = mixRgb(rgb(0xb4784a), rgb(0x8c5c3b), ramp(0.045, 0.085, r));
      const chin = p.z > 0.06 ? ramp(0.66, 0.63, p.y) : 0;
      return { c: mixRgb(rust, WHITE, chin), m: mixRgb(hornBrown, INK, 0.35), d: chin > 0.5 ? -0.05 : r - 0.098, grain: 0.45, bars: r > 0.11 && chin < 0.5 ? 0.55 : 0 };
    }
    const bib = ramp(4.05, 4.5, p.t) * ramp(0.74, 0.86, p.s);
    // Fine bars straight across the whole front: never the barred owl's lengthwise streaks.
    return { c: mixRgb(mixRgb(hornBrown, rgb(0xc3a67e), front), WHITE, Math.max(bib, front * 0.18)), grain: 0.5, bars: (1 - bib) * (0.85 + front * 0.15) };
  },
  extra: (k, body) => {
    stare(k, body, 5.98, 0.36, 0.0225, { c: rgb(0xe2b21e), gloss: 0.8 });
    // Ear tufts, set wide and leaning out.
    for (const s of [1, -1]) {
      k.tube([[s * 0.072, 0.79, 0.05, 0.056, 0.046], [s * 0.106, 0.85, 0.032, 0.05, 0.04], [s * 0.136, 0.9, 0.008, 0.032, 0.026], [s * 0.16, 0.938, -0.02, 0.003, 0.003]], 'head', 5, 1, (p) => ({ c: mixRgb(hornBrown, INK, 0.05 + 0.45 * ramp(0.5, 0.8, p.s)), grain: 0.8, bars: 0.5 }));
    }
  },
};

/* ---------------------------------------------------------------- northern saw-whet owl */

const whetBrown = rgb(0x7a5638);
const sawWhet: BirdSpec = {
  // Head nearly as wide as the body is long, on a stub of a tail.
  st: [
    [-0.13, 0.145, -0.1, 0.08, 0.055],
    [-0.195, 0.24, -0.02, 0.055, 0.165],
    [-0.215, 0.375, 0.135, 0.11, 0.222],
    [-0.205, 0.495, 0.175, 0.27, 0.235],
    [-0.195, 0.575, 0.162, 0.44, 0.22],
    [-0.205, 0.64, 0.145, 0.535, 0.215],
    [-0.215, 0.765, 0.14, 0.68, 0.243],
    [-0.17, 0.885, 0.118, 0.815, 0.212],
    [-0.08, 0.945, 0.055, 0.902, 0.13],
    [-0.012, 0.945, 0.018, 0.93, 0.03],
  ],
  neck: 4,
  head: 5,
  seg: 14,
  rings: [1, 1, 1, 1, 1, 2, 2, 1, 1],
  pitch: 76,
  body: [-0.03, 0.29],
  leg: { x: 0.064, top: [0.005, 0.14], heel: [0.005, 0.05], r: 0.018, tibia: 0.045, toe: 0.07, c: rgb(0xcab795), feather: rgb(0xd3c3a5) },
  bill: { from: [0.136, 0.7], to: [0.158, 0.668], h: 0.026, w: 0.016, hook: 0.018, upper: rgb(0x26231f) },
  eye: null,
  tail: { base: [-0.13, 0.15], dir: 74, len: 0.2, w0: 0.055, w1: 0.075, shape: 0.08, top: (u) => ({ c: whetBrown, m: WHITE, d: 0.02 - Math.abs(u - 0.8) * 0.3, grain: 0.3 }), under: plain(rgb(0xa58d6c), { bars: 0.4 }) },
  wing: { span: 1.16, chord: 0.52, kind: 'round', root: [-0.05, 0.47], top: openTop(whetBrown, rgb(0x6a4c34), { spots: -0.5 }), under: openUnder(rgb(0xd6c6a8), rgb(0xab9473), { bars: 0.4 }) },
  fold: { t0: 4.1, t1: 0.2, back: [0.16, 0.05], belly: [0.54, 0.45], proj: 0.12, paint: (u, v) => ({ c: mixRgb(whetBrown, rgb(0x674930), u), grain: 0.4, spots: v > 0.5 || u > 0.4 ? -0.9 : 0 }) },
  paint: (p) => {
    const front = ramp(0.46, 0.6, p.s);
    if (p.t > 5.05) {
      const fromEye = p.z > 0 ? Math.hypot(Math.abs(p.x) - 0.076, p.y - 0.735) : 0.3;
      const disc = mixRgb(rgb(0xd9cbb0), rgb(0xa98864), ramp(0.05, 0.13, fromEye));
      return { c: mixRgb(disc, WHITE, ramp(0.045, 0.015, Math.abs(p.x) - Math.max(0, p.y - 0.72) * 0.75) * (p.z > 0.05 ? 1 : 0)), m: whetBrown, d: fromEye - 0.128, grain: 0.4, streaks: fromEye > 0.13 ? -0.6 : 0.25 };
    }
    // Broad chestnut streaks on white.
    return { c: mixRgb(whetBrown, rgb(0xd8c6ac), front), grain: 0.4, streaks: front * 1.15, spots: front < 0.4 ? -0.3 : 0 };
  },
  extra: (k, body) => {
    stare(k, body, 5.98, 0.36, 0.0325, { c: rgb(0xe6b820), gloss: 0.8 });
  },
};

export const OWLS: Record<string, AnimalModel> = {
  great_horned_owl: bird(horned, { pitch: 74, hz: 2.5, amp: 0.65, glide: 0.5, forage: [0.3, 0, 0.35], still: true, raise: [0.06, 0] }, 0.35),
  northern_saw_whet_owl: bird(sawWhet, { pitch: 76, hz: 6.5, amp: 0.8, glide: 0.25, forage: [0.3, 0, 0.35], still: true }, 0.35),
};
