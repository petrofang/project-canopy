/**
 * The great moments of the year: when each comes, what weather it waits for, the signs that give it away and
 * the memory it leaves. Nothing here draws or announces anything. Pure logic, fixed by its inputs.
 *
 * Days are whole game days, 0 – 59 from the first of spring, turning over at dawn; the small hours belong to the
 * day before. Each stands for about six real ones, so a window of four days is most of a month.
 */
import data from '../data/wonders.json';
import { YEAR_LENGTH, seasonOf } from '../sim/Seasons';
import type { Season } from '../sim/Types';
import { calendarDate } from '../sky/Astronomy';
import { rnd } from './noise';
import type { PlaceId } from './Land';
import type { WeatherNow } from './types';

export type WonderId =
  | 'big_night' | 'sky_dance' | 'nine_days' | 'spinner_fall' | 'luna_moths' | 'firefly_field' | 'perseids' | 'hawk_kettle'
  | 'moose_rut' | 'fog_sea' | 'painted_hills' | 'leaf_fall' | 'night_geese' | 'geminids' | 'ice_song' | 'snow_fleas';

/** Weather a moment will put up with. Everything given must hold. */
export interface Need {
  rainMin?: number;
  rainMax?: number;
  /** Rain has fallen within this many hours. */
  rainWithinHours?: number;
  tempMin?: number;
  tempMax?: number;
  windMin?: number;
  windMax?: number;
  /** Bearings the wind may blow from, clockwise from the first to the second. */
  windFrom?: number[];
  /** Fog lying in the valley may count as clear: the sky above it is. */
  clearSky?: boolean;
  /** 0 – 1 fog on the valley floor. */
  fogMin?: number;
  /** 0 – 1 light on the ground from the moon. */
  moonMin?: number;
  /** The sun is down, but not long down. */
  twilight?: boolean;
}

export interface WonderRecord {
  id: WonderId;
  name: string;
  /** First and last day on which it can happen. */
  window: number[];
  /** Days at the end of the window on which, if it has not come yet, `enough` will do. */
  grace: number;
  /** A place in Land.ts, the field station, or null where the whole valley will do. */
  place: PlaceId | 'station' | null;
  /** Metres from the place within which it is worth drawing. */
  range: number;
  /** Where to stand to see it, for the tour: metres back from the focus, and how far above it to look. */
  view: { back: number; lift: number };
  /** Hours after sunrise, sunset or midnight. */
  hours: { at: 'sunrise' | 'sunset' | 'clock'; from: number; to: number };
  /** It happens when any one of these is met. */
  when: Need[];
  enough: Need[];
  /** The weather it would choose, for the weather system to grant; null when almost anything will do. */
  wish: Need | null;
  /** 0 – 1 health of the brook without which it cannot happen at all. */
  healthMin?: number;
  /** Days for which it leaves something behind. */
  after: number;
  witness: { seconds: number; within: number; meteors?: number };
  /** How much slower the day runs for someone watching. */
  linger: number;
  /** What Maren Thorne wrote in her almanac. */
  maren: string;
  signs: string[];
  /** Read once it is over: what that was. */
  passage: string;
  aftermath: string | null;
  /** Catalogue ids of those taking part. */
  subjects: string[];
  verified: boolean;
  /** Statements the cited pages do not cover. */
  unchecked: string[];
  sources: string[];
}

export const WONDERS = data.wonders as unknown as readonly WonderRecord[];
export const wonder = (id: WonderId): WonderRecord => WONDERS.find((w) => w.id === id)!;

/** The moment, as the valley is now. */
export interface WonderMoment {
  /** Whole days since the first of spring of the first year; it runs on past a year. */
  day: number;
  hour: number;
  sunrise: number;
  sunset: number;
  weather: WeatherNow;
  moonlight: number;
  /** 0 – 1 */
  health: number;
}

export interface WonderMemory {
  id: WonderId;
  day: number;
  hour: number;
  season: Season;
  x: number;
  z: number;
  weather: Pick<WeatherNow, 'sky' | 'tempC' | 'windMs' | 'windFrom'>;
}

/** Hours over which a moment gathers and fades. */
const EASE = 0.12;
const FAIR: ReadonlyArray<WeatherNow['sky']> = ['clear', 'fair'];
const NEVER = -Infinity;
const SAVE_VERSION = 1;

const yearOf = (day: number): number => Math.floor(day / YEAR_LENGTH);
const dayOfYear = (day: number): number => day - yearOf(day) * YEAR_LENGTH;
/** Hours since the first dawn. */
const absoluteHour = (day: number, hour: number): number => day * 24 + ((hour - 6 + 24) % 24);

/** Hours of the day on which a moment falls; the end may pass 24 and run into the small hours. */
export function hoursOn(w: WonderRecord, m: Pick<WonderMoment, 'sunrise' | 'sunset'>): [number, number] {
  const base = w.hours.at === 'clock' ? 0 : m[w.hours.at];
  return [base + w.hours.from, base + w.hours.to];
}

