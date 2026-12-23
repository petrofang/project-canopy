import { Sculpt, add, clamp01, cross, lerp, mixC, norm, smooth, sub, tint, type V3 } from './Sculpt';
import { LITTER, TAU, TREES, bole, branch, fern, leafScatter, rock, type Builder, type Focus } from './EvidenceParts';

/** Centres and normals of a stone's facets, for seating lichens and ferns on it. */
function facetSpots(faces: V3[][]): Array<{ p: V3; n: V3; area: number }> {
  return faces.map(([a, b, c]) => {
    const f = cross(sub(b, a), sub(c, a));
    return { p: mixC(mixC(a, b, 0.5), c, 1 / 3), n: norm(f), area: Math.hypot(...f) / 2 };
  });
}

/** Rock tripe: a leathery lobed disc pinned at its centre, edges curling to show the dark underside. */
function rockTripe(s: Sculpt, p: V3, n: V3, size: number): void {
  const l = s.layer('smooth');
  const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const v = cross(n, u);
  const top = tint('#766d57', s.range(0.75, 1.25));
  const lip = tint('#2f261e');
  const at = (a: number, r: number, h: number, c: V3) => l.vertex(add(add(add(p, u, Math.cos(a) * r), v, Math.sin(a) * r), n, h), norm(add(add(n, u, Math.cos(a) * 0.3), v, Math.sin(a) * 0.3)), c, Math.cos(a) * r, Math.sin(a) * r, [0, 0, 0, 0.5]);
  const mid = at(0, 0, 0.018, tint('#8b836e'));
  // Ragged lobes, cupped and torn, the black underside curling up at the edge.
  const k = 7;
  const a0 = s.rand() * TAU;
  const lobe = Array.from({ length: k }, () => s.range(0.68, 1.2));
  const inner = lobe.map((r, i) => at(a0 + (i / k) * TAU, size * r * 0.62, 0.016 + 0.01 * (i % 2), top));
  const outer = lobe.map((r, i) => at(a0 + ((i + s.jit(0.25)) / k) * TAU, size * r, i % 3 ? s.range(0.012, 0.034) : -0.004, i % 3 ? mixC(top, lip, s.range(0.3, 0.9)) : top));
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    l.idx.push(mid, inner[i], inner[j], inner[i], outer[i], inner[j], inner[j], outer[i], outer[j]);
  }
}

const glacial_erratic: Builder = (s) => {
  const g = Math.min(s.ground(0, 0), s.ground(2, 0), s.ground(-2, 0), s.ground(0, 1.6), s.ground(0, -1.6));
  const H = 4.6;
  const base = tint('#86837c');
  const faces = s.stone([0, g + H * 0.34, 0], [6.4, H, 5.0], {
    detail: 13, cuts: 8, round: 0.2, lump: 0.26, rotation: [0.05, 0.35, -0.06],
    paint: (p, n) => {
      const ao = 0.55 + 0.45 * smooth(-0.4, 0.6, n[1] + (p[1] - g) * 0.16);
      const streak = 1 - 0.2 * smooth(0.2, 0.9, Math.sin(p[0] * 2.6 + p[2] * 3.1)) * (1 - clamp01(n[1]));
      return { color: [base[0] * ao * streak, base[1] * ao * streak, base[2] * ao * streak], aux: [clamp01(0.15 + 0.95 * smooth(0.35, 0.85, n[1]) + 0.3 * (1 - smooth(0.1, 0.9, p[1] - g))), 0.86, 0, 0.5] };
    },
  });
  const spots = facetSpots(faces);
  const walls = spots.filter((f) => Math.abs(f.n[1]) < 0.55 && f.p[1] > g + 0.9 && f.p[1] < g + 3.5);
  // Rock tripe grows in colonies on the steep shaded faces.
  const also: Focus['also'] = [];
  for (let c = 0; c < 12 && walls.length; c++) {
    const seat = walls[Math.floor(s.rand() * walls.length)];
    const across = Math.hypot(seat.n[0], seat.n[2]) || 1;
    also.push({ id: 'rock_tripe', x: seat.p[0], y: seat.p[1], z: seat.p[2], radius: 0.4, facing: [seat.n[0] / across, seat.n[2] / across] });
    for (let i = 0; i < 11; i++) {
      const near = walls.reduce((best, f) => {
        const d = (q: typeof f) => Math.hypot(...sub(q.p, add(seat.p, [s.jit(0.55), s.jit(0.5), s.jit(0.55)])));
        return d(f) < d(best) ? f : best;
      });
      const side = norm(cross(near.n, [0, 1, 0]));
      const lift = cross(side, near.n);
      rockTripe(s, add(add(near.p, side, s.jit(0.14)), lift, s.jit(0.14)), near.n, s.range(0.06, 0.13));
    }
  }
  const roof = spots.filter((f) => f.n[1] > 0.72 && f.p[1] > g + H * 0.6);
  for (let i = 0; i < 64 && roof.length; i++) {
    const f = roof[Math.floor(s.rand() * roof.length)];
    fern(s, add(f.p, f.n, -0.02), s.range(0.22, 0.34));
  }
  for (const [x, z, L] of [[2.9, 1.6, 0.8], [-3.0, 1.9, 0.6], [3.4, -0.6, 0.5], [-3.6, -0.5, 0.9]]) s.stone(s.on(x, z, L * 0.16), [L, L * 0.65, L * 0.8], { rotation: [s.jit(0.2), s.jit(3), s.jit(0.2)], paint: rock(s, 0.6, 0.7) });
  s.disc(0, 0, 4.1, 3, 26, (r) => 0.1 * (1 - r) - 0.01 * r, (r) => ({ color: tint(LITTER), aux: [0.25, 1 - smooth(0.78, 1, r), 0, 0.1] }), 1.12);
  return { x: 0, y: g + 2, z: 1.2, radius: 2.8, also };
};

