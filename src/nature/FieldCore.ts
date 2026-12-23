/** Turns a real forest tree into the core a borer would draw from it. */
import { ringsFor, type GrownTree } from './Forest';
import { generateRings, type RingEvent, type TreeCore } from './TreeRings';

/** Smallest trunk (cm) worth boring. */
export const MIN_CORE_CM = 14;

export function coreOf(tree: GrownTree): TreeCore {
  const real = ringsFor(tree);
  const events: RingEvent[] = [];
  for (const { kind, year } of real.events) {
    if (kind === 'released') events.push({ year, kind: 'release' });
    else if (kind === 'top_broken') events.push({ year, kind: 'suppression' });
  }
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
  if (!releaseYears.length) out.push('Its growth is steady: no neighbour was suddenly taken from beside it.');
  if (tree.brokenTop) out.push('Its rings pinch after 1997. It lost its top that winter.');
  return out;
}
