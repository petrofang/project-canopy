import * as THREE from 'three/webgpu';
import {
  Fn, attribute, dFdx, dFdy, faceDirection, float, mix, normalView, normalViewGeometry, normalWorldGeometry, positionLocal,
  positionView, positionWorld, sin, smoothstep, step, texture, time, uniform, uv, vec3,
} from 'three/tsl';
import { rng } from '../trees/TreeGrower';
import { windStrength } from '../weather/WeatherNodes';
import { COVERS, groundPoint, trample, type GroundPoint } from '../../nature/GroundCover';
import { fbm } from '../../nature/noise';
import { GroundAttributes, groundMaterial, snowMask } from '../GroundMaterial';
import { MatteMaterial } from '../MatteMaterial';
import { SNOW, groundLayer, mossOver, pixelSize, whiten } from '../StoneAndWood';
import { BARK_IDS, BARK_MEAN, BARK_SIZE, cloudTexture, reliefNormal, textures, type BarkId, type GroundId } from '../Textures';
import { FoliageMaterial } from '../trees/FoliageMaterial';
import { ATLAS_COLS, ATLAS_ROWS, SPRAYS, foliageAtlas, smooth, surfaceTexture, type SprayId, type SurfaceId } from './EvidenceTextures';
import { leavesAt } from '../../nature/LeafCalendar';

export type V3 = [number, number, number];
/** Ground height at an offset from the object's origin, relative to the origin's own height (m). */
export type Ground = (dx: number, dz: number) => number;
/** Mesh layers of an evidence object: solid surfaces, forest floor, alpha-cut foliage, and loose leaves too flat to cast shadows. */
export type LayerId = SolidId | 'litter' | 'leaves' | 'needles' | 'flowers' | 'duff';
/** Rigid surfaces; `earth` is raw soil on faces too steep for the ground's own material. */
type SolidId = Exclude<SurfaceId, 'noise'> | BarkId | 'earth';
/** What the land wears at an offset from the object's origin, so that laid earth can match it. */
export type CoverSampler = (dx: number, dz: number, out: GroundPoint) => GroundPoint;

// ------------------------------------------------------------------ materials

const vertexTint = () => attribute('color', 'vec3');
const seasonal = { leafAmount: uniform(1), turn: uniform(0), bloom: uniform(1) };

/** Matches deciduous leaves and blossom to the year (0 = first day of spring, 0.5 = autumn), like TreeMaterials.applySeason. */
export function applyEvidenceSeason(yearPhase: number): void {
  const p = ((yearPhase % 1) + 1) % 1;
  const now = leavesAt(p, 0, 0.03);
  seasonal.turn.value = p < 0.5 ? 0 : now.turned;
  seasonal.leafAmount.value = now.amount;
  seasonal.bloom.value = p > 0.08 && p < 0.25 ? 1 : 0;
}

type TextureMap = THREE.DataTexture;

/** Relief shading from a height map in metres; unlike three's bumpMap it does not fade as the viewer comes closer. */
const heightNormal = (map: TextureMap, depth: number) =>
  Fn(() => {
    const st = uv();
    const h = texture(map, st).a;
    const dhx = texture(map, st.add(dFdx(st))).a.sub(h).mul(depth);
    const dhy = texture(map, st.add(dFdy(st))).a.sub(h).mul(depth);
    const sx = dFdx(positionView);
    const sy = dFdy(positionView);
    const r1 = sy.cross(normalView);
    const r2 = normalView.cross(sx);
    const det = sx.dot(r1).mul(faceDirection);
    const grad = r1.mul(dhx).add(r2.mul(dhy)).mul(det.sign());
    return det.abs().mul(normalView).sub(grad).normalize();
  })();

const RELIEF: Record<Exclude<SurfaceId, 'noise'>, number> = {
  stone: 0.02, ledge: 0.012, scaly: 0.014, smooth: 0.003, striped: 0.003, diseased: 0.014, wood: 0.012, endgrain: 0.006, rust: 0.006,
};

const isBark = (id: LayerId): id is BarkId => (BARK_IDS as readonly string[]).includes(id);
/** Procedural barks, for what no painted one fits. */
const BARKS = new Set<LayerId>([...BARK_IDS, 'scaly', 'striped', 'diseased']);

