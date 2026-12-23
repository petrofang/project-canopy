/**
 * The forest the player walks through, grown offline by art/grow-forest.mjs and read from
 * public/data/forest.bin. Every tree keeps the history it lived through: when it began, when a neighbour's
 * fall let in the light, whether it sprang from a stump or lost its top.
 */
import { decodeForest } from './ForestFile';
import type { PlannedTree } from './ForestPlan';
import type { Land } from './Land';
import { rnd } from './noise';
import type { FallCause } from './StandSim';
import { MAX_SLOPE, slopeAt } from './StandSite';
import { STAND_SPECIES } from './StandSpecies';

export interface GrownTree extends PlannedTree {
  /** Year of the innermost ring at breast height. */
  birthYear: number;
  dbhCm: number;
  /** Years of the first wide ring after a release, at most two, oldest first; none before 1770. */
  releases: readonly number[];
  /** Stump-sprout clump: stems sharing a number grew from one stump. 0 for a tree of its own. */
  sprout: number;
  /** The top was lost in the 1998 ice storm. `scale` is the height it had before. */
  brokenTop: boolean;
  /** A stem under 8 cm, standing for several like it. */
  sapling: boolean;
  /** Direction the trunk leans (radians, atan2(z, x)), or null if upright. */
  lean: number | null;
}

export interface Snag extends PlannedTree {
  dbhCm: number;
  /** Share of its height still standing. */
  standing: number;
  deathYear: number;
}

export interface FallenLog {
  id: string;
  /** Root end, on the ground. */
  x: number;
  y: number;
  z: number;
  /** Ground height (m) under the top end. */
  topY: number;
  /** Direction from root to top (radians, atan2(z, x)). */
  angle: number;
  length: number;
  dbhCm: number;
  fellYear: number;
  cause: FallCause;
  /** 0 sound … 1 sunk into the ground. */
  decay: number;
}

export interface Forest {
  /** The last growing season in every core. */
  year: number;
  trees: GrownTree[];
  snags: Snag[];
  logs: FallenLog[];
}

/** The last full growing season, and so the outermost ring of every core. */
const CORE_YEAR = 2025;
/** Trunks go this far into the ground, so none floats on a slope. */
const ROOT_DEPTH = 0.12;

export function loadForest(buffer: ArrayBuffer, land: Land): Forest {
  const { year, trees, snags, logs } = decodeForest(buffer);
  return {
    year,
    trees: trees.map(({ species, x, z, ...rest }, i) => ({ id: STAND_SPECIES[species].id, x, y: land.height(x, z) - ROOT_DEPTH, z, seed: i * 7 + 3, ...rest }))
      // The land may have been reshaped a little since the forest was grown.
      .filter((t) => {
        if (land.waterAt(t.x, t.z) !== null) return false;
        const habitat = land.habitatAt(t.x, t.z);
        return habitat !== 'alpine' && (habitat !== 'krummholz' || slopeAt(land, t.x, t.z) <= MAX_SLOPE);
      }),
    snags: snags.map(({ species, x, z, ...rest }, i) => ({ id: STAND_SPECIES[species].id, x, y: land.height(x, z) - ROOT_DEPTH, z, seed: i * 11 + 5, ...rest })),
    logs: logs.map(({ species, x, z, ...rest }) => ({
      id: STAND_SPECIES[species].id,
      x,
      y: land.height(x, z),
      z,
      topY: land.height(x + Math.cos(rest.angle) * rest.length, z + Math.sin(rest.angle) * rest.length),
      ...rest,
    })),
  };
}

export interface RingEvent {
  year: number;
  kind: 'sprouted' | 'released' | 'top_broken';
}

export interface TreeRings {
  species: string;
  /** Number of rings, one for each year from birth to coreYear. */
  rings: number;
  birthYear: number;
  coreYear: number;
  releaseYears: readonly number[];
  /** Everything the core records, oldest first. */
  events: RingEvent[];
  /** Ring widths (mm) from the pith out. They add up to the radius of the wood. */
  widths: number[];
}

/** Years every tree in the valley remembers: the summerless year of 1816 and the drought of the 1960s. */
function weather(year: number): number {
  const shared = 0.78 + 0.44 * rnd(year * 1.37 + 4);
  return shared * (year === 1816 ? 0.35 : year >= 1963 && year <= 1966 ? 0.65 : 1);
}

/** What a core from this tree shows. Widths follow its real age, size and releases, with weather shared by all trees. */
export function ringsFor(tree: GrownTree): TreeRings {
  const { birthYear, releases } = tree;
  const rings = Math.max(1, CORE_YEAR - birthYear + 1);
  const events: RingEvent[] = releases.map((year) => ({ year, kind: 'released' }));
  if (tree.sprout) events.push({ year: birthYear, kind: 'sprouted' });
  if (tree.brokenTop) events.push({ year: 1998, kind: 'top_broken' });
  events.sort((a, b) => a.year - b.year);

  const raw = Array.from({ length: rings }, (_, k) => {
    const year = birthYear + k;
    // Narrow while waiting in the shade, wide at once when the light comes, then slowly narrower.
    const last = releases.findLast((y) => y <= year);
    const waiting = releases.length > 0 && last === undefined;
    const pace = waiting ? 0.36 : last === undefined ? 1 : 0.55 + 0.75 * Math.exp(-(year - last) / 28);
    const beforeNext = releases.some((y) => y > year && y - year <= 12) ? 0.75 : 1;
    const age = 0.55 + 0.45 * Math.min(1, k / 8);
    const broken = tree.brokenTop && year >= 1998 && year < 2006 ? 0.55 : 1;
    return pace * beforeNext * age * broken * weather(year) * (0.85 + 0.3 * rnd(tree.seed * 0.731 + k * 1.91));
  });
  // Bark takes about 5 % of the diameter.
  const unit = (tree.dbhCm * 5 * 0.95) / raw.reduce((a, b) => a + b, 0);
  return { species: tree.id, rings, birthYear, coreYear: CORE_YEAR, releaseYears: releases, events, widths: raw.map((v) => v * unit) };
}
