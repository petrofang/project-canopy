import { Sculpt, add, clamp01, lerp, mixC, norm, smooth, tint, type Paint, type V3 } from './Sculpt';
import { FACING, LITTER, TAU, TREES, bole, branch, bump, crown, fern, jagged, leafScatter, rock, turn, type Builder } from './EvidenceParts';

/** Dry-stone wall about 12 m along X, slumped and gapped, its courses laid two stones thick. */
function wall(s: Sculpt, rubble: boolean) {
  const HALF = 6;
  const p1 = s.rand() * TAU;
  const cz = (x: number) => 0.22 * Math.sin(x * 0.45 + p1);
  const breach = s.range(1.6, 2.8);
  const profile = (x: number) => 0.92 * (1 - 0.62 * bump(x - breach, 0.85)) * (0.88 + 0.12 * Math.sin(x * 1.7 + p1)) * (1 - 0.35 * smooth(5, 6.2, Math.abs(x)));
  const size: [number, number] = rubble ? [0.5, 0.86] : [0.5, 0.98];
  const laid: Array<{ x: number; z: number; rx: number; rz: number; top: number }> = [];
  // Height above ground of the laid stones at a point, for seating rubble on them.
  const topAt = (x: number, z: number) => laid.reduce((h, q) => {
    const d = ((x - q.x) / q.rx) ** 2 + ((z - q.z) / q.rz) ** 2;
    return d < 1 ? Math.max(h, q.top - 0.09 * d) : h;
  }, 0);
  for (let course = 0; course < 3; course++) {
    for (const face of [-1, 1]) {
      let x = -HALF + s.rand() * 0.3;
      while (x < HALF) {
        const len = s.range(...size) * (1 - course * 0.1);
        const h = s.range(0.27, 0.42);
        const mid = x + len / 2;
        x += len * (rubble ? s.range(0.95, 1.25) : s.range(0.92, 1.02));
        const base = course * 0.29;
        if (base + h * 0.55 > profile(mid) || (rubble && s.rand() < [0.06, 0.38, 0.92][course])) continue;
        const z = cz(mid) + face * (0.3 - course * 0.06) + s.jit(0.05);
        const deep = s.range(0.44, 0.62);
        laid.push({ x: mid, z, rx: len * 0.52, rz: deep * 0.5, top: base + h * 0.93 });
        s.stone(s.on(mid, z, base + h * 0.42), [len * 1.06, h * 1.18, deep], {
          round: s.range(0.25, 0.6), rotation: [s.jit(0.1 + course * 0.06), s.jit(0.22), s.jit(0.08 + course * 0.08)], paint: rock(s, 0.45, 0.85),
        });
      }
    }
  }
  // Stones shed from the breach and the faces, half sunk in the leaves.
  for (let i = 0; i < (rubble ? 5 : 10); i++) {
    const x = i < 5 ? breach + s.jit(1.1) : s.jit(5.4);
    const side = s.rand() < 0.55 ? 1 : -1;
    const L = s.range(0.35, rubble ? 0.55 : 0.75);
    s.stone(s.on(x, cz(x) + side * s.range(0.85, 1.6), L * 0.12), [L, L * 0.6, L * 0.8], { rotation: [s.jit(0.3), s.rand() * 6, s.jit(0.3)], paint: rock(s, 0.8, 0.6) });
  }
  if (rubble) {
    // Fist-size stones a plough turned up every spring: tossed on top and spilling from every gap.
    for (let i = 0; i < 146; i++) {
      const x = s.jit(HALF);
      const L = s.range(0.08, 0.2);
      const side = s.rand() < 0.62 ? 1 : -1;
      // Half lie on or between the big stones; the rest have rolled to the foot of the wall.
      const z = cz(x) + (i % 2 ? s.jit(0.42) : side * s.range(0.4, i % 6 ? 0.72 : 1.1));
      const top = topAt(x, z);
      s.pebble(s.on(x, z, top > 0 ? top + L * 0.25 : L * s.range(0.15, 0.6)), [L * 1.35, L, L * 1.15], rock(s, 0.1, 0.4, 1.12));
      if (top > 0) laid.push({ x, z, rx: L * 0.7, rz: L * 0.6, top: top + L * 0.7 });
    }
  }
  for (const side of [-1, 1]) {
    s.patch(3, 18, (u, v) => {
      const x = (u * 2 - 1) * (HALF + 0.5) * -side;
      const d = v * 1.35;
      const z = cz(x) + side * (0.1 + d);
      const end = smooth(0.85, 1, Math.abs(u * 2 - 1));
      return { p: s.on(x, z, 0.16 * (1 - smooth(0.2, 1.2, d)) - 0.02 * v + 0.02), paint: { color: tint(LITTER), aux: [0.15, 1 - smooth(0.45, 1, v + 0.5 * end), 0, 0.1] } };
    });
  }
  for (let i = 0; i < 9; i++) {
    const x = s.jit(5.5);
    fern(s, s.on(x, cz(x) + (i % 3 ? 0.85 : -0.85), 0.03), 0.38, 4);
  }
  return { x: 0, y: s.ground(0, cz(0)) + 0.45, z: cz(0), radius: 3 };
}

