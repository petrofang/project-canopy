/**
 * What a practised eye makes of plain facts. Each function turns something the world already knows into the
 * sentence a person with that ability would think, or null when there is nothing to say. Pure logic, no rendering.
 */
import type { Season } from '../sim/Types';
import { moonDirection, moonPhase, sunTimes, type MoonPhaseName } from '../sky/Astronomy';
import { bearingTo, turn, wrap360 } from './Bearing';
import type { FloraRecord, HabitatId, WeatherNow } from './types';

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const words = (n: number): string => NUMBERS[n] ?? String(n);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** 14.6 → "about half past two in the afternoon". */
export function clockWords(hour: number): string {
  const quarters = Math.round((((hour % 24) + 24) % 24) * 4) % 96;
  const h = Math.floor(quarters / 4);
  const q = quarters % 4;
  const named = (x: number) => (x % 24 === 0 ? 'midnight' : x % 24 === 12 ? 'noon' : NUMBERS[x % 12 || 12]);
  const time = q === 0 ? named(h) : q === 1 ? `a quarter past ${named(h)}` : q === 2 ? `half past ${named(h)}` : `a quarter to ${named(h + 1)}`;
  if (/midnight|noon/.test(time)) return `about ${time}`;
  return `about ${time} ${h < 12 ? 'in the morning' : h < 18 ? 'in the afternoon' : h < 21 ? 'in the evening' : 'at night'}`;
}

/** Metres as a person would judge them by eye: finely close to, roughly far off. */
export function distanceWords(m: number): string {
  const step = m < 30 ? 5 : m < 100 ? 10 : m < 300 ? 25 : 50;
  return `about ${Math.max(step, Math.round(m / step) * step)} m`;
}

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const quarter = (bearing: number): string => COMPASS[Math.round(wrap360(bearing) / 45) % 8];

/** Which way something lies from the way one is facing. */
export function sideWords(heading: number, bearing: number): string {
  const off = turn(heading, bearing);
  const a = Math.abs(off);
  if (a < 22) return 'ahead of you';
  if (a > 150) return 'behind you';
  return a < 60 ? `ahead and to the ${off > 0 ? 'right' : 'left'}` : a < 115 ? `to your ${off > 0 ? 'right' : 'left'}` : `behind you to the ${off > 0 ? 'right' : 'left'}`;
}

/* ------------------------------------------------------------------ trees */

export interface TreeFacts {
  birthYear: number;
  dbhCm: number;
  releases: readonly number[];
  sprout: number;
  brokenTop: boolean;
}

/** An age as one would guess it standing there. */
export function treeAge(t: TreeFacts, year: number): string {
  const age = year - t.birthYear;
  const guess = age < 30 ? Math.max(5, Math.round(age / 5) * 5) : age < 120 ? Math.round(age / 10) * 10 : Math.round(age / 25) * 25;
  const old = `About ${guess} years old`;
  if (age > 60 && t.dbhCm < age * 0.16) return `${old}, and it has spent most of them in the shade`;
  return old;
}

export function treeOrigin(t: TreeFacts): string | null {
  if (t.brokenTop) return 'It lost its top once, and a side branch took over';
  if (t.sprout) return 'It sprang from a stump, so something cut or killed the tree before it';
  const freed = t.releases[t.releases.length - 1];
  return freed ? `Something beside it came down around ${Math.round(freed / 10) * 10}, and it made use of the light` : null;
}

/** What a stand's ages say together. Saplings and seedlings should be left out. */
export function standReading(birthYears: readonly number[]): string | null {
  if (birthYears.length < 6) return null;
  const y = [...birthYears].sort((a, b) => a - b);
  const at = (q: number) => y[Math.min(y.length - 1, Math.floor(q * y.length))];
  const spread = at(0.85) - at(0.15);
  const about = Math.round(at(0.3) / 10) * 10;
  if (spread <= 35) return `Most of these trees are of an age. This wood began, or began again, around ${about}.`;
  if (spread >= 110) return 'There are trees of every age here. Nothing has cleared this ground for a very long time.';
  return `Two generations at least. The older ones date from around ${Math.round(at(0.1) / 10) * 10}, and most of the rest came in after ${Math.round(at(0.5) / 10) * 10}.`;
}

