/** The questions the valley asks, each with its evidence board, and Maren's pages beside the answers that earned them. */
import { CORE_CLUE, MIN_PINNED, type CaseRecord, type Verdict } from '../../nature/CaseFile';
import type { StoryCase } from '../../nature/Expedition';
import { toolRecord } from '../../nature/Toolkit';
import { coreFromCase, generateRings } from '../../nature/TreeRings';
import { CoreView } from '../logbook/CoreView';
import { seedOf } from '../logbook/sketch/pen';
import { picture } from '../pack/pictures';
import { missingFrom, taskFor } from './clues';
import type { BookItem, Desk, Outcome, Section, Spread } from './Desk';
import { blank, esc, go, hand, plural } from './html';
import { argOf, pageOf, type Route } from './route';
import type { Findable } from './search';

interface Draft {
  hypothesis: string | null;
  pins: Set<string>;
  verdict: Verdict | null;
}

type Letter = { id: string; title: string; text: string };

/** Ideas in an order fixed for each case but unrelated to how they were written, so position gives nothing away. */
const shuffled = (c: CaseRecord) => [...c.hypotheses].sort((a, b) => seedOf(`${c.id}/${a.id}`) - seedOf(`${c.id}/${b.id}`));

export class Mysteries implements Section {
  readonly id = 'mysteries' as const;
  readonly label = 'Mysteries';
  private readonly desk: Desk;
  private readonly drafts = new Map<string, Draft>();
  private core: CoreView | null = null;

  constructor(desk: Desk) {
    this.desk = desk;
  }

  /** Forgets half-made arguments, as when another game is loaded. */
  reset(): void {
    this.drafts.clear();
  }

  private get letters(): readonly Letter[] {
    return this.desk.ctx.expedition.pages;
  }

  leaves(): Array<{ route: Route; label: string }> {
    const n = this.letters.length;
    return n ? [{ route: 'mysteries', label: 'Questions' }, { route: 'letters', label: `Maren’s pages, ${n}` }] : [];
  }

  private case(route: Route): StoryCase | undefined {
    const id = argOf(route);
    return this.desk.ctx.expedition.openCases.find((c) => c.id === id);
  }

  title(route: Route): string {
    const page = pageOf(route);
    if (page === 'case' || page === 'core') return this.desk.ctx.expedition.cases.get(argOf(route))?.title ?? 'Mysteries';
    if (page === 'letters') return 'Maren’s pages';
    return 'Mysteries';
  }

  items(): BookItem[] {
    const { expedition } = this.desk.ctx;
    return [
      ...expedition.openCases.flatMap((c) => {
        const { status } = expedition.cases.progress(c.id);
        return status === 'solved' ? [] : [{ key: `c:${c.id}:${status}`, label: c.title, route: `case:${c.id}` }];
      }),
      ...expedition.sealedCases.map((c) => ({ key: `c:${c.id}:sealed`, label: c.title, route: 'mysteries' })),
      ...this.letters.map((l) => ({ key: `m:${l.id}`, label: `Maren on “${l.title}”`, route: `letters:${l.id}` })),
    ];
  }

  findables(): Findable[] {
    const { expedition } = this.desk.ctx;
    return [
      { sort: 'Page', name: 'Mysteries', words: 'cases questions evidence what happened here', route: 'mysteries' },
      ...expedition.openCases.map((c) => {
        const solved = !!expedition.cases.state(c.id).solved;
        return { sort: 'Mystery', name: c.title, words: `case ${c.question} ${this.place(c)} ${solved ? c.explanation : c.intro} ${expedition.cases.progress(c.id).found.map((k) => expedition.cases.clueName(k)).join(' ')}`, note: c.question, route: `case:${c.id}` };
      }),
      ...this.letters.map((l) => ({ sort: 'Maren’s page', name: l.title, words: `maren thorne letter ${l.text}`, note: `${l.text.slice(0, 90)}…`, route: `letters:${l.id}` })),
    ];
  }