const barbed_wire_tree: Builder = (s) => {
  const DBH = 0.56;
  const strands = [0.45, 0.82, 1.18];
  const front = (a: number) => smooth(-0.35, 0.3, Math.sin(a));
  // Bark has rolled over each strand, leaving a puckered horizontal seam on the flanks and front.
  const eaten = (a: number, h: number) => {
    let k = 1;
    for (const y of strands) k += (0.35 + 0.65 * front(a)) * (0.2 * bump(h - y, 0.095) - 0.36 * bump(h - y, 0.022));
    return k;
  };
  const b = bole(s, TREES.maple, {
    x: 0, z: 0, dbh: DBH, height: 13, rows: 12, cols: 18, bias: 1.5, shape: eaten,
    levels: strands.flatMap((y) => [-0.17, -0.1, -0.055, -0.024, 0, 0.024, 0.055, 0.1, 0.17].map((d) => y + d)),
    shade: (a, h) => 1 + front(a) * Math.max(...strands.map((y) => 0.35 * bump(Math.abs(h - y) - 0.06, 0.035) - 0.85 * bump(h - y, 0.026))),
  });
  crown(s, b, { from: 5.5, count: 9, reach: [2.8, 1] });
  const wire: Paint = { color: tint('#5a463a') };
  const posts: V3[] = [s.on(-3.3, 0.3), s.on(3.1, 0.22)];
  posts.forEach((p, i) => {
    const H = i ? 1.05 : 1.45;
    const t = s.tube([add(p, [0, -0.3, 0]), add(p, [i ? 0.13 : -0.03, 0.4, 0]), add(p, [i ? 0.42 : -0.12, H, i ? 0.12 : 0.05])], (k) => 0.075 - k * 0.018, {
      layer: 'wood', cols: 7, rows: 4, paint: (_, y) => ({ color: tint('#97917f'), aux: [0.7 * (1 - smooth(0.3, 0.9, y)), 0.72, 0, 0.5] }),
    });
    jagged(s, t, 1, 0.09, 0.45, 5);
  });
  for (const [k, y] of strands.entries()) {
    for (const side of [-1, 1]) {
      const post = posts[side < 0 ? 0 : 1];
      const fallen = side > 0 && k === 2;
      const start: V3 = [side * DBH * 0.42, s.ground(0, 0) + y, 0.12];
      const lean = side > 0 ? y * 0.38 : -y * 0.08;
      // The top strand on one side has rusted through and trails on the ground.
      const end: V3 = fallen ? s.on(1.9, 0.75, 0.03) : [post[0] + lean, post[1] + y * (side > 0 ? 0.82 : 1.05), post[2] + 0.07];
      const mid = add(mixC(start, end, 0.5), [0, fallen ? -0.12 : -0.05 - 0.03 * k, 0]);
      const w = s.tube([start, mid, end], () => 0.0065, { layer: 'rust', cols: 3, rows: 8, paint: () => wire });
      for (let q = 0.05; q < 0.98; q += 0.14 / w.length) {
        const p = w.frame(q).p;
        for (const sgn of [-1, 1]) {
          const dir: V3 = [sgn * 0.012, 0.03, sgn * 0.018];
          s.tube([add(p, dir, -1), add(p, dir)], (t) => 0.005 * (1.1 - t), { layer: 'rust', cols: 3, rows: 1, paint: () => wire });
        }
      }
    }
  }
  return { x: 0, y: s.ground(0, 0) + 0.85, z: 0.2, radius: 0.9 };
};

