import { Flesh, loftField, mixPaint, type Mound, type Part } from './flesh';
import { clamp01, Loft, MeshKit, mixRgb, ramp, rgb, tubeStations, type Adjusted, type BuiltModel, type Paint, type PaintFn, type Rgb, type Station, type SurfacePoint, type TubePoint, type V3, type Weights } from './MeshKit';
import { gait, glance, pulse, type AnimalModel, type Animator } from './Rig';

export const EYE: Paint = { c: rgb(0x0d0906), gloss: 0.92 };

/** Matt coat with a soft sheen along the guard hairs. */
export const fur = (c: Rgb, extra: Omit<Paint, 'c'> = {}): Paint => ({ c, grain: 0.24, gloss: -0.6, ...extra });

export interface LegSpec {
  x: number;
  /** Centre line from hip or shoulder to ankle: z, y, fore-aft radius, half width, optional x. */
  pts: ReadonlyArray<readonly [number, number, number, number, number?]>;
  /** Points at which the second and third bone take over (stifle and hock, or elbow and wrist). */
  joints: [number, number];
  /** Sole reaching forward from the ankle: length, half width, height, heel behind the ankle. Hoofed legs have none. */
  foot?: { len: number; w: number; h: number; heel?: number };
  /** Width of the fillet that melts the limb into the trunk. */
  blend: number;
  paint: PaintFn;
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
  /** Depth of the cup relative to the width. */
  cup?: number;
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
  /** Muscles, ruffs and cheeks melted into the trunk. */
  mounds?: readonly Mound[];
  fore: LegSpec;
  hind: LegSpec;
  tail: { pts: readonly TubePoint[]; seg?: number; rings?: number; blend?: number; paint: PaintFn };
  ear: EarSpec;
  eye: { at: [number, number]; r: number; ring?: Rgb; lift?: number };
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
    (u: number, v: number): Paint =>
      fur(mixRgb(e.tip ? mixRgb(c, e.tip, ramp(0.45, 0.68, u)) : c, e.outer, c === e.inner ? ramp(0.7, 1, Math.abs(v * 2 - 1)) * 0.7 : 0));
  k.sheet(
    4,
    4,
    (u, v) => {
      const taper = e.round > 0.5 ? Math.sqrt(Math.max(0, 1 - (u * 0.985) ** 2.8)) : (1 - u) ** 0.62 * (0.82 + 0.62 * u);
      const half = e.w * taper * (0.62 + 0.38 * Math.min(1, u * 3));
      const c = v * 2 - 1;
      // Rolled into a funnel at the base, opening towards the tip.
      const cup = -(1 - c * c) * e.w * (e.cup ?? 0.85) * (1 - u * 0.75);
      return [0, 1, 2].map((i) => [x * s, y, z][i] + up[i] * e.h * (u * 1.25 - 0.25) + side[i] * c * half + front[i] * cup) as V3;
    },
    bone,
    front,
    paint(e.inner),
    paint(e.outer),
  );
}

/** Shrinks a ring towards its centre and the midline. */
const core = (s: Station): Station => {
  const cz = (s[0] + s[2]) / 2;
  const cy = (s[1] + s[3]) / 2;
  return [cz + (s[0] - cz) * 0.3, cy + (s[1] - cy) * 0.3, cz + (s[2] - cz) * 0.3, cy + (s[3] - cy) * 0.3, s[4] * 0.3, (s[5] ?? 0) * 0.6];
};

/** Ankle-to-toe rings that turn a leg into a flat foot without a seam. */
function footStations(leg: LegSpec, s: number): Station[] {
  if (!leg.foot) return [];
  const p = leg.pts[leg.pts.length - 1];
  const [z, y, r, w] = p;
  const x = s * (p[4] ?? leg.x);
  const { len, w: fw, h, heel = 0 } = leg.foot;
  return [
    [z + r * 1.15, Math.max(h, y * 0.7), z - r - heel, y * 0.35, (w + fw) / 2, x],
    [z + r + (len - r) * 0.42, h, z - r * 0.6 - heel * 0.7, 0.0, fw * 0.96, x],
    [z + r + (len - r) * 0.78, h * 0.78, z + len * 0.55, 0, fw, x],
    [z + len, h * 0.46, z + len * 0.95, h * 0.1, fw * 0.62, x],
  ];
}

