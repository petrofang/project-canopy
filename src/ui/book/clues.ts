/** What a question still wants, in words, with the key of the tool for it. Shared by Today and the evidence board. */
import { CORE_CLUE, type CaseRecord } from '../../nature/CaseFile';
import { AGAIN, findingId, isFinding } from '../../nature/Survey';
import { toolRecord } from '../../nature/Toolkit';
import { capital, words } from '../../nature/Insight';
import { seedOf } from '../logbook/sketch/pen';
import { picture } from '../pack/pictures';
import type { Desk } from './Desk';
import { esc } from './html';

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

/** Ideas in an order fixed for each case but unrelated to how they were written, so position gives nothing away. */
export const shuffled = (c: CaseRecord) => [...c.hypotheses].sort((a, b) => seedOf(`${c.id}/${a.id}`) - seedOf(`${c.id}/${b.id}`));

/** What a clue looks like on a card: a sketch, the rings of a core, or the tool something was measured with. */
export function cluePicture(desk: Desk, c: CaseRecord, id: string): string {
  if (id === CORE_CLUE) return '<span class="lb-rings"></span>';
  const { logbook } = desk.ctx.expedition;
  const e = isFinding(id) ? null : logbook.entry(id);
  if (e) return `<canvas data-sketch="${esc(e.key)}" aria-hidden="true"></canvas>`;
  const task = desk.ctx.expedition.survey(c.id).find((s) => findingId(c.id, s.task.id) === id)?.task;
  return `<span class="bk-measure">${task?.tool ? picture(task.tool, { size: 72 }) : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 5.5l2 6.5-2 6.5-2-6.5z"/></svg>'}</span>`;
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
  const so = s.stale ? ` ${AGAIN}` : !s.done && s.count ? ` ${capital(words(s.count))} so far.` : '';
  return { id: clue, text: `${s.task.text}${so}${lacking ? ` You have no ${plainTool(tool!)} yet.` : ''}`, tool: tool ? (toolRecord(tool)?.name ?? '') : '', key, lacking };
}

/** Everything still to be found for a case, what can be done now first. What the player has yet to think of doing is left out. */
export function missingFrom(desk: Desk, c: CaseRecord): Wanted[] {
  const { expedition } = desk.ctx;
  const { cases, logbook } = expedition;
  const unthought = new Set(expedition.survey(c.id).filter((s) => !expedition.meant(c.id, s.task.id)).map((s) => findingId(c.id, s.task.id)));
  const p = cases.progress(c.id);
  const ids = [...c.clues, ...(c.core ? [CORE_CLUE] : [])].filter((id) => !p.found.includes(id) && !unthought.has(id));
  const list = ids.map((id): Wanted => {
    const e = logbook.entry(id);
    return taskFor(desk, c, id) ?? { id, text: e ? logbook.hint(e) : 'There is something else here.', tool: '', key: null, lacking: false };
  });
  const wanted = (w: Wanted) => (w.lacking ? 2 : taskFor(desk, c, w.id) ? 0 : 1);
  return list.sort((a, b) => wanted(a) - wanted(b));
}
