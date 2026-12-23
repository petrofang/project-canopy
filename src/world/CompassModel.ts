/**
 * The compass itself: a mirror-sighting baseplate compass of the 1960s pattern, modelled at true size in
 * millimetres. The dial lies in the xy plane, +y is the direction of travel and +z faces the reader.
 * Four meshes: body (lid, hinge, cord), bezel (ring, capsule floor, orienting arrow), needle and glass.
 */
import * as THREE from 'three/webgpu';
import { rnd, smoothstep as smooth } from '../nature/noise';
import {
  Fn, attribute, cameraProjectionMatrix, dot, float, length, max, mix, normalLocal, normalView, normalWorld, positionGeometry, positionLocal, positionView, positionViewDirection, positionWorldDirection,
  reflect, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';

export const BEZEL_RADIUS = 28.6;
const CAPSULE_RADIUS = 20.6;
const FLOOR_Z = 4.4;
const NEEDLE_Z = 6.6;
const NEEDLE_LENGTH = 17.6;
const NEEDLE_HALF_WIDTH = 2.5;
const HINGE = { y: 49, z: 4.6 };
const LID = { width: 62, height: 56, thickness: 3 };
const PLATE = { half: 32, bottom: -43, top: 47.5, thickness: 3 };
const SEGMENTS = 72;

/** How a surface behaves, as stored per vertex. */
const PLAIN = 0;
const MIRROR = 1;
const DIAL = 2;
const FLOOR = 3;

/** Which way parts of a mesh move on their own. */
const FIXED = 0;
const SHED = 1;
const HINGED = 2;

export type V2 = [number, number];
export type V3 = [number, number, number];

export interface Look {
  color: number;
  roughness: number;
  metalness?: number;
  /** Self-lit paint, 0 – 1. */
  glow?: number;
  kind?: number;
  part?: number;
}

/* --------------------------------------------------------------- artwork */

/** Atlas: the dial fills the left square, the lid and a plain worn patch share the right. */
const ATLAS_W = 2048;
const ATLAS_H = 1024;
const DIAL_SPAN = 60;
const dialUv = (x: number, y: number): V2 => [(x / DIAL_SPAN + 0.5) * 0.5, y / DIAL_SPAN + 0.5];
/** The worn patch, in millimetres. */
const wornUv = (a: number, b: number): V2 => [0.77 + (((a * 0.0031) % 0.2) + 0.2) % 0.2, 0.05 + (((b * 0.0062) % 0.36) + 0.36) % 0.36];
const lidUv = (x: number, v: number): V2 => [0.5 + ((x + 32) / 64) * 0.24, 0.02 + (v / 60) * 0.45];
/** Glove leather: `u` along the finger, `v` round it, with the seam at v = 0. */
const hideUv = (u: number, v: number): V2 => [0.505 + u * 0.49, 0.505 + v * 0.49];
const PLATE_W = 768;
const PLATE_H = 1080;
const plateUv = (x: number, y: number): V2 => [(x + PLATE.half) / (PLATE.half * 2), (y - PLATE.bottom) / (PLATE.top - PLATE.bottom)];

const FACE = '"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", Arial, sans-serif';

/** Cuts a mark into the surface: a dark lip toward the light and a pale one away from it, then the paint. */
export function engrave(g: CanvasRenderingContext2D, lip: number, paint: string, draw: () => void): void {
  g.save();
  g.translate(-lip, -lip);
  g.fillStyle = g.strokeStyle = 'rgba(0,0,0,0.75)';
  draw();
  g.translate(lip * 2, lip * 2);
  g.fillStyle = g.strokeStyle = 'rgba(255,255,255,0.13)';
  draw();
  g.translate(-lip, -lip);
  g.fillStyle = g.strokeStyle = paint;
  draw();
  g.restore();
}

export function grain(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, amount: number, seed: number): void {
  for (let i = 0; i < (w * h) / 26; i++) {
    const light = rnd(i * 1.7 + seed) > 0.5;
    g.fillStyle = `rgba(${light ? '255,255,250' : '0,0,0'},${amount * rnd(i * 3.1 + seed)})`;
    g.fillRect(x + rnd(i * 5.3 + seed) * w, y + rnd(i * 7.9 + seed) * h, 1 + rnd(i) * 1.6, 1 + rnd(i + 0.5) * 1.6);
  }
}

function drawDial(g: CanvasRenderingContext2D): void {
  const px = ATLAS_H / DIAL_SPAN;
  g.save();
  g.translate(ATLAS_H / 2, ATLAS_H / 2);
  const ring = (r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(0, 0, r * px, 0, Math.PI * 2);
    g.fill();
  };
  ring(30, '#23241f');
  // The outer edge of the ring is rubbed paler by thumbs.
  const worn = g.createRadialGradient(0, 0, 25.8 * px, 0, 0, 28.6 * px);
  worn.addColorStop(0, 'rgba(122,118,104,0)');
  worn.addColorStop(1, 'rgba(122,118,104,0.42)');
  ring(28.6, worn);

  const around = (deg: number, r: number, draw: () => void) => {
    g.save();
    g.rotate((deg * Math.PI) / 180);
    g.translate(0, -r * px);
    draw();
    g.restore();
  };
  const ink = '#ece7d6';
  for (let d = 0; d < 360; d += 2) {
    const long = d % 10 === 0;
    // A few marks have lost some of their paint.
    const alpha = rnd(d * 1.3) < 0.1 ? 0.55 : 0.95;
    around(d, 27.75, () => engrave(g, 0.9, `rgba(236,231,214,${alpha})`, () => {
      g.lineWidth = (long ? 0.42 : 0.24) * px;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, (long ? 1.9 : 1.05) * px);
      g.stroke();
    }));
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 30) {
    // The four letters stand where 0, 90, 180 and 270 would.
    if (d % 90 === 0) continue;
    g.font = `600 ${3.5 * px}px ${FACE}`;
    around(d, 24, () => engrave(g, 1, ink, () => g.fillText(String(d), 0, 0)));
  }
  for (const [d, letter] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']] as Array<[number, string]>) {
    g.font = `700 ${4.9 * px}px ${FACE}`;
    around(d, 23.7, () => engrave(g, 1.2, letter === 'N' ? '#e8604a' : '#f6f1e0', () => g.fillText(letter, 0, 0)));
  }

  // The capsule floor: aged ivory, darker toward the wall.
  const floor = g.createRadialGradient(0, 0, 4 * px, 0, 0, CAPSULE_RADIUS * px);
  floor.addColorStop(0, '#d9d3bd');
  floor.addColorStop(0.75, '#cfc8b0');
  floor.addColorStop(1, '#8d8772');
  ring(CAPSULE_RADIUS + 0.1, floor);
  g.save();
  g.beginPath();
  g.arc(0, 0, (CAPSULE_RADIUS - 0.4) * px, 0, Math.PI * 2);
  g.clip();
  // Orienting lines, red on the north half, to lay along a map's meridians.
  for (const x of [-15, -11, -7, 7, 11, 15]) {
    for (const north of [true, false]) {
      g.strokeStyle = north ? 'rgba(168,52,38,0.8)' : 'rgba(52,50,44,0.62)';
      g.lineWidth = 0.32 * px;
      g.beginPath();
      g.moveTo(x * px, north ? -21 * px : 0);
      g.lineTo(x * px, north ? 0 : 21 * px);
      g.stroke();
    }
  }
  g.restore();
  // Declination scale, forty degrees each way, read against the point of the orienting arrow.
  for (let d = -40; d <= 40; d += 2) {
    around(d, 19.9, () => {
      g.strokeStyle = 'rgba(40,38,34,0.85)';
      g.lineWidth = (d % 10 ? 0.14 : 0.26) * px;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, (d % 10 ? 0.7 : 1.3) * px);
      g.stroke();
    });
  }
  g.fillStyle = 'rgba(40,38,34,0.9)';
  g.font = `600 ${1.55 * px}px ${FACE}`;
  for (const d of [-40, -20, 20, 40]) around(d, 17.6, () => g.fillText(`${Math.abs(d)}${d < 0 ? 'W' : 'E'}`, 0, 0));
  g.font = `500 ${1.45 * px}px ${FACE}`;
  g.fillText('DECLINATION', 0, 9.2 * px);
  g.fillText('BALANCED FOR ZONE 1', 0, 16.8 * px);
  g.restore();
}

