import * as THREE from 'three/webgpu';
import { attribute, float, mix, positionWorld, smoothstep, texture, vec3 } from 'three/tsl';
import type { Land } from '../../nature/Land';
import { fbm, rnd } from '../../nature/noise';
import type { Pt } from '../../nature/Topo';
import type { Trail } from '../../nature/Trails';
import type { HabitatId } from '../../nature/types';
import { groundTexture, snowMask } from '../GroundMaterial';
import { TERRAIN_HALF } from '../TerrainMesh';

/** Bare trodden earth in each kind of country (sRGB). */
const EARTH: Partial<Record<HabitatId, number>> = {
  meadow: 0x927c56, old_field: 0x9a845c, alder_bank: 0x6f5c40, beaver_pond: 0x65563f, bog: 0x4d3e2d, oak_ridge: 0x947c5a,
  spruce_fir: 0x6b5038, krummholz: 0x837159, alpine: 0x9d9482, hemlock_ravine: 0x6b5239, rich_cove: 0x655039,
};
const LEAF_MOULD = 0x826849;

/** Vertex spacing (m) of the ground meshes near the player (see TerrainMesh and WildTerrain). */
const REACH_STEP = 0.8;
const WILD_STEP = 2;

/**
 * Height of the ground as drawn, which is flat between its vertices. A strip laid on the exact land
 * would dip in and out of those facets.
 */
export class DrawnGround {
  private readonly land: Land;
  private readonly known = new Map<number, number>();

  constructor(land: Land) {
    this.land = land;
  }

  private corner(i: number, j: number, step: number): number {
    const key = (i + 4096) * 8192 + j + 4096 + (step === WILD_STEP ? 1e9 : 0);
    let h = this.known.get(key);
    if (h === undefined) {
      h = this.land.height(i * step, j * step);
      this.known.set(key, h);
    }
    return h;
  }

  at(x: number, z: number): number {
    const step = Math.max(Math.abs(x), Math.abs(z)) < TERRAIN_HALF ? REACH_STEP : WILD_STEP;
    const i = Math.floor(x / step);
    const j = Math.floor(z / step);
    const u = x / step - i;
    const v = z / step - j;
    const b = this.corner(i + 1, j, step);
    const c = this.corner(i, j + 1, step);
    if (u + v < 1) {
      const a = this.corner(i, j, step);
      return a + u * (b - a) + v * (c - a);
    }
    const d = this.corner(i + 1, j + 1, step);
    return d + (1 - u) * (c - d) + (1 - v) * (b - d);
  }

  forget(): void {
    this.known.clear();
  }
}

let material: THREE.MeshStandardNodeMaterial | null = null;

/** Packed soil whose edges fray into the litter. `tread` is x: across (−1 – 1), y: wear, z: 1 on wheel tracks. */
export function treadMaterial(): THREE.MeshStandardNodeMaterial {
  if (material) return material;
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.97, metalness: 0, transparent: true, depthWrite: false });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -3;
  mat.polygonOffsetUnits = -6;
  const tread = attribute('tread', 'vec3');
  const p = positionWorld.xz;
  const broad = texture(groundTexture(), p.mul(1 / 6.5)).r;
  const fine = texture(groundTexture(), p.mul(1 / 1.7));
  const across = tread.x.abs();
  const path = float(1).sub(across);
  // Two wheel ruts with grass between them.
  const ruts = float(1).sub(across.sub(0.56).abs().mul(3.1)).max(float(0.3).sub(across.mul(0.3)));
  const worn = mix(path, ruts, tread.z);
  const ragged = broad.sub(0.5).mul(0.75).add(fine.r.sub(0.5).mul(0.45));
  const amount = smoothstep(0.16, 0.62, worn.add(ragged)).mul(tread.y);
  // A few of this year's leaves have blown back on to it.
  const leaf = smoothstep(0.6, 0.78, fine.g).mul(0.42);
  const soil = attribute('color', 'vec3').mul(fine.r.mul(0.5).add(broad.mul(0.3)).add(0.66));
  mat.colorNode = mix(soil, soil.mul(vec3(1.5, 1.18, 0.8)), leaf);
  mat.opacityNode = amount.mul(0.93).mul(leaf.oneMinus()).mul(snowMask().mul(0.72).oneMinus());
  mat.name = 'trail-tread';
  material = mat;
  return mat;
}

const ACROSS = [-1, -0.6, -0.2, 0.2, 0.6, 1];
const ALONG = 0.6;

/** A strip of tread laid over part of a trail (points `from` to `to`). */
export function treadGeometry(land: Land, ground: DrawnGround, trail: Trail, from: number, to: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const tread: number[] = [];
  const index: number[] = [];
  const earth = new THREE.Color();
  const next = new THREE.Color();
  const { points } = trail;
  const side = (i: number): Pt => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: -(b.z - a.z) / l, z: (b.x - a.x) / l };
  };
  // Drawn wider than the bare tread, so there is room for a ragged edge.
  const half = trail.width * 0.5 * 1.55;
  let rows = 0;
  const blend = earth.setHex(LEAF_MOULD);
  for (let i = from; i < to; i++) {
    const a = points[i];
    const b = points[i + 1];
    const sa = side(i);
    const sb = side(i + 1);
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / ALONG));
    for (let k = 0; k < n + (i === to - 1 ? 1 : 0); k++) {
      const t = k / n;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const sx = sa.x + (sb.x - sa.x) * t;
      const sz = sa.z + (sb.z - sa.z) * t;
      // Fades out at both ends of the trail and grows wider where feet spread.
      const s = i + t;
      const ends = Math.min(1, (s + 0.4) / 1.6, (points.length - 1 - s + 0.4) / 1.6);
      const w = half * (0.82 + fbm(x * 0.13, z * 0.13) * 0.42);
      blend.lerp(next.setHex(EARTH[land.habitatAt(x, z)] ?? LEAF_MOULD), 0.35);
      const shade = 0.88 + rnd(Math.round(s * 7)) * 0.1;
      for (const u of ACROSS) {
        const px = x + sx * u * w;
        const pz = z + sz * u * w;
        const e = 0.7;
        const gx = ground.at(px + e, pz) - ground.at(px - e, pz);
        const gz = ground.at(px, pz + e) - ground.at(px, pz - e);
        const l = Math.hypot(gx, 2 * e, gz);
        pos.push(px, ground.at(px, pz) + 0.016, pz);
        nrm.push(-gx / l, (2 * e) / l, -gz / l);
        col.push(blend.r * shade, blend.g * shade, blend.b * shade);
        tread.push(u, trail.wear * ends, trail.kind === 'road' ? 1 : 0);
      }
      rows++;
    }
  }
  const m = ACROSS.length;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < m - 1; c++) {
      const a = r * m + c;
      index.push(a, a + 1, a + m, a + 1, a + m + 1, a + m);
    }
  }
  // The strip runs either way over the land; make it face the sky.
  const [ax, , az, bx, , bz] = [pos[0], 0, pos[2], pos[3], 0, pos[5]];
  const [cx, cz] = [pos[m * 3], pos[m * 3 + 2]];
  if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) for (let k = 0; k < index.length; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('tread', new THREE.Float32BufferAttribute(tread, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
