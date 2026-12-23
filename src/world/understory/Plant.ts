import * as THREE from 'three/webgpu';
import type { FloraRecord } from '../../nature/types';
import type { Stage } from './Placement';
import { facing, frame, hex, mix, tone, type LeafStyle, type Outline, type Point, type Sketch } from './Sketch';

/** One plant being drawn: its record in metres and seasonal colours, and the sketch it goes into. */
export interface Plant {
  s: Sketch;
  r: FloraRecord;
  /** Height (m). */
  h: number;
  stage: Stage;
  /** Current foliage colour. */
  leaf: THREE.Color;
  flower: THREE.Color;
  fruit: THREE.Color;
  stem: THREE.Color;
  bloom: boolean;
  fruiting: boolean;
}
export type Builder = (p: Plant) => void;
/** Draws a leaf at a placement, at a relative size. */
export type LeafFn = (at: THREE.Matrix4, size: number) => void;

export const TAU = Math.PI * 2;
export const GOLDEN = 2.39996;
export const DRY = hex('#8a7552');
export const WOOD = hex('#5d4f43');
export const WHITE = hex('#efece3');

export function plant(s: Sketch, r: FloraRecord, stage: Stage): Plant {
  const green = hex(r.colors.leaf);
  const leaf =
    stage === 'autumn'
      ? hex(r.colors.autumn ?? (r.evergreen ? r.colors.leaf : '#a08a50'))
      : stage === 'winter'
        ? r.evergreen || r.group === 'moss' || r.group === 'lichen' || r.group === 'fungus'
          ? mix(tone(green, 0.85), hex('#5c4a38'), 0.16)
          : DRY.clone()
        : green;
  return {
    s,
    r,
    h: r.heightCm / 100,
    stage,
    leaf,
    flower: hex(r.colors.flower ?? '#e8e4d8'),
    fruit: hex(r.colors.fruit ?? '#8a7552'),
    stem: mix(leaf, hex('#7a6a48'), 0.35),
    bloom: stage === 'bloom',
    fruiting: stage === 'fruit' || (stage === 'autumn' && r.colors.fruit !== null),
  };
}

export const on = (at: THREE.Matrix4, ...rest: THREE.Matrix4[]) => rest.reduce((m, n) => m.multiply(n), at.clone());

/** Curved path rising `height` from a point and leaning `lean` metres toward `yaw`, most at the top. */
export function arcPath(from: Point, yaw: number, height: number, lean: number, steps = 3, power = 2): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const d = lean * t ** power;
    return [from[0] + Math.sin(yaw) * d, from[1] + height * t, from[2] + Math.cos(yaw) * d];
  });
}

export function along(path: Point[], t: number): Point {
  const f = Math.min(0.9999, Math.max(0, t)) * (path.length - 1);
  const i = Math.floor(f);
  const k = f - i;
  const [a, b] = [path[i], path[i + 1]];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

export function leafFn(p: Plant, length: number, width: number, style: LeafStyle = {}, color = p.leaf, varied = 0.1): LeafFn {
  const vein = style.vein;
  return (at, size) => {
    const c = p.s.vary(color, varied);
    p.s.leaf(at, length * size, width * size, c, { ...style, vein: vein ?? mix(c, hex('#a9b88a'), 0.18), edge: style.edge ?? tone(c, 0.92) });
  };
}

export function whorl(p: Plant, y: number, n: number, leaf: LeafFn, o: { pitch?: number; yaw?: number; r?: number; at?: Point; vary?: number } = {}): void {
  const [x, , z] = o.at ?? [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = (o.yaw ?? 0) + (i / n) * TAU + p.s.rand(-0.08, 0.08);
    const r = o.r ?? 0;
    leaf(frame([x + Math.sin(a) * r, y, z + Math.cos(a) * r], a, (o.pitch ?? 0.1) + p.s.rand(-0.07, 0.07)), 1 - p.s.rand(0, o.vary ?? 0.12));
  }
}

/** Leaves one at a time up a stem. */
export function alternate(p: Plant, path: Point[], n: number, from: number, to: number, leaf: LeafFn, o: { pitch?: number; turn?: number; taper?: number; yaw?: number } = {}): void {
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0;
    const a = (o.yaw ?? 0) + i * (o.turn ?? GOLDEN) + p.s.rand(-0.15, 0.15);
    leaf(frame(along(path, from + (to - from) * t), a, (o.pitch ?? 0.35) + p.s.rand(-0.1, 0.1)), 1 - (o.taper ?? 0.4) * t);
  }
}

export interface BlossomStyle {
  pitch?: number;
  arch?: number;
  outline?: Outline;
  segments?: number;
  fold?: number;
  eye?: THREE.Color;
  /** Eye radius (m). */
  eyeR?: number;
  /** Petal colour at its base, fading outward. */
  throat?: THREE.Color;
  /** How far out the throat colour runs, 0 – 1. */
  reach?: number;
}

