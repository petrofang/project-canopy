import { add, clamp01, lerp, mixC, norm, smooth, tint, type Paint, type V3 } from './Sculpt';
import {
  FACING, LITTER, SOIL, TAU, TREES, bole, branch, bump, crown, fern, jagged, leafScatter, log, rock, rootwad, seedling, turn, type Builder,
} from './EvidenceParts';

// ------------------------------------------------------------------ wind and decay

const pillow_and_cradle: Builder = (s) => {
  // Tree fell toward +X: pit on the left where the roots came out, pillow where the rootwad rotted down, log beyond.
  const pit = -1.25;
  s.disc(-0.1, 0, 3.3, 9, 32, (_, __, x, z) => {
    const p = Math.hypot((x - pit) / 1.15, z / 1.35);
    const m = Math.hypot((x - 0.75) / 0.85, z / 1.5);
    const lip = 0.24 * Math.exp(-(((p - 1.25) / 0.35) ** 2));
    return Math.max(0.015, lip + 0.78 * Math.exp(-(m ** 2.6)) * (0.94 + 0.08 * Math.sin(z * 4 + x * 2))) - (Math.hypot(x + 0.1, z) > 3.25 ? 0.05 : 0);
  }, (r, _, x, z) => {
    const p = Math.hypot((x - pit) / 1.15, z / 1.35);
    const m = Math.hypot((x - 0.75) / 0.85, z / 1.5);
    const deep = 1 - smooth(0.55, 1.05, p);
    return { color: mixC(tint(LITTER), tint('#4b3a26'), deep), aux: [clamp01(1.05 - m * 0.5) * (1 - deep), 1 - smooth(0.7, 1, r), 0.12 * deep, 0.85 * deep] };
  }, 1.15);
  // What is left of the rootwad: silvered stubs poking from the moss.
  for (let i = 0; i < 9; i++) {
    const z = lerp(-1.1, 1.1, i / 8) + s.jit(0.1);
    const h = 0.72 * Math.exp(-((Math.abs(z) / 1.5) ** 2.6));
    const base = s.on(0.62 + s.jit(0.12), z, h - 0.12);
    const L = s.range(0.22, 0.6);
    const d: V3 = [-0.55 + s.jit(0.4), s.range(0.4, 1.1), z * 0.6 + s.jit(0.3)];
    const t = s.tube([base, add(add(base, norm(d), L * 0.6), [0, 0, s.jit(0.05)]), add(add(base, norm(d), L), [s.jit(0.09), -0.02, s.jit(0.09)])], (k) => 0.05 * (1 - k * 0.6), {
      layer: 'wood', cols: 6, rows: 3, paint: (_, y) => ({ color: tint('#847a6c'), aux: [0.85 * (1 - smooth(0.1, 0.4, y)), 0.4, 0, 0.5] }),
    });
    if (i % 2) jagged(s, t, 1, 0.07, 0.4, 4);
  }
  log(s, { x: 1.2, z: 0.05, dir: 0.03, length: 3.4, r0: 0.27, r1: 0.19, sink: 0.95, layer: 'wood', color: '#6b553f', cols: 12, shape: (a, y) => 1 + 0.12 * Math.sin(a * 2 + y * 3), aux: (a) => [0.95 * (0.6 + 0.4 * Math.cos(a)), 0.2, 0, 0.5] });
  leafScatter(s, 70, () => {
    const a = s.rand() * TAU;
    const r = Math.sqrt(s.rand());
    return [pit + Math.cos(a) * r * 0.9, 0.03, Math.sin(a) * r * 1.05];
  });
  seedling(s, TREES.yellowBirch, s.on(0.85, 0.35, 0.72), 0.6, 5, 0.36);
  seedling(s, TREES.hemlock, s.on(0.7, -0.45, 0.68), 0.5, 7);
  for (let i = 0; i < 4; i++) fern(s, s.on(1.5 + s.jit(0.4), (i % 2 ? 1 : -1) * s.range(0.8, 1.5), 0.1), 0.4, 4);
  return { x: 0, y: s.ground(0, 0) + 0.35, z: 0, radius: 2.1 };
};

const aligned_deadfalls: Builder = (s) => {
  const heading = 0.1;
  const rows: Array<[number, number, number, number]> = [[-3.7, -3.3, 7.4, 0.24], [-2.4, -1.5, 8.2, 0.29], [-3.9, 0.5, 6.8, 0.2], [-2.8, 2.1, 7.6, 0.25]];
  for (const [i, [x, z, L, r]] of rows.entries()) {
    const dir = heading + s.jit(0.05);
    rootwad(s, x, z, dir, r * 3, 0.9);
    const t = log(s, {
      x, z, dir, length: L, r0: r, r1: r * 0.42, sink: 0.42, prop: 0.16, layer: i % 2 ? 'sugar_maple' : 'wood', color: i % 2 ? '#6a5f52' : '#7a6a57', cols: 11,
      aux: (a, k) => [0.98 * clamp01(0.7 + 0.45 * Math.cos(a) - 0.1 * k), 0.4, i % 2 ? 0.42 * smooth(0.3, 0.9, k) : 0, 0.42],
    });
    for (let k = 0; k < 6; k++) {
      const f = t.frame(lerp(0.4, 0.95, k / 5));
      const side = k % 2 ? 1 : -1;
      const d = norm([f.d[0] * 0.7, s.range(0.9, 1.7), f.d[2] * 0.7 + side * 0.7]);
      const l = r * (1 - k * 0.09) + s.range(0.08, 0.4);
      s.tube([f.p, add(f.p, d, l * 0.6), add(f.p, d, l)], (q) => 0.03 * (1 - q * 0.7), { layer: 'wood', cols: 4, rows: 2, paint: () => ({ color: tint('#6f6557'), aux: [0.3, 0.4, 0, 0.5] }) });
    }
  }
  return { x: 0.3, y: s.ground(0, 0) + 0.3, z: -0.4, radius: 3.4 };
};

const snapped_trunk: Builder = (s) => {
  const H = 2.7;
  const b = bole(s, TREES.maple, { x: 0, z: 0, dbh: 0.48, height: H, tip: 0.84, lean: [0.05, 0], cols: 16, rows: 14, bias: 1.2, aux: (a, h) => [0.6 * (1 - smooth(0.05, 0.6, h)), 0.6, smooth(H - 0.42, H - 0.08, h + 0.12 * Math.sin(a * 3)), 0.68] });
  jagged(s, b.tube, 1, 0.85, 0.72, 11);
  // The top lies where it came down, butt beside the bole, its broken end matching the splinters.
  const dir = 0.28;
  const [bx, bz] = [0.5, 0.6];
  const top = log(s, { x: bx, z: bz, dir, length: 6.6, r0: 0.215, r1: 0.075, sink: 0.05, layer: 'sugar_maple', color: TREES.maple.color, cols: 13, rows: 12, prop: 0.07, aux: (_, k) => [0.12, 0.6, 1 - smooth(0.02, 0.07, k), 0.68], ends: false });
  jagged(s, top, 0, 0.6, 0.74, 10);
  for (let i = 0; i < 9; i++) {
    const f = top.frame(lerp(0.42, 1, i / 8));
    const a = i * 2.2;
    const flat: V3 = [-f.d[2], 0, f.d[0]];
    const d = add(add([f.d[0] * 0.9, 0.15 + 0.7 * Math.abs(Math.sin(a)), f.d[2] * 0.9], flat, Math.cos(a) * 1.1), [0, 0.1, 0]);
    branch(s, TREES.maple, f.p, d, { length: s.range(0.9, 1.8), radius: 0.04, twigs: 3, bare: true, rise: -0.05 });
  }
  for (let i = 0; i < 14; i++) {
    const p = s.on(s.range(-0.8, 1.2), s.range(-0.7, 1.3), 0.03);
    const a = s.rand() * TAU;
    s.board(p, add(p, [Math.cos(a), 0.03, Math.sin(a)], s.range(0.12, 0.4)), 0.035, 0.012, [0, 1, 0], { color: tint('#b69a6e'), aux: [0, 0, 1, 0.8] });
  }
  return { x: 0.2, y: s.ground(0, 0) + 1.7, z: 0.2, radius: 1.7 };
};