  spread(route: Route): Spread {
    const page = pageOf(route);
    if (page === 'letters') return this.lettersPage(argOf(route));
    const c = page === 'case' || page === 'core' ? this.case(route) : undefined;
    if (!c) return this.index();
    if (page === 'core' && c.core) return this.corePage(c);
    return this.desk.ctx.expedition.cases.state(c.id).solved ? this.solvedPage(c) : this.casePage(c);
  }

  private place(c: CaseRecord): string {
    return this.desk.ctx.expedition.logbook.entry(c.place, 'place')?.name ?? 'The whole valley';
  }

  /* ---------- the list ---------- */

  private index(): Spread {
    const { expedition } = this.desk.ctx;
    const { cases, openCases: all, sealedCases: sealed } = expedition;
    const open = all.filter((c) => !cases.state(c.id).solved).sort((a, b) => Number(cases.progress(b.id).status === 'ready') - Number(cases.progress(a.id).status === 'ready'));
    const solved = all.filter((c) => cases.state(c.id).solved);
    const card = (c: StoryCase) => {
      const p = cases.progress(c.id);
      const n = p.found.filter((k) => k !== CORE_CLUE).length;
      const mark = p.status === 'ready' ? 'Ready to answer' : n ? `${n} of ${c.clues.length} clues` : 'Not begun';
      return `<li ${this.desk.item(`c:${c.id}:${p.status}`)}><button type="button" class="lb-case ${p.status}" data-act="case" data-arg="${esc(c.id)}">
        <b>${esc(c.title)}${p.status === 'solved' ? '' : this.desk.dot(`c:${c.id}:${p.status}`)}</b><span class="lb-stamp">${mark}</span><i>${esc(c.question)}</i><span class="lb-quiet">${esc(this.place(c))}</span></button></li>`;
    };
    const told = (c: StoryCase) => {
      const answer = c.hypotheses.find((h) => h.id === cases.state(c.id).solved?.hypothesis)?.text ?? '';
      return `<li><button type="button" class="lb-case solved" data-act="case" data-arg="${esc(c.id)}"><b>${esc(c.title)}</b><span class="lb-quiet">${esc(this.place(c))}</span><i>${esc(answer)}</i></button></li>`;
    };
    const sealedList = sealed.length ? `<h2>Stories you cannot read yet</h2><ul class="bk-sealed">${sealed.map((c) => `<li ${this.desk.item(`c:${c.id}:sealed`)}><b>${esc(c.title)}</b>${this.desk.dot(`c:${c.id}:sealed`)}<p>${esc(c.tease ?? '')}</p></li>`).join('')}</ul>` : '';
    const asked = `<header class="lb-head"><h2 tabindex="-1">What happened here?</h2><span class="lb-quiet">${solved.length} answered, of ${cases.cases.length}</span></header>`;
    const openList = open.length ? `<ul class="lb-caselist">${open.map(card).join('')}</ul>` : `<p class="lb-quiet">${solved.length === cases.cases.length ? 'Nothing is left to ask. What you concluded, and why, is in your own book.' : 'No question is open. Walk the valley and look at the ground: every place has a story, and most of it is still lying about.'}</p>`;
    const answered = solved.length ? `<h2>Answered</h2><ul class="lb-caselist">${solved.map(told).join('')}</ul>` : '';
    if (solved.length + open.length + sealed.length > 7) return { flow: `${asked}${openList}${sealedList}${answered}` };
    return { left: `${asked}${openList}`, right: `${sealedList}${answered}` || blank('redOak', 'Answers go here', 'Find the clues, choose the idea you believe, and argue it. Each answer brings a page out of Maren’s notebook, and often something of hers to carry.') };
  }

  /* ---------- one question ---------- */

