/** The first spread: what day it is, the question in hand and what is still missing, and what would be worth doing. */
import { CORE_CLUE } from '../../nature/CaseFile';
import type { StoryCase } from '../../nature/Expedition';
import { suggest } from '../../nature/Suggest';
import { SEASON_LENGTH } from '../../sim/Seasons';
import { objectivesHtml } from './Brook';
import type { BookItem, Desk, Section, Spread } from './Desk';
import { blank, capital, esc, go, nth, plural } from './html';
import type { Route } from './route';
import { Depth } from './Newness';
import type { Findable } from './search';
import type { Sightings } from './Sightings';
import { missingFrom } from './clues';

/** What the sky is doing, in a few pencil lines. */
function vignette(sky: string, night: boolean): string {
  const sun = '<circle cx="34" cy="30" r="11"/><path d="M34 10v-6M34 56v-6M14 30H8M60 30h-6M20 16l-4-4M48 44l4 4M48 16l4-4M20 44l-4 4"/>';
  const moon = '<path d="M40 14a18 18 0 1 0 8 26 15 15 0 0 1-8-26z"/><path d="M66 14v6M63 17h6M78 34v4M76 36h4"/>';
  const cloud = '<path d="M30 52q-14 0-14-11 0-9 11-11 3-14 18-14 13 0 17 12 15-1 16 12 0 12-14 12z"/>';
  const falling = (mark: string) => [28, 42, 56, 70].map((x, i) => mark.replace(/X/g, String(x)).replace(/Y/g, String(58 + (i % 2) * 5))).join('');
  const drawn: Record<string, string> = {
    clear: night ? moon : sun,
    fair: `${night ? moon : sun}<path d="M52 56q-9 0-9-7 0-6 8-7 2-9 12-9 9 0 11 8 10 0 10 8 0 7-9 7z"/>`,
    overcast: `${cloud}<path d="M66 28q8-4 14 3 9 0 9 9 0 5-5 7"/>`,
    fog: '<path d="M12 24q10-5 20 0t20 0 20 0 14 0M8 36q10-5 20 0t20 0 20 0 18 0M14 48q10-5 20 0t20 0 20 0 12 0"/>',
    rain: cloud + falling('<path d="MX Yl-3 9"/>'),
    thunderstorm: `${cloud}<path d="M46 54l-8 13h9l-5 12"/>${falling('<path d="MX Yl-3 9"/>')}`,
    snow: cloud + falling('<path d="MX Ym-4 0h8m-6-3.5l4 7m0-7l-4 7"/>'),
    freezing_rain: cloud + falling('<path d="MX Yl-3 8m0 0h4"/>'),
  };
  return `<svg class="bk-sky" viewBox="0 0 96 84" aria-hidden="true">${drawn[sky] ?? drawn.fair}</svg>`;
}

export class Today implements Section {
  readonly id = 'today' as const;
  readonly label = 'Today';
  private readonly desk: Desk;
  private readonly naming: Sightings;
  /** Things in the other sections, so that new ones can be told of here. */
  private readonly elsewhere: () => BookItem[];

  constructor(desk: Desk, naming: Sightings, elsewhere: () => BookItem[]) {
    this.desk = desk;
    this.naming = naming;
    this.elsewhere = elsewhere;
  }

  title(): string {
    return 'Today';
  }

  items(): BookItem[] {
    return [];
  }

  findables(): Findable[] {
    return [{ sort: 'Page', name: 'Today', words: 'date weather suggestions what next now', note: 'The day, the question in hand and what is worth doing', route: 'today' }];
  }

  spread(): Spread {
    return { left: this.left(), right: this.right() };
  }

  private left(): string {
    const { ctx } = this.desk;
    const now = ctx.now();
    const night = now.hour < 5.5 || now.hour > 20;
    const date = `<header class="bk-date">${vignette(now.weather?.sky ?? 'fair', night)}<h1 tabindex="-1">Day ${now.day}</h1>
      <p>${capital(now.season)}, the ${nth(now.dayOfSeason)} of its ${SEASON_LENGTH} days</p><p class="lb-quiet">${[this.timeWords(now.hour), esc(now.weatherWords), now.weather ? `${Math.round(now.weather.tempC)} °C` : ''].filter(Boolean).join(' · ')}</p></header>`;
    const { lines } = ctx.almanac();
    const line = lines.length ? lines[now.day % lines.length].text : '';
    const almanac = line ? `<aside class="bk-slip"><h3>${go('year', 'From Maren’s almanac', 'bk-link')}</h3><p>${esc(line)}</p></aside>` : '';
    return `${date}${ctx.sim.flags.objectives ? `${objectivesHtml(this.desk, 3)}${this.question()}` : `${this.question()}${almanac}`}`;
  }

