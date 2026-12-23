import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TreeIndex, planForest, type Clearing } from '../nature/ForestPlan';
import { Horizon } from '../nature/Horizon';
import type { Forest, GrownTree } from '../nature/Forest';
import type { TrailNetwork } from '../nature/Trails';
import { LAND_HALF, type Land } from '../nature/Land';
import type { HabitatId, WorldQuery } from '../nature/types';
import { RENDER_TREES } from './trees/TreeMaterials';
import { HALF_EXTENT, TERRAIN_HALF, fbm, type TerrainMesh } from './TerrainMesh';
import { Ponds } from './Ponds';
import { WildTerrain } from './WildTerrain';
import { makeInstanced, rnd } from './FoliageRenderer';
import { CanopyMap, GroundCover } from '../nature/GroundCover';
import { boulderMaterial, logMaterial, snagMaterial } from './StoneAndWood';
import { BARK_FOR_TREE, BARK_SIZE, barkUv, type BarkId } from './Textures';
import { ForestRenderer } from './trees/ForestRenderer';
import { footOf, girthOf, leanOf } from './trees/Posture';
import type { ViewDetail } from './ViewDetail';

/** Mature height (m) of each tree species. */
/** Height (m) of a full-grown tree of each kind, as drawn. */
export const SPECIES_HEIGHT = new Map(RENDER_TREES.map((r) => [r.id, r.form.height]));
const ROCKS = 700;
/** Chance that a boulder site is used, by habitat. */
const BOULDERS: Record<HabitatId, number> = {
  stream: 0, alder_bank: 0.1, meadow: 0, old_field: 0.02, hardwood: 0.05, rich_cove: 0.03, hemlock_ravine: 0.22, oak_ridge: 0.2,
  spruce_fir: 0.14, krummholz: 0.3, alpine: 0.42, bog: 0, beaver_pond: 0.01, vernal_pool: 0,
};

function boulderGeometry(seed: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 2);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm(v.x * 1.8 + seed, v.z * 1.8 + v.y * 1.3 + seed);
    v.multiplyScalar(0.7 + n * 0.6);
    v.y *= 0.65;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Broken bole, one unit tall and one in radius at the base, ending in splinters. */
function snagGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.5, 1, 1, 14, 6, true).translate(0, 0.5, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const y = pos.getY(i);
    // Shallow flutes down the trunk, a flared foot, and a jagged rim.
    const swell = 1 + 0.07 * Math.sin(a * 5) + 0.35 * Math.max(0, 0.12 - y) * 4;
    pos.setXYZ(i, pos.getX(i) * swell, y > 0.99 ? y - 0.05 + 0.09 * rnd(Math.round(((a + Math.PI) / 6.2832) * 14) % 14) : y, pos.getZ(i) * swell);
  }
  g.computeVertexNormals();
  // Snapped-off limbs.
  const stubs = Array.from({ length: 9 }, (_, k) => {
    const y = 0.32 + k * 0.07;
    const length = 1.6 + rnd(k * 3 + 1) * 3.4;
    return new THREE.CylinderGeometry(0.04, 0.13, length, 5, 1, true).translate(0, length / 2, 0).rotateZ(-1.35 + rnd(k) * 0.35).scale(1, 0.055, 1).rotateY(k * 2.4).translate(0, y, 0);
  });
  return mergeGeometries([g, ...stubs]);
}

/** How readily moss covers a boulder, 0 – 1. */
const MOSSY: Partial<Record<HabitatId, number>> = { stream: 0.8, alder_bank: 0.7, hemlock_ravine: 1, spruce_fir: 0.95, rich_cove: 0.85, hardwood: 0.65, krummholz: 0.4, oak_ridge: 0.3, alpine: 0.05, meadow: 0.2, old_field: 0.2 };

/** What a fallen trunk still wears. Birch bark outlasts the wood inside it; most others drop theirs early. */
function logBark(id: string, decay: number): BarkId | null {
  const bark = BARK_FOR_TREE[id];
  if (bark === 'paper_birch' || bark === 'yellow_birch') return decay < 0.8 ? bark : null;
  if (decay > 0.45) return null;
  // A few skins stand for the rest, to save drawing each kind on its own.
  return bark === 'eastern_hemlock' || bark === 'white_pine' || bark === 'tamarack' ? 'eastern_hemlock' : bark?.includes('spruce') || bark === 'balsam_fir' ? 'red_spruce' : 'sugar_maple';
}

/** Stand-in forest for when the grown one cannot be loaded: right species, no histories. */
function scattered(land: Land, clearings: readonly Clearing[]): Forest {
  const trees = planForest(land, clearings).map((t) => ({ ...t, birthYear: 1920, dbhCm: 35 * t.scale, releases: [], sprout: 0, brokenTop: false, sapling: false, lean: null }));
  return { year: 2025, trees, snags: [], logs: [] };
}

