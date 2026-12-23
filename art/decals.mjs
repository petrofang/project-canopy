// One atlas of things lying about the forest: fallen leaves, cones, nuts, feathers, mushroom caps, and tracks
// pressed into soft ground. Every item is painted at its own scale and points up the image.
import { Surface, blur, clamp, fbm, hex, lerp, noise, rng, set, shade, step, tint } from './lib.mjs';
import { Painter, cone, leaf, leafSprite, strip, twig } from './objects.mjs';

const UP = Math.PI;
const CELL = 128;

/** Paints a leaf that fills its cell. */
const leafItem = (kind, seed, len, color, opts = {}) => (P, w, h) =>
  leaf(P, leafSprite(kind, seed, 360), w / 2, h * (opts.at ?? 0.55), len, UP, { color, age: 0.14, curl: 0.7, seed: seed * 31, contact: 0, cling: 0, lift: 0.5, ...opts });

// ---------------------------------------------------------------- tracks
export const seg = (x, y, ax, ay, bx, by, ra, rb) => {
  const vx = bx - ax;
  const vy = by - ay;
  const t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1));
  return lerp(ra, rb, t) - Math.hypot(x - ax - vx * t, y - ay - vy * t);
};
export const pad = (x, y, cx, cy, rx, ry, rot = 0, p = 2) => {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const X = ((x - cx) * c + (y - cy) * s) / rx;
  const Y = (-(x - cx) * s + (y - cy) * c) / ry;
  return (1 - (Math.abs(X) ** p + Math.abs(Y) ** p) ** (1 / p)) * Math.min(rx, ry);
};
export const smax = (a, b, k) => {
  const t = clamp(0.5 + (0.5 * (a - b)) / k);
  return lerp(b, a, t) + k * t * (1 - t);
};
/** Union of parts, each `[depth, signedDistance]`. */
export const pressed = (parts, wall) => {
  let deep = 0;
  let near = -99;
  for (const [depth, d] of parts) {
    deep = Math.max(deep, depth * step(-wall * 0.3, wall, d));
    near = Math.max(near, d);
  }
  return [deep, near];
};

