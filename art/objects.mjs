// Objects laid on a surface one by one: leaves, needles, twigs, cones, stones, blades. Each has its own height,
// so later ones really lie on top of earlier ones and the finishing pass can derive relief and occlusion.
import { clamp, fbm, hash, hex, lerp, noise, rng, set, shade, step, tint } from './lib.mjs';

/** Lays shapes on a Surface. Positions are pixels; shapes work in millimetres in their own rotated frame. */
export class Painter {
  constructor(surface, wrap = true) {
    this.S = surface;
    this.wrap = wrap;
    this.o = { h: 0, c: [0, 0, 0], rough: 0.9, a: 1 };
  }

  /** Mean surface height under a disc. */
  baseAt(x, y, radius) {
    const { S } = this;
    const at = (px, py) => {
      const X = ((Math.floor(px) % S.w) + S.w) % S.w;
      const Y = ((Math.floor(py) % S.h) + S.h) % S.h;
      return S.H[Y * S.w + X];
    };
    let sum = at(x, y);
    for (let k = 0; k < 8; k++) sum += at(x + Math.cos(k * 0.785) * radius * (k % 2 ? 1 : 0.5), y + Math.sin(k * 0.785) * radius * (k % 2 ? 1 : 0.5));
    return sum / 9;
  }

  /**
   * `shape(lx, ly, o)` returns the signed distance to its edge in mm (positive inside) and fills height, colour
   * and roughness. `cling` mixes the object's flat base with the ground beneath; `contact` darkens what it lies on.
   */
  stamp(x, y, reach, rot, shape, { lift = 0, cling = 0.35, contact = 0.4, spread = 3, base, onTop = true, box } = {}) {
    const { S, o, wrap } = this;
    const mm = S.mm;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    // Bounding box of the rotated frame rectangle [x0, x1] x [y0, y1], or of a disc.
    const [bx0, bx1, by0, by1] = box ?? [-reach, reach, -reach, reach];
    let minX = 1e9;
    let maxX = -1e9;
    let minY = 1e9;
    let maxY = -1e9;
    for (const [px, py] of [[bx0, by0], [bx1, by0], [bx0, by1], [bx1, by1]]) {
      const qx = px * cs - py * sn;
      const qy = px * sn + py * cs;
      minX = Math.min(minX, qx);
      maxX = Math.max(maxX, qx);
      minY = Math.min(minY, qy);
      maxY = Math.max(maxY, qy);
    }
    const pad = contact ? spread : mm;
    const flat = base ?? this.baseAt(x, y, (reach * 0.5) / mm);
    const x0 = Math.floor(x + (minX - pad) / mm);
    const x1 = Math.ceil(x + (maxX + pad) / mm);
    const y0 = Math.floor(y + (minY - pad) / mm);
    const y1 = Math.ceil(y + (maxY + pad) / mm);
    for (let py = y0; py <= y1; py++) {
      if (!wrap && (py < 0 || py >= S.h)) continue;
      const row = (((py % S.h) + S.h) % S.h) * S.w;
      for (let px = x0; px <= x1; px++) {
        if (!wrap && (px < 0 || px >= S.w)) continue;
        const dx = (px + 0.5 - x) * mm;
        const dy = (py + 0.5 - y) * mm;
        const d = shape(dx * cs + dy * sn, -dx * sn + dy * cs, o);
        const cov = clamp(d / mm + 0.5) * o.a;
        const at = row + (((px % S.w) + S.w) % S.w);
        if (cov <= 0) {
          if (contact && d > -spread) {
            const k = 1 - contact * (1 + d / spread) ** 2;
            S.R[at] *= k;
            S.G[at] *= k;
            S.B[at] *= k;
          }
          continue;
        }
        const h = lerp(flat, S.H[at], cling) + lift + o.h;
        if (!onTop && h < S.H[at]) continue;
        S.H[at] = lerp(S.H[at], h, cov);
        S.R[at] = lerp(S.R[at], o.c[0], cov);
        S.G[at] = lerp(S.G[at], o.c[1], cov);
        S.B[at] = lerp(S.B[at], o.c[2], cov);
        S.rough[at] = lerp(S.rough[at], o.rough, cov);
        if (S.A) S.A[at] = Math.max(S.A[at], cov);
      }
    }
  }
}

