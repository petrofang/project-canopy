import * as THREE from 'three/webgpu';
import { attribute, float, mix, positionLocal, sin, smoothstep, time, uv, vec3 } from 'three/tsl';
import { clamp, type WatershedSim } from '../sim/WatershedSim';
import type { Tile } from '../sim/Types';
import { HALF_EXTENT, TILE_SIZE, tileAt, tileCenterXZ, type TerrainMesh } from './TerrainMesh';
import { makeInstanced } from './FoliageRenderer';

const ACROSS = 10;
const HALF_WIDTH = 1.75;
const MAX_COBBLES = 600;
const COBBLES_PER_RIFFLE = 16;

/** 0 = murky/stagnant, 1 = clear and oxygen-rich. */
function waterQuality(tile: Tile): number {
  const w = tile.water!;
  return clamp((1 - w.turbidity / 0.65) * 0.55 + clamp((w.dissolvedOxygen - 4) / 6) * 0.45);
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

    this.cobbles = makeInstanced(
      new THREE.IcosahedronGeometry(0.24, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05, flatShading: true }),
      MAX_COBBLES,
    );
    this.cobbles.castShadow = true;
    this.cobbles.receiveShadow = true;

    this.group.add(this.surface, this.cobbles);
    this.update(true);
  }

  private buildRibbon(): THREE.BufferGeometry {
    const line = this.terrain.centerline;
    const positions: number[] = [];
    const uvs: number[] = [];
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
      for (let j = 0; j <= ACROSS; j++) {
        const u = j / ACROSS;
        const off = (u - 0.5) * 2 * HALF_WIDTH;
        const wx = p.x + normal.x * off;
        const wz = p.y + normal.y * off;
        positions.push(wx, this.terrain.waterLevelAt(wz), wz);
        uvs.push(u, along / TILE_SIZE);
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
    const st = uv();
    const speed = flow.mul(3.5).add(0.4);

    const rippleA = sin(st.y.mul(7.0).add(st.x.mul(3.0)).sub(time.mul(speed)).add(sin(st.x.mul(6.0).add(st.y.mul(1.3))).mul(1.4)));
    const rippleB = sin(st.y.mul(11.0).sub(st.x.mul(5.0)).sub(time.mul(speed.mul(1.3))));
    const rippleC = sin(st.y.mul(4.3).add(st.x.mul(9.0)).add(time.mul(0.7)));
    const ripple = rippleA.mul(rippleB).mul(0.5).add(rippleC.mul(0.25)).mul(0.5).add(0.5);

    const murky = vec3(0.075, 0.062, 0.022);
    const clear = vec3(0.03, 0.2, 0.2);
    const deepTeal = vec3(0.006, 0.07, 0.1);
    const edge = st.x.sub(0.5).abs().mul(2.0);
    const mottling = sin(st.y.mul(1.7).add(sin(st.x.mul(3.1)))).mul(0.5).add(0.5).mul(0.35).add(0.82);
    const base = mix(murky, mix(deepTeal, clear, edge), quality).mul(mottling);

    const sparkle = smoothstep(0.72, 0.8, ripple).mul(quality.mul(quality).mul(0.35));
    const foam = smoothstep(0.62, 0.95, flow).mul(smoothstep(0.55, 0.9, rippleB.mul(0.5).add(0.5))).mul(0.45);

    const mat = new THREE.MeshPhysicalNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mat.colorNode = base.add(vec3(sparkle.add(foam)));
    mat.opacityNode = mix(float(0.94), float(0.66), quality).mul(smoothstep(0.0, 0.12, float(1.0).sub(edge)).mul(0.5).add(0.5));
    mat.roughnessNode = mix(float(0.6), float(0.08), quality);
    mat.metalness = 0.0;
    mat.clearcoat = 0.35;
    mat.positionNode = positionLocal.add(vec3(0, ripple.sub(0.5).mul(0.05).mul(flow.add(0.3)), 0));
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
  }

  private rebuildCobbles(): void {
    const m = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const color = new THREE.Color();
    let n = 0;
    for (const tile of this.sim.streamPath) {
      if (!tile.hasRiffle) continue;
      const [cx, cz] = tileCenterXZ(tile.x, tile.z);
      const seed = tile.x * 31 + tile.z * 17;
      for (let k = 0; k < COBBLES_PER_RIFFLE && n < MAX_COBBLES; k++) {
        const r = (s: number) => {
          const v = Math.sin(seed * 12.9898 + k * 78.233 + s * 37.719) * 43758.5453;
          return v - Math.floor(v);
        };
        const wx = cx + (r(1) - 0.5) * 2.4;
        const wz = cz + (r(2) - 0.5) * 2.4;
        const bed = this.terrain.heightAt(wx, wz);
        const waterY = this.terrain.waterLevelAt(wz);
        const s = 0.7 + r(3) * 0.9;
        const y = Math.max(bed, waterY - 0.32) + 0.05 * s;
        euler.set(r(4) * Math.PI, r(5) * Math.PI, r(6) * Math.PI);
        quat.setFromEuler(euler);
        m.compose(new THREE.Vector3(wx, y, wz), quat, new THREE.Vector3(s * 1.2, s * 0.55, s));
        this.cobbles.setMatrixAt(n, m);
        color.setHSL(0.08 + r(7) * 0.05, 0.12 + r(8) * 0.1, 0.32 + r(9) * 0.22);
        this.cobbles.setColorAt(n, color);
        n++;
      }
    }
    this.cobbles.count = n;
    this.cobbles.instanceMatrix.needsUpdate = true;
    if (this.cobbles.instanceColor) this.cobbles.instanceColor.needsUpdate = true;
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
  }
}
