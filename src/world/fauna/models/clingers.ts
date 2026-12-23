import { foldPaint, girth, INK, openTop, openUnder, bird, type BirdSpec } from './birdKit';
import { WOODPECKER, woodpecker } from './largeBirds';
import { mixRgb, ramp, rgb, type Rgb, type Station } from './MeshKit';
import { posed, twoTone } from './posed';
import type { AnimalModel } from './Rig';

/** The bark climbers that hang about a feeder: two woodpeckers that go up and two nuthatches that come down. */

const WHITE = rgb(0xe8e5dc);
const clear = -0.05;
const black = rgb(0x1a191a);

/* ---------------------------------------------------------------- downy and hairy: one plumage, two builds */

interface Pied {
  st: Station[];
  billLen: number;
  billH: number;
  /** The downy's outer tail feathers carry black ticks; the hairy's are clean. */
  ticked: boolean;
  span: number;
}

function pied(o: Pied): BirdSpec {
  const spec = woodpecker({
    st: o.st,
    billLen: o.billLen,
    back: black,
    eye: { c: rgb(0x1a0d08), gloss: 0.95 },
    under: openUnder(rgb(0xd5d2c8), rgb(0x5d5a56), { bars: 0.4 }),
    tail: (u, v) => ({ c: black, m: WHITE, d: Math.min(Math.abs(v - 0.5) - 0.2, 0.05), bars: o.ticked && Math.abs(v - 0.5) > 0.2 && u > 0.35 ? 0.6 : 0, grain: 0.25 }),
    // Black wing laddered with rows of white spots.
    fold: (u) => ({ c: black, spots: u > 0.08 ? -1.3 : 0, grain: 0.25 }),
    paint: ({ t, s }) => {
      if (t > 4.5) {
        // Black crown, white brow, black mask, white cheek, black moustache; a red dab on the cock's nape.
        const brow = t < 7.6 ? 0.02 - Math.abs(s - 0.286) * 0.28 : clear;
        const cheek = t < 8.6 ? 0.02 - Math.abs(s - 0.571) * 0.28 : clear;
        const throat = (s - 0.79) * 0.28;
        const nape = ramp(5.2, 5.7, t) * ramp(6.8, 6.3, t) * ramp(0.24, 0.16, s);
        const nostril = ramp(7.7, 8.1, t);
        return { c: mixRgb(mixRgb(black, rgb(0xc01c1c), nape), rgb(0xcfc7b4), nostril), m: WHITE, d: Math.max(brow, cheek, throat), grain: 0.3 };
      }
      // One clean white stripe down a black back; plain white below.
      const stripe = Math.min((0.17 - s) * 0.25, (4.2 - t) * 0.05);
      return { c: black, m: WHITE, d: Math.max(stripe, (s - 0.44 - ramp(3.4, 4.4, t) * 0.12) * 0.2), grain: 0.3 };
    },
  });
  return { ...spec, bill: { ...spec.bill, h: o.billH, w: o.billH * 0.62, upper: rgb(0x3b3b3e), lower: rgb(0x5d5b57) }, wing: { ...spec.wing, span: o.span, top: openTop(black, rgb(0x232223), { spots: -1.1 }) } };
}

/** Swells the head about its middle ring without moving the body. */
const headed = (st: readonly Station[], k: number): Station[] => girth(st, k, 5, 9);

// The downy is dumpy with a round head and a thorn of a bill; the hairy is drawn out, its bill as long as its head.
const downy = pied({ st: headed(girth(WOODPECKER, 1.2, 0, 5), 1.16), billLen: 0.068, billH: 0.028, ticked: true, span: 0.83 });
const hairy = pied({ st: headed(girth(WOODPECKER, 1.02, 0, 5), 1.0), billLen: 0.15, billH: 0.034, ticked: false, span: 0.78 });

/* ---------------------------------------------------------------- nuthatches (head down, bark behind at z = 0) */

interface NuthatchOpts {
  back: Rgb;
  belly: Rgb;
  bill: number;
  stout: number;
  tail: number;
  /** Black line through the eye, leaving a white brow under the cap. */
  eyeline: boolean;
  span: number;
}

