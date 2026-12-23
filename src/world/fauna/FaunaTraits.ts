/** How each species moves, where it keeps itself and how it takes to people. Pure data. */
import type { FaunaRecord } from '../../nature/types';

/** Where an animal normally stays. */
export type Niche = 'ground' | 'tree' | 'trunk' | 'stem' | 'shore' | 'surface' | 'underwater' | 'air' | 'sky' | 'web';

export type Escape = 'fly' | 'run' | 'climb' | 'dive' | 'leap' | 'freeze';

export interface Traits {
  niche: Niche;
  /** Ground, air and water speeds (m/s); 0 when it cannot. */
  walk: number;
  run: number;
  fly: number;
  swim: number;
  escape: Escape;
  /** How near (m) an upright walker can come before it leaves. */
  wary: number;
  group: [number, number];
  /** Usual perch, flight or web height above ground (m). */
  height: [number, number];
  /** Flyers that settle on bark rather than on stems or the ground. */
  onBark: boolean;
  /** Tree birds that come down to feed. */
  groundFeeder: boolean;
  /** Deepest water (m) it will stand in. */
  wade: number;
  /** Shallowest water (m) it can swim in. */
  float: number;
  /** At home on land and in water. */
  amphibious: boolean;
  /** 0 indifferent to the brook – 1 gone when it is badly degraded. */
  waterNeed: number;
  /** Small creatures are placed close enough to be found. */
  near: number;
  /** Stays out in rain, or even prefers it. */
  rain: number;
  /** Can still be found, asleep or hiding, at the wrong hour (relative abundance). */
  roosts: number;
  sings: boolean;
}

const BASE: Traits = {
  niche: 'ground',
  walk: 0.6,
  run: 3,
  fly: 0,
  swim: 0,
  escape: 'run',
  wary: 14,
  group: [1, 1],
  height: [0, 0],
  onBark: false,
  groundFeeder: false,
  wade: 0,
  float: 0.12,
  amphibious: false,
  waterNeed: 0,
  near: 60,
  rain: 0.8,
  roosts: 0.1,
  sings: false,
};

const songbird = (o: Partial<Traits> = {}): Partial<Traits> => ({ niche: 'tree', walk: 0.35, run: 0.6, fly: 8, escape: 'fly', wary: 7, height: [2, 7], near: 45, rain: 0.45, roosts: 0.12, sings: true, ...o });
const groundBird = (o: Partial<Traits> = {}): Partial<Traits> => ({ niche: 'ground', walk: 0.45, run: 1.6, fly: 11, escape: 'fly', wary: 9, near: 50, rain: 0.6, sings: true, ...o });
const mammal = (o: Partial<Traits> = {}): Partial<Traits> => ({ rain: 0.8, roosts: 0.12, ...o });
const amphibian = (o: Partial<Traits> = {}): Partial<Traits> => ({ niche: 'ground', walk: 0.05, run: 0.12, escape: 'freeze', wary: 1.2, near: 24, rain: 2.2, roosts: 0.05, waterNeed: 0.5, ...o });
const frog = (o: Partial<Traits> = {}): Partial<Traits> => amphibian({ niche: 'shore', walk: 0.35, run: 1.6, swim: 0.7, escape: 'leap', wary: 2.6, sings: true, group: [1, 2], amphibious: true, float: 0.05, ...o });
const flutterer = (o: Partial<Traits> = {}): Partial<Traits> => ({ niche: 'air', fly: 1.6, escape: 'fly', wary: 1.8, height: [0.4, 1.8], near: 26, rain: 0, roosts: 0.05, ...o });
const swimmer = (o: Partial<Traits> = {}): Partial<Traits> => ({ niche: 'underwater', swim: 0.5, escape: 'dive', wary: 2.2, near: 24, rain: 1, roosts: 0.3, waterNeed: 1, float: 0.05, ...o });