const decayed_stump: Builder = (s) => {
  const g = s.ground(0, 0);
  // The first trees taken were the great ones; their stumps are a yard across still.
  const K = 1.35;
  const top = (a: number) => 0.46 + 0.12 * Math.sin(a + 0.6) + 0.06 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 8) + 0.02 * Math.sin(a * 17);
  // Shell of crumbling wood round a punky hollow, slumping into its own debris.
  s.lattice('wood', 9, 34, true, (i, j) => {
    const a = (j / 34) * TAU;
    const rough = 1 + 0.07 * Math.sin(a * 7 + i) + 0.05 * Math.sin(a * 13 - i * 2) + 0.08 * Math.sin(a * 3);
    const T = top(a);
    const [r0, h] = ([[0.72, -0.12], [0.58, 0.05], [0.49, 0.4 * T], [0.45, 0.8 * T], [0.42, T], [0.32, T * 0.96], [0.27, T * 0.6], [0.22, 0.2], [0.11, 0.15], [0, 0.17]] as const)[i];
    const r = r0 * K;
    const inner = i >= 5;
    return {
      p: [Math.cos(a) * r * rough, g + h, Math.sin(a) * r * rough], uv: [(j / 34) * 4, h * 0.7 + (inner ? 0.4 : 0)],
      paint: { color: inner ? tint('#76563c', i > 6 ? 0.6 : 1.05) : mixC(tint('#7d6750'), tint('#97806a'), s.rand()), aux: [inner ? 0.5 - 0.25 * (i > 6 ? 1 : 0) : 0.95 - 0.35 * bump(turn(a, FACING + 0.5), 0.55) * smooth(0.5, 1, i / 4), 0.2, 0, 0.5] },
    };
  });
  for (let i = 0; i < 26; i++) {
    const a = s.rand() * TAU;
    const r = s.range(0.55, 0.9) * K;
    const L = s.range(0.05, 0.13);
    s.stone(s.on(Math.cos(a) * r, Math.sin(a) * r, 0.05), [L * 1.4, L * 0.7, L], { detail: 1, cuts: 1, round: 0.1, layer: 'wood', rotation: [s.jit(0.5), s.jit(3), s.jit(0.5)], paint: () => ({ color: tint('#80583c', s.range(0.7, 1.05)), aux: [0.2, 0, 0, 0.5] }) });
  }
  s.disc(0, 0, 1.1 * K, 4, 22, (r) => 0.2 * (1 - smooth(0.35, 0.95, r)) - 0.01, (r) => ({ color: mixC(tint('#6b4326'), tint(LITTER), smooth(0.4, 0.8, r)), aux: [0.62 * (1 - smooth(0.5, 0.95, r)), 1 - smooth(0.6, 1, r), 0.35 * (1 - r), 0.1] }));
  seedling(s, TREES.hemlock, [-0.33 * K, g + top(2.9) - 0.04, 0.08], 0.5, 9);
  seedling(s, TREES.hemlock, [0.05, g + 0.16, -0.05], 0.3, 6);
  return { x: 0, y: g + 0.4, z: 0, radius: 0.8 };
};

const nurse_log: Builder = (s) => {
  const [L, R] = [6.4, 0.34];
  const t = log(s, {
    x: -L / 2, z: 0, dir: 0.02, length: L, r0: R, r1: R * 0.8, sink: 0.35, layer: 'wood', color: '#75604a', cols: 14, rows: 18,
    shape: (a, y) => 1 + 0.07 * Math.sin(a * 4 + y * 2.1) - 0.1 * bump(turn(a, 1.2), 0.35) * smooth(1.5, 3, y),
    aux: (a) => [1.0 * clamp01(0.62 + 0.5 * Math.cos(a)), 0.2, 0, 0.5],
  });
  const n = 15;
  for (let i = 0; i < n; i++) {
    const k = lerp(0.05, 0.96, (i + s.jit(0.3)) / (n - 1));
    const tall = i % 5 === 2;
    const sp = i % 3 === 1 ? TREES.yellowBirch : TREES.hemlock;
    const h = tall ? s.range(0.95, 1.5) : s.range(0.2, 0.6);
    const top = t.at(s.jit(0.25), clamp01(k), -0.015);
    seedling(s, sp, top.p, h, tall ? 13 : 7, sp === TREES.hemlock ? h * 0.62 : h * 0.5 + 0.08);
    // Older seedlings already grip the log, their roots straddling it to reach soil.
    if (!tall && i % 2) continue;
    for (const side of [-1, 1]) {
      const pts = [0.05, 0.6, 1.15, 1.75].map((a, q) => t.at(side * a, clamp01(k + side * 0.004 * q + s.jit(0.006)), 0.012).p);
      const foot = pts[3];
      pts.push(s.on(foot[0], foot[2] + side * 0.07, -0.05));
      s.tube(pts, (q) => (tall ? 0.026 : 0.013) * (1 - q * 0.45), { layer: 'scaly', cols: 5, rows: 6, paint: () => ({ color: tint('#8a745a'), aux: [0.2, 0.3, 0, 0.5] }) });
    }
  }
  s.patch(4, 16, (u, v) => {
    const [x, z] = [(u * 2 - 1) * 3.7, (v * 2 - 1) * 1.15];
    const e = Math.max(smooth(0.8, 1, Math.abs(u * 2 - 1)), smooth(0.5, 1, Math.abs(v * 2 - 1)));
    return { p: s.on(x, z, 0.14 * (1 - Math.abs(v * 2 - 1)) - 0.01), paint: { color: mixC(tint('#755840'), tint(LITTER), Math.abs(v * 2 - 1)), aux: [0.35, 1 - e, 0.2, 0.1] } };
  });
  for (let i = 0; i < 5; i++) fern(s, s.on(s.jit(3), (i % 2 ? 1 : -1) * s.range(0.55, 0.9), 0.05), 0.4, 4);
  return { x: 0, y: s.ground(0, 0) + 0.65, z: 0, radius: 2 };
};

