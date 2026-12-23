/**
 * A small path tracer, one copy to a worker. It takes triangles with their finishes and returns light, coverage and
 * the shadow on the ground, all summed over its samples, and how many samples there were. Slow and plain; it only ever runs when the pictures are made.
 */
import { grain, type Grain, type GrainKind } from '../../src/world/held/Grain';
import type { Finish } from '../../src/world/held/Kit';

type V3 = [number, number, number];

export interface Sheet {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export interface Job {
  size: number;
  spp: number;
  seed: number;
  /** Per triangle corner. */
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  rest: Float32Array;
  tint: Float32Array;
  /** Finish of each triangle. */
  finish: Uint16Array;
  finishes: Finish[];
  sheets: Record<string, Sheet>;
  /** Vein segments of each named leaf, as x0 y0 x1 y1 half-width. */
  veins: Record<string, Float32Array>;
  camera: { eye: V3; right: V3; up: V3; forward: V3; x0: number; y0: number; span: number };
  ground: { point: V3; normal: V3; fade: [number, number]; centre: V3 } | null;
  exposure: number;
}

const HUGE = 1e9;

/* ---------------------------------------------------------------- tree of boxes */

interface Bvh {
  /** min xyz, max xyz for each node. */
  box: Float32Array;
  /** Left child, or -(first triangle) - 1; and right child, or count. */
  a: Int32Array;
  b: Int32Array;
  order: Uint32Array;
}

function build(p: Float32Array, n: number): Bvh {
  const c = new Float32Array(n * 3);
  const lo = new Float32Array(n * 3);
  const hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const [x, y, z] = [p[i * 9 + k], p[i * 9 + 3 + k], p[i * 9 + 6 + k]];
    lo[i * 3 + k] = Math.min(x, y, z);
    hi[i * 3 + k] = Math.max(x, y, z);
    c[i * 3 + k] = (lo[i * 3 + k] + hi[i * 3 + k]) / 2;
  }
  const box = new Float32Array(n * 12 + 12);
  const a = new Int32Array(n * 2 + 2);
  const b = new Int32Array(n * 2 + 2);
  const order = new Uint32Array(n).map((_, i) => i);
  let used = 1;
  const BINS = 12;
  const fit = (node: number, from: number, to: number) => {
    for (let k = 0; k < 3; k++) {
      let [l, h] = [HUGE, -HUGE];
      for (let i = from; i < to; i++) {
        const t = order[i] * 3 + k;
        if (lo[t] < l) l = lo[t];
        if (hi[t] > h) h = hi[t];
      }
      box[node * 6 + k] = l;
      box[node * 6 + 3 + k] = h;
    }
  };
  const stack: number[][] = [[0, 0, n]];
  fit(0, 0, n);
  while (stack.length) {
    const [node, from, to] = stack.pop()!;
    const count = to - from;
    let best = HUGE;
    let axis = -1;
    let cutAt = 0;
    if (count > 3) {
      for (let k = 0; k < 3; k++) {
        let [l, h] = [HUGE, -HUGE];
        for (let i = from; i < to; i++) {
          const v = c[order[i] * 3 + k];
          if (v < l) l = v;
          if (v > h) h = v;
        }
        if (h - l < 1e-9) continue;
        const bins = Array.from({ length: BINS }, () => [HUGE, HUGE, HUGE, -HUGE, -HUGE, -HUGE, 0]);
        for (let i = from; i < to; i++) {
          const t = order[i] * 3;
          const q = bins[Math.min(BINS - 1, Math.floor(((c[t + k] - l) / (h - l)) * BINS))];
          for (let m = 0; m < 3; m++) {
            if (lo[t + m] < q[m]) q[m] = lo[t + m];
            if (hi[t + m] > q[m + 3]) q[m + 3] = hi[t + m];
          }
          q[6]++;
        }
        const area = (q: number[]) => {
          const [x, y, z] = [q[3] - q[0], q[4] - q[1], q[5] - q[2]];
          return x < 0 ? 0 : x * y + y * z + z * x;
        };
        const join = (q: number[], w: number[]) => q.map((v, i) => (i < 3 ? Math.min(v, w[i]) : i < 6 ? Math.max(v, w[i]) : v + w[i]));
        const right: number[][] = [];
        let acc = [HUGE, HUGE, HUGE, -HUGE, -HUGE, -HUGE, 0];
        for (let i = BINS - 1; i > 0; i--) right[i] = acc = join(acc, bins[i]);
        acc = [HUGE, HUGE, HUGE, -HUGE, -HUGE, -HUGE, 0];
        for (let i = 1; i < BINS; i++) {
          acc = join(acc, bins[i - 1]);
          const cost = area(acc) * acc[6] + area(right[i]) * right[i][6];
          if (acc[6] && right[i][6] && cost < best) [best, axis, cutAt] = [cost, k, l + ((h - l) * i) / BINS];
        }
      }
    }
    if (axis < 0) {
      a[node] = -from - 1;
      b[node] = count;
      continue;
    }
    let mid = from;
    for (let i = from; i < to; i++) if (c[order[i] * 3 + axis] < cutAt) {
      const t = order[i];
      order[i] = order[mid];
      order[mid++] = t;
    }
    if (mid === from || mid === to) mid = (from + to) >> 1;
    const [l, r] = [used, used + 1];
    used += 2;
    a[node] = l;
    b[node] = r;
    fit(l, from, mid);
    fit(r, mid, to);
    stack.push([l, from, mid], [r, mid, to]);
  }
  return { box, a, b, order };
}

