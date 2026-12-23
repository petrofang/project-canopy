import * as THREE from 'three/webgpu';
import type { Season } from '../../../sim/Types';
import type { BuiltModel } from './MeshKit';

export const POSES = ['idle', 'walk', 'run', 'fly', 'perch', 'forage', 'alert', 'swim', 'sing'] as const;
export type Pose = (typeof POSES)[number];

export interface AnimState {
  time: number;
  dt: number;
  /** Ground or air speed (m/s). */
  speed: number;
  /** Stride (or stroke) count; advances with distance so feet do not skate. */
  phase: number;
  /** Smoothed pose weights, summing to 1. */
  w: Record<Pose, number>;
  /** Per-individual offset so neighbours never move in unison. */
  seed: number;
}

export type Animator = (rig: Rig, s: AnimState) => void;

/** A species: geometry and motion. */
export interface AnimalModel {
  build(lengthCm: number, variant: string): BuiltModel;
  animate: Animator;
  /** Distance covered per walking stride, in body lengths. */
  stride: number;
  /** How fast poses blend (1/s). */
  blend?: number;
  /** Seasonal coat or antlers, for species whose looks change through the year. */
  variant?: (season: Season, seed: number) => string;
  /** Position (body lengths) of a light organ. */
  lantern?: [number, number, number];
}

const e = new THREE.Euler();
const q = new THREE.Quaternion();

/** Live bones of one animal, driven as offsets from the rest pose. */
export class Rig {
  readonly bones: THREE.Bone[];
  readonly skeleton: THREE.Skeleton;
  /** Metres per modelling unit. */
  readonly unit: number;
  private readonly index = new Map<string, number>();
  private readonly restP: THREE.Vector3[] = [];
  private readonly restQ: THREE.Quaternion[] = [];

  constructor(model: BuiltModel) {
    this.unit = model.unit;
    const s = new THREE.Vector3();
    this.bones = model.bones.map((def, i) => {
      const b = new THREE.Bone();
      const local = def.parent < 0 ? def.world.clone() : model.inverses[def.parent].clone().multiply(def.world);
      const p = new THREE.Vector3();
      const r = new THREE.Quaternion();
      local.decompose(p, r, s);
      this.restP.push(p);
      this.restQ.push(r);
      b.position.copy(p);
      b.quaternion.copy(r);
      this.index.set(def.name, i);
      return b;
    });
    model.bones.forEach((def, i) => {
      if (def.parent >= 0) this.bones[def.parent].add(this.bones[i]);
    });
    this.skeleton = new THREE.Skeleton(this.bones, model.inverses);
  }

  bone(name: string): THREE.Bone | null {
    const i = this.index.get(name);
    return i === undefined ? null : this.bones[i];
  }

  /** Rotates a bone from rest: x = nose down, y = turn left, z = left side up. */
  rot(name: string, x: number, y = 0, z = 0): void {
    const i = this.index.get(name);
    if (i === undefined) return;
    this.bones[i].quaternion.copy(this.restQ[i]).multiply(q.setFromEuler(e.set(x, y, z)));
  }

  /** Shifts a bone from rest, in modelling units. */
  move(name: string, x: number, y: number, z: number): void {
    const i = this.index.get(name);
    if (i === undefined) return;
    const p = this.restP[i];
    this.bones[i].position.set(p.x + x * this.unit, p.y + y * this.unit, p.z + z * this.unit);
  }

  scale(name: string, v: number): void {
    const i = this.index.get(name);
    if (i !== undefined) this.bones[i].scale.setScalar(Math.max(1e-3, v));
  }
}

const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Quick look, long hold: −1 – 1. */
export function glance(time: number, seed: number, period: number): number {
  const t = time / period + seed * 7.31;
  const i = Math.floor(t);
  const f = Math.min(1, (t - i) * period * 5);
  const a = hash(i + seed * 3) * 2 - 1;
  const b = hash(i + 1 + seed * 3) * 2 - 1;
  return a + (b - a) * f * f * (3 - 2 * f);
}

/** Irregular 0 – 1 pulses (pecks, tail flicks), each lasting `duty` of a period. */
export function pulse(time: number, seed: number, period: number, duty: number): number {
  const t = time / period + seed * 5.7;
  const i = Math.floor(t);
  const start = hash(i * 1.7 + seed) * (1 - duty);
  const f = (t - i - start) / duty;
  return f > 0 && f < 1 ? Math.sin(f * Math.PI) : 0;
}

/** One leg through its stride: fore-aft swing (−1 back – 1 forward) and how far it is lifted (0 – 1). */
export function gait(phase: number, stance: number): [number, number] {
  const p = phase - Math.floor(phase);
  if (p < stance) return [1 - (2 * p) / stance, 0];
  const f = (p - stance) / (1 - stance);
  return [-1 + 2 * f * f * (3 - 2 * f), Math.sin(f * Math.PI)];
}
