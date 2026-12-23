import { clamp01, Loft, MeshKit, mixRgb, ramp, rgb, type BuiltModel, type Paint, type PaintFn, type Rgb, type SheetPaint, type Station, type V3, type Weights } from './MeshKit';
import { gait, glance, pulse, type AnimalModel, type Animator } from './Rig';

const RAD = Math.PI / 180;
export const INK = rgb(0x17161a);
export const DARK_EYE: Paint = { c: rgb(0x0c0908), gloss: 0.95 };

export interface BirdSpec {
  /** Side-view outline with total length (bill tip to tail tip) = 1, standing or perched. */
  st: readonly Station[];
  /** First station of the neck and of the head. */
  neck: number;
  head: number;
  /** Long necks get a joint at every station. */
  longNeck?: boolean;
  rings?: number | readonly number[];
  seg?: number;
  /** Uprightness of the body axis when perched (degrees). */
  pitch: number;
  /** Pivot of the body (z, y). */
  body: [number, number];
  leg: { x: number; top: [number, number]; heel: [number, number]; r: number; tibia: number; toe: number; c: Rgb; feather: Rgb };
  bill: { from: [number, number]; to: [number, number]; h: number; w: number; hook?: number; upper: Rgb; lower?: Rgb };
  /** Null when the species places its own eyes. */
  eye: { at: [number, number]; r: number; ring?: Rgb; c?: Paint } | null;
  tail: { base: [number, number]; dir: number; len: number; w0: number; w1: number; shape: number; n?: number; rows?: number; top: SheetPaint; under: SheetPaint; /** Outer feathers get bones of their own, to spread in flight. */ fan?: boolean };
  wing: {
    span: number;
    chord: number;
    kind: 'round' | 'broad' | 'long' | 'point';
    root: [number, number];
    top: SheetPaint;
    under: SheetPaint;
    /** Leading and trailing edge at span fraction u, where none of the kinds will do. */
    outline?: (u: number) => [number, number];
    /** Length of the separated primary tips and their width at the end (fractions of span and chord). */
    hand?: [number, number];
  };
  /** Closed wing lying on the flank: from the wrist (t0) to the tail base (t1), between two angles (fractions of π). */
  fold: { t0: number; t1: number; back: [number, number]; belly: [number, number]; proj: number; rows?: readonly number[]; paint: SheetPaint };
  paint: PaintFn;
  extra?: (k: MeshKit, body: Loft) => void;
  tile?: number;
}

const WING_ROWS = [0, 0.1, 0.24, 0.42, 0.66, 0.9, 1] as const;

