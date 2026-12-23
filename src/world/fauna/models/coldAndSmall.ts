import { frog, turtleMotion, wet } from './herps';
import { along, lep, velvet, type LepOpts, type Outline } from './invertebrates';
import { Loft, MeshKit, mixRgb, ramp, rgb, type Paint, type PaintFn, type Station } from './MeshKit';
import type { AnimalModel } from './Rig';

/** American toad, painted turtle and viceroy. */

/* ---------------------------------------------------------------- American toad (unit = snout to vent) */

const dry = (c: ReturnType<typeof rgb>, extra: Omit<Paint, 'c'> = {}): Paint => wet(c, { gloss: 0.06, grain: 0.55, ...extra });
const toadBrown = rgb(0x83694c);
const toadPale = rgb(0xcbbf9f);
const toadLeg: PaintFn = (p) => dry(mixRgb(toadBrown, toadPale, ramp(0.6, 0.85, p.s)), { bars: ramp(0.6, 0.4, p.s) * 0.35, spots: 0.35 });
const toad = frog(
  {
    iris: rgb(0xb48a38),
    // Broad, short-legged and dry: it sits like a clod.
    bulk: 1.16,
    legR: 0.92,
    sac: 0.21,
    sacColor: rgb(0x8f8570),
    leg: toadLeg,
    paint: (p) => dry(mixRgb(mixRgb(toadBrown, rgb(0x6f5a42), ramp(0.3, 0.55, p.s) * 0.5), toadPale, ramp(0.62, 0.76, p.s)), { spots: ramp(0.6, 0.85, p.s) * 0.4 }),
    decor: (k, body) => {
      k.strip(body, [[1.2, 0], [2.4, 0], [3.6, 0], [4.8, 0]], 0.022, dry(rgb(0xb7a27c)), 0.006);
      const wart = dry(rgb(0x9b5b34));
      const blot = dry(rgb(0x3b2d22));
      for (const s of [1, -1]) {
        // Long poison gland behind each eye.
        k.patch(body, 4.02, s * 0.86, 0.066, dry(rgb(0x927650)), { n: 8, lift: 0.004, dome: 0.55, stretch: 1.75 });
        // One or two warts to each dark blotch, the mark of this toad.
        for (const [t, a, r] of [[3.1, 0.42, 0.052], [2.35, 0.36, 0.05], [2.5, 0.95, 0.052], [1.6, 0.45, 0.048], [1.75, 1.0, 0.044], [3.2, 1.05, 0.042]]) {
          const j = Math.sin(t * 9 + s) * 0.07;
          k.patch(body, t + j, s * a, r, blot, { n: 7, lift: 0.004 });
          k.patch(body, t + j, s * a, r * 0.52, wart, { n: 5, lift: 0.006, dome: 0.8 });
        }
      }
    },
  },
  9,
  0.85,
);

/* ---------------------------------------------------------------- painted turtle (unit = shell length) */

