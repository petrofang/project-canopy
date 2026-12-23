import * as THREE from 'three/webgpu';
import {
  GOLDEN, TAU, WHITE, WOOD, along, arcPath, bell, berries, blossom, blossomFleck, dome, leafFn, on,
  type Builder, type LeafFn, type Plant,
} from './Plant';
import { facing, frame, hex, mix, tone, type Point } from './Sketch';

type Attach = (at: Point, yaw: number, i: number) => void;

interface Shrub {
  /** Height drawn (m); tall species are shown at understory size. */
  height: number;
  /** Stems from the ground, near and far. */
  stems: [number, number];
  /** How far (m) stem tips lean out. */
  spread: number;
  /** Stem radius at the ground (m). */
  girth: number;
  bark: THREE.Color;
  /** Side branches per stem and their length (m). */
  branches: [number, number];
  reach: number;
  /** Where up the stem branching starts, 0 – 1. */
  from: number;
  /** Leaves on each branch: pairs if opposite, singles otherwise. */
  leaves: [number, number];
  opposite?: boolean;
  /** Rise of branches and of leaves (rad). */
  rise?: number;
  leafPitch?: number;
  /** Share of leaves still held. */
  leafy?: number;
  leaf: LeafFn;
  /** Drawn at the end of each branch, and along it at each leaf. */
  tip?: Attach;
  node?: Attach;
  /** Dark heart that fills a dense crown. */
  mass?: THREE.Color;
}

/** Branching woody plant: arching stems, side branches, leaves set singly or in pairs. */
function shrub(p: Plant, o: Shrub): void {
  const { s } = p;
  const stems = s.pick(...o.stems);
  const bare = p.stage === 'winter' && !p.r.evergreen;
  let tip = 0;
  let node = 0;
  const clothe = (path: Point[], yaw: number, pitch: number, count: number, start: number) => {
    for (let i = 0; i < count; i++) {
      const t = start + (1 - start) * ((i + 0.6) / count);
      const at = along(path, Math.min(1, t));
      const size = 1 - (i / count) * 0.18;
      if (!bare && s.rand() < (o.leafy ?? 1)) {
        if (o.opposite) for (const side of [-1, 1]) o.leaf(frame(at, yaw + side * 1.15 + s.rand(-0.15, 0.15), (o.leafPitch ?? 0.1) + pitch * 0.25 + s.rand(-0.35, 0.2), s.rand(-0.25, 0.25)), size);
        else o.leaf(frame(at, yaw + (i % 2 ? 1 : -1) * s.rand(0.6, 1.15), (o.leafPitch ?? 0.1) + pitch * 0.3 + s.rand(-0.35, 0.3), s.rand(-0.35, 0.35)), size);
      }
      if (bare && !s.far) s.spine(frame(at, yaw + (i % 2 ? 0.8 : -0.8), pitch + 0.25), o.reach * 0.38, o.girth * 0.35, mix(o.bark, p.stem, 0.3));
      if (!s.far) o.node?.(at, yaw, node++);
    }
    const end = path[path.length - 1];
    if (!bare && s.rand() < (o.leafy ?? 1)) o.leaf(frame(end, yaw, (o.leafPitch ?? 0.1) + pitch * 0.4), 0.95);
    o.tip?.(end, yaw, tip++);
  };
  if (o.mass && !bare) {
    const [R, H] = [o.spread * 0.82, o.height * 0.62];
    const sides = s.pick(9, 6);
    s.lathe(frame([0, 0, 0]), [[0, H], [R * 0.62, H * 0.86], [R, H * 0.42], [R * 0.82, 0.01]], sides, (row) => tone(o.mass!, 1 - row * 0.12), { warp: (row, k) => 0.8 + 0.34 * Math.abs(Math.sin(k * 2.7 + row * 1.9)), lift: (row, k) => Math.sin(k * 1.9 + row) * H * 0.07, soft: 0.2 });
  }
  for (let k = 0; k < stems; k++) {
    const yaw = (k / stems) * TAU + s.rand(-0.35, 0.35);
    const H = o.height * (k === 0 ? 1 : s.rand(0.68, 0.98));
    const lean = o.spread * (k === 0 ? 0.35 : s.rand(0.65, 1.05));
    const r0 = o.girth * s.rand(0.75, 1.1);
    const start: Point = [Math.sin(yaw) * o.girth * 2.2, 0, Math.cos(yaw) * o.girth * 2.2];
    const stem = arcPath(start, yaw, H, lean, 4, s.rand(1.2, 1.9)).map((q, i): Point => (i === 0 || i === 4 ? q : [q[0] + s.rand(-0.05, 0.05) * lean, q[1], q[2] + s.rand(-0.05, 0.05) * lean]));
    s.tube(stem, [s.pick(r0, r0 * 1.4), r0 * 0.3], o.bark, mix(o.bark, p.stem, 0.35), s.pick(3, 2));
    const count = s.pick(...o.branches);
    for (let b = 0; b < count; b++) {
      const t = o.from + (1 - o.from) * ((b + 0.4) / count) * 0.94;
      const at = along(stem, t);
      const byaw = o.opposite ? yaw + (b % 2 ? 1 : -1) * (1.2 + s.rand(-0.3, 0.3)) + Math.floor(b / 2) * 0.7 : yaw + b * GOLDEN;
      const L = o.reach * (1.05 - t * 0.55) * s.rand(0.8, 1.15);
      const rise = o.rise ?? 0.5;
      const branch: Point[] = [0, 1].map((u) => [at[0] + Math.sin(byaw) * L * u * Math.cos(rise), at[1] + L * u * Math.sin(rise) * (1.15 - u * 0.15), at[2] + Math.cos(byaw) * L * u * Math.cos(rise)]);
      if (!s.far) s.tube(branch, [r0 * 0.4, r0 * 0.16], mix(o.bark, p.stem, 0.25), mix(o.bark, p.stem, 0.5), 2);
      clothe(branch, byaw, rise, s.pick(...o.leaves), 0.12);
    }
    clothe(stem.slice(3), yaw, 0.9, s.pick(2, 1), 0.1);
  }
}