export function buildBird(b: BirdSpec, lengthCm: number): BuiltModel {
  const k = new MeshKit(lengthCm / 100, b.tile ?? 0.34);
  const [bz, by] = b.body;
  const mid = (i: number): [number, number] => [(b.st[i][0] + b.st[i][2]) / 2, (b.st[i][1] + b.st[i][3]) / 2];
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, by, bz);
  const names: string[] = b.st.map((_, i) => (i < b.neck ? 'body' : i < b.head ? 'neck' : 'head'));
  const [hz, hy] = mid(b.head);
  if (b.longNeck) {
    let parent = 'body';
    for (let i = b.neck; i < b.head; i++) {
      const [z, y] = mid(i);
      k.bone(`neck${i - b.neck}`, parent, 0, y, z);
      parent = names[i] = `neck${i - b.neck}`;
    }
    k.bone('head', parent, 0, hy, hz);
  } else {
    const [nz, ny] = mid(b.neck);
    k.bone('neck', 'body', 0, ny, nz);
    k.bone('head', 'neck', 0, hy, hz);
  }
  k.bone('jaw', 'head', 0, b.bill.from[1], b.bill.from[0] - b.bill.h);
  k.bone('tail', 'body', 0, b.tail.base[1], b.tail.base[0]);
  if (b.tail.fan) for (const n of ['tailL', 'tailR']) k.bone(n, 'tail', 0, b.tail.base[1], b.tail.base[0], -b.tail.dir * RAD);
  const [wz, wy] = b.wing.root;
  const pitch = -b.pitch * RAD;
  for (const [n, s] of [['L', 1], ['R', -1]] as const) {
    k.bone(`fold${n}`, 'body', s * 0.02, by + 0.03, bz);
    k.bone(`w${n}1`, 'body', s * 0.045, wy, wz, pitch);
    k.bone(`w${n}2`, `w${n}1`, s * (0.045 + b.wing.span * 0.42), wy, wz, pitch);
    k.bone(`leg${n}1`, 'root', s * b.leg.x, b.leg.top[1], b.leg.top[0]);
    k.bone(`leg${n}2`, `leg${n}1`, s * b.leg.x, b.leg.heel[1], b.leg.heel[0]);
  }

  const body = k.loft(new Loft(b.st, names), b.seg ?? 12, b.rings ?? 1, b.paint);

  // Bill: a tapering upper mandible, optionally hooked, over a hinged lower one.
  const { from, to, h, w, hook = 0, upper, lower = upper } = b.bill;
  const at = (f: number, dy = 0): V3 => [0, from[1] + (to[1] - from[1]) * f + dy, from[0] + (to[0] - from[0]) * f];
  k.tube(
    [
      [...at(-0.12, h * 0.15), h * 0.6, w],
      [...at(0.5, h * 0.12), h * 0.4, w * 0.6],
      [...at(0.9, -hook * 0.2), h * 0.22, w * 0.3],
      [...at(1, -hook), h * 0.05, w * 0.08],
    ],
    'head',
    5,
    1,
    () => ({ c: upper, gloss: 0.5 }),
  );
  k.spike(at(-0.1, -h * 0.35), at(0.93, -h * 0.12), Math.min(w, h) * 0.7, 'jaw', { c: lower, gloss: 0.45 });

  if (b.eye) {
    const e = body.find(b.eye.at[0], b.eye.at[1], b.head);
    for (const s of [1, -1]) {
      if (b.eye.ring) k.patch(body, e.t, s * e.a, b.eye.r * 1.34, { c: b.eye.ring }, { n: 8, lift: 0.0015 });
      k.patch(body, e.t, s * e.a, b.eye.r, b.eye.c ?? DARK_EYE, { n: 8, lift: 0.003, dome: 0.5 });
    }
  }

  // Tail: one flat fan of feathers.
  const { base, dir, len, w0, w1, shape, n = 4, rows = 1 } = b.tail;
  const cd = Math.cos(dir * RAD);
  const sd = Math.sin(dir * RAD);
  k.sheet(
    rows,
    n,
    (u, v) => {
      const c = v * 2 - 1;
      const width = w0 + (w1 - w0) * u;
      const l = u * len * (1 - shape * c * c);
      const drop = 0.3 * width * c * c;
      return [c * width, base[1] - sd * l - cd * drop, base[0] - cd * l + sd * drop];
    },
    b.tail.fan
      ? (_u, v) => {
          const c = v * 2 - 1;
          return [['tail', 1 - Math.abs(c)], [c > 0 ? 'tailL' : 'tailR', Math.abs(c)]];
        }
      : 'tail',
    [0, cd, -sd],
    b.tail.top,
    b.tail.under,
    (u, v) => [u * 1.2, v * 0.8],
  );

  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    openWing(k, b, s, side);
    foldedWing(k, b, body, s, `fold${side}`);
    const { x, top, heel, r, tibia, toe, c, feather } = b.leg;
    const upperBone = `leg${side}1`;
    const lowerBone = `leg${side}2`;
    const X = s * x;
    k.tube(
      [
        [X * 0.9, top[1] + tibia * 0.5, top[0], tibia, tibia * 0.8],
        [X, (top[1] + heel[1]) / 2, (top[0] + heel[0]) / 2, tibia * 0.62, tibia * 0.5],
        [X, heel[1], heel[0], r * 1.2],
      ],
      upperBone,
      4,
      1,
      () => ({ c: feather, grain: 0.3 }),
    );
    const legPaint: Paint = { c, gloss: 0.3 };
    k.spike([X, heel[1], heel[0]], [X, r, 0], r * 1.1, lowerBone, legPaint, r * 0.9);
    for (const f of [-0.5, 0, 0.5]) k.spike([X, r, 0], [X + Math.sin(f) * toe, 0, Math.cos(f) * toe], r * 0.9, lowerBone, legPaint);
    k.spike([X, r, 0], [X, 0, -toe * 0.62], r * 0.9, lowerBone, legPaint);
  }
  b.extra?.(k, body);
  return k.build();
}

