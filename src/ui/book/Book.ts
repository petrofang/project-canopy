/**
 * The field book: one leather notebook that holds everything the player knows. This is the cover, the tabs, and the
 * ways of getting about in it; the pages themselves are written by the sections. Every page has an address
 * (see route.ts), and everything that leads anywhere, inside the book or out, leads by one.
 */
import { drawSketch } from '../logbook/Sketches';
import { CONTROLS } from '../controls';
import { Desk, type BookContext, type BookItem, type Outcome, type Section, type Spread } from './Desk';
import { esc, go } from './html';
import { Mysteries } from './Mysteries';
import { Nature } from './Nature';
import { Depth, Newness } from './Newness';
import { OwnBook } from './OwnBook';
import { Places } from './Places';
import { paintLeaf, paintSpecimen } from './pressed';
import { argOf, isRoute, pageOf, readRoute, sectionOf, type Route, type SectionId } from './route';
import { find, type Findable } from './search';
import { Sightings } from './Sightings';
import { Skills, type WayNotes } from './Skills';
import { Today } from './Today';
import { Words, type Term } from './Words';
import './book.css';
import './pages.css';

export interface BookOptions extends BookContext {
  glossary: readonly Term[];
  way(): WayNotes;
  /** Closes the book and opens the list of keys on the pause screen. */
  openHelp(): void;
}

interface Stop {
  route: Route;
  sheet: number;
  /** What had the focus when the page was left. */
  focus: string | null;
}

/** The page of a section that another of its pages is a part of. */
const PART_OF: Partial<Record<string, Route>> = { kinds: 'nature', entry: 'nature', tree: 'nature', card: 'album', hours: 'album', case: 'mysteries', core: 'mysteries', place: 'places', craft: 'skills', trip: 'trips' };
const leafOf = (page: string): Route => PART_OF[page] ?? page;

const SKETCH_CACHE = 150;
/** Pages remembered on the way back. */
const TRAIL = 60;
/** Milliseconds a page takes to turn. It never holds anything up. */
const TURN = 260;

export class Book {
  isOpen = false;
  onClose: (() => void) | null = null;
  readonly newness = new Newness();
  private readonly o: BookOptions;
  private readonly root: HTMLElement;
  private readonly book: HTMLElement;
  private readonly body: HTMLElement;
  private readonly head: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly live: HTMLElement;
  private readonly words: Words;
  private readonly desk: Desk;
  private readonly sections: readonly Section[];
  private readonly mysteries: Mysteries;
  private at: Stop = { route: 'today', sheet: 0, focus: null };
  private trail: Stop[] = [];
  private sheets = 1;
  /** Game day on which the book was last open: a new day opens at its own page. */
  private day = -1;
  private readonly sketches = new Map<string, HTMLCanvasElement>();
  private sketching = 0;

