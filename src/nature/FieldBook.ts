/**
 * The player's own natural history of the valley, put together from what they really recorded, argued and counted.
 * It grows from the first day and never says anything they did not find out. Pure logic; the logbook prints it.
 */
import type { Season } from '../sim/Types';
import { HABITAT_LABEL, joinWords, type CatalogueEntry } from './Catalogue';
import { CORE_CLUE } from './CaseFile';
import { isFinding } from './Survey';
import type { Expedition, StoryCase } from './Expedition';
import { capital, clockWords, words } from './Insight';
import { SEASONS, type EntryData } from './Logbook';

export type Passage =
  | { kind: 'text'; text: string }
  /** An argument: what was asked, what was concluded, and on what grounds. */
  | { kind: 'claim'; question: string; answer: string; grounds: string }
  | { kind: 'record'; label: string; text: string };

export interface Chapter {
  id: string;
  title: string;
  passages: Passage[];
  /** Entries to draw beside it. */
  plates: string[];
}

export interface FieldBook {
  chapters: Chapter[];
  /** Chapters nothing has been written for yet. */
  unwritten: string[];
  /** What the book still wants before it can stand on the shelf; empty when it is ready. */
  wants: string[];
}

/** Field trips a book needs before it can be finished: enough to have done the counts again, not all of them. */
export const TRIPS_FOR_BOOK = 4;

const PROPER = /^(american|bicknell's|bigelow's|british|canada|canadian|carolina|christmas|dutchman's|england|indian|jack|joe-pye|labrador|robbins'|schreber's|virginia|white mountain|moon|traveller's)$/i;
/** A name as it is written in the middle of a sentence: "hermit thrush", but "Canada jay". */
export function plainName(name: string): string {
  if (/^White Mountain /.test(name)) return name.replace('Arctic', 'arctic');
  return name
    .replace(/^The /, 'the ')
    .split(' ')
    .map((w, i, all) => (PROPER.test(w) || (w === 'New' && all[i + 1] === 'England') || (w === 'North' && all[i + 1] === 'American') || /^Jack-/.test(w) ? w : w.toLowerCase()))
    .join(' ');
}

const when = (day: number) => `day ${day}`;
const list = (names: readonly string[]) => joinWords(names.map(plainName));
/** Constellations keep their capitals. */
const inText = (e: CatalogueEntry) => (e.kind === 'sky' ? e.name : plainName(e.name));
/** The first few by name and the rest by number. */
function some(names: readonly string[], most = 6): string {
  if (names.length <= most) return list(names);
  return `${names.slice(0, most).map(plainName).join(', ')} and ${words(names.length - most)} more`;
}

type Found = { e: CatalogueEntry; d: EntryData };

const CHAPTER_CASES: ReadonlyArray<{ id: string; title: string; cases: string[] }> = [
  { id: 'ground', title: 'The ground', cases: ['travelling_stone', 'rockfall', 'closing_pond', 'leaning_trees'] },
  { id: 'people', title: 'The people who were here', cases: ['house_field', 'pine_wood', 'many_trunks', 'bare_banks'] },
  { id: 'weather', title: 'Fire, wind and ice', cases: ['ridge_fire', 'tumbled_slope', 'broken_tops'] },
];

