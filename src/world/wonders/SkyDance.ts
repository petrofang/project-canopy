import * as THREE from 'three/webgpu';
import { FAUNA_RECORDS } from '../../nature/Expedition';
import type { Observable } from '../../nature/types';
import type { Sounding } from '../../sound/WonderSound';
import { createAnimal, type Animal } from '../fauna/AnimalModels';
import type { Pose } from '../fauna/models/Rig';
import { dice, turnToward, type Act, type Stage } from './Stage';

export const recordOf = (id: string) => FAUNA_RECORDS.find((r) => r.id === id)!;

/** Seconds buzzing on the ground between flights; a real bird gives it a few minutes. */
const GROUND = 15;
const CLIMB = 36;
const FALL = 11.5;
const TOP = 64;

type State = 'ground' | 'climb' | 'fall' | 'glide';

/** A male woodcock over the old field at dusk: buzz, spiral, twitter, and the tumbling song that brings him down. */
export class SkyDance implements Act {
  readonly group = new THREE.Group();
  private bird: Animal | null = null;
  private readonly at = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly before = new THREE.Vector3();
  private readonly rival = { x: 0, z: 0, wait: 2 };
  private state: State = 'ground';
  private t = 0;
  private angle = 0;
  private yaw = 0;
  private bank = 0;
  private radius = 0;
  private wait = 1;
  private sound: Sounding | null = null;
  private flights = 0;

  prepare(): void {
    this.bird ??= createAnimal(recordOf('american_woodcock'), { season: 'spring', seed: 0.31 });
    this.bird.object.rotation.order = 'YXZ';
    this.group.add(this.bird.object);
  }

  begin(stage: Stage): void {
    const farm = stage.land.place('farm');
    const roll = dice(stage.day + 11);
    let best = -Infinity;
    // Short grass, well clear of trees, near enough to watch and too far to frighten.
    for (let i = 0; i < 40; i++) {
      const a = roll() * Math.PI * 2;
      const r = Math.sqrt(roll()) * 62;
      const x = farm.x + Math.cos(a) * r;
      const z = farm.z + Math.sin(a) * r;
      if (stage.land.habitatAt(x, z) !== 'old_field') continue;
      const crowd = stage.treesNear(x, z, 16).length;
      const away = Math.hypot(x - stage.eye.x, z - stage.eye.z);
      const score = -crowd * 6 - Math.abs(away - 17) * 0.5 - (away < 11 ? 30 : 0);
      if (score > best) {
        best = score;
        this.spot.set(x, 0, z);
      }
    }
    this.spot.y = stage.heightAt(this.spot.x, this.spot.z);
    this.rival.x = farm.x * 2 - this.spot.x + 20;
    this.rival.z = farm.z * 2 - this.spot.z - 15;
    this.at.copy(this.spot);
    this.enter('ground');
    this.t = 5;
    this.flights = 0;
  }

  private enter(state: State): void {
    this.state = state;
    this.t = 0;
    this.sound = null;
    this.wait = 0.4;
  }

