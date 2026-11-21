import * as THREE from 'three/webgpu';
import { attribute, mx_noise_float, positionWorld, vec3 } from 'three/tsl';
import { GRID_SIZE, clamp, type WatershedSim } from '../sim/WatershedSim';
import type { Season, Tile } from '../sim/Types';
import { OVERLAYS, overlayColor, type OverlayMode } from './OverlayRamps';

/** Metres per simulation tile. */
export const TILE_SIZE = 12;
export const HALF_EXTENT = (GRID_SIZE * TILE_SIZE) / 2;
/** Half-size of the detailed terrain mesh (sim area plus a walkable margin). */
export const TERRAIN_HALF = HALF_EXTENT + 64;
/** Z of the headwater waterfall lip (upstream of the restorable reach). */
export const FALL_Z = -HALF_EXTENT - 26;
const FALL_HEIGHT = 7;
const SEGMENTS = 400;
const WATER_BELOW_GRADE = 0.55;
const FAR_LIMIT = 900;

export function tileCenterXZ(x: number, z: number): [number, number] {
  return [(x + 0.5) * TILE_SIZE - HALF_EXTENT, (z + 0.5) * TILE_SIZE - HALF_EXTENT];
}

export function tileAt(wx: number, wz: number): [number, number] | null {
  const x = Math.floor((wx + HALF_EXTENT) / TILE_SIZE);
  const z = Math.floor((wz + HALF_EXTENT) / TILE_SIZE);
  if (x < 0 || z < 0 || x >= GRID_SIZE || z >= GRID_SIZE) return null;
  return [x, z];
}

export const smoothstep = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, z: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

/** Elevation of the valley floor along the stream channel, including the headwater falls. */
export function valleyGrade(wz: number): number {
  return -wz * 0.02 + FALL_HEIGHT * (1 - smoothstep(FALL_Z - 1.5, FALL_Z + 1.5, wz));
}

/**
 * Valley-floor elevation away from the channel. The headwall lip curves back from the falls and is
 * ragged, and its drop softens with distance so it reads as a rocky step, not a dam.
 */
function floorGrade(wx: number, wz: number, fallsX: number): number {
  const off = Math.abs(wx - fallsX);
  const lip = FALL_Z - off * 0.35 + (fbm(wx * 0.05, 3.7) - fbm(fallsX * 0.05, 3.7)) * 10;
  const width = 1.5 + Math.min(5, off * 0.15);
  return -wz * 0.02 + FALL_HEIGHT * (1 - smoothstep(lip - width, lip + width, wz));
}

/** Precomputed distance to the stream centerline on a regular grid (bilinear sampled). */
class DistanceField {
  private readonly data: Float32Array;
  private readonly n: number;
  private readonly segs: Float32Array;
  private readonly min: number;
  private readonly cell: number;

  constructor(segs: Float32Array, min: number, cell: number, size: number) {
    this.segs = segs;
    this.min = min;
    this.cell = cell;
    this.n = Math.ceil(size / cell) + 1;
    this.data = new Float32Array(this.n * this.n);
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) this.data[j * this.n + i] = this.exact(min + i * cell, min + j * cell);
    }
  }

  exact(wx: number, wz: number): number {
    const s = this.segs;
    let best = Infinity;
    for (let k = 0; k < s.length; k += 4) {
      const ax = s[k];
      const az = s[k + 1];
      const abx = s[k + 2] - ax;
      const abz = s[k + 3] - az;
      const len2 = abx * abx + abz * abz || 1;
      const t = clamp(((wx - ax) * abx + (wz - az) * abz) / len2);
      const dx = wx - (ax + abx * t);
      const dz = wz - (az + abz * t);
      const d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }

  covers(wx: number, wz: number): boolean {
    const max = this.min + (this.n - 1) * this.cell;
    return wx >= this.min && wz >= this.min && wx <= max && wz <= max;
  }

  sample(wx: number, wz: number): number {
    const fx = (wx - this.min) / this.cell;
    const fz = (wz - this.min) / this.cell;
    const i = Math.min(this.n - 2, Math.max(0, Math.floor(fx)));
    const j = Math.min(this.n - 2, Math.max(0, Math.floor(fz)));
    const tx = clamp(fx - i);
    const tz = clamp(fz - j);
    const d = this.data;
    const n = this.n;
    const a = d[j * n + i] + (d[j * n + i + 1] - d[j * n + i]) * tx;
    const b = d[(j + 1) * n + i] + (d[(j + 1) * n + i + 1] - d[(j + 1) * n + i]) * tx;
    return a + (b - a) * tz;
  }
}