const cellar_hole: Builder = (s) => {
  const [AX, AZ] = [2.35, 1.95];
  // Rounded rectangle, d metres outside the lining.
  const ring = (u: number, d: number): [number, number] => {
    const [c, n] = [Math.cos(u * TAU), Math.sin(u * TAU)];
    return [Math.sign(c) * Math.abs(c) ** 0.24 * (AX + d), Math.sign(n) * Math.abs(n) ** 0.24 * (AZ + d)];
  };
  // The ground can't be cut, so the hole is framed by its thrown-up bank; a bulkhead entry breaks the near side.
  const entry = (x: number, z: number) => (z > AZ - 0.3 ? bump(x - 1.35, 0.62) : 0);
  const rim = (x: number, z: number) => 0.82 * (1 - 0.82 * entry(x, z)) * (0.92 + 0.1 * Math.sin(x * 1.3 + z)) * (1 - 0.24 * smooth(0.5, 2, z));
  const steps = [[0, 0.16], [0.35, 0.03], [0.6, 0], [1.1, -0.38], [1.7, -0.82], [2.3, -1.02]];
  s.patch(steps.length - 1, 44, (u, v) => {
    const [d, drop] = steps[Math.round(v * (steps.length - 1))];
    const [x, z] = ring(-u, d);
    const h = Math.max(rim(x, z) * (1 + drop) - (d === 0 ? 0.22 : 0), d > 2.2 ? -0.05 : 0.02);
    return { p: s.on(x, z, h), paint: { color: tint(LITTER), aux: [d < 1.3 ? 0.5 : 0.3, d > 2.2 ? 0 : 1, d === 0 ? 0.6 : 0, 0.05] } };
  }, true);
  s.patch(4, 5, (u, v) => {
    const [a, b] = [u * 2 - 1, 1 - v * 2];
    return { p: s.on(a * (AX + 0.1), b * (AZ + 0.1), 0.03 + 0.12 * Math.max(Math.abs(a), Math.abs(b)) ** 4), paint: { color: tint(LITTER, 0.62), aux: [0.2, 1, 0.15, 0.25] } };
  });
  // Laid fieldstone lining, faces flush to the inside.
  const walls: Array<[V3, V3, V3]> = [
    [[-AX, 0, -AZ], [AX, 0, -AZ], [0, 0, -1]], [[AX, 0, -AZ], [AX, 0, AZ], [1, 0, 0]],
    [[AX, 0, AZ], [-AX, 0, AZ], [0, 0, 1]], [[-AX, 0, AZ], [-AX, 0, -AZ], [-1, 0, 0]],
  ];
  walls.forEach(([a, b, out], w) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (let course = 0; course < 3; course++) {
      let d = -s.rand() * 0.3;
      while (d < L) {
        const len = s.range(0.55, 1.0);
        const h = s.range(0.29, 0.34);
        const p = mixC(a, b, clamp01((d + len / 2) / L));
        d += len * 0.99;
        const depth = s.range(0.38, 0.5);
        const y = course * 0.29 + h / 2;
        if (y > rim(p[0], p[2]) + 0.06 || (course === 2 && s.rand() < 0.14)) continue;
        s.stone(add(s.on(p[0], p[2], y), out, depth * 0.36 + s.jit(0.04)), w % 2 ? [depth, h * 1.22, len * 1.1] : [len * 1.1, h * 1.22, depth], {
          round: 0.22, cuts: 4, rotation: [s.jit(0.05), s.jit(0.1), s.jit(0.05)], paint: rock(s, course === 2 ? 0.7 : 0.35, 0.65, course === 0 ? 0.8 : 1),
        });
      }
    }
  });
  s.stone(s.on(1.35, AZ + 0.35, 0.1), [0.95, 0.2, 0.45], { round: 0.1, cuts: 2, paint: rock(s, 0.6, 0.6) });
  s.stone(s.on(1.35, AZ + 0.85, 0.3), [1.0, 0.2, 0.45], { round: 0.1, cuts: 2, paint: rock(s, 0.6, 0.6) });
  for (let i = 0; i < 7; i++) {
    const L = s.range(0.3, 0.55);
    s.stone(s.on(s.jit(1.7), -s.range(0.2, 1.5), 0.12), [L, L * 0.6, L * 0.8], { rotation: [s.jit(0.4), s.rand() * 6, s.jit(0.4)], paint: rock(s, 0.8, 0.4) });
  }
  const birch = bole(s, TREES.birch, { x: -0.75, z: 0.1, dbh: 0.24, height: 11, lean: [0.5, 0.4], cols: 9, rows: 9 });
  crown(s, birch, { from: 5.5, count: 9, reach: [2, 0.7], twigs: 2 });
  for (let i = 0; i < 6; i++) fern(s, s.on(s.jit(1.9), s.jit(1.4), 0.05), 0.45, 4);
  leafScatter(s, 60, () => {
    const d = s.range(0.4, 1.75);
    const [x, z] = ring(s.rand(), d);
    const k = steps.findIndex(([edge]) => edge > d);
    const [[d0, h0], [d1, h1]] = [steps[k - 1], steps[k]];
    return [x, rim(x, z) * (1 + lerp(h0, h1, (d - d0) / (d1 - d0))), z];
  });
  return { x: 0, y: s.ground(0, 0) + 0.7, z: 0, radius: 3.2 };
};

