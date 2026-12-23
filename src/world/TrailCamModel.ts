import * as THREE from 'three/webgpu';
import { attribute, float, mix, texture, uv, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rnd } from '../nature/noise';

/** Case size (m), and how far the lens sits in front of its back and above its middle. */
export const CASE = { w: 0.104, h: 0.142, d: 0.064, lensZ: 0.078, lensY: 0.004 };
const STRAP_WIDTH = 0.026;
const SHEET = 512;

/** The painted skins: worn camouflage on the left half; the front panel, tape and webbing on the right. */
function skin(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = SHEET;
  const g = c.getContext('2d')!;
  // Bark-print camouflage: long, upright, overlapping flakes of brown, grey and olive.
  g.fillStyle = '#5c5341';
  g.fillRect(0, 0, 256, SHEET);
  const tones = ['#3b3427', '#7b7159', '#4c4a35', '#8f866c', '#2c2820', '#66603f', '#a09a83'];
  for (let k = 0; k < 420; k++) {
    const x = rnd(k * 3.1) * 256;
    const y = rnd(k * 5.3 + 1) * SHEET;
    const w = 4 + rnd(k + 2) * 18;
    const h = 18 + rnd(k + 3) * 90;
    g.fillStyle = tones[Math.floor(rnd(k + 4) * tones.length)];
    g.globalAlpha = 0.35 + rnd(k + 5) * 0.5;
    g.beginPath();
    g.moveTo(x, y - h / 2);
    for (let s = 1; s <= 8; s++) g.lineTo(x + w * (0.3 + rnd(k * 7 + s) * 0.7) * Math.sin((s / 8) * Math.PI), y - h / 2 + (h * s) / 8);
    for (let s = 7; s >= 0; s--) g.lineTo(x - w * (0.3 + rnd(k * 9 + s) * 0.7) * Math.sin((s / 8) * Math.PI), y - h / 2 + (h * s) / 8);
    g.fill();
  }
  // Twigs, then scuffs through to the grey plastic.
  for (let k = 0; k < 40; k++) {
    g.globalAlpha = 0.6;
    g.strokeStyle = k % 2 ? '#231f18' : '#9c927a';
    g.lineWidth = 1 + rnd(k) * 2;
    g.beginPath();
    const x = rnd(k * 2.7) * 256;
    const y = rnd(k * 1.9) * SHEET;
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (rnd(k + 9) - 0.5) * 80, y + 30, x + (rnd(k + 8) - 0.5) * 60, y + 70 + rnd(k) * 60);
    g.stroke();
  }
  for (let k = 0; k < 130; k++) {
    g.globalAlpha = 0.25 + rnd(k + 70) * 0.5;
    g.strokeStyle = '#b5b0a2';
    g.lineWidth = 0.6 + rnd(k + 71);
    const x = rnd(k * 4.4 + 3) * 256;
    const y = rnd(k * 6.1 + 3) * SHEET;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd(k + 72) - 0.5) * 26, y + (rnd(k + 73) - 0.5) * 26);
    g.stroke();
  }
  // Front panel: weathered black plastic with a crack across one corner.
  g.globalAlpha = 1;
  g.fillStyle = '#2b2a26';
  g.fillRect(256, 0, 256, 320);
  for (let k = 0; k < 900; k++) {
    g.globalAlpha = 0.12;
    g.fillStyle = k % 3 ? '#4b483f' : '#15140f';
    g.fillRect(256 + rnd(k * 1.3) * 256, rnd(k * 2.9) * 320, 1 + rnd(k) * 5, 1 + rnd(k + 1) * 5);
  }
  g.globalAlpha = 0.9;
  g.strokeStyle = '#0a0906';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(508, 206);
  g.lineTo(482, 226);
  g.lineTo(470, 251);
  g.lineTo(441, 268);
  g.lineTo(430, 300);
  g.stroke();
  g.strokeStyle = '#8b887d';
  g.lineWidth = 0.8;
  g.stroke();
  // Cloth tape with a name on it.
  g.globalAlpha = 1;
  g.fillStyle = '#cfc7ae';
  g.fillRect(256, 330, 256, 70);
  for (let x = 256; x < 512; x += 3) {
    g.globalAlpha = 0.07;
    g.fillStyle = '#4e4633';
    g.fillRect(x, 330, 1, 70);
  }
  g.globalAlpha = 0.86;
  g.fillStyle = '#27313d';
  g.font = 'italic 40px "Segoe Script", "Bradley Hand", "Comic Sans MS", cursive';
  g.save();
  g.translate(272, 378);
  g.rotate(-0.03);
  g.fillText('M. Thorne', 0, 0, 224);
  g.restore();
  g.globalAlpha = 0.3;
  g.fillStyle = '#6a5b3c';
  g.fillRect(256, 330, 256, 8);
  g.fillRect(256, 390, 256, 10);
  // Webbing.
  g.globalAlpha = 1;
  g.fillStyle = '#4a4a35';
  g.fillRect(256, 410, 256, 102);
  for (let y = 410; y < 512; y += 5) {
    for (let x = 256; x < 512; x += 6) {
      g.fillStyle = (x / 6 + y / 5) % 2 < 1 ? '#5b5a42' : '#3a3a2a';
      g.globalAlpha = 0.7;
      g.fillRect(x, y, 5, 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let material: THREE.MeshStandardNodeMaterial | null = null;
/** One material for every camera and strap; `finish` holds roughness, metalness and how much of the skin shows. */
function trailcamMaterial(): THREE.MeshStandardNodeMaterial {
  if (material) return material;
  material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  material.name = 'trail-camera';
  const finish = attribute('finish', 'vec3');
  const tint = attribute('color', 'vec3');
  material.colorNode = mix(vec3(1), texture(skin(), uv()).rgb, finish.z).mul(tint);
  material.roughnessNode = float(finish.x);
  material.metalnessNode = float(finish.y);
  return material;
}

type Finish = [roughness: number, metal: number, skin: number];
/** Region of the skin: left, bottom, width and height in uv. */
type Patch = [number, number, number, number];
const CAMO: Patch = [0.01, 0.01, 0.48, 0.98];
const PANEL: Patch = [0.505, 0.38, 0.49, 0.61];
const TAPE: Patch = [0.505, 0.225, 0.49, 0.125];
const WEB: Patch = [0.505, 0.01, 0.49, 0.18];

/** Dresses a part for merging: colour, finish and a patch of the skin laid on by its own shape. */
function part(g: THREE.BufferGeometry, color: number, finish: Finish, patch?: Patch): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  const n = out.attributes.position.count;
  const c = new THREE.Color(color);
  out.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  out.setAttribute('finish', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => finish).flat(), 3));
  if (patch) {
    out.computeBoundingBox();
    const b = out.boundingBox!;
    const size = b.getSize(new THREE.Vector3());
    const p = out.attributes.position;
    const nrm = out.attributes.normal;
    const uvs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [ax, az] = [Math.abs(nrm.getX(i)), Math.abs(nrm.getZ(i))];
      const sideways = ax > az;
      const u = sideways ? (p.getZ(i) - b.min.z) / Math.max(size.x, 1e-6) : (p.getX(i) - b.min.x) / size.x;
      const v = (p.getY(i) - b.min.y + (Math.abs(nrm.getY(i)) > 0.7 ? p.getZ(i) - b.min.z : 0)) / (size.y * 1.35);
      uvs.push(patch[0] + (u % 1) * patch[2], patch[1] + (patch === CAMO ? v : v * 1.35) * patch[3]);
    }
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'uv', 'color', 'finish'].includes(name)) out.deleteAttribute(name);
  return out;
}

