import * as THREE from 'three/webgpu';
import { LAND_HALF, type Land } from '../nature/Land';
import { clamp01, fbm, lerp, smoothstep } from '../nature/noise';
import { gridGround, groundPoint, type GroundCover, type GroundPoint } from '../nature/GroundCover';
import { GroundAttributes, distantMaterial, groundMaterial } from './GroundMaterial';

const CHUNK = 160;
/** Vertex spacing (m) and reach (m) of each detail level. */
const LEVELS = [
  { step: 2, reach: 150 },
  { step: 5, reach: 380 },
  { step: 16, reach: Infinity },
];
const SKIRT = 3;
const BACKDROP_HALF = 2400;

interface Chunk {
  x: number;
  z: number;
  /** Built geometry per detail level. */
  levels: Array<THREE.BufferGeometry | null>;
  mesh: THREE.Mesh;
  level: number;
}

/** Height of the ridges drawn past the edge of the walkable land, running on from the ground inside it. */
export function backdropHeight(land: Land, x: number, z: number): number {
  const edge = LAND_HALF - 2;
  const cx = Math.max(-edge, Math.min(edge, x));
  const cz = Math.max(-edge, Math.min(edge, z));
  const out = Math.hypot(x - cx, z - cz);
  if (out === 0) return land.height(cx, cz);
  const ridge = Math.abs(fbm(x * 0.0011 + 3, z * 0.0011 + 8) - 0.47) * 2;
  const far = 20 + 190 * (1 - Math.min(1, ridge * 2.2)) + 60 * fbm(x * 0.004, z * 0.004);
  return lerp(land.height(cx, cz) - 2, far, smoothstep(0, 520, out));
}

/** The walkable country around the reach: chunked, detailed near the player, coarse in the distance. */
export class WildTerrain {
  readonly group = new THREE.Group();
  private readonly land: Land;
  private readonly cover: GroundCover;
  private readonly chunks: Chunk[] = [];
  private job: { chunk: Chunk; level: number; work: Generator<undefined, THREE.BufferGeometry> } | null = null;

  constructor(land: Land, innerHalf: number, cover: GroundCover) {
    this.land = land;
    this.cover = cover;
    const material = groundMaterial();
    for (let z = -LAND_HALF; z < LAND_HALF; z += CHUNK) {
      for (let x = -LAND_HALF; x < LAND_HALF; x += CHUNK) {
        if (x >= -innerHalf && x < innerHalf && z >= -innerHalf && z < innerHalf) continue;
        const coarse = LEVELS.length - 1;
        const g = this.build(x, z, LEVELS[coarse].step);
        const mesh = new THREE.Mesh(g, material);
        mesh.receiveShadow = true;
        const levels: Chunk['levels'] = LEVELS.map(() => null);
        levels[coarse] = g;
        this.chunks.push({ x, z, levels, mesh, level: coarse });
        this.group.add(mesh);
      }
    }
    this.group.add(this.backdrop());
  }

  /** Raises or lowers chunk detail around the viewer, building at most a little new ground per call. */
  update(viewer: THREE.Vector3, budgetMs = 7, far: THREE.Vector3 | null = null): void {
    const start = performance.now();
    const wanted: Array<[Chunk, number, number]> = [];
    for (const c of this.chunks) {
      const dx = Math.max(c.x - viewer.x, 0, viewer.x - c.x - CHUNK);
      const dz = Math.max(c.z - viewer.z, 0, viewer.z - c.z - CHUNK);
      let d = Math.hypot(dx, dz);
      // Ground seen through glasses, where feet would show if they did not meet it.
      if (far) d = Math.min(d, Math.hypot(Math.max(c.x - far.x, 0, far.x - c.x - CHUNK), Math.max(c.z - far.z, 0, far.z - c.z - CHUNK)));
      const level = LEVELS.findIndex((l) => d < l.reach + (l === LEVELS[c.level] ? 15 : 0));
      if (level !== c.level) wanted.push([c, level, d]);
    }
    wanted.sort((a, b) => a[2] - b[2]);
    for (const [c, level] of wanted) {
      if (!c.levels[level]) {
        // Fine ground takes many milliseconds to shape, so it is worked at a little each frame.
        if (this.job?.chunk !== c || this.job.level !== level) this.job = { chunk: c, level, work: this.shape(c.x, c.z, LEVELS[level].step) };
        for (;;) {
          const { done, value } = this.job.work.next();
          if (done) {
            c.levels[level] = value;
            this.job = null;
            break;
          }
          if (performance.now() - start > budgetMs) return;
        }
      }
      c.level = level;
      c.mesh.geometry = c.levels[level]!;
      // Fine ground is the bulk of the memory; drop it once it is far behind.
      for (let l = 0; l < level - 1; l++) {
        c.levels[l]?.dispose();
        c.levels[l] = null;
      }
    }
  }

