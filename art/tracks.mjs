// Prints and other marks pressed into the ground, as heights rather than pictures: the same stamp then serves
// snow, mud and soil, fresh or old, and the light of the moment draws it. Two images share one layout:
//   tracks         R height as made, G height once weathered, B bare 1 where the surface is broken
//   tracks_slope   RG slope as made, BA slope once weathered (see SLOPE_SOFT)
// SURFACE is the undisturbed ground and 0 the bottom of the print; anything above SURFACE stands proud.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { blur, clamp, lerp, noise, rng, step } from './lib.mjs';
import { FEET, bird, pad, pressed, seg, smax } from './decals.mjs';

export const SURFACE = 0.7;
export const SLOPE_SOFT = 6;
export const CELL = 128;
const SIZE = 1024;

const rough = (x, y, f, s) => noise(x * f + 60, y * f + 60, 512, 512, s);

/** Toes as `[x, y, half-width, half-length, turn, claw start, claw end]`; claws are left out when 0. */
const toes = (x, y, list, depth = 0.92, claw = 1.4, fur = 0) => list.flatMap(([a, b, rx, ry, r, c0, c1]) => [
  [depth, pad(x, y, a, b, rx, ry, r) + (fur ? rough(x, y, 0.35, 5) * fur : 0)],
  ...(c1 ? [[1, seg(x, y, a - Math.sin(r) * c0, b + Math.cos(r) * c0, a - Math.sin(r) * c1, b + Math.cos(r) * c1, claw, claw * 0.5)]] : []),
]);

/** Weasel family: five toes in a lopsided arc, the inner one small and set back, over a chevron of joined pads. */
const mustelid = (x, y, { w, claw, fur, heel = 0, web = 0 }) => {
  const k = w / 75;
  const X = x / k;
  const Y = y / k;
  const parts = [
    [0.88, smax(smax(seg(X, Y, -17, -17, -8, -5, 7, 8), seg(X, Y, -8, -5, 7, -3, 8, 8.5), 4), seg(X, Y, 7, -3, 18, -14, 8, 7), 4) + rough(X, Y, 0.3, 4) * fur],
    ...toes(X, Y, [[-31, -4, 5, 6.6, 0.75, 8, claw + 7], [-20, 15, 6, 8.4, 0.32, 9, claw + 9], [-3, 23, 6.2, 8.8, 0.04, 9.5, claw + 10], [14, 19, 6.2, 8.6, -0.26, 9.5, claw + 10], [28, 3, 5.8, 8, -0.6, 9, claw + 8]], 0.92, 1.6, fur),
  ];
  if (heel) parts.push([0.6 * heel, pad(X, Y, 7, -31, 6.5, 6) + rough(X, Y, 0.3, 6) * fur]);
  if (web || fur > 1) parts.push([web ? 0.42 : 0.4, pad(X, Y, 0, -2, 32, 33, 0, 2.3) + rough(X, Y, 0.25, 7) * 3]);
  const [d, near] = pressed(parts, 3.6);
  return [d, near * k];
};