const stilt_rooted_birch: Builder = (s) => {
  const g = s.ground(0, 0);
  const LIFT = 1.0;
  const b = bole(s, TREES.yellowBirch, {
    x: 0, z: 0, dbh: 0.42, height: 12.5, cols: 14, rows: 14, bias: 1.4, flare: 0.05,
    path: [[0, g + LIFT + 0.3, 0], [0.05, g + 4, 0.05], [0.2, g + 8, 0.1], [0.3, g + 12.5, 0]],
    shape: (a, h) => (1 - 0.55 * (1 - smooth(-0.35, 0.12, h))) * (1 + 0.14 * Math.cos(a * 6 + 0.4) * (1 - smooth(0, 0.9, h))),
    aux: (_, h) => [0.55 * (1 - smooth(0, 0.8, h)), 0.6, 0, 0.5],
  });
  crown(s, b, { from: 5.8, count: 11, reach: [2.6, 0.8], twigs: 2, size: 1 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + s.jit(0.16);
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const R = s.range(0.62, 0.98);
    const r0 = s.range(0.085, 0.12);
    const y0 = g + LIFT;
    const at = (r: number, y: number): V3 => [c * r + s.jit(0.03), y, n * r + s.jit(0.03)];
    // Roots once hugged a stump or log; it rotted out and left them arched over empty space.
    s.tube([at(0.08, y0 + 0.75), at(0.19, y0 + 0.1), at(R * 0.62, y0 - 0.42), at(R * 0.92, y0 - 0.82), s.on(c * R * 1.25, n * R * 1.25, -0.06)], (t) => r0 * lerp(1.12, 0.6, t) * lerp(0.35, 1, smooth(0, 0.3, t)), {
      layer: 'yellow_birch', cols: 8, rows: 10, shape: (q, y) => 1 + 0.1 * Math.sin(q * 2 + y * 5),
      paint: (_, y) => ({ color: tint('#6f665a'), aux: [0.5 * smooth(0.5, 1.4, y) + 0.12, 0.5, 0, 0.5] }),
    });
    const surface = s.on(c * R * 1.2, n * R * 1.2, 0.02);
    s.tube([add(surface, [0, 0.03, 0]), s.on(c * (R + 0.75), n * (R + 0.75) + s.jit(0.12), 0.03), s.on(c * (R + 1.35), n * (R + 1.35) + s.jit(0.25), -0.05)], (t) => r0 * 0.58 * (1 - t * 0.6), { layer: 'yellow_birch', cols: 6, rows: 4, paint: () => ({ color: tint('#7c6d58'), aux: [0.55, 0.3, 0, 0.5] }) });
  }
  // Red-brown crumbs of the vanished log lie beneath.
  s.disc(0, 0, 1.6, 5, 24, (r) => 0.09 * (1 - r) - 0.005, (r) => ({ color: mixC(tint('#74553c'), tint(LITTER), smooth(0.25, 0.6, r)), aux: [0.4 * smooth(0.3, 0.6, r), 1 - smooth(0.6, 1, r), 0.8 * (1 - smooth(0.2, 0.5, r)), 0.1] }));
  for (let i = 0; i < 12; i++) {
    const L = s.range(0.06, 0.15);
    s.stone(s.on(s.jit(0.4), s.jit(0.4), 0.1), [L * 1.7, L * 0.7, L], { detail: 1, cuts: 1, round: 0.1, layer: 'wood', rotation: [s.jit(0.4), s.jit(3), s.jit(0.4)], paint: () => ({ color: tint('#86603f', s.range(0.7, 1)) }) });
  }
  return { x: 0, y: g + 0.75, z: 0, radius: 1.1 };
};

// ------------------------------------------------------------------ fire, frost, ice

const fire_scar: Builder = (s) => {
  const up = s.uphill();
  const [ux, uz] = up.slope ? [up.x, up.z] : [0, 1];
  const face = Math.atan2(uz, ux);
  const H = 2.05;
  // Triangle: widest at the ground, tapering to a point.
  const across = (a: number, h: number) => Math.abs(turn(a, face)) / (1.12 * Math.max(0.03, 1 - h / H) ** 0.9 + 0.02);
  const open = (a: number, h: number) => (h > H ? 0 : 1 - smooth(0.82, 1.06, across(a, h)));
  const callus = (a: number, h: number) => bump(across(a, Math.min(h, H * 0.96)) - 1.22, 0.26) * (1 - smooth(H * 0.95, H * 1.12, h));
  const b = bole(s, TREES.oak, {
    x: 0, z: 0, dbh: 0.66, height: 14, cols: 32, rows: 28, bias: 1.95, flare: 0.4, focus: { angle: face, strength: 0.45 },
    shape: (a, h) => 1 + 0.19 * callus(a, h) - open(a, h) * (0.17 + 0.2 * (1 - smooth(0, 0.7, h)) * (1 - smooth(0, 0.8, across(a, h)))),
    aux: (a, h) => {
      const w = across(a, h);
      // Char lines the edges and the hollowed foot; the middle has weathered to silver.
      const char = Math.max(smooth(0.42, 0.66, w + 0.1 * Math.sin(h * 9 + a * 4)), 1 - smooth(0.12, 0.6, h + 0.14 * Math.sin(a * 9)), 0.85 * smooth(H * 0.66, H * 0.9, h));
      return [0, 0.5, open(a, h), 0.5 - 0.5 * char];
    },
    shade: (a, h) => (1 + 0.22 * callus(a, h)) * (1 - 0.45 * bump(across(a, h) - 1.0, 0.1) * (h < H ? 1 : 0)),
  });
  crown(s, b, { from: 6, count: 10, reach: [3, 1], size: 1.1 });
  // Litter had piled against the uphill side; that fuel is why the fire burned hottest here.
  s.disc(ux * 0.75, uz * 0.75, 0.95, 4, 18, (r) => 0.1 * (1 - r) - 0.005, (r) => ({ color: tint(LITTER), aux: [0, 1 - smooth(0.55, 1, r), 0, 0.1] }));
  for (let i = 0; i < 7; i++) {
    const L = s.range(0.04, 0.1);
    s.stone(s.on(ux * s.range(0.45, 0.7) + s.jit(0.2), uz * s.range(0.45, 0.7) + s.jit(0.2), 0.09), [L * 1.5, L * 0.7, L], { detail: 1, cuts: 1, round: 0.1, layer: 'wood', rotation: [0, s.jit(3), 0], paint: () => ({ color: tint('#1a1715') }) });
  }
  return { x: ux * 0.25, y: s.ground(0, 0) + 0.7, z: uz * 0.25, radius: 0.85, from: [ux, uz] };
};

const charcoal_soil: Builder = (s) => {
  // The plan turns the bare face (+Z) toward whoever climbs up here. Local axes: `side` along the bank, `back` into it.
  const [bx, bz] = [0, -1];
  const at = (side: number, back: number): [number, number] => [-bz * side + bx * back, bx * side + bz * back];
  const HALF = 2.1;
  const height = (x: number) => 1.12 * (1 - smooth(0.55, 1, Math.abs(x) / HALF)) * (0.95 + 0.05 * Math.sin(x * 3));
  const wavy = (x: number) => 0.022 * Math.sin(x * 4.1) + 0.014 * Math.sin(x * 9.7 + 1);
  const layers: Array<[number, V3, number]> = [
    [0.0, tint('#4a3a2a'), 0], [0.04, tint('#4a3a2a'), 0], [0.045, tint('#75604a'), 0], [0.175, tint('#8a765c'), 1], [0.18, tint('#0b0a09'), 1],
    [0.3, tint('#0d0c0b'), 1], [0.31, tint('#7d6244'), 1], [0.42, tint('#96704a'), 1], [0.66, tint('#9c8059'), 0], [0.9, tint('#8f836c'), 0], [1.2, tint('#857b68'), 0],
  ];
  s.patch(layers.length - 1, 30, (u, v) => {
    const x = (u * 2 - 1) * HALF;
    const [depth, color, wave] = layers[Math.round(v * (layers.length - 1))];
    const h = height(x);
    const d = Math.min(depth + wave * wavy(x), h + 0.06);
    const [wx, wz] = at(x, -0.32 * (d / 1.1) - 0.05 * Math.sin(x * 5 + d * 6) * (d > 0.05 ? 1 : 0) - 0.16 * smooth(0.7, 1.1, d));
    return { p: s.on(wx, wz, h - d), paint: { color, aux: [0, 0, 0, 0.5] } };
  }, false, 1.1, 'earth');
  // Turf and leaf litter overhang the cut and slope back into the hill.
  s.patch(5, 30, (u, v) => {
    const x = (u * 2 - 1) * (HALF + 0.12 * v);
    const back = -0.09 + v * 2.7;
    const [wx, wz] = at(x, back);
    const h = height(x) * (1 - smooth(0.3, 1, v)) + 0.02 + (v === 0 ? -0.05 : 0.015);
    return { p: s.on(wx, wz, h - (v === 1 ? 0.05 : 0)), paint: { color: tint(LITTER), aux: [0.12, v < 0.9 ? 1 - smooth(0.93, 1, Math.abs(u * 2 - 1)) : 0, 0, 0.05] } };
  });
  for (let i = 0; i < 90; i++) {
    const x = s.jit(HALF * 0.78);
    const h = height(x);
    const d = 0.24 + wavy(x) + s.jit(0.085);
    if (h < 0.35) continue;
    const [wx, wz] = at(x, -0.32 * (d / 1.1) - 0.05 * Math.sin(x * 5 + d * 6) - 0.012);
    const L = s.range(0.014, 0.04);
    s.stone(s.on(wx, wz, h - d), [L * 1.6, L, L], { detail: 1, cuts: 0, round: 0.1, layer: 'wood', rotation: [s.jit(1), s.jit(3), s.jit(1)], paint: () => ({ color: tint('#121010') }) });
  }
  for (let i = 0; i < 9; i++) {
    const x = s.jit(HALF * 0.7);
    const h = height(x);
    const d = s.range(0.55, 0.95);
    const L = s.range(0.08, 0.2);
    const [wx, wz] = at(x, -0.32 * (d / 1.1) - 0.02);
    s.stone(s.on(wx, wz, Math.max(0.05, h - d)), [L * 1.3, L, L], { cuts: 3, paint: rock(s, 0, 0, 0.95) });
  }
  s.patch(4, 14, (u, v) => {
    const x = (u * 2 - 1) * HALF;
    const [wx, wz] = at(x, -0.25 - v * 1.0);
    return { p: s.on(wx, wz, 0.16 * (1 - v) * (1 - Math.abs(u * 2 - 1)) - 0.01 * v), paint: { color: mixC(tint('#87704f'), tint(SOIL), v), aux: [0, (1 - smooth(0.55, 1, v)) * (1 - smooth(0.75, 1, Math.abs(u * 2 - 1))), 0.95 - 0.5 * v, 0.1] } };
  });
  for (let i = 0; i < 6; i++) {
    const x = s.jit(1.5);
    const [wx, wz] = at(x, s.range(0.1, 0.9));
    fern(s, s.on(wx, wz, height(x) * 0.95), 0.36, 4);
  }
  const [fx, fz] = at(0, -0.2);
  return { x: fx, y: s.ground(fx, fz) + 0.7, z: fz, radius: 1.2, from: [-bx, -bz] };
};

const frost_crack: Builder = (s) => {
  const seam = (h: number) => FACING + 0.1 * Math.sin(h * 0.9) + 0.05 * h;
  const extent = (h: number) => smooth(-0.2, 0.25, h) * (1 - smooth(3.6, 4.9, h));
  const b = bole(s, TREES.oak, {
    x: 0, z: 0, dbh: 0.62, height: 14.5, cols: 26, rows: 30, bias: 1.5, flare: 0.4, focus: { angle: FACING + 0.12, strength: 0.82 },
    shape: (a, h) => {
      const d = turn(a, seam(h));
      // Repeated opening and healing builds two raised lips either side of the split.
      return 1 + extent(h) * (0.36 * bump(d, 0.2) - 0.22 * bump(d, 0.04)) * (1 + 0.12 * Math.sin(h * 7));
    },
    shade: (a, h) => {
      const d = turn(a, seam(h));
      return 1 + extent(h) * (0.45 * bump(Math.abs(d) - 0.1, 0.07) - 0.8 * bump(d, 0.03));
    },
    aux: (a, h) => [0.55 * (1 - smooth(0.05, 0.6, h)), 0.62 * (1 - bump(turn(a, seam(h)), 0.25) * extent(h)), 0.95 * extent(h) * (1 - smooth(0.08, 0.17, Math.abs(turn(a, seam(h))))), 0.36],
  });
  for (let i = 0; i < 4; i++) {
    const pts = [0, 1, 2, 3, 4, 5, 6].map((k) => {
      const h = 0.08 + i * 1.08 + k * 0.176;
      return b.tube.at(seam(h) + s.jit(0.012), b.t(h), 0.045); // clear of the lips, which the mesh rounds off
    });
    s.mark('wood', pts, 0.042, 0.003, { color: tint('#120e0b') });
  }
  crown(s, b, { from: 6.5, count: 10, reach: [3, 1], size: 1.1 });
  const z = b.tube.radius(FACING, b.t(1.8));
  return { x: 0, y: s.ground(0, 0) + 1.8, z, radius: 1.4 };
};

const ice_storm_crown: Builder = (s) => {
  const g = s.ground(-3.1, 0);
  const tipY = s.ground(3.3, 0.5);
  // A birch bowed to the ground by ice when young, and never able to straighten.
  const path: V3[] = [[-3.1, g, 0], [-2.75, g + 2.1, 0.05], [-1.5, g + 4.1, 0.12], [0.3, lerp(g, tipY, 0.55) + 4.75, 0.2], [2.0, lerp(g, tipY, 0.8) + 3.6, 0.32], [3.0, tipY + 1.8, 0.42], [3.35, tipY + 0.35, 0.5]];
  const H = 12;
  const b = bole(s, TREES.birch, { x: -3.1, z: 0, dbh: 0.27, height: H, path, cols: 10, rows: 26, bias: 1.1, tip: 0.12 });
  // Its younger neighbours went over too, each its own way: hoops with their heads in the moss.
  for (const [x, z, a, reach, top] of [[-1.3, 3.4, 5.5, 3.6, 3.1], [3.4, 2.7, 3.5, 3.0, 2.5], [-4.2, -2.4, 0.9, 3.3, 2.7]]) {
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const foot = s.ground(x, z);
    const end = s.ground(x + c * reach, z + n * reach);
    const at = (k: number, h: number): V3 => [x + c * reach * k, lerp(foot, end, k) + h, z + n * reach * k];
    const arc = bole(s, TREES.birch, { x, z, dbh: 0.15, height: reach + top * 1.6, path: [at(0, 0), at(0.08, top * 0.5), at(0.28, top * 0.92), at(0.55, top), at(0.8, top * 0.66), at(0.95, top * 0.24), at(1, 0.1)], cols: 8, rows: 16, bias: 1.1, tip: 0.16, flare: 0.35 });
    for (let i = 0; i < 4; i++) branch(s, TREES.birch, arc.tube.frame(lerp(0.35, 0.72, i / 3)).p, [s.jit(0.2), 1, s.jit(0.2)], { length: s.range(0.7, 1.3), radius: 0.016, twigs: 2, sprays: 2, size: 0.45, rise: 0.05, cols: 3, rows: 2 });
    for (let i = 0; i < 4; i++) branch(s, TREES.birch, arc.tube.frame(lerp(0.75, 0.98, i / 3)).p, [c * 0.4 + s.jit(0.4), -0.5, n * 0.4 + s.jit(0.6)], { length: s.range(0.3, 0.6), radius: 0.008, twigs: 2, sprays: 2, size: 0.4, rise: 0, cols: 3, rows: 2 });
  }
  for (let i = 0; i < 8; i++) {
    // Side branches along the arch have turned up and become little trees of their own.
    const f = b.tube.frame(lerp(0.36, 0.82, i / 7));
    branch(s, TREES.birch, f.p, [s.jit(0.18), 1, s.jit(0.25)], { length: s.range(1.3, 2.5), radius: 0.03, twigs: 4, sprays: 3, size: 0.55, rise: 0.05, rows: 4 });
  }
  for (let i = 0; i < 12; i++) {
    const f = b.tube.frame(lerp(0.6, 1, i / 11));
    branch(s, TREES.birch, f.p, [f.d[0] * 0.5 + s.jit(0.4), -0.9, s.jit(0.8)], { length: s.range(0.5, 1.1), radius: 0.012, twigs: 2, sprays: 3, size: 0.5, rise: 0 });
  }
  // Behind it a maple too stiff to bend: its top snapped and hangs by a strip, with a brush of new sprouts below.
  const m = bole(s, TREES.maple, { x: 0.6, z: -2.9, dbh: 0.4, height: 5.4, tip: 0.72, lean: [0.1, 0], cols: 12, rows: 10, aux: (_, h) => [0.5 * (1 - smooth(0.05, 0.6, h)), 0.6, smooth(5.0, 5.3, h), 0.62] });
  jagged(s, m.tube, 1, 0.6, 0.66, 9);
  const t = m.tube.frame(1).p;
  const hang = s.tube([add(t, [0.05, 0.12, 0]), add(t, [0.7, -0.05, 0.2]), add(t, [1.25, -1.7, 0.4]), [t[0] + 1.75, s.ground(2.4, -2.3) + 0.25, -2.2]], (k) => 0.13 * lerp(1, 0.3, k), { layer: 'sugar_maple', cols: 8, rows: 9, paint: (_, __, k) => ({ color: tint(TREES.maple.color), aux: [0, 0.6, 1 - smooth(0.02, 0.1, k), 0.62] }) });
  for (let i = 0; i < 7; i++) {
    const f = hang.frame(lerp(0.4, 1, i / 6));
    branch(s, TREES.maple, f.p, [s.jit(1), -0.7, s.jit(1)], { length: s.range(0.6, 1.2), radius: 0.025, twigs: 3, bare: true });
  }
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    const f = m.tube.at(a, m.t(lerp(3.7, 5.2, i / 7)));
    branch(s, TREES.maple, f.p, [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], { length: s.range(1.1, 2), radius: 0.02, twigs: 2, sprays: 3, size: 0.75 });
  }
  return { x: 0, y: g + 3.2, z: 0.1, radius: 3.2 };
};

