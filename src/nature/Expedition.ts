/**
 * The player's expedition: what they have recorded, which questions are open, which tools and pages of
 * Maren Thorne's they have found, and which places they know about. Pure state; the HUD shows it.
 */
import casesData from '../data/cases.json';
import evidenceData from '../data/evidence.json';
import faunaData from '../data/fauna.json';
import floraData from '../data/flora.json';
import placesData from '../data/places.json';
import skyData from '../data/constellations.json';
import speciesData from '../data/species.json';
import treesData from '../data/trees.json';
import { CaseBook, type CaseRecord, type CaseStatus, type Verdict } from './CaseFile';
import { CoreBook, firstReading, settles } from './Coring';
import { Crafts, type Craft, type CraftStep } from './Crafts';
import type { FieldTool } from './Field';
import { fieldGuide } from './FieldMarks';
import { Sightings, type Answer, type FieldGuide } from './Identify';
import type { GrownTree } from './Forest';
import type { MarkScore } from './TreeRings';
import type { Land, PlaceId } from './Land';
import { Logbook, buildCatalogue, dayPartOf, type GameFaunaLike, type GameFloraLike, type PlaceRecord, type RecordResult, type TreeLike } from './Logbook';
import { Reasoning } from './Reasoning';
import { SurveyBook, findingId, isFinding, withSurveys, type Measure, type SurveyEvent, type SurveyTask } from './Survey';
import { isTool, startingTools } from './Toolkit';
import { CLOSING_PAGES, TripBook, type Trip, type TripContext, type TripEvent } from './Trips';
import type { GameMode, Season } from '../sim/Types';
import type { EvidenceRecord, FaunaRecord, FloraRecord, Observation, SkyRecord, WeatherNow } from './types';

export const FAUNA_RECORDS = faunaData.fauna as unknown as FaunaRecord[];
export const FLORA_RECORDS = floraData.flora as unknown as FloraRecord[];
export const EVIDENCE_RECORDS = evidenceData.evidence as unknown as EvidenceRecord[];
export const GLOSSARY = evidenceData.glossary as Array<{ term: string; meaning: string }>;

const MOON: SkyRecord = {
  id: 'moon',
  name: 'The Moon',
  meaning: 'Our nearest neighbour',
  season: null,
  find: 'Its bright side always faces the sun, even when the sun has set. A half moon high at dusk is growing; one high at dawn is shrinking.',
  fact: 'It rises about 50 minutes later each day, on average. A full moon always comes up as the sun goes down.',
  people: 'Almanacs name the full moon of each month. The names in common use here are a mixture of Native, colonial and later ones, and different nations have their own.',
  sources: ['https://en.wikipedia.org/wiki/Lunar_phase', 'https://en.wikipedia.org/wiki/Full_moon'],
  lines: [],
};
export const SKY_RECORDS: SkyRecord[] = [MOON, ...((Array.isArray(skyData) ? skyData : (skyData as { constellations: unknown }).constellations) as SkyRecord[])];

/** A case as the story tells it: what it takes to read, and the survey to be done there. */
export type StoryCase = CaseRecord & {
  /** Cases that must be solved first, and tools without which the place cannot be read. */
  requires?: { cases?: number; solved?: string[]; tools?: FieldTool[] };
  /** What somebody without those tools makes of it. */
  tease?: string;
  survey?: SurveyTask[];
  surveySources?: string[];
};

const CASES = withSurveys(casesData.cases as unknown as StoryCase[]);

export type ExpeditionEvent =
  | { type: 'recorded'; result: RecordResult }
  | { type: 'case_open' | 'case_ready'; case: StoryCase }
  | { type: 'case_solved'; case: StoryCase; verdict: Verdict }
  | { type: 'tool'; tool: FieldTool }
  | { type: 'page'; case: StoryCase; text: string }
  | { type: 'craft'; craft: Craft; step: CraftStep }
  | { type: 'trip_offered'; trip: Trip }
  | TripEvent
  | SurveyEvent
  /** The player stands before a story they have not the tools to read. */
  | { type: 'case_sealed'; case: StoryCase; missing: FieldTool[] }
  /** The player's own book of the valley has been put on the shelf. */
  | { type: 'book' }
  | { type: 'place_revealed' | 'place_reached'; place: PlaceId; name: string }
  | { type: 'rank'; title: string };