const dooryard_lilac: Builder = (s) => {
  // The granite doorstone outlasts the house.
  s.stone(s.on(0.35, 1.75, 0.07), [1.65, 0.3, 0.72], { round: 0.08, cuts: 3, detail: 3, rotation: [0.03, 0.12, 0.02], paint: rock(s, 0.35, 0.75, 1.1) });
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4 + s.jit(0.3);
    const r = 0.12 + 0.6 * Math.sqrt(i / 24);
    const H = s.range(2.4, 3.9) - r * 0.6;
    const out = s.range(0.35, 1.05) + r * 0.6;
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const base = s.on(c * r, n * r, -0.1);
    const at = (k: number, o: number): V3 => [base[0] + c * o + s.jit(0.09), base[1] + H * k, base[2] + n * o + s.jit(0.09)];
    const thick = s.range(0.028, 0.038);
    const stem = s.tube([base, at(0.32, out * 0.22), at(0.65, out * 0.55), at(1, out)], (t) => thick * (1 - t * 0.72), {
      layer: 'smooth', cols: 5, rows: 6, paint: (_, y) => ({ color: tint('#8b8376', 0.8 + 0.2 * smooth(0, 1, y)), aux: [0.6 * (1 - smooth(0.1, 0.7, y)), 0.75, 0, 0.5] }),
    });
    for (let q = 0; q < 9; q++) {
      const f = stem.frame(lerp(0.42, 1, q / 8)).p;
      const b = a + s.jit(1.6);
      const dir: V3 = [Math.cos(b), s.range(0.15, 1), Math.sin(b)];
      for (let m = 0; m < 2; m++) {
        s.spray('leaves', 'heart', add(f, dir, 0.12 * m), [dir[0] + s.jit(0.6), dir[1], dir[2] + s.jit(0.6)], [dir[0] * 0.5 + s.jit(0.4), 0.8, dir[2] * 0.5 + s.jit(0.4)], s.range(0.34, 0.5), tint(TREES.lilac.leaf, s.range(0.7, 1.25)), 0.1);
      }
    }
    const top = stem.frame(1);
    for (const side of [-1, 1]) {
      const d = norm([top.d[0] + side * 0.3, top.d[1] + 0.4, top.d[2] - side * 0.25]);
      for (const face of [[1, 0.2, 0], [0, 0.2, 1]] as V3[]) s.spray('flowers', 'panicle', add(top.p, d, 0.08), d, face, s.range(0.32, 0.42), tint('#b99acb', s.range(0.85, 1.25)));
    }
  }
  return { x: 0, y: s.ground(0, 0) + 1.6, z: 0.3, radius: 1.8 };
};

