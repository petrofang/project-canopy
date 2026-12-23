/**
 * Where every forest tree stands: species mixes for each natural community, shifted by elevation and
 * aspect, planted on a jittered grid so stands look natural and always come out the same.
 */
import { LAND_HALF, type Land } from './Land';
import { fbm, lerp, rnd, smoothstep } from './noise';
import type { HabitatId } from './types';

export interface PlannedTree {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Size relative to a mature tree of the species. */
  scale: number;
  seed: number;
}

export interface Clearing {
  x: number;
  z: number;
  radius: number;
}

interface Stand {
  /** Chance that a grid site carries a tree. */
  density: number;
  scale: [number, number];
  mix: Record<string, number>;
}

/**
 * Relative abundance of canopy species. Chestnut and elm stand as they did before blight and Dutch elm
 * disease: this is the forest as it was, and could be again.
 */
export const STANDS: Record<HabitatId, Stand | null> = {
  stream: null,
  meadow: null,
  alpine: null,
  hardwood: { density: 0.9, scale: [0.72, 1.12], mix: { sugar_maple: 3, american_beech: 3, yellow_birch: 2, american_chestnut: 1.1, northern_red_oak: 0.9, eastern_hemlock: 0.7, paper_birch: 0.6, eastern_white_pine: 0.4, white_oak: 0.2 } },
  rich_cove: { density: 0.82, scale: [0.95, 1.2], mix: { sugar_maple: 7, american_elm: 1.4, yellow_birch: 1, american_beech: 0.6 } },
  hemlock_ravine: { density: 0.95, scale: [0.8, 1.2], mix: { eastern_hemlock: 9, yellow_birch: 1.8, red_spruce: 0.5, american_beech: 0.3 } },
  oak_ridge: { density: 0.68, scale: [0.5, 0.85], mix: { northern_red_oak: 4, white_oak: 2, american_chestnut: 2, eastern_white_pine: 1.8, paper_birch: 0.4 } },
  spruce_fir: { density: 0.97, scale: [0.5, 0.9], mix: { red_spruce: 4, balsam_fir: 4, paper_birch: 0.9, yellow_birch: 0.2 } },
  krummholz: { density: 0.8, scale: [0.07, 0.2], mix: { balsam_fir: 3, black_spruce: 2.5 } },
  bog: { density: 0.42, scale: [0.22, 0.6], mix: { black_spruce: 4, tamarack: 3 } },
  old_field: { density: 0.08, scale: [0.25, 0.7], mix: { eastern_white_pine: 4, paper_birch: 1, sugar_maple: 0.5 } },
  alder_bank: { density: 0.3, scale: [0.7, 1.05], mix: { silver_maple: 3, american_elm: 2, yellow_birch: 1, eastern_hemlock: 0.5 } },
  beaver_pond: { density: 0.05, scale: [0.5, 0.9], mix: { silver_maple: 2, tamarack: 1 } },
  vernal_pool: { density: 0.18, scale: [0.7, 1], mix: { silver_maple: 2, yellow_birch: 1 } },
};

/** Species weights at a site: the community's mix, shifted by elevation (0 low – 1 high) and northness. */
export function siteMix(habitat: HabitatId, elevation: number, north: number): Record<string, number> {
  const stand = STANDS[habitat];
  if (!stand) return {};
  if (habitat !== 'hardwood') return stand.mix;
  const w = { ...stand.mix };
  // Oaks, chestnut and pine keep to low, warm slopes; yellow birch, beech and spruce take over higher up.
  const warm = Math.max(0, 1 - elevation * 1.6) * (1 - 0.6 * Math.max(0, north)) + 0.5 * Math.max(0, -north);
  for (const id of ['northern_red_oak', 'white_oak', 'american_chestnut', 'eastern_white_pine']) w[id] *= 0.25 + 2 * warm;
  w.yellow_birch *= 0.5 + 1.6 * elevation;
  w.american_beech *= 0.8 + 0.5 * Math.max(0, north);
  w.eastern_hemlock *= 1 + Math.max(0, north);
  w.red_spruce = Math.max(0, elevation - 0.55) * 7;
  return w;
}