  constructor(host: HTMLElement, options: BookOptions) {
    this.o = options;
    this.words = new Words(options.glossary);
    this.desk = new Desk(options, this.words, this.newness);
    const { desk } = this;
    const naming = new Sightings(desk);
    this.mysteries = new Mysteries(desk);
    const rest: Section[] = [this.mysteries, new Nature(desk, naming), new Places(desk, (route) => this.go(route)), new Skills(desk, () => options.way()), new OwnBook(desk)];
    this.sections = [new Today(desk, naming, () => rest.flatMap((s) => s.items())), ...rest];
    this.root = document.createElement('div');
    this.root.className = 'lb-backdrop hidden';
    this.root.innerHTML = `
      <div class="lb-book" role="dialog" aria-modal="true" aria-label="Field book" tabindex="-1">
        <div class="bk-top"><nav class="lb-tabs" aria-label="Sections"></nav>
          <label class="lb-search"><span class="bk-hidden">Search the book</span><input type="search" placeholder="Search the book" autocomplete="off" spellcheck="false" /><kbd>/</kbd></label>
          <button type="button" class="bk-help" data-act="help" aria-label="Keys and settings" title="Keys and settings">?</button></div>
        <div class="bk-paper"><div class="bk-head"></div><div class="lb-spread"></div><div class="bk-leaf" aria-hidden="true"></div></div>
        <p class="lb-foot"><span><kbd>1</kbd>–<kbd class="bk-last">5</kbd> sections</span><span><kbd>← ↑ ↓ →</kbd> <kbd>Enter</kbd> move and open</span><span><kbd>PgUp</kbd> <kbd>PgDn</kbd> turn over</span><span><kbd>Backspace</kbd> back</span><span><kbd>Tab</kbd> close</span></p>
        <p class="bk-hidden" aria-live="polite"></p>
      </div>`;
    host.append(this.root);
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    this.book = q('.lb-book');
    this.body = q('.lb-spread');
    this.head = q('.bk-head');
    this.tabs = q('.lb-tabs');
    this.search = q<HTMLInputElement>('.lb-search input');
    this.live = q('[aria-live]');
    this.root.addEventListener('click', this.click);
    this.root.addEventListener('mousedown', (e) => {
      // The back button of a mouse, where there is one.
      if (e.button !== 3) return;
      e.preventDefault();
      this.back();
    });
    this.root.addEventListener('change', (e) => {
      const s = e.target as HTMLSelectElement;
      if (s.dataset.pick) this.settle(this.section.act?.(`pick-${s.dataset.pick}`, s.value, this.at.route) ?? false);
    });
    this.search.addEventListener('input', () => this.look());
    this.root.addEventListener('focusin', () => this.closeWord(false));
  }

  /* ---------------------------------------------------------------- opening and closing */

  get route(): Route {
    return this.at.route;
  }

  private get section(): Section {
    const id = sectionOf(this.at.route);
    return this.sections.find((s) => s.id === id) ?? this.sections[0];
  }

  /** Opens at an address, old names included; without one, where it was left, or at Today on a new day. */
  open(to?: string): void {
    const { day } = this.o.now();
    const route = to ? readRoute(to) : day !== this.day || pageOf(this.at.route) === 'search' ? 'today' : this.at.route;
    this.day = day;
    if (this.isOpen) return this.go(route);
    this.isOpen = true;
    this.root.classList.remove('hidden');
    window.addEventListener('keydown', this.keydown, true);
    if (route !== this.at.route) {
      this.trail.push(this.at);
      this.at = { route, sheet: 0, focus: null };
    }
    this.render();
    this.book.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.sight();
    this.isOpen = false;
    this.search.value = '';
    this.closeWord();
    for (const s of this.sections) s.leave?.(true);
    this.desk.clearSheets();
    window.removeEventListener('keydown', this.keydown, true);
    this.root.classList.add('hidden');
    this.onClose?.();
  }

  /** Opens at a page, or closes if that page is showing. */
  toggle(to?: string): void {
    if (this.isOpen && (!to || readRoute(to) === this.at.route)) this.close();
    else this.open(to);
  }

  /** Opens the book at one entry, by kind-qualified key or bare id. */
  showEntry(id: string): void {
    const e = this.o.expedition.logbook.entry(id);
    if (e) this.open(`entry:${e.key}`);
  }

  showCase(id: string): void {
    this.open(`case:${id}`);
  }

  dispose(): void {
    this.onClose = null;
    this.close();
    cancelAnimationFrame(this.sketching);
    this.sketches.clear();
    this.root.remove();
  }

  /* ---------------------------------------------------------------- going from page to page */