  private draft(id: string): Draft {
    let d = this.drafts.get(id);
    if (!d) this.drafts.set(id, (d = { hypothesis: null, pins: new Set(), verdict: null }));
    return d;
  }

  private heading(c: StoryCase): string {
    const place = this.desk.ctx.expedition.logbook.entry(c.place, 'place');
    const status = this.desk.ctx.expedition.cases.progress(c.id).status;
    return `<div ${this.desk.item(`c:${c.id}:${status}`)}><h2 class="lb-name" tabindex="-1">${esc(c.title)}</h2>${place ? go(`place:${c.place}`, esc(place.name), 'bk-link lb-quiet') : '<span class="lb-quiet">The whole valley</span>'}</div>`;
  }

  private casePage(c: StoryCase): Spread {
    const { expedition, canReadCore } = this.desk.ctx;
    const { cases, logbook } = expedition;
    const p = cases.progress(c.id);
    const s = cases.state(c.id);
    const d = this.draft(c.id);
    const v = d.verdict;
    const ideas = shuffled(c).map((h, i) => {
      const refuted = s.refuted.includes(h.id);
      return `<li><button type="button" class="lb-idea ${refuted ? 'refuted' : ''} ${d.hypothesis === h.id ? 'active' : ''}" data-act="idea" data-arg="${esc(h.id)}" aria-pressed="${d.hypothesis === h.id}">
        <span>${String.fromCharCode(65 + i)}</span><b>${esc(h.text)}</b>${refuted ? '<em>argued, did not hold</em>' : ''}</button></li>`;
    }).join('');
    const clue = (id: string) => {
      const e = logbook.entry(id);
      const isCore = id === CORE_CLUE;
      const have = p.found.includes(id);
      const task = taskFor(this.desk, c, id);
      if (!have) {
        const able = isCore && p.status !== 'unopened' && canReadCore(c.id);
        if (able) return `<button type="button" class="lb-clue core" data-act="core" data-arg="${esc(c.id)}"><span class="lb-rings"></span><b>Read a tree core here</b></button>`;
        const text = task?.text ?? (e ? logbook.hint(e) : 'Something else');
        return `<div class="lb-clue missing${task?.lacking ? ' lacking' : ''}">${task?.key ? `<kbd title="${esc(task.tool)}">${task.key}</kbd>` : ''}<p>${esc(text)}</p></div>`;
      }
      const b = v?.clues.find((k) => k.id === id)?.bearing;
      const pinned = d.pins.has(id);
      const picture = isCore ? '<span class="lb-rings"></span>' : e ? `<canvas data-sketch="${esc(e.key)}"></canvas>` : this.measured(c, id);
      return `<button type="button" class="lb-clue ${pinned ? 'pinned' : ''} ${b ?? ''}" data-act="pin" data-arg="${esc(id)}" aria-pressed="${pinned}">
        ${picture}<b>${esc(cases.clueName(id))}</b>${b ? `<em>${b === 'supports' ? 'fits' : b === 'contradicts' ? 'does not fit' : 'could be either'}</em>` : ''}</button>`;
    };
    // What has been found comes first; the rest says what there is to do.
    const missing = missingFrom(this.desk, c).map((m) => m.id);
    const ids = [...c.clues, ...(c.core ? [CORE_CLUE] : [])].filter((id) => !missing.includes(id)).concat(missing);
    const chosen = c.hypotheses.find((h) => h.id === d.hypothesis);
    const enoughPins = Math.min(MIN_PINNED, c.clues.length);
    const can = p.status === 'ready' && chosen && d.pins.size >= enoughPins;
    return {
      crumbs: [[c.title, null]],
      left: `${this.heading(c)}<p class="lb-intro">${this.desk.words.text(c.intro)}</p><p class="lb-question">${esc(c.question)}</p><ol class="lb-ideas">${ideas}</ol>${v ? this.against(v) : ''}`,
      right: `<div class="lb-board" data-count="${ids.length}"><svg class="lb-threads" aria-hidden="true"></svg>
          <div class="lb-theory">${chosen ? esc(chosen.text) : 'Your idea goes here'}</div><div class="lb-clues">${ids.map(clue).join('')}</div></div>
        <div class="lb-actions"><span class="lb-quiet">${p.found.filter((k) => k !== CORE_CLUE).length} of ${c.clues.length} clues found</span>
          <button type="button" class="lb-primary" data-act="argue" ${can ? '' : 'disabled'}>Make the case</button></div>
        ${v ? this.verdict(v) : `<p class="lb-hint">${this.advice(c, !!chosen, d.pins.size, enoughPins)}</p>`}`,
    };
  }

