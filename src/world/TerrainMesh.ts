import * as THREE from 'three/webgpu';
import { GRID_SIZE, clamp, type WatershedSim } from '../sim/WatershedSim';
import type { Season, Tile } from '../sim/Types';
import { LAND_HALF, Land, streamLevel } from '../nature/Land';
import { fbm, smoothstep } from '../nature/noise';
import { COVERS, COVER_COUNT, gridGround, groundPoint, mixGround, reachCover, streamEdge, type GroundCover, type GroundPoint } from '../nature/GroundCover';
import { GroundAttributes, coverColor, groundMaterial } from './GroundMaterial';
import { OVERLAYS, overlayColor, type OverlayMode } from './OverlayRamps';

export { FALL_Z, valleyGrade } from '../nature/Land';
export { fbm, smoothstep };

/** Metres per simulation tile. */
export const TILE_SIZE = 12;
export const HALF_EXTENT = (GRID_SIZE * TILE_SIZE) / 2;
/** Half-size of the detailed terrain mesh (sim area plus a walkable margin). */
export const TERRAIN_HALF = HALF_EXTENT + 64;
const SEGMENTS = 400;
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

/** Metres beyond the restorable reach; negative inside it. */
const outsideReach = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z)) - HALF_EXTENT;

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

  /** @param window only consider segments within this many metres of z (they are ordered along z) */
  exact(wx: number, wz: number, window = Infinity): number {
    const s = this.segs;
    let best = Infinity;
    for (let k = 0; k < s.length; k += 4) {
      if (Math.abs(s[k + 1] - wz) > window) continue;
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
  streambed: new THREE.Color(0x7a7263),
  silt: new THREE.Color(0x766242),
  autumnGrass: new THREE.Color(0x957843),
  winterGrass: new THREE.Color(0x857760),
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
  private readonly tileGround: GroundPoint[];
  private readonly sim: WatershedSim;
  private readonly scratch = new THREE.Color();
  private readonly nearField: DistanceField;
  private readonly farField: DistanceField;
  /** Stream x position sampled every 2 m of z, for valley-axis queries. */
  private readonly axis: Float32Array;
  /** The whole watershed this mesh is the restorable heart of. */
  readonly land: Land;
  /** What the graphics card reads at each point, and the ground beyond the reach, fixed by habitat. */
  private readonly ground: GroundAttributes;
  private readonly wild: GroundAttributes;
  /** Points whose ground follows the simulation. */
  private readonly living: number[] = [];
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
    this.land = new Land((z) => this.axisX(z), (x, z) => this.distanceToStream(x, z));
    this.tileGround = sim.tiles.map(() => groundPoint());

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
    this.geometry.computeVertexNormals();
    this.positions = pos.array as Float32Array;
    this.ground = new GroundAttributes(pos.count);
    this.wild = new GroundAttributes(pos.count);
    this.ground.attach(this.geometry);
    for (let i = 0; i < pos.count; i++) if (outsideReach(pos.getX(i), pos.getZ(i)) < 10) this.living.push(i);

    this.mesh = new THREE.Mesh(this.geometry, groundMaterial());
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.name = 'terrain';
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
    // The coarse field would blur the channel away, so measure exactly wherever the stream is close.
    if (Math.abs(wx - this.axisX(wz)) < 45) return this.nearField.exact(wx, wz, Math.abs(wz) < LAND_HALF ? 60 : Infinity);
    return this.farField.sample(wx, wz);
  }

  heightAt(wx: number, wz: number, dist = this.distanceToStream(wx, wz)): number {
    return this.land.height(wx, wz, dist);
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
    return streamLevel(wz);
  }

  /** Water surface over a point (stream or pond), or null on dry ground. */
  waterSurfaceAt(wx: number, wz: number): number | null {
    return this.land.waterAt(wx, wz);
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

  /** Lays the natural ground around the reach. Call once, when it is known where the trees stand. */
  setCover(cover: GroundCover): void {
    const pos = this.positions;
    const nrm = this.geometry.attributes.normal as THREE.BufferAttribute;
    const p = groundPoint();
    for (let i = 0; i < nrm.count; i++) {
      const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
      const outside = outsideReach(x, z);
      if (outside < -6) continue;
      cover.at(x, z, y, nrm.getY(i), p);
      this.wild.write(i, p);
      if (outside >= 10) this.ground.write(i, p);
    }
    this.updateColors();
  }

  /** Ground cover as drawn at a point of this mesh, or null outside it. */
  coverAt(x: number, z: number, out: GroundPoint): GroundPoint | null {
    const fx = ((x + TERRAIN_HALF) / (TERRAIN_HALF * 2)) * SEGMENTS;
    const fz = ((z + TERRAIN_HALF) / (TERRAIN_HALF * 2)) * SEGMENTS;
    if (fx < 0 || fz < 0 || fx >= SEGMENTS || fz >= SEGMENTS) return null;
    return gridGround((i, j) => this.ground.read(j * (SEGMENTS + 1) + i, groundPoint()), fx, fz, out);
  }

  /** Colour that tells a tile's state: pale when dry, dark when rich, green when it carries grass. */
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
  }

  /** Cover of a tile, tinted so that the painted textures average out to the tile's own colour. */
  private groundOf(tile: Tile, season: Season, out: GroundPoint): void {
    const s = tile.soil;
    const stream = tile.terrain === 'stream';
    reachCover({ grass: tile.grassCover, moisture: s.moisture, organic: s.organicMatter, invasive: tile.invasive, stream }, out.weights);
    // Planted trees close over the ground and begin to feed it leaves.
    out.deciduous = stream ? 0 : clamp((0.75 - s.sunlight) * 1.3);
    out.weights[0] += out.deciduous * 0.8;
    out.wet = stream ? 1 : clamp((s.moisture - 0.5) * 0.7);
    const want = new THREE.Color();
    this.computeTileColor(tile, season, want);
    const mean = [0, 0, 0];
    let total = 0;
    COVERS.forEach((id, i) => {
      const w = out.weights[i];
      total += w;
      coverColor(id, season, this.scratch).toArray().forEach((v, k) => (mean[k] += v * w));
    });
    want.toArray().forEach((v, k) => (out.tint[k] = 1 + (Math.min(1.9, Math.max(0.35, (v * total) / mean[k])) - 1) * 0.75));
  }

  /** Repaints the reach from live soil state, blending into wild land beyond it. */
  updateColors(): void {
    const season = this.sim.seasonInfo().season;
    this.sim.tiles.forEach((t, i) => this.groundOf(t, season, this.tileGround[i]));
    const pos = this.positions;
    const nrm = this.geometry.attributes.normal as THREE.BufferAttribute;
    const n = GRID_SIZE;
    const p = groundPoint();
    const wild = groundPoint();
    const low = groundPoint();
    for (const i of this.living) {
      const wx = pos[i * 3];
      const wz = pos[i * 3 + 2];
      const fx = clamp((wx + HALF_EXTENT) / TILE_SIZE - 0.5, 0, n - 1);
      const fz = clamp((wz + HALF_EXTENT) / TILE_SIZE - 0.5, 0, n - 1);
      const x0 = Math.floor(fx);
      const z0 = Math.floor(fz);
      const x1 = Math.min(n - 1, x0 + 1);
      const z1 = Math.min(n - 1, z0 + 1);
      const g = this.tileGround;
      mixGround(g[z0 * n + x0], g[z0 * n + x1], fx - x0, p);
      mixGround(g[z1 * n + x0], g[z1 * n + x1], fx - x0, low);
      mixGround(p, low, fz - z0, p);
      p.wet = streamEdge(this.streamDistance[i], p.weights, p.wet);
      // Steep ground sheds soil and shows bare rock.
      const steep = 0.85 * (1 - smoothstep(0.7, 0.9, nrm.getY(i)));
      if (steep > 0) {
        for (let k = 0; k < COVER_COUNT; k++) p.weights[k] *= 1 - steep;
        p.weights[COVERS.indexOf('fieldstone')] += steep;
      }
      const speckle = 0.9 + fbm(wx * 0.6, wz * 0.6) * 0.2;
      p.drift = (speckle - 0.9) * 5;
      for (let k = 0; k < 3; k++) p.tint[k] *= speckle;
      // Beyond the restorable reach the ground belongs to its natural community.
      const wildMix = smoothstep(-6, 10, outsideReach(wx, wz));
      if (wildMix > 0) mixGround(p, this.wild.read(i, wild), wildMix, p);
      this.ground.write(i, p);
    }
    this.ground.touch(this.geometry);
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