export function assemble(e: Expedition): FieldBook {
  const book = e.logbook;
  const found: Found[] = book.entries.flatMap((entry) => {
    const d = book.dataFor(entry);
    return d ? [{ e: entry, d }] : [];
  });
  const living = found.filter(({ e: x }) => x.kind === 'flora' || x.kind === 'fauna');
  const first = (list: Found[]) => list.reduce<Found | null>((a, b) => (!a || b.d.first.day * 24 + b.d.first.hour < a.d.first.day * 24 + a.d.first.hour ? b : a), null);
  const chapters: Chapter[] = [];
  const unwritten: string[] = [];
  const chapter = (id: string, title: string, passages: Array<Passage | null>, plates: Array<string | undefined>) => {
    const real = passages.filter((p): p is Passage => !!p);
    if (real.length) chapters.push({ id, title, passages: real, plates: [...new Set(plates.filter((p): p is string => !!p))].slice(0, 2) });
    else unwritten.push(title);
  };
  const text = (t: string | null | false): Passage | null => (t ? { kind: 'text', text: t } : null);

  /** A solved case, in the player's own terms: their clues, and the ideas they gave up on the way. */
  const claim = (id: string): Passage | null => {
    const c = e.cases.get(id) as StoryCase | undefined;
    const s = e.cases.state(id);
    const h = c?.hypotheses.find((x) => x.id === s.solved?.hypothesis);
    if (!c || !h || !s.solved) return null;
    const clues = s.solved.clues.filter((k) => !isFinding(k)).map((k) => (k === CORE_CLUE ? 'the rings of a core' : plainName(e.cases.clueName(k))));
    const measured = s.solved.clues.filter(isFinding).map((k) => `${e.cases.clueName(k)}.`);
    const wrong = s.refuted.flatMap((r) => c.hypotheses.find((x) => x.id === r)?.text.replace(/\.$/, '') ?? []);
    return {
      kind: 'claim', question: c.question, answer: h.text,
      grounds: [clues.length ? `Seen: ${joinWords(clues)}.` : '', measured.length ? `Measured: ${measured.join(' ')}` : '', wrong.length ? `I had thought otherwise at first: “${wrong[0]}”. The evidence was against it.` : ''].filter(Boolean).join(' '),
    };
  };
  const cluesOf = (ids: string[]) => ids.flatMap((id) => e.cases.state(id).solved?.clues ?? []).map((k) => book.entry(k)?.key);

  // How it began.
  const start = first(living);
  const days = new Set(found.flatMap(({ d }) => [d.first.day, d.last.day]));
  const latest = Math.max(0, ...days);
  chapter('beginning', 'How it began', start ? [
    text(`The first thing I wrote down was ${/^[AEIOU]/.test(start.e.name) ? 'an' : 'a'} ${plainName(start.e.name)}, on ${when(start.d.first.day)}, in ${start.d.first.season}, ${clockWords(start.d.first.hour)}. I did not know then what I was looking at, or that it would be a book.`),
    text(living.length > 1 && `Since then I have put a name to ${living.length} living things, from ${Math.min(...found.map((f) => f.d.minElevationM))} to ${Math.max(...found.map((f) => f.d.maxElevationM))} metres above the sea. The latest entry is from ${when(latest)}.`),
  ] : [], [start?.e.key]);

  for (const c of CHAPTER_CASES) chapter(c.id, c.title, c.cases.map(claim), cluesOf(c.cases));

  // The woods.
  const plants = living.filter((f) => f.e.kind === 'flora');
  const trees = plants.filter((f) => f.e.group === 'tree');
  const zones = (['hardwood', 'spruce_fir', 'krummholz', 'alpine'] as const).flatMap((h) => {
    const here = plants.filter((f) => f.d.habitats[h]);
    return here.length ? [`${HABITAT_LABEL[h].toLowerCase()}, ${some(here.map((f) => f.e.name), 3)}`] : [];
  });
  const cared = plants.filter((f) => f.d.level === 'known').map((f) => f.e.name);
  chapter('woods', 'The woods and what grows under them', [
    claim('never_cut'), claim('spring_garden'),
    text(trees.length > 0 && `I know these trees when I meet them: ${some(trees.map((f) => f.e.name), 12)}.`),
    text(zones.length > 2 && `Going up the mountain the company changes. In my notes it runs: ${zones.join('; ')}.`),
    text(cared.length > 0 && `The plants I came to know best, in more than one season and more than one place, were ${some(cared)}.`),
  ], [...cluesOf(['never_cut', 'spring_garden']), trees[0]?.e.key]);

  // The animals.
  const animals = living.filter((f) => f.e.kind === 'fauna');
  const heard = animals.filter((f) => ['singing', 'calling', 'drumming', 'heard'].some((s) => f.d.states[s])).map((f) => f.e.name);
  const nightly = animals.filter((f) => f.d.hours.some((n, h) => n && (h >= 21 || h < 4))).map((f) => f.e.name);
  const often = [...animals].sort((a, b) => b.d.days - a.d.days)[0];
  const muddled = animals.flatMap((f) => {
    const other = e.sightings.known(f.e.id)?.mistakenFor;
    const name = other && e.guide.kind(other)?.name;
    return name ? [`the ${plainName(f.e.name)} for the ${plainName(name)}`] : [];
  });
  chapter('animals', 'The animals', [
    claim('beech_climber'), claim('lost_lake'), claim('vanishing_pool'),
    text(animals.length > 1 && `I have met ${animals.length} kinds. ${often.d.days > 2 ? `The one I met most often was the ${plainName(often.e.name)}, on ${words(often.d.days)} different days.` : ''}`.trim()),
    text(muddled.length > 0 && `I got some of them wrong to begin with. I took ${joinWords(muddled.slice(0, 4))}, until I looked again.`),
    text(heard.length > 0 && `Some I knew by voice: ${some(heard)}.`),
    text(nightly.length > 0 && `These were abroad in the middle of the night: ${some(nightly)}.`),
  ], [often?.e.key, ...cluesOf(['beech_climber', 'lost_lake', 'vanishing_pool'])]);

  // The year.
  const seasonal = (season: Season): Passage | null => {
    const here = living.filter((f) => f.d.seasons[season]);
    if (!here.length) return null;
    const opened = here.filter((f) => f.d.first.season === season);
    const flowers = here.filter((f) => f.d.states['in bloom'] && f.d.first.season === season).map((f) => f.e.name);
    const birds = here.filter((f) => f.e.group === 'bird').map((f) => f.e.name);
    const bits = [
      `${capital(words(here.length))} kinds noted, ${opened.length === here.length ? 'all of them new to me' : `${words(opened.length)} for the first time`}.`,
      flowers.length ? `In flower: ${some(flowers, 4)}.` : '',
      birds.length ? `${season === 'winter' ? 'Birds that stayed' : 'Birds'}: ${some(birds, 4)}.` : '',
    ];
    return { kind: 'record', label: capital(season), text: bits.filter(Boolean).join(' ') };
  };
  const seasons = SEASONS.filter((s) => living.some((f) => f.d.seasons[s]));
  const moments = [...new Map(e.moments().map((m) => [m.name, m])).values()];
  const tree = e.trips.records().find((r) => r.choice);
  chapter('year', 'The year', [
    ...SEASONS.map(seasonal),
    text(moments.length > 0 && `Some things happen once a year, and I was there for ${moments.length === 1 ? 'one of them' : `${words(moments.length)} of them`}: ${joinWords(moments.slice(0, 8).map((m) => `${m.name} (${when(m.day)})`))}.`),
    text(!!tree && `I kept to one tree through all of it: a ${plainName(book.nameOf(tree.choice!.id))}. I saw it on ${joinWords(tree.notes.map((n) => `${when(n.day)}, in ${n.season}`))}.`),
  ], [tree ? book.entry(tree.choice!.id)?.key : undefined, living.find((f) => f.d.states['in bloom'])?.e.key]);

  // The night.
  const sky = found.filter((f) => f.e.kind === 'sky' && f.e.id !== 'moon');
  const moon = found.find((f) => f.e.id === 'moon');
  chapter('night', 'The night', [
    text(sky.length > 0 && `The figures I can find without help: ${sky.map((f) => f.e.name).slice(0, 12).join(', ')}${sky.length > 12 ? `, and ${words(sky.length - 12)} more` : ''}.`),
    text(!!moon && `I have written down the moon ${moon.d.count === 1 ? 'once' : `${words(moon.d.count)} times`}: ${joinWords(Object.keys(moon.d.states))}.`),
    text(e.trips.status('star_walk') === 'done' && 'I have walked across this valley at night with the compass in my pocket, and arrived.'),
  ], [sky[0]?.e.key]);

  // The counts: hers, done again.
  const records = e.trips.records();
  chapter('counts', 'The counts, done again', records.map(({ trip, done, notes }): Passage => {
    const names = [...new Set(notes.map((n) => n.key))].flatMap((k) => { const x = book.entry(k); return x ? [inText(x)] : []; });
    const [from, to] = [Math.min(done, ...notes.map((n) => n.day)), done];
    return { kind: 'record', label: trip.title, text: `${capital(when(from))}${to > from ? ` to ${when(to)}` : ''}. ${names.length ? `${capital(names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${words(names.length - 6)} more` : joinWords(names))}.` : 'Nothing to report, and I have reported it.'}` };
  }), [records[0]?.notes[0]?.key]);

  chapter('brook', 'The brook', [claim('why_the_stream_died'), e.cases.state('why_the_stream_died').solved ? text('That is as far as I have got. The rest of it depends on what is planted, and on who comes after me to look.') : null], ['fauna:stonefly_larva'].filter((k) => { const x = book.entry(k); return !!x && book.level(x) !== 'unknown'; }));

  const wants: string[] = [];
  if (!e.cases.state('why_the_stream_died').solved) wants.push('It needs an answer to Maren’s last question: why did the stream die?');
  const missing = SEASONS.filter((s) => !seasons.includes(s));
  if (missing.length) wants.push(`It has nothing in it yet from ${joinWords(missing)}.`);
  const short = TRIPS_FOR_BOOK - records.length;
  if (short > 0) wants.push(`It wants ${records.length ? `${words(short)} more` : words(short)} of her field trips done again by somebody else.`);
  return { chapters, unwritten, wants };
}