/** Feet, in mm; +y is the direction of travel, x to the animal's right. Each returns [depth 0-1, distance]. */
export const FEET = {
  // Two pointed crescents, blunt behind; 14 x 11 cm.
  moose: (x, y) => pressed([-1, 1].map((s) => {
    const X = x * s;
    const t = clamp((y + 68) / 140);
    const outer = 6 + 48 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.62 * (1 - t * 0.12);
    const inner = 4.5 + 7 * step(0.45, 1, t) + 2 * (1 - t);
    const d = Math.min(outer - X, X - inner, y + 68 + (X - 28) ** 2 * -0.012, 72 - y - Math.max(0, X - 14) * 0.25);
    return [0.78 + 0.22 * t, d];
  }), 7),
  deer: (x, y) => pressed([-1, 1].map((s) => {
    const X = x * s;
    const t = clamp((y + 33) / 70);
    const outer = 2.4 + 21 * Math.sin(Math.PI * Math.min(1, 0.26 + t * 0.74)) ** 0.8 * (1 - t * 0.2);
    const inner = 1.4 + 2.2 * step(0.5, 1, t);
    return [0.74 + 0.26 * t, Math.min(outer - X, X - inner, y + 33 - (X - 11) ** 2 * 0.02, 37 - y)];
  }), 4),
  // Wide kidney-shaped palm, five toes in a shallow arc, claws well ahead; 11.5 cm wide.
  bear_front: (x, y) => pressed([
    [0.95, smax(pad(x, y, 0, -14, 54, 24, 0, 2.4), pad(x, y, 6, -26, 38, 16), 10) - 7 * step(12, 0, Math.abs(x + 4)) * step(-26, -40, y)],
    ...[[-46, 15, 9.5, 11, 0.5], [-25, 31, 10.5, 13, 0.22], [-2, 37, 11, 13.5, 0], [21, 32, 10.5, 13, -0.2], [42, 17, 9.5, 11, -0.45]].flatMap(([a, b, rx, ry, r]) => [
      [0.9, pad(x, y, a, b, rx, ry, r)],
      [1, seg(x, y, a - Math.sin(r) * 27, b + Math.cos(r) * 27, a - Math.sin(r) * 34, b + Math.cos(r) * 34, 2.6, 1.2)],
    ]),
  ], 6),
  // Long flat sole like a wide human foot; 18 cm.
  bear_hind: (x, y) => pressed([
    [0.92, smax(pad(x, y, 0, 14, 46, 30, -0.06, 2.3), pad(x, y, 4, -34, 29, 50, 0.05, 2.2), 14) - 5 * step(16, 0, Math.hypot((x + 38) * 0.7, y + 18))],
    ...[[-39, 47, 8.5, 10.5, 0.35], [-21, 59, 9.5, 12, 0.15], [-2, 64, 10, 12.5, 0], [17, 61, 10, 12, -0.12], [36, 51, 10.5, 12, -0.32]].flatMap(([a, b, rx, ry, r]) => [
      [0.88, pad(x, y, a, b, rx, ry, r)],
      [0.9, seg(x, y, a - Math.sin(r) * 18, b + Math.cos(r) * 18, a - Math.sin(r) * 23, b + Math.cos(r) * 23, 2.2, 1)],
    ]),
  ], 6),
  // Neat, narrow, furry: pads small in the print, a straight bar across the heel; 5.8 cm.
  red_fox: (x, y) => pressed([
    [0.35, pad(x, y, 0, 2, 22, 29, 0, 2.3)],
    [0.95, smax(seg(x, y, -11, -17, 0, -10, 4, 5), seg(x, y, 11, -17, 0, -10, 4, 5), 3)],
    ...[[-14.5, 3, 5.4, 8, 0.22], [-6.5, 16, 5.4, 8.4, 0.06], [6.5, 16, 5.4, 8.4, -0.06], [14.5, 3, 5.4, 8, -0.22]].flatMap(([a, b, rx, ry, r]) => [
      [0.95, pad(x, y, a, b, rx, ry, r)], [1, seg(x, y, a - Math.sin(r) * 11, b + 10.5, a - Math.sin(r) * 13, b + 13, 1.3, 0.7)],
    ]),
  ], 3),
  // Round, no claws, big pad with a two-lobed front and three-lobed rear, one toe leading; 5 cm.
  bobcat: (x, y) => pressed([
    [0.95, smax(smax(pad(x, y, 0, -9, 13, 9.5, 0, 2.4), smax(pad(x, y, -9.5, -15.5, 5.5, 5), pad(x, y, 9.5, -15.5, 5.5, 5), 2), 3), pad(x, y, 0, -16, 6, 5), 2) - 3 * Math.exp(-((x / 2.6) ** 2)) * step(-4, 0, y)],
    ...[[-17, 0, 5.4, 7, 0.4], [-7.5, 12, 5.4, 7.4, 0.12], [5.5, 14.5, 5.4, 7.4, -0.08], [16.5, 5, 5.4, 7, -0.4]].map(([a, b, rx, ry, r]) => [0.92, pad(x, y, a, b, rx, ry, r)]),
  ], 3),
  // Huge furred snowshoe, toes splayed; 12 cm.
  hare_hind: (x, y) => pressed([
    [0.72, smax(pad(x, y, 1, -24, 15, 34, -0.04), pad(x, y, 0, 16, 25, 26, 0, 2.2), 12) + noise(x * 0.28 + 40, y * 0.28 + 40, 256, 256, 5) * 3],
    ...[[-23, 27, 7, 12, 0.5], [-9, 42, 7.4, 13.5, 0.14], [8, 44, 7.4, 13.5, -0.12], [23, 31, 7, 12, -0.48]].map(([a, b, rx, ry, r]) => [0.95, pad(x, y, a, b, rx, ry, r) + noise(x * 0.4 + 40, y * 0.4 + 40, 256, 256, 6) * 2]),
  ], 5),
  hare_front: (x, y) => pressed([
    [0.7, pad(x, y, 0, -5, 13, 15) + noise(x * 0.4 + 40, y * 0.4 + 40, 256, 256, 7) * 2],
    ...[[-11, 6, 4.6, 7.5, 0.35], [-4, 14, 4.8, 8, 0.1], [5, 14, 4.8, 8, -0.1], [12, 6, 4.6, 7.5, -0.35]].map(([a, b, rx, ry, r]) => [0.95, pad(x, y, a, b, rx, ry, r) + noise(x * 0.5 + 40, y * 0.5 + 40, 256, 256, 8) * 1.2]),
  ], 3),
  // Webbed hind foot, five long toes; 15 x 12 cm.
  beaver_hind: (x, y) => {
    const toes = [[-50, 32], [-29, 58], [0, 68], [28, 58], [48, 34]];
    const parts = toes.flatMap(([a, b]) => [
      [0.9, seg(x, y, a * 0.24, -22, a, b, 6.5, 6)], [1, seg(x, y, a * 1.06, b * 1.06 + 4, a * 1.1, b * 1.1 + 6, 3, 1.4)],
    ]);
    const ang = Math.atan2(x, y + 40);
    const web = 88 - Math.hypot(x, y + 40) - Math.abs(Math.sin(ang * 5.6)) * 9;
    parts.push([0.5, Math.min(web, 46 - Math.abs(ang) * 57 + 6, y + 44)], [0.95, pad(x, y, 0, -44, 17, 28)]);
    return pressed(parts, 5);
  },
  // Five teardrop toes in a fan with slight webbing; 7.5 cm.
  river_otter: (x, y) => pressed([
    [0.38, Math.min(pad(x, y, 0, 6, 33, 30), y + 18)],
    [0.95, smax(pad(x, y, 0, -12, 15, 12), smax(pad(x, y, -11, -17, 7, 7), pad(x, y, 11, -15, 7, 7), 4), 5)],
    ...[[-29, 1, 0.85], [-19, 18, 0.45], [-1, 25, 0.02], [17, 20, -0.4], [28, 4, -0.8]].flatMap(([a, b, r]) => [
      [0.95, pad(x, y, a, b, 5.6, 8, r)], [1, seg(x, y, a - Math.sin(r) * 10, b + Math.cos(r) * 10, a - Math.sin(r) * 13, b + Math.cos(r) * 13, 1.5, 0.7)],
    ]),
  ], 3.5),
  // Stout, padded toes and a round heel; 10.5 cm.
  wild_turkey: (x, y) => bird(x, y, [[0, 62, 6.4], [-47, 37, 6], [46, 39, 6]], [-7, -39, 3.4], 8.5, 4.5, -10),
  ruffed_grouse: (x, y) => bird(x, y, [[0, 29, 2.8], [-22, 17, 2.6], [22, 18, 2.6]], [-4, -19, 1.7], 4, 2.2, -5, 0.8),
  // Long thin toes with the hind toe in line; 16.5 cm.
  great_blue_heron: (x, y) => bird(x, y, [[4, 88, 4], [-54, 52, 3.8], [50, 58, 3.8]], [-9, -72, 3.8], 6, 3.4, 0),
};
export function bird(x, y, toes, hind, heel, wall, root, fringe = 0) {
  const parts = [[0.95, pad(x, y, 0, root, heel, heel)]];
  for (const [a, b, r] of [...toes, hind]) {
    const L = Math.hypot(a, b - root);
    const along = clamp(((x * a + (y - root) * (b - root)) / L) / L);
    // Joints swell between creases; the nail ends in a point.
    const joints = 1 + 0.16 * Math.cos(along * Math.PI * 7);
    parts.push([0.7 + 0.25 * along, seg(x, y, 0, root, a * 0.86, root + (b - root) * 0.86, r * 1.05, r * 0.82) * joints + noise(x * 0.8 + 60, y * 0.8 + 60, 256, 256, 3) * fringe]);
    parts.push([1, seg(x, y, a * 0.86, root + (b - root) * 0.86, a, b, r * 0.6, 0.6)]);
  }
  return pressed(parts, wall);
}

