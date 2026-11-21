import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_EXTENT, TERRAIN_HALF, FALL_Z, fbm, type TerrainMesh } from './TerrainMesh';
import { makeInstanced, rnd, tintable } from './FoliageRenderer';
import { ForestRenderer } from './trees/ForestRenderer';

const FAR_SIZE = 1800;
const FAR_SEGMENTS = 300;
const FOREST_TREES = 3000;
const ROCKS = 260;
const LOGS = 45;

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
  readonly forest: ForestRenderer;

  constructor(terrain: TerrainMesh) {
    this.terrain = terrain;
    this.buildFarTerrain();
    this.forest = new ForestRenderer(terrain, (x, z) => this.surfaceAt(x, z), FAR_SIZE * 0.72, FOREST_TREES);
    this.group.add(this.forest.group);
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

  /** Swaps forest detail levels by distance from the viewer. */
  updateLod(viewer: THREE.Vector3): void {
    this.forest.update(viewer);
  }

  set lodDistance(d: number) {
    this.forest.lodDistance = d;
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
