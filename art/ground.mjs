// Ground covers of the northern forest, painted object by object from above. Every tile wraps on both axes.
import { Surface, blur, cells, clamp, fbm, hash, hex, lerp, line, noise, rng, set, shade, step, tint } from './lib.mjs';
import { Painter, cone, fill, leaf, leafSprite, scatter, stone, strip, twig } from './objects.mjs';

const TAU = Math.PI * 2;
const G = {};
const surface = (w, h, mm) => new Surface(w, h, mm / w);

/** Blackish-brown humus showing through gaps. */
const humus = (S, tones = ['#3b2d21', '#4b3a2a', '#2a2019'], relief = 3) =>
  fill(S, (u, v, c) => {
    const n = fbm(u, v, 12, 12, 5, 11);
    const f = fbm(u, v, 90, 90, 4, 13, 0.7);
    set(c, hex(tones[0]));
    tint(c, hex(tones[1]), step(0, 0.5, n));
    tint(c, hex(tones[2]), step(0, -0.5, n));
    shade(c, 1 + f * 0.6);
    return n * relief + f * 1.4;
  });

// ---------------------------------------------------------------- hardwood litter
// A sugar maple - beech - yellow birch stand with some red oak: broad leaves shingled flat by winter snow,
// last year's tan on top of older, darker, skeletonising layers.
const FALLEN = {
  sugar_maple: { len: [78, 112], tones: ['#9c7753', '#8b6748', '#ab8862', '#94704f', '#a3805f'] },
  red_maple: { len: [62, 88], tones: ['#876049', '#96705a', '#765040'] },
  beech: { len: [78, 118], tones: ['#b08c66', '#bd9d79', '#a17c57'] },
  birch: { len: [66, 98], tones: ['#a08359', '#8b7050', '#ad9068'] },
  red_oak: { len: [125, 180], tones: ['#7f5b43', '#8c6a50', '#6d4e3b'] },
};

function leafPainter(P, r, mix, spritesPer = 3) {
  const sprites = {};
  for (const k of Object.keys(mix)) sprites[k] = Array.from({ length: spritesPer }, (_, i) => leafSprite(k, i + 1));
  const bag = Object.entries(mix).flatMap(([k, n]) => Array(n).fill(k));
  let serial = 1;
  return (x, y, age, opts = {}) => {
    const kind = opts.kind ?? r.pick(bag);
    const f = FALLEN[kind];
    leaf(P, r.pick(sprites[kind]), x, y, r.range(f.len[0], f.len[1]) * (opts.scale ?? 1), r() * TAU, {
      color: opts.color ?? r.pick(f.tones), age: clamp(age + r.bell() * 0.18), curl: r.range(0.3, 1.1) * (opts.curl ?? 1), under: r() < 0.36,
      fold: r() < 0.1 ? (r() < 0.5 ? 1 : -1) : 0, seed: serial++ * 17 + 3, lift: 0.6, ...opts.leaf,
    });
  };
}

G.hardwood_litter = {
  size: 1500,
  finish: { albedo: 0.165, ao: 0.7, aoDepth: 4, bump: 0.7, flatten: 0.8 },
  make(w, h) {
    const S = surface(w, h, this.size);
    humus(S);
    const P = new Painter(S);
    const r = rng(2001);
    const lay = leafPainter(P, r, { sugar_maple: 7, red_maple: 2, beech: 6, birch: 4, red_oak: 2 });
    scatter(620, 2003, w, h, (x, y) => lay(x, y, 0.95, { curl: 0.5 }));
    scatter(16, 2005, w, h, (x, y, q) => twig(P, x, y, q.range(90, 260), q.range(2.5, 6), q() * TAU, { seed: Math.floor(q() * 1e5), color: '#5a4a3c', lichen: q() < 0.3 ? 0.1 : -0.2 }));
    scatter(560, 2007, w, h, (x, y) => lay(x, y, 0.62, { curl: 0.7 }));
    scatter(520, 2009, w, h, (x, y) => lay(x, y, 0.3));
    scatter(24, 2011, w, h, (x, y, q) => twig(P, x, y, q.range(50, 230), q.range(1.6, 5), q() * TAU, { seed: Math.floor(q() * 1e5), color: q.pick(['#6d5b4a', '#7d7164', '#54443a']), lichen: q() < 0.3 ? 0.1 : -0.2 }));
    scatter(300, 2013, w, h, (x, y) => lay(x, y, 0.14, { curl: 1.15 }));
    return S;
  },
};

// ---------------------------------------------------------------- hemlock and spruce needle duff
G.needle_duff = {
  size: 800,
  finish: { albedo: 0.115, ao: 0.65, aoDepth: 1.6, bump: 0.6, flatten: 0.75 },
  make(w, h) {
    const S = surface(w, h, this.size);
    humus(S, ['#46301f', '#573c27', '#2f2118'], 5);
    const P = new Painter(S);
    const lay = (n, seed, tones, dim) => scatter(n, seed, w, h, (x, y, r) => {
      const c = hex(r.pick(tones));
      shade(c, dim * r.range(0.8, 1.2) * (1 + fbm(x / w, y / h, 6, 6, 4, 2121) * 0.4));
      const spruce = r() < 0.35;
      strip(P, x, y, spruce ? r.range(10, 15) : r.range(7, 14), spruce ? 1.05 : r.range(1.3, 1.9), r() * TAU, {
        color: c, bend: spruce ? r.bell() * 0.1 : r.bell() * 0.03, tip: spruce ? 0.25 : 0.7, base: 0.7, ridge: 0.35, lift: 0.25, contact: 0.2, spread: 0.9, cling: 0.75, stripe: r() < 0.12 ? 0.6 : 0,
      });
    });
    const old = ['#5e412c', '#6b4a31', '#523a29', '#75543a'];
    const fresh = ['#8b6040', '#9b6f49', '#7c5437', '#a57c55', '#6b4a33', '#8f7350'];
    lay(38000, 2101, old, 0.85);
    scatter(26, 2103, w, h, (x, y, r) => twig(P, x, y, r.range(30, 150), r.range(1.2, 3.2), r() * TAU, { seed: Math.floor(r() * 1e5), color: '#5d4a3b', lichen: -0.1 }));
    lay(40000, 2105, [...old, ...fresh], 0.95);
    scatter(0, 2107, w, h, (x, y, r) => cone(P, x, y, r.range(16, 22), r.range(10, 13), r() * TAU, { seed: Math.floor(r() * 1e5), rows: 7, open: 0.7, color: '#87633f' }));
    scatter(0, 2109, w, h, (x, y, r) => cone(P, x, y, r.range(32, 40), r.range(15, 18), r() * TAU, { seed: Math.floor(r() * 1e5), rows: 11, open: 0.4, color: '#7a5237' }));
    lay(17000, 2110, fresh, 1.05);
    lay(420, 2113, ['#5d6b38', '#6f7a44'], 0.9);
    scatter(13, 2107, w, h, (x, y, r) => cone(P, x, y, r.range(17, 23), r.range(11, 14), r() * TAU, { seed: Math.floor(r() * 1e5), rows: 7, open: 0.8, color: '#8b6846' }));
    scatter(5, 2109, w, h, (x, y, r) => cone(P, x, y, r.range(32, 41), r.range(16, 20), r() * TAU, { seed: Math.floor(r() * 1e5), rows: 11, open: 0.5, color: '#80593e' }));
    scatter(26, 2115, w, h, (x, y, r) => twig(P, x, y, r.range(30, 170), r.range(1.4, 3.6), r() * TAU, { seed: Math.floor(r() * 1e5), color: r.pick(['#6d5848', '#7b6a5a']), lichen: 0 }));
    lay(7000, 2117, fresh, 1.05);
    return S;
  },
};