  private advice(c: StoryCase, chosen: boolean, pinned: number, enough: number): string {
    const p = this.desk.ctx.expedition.cases.progress(c.id);
    if (p.status !== 'ready') {
      const more = p.needed - p.found.length;
      if (more <= 0) return 'Nearly. One of the things still to do has nothing else that can stand in for it.';
      return `Find ${plural(more, 'more clue')} before you argue a case. What there is to do is on the cards.`;
    }
    if (!chosen) return 'Choose the idea you believe, on the left.';
    return pinned < enough ? `Pin at least ${enough === 1 ? 'one clue' : `${enough} clues`} that support it.` : 'Does every clue you pinned fit? Then make your case.';
  }

  private verdict(v: Verdict): string {
    const lines = v.clues.some((k) => k.bearing === 'contradicts');
    return `<div class="lb-verdict ${v.outcome}" role="status"><h3>${v.outcome === 'wrong' ? 'That does not hold' : 'Not enough to go on'}</h3><p>${esc(v.feedback)}</p>
      ${v.unexplained.filter((u) => !lines || !u.startsWith('Your own evidence')).map((u) => `<p class="lb-open">${esc(u)}</p>`).join('')}</div>`;
  }

  /** What the idea ran up against, under the ideas themselves. The stamps on the cards already say what fits. */
  private against(v: Verdict): string {
    const list = v.clues.filter((k) => k.bearing === 'contradicts');
    if (!list.length) return '';
    // The first sentence or two of each; the rest is on the clue's own page.
    const brief = (s: string) => /^.{40,}?[.!?](?= |$)/.exec(s)?.[0] ?? s;
    return `<h3>What stands against it</h3><ul class="bk-against">${list.slice(0, 3).map((k) => `<li><b>${esc(k.name)}.</b> ${esc(brief(k.text.replace(/^Does not fit\. ?/, '')))}</li>`).join('')}</ul>`;
  }

  /** The card for something measured. */
  private measured(c: StoryCase, id: string): string {
    const task = this.desk.ctx.expedition.survey(c.id).find((s) => id.endsWith(`.${s.task.id}`))?.task;
    return `<span class="bk-measure">${task?.tool ? picture(task.tool, { size: 72 }) : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 5.5l2 6.5-2 6.5-2-6.5z"/></svg>'}</span>`;
  }

  /* ---------- answered ---------- */