// ------------------------------------------------------------------ disease and wildlife

const beech_bark_disease: Builder = (s) => {
  const b = bole(s, TREES.beech, {
    x: 0, z: 0, dbh: 0.44, height: 13, bark: 'diseased', cols: 20, rows: 32, bias: 1.4, flare: 0.45,
    shape: (a, h) => 1 + (0.035 * Math.sin(a * 7 + h * 5.3) + 0.03 * Math.sin(a * 4 - h * 8.7) + 0.02 * Math.sin(a * 11 + h * 13)) * smooth(0.1, 0.5, h),
    aux: (_, h) => [0.55 * (1 - smooth(0.02, 0.35, h)), 0.35, 0, 0.5],
  });
  // Raised cankers with dark, cracked, sunken centres.
  for (let i = 0; i < 46; i++) {
    const h = 0.35 + 3.4 * (i / 46) + s.jit(0.1);
    const c = b.tube.at(i * 2.4 + s.jit(0.4), b.t(h));
    const r = s.range(0.016, 0.05) * (i % 4 ? 0.8 : 1.15);
    const side = norm([-c.n[2], 0, c.n[0]]);
    const l = s.layer('smooth');
    const dark = tint('#2b211b');
    const lip = tint('#a39c8d');
    const ringAt = (k: number, lift: number, color: V3) => Array.from({ length: 8 }, (_, j) => {
      const q = (j / 8) * TAU;
      const spread = add([side[0] * Math.cos(q), Math.sin(q) * 1.15, side[2] * Math.cos(q)], [0, 0, 0]);
      return l.vertex(add(add(c.p, spread, r * k), c.n, lift), norm(add(c.n, spread, k > 1 ? 0.8 : -0.5)), color, 0.1 * Math.cos(q), 0.1 * Math.sin(q), [0, 0, 0, 0.5]);
    });
    const outer = ringAt(1.55, -0.006, mixC(lip, tint(TREES.beech.color), 0.7));
    const crest = ringAt(0.95, 0.011, lip);
    const well = ringAt(0.62, 0.003, dark);
    const mid = l.vertex(add(c.p, c.n, 0.001), c.n, dark, 0, 0, [0, 0, 0, 0.5]);
    for (let j = 0; j < 8; j++) {
      const n = (j + 1) % 8;
      for (const [o, q] of [[outer, crest], [crest, well]]) l.idx.push(o[j], q[j], o[n], o[n], q[j], q[n]);
      l.idx.push(well[j], mid, well[n]);
    }
  }
  // Thin, yellowing crown with dead limbs.
  crown(s, { ...b, species: { ...TREES.beech, leaf: '#7d8436' } }, { from: 6.2, count: 9, reach: [2.6, 0.9], twigs: 2, sprays: 2 });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    branch(s, TREES.beech, b.tube.frame(b.t(4.6 + i * 0.5)).p, [Math.cos(a), 0.5, Math.sin(a)], { length: s.range(0.7, 1.4), radius: 0.035, twigs: 1, dead: true });
  }
  return { x: 0, y: s.ground(0, 0) + 1.6, z: 0.2, radius: 1.1 };
};