/** What a core says to one open question before anything is marked in it. */
export interface CoreReading {
  case: StoryCase;
  text: string;
  /** It dates the event by itself. */
  settled: boolean;
}

export interface Rank {
  title: string;
  /** What the next title asks for, in words, or null at the top. */
  next: string | null;
}

const SAVE_VERSION = 2;
/** Metres beyond the edge of a place in which its trees still lived through what happened there. */
const CORE_MARGIN = 40;
const FIRST_PLACES: PlaceId[] = ['reach', 'blowdown'];
/** Before version 2 these were in every pack from the first morning. */
const ONCE_FREE: FieldTool[] = ['net', 'corer', 'kit'];

export class Expedition {
  readonly logbook: Logbook;
  readonly cases: CaseBook;
  /** In the order they were earned, which is their order on the toolbar. */
  readonly tools = new Set<FieldTool>(startingTools());
  readonly surveys: SurveyBook;
  /** How far the arguments have got that are not a choice of one idea in four. */
  readonly reasoning: Reasoning;
  /** Trees cored for each question. */
  readonly cores = new CoreBook();
  /** What each animal looks like, and the ones seen but not yet named. */
  readonly guide: FieldGuide;
  readonly sightings: Sightings;
  /** Places marked on the compass and map. */
  readonly revealed = new Set<PlaceId>(FIRST_PLACES);
  readonly visited = new Set<PlaceId>();
  onEvent: ((e: ExpeditionEvent) => void) | null = null;
  /** The year's great moments the player was there for, from whatever keeps count of them. */
  moments: () => ReadonlyArray<{ name: string; day: number; season: Season }> = () => [];
  private readonly land: Land;
  private readonly status = new Map<string, CaseStatus>();
  readonly crafts: Crafts;
  readonly trips = new TripBook();
  /** Day on which the player's book was finished. */
  bookDay: number | null = null;
  private readonly told = new Set<string>();
  private readonly teased = new Set<string>();
  private mode: GameMode = 'naturalist';
  /** The sky the player is out under. */
  private weather: WeatherNow['sky'] | null = null;
  private rankTitle = placesData.ranks[0].title;

  constructor(land: Land) {
    this.land = land;
    const places: PlaceRecord[] = placesData.places.map((p) => {
      const spot = land.place(p.id as PlaceId);
      return { ...p, habitats: p.habitats as PlaceRecord['habitats'], name: spot.name, x: spot.x, z: spot.z, radius: spot.radius };
    });
    this.logbook = new Logbook(
      buildCatalogue({
        trees: treesData.trees as unknown as TreeLike[],
        flora: FLORA_RECORDS,
        fauna: FAUNA_RECORDS,
        evidence: EVIDENCE_RECORDS,
        places,
        sky: SKY_RECORDS,
        gameFlora: speciesData.flora as unknown as GameFloraLike[],
        gameFauna: speciesData.fauna as unknown as GameFaunaLike[],
      }),
    );
    this.surveys = new SurveyBook(CASES, land);
    const book = this.logbook;
    // Things measured are evidence too, though they are nobody's entry in the logbook.
    this.cases = new CaseBook(CASES, {
      isFound: (id, place) => (isFinding(id) ? this.surveys.has(id) : book.isFound(id, place)),
      nameOf: (id) => (isFinding(id) ? this.surveys.name(id) : book.nameOf(id)),
      evidenceOf: (id) => (isFinding(id) ? ({ supports: [], rulesOut: [], means: this.surveys.means(id) } as unknown as EvidenceRecord) : book.evidenceOf(id)),
      creditCase: (id, clues, place) => book.creditCase(id, clues.filter((k) => !isFinding(k)), place),
    });
    this.reasoning = new Reasoning(this.cases);
    const { logbook, cases, visited, trips } = this;
    this.crafts = new Crafts({ logbook, cases, visited, get trips() { return trips.done; } });
    this.guide = fieldGuide(this.logbook.entries.flatMap((e) => (e.subject.kind === 'fauna' ? [e.subject.record] : [])));
    this.sightings = new Sightings(this.guide);
  }