  private build(x0: number, z0: number, step: number): THREE.BufferGeometry {
    const work = this.shape(x0, z0, step);
    for (;;) {
      const { done, value } = work.next();
      if (done) return value;
    }
  }

  /** Shapes one chunk, pausing after each row. */
  private *shape(x0: number, z0: number, step: number): Generator<undefined, THREE.BufferGeometry> {
    const n = CHUNK / step;
    const r = n + 3;
    // One extra row on each side gives seamless normals across chunk edges.
    const h = new Float32Array(r * r);
    for (let j = 0; j < r; j++) {
      for (let i = 0; i < r; i++) h[j * r + i] = this.land.height(x0 + (i - 1) * step, z0 + (j - 1) * step);
      yield;
    }
    const side = n + 1;
    const count = side * side + side * 4;
    const pos = new Float32Array(count * 3);
    const nrm = new Float32Array(count * 3);
    const ground = new GroundAttributes(count);
    const p = groundPoint();
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const k = j * side + i;
        const g = (j + 1) * r + i + 1;
        const x = x0 + i * step;
        const z = z0 + j * step;
        pos.set([x, h[g], z], k * 3);
        const nx = h[g - 1] - h[g + 1];
        const nz = h[g - r] - h[g + r];
        const len = Math.hypot(nx, 2 * step, nz);
        const ny = (2 * step) / len;
        nrm.set([nx / len, ny, nz / len], k * 3);
        ground.write(k, this.cover.at(x, z, h[g], ny, p));
      }
      yield;
    }
    const index: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * side + i;
        index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
    }
    // Skirts hide hairline gaps between neighbouring detail levels.
    let v = side * side;
    const edges = [
      (i: number) => i,
      (i: number) => n * side + (n - i),
      (i: number) => (n - i) * side,
      (i: number) => i * side + n,
    ];
    for (const edge of edges) {
      for (let i = 0; i < side; i++, v++) {
        const k = edge(i);
        pos.set([pos[k * 3], pos[k * 3 + 1] - SKIRT, pos[k * 3 + 2]], v * 3);
        nrm.set(nrm.subarray(k * 3, k * 3 + 3), v * 3);
        ground.copy(k, v);
        if (i < n) index.push(k, edge(i + 1), v, v, edge(i + 1), v + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    ground.attach(geo);
    geo.setIndex(index);
    return geo;
  }

  /** Ground cover as drawn close up at a point: read from the finest grid, as the graphics card does. */
  coverAt(x: number, z: number, out: GroundPoint, corners: Map<string, GroundPoint>): GroundPoint {
    const { step } = LEVELS[0];
    const corner = (i: number, j: number) => {
      const key = `${i},${j}`;
      let p = corners.get(key);
      if (!p) {
        const [cx, cz] = [i * step, j * step];
        const rise = Math.hypot(this.land.height(cx + step, cz) - this.land.height(cx - step, cz), this.land.height(cx, cz + step) - this.land.height(cx, cz - step));
        p = this.cover.at(cx, cz, this.land.height(cx, cz), (2 * step) / Math.hypot(rise, 2 * step), groundPoint());
        corners.set(key, p);
      }
      return p;
    };
    return gridGround(corner, x / step, z / step, out);
  }

  /** Ridge beyond ridge to the horizon, seen from the summit and down the valley. */
  private backdrop(): THREE.Mesh {
    const cells = 96;
    const geo = new THREE.PlaneGeometry(BACKDROP_HALF * 2, BACKDROP_HALF * 2, cells, cells).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const edge = LAND_HALF - 2;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Inside the real land the sheet hides well below ground.
      const inside = Math.abs(x) <= edge && Math.abs(z) <= edge;
      pos.setY(i, backdropHeight(this.land, x, z) - (inside ? 40 : 0));
    }
    geo.computeVertexNormals();
    const colors = new Float32Array(pos.count * 3);
    const low = new THREE.Color(0x35482a);
    const high = new THREE.Color(0x26362a);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      c.copy(low).lerp(high, clamp01((pos.getY(i) - 60) / 120)).multiplyScalar(0.8 + 0.4 * fbm(pos.getX(i) * 0.02, pos.getZ(i) * 0.02));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, distantMaterial());
    mesh.name = 'backdrop';
    return mesh;
  }
}
