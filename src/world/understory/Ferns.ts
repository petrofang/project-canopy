import * as THREE from 'three/webgpu';
import { DRY, GOLDEN, TAU, on, type Builder, type Plant } from './Plant';
import { frame, hex, mix, tone, type Point } from './Sketch';

type Pinna = 'eared' | 'narrow' | 'oblong' | 'lacy' | 'lobed' | 'wavy';

interface Frond {
  length: number;
  width: number;
  /** Pairs of side leaflets. */
  pairs: number;
  pinna: Pinna;
  /** Leaflet length along the blade (0 base – 1 tip) as a fraction of half the width. */
  taper: (t: number) => number;
  /** Bare stalk below the blade, as a fraction of the length. */
  stipe: number;
  /** Rise at the base (rad) and how far it bends over by the tip. */
  pitch: number;
  bend: number;
  /** Leaflet angle forward of square to the midrib (rad). */
  sweep?: number;
  color: THREE.Color;
  stalk: THREE.Color;
  /** Leaflet pairs along the blade replaced by brown fertile ones. */
  fertile?: (t: number) => boolean;
  /** Lobes on each side of a lacy leaflet. */
  lobes?: number;
}

/** One arching frond with true leaflets. */
function frond(p: Plant, at: Point, yaw: number, f: Frond): void {
  const { s } = p;
  const steps = s.pick(6, 3);
  const path: Point[] = [[0, 0, 0]];
  const pitchAt = (t: number) => f.pitch - f.bend * t ** 1.4;
  for (let i = 1; i <= 24; i++) {
    const a = pitchAt((i - 0.5) / 24);
    const [, y, z] = path[i - 1];
    path.push([0, y + (Math.sin(a) * f.length) / 24, z + (Math.cos(a) * f.length) / 24]);
  }
  s.within(frame(at, yaw, 0), () => {
    const every = 24 / steps;
    const r = f.length * 0.0048;
    if (!s.far) s.tube(path.filter((_, i) => i % every === 0), [r, r * 0.3], f.stalk, mix(f.stalk, f.color, 0.6), 2);
    if (s.far) {
      // The whole blade as one bent, tapering strip.
      const rows = [0, 0.32, 0.68, 1].map((t): Point[] => {
        const q = path[Math.round((f.stipe * 0.5 + (1 - f.stipe * 0.5) * t) * 24)];
        const w = (f.width / 2) * f.taper(t) * 0.82;
        return t === 0 || t === 1 ? [q] : [[-w, q[1] + w * 0.12, q[2]], [0, q[1], q[2]], [w, q[1] + w * 0.12, q[2]]];
      });
      s.surface(frame([0, 0, 0]), rows, (row, k) => (row === 1 && f.fertile?.(0.4) ? mix(hex('#5a4028'), f.color, 0.35) : tone(f.color, k === 1 || row === 0 ? 0.78 : 0.97)), false, 0.5);
      return;
    }
    const { pairs } = f;
    for (let i = 0; i < pairs; i++) {
      const t = (i + 0.3) / pairs;
      const along = f.stipe + (1 - f.stipe) * t;
      const j = Math.min(23, Math.floor(along * 24));
      const k = along * 24 - j;
      const q: Point = [0, path[j][1] + (path[j + 1][1] - path[j][1]) * k, path[j][2] + (path[j + 1][2] - path[j][2]) * k];
      const L = (f.width / 2) * f.taper(t);
      if (L < 0.003) continue;
      const spacing = (f.length * (1 - f.stipe)) / pairs;
      const brown = f.fertile?.(t) ?? false;
      const c = s.vary(brown ? hex('#5f4227') : f.color, 0.07);
      const lie = pitchAt(along);
      for (const side of [-1, 1]) {
        const m = on(frame([0, q[1], q[2]], 0, lie), frame([0, 0, 0], side * (Math.PI / 2 - (f.sweep ?? 0.25) - t * 0.35), 0.1 - (i % 2) * 0.04));
        pinna(p, m, brown ? L * 0.42 : L, brown ? spacing * 0.75 : spacing, c, f, side);
      }
    }
    // Blade tip.

    s.leaf(frame([0, path[22][1], path[22][2]], 0, pitchAt(1)), f.length * 0.075, f.width * 0.07, f.color, { segments: 1, outline: 'lance' });

  });
}

