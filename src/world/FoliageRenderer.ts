import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLORA, GRID_SIZE, clamp, type WatershedSim } from '../sim/WatershedSim';
import type { FloraForm } from '../sim/Types';
import { TILE_SIZE, tileCenterXZ, type TerrainMesh } from './TerrainMesh';

interface PartSpec {
  geometry: THREE.BufferGeometry;
  color: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}

/** Bakes a list of primitive parts into one vertex-coloured, non-indexed geometry. */
function bake(parts: PartSpec[]): THREE.BufferGeometry {
  const baked = parts.map((p) => {
    let g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry;
    g.deleteAttribute('uv');
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(p.position ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rotation ?? [0, 0, 0]))),
      new THREE.Vector3(...(p.scale ?? [1, 1, 1])),
    );
    g = g.applyMatrix4(m);
    const c = new THREE.Color(p.color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      const shade = 0.9 + ((i * 7919) % 97) / 97 * 0.2;
      colors[i] = c.r * shade;
      colors[i + 1] = c.g * shade;
      colors[i + 2] = c.b * shade;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  const merged = mergeGeometries(baked);
  merged.computeVertexNormals();
  return merged;
}

const rnd = (seed: number) => {
  const v = Math.sin(seed * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

interface SpeciesModel {
  foliage: THREE.BufferGeometry;
  bloom: THREE.BufferGeometry | null;
  perTile: number;
  spread: number;
  sway: number;
  castShadow: boolean;
}

function buildModels(): Record<string, SpeciesModel> {
  const alderFoliage: PartSpec[] = [
    { geometry: new THREE.CylinderGeometry(0.07, 0.15, 1.8, 7), color: 0x5a4a3c, position: [0, 0.9, 0] },
    { geometry: new THREE.CylinderGeometry(0.03, 0.06, 0.9, 5), color: 0x5a4a3c, position: [0.25, 1.5, 0], rotation: [0, 0, -0.7] },
    { geometry: new THREE.CylinderGeometry(0.03, 0.06, 0.8, 5), color: 0x5a4a3c, position: [-0.2, 1.6, 0.1], rotation: [0.3, 0, 0.7] },
  ];
  const canopy: Array<[number, number, number, number, number]> = [
    [0, 1.75, 0, 0.95, 0x34592a],
    [0.45, 2.15, 0.2, 0.75, 0x3f6b30],
    [-0.4, 2.25, -0.25, 0.7, 0x447234],
    [0.05, 2.7, 0, 0.6, 0x52823a],
    [0.1, 1.9, -0.5, 0.6, 0x3a6230],
  ];
  for (const [x, y, z, r, c] of canopy) {
    alderFoliage.push({ geometry: new THREE.IcosahedronGeometry(r, 1), color: c, position: [x, y, z], scale: [1, 0.78, 1] });
  }
  const alderBloom: PartSpec[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    alderBloom.push({
      geometry: new THREE.CylinderGeometry(0.035, 0.025, 0.22, 5),
      color: 0x8a5a3a,
      position: [Math.cos(a) * 0.85, 1.55 + rnd(i) * 0.6, Math.sin(a) * 0.85],
    });
  }

  const milkweed: PartSpec[] = [{ geometry: new THREE.CylinderGeometry(0.02, 0.035, 1.1, 5), color: 0x5d7d3a, position: [0, 0.55, 0] }];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    milkweed.push({
      geometry: new THREE.SphereGeometry(0.5, 6, 4),
      color: 0x6f9a52,
      position: [Math.cos(a) * 0.12, 0.25 + i * 0.13, Math.sin(a) * 0.12],
      rotation: [0, -a, 0.35],
      scale: [0.42, 0.05, 0.16],
    });
  }
  const milkweedBloom: PartSpec[] = [
    { geometry: new THREE.IcosahedronGeometry(0.13, 1), color: 0xd987b8, position: [0, 1.15, 0] },
    { geometry: new THREE.IcosahedronGeometry(0.1, 1), color: 0xe29cc6, position: [0.12, 1.02, 0.05] },
    { geometry: new THREE.IcosahedronGeometry(0.09, 1), color: 0xc9709f, position: [-0.1, 0.98, -0.06] },
  ];

  const iris: PartSpec[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    iris.push({
      geometry: new THREE.ConeGeometry(0.05, 0.95 - (i % 3) * 0.12, 4),
      color: 0x4f7f4a,
      position: [Math.cos(a) * 0.05, 0.45, Math.sin(a) * 0.05],
      rotation: [Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2],
      scale: [1, 1, 0.35],
    });
  }
  iris.push({ geometry: new THREE.CylinderGeometry(0.015, 0.02, 0.95, 4), color: 0x5a8a50, position: [0, 0.47, 0] });
  const irisBloom: PartSpec[] = [{ geometry: new THREE.IcosahedronGeometry(0.04, 0), color: 0xf2c84b, position: [0, 0.96, 0] }];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    irisBloom.push({
      geometry: new THREE.SphereGeometry(0.5, 6, 4),
      color: 0x5b5fc7,
      position: [Math.cos(a) * 0.09, 0.93, Math.sin(a) * 0.09],
      rotation: [0, -a, -0.5],
      scale: [0.24, 0.04, 0.12],
    });
    irisBloom.push({
      geometry: new THREE.SphereGeometry(0.5, 6, 4),
      color: 0x7b7fe0,
      position: [Math.cos(a + 1) * 0.04, 1.02, Math.sin(a + 1) * 0.04],
      rotation: [0, -a - 1, 0.9],
      scale: [0.16, 0.03, 0.08],
    });
  }

  const violet: PartSpec[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    violet.push({
      geometry: new THREE.SphereGeometry(0.5, 6, 4),
      color: 0x2f5a2a,
      position: [Math.cos(a) * 0.1, 0.09, Math.sin(a) * 0.1],
      rotation: [0, -a, 0.5],
      scale: [0.2, 0.03, 0.18],
    });
  }
  const violetBloom: PartSpec[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    violetBloom.push({ geometry: new THREE.CylinderGeometry(0.008, 0.008, 0.22, 3), color: 0x4a7a3a, position: [Math.cos(a) * 0.08, 0.11, Math.sin(a) * 0.08] });
    violetBloom.push({ geometry: new THREE.IcosahedronGeometry(0.045, 0), color: 0x6a3fa0, position: [Math.cos(a) * 0.08, 0.23, Math.sin(a) * 0.08] });
  }

  const blueberry: PartSpec[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    blueberry.push({
      geometry: new THREE.IcosahedronGeometry(0.22, 1),
      color: i % 2 ? 0x4d6b35 : 0x6a5a33,
      position: [Math.cos(a) * 0.15, 0.2 + rnd(i) * 0.08, Math.sin(a) * 0.15],
      scale: [1, 0.7, 1],
    });
  }
  const blueberryBloom: PartSpec[] = [];
  for (let i = 0; i < 10; i++) {
    const a = i * 2.1;
    blueberryBloom.push({ geometry: new THREE.IcosahedronGeometry(0.035, 0), color: 0x3b4f9a, position: [Math.cos(a) * 0.3, 0.18 + rnd(i + 3) * 0.2, Math.sin(a) * 0.3] });
  }

  const forms: Record<FloraForm, Omit<SpeciesModel, 'foliage' | 'bloom'>> = {
    tree: { perTile: 1, spread: 0.2, sway: 0.025, castShadow: true },
    stalk: { perTile: 5, spread: 0.65, sway: 0.11, castShadow: true },
    blade: { perTile: 6, spread: 0.7, sway: 0.09, castShadow: true },
    tuft: { perTile: 7, spread: 0.7, sway: 0.05, castShadow: false },
    shrub: { perTile: 3, spread: 0.55, sway: 0.03, castShadow: true },
  };
  const geos: Record<string, [PartSpec[], PartSpec[]]> = {
    speckled_alder: [alderFoliage, alderBloom],
    common_milkweed: [milkweed, milkweedBloom],
    blue_flag_iris: [iris, irisBloom],
    swamp_violet: [violet, violetBloom],
    lowbush_blueberry: [blueberry, blueberryBloom],
  };
  const models: Record<string, SpeciesModel> = {};
  for (const sp of FLORA) {
    const [f, b] = geos[sp.id] ?? [milkweed, milkweedBloom];
    models[sp.id] = { foliage: bake(f), bloom: b.length ? bake(b) : null, ...forms[sp.form] };
  }
  return models;
}

