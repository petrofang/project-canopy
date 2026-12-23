import { clamp01, Loft, MeshKit, mixRgb, ramp, rgb, type Paint, type PaintFn, type Rgb, type SheetPaint, type Station, type V3 } from './MeshKit';
import { gait, glance, pulse, type AnimalModel, type Animator } from './Rig';

const INK = rgb(0x14110f);
const SIDES = [['L', 1], ['R', -1]] as const;

/* ---------------------------------------------------------------- butterflies and moths (unit = body length) */

export type Outline = ReadonlyArray<readonly [number, number]>;

/** Smooth closed-form point along an outline, v from the leading to the trailing root edge. */
export function along(o: Outline, v: number): [number, number] {
  const n = o.length - 1;
  const t = v * n;
  const i = Math.min(n - 1, Math.floor(t));
  const f = t - i;
  const g = (k: number) => o[Math.min(n, Math.max(0, k))];
  const c = (d: 0 | 1): number => {
    const [a, b, e, h] = [g(i - 1)[d], g(i)[d], g(i + 1)[d], g(i + 2)[d]];
    return b + 0.5 * f * (e - a + f * (2 * a - 5 * b + 4 * e - h + f * (3 * (b - e) + h - a)));
  };
  return [c(0), c(1)];
}

export interface LepOpts {
  /** Outer edge of each wing (outboard, forward) from its root, front to back. */
  fore: Outline;
  hind: Outline;
  foreTop: SheetPaint;
  hindTop: SheetPaint;
  foreUnder: SheetPaint;
  hindUnder: SheetPaint;
  body: PaintFn;
  bodyR: number;
  antenna: 'club' | 'feather';
  antennaC: Rgb;
  /** Straight-edged marks on a wing: [outboard, forward] polygons. */
  marks?: Array<{ wing: 'fore' | 'hind'; pts: Array<[number, number]>; paint: Paint; side: 'top' | 'under' | 'both' }>;
  /** Round marks: outboard, forward, radius. */
  dots?: Array<{ wing: 'fore' | 'hind'; at: [number, number]; r: number; paint: Paint; side: 'top' | 'under' | 'both'; ry?: number }>;
  rows?: [number, number];
}

const LEP_Y = 0.2;

function buildLep(o: LepOpts, lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.6);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, LEP_Y, 0.1);
  k.bone('abdomen', 'body', 0, LEP_Y, 0);
  for (const [n, s] of SIDES) {
    k.bone(`fore${n}`, 'body', s * 0.03, LEP_Y + 0.06, 0.17);
    k.bone(`hind${n}`, 'body', s * 0.03, LEP_Y + 0.05, 0.08);
  }
  const r = o.bodyR;
  const st: Station[] = [
    [-0.46, 0.0, -0.46, 0, 0.25],
    [-0.38, 0.0, -0.38, 0, 0.6],
    [-0.2, 0.0, -0.2, 0, 0.78],
    [-0.02, 0.0, -0.02, 0, 0.7],
    [0.05, 0.0, 0.05, 0, 0.9],
    [0.17, 0.0, 0.17, 0, 1.2],
    [0.29, 0.0, 0.29, 0, 0.9],
    [0.34, 0.0, 0.34, 0, 0.55],
    [0.4, 0.0, 0.4, 0, 0.72],
    [0.47, 0.0, 0.47, 0, 0.35],
  ].map((s) => [s[0], LEP_Y + s[4] * r, s[2], LEP_Y - s[4] * r, s[4] * r]);
  k.loft(new Loft(st, st.map((_, i) => (i < 4 ? 'abdomen' : 'body'))), 8, 1, o.body);
  const [nu, nv] = o.rows ?? [5, 8];
  const root = { fore: [0.03, 0.17], hind: [0.03, 0.08] } as const;
  const height = { fore: 0.062, hind: 0.05 };
  for (const [n, s] of SIDES) {
    for (const w of ['fore', 'hind'] as const) {
      const [rx, rz] = root[w];
      const place = (x: number, z: number, lift = 0): V3 => [s * (rx + x), LEP_Y + height[w] + lift + 0.012 * Math.sin(Math.min(1, x) * Math.PI), rz + z];
      k.sheet(
        nu,
        nv,
        (u, v) => {
          const [x, z] = along(o[w], v);
          return place(x * u, z * u);
        },
        `${w}${n}`,
        [0, 1, 0],
        w === 'fore' ? o.foreTop : o.hindTop,
        w === 'fore' ? o.foreUnder : o.hindUnder,
        (u, v) => [u * 0.8, v * 1.4],
      );
      for (const m of o.marks ?? []) {
        if (m.wing !== w) continue;
        if (m.side !== 'under') k.poly(m.pts.map(([x, z]) => place(x, z, 0.007)), `${w}${n}`, [0, 1, 0], m.paint, true);
        if (m.side !== 'top') k.poly(m.pts.map(([x, z]) => place(x, z, -0.007)), `${w}${n}`, [0, -1, 0], m.paint, true);
      }
      for (const d of o.dots ?? []) {
        if (d.wing !== w) continue;
        const ring = (lift: number) => Array.from({ length: 9 }, (_, i) => place(d.at[0] + Math.cos((i / 9) * Math.PI * 2) * d.r, d.at[1] + Math.sin((i / 9) * Math.PI * 2) * (d.ry ?? d.r), lift));
        const l = 0.01 + 0.004 / (1 + d.r * 20);
        if (d.side !== 'under') k.poly(ring(l), `${w}${n}`, [0, 1, 0], d.paint, true);
        if (d.side !== 'top') k.poly(ring(-l), `${w}${n}`, [0, -1, 0], d.paint, true);
      }
    }
    const tip: V3 = [s * 0.26, LEP_Y + 0.12, 0.82];
    if (o.antenna === 'club') {
      const p: Paint = { c: o.antennaC };
      k.spike([s * 0.025, LEP_Y + 0.03, 0.44], tip, 0.007, 'body', p, 0.006);
      k.spike(tip, [tip[0] * 1.13, tip[1] + 0.012, tip[2] + 0.07], 0.014, 'body', p, 0.01);
    } else {
      k.sheet(4, 2, (u, v) => [s * (0.03 + u * 0.24), LEP_Y + 0.05 + u * 0.06, 0.44 + u * 0.2 + (v - 0.5) * 0.17 * Math.sin(Math.min(1, u * 0.9 + 0.12) * Math.PI)], 'body', [0, 1, 0], () => ({ c: o.antennaC, streaks: 0.4 }));
    }
    for (const [z, x] of [[0.26, 0.2], [0.16, 0.24], [0.08, 0.22]] as const) {
      const knee: V3 = [s * x * 0.7, LEP_Y * 0.62, z + (z - 0.14) * 0.6];
      k.spike([s * 0.05, LEP_Y - 0.03, z], knee, 0.011, 'body', { c: o.antennaC }, 0.009);
      k.spike(knee, [s * x, 0, z + (z - 0.14) * 1.6], 0.009, 'body', { c: o.antennaC });
    }
    k.blob([s * r * 0.55, LEP_Y + r * 0.12, 0.41], [r * 0.32, r * 0.38, r * 0.4], 'body', 6, 3, () => ({ c: rgb(0x1c1714), gloss: 0.7 }));
  }
  return k.build();
}