const TRAITS: Record<string, Partial<Traits>> = {
  hermit_thrush: songbird({ groundFeeder: true, height: [1, 5] }),
  wood_thrush: songbird({ groundFeeder: true }),
  veery: songbird({ groundFeeder: true, height: [1, 4] }),
  bicknells_thrush: songbird({ groundFeeder: true, height: [1, 3.5], wary: 10 }),
  black_throated_blue_warbler: songbird({ height: [1.2, 5], wary: 5 }),
  black_throated_green_warbler: songbird({ height: [4, 11], wary: 5 }),
  ovenbird: songbird({ groundFeeder: true, height: [1, 4] }),
  winter_wren: songbird({ groundFeeder: true, height: [0.5, 2.5], wary: 5 }),
  white_throated_sparrow: songbird({ groundFeeder: true, height: [1, 4], group: [1, 3] }),
  dark_eyed_junco: songbird({ groundFeeder: true, height: [1, 5], group: [2, 5] }),
  boreal_chickadee: songbird({ group: [2, 4], wary: 3.5 }),
  black_capped_chickadee: songbird({ group: [3, 5], wary: 3 }),
  canada_jay: songbird({ group: [1, 3], wary: 2.5, fly: 7, height: [2, 6] }),
  bobolink: songbird({ niche: 'stem', height: [0.7, 1.2], wary: 11, group: [1, 3] }),
  american_pipit: groundBird({ group: [1, 4], walk: 0.5 }),
  barred_owl: songbird({ height: [4, 8], wary: 10, fly: 7, near: 70, rain: 0.3, roosts: 0.5 }),
  belted_kingfisher: songbird({ height: [2, 5], wary: 18, fly: 11, waterNeed: 0.7, near: 70 }),
  pileated_woodpecker: songbird({ niche: 'trunk', height: [1.5, 9], wary: 14, fly: 9, near: 70 }),
  yellow_bellied_sapsucker: songbird({ niche: 'trunk', height: [1.5, 7], wary: 7 }),
  spruce_grouse: groundBird({ wary: 2.5, walk: 0.35 }),
  ruffed_grouse: groundBird({ wary: 8, fly: 14 }),
  american_woodcock: groundBird({ wary: 4, walk: 0.25, fly: 9 }),
  wild_turkey: groundBird({ wary: 24, walk: 0.8, run: 5.5, group: [3, 6], escape: 'run', near: 95 }),
  great_blue_heron: groundBird({ niche: 'shore', wade: 0.45, wary: 26, walk: 0.35, fly: 9, near: 90, waterNeed: 0.7, rain: 0.8 }),
  wood_duck: groundBird({ niche: 'surface', swim: 0.55, wary: 22, fly: 15, group: [1, 3], waterNeed: 0.6, float: 0.12, near: 80 }),
  common_raven: songbird({ niche: 'sky', fly: 9, height: [22, 42], group: [1, 2], near: 90, rain: 0.6 }),
  broad_winged_hawk: songbird({ niche: 'sky', fly: 8, height: [28, 50], near: 90, rain: 0 }),

  moose: mammal({ walk: 1.1, run: 7, wary: 24, wade: 0.9, near: 95 }),
  white_tailed_deer: mammal({ walk: 0.9, run: 9, wary: 28, group: [1, 4], near: 95 }),
  black_bear: mammal({ walk: 0.9, run: 7, wary: 30, near: 95 }),
  american_beaver: mammal({ niche: 'surface', walk: 0.4, run: 1.2, swim: 0.8, escape: 'dive', wary: 16, amphibious: true, float: 0.2, group: [1, 2], waterNeed: 0.5, near: 70 }),
  river_otter: mammal({ niche: 'surface', walk: 1.1, run: 3.5, swim: 1.4, escape: 'dive', wary: 18, amphibious: true, float: 0.15, group: [1, 3], waterNeed: 0.85, near: 80 }),
  american_mink: mammal({ niche: 'shore', walk: 1.0, run: 3.2, swim: 0.8, wary: 12, amphibious: true, float: 0.12, waterNeed: 0.7 }),
  fisher: mammal({ walk: 1.3, run: 5, wary: 22, escape: 'climb', near: 80 }),
  american_marten: mammal({ walk: 1.2, run: 4.5, wary: 14, escape: 'climb' }),
  snowshoe_hare: mammal({ walk: 0.7, run: 9, wary: 8 }),
  red_fox: mammal({ walk: 1.4, run: 9, wary: 30, near: 90 }),
  bobcat: mammal({ walk: 1.0, run: 9, wary: 32, near: 90 }),
  porcupine: mammal({ walk: 0.35, run: 0.8, wary: 4, escape: 'climb' }),
  red_squirrel: mammal({ walk: 0.9, run: 4, wary: 6, escape: 'climb', sings: true, near: 45 }),
  eastern_chipmunk: mammal({ walk: 0.8, run: 3.6, wary: 5, sings: true, near: 40 }),
  little_brown_bat: mammal({ niche: 'air', onBark: true, fly: 6, escape: 'fly', wary: 2.5, height: [2.5, 7], rain: 0, group: [1, 3], roosts: 0.02, waterNeed: 0.4, near: 45 }),

  spotted_salamander: amphibian(),
  red_backed_salamander: amphibian({ walk: 0.03, waterNeed: 0 }),
  eastern_newt: amphibian({ walk: 0.03 }),
  wood_frog: frog({ niche: 'ground', group: [1, 3] }),
  spring_peeper: frog({ group: [2, 4], wary: 2.2 }),
  gray_treefrog: frog({ niche: 'trunk', height: [0.7, 2], walk: 0.05, escape: 'freeze', waterNeed: 0.3 }),
  green_frog: frog({ wary: 3.2, group: [1, 3] }),
  wood_turtle: { niche: 'shore', walk: 0.07, run: 0.1, escape: 'freeze', wary: 3, near: 30, waterNeed: 0.7, rain: 1, roosts: 0.05 },
  garter_snake: { niche: 'ground', walk: 0.18, run: 1, wary: 2.6, near: 26, rain: 0.2, roosts: 0.05 },
  blacknose_dace: swimmer({ group: [3, 5] }),
  slimy_sculpin: swimmer({ swim: 0.35, wary: 1.2 }),

  mourning_cloak: flutterer({ fly: 2.6, onBark: true }),
  canadian_tiger_swallowtail: flutterer({ fly: 2.4, height: [0.8, 3], group: [1, 3] }),
  white_mountain_arctic: flutterer({ height: [0.1, 0.5], fly: 2 }),
  bog_copper: flutterer({ height: [0.2, 0.6], fly: 1.1, group: [1, 3] }),
  luna_moth: flutterer({ onBark: true, height: [1, 3.5], fly: 1.8 }),
  ebony_jewelwing: flutterer({ height: [0.4, 1.3], fly: 1.3, group: [1, 3], waterNeed: 0.8 }),
  common_green_darner: flutterer({ height: [0.6, 2.4], fly: 5, wary: 3, group: [1, 2], waterNeed: 0.5 }),
  eastern_firefly: flutterer({ height: [0.5, 1.8], fly: 0.6, roosts: 0, group: [4, 7], waterNeed: 0.25, near: 40 }),
  march_brown_mayfly: flutterer({ height: [0.4, 1.8], fly: 0.7, group: [2, 4], waterNeed: 1 }),
  tricolored_bumble_bee: flutterer({ height: [0.3, 0.9], fly: 1.8, wary: 0.8, group: [1, 3] }),
  six_spotted_tiger_beetle: { niche: 'ground', walk: 0.12, run: 0.5, fly: 2, escape: 'fly', wary: 1.8, near: 20, rain: 0, roosts: 0 },
  water_strider: { niche: 'surface', swim: 0.45, escape: 'run', wary: 1.4, group: [2, 5], near: 24, float: 0.02, rain: 0.2, roosts: 0.2, waterNeed: 0.4 },
  fairy_shrimp: swimmer({ swim: 0.06, wary: 0.5, group: [3, 6], waterNeed: 0.6 }),
  garden_orbweaver: { niche: 'web', escape: 'freeze', wary: 1, height: [0.55, 0.8], near: 24, rain: 0.6, roosts: 0.6 },

  blue_jay: songbird({ groundFeeder: true, height: [2.5, 9], group: [1, 4], wary: 13, fly: 8, near: 65 }),
  american_robin: songbird({ groundFeeder: true, height: [2, 8], group: [1, 3], wary: 8, near: 60 }),
  american_goldfinch: songbird({ niche: 'stem', height: [0.7, 1.3], group: [2, 5], wary: 7 }),
  white_breasted_nuthatch: songbird({ niche: 'trunk', height: [1.4, 7], group: [1, 2], wary: 4.5, near: 50 }),
  red_breasted_nuthatch: songbird({ niche: 'trunk', height: [1.5, 9], group: [1, 2], wary: 3 }),
  downy_woodpecker: songbird({ niche: 'trunk', height: [1.2, 6], wary: 5, near: 50 }),
  hairy_woodpecker: songbird({ niche: 'trunk', height: [1.6, 9], wary: 9, near: 60 }),
  red_winged_blackbird: songbird({ niche: 'stem', height: [0.9, 1.3], group: [1, 4], wary: 12, fly: 9, near: 65 }),
  song_sparrow: songbird({ groundFeeder: true, height: [0.8, 2.6], wary: 6 }),
  american_crow: songbird({ groundFeeder: true, height: [6, 14], group: [2, 5], wary: 32, walk: 0.5, fly: 10, near: 90, rain: 0.7 }),
  red_tailed_hawk: songbird({ niche: 'sky', fly: 9, height: [32, 60], wary: 34, near: 95, rain: 0.05 }),
  bald_eagle: songbird({ niche: 'sky', fly: 11, height: [35, 65], wary: 60, near: 95, rain: 0.2 }),
  turkey_vulture: songbird({ niche: 'sky', fly: 9, height: [22, 50], group: [1, 3], wary: 30, near: 95, rain: 0, sings: false }),
  // It needs a lake deeper and longer than any pond here, so it is only ever heard far off or seen passing over (see Passage).
  common_loon: groundBird({ niche: 'surface', swim: 0.8, fly: 28, wary: 40, float: 99, near: 90, waterNeed: 0.6 }),
  great_horned_owl: songbird({ height: [5, 11], wary: 16, fly: 8, near: 75, rain: 0.35, roosts: 0.3 }),
  northern_saw_whet_owl: songbird({ height: [1.6, 4], wary: 2.6, fly: 6, near: 50, rain: 0.3, roosts: 0.4 }),
  mallard: groundBird({ niche: 'surface', swim: 0.5, wary: 24, fly: 16, group: [2, 5], waterNeed: 0.5, float: 0.12, near: 85, rain: 1 }),
  canada_goose: groundBird({ niche: 'surface', swim: 0.5, wary: 20, fly: 15, group: [2, 6], waterNeed: 0.3, float: 0.2, near: 95, rain: 1 }),
  ruby_throated_hummingbird: flutterer({ fly: 5, height: [0.7, 2.3], wary: 2.6, near: 34, rain: 0.1, sings: true }),
  mourning_dove: songbird({ groundFeeder: true, height: [2.5, 8], group: [1, 3], wary: 13, fly: 13, near: 60 }),

  coyote: mammal({ walk: 1.5, run: 11, wary: 42, group: [1, 2], near: 95 }),
  eastern_gray_squirrel: mammal({ walk: 0.9, run: 5, wary: 9, escape: 'climb', sings: true, near: 55 }),
  woodchuck: mammal({ walk: 0.5, run: 3.6, wary: 22, sings: true, near: 75, rain: 0.4 }),
  raccoon: mammal({ niche: 'shore', walk: 0.7, run: 4.5, swim: 0.8, wary: 14, escape: 'climb', amphibious: true, float: 0.22, near: 70 }),
  striped_skunk: mammal({ walk: 0.45, run: 2.2, wary: 5, near: 60 }),
  ermine: mammal({ walk: 1.2, run: 4.5, wary: 8, near: 45 }),
  northern_flying_squirrel: mammal({ niche: 'tree', walk: 0.6, run: 2.5, fly: 7, escape: 'fly', wary: 5, height: [3, 9], group: [1, 3], near: 50, sings: true, rain: 0.4, roosts: 0 }),
  deer_mouse: mammal({ walk: 0.5, run: 2.8, wary: 3, near: 26, roosts: 0.02 }),
  meadow_vole: mammal({ walk: 0.4, run: 1.9, wary: 2.6, near: 26 }),
  star_nosed_mole: mammal({ niche: 'shore', walk: 0.3, run: 0.9, swim: 0.5, wary: 1.6, amphibious: true, float: 0.05, near: 26, waterNeed: 0.5, rain: 1.4 }),

  american_toad: frog({ walk: 0.25, run: 0.8, swim: 0.35, wary: 1.6, group: [1, 3], waterNeed: 0.3 }),
  painted_turtle: { niche: 'shore', walk: 0.08, run: 0.3, swim: 0.3, escape: 'leap', wary: 7, group: [1, 4], amphibious: true, float: 0.12, near: 40, waterNeed: 0.5, rain: 0.2, roosts: 0.02 },
  viceroy: flutterer({ fly: 2.3, height: [0.4, 1.6], wary: 2 }),
};

/** Sensible habits for a species nobody has described yet. */
const GROUP_DEFAULTS: Record<FaunaRecord['group'], Partial<Traits>> = {
  bird: songbird(),
  mammal: mammal(),
  amphibian: amphibian(),
  reptile: { walk: 0.15, run: 0.6, wary: 2.5, near: 26, rain: 0.3 },
  fish: swimmer(),
  insect: flutterer(),
  other_invertebrate: { walk: 0.03, run: 0.05, escape: 'freeze', wary: 1, near: 20 },
};

const cache = new Map<string, Traits>();

export function traitsOf(record: FaunaRecord): Traits {
  let t = cache.get(record.id);
  if (!t) {
    t = { ...BASE, ...(TRAITS[record.id] ?? GROUP_DEFAULTS[record.group]) };
    cache.set(record.id, t);
  }
  return t;
}
