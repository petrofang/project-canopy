/**
 * Chooses which of the simulated trees the game can afford to draw. The simulation grows every stem, some
 * hundreds to a hectare over 250 hectares; the player's machine can carry about 20,000. Around the named
 * places, where people stop to count and core trees, every stem over 10 cm is kept. In between, the trees that
 * make up the canopy are kept and most of those hidden under them are left out, so gaps, clumps and crowns
 * stay exactly where they grew.
 */
import { smoothstep } from './noise';
import { REACH_HALF } from './StandSite';
import { STAND_SPECIES } from './StandSpecies';
import type { StandLog, StandResult, StandSnag, StandTree } from './StandSim';
import type { Land, PlaceId } from './Land';

/** Trunk diameter (cm) below which a stem counts as a sapling and is only sampled. */
export const SAPLING_DBH = 8;

/** Radius (m) around each place within which stands are complete. */
const COMPLETE: Partial<Record<PlaceId, number>> = {
  ravine: 34, farm: 60, sugarbush: 36, blowdown: 38, cove: 28, erratic: 36, ridge: 34, spruce: 22, falls: 10, vernal: 10, talus: 10, beaver: 50,
};
const FADE = 85;
const STUNTED = new Set(['black_spruce', 'tamarack', 'balsam_fir']);

export interface SampledStand {
  trees: Array<StandTree & { sapling: boolean }>;
  snags: StandSnag[];
  logs: StandLog[];
}

/** 1 where every tree is kept, 0 in the wider forest. */
export function detailAt(land: Land, x: number, z: number): number {
  let best = 0;
  for (const p of land.places) {
    const r = COMPLETE[p.id];
    if (r) best = Math.max(best, 1 - smoothstep(r, r + FADE, Math.hypot(x - p.x, z - p.z)));
  }
  return best * best;
}

