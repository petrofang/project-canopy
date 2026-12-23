/**
 * What would be interesting next: a few suggestions in plain words, chosen for the season, the hour, the weather,
 * where the player stands and what they already know. Never more than a handful. Pure logic.
 */
import type { Season } from '../sim/Types';
import { CRAFTS } from './Crafts';
import type { Expedition } from './Expedition';
import { plainName } from './FieldBook';
import { SEASONS, type CatalogueEntry, type Logbook } from './Logbook';
import { suits, type Setting, type Trip, type TripStep } from './Trips';
import type { HabitatId, WeatherNow } from './types';
import type { PlaceId } from './Land';

export interface Now {
  day: number;
  season: Season;
  /** Day of the season, from 1. */
  dayOfSeason: number;
  hour: number;
  habitat?: HabitatId;
  x: number;
  z: number;
  weather?: WeatherNow;
  /** Lines from Maren's almanac that hold for today, about things not yet witnessed. */
  almanac?: readonly string[];
}

export interface Suggestion {
  /** Kept different from one another, so three suggestions are three sorts of thing. */
  sort: 'case' | 'trip' | 'season' | 'again' | 'craft' | 'look';
  text: string;
  /** Page of the logbook that says more. */
  link: { page: 'case' | 'trip' | 'entry' | 'craft'; id: string } | null;
  score: number;
}

/** Things that happen for a short while, in a particular place. Days are of the season, 1 – 15. */
const WINDOWS: ReadonlyArray<{ season: Season; days: [number, number]; place?: PlaceId; hours?: [number, number]; sky?: 'wet' | 'clear'; about: string; text: string }> = [
  { season: 'spring', days: [1, 9], place: 'vernal', hours: [18, 5], sky: 'wet', about: 'spotted_salamander', text: 'It is wet and mild and nearly dark. The whole hillside may be walking to the Vanishing Pool.' },
  { season: 'spring', days: [1, 8], place: 'vernal', about: 'wood_frog', text: 'The Vanishing Pool is full to the brim now. It will not stay that way.' },
  { season: 'spring', days: [6, 14], place: 'cove', about: 'bloodroot', text: 'The flowers in the Rich Cove have to finish before the leaves close over them. These are their days.' },
  { season: 'summer', days: [1, 8], hours: [18, 24], about: 'eastern_firefly', text: 'Warm evenings now. Stand in the open grass at dusk and let your eyes settle.' },
  { season: 'summer', days: [3, 15], place: 'summit', about: 'diapensia', text: 'The top of the mountain is as mild as it ever gets. The small plants up there have only these few weeks.' },
  { season: 'summer', days: [8, 15], place: 'bog', about: 'round_leaved_sundew', text: 'The bog is at its best in high summer. Look at what the sundews have caught.' },
  { season: 'autumn', days: [4, 11], place: 'sugarbush', about: 'sugar_maple', text: 'The maples in the Sugarbush are turning. In a week they will be bare and you will be able to see the shape of the hill.' },
  { season: 'autumn', days: [2, 10], place: 'ridge', hours: [8, 17], about: 'broad_winged_hawk', text: 'Hawks are going south along the ridge. An open ledge and an hour of patience would do.' },
  { season: 'winter', days: [2, 14], place: 'spruce', about: 'snowshoe_hare', text: 'There is snow in the Dark Woods. Anything that crossed it last night has said so.' },
  { season: 'winter', days: [1, 15], hours: [17, 24], sky: 'clear', about: 'Ori', text: 'The longest nights of the year, and the brightest stars come up in them. Find some open sky.' },
];

const PART_LEFT: Array<[[number, number], string]> = [[[4.5, 8], 'At first light'], [[8, 17.5], 'By daylight'], [[17.5, 20.5], 'At dusk'], [[20.5, 28.5], 'After dark']];

/** When a step can next be met this season: now, later today, or tomorrow. Null in the wrong season. */
export function whenFor(s: Setting, now: Pick<Now, 'season' | 'hour'>): { soon: 0 | 1 | 2; phrase: string } | null {
  if (!suits({ seasons: s.seasons }, now)) return null;
  if (suits({ parts: s.parts, hours: s.hours }, now)) return { soon: 0, phrase: '' };
  for (let ahead = 0.5; ahead < 24; ahead += 0.5) {
    const hour = (now.hour + ahead) % 24;
    if (!suits({ parts: s.parts, hours: s.hours }, { season: now.season, hour })) continue;
    const phrase = PART_LEFT.find(([[from, to]]) => (hour >= from && hour < to) || (hour + 24 >= from && hour + 24 < to))![1];
    return { soon: ahead < 8 ? 1 : 2, phrase };
  }
  return null;
}

