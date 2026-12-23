import { add, clamp01, lerp, mixC, smooth, tint, type Paint, type V3 } from './Sculpt';
import { LITTER, SOIL, TAU, TREES, bole, bump, crown, fern, jagged, leafScatter, rock, seedling, turn, type Builder } from './EvidenceParts';

const RUST = '#75675c';

const even_aged_canopy: Builder = (s) => {
  // The stand itself is the forest's (see EvenStand); these are the three at its middle, and what birches let fall.
  for (const [x, z] of [[-1.6, -0.7], [1.5, -1.3], [0.3, 1.9]]) {
    const b = bole(s, TREES.birch, { x: x + s.jit(0.2), z: z + s.jit(0.2), dbh: s.range(0.26, 0.285), height: s.range(16.6, 17.2), cols: 10, rows: 10, flare: 0.4 });
    crown(s, b, { from: 11, count: 9, reach: [2, 0.7], twigs: 2, size: 1.05 });
  }
  for (let i = 0; i < 34; i++) {
    const a = s.rand() * TAU;
    const r = s.range(0.8, 4.5);
    const p = s.on(Math.cos(a) * r, Math.sin(a) * r, 0.02);
    const b = s.rand() * TAU;
    const L = s.range(0.08, 0.3);
    if (i % 3) s.tube([p, add(p, [Math.cos(b) * L, s.range(0, 0.05), Math.sin(b) * L]), add(p, [Math.cos(b) * L * 2, 0.01, Math.sin(b) * L * 2])], (t) => 0.008 * (1.2 - t), { layer: 'wood', cols: 3, rows: 1, paint: () => ({ color: tint('#6d5d50') }) });
    else s.tube([p, add(p, [Math.cos(b) * L * 0.6, 0.005, Math.sin(b) * L * 0.6])], () => 0.02, { layer: 'paper_birch', cols: 6, rows: 1, paint: () => ({ color: tint('#d8d2c4') }) });
  }
  leafScatter(s, 60, () => {
    const a = s.rand() * TAU;
    const r = 4.5 * Math.sqrt(s.rand());
    return [Math.cos(a) * r, 0.01, Math.sin(a) * r];
  });
  return { x: 0, y: s.ground(0, 0) + 1.7, z: 0, radius: 4.5 };
};

const cut_stump: Builder = (s) => {
  const H = 0.52;
  const b = bole(s, TREES.maple, {
    x: 0, z: 0, dbh: 0.66, height: H, tip: 0.94, lean: [0.01, 0.02], cols: 26, rows: 9, bias: 1.1, flare: 0.75,
    aux: (a, h) => [0.75 * (1 - smooth(0.12, 0.42, h + 0.08 * Math.sin(a * 5))), 0.6, bump(turn(a, 2.35), 0.5) * smooth(0.05, 0.3, h), 0.48],
  });
  const top = b.tube.frame(1);
  s.lattice('endgrain', 3, 26, true, (i, j) => {
    const a = (-j / 26) * TAU;
    const k = Math.max(0.001, i / 3);
    const r = b.tube.radius(a, 1) * k;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    return {
      p: [top.p[0] + x, top.p[1] + 0.004 - 0.02 * x, top.p[2] + z], uv: [0.5 + Math.cos(a) * 0.48 * k, 0.5 + Math.sin(a) * 0.48 * k],
      paint: { color: tint('#a39478', k > 0.9 ? 0.82 : 1), aux: [0.36 + 0.24 * k, 0.4, 0, 0.5] },
    };
  });
  // Hinge wood torn as the tree tipped: a ragged ridge across the flat saw cut.
  for (let i = 0; i < 13; i++) {
    const p: V3 = [top.p[0] + lerp(-0.27, 0.27, i / 12), top.p[1] - 0.01, top.p[2] - 0.13 + s.jit(0.012)];
    s.board(p, add(p, [s.jit(0.008), s.range(0.02, 0.085), s.jit(0.01)]), 0.034, 0.018, [0, 0, 1], { color: tint('#9a8c74'), aux: [0.1, 0.2, 1, 0.5] });
  }
  s.disc(0, 0, 1.15, 3, 18, (r) => 0.09 * (1 - r) - 0.01, (r) => ({ color: tint(LITTER), aux: [0.5 * (1 - r), 1 - smooth(0.55, 1, r), 0, 0.1] }));
  leafScatter(s, 26, () => {
    const a = s.rand() * TAU;
    const r = s.range(0.45, 1.1);
    return [Math.cos(a) * r, 0.03, Math.sin(a) * r];
  });
  s.spray('duff', 'fallen', add(top.p, [-0.12, 0.012, 0.18]), [0.3, 0.02, -1], [0, 1, 0], 0.32, tint('#80634a'));
  return { x: 0, y: s.ground(0, 0) + H * 0.75, z: 0, radius: 0.6 };
};

