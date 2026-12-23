import * as THREE from 'three/webgpu';
import { TREE_RECORDS } from '../../sim/TreeSpecies';
import { makeInstanced, rnd } from '../FoliageRenderer';
import { FALL_Z, HALF_EXTENT, fbm, type TerrainMesh } from '../TerrainMesh';
import { SHADOW_LAYER, uploadInstances, type ViewDetail } from '../ViewDetail';
import { TreeGrowth, type TreeEnv, type TreeForm } from './TreeGrower';
import { barkGeometry, farGeometry, leafGeometry } from './TreeMesher';
import { speciesLooks, type SpeciesLook } from './TreeMaterials';

/** Grown templates per species; instances vary by rotation, scale and tint. */
const VARIANTS = 2;
/** Mid-distance trees and shadows keep one leaf site in this many, enlarged to fill the crown. */
const MID_STRIDE = 3;
/** Metres a tree must cross a detail boundary by before it swaps back. */
const HYSTERESIS = 3;
const FOREST_ENV: TreeEnv = { openness: 0.15, lightX: 0, lightZ: 0, neighbors: [] };

export interface SiteInfo {
  /** 0 valley floor – 1 highest forested ground. */
  elevation: number;
  /** Metres to the nearest stream. */
  stream: number;
  /** −1 south-facing … 1 north-facing. */
  north: number;
  /** 0 steep – 1 flat. */
  flat: number;
  /** Near the gorge below the falls. */
  gorge: number;
  /** Old burn / windthrow patches where pioneers dominate. */
  disturbance: number;
}

const bell = (v: number, c: number, w: number) => Math.exp(-(((v - c) / w) ** 2));
const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/**
 * Site preference of each species, following its researched habitat (trees.json):
 * hemlock in cool ravines and along streams, elm on the floodplain, maple and beech on rich
 * mid-slopes (beech on north aspects), oaks and chestnut on drier upper slopes and south-facing
 * ridges, spruce and fir on the cold heights, birch where the forest was disturbed.
 */
export function siteScore(id: string, s: SiteInfo): number {
  const streamside = 1 - smooth(15, 70, s.stream);
  switch (id) {
    case 'eastern_hemlock':
      return 0.3 + 1.4 * streamside + 1.6 * s.gorge + 0.7 * Math.max(0, s.north) - 1.2 * s.elevation;
    case 'american_elm':
      return -0.6 + 2.4 * streamside * s.flat * (1 - smooth(0.1, 0.3, s.elevation));
    case 'sugar_maple':
      return 0.3 + 1.0 * bell(s.elevation, 0.32, 0.2) + 0.3 * s.flat;
    case 'american_beech':
      return 0.2 + 0.9 * bell(s.elevation, 0.42, 0.2) + 0.6 * Math.max(0, s.north);
    case 'northern_red_oak':
      return 0.2 + 1.0 * bell(s.elevation, 0.55, 0.2) + 0.3 * Math.max(0, s.north);
    case 'white_oak':
      return 0.1 + 0.9 * bell(s.elevation, 0.62, 0.18) + 0.7 * Math.max(0, -s.north);
    case 'american_chestnut':
      return 0.1 + 1.0 * bell(s.elevation, 0.7, 0.18) + 0.7 * Math.max(0, -s.north) + 0.3 * (1 - s.flat);
    case 'red_spruce':
      return -0.4 + 1.9 * smooth(0.62, 0.84, s.elevation) + 0.3 * Math.max(0, s.north);
    case 'balsam_fir':
      return -0.7 + 2.2 * smooth(0.76, 0.95, s.elevation);
    case 'paper_birch':
      return -0.4 + 2.4 * s.disturbance + 0.2 * Math.max(0, s.north);
    default:
      return 0;
  }
}

interface Template {
  bark: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
  midBark: THREE.BufferGeometry;
  midLeaves: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  height: number;
}

type Tier = 0 | 1 | 2;

interface VariantMeshes {
  /** Every branch and leaf up close, a thinned version further out, then a single silhouette. */
  tiers: [THREE.InstancedMesh[], THREE.InstancedMesh[], THREE.InstancedMesh[]];
  /** Thinned tree drawn only into the shadow map. */
  shadow: THREE.InstancedMesh[];
  height: number;
}

interface ForestTree {
  x: number;
  y: number;
  z: number;
  scale: number;
  variant: number;
  matrix: Float32Array;
  tint: THREE.Color;
  tier: Tier;
  /** Personal multiplier on the detail distances, so trees never swap in a visible ring. */
  swap: number;
}