/* ----------------------------------------------------------------- plants */

/** What the ground is like under plants that the player knows. */
export function soilByPlants(plants: ReadonlyArray<Pick<FloraRecord, 'ph' | 'moisture'>>): string | null {
  if (!plants.length) return null;
  // Each plant allows a range; the ground must lie where the ranges meet.
  const meet = (ranges: Array<[number, number]>): number => {
    const lo = Math.max(...ranges.map((r) => r[0]));
    const hi = Math.min(...ranges.map((r) => r[1]));
    return (lo + hi) / 2;
  };
  const acid = plants.flatMap((p) => (p.ph ? [p.ph] : []));
  const ph = acid.length ? meet(acid) : null;
  const wet = meet(plants.map((p) => p.moisture));
  const water = wet > 0.8 ? 'wet' : wet > 0.6 ? 'moist' : wet > 0.38 ? 'neither wet nor dry' : 'dry';
  const soil = ph === null ? '' : ph < 4.6 ? 'very sour' : ph < 5.5 ? 'sour' : ph < 6.3 ? 'a little sour' : 'sweet';
  return `The ground here is ${soil ? `${soil} and ` : ''}${water}.`;
}

const ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export function floweringTime(bloom: readonly Season[], season: Season, state?: string): string | null {
  if (!bloom.length || state === 'in bloom') return null;
  if (bloom.includes(season)) return state === 'in fruit' || state === 'in autumn colour' ? `Its flowers are over until next ${bloom[0]}` : 'It should flower before this season is out';
  const from = ORDER.indexOf(season);
  const next = [1, 2, 3].map((k) => ORDER[(from + k) % 4]).find((s) => bloom.includes(s))!;
  return next === 'spring' && season !== 'winter' ? 'It flowered in spring, and will again' : `It flowers in ${next}`;
}

export interface SiteTree {
  name: string;
  soilPh: readonly number[];
  moistureRange: readonly number[];
  /** Least share of full light its seedlings will put up with. */
  light: number;
}

/** Native trees that suit a piece of ground, best first. */
export function treesForGround(soil: { ph: number; moisture: number; sunlight: number }, trees: readonly SiteTree[]): string | null {
  const miss = (v: number, [lo, hi]: readonly number[]) => (v < lo ? lo - v : v > hi ? v - hi : 0);
  const scored = trees.map((t) => ({ name: t.name.toLowerCase(), off: miss(soil.ph, t.soilPh) + miss(soil.moisture, t.moistureRange) * 3 + Math.max(0, t.light - soil.sunlight) * 2, mid: Math.abs(soil.ph - (t.soilPh[0] + t.soilPh[1]) / 2) + Math.abs(soil.moisture - (t.moistureRange[0] + t.moistureRange[1]) / 2) * 2 }));
  const good = scored.filter((s) => s.off < 0.12).sort((a, b) => a.mid - b.mid).slice(0, 2);
  if (!good.length) return 'No forest tree you know would do well on this ground.';
  return `${capital(good.map((g) => g.name).join(' or '))} would do well on this ground.`;
}

/* ----------------------------------------------------------------- waters */

export interface WaterFacts {
  tempC: number;
  turbidity: number;
  dissolvedOxygen: number;
  flow: number;
}

export function waterGlance(w: WaterFacts): string {
  const heat = w.tempC < 6 ? 'Icy' : w.tempC < 13 ? 'Cold' : w.tempC < 18 ? 'Cool' : w.tempC < 22 ? 'Warm' : 'Too warm';
  const clear = w.turbidity < 0.12 ? 'clear' : w.turbidity < 0.35 ? 'a little cloudy' : 'thick with silt';
  const air = w.dissolvedOxygen >= 9 ? 'full of air' : w.dissolvedOxygen >= 7 ? 'with air enough for most things' : 'short of air';
  return `${heat}, ${clear}, and ${air}.`;
}

export function waterTenants(names: readonly string[]): string {
  if (!names.length) return 'You would not expect any of the larvae you know in here.';
  const list = names.map((n) => n.toLowerCase().replace(/larva$/, 'larvae').replace(/nymph$/, 'nymphs'));
  return `Water like this would suit ${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]}.`;
}

