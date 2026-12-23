import { clamp01, Loft, MeshKit, mixRgb, ramp, rgb, type BuiltModel, type Paint, type PaintFn, type Rgb, type Station, type TubePoint, type V3, type Weights } from './MeshKit';
import { gait, glance, pulse, type AnimalModel, type Animator } from './Rig';

export const EYE: Paint = { c: rgb(0x0d0906), gloss: 0.92 };

export interface LegSpec {
  x: number;
  /** Centre line from hip or shoulder to ankle: z, y, fore-aft radius, half width, optional x. */
  pts: ReadonlyArray<readonly [number, number, number, number, number?]>;
  /** Points at which the second and third bone take over (stifle and hock, or elbow and wrist). */
  joints: [number, number];
  /** Foot pad ellipsoid radii and its forward offset; omitted for hooves. */
  paw?: { r: V3; z: number; y?: number };
  paint: PaintFn;
  pawPaint?: PaintFn;
}

export interface EarSpec {
  /** Base centre. */
  at: V3;
  h: number;
  w: number;
  /** Lean outward and back (radians). */
  out: number;
  back: number;
  /** How far the opening turns to the side (radians). */
  turn?: number;
  /** 0 pointed – 1 round. */
  round: number;
  outer: Rgb;
  inner: Rgb;
  tip?: Rgb;
}

export interface QuadSpec {
  /** Head-and-body length (cm) that the outline, drawn in metres, represents. */
  ref: number;
  st: readonly Station[];
  /** First station moved by the chest, neck and head bones. */
  chest: number;
  neck: number;
  head: number;
  seg?: number;
  legSeg?: number;
  rings?: number | readonly number[];
  paint: PaintFn;
  fore: LegSpec;
  hind: LegSpec;
  tail: { pts: readonly TubePoint[]; seg?: number; paint: PaintFn } | null;
  ear: EarSpec;
  eye: { at: [number, number]; r: number; ring?: Rgb };
  tile: number;
  extra?: (k: MeshKit, body: Loft) => void;
}

function ear(k: MeshKit, e: EarSpec, s: number, bone: string): void {
  const [x, y, z] = e.at;
  const co = Math.cos(e.out);
  const so = Math.sin(e.out);
  const cb = Math.cos(e.back);
  const sb = Math.sin(e.back);
  const up: V3 = [s * so, co * cb, -sb];
  const ct = Math.cos(e.turn ?? 0.6);
  const st = Math.sin(e.turn ?? 0.6);
  const side: V3 = [s * co * ct, -so * ct + sb * co * -st, -cb * st];
  const front: V3 = [s * co * st, sb * co * ct - so * st, cb * ct];
  const paint =
    (c: Rgb) =>
    (u: number): Paint => ({ c: e.tip ? mixRgb(c, e.tip, ramp(0.45, 0.68, u)) : c, grain: 0.35 });
  k.sheet(
    3,
    2,
    (u, v) => {
      const half = e.w * (e.round > 0.5 ? Math.sqrt(Math.max(0, 1 - (u * 0.97) ** 2.6)) : (1 - u) ** 0.75 * (0.8 + 0.7 * u)) * (0.75 + 0.25 * Math.min(1, u * 4));
      const c = v * 2 - 1;
      // Cupped forward along the midline.
      const cup = -(1 - c * c) * e.w * 0.8 * (1 - u * 0.7);
      return [0, 1, 2].map((i) => [x * s, y, z][i] + up[i] * e.h * u + side[i] * c * half + front[i] * cup) as V3;
    },
    bone,
    front,
    paint(e.inner),
    paint(e.outer),
  );
}

