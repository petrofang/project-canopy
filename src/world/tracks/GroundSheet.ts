import { LAND_HALF } from '../../nature/Land';
import { TERRAIN_HALF } from '../TerrainMesh';

/** Vertex spacing of the ground as drawn near the player: the reach, and the wild country beyond it. */
const FINE = 0.8;
const COARSE = 2;

export interface GroundPoint {
  y: number;
  nx: number;
  ny: number;
  nz: number;
}

/**
 * The ground exactly as its triangles are drawn, which between vertices differs by centimetres from the land's
 * own height. Prints laid on anything else would float or sink.
 */
export class GroundSheet {
  private readonly height: (x: number, z: number) => number;
  private readonly known = new Map<number, number>();

  constructor(height: (x: number, z: number) => number) {
    this.height = height;
  }

  private vertex(i: number, j: number, step: number, origin: number): number {
    const key = ((i + 8) * 4096 + j + 8) * 2 + (step === FINE ? 1 : 0);
    let h = this.known.get(key);
    if (h === undefined) {
      if (this.known.size > 60000) this.known.clear();
      this.known.set(key, (h = this.height(origin + i * step, origin + j * step)));
    }
    return h;
  }

  at(x: number, z: number, out: GroundPoint): GroundPoint {
    const inner = Math.abs(x) < TERRAIN_HALF && Math.abs(z) < TERRAIN_HALF;
    const step = inner ? FINE : COARSE;
    const origin = inner ? -TERRAIN_HALF : -LAND_HALF;
    const fx = (x - origin) / step;
    const fz = (z - origin) / step;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const v = (a: number, b: number) => this.vertex(i + a, j + b, step, origin);
    // Both meshes split each square from its near-left to its far-right corner.
    const lower = tx + tz <= 1;
    const [wa, wb, wc] = lower ? [1 - tx - tz, tx, tz] : [tx + tz - 1, 1 - tx, 1 - tz];
    const [a, b, c]: Array<[number, number]> = lower ? [[0, 0], [1, 0], [0, 1]] : [[1, 1], [0, 1], [1, 0]];
    out.y = v(...a) * wa + v(...b) * wb + v(...c) * wc;
    let nx = 0;
    let nz = 0;
    for (const [[p, q], w] of [[a, wa], [b, wb], [c, wc]] as Array<[[number, number], number]>) {
      nx += (v(p - 1, q) - v(p + 1, q)) * w;
      nz += (v(p, q - 1) - v(p, q + 1)) * w;
    }
    const len = Math.hypot(nx, 2 * step, nz);
    out.nx = nx / len;
    out.ny = (2 * step) / len;
    out.nz = nz / len;
    return out;
  }
}