/** `rest`: wing angle above flat when settled; `bask` slowly opens and closes them. */
const lepMotion =
  (hz: number, rest: number, bask: number): Animator =>
  (r, s) => {
    const { w, time, seed } = s;
    const fly = ramp(0.1, 0.6, w.fly);
    const glide = Math.sin(time * 0.9 + seed * 5) > 0.72 ? 0.25 : 1;
    const f = time * hz * Math.PI * 2 + seed * 9;
    const beat = 0.45 + Math.sin(f) * 0.95 * glide;
    const settle = rest + bask * Math.sin(time * 0.7 + seed * 3) + pulse(time, seed, 6, 0.1) * 0.25 * (rest > 1 ? -1 : 1);
    const a = settle * (1 - fly) + beat * fly;
    r.move('root', 0, Math.sin(f) * -0.12 * fly, 0);
    r.rot('body', -0.25 * fly);
    r.rot('abdomen', 0.12 + 0.05 * Math.sin(f) * fly);
    for (const [n, side] of SIDES) {
      r.rot(`fore${n}`, 0, side * 0.12 * (1 - fly) * (rest > 1 ? 1.6 : 0), side * a);
      r.rot(`hind${n}`, 0, 0, side * (a * 0.96 + 0.02 - 0.12 * fly * Math.cos(f)));
    }
  };

export const lep = (o: LepOpts, hz: number, rest: number, bask: number): AnimalModel => ({ build: (cm) => buildLep(o, cm), animate: lepMotion(hz, rest, bask), stride: 1, blend: 6 });

export const velvet = (c: Rgb, extra: Omit<Paint, 'c'> = {}): Paint => ({ c, grain: 0.3, gloss: 0.08, ...extra });

const maroon = rgb(0x43201f);
const cloakEdge: SheetPaint = (u) => velvet(mixRgb(maroon, rgb(0x2a1517), ramp(0.5, 0.85, u)), { m: rgb(0xd3bd84), d: (u - 0.87) * 0.5, spots: u > 0.95 ? 0.3 : 0 });
const cloakUnder: SheetPaint = (u) => velvet(rgb(0x2a2422), { m: rgb(0xb3a27a), d: (u - 0.87) * 0.5, streaks: 0.5, bars: 0.3 });
const cloakFore: Outline = [[0.35, 0.42], [0.85, 0.62], [1.18, 0.6], [1.22, 0.42], [1.1, 0.24], [1.1, 0.02], [0.98, -0.2], [0.6, -0.26]];
const cloakHind: Outline = [[0.5, 0.05], [0.88, -0.12], [0.96, -0.4], [0.88, -0.62], [0.74, -0.86], [0.56, -0.8], [0.32, -0.78], [0.1, -0.6]];
const blueDots = (o: Outline, wing: 'fore' | 'hind', from: number, to: number, n: number): NonNullable<LepOpts['dots']> =>
  Array.from({ length: n }, (_, i) => {
    const [x, z] = along(o, from + ((to - from) * i) / (n - 1));
    return { wing, at: [x * 0.79, z * 0.79] as [number, number], r: 0.024, paint: velvet(rgb(0x5a76a8)), side: 'top' as const };
  });

const mourningCloak = lep(
  {
    fore: cloakFore,
    hind: cloakHind,
    foreTop: cloakEdge,
    hindTop: cloakEdge,
    foreUnder: cloakUnder,
    hindUnder: cloakUnder,
    body: () => velvet(rgb(0x2b1a18), { grain: 0.6 }),
    bodyR: 0.075,
    antenna: 'club',
    antennaC: rgb(0x2a211d),
    dots: [...blueDots(cloakFore, 'fore', 0.42, 0.88, 6), ...blueDots(cloakHind, 'hind', 0.2, 0.86, 7)],
    marks: [
      { wing: 'fore', side: 'top', paint: velvet(rgb(0xc9b57f)), pts: [[0.62, 0.5], [0.72, 0.53], [0.7, 0.42]] },
      { wing: 'fore', side: 'top', paint: velvet(rgb(0xc9b57f)), pts: [[0.86, 0.53], [0.95, 0.54], [0.93, 0.44]] },
    ],
    rows: [6, 10],
  },
  7,
  0.22,
  0.18,
);

const tigerYellow = rgb(0xd0b03e);
const swallowFore: Outline = [[0.4, 0.62], [1.05, 0.92], [1.45, 0.92], [1.46, 0.7], [1.3, 0.38], [1.16, 0.05], [1.02, -0.2], [0.6, -0.22]];
const swallowHind: Outline = [[0.55, 0.02], [0.92, -0.14], [0.98, -0.42], [0.92, -0.66], [0.8, -0.82], [0.76, -1.16], [0.64, -1.18], [0.56, -0.92], [0.3, -0.86], [0.12, -0.62]];
const stripe = (x0: number, z0: number, x1: number, z1: number, w: number): Array<[number, number]> => [[x0 - w, z0], [x0 + w, z0], [x1 + w * 0.25, z1], [x1 - w * 0.25, z1]];
const swallowtailMarks = (c: Paint): NonNullable<LepOpts['marks']> => [
  { wing: 'fore', side: 'both', paint: c, pts: stripe(0.36, 0.52, 0.42, -0.17, 0.05) },
  { wing: 'fore', side: 'both', paint: c, pts: stripe(0.62, 0.68, 0.64, 0.12, 0.045) },
  { wing: 'fore', side: 'both', paint: c, pts: stripe(0.86, 0.79, 0.84, 0.36, 0.04) },
  { wing: 'fore', side: 'both', paint: c, pts: stripe(1.06, 0.87, 1.0, 0.56, 0.035) },
  { wing: 'hind', side: 'both', paint: c, pts: stripe(0.26, 0.0, 0.5, -0.66, 0.045) },
];
const swallowtail = lep(
  {
    fore: swallowFore,
    hind: swallowHind,
    // Broad black outer margins broken by a row of yellow crescents; lighter below.
    foreTop: (u, v) => velvet(tigerYellow, { m: INK, d: Math.max((u - 0.84) * 0.5, v < 0.02 ? 0.03 : -1), streaks: 0.1 }),
    hindTop: (u, v) => velvet(tigerYellow, { m: INK, d: Math.max((u - 0.78) * 0.5, v > 0.93 ? 0.03 : -1), streaks: 0.1 }),
    foreUnder: (u, v) => velvet(rgb(0xd6c06a), { m: INK, d: Math.max(u > 0.98 ? 0.03 : (0.05 - Math.abs(u - 0.8)) * 0.4, v < 0.02 ? 0.02 : -1), streaks: 0.15 }),
    hindUnder: (u) => velvet(rgb(0xd6c06a), { m: INK, d: (0.06 - Math.abs(u - 0.8)) * 0.4, streaks: 0.15 }),
    body: (p) => velvet(rgb(0x1d1916), { m: rgb(0xc9ad4a), d: 0.05 - Math.abs(p.s - 0.62) * 0.3, grain: 0.5 }),
    bodyR: 0.085,
    antenna: 'club',
    antennaC: INK,
    marks: swallowtailMarks(velvet(INK)),
    dots: [
      ...[0.5, 0.58, 0.66, 0.74, 0.82].map((v) => {
        const [x, z] = along(swallowFore, v);
        return { wing: 'fore' as const, at: [x * 0.93, z * 0.93] as [number, number], r: 0.03, paint: velvet(tigerYellow), side: 'top' as const };
      }),
      ...[0.2, 0.3, 0.4, 0.78].map((v) => {
        const [x, z] = along(swallowHind, v);
        return { wing: 'hind' as const, at: [x * 0.9, z * 0.9] as [number, number], r: 0.04, paint: velvet(v > 0.7 ? rgb(0xb5552a) : tigerYellow), side: 'both' as const };
      }),
      ...[0.4, 0.7, 0.8].map((v) => {
        const [x, z] = along(swallowHind, v);
        return { wing: 'hind' as const, at: [x * 0.77, z * 0.77] as [number, number], r: 0.034, paint: velvet(rgb(0x4d6a96)), side: 'top' as const };
      }),
    ],
    rows: [6, 12],
  },
  5.5,
  0.3,
  0.25,
);