/** Feet not already in decals.mjs, in mm, right side; +y forward, x to the animal's right. */
export const MORE_FEET = {
  // As drawn in decals.mjs, but the size of a grown animal's.
  deer: (x, y) => FEET.deer(x / 1.14, y / 1.14),
  beaver_hind: (x, y) => FEET.beaver_hind(x / 1.1, y / 1.1),
  // Fur softens the sole, but four long toes still part the snow.
  hare_hind: (x, y) => pressed([
    [0.66, smax(pad(x, y, 1, -26, 14, 33, -0.04), pad(x, y, 0, 8, 22, 23, 0, 2.2), 12) + rough(x, y, 0.28, 11) * 1.6],
    ...toes(x, y, [[-22, 23, 5.6, 13, 0.46], [-8.5, 40, 5.8, 15, 0.13], [8, 42, 5.8, 15, -0.11], [22, 27, 5.6, 13, -0.44]].map((t) => [...t, 0, 0]), 1, 1, 1),
  ], 4),
  // The toes spread and the dewclaws touch down when a deer runs or sinks.
  deer_run: (x, y) => {
    const parts = [-1, 1].map((s) => {
      const c = Math.cos(0.2 * s);
      const n = Math.sin(0.2 * s);
      return [1, FEET.deer(x * c + (y + 30) * n - s * 3, -x * n + (y + 30) * c - 30)[1] - (x * s < 0 ? 99 : 0)];
    });
    return pressed([...parts, ...[-1, 1].map((s) => [0.8, pad(x, y, s * 21, -61, 6, 9, s * 0.5)])], 4);
  },
  fox_hind: (x, y) => pressed([
    [0.35, pad(x, y, 0, 1, 18, 26, 0, 2.2)],
    [0.95, pad(x, y, 0, -13, 7.5, 6)],
    ...toes(x, y, [[-11, 1, 4.6, 7.4, 0.14, 8.5, 11], [-5.2, 13, 4.7, 7.8, 0.04, 9.5, 13], [5.2, 13, 4.7, 7.8, -0.04, 9.5, 13], [11, 1, 4.6, 7.4, -0.14, 8.5, 11]], 0.95, 1.2),
  ], 3),
  fisher: (x, y) => mustelid(x, y, { w: 75, claw: 7, fur: 0.9, heel: 1 }),
  // Fur blurs the pads; little but the toes' dents and the claws reads.
  marten: (x, y) => mustelid(x, y, { w: 50, claw: 5, fur: 2.2 }),
  mink: (x, y) => mustelid(x, y, { w: 32, claw: 4.5, fur: 0.3 }),
  beaver_front: (x, y) => pressed([
    [0.9, smax(pad(x, y, 0, -16, 17, 13), pad(x, y, 3, -30, 12, 13), 6)],
    ...toes(x, y, [[-24, -4, 4.6, 11, 0.8, 12, 19], [-14, 12, 4.8, 13, 0.36, 14, 22], [0, 18, 5, 14, 0, 15, 23], [14, 12, 4.8, 13, -0.36, 14, 22], [24, -3, 4.6, 11, -0.8, 12, 19]], 0.9, 1.7),
  ], 4),
  // A small open hand: palm, five long fingers joined to it, claws just beyond.
  raccoon_front: (x, y) => pressed([
    [0.92, smax(smax(seg(x, y, -17, -13, -6, -7, 8, 9), seg(x, y, -6, -7, 15, -12, 9, 8.5), 4), pad(x, y, 7, -25, 8, 6), 4)],
    ...[[-31, 3], [-21, 25], [-3, 34], [15, 29], [29, 9]].flatMap(([a, b]) => {
      const L = Math.hypot(a, b + 10);
      return [[0.86, seg(x, y, a * 0.34, -10 + (b + 10) * 0.34, a, b, 3.6, 4.6)], [1, seg(x, y, a * (1 + 6.5 / L), b + ((b + 10) * 6.5) / L, a * (1 + 9.5 / L), b + ((b + 10) * 9.5) / L, 1.3, 0.7)]];
    }),
  ], 3.2),
  // A narrow little foot, flat to the heel.
  raccoon_hind: (x, y) => pressed([
    [0.9, smax(smax(pad(x, y, 1, 6, 21, 13, 0, 2.3), pad(x, y, 0, -16, 16, 24), 8), pad(x, y, 1, -34, 13, 12), 6)],
    ...[[-24, 21], [-15, 38], [-2, 44], [12, 40], [23, 24]].flatMap(([a, b]) => {
      const L = Math.hypot(a, b);
      return [[0.88, seg(x, y, a * 0.45, b * 0.35, a, b, 4, 4.6)], [1, seg(x, y, a * (1 + 6.5 / L), b * (1 + 6.5 / L), a * (1 + 9.5 / L), b * (1 + 9.5 / L), 1.3, 0.7)]];
    }),
  ], 3.4),
  // Pebbled soles that seldom show a toe, with long claw marks well ahead.
  porcupine_front: (x, y) => pressed([
    [0.86, pad(x, y, 0, -11, 17, 21, 0, 2.3) + rough(x, y, 0.42, 8) * 2.4],
    ...[[-13, 23, 0.3], [-4.5, 29, 0.08], [5, 29, -0.08], [13, 23, -0.3]].map(([a, b, r]) => [1, seg(x, y, a, b, a - Math.sin(r) * 9, b + Math.cos(r) * 9, 1.8, 0.8)]),
  ], 3),
  porcupine_hind: (x, y) => pressed([
    [0.86, pad(x, y, 0, -12, 19, 33, 0, 2.4) + rough(x, y, 0.42, 9) * 2.4],
    ...[[-17, 28, 0.35], [-9, 34, 0.16], [0, 37, 0], [9, 34, -0.16], [17, 28, -0.35]].map(([a, b, r]) => [1, seg(x, y, a, b, a - Math.sin(r) * 9, b + Math.cos(r) * 9, 1.8, 0.8)]),
  ], 3),
  squirrel_front: (x, y) => pressed([
    [0.9, smax(smax(pad(x, y, -3.4, -2.6, 2.6, 2.6), pad(x, y, 3.4, -2.6, 2.6, 2.6), 1.5), pad(x, y, 0, -0.4, 2.8, 2.4), 1.5)],
    [0.7, pad(x, y, -2.8, -8.4, 2, 2.3)], [0.7, pad(x, y, 2.8, -8.4, 2, 2.3)],
    ...toes(x, y, [[-6.6, 3.4, 1.4, 2.6, 0.55, 3.4, 5.4], [-2.4, 6.6, 1.4, 2.8, 0.12, 3.6, 5.8], [2.4, 6.6, 1.4, 2.8, -0.12, 3.6, 5.8], [6.6, 3.4, 1.4, 2.6, -0.55, 3.4, 5.4]], 0.9, 0.6),
  ], 1.1),
  // The three middle toes lie side by side; the outer two splay.
  squirrel_hind: (x, y) => pressed([
    [0.9, smax(smax(pad(x, y, -4.6, -1, 2.8, 2.7), pad(x, y, 4.6, -1, 2.8, 2.7), 2), pad(x, y, 0, 1.6, 3.6, 2.8), 2)],
    [0.45, pad(x, y, 0, -9, 4.6, 9)],
    ...toes(x, y, [[-9, 3, 1.5, 3, 0.75, 3.8, 5.8], [-4, 9, 1.5, 3.6, 0.06, 4.4, 6.8], [0, 10.2, 1.5, 3.7, 0, 4.5, 7], [4, 9, 1.5, 3.6, -0.06, 4.4, 6.8], [9, 3, 1.5, 3, -0.75, 3.8, 5.8]], 0.9, 0.65),
  ], 1.3),
  raven: (x, y) => bird(x, y, [[1, 50, 3.4], [-15, 40, 3.2], [17, 40, 3.2]], [-1, -50, 3.6], 4.5, 2.6, -6),
  // One bound of a vole: small fronts behind, larger hinds ahead.
  vole: (x, y) => pressed([[-6, -12, 2.6], [6, -10, 2.6], [-8.5, 9, 3.6], [8.5, 11, 3.6]].flatMap(([a, b, r]) => [
    [0.85, pad(x, y, a, b, r * 0.7, r * 0.8)],
    ...[-0.6, -0.2, 0.2, 0.6].map((t) => [0.9, seg(x, y, a + Math.sin(t) * r * 0.8, b + Math.cos(t) * r * 0.8, a + Math.sin(t) * r * 1.7, b + Math.cos(t) * r * 1.7, 0.7, 0.4)]),
  ]), 1),
  // The player: a 30 cm lugged sole.
  boot: (x, y) => {
    const half = y > -40 ? 50 - 12 * step(60, 150, y) - 13 * step(30, -40, y) : 37 - 6 * step(-95, -150, y);
    const sole = Math.min(half - Math.abs(x - 4 * Math.sin((y + 40) / 90)), 150 - y - (x * x) * 0.012, y + 150 - (x * x) * 0.012);
    const arch = step(-62, -52, y) * step(-24, -36, y);
    const ribs = Math.abs((((y + Math.abs(x) * 0.55) / 19) % 1 + 1) % 1 - 0.5) * 2;
    const edge = step(11, 7, sole);
    const lug = Math.max(edge, step(0.36, 0.52, ribs));
    return [step(-1.5, 4, sole) * (1 - arch * 0.62) * (0.66 + 0.34 * lug), sole];
  },
};
export const ALL_FEET = { ...FEET, ...MORE_FEET };

