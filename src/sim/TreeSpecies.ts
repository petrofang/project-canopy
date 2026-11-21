import treeData from '../data/trees.json';
import type { FloraSpecies } from './Types';

/** Raw record from trees.json. `form` and `look` are consumed by the renderer. */
export type TreeRecord = (typeof treeData.trees)[number];

export const TREE_RECORDS: readonly TreeRecord[] = treeData.trees;

/** Sunlight a seedling needs, from its shade tolerance. */
const SUN_BY_TOLERANCE: Record<string, [number, number]> = {
  'very tolerant': [0.15, 1],
  tolerant: [0.25, 1],
  intermediate: [0.4, 1],
  intolerant: [0.6, 1],
};

/** Shade and stream cooling the planted alder delivers at maturity; trees scale relative to it. */
const ALDER_COOLING_C = 2.5;

export function treeFlora(r: TreeRecord): FloraSpecies {
  return {
    id: r.id,
    name: r.name,
    latin: r.latin,
    form: 'tree',
    terrains: ['bank', 'meadow'],
    ph: r.soilPh as [number, number],
    moisture: r.moistureRange as [number, number],
    sunlight: SUN_BY_TOLERANCE[r.shadeTolerance] ?? [0.3, 1],
    // Trees do not flower in a way that hosts this game's fauna.
    bloomDays: Number.POSITIVE_INFINITY,
    cover: 0.3,
    cost: r.ecology.cost,
    effects: {
      shadeSunlight: r.ecology.shade,
      streamCoolingC: r.ecology.coolingC,
      turbidityFilter: 0.03,
    },
    description: `${r.habit} ${r.indicates}`,
    tree: {
      type: r.type as 'conifer' | 'broadleaf',
      evergreen: r.evergreen,
      matureDays: r.growthDays,
      litterPh: r.ecology.litterPh,
      litterRate: 0.012,
      shadeTolerance: r.shadeTolerance,
      matureHeightM: r.matureHeightM,
      maxAgeYears: r.maxAgeYears,
      growthRate: r.growthRate,
      siteText: r.siteText,
      indicates: r.indicates,
      succession: r.succession,
      habit: r.habit,
      leaf: r.leaf,
      bark: r.bark,
      litterEffect: r.litterEffect,
      history: r.history,
      source: r.source,
      verified: r.verified,
    },
  };
}

export const TREE_FLORA: readonly FloraSpecies[] = TREE_RECORDS.map(treeFlora);

/** Stream-cooling weight relative to one mature alder. */
export function coolingWeight(sp: FloraSpecies): number {
  return (sp.effects.streamCoolingC ?? 0) / ALDER_COOLING_C;
}
