import * as THREE from 'three/webgpu';
import { GOLDEN, TAU, on, type Builder, type Plant } from './Plant';
import { facing, frame, hex, mix, tone, type Point, type Sketch } from './Sketch';

/* ------------------------------------------------------------------ mosses */

interface Mound {
  /** Point on the surface: `t` from centre (0) to edge (1). */
  at(t: number, a: number): Point;
  R: number;
}

/** Low uneven swell of ground moss that sprigs grow from. */
function mound(p: Plant, R: number, H: number, color: THREE.Color, dome = 1.6): Mound {
  const { s } = p;
  const phase = s.rand(0, 6);
  const edge = (a: number) => 0.84 + 0.13 * Math.sin(a * 2 + phase) + 0.08 * Math.sin(a * 5 + phase * 2);
  const at = (t: number, a: number): Point => {
    const r = R * edge(a) * t;
    return [Math.sin(a) * r, H * (1 - t ** dome) * (0.92 + 0.12 * Math.sin(a * 3 + t * 5 + phase)), Math.cos(a) * r];
  };
  const sides = s.pick(14, 7);
  const rings = s.pick([0.45, 0.82, 1], [0.6, 1]);
  const rows: Point[][] = [[at(0, 0)], ...rings.map((t) => Array.from({ length: sides }, (_, k) => at(t, (k / sides) * TAU)))];
  s.surface(frame([0, 0, 0]), rows, (row, k) => tone(color, (1 - row * 0.1) * (0.92 + ((k * 7) % 5) * 0.04)), true, 0.35);
  return { at, R };
}

const scatter = (n: number, i: number): [number, number] => [Math.sqrt((i + 0.5) / n) * 0.96, i * GOLDEN];

const sphagnum: Builder = (p) => {
  const { s } = p;
  const wet = hex('#7d5a4a');
  const H = Math.min(0.036, p.h * 0.3);
  const m = mound(p, s.pick(0.15, 0.165), H, tone(p.leaf, s.far ? 0.95 : 0.74), 1.7);
  if (s.far) return;
  const n = 64;
  for (let i = 0; i < n; i++) {
    const [t, a] = scatter(n, i);
    const q = m.at(t * 1.02, a);
    // Crowded pom-pom heads, some flushed red.
    const c = s.vary(mix(p.leaf, i % 6 === 0 ? wet : hex('#c3c78a'), i % 6 === 0 ? 0.35 : s.rand(0, 0.45)), 0.1);
    const head = facing([q[0], q[1] + 0.004, q[2]], a, t * 0.5);
    const size = s.rand(0.0185, 0.025);
    for (let k = 0; k < 9; k++) {
      const low = k < 6;
      s.spine(on(head, frame([0, 0, 0], k * (low ? TAU / 6 : 2.1) + i, low ? 0.05 : 0.8)), size * (low ? 1 : 0.55), size * 0.78, mix(c, hex('#d6d9a2'), low ? 0.1 : 0.35), tone(c, low ? 0.8 : 1.02), 0.6);
    }
  }
};

const haircap: Builder = (p) => {
  const { s } = p;
  const H = Math.min(0.1, p.h);
  const m = mound(p, s.pick(0.088, 0.115), H * s.pick(0.14, 0.6), s.far ? tone(p.leaf, 0.85) : mix(tone(p.leaf, 0.34), hex('#4a3a24'), 0.6), 2);
  if (s.far) {
    for (let i = 0; i < 9; i++) {
      const [t, a] = scatter(9, i);
      s.leaf(frame(m.at(t * 0.95, a), a, 1.2), H * 0.5, 0.05, s.vary(p.leaf), { outline: 'obovate', arch: 0 });
    }
    return;
  }
  const n = 62;
  for (let i = 0; i < n; i++) {
    const [t, a] = scatter(n, i);
    const q = m.at(t * 1.2, a);
    const c = s.vary(p.leaf, 0.16);
    const top = H * s.rand(0.55, 0.85) * (1 - t * 0.25);
    s.spine(frame([q[0], 0.002, q[2]], a, 1.5), top + 0.006, 0.0035, tone(c, 0.45), tone(c, 0.7), 0.4);
    // Seen from above each shoot is a small green star.
    for (let k = 0; k < 7; k++) s.spine(frame([q[0], top - (k % 2) * 0.006, q[2]], (k / 7) * TAU + i, 0.42 + (k % 2) * 0.12), 0.0145, 0.0034, tone(c, 0.72), mix(c, hex('#93ab62'), 0.3), 0.5);
    if (i % 9 === 0) {
      const y = H * s.rand(1.15, 1.35);
      s.spine(frame([q[0], top, q[2]], a, 1.5), y - top, 0.0014, hex('#a05a38'), hex('#a8683c'));
      s.blob(facing([q[0] + 0.002, y, q[2]], a, 0.7), 0.0024, 0.0044, 0.0024, hex('#b5834a'));
    }
  }
};