function pinna(p: Plant, m: THREE.Matrix4, length: number, spacing: number, color: THREE.Color, f: Frond, side: number): void {
  const { s } = p;
  const soft = { soft: 0.5 };
  switch (f.pinna) {
    case 'eared': {
      // Christmas fern: a little stocking with its toe up at the base.
      s.leaf(m, length, spacing * 1.06, color, { outline: 'ovate', segments: 1, arch: 0.25, fold: 0.05, ...soft });
      s.spine(on(m, frame([0, 0.0005, length * 0.03], -side * 1.05)), spacing * 0.62, length * 0.3, color, color, 0.5);
      return;
    }
    case 'narrow':
      s.leaf(m, length, spacing * 1.18, color, { outline: 'lance', segments: 1, arch: 0.2, fold: 0.04, ...soft });
      return;
    case 'oblong':
      s.leaf(m, length, spacing * 1.12, color, { outline: 'oval', segments: 1, arch: 0.25, fold: 0.1, ...soft });
      return;
    case 'lobed':
      // Solid along the midrib, notched into round-tipped lobes at the margin.
      s.leaf(m, length, spacing * 1.02, color, { outline: 'ovate', segments: 1, arch: 0.15, fold: 0.04, ...soft });
      for (const k of [-1, 1]) s.spine(on(m, frame([0, -length * 0.02, length * 0.6], k * 1.05)), spacing * 0.6, length * 0.36, tone(color, 0.93), color, 0.55);
      return;
    case 'wavy':
      s.leaf(m, length, spacing * 0.98, color, { outline: 'oval', segments: 3, wave: 0.16, arch: 0.3, fold: 0.06, vein: mix(color, hex('#c0cc98'), 0.3), ...soft });
      return;
    default: {
      // Cut nearly to the midrib: a narrow blade with a comb of small lobes down each side.
      const n = Math.max(1, Math.round((f.lobes ?? 3) * Math.min(1, length / (f.width * 0.3))));
      const w = spacing * 0.72;
      s.leaf(m, length, spacing * 0.62, color, { outline: 'lance', segments: 1, arch: 0.28, fold: 0.03, ...soft });
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const reach = w * (1 - t * 0.55);
        const base = (length / n) * 0.62;
        const z = (t * 0.86 + 0.1) * length;
        const droop = -t * t * length * 0.14;
        const c = tone(color, 0.94 + (i % 2) * 0.09);
        for (const k of [-1, 1]) s.spine(on(m, frame([0, droop, z], k * 0.98, -0.05)), reach, base, tone(c, 0.92), c, 0.55);
      }
    }
  }
}

/** Ring of fronds from one crown. */
function vase(p: Plant, n: [number, number], make: (i: number) => Frond, r = 0.012): void {
  const count = p.s.pick(...n);
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * TAU + p.s.rand(-0.22, 0.22);
    frond(p, [Math.sin(yaw) * r, 0, Math.cos(yaw) * r], yaw, make(i));
  }
}

const lanceBlade = (t: number) => Math.min(1, 0.55 + t * 2.2) * (1 - t) ** 0.75 * 1.18;
/** Broadest well above the middle, tapering almost to nothing at the base. */
const plume = (t: number) => (t < 0.68 ? 0.1 + 0.9 * (t / 0.68) ** 0.9 : ((1 - t) / 0.32) ** 0.62);
const ellipse = (t: number) => Math.sin(Math.PI * (0.16 + t * 0.84)) ** 0.7;
const triangle = (t: number) => (1 - t) ** 0.85;

const christmas: Builder = (p) => {
  // Evergreen: last year's fronds lie flat by winter.
  const flat = p.stage === 'winter';
  vase(p, [6, 6], () => ({
    length: p.h * p.s.rand(1.0, 1.25), width: 0.115, pairs: 18, pinna: 'eared', taper: lanceBlade, stipe: 0.22,
    pitch: flat ? 0.5 : p.s.rand(0.95, 1.25), bend: flat ? 0.55 : p.s.rand(0.95, 1.4), sweep: 0.08,
    color: p.s.vary(p.leaf, 0.08), stalk: hex('#7a6a48'),
  }));
};

const hayScented: Builder = (p) => {
  const { s } = p;
  // Fronds rise singly from a creeping rootstock, so a patch has no crowns.
  const n = s.pick(3, 5);
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN;
    const r = 0.13 * Math.sqrt(i / n);
    frond(p, [Math.sin(a) * r, 0, Math.cos(a) * r], a + s.rand(-0.6, 0.6), {
      length: p.h * s.rand(0.95, 1.2), width: p.h * 0.4, pairs: 14, pinna: 'lacy', lobes: 3, taper: (t) => (1 - t) ** 0.8 * Math.min(1, 0.8 + t),
      stipe: 0.27, pitch: s.rand(1.15, 1.4), bend: s.rand(0.75, 1.2), color: s.vary(p.leaf, 0.09), stalk: hex('#9a7a4c'),
    });
  }
};