/** Soil pushed down: dark, damp and soft-walled, with a low rim squeezed up around it. */
const track = (name, depth) => (P, w, h) => {
  const foot = FEET[name];
  const s = name.length * 7 + name.charCodeAt(1);
  const reach = (Math.max(w, h) / 2) * P.S.mm;
  P.stamp(w / 2, h / 2, reach, UP, (x, y, o) => {
    const wob = noise(x * 0.11 + 60, y * 0.11 + 60, 256, 256, s) * 1.1 * Math.min(2, depth / 6);
    const [d, near] = foot(x + wob, y + wob * 0.7);
    const crumb = noise(x * 0.5 + 60, y * 0.5 + 60, 512, 512, s + 1) * 0.6 + noise(x * 1.1 + 60, y * 1.1 + 60, 512, 512, s + 2) * 0.4;
    const rim = Math.exp(-(((near + depth * 0.45) / (depth * 0.42)) ** 2)) * (1 - d);
    set(o.c, hex('#54463a'));
    shade(o.c, 1 + crumb * 0.3 - d * 0.2);
    tint(o.c, hex('#77664f'), rim * 0.8);
    const broken = clamp(0.5 + noise(x * 0.09 + 60, y * 0.09 + 60, 256, 256, s + 3) * 1.4 + crumb);
    o.h = -d * depth + rim * broken * depth * 0.32 + crumb * depth * 0.07;
    o.rough = lerp(0.9, 0.55, d);
    // Fade to nothing well inside the cell so any ground can show through.
    const edge = step(0, reach * 0.12, reach - Math.max(Math.abs(x) * (h / w > 1.5 ? 2 : 1), Math.abs(y)));
    o.a = clamp(d * 0.95 + rim * broken * 0.3 + crumb * 0.1 * (d + rim)) * edge;
    return 9;
  }, { contact: 0, cling: 0, base: 0 });
  P.o.a = 1;
};