/** Flat twice-feathered fronds; each year's grows from the middle of the last. */
const stairstep: Builder = (p) => {
  const { s } = p;
  const bed = mound(p, s.pick(0.1, 0.12), 0.024, tone(p.leaf, s.pick(0.36, 0.9)), 2);
  const n = s.pick(16, 7);
  for (let i = 0; i < n; i++) {
    const [t, a] = scatter(n, i);
    const spot = bed.at(t * 0.86, a);
    const base: Point = [spot[0], spot[1] + 0.003 + (i % 3) * 0.003, spot[2]];
    const c = s.vary(p.leaf, 0.15);
    const L = 0.062 * s.rand(0.8, 1.1);
    const heading = i % 3 === 0 ? a + 2.6 : a;
    if (s.far) {
      s.leaf(frame(base, a, 0.3), L * 1.6, 0.06, c, { arch: 0.9 });
      continue;
    }
    for (let step = 0; step < 2; step++) {
      const m = frame([base[0] + Math.sin(heading) * L * 0.42 * step, base[1] + step * 0.017, base[2] + Math.cos(heading) * L * 0.42 * step], heading + s.rand(-0.25, 0.25), 0.3 - step * 0.05);
      s.spine(m, L, 0.0022, hex('#a04a34'), hex('#a8643c'), 0.4);
      for (let k = 0; k < 7; k++) {
        const u = 0.12 + k * 0.125;
        const w = 0.021 * Math.sin(Math.PI * (0.2 + u * 0.75));
        for (const side of [-1, 1]) s.spine(on(m, frame([0, 0.0006 - u * u * 0.006, u * L], side * 0.95, -0.12)), w, 0.0062, tone(c, 0.82), mix(c, hex('#c3c878'), 0.25), 0.6);
      }
    }
  }
};

/** Red stems show through translucent, loosely feathered shoots. */
const schrebers: Builder = (p) => {
  const { s } = p;
  const bed = mound(p, s.pick(0.1, 0.12), 0.022, tone(p.leaf, s.pick(0.36, 0.92)), 2);
  const n = s.pick(36, 8);
  for (let i = 0; i < n; i++) {
    const [t, a] = scatter(n, i);
    const spot = bed.at(t * 0.95, a);
    const base: Point = [spot[0], spot[1] + 0.002, spot[2]];
    const c = s.vary(p.leaf, 0.14);
    const L = 0.056 * s.rand(0.75, 1.1);
    const m = frame(base, a + (i % 5 < 2 ? 2.8 : 0) + s.rand(-0.9, 0.9), s.rand(0.35, 0.8));
    if (s.far) {
      s.leaf(m, L * 1.3, 0.038, c, { arch: 0.6 });
      continue;
    }
    s.spine(m, L, 0.0028, hex('#a8402e'), hex('#b0583a'), 0.3);
    for (let k = 0; k < 8; k++) {
      const u = 0.18 + k * 0.105;
      for (const side of [-1, 1]) s.spine(on(m, frame([0, 0, u * L], side * 0.8, 0.1)), 0.0145 * (1.1 - u * 0.75), 0.0058, tone(c, 0.86), mix(c, hex('#cdd088'), 0.35), 0.6);
    }
  }
};

/** Dense whitish-green pillows. */
const pincushion: Builder = (p) => {
  const { s } = p;
  const pads: Array<[number, number, number]> = [[0, 0, 0.062], [0.082, 0.02, 0.042], [-0.05, 0.072, 0.047]];
  for (const [x, z, R] of pads) {
    const H = R * s.rand(0.72, 0.88);
    const c = s.vary(mix(p.leaf, hex('#aab07c'), 0.4), 0.08);
    s.lathe(frame([x, 0, z]), [[0, H], [R * 0.5, H * 0.88], [R * 0.86, H * 0.56], [R, H * 0.16], [R * 0.9, 0]].filter((_, i) => !s.far || i % 2 === 0) as Array<[number, number]>, s.pick(10, 5), (row) => tone(c, s.pick(0.82, 1) - row * 0.08), { warp: (row, k) => 1 + 0.05 * Math.sin(k * 2.4 + row) });
    if (s.far) continue;
    const n = Math.round(R * 1350);
    for (let i = 0; i < n; i++) {
      const v = (i + 0.5) / n;
      const pol = Math.acos(1 - v * 0.95);
      const a = i * GOLDEN;
      const q: Point = [x + Math.sin(a) * Math.sin(pol) * R * 0.97, Math.max(0.001, Math.cos(pol) * H), z + Math.cos(a) * Math.sin(pol) * R * 0.97];
      const m = facing(q, a, pol);
      for (let k = 0; k < 2; k++) s.spine(on(m, frame([0, -0.001, 0], k * Math.PI + i, 0.38)), 0.0085, 0.0074, tone(c, 0.86), mix(c, hex('#dfe8d2'), 0.2), 0.3);
    }
  }
};

/* ----------------------------------------------------------------- lichens */