function buildPainted(lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.35);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, 0.17, 0);
  k.bone('neck', 'body', 0, 0.17, 0.4);
  k.bone('head', 'neck', 0, 0.21, 0.6);
  k.bone('tail1', 'body', 0, 0.11, -0.44);
  const shellDark = rgb(0x2f3a30);
  const seam = rgb(0x9a9a68);
  const red = rgb(0xb8301f);
  const yellow = rgb(0xd9b53a);
  // Low, smooth and oval: no keel, no sculpting.
  const st: Station[] = [
    [-0.5, 0.14, -0.49, 0.105, 0.1],
    [-0.46, 0.185, -0.45, 0.085, 0.25],
    [-0.35, 0.248, -0.34, 0.07, 0.345],
    [-0.18, 0.298, -0.18, 0.065, 0.385],
    [0, 0.312, 0, 0.065, 0.385],
    [0.18, 0.295, 0.18, 0.07, 0.36],
    [0.34, 0.242, 0.33, 0.08, 0.305],
    [0.45, 0.188, 0.44, 0.095, 0.2],
    [0.495, 0.15, 0.485, 0.112, 0.085],
  ];
  const shell = k.loft(new Loft(st, 'body'), 22, [1, 1, 2, 2, 2, 2, 1, 1], (p) => {
    if (p.s > 0.62) return { c: rgb(0xd2a848), gloss: 0.35, m: rgb(0x5d4326), d: 0.05 - Math.abs(p.x) * 0.5 };
    // Red scallops round the rim.
    const rim = ramp(0.4, 0.46, p.s);
    const beat = Math.sin(Math.atan2(p.x, p.z) * 12);
    return { c: mixRgb(shellDark, rgb(0x27261f), rim), m: red, d: p.s > 0.4 ? beat * 0.05 - 0.004 : -0.05, gloss: 0.5, grain: 0.12 };
  });
  // Pale seams that line up straight across the back, as in no other turtle here.
  const line: Paint = { c: seam, gloss: 0.45 };
  for (const t of [2.05, 3.35, 4.7, 6.05]) k.strip(shell, [-1.12, -0.75, -0.38, 0, 0.38, 0.75, 1.12].map((a) => [t, a] as const), 0.022, line, 0.011);
  for (const s of [1, -1]) k.strip(shell, [1.1, 2.05, 3.35, 4.7, 6.05, 7.1].map((t) => [t, s * 0.4] as const), 0.016, line, 0.009);
  const skin = rgb(0x2a3029);
  const head = k.loft(
    new Loft(
      [
        [0.34, 0.215, 0.34, 0.1, 0.085],
        [0.46, 0.232, 0.47, 0.135, 0.066],
        [0.56, 0.255, 0.57, 0.168, 0.057],
        [0.64, 0.268, 0.645, 0.17, 0.06],
        [0.7, 0.254, 0.7, 0.174, 0.05],
        [0.742, 0.226, 0.738, 0.182, 0.028],
        [0.752, 0.21, 0.748, 0.192, 0.01],
      ],
      ['neck', 'neck', 'head', 'head', 'head', 'head', 'head'],
    ),
    10,
    1,
    // Yellow stripes on the head, turning red down the neck.
    (p) => ({ c: skin, m: mixRgb(rgb(0xb5442a), yellow, ramp(0.6, 1.6, p.t)), d: Math.max(0.016 - Math.abs(p.s - 0.4) * 0.17, 0.016 - Math.abs(p.s - 0.8) * 0.17), gloss: 0.4 }),
  );
  for (const s of [1, -1]) {
    const e = head.find(0.685, 0.232, 3);
    k.patch(head, e.t, s * e.a, 0.0135, { c: rgb(0xb09a3a), gloss: 0.9 }, { n: 7, lift: 0.002 });
    k.patch(head, e.t, s * e.a, 0.008, { c: rgb(0x12100c), gloss: 0.95 }, { n: 6, lift: 0.0045, dome: 0.3 });
    // Bright yellow dash behind the eye.
    k.patch(head, 2.35, s * 1.2, 0.0155, { c: yellow, gloss: 0.4 }, { n: 6, lift: 0.003, stretch: 1.7 });
    const n = s > 0 ? 'L' : 'R';
    for (const [f, z, fz] of [['f', 0.3, 0.44], ['h', -0.3, -0.42]] as const) {
      k.bone(`${f}${n}1`, 'body', s * 0.24, 0.11, z);
      const limb: PaintFn = (p) => ({ c: skin, m: red, d: 0.018 - Math.abs(p.s - 0.45) * 0.12, gloss: 0.35, grain: 0.3 });
      k.rod([[s * 0.2, 0.125, z * 0.9, 0.06], [s * 0.35, 0.095, z * 1.06, 0.054], [s * 0.43, 0.035, fz, 0.043], [s * 0.45, 0.014, fz + 0.045, 0.05]], `${f}${n}1`, 7, limb);
      for (let i = 0; i < 4; i++) k.spike([s * (0.412 + i * 0.022), 0.015, fz + 0.075], [s * (0.408 + i * 0.03), 0.002, fz + 0.14], 0.009, `${f}${n}1`, { c: rgb(0x3b372e), gloss: 0.4 });
    }
  }
  k.tube([[0, 0.11, -0.42, 0.036], [0, 0.08, -0.52, 0.024], [0, 0.05, -0.62, 0.012], [0, 0.04, -0.68, 0.003]], 'tail1', 6, 1, () => ({ c: skin, m: red, d: -0.05, gloss: 0.3 }));
  return k.build();
}

/* ---------------------------------------------------------------- viceroy (unit = body length) */