const arcticFore: Outline = [[0.4, 0.42], [0.95, 0.68], [1.25, 0.64], [1.28, 0.42], [1.16, 0.1], [0.98, -0.16], [0.6, -0.2]];
const arcticHind: Outline = [[0.5, 0.06], [0.9, -0.1], [1.0, -0.38], [0.9, -0.68], [0.66, -0.86], [0.34, -0.82], [0.1, -0.6]];
const arcticTop: SheetPaint = (u) => velvet(mixRgb(rgb(0x72695c), rgb(0x857a68), ramp(0.5, 0.9, u)), { m: rgb(0x453d35), d: (u - 0.93) * 0.4, streaks: 0.2 });
const arctic = lep(
  {
    fore: arcticFore,
    hind: arcticHind,
    foreTop: arcticTop,
    hindTop: arcticTop,
    foreUnder: (u) => velvet(rgb(0x7d7364), { bars: ramp(0.75, 1, u) * 0.6 + 0.1, grain: 0.5 }),
    // Lichen-mottled underside with a darker median band.
    hindUnder: (u) => velvet(mixRgb(rgb(0x847c6e), rgb(0x4d453c), ramp(0.3, 0.42, u) * ramp(0.75, 0.62, u) * 0.75), { bars: 0.55, spots: 0.45, grain: 0.7 }),
    body: () => velvet(rgb(0x3d362f), { grain: 0.7 }),
    bodyR: 0.085,
    antenna: 'club',
    antennaC: rgb(0x5a4a3c),
    dots: [{ wing: 'fore', at: [0.95, 0.4], r: 0.035, paint: velvet(rgb(0x2b2521)), side: 'both' }],
  },
  9,
  1.46,
  0,
);

const copperFore: Outline = [[0.4, 0.4], [0.85, 0.62], [1.05, 0.56], [1.06, 0.34], [0.96, 0.06], [0.8, -0.14], [0.5, -0.18]];
const copperHind: Outline = [[0.45, 0.06], [0.76, -0.08], [0.84, -0.32], [0.76, -0.58], [0.6, -0.72], [0.32, -0.7], [0.1, -0.52]];
const copperTop: SheetPaint = (u, v) => velvet(mixRgb(rgb(0x57464a), rgb(0x5e4d68), ramp(0.2, 0.7, u) * (1 - v * 0.4)), { gloss: 0.38, m: rgb(0xb7ad9c), d: (u - 0.95) * 0.3 });
const speck = (wing: 'fore' | 'hind', pts: Array<[number, number]>, side: 'top' | 'under'): NonNullable<LepOpts['dots']> => pts.map((at) => ({ wing, at, r: 0.024, paint: velvet(rgb(0x2b2422)), side }));
const bogCopper = lep(
  {
    fore: copperFore,
    hind: copperHind,
    foreTop: copperTop,
    hindTop: copperTop,
    foreUnder: () => velvet(rgb(0xc9bfa8)),
    // Orange zigzag along the hindwing margin.
    hindUnder: (u) => velvet(rgb(0xcdc4ae), { m: rgb(0xb8652c), d: (0.05 - Math.abs(u - 0.9)) * 0.3 }),
    body: (p) => velvet(mixRgb(rgb(0x3c3230), rgb(0xbdb39c), ramp(0.5, 0.7, p.s)), { grain: 0.7 }),
    bodyR: 0.1,
    antenna: 'club',
    antennaC: rgb(0x3a302b),
    dots: [
      ...speck('fore', [[0.45, 0.2], [0.62, 0.3], [0.72, 0.1], [0.66, -0.02]], 'under'),
      ...speck('hind', [[0.3, -0.14], [0.48, -0.2], [0.55, -0.4], [0.38, -0.46]], 'under'),
      ...speck('fore', [[0.45, 0.22], [0.66, 0.3], [0.7, 0.08]], 'top'),
    ],
  },
  11,
  1.05,
  0.3,
);

const lunaGreen = rgb(0x9dbf92);
const lunaFore: Outline = [[0.5, 0.5], [1.15, 0.66], [1.62, 0.5], [1.68, 0.36], [1.42, 0.1], [1.24, -0.2], [1.0, -0.42], [0.5, -0.32]];
const lunaHind: Outline = [[0.55, 0], [0.98, -0.2], [1.02, -0.5], [0.86, -0.82], [0.78, -1.3], [0.92, -1.86], [0.8, -2.02], [0.62, -1.78], [0.5, -1.2], [0.36, -0.85], [0.12, -0.6]];
const lunaWing: SheetPaint = (u) => velvet(mixRgb(rgb(0xb9cfae), lunaGreen, ramp(0.1, 0.5, u)), { streaks: 0.08, grain: 0.18 });
const eyespot = (wing: 'fore' | 'hind', at: [number, number], r: number): NonNullable<LepOpts['dots']> => [
  { wing, at, r, ry: r * 0.8, paint: velvet(rgb(0x43353c)), side: 'top' },
  { wing, at: [at[0] + r * 0.12, at[1]], r: r * 0.72, ry: r * 0.58, paint: velvet(rgb(0xc9b376)), side: 'top' },
  { wing, at: [at[0] + r * 0.15, at[1]], r: r * 0.36, ry: r * 0.28, paint: velvet(rgb(0xd9dfcf)), side: 'top' },
];
const luna = lep(
  {
    fore: lunaFore,
    hind: lunaHind,
    foreTop: (u, v) => velvet(lunaWing(u, v, [0, 0, 0]).c, { m: rgb(0x6d3f52), d: v < 0.02 ? 0.04 : -0.12, grain: 0.18, streaks: 0.08 }),
    hindTop: lunaWing,
    foreUnder: lunaWing,
    hindUnder: lunaWing,
    body: () => velvet(rgb(0xd9dbcb), { grain: 0.8 }),
    bodyR: 0.12,
    antenna: 'feather',
    antennaC: rgb(0xa08a52),
    dots: [...eyespot('fore', [0.86, 0.3], 0.085), ...eyespot('hind', [0.58, -0.38], 0.085)],
    rows: [6, 12],
  },
  7.5,
  0.05,
  0.02,
);

/* ---------------------------------------------------------------- dragonflies and damselflies (unit = body length) */

interface OdonataOpts {
  thorax: Rgb;
  abdomen: PaintFn;
  abdomenR: number;
  head: number;
  eye: Rgb;
  wing: { len: number; w: number; clear: boolean; c: Rgb; opacity: number };
  /** Wing angle above flat when perched. */
  rest: number;
  hz: number;
  metallic: number;
}