function grassTuftGeometry(): THREE.BufferGeometry {
  const parts: PartSpec[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push({
      geometry: new THREE.ConeGeometry(0.035, 0.42 + (i % 3) * 0.1, 3),
      color: 0xffffff,
      position: [Math.cos(a) * 0.06, 0.21, Math.sin(a) * 0.06],
      rotation: [Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35],
    });
  }
  return bake(parts);
}

interface InstanceRecord {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  targetScale: number;
  phase: number;
  bloom: boolean;
  tint: THREE.Color;
}

interface SpeciesBatch {
  model: SpeciesModel;
  foliage: THREE.InstancedMesh;
  bloom: THREE.InstancedMesh | null;
  records: Map<string, InstanceRecord>;
}

const MAX_GRASS = GRID_SIZE * GRID_SIZE * 9;

/** Pre-allocates white instance colours so the GPU pipeline is stable from frame one. */
export function makeInstanced(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

export class FoliageRenderer {
  readonly group = new THREE.Group();
  private readonly sim: WatershedSim;
  private readonly terrain: TerrainMesh;
  private readonly batches = new Map<string, SpeciesBatch>();
  private readonly grass: THREE.InstancedMesh;
  private readonly grassRecords: InstanceRecord[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(sim: WatershedSim, terrain: TerrainMesh) {
    this.sim = sim;
    this.terrain = terrain;
    const models = buildModels();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    for (const sp of FLORA) {
      const model = models[sp.id];
      const capacity = GRID_SIZE * GRID_SIZE * model.perTile;
      const foliage = makeInstanced(model.foliage, material, capacity);
      foliage.castShadow = model.castShadow;
      foliage.receiveShadow = true;
      let bloom: THREE.InstancedMesh | null = null;
      if (model.bloom) {
        bloom = makeInstanced(model.bloom, material, capacity);
        bloom.castShadow = model.castShadow;
        this.group.add(bloom);
      }
      this.group.add(foliage);
      this.batches.set(sp.id, { model, foliage, bloom, records: new Map() });
    }
    this.grass = makeInstanced(grassTuftGeometry(), material, MAX_GRASS);
    this.grass.receiveShadow = true;
    this.group.add(this.grass);
    this.update(true);
  }

  /** Syncs instances with simulation state (new plants grow in over time). */
  update(immediate = false): void {
    for (const [speciesId, batch] of this.batches) {
      const seen = new Set<string>();
      for (const tile of this.sim.tiles) {
        const plant = tile.plants.find((p) => p.speciesId === speciesId);
        if (!plant) continue;
        const slot = tile.plants.indexOf(plant);
        const [cx, cz] = tileCenterXZ(tile.x, tile.z);
        const growth = clamp(0.35 + plant.ageDays * 0.16) * (0.55 + 0.45 * plant.health);
        for (let k = 0; k < batch.model.perTile; k++) {
          const key = `${tile.x},${tile.z},${k}`;
          seen.add(key);
          let rec = batch.records.get(key);
          const isNew = !rec;
          if (!rec) {
            const seed = tile.x * 97 + tile.z * 57 + k * 13 + slot * 7 + speciesId.length;
            const ang = rnd(seed) * Math.PI * 2;
            const rad = batch.model.spread * Math.sqrt(rnd(seed + 1)) * (TILE_SIZE / 2);
            const offset = batch.model.perTile === 1 ? (slot - 1) * 0.35 : 0;
            const x = cx + Math.cos(ang) * rad + offset;
            const z = cz + Math.sin(ang) * rad;
            rec = {
              x,
              y: this.terrain.heightAt(x, z),
              z,
              rotY: rnd(seed + 2) * Math.PI * 2,
              scale: 0.01,
              targetScale: 1,
              phase: rnd(seed + 3) * Math.PI * 2,
              bloom: false,
              tint: new THREE.Color(),
            };
            batch.records.set(key, rec);
          }
          rec.targetScale = growth * (0.85 + rnd(k + tile.x) * 0.3);
          if (isNew && immediate) rec.scale = rec.targetScale;
          rec.bloom = plant.blooming;
          const wilt = 1 - plant.health;
          rec.tint.setRGB(1 - wilt * 0.15, 1 - wilt * 0.35, 1 - wilt * 0.6);
        }
      }
      for (const key of [...batch.records.keys()]) if (!seen.has(key)) batch.records.delete(key);
    }

    this.grassRecords.length = 0;
    const lush = new THREE.Color(0x4f8c34);
    const dry = new THREE.Color(0xc2b26a);
    for (const tile of this.sim.tiles) {
      if (tile.terrain === 'stream') continue;
      const n = Math.round(tile.grassCover * 9);
      const [cx, cz] = tileCenterXZ(tile.x, tile.z);
      const lushness = clamp(tile.soil.moisture * 0.7 + tile.soil.nitrogen * 0.6);
      for (let k = 0; k < n && this.grassRecords.length < MAX_GRASS; k++) {
        const seed = tile.x * 131 + tile.z * 71 + k * 19;
        const x = cx + (rnd(seed) - 0.5) * TILE_SIZE * 0.95;
        const z = cz + (rnd(seed + 1) - 0.5) * TILE_SIZE * 0.95;
        if (this.terrain.distanceToStream(x, z) < 1.7) continue;
        const scale = 0.7 + rnd(seed + 2) * 0.8 + tile.grassCover * 0.6;
        this.grassRecords.push({
          x,
          y: this.terrain.heightAt(x, z),
          z,
          rotY: rnd(seed + 3) * 6.28,
          scale,
          targetScale: scale,
          phase: rnd(seed + 4) * 6.28,
          bloom: false,
          tint: dry.clone().lerp(lush, lushness).multiplyScalar(0.85 + rnd(seed + 5) * 0.3),
        });
      }
    }
    this.grassRecords.forEach((r, i) => this.grass.setColorAt(i, r.tint));
    this.grass.count = this.grassRecords.length;
    if (this.grass.instanceColor) this.grass.instanceColor.needsUpdate = true;
  }

  private writeInstance(mesh: THREE.InstancedMesh, i: number, r: InstanceRecord, sway: number, time: number, scale: number): void {
    const gust = Math.sin(time * 0.35 + r.x * 0.08) * 0.5 + 0.8;
    const sx = Math.sin(time * 1.7 + r.phase + r.x * 0.25) * sway * gust;
    const sz = Math.cos(time * 1.3 + r.phase + r.z * 0.25) * sway * 0.6 * gust;
    this.e.set(sx, r.rotY, sz + sway * 0.4 * gust, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(this.v.set(r.x, r.y - 0.02, r.z), this.q, this.s.setScalar(Math.max(0.0001, scale)));
    mesh.setMatrixAt(i, this.m);
  }

  tick(dt: number, time: number): void {
    const k = 1 - Math.exp(-dt * 2.2);
    for (const batch of this.batches.values()) {
      let i = 0;
      let b = 0;
      for (const r of batch.records.values()) {
        r.scale += (r.targetScale - r.scale) * k;
        this.writeInstance(batch.foliage, i, r, batch.model.sway, time, r.scale);
        batch.foliage.setColorAt(i, r.tint);
        i++;
        if (batch.bloom && r.bloom) {
          this.writeInstance(batch.bloom, b, r, batch.model.sway, time, r.scale);
          b++;
        }
      }
      batch.foliage.count = i;
      batch.foliage.instanceMatrix.needsUpdate = true;
      if (batch.foliage.instanceColor) batch.foliage.instanceColor.needsUpdate = true;
      if (batch.bloom) {
        batch.bloom.count = b;
        batch.bloom.instanceMatrix.needsUpdate = true;
      }
    }
    this.grassRecords.forEach((r, i) => this.writeInstance(this.grass, i, r, 0.14, time, r.scale));
    this.grass.instanceMatrix.needsUpdate = true;
  }
}
