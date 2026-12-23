/** Browser side of tests/logbook-viewer.mjs: contact sheets of the sketches, and the logbook in a played-in state. */
import '../src/ui/style.css';
import speciesData from '../src/data/species.json';
import treesData from '../src/data/trees.json';
import { CaseBook, type CaseRecord } from '../src/nature/CaseFile';
import { Logbook, buildCatalogue, type CatalogueEntry, type PlaceRecord } from '../src/nature/Logbook';
import type { EvidenceRecord, FaunaRecord, FloraRecord, HabitatId, Observation } from '../src/nature/types';
import type { Season } from '../src/sim/Types';
import { LogbookView } from '../src/ui/logbook/LogbookView';
import { drawSketch } from '../src/ui/logbook/Sketches';
import { CASES, EVIDENCE, FAUNA, FLORA, PLACES } from './logbookFixtures';

interface Data {
  flora?: FloraRecord[];
  fauna?: FaunaRecord[];
  evidence?: EvidenceRecord[];
  places?: PlaceRecord[];
  cases?: CaseRecord[];
  glossary?: Array<{ term: string; meaning: string }>;
}

/** Names and rough positions; in the game these come from the land itself. */
const SPOTS: Record<string, [string, number, number]> = {
  reach: ['The Cut-Over Reach', 0, 0], falls: ['Headwater Falls', 5, -116], ravine: ['Hemlock Ravine', 20, -250], farm: ['The Old Farm', 320, 170],
  sugarbush: ['The Sugarbush', 255, -95], vernal: ['The Vanishing Pool', 205, -20], blowdown: ['The Tumbled Slope', -250, -120], cove: ['The Rich Cove', -240, 90],
  bog: ['Kettle Bog', -380, 360], beaver: ['Beaver Meadow', -20, 434], erratic: ['The Traveller’s Stone', 130, 262], ridge: ['Oak Ridge', 480, -330],
  talus: ['The Rockfall', 391, -285], spruce: ['The Dark Woods', -375, -325], summit: ['Bald Summit', -520, -500],
};

const data = (await (await fetch('/logbook-data.json')).json()) as Data;
const places = (data.places ?? PLACES).map((p): PlaceRecord => {
  const spot = SPOTS[p.id];
  return spot && data.places ? { ...p, name: spot[0], x: spot[1], z: spot[2], radius: 60 } : p;
});
const cases = data.cases ?? CASES;
const entries = buildCatalogue({
  trees: treesData.trees,
  flora: data.flora ?? FLORA,
  fauna: data.fauna ?? FAUNA,
  evidence: data.evidence ?? EVIDENCE,
  places,
  gameFlora: speciesData.flora,
  gameFauna: speciesData.fauna,
});

/* ---------- contact sheets ---------- */

const SHEETS: Record<string, (e: CatalogueEntry) => boolean> = {
  birds: (e) => e.group === 'bird',
  mammals: (e) => e.group === 'mammal',
  small: (e) => ['amphibian', 'reptile', 'fish', 'insect', 'other_invertebrate', 'stream_life'].includes(e.group),
  shrubs: (e) => e.group === 'shrub' || e.group === 'graminoid',
  flowers: (e) => e.group === 'wildflower',
  lowly: (e) => ['fern', 'moss', 'lichen', 'fungus'].includes(e.group),
  trees: (e) => e.group === 'tree',
  evidence: (e) => e.kind === 'evidence',
  places: (e) => e.kind === 'place',
  silhouettes: () => true,
};

async function sheet(name: string): Promise<number> {
  const outlines = name === 'silhouettes';
  const list = entries.filter(SHEETS[name]);
  const cols = outlines ? 14 : 5;
  const w = 1600 / cols;
  const h = w * 0.75 + (outlines ? 0 : 16);
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = Math.ceil(Math.ceil(list.length / cols) * h);
  canvas.style.cssText = 'position:absolute;left:0;top:0;z-index:99';
  document.querySelectorAll('body > canvas').forEach((c) => c.remove());
  document.body.append(canvas);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#ece3cb';
  g.fillRect(0, 0, canvas.width, canvas.height);
  list.forEach((e, i) => {
    g.save();
    g.translate((i % cols) * w, Math.floor(i / cols) * h);
    drawSketch(g, e.subject.record, w, w * 0.75, { silhouette: outlines });
    g.fillStyle = '#5a4a32';
    g.font = 'italic 13px Georgia';
    if (!outlines) g.fillText(e.name, 10, h - 6);
    g.restore();
  });
  // A sheet this large takes a few frames to reach the screen.
  g.getImageData(0, 0, 1, 1);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  return canvas.height;
}

/* ---------- a season of play ---------- */