const glacial_striations: Builder = (s) => {
  // Whaleback of bedrock: the ice rode up the smooth end and plucked blocks from the lee end (+X).
  const [A, B] = [3.0, 2.0];
  const dome = (x: number, z: number) => {
    const wave = 1 + 0.14 * Math.sin(x * 1.7 + 1) * Math.sin(z * 1.9) + 0.1 * Math.sin(x * 3.1 - z * 2.3);
    const e = (Math.pow(Math.abs(x / A), 2.6) + Math.pow(Math.abs(z / B), 2.4)) * wave;
    return 0.62 * Math.pow(Math.max(0, 1 - e), 0.6) * (0.86 + 0.14 * (x / A)) + 0.03 * Math.sin(z * 2.6 + 0.4) - 0.1 * smooth(0.75, 1, e);
  };
  const [rows, cols] = [20, 26];
  s.lattice('ledge', rows, cols, false, (i, j) => {
    // Concentrate vertices toward the rounded edges.
    const u = Math.sin(((j / cols) * 2 - 1) * Math.PI * 0.5);
    const v = Math.sin(((i / rows) * 2 - 1) * Math.PI * 0.5);
    const [x, z] = [u * A * 1.02, v * B * 1.02];
    const e = Math.pow(Math.abs(x / A), 2.6) + Math.pow(Math.abs(z / B), 2.4);
    const rust = 0.5 + 0.5 * Math.sin(x * 1.1 + z * 2);
    return {
      p: s.on(x, z, dome(x, z)), uv: [z / 1.25, x / 3.4],
      paint: { color: mixC(tint('#8f9190'), tint('#8a8579'), rust * 0.6), aux: [0.95 * smooth(0.62, 0.98, e), 0.45 + 0.4 * smooth(0.3, 0.9, e), 0, 0.5] },
    };
  });
  // The deepest grooves are cut into the shape itself, all along the direction of flow.
  for (let i = 0; i < 26; i++) {
    const z = s.jit(B * 0.72);
    const x0 = s.range(-A * 0.8, A * 0.35);
    const L = s.range(0.7, 2.4);
    const pts: Array<{ p: V3; n: V3 }> = [];
    for (let k = 0; k <= 6; k++) {
      const x = Math.min(A * 0.86, x0 + (L * k) / 6);
      const q = z + 0.014 * k * s.range(0.6, 1);
      const h = (a: number, b: number) => s.ground(a, b) + dome(a, b);
      pts.push({ p: [x, h(x, q) + 0.002, q], n: norm([h(x - 0.05, q) - h(x + 0.05, q), 0.1, h(x, q - 0.05) - h(x, q + 0.05)]) });
    }
    s.mark('ledge', pts, s.range(0.012, 0.03), 0.0005, { color: tint(i % 4 ? '#4a4741' : '#c2bdb0') });
  }
  // Joints cross the scratches at an angle, and a few crescent gouges mark where the ice chattered.
  const onRock = (x: number, z: number) => {
    const h = (a: number, b: number) => s.ground(a, b) + dome(a, b);
    return { p: [x, h(x, z) + 0.002, z] as V3, n: norm([h(x - 0.05, z) - h(x + 0.05, z), 0.1, h(x, z - 0.05) - h(x, z + 0.05)]) };
  };
  for (const [x, lean] of [[-1.1, 0.35], [0.95, 0.28]]) {
    const pts = Array.from({ length: 13 }, (_, k) => {
      const z = lerp(-B * 0.86, B * 0.86, k / 12);
      return onRock(x + z * lean + 0.03 * Math.sin(z * 6 + x), z);
    });
    s.mark('stone', pts, 0.016, 0.0005, { color: tint('#2c2a27') });
  }
  for (let i = 0; i < 6; i++) {
    const [x, z] = [-1.5 + i * 0.21, 0.55 + 0.02 * i];
    s.mark('stone', [-2, -1, 0, 1, 2].map((k) => onRock(x - 0.022 * k * k, z + k * 0.045)), 0.013, 0.0005, { color: tint('#5c5955') });
  }
  for (let i = 0; i < 5; i++) {
    const L = s.range(0.4, 0.75);
    s.stone(s.on(A + s.range(0.05, 0.5), s.jit(1.3), L * 0.18), [L, L * 0.7, L * 0.9], { round: 0.12, cuts: 4, rotation: [s.jit(0.2), s.jit(3), s.jit(0.2)], paint: rock(s, 0.6, 0.6) });
  }
  s.disc(0, 0, 2.75, 4, 30, (r) => (r > 0.98 ? -0.04 : 0.05), (r) => ({ color: tint(LITTER), aux: [0.4, 1 - smooth(0.75, 1, r), 0, 0.1] }), 1.35);
  leafScatter(s, 36, () => {
    const a = s.rand() * TAU;
    const r = s.range(0.95, 1.15);
    return [Math.cos(a) * r * A * 1.05, 0.06, Math.sin(a) * r * B * 1.1];
  });
  return { x: 0, y: s.ground(0, 0) + 0.45, z: 0.3, radius: 1.9 };
};

