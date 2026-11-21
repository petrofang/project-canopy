import * as THREE from 'three/webgpu';
import { GRID_SIZE, clamp, type WatershedSim } from '../sim/WatershedSim';
import type { Season, Tile } from '../sim/Types';
import { OVERLAYS, overlayColor, type OverlayMode } from './OverlayRamps';

export const TILE_SIZE = 2;
export const HALF_EXTENT = (GRID_SIZE * TILE_SIZE) / 2;
const SEGMENTS = 160;
const WATER_DEPTH_BELOW_GRADE = 0.55;

export function tileCenterXZ(x: number, z: number): [number, number] {
  return [(x + 0.5) * TILE_SIZE - HALF_EXTENT, (z + 0.5) * TILE_SIZE - HALF_EXTENT];
}

export function tileAt(wx: number, wz: number): [number, number] | null {
  const x = Math.floor((wx + HALF_EXTENT) / TILE_SIZE);
  const z = Math.floor((wz + HALF_EXTENT) / TILE_SIZE);
  if (x < 0 || z < 0 || x >= GRID_SIZE || z >= GRID_SIZE) return null;
  return [x, z];
}

const smoothstep = (e0: number, e1: number, v: number) => {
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

/** Downstream valley gradient (stream flows toward +z). */
const valleySlope = (wz: number) => -wz * 0.06;

const COLORS = {
  dryDirt: new THREE.Color(0x9a7a55),
  wetDirt: new THREE.Color(0x4e3a28),
  humus: new THREE.Color(0x2e2116),
  dryGrass: new THREE.Color(0xb3a65a),
  lushGrass: new THREE.Color(0x3d7a2a),
  streambed: new THREE.Color(0x6b6453),
  silt: new THREE.Color(0x7d6a48),
  backdrop: new THREE.Color(0x77773f),
  autumnGrass: new THREE.Color(0x9c7f45),
  winterGrass: new THREE.Color(0x8a7c62),
  frost: new THREE.Color(0xd9dedd),
};

const SEASON_GRASS: Record<Season, (lushness: number, out: THREE.Color) => THREE.Color> = {
  spring: (l, out) => out.copy(COLORS.dryGrass).lerp(COLORS.lushGrass, Math.min(1, l * 1.1)),
  summer: (l, out) => out.copy(COLORS.dryGrass).lerp(COLORS.lushGrass, l * 0.85),
  autumn: (l, out) => out.copy(COLORS.autumnGrass).lerp(COLORS.lushGrass, l * 0.25),
  winter: (_l, out) => out.copy(COLORS.winterGrass),
};

export class TerrainMesh {
  readonly mesh: THREE.Mesh;
  /** Smoothed stream centerline in world XZ, spring → mouth. */
  readonly centerline: THREE.Vector2[];

  private readonly geometry: THREE.PlaneGeometry;
  private readonly streamDistance: Float32Array;
  private readonly tileColors: THREE.Color[];
  private readonly sim: WatershedSim;
  private readonly scratch = new THREE.Color();
  private overlayMesh: THREE.Mesh | null = null;

  constructor(sim: WatershedSim) {
    this.sim = sim;
    this.centerline = this.buildCenterline(sim);
    this.tileColors = sim.tiles.map(() => new THREE.Color());

    const size = GRID_SIZE * TILE_SIZE;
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

    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.name = 'terrain';
    this.updateColors();
  }

  private buildCenterline(sim: WatershedSim): THREE.Vector2[] {
    let pts = sim.streamPath.map((t) => new THREE.Vector2(...tileCenterXZ(t.x, t.z)));
    // Extend far past the map edges so the valley continues into the misty backdrop.
    pts.unshift(new THREE.Vector2(pts[0].x - 6, -HALF_EXTENT - 70), new THREE.Vector2(pts[0].x, -HALF_EXTENT - 1));
    const last = pts[pts.length - 1];
    pts.push(new THREE.Vector2(last.x, HALF_EXTENT + 1), new THREE.Vector2(last.x + 6, HALF_EXTENT + 70));
    // Chaikin corner-cutting to turn the tile staircase into a meander.
    for (let iter = 0; iter < 4; iter++) {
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

  distanceToStream(wx: number, wz: number): number {
    let best = Infinity;
    const pts = this.centerline;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const abz = b.y - a.y;
      const len2 = abx * abx + abz * abz || 1;
      const t = clamp(((wx - a.x) * abx + (wz - a.y) * abz) / len2);
      const dx = wx - (a.x + abx * t);
      const dz = wz - (a.y + abz * t);
      const d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }

  heightAt(wx: number, wz: number, dist = this.distanceToStream(wx, wz)): number {
    const channel = -1.35 * (1 - smoothstep(0, 2.1, dist));
    const bank = 0.9 * smoothstep(1.6, 5.5, dist);
    const rolling =
      (Math.sin(wx * 0.33) * Math.cos(wz * 0.27) * 0.7 + (fbm(wx * 0.12, wz * 0.12) - 0.5) * 1.6) * smoothstep(3, 10, dist);
    const meadowRise = 0.07 * Math.max(0, dist - 5);
    const bedTexture = (fbm(wx * 0.8, wz * 0.8) - 0.5) * 0.12;
    return valleySlope(wz) + channel + bank + rolling + meadowRise + bedTexture;
  }

  waterLevelAt(wz: number): number {
    return valleySlope(wz) - WATER_DEPTH_BELOW_GRADE;
  }

  tileSurfaceY(x: number, z: number): number {
    const [wx, wz] = tileCenterXZ(x, z);
    return this.heightAt(wx, wz);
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
    // Hoarfrost settles on open, unshaded ground.
    if (season === 'winter') out.lerp(COLORS.frost, 0.25 + 0.3 * s.sunlight);
  }

  /** Recolours terrain vertices from live soil state (bilinear across tile centres). */
  updateColors(): void {
    const season = this.sim.seasonInfo().season;
    this.sim.tiles.forEach((t, i) => this.computeTileColor(t, season, this.tileColors[i]));
    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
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

      const d = this.streamDistance[i];
      // Wet gravel channel and damp mud margins follow the true meander.
      if (d < 2.2) c.lerp(COLORS.streambed, 1 - smoothstep(1.2, 2.2, d));
      else if (d < 3.0) c.lerp(COLORS.wetDirt, 0.35 * (1 - smoothstep(2.2, 3.0, d)));
      // Feather the site boundary into the backdrop meadow.
      const edgeDist = HALF_EXTENT - Math.max(Math.abs(wx), Math.abs(wz));
      if (d >= 2.2) c.lerp(COLORS.backdrop, 1 - smoothstep(0, 2.5, edgeDist));
      const speckle = 0.88 + fbm(wx * 1.7, wz * 1.7) * 0.24;
      col.setXYZ(i, c.r * speckle, c.g * speckle, c.b * speckle);
    }
    col.needsUpdate = true;
  }

  /** Creates a conforming tile outline + translucent fill for hover/selection. */
  createHighlight(color: number, opacity: number): THREE.Group {
    const group = new THREE.Group();
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE, 8, 8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    fill.name = 'fill';
    const ringPts: THREE.Vector3[] = [];
    const steps = 8;
    const h = TILE_SIZE / 2;
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(-h + (i / steps) * TILE_SIZE, 0, -h));
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(h, 0, -h + (i / steps) * TILE_SIZE));
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(h - (i / steps) * TILE_SIZE, 0, h));
    for (let i = 0; i < steps; i++) ringPts.push(new THREE.Vector3(-h, 0, h - (i / steps) * TILE_SIZE));
    ringPts.push(ringPts[0].clone());
    // WebGPURenderer has no LineLoop support; close the Line manually.
    const ring = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: Math.min(1, opacity * 3.5), depthWrite: false }),
    );
    ring.name = 'ring';
    group.add(fill, ring);
    group.renderOrder = 10;
    group.visible = false;
    return group;
  }

  placeHighlight(group: THREE.Group, x: number, z: number): void {
    const [cx, cz] = tileCenterXZ(x, z);
    group.position.set(cx, 0, cz);
    for (const child of group.children) {
      const pos = (child as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const wx = cx + pos.getX(i);
        const wz = cz + pos.getZ(i);
        const ground = this.heightAt(wx, wz);
        const tile = this.sim.tile(x, z);
        const water = tile?.terrain === 'stream' ? this.waterLevelAt(wz) : -Infinity;
        pos.setY(i, Math.max(ground, water) + 0.07);
      }
      pos.needsUpdate = true;
    }
    group.visible = true;
  }

  /** Builds a per-tile analysis overlay that conforms to the ground or water surface. */
  createOverlay(): THREE.Mesh {
    const steps = 4;
    const inset = 0.04;
    const positions: number[] = [];
    const indices: number[] = [];
    for (const tile of this.sim.tiles) {
      const [cx, cz] = tileCenterXZ(tile.x, tile.z);
      const base = positions.length / 3;
      for (let j = 0; j <= steps; j++) {
        for (let i = 0; i <= steps; i++) {
          const wx = cx + (i / steps - 0.5) * (TILE_SIZE - inset);
          const wz = cz + (j / steps - 0.5) * (TILE_SIZE - inset);
          const ground = this.heightAt(wx, wz);
          const y = tile.terrain === 'stream' ? Math.max(ground, this.waterLevelAt(wz)) : ground;
          positions.push(wx, y + 0.09, wz);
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
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false, fog: false }),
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
      // Tiles the metric doesn't apply to are dimmed rather than hidden.
      if (rgb) c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
      else c.setRGB(0.08, 0.09, 0.09);
      for (let k = 0; k < perTile; k++) col.setXYZ(ti * perTile + k, c.r, c.g, c.b);
    });
    col.needsUpdate = true;
  }
}
