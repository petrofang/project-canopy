/**
 * Browser side of tests/logbook-viewer.mjs: contact sheets of the sketches, and the field book over a real expedition and
 * brook, but without the valley drawn behind it. Pages can be looked at in seconds instead of minutes.
 */
import '../src/ui/style.css';
import { TrailCamBook, type Picture } from '../src/nature/TrailCamBook';
import type { Frame } from '../src/nature/TrailCam';
import type { CatalogueEntry } from '../src/nature/Logbook';
import { Expedition, FAUNA_RECORDS, GLOSSARY } from '../src/nature/Expedition';
import { BASE_ELEVATION_M } from '../src/nature/Land';
import { WONDERS } from '../src/nature/Wonders';
import { LESSONS } from '../src/nature/Wayfinding';
import type { WeatherNow } from '../src/nature/types';
import type { GameMode } from '../src/sim/Types';
import { dayOfSeason, seasonOf } from '../src/sim/Seasons';
import { WatershedSim } from '../src/sim/WatershedSim';
import { Album } from '../src/ui/book/Album';
import { Book } from '../src/ui/book/Book';
import type { Witnessed } from '../src/ui/book/Desk';
import { gatherLessons } from '../src/ui/book/lessons';
import { PaperMap } from '../src/ui/map/PaperMap';
import { SheetView, type SheetSource } from '../src/ui/map/SheetView';
import { Tracing } from '../src/ui/map/tracing';
import { kindsAt, type Ground } from '../src/nature/RecordPlaces';
import { GRID_SIZE } from '../src/sim/WatershedSim';
import { TILE_SIZE } from '../src/world/TerrainMesh';
import { buildValley } from './valley';
import { drawSketch } from '../src/ui/logbook/Sketches';
import { TerrainMesh, tileAt } from '../src/world/TerrainMesh';

const sim = new WatershedSim({ mode: 'naturalist' });
const { land } = new TerrainMesh(sim);
const expedition = new Expedition(land);
const { entries } = expedition.logbook;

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

/* ---------- the book ---------- */

const at = { x: 6, z: 20, day: 0, hour: 9.4 };
const weather: WeatherNow = { sky: 'fair', tempC: 14, windMs: 2, windFrom: 270, rain: 0, snowfall: 0, fog: 0, pressure: 1015, pressureTrend: 0 };
/** What the systems outside the expedition have come to know. */
const met = { lessons: new Set(['reading_compass', 'lost']), signs: [] as string[], witnessed: [] as Witnessed[], bearings: [] as Array<{ day: number; text: string }>, feats: [] as Array<{ day: number; text: string }> };
const said: string[] = [];

/** A grey picture with an animal's shape in it, in place of a photograph. */
function photograph(p: Picture): Promise<string> {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 550;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4c4d48';
  g.fillRect(0, 0, 720, 550);
  const r = FAUNA_RECORDS.find((f) => f.id === p.frame.species);
  g.filter = 'grayscale(1)';
  if (r) drawSketch(g, r, 720, 550);
  return Promise.resolve(c.toDataURL('image/jpeg', 0.7));
}

const prints = new TrailCamBook();
let redraw = () => {};
const album = new Album({
  book: prints,
  now: () => at.day * 24 + 6,
  record: (id) => FAUNA_RECORDS.find((f) => f.id === id),
  image: photograph,
  choices: (p) => ['white_tailed_deer', 'moose', 'red_fox', 'coyote', p.frame.species!].filter((x, i, all) => all.indexOf(x) === i).map((id) => FAUNA_RECORDS.find((f) => f.id === id)!),
  ask: () => {},
  answer: (p, id) => prints.name(p, id),
  paste: (p) => (p.pasted = true),
  redraw: () => redraw(),
  close: () => said.push('album closed'),
});

/** Nights' worth of pictures by the beaver dam and the farm wall. */
function photographs(): void {
  const place = (id: number, name: string, x: number, z: number) => prints.deployments.push({ id, camera: 0, tree: { x, z }, place: name, mount: { x, y: 1, z, heading: 90, tilt: 0, height: 1 }, seed: id, site: {} as never, from: id * 150, until: id * 150 + 130, next: 0, frames: [], empties: 0, full: 0 } as never);
  place(1, 'Beaver Meadow', -20, 434);
  place(2, 'The Old Farm', 320, 170);
  const kinds = ['white_tailed_deer', 'raccoon', 'american_beaver', 'red_fox', 'moose', 'white_tailed_deer', 'raccoon', 'american_beaver', 'white_tailed_deer'];
  for (let i = 0; i < 31; i++) {
    const species = kinds[(i * 5) % kinds.length];
    const frame: Frame = { id: i, at: 150 * (1 + (i % 2)) + i * 4 + ((i * 7) % 5), tempC: 8 - (i % 6), sky: 'clear', species, visit: i, distance: 4, off: 0, facing: 90, pose: 'walk', speed: 0.6, seed: i };
    prints.pictures.push({ from: 1 + (i % 2), frame, named: i < 27 ? species : null, pasted: i === 3 || i === 9 });
  }
}