const lightVein = (c: THREE.Color, k = 0.28) => mix(c, hex('#bccb9a'), k);

const hobblebush: Builder = (p) => {
  const { s } = p;
  const vein = lightVein(p.leaf, 0.22);
  shrub(p, {
    height: Math.min(1.35, p.h * 0.75), stems: [4, 3], spread: 0.72, girth: 0.01, bark: hex('#6a5548'),
    branches: [4, 2], reach: 0.44, from: 0.3, leaves: [1, 1], opposite: true, rise: 0.4, leafPitch: 0.02,
    leaf: leafFn(p, s.pick(0.17, 0.27), s.pick(0.15, 0.24), { outline: 'heart', segments: 3, arch: 0.5, fold: 0.16, vein, stripes: 0.16 }, p.leaf, 0.1),
    tip: (at, yaw, i) => {
      if (p.bloom && i % s.pick(5, 3) === s.pick(4, 2)) {
        const head = facing([at[0], at[1] + 0.025, at[2]], yaw, 0.2);
        if (s.far) return s.fan(head, [0, 1, 2, 3, 4].map((k) => [(k / 5) * TAU, 0.07]), tone(p.flower, 0.85), p.flower, { closed: true });
        // Showy sterile flowers ring a flat centre of tiny fertile ones.
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * TAU;
          s.fan(on(head, facing([Math.sin(a) * 0.054, 0.004, Math.cos(a) * 0.054], a, 0.15)), Array.from({ length: 10 }, (_, j) => [(j / 10) * TAU, j % 2 ? 0.0095 : 0.0165]), mix(p.flower, hex('#c8cfa0'), 0.5), p.flower, { closed: true, soft: 0.6 });
        }
        for (let k = 0; k < 9; k++) blossomFleck(s, on(head, frame([Math.sin(k * GOLDEN) * 0.012 * Math.sqrt(k), 0.002, Math.cos(k * GOLDEN) * 0.012 * Math.sqrt(k)])), 0.0055, mix(p.flower, hex('#c8cfa0'), 0.35));
      } else if (p.fruiting && i % s.pick(5, 6) === s.pick(4, 5)) berries(p, [at[0], at[1] + 0.02, at[2]], 9, 0.03, 0.006, i % 8 ? p.fruit : mix(p.fruit, hex('#2a2030'), 0.6), 0);
    },
  });
};