  /** Cases the player may know about, in story order. */
  get openCases(): StoryCase[] {
    return (this.cases.cases as StoryCase[]).filter((c) => !!this.cases.state(c.id).solved || (this.known(c) && !this.lacking(c).length));
  }

  /** Stories the player has stood in front of without the means to read them. */
  get sealedCases(): StoryCase[] {
    return (this.cases.cases as StoryCase[]).filter((c) => !this.cases.state(c.id).solved && this.visited.has(c.place as PlaceId) && this.known(c) && this.lacking(c).length > 0);
  }

  private known(c: StoryCase): boolean {
    if (c.requires?.cases) return this.solvedCount >= c.requires.cases && (c.requires.solved ?? []).every((id) => !!this.cases.state(id).solved);
    return this.revealed.has(c.place as PlaceId) || this.visited.has(c.place as PlaceId);
  }

  /** Tools a case needs that the player does not carry. */
  lacking(c: StoryCase): FieldTool[] {
    return (c.requires?.tools ?? []).filter((t) => !this.tools.has(t));
  }

  /** Unsolved cases, known or not, in which a tool is of use. */
  usesFor(tool: FieldTool): StoryCase[] {
    return (this.cases.cases as StoryCase[]).filter((c) => !this.cases.state(c.id).solved && (c.requires?.tools?.includes(tool) || c.survey?.some((t) => t.tool === tool)));
  }

  /** The survey of a case, with what has been done. */
  survey(caseId: string): Array<{ task: SurveyTask; done: boolean; count: number; finding: string | null; stale: boolean }> {
    const c = this.cases.get(caseId) as StoryCase | undefined;
    return (c?.survey ?? []).map((task) => {
      const id = findingId(caseId, task.id);
      const done = task.clue ? this.logbook.isFound(task.clue, c!.place) : task.act === 'core' ? this.cases.state(caseId).coreRead : this.surveys.has(id);
      const count = this.surveys.count(caseId, task.id);
      // Both have been read, but not close enough together: it is the other one's turn again.
      const stale = !done && !!task.with && count > 0 && this.surveys.count(caseId, task.with) > 0;
      return { task, done, count, stale, finding: done && task.finding ? this.surveys.name(id) : null };
    });
  }

  /** Reports something done with a tool. See {@link Measure} for what each kind means. */
  measure(m: Measure): SurveyEvent[] {
    const events = this.surveys.measure(m);
    for (const e of events) this.onEvent?.(e);
    this.tell(this.trips.act(m, this.land.placeAt(m.x, m.z)?.id ?? null));
    this.review();
    return events;
  }

  get solvedCount(): number {
    return this.cases.cases.filter((c) => this.cases.state(c.id).solved).length;
  }

  /** Pages of Maren's found so far. */
  get pages(): Array<{ id: string; title: string; text: string }> {
    return [
      ...this.cases.cases.flatMap((c) => (c.reward.page && this.cases.state(c.id).solved ? [{ id: c.id, title: c.title, text: c.reward.page }] : [])),
      ...this.trips.records().map(({ trip }) => ({ id: trip.id, title: trip.title, text: trip.after })),
      ...(this.bookDay === null ? [] : CLOSING_PAGES),
    ];
  }

  /** Field trips the player may know about. */
  get offeredTrips(): Trip[] {
    const context: TripContext = {
      solved: (id) => (id ? Number(!!this.cases.state(id).solved) : this.solvedCount),
      visited: this.visited,
      revealed: this.revealed,
      tools: this.tools,
    };
    return this.trips.offered(context);
  }

  /** Puts the player's own book on the shelf beside Maren's. Call once `assemble(...)` wants nothing more. */
  finishBook(day: number): void {
    if (this.bookDay !== null) return;
    this.bookDay = day;
    this.onEvent?.({ type: 'book' });
  }

  /** Call about once a second with where the player is, so that standing still and listening can count. */
  pass(dt: number, o: Omit<Observation, 'kind' | 'id'>, compassUp = false, weather?: WeatherNow['sky'], wind?: { from: number; ms: number }): void {
    this.weather = weather ?? null;
    const heard = this.surveys.pass(dt, o, this.tools, wind, (id, task) => this.meant(id, task));
    for (const e of heard) this.onEvent?.(e);
    if (heard.length) this.review();
    this.tell(this.trips.pass(dt, { ...o, place: this.land.placeAt(o.x, o.z)?.id ?? null, compassUp }));
  }