// ---------------------------------------------------------------- sphagnum
/** One moss head: a tuft of short branches crowded into a pom-pom. */
function capitulum(P, x, y, R, rot, c, dark, seed, lift) {
  const arms = 13 + Math.floor(hash(seed, 1, 3) * 7);
  const twist = (hash(seed, 2, 3) - 0.5) * 1.6;
  P.stamp(x, y, R, rot, (lx, ly, o) => {
    const q = Math.hypot(lx, ly) / R;
    if (q > 1.25) return (1 - q) * R;
    const a = Math.atan2(ly, lx) / TAU + twist * q * 0.16;
    const sector = a * arms;
    const k = Math.round(sector);
    const armLen = 0.78 + hash(((k % arms) + arms) % arms, seed, 4) * 0.3;
    const across = (sector - k) * 2;
    // Outer branches part into fingers; the crown is a tight knot.
    const finger = lerp(1, 1 - Math.abs(across) * 1.2, step(0.55, 1, q));
    const d = Math.min(armLen - q, finger * 0.5 * q + 0.02) * R;
    const beads = Math.sin(q * R * 3.4 - Math.abs(across) * 2.4 + k) * 0.5 + 0.5;
    const knot = noise(lx * 1.1 + 50, ly * 1.1 + 50, 512, 512, seed) * step(0.95, 0.1, q) + noise(lx * 2.3 + 50, ly * 2.3 + 50, 512, 512, seed + 1) * 0.6;
    set(o.c, c);
    tint(o.c, dark, step(0.3, 1, q) * 0.4 + Math.abs(across) * step(0.3, 0.9, q) * 0.22);
    tint(o.c, hex('#c4bd90'), step(0.55, 1, q) * step(0.5, 0, Math.abs(across)) * 0.35);
    shade(o.c, 0.84 + beads * 0.24 + knot * 0.62);
    o.h = lift + Math.sqrt(clamp(1 - q * q * 0.85)) * R * 0.55 + beads * 0.5 + knot * 1.2 - Math.abs(across) * step(0.3, 0.9, q) * 1.0;
    o.rough = 0.85;
    return d;
  }, { cling: 0.15, contact: 0.35, spread: 2.2 });
}

G.sphagnum = {
  size: 1000,
  finish: { albedo: 0.17, ao: 0.7, aoDepth: 3, bump: 0.6, flatten: 0.7 },
  make(w, h) {
    const S = surface(w, h, this.size);
    fill(S, (u, v, c) => {
      set(c, hex('#4a4a24'));
      shade(c, 1 + fbm(u, v, 60, 60, 4, 2201) * 0.5);
      return fbm(u, v, 5, 5, 3, 2203) * 18;
    });
    const P = new Painter(S);
    const place = (n, seed, size, lift) => scatter(n, seed, w, h, (x, y, r) => {
      const u = x / w;
      const v = y / h;
      // Species grow in patches: wine-red cushions, straw-green lawns, brighter green in the wet dips.
      const red = fbm(u, v, 13, 13, 4, 2205, 0.6) * 0.9 + r.bell() * 0.3;
      const pale = fbm(u, v, 11, 11, 3, 2207) + r.bell() * 0.2;
      const c = hex('#888a50');
      tint(c, hex('#aca573'), step(0, 0.5, pale));
      tint(c, hex('#6f7844'), step(0, -0.5, pale));
      tint(c, hex('#7d4a3f'), step(-0.02, 0.4, red + r.bell() * 0.12) * r.range(0.6, 0.95));
      tint(c, hex('#a07a66'), step(0.05, 0.4, red) * r() * 0.6);
      shade(c, r.range(0.82, 1.12));
      const dark = red > 0.12 ? hex('#573630') : hex('#5b5f34');
      capitulum(P, x, y, r.range(size[0], size[1]), r() * TAU, c, dark, Math.floor(r() * 1e6), lift);
    });
    place(9500, 2211, [5, 8], 0);
    place(10000, 2213, [4.5, 8], 1);
    place(4200, 2215, [5, 8.5], 1.8);
    scatter(150, 2217, w, h, (x, y, r) => strip(P, x, y, r.range(20, 70), r.range(0.8, 1.6), r() * TAU, { color: r.pick(['#a08a5c', '#8a7048', '#6f5a40']), bend: r.bell() * 0.15, tip: 0.3, lift: 2, contact: 0.4 }));
    // Cranberry trails its tiny leathery leaves across the hummocks.
    for (let k = 0; k < 16; k++) {
      const r = rng(2219 + k);
      let x = r() * w;
      let y = r() * h;
      let a = r() * TAU;
      for (let i = 0; i < 16; i++) {
        a += r.bell() * 0.3;
        x += Math.sin(-a) * 11 / S.mm * -1;
        y += Math.cos(a) * 11 / S.mm;
        strip(P, x, y, 12, 0.7, a, { color: '#6b4231', lift: 2.6, contact: 0.25 });
        for (const side of [-1, 1]) {
          const b = a + side * 1.1;
          strip(P, x - Math.sin(b) * 3.4 / S.mm, y + Math.cos(b) * 3.4 / S.mm, r.range(5, 7.5), r.range(2, 2.9), b, { color: r.pick(['#46602f', '#54703a', '#6b4a35']), tip: 0.35, base: 0.6, lift: 3, ridge: 0.5, rough: 0.5, contact: 0.4 });
        }
      }
    }
    return S;
  },
};

