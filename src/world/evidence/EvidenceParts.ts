import { Sculpt, add, clamp01, cross, lerp, mixC, norm, smooth, tint, type LayerId, type Paint, type Tube, type V3 } from './Sculpt';
import { barkColor, type BarkId } from '../Textures';
import type { SprayId } from './EvidenceTextures';

/** Where to aim to see the clue, and the horizontal direction it is best viewed from. */
export interface Focus {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Unit direction from the clue toward a good viewpoint. Defaults to +Z. */
  from?: [number, number];
  /** Living things modelled on the piece that can be looked at in their own right, and the way their surface faces. */
  also?: Array<{ id: string; x: number; y: number; z: number; radius: number; facing: [number, number] }>;
}

export type Aux = [number, number, number, number];
export type Builder = (s: Sculpt) => Focus;

export const LITTER = '#7b6a55';
export const SOIL = '#4a3a2a';
export const TAU = Math.PI * 2;
export const FACING = Math.PI / 2; // surface angle that faces +Z on an upright trunk

/** Shortest signed angle from b to a. */
export const turn = (a: number, b: number) => {
  const d = (a - b) % TAU;
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
};
export const bump = (d: number, w: number) => Math.exp(-((d / w) ** 2));

// ------------------------------------------------------------------ stone

export const GRANITE = ['#85827b', '#777570', '#8f8a80', '#6c6a66', '#7b7467', '#8a8478'];

/** Fieldstone paint: its own grey, darker underneath, lichen on exposed faces and moss on top. */
export function rock(s: Sculpt, moss: number, lichen: number, k = 1): (p: V3, n: V3) => Paint {
  const c = tint(GRANITE[Math.floor(s.rand() * GRANITE.length)], k * s.range(0.8, 1.12));
  const m = moss * s.range(0.4, 1.15);
  const l = lichen * s.range(0.5, 1.2);
  return (_, n) => {
    const ao = 0.62 + 0.38 * clamp01(n[1] * 0.6 + 0.7);
    return { color: [c[0] * ao, c[1] * ao, c[2] * ao], aux: [m, l * clamp01(n[1] + 0.8), 0, 0.5] };
  };
}

// ------------------------------------------------------------------ trees

export interface Species {
  bark: LayerId;
  color: string;
  spray: SprayId;
  leaf: string;
  leafLayer: 'leaves' | 'needles';
  /** Autumn colour, 0 yellow – 1 red. */
  hue: number;
  size: number;
  /** Typical angle (rad above horizontal) at which limbs leave the trunk. */
  pitch: number;
}
const bark = (id: BarkId) => `#${barkColor(id).getHexString()}`;
const broad = (bark: LayerId, color: string, spray: SprayId, leaf: string, hue: number, size = 0.95, pitch = 0.75): Species => ({ bark, color, spray, leaf, leafLayer: 'leaves', hue, size, pitch });
export const TREES = {
  maple: broad('sugar_maple', bark('sugar_maple'), 'maple', '#50702f', 0.8),
  oak: broad('red_oak', bark('red_oak'), 'lobed', '#4c662d', 0.7),
  beech: broad('american_beech', bark('american_beech'), 'oval', '#5c7f38', 0.25, 0.85, 0.6),
  birch: broad('paper_birch', bark('paper_birch'), 'oval', '#648542', 0, 0.8, 0.9),
  yellowBirch: broad('yellow_birch', bark('yellow_birch'), 'oval', '#5b7d38', 0.05, 0.85, 0.7),
  striped: broad('striped', '#6d7050', 'maple', '#66913c', 0.05, 0.62, 0.8),
  apple: broad('scaly', '#7a7268', 'oval', '#5d7a41', 0.15, 0.5, 0.6),
  lilac: broad('scaly', '#7d776c', 'heart', '#4f7136', 0.1, 0.4, 1),
  pine: { bark: 'white_pine', color: bark('white_pine'), spray: 'pine', leaf: '#4c6b48', leafLayer: 'needles', hue: 0, size: 0.85, pitch: 0.25 },
  spruce: { bark: 'red_spruce', color: bark('red_spruce'), spray: 'spruce', leaf: '#3f5a3c', leafLayer: 'needles', hue: 0, size: 0.6, pitch: 0.1 },
  hemlock: { bark: 'eastern_hemlock', color: bark('eastern_hemlock'), spray: 'spruce', leaf: '#3e5f36', leafLayer: 'needles', hue: 0, size: 0.5, pitch: 0.05 },
} satisfies Record<string, Species>;