/** Pale puffs of finely forked branches. */
const reindeer: Builder = (p) => {
  const { s } = p;
  const puffs = s.pick(5, 4);
  for (let i = 0; i < puffs; i++) {
    const a = i * GOLDEN;
    const r = i === 0 ? 0 : 0.044 + (i % 2) * 0.016;
    const R = Math.min(0.045, p.h * 0.55) * s.rand(0.75, 1.1);
    const c0: Point = [Math.sin(a) * r, R * 0.62, Math.cos(a) * r];
    const c = s.vary(p.leaf, 0.07);
    if (s.far) {
      s.blob(frame(c0), R * 1.15, R, R * 1.15, c, 0, tone(c, 0.55));
      continue;
    }
    s.blob(frame(c0), R * 0.44, R * 0.5, R * 0.44, tone(c, 0.3), 0, tone(c, 0.16));
    for (let k = 0; k < 28; k++) {
      const v = 1 - ((k + 0.4) / 28) * 1.35;
      const yaw = k * GOLDEN;
      const lift = Math.asin(Math.max(-0.35, v));
      const q: Point = [c0[0] + Math.sin(yaw) * Math.cos(lift) * R * 0.38, c0[1] + Math.sin(lift) * R * 0.38, c0[2] + Math.cos(yaw) * Math.cos(lift) * R * 0.38];
      const m = frame(q, yaw + s.rand(-0.25, 0.25), lift + s.rand(-0.2, 0.2), s.rand(0, 3));
      s.spine(m, R * 0.6, 0.0052, tone(c, 0.7), c, 0.4);
      for (const fork of [-0.85, 0.8, 0.05]) s.spine(on(m, frame([0, 0, R * 0.26], fork, fork * 0.5)), R * 0.4, 0.0044, tone(c, 0.9), mix(c, hex('#e2e3d8'), 0.55), 0.35);
    }
  }
};

/** Grey-green stalks tipped with scarlet, no taller than a thumbnail's length. */
const britishSoldiers: Builder = (p) => {
  const { s } = p;
  const H = p.h;
  const R = 0.034;
  s.lathe(frame([0, 0, 0]), [[0, 0.0045], [R * 0.6, 0.0035], [R, 0]], s.pick(9, 5), (row, k) => tone(p.leaf, 0.55 + ((k + row) % 3) * 0.08), { warp: (_, k) => 0.85 + 0.25 * Math.sin(k * 2.1) });
  const red = p.fruit.clone();
  const n = s.pick(16, 5);
  for (let i = 0; i < n; i++) {
    const [t, a] = scatter(n, i);
    const base: Point = [Math.sin(a) * R * 0.9 * t, 0.001, Math.cos(a) * R * 0.9 * t];
    const h = H * s.rand(0.5, 0.95) * (1 - t * 0.25);
    const tip: Point = [base[0] + s.rand(-0.003, 0.003), h, base[2] + s.rand(-0.003, 0.003)];
    const c = s.vary(p.leaf, 0.1);
    s.tube([base, tip], [0.0014, 0.0017], tone(c, 0.8), c, 3);
    s.blob(frame([tip[0], tip[1] + 0.0008, tip[2]]), 0.0032, 0.0025, 0.0032, s.vary(red, 0.12), 1, tone(red, 0.55));
    if (!s.far && i % 2 === 0) {
      const q: Point = [tip[0] + Math.sin(a) * 0.0045, h * 0.82, tip[2] + Math.cos(a) * 0.0045];
      s.tube([[base[0], h * 0.45, base[2]], q], 0.0011, c, c, 3);
      s.blob(frame(q), 0.0023, 0.0018, 0.0023, red);
    }
    if (!s.far) s.leaf(frame([base[0], 0.003, base[2]], a + 1, 0.4), 0.008, 0.006, mix(c, hex('#c8d0b4'), 0.3), { segments: 1, outline: 'round' });
  }
};

/** Yellow-green tiles on a black under-layer, each colony outlined in black like a country. */
const mapLichen: Builder = (p) => {
  const { s } = p;
  const black = p.fruit.clone();
  // Follows a gently rounded stone.
  const drop = (x: number, z: number) => 0.013 - (x * x + z * z) / 0.62;
  const lobes: Array<[number, number, number]> = [[0, 0, 0.05], [0.066, 0.03, 0.03], [-0.045, 0.052, 0.027]];
  for (const [cx, cz, R] of lobes.slice(0, s.pick(3, 2))) {
    const shape = (a: number) => R * (1 + 0.1 * Math.sin(a * 3 + cx * 90) + 0.06 * Math.sin(a * 7));
    const n = s.pick(16, 8);
    s.surface(
      frame([0, 0, 0]),
      [[[cx, drop(cx, cz), cz]], ...[0.55, 1].map((t) => Array.from({ length: n }, (_, k): Point => {
        const a = (k / n) * TAU;
        const x = cx + Math.sin(a) * shape(a) * t;
        const z = cz + Math.cos(a) * shape(a) * t;
        return [x, drop(x, z), z];
      }))],
      (row) => (s.far && row < 2 ? mix(p.leaf, black, 0.15) : black),
      true,
      0.4,
    );
    if (s.far) continue;
    const tiles = Math.round(R * 1050);
    const size = (R * 0.98) / Math.sqrt(tiles);
    for (let i = 0; i < tiles; i++) {
      const t = Math.sqrt((i + 0.5) / tiles) * 0.9;
      const a = i * GOLDEN;
      const [x, z] = [cx + Math.sin(a) * shape(a) * t, cz + Math.cos(a) * shape(a) * t];
      const spot = i % 5 === 2;
      const c = spot ? tone(black, 1.4) : s.vary(p.leaf, 0.12);
      const k = 5;
      s.fan(frame([x, drop(x, z) + 0.0011, z], s.rand(0, 6), -Math.hypot(x, z) * 3.2), Array.from({ length: k }, (_, j) => [(j / k) * TAU, size * (spot ? 0.55 : 1.12) * s.rand(0.9, 1.1)]), mix(c, hex('#d0d078'), spot ? 0 : 0.2), c, { closed: true, cup: -0.08, soft: 0.6 });
    }
  }
};