/** Average colour of a surface texture brought to white: vertex colours say what colour it really is. */
function skin(id: SolidId): { color: THREE.Node<'vec3'>; normal: THREE.Node<'vec3'> } {
  if (isBark(id)) {
    const { albedo, detail } = textures().bark[id];
    const c = new THREE.Color(BARK_MEAN[id]);
    return { color: texture(albedo, uv()).rgb.mul(vec3(1 / c.r, 1 / c.g, 1 / c.b)) as THREE.Node<'vec3'>, normal: reliefNormal(detail, uv()) };
  }
  if (id === 'stone' || id === 'earth') {
    const metres = uv().mul(TILE[id][0]);
    const px = pixelSize();
    const layer = (g: GroundId) => groundLayer(g, metres as never, px).rgb.mul(whiten(g));
    if (id === 'earth') return { color: layer('farm_soil') as THREE.Node<'vec3'>, normal: heightNormal(surfaceTexture('stone'), 0.03) };
    // Lichen crusts one stone and leaves the next bare.
    const crusted = smoothstep(0.42, 0.5, attribute('aux', 'vec4').y.mul(0.6).add(texture(cloudTexture(), uv().mul(0.37)).x.sub(0.5).mul(0.7)));
    return { color: mix(layer('granite'), layer('fieldstone'), crusted).mul(1.25) as THREE.Node<'vec3'>, normal: heightNormal(surfaceTexture('stone'), RELIEF.stone) };
  }
  return { color: texture(surfaceTexture(id), uv()).rgb.mul(2) as THREE.Node<'vec3'>, normal: heightNormal(surfaceTexture(id), RELIEF[id]) };
}

/**
 * Weathered solid surface. Vertex attribute `aux` paints on it: x moss, y lichen, z bare wood showing through bark,
 * w that wood's age (0 charred, 0.5 silver-grey, 1 fresh). Noise breaks up the painted edges, so a coarse mesh
 * still gets crisp, ragged outlines.
 */
function solidMaterial(id: SolidId): THREE.MeshStandardNodeMaterial {
  const living = isBark(id);
  let mat: THREE.MeshStandardNodeMaterial;
  if (id === 'rust') mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide, metalness: 0.25 });
  else if (BARKS.has(id)) {
    // Lit exactly as the forest's own trunks are.
    mat = new FoliageMaterial();
    (mat as FoliageMaterial).translucencyNode = float(0) as never;
  } else {
    mat = new MatteMaterial();
    (mat as MatteMaterial).skyNode = float(2.1);
  }
  const aux = attribute('aux', 'vec4');
  const n = texture(surfaceTexture('noise'), uv().mul(0.73).add(0.31));
  const { color, normal } = skin(id);
  const base = color.mul(vertexTint());

  const lichen = smoothstep(0.54, 0.57, aux.y.mul(0.62).add(n.b.oneMinus().mul(0.22)).add(n.r.sub(0.5).mul(0.6)).add(n.g.sub(0.5).mul(0.3)));
  // Painted bark and stone already carry some lichen of their own.
  const crusted = mix(base, mix(vec3(0.3, 0.33, 0.25), vec3(0.42, 0.44, 0.36), n.g), lichen.mul(living ? 0.4 : id === 'stone' || id === 'earth' ? 0 : 0.75));

  const wound = smoothstep(0.44, 0.56, aux.z.add(n.g.sub(0.5).mul(0.22)).add(n.r.sub(0.5).mul(0.16)));
  const age = aux.w;
  const woodTone = mix(mix(vec3(0.012, 0.011, 0.01), vec3(0.36, 0.325, 0.275), smoothstep(0.12, 0.5, age)), vec3(0.52, 0.34, 0.17), smoothstep(0.5, 1, age));
  const wood = texture(surfaceTexture('wood'), uv()).rgb.mul(2).mul(woodTone);
  const surface = mix(crusted, wood, wound);

  const up = normalWorldGeometry.y;
  const moss = aux.x.mul(up.mul(0.42).add(0.6)).add(n.r.sub(0.5).mul(0.55)).add(n.g.sub(0.5).mul(0.35)).sub(smoothstep(0, 0.15, aux.x).oneMinus()).sub(0.04);
  const coated = mossOver(surface as never, moss as never, uv().mul(0.9) as never, pixelSize());
  // Snow lies on whatever faces the sky, as on every other log and stone. On open ledge the wind leaves only drifts of it.
  const lying = id === 'ledge' ? snowMask().mul(smoothstep(0.5, 0.62, texture(cloudTexture(), positionWorld.xz.mul(1 / 2.9)).x)) : snowMask();
  mat.colorNode = mix(coated, SNOW, lying.mul(0.94));
  mat.normalNode = BARKS.has(id) ? mix(normal, heightNormal(surfaceTexture('wood'), RELIEF.wood), wound).normalize() : normal;
  return mat;
}