let caseShape: THREE.BufferGeometry | null = null;
/** The case, back against the trunk at z = 0 and lens toward +z. */
function caseGeometry(): THREE.BufferGeometry {
  if (caseShape) return caseShape;
  const { w, h, d } = CASE;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, at: [number, number, number], color: number, finish: Finish, patch?: Patch) => parts.push(part(g.translate(...at), color, finish, patch));
  const PLASTIC: Finish = [0.62, 0, 1];
  const BLACK: Finish = [0.5, 0, 0];
  // Two shells meeting at a rubber seam.
  add(new RoundedBoxGeometry(w, h, d * 0.6, 4, 0.011), [0, 0, d * 0.32], 0xffffff, PLASTIC, CAMO);
  add(new RoundedBoxGeometry(w * 0.985, h * 0.985, d * 0.42, 4, 0.012), [0, 0, d * 0.8], 0xf4efe4, PLASTIC, CAMO);
  add(new RoundedBoxGeometry(w * 0.99, h * 0.99, 0.004, 2, 0.002), [0, 0, d * 0.61], 0x14130f, [0.9, 0, 0]);
  const front = d * 1.01;
  add(new RoundedBoxGeometry(w * 0.8, h * 0.83, 0.009, 3, 0.004), [0, 0.002, front], 0xffffff, [0.55, 0, 1], PANEL);
  // Infrared lamps behind a dark window, under a brow that sheds the rain.
  add(new RoundedBoxGeometry(w * 0.66, 0.034, 0.005, 2, 0.002), [0, h * 0.255, front + 0.005], 0x0b0808, [0.12, 0, 0]);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) add(new THREE.CircleGeometry(0.0027, 8), [(i - 3) * 0.0088, h * 0.255 + (j - 1) * 0.0098, front + 0.0077], 0x3c2628, [0.2, 0.3, 0]);
  add(new RoundedBoxGeometry(w * 0.84, 0.006, 0.02, 2, 0.0025), [0, h * 0.425, front + 0.004], 0xffffff, PLASTIC, CAMO);
  // The lens in its collar.
  const collar = new THREE.CylinderGeometry(0.0142, 0.0158, 0.011, 28, 1, true).rotateX(Math.PI / 2);
  add(collar, [0, CASE.lensY, front + 0.0075], 0x191815, BLACK);
  add(new THREE.RingGeometry(0.0085, 0.0142, 28), [0, CASE.lensY, front + 0.0128], 0x22211d, BLACK);
  add(new THREE.SphereGeometry(0.0125, 18, 8, 0, Math.PI * 2, 0, 0.8).rotateX(Math.PI / 2), [0, CASE.lensY, front + 0.0018], 0x0a0c14, [0.05, 0.1, 0]);
  // The heat sensor's milky, ribbed window.
  const dome = new THREE.CylinderGeometry(0.0175, 0.0175, 0.025, 20, 1, true, -1.15, 2.3);
  add(dome, [0, -h * 0.262, front - 0.004], 0xc9c6b8, [0.42, 0, 0]);
  for (let i = -3; i <= 3; i++) add(new THREE.TorusGeometry(0.0176, 0.0004, 3, 14, 2.3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2 + 1.15 - Math.PI), [0, -h * 0.262 + i * 0.0032, front - 0.004], 0x9d9a8c, [0.5, 0, 0]);
  add(new THREE.CircleGeometry(0.0022, 10), [w * 0.25, -h * 0.2, front + 0.0051], 0x3a0d0a, [0.25, 0, 0]);
  // Latches down one side, hinge down the other.
  for (const y of [-0.036, 0.036]) {
    add(new RoundedBoxGeometry(0.007, 0.021, 0.026, 2, 0.002), [w * 0.52, y, d * 0.62], 0x26241f, BLACK);
    add(new THREE.CylinderGeometry(0.0013, 0.0013, 0.023, 6), [w * 0.55, y, d * 0.76], 0x9a968c, [0.35, 0.9, 0]);
    add(new THREE.CylinderGeometry(0.0042, 0.0042, 0.03, 10), [-w * 0.515, y, d * 0.6], 0x211f1a, BLACK);
  }
  add(new RoundedBoxGeometry(w * 0.7, h * 0.75, 0.012, 2, 0.003), [0, 0, 0.003], 0x1d1b17, [0.8, 0, 0]);
  // Name tape, wrapped a little crooked round the bottom.
  const tape = new RoundedBoxGeometry(w * 0.76, 0.0165, 0.0012, 1, 0.0004).rotateZ(-0.05);
  add(tape, [-0.003, -h * 0.432, front + 0.0012], 0xffffff, [0.9, 0, 1], TAPE);
  caseShape = mergeGeometries(parts)!;
  return caseShape;
}