// ---------------------------------------------------------------- feather moss
/** A feathery frond: a central stem with crowded side branches, each fringed with minute leaves. */
function frond(P, x, y, len, rot, c, seed, lift) {
  const wide = 0.15 + hash(seed, 1, 5) * 0.09;
  const pitch = len / (17 + hash(seed, 2, 5) * 8);
  const bend = (hash(seed, 3, 5) - 0.5) * 0.3;
  const stem = hex('#7a4a2c');
  P.stamp(x, y, len * 0.5, rot, (lx, ly, o) => {
    const t = ly / len + 0.5;
    if (t < 0 || t > 1.02) return -9;
    const q = lx - bend * len * (t - 0.5) ** 2 * 2;
    const reach = wide * len * Math.min(1, (1 - t) * 1.9 + 0.05) * step(-0.06, 0.2, t);
    const aq = Math.abs(q);
    // Branches slope forward; left and right alternate.
    const s = (ly - aq * (0.7 + hash(seed, 6, 5) * 0.5)) / pitch + (q > 0 ? 0.5 : 0) + noise(ly * 0.09 + 30, q > 0 ? 0.5 : 2.5, 512, 8, seed) * 0.9;
    const k = Math.floor(s);
    const f = Math.abs(s - k - 0.5) * 2;
    const branch = reach * (0.45 + hash(k + 500, q > 0 ? 1 : 2, seed) * 0.75);
    const taper = 1 - aq / Math.max(0.5, branch);
    const half = 0.66 * Math.sqrt(clamp(taper * 1.6)) * (0.8 + 0.2 * Math.sin(aq * 6 + k * 2));
    const d = Math.max(taper > 0 ? (half - f) * pitch * 0.5 : -1.5 - (aq - branch), 0.5 - aq);
    if (d < -2.5) return d;
    set(o.c, c);
    shade(o.c, 0.8 + (1 - f) * 0.22 + (1 - taper) * 0.2 + t * 0.12 + Math.sin(aq * 5 + k) * 0.06);
    if (aq < 0.55) tint(o.c, stem, 0.55);
    o.h = lift + (1 - (aq / (reach + 1)) ** 2) * len * 0.06 + (1 - f * f) * 0.9 + t * 1.2;
    o.rough = 0.88;
    return d;
  }, { cling: 0.4, contact: 0.42, spread: 2.6, box: [-wide * len * 1.3, wide * len * 1.3, -len * 0.5, len * 0.52] });
}

G.feather_moss = {
  size: 1000,
  finish: { albedo: 0.115, ao: 0.7, aoDepth: 2.5, bump: 0.6, flatten: 0.75 },
  make(w, h) {
    const S = surface(w, h, this.size);
    fill(S, (u, v, c) => {
      set(c, hex('#37351a'));
      shade(c, 1 + fbm(u, v, 70, 70, 4, 2301) * 0.5);
      return fbm(u, v, 6, 6, 3, 2303) * 12;
    });
    const P = new Painter(S);
    const lay = (n, seed, lift, light) => scatter(n, seed, w, h, (x, y, r) => {
      const u = x / w;
      const v = y / h;
      const t = fbm(u, v, 10, 10, 4, 2305) + r.bell() * 0.35;
      const c = hex('#6f7038');
      tint(c, hex('#969052'), step(0, 0.5, t));
      tint(c, hex('#545b30'), step(0, -0.5, t));
      if (r() < 0.07) tint(c, hex('#8a6f3c'), 0.6);
      shade(c, light * r.range(0.74, 1.2));
      frond(P, x, y, r.range(26, 66), r() * TAU, c, Math.floor(r() * 1e6), lift);
    });
    lay(6000, 2311, 0, 0.66);
    lay(6000, 2313, 0.8, 0.86);
    scatter(700, 2315, w, h, (x, y, r) => strip(P, x, y, r.range(8, 14), 1.2, r() * TAU, { color: r.pick(['#8b6040', '#a57c55', '#6b4a33']), lift: 0.6, contact: 0.3 }));
    lay(5600, 2317, 1.4, 1.06);
    scatter(300, 2319, w, h, (x, y, r) => strip(P, x, y, r.range(8, 14), 1.2, r() * TAU, { color: r.pick(['#8b6040', '#a57c55', '#6b4a33']), lift: 0.8, contact: 0.4 }));
    scatter(12, 2321, w, h, (x, y, r) => twig(P, x, y, r.range(40, 130), r.range(1.4, 3), r() * TAU, { seed: Math.floor(r() * 1e5), color: '#5f4d3e', lichen: 0.05 }));
    return S;
  },
};

// ---------------------------------------------------------------- turf
/** Grass laid by wind, snow and rain: tufts fan out from shared crowns over a mat of dead thatch. */
function tufts(P, n, seed, w, h, { blades, len, width, tones, spread, lift, dim = 0.45, bend = 0.3, dir }) {
  const mm = P.S.mm;
  scatter(n, seed, w, h, (x, y, r) => {
    const lean = dir ? dir(x / w, y / h) + r.bell() * 0.7 : r() * TAU;
    const tone = r();
    const count = Math.round(r.range(blades[0], blades[1]));
    for (let k = 0; k < count; k++) {
      const a = lean + r.bell() * spread;
      const L = r.range(len[0], len[1]);
      const c = hex(tones[Math.min(tones.length - 1, Math.floor(clamp(tone + r.bell() * 0.35) * tones.length))]);
      shade(c, r.range(0.82, 1.15));
      const out = L * 0.42 + r.range(0, 6);
      strip(P, x - (Math.sin(a) * out) / mm + r.bell() * 5 / mm, y + (Math.cos(a) * out) / mm + r.bell() * 5 / mm, L, r.range(width[0], width[1]), a, {
        color: c, bend: r.bell() * bend, tip: 0.12, base: 0.75, ridge: 0.35, lift, dim, contact: 0.3, spread: 1.8, cling: 0.55, rough: 0.72,
      });
    }
  });
}

/** Small round or three-part herb leaves among the grass. */
function clover(P, x, y, R, rot, c) {
  const mm = P.S.mm;
  for (let k = 0; k < 3; k++) {
    const a = rot + (k * TAU) / 3;
    const d = R * 0.92;
    P.stamp(x - (Math.sin(a) * d) / mm, y + (Math.cos(a) * d) / mm, R, a, (lx, ly, o) => {
      const q = Math.hypot(lx, ly * 0.92) - (ly > 0 ? Math.max(0, 1.1 - Math.abs(lx)) * -0.6 : 0);
      set(o.c, c);
      const chevron = Math.exp(-(((ly - 0.15 * R + Math.abs(lx) * 0.7) / (R * 0.16)) ** 2));
      tint(o.c, hex('#a9b57c'), chevron * 0.35);
      shade(o.c, 1.05 - Math.exp(-((lx / 0.5) ** 2)) * 0.12);
      o.h = 2.4 + Math.abs(lx) * 0.25;
      o.rough = 0.75;
      return R - q;
    }, { cling: 0.2, contact: 0.4, spread: 2.5 });
  }
}