const coppiced_trunks: Builder = (s) => {
  const g = s.ground(0, 0);
  for (const [i, a] of [0.5, 2.0, 3.55, 5.1].entries()) {
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const r = 0.52 + s.jit(0.06);
    const [x, z] = [c * r, n * r];
    const H = s.range(13, 15);
    const o = s.range(0.75, 1.1);
    const out = (k: number, h: number): V3 => [x + c * o * k, g + h, z + n * o * k];
    // Each stem sweeps out from the old stump before turning up to the light.
    const b = bole(s, TREES.maple, {
      x, z, dbh: s.range(0.34, 0.42), height: H, cols: 12, rows: 13, bias: 1.7, flare: 0.75,
      path: [s.on(x, z), out(0.5, 0.8), out(0.95, 2.4), out(1.25, H * 0.6), out(1.7, H)],
    });
    crown(s, b, { from: 6.6, count: 9, reach: [2.3, 0.8], twigs: 2, size: 1.1, arc: { angle: a, half: 1.9 } });
    if (i % 2 === 0) seedling(s, TREES.maple, s.on(c * 0.95, n * 0.95), 0.4, 4);
  }
  // One shared root collar around the hollow where the first trunk was cut.
  s.disc(0, 0, 1.0, 6, 28, (r, a) => 0.42 * (1 - smooth(0.62, 0.98, r)) - 0.24 * (1 - smooth(0.1, 0.45, r)) + 0.05 * Math.sin(a * 6) * smooth(0.3, 0.6, r) * (1 - r) - 0.03, (r) => ({
    color: tint(r < 0.42 ? LITTER : '#6a6054', 0.85), aux: [r > 0.4 ? 0.75 : 0.1, r > 0.95 ? 0 : 1, r > 0.45 && r < 0.85 ? 0.7 : 0, 0.15],
  }));
  const stub = s.tube([[0.02, g - 0.1, 0], [0.02, g + 0.12, 0], [0, g + 0.26, 0]], () => 0.33, { layer: 'wood', cols: 12, rows: 2, paint: () => ({ color: tint('#6f5b45'), aux: [0.75, 0.2, 0, 0.5] }) });
  jagged(s, stub, 1, 0.14, 0.36, 8, 0.8);
  return { x: 0, y: g + 0.8, z: 0, radius: 1.3 };
};

/** A track runs along the piece's long axis (+X), which the plan lays end to end with the next. */
const onTrack = (along: number, across: number): [number, number] => [along, -across];

