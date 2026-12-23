/**
 * Clouds with height to them, standing off over the hills: growing heaps, the thunderhead that one of them becomes,
 * and the still lenses in the lee of the summit. A handful of pictures of cloud, each holding the slope of its surface
 * rather than its light, so the sun can go round them; drawn together in one call, and only when there are any.
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dot, exp, float, max, mix, mod, normalize, positionGeometry, pow, select, smoothstep, sqrt, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { SkyState } from './SkyDome';

type V3 = Node<'vec3'>;
type V2 = Node<'vec2'>;
type Float = Node<'float'>;

const W = 1024;
const H = 1024;
/** Drifting heaps, one thunderhead, and the lenses. */
const HEAPS = 13;
const LENSES = 3;
/** Heaps drift through a square this wide (km) around the watcher. */
const FIELD = 44;

const noise = (n: number): number => {
  const v = Math.sin(n * 12.9898 + 4.1) * 43758.5453;
  return v - Math.floor(v);
};
const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Ball {
  x: number;
  y: number;
  z: number;
  r: number;
  /** Flattening of its height. */
  flat: number;
  /** Slope of the larger swelling it grows from. */
  mx?: number;
  my?: number;
}

/** Balls budding on balls, as rising bubbles of warm air do. */
function bud(out: Ball[], b: Ball, depth: number, seed: number): void {
  out.push(b);
  if (depth === 0) return;
  const n = depth === 2 ? 11 : 6;
  for (let i = 0; i < n; i++) {
    const s = seed * 17.3 + i * 5.1;
    const a = i * 2.39996 + noise(s) * 0.8;
    const y = 1 - (1.5 * (i + 0.5)) / n;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const r = b.r * (0.4 + 0.24 * noise(s + 1));
    bud(out, { x: b.x + Math.cos(a) * ring * b.r * 0.86, y: b.y + y * b.r * 0.86 * b.flat, z: b.z + Math.sin(a) * ring * b.r * 0.86, r, flat: 0.5 + 0.5 * b.flat, mx: 0.5 * (b.mx ?? 0) + 0.75 * Math.cos(a) * ring, my: 0.5 * (b.my ?? 0) + 0.75 * y }, depth - 1, s);
  }
}

/** Paints balls into a cell of the sheet: slope of the surface facing us, how much open sky it sees, and coverage. */
function paint(sheet: Float32Array, x0: number, y0: number, w: number, h: number, scale: number, base: number, balls: Ball[]): void {
  const depth = new Float32Array(w * h).fill(-1e9);
  const floor = base * scale;
  for (const b of balls) {
    const cx = w / 2 + b.x * scale;
    const cy = b.y * scale + floor;
    const r = b.r * scale;
    const ry = r * b.flat;
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, cy + ry); y++) {
      if (y < floor - 1.5 * noise(Math.floor((cx + y) * 0.2))) continue;
      const dy = (y - cy) / ry;
      const half = Math.sqrt(Math.max(0, 1 - dy * dy)) * r;
      for (let x = Math.max(2, Math.floor(cx - half)); x <= Math.min(w - 3, cx + half); x++) {
        const dx = (x - cx) / r;
        const dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
        const z = b.z * scale + dz * r;
        const k = y * w + x;
        if (z <= depth[k]) continue;
        depth[k] = z;
        const o = ((y0 + y) * W + x0 + x) * 4;
        // Mostly the shape of the big swelling, a little of the small ones on it: vapour has no hard knobs.
        const own = b.mx === undefined ? 1 : 0.42;
        sheet[o] = dx * own + (b.mx ?? 0) * (1 - own);
        sheet[o + 1] = dy * own + (b.my ?? 0) * (1 - own);
        sheet[o + 2] = 0.5 + 0.5 * ease(0, h * 0.32, y - floor);
        sheet[o + 3] = 1;
      }
    }
  }
}