export interface BoleOptions {
  x: number;
  z: number;
  /** Diameter at breast height (m). */
  dbh: number;
  height: number;
  /** Sideways offset (m) of the top. */
  lean?: [number, number];
  /** Explicit axis above the ground instead of a straight lean. */
  path?: V3[];
  cols?: number;
  rows?: number;
  flare?: number;
  /** Radius fraction left at the top. */
  tip?: number;
  shape?: (a: number, h: number) => number;
  /** Surface paint by angle and height above ground. */
  aux?: (a: number, h: number) => Aux;
  shade?: (a: number, h: number) => number;
  focus?: { angle: number; strength: number };
  bias?: number;
  /** Closes the top with a dome of this height (m). */
  dome?: number;
  /** Extra rows at these heights (m), where a scar needs finer mesh. */
  levels?: number[];
  bark?: LayerId;
  color?: string;
}
export interface Bole {
  tube: Tube;
  species: Species;
  /** Tube fraction at a height above the ground. */
  t(h: number): number;
  height: number;
}

const SINK = 0.35;

/** A trunk from below the ground up, with buttressed root flare. */
export function bole(s: Sculpt, sp: Species, o: BoleOptions): Bole {
  const g = s.ground(o.x, o.z);
  const lean = o.lean ?? [s.jit(0.25), s.jit(0.25)];
  const H = o.height;
  const axis: V3[] = o.path ?? [
    [o.x, g, o.z],
    [o.x + lean[0] * 0.25 + s.jit(0.012 * H), g + H * 0.36, o.z + lean[1] * 0.25 + s.jit(0.012 * H)],
    [o.x + lean[0] * 0.6 + s.jit(0.012 * H), g + H * 0.7, o.z + lean[1] * 0.6 + s.jit(0.012 * H)],
    [o.x + lean[0], g + H, o.z + lean[1]],
  ];
  const path: V3[] = o.path ? axis : [[o.x, g - SINK, o.z], ...axis];
  if (o.path) path.unshift(add(o.path[0], [0, -SINK, 0]));
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(...([0, 1, 2].map((k) => path[i][k] - path[i - 1][k]) as V3));
  const total = H + SINK;
  const t = (h: number) => clamp01((h + SINK) / total);
  const r = o.dbh / 2;
  const tip = o.tip ?? 0.14;
  const flare = o.flare ?? 0.55;
  const lobes = [s.rand() * TAU, s.rand() * TAU];
  const heightAt = (f: number) => clamp01(f) * total - SINK;
  const c = tint(o.color ?? sp.color);
  const tone = s.range(0.92, 1.08);
  const rows = o.rows ?? 14;
  const heights = [-SINK, ...Array.from({ length: rows }, (_, i) => H * Math.pow(i / (rows - 1), o.bias ?? 1.6)), ...(o.levels ?? [])].sort((a, b) => a - b);
  const tube = s.tube(path, (f) => {
    const h = Math.max(0, heightAt(f));
    return r * lerp(1.06, tip, Math.pow(h / H, 0.85));
  }, {
    layer: o.bark ?? sp.bark,
    cols: o.cols ?? 14,
    rows,
    stops: heights.map(t),
    capEnd: o.dome === undefined ? undefined : { layer: o.bark ?? sp.bark, paint: { color: tint(o.color ?? sp.color, 0.8), aux: [0.3, 0.3, 0, 0.5] }, bulge: o.dome },
    focus: o.focus,
    shape: (a, _, f) => {
      const h = heightAt(f);
      const e = Math.exp(-Math.max(0, h) / (0.18 + r * 0.6));
      const lobe = 0.6 + 0.4 * Math.cos(a * 4 + lobes[0]) + 0.25 * Math.cos(a * 3 + lobes[1]);
      return (1 + flare * e * lobe) * (1 + 0.03 * Math.sin(a * 2 + h * 0.9 + lobes[1])) * (o.shape?.(a, h) ?? 1);
    },
    paint: (a, _, f) => {
      const h = heightAt(f);
      const k = tone * (0.72 + 0.28 * smooth(-0.05, 0.9, h)) * (o.shade?.(a, h) ?? 1);
      return { color: [c[0] * k, c[1] * k, c[2] * k], aux: o.aux?.(a, h) ?? [0.62 * (1 - smooth(0.05, 0.75, h)), 0.62, 0, 0.5] };
    },
  });
  return { tube, species: sp, t, height: H };
}