// ---------------------------------------------------------------- small finds
const acorn = (cap, nut, squat) => (P, w, h) => {
  const len = 25;
  P.stamp(w / 2, h * 0.52, len, UP - 0.25, (x, y, o) => {
    // Cup at the stalk end (negative y), nut tapering to a point.
    const t = y / 13;
    const half = 9.2 * Math.sqrt(clamp(1 - Math.abs(t * 0.92) ** 2.6));
    const nutD = Math.min(half - Math.abs(x), 14 - y);
    const cy = -5 - (squat ? 1.5 : 0);
    const cupD = Math.min(pad(x, y, 0, cy, 11.4, squat ? 6.8 : 5.6, 0, 2.3), cy + (squat ? 5 : 4.2) - y + (x * x) * 0.01);
    const tipD = seg(x, y, 0, 13, 0, 15.5, 1.4, 0.5);
    const stalk = seg(x, y, 0, cy - 5, 1.5, cy - 9, 1.4, 1.1);
    const e = clamp(Math.abs(x) / 11);
    const n = noise(x * 0.5 + 40, y * 0.12 + 40, 256, 256, 5);
    if (cupD > 0 || stalk > Math.max(0, nutD)) {
      const row = y * 0.62;
      const sc = Math.abs(((x * 0.55 + (Math.floor(row) % 2) * 0.5) % 1 + 1) % 1 - 0.5) * 2;
      const lip = 1 - (row - Math.floor(row));
      set(o.c, hex(cap));
      shade(o.c, 0.8 + lip * 0.3 - sc * 0.22);
      o.h = 7 * Math.sqrt(1 - e * e) + 2 + lip * 0.8 - sc * 0.6;
      o.rough = 0.92;
    } else {
      set(o.c, hex(nut));
      shade(o.c, 1 + n * 0.22);
      tint(o.c, hex('#4a3420'), step(3, 0, tipD + 3) * 0.2 + step(-1, -5, y) * 0.3);
      o.h = 7 * Math.sqrt(clamp(1 - (x / 9.6) ** 2));
      o.rough = 0.36;
    }
    return Math.max(nutD, cupD, tipD, stalk);
  }, { contact: 0, cling: 0, base: 0 });
};

/** Beech bur split into four prickly valves around a pale lining. */
const beechHusk = (P, w, h) => {
  P.stamp(w / 2, h / 2, 22, 0.4, (x, y, o) => {
    let best = -999;
    let val = null;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const X = x * Math.cos(a) + y * Math.sin(a);
      const Y = -x * Math.sin(a) + y * Math.cos(a);
      const t = clamp(X / 17);
      const half = 6.4 * Math.sin(Math.PI * Math.min(1, 0.24 + t * 0.76)) ** 0.8;
      const d = Math.min(half - Math.abs(Y), 17 - X, X + 1);
      if (d > best) {
        best = d;
        val = [t, Y / Math.max(1, half), k];
      }
    }
    const spine = noise(x * 1.3 + 60, y * 1.3 + 60, 512, 512, 9);
    const inner = step(0.86, 0.62, Math.abs(val[1])) * step(0.97, 0.85, val[0]);
    set(o.c, hex('#7b5b3c'));
    shade(o.c, 0.85 + spine * 0.5);
    tint(o.c, hex('#b9966a'), inner * 0.85);
    shade(o.c, 1 - step(0.35, 0, val[0]) * 0.4);
    o.h = 1 + val[0] * 5 + val[1] ** 2 * 2.5 + (1 - inner) * spine * 1.6;
    o.rough = lerp(0.95, 0.5, inner);
    return best + Math.max(0, spine) * 1.2;
  }, { contact: 0, cling: 0, base: 0 });
};
const beechNuts = (P, w, h) => {
  for (const [dx, dy, rot, s] of [[-0.2, 0.12, 2.7, 1], [0.2, -0.1, 3.9, 2]]) {
    P.stamp(w * (0.5 + dx), h * (0.5 + dy), 9, rot, (x, y, o) => {
      const t = clamp((y + 7) / 14);
      const half = 4.9 * (1 - t) ** 0.75 + 0.2;
      set(o.c, hex('#7d4f30'));
      shade(o.c, 1 + noise(x * 0.6 + 40, y * 0.2 + 40, 256, 256, s) * 0.25 + (x > 0.4 ? 0.12 : -0.12));
      tint(o.c, hex('#b48a5c'), step(0.12, 0, t) * 0.7);
      o.h = 4 * (1 - Math.abs(x - 0.4) / Math.max(0.5, half + 0.5));
      o.rough = 0.38;
      return Math.min(half - Math.abs(x), y + 7);
    }, { contact: 0, cling: 0, base: 0 });
  }
};