/** Outline of a spread wing: leading and trailing edge (chord fractions) at span fraction u. */
const WING_SHAPES: Record<BirdSpec['wing']['kind'], (u: number) => [number, number]> = {
  round: (u) => [0.3 + 0.32 * Math.sin(Math.min(1, u * 1.8) * Math.PI * 0.5) - 0.75 * u ** 3.2, -0.62 - 0.08 * u + 0.36 * u ** 4],
  broad: (u) => [0.28 + 0.3 * Math.sin(Math.min(1, u * 1.9) * Math.PI * 0.5) - 0.42 * u ** 4, -0.62 - 0.12 * Math.sin(u * Math.PI) + 0.18 * u ** 4],
  long: (u) => [0.26 + 0.42 * Math.sin(Math.min(1, u * 1.9) * Math.PI * 0.5) - 0.62 * u ** 3, -0.6 - 0.06 * Math.sin(u * Math.PI) + 0.1 * u ** 4],
  point: (u) => [0.28 + 0.44 * Math.sin(Math.min(1, u * 1.9) * Math.PI * 0.5) - 1.12 * u ** 2.6, -0.6 + 0.2 * u - 0.12 * u ** 4],
};

function openWing(k: MeshKit, b: BirdSpec, s: number, n: string): void {
  const { span, chord, kind, root, top, under } = b.wing;
  const shape = b.wing.outline ?? WING_SHAPES[kind];
  const fingers = kind === 'broad' || kind === 'long';
  const reach = fingers ? 0.8 : 1;
  const ca = Math.cos(b.pitch * RAD);
  const sa = Math.sin(b.pitch * RAD);
  // Flat wing coordinates (outboard, up, forward) tilted onto the perched body axis.
  const place = (x: number, y: number, z: number): V3 => [s * x, root[1] + y * ca + z * sa, root[0] + z * ca - y * sa];
  const point = (u: number, v: number): V3 => {
    const [le, te] = shape(u);
    const z = (le + (te - le) * v) * chord;
    return place(0.045 + span * u, chord * 0.12 * Math.sin(Math.PI * Math.min(1, v * 1.3)) * (1 - u * 0.6) + 0.004, z);
  };
  const weights = (u: number): Weights => {
    const t = ramp(0.3, 0.54, u);
    return [
      [`w${n}1`, 1 - t],
      [`w${n}2`, t],
    ];
  };
  k.sheet(5, 2, (u, v) => point(u * reach, v), (u) => weights(u * reach), [0, ca, -sa], (u, v, p) => top(u * reach, v, p), (u, v, p) => under(u * reach, v, p), (u, v) => [v * 1.1, u * 2.4]);
  if (!fingers) return;
  // Separated primary tips of soaring birds.
  const [reachOut, tipWidth] = b.wing.hand ?? [kind === 'long' ? 0.27 : 0.23, 0.105];
  const [le, te] = shape(0.8);
  for (let i = 0; i < 5; i++) {
    const v0 = (i + 0.04) / 5;
    const v1 = (i + 0.96) / 5;
    const len = [0.86, 1, 0.98, 0.86, 0.68][i] * reachOut;
    const back = [0.1, 0.02, -0.1, -0.24, -0.4][i];
    k.sheet(
      1,
      1,
      (u, v) => {
        const root0 = (le + (te - le) * (v0 + (v1 - v0) * v)) * chord;
        const narrow = (v - 0.5) * (te - le) * chord * tipWidth;
        const z = u === 0 ? root0 : (le + (te - le) * (v0 + v1) * 0.5) * chord + narrow + back * u * chord * 0.5;
        return place(0.045 + span * (0.775 + len * u), 0.004 + 0.012 * u * u, z);
      },
      () => weights(1),
      [0, ca, -sa],
      (u, _v, p) => top(0.8 + 0.2 * u, v0, p),
      (u, _v, p) => under(0.8 + 0.2 * u, v0, p),
      (u, v) => [v * 0.3, u * 0.4],
    );
  }
}

