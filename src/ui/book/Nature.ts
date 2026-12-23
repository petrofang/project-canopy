/** Every specimen in one place: the kinds, one at a time or by the sheet, those still to be named, the camera's prints and the year. */
import { GROUPS, HABITAT_LABEL, type CatalogueEntry, type EntryGroup } from '../../nature/Logbook';
import type { HabitatId } from '../../nature/types';
import type { Album } from './Album';
import type { BookItem, Desk, Outcome, Section, Spread } from './Desk';
import { entryPage, treePage } from './Entry';
import { blank, esc, go, pips, plural } from './html';
import { argOf, pageOf, type Route } from './route';
import type { Findable } from './search';
import type { Sightings } from './Sightings';

type Show = 'all' | 'found' | 'missing';

const PER_PAGE = 9;
const label = (g: EntryGroup) => GROUPS.find((x) => x.id === g)?.label ?? g;
/** One of a group, for search results. */
const ONE: Record<EntryGroup, string> = {
  tree: 'Tree', shrub: 'Shrub', wildflower: 'Wildflower', fern: 'Fern', moss: 'Moss', graminoid: 'Grass or sedge', lichen: 'Lichen', fungus: 'Fungus', bird: 'Bird', mammal: 'Mammal', amphibian: 'Amphibian',
  reptile: 'Reptile', fish: 'Fish', insect: 'Insect', other_invertebrate: 'Small animal', stream_life: 'Stream life', evidence: 'Evidence', sky: 'Night sky', place: 'Place',
};
const LEFT: EntryGroup[] = ['tree', 'shrub', 'wildflower', 'fern', 'moss', 'graminoid', 'lichen', 'fungus', 'evidence'];
const RIGHT: EntryGroup[] = ['bird', 'mammal', 'amphibian', 'reptile', 'fish', 'insect', 'other_invertebrate', 'stream_life', 'sky'];

export class Nature implements Section {
  readonly id = 'nature' as const;
  readonly label = 'Nature';
  private readonly desk: Desk;
  private readonly naming: Sightings;
  private show: Show = 'all';
  /** The list last looked through, so that turning over from an entry goes along it. */
  private list = 'all';

  constructor(desk: Desk, naming: Sightings) {
    this.desk = desk;
    this.naming = naming;
  }

  private get album(): Album | null {
    return this.desk.ctx.album();
  }

  private get waiting(): number {
    return this.desk.ctx.expedition.sightings.list().length;
  }

  private get witnessed() {
    return this.desk.ctx.almanac().witnessed;
  }

  leaves(): Array<{ route: Route; label: string }> {
    const out = [{ route: 'nature', label: 'Kinds' }];
    if (this.waiting) out.push({ route: 'naming', label: `To name, ${this.waiting}` });
    if (this.album) out.push({ route: 'album', label: 'Trail camera' });
    out.push({ route: 'year', label: 'The year' });
    return out;
  }

  title(route: Route): string {
    const arg = argOf(route);
    const { logbook } = this.desk.ctx.expedition;
    switch (pageOf(route)) {
      case 'kinds': return this.kindsTitle(arg);
      case 'entry': case 'tree': {
        const e = logbook.entry(pageOf(route) === 'tree' ? `flora:${arg}` : arg);
        return !e ? 'Nature' : this.desk.named(e) ? e.name : `something among the ${label(e.group).toLowerCase()}`;
      }
      case 'naming': return 'To name';
      case 'card': return 'This card';
      case 'album': return 'Trail camera';
      case 'hours': return 'The hours they keep';
      case 'year': return 'The year';
      default: return 'Nature';
    }
  }

  items(): BookItem[] {
    const { logbook, sightings } = this.desk.ctx.expedition;
    return [
      ...logbook.entries.flatMap((e) => {
        const level = logbook.level(e);
        return e.kind === 'place' || level === 'unknown' ? [] : [{ key: `e:${e.key}:${level}`, label: e.name, route: `entry:${e.key}` }];
      }),
      ...sightings.list().map((s) => ({ key: `n:${s.id}`, label: 'an animal to name', route: `naming:${s.id}` })),
      ...this.witnessed.map((w) => ({ key: `y:${w.id}`, label: w.name, route: `year:${w.id}` })),
    ];
  }