function nuthatch(o: NuthatchOpts): BirdSpec {
  const k = o.stout;
  const flight = rgb(0x4b5663);
  return posed({
    start: [0.105, 0.225],
    steps: [
      [0, -76, 0.024, 0.026, 0.034],
      [0.07, -76, 0.062 * k, 0.066 * k, 0.074 * k],
      [0.095, -74, 0.092 * k, 0.096 * k, 0.112 * k],
      [0.105, -70, 0.1 * k, 0.106 * k, 0.12 * k],
      [0.09, -62, 0.09 * k, 0.1 * k, 0.108 * k],
      [0.065, -50, 0.08 * k, 0.086 * k, 0.092 * k],
      [0.06, -36, 0.074 * k, 0.074 * k, 0.082 * k],
      [0.055, -24, 0.062 * k, 0.056 * k, 0.064 * k],
      [0.038, -20, 0.036, 0.033, 0.036],
      [0.016, -20, 0.014, 0.014, 0.014],
    ],
    neck: 5,
    head: 6,
    seg: 14,
    rings: [1, 1, 1, 1, 1, 1, 1, 1, 1],
    pitch: -72,
    leg: { x: 0.052, top: [0.075, 0.03], heel: [0.03, 0.02], r: 0.0105, tibia: 0.032, toe: -0.06, c: rgb(0x4c443f), feather: o.belly },
    // Slightly upturned chisel, carried in line with the cap.
    bill: { len: o.bill, h: 0.028, w: 0.018, tilt: 5, upper: rgb(0x2d2f33), lower: rgb(0x7f858c) },
    eye: { t: 7.1, up: 0.16, r: 0.0125 },
    tail: { len: o.tail, w0: 0.034, w1: 0.05, shape: 0.05, top: (u, v) => ({ c: mixRgb(o.back, black, Math.abs(v - 0.5) > 0.2 ? 0.95 : 0), m: WHITE, d: Math.min(Math.abs(v - 0.5) - 0.24, u - 0.6) * 0.3, grain: 0.3 }), under: (u) => ({ c: black, m: WHITE, d: (u - 0.55) * 0.3 }) },
    wing: { span: o.span, chord: 0.36, kind: 'round', top: openTop(o.back, flight), under: openUnder(rgb(0xa7abb0), rgb(0x73787f)) },
    fold: { t0: 4, t1: 0.1, back: [0.2, 0.07], belly: [0.6, 0.44], proj: 0.12, paint: foldPaint(o.back, flight, rgb(0x9fb0c0)) },
    paint: twoTone(o.back, o.belly, 0.46, 0.58, (p, base) => {
      const face = ramp(4.3, 5, p.t);
      const c = mixRgb(base.c, WHITE, face * ramp(0.2, 0.27, p.s));
      const throat = o.eyeline ? ramp(4.6, 5.2, p.t) * ramp(0.6, 0.7, p.s) : 0;
      const vent = o.eyeline ? 0 : ramp(1.9, 1, p.t) * ramp(0.62, 0.8, p.s);
      const cap = Math.min(((o.eyeline ? 0.21 : 0.3) - p.s) * 0.28, (p.t - 3.7) * 0.05);
      const line = o.eyeline && p.t > 4.2 ? 0.02 - Math.abs(p.s - 0.429) * 0.28 : clear;
      return { ...base, c: mixRgb(mixRgb(c, WHITE, throat), rgb(0x9a5637), vent * 0.8), m: INK, d: Math.max(cap, line) };
    }),
  });
}

const whiteBreast = nuthatch({ back: rgb(0x6f8398), belly: rgb(0xe3e1da), bill: 0.135, stout: 1, tail: 0.28, eyeline: false, span: 0.795 });
const redBreast = nuthatch({ back: rgb(0x5f7689), belly: rgb(0xb8683a), bill: 0.105, stout: 1.08, tail: 0.24, eyeline: true, span: 0.86 });

const creeping = { pitch: -72, facePitch: -44, clings: true, headDown: true, hz: 11, amp: 0.9, glide: 0.35, forage: [0, 0, 0] as [number, number, number] };

export const CLINGERS: Record<string, AnimalModel> = {
  downy_woodpecker: bird(downy, { pitch: 80, hz: 9, amp: 0.85, glide: 0.45, forage: [0, 0, 0], clings: true }, 0.4),
  hairy_woodpecker: bird(hairy, { pitch: 80, hz: 7, amp: 0.85, glide: 0.45, forage: [0, 0, 0], clings: true }, 0.4),
  white_breasted_nuthatch: bird(whiteBreast, creeping, 0.4),
  red_breasted_nuthatch: bird(redBreast, { ...creeping, hz: 13 }, 0.4),
};