// ---------------------------------------------------------------- larger marks: each returns height directly, 0 = surface

/** A body's length of snow pressed smooth, deepest at the haunch. */
const bed = (x, y) => {
  const wob = rough(x, y, 0.006, 21) * 60 + rough(x, y, 0.02, 22) * 14;
  const d = smax(pad(x, y, 40, -150, 270, 260, 0.1, 2.2), pad(x, y, -30, 170, 215, 290, -0.12, 2.1), 140) + wob;
  return [-step(-14, 85, d) * (0.86 + rough(x, y, 0.012, 23) * 0.2) + Math.exp(-(((d + 22) / 24) ** 2)) * 0.12, d];
};

/** Snow or litter thrown about where something was caught. */
const scuffle = (() => {
  const r = rng(77);
  const digs = Array.from({ length: 46 }, () => {
    const a = r() * 6.28;
    const m = r() ** 0.7 * 480;
    const t = r() * 6.28;
    const L = r.range(40, 170);
    return [Math.cos(a) * m, Math.sin(a) * m, Math.cos(a) * m + Math.cos(t) * L, Math.sin(a) * m + Math.sin(t) * L, r.range(18, 42), r.range(0.35, 1)];
  });
  return (x, y) => {
    let h = 0;
    let near = -999;
    for (const [ax, ay, bx, by, w, depth] of digs) {
      const d = seg(x, y, ax, ay, bx, by, w, w * 0.5) + rough(x, y, 0.03, 31) * 14;
      near = Math.max(near, d);
      h = Math.min(h, -depth * step(-6, 24, d));
    }
    const heap = Math.exp(-(((near + 24) / 26) ** 2)) * (0.22 + rough(x, y, 0.02, 32) * 0.3);
    return [h + Math.max(0, heap) * (1 + h), near];
  };
})();