export class Landscape {
  readonly group = new THREE.Group();
  /** The field station's position, on the ground. Camp.ts builds what stands there. */
  readonly camp: THREE.Vector3;
  /** Boulders and logs, which leave no room for a tent. */
  readonly litter: Array<{ x: number; z: number; radius: number }> = [];
  private readonly terrain: TerrainMesh;
  readonly forest: ForestRenderer;
  readonly wild: WildTerrain;
  readonly ponds: Ponds;
  readonly horizon: Horizon;
  /** Where forest trees stand, for collisions and animals. */
  readonly trees: TreeIndex<GrownTree>;
  /** The footpaths, which thread between the big trees; whatever still stood in them has been cleared. */
  readonly trails: TrailNetwork;
  /** Whether the trees lived the valley's history, rather than being scattered for want of the grown forest. */
  readonly histories: boolean;
  private readonly grown: Forest;
  private readonly clearings: readonly Clearing[];

  /**
   * @param grown the simulated forest; without it, trees are scattered by habitat instead
   * @param layTrails plans the footpaths among the trees
   */
  constructor(terrain: TerrainMesh, clearings: readonly Clearing[], grown: Forest | null, layTrails: (trees: TreeIndex<GrownTree>, station: { x: number; z: number }) => TrailNetwork) {
    this.terrain = terrain;
    this.clearings = clearings;
    const cz = -HALF_EXTENT + 4;
    const cx = terrain.axisX(cz) + 14;
    this.ponds = new Ponds(terrain.land);
    this.horizon = new Horizon(terrain.land);
    const open = [{ x: cx, z: cz, radius: 12 }, ...clearings];
    this.histories = !!grown;
    this.grown = grown ?? scattered(terrain.land, open);
    const plan = this.grown.trees.filter((t) => open.every((c) => (c.x - t.x) ** 2 + (c.z - t.z) ** 2 >= c.radius * c.radius));
    this.trails = layTrails(new TreeIndex(plan), { x: cx, z: cz });
    const standing = plan.filter((t) => !this.trails.blocks(t.x, t.z, 0.34 * t.scale));
    this.trees = new TreeIndex(standing);
    const cover = new GroundCover(terrain.land, new CanopyMap(standing, LAND_HALF));
    terrain.setCover(cover);
    this.wild = new WildTerrain(terrain.land, TERRAIN_HALF, cover);
    this.forest = new ForestRenderer(standing);
    this.group.add(this.wild.group, this.ponds.group, this.forest.group);
    this.camp = new THREE.Vector3(cx, terrain.heightAt(cx, cz), cz);
    this.buildRocks();
    this.buildSnags();
  }

  /** Plant cover the restorable reach can carry; grows as the brook heals. */
  reachVigor = 0.1;
  /** The world as animals and wild plants need to know it. */
  readonly query: WorldQuery = {
    heightAt: (x, z) => this.terrain.heightAt(x, z),
    waterAt: (x, z) => this.terrain.waterSurfaceAt(x, z),
    habitatAt: (x, z) => this.terrain.land.habitatAt(x, z),
    vigorAt: (x, z) => (Math.abs(x) < HALF_EXTENT && Math.abs(z) < HALF_EXTENT ? this.reachVigor : 1),
    treesNear: (x, z, r) => this.trees.near(x, z, r).map((t) => {
      const [leanX, leanZ] = leanOf(t);
      return { x: t.x, y: t.y, z: t.z, id: t.id, height: t.scale * (SPECIES_HEIGHT.get(t.id) ?? 20), radius: footOf(t), girth: girthOf(t), leanX, leanZ };
    }),
  };

  /** Picks which forest trees to draw, and how detailed, for the current view. */
  updateLod(view: ViewDetail): void {
    this.horizon.update(view.position.x, view.position.y + 1, view.position.z);
    this.forest.update(view, this.horizon);
  }