const bear_claw_marks: Builder = (s) => {
  const b = bole(s, TREES.beech, { x: 0, z: 0, dbh: 0.42, height: 14, cols: 16, rows: 16, flare: 0.5, aux: (_, h) => [0.55 * (1 - smooth(0.02, 0.4, h)), 0.45, 0, 0.5] });
  const scar: Paint = { color: tint('#1d1815') };
  // Left and right paws alternate up the bole; old marks have stretched wide and healed black.
  for (let step = 0; step < 19; step++) {
    const side = step % 2 ? 1 : -1;
    const h = 0.75 + step * 0.31 + s.jit(0.16);
    const slant = s.jit(0.09) - side * 0.03; // all five claws drag the same way
    const centre = FACING + side * s.range(0.24, 0.5);
    const claws = s.rand() < 0.75 ? 5 : 4;
    const long = s.range(0.11, 0.23);
    const widen = s.range(0.8, 1.35);
    const r = b.tube.radius(centre, b.t(h));
    for (let k = 0; k < claws; k++) {
      const q = k - (claws - 1) / 2;
      if (s.rand() < 0.08) continue;
      const a0 = centre + ((q + s.jit(0.18)) * 0.036 * widen) / r;
      const y0 = h - Math.abs(q) * 0.018;
      const L = long * (1 - 0.12 * Math.abs(q)) * s.range(0.6, 1.15);
      const pts = [0, 1, 2, 3].map((i) => b.tube.at(a0 + (slant * i * 0.3 + side * 0.0016 * i * i) / r, b.t(y0 - (L * i) / 3), 0.001));
      s.mark('scaly', pts, s.range(0.018, 0.028) * widen, 0.008, scar);
    }
  }
  crown(s, b, { from: 7, count: 9, reach: [2.9, 1], twigs: 3 });
  // Bear nest: branches hauled in and jammed in a fork during a beechnut autumn, their dead leaves still on.
  const nest = b.tube.frame(b.t(10.2)).p;
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const p = add(nest, [Math.cos(a) * 0.35, s.jit(0.18), Math.sin(a) * 0.35]);
    s.spray('needles', 'oval', p, [Math.cos(a + 1.2), s.jit(0.35), Math.sin(a + 1.2)], [s.jit(0.6), 1, s.jit(0.6)], 0.85, tint('#7a5633', s.range(0.6, 1)));
  }
  return { x: 0, y: s.ground(0, 0) + 1.9, z: 0.2, radius: 1.3 };
};

