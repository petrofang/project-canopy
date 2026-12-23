/**
 * The player's record of the valley: what has been found, how well it is known, and where to look next.
 * Pure logic. Depth comes from meeting the same thing under different circumstances, not from repetition.
 */
import type { Season } from '../sim/Types';
import { GROUPS, HABITAT_LABEL, joinWords, type CatalogueEntry, type EntryGroup } from './Catalogue';
import { hintFor, type HintContext } from './Hints';
import { HABITATS, type DayPart, type EvidenceRecord, type HabitatId, type Observation, type SubjectKind } from './types';

export * from './Catalogue';

export type EntryLevel = 'unknown' | 'found' | 'studied' | 'known';
export const LEVELS: readonly EntryLevel[] = ['unknown', 'found', 'studied', 'known'];
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const DAY_PARTS: readonly DayPart[] = ['dawn', 'day', 'dusk', 'night'];

export const LOGBOOK_VERSION = 1;

/** A repeat within this many game hours AND metres of an earlier sighting is the same encounter. */
export const REPEAT_HOURS = 2.5;
export const REPEAT_METRES = 40;

/** Sightings closer than this share one dot on the map. */
const SITE_METRES = 15;
const MAX_SITES = 200;
/** A second stand, wall or den must be this far off to count as a different one. */
const DISTINCT_SITE_METRES = 60;
const MAX_STATES = 12;
const DEFAULT_PLACE_RADIUS = 110;
/** Clues this far beyond a place's own edge still belong to it: animals wander, walls run on. */
const PLACE_MARGIN = 40;

export interface Site {
  x: number;
  z: number;
  /** Sightings here. */
  n: number;
  /** Game hours since day 0 at the latest sighting here. */
  at: number;
}

export interface Moment {
  day: number;
  hour: number;
  season: Season;
  habitat: HabitatId;
}

/** Everything the player has recorded about one subject. */
export interface EntryData {
  count: number;
  first: Moment;
  last: Moment;
  seasons: Partial<Record<Season, number>>;
  habitats: Partial<Record<HabitatId, number>>;
  /** Sightings in each hour of the day. */
  hours: number[];
  minElevationM: number;
  maxElevationM: number;
  states: Record<string, number>;
  /** Number of different days on which it was seen. */
  days: number;
  sites: Site[];
  /** Solved cases it helped to settle. */
  cases: string[];
  level: EntryLevel;
}

export interface RecordResult {
  entry: CatalogueEntry;
  /** First time ever recorded. */
  isNew: boolean;
  /** What the player has just learned, as short sentences ready to show. */
  newFacts: string[];
  /** The level just reached ("found" on a first record), or null when the level did not change. */
  levelUp: EntryLevel | null;
  /** True when the same subject was logged here moments ago; nothing was added. */
  suppressed: boolean;
}

export interface Tally {
  total: number;
  found: number;
  studied: number;
  known: number;
}

export interface Progress extends Tally {
  groups: Array<Tally & { id: EntryGroup; label: string }>;
  habitats: Array<Tally & { id: HabitatId; label: string }>;
}

export interface HintQuery {
  habitat?: HabitatId;
  season?: Season;
  hour?: number;
  group?: EntryGroup;
  limit?: number;
}

export interface Hint {
  key: string;
  kind: SubjectKind;
  group: EntryGroup;
  text: string;
  /** True when it could be found here and now, as far as the query says. */
  now: boolean;
}

export interface LevelRequirement {
  level: EntryLevel;
  /** 0 – 1 progress towards the next level. */
  progress: number;
  next: EntryLevel | null;
  /** Suggestions for deepening the record. */
  advice: string[];
}

export function dayPartOf(hour: number): DayPart {
  if (hour >= 4.5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 17.5) return 'day';
  if (hour >= 17.5 && hour < 20.5) return 'dusk';
  return 'night';
}

/** Days in this game begin at dawn, so the small hours belong to the day before. */
const absoluteHour = (day: number, hour: number) => day * 24 + ((hour - 6 + 24) % 24);