  private buildRocks(): void {
    const land = this.terrain.land;
    const meshes = [0, 1, 2].map((k) => makeInstanced(boulderGeometry(k * 4.7), boulderMaterial(), ROCKS));
    const stones = meshes.map((mesh) => {
      const stone = new THREE.InstancedBufferAttribute(new Float32Array(ROCKS * 2), 2);
      mesh.geometry.setAttribute('stone', stone);
      return stone;
    });
    const counts = [0, 0, 0];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    for (let i = 0; i < 24000; i++) {
      const wx = (rnd(i * 3.7) - 0.5) * LAND_HALF * 1.95;
      const wz = (rnd(i * 5.3 + 2) - 0.5) * LAND_HALF * 1.95;
      const habitat = land.habitatAt(wx, wz);
      const d = this.terrain.distanceToStream(wx, wz);
      const nearBank = d > 2 && d < 8;
      if (Math.hypot(wx - this.camp.x, wz - this.camp.z) < 11) continue;
      if (rnd(i + 1) > (nearBank ? 0.6 : BOULDERS[habitat])) continue;
      const k = i % 3;
      if (counts[k] >= ROCKS) continue;
      const s = nearBank ? 0.35 + rnd(i + 2) ** 2 * 1.4 : 0.35 + rnd(i + 2) ** 4 * 3.2;
      if (this.trails.blocks(wx, wz, s * 0.6)) continue;
      // Seat each boulder into the slope: tilt toward the surface normal and bury its lower half.
      this.terrain.normalAt(wx, wz, nrm);
      q.setFromUnitVectors(up, nrm).multiply(q2.setFromEuler(e.set((rnd(i + 3) - 0.5) * 0.4, rnd(i + 4) * 6.28, (rnd(i + 5) - 0.5) * 0.4)));
      m.compose(new THREE.Vector3(wx, land.height(wx, wz) - s * 0.35, wz), q, new THREE.Vector3(s, s, s));
      meshes[k].setMatrixAt(counts[k], m);
      this.litter.push({ x: wx, z: wz, radius: s * 0.8 });
      stones[k].setXY(counts[k]++, 0.78 + rnd(i + 6) * 0.36, (MOSSY[habitat] ?? 0.45) * (0.6 + rnd(i + 7) * 0.5));
    }
    meshes.forEach((mesh, k) => {
      mesh.count = counts[k];
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });

    const fallen = this.grown.logs.filter((l) => {
      const x = l.x + (Math.cos(l.angle) * l.length) / 2;
      const z = l.z + (Math.sin(l.angle) * l.length) / 2;
      return Math.hypot(x - this.camp.x, z - this.camp.z) > 16 && this.clearings.every((k) => Math.hypot(x - k.x, z - k.z) > k.radius + 1.5);
    });
    const kinds = new Map<BarkId | null, typeof fallen>();
    for (const l of fallen) {
      const bark = logBark(l.id, l.decay);
      const list = kinds.get(bark);
      if (list) list.push(l);
      else kinds.set(bark, [l]);
    }
    for (const [bark, list] of kinds) {
      // Unit log along +x from its root end, tapering toward the top.
      const geometry = new THREE.CylinderGeometry(0.62, 1, 1, 12).rotateZ(-Math.PI / 2).translate(0.5, 0, 0);
      const span = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4);
      geometry.setAttribute('span', span);
      const logs = makeInstanced(geometry, logMaterial(bark, bark ? BARK_SIZE[bark] : undefined), list.length);
      list.forEach((l, i) => {
        const r = l.dbhCm / 200;
        const rise = l.topY - l.y;
        e.set(0, -l.angle, Math.atan2(rise, l.length), 'YZX');
        // Rotting logs settle, flatten and vanish into the moss.
        m.compose(new THREE.Vector3(l.x, l.y + r * (0.75 - 1.1 * l.decay), l.z), q.setFromEuler(e), new THREE.Vector3(l.length, r * (1 - 0.35 * l.decay), r));
        logs.setMatrixAt(i, m);
        const damp = MOSSY[land.habitatAt(l.x, l.z)] ?? 0.4;
        span.setXYZW(i, bark ? barkUv(bark, r, 1, 1)[0] : 1, l.length, 2 * Math.PI * r, damp * (0.35 + 0.75 * l.decay) * (bark === 'paper_birch' ? 0.65 : 1));
        // Wood goes from silver to the red-brown of rot.
        if (bark) logs.setColorAt(i, c.setScalar(0.95 - l.decay * 0.35));
        else logs.setColorAt(i, c.setHSL(0.075, 0.1 + l.decay * 0.28, 0.56 - l.decay * 0.2));
        for (let t = 0.1; t < 1; t += 0.2) this.litter.push({ x: l.x + Math.cos(l.angle) * l.length * t, z: l.z + Math.sin(l.angle) * l.length * t, radius: 0.6 });
      });
      logs.count = list.length;
      logs.castShadow = true;
      logs.receiveShadow = true;
      this.group.add(logs);
    }
  }

  /** Standing dead trees: weathered, broken-off boles. */
  private buildSnags(): void {
    const snags = this.grown.snags.filter((s) => this.clearings.every((k) => Math.hypot(s.x - k.x, s.z - k.z) > k.radius) && !this.trails.blocks(s.x, s.z, 0.3));
    const mesh = makeInstanced(snagGeometry(), snagMaterial(), Math.max(1, snags.length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    snags.forEach((s, i) => {
      const height = Math.max(1.5, s.scale * (SPECIES_HEIGHT.get(s.id) ?? 20) * s.standing);
      const r = s.dbhCm / 200;
      e.set((rnd(s.seed) - 0.5) * 0.12, rnd(s.seed + 1) * 6.28, (rnd(s.seed + 2) - 0.5) * 0.12);
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromEuler(e), new THREE.Vector3(r, height, r)));
      mesh.setColorAt(i, c.setHSL(0.09, 0.1, 0.42 + rnd(s.seed + 3) * 0.16));
    });
    mesh.count = snags.length;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}