const COLORS = {
  dryDirt: new THREE.Color(0x8a6e4c),
  wetDirt: new THREE.Color(0x4a3826),
  humus: new THREE.Color(0x2c2016),
  dryGrass: new THREE.Color(0x9c9152),
  lushGrass: new THREE.Color(0x3f6427),
  streambed: new THREE.Color(0x625b4b),
  silt: new THREE.Color(0x766242),
  wild: new THREE.Color(0x5f6a34),
  forestFloor: new THREE.Color(0x2e2f1d),
  rock: new THREE.Color(0x6f6a62),
  autumnGrass: new THREE.Color(0x957843),
  winterGrass: new THREE.Color(0x857760),
  frost: new THREE.Color(0xd5dbdb),
};

const SEASON_GRASS: Record<Season, (lushness: number, out: THREE.Color) => THREE.Color> = {
  spring: (l, out) => out.copy(COLORS.dryGrass).lerp(COLORS.lushGrass, Math.min(1, l * 1.1)),
  summer: (l, out) => out.copy(COLORS.dryGrass).lerp(COLORS.lushGrass, l * 0.85),
  autumn: (l, out) => out.copy(COLORS.autumnGrass).lerp(COLORS.lushGrass, l * 0.25),
  winter: (_l, out) => out.copy(COLORS.winterGrass),
};

export class TerrainMesh {
  readonly mesh: THREE.Mesh;
  /** Smoothed stream centerline in world XZ, far upstream → far downstream. */
  readonly centerline: THREE.Vector2[];

  private readonly geometry: THREE.PlaneGeometry;
  private readonly streamDistance: Float32Array;
  private readonly tileColors: THREE.Color[];
  private readonly sim: WatershedSim;
  private readonly scratch = new THREE.Color();
  private readonly nearField: DistanceField;
  private readonly farField: DistanceField;
  /** Stream x position sampled every 2 m of z, for valley-axis queries. */
  private readonly axis: Float32Array;
  private readonly fallsX: number;
  private readonly positions: Float32Array;
  private overlayMesh: THREE.Mesh | null = null;

  constructor(sim: WatershedSim) {
    this.sim = sim;
    this.centerline = this.buildCenterline(sim);
    const segs = new Float32Array((this.centerline.length - 1) * 4);
    for (let i = 0; i < this.centerline.length - 1; i++) {
      segs.set([this.centerline[i].x, this.centerline[i].y, this.centerline[i + 1].x, this.centerline[i + 1].y], i * 4);
    }
    this.nearField = new DistanceField(segs, -TERRAIN_HALF - 4, 2, TERRAIN_HALF * 2 + 8);
    this.farField = new DistanceField(segs, -FAR_LIMIT, 10, FAR_LIMIT * 2);
    this.axis = new Float32Array(FAR_LIMIT + 1);
    for (let i = 0; i <= FAR_LIMIT; i++) this.axis[i] = this.streamXAt(-FAR_LIMIT + i * 2);
    this.fallsX = this.axisX(FALL_Z);
    this.tileColors = sim.tiles.map(() => new THREE.Color());

    const size = TERRAIN_HALF * 2;
    this.geometry = new THREE.PlaneGeometry(size, size, SEGMENTS, SEGMENTS);
    this.geometry.rotateX(-Math.PI / 2);
    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
    this.streamDistance = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      this.streamDistance[i] = this.distanceToStream(wx, wz);
      pos.setY(i, this.heightAt(wx, wz, this.streamDistance[i]));
    }
    this.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    this.geometry.computeVertexNormals();
    this.positions = pos.array as Float32Array;