const old_apple: Builder = (s) => {
  const lean = 0.35;
  const inHollow = (a: number, h: number) => Math.hypot(turn(a, FACING) / 0.5, (h - 0.95) / 0.42);
  const g = s.ground(0, 0);
  const b = bole(s, TREES.apple, {
    x: 0, z: 0, dbh: 0.62, height: 2.3, tip: 0.72, flare: 0.5, cols: 22, rows: 16, bias: 1.15,
    path: [[0, g, 0], [lean * 0.25, g + 0.8, 0.05], [lean * 0.8, g + 1.6, 0], [lean * 1.5, g + 2.3, -0.05]],
    focus: { angle: FACING, strength: 0.5 },
    shape: (a, h) => 1 + 0.09 * Math.sin(a * 3 + h * 3.1) + 0.06 * Math.sin(a * 5 - h * 5) + 0.16 * bump(inHollow(a, h) - 1.1, 0.35) - 0.55 * (1 - smooth(0.45, 1, inHollow(a, h))),
    aux: (a, h) => {
      const d = inHollow(a, h);
      return [0.55 * (1 - smooth(0.1, 0.8, h)), 0.8, 1 - smooth(0.6, 1.25, d), d < 0.8 ? 0.02 : 0.3];
    },
  });
  const top = b.tube.frame(0.98).p;
  const limbs: Array<[number, number, number, number]> = [[0.2, 2.4, 0.55, 0.15], [1.7, 1.8, 0.7, 0.12], [3.0, 2.6, 0.35, 0.16], [4.4, 2.0, 0.5, 0.12], [5.4, 1.5, 1.0, 0.1], [2.3, 1.4, 1.1, 0.1]];
  for (const [i, [a, L, pitch, r]] of limbs.entries()) {
    const from = i < 3 ? top : b.tube.frame(b.t(1.75 + i * 0.07)).p;
    const d: V3 = [Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch)];
    // Crooked: apple limbs elbow at every old pruning cut.
    const knee = add(add(from, d, L * 0.35), [s.jit(0.18), s.range(0.02, 0.2), s.jit(0.18)]);
    const hip = add(add(from, d, L * 0.68), [s.jit(0.25), s.range(-0.1, 0.25), s.jit(0.25)]);
    const end = add(add(from, d, L), [s.jit(0.2), s.range(-0.35, 0.1), s.jit(0.2)]);
    const dead = i === 4;
    const limb = s.tube([from, knee, hip, end], (t) => r * lerp(1, 0.3, t), {
      layer: dead ? 'wood' : 'scaly', cols: 7, rows: 7, shape: (q, y) => 1 + 0.12 * Math.sin(q * 2 + y * 6),
      paint: () => ({ color: dead ? tint('#938c80') : tint(TREES.apple.color), aux: [0.25, 0.85, 0, 0.5] }),
    });
    if (dead) {
      jagged(s, limb, 1, 0.12, 0.5, 5);
      continue;
    }
    for (let k = 0; k < 7; k++) {
      const f = limb.frame(lerp(0.32, 1, k / 6));
      // Water sprouts shoot straight up from the old limbs; spurs spread sideways.
      const up = k % 3 === 1;
      const dir: V3 = up ? [s.jit(0.15), 1, s.jit(0.15)] : [f.d[0] + s.jit(1), s.range(-0.1, 0.5), f.d[2] + s.jit(1)];
      branch(s, TREES.apple, f.p, dir, { length: up ? s.range(0.8, 1.4) : s.range(0.5, 1), radius: up ? 0.014 : 0.026, twigs: 3, rise: 0.05 });
    }
  }
  for (let i = 0; i < 9; i++) s.pebble(s.on(s.jit(1.8), s.range(-0.6, 1.9), 0.028), [0.07, 0.065, 0.07], () => ({ color: tint(i % 3 ? '#8a4028' : '#8c8a3a') }), 'smooth');
  return { x: 0.15, y: g + 1.3, z: 0.2, radius: 1.4 };
};

