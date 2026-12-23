/**
 * Site surveys: the few things worth doing at each place with the tools in hand. Some are simply looking, and
 * count when the clue is in the logbook. Others are measurements, and what is measured becomes evidence of its own,
 * to be pinned beside the rest. Pure logic.
 */
import type { CaseRecord } from './CaseFile';
import type { FieldTool } from './Field';
import { turn } from './Bearing';
import { quarter } from './Insight';
import type { Land, PlaceId } from './Land';
import { suits } from './Trips';
import type { HabitatId, Means, Observation } from './types';
import type { Season } from '../sim/Types';

/**
 * Something done with a tool. Other systems report theirs through `Expedition.measure`.
 * `net` value: degrees C. `corer`: pH. `bore`: the year the core begins. `girth`: cm. `height`: m. `slope`: degrees.
 * `ruler`: cm. `bearing`: degrees true. `look`: something studied, `value` metres away. `camera`: a photograph taken.
 * `print`: a track measured. `plant`, `riffle`: work done.
 */
export type Act = 'net' | 'corer' | 'bore' | 'girth' | 'height' | 'slope' | 'ruler' | 'bearing' | 'look' | 'camera' | 'print' | 'plant' | 'riffle' | 'listen';

export type Measure = Omit<Observation, 'kind' | 'id' | 'state'> & {
  act: Act;
  value?: number;
  /** What was measured: a species or evidence id. */
  id?: string;
};

export interface SurveyTask {
  id: string;
  text: string;
  tool?: FieldTool;
  /** Met when this clue is in the logbook from here. */
  clue?: string;
  /** Met by a measurement; `core` by reading the case's tree core. */
  act?: Act | 'core';
  /** `alike`: what it means instead when a paired reading comes out much the same as its fellow. */
  finding?: { name: string; means: string; alike?: string };
  /** Ideas it argues for, and ideas it cannot be squared with. */
  for?: string[];
  against?: string[];
  /** Different trees, stones or readings wanted. Default 1. */
  n?: number;
  ids?: string[];
  habitats?: HabitatId[];
  seasons?: Season[];
  hours?: [number, number];
  /** Another place than the case's own. */
  at?: PlaceId;
  /** Metres beyond the edge of the place that still count. */
  margin?: number;
  seconds?: number;
  /** For `listen` with more than one stop: metres between them. */
  apart?: number;
  /** Bearings the wind must be out of, clockwise from the first to the second, with some strength in it. */
  wind?: [number, number];
  /** Another reading of this survey that it only means something beside, taken within {@link PAIR_DAYS}. */
  with?: string;
  /** True bearing it should come to, and by how much it may miss. Either way along the line will do. */
  aim?: number;
  within?: number;
  /** Least value, and nearest and farthest distance (m), that tell anything. */
  min?: number;
  near?: number;
  far?: number;
  /** What it must be seen through. */
  means?: Means;
}

export interface SurveyCase extends CaseRecord {
  survey?: SurveyTask[];
}

/** One reading: its value and where it was taken. */
interface Reading {
  v: number | null;
  x: number;
  z: number;
  id?: string;
  day?: number;
}

/** Days within which two readings of water can fairly be set side by side. */
export const PAIR_DAYS = 2;
/** Said of a pair whose first reading was taken too long before the second. */
export const AGAIN = 'The other reading is too old to set beside it now. Take that one again as well.';
/** How much warmer (°C) open water must read than shaded before the two say anything about shade. */
const TOLD_APART = 1.5;
/** Least wind (m/s) worth the name. */
const BLOWING = 2.5;

const PREFIX = 'survey:';
export const findingId = (caseId: string, taskId: string): string => `${PREFIX}${caseId}.${taskId}`;
export const isFinding = (id: string): boolean => id.startsWith(PREFIX);

const MARGIN = 40;
/** Two readings closer than this (m) are the same tree. */
const SAME_SPOT = 2;
const STILL = 2.5;

/**
 * Makes the surveys part of the cases: measurements join the clues and bear on the ideas, and `key` tasks must be
 * done before an answer is offered.
 */
