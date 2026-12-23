/**
 * Field crafts: what a person who has paid attention can do that a newcomer cannot. Each step is earned by varied,
 * demonstrated understanding (never by repetition) and gives one real ability. Pure logic; ask `has(ability)`.
 */
import craftsData from '../data/crafts.json';
import type { CaseBook } from './CaseFile';
import type { CatalogueEntry, EntryGroup } from './Catalogue';
import { LEVELS, dayPartOf, type EntryData, type EntryLevel, type Logbook } from './Logbook';

export type CraftId = 'woods' | 'plants' | 'birds' | 'mammals' | 'waters' | 'sky' | 'way';

export type AbilityId =
  | 'tree_at_a_distance' | 'tree_age' | 'tree_origin' | 'stand_reading'
  | 'odd_one_out' | 'soil_by_plants' | 'flowering_time' | 'ground_for_trees'
  | 'bird_by_shape' | 'bird_by_voice' | 'bird_alarm' | 'bird_calendar'
  | 'animal_mood' | 'soft_step' | 'animal_hours' | 'track_name' | 'track_age'
  | 'water_glance' | 'water_tenants' | 'ghost_pool' | 'water_upstream'
  | 'light_left' | 'moon_clock' | 'star_hour' | 'weather_tomorrow'
  | 'distance_by_eye' | 'map_in_the_head' | 'sun_and_star_north' | 'way_home';

/** One thing that shows understanding. `n` is how many are wanted. */
export type Need = { text: string; n: number } & (
  | { kind: 'found'; groups?: EntryGroup[]; ids?: string[]; level?: EntryLevel }
  /** Different habitats, seasons or times of day over the whole group. */
  | { kind: 'spread'; groups: EntryGroup[]; over: Circumstance }
  /** Subjects each met under at least `times` different circumstances. */
  | { kind: 'varied'; groups: EntryGroup[]; over: Circumstance; times: number }
  /** With `states`, subjects seen in any of them; with `ids`, different states of those subjects. */
  | { kind: 'states'; groups?: EntryGroup[]; ids?: string[]; states?: string[] }
  | { kind: 'case' | 'trip'; ids?: string[] }
  | { kind: 'skill'; ids: string[] }
  | { kind: 'core' | 'place' }
  /** Counts handed in by other systems through {@link Crafts.mark}. */
  | { kind: 'mark'; id: string }
) | { kind: 'any'; text: string; of: Need[]; n?: undefined };

type Circumstance = 'habitats' | 'seasons' | 'parts';

export interface CraftStep {
  /** The ability it gives. */
  id: AbilityId;
  title: string;
  /** What the player can now do. */
  gives: string;
  /** How people who are good at it do it. */
  how: string;
  needs: Need[];
  /** A system that must exist before this step is offered. Remove it from crafts.json once it does. */
  awaits?: string;
}

export interface Craft {
  id: CraftId;
  name: string;
  about: string;
  steps: CraftStep[];
}

export interface NeedState {
  text: string;
  have: number;
  want: number;
  met: boolean;
}

/** What the crafts are judged from. */
export interface Learning {
  logbook: Logbook;
  cases: CaseBook;
  visited: ReadonlySet<string>;
  /** Ids of finished field trips. */
  trips: ReadonlySet<string>;
}

const ALL = craftsData.crafts as unknown as Craft[];
/** Every craft with the steps that can be earned in this version of the game. */
export const CRAFTS: readonly Craft[] = ALL.map((c) => ({ ...c, steps: c.steps.filter((s) => !s.awaits) }));
export const STEP_COUNT = CRAFTS.reduce((n, c) => n + c.steps.length, 0);
/** Steps written but waiting for another system, by what they wait for. */
export const AWAITING: ReadonlyArray<{ ability: AbilityId; system: string }> = ALL.flatMap((c) => c.steps.flatMap((s) => (s.awaits ? [{ ability: s.id, system: s.awaits }] : [])));

const keys = (r: Partial<Record<string, number>>) => Object.keys(r).filter((k) => r[k]);

function circumstances(d: EntryData, over: Circumstance): string[] {
  if (over === 'habitats') return keys(d.habitats);
  if (over === 'seasons') return keys(d.seasons);
  return [...new Set(d.hours.flatMap((n, h) => (n ? [dayPartOf(h + 0.5)] : [])))];
}

export class Crafts {
  private readonly earned = new Set<AbilityId>();
  private readonly marks = new Map<string, Set<string>>();
  private readonly skills = new Set<string>();
  private readonly learning: Learning;

  constructor(learning: Learning) {
    this.learning = learning;
  }

  /** Whether the player has this ability. */
  has(ability: AbilityId): boolean {
    return this.earned.has(ability);
  }

  get stepsEarned(): number {
    return this.earned.size;
  }