const SIDES = [['L', 1], ['R', -1]] as const;

const blendWeights = (a: Weights, b: Weights, t: number): Weights => {
  const out = new Map<string, number>();
  for (const [w, k] of [[a, 1 - t], [b, t]] as const) for (const [n, v] of w) if (v * k > 0.003) out.set(n, (out.get(n) ?? 0) + v * k);
  return [...out].sort((p, q) => q[1] - p[1]).slice(0, 4);
};

interface Limb extends Part {
  loft: Loft;
  paint: PaintFn;
  /** Bone names on the left and right. */
  names: { L: string; R: string };
  /** Station by which the limb moves entirely on its own bones. */
  free: number;
  width: number;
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
  for (const [n, s] of SIDES) k.bone(`ear${n}`, 'head', s * q.ear.at[0], q.ear.at[1], q.ear.at[2]);
  const tailPts = q.tail.pts;
  for (let i = 0; i < 3; i++) {
    const p = tailPts[Math.min(tailPts.length - 1, Math.round((i * (tailPts.length - 1)) / 3))];
    k.bone(`tail${i + 1}`, i ? `tail${i}` : 'hips', 0, p[1], p[2]);
  }
  const tailBones = tailPts.map((_, i) => `tail${Math.min(3, 1 + Math.floor((i * 3) / (tailPts.length - 1) + 0.01))}`);
  const legs = [
    ['f', q.fore, 'chest'],
    ['h', q.hind, 'hips'],
  ] as const;
  for (const [f, leg, parent] of legs) {
    for (const [n, s] of SIDES) {
      [0, ...leg.joints].forEach((pi, i) => {
        const p = leg.pts[pi];
        k.bone(`${f}${n}${i + 1}`, i ? `${f}${n}${i}` : parent, s * (p[4] ?? leg.x), p[1], p[0]);
      });
    }
  }

  // Joints bend over several rings, so a lowered neck curves instead of folding.
  const names = q.st.map((_, i): string | Weights => {
    if (i === q.chest - 1) return [['hips', 0.75], ['chest', 0.25]];
    if (i === q.chest) return [['hips', 0.3], ['chest', 0.7]];
    if (i === q.neck - 1) return [['chest', 0.78], ['neck', 0.22]];
    if (i === q.neck) return [['chest', 0.4], ['neck', 0.6]];
    if (i === q.head - 1) return [['neck', 0.8], ['head', 0.2]];
    return i < q.chest ? 'hips' : i < q.neck ? 'chest' : i < q.head ? 'neck' : 'head';
  });

  // The trunk, legs and tail are separate tubes whose skins are all pulled onto one shared, filleted surface.
  const trunk = new Loft(q.st, names);
  const limb = (f: string, leg: LegSpec, n: 'L' | 'R', s: number, tuck = false): Loft => {
    const st = [...tubeStations(leg.pts.map((p) => [s * (p[4] ?? leg.x), p[1], p[0], p[2], p[3]] as const)), ...footStations(leg, s)];
    // The drawn limb starts from a small core buried in the trunk, whose own skin carries the haunch.
    if (tuck) st[0] = core(st[0]);
    return new Loft(st, st.map((_, i) => `${f}${n}${i < leg.joints[0] ? 1 : i < leg.joints[1] ? 2 : 3}`));
  };
  const limbs: Limb[] = legs.map(([f, leg]) => {
    const loft = limb(f, leg, 'L', 1);
    return { loft, field: loftField(loft), k: leg.blend, paint: leg.paint, names: { L: `${f}L1`, R: `${f}R1` }, free: leg.joints[0], width: leg.pts[0][3] };
  });
  const tail = new Loft(tubeStations(tailPts), tailBones);
  limbs.push({ loft: tail, field: loftField(tail), k: q.tail.blend ?? tailPts[0][3] * 0.8, paint: q.tail.paint, names: { L: 'tail1', R: 'tail1' }, free: 1.2, width: 0 });
  const flesh = new Flesh(loftField(trunk), limbs, q.mounds ?? []);
  const e = q.fore.blend * 0.06;