const sensitive: Builder = (p) => {
  const { s } = p;
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN;
    const r = 0.1 * Math.sqrt(i / n);
    if (p.stage !== 'winter') frond(p, [Math.sin(a) * r, 0, Math.cos(a) * r], a, {
      length: p.h * s.rand(0.95, 1.15), width: p.h * 0.62, pairs: 8, pinna: 'wavy', taper: triangle, stipe: 0.42,
      pitch: s.rand(1.2, 1.45), bend: s.rand(0.9, 1.35), sweep: 0.12, color: s.vary(p.leaf, 0.08), stalk: mix(p.stem, hex('#a89868'), 0.4),
    });
  }
  // Separate fertile stalks carry rows of hard brown beads right through winter.
  if (p.stage === 'leaf' || p.stage === 'bloom') return;
  for (let k = 0; k < s.pick(1, 2); k++) {
    const x = 0.03 + k * 0.045;
    const H = p.h * 0.62;
    s.tube([[x, 0, 0.02], [x + 0.006, H, 0.025]], 0.0018, hex('#5a4430'), hex('#4c3826'), 3);
    if (s.far) s.leaf(frame([x, H * 0.7, 0.02], 0, 1.5), H * 0.35, 0.035, hex('#4a3524'), { arch: 0 });
    else for (let j = 0; j < 12; j++) for (const side of [-1, 1]) s.blob(frame([x + 0.004 + side * 0.0085, H * 0.72 + j * 0.0095, 0.025]), 0.0048, 0.0052, 0.0048, hex('#5a4230'), -1);
  }
};

const ostrich: Builder = (p) => {
  const { s } = p;
  if (p.stage !== 'winter') vase(p, [6, 6], () => ({
    length: p.h * s.rand(0.98, 1.12), width: p.h * 0.235, pairs: 25, pinna: 'narrow', taper: plume, stipe: 0.05,
    pitch: s.rand(1.32, 1.46), bend: s.rand(0.6, 0.95), sweep: 0.3, color: s.vary(p.leaf, 0.07), stalk: hex('#7d7a4c'),
  }), 0.03);
  // Short, stiff fertile plumes stand in the middle of the vase.
  if (p.stage === 'fruit' || p.stage === 'winter' || p.stage === 'autumn') for (let k = 0; k < 2; k++) {
    const a = k * 2.2;
    const [x, z] = [Math.sin(a) * 0.02, Math.cos(a) * 0.02];
    s.leaf(frame([x, 0.02, z], a, 1.45), p.h * 0.42, 0.05, hex('#5a3f28'), { outline: 'obovate', segments: s.pick(8, 1), teeth: 0.4, arch: -0.25, fold: 0.5 });
  }
};

const interrupted: Builder = (p) => {
  const { s } = p;
  if (p.stage === 'winter') return deadFronds(p);
  const fertileNow = p.stage !== 'autumn';
  vase(p, [6, 6], (i) => ({
    length: p.h * s.rand(0.98, 1.15), width: p.h * 0.29, pairs: 22, pinna: 'oblong', taper: ellipse, stipe: 0.2,
    pitch: s.rand(1.25, 1.45), bend: s.rand(0.65, 1.0), sweep: 0.15, color: s.vary(p.leaf, 0.07), stalk: hex('#8a7a4c'),
    fertile: fertileNow && i % 2 === 0 ? (t) => t > 0.3 && t < 0.52 : undefined,
  }), 0.025);
};