export function withSurveys<T extends SurveyCase>(cases: readonly T[]): T[] {
  return cases.map((c) => {
    if (!c.survey) return c;
    const { survey } = c;
    const findings = survey.filter((t) => t.finding);
    const id = (t: SurveyTask) => findingId(c.id, t.id);
    const key = (c.key ?? []).map((k) => {
      const t = survey.find((x) => x.id === k)!;
      return t.act === 'core' ? 'core' : (t.clue ?? id(t));
    });
    const keyed = findings.filter((t) => c.key?.includes(t.id)).length;
    return {
      ...c,
      key,
      clues: [...c.clues, ...findings.map(id)],
      enough: (c.enough ?? Math.ceil(c.clues.length * 0.6)) + keyed,
      hypotheses: c.hypotheses.map((h) => ({
        ...h,
        supportedBy: h.supportedBy || findings.some((t) => t.for?.includes(h.id)) ? [...(h.supportedBy ?? []), ...findings.filter((t) => t.for?.includes(h.id)).map(id)] : h.supportedBy,
        contradictedBy: [...h.contradictedBy, ...findings.filter((t) => t.against?.includes(h.id)).map(id)],
      })),
    };
  });
}

export interface SurveyEvent {
  type: 'survey';
  caseId: string;
  task: SurveyTask;
  /** Whether that was the last reading it wanted. */
  done: boolean;
  /** The finding, in words, once done. */
  finding: string | null;
}

/** Whether the wind is what a task waits for: out of the right quarter, with some strength in it. */
export function windSuits(t: SurveyTask, wind: { from: number; ms: number }): boolean {
  return !t.wind || (wind.ms >= BLOWING && (wind.from - t.wind[0] + 360) % 360 <= (t.wind[1] - t.wind[0] + 360) % 360);
}

export class SurveyBook {
  private readonly readings = new Map<string, Reading[]>();
  private readonly cases: readonly SurveyCase[];
  private readonly land: Pick<Land, 'places'>;
  private still = { x: Infinity, z: Infinity, seconds: 0 };

  constructor(cases: readonly SurveyCase[], land: Pick<Land, 'places'>) {
    this.cases = cases;
    this.land = land;
  }

  private *tasks(): Generator<[SurveyCase, SurveyTask, string]> {
    for (const c of this.cases) for (const t of c.survey ?? []) if (t.act && t.act !== 'core') yield [c, t, findingId(c.id, t.id)];
  }

  private task(id: string): SurveyTask | undefined {
    for (const [, t, key] of this.tasks()) if (key === id) return t;
    return undefined;
  }

  /** Readings taken toward a task so far. */
  count(caseId: string, taskId: string): number {
    return this.readings.get(findingId(caseId, taskId))?.length ?? 0;
  }

  has(id: string): boolean {
    const t = this.task(id);
    return !!t && (this.readings.get(id)?.length ?? 0) >= (t.n ?? 1) && this.paired(id, t);
  }

  /** Whether a reading was taken close enough in time to the one it is to be compared with. */
  private paired(id: string, t: SurveyTask): boolean {
    if (!t.with) return true;
    const [mine, other] = [this.readings.get(id)?.[0], this.readings.get(id.replace(/\.[^.]+$/, `.${t.with}`))?.[0]];
    // Readings from before days were kept are let stand.
    return !!mine && !!other && (mine.day === undefined || other.day === undefined || Math.abs(mine.day - other.day) <= PAIR_DAYS);
  }

  /** Whether another reading still waits for this one to be taken again beside it. */
  private awaited(c: SurveyCase, t: SurveyTask): boolean {
    return !!c.survey?.some((o) => o.with === t.id && !!this.readings.get(findingId(c.id, o.id))?.length && !this.has(findingId(c.id, o.id)));
  }

  /** A finding in words, with the player's own figures in it. */
  name(id: string): string {
    const t = this.task(id);
    if (!t?.finding) return 'Something measured';
    const values = (this.readings.get(id) ?? []).flatMap((r) => (r.v === null ? [] : [r.v]));
    const write = (v: number | undefined): string => {
      if (v === undefined) return '…';
      if (t.act === 'bearing') return quarter(t.aim ?? v);
      if (t.act === 'net' || t.act === 'corer') return v.toFixed(1);
      return t.act === 'height' && v < 5 ? v.toFixed(1) : String(Math.round(v));
    };
    const sorted = [...values].sort((a, b) => a - b);
    const said = t.finding.name.replace(/\{(\w+)\}/g, (_, k: string) => write(k === 'v' ? values[0] : k === 'a' || k === 'min' ? sorted[0] : k === 'b' || k === 'max' ? sorted[sorted.length - 1] : undefined));
    // Two readings that came out the same are said once.
    return said.replace(/\bin (\d+) and \1\b/, 'about $1');
  }

  means(id: string): string {
    const t = this.task(id);
    if (t?.with && t.finding?.alike) {
      const v = [id, id.replace(/\.[^.]+$/, `.${t.with}`)].map((k) => this.readings.get(k)?.[0]?.v);
      if (v[0] != null && v[1] != null && v[1] - v[0] < TOLD_APART) return t.finding.alike;
    }
    return t?.finding?.means ?? '';
  }