const stripedMaple: Builder = (p) => {
  const { s } = p;
  const H = Math.min(2.1, p.h);
  const lobe = (k: number) => 0.075 * k;
  const leaf: LeafFn = (at, size) => {
    const c = s.vary(p.leaf, 0.1);
    if (s.far) return s.leaf(at, 0.26 * size, 0.24 * size, c, { outline: 'obovate', arch: 0.7 });
    const k = size * 1.05;
    const stalk = 0.05 * k;
    s.spine(at, stalk * 1.4, 0.004, hex('#8a6a50'), p.stem);
    // Goose-foot outline: three forward-pointing lobes over a rounded base.
    s.fan(on(at, frame([0, 0, stalk + 0.055 * k], 0, -0.25)), [[-2.75, lobe(0.8) * k], [-1.9, lobe(0.98) * k], [-1.05, lobe(1.12) * k], [-0.78, lobe(1.42) * k], [-0.55, lobe(1.0) * k], [-0.3, lobe(1.06) * k], [0, lobe(1.62) * k], [0.3, lobe(1.06) * k], [0.55, lobe(1.0) * k], [0.78, lobe(1.42) * k], [1.05, lobe(1.12) * k], [1.9, lobe(0.98) * k], [2.75, lobe(0.8) * k]], lightVein(c, 0.32), (n) => (n % 3 === 0 ? c : tone(c, 0.93)), { closed: true, cup: -0.13 });
  };
  shrub(p, {
    height: H, stems: [2, 2], spread: 0.55, girth: 0.016, bark: hex('#6f7f52'),
    branches: [5, 4], reach: 0.55, from: 0.36, leaves: [2, 1], opposite: true, rise: 0.45, leafPitch: -0.05, leaf,
    tip: (at, yaw, i) => {
      if (!(p.bloom || p.stage === 'fruit') || i % 4 || s.far) return;
      const drop: Point[] = [at, [at[0] + Math.sin(yaw) * 0.02, at[1] - 0.05, at[2] + Math.cos(yaw) * 0.02], [at[0] + Math.sin(yaw) * 0.022, at[1] - 0.13, at[2] + Math.cos(yaw) * 0.022]];
      s.tube(drop, 0.0008, p.stem, p.stem, 3);
      for (let k = 0; k < 6; k++) {
        const q = along(drop, 0.3 + k * 0.14);
        if (p.bloom) s.blob(frame([q[0] + (k % 2 ? 0.006 : -0.006), q[1] - 0.004, q[2]]), 0.0055, 0.0062, 0.0055, p.flower);
        else for (const side of [-1, 1]) s.leaf(frame([q[0], q[1], q[2]], side * 1.3, -0.5), 0.024, 0.009, p.fruit, { segments: 1, outline: 'obovate' });
      }
    },
  });
  // White chalk lines on the green bark.
  if (!s.far) for (let k = 0; k < 7; k++) {
    const a = k * 0.9;
    s.spine(frame([Math.sin(a) * 0.018 + Math.sin(0.1) * 0.03, 0.12 + (k % 3) * 0.15, Math.cos(a) * 0.018 + 0.035], a, 1.52), 0.3, 0.004, hex('#c8cdb0'), hex('#a8b088'));
  }
};

const witchHazel: Builder = (p) => {
  const { s } = p;
  const H = Math.min(2.0, p.h);
  shrub(p, {
    height: H, stems: [4, 3], spread: 0.95, girth: 0.013, bark: hex('#7a6f62'),
    branches: [6, 2], reach: 0.5, from: 0.2, leaves: [4, 2], rise: 0.5, leafy: p.bloom ? 0.4 : 1,
    leaf: leafFn(p, s.pick(0.135, 0.3), s.pick(0.098, 0.22), { outline: 'obovate', segments: 3, wave: 0.3, arch: 0.4, fold: 0.14, stripes: 0.12 }, p.bloom ? hex(p.r.colors.autumn ?? '#cfae3e') : p.leaf, 0.14),
    node: (at, _yaw, i) => {
      if (p.bloom && i % 2 === 0) {
        // Four crumpled ribbons, on twigs that have almost shed their leaves.
        for (let k = 0; k < 4; k++) s.leaf(frame(at, k * 1.57 + i, s.rand(0.1, 0.9)), 0.024, 0.0042, p.flower, { segments: 1, outline: 'strap', arch: s.rand(0.4, 1.2), soft: 0.6 });
        s.blob(frame(at), 0.004, 0.004, 0.004, hex('#7a3a28'), -1);
      }
    },
    tip: (at, _yaw, i) => {
      if (p.bloom && s.far && i < 6) s.blob(frame(at), 0.035, 0.035, 0.035, p.flower);
    },
  });
};

