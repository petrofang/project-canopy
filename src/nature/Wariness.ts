/**
 * How each species takes to people: how near it lets a walker come, what it senses with, and what it does
 * about it. Pure data, with sensible defaults by group and size for species nobody has described yet.
 *
 * What the distances rest on (abstracts and pages read while writing this; see WARINESS_SOURCES):
 * - Deer: 96 % of mule deer flushed within 100 m of an off-trail walker; the chance was still 70 % at 390 m.
 *   White-tails in Vermont's thick, hunted woods are given less because they are seen later.
 * - Bears: brown bears left at 115 ± 94 m when active and 69 ± 47 m when resting; 20 % never left at all.
 * - Wading birds and songbirds: disturbance thresholds are generally under 100 m, small rodents about 50 m;
 *   100 m is the recommended set-back for wading bird colonies.
 * - Birds: larger species flush farther out, and birds near the ground sooner than those high up.
 * - Owls at their roost let people within 4 to 7 m.
 * No figure was found for a species marked `measured: false`; its distance is judged from relatives, size
 * and habits, and should be read as an estimate.
 */
import type { FaunaRecord } from './types';
import type { Season } from '../sim/Types';
import type { SenseReach } from './Senses';

export const WARINESS_SOURCES: Record<string, string> = {
  fear: 'Stankowich & Blumstein 2005, Fear in animals, Proc. R. Soc. B 272. https://doi.org/10.1098/rspb.2005.3251',
  ungulates: 'Stankowich 2008, Ungulate flight responses to human disturbance, Biol. Conserv. 141. https://doi.org/10.1016/j.biocon.2008.06.026',
  deer: 'Taylor & Knight 2003, Wildlife responses to recreation, Ecol. Appl. 13. https://doi.org/10.1890/1051-0761(2003)13[951:wrtraa]2.0.co;2',
  flagging: 'Hirth & McCullough 1977, Evolution of alarm signals in ungulates, Am. Nat. 111. https://doi.org/10.1086/283136',
  bear: 'Moen et al. 2012, Behaviour of solitary adult Scandinavian brown bears when approached by humans on foot, PLoS ONE 7. https://doi.org/10.1371/journal.pone.0031699',
  birds: 'Blumstein 2006, Developing an evolutionary ecology of fear, Anim. Behav. 71. https://doi.org/10.1016/j.anbehav.2005.05.010',
  montane: 'Gutzwiller et al. 1998, Bird tolerance to human intrusion in Wyoming montane forests, Condor 100. https://doi.org/10.2307/1369718',
  waders: 'Rodgers & Smith 1995, Set-back distances to protect nesting bird colonies, Conserv. Biol. 9. https://doi.org/10.1046/j.1523-1739.1995.09010089.x',
  thresholds: 'Dertien et al. 2021, Recreation effects on wildlife, Nat. Conserv. 44. https://doi.org/10.3897/natureconservation.44.63270',
  owls: 'Sureshmarimuthu et al. 2021, Flush response of three owl species, J. Threat. Taxa 13. https://doi.org/10.11609/jott.7339.13.11.19500-19508',
  chickadee: 'Templeton et al. 2005, Allometry of alarm calls, Science 308. https://doi.org/10.1126/science.1108841',
  eavesdrop: 'Schmidt et al. 2008, Eastern chipmunks respond to titmouse alarm calls, Behav. Ecol. 19. https://doi.org/10.1093/beheco/arn034',
  chatter: 'Lilly et al. 2019, Eavesdropping grey squirrels infer safety from bird chatter, PLoS ONE 14. https://doi.org/10.1371/journal.pone.0221279',
  song: 'Gutzwiller et al. 1994, Effects of human intrusion on song occurrence, Auk 111. https://doi.org/10.2307/4088502',
};

/** The sound that goes with being alarmed: its own recorded call, or a noise it makes. */
export type AlarmSound = 'call' | 'wings' | 'splash' | 'bound' | 'none';

