/**
 * The trail camera's pages, in the style of the field logbook: a card fresh from the woods, the album of everything
 * photographed, the hours animals keep, and how it is done well.
 */
import notes from '../data/trailcam.json';
import { hourOf, dayOf, seasonAt, type Frame } from '../nature/TrailCam';
import { EMPTY_TEXT, type CardReading, type Picture, type TrailCamBook } from '../nature/TrailCamBook';
import type { FaunaRecord } from '../nature/types';
import { moonPhase, sunTimes } from '../sky/Astronomy';
import './logbook/logbook.css';
import './trailcam.css';

export type TrailCamPage = 'card' | 'album' | 'hours' | 'practice';

export interface TrailCamViewOptions {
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
  onPageTurn?(): void;
}

const TABS: Array<[TrailCamPage, string]> = [['card', 'This card'], ['album', 'Album'], ['hours', 'The hours they keep'], ['practice', 'Doing it well']];
const PER_SHEET = 12;

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const clock = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Shown until a picture is developed. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
export const pictureKey = (book: TrailCamBook, p: Picture): string => `${book.seed}:${p.from}:${p.frame.id}`;

export class TrailCamView {
  isOpen = false;
  onClose: (() => void) | null = null;
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly o: TrailCamViewOptions;
  private page: TrailCamPage = 'album';
  private reading: CardReading | null = null;
  private shown: Picture | null = null;
  /** Kind shown in the album, `?` for those not yet named, or null for all. */
  private filter: string | null = null;
  private hoursOf: string | null = null;
  private sheet = 0;
  /** What was said about the last guess. */
  private reply = '';
  private large = false;

  constructor(host: HTMLElement, options: TrailCamViewOptions) {
    this.o = options;
    this.root = document.createElement('div');
    this.root.className = 'lb-backdrop tc hidden';
    this.root.innerHTML = `
      <div class="lb-book" role="dialog" aria-label="Trail camera pictures" tabindex="-1">
        <nav class="lb-tabs">${TABS.map(([id, label]) => `<button type="button" data-act="tab" data-arg="${id}">${label}</button>`).join('')}</nav>
        <div class="lb-spread"></div>
        <p class="lb-foot"><kbd>←</kbd> <kbd>→</kbd> look through <kbd>Space</kbd> look closer <kbd>1</kbd>–<kbd>4</kbd> pages <kbd>H</kbd> put it away</p>
      </div>`;
    host.append(this.root);
    this.body = this.root.querySelector('.lb-spread')!;
    this.root.addEventListener('click', this.click);
  }

  /** Opens on a card just read, or on the album. */
  open(reading: CardReading | null = null): void {
    this.reading = reading;
    this.page = reading ? 'card' : 'album';
    this.filter = null;
    this.sheet = 0;
    this.reply = '';
    const list = this.list;
    // Begin with the first picture that has somebody in it, or the newest that has no name yet.
    this.shown = (reading ? list.find((p) => p.frame.species) : list.findLast((p) => !p.named)) ?? list[reading ? 0 : list.length - 1] ?? null;
    if (this.shown) this.sheet = Math.floor(list.indexOf(this.shown) / PER_SHEET);
    if (!this.isOpen) {
      this.isOpen = true;
      this.root.classList.remove('hidden');
      window.addEventListener('keydown', this.keydown, true);
    }
    this.render();
    this.root.querySelector<HTMLElement>('.lb-book')!.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.large = false;
    this.reading = null;
    this.root.querySelector('.tc-large')?.remove();
    this.root.classList.add('hidden');
    window.removeEventListener('keydown', this.keydown, true);
    this.onClose?.();
  }

  private get list(): Picture[] {
    if (this.page === 'card' && this.reading) return this.reading.pictures;
    return this.o.book.album.filter((p) => !this.filter || (this.filter === '?' ? !p.named : p.named === this.filter));
  }

