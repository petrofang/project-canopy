// Shared painting tools: periodic noise, periodic fields, shingle and strand patterns, and the finishing pass
// that turns a painted surface (height + colour + roughness) into an albedo and a packed detail map.

/** Integer hash to 0 – 1. */
export function hash(x, y, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Seeded sequential random numbers. */
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.pick = (list) => list[Math.floor(next() * list.length)];
  /** Roughly normal, mean 0, about -1 to 1. */
  next.bell = () => (next() + next() + next()) / 1.5 - 1;
  return next;
}

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const step = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mod = (a, n) => ((a % n) + n) % n;

/** Gradient noise with period (px, py) lattice cells; about -1 to 1. */
export function noise(x, y, px, py, s) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const x0 = mod(xi, px);
  const y0 = mod(yi, py);
  const x1 = x0 + 1 === px ? 0 : x0 + 1;
  const y1 = y0 + 1 === py ? 0 : y0 + 1;
  const g = (ix, iy, dx, dy) => {
    const a = hash(ix, iy, s) * 6.2831853;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const top = g(x0, y0, xf, yf) * (1 - u) + g(x1, y0, xf - 1, yf) * u;
  const bot = g(x0, y1, xf, yf - 1) * (1 - u) + g(x1, y1, xf - 1, yf - 1) * u;
  return (top * (1 - v) + bot * v) * 1.5;
}

/** Fractal noise over the unit tile, starting at (fx, fy) cells per tile. */
export function fbm(u, v, fx, fy, oct, s, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += amp * noise(u * fx, v * fy, fx, fy, s + o * 17);
    norm += amp;
    amp *= gain;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

/** Thin bright lines where the noise crosses zero: 1 on the line. */
export const line = (n, width) => 1 - clamp(Math.abs(n) / width);

/** Periodic cellular noise: distances to the nearest two points (cell units), and the nearest cell's random id. */
export function cells(u, v, nx, ny, s, jitter, out) {
  const x = u * nx;
  const y = v * ny;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  let ox = 0;
  let oy = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = mod(xi + i, nx);
      const cy = mod(yi + j, ny);
      const dx = xi + i + 0.5 + (hash(cx, cy, s) - 0.5) * jitter - x;
      const dy = yi + j + 0.5 + (hash(cx, cy, s + 1) - 0.5) * jitter - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash(cx, cy, s + 2);
        ox = dx;
        oy = dy;
      } else if (d < f2) f2 = d;
    }
  }
  out.f1 = f1;
  out.f2 = f2;
  out.id = id;
  out.dx = -ox;
  out.dy = -oy;
  return out;
}

/**
 * Overlapping plates like loose scales: each cell owns one plate; the highest one wins at every point.
 * `hw`, `hl` are half sizes in cells; tiltU lifts the right side, liftEnds lifts both ends.
 */
export function shingles(u, v, o, out) {
  const { nx, ny, hw, hl, s, power = 3, jitter = 0.7, tiltU = 0, tiltV = 0, liftEnds = 0, dome = 0.3, spread = 0.6, vary = 0.35, stagger = 0.5 } = o;
  const x = u * nx;
  const y = v * ny;
  const xi = Math.floor(x);
  const reach = Math.ceil(Math.max(hw * (1 + vary) + jitter / 2 - 0.5, 0.01));
  const reachY = Math.ceil(Math.max(hl * (1 + vary) + jitter / 2 + stagger - 0.5, 0.01));
  let best = -9;
  let second = -9;
  out.sd = 0;
  out.id = 0;
  for (let i = -reach; i <= reach; i++) {
    const cx = mod(xi + i, nx);
    const off = (hash(cx, 77, s) - 0.5) * 2 * stagger;
    const yy = y - off;
    const yi = Math.floor(yy);
    for (let j = -reachY; j <= reachY; j++) {
      const cy = mod(yi + j, ny);
      const w = hw * (1 + (hash(cx, cy, s + 1) - 0.5) * 2 * vary);
      const l = hl * (1 + (hash(cx, cy, s + 2) - 0.5) * 2 * vary);
      const lu = (x - (xi + i + 0.5 + (hash(cx, cy, s + 3) - 0.5) * jitter)) / w;
      if (lu < -1 || lu > 1) continue;
      const lv = (yy - (yi + j + 0.5 + (hash(cx, cy, s + 4) - 0.5) * jitter)) / l;
      if (lv < -1 || lv > 1) continue;
      const sd = 1 - Math.pow(Math.pow(Math.abs(lu), power) + Math.pow(Math.abs(lv), power), 1 / power);
      if (sd <= 0) continue;
      const id = hash(cx, cy, s + 5);
      const z = id * spread + (tiltU * lu + tiltV * lv) * (0.5 + hash(cx, cy, s + 6)) + liftEnds * Math.abs(lv * lv * lv) + dome * Math.min(1, sd * 4);
      if (z > best) {
        second = best;
        best = z;
        out.id = hash(cx, cy, s + 7);
        out.lu = lu;
        out.lv = lv;
        out.sd = sd;
      } else if (z > second) second = z;
    }
  }
  out.z = best < -8 ? -0.6 : best;
  out.under = second < -8 ? -0.6 : second;
  if (best < -8) out.sd = 0;
  return out;
}

