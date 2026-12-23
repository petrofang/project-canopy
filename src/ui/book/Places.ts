/** Where things are: every place with what was found and is happening there, the ground underfoot, and the brook. */
import type { StoryCase } from '../../nature/Expedition';
import type { PlaceId } from '../../nature/Land';
import { HABITAT_LABEL, dayPartOf, type CatalogueEntry } from '../../nature/Logbook';
import { inSeason } from '../../nature/Suggest';
import type { HabitatId } from '../../nature/types';
import { fieldGuide, rankTrees, soilCore, waterQualityLabel } from '../../sim/Diagnostics';
import { brookPage } from './Brook';
import type { BookItem, Desk, Section, Spread } from './Desk';
import { capital, esc, go, pips, plural } from './html';
import { argOf, pageOf, type Route } from './route';
import type { Findable } from './search';
import { finds } from './whereabouts';

/** Room on the page for the list, and what each row takes of it, in lines of text. */
const ROOM = 20.5;
const LINES = { been: 1.33, told: 2.15, long: 3 };
/** Finds pictured on a place's page. */
const PICTURED = 8;

export class Places implements Section {
  readonly id = 'places' as const;
  readonly label = 'Places';
  private readonly desk: Desk;
  private readonly turnTo: (route: Route) => void;

  constructor(desk: Desk, turnTo: (route: Route) => void) {
    this.desk = desk;
    this.turnTo = turnTo;
  }

  private get all(): CatalogueEntry[] {
    return this.desk.ctx.expedition.logbook.entries.filter((e) => e.kind === 'place');
  }

  private visited(id: string): boolean {
    return this.desk.ctx.expedition.visited.has(id as PlaceId);
  }

  private revealed(id: string): boolean {
    return this.desk.ctx.expedition.revealed.has(id as PlaceId);
  }

  leaves(): Array<{ route: Route; label: string }> {
    return [{ route: 'places', label: 'All places' }, { route: 'here', label: 'Where you stand' }, { route: 'brook', label: 'The brook' }];
  }

  title(route: Route): string {
    const page = pageOf(route);
    if (page === 'here') return 'Where you stand';
    if (page === 'brook') return 'The brook';
    const e = page === 'place' ? this.desk.ctx.expedition.logbook.entry(argOf(route), 'place') : undefined;
    return !e ? 'Places' : this.desk.named(e) ? e.name : 'Somewhere else';
  }

  items(): BookItem[] {
    return this.all.filter((e) => this.revealed(e.id) && !this.visited(e.id)).map((e) => ({ key: this.itemKey(e), label: e.name, route: `place:${e.id}` }));
  }

  private itemKey(e: CatalogueEntry): string {
    return `p:${e.id}`;
  }

  findables(): Findable[] {
    return [
      { sort: 'Page', name: 'Places', words: 'map where valley', route: 'places' },
      { sort: 'Page', name: 'Where you stand', words: 'here soil ground habitat', note: 'What is known about this ground', route: 'here' },
      { sort: 'Page', name: 'The brook', words: 'stream health survey temperature oxygen turbidity silt restoration objectives reach', note: 'Its health, and who lives in it', route: 'brook' },
      ...this.all.filter((e) => this.desk.named(e)).map((e) => ({
        sort: 'Place', name: e.name, note: this.visited(e.id) ? e.habitats.map((h) => HABITAT_LABEL[h].toLowerCase()).join(', ') : 'not yet visited', route: `place:${e.id}`,
        words: this.visited(e.id) ? `${e.fieldMarks} ${this.casesAt(e.id).map((c) => c.title).join(' ')}` : '',
      })),
    ];
  }

  spread(route: Route, sheet: number): Spread {
    switch (pageOf(route)) {
      case 'here': return this.herePage();
      case 'brook': return brookPage(this.desk);
      case 'place': {
        const e = this.desk.ctx.expedition.logbook.entry(argOf(route), 'place');
        if (e) return this.visited(e.id) ? this.placePage(e) : this.unseenPage(e);
        return this.index(sheet);
      }
      default: return this.index(sheet);
    }
  }

