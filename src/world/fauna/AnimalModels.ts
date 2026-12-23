import * as THREE from 'three/webgpu';
import type { FaunaRecord } from '../../nature/types';
import type { Season } from '../../sim/Types';
import { animalMaterials } from './models/AnimalMaterial';
import { CLINGERS } from './models/clingers';
import { COLD_AND_SMALL } from './models/coldAndSmall';
import { COMMON_BIRDS } from './models/commonBirds';
import { HERPS } from './models/herps';
import { INVERTEBRATES } from './models/invertebrates';
import { LARGE_BIRDS } from './models/largeBirds';
import { MAMMALS } from './models/mammals';
import type { BuiltModel } from './models/MeshKit';
import { OWLS } from './models/owls';
import { POSES, Rig, type AnimalModel, type AnimState, type Pose } from './models/Rig';
import { SOARERS } from './models/soarers';
import { SONGBIRDS } from './models/songbirds';
import { WATERFOWL } from './models/waterfowl';

export type { Pose } from './models/Rig';

const MODELS: Record<string, AnimalModel> = { ...SONGBIRDS, ...LARGE_BIRDS, ...MAMMALS, ...HERPS, ...INVERTEBRATES, ...COMMON_BIRDS, ...CLINGERS, ...SOARERS, ...OWLS, ...WATERFOWL, ...COLD_AND_SMALL };

/** Stand-ins, so an unlisted species still appears as something of the right kind. */
const FALLBACK: Record<FaunaRecord['group'], string> = {
  bird: 'veery',
  mammal: 'american_mink',
  amphibian: 'wood_frog',
  reptile: 'garter_snake',
  fish: 'blacknose_dace',
  insect: 'mourning_cloak',
  other_invertebrate: 'garden_orbweaver',
};

const modelFor = (record: FaunaRecord): [string, AnimalModel] => {
  const id = MODELS[record.id] ? record.id : FALLBACK[record.group];
  return [id, MODELS[id] ?? SONGBIRDS.veery];
};

/** False when a species would only appear as a stand-in of the right kind. */
export const hasOwnModel = (record: FaunaRecord): boolean => record.id in MODELS;

/** Geometry is built once per species and seasonal look and shared by every individual. */
const built = new Map<string, BuiltModel>();

function modelGeometry(record: FaunaRecord, season: Season, seed: number): BuiltModel {
  const [id, model] = modelFor(record);
  const variant = model.variant?.(season, seed) ?? '';
  const key = `${id}:${variant}:${record.lengthCm}`;
  let m = built.get(key);
  if (!m) {
    m = model.build(record.lengthCm, variant);
    built.set(key, m);
  }
  return m;
}

/** Builds a species' geometry ahead of need, so its first appearance costs nothing. */
export function prepareAnimal(record: FaunaRecord, season: Season): void {
  for (const seed of modelFor(record)[1].variant ? [0, 0.15] : [0]) modelGeometry(record, season, seed);
}

/** Frees the shared geometry of every species; call only when no animals remain. */
export function disposeAnimalGeometry(): void {
  for (const m of built.values()) {
    m.geometry.dispose();
    m.glass?.dispose();
  }
  built.clear();
}

export interface Animal {
  /** Origin at the feet (at the waterline while swimming), facing +Z, true size in metres. */
  object: THREE.Group;
  animate(pose: Pose, time: number, dt: number, speed: number): void;
  dispose(): void;
  triangles: number;
  meshes: number;
  /** Largest dimension of the body (m), wings and legs included. */
  size: number;
  /** Where the eyes are, near enough, for eyeshine; null for creatures without a jointed head. */
  head: THREE.Object3D | null;
}

export interface AnimalOptions {
  /** Decides coats and antlers for species that change through the year. */
  season?: Season;
  /** Desynchronises gestures between individuals, and tells bucks from does. */
  seed?: number;
}

const GLOW = new THREE.SphereGeometry(1, 8, 6);

export function createAnimal(record: FaunaRecord, options: AnimalOptions = {}): Animal {
  const model = modelFor(record)[1];
  const geometry = modelGeometry(record, options.season ?? 'summer', options.seed ?? 0);
  const mats = animalMaterials();
  const rig = new Rig(geometry);
  const object = new THREE.Group();
  object.name = record.id;
  object.add(rig.bones[0]);
  const reach = new THREE.Sphere(geometry.geometry.boundingSphere!.center.clone(), geometry.size * 0.95);

  const addSkin = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.SkinnedMesh(g, m);
    mesh.bind(rig.skeleton, new THREE.Matrix4());
    // Generous fixed bounds: recomputing them from the bones every frame would cost more than it saves.
    mesh.boundingSphere = reach;
    mesh.castShadow = record.lengthCm >= 12 && m === mats.body;
    mesh.receiveShadow = m === mats.body;
    object.add(mesh);
  };
  addSkin(geometry.geometry, mats.body);
  if (geometry.glass) addSkin(geometry.glass, mats.glass);

  let lantern: THREE.Mesh | null = null;
  if (model.lantern) {
    lantern = new THREE.Mesh(GLOW, mats.glow);
    const [x, y, z] = model.lantern;
    lantern.position.set(x * rig.unit, y * rig.unit, z * rig.unit);
    object.add(lantern);
  }

  const seed = options.seed ?? 0;
  const state: AnimState = {
    time: 0,
    dt: 0,
    speed: 0,
    phase: seed % 1,
    w: Object.fromEntries(POSES.map((p) => [p, 0])) as Record<Pose, number>,
    seed: seed % 97,
  };
  let started = false;

  return {
    object,
    triangles: geometry.triangles,
    meshes: object.children.filter((c) => c instanceof THREE.Mesh).length,
    size: geometry.size,
    head: rig.bone('head'),
    animate(pose, time, dt, speed) {
      const k = started ? 1 - Math.exp(-dt * (model.blend ?? 7)) : 1;
      started = true;
      for (const p of POSES) state.w[p] += ((p === pose ? 1 : 0) - state.w[p]) * k;
      state.time = time;
      state.dt = dt;
      state.speed = speed;
      const run = state.w.run;
      state.phase += (speed * dt) / (rig.unit * model.stride * (1 + run * 1.2));
      model.animate(rig, state);
      if (lantern) {
        // A slow rising flash every few seconds, as the male draws his J.
        const f = (time / 5.8 + state.seed * 0.37) % 1;
        const flash = pose === 'fly' || pose === 'sing' ? Math.max(0, Math.sin((Math.min(f, 0.14) / 0.14) * Math.PI)) : 0;
        lantern.visible = flash > 0.02;
        lantern.scale.setScalar(Math.max(1e-4, flash * rig.unit * 1.6));
      }
    },
    dispose() {
      object.removeFromParent();
      rig.skeleton.dispose();
    },
  };
}
