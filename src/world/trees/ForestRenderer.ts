import * as THREE from 'three/webgpu';
import type { PlannedTree } from '../../nature/ForestPlan';
import type { Horizon } from '../../nature/Horizon';
import { crownProfile, type CrownProfile } from '../../nature/Sightline';
import { makeInstanced, rnd } from '../FoliageRenderer';
import { SHADOW_LAYER, uploadInstances, type ViewDetail } from '../ViewDetail';
import { TreeGrowth, type TreeEnv, type TreeForm } from './TreeGrower';
import { barkGeometry, farGeometry, leafGeometry, puffGeometry } from './TreeMesher';
import { speciesLooks, type SpeciesLook } from './TreeMaterials';

/** Grown templates per species; instances vary by rotation, scale and tint. */
const VARIANTS = 2;
/** Mid-distance trees and shadows keep one leaf site in this many, enlarged to fill the crown. */
const MID_STRIDE = 3;
/** Metres a tree must cross a detail boundary by before it swaps back. */
const HYSTERESIS = 3;
/** Trees are culled in squares of this size (m). */
const CELL = 40;
const FOREST_ENV: TreeEnv = { openness: 0.15, lightX: 0, lightZ: 0, neighbors: [] };

interface VariantMeshes {
  look: SpeciesLook;
  /** From every branch and leaf, through a thinned crown and a silhouette, to a few-triangle puff. */
  tiers: THREE.InstancedMesh[][];
  counts: number[];
  /** Thinned tree drawn only into the shadow map. */
  shadow: THREE.InstancedMesh[];
  shadowCount: number;
  height: number;
}

interface ForestTree {
  id: string;
  x: number;
  y: number;
  z: number;
  height: number;
  meshes: VariantMeshes;
  matrix: Float32Array;
  tint: THREE.Color;
  tier: number;
  /** Personal multiplier on the detail distances, so trees never swap in a visible ring. */
  swap: number;
}

interface Cell {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Height of the tallest treetop. */
  top: number;
  trees: ForestTree[];
}

/** Draws the planned forest with distance-based detail, skipping whatever is out of view. */
export class ForestRenderer {
  readonly group = new THREE.Group();
  readonly trees: ForestTree[] = [];
  /** Distance (m) within which trees keep every branch and leaf card. */
  nearDistance = 50;
  /** Distance (m) beyond which trees become silhouettes. */
  lodDistance = 130;
  /** Distance (m) beyond which silhouettes become puffs. */
  farDistance = 330;
  /** Shrinks every detail distance, for example under a closed canopy where little is visible far off. */
  detailScale = 1;
  /** Where each species carries its leaves, for judging what they hide. */
  readonly crowns = new Map<string, CrownProfile>();
  private readonly variants: VariantMeshes[] = [];
  private readonly cells: Cell[] = [];