G.meadow_turf = {
  size: 1000,
  finish: { albedo: 0.125, ao: 0.7, aoDepth: 3, bump: 0.5, flatten: 0.75 },
  make(w, h) {
    const S = surface(w, h, this.size);
    humus(S, ['#443420', '#54422a', '#2f2517'], 8);
    const P = new Painter(S);
    const dir = (u, v) => fbm(u, v, 3, 3, 2, 2401) * 6;
    tufts(P, 1500, 2403, w, h, { blades: [3, 6], len: [35, 110], width: [1.6, 3], tones: ['#7d6a43', '#93804f', '#a28f61', '#6a5838'], spread: 1.6, lift: 0.5, bend: 0.25, dir });
    tufts(P, 1300, 2405, w, h, { blades: [4, 7], len: [40, 115], width: [1.8, 3.6], tones: ['#525a30', '#616a38', '#70763f', '#82824c'], spread: 1.1, lift: 0.9, dir });
    tufts(P, 420, 2407, w, h, { blades: [2, 4], len: [30, 90], width: [1.4, 2.6], tones: ['#a08c5c', '#b39f6e', '#8a764a'], spread: 1.5, lift: 1.2, dir });
    scatter(150, 2409, w, h, (x, y, r) => {
      if (fbm(x / w, y / h, 4, 4, 3, 2411) < 0.02) return;
      const c = hex(r.pick(['#4d6430', '#5b7238', '#44582a']));
      clover(P, x, y, r.range(4.5, 7.5), r() * TAU, c);
    });
    tufts(P, 850, 2413, w, h, { blades: [3, 6], len: [40, 120], width: [1.8, 3.8], tones: ['#5b6234', '#6e743c', '#80844a', '#94915c'], spread: 1, lift: 1.4, dir });
    return S;
  },
};

G.alpine_turf = {
  size: 1000,
  finish: { albedo: 0.155, ao: 0.7, aoDepth: 3, bump: 0.55, flatten: 0.7 },
  make(w, h) {
    const S = surface(w, h, this.size);
    const bare = (u, v) => step(0.02, 0.2, fbm(u, v, 9, 9, 4, 2501));
    fill(S, (u, v, c) => {
      const n = fbm(u, v, 60, 60, 4, 2503, 0.65);
      set(c, hex('#5d5142'));
      tint(c, hex('#776a58'), step(0, 0.5, n));
      shade(c, 1 + n * 0.4);
      return fbm(u, v, 5, 5, 3, 2505) * 6 + n * 2 - bare(u, v) * 6;
    });
    const P = new Painter(S);
    // Frost-sorted gravel in the bare patches.
    scatter(7000, 2507, w, h, (x, y, r) => {
      const b = bare(x / w, y / h);
      if (r() > b * 1.1) return;
      stone(P, x, y, 3 + 17 * r() ** 3, r() * TAU, { rock: r.pick(['schist', 'granite', 'granite', 'quartz', 'gneiss']), seed: Math.floor(r() * 1e6), angular: 1, bury: 0.3, contact: 0.45 });
    });
    const dir = (u, v) => 1.2 + fbm(u, v, 3, 3, 2, 2509) * 1.8;
    const cover = (x, y, r) => r() > bare(x / w, y / h) * 0.96;
    const sedge = (n, seed, tones, lift) => scatter(n, seed, w, h, (x, y, r) => {
      if (!cover(x, y, r)) return;
      const count = Math.round(r.range(6, 13));
      const lean = dir(x / w, y / h);
      const tone = r();
      for (let k = 0; k < count; k++) {
        const a = lean + r.bell() * 1.7;
        const L = r.range(28, 75);
        const c = hex(tones[Math.min(tones.length - 1, Math.floor(clamp(tone + r.bell() * 0.4) * tones.length))]);
        strip(P, x - (Math.sin(a) * L * 0.45) / S.mm, y + (Math.cos(a) * L * 0.45) / S.mm, L, r.range(1.3, 2.5), a, { color: c, bend: r.bell() * 0.22, tip: 0.15, lift, dim: 0.42, contact: 0.3, spread: 1.6, cling: 0.5 });
      }
    });
    sedge(1200, 2511, ['#8b7748', '#a08a58', '#776538', '#6b5a35'], 0.6);
    sedge(950, 2513, ['#6d6b34', '#7d7a40', '#8f8a50', '#a4955f'], 1.2);
    // Reindeer and Iceland lichens tangle in pale cushions between the tufts.
    scatter(55, 2515, w, h, (x, y, r) => {
      const R = r.range(12, 30);
      const c = hex(r.pick(['#a9a68c', '#9c9c84', '#b0aa8e', '#75614a']));
      for (let k = 0; k < R * R * 0.7; k++) {
        const a = r() * TAU;
        const q = Math.sqrt(r()) * R;
        const b = r() * TAU;
        if (noise(Math.cos(a) * 1.2 + q * 0.1 + 9, Math.sin(a) * 1.2 + 9, 64, 64, Math.floor(x)) + 0.35 < q / R) continue;
        strip(P, x - (Math.sin(a) * q) / S.mm, y + (Math.cos(a) * q) / S.mm, r.range(3, 7), r.range(0.9, 1.6), b, { color: shade([...c], r.range(0.68, 1.12)), bend: r.bell() * 0.3, tip: 0.5, lift: 1.5 + (1 - q / R) * 3, contact: 0.3, spread: 1, cling: 0.4 });
      }
    });
    // Diapensia and moss campion domes: hundreds of tight leaf rosettes.
    scatter(9, 2517, w, h, (x, y, r) => {
      const R = r.range(26, 48);
      for (let k = 0; k < R * R * 0.17; k++) {
        const a = r() * TAU;
        const q = Math.sqrt(r()) * R * (0.86 + noise(Math.cos(a) + 5, Math.sin(a) + 5, 64, 64, Math.floor(x)) * 0.25);
        const c = hex(r.pick(['#4d5c2e', '#5d6b36', '#41502a', '#6b4438']));
        const px = x - (Math.sin(a) * q) / S.mm;
        const py = y + (Math.cos(a) * q) / S.mm;
        const dome = (1 - (q / R) ** 2) * 9;
        for (let i = 0; i < 5; i++) {
          const b = i * 1.257 + a;
          strip(P, px - (Math.sin(b) * 1.8) / S.mm, py + (Math.cos(b) * 1.8) / S.mm, 4.2, 1.7, b, { color: shade([...c], r.range(0.85, 1.15)), tip: 0.5, lift: 2 + dome * 0.2, contact: 0.25, spread: 0.9, cling: 0.6, rough: 0.6 });
        }
      }
    });
    sedge(260, 2519, ['#84803f', '#98905a', '#a99a68'], 1.8);
    return S;
  },
};