  /** Turns to another page. `replace` leaves this one out of the way back. */
  go(route: Route, replace = false): void {
    if (route === this.at.route && !replace) return this.render();
    this.sight();
    const from = this.at;
    if (!replace) {
      from.focus = this.focusKey();
      this.trail.push(from);
      if (this.trail.length > TRAIL) this.trail.shift();
    }
    const same = pageOf(route) === pageOf(from.route);
    this.at = { route, sheet: 0, focus: null };
    if (sectionOf(route) !== sectionOf(from.route)) this.sections.find((s) => s.id === sectionOf(from.route))?.leave?.(false);
    this.render();
    if (!same || !replace) this.turned(this.order(route) >= this.order(from.route) ? 1 : -1);
    if (pageOf(route) !== 'search') this.arrive(from);
  }

  /** Back to the page before this one, wherever in the book that was. */
  back(): boolean {
    let to = this.trail.pop();
    // Results are only worth going back to while the search still stands.
    while (to && to.route === this.at.route && to.sheet === this.at.sheet) to = this.trail.pop();
    if (!to) return false;
    this.sight();
    const from = this.at;
    this.at = to;
    if (sectionOf(to.route) !== sectionOf(from.route)) this.sections.find((s) => s.id === sectionOf(from.route))?.leave?.(false);
    this.search.value = pageOf(to.route) === 'search' ? argOf(to.route) : '';
    this.render();
    this.turned(-1);
    const again = to.focus && this.find(to.focus);
    (again || this.book).focus({ preventScroll: true });
    return true;
  }

  /** A page further on or back: the next sheet, or the next thing in the list this came from. */
  private turn(by: number): void {
    const to = this.at.sheet + by;
    if (this.sheets > 1 && to >= 0 && to < this.sheets) {
      this.sight();
      this.at.sheet = to;
      this.render();
      this.turned(by);
      this.book.focus({ preventScroll: true });
      return;
    }
    if (this.sheets > 1) return;
    const beside = this.section.beside?.(this.at.route, by);
    if (!beside) return;
    this.go(beside, true);
    this.turned(by);
  }

  /** Where a page comes in the book, for which way the leaf should fall. */
  private order(route: Route): number {
    return this.sections.findIndex((s) => s.id === sectionOf(route));
  }

  private settle(o: Outcome): boolean {
    if (o === false) return false;
    if (o === true) this.render();
    else if (typeof o === 'string') this.go(o);
    else this.go(o.to, true);
    return true;
  }

  /** What is on the page now has been seen. */
  private sight(): void {
    this.newness.see([...this.body.querySelectorAll<HTMLElement>('[data-item]')].map((el) => el.dataset.item!));
    this.newness.see([...this.body.querySelectorAll<HTMLElement>('[data-told]')].map((el) => el.dataset.told!), Depth.List);
  }