/** Low heaths share upright wands and leathery leaves. */
const sheepLaurel: Builder = (p) => {
  const { s } = p;
  const leaf = leafFn(p, s.pick(0.056, 0.1), s.pick(0.021, 0.04), { outline: 'oval', segments: 1, arch: 0.6, fold: 0.15 });
  const whorled: LeafFn = (at, size) => {
    // Leaves hang in threes, dull blue-green above.
    for (let k = 0; k < s.pick(3, 1); k++) leaf(on(at, frame([0, 0, 0], (k - 1) * 2.05, -0.3)), size);
  };
  shrub(p, {
    height: p.h, stems: [7, 4], spread: 0.26, girth: 0.0038, bark: hex('#7a6250'),
    branches: [4, 1], reach: 0.14, from: 0.45, leaves: [2, 1], rise: 0.95, leafPitch: -0.05, leaf: whorled,
    tip: (at, _yaw, i) => {
      if (!p.bloom || i % s.pick(5, 2) % 3 !== 1) return;
      // Clusters sit below the newest leaves.
      const q: Point = [at[0], at[1] - 0.035, at[2]];
      if (s.far) return s.blob(frame(q), 0.028, 0.02, 0.028, p.flower);
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05;
        const c = s.vary(p.flower, 0.1);
        s.fan(facing([q[0] + Math.sin(a) * 0.02, q[1] + (k % 2) * 0.012, q[2] + Math.cos(a) * 0.02], a, 0.9), [0, 1, 2, 3, 4].map((j) => [(j / 5) * TAU, 0.009]), tone(c, 0.65), mix(c, WHITE, 0.15), { closed: true, cup: 0.45 });
      }
    },
  });
};

const labradorTea: Builder = (p) => {
  const { s } = p;
  const rust = hex('#8a5a38');
  const leaf: LeafFn = (at, size) => {
    const c = s.vary(p.leaf, 0.12);
    // Rolled margins let the woolly rust underside show along the edge.
    s.leaf(at, s.pick(0.05, 0.1) * size, s.pick(0.0165, 0.036) * size, c, { outline: 'strap', segments: 2, arch: 0.5, fold: -0.35, vein: tone(c, 0.8), edge: mix(c, rust, 0.38), soft: 0.4 });
  };
  shrub(p, {
    height: p.h * 0.92, stems: [7, 4], spread: 0.27, girth: 0.0042, bark: hex('#6e4a38'),
    branches: [3, 1], reach: 0.14, from: 0.36, leaves: [4, 1], rise: 0.95, leafPitch: 0.05, leaf,
    tip: (at, yaw, i) => {
      if ((!p.bloom && !p.fruiting) || i % s.pick(4, 2) !== s.pick(3, 1)) return;
      const head = facing([at[0], at[1] + 0.012, at[2]], yaw, 0.15);
      if (p.fruiting) return s.far ? undefined : dome(p, head, 0.018, 0.012, 5, 0.003, p.fruit, true);
      if (s.far) return s.blob(head, 0.03, 0.022, 0.03, p.flower);
      for (let k = 0; k < 8; k++) {
        const a = k * GOLDEN;
        const r = 0.0095 * Math.sqrt(k);
        const floret = on(head, facing([Math.sin(a) * r, 0.018 - r * 0.4, Math.cos(a) * r], a, r * 26));
        s.fan(floret, Array.from({ length: 5 }, (_, j) => [(j / 5) * TAU, 0.0085]), hex('#c9c79a'), s.vary(p.flower, 0.04), { closed: true, cup: 0.15 });
      }
    },
  });
};

