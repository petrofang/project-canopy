// Bark of the northern New England trees. Each entry builds relief first (millimetres), then colours it by
// plate, depth and weathering. Horizontal and vertical edges wrap. Descriptions follow the Virginia Tech
// dendrology fact sheets and the project's own trees.json.
import { Surface, blur, cells, clamp, fbm, hash, hex, lerp, line, noise, rng, set, shade, shingles, step, strands, tint } from './lib.mjs';

/** Runs `form` then `color` over every pixel. `m` carries up to six masks from the first pass to the second. */
function paint(size, w, h, form, color, { micro = 0.5, tone = 0.2, stretch = 2 } = {}) {
  const S = new Surface(w, h, size[0] / w);
  // Weathered crumb down to the pixel: slightly drawn out along the trunk (or around it when stretch < 1).
  const fx = Math.round(w / 26);
  const fy = Math.round(h / 26 / stretch);
  const crumb = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) crumb[y * w + x] = fbm(x / w, y / h, fx, fy, 4, 7001, 0.72);
  const n = w * h;
  const M = Array.from({ length: 6 }, () => new Float32Array(n));
  const m = [0, 0, 0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      S.H[i] = form(x / w, y / h, m, y, x) + crumb[i] * micro * 2.2;
      for (let k = 0; k < 6; k++) M[k][i] = m[k];
    }
  }
  const soft = blur(S.H, w, h, 12);
  const c = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (let k = 0; k < 6; k++) m[k] = M[k][i];
      S.rough[i] = color(x / w, y / h, m, c, S.H[i] - soft[i], S.H[i]) ?? 0.92;
      const k = 1 + crumb[i] * tone + noise((x / w) * fx * 7, (y / h) * fy * 7, fx * 7, fy * 7, 7050) * tone * 0.55;
      S.R[i] = c[0] * k;
      S.G[i] = c[1] * k;
      S.B[i] = c[2] * k;
    }
  }
  return S;
}

/** Fine woody grain: short vertical fissures. */
const grain = (u, v, fx, fy, s) => line(noise(u * fx, v * fy, fx, fy, s) + 0.35 * noise(u * fx * 2, v * fy * 3, fx * 2, fy * 3, s + 1), 0.22);
/** Pale crustose lichen flecks: 0 – 1. */
const flecks = (u, v, f, s, amount) => {
  const patch = fbm(u, v, 5, 9, 3, s) * 0.6 + fbm(u, v, f, f * 2, 3, s + 5) * 0.7;
  return step(0.42 - amount, 0.56 - amount, patch);
};

/** Terraced furrow wall: 0 at the lip to 1 on the floor, in ragged steps. */
function terrace(gap, reach, u, v, s) {
  const t = clamp(gap / reach) * 4 + fbm(u, v, 40, 16, 4, s, 0.62) * 1.5;
  const k = Math.floor(t);
  const floor = clamp((k + step(0, 0.35, t - k)) / 4);
  const rib = step(reach * 0.72, reach * 1.1, gap + fbm(u, v, 26, 9, 4, s + 3, 0.62) * reach * 0.5);
  return floor * (1 - rib * 0.62);
}

const P = {};

// ---------------------------------------------------------------- sugar maple
P.sugar_maple = {
  size: [900, 1800],
  finish: { albedo: 0.2, ao: 0.75, aoDepth: 7, bump: 0.8 },
  make(w, h) {
    const a = {};
    const o = { nx: 7, ny: 4, hw: 0.72, hl: 0.8, s: 11, power: 3.2, tiltU: 0.55, dome: 0.12, spread: 0.55, vary: 0.35, stagger: 0.5 };
    return paint(this.size, w, h,
      (u, v, m) => {
        const wu = fbm(u, v, 7, 5, 4, 21) * 0.05 + fbm(u, v, 40, 22, 3, 25) * 0.009;
        const wv = fbm(u, v, 9, 7, 3, 31) * 0.045;
        shingles(u + wu, v + wv, o, a);
        const split = grain(u + wu * 0.7, v, 46, 7, 41) * step(0, 0.35, fbm(u, v, 8, 6, 2, 43));
        const g = grain(u, v, 130, 26, 47);
        m[0] = a.id;
        m[1] = a.sd > 0 ? a.lu : -1;
        m[2] = a.sd;
        m[3] = split;
        m[4] = g;
        m[5] = a.z - a.under;
        const flake = fbm(u, v, 40, 34, 3, 51);
        return a.z * 14 + step(0, 0.06, a.sd) * 2 - split * 2.6 - g * 0.6 + flake * 1.6;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#8b867e'));
        tint(c, hex('#a29d93'), step(0.45, 0.95, m[0]) * 0.8);
        tint(c, hex('#75695c'), step(0.45, 0.05, m[0]) * 0.7);
        // The lifted margin weathers pale; wood freshly exposed beneath it is brown.
        tint(c, hex('#b1aca2'), step(0.35, 0.95, m[1]) * 0.45);
        tint(c, hex('#7b5f47'), step(-0.35, -0.95, m[1]) * 0.7);
        tint(c, hex('#4b3c30'), step(-1, -6, cav) * 0.85);
        shade(c, 1 - m[3] * 0.38 - m[4] * 0.13);
        shade(c, 1 + fbm(u, v, 30, 22, 4, 61) * 0.22);
        tint(c, hex('#b4b8a6'), flecks(u, v, 26, 71, 0.06) * step(-1, 2, cav) * 0.55);
        return 0.93;
      }, { micro: 0.7, tone: 0.26 });
  },
};

// ---------------------------------------------------------------- silver maple
P.silver_maple = {
  size: [900, 1800],
  finish: { albedo: 0.23, ao: 0.7, aoDepth: 5, bump: 0.8 },
  make(w, h) {
    const a = {};
    const o = { nx: 17, ny: 3, hw: 0.62, hl: 0.74, s: 311, power: 3.6, tiltU: 0.1, liftEnds: 0.8, dome: 0.12, spread: 0.5, vary: 0.45, stagger: 1 };
    return paint(this.size, w, h,
      (u, v, m) => {
        const wu = fbm(u, v, 6, 4, 4, 321) * 0.034 + fbm(u, v, 44, 20, 3, 323) * 0.007;
        const wv = fbm(u, v, 14, 6, 3, 331) * 0.05;
        shingles(u + wu, v + wv, o, a);
        const g = grain(u + wu, v, 110, 12, 341);
        m[0] = a.id;
        m[1] = a.sd > 0 ? a.lv : 1;
        m[2] = a.sd;
        m[3] = g;
        return a.z * 8 + step(0, 0.08, a.sd) * 1.6 - g * 0.8 + fbm(u, v, 50, 26, 3, 351) * 0.8;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#98948b'));
        tint(c, hex('#b0aca3'), step(0.5, 1, m[0]) * 0.75);
        tint(c, hex('#80766a'), step(0.4, 0, m[0]) * 0.7);
        tint(c, hex('#857463'), step(0.08, 0.0, m[2]) * 0.4);
        tint(c, hex('#54453a'), step(-0.6, -4, cav) * 0.85);
        shade(c, 1 - m[3] * 0.22);
        shade(c, 1 + fbm(u, v, 36, 14, 4, 361) * 0.2);
        tint(c, hex('#b9bcae'), flecks(u, v, 30, 371, 0.0) * 0.4);
        return 0.92;
      }, { micro: 0.55, tone: 0.24, stretch: 3 });
  },
};