function foldedWing(k: MeshKit, b: BirdSpec, body: Loft, s: number, bone: string): void {
  const { t0, t1, back, belly, proj, paint, rows = WING_ROWS } = b.fold;
  const { base, dir, w0 } = b.tail;
  const n = rows.length;
  const f = (i: number, v: number): V3 => {
    if (i >= n) {
      const z = base[0] - Math.cos(dir * RAD) * proj;
      const y = base[1] - Math.sin(dir * RAD) * proj;
      return [s * (w0 * 0.35 + v * 0.012), y + 0.012 - v * 0.02, z];
    }
    const u = rows[i];
    const open = Math.sin(Math.min(1, u * 3.2 + 0.12) * Math.PI * 0.5);
    const a0 = back[0] + (back[1] - back[0]) * u;
    const a1 = belly[0] + (belly[1] - belly[0]) * u;
    const half = ((a1 - a0) / 2) * open;
    const edge = v > 0.01 && v < 0.99 ? Math.sin(Math.PI * v) : 0;
    const lift = edge ? edge * 0.02 * (u === 0 ? 0.2 : 1) + 0.002 : -0.003;
    return body.at(t0 + (t1 - t0) * u, s * ((a0 + a1) / 2 + (v - 0.5) * 2 * half) * Math.PI, lift);
  };
  k.sheet(n, 3, (u, v) => f(Math.round(u * n), v), bone, [s, 0.2, 0], (u, v, p) => paint(rows[Math.round(u * n)] ?? 1.25, v, p), null, (u, v) => [u * 1.8, v * 0.7]);
}

export interface BirdMotion {
  pitch: number;
  /** Wing beats per second and stroke half-angle (radians). */
  hz: number;
  amp: number;
  /** Share of time gliding: 0 steady flapping, 1 soaring. */
  glide?: number;
  hop?: boolean;
  /** Extra body, neck and head bend that bring the bill to the ground. */
  forage: [number, number, number];
  neckBones?: number;
  /** How deep the body floats below its feet-origin when swimming (body lengths). */
  draft?: number;
  tail?: 'flick' | 'pump';
  /** Climbs trunks: the perch is a vertical bark surface in front of the bird. */
  clings?: boolean;
  trailLegs?: boolean;
  /** How far behind the hips the feet are carried in flight (body lengths). */
  trail?: number;
  still?: boolean;
  /** Clings head down, belly to the bark, as nuthatches do; drawn with the bark behind it. */
  headDown?: boolean;
  /** Tilt of the face when perched, where it differs from the body's (degrees). */
  facePitch?: number;
  /** How far the wings are held above level (radians), at the shoulder and again at the wrist. */
  raise?: [number, number];
  /** Bend of neck and head (radians) that carries them stretched out in flight. */
  stretch?: [number, number];
  /** Spread of the outer tail feathers in flight (radians). */
  fan?: number;
}

/** Bursts of rapid blows against bark, head cocked back in between. */
function hammer(time: number, seed: number): number {
  return pulse(time, seed, 2.4, 0.4) > 0.05 ? 0.5 + 0.5 * Math.sin(time * 48) : -0.35;
}