const leatherleaf: Builder = (p) => {
  const { s } = p;
  const leaf = leafFn(p, s.pick(0.044, 0.095), s.pick(0.019, 0.042), { outline: 'oval', segments: s.pick(2, 1), arch: 0.2, fold: 0.15 }, p.leaf, 0.14);
  const n = s.pick(8, 5);
  for (let k = 0; k < n; k++) {
    const yaw = k * GOLDEN;
    const H = p.h * s.rand(0.6, 0.95);
    // Wands arch over at the tip, leaves shrinking toward the end.
    const path = arcPath([Math.sin(yaw) * 0.03, 0, Math.cos(yaw) * 0.03], yaw, H, H * 0.45, 5, 2.2);
    s.tube(path, [0.0032, 0.0012], hex('#7a5a46'), p.stem, s.pick(3, 2));
    const m = s.pick(15, 4);
    for (let i = 0; i < m; i++) {
      const t = 0.26 + (i / m) * 0.74;
      leaf(frame(along(path, t), yaw + (i % 2 ? 1 : -1) * s.rand(0.5, 1), 0.75 - t * 0.35, s.rand(-0.4, 0.4)), 1.2 - t * 0.35);
      if (p.bloom && t > 0.6 && !s.far) {
        const q = along(path, t);
        s.blob(facing([q[0], q[1] - 0.008, q[2]], yaw + (i % 2 ? 0.8 : -0.8), 0.25), 0.0042, 0.0068, 0.0042, p.flower, 0, tone(p.flower, 0.75));
      }
    }
    if (p.bloom && s.far) s.leaf(frame(along(path, 0.72), yaw, 0.7), H * 0.22, 0.022, mix(p.flower, p.leaf, 0.25), { outline: 'lance', arch: 0.6 });
  }
};

const juniper: Builder = (p) => {
  const { s } = p;
  const H = Math.min(0.75, p.h * 0.7);
  const glaucous = mix(p.leaf, hex('#a9bcb4'), 0.35);
  const sprays = s.pick(14, 8);
  for (let k = 0; k < sprays; k++) {
    const yaw = k * GOLDEN;
    const inner = k / sprays;
    const reach = 0.24 + inner * 0.5;
    const top = H * (1.05 - inner * 0.55) * s.rand(0.85, 1.1);
    const path: Point[] = [0.06, 0.4, 0.74, 1].map((t) => [Math.sin(yaw) * reach * t, top * (0.08 + 0.92 * t ** 1.35), Math.cos(yaw) * reach * t]);
    if (s.far) {
      for (const [t, side] of [[0.1, 0.35], [0.4, -0.45], [0.65, 0.2]]) s.leaf(frame(along(path, t), yaw + side, 0.35 + (1 - inner) * 0.6), reach * 0.5, 0.1, s.vary(tone(p.leaf, 0.7 + t * 0.4), 0.12), { outline: 'lance', arch: -0.4 });
      continue;
    }
    s.tube(path, [0.007, 0.002], hex('#7a5a46'), hex('#8a6a4c'), 2);
    // Prickly three-sided shoots, tips turned up.
    for (let b = 0; b < 7; b++) {
      const at = along(path, 0.16 + b * 0.14);
      const side = b === 6 ? 0 : b % 2 ? 0.8 : -0.8;
      const shoot = frame(at, yaw + side + s.rand(-0.2, 0.2), s.rand(0.45, 0.95));
      const c = s.vary(p.leaf, 0.16);
      for (let j = 0; j < 9; j++) s.spine(on(shoot, frame([0, 0, j * 0.0135], 0, 0, j * 2.1), frame([0, 0, 0], 0, 0.42)), 0.062, 0.015, tone(c, 0.72), mix(c, glaucous, j % 3 === 0 ? 0.75 : 0.25), 0.4);
    }
    if (k % 2 === 0) for (let j = 0; j < 3; j++) {
      const q = along(path, 0.5 + j * 0.13);
      s.blob(frame([q[0] + 0.012, q[1] + 0.028, q[2]]), 0.0048, 0.0048, 0.0048, p.fruit);
    }
  }
};