  private solvedPage(c: StoryCase): Spread {
    const { cases, logbook } = this.desk.ctx.expedition;
    const s = cases.state(c.id);
    const h = c.hypotheses.find((x) => x.id === s.solved?.hypothesis);
    const wrong = s.refuted.flatMap((r) => c.hypotheses.find((x) => x.id === r)?.text ?? []);
    const proof = (s.solved?.clues ?? []).map((id) => {
      const e = logbook.entry(id);
      const name = esc(cases.clueName(id));
      return e ? go(`entry:${e.key}`, `<canvas data-sketch="${esc(e.key)}" aria-hidden="true"></canvas><b>${name}</b>`, 'bk-thumb') : `<div class="bk-thumb">${id === CORE_CLUE ? '<span class="lb-rings"></span>' : this.measured(c, id)}<b>${name}</b></div>`;
    }).join('');
    const { tool, reveals, page } = c.reward;
    const left = [
      tool ? `her ${esc(toolRecord(tool)?.name.toLowerCase() ?? tool)}` : '',
      ...(reveals ?? []).map((id) => `the way to ${go(`place:${id}`, esc(logbook.entry(id, 'place')?.name.replace(/^The /, 'the ') ?? id), 'bk-link')}${this.desk.told(`p:${id}`)}`),
    ].filter(Boolean);
    const reward = left.length ? `<p class="bk-reward">It brought you ${left.length > 1 ? `${left.slice(0, -1).join(', ')} and ${left[left.length - 1]}` : left[0]}.</p>` : '';
    return {
      crumbs: [[c.title, null]],
      left: `${this.heading(c)}<p class="lb-question">${esc(c.question)}</p>
        <div class="lb-verdict solved"><h3>${esc(h?.text ?? 'Answered')}</h3><p>${this.desk.words.text(h?.feedback)}</p><p>${this.desk.words.text(c.explanation)}</p></div>
        <h3>On this evidence</h3><div class="bk-strip tight">${proof}</div>
        ${wrong.length ? `<p class="lb-quiet">At first you thought: “${esc(wrong[0].replace(/\.$/, ''))}.”</p>` : ''}`,
      right: page ? `<div ${this.desk.item(`m:${c.id}`)} class="bk-found">${hand(page, 'From Maren’s notebook')}</div>${reward}` : reward || '<p></p>',
    };
  }

  /* ---------- a tree core ---------- */

  private corePage(c: StoryCase): Spread {
    const { expedition } = this.desk.ctx;
    const name = c.core?.species ? expedition.logbook.entry(c.core.species, 'flora')?.name : undefined;
    const read = expedition.cases.state(c.id).coreRead;
    return {
      crumbs: [[c.title, `case:${c.id}`], ['A core', null]],
      wide: `<h2 tabindex="-1">Core from ${name ? `an old ${esc(name.toLowerCase())}` : 'an old tree'}</h2>
        <p>Each pale band and dark line is one year. A tree crowded by its neighbours lays down thin rings; take the neighbours away and the rings widen within a year or two. <b>Find the ring where growth suddenly jumped</b>, and click it.</p>
        <div class="lb-corehost"></div><div class="bk-row">${go(`case:${c.id}`, 'Take this to the evidence board', `lb-primary bk-core-done${read ? '' : ' hidden'}`)}</div>`,
    };
  }

  paint(root: HTMLElement, route: Route): void {
    this.core?.dispose();
    this.core = null;
    const host = root.querySelector<HTMLElement>('.lb-corehost');
    const c = this.case(route);
    if (host && c?.core) {
      let read = this.desk.ctx.expedition.cases.state(c.id).coreRead;
      this.core = new CoreView(host, generateRings(coreFromCase(c.core, c.id)), {
        onMark: (score) => {
          if (!score.hit || read) return;
          read = true;
          this.desk.ctx.readCore(c.id);
          this.draft(c.id).verdict = null;
          root.querySelector('.bk-core-done')?.classList.remove('hidden');
        },
      });
      this.core.element.querySelector('canvas')?.focus({ preventScroll: true });
    }
    this.thread(root);
  }

  leave(): void {
    this.core?.dispose();
    this.core = null;
  }

  key(e: KeyboardEvent): boolean {
    return this.core?.key(e) ?? false;
  }

