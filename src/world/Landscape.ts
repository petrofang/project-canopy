import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TreeIndex, planForest, type Clearing } from '../nature/ForestPlan';
import { Horizon } from '../nature/Horizon';
import { LAND_HALF } from '../nature/Land';
import type { HabitatId, WorldQuery } from '../nature/types';
import { RENDER_TREES } from './trees/TreeMaterials';
import { HALF_EXTENT, TERRAIN_HALF, fbm, type TerrainMesh } from './TerrainMesh';
import { Ponds } from './Ponds';
import { WildTerrain } from './WildTerrain';
import { makeInstanced, rnd, tintable } from './FoliageRenderer';
import { ForestRenderer } from './trees/ForestRenderer';
import type { ViewDetail } from './ViewDetail';

/** Mature height (m) of each tree species. */
const TREE_HEIGHT = new Map(RENDER_TREES.map((r) => [r.id, r.form.height]));
const ROCKS = 700;
const LOGS = 420;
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

export class Landscape {
  readonly group = new THREE.Group();
  /** Camp position (on the ground) and the direction it faces, down the valley. */
  readonly camp: THREE.Vector3;
  readonly campFacing: number;
  private readonly fireLight: THREE.PointLight;
  private readonly flames: THREE.Mesh[] = [];
  private readonly terrain: TerrainMesh;
  readonly forest: ForestRenderer;
  readonly wild: WildTerrain;
  readonly ponds: Ponds;
  readonly horizon: Horizon;
  /** Where forest trees stand, for collisions and animals. */
  readonly trees: TreeIndex;

  constructor(terrain: TerrainMesh, clearings: readonly Clearing[] = []) {
    this.terrain = terrain;
    const cz = -HALF_EXTENT + 4;
    const cx = terrain.axisX(cz) + 14;
    this.wild = new WildTerrain(terrain.land, TERRAIN_HALF);
    this.ponds = new Ponds(terrain.land);
    this.horizon = new Horizon(terrain.land);
    const plan = planForest(terrain.land, [{ x: cx, z: cz, radius: 12 }, ...clearings]);
    this.trees = new TreeIndex(plan);
    this.forest = new ForestRenderer(plan);
    this.group.add(this.wild.group, this.ponds.group, this.forest.group);
    this.buildRocks();
    this.camp = new THREE.Vector3(cx, terrain.heightAt(cx, cz), cz);
    this.campFacing = 0;
    this.fireLight = new THREE.PointLight(0xff8a3c, 0, 18, 1.8);
    this.buildCamp();
  }

  /** Plant cover the restorable reach can carry; grows as the brook heals. */
  reachVigor = 0.1;
  /** The world as animals and wild plants need to know it. */
  readonly query: WorldQuery = {
    heightAt: (x, z) => this.terrain.heightAt(x, z),
    waterAt: (x, z) => this.terrain.waterSurfaceAt(x, z),
    habitatAt: (x, z) => this.terrain.land.habitatAt(x, z),
    vigorAt: (x, z) => (Math.abs(x) < HALF_EXTENT && Math.abs(z) < HALF_EXTENT ? this.reachVigor : 1),
    treesNear: (x, z, r) => this.trees.near(x, z, r).map((t) => ({ x: t.x, y: t.y, z: t.z, id: t.id, height: t.scale * (TREE_HEIGHT.get(t.id) ?? 20) })),
  };

  /** Picks which forest trees to draw, and how detailed, for the current view. */
  updateLod(view: ViewDetail): void {
    this.horizon.update(view.position.x, view.position.y + 1, view.position.z);
    this.forest.update(view, this.horizon);
  }

  private buildRocks(): void {
    const land = this.terrain.land;
    const meshes = [0, 1, 2].map((k) => makeInstanced(...tintable(boulderGeometry(k * 4.7), 0.92), ROCKS));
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
      if (rnd(i + 1) > (nearBank ? 0.6 : BOULDERS[habitat])) continue;
      const k = i % 3;
      if (counts[k] >= ROCKS) continue;
      const s = nearBank ? 0.35 + rnd(i + 2) ** 2 * 1.4 : 0.35 + rnd(i + 2) ** 4 * 3.2;
      // Seat each boulder into the slope: tilt toward the surface normal and bury its lower half.
      this.terrain.normalAt(wx, wz, nrm);
      q.setFromUnitVectors(up, nrm).multiply(q2.setFromEuler(e.set((rnd(i + 3) - 0.5) * 0.4, rnd(i + 4) * 6.28, (rnd(i + 5) - 0.5) * 0.4)));
      m.compose(new THREE.Vector3(wx, land.height(wx, wz) - s * 0.35, wz), q, new THREE.Vector3(s, s, s));
      meshes[k].setMatrixAt(counts[k], m);
      // Granite greys with moss and lichen tints; mossier in deep shade.
      const moss = habitat === 'hemlock_ravine' || habitat === 'spruce_fir' ? 0.12 : 0;
      c.setHSL(0.1 + rnd(i + 6) * 0.15, 0.05 + rnd(i + 7) * 0.1 + moss, 0.34 + rnd(i + 8) * 0.12 - moss * 0.6);
      meshes[k].setColorAt(counts[k]++, c);
    }
    meshes.forEach((mesh, k) => {
      mesh.count = counts[k];
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });

