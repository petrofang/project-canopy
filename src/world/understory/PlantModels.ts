import type * as THREE from 'three/webgpu';
import type { FloraRecord } from '../../nature/types';
import { CRYPTOGAMS, CRYPTOGAM_FORMS } from './Cryptogams';
import { FERNS, genericFern } from './Ferns';
import { HERBS, genericHerb } from './Herbs';
import type { Stage } from './Placement';
import { plant, type Builder } from './Plant';
import { SHRUBS, genericShrub } from './Shrubs';
import { Sketch, type Detail } from './Sketch';

export type { Detail, Stage };

const PORTRAITS: Record<string, Builder> = { ...SHRUBS, ...HERBS, ...FERNS, ...CRYPTOGAMS };

function builderFor(r: FloraRecord): Builder {
  const own = PORTRAITS[r.id];
  if (own) return own;
  if (r.group === 'moss' || r.group === 'lichen' || r.group === 'fungus') return CRYPTOGAM_FORMS[r.form] ?? CRYPTOGAM_FORMS.carpet;
  if (r.group === 'shrub' || r.form === 'shrub_low' || r.form === 'shrub_tall') return genericShrub;
  if (r.group === 'fern' || r.form === 'fern_vase' || r.form === 'fern_carpet') return genericFern;
  if (r.form === 'cotton_tuft') return HERBS.cotton_grass;
  if (r.form === 'sedge_clump' || r.group === 'graminoid') return HERBS.bigelows_sedge;
  if (r.form === 'pitcher') return HERBS.pitcher_plant;
  return genericHerb;
}

function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * One plant (or natural clump of a small one) in metres, standing on y = 0, vertex-coloured.
 *
 * Species that live on bark face +Z, with the trunk behind them. Hanging lichens grow up from the
 * point of attachment; turn them over to hang.
 */
export function buildPlant(record: FloraRecord, detail: Detail, stage: Stage): THREE.BufferGeometry {
  const sketch = new Sketch(detail, seedOf(record.id));
  builderFor(record)(plant(sketch, record, stage));
  const flat = record.group === 'lichen' || record.form === 'bracket' || record.form === 'crust';
  return sketch.finish(flat ? 0.12 : record.group === 'moss' ? 0.3 : 0.45);
}

export const triangleCount = (g: THREE.BufferGeometry) => (g.index?.count ?? 0) / 3;
