/**
 * The pages of a question that is worked out in a way of its own: see nature/Reasoning. The book that shows them prints
 * `spread(...)`, hands every click whose name begins with `rs-` to `act(...)`, and prints again. Sketches are left as
 * `canvas[data-sketch]`, for the book to paint as it paints its others.
 */
import { CORE_CLUE } from '../../nature/CaseFile';
import type { Expedition, StoryCase } from '../../nature/Expedition';
import { capital, words } from '../../nature/Insight';
import type { Doubt, Join, Order, Predict, Revise, Shape, Wait } from '../../nature/Reasoning';
import { isFinding } from '../../nature/Survey';
import { toolRecord } from '../../nature/Toolkit';
import { toolGlyph } from '../Toolbar';
import { seedOf } from './sketch/pen';
import './reasoning.css';

export interface ReasoningSpread {
  left: string;
  right: string;
}

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Ideas in an order fixed for each case but unrelated to how they were written, so position gives nothing away. */
const shuffled = (c: StoryCase) => [...c.hypotheses].sort((a, b) => seedOf(`${c.id}/${a.id}`) - seedOf(`${c.id}/${b.id}`));

export class ReasoningPages {
  private readonly expedition: Expedition;
  private readonly keyFor: (tool: string) => string | null;

  constructor(expedition: Expedition, keyFor: (tool: string) => string | null = () => null) {
    this.expedition = expedition;
    this.keyFor = keyFor;
  }

  /** The two pages, or null for a question that is argued in the ordinary way, or is answered. */
  spread(caseId: string): ReasoningSpread | null {
    const c = this.expedition.cases.get(caseId) as StoryCase | undefined;
    const s = this.expedition.reasoning.shape(caseId);
    if (!c || !s || this.expedition.cases.state(caseId).solved) return null;
    const { said } = this.expedition.reasoning.thought(caseId);
    const whole = this.expedition.reasoning.conclusion(caseId);
    const remark = said ? `<p class="rs-said" role="status">${esc(said)}</p>` : '';
    const end = whole ? `<div class="rs-end"><button type="button" class="lb-primary" ${this.to(c, 'conclude')}>Write it down</button></div>` : '';
    return { left: this.left(c, s), right: `<div class="rs-work rs-${s.shape}"><p class="rs-lead">${esc(s.lead)}</p>${this.work(c, s)}${remark}${end}</div>` };
  }

  /** Handles a click. False when it was not for these pages. */
  act(name: string, arg: string): boolean {
    if (!name.startsWith('rs-')) return false;
    if (this.hold(name, arg)) return true;
    const cut = arg.indexOf('|');
    const [caseId, rest] = cut < 0 ? [arg, ''] : [arg.slice(0, cut), arg.slice(cut + 1)];
    if (name === 'rs-conclude') this.expedition.conclude(caseId);
    else {
      this.expedition.reasoning.act(caseId, name.slice(3), rest);
      // A mark once answered makes way for the next.
      if (name === 'rs-link' && this.expedition.reasoning.thought(caseId).picks[rest.split('|')[0]]) this.joining.delete(caseId);
    }
    return true;
  }

  private to(c: StoryCase, name: string, ...args: string[]): string {
    return `data-act="rs-${name}" data-arg="${esc([c.id, ...args].join('|'))}"`;
  }

  private work(c: StoryCase, s: Shape): string {
    switch (s.shape) {
      case 'predict': return this.predict(c, s);
      case 'order': return this.order(c, s);
      case 'revise': return this.revise(c, s);
      case 'doubt': return this.doubt(c, s);
      case 'wait': return this.wait(c, s);
      case 'join': return this.join(c, s);
    }
  }

  /* ---------------------------------------------------------------- the left page */

  private left(c: StoryCase, s: Shape): string {
    const tasks = this.expedition.survey(c.id).filter(({ task, done }) => !done && !(s.shape === 'wait' && task.id === s.task && !this.expedition.reasoning.awaiting(c.id)) && !(s.shape === 'doubt' && task.id === s.search && this.expedition.reasoning.telling(s).length < s.need));
    const todo = tasks.map(({ task, count }) => {
      const key = task.tool ? this.keyFor(task.tool) : null;
      const lacking = task.tool && !key ? ` <em>You have no ${esc(toolRecord(task.tool)?.name.toLowerCase() ?? task.tool)} yet.</em>` : '';
      const so = count && (task.n ?? 1) > 1 ? ` <em>${capital(words(count))} so far.</em>` : '';
      return `<li>${key ? `<kbd title="${esc(toolRecord(task.tool!)?.name)}">${esc(key)}</kbd> ` : ''}${esc(task.text)}${so}${lacking}</li>`;
    }).join('');
    const found = this.expedition.reasoning.found(c.id);
    return `<p class="lb-intro">${esc(c.intro)}</p><p class="lb-question">${esc(c.question)}</p>
      ${found.length ? `<h3>What you have</h3><div class="rs-finds">${found.map((k) => `<div class="rs-find">${this.picture(c, k)}<b>${esc(this.expedition.cases.clueName(k))}</b></div>`).join('')}</div>` : ''}
      ${todo ? `<h3>Still to do there</h3><ul class="pp-needs pp-survey">${todo}</ul>` : ''}`;
  }