function odonate(o: OdonataOpts): AnimalModel {
  const Y = 0.16;
  const pairs = [['fore', 0.27], ['hind', 0.2]] as const;
  return {
    stride: 1,
    blend: 9,
    build: (cm) => {
      const k = new MeshKit(cm / 100, 0.4);
      k.bone('root', null, 0, 0, 0);
      k.bone('body', 'root', 0, Y, 0.25);
      k.bone('head', 'body', 0, Y, 0.38);
      k.bone('ab1', 'body', 0, Y, 0.12);
      k.bone('ab2', 'ab1', 0, Y, -0.2);
      for (const [w, z] of pairs) for (const [n, s] of SIDES) k.bone(`${w}${n}`, 'body', s * 0.018, Y + o.head * 0.55, z);
      const r = o.abdomenR;
      const abdomen: Station[] = [
        [-0.56, 0, 0, 0, 0.5],
        [-0.5, 0, 0, 0, 0.95],
        [-0.38, 0, 0, 0, 0.9],
        [-0.22, 0, 0, 0, 0.82],
        [-0.06, 0, 0, 0, 0.78],
        [0.08, 0, 0, 0, 1.0],
        [0.15, 0, 0, 0, 1.25],
      ].map(([z, , , , w]) => [z, Y + r * w, z, Y - r * w, r * w]);
      k.loft(new Loft(abdomen, ['ab2', 'ab2', 'ab2', 'ab2', 'ab1', 'ab1', 'ab1']), 7, 1, o.abdomen);
      const h = o.head;
      const thorax: Station[] = [[0.12, 0, 0, 0, 0.55], [0.17, 0, 0, 0, 0.95], [0.24, 0, 0, 0, 1.1], [0.31, 0, 0, 0, 0.8], [0.35, 0, 0, 0, 0.3]].map(([z, , , , w]) => [z - 0.012, Y + h * w * 0.85, z + 0.012, Y - h * w * 0.85, h * w * 0.62]);
      k.loft(new Loft(thorax, 'body'), 8, 1, () => ({ c: o.thorax, gloss: o.metallic, grain: 0.15 }));
      k.blob([0, Y - h * 0.1, 0.385], [h * 0.45, h * 0.6, h * 0.5], 'head', 7, 3, () => ({ c: mixRgb(o.thorax, rgb(0x8a8a50), 0.4), gloss: 0.4 }));
      for (const [n, s] of SIDES) {
        // Big wraparound eyes meet on top in darners; they sit wide apart in damselflies.
        const apart = o.wing.clear ? 0.5 : 0.95;
        k.blob([s * h * apart, Y + h * 0.12, 0.392], [h * (o.wing.clear ? 0.6 : 0.36), h * 0.62, h * (o.wing.clear ? 0.72 : 0.42)], 'head', 7, 4, () => ({ c: o.eye, gloss: 0.88 }));
        for (const [z, x, dz] of [[0.3, 0.07, 0.08], [0.27, 0.1, 0.03], [0.23, 0.12, -0.06]] as const) {
          const knee: V3 = [s * x, Y * 0.62, z + dz * 0.6];
          k.spike([s * 0.02, Y - h * 0.7, z], knee, 0.0055, 'body', { c: INK }, 0.0045);
          k.spike(knee, [s * x * 1.05, 0, z + dz], 0.0045, 'body', { c: INK });
        }
        for (const [w, z] of pairs) {
          const { len, w: width, clear, c, opacity } = o.wing;
          const target = clear ? k.glass : k;
          const chord = width * (w === 'hind' && clear ? 1.25 : 1);
          target.sheet(
            7,
            2,
            (u, v) => {
              const lead = 0.012 + 0.02 * Math.sin(u * Math.PI);
              const c2 = chord * (clear ? Math.min(1, 0.45 + u * 3) * (1 - u ** 5 * 0.75) : Math.sin(Math.min(1, u * 1.25 + 0.03) * Math.PI * 0.5) * (1 - u ** 4 * 0.6));
              return [s * (0.018 + u * len), Y + h * 0.55, z + lead + (w === 'fore' ? 0.05 : -0.015) * u - v * c2];
            },
            `${w}${n}`,
            [0, 1, 0],
            (u, v) => (clear ? { c, gloss: u > 0.8 && u < 0.92 && v < 0.1 ? 0.75 : opacity, streaks: 0.3 } : { c, gloss: 0.3, streaks: 0.2 }),
            clear ? null : undefined,
            (u, v) => [u * 1.5, v],
          );
        }
      }
      return k.build();
    },
    animate: (r, s) => {
      const { w, time, seed } = s;
      const fly = ramp(0.1, 0.5, w.fly);
      const f = time * o.hz * Math.PI * 2 + seed;
      const open = o.rest > 1 ? Math.max(0, pulse(time, seed, 7, 0.12)) * 0.9 : 0;
      r.move('root', 0, Math.sin(time * 9 + seed) * 0.02 * fly, 0);
      r.rot('head', 0, glance(time, seed, 1.4) * 0.35);
      r.rot('ab1', o.rest > 1 ? -0.12 * (1 - fly) : 0.02);
      r.rot('ab2', 0.03 + Math.sin(time * 2 + seed) * 0.03);
      for (const [n, side] of SIDES) {
        const rest = (o.rest - open) * (1 - fly);
        r.rot(`fore${n}`, 0, side * (o.rest > 1 ? 1.2 * (1 - fly) * 0.9 : 0.04), side * (rest + Math.sin(f) * (o.rest > 1 ? 0.9 : 0.5) * fly));
        r.rot(`hind${n}`, 0, side * (o.rest > 1 ? 1.2 * (1 - fly) * 0.9 : -0.03), side * (rest * 0.97 + Math.sin(f + Math.PI) * (o.rest > 1 ? 0.9 : 0.5) * fly));
      }
    },
  };
}

const darnerBlue = rgb(0x3f6f93);
const darner = odonate({
  thorax: rgb(0x5f8438),
  abdomen: (p) => ({ c: mixRgb(darnerBlue, rgb(0x54617a), ramp(3, 0, p.t)), m: rgb(0x2a2422), d: 0.05 - p.s * 0.35, gloss: 0.4, bars: 0.15 }),
  abdomenR: 0.032,
  head: 0.075,
  eye: rgb(0x5b5a34),
  wing: { len: 0.66, w: 0.16, clear: true, c: rgb(0x9c9680), opacity: 0.26 },
  rest: 0,
  hz: 24,
  metallic: 0.25,
});

const jewelwing = odonate({
  thorax: rgb(0x17564c),
  abdomen: () => ({ c: rgb(0x195a56), gloss: 0.82, bars: 0.12 }),
  abdomenR: 0.017,
  head: 0.043,
  eye: rgb(0x2a211c),
  wing: { len: 0.66, w: 0.2, clear: false, c: rgb(0x15141a), opacity: 1 },
  rest: 1.45,
  hz: 9,
  metallic: 0.8,
});

/* ---------------------------------------------------------------- beetles (unit = body length) */

interface BeetleOpts {
  y: number;
  body: Station[];
  paint: PaintFn;
  legC: Paint;
  legR: number;
  /** Lateral reach of the legs. */
  reach: number;
  extra: (k: MeshKit, body: Loft) => void;
  lantern?: [number, number, number];
}

const beetle = (o: BeetleOpts): AnimalModel => ({
  stride: 0.8,
  blend: 12,
  lantern: o.lantern,
  build: (cm) => {
    const k = new MeshKit(cm / 100, 0.4);
    k.bone('root', null, 0, 0, 0);
    k.bone('body', 'root', 0, o.y, 0);
    k.bone('head', 'body', 0, o.y, 0.3);
    for (const [n, s] of SIDES) {
      [0.2, 0.08, -0.06].forEach((z, i) => k.bone(`leg${n}${i}`, 'root', s * 0.08, o.y, z));
      k.bone(`wing${n}`, 'body', s * 0.05, o.y + 0.1, 0.15);
    }
    const body = k.loft(new Loft(o.body, 'body'), 12, 1, o.paint);
    for (const [n, s] of SIDES) {
      [[0.2, 0.3], [0.08, 0.04], [-0.06, -0.38]].forEach(([z, dz], i) => {
        const reach = o.reach * (i === 1 ? 1.1 : 1);
        const knee: V3 = [s * reach * 0.62, o.y * 1.25, z + dz * 0.4];
        const ankle: V3 = [s * reach * 0.95, o.y * 0.12, z + dz * 0.85];
        k.spike([s * 0.07, o.y * 0.85, z], knee, o.legR * 1.3, `leg${n}${i}`, o.legC, o.legR);
        k.spike(knee, ankle, o.legR, `leg${n}${i}`, o.legC, o.legR * 0.7);
        k.spike(ankle, [s * reach * 1.1, 0, z + dz * 1.05], o.legR * 0.7, `leg${n}${i}`, o.legC);
      });
      k.glass.sheet(3, 2, (u, v) => [s * (0.05 + u * 0.75), o.y + 0.1 + u * 0.1, 0.15 + 0.08 * Math.sin(u * 2.5) - v * 0.3 * Math.sin(Math.min(1, u * 1.2 + 0.1) * Math.PI * 0.62)], `wing${n}`, [0, 1, 0], () => ({ c: rgb(0x8a8070), gloss: 0.3, streaks: 0.4 }), null);
    }
    o.extra(k, body);
    return k.build();
  },
  animate: (r, s) => {
    const { w, time, seed } = s;
    const fly = ramp(0.1, 0.5, w.fly);
    const go = clamp01(s.speed / (r.unit * 2)) * (1 - fly);
    r.rot('body', -0.35 * fly);
    r.rot('head', 0, glance(time, seed, 0.9) * 0.25);
    for (const [n, side] of SIDES) {
      r.scale(`wing${n}`, fly);
      r.rot(`wing${n}`, 0, 0, side * (0.3 + Math.sin(time * 90 + seed) * 0.8));
      // Alternating tripods.
      for (let i = 0; i < 3; i++) {
        const [sw, lift] = gait(s.phase + ((i + (side > 0 ? 0 : 1)) % 2) * 0.5, 0.55);
        r.rot(`leg${n}${i}`, 0, -side * sw * 0.4 * go, side * (lift * 0.25 * go + 0.3 * fly));
      }
    }
  },
});

