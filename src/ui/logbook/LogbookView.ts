/**
 * The field logbook: a two-page paper notebook over the game. Contents, specimens, places, cases with an evidence
 * board, Maren's pages and a glossary. It reads the Logbook and CaseBook it is given; answers to cases and core
 * readings go through `options` when supplied, so the game can hand out rewards.
 */
import { CORE_CLUE, MIN_PINNED, type CaseBook, type CaseRecord, type Verdict } from '../../nature/CaseFile';
import { GROUPS, HABITAT_LABEL, type CatalogueEntry, type EntryGroup, type EntryLevel, type Logbook, type Moment } from '../../nature/Logbook';
import { coreFromCase, generateRings } from '../../nature/TreeRings';
import type { HabitatId } from '../../nature/types';
import type { Season } from '../../sim/Types';
import { CoreView } from './CoreView';
import type { ProgressPages } from './ProgressPages';
import type { ReasoningPages } from './ReasoningPages';
import { drawSketch } from './Sketches';
import { seedOf } from './sketch/pen';
import { elevationBar, hourDial, seasonWheel } from './charts';
import type { SightingsPage } from './SightingsPage';
import './logbook.css';

export type LogbookPage = 'contents' | 'specimens' | 'places' | 'cases' | 'progress' | 'letters' | 'glossary' | 'sightings';

export interface LogbookViewOptions {
  /** Where and when the player is, for "worth looking for now". */
  now?: () => { day: number; season: Season; hour: number; habitat?: HabitatId; x?: number; z?: number };
  /** The player's standing, shown under the title. */
  rank?: () => { title: string; next: string | null };
  /** Crafts, field trips, site surveys and the player's own book. Without it their tab is left out. */
  progress?: ProgressPages;
  /** Pages of the questions that are worked out in a way of their own. */
  reasoning?: ReasoningPages;
  /** Cases the player may know about. Default: every case whose place or clues have been found. */
  openCases?: () => readonly CaseRecord[];
  /** Submits an answer. Default: straight to the CaseBook. */
  solve?: (caseId: string, hypothesisId: string, clueIds: readonly string[]) => Verdict;
  /** Notes that a case's core has been read. Default: straight to the CaseBook. */
  readCore?: (caseId: string) => void;
  /** Whether the player is equipped to take a case's core. Default: always. */
  canReadCore?: (caseId: string) => boolean;
  /** Letters found so far. */
  pages?: () => ReadonlyArray<{ id: string; title: string; text: string }>;
  glossary?: ReadonlyArray<{ term: string; meaning: string }>;
  /** Animals seen but not yet named. */
  sightings?: SightingsPage;
  /** Places marked on the map though not yet visited. */
  revealedPlaces?: () => Iterable<string>;
  /** Half the width of the mapped world (m). Default: fitted to places and sightings. */
  mapHalfExtent?: number;
  /** Paints terrain beneath the map, in map pixels. */
  drawMap?: (ctx: CanvasRenderingContext2D, size: number, toMap: (x: number, z: number) => [number, number]) => void;
  /** Lowest and highest ground (m), for the elevation chart. */
  elevationRange?: [number, number];
  /** Prints glued in beside an entry, as HTML. */
  prints?: (id: string) => string;
  /** Keys that close the book, as KeyboardEvent.code. Default: Tab. */
  closeKeys?: readonly string[];
}

type Show = 'all' | 'found' | 'missing';

interface Draft {
  hypothesis: string | null;
  pins: Set<string>;
  verdict: Verdict | null;
}

const TABS: ReadonlyArray<[LogbookPage, string]> = [
  ['contents', 'Contents'],
  ['specimens', 'Specimens'],
  ['places', 'Places'],
  ['cases', 'Cases'],
  ['progress', 'Crafts & trips'],
  ['letters', 'Maren’s pages'],
  ['glossary', 'Glossary'],
  ['sightings', 'To name'],
];

const LEVEL_LABEL: Record<EntryLevel, string> = { unknown: 'Not yet found', found: 'Found', studied: 'Studied', known: 'Known' };
const PER_PAGE = 9;
const TERMS_PER_PAGE = 8;
const CASES_PER_PAGE = 5;
const SKETCH_CACHE = 150;

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Ideas in an order fixed for each case but unrelated to how they were written, so position gives nothing away. */
const shuffled = (c: CaseRecord) => [...c.hypotheses].sort((a, b) => seedOf(`${c.id}/${a.id}`) - seedOf(`${c.id}/${b.id}`));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const groupLabel = (g: EntryGroup) => GROUPS.find((x) => x.id === g)?.label ?? g;
const clock = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const when = (m: Moment) => `Day ${m.day}, ${m.season}, ${clock(m.hour)}`;

/** Only web addresses become links; anything else is shown as text. */
function sourceLink(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:') return `<a href="${esc(u.href)}" target="_blank" rel="noopener">${esc(u.hostname.replace(/^www\./, ''))}</a>`;
  } catch {
    // Not an address.
  }
  return esc(url);
}

export class LogbookView {
  isOpen = false;
  onClose: (() => void) | null = null;
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly logbook: Logbook;
  private readonly cases: CaseBook;
  private readonly options: LogbookViewOptions;
  private page: LogbookPage = 'contents';
  private group: EntryGroup | null = null;
  private habitat: HabitatId | null = null;
  private show: Show = 'all';
  private query = '';
  private sheet = 0;
  /** Entry whose own page is open, and the page to go back to. */
  private detail: CatalogueEntry | null = null;
  private caseId: string | null = null;
  private letter: string | null = null;
  private readonly tabs: typeof TABS;
  private readonly drafts = new Map<string, Draft>();
  private core: CoreView | null = null;
  private readonly sketches = new Map<string, HTMLCanvasElement>();
  private sketching = 0;