  private picture(c: StoryCase, clue: string): string {
    if (clue === CORE_CLUE) return '<span class="lb-rings"></span>';
    if (isFinding(clue)) {
      const tool = c.survey?.find((t) => clue.endsWith(`.${t.id}`))?.tool;
      return `<span class="pp-measure">${tool ? toolGlyph(tool) : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 5.5l2 6.5-2 6.5-2-6.5z"/></svg>'}</span>`;
    }
    const e = this.expedition.logbook.entry(clue);
    return e ? `<canvas data-sketch="${esc(e.key)}" aria-hidden="true"></canvas>` : '';
  }

  private finds(c: StoryCase, name: string, used: readonly string[], ...before: string[]): string {
    return `<div class="rs-finds pick">${this.expedition.reasoning.found(c.id).map((k) => `<button type="button" class="rs-find${used.includes(k) ? ' used' : ''}" ${used.includes(k) ? 'disabled' : ''} ${this.to(c, name, ...before, k)}>${this.picture(c, k)}<b>${esc(this.expedition.cases.clueName(k))}</b></button>`).join('')}</div>`;
  }

  private text(c: StoryCase, idea: string): string {
    return esc(c.hypotheses.find((h) => h.id === idea)?.text);
  }

  /* ---------------------------------------------------------------- the right page, by shape */

  private predict(c: StoryCase, s: Predict): string {
    const r = this.expedition.reasoning;
    const open = r.thought(c.id).picks.idea ?? null;
    const ideas = shuffled(c).map(({ id }) => {
      const how = r.standing(s, id);
      const mark = how === 'fallen' ? '<em>its own prediction sank it</em>' : how === 'stands' ? '<em class="good">it has stood every test</em>' : '';
      return `<li><button type="button" class="lb-idea ${how === 'fallen' ? 'refuted' : ''} ${open === id ? 'active' : ''}" aria-pressed="${open === id}" ${this.to(c, 'idea', id)}><span>${how === 'fallen' ? '✕' : how === 'stands' ? '✓' : '?'}</span><b>${this.text(c, id)}</b>${mark}</button></li>`;
    }).join('');
    const tests = open ? s.tests.map((t) => {
      const { expected, result } = r.outcome(s, open, t.id);
      if (!expected) return `<div class="rs-test"><h4>${esc(t.ask)}</h4><div class="rs-options">${t.options.map((o) => `<button type="button" ${this.to(c, 'expect', open, t.id, o.id)}>${esc(o.text)}</button>`).join('')}</div></div>`;
      const says = t.options.find((o) => o.id === expected)!.text;
      const line = result === 'untested' ? `<p class="rs-go">${esc(t.go)}</p>` : `<p class="${result}">${esc(t.said)} ${result === 'holds' ? 'It holds.' : 'That is not what this idea expected.'}</p>`;
      return `<div class="rs-test"><h4>${esc(t.ask)}</h4><p class="rs-expected">${esc(says)}.</p>${line}</div>`;
    }).join('') : '<p class="lb-hint">Take any of them, and suppose for the moment that it is true.</p>';
    return `<ol class="lb-ideas rs-ideas">${ideas}</ol>${open ? '<h3>If that is so, then</h3>' : ''}${tests}`;
  }