/* ---------------------------------------------------------------- the light */

const unit = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
/** In the camera's own frame: x to the right, y up, z toward the reader. A window high on the left, a cooler sliver behind on the right. */
const LAMPS = [
  { dir: unit([-0.62, 0.72, 0.52]), cos: Math.cos(0.36), soft: Math.cos(0.26), color: [15.5, 14.2, 12.2] as V3, share: 0.42 },
  { dir: unit([0.86, 0.3, -0.42]), cos: Math.cos(0.3), soft: Math.cos(0.2), color: [6.2, 6.8, 7.6] as V3, share: 0.16 },
];
const COSINE = 1 - LAMPS[0].share - LAMPS[1].share;

self.onmessage = (e: MessageEvent<Job>) => {
  const out = trace(e.data);
  (self as unknown as Worker).postMessage(out, [out.buffer as ArrayBuffer]);
};

function trace(job: Job): Float32Array {
  const { size, spp, position: P, normal: N, uv: U, rest: R, tint: T, finish: FI, finishes, camera, ground, exposure } = job;
  const count = FI.length;
  const { box, a: na, b: nb, order } = build(P, count);

  let state = (job.seed * 2654435761) >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const srgb = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const base = finishes.map((f): V3 => [srgb(((f.color >> 16) & 255) / 255), srgb(((f.color >> 8) & 255) / 255), srgb((f.color & 255) / 255)]);
  const ribs = finishes.map((f): V3 | null => (f.rib === undefined ? null : [srgb(((f.rib >> 16) & 255) / 255), srgb(((f.rib >> 8) & 255) / 255), srgb((f.rib & 255) / 255)]));
  const lamps = LAMPS.map((l) => {
    const [x, y, z] = l.dir;
    const { right: r, up: u, forward: f } = camera;
    const d: V3 = [r[0] * x + u[0] * y - f[0] * z, r[1] * x + u[1] * y - f[1] * z, r[2] * x + u[2] * y - f[2] * z];
    const s = unit(Math.abs(d[1]) < 0.9 ? [d[2], 0, -d[0]] : [0, -d[2], d[1]]);
    const t: V3 = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    return { ...l, d, s, t, pdf: 1 / (2 * Math.PI * (1 - l.cos)) };
  });

  const L: V3 = [0, 0, 0];
  const { right: r, up: u, forward: f } = camera;
  /** @param polished 1 for light seen in something shiny, which wants more contrast than light falling on something matt */
  const sky = (dx: number, dy: number, dz: number, polished: number) => {
    const x = dx * r[0] + dy * r[1] + dz * r[2];
    const y = dx * u[0] + dy * u[1] + dz * u[2];
    const z = -(dx * f[0] + dy * f[1] + dz * f[2]);
    // A pale room, brighter above and to the left, dark at the floor.
    const h = Math.min(1, Math.max(0, y * 0.62 + 0.42));
    let v = 0.13 + 1.05 * h * h;
    v *= 1 - 0.3 * x;
    v += 0.24 * Math.max(0, z);
    if (polished > 0) {
      // Bright ceiling, dark walls and a pale window on each side: what makes metal look like metal.
      const wall = Math.min(1, Math.abs(y - 0.06) * 2.6);
      const pane = Math.max(0, 1 - Math.abs(Math.abs(x) - 0.72) * 5) * (y > -0.35 ? 1 : 0);
      const lit = (y > 0 ? 0.12 + 2.3 * wall * wall : 0.08 + 0.42 * wall) + 1.1 * pane;
      v += (lit - v) * polished;
    }
    L[0] = v * 1.0;
    L[1] = v * 0.98;
    L[2] = v * 0.94;
    for (const l of lamps) {
      const c = dx * l.d[0] + dy * l.d[1] + dz * l.d[2];
      if (c <= l.cos) continue;
      const w = Math.min(1, (c - l.cos) / (l.soft - l.cos));
      L[0] += l.color[0] * w;
      L[1] += l.color[1] * w;
      L[2] += l.color[2] * w;
    }
  };

  /* nearest hit */
  const stack = new Int32Array(96);
  let hitT = 0;
  let hitI = -1;
  let hitU = 0;
  let hitV = 0;
  const shoot = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => {
    const ix = 1 / dx;
    const iy = 1 / dy;
    const iz = 1 / dz;
    hitT = HUGE;
    hitI = -1;
    const enter = (n: number): number => {
      const q = n * 6;
      const x0 = (box[q] - ox) * ix;
      const x1 = (box[q + 3] - ox) * ix;
      const y0 = (box[q + 1] - oy) * iy;
      const y1 = (box[q + 4] - oy) * iy;
      const z0 = (box[q + 2] - oz) * iz;
      const z1 = (box[q + 5] - oz) * iz;
      const near = Math.max(x0 < x1 ? x0 : x1, y0 < y1 ? y0 : y1, z0 < z1 ? z0 : z1, 0);
      const far = Math.min(x0 < x1 ? x1 : x0, y0 < y1 ? y1 : y0, z0 < z1 ? z1 : z0, hitT);
      return near <= far ? near : HUGE;
    };
    let top = 0;
    if (enter(0) < HUGE) stack[top++] = 0;
    while (top) {
      const n = stack[--top];
      if (na[n] < 0) {
        const from = -na[n] - 1;
        for (let j = from; j < from + nb[n]; j++) {
          const i = order[j];
          const q = i * 9;
          const ax = P[q];
          const ay = P[q + 1];
          const az = P[q + 2];
          const e1x = P[q + 3] - ax;
          const e1y = P[q + 4] - ay;
          const e1z = P[q + 5] - az;
          const e2x = P[q + 6] - ax;
          const e2y = P[q + 7] - ay;
          const e2z = P[q + 8] - az;
          const px = dy * e2z - dz * e2y;
          const py = dz * e2x - dx * e2z;
          const pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-16 && det < 1e-16) continue;
          const inv = 1 / det;
          const tx = ox - ax;
          const ty = oy - ay;
          const tz = oz - az;
          const u = (tx * px + ty * py + tz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y;
          const qy = tz * e1x - tx * e1z;
          const qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t > 1e-6 && t < hitT) {
            hitT = t;
            hitI = i;
            hitU = u;
            hitV = v;
          }
        }
        continue;
      }
      const l = enter(na[n]);
      const r = enter(nb[n]);
      if (l < r) {
        if (r < HUGE) stack[top++] = nb[n];
        if (l < HUGE) stack[top++] = na[n];
      } else {
        if (l < HUGE) stack[top++] = na[n];
        if (r < HUGE) stack[top++] = nb[n];
      }
    }
  };

  /* what is there */
  const G: Grain = { r: 1, g: 1, b: 1, rough: 0, metal: 1, h: 0 };
  const S = { r: 0, g: 0, b: 0, rough: 0, metal: 0, nx: 0, ny: 0, nz: 0, gx: 0, gy: 0, gz: 0, open: false };
  let veinAt = 0;
  let ribAt = 0;
  const vein = (name: string, x: number, y: number) => {
    const v = job.veins[name];
    veinAt = ribAt = 0;
    for (let i = 0; i < v.length; i += 5) {
      const ex = v[i + 2] - v[i];
      const ey = v[i + 3] - v[i + 1];
      const t = Math.min(1, Math.max(0, ((x - v[i]) * ex + (y - v[i + 1]) * ey) / (ex * ex + ey * ey)));
      const px = x - v[i] - ex * t;
      const py = y - v[i + 1] - ey * t;
      const d = Math.sqrt(px * px + py * py);
      const w = v[i + 4] * (1 - 0.55 * t);
      const s = Math.max(0, 1 - d / w);
      if (s > veinAt) veinAt = s;
      if (i === 0) ribAt = s;
    }
  };

  const relief = (kind: GrainKind, f: Finish, deep: number, x: number, y: number, z: number, u: number, v: number): number => {
    grain(kind, x, y, z, u, v, G);
    if (!f.veins) return G.h;
    vein(f.veins, u, v);
    return G.h - veinAt * 0.00055 * deep;
  };

  const shade = (dx: number, dy: number, dz: number, fine: boolean) => {
    const i = hitI;
    const f = finishes[FI[i]];
    const u = hitU;
    const v = hitV;
    const w = 1 - u - v;
    const q = i * 9;
    const ax = P[q + 3] - P[q];
    const ay = P[q + 4] - P[q + 1];
    const az = P[q + 5] - P[q + 2];
    const bx = P[q + 6] - P[q];
    const by = P[q + 7] - P[q + 1];
    const bz = P[q + 8] - P[q + 2];
    let gx = ay * bz - az * by;
    let gy = az * bx - ax * bz;
    let gz = ax * by - ay * bx;
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    const turn = gx * dx + gy * dy + gz * dz > 0 ? -gl : gl;
    gx /= turn;
    gy /= turn;
    gz /= turn;
    let nx = N[q] * w + N[q + 3] * u + N[q + 6] * v;
    let ny = N[q + 1] * w + N[q + 4] * u + N[q + 7] * v;
    let nz = N[q + 2] * w + N[q + 5] * u + N[q + 8] * v;
    let nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    if (nx * gx + ny * gy + nz * gz < 0) nl = -nl;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const m2 = i * 6;
    const tu = U[m2] * w + U[m2 + 2] * u + U[m2 + 4] * v;
    const tv = U[m2 + 1] * w + U[m2 + 3] * u + U[m2 + 5] * v;
    const rx = R[q] * w + R[q + 3] * u + R[q + 6] * v;
    const ry = R[q + 1] * w + R[q + 4] * u + R[q + 7] * v;
    const rz = R[q + 2] * w + R[q + 5] * u + R[q + 8] * v;
    const kind = f.grain ?? 'plain';
    grain(kind, rx, ry, rz, tu, tv, G);
    const c = base[FI[i]];
    S.r = c[0] * G.r * (T[q] * w + T[q + 3] * u + T[q + 6] * v);
    S.g = c[1] * G.g * (T[q + 1] * w + T[q + 4] * u + T[q + 7] * v);
    S.b = c[2] * G.b * (T[q + 2] * w + T[q + 5] * u + T[q + 8] * v);
    S.rough = f.rough + G.rough;
    S.metal = (f.metal ?? 0) * G.metal;
    S.open = false;
    let height = G.h;
    if (f.print) {
      const s = job.sheets[f.print];
      const x = Math.min(s.w - 1, Math.max(0, Math.floor(tu * s.w)));
      const y = Math.min(s.h - 1, Math.max(0, Math.floor((1 - tv) * s.h)));
      const o = (y * s.w + x) * 4;
      const ink = s.data[o + 3] / 255;
      S.r *= 1 - ink + ink * srgb(s.data[o] / 255);
      S.g *= 1 - ink + ink * srgb(s.data[o + 1] / 255);
      S.b *= 1 - ink + ink * srgb(s.data[o + 2] / 255);
    }
    if (f.through === 'net') {
      // Coarser than life, or it would only be a haze.
      const [a, b] = [tu * 210, tv * 210];
      const d = Math.min(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b)));
      S.open = d > 0.2;
    }
    const deep = f.deep ?? 1;
    if (f.veins) {
      vein(f.veins, tu, tv);
      const pale = veinAt * 0.42 * Math.min(1.3, deep);
      S.r += (S.r * 1.5 + 0.1 - S.r) * pale;
      S.g += (S.g * 1.36 + 0.09 - S.g) * pale;
      S.b += (S.b * 1.3 + 0.045 - S.b) * pale;
      const rib = ribs[FI[i]];
      if (rib && ribAt > 0) {
        const m = Math.min(1, ribAt * 2);
        S.r += (rib[0] - S.r) * m;
        S.g += (rib[1] - S.g) * m;
        S.b += (rib[2] - S.b) * m;
      }
    }
    // Relief, from how the height changes a hair's breadth along two edges.
    if (fine && (G.h !== 0 || f.veins || kind === 'wood')) {
      const eps = camera.span * 0.0016;
      const l1 = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      const l2 = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
      const s1 = eps / l1;
      const s2 = eps / l2;
      if (f.veins) height -= veinAt * 0.00055 * deep;
      const h1 = relief(kind, f, deep, rx + (R[q + 3] - R[q]) * s1, ry + (R[q + 4] - R[q + 1]) * s1, rz + (R[q + 5] - R[q + 2]) * s1, tu + (U[m2 + 2] - U[m2]) * s1, tv + (U[m2 + 3] - U[m2 + 1]) * s1);
      const h2 = relief(kind, f, deep, rx + (R[q + 6] - R[q]) * s2, ry + (R[q + 7] - R[q + 1]) * s2, rz + (R[q + 8] - R[q + 2]) * s2, tu + (U[m2 + 4] - U[m2]) * s2, tv + (U[m2 + 5] - U[m2 + 1]) * s2);
      const d1 = (h1 - height) / eps;
      const d2 = (h2 - height) / eps;
      // Solve for the slope within the plane of the triangle.
      const ux = ax / l1;
      const uy = ay / l1;
      const uz = az / l1;
      const vx = bx / l2;
      const vy = by / l2;
      const vz = bz / l2;
      const uvDot = ux * vx + uy * vy + uz * vz;
      const den = 1 - uvDot * uvDot;
      if (den > 1e-4) {
        const p = (d1 - d2 * uvDot) / den;
        const s = (d2 - d1 * uvDot) / den;
        const lim = 1.4;
        const m = Math.min(1, lim / (Math.hypot(p, s) + 1e-9));
        nx -= (ux * p + vx * s) * m;
        ny -= (uy * p + vy * s) * m;
        nz -= (uz * p + vz * s) * m;
        const k = Math.hypot(nx, ny, nz);
        nx /= k;
        ny /= k;
        nz /= k;
      }
    }
    // A bent normal must still face the eye.
    const facing = -(nx * dx + ny * dy + nz * dz);
    if (facing < 0.02) {
      nx -= dx * (0.02 - facing);
      ny -= dy * (0.02 - facing);
      nz -= dz * (0.02 - facing);
      const k = Math.hypot(nx, ny, nz);
      nx /= k;
      ny /= k;
      nz /= k;
    }
    S.nx = nx;
    S.ny = ny;
    S.nz = nz;
    S.gx = gx;
    S.gy = gy;
    S.gz = gz;
    S.rough = Math.min(1, Math.max(0.03, S.rough));
    S.metal = Math.min(1, Math.max(0, S.metal));
  };

  /* directions */
  const D: V3 = [0, 0, 0];
  /** Picks a direction over a surface: toward a lamp, or spread as a matt surface spreads it. Returns the weight for a white surface, or 0. */
  const scatter = (nx: number, ny: number, nz: number): number => {
    const pick = rand();
    const a = rand();
    const b = rand();
    const lamp = pick < LAMPS[0].share ? lamps[0] : pick < LAMPS[0].share + LAMPS[1].share ? lamps[1] : null;
    if (lamp) {
      const c = 1 - a * (1 - lamp.cos);
      const s = Math.sqrt(1 - c * c);
      const x = Math.cos(b * 6.28318) * s;
      const y = Math.sin(b * 6.28318) * s;
      D[0] = lamp.d[0] * c + lamp.s[0] * x + lamp.t[0] * y;
      D[1] = lamp.d[1] * c + lamp.s[1] * x + lamp.t[1] * y;
      D[2] = lamp.d[2] * c + lamp.s[2] * x + lamp.t[2] * y;
    } else {
      const s = Math.sqrt(a);
      const c = Math.sqrt(1 - a);
      const t = Math.abs(nx) > 0.8;
      let ux = t ? -nz : 0;
      let uy = t ? 0 : nz;
      let uz = t ? nx : -ny;
      const l = Math.sqrt(ux * ux + uy * uy + uz * uz);
      ux /= l;
      uy /= l;
      uz /= l;
      const vx = ny * uz - nz * uy;
      const vy = nz * ux - nx * uz;
      const vz = nx * uy - ny * ux;
      const x = Math.cos(b * 6.28318) * s;
      const y = Math.sin(b * 6.28318) * s;
      D[0] = ux * x + vx * y + nx * c;
      D[1] = uy * x + vy * y + ny * c;
      D[2] = uz * x + vz * y + nz * c;
    }
    const cos = D[0] * nx + D[1] * ny + D[2] * nz;
    if (cos <= 0) return 0;
    let pdf = (COSINE * cos) / Math.PI;
    for (const l of lamps) if (D[0] * l.d[0] + D[1] * l.d[1] + D[2] * l.d[2] > l.cos) pdf += l.share * l.pdf;
    return cos / Math.PI / pdf;
  };

  /** Share of light along D that reaches a spot on the table: clear things and netting let most of it by. */
  const clear = (x: number, y: number, z: number): number => {
    let share = 1;
    for (let layer = 0; layer < 6; layer++) {
      shoot(x, y, z, D[0], D[1], D[2]);
      if (hitI < 0) return share;
      const through = finishes[FI[hitI]].through;
      if (through === 'net') share *= 0.72;
      else if (through === 'plate' || through === 'lens') share *= 0.93;
      else return 0;
      x += D[0] * hitT * 1.00001 + D[0] * 1e-6;
      y += D[1] * hitT * 1.00001 + D[1] * 1e-6;
      z += D[2] * hitT * 1.00001 + D[2] * 1e-6;
    }
    return share;
  };

  const out = new Float32Array(size * size * 7);
  const few = Math.max(3, Math.ceil(spp / 4));
  const { eye, x0, y0, span } = camera;
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const o = (py * size + px) * 7;
    for (let s = 0; s < spp; s++) {
      // Bare table needs few looks: its shadow is smoothed afterwards.
      if (s >= few && out[o + 3] === 0) break;
      out[o + 6]++;
      const sx = x0 + ((px + rand()) / size) * span;
      const sy = y0 - ((py + rand()) / size) * span;
      let [dx, dy, dz] = unit([f[0] + r[0] * sx + u[0] * sy, f[1] + r[1] * sx + u[1] * sy, f[2] + r[2] * sx + u[2] * sy]);
      let [ox, oy, oz] = eye;
      let [tr, tg, tb] = [1, 1, 1];
      let [lr, lg, lb] = [0, 0, 0];
      /** Still looking straight from the eye, perhaps through something clear. */
      let direct = true;
      let cover = 1;
      let bounces = 0;
      let polished = 0;
      for (let step = 0; step < 14; step++) {
        shoot(ox, oy, oz, dx, dy, dz);
        let gt = HUGE;
        if (ground) {
          const d = dx * ground.normal[0] + dy * ground.normal[1] + dz * ground.normal[2];
          if (d < -1e-6) {
            const t = ((ground.point[0] - ox) * ground.normal[0] + (ground.point[1] - oy) * ground.normal[1] + (ground.point[2] - oz) * ground.normal[2]) / d;
            if (t > 1e-5) gt = t;
          }
        }
        if (gt < hitT) {
          const g = ground!;
          ox += dx * gt;
          oy += dy * gt;
          oz += dz * gt;
          const [nx, ny, nz] = g.normal;
          if (direct) {
            cover = 1 - (tr + tg + tb) / 3;
            // How much of the light that would reach this spot is stopped.
            const w = scatter(nx, ny, nz);
            if (w > 0) {
              sky(D[0], D[1], D[2], 0);
              const lum = (L[0] + L[1] + L[2]) * w * (1 - cover);
              const far = Math.hypot(ox - g.centre[0], oy - g.centre[1], oz - g.centre[2]);
              const fade = 1 - Math.min(1, Math.max(0, (far - g.fade[0]) / (g.fade[1] - g.fade[0])));
              out[o + 4] += lum * fade * (1 - clear(ox, oy, oz));
              out[o + 5] += lum;
            }
            break;
          }
          const w = scatter(nx, ny, nz) * 0.3;
          if (!w || ++bounces > 4) break;
          tr *= w;
          tg *= w * 0.97;
          tb *= w * 0.92;
          dx = D[0];
          dy = D[1];
          dz = D[2];
          polished = 0;
          continue;
        }
        if (hitI < 0) {
          if (direct) cover = 1 - (tr + tg + tb) / 3;
          else {
            sky(dx, dy, dz, polished);
            // One bright glint in a thousand would leave a speck.
            const cap = bounces > 1 ? 4 : 40;
            lr += Math.min(cap, tr * L[0]);
            lg += Math.min(cap, tg * L[1]);
            lb += Math.min(cap, tb * L[2]);
          }
          break;
        }
        const f = finishes[FI[hitI]];
        const t = hitT;
        shade(dx, dy, dz, bounces < 2);
        ox += dx * t;
        oy += dy * t;
        oz += dz * t;
        const off = Math.max(1e-6, t * 2e-6);
        if (f.glow) {
          lr += tr * S.r * f.glow;
          lg += tg * S.g * f.glow;
          lb += tb * S.b * f.glow;
          if (f.glow > 1) break;
        }
        const { nx, ny, nz, gx, gy, gz } = S;
        const cos = Math.min(1, -(nx * dx + ny * dy + nz * dz));
        if (S.open) {
          ox += dx * off * 4;
          oy += dy * off * 4;
          oz += dz * off * 4;
          continue;
        }
        if (f.through === 'plate' || f.through === 'lens') {
          const q = hitI * 9;
          const inside = (P[q + 3] - P[q]) * 0 + (N[q] * dx + N[q + 1] * dy + N[q + 2] * dz) > 0;
          const fr = 0.04 + 0.96 * (1 - cos) ** 5;
          // Anything printed on a plate hides what is behind it.
          const ink = Math.max(f.haze ?? 0, f.through === 'plate' && f.print ? printAlpha(f.print, hitI) : 0);
          if (rand() < fr && !inside) {
            direct = false;
            polished = 1;
            dx += 2 * cos * nx;
            dy += 2 * cos * ny;
            dz += 2 * cos * nz;
            ox += gx * off;
            oy += gy * off;
            oz += gz * off;
            if (++bounces > 5) break;
            continue;
          }
          if (ink <= rand()) {
            if (f.through === 'lens') {
              const eta = inside ? 1.52 : 1 / 1.52;
              const k = 1 - eta * eta * (1 - cos * cos);
              if (k > 0) {
                const m = eta * cos - Math.sqrt(k);
                dx = dx * eta + nx * m;
                dy = dy * eta + ny * m;
                dz = dz * eta + nz * m;
              } else {
                dx += 2 * cos * nx;
                dy += 2 * cos * ny;
                dz += 2 * cos * nz;
                ox += gx * off;
                oy += gy * off;
                oz += gz * off;
                if (++bounces > 5) break;
                continue;
              }
            }
            const k = 1 - (f.alpha ?? 0.1) * 0.5;
            tr *= k * Math.min(1, base[FI[hitI]][0]);
            tg *= k * Math.min(1, base[FI[hitI]][1]);
            tb *= k * Math.min(1, base[FI[hitI]][2]);
            ox -= gx * off;
            oy -= gy * off;
            oz -= gz * off;
            continue;
          }
        }
        direct = false;
        if (++bounces > 5) break;
        const f0 = [0.04 + (S.r - 0.04) * S.metal, 0.04 + (S.g - 0.04) * S.metal, 0.04 + (S.b - 0.04) * S.metal];
        const grazing = (1 - Math.max(0, cos)) ** 5;
        const damp = Math.max(0, 1 - S.rough);
        const fr = f0.map((v) => v + Math.max(0, Math.max(damp, v) - v) * grazing);
        const mean = (fr[0] + fr[1] + fr[2]) / 3;
        const matt = ((S.r + S.g + S.b) / 3) * (1 - S.metal);
        const p = Math.min(0.95, Math.max(0.08, mean / (mean + matt + 1e-6)));
        if (rand() < p) {
          const al = S.rough * S.rough;
          const [r1, r2] = [rand(), rand()];
          const ct = Math.sqrt((1 - r1) / (1 + (al * al - 1) * r1));
          const st = Math.sqrt(Math.max(0, 1 - ct * ct));
          let [ux, uy, uz] = Math.abs(nx) > 0.8 ? [-nz, 0, nx] : [0, nz, -ny];
          const l = Math.hypot(ux, uy, uz);
          ux /= l;
          uy /= l;
          uz /= l;
          const [vx, vy, vz] = [ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux];
          const [x, y] = [Math.cos(r2 * 6.28318) * st, Math.sin(r2 * 6.28318) * st];
          const [hx, hy, hz] = [ux * x + vx * y + nx * ct, uy * x + vy * y + ny * ct, uz * x + vz * y + nz * ct];
          const vh = -(dx * hx + dy * hy + dz * hz);
          if (vh <= 0) break;
          const [wx, wy, wz] = [dx + 2 * vh * hx, dy + 2 * vh * hy, dz + 2 * vh * hz];
          const nw = wx * nx + wy * ny + wz * nz;
          if (nw <= 0) break;
          const g1 = (c: number) => (2 * c) / (c + Math.sqrt(al * al + (1 - al * al) * c * c));
          const w = (g1(nw) * g1(Math.max(0.02, cos)) * vh) / (Math.max(0.02, cos) * ct) / p;
          const gz5 = (1 - vh) ** 5;
          tr *= Math.min(4, w * (f0[0] + (1 - f0[0]) * gz5 * damp));
          tg *= Math.min(4, w * (f0[1] + (1 - f0[1]) * gz5 * damp));
          tb *= Math.min(4, w * (f0[2] + (1 - f0[2]) * gz5 * damp));
          dx = wx;
          dy = wy;
          dz = wz;
          polished = Math.min(1, Math.max(0, 1.5 - S.rough * 3));
          ox += gx * off;
          oy += gy * off;
          oz += gz * off;
          continue;
        }
        // Light comes through leaves and petals, and turns yellower as it does.
        const thin = f.through === 'thin' && rand() < 0.36;
        const w = (thin ? scatter(-nx, -ny, -nz) : scatter(nx, ny, nz)) / (1 - p);
        if (!w) break;
        tr *= w * S.r * (1 - S.metal) * (thin ? 1.25 : 1);
        tg *= w * S.g * (1 - S.metal) * (thin ? 1.18 : 1);
        tb *= w * S.b * (1 - S.metal) * (thin ? 0.7 : 1);
        dx = D[0];
        dy = D[1];
        dz = D[2];
        polished = 0;
        const side = thin ? -off : off;
        ox += gx * side;
        oy += gy * side;
        oz += gz * side;
        if (bounces > 2) {
          const live = Math.max(tr, tg, tb);
          if (live < 0.3) {
            if (rand() > live / 0.3) break;
            tr *= 0.3 / live;
            tg *= 0.3 / live;
            tb *= 0.3 / live;
          }
        }
      }
      out[o] += lr * exposure;
      out[o + 1] += lg * exposure;
      out[o + 2] += lb * exposure;
      out[o + 3] += cover;
    }
  }
  return out;

  function printAlpha(name: string, i: number): number {
    const s = job.sheets[name];
    const w = 1 - hitU - hitV;
    const u = U[i * 6] * w + U[i * 6 + 2] * hitU + U[i * 6 + 4] * hitV;
    const v = U[i * 6 + 1] * w + U[i * 6 + 3] * hitU + U[i * 6 + 5] * hitV;
    const x = Math.min(s.w - 1, Math.max(0, Math.floor(u * s.w)));
    const y = Math.min(s.h - 1, Math.max(0, Math.floor((1 - v) * s.h)));
    return s.data[(y * s.w + x) * 4 + 3] / 255;
  }
}