export function buildQuad(q: QuadSpec, lengthCm: number): BuiltModel {
  const k = new MeshKit(lengthCm / q.ref, q.tile);
  const mid = (i: number): [number, number] => [(q.st[i][0] + q.st[i][2]) / 2, (q.st[i][1] + q.st[i][3]) / 2];
  const [pz, py] = mid(2);
  const [cz, cy] = mid(q.chest);
  const [nz, ny] = mid(q.neck);
  const [hz, hy] = mid(q.head);
  k.bone('root', null, 0, 0, 0);
  k.bone('hips', 'root', 0, py, pz);
  k.bone('chest', 'hips', 0, cy, cz);
  k.bone('neck', 'chest', 0, ny, nz);
  k.bone('head', 'neck', 0, hy, hz);
  for (const [n, s] of [['L', 1], ['R', -1]] as const) k.bone(`ear${n}`, 'head', s * q.ear.at[0], q.ear.at[1], q.ear.at[2]);
  const tailPts = q.tail?.pts ?? [];
  const tailBones: string[] = [];
  if (q.tail) {
    const n = tailPts.length;
    for (let i = 0; i < 3; i++) {
      const p = tailPts[Math.min(n - 1, Math.round((i * (n - 1)) / 3))];
      k.bone(`tail${i + 1}`, i ? `tail${i}` : 'hips', 0, p[1], p[2]);
    }
    tailPts.forEach((_, i) => tailBones.push(`tail${Math.min(3, 1 + Math.floor((i * 3) / (n - 1) + 0.01))}`));
  }
  const legs = [
    ['f', q.fore, 'chest'],
    ['h', q.hind, 'hips'],
  ] as const;
  for (const [f, leg, parent] of legs) {
    for (const [n, s] of [['L', 1], ['R', -1]] as const) {
      [0, ...leg.joints].forEach((pi, i) => {
        const p = leg.pts[pi];
        k.bone(`${f}${n}${i + 1}`, i ? `${f}${n}${i}` : parent, s * (p[4] ?? leg.x), p[1], p[0]);
      });
    }
  }

  // Joints bend over several rings, so a lowered neck curves instead of folding.
  const names = q.st.map((_, i): string | Weights => {
    if (i === q.chest - 1) return [['hips', 0.75], ['chest', 0.25]];
    if (i === q.neck - 1) return [['chest', 0.72], ['neck', 0.28]];
    if (i === q.neck) return [['chest', 0.35], ['neck', 0.65]];
    if (i === q.head - 1) return [['neck', 0.8], ['head', 0.2]];
    return i < q.chest ? 'hips' : i < q.neck ? 'chest' : i < q.head ? 'neck' : 'head';
  });
  const body = k.loft(new Loft(q.st, names), q.seg ?? 14, q.rings ?? 1, q.paint);

  for (const [f, leg] of legs) {
    for (const [n, s] of [['L', 1], ['R', -1]] as const) {
      const bones = leg.pts.map((_, i) => `${f}${n}${i < leg.joints[0] ? 1 : i < leg.joints[1] ? 2 : 3}`);
      const limb = leg.pts.map((p) => [s * (p[4] ?? leg.x), p[1], p[0], p[2], p[3]] as const);
      // The haunch or shoulder rounds off inside the trunk instead of ending in a visible rim.
      const [a, b] = limb;
      const run = (a[3] * 0.5) / Math.hypot(a[1] - b[1], a[2] - b[2]);
      const cap = [a[0] * 0.45, a[1] + (a[1] - b[1]) * run, a[2] + (a[2] - b[2]) * run, a[3] * 0.5, a[4] * 0.3] as const;
      k.tube([cap, ...limb], [bones[0], ...bones], q.legSeg ?? 7, 1, (p) => leg.paint({ ...p, t: Math.max(0, p.t - 1) }));
      if (leg.paw) {
        const p = leg.pts[leg.pts.length - 1];
        const { r, z, y = r[1] * 0.9 } = leg.paw;
        k.blob([s * (p[4] ?? leg.x), y, p[0] + z], r, `${f}${n}3`, 6, 4, leg.pawPaint ?? leg.paint);
      }
    }
  }
  if (q.tail) k.tube(tailPts, tailBones, q.tail.seg ?? 7, 1, q.tail.paint);
  ear(k, q.ear, 1, 'earL');
  ear(k, q.ear, -1, 'earR');
  const e = body.find(q.eye.at[0], q.eye.at[1], q.head);
  for (const s of [1, -1]) {
    if (q.eye.ring) k.patch(body, e.t, s * e.a, q.eye.r * 1.32, { c: q.eye.ring }, { n: 8, lift: q.eye.r * 0.08, stretch: 1.2 });
    k.patch(body, e.t, s * e.a, q.eye.r, EYE, { n: 8, lift: q.eye.r * 0.2, dome: 0.4, stretch: 1.15 });
  }
  q.extra?.(k, body);
  return k.build();
}

export interface QuadMotion {
  /** Neck pitch rate shared by the head when lowering it: negative keeps the face more level. */
  headFollow?: number;
  /** Height (outline units) the muzzle goes down to when feeding. */
  forageY?: number;
  /** Feeds sitting up, forepaws to the mouth. */
  sitsUp?: boolean;
  /** Hops or bounds: legs of a pair move together. */
  bounds?: boolean;
  /** Fore-aft half swing of a walking leg (radians). */
  swing?: number;
  draft?: number;
  /** Tail lift (radians) when alert or running. */
  tailUp?: number;
  tailSway?: number;
  /** Neck pitch when on guard. */
  alertNeck?: number;
  /** Rear lifted off the ground when standing alert. */
  stands?: boolean;
  arch?: number;
}