/** Black wiry stalk forking into a flat fan of fingers. */
const maidenhair: Builder = (p) => {
  const { s, h } = p;
  const black = hex('#2a211c');
  for (let i = 0; i < 2; i++) {
    const a = i * 2.5 + 0.4;
    const r = 0.1;
    const H = h * s.rand(0.72, 0.92);
    s.within(frame([Math.sin(a) * r, 0, Math.cos(a) * r], a + s.rand(-0.2, 0.2)), () => {
      s.tube([[0, 0, 0], [0, H * 0.55, 0.02], [0, H + 0.003, 0.08]], [0.0016, 0.0012], black, black, 3);
      const fingers = s.pick(9, 7);
      for (let f = 0; f < fingers; f++) {
        const u = (f / (fingers - 1)) * 2 - 1;
        const side = Math.sign(u) || 1;
        // Fingers leave the outer curve of two back-swept arms.
        const arm = Math.abs(u);
        const base: Point = [side * 0.075 * Math.sin(arm * 2.3), H + 0.004 - arm * 0.01, 0.05 + 0.03 - 0.075 * arm * arm * 1.1];
        const yaw = u * 1.85;
        const L = h * 0.44 * (1 - arm * 0.45);
        const c = s.vary(p.leaf, 0.08);
        if (s.far) {
          s.leaf(frame(base, yaw, 0.05), L, 0.038, c, { outline: 'strap', arch: 0.3 });
          continue;
        }
        const m = frame(base, yaw, 0.06);
        s.spine(m, L * 0.98, 0.0022, black, black);
        const k = Math.round(9 * (1 - arm * 0.3));
        for (let j = 0; j < k; j++) {
          const t = (j + 0.6) / k;
          for (const lr of [-1, 1]) {
            const size = 0.029 * (1 - t * 0.4);
            s.leaf(on(m, frame([0, -L * 0.12 * t * t, L * t], lr * (1.35 - t * 0.35), 0.05)), size, size * 0.78, c, { outline: 'obovate', segments: 1, arch: 0.15, fold: 0.02, soft: 0.55 });
          }
        }
        s.leaf(on(m, frame([0, -L * 0.12, L])), 0.011, 0.009, c, { segments: 1 });
      }
      // The two arms themselves.
      for (const side of [-1, 1]) s.tube([0, 0.35, 0.7, 1].map((v): Point => [side * 0.075 * Math.sin(v * 2.3), H + 0.004 - v * 0.01, 0.08 - 0.0825 * v * v]), 0.0011, black, black, 2);
    });
  }
};

function deadFronds(p: Plant): void {
  vase(p, [5, 5], () => ({ length: p.h * 0.8, width: p.h * 0.2, pairs: 12, pinna: 'narrow', taper: ellipse, stipe: 0.2, pitch: 0.55, bend: 0.75, color: p.s.vary(DRY, 0.12), stalk: tone(DRY, 0.7) }));
}

/** Upright bottlebrush shoots, forking once or twice, shining dark green. */
const shiningClubmoss: Builder = (p) => {
  const { s, h } = p;
  const shoots = s.pick(8, 8);
  for (let i = 0; i < shoots; i++) {
    const a = i * GOLDEN;
    const r = 0.075 * Math.sqrt(i / shoots);
    const H = Math.min(0.17, h) * s.rand(0.7, 1.05);
    const lean = 0.03;
    const base: Point = [Math.sin(a) * r, 0, Math.cos(a) * r];
    const tip: Point = [base[0] + Math.sin(a) * lean, H, base[2] + Math.cos(a) * lean];
    const c = s.vary(p.leaf, 0.12);
    if (s.far) {
      s.blob(frame([(base[0] + tip[0]) / 2, H / 2, (base[2] + tip[2]) / 2]), 0.011, H * 0.55, 0.011, c);
      continue;
    }
    s.tube([base, tip], 0.0026, tone(c, 0.5), tone(c, 0.65), 3);
    const rows = 15;
    for (let j = 0; j < rows; j++) {
      const t = j / (rows - 1);
      const zone = 0.8 + 0.2 * Math.sin(t * 15);
      const q: Point = [base[0] + (tip[0] - base[0]) * t, H * t, base[2] + (tip[2] - base[2]) * t];
      for (let k = 0; k < 5; k++) s.spine(frame(q, (k / 5) * TAU + j * 0.63, t > 0.85 ? 1.0 : 0.25 - (j % 2) * 0.25), 0.0135 * zone, 0.0046, tone(c, 0.72), mix(c, hex('#8fb070'), 0.2), 0.35);
    }
  }
};

export const FERNS: Record<string, Builder> = {
  christmas_fern: christmas,
  hay_scented_fern: hayScented,
  sensitive_fern: sensitive,
  ostrich_fern: ostrich,
  maidenhair_fern: maidenhair,
  interrupted_fern: interrupted,
  shining_clubmoss: shiningClubmoss,
};

export const genericFern: Builder = (p) => {
  if (p.stage === 'winter' && !p.r.evergreen) return deadFronds(p);
  if (p.r.form === 'fern_carpet') return hayScented(p);
  vase(p, [6, 6], () => ({
    length: p.h * p.s.rand(0.95, 1.15), width: p.h * 0.28, pairs: 14, pinna: 'lobed', taper: ellipse, stipe: 0.2,
    pitch: p.s.rand(1.15, 1.4), bend: p.s.rand(0.8, 1.2), color: p.s.vary(p.leaf, 0.08), stalk: hex('#8a7a4c'),
  }));
};

