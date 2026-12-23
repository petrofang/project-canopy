/**
 * Field trips: Maren's unfinished assignments, most of them small versions of real citizen-science protocols.
 * A trip is taken on, never pressed; its steps are met by what the player records and where they stand still.
 * Nothing runs out and nothing can be failed. Pure logic.
 */
import tripsData from '../data/trips.json';
import type { Season } from '../sim/Types';
import type { EntryGroup } from './Catalogue';
import type { PlaceId } from './Land';
import { dayPartOf } from './Logbook';
import type { Measure } from './Survey';
import { seasonIndex } from '../sim/Seasons';
import type { DayPart, HabitatId, Observation, SubjectKind } from './types';

export interface Programme {
  name: string;
  by: string;
  /** How it is really done. */
  how: string;
  /** How this trip differs. */
  here: string;
  verified: boolean;
  sources: string[];
}

/** When and where a step can be met. Anything left out does not matter. */
export interface Setting {
  seasons?: Season[];
  parts?: DayPart[];
  /** From and to, on the 24-hour clock; may run past midnight. */
  hours?: [number, number];
  places?: PlaceId[];
  habitats?: HabitatId[];
}

export type TripStep = Setting & {
  id: string;
  text: string;
  /** The same in a few words, for the screen while walking. */
  short: string;
  /** What must differ from one time to the next. */
  distinct: 'subject' | 'habitat' | 'season' | 'day' | 'part' | 'place' | 'spot';
  n: number;
  /** A step that must be finished first. */
  after?: string;
} & (
    | { kind: 'record'; kinds?: SubjectKind[]; groups?: EntryGroup[]; ids?: string[]; not?: string[]; follow?: boolean }
    /** Standing still for a while. `apart`: metres between spots. */
    | { kind: 'listen'; seconds: number; apart?: number }
    /** Something done with a tool. `later`: only in a season after the step before it. */
    | { kind: 'act'; act: Measure['act']; ids?: string[]; apart?: number; later?: boolean }
    /** Reaching places on one night with the compass put away throughout. */
    | { kind: 'nightwalk' }
  );

export interface Trip {
  id: string;
  title: string;
  opens: { cases?: number; solved?: string; visited?: PlaceId; revealed?: PlaceId; places?: number; tool?: string };
  maren: string;
  programme: Programme | null;
  steps: TripStep[];
  /** What she wrote of her own attempt, found when the player has made theirs. */
  after: string;
}

export const TRIPS = tripsData.trips as unknown as Trip[];
export const CLOSING_PAGES = tripsData.closing as ReadonlyArray<{ id: string; title: string; text: string }>;

/** What a trip needs to know of the rest of the expedition to be offered. */
export interface TripContext {
  solved: (caseId?: string) => number;
  visited: ReadonlySet<string>;
  revealed: ReadonlySet<string>;
  tools: ReadonlySet<string>;
}

/** Something written down in the course of a trip. */
export interface TripNote {
  key: string;
  day: number;
  hour: number;
  season: Season;
}

interface TripState {
  begun: number;
  done: number | null;
  /** What has counted toward each step. */
  got: Record<string, string[]>;
  /** Day on which each step was finished. */
  at: Record<string, number>;
  notes: TripNote[];
  /** The individual chosen by a `follow` step. */
  choice: { id: string; x: number; z: number } | null;
}

export type TripEvent = { type: 'trip_progress' | 'trip_step'; trip: Trip; step: TripStep; got: number } | { type: 'trip_done'; trip: Trip };

/** Where and when the player is. */
export type Presence = Omit<Observation, 'kind' | 'id'> & { place: PlaceId | null; compassUp?: boolean };

/** Metres the player may shift about and still be standing still. */
const STILL = 2.5;
/** Farther than anyone walks between two calls: a night's sleep elsewhere, or a loaded game. */
const JUMP = 30;
const SAME_TREE = 3;
const NOTES_KEPT = 40;

const within = (hour: number, [from, to]: [number, number]) => (from <= to ? hour >= from && hour < to : hour >= from || hour < to);

/** Metres between a spot kept as "x,z" and a point. */
function apart(spot: string, p: { x: number; z: number }): number {
  const [x, z] = spot.split(',').map(Number);
  return Math.hypot(x - p.x, z - p.z);
}

/** Whether a moment suits a step. Leave the place and habitat out to ask only about the time. */
export function suits(s: Setting, m: { season: Season; hour: number; place?: PlaceId | null; habitat?: HabitatId }): boolean {
  if (s.seasons && !s.seasons.includes(m.season)) return false;
  if (s.parts && !s.parts.includes(dayPartOf(m.hour))) return false;
  if (s.hours && !within(m.hour, s.hours)) return false;
  if (m.place !== undefined && s.places && (!m.place || !s.places.includes(m.place))) return false;
  return m.habitat === undefined || !s.habitats || s.habitats.includes(m.habitat);
}

export class TripBook {
  /** The trip shown on screen while walking. */
  hand: string | null = null;
  private readonly states = new Map<string, TripState>();
  private still = { x: Infinity, z: Infinity, seconds: 0 };
  private night: Set<PlaceId> = new Set();
  private waiting: { step: TripStep; trip: Trip; share: number } | null = null;