/** Old deerskin: pebbled grain, soft creases across the joints, darkened where it is handled, and a stitched seam. */
export function drawHide(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number): void {
  g.save();
  g.beginPath();
  g.rect(x0, y0, w, h);
  g.clip();
  g.fillStyle = '#cfcac2';
  g.fillRect(x0, y0, w, h);
  for (let i = 0; i < 90; i++) {
    const [x, y, r] = [x0 + rnd(i * 2.7) * w, y0 + rnd(i * 4.3) * h, 30 + rnd(i * 1.3) * 90];
    const blot = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd(i * 6.1) > 0.45;
    blot.addColorStop(0, dark ? 'rgba(52,38,26,0.2)' : 'rgba(255,248,232,0.2)');
    blot.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 9000; i++) {
    const [x, y, r] = [x0 + rnd(i * 1.9) * w, y0 + rnd(i * 3.7) * h, 1 + rnd(i) * 1.8];
    g.fillStyle = `rgba(40,28,18,${0.05 + rnd(i * 5.1) * 0.1})`;
    g.fillRect(x, y, r, r);
    g.fillStyle = `rgba(255,250,238,${0.06 + rnd(i * 5.9) * 0.12})`;
    g.fillRect(x - 1, y - 1, r, r * 0.7);
  }
  // Creases gather at the joints.
  for (let i = 0; i < 90; i++) {
    const joint = [0.3, 0.55, 0.78][i % 3] + (rnd(i * 3.3) - 0.5) * 0.12;
    const x = x0 + joint * w;
    const y = y0 + rnd(i * 7.1) * h;
    const long = 24 + rnd(i * 2.3) * 90;
    for (const [shift, style] of [[0, 'rgba(38,26,16,0.27)'], [2.2, 'rgba(255,246,228,0.15)']] as Array<[number, string]>) {
      g.strokeStyle = style;
      g.lineWidth = 1 + rnd(i) * 1.8;
      g.beginPath();
      g.moveTo(x + shift, y - long / 2);
      g.quadraticCurveTo(x + shift + (rnd(i * 9.7) - 0.5) * 26, y, x + shift + (rnd(i * 4.9) - 0.5) * 12, y + long / 2);
      g.stroke();
    }
  }
  for (const y of [y0 + h * 0.03, y0 + h * 0.97]) {
    g.fillStyle = 'rgba(34,23,14,0.55)';
    g.fillRect(x0, y - 2, w, 4);
    g.fillStyle = 'rgba(232,218,186,0.85)';
    for (let x = x0; x < x0 + w; x += 17) g.fillRect(x, y + (y < y0 + h / 2 ? 7 : -11), 10, 3.4);
  }
  g.restore();
}

function atlasTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = ATLAS_W;
  c.height = ATLAS_H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, ATLAS_W, ATLAS_H);
  drawDial(g);
  grain(g, 0, 0, ATLAS_H, ATLAS_H, 0.07, 3);

  // Lid, inner face: scuffed plastic round the mirror, seen as a tint over the vertex colour.
  const lx = ATLAS_W * 0.5;
  const ly = ATLAS_H * (1 - 0.47);
  const lw = ATLAS_W * 0.24;
  const lh = ATLAS_H * 0.45;
  g.fillStyle = '#d8d8d2';
  g.fillRect(lx, ly, lw, lh);
  grain(g, lx, ly, lw, lh, 0.16, 11);
  for (let i = 0; i < 46; i++) {
    g.strokeStyle = `rgba(255,255,248,${0.1 + rnd(i + 0.3) * 0.32})`;
    g.lineWidth = 0.6 + rnd(i) * 1.1;
    const x = lx + rnd(i * 2.1) * lw;
    const y = ly + rnd(i * 4.7) * lh;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd(i * 6.1) - 0.5) * 46, y + (rnd(i * 8.3) - 0.5) * 26);
    g.stroke();
  }
  // Worn patch for everything else.
  g.fillStyle = '#dcdcd6';
  g.fillRect(ATLAS_W * 0.76, ATLAS_H * 0.5, ATLAS_W * 0.24, ATLAS_H * 0.5);
  grain(g, ATLAS_W * 0.76, ATLAS_H * 0.5, ATLAS_W * 0.24, ATLAS_H * 0.5, 0.2, 29);
  drawHide(g, ATLAS_W * 0.5, 0, ATLAS_W * 0.5, ATLAS_H * 0.5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** What is printed on the clear baseplate: colour, with alpha where there is ink or a scratch. */
function plateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = PLATE_W;
  c.height = PLATE_H;
  const g = c.getContext('2d')!;
  const px = PLATE_W / (PLATE.half * 2);
  const at = (x: number, y: number): V2 => [(x + PLATE.half) * px, (PLATE.top - y) * px];
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = w * px;
    g.beginPath();
    g.moveTo(...at(x0, y0));
    g.lineTo(...at(x1, y1));
    g.stroke();
  };
  const text = (s: string, x: number, y: number, size: number, color: string, angle = 0) => {
    g.save();
    g.translate(...at(x, y));
    g.rotate(angle);
    g.font = `600 ${size * px}px ${FACE}`;
    g.fillStyle = color;
    g.fillText(s, 0, 0);
    g.restore();
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const ink = 'rgba(238,233,216,0.92)';
  const black = 'rgba(22,22,20,0.9)';
  // Millimetres down the left edge, sixteenths of an inch down the right.
  for (let i = 0; i <= 80; i++) line(-31.6, 40 - i, -31.6 + (i % 10 ? (i % 5 ? 1.5 : 2.2) : 3.1), 40 - i, 0.17, ink);
  for (let i = 1; i < 8; i++) text(String(i), -27.2, 40 - i * 10, 2.2, ink, -Math.PI / 2);
  text('mm', -28, 43.4, 1.9, ink);
  for (let i = 0; i <= 48; i++) line(31.6, 40 - i * 1.5875, 31.6 - (i % 16 ? (i % 4 ? 1.3 : 2.1) : 3.2), 40 - i * 1.5875, 0.17, ink);
  for (let i = 1; i < 3; i++) text(String(i), 27.2, 40 - i * 25.4, 2.2, ink, Math.PI / 2);
  text('in', 28, 43.4, 1.9, ink);
  // The direction of travel.
  const red = 'rgba(186,48,34,0.96)';
  line(0, 29, 0, 42, 0.9, red);
  g.fillStyle = red;
  g.beginPath();
  g.moveTo(...at(0, 46.6));
  g.lineTo(...at(-3.3, 40.6));
  g.lineTo(...at(0, 42));
  g.lineTo(...at(3.3, 40.6));
  g.fill();
  text('READ BEARING HERE', 13.6, 34.6, 1.75, ink);
  line(1.2, 33.4, 23.5, 33.4, 0.16, ink);
  text('FOLLOW ARROW', -12.4, 43.4, 1.75, ink);
  // Map scales along the foot of the plate.
  for (let i = 0; i <= 20; i++) line(-20 + i * 2, -42.4, -20 + i * 2, -42.4 + (i % 5 ? 1.2 : 2.2), 0.17, ink);
  text('1:24 000', -11, -38.4, 1.9, ink);
  text('0', -20, -38.4, 1.7, ink);
  text('1 km', 21.4, -38.4, 1.7, ink);
  text('M. THORNE', 0, -34.6, 2.3, black);
  // Years in a pocket with a knife.
  for (let i = 0; i < 120; i++) {
    const x = rnd(i * 3.3) * PLATE_W;
    const y = rnd(i * 5.9) * PLATE_H;
    const long = rnd(i * 1.1) ** 4 * 170 + 8;
    const a = (rnd(i * 7.7) - 0.5) * 2.2 + (rnd(i) > 0.7 ? 1.4 : 0);
    g.strokeStyle = `rgba(244,246,240,${0.05 + rnd(i * 9.1) * 0.17})`;
    g.lineWidth = 0.5 + rnd(i * 2.3) * 0.9;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * long, y + Math.sin(a) * long);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/* --------------------------------------------------------------- geometry */

/** Collects triangles with everything the shaders need at each corner. */
export class Mould {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uvs: number[] = [];
  private readonly color: number[] = [];
  /** Roughness, metalness, glow, kind. */
  private readonly surface: number[] = [];
  private readonly part: number[] = [];

  tri(p: [V3, V3, V3], n: [V3, V3, V3] | null, t: [V2, V2, V2] | null, look: Look): void {
    const flat = n ? null : new THREE.Triangle(...(p.map((v) => new THREE.Vector3(...v)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3])).getNormal(new THREE.Vector3());
    const c = new THREE.Color(look.color);
    for (let i = 0; i < 3; i++) {
      this.position.push(...p[i]);
      this.normal.push(...(n ? n[i] : (flat!.toArray() as V3)));
      this.uvs.push(...(t ? t[i] : wornUv(p[i][0] + p[i][2], p[i][1])));
      this.color.push(c.r, c.g, c.b);
      this.surface.push(look.roughness, look.metalness ?? 0, look.glow ?? 0, look.kind ?? PLAIN);
      this.part.push(look.part ?? FIXED);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, look: Look, n: [V3, V3, V3, V3] | null = null, t: [V2, V2, V2, V2] | null = null): void {
    this.tri([a, b, c], n && [n[0], n[1], n[2]], t && [t[0], t[1], t[2]], look);
    this.tri([a, c, d], n && [n[0], n[2], n[3]], t && [t[0], t[2], t[3]], look);
  }

  /** A ring turned about z between two (radius, height) points; `radius` may vary round the turn to knurl it. */
  band(from: V2, to: V2, segments: number, look: Look, options: { knurl?: number; uv?: (x: number, y: number) => V2 } = {}): void {
    const { knurl = 0, uv: map } = options;
    const slope = Math.atan2(from[0] - to[0], to[1] - from[1]);
    const at = (i: number, [r, z]: V2): V3 => {
      const a = (i / segments) * Math.PI * 2;
      const k = r - (i % 2 ? knurl : 0);
      return [Math.cos(a) * k, Math.sin(a) * k, z];
    };
    const out = (i: number): V3 => {
      const a = (i / segments) * Math.PI * 2;
      return [Math.cos(a) * Math.cos(slope), Math.sin(a) * Math.cos(slope), Math.sin(slope)];
    };
    for (let i = 0; i < segments; i++) {
      const p: [V3, V3, V3, V3] = [at(i, from), at(i + 1, from), at(i + 1, to), at(i, to)];
      this.quad(...p, look, knurl ? null : [out(i), out(i + 1), out(i + 1), out(i)], map ? (p.map((v) => map(v[0], v[1])) as [V2, V2, V2, V2]) : null);
    }
  }

  disc(r: number, z: number, segments: number, look: Look, map: ((x: number, y: number) => V2) | null = null, cx = 0, cy = 0): void {
    const up: V3 = [0, 0, 1];
    const at = (i: number): V3 => [cx + Math.cos((i / segments) * Math.PI * 2) * r, cy + Math.sin((i / segments) * Math.PI * 2) * r, z];
    for (let i = 0; i < segments; i++) {
      const p: [V3, V3, V3] = [[cx, cy, z], at(i), at(i + 1)];
      this.tri(p, [up, up, up], map ? (p.map((v) => map(v[0], v[1])) as [V2, V2, V2]) : null, look);
    }
  }

  /** A flat strip between two points on a level surface. */
  strip(a: V2, b: V2, width: number, z: number, look: Look): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / l) * width * 0.5;
    const ny = ((b[0] - a[0]) / l) * width * 0.5;
    this.quad([a[0] - nx, a[1] - ny, z], [b[0] - nx, b[1] - ny, z], [b[0] + nx, b[1] + ny, z], [a[0] + nx, a[1] + ny, z], look);
  }

  /** A slab with softened edges whose outline runs counterclockwise, seen from its +z side. */
  slab(outline: V2[], z0: number, z1: number, bevel: number, look: Look, map: (x: number, y: number) => V2, place: (p: V3) => V3 = (p) => p, edge: Look = look): void {
    const n = outline.length;
    const contour = outline.map(([x, y]) => new THREE.Vector2(x, y));
    const inner = contour.map((p, i) => {
      const a = contour[(i + n - 1) % n].clone().sub(p).normalize();
      const b = contour[(i + 1) % n].clone().sub(p).normalize();
      const inward = new THREE.Vector2(-(b.y - a.y), b.x - a.x).normalize();
      return p.clone().addScaledVector(inward, bevel);
    });
    const v = (p: THREE.Vector2, z: number): V3 => place([p.x, p.y, z]);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(inner, [])) this.tri([v(inner[a], z1), v(inner[b], z1), v(inner[c], z1)], null, [map(inner[a].x, inner[a].y), map(inner[b].x, inner[b].y), map(inner[c].x, inner[c].y)], look);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const t: [V2, V2, V2, V2] = [map(contour[i].x, contour[i].y), map(contour[j].x, contour[j].y), map(inner[j].x, inner[j].y), map(inner[i].x, inner[i].y)];
      this.quad(v(contour[i], z1 - bevel), v(contour[j], z1 - bevel), v(inner[j], z1), v(inner[i], z1), edge, null, t);
      this.quad(v(contour[i], z0), v(contour[j], z0), v(contour[j], z1 - bevel), v(contour[i], z1 - bevel), edge, null, [t[0], t[1], t[1], t[0]]);
    }
  }

  /** Something long and round along a curve; `size` gives its half-width and half-depth at each share of the way. */
  limb(points: V3[], size: (t: number) => V2, rings: number, sides: number, look: (ring: number, side: number) => Look, tip = false, leather = false): void {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const ring = (i: number) => {
      const t = i / rings;
      const c = curve.getPointAt(t);
      const along = curve.getTangentAt(t);
      const side = new THREE.Vector3().crossVectors(along, new THREE.Vector3(0, 0, 1)).normalize();
      const over = new THREE.Vector3().crossVectors(side, along);
      const [w, h] = size(t);
      return Array.from({ length: sides + 1 }, (_, k): [V3, V3] => {
        const a = (k / sides) * Math.PI * 2;
        const p = c.clone().addScaledVector(side, Math.cos(a) * w).addScaledVector(over, Math.sin(a) * h);
        const n = side.clone().multiplyScalar(Math.cos(a) / w).addScaledVector(over, Math.sin(a) / h).normalize();
        return [p.toArray() as V3, n.toArray() as V3];
      });
    };
    let last = ring(0);
    for (let i = 1; i <= rings; i++) {
      const next = ring(i);
      for (let k = 0; k < sides; k++) this.quad(last[k][0], next[k][0], next[k + 1][0], last[k + 1][0], look(i, k), [last[k][1], next[k][1], next[k + 1][1], last[k + 1][1]], leather ? [hideUv((i - 1) / rings, k / sides), hideUv(i / rings, k / sides), hideUv(i / rings, (k + 1) / sides), hideUv((i - 1) / rings, (k + 1) / sides)] : null);
      last = next;
    }
    if (!tip) return;
    const end = curve.getPointAt(1);
    const out = curve.getTangentAt(1);
    const [w, h] = size(1);
    const apex = end.clone().addScaledVector(out, Math.min(w, h) * 0.55).toArray() as V3;
    for (let k = 0; k < sides; k++) this.tri([last[k][0], apex, last[k + 1][0]], [last[k][1], out.toArray() as V3, last[k + 1][1]], leather ? [hideUv(0.97, k / sides), hideUv(1, 0.5), hideUv(0.97, (k + 1) / sides)] : null, look(rings, k));
  }

  /** A pin or barrel along x. */
  barrel(x0: number, x1: number, y: number, z: number, r: number, sides: number, look: Look): void {
    const at = (k: number, x: number): V3 => [x, y + Math.cos((k / sides) * Math.PI * 2) * r, z + Math.sin((k / sides) * Math.PI * 2) * r];
    const out = (k: number): V3 => [0, Math.cos((k / sides) * Math.PI * 2), Math.sin((k / sides) * Math.PI * 2)];
    for (let k = 0; k < sides; k++) {
      this.quad(at(k, x0), at(k + 1, x0), at(k + 1, x1), at(k, x1), look, [out(k), out(k + 1), out(k + 1), out(k)]);
      this.tri([[x1, y, z], at(k, x1), at(k + 1, x1)], null, null, look);
      this.tri([[x0, y, z], at(k + 1, x0), at(k, x0)], null, null, look);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const set = (name: string, data: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    set('position', this.position, 3);
    set('normal', this.normal, 3);
    set('uv', this.uvs, 2);
    set('color', this.color, 3);
    set('surface', this.surface, 4);
    set('part', this.part, 1);
    return g;
  }
}

function roundedRect(x0: number, y0: number, x1: number, y1: number, r: number, steps = 4): V2[] {
  const out: V2[] = [];
  for (const [cx, cy, a0] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]]) {
    for (let i = 0; i <= steps; i++) {
      const a = ((a0 + (i / steps) * 90) * Math.PI) / 180;
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return out;
}

const BLACK: Look = { color: 0x2b2c27, roughness: 0.62 };
const BRASS: Look = { color: 0x9c7a3f, roughness: 0.38, metalness: 0.9 };
const LUME: Look = { color: 0xb9c79a, roughness: 0.6, glow: 1 };
const SIGNAL_RED = 0xa82a1c;

function bezelGeometry(): THREE.BufferGeometry {
  const m = new Mould();
  const ring: Look = { color: 0xffffff, roughness: 0.55, kind: DIAL };
  m.band([28.2, 3.1], [29, 3.9], SEGMENTS, BLACK);
  m.band([29.1, 3.9], [29.1, 9.2], SEGMENTS, { ...BLACK, color: 0x35362f, roughness: 0.5 }, { knurl: 0.75 });
  m.band([28.8, 9.2], [27.9, 10], SEGMENTS, { ...BLACK, color: 0x4a4a42, roughness: 0.45 });
  m.band([27.9, 10], [CAPSULE_RADIUS, 9], SEGMENTS, ring, { uv: dialUv });
  m.band([CAPSULE_RADIUS, 9], [CAPSULE_RADIUS, FLOOR_Z], SEGMENTS, { color: 0x6d6a5b, roughness: 0.7 });
  m.disc(CAPSULE_RADIUS, FLOOR_Z, SEGMENTS, { color: 0xffffff, roughness: 0.75, kind: FLOOR }, dialUv);
  // The shed: a hollow arrow just wide enough for the needle.
  const shed: Look = { color: SIGNAL_RED, roughness: 0.6, kind: FLOOR, part: SHED };
  const z = FLOOR_Z + 0.25;
  m.strip([-3.7, -14.5], [-3.7, 11.2], 0.85, z, shed);
  m.strip([3.7, -14.5], [3.7, 11.2], 0.85, z, shed);
  m.strip([-6.6, 10.6], [0, 18.2], 0.95, z, shed);
  m.strip([0, 18.2], [6.6, 10.6], 0.95, z, shed);
  m.strip([-6.9, 11.1], [-3.3, 11.1], 0.85, z, shed);
  m.strip([3.3, 11.1], [6.9, 11.1], 0.85, z, shed);
  for (const x of [-3.7, 3.7]) m.strip([x, 5.5], [x, 9], 1.3, z + 0.1, { ...LUME, part: SHED });
  // The declination screw, at the south of the dial.
  m.band([1.75, FLOOR_Z], [1.55, FLOOR_Z + 1], 12, { ...BRASS, part: SHED });
  m.disc(1.55, FLOOR_Z + 1, 12, { ...BRASS, part: SHED });
  m.strip([-1.3, 0], [1.3, 0], 0.4, FLOOR_Z + 1.06, { color: 0x1c1710, roughness: 0.9, part: SHED });
  return m.build();
}

function needleGeometry(): THREE.BufferGeometry {
  const m = new Mould();
  const half = (sign: 1 | -1, look: Look) => {
    const tip: V3 = [0, NEEDLE_LENGTH * sign, NEEDLE_Z];
    const ridge: V3 = [0, 0, NEEDLE_Z + 0.75];
    const left: V3 = [-NEEDLE_HALF_WIDTH * sign, 0, NEEDLE_Z];
    const right: V3 = [NEEDLE_HALF_WIDTH * sign, 0, NEEDLE_Z];
    m.tri([ridge, tip, left], null, null, look);
    m.tri([ridge, right, tip], null, null, look);
    const drop = (p: V3): V3 => [p[0], p[1], p[2] - 0.35];
    m.quad(drop(tip), drop(left), left, tip, look);
    m.quad(drop(right), drop(tip), tip, right, look);
  };
  half(1, { color: 0xb3261a, roughness: 0.42 });
  half(-1, { color: 0x3a3f45, roughness: 0.34, metalness: 0.55 });
  // A dab of lume near the red end.
  const y = 11.2;
  const lift = NEEDLE_Z + 0.42;
  m.quad([0, y - 2.2, lift], [0.62, y, lift], [0, y + 2.6, lift], [-0.62, y, lift], LUME);
  m.band([1.9, NEEDLE_Z + 0.2], [1.6, NEEDLE_Z + 1.2], 14, BRASS);
  m.band([1.6, NEEDLE_Z + 1.2], [0.55, NEEDLE_Z + 1.75], 14, BRASS);
  m.disc(0.55, NEEDLE_Z + 1.75, 8, { color: 0x6e1420, roughness: 0.15 });
  return m.build();
}

/** Puts a point of the closed-flat lid (x across, y out from the hinge, z toward the mirror side) at its hinge. */
const onLid = ([x, y, z]: V3): V3 => [x, HINGE.y + y, HINGE.z + z];

/** A left hand in an old leather glove, cradling the plate from below: thumb over one edge, fingers round the other. */
function hand(m: Mould): void {
  const leather = (): Look => ({ color: 0x8f7350, roughness: 0.8 });
  /** Rounds off the last part of a finger. */
  const round = (t: number) => Math.sqrt(1 - 0.8 * Math.max(0, (t - 0.76) / 0.24) ** 2);
  m.limb([[2, 6, -15], [1, -26, -17], [-3, -58, -21], [-7, -92, -33], [-10, -132, -54]], (t) => [36 - 9 * smooth(0.3, 0.65, t) + 7 * smooth(0.72, 0.8, t), 11 + 9 * smooth(0.2, 0.7, t)], 7, 9, leather, false, true);
  m.limb([[-14, -84, -26], [-32, -64, -19], [-39.5, -47, -7], [-35.5, -32, 5], [-26.5, -21, 9.4]], (t) => [(11.5 - 2.6 * t) * round(t), (11 - 4.2 * t) * round(t)], 9, 8, leather, true, true);
  for (const [y, reach] of [[-1, 0], [-19, 1.5], [-36.5, -1]]) {
    m.limb([[20, y - 6, -15], [35, y - 3, -14.5], [43, y - 1, -6], [42, y, 3.6], [33 - reach, y + 0.5, 7.8]], (t) => [(9 - 0.8 * t) * round(t), (8.2 - 2.4 * t) * round(t)], 7, 9, leather, true, true);
  }
}

function bodyGeometry(): THREE.BufferGeometry {
  const m = new Mould();
  const half = LID.width / 2;
  const lid: Look = { color: 0x33352c, roughness: 0.58, part: HINGED };
  const outline = roundedRect(-half, 1.5, half, LID.height, 5);
  // The sighting notch, cut into the far edge between the two top corners.
  outline.splice(10, 0, [3.4, LID.height], [0, LID.height - 4.6], [-3.4, LID.height]);
  m.slab(outline, -LID.thickness / 2, LID.thickness / 2, 0.7, lid, lidUv, onLid, { ...lid, color: 0x55564a, roughness: 0.5 });
  const mirror: Look = { color: 0xffffff, roughness: 0.07, metalness: 0, kind: MIRROR, part: HINGED };
  const top = LID.thickness / 2;
  const glass = roundedRect(-half + 5, 6, half - 5, LID.height - 8.5, 2.5, 3);
  const up: V3 = [0, 0, 1];
  for (const t of THREE.ShapeUtils.triangulateShape(glass.map((p) => new THREE.Vector2(...p)), [])) {
    const p = t.map((i): V3 => [glass[i][0], glass[i][1], top + 0.15]);
    m.tri([onLid(p[0]), onLid(p[1]), onLid(p[2])], [up, up, up], [lidUv(p[0][0], p[0][1]), lidUv(p[1][0], p[1][1]), lidUv(p[2][0], p[2][1])], mirror);
  }
  // Sighting line down the mirror, and two glowing dots beside the notch to aim by at night.
  const mark = (a: V2, b: V2, width: number, look: Look) => {
    const [x0, y0] = a;
    const [x1, y1] = b;
    const w = width / 2;
    m.quad(onLid([x0 - w, y0, top + 0.3]), onLid([x1 + w, y0, top + 0.3]), onLid([x1 + w, y1, top + 0.3]), onLid([x0 - w, y1, top + 0.3]), { ...look, part: HINGED });
  };
  mark([0, 6], [0, LID.height - 8.5], 0.4, { color: 0x14140f, roughness: 0.6 });
  for (const x of [-5.6, 5.6]) mark([x, LID.height - 5.4], [x, LID.height - 3.2], 1.8, LUME);

  for (const [a, b] of [[-29, -13], [13, 29]]) m.barrel(a, b, HINGE.y, HINGE.z, 2.3, 9, { ...BLACK, color: 0x3a3b33 });
  m.barrel(-13.4, 13.4, HINGE.y, HINGE.z, 0.95, 7, BRASS);
  // The index mark at which bearings are read.
  m.quad([-1.1, 29.4, 5.6], [1.1, 29.4, 5.6], [0.7, 34.6, 3.6], [-0.7, 34.6, 3.6], LUME);

  // A cord through the corner of the plate, going back over the wrist to the neck.
  const strands = (a: number, b: number) => (ring: number, side: number): Look => ({ color: (ring + side) % 2 ? a : b, roughness: 0.95 });
  m.barrel(24.6, 28.6, -37.5, 3.4, 1.7, 7, BRASS);
  const round = (r: number) => (): V2 => [r, r];
  m.limb([[26.6, -36, 1.5], [27, -38.5, 5.6], [25, -44, 5.4], [21, -54, 4], [18, -70, 0], [20, -90, -10], [26, -112, -26]], round(1.15), 17, 4, strands(0x7a4030, 0x55281e));
  m.limb([[26.6, -36, 1.5], [28.6, -39.5, 4.6], [28, -46, 4.4], [24, -57, 3], [22, -72, -2], [25, -92, -14], [33, -112, -30]], round(1.15), 14, 4, strands(0x6d382a, 0x4c231a));
  hand(m);
  return m.build();
}

function glassGeometry(): THREE.BufferGeometry {
  const m = new Mould();
  const clear: Look = { color: 0xffffff, roughness: 0.04 };
  m.slab(roundedRect(-PLATE.half, PLATE.bottom, PLATE.half, PLATE.top, 5), 0, PLATE.thickness, 0.8, clear, plateUv, undefined, { ...clear, glow: 1 });
  // The capsule's window, very slightly domed.
  const window: Look = { ...clear, kind: DIAL };
  m.band([CAPSULE_RADIUS + 0.4, 9.05], [CAPSULE_RADIUS * 0.72, 9.75], 40, window, { uv: dialUv });
  m.disc(CAPSULE_RADIUS * 0.72, 9.75, 40, window, dialUv);
  return m.build();
}

/* --------------------------------------------------------------- materials */

/** Values the compass updates every frame. */
export const createCompassUniforms = () => ({
  /** Angles of the needle and shed as seen on the bezel (radians, counterclockwise), and the lid from flat open. */
  needleOnDial: uniform(0),
  shed: uniform(0),
  bezel: uniform(0),
  lid: uniform(1.3),
  /** The eye, in the compass's own millimetres. */
  eye: uniform(new THREE.Vector3(0, 0, 200)),
  /** Shift of the needle's shadow on the floor, turned with the bezel (mm). */
  shadow: uniform(new THREE.Vector2(0.8, -1.1)),
  bubble: uniform(new THREE.Vector2(0, 14)),
  night: uniform(0),
  /** Light from the sky and from the horizon, for reflections. */
  sky: uniform(new THREE.Vector3(0.4, 0.45, 0.5)),
  haze: uniform(new THREE.Vector3(0.4, 0.42, 0.42)),
  /** How closely trees stand round about, 0 – 1. */
  woods: uniform(0.7),
});
export type CompassUniforms = ReturnType<typeof createCompassUniforms>;

/** Share of the depth range set aside in front of the world, so the compass never sinks into a tree or a bank. */
const DEPTH_SHARE = 0.05;

const nearClip = Fn((builder: { renderer: THREE.WebGPURenderer }) => {
  const p = cameraProjectionMatrix.mul(positionView).toVar();
  const webgpu = builder.renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
  return vec4(p.xy, webgpu ? p.z.mul(DEPTH_SHARE) : p.z.add(p.w).mul(DEPTH_SHARE).sub(p.w), p.w);
}) as unknown as () => THREE.Node<'vec4'>;

const spin = (p: THREE.Node<'vec2'>, a: THREE.Node<'float'>) => vec2(p.x.mul(a.cos()).sub(p.y.mul(a.sin())), p.x.mul(a.sin()).add(p.y.mul(a.cos())));

/** 1 where `x` is under `edge`, fading to 0 over `soft` either side. */
const under = (edge: THREE.Node<'float'>, soft: number, x: THREE.Node<'float'>) => float(1).sub(smoothstep(edge.sub(soft), edge.add(soft), x));

/** The sky as a smooth surface would show it: haze at the horizon, brighter above, dark ground below. */
const skyIn = (u: CompassUniforms, dir: THREE.Node<'vec3'>) => {
  // Soft cloud above, and the dark uneven line of the woods all round.
  const cloud = dir.x.mul(5.1).add(dir.z.mul(2.3)).sin().mul(dir.z.mul(6.7).sub(dir.x.mul(1.9)).add(1).sin()).mul(0.12).add(1);
  const line = dir.x.mul(17).sin().add(dir.z.mul(23).sin()).add(dir.x.sub(dir.z).mul(41).sin().mul(0.6)).mul(0.05).add(0.3);
  const woods = float(1).sub(smoothstep(line.sub(0.05), line.add(0.05), dir.y)).mul(u.woods);
  const open = mix(u.haze.mul(0.22), mix(u.haze, u.sky, smoothstep(0.05, 0.75, dir.y)), smoothstep(-0.18, 0.06, dir.y)).mul(cloud);
  return mix(open, u.haze.mul(vec3(0.2, 0.24, 0.17)), woods);
};

function solidMaterial(u: CompassUniforms, atlas: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.fog = false;
  const surface = attribute<'vec4'>('surface', 'vec4');
  const kind = surface.w;
  const is = (k: number) => step(kind.sub(k).abs(), 0.5);
  const part = attribute<'float'>('part', 'float');

  mat.positionNode = Fn(() => {
    const p = positionLocal.toVar();
    const n = normalLocal.toVar();
    // The orienting arrow turns with the declination screw; the lid turns about its hinge.
    const shed = step(part.sub(SHED).abs(), 0.5);
    p.xy.assign(mix(p.xy, spin(p.xy, u.shed), shed));
    const lid = step(part.sub(HINGED).abs(), 0.5);
    const hinge = vec2(HINGE.y, HINGE.z);
    p.yz.assign(mix(p.yz, spin(p.yz.sub(hinge), u.lid).add(hinge), lid));
    n.yz.assign(mix(n.yz, spin(n.yz, u.lid), lid));
    normalLocal.assign(n);
    return p;
  })();
  mat.vertexNode = nearClip();

  const print = texture(atlas, uv());
  const tint = attribute<'vec3'>('color', 'vec3');
  // The needle's soft shadow on the floor.
  const onFloor = spin(positionGeometry.xy.sub(u.shadow), u.needleOnDial.negate());
  const reach = onFloor.y.abs().div(NEEDLE_LENGTH);
  const half = float(1).sub(reach).max(0).mul(NEEDLE_HALF_WIDTH);
  const shade = under(half.add(0.1), 0.75, onFloor.x.abs()).mul(step(reach, 1)).mul(0.42).mul(is(FLOOR));
  const wall = smoothstep(CAPSULE_RADIUS - 4.5, CAPSULE_RADIUS, length(positionGeometry.xy.add(u.shadow.mul(1.6)))).mul(0.4).mul(is(FLOOR));
  mat.colorNode = tint.mul(print.rgb).mul(float(1).sub(shade)).mul(float(1).sub(wall)).mul(float(1).sub(is(MIRROR).mul(0.97)));
  mat.roughnessNode = surface.x;
  mat.metalnessNode = surface.y;

  // The mirror shows the dial below it, found by following the reflected line of sight down to the bezel.
  const seen = Fn(() => {
    const p = positionLocal.toVar();
    const away = reflect(p.sub(u.eye).normalize(), vec3(0, u.lid.sin().negate(), u.lid.cos()));
    const t = float(9).sub(p.z).div(away.z.min(-1e-3));
    const hit = p.xy.add(away.xy.mul(t)).toVar();
    const on = spin(hit, u.bezel.negate()).toVar();
    const dial = texture(atlas, vec2(on.x.div(DIAL_SPAN).add(0.5).mul(0.5), on.y.div(DIAL_SPAN).add(0.5))).level(float(1.5)).rgb;
    const q = spin(on, u.needleOnDial.negate()).toVar();
    const w = float(1).sub(q.y.abs().div(NEEDLE_LENGTH)).max(0).mul(NEEDLE_HALF_WIDTH);
    const needle = under(w, 0.25, q.x.abs()).mul(step(q.y.abs(), NEEDLE_LENGTH));
    const face = mix(dial, mix(vec3(0.05, 0.055, 0.06), vec3(0.45, 0.03, 0.02), step(0, q.y)), needle);
    const inside = under(float(BEZEL_RADIUS), 0.3, length(hit)).mul(step(away.z, 0));
    const lit = u.haze.add(u.sky).mul(0.5);
    const world = skyIn(u, reflect(positionWorldDirection, normalWorld));
    const plate = mix(world.mul(0.6), world, smoothstep(PLATE.half, PLATE.half + 1, max(hit.x.abs(), hit.y.abs().sub(12))).max(step(0, away.z)));
    return mix(plate, face.mul(lit).mul(1.1), inside).mul(0.86);
  })();
  const silver = mix(float(1), print.r, 0.6);
  const lume = vec3(0.16, 0.85, 0.34);
  const printed = vec3(0.3, 0.8, 0.42).mul(smoothstep(0.12, 0.7, print.r)).mul(is(DIAL).mul(0.14).add(is(FLOOR).mul(0.03)));
  mat.emissiveNode = seen.mul(is(MIRROR)).mul(silver).add(lume.mul(surface.z).mul(u.night).mul(0.3)).add(printed.mul(u.night));
  return mat;
}

/** Perspex and window glass: nearly nothing to see but ink, edges and what they reflect. */
function glassMaterial(u: CompassUniforms, plate: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
  mat.fog = false;
  // Light on the surface is added in full; only the ink and tint cover what lies behind.
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.vertexNode = nearClip();
  mat.envNode = vec3(0);
  const surface = attribute<'vec4'>('surface', 'vec4');
  const window = step(1.5, surface.w);
  const edge = surface.z;
  const ink = texture(plate, uv());
  const cover = ink.a.mul(float(1).sub(window));
  const facing = max(dot(normalView, positionViewDirection), 0);
  const fresnel = float(1).sub(facing).pow(4).mul(0.9).add(0.045);

  // The bubble: a bright lens with a dark rim, riding under the window at its highest point.
  const off = positionGeometry.xy.sub(u.bubble);
  const r = length(off).toVar();
  const rim = smoothstep(1.35, 2, r).mul(under(float(2.2), 0.15, r)).mul(window);
  const shine = under(float(0.48), 0.28, length(off.sub(vec2(-0.7, 0.8)))).mul(window);
  const body = under(float(2.05), 0.15, r).mul(window);

  const tint = vec3(0.42, 0.46, 0.4);
  const smoke = mix(float(0.2), float(0.5), edge).mul(float(1).sub(window));
  mat.colorNode = ink.rgb.mul(cover).add(tint.mul(smoke).mul(float(1).sub(cover)));
  mat.roughnessNode = mix(surface.x, float(0.55), cover);
  mat.metalnessNode = float(0);
  const mirrored = skyIn(u, reflect(positionWorldDirection, normalWorld));
  const lit = u.haze.add(u.sky).mul(0.5);
  mat.emissiveNode = mirrored.mul(fresnel).mul(float(1).sub(cover)).add(lit.mul(shine.mul(0.75).add(body.mul(0.07)))).add(ink.rgb.mul(cover).mul(vec3(0.3, 0.8, 0.42)).mul(u.night).mul(0.05));
  mat.opacityNode = max(cover, smoke).max(rim.mul(0.5)).max(fresnel.mul(0.6)).clamp(0, 1);
  return mat;
}

export interface CompassParts {
  body: THREE.Mesh;
  bezel: THREE.Mesh;
  needle: THREE.Mesh;
  glass: THREE.Mesh;
}

export function buildCompass(u: CompassUniforms): CompassParts {
  const solid = solidMaterial(u, atlasTexture());
  const clear = glassMaterial(u, plateTexture());
  const make = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, order: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `compass-${name}`;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    return mesh;
  };
  return {
    body: make('body', bodyGeometry(), solid, 0),
    bezel: make('bezel', bezelGeometry(), solid, 0),
    needle: make('needle', needleGeometry(), solid, 0),
    glass: make('glass', glassGeometry(), clear, 1001),
  };
}