// ---------------------------------------------------------------- american beech
P.american_beech = {
  size: [900, 1800],
  finish: { albedo: 0.31, ao: 0.45, aoDepth: 3, bump: 1, flatten: 0.4 },
  make(w, h) {
    const a = {};
    const r = rng(77);
    // Healed branch scars: a raised brow over a sunken eye.
    const scars = Array.from({ length: 3 }, (_, k) => ({ x: r(), y: (k + r()) / 3, s: r.range(0.02, 0.032) }));
    const creases = lenticelField(420, 85, [12, 90], [0.7, 1.5], w, h, this.size, false, 0.05);
    const pits = lenticelField(1500, 86, [1.5, 6], [0.8, 1.6], w, h, this.size);
    return paint(this.size, w, h,
      (u, v, m, y, x) => {
        const i = y * w + x;
        const crease = creases[i] * step(-0.15, 0.3, fbm(u, v, 4, 6, 2, 83));
        let H = fbm(u, v, 3, 4, 3, 81) * 6 - crease * 0.7 - pits[i] * 0.25;
        const wart = cells(u, v, 46, 92, 87, 1, a).f1;
        const bump = step(0.17, 0.05, wart) * (a.id > 0.88 ? 1 : 0);
        H += bump * 0.8 + fbm(u, v, 30, 70, 4, 89) * 0.5;
        let scar = 0;
        for (const q of scars) {
          let dx = u - q.x;
          dx -= Math.round(dx);
          let dy = v - q.y;
          dy -= Math.round(dy);
          const X = dx / q.s;
          const Y = (dy * 2) / q.s + X * X * 0.22 + fbm(u, v, 20, 40, 3, 90) * 0.5;
          const d = Math.hypot(X / 1.6, Y);
          H += Math.exp(-((d - 1) ** 2) * 14) * 2.6 - Math.exp(-d * d * 5) * 2.2;
          for (let k = 1; k < 5; k++) H += Math.exp(-((d - 1 - k * 0.33) ** 2) * 130) * (0.9 - k * 0.17) * step(1.4, 0.2, Math.abs(X) / 2.2);
          scar = Math.max(scar, step(0.8, 0.35, Math.hypot(X / 1.5, (Y + 0.25) * 2.4)));
        }
        m[0] = crease;
        m[1] = bump;
        m[2] = scar;
        m[3] = pits[i];
        return H;
      },
      (u, v, m, c) => {
        set(c, hex('#9fa09b'));
        tint(c, hex('#888b88'), step(-0.05, 0.4, fbm(u, v, 5, 6, 5, 91)) * 0.75);
        tint(c, hex('#b4b3aa'), step(0, 0.4, fbm(u, v, 5, 8, 5, 92)) * 0.75);
        tint(c, hex('#8f8f7c'), step(0.12, 0.5, fbm(u, v, 4, 5, 5, 98)) * 0.4);
        const wx = u + fbm(u, v, 7, 14, 4, 97) * 0.05;
        const map = fbm(wx, v, 6, 9, 5, 99, 0.6);
        tint(c, hex('#c1c1b8'), step(0.1, 0.17, map) * (0.42 + map * 0.5));
        tint(c, hex('#7f8583'), step(-0.16, -0.22, map) * (0.35 - map * 0.4));
        // Rain tracks draw faint vertical streaks.
        shade(c, 1 + noise(u * 34, v * 3, 34, 3, 93) * 0.06 + fbm(u, v, 40, 80, 4, 94) * 0.1);
        // Crustose lichens: thin chalky films with frayed margins, so faint that many merge with the bark.
        const wu = u + fbm(u, v, 14, 28, 5, 95) * 0.05;
        const wv = v + fbm(u, v, 14, 28, 5, 96) * 0.025;
        for (const [nx, ny, s, col, keep, big, power] of [[5, 9, 101, '#c6c8bd', 0.3, 0.46, 0.55], [9, 17, 103, '#bfc3b3', 0.24, 0.42, 0.6], [7, 13, 105, '#8c9779', 0.14, 0.34, 0.5], [16, 31, 107, '#cbccc3', 0.2, 0.38, 0.5]]) {
          cells(wu, wv, nx, ny, s, 0.95, a);
          if (a.id > keep) continue;
          const R = big * (0.4 + (a.id / keep) * 0.6);
          const body = fbm(u, v, 40, 80, 4, s + 4);
          tint(c, hex(col), step(R, R * 0.55, a.f1 + body * 0.12) * power * (0.75 + body * 0.6));
          shade(c, 1 - step(R, R * 0.7, a.f1) * step(0.35, 0.6, noise(u * 170, v * 340, 170, 340, s + 3)) * 0.25);
        }
        shade(c, 1 - m[0] * 0.2 - m[1] * 0.15 - m[2] * 0.42 - m[3] * 0.13);
        return 0.78;
      }, { micro: 0.18, tone: 0.1, stretch: 0.7 });
  },
};

/** Horizontal lenticels: dark or pale lens-shaped dashes scattered over a smooth bark. */
function lenticelField(count, seed, len, thick, w, h, size, rise, jag = 0) {
  const r = rng(seed);
  const mask = new Float32Array(w * h);
  const mmx = size[0] / w;
  const mmy = size[1] / h;
  for (let k = 0; k < count; k++) {
    const L = lerp(len[0], len[1], Math.pow(r(), 2.2));
    const T = lerp(thick[0], thick[1], r()) * (0.7 + (0.5 * L) / len[1]);
    const x0 = r() * w;
    const y0 = r() * h;
    const bend = r.bell() * L * 0.03;
    const strength = r.range(0.55, 1);
    const seed2 = Math.floor(r() * 1e6);
    const rx = Math.ceil(L / 2 / mmx) + 2;
    const ry = Math.ceil((T + Math.abs(bend) + jag * L * 0.6) / mmy) + 3;
    for (let j = -ry; j <= ry; j++) {
      for (let i = -rx; i <= rx; i++) {
        const t = (i * mmx) / (L / 2);
        if (Math.abs(t) > 1) continue;
        const ragged = noise(i * 0.09, 0.5, 4096, 4, seed2) * 0.35;
        const half = (T / 2) * Math.pow(1 - t * t, 0.45) * (1 + ragged);
        const zig = jag ? fbm((i + 5000) / 10000, 0.5, 10000 / 34, 4, 3, seed2) * jag * L : 0;
        const d = half - Math.abs(j * mmy - bend * (t * t * 2 - 1) - zig);
        const cov = clamp(d / mmy + 0.5) * strength;
        if (cov <= 0) continue;
        const X = (((x0 + i) | 0) + w) % w;
        const Y = (((y0 + j) | 0) + h) % h;
        const at = Y * w + X;
        mask[at] = Math.max(mask[at], cov * (rise ? 0.45 + 0.55 * clamp(d / (T / 2)) : 1));
      }
    }
  }
  return mask;
}

