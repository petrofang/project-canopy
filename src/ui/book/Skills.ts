/** What the player has learned to do: the field crafts, Maren's field trips, every lesson, and the words. */
import { CRAFTS, type Craft } from '../../nature/Crafts';
import { plainName } from '../../nature/FieldBook';
import { capital, words } from '../../nature/Insight';
import { whenFor } from '../../nature/Suggest';
import type { Trip, TripStep } from '../../nature/Trips';
import type { BookItem, Desk, Outcome, Section, Spread } from './Desk';
import { blank, esc, go, hand, lower, plural, sourcesLine } from './html';
import { LESSON_GROUPS, lessonRoute, subjectsOf, type LessonGroup, type LessonPage } from './lessons';
import { argOf, pageOf, type Route } from './route';
import type { Findable } from './search';

/** Bearings taken and places reached by skill, for the compass pages. */
export interface WayNotes {
  bearings: Array<{ day: number; text: string }>;
  feats: Array<{ day: number; text: string }>;
}

/** Lessons that go with each craft. */
const TAUGHT: Partial<Record<Craft['id'], LessonGroup[]>> = { way: ['compass', 'map', 'sky'], sky: ['weather'], mammals: ['tracks', 'camera'] };
const WAITING = 'Maren left assignments for whoever came after her. The first will turn up once you have answered a question of hers.';

export class Skills implements Section {
  readonly id = 'skills' as const;
  readonly label = 'Skills';
  private readonly desk: Desk;
  private readonly way: () => WayNotes;

  constructor(desk: Desk, way: () => WayNotes) {
    this.desk = desk;
    this.way = way;
  }

  private get lessons(): LessonPage[] {
    return this.desk.ctx.lessons();
  }

  private get trips(): Trip[] {
    const { trips, offeredTrips } = this.desk.ctx.expedition;
    const order = { under_way: 0, waiting: 1, done: 2 };
    return [...offeredTrips].sort((a, b) => Number(trips.hand === b.id) - Number(trips.hand === a.id) || order[trips.status(a.id)] - order[trips.status(b.id)] || this.soon(a) - this.soon(b));
  }

  leaves(): Array<{ route: Route; label: string }> {
    const out = [{ route: 'skills', label: 'Crafts' }];
    if (this.trips.length) out.push({ route: 'trips', label: 'Field trips' });
    out.push({ route: 'lessons', label: 'Lessons' }, { route: 'words', label: 'Words' });
    return out;
  }

  title(route: Route): string {
    const arg = argOf(route);
    switch (pageOf(route)) {
      case 'craft': return CRAFTS.find((c) => c.id === arg)?.name ?? 'Skills';
      case 'trips': return 'Field trips';
      case 'trip': return this.desk.ctx.expedition.trips.get(arg)?.title ?? 'Field trips';
      case 'lessons': return this.lessons.find((l) => l.key === arg)?.title ?? 'Lessons';
      case 'words': return 'Words';
      default: return 'Skills';
    }
  }

  private tripKey(t: Trip): string {
    return `t:${t.id}:${this.desk.ctx.expedition.trips.status(t.id) === 'done' ? 'done' : 'offered'}`;
  }

  items(): BookItem[] {
    const { crafts, offeredTrips } = this.desk.ctx.expedition;
    return [
      ...CRAFTS.flatMap((c) => (crafts.level(c.id) ? [{ key: `k:${c.id}:${crafts.level(c.id)}`, label: c.steps[crafts.level(c.id) - 1].title, route: `craft:${c.id}` }] : [])),
      ...offeredTrips.map((t) => ({ key: this.tripKey(t), label: t.title, route: `trip:${t.id}` })),
      ...this.lessons.map((l) => ({ key: `l:${l.key}`, label: l.title, route: lessonRoute(l.key) })),
    ];
  }

