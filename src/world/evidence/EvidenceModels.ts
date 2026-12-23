import type * as THREE from 'three/webgpu';
import type { EvidenceId } from '../../nature/types';
import { rng } from '../trees/TreeGrower';
import type { Builder, Focus } from './EvidenceParts';
import { FARM } from './FarmEvidence';
import { LOGGING } from './LoggingEvidence';
import { NATURE } from './NatureEvidence';
import { GLACIAL } from './StoneEvidence';
import { Sculpt, type CoverSampler, type Ground } from './Sculpt';

export { applyEvidenceSeason } from './Sculpt';

const BUILDERS: Record<EvidenceId, Builder> = { ...FARM, ...LOGGING, ...NATURE, ...GLACIAL };

/** Marks on a single trunk that face one way, and cannot be seen from behind it. */
const ONE_SIDED = new Set<EvidenceId>(['bear_claw_marks', 'fire_scar', 'frost_crack']);

export interface EvidenceModel {
  /** Base at the origin, +Y up, true metres. One mesh per surface; geometry is its own, materials are shared. */
  object: THREE.Object3D;
  /** Centre and radius of the telling feature, relative to the object's origin. */
  focus: { x: number; y: number; z: number; radius: number };
  /** Horizontal unit direction from the clue toward the best viewpoint. */
  viewFrom: { x: number; z: number };
  /** Living things on it, in the same frame. */
  also: NonNullable<Focus['also']>;
}

/**
 * Builds one piece of landscape evidence. `groundAt` is the ground height at an offset from the object's origin,
 * relative to it, so long pieces drape over slopes. It is sampled only while building. Because slopes steer some
 * pieces (a fire scar faces uphill, tracks run downhill), place the object without rotating it afterwards, or
 * rotate `groundAt` to match. `cover` says what the land wears at an offset, so that earthworks match it.
 */
export function buildEvidence(id: EvidenceId, seed: number, groundAt: Ground, cover?: CoverSampler): EvidenceModel {
  let salt = 0;
  for (const ch of id) salt = (Math.imul(salt, 31) + ch.charCodeAt(0)) | 0;
  const sculpt = new Sculpt(Math.floor(rng((seed ^ salt) >>> 0)() * 4294967296), groundAt);
  const { from, also, ...focus } = BUILDERS[id](sculpt);
  const object = sculpt.build(id, cover);
  object.userData.evidence = id;
  object.userData.oneSided = ONE_SIDED.has(id);
  return { object, focus, viewFrom: { x: from?.[0] ?? 0, z: from?.[1] ?? 1 }, also: also ?? [] };
}