/** An owl's strike: the plunge hole, with the outer flight feathers of both wings pressed in the snow beside it. */
const wings = (x, y) => {
  let near = Math.max(pad(x, y, 0, 10, 60, 72), pad(x, y, 0, -60, 44, 60));
  let h = -step(-10, 34, near + rough(x, y, 0.03, 41) * 12);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      // Wrist to feather tips, sweeping from straight out to well back.
      const a = lerp(1.02, 2.12, t);
      const rx = s * (120 + 90 * Math.sin(t * 1.2) - t * 60);
      const ry = 62 - t * 62;
      const L = lerp(370, 250, Math.abs(t - 0.3) * 1.35);
      const d = seg(x, y, rx, ry, rx + s * Math.sin(a) * L, ry + Math.cos(a) * L, 17, 15);
      const along = clamp(Math.hypot(x - rx, y - ry) / L);
      h = Math.min(h, -0.42 * step(-2, 11, d) * step(0.02, 0.5, along) * (0.85 + rough(x, y, 0.05, 42) * 0.4));
      near = Math.max(near, d);
    }
    // The wing's leading edge.
    const arm = seg(x, y, s * 40, 40, s * 205, 66, 24, 15);
    h = Math.min(h, -0.22 * step(-6, 14, arm));
    near = Math.max(near, arm);
  }
  return [h, near];
};