  constructor(host: HTMLElement, logbook: Logbook, cases: CaseBook, options: LogbookViewOptions = {}) {
    this.logbook = logbook;
    this.cases = cases;
    this.options = options;
    this.tabs = TABS.filter(([id]) => (id !== 'progress' || options.progress) && (id !== 'sightings' || options.sightings));
    this.root = document.createElement('div');
    this.root.className = 'lb-backdrop hidden';
    this.root.innerHTML = `
      <div class="lb-book" role="dialog" aria-label="Field logbook" tabindex="-1">
        <nav class="lb-tabs">${this.tabs.map(([id, label], i) => `<button type="button" data-act="tab" data-arg="${id}" title="${i + 1}">${label}</button>`).join('')}
          <label class="lb-search"><span>Search</span><input type="search" placeholder="name, habitat, feature" aria-label="Search the logbook" /><kbd>/</kbd></label>
        </nav>
        <div class="lb-spread"></div>
        <p class="lb-foot"><kbd>1</kbd>–<kbd>${this.tabs.length}</kbd> sections <kbd>← ↑ ↓ →</kbd> move <kbd>Enter</kbd> open <kbd>PgUp</kbd> <kbd>PgDn</kbd> turn page <kbd>Esc</kbd> back</p>
      </div>`;
    host.append(this.root);
    this.body = this.root.querySelector('.lb-spread')!;
    this.root.addEventListener('click', this.click);
    this.root.addEventListener('change', (ev) => {
      const s = ev.target as HTMLSelectElement;
      if (s.dataset.filter === 'group') this.group = (s.value || null) as EntryGroup | null;
      else if (s.dataset.filter === 'habitat') this.habitat = (s.value || null) as HabitatId | null;
      else return;
      this.sheet = 0;
      this.render();
    });
    this.search.addEventListener('input', () => {
      this.query = this.search.value.trim();
      this.sheet = 0;
      this.detail = null;
      if (this.page !== 'glossary') this.page = 'specimens';
      // A search looks through the whole book.
      if (this.query) [this.group, this.habitat, this.show] = [null, null, 'all'];
      this.render();
    });
  }

  private get search(): HTMLInputElement {
    return this.root.querySelector('.lb-search input')!;
  }

  open(page?: LogbookPage): void {
    if (page) this.turnTo(page);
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
    this.closeCore();
    window.removeEventListener('keydown', this.keydown, true);
    this.root.classList.add('hidden');
    this.onClose?.();
  }

  toggle(page?: LogbookPage): void {
    if (this.isOpen && (!page || page === this.page)) this.close();
    else this.open(page);
  }

  /** Opens the book at one entry, by kind-qualified key or bare id. */
  showEntry(id: string): void {
    const e = this.logbook.entry(id);
    if (!e) return;
    this.open(e.kind === 'place' ? 'places' : 'specimens');
    this.detail = e;
    this.render();
  }

  /** Opens the book at one case. */
  showCase(id: string): void {
    this.open('cases');
    this.caseId = id;
    this.render();
  }

  dispose(): void {
    this.onClose = null;
    this.close();
    cancelAnimationFrame(this.sketching);
    this.sketches.clear();
    this.root.remove();
  }

  render(): void {
    if (!this.isOpen) return;
    this.closeCore();
    const active = document.activeElement as HTMLElement | null;
    const focus = active && this.body.contains(active) && active.dataset.act ? [active.dataset.act, active.dataset.arg ?? ''] : null;
    this.root.querySelectorAll<HTMLElement>('.lb-tabs [data-act]').forEach((b) => b.classList.toggle('active', b.dataset.arg === this.page));
    this.body.innerHTML = this.detail ? this.entryPage(this.detail) : this.pageHtml();
    this.paintSketches();
    this.options.sightings?.paint(this.root);
    const map = this.body.querySelector<HTMLCanvasElement>('canvas.lb-map');
    if (map) this.paintMap(map, this.detail);
    this.threadBoard();
    if (focus) {
      const again = [...this.body.querySelectorAll<HTMLElement>('[data-act]')].find((b) => b.dataset.act === focus[0] && (b.dataset.arg ?? '') === focus[1]);
      (again ?? this.root.querySelector<HTMLElement>('.lb-book')!).focus({ preventScroll: true });
    }
  }

  private pageHtml(): string {
    switch (this.page) {
      case 'contents': return this.contentsPage();
      case 'specimens': return this.specimensPage();
      case 'places': return this.placesPage();
      case 'cases': return this.caseId && this.caseList().some((c) => c.id === this.caseId) ? this.casePage(this.cases.get(this.caseId)!) : this.casesPage();
      case 'progress': return this.options.progress!.html();
      case 'letters': return this.lettersPage();
      case 'glossary': return this.glossaryPage();
      case 'sightings': return this.options.sightings?.html() ?? '';
    }
  }

  /* ---------- contents ---------- */

  private contentsPage(): string {
    const p = this.logbook.progress();
    const now = this.options.now?.();
    const rank = this.options.rank?.();
    const tick = (n: number, total: number) => `<i class="lb-meter"><i style="width:${total ? (n / total) * 100 : 0}%"></i></i>`;
    const groups = p.groups.map((g) => `
      <li><button type="button" data-act="${g.id === 'place' ? 'tab' : 'group'}" data-arg="${g.id === 'place' ? 'places' : g.id}">
        <b>${esc(g.label)}</b><span class="lb-lead"></span>${tick(g.found, g.total)}<span class="lb-count">${g.found} / ${g.total}</span></button></li>`).join('');
    const habitats = p.habitats.map((h) => `
      <li><button type="button" data-act="habitat" data-arg="${h.id}"><b>${esc(h.label)}</b><span class="lb-lead"></span><span class="lb-count">${h.found} / ${h.total}</span></button></li>`).join('');
    const hints = this.logbook.hints({ habitat: now?.habitat, season: now?.season, hour: now?.hour, limit: 3 });
    const next = this.options.progress?.suggestions();
    const recent = this.logbook.recent(4).map(({ entry, data }) => `
      <li><button type="button" data-act="entry" data-arg="${esc(entry.key)}"><b>${esc(entry.name)}</b><span class="lb-lead"></span><span class="lb-count">${esc(when(data.last))}</span></button></li>`).join('');
    return `
      <section class="lb-page">
        <header class="lb-title"><h1>Field Logbook</h1>
          <p>${rank ? `<b>${esc(rank.title)}</b> · ` : ''}${p.found} of ${p.total} recorded · ${p.studied} studied · ${p.known} known</p>${rank?.next ? `<p class="lb-quiet">${esc(rank.next)}</p>` : ''}</header>
        <ul class="lb-index lb-groups">${groups}</ul>
      </section>
      <section class="lb-page">
        <h2>${next ? 'What would be interesting now' : `Worth looking for${now ? ' today' : ''}`}</h2>
        ${next || `<ul class="lb-hints">${hints.map((h) => `<li${h.now ? ' class="now"' : ''}>${esc(h.text)}</li>`).join('') || '<li>You have found everything there is to find here. Go back and watch it change.</li>'}</ul>`}
        <h2>By habitat</h2><ul class="lb-index lb-two">${habitats}</ul>
        <h2>Latest records</h2><ul class="lb-index">${recent || '<li class="lb-quiet">Nothing written down yet. Look closely at something and record it.</li>'}</ul>
      </section>`;
  }