/** Alpha-cut sprays. `aux`: x per-card seed, y autumn hue (0 yellow – 1 red). */
function sprayMaterial(id: 'leaves' | 'needles' | 'flowers' | 'duff'): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.8, alphaTest: 0.42 });
  const s = texture(foliageAtlas(), uv());
  const aux = attribute('aux', 'vec4');
  let tone: THREE.Node<'vec3'> = vertexTint();
  if (id === 'leaves') {
    const turn = seasonal.turn.mul(1.6).sub(aux.x.mul(0.6)).clamp(0, 1);
    tone = mix(vertexTint(), mix(vec3(0.42, 0.26, 0.03), vec3(0.36, 0.06, 0.02), aux.y), turn);
  }
  mat.colorNode = s.rgb.mul(2).mul(tone);
  const amount = id === 'leaves' ? seasonal.leafAmount : id === 'flowers' ? seasonal.bloom : null;
  // Fallen leaves vanish under the first snow that lies.
  const opacity = amount ? s.a.mul(step(aux.x, amount.sub(0.001))) : id === 'duff' ? s.a.mul(step(snowMask(), 0.4)) : s.a;
  mat.opacityNode = opacity;
  // The shadow pass ignores opacityNode; without this every spray casts its whole card.
  mat.maskShadowNode = opacity.greaterThan(mat.alphaTest);
  mat.normalNode = normalViewGeometry;
  const p = positionLocal;
  const flutter = sin(time.mul(1.7).add(p.x.mul(0.7)).add(p.z.mul(0.9)).add(aux.x.mul(9))).mul(windStrength).mul(id === 'duff' ? 0 : id === 'needles' ? 0.004 : 0.012);
  mat.positionNode = p.add(vec3(flutter, flutter.mul(0.5), flutter.mul(0.7)));
  return mat;
}

const materials = new Map<LayerId, THREE.MeshStandardNodeMaterial>();
/** One material per surface, shared by every evidence object. */
export function layerMaterial(id: LayerId): THREE.MeshStandardNodeMaterial {
  let m = materials.get(id);
  if (!m) {
    m = id === 'leaves' || id === 'needles' || id === 'flowers' || id === 'duff' ? sprayMaterial(id) : id === 'litter' ? groundMaterial(true) : solidMaterial(id);
    if (id !== 'litter') m.name = `evidence-${id}`;
    materials.set(id, m);
  }
  return m;
}

// ------------------------------------------------------------------ vectors

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export { smooth };

const colorCache = new Map<string, V3>();
/** Linear RGB of an sRGB hex colour, optionally scaled. */
export function tint(hex: string, k = 1): V3 {
  let c = colorCache.get(hex);
  if (!c) {
    const t = new THREE.Color(hex);
    colorCache.set(hex, (c = [t.r, t.g, t.b]));
  }
  return [c[0] * k, c[1] * k, c[2] * k];
}
export const mixC = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ------------------------------------------------------------------ sculptor

/** Surface paint at one vertex. See the material notes for what `aux` means on each layer. */
export interface Paint {
  color: V3;
  aux?: [number, number, number, number];
}

const luminance = (c: V3) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const MOSS = COVERS.indexOf('feather_moss');
/** Plain leaf litter, where there is no land to ask. */
const OPEN_WOODS: CoverSampler = (_x, _z, out) => {
  out.weights.fill(0)[COVERS.indexOf('hardwood_litter')] = 1;
  out.tint.fill(1);
  out.wet = 0;
  out.deciduous = 1;
  return out;
};
const PLAIN: [number, number, number, number] = [0, 0, 0, 0.5];

/** Size (m) of one texture tile, across and along the grain. */
const TILE: Record<LayerId, readonly [number, number]> = {
  ...BARK_SIZE, stone: [1.8, 1.8], earth: [1.2, 1.2], ledge: [1.7, 2.6], scaly: [0.65, 0.7], smooth: [1.2, 1.2],
  striped: [0.24, 0.7], diseased: [0.62, 0.62], wood: [0.55, 1.5], endgrain: [1, 1], rust: [0.9, 0.9], litter: [1.7, 1.7], leaves: [1, 1], needles: [1, 1], flowers: [1, 1], duff: [1, 1],
};

class Layer {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  aux: number[] = [];
  idx: number[] = [];
  vertex(p: V3, n: V3, c: V3, u: number, v: number, aux: readonly number[]): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(c[0], c[1], c[2]);
    this.uv.push(u, v);
    this.aux.push(aux[0], aux[1], aux[2], aux[3]);
    return this.pos.length / 3 - 1;
  }
}

export interface StoneOptions {
  /** 0 = brick-like, 1 = water-rounded. */
  round?: number;
  /** Facets per cube edge: 2 → 48 triangles, 3 → 108. */
  detail?: number;
  /** Number of random planes that split faces off the block. */
  cuts?: number;
  rotation?: V3;
  /** Broad surface unevenness for big boulders. */
  lump?: number;
  paint: (p: V3, n: V3) => Paint;
  layer?: LayerId;
}

