/**
 * The craft of finding small, shy things: not where they are, but what kind of spot they would choose, what grows
 * beside them, and when they are about. Each remark is something a person who knew the creature would notice
 * standing there. Pure logic.
 */
import type { Season } from '../sim/Types';
import type { HabitatId } from './types';

/** What there is to go by where the player stands. */
export interface Surroundings {
  habitat: HabitatId;
  season: Season;
  hour: number;
  raining: boolean;
  tempC: number;
  /** Trunks close by. */
  trunks: ReadonlyArray<{ id: string; cm: number; distance: number }>;
  /** Plants and lichens growing within a few steps, by id. */
  plants: ReadonlySet<string>;
  /** Metres to the edge of a rotten limb that could be rolled over, or null. */
  log: number | null;
}

/** Something to go on. `key` keeps it from being said twice. */
export interface Remark {
  key: string;
  text: string;
}

const NEEDLES = /hemlock|spruce|fir|pine|tamarack/;
const DAMP: ReadonlySet<HabitatId> = new Set<HabitatId>(['hemlock_ravine', 'rich_cove', 'stream', 'alder_bank']);
/** Trunk (cm) at which bark is old and rough enough to hold a big lichen. */
export const OLD_BARK_CM = 36;

const isNight = (hour: number) => hour >= 19.5 || hour < 5;

function lungwort(s: Surroundings): Remark | null {
  const broad = s.trunks.filter((t) => !NEEDLES.test(t.id));
  const giant = broad.find((t) => t.cm >= OLD_BARK_CM && t.distance < 4.5);
  if (giant && DAMP.has(s.habitat)) return { key: 'giant', text: 'A broad-leaved trunk, very old, in damp air. If it is anywhere, it is on trees like this one. Go all the way round it, looking from your knees to a little over your head.' };
  if (s.trunks.length > 4 && broad.length === 0) return { key: 'needles', text: 'Nothing but hemlock just here, and hemlock is the wrong bark. Look between them for the old birches and maples.' };
  if (broad.length > 2 && broad.every((t) => t.cm < 32)) return { key: 'young', text: 'These are too young. It takes a tree the best part of a century to grow bark it cares for.' };
  return null;
}

function diapensia(s: Surroundings): Remark | null {
  if (s.habitat === 'krummholz') return { key: 'sheltered', text: 'Too sheltered here. Anything that hides in the scrub gets buried in snow, and overtopped. Go where the wind has scoured the ground to gravel.' };
  if (s.habitat !== 'alpine') return null;
  if (s.plants.has('bigelows_sedge') && !s.plants.has('mountain_cranberry') && !s.plants.has('map_lichen')) return { key: 'sedge', text: 'Grass this thick would smother it. Look for barer ground, with stones showing.' };
  if (s.plants.has('mountain_cranberry') || s.plants.has('map_lichen')) return { key: 'company', text: `Bare stones, and nothing over your ankle. This is the company it keeps. Get low, and look for a tight green dome no bigger than a hat${s.season === 'summer' ? ', perhaps with white bells on it' : ''}.` };
  return null;
}

function pitcher(s: Surroundings): Remark | null {
  if (s.habitat !== 'bog') return null;
  if (s.plants.has('round_leaved_sundew') || s.plants.has('cotton_grass')) return { key: 'wet', text: 'The moss is at its wettest here, and something small and sticky already makes its living in it. The big hunter wants the same ground. Look for dark red jugs, sunk to the lip in moss.' };
  if (s.trunks.length > 2) return { key: 'edge', text: 'It is shady at the edge, and a little drier. The plants that eat flies want full sun and wet feet. Go further in, gently.' };
  return null;
}

function salamander(s: Surroundings): Remark | null {
  if (s.season === 'winter') return { key: 'winter', text: 'They are deep underground now, in old mouse tunnels, below the frost. The first warm rain of spring brings them up.' };
  if (!isNight(s.hour)) {
    if (s.log !== null && s.log < 2.4) return { key: 'log', text: 'A rotten limb, damp underneath. By day they lie under wood like this. Look at it and hold <kbd>V</kbd> to roll it over. Gently, and it goes back as you found it.' };
    return { key: 'day', text: 'By day they keep under fallen wood and wet leaves. Try the rotten limbs a little way back from the water.' };
  }
  if (s.season !== 'spring') return { key: 'late', text: 'The great walk to the pool is over for the year. A few still hunt on wet nights; by day look under fallen wood.' };
  if (s.raining && s.tempC > 4) return { key: 'rain', text: 'Rain, and mild. This is the weather that brings them up. Walk slowly, light on the ground, and mind your feet.' };
  return { key: 'dry', text: `Dry tonight${s.tempC <= 4 ? ', and cold' : ''}. One or two may be about close to the water. For the whole hillside, wait for a night of rain that is warm enough to stand in.` };
}

const SENSES: Record<string, (s: Surroundings) => Remark | null> = { lungwort, diapensia, pitcher_plant: pitcher, spotted_salamander: salamander };

/** Clues that can be looked for by more than luck. */
export const SOUGHT: readonly string[] = Object.keys(SENSES);

/** What somebody who knew the creature would say of this spot, or null when it says nothing either way. */
export const remarkOn = (clue: string, s: Surroundings): Remark | null => SENSES[clue]?.(s) ?? null;

/** Limbs that have a salamander under them on a given day. */
const AT_HOME = 3;

/** Which of `n` limbs somebody lies under today. It is never none: whoever rolls them all is not sent away. */
export function limbsLivedUnder(day: number, n: number): Set<number> {
  const draw = (i: number) => {
    const h = Math.sin((i + 1) * 127.1 + Math.floor(day) * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  return new Set(Array.from({ length: n }, (_, i) => i).sort((a, b) => draw(a) - draw(b)).slice(0, AT_HOME));
}
