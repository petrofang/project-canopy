/**
 * The trail camera's prints, glued into the field book: a card fresh from the woods, the album of everything
 * photographed, and the hours animals keep.
 */
import { hourOf, dayOf, seasonAt, type Frame } from '../../nature/TrailCam';
import { EMPTY_TEXT, type CardReading, type Picture, type TrailCamBook } from '../../nature/TrailCamBook';
import type { FaunaRecord } from '../../nature/types';
import { moonPhase, sunTimes } from '../../sky/Astronomy';
import type { Outcome, Spread } from './Desk';
import { blank, clock, esc, go, plural } from './html';
import { argOf, pageOf, type Route } from './route';
import './album.css';

export interface AlbumOptions {
  book: TrailCamBook;
  /** Game hours now. */
  now(): number;
  record(id: string): FaunaRecord | undefined;
  /** Finds or develops a picture. The latest asked for comes first. */
  image(p: Picture): Promise<string>;
  /** Kinds it might be, the right one among them; or null when `ask` will help the player to work it out. */
  choices(p: Picture): FaunaRecord[] | null;
  ask(p: Picture, answer: (id: string | null) => void): void;
  /** The player says what it is; returns whether they are right. */
  answer(p: Picture, id: string): boolean;
  paste(p: Picture): void;
  /** Draws the page again after something that took its time. */
  redraw(): void;
  /** The book has been put away: nothing more need be developed. */
  close(): void;
}