  /* ---------- the list ---------- */

  private index(sheet: number): Spread {
    const { logbook } = this.desk.ctx.expedition;
    const been = this.all.filter((e) => this.visited(e.id));
    const told = this.all.filter((e) => !this.visited(e.id) && this.revealed(e.id));
    const rest = this.all.filter((e) => !this.visited(e.id) && !this.revealed(e.id));
    const found = finds(this.desk);
    const row = (e: CatalogueEntry) => {
      const n = found.get(e.id as PlaceId)?.length ?? 0;
      const note = !this.visited(e.id) ? esc(logbook.hint(e)) : n ? `${plural(n, 'thing')} found` : 'nothing written down yet';
      return `<li>${go(`place:${e.id}`, `<b>${esc(e.name)}${this.visited(e.id) ? '' : this.desk.dot(this.itemKey(e))}</b><span>${note}</span>`, this.visited(e.id) ? 'been' : 'told')}</li>`;
    };
    const pages: string[][] = [[]];
    let left = ROOM;
    for (const e of [...been, ...told]) {
      const takes = this.visited(e.id) ? LINES.been : logbook.hint(e).length > 82 ? LINES.long : LINES.told;
      if (takes > left) {
        pages.push([]);
        left = ROOM;
      }
      left -= takes;
      pages[pages.length - 1].push(row(e));
    }
    const sheets = pages.length;
    // Directions to a few of the others; the rest will keep.
    const few = Math.min(4, Math.floor((left - 3) / 1.5));
    const heard = rest.length && few > 0 ? `<h3>Beyond those</h3><ul class="bk-heard">${rest.slice(0, few).map((e) => `<li>${esc(logbook.hint(e))}</li>`).join('')}</ul><p class="lb-quiet">${plural(rest.length, 'place')} you have still to hear of or walk into.</p>` : '';
    return {
      sheets,
      left: `<header class="lb-head"><h2 tabindex="-1">Places</h2><span class="lb-quiet">${been.length ? `${been.length} visited` : 'none visited yet'}</span></header>
        <ul class="lb-places">${(pages[sheet] ?? pages[0]).join('')}</ul>${sheet === sheets - 1 ? heard : ''}`,
      right: '<div class="bk-sheet"></div><p class="lb-quiet bk-caption"><b>✓ 5</b> You have been there, and written down five things. Press a name for its page, or the paper to unfold the map there.</p>',
    };
  }

  /* ---------- one place ---------- */

  private casesAt(id: string): StoryCase[] {
    return this.desk.ctx.expedition.openCases.filter((c) => c.place === id);
  }

  private happening(id: string): string[] {
    const { ctx } = this.desk;
    const { expedition } = ctx;
    const out: string[] = [];
    if (id === 'reach') {
      const h = ctx.sim.health();
      out.push(`${go('brook', `The brook stands at ${h.score} of 100`, 'bk-link')}, with the water at ${h.meanTempC.toFixed(0)} °C. In high summer it comes to ${h.summerTempC.toFixed(0)}.`);
    }
    for (const line of ctx.almanac().lines) if (line.place === id) out.push(`${esc(line.text)} <span class="lb-quiet">Maren’s almanac.</span>`);
    for (const text of inSeason(id, ctx.now())) out.push(esc(text));
    for (const t of expedition.offeredTrips) {
      const status = expedition.trips.status(t.id);
      if (status === 'done' || !t.steps.some((s) => s.places?.includes(id as PlaceId))) continue;
      out.push(`${go(`trip:${t.id}`, esc(t.title), 'bk-link')}: ${status === 'waiting' ? 'a field trip of Maren’s that can be done here' : 'the field trip you have begun comes here'}.`);
    }
    for (const c of expedition.sealedCases) if (c.place === id) out.push(`<i>${esc(c.title)}.</i> ${esc(c.tease ?? '')}`);
    return out;
  }