// ---------------------------------------------------------------- leaves

/** Right half of each outline, petiole joint at (0,0), tip at (0,1); `veins` are main veins [x0,y0,x1,y1,width]. */
const MAPLE = {
  sugar_maple: {
    half: [[0, 0.03], [0.07, -0.03], [0.17, -0.035], [0.26, -0.02], [0.35, -0.03], [0.32, 0.05], [0.34, 0.1], [0.29, 0.15], [0.3, 0.19], [0.39, 0.22], [0.5, 0.24], [0.49, 0.31], [0.55, 0.37], [0.66, 0.45], [0.53, 0.46], [0.47, 0.48], [0.44, 0.55], [0.36, 0.5], [0.27, 0.45], [0.19, 0.43], [0.16, 0.47], [0.17, 0.55], [0.2, 0.62], [0.3, 0.71], [0.2, 0.71], [0.14, 0.75], [0.09, 0.84], [0.05, 0.92], [0, 1.01]],
    veins: [[0, 0, 0, 0.98, 1], [0, 0, 0.62, 0.44, 0.9], [0, 0, 0.33, -0.02, 0.6], [0, 0.42, 0.26, 0.69, 0.5], [0.3, 0.21, 0.46, 0.25, 0.45], [0.36, 0.26, 0.43, 0.52, 0.45], [0, 0.26, 0.15, 0.42, 0.35], [0, 0.6, 0.13, 0.74, 0.35], [0, 0.74, 0.07, 0.86, 0.3]],
  },
  red_maple: {
    half: [[0, 0.02], [0.1, 0.0], [0.2, 0.03], [0.26, 0.06], [0.31, 0.03], [0.32, 0.1], [0.37, 0.12], [0.35, 0.17], [0.31, 0.24], [0.36, 0.28], [0.42, 0.28], [0.43, 0.34], [0.49, 0.37], [0.48, 0.43], [0.56, 0.52], [0.47, 0.52], [0.42, 0.57], [0.36, 0.55], [0.3, 0.56], [0.24, 0.53], [0.17, 0.52], [0.19, 0.58], [0.24, 0.61], [0.22, 0.66], [0.26, 0.71], [0.19, 0.74], [0.19, 0.8], [0.12, 0.83], [0.1, 0.9], [0.05, 0.93], [0, 1.02]],
    veins: [[0, 0, 0, 0.98, 1], [0, 0, 0.53, 0.5, 0.9], [0, 0, 0.3, 0.05, 0.5], [0, 0.4, 0.23, 0.68, 0.5], [0.2, 0.19, 0.4, 0.3, 0.4], [0.28, 0.27, 0.36, 0.52, 0.4], [0, 0.6, 0.15, 0.8, 0.35], [0, 0.24, 0.14, 0.45, 0.35]],
  },
};
const saw = (x) => x - Math.floor(x);
const bow = (t, p) => Math.sin(Math.PI * t ** p);

/** Pinnate leaves: half width at t along the midrib, and secondary veins. */
const PINNATE = {
  beech: { w: (t) => 0.25 * bow(t, 0.88) ** 0.85 + 0.014 * saw(t * 13 + 0.1) ** 3 * bow(t, 0.9), veins: 12, rise: 0.09, straight: true },
  birch: { w: (t) => 0.31 * bow(t, 0.72) ** 0.95 * (1.05 - 0.28 * t) + (0.026 * saw(t * 9) ** 2 + 0.012 * saw(t * 34) ** 2) * bow(t, 0.8), veins: 9, rise: 0.12 },
  elm: { w: (t) => 0.27 * bow(t, 0.8) ** 0.9 + (0.024 * saw(t * 14) ** 2 + 0.01 * saw(t * 40) ** 2) * bow(t, 0.8), veins: 13, rise: 0.12, skew: 0.07, straight: true },
  chestnut: { w: (t) => 0.135 * bow(t, 0.95) ** 0.75 + 0.032 * saw(t * 15 + 0.2) ** 3.5 * bow(t, 0.9) ** 0.5, veins: 15, rise: 0.05, straight: true },
  aspen: { w: (t) => 0.46 * bow(t, 0.62) ** 0.75 * (1 - 0.18 * t) + 0.012 * Math.sin(t * 90) * bow(t, 0.8), veins: 5, rise: 0.2 },
};