  constructor(plan: readonly PlannedTree[]) {
    const bySpecies = new Map<string, PlannedTree[]>();
    for (const t of plan) {
      const list = bySpecies.get(t.id);
      if (list) list.push(t);
      else bySpecies.set(t.id, [t]);
    }
    const looks = speciesLooks();
    const cells = new Map<string, ForestTree[]>();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    for (const [id, trees] of bySpecies) {
      const look = looks.get(id)!;
      for (let v = 0; v < VARIANTS; v++) {
        const mine = trees.filter((t) => Math.floor(rnd(t.seed + 23) * VARIANTS) === v);
        if (!mine.length) continue;
        const meshes = this.buildVariant(look, id.length * 101 + v * 7, mine.length);
        for (const t of mine) {
          q.setFromAxisAngle(up, rnd(t.seed + 7) * 6.28);
          m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.scale, t.scale * (0.92 + rnd(t.seed + 17) * 0.16), t.scale));
          const tree: ForestTree = {
            id,
            x: t.x,
            y: t.y,
            z: t.z,
            height: meshes.height * t.scale,
            meshes,
            matrix: new Float32Array(m.elements),
            tint: new THREE.Color().setRGB(0.88 + rnd(t.seed) * 0.24, 0.88 + rnd(t.seed + 1) * 0.24, 0.88 + rnd(t.seed + 2) * 0.2),
            tier: 3,
            swap: 0.88 + rnd(t.seed + 29) * 0.24,
          };
          this.trees.push(tree);
          const key = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
          const cell = cells.get(key);
          if (cell) cell.push(tree);
          else cells.set(key, [tree]);
        }
      }
    }
    for (const trees of cells.values()) {
      const box = new THREE.Box3();
      for (const t of trees) {
        const r = t.height * 0.45;
        box.expandByPoint(new THREE.Vector3(t.x - r, t.y, t.z - r)).expandByPoint(new THREE.Vector3(t.x + r, t.y + t.height * 1.1, t.z + r));
      }
      const s = box.getBoundingSphere(new THREE.Sphere());
      this.cells.push({ x: s.center.x, y: s.center.y, z: s.center.z, radius: s.radius, top: box.max.y, trees });
    }
  }

  private buildVariant(look: SpeciesLook, seed: number, capacity: number): VariantMeshes {
    const conifer = look.record.type === 'conifer';
    const g = new TreeGrowth(look.record.form as TreeForm, seed);
    // Grown in stages so limbs develop and self-prune as the crown rises, like a real stand tree.
    for (const s of [0.25, 0.5, 0.75]) g.growTo(s, FOREST_ENV);
    const sk = g.growTo(0.9 + (seed % 3) * 0.05, FOREST_ENV);
    if (!this.crowns.has(look.record.id)) this.crowns.set(look.record.id, crownProfile(sk.leaves, sk.height));
    const midBark = barkGeometry(sk, conifer ? 0.07 : 0.08, look.barkColor, seed);
    const midLeaves = leafGeometry(sk, seed, MID_STRIDE);
    const tiers = [
      [makeInstanced(barkGeometry(sk, conifer ? 0.03 : 0.035, look.barkColor, seed), look.bark, capacity), makeInstanced(leafGeometry(sk, seed), look.leaves, capacity)],
      [makeInstanced(midBark, look.bark, capacity), makeInstanced(midLeaves, look.leaves, capacity)],
      [makeInstanced(farGeometry(sk, conifer, look.barkColor, seed), look.far, capacity)],
      [makeInstanced(puffGeometry(sk, conifer, look.barkColor, seed), look.far, capacity)],
    ];
    const shadow = [makeInstanced(midBark, look.bark, capacity), makeInstanced(midLeaves, look.leaves, capacity)];
    for (const mesh of tiers.flat()) mesh.receiveShadow = true;
    for (const mesh of shadow) {
      mesh.castShadow = true;
      mesh.layers.set(SHADOW_LAYER);
    }
    this.group.add(...tiers.flat(), ...shadow);
    const v: VariantMeshes = { look, tiers, counts: tiers.map(() => 0), shadow, shadowCount: 0, height: sk.height };
    this.variants.push(v);
    return v;
  }

  /** Number of forest trees of each species (for the journal and tests). */
  census(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of this.trees) out[t.id] = (out[t.id] ?? 0) + 1;
    return out;
  }

  /** Swaps distant deciduous crowns between solid and see-through as their leaves fall and return. */
  applySeason(preview?: 'bare'): void {
    for (const v of this.variants) {
      const { far, farBare, leafAmount, high } = v.look;
      const material = farBare && (preview === 'bare' || Math.min(leafAmount.value, high.leafAmount.value) < 0.65) ? farBare : far;
      for (const mesh of [...v.tiers[2], ...v.tiers[3]]) mesh.material = material;
    }
  }

  /** Chooses which trees to draw from this viewpoint, how detailed each is, and which cast shadows. */
  update(view: ViewDetail, horizon?: Horizon): void {
    for (const v of this.variants) {
      v.counts.fill(0);
      v.shadowCount = 0;
    }
    for (const c of this.cells) {
      const seen = view.sees(c.x, c.y, c.z, c.radius) && !horizon?.hides(c.x, c.top, c.z, c.radius);
      const shades = view.shades(c.x, c.y, c.z, c.radius);
      if (!seen && !shades) continue;
      for (const t of c.trees) {
        const ms = t.meshes;
        const y = t.y + t.height / 2;
        const radius = t.height * 0.75;
        if (seen && view.sees(t.x, y, t.z, radius)) {
          const d = view.distance(t.x, t.z);
          // Smaller trees lose their detail sooner.
          const size = this.detailScale * t.swap * Math.min(1, 0.35 + t.height / 18);
          const limits = [this.nearDistance, this.lodDistance, this.farDistance];
          let tier = 0;
          while (tier < 3 && d > limits[tier] * size + (t.tier <= tier ? HYSTERESIS : 0)) tier++;
          t.tier = tier;
          place(ms.tiers[tier], ms.counts[tier]++, t);
        }
        if (shades && view.shades(t.x, y, t.z, radius)) place(ms.shadow, ms.shadowCount++, t);
      }
    }
    for (const v of this.variants) {
      v.tiers.forEach((meshes, tier) => meshes.forEach((mesh) => uploadInstances(mesh, v.counts[tier])));
      for (const mesh of v.shadow) uploadInstances(mesh, v.shadowCount);
    }
  }
}

function place(meshes: THREE.InstancedMesh[], i: number, t: ForestTree): void {
  for (const mesh of meshes) {
    mesh.instanceMatrix.array.set(t.matrix, i * 16);
    t.tint.toArray(mesh.instanceColor!.array, i * 3);
  }
}