/**
 * Points earned by each new circumstance, after the first of its kind. The rules follow what teaches most:
 * a plant changes with the seasons and its flowering or fruiting; an animal with the hour and what it is doing;
 * evidence only means something once it has helped explain a place.
 */
interface DepthRule {
  season: number;
  dayPart: number;
  habitat: number;
  state: number;
  site: number;
  solvedCase: number;
  studied: number;
  known: number;
}

const RULES: Record<SubjectKind, DepthRule> = {
  flora: { season: 2, dayPart: 0, habitat: 1, state: 2, site: 0, solvedCase: 1, studied: 2, known: 6 },
  fauna: { season: 1, dayPart: 1, habitat: 1, state: 2, site: 0, solvedCase: 1, studied: 3, known: 6 },
  evidence: { season: 0, dayPart: 0, habitat: 0, state: 0, site: 0.5, solvedCase: 3, studied: 3, known: 5 },
  sky: { season: 2, dayPart: 0, habitat: 0, state: 2, site: 0, solvedCase: 0, studied: 2, known: 5 },
  place: { season: 2, dayPart: 1, habitat: 0, state: 0, site: 0, solvedCase: 3, studied: 2, known: 5 },
};

/** Each further day of watching counts a little; it only replaces variety where the species offers none. */
const PATIENCE_PER_DAY = 0.5;
const PATIENCE_CAP = 1.5;
/** Only the first few distinct behaviours or stages count, so idle animation states cannot be farmed. */
const STATES_COUNTED = 3;

const distinct = (r: Record<string, number | undefined>) => Object.values(r).filter(Boolean).length;
const beyondFirst = (n: number) => Math.max(0, n - 1);

function distinctSites(sites: readonly Site[]): number {
  const kept: Site[] = [];
  for (const s of sites) if (kept.every((k) => Math.hypot(k.x - s.x, k.z - s.z) >= DISTINCT_SITE_METRES)) kept.push(s);
  return kept.length;
}

/** Day parts with a sighting. Hour 4 straddles night and dawn, 17 and 20 likewise; the bin's middle decides. */
const dayPartsSeen = (d: EntryData) => new Set(d.hours.flatMap((n, h) => (n ? [dayPartOf(h + 0.5)] : [])));

export function depthPoints(entry: CatalogueEntry, d: EntryData): number {
  const r = RULES[entry.kind];
  const points =
    beyondFirst(distinct(d.seasons)) * r.season +
    beyondFirst(dayPartsSeen(d).size) * r.dayPart +
    beyondFirst(distinct(d.habitats)) * r.habitat +
    beyondFirst(Math.min(STATES_COUNTED, distinct(d.states))) * r.state +
    Math.min(4, beyondFirst(distinctSites(d.sites))) * r.site +
    d.cases.length * r.solvedCase;
  if (entry.kind === 'evidence') return points;
  // What the species' own calendar and range allow. Where that falls short of "known", patience makes up the rest.
  const attainable =
    beyondFirst(entry.seasons.length || 4) * r.season +
    beyondFirst(entry.active.length || 4) * r.dayPart +
    beyondFirst(entry.habitats.length) * r.habitat;
  return points + Math.min(Math.max(PATIENCE_CAP, r.known - attainable), beyondFirst(d.days) * PATIENCE_PER_DAY);
}

function levelFor(entry: CatalogueEntry, d: EntryData): EntryLevel {
  const r = RULES[entry.kind];
  const p = depthPoints(entry, d);
  return p >= r.known ? 'known' : p >= r.studied ? 'studied' : 'found';
}

const PART_LABEL: Record<DayPart, string> = { dawn: 'at dawn', day: 'by day', dusk: 'at dusk', night: 'at night' };
const habitatName = (h: HabitatId) => HABITAT_LABEL[h].toLowerCase();
const either = (items: readonly string[]) => joinWords(items).replace(/ and (?!.* and )/, ' or ');