/** Leathery discs pinned at the centre, edges curling up to show a black underside. */
const rockTripe: Builder = (p) => {
  const { s } = p;
  const under = hex('#241f1b');
  const discs: Array<[number, number, number]> = [[0, 0, 0.044], [0.068, 0.022, 0.03], [-0.03, 0.062, 0.033], [-0.055, -0.035, 0.028], [0.03, -0.062, 0.026]];
  for (const [x, z, R] of discs.slice(0, s.pick(5, 3))) {
    const yaw = s.rand(0, 6);
    const c = s.vary(mix(p.leaf, hex('#7e7c58'), s.rand(0.1, 0.6)), 0.12);
    const ripple = (k: number, sides: number) => Math.sin((k / sides) * TAU * 3 + yaw) * 0.55 + Math.sin((k / sides) * TAU * 5 + yaw * 2) * 0.45;
    const sides = s.pick(15, 6);
    const rows: Point[][] = [[[0, 0.002, 0]]];
    for (const [t, y] of s.pick([[0.16, 0.0055], [0.6, 0.006], [0.92, 0.012], [1.0, 0.0165]], [[0.6, 0.007], [1, 0.014]])) {
      rows.push(Array.from({ length: sides }, (_, k): Point => {
        const a = (k / sides) * TAU;
        const wob = ripple(k, sides);
        const r = R * t * (1 + wob * 0.09 * t);
        return [Math.sin(a) * r, y + wob * 0.007 * t * t, Math.cos(a) * r];
      }));
    }
    const last = rows.length - 1;
    s.surface(frame([x, 0.004 - (x * x + z * z) * 1.2, z], yaw), rows, (row, k) => (row === last ? under : row === 0 ? mix(c, hex('#b0ac9c'), 0.5) : tone(c, 0.86 + ((k * 3 + row) % 4) * 0.06)), true, 0.25);
  }
};

/** Growing direction `a` (0 = straight down) flat against a trunk whose face looks along +Z. */
const againstBark = (q: Point, a: number, lift = 0) => on(new THREE.Matrix4().makeTranslation(...q), frame([0, 0, 0], 0, -Math.PI / 2), frame([0, 0, 0], a, lift));

/** Broad, antler-lobed sheets with a netted, lung-like surface. */
const lungwort: Builder = (p) => {
  const { s } = p;
  s.light.set(0, 0.35, 0.94).normalize();
  const pale = mix(p.leaf, hex('#c8d2a0'), 0.55);
  const brown = mix(p.leaf, hex('#8a7a4c'), 0.45);
  const center: Point = [0, 0.12, 0.004];
  const n = s.pick(8, 7);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + s.rand(-0.2, 0.2);
    const down = Math.cos(a) > -0.3 ? 1 : 0.72;
    const c = s.vary(mix(p.leaf, brown, s.rand(0, 0.45)), 0.08);
    const L = 0.082 * down * s.rand(0.8, 1.1);
    const at: Point = [center[0] + Math.sin(a) * 0.008, center[1] - Math.cos(a) * 0.008, center[2] + (i % 3) * 0.003];
    if (s.far) {
      s.leaf(againstBark(at, a, 0.22), L * 1.15, 0.062, c, { outline: 'obovate', arch: -0.2 });
      continue;
    }
    const net = (t: number, u: number) => (Math.round(t * 7 + Math.abs(u) * 2) % 2 ? tone(c, 0.72) : mix(c, pale, 0.4));
    s.leaf(againstBark(at, a, 0.18), L, 0.034, c, { outline: 'strap', segments: 6, ribs: 2, arch: -0.45, fold: 0.16, wave: 0.3, teeth: 0.22, paint: net });
    for (const side of [-1, 1]) {
      const q: Point = [at[0] + Math.sin(a) * L * 0.5, at[1] - Math.cos(a) * L * 0.5, at[2] + 0.008];
      s.leaf(againstBark(q, a + side * 0.75, 0.22), L * 0.62, 0.028, c, { outline: 'strap', segments: 3, ribs: 2, arch: -0.5, fold: 0.18, wave: 0.35, teeth: 0.2, paint: net });
    }
  }
};

/**
 * Pale green strands bristling with side-fibres. Drawn growing up from the attachment and hung
 * upside down in the world, so the wind moves the free ends.
 */