// ---------------------------------------------------------------- farm soil
/** Rounded crumbs of earth; the workhorse of soil, mud and char. */
function crumbs(P, n, seed, w, h, size, tones, { bury = 0.35, contact = 0.45, power = 3, where } = {}) {
  scatter(n, seed, w, h, (x, y, r) => {
    if (where && r() > where(x / w, y / h)) return;
    const R = lerp(size[0], size[1], r() ** power) / 2;
    const c = hex(r.pick(tones));
    shade(c, r.range(0.82, 1.18));
    const s = Math.floor(r() * 1e6);
    const asp = r.range(0.65, 1);
    P.stamp(x, y, R, r() * TAU, (lx, ly, o) => {
      const X = lx / R;
      const Y = ly / (R * asp);
      const q = Math.hypot(X, Y) * (1 + noise(X * 1.4 + 9, Y * 1.4 + 9, 64, 64, s) * 0.2 + noise(X * 3.6 + 9, Y * 3.6 + 9, 64, 64, s + 1) * 0.07);
      const d = (1 - q) * R;
      if (q > 1.5) return d;
      const g = noise(lx * 0.8 + 70, ly * 0.8 + 70, 512, 512, s + 2);
      set(o.c, c);
      shade(o.c, 1 + g * 0.24 + (1 - q) * 0.1);
      o.h = R * (Math.sqrt(clamp(1 - q * q)) * 0.85 - bury) + g * Math.min(0.8, R * 0.14);
      o.rough = 0.96;
      return d;
    }, { cling: 0.25, contact, spread: Math.max(0.8, Math.min(5, R * 0.5)) });
  });
}

G.farm_soil = {
  size: 1200,
  finish: { albedo: 0.105, ao: 0.7, aoDepth: 4, bump: 0.6, flatten: 0.8 },
  make(w, h) {
    const S = surface(w, h, this.size);
    fill(S, (u, v, c) => {
      const n = fbm(u, v, 80, 80, 4, 2601, 0.7);
      set(c, hex('#5b4633'));
      shade(c, 1 + n * 0.45 + fbm(u, v, 5, 5, 3, 2603) * 0.2);
      return fbm(u, v, 5, 5, 4, 2605) * 14 + n * 2;
    });
    const P = new Painter(S);
    const tones = ['#5f4a36', '#6a533d', '#54402d', '#715b45', '#4b3928'];
    crumbs(P, 17000, 2611, w, h, [2.5, 14], tones);
    crumbs(P, 300, 2613, w, h, [14, 50], tones, { bury: 0.7, power: 2, contact: 0.15 });
    crumbs(P, 13000, 2615, w, h, [2, 9], tones, { bury: 0.25 });
    scatter(110, 2617, w, h, (x, y, r) => stone(P, x, y, 5 + 32 * r() ** 3.5, r() * TAU, { dust: 0.55, rock: r.pick(['granite', 'schist', 'rusty', 'gneiss']), seed: Math.floor(r() * 1e6), angular: 0.6, bury: 0.45, contact: 0.5 }));
    scatter(190, 2619, w, h, (x, y, r) => strip(P, x, y, r.range(12, 80), r.range(0.8, 2.6), r() * TAU, { color: r.pick(['#a08a5e', '#8a744c', '#7b6242', '#b5a076']), bend: r.bell() * 0.2, tip: 0.6, lift: 0.6, contact: 0.45, cling: 0.8 }));
    crumbs(P, 15000, 2621, w, h, [1.6, 6], tones, { bury: 0.2, contact: 0.3 });
    return S;
  },
};

// ---------------------------------------------------------------- stream bed
G.stream_gravel = {
  size: 1500,
  finish: { albedo: 0.185, ao: 0.75, aoDepth: 9, bump: 0.6, flatten: 0.75 },
  make(w, h) {
    const S = surface(w, h, this.size);
    fill(S, (u, v, c) => {
      const n = fbm(u, v, 120, 120, 3, 2701, 0.7);
      set(c, hex('#6d6250'));
      shade(c, 1 + n * 0.6);
      return fbm(u, v, 4, 4, 3, 2703) * 12 + n;
    });
    const P = new Painter(S);
    const rocks = ['granite', 'granite', 'schist', 'schist', 'gneiss', 'gneiss', 'quartz', 'rusty', 'pink_granite', 'basalt'];
    const lay = (n, seed, size, power, opts = {}) => scatter(n, seed, w, h, (x, y, r) => {
      const s = lerp(size[0], size[1], r() ** power);
      stone(P, x, y, s, 0.4 + r.bell() * 1.3, { rock: r.pick(rocks), seed: Math.floor(r() * 1e6), bury: 0.3, ...opts });
    });
    lay(15000, 2711, [4, 16], 2.2);
    lay(1500, 2713, [16, 46], 1.8, { bury: 0.35 });
    // Cobbles lie shingled, long axis across the current, with finer gravel filling their feet.
    lay(150, 2715, [70, 190], 1.7, { bury: 0.36, contact: 0.5 });
    const hollow = (x, y, near, far, dip) => P.baseAt(x, y, near / S.mm) < P.baseAt(x, y, far / S.mm) - dip;
    scatter(900, 2717, w, h, (x, y, r) => {
      if (!hollow(x, y, 18, 90, 2)) return;
      stone(P, x, y, r.range(20, 58), 0.4 + r.bell() * 1.3, { rock: r.pick(rocks), seed: Math.floor(r() * 1e6), bury: 0.36, contact: 0.45 });
    });
    scatter(15000, 2719, w, h, (x, y, r) => {
      // Fines only settle in the hollows.
      if (!hollow(x, y, 9, 45, 2.5)) return;
      stone(P, x, y, 4 + 12 * r() ** 2, r() * TAU, { rock: r.pick(rocks), seed: Math.floor(r() * 1e6), bury: 0.3 });
    });
    const lay2 = leafPainter(P, rng(2721), { sugar_maple: 1, beech: 1, birch: 1 }, 1);
    scatter(4, 2723, w, h, (x, y) => lay2(x, y, 0.75, { curl: 0.5 }));
    return S;
  },
};

