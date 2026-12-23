import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WaterBody } from '../../nature/Land';
import type { Observable } from '../../nature/types';
import { createAnimal, type Animal } from '../fauna/AnimalModels';
import type { Pose } from '../fauna/models/Rig';
import { Flock } from './Flock';
import { recordOf } from './SkyDance';
import { dice, turnToward, type Act, type Stage } from './Stage';

const SALAMANDERS = 26;
const FROGS = 13;
/** Of the frogs, how many are already in the water and shouting. */
const AFLOAT = 6;
/** Metres round the player within which they are kept. */
const NEAR = 13;
const EGGS = 26;
const RINGS = 14;

interface Walker {
  id: 'spotted_salamander' | 'wood_frog';
  animal: Animal;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Seconds until it starts or stops. */
  t: number;
  moving: boolean;
  pace: number;
  weave: number;
  afloat: boolean;
}

/** One egg mass: a lump of clear jelly with the embryos showing through it. */
function eggMass(): { jelly: THREE.BufferGeometry; embryos: THREE.BufferGeometry } {
  const roll = dice(5);
  const jelly = new THREE.IcosahedronGeometry(0.055, 3);
  const p = jelly.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.1 * Math.sin(x * 130) * Math.sin(z * 120 + 1) + 0.07 * Math.sin(y * 170);
    p.setXYZ(i, x * k * 1.15, y * k * 0.72, z * k);
  }
  jelly.computeVertexNormals();
  jelly.deleteAttribute('uv');
  const embryos = Array.from({ length: 60 }, () => {
    const a = roll() * 6.28;
    const h = roll() * 2 - 1;
    const r = 0.046 * roll() ** 0.4;
    const s = Math.sqrt(1 - h * h) * r;
    return new THREE.OctahedronGeometry(0.0032, 0).translate(Math.cos(a) * s * 1.15, h * r * 0.7, Math.sin(a) * s);
  });
  const dots = mergeGeometries(embryos);
  dots.deleteAttribute('uv');
  return { jelly, embryos: dots };
}

/** The whole hillside walking to the pool in the first warm rain, and what it finds there a few days on. */
export class BigNight implements Act {
  readonly group = new THREE.Group();
  private readonly pool: WaterBody;
  private readonly walkers: Walker[] = [];
  private readonly jelly: Flock;
  private readonly embryos: Flock;
  private readonly rings: Flock;
  private readonly waves: Array<{ x: number; z: number; t: number; size: number }> = [];
  private readonly roll = dice(311);
  private eggsLaid = false;
  private quack = 1;
  private readonly middle = new THREE.Vector3();
  private level = 0;

  constructor(pool: WaterBody) {
    this.pool = pool;
    this.level = pool.level;
    const { jelly, embryos } = eggMass();
    this.jelly = new Flock('egg-jelly', jelly, EGGS, new THREE.MeshStandardNodeMaterial({ color: 0xffffff, transparent: true, opacity: 0.34, roughness: 0.08, depthWrite: false, side: THREE.DoubleSide }));
    this.embryos = new Flock('egg-embryos', embryos, EGGS, new THREE.MeshStandardNodeMaterial({ roughness: 0.6 }));
    const ring = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.rings = new Flock('pool-rings', new THREE.RingGeometry(0.955, 1, 48).rotateX(-Math.PI / 2), RINGS * 3, ring);
    // Seen through the water, which is drawn before them.
    this.embryos.mesh.renderOrder = 3;
    (this.embryos.mesh.material as THREE.Material).transparent = true;
    this.jelly.mesh.renderOrder = 4;
    this.rings.mesh.renderOrder = 5;
    this.group.add(this.jelly.mesh, this.embryos.mesh, this.rings.mesh);
    for (let i = 0; i < EGGS; i++) {
      this.embryos.paint(i, 0.02, 0.018, 0.016);
      const milky = i % 3 === 0 ? 1.25 : 0.7;
      this.jelly.paint(i, milky, milky, milky * 0.95);
    }
  }

  begin(stage: Stage): void {
    for (const w of this.walkers) this.put(stage, w, this.roll() < 0.8);
  }

