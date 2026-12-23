import * as THREE from 'three/webgpu';
import { attribute, mix, smoothstep, step, texture, uv, vec3 } from 'three/tsl';
import type { Blaze, BlazeColor } from '../../nature/Trails';
import { groundTexture } from '../GroundMaterial';

/** The part of a forest tree that paint needs to know about (see trees/ForestRenderer). */
export interface PaintedTree {
  x: number;
  z: number;
  matrix: ArrayLike<number>;
  bark: THREE.BufferGeometry;
}

const PAINT: Record<BlazeColor, number> = { yellow: 0xd8b13a, blue: 0x5f8fb8, white: 0xdcd8c8 };
/** A hand-painted mark: two strokes of a wide brush, more or less a dollar bill on end. */
const WIDTH = 0.1;
const HEIGHT = 0.21;
const EYE = 1.58;
const COLS = 4;
const ROWS = 3;

/** Triangles of a trunk around eye level, in the tree's own space, kept per bark geometry. */
class Trunks {
  private readonly bands = new Map<THREE.BufferGeometry, Array<{ lo: number; hi: number; tris: number[] }>>();

  private band(g: THREE.BufferGeometry, lo: number, hi: number): number[] {
    const kept = this.bands.get(g) ?? [];
    this.bands.set(g, kept);
    const known = kept.find((b) => b.lo <= lo && b.hi >= hi);
    if (known) return known.tris;
    const wide = { lo: lo * 0.8, hi: hi * 1.25, tris: [] as number[] };
    const p = g.attributes.position;
    const idx = g.index;
    const n = idx ? idx.count : p.count;
    for (let k = 0; k < n; k += 3) {
      const v = [0, 1, 2].map((o) => (idx ? idx.getX(k + o) : k + o));
      const ys = v.map((i) => p.getY(i));
      if (Math.max(...ys) < wide.lo || Math.min(...ys) > wide.hi) continue;
      // Boughs reach through the band too; paint belongs on the bole.
      if (v.some((i) => Math.hypot(p.getX(i), p.getZ(i)) > 1.6)) continue;
      for (const i of v) wide.tris.push(p.getX(i), p.getY(i), p.getZ(i));
    }
    kept.push(wide);
    return wide.tris;
  }

  /** First bark met along a ray in world space, or null. */
  hit(tree: PaintedTree, inverse: THREE.Matrix4, origin: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3): boolean {
    const o = origin.clone().applyMatrix4(inverse);
    const d = dir.clone().transformDirection(inverse);
    const tris = this.band(tree.bark, o.y - 0.12, o.y + 0.12);
    const ray = new THREE.Ray(o, d);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const at = new THREE.Vector3();
    let best = Infinity;
    for (let k = 0; k < tris.length; k += 9) {
      a.set(tris[k], tris[k + 1], tris[k + 2]);
      b.set(tris[k + 3], tris[k + 4], tris[k + 5]);
      c.set(tris[k + 6], tris[k + 7], tris[k + 8]);
      if (!ray.intersectTriangle(a, b, c, false, at)) continue;
      const far = at.distanceToSquared(o);
      if (far < best) {
        best = far;
        out.copy(at);
      }
    }
    return best < Infinity;
  }
}

/** Old paint, gone chalky, with bark showing through where it has flaked. */
function paintMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -4;
  const aux = attribute('aux', 'vec2');
  const n = texture(groundTexture(), uv().mul(0.31).add(aux.y));
  const grain = texture(groundTexture(), uv().mul(1.7).add(aux.y));
  const edge = uv().x.min(uv().x.oneMinus()).mul(5).min(uv().y.min(uv().y.oneMinus()).mul(9)).clamp(0, 1);
  // Flakes first along the furrows and at the edges of the stroke.
  const held = n.r.mul(0.6).add(grain.r.mul(0.55)).add(edge.mul(0.42)).add(aux.x.mul(0.36));
  mat.opacityNode = step(0.86, held);
  mat.colorNode = mix(attribute('color', 'vec3').mul(vec3(0.72, 0.68, 0.6)), attribute('color', 'vec3'), smoothstep(0.86, 1.15, held)).mul(grain.r.mul(0.3).add(0.82));
  mat.name = 'trail-blaze';
  return mat;
}

/** Paints every blaze on to the bark of its tree, as one mesh. */
export function buildBlazes(blazes: readonly Blaze[], trees: ReadonlyMap<string, PaintedTree>): THREE.Mesh | null {
  const trunks = new Trunks();
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const uvs: number[] = [];
  const aux: number[] = [];
  const index: number[] = [];
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const origin = new THREE.Vector3();
  const at = new THREE.Vector3();
  for (const b of blazes) {
    const tree = trees.get(`${b.x.toFixed(2)},${b.z.toFixed(2)}`);
    if (!tree) continue;
    matrix.fromArray(tree.matrix as number[]);
    const inverse = matrix.clone().invert();
    const r = (b.faces * Math.PI) / 180;
    const out = new THREE.Vector3(Math.sin(r), 0, -Math.cos(r));
    const across = new THREE.Vector3(-out.z, 0, out.x);
    const inward = out.clone().negate();
    color.setHex(PAINT[b.color]).multiplyScalar(0.74 + b.fresh * 0.26);
    const foot = matrix.elements[13];
    for (const row of b.double ? [0, 1] : [0]) {
      const middle = foot + EYE + row * (HEIGHT + 0.07);
      const first = pos.length / 3;
      let whole = true;
      for (let j = 0; j <= ROWS && whole; j++) {
        for (let i = 0; i <= COLS && whole; i++) {
          const u = i / COLS;
          const v = j / ROWS;
          // The upper of a pair is set to one side, toward the turn.
          const off = (u - 0.5) * WIDTH + (row ? 0.03 : 0);
          origin.set(b.x, middle + (v - 0.5) * HEIGHT, b.z).addScaledVector(out, 1.6).addScaledVector(across, off);
          if (!trunks.hit(tree, inverse, origin, inward, at)) {
            whole = false;
            break;
          }
          at.applyMatrix4(matrix).addScaledVector(out, 0.006);
          pos.push(at.x, at.y, at.z);
          nrm.push(out.x + across.x * (u - 0.5) * 0.7, 0.05, out.z + across.z * (u - 0.5) * 0.7);
          col.push(color.r, color.g, color.b);
          uvs.push(u, v);
          aux.push(b.fresh, (b.seed % 97) / 97);
        }
      }
      if (!whole) {
        // Missed the bole (a lean or a fork): leave this one unpainted.
        for (const [list, size] of [[pos, 3], [nrm, 3], [col, 3], [uvs, 2], [aux, 2]] as const) list.length = first * size;
        continue;
      }
      for (let j = 0; j < ROWS; j++) {
        for (let i = 0; i < COLS; i++) {
          const a = first + j * (COLS + 1) + i;
          index.push(a, a + 1, a + COLS + 1, a + 1, a + COLS + 2, a + COLS + 1);
        }
      }
    }
  }
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 2));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, paintMaterial());
  mesh.name = 'trail-blazes';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