function redOakHalf(r) {
  // Four or five lobes a side, each spreading into two or three bristle-tipped points.
  const pts = [[0, 0], [0.012, 0.05]];
  const lobes = [[0.17, 0.13, 0.17], [0.34, 0.25, 0.31], [0.52, 0.37, 0.47], [0.7, 0.33, 0.66], [0.86, 0.19, 0.86]];
  for (const [y, w, root] of lobes) {
    const j = r.bell() * 0.02;
    const k = w * r.range(0.9, 1.1);
    pts.push([0.09 + w * 0.12, root - 0.07 + j]);
    pts.push([k * 0.62, y - 0.05 + j]);
    if (w > 0.2) pts.push([k * 0.8, y - 0.045 + j], [k * 0.78, y - 0.01 + j]);
    pts.push([k * 1.06, y + 0.055 + j]);
    pts.push([k * 0.74, y + 0.05 + j]);
    if (w > 0.3) pts.push([k * 0.72, y + 0.105 + j], [k * 0.52, y + 0.06 + j]);
    pts.push([0.09 + w * 0.12, y + 0.05 + j]);
  }
  pts.push([0.06, 0.93], [0.055, 0.965], [0.025, 0.96], [0, 1.02]);
  return pts.map(([x, y], i) => [x, i && pts[i - 1][1] > y + 0.1 ? pts[i - 1][1] : y]);
}

function whiteOakHalf(r) {
  const pts = [[0, 0], [0.012, 0.06], [0.03, 0.12]];
  for (const [y, w, bay] of [[0.24, 0.13, 0.05], [0.42, 0.25, 0.065], [0.62, 0.35, 0.09], [0.81, 0.25, 0.1]]) {
    const j = r.bell() * 0.015;
    const k = w * r.range(0.92, 1.08);
    const rise = w * 0.24;
    pts.push([bay, y - 0.085 + j], [bay + (k - bay) * 0.55, y - 0.055 + rise * 0.5 + j], [k * 0.97, y - 0.03 + rise + j], [k * 1.04, y + 0.012 + rise + j]);
    pts.push([k * 0.93, y + 0.045 + rise + j], [bay + (k - bay) * 0.5, y + 0.035 + rise * 0.5 + j], [bay + 0.012, y + 0.05 + j]);
  }
  pts.push([0.1, 0.925], [0.12, 0.965], [0.085, 1.0], [0.035, 1.0], [0, 1.02]);
  let out = pts;
  for (let k = 0; k < 2; k++) {
    out = [out[0], ...out.slice(0, -1).flatMap(([ax, ay], i) => {
      const [bx, by] = out[i + 1];
      return [[lerp(ax, bx, 0.25), lerp(ay, by, 0.25)], [lerp(ax, bx, 0.75), lerp(ay, by, 0.75)]];
    }), out[out.length - 1]];
  }
  return out;
}

export const LEAVES = ['sugar_maple', 'red_maple', 'beech', 'birch', 'red_oak', 'white_oak', 'elm', 'chestnut', 'aspen'];
const GX = 0.72;
const GY0 = -0.42;
const GY1 = 1.06;

