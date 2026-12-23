import * as THREE from 'three/webgpu';
import { instanceColor, positionGeometry, positionLocal, sin, time, transformNormalToView, uniform, vec3 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLORA, GRID_SIZE, clamp, type WatershedSim } from '../sim/WatershedSim';
import type { FloraForm, Season, Tile } from '../sim/Types';

/** Herbs and shrubs; trees (alder included) are grown and drawn by trees/TreeRenderer. */
const HERBS = FLORA.filter((sp) => sp.form !== 'tree');
import type { HabitatId, Observable } from '../nature/types';
import { snowLineUniform } from './GroundMaterial';
import { MatteMaterial } from './MatteMaterial';
import { TILE_SIZE, fbm, tileAt, tileCenterXZ, type TerrainMesh } from './TerrainMesh';
import { FarGrass } from './FarGrass';
import { SHADOW_LAYER, uploadInstances, type ViewDetail } from './ViewDetail';

export interface PartSpec {
  geometry: THREE.BufferGeometry;
  color: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  /** Noise displacement amount for organic, lumpy foliage masses. */
  lumpy?: number;
  /** Blend normals toward a sphere around the part centre (soft canopy lighting). */
  softNormals?: number;
}

export const rnd = (seed: number) => {
  const v = Math.sin(seed * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

/** Global wind strength driven by weather (1 = breeze, ~2.5 = storm). */
export const windStrength = uniform(1);

/**
 * Smooth-shaded vertex-coloured material whose vertices sway on the GPU.
 * Sway grows with height², so stems stay planted while tips move.
 */
export function windMaterial(flex: number, side: THREE.Side = THREE.DoubleSide, mat = new THREE.MeshStandardNodeMaterial()): THREE.MeshStandardNodeMaterial {
  mat.setValues({ vertexColors: true, roughness: 0.85, side });
  // Height above the plant's own base. positionLocal is already instance-transformed (world
  // elevation), which made trees on high ridges whip tens of metres.
  const h = positionGeometry.y.max(0);
  // Phase follows world position: gusts roll over the meadow, and plants keep their motion when
  // detail changes reshuffle the instances.
  const p = positionLocal;
  const phase = p.x.mul(0.31).add(p.z.mul(0.23)).add(sin(p.x.mul(1.3))).add(sin(p.z.mul(1.7)));
  const gust = sin(time.mul(1.6).sub(phase)).mul(0.6).add(sin(time.mul(0.55).add(phase.mul(0.37))).mul(0.4));
  const sway = gust.mul(windStrength).mul(flex).mul(h.mul(h));
  mat.positionNode = positionLocal.add(vec3(sway, 0, sway.mul(0.55)));
  return mat;
}

/** Bakes primitive parts into one smooth-shaded, vertex-coloured, indexed geometry. */
export function bake(parts: PartSpec[]): THREE.BufferGeometry {
  const baked = parts.map((p, pi) => {
    let g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone();
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g = mergeVertices(g);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    if (p.lumpy) {
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const n = fbm(v.x * 4 + pi * 7.1, v.z * 4 + v.y * 3.3);
        v.multiplyScalar(1 + (n - 0.5) * p.lumpy);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
    }
    g.computeVertexNormals();
    if (p.softNormals) {
      const nrm = g.attributes.normal as THREE.BufferAttribute;
      const sn = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).normalize();
        sn.fromBufferAttribute(nrm, i).lerp(v, p.softNormals).normalize();
        nrm.setXYZ(i, sn.x, sn.y, sn.z);
      }
    }
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...(p.position ?? [0, 0, 0])),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rotation ?? [0, 0, 0]))),
        new THREE.Vector3(...(p.scale ?? [1, 1, 1])),
      ),
    );
    const base = new THREE.Color(p.color);
    const colors = new Float32Array(pos.count * 3);
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      // Subtle per-vertex variation plus darker undersides (cheap ambient occlusion).
      const shade = 0.88 + rnd(i * 7.31 + pi) * 0.16;
      const ao = 0.7 + 0.3 * clamp(nrm.getY(i) * 0.5 + 0.5);
      colors[i * 3] = base.r * shade * ao;
      colors[i * 3 + 1] = base.g * shade * ao;
      colors[i * 3 + 2] = base.b * shade * ao;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  return mergeGeometries(baked);
}