/** Softens a cell so that edges are vapour, not porcelain. Slope and shade spread only from where there is cloud. */
function soften(sheet: Float32Array, x0: number, y0: number, w: number, h: number, radius: number): void {
  const line = new Float32Array(Math.max(w, h) * 4);
  const run = (first: number, step: number, n: number) => {
    const sum = [0, 0, 0, 0];
    const at = (i: number) => (first + Math.min(n - 1, Math.max(0, i)) * step) * 4;
    for (let i = -radius; i <= radius; i++) for (let c = 0; c < 4; c++) sum[c] += sheet[at(i) + c];
    for (let i = 0; i < n; i++) {
      const [into, out] = [at(i + radius + 1), at(i - radius)];
      for (let c = 0; c < 4; c++) {
        line[i * 4 + c] = sum[c] / (2 * radius + 1);
        sum[c] += sheet[into + c] - sheet[out + c];
      }
    }
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) sheet[(first + i * step) * 4 + c] = line[i * 4 + c];
  };
  const each = (fn: (o: number) => void) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fn(((y0 + y) * W + x0 + x) * 4);
  };
  const weigh = (o: number) => {
    for (let c = 0; c < 3; c++) sheet[o + c] *= sheet[o + 3];
  };
  each(weigh);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) run((y0 + y) * W + x0, 1, w);
    for (let x = 0; x < w; x++) run(y0 * W + x0 + x, W, h);
  }
  each((o) => {
    const a = Math.max(sheet[o + 3], 1e-4);
    for (let c = 0; c < 3; c++) sheet[o + c] /= a;
  });
}

let atlas: THREE.DataTexture | null = null;
/** Four heaps (512 x 256), the thunderhead (512 x 512), and two stacks of lenses (512 x 256). */
export function cloudSheet(): THREE.DataTexture {
  if (atlas) return atlas;
  const sheet = new Float32Array(W * H * 4);
  for (let v = 0; v < 4; v++) {
    const balls: Ball[] = [];
    const towers = 3 + (v % 2);
    for (let k = 0; k < towers; k++) {
      const s = v * 41 + k * 7;
      const middle = 1 - Math.abs((k + 0.5) / towers - 0.5) * 1.5;
      const tall = (0.28 + 0.62 * noise(s)) * middle + 0.1;
      const x = ((k + 0.5) / towers - 0.5) * 1.35 + (noise(s + 1) - 0.5) * 0.16;
      const r = 0.15 + 0.08 * noise(s + 2);
      for (let y = 0; y <= tall; y += r * 0.62) bud(balls, { x: x + (noise(s + y * 9) - 0.5) * 0.12 + y * 0.08, y, z: (noise(s + 3 + y) - 0.5) * 0.2, r: r * (1.12 - 0.45 * (y / (tall + 0.2))), flat: 0.92 }, 2, s + y * 13);
    }
    const [x0, y0] = [(v % 2) * 512, Math.floor(v / 2) * 256];
    paint(sheet, x0, y0, 512, 256, 215, 0.05, balls);
    soften(sheet, x0, y0, 512, 256, 2);
  }
  {
    const balls: Ball[] = [];
    for (let i = 0; i < 26; i++) {
      // A broad shouldered body narrowing upward, its turrets of very different sizes.
      const y = 0.66 * (i / 25) ** 0.9;
      const wide = 0.42 * (1 - ease(0, 0.55, y)) + 0.13 + 0.1 * ease(0.5, 0.66, y);
      const x = (noise(i * 7.7) - 0.5) * 1.5 * wide - 0.04 + 0.1 * y;
      bud(balls, { x, y, z: (noise(i * 3.7) - 0.5) * 0.3 - Math.abs(x) * 0.4, r: 0.09 + 0.1 * noise(i * 5.3) * (1 - 0.4 * y), flat: 0.95 }, 2, i * 13.1);
    }
    // Ice spreads out flat where the air will rise no higher.
    for (let k = 0; k < 44; k++) {
      const t = k / 43;
      const x = -0.62 + 1.5 * t;
      const near = 1 - Math.min(1, Math.abs(t - 0.42) * 1.7);
      bud(balls, { x, y: 0.79 - 0.05 * near + 0.03 * noise(k * 3.3), z: -0.05 + noise(k) * 0.1, r: 0.1 + 0.11 * near, flat: 0.46 + 0.2 * near, mx: (x - 0.05) * 0.5, my: 0.25 }, 1, k + 300);
    }
    paint(sheet, 0, 512, 512, 512, 262, 0.04, balls);
    soften(sheet, 0, 512, 512, 512, 2);
    for (let y = 340; y < 512; y++) {
      for (let x = 0; x < 512; x++) {
        const o = ((512 + y) * W + x) * 4 + 3;
        const out = ease(330, 505, x) + ease(110, 5, x);
        const thread = 0.55 + 0.9 * noise(Math.floor(y / 2) * 3.7) * (0.6 + 0.4 * Math.sin(x * 0.045 + y * 0.3));
        sheet[o] *= Math.max(0, 1 - out * thread) * (1 - 0.25 * ease(400, 470, y));
      }
    }
  }
  for (let v = 0; v < 2; v++) {
    const y0 = 512 + v * 256;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 512; x++) {
        let [a, nx, ny] = [0, 0, 0];
        for (let k = 0; k < 2 + v; k++) {
          const cy = 78 + k * 44;
          const half = 200 - k * 44 - v * 22;
          const dx = (x - 256 - k * 9) / half;
          if (Math.abs(dx) >= 1) continue;
          // Smooth and full above, nearly flat beneath.
          const profile = (1 - dx * dx) ** 1.15;
          const up = (y - cy) / (y > cy ? 46 * profile + 0.5 : 15 * profile + 0.5);
          const inside = (1 - ease(0.4, 1, Math.abs(up))) * ease(1, 0.72, Math.abs(dx));
          if (inside > a) [a, nx, ny] = [inside, dx * 0.8, up * 0.75];
        }
        sheet.set([nx, ny, 0.72 + 0.28 * ny, a * 0.92], ((y0 + y) * W + 512 + x) * 4);
      }
    }
  }
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) data.set([(sheet[i * 4] * 0.5 + 0.5) * 255, (sheet[i * 4 + 1] * 0.5 + 0.5) * 255, sheet[i * 4 + 2] * 255, sheet[i * 4 + 3] * 255], i * 4);
  atlas = new THREE.DataTexture(data, W, H);
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.generateMipmaps = true;
  atlas.needsUpdate = true;
  return atlas;
}