const logbook = new Logbook(entries);
const book = new CaseBook(cases, logbook);
const SEASON: Season[] = ['spring', 'summer', 'autumn', 'winter'];
let roll = 11;
const rand = () => ((roll = (roll * 48271) % 2147483647) / 2147483647);
const pick = <T>(a: readonly T[], fallback: T): T => a[Math.floor(rand() * a.length)] ?? fallback;

function sight(e: CatalogueEntry, day: number, over: Partial<Observation> = {}): void {
  const season = SEASON[Math.floor((day % 60) / 15)];
  const hours = { dawn: 6, day: 12, dusk: 19, night: 23 };
  const habitat = pick<HabitatId>(e.habitats, 'hardwood');
  logbook.record({ kind: e.kind, id: e.id, day, season, hour: hours[pick(e.active, 'day')] + rand(), habitat, elevationM: 320 + rand() * (habitat === 'alpine' ? 700 : 300), x: (rand() - 0.5) * 900, z: (rand() - 0.5) * 900, ...over });
}

const walks = entries.flatMap((e, i) => {
  if (e.kind === 'place' || e.kind === 'evidence' || i % 3 === 2) return [];
  const states = e.kind === 'flora' ? ['in leaf', 'in bloom', 'in fruit'] : ['singing', 'feeding', 'tracks'];
  return Array.from({ length: 1 + Math.floor(rand() * 7) }, (_, k) => {
    let day = Math.floor(rand() * 58);
    // Only in season, as in the game.
    while (e.seasons.length && !e.seasons.includes(SEASON[Math.floor((day % 60) / 15)])) day = Math.floor(rand() * 58);
    return { e, day, state: states[k % 3] };
  });
});
walks.sort((a, b) => a.day - b.day).forEach((w) => sight(w.e, w.day, { state: w.state }));
const at = (id: string) => places.find((p) => p.id === id);
const discover = (c: CaseRecord, all: boolean) => {
  const p = at(c.place);
  const spot = { x: p?.x ?? 0, z: p?.z ?? 0 };
  if (p) sight(logbook.entry(p.id, 'place')!, 58, spot);
  for (const id of all ? c.clues : c.clues.slice(0, 1)) sight(logbook.entry(id)!, 59, spot);
};
cases.forEach((c, i) => (i < 9 || cases.length < 3) && discover(c, i !== 5 && i !== 8));
for (const c of cases.slice(0, cases.length < 3 ? 0 : 4)) book.submit(c.id, c.hypotheses.find((h) => h.correct)!.id, c.clues);

const log: string[] = [];
const view = new LogbookView(document.querySelector('#hud')!, logbook, book, {
  now: () => ({ day: 47, season: 'winter', hour: 18.4, habitat: 'hemlock_ravine', x: 40, z: -180 }),
  rank: () => ({ title: 'Naturalist', next: 'Field ecologist: 3 more questions answered' }),
  glossary: data.glossary ?? [{ term: 'Duff', meaning: 'Half-rotted needles and leaves.' }],
  revealedPlaces: () => ['reach', 'bog', 'talus', 'ridge', 'cove'],
  mapHalfExtent: data.places ? 760 : undefined,
  openCases: () => cases.filter((c) => book.progress(c.id).status !== 'unopened'),
  solve: (...a) => (log.push(`solve ${a[0]}`), book.submit(...a)),
  readCore: (id) => (log.push(`readCore ${id}`), book.readCore(id)),
  pages: () => cases.filter((c) => c.reward.page && book.state(c.id).solved).map((c) => ({ id: c.id, title: c.title, text: c.reward.page! })),
});

const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const click = (selector: string) => $(selector)?.click();
const act = (name: string, arg?: string) => click(`.lb-spread [data-act="${name}"]${arg === undefined ? '' : `[data-arg="${CSS.escape(arg)}"]`}`);
const press = (key: string, code = key) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
const cored = cases.find((c) => c.core && !book.state(c.id).solved && book.progress(c.id).status === 'ready');
const wrongIdea = cored?.hypotheses.find((h) => !h.correct && h.contradictedBy.length);

