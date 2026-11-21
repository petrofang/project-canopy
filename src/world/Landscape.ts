import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_EXTENT, TERRAIN_HALF, FALL_Z, fbm, type TerrainMesh } from './TerrainMesh';
import { bake, makeInstanced, rnd, tintable, windMaterial, type PartSpec } from './FoliageRenderer';

const FAR_SIZE = 1800;
const FAR_SEGMENTS = 300;
const FOREST_CHUNK = 150;
const LOD_DISTANCE = 190;
const SPRUCE = 2600;
const BIRCH = 700;
const ROCKS = 260;
const LOGS = 45;

/** Layered spruce, ~10 m tall before scaling: drooping irregular tiers on a tapering trunk. */
function spruceGeometry(): THREE.BufferGeometry {
  const parts: PartSpec[] = [{ geometry: new THREE.CylinderGeometry(0.06, 0.28, 10, 7), color: 0x4a3c30, position: [0, 5, 0] }];
  const tiers = 10;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = 2.6 * (1 - t) ** 0.9 + 0.25;
    const cone = new THREE.ConeGeometry(r, 1.7 - t * 0.6, 11, 2, true);
    const pos = cone.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      // Ragged, drooping branch tips.
      const x = pos.getX(k);
      const z = pos.getZ(k);
      const n = 0.8 + rnd(k * 3.1 + i * 17) * 0.4;
      pos.setXYZ(k, x * n, pos.getY(k) - (Math.hypot(x, z) / r) * 0.25, z * n);
    }
    parts.push({ geometry: cone, color: t > 0.7 ? 0x2f4a2c : 0x263c25, position: [0, 1.6 + t * 8.4, 0], rotation: [0, i * 0.7, 0] });
  }
  return bake(parts);
}

/** Paper birch: pale banded trunk with a light, airy crown. */
function birchGeometry(): THREE.BufferGeometry {
  const parts: PartSpec[] = [];
  for (let i = 0; i < 6; i++) {
    parts.push({ geometry: new THREE.CylinderGeometry(0.13 - i * 0.015, 0.15 - i * 0.015, 1.4, 7), color: i % 2 ? 0xd9d4c6 : 0xc8c2b2, position: [0, 0.7 + i * 1.4, 0] });
    parts.push({ geometry: new THREE.CylinderGeometry(0.152 - i * 0.015, 0.152 - i * 0.015, 0.08, 7), color: 0x3a342c, position: [0, 0.4 + i * 1.4 + rnd(i) * 0.6, 0] });
  }
  const greens = [0x5a7a3a, 0x67853f, 0x4f6d34];
  for (let i = 0; i < 7; i++) {
    const a = rnd(i * 2.7) * Math.PI * 2;
    const r = 0.6 + rnd(i + 3) * 1.1;
    parts.push({
      geometry: new THREE.IcosahedronGeometry(1, 2),
      color: greens[i % 3],
      position: [Math.cos(a) * r, 7 + rnd(i + 9) * 3, Math.sin(a) * r],
      scale: [1.5 + rnd(i) * 0.6, 1.2, 1.5 + rnd(i + 1) * 0.6],
      lumpy: 0.7,
      softNormals: 0.6,
    });
  }
  return bake(parts);
}

/** Distant spruce: a few stacked cones read the same at range for a fraction of the vertices. */
function spruceLodGeometry(): THREE.BufferGeometry {
  return bake([
    { geometry: new THREE.CylinderGeometry(0.1, 0.25, 3, 5), color: 0x4a3c30, position: [0, 1.5, 0] },
    { geometry: new THREE.ConeGeometry(2.6, 5, 7), color: 0x263c25, position: [0, 3.8, 0] },
    { geometry: new THREE.ConeGeometry(1.7, 4.5, 7), color: 0x2a4428, position: [0, 6.8, 0] },
  ]);
}