  private timeWords(hour: number): string {
    const h = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 6) * 10).padStart(2, '0')}`;
    return `about ${h}`;
  }

  private question(): string {
    const { expedition } = this.desk.ctx;
    const { x, z } = this.desk.ctx.now();
    const c = expedition.leadCase(x, z);
    if (!c) return `<div class="bk-hand done"><h2>No question open</h2><p>${expedition.sealedCases.length ? 'There are stories you have stood before and cannot read yet. They are under Mysteries.' : 'You have answered everything you have been asked. The valley will go on changing whether or not anybody asks.'}</p></div>`;
    const p = expedition.cases.progress(c.id);
    const ready = p.status === 'ready';
    return `<div class="bk-hand taped">
      <h3>The question in hand</h3><h2>${go(`case:${c.id}`, esc(c.title), 'bk-link')}</h2><p class="bk-asks">${esc(c.question)}</p>
      ${ready ? '<p>You have enough to argue it.</p>' : this.desk.ctx.sim.flags.objectives ? '' : this.missing(c)}
      <div class="bk-row">${go(`case:${c.id}`, ready ? 'Make your case' : 'Open the question', ready ? 'lb-primary' : 'bk-plain')}${this.where(c)}</div></div>`;
  }

  private where(c: StoryCase): string {
    const { expedition } = this.desk.ctx;
    const place = expedition.logbook.entry(c.place, 'place');
    if (!place) return '';
    return go(`place:${c.place}`, expedition.visited.has(c.place as never) ? esc(place.name) : `${esc(place.name)}, not yet visited`, 'bk-link lb-quiet');
  }

  private missing(c: StoryCase): string {
    const list = missingFrom(this.desk, c);
    const counsel = this.desk.ctx.expedition.reasoning.counsel(c.id, this.desk.ctx.now().season);
    if (counsel) return `<p>${esc(counsel)}</p>`;
    const p = this.desk.ctx.expedition.cases.progress(c.id);
    const have = p.found.filter((k) => k !== CORE_CLUE).length;
    const shown = 4;
    return `<h3>${have ? 'Still to do' : 'To do there'}</h3><ul class="bk-todo">${list.slice(0, shown).map((m) => `<li>${m.key ? `<kbd title="${esc(m.tool)}">${m.key}</kbd>` : ''}${esc(m.text)}</li>`).join('')}</ul>
      <p class="lb-quiet">${have ? `${plural(have, 'clue')} found, of ${c.clues.length}.` : `${p.needed} clues would be enough to argue from.`}${list.length > shown ? ` ${list.length - shown} more on its page.` : ''}</p>`;
  }

  private right(): string {
    const { ctx } = this.desk;
    const { expedition } = ctx;
    // The question in hand and the almanac have their own places opposite.
    const list = suggest(expedition, { ...ctx.now(), almanac: undefined }, 6).filter((s) => s.sort !== 'case').slice(0, 3);
    const next = list.length ? `<h2>Worth doing today</h2><ul class="lb-hints">${list.map((s) => `<li>${s.link ? go(`${s.link.page}:${s.link.id}`, esc(s.text)) : esc(s.text)}</li>`).join('')}</ul>` : '';
    const waiting = expedition.sightings.list();
    const naming = waiting.length
      ? `<h2>${go('naming', 'Waiting for a name', 'bk-link')}${waiting.length > 4 ? ` <small>${waiting.length}</small>` : ''}</h2><div class="bk-strip">${waiting.slice(0, 4).map((s) => this.naming.thumb(s)).join('')}</div>` : '';
    const recent = expedition.logbook.recent(24).filter((r) => r.entry.kind !== 'place').slice(0, naming ? 4 : 8);
    const last = recent.length
      ? `<h2>Last written down</h2><div class="bk-strip">${recent.map(({ entry, data }) => go(`entry:${entry.key}`, `<canvas data-sketch="${esc(entry.key)}" aria-hidden="true"></canvas><b>${esc(entry.name)}</b><span>day ${data.last.day}</span>`, 'bk-thumb')).join('')}</div>`
      : blank('maple', 'Nothing written down yet', 'Walk up to a tree, a flower or anything odd, and hold <kbd>V</kbd> on it. What you recognise is drawn and kept in here, with the day and the place.');
    const fresh = this.elsewhere().filter((i) => this.desk.newness.isNew(i.key, Depth.List));
    const also = fresh.length ? `<p class="bk-also"><i class="bk-new"></i>New in the book: ${fresh.slice(0, 5).map((i) => go(i.route, esc(i.label), 'bk-link')).join(', ')}${fresh.length > 5 ? `, and ${fresh.length - 5} more` : ''}.</p>` : '';
    return `${next}${naming}${last}${also}`;
  }

  beside(): Route | null {
    return null;
  }
}
