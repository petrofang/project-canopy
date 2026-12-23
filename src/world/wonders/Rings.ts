import * as THREE from 'three/webgpu';
import { Flock } from './Flock';

const EACH = 3;

/** Fine rings spreading on still water, two or three to a splash and each fainter than the last. */
export class Rings {
  readonly mesh: THREE.Mesh;
  private readonly flock: Flock;
  private readonly most: number;
  private readonly waves: Array<{ x: number; y: number; z: number; t: number; size: number }> = [];

  constructor(name: string, most: number) {
    this.most = most;
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.flock = new Flock(name, new THREE.RingGeometry(0.955, 1, 48).rotateX(-Math.PI / 2), most * EACH, material);
    this.mesh = this.flock.mesh;
    this.mesh.renderOrder = 5;
  }

  add(x: number, y: number, z: number, size: number): void {
    if (this.waves.length < this.most) this.waves.push({ x, y, z, t: 0, size });
  }

  /** @param light brightness of a new ring, 0 – 1 */
  update(dt: number, light: number): void {
    let n = 0;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.t += dt / 2.2;
      if (w.t >= 1) {
        this.waves.splice(i, 1);
        continue;
      }
      for (let r = 0; r < EACH; r++) {
        const t = w.t - r * 0.13;
        if (t <= 0) continue;
        this.flock.set(n, w.x, w.y, w.z, w.size * (0.15 + Math.sqrt(t) * 1.8), 0);
        const k = light * (1 - w.t) ** 2 * 0.55 ** r;
        this.flock.paint(n++, k, k, k);
      }
    }
    this.flock.commit(n);
  }

  clear(): void {
    this.waves.length = 0;
    this.flock.commit(0);
  }
}