  /** Notes a wayfinding lesson (`lesson:polaris`) or feat (`feat:stars`), or a sign of the weather (`sign:halo`). */
  learn(skill: string, quiet = false): void {
    if (skill.startsWith('sign:')) this.crafts.mark('sign', skill.slice(5));
    else this.crafts.learn(skill);
    this.review(quiet);
  }

  private tell(events: TripEvent[]): void {
    for (const e of events) this.onEvent?.(e);
    if (events.length) this.review();
  }

  /**
   * The question most worth pursuing: one asked by the place the player is in, else something ready to answer,
   * else one for the tool most lately earned, which is where Maren's page has just pointed, else the next in the story.
   */
  leadCase(x: number, z: number): StoryCase | null {
    const all = this.openCases.filter((c) => !this.cases.state(c.id).solved);
    // A question that must wait for another season is nothing to pursue meanwhile, unless there is nothing else.
    const now = all.filter((c) => !this.reasoning.awaiting(c.id));
    const open = now.length ? now : all;
    const ready = open.filter((c) => this.cases.progress(c.id).status === 'ready');
    const here = this.land.placeAt(x, z)?.id;
    const local = (list: StoryCase[]) => list.filter((c) => c.place === here);
    const pointed = [...this.tools].reverse().map((t) => open.filter((c) => c.requires?.tools?.includes(t)));
    return ([local(ready), local(open), ready, ...pointed, open].find((list) => list.length) ?? [])[0] ?? null;
  }

  observe(o: Observation): RecordResult | null {
    const result = this.logbook.record(o);
    if (!result) return null;
    if (result.entry.kind === 'fauna') this.sightings.settle(result.entry.id);
    if (!result.suppressed) this.onEvent?.({ type: 'recorded', result });
    this.weigh(o, result);
    this.review();
    return result;
  }

  /** Lets the crafts, surveys and field trips learn from something that has gone into the logbook. */
  private weigh(o: Observation, { entry: { id, group } }: RecordResult): void {
    if (dayPartOf(o.hour) === 'dusk') this.crafts.mark('dusk', String(o.day));
    if (o.unaware && group === 'mammal') this.crafts.mark('unaware', id);
    if (o.means === 'sign') this.crafts.mark('track', id);
    if (this.weather && o.means !== 'camera') this.crafts.mark('weather', this.weather === 'fair' ? 'clear' : this.weather);
    if (o.kind !== 'sky' && o.kind !== 'place') this.measure({ ...o, id, act: o.means === 'camera' ? 'camera' : 'look' });
    this.tell(this.trips.note({ ...o, id }, group, this.land.placeAt(o.x, o.z)?.id ?? null));
  }

  /** Names an animal seen earlier, or with null leaves it open. The right name puts every sighting of it on record. */
  identify(id: string, guess: string | null): Answer {
    const answer = this.sightings.answer(id, guess);
    const [first, ...rest] = answer.record;
    if (!first) return answer;
    // One find is news; the other places it was met go in quietly, and cases see them all.
    const result = this.logbook.record(first);
    for (const o of rest) this.logbook.record(o);
    if (result) this.onEvent?.({ type: 'recorded', result });
    // What was watched before it had a name counts now that it has one.
    if (result) for (const o of answer.record) this.weigh(o, result);
    this.review();
    return answer;
  }

  /** Marks arrival at a place. Call as often as convenient; it only acts once per visit worth noting. */
  arrive(id: PlaceId, o: Omit<Observation, 'kind' | 'id'>): void {
    const first = !this.visited.has(id);
    if (first) {
      this.visited.add(id);
      this.revealed.add(id);
      this.onEvent?.({ type: 'place_reached', place: id, name: this.land.place(id).name });
    }
    // Later visits still deepen the entry (other seasons and hours), quietly.
    this.logbook.record({ ...o, kind: 'place', id });
    this.review();
  }