  findables(): Findable[] {
    const { crafts, offeredTrips } = this.desk.ctx.expedition;
    const group = (id: LessonGroup) => LESSON_GROUPS.find((g) => g.id === id)!.label;
    return [
      { sort: 'Page', name: 'Skills', words: 'crafts progress rank learned', route: 'skills' },
      ...CRAFTS.map((c) => ({ sort: 'Craft', name: c.name, words: `${c.about} ${c.steps.slice(0, crafts.level(c.id) + 1).map((s) => `${s.title} ${s.gives} ${s.how}`).join(' ')}`, note: c.about, route: `craft:${c.id}` })),
      ...offeredTrips.map((t) => ({ sort: 'Field trip', name: t.title, words: `maren assignment ${t.maren} ${t.steps.map((s) => s.text).join(' ')}`, note: t.steps[0].short, route: `trip:${t.id}` })),
      ...this.lessons.map((l) => ({ sort: 'Lesson', name: l.title, words: `${group(l.group)} ${l.group} ${l.passages.map((p) => `${p.lead ?? ''} ${p.text}`).join(' ')}`, note: group(l.group), route: lessonRoute(l.key) })),
      ...this.desk.words.terms.map((t) => ({ sort: 'Word', name: t.term, words: 'meaning glossary', note: t.meaning, route: `words:${t.term}` })),
    ];
  }

  spread(route: Route): Spread {
    const arg = argOf(route);
    switch (pageOf(route)) {
      case 'craft': {
        const c = CRAFTS.find((x) => x.id === arg);
        return c ? this.craftPage(c) : this.index();
      }
      case 'trips': return this.tripsPage();
      case 'trip': {
        const t = this.desk.ctx.expedition.trips.get(arg);
        return t ? this.tripPage(t) : this.tripsPage();
      }
      case 'lessons': return this.lessonsPage(arg);
      case 'words': return this.wordsPage(arg);
      default: return this.index();
    }
  }

  private groupIsNew(list: readonly LessonPage[]): string {
    return list.some((l) => this.desk.newness.isNew(`l:${l.key}`)) ? '<i class="bk-new" role="img" aria-label="new"></i>' : '';
  }

  /* ---------- the head of the section ---------- */

  private index(): Spread {
    const { crafts, rank } = this.desk.ctx.expedition;
    const rows = CRAFTS.map((c) => {
      const n = crafts.level(c.id);
      const next = crafts.next(c.id);
      const best = n ? c.steps[n - 1] : null;
      return `<li>${go(`craft:${c.id}`, `<b>${esc(c.name)}${n ? this.desk.dot(`k:${c.id}:${n}`) : ''}</b><span class="pp-notches" role="img" aria-label="${words(n)} of ${words(c.steps.length)} steps">${c.steps.map((_, i) => `<i class="${i < n ? 'cut' : ''}"></i>`).join('')}</span>
        <span>${best ? `${esc(best.title)}${next ? `<em>. Next, ${esc(lower(next.title))}</em>` : ''}` : esc(c.about)}</span>`)}</li>`;
    }).join('');
    const all = this.lessons;
    const groups = LESSON_GROUPS.map((g) => {
      const list = all.filter((l) => l.group === g.id);
      return list.length ? `<li>${go(`lessons:${g.id}`, `<b>${g.label}${this.groupIsNew(list)}</b><span class="lb-lead"></span><span class="lb-count">${plural(list.length, 'lesson')}</span>`)}</li>` : '';
    }).join('');
    const offered = this.trips;
    const field = offered.length
      ? `<h2>${go('trips', 'Field trips', 'bk-link')}</h2><ul class="lb-index">${offered.slice(0, 5).map((t) => this.tripRow(t)).join('')}</ul>${offered.length > 5 ? `<p class="lb-quiet">${go('trips', `And ${offered.length - 5} more`, 'bk-link')}</p>` : ''}`
      : `<h2>Field trips</h2><p class="lb-quiet">${WAITING}</p>`;
    return {
      left: `<header class="lb-head"><h2 tabindex="-1">What you can see now</h2><span class="lb-quiet">${esc(rank.title)}</span></header><ul class="pp-crafts">${rows}</ul>${rank.next ? `<p class="lb-quiet">${esc(rank.next)}.</p>` : ''}`,
      right: `<h2>${go('lessons', 'What you have been taught', 'bk-link')}</h2><ul class="lb-index">${groups}<li>${go('words', `<b>Words of the trade</b><span class="lb-lead"></span><span class="lb-count">${plural(this.desk.words.terms.length, 'word')}</span>`)}</li></ul>${field}`,
    };
  }

  /* ---------- crafts ---------- */

