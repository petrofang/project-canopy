import * as THREE from 'three/webgpu';
import { getFlora, type WatershedSim } from '../../sim/WatershedSim';
import type { PlantInstance, Tile } from '../../sim/Types';
import { makeInstanced } from '../FoliageRenderer';
import { TILE_SIZE, tileCenterXZ, type TerrainMesh } from '../TerrainMesh';
import { TreeGrowth, type TreeEnv, type TreeForm } from './TreeGrower';
import { barkGeometry, leafGeometry } from './TreeMesher';
import { RENDER_TREES, speciesLooks, type RenderTree } from './TreeMaterials';

/** Saplings start this fraction of mature size and keep growing past "ecologically mature". */
const SEEDLING_SIZE = 0.07;
const MAX_SIZE = 1.1;
/** Regrow when the target size moves this much. */
const REGROW_STEP = 0.025;
/** Max milliseconds of growth work per frame. */
const FRAME_BUDGET_MS = 6;
const ALDER_MATURE_DAYS = 16;

interface Individual {
  growth: TreeGrowth;
  x: number;
  z: number;
  y: number;
  rotation: number;
  size: number;
  bark: THREE.InstancedMesh | null;
  leaves: THREE.InstancedMesh | null;
}

interface PlantedTree {
  key: string;
  tile: Tile;
  record: RenderTree;
  plant: PlantInstance;
  individuals: Individual[];
  target: number;
}

const RECORDS = new Map(RENDER_TREES.map((r) => [r.id, r]));

/** Target visual size from age: fast early height growth that slows toward maturity. */
export function plantedSize(plant: PlantInstance, matureDays: number): number {
  const t = plant.ageDays / matureDays;
  return Math.min(MAX_SIZE, SEEDLING_SIZE + (1 - SEEDLING_SIZE) * Math.pow(Math.min(t, 1), 0.85) + Math.max(0, t - 1) * 0.04);
}

/**
 * Trees the player plants. Each is a persistent {@link TreeGrowth}: as it ages its skeleton grows
 * incrementally, reacting to neighbouring crowns and the open light over the stream.
 */
export class TreeRenderer {
  readonly group = new THREE.Group();
  private readonly sim: WatershedSim;
  private readonly terrain: TerrainMesh;
  private readonly trees = new Map<string, PlantedTree>();
  private readonly anchors = new Map<string, [number, number]>();
  private readonly queue: PlantedTree[] = [];

  constructor(sim: WatershedSim, terrain: TerrainMesh) {
    this.sim = sim;
    this.terrain = terrain;
    this.sync();
  }

  setAnchor(tile: Tile, speciesId: string, wx: number, wz: number): void {
    this.anchors.set(`${tile.x},${tile.z}:${speciesId}`, [wx, wz]);
  }

  /** All planted individuals (positions and crown sizes), for tests and neighbour lookups. */
  get individuals(): Array<{ id: string; x: number; z: number; size: number; height: number }> {
    const out: Array<{ id: string; x: number; z: number; size: number; height: number }> = [];
    for (const t of this.trees.values()) for (const i of t.individuals) out.push({ id: t.record.id, x: i.x, z: i.z, size: i.size, height: t.record.form.height * i.size });
    return out;
  }

  /** Matches planted trees to the simulation and queues growth where needed. */
  sync(): void {
    const seen = new Set<string>();
    for (const tile of this.sim.tiles) {
      for (const plant of tile.plants) {
        const record = RECORDS.get(plant.speciesId);
        if (!record) continue;
        const key = `${tile.x},${tile.z}:${record.id}`;
        seen.add(key);
        let tree = this.trees.get(key);
        if (!tree) {
          tree = { key, tile, record, plant, individuals: this.place(tile, record, key), target: 0 };
          this.trees.set(key, tree);
        }
        tree.plant = plant;
        // Alder (not a researched forest tree) matures on the shared shrub schedule.
        const matureDays = getFlora(record.id)?.tree?.matureDays ?? ALDER_MATURE_DAYS;
        tree.target = plantedSize(plant, matureDays);
        if (tree.individuals.some((i) => tree!.target - i.size >= REGROW_STEP || !i.bark) && !this.queue.includes(tree)) this.queue.push(tree);
        // Wilting trees yellow.
        const w = 1 - plant.health;
        for (const ind of tree.individuals) ind.leaves?.instanceColor?.array.set([1, 1 - w * 0.25, 1 - w * 0.6]);
        for (const ind of tree.individuals) if (ind.leaves?.instanceColor) ind.leaves.instanceColor.needsUpdate = true;
      }
    }
    for (const [key, tree] of this.trees) {
      if (seen.has(key)) continue;
      for (const ind of tree.individuals) this.dispose(ind);
      this.trees.delete(key);
      const qi = this.queue.indexOf(tree);
      if (qi >= 0) this.queue.splice(qi, 1);
    }
  }

  /** Grows queued trees within a per-frame time budget. Returns whether work remains. */
  tick(): boolean {
    const start = performance.now();
    while (this.queue.length && performance.now() - start < FRAME_BUDGET_MS) {
      const tree = this.queue[0];
      const ind = tree.individuals.find((i) => tree.target - i.size >= REGROW_STEP || !i.bark);
      if (!ind) {
        this.queue.shift();
        continue;
      }
      this.grow(tree, ind, tree.target);
    }
    return this.queue.length > 0;
  }