const beard: Builder = (p) => {
  const { s, h } = p;
  s.light.set(0, 0.1, 0.99).normalize();
  const n = s.pick(26, 11);
  for (let i = 0; i < n; i++) {
    const x = s.rand(-0.03, 0.03);
    const L = h * s.rand(0.5, 1.05) * (1 - Math.abs(x) * 9 * s.rand(0.3, 1));
    const c = s.vary(p.leaf, 0.1);
    const drift = s.rand(-0.02, 0.02);
    const z = 0.004 + s.rand(0, 0.016);
    if (s.far) {
      s.leaf(frame([x, 0, z], drift > 0 ? 0.6 : -0.6, 1.5), L, 0.013, c, { outline: 'lance', arch: 0, soft: 0.5 });
      continue;
    }
    const path: Point[] = [0, 0.33, 0.67, 1].map((t) => [x + drift * t + Math.sin(t * 5 + i) * 0.0045, L * t, z + 0.007 * t]);
    for (let k = 0; k < 3; k++) {
      const [a, b] = [path[k], path[k + 1]];
      const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const pitch = Math.asin(dir.y / dir.length());
      s.leaf(frame(a, Math.atan2(dir.x, dir.z), pitch), dir.length() * 1.12, 0.0024 * (1.15 - k * 0.25), mix(c, hex('#d2d8bc'), k * 0.12), { segments: 1, outline: 'strap', arch: 0, fold: 0.5, soft: 0.5 });
    }
    for (let k = 0; k < 13; k++) {
      const t = 0.1 + k * 0.068;
      const j = Math.min(2, Math.floor(t * 3));
      const f = t * 3 - j;
      const q: Point = [path[j][0] + (path[j + 1][0] - path[j][0]) * f, L * t, path[j][2] + (path[j + 1][2] - path[j][2]) * f];
      s.spine(frame(q, k * GOLDEN, s.rand(0.3, 1.0)), 0.0125 * (1.15 - t * 0.6), 0.0011, c, mix(c, hex('#d8dcc4'), 0.4), 0.5);
    }
  }
};

/* ------------------------------------------------------------------- fungi */

interface Mushroom {
  height: number;
  cap: number;
  color: THREE.Color;
  stem: THREE.Color;
  gills: THREE.Color;
  /** 0 closed button – 1 flat. */
  open: number;
  ring?: boolean;
  /** Swollen foot. */
  bulb?: boolean;
  volva?: THREE.Color;
  warts?: THREE.Color;
}

function gilled(s: Sketch, at: THREE.Matrix4, m: Mushroom): void {
  s.within(at, () => {
    const { height: H, cap: R } = m;
    const r = R * 0.17;
    if (s.far) {
      s.tube([[0, 0, 0], [0, H, 0]], r * 1.1, m.stem);
      s.lathe(frame([0, 0, 0]), [[0, H + R * (0.7 - m.open * 0.36)], [R * 0.75, H + R * (0.4 - m.open * 0.2)], [R, H], [0, H + R * 0.05]], 5, (row) => (row === 3 ? tone(m.gills, 0.8) : m.warts ? mix(m.color, m.warts, 0.12) : m.color));
      return;
    }
    const foot = m.bulb ? 1.5 : 1;
    s.lathe(frame([0, 0, 0]), [[r * 0.85, H * 0.96], [r, H * 0.5], [r * 1.3 * foot, H * 0.13], [r * 1.45 * foot, H * 0.06], [r * 0.9 * foot, 0]], 8, (row) => tone(m.stem, 1 - row * 0.05));
    if (m.volva) {
      // Torn sac at the foot.
      s.lathe(frame([0, 0, 0]), [[r * 2.0, 0.031], [r * 2.15, 0.014], [r * 1.5, 0]], 8, (row) => tone(m.volva!, row ? 0.88 : 1), { lift: (row, k) => (row === 0 ? ((k * 5) % 3) * 0.006 : 0) });
    }
    const dome = H + R * (0.72 - m.open * 0.38);
    const rimY = H - R * 0.12 * (1 - m.open) + m.open * R * 0.05;
    const rows = [0, 0.4, 0.72, 0.92, 1.0];
    const profile = rows.map((t): [number, number] => [R * t, rimY + (dome - rimY) * Math.sqrt(Math.max(0, 1 - t ** 2.3))]);
    const sides = 15;
    s.lathe(frame([0, 0, 0]), profile, sides, (row, k) => {
      const t = rows[row];
      return tone(mix(m.color, mix(m.color, hex('#f2e4b8'), 0.4), t * t * 0.55), 1 - ((k * 3 + row) % 4) * 0.012);
    });
    // Gills: radiating light and dark under the cap.
    s.lathe(frame([0, 0, 0]), [[R * 0.99, rimY], [R * 0.6, rimY + R * 0.1], [r * 0.9, H * 0.97]], 20, (row, k) => tone(m.gills, (k % 2 ? 0.66 : 0.98) - row * 0.08));
    if (m.ring) s.lathe(frame([0, 0, 0]), [[r * 1.05, H * 0.77], [r * 1.75, H * 0.73], [r * 2.05, H * 0.66]], 10, (row) => tone(m.stem, 1.02 - row * 0.05), { lift: (row, k) => (row === 2 ? ((k * 7) % 4) * 0.0018 : 0) });
    if (m.warts) for (let i = 0; i < (m.open > 0.5 ? 18 : 9); i++) {
      const t = Math.sqrt((i + 0.3) / (m.open > 0.5 ? 19 : 10)) * 0.93;
      const a = i * GOLDEN;
      const y = rimY + (dome - rimY) * Math.sqrt(1 - t ** 2.3);
      const size = R * s.rand(0.05, 0.1);
      s.blob(facing([Math.sin(a) * R * t, y, Math.cos(a) * R * t], a, t * 0.7), size, size * 0.42, size, s.vary(m.warts, 0.06), 0, tone(m.warts, 0.85));
    }
  });
}