  /** Puts the focus at the head of a page just turned to, and says where it is. */
  private arrive(from: Stop): void {
    // Moving through the titles of a list should not lose one's place in it.
    const held = from.focus && pageOf(from.route) === pageOf(this.at.route) ? this.body.querySelector<HTMLElement>('[aria-current="true"]') : null;
    (held ?? this.body.querySelector<HTMLElement>('[tabindex="-1"]') ?? this.book).focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------- drawing */

  render(): void {
    if (!this.isOpen) return;
    this.closeWord();
    const focus = this.body.contains(document.activeElement) ? this.focusKey() : null;
    this.words.reset();
    this.desk.clearSheets();
    const spread = pageOf(this.at.route) === 'search' ? this.results() : this.section.spread(this.at.route, this.at.sheet);
    this.body.className = `lb-spread at-${pageOf(this.at.route)}`;
    this.body.innerHTML = spread.flow !== undefined ? `<div class="bk-flow">${spread.flow}</div>`
      : spread.wide !== undefined ? `<section class="lb-page lb-wide">${spread.wide}</section>`
        : `<section class="lb-page">${spread.left ?? ''}</section><section class="lb-page">${spread.right ?? ''}</section>`;
    this.sheets = spread.sheets ?? 1;
    const flow = this.body.querySelector<HTMLElement>('.bk-flow');
    if (flow) this.flow(flow);
    this.at.sheet = Math.max(0, Math.min(this.sheets - 1, this.at.sheet));
    if (pageOf(this.at.route) !== 'search') this.newness.see(this.section.items().map((i) => i.key), Depth.Section);
    this.renderTabs();
    this.renderHead(spread);
    this.paintSketches();
    for (const c of this.body.querySelectorAll<HTMLCanvasElement>('canvas[data-leaf]')) paintLeaf(c);
    for (const c of this.body.querySelectorAll<HTMLCanvasElement>('canvas[data-specimen]')) paintSpecimen(c);
    for (const b of this.body.querySelectorAll<HTMLElement>('.bk-thumb b, .lb-card b')) if (b.scrollWidth > b.clientWidth) b.title = b.textContent ?? '';
    // Sketches of the half-seen turn up on Today as well.
    for (const s of this.sections) if (s === this.section || s.id === 'nature') s.paint?.(this.body, this.at.route);
    if (focus) this.find(focus)?.focus({ preventScroll: true });
    this.live.textContent = this.where(spread);
  }

  private where(spread: Spread): string {
    if (pageOf(this.at.route) === 'search') return `Search, ${this.body.querySelectorAll('.bk-results li').length} results`;
    return [this.section.label, ...(spread.crumbs ?? []).map(([label]) => label)].join(', ') + (this.sheets > 1 ? `, page ${this.at.sheet + 1} of ${this.sheets}` : '');
  }

  /** Lets text run over the two pages and on, and shows the pair of pages asked for. */
  private flow(flow: HTMLElement): void {
    const gap = Number.parseFloat(getComputedStyle(flow).columnGap) || 0;
    const step = flow.clientWidth + gap;
    this.sheets = Math.max(1, Math.round((flow.scrollWidth + gap) / step));
    // A word looked up should be on the page that opens.
    const open = this.at.sheet === 0 ? flow.querySelector<HTMLElement>('.open') : null;
    if (open) this.at.sheet = Math.floor((open.getBoundingClientRect().left - flow.getBoundingClientRect().left + flow.scrollLeft) / step);
    flow.scrollLeft = Math.min(this.sheets - 1, this.at.sheet) * step;
  }

  private renderTabs(): void {
    const here = sectionOf(this.at.route);
    this.tabs.innerHTML = this.sections.filter((s) => s.present?.() ?? true).map((s, i) => {
      const fresh = s.items().filter((x) => this.newness.isNew(x.key, Depth.Section)).length;
      return `<button type="button" data-act="tab" data-arg="${s.id}" class="${s.id === here ? 'active' : ''} ${s.id}" ${s.id === here ? 'aria-current="page"' : ''} title="${i + 1}"${fresh ? ` aria-label="${s.label}, ${fresh} new"` : ''}>${s.label}${fresh ? '<i class="bk-new"></i>' : ''}</button>`;
    }).join('');
    this.root.querySelector('.bk-last')!.textContent = String(this.tabs.childElementCount);
  }

  private renderHead(spread: Spread): void {
    const last = this.trail[this.trail.length - 1];
    const back = last ? `<button type="button" class="lb-back" data-act="back"><span aria-hidden="true">‹</span> Back to ${esc(this.nameOf(last.route))}</button>` : '';
    const isSearch = pageOf(this.at.route) === 'search';
    const section = this.section;
    const leaves = isSearch ? [] : (section.leaves?.() ?? []);
    const crumbs = isSearch ? [] : (spread.crumbs ?? []);
    const deep = crumbs.length > 1 || (crumbs.length === 1 && !leaves.some((l) => l.route === this.at.route || l.route === pageOf(this.at.route)));
    const root = section.id === 'own' || section.id === 'today' ? section.id : { mysteries: 'mysteries', nature: 'nature', places: 'places', skills: 'skills' }[section.id];
    const trail = deep ? `<span class="bk-crumbs">${[go(root, section.label), ...crumbs.map(([label, to]) => (to ? go(to, esc(label)) : `<b aria-current="page">${esc(label)}</b>`))].join('<i>›</i>')}</span>` : '';
    const page = pageOf(this.at.route);
    // The page of the section this one is nearest to.
    const nearest = leaves.find((l) => l.route === leafOf(page));
    const news = section.items();
    const fresh = (leaf: Route) => this.desk.dotFor(news.filter((i) => leafOf(pageOf(i.route)) === leaf).map((i) => i.key));
    const inside = leaves.length > 1 ? `<nav class="bk-leaves" aria-label="In ${section.label}">${leaves.map((l) => go(l.route, `${esc(l.label)}${l === nearest ? '' : fresh(l.route)}`, l === nearest ? 'active' : '', l === nearest ? 'aria-current="true"' : '')).join('')}</nav>` : '';
    const list = this.sheets < 2 && !!section.beside?.(this.at.route, 1);
    const listBack = this.sheets < 2 && !!section.beside?.(this.at.route, -1);
    const said = this.sheets > 1 ? `${this.at.sheet + 1} of ${this.sheets}` : (spread.turner ?? '');
    const arrow = (by: number, on: boolean, mark: string, label: string) => `<button type="button" data-act="turn" data-arg="${by}" ${on ? '' : 'disabled'} aria-label="${label}">${mark}</button>`;
    const pager = this.sheets > 1 || list || listBack
      ? `<div class="lb-pager">${arrow(-1, this.sheets > 1 ? this.at.sheet > 0 : listBack, '‹', 'Page before')}${said ? `<span>${said}</span>` : ''}${arrow(1, this.sheets > 1 ? this.at.sheet < this.sheets - 1 : list, '›', 'Page after')}</div>` : '';
    this.head.innerHTML = `<div>${back}${trail}</div><div>${inside}${pager}</div>`;
  }

  private nameOf(route: Route): string {
    if (pageOf(route) === 'search') return `“${argOf(route)}”`;
    return this.sections.find((s) => s.id === sectionOf(route))?.title(route) ?? 'Today';
  }

  /** A leaf falls across the page. Purely for the eye: everything beneath it can already be read and pressed. */
  private turned(dir: number): void {
    this.o.cue('page');
    const leaf = this.root.querySelector<HTMLElement>('.bk-leaf')!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    leaf.getAnimations().forEach((a) => a.cancel());
    leaf.classList.toggle('back', dir < 0);
    const [from, to] = dir < 0 ? [-180, 0] : [0, -180];
    leaf.animate(
      [{ transform: `rotateY(${from}deg)`, opacity: 1 }, { opacity: 1, offset: 0.8 }, { transform: `rotateY(${to}deg)`, opacity: 0 }],
      { duration: TURN, easing: 'cubic-bezier(0.45, 0.1, 0.4, 1)' },
    );
  }

  /**
   * Draws the visible sketches a few per frame, so a full spread never stalls the page turn. Until its turn comes each
   * shows the lines it is set out on (book.css). Where frames are slow each does more, so the wait stays short.
   */
  private paintSketches(): void {
    cancelAnimationFrame(this.sketching);
    const queue = [...this.body.querySelectorAll<HTMLCanvasElement>('canvas[data-sketch]')];
    let last = performance.now();
    const step = () => {
      const now = performance.now();
      const until = now + Math.max(24, Math.min(120, (now - last) * 0.6));
      last = now;
      while (queue.length && performance.now() < until) this.paintSketch(queue.shift()!);
      if (queue.length) this.sketching = requestAnimationFrame(step);
    };
    step();
  }

  private paintSketch(canvas: HTMLCanvasElement): void {
    const e = this.o.expedition.logbook.entry(canvas.dataset.sketch ?? '');
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!e || !w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const faint = !!canvas.dataset.faint;
    const key = `${e.key}|${faint}|${canvas.width}x${canvas.height}`;
    let art = this.sketches.get(key);
    if (art) this.sketches.delete(key);
    else {
      art = document.createElement('canvas');
      art.width = canvas.width;
      art.height = canvas.height;
      // Kept in ordinary memory, for the same reason as the scratch sheet in Sketches.ts.
      const g = art.getContext('2d', { willReadFrequently: true })!;
      g.scale(dpr, dpr);
      drawSketch(g, e.subject.record, w, h, { silhouette: faint });
    }
    this.sketches.set(key, art);
    if (this.sketches.size > SKETCH_CACHE) this.sketches.delete(this.sketches.keys().next().value!);
    canvas.getContext('2d')!.drawImage(art, 0, 0);
    canvas.dataset.drawn = '';
  }

  /* ---------------------------------------------------------------- finding things */

  private look(): void {
    const query = this.search.value.trim();
    const searching = pageOf(this.at.route) === 'search';
    if (!query) {
      if (searching) this.back();
      this.search.focus();
      return;
    }
    // Each letter typed refines the same page of results; only the first of them turns to it.
    if (searching) {
      this.at = { route: `search:${query}`, sheet: 0, focus: null };
      this.render();
    } else this.go(`search:${query}`);
    this.search.focus();
  }

  /** Everything the book holds that the player may know of. */
  private get index(): Findable[] {
    const keys = CONTROLS.flatMap((g) => g.list.map((c): Findable => ({ sort: 'Key', name: c.keys, words: `how do i key control ${c.does} ${c.words ?? ''} ${g.title}`, note: c.does, route: 'help' })));
    return [...this.sections.filter((s) => s.present?.() ?? true).flatMap((s) => s.findables()), ...keys];
  }

  private results(): Spread {
    const query = argOf(this.at.route);
    const list = find(this.index, query);
    const row = (f: Findable) => `<li><button type="button" data-go="${esc(f.route)}"><i>${esc(f.sort)}</i>${f.sort === 'Key' ? `<kbd>${esc(f.name)}</kbd>` : `<b>${esc(f.name)}</b>`}<span>${esc(f.note ?? '')}</span></button></li>`;
    const half = 12;
    return {
      left: `<header class="lb-head"><h2>“${esc(query)}”</h2><span class="lb-quiet">${list.length ? (list.length === 24 ? 'the best 24' : `${list.length} found`) : ''}</span></header>
        ${list.length ? `<ul class="bk-results">${list.slice(0, half).map(row).join('')}</ul>` : '<p class="lb-none">Nothing in the book answers to that. Things you have not found yet keep their names to themselves; try a kind, a habitat, or what it looked like.</p>'}`,
      right: list.length > half ? `<ul class="bk-results after">${list.slice(half).map(row).join('')}</ul>` : '',
    };
  }

  /* ---------------------------------------------------------------- words explained in place */

  private openWord(el: HTMLElement, term: string): void {
    const t = this.words.get(term);
    const was = this.root.querySelector('.bk-gloss');
    this.closeWord();
    if (!t || (was as HTMLElement | null)?.dataset.term === term) return;
    const note = document.createElement('div');
    note.className = 'bk-gloss';
    note.dataset.term = term;
    note.setAttribute('role', 'note');
    note.innerHTML = `<b>${esc(t.term)}</b><p>${esc(t.meaning)}</p>${go(`words:${t.term}`, 'All the words', 'bk-link')}`;
    this.body.append(note);
    const at = this.body.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const below = r.bottom + note.offsetHeight + 10 < at.bottom;
    note.style.left = `${Math.max(12, Math.min(at.width - note.offsetWidth - 12, r.left - at.left - 14))}px`;
    note.style.top = `${below ? r.bottom - at.top + 7 : r.top - at.top - note.offsetHeight - 7}px`;
    el.setAttribute('aria-expanded', 'true');
    this.live.textContent = `${t.term}: ${t.meaning}`;
  }

  /** @param always false keeps it while the focus is on it or on its word */
  private closeWord(always = true): boolean {
    const note = this.root.querySelector<HTMLElement>('.bk-gloss');
    if (!note) return false;
    const on = document.activeElement as HTMLElement | null;
    if (!always && (note.contains(on) || on?.dataset.arg === note.dataset.term)) return false;
    note.remove();
    this.root.querySelector('.bk-word[aria-expanded]')?.removeAttribute('aria-expanded');
    return true;
  }

  /* ---------------------------------------------------------------- pressing things */

  private focusKey(): string | null {
    const el = document.activeElement as HTMLElement | null;
    if (!el || !this.book.contains(el)) return null;
    return el.dataset.go ? `go ${el.dataset.go}` : el.dataset.act ? `act ${el.dataset.act} ${el.dataset.arg ?? ''}` : el.dataset.pick ? `pick ${el.dataset.pick}` : null;
  }

  private find(key: string): HTMLElement | undefined {
    const [how, name, ...arg] = key.split(' ');
    return [...this.body.querySelectorAll<HTMLElement>('button, select')].find((b) =>
      how === 'go' ? b.dataset.go === [name, ...arg].join(' ') : how === 'pick' ? b.dataset.pick === name : b.dataset.act === name && (b.dataset.arg ?? '') === arg.join(' '));
  }

  /** Opens a section at its first page; pressing the tab of an open one goes to its head. */
  private openSection(id: SectionId): void {
    this.search.value = '';
    this.go(id);
  }

  private click = (e: MouseEvent): void => {
    if (e.target === this.root) return this.close();
    const b = (e.target as Element).closest<HTMLElement>('[data-go], [data-act]');
    if (!b) return void this.closeWord();
    if ((b as HTMLButtonElement).disabled) return;
    const to = b.dataset.go;
    if (to === 'help') return this.o.openHelp();
    if (to) {
      if (pageOf(this.at.route) === 'search') this.search.value = '';
      return this.go(to);
    }
    const arg = b.dataset.arg ?? '';
    switch (b.dataset.act) {
      case 'tab': return this.openSection(arg as SectionId);
      case 'back': return void this.back();
      case 'turn': return this.turn(Number(arg));
      case 'help': return this.o.openHelp();
      case 'word': return this.openWord(b, arg);
      case 'map': {
        const p = this.o.ground().land.places.find((q) => `place:${q.id}` === arg);
        return this.o.openMap(p && { x: p.x, z: p.z, scale: 1.5 });
      }
      default: this.settle(this.section.act?.(b.dataset.act!, arg, this.at.route) ?? false);
    }
  };

  private keydown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.code)) return;
    // The game listens on the window too; nothing typed into the book should reach it.
    e.stopPropagation();
    const typing = document.activeElement === this.search;
    if (e.code === 'Tab') {
      e.preventDefault();
      return this.close();
    }
    if (typing) return this.typed(e);
    if (e.code === 'Escape') {
      e.preventDefault();
      if (this.closeWord() || this.section.key?.(e, this.at.route)) return;
      if (pageOf(this.at.route) === 'search') return this.leaveSearch();
      return this.close();
    }
    if (document.activeElement instanceof HTMLSelectElement && e.code !== 'Backspace') return;
    if (this.section.key?.(e, this.at.route)) return e.preventDefault();
    const digit = /^Digit([1-9])$/.exec(e.code);
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const doors: Record<string, Route> = { KeyJ: 'brook', KeyF: 'here', KeyH: 'album' };
    if (e.key === '?') this.o.openHelp();
    else if (e.key === '/') this.search.focus();
    else if (digit) {
      const tab = this.sections.filter((s) => s.present?.() ?? true)[Number(digit[1]) - 1];
      if (tab) this.openSection(tab.id);
    } else if (e.code === 'KeyM') this.o.openMap();
    else if (doors[e.code] && (e.code !== 'KeyH' || this.o.album())) this.toggle(doors[e.code] === 'album' && ['card', 'hours'].includes(pageOf(this.at.route)) ? this.at.route : doors[e.code]);
    else if (e.code === 'Backspace') this.back();
    else if (e.code === 'PageDown') this.turn(1);
    else if (e.code === 'PageUp') this.turn(-1);
    else if (arrows[e.code]) this.step(...arrows[e.code]);
    else return;
    e.preventDefault();
  };

  /** Keys while the search has the focus: down goes into the results, Enter opens the best. */
  private typed(e: KeyboardEvent): void {
    if (e.code === 'Escape') {
      e.preventDefault();
      if (pageOf(this.at.route) === 'search') this.leaveSearch();
      else this.book.focus({ preventScroll: true });
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      this.book.focus({ preventScroll: true });
      this.step(0, 1);
    } else if (e.code === 'Enter') {
      e.preventDefault();
      this.body.querySelector<HTMLElement>('.bk-results button')?.click();
    }
  }

  private leaveSearch(): void {
    this.search.value = '';
    if (!this.back()) this.go('today', true);
    this.book.focus({ preventScroll: true });
  }

  /** Moves the focus to the nearest control in a direction, and past the edge of the paper to the next page. */
  private step(dx: number, dy: number): void {
    const paper = this.body.getBoundingClientRect();
    const all = [...this.book.querySelectorAll<HTMLElement>('.bk-head button:not(:disabled), .lb-spread button:not(:disabled), .lb-spread select')].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.right > paper.left && r.left < paper.right;
    });
    const from = document.activeElement as HTMLElement | null;
    const inBody = (b: HTMLElement) => this.body.contains(b);
    if (!from || from === this.book || !this.book.contains(from)) return void (all.find((b) => inBody(b) && !b.closest('.lb-head')) ?? all.find(inBody) ?? all[0])?.focus();
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let least = Infinity;
    for (const b of all) {
      if (b === from) continue;
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2 - a.left - a.width / 2;
      const y = r.top + r.height / 2 - a.top - a.height / 2;
      const ahead = x * dx + y * dy;
      const aside = Math.abs(x * dy) + Math.abs(y * dx);
      if (ahead < 6) continue;
      const cost = ahead + aside * 2.4;
      if (cost < least) [best, least] = [b, cost];
    }
    if (best) best.focus({ preventScroll: true });
    else if (dx) this.turn(dx);
  }

  /* ---------------------------------------------------------------- saving */

  private get items(): BookItem[] {
    return this.sections.flatMap((s) => s.items());
  }

  serialize(): string {
    const route = pageOf(this.at.route) === 'search' ? 'today' : this.at.route;
    return JSON.stringify({ version: 1, day: this.day, route, sheet: this.at.sheet, seen: this.newness.serialize() });
  }

  /** Restores the book, or begins one. Whatever an older save already holds is taken as seen. */
  load(saved: string | null | undefined): void {
    let raw: { day?: unknown; route?: unknown; sheet?: unknown; seen?: unknown } = {};
    try {
      raw = JSON.parse(saved ?? '{}') ?? {};
    } catch {
      // Unreadable: open at the first page.
    }
    this.trail = [];
    this.mysteries.reset();
    this.day = typeof raw.day === 'number' ? raw.day : -1;
    this.at = { route: isRoute(raw.route) ? raw.route : 'today', sheet: typeof raw.sheet === 'number' ? raw.sheet : 0, focus: null };
    if (!this.newness.load(raw.seen)) this.newness.begin(this.items.map((i) => i.key));
    this.render();
  }

  /** The brook has changed: its pages, if open, are written afresh. */
  refresh(): void {
    if (['brook', 'here', 'today'].includes(pageOf(this.at.route))) this.render();
  }
}