/** Loose papery shreds: narrow, mostly horizontal ribbons whose free ends roll up. `where` gives density 0 - 1. */
function ribbons(count, seed, len, wide, w, h, size, where) {
  const r = rng(seed);
  const out = { H: new Float32Array(w * h), id: new Float32Array(w * h), edge: new Float32Array(w * h) };
  const mm = size[0] / w;
  for (let k = 0; k < count; k++) {
    const x0 = r() * w;
    const y0 = r() * h;
    const L = lerp(len[0], len[1], r() ** 1.8);
    const T = lerp(wide[0], wide[1], r() ** 1.6);
    const slope = r.bell() * 0.16;
    const bend = r.bell() * 0.12 * L;
    const id = r();
    const lift = r.range(0.6, 1.6);
    const free = r() < 0.5 ? 1 : -1;
    const roll = r.range(0.5, 0.9);
    const s2 = Math.floor(r() * 1e6);
    if (r() > where(x0 / w, y0 / h)) continue;
    const rx = Math.ceil(L / 2 / mm) + 2;
    const ry = Math.ceil((T + Math.abs(bend) + L * 0.1) / mm) + 2;
    for (let j = -ry; j <= ry; j++) {
      for (let i = -rx; i <= rx; i++) {
        const t = (i * mm) / (L / 2);
        if (Math.abs(t) > 1) continue;
        const e = t * free;
        const wob = noise(i * 0.05 + 40, 0.5, 4096, 4, s2);
        const half = (T / 2) * (0.75 + 0.45 * wob) * Math.min(1, (1 - Math.abs(t)) * 7 + 0.12) * (e < -0.2 ? 0.55 + (1 + e) * 0.56 : 1);
        const q = (j * mm - slope * i * mm - bend * t * t) / Math.max(0.2, half);
        if (Math.abs(q) > 1) continue;
        const at = ((((y0 + j) | 0) + h) % h) * w + ((((x0 + i) | 0) + w) % w);
        // The strip leaves the trunk toward its free end, then curls over into a small tube.
        const tube = e > roll ? Math.sqrt(clamp(1 - ((e - (1 + roll) / 2) / ((1 - roll) / 2)) ** 2)) : 0;
        const H = lift * (0.45 + 0.75 * clamp(e * 0.5 + 0.5) ** 2) + tube * 1.5 + (1 - q * q) * 0.25;
        if (H < out.H[at]) continue;
        out.H[at] = H;
        out.id[at] = id;
        out.edge[at] = Math.max(tube, step(0.45, 1, Math.abs(q)) * 0.6);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- paper birch
P.paper_birch = {
  size: [700, 1400],
  finish: { albedo: 0.52, ao: 0.55, aoDepth: 3, bump: 0.8, flatten: 0.35 },
  make(w, h) {
    const size = this.size;
    const long = lenticelField(260, 401, [14, 85], [1.8, 4.6], w, h, size);
    const lines = lenticelField(110, 405, [40, 260], [0.5, 1.1], w, h, size, false, 0.02);
    const shreds = ribbons(420, 407, [12, 90], [1, 9], w, h, size, (u, v) => step(0.1, 0.5, fbm(u, v, 3, 6, 3, 406)) * 0.8 + 0.03);
    const short = lenticelField(1500, 403, [3, 16], [0.8, 1.6], w, h, size);
    const r = rng(409);
    // Torn sheets: each is a wide band with ragged top and bottom, exposing salmon inner bark.
    const tears = Array.from({ length: 5 }, (_, k) => ({ x: r(), y: (k + r.range(0.2, 0.8)) / 5, w: r.range(0.09, 0.36), h: r.range(0.008, 0.036), s: 411 + k * 7, fresh: r() * r() }));
    const brows = [[0.71, 0.115, 0.045], [0.62, 0.6, 0.058], [0.17, 0.81, 0.036]];
    return paint(size, w, h,
      (u, v, m, y, x) => {
        const i = y * w + x;
        const H = fbm(u, v, 3, 4, 2, 421) * 3 + noise(u * 5, v * 160, 5, 160, 423) * 0.18 + noise(u * 12, v * 420, 12, 420, 424) * 0.12;
        let peel = 0;
        let curl = 0;
        let fresh = 0;
        for (const q of tears) {
          let dx = u - q.x;
          dx -= Math.round(dx);
          let dy = v - q.y;
          dy -= Math.round(dy);
          if (Math.abs(dx) > q.w * 1.3 || Math.abs(dy) > q.h * 3) continue;
          const edge = step(1.05, 0.86, Math.abs(dx / q.w) + noise(u * 12, v * 170, 12, 170, q.s + 5) * 0.2) + 1e-4;
          const ragT = (0.8 + noise(u * 9, 0.5, 9, 4, q.s) * 0.9 + noise(u * 40, 0.5, 40, 4, q.s + 1) * 0.12 + noise(u * 130, 0.5, 130, 4, q.s + 6) * 0.05) * q.h * edge;
          const ragB = (0.8 + noise(u * 7, 0.5, 7, 4, q.s + 2) * 1.0 + noise(u * 36, 0.5, 36, 4, q.s + 3) * 0.12 + noise(u * 120, 0.5, 120, 4, q.s + 7) * 0.05) * q.h * edge;
          const d = Math.min(dy + ragT, ragB - dy) * size[1];
          const side = dy > 0 ? 1 : 0.55;
          peel = Math.max(peel, step(-0.4, 0.6, d));
          // The loosened sheet rolls back on itself just outside the tear.
          const lip = Math.exp(-(((d + 3.2) / 2.4) ** 2)) * side * step(0, 0.2, edge);
          curl = Math.max(curl, lip);
          fresh = Math.max(fresh, step(0, 14, d) * q.fresh);
        }
        // Hairline tears where a sheet is just starting to lift.
        const start = lines[i];
        const loose = shreds.H[i];
        let brow = 0;
        for (const [bx, by, s] of brows) {
          let dx = u - bx;
          dx -= Math.round(dx);
          let dy = (v - by) * 2;
          dy -= Math.round(dy / 2) * 2;
          const X = Math.abs(dx) / s;
          const Y = dy / s - X * 0.5 - X * X * 0.05 + fbm(u, v, 16, 20, 3, 438) * 0.35;
          const rag = fbm(u, v, 38, 76, 4, 437, 0.65) * 0.75;
          // A drooping moustache over the knot where a branch was shed.
          const wing = Math.abs(Y) / (0.2 * step(2.3, 0, X) + 0.03);
          brow = Math.max(brow, step(1.3, 0.5, wing + rag) * step(2.2, 0.9, X + rag * 0.6), step(1.1, 0.5, Math.hypot(X / 0.42, (Y - 0.42) / 0.36) + rag) * 0.9);
        }
        m[0] = peel;
        m[1] = Math.max(curl, loose > 0 ? 0.35 + shreds.edge[i] * 0.5 : 0);
        m[2] = Math.max(long[i], short[i] * 0.85) * (1 - peel * 0.4) * (loose > 0 ? 0.5 : 1);
        m[3] = fresh;
        m[4] = start;
        m[5] = brow;
        return H + loose * 1.2 - peel * 1.6 + curl * 3.4 - m[2] * 0.7 - start * 0.6 + brow * fbm(u, v, 50, 90, 3, 439) * 3 - brow * 0.6;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#e8e4d9'));
        tint(c, hex('#d8d2c5'), step(-0.1, 0.45, fbm(u, v, 3, 8, 4, 441)) * 0.75);
        tint(c, hex('#d9c2ab'), step(0.12, 0.5, fbm(u, v, 4, 12, 4, 443)) * 0.5);
        tint(c, hex('#a9a69c'), step(0.18, 0.55, fbm(u, v, 5, 7, 5, 445)) * 0.55);
        shade(c, 1 + noise(u * 6, v * 130, 6, 130, 447) * 0.035 + fbm(u, v, 80, 160, 2, 449) * 0.04);
        const inner = hex('#c0a488');
        tint(inner, hex('#d6c2aa'), step(-0.2, 0.5, fbm(u, v, 5, 40, 3, 451)));
        tint(inner, hex('#9b7a63'), step(0, 0.5, fbm(u, v, 8, 40, 4, 453)) * 0.6);
        tint(inner, hex('#cf9a78'), m[3] * 0.6);
        shade(inner, 1 + noise(u * 6, v * 240, 6, 240, 454) * 0.12);
        tint(c, inner, m[0] * 0.95);
        tint(c, hex('#6a5444'), step(-0.5, -2.4, cav) * 0.6);
        tint(c, hex('#f0e6d6'), m[1] * 0.7);
        tint(c, hex('#8d6a50'), m[4] * 0.7);
        tint(c, hex('#3d322b'), m[2] * lerp(0.86, 0.6, m[0]));
        tint(c, hex('#2b2623'), m[5] * 0.92);
        return lerp(0.62, 0.9, Math.max(m[5], m[2]));
      }, { micro: 0.08, tone: 0.055, stretch: 0.4 });
  },
};

// ---------------------------------------------------------------- yellow birch
P.yellow_birch = {
  size: [450, 900],
  finish: { albedo: 0.26, ao: 0.7, aoDepth: 1.5, bump: 0.7, flatten: 0.6 },
  make(w, h) {
    const size = this.size;
    const lent = lenticelField(900, 501, [3, 24], [0.5, 1.2], w, h, size);
    const shag = (u, v) => step(-0.35, 0.3, fbm(u, v, 3, 5, 3, 549));
    const shreds = ribbons(5200, 541, [8, 62], [0.8, 5.5], w, h, size, (u, v) => 0.12 + shag(u, v) * 0.88);
    const a = {};
    const o = { nx: 4, ny: 66, hw: 0.8, hl: 1.1, s: 511, power: 8, jitter: 1, tiltU: 0.3, dome: 0.03, spread: 0.8, vary: 0.5, stagger: 1 };
    return paint(size, w, h,
      (u, v, m, y, x) => {
        const i = y * w + x;
        // Sheet ends are torn into a fringe: the tear line jumps from fibre to fibre.
        const wu = noise(u * 5, v * 60, 5, 60, 541) * 0.03 + noise(u * 12, v * 260, 12, 260, 543) * 0.018 + noise(u * 24, v * 480, 24, 480, 544) * 0.007;
        const wv = fbm(u, v, 5, 8, 3, 545) * 0.008 + noise(u * 22, v * 40, 22, 40, 547) * 0.0012;
        shingles(u + wu, v + wv, o, a);
        const loose = shreds.H[i];
        m[0] = loose > 0 ? shreds.id[i] : a.id;
        m[1] = loose > 0 ? shreds.edge[i] : step(0.75, 0.97, a.lu) * 0.6;
        m[2] = lent[i] * (loose > 0 ? 0.25 : 1);
        m[3] = loose > 0 ? 1 : step(0, 0.09, a.sd);
        m[4] = loose > 0 ? 1 : 0;
        return a.z * 0.8 + step(0.7, 1, a.lu) * 0.7 + loose * 1.25 - m[2] * 0.3 + noise(u * 7, v * 330, 7, 330, 551) * 0.12 + fbm(u, v, 3, 4, 2, 553) * 1.5;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#a18b69'));
        tint(c, hex('#bfa67a'), step(0.6, 0.95, m[0]) * 0.8);
        tint(c, hex('#a39d90'), step(0.45, 0.15, m[0]) * 0.85);
        tint(c, hex('#7c6348'), step(0, 0.4, fbm(u, v, 4, 14, 4, 561)) * 0.6);
        tint(c, hex('#8f8b80'), step(0.05, 0.4, fbm(u, v, 3, 6, 4, 562)) * 0.5);
        shade(c, 1 + noise(u * 5, v * 190, 5, 190, 563) * 0.12 + noise(u * 9, v * 420, 9, 420, 564) * 0.1);
        tint(c, hex('#6b4e33'), (1 - m[3]) * 0.5);
        tint(c, hex('#d6c5a2'), m[1] * 0.62);
        tint(c, hex('#46321f'), step(-0.2, -1.5, cav) * 0.75);
        tint(c, hex('#4d3a2b'), m[2] * 0.7);
        // Satin, almost metallic sheen on the tight sheets.
        return 0.52 + m[4] * 0.14 + m[1] * 0.1;
      }, { micro: 0.09, tone: 0.12, stretch: 0.25 });
  },
};

// ---------------------------------------------------------------- red oak
P.red_oak = {
  size: [900, 1800],
  finish: { albedo: 0.18, ao: 0.6, aoDepth: 8, bump: 0.75 },
  make(w, h) {
    const at = strands({ n: 12, amp: 0.55, fy: 3, width: 0.35, s: 601, rows: h, vary: 0.35 });
    const cracks = lenticelField(130, 617, [22, 70], [1.6, 4], w, h, this.size, false, 0.16);
    const a = {};
    return paint(this.size, w, h,
      (u, v, m, y, x) => {
        const wu = fbm(u, v, 5, 5, 4, 611) * 0.024;
        at(u + wu, y, a);
        const gap = a.gap + fbm(u, v, 34, 12, 5, 613, 0.6) * 0.12;
        const top = step(0.06, -0.06, gap);
        // The furrow wall steps down through older layers before reaching the dark floor.
        const wall = step(0.34, 0.02, gap);
        const depth = terrace(gap, 0.3, u, v, 627);
        const g = grain(u, v, 90, 12, 621);
        const rubble = fbm(u, v, 40, 18, 5, 623, 0.65);
        const crack = cracks[y * w + x] * top;
        m[0] = hash(a.id, 9, 601);
        m[1] = top;
        m[2] = crack;
        m[3] = g;
        m[4] = depth;
        m[5] = rubble;
        return top * 5 + wall * 3 - depth * 7 + (1 - top) * rubble * 7 - top * (crack * 3.4 + g * 0.6) + top * fbm(u, v, 16, 7, 4, 625) * 1.5;
      },
      (u, v, m, c) => {
        // Ridge tops: smooth, silvery, faintly shiny - the "ski tracks".
        set(c, hex('#8b8881'));
        tint(c, hex('#a9a79f'), step(-0.1, 0.35, fbm(u, v, 10, 5, 5, 631)) * 0.8);
        tint(c, hex('#6f675d'), step(0.6, 0.1, m[0]) * 0.45);
        shade(c, 1 - m[3] * 0.14 - m[2] * 0.55 + fbm(u, v, 50, 18, 4, 633) * 0.2);
        const f = hex('#5a4b40');
        tint(f, hex('#68503f'), step(-0.1, 0.4, fbm(u, v, 14, 9, 4, 635)) * 0.6);
        tint(f, hex('#302923'), step(0.1, 0.95, m[4]) * 0.85);
        shade(f, 1 + m[5] * 1.15);
        tint(c, f, 1 - m[1]);
        tint(c, hex('#aeb5a2'), flecks(u, v, 24, 641, 0.02) * m[1] * 0.4);
        return lerp(0.95, 0.66, m[1]);
      }, { micro: 0.4, tone: 0.2, stretch: 3 });
  },
};

// ---------------------------------------------------------------- white oak
P.white_oak = {
  size: [900, 1800],
  finish: { albedo: 0.3, ao: 0.7, aoDepth: 5, bump: 0.75 },
  make(w, h) {
    const a = {};
    const o = { nx: 13, ny: 11, hw: 0.62, hl: 0.72, s: 711, power: 4.5, tiltU: 0.38, tiltV: 0.16, dome: 0.1, spread: 0.7, vary: 0.42, stagger: 0.8 };
    return paint(this.size, w, h,
      (u, v, m) => {
        const wu = fbm(u, v, 9, 8, 4, 721) * 0.028 + fbm(u, v, 50, 34, 3, 723) * 0.008;
        const wv = fbm(u, v, 13, 8, 4, 725) * 0.02;
        shingles(u + wu, v + wv, o, a);
        const g = grain(u + wu * 0.6, v, 95, 13, 731);
        const split = grain(u + wu, v, 34, 7, 733) * step(-0.1, 0.3, fbm(u, v, 9, 9, 2, 735));
        m[0] = a.id;
        m[1] = a.sd > 0 ? a.lu : -1;
        m[2] = a.sd;
        m[3] = g;
        m[4] = split;
        return a.z * 8 + step(0, 0.07, a.sd) * 1.6 - g * 0.9 - split * 1.8 + fbm(u, v, 46, 40, 3, 737) * 0.9;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#aba69c'));
        tint(c, hex('#c1bdb2'), step(0.5, 0.95, m[0]) * 0.8);
        tint(c, hex('#968c7e'), step(0.4, 0.05, m[0]) * 0.75);
        tint(c, hex('#a08a70'), step(-0.5, -1, m[1]) * 0.5);
        tint(c, hex('#6a5d50'), step(-0.5, -4.5, cav) * 0.85);
        shade(c, 1 - m[3] * 0.17 - m[4] * 0.3 + fbm(u, v, 44, 26, 4, 741) * 0.17);
        tint(c, hex('#c6cbb9'), flecks(u, v, 28, 751, 0.04) * 0.45);
        return 0.94;
      }, { micro: 0.6, tone: 0.24, stretch: 2.5 });
  },
};

// ---------------------------------------------------------------- american chestnut
P.american_chestnut = {
  size: [1000, 2000],
  finish: { albedo: 0.17, ao: 0.62, aoDepth: 10, bump: 0.75 },
  make(w, h) {
    const at = strands({ n: 8, amp: 1.05, fy: 4, width: 0.41, s: 801, rows: h, vary: 0.3 });
    const cracks = lenticelField(150, 803, [16, 80], [1.6, 4], w, h, this.size, false, 0.2);
    const a = {};
    const b = {};
    const o = { nx: 16, ny: 9, hw: 0.7, hl: 0.8, s: 805, power: 3.4, tiltU: 0.2, dome: 0.1, spread: 0.7, vary: 0.45, jitter: 0.95, stagger: 0.8 };
    return paint(this.size, w, h,
      (u, v, m, y, x) => {
        const wu = fbm(u, v, 5, 6, 4, 811) * 0.028;
        at(u + wu, y, a);
        const gap = a.gap + fbm(u, v, 30, 11, 5, 813, 0.6) * 0.12;
        // Broad flat plates lie along each ridge.
        shingles(u + wu + fbm(u, v, 26, 12, 4, 815) * 0.014, v + fbm(u, v, 18, 12, 3, 816) * 0.012, o, b);
        const top = step(0.06, -0.07, gap);
        const wall = step(0.36, 0.0, gap);
        const depth = terrace(gap, 0.36, u, v, 827);
        const g = grain(u + wu, v, 70, 10, 821) * step(-0.1, 0.3, fbm(u, v, 9, 7, 3, 822));
        const rubble = fbm(u, v, 36, 14, 5, 823, 0.65);
        const crack = cracks[y * w + x] * top;
        m[0] = b.id;
        m[1] = top;
        m[2] = Math.max(crack, step(0.07, 0, b.sd) * 0.5);
        m[3] = g;
        m[4] = depth;
        m[5] = rubble;
        return top * (7 + b.z * 4) + wall * 4 - depth * 9 + (1 - top) * rubble * 8 - top * (g * 2 + crack * 4) + top * fbm(u, v, 24, 10, 4, 825) * 2;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#83776a'));
        tint(c, hex('#9b9285'), step(0.5, 0.95, m[0]) * 0.8);
        tint(c, hex('#725f4d'), step(0.42, 0.08, m[0]) * 0.75);
        shade(c, 1 - m[3] * 0.3 - m[2] * 0.4 + fbm(u, v, 46, 20, 4, 833) * 0.24);
        const f = hex('#63513f');
        tint(f, hex('#372b22'), step(0.05, 0.95, m[4]) * 0.88);
        shade(f, 1 + m[5] * 1.15);
        tint(c, f, 1 - m[1]);
        tint(c, hex('#5a4634'), step(-1.5, -7, cav) * 0.45 * m[1]);
        tint(c, hex('#a7ad9a'), flecks(u, v, 22, 841, -0.02) * m[1] * 0.4);
        return 0.93;
      }, { micro: 0.7, tone: 0.24, stretch: 3 });
  },
};

// ---------------------------------------------------------------- american elm
P.american_elm = {
  size: [900, 1800],
  finish: { albedo: 0.18, ao: 0.6, aoDepth: 8, bump: 0.7 },
  make(w, h) {
    const at = strands({ n: 12, amp: 1.25, fy: 4, width: 0.39, s: 901, rows: h, vary: 0.4 });
    const cracks = lenticelField(420, 917, [10, 45], [1.4, 3.6], w, h, this.size, false, 0.22);
    const a = {};
    const b = {};
    const o = { nx: 28, ny: 26, hw: 0.72, hl: 0.8, s: 905, power: 3, tiltU: 0.24, tiltV: 0.12, dome: 0.12, spread: 0.8, vary: 0.45, jitter: 0.95 };
    return paint(this.size, w, h,
      (u, v, m, y, x) => {
        const wu = fbm(u, v, 8, 6, 4, 911) * 0.018;
        at(u + wu, y, a);
        const gap = a.gap + fbm(u, v, 36, 24, 5, 913, 0.62) * 0.16;
        shingles(u + wu + fbm(u, v, 40, 30, 3, 914) * 0.01, v + fbm(u, v, 30, 28, 3, 915) * 0.009, o, b);
        const round = clamp(-gap / 0.3);
        const top = step(0.07, -0.08, gap);
        const wall = step(0.42, 0, gap);
        const depth = terrace(gap, 0.42, u, v, 927);
        const crack = cracks[y * w + x] * top;
        const rubble = fbm(u, v, 40, 26, 5, 923, 0.65);
        m[0] = b.id;
        m[1] = top;
        m[2] = Math.max(crack, step(0.08, 0, b.sd) * 0.35);
        m[4] = depth;
        m[5] = rubble;
        return top * 5 + wall * 3 + Math.sqrt(round) * 3 - depth * 8 + top * b.z * 3.4 - crack * 4 + (1 - top * 0.6) * rubble * 7;
      },
      (u, v, m, c) => {
        set(c, hex('#85807a'));
        tint(c, hex('#a09b93'), step(0.55, 1, m[0]) * 0.8);
        // Corky layers alternate buff and reddish brown where flakes have dropped.
        tint(c, hex('#9d8d78'), step(0.22, 0.08, m[0]) * 0.6);
        tint(c, hex('#776154'), step(0.28, 0.36, m[0]) * step(0.5, 0.42, m[0]) * 0.55);
        shade(c, 1 - m[2] * 0.5 + fbm(u, v, 44, 40, 4, 931) * 0.26);
        const f = hex('#62574d');
        tint(f, hex('#363029'), step(0.05, 0.95, m[4]) * 0.85);
        shade(f, 1 + m[5] * 1.15);
        tint(c, f, 1 - m[1]);
        tint(c, hex('#a9af9e'), flecks(u, v, 24, 941, 0) * m[1] * 0.4);
        return 0.95;
      }, { micro: 0.9, tone: 0.26, stretch: 1.5 });
  },
};

// ---------------------------------------------------------------- eastern hemlock
P.eastern_hemlock = {
  size: [900, 1800],
  finish: { albedo: 0.14, ao: 0.62, aoDepth: 8, bump: 0.7 },
  make(w, h) {
    const at = strands({ n: 9, amp: 0.75, fy: 3, width: 0.43, s: 1001, rows: h, vary: 0.35 });
    const a = {};
    const b = {};
    const o = { nx: 22, ny: 22, hw: 0.8, hl: 0.85, s: 1005, power: 2.8, tiltU: 0.2, tiltV: -0.25, dome: 0.12, spread: 0.9, vary: 0.5, jitter: 1 };
    return paint(this.size, w, h,
      (u, v, m, y) => {
        const wu = fbm(u, v, 7, 5, 4, 1011) * 0.02;
        at(u + wu, y, a);
        const gap = a.gap + fbm(u, v, 34, 20, 5, 1013, 0.62) * 0.15;
        shingles(u + wu + fbm(u, v, 34, 28, 4, 1014) * 0.014, v + fbm(u, v, 30, 28, 4, 1015) * 0.014, o, b);
        const top = step(0.08, -0.1, gap);
        const wall = step(0.38, 0, gap);
        const round = clamp(-gap / 0.34);
        const depth = terrace(gap, 0.36, u, v, 1027);
        const rubble = fbm(u, v, 38, 24, 5, 1017, 0.65);
        m[0] = b.id;
        m[1] = top;
        m[2] = step(0, 0.1, b.sd);
        m[4] = depth;
        m[5] = rubble;
        return top * 5 + wall * 4 + Math.sqrt(round) * 3 - depth * 9 + (0.3 + top * 0.7) * b.z * 4 + (1 - top * 0.75) * rubble * 7;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#746557'));
        tint(c, hex('#8b8176'), step(0.5, 0.95, m[0]) * 0.85);
        tint(c, hex('#70553f'), step(0.45, 0.08, m[0]) * 0.75);
        shade(c, 1 + fbm(u, v, 44, 40, 4, 1031) * 0.26);
        tint(c, hex('#64473a'), (1 - m[2]) * 0.45);
        const f = hex('#694a38');
        tint(f, hex('#35231b'), step(0.05, 0.95, m[4]) * 0.85);
        shade(f, 1 + m[5] * 1.1);
        tint(c, f, (1 - m[1]) * 0.95);
        tint(c, hex('#45291e'), step(-1.5, -6, cav) * 0.5);
        tint(c, hex('#98a08a'), flecks(u, v, 22, 1041, -0.03) * m[1] * 0.35);
        return 0.95;
      }, { micro: 0.75, tone: 0.26, stretch: 1.6 });
  },
};

/** Small-scaled conifers share a build: overlapping thin flakes that lift at the edges. */
function flaky({ size, albedo, nx, ny, seed, power, relief, tones, edge, deep, lift = 0.1, vary = 0.4, hw = 0.72, hl = 0.74 }) {
  return {
    size,
    finish: { albedo, ao: 0.7, aoDepth: relief * 0.55, bump: 0.8 },
    make(w, h) {
      const a = {};
      const b = {};
      const o = { nx, ny, hw, hl, s: seed, power, tiltU: 0.18, tiltV: 0.34, dome: 0.18, liftEnds: lift, spread: 0.85, vary, jitter: 0.95 };
      const fine = { nx: nx * 2, ny: ny * 2, hw: 0.6, hl: 0.6, s: seed + 40, power: 2.2, tiltU: -0.2, tiltV: 0.2, dome: 0.2, spread: 0.8, vary: 0.5, jitter: 1 };
      return paint(size, w, h,
        (u, v, m) => {
          const wu = (fbm(u, v, nx, ny, 3, seed + 11) * 0.45) / nx;
          const wv = (fbm(u, v, nx, ny, 3, seed + 13) * 0.5) / ny;
          shingles(u + wu, v + wv, o, a);
          shingles(u + wu, v + wv, fine, b);
          m[0] = a.id;
          m[1] = a.sd;
          m[2] = b.id;
          m[3] = b.sd;
          return (a.z + b.z * 0.22) * relief + step(0, 0.12, a.sd) * relief * 0.2 + fbm(u, v, 5, 7, 3, seed + 15) * relief * 0.7 + fbm(u, v, nx * 4, ny * 4, 3, seed + 17) * relief * 0.16;
        },
        (u, v, m, c, cav) => {
          set(c, hex(tones[0]));
          tint(c, hex(tones[1]), step(0.5, 0.95, m[0]) * 0.85);
          tint(c, hex(tones[2]), step(0.42, 0.08, m[0]) * 0.85);
          tint(c, hex(tones[1]), step(0.7, 1, m[2]) * 0.35);
          tint(c, hex(edge), step(0.2, 0, m[1]) * 0.55);
          tint(c, hex(deep), step(-0.08 * relief, -0.75 * relief, cav) * 0.8);
          shade(c, 1 + fbm(u, v, nx * 3, ny * 3, 3, seed + 21) * 0.2 - step(0.1, 0, m[3]) * 0.1);
          tint(c, hex('#a9af9c'), flecks(u, v, 26, seed + 31, -0.02) * 0.45);
          return 0.93;
        }, { micro: relief * 0.09, tone: 0.26, stretch: 1.2 });
    },
  };
}

P.red_spruce = flaky({ size: [800, 1600], albedo: 0.175, nx: 26, ny: 36, seed: 1101, power: 2, relief: 5, tones: ['#77695b', '#898073', '#70594a'], edge: '#6f5342', deep: '#46301f' });
P.black_spruce = flaky({ size: [600, 1200], albedo: 0.17, nx: 30, ny: 34, seed: 1201, power: 2.3, relief: 3, tones: ['#756b60', '#8a847a', '#6d594b'], edge: '#705a4b', deep: '#3a2e27', vary: 0.5 });
P.tamarack = flaky({ size: [600, 1200], albedo: 0.165, nx: 40, ny: 38, seed: 1301, power: 2.6, relief: 2.6, tones: ['#7c6254', '#8c7b6e', '#785444'], edge: '#7d5745', deep: '#432a1f', vary: 0.55, hw: 0.7, hl: 0.95 });

// ---------------------------------------------------------------- balsam fir
P.balsam_fir = {
  size: [450, 900],
  finish: { albedo: 0.24, ao: 0.5, aoDepth: 2, bump: 0.9, flatten: 0.75 },
  make(w, h) {
    const size = this.size;
    const r = rng(1401);
    const blister = new Float32Array(w * h);
    const rim = new Float32Array(w * h);
    const mm = size[0] / w;
    for (let k = 0; k < 330; k++) {
      const big = Math.pow(r(), 1.7);
      const L = lerp(3, 10.5, big);
      const T = L * r.range(0.42, 0.72);
      const x0 = r() * w;
      const y0 = r() * h;
      const s2 = Math.floor(r() * 1e6);
      const R = Math.ceil((L * 1.6) / mm);
      const lean = r.bell() * 0.12;
      for (let j = -R; j <= R; j++) {
        for (let i = -R; i <= R; i++) {
          const X = (i * mm) / L;
          const Y = (j * mm) / T + X * lean;
          const d = Math.hypot(X, Y) * (1 + noise(X * 1.6 + 9, Y * 1.6 + 9, 64, 64, s2) * 0.16);
          if (d > 1.5) continue;
          const at = ((((y0 + j) | 0) + h) % h) * w + ((((x0 + i) | 0) + w) % w);
          blister[at] = Math.max(blister[at], d < 1 ? Math.pow(1 - d * d, 0.62) * (0.5 + big * 0.6) : 0);
          rim[at] = Math.max(rim[at], Math.exp(-(((d - 1.06) / 0.13) ** 2)));
        }
      }
    }
    const lent = lenticelField(700, 1405, [3, 18], [0.5, 1.1], w, h, size);
    const cracks = lenticelField(90, 1411, [10, 60], [0.5, 1.1], w, h, size, false, 0.06);
    const a = {};
    return paint(size, w, h,
      (u, v, m, y, x) => {
        const i = y * w + x;
        m[0] = blister[i];
        m[1] = rim[i];
        m[2] = lent[i] * (1 - Math.min(1, blister[i] * 3));
        const crack = cracks[i];
        m[3] = crack;
        return blister[i] * 3.4 - rim[i] * 0.35 - m[2] * 0.3 - crack * 0.4 + fbm(u, v, 4, 5, 3, 1415) * 2.4 + fbm(u, v, 60, 120, 3, 1417) * 0.25;
      },
      (u, v, m, c) => {
        set(c, hex('#8f918a'));
        tint(c, hex('#a5a69d'), step(-0.05, 0.4, fbm(u, v, 5, 6, 4, 1421)) * 0.8);
        tint(c, hex('#77776c'), step(0.05, 0.45, fbm(u, v, 6, 8, 4, 1423)) * 0.7);
        tint(c, hex('#8a7d6d'), step(0.1, 0.5, fbm(u, v, 4, 9, 4, 1425)) * 0.5);
        shade(c, 1 + fbm(u, v, 50, 110, 3, 1427) * 0.1);
        for (const [nx, ny, s, col, keep] of [[7, 13, 1431, '#b4b9aa', 0.16], [13, 25, 1433, '#a3ad97', 0.14]]) {
          cells(u + fbm(u, v, 14, 28, 5, s + 5) * 0.045, v + fbm(u, v, 14, 28, 5, s + 6) * 0.022, nx, ny, s, 0.95, a);
          if (a.id < keep) tint(c, hex(col), step(0.4, 0.2, a.f1) * (0.45 + fbm(u, v, 50, 100, 3, s + 7) * 0.5));
        }
        tint(c, hex('#b0ada0'), step(0.1, 0.9, m[0]) * 0.6);
        shade(c, 1 - m[1] * 0.09 - m[2] * 0.33 - m[3] * 0.25);
        return lerp(0.74, 0.5, Math.min(1, m[0]));
      }, { micro: 0.12, tone: 0.12, stretch: 0.7 });
  },
};

// ---------------------------------------------------------------- white pine
P.white_pine = {
  size: [1000, 2000],
  finish: { albedo: 0.13, ao: 0.8, aoDepth: 11, bump: 0.7 },
  make(w, h) {
    const a = {};
    const b = {};
    // Thick rounded blocks, split by deep dark furrows, each block built of thin close scales.
    const block = { nx: 7, ny: 6, hw: 0.64, hl: 0.74, s: 1503, power: 3.6, tiltU: 0.06, dome: 0, spread: 0.3, vary: 0.14, jitter: 0.42, stagger: 0.9 };
    const o = { nx: 24, ny: 20, hw: 0.85, hl: 0.9, s: 1505, power: 3, tiltU: 0.2, tiltV: 0.12, dome: 0.1, spread: 0.9, vary: 0.5, jitter: 1 };
    return paint(this.size, w, h,
      (u, v, m) => {
        const wu = fbm(u, v, 6, 5, 5, 1511) * 0.055 + fbm(u, v, 36, 26, 4, 1512) * 0.012;
        const wv = fbm(u, v, 9, 7, 5, 1513) * 0.045 + fbm(u, v, 32, 26, 4, 1516) * 0.01;
        shingles(u + wu, v + wv, block, a);
        shingles(u + wu * 0.8 + fbm(u, v, 30, 28, 4, 1514) * 0.014, v + wv * 0.8 + fbm(u, v, 28, 26, 4, 1515) * 0.014, o, b);
        const top = step(0.01, 0.12, a.sd);
        const round = clamp(a.sd / 0.6);
        const rubble = fbm(u, v, 36, 22, 5, 1521, 0.65);
        const deep = a.sd > 0 ? 0 : 1;
        m[0] = b.id;
        m[1] = top;
        m[2] = step(0, 0.1, b.sd);
        m[3] = a.id;
        m[4] = a.sd > 0 ? step(0.12, 0, a.sd) * 0.7 : 1;
        m[5] = rubble;
        return (a.sd > 0 ? 12 + a.z * 8 : 0) - deep * 4 + top * 5 + Math.sqrt(round) * 6 + (0.3 + top * 0.7) * b.z * 4 + (1 - top * 0.75) * rubble * 8;
      },
      (u, v, m, c, cav) => {
        set(c, hex('#72675f'));
        tint(c, hex('#8d867f'), step(0.5, 0.95, m[0]) * 0.8);
        tint(c, hex('#6c5548'), step(0.4, 0.1, m[0]) * 0.7);
        shade(c, 0.88 + m[3] * 0.24 + fbm(u, v, 44, 36, 4, 1531) * 0.26 - (1 - m[2]) * 0.2);
        const f = hex('#4f3e35');
        tint(f, hex('#2a211c'), step(0.4, 1, m[4]) * 0.8);
        shade(f, 1 + m[5] * 1.15);
        tint(c, f, 1 - m[1]);
        tint(c, hex('#2f2521'), step(-3, -12, cav) * 0.6);
        tint(c, hex('#a0a694'), flecks(u, v, 22, 1541, -0.02) * m[1] * 0.4);
        return 0.95;
      }, { micro: 0.9, tone: 0.26, stretch: 1.6 });
  },
};

// ---------------------------------------------------------------- speckled alder
P.speckled_alder = {
  size: [260, 520],
  finish: { albedo: 0.17, ao: 0.4, aoDepth: 1.5, bump: 0.9, flatten: 0.7 },
  make(w, h) {
    const size = this.size;
    const big = lenticelField(520, 1601, [4, 13], [1.8, 3.2], w, h, size, true);
    const small = lenticelField(620, 1603, [1.5, 4], [0.9, 1.6], w, h, size, true);
    const cracks = lenticelField(80, 1611, [6, 40], [0.3, 0.7], w, h, size, false, 0.06);
    return paint(size, w, h,
      (u, v, m, y, x) => {
        const i = y * w + x;
        m[0] = Math.max(big[i], small[i]);
        const crack = cracks[i];
        m[1] = crack;
        return m[0] * 1.2 - crack * 0.25 + fbm(u, v, 3, 4, 3, 1615) * 1.6 + fbm(u, v, 40, 90, 3, 1617) * 0.18;
      },
      (u, v, m, c) => {
        set(c, hex('#6f6357'));
        tint(c, hex('#7c7469'), step(-0.05, 0.4, fbm(u, v, 8, 10, 5, 1621)) * 0.6);
        tint(c, hex('#5f5247'), step(0, 0.45, fbm(u, v, 9, 12, 5, 1623)) * 0.5);
        shade(c, 1 + noise(u * 6, v * 110, 6, 110, 1625) * 0.07 + fbm(u, v, 40, 90, 3, 1627) * 0.1 - m[1] * 0.25);
        tint(c, hex('#cbbda5'), step(0.12, 0.5, m[0]) * 0.92);
        tint(c, hex('#8a6a4c'), step(0.85, 1, m[0]) * 0.35);
        return 0.72;
      }, { micro: 0.1, tone: 0.16, stretch: 0.6 });
  },
};

export const BARKS = P;

// ---------------------------------------------------------------- moss at the trunk base
/** Overlay with alpha: dense at the foot, climbing in tongues. Wraps around the trunk only. */
export const MOSS = {
  size: [900, 900],
  finish: { albedo: 0.09, ao: 0.6, aoDepth: 4, bump: 0.7, wrapY: false, flatten: 0.4 },
  make(w, h) {
    const S = new Surface(w, h, this.size[0] / w);
    S.A = new Float32Array(w * h);
    const r = rng(1701);
    const cover = (u, v) => {
      const tongues = 0.42 + fbm(u, 0.3, 5, 4, 3, 1703) * 0.42 + noise(u * 14, v * 3, 14, 4, 1705) * 0.12;
      const edge = fbm(u, v, 14, 14, 4, 1707) * 0.3;
      return step(-0.1, 0.12, v - (1 - tongues) + edge) * step(-0.62, -0.3, fbm(u, v, 9, 9, 3, 1709) + v * 0.6);
    };
    const c = [0, 0, 0];
    for (let k = 0; k < 42000; k++) {
      const x0 = r() * w;
      const y0 = r() * h;
      const u0 = x0 / w;
      const v0 = y0 / h;
      const k0 = cover(u0, v0);
      if (k0 < r() * 0.8 + 0.05) continue;
      // Each shoot is a little feathery star pointing mostly downward.
      const len = r.range(7, 16) / S.mm;
      const dir = Math.PI / 2 + r.bell() * 1.3;
      const cs = Math.cos(dir);
      const sn = Math.sin(dir);
      const lift = r.range(1, 5) * (0.5 + k0 * 0.5);
      const t = fbm(u0, v0, 6, 6, 3, 1711) + r.bell() * 0.35;
      set(c, hex('#5f6b2c'));
      tint(c, hex('#8b8c48'), step(0, 0.6, t));
      tint(c, hex('#3f4b22'), step(0, -0.6, t));
      tint(c, hex('#6b5a34'), r() < 0.07 ? 0.7 : 0);
      const R = Math.ceil(len);
      for (let j = -R; j <= R; j++) {
        for (let i = -R; i <= R; i++) {
          const a = (i * cs + j * sn) / len;
          const b = (-i * sn + j * cs) / len;
          if (a < 0 || a > 1) continue;
          const half = 0.17 * Math.pow(1 - a, 0.6) * (0.6 + 0.4 * Math.abs(Math.sin((a * 7 - Math.abs(b) * 5) * Math.PI)));
          if (Math.abs(b) > half) continue;
          const Y = Math.floor(y0 + j);
          if (Y < 0 || Y >= h) continue;
          const at = Y * w + (((Math.floor(x0 + i) % w) + w) % w);
          const H = lift + (1 - Math.abs(b) / half) * 1.4 - a * 1.5;
          if (H < S.H[at]) continue;
          S.H[at] = H;
          S.A[at] = 1;
          const s = 0.72 + a * 0.45 + (1 - Math.abs(b) / half) * 0.12;
          S.R[at] = c[0] * s;
          S.G[at] = c[1] * s;
          S.B[at] = c[2] * s;
          S.rough[at] = 0.95;
        }
      }
    }
    // Pixels with no shoot carry mean moss colour, so filtering never bleeds a dark fringe.
    for (let i = 0; i < w * h; i++) {
      if (S.A[i]) continue;
      S.R[i] = 0.31;
      S.G[i] = 0.34;
      S.B[i] = 0.15;
    }
    return S;
  },
};