  render(): void {
    if (!this.isOpen) return;
    this.root.querySelectorAll<HTMLElement>('.lb-tabs [data-act]').forEach((b) => {
      b.classList.toggle('active', b.dataset.arg === this.page);
      if (b.dataset.arg === 'card') b.hidden = !this.reading;
    });
    this.body.innerHTML = this.page === 'hours' ? this.hoursPage() : this.page === 'practice' ? this.practicePage() : this.picturesPage();
    this.fill();
  }

  // ---------------------------------------------------------------- pictures

  private picturesPage(): string {
    const list = this.list;
    const sheets = Math.max(1, Math.ceil(list.length / PER_SHEET));
    this.sheet = Math.min(sheets - 1, Math.max(0, this.sheet));
    const from = this.sheet * PER_SHEET;
    const prints = list.slice(from, from + PER_SHEET).map((p, i) => this.print(p, from + i)).join('');
    const turn = (by: number, on: boolean, mark: string, label: string) => `<button type="button" data-act="sheet" data-arg="${by}" ${on ? '' : 'disabled'} aria-label="${label}">${mark}</button>`;
    const pager = sheets > 1 ? `<div class="lb-pager">${turn(-1, this.sheet > 0, '‹', 'Previous sheet')}<span>${this.sheet + 1} of ${sheets}</span>${turn(1, this.sheet < sheets - 1, '›', 'Next sheet')}</div>` : '';
    const nothing = 'Your pictures will be kept here. Strap the camera where an animal has a reason to walk, and give it a night or two alone.';
    return `<section class="lb-page tc-list">${this.page === 'card' && this.reading ? this.cardHead(this.reading, pager) : this.albumHead(pager)}<div class="tc-prints">${prints}</div></section>
      <section class="lb-page tc-look">${this.shown ? this.look(this.shown) : `<p class="lb-quiet lb-none">${nothing}</p>`}</section>`;
  }

  private cardHead(r: CardReading, pager: string): string {
    const taken = r.pictures.filter((p) => p.frame.cause !== 'setup');
    const animals = taken.filter((p) => p.frame.species).length;
    const days = r.days < 0.9 ? 'less than a day' : plural(Math.round(r.days), 'day');
    const who = !animals ? 'Nobody in any of them.' : animals === 1 ? 'One has somebody in it.' : `${animals} have somebody in them.`;
    const tally = taken.length ? `${plural(taken.length, 'picture')} in ${days}. ${who}` : `It has been up ${days}, and has taken only the ground in front of it.`;
    const full = r.deployment.full ? '<p class="tc-lesson">The card filled up before you came back.</p>' : '';
    return `<header class="lb-title"><h1>${esc(r.deployment.place)}</h1><p>${tally}</p></header>
      <div class="tc-lessons">${full}${taken.length ? r.lessons.slice(0, 3).map((l) => `<p class="tc-lesson">${esc(l)}</p>`).join('') : ''}</div>${pager}`;
  }