/**
 * Vertical ridges that wander, meet and part again, leaving lens-shaped furrows. Precomputes each ridge's
 * path for `rows` rows; `at` gives the signed position across the nearest ridge (-1 to 1) and the gap beyond it.
 */
export function strands({ n, amp, fy, width, s, rows, vary = 0.3 }) {
  const cx = new Float32Array(n * rows);
  const hw = new Float32Array(n * rows);
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < rows; r++) {
      const v = r / rows;
      const a = noise(v * fy, 0.5, fy, 4, s + i * 31) * 0.75 + noise(v * fy * 2, 0.5, fy * 2, 4, s + i * 31 + 7) * 0.35;
      cx[i * rows + r] = (i + 0.5 + (hash(i, 3, s) - 0.5) * 0.4 + a * amp) / n;
      hw[i * rows + r] = (width * (1 + (hash(i, 5, s) - 0.5) * vary + noise(v * fy * 2, 0.5, fy * 2, 4, s + i * 31 + 13) * vary)) / n;
    }
  }
  return (u, row, out) => {
    let best = 9;
    let second = 9;
    for (let i = 0; i < n; i++) {
      const k = i * rows + row;
      let d = u - cx[k];
      d -= Math.round(d);
      const e = Math.abs(d) - hw[k];
      if (e < best) {
        second = best;
        best = e;
        out.id = i;
        out.d = d / hw[k];
      } else if (e < second) second = e;
    }
    out.gap = best * n;
    out.gap2 = second * n;
    return out;
  };
}