const skid_scars: Builder = (s) => {
  s.patch(12, 10, (u, v) => {
    const across = (u * 2 - 1) * 1.5;
    const along = (v * 2 - 1) * -5;
    const [x, z] = onTrack(along, across + 0.12 * Math.sin(along * 0.8));
    const w = Math.abs(across);
    return {
      p: s.on(x, z, 0.03 + 0.12 * bump(w - 1.0, 0.28) - (w > 1.4 ? 0.05 : 0)),
      paint: { color: mixC(tint(LITTER, 0.85), tint(SOIL), 1 - smooth(0.4, 0.9, w)), aux: [0.12, (1 - smooth(0.72, 1, w / 1.5)) * (1 - smooth(0.7, 1, Math.abs(v * 2 - 1))), 0.62 * (1 - smooth(0.3, 0.95, w)), 0.2] },
    };
  });
  for (const side of [-1, 1]) {
    const [x, z] = onTrack(side * 0.35, side * 1.2);
    // The scar faces the track, turned a little toward the logs that came down it.
    const inward = onTrack(0.95, -side);
    const face = Math.atan2(inward[1], inward[0]);
    const H = s.range(1.2, 1.4);
    const inside = (a: number, h: number) => Math.hypot(turn(a, face) / (0.98 - 0.3 * clamp01(h / H)), (h - H * 0.42) / (H * 0.58));
    const b = bole(s, TREES.maple, {
      x, z, dbh: 0.4, height: 13.5, cols: 22, rows: 22, bias: 1.9, flare: 0.6, focus: { angle: face, strength: 0.5 },
      shape: (a, h) => 1 + 0.11 * bump(inside(a, h) - 1.12, 0.22) - 0.14 * (1 - smooth(0.7, 1, inside(a, h))),
      aux: (a, h) => [0.5 * (1 - smooth(0.02, 0.35, h)) * smooth(0.9, 1.2, inside(a, h)), 0.6, 1 - smooth(0.8, 1.12, inside(a, h)), 0.52],
      shade: (a, h) => 1 + 0.28 * bump(inside(a, h) - 1.15, 0.2),
    });
    crown(s, b, { from: 7, count: 8, reach: [2.3, 0.8], twigs: 2, size: 1.05 });
  }
  leafScatter(s, 70, () => {
    const [x, z] = onTrack(s.jit(4), s.jit(1.5));
    return [x, 0.04, z];
  });
  return { x: 0, y: s.ground(0, 0) + 0.6, z: 0, radius: 1.8, from: [1, 0] };
};

const logging_road: Builder = (s) => {
  const LEN = 5;
  // Ruts sit at ground level; crown and shoulders are built up around them so the road reads as sunken.
  const section = (w: number) => 0.03 + 0.17 * bump(w, 0.5) + 0.44 * smooth(1.2, 1.95, Math.abs(w)) * (1 - smooth(2.1, 3.3, Math.abs(w)) * 1.06);
  s.patch(20, 26, (u, v) => {
    const w = (u * 2 - 1) * 3.3;
    const along = (v * 2 - 1) * -LEN;
    const [x, z] = onTrack(along, w + 0.25 * Math.sin(along * 0.35));
    const rut = bump(Math.abs(w) - 0.82, 0.24);
    const ends = 1 - smooth(0.78, 1, Math.abs(v * 2 - 1));
    const edge = 1 - smooth(0.82, 1, Math.abs(w) / 3.3);
    return {
      p: s.on(x, z, section(w) * lerp(0.25, 1, ends) + 0.04 * Math.sin(along * 1.7 + w) * (1 - rut) - (edge < 0.05 ? 0.04 : 0)),
      paint: { color: mixC(tint(LITTER), tint(SOIL), rut), aux: [Math.abs(w) < 0.45 ? 0.62 : Math.abs(w) > 1.7 ? 0.42 : 0.22, Math.min(1, ends * 1.5) * edge, 0.75 * rut + 0.5 * bump(Math.abs(w) - 1.6, 0.2), 0.75 * rut] },
    };
  });
  for (let i = 0; i < 26; i++) {
    const [x, z] = onTrack(s.jit(4.4), i % 3 ? s.jit(0.3) : (i % 2 ? 1 : -1) * s.range(1.9, 2.7));
    fern(s, s.on(x, z, i % 3 ? 0.17 : 0.4), i % 3 ? 0.24 : 0.5);
  }
  for (let i = 0; i < 7; i++) {
    const L = s.range(0.18, 0.4);
    const [x, z] = onTrack(s.jit(4.2), (i % 2 ? 1 : -1) * s.range(1.35, 1.75));
    s.stone(s.on(x, z, 0.2), [L, L * 0.7, L], { rotation: [s.jit(1), s.jit(3), s.jit(1)], paint: rock(s, 0.5, 0.4) });
  }
  leafScatter(s, 160, () => {
    const w = s.jit(2.9);
    const [x, z] = onTrack(s.jit(4.4), w);
    return [x, section(w) + 0.01, z];
  });
  return { x: 0, y: s.ground(0, 0) + 0.15, z: 0, radius: 2.6, from: [1, 0] };
};