  private fits(c: SurveyCase, t: SurveyTask, m: Pick<Measure, 'x' | 'z' | 'habitat' | 'season' | 'hour'>): boolean {
    const p = this.land.places.find((q) => q.id === (t.at ?? c.place));
    if (!p || Math.hypot(p.x - m.x, p.z - m.z) > p.radius + (t.margin ?? MARGIN)) return false;
    return suits({ seasons: t.seasons, hours: t.hours, habitats: t.habitats }, m);
  }

  /** Weighs a measurement against every survey it could belong to. */
  measure(m: Measure): SurveyEvent[] {
    const out: SurveyEvent[] = [];
    for (const [c, t, key] of this.tasks()) {
      if (t.act !== m.act || (this.has(key) && !this.awaited(c, t)) || !this.fits(c, t, m)) continue;
      if (t.ids && !t.ids.includes(m.id ?? '')) continue;
      if (t.min !== undefined && (m.value ?? 0) < t.min) continue;
      if (t.means && t.means !== m.means) continue;
      const d = m.distanceM ?? 0;
      if ((t.near !== undefined && d > t.near) || (t.far !== undefined && d < t.far)) continue;
      if (t.aim !== undefined) {
        const off = Math.abs(turn(t.aim, m.value ?? NaN));
        if (!(Math.min(off, 180 - off) <= (t.within ?? 30))) continue;
      }
      const again = !!t.with || this.awaited(c, t);
      const list = again ? [] : (this.readings.get(key) ?? []);
      // Looking at two things means two different things; measuring two trees means two different trees.
      if (list.some((r) => (t.act === 'look' && (t.n ?? 1) > 1 ? r.id === m.id : Math.hypot(r.x - m.x, r.z - m.z) < SAME_SPOT))) continue;
      list.push({ v: m.value ?? null, x: m.x, z: m.z, id: m.id, day: m.day });
      this.readings.set(key, list);
      const done = this.has(key);
      out.push({ type: 'survey', caseId: c.id, task: t, done, finding: done ? this.name(key) : null });
      // Taking one of a pair again can complete the other.
      const other = c.survey?.find((o) => o.with === t.id);
      if (again && other && this.has(findingId(c.id, other.id))) out.push({ type: 'survey', caseId: c.id, task: other, done: true, finding: this.name(findingId(c.id, other.id)) });
    }
    return out;
  }

  /**
   * Call about once a second. Standing still where a survey asks for it counts as listening.
   * @param ready whether the player has thought of doing this task yet
   */
  pass(dt: number, m: Omit<Measure, 'act'>, tools: ReadonlySet<string>, wind?: { from: number; ms: number }, ready: (caseId: string, taskId: string) => boolean = () => true): SurveyEvent[] {
    if (Math.hypot(m.x - this.still.x, m.z - this.still.z) > STILL) this.still = { x: m.x, z: m.z, seconds: 0 };
    else this.still.seconds += dt;
    const out: SurveyEvent[] = [];
    for (const [c, t, key] of this.tasks()) {
      if (t.act !== 'listen' || this.has(key) || (t.tool && !tools.has(t.tool)) || this.still.seconds < (t.seconds ?? 10) || !this.fits(c, t, m) || !ready(c.id, t.id)) continue;
      if (wind && !windSuits(t, wind)) continue;
      const list = this.readings.get(key) ?? [];
      if (list.some((r) => Math.hypot(r.x - m.x, r.z - m.z) < (t.apart ?? 0))) continue;
      this.readings.set(key, [...list, { v: null, x: m.x, z: m.z, day: m.day }]);
      const done = this.has(key);
      out.push({ type: 'survey', caseId: c.id, task: t, done, finding: done ? this.name(key) : null });
    }
    return out;
  }

  serialize(): object {
    return Object.fromEntries(this.readings);
  }

  load(raw: unknown): void {
    this.readings.clear();
    this.still = { x: Infinity, z: Infinity, seconds: 0 };
    if (typeof raw !== 'object' || raw === null) return;
    for (const [, , key] of this.tasks()) {
      const list = (raw as Record<string, unknown>)[key];
      if (!Array.isArray(list)) continue;
      const good = list.filter((r): r is Reading => typeof r === 'object' && r !== null && Number.isFinite((r as Reading).x) && Number.isFinite((r as Reading).z));
      if (good.length) this.readings.set(key, good.map((r) => ({ v: Number.isFinite(r.v) ? r.v : null, x: r.x, z: r.z, id: typeof r.id === 'string' ? r.id : undefined, ...(Number.isFinite(r.day) ? { day: r.day } : {}) })));
    }
  }
}