  /** Steps earned in one craft. */
  level(id: CraftId): number {
    return CRAFTS.find((c) => c.id === id)!.steps.filter((s) => this.earned.has(s.id)).length;
  }

  /** The step being worked toward, or null when the craft is complete. */
  next(id: CraftId): CraftStep | null {
    return CRAFTS.find((c) => c.id === id)!.steps.find((s) => !this.earned.has(s.id)) ?? null;
  }

  /**
   * Notes something another system has seen the player do: `mark('track', 'moose')` when a track is rightly named,
   * `mark('weather', 'fog')`. Each different key counts once.
   */
  mark(id: string, key: string): void {
    let set = this.marks.get(id);
    if (!set) this.marks.set(id, (set = new Set()));
    if (set.size < 40) set.add(key);
  }

  /** Notes a wayfinding lesson or feat: `lesson:polaris`, `feat:stars`. */
  learn(skill: string): void {
    this.skills.add(skill);
  }

  /** How far each need of a step has been met. */
  needs(step: CraftStep): NeedState[] {
    return step.needs.map((n) => this.judge(n));
  }

  private judge(n: Need): NeedState {
    if (n.kind === 'any') {
      const all = n.of.map((o) => this.judge(o));
      const met = all.some((s) => s.met);
      return { text: n.text, have: met ? 1 : 0, want: 1, met };
    }
    const have = Math.min(n.n, this.count(n));
    return { text: n.text, have, want: n.n, met: have >= n.n };
  }

  private subjects(n: { groups?: EntryGroup[]; ids?: string[] }): Array<[CatalogueEntry, EntryData]> {
    const { logbook } = this.learning;
    const entries = n.ids ? n.ids.flatMap((id) => logbook.entry(id) ?? []) : logbook.entries.filter((e) => n.groups!.includes(e.group));
    return entries.flatMap((e): Array<[CatalogueEntry, EntryData]> => {
      const d = logbook.dataFor(e);
      return d ? [[e, d]] : [];
    });
  }

  private count(n: Exclude<Need, { kind: 'any' }>): number {
    const { cases, trips, visited } = this.learning;
    const among = (ids: readonly string[] | undefined, id: string) => !ids || ids.includes(id);
    switch (n.kind) {
      case 'found': {
        const least = LEVELS.indexOf(n.level ?? 'found');
        return this.subjects(n).filter(([, d]) => LEVELS.indexOf(d.level) >= least).length;
      }
      case 'spread':
        return new Set(this.subjects(n).flatMap(([, d]) => circumstances(d, n.over))).size;
      case 'varied':
        return this.subjects(n).filter(([, d]) => circumstances(d, n.over).length >= n.times).length;
      case 'states':
        return n.states ? this.subjects(n).filter(([, d]) => n.states!.some((s) => d.states[s])).length : new Set(this.subjects(n).flatMap(([, d]) => keys(d.states))).size;
      case 'case':
        return cases.cases.filter((c) => among(n.ids, c.id) && cases.state(c.id).solved).length;
      case 'core':
        return cases.cases.filter((c) => cases.state(c.id).coreRead).length;
      case 'trip':
        return [...trips].filter((id) => among(n.ids, id)).length;
      case 'skill':
        return n.ids.filter((id) => this.skills.has(id)).length;
      case 'place':
        return visited.size;
      case 'mark':
        return this.marks.get(n.id)?.size ?? 0;
    }
  }

  /** Grants every step whose needs are now met, in order within each craft, and returns the new ones. */
  review(): Array<{ craft: Craft; step: CraftStep }> {
    const out: Array<{ craft: Craft; step: CraftStep }> = [];
    for (const craft of CRAFTS) {
      for (const step of craft.steps) {
        if (this.earned.has(step.id)) continue;
        if (!this.needs(step).every((s) => s.met)) break;
        this.earned.add(step.id);
        out.push({ craft, step });
      }
    }
    return out;
  }

  serialize(): object {
    return { earned: [...this.earned], skills: [...this.skills], marks: Object.fromEntries([...this.marks].map(([k, v]) => [k, [...v]])) };
  }

  /** Restores a save. Abilities once earned are kept even if the rules have changed; damaged parts are skipped. */
  load(raw: unknown): void {
    this.earned.clear();
    this.skills.clear();
    this.marks.clear();
    const o = (typeof raw === 'object' && raw !== null ? raw : {}) as { earned?: unknown; skills?: unknown; marks?: unknown };
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
    const known = new Set<string>(CRAFTS.flatMap((c) => c.steps.map((s) => s.id)));
    for (const id of strings(o.earned)) if (known.has(id)) this.earned.add(id as AbilityId);
    for (const id of strings(o.skills)) this.skills.add(id);
    if (typeof o.marks === 'object' && o.marks !== null) for (const [k, v] of Object.entries(o.marks)) for (const key of strings(v)) this.mark(k, key);
  }
}