/** Signed distance and vein maps of one leaf, in units of its length. Every seed varies the outline. */
export function leafSprite(kind, seed, res = 200) {
  const r = rng(seed * 97 + kind.length * 13 + kind.charCodeAt(0));
  let right;
  let left;
  const veins = [];
  const jitter = (pts, amp) => pts.map(([x, y], i) => (i === 0 || i === pts.length - 1 ? [x, y] : [Math.max(0.004, x * (1 + r.bell() * amp)), y + r.bell() * amp * 0.12]));
  if (MAPLE[kind]) {
    const m = MAPLE[kind];
    right = jitter(m.half, 0.09);
    left = jitter(m.half, 0.09);
    for (const v of m.veins) {
      veins.push(v);
      if (v[2]) veins.push([-v[0], v[1], -v[2], v[3], v[4]]);
    }
  } else if (kind === 'red_oak') {
    right = redOakHalf(r);
    left = redOakHalf(r).map(([x, y]) => [x, clamp(y + 0.02, 0, 1.02)]);
    veins.push([0, 0, 0, 0.98, 1]);
    for (const [y, w] of [[0.22, 0.12], [0.39, 0.24], [0.57, 0.36], [0.75, 0.32], [0.9, 0.18]]) {
      veins.push([0, y - 0.1 - w * 0.12, w, y, 0.55], [0, y - 0.08 - w * 0.12, -w, y + 0.02, 0.55]);
    }
  } else if (kind === 'white_oak') {
    right = whiteOakHalf(r);
    left = whiteOakHalf(r).map(([x, y]) => [x, clamp(y + 0.015, 0, 1.02)]);
    veins.push([0, 0, 0, 0.98, 1]);
    for (const [y, w] of [[0.24, 0.12], [0.42, 0.24], [0.62, 0.34], [0.81, 0.24]]) {
      const end = y + w * 0.24 - 0.01;
      veins.push([0, y - 0.05 - w * 0.2, w, end, 0.55], [0, y - 0.035 - w * 0.2, -w, end + 0.015, 0.55]);
    }
  } else {
    const p = PINNATE[kind];
    const n = 120;
    const half = (skew) => Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const at = clamp((t - skew) / (1 - skew));
      const x = Math.max(0, p.w(at));
      return [x * (1 + noise(t * 4, 0.5, 64, 4, seed + (skew ? 5 : 9)) * 0.1), t + x * (p.sweep ?? 0) * (1 - t)];
    });
    right = half(p.skew ?? 0);
    left = half(0);
    veins.push([0, 0, 0, 0.98, 1]);
    for (let k = 1; k <= p.veins; k++) {
      const t = p.at ? p.at(k - 0.45) - p.rise : k / (p.veins + 1.4) - 0.02;
      const end = Math.min(0.97, t + p.rise * (p.straight ? 1 : 1.15));
      if (t < 0.02) continue;
      for (const side of [1, -1]) veins.push([0, t, side * p.w(end) * 0.97, end + (side < 0 ? 0.015 : 0), 0.5]);
    }
  }
  const poly = [...right, ...left.map(([x, y]) => [-x, y]).reverse()];
  const h = Math.round((res * (GY1 - GY0)) / (2 * GX));
  const sd = new Float32Array(res * h);
  const vein = new Float32Array(res * h);
  const fold = new Float32Array(res * h);
  const stalk = MAPLE[kind] || kind === 'aspen' ? 0.4 : kind === 'birch' ? 0.18 : 0.08;
  const bend = r.bell() * 0.12;
  const seg = (px, py, ax, ay, bx, by) => {
    const vx = bx - ax;
    const vy = by - ay;
    const t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1));
    return [Math.hypot(px - ax - vx * t, py - ay - vy * t), t];
  };
  for (let j = 0; j < h; j++) {
    const y = GY0 + ((j + 0.5) / h) * (GY1 - GY0);
    for (let i = 0; i < res; i++) {
      const x = -GX + ((i + 0.5) / res) * 2 * GX;
      let best = 9;
      let inside = false;
      for (let k = 0, q = poly.length - 1; k < poly.length; q = k++) {
        const [ax, ay] = poly[k];
        const [bx, by] = poly[q];
        best = Math.min(best, seg(x, y, ax, ay, bx, by)[0]);
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
      let d = inside ? best : -best;
      const s = seg(x - bend * (y < 0 ? (y / stalk) ** 2 * stalk : 0), y, 0, 0.02, 0, -stalk);
      d = Math.max(d, 0.009 + (s[1] > 0.93 ? 0.006 : 0) - s[0]);
      sd[j * res + i] = d;
      let v = 0;
      let f = 0;
      for (const [ax, ay, bx, by, w] of veins) {
        const [dist, t] = seg(x, y, ax, ay, bx, by);
        const wide = 0.0075 * w * (1 - t * 0.6);
        v = Math.max(v, (0.35 + 0.65 * w) * Math.exp(-((dist / wide) ** 2)));
        f = Math.max(f, Math.exp(-dist / 0.022));
      }
      vein[j * res + i] = v;
      fold[j * res + i] = f;
    }
  }
  return { kind, res, h, sd, vein, fold };
}