  private placePage(e: CatalogueEntry): Spread {
    const { logbook, cases } = this.desk.ctx.expedition;
    const level = logbook.level(e);
    const found = finds(this.desk).get(e.id as PlaceId) ?? [];
    const stories = this.casesAt(e.id);
    const d = logbook.dataFor(e);
    const told = e.unlocks.filter((u) => level === 'known' || (u.level === 'studied' && level === 'studied'));
    const waiting = e.unlocks.length > told.length ? `<p class="lb-quiet">${stories.some((c) => !cases.state(c.id).solved) ? 'Answer its question, or come' : 'Come'} back in another season, and there will be more to say of it.</p>` : '';
    const now = this.happening(e.id).slice(0, 4);
    // A busy place keeps one row of pictures, so that all of it stays on the page.
    const pictured = now.length + stories.length > 3 ? PICTURED / 2 : PICTURED;
    const pictures = found.slice(0, pictured).map((x) => go(`entry:${x.key}`, `<canvas data-sketch="${esc(x.key)}" aria-hidden="true"></canvas><b>${esc(x.name)}</b>`, 'bk-thumb')).join('');
    const more = found.slice(pictured);
    const rest = more.length ? `<p class="bk-more">${more.slice(0, 14).map((x) => go(`entry:${x.key}`, esc(x.name), 'bk-link')).join(', ')}${more.length > 14 ? `, and ${more.length - 14} more` : ''}.</p>` : '';
    const things = found.length
      ? `<h2>Found here <small>${found.length}</small></h2><div class="bk-strip">${pictures}</div>${rest}`
      : '<h2>Found here</h2><p class="lb-quiet">Nothing written down yet. What you look at closely here is kept on this page.</p>';
    const question = stories.map((c) => {
      const answer = c.hypotheses.find((h) => h.id === cases.state(c.id).solved?.hypothesis)?.text;
      return `<li>${go(`case:${c.id}`, `“${esc(c.title)}”`, 'bk-link')} ${answer ? esc(answer) : `<i>${esc(c.question)}</i>`}</li>`;
    }).join('');
    return {
      crumbs: [[e.name, null]],
      left: `<div class="bk-pair"><canvas class="lb-plate" data-sketch="${esc(e.key)}"></canvas><div class="bk-sheet" data-place="${esc(e.id)}"></div></div>
        <h2 class="lb-name" tabindex="-1" ${this.desk.item(this.itemKey(e))}>${esc(e.name)}</h2><div class="bk-row">${pips(level)}<span class="lb-quiet">${plural(d?.days ?? 1, 'day')} here, the first on day ${d?.first.day ?? 0}</span><button type="button" class="bk-link lb-quiet" data-act="map" data-arg="${esc(e.key)}">On the map</button></div>
        <p>${this.desk.words.text(e.fieldMarks)}</p>${told.map((u) => `<h3>${esc(u.title)}</h3><p>${this.desk.words.text(u.text)}</p>`).join('')}${waiting}
        <ul class="lb-habitats">${e.habitats.map((h) => `<li>${go(`kinds:all@${h}`, esc(HABITAT_LABEL[h]), 'seen')}</li>`).join('')}</ul>`,
      right: `${question ? `<h2>What happened here</h2><ul class="bk-stories">${question}</ul>` : ''}${now.length ? `<h2>Now</h2><ul class="lb-hints">${now.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}${things}`,
    };
  }

  private unseenPage(e: CatalogueEntry): Spread {
    const named = this.revealed(e.id);
    return {
      crumbs: [[named ? e.name : 'Somewhere else', null]],
      left: `<canvas class="lb-plate wide" data-sketch="${esc(e.key)}" data-faint="1"></canvas><h2 class="lb-name" tabindex="-1" ${this.desk.item(this.itemKey(e))}>${named ? esc(e.name) : 'A place you have not reached'}</h2>
        <p class="lb-quiet">${named ? 'On your map, but not yet visited.' : 'Not on your map.'}</p><h3>To get there</h3><p class="lb-hint">${esc(this.desk.ctx.expedition.logbook.hint(e))}</p>`,
      right: named ? `<div class="bk-sheet" data-place="${esc(e.id)}" data-whole="1"></div>` : '',
    };
  }

  /* ---------- where the player stands ---------- */

  private herePage(): Spread {
    const { ctx } = this.desk;
    const { logbook } = ctx.expedition;
    const now = ctx.now();
    const habitat = now.habitat ?? 'meadow';
    const land = HABITAT_LABEL[habitat].toLowerCase();
    const place = this.all.find((e) => {
      const p = e.subject.kind === 'place' ? e.subject.record : null;
      return p?.x !== undefined && this.visited(e.id) && Math.hypot(p.x - now.x, p.z! - now.z) <= (p.radius ?? 60);
    });
    const seen = (e: CatalogueEntry) => logbook.dataFor(e)?.habitats[habitat] ?? 0;
    const known = logbook.entries.filter((e) => (e.kind === 'flora' || e.kind === 'fauna') && logbook.level(e) !== 'unknown' && (e.habitats.includes(habitat) || seen(e)));
    const part = dayPartOf(now.hour);
    const about = known.filter((e) => (!e.seasons.length || e.seasons.includes(now.season)) && (!e.active.length || e.active.includes(part)));
    const pictures = [...about].sort((a, b) => seen(b) - seen(a)).slice(0, 8).map((e) => go(`entry:${e.key}`, `<canvas data-sketch="${esc(e.key)}" aria-hidden="true"></canvas><b>${esc(e.name)}</b>`, 'bk-thumb')).join('');
    const hints = logbook.hints({ habitat, season: now.season, hour: now.hour, limit: 6 }).filter((h) => h.now).slice(0, 3);
    return {
      crumbs: [['Where you stand', null]],
      left: `<header class="lb-title"><h2 tabindex="-1">${place ? go(`place:${place.id}`, esc(place.name), 'bk-link') : esc(HABITAT_LABEL[habitat])}</h2><p>${place ? `${esc(HABITAT_LABEL[habitat])}. ` : ''}${capital(now.season)}, ${{ dawn: 'about dawn', day: 'by day', dusk: 'toward dusk', night: 'at night' }[part]}.</p></header>
        ${place ? `<p>${this.desk.words.text(place.fieldMarks)}</p>` : ''}${this.ground(habitat)}`,
      right: `<h2>What you know of this ground</h2>${pictures ? `<p class="lb-quiet">Of ${plural(known.length, 'kind')} you have written down that belong to ${esc(land)}, these could be about now.</p><div class="bk-strip">${pictures}</div>` : '<p class="lb-quiet">Nothing you have written down belongs to this sort of ground at this hour.</p>'}
        ${hints.length ? `<h2>What else might be here</h2><ul class="lb-hints">${hints.map((h) => `<li>${esc(h.text)}</li>`).join('')}</ul>` : ''}
        <p>${go(`kinds:all@${habitat}`, `Everything of ${esc(land)}, found and still to find`, 'bk-link')}</p>`,
    };
  }

  /** The soil or water underfoot: in words for anybody, in figures for whoever carries the tool that measures them. */
  private ground(habitat: HabitatId): string {
    const { ctx } = this.desk;
    const { tools, logbook } = ctx.expedition;
    const tile = ctx.tile();
    if (!tile) {
      const plants = logbook.entries.filter((e) => e.kind === 'flora' && e.group !== 'tree' && logbook.level(e) !== 'unknown' && e.habitats.includes(habitat) && e.habitats.length < 4 && e.indicates).slice(0, 2);
      const said = plants.length ? `<h3>What its plants say</h3>${plants.map((e) => `<p>${go(`entry:${e.key}`, esc(e.name), 'bk-link')}. ${this.desk.words.text(e.indicates)}</p>`).join('')}` : '';
      return `${said}<p class="lb-quiet">${tools.has('corer') ? 'Push the corer in to see what the soil is made of.' : 'What grows here is the best guide to the soil, until you have something to dig with.'}</p>`;
    }
    const figures = (list: Array<[string, string]>) => `<dl class="bk-readings">${list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
    const kit = tools.has('kit');
    if (tile.water) {
      const w = tile.water;
      return `<h3>The water here</h3><p>${waterQualityLabel(w)}. ${w.tempC > 18 ? 'Warm for a brook' : w.tempC > 14 ? 'Cool' : 'Cold'}, and ${w.turbidity > 0.5 ? 'brown with silt' : w.turbidity > 0.25 ? 'a little cloudy' : 'clear'}.</p>
        ${tools.has('net') ? figures([['Water', `${w.tempC.toFixed(1)} °C`], ['In high summer', `${w.summerC.toFixed(1)} °C`], ['Oxygen', `${w.dissolvedOxygen.toFixed(1)} mg/L`], ['Silt', w.turbidity.toFixed(2)]]) : ''}${this.advice(kit)}<p>${go('brook', 'The brook from top to bottom', 'bk-link')}</p>`;
    }
    const c = soilCore(tile);
    const { sunlight, moisture } = tile.soil;
    const words = `${sunlight > 0.75 ? 'Open' : sunlight > 0.45 ? 'Half shaded' : 'Shaded'}, ${moisture < 0.35 ? 'dry' : moisture < 0.55 ? 'neither wet nor dry' : 'moist'} ground, ${c.phLabel.toLowerCase()}.`;
    const planted = fieldGuide(ctx.sim, tile).activeFlora;
    const trees = kit ? rankTrees(tile).slice(0, 4).map((t) => `${go(`tree:${t.id}`, esc(t.name), 'bk-link')} ${Math.round(t.score * 100)}%`).join(', ') : '';
    return `<h3>The soil here</h3><p>${words}</p>${tools.has('corer') ? figures([['Acidity', `pH ${c.ph.toFixed(1)}`], ['Moisture', `${c.moisturePct}%`], ['Humus', `${c.organicPct}%`], ['Light', `${c.sunlightPct}%`]]) : ''}
      ${planted.length ? `<h3>Planted here</h3><p>${planted.map((p) => `${esc(p.name)}, ${esc(p.detail)}`).join('; ')}.</p>` : ''}${trees ? `<h3>Trees it would suit</h3><p>${trees}</p>` : ''}${this.advice(kit)}`;
  }

  /** What would help, for somebody who carries the means. */
  private advice(kit: boolean): string {
    const tile = this.desk.ctx.tile();
    if (!kit || !tile) return '';
    const hints = fieldGuide(this.desk.ctx.sim, tile).hints.filter((h) => !h.startsWith('Site reading')).slice(0, 5);
    return hints.length ? `<h3>What would help</h3><ul class="lb-hints tight">${hints.map((h) => `<li>${esc(h.replace(/^✓ /, ''))}</li>`).join('')}</ul>` : '';
  }

  paint(root: HTMLElement, route: Route): void {
    const host = root.querySelector<HTMLElement>('.bk-sheet');
    if (!host) return;
    if (pageOf(route) === 'brook') return this.desk.sheet(host, { ...this.desk.ctx.reach(host), tracing: true, onOpen: () => this.desk.ctx.openMap('tracing') });
    const place = this.desk.ctx.ground().land.places.find((q) => q.id === host.dataset.place);
    // On the whole sheet a name leads to its page; on a page about one place, the paper leads to the map there.
    const onPlace = place ? undefined : (id: PlaceId) => this.turnTo(`place:${id}`);
    this.desk.sheet(host, { onPlace, highlight: place?.id, ...(place && !host.dataset.whole ? { centre: { x: place.x, z: place.z }, scale: host.clientWidth / 520 } : {}) });
  }

  beside(route: Route, by: number): Route | null {
    if (pageOf(route) !== 'place') return null;
    const list = this.all.filter((e) => this.desk.named(e));
    const i = list.findIndex((e) => e.id === argOf(route));
    return i < 0 || list.length < 2 ? null : `place:${list[(i + by + list.length) % list.length].id}`;
  }
}