  get(id: string): Trip | undefined {
    return TRIPS.find((t) => t.id === id);
  }

  /** Trips the player may know about, in order. */
  offered(c: TripContext): Trip[] {
    return TRIPS.filter(({ id, opens }) => {
      if (this.states.has(id)) return true;
      if (opens.cases && c.solved() < opens.cases) return false;
      if (opens.solved && !c.solved(opens.solved)) return false;
      if (opens.visited && !c.visited.has(opens.visited)) return false;
      if (opens.revealed && !c.revealed.has(opens.revealed)) return false;
      if (opens.tool && !c.tools.has(opens.tool)) return false;
      return !opens.places || c.visited.size >= opens.places;
    });
  }

  status(id: string): 'waiting' | 'under_way' | 'done' {
    const s = this.states.get(id);
    return !s ? 'waiting' : s.done === null ? 'under_way' : 'done';
  }

  get done(): ReadonlySet<string> {
    return new Set([...this.states].flatMap(([id, s]) => (s.done === null ? [] : [id])));
  }

  /** Finished trips with the days they took and what was written down. */
  records(): Array<{ trip: Trip; begun: number; done: number; notes: readonly TripNote[]; choice: TripState['choice'] }> {
    return TRIPS.flatMap((trip) => {
      const s = this.states.get(trip.id);
      return s && s.done !== null ? [{ trip, begun: s.begun, done: s.done, notes: s.notes, choice: s.choice }] : [];
    });
  }

  notes(id: string): readonly TripNote[] {
    return this.states.get(id)?.notes ?? [];
  }

  choice(id: string): TripState['choice'] {
    return this.states.get(id)?.choice ?? null;
  }

  got(tripId: string, stepId: string): readonly string[] {
    return this.states.get(tripId)?.got[stepId] ?? [];
  }

  stepDone(trip: Trip, step: TripStep): boolean {
    return this.got(trip.id, step.id).length >= step.n;
  }

  /** Steps not yet met whose turn has come. */
  remaining(trip: Trip): TripStep[] {
    return trip.steps.filter((s) => !this.stepDone(trip, s) && (!s.after || this.stepDone(trip, trip.steps.find((x) => x.id === s.after)!)));
  }

  /** Takes a trip on, or takes it in hand again. */
  take(id: string, day: number): boolean {
    if (!this.get(id) || this.status(id) === 'done') return false;
    if (!this.states.has(id)) this.states.set(id, { begun: day, done: null, got: {}, at: {}, notes: [], choice: null });
    this.hand = id;
    return true;
  }

  putAway(): void {
    this.hand = null;
  }

  /** Lets the player choose a different tree to follow, starting its year again. */
  chooseAgain(id: string): void {
    const s = this.states.get(id);
    if (!s || s.done !== null) return;
    s.choice = null;
    s.notes = [];
    for (const step of this.get(id)!.steps) if (step.kind === 'record' && step.follow) delete s.got[step.id];
  }

  /** The step the player is standing still for right now, and how long they have stood, 0 – 1. */
  get listening(): { trip: Trip; step: TripStep; share: number } | null {
    return this.waiting;
  }

  private *open(): Generator<[Trip, TripState, TripStep]> {
    for (const [id, s] of this.states) {
      if (s.done !== null) continue;
      const trip = this.get(id)!;
      for (const step of this.remaining(trip)) yield [trip, s, step];
    }
  }

  private add(trip: Trip, s: TripState, step: TripStep, key: string, out: TripEvent[]): void {
    const got = (s.got[step.id] ??= []);
    if (got.includes(key) || got.length >= step.n) return;
    got.push(key);
    if (got.length >= step.n) s.at[step.id] = this.today;
    out.push({ type: got.length >= step.n ? 'trip_step' : 'trip_progress', trip, step, got: got.length });
    if (!trip.steps.every((x) => this.stepDone(trip, x))) return;
    s.done = this.today;
    if (this.hand === trip.id) this.hand = null;
    out.push({ type: 'trip_done', trip });
  }

  private today = 0;

  /** Weighs something just written down. `group` is its heading in the logbook. */
  note(o: Observation, group: EntryGroup, place: PlaceId | null): TripEvent[] {
    const out: TripEvent[] = [];
    this.today = o.day;
    for (const [trip, s, step] of [...this.open()]) {
      // An animal named today may have been seen before the trip was taken on.
      if (step.kind !== 'record' || o.day < s.begun || !suits(step, { ...o, place })) continue;
      if (step.kinds && !step.kinds.includes(o.kind)) continue;
      if (step.not?.includes(o.id)) continue;
      if ((step.groups || step.ids) && !step.groups?.includes(group) && !step.ids?.includes(o.id)) continue;
      if (step.follow) {
        s.choice ??= { id: o.id, x: o.x, z: o.z };
        if (o.id !== s.choice.id || Math.hypot(o.x - s.choice.x, o.z - s.choice.z) > SAME_TREE) continue;
      }
      const key = `${o.kind}:${o.id}`;
      const seen = s.notes.some((n) => n.key === key && (!step.follow || n.season === o.season));
      if (!seen && s.notes.length < NOTES_KEPT) s.notes.push({ key, day: o.day, hour: o.hour, season: o.season });
      const by = { subject: key, habitat: o.habitat, season: o.season, day: String(o.day), part: dayPartOf(o.hour), place, spot: null }[step.distinct];
      if (by) this.add(trip, s, step, by, out);
    }
    return out;
  }