export const hex = (c) => [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
/** Blends colour `c` toward `b` in place. */
export function tint(c, b, t) {
  if (t <= 0) return c;
  if (t > 1) t = 1;
  c[0] += (b[0] - c[0]) * t;
  c[1] += (b[1] - c[1]) * t;
  c[2] += (b[2] - c[2]) * t;
  return c;
}
export function shade(c, k) {
  c[0] *= k;
  c[1] *= k;
  c[2] *= k;
  return c;
}
export const set = (c, b) => {
  c[0] = b[0];
  c[1] = b[1];
  c[2] = b[2];
  return c;
};

/** Wrapping Gaussian-like blur (three box passes); `wrapY` false clamps vertically. */
export function blur(src, w, h, radius, wrapY = true) {
  const r = Math.max(1, Math.round(radius * 0.6));
  let a = Float32Array.from(src);
  let b = new Float32Array(src.length);
  const pass = (from, to, n, m, sn, sm, wrap) => {
    for (let j = 0; j < m; j++) {
      const at = (i) => from[j * sm + (wrap ? mod(i, n) : clamp(i, 0, n - 1)) * sn];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        to[j * sm + i * sn] = sum / (2 * r + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, w, h, 1, w, true);
    pass(b, a, h, w, w, 1, wrapY);
  }
  return a;
}

/** A painted surface: height in millimetres, sRGB colour, roughness and coverage. */
export class Surface {
  constructor(w, h, mmPerPx) {
    this.w = w;
    this.h = h;
    this.mm = mmPerPx;
    this.H = new Float32Array(w * h);
    this.R = new Float32Array(w * h);
    this.G = new Float32Array(w * h);
    this.B = new Float32Array(w * h);
    this.rough = new Float32Array(w * h).fill(0.95);
    this.A = null;
  }
  half() {
    const { w, h } = this;
    const out = new Surface(w / 2, h / 2, this.mm * 2);
    const down = (src, dst) => {
      for (let y = 0; y < h / 2; y++) {
        for (let x = 0; x < w / 2; x++) {
          const i = y * 2 * w + x * 2;
          dst[(y * w) / 2 + x] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) / 4;
        }
      }
    };
    for (const k of ['H', 'R', 'G', 'B', 'rough']) down(this[k], out[k]);
    if (this.A) down(this.A, (out.A = new Float32Array((w * h) / 4)));
    return out;
  }
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

/**
 * Bakes soft non-directional occlusion, evens out large-scale brightness (which would betray the tiling),
 * sets the mean albedo, and derives normals. Returns byte images.
 */
export function finish(surf, { albedo, ao = 0.6, aoDepth = 6, flatten = 0.6, bump = 1, wrapY = true, contrast = 1 }) {
  const { w, h, H, R, G, B, rough, A } = surf;
  const n = w * h;
  const near = blur(H, w, h, 3, wrapY);
  const mid = blur(H, w, h, 10, wrapY);
  const lum = new Float32Array(n);
  const lin = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const dip = Math.max(0, near[i] - H[i]) * 1.4 + Math.max(0, mid[i] - H[i]) * 0.8;
    const occ = 1 - ao * (1 - Math.exp(-dip / aoDepth));
    lin[0][i] = toLinear(clamp(R[i])) * occ;
    lin[1][i] = toLinear(clamp(G[i])) * occ;
    lin[2][i] = toLinear(clamp(B[i])) * occ;
    lum[i] = lin[0][i] * 0.2126 + lin[1][i] * 0.7152 + lin[2][i] * 0.0722;
  }
  const broad = blur(lum, w, h, w / 9, wrapY);
  let mean = 0;
  let weight = 0;
  for (let i = 0; i < n; i++) {
    const a = A ? A[i] : 1;
    mean += lum[i] * a;
    weight += a;
  }
  mean /= Math.max(1, weight);
  const rgb = new Uint8ClampedArray(n * 4);
  const detail = new Uint8ClampedArray(n * 4);
  const height = new Uint8ClampedArray(n);
  const sorted = Float32Array.from(H).sort();
  const lo = sorted[Math.floor(n * 0.005)];
  const hi = sorted[Math.floor(n * 0.995)];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const even = flatten ? Math.pow(mean / Math.max(1e-4, broad[i]), flatten) : 1;
    const k = albedo ? (albedo / mean) * even * Math.pow(Math.max(1e-4, (lum[i] * even) / mean), contrast - 1) : 1;
    for (let c = 0; c < 3; c++) {
      let v = lin[c][i] * k;
      // Roll highlights off instead of clipping them.
      if (v > 0.7) v = 0.7 + 0.28 * (1 - Math.exp(-(v - 0.7) / 0.28));
      lin[c][i] = v;
      rgb[i * 4 + c] = toSrgb(v) * 255;
    }
    sum += lin[0][i] * 0.2126 + lin[1][i] * 0.7152 + lin[2][i] * 0.0722;
    rgb[i * 4 + 3] = A ? A[i] * 255 : 255;
    height[i] = ((H[i] - lo) / Math.max(1e-4, hi - lo)) * 255;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = H[y * w + ((x + w - 1) % w)];
      const r = H[y * w + ((x + 1) % w)];
      const up = H[(wrapY ? (y + h - 1) % h : Math.max(0, y - 1)) * w + x];
      const dn = H[(wrapY ? (y + 1) % h : Math.min(h - 1, y + 1)) * w + x];
      const nx = (-(r - l) / (2 * surf.mm)) * bump;
      const ny = ((dn - up) / (2 * surf.mm)) * bump; // +Y points up the image (OpenGL convention).
      // Soft limit keeps steep torn edges from turning into noise.
      const len = Math.hypot(nx, ny);
      const s = (len > 1e-6 ? Math.tanh(len * 0.85) / 0.85 / len : 1) / Math.sqrt(1 + Math.min(len, 1.4) ** 2);
      detail[i * 4] = 127.5 + nx * s * 127.5;
      detail[i * 4 + 1] = 127.5 + ny * s * 127.5;
      detail[i * 4 + 2] = clamp(rough[i], 0.05, 1) * 255;
      detail[i * 4 + 3] = 255;
    }
  }
  return { w, h, rgb, detail, height, mean: sum / n, range: hi - lo };
}