  private craftPage(c: Craft): Spread {
    const { crafts } = this.desk.ctx.expedition;
    const n = crafts.level(c.id);
    const next = crafts.next(c.id);
    const earned = c.steps.slice(0, n).map((s) => `<div class="lb-fact"><h3>${esc(s.title)}</h3><p>${esc(s.gives)}</p></div>`).join('');
    const needs = next ? crafts.needs(next).map((s) => `<li class="${s.met ? 'met' : ''}">${esc(s.text)}${!s.met && s.want > 1 && s.have ? ` <em>${capital(words(s.have))} so far.</em>` : ''}</li>`).join('') : '';
    const later = c.steps.slice(n + 1).map((s) => `<li>${esc(s.title)}</li>`).join('');
    const lessons = (TAUGHT[c.id] ?? []).filter((g) => this.lessons.some((l) => l.group === g));
    return {
      crumbs: [[c.name, null]],
      left: `<h2 class="lb-name" tabindex="-1" ${this.desk.item(`k:${c.id}:${n}`)}>${esc(c.name)}</h2><p class="lb-question">${esc(c.about)}</p>
        ${earned || '<p class="lb-quiet">You see what anybody would see. That changes sooner than you would think.</p>'}`,
      right: `${next ? `<h2>${esc(next.title)}</h2><p>${this.desk.words.text(next.how)}</p><h3>What would get you there</h3><ul class="pp-needs">${needs}</ul><p class="bk-pencil">Then: ${esc(lower(next.gives))}</p>` : `<h2>As far as a book can take you</h2><p>${esc(c.steps[c.steps.length - 1].how)}</p>`}
        ${later ? `<h3>Further on</h3><ul class="pp-laterlist">${later}</ul>` : ''}${lessons.length ? `<h3>Lessons that help</h3><p>${lessons.map((g) => go(`lessons:${g}`, LESSON_GROUPS.find((x) => x.id === g)!.label, 'bk-link')).join(', ')}</p>` : ''}`,
    };
  }

  /* ---------- field trips ---------- */

  /** 0 when some step could be met now, 3 in the wrong season for all of them. */
  private soon(t: Trip): number {
    const now = this.desk.ctx.now();
    return Math.min(...t.steps.map((s) => whenFor(s, now)?.soon ?? 3));
  }

  /** When a waiting trip is best begun. */
  private season(t: Trip): string {
    const seasons = t.steps[0].seasons ?? [];
    if (!seasons.length) return 'Any time';
    return whenFor(t.steps[0], this.desk.ctx.now()) ? 'Now would do' : `For ${seasons.join(' or ')}`;
  }

  private tripRow(t: Trip): string {
    const { trips } = this.desk.ctx.expedition;
    const status = trips.status(t.id);
    const steps = t.steps.filter((s) => trips.stepDone(t, s)).length;
    const begun = steps ? `${capital(words(steps))} of ${words(t.steps.length)} done` : 'Begun';
    const note = trips.hand === t.id ? 'In hand' : status === 'done' ? 'Done' : status === 'under_way' ? begun : this.season(t);
    const key = this.tripKey(t);
    return `<li class="${status}" ${this.desk.item(key)}>${go(`trip:${t.id}`, `<b>${esc(t.title)}${this.desk.dot(key)}</b><span class="lb-lead"></span><span class="lb-count">${note}</span>`)}</li>`;
  }

  private tripsPage(): Spread {
    const { trips } = this;
    const crumbs: Spread['crumbs'] = [['Field trips', null]];
    if (!trips.length) return { crumbs, left: `<h2 tabindex="-1">Field trips</h2><p class="lb-quiet">${WAITING}</p>`, right: '' };
    const { trips: book } = this.desk.ctx.expedition;
    const part = (title: string, status: string, note: string) => {
      const list = trips.filter((t) => book.status(t.id) === status);
      return list.length ? `<h2 tabindex="-1">${title}</h2><p class="lb-quiet">${note}</p><ul class="bk-trips">${list.map((t) => `<li><ul class="lb-index">${this.tripRow(t)}</ul><p>${esc(t.steps[0].text)}</p></li>`).join('')}</ul>` : '';
    };
    const begun = part('Under way', 'under_way', 'There is no hurry. What counts is kept.');
    const waiting = part('Waiting', 'waiting', 'Maren’s unfinished assignments. Take one on, and what you do afterwards counts.');
    const done = part('Finished', 'done', 'Her own note on each is among her pages.');
    if (trips.length > 6) return { crumbs, flow: `${begun}${waiting}${done}` };
    return {
      crumbs,
      left: begun || waiting,
      right: `${begun ? waiting : ''}${done}` || blank('alder', 'Those you finish go here', 'Each is a small version of a count that real people make every year, and Maren wrote a page about her own attempt at every one.'),
    };
  }

