/**
 * What the hills hide. From a viewpoint, a ring of sight lines records how high the ground rises with
 * distance in every direction; anything whose top stays below that skyline cannot be seen and need not be
 * drawn. Always errs toward "visible". Pure logic.
 */
import { LAND_HALF, type Land } from './Land';

const CELL = 20;
const AZIMUTHS = 120;
const STEPS = Math.ceil((LAND_HALF * 2.9) / CELL);
const TAU = Math.PI * 2;

export class Horizon {
  private readonly n = Math.floor((LAND_HALF * 2) / CELL) + 1;
  /** Lowest ground around each grid point, so the skyline is never overestimated. */
  private readonly floor: Float32Array;
  /** Steepest upward slope met so far, per azimuth and distance step. */
  private readonly slopes = new Float32Array(AZIMUTHS * STEPS);
  private x = 0;
  private y = Infinity;
  private z = 0;

  constructor(land: Land) {
    const { n } = this;
    const raw = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) raw[j * n + i] = land.height(-LAND_HALF + i * CELL, -LAND_HALF + j * CELL);
    this.floor = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let low = Infinity;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) low = Math.min(low, raw[Math.min(n - 1, Math.max(0, j + dj)) * n + Math.min(n - 1, Math.max(0, i + di))]);
        }
        this.floor[j * n + i] = low - 1;
      }
    }
  }

  /** Traces the skyline from an eye position. */
  update(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    for (let a = 0; a < AZIMUTHS; a++) {
      const angle = (a / AZIMUTHS) * TAU;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      let slope = -Infinity;
      for (let s = 0; s < STEPS; s++) {
        const d = (s + 1) * CELL;
        const i = Math.round((x + dx * d + LAND_HALF) / CELL);
        const j = Math.round((z + dz * d + LAND_HALF) / CELL);
        if (i >= 0 && j >= 0 && i < this.n && j < this.n) slope = Math.max(slope, (this.floor[j * this.n + i] - y) / d);
        this.slopes[a * STEPS + s] = slope;
      }
    }
  }

  /** Whether everything within `radius` of a point, up to height `top`, is certainly behind a hill. */
  hides(x: number, top: number, z: number, radius: number): boolean {
    const dx = x - this.x;
    const dz = z - this.z;
    const d = Math.hypot(dx, dz);
    const near = d - radius;
    if (near < CELL * 3) return false;
    const rise = top - this.y;
    const slope = rise / (rise > 0 ? near : d + radius);
    const step = Math.min(STEPS - 1, Math.floor(near / CELL) - 2);
    const centre = Math.atan2(dz, dx);
    const spread = Math.asin(Math.min(1, radius / d));
    const from = Math.floor(((centre - spread) / TAU) * AZIMUTHS);
    const to = Math.ceil(((centre + spread) / TAU) * AZIMUTHS);
    for (let a = from; a <= to; a++) if (this.slopes[(((a % AZIMUTHS) + AZIMUTHS) % AZIMUTHS) * STEPS + step] <= slope) return false;
    return true;
  }
}
