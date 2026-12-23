import * as THREE from 'three/webgpu';

/** Shadow-only meshes live on this layer: the shadow camera sees it, the player's camera doesn't. */
export const SHADOW_LAYER = 1;

/** Extra field of view on every side, so nothing is missing while you turn between passes. */
const MARGIN_DEG = 8;
const TURN_LIMIT = THREE.MathUtils.degToRad(5);
const MOVE_LIMIT = 2;

/**
 * Decides what is worth drawing from where the player stands. Instanced meshes are always submitted
 * whole, so the forest and herbs ask here which instances are in view and which ones can throw a
 * shadow into the shadow map. Answers hold until the view turns or moves past a small limit.
 */
export class ViewDetail {
  readonly position = new THREE.Vector3(Infinity, 0, 0);
  /** Half-width (m) of the square shadow map area, and how far toward the light it reaches. */
  shadowHalf = 55;
  shadowDepth = 125;

  /** 1 for the naked eye; above 1 through a lens or glasses, which bring distant detail closer. */
  zoom = 1;
  private lastFov = 0;

  private readonly forward = new THREE.Vector3();
  private readonly lightDir = new THREE.Vector3(0, 1, 0);
  private readonly right = new THREE.Vector3(1, 0, 0);
  private readonly up = new THREE.Vector3(0, 0, 1);
  private readonly frustum = new THREE.Frustum();
  private readonly wide = new THREE.PerspectiveCamera();
  private readonly sphere = new THREE.Sphere();
  private readonly tmp = new THREE.Vector3();

  /** Takes the current view. Returns whether it changed enough to choose instances again. */
  update(camera: THREE.PerspectiveCamera, lightDir: THREE.Vector3): boolean {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    const position = this.tmp.set(e[12], e[13], e[14]);
    const forward = new THREE.Vector3(-e[8], -e[9], -e[10]).normalize();
    if (position.distanceTo(this.position) < MOVE_LIMIT && forward.angleTo(this.forward) < TURN_LIMIT && lightDir.angleTo(this.lightDir) < TURN_LIMIT && Math.abs(camera.fov - this.lastFov) < 4) return false;
    this.lastFov = camera.fov;
    this.position.copy(position);
    this.forward.copy(forward);
    this.lightDir.copy(lightDir);
    // Same axes a camera looking down the light would have.
    this.right.set(0, 1, 0).cross(lightDir);
    if (this.right.lengthSq() < 1e-6) this.right.set(1, 0, 0);
    this.right.normalize();
    this.up.crossVectors(lightDir, this.right);

    const halfV = THREE.MathUtils.degToRad(camera.fov / 2);
    const margin = THREE.MathUtils.degToRad(MARGIN_DEG);
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    this.wide.fov = THREE.MathUtils.radToDeg(halfV + margin) * 2;
    this.wide.aspect = Math.tan(Math.min(1.5, halfH + margin)) / Math.tan(halfV + margin);
    this.wide.near = camera.near;
    this.wide.far = camera.far;
    this.wide.updateProjectionMatrix();
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.wide.projectionMatrix, camera.matrixWorldInverse));
    return true;
  }

  /** Forces the next update to report a change (settings changed, plants grew). */
  invalidate(): void {
    this.position.x = Infinity;
  }

  distance(x: number, z: number): number {
    return Math.hypot(x - this.position.x, z - this.position.z) / this.zoom;
  }

  /** Whether a bounding sphere may be on screen before the next pass. */
  sees(x: number, y: number, z: number, radius: number): boolean {
    this.sphere.center.set(x, y, z);
    this.sphere.radius = radius + MOVE_LIMIT;
    return this.frustum.intersectsSphere(this.sphere);
  }

  /** Whether a bounding sphere may throw a shadow into the shadow map around the player. */
  shades(x: number, y: number, z: number, radius: number): boolean {
    const d = this.tmp.set(x, y, z).sub(this.position);
    const reach = this.shadowHalf + radius + MOVE_LIMIT;
    if (Math.abs(d.dot(this.right)) > reach || Math.abs(d.dot(this.up)) > reach) return false;
    return Math.abs(d.dot(this.lightDir)) < this.shadowDepth + radius;
  }
}

/** Sends only the instances in use to the GPU. */
export function uploadInstances(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  if (!count) return;
  for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, count * a.itemSize);
    a.needsUpdate = true;
  }
}