const flyAgaric: Builder = (p) => {
  const { s, h } = p;
  const cream = hex('#e9e2cc');
  const cap = mix(p.leaf, hex('#c9762a'), 0.3);
  const m = { color: cap, stem: cream, gills: hex('#ece5d2'), warts: p.fruit, ring: true };
  gilled(s, frame([0, 0, 0], 0.4, 0.05), { ...m, height: h * 0.8, cap: 0.058, open: 0.85, bulb: true });
  gilled(s, frame([0.082, 0, 0.045], 2, -0.06), { ...m, height: h * 0.42, cap: 0.033, open: 0.05, ring: false, bulb: true, color: tone(cap, 0.93) });
};

const destroyingAngel: Builder = (p) => {
  const { s, h } = p;
  const white = p.leaf;
  const m = { color: white, stem: tone(white, 0.96), gills: white, volva: tone(white, 0.9), ring: true };
  gilled(s, frame([0, 0, 0], 0, 0.04), { ...m, height: h * 0.86, cap: 0.046, open: 0.75 });
  gilled(s, frame([0.075, 0, 0.03], 1, -0.05), { ...m, height: h * 0.55, cap: 0.024, open: 0.05, ring: false });
};

/** Trumpets the colour of egg yolk, with blunt ridges running down the stalk. */
const chanterelle: Builder = (p) => {
  const { s, h } = p;
  for (let i = 0; i < s.pick(4, 3); i++) {
    const a = i * GOLDEN;
    const r = i ? 0.042 + (i % 2) * 0.014 : 0;
    const H = h * s.rand(0.65, 1);
    const R = H * s.rand(0.42, 0.52);
    const c = s.vary(p.leaf, 0.07);
    const phase = s.rand(0, 6);
    const wave = (k: number, sides: number) => Math.sin((k / sides) * TAU * 3 + phase);
    const sides = 14;
    s.within(frame([Math.sin(a) * r, 0, Math.cos(a) * r], a, s.rand(-0.14, 0.14)), () => {
      if (s.far) return s.lathe(frame([0, 0, 0]), [[0, H * 0.86], [R, H * 0.97], [R * 0.25, 0]], 5, (row) => tone(c, 1 - row * 0.08));
      s.lathe(frame([0, 0, 0]), [[0, H * 0.84], [R * 0.45, H * 0.9], [R * 0.86, H * 0.985], [R, H * 0.95]], sides, (row) => mix(c, hex('#c98a2c'), 0.34 - row * 0.09), { warp: (row, k) => 1 + wave(k, sides) * 0.1 * row * 0.4, lift: (row, k) => wave(k, sides) * H * 0.035 * row * 0.5 });
      s.lathe(frame([0, 0, 0]), [[R, H * 0.95], [R * 0.55, H * 0.72], [R * 0.3, H * 0.42], [R * 0.23, 0]], sides, (row, k) => tone(mix(c, hex('#ecc878'), 0.3), (k % 2 && row > 0 && row < 3 ? 0.72 : 1) - row * 0.05), { warp: (row, k) => (row === 0 ? 1 + wave(k, sides) * 0.12 : 1), lift: (row, k) => (row === 0 ? wave(k, sides) * H * 0.0525 : 0) });
    });
  }
};

/** Shelf from a trunk facing +Z, from [radius, height, colour] rows listed top to bottom. */
function shelf(s: Sketch, at: THREE.Matrix4, rows: Array<[number, number, THREE.Color]>, o: { sides?: number; arc?: number; wobble?: number; seed?: number; soft?: number } = {}): void {
  const seed = o.seed ?? 0;
  s.lathe(at, rows.map(([r, y]) => [r, y]), o.sides ?? 12, (row, k) => tone(rows[row][2], 0.95 + ((k * 5 + row * 3) % 4) * 0.03), {
    arc: o.arc ?? Math.PI * 1.06,
    warp: (row, k) => 1 + Math.sin(k * 1.7 + seed + row * 0.3) * (o.wobble ?? 0.04),
    soft: o.soft ?? 0,
  });
}

/** Grey hoof, a new brown-edged layer for every year. */
const tinderConk: Builder = (p) => {
  const { s } = p;
  const grey = p.leaf;
  const bands = [hex('#6f685f'), mix(grey, hex('#b0a99c'), 0.4), hex('#665c52'), mix(grey, hex('#a89f90'), 0.3), hex('#7d6a55'), hex('#a5876a'), hex('#c0a583')];
  const make = (at: THREE.Matrix4, H: number, R: number) => {
    const n = s.pick(10, 2);
    const rows: Array<[number, number, THREE.Color]> = [[0.002, H, grey]];
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const step = i % 2 ? 1.025 : 0.975;
      rows.push([R * Math.min(1, t ** 0.52) * (s.far ? 1 : step), H * (1 - t * 0.86), bands[Math.min(bands.length - 1, Math.floor(t * bands.length * 0.999))]]);
    }
    rows.push([R * 0.86, H * 0.08, hex('#a08a6c')], [0.002, H * 0.02, hex('#8a7254')]);
    shelf(s, at, rows, { sides: s.pick(12, 4), wobble: 0.025 });
  };
  make(frame([0, 0, 0]), Math.min(0.13, p.h), 0.082);
  if (!s.far) make(frame([0.05, Math.min(0.13, p.h) + 0.07, -0.004], 0.1), 0.065, 0.045);
};