const firefly = beetle({
  y: 0.14,
  legC: { c: rgb(0x2b221c), gloss: 0.3 },
  legR: 0.014,
  reach: 0.24,
  body: [
    [-0.5, 0.15, -0.5, 0.09, 0.05],
    [-0.42, 0.21, -0.42, 0.075, 0.135],
    [-0.2, 0.245, -0.2, 0.07, 0.165],
    [0.05, 0.25, 0.05, 0.07, 0.165],
    [0.2, 0.235, 0.2, 0.075, 0.155],
    [0.24, 0.215, 0.24, 0.08, 0.14],
  ],
  // Soft dark wing covers edged and seamed in pale yellow; pale light organ beneath the tail.
  paint: (p) => ({ c: p.s > 0.6 ? (p.t < 2.2 ? rgb(0xd0cf92) : rgb(0x3a2f27)) : rgb(0x2a2320), m: rgb(0xbfae6a), d: Math.max(0.05 - Math.abs(p.s - 0.5) * 0.55, 0.018 - p.s * 0.35), grain: 0.35, streaks: 0.2, gloss: 0.15 }),
  lantern: [0, 0.07, -0.36],
  extra: (k) => {
    const shield = k.blob([0, 0.17, 0.35], [0.155, 0.05, 0.14], 'body', 12, 5, (p) => ({ c: mixRgb(rgb(0xc9b483), rgb(0xb8705e), ramp(0.12, 0.05, Math.hypot(p.x, p.z - 0.34)) * 0.8), gloss: 0.25 }));
    k.patch(shield, 2.6, 0, 0.05, { c: rgb(0x1b1613), gloss: 0.2 }, { n: 8, lift: 0.004, stretch: 1.2 });
    k.blob([0, 0.115, 0.42], [0.075, 0.05, 0.07], 'head', 6, 3, () => ({ c: rgb(0x2a211c), gloss: 0.3 }));
    for (const [, s] of SIDES) {
      k.blob([s * 0.065, 0.12, 0.44], [0.032, 0.036, 0.036], 'head', 6, 3, () => ({ c: INK, gloss: 0.9 }));
      k.spike([s * 0.03, 0.14, 0.47], [s * 0.22, 0.2, 0.82], 0.012, 'head', { c: rgb(0x2a211c) }, 0.006);
    }
  },
});

const tigerGreen = rgb(0x1f7f47);
const tiger = beetle({
  y: 0.24,
  legC: { c: rgb(0x1f6b45), gloss: 0.7 },
  legR: 0.014,
  reach: 0.5,
  body: [
    [-0.5, 0.25, -0.5, 0.2, 0.04],
    [-0.42, 0.305, -0.42, 0.18, 0.13],
    [-0.22, 0.345, -0.22, 0.165, 0.175],
    [0.0, 0.34, 0.0, 0.165, 0.165],
    [0.1, 0.32, 0.1, 0.175, 0.14],
    [0.13, 0.29, 0.13, 0.2, 0.09],
    [0.2, 0.315, 0.2, 0.18, 0.115],
    [0.28, 0.305, 0.28, 0.19, 0.105],
    [0.31, 0.28, 0.31, 0.21, 0.07],
  ],
  paint: (p) => ({ c: mixRgb(tigerGreen, rgb(0x1f6f6a), ramp(0.35, 0.6, p.s)), m: rgb(0x0f3d28), d: p.t < 4.2 ? 0.012 - p.s * 0.3 : -0.05, gloss: 0.78, grain: 0.35 }),
  extra: (k, body) => {
    // Usually six small white spots along the edges of the wing covers.
    for (const [, s] of SIDES) {
      for (const [t, a] of [[0.75, 0.85], [1.45, 1.15], [2.6, 1.2]] as const) k.patch(body, t, s * a, 0.022, { c: rgb(0xe4e2d6), gloss: 0.4 }, { n: 7, lift: 0.003 });
      k.blob([s * 0.105, 0.3, 0.395], [0.042, 0.054, 0.052], 'head', 7, 4, () => ({ c: rgb(0x1c1714), gloss: 0.9 }));
      // Long sickle jaws.
      k.spike([s * 0.055, 0.24, 0.45], [s * 0.05, 0.225, 0.56], 0.022, 'head', { c: rgb(0xcfc7a8), gloss: 0.5 }, 0.014);
      k.spike([s * 0.05, 0.225, 0.55], [-s * 0.02, 0.22, 0.6], 0.014, 'head', { c: rgb(0x2a211c), gloss: 0.5 });
      k.spike([s * 0.05, 0.3, 0.44], [s * 0.3, 0.36, 0.8], 0.01, 'head', { c: rgb(0x1f5b45), gloss: 0.5 }, 0.006);
    }
    k.blob([0, 0.27, 0.385], [0.1, 0.075, 0.085], 'head', 8, 4, () => ({ c: tigerGreen, gloss: 0.78 }));
  },
});

/* ---------------------------------------------------------------- tricolored bumble bee (unit = body length) */

