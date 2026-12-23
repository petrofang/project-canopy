/**
 * Addresses in the field book. Every page has one, a plain string: `entry:flora:sugar_maple`, `case:bare_banks`,
 * `today`. Links, search, the way back, notices and the save all speak in these. Pure logic.
 */
export type Route = string;

export type SectionId = 'today' | 'mysteries' | 'nature' | 'places' | 'skills' | 'own';

/** What stands before the first colon, and the section it is found in. */
const HOME = {
  today: 'today',
  mysteries: 'mysteries', case: 'mysteries', core: 'mysteries', letters: 'mysteries',
  nature: 'nature', kinds: 'nature', entry: 'nature', tree: 'nature', naming: 'nature', card: 'nature', album: 'nature', hours: 'nature', year: 'nature',
  places: 'places', place: 'places', here: 'places', brook: 'places',
  skills: 'skills', craft: 'skills', trips: 'skills', trip: 'skills', lessons: 'skills', words: 'skills',
  own: 'own',
  search: null,
} as const satisfies Record<string, SectionId | null>;

export type PageId = keyof typeof HOME;

/** Names the two older books gave their pages, still used by keys, tests and other systems. */
const FORMERLY: Record<string, Route> = {
  contents: 'today', specimens: 'kinds:all', cases: 'mysteries', progress: 'skills', glossary: 'words', sightings: 'naming',
  objectives: 'brook', survey: 'brook', trees: 'kinds:tree', map: 'places', almanac: 'year', log: 'lessons',
};

export const pageOf = (route: Route): PageId => route.split(':', 1)[0] as PageId;
/** What follows the first colon. */
export const argOf = (route: Route): string => (route.includes(':') ? route.slice(route.indexOf(':') + 1) : '');
export const sectionOf = (route: Route): SectionId | null => HOME[pageOf(route)] ?? null;
export const isRoute = (s: unknown): s is Route => typeof s === 'string' && pageOf(s) in HOME;

/** Reads an address, old or new. Anything unreadable is the first page. */
export function readRoute(name: string): Route {
  if (name in FORMERLY) return FORMERLY[name];
  if (!isRoute(name)) return 'today';
  // Places have pages of their own, and the brook's comes first in the reach's.
  return name.startsWith('entry:place:') ? `place:${name.slice('entry:place:'.length)}` : name;
}