export function quadAnimator(q: QuadSpec, m: QuadMotion): Animator {
  const mid = (i: number): [number, number] => [(q.st[i][0] + q.st[i][2]) / 2, (q.st[i][1] + q.st[i][3]) / 2];
  const N = mid(q.neck);
  const H = mid(q.head);
  const M = mid(q.st.length - 1);
  const follow = m.headFollow ?? -0.3;
  const goal = m.forageY ?? 0.02;
  // Smallest neck bend that brings the muzzle down to its food.
  const turn = (p: [number, number], o: [number, number], a: number): [number, number] => {
    const dz = p[0] - o[0];
    const dy = p[1] - o[1];
    return [o[0] + dz * Math.cos(a) + dy * Math.sin(a), o[1] + dy * Math.cos(a) - dz * Math.sin(a)];
  };
  let graze = 0;
  for (let a = 0; a < 2.4 && !m.sitsUp; a += 0.02) {
    graze = a;
    if (turn(turn(M, H, a * follow), N, a)[1] <= goal) break;
  }
  const swingA = m.swing ?? 0.36;
  const reach = q.st[2][1];

  return (r, s) => {
    const { w, time, seed } = s;
    const moving = clamp01(s.speed / (r.unit * reach * 0.45));
    const run = w.run;
    const calm = 1 - Math.max(run, w.walk * moving);
    const bounce = m.bounds ? Math.max(w.walk, run) * moving : run * moving;
    const look = glance(time, seed, 2.8);
    const nod = glance(time, seed + 0.5, 3.7);
    const chew = Math.sin(time * 7 + seed) * 0.02 * w.forage;
    const sit = m.sitsUp ? w.forage * calm : 0;
    const rear = m.stands ? w.alert : 0;
    const arch = (m.arch ?? 0.22) * bounce;
    const ph = s.phase * Math.PI * 2;
    const flex = Math.sin(ph) * arch;

    r.move('root', 0, Math.max(0, Math.sin(ph + 0.6)) * bounce * reach * 0.2 + Math.abs(Math.sin(ph * 2)) * w.walk * moving * (1 - bounce) * reach * 0.012 - (m.draft ?? 0) * w.swim + Math.sin(time * 2.2 + seed) * 0.02 * reach * w.swim, 0);
    const up = sit * 0.62 + rear * 0.95;
    r.rot('hips', flex * 0.9 - up, 0, Math.sin(ph) * 0.02 * w.walk * moving);
    r.rot('chest', -flex * 1.4 + Math.sin(time * 1.7 + seed) * 0.006 - up * 0.15, look * 0.05 * calm);
    const lower = w.forage * (m.sitsUp ? 0 : 1) * (0.86 + 0.14 * Math.sin(time * 0.7 + seed));
    r.rot('neck', graze * lower + up * 0.55 - w.alert * (m.alertNeck ?? 0.18) + flex * 0.5 + Math.sin(ph * 2) * 0.03 * w.walk * moving - w.swim * 0.25 + chew, look * 0.35 * calm * (1 - w.forage * 0.7));
    r.rot('head', graze * follow * lower + up * 0.3 + w.alert * (m.alertNeck ?? 0.18) * 0.8 + nod * 0.06 * calm + w.swim * 0.2, look * 0.45 * calm * (1 - w.forage * 0.7), nod * look * 0.12 * calm);

    const twitch = pulse(time, seed, 3.1, 0.12);
    const pinned = run * 0.55;
    r.rot('earL', -pinned, (nod * 0.5 + twitch * 0.5) * (1 - run));
    r.rot('earR', -pinned, (look * 0.5 - twitch * 0.3) * (1 - run));

    const sway = Math.sin(time * 1.6 + seed) * (m.tailSway ?? 0.12) + Math.sin(ph) * 0.12 * moving;
    const lift = (m.tailUp ?? 0) * Math.max(run, w.alert * 0.6) + up;
    r.rot('tail1', lift + flex * 0.4, sway + w.swim * Math.sin(time * 4) * 0.2);
    r.rot('tail2', -flex * 0.3, sway * 1.2 + w.swim * Math.sin(time * 4 - 0.8) * 0.3);
    r.rot('tail3', 0, sway * 1.4 + w.swim * Math.sin(time * 4 - 1.6) * 0.35);

    const amp = (swingA + run * 0.4) * moving;
    const paddle = w.swim;
    for (const [n, side] of [['L', 0], ['R', 1]] as const) {
      // Walk: hind foot then fore foot on the same side; bounding: pairs together.
      const walkH = side * 0.5;
      const walkF = side * 0.5 + 0.25;
      const pair = m.bounds ? Math.max(w.walk, run) : run;
      const [hs, hl] = gait(s.phase + walkH * (1 - pair) + side * 0.07 * pair, 0.6 - run * 0.2);
      const [fs, fl] = gait(s.phase + walkF * (1 - pair) + (0.52 + side * 0.09) * pair, 0.6 - run * 0.2);
      const stroke = Math.sin(time * 5 + side * Math.PI) * 0.45 * paddle;
      r.rot(`h${n}1`, -hs * amp - hl * 0.25 * amp + up + stroke - flex * 0.5);
      r.rot(`h${n}2`, hl * 1.5 * amp + paddle * 0.4);
      r.rot(`h${n}3`, -hl * 0.9 * amp + paddle * 0.3);
      r.rot(`f${n}1`, -fs * amp + up * 1.05 - sit * 1.15 - rear * 0.3 + flex * 0.6 - stroke);
      r.rot(`f${n}2`, fl * 1.7 * amp - sit * 0.85 + rear * 0.3 + paddle * 0.4);
      r.rot(`f${n}3`, fl * 0.9 * amp + sit * 0.4);
    }
  };
}

export const quad = (spec: QuadSpec, motion: QuadMotion, stride: number, extra: Partial<AnimalModel> = {}): AnimalModel => ({
  build: (cm) => buildQuad(spec, cm),
  animate: quadAnimator(spec, motion),
  stride: (stride * spec.ref) / 100,
  ...extra,
});