  private tripPage(t: Trip): Spread {
    const { trips, logbook } = this.desk.ctx.expedition;
    const status = trips.status(t.id);
    const step = (s: TripStep) => {
      const got = trips.got(t.id, s.id).length;
      const met = trips.stepDone(t, s);
      return `<li class="${met ? 'met' : ''}">${esc(s.text)}${!met && got ? ` <em>${capital(words(got))} so far.</em>` : ''}</li>`;
    };
    const p = t.programme;
    const choice = trips.choice(t.id);
    const tree = choice && logbook.entry(choice.id);
    const notes = [...new Map(trips.notes(t.id).map((x) => [x.key, x])).values()];
    const said = notes.slice(0, 16).map((x) => `${go(`entry:${x.key}`, esc(plainName(logbook.nameOf(x.key))), 'bk-link')} <span>day ${x.day}</span>`).join(', ');
    const inHand = trips.hand === t.id;
    const press = (act: string, text: string, cls = 'lb-primary') => `<button type="button" class="${cls}" data-act="${act}" data-arg="${t.id}">${text}</button>`;
    const action = status === 'waiting' ? press('pp-take', 'Take this on')
      : status === 'under_way' ? `${press(inHand ? 'pp-put' : 'pp-take', inHand ? 'Put it back in the book' : 'Take it in hand')}${choice ? press('pp-again', 'Choose another tree', 'bk-plain') : ''}` : '';
    const when = status === 'done' ? '' : this.soon(t) >= 3 ? 'It is the wrong time of year for the rest of it. It will keep.' : status === 'waiting' ? 'Only what you do after taking it on will count. There is no hurry, and nothing to lose.' : inHand ? 'The next thing to do is in the corner of your eye as you walk.' : '';
    return {
      crumbs: [['Field trips', 'trips'], [t.title, null]],
      left: `<h2 class="lb-name" tabindex="-1" ${this.desk.item(this.tripKey(t))}>${esc(t.title)}</h2>${hand(t.maren)}<ol class="pp-needs">${t.steps.map(step).join('')}</ol>
        ${tree ? `<p class="lb-quiet">Your tree is a ${go(`entry:${tree.key}`, esc(plainName(tree.name)), 'bk-link')}.</p>` : ''}${action ? `<div class="bk-row">${action}</div>` : ''}${when ? `<p class="lb-quiet">${when}</p>` : ''}`,
      right: `${status === 'done' ? `<h3>What she wrote about her own</h3>${hand(t.after)}` : ''}
        ${p ? `<h2>${status === 'done' ? 'How it is really done' : 'Where it comes from'}</h2><p><b>${esc(p.name)}</b>, ${esc(p.by)}.</p><p>${esc(p.how)}</p><p class="bk-pencil">${esc(p.here)}</p>` : '<h2>Where it comes from</h2><p>Nobody runs this one. She made it up, or somebody taught it to her when she was seven.</p>'}
        ${said ? `<h3>Written down on this trip</h3><p class="bk-more">${said}</p>` : ''}${p ? sourcesLine(p.sources, p.verified) : ''}`,
    };
  }

  /* ---------- lessons ---------- */

  private lessonsPage(arg: string): Spread {
    const all = this.lessons;
    const fresh = (l: LessonPage) => this.desk.newness.isNew(`l:${l.key}`);
    const open = all.find((l) => l.key === arg);
    const group = LESSON_GROUPS.find((g) => g.id === (open?.group ?? arg.split('/')[0])) ?? LESSON_GROUPS.find((g) => all.some((l) => l.group === g.id && fresh(l))) ?? LESSON_GROUPS[0];
    const list = all.filter((l) => l.group === group.id);
    const lesson = open ?? list.find(fresh) ?? list[0];
    const groups = LESSON_GROUPS.filter((g) => g.id !== 'camera' || all.some((l) => l.group === 'camera')).map((g) => {
      const mine = all.filter((l) => l.group === g.id);
      return go(`lessons:${g.id}`, `${g.label}${mine.length ? `<small>${mine.length}</small>` : ''}${this.groupIsNew(mine)}`, `${g === group ? 'active' : ''}${mine.length ? '' : ' none'}`, g === group ? 'aria-current="true"' : '');
    }).join('');
    const titles = list.map((l) => `<li>${go(lessonRoute(l.key), `${esc(l.title)}${this.desk.dot(`l:${l.key}`)}`, l === lesson ? 'active' : '', l === lesson ? 'aria-current="true"' : '')}</li>`).join('');
    return {
      crumbs: [['Lessons', 'lessons'], [group.label, null]],
      turner: lesson && list.length > 1 ? `${list.indexOf(lesson) + 1} of ${list.length}` : undefined,
      left: `<header class="lb-head"><h2 tabindex="-1">What you have been taught</h2></header><nav class="bk-groups" aria-label="Kinds of lesson">${groups}</nav>
        ${titles ? `<ul class="bk-letters${list.length > (group.id === 'compass' ? 5 : 9) ? ' two' : ''}">${titles}</ul>` : ''}<p class="lb-quiet">${group.grows}</p>${group.id === 'compass' ? this.wayNotes() : ''}`,
      right: lesson ? this.lesson(lesson) : blank('elm', 'Nothing here yet', group.grows),
    };
  }