  /* ---------- specimens ---------- */

  private filtered(): CatalogueEntry[] {
    const q = this.query.toLowerCase();
    return this.logbook.entries.filter((e) => {
      if (e.kind === 'place' && !q) return false;
      if (this.group && e.group !== this.group) return false;
      if (this.habitat && !e.habitats.includes(this.habitat)) return false;
      const unknown = this.logbook.level(e) === 'unknown';
      if ((this.show === 'found' && unknown) || (this.show === 'missing' && !unknown)) return false;
      if (!q) return true;
      const habitats = e.habitats.map((h) => HABITAT_LABEL[h]).join(' ');
      // An unrecorded entry must not answer to its name, or searching would give it away.
      const text = unknown ? `${habitats} ${groupLabel(e.group)}` : `${e.name} ${e.latin ?? ''} ${e.fieldMarks} ${habitats} ${groupLabel(e.group)} ${e.subgroup ?? ''}`;
      return text.toLowerCase().includes(q);
    });
  }

  private card(e: CatalogueEntry): string {
    const level = this.logbook.level(e);
    if (level === 'unknown') {
      return `<button type="button" class="lb-card unknown" data-act="entry" data-arg="${esc(e.key)}" title="${esc(this.logbook.hint(e))}">
        <canvas data-sketch="${esc(e.key)}" data-faint="1" aria-hidden="true"></canvas><b>Not yet found</b><span>${esc(this.shortHint(e))}</span></button>`;
    }
    return `<button type="button" class="lb-card ${level}" data-act="entry" data-arg="${esc(e.key)}">
      <canvas data-sketch="${esc(e.key)}" aria-hidden="true"></canvas><b>${esc(e.name)}</b><span>${this.pips(level)}<i>${esc(e.latin ?? e.subgroup ?? '')}</i></span></button>`;
  }

  private shortHint(e: CatalogueEntry): string {
    return this.logbook.hint(e).split(/(?<=\.) /)[0];
  }

  private pips(level: EntryLevel): string {
    const n = level === 'known' ? 3 : level === 'studied' ? 2 : level === 'found' ? 1 : 0;
    return `<span class="lb-pips" title="${LEVEL_LABEL[level]}" aria-label="${LEVEL_LABEL[level]}">${'●'.repeat(n)}${'○'.repeat(3 - n)}</span>`;
  }

  private pager(pages: number): string {
    this.sheet = Math.max(0, Math.min(pages - 1, this.sheet));
    if (pages < 2) return '';
    return `<div class="lb-pager"><button type="button" data-act="turn" data-arg="-1" ${this.sheet ? '' : 'disabled'} aria-label="Previous page">‹</button>
      <span>${this.sheet + 1} of ${pages}</span>
      <button type="button" data-act="turn" data-arg="1" ${this.sheet < pages - 1 ? '' : 'disabled'} aria-label="Next page">›</button></div>`;
  }

  private specimensPage(): string {
    const list = this.filtered();
    const pager = this.pager(Math.ceil(list.length / (PER_PAGE * 2)));
    const cards = list.slice(this.sheet * PER_PAGE * 2, (this.sheet + 1) * PER_PAGE * 2).map((e) => this.card(e));
    const found = list.filter((e) => this.logbook.level(e) !== 'unknown').length;
    const title = this.query ? `“${esc(this.query)}”` : this.group ? esc(groupLabel(this.group)) : this.habitat ? esc(HABITAT_LABEL[this.habitat]) : 'All specimens';
    const chip = (s: Show, label: string) => `<button type="button" class="${this.show === s ? 'active' : ''}" data-act="show" data-arg="${s}">${label}</button>`;
    const option = (value: string, label: string, on: boolean) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
    const groups = this.logbook.progress().groups.filter((g) => g.id !== 'place');
    return `
      <section class="lb-page">
        <header class="lb-head"><h2>${title}</h2><span class="lb-quiet">${found} of ${list.length} found</span></header>
        <div class="lb-cards">${cards.slice(0, PER_PAGE).join('') || `<p class="lb-quiet lb-none">${this.query ? 'Nothing recorded answers to that. Names you have not found yet stay hidden.' : 'Nothing here.'}</p>`}</div>
      </section>
      <section class="lb-page">
        <header class="lb-head"><div class="lb-chips">${chip('all', 'All')}${chip('found', 'Found')}${chip('missing', 'Missing')}
          <select data-filter="group" aria-label="Group">${option('', 'Every group', !this.group)}${groups.map((g) => option(g.id, g.label, g.id === this.group)).join('')}</select>
          <select data-filter="habitat" aria-label="Habitat">${option('', 'Every habitat', !this.habitat)}${Object.entries(HABITAT_LABEL).map(([id, label]) => option(id, label, id === this.habitat)).join('')}</select></div>${pager}</header>
        <div class="lb-cards">${cards.slice(PER_PAGE).join('')}</div>
      </section>`;
  }

  /* ---------- one entry ---------- */

