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
import { FIELD_TOOLS, type FieldTool } from './Field';
import { fieldGuide } from './FieldMarks';
import { Sightings, type Answer, type FieldGuide } from './Identify';
import type { Land, PlaceId } from './Land';
import { Logbook, buildCatalogue, type GameFaunaLike, type GameFloraLike, type PlaceRecord, type RecordResult, type TreeLike } from './Logbook';
import type { EvidenceRecord, FaunaRecord, FloraRecord, Observation, SkyRecord } from './types';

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

/** A case, plus how many others must be solved before it is offered. */
export type StoryCase = CaseRecord & { requires?: number };

export type ExpeditionEvent =
  | { type: 'recorded'; result: RecordResult }
  | { type: 'case_open' | 'case_ready'; case: StoryCase }
  | { type: 'case_solved'; case: StoryCase; verdict: Verdict }
  | { type: 'tool'; tool: FieldTool }
  | { type: 'page'; case: StoryCase; text: string }
  | { type: 'place_revealed' | 'place_reached'; place: PlaceId; name: string }
  | { type: 'rank'; title: string };

export interface Rank {
  title: string;
  points: number;
  /** Points at which the next title is earned, or null at the top. */
  next: number | null;
}

const SAVE_VERSION = 1;
const FIRST_PLACES: PlaceId[] = ['reach'];
/** Nobody goes birding without field glasses. */
const FIRST_TOOLS: FieldTool[] = ['binoculars'];

export class Expedition {
  readonly logbook: Logbook;
  readonly cases: CaseBook;
  /** What each animal looks like, and the ones seen but not yet named. */
  readonly guide: FieldGuide;
  readonly sightings: Sightings;
  readonly tools = new Set<FieldTool>(FIRST_TOOLS);
  /** Places marked on the compass and map. */
  readonly revealed = new Set<PlaceId>(FIRST_PLACES);
  readonly visited = new Set<PlaceId>();
  onEvent: ((e: ExpeditionEvent) => void) | null = null;
  private readonly land: Land;
  private readonly status = new Map<string, CaseStatus>();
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
    this.cases = new CaseBook(casesData.cases as unknown as StoryCase[], this.logbook);
    this.guide = fieldGuide(this.logbook.entries.flatMap((e) => (e.subject.kind === 'fauna' ? [e.subject.record] : [])));
    this.sightings = new Sightings(this.guide);
  }

  /** Cases the player may know about, in story order. */
  get openCases(): StoryCase[] {
    const solved = this.solvedCount;
    return (this.cases.cases as StoryCase[]).filter((c) => {
      if (c.requires) return solved >= c.requires;
      return this.revealed.has(c.place as PlaceId) || this.visited.has(c.place as PlaceId);
    });
  }

  get solvedCount(): number {
    return this.cases.cases.filter((c) => this.cases.state(c.id).solved).length;
  }

  /** Pages of Maren's found so far. */
  get pages(): Array<{ id: string; title: string; text: string }> {
    return this.cases.cases.flatMap((c) => (c.reward.page && this.cases.state(c.id).solved ? [{ id: c.id, title: c.title, text: c.reward.page }] : []));
  }

  /**
   * The question most worth pursuing: one asked by the place the player is in, else something ready to answer,
   * else the next in the order the story tells them, which is the one Maren's pages point to.
   */
  leadCase(x: number, z: number): StoryCase | null {
    const open = this.openCases.filter((c) => !this.cases.state(c.id).solved);
    const ready = open.filter((c) => this.cases.progress(c.id).status === 'ready');
    const here = this.land.placeAt(x, z)?.id;
    const local = (list: StoryCase[]) => list.filter((c) => c.place === here);
    return ([local(ready), local(open), ready, open].find((list) => list.length) ?? [])[0] ?? null;
  }

  observe(o: Observation): RecordResult | null {
    const result = this.logbook.record(o);
    if (!result) return null;
    if (result.entry.kind === 'fauna') this.sightings.settle(result.entry.id);
    if (!result.suppressed) this.onEvent?.({ type: 'recorded', result });
    this.review();
    return result;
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

  solve(caseId: string, hypothesis: string, clues: readonly string[]): Verdict {
    const before = !!this.cases.state(caseId).solved;
    const verdict = this.cases.submit(caseId, hypothesis, clues);
    const c = this.cases.get(caseId) as StoryCase | undefined;
    if (verdict.outcome !== 'solved' || before || !c) return verdict;
    this.onEvent?.({ type: 'case_solved', case: c, verdict });
    const { tool, reveals, page } = c.reward;
    if (tool && FIELD_TOOLS.some((t) => t.id === tool)) {
      this.tools.add(tool as FieldTool);
      this.onEvent?.({ type: 'tool', tool: tool as FieldTool });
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

  get rank(): Rank {
    const p = this.logbook.progress();
    const points = p.found + p.studied * 2 + p.known * 3 + this.solvedCount * 5;
    const ranks = placesData.ranks;
    let i = 0;
    while (i + 1 < ranks.length && points >= ranks[i + 1].points) i++;
    return { title: ranks[i].title, points, next: ranks[i + 1]?.points ?? null };
  }

  /** Announces cases that have just opened or become answerable, and new titles. */
  private review(quiet = false): void {
    for (const c of this.openCases) {
      const now = this.cases.progress(c.id).status;
      const was = this.status.get(c.id);
      this.status.set(c.id, now);
      if (quiet || now === was) continue;
      if (now === 'ready') this.onEvent?.({ type: 'case_ready', case: c });
      else if (now === 'open' && was !== 'ready') this.onEvent?.({ type: 'case_open', case: c });
    }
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
      revealed: [...this.revealed],
      visited: [...this.visited],
    });
  }

  /** Restores a save; anything missing or damaged falls back to a fresh start for that part. */
  load(saved: string | null | undefined): void {
    let raw: { logbook?: string; sightings?: string; cases?: string; tools?: unknown; revealed?: unknown; visited?: unknown } = {};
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
    for (const t of [...FIRST_TOOLS, ...ids(raw.tools)]) if (FIELD_TOOLS.some((f) => f.id === t)) this.tools.add(t as FieldTool);
    this.revealed.clear();
    for (const p of [...FIRST_PLACES, ...ids(raw.revealed)]) if (known(p)) this.revealed.add(p);
    this.visited.clear();
    for (const p of ids(raw.visited)) if (known(p)) this.visited.add(p);
    this.status.clear();
    this.review(true);
  }
}