const bee: AnimalModel = {
  stride: 1,
  blend: 12,
  build: (cm) => {
    const k = new MeshKit(cm / 100, 0.3);
    const Y = 0.32;
    k.bone('root', null, 0, 0, 0);
    k.bone('body', 'root', 0, Y, 0.1);
    k.bone('abdomen', 'body', 0, Y, -0.02);
    k.bone('head', 'body', 0, Y - 0.03, 0.32);
    for (const [n, s] of SIDES) k.bone(`wing${n}`, 'body', s * 0.12, Y + 0.17, 0.14);
    const yellow = rgb(0xc7a534);
    const orange = rgb(0xb0541f);
    const black = rgb(0x1b1715);
    const abdomen: Station[] = [
      [-0.5, 0.31, -0.5, 0.25, 0.03],
      [-0.44, 0.4, -0.44, 0.17, 0.11],
      [-0.34, 0.475, -0.34, 0.11, 0.18],
      [-0.23, 0.515, -0.23, 0.09, 0.212],
      [-0.12, 0.515, -0.12, 0.1, 0.212],
      [-0.02, 0.475, -0.02, 0.14, 0.18],
      [0.04, 0.42, 0.04, 0.2, 0.12],
    ];
    // Yellow, orange, orange, yellow, black: read from the waist back.
    const fuzz: Paint = { c: black, grain: 1.1 };
    k.loft(new Loft(abdomen, 'abdomen'), 12, [1, 1, 2, 2, 2, 1], (p) => {
      const t = p.t;
      const c = t > 4.75 ? yellow : t > 2.75 ? orange : t > 1.9 ? yellow : black;
      return { ...fuzz, c: p.s > 0.72 ? mixRgb(c, black, 0.7) : c };
    });
    k.blob([0, Y + 0.03, 0.16], [0.19, 0.19, 0.18], 'body', 12, 7, (p) => ({ ...fuzz, c: yellow, m: black, d: 0.075 - Math.hypot(p.x * 0.7, p.z - 0.15) - Math.max(0, Y - p.y) }));
    k.blob([0, Y - 0.03, 0.36], [0.115, 0.115, 0.085], 'head', 9, 4, (p) => ({ ...fuzz, c: mixRgb(black, yellow, p.s < 0.35 ? 0.6 : 0) }));
    let n = 0;
    for (let i = 0; i < 44; i++) {
      // Stray hairs break the outline.
      const a = i * 2.4;
      const z = 0.3 - (i / 44) * 0.72;
      const onT = z > 0.02;
      const rr = onT ? 0.18 * Math.sqrt(Math.max(0.1, 1 - ((z - 0.16) / 0.19) ** 2)) : 0.2 * Math.sqrt(Math.max(0.1, 1 - ((z + 0.18) / 0.3) ** 2));
      const p: V3 = [Math.cos(a) * rr, (onT ? Y + 0.03 : 0.305) + Math.sin(a) * rr, z];
      const c = onT ? yellow : z > -0.05 ? yellow : z > -0.24 ? orange : z > -0.33 ? yellow : black;
      if (Math.sin(a) < -0.5) continue;
      n++;
      k.spike(p, [p[0] * 1.12, p[1] + Math.sin(a) * rr * 0.12, z - 0.05], 0.006, onT ? 'body' : 'abdomen', { c: n % 4 ? c : mixRgb(c, black, 0.5) });
    }
    for (const [m, s] of SIDES) {
      k.blob([s * 0.09, Y - 0.02, 0.375], [0.032, 0.065, 0.045], 'head', 6, 3, () => ({ c: INK, gloss: 0.8 }));
      k.spike([s * 0.04, Y + 0.05, 0.43], [s * 0.13, Y + 0.09, 0.57], 0.012, 'head', { c: INK }, 0.01);
      for (const [z, x, dz] of [[0.24, 0.24, 0.14], [0.14, 0.3, 0], [0.06, 0.3, -0.2]] as const) {
        const knee: V3 = [s * x * 0.85, Y * 0.62, z + dz * 0.5];
        k.spike([s * 0.1, Y - 0.1, z], knee, 0.026, 'body', { c: INK, grain: 0.6 }, 0.022);
        k.spike(knee, [s * x, 0, z + dz], 0.024, 'body', { c: INK, grain: 0.6 });
      }
      for (const [len, w, z] of [[0.68, 0.22, 0.15], [0.48, 0.16, 0.06]] as const) {
        k.glass.sheet(4, 2, (u, v) => [s * (0.1 + u * len), Y + 0.17 + (z > 0.1 ? 0.012 : 0), z + 0.03 - v * w * Math.sin(Math.min(1, u * 1.1 + 0.08) * Math.PI * 0.66)], `wing${m}`, [0, 1, 0], (_u, v) => ({ c: rgb(0x4a4036), gloss: v < 0.1 ? 0.6 : 0.34, streaks: 0.5 }), null);
      }
    }
    return k.build();
  },
  animate: (r, s) => {
    const { w, time, seed } = s;
    const fly = ramp(0.1, 0.5, w.fly);
    r.move('root', 0, Math.sin(time * 7 + seed) * 0.05 * fly, 0);
    r.rot('body', 0.12 * fly + w.forage * 0.2);
    r.rot('abdomen', 0.1 + Math.sin(time * 6 + seed) * 0.04);
    r.rot('head', w.forage * 0.35);
    for (const [n, side] of SIDES) r.rot(`wing${n}`, 0, side * 1.05 * (1 - fly), side * (0.12 * (1 - fly) + Math.sin(time * 130 + seed) * 0.9 * fly));
  },
};

/* ---------------------------------------------------------------- water strider (unit = body length) */

const strider: AnimalModel = {
  stride: 3.2,
  blend: 12,
  build: (cm) => {
    const k = new MeshKit(cm / 100, 0.4);
    const Y = 0.2;
    k.bone('root', null, 0, 0, 0);
    k.bone('body', 'root', 0, Y, 0);
    for (const [n, s] of SIDES) for (const [i, z] of [[0, 0.3], [1, 0.12], [2, 0.02]] as const) k.bone(`leg${n}${i}`, 'root', s * 0.05, Y, z);
    k.loft(
      new Loft(
        [
          [-0.5, 0.21, -0.5, 0.19, 0.012],
          [-0.36, 0.235, -0.36, 0.165, 0.05],
          [-0.08, 0.25, -0.08, 0.155, 0.068],
          [0.16, 0.255, 0.16, 0.15, 0.076],
          [0.32, 0.245, 0.32, 0.155, 0.058],
          [0.38, 0.235, 0.38, 0.165, 0.042],
          [0.46, 0.235, 0.46, 0.165, 0.046],
          [0.5, 0.215, 0.5, 0.18, 0.02],
        ],
        'body',
      ),
      8,
      1,
      (p) => ({ c: mixRgb(rgb(0x352c25), rgb(0x9d978a), ramp(0.6, 0.8, p.s)), m: rgb(0x6f5f46), d: p.t > 2.4 && p.t < 4.4 ? 0.02 - p.s * 0.3 : -0.05, gloss: 0.3, grain: 0.3 }),
    );
    const leg: Paint = { c: rgb(0x2d251f), gloss: 0.3 };
    for (const [n, s] of SIDES) {
      k.blob([s * 0.045, Y + 0.015, 0.455], [0.022, 0.026, 0.028], 'body', 6, 3, () => ({ c: INK, gloss: 0.9 }));
      k.spike([s * 0.02, Y + 0.02, 0.49], [s * 0.12, Y + 0.05, 0.75], 0.008, 'body', leg, 0.005);
      const legs: Array<[number, V3, V3]> = [
        [0, [s * 0.16, Y * 0.75, 0.52], [s * 0.1, 0.0, 0.68]],
        [1, [s * 0.62, Y * 1.5, 0.52], [s * 1.12, 0.0, 1.05]],
        [2, [s * 0.66, Y * 1.4, -0.42], [s * 1.0, 0.0, -1.05]],
      ];
      for (const [i, knee, foot] of legs) {
        k.spike([s * 0.05, Y * 0.95, [0.3, 0.12, 0.02][i]], knee, i ? 0.014 : 0.012, `leg${n}${i}`, leg, i ? 0.011 : 0.01);
        k.spike(knee, foot, i ? 0.011 : 0.01, `leg${n}${i}`, leg, 0.005);
        // The dimple each foot presses into the surface film.
        const ring = (r: number): V3[] => Array.from({ length: 10 }, (_, q) => [foot[0] + Math.cos((q / 10) * 6.283) * r, -0.004, foot[2] + Math.sin((q / 10) * 6.283) * r]);
        k.glass.poly(ring(i ? 0.13 : 0.07), `leg${n}${i}`, [0, 1, 0], { c: rgb(0x20272a), gloss: 0.34 }, true);
      }
    }
    return k.build();
  },
  animate: (r, s) => {
    const { time, seed } = s;
    const f = s.phase - Math.floor(s.phase);
    const go = clamp01(s.speed / (r.unit * 4));
    // The middle legs row; the hind pair steers.
    const row = go * (f < 0.35 ? Math.sin((f / 0.35) * Math.PI) : 0);
    r.move('root', 0, Math.sin(time * 2.3 + seed) * 0.01, 0);
    for (const [n, side] of SIDES) {
      r.rot(`leg${n}1`, 0, side * row * 0.75);
      r.rot(`leg${n}2`, 0, side * row * 0.12);
      r.rot(`leg${n}0`, 0, side * s.w.forage * Math.sin(time * 5) * 0.15);
    }
  },
};

/* ---------------------------------------------------------------- fairy shrimp (unit = length), drawn belly-up */