  /** Red thread from the idea to each pinned clue. */
  private thread(root: HTMLElement): void {
    const board = root.querySelector<HTMLElement>('.lb-board');
    const svg = board?.querySelector('svg.lb-threads');
    if (!board || !svg) return;
    const at = board.getBoundingClientRect();
    if (!at.width) return;
    svg.setAttribute('viewBox', `0 0 ${at.width} ${at.height}`);
    const theory = board.querySelector('.lb-theory')!.getBoundingClientRect();
    const x0 = theory.left + theory.width / 2 - at.left;
    const y0 = theory.bottom - at.top - 5;
    svg.innerHTML = [...board.querySelectorAll('.lb-clue.pinned')].map((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2 - at.left;
      const y = r.top - at.top + 5;
      const c = el.classList.contains('contradicts') ? 'against' : '';
      return `<path class="${c}" d="M${x0},${y0} Q${(x0 + x) / 2},${(y0 + y) / 2 + 14} ${x},${y}"/><circle class="${c}" cx="${x}" cy="${y}" r="4.5"/>`;
    }).join('') + `<circle cx="${x0}" cy="${theory.top - at.top + 5}" r="4.5"/>`;
  }

  /* ---------- Maren's pages ---------- */

  private lettersPage(id: string): Spread {
    const { letters } = this;
    if (!letters.length) return { left: blank('beech', 'Maren’s pages', 'Loose pages from an older notebook turn up as you work out what happened in each place.'), right: '' };
    const open = letters.find((l) => l.id === id) ?? letters.find((l) => this.desk.newness.isNew(`m:${l.id}`)) ?? letters[letters.length - 1];
    const { expedition } = this.desk.ctx;
    const isCase = (l: Letter) => !!expedition.cases.get(l.id);
    const isTrip = (l: Letter) => !!expedition.trips.get(l.id);
    const part = (title: string, list: readonly Letter[]) => (list.length ? `<h3>${title}</h3><ul class="bk-letters">${list.map((l) => `<li>${go(`letters:${l.id}`, `${esc(l.title)}${this.desk.dot(`m:${l.id}`)}`, l.id === open.id ? 'active' : '', l.id === open.id ? 'aria-current="true"' : '')}</li>`).join('')}</ul>` : '');
    const earned = isCase(open) ? `<p class="bk-reward">She left this at ${go(`case:${open.id}`, `“${esc(open.title)}”`, 'bk-link')}, for whoever worked it out.</p>` : isTrip(open) ? `<p class="bk-reward">Her own note on the field trip ${go(`trip:${open.id}`, `“${esc(open.title)}”`, 'bk-link')}.</p>` : '';
    return {
      crumbs: [['Maren’s pages', null]],
      left: `<header class="lb-head"><h2 tabindex="-1">Maren’s pages</h2><span class="lb-quiet">${plural(letters.length, 'page')}</span></header>
        ${part('For the questions you answered', letters.filter(isCase))}${part('For the field trips you finished', letters.filter(isTrip))}${part('At the end', letters.filter((l) => !isCase(l) && !isTrip(l)))}`,
      right: `<div ${this.desk.item(`m:${open.id}`)} class="bk-found">${hand(open.text, open.title)}</div>${earned}`,
    };
  }

  /* ---------- acting ---------- */

  act(name: string, arg: string, route: Route): Outcome {
    if (name === 'case') return `case:${arg}`;
    if (name === 'core') return `core:${arg}`;
    const c = this.case(route);
    if (!c) return false;
    const d = this.draft(c.id);
    switch (name) {
      case 'idea':
        d.hypothesis = d.hypothesis === arg ? null : arg;
        d.verdict = null;
        return true;
      case 'pin':
        if (!d.pins.delete(arg)) d.pins.add(arg);
        d.verdict = null;
        return true;
      case 'argue':
        if (d.hypothesis) d.verdict = this.desk.ctx.solve(c.id, d.hypothesis, [...d.pins]);
        return true;
      default:
        return false;
    }
  }

  beside(route: Route, by: number): Route | null {
    const page = pageOf(route);
    const list = page === 'letters' ? this.letters.map((l) => l.id) : page === 'case' ? this.desk.ctx.expedition.openCases.map((c) => c.id) : [];
    const i = list.indexOf(argOf(route));
    const to = list[i + by];
    return i < 0 || !to ? null : `${page}:${to}`;
  }
}