/** Winged maple key. */
const samara = (P, w, h) => {
  P.stamp(w / 2, h / 2, 20, UP + 0.5, (x, y, o) => {
    const t = clamp((y + 9) / 25);
    const wing = Math.min(1.2 + 6.4 * Math.sin(Math.PI * Math.min(0.98, t * 0.86 + 0.06)) ** 0.8 - (x + 1), x + 2.6 - t * 0.8, y + 9, 16 - y);
    const seed = pad(x, y, 0, -11, 4.2, 5.4);
    const vein = Math.sin((x * 2.1 + Math.sqrt(Math.max(0, y + 10)) * -3.4) * 2) * 0.5 + 0.5;
    if (seed > wing) {
      set(o.c, hex('#83603c'));
      shade(o.c, 1 + noise(x + 40, y + 40, 256, 256, 3) * 0.2);
      o.h = 3 * Math.sqrt(clamp(seed / 4));
    } else {
      set(o.c, hex('#b1905f'));
      shade(o.c, 0.88 + vein * 0.18);
      tint(o.c, hex('#7a5a38'), step(1.4, 0.3, x + 2.6 - t * 0.8) * 0.6);
      o.h = 0.6 + vein * 0.2 + step(1.5, 0, x + 2.6) * 0.8;
    }
    o.rough = 0.62;
    return Math.max(wing, seed);
  }, { contact: 0, cling: 0, base: 0 });
};

/** A rolled-up sheet of birch bark. */
const birchCurl = (outer, inner, dash) => (P, w, h) => {
  P.stamp(w / 2, h / 2, 44, 1.35, (x, y, o) => {
    const R = 13 + noise(y * 0.03 + 9, 0.5, 64, 4, 3) * 3;
    const ragged = 38 + noise(x * 0.35 + 30, 0.5, 256, 4, 5) * 7 + noise(x * 1.1 + 30, 0.5, 256, 4, 6) * 2;
    const d = Math.min(R - Math.abs(x), ragged - Math.abs(y));
    const e = clamp(Math.abs(x) / R);
    // The free edge of the scroll runs along its length; within it the salmon inside shows.
    const lap = 3 + noise(y * 0.06 + 40, 0.5, 256, 4, 8) * 4;
    const inside = step(-0.4, 0.4, x - lap) * step(R, R - 3, Math.abs(x) + 1.5);
    set(o.c, hex(outer));
    shade(o.c, 1 + noise(x * 0.1 + 40, y * 1.1 + 40, 256, 512, 9) * 0.08 + fbm(x / 90 + 0.5, y / 90 + 0.5, 12, 12, 3, 10) * 0.12);
    const l = noise(x * 0.75 + 60, y * 0.09 + 60, 512, 256, 11);
    tint(o.c, hex(dash), step(0.42, 0.56, l) * 0.8);
    if (inside > 0) {
      const ic = hex(inner);
      shade(ic, 0.72 + clamp((x - lap) / 12) * 0.4 + noise(x * 0.9 + 60, y * 0.12 + 60, 512, 256, 12) * 0.14);
      tint(o.c, ic, inside);
    }
    o.h = Math.sqrt(1 - e * e) * 11 - inside * 5 + step(1.6, 0, Math.abs(x - lap)) * 1.6;
    o.rough = 0.66;
    return d;
  }, { contact: 0, cling: 0, base: 0 });
};

/** Feather: vanes of fine barbs either side of a pale shaft. `paint(c, x, t)` sets the markings. */
const feather = (len, wide, asym, paint) => (P, w, h) => {
  P.stamp(w / 2, h / 2, len / 2, UP + 0.06, (x0, y, o) => {
    const t = y / len + 0.5;
    if (t < -0.02 || t > 1.02) return -9;
    const x = x0 - Math.sin(t * 2.2) * wide * 0.12;
    const side = x > 0 ? 1 : -1;
    const span = wide * (side > 0 ? asym : 1 - asym);
    const vane = span * step(0.12, 0.3, t) ** 0.7 * Math.sqrt(clamp((1 - t) * 6)) * (0.8 + 0.2 * Math.sin(Math.PI * t));
    const b = y - Math.abs(x) * 1.15;
    // Barbs unzip here and there.
    const gap = noise(b * 0.09 + 60, side > 0 ? 0.5 : 2.5, 512, 8, 21) > 0.44 ? step(0.35, 0.9, Math.abs(x) / Math.max(1, vane)) * 4 : 0;
    const fray = noise(b * 0.8 + 60, 0.5, 512, 4, 22) * 1.1;
    const shaft = 0.9 * (1.2 - t * 0.8) - Math.abs(x);
    const down = t < 0.26 ? step(0.05, 0.16, t) * span * 0.75 - Math.abs(x) + noise(x * 0.8 + 60, y * 0.8 + 60, 512, 512, 23) * 6 - 2 : -9;
    const d = Math.max(vane - Math.abs(x) - gap + fray, shaft, down);
    paint(o.c, x / Math.max(1, span), t, b);
    shade(o.c, 1 + Math.sin(b * 3.6) * 0.07 + noise(x * 0.4 + 60, y * 0.4 + 60, 512, 512, 24) * 0.1);
    if (down > vane - Math.abs(x)) tint(o.c, hex('#9b9389'), 0.8);
    if (shaft > 0) tint(o.c, hex('#cbbd9f'), 0.8);
    o.h = 1.2 + (shaft > 0 ? 0.7 : 0) - (x / wide) ** 2 * 4 + Math.sin(b * 3.6) * 0.12;
    o.rough = 0.6;
    return d;
  }, { contact: 0, cling: 0, base: 0 });
};

