/** Turns a real forest tree into the core a borer would draw from it. */
import { ringsFor, tiltedByWind, type GrownTree } from './Forest';
import { TELLING, generateRings, type RingEvent, type TellingKind, type TreeCore } from './TreeRings';

/** Smallest trunk (cm) worth boring. */
export const MIN_CORE_CM = 14;

const KIND = { released: 'release', top_broken: 'topped', scarred: 'scar', tilted: 'tilted', sprouted: 'start' } as const;

/** The years in a tree's life that show in its wood and mean something. */
export function tellingYears(tree: GrownTree): Array<{ kind: TellingKind; year: number }> {
  return ringsFor(tree).events.map(({ kind, year }) => ({ kind: KIND[kind], year })).filter((e): e is { kind: TellingKind; year: number } => TELLING.has(e.kind));
}

export function coreOf(tree: GrownTree): TreeCore {
  const real = ringsFor(tree);
  const events: RingEvent[] = tellingYears(tree);
  const core = generateRings({ species: tree.id, ageYears: real.rings, coreYear: real.coreYear, events, seed: tree.seed });
  // Keep the look of the wood, but let every width come from the life this tree really had.
  const width = new Map(real.widths.map((w, i) => [real.birthYear + i, w]));
  for (const r of core.rings) r.widthMm = width.get(r.year) ?? r.widthMm;
  return core;
}

/** A few plain sentences about what the core shows. */
export function lifeOf(tree: GrownTree): string[] {
  const { rings, birthYear, releaseYears } = ringsFor(tree);
  const out = [`${rings} rings at chest height. It was a sapling here around ${birthYear}.`];
  if (tree.sprout) out.push('It grew from the stump of an older tree, so its roots are older than its wood.');
  if (!releaseYears.length && !tree.brokenTop && tree.scar == null && !tiltedByWind(tree)) out.push('Its growth is steady: no neighbour was suddenly taken from beside it.');
  return out;
}