// ---------------------------------------------------------------- wet mud
G.wet_mud = {
  size: 1200,
  finish: { albedo: 0.07, ao: 0.55, aoDepth: 4, bump: 0.8, flatten: 0.6 },
  make(w, h) {
    const S = surface(w, h, this.size);
    const P = new Painter(S);
    const a = {};
    const low = (H) => step(0.5, -2.5, H);
    fill(S, (u, v, c) => {
      const wu = u + fbm(u, v, 5, 5, 3, 2801) * 0.03;
      const broad = fbm(wu, v, 8, 8, 4, 2803) * 9;
      // Rain-softened lumps and slumps with little pits left by bubbles and worms.
      const lump = fbm(u, v, 22, 22, 4, 2805, 0.55) * 4;
      const fine = fbm(u, v, 150, 150, 3, 2807, 0.7) * 0.5;
      cells(u, v, 70, 70, 2809, 1, a);
      const pit = a.id > 0.93 ? step(0.05 + (a.id - 0.93) * 2.4, 0.02, a.f1) * step(0, 0.3, fbm(u, v, 5, 5, 2, 2810)) : 0;
      set(c, hex('#5b4a39'));
      tint(c, hex('#6f5e4a'), step(0, 5, broad + lump));
      tint(c, hex('#4a3c2f'), step(0, -6, broad + lump) * 0.8);
      tint(c, hex('#6a5a3c'), step(0.1, 0.5, fbm(u, v, 7, 7, 4, 2811)) * 0.4);
      shade(c, 1 + fbm(u, v, 60, 60, 4, 2813, 0.65) * 0.22 - pit * 0.4);
      return broad + lump + fine - pit * 1.6;
    });
    const H0 = Float32Array.from(S.H);
    crumbs(P, 1500, 2815, w, h, [2, 9], ['#4f4031', '#5f4f3d', '#6b5a45'], { bury: 0.45, contact: 0.3 });
    scatter(90, 2817, w, h, (x, y, r) => stone(P, x, y, 4 + 22 * r() ** 3, r() * TAU, { rock: r.pick(['schist', 'granite', 'gneiss']), seed: Math.floor(r() * 1e6), bury: 0.55, wet: 0.7, contact: 0.3 }));
    scatter(70, 2819, w, h, (x, y, r) => strip(P, x, y, r.range(15, 70), r.range(1, 2.4), r() * TAU, { color: r.pick(['#5c4a34', '#6e5a3e', '#4b3b2b']), bend: r.bell() * 0.2, lift: 0.1, contact: 0.2, cling: 0.9, rough: 0.5 }));
    const lay = leafPainter(P, rng(2821), { sugar_maple: 1, red_maple: 1, birch: 1, beech: 1 }, 2);
    scatter(9, 2823, w, h, (x, y) => lay(x, y, 0.92, { kind: 'birch', color: '#6b563f', scale: 0.8, curl: 0.15, leaf: { cling: 0.9, lift: 0.1, contact: 0.25 } }));
    // Water stands in the lowest spots: flat, dark and glossy; the rest is slick to damp.
    for (let i = 0; i < w * h; i++) {
      const wet = low(H0[i] + (S.H[i] - H0[i]));
      const film = step(-2.4, -4.6, S.H[i]);
      S.H[i] = lerp(S.H[i], -5, film * 0.96);
      S.rough[i] = lerp(lerp(0.62, 0.36, wet), 0.07, film);
      const k = 1 - wet * 0.1 - film * 0.12;
      S.R[i] *= k;
      S.G[i] *= k;
      S.B[i] *= k;
    }
    return S;
  },
};

// ---------------------------------------------------------------- rock and lichen
/** A lichen thallus: lobed outline growing outward, ringed or cracked according to kind. */
function thallus(P, x, y, R, kind, seed) {
  const styles = {
    map: { c: '#868757', edge: '#2d2c26', h: 0.35, lobes: 0.12 },
    ash: { c: '#a8a99f', edge: '#8f9087', h: 0.3, lobes: 0.1 },
    ring: { c: '#96998a', edge: '#aaac9b', h: 0.6, lobes: 0.22 },
    shield: { c: '#868c7d', edge: '#9ea392', h: 0.9, lobes: 0.24 },
    ember: { c: '#886a4c', edge: '#967757', h: 0.3, lobes: 0.2 },
    dark: { c: '#5d5952', edge: '#4c4842', h: 0.3, lobes: 0.3 },
  };
  const st = styles[kind];
  const c = hex(st.c);
  shade(c, 0.9 + hash(seed, 1, 6) * 0.22);
  const edge = hex(st.edge);
  P.stamp(x, y, R, 0, (lx, ly, o) => {
    const q0 = Math.hypot(lx, ly) / R;
    if (q0 > 1.5) return -9;
    const nx = lx / (q0 * R + 1e-3);
    const ny = ly / (q0 * R + 1e-3);
    const lobe = noise(nx * 1.4 + 9, ny * 1.4 + 9, 64, 64, seed) * 0.55 + noise(lx * 0.12 + 60, ly * 0.12 + 60, 256, 256, seed + 7) * 0.3 + noise(nx * 6 + 40, ny * 6 + 40, 128, 128, seed + 1) * st.lobes + noise(lx * 0.35 + 90, ly * 0.35 + 90, 512, 512, seed + 2) * 0.12;
    const q = q0 * (1 + lobe);
    const d = (1 - q) * R;
    if (d < -2) return d;
    const f1 = noise(lx * 0.55 + 120, ly * 0.55 + 120, 1024, 1024, seed + 3);
    const f2 = noise(lx * 1.2 + 120, ly * 1.2 + 120, 1024, 1024, seed + 4);
    set(o.c, c);
    shade(o.c, 1 + f1 * 0.16 + f2 * 0.12);
    let relief = f1 * 0.4;
    let a = 0.92;
    if (kind === 'map') {
      // Yellow-green islands on a black mat, with a black border.
      const crack = 1 - clamp(Math.abs(f1 + f2 * 0.4) / 0.13);
      tint(o.c, edge, Math.max(crack * 0.75, step(1.6, 0.7, d)) * 0.92);
      relief -= crack * 0.3;
    } else if (kind === 'ring' || kind === 'shield') {
      const lobes = noise(nx * 9 + 200, ny * 9 + 200, 512, 512, seed + 5) + noise(q * R * 0.24, 0.5, 256, 4, seed + 6) * 0.4;
      const ring = kind === 'ring' ? Math.sin(q * R * 0.5) * 0.5 + 0.5 : 0.7;
      tint(o.c, edge, step(0.45, 1, q) * 0.7 * ring);
      shade(o.c, 1 - step(0.12, 0, Math.abs(lobes)) * 0.22 * step(0.45, 0.8, q));
      // Old centres die out and let the rock through.
      a *= kind === 'ring' ? 0.35 + 0.65 * step(0.3, 0.6, q + f1 * 0.25) : 1;
      relief += (1 - step(0.15, 0, Math.abs(lobes))) * 0.4;
    } else {
      tint(o.c, edge, step(2.2, 0.4, d) * 0.6);
      shade(o.c, 1 - step(0.4, 0.62, f2) * 0.5);
      a *= 0.6 + f1 * 0.5 + (0.5 - q) * 0.3;
    }
    o.a = clamp(a);
    o.h = st.h + relief;
    o.rough = 0.93;
    return d;
  }, { cling: 1, contact: 0.12, spread: 1.5 });
  P.o.a = 1;
}