/** What the last stretch of brook did to the water. */
export function waterUpstream(here: WaterFacts, above: WaterFacts): string | null {
  const heat = here.tempC - above.tempC;
  const silt = here.turbidity - above.turbidity;
  if (heat > 0.4 && silt > 0.03) return 'It comes down cooler and clearer than this. The open banks above you are warming and muddying it.';
  if (heat > 0.4) return 'It comes down cooler than this. The sun gets at it on the last stretch.';
  if (heat < -0.4) return 'It has cooled on its way down to here. Something is shading the last stretch.';
  if (silt > 0.03) return 'It is picking up silt just above you.';
  if (silt < -0.03) return 'It has dropped some of its silt on the last stretch.';
  return null;
}

/* -------------------------------------------------------------------- sky */

/** Daylight left, by hands held above the skyline. Null at night. `altitude` is the sun's, in degrees. */
export function lightLeft(yearDay: number, hour: number, altitude: number): string | null {
  const sunset = sunTimes(Math.floor(yearDay)).sunset * 24;
  const left = sunset - hour;
  if (left <= 0 || altitude <= 0 || hour < 12) return null;
  if (left < 0.35) return 'The sun is all but down.';
  const fists = Math.max(1, Math.round(altitude / 10));
  const hours = Math.round(left * 2) / 2;
  const time = hours < 1 ? 'half an hour' : hours === 1 ? 'an hour' : `${words(Math.floor(hours))}${hours % 1 ? ' and a half' : ''} hours`;
  return `The sun stands ${altitude < 7 ? 'less than a fist' : fists === 1 ? 'a fist' : `${words(fists)} fists`} up. Say ${time} of light.`;
}

const MOON_SHAPE: Record<MoonPhaseName, string> = {
  new: 'Hardly any moon at all',
  'waxing crescent': 'A young moon, growing',
  'first quarter': 'Half, and growing',
  'waxing gibbous': 'Past half, and growing',
  full: 'Full, or as near as makes no difference',
  'waning gibbous': 'Past full, and shrinking',
  'last quarter': 'Half, and shrinking',
  'waning crescent': 'An old moon, nearly gone',
};

export function moonClock(yearDay: number, hour: number): string {
  let sets = '';
  for (let t = 0; t < 14; t += 0.1) {
    if (moonDirection(yearDay + t / 24).altitude > 0) continue;
    if (t > 0) sets = ` It will set ${clockWords(hour + t)}.`;
    break;
  }
  return `${MOON_SHAPE[moonPhase(yearDay).name]}.${sets} Tomorrow it will run the best part of an hour later.`;
}

export function starHour(hour: number, dawn: number): string {
  const until = (dawn - hour + 24) % 24;
  const wait = until > 20 ? 'It is getting light.' : until < 1 ? 'It will be getting light soon.' : `${capital(words(Math.round(until)))} hour${Math.round(until) === 1 ? '' : 's'} to first light.`;
  return `By the way the Dipper hangs, it is ${clockWords(hour)}. ${wait}`;
}

/**
 * Tomorrow, from the wind, the glass and the look of the sky.
 * @param tomorrow what the day will really be like, at a few hours of it: a practised eye is right more often than not
 */