const leafAt = (sp, map, x, y) => {
  const fx = ((x + GX) / (2 * GX)) * sp.res - 0.5;
  const fy = ((y - GY0) / (GY1 - GY0)) * sp.h - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= sp.res - 1 || j >= sp.h - 1) return map === sp.sd ? -0.2 : 0;
  const u = fx - i;
  const v = fy - j;
  const k = j * sp.res + i;
  return (map[k] * (1 - u) + map[k + 1] * u) * (1 - v) + (map[k + sp.res] * (1 - u) + map[k + sp.res + 1] * u) * v;
};

/**
 * One fallen leaf. `len` in mm from joint to tip. `age` 0 fresh to 1 half rotted: darker, spotted, holed.
 * `under` shows the pale underside with raised veins; `fold` closes one side over the midrib.
 */
export function leaf(P, sp, x, y, len, rot, { color, age = 0.3, curl = 1, under = false, fold = 0, seed = 1, lift = 0.5, contact = 0.45, cling = 0.45 }) {
  const c = hex(color);
  if (under) tint(c, hex('#b3a48a'), 0.4);
  tint(c, hex('#4d3b2b'), age * 0.62);
  const spot = hex('#3f2e20');
  const bendU = (hash(seed, 1, 9) - 0.5) * 2;
  const bendV = (hash(seed, 2, 9) - 0.5) * 2;
  const cup = (hash(seed, 3, 9) < 0.5 ? -1 : 1) * curl;
  const squeeze = 1 + 0.32 * curl * hash(seed, 4, 9);
  const holes = age > 0.35 ? 0.62 - age * 0.32 : 9;
  const rough = under ? 0.92 : lerp(0.68, 0.9, age);
  const s2 = seed % 9973;
  const box = [-GX * len, GX * len, GY0 * len, GY1 * len];
  // The leaf's frame has +y toward the tip; its middle sits at the stamp position.
  const mid = 0.45 * len;
  P.stamp(x, y, len * 0.6, rot, (lx, ly, o) => {
    let X = (lx / len) * squeeze;
    const Y = (ly + mid) / len;
    let flap = 0;
    if (fold) {
      const side = fold * X;
      if (side > 0.03 + 0.03 * Math.sin(Y * 5)) return -0.2 * len;
      if (side > -0.24) flap = 1;
      X += X * 0.05;
    }
    let d = leafAt(sp, sp.sd, X, Y);
    if (d < -0.06) return d * len;
    const n1 = noise(X * 6 + 50, Y * 6 + 50, 256, 256, s2);
    const n2 = noise(X * 17 + 80, Y * 17 + 80, 256, 256, s2 + 1);
    if (age > 0.35) {
      const rot2 = n1 * 0.7 + n2 * 0.5;
      if (rot2 > holes && Y > 0.02) d = Math.min(d, (holes - rot2) * 0.12);
      if (age > 0.6) d -= Math.max(0, n2 + 0.1) * 0.03 * step(0, 0.1, Y);
    }
    if (d < -0.03) return d * len;
    const v = leafAt(sp, sp.vein, X, Y);
    const n3 = noise(X * 46 + 20, Y * 46 + 20, 256, 256, s2 + 2);
    set(o.c, c);
    shade(o.c, 1 + n1 * 0.13 + n2 * 0.05 + n3 * 0.06);
    // Margins and tips dry first and darken; flecks of rot gather between the veins.
    tint(o.c, spot, step(0.022, 0, d) * (0.18 + age * 0.3) + step(0.4 - age * 0.2, 0.62, n2 + n3 * 0.4) * (0.1 + age * 0.6));
    if (flap) shade(o.c, 1.08);
    // The blade puckers between its veins: darker along each side of a vein, paler on the crown between them.
    const crease = leafAt(sp, sp.fold, X, Y);
    shade(o.c, 1 + (under ? 0.06 : 0.1) - crease * (under ? 0.12 : 0.24));
    if (under) tint(o.c, hex('#d3c4a6'), v * 0.65);
    else tint(o.c, hex(age < 0.5 ? '#d0b68c' : '#6d5842'), v * 0.5);
    if (Y < 0) tint(o.c, hex('#7a5a40'), 0.6);
    const edge = step(0.12, 0, d);
    o.h = lift + cup * (X * X * 0.55 + edge * edge * 0.035) * len * 0.55 + (bendU * X + bendV * (Y - 0.45)) * len * 0.05 + n1 * 1.3 * curl + n2 * 0.55 + (under ? v * 0.6 : -v * 0.45) - crease * 0.7 + flap * 1.2;
    o.rough = rough;
    return d * len;
  }, { cling, contact, spread: 4, box: [box[0], box[1], box[2] - mid, box[3] - mid] });
}