export function birdAnimator(m: BirdMotion): Animator {
  const pitch = m.pitch * RAD;
  const glide = m.glide ?? 0;
  const face = (m.facePitch ?? m.pitch) * RAD;
  const [raise, raiseTip] = m.raise ?? [0.1, 0.03];
  const [reachNeck, reachHead] = m.stretch ?? [0, 0];
  const [fb, fn, fh] = m.forage;
  return (r, s) => {
    const { w, time, seed } = s;
    const fly = ramp(0.12, 0.7, w.fly);
    const rest = 1 - fly;
    const moving = clamp01(s.speed / (r.unit * 0.6)) * (w.walk + w.run + w.forage);
    const look = glance(time, seed, m.still ? 3.4 : 1.3);
    const lookUp = glance(time, seed + 0.4, m.still ? 4.1 : 1.7);
    const peck = m.still ? 0.5 + 0.5 * Math.sin(time * 0.5) : pulse(time, seed, 1.5, 0.45);
    const down = w.forage * (1 - moving * 0.7) * (0.35 + 0.65 * peck);

    // Bursts of wing beats separated by closed-wing or gliding spells.
    const cycle = Math.sin(time * (0.8 + glide) + seed * 9);
    const beat = glide >= 1 ? ramp(0.82, 1, cycle) * 0.8 : glide > 0 ? ramp(glide * 2 - 1.25, glide * 2 - 0.75, cycle) : 1;
    const f = time * m.hz * Math.PI * 2 + seed * 20;
    const flap = Math.sin(f) * m.amp * beat + raise;
    const wrist = Math.sin(f - 0.9) * m.amp * 0.55 * beat + raiseTip;
    for (const [n, side] of [['L', 1], ['R', -1]] as const) {
      r.scale(`w${n}1`, fly);
      r.scale(`fold${n}`, rest);
      r.rot(`w${n}1`, Math.cos(f) * 0.16 * beat, 0, side * flap);
      r.rot(`w${n}2`, 0, 0, side * wrist);
    }

    const sing = w.sing;
    const quaver = sing * (0.5 + 0.5 * Math.sin(time * 23)) * pulse(time, seed, 2.6, 0.72);
    const hop = m.hop ? Math.sin((s.phase - Math.floor(s.phase)) * Math.PI) * 0.16 * moving : Math.abs(Math.sin(s.phase * Math.PI * 2)) * 0.012 * moving;
    const float = Math.sin(time * 3 + seed) * 0.004 * w.swim - (m.draft ?? 0) * w.swim;
    r.move('root', 0, hop * rest + float - Math.sin(f) * 0.02 * beat * fly, 0);
    if (m.headDown) r.rot('root', 0, Math.PI * rest);
    const breath = Math.sin(time * (m.still ? 1.6 : 4) + seed * 5) * 0.008;
    const strike = m.clings ? w.forage * hammer(time, seed) : 0;
    r.rot('body', pitch * fly + fb * down + breath * rest - sing * 0.12 - (m.clings ? 0 : w.alert * 0.12) + strike * 0.12, look * 0.08 * rest);
    const bob = m.hop ? 0 : Math.sin(s.phase * Math.PI * 4) * 0.12 * moving;
    if (m.neckBones) {
      const each = 1 / m.neckBones;
      for (let i = 0; i < m.neckBones; i++) {
        // In flight a long neck folds back into an S.
        const tuck = m.stretch ? reachNeck * each : ([-1.0, -0.9, 0.9, 1.0, 0.4][i] ?? 0);
        r.rot(`neck${i}`, fn * down * each + tuck * fly + bob * each - w.alert * 0.05, look * 0.12 * (w.idle + w.alert));
      }
      r.rot('head', fh * down - (m.stretch ? -reachHead : pitch + 0.4) * fly, look * 0.5 * (w.idle + w.alert));
    } else {
      const level = -face * fly;
      r.rot('neck', level * 0.45 + reachNeck * fly + fn * down + bob - sing * 0.12 + strike * 0.25, look * 0.4 * rest * (1 - w.forage));
      r.rot(
        'head',
        level * 0.5 + reachHead * fly + fh * down - bob - sing * (0.28 + quaver * 0.1) + strike * 0.3 + lookUp * 0.12 * rest,
        look * (m.still ? 0.9 : 0.55) * rest * (1 - w.forage * 0.6),
        look * lookUp * 0.2 * rest,
      );
    }
    r.rot('jaw', 0.06 * w.alert + quaver * 0.45);

    const flick = m.tail === 'flick' ? pulse(time, seed, 4.5, 0.22) : m.tail === 'pump' ? 0.5 + 0.5 * Math.sin(time * 5) : 0;
    r.rot('tail', flick * 0.45 * rest - strike * 0.05);

    if (m.fan) {
      r.rot('tailL', 0, -m.fan * fly);
      r.rot('tailR', 0, m.fan * fly);
    }

    for (const [n, off] of [['L', 0], ['R', 0.5]] as const) {
      const [swing, lift] = gait(s.phase + (m.hop ? 0 : off), 0.55);
      const step = m.hop ? 0 : moving;
      const kick = w.swim * Math.sin(time * 5 + off * Math.PI * 2) * 0.5;
      r.rot(`leg${n}1`, -swing * 0.5 * step - lift * 0.35 * step + (m.trailLegs ? 1.45 : 0.9) * fly + kick);
      r.rot(`leg${n}2`, lift * 1.1 * step + (m.trail ? 1.15 : m.trailLegs ? 0.05 : -1.2) * fly);
      r.scale(`leg${n}1`, m.trailLegs ? 1 : 1 - 0.75 * fly);
      r.move(`leg${n}1`, 0, 0.03 * fly, -(m.trail ?? 0) * fly);
    }
  };
}