/** Pawed down to bare earth, the spoil thrown back behind. */
const pawed = (w, l, s) => (x, y) => {
  const d = pad(x, y, 0, l * 0.18, w, l * 0.72, 0.06, 2.3) + rough(x, y, 6 / w, s) * w * 0.2;
  const furrow = Math.sin((x / w) * 16 + rough(x, y, 3 / w, s + 1) * 3) * 0.5 + 0.5;
  const spoil = step(0, w * 0.5, pad(x, y, 0, -l * 0.72, w * 0.95, l * 0.4) + rough(x, y, 7 / w, s + 2) * w * 0.35);
  const dug = step(-w * 0.04, w * 0.22, d);
  return [-dug * (0.66 + 0.34 * furrow) + spoil * (1 - dug) * (0.3 + rough(x, y, 14 / w, s + 3) * 0.4), Math.max(d, spoil * 9 - 1)];
};

/** Where a grouse dived into powder to sleep and burst out again. */
const roost = (x, y) => {
  const hole = pad(x, y, 0, -40, 88, 96) + rough(x, y, 0.03, 51) * 14;
  let h = -step(-6, 40, hole);
  let near = hole;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const a = 0.75 + i * 0.19;
      const d = seg(x, y, s * 72, 22 - i * 9, s * (72 + Math.sin(a) * 125), 22 - i * 9 + Math.cos(a) * 125, 8, 5);
      h = Math.min(h, -0.26 * step(-2, 6, d));
      near = Math.max(near, d);
    }
  }
  return [h, near];
};

/** Strips repeat along y; `T` is the length of one tile. */
const wave = (y, T, n, p) => Math.sin(((y / T) * n + p) * 6.2831853);
const slide = (x, y, T) => {
  const e = Math.abs(x + wave(y, T, 1, 0.1) * 6) + wave(y, T, 3, 0.4) * 4;
  const d = 112 - e;
  return [-step(-10, 46, d) * (0.92 + noise(x * 0.03 + 60, ((y / T) + 1) * 2, 512, 2, 61) * 0.12 + noise(x * 0.11 + 60, ((y / T) + 1) * 3, 512, 3, 66) * 0.035) + Math.exp(-(((d + 14) / 15) ** 2)) * 0.2, d];
};
const trough = (x, y, T) => {
  const e = Math.abs(x + wave(y, T, 1, 0.3) * 9) + wave(y, T, 4, 0.1) * 7 + noise(x * 0.03 + 60, ((y / T) + 1) * 8, 512, 8, 62) * 16;
  const d = 98 - e;
  return [-step(-14, 40, d) * (0.62 + noise(x * 0.05 + 60, ((y / T) + 1) * 12, 512, 12, 63) * 0.24) + Math.exp(-(((d + 16) / 18) ** 2)) * 0.14, d];
};
/** A roof of snow heaved up over a run, fallen in here and there. */
const tunnel = (x, y, T) => {
  const e = Math.abs(x + wave(y, T, 1, 0.2) * 5) + noise(x * 0.1 + 60, ((y / T) + 1) * 6, 512, 6, 64) * 7;
  const roof = step(30, 4, e);
  const fallen = step(0.16, 0.34, noise(3.5, ((y / T) + 1) * 3, 64, 3, 65)) * step(17, 9, e);
  return [roof * 0.36 * (1 - fallen) - fallen * 0.8, 30 - e];
};
const drag = (x, y, T) => {
  const d = 15 - Math.abs(x + wave(y, T, 1, 0) * 5) + wave(y, T, 5, 0.2) * 2;
  return [-step(-4, 12, d) * (0.8 + wave(y, T, 2, 0.3) * 0.16), d];
};