export function weatherTomorrow(w: WeatherNow, tomorrow: readonly WeatherNow[] = []): string {
  const falls = (d: WeatherNow) => d.rain > 0.08 || d.snowfall > 0.08 || d.sky === 'freezing_rain' || d.sky === 'thunderstorm';
  if (tomorrow.length) {
    const wind = `The wind is in the ${quarter(w.windFrom)}`;
    const glass = w.pressureTrend <= -0.8 ? 'and the glass is falling' : w.pressureTrend >= 0.8 ? 'and the glass is rising' : 'and the glass is steady';
    const wet = tomorrow.filter(falls);
    const sky = tomorrow[Math.floor(tomorrow.length / 2)];
    const will = wet.some((d) => d.sky === 'thunderstorm') ? 'thunder' : wet.some((d) => d.sky === 'freezing_rain') ? 'ice' : wet.some((d) => d.snowfall > 0.08) ? 'snow' : 'rain';
    if (wet.length) return `${wind}, ${glass}. There will be ${will} tomorrow${wet.length < tomorrow.length / 2 ? ', though not all day' : ''}.`;
    return `${wind}, ${glass}. Tomorrow will be dry${sky.sky === 'clear' || sky.sky === 'fair' ? ', with some sun' : ' and grey'}.`;
  }
  const from = quarter(w.windFrom);
  const wet = w.sky === 'rain' || w.sky === 'snow' || w.sky === 'thunderstorm' || w.sky === 'freezing_rain';
  const cold = w.tempC < 0;
  if (w.pressureTrend <= -1.5) return wet ? 'The glass is still falling. There is more of this to come.' : `The glass is falling and the wind is in the ${from}. ${cold ? 'Snow' : 'Rain'} within a day.`;
  if (w.pressureTrend >= 1.5) return wet ? `The wind has gone round to the ${from} and the glass is climbing. This is nearly over.` : 'The glass is climbing. Tomorrow should be clear, and cooler.';
  if (wet) return 'It has settled in. Give it another day.';
  return w.pressure >= 1018 ? 'The glass is high and steady. More of the same tomorrow.' : 'Nothing is moving much. Tomorrow will be like today, or near it.';
}

/* -------------------------------------------------------------------- way */

export interface Spot {
  name: string;
  x: number;
  z: number;
  radius: number;
}

/** The known place one is looking toward. */
export function placeAhead(x: number, z: number, heading: number, places: readonly Spot[]): string | null {
  let best: Spot | null = null;
  let least = Infinity;
  for (const p of places) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < p.radius * 1.2) continue;
    const off = Math.abs(turn(heading, bearingTo(x, z, p.x, p.z)));
    const wide = Math.max(9, (Math.atan2(p.radius, d) * 180) / Math.PI);
    // Prefer what is squarely ahead, and the nearer of two in line.
    if (off < wide && off + d * 0.02 < least) [best, least] = [p, off + d * 0.02];
  }
  return best && `${best.name} lies that way, ${distanceWords(Math.hypot(best.x - x, best.z - z))} off.`;
}

export const facingWords = (heading: number, by: 'sun' | 'stars'): string => `By the ${by}, you are looking ${quarter(heading)}.`;

export function wayHome(x: number, z: number, heading: number, camp: { x: number; z: number }, acrossBrook: boolean): string | null {
  const d = Math.hypot(camp.x - x, camp.z - z);
  if (d < 40) return null;
  return `Camp is ${sideWords(heading, bearingTo(x, z, camp.x, camp.z))}, ${distanceWords(d)}${acrossBrook ? ', on the far side of the brook' : ''}.`;
}

/* ---------------------------------------------------------------- animals */

/** From the set of an animal's body. `awareness` as in Observable; without it, its behaviour has to do. */
export function animalMood(awareness: number | undefined, state: string | undefined): string | null {
  if (awareness === undefined) {
    if (state === 'alert') return 'It knows you are there. Stand still';
    return state === 'foraging' || state === 'resting' || state === 'basking' ? 'It has not minded you yet' : null;
  }
  if (awareness < 0.2) return 'It has not noticed you';
  if (awareness < 0.45) return 'It suspects something';
  if (awareness < 0.75) return 'It is watching you. Stand still';
  return 'It is about to go';
}

const PART: Record<string, string> = { dawn: 'at first light', day: 'by day', dusk: 'at dusk', night: 'after dark' };

/** Known mammals that use this kind of ground, and when. */
export function animalHours(known: ReadonlyArray<{ name: string; habitats: readonly HabitatId[]; active: readonly string[]; seasons: readonly Season[] }>, habitat: HabitatId, part: string, season: Season): string | null {
  const here = known.filter((k) => k.habitats.includes(habitat) && k.seasons.includes(season));
  if (!here.length) return null;
  const about = here.find((k) => k.active.includes(part));
  const article = (n: string) => `${/^[aeiou]/i.test(n) ? 'an' : 'a'} ${n.toLowerCase()}`;
  if (about) return `This is ground ${article(about.name)} would use, and about the right hour for it.`;
  const later = here[0];
  return `This is ground ${article(later.name)} would use, ${PART[later.active[0]] ?? 'in its own time'}.`;
}