  private entryPage(e: CatalogueEntry): string {
    const level = this.logbook.level(e);
    const back = `<button type="button" class="lb-back" data-act="back">‹ ${e.kind === 'place' ? 'Places' : esc(this.query ? 'Search' : this.group ? groupLabel(this.group) : 'Specimens')}</button>`;
    if (level === 'unknown') {
      const place = e.kind === 'place';
      return `
        <section class="lb-page lb-entry">${back}
          <canvas class="lb-plate" data-sketch="${esc(e.key)}" data-faint="1"></canvas>
          <h2 class="lb-name">${place ? 'A place you have not reached' : 'Not yet found'}</h2>
          <p class="lb-quiet">${esc(groupLabel(e.group))}</p></section>
        <section class="lb-page"><h2>Where to look</h2><p class="lb-hint">${esc(this.logbook.hint(e))}</p>
          ${e.habitats.length && !place ? `<h3>Habitats to try</h3>${this.habitatChips(e)}` : ''}
          <p class="lb-quiet">Look closely at it and record it, and this page will fill in.</p></section>`;
    }
    const d = this.logbook.dataFor(e)!;
    const req = this.logbook.requirement(e);
    const found = e.kind === 'evidence' ? 'What it means' : e.kind === 'sky' ? 'When to look' : 'What it tells you';
    const states = Object.entries(d.states).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, n]) => `${esc(s)}${n > 1 ? ` ×${n}` : ''}`).join(', ');
    const unlocks = e.unlocks.map((u) => {
      const open = u.level === 'studied' ? level === 'studied' || level === 'known' : level === 'known';
      return open
        ? `<div class="lb-fact"><h3>${esc(u.title)}</h3><p>${esc(u.text)}</p></div>`
        : `<div class="lb-fact locked"><h3>${esc(u.title)}</h3><p>Opens once this is ${u.level}.</p></div>`;
    }).join('');
    const ladder = (['found', 'studied', 'known'] as const).map((l) => {
      const done = l === 'found' || (l === 'studied' && level !== 'found') || level === 'known';
      return `<li class="${done ? 'done' : ''}">${LEVEL_LABEL[l]}</li>`;
    }).join('');
    const sources = e.sources.length ? `Source: ${e.sources.map(sourceLink).join(', ')}` : e.kind === 'place' ? '' : 'No published source is attached to this entry.';
    const check = e.kind === 'place' ? '' : e.verified ? '<span class="lb-verified">✓ checked against its source</span>' : '<span class="lb-unverified">not yet checked against its source</span>';
    const caution = e.caution ? `<p class="${e.kind === 'evidence' ? 'lb-apart' : 'lb-caution'}"><b>${e.kind === 'evidence' ? 'Telling it apart' : 'Take care'}.</b> ${esc(e.caution)}</p>` : '';
    const seasons = e.seasons;
    return `
      <section class="lb-page lb-entry">${back}
        <canvas class="lb-plate" data-sketch="${esc(e.key)}"></canvas>
        <h2 class="lb-name">${esc(e.name)} ${e.latin ? `<i>${esc(e.latin)}</i>` : ''}</h2>
        <p class="lb-marks">${esc(e.fieldMarks)}</p>
        ${caution}
        ${e.indicates ? `<h3>${found}</h3><p>${esc(e.indicates)}</p>` : ''}
        ${e.kind === 'fauna' ? (this.options.prints?.(e.id) ?? '') : ''}
      </section>
      <section class="lb-page lb-own">
        <header class="lb-head"><ol class="lb-ladder">${ladder}</ol><span class="lb-quiet">${plural(d.count, 'record')} · ${plural(d.days, 'day')}</span></header>
        <div class="lb-charts">
          <figure>${seasonWheel(d, seasons)}<figcaption>Seasons</figcaption></figure>
          <figure>${hourDial(d, e.active)}<figcaption>Hours</figcaption></figure>
          <figure>${elevationBar(d, this.options.elevationRange ?? [300, 1400])}<figcaption>Elevation</figcaption></figure>
          <figure><canvas class="lb-map lb-chart" data-small="1"></canvas><figcaption>Where</figcaption></figure>
        </div>
        ${e.kind === 'place' || !e.habitats.length ? '' : this.habitatChips(e)}
        <dl class="lb-dates"><dt>First</dt><dd>${esc(when(d.first))}, ${esc(HABITAT_LABEL[d.first.habitat].toLowerCase())}</dd>
          <dt>Last</dt><dd>${esc(when(d.last))}, ${esc(HABITAT_LABEL[d.last.habitat].toLowerCase())}</dd>
          ${states ? `<dt>Noted</dt><dd>${states}</dd>` : ''}${this.options.sightings?.history(e) ?? ''}</dl>
        ${unlocks}
        ${req.next ? `<div class="lb-next"><i class="lb-meter"><i style="width:${Math.round(req.progress * 100)}%"></i></i><p><b>To know it better.</b> ${esc(req.advice.slice(0, 2).join(' '))}</p></div>` : ''}
        ${sources || check ? `<p class="lb-sources">${[check, sources].filter(Boolean).join(' · ')}</p>` : ''}
      </section>`;
  }

  private habitatChips(e: CatalogueEntry): string {
    const seen = this.logbook.dataFor(e)?.habitats ?? {};
    const all = [...new Set([...e.habitats, ...(Object.keys(seen) as HabitatId[])])];
    return `<ul class="lb-habitats">${all.map((h) => `<li class="${seen[h] ? 'seen' : ''}">${esc(HABITAT_LABEL[h])}${seen[h] ? ` <b>${seen[h]}</b>` : ''}</li>`).join('')}</ul>`;
  }

  /* ---------- places ---------- */

  private placeEntries(): CatalogueEntry[] {
    return this.logbook.entries.filter((e) => e.kind === 'place');
  }

  private placesPage(): string {
    const revealed = new Set(this.options.revealedPlaces?.() ?? []);
    const rows = this.placeEntries().map((e) => {
      const level = this.logbook.level(e);
      const marked = revealed.has(e.id);
      const visited = level !== 'unknown';
      const detail = visited ? esc(e.habitats.map((h) => HABITAT_LABEL[h].toLowerCase()).join(', ')) : esc(this.logbook.hint(e));
      return { order: visited ? 0 : marked ? 1 : 2, html: `<li><button type="button" class="${visited ? '' : 'unknown'}" data-act="entry" data-arg="${esc(e.key)}">
        <b>${visited || marked ? esc(e.name) : 'Somewhere else'}</b><span>${detail}</span>${visited ? this.pips(level) : marked ? '<span class="lb-quiet">on your map</span>' : ''}</button></li>` };
    });
    rows.sort((a, b) => a.order - b.order);
    const pager = this.pager(Math.ceil(rows.length / 10));
    return `
      <section class="lb-page"><header class="lb-head"><h2>Places</h2>${pager}</header>
        <ul class="lb-places">${rows.slice(this.sheet * 10, this.sheet * 10 + 10).map((r) => r.html).join('') || '<li class="lb-quiet">No places are listed.</li>'}</ul></section>
      <section class="lb-page"><canvas class="lb-map"></canvas>
        <p class="lb-key"><span class="k-visited">visited</span> <span class="k-marked">to visit</span> <span class="k-seen">your records</span>${this.options.now?.().x === undefined ? '' : ' <span class="k-you">you</span>'}</p></section>`;
  }

  private paintMap(canvas: HTMLCanvasElement, only: CatalogueEntry | null): void {
    const size = canvas.clientWidth;
    if (!size) return;
    const small = !!canvas.dataset.small;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(size * dpr);
    const g = canvas.getContext('2d')!;
    g.scale(dpr, dpr);
    const places = this.placeEntries().flatMap((e) => (e.subject.kind === 'place' && e.subject.record.x !== undefined && e.subject.record.z !== undefined ? [{ e, x: e.subject.record.x, z: e.subject.record.z }] : []));
    const entries = only ? [only] : this.logbook.entries.filter((e) => e.kind !== 'place');
    const sites = entries.flatMap((e) => this.logbook.dataFor(e)?.sites ?? []);
    const half = this.options.mapHalfExtent ?? Math.max(120, ...[...places, ...sites].flatMap((p) => [Math.abs(p.x), Math.abs(p.z)])) * 1.1;
    const toMap = (x: number, z: number): [number, number] => [((x + half) / (half * 2)) * size, ((z + half) / (half * 2)) * size];
    g.fillStyle = 'rgba(214, 208, 166, 0.35)';
    g.fillRect(0, 0, size, size);
    if (this.options.drawMap) {
      g.save();
      this.options.drawMap(g, size, toMap);
      g.restore();
    }
    g.strokeStyle = 'rgba(60, 50, 35, 0.13)';
    g.lineWidth = 1;
    const step = small ? 4 : 8;
    for (let i = 1; i < step; i++) {
      const v = Math.round((i / step) * size) + 0.5;
      g.beginPath();
      g.moveTo(v, 0);
      g.lineTo(v, size);
      g.moveTo(0, v);
      g.lineTo(size, v);
      g.stroke();
    }
    for (const s of sites) {
      const [x, y] = toMap(s.x, s.z);
      g.fillStyle = only ? 'rgba(138, 58, 42, 0.8)' : 'rgba(92, 112, 66, 0.55)';
      g.beginPath();
      g.arc(x, y, only ? 2.4 + Math.min(3, Math.sqrt(s.n)) : 2.2, 0, Math.PI * 2);
      g.fill();
    }
    if (small) return;
    const revealed = new Set(this.options.revealedPlaces?.() ?? []);
    g.font = 'italic 13px Georgia, serif';
    g.textBaseline = 'middle';
    const shown = places.filter((p) => this.logbook.level(p.e) !== 'unknown' || revealed.has(p.e.id));
    const boxes = shown.map((p): [number, number, number, number] => {
      const [x, y] = toMap(p.x, p.z);
      return [x - 7, y - 7, 14, 14];
    });
    for (const p of shown) {
      const visited = this.logbook.level(p.e) !== 'unknown';
      const [x, y] = toMap(p.x, p.z);
      g.strokeStyle = visited ? '#5a3f24' : 'rgba(90, 63, 36, 0.65)';
      g.lineWidth = 1.4;
      g.setLineDash(visited ? [] : [3, 3]);
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      if (visited) {
        g.fillStyle = '#8a5a32';
        g.beginPath();
        g.arc(x, y, 2.6, 0, Math.PI * 2);
        g.fill();
      }
      const w = g.measureText(p.e.name).width;
      // First spot around the marker where the name covers no other.
      const spots: Array<[number, number]> = [[x + 10, y], [x - 10 - w, y], [x - w / 2, y - 14], [x - w / 2, y + 14]];
      const free = spots.find(([lx, ly]) => lx > 2 && lx + w < size - 2 && boxes.every(([bx, by, bw, bh]) => lx > bx + bw || lx + w < bx || ly - 8 > by + bh || ly + 8 < by)) ?? spots[x + 10 + w > size ? 1 : 0];
      boxes.push([free[0], free[1] - 8, w, 16]);
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(236, 227, 203, 0.85)';
      g.strokeText(p.e.name, free[0], free[1]);
      g.fillStyle = visited ? '#2c261c' : '#786c55';
      g.fillText(p.e.name, free[0], free[1]);
    }
    const here = this.options.now?.();
    if (here?.x !== undefined && here.z !== undefined) {
      const [x, y] = toMap(here.x, here.z);
      g.fillStyle = '#9a3b22';
      g.beginPath();
      g.moveTo(x, y - 8);
      g.lineTo(x + 6, y + 6);
      g.lineTo(x, y + 3);
      g.lineTo(x - 6, y + 6);
      g.fill();
    }
    g.fillStyle = '#5a4a32';
    g.textAlign = 'center';
    g.fillText('N', size - 16, 26);
    g.beginPath();
    g.moveTo(size - 16, 6);
    g.lineTo(size - 12, 17);
    g.lineTo(size - 20, 17);
    g.fill();
  }

  /* ---------- cases ---------- */

  private caseList(): readonly CaseRecord[] {
    return this.options.openCases?.() ?? this.cases.cases.filter((c) => this.cases.progress(c.id).status !== 'unopened');
  }

  private placeName(id: string): string {
    return this.logbook.entry(id, 'place')?.name ?? capital(id.replace(/_/g, ' '));
  }

  private casesPage(): string {
    const all = this.caseList();
    const rank = { ready: 0, open: 1, unopened: 2, solved: 3 };
    const list = [...all].sort((a, b) => rank[this.cases.progress(a.id).status] - rank[this.cases.progress(b.id).status]);
    const solved = all.filter((c) => this.cases.state(c.id).solved).length;
    const pager = this.pager(Math.ceil(list.length / (CASES_PER_PAGE * 2)));
    const rows = list.slice(this.sheet * CASES_PER_PAGE * 2, (this.sheet + 1) * CASES_PER_PAGE * 2).map((c) => {
      const p = this.cases.progress(c.id);
      const n = p.found.filter((k) => k !== CORE_CLUE).length;
      const mark = p.status === 'solved' ? 'Solved' : p.status === 'ready' ? 'Ready to answer' : `${n} of ${c.clues.length} clues`;
      return `<li><button type="button" class="lb-case ${p.status}" data-act="case" data-arg="${esc(c.id)}">
        <b>${esc(c.title)}</b><span class="lb-stamp">${mark}</span><i>${esc(c.question)}</i><span class="lb-quiet">${esc(this.placeName(c.place))}</span></button></li>`;
    });
    return `
      <section class="lb-page"><header class="lb-head"><h2>What happened here?</h2><span class="lb-quiet">${solved} of ${this.cases.cases.length} solved</span></header>
        <ul class="lb-caselist">${rows.slice(0, CASES_PER_PAGE).join('') || '<li class="lb-quiet lb-none">No questions yet. Walk the valley and look at the ground: every place has a story, and most of it is still lying about.</li>'}</ul></section>
      <section class="lb-page"><header class="lb-head"><span></span>${pager}</header><ul class="lb-caselist">${rows.slice(CASES_PER_PAGE).join('')}</ul>${this.options.progress?.sealed() ?? ''}</section>`;
  }

  private draft(id: string): Draft {
    let d = this.drafts.get(id);
    if (!d) {
      const solved = this.cases.state(id).solved;
      this.drafts.set(id, (d = { hypothesis: solved?.hypothesis ?? null, pins: new Set(solved?.clues), verdict: null }));
    }
    return d;
  }

  private casePage(c: CaseRecord): string {
    const own = this.options.reasoning?.spread(c.id);
    if (own) return `<section class="lb-page"><button type="button" class="lb-back" data-act="back">‹ All cases</button><h2 class="lb-name">${esc(c.title)}</h2><p class="lb-quiet">${esc(this.placeName(c.place))}</p>${own.left}</section><section class="lb-page">${own.right}</section>`;
    const p = this.cases.progress(c.id);
    const s = this.cases.state(c.id);
    const d = this.draft(c.id);
    const solved = p.status === 'solved';
    const v = d.verdict;
    const ideas = shuffled(c).map((h, i) => {
      const refuted = s.refuted.includes(h.id);
      const state = solved && s.solved?.hypothesis === h.id ? 'right' : refuted ? 'refuted' : '';
      return `<li><button type="button" class="lb-idea ${state} ${d.hypothesis === h.id ? 'active' : ''}" data-act="idea" data-arg="${esc(h.id)}" aria-pressed="${d.hypothesis === h.id}" ${solved ? 'disabled' : ''}>
        <span>${String.fromCharCode(65 + i)}</span><b>${esc(h.text)}</b>${refuted ? '<em>argued, did not hold</em>' : ''}</button></li>`;
    }).join('');
    const bearing = (id: string) => v?.clues.find((k) => k.id === id)?.bearing;
    const clue = (id: string) => {
      const e = this.logbook.entry(id);
      const isCore = id === CORE_CLUE;
      const have = p.found.includes(id);
      const measured = e || isCore ? null : this.options.progress?.finding(id);
      if (isCore && !have) {
        const able = p.status !== 'unopened' && (this.options.canReadCore?.(c.id) ?? true);
        return `<button type="button" class="lb-clue core" data-act="core" data-arg="${esc(c.id)}" ${able ? '' : 'disabled'} title="${able ? 'Take a core and read its rings' : 'A core is taken where the tree stands, with the borer in hand'}">
          <span class="lb-rings"></span><b>${able ? 'Read a tree core' : 'A core would help'}</b></button>`;
      }
      if (!have) {
        return `<div class="lb-clue missing" title="${esc(e ? this.logbook.hint(e) : '')}">${e ? `<canvas data-sketch="${esc(e.key)}" data-faint="1"></canvas>` : (measured ?? '')}<b>${measured ? 'Still to measure' : 'Still to find'}</b></div>`;
      }
      const b = bearing(id);
      const pinned = d.pins.has(id);
      return `<button type="button" class="lb-clue ${pinned ? 'pinned' : ''} ${b ?? ''}" data-act="pin" data-arg="${esc(id)}" aria-pressed="${pinned}" ${solved ? 'disabled' : ''}>
        ${isCore ? '<span class="lb-rings"></span>' : measured ? measured : `<canvas data-sketch="${esc(e?.key ?? '')}"></canvas>`}<b>${esc(this.cases.clueName(id))}</b>${b ? `<em>${b === 'supports' ? 'fits' : b === 'contradicts' ? 'does not fit' : 'could be either'}</em>` : ''}</button>`;
    };
    const ids = [...c.clues, ...(c.core ? [CORE_CLUE] : [])];
    const chosen = c.hypotheses.find((h) => h.id === d.hypothesis);
    const n = p.found.length;
    const enoughPins = Math.min(MIN_PINNED, c.clues.length);
    let below: string;
    if (solved) {
      const h = c.hypotheses.find((x) => x.id === s.solved?.hypothesis);
      below = `<div class="lb-verdict solved"><h3>Solved</h3><p>${esc(v?.feedback ?? h?.feedback ?? '')}</p><p>${esc(c.explanation)}</p>
        ${c.reward.page ? `<button type="button" data-act="letter" data-arg="${esc(c.id)}">Read what Maren wrote</button>` : ''}</div>`;
    } else if (v) {
      // The stamps already say what fits; words are for what does not.
      const lines = v.clues.filter((k) => k.bearing === 'contradicts').map((k) => `<li class="${k.bearing}"><b>${esc(k.name)}.</b> ${esc(k.text.replace(/^Does not fit\. ?/, ''))}</li>`).join('');
      below = `<div class="lb-verdict ${v.outcome}"><h3>${v.outcome === 'wrong' ? 'That does not hold' : 'Not enough to go on'}</h3><p>${esc(v.feedback)}</p>
        ${v.unexplained.filter((u) => !lines || !u.startsWith('Your own evidence')).map((u) => `<p class="lb-open">${esc(u)}</p>`).join('')}${lines ? `<ul>${lines}</ul>` : ''}</div>`;
    } else {
      const todo = p.status !== 'ready' ? `Find ${plural(Math.max(1, p.needed - n), 'more clue')} before you argue a case.` : !chosen ? 'Choose the idea you believe, on the left.' : d.pins.size < enoughPins ? `Pin at least ${enoughPins === 1 ? 'one clue' : `${enoughPins} clues`} that support it.` : 'Does every clue you pinned fit? Then make your case.';
      below = `<p class="lb-hint">${todo}</p>`;
    }
    const can = p.status === 'ready' && chosen && d.pins.size >= enoughPins;
    return `
      <section class="lb-page"><button type="button" class="lb-back" data-act="back">‹ All cases</button>
        <h2 class="lb-name">${esc(c.title)}</h2><p class="lb-quiet">${esc(this.placeName(c.place))}</p>
        <p class="lb-intro">${esc(c.intro)}</p><p class="lb-question">${esc(c.question)}</p>${this.options.progress?.survey(c.id) ?? ''}
        <ol class="lb-ideas">${ideas}</ol></section>
      <section class="lb-page">
        <div class="lb-board" data-count="${ids.length}"><svg class="lb-threads" aria-hidden="true"></svg>
          <div class="lb-theory">${chosen ? esc(chosen.text) : 'Your idea goes here'}</div>
          <div class="lb-clues">${ids.map(clue).join('')}</div></div>
        ${solved ? '' : `<div class="lb-actions"><span class="lb-quiet">${p.found.filter((k) => k !== CORE_CLUE).length} of ${c.clues.length} clues found</span>
          <button type="button" class="lb-primary" data-act="argue" ${can ? '' : 'disabled'}>Make the case</button></div>`}
        ${below}</section>`;
  }

  /** Red thread from the idea to each pinned clue. */
  private threadBoard(): void {
    const board = this.body.querySelector<HTMLElement>('.lb-board');
    const svg = board?.querySelector('svg');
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

  private argue(): void {
    const d = this.caseId ? this.draft(this.caseId) : null;
    if (!this.caseId || !d?.hypothesis) return;
    const clues = [...d.pins];
    d.verdict = this.options.solve?.(this.caseId, d.hypothesis, clues) ?? this.cases.submit(this.caseId, d.hypothesis, clues);
    this.render();
  }

  private openCore(id: string): void {
    const c = this.cases.get(id);
    if (!c?.core) return;
    const core = generateRings(coreFromCase(c.core, c.id));
    const name = c.core.species ? this.logbook.entry(c.core.species, 'flora')?.name : undefined;
    this.closeCore();
    this.body.innerHTML = `
      <section class="lb-page lb-wide"><button type="button" class="lb-back" data-act="core-back">‹ ${esc(c.title)}</button>
        <h2>Core from ${name ? `an old ${esc(name.toLowerCase())}` : 'an old tree'}</h2>
        <p>Each pale band and dark line is one year. A tree crowded by its neighbours lays down thin rings; take the neighbours away and the rings widen within a year or two. <b>Find the ring where growth suddenly jumped</b>, and click it.</p>
        <div class="lb-corehost"></div></section>`;
    let read = this.cases.state(id).coreRead;
    this.core = new CoreView(this.body.querySelector<HTMLElement>('.lb-corehost')!, core, {
      onMark: (score) => {
        if (!score.hit || read) return;
        read = true;
        if (this.options.readCore) this.options.readCore(id);
        else this.cases.readCore(id);
        this.draft(id).verdict = null;
        const back = this.body.querySelector<HTMLElement>('[data-act="core-back"]');
        if (back) back.textContent = '‹ Take this to the evidence board';
      },
    });
    this.core.element.querySelector('canvas')?.focus({ preventScroll: true });
  }

  private closeCore(): void {
    this.core?.dispose();
    this.core = null;
  }

  /* ---------- letters and glossary ---------- */

  private lettersPage(): string {
    const pages = this.options.pages?.() ?? this.cases.cases.flatMap((c) => (c.reward.page && this.cases.state(c.id).solved ? [{ id: c.id, title: c.title, text: c.reward.page }] : []));
    if (!pages.length) {
      return `<section class="lb-page"><header class="lb-head"><h2>Maren’s pages</h2></header>
        <p class="lb-quiet lb-none">Loose pages from an older notebook turn up as you work out what happened in each place.</p></section><section class="lb-page"></section>`;
    }
    const open = pages.find((p) => p.id === this.letter) ?? pages[pages.length - 1];
    // A dash and initials at the end are the signature, set on their own line.
    const [, text, sign] = /^([\s\S]*?)(?:\s+[-–—]\s*((?:[A-Z][\w.]*\.?\s*){1,3}))?$/.exec(open.text.trim()) ?? [null, open.text, undefined];
    return `
      <section class="lb-page"><header class="lb-head"><h2>Maren’s pages</h2><span class="lb-quiet">${plural(pages.length, 'page')}</span></header>
        <ul class="lb-index lb-letters">${pages.map((p) => `<li><button type="button" class="${p.id === open.id ? 'active' : ''}" data-act="letter" data-arg="${esc(p.id)}"><b>${esc(p.title)}</b></button></li>`).join('')}</ul></section>
      <section class="lb-page"><article class="lb-letter"><h3>${esc(open.title)}</h3><p>${esc(text)}</p>${sign ? `<p class="lb-sign">${esc(sign)}</p>` : ''}</article></section>`;
  }

  private glossaryPage(): string {
    const q = this.query.toLowerCase();
    const terms = [...(this.options.glossary ?? [])]
      .filter((t) => !q || `${t.term} ${t.meaning}`.toLowerCase().includes(q))
      .sort((a, b) => a.term.localeCompare(b.term));
    const pager = this.pager(Math.ceil(terms.length / (TERMS_PER_PAGE * 2)));
    const part = (from: number) => {
      const start = this.sheet * TERMS_PER_PAGE * 2 + from;
      return `<dl class="lb-terms">${terms.slice(start, start + TERMS_PER_PAGE).map((t) => `<dt>${esc(t.term)}</dt><dd>${esc(t.meaning)}</dd>`).join('')}</dl>`;
    };
    return `
      <section class="lb-page"><header class="lb-head"><h2>Glossary</h2><span class="lb-quiet">${plural(terms.length, 'word')}</span></header>
        ${terms.length ? part(0) : '<p class="lb-quiet lb-none">No word matches.</p>'}</section>
      <section class="lb-page"><header class="lb-head"><span></span>${pager}</header>${part(TERMS_PER_PAGE)}</section>`;
  }

  /* ---------- sketches ---------- */

  /** Draws the visible sketches a few per frame, so a full spread never stalls the page turn. */
  private paintSketches(): void {
    cancelAnimationFrame(this.sketching);
    const queue = [...this.body.querySelectorAll<HTMLCanvasElement>('canvas[data-sketch]')];
    const step = () => {
      const until = performance.now() + 14;
      while (queue.length && performance.now() < until) this.paintSketch(queue.shift()!);
      if (queue.length) this.sketching = requestAnimationFrame(step);
    };
    step();
  }

  private paintSketch(canvas: HTMLCanvasElement): void {
    const e = this.logbook.entry(canvas.dataset.sketch ?? '');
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
  }

  /* ---------- moving about ---------- */

  private turnTo(page: LogbookPage): void {
    this.page = page;
    this.detail = null;
    this.caseId = null;
    this.sheet = 0;
    this.options.progress?.reset();
    if (this.query) {
      this.query = '';
      this.search.value = '';
    }
  }

  /** One step back; false when already at the top of a section. */
  private back(): boolean {
    if (this.core) {
      this.render();
      return true;
    }
    if (this.detail) this.detail = null;
    else if (this.page === 'sightings' && this.options.sightings?.back()) return this.render(), true;
    else if (this.caseId) this.caseId = null;
    else if (this.query) {
      this.query = '';
      this.search.value = '';
    } else if (this.page !== 'progress' || !this.options.progress!.back()) return false;
    this.render();
    return true;
  }

  private turn(by: number): void {
    if (this.detail) {
      const list = this.detail.kind === 'place' ? this.placeEntries() : this.filtered();
      const i = list.indexOf(this.detail);
      if (i >= 0) this.detail = list[(i + by + list.length) % list.length];
    } else if (this.page === 'progress') this.options.progress!.turn(by);
    else this.sheet += by;
    this.render();
  }

  private click = (ev: MouseEvent): void => {
    if (ev.target === this.root) return this.close();
    const b = (ev.target as Element).closest<HTMLButtonElement>('[data-act]');
    if (!b || b.disabled) return;
    const arg = b.dataset.arg ?? '';
    switch (b.dataset.act) {
      case 'tab': this.turnTo(arg as LogbookPage); break;
      case 'group': this.turnTo('specimens'); [this.group, this.habitat, this.show] = [arg as EntryGroup, null, 'all']; break;
      case 'habitat': this.turnTo('specimens'); [this.group, this.habitat, this.show] = [null, arg as HabitatId, 'all']; break;
      case 'show': this.show = arg as Show; this.sheet = 0; break;
      case 'entry': this.detail = this.logbook.entry(arg) ?? null; break;
      case 'turn': return this.turn(Number(arg));
      case 'back': return void this.back();
      case 'core-back': break;
      case 'case': this.caseId = arg; break;
      case 'case-open': this.turnTo('cases'); this.caseId = arg; break;
      case 'letter': this.turnTo('letters'); this.letter = arg; break;
      case 'core': return this.openCore(arg);
      case 'argue': return this.argue();
      case 'idea': {
        const d = this.draft(this.caseId!);
        d.hypothesis = d.hypothesis === arg ? null : arg;
        d.verdict = null;
        break;
      }
      case 'pin': {
        const d = this.draft(this.caseId!);
        if (!d.pins.delete(arg)) d.pins.add(arg);
        d.verdict = null;
        break;
      }
      default: {
        const act = b.dataset.act!;
        if (this.options.reasoning?.act(act, arg)) break;
        if (act === 'pp-craft' || act === 'pp-trip') this.turnTo('progress');
        if (this.options.progress?.act(act, arg)) {
          // Her last pages turn up when the book is finished.
          if (act !== 'pp-shelve') break;
          this.turnTo('letters');
          this.letter = 'closing_promise';
          break;
        }
        const done = this.options.sightings?.act(act, arg);
        if (!done) return;
        // A right answer turns straight to the animal's own page.
        if (typeof done === 'string') this.showEntry(done);
      }
    }
    this.render();
  };

  private keydown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.code)) return;
    // The game listens on the window too; nothing typed into the book should reach it.
    e.stopPropagation();
    const typing = document.activeElement === this.search;
    const choosing = document.activeElement instanceof HTMLSelectElement;
    if ((this.options.closeKeys ?? ['Tab']).includes(e.code)) {
      e.preventDefault();
      return this.close();
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      if (typing) this.search.blur();
      if (!this.back()) this.close();
      return;
    }
    if (this.core?.key(e)) return e.preventDefault();
    if (typing || choosing) {
      if (typing && e.code === 'ArrowDown') {
        e.preventDefault();
        this.step(0, 1);
      }
      return;
    }
    const tab = /^Digit([1-9])$/.exec(e.code);
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (tab && this.tabs[Number(tab[1]) - 1]) {
      this.turnTo(this.tabs[Number(tab[1]) - 1][0]);
      this.render();
    } else if (e.key === '/') this.search.focus();
    else if (e.code === 'PageDown') this.turn(1);
    else if (e.code === 'PageUp') this.turn(-1);
    else if (arrows[e.code]) this.step(...arrows[e.code]);
    else return;
    e.preventDefault();
  };

  /** Moves the focus to the nearest control in a direction. */
  private step(dx: number, dy: number): void {
    const all = [...this.body.querySelectorAll<HTMLElement>('button:not(:disabled), select')].filter((b) => b.offsetParent);
    const from = document.activeElement as HTMLElement | null;
    if (!from || !this.body.contains(from)) return void (all.find((b) => !b.closest('.lb-head') && !b.classList.contains('lb-back')) ?? all[0])?.focus();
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
    if (best) best.focus();
    else if (dx) this.turn(dx);
  }
}