const moose_browse: Builder = (s) => {
  const stems: Array<[number, number, number, boolean]> = [[-1.0, 0.25, 0.085, true], [-0.72, -0.15, 0.07, false], [0.15, 0.45, 0.1, false], [0.42, 0.1, 0.075, true], [1.25, -0.2, 0.09, true], [0.75, -0.9, 0.08, false], [-0.4, -1.1, 0.07, true]];
  stems.forEach(([x, z, dbh, broken], i) => {
    const face = FACING + s.jit(0.7);
    const [lo, hi] = [s.range(0.75, 1.0), s.range(1.95, 2.35)];
    const H = broken ? s.range(2.35, 2.65) : s.range(4.4, 5.4);
    const strip = (a: number, h: number) => (1 - smooth(0.75, 1.15, Math.abs(turn(a, face)) + 0.22 * Math.sin(h * 11 + i))) * smooth(lo - 0.12, lo + 0.1, h) * (1 - smooth(hi - 0.18, hi + 0.12, h));
    const b = bole(s, TREES.striped, {
      x, z, dbh, height: H, cols: 10, rows: 9, bias: 1.1, flare: 0.3, levels: [lo - 0.1, lo, lo + 0.1, (lo + hi) / 2, hi - 0.15, hi, hi + 0.12], tip: broken ? 0.62 : 0.2, lean: [s.jit(0.35), s.jit(0.3)],
      shape: (a, h) => 1 - 0.13 * strip(a, h),
      aux: (a, h) => [0.4 * (1 - smooth(0, 0.2, h)), 0.1, Math.max(strip(a, h), broken ? smooth(H - 0.2, H - 0.04, h) : 0), i % 3 === 1 ? 0.7 : 0.93],
    });
    // Upward gouges from the lower incisors (moose have no upper front teeth).
    for (let k = 0; k < 6; k++) {
      const a = face + s.jit(0.55);
      const h = s.range(lo + 0.12, hi - 0.32);
      s.mark('wood', [0, 1, 2].map((q) => b.tube.at(a + 0.02 * q, b.t(h + q * 0.08), 0.0005)), 0.009, 0.002, { color: tint('#8a5f34') });
    }
    if (broken) {
      jagged(s, b.tube, 1, 0.24, 0.92, 6);
      const top = b.tube.frame(1).p;
      const a = i * 1.9 + 0.5;
      const [c, n] = [Math.cos(a), Math.sin(a)];
      // The top, ridden down to reach its twigs, hangs from the break.
      const fall = s.tube([add(top, [0, 0.05, 0]), add(top, [c * 0.28, 0.02, n * 0.28]), add(top, [c * 0.6, -0.85, n * 0.6]), add(top, [c * 0.82, -1.75, n * 0.82])], (t) => dbh * 0.33 * lerp(1, 0.35, t), { layer: 'striped', cols: 6, rows: 8, paint: () => ({ color: tint(TREES.striped.color, 0.8), aux: [0, 0.2, 0, 0.5] }) });
      for (let k = 0; k < 4; k++) branch(s, TREES.striped, fall.frame(0.5 + k * 0.16).p, [c + s.jit(0.8), -0.8, n + s.jit(0.8)], { length: 0.4, radius: 0.01, twigs: 2, bare: true, rows: 2 });
    } else {
      crown(s, b, { from: 2.9, count: 6, reach: [1.1, 0.5], twigs: 2, sprays: 2, size: 0.62 });
    }
  });
  // Pellets: a heap of fibrous, olive-size droppings.
  for (let i = 0; i < 42; i++) {
    const r = 0.17 * Math.sqrt(s.rand());
    const a = s.rand() * TAU;
    s.stone(s.on(0.55 + Math.cos(a) * r, 1.05 + Math.sin(a) * r, 0.015 + 0.05 * (1 - r / 0.17) * s.rand()), [0.034, 0.022, 0.022], { detail: 1, cuts: 0, round: 1, layer: 'smooth', rotation: [s.jit(1), s.jit(3), s.jit(1)], paint: () => ({ color: tint('#54402a', s.range(0.7, 1.1)) }) });
  }
  return { x: 0.1, y: s.ground(0, 0) + 1.6, z: 0.1, radius: 1.4 };
};

