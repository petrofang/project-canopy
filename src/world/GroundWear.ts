/**
 * Where feet have worn the ground: trails and camps. A small map around the viewer, filled in as they walk, so
 * a path half a metre wide stays crisp although the terrain's own points stand two metres apart.
 */
import * as THREE from 'three/webgpu';
import { Fn, If, float, positionWorld, smoothstep, texture, uniform } from 'three/tsl';
import { smoothstep as ease } from '../nature/noise';
import type { FloatNode } from './Textures';

/** Wear at a point, 0 untouched – 1 bare earth. */
export type Tread = (x: number, z: number) => number;

const SIZE = 256;
const CELL = 0.4;
const SPAN = SIZE * CELL;
/** Moves shorter than this (m) wait. */
const STEP = 4;

/** Where a cell of the world is kept: the map wraps round instead of scrolling, so nothing has to move. */
const slot = (i: number, j: number): number => (((j % SIZE) + SIZE) % SIZE) * SIZE + (((i % SIZE) + SIZE) % SIZE);

export class GroundWear {
  private readonly data = new Uint8Array(SIZE * SIZE);
  private readonly map: THREE.DataTexture;
  /** Whether anything on the map is worn; if not, the ground skips reading it. */
  private readonly any = uniform(0);
  private readonly center = uniform(new THREE.Vector2(1e6, 1e6));
  private readonly treads = new Map<string, Tread>();
  /** Cell at the low corner of the window. */
  private i0 = NaN;
  private j0 = NaN;

  constructor() {
    this.map = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RedFormat);
    this.map.name = 'ground_wear';
    this.map.wrapS = this.map.wrapT = THREE.RepeatWrapping;
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
  }

  /** Adds, replaces or (with null) removes a source of wear. The heaviest at each point counts. */
  set(id: string, tread: Tread | null): void {
    if (tread) this.treads.set(id, tread);
    else this.treads.delete(id);
    this.i0 = NaN;
  }

  /** Bare circles with soft edges, as tents and hearths leave. */
  setCircles(id: string, circles: ReadonlyArray<{ x: number; z: number; radius: number }>): void {
    this.set(id, (x, z) => {
      let worn = 0;
      for (const c of circles) worn = Math.max(worn, 1 - ease(c.radius * 0.55, c.radius * 1.15, Math.hypot(x - c.x, z - c.z)));
      return worn;
    });
  }

  /** Keeps the map around the viewer, working out only the ground that has come into it. */
  update(x: number, z: number): void {
    const i0 = Math.round(x / CELL) - SIZE / 2;
    const j0 = Math.round(z / CELL) - SIZE / 2;
    const fresh = Number.isNaN(this.i0);
    if (!fresh && Math.max(Math.abs(i0 - this.i0), Math.abs(j0 - this.j0)) * CELL < STEP) return;
    const [oi, oj] = [this.i0, this.j0];
    const treads = [...this.treads.values()];
    for (let j = j0; j < j0 + SIZE; j++) {
      const rowKept = !fresh && j >= oj && j < oj + SIZE;
      for (let i = i0; i < i0 + SIZE; i++) {
        if (rowKept && i >= oi && i < oi + SIZE) continue;
        let worn = 0;
        for (const t of treads) worn = Math.max(worn, t((i + 0.5) * CELL, (j + 0.5) * CELL));
        this.data[slot(i, j)] = Math.min(1, worn) * 255;
      }
    }
    this.i0 = i0;
    this.j0 = j0;
    this.center.value.set((i0 + SIZE / 2) * CELL, (j0 + SIZE / 2) * CELL);
    this.any.value = this.data.some((v) => v > 0) ? 1 : 0;
    this.map.needsUpdate = true;
  }

  /** Wear held by the map at a point near the viewer. */
  at(x: number, z: number): number {
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    return this.data[slot(i, j)] / 255;
  }

  /** Wear at a pixel, fading out before the map's edge. */
  node(): FloatNode {
    const read = Fn(() => {
      const out = float(0).toVar();
      If(this.any.greaterThan(0), () => {
        const p = positionWorld.xz;
        const away = p.sub(this.center).abs();
        const inside = smoothstep(SPAN * 0.5 - STEP * 1.5, SPAN * 0.5 - STEP * 1.5 - 8, away.x.max(away.y));
        out.assign(texture(this.map, p.div(SPAN)).level(float(0)).r.mul(inside));
      });
      return out;
    });
    return read();
  }
}

/** Shared by every piece of ground. `groundWear.set('trails', treadAt)` puts the map's trails on the land. */
export const groundWear = new GroundWear();