export const bird = (spec: BirdSpec, motion: BirdMotion, stride = 0.6): AnimalModel => ({ build: (cm) => buildBird(spec, cm), animate: birdAnimator(motion), stride });

/** Scales an outline about each ring's middle: >1 plumper, <1 slimmer. */
export const girth = (st: readonly Station[], k: number, from = 0, to = 99): Station[] =>
  st.map((s, i) => {
    if (i < from || i > to) return s;
    const cz = (s[0] + s[2]) / 2;
    const cy = (s[1] + s[3]) / 2;
    return [cz + (s[0] - cz) * k, cy + (s[1] - cy) * k, cz + (s[2] - cz) * k, cy + (s[3] - cy) * k, s[4] * k];
  });

type Extra = Omit<Paint, 'c'>;

export const plain =
  (c: Rgb, extra: Extra = {}): SheetPaint =>
  () => ({ c, grain: 0.35, ...extra });

/** Closed wing: coverts shading into darker flight feathers with pale edges; `bars` marks pale wingbar rows. */
export const foldPaint =
  (coverts: Rgb, flight: Rgb, edge: Rgb, bars: readonly number[] = [], extra: Extra = {}): SheetPaint =>
  (u, v) => {
    const c = mixRgb(coverts, flight, ramp(0.25, 0.75, u * 0.8 + v * 0.35));
    const bar = bars.some((b) => Math.abs(b - u) < 0.02);
    const pale = u > 0.3 && u < 1.1 ? (Math.abs(v - 1 / 3) < 0.1 ? 0.35 : 0.06) : 0;
    return { c: mixRgb(c, edge, pale), m: edge, d: bar && v > 0.05 && v < 0.95 ? 0.06 : -0.05, grain: 0.35, streaks: u > 0.4 ? 0.2 : 0.05, ...extra };
  };

export const openTop =
  (coverts: Rgb, flight: Rgb, extra: Extra = {}): SheetPaint =>
  (u, v) => ({ c: mixRgb(coverts, flight, ramp(0.2, 0.6, v * 0.8 + u * 0.5)), grain: 0.35, ...extra });

export const openUnder =
  (lining: Rgb, flight: Rgb, extra: Extra = {}): SheetPaint =>
  (u, v) => ({ c: mixRgb(lining, flight, ramp(0.25, 0.7, v * 0.8 + u * 0.3)), grain: 0.3, ...extra });
