import type { TerrainMesh } from '../TerrainMesh';
import { TERRAIN_HALF } from '../TerrainMesh';

/** Vertex spacing of the ground drawn near the player (see WildTerrain). */
const STEP = 2;
const MOST = 60000;

/**
 * Height of the ground as it is drawn, not as it is walked on. The mesh spans two metres at a time, so the true height
 * can lie a hand's breadth under it; anything a few centimetres tall has to stand on the triangles. Remembers the
 * corners it has looked up, which also makes it many times faster than asking the land.
 */
export class DrawnGround {
  private readonly terrain: TerrainMesh;
  private readonly corners = new Map<number, number>();

  constructor(terrain: TerrainMesh) {
    this.terrain = terrain;
  }

  private corner(i: number, j: number): number {
    const key = (i + 2048) * 4096 + j + 2048;
    let h = this.corners.get(key);
    if (h === undefined) {
      if (this.corners.size > MOST) this.corners.clear();
      this.corners.set(key, (h = this.terrain.land.height(i * STEP, j * STEP)));
    }
    return h;
  }

  at(x: number, z: number): number {
    if (Math.abs(x) < TERRAIN_HALF && Math.abs(z) < TERRAIN_HALF) return this.terrain.sampleHeight(x, z);
    const i = Math.floor(x / STEP);
    const j = Math.floor(z / STEP);
    const u = x / STEP - i;
    const v = z / STEP - j;
    const b = this.corner(i + 1, j);
    const c = this.corner(i, j + 1);
    if (u + v < 1) {
      const a = this.corner(i, j);
      return a + (b - a) * u + (c - a) * v;
    }
    const d = this.corner(i + 1, j + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
}