const wolf_tree: Builder = (s) => {
  const b = bole(s, TREES.oak, { x: 0, z: 0, dbh: 1.35, height: 6.2, tip: 0.66, lean: [0.3, -0.1], cols: 20, rows: 16, flare: 0.5, bias: 1.3, shape: (a, h) => 1 + 0.05 * Math.sin(a * 3 + h * 0.7) + 0.04 * Math.sin(a * 7 + 1) });
  const limbs: Array<{ a: number; h: number; L: number; r: number; pitch: number; rise: number; dead?: boolean }> = [];
  for (let i = 0; i < 9; i++) limbs.push({ a: 0.25 + i * 2.4, h: 2.0 + i * 0.46, L: s.range(6.4, 8.4) - i * 0.18, r: 0.27 - i * 0.012, pitch: 0.12 + i * 0.05, rise: 0.22, dead: i === 1 });
  for (let i = 0; i < 4; i++) limbs.push({ a: 0.9 + i * 1.6, h: 6.0, L: s.range(7.5, 9), r: 0.3, pitch: 0.95 + 0.1 * (i % 2), rise: 0.12 });
  for (const l of limbs) {
    const from = b.tube.frame(b.t(l.h)).p;
    const L = l.dead ? 2.6 : l.L;
    const d: V3 = [Math.cos(l.a) * Math.cos(l.pitch), Math.sin(l.pitch), Math.sin(l.a) * Math.cos(l.pitch)];
    const at = (k: number, j: number): V3 => [from[0] + d[0] * L * k + s.jit(j), from[1] + (d[1] * k + l.rise * (k * k - k * 0.35)) * L + s.jit(j * 0.7), from[2] + d[2] * L * k + s.jit(j)];
    const limb = s.tube([at(0, 0), at(0.25, 0.12), at(0.5, 0.4), at(0.75, 0.45), at(1, 0.1)], (t) => l.r * lerp(1.18, l.dead ? 0.45 : 0.14, Math.pow(t, 0.8)), {
      layer: l.dead ? 'wood' : 'red_oak', cols: 7, rows: l.dead ? 4 : 8, shape: (q, y) => 1 + 0.06 * Math.sin(q * 2 + y * 1.7),
      paint: () => ({ color: l.dead ? tint('#918a7d') : tint(TREES.oak.color, 0.95), aux: [0.42, 0.7, 0, 0.5] }),
    });
    if (l.dead) {
      jagged(s, limb, 1, 0.35, 0.5, 6);
      continue;
    }
    for (let k = 0; k < 6; k++) {
      const t = lerp(0.4, 1, k / 5);
      const f = limb.frame(t);
      const flat = norm([-f.d[2], 0, f.d[0]]);
      const dir = add(add(f.d, flat, k === 5 ? 0 : (k % 2 ? 1 : -1) * s.range(0.6, 1.1)), [0, s.range(0.1, 0.6), 0]);
      branch(s, TREES.oak, f.p, dir, { length: s.range(1.8, 2.8) * (1.1 - t * 0.25), radius: l.r * (1.05 - t) * 0.6 + 0.02, twigs: 3, sprays: 3, size: 1.35, rise: 0.1, cols: 3, rows: 2 });
    }
  }
  return { x: 0, y: s.ground(0, 0) + 2.4, z: 0, radius: 2.6 };
};