  /** Some things only count once the player has worked out that they are worth doing. */
  meant(caseId: string, task: string): boolean {
    const s = this.reasoning.shape(caseId);
    if (s?.shape === 'doubt' && s.search === task) return this.reasoning.telling(s).length >= s.need;
    return s?.shape !== 'wait' || s.task !== task || this.reasoning.awaiting(caseId) !== null;
  }

  /** Writes down an argument that has been worked out in its own way, once it is whole. */
  conclude(caseId: string): Verdict | null {
    const c = this.reasoning.conclusion(caseId);
    if (!c) return null;
    // What was thought at first belongs in the book too.
    if (c.gaveUp) this.cases.submit(caseId, c.gaveUp, c.clues);
    return this.solve(caseId, c.hypothesis, c.clues);
  }

  solve(caseId: string, hypothesis: string, clues: readonly string[]): Verdict {
    const before = !!this.cases.state(caseId).solved;
    const verdict = this.cases.submit(caseId, hypothesis, clues);
    const c = this.cases.get(caseId) as StoryCase | undefined;
    if (verdict.outcome !== 'solved' || before || !c) return verdict;
    this.onEvent?.({ type: 'case_solved', case: c, verdict });
    const { tool, reveals, page } = c.reward;
    if (tool && isTool(tool) && !this.tools.has(tool)) {
      this.tools.add(tool);
      this.onEvent?.({ type: 'tool', tool });
    }
    for (const id of (reveals ?? []) as PlaceId[]) {
      if (this.revealed.has(id)) continue;
      this.revealed.add(id);
      this.onEvent?.({ type: 'place_revealed', place: id, name: this.land.place(id).name });
    }
    if (page) this.onEvent?.({ type: 'page', case: c, text: page });
    this.review();
    return verdict;
  }

  readCore(caseId: string): void {
    this.cases.readCore(caseId);
    this.review();
  }

  /** Open questions that a tree standing here could help to date. */
  datable(tree: { x: number; z: number }): StoryCase[] {
    return this.openCases.filter((c) => {
      const place = this.land.places.find((q) => q.id === c.place);
      return !!c.core && !this.cases.state(c.id).coreRead && !!place && Math.hypot(place.x - tree.x, place.z - tree.z) < place.radius + CORE_MARGIN;
    });
  }

  /** Notes that a tree has been cored, and says what that alone has to tell the questions open here. */
  bore(tree: GrownTree): CoreReading[] {
    return this.datable(tree).flatMap((c): CoreReading[] => {
      this.cores.note(c.id, tree);
      const together = this.cores.cohort(c.id, c.core!);
      if (together !== null) {
        this.readCore(c.id);
        return [{ case: c, settled: true, text: `That makes three that all began within a few years of each other, and none before ${together}. One young tree is only a young tree. Several of an age mean that something cleared the way for all of them, just before ${together}.` }];
      }
      const text = firstReading(tree, c.core!);
      const by = this.cores.before(c.id, c.core!);
      const so = text && by !== null && by < tree.birthYear && this.cores.count(c.id) > 1 ? ` The oldest of the newcomers you have cored began about ${by}.` : '';
      return text ? [{ case: c, settled: false, text: text + so }] : [];
    });
  }

  /** Weighs a ring marked in a tree's core. Returns the questions it dates. */
  markRing(tree: { x: number; z: number }, score: MarkScore): StoryCase[] {
    if (!score.hit || !score.kind || score.year === null) return [];
    const dated = this.datable(tree).filter((c) => settles(score.kind!, score.year!, c.core!));
    for (const c of dated) this.readCore(c.id);
    return dated;
  }

  /** A title follows from questions answered and crafts learned, not from how much has been written down. */
  get rank(): Rank {
    const [cases, steps] = [this.solvedCount, this.crafts.stepsEarned];
    const { ranks } = placesData;
    let i = 0;
    while (i + 1 < ranks.length && cases >= ranks[i + 1].cases && steps >= ranks[i + 1].steps) i++;
    const next = ranks[i + 1];
    if (!next) return { title: ranks[i].title, next: null };
    const wants = [
      next.cases > cases ? `${next.cases - cases} more ${next.cases - cases === 1 ? 'question' : 'questions'} answered` : '',
      next.steps > steps ? `${next.steps - steps} more ${next.steps - steps === 1 ? 'step' : 'steps'} in the field crafts` : '',
    ].filter(Boolean);
    return { title: ranks[i].title, next: `${next.title}: ${wants.join(' and ')}` };
  }