/** 0 – 1: how far into its hours a moment is, easing in and out. */
export function hourly(w: WonderRecord, m: Pick<WonderMoment, 'hour' | 'sunrise' | 'sunset'>): number {
  const [from, to] = hoursOn(w, m);
  const hour = m.hour < from - 1e-9 && m.hour + 24 <= to ? m.hour + 24 : m.hour;
  if (hour < from || hour > to) return 0;
  return Math.min(1, (hour - from) / EASE, (to - hour) / EASE);
}

const bearingWithin = (b: number, from: number, to: number): boolean => ((((b - from) % 360) + 360) % 360) <= ((((to - from) % 360) + 360) % 360);

/** @param dryHours hours since it last rained */
export function suits(n: Need, m: WonderMoment, dryHours: number): boolean {
  const { weather: w } = m;
  const wet = Math.max(w.rain, w.snowfall);
  if (n.rainMin !== undefined && w.rain < n.rainMin) return false;
  if (n.rainMax !== undefined && wet > n.rainMax) return false;
  if (n.rainWithinHours !== undefined && dryHours > n.rainWithinHours) return false;
  if (n.tempMin !== undefined && w.tempC < n.tempMin) return false;
  if (n.tempMax !== undefined && w.tempC > n.tempMax) return false;
  if (n.windMin !== undefined && w.windMs < n.windMin) return false;
  if (n.windMax !== undefined && w.windMs > n.windMax) return false;
  if (n.windFrom && !bearingWithin(w.windFrom, n.windFrom[0], n.windFrom[1])) return false;
  if (n.fogMin !== undefined && w.fog < n.fogMin) return false;
  if (n.clearSky && !FAIR.includes(w.sky) && !(n.fogMin !== undefined && w.sky === 'fog')) return false;
  if (n.moonMin !== undefined && m.moonlight < n.moonMin) return false;
  if (n.twilight && !(m.hour > m.sunset && m.hour < m.sunset + 1.3)) return false;
  return true;
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const SKIES: Record<WeatherNow['sky'], string> = { clear: 'Clear', fair: 'Fair', overcast: 'Overcast', fog: 'Fog', rain: 'Rain', thunderstorm: 'Thunderstorm', snow: 'Snow', freezing_rain: 'Freezing rain' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

/** "12 April, second year, 20:40. Rain, 9 °C, light wind from the south." */
export function conditionsLine(m: WonderMemory): string {
  const { month, day } = calendarDate(m.day);
  const year = yearOf(m.day);
  const minutes = Math.floor(m.hour * 6) * 10;
  const clock = `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const { sky, tempC, windMs, windFrom } = m.weather;
  const wind = windMs < 0.8 ? 'no wind' : `${windMs < 3.5 ? 'light wind' : windMs < 8 ? 'a steady wind' : 'a strong wind'} from the ${COMPASS[Math.round(windFrom / 45) % 8]}`;
  return `${day} ${MONTHS[month - 1]}, ${ORDINALS[year] ?? `${year + 1}th`} year, ${clock}. ${SKIES[sky]}, ${Math.round(tempC)} °C, ${wind}.`;
}

export interface WonderWish {
  id: WonderId;
  /** The day it asks for, and hours that may run past midnight. */
  day: number;
  hours: [number, number];
  weather: Need;
}

/**
 * Keeps the year's appointments. Feed it the moment often; ask it what is happening. It remembers what has been
 * and what the player has seen, and nothing else, so the same year always unfolds the same way.
 */
export class Almanac {
  /** Everything witnessed, oldest first. */
  readonly memories: WonderMemory[] = [];
  /** The player has just seen something through. `first` is false in later years. */
  onWitness: ((memory: WonderMemory, record: WonderRecord, first: boolean) => void) | null = null;

  private readonly records: readonly WonderRecord[];
  private readonly last = new Map<WonderId, number>();
  /** Seconds of attention given to each since it began. */
  private readonly attention = new Map<WonderId, number>();
  private readonly shownLines = new Set<string>();
  private rainedAt = NEVER;

  constructor(records: readonly WonderRecord[] = WONDERS) {
    this.records = records;
  }

  /** Whether a moment could still come this year on a given day, and whether it is running out of days. */
  private season(w: WonderRecord, day: number): 'closed' | 'open' | 'late' {
    const d = dayOfYear(day);
    if (d < w.window[0] || d > w.window[1]) return 'closed';
    const came = (this.last.get(w.id) ?? NEVER) >= day - d + w.window[0];
    // Having come once on the last of its days, it carries on to the end of the evening.
    const today = this.last.get(w.id) === day;
    return d > w.window[1] - w.grace && (!came || today) ? 'late' : 'open';
  }

  /** 0 – 1: how much of each moment is happening now. Zeros are left out. */
  update(m: WonderMoment, out: Map<WonderId, number> = new Map()): Map<WonderId, number> {
    out.clear();
    const now = absoluteHour(m.day, m.hour);
    if (m.weather.rain > 0.08) this.rainedAt = now;
    const dry = now < this.rainedAt ? Infinity : now - this.rainedAt;
    for (const w of this.records) {
      const season = this.season(w, m.day);
      if (season === 'closed' || m.health < (w.healthMin ?? 0)) continue;
      const strength = hourly(w, m);
      if (strength <= 0) continue;
      if (!w.when.some((n) => suits(n, m, dry)) && !(season === 'late' && w.enough.some((n) => suits(n, m, dry)))) continue;
      this.last.set(w.id, m.day);
      out.set(w.id, strength);
    }
    return out;
  }

  /** Days since a moment left something behind, or null when there is nothing left of it. */
  since(id: WonderId, day: number): number | null {
    const at = this.last.get(id);
    const w = this.records.find((r) => r.id === id);
    return at === undefined || !w || day <= at || day - at > w.after ? null : day - at;
  }

  /** The player is there and looking. Call with the seconds that pass; it is written down once it has sunk in. */
  attend(id: WonderId, seconds: number, m: WonderMoment, x: number, z: number, need = this.records.find((r) => r.id === id)?.witness.seconds ?? 0): boolean {
    if (this.witnessed(id, yearOf(m.day))) return false;
    const given = (this.attention.get(id) ?? 0) + seconds;
    this.attention.set(id, given);
    if (given < need) return false;
    this.attention.delete(id);
    const first = !this.witnessed(id);
    const { sky, tempC, windMs, windFrom } = m.weather;
    const memory: WonderMemory = { id, day: m.day, hour: m.hour, season: seasonOf(m.day), x: Math.round(x), z: Math.round(z), weather: { sky, tempC, windMs, windFrom } };
    this.memories.push(memory);
    this.onWitness?.(memory, this.records.find((r) => r.id === id)!, first);
    return true;
  }

  /** Whether the player has ever seen it, or saw it in a given year. */
  witnessed(id: WonderId, year?: number): boolean {
    return this.memories.some((k) => k.id === id && (year === undefined || yearOf(k.day) === year));
  }

  /**
   * Maren's line for this morning, a day or two before something that might be worth walking to. Each is read out once a
   * year at most, and never for what the player has already seen; most mornings there is none.
   */
  morningLine(day: number, health = 1): { record: WonderRecord; text: string } | null {
    const d = dayOfYear(day);
    for (const w of this.records) {
      const lead = w.window[0] - d;
      const key = `${yearOf(day)}:${w.id}`;
      if (lead > 1 || d > w.window[1] || this.shownLines.has(key) || this.witnessed(w.id) || health < (w.healthMin ?? 0)) continue;
      this.shownLines.add(key);
      return { record: w, text: w.maren };
    }
    return null;
  }

  /** Signs that would be true on a day: something is about to be in season, or is and has not come. */
  signs(day: number): Array<{ id: WonderId; text: string }> {
    const d = dayOfYear(day);
    return this.records.flatMap((w) => (d >= w.window[0] - 1 && d <= w.window[1] ? w.signs.map((text) => ({ id: w.id, text })) : []));
  }

  serialize(): string {
    return JSON.stringify({ version: SAVE_VERSION, memories: this.memories, last: [...this.last], lines: [...this.shownLines] });
  }

  /** Restores a save; anything unreadable starts afresh. */
  load(saved: string | null | undefined): void {
    this.memories.length = 0;
    this.last.clear();
    this.attention.clear();
    this.shownLines.clear();
    this.rainedAt = NEVER;
    let raw: { memories?: unknown; last?: unknown; lines?: unknown } = {};
    try {
      raw = JSON.parse(saved ?? '{}') ?? {};
    } catch {
      return;
    }
    const known = (id: unknown): id is WonderId => this.records.some((r) => r.id === id);
    if (Array.isArray(raw.memories)) {
      for (const k of raw.memories as WonderMemory[]) if (known(k?.id) && Number.isFinite(k.day) && Number.isFinite(k.hour) && k.weather) this.memories.push(k);
    }
    if (Array.isArray(raw.last)) for (const [id, day] of raw.last as Array<[unknown, unknown]>) if (known(id) && Number.isFinite(day)) this.last.set(id, day as number);
    if (Array.isArray(raw.lines)) for (const l of raw.lines) if (typeof l === 'string') this.shownLines.add(l);
  }
}

/**
 * The weather the year's moments would choose, one day each, never two on the same day. A weather system that grants
 * them makes a year in which every one of them comes at its best; one that does not still gets them at the last.
 */
export function wishes(year: number, sun: (day: number) => { sunrise: number; sunset: number }, records: readonly WonderRecord[] = WONDERS): WonderWish[] {
  const taken = new Set<number>();
  return records.flatMap((w) => {
    if (!w.wish) return [];
    const span = w.window[1] - w.window[0] + 1;
    const start = Math.floor(rnd(year * 7.31 + w.window[0] * 1.7 + w.id.length) * span);
    let day = w.window[0] + start;
    for (let k = 0; k < span; k++) {
      day = w.window[0] + ((start + k) % span);
      if (!taken.has(day)) break;
    }
    taken.add(day);
    return [{ id: w.id, day: year * YEAR_LENGTH + day, hours: hoursOn(w, sun(year * YEAR_LENGTH + day)), weather: w.wish }];
  });
}