/** Leathery rock tripe: brown discs pinned at the centre, edges curling. */
function rockTripe(P, x, y, R, seed) {
  const c = hex(['#5c4a38', '#6a5744', '#4c4034'][seed % 3]);
  P.stamp(x, y, R, 0, (lx, ly, o) => {
    const q0 = Math.hypot(lx, ly) / R;
    if (q0 > 1.45) return -9;
    const a = [lx / (q0 * R + 1e-3), ly / (q0 * R + 1e-3)];
    const q = q0 * (1 + noise(a[0] * 1.6 + 9, a[1] * 1.6 + 9, 64, 64, seed) * 0.4 + noise(a[0] * 5 + 9, a[1] * 5 + 9, 64, 64, seed + 1) * 0.1);
    const f = noise(lx * 0.3 + 80, ly * 0.3 + 80, 512, 512, seed + 2);
    set(o.c, c);
    shade(o.c, 1 + f * 0.25);
    tint(o.c, hex('#1f1b18'), step(0.86, 1, q) * 0.7);
    tint(o.c, hex('#8f8676'), step(0.25, 0, q) * 0.6);
    o.h = 0.6 + q ** 3 * 3.4 + f * 1.2 + noise(a[0] * 3 + 40, a[1] * 3 + 40, 64, 64, seed + 3) * q * 2.4;
    o.rough = 0.8;
    return (1 - q) * R;
  }, { cling: 0.7, contact: 0.5, spread: 3 });
}

/** Coarse interlocking crystals: feldspar, quartz and black mica. */
function crystals(u, v, n, s, c, a, tones) {
  const wu = u + fbm(u, v, n, n, 2, s + 9) * (0.5 / n);
  const wv = v + fbm(u, v, n, n, 2, s + 8) * (0.5 / n);
  cells(wu, wv, n, n, s, 1, a);
  const k = a.id;
  set(c, hex(k < 0.42 ? tones[0] : k < 0.62 ? tones[1] : k < 0.86 ? tones[2] : tones[3]));
  shade(c, 0.92 + ((k * 37) % 1) * 0.16);
  return a.f2 - a.f1;
}

G.granite = {
  size: 1800,
  finish: { albedo: 0.27, ao: 0.6, aoDepth: 5, bump: 0.8, flatten: 0.6 },
  make(w, h) {
    const S = surface(w, h, this.size);
    const a = {};
    const b = {};
    fill(S, (u, v, c) => {
      crystals(u, v, 330, 2901, c, a, ['#aea99f', '#a29c93', '#959089', '#5f5c58']);
      const coarse = cells(u + fbm(u, v, 90, 90, 2, 2903) * 0.004, v, 120, 120, 2905, 1, b);
      if (coarse.id > 0.82) tint(c, hex('#c0b8ab'), step(0.42, 0.34, coarse.f1) * 0.65);
      // Weather stains run and pool; the fresh rock is pale, the skin greyer and pitted.
      const stain = fbm(u, v, 4, 4, 5, 2907);
      tint(c, hex('#6f6b64'), step(-0.05, 0.4, stain) * 0.55);
      tint(c, hex('#a08d74'), step(0.12, 0.5, fbm(u, v, 5, 5, 4, 2909)) * 0.4);
      const pit = fbm(u, v, 110, 110, 3, 2911, 0.6);
      shade(c, 1 + pit * 0.2);
      // Two joint cracks that wander across the slab.
      const crackA = line(noise(u * 2 + fbm(u, v, 9, 9, 4, 2913) * 0.16, v * 2 + fbm(u, v, 9, 9, 4, 2914) * 0.16, 2, 2, 2915), 0.018);
      const crack = crackA * step(-0.5, 0.1, fbm(u, v, 3, 3, 2, 2917));
      tint(c, hex('#332d27'), step(0.25, 0.95, crack) * 0.85);
      const spall = Math.floor((fbm(u, v, 5, 5, 5, 2919) + 1) * 4) / 4;
      return fbm(u, v, 3, 3, 4, 2921) * 24 + spall * 5 + pit * 1.8 + (a.id > 0.86 ? -0.4 : a.id * 0.5) - crack * 11;
    });
    const P = new Painter(S);
    const colony = (n, seed, kinds, size, power = 2.2) => scatter(n, seed, w, h, (x, y, r) => {
      if (fbm(x / w, y / h, 4, 4, 3, seed) + r.bell() * 0.25 < 0) return;
      thallus(P, x, y, lerp(size[0], size[1], r() ** power), r.pick(kinds), Math.floor(r() * 1e6));
    });
    colony(420, 2931, ['ash', 'ash', 'dark'], [8, 75]);
    colony(260, 2933, ['map', 'ash', 'dark'], [6, 52], 2.6);
    colony(60, 2935, ['ring', 'ring', 'shield'], [25, 95], 1.4);
    colony(120, 2937, ['map', 'dark'], [5, 22]);
    scatter(70, 2939, w, h, (x, y, r) => {
      if (fbm(x / w, y / h, 3, 3, 3, 2941) < 0.1) return;
      rockTripe(P, x, y, r.range(8, 27), Math.floor(r() * 1e6));
    });
    return S;
  },
};

G.fieldstone = {
  size: 900,
  finish: { albedo: 0.21, ao: 0.6, aoDepth: 4, bump: 0.8, flatten: 0.65 },
  make(w, h) {
    const S = surface(w, h, this.size);
    const a = {};
    fill(S, (u, v, c) => {
      crystals(u, v, 300, 3001, c, a, ['#8b8880', '#7d7a74', '#969187', '#56544f']);
      const stain = fbm(u, v, 4, 4, 5, 3003);
      tint(c, hex('#5f5c54'), step(-0.05, 0.4, stain) * 0.7);
      tint(c, hex('#8f7a5e'), step(0.1, 0.5, fbm(u, v, 5, 5, 4, 3005)) * 0.55);
      // Foliation: thin wavering layers standing out where the stone split.
      const lay = noise(u * 3 + fbm(u, v, 6, 6, 3, 3007) * 0.4, v * 26 + fbm(u, v, 5, 5, 4, 3009) * 3, 3, 26, 3011);
      const pit = fbm(u, v, 80, 80, 4, 3013, 0.62);
      shade(c, 1 + pit * 0.28 + lay * 0.1);
      return fbm(u, v, 3, 3, 4, 3015) * 16 + step(-0.1, 0.1, lay) * 2.2 + pit * 2;
    });
    const P = new Painter(S);
    const colony = (n, seed, kinds, size, power = 2) => scatter(n, seed, w, h, (x, y, r) => {
      if (fbm(x / w, y / h, 3, 3, 3, seed) + r.bell() * 0.3 < -0.05) return;
      thallus(P, x, y, lerp(size[0], size[1], r() ** power), r.pick(kinds), Math.floor(r() * 1e6));
    });
    colony(300, 3021, ['ash', 'ash', 'dark'], [6, 48]);
    colony(190, 3023, ['ash', 'map', 'ember', 'dark'], [4, 24], 2.6);
    colony(34, 3025, ['shield', 'ring'], [18, 58], 1.4);
    // Moss cushions take hold in the damp seams.
    scatter(5200, 3027, w, h, (x, y, r) => {
      if (fbm(x / w, y / h, 4, 4, 4, 3029) < 0.3 + r() * 0.08) return;
      strip(P, x, y, r.range(4, 9), r.range(1, 2), r() * TAU, { color: shade(hex(r.pick(['#5a652c', '#6d7636', '#48541f'])), r.range(0.8, 1.15)), bend: r.bell() * 0.2, tip: 0.3, lift: 0.9, contact: 0.35, spread: 1.4, cling: 0.7 });
    });
    return S;
  },
};