const PER_SHEET = 12;
/** Shown until a picture is developed. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
export const pictureKey = (book: TrailCamBook, p: Picture): string => `${book.seed}:${p.from}:${p.frame.id}`;

export class Album {
  private readonly o: AlbumOptions;
  private page: 'card' | 'album' | 'hours' = 'album';
  private reading: CardReading | null = null;
  private shown: Picture | null = null;
  /** Kind shown in the album, `?` for those not yet named, or null for all. */
  private filter: string | null = null;
  private sheet = 0;
  /** What was said about the last guess. */
  private reply = '';
  private large = false;

  constructor(options: AlbumOptions) {
    this.o = options;
  }

  /** Makes ready to open on a card just read, or on the album. */
  begin(reading: CardReading | null): Route {
    this.reading = reading;
    this.page = reading ? 'card' : 'album';
    this.filter = null;
    this.reply = '';
    const { list } = this;
    // Begin with the first picture that has somebody in it, or the newest that has no name yet.
    this.shown = (reading ? list.find((p) => p.frame.species) : list.findLast((p) => !p.named)) ?? list[reading ? 0 : list.length - 1] ?? null;
    this.sheet = this.shown ? Math.floor(list.indexOf(this.shown) / PER_SHEET) : 0;
    return this.page;
  }

  close(): void {
    this.large = false;
    this.reading = null;
    this.o.close();
  }

  private get list(): Picture[] {
    if (this.page === 'card' && this.reading) return this.reading.pictures;
    return this.o.book.album.filter((p) => !this.filter || (this.filter === '?' ? !p.named : p.named === this.filter));
  }

  spread(route: Route): Spread {
    const page = pageOf(route);
    if (page === 'hours') {
      this.page = 'hours';
      return this.hoursPage(argOf(route));
    }
    const to = page === 'card' && this.reading ? 'card' : 'album';
    if (to !== this.page) {
      this.page = to;
      this.reply = '';
      this.large = false;
      this.filter = null;
    }
    const { list } = this;
    if (!this.shown || !list.includes(this.shown)) {
      this.shown = list[list.length - 1] ?? null;
      this.sheet = this.shown ? Math.floor(list.indexOf(this.shown) / PER_SHEET) : 0;
    }
    return this.picturesPage();
  }

  /** The pages of the camera, in reach of one another. */
  private leaves(): string {
    const tab = (route: 'card' | 'album' | 'hours', text: string) => go(route, text, this.page === route ? 'active' : '', this.page === route ? 'aria-current="true"' : '');
    return `<div class="bk-faces">${this.reading ? tab('card', 'This card') : ''}${tab('album', 'Album')}${tab('hours', 'The hours they keep')}${go('lessons:camera', 'Doing it well')}</div>`;
  }

  // ---------------------------------------------------------------- pictures

  private picturesPage(): Spread {
    const { list } = this;
    const sheets = Math.max(1, Math.ceil(list.length / PER_SHEET));
    this.sheet = Math.min(sheets - 1, Math.max(0, this.sheet));
    const from = this.sheet * PER_SHEET;
    const prints = list.slice(from, from + PER_SHEET).map((p, i) => this.print(p, from + i)).join('');
    const turn = (by: number, on: boolean, mark: string, label: string) => `<button type="button" data-act="sheet" data-arg="${by}" ${on ? '' : 'disabled'} aria-label="${label}">${mark}</button>`;
    const pager = sheets > 1 ? `<div class="lb-pager">${turn(-1, this.sheet > 0, '‹', 'Previous prints')}<span>${this.sheet + 1} of ${sheets}</span>${turn(1, this.sheet < sheets - 1, '›', 'More prints')}</div>` : '';
    const empty = blank('hemlock', 'Your prints go here', 'Strap the camera where an animal has a reason to walk, a bank or a gap in a wall, and give it a night or two alone. What came by is glued in here for you to name.');
    return {
      crumbs: [[this.page === 'card' ? 'This card' : 'Trail camera', null]],
      left: `<div class="tc-list">${this.leaves()}${this.page === 'card' && this.reading ? this.cardHead(this.reading, pager) : this.albumHead(pager)}<div class="tc-prints">${prints}</div></div>`,
      right: this.shown ? `<div class="tc-look">${this.look(this.shown)}</div>` : empty,
    };
  }
  private cardHead(r: CardReading, pager: string): string {
    const taken = r.pictures.filter((p) => p.frame.cause !== 'setup');
    const animals = taken.filter((p) => p.frame.species).length;
    const days = r.days < 0.9 ? 'less than a day' : plural(Math.round(r.days), 'day');
    const who = !animals ? 'Nobody in any of them.' : animals === 1 ? 'One has somebody in it.' : `${animals} have somebody in them.`;
    const tally = taken.length ? `${plural(taken.length, 'picture')} in ${days}. ${who}` : `It has been up ${days}, and has taken only the ground in front of it.`;
    const full = r.deployment.full ? '<p class="tc-lesson">The card filled up before you came back.</p>' : '';
    return `<header class="lb-title"><h2 tabindex="-1">${esc(r.deployment.place)}</h2><p>${tally}</p></header>
      <div class="tc-lessons">${full}${taken.length ? r.lessons.slice(0, 3).map((l) => `<p class="tc-lesson">${esc(l)}</p>`).join('') : ''}</div>${pager}`;
  }

  private albumHead(pager: string): string {
    const { book } = this.o;
    const chip = (id: string | null, label: string) => `<button type="button" class="${this.filter === id ? 'active' : ''}" data-act="filter" data-arg="${esc(id ?? '')}">${esc(label)}</button>`;
    const unknown = book.album.filter((p) => !p.named).length;
    return `<header class="lb-head"><h2 tabindex="-1">Album</h2><span class="lb-quiet">${plural(book.album.length, 'picture')}</span></header>
      <div class="lb-chips">${chip(null, 'All')}${unknown ? chip('?', `Not yet named, ${unknown}`) : ''}${book.named.map((id) => chip(id, this.o.record(id)?.name ?? id)).join('')}</div>${pager}`;
  }

  private print(p: Picture, index: number): string {
    const f = p.frame;
    const label = p.named ? (this.o.record(p.named)?.name ?? '') : f.species ? 'Somebody' : f.cause === 'setup' ? 'As you left it' : 'Nobody';
    const state = `${p === this.shown ? ' active' : ''}${f.species && !p.named ? ' open' : ''}${f.species ? '' : ' empty'}`;
    return `<button type="button" class="tc-print${state}" data-act="show" data-arg="${index}" title="${esc(this.when(f))}"><img src="${BLANK}" data-key="${esc(pictureKey(this.o.book, p))}" alt="${esc(label)}, ${esc(this.when(f))}"><span>${esc(label)}</span></button>`;
  }

  private when(f: Frame): string {
    return `day ${dayOf(f.at)}, ${seasonAt(f.at)}, ${clock(hourOf(f.at))}`;
  }

  private look(p: Picture): string {
    const f = p.frame;
    const place = this.o.book.deployment(p.from)?.place;
    const facts = [this.when(f).replace(/^d/, 'D'), `${Math.round(f.tempC)} °C`, moonPhase(f.at / 24).name.toLowerCase(), esc(place)].filter(Boolean).join(' · ');
    return `<figure class="tc-photo"><img src="${BLANK}" data-key="${esc(pictureKey(this.o.book, p))}" data-act="large" alt="Trail camera picture"><figcaption>${facts}</figcaption></figure>
      <div class="tc-words">${this.words(p)}</div>`;
  }

  private words(p: Picture): string {
    const f = p.frame;
    if (!f.species) return `<p>${esc(EMPTY_TEXT[f.cause ?? 'stray'])}</p>`;
    const reply = this.reply ? `<p class="tc-reply">${esc(this.reply)}</p>` : '';
    if (p.named) {
      const r = this.o.record(p.named)!;
      return `<h2>${go(`entry:fauna:${r.id}`, esc(r.name), 'bk-link')} <i>${esc(r.latin)}</i></h2>${reply}<p>${esc(r.behavior)}</p>
        <div class="tc-actions">${p.pasted ? '<span class="lb-quiet">Glued in beside its entry.</span>' : '<button type="button" data-act="paste">Glue it in beside its entry</button>'}${go(`hours:${r.id}`, 'Its hours')}</div>`;
    }
    const list = this.o.choices(p);
    const choices = list ? list.map((r) => `<button type="button" data-act="name" data-arg="${esc(r.id)}">${esc(r.name)}</button>`).join('') : '<button type="button" data-act="ask">Work it out from its marks</button>';
    return `<h2>Who is this?</h2>${reply || '<p class="lb-quiet">Look at its size against the plants, the line of its back, its tail, and how it carries its head.</p>'}
      <div class="tc-choices">${choices}<button type="button" class="tc-unsure" data-act="unsure">Leave it for now</button></div>`;
  }

  /** Puts pictures in their places as they come out of the developer. */
  fill(root: HTMLElement): void {
    const from = this.sheet * PER_SHEET;
    // The last asked for is made first, so the one being looked at goes at the end.
    for (const p of [...this.list.slice(from, from + PER_SHEET).reverse(), ...(this.shown ? [this.shown] : [])]) this.develop(root, p);
    root.querySelector('.tc-large')?.remove();
    if (!this.large || !this.shown) return;
    const big = document.createElement('div');
    big.className = 'tc-large';
    big.dataset.act = 'large';
    const img = document.createElement('img');
    img.alt = 'Trail camera picture, enlarged';
    big.append(img);
    root.append(big);
    void this.o.image(this.shown).then((url) => (img.src = url), () => undefined);
  }

  private develop(root: HTMLElement, p: Picture): void {
    const key = CSS.escape(pictureKey(this.o.book, p));
    this.o.image(p).then(
      (url) => root.querySelectorAll<HTMLImageElement>(`img[data-key="${key}"]`).forEach((img) => {
        img.src = url;
        img.classList.add('ready');
      }),
      () => undefined,
    );
  }

  /** Prints glued in beside an entry. {@link fillPasted} puts the pictures in them. */
  pasted(id: string): string {
    const glued = this.glued(id);
    const print = (p: Picture) => `<figure class="tc-pasted"><img src="${BLANK}" data-key="${pictureKey(this.o.book, p)}" alt="Trail camera picture"><figcaption>Day ${dayOf(p.frame.at)}, ${seasonAt(p.frame.at)}. ${esc(this.o.book.deployment(p.from)?.place ?? '')}</figcaption></figure>`;
    const visits = this.o.book.activity(id).reduce((a, n) => a + n, 0);
    const hours = visits ? `<p class="tc-visits">${go(`hours:${id}`, `Photographed ${visits === 1 ? 'once' : `${visits} times`}: the hours it keeps`, 'bk-link')}${this.spark(this.o.book.activity(id))}</p>` : '';
    return glued.length || hours ? `<div class="tc-glued">${glued.map(print).join('')}${hours}</div>` : '';
  }

  private glued(id: string): Picture[] {
    return this.o.book.pictures.filter((p) => p.pasted && p.named === id).slice(-2);
  }

  fillPasted(root: HTMLElement): void {
    const wanted = new Set([...root.querySelectorAll<HTMLImageElement>('.tc-pasted img')].map((i) => i.dataset.key));
    if (wanted.size) for (const p of this.o.book.pictures) if (wanted.has(pictureKey(this.o.book, p))) this.develop(root, p);
  }
  // ---------------------------------------------------------------- what they add up to

  private hoursPage(asked: string): Spread {
    const { book } = this.o;
    const { named } = book;
    const crumbs: Spread['crumbs'] = [['Trail camera', 'album'], ['The hours they keep', null]];
    if (!named.length) {
      return { crumbs, left: `${this.leaves()}<header class="lb-head"><h2 tabindex="-1">The hours they keep</h2></header><p class="lb-quiet lb-none">Every picture carries its hour. Name what you see in them, and the shape of each animal’s day will grow here.</p>`, right: '' };
    }
    const id = named.includes(asked) ? asked : named[0];
    const r = this.o.record(id)!;
    const hours = book.activity(id);
    const total = (h: number[]) => h.reduce((a, n) => a + n, 0);
    const place = book.occupancy(id, this.o.now());
    const rows = named.slice(0, 14).map((n) => {
      const h = book.activity(n);
      return `<li>${go(`hours:${n}`, `<b>${esc(this.o.record(n)?.name ?? n)}</b>${this.spark(h)}<span class="lb-count">${plural(total(h), 'visit')}</span>`, n === id ? 'active' : '', n === id ? 'aria-current="true"' : '')}</li>`;
    }).join('');
    const where = place.tried
      ? `${place.tried === 1 ? `Photographed at the only place you have tried, over ${plural(place.nights, 'night')}.` : `Photographed at ${place.found} of the ${place.tried} places you have tried, over ${place.nights} nights in all.`}${place.tried < 4 ? ' Try more places before you lean on that.' : ''}`
      : 'Leave the camera a night or two in each place you try, and this will come to mean something.';
    return {
      crumbs,
      left: `${this.leaves()}<header class="lb-head"><h2 tabindex="-1">The hours they keep</h2></header><ul class="lb-index tc-kinds">${rows}</ul>`,
      right: `<header class="lb-head"><h2>${go(`entry:fauna:${r.id}`, esc(r.name), 'bk-link')}</h2><span class="lb-quiet">${plural(total(hours), 'visit')}</span></header>
        <figure class="tc-chart">${this.chart(hours)}<figcaption>${this.reads(hours, r)}</figcaption></figure><h2>Where</h2><p>${where}</p>`,
    };
  }
  private spark(hours: number[]): string {
    const most = Math.max(1, ...hours);
    const bars = hours.map((_, i) => {
      const n = (hours[(i + 12) % 24] / most) * 15;
      return n ? `<rect x="${i * 4}" y="${16 - n}" width="3.2" height="${n}"/>` : '';
    });
    return `<svg class="tc-spark" viewBox="0 0 96 16" preserveAspectRatio="none" aria-hidden="true">${bars.join('')}</svg>`;
  }

  /** Visits by hour, noon to noon, so that the night stands in the middle. */
  private chart(hours: number[]): string {
    const most = Math.max(3, ...hours);
    const { sunrise, sunset } = sunTimes(dayOf(this.o.now()));
    const x = (h: number) => 30 + (((h + 12) % 24) / 24) * 460;
    const y = (n: number) => 190 - (n / most) * 160;
    const bars = hours.map((n, h) => (n ? `<rect class="tc-bar" x="${x(h) + 1.5}" y="${y(n)}" width="${460 / 24 - 3}" height="${190 - y(n)}"><title>${clock(h)}: ${n}</title></rect>` : '')).join('');
    const ticks = [12, 15, 18, 21, 0, 3, 6, 9].map((h) => `<text x="${x(h)}" y="208">${h === 0 ? 'midnight' : h === 12 ? 'noon' : `${h}:00`}</text>`).join('');
    const step = most > 4 ? Math.ceil(most / 4) : 1;
    let lines = '';
    for (let n = step; n <= most; n += step) lines += `<path d="M30 ${y(n)}H490"/><text class="n" x="24" y="${y(n) + 4}">${n}</text>`;
    const [dusk, dawn] = [x(sunset * 24), x(sunrise * 24)];
    return `<svg viewBox="0 0 500 222" role="img" aria-label="Visits by hour of the day"><rect class="night" x="${dusk}" y="22" width="${dawn - dusk}" height="168"/>${lines}${bars}<path class="base" d="M30 190H490"/>${ticks}<text class="sun" x="${dusk}" y="16">sunset</text><text class="sun" x="${dawn}" y="16">sunrise</text></svg>`;
  }

  private reads(hours: number[], r: FaunaRecord): string {
    const total = hours.reduce((a, n) => a + n, 0);
    if (total < 5) return 'Too few to say much yet. A pattern needs patience.';
    const times = sunTimes(dayOf(this.o.now()));
    const [rise, set] = [times.sunrise * 24, times.sunset * 24];
    const near = (h: number, c: number) => Math.abs(((h + 0.5 - c + 36) % 24) - 12) < 2;
    let edge = 0;
    let night = 0;
    hours.forEach((n, h) => {
      if (near(h, rise) || near(h, set)) edge += n;
      else if (h < rise || h > set) night += n;
    });
    const name = r.name.replace(/^(American|Eastern|Northern|North American) /, '').toLowerCase();
    if (edge / total > 0.5) return `So far, your ${name} keeps to the edges of the day. The word for that is crepuscular.`;
    if (night / total > 0.6) return `So far, your ${name} belongs to the night.`;
    if (night / total < 0.15) return `So far, your ${name} keeps to daylight.`;
    return `So far, your ${name} is about at all hours.`;
  }

  // ---------------------------------------------------------------- moving about

  private show(p: Picture | undefined): void {
    if (!p) return;
    this.shown = p;
    this.reply = '';
    this.sheet = Math.floor(Math.max(0, this.list.indexOf(p)) / PER_SHEET);
  }

  private step(by: number): void {
    const { list } = this;
    if (list.length) this.show(list[Math.max(0, Math.min(list.length - 1, (this.shown ? list.indexOf(this.shown) : 0) + by))]);
  }

  private answer(p: Picture, id: string | null): void {
    if (!id) return;
    const r = this.o.record(id);
    if (this.o.answer(p, id)) this.reply = 'Yes. It is written down, with its day and hour.';
    else this.reply = r ? `Look again. ${r.name}: ${r.idTips}` : 'Look again.';
  }

  act(name: string, arg: string): Outcome {
    const p = this.shown;
    switch (name) {
      case 'show': this.show(this.list[Number(arg)]); return true;
      case 'sheet': this.sheet += Number(arg); return true;
      case 'large': this.large = !this.large; return true;
      case 'filter': this.filter = arg || null; this.sheet = 0; this.shown = this.list[0] ?? null; return true;
      case 'name': if (p) this.answer(p, arg); return true;
      case 'ask':
        if (p) this.o.ask(p, (id) => {
          this.answer(p, id);
          this.o.redraw();
        });
        return true;
      case 'unsure': this.step(1); return true;
      case 'paste': if (p) this.o.paste(p); return true;
      default: return false;
    }
  }

  /** Left and right look through the pictures, and Space looks closer. Returns whether the key was used. */
  key(e: KeyboardEvent): boolean {
    if (this.large && e.code === 'Escape') this.large = false;
    else if (e.code === 'ArrowRight') this.step(1);
    else if (e.code === 'ArrowLeft') this.step(-1);
    else if (e.code === 'Space' && !(document.activeElement instanceof HTMLButtonElement)) this.large = !this.large;
    else return false;
    this.o.redraw();
    return true;
  }
}