export interface BranchOptions {
  length: number;
  radius: number;
  /** Extra climb (+) or sag (-) at the tip, as a fraction of length. */
  rise?: number;
  twigs?: number;
  sprays?: number;
  size?: number;
  leafShade?: number;
  cols?: number;
  rows?: number;
  /** Fraction of the limb that is bare before the first twig. */
  bareTo?: number;
  /** Foliage starts at this height above the ground, whatever the branch does. */
  floor?: number;
  bare?: boolean;
  dead?: boolean;
}

/** A limb with side twigs and foliage sprays. */
export function branch(s: Sculpt, sp: Species, from: V3, dir: V3, o: BranchOptions): Tube {
  const d = norm(dir);
  const L = o.length;
  const rise = o.rise ?? 0.15;
  const at = (k: number, j: number): V3 => [
    from[0] + d[0] * L * k + s.jit(j), from[1] + d[1] * L * k + rise * L * k * k + s.jit(j), from[2] + d[2] * L * k + s.jit(j),
  ];
  const layer: LayerId = o.dead ? 'wood' : sp.bark;
  const color = o.dead ? tint('#8d877c') : tint(sp.color, 0.85);
  const paint = (): Paint => ({ color, aux: [0, o.dead ? 0.4 : 0.55, 0, 0.5] });
  const tube = s.tube([at(0, 0), at(0.34, L * 0.04), at(0.68, L * 0.05), at(1, 0)], (t) => o.radius * lerp(1, 0.22, Math.pow(t, 0.8)), {
    layer, cols: o.cols ?? 4, rows: o.rows ?? 3, paint,
  });
  const leaf = tint(sp.leaf);
  const conifer = sp.leafLayer === 'needles';
  const size = o.size ?? sp.size;
  const foliage = (p: V3, dd: V3, k: number) => {
    if (o.bare || o.dead) return;
    if (o.floor !== undefined && p[1] < s.ground(p[0], p[2]) + o.floor) return;
    const shade = (o.leafShade ?? 1) * s.range(0.72, 1.22) * (0.8 + 0.2 * k);
    if (o.floor !== undefined) dd = norm([dd[0], Math.max(0.08, dd[1]), dd[2]]);
    const face: V3 = o.floor !== undefined ? [s.jit(0.1), 1, s.jit(0.1)] : conifer ? norm([s.jit(0.35), 1, s.jit(0.35)]) : norm([s.jit(0.8) + d[0] * 0.2, 0.75, s.jit(0.8) + d[2] * 0.2]);
    s.spray(sp.leafLayer, sp.spray, p, dd, face, size * s.range(0.8, 1.25), [leaf[0] * shade, leaf[1] * shade, leaf[2] * shade], clamp01(sp.hue + s.jit(0.18)));
  };
  const twigs = o.twigs ?? 3;
  const sprays = o.sprays ?? 3;
  for (let i = 0; i < twigs; i++) {
    const k = lerp(o.bareTo ?? 0.35, 0.97, (i + s.rand() * 0.6) / Math.max(1, twigs));
    const f = tube.frame(k);
    const side = i % 2 ? 1 : -1;
    const flat = norm(cross(f.d, [0, 1, 0.01]));
    const td = norm(add(add(f.d, flat, side * s.range(0.7, 1.2)), [0, 1, 0], conifer ? s.jit(0.15) : s.range(-0.1, 0.6)));
    const len = L * s.range(0.24, 0.4) * (1.15 - k * 0.5);
    const end = add(f.p, td, len);
    s.tube([f.p, add(add(f.p, td, len * 0.5), [0, conifer ? -0.02 : 0.05, 0], len), end], (t) => o.radius * 0.36 * (1 - t * 0.75), { layer, cols: 3, rows: 1, paint });
    for (let q = 0; q < sprays; q++) {
      const w = (q + 0.7) / sprays;
      foliage(add(f.p, td, len * w * 0.95), norm(add(td, [s.jit(0.8), conifer ? s.jit(0.1) : s.jit(0.6), s.jit(0.8)])), k);
    }
  }
  foliage(tube.frame(0.97).p, f1(tube), 1);
  return tube;
}
const f1 = (t: Tube) => t.frame(1).d;