const hazelnut: Builder = (p) => {
  const { s } = p;
  shrub(p, {
    height: Math.min(1.9, p.h), stems: [5, 3], spread: 0.68, girth: 0.009, bark: hex('#75685a'),
    branches: [6, 2], reach: 0.38, from: 0.18, leaves: [5, 2], rise: 0.6,
    leafy: p.bloom ? 0.3 : 1,
    leaf: leafFn(p, s.pick(0.125, 0.29) * (p.bloom ? 0.5 : 1), s.pick(0.09, 0.21) * (p.bloom ? 0.5 : 1), { outline: 'ovate', segments: 2, arch: 0.5, stripes: 0.14 }, p.leaf, 0.12),
    node: (at, yaw, i) => {
      if (p.bloom && i % 4 === 0) for (const k of [0, 1]) s.tube([at, [at[0] + k * 0.01, at[1] - 0.06, at[2] + 0.004]], [0.0045, 0.0032], p.flower, tone(p.flower, 0.8), 3);
      else if (p.fruiting && i % 16 === 3) {
        // Bristly husk drawn out into a beak.
        s.blob(frame([at[0], at[1] - 0.01, at[2]]), 0.009, 0.009, 0.009, p.fruit, 1);
        s.tube([[at[0], at[1] - 0.012, at[2]], [at[0] + Math.sin(yaw) * 0.02, at[1] - 0.04, at[2] + Math.cos(yaw) * 0.02]], [0.006, 0.0018], p.fruit, tone(p.fruit, 0.85), 4);
      }
    },
  });
};

const winterberry: Builder = (p) => {
  const { s } = p;
  const red = p.fruiting || p.stage === 'winter';
  shrub(p, {
    height: Math.min(1.7, p.h), stems: [6, 3], spread: 0.6, girth: 0.0095, bark: hex('#5f574e'),
    branches: [6, 2], reach: 0.34, from: 0.16, leaves: [8, 2], rise: 0.7, leafy: p.stage === 'autumn' ? 0.3 : p.stage === 'fruit' ? 0.7 : 1,
    leaf: leafFn(p, s.pick(0.108, 0.27), s.pick(0.06, 0.15), { outline: 'oval', segments: 1, arch: 0.4, teeth: 0.05 }, p.leaf, 0.12),
    node: (at, _yaw, i) => {
      if (red && i % (p.stage === 'fruit' ? 5 : 3) === 0) s.blob(frame([at[0] + (i % 2 ? 0.006 : -0.006), at[1] + 0.005, at[2] + (i % 3) * 0.003]), 0.0085, 0.0085, 0.0085, s.vary(p.fruit, 0.1), -1);
      else if (p.bloom && i % 6 === 0) blossomFleck(s, facing(at, i, 0.5), 0.0045, p.flower);
    },
    tip: (at, _yaw, i) => {
      if (s.far && red && i % 2 === 0) s.blob(frame(at), 0.022, 0.03, 0.022, p.fruit);
    },
  });
};

const meadowsweet: Builder = (p) => {
  const { s } = p;
  const H = p.h * 0.9;
  for (let k = 0; k < s.pick(6, 3); k++) {
    const yaw = k * GOLDEN;
    const top = H * s.rand(0.75, 1);
    const path = arcPath([Math.sin(yaw) * 0.03, 0, Math.cos(yaw) * 0.03], yaw, top, 0.14, 4, 1.8);
    s.tube(path, [0.0034, 0.0016], hex('#8a6248'), p.stem, 3);
    const m = p.stage === 'winter' ? 0 : s.pick(19, 6);
    const leaf = leafFn(p, s.pick(0.062, 0.12), s.pick(0.021, 0.046), { outline: 'obovate', segments: 2, arch: 0.35, teeth: 0.1 }, p.leaf, 0.12);
    for (let i = 0; i < m; i++) leaf(frame(along(path, 0.18 + (i / m) * 0.64), i * GOLDEN, 0.65), 1 - (i / m) * 0.3);
    if (p.stage === 'leaf') continue;
    const c0 = p.bloom ? p.flower : p.fruit;
    if (s.far) {
      s.blob(frame(along(path, 0.93)), 0.026, 0.07, 0.026, c0);
      continue;
    }
    // Steeple of tiny flowers around a pale core.
    s.tube([along(path, 0.8), along(path, 1)], [0.007, 0.002], mix(c0, p.leaf, 0.45), mix(c0, p.leaf, 0.2), 4);
    for (let i = 0; i < 22; i++) {
      const t = i / 22;
      const q = along(path, 0.8 + t * 0.2);
      const a = i * GOLDEN;
      const r = 0.034 * (1 - t) ** 0.8 + 0.002;
      blossomFleck(s, facing([q[0] + Math.sin(a) * r, q[1] + 0.014, q[2] + Math.cos(a) * r], a, 0.8), 0.0098, s.vary(mix(c0, hex('#d8b0b8'), p.bloom ? 0.25 : 0), 0.08));
    }
  }
};