const sugarhouse_ruin: Builder = (s) => {
  const [W, D] = [2.7, 1.9];
  const plank = (): Paint => ({ color: tint('#a09a8d', s.range(0.72, 1.12)), aux: [0.35, 0.5, 0, 0.5] });
  const iron: Paint = { color: tint(RUST) };
  for (const [x, z] of [[-W, -D], [0, -D], [W, -D], [-W, D], [W, D], [-W, 0], [W, 0]]) s.stone(s.on(x, z, 0.08), [0.55, 0.3, 0.45], { round: 0.35, paint: rock(s, 0.6, 0.6) });
  // The arch: a stone firebox, open at the front, on which the pan sat.
  const ax = 0.35;
  for (const side of [-1, 1]) {
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < 4; k++) {
        if (c === 2 && k === 3 && side > 0) continue;
        s.stone(s.on(ax - 0.95 + k * 0.56 + (c % 2) * 0.12, 0.35 + side * 0.44, 0.13 + c * 0.24), [0.6, 0.28, 0.3], { round: 0.18, cuts: 3, rotation: [s.jit(0.04), s.jit(0.05), s.jit(0.05)], paint: rock(s, 0.3, 0.3, 0.82) });
      }
    }
  }
  for (let c = 0; c < 4; c++) s.stone(s.on(ax + 1.25, 0.35, 0.13 + c * 0.26), [0.4, 0.3, 0.75], { round: 0.2, cuts: 3, rotation: [0, s.jit(0.1), s.jit(0.05)], paint: rock(s, 0.3, 0.3, 0.8) });
  s.board(s.on(ax - 1.18, -0.1, 0.36), s.on(ax - 1.18, 0.62, 0.36), 0.55, 0.03, [1, 0, 0], { color: tint(RUST, 0.8) }, 'rust');
  // Rusted evaporator pan, slid half off the arch.
  const y0 = s.ground(ax, 0.35) + 0.76;
  const [pw, pd, ph] = [0.92, 0.5, 0.17];
  const pan = (x: number, z: number, h: number): V3 => [ax - 0.1 + x * pw, y0 + h + x * 0.05 + z * 0.07, 0.42 + z * pd];
  const sheet = (a: V3, b: V3, width: number, up: V3) => s.board(a, b, width, 0.013, up, iron, 'rust');
  sheet(pan(-1, 0, 0), pan(1, 0, 0), pd * 2, [0, 1, 0]);
  for (const z of [-1, 1]) sheet(pan(-1, z, ph / 2), pan(1, z, ph / 2), ph, [0, 0, 1]);
  for (const x of [-1, -0.2, 1]) sheet(pan(x, -1, ph / 2), pan(x, 1, ph / 2), ph * (x === -0.2 ? 0.8 : 1), [1, 0, 0]);
  const pipe = s.tube([s.on(ax + 1.25, 0.35, 0.95), s.on(ax + 1.29, 0.32, 1.5), s.on(ax + 1.34, 0.28, 2.05)], () => 0.1, { layer: 'rust', cols: 9, rows: 3, paint: () => iron });
  jagged(s, pipe, 1, 0.05, 0.3, 5, 0.6);
  // The upper length of stovepipe rusted off and lies beside the arch.
  s.tube([s.on(ax + 1.75, 0.9, 0.1), s.on(ax + 2.3, 1.1, 0.12), s.on(ax + 2.85, 1.35, 0.1)], () => 0.1, { layer: 'rust', cols: 9, rows: 3, paint: () => iron });
  // Standing remnants: posts, a plate and the wall boards still nailed to it; everything has racked to one side.
  for (const [x, h, lx] of [[-W, 2.2, 0.35], [0, 2.1, 0.33], [W, 1.2, 0.2]]) s.board(s.on(x, -D, 0.1), add(s.on(x, -D, h), [lx, 0, 0]), 0.15, 0.15, [0, 0, 1], plank());
  s.board(add(s.on(-W, -D, 2.2), [0.2, 0, 0]), add(s.on(0, -D, 2.1), [0.6, 0, 0]), 0.15, 0.13, [0, 1, 0], plank());
  for (let i = 0; i < 10; i++) {
    if (i === 6) continue;
    const x = -W + 0.15 + i * 0.27;
    const h = i > 6 ? s.range(0.9, 1.6) : s.range(1.95, 2.25);
    s.board(s.on(x, -D - 0.09, 0.05), add(s.on(x, -D - 0.09, h), [h * 0.16, 0, s.jit(0.04)]), s.range(0.2, 0.26), 0.025, [0, 0, 1], plank());
  }
  // One roof slope, down in a piece: rafters, boards and rusted sheet metal.
  const roof = (u: number, v: number, lift = 0): V3 => s.on(lerp(-3.1, -0.75, u), lerp(-1.5, 2.1, v), 0.24 + u * 0.73 + lift + 0.1 * Math.sin(v * 5));
  for (let i = 0; i < 5; i++) s.board(roof(-0.05, i / 4), roof(1.1, i / 4), 0.1, 0.09, [0, 1, 0], plank());
  for (let i = 0; i < 9; i++) {
    if (i === 4) continue;
    const u = (i + 0.4) / 9;
    s.board(roof(u, s.range(-0.08, 0.1), 0.08), roof(u, s.range(0.75, 1.06), 0.08), 0.24, 0.025, [0, 1, 0], plank(), 'wood', 0.04);
  }
  for (let i = 0; i < 2; i++) {
    s.lattice('rust', 1, 16, false, (r, j) => ({
      p: roof(0.02 + r * 0.72, 0.1 + i * 0.42 + (j / 16) * 0.36, 0.13 + (j % 2) * 0.028 + (r ? 0 : 0.02)), uv: [j * 0.06, r * 1.8], paint: { color: tint('#7a6c62') },
    }));
  }
  for (let i = 0; i < 17; i++) {
    const [x, z] = [s.range(-1.0, 3.3), s.rand() < 0.65 ? s.range(1.05, 2.5) : s.range(-1.7, -0.5)];
    const a = s.jit(1.5);
    const L = s.range(0.6, 1.3);
    const [c, n] = [Math.cos(a) * L, Math.sin(a) * L];
    s.board(s.on(x - c, z - n, s.range(0.03, 0.14)), s.on(x + c, z + n, s.range(0.03, 0.3)), s.range(0.14, 0.24), 0.025, [s.jit(0.2), 1, s.jit(0.2)], plank(), 'wood', 0.02);
  }
  for (const [i, [x, z, tipped]] of [[-0.55, 1.45, 0], [-0.2, 1.75, 1], [0.35, 1.5, 0], [1.05, 1.85, 1], [1.6, 1.45, 0], [0.05, 2.2, 1]].entries()) {
    const a = i * 1.9;
    const base = s.on(x, z, tipped ? 0.13 : 0.02);
    const axis: V3 = tipped ? [Math.cos(a), 0.08, Math.sin(a)] : [0.05 * Math.sin(a), 1, 0.05 * Math.cos(a)];
    s.tube([base, add(base, axis, 0.15), add(base, axis, 0.3)], (t) => lerp(0.112, 0.138, t), {
      layer: 'rust', cols: 11, rows: 2, paint: (_, __, t) => ({ color: tint(i % 2 ? '#a19c94' : '#94877a', t > 0.95 ? 1.2 : 1) }), capStart: { layer: 'rust', paint: iron },
    });
  }
  s.patch(6, 8, (u, v) => {
    const [a, b] = [u * 2 - 1, 1 - v * 2];
    const e = Math.max(Math.abs(a), Math.abs(b));
    return { p: s.on(a * 3.7, b * 2.9, 0.03 * (1 - e)), paint: { color: tint(LITTER, 0.9), aux: [0.25, 1 - smooth(0.7, 1, e), 0.2, 0.1] } };
  });
  for (let i = 0; i < 6; i++) fern(s, s.on(s.jit(3), s.range(-2.3, 2.4), 0.02), 0.45, 4);
  return { x: 0.2, y: s.ground(0, 0) + 0.7, z: 0.3, radius: 2.6 };
};

export const LOGGING = { even_aged_canopy, cut_stump, coppiced_trunks, skid_scars, logging_road, sugarhouse_ruin } satisfies Record<string, Builder>;
