import type { BirdSpec } from './birdKit';
import { mixRgb, ramp, rgb, type Paint, type PaintFn, type Rgb, type SheetPaint } from './MeshKit';
import { middle, walk, type Step } from './outline';

const RAD = Math.PI / 180;

export interface PosedBird extends Pick<BirdSpec, 'neck' | 'head' | 'longNeck' | 'rings' | 'seg' | 'paint' | 'extra' | 'tile'> {
  start: [number, number];
  steps: readonly Step[];
  /** Uprightness of the body; defaults to the heading of the third ring. */
  pitch?: number;
  leg: BirdSpec['leg'];
  /** Length, depth and width in body lengths; `tilt` turns it from the line of the head (degrees, up positive). */
  bill: { len: number; h: number; w: number; tilt?: number; hook?: number; upper: Rgb; lower?: Rgb };
  /** Ring the eye sits on, and how far up (−1 belly – 1 back) it is. */
  eye: { t: number; up: number; r: number; ring?: Rgb; c?: Paint } | null;
  tail: Omit<BirdSpec['tail'], 'base' | 'dir'> & { dir?: number; inset?: number };
  wing: Omit<BirdSpec['wing'], 'root'> & { root?: [number, number] };
  fold: BirdSpec['fold'];
}

/** Completes a bird from its spine walk: bill, eye, tail and wing roots follow from the body, so posture can be changed freely. */
export function posed(o: PosedBird): BirdSpec {
  const st = walk(o.start, o.steps);
  const last = o.steps[o.steps.length - 1][1];
  const [nz, ny] = middle(st[st.length - 1]);
  const c = Math.cos(last * RAD);
  const s = Math.sin(last * RAD);
  const from: [number, number] = [nz - c * 0.008, ny - s * 0.008];
  const aim = (last + (o.bill.tilt ?? 0)) * RAD;
  const { len, h, w, hook, upper, lower } = o.bill;
  const h0 = o.steps[0][1] * RAD;
  const inset = o.tail.inset ?? 0.05;
  const [tz, ty] = middle(st[0]);
  const { dir = o.steps[0][1], ...tail } = o.tail;
  const [wz, wy] = middle(st[3]);
  const at = (t: number, up: number): [number, number] => {
    const i = Math.min(st.length - 2, Math.floor(t));
    const f = t - i;
    const q = st[i].map((v, k) => v + (st[i + 1][k] - v) * f);
    const [z, y] = middle(q);
    return [z + (q[0] - z) * up, y + (q[1] - y) * up];
  };
  return {
    ...o,
    st,
    pitch: o.pitch ?? o.steps[2][1],
    body: middle(st[2]),
    bill: { from, to: [from[0] + Math.cos(aim) * len, from[1] + Math.sin(aim) * len], h, w, hook, upper, lower },
    eye: o.eye && { at: at(o.eye.t, o.eye.up), r: o.eye.r, ring: o.eye.ring, c: o.eye.c },
    tail: { ...tail, dir, base: [tz + Math.cos(h0) * inset, ty + Math.sin(h0) * inset] },
    wing: { ...o.wing, root: o.wing.root ?? [wz + (st[3][0] - wz) * 0.42 - 0.02, wy + (st[3][1] - wy) * 0.42] },
  };
}

/** Back colour giving way to the underside between two girdle positions (0 back – 1 belly). */
export const twoTone =
  (back: Rgb, belly: Rgb, from: number, to: number, mark?: (p: Parameters<PaintFn>[0], base: Paint) => Paint): PaintFn =>
  (p) => {
    const base: Paint = { c: mixRgb(back, belly, ramp(from, to, p.s)), grain: 0.35 };
    return mark ? mark(p, base) : base;
  };

/** Plain sheet with one contrasting band from `a` to `b` along it. */
export const banded =
  (c: number, m: number, a: number, b: number, extra: Omit<Paint, 'c'> = {}): SheetPaint =>
  (u) => ({ c: rgb(c), m: rgb(m), d: Math.min(u - a, b - u) * 0.5, grain: 0.3, ...extra });