// ---------------------------------------------------------------- needles, twigs, blades

/** A thin tapering strip bent into an arc: needle, blade or straw. */
export function strip(P, x, y, len, width, rot, { color, bend = 0, tip = 0.5, base = 1, ridge = 0.3, lift = 0.2, rough = 0.85, contact = 0.25, spread = 1.2, cling = 0.6, stripe = 0, dim = 0 }) {
  const c = typeof color === 'string' ? hex(color) : color;
  const h = len / 2;
  const sag = Math.abs(bend) * len;
  P.stamp(x, y, h, rot, (lx, ly, o) => {
    const t = ly / h;
    if (t < -1.05 || t > 1.05) return -9;
    const q = lx - bend * len * (1 - t * t);
    const k = t * 0.5 + 0.5;
    const half = (width / 2) * (k > 0.5 ? lerp(1, tip, ((k - 0.5) * 2) ** 2) : lerp(1, base, ((0.5 - k) * 2) ** 2));
    const d = Math.min(half - Math.abs(q), (1 - Math.abs(t)) * h + width * 0.15);
    if (d < -spread) return d;
    const e = clamp(Math.abs(q) / half);
    set(o.c, c);
    shade(o.c, (1 - dim * (1 - k)) * (1.06 - e * 0.16));
    if (stripe) tint(o.c, hex('#d6d2b8'), stripe * step(0.5, 0.1, Math.abs(e - 0.5) * 2) * 0.5);
    o.h = lift * (0.4 + 0.6 * k) + ridge * (1 - e * e);
    o.rough = rough;
    return d;
  }, { cling, contact, spread, box: [Math.min(0, bend * len) - width, Math.max(0, bend * len) + width, -h, h], base: sag > 8 ? undefined : undefined });
}

/** A fallen twig with buds and bark rings. */
export function twig(P, x, y, len, dia, rot, { seed = 1, color = '#6b5a4a', lichen = 0, contact = 0.5 } = {}) {
  const c = hex(color);
  const h = len / 2;
  const amp = len * 0.045;
  const wander = (t) => noise(t * 1.6 + 30, 0.5, 256, 4, seed) * amp + noise(t * 5 + 30, 0.5, 256, 4, seed + 1) * amp * 0.25;
  P.stamp(x, y, h, rot, (lx, ly, o) => {
    const t = ly / h;
    if (Math.abs(t) > 1.03) return -9;
    const q = lx - wander(t);
    const knob = Math.exp(-(((saw(t * (len / 42) + 0.3) - 0.5) / 0.06) ** 2)) * 0.22;
    const half = (dia / 2) * (1 - 0.35 * (t * 0.5 + 0.5)) * (1 + knob);
    const d = Math.min(half - Math.abs(q), (1 - Math.abs(t)) * h);
    if (d < -4) return d;
    const e = clamp(Math.abs(q) / half);
    const n = noise(lx * 0.9 + 90, ly * 0.22 + 90, 512, 512, seed + 2);
    set(o.c, c);
    shade(o.c, 1 + n * 0.3 - e * 0.18 + noise(lx * 0.3 + 40, ly * 0.9 + 90, 512, 512, seed + 3) * 0.14);
    tint(o.c, hex('#a9b09c'), step(0.35 - lichen, 0.6 - lichen, noise(lx * 0.25 + 60, ly * 0.12 + 90, 512, 512, seed + 4)) * 0.8);
    if (Math.abs(t) > 0.985) tint(o.c, hex('#b59a75'), 0.6);
    o.h = Math.sqrt(1 - e * e) * dia * 0.7 + n * 0.25;
    o.rough = 0.9;
    return d;
  }, { cling: 0.15, contact, spread: Math.max(2.5, dia), box: [-dia - amp * 1.3, dia + amp * 1.3, -h, h] });
}