/** A smear of bare mud where the litter has been washed or trodden away, for prints to lie in. */
const mud = (x, y) => {
  const d = pad(x, y, 0, 0, 470, 430, 0, 2.2) + rough(x, y, 0.008, 121) * 150 + rough(x, y, 0.03, 122) * 50;
  return [-step(-30, 150, d) * (0.62 + rough(x, y, 0.02, 123) * 0.35 + rough(x, y, 0.07, 124) * 0.12), d];
};

// ---------------------------------------------------------------- marks on bark, y up the trunk
/** Level rows of small square wells, each row a little apart. */
const sapsucker = (x, y) => {
  let near = -99;
  for (let row = -9; row <= 9; row++) {
    const n = Math.floor(5 + noise(row * 0.7 + 60, 3.5, 512, 64, 71) * 7);
    const x0 = noise(row * 1.3 + 60, 9.5, 512, 64, 72) * 40;
    for (let i = -n; i <= n; i++) {
      const cx = x0 + i * 9.6 + noise(i * 1.7 + 60, row * 1.1 + 60, 512, 512, 73) * 2;
      const cy = row * 14.5 + noise(i * 0.6 + 60, row * 1.9 + 60, 512, 512, 74) * 4;
      if (Math.abs(x - cx) < 8 && Math.abs(y - cy) < 8 && Math.abs(cx) < 58 && noise(i * 2.3 + 60, row * 2.9 + 60, 512, 512, 75) > -0.42) near = Math.max(near, pad(x, y, cx, cy, 3.1, 3.7, 0, 3));
    }
  }
  return [-step(-0.6, 1.4, near), near];
};
/** Tall squared holes cut to the heartwood. */
const pileated = (x, y) => {
  const d = Math.max(pad(x, y, 4, 150, 46, 105, 0.04, 6), pad(x, y, -8, -45, 40, 70, -0.05, 6), pad(x, y, 12, -190, 34, 62, 0.03, 6)) + rough(x, y, 0.07, 81) * 7;
  return [-step(-3, 20, d) * (0.9 + rough(x, y, 0.05, 82) * 0.14), d];
};
/** Bark frayed off by antlers, ragged at both ends. */
const rub = (x, y) => {
  const d = Math.min(58 - Math.abs(x) + rough(x, y, 0.03, 91) * 16, 215 + noise(x * 0.16 + 60, 1.5, 512, 8, 92) * 62 - y, y + 205 + noise(x * 0.16 + 60, 4.5, 512, 8, 93) * 55);
  const grain = noise(x * 0.3 + 60, y * 0.012 + 60, 512, 512, 94);
  return [-step(-2, 7, d) * (0.62 + grain * 0.5) + Math.exp(-(((d + 5) / 5) ** 2)) * 0.3, d];
};

