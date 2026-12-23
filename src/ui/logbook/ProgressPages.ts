/**
 * The part of the logbook about the player themselves: what they have learned to see, the field trips Maren left,
 * the surveys to be done at each site, and the book they are slowly writing. LogbookView prints what this returns.
 */
import { CRAFTS, type Craft } from '../../nature/Crafts';
import type { Expedition } from '../../nature/Expedition';
import { assemble, plainName, type Chapter } from '../../nature/FieldBook';
import { capital, words } from '../../nature/Insight';
import { suggest, whenFor, type Now } from '../../nature/Suggest';
import { toolRecord } from '../../nature/Toolkit';
import type { Trip, TripStep } from '../../nature/Trips';
import { toolGlyph } from '../Toolbar';
import './progress.css';

type View = { at: 'overview' } | { at: 'craft' | 'trip'; id: string } | { at: 'book'; sheet: number };

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const link = (url: string) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(new URL(url).hostname.replace(/^www\./, ''))}</a>`;
/** A page in Maren's hand, with her initials on their own line. */
function letter(text: string): string {
  const [, body, sign] = /^([\s\S]*?)\s+-\s+((?:[A-Z][\w.]*\.?\s*){1,3})$/.exec(text.trim()) ?? [null, text, ''];
  return `<blockquote class="pp-hand">${esc(body)}${sign ? `<cite>${esc(sign)}</cite>` : ''}</blockquote>`;
}

export class ProgressPages {
  private readonly expedition: Expedition;
  private readonly now: () => Now;
  private readonly keyFor: (tool: string) => string | null;
  private view: View = { at: 'overview' };

  constructor(expedition: Expedition, now: () => Now, keyFor: (tool: string) => string | null = () => null) {
    this.expedition = expedition;
    this.now = now;
    this.keyFor = keyFor;
  }

  reset(): void {
    this.view = { at: 'overview' };
  }

  /** Handles a click on one of these pages. False when it was not for them. */
  act(name: string, arg: string): boolean {
    const { trips } = this.expedition;
    switch (name) {
      case 'pp-craft': this.view = { at: 'craft', id: arg }; return true;
      case 'pp-trip': this.view = { at: 'trip', id: arg }; return true;
      case 'pp-book': this.view = { at: 'book', sheet: 0 }; return true;
      case 'pp-back': return this.back();
      case 'pp-take': trips.take(arg, this.now().day); return true;
      case 'pp-put': trips.putAway(); return true;
      case 'pp-again': trips.chooseAgain(arg); return true;
      case 'pp-turn': return this.turn(Number(arg));
      case 'pp-shelve':
        if (!assemble(this.expedition).wants.length) this.expedition.finishBook(this.now().day);
        return true;
      default: return false;
    }
  }

  back(): boolean {
    if (this.view.at === 'overview') return false;
    this.reset();
    return true;
  }

  turn(by: number): boolean {
    if (this.view.at !== 'book') return false;
    this.view = { at: 'book', sheet: Math.max(0, this.view.sheet + by) };
    return true;
  }

  html(): string {
    const v = this.view;
    if (v.at === 'craft') return this.craftPage(CRAFTS.find((c) => c.id === v.id)!);
    if (v.at === 'trip') return this.tripPage(this.expedition.trips.get(v.id)!);
    if (v.at === 'book') return this.bookPage(v.sheet);
    return this.overview();
  }

  /* ---------------------------------------------------------------- what next */

  /** A few things that would be interesting now, for the front of the logbook. */
  suggestions(): string {
    const list = suggest(this.expedition, this.now());
    if (!list.length) return '';
    return `<ul class="lb-hints pp-next">${list.map((s) => {
      const to = !s.link ? '' : s.link.page === 'case' ? `data-act="case-open" data-arg="${esc(s.link.id)}"` : s.link.page === 'entry' ? `data-act="entry" data-arg="${esc(s.link.id)}"` : `data-act="pp-${s.link.page}" data-arg="${esc(s.link.id)}"`;
      return `<li>${to ? `<button type="button" ${to}>${esc(s.text)}</button>` : esc(s.text)}</li>`;
    }).join('')}</ul>`;
  }

  /* ---------------------------------------------------------------- overview */

  private overview(): string {
    const { crafts, trips } = this.expedition;
    const rows = CRAFTS.map((c) => {
      const n = crafts.level(c.id);
      const next = crafts.next(c.id);
      const best = n ? c.steps[n - 1] : null;
      return `<li><button type="button" data-act="pp-craft" data-arg="${c.id}">
        <b>${esc(c.name)}</b><span class="pp-notches" aria-label="${words(n)} of ${words(c.steps.length)} steps">${c.steps.map((_, i) => `<i class="${i < n ? 'cut' : ''}"></i>`).join('')}</span>
        <span>${best ? esc(best.title) : 'Nothing yet.'}${next ? ` <em>Next: ${esc(plain(next.title))}</em>` : ' <em>All of it.</em>'}</span></button></li>`;
    }).join('');
    const offered = this.expedition.offeredTrips;
    const order = { under_way: 0, waiting: 1, done: 2 };
    const now = this.now();
    const sorted = [...offered].sort((a, b) => order[trips.status(a.id)] - order[trips.status(b.id)] || this.soon(a, now) - this.soon(b, now));
    const list = sorted.map((t) => {
      const status = trips.status(t.id);
      const steps = t.steps.filter((s) => trips.stepDone(t, s)).length;
      const note = status === 'done' ? 'Done' : status === 'under_way' ? (steps ? `${capital(words(steps))} of ${words(t.steps.length)} done` : 'Begun') : this.season(t, now);
      return `<li><button type="button" class="${status}" data-act="pp-trip" data-arg="${t.id}"><b>${esc(t.title)}</b><span class="lb-lead"></span><span class="lb-count">${trips.hand === t.id ? 'In hand' : note}</span></button></li>`;
    }).join('');
    const book = assemble(this.expedition);
    const written = book.chapters.length;
    return `
      <section class="lb-page"><header class="lb-head"><h2>What you can see now</h2></header>
        <p class="lb-quiet pp-intro">Nobody hands these out. They come from looking at different things, in different places and seasons.</p>
        <ul class="pp-crafts">${rows}</ul></section>
      <section class="lb-page"><header class="lb-head"><h2>Field trips</h2><span class="lb-quiet">${offered.length ? 'Maren’s unfinished assignments' : ''}</span></header>
        <ul class="lb-index pp-trips">${list || '<li class="lb-quiet lb-none">Maren left assignments for whoever came after her. The first will turn up once you have answered a question of hers.</li>'}</ul>
        <h2>Your own book</h2>
        <button type="button" class="pp-booklink" data-act="pp-book"><b>A Natural History of the Valley</b><span>${this.expedition.bookDay !== null ? `Finished on day ${this.expedition.bookDay}. It stands beside hers.` : written ? `${capital(words(written))} ${written === 1 ? 'chapter has' : 'chapters have'} something in ${written === 1 ? 'it' : 'them'} so far.` : 'Nothing in it yet.'}</span></button></section>`;
  }

  private soon(t: Trip, now: Now): number {
    return Math.min(...t.steps.map((s) => whenFor(s, now)?.soon ?? 3));
  }

  /** When a waiting trip is best begun. */
  private season(t: Trip, now: Now): string {
    const seasons = [...new Set(t.steps.flatMap((s) => s.seasons ?? []))];
    if (!seasons.length) return 'Any time';
    return this.soon(t, now) < 3 ? 'Now would do' : `For ${seasons.join(' or ')}`;
  }

  /* ---------------------------------------------------------------- one craft */

  private craftPage(c: Craft): string {
    const { crafts } = this.expedition;
    const n = crafts.level(c.id);
    const next = crafts.next(c.id);
    const earned = c.steps.slice(0, n).map((s) => `<div class="lb-fact"><h3>${esc(s.title)}</h3><p>${esc(s.gives)}</p></div>`).join('');
    const needs = next ? crafts.needs(next).map((s) => `<li class="${s.met ? 'met' : ''}">${esc(s.text)}${!s.met && s.want > 1 && s.have ? ` <em>${capital(words(s.have))} so far.</em>` : ''}</li>`).join('') : '';
    const later = c.steps.slice(n + 1).map((s) => `<li>${esc(s.title)}</li>`).join('');
    return `
      <section class="lb-page"><button type="button" class="lb-back" data-act="pp-back">‹ Crafts and trips</button>
        <h2 class="lb-name">${esc(c.name)}</h2><p class="lb-question pp-about">${esc(c.about)}</p>
        ${earned || '<p class="lb-quiet">You see what anybody would see. That changes sooner than you would think.</p>'}</section>
      <section class="lb-page">${next ? `<h2>${esc(next.title)}</h2><p class="pp-how">${esc(next.how)}</p><h3>What would get you there</h3><ul class="pp-needs">${needs}</ul>
        <p class="pp-gives"><i>Then:</i> ${esc(next.gives)}</p>` : `<h2>As far as a book can take you</h2><p class="pp-how">${esc(c.steps[c.steps.length - 1].how)}</p>`}
        ${later ? `<h3 class="pp-later">Further on</h3><ul class="pp-laterlist">${later}</ul>` : ''}</section>`;
  }

  /* ---------------------------------------------------------------- one trip */

  private tripPage(t: Trip): string {
    const { trips, logbook } = this.expedition;
    const status = trips.status(t.id);
    const step = (s: TripStep) => {
      const got = trips.got(t.id, s.id).length;
      const met = trips.stepDone(t, s);
      return `<li class="${met ? 'met' : ''}">${esc(s.text)}${!met && got ? ` <em>${capital(words(got))} so far.</em>` : ''}</li>`;
    };
    const p = t.programme;
    const choice = trips.choice(t.id);
    const notes = [...new Map(trips.notes(t.id).map((x) => [x.key, x])).values()];
    const said = notes.map((x) => `${esc(plainName(logbook.nameOf(x.key)))} <span>day ${x.day}</span>`).join(', ');
    const inHand = trips.hand === t.id;
    const action = status === 'waiting' ? `<button type="button" class="lb-primary" data-act="pp-take" data-arg="${t.id}">Take this on</button>`
      : status === 'under_way' ? `<button type="button" class="lb-primary" data-act="${inHand ? 'pp-put' : 'pp-take'}" data-arg="${t.id}">${inHand ? 'Put it back in the book' : 'Take it in hand'}</button>${choice ? `<button type="button" class="pp-plain" data-act="pp-again" data-arg="${t.id}">Choose another tree</button>` : ''}` : '';
    const now = this.now();
    const when = status === 'done' ? '' : this.soon(t, now) >= 3 ? `<p class="lb-quiet">It is the wrong time of year for the rest of it. It will keep.</p>` : status === 'waiting' ? '<p class="lb-quiet">Only what you do after taking it on will count. There is no hurry, and nothing to lose.</p>' : inHand ? '<p class="lb-quiet">The next thing to do is in the corner of your eye as you walk.</p>' : '';
    return `
      <section class="lb-page"><button type="button" class="lb-back" data-act="pp-back">‹ Crafts and trips</button>
        <h2 class="lb-name">${esc(t.title)}</h2>${letter(t.maren)}
        <ol class="pp-needs">${t.steps.map(step).join('')}</ol>
        ${choice ? `<p class="lb-quiet">Your tree is a ${esc(plainName(logbook.nameOf(choice.id)))}. Its page in the logbook shows where it stands.</p>` : ''}
        ${action ? `<div class="pp-actions">${action}</div>` : ''}${when}</section>
      <section class="lb-page">${status === 'done' ? `<h3>What she wrote about her own</h3>${letter(t.after)}` : ''}
        ${p ? `<h2>${status === 'done' ? 'How it is really done' : 'Where it comes from'}</h2><p class="pp-prog"><b>${esc(p.name)}</b>, ${esc(p.by)}.</p><p>${esc(p.how)}</p><p class="pp-here">${esc(p.here)}</p>` : '<h2>Where it comes from</h2><p>Nobody runs this one. She made it up, or somebody taught it to her when she was seven.</p>'}
        ${said ? `<h3 class="pp-later">Written down on this trip</h3><p class="pp-said">${said}</p>` : ''}
        ${p ? `<p class="lb-sources">${p.verified ? '<span class="lb-verified">✓ checked against its source</span>' : '<span class="lb-unverified">not yet checked</span>'} · ${p.sources.map(link).join(', ')}</p>` : ''}</section>`;
  }

  /* ---------------------------------------------------------------- the player's book */

  private bookPage(sheet: number): string {
    const book = assemble(this.expedition);
    const spreads = 1 + Math.ceil(book.chapters.length / 2);
    const at = Math.min(sheet, spreads - 1);
    this.view = { at: 'book', sheet: at };
    const pager = `<div class="lb-pager"><button type="button" data-act="pp-turn" data-arg="-1" ${at ? '' : 'disabled'} aria-label="Previous page">‹</button><span>${at + 1} of ${spreads}</span><button type="button" data-act="pp-turn" data-arg="1" ${at < spreads - 1 ? '' : 'disabled'} aria-label="Next page">›</button></div>`;
    if (at === 0) {
      const done = this.expedition.bookDay;
      return `
        <section class="lb-page pp-title"><button type="button" class="lb-back" data-act="pp-back">‹ Crafts and trips</button>
          <div><h1>A Natural History<br>of the Valley</h1><p>being what one person saw there,<br>and what they made of it</p><p class="lb-quiet">${done === null ? 'unfinished' : `finished on day ${done}`}</p></div></section>
        <section class="lb-page"><header class="lb-head"><h2>Chapters</h2>${pager}</header>
          <ol class="pp-chapters">${book.chapters.map((c) => `<li>${esc(c.title)}</li>`).join('')}${book.unwritten.map((t) => `<li class="blank">${esc(t)}</li>`).join('')}</ol>
          ${done !== null ? '<p class="lb-hint">It stands on the shelf beside hers. You can go on adding to it.</p>'
            : book.wants.length ? `<h3>Before it can stand on the shelf</h3><ul class="pp-needs">${book.wants.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`
              : '<p class="lb-hint">It is not complete. It says what you saw and why you think so, and somebody else could check it.</p><div class="pp-actions"><button type="button" class="lb-primary" data-act="pp-shelve">Put it on the shelf beside hers</button></div>'}</section>`;
    }
    const [a, b] = [book.chapters[(at - 1) * 2], book.chapters[(at - 1) * 2 + 1]];
    return `<section class="lb-page pp-chapter">${this.chapter(a, '')}</section><section class="lb-page pp-chapter">${b ? this.chapter(b, pager) : `<header class="lb-head"><span></span>${pager}</header>`}</section>`;
  }

  private chapter(c: Chapter, pager: string): string {
    const plates = c.plates.map((k) => `<canvas data-sketch="${esc(k)}" aria-hidden="true"></canvas>`).join('');
    const passages = c.passages.map((p) => (p.kind === 'claim' ? `<div class="pp-claim"><i>${esc(p.question)}</i><p>${esc(p.answer)}</p><small>${esc(p.grounds)}</small></div>` : p.kind === 'record' ? `<p><i>${esc(p.label)}.</i> ${esc(p.text)}</p>` : `<p>${esc(p.text)}</p>`)).join('');
    return `<header class="lb-head"><h2>${esc(c.title)}</h2>${pager}</header>${plates ? `<div class="pp-plates">${plates}</div>` : ''}${passages}`;
  }

  /* ---------------------------------------------------------------- site surveys, on the case pages */

  /** What there is to do at a case's site, with what has been done. */
  survey(caseId: string): string {
    const list = this.expedition.survey(caseId);
    if (!list.length) return '';
    return `<h3>At the site</h3><ul class="pp-needs pp-survey">${list.map(({ task, done, count, finding }) => {
      const key = task.tool ? this.keyFor(task.tool) : null;
      const tool = !task.tool ? '' : key ? `<kbd title="${esc(toolRecord(task.tool)?.name)}">${key}</kbd> ` : '';
      const wanting = task.tool && !key ? ` <em>You have no ${esc(plainTool(task.tool))} yet.</em>` : '';
      return `<li class="${done ? 'met' : ''}">${tool}${esc(finding ? `${finding}.` : task.text)}${done || !count ? wanting : ` <em>${capital(words(count))} so far.</em>`}</li>`;
    }).join('')}</ul>`;
  }

  /** The card for something measured, on the evidence board. */
  finding(id: string): string | null {
    const [caseId, taskId] = /^survey:(.+)\.(.+)$/.exec(id)?.slice(1) ?? [];
    const task = this.expedition.survey(caseId ?? '').find((s) => s.task.id === taskId)?.task;
    return task ? `<span class="pp-measure">${task.tool ? toolGlyph(task.tool) : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 5.5l2 6.5-2 6.5-2-6.5z"/></svg>'}</span>` : null;
  }

  /** Stories stood in front of and not yet readable. */
  sealed(): string {
    const list = this.expedition.sealedCases;
    if (!list.length) return '';
    return `<h3 class="pp-later">Stories you cannot read yet</h3><ul class="pp-sealed">${list.map((c) => `<li><b>${esc(c.title)}</b>${esc(c.tease)}</li>`).join('')}</ul>`;
  }
}

const plain = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const plainTool = (id: string) => toolRecord(id)?.name.toLowerCase() ?? id;