function birchLodGeometry(): THREE.BufferGeometry {
  return bake([
    { geometry: new THREE.CylinderGeometry(0.1, 0.14, 7, 5), color: 0xd0cabb, position: [0, 3.5, 0] },
    { geometry: new THREE.IcosahedronGeometry(1, 1), color: 0x5a7a3a, position: [0, 8.2, 0], scale: [2.3, 2.2, 2.3], softNormals: 0.6 },
  ]);
}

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
  private farHeights!: Float32Array;
  /** Distance at which forest chunks switch to low-detail trees. */
  lodDistance = LOD_DISTANCE;
  private readonly chunks: Array<{ x: number; z: number; near: THREE.InstancedMesh; far: THREE.InstancedMesh }> = [];

  constructor(terrain: TerrainMesh) {
    this.terrain = terrain;
    this.buildFarTerrain();
    this.buildForest();
    this.buildRocks();
    const cz = -HALF_EXTENT + 4;
    const cx = terrain.axisX(cz) + 14;
    this.camp = new THREE.Vector3(cx, terrain.heightAt(cx, cz), cz);
    this.campFacing = 0;
    this.fireLight = new THREE.PointLight(0xff8a3c, 0, 18, 1.8);
    this.buildCamp();
  }

  private height(wx: number, wz: number, inside: boolean): number {
    return this.terrain.heightAt(wx, wz) - (inside ? 0.6 : 0);
  }

  /** Height of the surface actually rendered at a point (detailed mesh inside, far mesh outside). */
  surfaceAt(wx: number, wz: number): number {
    if (Math.abs(wx) < TERRAIN_HALF - 2 && Math.abs(wz) < TERRAIN_HALF - 2) return this.terrain.heightAt(wx, wz);
    const n = FAR_SEGMENTS;
    const fx = ((wx + FAR_SIZE / 2) / FAR_SIZE) * n;
    const fz = ((wz + FAR_SIZE / 2) / FAR_SIZE) * n;
    const i = Math.min(n - 1, Math.max(0, Math.floor(fx)));
    const j = Math.min(n - 1, Math.max(0, Math.floor(fz)));
    const tx = fx - i;
    const tz = fz - j;
    const h = this.farHeights;
    const r = n + 1;
    // Match the mesh's triangle split so objects sit exactly on the rendered surface.
    if (tx + tz <= 1) return h[j * r + i] + (h[j * r + i + 1] - h[j * r + i]) * tx + (h[(j + 1) * r + i] - h[j * r + i]) * tz;
    const c = h[(j + 1) * r + i + 1];
    return c + (h[(j + 1) * r + i] - c) * (1 - tx) + (h[j * r + i + 1] - c) * (1 - tz);
  }

  private buildFarTerrain(): void {
    const geo = new THREE.PlaneGeometry(FAR_SIZE, FAR_SIZE, FAR_SEGMENTS, FAR_SEGMENTS).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    this.farHeights = new Float32Array(pos.count);
    const colors = new Float32Array(pos.count * 3);
    const meadow = new THREE.Color(0x5f6a34);
    const forestFloor = new THREE.Color(0x26291a);
    const rock = new THREE.Color(0x5a5650);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const inside = Math.abs(wx) < TERRAIN_HALF - 2 && Math.abs(wz) < TERRAIN_HALF - 2;
      const y = this.height(wx, wz, inside);
      pos.setY(i, y);
      this.farHeights[i] = y;
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      c.copy(meadow).lerp(forestFloor, THREE.MathUtils.clamp(fbm(wx * 0.01, wz * 0.01) * 1.6 - 0.2, 0, 1));
      c.lerp(rock, 1 - THREE.MathUtils.smoothstep(nrm.getY(i), 0.65, 0.85));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const far = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    far.receiveShadow = true;
    this.group.add(far);
  }

  private buildForest(): void {
    const detail = { spruce: spruceGeometry(), birch: birchGeometry() };
    const lod = { spruce: spruceLodGeometry(), birch: birchLodGeometry() };
    const mats = { spruce: windMaterial(0.0009), birch: windMaterial(0.0015) };
    const lodMat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9 });
    type Kind = 'spruce' | 'birch';
    const buckets = new Map<string, { kind: Kind; cx: number; cz: number; m: THREE.Matrix4[]; c: THREE.Color[] }>();
    const add = (kind: Kind, wx: number, wz: number, m: THREE.Matrix4, c: THREE.Color) => {
      const ci = Math.floor(wx / FOREST_CHUNK);
      const cj = Math.floor(wz / FOREST_CHUNK);
      const key = `${kind}:${ci},${cj}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { kind, cx: (ci + 0.5) * FOREST_CHUNK, cz: (cj + 0.5) * FOREST_CHUNK, m: [], c: [] }));
      b.m.push(m);
      b.c.push(c);
    };
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    let ns = 0;
    let nb = 0;
    for (let i = 0; i < 80000 && (ns < SPRUCE || nb < BIRCH); i++) {
      const wx = (rnd(i * 1.13) - 0.5) * FAR_SIZE * 0.72;
      const wz = (rnd(i * 2.71 + 9) - 0.5) * FAR_SIZE * 0.72;
      const inReach = Math.abs(wx) < HALF_EXTENT + 6 && Math.abs(wz) < HALF_EXTENT + 6;
      if (inReach) continue;
      const d = this.terrain.distanceToStream(wx, wz);
      if (d < 9 + rnd(i + 3) * 8) continue;
      // Forest is patchy: open meadow glades on the lower valley floor.
      const density = fbm(wx * 0.012, wz * 0.012);
      const open = Math.abs(wx - this.terrain.axisX(wz)) < 70 && density < 0.5;
      if (open || rnd(i + 5) > density * 1.6) continue;
      this.terrain.normalAt(wx, wz, nrm);
      if (nrm.y < 0.55) continue;
      const y = this.surfaceAt(wx, wz) - 0.2;
      q.setFromAxisAngle(up, rnd(i + 7) * 6.28);
      const conifer = rnd(i + 11) < 0.72 || Math.abs(wz - FALL_Z) < 60;
      if (conifer && ns < SPRUCE) {
        const s = 1.1 + rnd(i + 13) * 1.1;
        add('spruce', wx, wz, new THREE.Matrix4().compose(new THREE.Vector3(wx, y, wz), q, new THREE.Vector3(s, s * (0.9 + rnd(i + 17) * 0.4), s)), new THREE.Color().setHSL(0.28 + rnd(i) * 0.05, 0.25, 0.75 + rnd(i + 1) * 0.4));
        ns++;
      } else if (!conifer && nb < BIRCH) {
        const s = 0.9 + rnd(i + 19) * 0.6;
        add('birch', wx, wz, new THREE.Matrix4().compose(new THREE.Vector3(wx, y, wz), q, new THREE.Vector3(s, s, s)), new THREE.Color().setHSL(0.18 + rnd(i) * 0.06, 0.25, 0.75 + rnd(i + 2) * 0.4));
        nb++;
      }
    }
    // One culled mesh pair per chunk: full detail nearby, a cheap silhouette in the distance.
    for (const b of buckets.values()) {
      const near = new THREE.InstancedMesh(detail[b.kind], mats[b.kind], b.m.length);
      const far = new THREE.InstancedMesh(lod[b.kind], lodMat, b.m.length);
      for (const mesh of [near, far]) {
        b.m.forEach((m, k) => {
          mesh.setMatrixAt(k, m);
          mesh.setColorAt(k, b.c[k]);
        });
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      near.castShadow = true;
      this.chunks.push({ x: b.cx, z: b.cz, near, far });
    }
  }

  /** Swaps chunk detail levels by distance from the viewer. */
  updateLod(viewer: THREE.Vector3): void {
    const d2 = this.lodDistance * this.lodDistance;
    for (const c of this.chunks) {
      const near = (c.x - viewer.x) ** 2 + (c.z - viewer.z) ** 2 < d2;
      c.near.visible = near;
      c.far.visible = !near;
    }
  }

  private buildRocks(): void {
    const shapes = [0, 1, 2].map((k) => boulderGeometry(k * 4.7));
    const meshes = shapes.map((g) => makeInstanced(...tintable(g, 0.92), ROCKS));
    const counts = [0, 0, 0];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    for (let i = 0; i < 9000 && counts.reduce((a, b) => a + b, 0) < ROCKS * 3; i++) {
      const wx = (rnd(i * 3.7) - 0.5) * 520;
      const wz = (rnd(i * 5.3 + 2) - 0.5) * 520;
      const d = this.terrain.distanceToStream(wx, wz);
      const inReach = Math.abs(wx) < HALF_EXTENT && Math.abs(wz) < HALF_EXTENT;
      // Boulders gather along the banks, in the gorge and on the walls; few in the open meadow.
      const nearBank = d > 2 && d < 9;
      const onWall = Math.abs(wx - this.terrain.axisX(wz)) > 60 || wz < FALL_Z + 20;
      if (!(nearBank || onWall) || (inReach && !nearBank) || rnd(i + 1) > (nearBank ? 0.35 : 0.08)) continue;
      const k = i % 3;
      if (counts[k] >= ROCKS) continue;
      const s = nearBank ? 0.35 + rnd(i + 2) ** 2 * 1.4 : 0.8 + rnd(i + 2) ** 2 * 3.5;
      // Seat each boulder into the slope: tilt toward the surface normal and bury its lower half.
      this.terrain.normalAt(wx, wz, nrm);
      q.setFromUnitVectors(up, nrm).multiply(q2.setFromEuler(e.set((rnd(i + 3) - 0.5) * 0.4, rnd(i + 4) * 6.28, (rnd(i + 5) - 0.5) * 0.4)));
      const bury = nrm.y < 0.8 ? 0.55 : 0.35;
      m.compose(new THREE.Vector3(wx, this.surfaceAt(wx, wz) - s * bury, wz), q, new THREE.Vector3(s, s, s));
      meshes[k].setMatrixAt(counts[k], m);
      // Granite greys with moss and lichen tints.
      c.setHSL(0.1 + rnd(i + 6) * 0.15, 0.05 + rnd(i + 7) * 0.1, 0.36 + rnd(i + 8) * 0.14);
      meshes[k].setColorAt(counts[k]++, c);
    }
    meshes.forEach((mesh, k) => {
      mesh.count = counts[k];
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });

    const logs = makeInstanced(new THREE.CylinderGeometry(0.22, 0.3, 7, 9).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4f4234, roughness: 1 }), LOGS);
    let n = 0;
    for (let i = 0; i < 4000 && n < LOGS; i++) {
      const wx = (rnd(i * 7.1) - 0.5) * 420;
      const wz = (rnd(i * 8.3 + 4) - 0.5) * 420;
      if ((Math.abs(wx) < HALF_EXTENT && Math.abs(wz) < HALF_EXTENT) || this.terrain.distanceToStream(wx, wz) < 8) continue;
      if (fbm(wx * 0.012, wz * 0.012) < 0.45) continue;
      e.set(0, rnd(i + 1) * 6.28, 0);
      const s = 0.7 + rnd(i + 2) * 0.6;
      m.compose(new THREE.Vector3(wx, this.surfaceAt(wx, wz) + 0.15, wz), q.setFromEuler(e), new THREE.Vector3(s, s, s));
      logs.setMatrixAt(n++, m);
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