const lilac: Builder = (p) => {
  const { s } = p;
  shrub(p, {
    height: Math.min(2.1, p.h), stems: [5, 3], spread: 0.76, girth: 0.015, bark: hex('#7a6f64'),
    branches: [4, 2], reach: 0.44, from: 0.2, leaves: [2, 1], opposite: true, rise: 0.75, leafPitch: 0.0,
    leaf: leafFn(p, s.pick(0.125, 0.29), s.pick(0.105, 0.24), { outline: 'heart', segments: 2, arch: 0.4, fold: 0.22 }, p.leaf, 0.12),
    tip: (at, yaw, i) => {
      if (!p.bloom || i % 3 !== (s.far ? 2 : 1)) return;
      const head = facing([at[0], at[1] + 0.02, at[2]], yaw, 0.4);
      if (s.far) return s.blob(on(head, frame([0, 0.05, 0])), 0.05, 0.095, 0.05, p.flower);
      s.lathe(head, [[0, 0.17], [0.026, 0.11], [0.044, 0.045], [0, 0]], 5, (row) => tone(p.flower, 0.75 + row * 0.03));
      for (let k = 0; k < 11; k++) {
        const t = k / 11;
        const a = k * GOLDEN;
        s.leaf(on(head, facing([Math.sin(a) * 0.043 * (1 - t), 0.035 + t * 0.13, Math.cos(a) * 0.043 * (1 - t)], a, 1.0), frame([0, 0, -0.016])), 0.036, 0.031, s.vary(mix(p.flower, hex('#7d5a94'), (k % 3) * 0.2), 0.12), { segments: 1, outline: 'round', arch: 0, soft: 0.5 });
      }
    },
  });
};

export const SHRUBS: Record<string, Builder> = {
  hobblebush,
  striped_maple: stripedMaple,
  witch_hazel: witchHazel,
  sheep_laurel: sheepLaurel,
  labrador_tea: labradorTea,
  leatherleaf,
  common_juniper: juniper,
  beaked_hazelnut: hazelnut,
  winterberry,
  meadowsweet,
  common_lilac: lilac,
};

/** Any shrub without a portrait of its own. */
export const genericShrub: Builder = (p) => {
  const { s, r } = p;
  if (r.leafShape === 'needle') return juniper(p);
  const tall = r.form === 'shrub_tall';
  const height = Math.min(tall ? 2.3 : 1.1, p.h);
  const L = tall ? 0.09 : 0.045;
  const outline = r.leafShape === 'heart' ? 'heart' : r.leafShape === 'lance' ? 'lance' : 'oval';
  shrub(p, {
    height, stems: tall ? [6, 3] : [8, 4], spread: height * 0.32, girth: tall ? 0.011 : 0.004, bark: WOOD,
    branches: tall ? [5, 2] : [3, 1], reach: height * 0.17, from: 0.3, leaves: [5, 2], rise: 0.7,
    leaf: leafFn(p, L * s.pick(1, 2.1), L * s.pick(1, 2.1) * (outline === 'lance' ? 0.32 : outline === 'heart' ? 0.9 : 0.55), { outline, segments: 2, arch: 0.4 }),
    tip: (at, yaw, i) => {
      if (i % 2) return;
      if (p.bloom) {
        if (s.far) s.blob(frame(at), L * 0.5, L * 0.4, L * 0.5, p.flower);
        else if (r.flowerShape === 'bell') bell(s, facing(at, yaw, 2.6), 0.009, 0.0035, p.flower);
        else if (r.flowerShape === 'star') blossom(s, facing(at, yaw, 0.4), r.petals ?? 5, 0.012, 0.008, p.flower, { segments: 2 });
        else dome(p, facing(at, yaw, 0.2), L * 0.45, L * 0.25, 10, 0.004, p.flower);
      } else if (p.fruiting) berries(p, at, 4, 0.01, 0.0045, p.fruit, 0);
    },
  });
};