    const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
    // Two octaves of procedural grain stand in for ground textures.
    const p = positionWorld;
    const grain = mx_noise_float(p.xz.mul(0.9)).mul(0.14).add(mx_noise_float(p.xz.mul(6.5)).mul(0.08)).add(0.95);
    material.colorNode = attribute('color', 'vec3').mul(vec3(grain));
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.name = 'terrain';
    this.updateColors();
  }

  private buildCenterline(sim: WatershedSim): THREE.Vector2[] {
    let pts = sim.streamPath.map((t) => new THREE.Vector2(...tileCenterXZ(t.x, t.z)));
    // Extend far beyond the reach with a gentle natural meander so the valley continues into the haze.
    const head: THREE.Vector2[] = [];
    const first = pts[0];
    for (let z = first.y - TILE_SIZE; z > -FAR_LIMIT; z -= 18) {
      const t = (first.y - z) / 120;
      head.unshift(new THREE.Vector2(first.x + Math.sin(t * 2.1) * 14 * Math.min(1, t), z));
    }
    const tail: THREE.Vector2[] = [];
    const last = pts[pts.length - 1];
    for (let z = last.y + TILE_SIZE; z < FAR_LIMIT; z += 18) {
      const t = (z - last.y) / 120;
      tail.push(new THREE.Vector2(last.x + Math.sin(t * 1.7) * 18 * Math.min(1, t), z));
    }
    pts = [...head, ...pts, ...tail];
    for (let iter = 0; iter < 3; iter++) {
      const next: THREE.Vector2[] = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        next.push(a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.75));
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    return pts;
  }

  private streamXAt(wz: number): number {
    let best = this.centerline[0];
    let bestD = Infinity;
    for (const p of this.centerline) {
      const d = Math.abs(p.y - wz);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best.x;
  }

  /** Stream centreline x at a given z (valley axis). */
  axisX(wz: number): number {
    const f = clamp((wz + FAR_LIMIT) / 2, 0, FAR_LIMIT - 1);
    const i = Math.floor(f);
    return this.axis[i] + (this.axis[i + 1] - this.axis[i]) * (f - i);
  }

  distanceToStream(wx: number, wz: number): number {
    if (this.nearField.covers(wx, wz)) return this.nearField.sample(wx, wz);
    return this.farField.sample(wx, wz);
  }

  heightAt(wx: number, wz: number, dist = this.distanceToStream(wx, wz)): number {
    const d = dist;
    const channel = -1.3 * (1 - smoothstep(0, 3.4, d));
    const terrace = 0.8 * smoothstep(2.6, 9, d);
    const roll = smoothstep(8, 30, d);
    const rolling = ((fbm(wx * 0.018, wz * 0.018) - 0.5) * 5 + Math.sin(wx * 0.035) * Math.cos(wz * 0.028) * 1.4) * roll;
    // Valley walls; upstream of the falls the valley pinches into a rocky gorge.
    const gorge = smoothstep(FALL_Z + 30, FALL_Z - 10, wz);
    const wallStart = 62 - 44 * gorge;
    const ax = Math.abs(wx - this.axisX(wz));
    const wallNoise = 0.7 + 0.6 * fbm(wx * 0.012 + 5, wz * 0.012);
    const walls = Math.pow(Math.max(0, ax - wallStart), 1.5) * (0.04 + 0.08 * gorge) * wallNoise;
    const micro = (fbm(wx * 0.35, wz * 0.35) - 0.5) * 0.22;
    // Near the channel use the channel's own grade so the stream bed and water stay consistent.
    const blend = smoothstep(4, 10, d);
    const base = valleyGrade(wz) * (1 - blend) + floorGrade(wx, wz, this.fallsX) * blend;
    return base + channel + terrace + rolling + walls + micro;
  }

  /** Fast bilinear height lookup from the built mesh (for bulk scattering). */
  sampleHeight(wx: number, wz: number): number {
    const n = SEGMENTS;
    const fx = ((wx + TERRAIN_HALF) / (TERRAIN_HALF * 2)) * n;
    const fz = ((wz + TERRAIN_HALF) / (TERRAIN_HALF * 2)) * n;
    if (fx < 0 || fz < 0 || fx >= n || fz >= n) return this.heightAt(wx, wz);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const a = this.positions;
    const r = n + 1;
    const h00 = a[(j * r + i) * 3 + 1];
    const h10 = a[(j * r + i + 1) * 3 + 1];
    const h01 = a[((j + 1) * r + i) * 3 + 1];
    const h11 = a[((j + 1) * r + i + 1) * 3 + 1];
    return (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz;
  }

  /** Surface normal's y component from mesh samples (1 = flat). */
  sampleFlatness(wx: number, wz: number): number {
    const e = 0.6;
    const hx = this.sampleHeight(wx + e, wz) - this.sampleHeight(wx - e, wz);
    const hz = this.sampleHeight(wx, wz + e) - this.sampleHeight(wx, wz - e);
    return (2 * e) / Math.hypot(hx, 2 * e, hz);
  }

  waterLevelAt(wz: number): number {
    return valleyGrade(wz) - WATER_BELOW_GRADE;
  }

  /** Walkable surface height: ground, or the streambed under water. */
  groundAt(wx: number, wz: number): number {
    return this.heightAt(wx, wz);
  }

  normalAt(wx: number, wz: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 0.4;
    const hx = this.heightAt(wx + e, wz) - this.heightAt(wx - e, wz);
    const hz = this.heightAt(wx, wz + e) - this.heightAt(wx, wz - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  private computeTileColor(tile: Tile, season: Season, out: THREE.Color): void {
    const s = tile.soil;
    if (tile.terrain === 'stream') {
      out.copy(COLORS.streambed).lerp(COLORS.silt, tile.water?.turbidity ?? 0);
      return;
    }
    out.copy(COLORS.dryDirt).lerp(COLORS.wetDirt, s.moisture).lerp(COLORS.humus, s.organicMatter * 0.6);
    const lushness = clamp(s.moisture * 0.6 + s.nitrogen * 0.5 + s.organicMatter * 0.4);
    out.lerp(SEASON_GRASS[season](lushness, this.scratch), clamp(tile.grassCover * 1.6));
    if (tile.invasive > 0) out.lerp(COLORS.wetDirt, tile.invasive * 0.35);
    if (season === 'winter') out.lerp(COLORS.frost, 0.25 + 0.3 * s.sunlight);
  }

  /** Recolours terrain vertices from live soil state, blending into wild land beyond the reach. */
  updateColors(): void {
    const season = this.sim.seasonInfo().season;
    this.sim.tiles.forEach((t, i) => this.computeTileColor(t, season, this.tileColors[i]));
    const wild = SEASON_GRASS[season](0.45, new THREE.Color()).lerp(COLORS.wild, 0.5);
    if (season === 'winter') wild.lerp(COLORS.frost, 0.35);
    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
    const nrm = this.geometry.attributes.normal as THREE.BufferAttribute;
    const col = this.geometry.attributes.color as THREE.BufferAttribute;
    const c = new THREE.Color();
    const tmp = new THREE.Color();
    const n = GRID_SIZE;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const fx = clamp((wx + HALF_EXTENT) / TILE_SIZE - 0.5, 0, n - 1);
      const fz = clamp((wz + HALF_EXTENT) / TILE_SIZE - 0.5, 0, n - 1);
      const x0 = Math.floor(fx);
      const z0 = Math.floor(fz);
      const x1 = Math.min(n - 1, x0 + 1);
      const z1 = Math.min(n - 1, z0 + 1);
      const tx = fx - x0;
      const tz = fz - z0;
      c.copy(this.tileColors[z0 * n + x0]).lerp(tmp.copy(this.tileColors[z0 * n + x1]), tx);
      tmp.copy(this.tileColors[z1 * n + x0]).lerp(this.tileColors[z1 * n + x1], tx);
      c.lerp(tmp, tz);

      // Beyond the restorable reach the land is wild meadow and forest floor.
      const outside = Math.max(Math.abs(wx), Math.abs(wz)) - HALF_EXTENT;
      const wildMix = smoothstep(-6, 10, outside);
      tmp.copy(wild).lerp(COLORS.forestFloor, clamp(fbm(wx * 0.02, wz * 0.02) * 1.4 - 0.3));
      c.lerp(tmp, wildMix);

      const d = this.streamDistance[i];
      if (d < 3.2) c.lerp(COLORS.streambed, 1 - smoothstep(1.6, 3.2, d));
      else if (d < 5) c.lerp(COLORS.wetDirt, 0.45 * (1 - smoothstep(3.2, 5, d)));
      // Steep ground sheds soil and shows bare rock.
      const steep = 1 - smoothstep(0.7, 0.9, nrm.getY(i));
      c.lerp(COLORS.rock, steep * 0.85);
      const speckle = 0.9 + fbm(wx * 0.6, wz * 0.6) * 0.2;
      col.setXYZ(i, c.r * speckle, c.g * speckle, c.b * speckle);
    }
    col.needsUpdate = true;
  }

  /** Conforming tile outline used to show which survey tile a tool will affect. */
  createHighlight(color: number, opacity: number): THREE.Group {
    const group = new THREE.Group();
    const steps = 24;
    const h = TILE_SIZE / 2;
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(-h + (i / steps) * TILE_SIZE, 0, -h));
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(h, 0, -h + (i / steps) * TILE_SIZE));
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(h - (i / steps) * TILE_SIZE, 0, h));
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(-h, 0, h - (i / steps) * TILE_SIZE));
    ringPts.push(ringPts[0].clone());
    // WebGPURenderer has no LineLoop support; close the Line manually.
    const ring = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    ring.name = 'ring';
    group.add(ring);
    group.renderOrder = 10;
    group.visible = false;
    return group;
  }

  placeHighlight(group: THREE.Group, x: number, z: number): void {
    const [cx, cz] = tileCenterXZ(x, z);
    group.position.set(cx, 0, cz);
    const tile = this.sim.tile(x, z);
    for (const child of group.children) {
      const pos = (child as THREE.Line).geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const wx = cx + pos.getX(i);
        const wz = cz + pos.getZ(i);
        const water = tile?.terrain === 'stream' ? this.waterLevelAt(wz) : -Infinity;
        pos.setY(i, Math.max(this.heightAt(wx, wz), water) + 0.12);
      }
      pos.needsUpdate = true;
    }
    group.visible = true;
  }

  /** Per-tile analysis overlay ("survey lens") that conforms to the ground or water surface. */
  createOverlay(): THREE.Mesh {
    const steps = 10;
    const inset = 0.25;
    const positions: number[] = [];
    const indices: number[] = [];
    for (const tile of this.sim.tiles) {
      const [cx, cz] = tileCenterXZ(tile.x, tile.z);
      const base = positions.length / 3;
      for (let j = 0; j <= steps; j++) {
        for (let i = 0; i <= steps; i++) {
          const wx = cx + (i / steps - 0.5) * (TILE_SIZE - inset);
          const wz = cz + (j / steps - 0.5) * (TILE_SIZE - inset);
          const y = Math.max(this.heightAt(wx, wz), this.distanceToStream(wx, wz) < 2.5 ? this.waterLevelAt(wz) : -Infinity);
          positions.push(wx, y + 0.15, wz);
        }
      }
      for (let j = 0; j < steps; j++) {
        for (let i = 0; i < steps; i++) {
          const a = base + j * (steps + 1) + i;
          indices.push(a, a + steps + 1, a + 1, a + 1, a + steps + 1, a + steps + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(positions.length), 3));
    g.setIndex(indices);
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, fog: false }),
    );
    mesh.renderOrder = 8;
    mesh.visible = false;
    mesh.name = 'analysis-overlay';
    this.overlayMesh = mesh;
    return mesh;
  }

  updateOverlay(mode: OverlayMode): void {
    const mesh = this.overlayMesh;
    if (!mesh) return;
    const def = OVERLAYS.find((o) => o.id === mode);
    mesh.visible = !!def;
    if (!def) return;
    const col = mesh.geometry.attributes.color as THREE.BufferAttribute;
    const perTile = col.count / this.sim.tiles.length;
    const c = new THREE.Color();
    this.sim.tiles.forEach((tile, ti) => {
      const rgb = overlayColor(def, tile);
      if (rgb) c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
      else c.setRGB(0.08, 0.09, 0.09);
      for (let k = 0; k < perTile; k++) col.setXYZ(ti * perTile + k, c.r, c.g, c.b);
    });
    col.needsUpdate = true;
  }
}