interface SpeciesBatch {
  id: string;
  look: SpeciesLook;
  meshes: VariantMeshes[];
  trees: ForestTree[];
}

/** Native forest surrounding the valley, zoned by species habitat, with distance-based detail. */
export class ForestRenderer {
  readonly group = new THREE.Group();
  readonly batches: SpeciesBatch[] = [];
  /** Distance (m) within which trees keep every branch and leaf card. */
  nearDistance = 50;
  /** Distance (m) beyond which trees become silhouettes. */
  lodDistance = 170;

  constructor(terrain: TerrainMesh, surfaceAt: (x: number, z: number) => number, extent: number, count: number) {
    const looks = speciesLooks();
    const ids = TREE_RECORDS.map((r) => r.id);
    const byId = new Map<string, SpeciesBatch>();
    for (const id of ids) {
      const b: SpeciesBatch = { id, look: looks.get(id)!, meshes: [], trees: [] };
      byId.set(id, b);
      this.batches.push(b);
    }

    // Candidate sites, then normalise elevation over them.
    type Site = { x: number; z: number; y: number; nrm: THREE.Vector3; i: number };
    const sites: Site[] = [];
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < count * 30 && sites.length < count; i++) {
      const wx = (rnd(i * 1.13) - 0.5) * extent;
      const wz = (rnd(i * 2.71 + 9) - 0.5) * extent;
      if (Math.abs(wx) < HALF_EXTENT + 6 && Math.abs(wz) < HALF_EXTENT + 6) continue;
      const d = terrain.distanceToStream(wx, wz);
      if (d < 9 + rnd(i + 3) * 8) continue;
      // Patchy forest with open glades on the lower valley floor.
      const density = fbm(wx * 0.012, wz * 0.012);
      const open = Math.abs(wx - terrain.axisX(wz)) < 70 && density < 0.5;
      if (open || rnd(i + 5) > density * 1.6) continue;
      const nrm = new THREE.Vector3();
      terrain.normalAt(wx, wz, nrm);
      if (nrm.y < 0.55) continue;
      const y = surfaceAt(wx, wz);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
      sites.push({ x: wx, z: wz, y: y - 0.2, nrm, i });
    }

    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    for (const s of sites) {
      const info: SiteInfo = {
        elevation: THREE.MathUtils.clamp((s.y - yMin) / Math.max(1, yMax - yMin), 0, 1),
        stream: terrain.distanceToStream(s.x, s.z),
        // The valley runs north (−z, toward the falls) to south.
        north: THREE.MathUtils.clamp(-s.nrm.z / 0.35, -1, 1),
        flat: smooth(0.86, 0.98, s.nrm.y),
        gorge: 1 - smooth(25, 70, Math.hypot(s.z - FALL_Z, s.x - terrain.axisX(s.z)) * 0.6),
        disturbance: smooth(0.6, 0.7, fbm(s.x * 0.018 + 40, s.z * 0.018 - 17)),
      };
      // Weighted choice; per-species noise makes stands rather than salt-and-pepper mixes.
      let total = 0;
      const weights = ids.map((id, k) => {
        const w = Math.exp(2.4 * (siteScore(id, info) + (fbm(s.x * 0.01 + k * 13.7, s.z * 0.01 - k * 5.1) - 0.5) * 1.2));
        total += w;
        return w;
      });
      let pick = rnd(s.i * 3.7 + 1) * total;
      let k = 0;
      while (k < ids.length - 1 && (pick -= weights[k]) > 0) k++;
      const batch = byId.get(ids[k])!;
      const scale = 0.78 + rnd(s.i + 13) * 0.4;
      q.setFromAxisAngle(up, rnd(s.i + 7) * 6.28);
      m.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(scale, scale * (0.92 + rnd(s.i + 17) * 0.16), scale));
      const tint = new THREE.Color().setRGB(0.88 + rnd(s.i) * 0.24, 0.88 + rnd(s.i + 1) * 0.24, 0.88 + rnd(s.i + 2) * 0.2);
      batch.trees.push({
        x: s.x,
        y: s.y,
        z: s.z,
        scale,
        variant: Math.floor(rnd(s.i + 23) * VARIANTS),
        matrix: new Float32Array(m.elements),
        tint,
        tier: 2,
        swap: 0.88 + rnd(s.i + 29) * 0.24,
      });
    }

    // Grow the templates for species that actually occur, then build their instanced meshes.
    for (const b of this.batches) {
      if (!b.trees.length) continue;
      const look = looks.get(b.id)!;
      const conifer = look.record.type === 'conifer';
      for (let v = 0; v < VARIANTS; v++) {
        const t = growTemplate(look.record.form as TreeForm, b.id.length * 101 + v * 7, conifer, look.barkColor);
        const cap = b.trees.filter((tr) => tr.variant === v).length;
        const tiers: VariantMeshes['tiers'] = [
          [makeInstanced(t.bark, look.bark, cap), makeInstanced(t.leaves, look.leaves, cap)],
          [makeInstanced(t.midBark, look.bark, cap), makeInstanced(t.midLeaves, look.leaves, cap)],
          [makeInstanced(t.far, look.far, cap)],
        ];
        const shadow = [makeInstanced(t.midBark, look.bark, cap), makeInstanced(t.midLeaves, look.leaves, cap)];
        for (const mesh of tiers.flat()) mesh.receiveShadow = true;
        for (const mesh of shadow) {
          mesh.castShadow = true;
          mesh.layers.set(SHADOW_LAYER);
        }
        this.group.add(...tiers.flat(), ...shadow);
        b.meshes.push({ tiers, shadow, height: t.height });
      }
    }
  }

  /** Number of forest trees of each species (for the journal and tests). */
  census(): Record<string, number> {
    return Object.fromEntries(this.batches.map((b) => [b.id, b.trees.length]));
  }

  /** Swaps distant deciduous crowns between solid and see-through as their leaves fall and return. */
  applySeason(preview?: 'bare'): void {
    for (const b of this.batches) {
      const { far, farBare, leafAmount } = b.look;
      const material = farBare && (preview === 'bare' || leafAmount.value < 0.65) ? farBare : far;
      for (const ms of b.meshes) for (const mesh of ms.tiers[2]) mesh.material = material;
    }
  }

  /** Chooses which trees to draw from this viewpoint, how detailed each is, and which cast shadows. */
  update(view: ViewDetail): void {
    for (const b of this.batches) {
      const counts = b.meshes.map(() => ({ tiers: [0, 0, 0], shadow: 0 }));
      for (const t of b.trees) {
        const ms = b.meshes[t.variant];
        const n = counts[t.variant];
        const h = ms.height * t.scale;
        const y = t.y + h / 2;
        const radius = h * 0.75;
        if (view.sees(t.x, y, t.z, radius)) {
          const d = view.distance(t.x, t.z);
          const near = this.nearDistance * t.swap + (t.tier === 0 ? HYSTERESIS : 0);
          const mid = this.lodDistance * t.swap + (t.tier <= 1 ? HYSTERESIS : 0);
          t.tier = d < near ? 0 : d < mid ? 1 : 2;
          place(ms.tiers[t.tier], n.tiers[t.tier]++, t);
        }
        if (view.shades(t.x, y, t.z, radius)) place(ms.shadow, n.shadow++, t);
      }
      b.meshes.forEach((ms, v) => {
        ms.tiers.forEach((meshes, tier) => meshes.forEach((mesh) => uploadInstances(mesh, counts[v].tiers[tier])));
        for (const mesh of ms.shadow) uploadInstances(mesh, counts[v].shadow);
      });
    }
  }
}

function place(meshes: THREE.InstancedMesh[], i: number, t: ForestTree): void {
  for (const mesh of meshes) {
    mesh.instanceMatrix.array.set(t.matrix, i * 16);
    t.tint.toArray(mesh.instanceColor!.array, i * 3);
  }
}

function growTemplate(form: TreeForm, seed: number, conifer: boolean, barkColor: THREE.Color): Template {
  const g = new TreeGrowth(form, seed);
  // Grown in stages so limbs develop and self-prune as the crown rises, like a real stand tree.
  for (const s of [0.25, 0.5, 0.75]) g.growTo(s, FOREST_ENV);
  const sk = g.growTo(0.9 + (seed % 3) * 0.05, FOREST_ENV);
  return {
    bark: barkGeometry(sk, conifer ? 0.03 : 0.035, barkColor, seed),
    leaves: leafGeometry(sk, seed),
    midBark: barkGeometry(sk, conifer ? 0.07 : 0.08, barkColor, seed),
    midLeaves: leafGeometry(sk, seed, MID_STRIDE),
    height: sk.height,
    far: farGeometry(sk, conifer, barkColor, seed),
  };
}