/** Smooth pale cushion with a rolled rim overhanging white pores. */
const birchPolypore: Builder = (p) => {
  const { s } = p;
  const tan = p.leaf;
  const pale = hex('#e2d6bd');
  const make = (at: THREE.Matrix4, R: number, seed: number) => {
    const T = R * 0.5;
    const rows: Array<[number, number, THREE.Color]> = [
      [0.002, T * 1.12, mix(tan, hex('#8f7450'), 0.35)], [R * 0.42, T * 1.1, mix(tan, hex('#9a7d58'), 0.22)], [R * 0.76, T * 0.92, tan], [R * 0.95, T * 0.6, mix(tan, pale, 0.3)],
      [R, T * 0.36, mix(tan, pale, 0.6)], [R * 0.95, T * 0.16, pale], [R * 0.84, T * 0.22, tone(pale, 0.82)], [0.002, T * 0.12, tone(pale, 0.8)],
    ];
    // Kidney-shaped: drawn in where it meets the bark.
    s.within(new THREE.Matrix4().makeScale(1.12, 1, 0.95), () => shelf(s, at, s.far ? [rows[0], rows[2], rows[4], rows[7]] : rows, { sides: s.pick(14, 4), wobble: 0.02, seed, arc: Math.PI * 1.22 }));
  };
  make(frame([0, 0.02, 0.018]), 0.075, 1);
  make(frame([-0.02, 0.17, 0.01]), 0.045, 3);
};

/** Crowded tiers of thin fans ringed in browns, greys and cream. */
const turkeyTail: Builder = (p) => {
  const { s } = p;
  const zones = [hex('#5c4a3a'), p.leaf, hex('#6d7078'), hex('#a5805a'), hex('#574338'), hex('#b59a74'), hex('#e2d6bc')];
  const n = s.pick(11, 6);
  for (let i = 0; i < n; i++) {
    const tier = Math.floor(i / 3);
    const x = ((i % 3) - 1) * 0.044 + (tier % 2) * 0.02 + s.rand(-0.008, 0.008);
    const R = s.rand(0.026, 0.038);
    const y = 0.012 + tier * 0.03 + s.rand(-0.004, 0.004);
    const shift = i % 3;
    if (s.far) {
      s.leaf(frame([x, y, 0], 0, -0.6), R * 1.1, R * 2, mix(zones[1], zones[3], 0.4), { outline: 'round', paint: (t) => (t > 0.8 ? zones[6] : zones[1]) });
      continue;
    }
    const cols = 7;
    const rows = [0.02, 0.36, 0.56, 0.74, 0.88, 1];
    s.surface(
      frame([x, y, 0], s.rand(-0.15, 0.15), s.rand(-0.75, -0.45)),
      rows.map((t) => Array.from({ length: cols }, (_, k): Point => {
        const a = (k / (cols - 1) - 0.5) * Math.PI * 1.02;
        const r = R * t * (1 + 0.07 * Math.sin(k * 1.9 + i));
        return [Math.sin(a) * r * 1.12, t * t * -0.002 + Math.sin(k * 1.6 + i) * 0.0032 * t * t, Math.cos(a) * r];
      })),
      (row) => tone(row === 5 ? zones[6] : zones[(row + shift) % 6], 0.95 + (i % 3) * 0.06),
      false,
      0.15,
    );
  }
};

/** Wide flat brown shelf with a white growing edge and drawing-paper underside. */
const artistsConk: Builder = (p) => {
  const { s } = p;
  const brown = p.leaf;
  const white = hex('#e6dfcf');
  const make = (at: THREE.Matrix4, R: number, seed: number) => {
    const T = R * 0.34;
    const rows: Array<[number, number, THREE.Color]> = [
      [0.002, T * 1.35, hex('#6a5646')], [R * 0.3, T * 1.22, tone(brown, 0.85)], [R * 0.46, T * 1.02, hex('#6f5a48')], [R * 0.6, T * 0.98, brown], [R * 0.74, T * 0.76, tone(brown, 0.72)],
      [R * 0.88, T * 0.66, mix(brown, hex('#b09a80'), 0.35)], [R * 0.97, T * 0.5, white], [R, T * 0.36, white], [R * 0.93, T * 0.25, tone(white, 0.9)], [0.002, T * 0.05, tone(white, 0.78)],
    ];
    shelf(s, at, s.far ? [rows[0], rows[3], rows[6], rows[9]] : rows, { sides: s.pick(16, 5), wobble: 0.045, seed });
  };
  make(frame([0, 0, 0]), 0.15, 0.6);
  if (!s.far) make(frame([0.05, 0.105, -0.004]), 0.075, 2.2);
};

