/**
 * Weather of a valley at 300 m near 44.2 N, worked out from the seed and the date alone, so a saved game always
 * finds the sky it left. Lows and fronts pass every few days; everything else (cloud, wind, rain or snow, fog,
 * frost) follows from where the valley stands in relation to them, the season and the hour. That is why the signs
 * in the sky can be trusted: mares' tails come before a warm front because the same front makes both.
 *
 * Means are fitted to NOAA's 1991-2020 normals for Saint Johnsbury, Vermont (USC00437054, 213 m), lowered to
 * 300 m; the fall of temperature with height to Mount Washington (USW00014755, 1,910 m).
 * https://www.ncei.noaa.gov/access/services/data/v1?dataset=normals-monthly-1991-2020&stations=USC00437054,USW00014755&format=json
 *
 * Time is the game's `yearDay`: days since the first of spring, 60 to the year, each beginning at six in the morning.
 */
import { DAWN_PHASE, dayOfRealYear, sunTimes } from '../sky/Astronomy';
import { VERTICAL_SCALE } from './Land';
import { clamp01, lerp, smoothstep } from './noise';
import type { WeatherNow } from './types';

/** Monthly normals, January to December: mean daily maximum and minimum (C), at 300 m. */
export const NORMAL_MAX_C = [-2.5, -0.2, 5.2, 13.2, 20.5, 24.8, 26.8, 25.8, 21.8, 14.4, 6.7, 0.1];
export const NORMAL_MIN_C = [-13.3, -12.6, -7.2, -0.5, 5.9, 11.3, 14.1, 13.2, 9.1, 2.9, -2.6, -8.7];
/** Fall of temperature with height (C per km of real height), January and July. */
const LAPSE = [4.3, 6.5];

const HOUR = 1 / 24;
/** Mean game days between lows. */
const SPACING = 3.3;
/** World height (m) of the summit, where the wind blows unhindered. */
const SUMMIT = 240;

