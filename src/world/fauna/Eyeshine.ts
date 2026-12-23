import * as THREE from 'three/webgpu';
import { eyeshine } from '../../nature/Wariness';
import type { Animal } from './AnimalModels';
import type { Individual } from './FaunaBrain';

const MOST = 32;
/** The eyes never shrink below this share of their distance, about a pixel across. */
const SMALLEST = 0.0008;

/**
 * Pairs of eyes shining back from the edge of the flashlight's reach. One small instanced mesh, no
 * lights: it costs a single draw, and nothing at all by day.
 */
export class Eyeshine {
  readonly mesh: THREE.InstancedMesh;
  private readonly eye = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private count = 0;
  private smallest = SMALLEST;

  constructor() {
    const material = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, MOST);
    this.mesh.name = 'eyeshine';
    this.mesh.frustumCulled = false;
    // One invisible pair of eyes from the start, so that the shader is built behind the title screen.
    this.mesh.setMatrixAt(0, this.matrix.makeScale(0, 0, 0));
    this.mesh.setColorAt(0, this.color.set(0));
    this.mesh.count = 1;
  }

  begin(eye: THREE.Vector3, zoom: number): void {
    this.smallest = SMALLEST / zoom;
    this.eye.copy(eye);
    this.eye.y += 1.5;
    this.count = 0;
  }

  /** @param light how strongly the beam falls on it, 0 – 1 */
  add(one: Individual, animal: Animal, light: number, time: number): void {
    if (light < 0.12 || !animal.head || this.count > MOST - 2) return;
    const tint = eyeshine(one.record.id);
    if (tint === null) return;
    animal.head.updateWorldMatrix(true, false);
    const m = animal.head.matrixWorld.elements;
    this.at.set(m[12], m[13], m[14]);
    this.to.copy(this.eye).sub(this.at);
    const d = this.to.length();
    this.to.divideScalar(d);
    // Which way the head looks: +Z of its bone.
    const n = Math.hypot(m[8], m[9], m[10]) || 1;
    const facing = (m[8] * this.to.x + m[9] * this.to.y + m[10] * this.to.z) / n;
    const blink = Math.sin(time * 0.9 + one.who) > 0.995 ? 0 : 1;
    const glow = Math.min(1, light * 1.3) * Math.min(1, Math.max(0, (facing + 0.1) * 1.6)) * blink;
    if (glow < 0.02) return;
    const half = Math.max(0.004, one.size * (one.record.group === 'mammal' ? 0.032 : 0.05));
    const r = Math.min(half * 0.55, Math.max(half * 0.2, d * this.smallest));
    const side = 1 / (Math.hypot(m[0], m[1], m[2]) || 1);
    for (const s of [1, -1]) {
      this.matrix.makeScale(r, r, r).setPosition(
        this.at.x + m[0] * side * half * s + (m[8] / n) * half * 1.6 + this.to.x * half,
        this.at.y + m[1] * side * half * s + (m[9] / n) * half * 1.6 + this.to.y * half + half * 0.6,
        this.at.z + m[2] * side * half * s + (m[10] / n) * half * 1.6 + this.to.z * half,
      );
      this.mesh.setMatrixAt(this.count, this.matrix);
      this.mesh.setColorAt(this.count++, this.color.set(tint).multiplyScalar(glow * 1.6));
    }
  }

  end(): void {
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