/** Repeatable 0 – 1 lot for a tree, from where it stands. */
function lottery(x: number, z: number, salt: number): number {
  let h = Math.imul(Math.round(x * 50) ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(Math.round(z * 50) + salt * 7919, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * Half-width (m) of a mature crown as the game draws it (form.crownWidth in trees.json, else estimated).
 * Drawn crowns are broader than crowns squeezed in a real stand, so fewer of them close the canopy.
 */
export const DRAWN_CROWN: Record<string, number> = {
  sugar_maple: 7.5, american_beech: 8, yellow_birch: 6.5, paper_birch: 5, northern_red_oak: 9, white_oak: 11, american_chestnut: 10, american_elm: 10.5,
  eastern_hemlock: 5, eastern_white_pine: 6, red_spruce: 3.25, balsam_fir: 2.5, black_spruce: 1.6, tamarack: 3, silver_maple: 9,
};
/** Spruce and fir stand too thick to draw them all, even the canopy. */
const CROWDED = new Set(['red_spruce', 'balsam_fir', 'black_spruce']);

const PROBES: Array<[number, number]> = [[0, 0]];
for (let k = 0; k < 6; k++) PROBES.push([0.5 * Math.cos(k * 1.047), 0.5 * Math.sin(k * 1.047)], [0.88 * Math.cos(k * 1.047 + 0.52), 0.88 * Math.sin(k * 1.047 + 0.52)]);

/**
 * Picks the trees that make up the canopy: from the tallest down, each one that still shows between those
 * already picked. `spread` scales the crowns, and so how few are needed.
 */
function canopyTrees(trees: readonly StandTree[], tallestFirst: readonly number[], spread: number): Set<number> {
  const cell = 12;
  const cells = new Map<number, number[]>();
  const picked = new Set<number>();
  const radius = (t: StandTree) => {
    const { id, matureHeight } = STAND_SPECIES[t.species];
    return Math.min(cell, (DRAWN_CROWN[id] * t.height * spread * (CROWDED.has(id) ? 1.75 : 1)) / matureHeight);
  };
  const key = (x: number, z: number) => (Math.floor(x / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
  for (const i of tallestFirst) {
    const t = trees[i];
    const r = radius(t);
    let open = 0;
    for (const [px, pz] of PROBES) {
      const x = t.x + px * r;
      const z = t.z + pz * r;
      let covered = false;
      for (let k = 0; k < 9 && !covered; k++) {
        const near = cells.get(key(x + ((k % 3) - 1) * cell, z + (Math.floor(k / 3) - 1) * cell));
        covered = near?.some((o) => (trees[o].x - x) ** 2 + (trees[o].z - z) ** 2 < radius(trees[o]) ** 2) ?? false;
      }
      if (!covered) open++;
    }
    // An uneven standard keeps the pattern as irregular as the stand it came from.
    if (open / PROBES.length < 0.35 + 0.6 * lottery(t.x, t.z, 4)) continue;
    picked.add(i);
    const k = key(t.x, t.z);
    const c = cells.get(k);
    if (c) c.push(i);
    else cells.set(k, [i]);
  }
  return picked;
}

export function sampleStand(stand: StandResult, land: Land, budget: number): SampledStand {
  const { trees } = stand;
  const detail = Float32Array.from(trees, (t) => detailAt(land, t.x, t.z));
  const stunted = Uint8Array.from(trees, (t) => {
    const h = land.habitatAt(t.x, t.z);
    return (h === 'krummholz' && t.height < 6) || (h === 'bog' && STUNTED.has(STAND_SPECIES[t.species].id)) ? 1 : 0;
  });
  const tallestFirst = trees.flatMap((t, i) => (t.dbhCm >= 10 && !stunted[i] ? [i] : [])).sort((a, b) => trees[b].height - trees[a].height || a - b);

  const choose = (spread: number): boolean[] => {
    const canopy = canopyTrees(trees, tallestFirst, spread);
    const kept = trees.map((t, i) => {
      const roll = lottery(t.x, t.z, 1);
      // Low woods: the taller stems stand for the thicket.
      if (stunted[i]) return roll < 0.012 + (land.habitatAt(t.x, t.z) === 'bog' ? 0.17 : 0.32) * smoothstep(0.8, 4.5, t.height);
      if (t.dbhCm < SAPLING_DBH) return roll < 0.004 + 0.2 * detail[i] * smoothstep(1, 4, t.dbhCm);
      if (t.dbhCm < 10) return roll < 0.03 + 0.9 * detail[i];
      return canopy.has(i) || roll < 0.05 + 0.95 * detail[i];
    });
    // A sprout clump is read as a whole, so it is kept whole.
    const clumps = new Set(trees.flatMap((t, i) => (kept[i] && t.sprout && t.dbhCm >= SAPLING_DBH ? [t.sprout] : [])));
    return kept.map((k, i) => k || clumps.has(trees[i].sprout));
  };

  let low = 0.4;
  let high = 2.5;
  for (let step = 0; step < 8; step++) {
    const mid = (low + high) / 2;
    if (choose(mid).filter(Boolean).length > budget) low = mid;
    else high = mid;
  }
  const kept = choose(high);

  const detailOf = (h: { x: number; z: number }) => detailAt(land, h.x, h.z);
  // The loggers left nothing standing or lying in the cut-over reach.
  const inReach = (h: { x: number; z: number }) => Math.abs(h.x) < REACH_HALF && Math.abs(h.z) < REACH_HALF;
  return {
    trees: trees.flatMap((t, i) => (kept[i] ? [{ ...t, sapling: !stunted[i] && t.dbhCm < SAPLING_DBH }] : [])),
    snags: stand.snags.filter((s) => {
      if (inReach(s)) return false;
      if (land.waterAt(s.x, s.z) !== null) return true;
      const size = smoothstep(11, 40, s.dbhCm);
      return s.height * s.standing > 1.5 && lottery(s.x, s.z, 2) < size * (0.25 + 0.75 * detailOf(s));
    }),
    logs: stand.logs.filter((l) => {
      if (inReach(l)) return false;
      const size = smoothstep(18, 45, l.dbhCm) * (1 - 0.7 * l.decay);
      // The 1938 trunks are the evidence of that storm, so all that still show are kept where it struck.
      if (l.cause === 'hurricane') return l.length > 5 && l.dbhCm > 20 && l.decay < 0.95 && lottery(l.x, l.z, 3) < 0.05 + detailOf(l);
      return l.length > 3 && lottery(l.x, l.z, 3) < size * (0.02 + 0.8 * detailOf(l));
    }),
  };
}