  private albumHead(pager: string): string {
    const { book } = this.o;
    const chip = (id: string | null, label: string) => `<button type="button" class="${this.filter === id ? 'active' : ''}" data-act="filter" data-arg="${esc(id ?? '')}">${esc(label)}</button>`;
    const unknown = book.album.filter((p) => !p.named).length;
    return `<header class="lb-head"><h2>Album</h2><span class="lb-quiet">${plural(book.album.length, 'picture')}</span></header>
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
      return `<h2>${esc(r.name)} <i>${esc(r.latin)}</i></h2>${reply}<p>${esc(r.behavior)}</p>
        <div class="tc-actions">${p.pasted ? '<span class="lb-quiet">Glued into your logbook.</span>' : '<button type="button" data-act="paste">Glue it into the logbook</button>'}<button type="button" data-act="hours" data-arg="${esc(r.id)}">Its hours</button></div>`;
    }
    const list = this.o.choices(p);
    const choices = list ? list.map((r) => `<button type="button" data-act="name" data-arg="${esc(r.id)}">${esc(r.name)}</button>`).join('') : '<button type="button" data-act="ask">Work it out from its marks</button>';
    return `<h2>Who is this?</h2>${reply || '<p class="lb-quiet">Look at its size against the plants, the line of its back, its tail, and how it carries its head.</p>'}
      <div class="tc-choices">${choices}<button type="button" class="tc-unsure" data-act="unsure">Leave it for now</button></div>`;
  }

  /** Puts pictures in their places as they come out of the developer. */
  private fill(): void {
    const from = this.sheet * PER_SHEET;
    // The last asked for is made first, so the one being looked at goes at the end.
    const wanted = this.page === 'card' || this.page === 'album' ? [...this.list.slice(from, from + PER_SHEET).reverse(), ...(this.shown ? [this.shown] : [])] : [];
    for (const p of wanted) {
      const key = CSS.escape(pictureKey(this.o.book, p));
      this.o.image(p).then(
        (url) => this.root.querySelectorAll<HTMLImageElement>(`img[data-key="${key}"]`).forEach((img) => {
          img.src = url;
          img.classList.add('ready');
        }),
        () => undefined,
      );
    }
    this.root.querySelector('.tc-large')?.remove();
    if (!this.large || !this.shown) return;
    const big = document.createElement('div');
    big.className = 'tc-large';
    big.dataset.act = 'large';
    const img = document.createElement('img');
    img.alt = 'Trail camera picture, enlarged';
    big.append(img);
    this.root.append(big);
    void this.o.image(this.shown).then((url) => (img.src = url));
  }

  // ---------------------------------------------------------------- what they add up to

  private hoursPage(): string {
    const { book } = this.o;
    const named = book.named;
    if (!named.length) {
      return `<section class="lb-page"><header class="lb-head"><h2>The hours they keep</h2></header><p class="lb-quiet lb-none">Every picture carries its hour. Name what you see in them, and the shape of each animal’s day will grow here.</p></section><section class="lb-page">${this.notes('learn')}</section>`;
    }
    const id = this.hoursOf && named.includes(this.hoursOf) ? this.hoursOf : named[0];
    const r = this.o.record(id)!;
    const hours = book.activity(id);
    const total = (h: number[]) => h.reduce((a, n) => a + n, 0);
    const place = book.occupancy(id, this.o.now());
    const rows = named.map((n) => {
      const h = book.activity(n);
      return `<li><button type="button" class="${n === id ? 'active' : ''}" data-act="hours" data-arg="${esc(n)}"><b>${esc(this.o.record(n)?.name ?? n)}</b>${this.spark(h)}<span class="lb-count">${plural(total(h), 'visit')}</span></button></li>`;
    }).join('');
    const where = place.tried
      ? `${place.tried === 1 ? `Photographed at the only place you have tried, over ${plural(place.nights, 'night')}.` : `Photographed at ${place.found} of the ${place.tried} places you have tried, over ${place.nights} nights in all.`}${place.tried < 4 ? ' Try more places before you lean on that.' : ''}`
      : 'Leave the camera a night or two in each place you try, and this will come to mean something.';
    return `<section class="lb-page"><header class="lb-head"><h2>The hours they keep</h2></header><ul class="lb-index tc-kinds">${rows}</ul>${this.notes('learn')}</section>
      <section class="lb-page"><header class="lb-head"><h2>${esc(r.name)}</h2><span class="lb-quiet">${plural(total(hours), 'visit')}</span></header>
        <figure class="tc-chart">${this.chart(hours)}<figcaption>${this.reads(hours, r)}</figcaption></figure>
        <h2>Where</h2><p>${where}</p>
      </section>`;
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

  // ---------------------------------------------------------------- good practice

  private practicePage(): string {
    return `<section class="lb-page"><header class="lb-head"><h2>Doing it well</h2></header>${this.notes('practice')}</section><section class="lb-page"><header class="lb-head"><h2>What pictures can tell you</h2></header>${this.notes('learn')}</section>`;
  }

  private notes(part: 'practice' | 'learn'): string {
    return notes[part].map((n) => {
      const sources = n.sources.map((s) => `<a href="${esc(s)}" target="_blank" rel="noopener">${esc(s.replace(/^https?:\/\/(www\.)?/, '').replace(/^(gencourt[^/]*)\/.*/, '$1, RSA 207:63'))}</a>`).join(', ');
      return `<div class="tc-note"><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p><p class="lb-sources">${n.verified ? `Source: ${sources}` : 'Common field advice, not yet checked against a source.'}</p></div>`;
    }).join('');
  }

  // ---------------------------------------------------------------- moving about

  private show(p: Picture | undefined): void {
    if (!p) return;
    this.shown = p;
    this.reply = '';
    this.sheet = Math.floor(Math.max(0, this.list.indexOf(p)) / PER_SHEET);
    this.render();
  }

  private step(by: number): void {
    const list = this.list;
    if (this.page === 'hours' || this.page === 'practice' || !list.length) return;
    this.show(list[Math.max(0, Math.min(list.length - 1, (this.shown ? list.indexOf(this.shown) : 0) + by))]);
  }

  private answer(p: Picture, id: string | null): void {
    if (!id) return;
    const r = this.o.record(id);
    if (this.o.answer(p, id)) this.reply = 'Yes. It goes into your logbook with its day and hour.';
    else this.reply = r ? `Look again. ${r.name}: ${r.idTips}` : 'Look again.';
    this.render();
  }

  private turnTo(page: TrailCamPage): void {
    if (page === 'card' && !this.reading) return;
    this.page = page;
    this.filter = null;
    this.reply = '';
    this.large = false;
    this.sheet = 0;
    if (page === 'card' || page === 'album') {
      const list = this.list;
      if (!this.shown || !list.includes(this.shown)) this.shown = list[list.length - 1] ?? null;
      if (this.shown) this.sheet = Math.floor(list.indexOf(this.shown) / PER_SHEET);
    }
    this.o.onPageTurn?.();
    this.render();
  }

  private click = (ev: MouseEvent): void => {
    if (ev.target === this.root) return this.close();
    const b = (ev.target as Element).closest<HTMLElement>('[data-act]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const arg = b.dataset.arg ?? '';
    const p = this.shown;
    switch (b.dataset.act) {
      case 'tab': return this.turnTo(arg as TrailCamPage);
      case 'show': return this.show(this.list[Number(arg)]);
      case 'sheet': this.sheet += Number(arg); break;
      case 'large': this.large = !this.large; break;
      case 'filter': this.filter = arg || null; this.sheet = 0; this.shown = this.list[0] ?? null; break;
      case 'name': return p ? this.answer(p, arg) : undefined;
      case 'ask': return p ? this.o.ask(p, (id) => this.answer(p, id)) : undefined;
      case 'unsure': return this.step(1);
      case 'paste': if (p) this.o.paste(p); break;
      case 'hours': this.hoursOf = arg; this.page = 'hours'; break;
      default: return;
    }
    this.render();
  };

  private keydown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.code)) return;
    const onButton = document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement);
    if (onButton && (e.code === 'Space' || e.code === 'Enter')) return e.stopPropagation();
    if (e.code !== 'Tab') e.stopPropagation();
    if (this.large && e.code === 'Escape') {
      e.preventDefault();
      this.large = false;
      return this.render();
    }
    if (e.code === 'Escape' || e.code === 'KeyH') {
      e.preventDefault();
      return this.close();
    }
    // Tab moves between buttons here, and must not reach the game, where it opens the logbook.
    if (e.code === 'Tab') return e.stopPropagation();
    const tab = /^Digit([1-4])$/.exec(e.code);
    if (tab) this.turnTo(TABS[Number(tab[1]) - 1][0]);
    else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') this.step(1);
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') this.step(-1);
    else if (e.code === 'Space') {
      this.large = !this.large;
      this.render();
    } else return;
    e.preventDefault();
  };
}