const shrimp: AnimalModel = {
  stride: 1,
  build: (cm) => {
    const k = new MeshKit(cm / 100, 0.3);
    k.bone('root', null, 0, 0, 0);
    k.bone('body', 'root', 0, 0.12, 0.1);
    k.bone('tail1', 'body', 0, 0.11, -0.12);
    k.bone('tail2', 'tail1', 0, 0.11, -0.3);
    for (let i = 0; i < 11; i++) k.bone(`gill${i}`, 'body', 0, 0.15, 0.3 - i * 0.04);
    const pink = rgb(0xc98e6c);
    const orange = rgb(0xb8602f);
    const bones = ['tail2', 'tail2', 'tail1', 'body', 'body', 'body', 'body', 'body'];
    k.glass.loft(
      new Loft(
        [
          [-0.42, 0.125, -0.42, 0.095, 0.014],
          [-0.3, 0.13, -0.3, 0.09, 0.019],
          [-0.14, 0.135, -0.14, 0.085, 0.024],
          [0.0, 0.155, 0.0, 0.08, 0.04],
          [0.18, 0.16, 0.18, 0.075, 0.046],
          [0.32, 0.155, 0.32, 0.08, 0.04],
          [0.41, 0.165, 0.41, 0.085, 0.045],
          [0.48, 0.145, 0.48, 0.105, 0.018],
        ],
        bones,
      ),
      8,
      1,
      (p) => ({ c: mixRgb(pink, orange, ramp(1.6, 0.2, p.t)), gloss: 0.62, bars: 0.25 }),
    );
    // Dark gut line shows through the body.
    k.tube([[0, 0.11, -0.38, 0.006], [0, 0.112, -0.1, 0.009], [0, 0.112, 0.2, 0.012], [0, 0.118, 0.38, 0.01]], ['tail2', 'tail1', 'body', 'body'], 4, 1, () => ({ c: rgb(0x6d4a2c), gloss: 0.4 }));
    for (const [, s] of SIDES) {
      k.spike([s * 0.012, 0.11, -0.41], [s * 0.04, 0.11, -0.55], 0.01, 'tail2', { c: orange, gloss: 0.4 });
      k.spike([s * 0.03, 0.13, 0.43], [s * 0.085, 0.135, 0.46], 0.009, 'body', { c: pink, gloss: 0.5 }, 0.008);
      k.blob([s * 0.09, 0.136, 0.463], [0.018, 0.018, 0.018], 'body', 6, 3, () => ({ c: INK, gloss: 0.9 }));
      k.spike([s * 0.02, 0.15, 0.47], [s * 0.06, 0.2, 0.56], 0.014, 'body', { c: orange, gloss: 0.4 });
      // Eleven pairs of leaflike legs, held upward because it swims on its back.
      for (let i = 0; i < 11; i++) {
        const z = 0.3 - i * 0.04;
        const h = 0.13 * Math.sin((0.25 + (i / 10) * 0.6) * Math.PI);
        k.glass.poly([[s * 0.012, 0.145, z + 0.012], [s * 0.05, 0.16, z + 0.016], [s * 0.075, 0.15 + h * 0.75, z], [s * 0.045, 0.15 + h, z - 0.02], [s * 0.014, 0.15 + h * 0.6, z - 0.014]], `gill${i}`, [0, 0, 1], { c: pink, gloss: 0.42, streaks: 0.4 }, true);
      }
    }
    return k.build();
  },
  animate: (r, s) => {
    const { time, seed } = s;
    r.move('root', 0, Math.sin(time * 1.1 + seed) * 0.05, 0);
    r.rot('body', Math.sin(time * 0.6 + seed) * 0.08);
    r.rot('tail1', Math.sin(time * 2 + seed) * 0.08, Math.sin(time * 1.3 + seed) * 0.08);
    r.rot('tail2', Math.sin(time * 2 + seed - 0.7) * 0.12);
    for (let i = 0; i < 11; i++) r.rot(`gill${i}`, Math.sin(time * 14 + i * 0.6) * 0.5);
  },
};

/* ---------------------------------------------------------------- march brown mayfly (unit = body length) */

const mayfly: AnimalModel = {
  stride: 1,
  blend: 8,
  build: (cm) => {
    const k = new MeshKit(cm / 100, 0.35);
    const Y = 0.3;
    k.bone('root', null, 0, 0, 0);
    k.bone('body', 'root', 0, Y, 0.2);
    k.bone('abdomen', 'body', 0, Y, 0.05);
    for (const [n, s] of SIDES) k.bone(`wing${n}`, 'body', s * 0.03, Y + 0.09, 0.22);
    const brown = rgb(0x6f5136);
    k.loft(
      new Loft(
        [
          [-0.46, 0.43, -0.47, 0.39, 0.018],
          [-0.3, 0.375, -0.31, 0.315, 0.03],
          [-0.1, 0.35, -0.11, 0.265, 0.042],
          [0.06, 0.36, 0.05, 0.245, 0.055],
          [0.2, 0.395, 0.2, 0.235, 0.075],
          [0.32, 0.375, 0.32, 0.245, 0.065],
          [0.36, 0.345, 0.36, 0.265, 0.045],
          [0.44, 0.35, 0.44, 0.265, 0.06],
          [0.49, 0.32, 0.49, 0.285, 0.025],
        ],
        ['abdomen', 'abdomen', 'abdomen', 'body', 'body', 'body', 'body', 'body', 'body'],
      ),
      8,
      [2, 2, 1, 1, 1, 1, 1, 1],
      (p) => ({ c: mixRgb(brown, rgb(0xb79f76), ramp(0.5, 0.72, p.s)), bars: p.t < 3 ? 0.75 : 0.1, gloss: 0.25 }),
    );
    for (const [n, s] of SIDES) {
      k.blob([s * 0.05, Y + 0.02, 0.44], [0.034, 0.04, 0.04], 'body', 6, 3, () => ({ c: rgb(0x2b241c), gloss: 0.8 }));
      // Two long tails.
      k.spike([s * 0.01, 0.41, -0.46], [s * 0.2, 0.62, -1.45], 0.009, 'abdomen', { c: rgb(0x5a4632), bars: 0.5 }, 0.003);
      // Tall mottled wings, held upright and together over the back.
      for (const [h, w, z] of [[1.02, 0.44, 0.24], [0.42, 0.24, 0.1]] as const) {
        k.glass.sheet(
          5,
          3,
          (u, v) => [s * (0.03 + 0.02 * Math.sin(v * Math.PI)), Y + 0.09 + u * h, z + 0.06 + u * 0.06 * h - v * w * Math.sin(Math.min(1, u * 1.05 + 0.12) * Math.PI * 0.72) - u * u * 0.24 * h],
          `wing${n}`,
          [s, 0, 0],
          (u, v) => ({ c: mixRgb(rgb(0xc2ab7a), rgb(0xa88f60), v), gloss: 0.72, bars: 0.35, spots: 0.5, streaks: 0.25 + u * 0.1 }),
          null,
          (u, v) => [u * 0.8, v * 0.6],
        );
      }
      const leg: Paint = { c: rgb(0xa58b5c), bars: 0 };
      const dark: Paint = { c: rgb(0x4d3826) };
      for (const [z, x, dz] of [[0.3, 0.12, 0.42], [0.22, 0.34, 0.08], [0.14, 0.32, -0.2]] as const) {
        const a: V3 = [s * 0.05, Y - 0.05, z];
        const knee: V3 = [s * x, Y * 0.95, z + dz * 0.5];
        const foot: V3 = [s * x * 1.2, 0, z + dz];
        const m1 = a.map((c, i) => (c + knee[i]) / 2) as V3;
        k.spike(a, m1, 0.016, 'body', leg, 0.015);
        k.spike(m1, knee, 0.015, 'body', dark, 0.012);
        k.spike(knee, foot, 0.011, 'body', leg, 0.005);
      }
    }
    return k.build();
  },
  animate: (r, s) => {
    const { w, time, seed } = s;
    const fly = ramp(0.1, 0.6, w.fly);
    const f = time * 14 * Math.PI * 2 + seed;
    // Spinners rise and fall over the riffle.
    r.move('root', 0, Math.sin(time * 2.2 + seed) * 0.5 * fly, 0);
    r.rot('body', -0.5 * fly);
    r.rot('abdomen', -0.08 - 0.15 * fly + Math.sin(time * 1.5 + seed) * 0.03);
    for (const [n, side] of SIDES) r.rot(`wing${n}`, 0, 0, side * -(0.03 * (1 - fly) + (0.85 + Math.sin(f) * 0.65) * fly));
  },
};