  findables(): Findable[] {
    const { logbook } = this.desk.ctx.expedition;
    const p = logbook.progress();
    return [
      { sort: 'Page', name: 'Nature', words: 'specimens species plants animals field guide', route: 'nature' },
      ...p.groups.filter((g) => g.id !== 'place').map((g) => ({ sort: 'Kinds', name: g.label, words: ONE[g.id], note: `${g.found} of ${g.total} found`, route: `kinds:${g.id}` })),
      ...p.habitats.map((h) => ({ sort: 'Habitat', name: h.label, words: 'who lives here what grows here', note: `${h.found} of ${h.total} found`, route: `kinds:all@${h.id}` })),
      ...logbook.entries.flatMap((e) => (e.kind === 'place' || logbook.level(e) === 'unknown' ? [] : [{
        sort: ONE[e.group], name: e.name, note: e.latin ?? e.subgroup ?? undefined, route: `entry:${e.key}`,
        words: `${e.fieldMarks} ${e.indicates} ${e.habitats.map((h) => HABITAT_LABEL[h]).join(' ')} ${e.aliases.join(' ').replace(/_/g, ' ')} ${e.subgroup ?? ''}`,
      }])),
      ...(this.waiting ? [{ sort: 'Page', name: 'Animals to name', words: 'identify unknown unfamiliar sightings', note: `${this.waiting} waiting`, route: 'naming' }] : []),
      ...(this.album ? [{ sort: 'Page', name: 'Trail camera album', words: 'photographs pictures prints', route: 'album' }, { sort: 'Page', name: 'The hours they keep', words: 'trail camera activity night day when', route: 'hours' }] : []),
      { sort: 'Page', name: 'The year', words: 'almanac maren moments seasons calendar witnessed', route: 'year' },
      ...this.witnessed.map((w) => ({ sort: 'Moment', name: w.name, words: w.passage, note: `Day ${w.day}`, route: `year:${w.id}` })),
    ];
  }

  spread(route: Route, sheet: number): Spread {
    const arg = argOf(route);
    const { logbook } = this.desk.ctx.expedition;
    switch (pageOf(route)) {
      case 'kinds': return this.kindsPage(arg || 'all', sheet);
      case 'tree': {
        const e = logbook.entry(arg, 'flora');
        if (e && this.desk.named(e)) return treePage(this.desk, e, this.trail(e));
        return this.index();
      }
      case 'entry': {
        const e = logbook.entry(arg);
        if (!e) return this.index();
        const page = entryPage(this.desk, e, this.trail(e), this.naming.history(e), this.album?.pasted(e.id) ?? '');
        const list = this.filtered(this.list);
        const i = list.indexOf(e);
        return i < 0 || list.length < 2 ? page : { ...page, turner: `${i + 1} of ${list.length}` };
      }
      case 'naming': return this.naming.spread(arg);
      case 'card': case 'album': case 'hours': return this.album?.spread(route) ?? this.index();
      case 'year': return this.yearPage(arg);
      default: return this.index();
    }
  }

  /** The group an entry belongs to, or the list it was opened from. */
  private trail(e: CatalogueEntry): Array<[string, Route | null]> {
    const from = this.list !== 'all' && this.filtered(this.list).includes(e) ? this.list : e.group;
    return [[this.kindsTitle(from), `kinds:${from}`], [this.desk.named(e) ? e.name : 'Not yet found', null]];
  }

  /* ---------- all kinds ---------- */

  private index(): Spread {
    const { logbook } = this.desk.ctx.expedition;
    const p = logbook.progress();
    // Each kind is stood for by the last of it to be written down.
    const latest = new Map<EntryGroup, CatalogueEntry>();
    for (const { entry } of logbook.recent(Infinity)) if (!latest.has(entry.group)) latest.set(entry.group, entry);
    const fresh = new Set(this.items().flatMap((i) => (i.key.startsWith('e:') && this.desk.newness.isNew(i.key) ? [logbook.entry(i.route.slice(6))!.group] : [])));
    const tile = (id: EntryGroup) => {
      const g = p.groups.find((x) => x.id === id);
      if (!g) return '';
      const e = latest.get(id) ?? logbook.entries.find((x) => x.group === id)!;
      return go(`kinds:${id}`, `<canvas data-sketch="${esc(e.key)}"${g.found ? '' : ' data-faint="1"'} aria-hidden="true"></canvas><b>${esc(g.label)}${fresh.has(id) ? '<i class="bk-new" role="img" aria-label="new"></i>' : ''}</b><span>${g.found ? `${g.found} of ${g.total}` : `none yet, of ${g.total}`}</span>`, `bk-kind${g.found ? '' : ' none'}`);
    };
    return {
      left: `<header class="lb-head"><h2 tabindex="-1">What grows, and what is written in the land</h2></header><div class="bk-kinds">${LEFT.map(tile).join('')}</div>`,
      right: `<header class="lb-head"><h2>What moves</h2><span class="lb-quiet">${p.found ? `${p.found} of ${p.total} written down` : `${p.total} things to find`}${p.studied ? `, ${p.studied} studied` : ''}</span></header><div class="bk-kinds">${RIGHT.map(tile).join('')}</div>`,
    };
  }

