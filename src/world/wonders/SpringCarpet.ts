import * as THREE from 'three/webgpu';
import { normalViewGeometry } from 'three/tsl';
import { FLORA_RECORDS } from '../../nature/Expedition';
import { fbm, hash2 } from '../../nature/noise';
import { makeInstanced, windMaterial } from '../FoliageRenderer';
import { buildPlant } from '../understory/PlantModels';
import { Chore, type Act, type Stage } from './Stage';

/** Metres round the player that are in flower, and the finest spacing of plants. */
const REACH = 15;
const PITCH = 0.27;
/** What grows where: drifts of the small ones, with the grander ones singly among them. */
const KINDS = [
  { id: 'spring_beauty', share: 0.62, scale: 1.35, most: 4600 },
  { id: 'trout_lily', share: 0.25, scale: 1.1, most: 1900 },
  { id: 'dutchmans_breeches', share: 0.07, scale: 1, most: 700 },
  { id: 'bloodroot', share: 0.04, scale: 1, most: 400 },
  { id: 'red_trillium', share: 0.02, scale: 1, most: 220 },
] as const;

interface Bloom {
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  /** How long it holds back, 0 – 0.5. */
  late: number;
}

/**
 * The rich cove in the first warm week of May. The understory keeps a few of these in flower for a month; for these few
 * days they come up everywhere at once, in drifts, under trees that have not yet opened a leaf.
 */
export class SpringCarpet implements Act {
  readonly group = new THREE.Group();
  private readonly beds: THREE.InstancedMesh[];
  private readonly laid = new THREE.Vector2(Infinity, 0);
  private readonly asked = new THREE.Vector2(Infinity, 0);
  private readonly middle = new THREE.Vector3();
  private grown = -1;
  private plants: Bloom[][] = KINDS.map(() => []);
  private readonly chore = new Chore();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor() {
    const material = windMaterial(0.35);
    material.normalNode = normalViewGeometry;
    this.beds = KINDS.map(({ id, most }) => {
      const mesh = makeInstanced(buildPlant(FLORA_RECORDS.find((r) => r.id === id)!, 'far', 'bloom'), material, most);
      mesh.receiveShadow = true;
      mesh.name = `carpet-${id}`;
      this.group.add(mesh);
      return mesh;
    });
  }

  /** Every plant has its own spot for good, so nothing shifts as the player walks. */
  private *lay(stage: Stage): Generator<void> {
    const { land } = stage;
    const eye = { x: stage.eye.x, z: stage.eye.z };
    const plants: Bloom[][] = KINDS.map(() => []);
    const n = Math.ceil(REACH / PITCH);
    const ci = Math.round(eye.x / PITCH);
    const cj = Math.round(eye.z / PITCH);
    for (let j = cj - n; j <= cj + n; j++) {
      yield;
      for (let i = ci - n; i <= ci + n; i++) {
        const x = (i + hash2(i, j) - 0.5) * PITCH;
        const z = (j + hash2(j + 7, i) - 0.5) * PITCH;
        if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > REACH * REACH) continue;
        const drift = fbm(x * 0.16 + 4, z * 0.16 - 9);
        if (hash2(i + 31, j - 5) > (drift - 0.3) * 3.4) continue;
        if (land.habitatAt(x, z) !== 'rich_cove') continue;
        // Each drift is mostly of one kind.
        let pick = Math.min(0.999, Math.max(0, hash2(i - 3, j + 77) * 0.45 + fbm(x * 0.09 - 20, z * 0.09) * 1.3 - 0.3));
        let k = 0;
        while (k < KINDS.length - 1 && pick > KINDS[k].share) pick -= KINDS[k++].share;
        if (plants[k].length >= KINDS[k].most) continue;
        plants[k].push({ x, y: stage.heightAt(x, z), z, yaw: hash2(i, j + 3) * 6.28, size: KINDS[k].scale * (0.78 + hash2(i + 9, j) * 0.5), late: hash2(i, j + 50) * 0.5 });
      }
    }
    this.plants = plants;
    this.laid.set(eye.x, eye.z);
    this.grown = -1;
  }

  begin(stage: Stage): void {
    this.asked.set(stage.eye.x, stage.eye.z);
    this.chore.start(this.lay(stage));
  }

  update(stage: Stage, strength: number): void {
    if (Math.hypot(stage.eye.x - this.asked.x, stage.eye.z - this.asked.y) > 4) this.begin(stage);
    this.chore.work(1.5);
    this.middle.set(stage.eye.x + stage.look.x * 4, stage.eye.y - 1.2, stage.eye.z + stage.look.z * 4);
    if (Math.abs(this.grown - strength) < 0.02) return;
    this.grown = strength;
    this.beds.forEach((mesh, k) => {
      this.plants[k].forEach((f, i) => {
        // Smaller toward the edge, so that the carpet has no rim.
        const edge = Math.min(1, (REACH - Math.hypot(f.x - this.laid.x, f.z - this.laid.y)) / 5);
        const size = f.size * Math.max(0.001, Math.min(1, (strength - f.late) * 2) * edge);
        mesh.setMatrixAt(i, this.m.compose(this.p.set(f.x, f.y, f.z), this.q.setFromAxisAngle(this.up, f.yaw), this.s.setScalar(size)));
      });
      mesh.count = this.plants[k].length;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  end(): void {
    for (const mesh of this.beds) mesh.count = 0;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return true;
  }
}
