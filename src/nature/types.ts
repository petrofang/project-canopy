/**
 * Shared vocabulary of the natural-history layer: the wild species, landscape evidence and places the
 * player can find, and the seams between the systems that place, draw and record them.
 * Everything here is plain data; only rendering modules import three.js.
 */
import type { Season } from '../sim/Types';

export const HABITATS = [
  'stream', 'alder_bank', 'meadow', 'old_field', 'hardwood', 'rich_cove', 'hemlock_ravine',
  'oak_ridge', 'spruce_fir', 'krummholz', 'alpine', 'bog', 'beaver_pond', 'vernal_pool',
] as const;
export type HabitatId = (typeof HABITATS)[number];

export type DayPart = 'dawn' | 'day' | 'dusk' | 'night';

export type PlantForm =
  | 'rosette' | 'stalk' | 'whorl' | 'shrub_low' | 'shrub_tall' | 'fern_vase' | 'fern_carpet' | 'cushion' | 'carpet'
  | 'crust' | 'leafy_lichen' | 'hanging_lichen' | 'cup_lichen' | 'gilled_mushroom' | 'bracket' | 'coral' | 'pitcher'
  | 'cotton_tuft' | 'sedge_clump' | 'vine' | 'tree';

/** One entry of data/flora.json. */
export interface FloraRecord {
  id: string;
  name: string;
  latin: string;
  group: 'tree' | 'shrub' | 'wildflower' | 'fern' | 'moss' | 'lichen' | 'fungus' | 'graminoid';
  form: PlantForm;
  heightCm: number;
  colors: { leaf: string; flower: string | null; fruit: string | null; autumn: string | null };
  flowerShape: 'none' | 'star' | 'bell' | 'spike' | 'umbel' | 'daisy' | 'trillium' | 'slipper' | 'cross' | 'ball' | 'cluster';
  petals: number | null;
  leafShape: 'oval' | 'heart' | 'needle' | 'lance' | 'palmate' | 'frond' | 'scale' | 'round' | 'strap' | 'three_lobed' | 'none';
  habitats: HabitatId[];
  substrate: 'soil' | 'rock' | 'bark' | 'dead_wood' | 'sphagnum' | 'water';
  seasons: Season[];
  bloom: Season[];
  evergreen: boolean;
  ph: [number, number] | null;
  moisture: [number, number];
  light: [number, number];
  idTips: string;
  indicates: string;
  fact: string;
  caution: string | null;
  rarity: number;
  verified: boolean;
  sources: string[];
}

/** One entry of data/fauna.json. */
export interface FaunaRecord {
  id: string;
  name: string;
  latin: string;
  group: 'bird' | 'mammal' | 'amphibian' | 'reptile' | 'fish' | 'insect' | 'other_invertebrate';
  lengthCm: number;
  /** main = back, second = underside, accent = most telling field mark. */
  colors: { main: string; second: string; accent: string };
  habitats: HabitatId[];
  seasons: Season[];
  active: DayPart[];
  diet: string;
  role: string;
  behavior: string;
  idTips: string;
  sign: { kind: 'track' | 'scat' | 'browse' | 'nest' | 'den' | 'burrow' | 'drumming_holes' | 'web' | 'egg_mass' | 'tunnel'; text: string } | null;
  call: CallSpec | null;
  indicates: string;
  fact: string;
  rarity: number;
  verified: boolean;
  sources: string[];
}

export interface CallSpec {
  text: string;
  pattern: 'whistle' | 'trill' | 'buzz' | 'drum' | 'hoot' | 'croak' | 'peep' | 'howl' | 'chatter' | 'flute';
  lowHz: number;
  highHz: number;
  notes: number;
  noteMs: number;
  gapMs: number;
}

/** Every kind of landscape evidence the player can find and read. */
export const EVIDENCE_IDS = [
  'stone_wall_large', 'stone_wall_small', 'barbed_wire_tree', 'cellar_hole', 'dooryard_lilac', 'old_apple', 'wolf_tree',
  'pasture_juniper', 'weeviled_pine', 'smooth_forest_floor', 'even_aged_canopy', 'pillow_and_cradle', 'aligned_deadfalls',
  'snapped_trunk', 'cut_stump', 'decayed_stump', 'coppiced_trunks', 'skid_scars', 'logging_road', 'sugarhouse_ruin',
  'fire_scar', 'charcoal_soil', 'beech_bark_disease', 'bear_claw_marks', 'moose_browse', 'deer_browse_line', 'beaver_stump',
  'beaver_dam', 'drowned_snags', 'ice_storm_crown', 'frost_crack', 'nurse_log', 'stilt_rooted_birch', 'glacial_erratic',
  'glacial_striations', 'talus_slope', 'flag_trees',
] as const;
export type EvidenceId = (typeof EVIDENCE_IDS)[number];

export const PROCESS_IDS = [
  'cultivation', 'pasture', 'logging', 'fire', 'blowdown', 'beaver', 'ice_storm', 'abandonment', 'glaciation', 'disease',
  'wildlife', 'exposure', 'old_growth',
] as const;
export type ProcessId = (typeof PROCESS_IDS)[number];

/** One entry of data/evidence.json. */
export interface EvidenceRecord {
  id: EvidenceId;
  name: string;
  category: 'human' | 'wind' | 'fire' | 'ice' | 'wildlife' | 'water' | 'glacial' | 'disease' | 'succession';
  /** What an observer actually sees. */
  see: string;
  /** What it tells you. */
  means: string;
  /** How to distinguish it from look-alikes. */
  tellApart: string;
  /** How it helps date the event, if it does. */
  dating: string | null;
  supports: ProcessId[];
  rulesOut: ProcessId[];
  verified: boolean;
  sources: string[];
}

export interface ProcessRecord {
  id: ProcessId;
  name: string;
  summary: string;
  /** The combination of clues that identifies it. */
  signature: string;
}

/** What can be written into the logbook. */
export type SubjectKind = 'flora' | 'fauna' | 'evidence' | 'place';

/** Something in the world the player can look at and record. */
export interface Observable {
  kind: SubjectKind;
  id: string;
  /** World position of its centre (m). */
  x: number;
  y: number;
  z: number;
  /** Radius (m) of its visible body, for aiming. */
  radius: number;
  /** What it is doing or showing right now, e.g. "in bloom", "singing", "tracks". */
  state?: string;
}

/** One dated field record. */
export interface Observation {
  kind: SubjectKind;
  id: string;
  day: number;
  season: Season;
  /** 0 – 24. */
  hour: number;
  habitat: HabitatId;
  elevationM: number;
  x: number;
  z: number;
  state?: string;
}

/** Everything placement and animal behaviour need to know about the world around a point. */
export interface WorldQuery {
  /** Walkable ground height (m). */
  heightAt(x: number, z: number): number;
  /** Water surface height at a point, or null on dry land. */
  waterAt(x: number, z: number): number | null;
  habitatAt(x: number, z: number): HabitatId;
  /** 0 – 1 share of its usual plant cover that a damaged place can carry. Absent means undamaged. */
  vigorAt?(x: number, z: number): number;
  /** Trunks near a point, for perching, climbing and hiding. */
  treesNear(x: number, z: number, radius: number): Array<{ x: number; y: number; z: number; height: number; id: string; radius?: number }>;
}