const talus_slope: Builder = (s) => {
  const up = s.uphill();
  const [bx, bz] = up.slope ? [up.x, up.z] : [0, -1];
  const at = (side: number, back: number): [number, number] => [-bz * side + bx * back, bx * side + bz * back];
  const [W, D] = [4.8, 3.9];
  // Apron of fallen blocks at the angle of repose, thickest near the back, where it tails off against the slope.
  const pile = (side: number, back: number) => 2.4 * smooth(-1.05, 0.75, back / D) * (1 - 0.85 * smooth(0.45, 1.1, back / D)) * (1 - smooth(0.6, 1.08, Math.abs(side) / W));
  s.patch(7, 12, (u, v) => {
    const side = (u * 2 - 1) * W;
    const back = (v * 2 - 1) * D;
    const [x, z] = at(side, back);
    return { p: s.on(x, z, v === 1 ? -0.1 : Math.max(-0.05, pile(side, back) - 0.42)), paint: { color: tint('#5c564a'), aux: [0.45, 1 - smooth(0.85, 1, Math.max(Math.abs(u * 2 - 1), 1 - v)), 0.55, 0.2] } };
  });
  const place = (side: number, back: number, L: number, sit: number) => {
    const [x, z] = at(side, back);
    const long = s.range(1.0, 1.7);
    s.stone(s.on(x, z, pile(side, back) + sit), [L * long, L * s.range(0.45, 0.8), L * s.range(0.75, 1.1)], {
      round: s.range(0.02, 0.14), cuts: 6, rotation: [s.jit(0.65), s.jit(3.1), s.jit(0.65)], paint: rock(s, s.rand() < 0.3 ? 0.55 : 0.12, 0.95, s.range(0.85, 1.08)),
    });
  };
  // Biggest blocks roll farthest, so they lie at the toe.
  for (let i = 0; i < 9; i++) place(lerp(-W, W, (i + 0.5) / 9) * 0.92 + s.jit(0.25), -D * s.range(0.62, 1.0), s.range(0.85, 1.6), 0.18);
  for (let row = 0; row < 9; row++) {
    for (let k = 0; k < 10; k++) {
      const back = lerp(-D * 0.72, D * 1.05, row / 8) + s.jit(0.22);
      const side = lerp(-W, W, (k + 0.5 * (row % 2) + 0.25) / 10) * (0.96 - 0.02 * row) + s.jit(0.2);
      place(side, back, s.range(0.62, 1.15) * (1.08 - row * 0.02), s.range(-0.24, 0.0));
    }
  }
  for (let i = 0; i < 5; i++) {
    const [x, z] = at(s.jit(W * 0.8), s.jit(D * 0.7));
    fern(s, s.on(x, z, 0.1 + pile(0, 0) * 0.2), 0.4, 4);
  }
  const [fx, fz] = at(0, -D * 0.5);
  return { x: fx, y: s.ground(fx, fz) + 0.9, z: fz, radius: 3.4, from: [-bx, -bz] };
};