/** id: [column, row, columns, rows, width in mm of the whole rectangle, painter, kind]. Height follows from the cells. */
const foot = (name, wall) => ({ foot: ALL_FEET[name], wall });
export const STAMPS = {
  deer: [0, 0, 1, 1, 124, foot('deer', 4)], deer_run: [1, 0, 1, 1, 195, foot('deer_run', 4)], moose: [2, 0, 1, 1, 212, foot('moose', 7)],
  bear_front: [3, 0, 1, 1, 198, foot('bear_front', 6)], red_fox: [4, 0, 1, 1, 90, foot('red_fox', 3)], fox_hind: [5, 0, 1, 1, 82, foot('fox_hind', 3)],
  bobcat: [6, 0, 1, 1, 80, foot('bobcat', 3)], fisher: [7, 0, 1, 1, 128, foot('fisher', 4)],
  marten: [0, 1, 1, 1, 86, foot('marten', 3)], mink: [1, 1, 1, 1, 56, foot('mink', 2)], river_otter: [2, 1, 1, 1, 116, foot('river_otter', 4)],
  beaver_front: [3, 1, 1, 1, 118, foot('beaver_front', 4)], beaver_hind: [4, 1, 1, 1, 256, foot('beaver_hind', 6)],
  hare_front: [5, 1, 1, 1, 77, foot('hare_front', 3)], hare_hind: [6, 1, 1, 1, 173, foot('hare_hind', 5)], raccoon_front: [7, 1, 1, 1, 112, foot('raccoon_front', 4)],
  raccoon_hind: [0, 2, 1, 1, 146, foot('raccoon_hind', 4)], porcupine_front: [1, 2, 1, 1, 104, foot('porcupine_front', 3)], porcupine_hind: [2, 2, 1, 1, 136, foot('porcupine_hind', 3)],
  squirrel_front: [3, 2, 1, 1, 38, foot('squirrel_front', 1.2)], squirrel_hind: [4, 2, 1, 1, 56, foot('squirrel_hind', 1.4)],
  ruffed_grouse: [5, 2, 1, 1, 79, foot('ruffed_grouse', 2.4)], wild_turkey: [6, 2, 1, 1, 160, foot('wild_turkey', 4.5)], great_blue_heron: [7, 2, 1, 1, 224, foot('great_blue_heron', 4)],
  raven: [0, 3, 1, 1, 142, foot('raven', 3)], vole: [1, 3, 1, 1, 48, foot('vole', 1)],
  roost: [2, 3, 1, 1, 440, { mark: roost }], scratch: [3, 3, 1, 1, 620, { mark: pawed(130, 235, 101) }],
  tunnel: [4, 3, 1, 1, 128, { mark: tunnel, strip: true }], drag: [5, 3, 1, 1, 128, { mark: drag, strip: true }], mud: [6, 3, 1, 1, 1400, { mark: mud }],
  bear_hind: [0, 4, 1, 2, 134, foot('bear_hind', 6)], boot: [1, 4, 1, 2, 180, foot('boot', 7)],
  slide: [2, 4, 1, 2, 360, { mark: slide, strip: true }], trough: [3, 4, 1, 2, 330, { mark: trough, strip: true }],
  bed: [4, 4, 2, 2, 1300, { mark: bed }], scuffle: [6, 4, 2, 2, 1500, { mark: scuffle }],
  wings: [0, 6, 2, 2, 1250, { mark: wings }], scrape: [2, 6, 2, 2, 1200, { mark: pawed(300, 430, 111) }],
  sapsucker: [4, 6, 1, 2, 150, { mark: sapsucker }], pileated: [5, 6, 1, 2, 330, { mark: pileated }], rub: [6, 6, 1, 2, 260, { mark: rub }],
};

/** Paints one stamp at `ss` times its final size: height as made and once weathered. */
function paint(w, h, mm, spec, index, ss) {
  const W = w * ss;
  const H = h * ss;
  const px = mm / W;
  const T = H * px;
  const made = new Float32Array(W * H);
  const broken = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = (i + 0.5 - W / 2) * px;
      const y = (H / 2 - j - 0.5) * px;
      let hgt;
      let near;
      if (spec.foot) {
        const wall = spec.wall;
        const wob = rough(x, y, 0.42 / wall, index) * wall * 0.17;
        const [d, n] = spec.foot(x + wob, y + wob * 0.7);
        near = n;
        const lip = Math.exp(-(((n + wall * 0.95) / (wall * 0.75)) ** 2)) * (1 - d);
        const crumb = rough(x, y, 1.7 / wall, index + 50) * 0.6 + rough(x, y, 3.6 / wall, index + 51) * 0.4;
        const uneven = clamp(0.55 + rough(x, y, 0.3 / wall, index + 52) * 1.3);
        hgt = -d * (0.96 + crumb * 0.08) + lip * uneven * 0.2 + crumb * lip * 0.1;
      } else {
        [hgt, near] = spec.mark(x, y, T);
        hgt += rough(x, y, 14 / mm, index + 53) * 0.05 * step(-mm * 0.06, 0, near);
      }
      // Everything must die away before the edge of its cell.
      const ex = (W / 2 - Math.abs(i + 0.5 - W / 2)) / W;
      const ey = spec.strip ? 1 : (H / 2 - Math.abs(j + 0.5 - H / 2)) / W;
      made[j * W + i] = hgt * step(0.015, 0.06, Math.min(ex, ey));
      broken[j * W + i] = step(0, 0.25, Math.abs(hgt));
    }
  }
  const half = (src) => {
    let s = src;
    let sw = W;
    let sh = H;
    for (let k = ss; k > 1; k /= 2) {
      const out = new Float32Array((sw * sh) / 4);
      for (let j = 0; j < sh / 2; j++) for (let i = 0; i < sw / 2; i++) {
        const a = j * 2 * sw + i * 2;
        out[(j * sw) / 2 + i] = (s[a] + s[a + 1] + s[a + sw] + s[a + sw + 1]) / 4;
      }
      s = out;
      sw /= 2;
      sh /= 2;
    }
    return s;
  };
  const crisp = half(made);
  // Sun, wind and settling round the edges, widen the hole and fill its floor.
  const rad = (spec.foot ? 0.035 : 0.022) * w;
  const wide = blur(crisp.map((v) => Math.min(0, v)), w, h, rad, !!spec.strip);
  const old = wide.map((v, i) => -(Math.max(0, -v) ** 0.8) * 0.72 + Math.max(0, crisp[i]) * 0.25);
  return { crisp, old, broken: half(broken) };
}

