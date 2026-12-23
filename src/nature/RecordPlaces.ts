/**
 * Which place a record belongs to, and how to say where the rest were made. A map that showed the exact spot of
 * something just written down would show where the player is standing, so nothing here gives a position back:
 * only places already visited, with a count, and a few plain words for everything else.
 */
import type { Land, PlaceId } from './Land';
import type { TrailNetwork } from './Trails';

export interface Spot {
  x: number;
  z: number;
  /** Sightings here. Default 1. */
  n?: number;
}

export interface Whereabouts {
  places: Array<{ id: PlaceId | 'station'; name: string; n: number }>;
  elsewhere: Array<{ words: string; n: number }>;
}

export interface Ground {
  land: Pick<Land, 'places' | 'height' | 'streamAt' | 'habitatAt'>;
  trails: Pick<TrailNetwork, 'nearest'>;
  station: { x: number; z: number };
  visited: ReadonlySet<PlaceId>;
}

/** Records this far (m) past a place's edge still belong to it. */
const MARGIN = 25;
const STATION_REACH = 26;
const BROOKSIDE = 18;
const PATHSIDE = 20;
/** Rise per metre above which people would call it a slope. */
const SLOPE = 0.16;

/** The visited place, or the station, that a spot belongs to. */
export function placeOf({ x, z }: Spot, g: Ground): PlaceId | 'station' | null {
  let best: PlaceId | 'station' | null = null;
  let least = 1;
  const offer = (id: PlaceId | 'station', cx: number, cz: number, reach: number) => {
    const r = Math.hypot(x - cx, z - cz) / reach;
    if (r < least) [best, least] = [id, r];
  };
  for (const p of g.land.places) if (g.visited.has(p.id)) offer(p.id, p.x, p.z, p.radius + MARGIN);
  offer('station', g.station.x, g.station.z, STATION_REACH);
  return best;
}

/** Roughly what sort of ground a spot is on, as one would tell a friend. */
export function groundWords({ x, z }: Spot, { land, trails }: Ground): string {
  const habitat = land.habitatAt(x, z);
  const rise = Math.hypot(land.height(x + 8, z) - land.height(x - 8, z), land.height(x, z + 8) - land.height(x, z - 8)) / 16;
  const ground = land.streamAt(x, z) < BROOKSIDE ? 'beside the brook' : habitat === 'alpine' || habitat === 'krummholz' ? 'up near the treeline' : rise > SLOPE ? 'on the slope' : 'on gentle ground';
  const path = trails.nearest(x, z);
  return `${ground}, ${path && path.distance < PATHSIDE ? 'near a path' : 'off the paths'}`;
}

const collect = <K>(into: Map<K, number>, key: K, n: number) => into.set(key, (into.get(key) ?? 0) + n);

/** One subject's records: how many at each place, most first, and the rest in words. */
export function whereabouts(spots: readonly Spot[], g: Ground): Whereabouts {
  const places = new Map<PlaceId | 'station', number>();
  const elsewhere = new Map<string, number>();
  for (const s of spots) {
    const id = placeOf(s, g);
    if (id) collect(places, id, s.n ?? 1);
    else collect(elsewhere, groundWords(s, g), s.n ?? 1);
  }
  const nameOf = (id: PlaceId | 'station') => (id === 'station' ? 'The Field Station' : g.land.places.find((p) => p.id === id)!.name);
  return {
    places: [...places].map(([id, n]) => ({ id, name: nameOf(id), n })).sort((a, b) => b.n - a.n),
    elsewhere: [...elsewhere].map(([words, n]) => ({ words, n })).sort((a, b) => b.n - a.n),
  };
}

/** How many different subjects have been recorded at each place. */
export function kindsAt(subjects: Iterable<readonly Spot[]>, g: Ground): Map<PlaceId | 'station', number> {
  const out = new Map<PlaceId | 'station', number>();
  for (const spots of subjects) for (const id of new Set(spots.map((s) => placeOf(s, g)))) if (id) collect(out, id, 1);
  return out;
}

const inSentence = (name: string) => name.replace(/^The /, 'the ');
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** "The Old Farm, twice; Headwater Falls, once. Also once on the slope, off the paths." */
export function tellWhere({ places, elsewhere }: Whereabouts): string {
  const named = places.map((p, i) => `${i ? inSentence(p.name) : p.name}, ${times(p.n)}`).join('; ');
  const rest = elsewhere.map((e) => `${times(e.n)} ${e.words}`).join('; ');
  if (!named) return rest && `${rest[0].toUpperCase()}${rest.slice(1)}.`;
  return `${named}.${rest && ` Also ${rest}.`}`;
}