export interface Wariness extends SenseReach {
  /** Usual distance (m) at which it gives way to someone walking up, averaged over individuals. */
  flight: number;
  /** Spread between individuals (standard deviation of the logarithm). */
  spread: number;
  /** How far the hush must fall before it goes about its business again: 1 never minded, 0.1 the very last. */
  settles: number;
  /** Most it ever gets used to one quiet watcher in a sitting. */
  tames: number;
  /** Trusts to stillness until the last moment. */
  holds: boolean;
  /** Warns everything in earshot when it finds a person. */
  sentinel: boolean;
  alarm: AlarmSound;
  /** Changes with the year: rut, young, nesting, molt. Multiplies the flight distance. */
  seasons: Partial<Record<Season, number>>;
  /** How often it lets itself be met at all, beside commoner and bolder animals of the same abundance. */
  shows: number;
  /** Whether a published distance for it or a close relative lies behind `flight`. */
  measured: boolean;
  /** Key into WARINESS_SOURCES. */
  source: string;
}

type Row = Partial<Wariness> & { flight: number };

const songbird = (flight: number, o: Partial<Wariness> = {}): Row => ({ flight, source: 'montane', ...o });
const nesting = { spring: 0.85, summer: 0.8 };

const TABLE: Record<string, Row> = {
  // Does with fawns are touchier; bucks in the November rut and deer yarded up in deep snow less so.
  white_tailed_deer: { flight: 66, shows: 0.8, sight: 125, hearing: 95, scent: 190, eyes: 'both', settles: 0.2, tames: 0.5, alarm: 'call', seasons: { spring: 1.15, summer: 1.1, autumn: 0.9, winter: 0.85 }, measured: true, source: 'deer' },
  // Poor eyes, superb nose and ears. Bulls in the rut hold their ground, which is not friendliness.
  moose: { flight: 42, shows: 0.2, sight: 65, hearing: 110, scent: 210, eyes: 'both', settles: 0.24, tames: 0.45, alarm: 'bound', seasons: { spring: 1.25, autumn: 0.75 }, source: 'ungulates' },
  black_bear: { flight: 78, shows: 0.16, sight: 85, hearing: 95, scent: 260, eyes: 'both', settles: 0.16, tames: 0.4, spread: 0.5, alarm: 'bound', seasons: { spring: 1.1, autumn: 0.85 }, measured: true, source: 'bear' },
  red_fox: { flight: 72, shows: 0.45, sight: 105, hearing: 130, scent: 120, eyes: 'night', settles: 0.18, tames: 0.45, alarm: 'none', source: 'thresholds' },
  bobcat: { flight: 74, shows: 0.18, sight: 115, hearing: 120, scent: 45, eyes: 'night', settles: 0.14, tames: 0.35, alarm: 'none', source: 'thresholds' },
  fisher: { flight: 45, shows: 0.2, sight: 45, hearing: 75, scent: 80, eyes: 'both', settles: 0.2, tames: 0.4, alarm: 'none', source: 'thresholds' },
  american_marten: { flight: 20, shows: 0.35, sight: 40, hearing: 60, scent: 60, eyes: 'both', settles: 0.3, tames: 0.6, alarm: 'none', source: 'thresholds' },
  american_mink: { flight: 18, shows: 0.5, sight: 26, hearing: 45, scent: 45, eyes: 'both', settles: 0.32, tames: 0.6, alarm: 'splash', source: 'thresholds' },
  river_otter: { flight: 38, shows: 0.5, sight: 45, hearing: 60, scent: 70, eyes: 'both', settles: 0.25, tames: 0.6, alarm: 'splash', source: 'thresholds' },
  // Weak eyes; it works by nose and ear, and slaps the water at a wrong note in either.
  american_beaver: { flight: 32, sight: 26, hearing: 55, scent: 95, eyes: 'night', settles: 0.25, tames: 0.65, alarm: 'call', source: 'thresholds' },
  snowshoe_hare: { flight: 8, shows: 0.5, sight: 38, hearing: 65, scent: 30, eyes: 'both', settles: 0.3, tames: 0.5, holds: true, alarm: 'none', source: 'thresholds' },
  // Quills instead of caution, and it hardly sees past its own nose.
  porcupine: { flight: 5, shows: 0.12, sight: 9, hearing: 14, scent: 16, eyes: 'night', settles: 0.7, tames: 0.8, alarm: 'none', source: 'fear' },
  red_squirrel: { flight: 8, sight: 32, hearing: 34, scent: 5, eyes: 'day', settles: 0.55, tames: 0.8, sentinel: true, alarm: 'call', source: 'chatter' },
  eastern_chipmunk: { flight: 6, sight: 22, hearing: 26, scent: 4, eyes: 'day', settles: 0.5, tames: 0.85, sentinel: true, alarm: 'call', source: 'eavesdrop' },
  little_brown_bat: { flight: 2, sight: 3, hearing: 8, scent: 0, eyes: 'night', settles: 1, tames: 0, alarm: 'none', source: 'fear' },

  wild_turkey: { flight: 70, shows: 0.5, sight: 150, hearing: 85, scent: 0, eyes: 'day', settles: 0.18, tames: 0.4, alarm: 'call', seasons: { spring: 0.85 }, source: 'birds' },
  great_blue_heron: { flight: 58, sight: 115, hearing: 45, scent: 0, eyes: 'both', settles: 0.22, tames: 0.5, spread: 0.5, alarm: 'call', measured: true, source: 'waders' },
  // Molting drakes cannot fly for weeks in summer and slip away early.
  wood_duck: { flight: 55, sight: 100, hearing: 60, scent: 0, eyes: 'both', settles: 0.24, tames: 0.45, alarm: 'call', seasons: { summer: 1.25 }, source: 'waders' },
  belted_kingfisher: { flight: 38, sight: 75, hearing: 35, scent: 0, eyes: 'day', settles: 0.35, tames: 0.4, sentinel: true, alarm: 'call', source: 'birds' },
  pileated_woodpecker: { flight: 24, shows: 0.6, sight: 48, hearing: 45, scent: 0, eyes: 'day', settles: 0.35, tames: 0.6, alarm: 'call', source: 'birds' },
  yellow_bellied_sapsucker: songbird(10, { settles: 0.45, seasons: nesting }),
  barred_owl: { flight: 13, shows: 0.5, sight: 60, hearing: 90, scent: 0, eyes: 'night', settles: 0.35, tames: 0.7, alarm: 'none', source: 'owls' },
  common_raven: { flight: 60, sight: 160, hearing: 60, scent: 0, eyes: 'day', settles: 0.6, tames: 0.4, alarm: 'call', source: 'birds' },
  broad_winged_hawk: { flight: 40, sight: 120, hearing: 45, scent: 0, eyes: 'day', settles: 0.4, tames: 0.4, alarm: 'call', seasons: { summer: 1.2 }, source: 'thresholds' },
  // Sits until almost stepped on, then goes off like a firework.
  ruffed_grouse: { flight: 9, shows: 0.7, sight: 34, hearing: 45, scent: 0, eyes: 'day', settles: 0.25, tames: 0.5, holds: true, alarm: 'wings', seasons: { spring: 0.75, summer: 0.75 }, source: 'birds' },
  spruce_grouse: { flight: 3.5, shows: 0.6, sight: 14, hearing: 20, scent: 0, eyes: 'day', settles: 0.6, tames: 0.9, holds: true, alarm: 'wings', source: 'birds' },
  american_woodcock: { flight: 4, sight: 24, hearing: 30, scent: 0, eyes: 'both', settles: 0.35, tames: 0.6, holds: true, alarm: 'wings', source: 'birds' },
  bobolink: songbird(20, { sight: 45, settles: 0.4, seasons: { summer: 1.1 } }),
  american_pipit: songbird(16, { sight: 35 }),
  hermit_thrush: songbird(11, { settles: 0.36, seasons: nesting }),
  wood_thrush: songbird(13, { settles: 0.32, seasons: nesting }),
  veery: songbird(12, { settles: 0.34, seasons: nesting }),
  bicknells_thrush: songbird(14, { settles: 0.28, seasons: nesting }),
  winter_wren: songbird(6, { settles: 0.5, sentinel: true, alarm: 'call' }),
  black_capped_chickadee: songbird(2.6, { sight: 22, settles: 0.75, tames: 0.95, sentinel: true, alarm: 'call', source: 'chickadee', seasons: { winter: 0.75 } }),
  boreal_chickadee: songbird(3.2, { sight: 20, settles: 0.7, tames: 0.9, sentinel: true, alarm: 'call' }),
  canada_jay: songbird(2.8, { sight: 45, settles: 0.85, tames: 0.95, sentinel: true, alarm: 'call', source: 'birds' }),
  blue_jay: songbird(17, { sight: 60, hearing: 50, settles: 0.5, sentinel: true, alarm: 'call', source: 'birds' }),
  american_robin: songbird(10, { sight: 32, settles: 0.5, sentinel: true, alarm: 'call', source: 'birds', seasons: nesting }),
  // Shot at for generations, and it has not forgotten.
  american_crow: { flight: 48, sight: 150, hearing: 60, scent: 0, eyes: 'day', settles: 0.5, tames: 0.3, sentinel: true, alarm: 'call', source: 'birds' },
  white_breasted_nuthatch: songbird(4.5, { settles: 0.65, tames: 0.85, sentinel: true, alarm: 'call' }),
  red_breasted_nuthatch: songbird(3, { settles: 0.7, tames: 0.9, sentinel: true, alarm: 'call' }),
  mourning_dove: songbird(15, { sight: 40, alarm: 'wings', source: 'birds' }),
  red_tailed_hawk: { flight: 65, sight: 180, hearing: 50, scent: 0, eyes: 'day', settles: 0.35, tames: 0.3, shows: 0.7, alarm: 'call', source: 'thresholds' },
  bald_eagle: { flight: 130, sight: 260, hearing: 60, scent: 0, eyes: 'day', settles: 0.2, tames: 0.2, alarm: 'none', source: 'thresholds' },
  great_horned_owl: { flight: 24, sight: 90, hearing: 110, scent: 0, eyes: 'night', settles: 0.3, tames: 0.5, shows: 0.5, alarm: 'none', source: 'owls' },
  northern_saw_whet_owl: { flight: 3, sight: 20, hearing: 60, scent: 0, eyes: 'night', settles: 0.6, tames: 0.9, alarm: 'none', source: 'owls' },
  mallard: { flight: 40, sight: 90, hearing: 55, scent: 0, eyes: 'both', settles: 0.32, tames: 0.6, alarm: 'call', source: 'waders' },
  canada_goose: { flight: 42, sight: 120, hearing: 60, scent: 0, eyes: 'both', settles: 0.35, tames: 0.6, alarm: 'call', seasons: { spring: 0.6 }, source: 'waders' },
  coyote: { flight: 95, shows: 0.3, sight: 140, hearing: 150, scent: 200, eyes: 'night', settles: 0.12, tames: 0.3, alarm: 'none', source: 'thresholds' },
  eastern_gray_squirrel: { flight: 11, sight: 40, hearing: 38, scent: 6, eyes: 'day', settles: 0.5, tames: 0.85, sentinel: true, alarm: 'call', source: 'chatter' },
  // Never far from the burrow, and off down it with a whistle.
  woodchuck: { flight: 30, sight: 80, hearing: 60, scent: 20, eyes: 'day', settles: 0.3, tames: 0.6, alarm: 'call', source: 'thresholds' },
  raccoon: { flight: 20, sight: 28, hearing: 60, scent: 50, eyes: 'night', settles: 0.35, tames: 0.7, alarm: 'none', source: 'thresholds' },
  // It has little to fear, and knows it.
  striped_skunk: { flight: 6, sight: 9, hearing: 22, scent: 30, eyes: 'night', settles: 0.7, tames: 0.8, alarm: 'none', source: 'fear' },
  painted_turtle: { flight: 13, sight: 34, hearing: 6, scent: 0, eyes: 'day', settles: 0.5, tames: 0.6, alarm: 'splash', source: 'fear' },
  dark_eyed_junco: songbird(8, { settles: 0.5 }),
  white_throated_sparrow: songbird(8, { settles: 0.48 }),
};