  private kindsTitle(list: string): string {
    const [group, habitat] = list.split('@');
    const where = habitat ? HABITAT_LABEL[habitat as HabitatId] : undefined;
    if (group === 'all' || !group) return where ?? 'Everything';
    return where ? `${label(group as EntryGroup)}, ${where.toLowerCase()}` : label(group as EntryGroup);
  }

  private filtered(list: string): CatalogueEntry[] {
    const [group, habitat] = list.split('@');
    const { logbook } = this.desk.ctx.expedition;
    const all = logbook.entries.filter((e) => {
      if (e.kind === 'place' || (group !== 'all' && group && e.group !== group)) return false;
      if (habitat && !e.habitats.includes(habitat as HabitatId) && !logbook.dataFor(e)?.habitats[habitat as HabitatId]) return false;
      const unknown = logbook.level(e) === 'unknown';
      return this.show === 'all' || (this.show === 'found') !== unknown;
    });
    // What has been found stands at the front, so that a young book does not open on blanks.
    return [...all.filter((e) => logbook.level(e) !== 'unknown'), ...all.filter((e) => logbook.level(e) === 'unknown')];
  }

  private kindsPage(list: string, sheet: number): Spread {
    this.list = list;
    const { logbook } = this.desk.ctx.expedition;
    const entries = this.filtered(list);
    const cards = entries.slice(sheet * PER_PAGE * 2, (sheet + 1) * PER_PAGE * 2).map((e) => this.card(e));
    const found = entries.filter((e) => logbook.level(e) !== 'unknown').length;
    const [group, habitat] = list.split('@');
    const chip = (s: Show, text: string) => `<button type="button" class="${this.show === s ? 'active' : ''}" aria-pressed="${this.show === s}" data-act="show" data-arg="${s}">${text}</button>`;
    const option = (value: string, text: string, on: boolean) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(text)}</option>`;
    const groups = GROUPS.filter((g) => g.id !== 'place');
    return {
      crumbs: [[this.kindsTitle(list), null]],
      sheets: Math.max(1, Math.ceil(entries.length / (PER_PAGE * 2))),
      left: `<header class="lb-head"><h2 tabindex="-1">${esc(this.kindsTitle(list))}</h2><span class="lb-quiet">${this.show === 'missing' ? plural(entries.length, 'still to find', 'still to find') : `${found} of ${entries.length} found`}</span></header>
        <div class="lb-cards">${cards.slice(0, PER_PAGE).join('') || `<p class="lb-quiet lb-none">${this.show === 'found' ? 'None written down yet.' : 'Nothing is missing here.'}</p>`}</div>`,
      right: `<header class="lb-head"><div class="lb-chips">${chip('all', 'All')}${chip('found', 'Found')}${chip('missing', 'Still to find')}</div><div class="lb-chips">
        <select data-pick="group" aria-label="Kind">${option('all', 'Every kind', group === 'all')}${groups.map((g) => option(g.id, g.label, g.id === group)).join('')}</select>
        <select data-pick="habitat" aria-label="Habitat">${option('', 'Every habitat', !habitat)}${Object.entries(HABITAT_LABEL).map(([id, text]) => option(id, text, id === habitat)).join('')}</select></div></header>
        <div class="lb-cards">${cards.slice(PER_PAGE).join('')}</div>`,
    };
  }

  private card(e: CatalogueEntry): string {
    const { logbook } = this.desk.ctx.expedition;
    const level = logbook.level(e);
    if (level === 'unknown') {
      const hint = logbook.hint(e);
      const named = this.desk.named(e);
      return `<button type="button" class="lb-card unknown" data-go="entry:${esc(e.key)}" title="${esc(hint)}"><canvas data-sketch="${esc(e.key)}" data-faint="1" aria-hidden="true"></canvas><b>${named ? esc(e.name) : 'Not yet found'}</b><span>${named ? 'in your planting kit' : esc(hint.split(/(?<=\.) /)[0])}</span></button>`;
    }
    const key = `e:${e.key}:${level}`;
    return `<button type="button" class="lb-card ${level}" ${this.desk.item(key)} data-go="entry:${esc(e.key)}"><canvas data-sketch="${esc(e.key)}" aria-hidden="true"></canvas><b>${esc(e.name)}${this.desk.dot(key)}</b><span>${pips(level)}<i>${esc(e.latin ?? e.subgroup ?? '')}</i></span></button>`;
  }

  /* ---------- the year ---------- */

  private yearPage(id: string): Spread {
    const { lines, witnessed } = this.desk.ctx.almanac();
    const { season } = this.desk.ctx.now();
    const seen = [...witnessed].reverse();
    const open = seen.find((w) => w.id === id) ?? seen[0];
    const memories = open
      ? `<ul class="bk-letters">${seen.map((w) => `<li>${go(`year:${w.id}`, `${esc(w.name)}<span>day ${w.day}</span>${this.desk.dot(`y:${w.id}`)}`, w === open ? 'active' : '', w === open ? 'aria-current="true"' : '')}</li>`).join('')}</ul>
        <article class="bk-moment" ${this.desk.item(`y:${open.id}`)}><h3>${esc(open.name)}</h3><p>${this.desk.words.text(open.passage)}</p><p class="lb-quiet">${esc(open.conditions)}</p></article>`
      : blank('birch', 'What you were there for', 'A few things happen here for one night, or one week, and then not again for a year. When you have stood in the right place for one of them, it is written down here with the date and the weather.');
    const said = lines.length
      ? lines.slice(0, 4).map((l) => `<div class="bk-slip"><p>${esc(l.text)}</p>${l.place && this.desk.ctx.expedition.revealed.has(l.place as never) ? go(`place:${l.place}`, esc(this.desk.ctx.expedition.logbook.entry(l.place, 'place')?.name), 'bk-link lb-quiet') : ''}</div>`).join('')
      : `<p class="lb-quiet">She has written nothing for these days of ${season}. Look again in a few.</p>`;
    return {
      crumbs: [['The year', null]],
      left: `<header class="lb-head"><h2 tabindex="-1">From Maren’s almanac</h2><span class="lb-quiet">for these days</span></header>${said}`,
      right: `<header class="lb-head"><h2>What you have witnessed</h2>${seen.length ? `<span class="lb-quiet">${plural(seen.length, 'moment')}</span>` : ''}</header>${memories}`,
    };
  }

  /* ---------- acting ---------- */

  act(name: string, arg: string, route: Route): Outcome {
    if (name === 'show') {
      this.show = arg as Show;
      return { to: route, replace: true };
    }
    if (name === 'pick-group' || name === 'pick-habitat') {
      const [group, habitat] = (argOf(route) || 'all').split('@');
      const to = name === 'pick-group' ? [arg, habitat] : [group, arg];
      return { to: `kinds:${to[0]}${to[1] ? `@${to[1]}` : ''}`, replace: true };
    }
    const page = pageOf(route);
    if (page === 'naming') return this.naming.act(name, arg, argOf(route));
    if (page === 'card' || page === 'album' || page === 'hours') return this.album?.act(name, arg) ?? false;
    return false;
  }

  paint(root: HTMLElement, route: Route): void {
    this.naming.paint(root);
    const e = pageOf(route) === 'entry' ? this.desk.ctx.expedition.logbook.entry(argOf(route)) : undefined;
    if (e) this.desk.sheet(root.querySelector('.bk-sheet'), { records: this.desk.ctx.expedition.logbook.dataFor(e)?.sites ?? [] });
    const page = pageOf(route);
    if (page === 'card' || page === 'album') this.album?.fill(root);
    else this.album?.fillPasted(root);
  }

  key(e: KeyboardEvent, route: Route): boolean {
    const page = pageOf(route);
    return (page === 'card' || page === 'album') && (this.album?.key(e) ?? false);
  }

  beside(route: Route, by: number): Route | null {
    const page = pageOf(route);
    if (page !== 'entry' && page !== 'tree') return null;
    const list = this.filtered(this.list);
    const e = this.desk.ctx.expedition.logbook.entry(page === 'tree' ? `flora:${argOf(route)}` : argOf(route));
    const i = e ? list.indexOf(e) : -1;
    return i < 0 || list.length < 2 ? null : `entry:${list[(i + by + list.length) % list.length].key}`;
  }

  leave(closing: boolean): void {
    if (closing) this.album?.close();
  }
}