export interface TubeOptions {
  layer: LayerId;
  cols: number;
  rows: number;
  /** Multiplies the radius at angle a (rad), distance along (m) and fraction t. */
  shape?: (a: number, y: number, t: number) => number;
  paint: (a: number, y: number, t: number, p: V3) => Paint;
  /** Concentrates columns around an angle where a scar or seam needs them. */
  focus?: { angle: number; strength: number };
  /** Row spacing exponent: > 1 packs rows toward the start. */
  bias?: number;
  /** Explicit row positions (fractions of length, 0 – 1), instead of 
ows and ias. */
  stops?: number[];
  capStart?: Cap;
  capEnd?: Cap;
}
export interface Cap {
  layer: LayerId;
  paint: Paint;
  /** Pushes the cap's centre out (+) or in (-) (m). */
  bulge?: number;
}

/** A swept trunk, limb, log or root whose surface can be decorated after it is built. */
export interface Tube {
  length: number;
  /** Centre, direction and frame at fraction t. */
  frame(t: number): { p: V3; d: V3; u: V3; v: V3 };
  /** Surface point and outward normal at angle a. */
  at(a: number, t: number, lift?: number): { p: V3; n: V3 };
  radius(a: number, t: number): number;
}

function spline(path: V3[], t: number): V3 {
  const n = path.length - 1;
  const f = clamp01(t) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const k = f - i;
  const p1 = path[i];
  const p2 = path[i + 1];
  const p0 = path[i - 1] ?? add(p1, sub(p2, p1), -1);
  const p3 = path[i + 2] ?? add(p2, sub(p2, p1));
  const out: V3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    out[c] = 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * k + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * k * k + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * k * k * k);
  }
  return out;
}

export class Sculpt {
  readonly rand: () => number;
  readonly ground: Ground;
  private readonly layers = new Map<LayerId, Layer>();

  constructor(seed: number, ground: Ground) {
    this.rand = rng(seed);
    this.ground = ground;
  }

  /** Random number in a range. */
  range(a: number, b: number): number {
    return a + this.rand() * (b - a);
  }
  /** Symmetric random number. */
  jit(k: number): number {
    return (this.rand() * 2 - 1) * k;
  }
  /** A point on the ground, lifted by h. */
  on(x: number, z: number, h = 0): V3 {
    return [x, this.ground(x, z) + h, z];
  }
  /** Unit direction of steepest ascent and its slope. Level ground reports +X. */
  uphill(): { x: number; z: number; slope: number } {
    const gx = (this.ground(2, 0) - this.ground(-2, 0)) / 4;
    const gz = (this.ground(0, 2) - this.ground(0, -2)) / 4;
    const slope = Math.hypot(gx, gz);
    return slope < 1e-3 ? { x: 1, z: 0, slope: 0 } : { x: gx / slope, z: gz / slope, slope };
  }

  layer(id: LayerId): Layer {
    let l = this.layers.get(id);
    if (!l) this.layers.set(id, (l = new Layer()));
    return l;
  }