/** Mushroom cap seen from above. */
const mushroom = (dia, seed, { c, rim, eye, wart, funnel = 0, streak = 0.1, rough = 0.5, wavy = 0.018 }) => (P, w, h) => {
  const R = dia / 2;
  P.stamp(w / 2, h / 2, R * 1.2, 0, (x, y, o) => {
    const q0 = Math.hypot(x, y) / R;
    const nx = x / (q0 * R + 1e-3);
    const ny = y / (q0 * R + 1e-3);
    const q = q0 * (1 + noise(nx * 1.6 + 9, ny * 1.6 + 9, 64, 64, seed) * wavy * 2 + noise(nx * 5 + 9, ny * 5 + 9, 64, 64, seed + 1) * wavy * 0.7);
    const n = noise(x * 0.12 + 40, y * 0.12 + 40, 256, 256, seed + 2);
    const ray = noise(nx * 16 + 80, ny * 16 + 80, 512, 512, seed + 3);
    set(o.c, hex(c));
    tint(o.c, hex(eye), step(0.75, 0, q + n * 0.06) * 0.75);
    tint(o.c, hex(rim), step(0.68, 1, q + n * 0.05) * 0.8);
    shade(o.c, 1 + n * 0.05 + ray * streak * step(0.2, 0.9, q));
    let H = funnel ? (1 - funnel) * 4 + Math.sin(Math.min(1, q) * Math.PI * 0.62) * R * 0.4 : Math.sqrt(clamp(1 - q * q * 0.95)) * R * 0.42;
    if (wart) {
      const v = noise(x * 0.17 + 60, y * 0.17 + 60, 512, 512, seed + 4) + noise(x * 0.5 + 60, y * 0.5 + 60, 512, 512, seed + 5) * 0.35;
      const k = step(0.2, 0.32, v) * step(1, 0.8, q);
      tint(o.c, hex(wart), k * 0.9);
      H += k * 1.8;
    }
    o.h = H + n * 0.8 + ray * streak * 2;
    o.rough = rough;
    return (1 - q) * R;
  }, { contact: 0, cling: 0, base: 0 });
};

/** Flat spray of hemlock, needles in two ranks with the odd one laid along the twig. */
const hemlockSprig = (P, w, h) => {
  const mm = P.S.mm;
  const r = rng(71);
  const shoot = (x, y, a, len) => {
    const n = Math.round(len / 1.7);
    const tail = [x, y];
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const px = x - (Math.sin(a) * len * t) / mm;
      const py = y + (Math.cos(a) * len * t) / mm;
      tail[0] = px;
      tail[1] = py;
      for (const s of [-1, 1]) {
        const L = r.range(6, 12) * (1 - t * 0.4);
        const b = a + s * r.range(1.15, 1.5);
        strip(P, px - (Math.sin(b) * L * 0.5) / mm, py + (Math.cos(b) * L * 0.5) / mm, L, 1.35, b, { color: r.pick(['#3f5630', '#4a6237', '#38492b']), tip: 0.75, base: 0.7, lift: 1, contact: 0, cling: 0.4, rough: 0.5 });
      }
    }
    twig(P, (x + tail[0]) / 2, (y + tail[1]) / 2, len, 1.3, a, { color: '#7a6247', contact: 0, lichen: -0.3 });
  };
  shoot(w * 0.42, h * 0.93, UP - 0.1, 62);
  shoot(w * 0.44, h * 0.66, UP + 0.85, 30);
  shoot(w * 0.46, h * 0.5, UP - 0.95, 26);
};