/** Open flower with separate petals. */
export function blossom(s: Sketch, at: THREE.Matrix4, petals: number, length: number, width: number, color: THREE.Color, o: BlossomStyle = {}): void {
  const eyeR = o.eyeR ?? length * 0.22;
  if (s.far) {
    const n = Math.min(5, Math.max(4, petals));
    s.fan(at, Array.from({ length: n }, (_, i) => [(i / n) * TAU, length * 0.95]), mix(color, o.eye ?? color, 0.35), color, { closed: true, cup: Math.sin(o.pitch ?? 0.3) * 0.6 });
    return;
  }
  for (let i = 0; i < petals; i++) {
    const c = s.vary(color, 0.05);
    const throat = o.throat;
    s.leaf(on(at, frame([0, 0, 0], (i / petals) * TAU + s.rand(-0.06, 0.06), o.pitch ?? 0.3)), length, width, c, {
      outline: o.outline ?? 'ovate',
      segments: o.segments ?? 3,
      arch: o.arch ?? 0.5,
      fold: o.fold ?? 0.15,
      soft: 0.5,
      paint: throat ? (t) => mix(throat, c, Math.min(1, t / (o.reach ?? 0.38))) : undefined,
    });
  }
  if (o.eye && eyeR > 0) s.blob(on(at, frame([0, eyeR * 0.5, 0])), eyeR, eyeR * 0.6, eyeR, o.eye);
}

/** Hanging or nodding bell opening along +Y. */
export function bell(s: Sketch, at: THREE.Matrix4, length: number, radius: number, color: THREE.Color, mouth = color, sides = 5): void {
  if (s.far) return s.blob(on(at, frame([0, length / 2, 0])), radius, length * 0.55, radius, color);
  s.lathe(at, [[radius * 1.2, length], [radius * 0.92, length * 0.72], [radius * 0.8, length * 0.3], [0, 0]], sides, (row) => (row === 0 ? mouth : color), { warp: (row, k) => (row === 0 ? 1 + (k % 2) * 0.12 : 1), soft: 0.15 });
}

/** Several berries close around a point. */
export function berries(p: Plant, at: Point, n: number, spread: number, radius: number, color = p.fruit, round: -1 | 0 | 1 = 1): void {
  if (p.s.far) return p.s.blob(frame(at), spread + radius * 0.6, spread * 0.8 + radius * 0.6, spread + radius * 0.6, color);
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN;
    const r = n === 1 ? 0 : spread * Math.sqrt((i + 0.5) / n);
    p.s.blob(frame([at[0] + Math.sin(a) * r, at[1] + (n === 1 ? 0 : spread * 0.55 * (1 - i / n)), at[2] + Math.cos(a) * r]), radius, radius, radius, p.s.vary(color, 0.12), round, tone(color, 0.45));
  }
}

/** Dome of small florets seen as flecks or beads. */
export function dome(p: Plant, at: THREE.Matrix4, radius: number, rise: number, n: number, size: number, color: THREE.Color, bead = false): void {
  const { s } = p;
  if (s.far) return s.blob(on(at, frame([0, rise * 0.3, 0])), radius, rise * 0.9, radius, color);
  for (let i = 0; i < n; i++) {
    const t = Math.sqrt((i + 0.5) / n);
    const a = i * GOLDEN;
    const q: Point = [Math.sin(a) * t * radius, rise * (1 - t * t) + s.rand(-0.1, 0.1) * rise, Math.cos(a) * t * radius];
    const c = s.vary(color, 0.14);
    if (bead) s.blob(on(at, frame(q)), size, size, size, c);
    else blossomFleck(s, on(at, facing(q, a, t * 0.7)), size, c);
  }
}

/** Tiny four-petalled floret: two crossed kites, four triangles. */
export function blossomFleck(s: Sketch, at: THREE.Matrix4, size: number, color: THREE.Color): void {
  const yaw = s.rand(0, TAU);
  for (let k = 0; k < 2; k++) s.leaf(on(at, frame([0, 0, 0], yaw + k * (Math.PI / 2), 0.05), frame([0, 0, -size])), size * 2, size * 1.05, color, { segments: 1, outline: 'round', arch: 0, fold: 0.1, soft: 0.6 });
}

/** Lobed leaf outline for {@link Sketch.fan}: one [angle, reach] per lobe, cut in to `sinus` between. */
export function lobes(tips: Array<[number, number]>, sinus: number, width: number, basal = 0.16): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  tips.forEach(([a, r], i) => {
    if (i === 0) out.push([a - width * 1.6, r * basal * 2]);
    out.push([a - width, r * 0.93], [a, r], [a + width, r * 0.93]);
    const next = tips[i + 1];
    if (next) out.push([(a + next[0]) / 2, Math.min(r, next[1]) * sinus]);
    else out.push([a + width * 1.6, r * basal * 2]);
  });
  return out;
}

/** Repeats `fn` at scattered spots, for species that grow as a small patch. */
export function patch(p: Plant, n: number, radius: number, fn: (i: number, far: number) => void, scale: [number, number] = [0.75, 1.05]): void {
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + p.s.rand(0, 0.6);
    const r = n === 1 ? 0 : radius * Math.sqrt((i + 0.35) / n);
    p.s.within(frame([Math.sin(a) * r, 0, Math.cos(a) * r], p.s.rand(0, TAU), 0, 0, p.s.rand(...scale)), () => fn(i, r / radius));
  }
}