export interface CrownOptions {
  from: number;
  count: number;
  /** Limb length near the crown base and at the top (m). */
  reach: [number, number];
  twigs?: number;
  sprays?: number;
  size?: number;
  pitch?: number;
  rise?: number;
  /** Keeps limbs within this half-angle of a direction (rad). */
  arc?: { angle: number; half: number };
  leafShade?: number;
  floor?: number;
}

/** Limbs spiralling up a trunk from `from` metres above ground. */
export function crown(s: Sculpt, b: Bole, o: CrownOptions): void {
  let a = s.rand() * TAU;
  for (let i = 0; i < o.count; i++) {
    const k = i / Math.max(1, o.count - 1);
    const h = lerp(o.from, b.height * 0.985, k);
    a += 2.4 + s.jit(0.4);
    const ang = o.arc ? o.arc.angle + s.jit(o.arc.half) : a;
    const f = b.tube.frame(b.t(h));
    const pitch = (o.pitch ?? b.species.pitch) + k * 0.45 + s.jit(0.15);
    const r = b.tube.radius(ang, b.t(h));
    const L = lerp(o.reach[0], o.reach[1], k) * s.range(0.8, 1.15);
    const dir: V3 = [Math.cos(ang) * Math.cos(pitch), Math.sin(pitch), Math.sin(ang) * Math.cos(pitch)];
    branch(s, b.species, f.p, dir, {
      length: L, radius: Math.min(r * 0.62, 0.012 + L * 0.02), twigs: o.twigs ?? 3, sprays: o.sprays ?? 3, size: o.size, rise: o.rise, leafShade: (o.leafShade ?? 1) * lerp(0.8, 1.1, k), floor: o.floor,
    });
  }
}

// ------------------------------------------------------------------ dead wood

/** Torn, splintered end closing off a tube at t = 0 or 1. */
export function jagged(s: Sculpt, tube: Tube, end: 0 | 1, height: number, tone: number, teeth = 9, shade = 1): void {
  const f = tube.frame(end);
  const dir: V3 = end ? f.d : [-f.d[0], -f.d[1], -f.d[2]];
  const cols = teeth * 2;
  const jag = Array.from({ length: cols }, (_, j) => (j % 2 ? s.range(0.25, 1) ** 1.6 : s.range(0, 0.18)) * height);
  const c: V3 = [0.5 * shade, 0.5 * shade, 0.5 * shade];
  s.lattice('wood', 3, cols, true, (i, j) => {
    const a = ((end ? j : -j) / cols) * TAU;
    const h = jag[j % cols];
    const base = tube.at(a, end, i >= 2 ? -0.012 : 0.002).p;
    const p = i === 0 ? base : i === 1 ? add(base, dir, h) : i === 2 ? add(mixC(base, f.p, 0.32), dir, h * 0.55 - 0.02) : add(f.p, dir, height * 0.06);
    return { p, uv: [(j / cols) * 1.5, i * 0.2], paint: { color: c, aux: [0, 0, 1, i === 3 ? tone * 0.72 : tone] } };
  });
  for (let k = 0; k < teeth * 0.8; k++) {
    const a = s.rand() * TAU;
    const r = tube.radius(a, end) * Math.sqrt(s.rand()) * 0.85;
    const p = add(add(f.p, f.u, Math.cos(a) * r), f.v, Math.sin(a) * r);
    const h = height * s.range(0.3, 1.05);
    const tipP = add(add(p, dir, h), [s.jit(0.1), s.jit(0.04), s.jit(0.1)], h);
    s.tube([add(p, dir, -0.03), mixC(p, tipP, 0.6), tipP], (t) => 0.02 * (1 - t) + 0.002, { layer: 'wood', cols: 3, rows: 1, paint: () => ({ color: c, aux: [0, 0, 1, tone] }) });
  }
}