/** Kinds that raise the alarm, by name, so that new species join in without a row of their own. */
const SENTINELS = /jay|chickadee|squirrel|chipmunk|wren|nuthatch|titmouse|crow|robin|kingbird|killdeer/;

function defaults(r: FaunaRecord, wary: number): Wariness {
  const cm = r.lengthCm;
  const base: Wariness = {
    flight: wary, sight: wary * 2, hearing: wary * 1.2, scent: 0, eyes: 'both', spread: 0.35, settles: 0.45, tames: 0.6,
    holds: false, sentinel: SENTINELS.test(r.id), alarm: 'none', seasons: {}, shows: 1, measured: false, source: 'fear',
  };
  // Between what whoever described it guessed and what its size would suggest.
  const blend = (bySize: number): number => Math.sqrt(Math.max(1, wary * 1.6) * bySize);
  switch (r.group) {
    case 'bird': {
      const flight = blend(5 * (cm / 13) ** 1.15);
      return { ...base, flight, sight: Math.max(24, flight * 2), hearing: Math.max(24, flight), eyes: r.active.includes('day') ? 'day' : 'night', alarm: base.sentinel || r.call?.pattern === 'chatter' ? 'call' : 'none', source: 'birds' };
    }
    case 'mammal': {
      const flight = blend(5 * (cm / 15) ** 1.1);
      return { ...base, flight, sight: Math.max(16, flight * 1.6), hearing: Math.max(22, flight * 1.5), scent: Math.max(6, flight * 1.4), eyes: r.active.includes('night') ? 'night' : 'both', settles: Math.max(0.16, 0.5 - cm / 300), alarm: base.sentinel ? 'call' : 'none', source: 'thresholds' };
    }
    case 'amphibian':
      // Frogs feel footfalls through the ground and fall silent long before they jump.
      return { ...base, sight: wary * 1.8, hearing: 9, scent: 0, eyes: 'night', settles: 0.5, tames: 0.8, alarm: 'splash' };
    case 'reptile':
      return { ...base, sight: wary * 2.2, hearing: 5, scent: 2, eyes: 'day', settles: 0.7 };
    case 'fish':
      return { ...base, sight: wary * 2, hearing: wary * 2, settles: 0.8, tames: 0.8 };
    default:
      return { ...base, sight: wary * 1.6, hearing: 0, settles: 1, tames: 0.3 };
  }
}

