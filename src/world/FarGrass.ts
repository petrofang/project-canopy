import * as THREE from 'three/webgpu';
import { makeInstanced } from './FoliageRenderer';
import type { ViewDetail } from './ViewDetail';

/** Grass is laid out in patches this many cells square. */
const PATCH = 8;
const CAPACITY = 9000;
/** Milliseconds a frame may spend laying out new patches. */
const BUDGET_MS = 3;
const KEEP = 900;

interface Patch {
  count: number;
  matrices: Float32Array;
  colors: Float32Array;
}

/** Lays one tuft into the arrays; returns whether there is one in this cell. */
export type LayTuft = (i: number, j: number, matrix: THREE.Matrix4, color: THREE.Color) => boolean;

/**
 * Grass on the far ground that field glasses are pointed at. Nothing of it exists for the naked eye, which could
 * not see it; through the glasses it fills in from the point of focus outward over a few frames.
 */
export class FarGrass {
  readonly mesh: THREE.InstancedMesh;
  private readonly cell: number;
  private readonly lay: LayTuft;
  private readonly patches = new Map<number, Patch>();
  private wanted: Array<[number, number]> = [];
  private missing = 0;
  private drawn = false;
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, cell: number, lay: LayTuft) {
    this.mesh = makeInstanced(geometry, material, CAPACITY);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'far-grass';
    this.cell = cell;
    this.lay = lay;
  }

  /** The grass has changed colour or been trodden. */
  forget(): void {
    this.patches.clear();
    this.missing = this.wanted.length;
    this.drawn = false;
  }

  update(view: ViewDetail, changed: boolean): void {
    if (!view.glass) {
      if (this.wanted.length) this.wanted = [];
      this.mesh.count = 0;
      return;
    }
    if (changed || !this.wanted.length) this.survey(view);
    if (this.missing) {
      const start = performance.now();
      for (const [i, j] of this.wanted) {
        const key = keyOf(i, j);
        if (this.patches.has(key)) continue;
        this.patches.set(key, this.plant(i, j));
        this.missing--;
        this.drawn = false;
        if (performance.now() - start > BUDGET_MS) break;
      }
    }
    if (!this.drawn) this.draw();
  }

  private survey(view: ViewDetail): void {
    const side = this.cell * PATCH;
    const { x, z } = view.centre;
    const list: Array<[number, number, number]> = [];
    const far = view.glass!.distance + 60;
    const { position: p } = view;
    const ax = p.x + view.ahead.x * far;
    const az = p.z + view.ahead.z * far;
    const edge = far * 0.14 + side;
    const span = (a: number, b: number): [number, number] => [Math.floor((Math.min(a, b) - edge) / side), Math.floor((Math.max(a, b) + edge) / side)];
    const [i0, i1] = span(p.x, ax);
    const [j0, j1] = span(p.z, az);
    this.missing = 0;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) * side;
        const pz = (j + 0.5) * side;
        if (!view.throughGlass(px, pz, side * 0.71)) continue;
        list.push([i, j, Math.hypot(px - x, pz - z)]);
        if (!this.patches.has(keyOf(i, j))) this.missing++;
      }
    }
    this.wanted = list.sort((a, b) => a[2] - b[2]).map(([i, j]) => [i, j]);
    if (this.patches.size > KEEP) {
      const keep = new Set(this.wanted.map(([i, j]) => keyOf(i, j)));
      for (const k of this.patches.keys()) if (!keep.has(k)) this.patches.delete(k);
    }
    this.drawn = false;
  }

  private plant(pi: number, pj: number): Patch {
    const matrices = new Float32Array(PATCH * PATCH * 16);
    const colors = new Float32Array(PATCH * PATCH * 3);
    let count = 0;
    for (let j = 0; j < PATCH; j++) {
      for (let i = 0; i < PATCH; i++) {
        if (!this.lay(pi * PATCH + i, pj * PATCH + j, this.m, this.c)) continue;
        this.m.toArray(matrices, count * 16);
        this.c.toArray(colors, count * 3);
        count++;
      }
    }
    return { count, matrices: matrices.slice(0, count * 16), colors: colors.slice(0, count * 3) };
  }

  private draw(): void {
    this.drawn = true;
    let n = 0;
    for (const [i, j] of this.wanted) {
      const p = this.patches.get(keyOf(i, j));
      if (!p?.count) continue;
      if (n + p.count > CAPACITY) break;
      this.mesh.instanceMatrix.array.set(p.matrices, n * 16);
      this.mesh.instanceColor!.array.set(p.colors, n * 3);
      n += p.count;
    }
    this.mesh.count = n;
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

const keyOf = (i: number, j: number): number => (i + 2048) * 4096 + j + 2048;