/* ---------------------------------------------------------------- yellow garden orbweaver (unit = body length); origin at the hub */

const orbweaver: AnimalModel = {
  stride: 1,
  build: (cm) => {
    const k = new MeshKit(cm / 100, 0.6);
    k.bone('root', null, 0, 0, 0);
    k.bone('body', 'root', 0, 0, 0.16);
    k.bone('abdomen', 'body', 0, 0.02, 0.16);
    const web = 11;
    const silk: Paint = { c: rgb(0xe8ebea), gloss: 0.34 };
    const thread = (a: V3, b: V3, w: number, p = silk) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      const nx = (-dy / l) * w;
      const ny = (dx / l) * w;
      k.glass.poly([[a[0] + nx, a[1] + ny, a[2]], [b[0] + nx, b[1] + ny, b[2]], [b[0] - nx, b[1] - ny, b[2]], [a[0] - nx, a[1] - ny, a[2]]], 'root', [0, 0, 1], p, true);
    };
    const spokes = 18;
    const rim = (i: number): number => web * (0.86 + 0.16 * Math.sin(i * 2.7) + 0.06 * Math.sin(i * 7.1));
    const spoke = (i: number, r: number): V3 => {
      const a = (i / spokes) * Math.PI * 2 + 0.06 * Math.sin(i * 5);
      return [Math.cos(a) * r, Math.sin(a) * r * 1.08, 0];
    };
    for (let i = 0; i < spokes; i++) thread(spoke(i, 0.3), spoke(i, rim(i) * (i % 4 === 1 ? 1.5 : 1)), 0.016);
    for (let t = 0; t < 13; t++) {
      for (let i = 0; i < spokes; i++) {
        const f = 0.2 + ((t + i / spokes) / 13) * 0.78;
        const g = 0.2 + ((t + (i + 1) / spokes) / 13) * 0.78;
        thread(spoke(i, rim(i) * f), spoke(i + 1, rim((i + 1) % spokes) * g), 0.012);
      }
    }
    // Zigzag of dense white silk above and below the hub.
    for (const dir of [1, -1]) {
      for (let i = 0; i < 9; i++) {
        const y0 = dir * (0.75 + i * 0.24);
        const y1 = dir * (0.75 + (i + 1) * 0.24);
        const x = 0.17 * (i % 2 ? 1 : -1);
        thread([x, y0, 0.01], [-x, y1, 0.01], 0.05, { c: rgb(0xf0f0ea), gloss: 0.85 });
      }
    }
    const black = rgb(0x1f1b18);
    const yellow = rgb(0xc9a52c);
    // She hangs head down: the abdomen points up the web, its patterned back facing out (+Z).
    const abdomen: Station[] = [
      [0.17, 0.66, 0.13, 0.66, 0.04],
      [0.3, 0.6, 0.06, 0.58, 0.14],
      [0.36, 0.45, 0.03, 0.43, 0.2],
      [0.37, 0.28, 0.02, 0.28, 0.225],
      [0.33, 0.12, 0.05, 0.12, 0.19],
      [0.25, 0.02, 0.1, 0.02, 0.1],
    ];
    const belly = k.loft(new Loft(abdomen, 'abdomen'), 14, 2, (p) => {
      const centre = 0.03 - p.s * 0.26;
      const bands = p.s < 0.52 && p.s > 0.1 ? 0.028 - Math.abs(((p.t * 0.95 + 0.2) % 1) - 0.5) * 0.09 : -0.05;
      const lobes = p.s >= 0.12 && p.s < 0.5 ? bands : -0.05;
      return { c: black, m: yellow, d: p.t > 0.6 && p.t < 4.6 ? Math.max(lobes, p.s > 0.12 ? -0.05 : -centre) : -0.05, gloss: 0.35, grain: 0.2 };
    });
    for (const [, s] of SIDES) for (const t of [1.2, 2.1, 3, 3.9]) k.patch(belly, t, s * 0.22, 0.026, { c: rgb(0xd9d2b4), gloss: 0.3 }, { n: 6, lift: 0.004 });
    // Silvery front body.
    k.loft(new Loft([[0.2, 0.04, 0.11, 0.04, 0.05], [0.24, -0.06, 0.08, -0.06, 0.11], [0.225, -0.18, 0.09, -0.18, 0.115], [0.19, -0.27, 0.1, -0.27, 0.07], [0.165, -0.31, 0.12, -0.31, 0.025]], 'body'), 9, 1, () => ({ c: rgb(0xa9a79d), grain: 0.5, gloss: 0.3 }));
    for (const [n, s] of SIDES) {
      [[0.55, -1.35], [0.8, -1.1], [0.62, 0.32], [0.72, 1.25]].forEach(([x, y], i) => {
        const b = `leg${n}${i}`;
        const a: V3 = [s * 0.08, -0.2 + i * 0.055, 0.16];
        k.bone(b, 'body', ...a);
        const knee: V3 = [s * (0.1 + x * 0.5), -0.2 + (y + 0.2) * 0.5, 0.34];
        const foot: V3 = [s * x, y, 0.01];
        // Black legs banded with yellow-brown near the body.
        const at = (p: V3, q: V3, f: number): V3 => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f];
        k.spike(a, at(a, knee, 0.55), 0.032, b, { c: rgb(0xa8672c), gloss: 0.3 }, 0.029);
        k.spike(at(a, knee, 0.5), knee, 0.03, b, { c: black, gloss: 0.3 }, 0.024);
        k.spike(knee, at(knee, foot, 0.35), 0.024, b, { c: rgb(0xb59a5c), gloss: 0.3 }, 0.02);
        k.spike(at(knee, foot, 0.32), foot, 0.021, b, { c: black, gloss: 0.3 }, 0.009);
      });
    }
    return k.build();
  },
  animate: (r, s) => {
    const { w, time, seed } = s;
    // Sways with the web; bounces it when disturbed.
    const bounce = w.alert * Math.sin(time * 16) * 0.12;
    r.rot('root', Math.sin(time * 0.9 + seed) * 0.025 + bounce * 0.3, Math.sin(time * 0.7 + seed) * 0.03);
    r.move('body', 0, 0, bounce);
    r.rot('abdomen', Math.sin(time * 1.3 + seed) * 0.03);
    for (const [n, side] of SIDES) for (let i = 0; i < 4; i++) r.rot(`leg${n}${i}`, 0, 0, side * pulse(time, seed + i * 0.13 + side, 7, 0.08) * 0.1);
  },
};

export const INVERTEBRATES: Record<string, AnimalModel> = {
  mourning_cloak: mourningCloak,
  canadian_tiger_swallowtail: swallowtail,
  white_mountain_arctic: arctic,
  bog_copper: bogCopper,
  luna_moth: luna,
  common_green_darner: darner,
  ebony_jewelwing: jewelwing,
  eastern_firefly: firefly,
  six_spotted_tiger_beetle: tiger,
  tricolored_bumble_bee: bee,
  water_strider: strider,
  fairy_shrimp: shrimp,
  march_brown_mayfly: mayfly,
  garden_orbweaver: orbweaver,
};