const pasture_juniper: Builder = (s) => {
  const R = 1.9;
  // A saucer: old bare centre, foliage climbing outward to a raised rim that nods over at the edge.
  const rim = (r: number) => 0.2 + 0.72 * smooth(0.22, 0.82, r) - 0.42 * smooth(0.88, 1.05, r);
  const lobe = (a: number) => 1 + 0.1 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5);
  s.disc(0, 0, R * 0.86, 6, 24, (r, a) => (r > 0.96 ? -0.05 : 0.02 + 0.5 * (rim(r) - 0.14) * (1 - smooth(0.6, 0.95, r))) * lobe(a), (r) => ({ color: tint(r < 0.3 ? '#6a543f' : '#43502f'), aux: [0, 1, 1, 0] }));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + s.jit(0.15);
    const at = (r: number, h: number): V3 => s.on(Math.cos(a) * R * r, Math.sin(a) * R * r, h);
    s.tube([at(0.04, 0.02), at(0.25, 0.16), at(0.5, 0.42), at(0.78, 0.8)], (t) => 0.03 * (1 - t * 0.7), { layer: 'scaly', cols: 4, rows: 4, paint: () => ({ color: tint('#7d6450'), aux: [0, 0.6, 0, 0.5] }) });
  }
  for (let i = 0; i < 840; i++) {
    const a = i * 2.39996;
    const skirt = i % 3 === 0; // foliage hanging down the outside of the saucer
    const r = skirt ? s.range(0.7, 1.0) : 0.24 + 0.74 * Math.sqrt(i / 840);
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const out = 0.45 + r * 0.75;
    const dir: V3 = [c * out + s.jit(0.35), s.range(0.45, 1.05) * (r > 0.93 ? 0.3 : 1), n * out + s.jit(0.35)];
    const k = s.range(0.7, 1.35);
    s.spray('needles', 'spruce', s.on(c * R * r * lobe(a), n * R * r * lobe(a), skirt ? s.range(0.02, 0.5) : rim(r) * lobe(a) * s.range(0.62, 0.95) - 0.1), dir, [s.jit(0.8) - c * 0.3, 0.8, s.jit(0.8) - n * 0.3], s.range(0.27, 0.42), mixC(tint('#556b40', k), tint('#7d9478', k), s.rand() * 0.6));
  }
  return { x: 0, y: s.ground(0, 0) + 0.45, z: 0, radius: 1.9 };
};

const weeviled_pine: Builder = (s) => {
  const FORK = 3.1;
  const b = bole(s, TREES.pine, { x: 0, z: 0, dbh: 0.78, height: FORK, tip: 0.86, dome: 0.12, lean: [0.1, 0], cols: 14, rows: 12, bias: 1.3, flare: 0.35, shape: (a, h) => 1 + 0.16 * smooth(FORK - 0.9, FORK, h) * (0.6 + 0.4 * Math.cos(a * 4)) });
  const top = b.tube.frame(b.t(FORK - 0.15)).p;
  // The weevil killed the leader; whorl branches elbowed up to replace it.
  const stub = s.tube([top, add(top, [0.03, 0.4, 0]), add(top, [0.06, 0.75, 0.02])], (t) => 0.13 * (1 - t * 0.5), { layer: 'wood', cols: 7, rows: 3, paint: () => ({ color: tint('#8f887b'), aux: [0.1, 0.5, 0, 0.5] }) });
  jagged(s, stub, 1, 0.16, 0.45, 5);
  for (let i = 0; i < 4; i++) {
    const a = 0.3 + (i / 4) * TAU + s.jit(0.2);
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const H = s.range(9.5, 12.5);
    const spread = s.range(0.95, 1.3);
    const at = (o: number, h: number): V3 => [top[0] + c * o, top[1] + h, top[2] + n * o];
    const leader = s.tube([at(0.05, -0.15), at(spread * 0.72, 0.42), at(spread, 1.5), at(spread * 1.08, H * 0.35), at(spread * 1.25, H * 0.66), at(spread * 1.3, H)], (t) => 0.198 * lerp(1.08, 0.12, Math.pow(t, 1.1)), {
      layer: 'white_pine', cols: 9, rows: 15, paint: () => ({ color: tint(TREES.pine.color), aux: [0, 0.55, 0, 0.5] }),
    });
    for (let k = 0; k < 11; k++) {
      const t = lerp(0.36, 0.99, k / 10);
      const live = t > 0.45;
      const q = a + s.jit(1.9);
      branch(s, TREES.pine, leader.frame(t).p, [Math.cos(q), s.range(0.1, 0.4), Math.sin(q)], {
        length: live ? lerp(2.5, 0.8, (t - 0.45) / 0.55) : s.range(0.5, 1.1), radius: 0.035, twigs: live ? 3 : 0, dead: !live, size: 0.95, rise: 0.12, cols: 3,
      });
    }
  }
  return { x: 0, y: s.ground(0, 0) + FORK, z: 0, radius: 1.5 };
};

