import * as THREE from 'three/webgpu';
import { FAUNA_RECORDS } from '../nature/Expedition';
import type { Land } from '../nature/Land';
import type { Observable, WorldQuery } from '../nature/types';
import type { Season } from '../sim/Types';
import { createAnimal, type Animal } from './fauna/AnimalModels';
import { logMaterial } from './StoneAndWood';
import { BARK_SIZE, barkUv } from './Textures';
import { limbsLivedUnder } from '../nature/Seeking';
import { dice } from './wonders/Stage';

const LIMBS = 7;
/** Metres from which a limb can be rolled, and how far off centre it may be seen. */
const REACH = 2.6;
const AIM = 0.93;
/** Seconds it takes to roll, and stays rolled. */
const ROLL = 1.3;
const HELD = 14;

interface Limb {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Rise along its length (rad). */
  pitch: number;
  radius: number;
  mesh: THREE.Mesh;
  hollow: THREE.Mesh;
  /** 0 lying as it fell – 1 rolled aside. */
  open: number;
  /** Seconds it will still be held. */
  held: number;
}

/** The damp, leafless ground a limb leaves bare: ragged, and fading into the litter round it. */
function bareEarth(across: number, along: number, roll: () => number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(0.02, 1, 30, 4).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const ragged = Array.from({ length: 30 }, () => 0.78 + roll() * 0.22);
  const c = new THREE.Color();
  const paint = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const spread = 1 + (ragged[(i % 31) % 30] - 1) * r;
    p.setXYZ(i, p.getX(i) * across * spread, 0, p.getZ(i) * along * spread);
    c.set(0x4b3725).multiplyScalar(0.72 + 0.4 * roll());
    paint.set([c.r, c.g, c.b, r > 0.9 ? 0 : r > 0.6 ? 0.85 : 1], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(paint, 4));
  return g;
}

/**
 * Rotten limbs on the slope round the vernal pool, which the player can roll aside to see who is lying up beneath.
 * A salamander is there or not by the day, not by the player.
 */
export class FallenWood {
  readonly group = new THREE.Group();
  /** Called when a limb has been rolled, with whether anybody was under it. */
  onTurn: ((found: boolean) => void) | null = null;
  private readonly limbs: Limb[] = [];
  private readonly guest: Animal;
  private host: Limb | null = null;
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private when: { day: number; season: Season; night: boolean } = { day: 0, season: 'spring', night: false };