  /** Smooth-shaded lattice of rows × cols quads. With `closed`, the first and last columns are the same seam. */
  lattice(id: LayerId, rows: number, cols: number, closed: boolean, at: (i: number, j: number) => { p: V3; uv: [number, number]; paint: Paint }, faceUp = false): void {
    const l = this.layer(id);
    const w = cols + 1;
    const verts = Array.from({ length: (rows + 1) * w }, (_, k) => at(Math.floor(k / w), k % w));
    const nrm = verts.map((): V3 => [0, 0, 0]);
    const tris: number[] = [];
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * w + j;
        for (const t of [[a, a + w, a + 1], [a + 1, a + w, a + w + 1]]) {
          const f = cross(sub(verts[t[1]].p, verts[t[0]].p), sub(verts[t[2]].p, verts[t[0]].p));
          if (Math.hypot(f[0], f[1], f[2]) < 1e-12) continue;
          tris.push(...t);
          for (const k of t) nrm[k] = add(nrm[k], f);
        }
      }
    }
    // Ground patches may be laid out in either direction; make them face the sky.
    if (faceUp && nrm.reduce((sum, n) => sum + n[1], 0) < 0) {
      for (let k = 0; k < tris.length; k += 3) [tris[k + 1], tris[k + 2]] = [tris[k + 2], tris[k + 1]];
      nrm.forEach((n, k) => (nrm[k] = [-n[0], -n[1], -n[2]]));
    }
    if (closed) {
      for (let i = 0; i <= rows; i++) nrm[i * w] = nrm[i * w + cols] = add(nrm[i * w], nrm[i * w + cols]);
    }
    const base = l.pos.length / 3;
    verts.forEach((v, k) => l.vertex(v.p, norm(nrm[k]), v.paint.color, v.uv[0], v.uv[1], v.paint.aux ?? PLAIN));
    for (const k of tris) l.idx.push(base + k);
  }

  /** Draped or raised patch of ground. (u, v) run over 0–1; `at` returns the surface point and its paint. */
  patch(rows: number, cols: number, at: (u: number, v: number) => { p: V3; paint: Paint }, closed = false, steep = 0.4, layer: 'litter' | 'earth' = 'litter'): void {
    const [tw, th] = TILE[layer];
    this.lattice(layer, rows, cols, closed, (i, j) => {
      const { p, paint } = at(j / cols, i / rows);
      return { p, uv: [p[0] / tw, (p[2] + p[1] * steep) / th], paint };
    }, true);
  }

  /** Round ground patch: rings from the centre out. `at` gets the local angle, radius fraction and position. */
  disc(cx: number, cz: number, radius: number, rings: number, cols: number, height: (r: number, a: number, x: number, z: number) => number, paint: (r: number, a: number, x: number, z: number) => Paint, stretch = 1, turn = 0): void {
    const ct = Math.cos(turn);
    const st = Math.sin(turn);
    this.patch(rings, cols, (u, v) => {
      const a = -u * Math.PI * 2;
      const r = Math.max(0.001, v);
      const lx = Math.cos(a) * r * radius * stretch;
      const lz = Math.sin(a) * r * radius;
      const x = cx + lx * ct - lz * st;
      const z = cz + lx * st + lz * ct;
      return { p: [x, this.ground(x, z) + height(r, a, x, z), z], paint: paint(r, a, x, z) };
    }, true);
  }

  /** A split, weathered stone: a rounded cube with random faces broken off, crisp at its edges. */
  stone(center: V3, size: V3, o: StoneOptions): V3[][] {
    const detail = o.detail ?? 2;
    const round = o.round ?? 0.45;
    const planes: Array<{ n: V3; d: number }> = [];
    for (let k = 0; k < (o.cuts ?? 5); k++) planes.push({ n: norm([this.jit(1), this.jit(1), this.jit(1)]), d: this.range(0.62, 0.95) });
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rotation ?? [0, 0, 0])));
    const tmp = new THREE.Vector3();
    const wobble = [this.rand() * 9, this.rand() * 9, this.rand() * 9];
    const points = new Map<string, V3>();
    const point = (x: number, y: number, z: number): V3 => {
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let p = points.get(key);
      if (p) return p;
      const s = 1 / Math.hypot(x, y, z);
      const k = lerp(0.86, s * 1.05, round);
      p = [x * k, y * k, z * k];
      const w = 1 + 0.07 * Math.sin(x * 3.1 + wobble[0]) * Math.cos(z * 2.7 + wobble[1]) + 0.05 * Math.sin(y * 4.3 + wobble[2]);
      p = [p[0] * w, p[1] * w, p[2] * w];
      for (const pl of planes) {
        const over = dot(p, pl.n) - pl.d;
        if (over > 0) p = add(p, pl.n, -over);
      }
      if (o.lump) {
        const k = 1 + o.lump * (fbm(p[0] * 1.6 + wobble[0] + p[1] * 0.7, p[2] * 1.6 + wobble[1] - p[1] * 0.9) + 0.35 * fbm(p[0] * 5 + p[1] * 4, p[2] * 5 - p[1] * 3) - 0.68);
        p = [p[0] * k, p[1] * k, p[2] * k];
      }
      tmp.set(p[0] * size[0] * 0.5, p[1] * size[1] * 0.5, p[2] * size[2] * 0.5).applyQuaternion(q);
      p = [center[0] + tmp.x, center[1] + tmp.y, center[2] + tmp.z];
      points.set(key, p);
      return p;
    };
    const faces: V3[][] = [];
    const axes: Array<[V3, V3, V3]> = [
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    for (const [n, s, t] of axes) {
      const at = (i: number, j: number) => {
        const a = (i / detail) * 2 - 1;
        const b = (j / detail) * 2 - 1;
        return point(n[0] + s[0] * a + t[0] * b, n[1] + s[1] * a + t[1] * b, n[2] + s[2] * a + t[2] * b);
      };
      for (let i = 0; i < detail; i++) {
        for (let j = 0; j < detail; j++) {
          const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          if ((i + j) % 2) faces.push([a, b, d], [b, c, d]);
          else faces.push([a, b, c], [a, c, d]);
        }
      }
    }
    this.facets(o.layer ?? 'stone', faces, 0.72, o.paint);
    return faces;
  }

  /** Small rounded cobble (20 triangles). */
  pebble(center: V3, size: V3, paint: (p: V3, n: V3) => Paint, layer: LayerId = 'stone'): void {
    const g = (1 + Math.sqrt(5)) / 2;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.jit(3), this.jit(3), this.jit(3)));
    const v = new THREE.Vector3();
    const corners = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(([x, y, z]): V3 => {
      v.set(x, y, z).applyQuaternion(q).multiplyScalar((0.5 / Math.hypot(1, g)) * this.range(0.84, 1.12));
      return [center[0] + v.x * size[0], center[1] + v.y * size[1], center[2] + v.z * size[2]];
    });
    const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    this.facets(layer, faces.map((f) => f.map((k) => corners[k])), 0.5, paint);
  }

  /** Triangles shaded smooth only across gentle edges (normals agree better than `crease`), box-mapped. */
  facets(id: LayerId, faces: V3[][], crease: number, paint: (p: V3, n: V3) => Paint): void {
    const l = this.layer(id);
    const [tw, th] = TILE[id];
    const ou = this.rand();
    const ov = this.rand();
    const normals = faces.map((f) => cross(sub(f[1], f[0]), sub(f[2], f[0])));
    const unit = normals.map(norm);
    const around = new Map<V3, number[]>();
    faces.forEach((f, i) => f.forEach((p) => (around.get(p) ?? around.set(p, []).get(p)!).push(i)));
    faces.forEach((f, i) => {
      if (Math.hypot(...normals[i]) < 1e-10) return;
      const m = unit[i];
      const [ax, ay, az] = m.map(Math.abs);
      const base = l.pos.length / 3;
      for (const p of f) {
        let n: V3 = [0, 0, 0];
        for (const k of around.get(p)!) if (dot(unit[k], m) > crease) n = add(n, normals[k]);
        n = norm(n);
        const [u, v] = ay > ax && ay > az ? [p[0], p[2]] : ax > az ? [p[2], p[1]] : [p[0], p[1]];
        const pt = paint(p, n);
        l.vertex(p, n, pt.color, u / tw + ou, v / th + ov, pt.aux ?? PLAIN);
      }
      l.idx.push(base, base + 1, base + 2);
    });
  }

  /** Sweeps a round section along a smooth path. Angle 0 faces +X on upright stems and straight up on logs. */
  tube(path: V3[], radiusAt: (t: number) => number, o: TubeOptions): Tube {
    const rows = o.stops ? o.stops.length - 1 : o.rows;
    // Resample the spline at even distances, so t is a true fraction of length.
    const N = Math.max(rows * 2, 24);
    const dense = Array.from({ length: N * 4 + 1 }, (_, i) => spline(path, i / (N * 4)));
    const run = [0];
    for (let i = 1; i < dense.length; i++) run.push(run[i - 1] + Math.hypot(...sub(dense[i], dense[i - 1])));
    let seek = 0;
    const pts = Array.from({ length: N + 1 }, (_, i) => {
      const want = (run[run.length - 1] * i) / N;
      while (seek < dense.length - 2 && run[seek + 1] < want) seek++;
      return mixC(dense[seek], dense[seek + 1], clamp01((want - run[seek]) / Math.max(1e-9, run[seek + 1] - run[seek])));
    });
    const frames: Array<{ p: V3; d: V3; u: V3; v: V3 }> = [];
    const dist = [0];
    let ref: V3 | null = null;
    pts.forEach((p, i) => {
      const d = norm(sub(pts[Math.min(N, i + 1)], pts[Math.max(0, i - 1)]));
      ref ??= Math.abs(d[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0];
      const u = norm(add(ref, d, -dot(ref, d)));
      const v = cross(u, d);
      frames.push({ p, d, u, v });
      ref = u;
      if (i) dist.push(dist[i - 1] + Math.hypot(...sub(p, pts[i - 1])));
    });
    const length = dist[N];
    const frame = (t: number) => {
      const f = clamp01(t) * N;
      const i = Math.min(N - 1, Math.floor(f));
      const k = f - i;
      const [a, b] = [frames[i], frames[i + 1]];
      return { p: mixC(a.p, b.p, k), d: norm(mixC(a.d, b.d, k)), u: norm(mixC(a.u, b.u, k)), v: norm(mixC(a.v, b.v, k)) };
    };
    const along = (t: number) => {
      const f = clamp01(t) * N;
      const i = Math.min(N - 1, Math.floor(f));
      return lerp(dist[i], dist[i + 1], f - i);
    };
    const radius = (a: number, t: number) => radiusAt(t) * (o.shape?.(a, along(t), t) ?? 1);
    const surface = (a: number, t: number, lift = 0): V3 => {
      const f = frame(t);
      const r = radius(a, t) + lift;
      return add(add(f.p, f.u, Math.cos(a) * r), f.v, Math.sin(a) * r);
    };
    const tube: Tube = {
      length,
      frame,
      radius,
      at: (a, t, lift = 0) => {
        const f = frame(t);
        const radial = add([f.u[0] * Math.cos(a), f.u[1] * Math.cos(a), f.u[2] * Math.cos(a)], f.v, Math.sin(a));
        return { p: surface(a, t, lift), n: norm(radial) };
      },
    };

    const [tw, th] = TILE[o.layer];
    const mid = radiusAt(0.35);
    const around = Math.max(1, Math.round((mid * Math.PI * 2) / tw));
    // Thin limbs cannot carry a whole tile at true scale; shorten it to match, so bark is never stretched.
    const squash = isBark(o.layer) ? Math.max(1, (around * tw) / (mid * Math.PI * 2)) : 1;
    const ou = this.rand();
    const ov = this.rand();
    const angle = (j: number) => {
      const s = (j / o.cols) * 2 - 1;
      if (!o.focus) return s * Math.PI;
      const k = o.focus.strength;
      return o.focus.angle + Math.PI * (s * (1 - k) + s * s * s * k);
    };
    const row = (i: number) => o.stops?.[i] ?? Math.pow(i / rows, o.bias ?? 1);
    this.lattice(o.layer, rows, o.cols, true, (i, j) => {
      const t = row(i);
      const a = angle(j);
      const p = surface(a, t);
      return { p, uv: [((a - angle(0)) / (Math.PI * 2)) * around + ou, (along(t) / th) * squash + ov], paint: o.paint(a, along(t), t, p) };
    });
    for (const [cap, t] of [[o.capStart, 0], [o.capEnd, 1]] as const) {
      if (!cap) continue;
      const l = this.layer(cap.layer);
      const f = frame(t);
      const n: V3 = t ? f.d : [-f.d[0], -f.d[1], -f.d[2]];
      const aux = cap.paint.aux ?? PLAIN;
      const c = l.vertex(add(f.p, n, cap.bulge ?? 0), n, cap.paint.color, 0.5, 0.5, aux);
      const ring: number[] = [];
      for (let j = 0; j <= o.cols; j++) {
        const a = angle(j);
        ring.push(l.vertex(surface(a, t), n, cap.paint.color, 0.5 + Math.cos(a) * 0.49, 0.5 + Math.sin(a) * 0.49, aux));
      }
      for (let j = 0; j < o.cols; j++) l.idx.push(c, ...(t ? [ring[j + 1], ring[j]] : [ring[j], ring[j + 1]]));
    }
    return tube;
  }

  /** Alpha-cut spray of foliage growing from `p` along `d`, facing roughly `n`. */
  spray(id: 'leaves' | 'needles' | 'flowers' | 'duff', cell: SprayId, p: V3, d: V3, n: V3, size: number, color: V3, hue = 0.3, width = 1): void {
    const l = this.layer(id);
    const dir = norm(d);
    let side = cross(dir, n);
    if (Math.hypot(...side) < 1e-3) side = cross(dir, [0.31, 0.2, 0.93]);
    side = norm(side);
    const k = SPRAYS.indexOf(cell);
    const u0 = (k % ATLAS_COLS) / ATLAS_COLS;
    const v0 = Math.floor(k / ATLAS_COLS) / ATLAS_ROWS;
    const seed = this.rand();
    // Soft normals: a crown lights as a volume rather than as separate cards.
    const soft = norm([n[0], n[1] + 0.35, n[2]]);
    const at = (s: number, t: number, sag: number) => l.vertex(add(add(add(p, side, (s - 0.5) * size * width), dir, t * size), [0, -1, 0], sag * size), soft, color, u0 + (0.01 + s * 0.98) / ATLAS_COLS, v0 + (0.01 + t * 0.98) / ATLAS_ROWS, [seed, hue, 0, 0]);
    const a = at(0, 0, 0);
    const b = at(1, 0, 0);
    const c = at(0, 1, 0.06);
    const e = at(1, 1, 0.06);
    l.idx.push(a, b, c, c, b, e);
  }

  /** Thin raised mark (claw scar, crack, root vein) laid over a surface, tapered at both ends. */
  mark(id: LayerId, pts: Array<{ p: V3; n: V3 }>, width: number, height: number, paint: Paint): void {
    const l = this.layer(id);
    const last = pts.length - 1;
    const rows = pts.map(({ p, n }, i) => {
      const d = norm(sub(pts[Math.min(last, i + 1)].p, pts[Math.max(0, i - 1)].p));
      const s = norm(cross(d, n));
      const w = width * 0.5 * Math.sqrt(Math.max(0.02, Math.sin((Math.PI * (i + 0.12)) / (last + 0.24))));
      const lean = (k: number): V3 => norm(add(n, s, k));
      return [
        l.vertex(add(add(p, s, -w), n, 0.001), lean(-0.8), paint.color, i, 0, paint.aux ?? PLAIN),
        l.vertex(add(p, n, height), n, paint.color, i, 0.02, paint.aux ?? PLAIN),
        l.vertex(add(add(p, s, w), n, 0.001), lean(0.8), paint.color, i, 0.04, paint.aux ?? PLAIN),
      ];
    });
    for (let i = 0; i < last; i++) {
      for (let k = 0; k < 2; k++) {
        const [a, b, c, d] = [rows[i][k], rows[i][k + 1], rows[i + 1][k], rows[i + 1][k + 1]];
        l.idx.push(a, b, c, c, b, d);
      }
    }
  }

  /** Straight-sided board or beam between two points. `up` sets the direction of its thickness. */
  board(a: V3, b: V3, width: number, thick: number, up: V3, paint: Paint, layer: LayerId = 'wood', sag = 0): void {
    const l = this.layer(layer);
    const d = norm(sub(b, a));
    const s = norm(cross(d, up));
    const n = cross(s, d);
    const L = Math.hypot(...sub(b, a));
    const [tw, th] = TILE[layer];
    const ou = this.rand();
    const ov = this.rand();
    const segs = sag ? 3 : 1;
    const at = (t: number, x: number, y: number) => add(add(add(mixC(a, b, t), [0, -1, 0], sag * 4 * t * (1 - t)), s, x * width * 0.5), n, y * thick * 0.5);
    const face = (o: V3, corners: Array<[V3, number, number]>) => {
      const ids = corners.map(([p, u, v]) => l.vertex(p, o, paint.color, u / tw + ou, v / th + ov, paint.aux ?? PLAIN));
      l.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    };
    const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const y0 = t0 * L;
      const y1 = t1 * L;
      face(n, [[at(t0, -1, 1), 0, y0], [at(t0, 1, 1), width, y0], [at(t1, 1, 1), width, y1], [at(t1, -1, 1), 0, y1]]);
      face(neg(n), [[at(t0, 1, -1), 0, y0], [at(t0, -1, -1), width, y0], [at(t1, -1, -1), width, y1], [at(t1, 1, -1), 0, y1]]);
      face(s, [[at(t0, 1, 1), 0, y0], [at(t0, 1, -1), thick, y0], [at(t1, 1, -1), thick, y1], [at(t1, 1, 1), 0, y1]]);
      face(neg(s), [[at(t0, -1, -1), 0, y0], [at(t0, -1, 1), thick, y0], [at(t1, -1, 1), thick, y1], [at(t1, -1, -1), 0, y1]]);
    }
    face(neg(d), [[at(0, -1, -1), 0, 0], [at(0, 1, -1), width, 0], [at(0, 1, 1), width, thick], [at(0, -1, 1), 0, thick]]);
    face(d, [[at(1, 1, -1), 0, 0], [at(1, -1, -1), width, 0], [at(1, -1, 1), width, thick], [at(1, 1, 1), 0, thick]]);
  }

  /**
   * Lays the land's own cover over a piece's earthworks, then adds what was painted on them: moss, bare soil and wet. At
   * their edges nothing differs from the ground around, so no outline shows.
   */
  private layGround(l: Layer, g: THREE.BufferGeometry, cover: CoverSampler): void {
    const ground = new GroundAttributes(l.pos.length / 3);
    const p = groundPoint();
    const plain = luminance(tint('#7b6a55'));
    const paint = () => {
      for (let i = 0; i < l.pos.length / 3; i++) {
        const [x, z] = [l.pos[i * 3], l.pos[i * 3 + 2]];
        const [moss, there, bare, wet] = l.aux.slice(i * 4, i * 4 + 4);
        cover(x, z, p);
        const known = smooth(0, 0.6, there);
        trample(p.weights, clamp01(bare * 1.25) * known);
        const green = clamp01(moss * 1.15) * known;
        for (let k = 0; k < p.weights.length; k++) p.weights[k] *= 1 - green * 0.75;
        p.weights[MOSS] += green;
        p.wet = Math.max(p.wet, wet * known);
        const shade = lerp(1, Math.min(1.2, Math.max(0.62, luminance([l.col[i * 3], l.col[i * 3 + 1], l.col[i * 3 + 2]]) / plain)), known);
        for (let k = 0; k < 3; k++) p.tint[k] *= shade;
        ground.write(i, p, there);
      }
    };
    paint();
    ground.attach(g);
    g.userData.repaint = () => {
      paint();
      ground.touch(g);
    };
  }

  /** Merges everything into one mesh per surface. */
  build(name: string, cover: CoverSampler = OPEN_WOODS): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [id, l] of this.layers) {
      if (!l.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(l.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(l.nrm, 3));
      if (id === 'litter') this.layGround(l, g, cover);
      else {
        g.setAttribute('color', new THREE.Float32BufferAttribute(l.col, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(l.uv, 2));
        g.setAttribute('aux', new THREE.Float32BufferAttribute(l.aux, 4));
      }
      g.setIndex(l.idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, layerMaterial(id));
      mesh.name = `${name}:${id}`;
      mesh.castShadow = id !== 'litter' && id !== 'duff';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}