const orange = rgb(0xc8641c);
const black = velvet(rgb(0x17120f));
const fore: Outline = [[0.42, 0.44], [1.0, 0.74], [1.27, 0.68], [1.3, 0.46], [1.17, 0.14], [1.08, -0.12], [0.92, -0.28], [0.5, -0.26]];
const hind: Outline = [[0.5, 0.04], [0.94, -0.1], [1.05, -0.38], [0.98, -0.66], [0.8, -0.88], [0.52, -0.92], [0.26, -0.82], [0.08, -0.6]];

type Marks = NonNullable<LepOpts['marks']>;
type Dots = NonNullable<LepOpts['dots']>;
/** A tapering stroke from near the wing root to the margin. */
const vein = (wing: 'fore' | 'hind', o: Outline, v: number, w: number): Marks[number] => {
  const [x, z] = along(o, v);
  const l = Math.hypot(x, z);
  const [nx, nz] = [(-z / l) * w, (x / l) * w];
  return { wing, side: 'both', paint: black, pts: [[x * 0.16 - nx * 0.7, z * 0.16 - nz * 0.7], [x * 0.16 + nx * 0.7, z * 0.16 + nz * 0.7], [x * 0.92 + nx, z * 0.92 + nz], [x * 0.92 - nx, z * 0.92 - nz]] };
};
/** The black line crossing the hindwing veins, which no monarch has. */
const crossline: Marks = [0.1, 0.26, 0.42, 0.58, 0.74].map((v) => {
  const [[x0, z0], [x1, z1]] = [along(hind, v), along(hind, v + 0.17)];
  return { wing: 'hind', side: 'both', paint: black, pts: [[x0 * 0.6, z0 * 0.6], [x0 * 0.68, z0 * 0.68], [x1 * 0.68, z1 * 0.68], [x1 * 0.6, z1 * 0.6]] };
});
const pearls = (wing: 'fore' | 'hind', o: Outline, from: number, to: number, n: number, at: number): Dots =>
  Array.from({ length: n }, (_, i) => {
    const [x, z] = along(o, from + ((to - from) * i) / (n - 1));
    return { wing, at: [x * at, z * at] as [number, number], r: 0.024, paint: velvet(rgb(0xece8dd)), side: 'both' as const };
  });
const margin =
  (c: ReturnType<typeof rgb>) =>
  (u: number, v: number): Paint =>
    velvet(c, { m: rgb(0x17120f), d: Math.max((u - 0.84) * 0.5, v < 0.03 ? 0.02 : -0.06) });

const viceroy = lep(
  {
    fore,
    hind,
    foreTop: margin(orange),
    hindTop: margin(orange),
    foreUnder: margin(rgb(0xcf7c3c)),
    hindUnder: margin(rgb(0xd0894c)),
    body: () => velvet(rgb(0x1b1613), { grain: 0.6 }),
    bodyR: 0.078,
    antenna: 'club',
    antennaC: rgb(0x1f1916),
    marks: [
      ...[0.3, 0.44, 0.58, 0.72, 0.86].map((v) => vein('fore', fore, v, 0.016)),
      ...[0.16, 0.32, 0.48, 0.64, 0.8].map((v) => vein('hind', hind, v, 0.015)),
      ...crossline,
      // Dark bar cutting off the wingtip, with white flecks beyond it.
      { wing: 'fore', side: 'both', paint: black, pts: [[0.72, 0.6], [0.86, 0.66], [1.02, 0.36], [0.93, 0.3]] },
    ],
    dots: [...pearls('fore', fore, 0.42, 0.86, 6, 0.93), ...pearls('hind', hind, 0.2, 0.84, 7, 0.93), ...([[1.0, 0.56], [1.08, 0.42]] as const).map((at) => ({ wing: 'fore' as const, at: [at[0], at[1]] as [number, number], r: 0.03, paint: velvet(rgb(0xece8dd)), side: 'both' as const }))],
    rows: [5, 10],
  },
  7,
  0.35,
  0.32,
);

export const COLD_AND_SMALL: Record<string, AnimalModel> = {
  american_toad: { ...toad, stride: 2 },
  painted_turtle: { build: buildPainted, animate: turtleMotion, stride: 0.3, blend: 4 },
  viceroy,
};