/** Writes both images as raw pixels into `cache`, for encode.py. */
export function paintTracks(cache) {
  const height = new Uint8Array(SIZE * SIZE * 4);
  const slope = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    height.set([SURFACE * 255, SURFACE * 255, 0, 255], i * 4);
    slope.set([128, 128, 128, 128], i * 4);
  }
  const soft = (s) => 128 + Math.round((127 * s) / (Math.abs(s) + SLOPE_SOFT));
  Object.values(STAMPS).forEach(([cx, cy, cw, ch, mm, spec], index) => {
    const w = cw * CELL;
    const h = ch * CELL;
    const s = paint(w, h, mm, spec, index * 3 + 7, 4);
    const at = (img, i, j) => img[(spec.strip ? (j + h) % h : clamp(j, 0, h - 1)) * w + clamp(i, 0, w - 1)];
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const to = ((cy * CELL + j) * SIZE + cx * CELL + i) * 4;
        const lift = (v) => Math.round(clamp(SURFACE + v * SURFACE) * 255);
        height.set([lift(s.crisp[j * w + i]), lift(s.old[j * w + i]), clamp(s.broken[j * w + i]) * 255], to);
        // Rise per cell width toward +u and toward the top of the image, in print depths.
        const run = (img, di, dj) => ((at(img, i + di, j + dj) - at(img, i - di, j - dj)) / 2) * CELL;
        slope.set([soft(run(s.crisp, 1, 0)), soft(run(s.crisp, 0, -1)), soft(run(s.old, 1, 0)), soft(run(s.old, 0, -1))], to);
      }
    }
  });
  for (const [name, data] of [['tracks', height], ['tracks_slope', slope]]) {
    writeFileSync(join(cache, `${name}.rgb`), data);
    writeFileSync(join(cache, `${name}.json`), JSON.stringify({ kind: 'decals', w: SIZE, h: SIZE, raw: true }));
  }
}

/** Length and width (mm) of a foot's print where it is pressed at least `depth` deep; claws count unless masked by a deeper cut. */
export function printSize(name, depth = 0.3) {
  const [, , , ch, mm] = STAMPS[name];
  let [x0, x1, y0, y1] = [1e9, -1e9, 1e9, -1e9];
  const f = ALL_FEET[name];
  const half = mm / 2;
  for (let y = -half * ch; y <= half * ch; y += mm / 200) {
    for (let x = -half; x <= half; x += mm / 200) {
      if (f(x, y)[0] < depth) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return { length: y1 - y0, width: x1 - x0 };
}