/** id: [column, row, columns, rows (128 px cells), mm per final pixel, painter]. */
const ITEMS = {
  leaf_sugar_maple: [0, 0, 2, 2, 0.62, leafItem('sugar_maple', 2, 106, '#b0713a', { at: 0.6 })],
  leaf_red_maple: [2, 0, 2, 2, 0.52, leafItem('red_maple', 3, 88, '#97463a', { at: 0.6 })],
  leaf_red_oak: [4, 0, 2, 2, 0.78, leafItem('red_oak', 2, 168, '#84532f', { at: 0.53 })],
  leaf_white_oak: [6, 0, 2, 2, 0.72, leafItem('white_oak', 1, 156, '#8f6a4c', { at: 0.53 })],
  leaf_beech: [0, 2, 1, 2, 0.5, leafItem('beech', 1, 108, '#b98f5c', { at: 0.52 })],
  leaf_yellow_birch: [1, 2, 1, 2, 0.46, leafItem('birch', 2, 94, '#b79344', { at: 0.54 })],
  leaf_paper_birch: [2, 2, 1, 2, 0.42, leafItem('birch', 5, 78, '#c0a04e', { at: 0.55 })],
  leaf_chestnut: [3, 2, 1, 2, 0.84, leafItem('chestnut', 1, 190, '#a5814c', { at: 0.51 })],
  leaf_elm: [4, 2, 1, 2, 0.48, leafItem('elm', 1, 104, '#a08b4c', { at: 0.52 })],
  leaf_aspen: [5, 2, 1, 1, 0.6, leafItem('aspen', 1, 50, '#c5a446', { at: 0.6 })],
  samara: [5, 3, 1, 1, 0.31, samara],
  feather_turkey: [6, 2, 1, 2, 1.05, feather(255, 56, 0.66, (c, x, t, b) => {
    set(c, hex('#51443a'));
    tint(c, hex('#c9c2b4'), step(-0.1, 0.35, Math.sin(b * 0.62) + noise(x * 2 + 9, b * 0.2 + 60, 64, 512, 31) * 0.5) * 0.82);
  })],
  twig_bare: [7, 2, 1, 2, 0.8, (P, w, h) => {
    twig(P, w * 0.5, h * 0.5, 190, 6, UP + 0.05, { seed: 41, color: '#75665a', contact: 0, lichen: -0.2 });
    twig(P, w * 0.68, h * 0.35, 62, 3.4, UP + 0.62, { seed: 43, color: '#75665a', contact: 0, lichen: -0.2 });
    twig(P, w * 0.34, h * 0.55, 54, 3, UP - 0.68, { seed: 45, color: '#75665a', contact: 0, lichen: -0.2 });
  }],
  track_moose: [0, 4, 1, 1, 1.66, track('moose', 16)],
  track_deer: [1, 4, 1, 1, 0.9, track('deer', 9)],
  track_bear_front: [2, 4, 1, 1, 1.55, track('bear_front', 11)],
  track_bear_hind: [3, 4, 1, 2, 1.0, track('bear_hind', 11)],
  track_red_fox: [4, 4, 1, 1, 0.68, track('red_fox', 6)],
  track_bobcat: [5, 4, 1, 1, 0.62, track('bobcat', 6)],
  track_river_otter: [6, 4, 1, 1, 0.88, track('river_otter', 6)],
  track_wild_turkey: [7, 4, 1, 1, 1.25, track('wild_turkey', 7)],
  track_beaver_hind: [0, 5, 1, 1, 1.75, track('beaver_hind', 9)],
  track_great_blue_heron: [1, 5, 1, 1, 1.75, track('great_blue_heron', 6)],
  track_ruffed_grouse: [2, 5, 1, 1, 0.62, track('ruffed_grouse', 4)],
  track_hare_hind: [4, 5, 1, 1, 1.35, track('hare_hind', 9)],
  track_hare_front: [5, 5, 1, 1, 0.6, track('hare_front', 6)],
  feather_grouse: [6, 5, 1, 1, 0.98, feather(116, 34, 0.5, (c, x, t, b) => {
    set(c, hex('#8d6a48'));
    tint(c, hex('#3d3128'), step(0.45, 0.8, Math.sin(b * 0.75 + noise(x * 2 + 9, 0.5, 64, 4, 33) * 1.4)) * 0.75);
    tint(c, hex('#241e1a'), step(0.8, 0.83, t) * step(0.93, 0.9, t));
    tint(c, hex('#9a9184'), step(0.92, 0.94, t));
  })],
  feather_blue_jay: [7, 5, 1, 1, 0.92, feather(108, 23, 0.7, (c, x, t, b) => {
    set(c, x > 0 ? hex('#4a6f9e') : hex('#57606d'));
    if (x > 0) tint(c, hex('#1f252e'), step(0.6, 0.9, Math.sin(b * 1.15)) * 0.85);
    tint(c, hex('#dcdfe0'), step(0.9, 0.94, t - Math.abs(x) * 0.03));
  })],
  acorn_red_oak: [0, 6, 1, 1, 0.31, acorn('#77563c', '#86592f', false)],
  beechnut_husk: [1, 6, 1, 1, 0.34, beechHusk],
  beechnuts: [2, 6, 1, 1, 0.24, beechNuts],
  cone_hemlock: [3, 6, 1, 1, 0.21, (P, w, h) => cone(P, w / 2, h / 2, 21, 13, UP + 0.2, { seed: 5, rows: 6, open: 0.8, color: '#8c6844', contact: 0 })],
  cone_red_spruce: [4, 6, 1, 1, 0.37, (P, w, h) => cone(P, w / 2, h / 2, 40, 19, UP - 0.15, { seed: 7, rows: 10, open: 0.55, color: '#83583a', contact: 0 })],
  birch_curl_white: [5, 6, 1, 1, 0.78, birchCurl('#dcd6c8', '#c79c7a', '#40352d')],
  birch_curl_gold: [6, 6, 1, 1, 0.78, birchCurl('#b79a68', '#a8754a', '#5a4531')],
  acorn_white_oak: [7, 6, 1, 1, 0.31, acorn('#8b7a62', '#94703f', true)],
  twig_lichen: [0, 7, 2, 1, 0.8, (P, w, h) => {
    twig(P, w * 0.5, h * 0.5, 188, 8, Math.PI / 2 + 0.05, { seed: 51, color: '#5d5046', contact: 0, lichen: 0.22 });
    twig(P, w * 0.34, h * 0.36, 48, 3.6, Math.PI / 2 + 0.75, { seed: 53, color: '#5d5046', contact: 0, lichen: 0.12 });
  }],
  cap_russula: [2, 7, 1, 1, 0.78, mushroom(82, 61, { c: '#a2473c', rim: '#b9675a', eye: '#74302a', streak: 0.06, rough: 0.35 })],
  cap_bolete: [3, 7, 1, 1, 0.95, mushroom(102, 63, { c: '#7d573a', rim: '#94704c', eye: '#694630', streak: 0.03, rough: 0.55 })],
  cap_fly_agaric: [4, 7, 1, 1, 0.98, mushroom(104, 65, { c: '#c98d35', rim: '#d5ad5a', eye: '#bb6f28', wart: '#ddd2b4', streak: 0.05, rough: 0.4 })],
  cap_chanterelle: [5, 7, 1, 1, 0.62, mushroom(60, 67, { c: '#c98f3a', rim: '#d6a653', eye: '#b0742c', funnel: 1, streak: 0.08, rough: 0.6, wavy: 0.16 })],
  hemlock_sprig: [6, 7, 1, 1, 0.62, hemlockSprig],
  cap_mycena: [7, 7, 1, 1, 0.24, mushroom(23, 69, { c: '#8a7763', rim: '#a99a86', eye: '#5f4d3d', streak: 0.3, rough: 0.55, wavy: 0.05 })],
};