const blankTally = (): Tally => ({ total: 0, found: 0, studied: 0, known: 0 });

function tally(t: Tally, level: EntryLevel): void {
  t.total++;
  if (level !== 'unknown') t.found++;
  if (level === 'studied' || level === 'known') t.studied++;
  if (level === 'known') t.known++;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function counts<K extends string>(v: unknown, allowed?: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  if (!isObject(v)) return out;
  for (const [k, n] of Object.entries(v)) {
    if ((allowed && !allowed.includes(k as K)) || !(finite(n, 0) > 0)) continue;
    out[k as K] = n as number;
  }
  return out;
}

function moment(v: unknown): Moment {
  const o = isObject(v) ? v : {};
  return {
    day: finite(o.day, 0),
    hour: finite(o.hour, 12),
    season: SEASONS.includes(o.season as Season) ? (o.season as Season) : 'spring',
    habitat: HABITATS.includes(o.habitat as HabitatId) ? (o.habitat as HabitatId) : 'hardwood',
  };
}

export class Logbook {
  readonly entries: readonly CatalogueEntry[];
  private readonly byKey = new Map<string, CatalogueEntry>();
  private readonly byId = new Map<string, CatalogueEntry>();
  private data = new Map<string, EntryData>();
  /** Saved records whose subject is not in this catalogue; kept so an older build cannot erase them. */
  private orphans: Record<string, unknown> = {};

  constructor(entries: readonly CatalogueEntry[]) {
    this.entries = entries;
    for (const e of entries) {
      for (const id of [e.id, ...e.aliases]) {
        this.byKey.set(`${e.kind}:${id}`, e);
        if (!this.byId.has(id)) this.byId.set(id, e);
      }
    }
  }

  /** Looks an entry up by kind and id, by key, or by bare id (as case files refer to clues). */
  entry(id: string, kind?: SubjectKind): CatalogueEntry | undefined {
    return kind ? this.byKey.get(`${kind}:${id}`) : (this.byKey.get(id) ?? this.byId.get(id));
  }

  dataFor(e: CatalogueEntry): EntryData | null {
    return this.data.get(e.key) ?? null;
  }

  level(e: CatalogueEntry): EntryLevel {
    return this.data.get(e.key)?.level ?? 'unknown';
  }

  /** Writes down one observation. Returns null when the subject is not in the catalogue. */
  record(o: Observation): RecordResult | null {
    const entry = this.entry(o.id, o.kind);
    if (!entry) return null;
    const at = absoluteHour(o.day, o.hour);
    const known = this.data.get(entry.key);
    if (known?.sites.some((s) => Math.abs(at - s.at) < REPEAT_HOURS && Math.hypot(s.x - o.x, s.z - o.z) < REPEAT_METRES)) {
      return { entry, isNew: false, newFacts: [], levelUp: null, suppressed: true };
    }

    const now: Moment = { day: o.day, hour: o.hour, season: o.season, habitat: o.habitat };
    const newFacts: string[] = [];
    let d = known;
    if (!d) {
      d = {
        count: 0,
        first: now,
        last: now,
        seasons: {},
        habitats: {},
        hours: new Array<number>(24).fill(0),
        minElevationM: o.elevationM,
        maxElevationM: o.elevationM,
        states: {},
        days: 0,
        sites: [],
        cases: [],
        level: 'unknown',
      };
      this.data.set(entry.key, d);
      newFacts.push(entry.fieldMarks);
    } else {
      if (entry.kind !== 'evidence' && !d.seasons[o.season]) newFacts.push(`First seen in ${o.season}.`);
      if (entry.kind === 'fauna' && !dayPartsSeen(d).has(dayPartOf(o.hour))) newFacts.push(`Also about ${PART_LABEL[dayPartOf(o.hour)]}.`);
      if (entry.kind !== 'place' && entry.kind !== 'sky' && !d.habitats[o.habitat]) newFacts.push(`Also found in this habitat: ${habitatName(o.habitat)}.`);
      if (o.state && !d.states[o.state] && distinct(d.states) < MAX_STATES) newFacts.push(`Not noted before: ${o.state}.`);
      if (o.elevationM > d.maxElevationM + 50) newFacts.push(`Your highest record yet, at ${Math.round(o.elevationM)} m.`);
      else if (o.elevationM < d.minElevationM - 50) newFacts.push(`Your lowest record yet, at ${Math.round(o.elevationM)} m.`);
    }

    const isNew = !known;
    if (isNew || d.last.day !== o.day) d.days++;
    d.count++;
    d.last = now;
    d.seasons[o.season] = (d.seasons[o.season] ?? 0) + 1;
    d.habitats[o.habitat] = (d.habitats[o.habitat] ?? 0) + 1;
    d.hours[Math.floor(((o.hour % 24) + 24) % 24)]++;
    d.minElevationM = Math.min(d.minElevationM, o.elevationM);
    d.maxElevationM = Math.max(d.maxElevationM, o.elevationM);
    if (o.state && (d.states[o.state] || distinct(d.states) < MAX_STATES)) d.states[o.state] = (d.states[o.state] ?? 0) + 1;
    this.addSite(d, o.x, o.z, at);

    return { entry, isNew, newFacts, levelUp: this.promote(entry, d, newFacts), suppressed: false };
  }

  private addSite(d: EntryData, x: number, z: number, at: number): void {
    const near = d.sites.find((s) => Math.hypot(s.x - x, s.z - z) < SITE_METRES);
    if (near) {
      near.n++;
      near.at = at;
      return;
    }
    // When full, the least-visited site makes room; the first find is always kept.
    if (d.sites.length >= MAX_SITES) {
      let drop = 1;
      for (let i = 2; i < d.sites.length; i++) if (d.sites[i].n < d.sites[drop].n) drop = i;
      d.sites.splice(drop, 1);
    }
    d.sites.push({ x, z, n: 1, at });
  }

  private promote(entry: CatalogueEntry, d: EntryData, newFacts: string[]): EntryLevel | null {
    const before = LEVELS.indexOf(d.level);
    const level = levelFor(entry, d);
    const after = LEVELS.indexOf(level);
    // A level once earned is never taken back, even if the rules change between versions.
    if (after <= before) return null;
    d.level = level;
    for (const u of entry.unlocks) {
      const at = LEVELS.indexOf(u.level);
      if (at > before && at <= after) newFacts.push(u.text);
    }
    return level;
  }

  /** Credits the subjects that helped to settle a case. Each case counts once per subject. */
  creditCase(caseId: string, clueIds: readonly string[], placeId?: string): RecordResult[] {
    const out: RecordResult[] = [];
    for (const id of new Set(placeId ? [...clueIds, placeId] : clueIds)) {
      const entry = this.entry(id);
      const d = entry && this.data.get(entry.key);
      if (!entry || !d || d.cases.includes(caseId)) continue;
      d.cases.push(caseId);
      const newFacts: string[] = [];
      out.push({ entry, isNew: false, newFacts, levelUp: this.promote(entry, d, newFacts), suppressed: false });
    }
    return out;
  }

  /* ---------- clue lookup, used by CaseBook ---------- */

  /** True if the clue has been recorded, and, when the place's position is known, recorded there. */
  isFound(id: string, placeId?: string): boolean {
    const e = this.entry(id);
    const d = e && this.data.get(e.key);
    if (!d) return false;
    const place = placeId ? this.entry(placeId, 'place') : undefined;
    const p = place?.subject.kind === 'place' ? place.subject.record : null;
    if (!p || p.x === undefined || p.z === undefined || !d.sites.length) return true;
    const reach = (p.radius ?? DEFAULT_PLACE_RADIUS) + PLACE_MARGIN;
    return d.sites.some((s) => Math.hypot(s.x - p.x!, s.z - p.z!) <= reach);
  }

  nameOf(id: string): string {
    return this.entry(id)?.name ?? id.replace(/_/g, ' ');
  }

  evidenceOf(id: string): EvidenceRecord | null {
    const s = this.entry(id)?.subject;
    return s?.kind === 'evidence' ? s.record : null;
  }

  /* ---------- progress and guidance ---------- */

  progress(): Progress {
    const all = blankTally();
    const groups = new Map<EntryGroup, Tally>();
    const habitats = new Map<HabitatId, Tally>();
    for (const e of this.entries) {
      const level = this.level(e);
      tally(all, level);
      let g = groups.get(e.group);
      if (!g) groups.set(e.group, (g = blankTally()));
      tally(g, level);
      if (e.kind === 'place') continue;
      for (const h of e.habitats) {
        let t = habitats.get(h);
        if (!t) habitats.set(h, (t = blankTally()));
        tally(t, level);
      }
    }
    return {
      ...all,
      groups: GROUPS.filter((g) => groups.has(g.id)).map((g) => ({ ...g, ...groups.get(g.id)! })),
      habitats: HABITATS.filter((h) => habitats.has(h)).map((h) => ({ id: h, label: HABITAT_LABEL[h], ...habitats.get(h)! })),
    };
  }

  /** Where the record of one entry stands and what would deepen it. */
  requirement(e: CatalogueEntry): LevelRequirement {
    const d = this.data.get(e.key);
    if (!d) return { level: 'unknown', next: 'found', progress: 0, advice: [this.hint(e)] };
    const r = RULES[e.kind];
    const next = d.level === 'found' ? 'studied' : d.level === 'studied' ? 'known' : null;
    if (!next) return { level: d.level, next, progress: 1, advice: [] };
    const floor = d.level === 'found' ? 0 : r.studied;
    const progress = Math.max(0, Math.min(0.95, (depthPoints(e, d) - floor) / (r[next] - floor)));
    if (e.kind === 'evidence') {
      const advice = [d.cases.length ? 'Use it to settle another case, or find more of it elsewhere.' : 'Use it to settle a case.'];
      return { level: d.level, next, progress, advice };
    }
    const advice: string[] = [];
    const seasons = (e.seasons.length ? e.seasons : SEASONS).filter((s) => !d.seasons[s]);
    if (seasons.length) advice.push(`Find it in ${either(seasons)}.`);
    if (r.dayPart) {
      const seen = dayPartsSeen(d);
      const parts = (e.active.length ? e.active : DAY_PARTS).filter((p) => !seen.has(p));
      if (parts.length) advice.push(`Look for it ${either(parts.map((p) => PART_LABEL[p]))}.`);
    }
    if (distinct(d.states) < 2) {
      if (e.kind === 'flora') advice.push('Catch it at another stage: in flower, in fruit, changing colour.');
      if (e.kind === 'fauna') advice.push('Watch what else it does, or find its sign.');
    }
    const elsewhere = r.habitat ? e.habitats.filter((h) => !d.habitats[h]) : [];
    if (elsewhere.length) advice.push(`Try another habitat: ${either(elsewhere.slice(0, 2).map(habitatName))}.`);
    if (!advice.length) advice.push('Come back on another day and look again.');
    return { level: d.level, next, progress, advice };
  }

  /** Where and when to look for an entry, without naming it. */
  hint(e: CatalogueEntry, now?: HintContext): string {
    return hintFor(e, now);
  }

  /** Hints for undiscovered entries, those that could be met here and now first. */
  hints(q: HintQuery = {}): Hint[] {
    const part = q.hour === undefined ? undefined : dayPartOf(q.hour);
    const byScore = (a: { score: number; i: number }, b: { score: number; i: number }) => b.score - a.score || a.i - b.i;
    const scored = this.entries
      .filter((e) => this.level(e) === 'unknown' && (!q.group || e.group === q.group))
      .map((e, i) => {
        const living = e.kind === 'flora' || e.kind === 'fauna';
        const here = !q.habitat || e.habitats.includes(q.habitat);
        const season = !q.season || !e.seasons.length || e.seasons.includes(q.season);
        const hour = !part || !e.active.length || e.active.includes(part);
        const score = (here ? 4 : 0) + (season ? 3 : 0) + (hour ? 2 : 0) + (living ? 1 : 0) - e.rarity * 0.4;
        return { e, i, score, now: living && here && season && hour };
      })
      .sort(byScore);
    // Spread the suggestions over plants, animals and different groups before repeating one.
    const taken = new Map<string, number>();
    const again = (what: string) => {
      const n = taken.get(what) ?? 0;
      taken.set(what, n + 1);
      return n;
    };
    for (const s of scored) s.score -= again(s.e.group) * 0.8 + Math.min(2, again(s.e.kind)) * 0.9;
    return scored
      .sort(byScore)
      .slice(0, q.limit ?? 3)
      .map((s) => ({ key: s.e.key, kind: s.e.kind, group: s.e.group, text: this.hint(s.e, { habitat: q.habitat, season: q.season, part }), now: s.now }));
  }

  /** The latest records, newest first. */
  recent(limit = 5): Array<{ entry: CatalogueEntry; data: EntryData }> {
    const when = (d: EntryData) => absoluteHour(d.last.day, d.last.hour);
    return [...this.data]
      .map(([key, data]) => ({ entry: this.byKey.get(key)!, data }))
      .sort((a, b) => when(b.data) - when(a.data))
      .slice(0, limit);
  }

  /* ---------- saving ---------- */

  serialize(): string {
    return JSON.stringify({ version: LOGBOOK_VERSION, entries: { ...this.orphans, ...Object.fromEntries(this.data) } });
  }

  /**
   * Replaces the record with a saved one. Damaged or unknown parts are skipped rather than failing the whole
   * load; returns false, leaving the current record untouched, only when the save is not a logbook at all.
   */
  load(saved: string | object | null | undefined): boolean {
    let raw: unknown = saved;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        return false;
      }
    }
    if (!isObject(raw) || !isObject(raw.entries)) return false;
    const data = new Map<string, EntryData>();
    const orphans: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(raw.entries)) {
      if (!isObject(v)) continue;
      const entry = this.byKey.get(key);
      if (!entry) {
        orphans[key] = v;
        continue;
      }
      const count = finite(v.count, 0);
      if (count <= 0 || data.has(entry.key)) continue;
      const hours = Array.isArray(v.hours) ? v.hours : [];
      const minElevationM = finite(v.minElevationM, 0);
      const d: EntryData = {
        count,
        first: moment(v.first),
        last: moment(v.last ?? v.first),
        seasons: counts(v.seasons, SEASONS),
        habitats: counts(v.habitats, HABITATS),
        hours: Array.from({ length: 24 }, (_, h) => Math.max(0, finite(hours[h], 0))),
        minElevationM,
        maxElevationM: Math.max(minElevationM, finite(v.maxElevationM, minElevationM)),
        states: counts(v.states) as Record<string, number>,
        days: Math.max(1, finite(v.days, 1)),
        sites: (Array.isArray(v.sites) ? v.sites : [])
          .filter((s): s is Record<string, unknown> => isObject(s) && Number.isFinite(s.x) && Number.isFinite(s.z))
          .slice(0, MAX_SITES)
          .map((s) => ({ x: s.x as number, z: s.z as number, n: Math.max(1, finite(s.n, 1)), at: finite(s.at, -Infinity) })),
        cases: Array.isArray(v.cases) ? [...new Set(v.cases.filter((c): c is string => typeof c === 'string'))] : [],
        level: 'found',
      };
      d.level = LEVELS[Math.max(1, LEVELS.indexOf(v.level as EntryLevel), LEVELS.indexOf(levelFor(entry, d)))];
      data.set(entry.key, d);
    }
    this.data = data;
    this.orphans = orphans;
    return true;
  }
}