  /** One new body at a time, so that nothing stutters as the night gets going. */
  private recruit(stage: Stage): void {
    const n = this.walkers.length;
    if (n >= SALAMANDERS + FROGS) return;
    const frog = n % 3 === 2 && this.walkers.filter((w) => w.id === 'wood_frog').length < FROGS;
    const id = frog ? 'wood_frog' : 'spotted_salamander';
    const animal = createAnimal(recordOf(id), { season: 'spring', seed: n * 0.618 });
    animal.object.rotation.order = 'YXZ';
    animal.object.scale.setScalar(0.86 + this.roll() * 0.3);
    this.group.add(animal.object);
    const afloat = frog && this.walkers.filter((w) => w.afloat).length < AFLOAT;
    const w: Walker = { id, animal, x: 0, y: 0, z: 0, yaw: 0, t: this.roll() * 3, moving: true, pace: frog ? 0.9 : 0.075 + this.roll() * 0.06, weave: this.roll() * 6.28, afloat };
    this.walkers.push(w);
    this.put(stage, w, true);
  }

  /** Sets one down on the hillside near the player and facing the water, or in the pool. */
  private put(stage: Stage, w: Walker, inView: boolean): void {
    const { pool, roll } = this;
    const { eye, look } = stage;
    for (let k = 0; k < 14; k++) {
      if (w.afloat) {
        const a = roll() * Math.PI * 2;
        const r = 0.35 + roll() * 0.5;
        w.x = pool.x + Math.cos(a) * pool.rx * r;
        w.z = pool.z + Math.sin(a) * pool.rz * r;
        w.yaw = roll() * 6.28;
        return;
      }
      const facing = Math.atan2(look.z, look.x);
      const a = inView ? facing + (roll() - 0.5) * 1.5 : roll() * Math.PI * 2;
      const r = 1.8 + roll() ** 1.25 * (NEAR - 2.5);
      w.x = eye.x + Math.cos(a) * r;
      w.z = eye.z + Math.sin(a) * r;
      const out = Math.hypot((w.x - pool.x) / pool.rx, (w.z - pool.z) / pool.rz);
      if (out > 1.25 && out < 6 && !stage.treesNear(w.x, w.z, 0.5).length) break;
    }
    w.yaw = this.home(w) + (roll() - 0.5) * 0.8;
  }

  private home(w: Walker): number {
    return Math.atan2(this.pool.x - w.x, this.pool.z - w.z);
  }

  private ring(x: number, z: number, size: number): void {
    if (this.waves.length < RINGS) this.waves.push({ x, z, t: 0, size });
  }

  update(stage: Stage, strength: number): void {
    const { dt, time, eye } = stage;
    this.recruit(stage);
    this.level = stage.waterAt(this.pool.x, this.pool.z) ?? this.pool.level;
    const shown = Math.ceil(this.walkers.length * Math.min(1, strength * 1.4));
    let near = Infinity;
    this.walkers.forEach((w, i) => {
      const { object } = w.animal;
      object.visible = i < shown;
      if (!object.visible) return;
      w.t -= dt;
      let pose: Pose = 'idle';
      let speed = 0;
      if (w.afloat) {
        pose = w.moving ? 'swim' : 'sing';
        if (w.t <= 0) {
          w.moving = !w.moving;
          w.t = w.moving ? 1 + this.roll() * 1.6 : 2 + this.roll() * 4;
          this.ring(w.x, w.z, 0.3);
        }
        speed = w.moving ? 0.22 : 0;
        const out = Math.hypot((w.x - this.pool.x) / this.pool.rx, (w.z - this.pool.z) / this.pool.rz);
        if (out > 0.85) w.yaw = turnToward(w.yaw, this.home(w), dt * 2);
        else w.yaw += Math.sin(time * 0.6 + w.weave) * dt * 0.7;
        w.y = this.level - 0.004;
      } else {
        if (w.t <= 0) {
          w.moving = !w.moving;
          w.t = w.id === 'wood_frog' ? (w.moving ? 0.45 + this.roll() * 0.7 : 1.5 + this.roll() * 5) : w.moving ? 5 + this.roll() * 12 : 0.8 + this.roll() * 2.6;
          if (w.id === 'wood_frog' && w.moving) w.yaw = this.home(w) + (this.roll() - 0.5) * 0.9;
        }
        if (w.moving) {
          pose = w.id === 'wood_frog' ? 'run' : 'walk';
          speed = w.pace;
          // Round the stones and over the leaves, but always down to the water.
          if (w.id === 'spotted_salamander') w.yaw = turnToward(w.yaw, this.home(w) + Math.sin(time * 0.35 + w.weave) * 0.55, dt * 0.8);
        } else if (w.id === 'wood_frog') pose = 'alert';
        w.y = stage.heightAt(w.x, w.z) + 0.006;
        const away = Math.hypot(w.x - eye.x, w.z - eye.z);
        near = Math.min(near, away);
        if (w.y < this.level - 0.03) {
          // In with hardly a sound, and the next one starts down the hill.
          this.ring(w.x, w.z, 0.35);
          stage.sound('sip', w.x, this.level, w.z, 0.35);
          this.put(stage, w, false);
        } else if (away > NEAR + 3) this.put(stage, w, true);
      }
      w.x += Math.sin(w.yaw) * speed * dt;
      w.z += Math.cos(w.yaw) * speed * dt;
      object.position.set(w.x, w.y, w.z);
      object.rotation.set(0, w.yaw, 0);
      w.animal.animate(pose, time, dt, speed);
    });
    this.spread(dt, stage);
    this.quack -= dt;
    if (this.quack <= 0) {
      this.quack = 0.9 + Math.random() * 1.8;
      const a = Math.random() * 6.28;
      stage.sound('wood_frog', this.pool.x + Math.cos(a) * 6, this.level, this.pool.z + Math.sin(a) * 5, 0.9);
    }
    const first = this.walkers.find((w) => !w.afloat);
    if (first) this.middle.set(eye.x + stage.look.x * 3, stage.heightAt(eye.x + stage.look.x * 3, eye.z + stage.look.z * 3), eye.z + stage.look.z * 3);
  }