/** Tapered, gently arching leaf blade (grass, iris). */
export function blade(height: number, width: number, arch: number, segments = 5): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(width, height, 1, segments).translate(0, height / 2, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / height;
    pos.setX(i, pos.getX(i) * (1 - t * 0.92));
    pos.setZ(i, arch * t * t);
  }
  return g;
}

/** Elliptical flat leaf with a slight cup; `low` is the few-triangle version for a distance. */
function leaf(length: number, width: number, low = false): THREE.BufferGeometry {
  return new THREE.SphereGeometry(0.5, low ? 4 : 10, low ? 2 : 6).scale(width, 0.06, length).translate(0, 0, length * 0.45);
}

interface HerbGeometry {
  /** Stems and leaves. */
  base: THREE.BufferGeometry;
  bloom: THREE.BufferGeometry;
}

interface SpeciesModel {
  near: HerbGeometry;
  /** The same plant in a fraction of the triangles, for distance and shadows. */
  far: HerbGeometry;
  /** Instances in a mature colony on one tile. */
  colony: number;
  /** Colony spread radius (m). */
  radius: number;
  /** Uniform scale applied to the baked model. */
  size: number;
  flex: number;
  castShadow: boolean;
}

/** Stems and blooms of every herb, at full or distant detail. */
function herbParts(low: boolean): Record<string, [PartSpec[], PartSpec[]]> {
  const orb = low ? 0 : 1;
  const milkweed: PartSpec[] = [{ geometry: new THREE.CylinderGeometry(0.014, 0.024, 1.15, low ? 3 : 6), color: 0x5f7448, position: [0, 0.57, 0] }];
  for (let i = 0; i < 10; i++) {
    const a = i * 1.57 + (i % 2) * 0.3;
    milkweed.push({ geometry: leaf(0.34, 0.13, low), color: 0x6c7f58, position: [0, 0.22 + i * 0.085, 0], rotation: [-0.45, a, 0] });
  }
  const milkweedBloom: PartSpec[] = [];
  for (let c = 0; c < 2; c++) {
    // Far off, an umbel reads as one soft ball.
    if (low) milkweedBloom.push({ geometry: new THREE.IcosahedronGeometry(0.085, 0).scale(1, 0.6, 1), color: 0xb07c8d, position: [c ? 0.09 : 0, c ? 0.94 : 1.1, 0] });
    for (let i = 0; i < 12 && !low; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 0.05 + (i % 3) * 0.02;
      milkweedBloom.push({
        geometry: new THREE.IcosahedronGeometry(0.022, 1),
        color: i % 2 ? 0xb88395 : 0xa77385,
        position: [Math.cos(a) * r + (c ? 0.09 : 0), (c ? 0.98 : 1.14) - r * 0.6, Math.sin(a) * r],
      });
    }
  }

  const iris: PartSpec[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 0.9 - 0.45;
    iris.push({ geometry: blade(0.85 + rnd(i) * 0.3, 0.06, 0.12 + rnd(i + 2) * 0.1, low ? 2 : 6), color: 0x5a7656, rotation: [0, Math.PI / 2, a * 0.6] });
  }
  iris.push({ geometry: new THREE.CylinderGeometry(0.01, 0.014, 0.95, low ? 3 : 5), color: 0x5d7a55, position: [0.03, 0.47, 0] });
  const irisBloom: PartSpec[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    irisBloom.push({ geometry: leaf(0.13, 0.07, low), color: 0x534f97, position: [0.03, 0.93, 0], rotation: [0.55, a, 0] });
    if (!low) irisBloom.push({ geometry: leaf(0.04, 0.03), color: 0xc9a84a, position: [0.03 + Math.sin(a) * 0.05, 0.935, Math.cos(a) * 0.05], rotation: [0.5, a, 0] });
    irisBloom.push({ geometry: leaf(0.09, 0.05, low), color: 0x6762ad, position: [0.03, 0.96, 0], rotation: [-1.1, a + 1.05, 0] });
  }

  const violet: PartSpec[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    violet.push({ geometry: leaf(0.13, 0.12, low), color: 0x3d5932, position: [0, 0.04 + (i % 2) * 0.03, 0], rotation: [-0.35, a, 0] });
  }
  const violetBloom: PartSpec[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    violetBloom.push({ geometry: new THREE.CylinderGeometry(0.004, 0.004, 0.2, 3), color: 0x4b6a3a, position: [Math.cos(a) * 0.06, 0.1, Math.sin(a) * 0.06] });
    violetBloom.push({ geometry: leaf(0.035, 0.03, low), color: 0x553a82, position: [Math.cos(a) * 0.06, 0.2, Math.sin(a) * 0.06], rotation: [-1.2, a, 0] });
    if (!low) violetBloom.push({ geometry: leaf(0.03, 0.028), color: 0x60459a, position: [Math.cos(a) * 0.06, 0.205, Math.sin(a) * 0.06], rotation: [-1.6, a + 1.2, 0] });
  }

  const blueberry: PartSpec[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    blueberry.push({ geometry: new THREE.CylinderGeometry(0.006, 0.01, 0.3, low ? 3 : 4), color: 0x6b3a2c, position: [Math.cos(a) * 0.08, 0.14, Math.sin(a) * 0.08], rotation: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
    blueberry.push({
      geometry: new THREE.IcosahedronGeometry(1, low ? 0 : 2),
      color: i % 2 ? 0x4f6236 : 0x5b6a3a,
      position: [Math.cos(a) * 0.17, 0.22 + rnd(i) * 0.06, Math.sin(a) * 0.17],
      scale: [0.14, 0.09, 0.14],
      lumpy: 0.7,
      softNormals: 0.5,
    });
  }
  const blueberryBloom: PartSpec[] = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.1;
    blueberryBloom.push({ geometry: new THREE.IcosahedronGeometry(0.022, orb), color: 0x4a5684, position: [Math.cos(a) * 0.22, 0.17 + rnd(i + 3) * 0.12, Math.sin(a) * 0.22] });
  }

  return {
    common_milkweed: [milkweed, milkweedBloom],
    blue_flag_iris: [iris, irisBloom],
    swamp_violet: [violet, violetBloom],
    lowbush_blueberry: [blueberry, blueberryBloom],
  };
}

function buildModels(): Record<string, SpeciesModel> {
  const forms: Record<FloraForm, Pick<SpeciesModel, 'colony' | 'radius' | 'size' | 'flex' | 'castShadow'>> = {
    tree: { colony: 6, radius: 5, size: 1.55, flex: 0.004, castShadow: true },
    stalk: { colony: 34, radius: 4.5, size: 1, flex: 0.08, castShadow: true },
    blade: { colony: 44, radius: 4.5, size: 1, flex: 0.09, castShadow: true },
    tuft: { colony: 60, radius: 4, size: 1.2, flex: 0.2, castShadow: false },
    shrub: { colony: 26, radius: 4.5, size: 1.6, flex: 0.1, castShadow: true },
  };
  const [high, low] = [herbParts(false), herbParts(true)];
  const geometry = (parts: typeof high, id: string): HerbGeometry => {
    const [base, bloom] = parts[id] ?? parts.common_milkweed;
    return { base: bake(base), bloom: bake(bloom) };
  };
  const models: Record<string, SpeciesModel> = {};
  for (const sp of HERBS) models[sp.id] = { near: geometry(high, sp.id), far: geometry(low, sp.id), ...forms[sp.form] };
  return models;
}

function grassTuftGeometry(): THREE.BufferGeometry {
  const parts: PartSpec[] = [];
  for (let i = 0; i < 7; i++) {
    const a = rnd(i * 1.7) * Math.PI * 2;
    parts.push({
      geometry: blade(0.28 + rnd(i) * 0.22, 0.026, 0.08 + rnd(i + 4) * 0.1, 3),
      color: 0xffffff,
      position: [Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06],
      rotation: [0, a, 0],
    });
  }
  const g = bake(parts);
  // Upward normals light grass like the ground it grows from, instead of dark edge-on blades.
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

/** Japanese knotweed: jointed, red-flecked canes with broad shield-shaped leaves. */
function knotweedGeometry(low = false): THREE.BufferGeometry {
  const parts: PartSpec[] = [];
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI * 2 + 0.3;
    const lean = 0.18;
    let x = Math.cos(a) * 0.08;
    let z = Math.sin(a) * 0.08;
    let y = 0;
    for (let seg = 0; seg < 5; seg++) {
      const len = 0.32;
      const zig = seg % 2 ? 0.08 : -0.08;
      parts.push({
        geometry: new THREE.CylinderGeometry(0.014, 0.018, len, low ? 3 : 5),
        color: seg % 2 ? 0x7a4636 : 0x6c5a3c,
        position: [x, y + len / 2, z],
        rotation: [Math.sin(a) * lean + zig, 0, -Math.cos(a) * lean],
      });
      x += Math.cos(a) * lean * len;
      z += Math.sin(a) * lean * len;
      y += len * 0.97;
      parts.push({ geometry: leaf(0.2, 0.17, low), color: 0x5f8a3e, position: [x, y, z], rotation: [-0.25, a + (seg % 2 ? 1.2 : -1.2), 0] });
    }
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
  bloom: boolean;
  tint: THREE.Color;
  /** Vertical stretch so neighbours never look cloned. */
  stretch?: number;
  /** Placement at the current size, ready to copy into whichever mesh draws it. */
  matrix: Float32Array;
}

/** One kind of plant drawn at two detail levels, plus a cheap copy for the shadow map. */
interface HerbMeshes {
  near: THREE.InstancedMesh[];
  far: THREE.InstancedMesh[];
  shadow: THREE.InstancedMesh | null;
}

interface SpeciesBatch {
  model: SpeciesModel;
  /** Each level holds [stems and leaves, blooms]. */
  meshes: HerbMeshes;
  /** key `${tileX},${tileZ}` → colony instance records */
  colonies: Map<string, InstanceRecord[]>;
}

/** Grass and sedge cover of wild ground. */
const WILD_GRASS: Record<HabitatId, number> = {
  stream: 0, alder_bank: 0.45, meadow: 0.55, old_field: 0.8, hardwood: 0, rich_cove: 0, hemlock_ravine: 0, oak_ridge: 0.12,
  spruce_fir: 0, krummholz: 0.1, alpine: 0.4, bog: 0.3, beaver_pond: 0.8, vernal_pool: 0,
};
/** What never changes about one grass cell; null where none can grow. */
type GrassSite = { x: number; y: number; z: number; wild: number } | null;

const GRASS_CELL = 0.9;
const MAX_GRASS = 16000;
const GRASS = { lush: new THREE.Color(0x5b7d3c), dry: new THREE.Color(0xa89b62), autumn: new THREE.Color(0xa08245), winter: new THREE.Color(0x938668), wild: new THREE.Color(0x7a8644) };
const KNOTWEED_PER_TILE = 30;
const MAX_KNOTWEED = 2400;
/** Herbs cast shadows this far (m) from the player; beyond it they are lost in the grass. */
const HERB_SHADOW_RANGE = 26;

/** Seasonal colour multipliers. */
const HERB_TINT: Record<Season, [number, number, number]> = {
  spring: [1, 1.04, 0.96],
  summer: [1.03, 1, 0.94],
  autumn: [1.55, 1.18, 0.62],
  winter: [1.45, 1.05, 0.72],
};

/** Pre-allocates white instance colours so the GPU pipeline is stable from frame one. */
export function makeInstanced(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Rigid, per-instance tinted surface (rocks, logs). Uses the same node-material path as foliage,
 * which applies instance colours reliably, and adds the white vertex colours it expects.
 */
export function tintable(geometry: THREE.BufferGeometry, roughness: number): [THREE.BufferGeometry, THREE.MeshStandardNodeMaterial] {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness });
  // Read the per-instance colour explicitly; it carries each stone's granite or sandstone hue.
  mat.colorNode = instanceColor;
  return [geometry, mat];
}

export class FoliageRenderer {
  readonly group = new THREE.Group();
  private readonly sim: WatershedSim;
  private readonly terrain: TerrainMesh;
  private readonly batches = new Map<string, SpeciesBatch>();
  /** Where the player first planted each species on a tile; colonies spread from there. */
  private readonly anchors = new Map<string, [number, number]>();
  private readonly grass: THREE.InstancedMesh;
  private readonly farGrass: FarGrass;
  private readonly grassCenter = new THREE.Vector2(Infinity, Infinity);
  private readonly knotweed: HerbMeshes;
  private readonly knotweedRecords = new Map<string, InstanceRecord[]>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly herbTint = new THREE.Vector3(1, 1, 1);
  private herbVigor = 1;
  private season: Season = 'spring';
  private growing = true;
  private grassDirty = true;
  private readonly grassSites = new Map<number, GrassSite>();
  /** Radius (m) of the grass disc around the viewer; scaled by the quality setting. */
  grassRadius = 38;
  /** Distance (m) within which herbs show every leaf and petal. */
  nearDistance = 20;
  private redraw = true;
  private bareGround: ReadonlyArray<{ x: number; z: number; radius: number }> = [];
  /** How worn the ground is by feet, 0 to 1. */
  tread: (x: number, z: number) => number = () => 0;

  /** Keeps grass from standing where tents and hearths are. */
  setBareGround(circles: ReadonlyArray<{ x: number; z: number; radius: number }>): void {
    this.bareGround = circles;
    this.grassDirty = true;
  }

  setGrassRadius(r: number): void {
    this.grassRadius = r;
    this.grassDirty = true;
  }

  constructor(sim: WatershedSim, terrain: TerrainMesh) {
    this.sim = sim;
    this.terrain = terrain;
    const models = buildModels();
    for (const sp of HERBS) {
      const model = models[sp.id];
      const capacity = GRID_SIZE * GRID_SIZE * model.colony;
      const mat = windMaterial(model.flex);
      const meshes = this.herbMeshes([model.near.base, model.near.bloom], [model.far.base, model.far.bloom], mat, capacity, model.castShadow);
      this.batches.set(sp.id, { model, meshes, colonies: new Map() });
    }
    const blades = windMaterial(0.35, THREE.DoubleSide, new MatteMaterial());
    // Blades are too thin to be lit as walls: they take the light of the sky above, as the ground they stand on does.
    blades.normalNode = transformNormalToView(vec3(0, 1, 0));
    this.grass = makeInstanced(grassTuftGeometry(), blades, MAX_GRASS);
    this.grass.receiveShadow = true;
    this.farGrass = new FarGrass(this.grass.geometry, this.grass.material as THREE.Material, GRASS_CELL, (i, j, m, c) => this.tuft(i, j, m, c, 0, 0, Infinity));
    this.group.add(this.grass, this.farGrass.mesh);
    this.knotweed = this.herbMeshes([knotweedGeometry()], [knotweedGeometry(true)], windMaterial(0.04), MAX_KNOTWEED, true);
    this.update(true);
  }

  private herbMeshes(near: THREE.BufferGeometry[], far: THREE.BufferGeometry[], material: THREE.Material, capacity: number, castShadow: boolean): HerbMeshes {
    const make = (g: THREE.BufferGeometry) => {
      const mesh = makeInstanced(g, material, capacity);
      mesh.receiveShadow = true;
      return mesh;
    };
    const meshes: HerbMeshes = { near: near.map(make), far: far.map(make), shadow: castShadow ? makeInstanced(far[0], material, capacity) : null };
    this.group.add(...meshes.near, ...meshes.far);
    if (meshes.shadow) {
      meshes.shadow.castShadow = true;
      meshes.shadow.layers.set(SHADOW_LAYER);
      this.group.add(meshes.shadow);
    }
    return meshes;
  }

  /** Records the exact spot a plant was placed so its colony grows outward from there. */
  setAnchor(tile: Tile, speciesId: string, wx: number, wz: number): void {
    this.anchors.set(`${tile.x},${tile.z}:${speciesId}`, [wx, wz]);
  }

  /** Picks a colony member position near the anchor, staying on the tile and out of the channel. */
  private colonySpot(tile: Tile, speciesId: string, k: number, model: SpeciesModel): [number, number] {
    const [cx, cz] = tileCenterXZ(tile.x, tile.z);
    const [ax, az] = this.anchors.get(`${tile.x},${tile.z}:${speciesId}`) ?? [cx, cz];
    const minWater = speciesId === 'blue_flag_iris' ? 1.7 : 2.6;
    const seed = tile.x * 97 + tile.z * 57 + speciesId.length * 13;
    for (let attempt = 0; attempt < 6; attempt++) {
      const r = model.radius * Math.sqrt((k + 0.5) / model.colony) * (0.7 + rnd(seed + k * 3 + attempt) * 0.6);
      const a = k * 2.39996 + rnd(seed + attempt * 7) * 6.28;
      const x = THREE.MathUtils.clamp(ax + Math.cos(a) * r, cx - TILE_SIZE / 2 + 0.3, cx + TILE_SIZE / 2 - 0.3);
      const z = THREE.MathUtils.clamp(az + Math.sin(a) * r, cz - TILE_SIZE / 2 + 0.3, cz + TILE_SIZE / 2 - 0.3);
      if (this.terrain.distanceToStream(x, z) >= minWater) return [x, z];
    }
    return [cx, cz];
  }

  /** Syncs instances with simulation state (colonies fill in as plants mature). */
  update(immediate = false): void {
    this.season = this.sim.seasonInfo().season;
    if (immediate) {
      this.herbTint.set(...HERB_TINT[this.season]);
      this.herbVigor = this.season === 'winter' ? 0.7 : 1;
    }
    for (const [speciesId, batch] of this.batches) {
      const seen = new Set<string>();
      for (const tile of this.sim.tiles) {
        const plant = tile.plants.find((p) => p.speciesId === speciesId);
        if (!plant) continue;
        const key = `${tile.x},${tile.z}`;
        seen.add(key);
        let colony = batch.colonies.get(key);
        if (!colony) {
          colony = Array.from({ length: batch.model.colony }, (_, k) => {
            const [x, z] = this.colonySpot(tile, speciesId, k, batch.model);
            return { x, y: this.terrain.heightAt(x, z), z, rotY: rnd(k * 5.3 + tile.x) * 6.28, scale: 0, targetScale: 0, bloom: false, tint: new THREE.Color(), stretch: 0.8 + rnd(k * 2.9 + tile.z) * 0.45, matrix: new Float32Array(16) };
          });
          batch.colonies.set(key, colony);
        }
        // Colonies spread: more members appear as the planting ages.
        const filled = Math.ceil(batch.model.colony * clamp(0.15 + plant.ageDays / 16) * (0.5 + 0.5 * plant.health));
        const growth = clamp(0.35 + plant.ageDays * 0.06) * (0.6 + 0.4 * plant.health);
        const wilt = 1 - plant.health;
        colony.forEach((rec, k) => {
          rec.targetScale = k < filled ? batch.model.size * growth * (0.8 + rnd(k + tile.z * 3) * 0.4) : 0;
          if (immediate) rec.scale = rec.targetScale;
          rec.bloom = plant.blooming;
          rec.tint.setRGB(1 - wilt * 0.1, 1 - wilt * 0.3, 1 - wilt * 0.55);
        });
      }
      for (const key of [...batch.colonies.keys()]) if (!seen.has(key)) batch.colonies.delete(key);
    }
    this.updateKnotweed(immediate);
    this.growing = true;
    this.grassDirty = true;
  }

  private updateKnotweed(immediate: boolean): void {
    const seen = new Set<string>();
    for (const tile of this.sim.tiles) {
      if (tile.invasive <= 0) continue;
      const key = `${tile.x},${tile.z}`;
      seen.add(key);
      let recs = this.knotweedRecords.get(key);
      const [cx, cz] = tileCenterXZ(tile.x, tile.z);
      if (!recs) {
        recs = Array.from({ length: KNOTWEED_PER_TILE }, (_, k) => {
          const seed = tile.x * 41 + tile.z * 23 + k * 11;
          const x = cx + (rnd(seed) - 0.5) * TILE_SIZE * 0.9;
          const z = cz + (rnd(seed + 1) - 0.5) * TILE_SIZE * 0.9;
          return { x, y: this.terrain.heightAt(x, z), z, rotY: rnd(seed + 2) * 6.28, scale: 0, targetScale: 0, bloom: false, tint: new THREE.Color(1, 1, 1), matrix: new Float32Array(16) };
        });
        this.knotweedRecords.set(key, recs);
      }
      const filled = Math.ceil(KNOTWEED_PER_TILE * tile.invasive);
      recs.forEach((r, k) => {
        r.targetScale = k < filled ? (1.1 + tile.invasive * 0.6) * (0.8 + rnd(k) * 0.4) : 0;
        if (immediate) r.scale = r.targetScale;
      });
    }
    for (const key of [...this.knotweedRecords.keys()]) if (!seen.has(key)) this.knotweedRecords.delete(key);
  }

  /** Ground facts for a grass cell, remembered because height lookups are the slow part. */
  private grassSite(i: number, j: number, seed: number): GrassSite {
    const key = (i + 4096) * 8192 + j + 4096;
    let site = this.grassSites.get(key);
    if (site !== undefined) return site;
    if (this.grassSites.size > 40000) this.grassSites.clear();
    site = null;
    const x = (i + rnd(seed)) * GRASS_CELL;
    const z = (j + rnd(seed + 1)) * GRASS_CELL;
    if (this.terrain.distanceToStream(x, z) >= 2.8) {
      const wild = tileAt(x, z) ? 1 : WILD_GRASS[this.terrain.land.habitatAt(x, z)];
      if (wild > 0 && this.terrain.sampleFlatness(x, z) >= 0.82 && this.terrain.waterSurfaceAt(x, z) === null) site = { x, y: this.terrain.sampleHeight(x, z), z, wild };
    }
    this.grassSites.set(key, site);
    return site;
  }

  /** Scatters grass tufts in a disc around the viewer, deterministic per world cell so nothing pops. */
  private rebuildGrass(cx: number, cz: number): void {
    const tint = new THREE.Color();
    let n = 0;
    const r2 = this.grassRadius * this.grassRadius;
    const i0 = Math.floor((cx - this.grassRadius) / GRASS_CELL);
    const i1 = Math.floor((cx + this.grassRadius) / GRASS_CELL);
    const j0 = Math.floor((cz - this.grassRadius) / GRASS_CELL);
    const j1 = Math.floor((cz + this.grassRadius) / GRASS_CELL);
    for (let j = j0; j <= j1 && n < MAX_GRASS; j++) {
      for (let i = i0; i <= i1 && n < MAX_GRASS; i++) {
        if (((i + 0.5) * GRASS_CELL - cx) ** 2 + ((j + 0.5) * GRASS_CELL - cz) ** 2 > r2) continue;
        if (!this.tuft(i, j, this.m, tint, cx, cz, this.grassRadius)) continue;
        this.grass.setMatrixAt(n, this.m);
        this.grass.setColorAt(n, tint);
        n++;
      }
    }
    this.grass.count = n;
    this.grass.instanceMatrix.needsUpdate = true;
    this.grass.instanceColor!.needsUpdate = true;
    this.grassCenter.set(cx, cz);
    if (this.grassDirty) this.farGrass.forget();
    this.grassDirty = false;
  }

  /** Places and colours the tuft of one grass cell, shrinking toward the edge of a disc. Returns false if none grows. */
  private tuft(i: number, j: number, matrix: THREE.Matrix4, tint: THREE.Color, cx: number, cz: number, radius: number): boolean {
    const seed = i * 73.1 + j * 157.3;
    const site = this.grassSite(i, j, seed);
    if (!site || site.y > snowLineUniform.value + 5) return false;
    const { x, z } = site;
    if (this.bareGround.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < c.radius * c.radius)) return false;
    if (this.tread(x, z) > 0.3) return false;
    const cell = tileAt(x, z);
    const tile = cell ? this.sim.tile(cell[0], cell[1]) : undefined;
    const cover = tile ? tile.grassCover * (1 - tile.invasive * 0.7) : site.wild;
    if (rnd(seed + 2) > (tile ? 0.3 : 0) + cover * 1.1) return false;
    if (tile) {
      tint.copy(GRASS.dry).lerp(GRASS.lush, clamp(tile.soil.moisture * 0.7 + tile.soil.nitrogen * 0.6));
    } else tint.copy(GRASS.wild);
    if (this.season === 'autumn') tint.lerp(GRASS.autumn, 0.65);
    else if (this.season === 'winter') tint.copy(GRASS.winter);
    else if (this.season === 'summer') tint.lerp(GRASS.dry, 0.15);
    tint.multiplyScalar(0.85 + rnd(seed + 5) * 0.3);
    const fade = radius === Infinity ? 1 : 1 - THREE.MathUtils.smoothstep(Math.hypot(x - cx, z - cz), radius * 0.7, radius);
    const scale = (0.7 + rnd(seed + 3) * 0.6 + (tile?.grassCover ?? 0.4) * 0.5) * fade * (this.season === 'winter' ? 0.7 : 1);
    this.q.setFromAxisAngle(this.v.set(0, 1, 0), rnd(seed + 4) * 6.28);
    matrix.compose(this.v.set(x, site.y - 0.03, z), this.q, this.s.setScalar(Math.max(0.001, scale)));
    return true;
  }

  /** Planted herbs near a point, for looking closely. */
  observables(x: number, z: number, range: number): Observable[] {
    const out: Observable[] = [];
    for (const [id, batch] of this.batches) {
      for (const colony of batch.colonies.values()) {
        for (const r of colony) {
          if (r.scale < 0.1 || (r.x - x) ** 2 + (r.z - z) ** 2 > range * range) continue;
          out.push({ kind: 'flora', id, x: r.x, y: r.y + 0.4 * r.scale, z: r.z, radius: 0.28 * r.scale, state: r.bloom ? 'in bloom' : 'in leaf' });
        }
      }
    }
    return out;
  }

  /** Eases every plant toward its target size. Returns whether any are still growing. */
  private grow(dt: number): boolean {
    const k = 1 - Math.exp(-dt * 1.5);
    let moving = false;
    const colonies = [...[...this.batches.values()].flatMap((b) => [...b.colonies.values()]), ...this.knotweedRecords.values()];
    for (const colony of colonies) {
      for (const r of colony) {
        const d = r.targetScale - r.scale;
        if (Math.abs(d) > 0.002) moving = true;
        r.scale += d * k;
        const s = Math.max(0.0001, r.scale * this.herbVigor);
        this.q.setFromAxisAngle(this.v.set(0, 1, 0), r.rotY);
        this.m.compose(this.v.set(r.x, r.y - 0.03, r.z), this.q, this.s.set(s, s * (r.stretch ?? 1), s)).toArray(r.matrix);
      }
    }
    return moving;
  }

  /** Copies the plants in view into the mesh for their distance, and nearby ones into the shadow mesh. */
  private draw(view: ViewDetail, meshes: HerbMeshes, colonies: Iterable<InstanceRecord[]>, capacity: number): void {
    const n = { near: [0, 0], far: [0, 0], shadow: 0 };
    let total = 0;
    for (const colony of colonies) {
      const first = colony[0];
      // Whole colonies are tested at once; a tile is 12 m, so any member is within 17 m of another.
      if (!first) continue;
      const seen = view.sees(first.x, first.y + 0.6, first.z, 17);
      const shadows = meshes.shadow !== null && view.distance(first.x, first.z) < HERB_SHADOW_RANGE + 17;
      if (!seen && !shadows) continue;
      for (const r of colony) {
        if (r.targetScale <= 0 && r.scale < 0.01) continue;
        if (total++ >= capacity) break;
        const d = view.distance(r.x, r.z);
        this.c.setRGB(r.tint.r * this.herbTint.x, r.tint.g * this.herbTint.y, r.tint.b * this.herbTint.z);
        if (seen) {
          const level = d < this.nearDistance ? 'near' : 'far';
          this.put(meshes[level][0], n[level][0]++, r);
          if (r.bloom && meshes[level][1]) this.put(meshes[level][1], n[level][1]++, r);
        }
        if (shadows && d < HERB_SHADOW_RANGE) this.put(meshes.shadow!, n.shadow++, r);
      }
    }
    for (const level of ['near', 'far'] as const) meshes[level].forEach((mesh, i) => uploadInstances(mesh, n[level][i]));
    if (meshes.shadow) uploadInstances(meshes.shadow, n.shadow);
  }

  private put(mesh: THREE.InstancedMesh, i: number, r: InstanceRecord): void {
    mesh.instanceMatrix.array.set(r.matrix, i * 16);
    this.c.toArray(mesh.instanceColor!.array, i * 3);
  }

  tick(dt: number, view: ViewDetail, viewChanged: boolean): void {
    const viewer = view.position;
    const ks = 1 - Math.exp(-dt * 0.8);
    const ht = HERB_TINT[this.season];
    const before = this.herbTint.x + this.herbVigor;
    this.herbTint.lerp(this.v.set(ht[0], ht[1], ht[2]), ks);
    this.herbVigor += ((this.season === 'winter' ? 0.7 : 1) - this.herbVigor) * ks;
    const seasonMoving = Math.abs(this.herbTint.x + this.herbVigor - before) > 1e-4;
    if (this.growing || seasonMoving) {
      this.growing = this.grow(dt) || seasonMoving;
      this.redraw = true;
    }
    if (this.redraw || viewChanged) {
      for (const b of this.batches.values()) this.draw(view, b.meshes, b.colonies.values(), GRID_SIZE * GRID_SIZE * b.model.colony);
      this.draw(view, this.knotweed, this.knotweedRecords.values(), MAX_KNOTWEED);
      this.redraw = false;
    }

    if (this.grassDirty || Math.hypot(viewer.x - this.grassCenter.x, viewer.z - this.grassCenter.y) > 6) {
      this.rebuildGrass(viewer.x, viewer.z);
    }
    this.farGrass.update(view, viewChanged);
  }
}
