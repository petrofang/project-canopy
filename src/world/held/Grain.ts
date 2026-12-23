/**
 * The small irregularities of real materials, as functions of a point on the thing itself (metres, before it is posed).
 * The pictures in the pack read them at every pixel; the tools in the hand once per vertex. No three.js here.
 */
export type GrainKind =
  | 'plain' | 'wood' | 'steel' | 'brass' | 'leather' | 'weave' | 'burlap' | 'enamel' | 'clay' | 'plaster' | 'soil' | 'stone' | 'granite' | 'paper' | 'bark' | 'leaf' | 'fleck' | 'core' | 'profile' | 'cord' | 'vein';

export interface Grain {
  /** Multiplies the colour. */
  r: number;
  g: number;
  b: number;
  /** Added to the roughness, and multiplied into the metalness. */
  rough: number;
  metal: number;
  /** Relief (m). */
  h: number;
}

const hash = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 15), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  let u = x - xi;
  let v = y - yi;
  let w = z - zi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(
    mix(mix(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), mix(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
    mix(mix(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), mix(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

/** Three octaves, 0 to 1 about 0.5. */
export const fbm3 = (x: number, y: number, z: number): number => (noise3(x, y, z) * 4 + noise3(x * 2.03 + 7, y * 2.03, z * 2.03) * 2 + noise3(x * 4.1, y * 4.1 + 3, z * 4.1)) / 7;

const ramp = (a: number, b: number, v: number): number => {
  const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/** Soil down a corer: litter black, ploughed or root-stained brown, an ash-grey leached band, rust, then the yellow parent sand. */
const HORIZONS: ReadonlyArray<readonly [until: number, r: number, g: number, b: number]> = [
  [0.14, 0.035, 0.024, 0.017], [0.36, 0.13, 0.075, 0.042], [0.5, 0.46, 0.41, 0.35], [0.72, 0.42, 0.15, 0.045], [2, 0.5, 0.33, 0.16],
];

/**
 * Fills `out` for a point. `x y z` is where it is on the part, with y along anything long; `u v` its surface coordinates.
 */
export function grain(kind: GrainKind, x: number, y: number, z: number, u: number, v: number, out: Grain): Grain {
  let m = 1;
  out.r = out.g = out.b = out.metal = 1;
  out.rough = out.h = 0;
  switch (kind) {
    case 'plain':
      return out;
    case 'wood': {
      const bands = fbm3(x * 130 + 3, y * 7, z * 130);
      const pores = noise3(x * 1300, y * 26, z * 1300);
      const hands = fbm3(x * 20, y * 24, z * 20);
      m = 0.62 + 0.62 * bands + 0.2 * (pores - 0.5);
      out.r = m * (0.94 + 0.12 * hands);
      out.g = m * (0.9 + 0.14 * hands);
      out.b = m * (0.82 + 0.2 * hands);
      out.rough = 0.2 * (0.5 - hands);
      out.h = pores * 0.00012;
      return out;
    }
    case 'steel': {
      const rust = ramp(0.64, 0.78, fbm3(x * 90, y * 60 + 9, z * 90));
      const drawn = noise3(x * 1500, y * 50, z * 1500);
      m = 0.84 + 0.26 * drawn;
      out.r = m * (1 - 0.42 * rust);
      out.g = m * (1 - 0.6 * rust);
      out.b = m * (1 - 0.7 * rust);
      out.rough = 0.06 * (drawn - 0.5) + 0.4 * rust;
      out.metal = 1 - 0.7 * rust;
      return out;
    }
    case 'brass': {
      const dull = fbm3(x * 55, y * 55 + 4, z * 55);
      const spot = ramp(0.6, 0.7, fbm3(x * 260, y * 260, z * 260));
      m = 1.12 - 0.5 * dull - 0.2 * spot;
      out.r = m;
      out.g = m * (1.02 - 0.08 * dull);
      out.b = m * (1.05 - 0.2 * dull);
      out.rough = 0.34 * (dull - 0.42) + 0.14 * spot;
      return out;
    }
    case 'leather': {
      const pebble = noise3(x * 1500, y * 1500, z * 1500);
      const wear = fbm3(x * 38, y * 38, z * 38);
      const crease = (1 - ramp(0, 0.03, Math.abs(noise3(x * 60, y * 60, z * 60) - 0.5))) * ramp(0.45, 0.65, noise3(x * 40 + 9, y * 40, z * 40));
      m = 0.66 + 0.72 * wear + 0.16 * (pebble - 0.5) - 0.18 * crease;
      out.r = m;
      out.g = m * (0.93 + 0.12 * wear);
      out.b = m * (0.86 + 0.2 * wear);
      out.rough = 0.12 * (0.5 - wear);
      out.h = pebble * 0.0001 - crease * 0.0002;
      return out;
    }
    case 'weave':
    case 'burlap': {
      const f = kind === 'weave' ? 1250 : 520;
      const [a, b] = [u * f, v * f];
      const over = (Math.floor(a) + Math.floor(b)) % 2 === 0;
      const across = Math.abs((over ? b : a) - Math.floor(over ? b : a) - 0.5) * 2;
      const round = Math.sqrt(Math.max(0, 1 - across * across));
      const slub = noise3(over ? a * 0.11 : a, over ? b : b * 0.11, over ? 5 : 11);
      const stain = fbm3(x * 26, y * 26, z * 26);
      m = (0.42 + 0.6 * round) * (0.74 + 0.4 * slub) * (0.8 + 0.4 * stain);
      out.r = m;
      out.g = m * (0.96 + 0.05 * stain);
      out.b = m * (0.9 + 0.14 * stain);
      out.h = round * (kind === 'weave' ? 0.00025 : 0.0007);
      return out;
    }
    case 'cord': {
      const twist = u * 6.2832 + y * 900;
      const lay = 0.5 + 0.5 * Math.sin(twist * 2);
      m = 0.62 + 0.5 * lay;
      out.r = out.g = out.b = m;
      out.h = lay * 0.0005;
      return out;
    }
    case 'enamel': {
      const chip = ramp(0.66, 0.7, fbm3(x * 210, y * 120, z * 210));
      const wear = fbm3(x * 60, y * 60, z * 60);
      m = 0.84 + 0.32 * wear;
      out.r = m + chip * 2.4;
      out.g = m + chip * 2.2;
      out.b = m + chip * 2;
      out.rough = 0.2 * (wear - 0.5) + chip * 0.15;
      out.h = -chip * 0.00015 + 0.00003 * wear;
      return out;
    }
    case 'clay': {
      const blotch = fbm3(x * 60, y * 34, z * 60);
      const bloom = ramp(0.5, 0.72, fbm3(x * 75 + 9, y * 75, z * 75));
      const grit = noise3(x * 1700, y * 1700, z * 1700);
      m = 0.72 + 0.44 * blotch + 0.12 * (grit - 0.5);
      out.r = m + 0.06 * bloom;
      out.g = m + 0.4 * bloom;
      out.b = m + 0.75 * bloom;
      out.h = grit * 0.00012 + 0.00015 * noise3(3, y * 600, 5);
      return out;
    }
    case 'plaster': {
      const pit = ramp(0.7, 0.8, noise3(x * 620, y * 620, z * 620));
      const dirt = fbm3(x * 70, y * 70, z * 70);
      m = 0.88 + 0.2 * dirt - 0.4 * pit;
      out.r = m;
      out.g = m * (0.97 + 0.03 * dirt);
      out.b = m * (0.92 + 0.08 * dirt);
      out.h = -pit * 0.0005 + 0.0004 * dirt;
      return out;
    }
    case 'soil': {
      const crumb = noise3(x * 420, y * 420, z * 420);
      const fine = noise3(x * 1300, y * 1300, z * 1300);
      const bit = ramp(0.8, 0.86, noise3(x * 700 + 4, y * 700, z * 700));
      m = 0.45 + 0.75 * crumb + 0.35 * (fine - 0.5);
      out.r = m + bit * 1.6;
      out.g = m + bit * 1.7;
      out.b = m + bit * 1.7;
      out.h = crumb * 0.0024 + fine * 0.0006;
      return out;
    }
    case 'stone': {
      const cloud = fbm3(x * 45, y * 45, z * 45);
      const grit = noise3(x * 900, y * 900, z * 900);
      m = 0.74 + 0.44 * cloud + 0.16 * (grit - 0.5);
      out.r = out.g = m;
      out.b = m * (1.03 - 0.06 * cloud);
      out.h = 0.0003 * cloud + 0.00006 * grit;
      return out;
    }
    case 'granite': {
      const feldspar = ramp(0.52, 0.66, noise3(x * 330, y * 330, z * 330));
      const mica = ramp(0.66, 0.74, noise3(x * 480 + 20, y * 480, z * 480));
      const cloud = fbm3(x * 30, y * 30, z * 30);
      m = (0.72 + 0.3 * cloud) * (1 + 0.5 * feldspar) * (1 - 0.72 * mica);
      out.r = m * (1 + 0.05 * feldspar);
      out.g = out.b = m;
      out.h = 0.00016 * feldspar;
      return out;
    }
    case 'vein': {
      // Dark river stone with a band of quartz straight through it.
      const wander = 0.004 * (noise3(x * 60, y * 60, z * 60) - 0.5);
      const d = Math.abs(x * 0.72 + y * 0.46 - z * 0.2 + 0.006 + wander);
      const second = Math.abs(x * 0.5 - y * 0.7 + z * 0.5 - 0.028 + wander);
      const quartz = Math.max(1 - ramp(0.0032, 0.0046, d), 0.8 * (1 - ramp(0.0007, 0.0015, second)));
      const cloud = fbm3(x * 50, y * 50, z * 50);
      const grit = noise3(x * 900, y * 900, z * 900);
      m = (0.7 + 0.45 * cloud + 0.2 * (grit - 0.5)) * (1 - quartz);
      out.r = m + quartz * 5;
      out.g = m + quartz * 4.7;
      out.b = m + quartz * 4.1;
      out.h = 0.0003 * cloud + 0.0004 * quartz;
      return out;
    }
    case 'paper': {
      const fox = ramp(0.55, 0.78, fbm3(x * 45, y * 45, z * 45));
      const fibre = noise3(x * 900, y * 240, z * 900);
      out.r = 1 - 0.1 * fox + 0.05 * (fibre - 0.5);
      out.g = 1 - 0.17 * fox + 0.05 * (fibre - 0.5);
      out.b = 1 - 0.3 * fox + 0.05 * (fibre - 0.5);
      out.h = fibre * 0.00005;
      return out;
    }
    case 'bark': {
      const ridge = Math.abs(noise3(x * 85, y * 17, z * 85) - 0.5) * 2;
      const plate = fbm3(x * 150, y * 42, z * 150);
      const deep = ramp(0.02, 0.4, ridge);
      const lichen = ramp(0.6, 0.68, fbm3(x * 34 + 5, y * 34, z * 34));
      m = (0.26 + 0.84 * deep) * (0.6 + 0.8 * plate);
      out.r = m * (1 - 0.1 * lichen);
      out.g = m * (1 + 0.24 * lichen);
      out.b = m * (1 + 0.16 * lichen);
      out.h = deep * 0.005 + plate * 0.002;
      return out;
    }
    case 'leaf': {
      const cell = noise3(x * 700, y * 700, z * 700);
      const patch = fbm3(x * 48, y * 48, z * 48);
      m = 0.8 + 0.36 * patch + 0.1 * (cell - 0.5);
      out.r = m * (0.94 + 0.12 * patch);
      out.g = m;
      out.b = m * 0.96;
      out.rough = 0.12 * (patch - 0.5);
      out.h = cell * 0.00003;
      return out;
    }
    case 'fleck': {
      // Young bark with pale breathing pores.
      const pore = ramp(0.7, 0.76, noise3(x * 420, y * 700, z * 420));
      m = 0.75 + 0.5 * fbm3(x * 160, y * 40, z * 160);
      out.r = m + pore * 2.6;
      out.g = m + pore * 2.5;
      out.b = m + pore * 2.2;
      out.h = pore * 0.0002;
      return out;
    }
    case 'core': {
      // A ring for every year: pale spring wood shading into a dark line at summer's end. Two slow, narrow spells.
      const t = v * 21 + 1.5 * Math.sin(v * 9 + 0.6) + 0.5 * Math.sin(v * 31) + 0.0012 * Math.sin(u * 6.2832);
      const year = Math.floor(t);
      const f = t - year;
      const late = 0.32 * ramp(0.2, 0.7, f) + 0.68 * ramp(0.66, 0.74, f);
      const slant = noise3(x * 900, y * 60, z * 900);
      m = 1.1 - 0.14 * hash(year, 3, 1) + 0.1 * (slant - 0.5);
      out.r = m * (1 - 0.58 * late);
      out.g = m * (1 - 0.74 * late);
      out.b = m * (1 - 0.84 * late);
      return out;
    }
    case 'profile': {
      const crumb = noise3(x * 420, y * 420, z * 420);
      const at = v + 0.05 * (noise3(x * 160, y * 160, z * 160) - 0.5);
      let i = 0;
      while (at > HORIZONS[i][0]) i++;
      const root = ramp(0.8, 0.86, noise3(x * 620, y * 130, z * 620)) * (1 - ramp(0.2, 0.6, v));
      m = 0.6 + 0.8 * crumb;
      out.r = HORIZONS[i][1] * m + root * 0.3;
      out.g = HORIZONS[i][2] * m + root * 0.24;
      out.b = HORIZONS[i][3] * m + root * 0.15;
      out.h = crumb * 0.002;
      return out;
    }
  }
}