  /** Grows everything queued immediately (loading a save, tests). */
  flush(): void {
    while (this.queue.length) {
      const tree = this.queue.shift()!;
      for (const ind of tree.individuals) if (tree.target - ind.size >= REGROW_STEP || !ind.bark) this.grow(tree, ind, tree.target);
    }
  }

  private place(tile: Tile, record: RenderTree, key: string): Individual[] {
    const [cx, cz] = tileCenterXZ(tile.x, tile.z);
    const [ax, az] = this.anchors.get(key) ?? [cx, cz];
    // Conifers' narrow crowns and alder clumps pack two to a tile; broadleaf trees need the whole tile.
    const count = record.type === 'conifer' || record.id === 'speckled_alder' ? 2 : 1;
    const seed = tile.x * 7919 + tile.z * 104729 + record.id.length * 31;
    const out: Individual[] = [];
    for (let k = 0; k < count; k++) {
      let x = ax + (k ? Math.cos(seed) * 4 : 0);
      let z = az + (k ? Math.sin(seed) * 4 : 0);
      x = THREE.MathUtils.clamp(x, cx - TILE_SIZE / 2 + 1, cx + TILE_SIZE / 2 - 1);
      z = THREE.MathUtils.clamp(z, cz - TILE_SIZE / 2 + 1, cz + TILE_SIZE / 2 - 1);
      // Keep trunks out of the channel by drawing them toward the tile centre.
      for (let i = 0; i < 8 && this.terrain.distanceToStream(x, z) < 3; i++) {
        x += (cx - x) * 0.25;
        z += (cz - z) * 0.25;
      }
      out.push({ growth: new TreeGrowth(record.form as TreeForm, seed + k * 977), x, z, y: this.terrain.heightAt(x, z) - 0.1, rotation: (seed % 628) / 100 + k, size: 0, bark: null, leaves: null });
    }
    return out;
  }

  /** The environment a tree grows into: other crowns nearby and open light over the stream. */
  private environment(tree: PlantedTree, ind: Individual): TreeEnv {
    const neighbors: TreeEnv['neighbors'] = [];
    for (const other of this.trees.values()) {
      for (const o of other.individuals) {
        if (o === ind || o.size <= 0) continue;
        const dx = o.x - ind.x;
        const dz = o.z - ind.z;
        if (dx * dx + dz * dz > 30 * 30) continue;
        // Rotate into the tree's local frame (its mesh is rotated by `rotation`).
        const c = Math.cos(ind.rotation);
        const s = Math.sin(ind.rotation);
        neighbors.push({ x: dx * c - dz * s, z: dx * s + dz * c, r: Math.max(0.5, (other.record.form.crownWidth / 2) * o.size * 0.8) });
      }
    }
    // Light comes from the open channel: the downhill gradient of distance-to-stream.
    const e = 2;
    const gx = this.terrain.distanceToStream(ind.x + e, ind.z) - this.terrain.distanceToStream(ind.x - e, ind.z);
    const gz = this.terrain.distanceToStream(ind.x, ind.z + e) - this.terrain.distanceToStream(ind.x, ind.z - e);
    const gl = Math.hypot(gx, gz) || 1;
    const c = Math.cos(ind.rotation);
    const s = Math.sin(ind.rotation);
    const lx = -gx / gl;
    const lz = -gz / gl;
    const openness = THREE.MathUtils.clamp(0.3 + 0.7 * tree.tile.soil.sunlight, 0, 1);
    return { openness, lightX: lx * c - lz * s, lightZ: lx * s + lz * c, neighbors };
  }

  private grow(tree: PlantedTree, ind: Individual, size: number): void {
    const look = speciesLooks().get(tree.record.id)!;
    const sk = ind.growth.growTo(size, this.environment(tree, ind));
    ind.size = ind.growth.currentSize;
    const bark = barkGeometry(sk, 0.004 + 0.012 * Math.min(1, size), look.barkColor, tree.key.length);
    const leaves = leafGeometry(sk, tree.key.length * 13);
    if (!ind.bark) {
      ind.bark = makeInstanced(bark, look.bark, 1);
      ind.leaves = makeInstanced(leaves, look.leaves, 1);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(ind.x, ind.y, ind.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ind.rotation), new THREE.Vector3(1, 1, 1));
      for (const mesh of [ind.bark, ind.leaves]) {
        mesh.count = 1;
        mesh.setMatrixAt(0, m);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
        this.group.add(mesh);
      }
    } else {
      ind.bark.geometry.dispose();
      ind.leaves!.geometry.dispose();
      ind.bark.geometry = bark;
      ind.leaves!.geometry = leaves;
      // The crown grew, so its culling bounds must be measured again.
      ind.bark.boundingSphere = ind.leaves!.boundingSphere = null;
    }
  }

  private dispose(ind: Individual): void {
    for (const mesh of [ind.bark, ind.leaves]) {
      if (!mesh) continue;
      mesh.geometry.dispose();
      this.group.remove(mesh);
      mesh.dispose();
    }
  }
}