/** A conifer cone lying on its side: overlapping scales on a tapering barrel. */
export function cone(P, x, y, len, dia, rot, { seed = 1, color = '#7d5a3d', rows = 9, open = 0.5, contact = 0.6 } = {}) {
  const c = hex(color);
  const h = len / 2;
  P.stamp(x, y, h, rot, (lx, ly, o) => {
    const t = ly / h;
    if (Math.abs(t) > 1.1) return -9;
    const half = (dia / 2) * Math.sqrt(clamp(1 - Math.abs(t) ** 2.3)) * (1 - t * 0.14);
    const e = lx / Math.max(0.2, half);
    // Scales sit on a spiral lattice; the angle around the barrel comes from the position across it.
    const around = Math.asin(clamp(e, -1, 1)) / Math.PI;
    const row = (t * 0.5 + 0.5) * rows - Math.abs(e) * 0.25;
    let best = -1;
    let lip = 0;
    let id = 0;
    for (let k = 0; k <= 1; k++) {
      const r0 = Math.floor(row) + k;
      const f = row - r0;
      const col = around * 4 + (r0 % 2) * 0.5 + 50;
      const cx = Math.round(col);
      const dx = (col - cx) * 2;
      const reach = Math.sqrt(clamp(1 - dx * dx * 0.92));
      const inside = reach * 0.95 - (f + 0.35);
      if (inside > 0 && (best < 0 || k === 0)) {
        best = inside;
        lip = step(0.24, 0.02, inside);
        id = hash(r0, cx, seed);
        break;
      }
    }
    const jag = best < 0 ? 0.55 : 1;
    const d = half * (1 + lip * open * 0.16) * (Math.abs(t) > 1 ? -1 : 1) - Math.abs(lx);
    if (d < -4) return d;
    set(o.c, c);
    shade(o.c, (0.62 + id * 0.35 + lip * 0.42) * jag * (1.05 - e * e * 0.25));
    tint(o.c, hex('#b08a5f'), lip * 0.35);
    o.h = Math.sqrt(clamp(1 - e * e)) * dia * 0.42 + lip * open * 2 + (best < 0 ? -1.5 : 0);
    o.rough = 0.8;
    return Math.min(d, (1 - Math.abs(t)) * h + 0.3);
  }, { cling: 0.1, contact, spread: 4, box: [-dia * 0.65, dia * 0.65, -h, h] });
}

// ---------------------------------------------------------------- stones

export const ROCKS = {
  granite: { tones: ['#9a958d', '#aca79f', '#8a857d'], speck: 0.32, rough: 0.8 },
  pink_granite: { tones: ['#9c8d82', '#a5968a'], speck: 0.28, rough: 0.8 },
  schist: { tones: ['#74736d', '#66665f', '#817d73'], band: 0.12, speck: 0.08, rough: 0.7 },
  gneiss: { tones: ['#87837a', '#78756d'], band: 0.2, speck: 0.14, rough: 0.78 },
  quartz: { tones: ['#aea799', '#a39a88'], speck: 0.06, rough: 0.55 },
  rusty: { tones: ['#857058', '#756452'], speck: 0.15, rough: 0.8 },
  basalt: { tones: ['#5b5b59', '#515150'], speck: 0.06, rough: 0.7 },
};