const flag_trees: Builder = (s) => {
  // Wind drives in from −X; rime and blown ice kill every bud on that side.
  const spots: Array<[number, number, number]> = [[-1.9, -0.6, 1.9], [-0.35, 0.5, 2.6], [1.3, -0.5, 3.1], [2.7, 0.6, 2.2]];
  for (const [x, z, H] of spots) {
    const b = bole(s, TREES.spruce, {
      x, z, dbh: 0.05 + H * 0.032, height: H, cols: 9, rows: 12, tip: 0.18, flare: 0.5, bias: 1.2, lean: [0.1 * H, s.jit(0.1)],
      // Windward bark is sandblasted away to grey wood.
      aux: (a, h) => [0.3 * (1 - smooth(0, 0.3, h)), 0.6, 1.05 * smooth(0.35, 0.9, -Math.cos(a)) * smooth(0.4, 0.75, h), 0.5],
    });
    const n = Math.round(13 + H * 6);
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const h = lerp(0.62, H * 0.98, k);
      const a = s.jit(0.85);
      const L = lerp(1.15, 0.28, k ** 1.2) * s.range(0.7, 1.1) * (H / 2.7);
      branch(s, TREES.spruce, b.tube.frame(b.t(h)).p, [Math.cos(a), 0.12 + 0.35 * k + s.jit(0.22), Math.sin(a)], { length: L, radius: 0.014, twigs: 2, sprays: 2, size: 0.4, rise: 0.08, cols: 3, rows: 2, bareTo: 0.08 });
    }
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + s.jit(0.9);
      const f = b.tube.frame(b.t(lerp(0.6, H * 0.9, i / 6))).p;
      const e = add(f, [Math.cos(a), s.range(-0.1, 0.3), Math.sin(a)], s.range(0.1, 0.24));
      s.tube([f, mixC(f, e, 0.5), e], (t) => 0.009 * (1 - t * 0.6), { layer: 'wood', cols: 3, rows: 1, paint: () => ({ color: tint('#b3ada0') }) });
    }
    // Below the winter snow line the skirt survives all round as a dense mat.
    for (let i = 0; i < 58; i++) {
      const a = i * 2.4;
      const r = 0.72 * Math.sqrt(i / 58);
      const lee = 1 + 0.55 * Math.cos(a);
      const k = s.range(0.65, 1.2);
      s.spray('needles', 'spruce', s.on(x + Math.cos(a) * r * lee, z + Math.sin(a) * r, 0.05 + 0.4 * (1 - r) * s.range(0.6, 1)), [Math.cos(a) + 0.35, s.range(0.05, 0.5), Math.sin(a)], [s.jit(0.4), 1, s.jit(0.4)], s.range(0.32, 0.46), tint(TREES.spruce.leaf, k));
    }
  }
  for (let i = 0; i < 9; i++) {
    const L = s.range(0.3, 0.95);
    s.stone(s.on(s.range(-3.4, 3.6), s.range(-1.8, 1.9), L * 0.1), [L * 1.2, L * 0.6, L], { round: 0.2, rotation: [s.jit(0.2), s.jit(3), s.jit(0.2)], paint: rock(s, 0.15, 1.0) });
  }
  s.disc(0.3, 0, 2.5, 4, 26, (r) => 0.05 * (1 - r) - 0.005, (r) => ({ color: tint('#6b6240'), aux: [0.55, 1 - smooth(0.6, 1, r), 0.1, 0.05] }), 1.5);
  return { x: 0.4, y: s.ground(0, 0) + 1.3, z: 0, radius: 2.4 };
};

export const GLACIAL = { glacial_erratic, glacial_striations, talus_slope, flag_trees } satisfies Record<string, Builder>;