export const ATLAS = {
  finish: { ao: 0.22, aoDepth: 6, flatten: 0, bump: 0.75, wrapY: false },
  encode: { albedo: 84, detail: 80 },
  items: Object.fromEntries(Object.entries(ITEMS).map(([id, [x, y, cw, ch, mm]]) => [id, { x, y, w: cw, h: ch, mm: [cw * CELL * mm, ch * CELL * mm] }])),
  make(w, h) {
    const S = new Surface(w, h, 1);
    S.A = new Float32Array(w * h);
    const ss = w / 1024;
    for (const [x, y, cw, ch, mm, paint] of Object.values(ITEMS)) {
      const W = cw * CELL * ss;
      const Hh = ch * CELL * ss;
      const T = new Surface(W, Hh, mm / ss);
      T.A = new Float32Array(W * Hh);
      paint(new Painter(T, false), W, Hh);
      bleed(T);
      for (let j = 0; j < Hh; j++) {
        for (let i = 0; i < W; i++) {
          const from = j * W + i;
          const to = (y * CELL * ss + j) * w + x * CELL * ss + i;
          // Slopes must be in pixels of the shared atlas, whatever the item's own scale.
          S.H[to] = T.H[from] / T.mm;
          for (const k of ['R', 'G', 'B', 'A', 'rough']) S[k][to] = T[k][from];
        }
      }
    }
    return S;
  },
};

/** Spreads colour outward under the transparent surround, so mipmaps and filtering show no dark fringe. */
function bleed(T) {
  const n = T.w * T.h;
  const solid = Float32Array.from(T.A, (a) => (a > 0.5 ? 1 : a * 0.2));
  let mean = [0, 0, 0];
  let total = 1e-6;
  for (let i = 0; i < n; i++) {
    total += solid[i];
    mean = [mean[0] + T.R[i] * solid[i], mean[1] + T.G[i] * solid[i], mean[2] + T.B[i] * solid[i]];
  }
  mean = mean.map((v) => v / total);
  for (const [k, m] of [['R', mean[0]], ['G', mean[1]], ['B', mean[2]]]) {
    const wide = blur(T[k].map((v, i) => v * solid[i] + m * 0.002), T.w, T.h, 14, false);
    const weight = blur(solid.map((a) => a + 0.002), T.w, T.h, 14, false);
    for (let i = 0; i < n; i++) {
      const a = clamp(T.A[i]);
      if (a < 1) T[k][i] = a > 0 ? lerp(wide[i] / weight[i], T[k][i] / 1, step(0, 0.9, a)) : wide[i] / weight[i];
    }
  }
  for (let i = 0; i < n; i++) if (T.A[i] <= 0) T.rough[i] = 0.9;
}