export interface LogOptions {
  /** Centre of the butt end, compass direction (rad, 0 = +X) and length. */
  x: number;
  z: number;
  dir: number;
  length: number;
  r0: number;
  r1: number;
  /** How far it has settled into the ground, as a fraction of its radius. */
  sink?: number;
  layer?: LayerId;
  color?: string;
  aux?: (a: number, t: number) => Aux;
  cols?: number;
  rows?: number;
  shape?: (a: number, y: number, t: number) => number;
  ends?: boolean;
  /** Height (m) above rest of the butt end, e.g. still held up by its stump. */
  prop?: number;
}
export function log(s: Sculpt, o: LogOptions): Tube {
  const sink = o.sink ?? 0.3;
  const n = 5;
  const wander = s.jit(0.02);
  const path = Array.from({ length: n + 1 }, (_, i): V3 => {
    const k = i / n;
    const d = o.length * k;
    const w = Math.sin(k * 3) * wander * o.length;
    const x = o.x + Math.cos(o.dir) * d - Math.sin(o.dir) * w;
    const z = o.z + Math.sin(o.dir) * d + Math.cos(o.dir) * w;
    const r = lerp(o.r0, o.r1, k);
    return [x, s.ground(x, z) + r * (1 - sink) + (o.prop ?? 0) * (1 - k), z];
  });
  const c = tint(o.color ?? '#6d6256');
  const end: Paint = { color: tint('#7a6c59'), aux: [0.25, 0, 0, 0.5] };
  const phase = s.rand() * TAU;
  return s.tube(path, (t) => lerp(o.r0, o.r1, t), {
    layer: o.layer ?? 'sugar_maple',
    cols: o.cols ?? 10,
    rows: o.rows ?? Math.max(5, Math.round(o.length * 1.4)),
    shape: (a, y, t) => (1 + 0.05 * Math.sin(a * 3 + phase) + 0.05 * Math.sin(y * 2.3 + a + phase)) * (o.shape?.(a, y, t) ?? 1),
    paint: (a, _, t) => {
      const k = 0.62 + 0.38 * clamp01(Math.cos(a) * 0.7 + 0.6);
      return { color: [c[0] * k, c[1] * k, c[2] * k], aux: o.aux?.(a, t) ?? [0.9, 0.3, 0, 0.5] };
    },
    capStart: o.ends === false ? undefined : { layer: 'endgrain', paint: end },
    capEnd: o.ends === false ? undefined : { layer: 'endgrain', paint: end },
  });
}