  /** Announces whatever has just opened, become answerable or been learned. */
  private review(quiet = false): void {
    for (const c of this.openCases) {
      const now = this.cases.progress(c.id).status;
      const was = this.status.get(c.id);
      this.status.set(c.id, now);
      if (quiet || now === was) continue;
      if (now === 'ready') this.onEvent?.({ type: 'case_ready', case: c });
      else if (now === 'open' && was !== 'ready') this.onEvent?.({ type: 'case_open', case: c });
    }
    for (const c of this.sealedCases) {
      if (this.teased.has(c.id)) continue;
      this.teased.add(c.id);
      if (!quiet) this.onEvent?.({ type: 'case_sealed', case: c, missing: this.lacking(c) });
    }
    for (const trip of this.offeredTrips) {
      if (this.told.has(trip.id)) continue;
      this.told.add(trip.id);
      if (!quiet) this.onEvent?.({ type: 'trip_offered', trip });
    }
    for (const { craft, step } of this.crafts.review()) if (!quiet) this.onEvent?.({ type: 'craft', craft, step });
    const { title } = this.rank;
    if (title !== this.rankTitle) {
      this.rankTitle = title;
      if (!quiet) this.onEvent?.({ type: 'rank', title });
    }
  }

  serialize(): string {
    return JSON.stringify({
      version: SAVE_VERSION,
      logbook: this.logbook.serialize(),
      sightings: this.sightings.serialize(),
      cases: this.cases.serialize(),
      tools: [...this.tools],
      surveys: this.surveys.serialize(),
      cores: this.cores.serialize(),
      reasoning: this.reasoning.serialize(),
      revealed: [...this.revealed],
      visited: [...this.visited],
      crafts: this.crafts.serialize(),
      trips: this.trips.serialize(),
      bookDay: this.bookDay,
    });
  }

  /**
   * Restores a save; anything missing or damaged falls back to a fresh start for that part.
   * @param mode decides what a new game sets out with
   */
  load(saved: string | null | undefined, mode: GameMode = this.mode): void {
    this.mode = mode;
    let raw: { version?: unknown; surveys?: unknown; cores?: unknown; reasoning?: unknown; logbook?: string; sightings?: string; cases?: string; tools?: unknown; revealed?: unknown; visited?: unknown; crafts?: unknown; trips?: unknown; bookDay?: unknown } = {};
    try {
      raw = JSON.parse(saved ?? '{}') ?? {};
    } catch {
      // Unreadable: start fresh.
    }
    this.logbook.load(raw.logbook ?? '{"version":1,"entries":{}}');
    this.sightings.load(raw.sightings);
    this.cases.load(raw.cases ?? '{"version":1,"cases":{}}');
    const ids = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
    const known = (id: string): id is PlaceId => this.land.places.some((p) => p.id === id);
    this.tools.clear();
    const old = saved && raw.logbook && !(Number(raw.version) >= 2);
    // Nothing ever earned is taken away: not by the save's age, nor by a case that now rewards something else.
    const earned = (this.cases.cases as StoryCase[]).flatMap((c) => (this.cases.state(c.id).solved && c.reward.tool ? [c.reward.tool] : []));
    for (const t of [...ids(raw.tools), ...startingTools(mode), ...(old ? ONCE_FREE : []), ...earned]) if (isTool(t)) this.tools.add(t);
    this.revealed.clear();
    for (const p of [...FIRST_PLACES, ...ids(raw.revealed)]) if (known(p)) this.revealed.add(p);
    this.visited.clear();
    for (const p of ids(raw.visited)) if (known(p)) this.visited.add(p);
    this.surveys.load(raw.surveys);
    this.cores.load(raw.cores);
    this.reasoning.load(raw.reasoning);
    this.crafts.load(raw.crafts);
    this.trips.load(raw.trips);
    this.bookDay = typeof raw.bookDay === 'number' ? raw.bookDay : null;
    this.status.clear();
    this.told.clear();
    this.teased.clear();
    // Saves from before there were crafts earn whatever their logbook already shows.
    this.review(true);
  }
}