const deer_browse_line: Builder = (s) => {
  const LINE = 1.45;
  const spots: Array<[number, number]> = [[-3.4, 0.4], [-2.5, -1.4], [-1.5, 0.9], [-0.7, -0.9], [0.3, 0.3], [1.1, -1.5], [1.9, 0.8], [2.8, -0.7], [3.7, 0.5], [-0.2, -2.3]];
  for (const [i, [x, z]] of spots.entries()) {
    const sp = i % 3 === 2 ? TREES.maple : TREES.hemlock;
    const b = bole(s, sp, { x: x + s.jit(0.2), z: z + s.jit(0.2), dbh: s.range(0.055, 0.085), height: s.range(3.0, 4.1), cols: 6, rows: 6, flare: 0.3, tip: 0.2, lean: [s.jit(0.15), s.jit(0.15)], shade: () => 1.25 });
    // Nothing green survives below the reach of a deer; above it the foliage starts abruptly.
    const n = 12;
    for (let k = 0; k < n; k++) {
      const h = LINE + 0.06 + (b.height - LINE - 0.1) * (k / n) ** 1.15;
      const a = k * 2.4 + i;
      const L = lerp(1.05, 0.3, k / n);
      const conifer = sp === TREES.hemlock;
      branch(s, sp, b.tube.frame(b.t(h)).p, [Math.cos(a), k < 5 ? 0.02 : 0.2, Math.sin(a)], { length: L, radius: 0.012, twigs: 2, sprays: 2, size: conifer ? 0.52 : 0.52, rise: k < 5 ? 0.02 : 0.08, cols: 3, rows: 2, bareTo: 0.2, floor: LINE - 0.03 });
    }
    // Bitten twig stubs below the line.
    for (let k = 0; k < 5; k++) {
      const h = s.range(0.35, LINE - 0.1);
      const a = s.rand() * TAU;
      const p = b.tube.frame(b.t(h)).p;
      const e: V3 = add(p, [Math.cos(a), s.range(0, 0.35), Math.sin(a)], s.range(0.12, 0.3));
      s.tube([p, mixC(p, e, 0.5), e], () => 0.006, { layer: 'wood', cols: 3, rows: 1, paint: () => ({ color: tint('#8d8069') }) });
    }
  }
  // Seedlings hedged into bonsai at one height.
  for (let i = 0; i < 15; i++) {
    const p = s.on(s.jit(3.7), s.range(-1.9, 2.1));
    s.tube([add(p, [0, -0.03, 0]), add(p, [0.01, 0.12, 0]), add(p, [0, 0.22, 0])], () => 0.011, { layer: 'scaly', cols: 4, rows: 1, paint: () => ({ color: tint('#6b5c4c') }) });
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26 + i;
      const e = add(p, [Math.cos(a) * 0.12, s.range(0.29, 0.32), Math.sin(a) * 0.12]);
      s.tube([add(p, [0, 0.16, 0]), mixC(add(p, [0, 0.2, 0]), e, 0.6), e], () => 0.005, { layer: 'wood', cols: 3, rows: 1, paint: () => ({ color: tint('#85745c') }) });
      if (k % 2 === 0) s.spray('leaves', 'maple', add(e, [0, -0.09, 0]), [Math.cos(a), 0.15, Math.sin(a)], [0, 1, 0], 0.17, tint(TREES.maple.leaf), 0.8);
    }
  }
  return { x: 0.1, y: s.ground(0, 0) + LINE, z: -0.3, radius: 3 };
};

const PALE: Paint = { color: tint('#c9a878'), aux: [0, 0, 1, 0.88] };

/** Radius profile and grooving of wood cut to a point by beaver incisors. */
const gnaw = (a: number, along: number) => 1 + 0.055 * Math.sin(a * 5 + along * 21) + 0.045 * Math.sin(a * 9 - along * 47);

const beaver_stump: Builder = (s) => {
  const g = s.ground(0, 0);
  const cut = 0.26;
  const tip = 0.56;
  const profile = (h: number) => lerp(1, 0.07, smooth(cut, tip, h) * 0.55 + 0.45 * clamp01((h - cut) / (tip - cut)));
  bole(s, TREES.birch, {
    x: 0, z: 0, dbh: 0.33, height: tip, tip: 1, lean: [0.02, 0], cols: 20, rows: 17, bias: 0.95, flare: 0.45, color: '#b5b0a2',
    shape: (a, h) => profile(h) * (h > cut ? gnaw(a, h) : 1), aux: (a, h) => [0.45 * (1 - smooth(0.02, 0.2, h)), 0.4, smooth(cut - 0.035, cut + 0.025, h + 0.015 * Math.sin(a * 6)), 0.86],
  });
  // The felled log, its butt gnawed to the matching point, bark already peeled for food in patches.
  const L = 4.2;
  const lie = log(s, {
    x: 0.42, z: 0.34, dir: 0.2, length: L, r0: 0.145, r1: 0.1, sink: 0.06, layer: 'paper_birch', color: '#b9b4a6', cols: 12, rows: 20, ends: false,
    shape: (a, y) => (y < 0.34 ? lerp(0.06, 1, smooth(0, 0.34, y)) * gnaw(a, y) : 1),
    aux: (a, t) => [0.1, 0.4, Math.max(1 - smooth(0.32, 0.4, t * L), bump(t - 0.48, 0.13) * smooth(-0.3, 0.5, Math.cos(a - 0.7))), 0.86],
  });
  const end = lie.frame(1);
  for (let k = 0; k < 4; k++) branch(s, TREES.birch, lie.frame(0.7 + k * 0.09).p, [end.d[0] * 0.6 + s.jit(0.5), s.range(0.4, 1), end.d[2] + s.jit(1.2)], { length: s.range(0.3, 0.6), radius: 0.018, twigs: 0, bare: true, rows: 2 });
  for (let i = 0; i < 56; i++) {
    const a = s.rand() * TAU;
    const r = s.range(0.2, 0.75) * (0.7 + 0.5 * s.rand());
    const p = s.on(Math.cos(a) * r, Math.sin(a) * r, 0.012 + 0.03 * s.rand());
    const b = s.rand() * TAU;
    const l = s.range(0.03, 0.075);
    s.board(p, add(p, [Math.cos(b) * l, s.jit(0.012), Math.sin(b) * l]), s.range(0.018, 0.034), 0.005, [s.jit(0.4), 1, s.jit(0.4)], { color: PALE.color, aux: [0, 0, 1, s.range(0.72, 0.98)] });
  }
  return { x: 0.1, y: g + 0.36, z: 0.05, radius: 0.6 };
};

// ------------------------------------------------------------------ beaver works