  /** Weighs something done with a tool. */
  act(m: Measure, place: PlaceId | null): TripEvent[] {
    const out: TripEvent[] = [];
    this.today = m.day;
    for (const [trip, s, step] of [...this.open()]) {
      if (step.kind !== 'act' || step.act !== m.act || !suits(step, { ...m, place }) || (step.ids && !step.ids.includes(m.id ?? ''))) continue;
      if (step.later && step.after && seasonIndex(m.day) <= seasonIndex(s.at[step.after] ?? s.begun)) continue;
      const got = s.got[step.id] ?? [];
      if (step.distinct === 'spot' && got.some((g) => apart(g, m) < (step.apart ?? 0))) continue;
      const spot = `${Math.round(m.x)},${Math.round(m.z)}`;
      const key = { subject: m.id ?? null, habitat: m.habitat, season: m.season, day: String(m.day), part: dayPartOf(m.hour), place, spot }[step.distinct];
      if (key) this.add(trip, s, step, key, out);
    }
    return out;
  }

  /** Call about once a second with where the player is. */
  pass(dt: number, p: Presence): TripEvent[] {
    const out: TripEvent[] = [];
    this.today = p.day;
    const moved = Math.hypot(p.x - this.still.x, p.z - this.still.z);
    if (moved > STILL) this.still = { x: p.x, z: p.z, seconds: 0 };
    else this.still.seconds += dt;
    if (p.compassUp || moved > JUMP || dayPartOf(p.hour) !== 'night') this.night.clear();
    else if (p.place) this.night.add(p.place);

    this.waiting = null;
    for (const [trip, s, step] of [...this.open()]) {
      if (step.kind === 'nightwalk') {
        // Both ends of the walk belong to one night, so they count together or not at all.
        if (this.night.size >= step.n) for (const id of this.night) this.add(trip, s, step, id, out);
        continue;
      }
      if (step.kind !== 'listen' || !suits(step, p)) continue;
      const got = s.got[step.id] ?? [];
      const spot = `${Math.round(p.x)},${Math.round(p.z)}`;
      const key = { subject: null, habitat: p.habitat, season: p.season, day: String(p.day), part: dayPartOf(p.hour), place: p.place, spot }[step.distinct];
      if (!key || got.includes(key)) continue;
      if (step.distinct === 'spot' && got.some((g) => apart(g, p) < (step.apart ?? 0))) continue;
      const share = Math.min(1, this.still.seconds / step.seconds);
      if (share >= 1) this.add(trip, s, step, key, out);
      else if (this.still.seconds >= 2 && (!this.waiting || trip.id === this.hand)) this.waiting = { trip, step, share };
    }
    return out;
  }

  serialize(): object {
    return { hand: this.hand, trips: Object.fromEntries(this.states) };
  }

  /** Restores a save, skipping whatever is damaged or no longer exists. */
  load(raw: unknown): void {
    this.states.clear();
    this.hand = null;
    this.waiting = null;
    this.still = { x: Infinity, z: Infinity, seconds: 0 };
    this.night.clear();
    const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
    const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    if (!object(raw) || !object(raw.trips)) return;
    for (const [id, v] of Object.entries(raw.trips)) {
      const trip = this.get(id);
      if (!trip || !object(v)) continue;
      const got: Record<string, string[]> = {};
      if (object(v.got)) {
        for (const step of trip.steps) {
          const list = v.got[step.id];
          if (Array.isArray(list)) got[step.id] = [...new Set(list.filter((k): k is string => typeof k === 'string'))].slice(0, step.n);
        }
      }
      const c = v.choice;
      const s: TripState = {
        begun: number(v.begun) ? v.begun : 0,
        done: number(v.done) ? v.done : null,
        got,
        at: object(v.at) ? (Object.fromEntries(Object.entries(v.at).filter(([, d]) => number(d))) as Record<string, number>) : {},
        notes: (Array.isArray(v.notes) ? v.notes : []).filter((n): n is TripNote => object(n) && typeof n.key === 'string' && number(n.day) && number(n.hour) && typeof n.season === 'string').slice(0, NOTES_KEPT),
        choice: object(c) && typeof c.id === 'string' && number(c.x) && number(c.z) ? { id: c.id, x: c.x, z: c.z } : null,
      };
      this.states.set(id, s);
      if (s.done === null && trip.steps.every((x) => this.stepDone(trip, x))) s.done = s.begun;
    }
    if (typeof raw.hand === 'string' && this.status(raw.hand) === 'under_way') this.hand = raw.hand;
  }
}