const summit = land.place('summit');
const valley = await buildValley();
const tracing = new Tracing({ tiles: () => sim.tiles, tile: TILE_SIZE, grid: GRID_SIZE, course: valley.course, day: () => at.day });
const ground = (): Ground => ({ land, trails: valley.net, station: valley.station, visited: expedition.visited });
const counts = () => kindsAt(entries.flatMap((e) => (e.kind === 'place' || e.kind === 'sky' ? [] : [expedition.logbook.dataFor(e)?.sites ?? []])), ground());
const nobody = () => ({ x: at.x, z: at.z, bearing: 0, day: at.day });
const paper = new PaperMap(document.querySelector('#hud')!, { land, course: valley.course, trails: valley.net, evidence: valley.evidence, station: valley.station, tracing }, { revealed: () => expedition.revealed, visited: () => expedition.visited, player: nobody, guided: () => false, tent: () => null, counts, onClose: () => undefined });
const source: SheetSource = { art: () => paper.sheet, notes: paper.notes, tracing, station: valley.station, half: 768, ground, revealed: () => expedition.revealed, counts, guided: () => false, player: nobody, tent: () => null };
const book = new Book(document.querySelector('#hud')!, {
  expedition, sim, glossary: GLOSSARY,
  now: () => ({ day: at.day, season: seasonOf(at.day), dayOfSeason: dayOfSeason(at.day), hour: at.hour, habitat: land.habitatAt(at.x, at.z), x: at.x, z: at.z, weather, weatherWords: 'broken cloud' }),
  keyFor: (tool) => {
    const i = [...expedition.tools].indexOf(tool as never);
    return i < 0 ? null : String((i + 1) % 10);
  },
  lessons: () => gatherLessons({ wayfinding: LESSONS.map((l) => ({ ...l, unlocked: met.lessons.has(l.id) })), signs: met.signs, logbook: expedition.logbook, hasCamera: expedition.tools.has('camera') }),
  way: () => met,
  almanac: () => ({ lines: [{ text: WONDERS[(at.day >> 2) % WONDERS.length].maren, place: WONDERS[(at.day >> 2) % WONDERS.length].place ?? null }, { text: WONDERS[3].maren, place: 'reach' }], witnessed: met.witnessed }),
  tile: () => {
    const cell = tileAt(at.x, at.z);
    return cell ? (sim.tile(cell[0], cell[1]) ?? null) : null;
  },
  census: () => ({ sugar_maple: 4210, eastern_hemlock: 927, american_beech: 2100 }),
  album: () => (expedition.tools.has('camera') ? album : null),
  elevationRange: [BASE_ELEVATION_M - 60, land.elevationM(summit.x, summit.z)],
  sheet: (host, options) => new SheetView(source).mount(host, options),
  reach: (host) => {
    const f = tracing.frame;
    return { centre: { x: f.x, z: f.z }, scale: Math.min(host.clientWidth / (f.width + 14), host.clientHeight / (f.height + 14)) };
  },
  ground,
  cue: () => {},
  solve: (...a) => (said.push(`solve ${a[0]}`), expedition.solve(...a)),
  readCore: (id) => (said.push(`readCore ${id}`), expedition.readCore(id)),
  canReadCore: () => expedition.tools.has('borer'),
  openMap: (at) => (said.push(`map ${JSON.stringify(at ?? null)}`), book.close()),
  openHelp: () => (said.push('help'), book.close()),
});
redraw = () => book.render();
book.load(null);

Object.assign(window, {
  // The shape that tests/fill.mjs expects.
  canopy: { sim, hud: { expedition, logbook: book }, scene: { terrain: { land } } },
  viewer: {
    book, said, at, met, weather, prints,
    sheets: () => Object.keys(SHEETS),
    sheet,
    begin(mode: GameMode) {
      document.querySelectorAll('body > canvas').forEach((c) => c.remove());
      sim.reset(mode);
      expedition.load(null, mode);
      Object.assign(at, { x: 6, z: 20, day: 0, hour: 9.4 });
      book.load(null);
    },
    /** Everything the wider game would have taught by late in it. */
    learn() {
      for (const l of LESSONS) met.lessons.add(l.id);
      met.signs.push('barometer', 'mares_tails', 'halo', 'valley_fog', 'steam', 'rime', 'thunder_count', 'smoke', 'crickets');
      met.bearings.push({ day: 21, text: '09:40, 312° true, from The Old Farm to the bald summit' }, { day: 12, text: '14:10, 048° magnetic, from meadow' });
      met.feats.push({ day: 33, text: 'Kettle Bog. You walked a bearing and came out where you meant to.' });
      met.witnessed.push(...WONDERS.slice(0, 7).map((w, i) => ({ id: w.id, name: w.name, passage: w.passage, conditions: '14 April, first year, 21:20. Rain, 9 °C, light wind from the south.', day: 5 + i * 6 })));
      photographs();
    },
    /** Parts of the open spread that need scrolling at this window size. */
    overflow: () => [...document.querySelectorAll<HTMLElement>('.lb-page')].flatMap((p, i) => (p.scrollHeight > p.clientHeight + 1 ? [`page ${i + 1} by ${p.scrollHeight - p.clientHeight}px`] : [])),
    /** Smallest text on the page, and body text, in CSS pixels. */
    text: () => {
      const sizes = [...document.querySelectorAll<HTMLElement>('.lb-spread *')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && el.offsetParent && !el.closest('svg, .lb-pips')).map((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      return { body: Number.parseFloat(getComputedStyle(document.querySelector('.lb-book')!).fontSize), least: Math.min(...sizes) };
    },
  },
});