export class CloudTowers {
  readonly mesh: THREE.Mesh;
  /** Km the heaps have been carried. */
  readonly travel = uniform(new THREE.Vector2());
  /** How many of the heaps are standing (0 – 1) and how tall they have grown (0 – 1). */
  readonly amount = uniform(0);
  readonly growth = uniform(0);
  /** Where the thunderhead stands (km east and south), and how far it has built. */
  readonly head = uniform(new THREE.Vector2(20, 0));
  readonly headPower = uniform(0);
  /** Middle of the lens clouds relative to the watcher (km), and their strength. */
  readonly lens = uniform(new THREE.Vector3(0, 1, -3));
  readonly lensPower = uniform(0);

  constructor(s: SkyState) {
    const count = HEAPS + 1 + LENSES;
    const place = new Float32Array(count * 4);
    const cell = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const r = (k: number) => noise(i * 9.7 + k * 3.1);
      if (i < HEAPS) {
        // Kind 0: east, south (km), and rank in order of appearing.
        place.set([r(1) * FIELD, r(2) * FIELD, (i + 0.5) / HEAPS, 0], i * 4);
        cell.set([(i % 2) * 0.5, Math.floor((i % 4) / 2) * 0.25, r(3) < 0.5 ? -1 : 1, 0.75 + 0.6 * r(4)], i * 4);
      } else if (i === HEAPS) {
        place.set([0, 0, 0, 1], i * 4);
        cell.set([0, 0.5, 1, 1], i * 4);
      } else {
        const k = i - HEAPS - 1;
        place.set([[0, 1.3, -1.1][k], [0, -0.5, 0.4][k], [0, 0.13, -0.07][k], 2], i * 4);
        cell.set([0.5, 0.5 + (k % 2) * 0.25, k % 2 ? -1 : 1, [1, 0.7, 0.55][k]], i * 4);
      }
    }
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
    g.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4));
    g.instanceCount = count;

    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const vDir = varying(vec3(0), 'vCloudDir');
    const vMap = varying(vec2(0), 'vCloudMap');
    const vFade = varying(float(0), 'vCloudFade');
    const vFlip = varying(float(1), 'vCloudFlip');
    material.vertexNode = Fn(() => {
      const at = attribute<'vec4'>('place', 'vec4');
      const c = attribute<'vec4'>('cell', 'vec4');
      const kind = at.w;
      const isHeap = kind.lessThan(0.5);
      const isLens = kind.greaterThan(1.5);
      const drift = mod(at.xy.add(this.travel), FIELD).sub(FIELD / 2);
      const flat = select(isHeap, drift, select(isLens, this.lens.xz.add(at.xy), this.head)).toVar() as unknown as V2;
      const away = max(flat.length(), 0.5).toVar() as unknown as Float;
      // Width and height of the whole picture, and the height of its base, in km.
      const size = select(isHeap, vec2(5.6, mix(float(1.5), float(4.6), this.growth)).mul(c.w), select(isLens, vec2(2, 0.9).mul(c.w), vec2(19, 13.5))) as unknown as V2;
      const foot = select(isHeap, float(1.35), select(isLens, this.lens.y.add(at.z), float(1))) as unknown as Float;
      const toward = vec3(flat.x, 0, flat.y).div(away) as unknown as V3;
      const right = vec3(toward.z.negate(), 0, toward.x);
      const p = positionGeometry;
      const world = vec3(flat.x, foot, flat.y).add(right.mul(p.x.mul(size.x))).add(vec3(0, p.y.add(0.5).mul(size.y), 0));
      vDir.assign(world);
      vFlip.assign(c.z);
      vMap.assign(c.xy.add(vec2(p.x.mul(c.z).mul(0.985).add(0.5).mul(0.5), p.y.mul(0.985).add(0.5).mul(select(kind.equal(1), 0.5, 0.25)))));
      const standing = smoothstep(at.z, at.z.add(0.12), this.amount.mul(1.12)).mul(smoothstep(4.5, 9, away)).mul(smoothstep(FIELD / 2, FIELD / 2 - 5, away));
      vFade.assign(select(isHeap, standing, select(isLens, this.lensPower, this.headPower)));
      const clip = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(world, 0)).xyz, 1));
      return vec4(clip.xy, clip.w, clip.w);
    })();
    material.colorNode = Fn(() => {
      const t = texture(cloudSheet(), vMap);
      const dir = normalize(vDir) as unknown as V3;
      const toward = normalize(vec3(dir.x, 0, dir.z)) as unknown as V3;
      const right = cross(toward, vec3(0, 1, 0));
      const nx = t.r.mul(2).sub(1).mul(vFlip);
      const ny = t.g.mul(2).sub(1);
      const nz = sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0));
      const n = right.mul(nx).add(vec3(0, ny, 0)).sub(toward.mul(nz));
      const cosAz = dot(vec2(toward.x, toward.z), s.sunBearing).mul(0.5).add(0.5);
      const sun = mix(s.cloudAway, s.cloudToward, cosAz);
      const facing = clamp(dot(n, s.sunDir).mul(0.8).add(0.24), 0, 1);
      // Against the sun the thin edges burn and the body goes dark.
      const rim = pow(max(dot(dir, s.sunDir), 0), 10).mul(float(1).sub(t.a.mul(0.82))).mul(3);
      const lit = sun.mul(facing.mul(1.5).add(rim).add(0.1)).mul(s.openSky).add(s.cloudShade.mul(t.b.mul(1.05).add(ny.mul(0.18))));
      const air = exp(max(dir.y, 0).mul(-8)).mul(0.62).add(0.05);
      const color = mix(lit, s.fogColor(vec2(toward.x, toward.z) as unknown as V2), air).add(vec3(0.7, 0.78, 1).mul(s.flash).mul(t.b).mul(0.8));
      return vec4(color, smoothstep(0.02, 0.85, t.a).mul(vFade).mul(smoothstep(0.0, 0.03, dir.y)).mul(s.unfogged(dir.y as unknown as Float)));
    })();
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'cloud-towers';
    this.mesh.frustumCulled = false;
    // Over the stars, under everything else see-through.
    this.mesh.renderOrder = -50;
  }

  /** Whether there is anything to draw. */
  settle(): void {
    this.mesh.visible = this.headPower.value > 0.01 || this.lensPower.value > 0.01 || this.amount.value > 0.03;
  }
}