  constructor(land: Land, world: WorldQuery) {
    const pool = land.waters.find((w) => w.id === 'vernal_pool')!;
    const roll = dice(1938);
    const wood = logMaterial('sugar_maple', BARK_SIZE.sugar_maple);
    const earth = new THREE.MeshStandardNodeMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1 });
    for (let tries = 0; tries < 200 && this.limbs.length < LIMBS; tries++) {
      const a = (this.limbs.length / LIMBS) * Math.PI * 2 + roll() * 0.8;
      const d = 5 + roll() * 11;
      const x = pool.x + Math.cos(a) * (pool.rx + d);
      const z = pool.z + Math.sin(a) * (pool.rz + d);
      if (world.waterAt(x, z) !== null || world.treesNear(x, z, 1.4).length) continue;
      const radius = 0.11 + roll() * 0.05;
      const half = 0.5 + roll() * 0.25;
      const yaw = roll() * Math.PI;
      const shape = new THREE.CylinderGeometry(radius * 0.8, radius, half * 2, 10, 4).rotateZ(-Math.PI / 2);
      const p = shape.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) * (1 + 0.14 * Math.sin(p.getX(i) * 9)), p.getZ(i) * (0.9 + 0.12 * Math.sin(p.getX(i) * 5 + 1)));
      shape.computeVertexNormals();
      const span = [barkUv('sugar_maple', radius, 1, 1)[0], half * 2, 2 * Math.PI * radius, 0.55 + roll() * 0.35];
      shape.setAttribute('span', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, () => span).flat(), 4));
      const mesh = new THREE.Mesh(shape, wood);
      mesh.rotation.order = 'YZX';
      mesh.castShadow = mesh.receiveShadow = true;
      const hollow = new THREE.Mesh(bareEarth(radius * 1.35, half * 0.98, roll), earth);
      const y = world.heightAt(x, z);
      const rise = (world.heightAt(x + Math.sin(yaw) * half, z + Math.cos(yaw) * half) - world.heightAt(x - Math.sin(yaw) * half, z - Math.cos(yaw) * half)) / (half * 2);
      const pitch = Math.atan(rise);
      hollow.position.set(x, y + 0.012, z);
      hollow.rotation.set(-pitch, yaw, 0, 'YXZ');
      hollow.receiveShadow = true;
      this.limbs.push({ x, y, z, yaw, pitch, radius, mesh, hollow, open: 0, held: 0 });
      this.group.add(mesh, hollow);
    }
    this.guest = createAnimal(FAUNA_RECORDS.find((r) => r.id === 'spotted_salamander')!, { season: 'spring', seed: 4.2 });
    this.guest.object.rotation.order = 'YXZ';
    this.group.add(this.guest.object);
    for (const l of this.limbs) this.lay(l);
  }

  private lay(l: Limb): void {
    const across = l.open * (l.radius * 2 + 0.22);
    l.mesh.position.set(l.x + Math.cos(l.yaw) * across, l.y + l.radius * (0.78 + 0.3 * Math.sin(l.open * Math.PI)), l.z - Math.sin(l.yaw) * across);
    l.mesh.rotation.set(across / l.radius, l.yaw - Math.PI / 2, l.pitch);
    l.hollow.visible = l.open > 0.02;
  }

  /** Metres to the nearest limb still lying as it fell, or null when none is about. */
  nearest(x: number, z: number): number | null {
    const d = Math.min(...this.limbs.filter((l) => !l.open).map((l) => Math.hypot(l.x - x, l.z - z)));
    return d < 12 ? d : null;
  }

  /** Rolls the limb the player is looking at from close by, if there is one. */
  turnAhead(): void {
    if (this.when.season === 'winter') return;
    for (const l of this.limbs) {
      if (l.held > 0 || l.open > 0) continue;
      const [dx, dy, dz] = [l.x - this.eye.x, l.y + 0.1 - this.eye.y, l.z - this.eye.z];
      const d = Math.hypot(dx, dy, dz);
      if (Math.hypot(dx, dz) > REACH || (dx * this.look.x + dy * this.look.y + dz * this.look.z) / d < AIM) continue;
      l.held = HELD;
      const home = !this.host && !this.when.night && limbsLivedUnder(this.when.day, this.limbs.length).has(this.limbs.indexOf(l));
      if (home) this.host = l;
      this.onTurn?.(home);
      return;
    }
  }

  update(dt: number, camera: THREE.Camera, when: { day: number; season: Season; night: boolean }): void {
    this.when = when;
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.look);
    for (const l of this.limbs) {
      // It stays rolled while anybody is bent over it, and is laid back when they go.
      if (l.held > 0 && Math.hypot(l.x - this.eye.x, l.z - this.eye.z) > 3.2) l.held = Math.max(0, l.held - dt);
      const to = l.held > 0 ? 1 : 0;
      if (l.open === to) continue;
      l.open = Math.min(1, Math.max(0, l.open + ((to ? 1 : -1) * dt) / ROLL));
      this.lay(l);
      if (!l.open && this.host === l) this.host = null;
    }
    const { object } = this.guest;
    object.visible = !!this.host;
    if (!this.host) return;
    const h = this.host;
    object.position.set(h.x, h.y + 0.016, h.z);
    object.rotation.set(-h.pitch, h.yaw + 0.25, 0);
    this.guest.animate('idle', performance.now() / 1000, dt, 0);
  }

  observables(): Observable[] {
    const h = this.host;
    return h && h.open > 0.7 ? [{ kind: 'fauna', id: 'spotted_salamander', x: h.x, y: h.y + 0.03, z: h.z, radius: 0.09, state: 'resting', individual: 9700 + this.limbs.indexOf(h) }] : [];
  }
}