  private wayNotes(): string {
    const { feats, bearings } = this.way();
    const list = (title: string, rows: WayNotes['feats']) => (rows.length ? `<h3>${title}</h3><ul class="bk-diary">${rows.map((r) => `<li><span>Day ${r.day}</span>${esc(r.text)}</li>`).join('')}</ul>` : '');
    return `${list('Found by skill', feats)}${list('Bearings you have taken', bearings.slice(0, 6))}`;
  }

  private lesson(l: LessonPage): string {
    const see = subjectsOf(l.key).flatMap((key) => {
      const place = key.startsWith('place:');
      const e = this.desk.ctx.expedition.logbook.entry(place ? key.slice(6) : key, place ? 'place' : undefined);
      return e && this.desk.named(e) ? [go(place ? key : `entry:${e.key}`, esc(e.name), 'bk-link')] : [];
    });
    if (l.key === 'sky/moss') see.push(go('kinds:moss', 'The mosses you know', 'bk-link'));
    return `<article class="bk-lesson" ${this.desk.item(`l:${l.key}`)}><h2>${esc(l.title)}</h2>${l.passages.map((p) => `<p>${p.lead ? `<b>${esc(p.lead)}</b> ` : ''}${this.desk.words.text(p.text)}</p>`).join('')}
      ${see.length ? `<p class="bk-see"><i>See also</i> ${see.join(', ')}</p>` : ''}${sourcesLine(l.sources, l.verified)}</article>`;
  }

  /* ---------- words ---------- */

  private wordsPage(open: string): Spread {
    const { terms } = this.desk.words;
    return {
      crumbs: [['Words', null]],
      flow: `<header class="lb-head"><h2 tabindex="-1">Words of the trade</h2><span class="lb-quiet">${plural(terms.length, 'word')}</span></header><p class="lb-quiet">Anywhere in the book, a word with dots beneath it opens its meaning where it stands.</p>
        <dl class="lb-terms">${terms.map((t) => `<div${t.term === open ? ' class="open"' : ''}><dt>${esc(t.term)}</dt><dd>${esc(t.meaning)}</dd></div>`).join('')}</dl>`,
    };
  }

  /* ---------- acting ---------- */

  act(name: string, arg: string): Outcome {
    const { trips } = this.desk.ctx.expedition;
    if (name === 'pp-take') trips.take(arg, this.desk.ctx.now().day);
    else if (name === 'pp-put') trips.putAway();
    else if (name === 'pp-again') trips.chooseAgain(arg);
    else return false;
    this.desk.ctx.cue('write');
    return true;
  }

  beside(route: Route, by: number): Route | null {
    const page = pageOf(route);
    const arg = argOf(route);
    const around = <T>(list: readonly T[], i: number): T | null => (i < 0 || list.length < 2 ? null : list[(i + by + list.length) % list.length]);
    if (page === 'craft') return `craft:${around(CRAFTS, CRAFTS.findIndex((c) => c.id === arg))!.id}`;
    if (page === 'trip') {
      const to = around(this.trips, this.trips.findIndex((t) => t.id === arg));
      return to && `trip:${to.id}`;
    }
    if (page !== 'lessons') return null;
    const all = this.lessons;
    const at = all.findIndex((l) => l.key === arg);
    const to = all[Math.max(0, at < 0 ? all.findIndex((l) => l.group === (arg || LESSON_GROUPS[0].id)) : at) + by];
    return to ? lessonRoute(to.key) : null;
  }
}