  update(stage: Stage, strength: number): void {
    const { dt } = stage;
    const { at, spot, bird } = this;
    if (!bird) return;
    this.t += dt;
    this.before.copy(at);
    let pose: Pose = 'fly';
    if (this.state === 'ground') {
      pose = 'idle';
      at.copy(spot);
      this.wait -= dt;
      if (this.wait <= 0) {
        // He turns on the spot between buzzes, so one is loud and the next seems far away.
        this.yaw += 1.1 + Math.sin(this.t * 7) * 0.8;
        stage.sound('peent', at.x, at.y + 0.2, at.z, 0.55 + 0.45 * Math.max(0, Math.sin(this.yaw)));
        this.wait = 2.6 + Math.sin(this.t * 3.1) * 0.5;
      }
      const scared = stage.eye.distanceTo(at) < 6;
      if ((this.t > GROUND || scared) && strength > 0.25) {
        this.angle = Math.atan2(at.z - stage.eye.z, at.x - stage.eye.x) - Math.PI / 2;
        this.radius = 2;
        this.enter('climb');
        this.flights++;
      }
    } else if (this.state === 'climb') {
      const u = Math.min(1, this.t / CLIMB);
      this.radius = 3 + 18 * u;
      this.angle += (dt * 9.5) / (this.radius + 3);
      // Away low over the grass, then round and up.
      const rise = u < 0.06 ? u * 26 : 1.56 + (TOP - 1.56) * ((u - 0.06) / 0.94) ** 1.12;
      const lead = Math.min(1, this.t / 4);
      at.set(spot.x + Math.cos(this.angle) * this.radius * lead, spot.y + rise, spot.z + Math.sin(this.angle) * this.radius * lead);
      this.wait -= dt;
      if (this.wait <= 0) {
        this.sound = stage.sound('twitter', at.x, at.y, at.z, 0.55 + 0.45 * u);
        this.wait = (this.sound?.length ?? 3.9) - 0.08;
      }
      if (u >= 1) this.enter('fall');
    } else if (this.state === 'fall') {
      const u = Math.min(1, this.t / FALL);
      // Side-slipping like a dropped leaf, each swing shorter than the last.
      const swing = Math.sin(this.t * 3.4) * 9 * (1 - u * 0.7);
      const hold = 1 - u;
      const a = this.angle + 0.5 * u;
      const r = this.radius * hold ** 0.8 + 2;
      at.set(spot.x + Math.cos(a) * r - Math.sin(a) * swing, spot.y + 5 + (TOP - 5) * hold ** 1.15, spot.z + Math.sin(a) * r + Math.cos(a) * swing);
      this.wait -= dt;
      if (this.wait <= 0 && u < 0.86) {
        this.sound = stage.sound('tumble', at.x, at.y, at.z, 1);
        this.wait = (this.sound?.length ?? 3.6) - 0.1;
      }
      if (u >= 1) this.enter('glide');
    } else {
      // The last of it is silent, and he lands where he began.
      at.lerp(spot, 1 - Math.exp(-dt * 2.3));
      if (at.distanceTo(spot) < 0.12 || this.t > 4) this.enter('ground');
    }
    if (this.sound) Object.assign(this.sound, { x: at.x, y: at.y, z: at.z });

    const vx = at.x - this.before.x;
    const vz = at.z - this.before.z;
    const speed = dt > 0 ? this.before.distanceTo(at) / dt : 0;
    let pitch = 0;
    if (this.state !== 'ground' && speed > 0.5) {
      const heading = Math.atan2(vx, vz);
      const was = this.yaw;
      this.yaw = turnToward(this.yaw, heading, dt * 7);
      const rate = Math.atan2(Math.sin(this.yaw - was), Math.cos(this.yaw - was)) / Math.max(dt, 1e-3);
      this.bank += (Math.max(-0.9, Math.min(0.9, -rate * 0.55)) - this.bank) * Math.min(1, dt * 5);
      pitch = -Math.atan2(at.y - this.before.y, Math.hypot(vx, vz)) * 0.6;
    } else this.bank *= 0.9;
    bird.object.position.copy(at);
    bird.object.rotation.set(pitch, this.yaw, this.bank);
    bird.object.visible = true;
    bird.animate(pose, stage.time, dt, pose === 'fly' ? speed : 0);

    this.rival.wait -= dt;
    if (this.rival.wait <= 0) {
      this.rival.wait = 3.4 + Math.sin(stage.time) * 1.4;
      stage.sound('peent', this.rival.x, spot.y, this.rival.z, 0.5);
    }
  }

  end(): void {
    this.sound = null;
    if (this.bird) this.bird.object.visible = false;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.at);
    return this.flights > 0 && this.state !== 'ground';
  }

  observables(out: Observable[]): void {
    if (this.bird?.object.visible) out.push({ kind: 'fauna', id: 'american_woodcock', x: this.at.x, y: this.at.y + 0.12, z: this.at.z, radius: 0.16, state: this.state === 'ground' ? 'calling' : 'sky dancing' });
  }
}
