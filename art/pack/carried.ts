/**
 * Things that are only ever pictured, or whose models live elsewhere in the game: the notebook, the map, the light, the
 * tent, the planting crate, and the game's own compass, field glasses and trail camera brought into the studio.
 */
import * as THREE from 'three/webgpu';
import { buildBinoculars, createBinocularUniforms } from '../../src/world/BinocularModel';
import { buildCompass, createCompassUniforms } from '../../src/world/CompassModel';
import { buildTrailCam } from '../../src/world/TrailCamModel';
import { fbm3, noise3 } from '../../src/world/held/Grain';
import { blade, leafShape, pot, seedling } from '../../src/world/held/Growing';
import { arc, F, type Finish, type Kit, type PrintName, type V2, type V3 } from '../../src/world/held/Kit';
import type { Print } from '../../src/world/held/Prints';
import type { Sheet } from './tracer';

/** Canvases that belong to one picture only. */
export const EXTRA_SHEETS: Record<string, Sheet> = {};

/* ---------------------------------------------------------------- paper */

const SERIF = 'Georgia, "Times New Roman", serif';

export const PAPER: Record<string, Print> = {
  cover: {
    w: 520, h: 300,
    draw(g, w, h) {
      g.fillStyle = '#efe5c8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(140,96,44,0.14)';
      g.fillRect(0, h * 0.7, w, h * 0.3);
      g.strokeStyle = '#7a2f20';
      g.lineWidth = 7;
      g.strokeRect(17, 17, w - 34, h - 34);
      g.lineWidth = 2;
      g.strokeRect(29, 29, w - 58, h - 58);
      g.fillStyle = '#2a2219';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 74px ${SERIF}`;
      g.fillText('FIELD', w / 2, h * 0.32);
      g.fillText('NOTES', w / 2, h * 0.58);
      g.strokeStyle = '#4a5a78';
      g.lineWidth = 4;
      g.beginPath();
      for (let i = 0; i <= 40; i++) g.lineTo(w * 0.24 + (i / 40) * w * 0.52, h * 0.8 + Math.sin(i * 1.3) * 9 * Math.sin(i * 0.4 + 1));
      g.stroke();
    },
  },
  // A folded quadrangle in the colours of the game's own sheet.
  map: {
    w: 1500, h: 1080,
    draw(g, w, h) {
      const img = g.createImageData(w, h);
      const d = img.data;
      const m = 62;
      const height = (x: number, y: number) => 0.62 * noise3(x * 0.0034 + 2, y * 0.0034, 1) + 0.28 * noise3(x * 0.0078, y * 0.0078 + 5, 3) + 0.1 * noise3(x * 0.017, y * 0.017, 7) + 0.42 * Math.min(1, Math.abs(x - stream(y)) / 640);
      const stream = (y: number) => w * 0.44 + 150 * Math.sin(y * 0.0052 + 0.6) + 40 * Math.sin(y * 0.017);
      const pond = (x: number, y: number) => Math.hypot((x - w * 0.71) / 118, (y - h * 0.68) / 72) + 0.3 * (noise3(x * 0.02, y * 0.02, 9) - 0.5);
      const put = (o: number, r: number, gr: number, b: number, a: number) => {
        d[o] += (r - d[o]) * a;
        d[o + 1] += (gr - d[o + 1]) * a;
        d[o + 2] += (b - d[o + 2]) * a;
      };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        d[o] = 243;
        d[o + 1] = 236;
        d[o + 2] = 214;
        d[o + 3] = 255;
        if (x < m || x > w - m || y < m || y > h - m) continue;
        const e = height(x, y);
        const open = noise3(x * 0.006 + 30, y * 0.006, 4) > 0.62 || Math.abs(x - stream(y)) < 62 * noise3(3, y * 0.01, 2) + 14;
        if (!open) put(o, 190, 214, 148, 0.9);
        const slope = Math.hypot(height(x + 2, y) - e, height(x, y + 2) - e) / 2;
        const every = 0.036;
        const k = e / every;
        const near = (Math.abs(k - Math.round(k)) * every) / Math.max(1e-5, slope);
        const index = Math.round(k) % 5 === 0;
        put(o, 160, 88, 40, 0.88 * Math.max(0, Math.min(1, (index ? 2.7 : 1.5) - near + 0.4)));
        const s = Math.abs(x - stream(y)) / Math.hypot(1, (stream(y + 1) - stream(y)));
        put(o, 48, 122, 172, Math.max(0, Math.min(1, 5.4 - s)));
        const q = pond(x, y);
        if (q < 1) put(o, q > 0.94 ? 48 : 166, q > 0.94 ? 122 : 208, q > 0.94 ? 172 : 224, 1);
      }
      g.putImageData(img, 0, 0);
      g.strokeStyle = '#35302b';
      g.lineWidth = 5;
      g.strokeRect(m, m, w - m * 2, h - m * 2);
      g.lineWidth = 2;
      for (let i = 1; i < 4; i++) {
        g.strokeStyle = 'rgba(53,48,43,0.45)';
        g.beginPath();
        g.moveTo(m + ((w - 2 * m) * i) / 4 + 30, m);
        g.lineTo(m + ((w - 2 * m) * i) / 4 + 30, h - m);
        g.stroke();
      }
      // A track, a camp and a marked place.
      g.setLineDash([22, 13]);
      g.strokeStyle = '#35302b';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(m, h * 0.8);
      g.bezierCurveTo(w * 0.2, h * 0.52, w * 0.3, h * 0.72, w * 0.52, h * 0.5);
      g.bezierCurveTo(w * 0.68, h * 0.34, w * 0.8, h * 0.4, w - m, h * 0.22);
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = '#a8331f';
      g.lineWidth = 11;
      g.beginPath();
      g.arc(w * 0.79, h * 0.36, 44, 0.2, 6.6);
      g.stroke();
      g.beginPath();
      g.moveTo(w * 0.2 - 32, h * 0.3 - 32);
      g.lineTo(w * 0.2 + 32, h * 0.3 + 32);
      g.moveTo(w * 0.2 + 32, h * 0.3 - 32);
      g.lineTo(w * 0.2 - 32, h * 0.3 + 32);
      g.stroke();
      g.fillStyle = '#35302b';
      g.font = `700 34px ${SERIF}`;
      g.textAlign = 'center';
      g.fillText('FIELD STATION QUADRANGLE', w / 2, h - 18);
    },
  },
};

const printed = (name: string, rough: number): Finish => ({ color: 0xffffff, rough, print: name as PrintName });

export function fieldbook(k: Kit): void {
  const [w, h, d] = [0.135, 0.19, 0.03];
  const cover: Finish = { color: 0x7d3f29, rough: 0.55, grain: 'leather' };
  const board = (z: number) => k.plate([...arc(w / 2 - 0.008, -h / 2 + 0.008, 0.008, -Math.PI / 2, 0, 6), ...arc(w / 2 - 0.008, h / 2 - 0.008, 0.008, 0, Math.PI / 2, 6), [-w / 2, h / 2], [-w / 2, -h / 2]], 0.0032, cover, [0, 0, z], undefined, 0.0012);
  board(d / 2);
  board(-d / 2);
  // Rounded spine with raised bands.
  k.sheet(14, 24, (u, v) => {
    const a = -Math.PI / 2 - Math.PI * u;
    const band = 0.0012 * Math.max(...[0.16, 0.36, 0.64, 0.84].map((b) => Math.exp(-(((v - b) * 60) ** 2))));
    return [-w / 2 + Math.cos(a) * (0.008 + band), (v - 0.5) * h, -Math.sin(a) * (d / 2 + 0.0016 + band)];
  }, cover);
  // Pages: a stack that has been wet and dried, fatter than when it was bought.
  const page: Finish = { color: 0xe9dcb8, rough: 0.9, grain: 'paper' };
  const lines = (_: number, v: number): V3 => {
    const q = 0.72 + 0.3 * noise3(3, v * 46, 1);
    return [q, q * 0.98, q * 0.93];
  };
  const depth = d - 0.0036;
  k.sheet(26, 46, (u, v) => [w / 2 - 0.0055 + 0.0012 * Math.sin(v * 40), (u - 0.5) * (h - 0.011), (v - 0.5) * depth], page, { tint: lines });
  k.sheet(26, 46, (u, v) => [(0.5 - u) * (w - 0.008) - 0.001, h / 2 - 0.0055 + 0.0008 * Math.sin(v * 37), (v - 0.5) * depth], page, { tint: lines });
  k.sheet(26, 46, (u, v) => [(u - 0.5) * (w - 0.008) - 0.001, -h / 2 + 0.0055 + 0.0008 * Math.sin(v * 33), (v - 0.5) * depth], page, { tint: lines });
  const top = d / 2 + 0.0018;
  // Label, corners, and a band to keep it shut.
  k.sheet(1, 1, (u, v) => [-0.006 + (u - 0.5) * 0.086, 0.034 + (v - 0.5) * 0.05, top + 0.0002], printed('cover', 0.85));
  for (const s of [-1, 1]) k.plate([[w / 2 - 0.028, (s * h) / 2], [w / 2 + 0.0006, (s * h) / 2], [w / 2 + 0.0006, (s * h) / 2 - s * 0.028]] as V2[], 0.0014, F.brass, [0, s * 0.0006, top], undefined, 0.0004);
  const band: Finish = { color: 0x33352b, rough: 0.9, grain: 'weave' };
  k.sheet(1, 20, (u, v) => [0.036 + 0.007 * u, (v - 0.5) * (h + 0.002), top + 0.0009 - 0.0016 * Math.abs(v * 2 - 1) ** 14], band, { metres: [0.007, h] });
  k.sheet(1, 6, (u, v) => [0.036 + 0.007 * u, -h / 2 - 0.0012, top - v * (d + 0.003)], band, { metres: [0.007, d] });
  // Ribbon, and a fern pressed between the pages.
  k.sheet(2, 14, (u, v) => [0.004 + 0.007 * u + 0.012 * v * v, -h / 2 + 0.01 - 0.05 * v, 0.004 - 0.012 * v + 0.002 * Math.sin(v * 9)], { color: 0xa4382a, rough: 0.7 });
  const frond: Finish = { color: 0x6f8f45, rough: 0.7, grain: 'leaf', through: 'thin', veins: 'blueberry' };
  k.tube([[0.02, 0.07, 0.006], [0.034, 0.108, 0.006], [0.042, 0.134, 0.004]], (t) => 0.0011 * (1 - 0.6 * t), { color: 0x6c7a3c, rough: 0.7 }, { sides: 6 });
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const t = i / 9;
    blade(k, 'blueberry', frond, [0.026 + 0.016 * t, 0.088 + 0.045 * t, 0.006 - 0.002 * t], [s * 0.9 + 0.2, 0.55, 0], [0, 0, 1], { size: 0.0205 * (1 - 0.62 * t), curl: 0.2, fold: 0.1 });
  }
  // A pencil slipped under the band.
  k.group([0.0285, -0.012, top + 0.0044], [0, 0.02, -0.13], () => pencil(k));
}

function pencil(k: Kit): void {
  const r = 0.0043;
  const wood: Finish = { color: 0xd9b27c, rough: 0.7, grain: 'wood' };
  const paint: Finish = { color: 0xc98a1e, rough: 0.32, grain: 'enamel' };
  const hex = (y0: number, y1: number, r0: number, r1: number, f: Finish) => {
    for (let i = 0; i < 6; i++) {
      const [a, b] = [(i * Math.PI) / 3, ((i + 1) * Math.PI) / 3];
      k.sheet(1, 1, (u, v) => {
        const q = r0 + (r1 - r0) * v;
        return [(Math.sin(a) * (1 - u) + Math.sin(b) * u) * q, y0 + (y1 - y0) * v, (Math.cos(a) * (1 - u) + Math.cos(b) * u) * q];
      }, f);
    }
  };
  hex(-0.07, 0.056, r, r, paint);
  k.turn([[r * 0.98, 0.055], [0.0012, 0.072]], wood, undefined, undefined, 18);
  k.turn([[0.0013, 0.0716], [0.0001, 0.0764]], { color: 0x33333a, rough: 0.4 }, undefined, undefined, 12);
  k.turn([[r * 1.04, -0.081], [r * 1.04, -0.069]], F.brass, undefined, undefined, 18);
  k.turn([[0, -0.0885], [r * 0.9, -0.0875], [r, -0.0805]], { color: 0xb5645a, rough: 0.9 }, undefined, undefined, 18);
}

export function map(k: Kit): void {
  const [w, h] = [0.36, 0.25];
  const panels = 4;
  const paper: Finish = printed('map', 0.8);
  // Opened along its long folds and standing up a little at each.
  const at = (u: number, v: number): V3 => {
    const p = u * panels;
    const i = Math.min(panels - 1, Math.floor(p));
    const f = p - i;
    const up = i % 2 === 0 ? f : 1 - f;
    const soft = up - 0.05 * Math.sin(up * Math.PI * 2);
    const run = 0.9;
    const cross = Math.exp(-(((v - 0.5) * 34) ** 2)) * 0.0022;
    return [(u - 0.5) * w * run, (v - 0.5) * h + 0.0 * u, soft * 0.034 - cross + 0.006 * Math.sin(v * 3 + u * 2) + 0.012 * Math.max(0, u - 0.9) * (1 - v) * 6];
  };
  k.sheet(80, 24, (u, v) => {
    const p = at(u, v);
    return [p[0], p[1], p[2] + 0.0004];
  }, paper, {
    tint: (u, v) => {
      const p = u * panels;
      const crease = Math.exp(-(((p - Math.round(p)) * 40) ** 2)) + 0.7 * Math.exp(-(((v - 0.5) * 80) ** 2));
      return [1 + 0.12 * crease, 1 + 0.12 * crease, 1 + 0.14 * crease];
    },
  });
  k.sheet(80, 24, (u, v) => at(1 - u, v), { color: 0xeee4c9, rough: 0.9, grain: 'paper' });
}

/* ---------------------------------------------------------------- light and shelter */

export function flashlight(k: Kit, state: string): void {
  const shell: Finish = { color: 0xc3c5c4, rough: 0.25, metal: 1, grain: 'steel' };
  const dark: Finish = { color: 0x2e2f2b, rough: 0.5, grain: 'enamel' };
  const flutes = (y0: number, y1: number, r: number, n: number, f: Finish) =>
    k.sheet(n * 6, 2, (u, v) => {
      const a = u * Math.PI * 2;
      const q = r - 0.0011 * (0.5 - 0.5 * Math.cos(a * n)) ** 3;
      return [Math.sin(a) * q, y0 + (y1 - y0) * v, Math.cos(a) * q];
    }, f, { rest: (u, v) => [Math.sin(u * 6.283) * r, y0 + (y1 - y0) * v, Math.cos(u * 6.283) * r] });
  // Tail cap, barrel, neck and flared head.
  k.turn([[0, -0.106], [0.0145, -0.106], [0.0192, -0.1035], [0.0205, -0.099], [0.0205, -0.076], [0.0195, -0.074]], shell, undefined, undefined, 48);
  for (const y of [-0.095, -0.0885, -0.082]) k.turn([[0.0206, y - 0.0016], [0.0216, y - 0.0008], [0.0216, y + 0.0008], [0.0206, y + 0.0016]], shell, undefined, undefined, 48);
  flutes(-0.074, 0.036, 0.0192, 22, dark);
  k.turn([[0.0196, 0.034], [0.0208, 0.036], [0.0208, 0.047], [0.0204, 0.05], [0.0238, 0.062], [0.031, 0.077], [0.0345, 0.083]], shell, undefined, undefined, 56);
  flutes(0.083, 0.1, 0.0362, 30, shell);
  k.turn([[0.0345, 0.083], [0.0362, 0.0832]], shell, undefined, undefined, 56);
  k.turn([[0.0362, 0.1], [0.0358, 0.1024], [0.0335, 0.103], [0.0318, 0.1005]], shell, undefined, undefined, 56);
  k.ring(0.0085, 0.0014, F.bright, [0, -0.113, 0], [0, 0.6, 0], 24);
  // Slide switch.
  k.box(0.012, 0.036, 0.006, F.bright, [0, 0.004, 0.0195], undefined, 0.002);
  k.box(0.0075, 0.012, 0.0062, { color: 0xb5261b, rough: 0.35 }, [0, 0.0125, 0.0225], undefined, 0.002);
  const lit = state !== 'off';
  const red = state === 'red';
  // Reflector, bulb and glass. A lit lens is simply bright.
  k.turn([[0.004, 0.072], [0.012, 0.0785], [0.022, 0.0885], [0.0318, 0.1]].reverse() as V2[], { ...F.bright, rough: 0.08, color: 0xf1f1ec }, undefined, undefined, 56);
  k.ball(0.0042, { color: 0xfff2cc, rough: 0.2 }, [0, 0.08, 0]);
  if (lit) {
    k.sheet(40, 12, (u, v) => {
      const q = 0.0314 * Math.max(1e-3, 1 - v);
      return [Math.sin(u * 6.2832) * q, 0.0985 + 0.0022 * v, Math.cos(u * 6.2832) * q];
    }, { color: red ? 0xff2a14 : 0xffe6a4, rough: 0.1, glow: red ? 3.6 : 4.4 }, {
      tint: (_, v) => {
        const q = 0.34 + 0.75 * v ** 0.8 + 0.1 * Math.sin(v * 26);
        return red ? [q, q * (0.5 + 0.9 * v * v), q * 0.7] : [q, q, q];
      },
    });
  } else k.turn([[0.0318, 0.0992], [0.016, 0.1012], [0, 0.1018]], { color: 0xffffff, rough: 0.03, alpha: 0.05, through: 'plate' }, undefined, undefined, 48);
}

/** The light camp's ridge tent, in little: high at the door, low at the foot, guyed out and pegged. */
export function tent(k: Kit): void {
  const s = 0.1;
  const [L, front, back, wide, rear] = [1.15, 1.14, 0.74, 0.76, 0.56];
  const cloth: Finish = { color: 0xd6cb9a, rough: 0.9, grain: 'weave' };
  const trim: Finish = { color: 0x6f7a52, rough: 0.9, grain: 'weave' };
  const ridge = (u: number) => back + (front - back) * u - 0.05 * Math.sin(Math.PI * u);
  const half = (u: number) => rear + (wide - rear) * u;
  const p = (a: number, b: number, h: number): V3 => [b * s, h * s, a * s];
  for (const side of [-1, 1]) {
    const wall = (u: number, v: number): V3 => {
      const pull = Math.sin(u * Math.PI * 2) ** 2;
      return p(-L + 2 * L * u + (u > 0.99 ? 0.16 * (1 - v) : 0), side * (half(u) * v - (0.05 + 0.025 * pull) * Math.sin(Math.PI * v)), ridge(u) * (1 - v) - 0.05 * Math.sin(Math.PI * v) + v * (0.02 + 0.045 * pull));
    };
    k.sheet(24, 18, wall, cloth, { metres: [0.23, 0.15], tint: (u, v) => {
      const seam = v < 0.03 || Math.abs(u - 0.5) < 0.012 ? 0.72 : 1;
      const damp = 1 - 0.28 * Math.max(0, v - 0.75) * 4;
      return [seam * damp, seam * damp, seam * damp * 0.98];
    } });
    k.sheet(24, 2, (u, v) => {
      const a = wall(u, 0.93 + 0.07 * v);
      return [a[0] + side * 0.0006, a[1] + 0.0006, a[2]];
    }, trim, { metres: [0.23, 0.02] });
    // The door flap, tied back in a roll.
    k.tube([0.03, 0.2, 0.42, 0.62, 0.84].map((v): V3 => p(L + 0.14 * (1 - v), side * (half(1) * v - 0.05 * Math.sin(Math.PI * v) + 0.015), ridge(1) * (1 - v) - 0.02)), (t) => 0.0022 + 0.0034 * Math.sin(Math.PI * Math.min(1, t * 1.05)), { ...cloth, color: 0xe2d8ac }, { sides: 9, steps: 20 });
    for (const u of [0.02, 0.5, 0.98]) {
      const a = p(-L + 2 * L * u, side * (half(u) + 0.12), 0);
      k.tube([p(-L + 2 * L * u, side * half(u), 0.05), [a[0], 0.0015, a[2]]], 0.0007, F.cord, { sides: 5 });
      k.tube([[a[0] - side * 0.001, 0.006, a[2]], [a[0] + side * 0.002, -0.001, a[2]]], 0.0013, F.bright, { sides: 6 });
    }
    k.tube([p(0.05, side * half(0.5) * 0.45, ridge(0.5) * 0.52), p(0.05, side * (half(0.5) + 0.5), 0.01)], 0.0009, F.cord, { sides: 5 });
    k.tube([p(0.05, side * (half(0.5) + 0.5), 0.07), p(0.05, side * (half(0.5) + 0.53), 0)], 0.0014, F.bright, { sides: 6 });
  }
  k.sheet(8, 8, (u, v) => p(-L - 0.3 * Math.sin((v * Math.PI) / 2) * Math.cos((u - 0.5) * Math.PI), (u * 2 - 1) * rear * v, ridge(0) * (1 - v)), cloth, { metres: [0.1, 0.09] });
  const pole: Finish = { color: 0x9a6f42, rough: 0.6, grain: 'wood' };
  k.tube([p(L + 0.1, 0, 0), p(L + 0.13, 0, front + 0.1)], 0.0021, pole, { sides: 9 });
  k.ball(0.0028, F.brass, p(L + 0.13, 0, front + 0.11));
  k.tube([p(L + 0.13, 0, front + 0.04), p(L + 1.0, 0.1, 0.01)], 0.0009, F.cord, { sides: 5 });
  k.tube([p(L + 0.98, 0.1, 0.08), p(L + 1.04, 0.1, 0)], 0.0014, F.bright, { sides: 6 });
  // Groundsheet, and a bedroll just inside with a lantern's warmth on it.
  k.sheet(4, 4, (u, v) => p(-L + 2.1 * L * v, (u * 2 - 1) * half(v) * 0.95, 0.012), { color: 0x4c4a38, rough: 0.9, grain: 'weave' }, { metres: [0.14, 0.22] });
  k.group(p(0.55, 0, 0.17), [0, 0, Math.PI / 2], () => k.turn([[0, -0.042], [0.013, -0.042], [0.0155, -0.039], [0.0155, 0.039], [0.013, 0.042], [0, 0.042]], { color: 0xa65334, rough: 0.9, grain: 'weave' }, undefined, undefined, 24));
  for (const b of [-0.22, 0.22]) k.group(p(0.55, b, 0.17), [0, 0, Math.PI / 2], () => k.turn([[0.0158, -0.002], [0.0166, 0], [0.0158, 0.002]], F.leather, undefined, undefined, 24));
}

/* ---------------------------------------------------------------- planting */

export function trowel(k: Kit): void {
  const w = 0.03;
  const face = (z: number) => (u: number, v: number): V3 => {
    const s = u * 2 - 1;
    const point = v > 0.55 ? Math.sqrt(Math.max(0, 1 - ((v - 0.55) / 0.45) ** 2.4)) : 0.86 + 0.14 * Math.min(1, v * 4);
    return [s * w * Math.max(0.02, point), -0.13 * v, z + 0.011 * s * s * point + 0.006 * (1 - v)];
  };
  const steel: Finish = { color: 0xc4c5c2, rough: 0.3, metal: 0.95, grain: 'steel' };
  k.sheet(18, 26, face(0.0006), steel);
  k.sheet(18, 26, (u, v) => face(-0.0006)(1 - u, v), steel);
  k.tube([[0, -0.012, 0.006], [0, 0.016, 0.007], [0, 0.034, 0.014], [0, 0.052, 0.018]], 0.0046, F.steel, { sides: 12 });
  k.group([0, 0.046, 0.0175], [0.06, 0, 0], () => {
    k.turn([[0.0088, 0], [0.0098, 0.002], [0.0098, 0.012], [0.009, 0.014]], F.brass, undefined, undefined, 24);
    k.turn([[0.0085, 0.013], [0.0105, 0.02], [0.0122, 0.05], [0.0112, 0.078], [0.0132, 0.098], [0.0118, 0.107], [0.006, 0.111], [0, 0.112]], { color: 0xa5663a, rough: 0.42, grain: 'wood' }, undefined, undefined, 24);
  });
}

/** A slatted crate of young trees with a trowel leaning on it. */
export function kit(k: Kit): void {
  const [w, d, h] = [0.255, 0.115, 0.066];
  const slat: Finish = { color: 0xb98f5c, rough: 0.75, grain: 'wood' };
  /** A board, its grain running along it. */
  const board = (l: number, t: number, wide: number, at: V3, turn: V3) => k.group(at, turn, () => k.box(wide, l, t, slat, undefined, undefined, 0.0015));
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) board(w, 0.006, 0.027, [0, 0.018 + i * 0.033, (s * d) / 2], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) board(d, 0.009, h + 0.012, [(s * w) / 2, h / 2 + 0.006, 0], [0, Math.PI / 2, Math.PI / 2]);
  for (let i = 0; i < 4; i++) board(w, 0.005, 0.024, [0, 0.004, (i - 1.5) * 0.028], [Math.PI / 2, 0, Math.PI / 2]);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) for (const y of [-0.007, 0.007]) k.ball(0.0018, F.steel, [s * (w / 2 - 0.007), 0.018 + i * 0.033 + y, d / 2 + 0.003], [1, 1, 0.5]);
  const plants: Array<[string, number, number]> = [['sugar_maple', -0.079, 0.5], ['red_spruce', 0.002, 0], ['paper_birch', 0.08, 0.2]];
  for (const [id, x, turn] of plants) k.group([x, 0.069, 0], [0, turn, 0], () => {
    pot(k);
    seedling(k, id);
  }, 0.86);
  k.group([0.028, 0.072, 0.094], [-0.42, 0.12, -1.02], () => trowel(k), 1.12);
}

/** What stands in for anything unknown: something rolled in canvas and tied. */
export function bundle(k: Kit): void {
  k.group([0, 0.042, 0], [0, 0, Math.PI / 2], () => {
    k.sheet(60, 20, (u, v) => {
      const a = u * Math.PI * 4;
      const q = 0.03 + 0.008 * u + 0.0012 * Math.sin(v * 30 + a);
      const tie = 1 - 0.13 * (Math.exp(-(((v - 0.28) * 22) ** 2)) + Math.exp(-(((v - 0.72) * 22) ** 2)));
      return [Math.sin(a) * q * tie, (v - 0.5) * 0.2, Math.cos(a) * q * tie];
    }, F.canvas, { metres: [0.46, 0.2] });
    k.turn([[0, 0.094], [0.03, 0.094]], { ...F.canvas, color: 0x6d6245 });
    for (const y of [-0.044, 0.044]) for (const o of [-0.0024, 0.0024]) k.ring(0.0345, 0.0025, F.cord, [0, y + o, 0], [Math.PI / 2, 0, 0], 40);
  });
}

/* ---------------------------------------------------------------- brought in from the game */

/** Reads a canvas out of a node material. */
function sheetOf(material: THREE.Material): Sheet {
  let image: HTMLCanvasElement | undefined;
  (material as THREE.MeshStandardNodeMaterial).colorNode!.traverse((n) => {
    const t = n as unknown as { isTextureNode?: boolean; value?: THREE.Texture };
    if (t.isTextureNode && t.value) image = t.value.image as HTMLCanvasElement;
  });
  const g = image!.getContext('2d')!;
  return { w: image!.width, h: image!.height, data: g.getImageData(0, 0, image!.width, image!.height).data };
}

interface Reading {
  rough: number;
  metal: number;
  printed: boolean;
}

/** Takes a game mesh apart into the studio's finishes. `keep` sees the colour of each triangle and its place in the order. */
function adopt(k: Kit, mesh: THREE.Mesh, sheet: string, read: (i: number) => Reading, keep: (color: number, triangle: number) => boolean = () => true, change: (f: Finish) => Finish = (f) => f): void {
  EXTRA_SHEETS[sheet] ??= sheetOf(mesh.material as THREE.Material);
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const { position, normal, uv, color } = g.attributes;
  const groups = new Map<string, { f: Finish; at: number[] }>();
  const c = new THREE.Color();
  for (let i = 0; i < position.count; i += 3) {
    const hex = color ? c.setRGB(color.getX(i), color.getY(i), color.getZ(i)).getHex() : 0xffffff;
    if (!keep(hex, i / 3)) continue;
    const { rough, metal, printed: p } = read(i);
    const key = `${hex}:${rough.toFixed(2)}:${metal.toFixed(2)}:${p}`;
    const at = groups.get(key) ?? { f: change({ color: hex, rough, metal, print: p ? (sheet as PrintName) : undefined }), at: [] };
    groups.set(key, at);
    at.at.push(i, i + 1, i + 2);
  }
  mesh.updateMatrixWorld(true);
  for (const { f, at } of groups.values()) {
    const part = new THREE.BufferGeometry();
    for (const [name, a, n] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]] as Array<[string, THREE.BufferAttribute, number]>) {
      if (a) part.setAttribute(name, new THREE.Float32BufferAttribute(at.flatMap((i) => Array.from({ length: n }, (_, m) => a.getComponent(i, m))), n));
    }
    k.add(part.applyMatrix4(mesh.matrixWorld), f);
  }
}

const surface = (mesh: THREE.Mesh) => (i: number): Reading => {
  const s = mesh.geometry.attributes.surface;
  return { rough: s.getX(i), metal: s.getY(i), printed: true };
};

export function compass(k: Kit): void {
  const { body, bezel, needle, glass } = buildCompass(createCompassUniforms());
  bezel.rotation.z = 0.5;
  needle.rotation.z = 0.12;
  const brighter = (f: Finish): Finish => ({ ...f, color: new THREE.Color(f.color).multiplyScalar(f.color < 0x606060 ? 1.5 : 1).getHex() });
  k.group([0, 0, 0], [0, 0, 0], () => {
    // Of the body only the index mark is wanted, not the hand.
    adopt(k, body, 'compassInk', surface(body), (_, t) => t < 2);
    adopt(k, bezel, 'compassInk', surface(bezel), undefined, brighter);
    adopt(k, needle, 'compassInk', surface(needle));
    adopt(k, glass, 'compassPlate', surface(glass), undefined, (f) => ({ ...f, color: 0xf0f4ee, rough: 0.12, alpha: 0.04, haze: 0.22, through: 'plate' }));
  }, 0.001);
  // Only the plate is inked; the window above the dial must stay clear, and its edges catch the light.
  k.parts.filter((p) => p.finish.through === 'plate').forEach((p) => {
    p.geometry.computeBoundingBox();
    if (p.geometry.boundingBox!.max.z > 0.008) p.finish = { ...p.finish, print: undefined, alpha: 0.03, haze: 0 };
  });
  k.tube([[0.0266, -0.0385, 0.0012], [0.0282, -0.046, 0.003], [0.018, -0.0535, 0.0025], [-0.006, -0.0515, 0.002], [-0.024, -0.054, 0.002], [-0.02, -0.0615, 0.002], [0.004, -0.0625, 0.002], [0.027, -0.059, 0.002], [0.031, -0.047, 0.0032], [0.0268, -0.0372, 0.0034]], 0.0013, { color: 0xa9442f, rough: 0.95, grain: 'cord' }, { sides: 8, steps: 90 });
}

export function binoculars(k: Kit): void {
  const root = buildBinoculars(createBinocularUniforms());
  const body = root.children[0] as THREE.Mesh;
  root.scale.setScalar(1);
  const [glove, strap] = [0x8f7350, 0x5a3d26];
  const near = (a: number, b: number) => [16, 8, 0].every((s) => Math.abs(((a >> s) & 255) - ((b >> s) & 255)) < 3);
  k.group([0, 0, 0], [0, 0, 0], () => {
    adopt(k, body, 'glassesInk', surface(body), (c) => !near(c, glove) && !near(c, strap), (f) => ({ ...f, color: new THREE.Color(f.color).multiplyScalar(f.color < 0x606060 ? 2.5 : 1.2).getHex(), rough: f.rough * 0.9 }));
    for (const s of [-1, 1]) {
      k.turn([[0, 0.3], [9.4, 0], [10.8, -1]].reverse() as V2[], { color: 0x1c2746, rough: 0.04 }, [s * 32, 0, -7.5], [Math.PI / 2, 0, 0], 40);
      k.turn([[24.6, -1], [18, 1.2], [0, 3.6]], { color: 0x2a2f5c, rough: 0.03 }, [s * 60, 0, -147], [-Math.PI / 2, 0, 0], 48);
    }
  }, 0.001);
  // The strap, slipped off and lying in front.
  const leather: Finish = { color: 0x8a5a34, rough: 0.6, grain: 'leather' };
  k.tube([[-0.088, -0.002, -0.05], [-0.106, -0.018, -0.062], [-0.118, -0.04, -0.11], [-0.108, -0.066, -0.147], [-0.066, -0.092, -0.1492], [0, -0.1, -0.1494], [0.064, -0.088, -0.1492], [0.108, -0.062, -0.146], [0.12, -0.036, -0.108], [0.106, -0.016, -0.062], [0.088, -0.002, -0.05]], 0.0062, leather, { sides: 10, steps: 90, flat: 0.24, up: [0, 0, 1] });
  for (const s of [-1, 1]) k.ring(0.0056, 0.0013, F.brass, [s * 0.087, 0, -0.051], [Math.PI / 2, 0, 0], 18);
}

export function camera(k: Kit): void {
  const model = buildTrailCam();
  const r = 0.07;
  const deep = -r + 0.004;
  model.tie(Array.from({ length: 40 }, (_, i): [number, number] => [Math.cos((i / 40) * Math.PI * 2) * (r + 0.004), deep + Math.sin((i / 40) * Math.PI * 2) * (r + 0.004)]));
  model.root.updateMatrixWorld(true);
  for (const child of model.root.children) {
    const m = child as THREE.Mesh;
    adopt(k, m, 'cameraSkin', (i) => {
      const s = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry).attributes.finish;
      return { rough: s.getX(i), metal: s.getY(i), printed: s.getZ(i) > 0.5 };
    }, undefined, (f) => ({ ...f, color: f.print || f.color > 0x303030 ? f.color : new THREE.Color(f.color).multiplyScalar(1.5).getHex() }));
  }
  // A length of the trunk it is strapped to.
  const bark: Finish = { color: 0xa5937c, rough: 1, grain: 'bark' };
  const [y0, y1] = [-0.106, 0.108];
  const wide = (a: number, y: number) => {
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    const ridge = Math.min(0.4, Math.abs(noise3(x * 85, y * 17, z * 85) - 0.5) * 2) / 0.4;
    return r - 0.004 + 0.005 * ridge + 0.003 * fbm3(x * 20, y * 9, z * 20);
  };
  k.sheet(150, 90, (u, v) => {
    const a = u * Math.PI * 2;
    const y = y0 + (y1 - y0) * v;
    const q = wide(a, y);
    return [Math.sin(a) * q, y, deep + Math.cos(a) * q];
  }, bark, { rest: (u, v) => [Math.sin(u * 6.2832) * r, y0 + (y1 - y0) * v, Math.cos(u * 6.2832) * r] });
  for (const top of [true, false]) k.sheet(60, 24, (u, v) => {
    const a = (top ? 1 : -1) * u * Math.PI * 2;
    const q = wide(a, top ? y1 : y0) * (1 - v) + 1e-5;
    return [Math.sin(a) * q, top ? y1 : y0, deep + Math.cos(a) * q];
  }, { color: 0xd8b382, rough: 0.8 }, {
    tint: (u, v) => {
      if (v < 0.075) return [0.42, 0.34, 0.28];
      const q = 0.86 + 0.16 * Math.sin((v + 0.008 * Math.sin(u * 19)) * 90);
      return [q, q * 0.97, q * 0.9];
    },
  });
}

/** The leaf a hand lens is held over. */
export function specimen(k: Kit): void {
  blade(k, 'alder', { color: 0x6b9a48, rough: 0.5, grain: 'leaf', through: 'thin', veins: 'alder', deep: 1.6 }, [-0.062, 0.006, -0.012], [0.92, 0.38, 0], [0, 0, 1], { size: 0.142, curl: 0.12, fold: 0.06, ripple: 0.014 });
  k.tube([[-0.082, -0.01, -0.012], [-0.074, 0.0, -0.011], [-0.062, 0.006, -0.0115]], 0.0013, { color: 0x8a9a55, rough: 0.6 }, { sides: 8 });
  void leafShape;
}