// ---------------------------------------------------------------- snow
G.snow = {
  size: 2400,
  ss: 1,
  finish: { albedo: 0.8, ao: 0.1, aoDepth: 10, bump: 1.1, flatten: 0.9 },
  encode: { albedo: 80, detail: 84 },
  make(w, h) {
    const S = surface(w, h, this.size);
    fill(S, (u, v, c) => {
      // Sastrugi: the wind carves long tapering ridges, steep upwind and trailing downwind.
      const wu = u + fbm(u, v, 3, 5, 3, 3101) * 0.05;
      const wv = v + fbm(u, v, 3, 4, 3, 3103) * 0.05;
      const n1 = noise(wu * 4, wv * 15, 4, 15, 3105);
      const n2 = noise(wu * 9 + n1 * 0.4, wv * 34, 9, 34, 3107);
      const ridge = (n) => (n > 0 ? n ** 0.8 : n * 0.45);
      const grain = fbm(u, v, 256, 256, 2, 3113, 0.8);
      const H = fbm(u, v, 2, 3, 3, 3115) * 26 + ridge(n1) * 15 + ridge(n2) * 5.5 + fbm(u, v, 20, 44, 4, 3109, 0.6) * 2.4 + grain * 1;
      set(c, hex('#e8ecef'));
      tint(c, hex('#d3dde6'), step(2, -14, H) * 0.7);
      tint(c, hex('#f4f4f2'), step(2, 16, H) * 0.7);
      shade(c, 1 + grain * 0.035);
      return H;
    });
    for (let i = 0; i < w * h; i++) S.rough[i] = 0.62 + (hash(i, 7, 9) - 0.5) * 0.3;
    return S;
  },
};

// ---------------------------------------------------------------- burned ground
G.charred = {
  size: 1000,
  finish: { albedo: 0.05, ao: 0.6, aoDepth: 4, bump: 0.7, flatten: 0.6 },
  make(w, h) {
    const S = surface(w, h, this.size);
    fill(S, (u, v, c) => {
      const n = fbm(u, v, 70, 70, 4, 3201, 0.7);
      const m = fbm(u, v, 5, 5, 4, 3203);
      set(c, hex('#2e2824'));
      tint(c, hex('#4a3b30'), step(0.05, 0.45, m) * 0.8);
      tint(c, hex('#1a1817'), step(0, -0.4, m));
      shade(c, 1 + n * 0.55);
      return m * 9 + n * 2.4;
    });
    const P = new Painter(S);
    crumbs(P, 9000, 3211, w, h, [1.5, 7], ['#2a2624', '#1d1b1a', '#3a322c', '#4b3f36'], { bury: 0.3 });
    // Burnt twigs and needles.
    scatter(2600, 3213, w, h, (x, y, r) => strip(P, x, y, r.range(8, 34), r.range(0.8, 1.8), r() * TAU, { color: r.pick(['#24211f', '#171615', '#3c3029', '#5b4636']), bend: r.bell() * 0.1, tip: 0.6, lift: 0.4, contact: 0.3 }));
    // Charcoal: angular lumps with a satin sheen and a grid of shrinkage checks.
    scatter(280, 3215, w, h, (x, y, r) => {
      const L = lerp(10, 72, r() ** 2.2);
      const W = L * r.range(0.3, 0.7);
      const s = Math.floor(r() * 1e6);
      const nx = Math.max(1, Math.round(W / 9));
      const ny = Math.max(2, Math.round(L / 8));
      const c = hex(r.pick(['#1b1a1a', '#232121', '#2b2826']));
      const ash = r() < 0.35 ? r.range(0.3, 0.9) : 0;
      P.stamp(x, y, L / 2, r() * TAU, (lx, ly, o) => {
        const X = lx / (W / 2) + noise(lx * 0.12 + 40, ly * 0.12 + 40, 256, 256, s) * 0.3;
        const Y = ly / (L / 2) + noise(lx * 0.12 + 80, ly * 0.12 + 40, 256, 256, s) * 0.22;
        const d = Math.min((1 - Math.abs(X)) * (W / 2), (1 - Math.abs(Y)) * (L / 2));
        if (d < -4) return d;
        const gx = (X * 0.5 + 0.5) * nx;
        const gy = (Y * 0.5 + 0.5) * ny + hash(Math.floor(gx), 1, s) * 0.6;
        const cut = Math.min(Math.abs(gx - Math.round(gx)) * (W / nx), Math.abs(gy - Math.round(gy)) * (L / ny));
        const check = step(0.9, 0.1, cut);
        const block = hash(Math.floor(gx), Math.floor(gy), s + 1);
        set(o.c, c);
        shade(o.c, 0.85 + block * 0.5 - check * 0.5 + noise(lx * 1.4 + 90, ly * 0.3 + 90, 512, 512, s + 2) * 0.25);
        tint(o.c, hex('#8d8a85'), ash * step(0.05, 0.5, noise(lx * 0.14 + 90, ly * 0.14 + 90, 256, 256, s + 3)) * (1 - check));
        o.h = 3.5 + block * 1.6 - check * 1.8 - step(2.5, 0, d) * 1.6;
        o.rough = 0.48 + block * 0.15;
        return d;
      }, { cling: 0.15, contact: 0.55, spread: 4 });
    });
    // Pale ash drifts into the hollows.
    const soft = blur(S.H, w, h, 26);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const u = x / w;
        const v = y / h;
        const k = step(0.14, 0.5, fbm(u, v, 13, 13, 4, 3221, 0.6) + clamp((soft[i] - S.H[i]) * 0.06, -0.3, 0.25)) * 0.8;
        if (k <= 0) continue;
        const t = 0.44 + fbm(u, v, 90, 90, 3, 3223, 0.7) * 0.14;
        S.R[i] = lerp(S.R[i], t, k);
        S.G[i] = lerp(S.G[i], t * 0.98, k);
        S.B[i] = lerp(S.B[i], t * 0.945, k);
        S.rough[i] = lerp(S.rough[i], 0.98, k);
        S.H[i] += k * 0.8;
      }
    }
    // The first green to come back.
    scatter(9, 3231, w, h, (x, y, r) => {
      const n = 2;
      const a0 = r() * TAU;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k * TAU) / n;
        strip(P, x - (Math.sin(a) * 4) / S.mm, y + (Math.cos(a) * 4) / S.mm, r.range(7, 12), r.range(2, 3.6), a, { color: r.pick(['#52602f', '#626d3c']), tip: 0.3, base: 0.5, lift: 2, contact: 0.4 });
      }
    });
    return S;
  },
};

export const GROUNDS = G;