/** A water- or ice-rounded stone seen from above. `size` is its long diameter (mm). */
export function stone(P, x, y, size, rot, { rock = 'granite', seed = 1, bury = 0.25, wet = 0, contact = 0.55, angular = 0, lichen = 0, dust = 0 } = {}) {
  const k = ROCKS[rock];
  const r = rng(seed * 31 + 7);
  const c = hex(r.pick(k.tones));
  shade(c, r.range(0.86, 1.12));
  const R = size / 2;
  const aspect = r.range(0.62, 0.92);
  const p = lerp(2.1, 3.4, r() * (0.4 + angular));
  const thick = R * r.range(0.5, 0.8);
  const bandDir = r() * 6.28;
  const bc = Math.cos(bandDir);
  const bs = Math.sin(bandDir);
  const tiltX = r.bell() * 0.3;
  const tiltY = r.bell() * 0.3;
  const f = 1 / size;
  P.stamp(x, y, R, rot, (lx, ly, o) => {
    const X = lx / R;
    const Y = ly / (R * aspect);
    const lump = noise(X * 1.3 + 40, Y * 1.3 + 40, 128, 128, seed) * 0.11 + noise(X * 3.2 + 40, Y * 3.2 + 40, 128, 128, seed + 1) * 0.018 * (1 + angular * 5);
    const q = (Math.abs(X) ** p + Math.abs(Y) ** p) ** (1 / p) + lump;
    const d = (1 - q) * R * aspect;
    if (d < -R * 0.3 - 3) return d;
    const dome = Math.sqrt(clamp(1 - clamp(q) ** 2.6));
    const g1 = noise(lx * 0.55 + 99, ly * 0.55 + 99, 1024, 1024, seed + 2);
    const g2 = noise(lx * 1.3 + 99, ly * 1.3 + 99, 1024, 1024, seed + 3);
    const broad = noise(X * 1.8 + 20, Y * 1.8 + 20, 128, 128, seed + 4);
    set(o.c, c);
    shade(o.c, 1 + broad * 0.14 + (g1 * 0.5 + g2 * 0.7) * k.speck);
    if (k.speck > 0.2) {
      tint(o.c, hex('#3b3a39'), step(0.36, 0.52, g2) * 0.75);
      tint(o.c, hex('#cfc8ba'), step(0.34, 0.5, -g1) * 0.4);
    }
    if (k.band) {
      const b = Math.sin(((lx * bc + ly * bs) * 26 * f + broad * 3 + g1 * 0.4) * 2.2) * 0.4 + noise((lx * bc + ly * bs) * 0.5 + 200, (lx * bs - ly * bc) * 0.05 + 40, 2048, 256, seed + 5) * 1.3;
      shade(o.c, 1 + b * k.band * 0.6);
    }
    if (lichen) tint(o.c, hex('#b4b9a4'), step(0.4 - lichen, 0.5 - lichen, broad + g1 * 0.3) * 0.6);
    // The waterline stains the lower flank.
    tint(o.c, hex('#5a5143'), step(0.5, 0, dome) * 0.32);
    if (dust) tint(o.c, hex('#66503c'), dust * (0.75 + g1 * 0.5));
    shade(o.c, 1 - wet * 0.38);
    o.h = thick * (dome * (1 + tiltX * X + tiltY * Y) - bury) + (g1 * 0.25 + g2 * 0.12) * Math.min(1.5, size * 0.03) + lump * -R * 0.3;
    o.rough = lerp(k.rough, 0.25, wet);
    return d;
  }, { cling: 0.12, contact, spread: Math.max(1.5, Math.min(9, R * 0.3)), box: [-R * 1.15, R * 1.15, -R * aspect * 1.2, R * aspect * 1.2] });
}

/** Scatters `n` points evenly but irregularly over the surface. */
export function scatter(n, seed, w, h, fn) {
  const r = rng(seed);
  const ox = r();
  const oy = r();
  for (let k = 0; k < n; k++) {
    const x = (ox + (k + 1) * 0.7548776662 + r.bell() * 0.03) % 1;
    const y = (oy + (k + 1) * 0.5698402909 + r.bell() * 0.03) % 1;
    fn(((x + 1) % 1) * w, ((y + 1) % 1) * h, r, k);
  }
}

/** Fills every pixel of a surface from a function of (u, v). */
export function fill(S, fn) {
  const c = [0, 0, 0];
  const { w, h } = S;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      S.H[i] = fn(x / w, y / h, c, i);
      S.R[i] = c[0];
      S.G[i] = c[1];
      S.B[i] = c[2];
    }
  }
}

export { fbm };