/** Tree spacing (m): broad hardwood crowns stand apart, spruce and fir crowd, krummholz mats. */
const PASSES: Array<{ cell: number; habitats: HabitatId[] | null; minHeight: number }> = [
  { cell: 10, habitats: null, minHeight: -Infinity },
  { cell: 6.6, habitats: ['spruce_fir'], minHeight: 85 },
  { cell: 4.2, habitats: ['krummholz'], minHeight: 180 },
];
/** The cut-over reach is left bare for the player to restore. */
const REACH_HALF = 99;

export function planForest(land: Land, clearings: readonly Clearing[] = []): PlannedTree[] {
  const trees: PlannedTree[] = [];
  const special = new Set(PASSES.flatMap((p) => p.habitats ?? []));
  PASSES.forEach(({ cell, habitats, minHeight }, pass) => {
    const n = Math.floor((LAND_HALF * 2) / cell);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const seed = i * 57.31 + j * 131.77 + pass * 0.37;
        const x = -LAND_HALF + (i + 0.12 + rnd(seed) * 0.76) * cell;
        const z = -LAND_HALF + (j + 0.12 + rnd(seed + 1) * 0.76) * cell;
        if (Math.abs(x) < REACH_HALF && Math.abs(z) < REACH_HALF) continue;
        // Cheap height test before the full lookup.
        if (minHeight > 0 && land.height(x, z) < minHeight) continue;
        const habitat = land.habitatAt(x, z);
        const stand = STANDS[habitat];
        if (!stand || (habitats ? !habitats.includes(habitat) : special.has(habitat))) continue;
        if (rnd(seed + 2) > stand.density) continue;
        if (clearings.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < c.radius * c.radius)) continue;
        if (land.waterAt(x, z) !== null) continue;
        const e = 1.5;
        const y = land.height(x, z);
        const gx = (land.height(x + e, z) - land.height(x - e, z)) / (2 * e);
        const gz = (land.height(x, z + e) - land.height(x, z - e)) / (2 * e);
        if (Math.hypot(gx, gz) > 1.15) continue;
        // North is −z, so ground that rises toward the south faces north.
        const mix = siteMix(habitat, smoothstep(-10, 105, y), Math.max(-1, Math.min(1, gz * 4)));
        const ids = Object.keys(mix);
        let total = 0;
        const weights = ids.map((id, k) => {
          // Slow noise per species gathers trees into stands.
          const w = mix[id] * Math.exp((fbm(x * 0.014 + k * 13.7, z * 0.014 - k * 5.1) - 0.47) * 5);
          total += w;
          return w;
        });
        let pick = rnd(seed + 3) * total;
        let k = 0;
        while (k < ids.length - 1 && (pick -= weights[k]) > 0) k++;
        trees.push({ id: ids[k], x, y: y - 0.12, z, scale: lerp(stand.scale[0], stand.scale[1], rnd(seed + 4)), seed: Math.floor(seed) });
      }
    }
  });
  return trees;
}

/** Fast lookup of trees near a point. */
export class TreeIndex<T extends { x: number; z: number } = PlannedTree> {
  private readonly cells = new Map<number, T[]>();
  private readonly size = 16;

  constructor(trees: readonly T[]) {
    for (const t of trees) {
      const k = this.key(Math.floor(t.x / this.size), Math.floor(t.z / this.size));
      const c = this.cells.get(k);
      if (c) c.push(t);
      else this.cells.set(k, [t]);
    }
  }

  private key(i: number, j: number): number {
    return (i + 512) * 1024 + j + 512;
  }

  near(x: number, z: number, radius: number): T[] {
    const out: T[] = [];
    const s = this.size;
    for (let j = Math.floor((z - radius) / s); j <= Math.floor((z + radius) / s); j++) {
      for (let i = Math.floor((x - radius) / s); i <= Math.floor((x + radius) / s); i++) {
        for (const t of this.cells.get(this.key(i, j)) ?? []) if ((t.x - x) ** 2 + (t.z - z) ** 2 < radius * radius) out.push(t);
      }
    }
    return out;
  }
}
