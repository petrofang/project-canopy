import * as THREE from 'three/webgpu';
import { makeInstanced } from './FoliageRenderer';
import { BEAM_ANGLE } from '../nature/NightSight';

/** Only the flashlight's shadow camera sees this layer. */
export const TORCH_LAYER = 2;

/** Instances kept for small plants, and for trees and other large things. */
const SMALL_CAPACITY = 320;
const LARGE_CAPACITY = 40;
const LARGE = 2;
/** Farthest (m) that bark and stone throw a shadow, and leaves, which cost far more to draw. */
const SOLID_REACH = 30;
const LEAF_REACH = 17;
/** Always kept, whichever way the beam points. */
const CLOSE = 3;
const MARGIN = 0.14;
/** The choice of casters holds until the beam moves (m) or turns (radians) past these. */
const MOVE_LIMIT = 0.8;
const TURN_LIMIT = 0.1;
const SCAN_SECONDS = 1.5;

interface Source {
  from: THREE.InstancedMesh;
  caster: THREE.InstancedMesh;
  /** Horizontal half-width of one unscaled instance. */
  spread: number;
  reach: number;
}

/**
 * What casts shadows in the beam. The world's instanced meshes hold hundreds or thousands of plants, far
 * too many to redraw for a flashlight, so the few inside the beam are copied into small stand-ins.
 * Ordinary meshes are simply shown to the beam's shadow camera.
 */
export class TorchShadows {
  readonly group = new THREE.Group();
  private readonly sources = new Map<THREE.InstancedMesh, Source>();
  private readonly materials = new Map<THREE.Material, THREE.Material>();
  private readonly extras: readonly THREE.InstancedMesh[];
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  private readonly dir = new THREE.Vector3();
  private scanTimer = 0;

  /** @param extras meshes that cast no shadow in sun or moonlight, but should in the beam */
  constructor(extras: readonly THREE.InstancedMesh[]) {
    this.extras = extras;
  }

  /** Finds everything in the scene that can cast a shadow. */
  scan(scene: THREE.Object3D, skip: readonly THREE.Object3D[]): void {
    for (const s of this.sources.values()) {
      let top: THREE.Object3D = s.from;
      while (top.parent) top = top.parent;
      if (top === scene) continue;
      this.group.remove(s.caster);
      s.caster.dispose();
      this.sources.delete(s.from);
    }
    const visit = (o: THREE.Object3D) => {
      if (o === this.group || skip.includes(o)) return;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && (mesh.castShadow || this.extras.includes(o as THREE.InstancedMesh))) {
        const many = o as THREE.InstancedMesh;
        if (many.isInstancedMesh && many.instanceMatrix.count > 64) this.add(many);
        else mesh.layers.enable(TORCH_LAYER);
      }
      for (const c of o.children) visit(c);
    };
    visit(scene);
  }

  private add(from: THREE.InstancedMesh): void {
    if (this.sources.has(from)) return;
    from.geometry.computeBoundingBox();
    const { min, max } = from.geometry.boundingBox!;
    const spread = Math.max(-min.x, max.x, -min.z, max.z);
    const size = Math.max(spread * 2, max.y - min.y);
    const material = from.material as THREE.Material;
    const caster = makeInstanced(from.geometry, this.asSeen(material), size > LARGE ? LARGE_CAPACITY : SMALL_CAPACITY);
    caster.castShadow = true;
    caster.layers.set(TORCH_LAYER);
    this.group.add(caster);
    this.sources.set(from, { from, caster, spread, reach: size > LARGE && material.alphaTest > 0 ? LEAF_REACH : Math.min(SOLID_REACH, 9 + size * 7) });
    this.at.x = Infinity;
  }

  /**
   * Three.js draws the far side of solid things into shadow maps. The beam comes from beside the eye, so
   * its map must hold the very surfaces in view, or they would lie in the shadow of their other side.
   */
  private asSeen(material: THREE.Material): THREE.Material {
    if (material.side === THREE.DoubleSide) return material;
    let copy = this.materials.get(material);
    if (!copy) {
      copy = material.clone();
      copy.shadowSide = material.side;
      this.materials.set(material, copy);
    }
    return copy;
  }

  /** Puts one of everything in front of the beam, so that every shader it needs is built. */
  prime(): void {
    for (const { from, caster } of this.sources.values()) {
      caster.setMatrixAt(0, new THREE.Matrix4().makeTranslation(from.position));
      caster.count = 1;
      caster.instanceMatrix.needsUpdate = true;
    }
    this.at.x = Infinity;
  }

  /** Chooses the casters for the beam's current place and direction. */
  update(dt: number, position: THREE.Vector3, dir: THREE.Vector3, scene: THREE.Object3D, skip: readonly THREE.Object3D[]): void {
    this.scanTimer -= dt;
    if (this.scanTimer <= 0) {
      this.scanTimer = SCAN_SECONDS;
      this.scan(scene, skip);
      this.at.x = Infinity;
    }
    if (this.at.distanceTo(position) < MOVE_LIMIT && this.dir.angleTo(dir) < TURN_LIMIT) return;
    this.at.copy(position);
    this.dir.copy(dir);
    const flat = Math.hypot(dir.x, dir.z);
    const [fx, fz] = flat > 0.05 ? [dir.x / flat, dir.z / flat] : [0, 0];
    // Looking up or down, the beam takes in more of the compass.
    const half = flat > 0.5 ? Math.atan(Math.tan(BEAM_ANGLE) / flat) + MARGIN : Math.PI;
    for (const s of this.sources.values()) {
      let reach = s.reach;
      while (!this.fill(s, fx, fz, half, reach)) reach *= 0.75;
    }
  }

  /** Copies the instances within the beam. Returns false when there are too many. */
  private fill(s: Source, fx: number, fz: number, half: number, reach: number): boolean {
    const from = s.from.instanceMatrix.array;
    const to = s.caster.instanceMatrix.array;
    const capacity = s.caster.instanceMatrix.count;
    let n = 0;
    if (s.from.visible) {
      for (let i = 0; i < s.from.count * 16; i += 16) {
        const x = from[i + 12] - this.at.x;
        const z = from[i + 14] - this.at.z;
        if (Math.abs(x) > reach || Math.abs(z) > reach) continue;
        const d = Math.hypot(x, z);
        if (d > reach) continue;
        const wide = s.spread * Math.hypot(from[i], from[i + 1], from[i + 2]);
        if (d > CLOSE + wide && half < Math.PI && Math.acos(Math.min(1, Math.max(-1, (x * fx + z * fz) / d))) > half + Math.asin(Math.min(1, wide / d))) continue;
        if (n === capacity) return false;
        for (let k = 0; k < 16; k++) to[n * 16 + k] = from[i + k];
        n++;
      }
    }
    s.caster.count = n;
    if (n) {
      s.caster.instanceMatrix.clearUpdateRanges();
      s.caster.instanceMatrix.addUpdateRange(0, n * 16);
      s.caster.instanceMatrix.needsUpdate = true;
    }
    return true;
  }
}