  private order(c: StoryCase, s: Order): string {
    const r = this.expedition.reasoning;
    const { line, picks } = r.thought(c.id);
    const holds = picks.checked === 'holds';
    const cards = r.cardsFor(s);
    const broken = picks.checked === 'broken' ? r.broken(s) : null;
    const step = (text: string, when: string | undefined, inner = '', cls = '') => `<li class="${cls}"><span class="rs-when">${esc(when ?? '')}</span><div><p>${esc(text)}</p>${inner}</div></li>`;
    const cores = this.expedition.survey(c.id).find((t) => t.task.act === 'bore')?.finding;
    const laid = line.flatMap((id, i) => {
      const card = s.cards.find((x) => x.id === id);
      if (!card) return [];
      const moves = `<span class="rs-moves"><button type="button" aria-label="Earlier" title="Earlier" ${i ? '' : 'disabled'} ${this.to(c, 'up', id)}>▲</button><button type="button" aria-label="Later" title="Later" ${i < line.length - 1 ? '' : 'disabled'} ${this.to(c, 'down', id)}>▼</button><button type="button" aria-label="Take it off the line" title="Take it off the line" ${this.to(c, 'lift', id)}>✕</button></span>`;
      const when = !holds ? '' : isFinding(card.clue) && cores ? (cores.match(/\d{4}/)?.[0] ?? card.when) : card.when;
      return [step(card.text, when, holds ? '' : moves, broken && [broken.first, broken.then].includes(id) ? 'clash' : 'laid')];
    }).join('');
    const loose = cards.filter((x) => !line.includes(x.id));
    const tray = loose.length ? `<h3>${line.length ? 'And then' : 'What came first'}?</h3><div class="rs-options">${loose.map((x) => `<button type="button" ${this.to(c, 'lay', x.id)}>${esc(x.text)}</button>`).join('')}</div>` : '';
    const wanting = s.cards.length - cards.length;
    const check = line.length > 1 && !holds ? `<div class="rs-end"><button type="button" class="lb-primary" ${this.to(c, 'check')}>Does it hold?</button></div>` : '';
    return `<ol class="rs-line">${step(s.first.text, s.first.when, '', 'fixed')}${laid}${step(s.last.text, s.last.when, '', 'fixed')}</ol>${tray}
      ${!cards.length ? '<p class="lb-hint">Nothing to lay down yet. Go and see what has been left lying about.</p>' : wanting && !holds ? `<p class="lb-quiet">${wanting === 1 ? 'There is one more thing' : `There are ${words(wanting)} more things`} out there with a place on this line.</p>` : ''}${check}`;
  }

  private revise(c: StoryCase, s: Revise): string {
    const r = this.expedition.reasoning;
    const { picks, line } = r.thought(c.id);
    const found = r.found(c.id);
    const choose = (name: string, except: string | null) => `<div class="rs-options tall">${shuffled(c).filter((h) => h.id !== except).map((h) => `<button type="button" ${this.to(c, name, h.id)}>${esc(h.text)}</button>`).join('')}</div>`;
    if (!picks.first) return found.length ? `<h3>What is your first thought?</h3>${choose('first', null)}` : '<p class="lb-hint">Go and look at one of these trees first. Then come back and say what you think, before you have had time to be careful.</p>';
    const right = c.hypotheses.find((h) => h.id === picks.first)!.correct;
    const put = right ? s.objection : picks.first === s.tempting ? s.pressed : s.pressedOther;
    const enough = r.pressedEnough(s);
    const answered = r.answered(s);
    const first = `<h3>Your first thought</h3><p class="rs-expected${enough && !right ? ' gone' : ''}">${this.text(c, picks.first)}</p><p class="rs-put">${esc(put)}</p>`;
    if (!enough) return `${first}${this.finds(c, 'answer', line)}${answered.length ? `<p class="lb-quiet">That is one. ${right ? 'He' : 'It'} will want another before ${right ? 'he' : 'it'} gives way.</p>` : ''}`;
    const settled = picks.now && c.hypotheses.find((h) => h.id === picks.now)!.correct;
    const against = `<p class="lb-quiet">Against it: ${answered.map((k) => esc(this.expedition.cases.clueName(k).toLowerCase())).join(', and ')}.</p>`;
    if (settled) return `${first}${against}<h3>What you say now</h3><p class="rs-expected">${this.text(c, picks.now)}</p>${this.expedition.cases.progress(c.id).status === 'ready' ? '' : '<p class="lb-hint">Good. There is still something to be measured before you write it down.</p>'}`;
    return `${first}${against}<h3>${esc(s.then)}</h3>${choose('now', right ? null : picks.first)}`;
  }

  private doubt(c: StoryCase, s: Doubt): string {
    const r = this.expedition.reasoning;
    const { line } = r.thought(c.id);
    const telling = r.telling(s).length;
    const signs = `<div class="rs-options tall">${s.signs.map((x) => {
      const taken = line.includes(x.id);
      return `<button type="button" class="${taken ? (x.telling ? 'yes' : 'no') : ''}" ${taken || telling >= s.need ? 'disabled' : ''} ${this.to(c, 'sign', x.id)}>${esc(x.text)}</button>`;
    }).join('')}</div>`;
    const head = `<p class="rs-claim">${esc(s.claim)}</p><h3>${esc(s.ask)}</h3>${signs}`;
    if (telling < s.need) return `${head}<p class="lb-quiet">${telling ? `${capital(words(telling))} that would do it, of ${words(s.need)}.` : `Choose ${words(s.need)} that would really do it.`}</p>`;
    if (!r.searched(s)) return `${head}<p class="lb-hint">Then go and look for them, in more places than one. Stand still in each and look all round you.</p>`;
    return `${head}<h3>You looked in four places, and none of it was there. So what do you say?</h3><div class="rs-options tall">${s.sayings.map((x) => `<button type="button" class="${r.thought(c.id).picks.say === x.id ? (x.sound ? 'yes' : 'no') : ''}" ${this.to(c, 'say', x.id)}>${esc(x.text)}</button>`).join('')}</div>`;
  }

