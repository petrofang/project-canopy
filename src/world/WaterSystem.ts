import * as THREE from 'three/webgpu';
import {
  attribute,
  cos,
  float,
  mix,
  mx_noise_float,
  normalize,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  time,
  transformNormalToView,
  uv,
  vec3,
} from 'three/tsl';
import { clamp, type WatershedSim } from '../sim/WatershedSim';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tile } from '../sim/Types';
import { HALF_EXTENT, fbm, tileAt, tileCenterXZ, type TerrainMesh } from './TerrainMesh';
import { makeInstanced, tintable } from './FoliageRenderer';

const ACROSS = 12;
const HALF_WIDTH = 2.4;
const MAX_COBBLES = 2400;
const COBBLES_PER_RIFFLE = 70;
const MAX_RIPPLES = 96;
const LOGS_PER_DAM = 40;
const MAX_DAM_LOGS = LOGS_PER_DAM * 4;

/** 0 = murky/stagnant, 1 = clear and oxygen-rich. */
function waterQuality(tile: Tile): number {
  const w = tile.water!;
  return clamp((1 - w.turbidity / 0.65) * 0.55 + clamp((w.dissolvedOxygen - 4) / 6) * 0.45);
}

function hash(seed: number): number {
  const v = Math.sin(seed * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

/** Smooth, slightly flattened river stone with a noise-displaced surface. */
function cobbleGeometry(): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(0.24, 3);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(0.88 + fbm(v.x * 5 + 3, v.z * 5 + v.y * 4) * 0.24);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

interface Ripple {
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  size: number;
  strength: number;
}

export class WaterSystem {
  readonly group = new THREE.Group();
  private readonly sim: WatershedSim;
  private readonly terrain: TerrainMesh;
  private readonly surface: THREE.Mesh;
  private readonly vertexTiles: Tile[] = [];
  private readonly targetQuality: Float32Array;
  private readonly targetFlow: Float32Array;
  private readonly cobbles: THREE.InstancedMesh;
  private readonly damLogs: THREE.InstancedMesh;
  private readonly damMud: THREE.InstancedMesh;
  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly ripples: Ripple[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly riffleAnchors = new Map<string, [number, number]>();

  constructor(sim: WatershedSim, terrain: TerrainMesh) {
    this.sim = sim;
    this.terrain = terrain;
    const geometry = this.buildRibbon();
    const count = geometry.attributes.position.count;
    this.targetQuality = new Float32Array(count);
    this.targetFlow = new Float32Array(count);

    this.surface = new THREE.Mesh(geometry, this.buildMaterial());
    this.surface.receiveShadow = true;
    this.surface.renderOrder = 2;
    this.surface.name = 'stream-surface';

    this.cobbles = makeInstanced(...tintable(cobbleGeometry(), 0.55), MAX_COBBLES);
    this.cobbles.castShadow = true;
    this.cobbles.receiveShadow = true;

    const log = new THREE.CylinderGeometry(0.06, 0.08, 1.7, 7, 1).rotateZ(Math.PI / 2);
    this.damLogs = makeInstanced(...tintable(log, 0.95), MAX_DAM_LOGS);
    this.damLogs.castShadow = true;
    this.damLogs.receiveShadow = true;
    this.damMud = makeInstanced(
      new THREE.SphereGeometry(1, 16, 10).scale(1.9, 0.32, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x3e3226, roughness: 1 }),
      4,
    );
    this.damMud.receiveShadow = true;

    this.rippleMesh = makeInstanced(
      new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      MAX_RIPPLES,
    );
    this.rippleMesh.renderOrder = 3;

    this.group.add(this.surface, this.cobbles, this.damLogs, this.damMud, this.rippleMesh);
    this.update(true);
  }

  private buildRibbon(): THREE.BufferGeometry {
    const line = this.terrain.centerline;
    const positions: number[] = [];
    const uvs: number[] = [];
    const slopes: number[] = [];
    const indices: number[] = [];
    let along = 0;
    const rows = line.length;
    for (let i = 0; i < rows; i++) {
      const p = line[i];
      const prev = line[Math.max(0, i - 1)];
      const next = line[Math.min(rows - 1, i + 1)];
      if (i > 0) along += p.distanceTo(prev);
      const dir = new THREE.Vector2(next.x - prev.x, next.y - prev.y).normalize();
      const normal = new THREE.Vector2(-dir.y, dir.x);
      const cz = THREE.MathUtils.clamp(p.y, -HALF_EXTENT + 0.01, HALF_EXTENT - 0.01);
      const tile = this.nearestStreamTile(p.x, cz);
      // Steep sections (the headwater falls) churn white.
      const drop = Math.abs(this.terrain.waterLevelAt(next.y) - this.terrain.waterLevelAt(prev.y)) / Math.max(0.01, prev.distanceTo(next));
      for (let j = 0; j <= ACROSS; j++) {
        const u = j / ACROSS;
        const off = (u - 0.5) * 2 * HALF_WIDTH;
        const wx = p.x + normal.x * off;
        const wz = p.y + normal.y * off;
        positions.push(wx, this.terrain.waterLevelAt(wz), wz);
        uvs.push(u, along / 2);
        slopes.push(Math.min(1, drop));
        this.vertexTiles.push(tile);
      }
    }
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < ACROSS; j++) {
        const a = i * (ACROSS + 1) + j;
        const b = a + ACROSS + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    const count = positions.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('quality', new THREE.BufferAttribute(new Float32Array(count), 1));
    g.setAttribute('flow', new THREE.BufferAttribute(new Float32Array(count), 1));
    g.setAttribute('slope', new THREE.Float32BufferAttribute(slopes, 1));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  private nearestStreamTile(wx: number, wz: number): Tile {
    const cell = tileAt(wx, wz);
    let best = this.sim.streamPath[0];
    let bestD = Infinity;
    for (const t of this.sim.streamPath) {
      const [cx, cz] = tileCenterXZ(t.x, t.z);
      let d = (cx - wx) ** 2 + (cz - wz) ** 2;
      if (cell && t.x === cell[0] && t.z === cell[1]) d *= 0.5;
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  private buildMaterial(): THREE.MeshPhysicalNodeMaterial {
    const quality = attribute('quality', 'float');
    const flow = attribute('flow', 'float');
    const slope = attribute('slope', 'float');
    const st = uv();
    const p = positionWorld;
    const speed = flow.mul(3.0).add(0.35).add(slope.mul(12.0));

    // Downstream-travelling wavelets plus cross-chop; agitation scales with flow.
    const phA = st.y.mul(6.0).sub(time.mul(speed)).add(sin(p.x.mul(0.9).add(p.z.mul(0.7))).mul(2.5)).add(sin(p.z.mul(2.3).sub(p.x.mul(1.7))).mul(1.1));
    const phB = p.x.mul(6.3).add(p.z.mul(5.1)).add(time.mul(1.1));
    const phC = st.y.mul(21.0).add(p.x.mul(9.0)).sub(time.mul(speed.mul(1.4)));
    const amp = flow.mul(0.6).add(0.15).add(slope.mul(2.0));
    const nx = cos(phA).mul(0.035).add(cos(phB).mul(0.02)).mul(amp);
    const nz = cos(phC).mul(0.028).add(sin(phB).mul(0.02)).mul(amp);

    // Suspended silt scatters warm brown; clear water absorbs toward deep green-teal.
    const murky = vec3(0.085, 0.07, 0.04);
    const clearDeep = vec3(0.012, 0.05, 0.055);
    const clearShallow = vec3(0.07, 0.11, 0.085);
    const edge = st.x.sub(0.5).abs().mul(2.0);
    const base = mix(murky, mix(clearDeep, clearShallow, smoothstep(0.35, 1.0, edge)), quality);
    // Animated 3D noise gives boiling, patchy white water instead of regular bands.
    const boil = mx_noise_float(vec3(p.x.mul(1.4), p.z.mul(1.4), time.mul(0.9).add(st.y.mul(0.4)))).mul(0.5).add(0.5);
    const spray = mx_noise_float(vec3(p.x.mul(3.0), p.z.mul(3.0), time.mul(2.6))).mul(0.5).add(0.5);
    const foam = smoothstep(0.62, 0.95, flow)
      .mul(smoothstep(0.62, 0.85, boil))
      .mul(0.24)
      .add(smoothstep(0.08, 0.5, slope).mul(spray.mul(0.45).add(0.4)));

    const mat = new THREE.MeshPhysicalNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mat.colorNode = base.add(vec3(foam));
    mat.normalNode = transformNormalToView(normalize(vec3(nx, 1.0, nz)));
    // Feather the ribbon edge into the banks so no hard seam shows where water meets ground.
    mat.opacityNode = mix(float(0.96), mix(float(0.7), float(0.4), smoothstep(0.4, 1.0, edge)), quality).mul(
      float(1.0).sub(smoothstep(0.72, 0.98, edge)),
    );
    mat.roughnessNode = mix(float(0.3), float(0.08), quality).add(foam.mul(0.8));
    mat.metalness = 0;
    mat.ior = 1.333;
    mat.specularIntensity = 0.7;
    mat.positionNode = positionLocal.add(vec3(0, sin(phA).mul(0.012).mul(amp), 0));
    return mat;
  }

  /** Pulls the latest water quality into GPU attributes (animated in `tick`). */
  update(immediate = false): void {
    const q = this.surface.geometry.attributes.quality as THREE.BufferAttribute;
    const f = this.surface.geometry.attributes.flow as THREE.BufferAttribute;
    this.vertexTiles.forEach((tile, i) => {
      this.targetQuality[i] = waterQuality(tile);
      this.targetFlow[i] = tile.water!.flow;
      if (immediate) {
        q.setX(i, this.targetQuality[i]);
        f.setX(i, this.targetFlow[i]);
      }
    });
    q.needsUpdate = true;
    f.needsUpdate = true;
    this.rebuildCobbles();
    this.rebuildDams();
  }

  /** Remembers where the player stacked the first cobbles so the riffle forms there. */
  setRiffleAnchor(tile: Tile, wx: number, wz: number): void {
    this.riffleAnchors.set(`${tile.x},${tile.z}`, [wx, wz]);
  }

  private rebuildCobbles(): void {
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const color = new THREE.Color();
    let n = 0;
    for (const tile of this.sim.streamPath) {
      if (!tile.hasRiffle) continue;
      const [cx, cz] = tileCenterXZ(tile.x, tile.z);
      const [ax, az] = this.riffleAnchors.get(`${tile.x},${tile.z}`) ?? this.nearestChannelPoint(cx, cz);
      const dir = this.flowDirectionAt(ax, az);
      const seed = tile.x * 31 + tile.z * 17;
      for (let k = 0; k < COBBLES_PER_RIFFLE && n < MAX_COBBLES; k++) {
        const r = (s: number) => hash(seed + k * 78.233 + s * 37.719);
        // A riffle is a band of stones across the channel, a few metres long.
        const along = (r(1) - 0.5) * 5;
        const across = (r(2) - 0.5) * 4.6;
        const wx = ax + dir.x * along - dir.y * across;
        const wz = az + dir.y * along + dir.x * across;
        const bed = this.terrain.heightAt(wx, wz);
        const waterY = this.terrain.waterLevelAt(wz);
        const s = 0.45 + r(3) * r(3) * 1.6;
        const y = Math.max(bed, waterY - 0.45) + 0.05 * s;
        euler.set((r(4) - 0.5) * 0.5, r(5) * Math.PI, (r(6) - 0.5) * 0.5);
        quat.setFromEuler(euler);
        this.m.compose(new THREE.Vector3(wx, y, wz), quat, new THREE.Vector3(s * 1.25, s * 0.55, s));
        this.cobbles.setMatrixAt(n, this.m);
        // Wet granite and iron-stained sandstone.
        color.setHSL(0.07 + r(7) * 0.06, 0.08 + r(8) * 0.12, 0.36 + r(9) * 0.16);
        this.cobbles.setColorAt(n, color);
        n++;
      }
    }
    this.cobbles.count = n;
    this.cobbles.instanceMatrix.needsUpdate = true;
    if (this.cobbles.instanceColor) this.cobbles.instanceColor.needsUpdate = true;
  }

  /** Closest point on the stream centreline to a world position. */
  nearestChannelPoint(wx: number, wz: number): [number, number] {
    let best = this.terrain.centerline[0];
    let bestD = Infinity;
    for (const p of this.terrain.centerline) {
      const d = (p.x - wx) ** 2 + (p.y - wz) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return [best.x, best.y];
  }

  /** Direction of flow at a world position (unit XZ). */
  flowDirectionAt(wx: number, wz: number): THREE.Vector2 {
    const line = this.terrain.centerline;
    let best = 0;
    let bestD = Infinity;
    line.forEach((p, i) => {
      const d = (p.x - wx) ** 2 + (p.y - wz) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    const a = line[Math.max(0, best - 1)];
    const b = line[Math.min(line.length - 1, best + 1)];
    return new THREE.Vector2(b.x - a.x, b.y - a.y).normalize();
  }

  private rebuildDams(): void {
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const tint = new THREE.Color();
    let n = 0;
    let mud = 0;
    for (const tile of this.sim.streamPath) {
      if (!tile.hasDam || mud >= 4) continue;
      const [tcx, tcz] = tileCenterXZ(tile.x, tile.z);
      const [cx, cz] = this.nearestChannelPoint(tcx, tcz);
      const dir = this.flowDirectionAt(cx, cz);
      const across = Math.atan2(dir.x, dir.y) + Math.PI / 2;
      const waterY = this.terrain.waterLevelAt(cz);
      euler.set(0, across, 0);
      this.m.compose(new THREE.Vector3(cx, waterY - 0.15, cz), quat.setFromEuler(euler), new THREE.Vector3(2.6, 2.2, 2.4));
      this.damMud.setMatrixAt(mud++, this.m);
      for (let k = 0; k < LOGS_PER_DAM && n < MAX_DAM_LOGS; k++) {
        const r = (s: number) => hash(tile.x * 13 + tile.z * 7 + k * 3.1 + s);
        const layer = Math.floor(k / 9);
        const off = (r(1) - 0.5) * 3.6;
        const along = (r(2) - 0.5) * 1.1;
        const x = cx + Math.cos(across) * off + dir.x * along;
        const z = cz - Math.sin(across) * off + dir.y * along;
        euler.set((r(3) - 0.5) * 0.5, across + (r(4) - 0.5) * 0.9, (r(5) - 0.5) * 0.35);
        const s = 1.2 + r(6) * 1.4;
        const girth = 1.0 + r(7) * 1.2;
        this.m.compose(new THREE.Vector3(x, waterY + 0.02 + layer * 0.16, z), quat.setFromEuler(euler), new THREE.Vector3(s, girth, girth));
        this.damLogs.setMatrixAt(n, this.m);
        // Freshly peeled sticks are pale; older ones weather grey-brown.
        tint.setHSL(0.08, 0.15 + r(8) * 0.15, r(9) < 0.25 ? 0.62 : 0.36 + r(9) * 0.1);
        this.damLogs.setColorAt(n, tint);
        n++;
      }
    }
    this.damLogs.count = n;
    this.damMud.count = mud;
    this.damLogs.instanceMatrix.needsUpdate = true;
    this.damMud.instanceMatrix.needsUpdate = true;
    if (this.damLogs.instanceColor) this.damLogs.instanceColor.needsUpdate = true;
  }

  /** Spawns an expanding ring on the water surface (dragonfly dips, trout splashes, riffle boils). */
  spawnRipple(x: number, z: number, size = 0.6, strength = 0.35): void {
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift();
    this.ripples.push({ x, y: this.terrain.waterLevelAt(z) + 0.03, z, age: 0, life: 1.4 + size, size, strength });
  }

  waterLevelAt(z: number): number {
    return this.terrain.waterLevelAt(z);
  }

  tick(dt: number): void {
    const q = this.surface.geometry.attributes.quality as THREE.BufferAttribute;
    const f = this.surface.geometry.attributes.flow as THREE.BufferAttribute;
    const k = 1 - Math.exp(-dt * 1.5);
    let changed = false;
    for (let i = 0; i < q.count; i++) {
      const dq = this.targetQuality[i] - q.getX(i);
      const df = this.targetFlow[i] - f.getX(i);
      if (Math.abs(dq) > 1e-4 || Math.abs(df) > 1e-4) {
        q.setX(i, q.getX(i) + dq * k);
        f.setX(i, f.getX(i) + df * k);
        changed = true;
      }
    }
    if (changed) {
      q.needsUpdate = true;
      f.needsUpdate = true;
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age >= r.life) this.ripples.splice(i, 1);
    }
    const c = new THREE.Color();
    const scale = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    this.ripples.forEach((r, i) => {
      const t = r.age / r.life;
      const radius = r.size * (0.15 + Math.sqrt(t) * 1.6);
      this.m.compose(pos.set(r.x, r.y, r.z), quat, scale.set(radius, 1, radius));
      this.rippleMesh.setMatrixAt(i, this.m);
      // Additive blending: fading toward black fades the ring out.
      const a = r.strength * (1 - t) * (1 - t);
      this.rippleMesh.setColorAt(i, c.setRGB(a * 0.8, a * 0.86, a * 0.9));
    });
    this.rippleMesh.count = this.ripples.length;
    this.rippleMesh.instanceMatrix.needsUpdate = true;
    if (this.rippleMesh.instanceColor) this.rippleMesh.instanceColor.needsUpdate = true;
  }
}