const smooth_forest_floor: Builder = (s) => {
  const R = 3.4;
  s.disc(0, 0, R, 6, 28, (r) => 0.035 * (1 - r) + 0.012, (r) => ({ color: tint(LITTER, 1.05), aux: [0.12, 1 - smooth(0.62, 1, r), 0, 0.05] }));
  leafScatter(s, 210, () => {
    const a = s.rand() * TAU;
    const r = R * Math.sqrt(s.rand()) * 0.95;
    return [Math.cos(a) * r, 0.02, Math.sin(a) * r];
  });
  // A level string between two stakes shows the ground beneath it has no pits or mounds left.
  const ends: V3[] = [s.on(-2.5, -0.5), s.on(2.5, -0.5)];
  for (const p of ends) {
    s.board(add(p, [0, -0.2, 0]), add(p, [0.01, 0.62, 0]), 0.045, 0.045, [0, 0, 1], { color: tint('#b59a6c'), aux: [0, 0, 1, 0.85] });
    s.board(add(p, [0.02, 0.56, 0.035]), add(p, [0.1, 0.4, 0.05]), 0.035, 0.002, [0, 0, 1], { color: tint('#e0581c', 1.2) }, 'smooth');
  }
  s.tube([add(ends[0], [0, 0.36, 0.03]), add(mixC(ends[0], ends[1], 0.5), [0, 0.355, 0.03]), add(ends[1], [0, 0.36, 0.03])], () => 0.0045, { layer: 'smooth', cols: 3, rows: 6, paint: () => ({ color: tint('#e6d9a8', 1.3) }) });
  // Soil probe standing in the ground, and the core it pulled: even brown plough layer, abrupt base.
  const p = s.on(0.35, 0.55);
  s.tube([add(p, [0, -0.1, 0]), add(p, [0.02, 0.5, 0]), add(p, [0.05, 1.02, 0])], () => 0.013, { layer: 'smooth', cols: 7, rows: 2, paint: () => ({ color: tint('#a3a6a6') }) });
  s.tube([add(p, [-0.17, 1.03, 0]), add(p, [0.05, 1.03, 0]), add(p, [0.27, 1.03, 0])], () => 0.019, { layer: 'smooth', cols: 7, rows: 2, paint: () => ({ color: tint('#b2472a') }) });
  const c0 = s.on(-0.75, 0.95, 0.055);
  const c1 = s.on(0.0, 1.12, 0.055);
  s.board(add(c0, [-0.06, -0.03, 0]), add(c1, [0.06, -0.03, 0]), 0.13, 0.015, [0, 1, 0], { color: tint('#d8d2c2', 1.1) }, 'smooth');
  s.tube([c0, mixC(c0, c1, 0.5), c1], () => 0.026, { layer: 'scaly', cols: 7, rows: 24, paint: (_, __, t) => ({ color: t < 0.07 ? tint('#2a2119') : t < 0.6 ? tint('#5a4229') : tint('#b07a3c') }) });
  return { x: -0.1, y: s.ground(0, 0.4) + 0.3, z: 0.4, radius: 2.4 };
};

export const FARM = {
  stone_wall_large: (s) => wall(s, false),
  stone_wall_small: (s) => wall(s, true),
  barbed_wire_tree, cellar_hole, dooryard_lilac, old_apple, wolf_tree, pasture_juniper, weeviled_pine, smooth_forest_floor,
} satisfies Record<string, Builder>;