/** Upturned plate of soil and torn roots. `dir` is the way the trunk fell (rad). */
export function rootwad(s: Sculpt, x: number, z: number, dir: number, radius: number, aged: number): void {
  const c = Math.cos(dir);
  const n = Math.sin(dir);
  const g = s.ground(x, z);
  const soil = tint('#6f5a44');
  // Slumped plate of earth still held by the roots.
  s.stone([x - c * radius * 0.1, g + radius * 0.52, z - n * radius * 0.1], [radius * 0.75, radius * 1.7, radius * 1.9], {
    detail: 4, cuts: 4, round: 0.85, lump: 0.7, layer: 'earth', rotation: [0, -dir, 0],
    paint: (_, m) => ({ color: mixC(soil, tint('#8a7257'), clamp01(m[1])), aux: [aged * clamp01(0.45 + 0.7 * m[1]), 0, 0, 0.5] }),
  });
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU + s.jit(0.3);
    const r = radius * s.range(0.85, 1.35);
    const w = Math.cos(a);
    const y = Math.sin(a);
    const at = (f: number, out: number): V3 => [x - n * w * r * f - c * out, Math.max(s.ground(x, z) - 0.1, g + radius * 0.52 + y * r * f), z + c * w * r * f - n * out];
    s.tube([at(0.15, 0.1), at(0.6, 0.12 + s.rand() * 0.1), at(1, s.jit(0.2))], (t) => radius * 0.085 * (1 - t * 0.75), {
      layer: 'wood', cols: 4, rows: 2, paint: () => ({ color: tint('#7b6f60'), aux: [aged * 0.5, 0, 0, 0.5] }),
    });
  }
}

/** Fallen leaves lying loose, so flat ground reads as litter up close. */
export function leafScatter(s: Sculpt, count: number, at: () => [number, number, number]): void {
  for (let i = 0; i < count; i++) {
    const [x, h, z] = at();
    const a = s.rand() * TAU;
    s.spray('duff', 'fallen', s.on(x, z, h + 0.012), [Math.cos(a), s.range(0.0, 0.12), Math.sin(a)], [s.jit(0.15), 1, s.jit(0.15)], s.range(0.2, 0.32), tint(['#84704f', '#735a42', '#8f7d60', '#665443'][i % 4], s.range(0.75, 1.15)));
  }
}

/** A few evergreen fern fronds arching from one crown. */
export function fern(s: Sculpt, p: V3, size: number, fronds = 5): void {
  const a0 = s.rand() * TAU;
  for (let i = 0; i < fronds; i++) {
    const a = a0 + (i / fronds) * TAU + s.jit(0.4);
    s.spray('needles', 'fern', p, [Math.cos(a), s.range(0.5, 1.1), Math.sin(a)], [-Math.cos(a) * 0.5, 1, -Math.sin(a) * 0.5], size * s.range(0.8, 1.2), tint('#4f7434', s.range(0.8, 1.2)));
  }
}

/** Seedling: a thin stem with a few sprays. */
export function seedling(s: Sculpt, sp: Species, p: V3, height: number, sprays: number, size = height * 0.75): void {
  const lean: V3 = [s.jit(0.1) * height, height, s.jit(0.1) * height];
  s.tube([add(p, [0, -0.04, 0]), add(p, lean, 0.5), add(p, lean)], (t) => (0.004 + height * 0.011) * (1 - t * 0.7), { layer: sp.bark, cols: 3, rows: 2, paint: () => ({ color: tint(sp.color, 0.8) }) });
  const leaf = tint(sp.leaf);
  for (let i = 0; i < sprays; i++) {
    const k = sp.leafLayer === 'needles' ? lerp(0.12, 0.9, i / sprays) : lerp(0.45, 0.95, i / sprays);
    const a = i * 2.4 + s.jit(0.3);
    const shade = s.range(0.85, 1.35);
    s.spray(sp.leafLayer, sp.spray, add(p, lean, k), [Math.cos(a), s.range(0.05, 0.5), Math.sin(a)], [s.jit(0.3), 1, s.jit(0.3)], size * (1.15 - k * 0.65), [leaf[0] * shade, leaf[1] * shade, leaf[2] * shade], sp.hue);
  }
  s.spray(sp.leafLayer, sp.spray, add(p, lean, 0.72), [s.jit(0.1), 1, s.jit(0.1)], [s.jit(1), 0.3, s.jit(1)], size * 0.6, leaf, sp.hue);
}