/** What is happening at a place in these days, whether or not the player has met any of it. */
export function inSeason(place: string, now: Now): string[] {
  const { weather: w } = now;
  return WINDOWS.filter((v) => v.place === place && v.season === now.season && now.dayOfSeason >= v.days[0] && now.dayOfSeason <= v.days[1] && (v.sky !== 'wet' || (!!w && w.rain > 0.1 && w.tempC > 4))).map((v) => v.text);
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function tripSuggestion(trip: Trip, steps: TripStep[], under: boolean, inHand: boolean, now: Now): Suggestion | null {
  let best: Suggestion | null = null;
  for (const step of steps) {
    const when = whenFor(step, now);
    if (!when) continue;
    // A step with no season or hour of its own can wait for a day with nothing better in it.
    const timely = step.seasons || step.hours || step.parts ? 8 : 0;
    const score = (under ? 62 : 46) + (inHand ? 6 : 0) + timely - when.soon * 9;
    if (best && best.score >= score) continue;
    const does = when.phrase ? `${when.phrase}, ${lowerFirst(step.short)}` : step.short;
    best = { sort: 'trip', link: { page: 'trip', id: trip.id }, score, text: under ? `${does}. It is the next thing for ${trip.title}.` : `Maren left an assignment that suits ${when.soon === 0 ? 'this hour' : 'today'}: ${trip.title}.` };
  }
  return best;
}

/** Something already met that would look different now. */
function again(book: Logbook, now: Now): CatalogueEntry | null {
  const options = book.entries.filter((e) => {
    const d = book.dataFor(e);
    if (!d || (e.kind !== 'flora' && e.kind !== 'fauna') || d.level !== 'found' || d.seasons[now.season] || !e.habitats.length) return false;
    return !e.seasons.length || e.seasons.includes(now.season);
  });
  if (!options.length) return null;
  const near = options.filter((e) => now.habitat && e.habitats.includes(now.habitat));
  const pool = near.length ? near : options;
  // The same one all day, another tomorrow.
  return pool[(now.day * 7) % pool.length];
}

/** Up to `limit` suggestions, best first, each of a different sort. */
export function suggest(e: Expedition, now: Now, limit = 3): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (s: Suggestion | null) => s && out.push(s);

  const lead = e.leadCase(now.x, now.z);
  if (lead) {
    const p = e.cases.progress(lead.id);
    add({
      sort: 'case', link: { page: 'case', id: lead.id }, score: p.status === 'ready' ? 90 : 56,
      text: p.status === 'ready' ? `You have enough to argue ${lead.title}.` : `${lead.question}${p.found.length ? '' : ' You have not begun to look.'}`,
    });
  }

  for (const trip of e.offeredTrips) {
    const status = e.trips.status(trip.id);
    if (status !== 'done') add(tripSuggestion(trip, status === 'waiting' ? trip.steps.filter((s) => !s.after) : e.trips.remaining(trip), status === 'under_way', e.trips.hand === trip.id, now));
  }

  const w = now.weather;
  const wet = !!w && w.rain > 0.1 && w.tempC > 4;
  const clear = !w || w.sky === 'clear' || w.sky === 'fair';
  for (const v of WINDOWS) {
    if (v.season !== now.season || now.dayOfSeason < v.days[0] || now.dayOfSeason > v.days[1]) continue;
    if (v.place && !e.revealed.has(v.place)) continue;
    if ((v.sky === 'wet' && !wet) || (v.sky === 'clear' && !clear)) continue;
    const when = whenFor({ hours: v.hours }, now)!;
    if (when.soon === 2) continue;
    const entry = e.logbook.entry(v.about);
    // Once the thing itself is well known, the season needs no announcing.
    if (!entry || e.logbook.level(entry) === 'known') continue;
    add({ sort: 'season', link: null, score: v.sky === 'wet' ? 95 : 58 - when.soon * 6 - (e.logbook.level(entry) === 'unknown' ? 0 : 12), text: v.text });
  }

  // The same line all day.
  if (now.almanac?.length) add({ sort: 'season', link: null, score: 59, text: `Maren’s almanac: ${now.almanac[now.day % now.almanac.length]}` });

  if (e.crafts.has('bird_calendar') && now.dayOfSeason <= 5) {
    const before = SEASONS[(SEASONS.indexOf(now.season) + 3) % 4];
    const birds = e.logbook.entries.filter((b) => b.group === 'bird' && e.logbook.level(b) !== 'unknown');
    const back = birds.filter((b) => b.seasons.includes(now.season) && !b.seasons.includes(before));
    const gone = birds.filter((b) => !b.seasons.includes(now.season) && b.seasons.includes(before));
    const pick = (back.length ? back : gone)[now.day % (back.length || gone.length || 1)];
    if (pick) add({ sort: 'season', link: { page: 'entry', id: pick.key }, score: 60, text: back.length ? `The ${plainName(pick.name)} should be back about now.` : `The ${plainName(pick.name)} will have gone by now, and will not be back until ${pick.seasons[0]}.` });
  }

  const old = again(e.logbook, now);
  if (old) add({ sort: 'again', link: { page: 'entry', id: old.key }, score: 44, text: `You have never looked at the ${plainName(old.name)} in ${now.season}.` });

  // The craft nearest to its next step, and the first thing still wanting.
  let craft: { score: number; id: string; text: string } | null = null;
  for (const c of CRAFTS) {
    const step = e.crafts.next(c.id);
    if (!step) continue;
    const needs = e.crafts.needs(step);
    const share = needs.reduce((n, s) => n + s.have / s.want, 0) / needs.length;
    const want = needs.find((s) => !s.met)!;
    if (!craft || share > craft.score) craft = { score: share, id: c.id, text: `${c.name}: ${lowerFirst(want.text)}` };
  }
  if (craft && craft.score > 0) add({ sort: 'craft', link: { page: 'craft', id: craft.id }, score: 34 + craft.score * 12, text: craft.text });

  const hint = e.logbook.hints({ habitat: now.habitat, season: now.season, hour: now.hour, limit: 1 })[0];
  if (hint) add({ sort: 'look', link: null, score: hint.now ? 40 : 24, text: hint.text });

  const taken = new Set<string>();
  return out
    .sort((a, b) => b.score - a.score)
    .filter((s) => !taken.has(s.sort) && !!taken.add(s.sort))
    .slice(0, limit);
}

