/**
 * What one tree's core says to the question asked where it stands. A core can hold the date in four ways: a sudden
 * jump in growth, a burn healed over, a top lost, or the first ring of a shoot from a stump. One that holds none of
 * them still narrows things down. Pure logic.
 */
import type { CaseCore } from './CaseFile';
import { tellingYears } from './FieldCore';
import type { GrownTree } from './Forest';
import type { TellingKind } from './TreeRings';

/** Rings by which two readings of one event may differ. */
const SLACK = 2;
/** How soon after the event trees that owe their start to it are standing at chest height, and how close in age (years). */
const COHORT_LAG = 9;
const COHORT_SPREAD = 10;
const COHORT = 3;
/** Two cores nearer together than this (m) are from the same tree. */
const SAME_TREE = 0.5;

/** The marks in a tree that date the event a case turns on. */
export function settling(tree: GrownTree, core: CaseCore): Array<{ kind: TellingKind; year: number }> {
  return tellingYears(tree).filter(({ kind, year }) => settles(kind, year, core));
}

/** Whether a mark of this kind in this year is the event a case turns on. */
export function settles(kind: TellingKind, year: number, core: CaseCore): boolean {
  // Growth jumps, and shoots start, the summer after; a burn is in the ring of the year itself.
  return core.releaseYears.some((y) => Math.abs(year - (kind === 'scar' ? y - 1 : y)) <= SLACK);
}

/** What the whole core says before anything is marked in it. Null when the tree holds the answer and the player has yet to find it. */
export function firstReading(tree: GrownTree, core: CaseCore): string | null {
  const found = settling(tree, core);
  if (found.some((f) => f.kind === 'start')) return 'It came up from a stump, so its innermost ring is the summer after the old tree was lost. Mark that ring.';
  if (found.length) return null;
  const event = Math.min(...core.releaseYears) - 1;
  if (tree.birthYear > event) return `Too young to have seen it. This tree began about ${tree.birthYear}, after whatever happened here, so you may be sure it was over by then. Look for one that was already standing.`;
  return `Old enough: it has stood here since about ${tree.birthYear}. But nothing in it changed, so nobody close beside it can have been lost. Look for one that shows it was in the thick of it.`;
}

type Bored = [x: number, z: number, birth: number];

/** The trees cored for each question, and what they come to together. */
export class CoreBook {
  private readonly bored = new Map<string, Bored[]>();

  note(caseId: string, tree: Pick<GrownTree, 'x' | 'z' | 'birthYear'>): void {
    const list = this.bored.get(caseId) ?? [];
    if (list.some(([x, z]) => Math.hypot(x - tree.x, z - tree.z) < SAME_TREE)) return;
    this.bored.set(caseId, [...list, [tree.x, tree.z, tree.birthYear]]);
  }

  count(caseId: string): number {
    return this.bored.get(caseId)?.length ?? 0;
  }

  /** The year by which it must have been over: that of the oldest tree cored that came up after it. */
  before(caseId: string, core: CaseCore): number | null {
    const young = this.young(caseId, core);
    return young.length ? young[0] : null;
  }

  private young(caseId: string, core: CaseCore): number[] {
    return (this.bored.get(caseId) ?? []).map(([, , birth]) => birth).filter((b) => b >= Math.min(...core.releaseYears)).sort((a, b) => a - b);
  }

  /**
   * Several trees that all began within a few years of one another date the clearing they grew up in, as foresters
   * date an old burn or blowdown. The year the first of them began, or null while there are too few.
   */
  cohort(caseId: string, core: CaseCore): number | null {
    const young = this.young(caseId, core);
    const last = young[COHORT - 1];
    return last !== undefined && last - young[0] <= COHORT_SPREAD && young[0] - Math.min(...core.releaseYears) <= COHORT_LAG ? young[0] : null;
  }

  serialize(): object {
    return Object.fromEntries(this.bored);
  }

  load(raw: unknown): void {
    this.bored.clear();
    if (typeof raw !== 'object' || raw === null) return;
    for (const [id, list] of Object.entries(raw)) {
      if (Array.isArray(list)) this.bored.set(id, list.filter((b): b is Bored => Array.isArray(b) && b.length === 3 && b.every((n) => Number.isFinite(n))));
    }
  }
}