/** Days on which the restoration model has already decided there is a storm or a heat wave. */
export interface KnownDays {
  /** The model decides these; on every other day no storm may strike the valley. False leaves weather free. */
  strict: boolean;
  storms: ReadonlySet<number>;
  heat: ReadonlySet<number>;
}
/** A spell of particular weather asked for on one day: see Wonders.wishes. */
export interface Favour {
  day: number;
  /** From and to, in hours of that day; the end may run past 24. */
  hours: [number, number];
  weather: { rainMin?: number; rainMax?: number; tempMin?: number; tempMax?: number; windMin?: number; windMax?: number; windFrom?: number[]; clearSky?: boolean; fogMin?: number };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Most degrees a favour may shift the air. */
const GRACE_C = 20;

export const FREE: KnownDays = { strict: false, storms: new Set(), heat: new Set() };

/** How much of the sky each kind of cloud fills, 0 – 1. */
export interface Clouds {
  /** Mares' tails: ice drawn out in hooks and threads. */
  cirrus: number;
  /** A thin milky veil of ice, which rings the sun or moon. */
  veil: number;
  /** Mackerel sky: small ripples in high or middle cloud. */
  mackerel: number;
  /** Grey sheet; the sun shows as if through ground glass, then not at all. */
  alto: number;
  /** Low, dark, featureless rain cloud. */
  nimbus: number;
  /** Heaps, or in cool air a broken deck. */
  cumulus: number;
  /** How far the heaps have grown upward: 0 flat, 1 thunderheads. */
  tower: number;
  /** Smooth lenses standing in the lee of the ridge. */
  lenticular: number;
}

export interface Weather extends WeatherNow {
  clouds: Clouds;
  /** Share of the sky hidden, 0 – 1. */
  cover: number;
  dewPointC: number;
  /** 0 – 1. */
  humidity: number;
  /** Strongest gusts (m/s). */
  gustMs: number;
  /** Whether rain freezes where it lands, 0 – 1. */
  freezing: number;
  /** World height (m) of the top of the fog lying in the valley. */
  fogTop: number;
  /** World height (m) of the underside of low cloud. */
  cloudBase: number;
  /** How much colder (C) the valley floor is than air mixed from above would be. */
  pool: number;
  /** 0 – 1: how much summer damp or falling weather blurs the distance. */
  haze: number;
  /** White frost, or dew, on grass at dawn, 0 – 1. */
  frost: number;
  dew: number;
  /** Mist smoking off water warmer than the air, 0 – 1. */
  steam: number;
  /** Km to the nearest lightning and the bearing it lies on, or null when there is none. */
  thunderKm: number | null;
  thunderFrom: number;
  /** 1 when smoke climbs straight away, 0 when it sinks and lies along the ground. */
  smokeLift: number;
  /** How much farther than usual sound carries, 1 – 1.8. */
  carry: number;
  /** Midges and mosquitoes on the wing, 0 – 1. */
  midges: number;
}

/** What past weather has left behind. */
export interface Ground {
  /** 0 dry – 1 streaming. */
  wet: number;
  /** Fresh snow (cm) at each of {@link SNOW_HEIGHTS}. */
  snowCm: number[];
  /** Clear ice on twigs, 0 – 1. */
  glaze: number;
  /** Rime on the summit, 0 – 1. */
  rime: number;
  /** Snow held on boughs, 0 – 1. */
  laden: number;
}
/** World heights (m) at which fresh snow is counted. */
export const SNOW_HEIGHTS = [0, 60, 120, 180, 240];

type Kind = 'front' | 'coastal' | 'dry';
interface Low {
  /** Moment its cold front passes, or its centre comes nearest. */
  at: number;
  kind: Kind;
  /** 0.35 – 1.2. */
  strength: number;
  /** Hours of warm air between its two fronts. */
  sector: number;
  /** Central depth (hPa) felt here. */
  depth: number;
  storm: boolean;
  /** Shows mackerel cloud on the way in. */
  rippled: boolean;
}
interface Cell {
  /** Hour of day it comes nearest, on the day it belongs to. */
  hour: number;
  km: number;
  strength: number;
  bearing: number;
}

/** Rises from 0 between a and b, holds, and falls away between c and d. */
const bump = (x: number, a: number, b: number, c: number, d: number): number => smoothstep(a, b, x) * (1 - smoothstep(c, d, x));

/** 0 – 1 from whole numbers: the same on every machine. */
function roll(seed: number, a: number, b: number): number {
  let t = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(a | 0, 0xc2b2ae35) ^ Math.imul(b | 0, 0x27d4eb2f);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Value of a monthly table on a day of the real year (0 – 365), smooth through mid-months. */
export function monthly(table: readonly number[], dayOfYear: number): number {
  const m = dayOfYear / 30.4375 - 0.5;
  const i = Math.floor(m);
  return lerp(table[(i + 12) % 12], table[(i + 13) % 12], m - i);
}

/** Vapour pressure (hPa) of saturated air: Magnus. */
const saturation = (c: number): number => 6.112 * Math.exp((17.62 * c) / (243.12 + c));

/** Rain (mm/h) and snow (cm/h) for the 0 – 1 strengths used everywhere else. */
export const rainMm = (rain: number): number => 8 * rain ** 1.9;
export const snowCm = (snowfall: number): number => 3.2 * snowfall ** 1.7;

/**
 * Chirps a minute of a snowy tree cricket, by Dolbear's rule (1897): Fahrenheit = 50 + (chirps - 40) / 4, which is
 * the count in fifteen seconds plus forty. Too cold or too hot and it falls silent.
 */
export function cricketChirps(tempC: number): number {
  return tempC < 9 || tempC > 38 ? 0 : 40 + 4 * (tempC * 1.8 + 32 - 50);
}

/** Seconds between a flash and its thunder. */
export const thunderDelay = (km: number, tempC = 15): number => (km * 1000) / (331.3 + 0.606 * tempC);
/** Thunder is seldom heard from farther than this (km). */
export const THUNDER_RANGE = 16;

export const CLEAR_SKY: Clouds = { cirrus: 0, veil: 0, mackerel: 0, alto: 0, nimbus: 0, cumulus: 0, tower: 0, lenticular: 0 };

const coverOf = (c: Clouds): number =>
  1 - (1 - 0.35 * c.cirrus) * (1 - 0.4 * c.veil) * (1 - 0.6 * c.mackerel) * (1 - c.alto) * (1 - c.nimbus) * (1 - c.cumulus) * (1 - 0.3 * c.lenticular);

export function classify(w: Pick<Weather, 'thunderKm' | 'rain' | 'freezing' | 'snowfall' | 'fog' | 'cover'>): WeatherNow['sky'] {
  if (w.thunderKm !== null && (w.thunderKm < 5 || (w.thunderKm < 11 && w.rain > 0.12))) return 'thunderstorm';
  if (w.rain > 0.03 && w.freezing > 0.5) return 'freezing_rain';
  if (w.snowfall > 0.03 && w.snowfall >= w.rain) return 'snow';
  if (w.rain > 0.03) return 'rain';
  if (w.fog > 0.4) return 'fog';
  return w.cover > 0.8 ? 'overcast' : w.cover > 0.22 ? 'fair' : 'clear';
}

const suns = new Map<number, [number, number]>();
function sunHours(day: number): [number, number] {
  let v = suns.get(day);
  if (!v) {
    if (suns.size > 400) suns.clear();
    const t = sunTimes(day);
    suns.set(day, (v = [t.sunrise, t.sunset]));
  }
  return v;
}

/** Hours of the night so far and to come, and how far the day's warmth has got (0 at dawn – 1 at mid-afternoon). */
function sunClock(moment: number): { hour: number; sunrise: number; sunset: number; warmth: number; night: number; low: number } {
  const [r, s] = sunHours(Math.floor(moment));
  const hour = ((((moment + DAWN_PHASE) % 1) + 1) % 1) * 24;
  const sunrise = r * 24;
  const sunset = s * 24;
  const peak = 15;
  let warmth: number;
  if (hour >= sunrise && hour < peak) warmth = Math.sin(((hour - sunrise) / (peak - sunrise)) * (Math.PI / 2)) ** 1.4;
  else {
    const since = (hour - peak + 24) % 24;
    const span = sunrise + 24 - peak;
    // Quick cooling from late afternoon, then a slow slide to dawn.
    warmth = (1 - since / span) ** 1.5 * (1 - 0.25 * bump(since, 0, 4, span * 0.6, span));
  }
  const night = 1 - bump(hour, sunrise - 0.6, sunrise + 1.2, sunset - 0.8, sunset + 0.8);
  // Depth of night: grows from sunset, greatest at dawn, gone two or three hours after sunrise.
  const into = hour > 12 ? hour - sunset : hour + 24 - sunset;
  const low = smoothstep(-0.5, 7, into) * (hour > 12 ? 1 : 1 - smoothstep(sunrise + 0.8, sunrise + 3.6, hour));
  return { hour, sunrise, sunset, warmth, night, low };
}

export class WeatherModel {
  readonly seed: number;
  private known: KnownDays;
  private readonly lows = new Map<number, Low | null>();
  private readonly cells = new Map<number, Cell[]>();
  private groundDay = NaN;
  private groundStep = 0;
  private groundNow: Ground = bare();

  constructor(seed: number, known: KnownDays = FREE) {
    this.seed = seed;
    this.known = known;
  }

  /** Spells to be granted. Days the simulation has claimed for storm or heat come first. */
  favours: readonly Favour[] = [];

  private favourAt(moment: number): { k: number; need: Favour['weather'] } | null {
    for (const f of this.favours) {
      if (Math.abs(moment - f.day) > 2 || this.known.storms.has(f.day) || this.known.heat.has(f.day)) continue;
      const h = (moment - f.day) * 24 + 6;
      const k = bump(h, f.hours[0] - 5, f.hours[0] - 0.8, f.hours[1] + 0.4, f.hours[1] + 4);
      if (k > 0) return { k, need: f.weather };
    }
    return null;
  }

  /** Tells the model which days the simulation has claimed. */
  setKnown(known: KnownDays): void {
    this.known = known;
    this.lows.clear();
    this.cells.clear();
    this.groundDay = NaN;
  }

  // ---------------------------------------------------------------- the passing systems

  private lowOf(slot: number): Low | null {
    let low = this.lows.get(slot);
    if (low === undefined) this.lows.set(slot, (low = this.makeLow(slot)));
    return low;
  }

  private makeLow(slot: number): Low | null {
    const r = (k: number) => roll(this.seed, slot, k);
    const at = (slot + 0.15 + 0.7 * r(0)) * SPACING;
    const day = Math.floor(at);
    // The simulation's own storms, and its heat, push other systems aside.
    for (let d = day - 1; d <= day + 1; d++) if (this.known.storms.has(d) && Math.abs(this.stormTime(d) - at) < 1.05) return null;
    if (this.known.heat.has(day)) return null;
    const doy = dayOfRealYear(at);
    const winter = winterness(doy);
    const kind: Kind = r(1) < 0.04 + 0.26 * winter + 0.1 * bump(doy, 230, 280, 330, 366) ? 'coastal' : r(1) > 0.8 ? 'dry' : 'front';
    let strength = 0.4 + 0.65 * r(2);
    if (this.known.strict && winter < 0.5) strength = Math.min(strength, 0.7);
    return { at, kind, strength, sector: 5 + 10 * r(3), depth: strength * lerp(9, 17, winter) * (kind === 'coastal' ? 1.5 : kind === 'dry' ? 0.45 : 1), storm: false, rippled: r(4) < 0.6 };
  }

  private stormTime(day: number): number {
    const winter = winterness(dayOfRealYear(day + 0.5));
    const summer = 1 - smoothstep(0.02, 0.3, winter);
    return day + lerp(0.44, 0.56, summer) + (roll(this.seed, day, 40) - 0.5) * 0.06;
  }

  private lowsNear(moment: number): Low[] {
    const slot = Math.floor(moment / SPACING);
    const out: Low[] = [];
    for (let s = slot - 1; s <= slot + 2; s++) {
      const low = this.lowOf(s);
      if (low && low.at - moment < 1.7 && moment - low.at < 2) out.push(low);
    }
    for (let d = Math.floor(moment) - 2; d <= Math.floor(moment) + 1; d++) {
      if (!this.known.storms.has(d)) continue;
      const winter = winterness(dayOfRealYear(d + 0.5));
      // In summer the warm front goes through by night, and the day is left sultry for thunderheads to grow in.
      out.push({ at: this.stormTime(d), kind: 'front', strength: 1.15, sector: lerp(15, 7, smoothstep(0, 0.6, winter)), depth: lerp(12, 22, winter), storm: true, rippled: true });
    }
    return out;
  }

  /** Thunderstorms of one day, if it has any, in the order they come. */
  private cellsOf(day: number): Cell[] {
    let cells = this.cells.get(day);
    if (!cells) this.cells.set(day, (cells = this.makeCells(day)));
    return cells;
  }

  private makeCells(day: number): Cell[] {
    const r = (k: number) => roll(this.seed, day, 60 + k);
    const doy = dayOfRealYear(day + 0.4);
    const summer = smoothstep(118, 155, doy) * (1 - smoothstep(245, 282, doy));
    const west = 235 + 80 * r(0);
    if (this.known.storms.has(day)) {
      if (summer > 0.35) {
        return [
          { hour: 7 + r(1), km: 8 + 3 * r(2), strength: 0.5, bearing: 330 },
          { hour: 15.6 + 1.2 * r(3), km: 0.4 + r(4), strength: 1, bearing: west },
          { hour: 19 + 1.2 * r(5), km: 1.5 + 2 * r(6), strength: 0.75, bearing: west },
        ];
      }
      const front = (this.stormTime(day) - day) * 24 + 6;
      return winterness(doy) < 0.8 ? [{ hour: front - 0.3, km: 0.8 + 1.5 * r(4), strength: 0.9, bearing: west }] : [];
    }
    if (summer < 0.2) return [];
    const warm = this.known.heat.has(day) ? 0.5 : 0.2;
    if (r(1) > warm * summer) return [];
    // On a day the simulation calls calm, storms keep to the far side of the hills.
    const strikes = !this.known.strict && r(2) < 0.62;
    return [{ hour: 13.8 + 4 * r(3), km: strikes ? 0.5 + 2.5 * r(4) : 11 + 5 * r(4), strength: 0.6 + 0.4 * r(5), bearing: west }];
  }

  /** Slowly wandering value, 0 – 1, with no memory. */
  private wander(moment: number, days: number, k: number): number {
    const t = moment / days;
    const i = Math.floor(t);
    const f = t - i;
    return lerp(roll(this.seed, i, k), roll(this.seed, i + 1, k), f * f * (3 - 2 * f));
  }

  // ---------------------------------------------------------------- the weather at a moment

  private pressureAt(moment: number, lows = this.lowsNear(moment)): number {
    const winter = winterness(dayOfRealYear(moment));
    let p = 1019.5 + (this.wander(moment, 3.3, 20) - 0.5) * lerp(9, 20, winter);
    for (const l of lows) {
      const h = (moment - l.at) * 24;
      // Slow to fall, quick to climb once the front is through.
      p -= l.depth * (h < 0 ? Math.exp(-((h / (l.kind === 'coastal' ? 15 : 14 + l.sector * 0.4)) ** 2)) : Math.exp(-((h / 9) ** 2)));
    }
    return p;
  }

  /** The weather at a moment and at a height above the valley floor (world m, as `Land.height`). */
  at(moment: number, height = 0): Weather {
    const doy = dayOfRealYear(moment);
    const winter = winterness(doy);
    const sun = sunClock(moment);
    const { hour, warmth, night, low: deep } = sun;
    const lows = this.lowsNear(moment);
    const day = Math.floor(moment);
    const c: Clouds = { ...CLEAR_SKY };
    let steady = 0;
    let shower = 0;
    let warm = 0;
    let warmAloft = 0;
    let cold = 0;
    let damp = 0;
    let slack = 0;
    let calmed = 0;
    // Wind as a vector pointing back to where it comes from.
    let wx = 0;
    let wz = 0;
    const blow = (from: number, ms: number) => {
      wx += Math.sin((from * Math.PI) / 180) * ms;
      wz += Math.cos((from * Math.PI) / 180) * ms;
    };
    blow(200 + 130 * this.wander(moment, 1.7, 21), 0.7 + 1.5 * this.wander(moment, 0.9, 22) + 0.5 * winter);

    for (const l of lows) {
      const s = (moment - l.at) * 24;
      const k = Math.min(1, l.strength);
      if (l.kind === 'coastal') {
        c.cirrus = Math.max(c.cirrus, bump(s, -31, -24, -17, -12));
        c.veil = Math.max(c.veil, bump(s, -21, -16, -13, -9));
        c.alto = Math.max(c.alto, bump(s, -14, -9, 6, 11));
        c.nimbus = Math.max(c.nimbus, bump(s, -9, -6, 5, 10));
        steady = Math.max(steady, bump(s, -7.5, -2.5, 3, 8.5) * (0.24 + 0.52 * k));
        cold += 0.35 * bump(s, 2, 9, 20, 44);
        damp = Math.max(damp, bump(s, -9, -5, 4, 9));
        // Northeast at first, backing through north to northwest as the low goes by out to sea.
        blow(lerp(62, -30, smoothstep(-6, 11, s)), k * lerp(5.5, 8.5, winter) * bump(s, -15, -5, 9, 26));
        continue;
      }
      const dry = l.kind === 'dry' ? 0.25 : 1;
      const a = s + l.sector;
      if (l.kind === 'front') {
        c.cirrus = Math.max(c.cirrus, bump(a, -29, -22, -14, -9));
        if (l.rippled) c.mackerel = Math.max(c.mackerel, 0.85 * bump(a, -18, -14, -10, -6.5));
        c.veil = Math.max(c.veil, bump(a, -17, -12, -9, -6));
        c.alto = Math.max(c.alto, bump(a, -11, -6.5, 0.5, 3));
        c.nimbus = Math.max(c.nimbus, bump(a, -6.5, -3.5, 0.4, 2.6));
        steady = Math.max(steady, bump(a, -4.8, -2, -0.3, 1.4) * (0.12 + 0.42 * k) * (l.storm ? 1.15 : 1));
        damp = Math.max(damp, bump(a, -4, -1, 3, 7) * 0.9);
        slack = Math.max(slack, bump(a, -6, -2, 0.5, 3));
        blow(135, k * 2.8 * bump(a, -15, -6, -1.5, 0.5));
        warmAloft = Math.max(warmAloft, k * bump(a, -9, -3, 1, 4));
      }
      const sector = bump(a, -1, 3, l.sector - 0.6, l.sector + 0.8);
      warm = Math.max(warm, k * sector * dry);
      calmed = Math.max(calmed, sector);
      blow(212, k * 4.6 * sector * dry);
      c.cumulus = Math.max(c.cumulus, 0.5 * sector * dry);
      // The cold front itself: a wall of cloud, a hard shower and the wind swinging into the northwest.
      const line = bump(s, -1.5, -0.3, 0.5, 2.2);
      c.nimbus = Math.max(c.nimbus, line * (l.kind === 'dry' ? 0.45 : 1));
      shower = Math.max(shower, line * (l.kind === 'dry' ? 0.08 : 0.2 + 0.5 * k));
      blow(285, k * 5.5 * bump(s, -0.4, 0.1, 0.5, 1.6) * (0.5 + 0.5 * dry));
      blow(318, k * lerp(4.4, 6.4, winter) * bump(s, 0, 1.5, 11, 30));
      cold += k * bump(s, -0.4, 4, 16, 50) * (0.6 + 0.4 * dry);
      c.cumulus = Math.max(c.cumulus, lerp(0.42, 0.62, winter) * bump(s, 0.8, 3, 9, 19) * (0.6 + 0.4 * warmth));
      c.lenticular = Math.max(c.lenticular, k * bump(s, 3, 7, 19, 30) * (l.kind === 'dry' ? 0.6 : 1));
      // Moist northwest air wrings itself out on the hills for half a day.
      const upslope = bump(s, 2.5, 5, 12, 20) * this.wander(moment, 0.09, 23) ** 2;
      shower = Math.max(shower, upslope * k * lerp(0.06, 0.3, winter));
    }
    cold = Math.min(1.1, cold);

    // Between systems: a deck in the short days, small heaps built by the sun in the long ones.
    const deck = smoothstep(lerp(0.74, 0.5, winter), lerp(0.98, 0.84, winter), this.wander(moment, 0.8, 24)) * (1 - 0.6 * bump((hour + 12) % 24, 3, 7, 18, 22));
    c.cumulus = Math.max(c.cumulus, 0.85 * deck);
    c.cirrus = Math.max(c.cirrus, 0.55 * smoothstep(0.72, 0.95, this.wander(moment, 0.7, 25)));
    const sunny = (1 - c.alto) * (1 - c.nimbus);
    const heaps = bump(hour, sun.sunrise + 3, 13, sun.sunset - 3, sun.sunset + 0.2) * (1 - winter) * sunny;
    c.cumulus = Math.max(c.cumulus, heaps * (0.1 + 0.42 * this.wander(day, 1, 26)) * (this.known.heat.has(day) ? 0.6 : 1));

    // Heat and thunder.
    const heat = this.heatAt(moment);
    let thunderKm: number | null = null;
    let thunderFrom = 270;
    let squall = 0;
    let outflow = 0;
    for (let d = day - 1; d <= day; d++) {
      for (const cell of this.cellsOf(d)) {
        const t = hour + (hour < 6 ? 24 : 0) + (day - d) * 24 - cell.hour;
        if (t < -6 || t > 4) continue;
        const km = Math.hypot(cell.km, 12 * t);
        const near = Math.exp(-((cell.km / 6) ** 2));
        if (km < 32 && (thunderKm === null || km < thunderKm)) {
          thunderKm = km;
          thunderFrom = (cell.bearing + 180 * smoothstep(-0.7, 0.7, t) * near + 360) % 360;
        }
        const core = bump(t, -0.75, -0.25, 0.45, 1.4) * near * cell.strength;
        shower = Math.max(shower, core);
        squall = Math.max(squall, bump(t, -0.9, -0.45, 0.1, 0.8) * near * cell.strength);
        outflow = Math.max(outflow, bump(t, -0.8, 0.2, 2, 4) * near * cell.strength);
        // Heaps grow through the day into the storm that they become.
        const growing = cell.hour > 12 ? smoothstep(-5.5, -1.5, t) * (1 - smoothstep(0.8, 3, t)) : bump(t, -2, -1, 1, 2);
        c.tower = Math.max(c.tower, growing * lerp(0.55, 1, cell.strength));
        c.cumulus = Math.max(c.cumulus, growing * lerp(0.42, 0.6, near));
        c.nimbus = Math.max(c.nimbus, bump(t, -1.1, -0.4, 0.9, 2) * near);
        blow(cell.bearing, 9 * squall);
        // Storm days are close and still before the first gust.
        calmed = Math.max(calmed, 0.6 * growing);
      }
    }
    if (c.tower === 0) c.tower = 0.45 * heaps * smoothstep(0.6, 1, this.wander(day, 1, 26));

    const favour = this.favourAt(moment);
    if (favour) {
      const { k, need } = favour;
      if (need.rainMax !== undefined || need.clearSky) {
        steady *= 1 - k;
        shower *= 1 - k;
        damp *= 1 - k;
        c.nimbus *= 1 - k;
      }
      if (need.clearSky) for (const key of Object.keys(c) as Array<keyof Clouds>) c[key] *= 1 - 0.92 * k;
      if (need.rainMin !== undefined) {
        steady = lerp(steady, Math.max(steady, need.rainMin + 0.06), k);
        c.nimbus = Math.max(c.nimbus, k);
        c.alto = Math.max(c.alto, k);
      }
      if (need.windFrom || need.windMin !== undefined || need.windMax !== undefined) {
        // Woods and slopes take a fifth off the wind before it reaches the valley floor.
        const now = Math.hypot(wx, wz);
        const { windMin: low = 0, windMax: high = Infinity } = need;
        const ms = need.windMin !== undefined && need.windMax !== undefined ? (low + high) / 1.6 : clamp(now, low * 1.3, high * 0.75);
        const from = need.windFrom ? ((need.windFrom[0] + (((need.windFrom[1] - need.windFrom[0]) % 360 + 360) % 360) / 2) * Math.PI) / 180 : Math.atan2(wx, wz);
        wx = lerp(wx, Math.sin(from) * ms, k);
        wz = lerp(wz, Math.cos(from) * ms, k);
      }
    }

    // ---- temperature
    const top = monthly(NORMAL_MAX_C, doy);
    const bottom = monthly(NORMAL_MIN_C, doy);
    const thaw = this.thawAt(moment);
    let anomaly = (this.wander(moment, 2.3, 27) - 0.5) * lerp(5, 21, winter) + warm * lerp(4, 9, winter) - cold * lerp(3.4, 6, winter) + lerp(1.1, 0.3, winter ** 2) + 1.8 * bump(doy, 235, 270, 345, 367);
    anomaly = lerp(anomaly, 6.5, thaw);
    // Winter storms the simulation counts are rain on snow: they come with a thaw.
    const rainOnSnow = this.known.storms.has(day) || this.known.storms.has(day - 1) ? winter * Math.max(warm, warmAloft, slack) : 0;
    anomaly = lerp(anomaly, Math.max(anomaly, 13), rainOnSnow);
    anomaly = lerp(anomaly, 7.2, heat);
    if (this.known.strict && heat < 0.01) anomaly = Math.min(anomaly, lerp(4, 30, winter));

    const speed = Math.hypot(wx, wz) * (1 - 0.25 * calmed * (1 - winter));
    const cover = coverOf(c);
    const open = 1 - cover;
    const still = 1 - smoothstep(1.4, 4.4, speed);
    const pool = deep * open * still * lerp(3.6, 7, winter);
    const range = (top - bottom) * lerp(1.02, 0.5, smoothstep(0.25, 0.95, cover));
    const middle = (top + bottom) / 2;
    // By day thick cloud keeps it cool; by night it keeps it warm.
    let mixed = middle + anomaly + range * (warmth - 0.42) + pool * 0.35 - 4 * outflow - 0.8 * steady;
    if (favour) {
      const t = mixed - pool;
      const { tempMin = -Infinity, tempMax = Infinity } = favour.need;
      const shift = favour.k * clamp(t < tempMin + 0.6 ? tempMin + 0.6 - t : t > tempMax - 0.6 ? tempMax - 0.6 - t : 0, -GRACE_C, GRACE_C);
      mixed += shift;
      anomaly += shift;
    }
    const lapse = lerp(LAPSE[1], LAPSE[0], winter) + lerp(-0.7, 0.9, warmth) * open - 1.2 * warmAloft;
    const metres = Math.max(-50, height * VERTICAL_SCALE);
    const cellar = pool * 1.35;
    let tempC = mixed + pool * 0.35 - (lapse * metres) / 1000 - cellar * Math.exp(-Math.max(0, height) / 20);

    // ---- damp
    const raining = Math.max(steady, shower);
    let dew = bottom + anomaly * 0.85 + 0.6 + 2.4 * warm + 1.5 * heat - 2.2 * cold + 1.6 * damp;
    const floor = mixed + pool * 0.35 - cellar;
    dew = lerp(Math.min(dew, floor + pool * 0.3), floor - 0.6, smoothstep(0.02, 0.2, raining) * 0.85);
    // Low cloud stands where rising air would cool to its dew point.
    const spread = Math.max(0, mixed - dew);
    const lifted = (26 + 25 * spread) * (1 - 0.3 * cold);
    const cloudBase = lerp(lifted, 55 + 55 * this.wander(moment, 0.3, 28), Math.max(c.nimbus, 0.6 * damp));

    // ---- fog
    const wetAutumn = 0.3 + 0.7 * bump(doy, 175, 225, 295, 325);
    const luck = this.wander(day + (hour >= 6 && hour < 12 ? 0 : 1), 1, 29);
    let radiation = deep * smoothstep(0.35, 0.8, open) * smoothstep(0.25, 0.85, still) * smoothstep(0.66 - 0.45 * wetAutumn, 0.95 - 0.45 * wetAutumn, luck) * bump(hour > 12 ? hour - 24 : hour, -3, 2.5, sun.sunrise + 1, sun.sunrise + 3.2);
    if (favour?.need.fogMin !== undefined) radiation = lerp(radiation, Math.max(radiation, favour.need.fogMin + 0.1), favour.k);
    else if (favour?.need.clearSky) radiation *= 1 - favour.k;
    const snowMelt = winter * smoothstep(3, 7, tempC) * 0.4 * damp;
    const wetAir = Math.max(damp * 0.45 * still, damp * 0.3, snowMelt);
    const pit = Math.max(radiation, wetAir * (1 - radiation));
    // It deepens until dawn, then lifts as the sun gets into it.
    const fogTop = lerp(9, 17 + 16 * luck, radiation) + 10 * smoothstep(sun.sunrise, sun.sunrise + 2.5, hour) * (hour < 12 ? radiation : 0) + 70 * damp;
    const inCloud = Math.max(smoothstep(cloudBase - 6, cloudBase + 14, height) * smoothstep(0.26, 0.55, Math.max(c.nimbus, c.cumulus)), 0);
    const fog = Math.max(pit * (1 - smoothstep(fogTop - 7, fogTop + 5, height)), inCloud);

    // ---- rain or snow
    const aloft = mixed + pool * 0.35 - 4 + 10 * warmAloft;
    const flakes = 1 - smoothstep(0.1, 1.9, height > 40 ? tempC + 0.4 : tempC);
    // Warm air riding over a cold valley melts the flakes on the way down; they freeze where they land.
    const melted = smoothstep(-0.6, 1.4, aloft) * bump(winter, 0.2, 0.4, 2, 3) * (1 - smoothstep(60, 160, height));
    const white = flakes * (1 - melted);
    const heavier = 1 + 0.35 * clamp01(height / SUMMIT);
    let rain = clamp01(raining * (1 - white) * heavier);
    // A downpour clouds the stream, so it may fall only on days the simulation has called stormy.
    if (this.known.strict && !this.known.storms.has(day)) rain = Math.min(rain, 0.42);
    const snowfall = clamp01(raining * white * heavier * 1.15);
    const freezing = rain > 0 ? melted * (1 - smoothstep(-0.6, 0.2, tempC)) : 0;

    // ---- wind at this height
    const drainage = still * deep * open;
    const sheltered = speed * lerp(1, 0.42, Math.max(deep * open, 0.6 * night * open)) * 0.8;
    const h01 = clamp01(height / SUMMIT);
    const windMs = lerp(sheltered, speed * 1.9 + 2.6, h01 ** 0.8);
    // On a still night cold air slides down the valley from the north.
    const away = Math.atan2(wx * (1 - drainage) * (1 - h01) + wx * h01, (wz * (1 - drainage) + 0.35 * drainage) * (1 - h01) + wz * h01);
    const gustiness = 0.35 + 0.25 * warmth + 0.3 * cold + 0.6 * squall;

    const surface = floor - 2.2 * deep * open * still;
    const chill = deep * open * smoothstep(0.1, 0.6, still);
    const water = this.waterTempC(moment);
    const pressure = this.pressureAt(moment, lows) - 2.5 * outflow;
    const dawnish = Math.max(bump(hour, sun.sunrise - 1, sun.sunrise, sun.sunrise + 1.5, sun.sunrise + 3), bump(hour, sun.sunset - 2, sun.sunset - 0.3, sun.sunset + 1, sun.sunset + 2.5));
    const airy = 1 - smoothstep(1, 2.6, windMs);
    const w: Weather = {
      sky: 'clear',
      tempC,
      windMs,
      windFrom: ((away * 180) / Math.PI + 360) % 360,
      rain,
      snowfall,
      fog,
      pressure,
      pressureTrend: pressure - this.pressureAt(moment - 3 * HOUR),
      clouds: c,
      cover,
      dewPointC: Math.min(dew, tempC),
      humidity: Math.min(1, saturation(Math.min(dew, tempC)) / saturation(tempC)),
      gustMs: windMs * (1.35 + gustiness),
      freezing,
      fogTop,
      cloudBase,
      pool,
      haze: clamp01(Math.max(0.85 * heat, 0.5 * warm * (1 - winter), 0.25 + 0.5 * damp) - 0.35 * cold),
      frost: chill * smoothstep(0.6, -2.4, surface),
      dew: chill * smoothstep(-0.4, 1.4, surface) * smoothstep(3.5, 1, floor - dew),
      steam: smoothstep(5, 13, water - tempC) * (1 - smoothstep(2.5, 6, windMs)) * smoothstep(0.4, 2, water),
      thunderKm,
      thunderFrom,
      smokeLift: clamp01(0.55 + 0.45 * open - 0.5 * damp - 0.55 * smoothstep(1, 4, pool) - 0.35 * smoothstep(3, 8, windMs) - 0.3 * smoothstep(1012, 1000, pressure)),
      carry: 1 + 0.5 * smoothstep(1, 5, pool) + 0.3 * damp * (1 - smoothstep(3, 7, windMs)),
      midges: smoothstep(9, 15, tempC) * bump(doy, 125, 150, 245, 275) * airy * Math.max(dawnish, 0.6 * cover) * (1 - smoothstep(0.03, 0.15, rain)),
    };
    w.sky = classify(w);
    return w;
  }

  /** Ponds and slow water, which follow the air by weeks (C). */
  waterTempC(moment: number): number {
    const doy = (dayOfRealYear(moment) - 21 + 365.25) % 365.25;
    return Math.max(0.2, (monthly(NORMAL_MAX_C, doy) + monthly(NORMAL_MIN_C, doy)) / 2 + 2.5);
  }

  private heatAt(moment: number): number {
    let h = 0;
    for (const d of [Math.floor(moment) - 1, Math.floor(moment), Math.floor(moment) + 1]) if (this.known.heat.has(d)) h = Math.max(h, bump(moment - d, -0.15, 0.1, 1.05, 1.3));
    return h;
  }

  /** The old belief in a January thaw, made true here two winters in three. */
  private thawAt(moment: number): number {
    const year = Math.floor(moment / 60);
    if (roll(this.seed, year, 90) > 0.67) return 0;
    const middle = year * 60 + 50.4 + 1.4 * roll(this.seed, year, 91);
    return bump(moment - middle, -1.1, -0.6, 0.6, 1.1);
  }

  // ---------------------------------------------------------------- what it leaves on the ground

  /** Wet, snow, glaze and rime left by the weather up to a moment. The same whatever was asked before. */
  ground(moment: number): Ground {
    const day = Math.floor(moment);
    const steps = Math.floor((moment - day) * 48);
    if (day !== this.groundDay || steps < this.groundStep) {
      this.groundDay = day;
      this.groundNow = bare();
      this.groundStep = 0;
      for (let k = -4 * 24; k < 0; k++) this.settle(this.groundNow, day + k / 24, 1);
    }
    for (; this.groundStep < steps; this.groundStep++) this.settle(this.groundNow, day + this.groundStep / 48, 0.5);
    return this.groundNow;
  }

  /** Lets a spell of `h` hours fall, melt, dry and freeze. */
  private settle(g: Ground, moment: number, h: number): void {
    const middle = moment + (h / 2) * HOUR;
    const w = this.at(middle);
    const peak = this.at(middle, SUMMIT);
    const { warmth } = sunClock(moment);
    const sun = warmth * (1 - w.cover);
    g.wet += (1 - g.wet) * (1 - Math.exp(-(w.rain * 18 + w.dew * 0.5) * h));
    g.wet *= Math.exp(-h / (3 + 7 * (1 - sun) + 5 * w.humidity - Math.min(3, w.windMs * 0.4)));
    const drop = (w.tempC - peak.tempC) / SUMMIT;
    SNOW_HEIGHTS.forEach((height, i) => {
      const t = w.tempC - drop * height;
      const share = lerp(w.snowfall, peak.snowfall, height / SUMMIT);
      const melt = Math.max(0, t + 0.3) * 0.32 + sun * 0.24 + w.rain * 2.4 * smoothstep(0, 2, t);
      g.snowCm[i] = Math.max(0, g.snowCm[i] * (1 - 0.005 * h) + (snowCm(share) - melt) * h);
    });
    g.laden = clamp01(g.laden + (w.snowfall * 0.7 - Math.max(0, w.windMs - 3) * 0.04 - Math.max(0, w.tempC + 1) * 0.12 - sun * 0.1) * h);
    g.glaze = clamp01(g.glaze + (w.rain * w.freezing * 1.8 - Math.max(0, w.tempC) * 0.18 - sun * 0.06) * h);
    g.rime = clamp01(g.rime + ((peak.tempC < -0.5 ? peak.fog * 0.14 * Math.min(1, peak.windMs / 8) : 0) - Math.max(0, peak.tempC) * 0.16 - sun * 0.05) * h);
  }

  // ---------------------------------------------------------------- looking ahead

  /** Weather at the valley floor every hour from a moment on. */
  forecast(moment: number, hours: number): Weather[] {
    return Array.from({ length: hours }, (_, i) => this.at(moment + i * HOUR));
  }

  /** Hours until rain or snow next falls, or null if none does within the span. */
  hoursToWet(moment: number, within = 36): number | null {
    for (let h = 0; h <= within; h += 0.5) {
      const w = this.at(moment + h * HOUR);
      if (w.rain + w.snowfall > 0.05) return h;
    }
    return null;
  }
}

const bare = (): Ground => ({ wet: 0, snowCm: SNOW_HEIGHTS.map(() => 0), glaze: 0, rime: 0, laden: 0 });

/** 0 in high summer – 1 in the depth of winter, on the thermometer's calendar rather than the sun's. */
function winterness(dayOfYear: number): number {
  const mean = (monthly(NORMAL_MAX_C, dayOfYear) + monthly(NORMAL_MIN_C, dayOfYear)) / 2;
  return clamp01((17 - mean) / 21);
}

// ---------------------------------------------------------------- signs

/**
 * Lessons (ids in data/weather.json) whose sign is there to be noticed at this moment. `here` is the air where the
 * watcher stands. Instruments and smoke are left out: they can be read whenever one is beside them.
 */
export function signsOf(now: Weather, here: Weather, left: Ground, night: boolean): string[] {
  const { clouds: c } = now;
  const open = 1 - Math.max(c.nimbus, c.alto);
  const out: string[] = [];
  const add = (id: string, shown: boolean) => {
    if (shown) out.push(id);
  };
  add('mares_tails', !night && c.cirrus > 0.45 && open > 0.6);
  add('mackerel', !night && c.mackerel > 0.45 && open > 0.6);
  add('halo', c.veil > 0.5 && open > 0.55);
  add('altostratus', !night && c.alto > 0.55 && c.nimbus < 0.4);
  add('towering', !night && c.tower > 0.5 && c.nimbus < 0.4);
  add('lenticular', !night && c.lenticular > 0.5 && open > 0.6);
  add('valley_fog', here.fog > 0.5 && now.pool > 1.5);
  add('frost_pocket', here.frost > 0.45 && left.snowCm[0] < 0.5);
  add('steam', now.steam > 0.4);
  add('crickets', night && cricketChirps(here.tempC) > 0 && here.rain < 0.05);
  add('thunder_count', now.thunderKm !== null && now.thunderKm < THUNDER_RANGE);
  add('leaves', !night && here.windMs > 5.5);
  add('sound', here.carry > 1.35);
  add('midges', here.midges > 0.3);
  add('rime', left.rime > 0.35);
  add('glaze', left.glaze > 0.3);
  add('noreaster', here.snowfall > 0.4 && here.windFrom > 10 && here.windFrom < 90);
  add('rain_smell', here.rain > 0.03 && left.wet < 0.25 && here.tempC > 6);
  return out;
}

// ---------------------------------------------------------------- setting it by hand

/** Kinds of weather that can be called up for a look. */
export const SCENES = [
  'clear', 'fair', 'overcast', 'fog', 'rain', 'thunderstorm', 'snow', 'freezing_rain', 'drizzle', 'downpour', 'flurries', 'noreaster',
  'mares_tails', 'mackerel', 'halo', 'altostratus', 'towering', 'lenticular', 'frost', 'steam', 'rime', 'heat', 'wind', 'clearing',
] as const;
export type SceneName = (typeof SCENES)[number];

type Part = Partial<Omit<Weather, 'clouds'>> & { sky3?: Partial<Clouds>; left?: Partial<Omit<Ground, 'snowCm'>> & { snow?: number } };
const PARTS: Record<SceneName, Part> = {
  clear: {},
  fair: { sky3: { cumulus: 0.34, tower: 0.15 } },
  overcast: { sky3: { nimbus: 0.6, alto: 1 }, haze: 0.4, cloudBase: 170 },
  fog: { fog: 0.95, fogTop: 34, windMs: 0.3, gustMs: 0.5, pool: 6, smokeLift: 0.1, carry: 1.5, dew: 0.8, humidity: 1, left: { wet: 0.3 } },
  rain: { sky3: { nimbus: 1, alto: 1 }, rain: 0.42, haze: 0.7, cloudBase: 110, windMs: 2.6, gustMs: 5, windFrom: 140, pressure: 1005, pressureTrend: -3.5, humidity: 0.97, smokeLift: 0.1, left: { wet: 1 } },
  thunderstorm: { sky3: { nimbus: 1, cumulus: 0.6, tower: 1 }, rain: 0.9, haze: 0.6, cloudBase: 120, windMs: 7.5, gustMs: 17, windFrom: 265, pressure: 1003, pressureTrend: -2, thunderKm: 1.6, thunderFrom: 265, humidity: 0.96, smokeLift: 0, left: { wet: 1 } },
  snow: { sky3: { nimbus: 0.95, alto: 1 }, snowfall: 0.5, haze: 0.5, cloudBase: 130, windMs: 1.8, gustMs: 3.4, windFrom: 60, pressure: 1006, pressureTrend: -3, tempC: -3.5, humidity: 0.95, smokeLift: 0.2, left: { snow: 14, laden: 0.8 } },
  freezing_rain: { sky3: { nimbus: 1, alto: 1 }, rain: 0.28, freezing: 1, haze: 0.6, cloudBase: 105, windMs: 1, gustMs: 2, windFrom: 90, tempC: -1.6, pressure: 1008, pressureTrend: -2.6, humidity: 0.98, smokeLift: 0.1, left: { glaze: 1, wet: 0.5 } },
  drizzle: { sky3: { nimbus: 1, alto: 1 }, rain: 0.08, fog: 0.32, fogTop: 80, haze: 0.9, cloudBase: 60, windMs: 0.8, gustMs: 1.4, windFrom: 120, pressure: 1010, humidity: 1, smokeLift: 0.05, left: { wet: 0.75 } },
  downpour: { sky3: { nimbus: 1, alto: 1 }, rain: 1, haze: 0.9, cloudBase: 100, windMs: 4, gustMs: 9, windFrom: 200, pressure: 1001, pressureTrend: -2, humidity: 0.98, smokeLift: 0, left: { wet: 1 } },
  flurries: { sky3: { cumulus: 0.62 }, snowfall: 0.12, windMs: 4.4, gustMs: 9, windFrom: 315, tempC: -7, pressure: 1012, pressureTrend: 2.4, cloudBase: 150, left: { snow: 1 } },
  noreaster: { sky3: { nimbus: 1, alto: 1 }, snowfall: 1, haze: 0.9, cloudBase: 80, windMs: 8.5, gustMs: 17, windFrom: 45, tempC: -4, pressure: 989, pressureTrend: -4, humidity: 0.96, smokeLift: 0, left: { snow: 30, laden: 0.75 } },
  mares_tails: { sky3: { cirrus: 0.9 }, pressure: 1019, pressureTrend: -0.8, windFrom: 170 },
  mackerel: { sky3: { mackerel: 0.85, cirrus: 0.25 }, pressure: 1016, pressureTrend: -1.3, windFrom: 160 },
  halo: { sky3: { veil: 1, cirrus: 0.3 }, pressure: 1014, pressureTrend: -1.8, windFrom: 150, haze: 0.4 },
  altostratus: { sky3: { alto: 0.85, veil: 1 }, pressure: 1011, pressureTrend: -2.6, windFrom: 140, haze: 0.5 },
  towering: { sky3: { cumulus: 0.42, tower: 0.95 }, haze: 0.6, humidity: 0.75, thunderKm: 13, thunderFrom: 280, pressureTrend: -1.2, windMs: 1.2, gustMs: 3 },
  lenticular: { sky3: { lenticular: 1, cirrus: 0.15 }, windMs: 4.5, gustMs: 9, windFrom: 300 },
  frost: { frost: 1, pool: 5, windMs: 0.2, gustMs: 0.4, tempC: -2.5, smokeLift: 0.25, carry: 1.5, steam: 0.6 },
  steam: { steam: 1, pool: 5, windMs: 0.5, gustMs: 0.9, tempC: 1, smokeLift: 0.3 },
  rime: { sky3: { cumulus: 0.8 }, cloudBase: 185, tempC: -9, windMs: 5, gustMs: 9, windFrom: 310, left: { rime: 1, snow: 2 } },
  heat: { sky3: { cumulus: 0.2, tower: 0.4 }, haze: 1, tempC: 33, dewPointC: 21, humidity: 0.5, windMs: 1.2, gustMs: 2.4, windFrom: 220 },
  wind: { sky3: { cumulus: 0.4 }, windMs: 9, gustMs: 18, windFrom: 310, pressureTrend: 3 },
  clearing: { sky3: { cumulus: 0.5, tower: 0.6 }, rain: 0.05, windMs: 3.5, gustMs: 7, windFrom: 300, pressureTrend: 3, haze: 0, left: { wet: 1 } },
};

/** A made-to-order kind of weather for a season and hour, and what it would have left on the ground. */
export function stage(name: SceneName, moment: number, height = 0): { weather: Weather; ground: Ground } {
  const doy = dayOfRealYear(moment);
  const { warmth } = sunClock(moment);
  const part = PARTS[name];
  const { sky3, left, ...rest } = part;
  const clouds = { ...CLEAR_SKY, ...sky3 };
  const h01 = clamp01(height / SUMMIT);
  const floorC = rest.tempC ?? lerp(monthly(NORMAL_MIN_C, doy), monthly(NORMAL_MAX_C, doy), warmth);
  const w: Weather = {
    sky: 'clear', windMs: 1.6, windFrom: 270, rain: 0, snowfall: 0, fog: 0, pressure: 1022, pressureTrend: 0.3, dewPointC: floorC - 6,
    humidity: 0.6, gustMs: 3, freezing: 0, fogTop: 15, cloudBase: 260, pool: 0, haze: 0.2, frost: 0, dew: 0, steam: 0, thunderKm: null, thunderFrom: 270,
    smokeLift: 1, carry: 1, midges: 0, ...rest, clouds, cover: coverOf(clouds), tempC: floorC,
  };
  const inCloud = smoothstep(w.cloudBase - 6, w.cloudBase + 14, height) * smoothstep(0.4, 0.75, Math.max(clouds.nimbus, clouds.cumulus));
  w.fog = Math.max(w.fog * (1 - smoothstep(w.fogTop - 7, w.fogTop + 5, height)), inCloud);
  w.tempC -= (5.5 * height * VERTICAL_SCALE) / 1000 - w.pool * (1 - Math.exp(-Math.max(0, height) / 20));
  w.windMs = lerp(w.windMs, w.windMs * 1.9 + 2.6, h01);
  w.gustMs = lerp(w.gustMs, w.gustMs * 1.6 + 4, h01);
  w.sky = classify(w);
  const ground: Ground = { ...bare(), ...left, snowCm: SNOW_HEIGHTS.map((h) => (left?.snow ?? 0) * (name === 'rime' ? h / SUMMIT : 1)) };
  return { weather: w, ground };
}
