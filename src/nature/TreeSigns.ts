/**
 * What a trunk says before anybody bores it: which trees were here when something happened, and which came up after.
 * Everything named here can be seen from where the player stands. Pure logic, no rendering.
 */
import type { GrownTree } from './Forest';
import { quarter, words } from './Insight';

/** Trees that are company for one another, within this many metres. */
export const COMPANY_M = 16;
/** Trunks (cm) too thin to compare. */
const LEAST_CM = 14;

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

/** @param around other trees within {@link COMPANY_M}; the tree itself may be among them */
export function outwardSigns(t: GrownTree, around: readonly GrownTree[]): string[] {
  const near = around.filter((o) => o !== t && o.dbhCm >= LEAST_CM);
  const signs: string[] = [];
  if (t.scar != null) signs.push('A tall hollow of bare wood opens at its foot, on the uphill side, black along the edges.');
  if (t.brokenTop) signs.push('Its top is gone, and a side branch has turned up to take the place of it.');
  const stems = t.sprout ? around.filter((o) => o.sprout === t.sprout).length : 0;
  if (stems > 1) signs.push(`One of ${words(stems)} trunks out of a single root.`);
  else if (t.lean !== null && !t.sprout) signs.push(`It leans to the ${quarter((Math.atan2(Math.cos(t.lean), -Math.sin(t.lean)) * 180) / Math.PI)}, and has thickened to carry the weight.`);
  if (near.length > 3) {
    const usual = median(near.map((o) => o.dbhCm));
    if (t.dbhCm > usual * 1.35) signs.push('It is stouter than anything round it.');
    else if (!signs.length && t.dbhCm < usual * 1.15) signs.push('It is slim and straight, and much of a size with its neighbours.');
  }
  return signs.slice(0, 2);
}
