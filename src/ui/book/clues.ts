/** What a question still wants, in words, with the key of the tool for it. Shared by Today and the evidence board. */
import { CORE_CLUE, type CaseRecord } from '../../nature/CaseFile';
import { findingId } from '../../nature/Survey';
import { toolRecord } from '../../nature/Toolkit';
import { capital, words } from '../../nature/Insight';
import type { Desk } from './Desk';

export interface Wanted {
  /** Clue it would give, as the case files name it. */
  id: string;
  text: string;
  tool: string;
  /** Key the tool is on, or null when no tool is needed or it is not carried. */
  key: string | null;
  /** A tool is needed and the player has none. */
  lacking: boolean;
}

const plainTool = (id: string) => toolRecord(id)?.name.toLowerCase() ?? id;

/** What there is to do for one clue of a case, or null for a clue that no task speaks of. */
export function taskFor(desk: Desk, c: CaseRecord, clue: string): Wanted | null {
  const { expedition, keyFor } = desk.ctx;
  const s = expedition.survey(c.id).find(({ task }) => (clue === CORE_CLUE ? task.act === 'core' : task.clue === clue || findingId(c.id, task.id) === clue));
  if (!s) return null;
  const { tool } = s.task;
  const key = tool ? keyFor(tool) : null;
  const lacking = !!tool && !key;
  const so = !s.done && s.count ? ` ${capital(words(s.count))} so far.` : '';
  return { id: clue, text: `${s.task.text}${so}${lacking ? ` You have no ${plainTool(tool!)} yet.` : ''}`, tool: tool ? (toolRecord(tool)?.name ?? '') : '', key, lacking };
}

/** Everything still to be found for a case, what can be done now first. */
export function missingFrom(desk: Desk, c: CaseRecord): Wanted[] {
  const { cases, logbook } = desk.ctx.expedition;
  const p = cases.progress(c.id);
  const ids = [...c.clues, ...(c.core ? [CORE_CLUE] : [])].filter((id) => !p.found.includes(id));
  const list = ids.map((id): Wanted => {
    const e = logbook.entry(id);
    return taskFor(desk, c, id) ?? { id, text: e ? logbook.hint(e) : 'There is something else here.', tool: '', key: null, lacking: false };
  });
  const wanted = (w: Wanted) => (w.lacking ? 2 : taskFor(desk, c, w.id) ? 0 : 1);
  return list.sort((a, b) => wanted(a) - wanted(b));
}