  private spread(dt: number, stage: Stage): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      this.waves[i].t += dt / 2.2;
      if (this.waves[i].t >= 1) this.waves.splice(i, 1);
    }
    const light = 0.05 + stage.moonlight * 0.2 + stage.daylight * 0.3;
    let n = 0;
    for (const w of this.waves) {
      // Two or three rings to a splash, each fainter than the last.
      for (let r = 0; r < 3; r++) {
        const t = w.t - r * 0.13;
        if (t <= 0) continue;
        this.rings.set(n, w.x, this.level + 0.02, w.z, w.size * (0.15 + Math.sqrt(t) * 1.8), 0);
        const k = light * (1 - w.t) ** 2 * 0.55 ** r;
        this.rings.paint(n++, k, k, k);
      }
    }
    this.rings.commit(n);
  }

  end(): void {
    for (const w of this.walkers) w.animal.object.visible = false;
    this.rings.commit(0);
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return this.walkers.length > 10;
  }

  /** Egg masses in the shallows for the days that follow. */
  linger(stage: Stage, days: number | null): void {
    if (days === null) {
      this.jelly.commit(0);
      this.embryos.commit(0);
      this.eggsLaid = false;
      return;
    }
    if (this.eggsLaid) return;
    this.eggsLaid = true;
    const roll = dice(88);
    const { pool } = this;
    const level = stage.waterAt(pool.x, pool.z) ?? pool.level;
    for (let i = 0; i < EGGS; i++) {
      // Wood frogs heap theirs together at the sunny end; salamanders spread theirs about.
      const raft = i < 12;
      const a = raft ? -0.5 + (roll() - 0.5) * 0.16 : roll() * Math.PI * 2;
      const r = raft ? 0.84 + (roll() - 0.5) * 0.07 : 0.78 + roll() * 0.12;
      const x = pool.x + Math.cos(a) * pool.rx * r;
      const z = pool.z + Math.sin(a) * pool.rz * r;
      const y = level - (raft ? 0.02 : 0.05 + roll() * 0.05);
      const s = 0.8 + roll() * 0.7;
      const yaw = roll() * 6.28;
      this.jelly.set(i, x, y, z, s, yaw);
      this.embryos.set(i, x, y, z, s, yaw);
    }
    this.jelly.commit(EGGS);
    this.embryos.commit(EGGS);
  }

  /** Where to look for the eggs (the frogs' raft). */
  get raft(): { x: number; y: number; z: number } {
    return { x: this.pool.x + Math.cos(-0.5) * this.pool.rx * 0.84, y: this.level, z: this.pool.z + Math.sin(-0.5) * this.pool.rz * 0.84 };
  }

  observables(out: Observable[]): void {
    this.walkers.forEach((w, i) => {
      if (w.animal.object.visible) out.push({ kind: 'fauna', id: w.id, x: w.x, y: w.y + 0.02, z: w.z, radius: w.id === 'wood_frog' ? 0.045 : 0.09, state: w.afloat ? 'calling' : 'crossing to the pool', individual: 9400 + i });
    });
  }
}