    const logs = makeInstanced(...tintable(new THREE.CylinderGeometry(0.2, 0.28, 7, 9).rotateZ(Math.PI / 2), 1), LOGS);
    let n = 0;
    for (let i = 0; i < 9000 && n < LOGS; i++) {
      const wx = (rnd(i * 7.1) - 0.5) * LAND_HALF * 1.9;
      const wz = (rnd(i * 8.3 + 4) - 0.5) * LAND_HALF * 1.9;
      const habitat = land.habitatAt(wx, wz);
      if (!['hardwood', 'rich_cove', 'hemlock_ravine', 'spruce_fir', 'vernal_pool'].includes(habitat) || this.terrain.distanceToStream(wx, wz) < 8) continue;
      const yaw = rnd(i + 1) * 6.28;
      const s = 0.6 + rnd(i + 2) * 0.7;
      // Lie along the ground between the heights of both ends.
      const dx = Math.cos(yaw) * 3 * s;
      const dz = -Math.sin(yaw) * 3 * s;
      const a = land.height(wx - dx, wz - dz);
      const b = land.height(wx + dx, wz + dz);
      e.set(0, yaw, Math.atan2(b - a, 6 * s), 'YZX');
      m.compose(new THREE.Vector3(wx, (a + b) / 2 + 0.1 * s, wz), q.setFromEuler(e), new THREE.Vector3(s, s, s));
      logs.setMatrixAt(n, m);
      logs.setColorAt(n++, c.setHSL(0.09 + rnd(i + 5) * 0.12, 0.18, 0.2 + rnd(i + 6) * 0.1));
    }
    logs.count = n;
    logs.castShadow = true;
    logs.receiveShadow = true;
    this.group.add(logs);
  }

  private buildCamp(): void {
    const camp = new THREE.Group();
    camp.position.copy(this.camp);
    const canvas = new THREE.MeshStandardMaterial({ color: 0x6b6646, roughness: 0.9, side: THREE.DoubleSide });
    const aFrame = new THREE.Shape([new THREE.Vector2(-1.05, 0), new THREE.Vector2(1.05, 0), new THREE.Vector2(0, 1.35)]);
    const tent = new THREE.Mesh(new THREE.ExtrudeGeometry(aFrame, { depth: 2.6, bevelEnabled: false }).translate(0, 0, -1.3), canvas);
    tent.castShadow = true;
    tent.receiveShadow = true;
    tent.position.set(-2.8, 0, -1.5);
    tent.rotation.y = 0.5;
    camp.add(tent);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5d5a55, roughness: 0.95 });
    const stone = boulderGeometry(9.1);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const s = new THREE.Mesh(stone, stoneMat);
      s.scale.setScalar(0.16 + rnd(i) * 0.06);
      s.position.set(Math.cos(a) * 0.55, 0.05, Math.sin(a) * 0.55);
      s.castShadow = true;
      camp.add(s);
    }
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3a2d22, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.8, 6), woodMat);
      w.rotation.set(Math.PI / 2 - 0.4, (i / 4) * Math.PI * 2, 0);
      w.position.y = 0.15;
      camp.add(w);
    }
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.16 - i * 0.025, 0.55 - i * 0.06, 8, 1, true), flameMat);
      f.position.set((rnd(i) - 0.5) * 0.15, 0.35, (rnd(i + 2) - 0.5) * 0.15);
      this.flames.push(f);
      camp.add(f);
    }
    const sitLog = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.8, 9).rotateZ(Math.PI / 2), woodMat);
    sitLog.position.set(0, 0.2, 1.6);
    sitLog.castShadow = true;
    camp.add(sitLog);

    this.fireLight.position.set(0, 0.7, 0);
    camp.add(this.fireLight);
    this.group.add(camp);
  }

  /** Fire flickers; its light matters most after dusk. */
  tick(time: number, night: number): void {
    const flicker = 0.75 + Math.sin(time * 11) * 0.12 + Math.sin(time * 17.3) * 0.08 + Math.sin(time * 5.1) * 0.05;
    this.fireLight.intensity = (8 + 22 * night) * flicker;
    this.flames.forEach((f, i) => {
      f.scale.set(1, 0.8 + Math.sin(time * (9 + i * 2.3) + i) * 0.25, 1);
      f.rotation.y = time * (0.6 + i * 0.2);
    });
  }
}