  private wait(c: StoryCase, s: Wait): string {
    const r = this.expedition.reasoning;
    const { line, picks } = r.thought(c.id);
    const left = r.left(s);
    const open = this.striking.get(c.id) ?? null;
    const ideas = shuffled(c).map((h) => {
      const gone = line.includes(h.id);
      return `<li><button type="button" class="lb-idea ${gone ? 'refuted' : ''} ${open === h.id && !gone ? 'active' : ''}" ${gone || left.length <= 2 ? 'disabled' : ''} data-act="rs-hold" data-arg="${esc(`${c.id}|${h.id}`)}"><span>${gone ? '✕' : '?'}</span><b>${esc(h.text)}</b></button></li>`;
    }).join('');
    const list = `<ol class="lb-ideas rs-ideas">${ideas}</ol>`;
    if (left.length > 2) {
      const finds = r.found(c.id).length;
      return `${list}${!finds ? '<p class="lb-hint">Find something to hold against them first.</p>' : open && !line.includes(open) ? `<h3>Which of your finds will not have it?</h3>${this.finds(c, 'strike', [], open)}` : '<p class="lb-hint">Choose one that you think cannot be so.</p>'}`;
    }
    if (!picks.plan) return `${list}<p class="rs-put">${esc(s.ask)}</p><div class="rs-options tall">${s.plans.map((p) => `<button type="button" ${this.to(c, 'plan', p.id)}>${esc(p.text)}</button>`).join('')}</div>`;
    if (!r.searched(s)) return `${list}<h3>What would part them</h3><p class="rs-expected">${esc(s.plans.find((p) => p.id === picks.plan)?.text)}</p><p class="lb-hint">Nothing more to be done with it until ${esc(s.season)}. Let it stand. There is no shame in two ideas and a date to come back.</p>`;
    return `${list}<h3>What you went back for</h3><p class="rs-expected">${esc(s.settled)}</p>`;
  }

  private join(c: StoryCase, s: Join): string {
    const r = this.expedition.reasoning;
    const { picks } = r.thought(c.id);
    const { cases } = this.expedition;
    const open = this.joining.get(c.id) ?? s.marks.find((m) => !picks[m.id])?.id ?? null;
    const solved = (cases.cases as StoryCase[]).filter((x) => x.id !== c.id && cases.state(x.id).solved);
    const taken = new Set(Object.values(picks));
    const marks = s.marks.map((m) => {
      const from = picks[m.id];
      return `<li class="${from ? 'done' : open === m.id ? 'open' : ''}"><button type="button" data-act="rs-turn" data-arg="${esc(`${c.id}|${m.id}`)}" ${from ? 'disabled' : ''}>${esc(m.text)}</button>${from ? `<p><b>${esc(cases.get(from)?.title)}.</b> ${esc(m.why)}</p>` : ''}</li>`;
    }).join('');
    const pick = open ? `<h3>Where did you learn that?</h3><div class="rs-options">${solved.filter((x) => !taken.has(x.id)).map((x) => `<button type="button" ${this.to(c, 'link', open, x.id)}>${esc(x.title)}</button>`).join('')}</div>` : `<p class="rs-put">${esc(s.holds)}</p>${cases.progress(c.id).status === 'ready' ? '' : '<p class="lb-hint">Before you write it down, go and do something about it. What is still wanted is on the other page.</p>'}`;
    return `<ol class="rs-marks">${marks}</ol>${pick}`;
  }

  /** Which idea or mark lies open on the page. Forgotten when the book is shut, and no loss. */
  private readonly striking = new Map<string, string>();
  private readonly joining = new Map<string, string>();

  /** Turns to one idea or mark on the page, without committing to anything. */
  private hold(name: string, arg: string): boolean {
    const [caseId, id] = arg.split('|');
    if (name === 'rs-hold') this.striking.set(caseId, id);
    else if (name === 'rs-turn') this.joining.set(caseId, id);
    else return false;
    return true;
  }
}