  const spot = (p: V3, t: number, a: number): SurfacePoint => ({ t, s: Math.abs(a) / Math.PI, side: Math.sign(p[0]) * (Math.sign(a) || 1), x: p[0], y: p[1], z: p[2] });
  /** Coat and bones at a point of the shared skin where a limb meets the trunk; the same from either side. */
  const join = (l: Limb, p: V3, home: Weights, own: Weights, coat: Paint): Pick<Adjusted, 'paint' | 'w'> => {
    const on = l.field(p);
    const body = flesh.trunk(p);
    const reach = ramp(l.k * 0.85, l.k * 0.02, on.d);
    const apart = l.width ? ramp(0, l.width * 0.6, Math.abs(p[0])) : 1;
    const free = 0.1 + 0.9 * ramp(0, l.free, on.t);
    return { w: blendWeights(home, own, reach * free * apart), paint: mixPaint(coat, l.paint(spot(p, on.t, on.a)), ramp(l.k * 0.05, l.k * 0.5, body.d) * reach) };
  };

  k.loft(trunk, q.seg ?? 16, q.rings ?? 2, q.paint, (sp): Adjusted => {
    const p: V3 = [sp.x, sp.y, sp.z];
    const near = limbs.filter((l) => l.field(p, l.k * 1.3).d < l.k * 1.3);
    if (!near.length && !q.mounds?.length) return {};
    const fit = flesh.settle(p, flesh.trunk(p).d, e);
    let w = trunk.weights(sp.t);
    let coat = q.paint({ ...sp, x: fit.p[0], y: fit.p[1], z: fit.p[2] });
    for (const l of near) {
      const j = join(l, fit.p, w, [[l.names[sp.x >= 0 ? 'L' : 'R'], 1]], coat);
      w = j.w!;
      coat = j.paint!;
    }
    return { p: fit.p, n: fit.n, nw: near.length || fit.moved > e ? 1 : 0, w, paint: coat };
  });

  const weld = (l: Limb, loft: Loft, n: 'L' | 'R') => (sp: SurfacePoint): Adjusted => {
    const p: V3 = [sp.x, sp.y, sp.z];
    const body = flesh.trunk(p);
    const free = 0.1 + 0.9 * ramp(0, l.free, sp.t);
    const own = sp.t < l.free ? ([[l.names[n], 1]] as Weights) : loft.weights(sp.t);
    const w = blendWeights(trunk.weights(body.t), own, free);
    // Deep inside the trunk nothing shows, but its coat is carried in so no stray colour bleeds through the join.
    if (body.d < -l.k * 0.8) return { w, paint: q.paint(spot(p, body.t, body.a)) };
    if (body.d > l.k * 1.3) return { w: sp.t < l.free ? w : undefined };
    const fit = flesh.settle(p, l.field(p).d, e);
    const at = flesh.trunk(fit.p);
    // Where the trunk already covers this spot, lie a hair beneath it.
    const sink = l.k * 0.05 * ramp(l.k * 0.35, 0, at.d);
    const under = fit.p.map((c, i) => c - fit.n[i] * sink) as V3;
    return { p: under, n: fit.n, nw: ramp(l.k * 1.3, l.k * 0.6, body.d), w, paint: join(l, fit.p, w, own, q.paint(spot(fit.p, at.t, at.a))).paint };
  };
  legs.forEach(([f, leg], i) => {
    for (const [n, s] of SIDES) {
      const loft = limb(f, leg, n, s, true);
      k.loft(loft, q.legSeg ?? 8, 1, leg.paint, weld(limbs[i], loft, n));
    }
  });
  k.loft(tail, q.tail.seg ?? 8, q.tail.rings ?? 1, q.tail.paint, weld(limbs[2], tail, 'L'));

  ear(k, q.ear, 1, 'earL');
  ear(k, q.ear, -1, 'earR');
  const at = trunk.find(q.eye.at[0], q.eye.at[1], q.head);
  const lift = q.eye.lift ?? 0;
  for (const s of [1, -1]) {
    if (q.eye.ring) k.patch(trunk, at.t, s * at.a, q.eye.r * 1.35, fur(q.eye.ring), { n: 8, lift: lift + q.eye.r * 0.1, stretch: 1.25 });
    k.patch(trunk, at.t, s * at.a, q.eye.r, EYE, { n: 8, lift: lift + q.eye.r * 0.22, dome: 0.4, stretch: 1.2 });
  }
  q.extra?.(k, trunk);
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