const cache = new Map<string, Wariness>();

/** @param wary the older single figure from the traits table, used where nothing better is known */
export function warinessOf(record: FaunaRecord, wary: number): Wariness {
  let w = cache.get(record.id);
  if (!w) {
    const row = TABLE[record.id];
    w = { ...defaults(record, wary), ...row };
    if (row && row.sight === undefined) w.sight = Math.max(18, row.flight * 2.1);
    if (row && row.hearing === undefined) w.hearing = Math.max(20, row.flight * 1.6);
    cache.set(record.id, w);
  }
  return w;
}

/* ---------------------------------------------------------------- eyeshine */

/**
 * Colour thrown back by the eyes of night-going animals in a light. The colours are those usually given in
 * field guides from memory, not measured: they vary with the angle, the animal and the lamp.
 */
const SHINE: Array<[RegExp, number]> = [
  [/deer/, 0xf2f0d8], [/moose/, 0xf0d9c0], [/fox|coyote/, 0xd8f5c8], [/bobcat|lynx/, 0xf4e6a0], [/raccoon/, 0xf7e08a],
  [/bear/, 0xf0b070], [/otter|mink/, 0xc8d890], [/fisher|marten|weasel|ermine/, 0xb0f0c0], [/hare|rabbit/, 0xff8a80], [/porcupine/, 0xff6a48],
  [/skunk|opossum/, 0xf0c878], [/flying_squirrel/, 0xffb070], [/owl/, 0xff7a50], [/woodcock|nighthawk|whip/, 0xff8850], [/frog|toad/, 0xb8f0b0], [/wolf_spider|fishing_spider/, 0xb0e8e0],
];

export const eyeshine = (id: string): number | null => SHINE.find(([re]) => re.test(id))?.[1] ?? null;

/* ---------------------------------------------------------------- lessons */

/** Things worth being told once, when they first happen to the player. */
export const LESSONS = {
  wind: 'The wind is at your back. Everything downwind knows you are here.',
  scented: 'It never saw you. It caught your scent on the wind. Come at animals with the wind in your face.',
  noticed: 'Its head is up: it has noticed something. Keep still until it goes back to what it was doing.',
  heard: 'Something heard you coming. Moss and wet ground are quiet underfoot; dry leaves are not.',
  haste: 'It was gone before you got near. Crouch and go slowly, a few steps at a time.',
  scolded: 'You are being announced. Jays, squirrels, chickadees and wrens tell the whole wood about you.',
  flag: 'A raised white tail says: I have seen you, and I am faster than you are.',
  hush: 'The woods went quiet when you came. Keep still and give them two or three minutes. In real woods it takes nearer ten.',
  waking: 'Voices are starting up again. The bold ones come back first, the shy ones last.',
  dazzled: 'The white light holds it for a moment, then drives it off. Few animals mind red.',
} as const;
export type LessonId = keyof typeof LESSONS;