/** Burnt-looking, cracked growth with rust-orange showing in the breaks. */
const chaga: Builder = (p) => {
  const { s } = p;
  const H = Math.min(0.2, p.h);
  const rows = s.pick(9, 4);
  const sides = s.pick(11, 5);
  s.surface(
    frame([0, 0, 0]),
    Array.from({ length: rows + 1 }, (_, i) => {
      const t = i / rows;
      const w = Math.sin(Math.PI * (0.04 + t * 0.92)) ** 0.6;
      return Array.from({ length: sides + 1 }, (_, k): Point => {
        const a = (k / sides - 0.5) * Math.PI * 1.04;
        const lump = 1 + s.rand(-0.17, 0.17) + 0.12 * Math.sin(k * 1.8 + i * 1.3);
        return [Math.sin(a) * 0.066 * w * lump, H * (1 - t) + s.rand(-0.004, 0.004), Math.max(-0.004, Math.cos(a) * 0.066 * w * lump)];
      });
    }),
    () => (s.rand() < 0.07 ? mix(p.fruit, p.leaf, s.rand(0.3, 0.6)) : tone(p.leaf, s.rand(0.55, 1.5))),
    false,
  );
  if (s.far) return;
  for (let i = 0; i < 56; i++) {
    const y = H * s.rand(0.08, 0.92);
    const w = 0.063 * Math.sin(Math.PI * (0.04 + (y / H) * 0.92)) ** 0.6;
    const a = s.rand(-1.35, 1.35);
    const size = s.rand(0.007, 0.017);
    const c = i % 9 === 0 ? p.fruit : tone(p.leaf, s.rand(0.5, 1.5));
    s.blob(frame([Math.sin(a) * w, y, Math.cos(a) * w], a, s.rand(-0.6, 0.6), s.rand(0, 3)), size, size * 0.7, size * 0.75, c, -1, tone(p.leaf, 0.5));
  }
};

/** Upright, repeatedly forking branches. */
const coral: Builder = (p) => {
  const { s, h } = p;
  const c = p.leaf;
  const tip = mix(c, hex('#f2e6c2'), 0.6);
  if (s.far) {
    for (let i = 0; i < 9; i++) s.leaf(frame([0, 0.004, 0], i * GOLDEN, 0.75 + (i % 3) * 0.3), h * 0.92, 0.028, s.vary(c, 0.08), { outline: 'obovate', arch: -0.4 });
    return;
  }
  const grow = (at: Point, yaw: number, pitch: number, length: number, r: number, depth: number) => {
    const end: Point = [at[0] + Math.sin(yaw) * Math.cos(pitch) * length, at[1] + Math.sin(pitch) * length, at[2] + Math.cos(yaw) * Math.cos(pitch) * length];
    const k = depth / 3;
    s.tube([at, end], [r, r * 0.78], mix(tone(c, 0.78), tip, k * 0.7), mix(c, tip, k), 3);
    if (depth === 3) {
      // Each tip ends in a tiny crown.
      for (let j = 0; j < 3; j++) s.spine(frame(end, yaw + j * 2.1, 1.1), 0.0055, 0.0018, tip, tip, 0.3);
      return;
    }
    for (let j = 0; j < (depth === 0 ? 3 : 2); j++) grow(end, yaw + (depth === 0 ? j * 2.1 : (j ? 1 : -1) * s.rand(0.7, 1.4)), Math.min(1.5, pitch + s.rand(0.05, 0.4)), length * s.rand(0.72, 0.95), r * 0.72, depth + 1);
  };
  for (let i = 0; i < 5; i++) grow([Math.sin(i * GOLDEN) * 0.007, 0, Math.cos(i * GOLDEN) * 0.007], i * (TAU / 5), 0.72, h * 0.28, 0.0036, i % 2 ? 1 : 0);
};

export const CRYPTOGAMS: Record<string, Builder> = {
  sphagnum_moss: sphagnum,
  haircap_moss: haircap,
  stairstep_moss: stairstep,
  pincushion_moss: pincushion,
  schrebers_moss: schrebers,
  old_mans_beard: beard,
  lungwort,
  reindeer_lichen: reindeer,
  british_soldiers: britishSoldiers,
  map_lichen: mapLichen,
  rock_tripe: rockTripe,
  fly_agaric: flyAgaric,
  chanterelle,
  destroying_angel: destroyingAngel,
  tinder_conk: tinderConk,
  birch_polypore: birchPolypore,
  turkey_tail: turkeyTail,
  artists_conk: artistsConk,
  chaga,
  coral_fungus: coral,
};

const genericMushroom: Builder = (p) => {
  const cream = hex('#e4dcc8');
  gilled(p.s, frame([0, 0, 0], 0, 0.04), { height: p.h * 0.85, cap: Math.min(0.06, p.h * 0.42), color: p.leaf, stem: cream, gills: cream, open: 0.7 });
};

/** Portraits by growth form for mosses, lichens and fungi not named above. */
export const CRYPTOGAM_FORMS: Record<string, Builder> = {
  cushion: pincushion,
  carpet: schrebers,
  crust: mapLichen,
  leafy_lichen: rockTripe,
  hanging_lichen: beard,
  cup_lichen: britishSoldiers,
  gilled_mushroom: genericMushroom,
  bracket: artistsConk,
  coral,
};