export type Outline = Array<[x: number, z: number]>;

/** Counter-clockwise convex hull. */
export function hull(points: Outline): Outline {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Outline) => {
    const out: Outline = [];
    for (const q of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/**
 * Webbing drawn tight round the trunk and over the back of the case, with its buckle and loose end. The frame is
 * the case's own: z = 0 is the case's back, +z the way it faces. `trunk` is the trunk's outline in that frame.
 */
function strapGeometry(trunk: Outline, sag: number): THREE.BufferGeometry {
  const loop = hull([...trunk, [CASE.w * 0.42, 0.006], [-CASE.w * 0.42, 0.006]]).map(([x, z]): [number, number] => [x, z]);
  const line: Array<[number, number]> = [];
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length];
    const steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02));
    for (let k = 0; k < steps; k++) line.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
  });
  const n = line.length;
  const cz = line.reduce((s, p) => s + p[1], 0) / n;
  const pos: number[] = [];
  const nrm: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  let run = 0;
  for (let i = 0; i <= n; i++) {
    const [x, z] = line[i % n];
    const [ax, az] = line[(i + n - 1) % n];
    const [bx, bz] = line[(i + 1) % n];
    const tl = Math.hypot(bx - ax, bz - az) || 1;
    const [ox, oz] = [(bz - az) / tl, -(bx - ax) / tl];
    // It settles a little lower at the back, and never lies perfectly flat.
    const back = (z - Math.max(...line.map((p) => p[1]))) / Math.min(-0.05, cz * 2);
    const y = CASE.lensY + 0.012 - sag * Math.max(0, back) + Math.sin(i * 0.9) * 0.0012;
    for (const [k, out] of [[-1, 0.0035], [1, 0.0035]] as const) {
      pos.push(x + ox * out, y + (k * STRAP_WIDTH) / 2, z + oz * out);
      nrm.push(ox, 0, oz);
      uvs.push(WEB[0] + ((run * 6) % 1) * WEB[2] * 0.98, WEB[1] + ((k + 1) / 2) * WEB[3]);
    }
    if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    run += Math.hypot(bx - x, bz - z);
  }
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  band.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  band.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  band.setIndex(idx);
  const parts = [part(band, 0xffffff, [0.95, 0, 1])];

  // Cam buckle beside the case, and the chewed end hanging from it.
  const at = line.reduce((best, p) => (p[0] > CASE.w * 0.55 && p[1] > best[1] ? p : best), [CASE.w * 0.6, -Infinity] as [number, number]);
  if (Number.isFinite(at[1])) {
    const near = line.indexOf(at);
    const [bx, bz] = line[(near + 1) % n];
    const angle = Math.atan2(bx - at[0], bz - at[1]) + Math.PI / 2;
    const y = CASE.lensY + 0.012 - sag * 0.15;
    const place = (g: THREE.BufferGeometry, up = 0, out = 0.008) => g.rotateY(angle - Math.PI).translate(at[0] + Math.sin(angle + Math.PI) * -out, y + up, at[1] + Math.cos(angle + Math.PI) * -out);
    parts.push(part(place(new RoundedBoxGeometry(0.03, 0.034, 0.009, 2, 0.002)), 0x8f8c84, [0.38, 0.85, 0]));
    parts.push(part(place(new THREE.CylinderGeometry(0.0028, 0.0028, 0.036, 8), 0, 0.014), 0x6d6a62, [0.4, 0.85, 0]));
    const tail = new THREE.PlaneGeometry(STRAP_WIDTH * 0.95, 0.15, 3, 8);
    const p = tail.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = 0.075 - p.getY(i);
      // Frayed where something small has been at it.
      const fray = v > 0.14 ? rnd(i * 3.7) * 0.025 : 0;
      p.setXYZ(i, p.getX(i) + Math.sin(v * 24) * 0.002, -v + fray, 0.004 + Math.sin(v * 16) * 0.006 + v * 0.05);
    }
    tail.computeVertexNormals();
    const web = tail.attributes.uv;
    for (let i = 0; i < web.count; i++) web.setXY(i, WEB[0] + (web.getY(i) * 0.9) * WEB[2], WEB[1] + web.getX(i) * WEB[3]);
    parts.push(part(place(tail, -0.012, 0.009), 0xf0ead8, [0.95, 0, 1]));
  }
  return mergeGeometries(parts)!;
}

export interface TrailCamModel {
  root: THREE.Group;
  /** Draws a strap to fit a trunk outline, or takes it off. */
  tie(trunk: Outline | null): void;
}

export function buildTrailCam(): TrailCamModel {
  const root = new THREE.Group();
  root.name = 'trail-camera';
  const body = new THREE.Mesh(caseGeometry(), trailcamMaterial());
  // Any outline will do until it is strapped to something, so that its pipeline exists from the start.
  const strap = new THREE.Mesh(strapGeometry(Array.from({ length: 16 }, (_, i): [number, number] => [Math.cos(i / 2.55) * 0.15, -0.15 + Math.sin(i / 2.55) * 0.15]), 0.01), trailcamMaterial());
  for (const m of [body, strap]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  root.add(body, strap);
  root.visible = false;
  return {
    root,
    tie(trunk) {
      strap.visible = !!trunk;
      if (!trunk) return;
      strap.geometry.dispose();
      strap.geometry = strapGeometry(trunk, 0.016);
    },
  };
}
