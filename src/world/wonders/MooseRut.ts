import * as THREE from 'three/webgpu';
import { createAnimal, type Animal } from '../fauna/AnimalModels';
import type { Observable } from '../../nature/types';
import { recordOf } from './SkyDance';
import { turnToward, type Act, type Stage } from './Stage';

/** The bull keeps this far from anyone, and lets them know when they are nearer. */
const POLITE = 24;

/** First light at the bog in the last week of September: a cow at the water's edge, and the bull coming to her. */
export class MooseRut implements Act {
  readonly group = new THREE.Group();
  private bull: Animal | null = null;
  private cow: Animal | null = null;
  private readonly b = { x: 0, z: 0, yaw: 0, speed: 0, t: 0, state: 'come' as 'come' | 'stop' | 'near' | 'stare' };
  private readonly c = { x: 0, z: 0, yaw: 0, t: 0 };
  private readonly goal = new THREE.Vector2();
  private grunt = 3;
  private moan = 5;
  private readonly head = new THREE.Vector3();

  prepare(): void {
    this.bull ??= createAnimal(recordOf('moose'), { season: 'autumn', seed: 0.2 });
    // Her winter look is the one without antlers.
    this.cow ??= createAnimal(recordOf('moose'), { season: 'winter', seed: 0.7 });
    this.bull.object.rotation.order = this.cow.object.rotation.order = 'YXZ';
    this.cow.object.scale.setScalar(0.9);
    this.group.add(this.bull.object, this.cow.object);
  }

  begin(stage: Stage): void {
    const bog = stage.land.place('bog');
    const pool = stage.land.waters.find((w) => w.id === 'bog_pool')!;
    // She stands at the edge of the pool, across a corner of it from the player; he comes out of the spruces to one side.
    const a = Math.atan2(stage.eye.z - bog.z, stage.eye.x - bog.x);
    const edge = a + 1.15;
    this.c.x = pool.x + Math.cos(edge) * (pool.rx + 2.5);
    this.c.z = pool.z + Math.sin(edge) * (pool.rz + 2.5);
    this.c.yaw = Math.atan2(-Math.cos(edge), -Math.sin(edge)) + 0.7;
    this.b.x = pool.x + Math.cos(edge - 1.75) * (pool.rx + 13);
    this.b.z = pool.z + Math.sin(edge - 1.75) * (pool.rz + 13);
    this.b.yaw = Math.atan2(this.c.x - this.b.x, this.c.z - this.b.z);
    this.b.state = 'come';
    this.b.t = 0;
    this.b.speed = 0;
    this.grunt = 2.5;
    this.moan = 0.5;
  }

  update(stage: Stage, strength: number): void {
    const { bull, cow, b, c, goal } = this;
    if (!bull || !cow) return;
    const { dt, time } = stage;
    b.t += dt;
    const gap = Math.hypot(c.x - b.x, c.z - b.z);
    const near = Math.hypot(stage.eye.x - b.x, stage.eye.z - b.z);
    if (near < POLITE && b.state !== 'stare') Object.assign(b, { state: 'stare', t: 0 });
    else if (b.state === 'stare' && near > POLITE + 5) Object.assign(b, { state: 'come', t: 0 });
    else if (b.state === 'come' && gap < 7) Object.assign(b, { state: 'near', t: 0 });
    // He stops to listen, swings his head, and comes on.
    else if (b.state === 'come' && b.t > 7 + Math.sin(time) * 2) Object.assign(b, { state: 'stop', t: 0 });
    else if (b.state === 'stop' && b.t > 4) Object.assign(b, { state: 'come', t: 0 });

    let walking = b.state === 'come' ? 0.95 : 0;
    if (b.state === 'near' && gap < 5.2) walking = 0;
    b.speed += (walking - b.speed) * Math.min(1, dt * 1.6);
    if (b.state === 'stare') goal.set(stage.eye.x, stage.eye.z);
    else {
      // Round the open water, not through it.
      const pool = stage.land.waters.find((w) => w.id === 'bog_pool')!;
      const on = Math.atan2(b.z - pool.z, b.x - pool.x);
      const to = Math.atan2(c.z - pool.z, c.x - pool.x);
      const next = turnToward(on, to, 0.35);
      goal.set(gap < 12 ? c.x : pool.x + Math.cos(next) * (pool.rx + 4), gap < 12 ? c.z : pool.z + Math.sin(next) * (pool.rz + 4));
    }
    b.yaw = turnToward(b.yaw, Math.atan2(goal.x - b.x, goal.y - b.z), dt * 0.7);
    b.x += Math.sin(b.yaw) * b.speed * dt;
    b.z += Math.cos(b.yaw) * b.speed * dt;

    this.stand(stage, bull, b.x, b.z, b.yaw, 1);
    bull.animate(b.speed > 0.15 ? 'walk' : b.state === 'stare' ? 'alert' : 'idle', time, dt, b.speed);
    c.t += dt;
    // She watches him come, then goes back to pretending not to.
    if (gap < 30 && Math.sin(time * 0.17) > -0.2) c.yaw = turnToward(c.yaw, Math.atan2(b.x - c.x, b.z - c.z), dt * 0.35);
    this.stand(stage, cow, c.x, c.z, c.yaw, 0.9);
    cow.animate(gap < 22 || this.moan > 9 ? 'alert' : 'forage', time, dt, 0);

    bull.object.visible = cow.object.visible = strength > 0.02;
    this.head.set(b.x + Math.sin(b.yaw) * 1.1, bull.object.position.y + 1.9, b.z + Math.cos(b.yaw) * 1.1);
    this.grunt -= dt;
    if (this.grunt <= 0) {
      stage.sound('bullGrunt', this.head.x, this.head.y, this.head.z, 1);
      this.grunt = b.state === 'stare' ? 9 : 2.2 + Math.random() * 3.4;
    }
    this.moan -= dt;
    if (this.moan <= 0) {
      stage.sound('cowMoan', c.x, cow.object.position.y + 1.8, c.z, 0.95);
      this.moan = 12 + Math.random() * 9;
    }
  }

  private stand(stage: Stage, a: Animal, x: number, z: number, yaw: number, scale: number): void {
    const l = 0.95 * scale;
    const fore = stage.heightAt(x + Math.sin(yaw) * l, z + Math.cos(yaw) * l);
    const hind = stage.heightAt(x - Math.sin(yaw) * l, z - Math.cos(yaw) * l);
    a.object.position.set(x, Math.min(fore, hind) * 0.5 + Math.max(fore, hind) * 0.5 - 0.05, z);
    a.object.rotation.set(-Math.atan2(fore - hind, l * 2), yaw, 0);
  }

  end(): void {
    if (this.bull) this.bull.object.visible = false;
    if (this.cow) this.cow.object.visible = false;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.head);
    return true;
  }

  observables(out: Observable[]): void {
    const { b, c, bull, cow } = this;
    if (!bull?.object.visible || !cow) return;
    const notice = b.state === 'stare' ? 0.6 : 0;
    out.push(
      { kind: 'fauna', id: 'moose', x: b.x, y: bull.object.position.y + 1.4, z: b.z, radius: 1.2, state: 'in rut, grunting', individual: 9301, awareness: notice, facing: { x: Math.sin(b.yaw), z: Math.cos(b.yaw) } },
      { kind: 'fauna', id: 'moose', x: c.x, y: cow.object.position.y + 1.25, z: c.z, radius: 1.1, state: 'calling', individual: 9302, awareness: 0, facing: { x: Math.sin(c.yaw), z: Math.cos(c.yaw) } },
    );
  }
}