const beaver_dam: Builder = (s) => {
  const HALF = 7;
  // The mud core is part of the land itself; where there is none (a bare stage), one is heaped up here.
  const heaped = s.ground(0, 0) - Math.max(s.ground(0, 2.6), s.ground(0, -2.6)) > 0.12;
  const core = (z: number) => Math.max(0, 1.35 - Math.max(0, -z - 0.4) * 0.95 - Math.max(0, z - 0.5) * 0.75);
  const at = (x: number, z: number, h = 0): V3 => s.on(x, z, h + (heaped ? 0 : core(z)));
  if (!heaped) {
    s.patch(10, 22, (u, v) => {
      const [x, z] = [(u * 2 - 1) * HALF, lerp(-1.9, 2.4, v)];
      return { p: at(x, z, v === 0 || v === 1 ? -0.05 : 0), paint: { color: tint('#54462f', 0.9), aux: [0.1, 1, 0.85, 0.5] } };
    });
  }
  const CUT: Paint = { color: tint('#cdb083'), aux: [0, 0, 1, 0.84] };
  const stick = (a: V3, b: V3, r: number, peeled: boolean, sag = 0.03, fresh = 1) => {
    const tone = s.range(0.55, 1.1) * fresh;
    s.tube([a, add(mixC(a, b, 0.5), [s.jit(0.04), s.jit(sag), s.jit(0.04)]), b], (t) => r * (1 - t * 0.45), {
      layer: peeled ? 'wood' : 'scaly', cols: r > 0.045 ? 6 : 4, rows: 1, paint: () => ({ color: peeled ? tint('#b9ad97', tone) : tint('#6f6157', tone), aux: [0, 0.2, 0, 0.5] }), capStart: { layer: 'wood', paint: CUT },
    });
  };
  // The dry side: poles leaned up against the push of the water, butts on the ground, tips standing over the crest.
  for (let i = 0; i < 150; i++) {
    const x = s.jit(HALF);
    const top = s.range(0.1, 0.46) * (i % 7 ? 1 : 1.6);
    const foot = s.range(1.1, 2.5);
    stick(at(x + s.jit(0.5), foot, s.range(0.0, 0.1)), at(x + s.jit(0.35), s.range(-0.25, 0.45), top), s.range(0.014, 0.038) * (i % 9 ? 1 : 1.6), s.rand() < 0.42);
  }
  // Woven lengthwise through the crest and down both faces, layer over layer.
  for (let i = 0; i < 160; i++) {
    const x = s.jit(HALF * 0.96);
    const z = i % 3 ? s.range(-0.55, 0.7) : s.range(0.6, 2.1);
    const L = s.range(0.45, 1.25);
    stick(at(x - L * 0.6, z + s.jit(0.16), s.range(0.01, 0.13)), at(x + L * 0.6, z + s.jit(0.32), s.range(0.01, 0.15)), s.range(0.011, 0.03), s.rand() < 0.4);
  }
  // Along the waterline lie the latest repairs, stripped white and plastered with mud.
  for (let i = 0; i < 84; i++) {
    const x = s.jit(HALF * 0.96);
    const L = s.range(0.35, 1.05);
    const slant = s.jit(0.18);
    stick(at(x - L * 0.6, -s.range(0.35, 0.85), 0.1 + slant), at(x + L * 0.6, -s.range(0.35, 0.85), 0.1 - slant * 0.6), s.range(0.014, 0.03), s.rand() < 0.72, 0.03, 1.45);
  }
  // A few whole trunks, as thick as a leg, that took a night to drag here.
  for (let i = 0; i < 4; i++) {
    const x = lerp(-HALF * 0.75, HALF * 0.75, i / 3) + s.jit(0.7);
    const L = s.range(0.9, 1.5);
    stick(at(x - L, s.range(0.4, 1.5), 0.08), at(x + L, s.range(0.2, 1.1), 0.12), s.range(0.055, 0.085), i % 2 === 0, 0);
  }
  // Poles laid end to end along the top, a course or two high: the straight pale line that shows from across the water.
  for (let i = 0; i < 18; i++) {
    const x = lerp(-HALF * 0.86, HALF * 0.86, (i % 9) / 8) + s.jit(0.35);
    const L = s.range(0.8, 1.25);
    const z = -0.42 + s.jit(0.1);
    const h = (i < 9 ? 0.07 : 0.2) + s.jit(0.03);
    stick(at(x - L, z, h + s.jit(0.05)), at(x + L, z + s.jit(0.12), h + s.jit(0.05)), s.range(0.045, 0.075), i % 5 < 3, 0.01, 1.15);
  }
  // Sedge roots in the mud of an old, much mended crest.
  for (let i = 0; i < 26; i++) {
    const a = s.rand() * TAU;
    s.spray('needles', 'sedge', at(s.jit(6.6), s.range(-0.5, 0.5), -0.02), [s.jit(0.25), 1, s.jit(0.25)], [Math.cos(a), 0.3, Math.sin(a)], s.range(0.3, 0.5), tint('#71803f', s.range(0.8, 1.2)));
  }
  return { x: 0, y: at(0, 0)[1] + 0.05, z: 0.3, radius: 3 };
};

const drowned_snags: Builder = (s) => {
  const spots: Array<[number, number, number, number]> = [[-3.0, 0.9, 0.34, 7.2], [-1.3, -2.1, 0.42, 9.5], [0.5, 0.5, 0.38, 6.0], [2.1, -1.5, 0.3, 8.4], [3.6, 0.8, 0.26, 4.6], [-4.4, -1.9, 0.24, 6.4], [4.6, -2.8, 0.36, 10.5]];
  spots.forEach(([x, z, dbh, H], i) => {
    // No bark: rot at the old waterline, then smooth silver wood with spiral checks.
    const b = bole(s, TREES.spruce, { x, z, dbh, height: H, tip: 0.36, flare: 0.75, cols: 11, rows: 11, bark: 'wood', color: '#aeaca5', lean: [s.jit(0.55), s.jit(0.4)], shade: (_, h) => 0.55 + 0.45 * smooth(0.25, 0.75, h), aux: (_, h) => [0.75 * (1 - smooth(0.15, 0.45, h)), 0.35, 0, 0.5] });
    jagged(s, b.tube, 1, s.range(0.25, 0.7), 0.52, 6);
    for (let k = 0; k < 11; k++) {
      const h = lerp(1.6, H * 0.95, k / 10);
      const a = k * 2.4 + i;
      const f = b.tube.frame(b.t(h)).p;
      const L = s.range(0.25, 1.15) * (1.15 - (0.6 * h) / H);
      const e = add(f, [Math.cos(a), s.range(-0.35, 0.15), Math.sin(a)], L);
      s.tube([f, add(mixC(f, e, 0.55), [0, 0.05, 0]), e], (t) => 0.028 * (1 - t * 0.75), { layer: 'wood', cols: 4, rows: 2, paint: () => ({ color: tint('#a49d90') }) });
    }
    for (let k = 0; k < (i % 2 ? 1 : 3); k++) {
      // Woodpecker holes.
      const c = b.tube.at(FACING + s.jit(0.7), b.t(s.range(2.2, H * 0.8)), 0.002);
      s.mark('wood', [-1, 0, 1].map((q) => ({ p: add(c.p, [0, q * 0.035, 0]), n: c.n })), 0.06, 0.001, { color: tint('#0d0b09') });
    }
  });
  return { x: 0, y: s.ground(0, 0) + 2.6, z: -0.3, radius: 4 };
};

export const NATURE = {
  pillow_and_cradle, aligned_deadfalls, snapped_trunk, decayed_stump, nurse_log, stilt_rooted_birch, fire_scar, charcoal_soil, frost_crack, ice_storm_crown,
  beech_bark_disease, bear_claw_marks, moose_browse, deer_browse_line, beaver_stump, beaver_dam, drowned_snags,
} satisfies Record<string, Builder>;