Object.assign(window, {
  viewer: {
    view,
    sheets: () => Object.keys(SHEETS),
    sheet,
    showCase: (id: string) => view.showCase(id),
    openCore: () => (view.showCase(cored!.id), act('core')),
    markCore: (by: number) => {
      const year = cored!.core!.releaseYears[0] + by;
      const from = cored!.core!.coreYear ?? 2025;
      press('End');
      for (let i = 0; i < from - year; i++) press('ArrowLeft');
      click('.lb-core [data-core="mark"]');
    },
    argueWrong: () => {
      view.showCase(cored!.id);
      act('idea', wrongIdea!.id);
      cored!.clues.slice(0, 3).forEach((k) => act('pin', k));
      act('argue');
    },
    pages: (): Array<[string, string]> => {
      const fauna = logbook.entry('hermit_thrush', 'fauna')!;
      const unknown = entries.find((e) => e.kind === 'flora' && logbook.level(e) === 'unknown')!;
      const steps: Array<[string, string]> = [
        ['contents', `document.querySelectorAll('body > canvas').forEach((c) => c.remove()); viewer.view.open('contents')`],
        ['specimens', `viewer.view.open('specimens')`],
        ['entry-fauna', `viewer.view.showEntry('${fauna.key}')`],
        ['entry-flora', `viewer.view.showEntry('flora:sugar_maple')`],
        ['entry-evidence', `viewer.view.showEntry('evidence:${(data.evidence ?? EVIDENCE)[0].id}')`],
        ['entry-place', `viewer.view.showEntry('place:reach')`],
        ['entry-unknown', `viewer.view.showEntry('${unknown.key}')`],
        ['places', `viewer.view.open('places')`],
        ['cases', `viewer.view.open('cases')`],
        ['glossary', `viewer.view.open('glossary')`],
        ['letters', `viewer.view.open('letters')`],
      ];
      if (cored && wrongIdea) steps.push(['case-open', `viewer.showCase('${cored.id}')`], ['case-wrong', `viewer.argueWrong()`], ['core', `viewer.openCore()`], ['core-early', `viewer.markCore(-7)`], ['core-hit', `viewer.markCore(0)`]);
      const solved = cases.find((c) => book.state(c.id).solved);
      if (solved) steps.push(['case-solved', `viewer.showCase('${solved.id}')`]);
      return steps;
    },
    /** Parts of the open spread that need scrolling at this window size. */
    overflow: () => [...document.querySelectorAll<HTMLElement>('.lb-page')].flatMap((p, i) => (p.scrollHeight > p.clientHeight + 1 ? [`page ${i + 1} by ${p.scrollHeight - p.clientHeight}px`] : [])),
    check: async (): Promise<Array<[string, boolean]>> => {
      const out: Array<[string, boolean]> = [];
      view.open('contents');
      press('2', 'Digit2');
      out.push(['2 turns to specimens', !!$('.lb-cards')]);
      press('ArrowRight');
      press('ArrowRight');
      out.push(['arrows move between cards', !!document.activeElement?.matches('.lb-card')]);
      press('PageDown');
      out.push(['PgDn turns the page', /^2 of/.test($('.lb-pager span')?.textContent ?? '')]);
      // Leaf through every spread and back: no sketch may come up blank.
      view.open('specimens');
      const blank: string[] = [];
      for (let spread = 0; spread < 26; spread++) {
        for (let i = 0; i < 40; i++) await new Promise((r) => requestAnimationFrame(r));
        for (const c of document.querySelectorAll<HTMLCanvasElement>('.lb-card canvas')) {
          const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
          if (!px.some((v, i) => i % 4 === 3 && v > 0)) blank.push(c.dataset.sketch!);
        }
        press(spread < 13 ? 'PageDown' : 'PageUp');
      }
      out.push([`no blank sketches${blank.length ? `: ${blank.slice(0, 4).join(', ')}` : ''}`, !blank.length]);
      const hidden = entries.find((e) => e.kind !== 'place' && logbook.level(e) === 'unknown' && e.name.length > 8)!;
      const search = $('.lb-search input') as HTMLInputElement;
      search.value = hidden.name;
      search.dispatchEvent(new Event('input', { bubbles: true }));
      out.push(['searching a hidden name gives nothing away', !$('.lb-spread')!.textContent!.includes(hidden.latin ?? hidden.name)]);
      press('Escape');
      out.push(['Esc clears the search', search.value === '']);
      if (cored) {
        view.showCase(cored.id);
        act('idea', cored.hypotheses.find((h) => h.correct)!.id);
        cored.clues.forEach((k) => !$(`[data-act="pin"][data-arg="${k}"]`)?.matches('.pinned') && act('pin', k));
        act('argue');
        out.push(['answers go through options.solve', log.includes(`solve ${cored.id}`)], ['core readings go through options.readCore', log.includes(`readCore ${cored.id}`)], ['the right answer solves the case', !!$('.lb-verdict.solved')]);
      }
      let heard = 0;
      const listen = () => heard++;
      window.addEventListener('keydown', listen);
      press('w', 'KeyW');
      out.push(['keys stay out of the game while the book is open', heard === 0]);
      view.onClose = () => heard++;
      press('Tab');
      out.push(['Tab closes the book', heard === 1 && !view.isOpen]);
      press('w', 'KeyW');
      out.push(['and the game hears keys again', heard === 2]);
      window.removeEventListener('keydown', listen);
      return out;
    },
  },
});
