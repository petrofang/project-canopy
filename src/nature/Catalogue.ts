/**
 * The logbook's catalogue: one entry shape for everything that can be recorded, and adapters that turn the
 * wild species, landscape evidence, places, trees and stream life into it.
 */
import type { Season } from '../sim/Types';
import type { DayPart, EvidenceRecord, FaunaRecord, FloraRecord, HabitatId, ProcessId, SkyRecord, SubjectKind } from './types';

/** A named place the player can discover, e.g. the clearing where a case unfolds. */
export interface PlaceRecord {
  id: string;
  name: string;
  /** One or two sentences: what it is like to stand there. */
  description: string;
  habitats: HabitatId[];
  x?: number;
  z?: number;
  /** Size of the place (m). Clues recorded inside it, or a little beyond its edge, belong to it. */
  radius?: number;
  /** How to get there, without naming it. */
  hint?: string;
  fact?: string;
  /** What happened here; revealed once the place is known. */
  history?: string;
}

export type EntryGroup =
  | FloraRecord['group']
  | FaunaRecord['group']
  | 'stream_life'
  | 'evidence'
  | 'sky'
  | 'place';

export const GROUPS: ReadonlyArray<{ id: EntryGroup; label: string }> = [
  { id: 'tree', label: 'Trees' },
  { id: 'shrub', label: 'Shrubs' },
  { id: 'wildflower', label: 'Wildflowers' },
  { id: 'fern', label: 'Ferns & clubmosses' },
  { id: 'moss', label: 'Mosses' },
  { id: 'graminoid', label: 'Grasses & sedges' },
  { id: 'lichen', label: 'Lichens' },
  { id: 'fungus', label: 'Fungi' },
  { id: 'bird', label: 'Birds' },
  { id: 'mammal', label: 'Mammals' },
  { id: 'amphibian', label: 'Amphibians' },
  { id: 'reptile', label: 'Reptiles' },
  { id: 'fish', label: 'Fish' },
  { id: 'insect', label: 'Insects' },
  { id: 'other_invertebrate', label: 'Other small animals' },
  { id: 'stream_life', label: 'Life under the stones' },
  { id: 'evidence', label: 'Landscape evidence' },
  { id: 'sky', label: 'The night sky' },
  { id: 'place', label: 'Places' },
];

export const HABITAT_LABEL: Record<HabitatId, string> = {
  stream: 'Stream',
  alder_bank: 'Alder bank',
  meadow: 'Meadow',
  old_field: 'Old field',
  hardwood: 'Northern hardwoods',
  rich_cove: 'Rich cove',
  hemlock_ravine: 'Hemlock ravine',
  oak_ridge: 'Oak ridge',
  spruce_fir: 'Spruce–fir forest',
  krummholz: 'Krummholz',
  alpine: 'Alpine zone',
  bog: 'Bog',
  beaver_pond: 'Beaver pond',
  vernal_pool: 'Vernal pool',
};

export const PROCESS_LABEL: Record<ProcessId, string> = {
  cultivation: 'ploughed ground',
  pasture: 'pasture',
  logging: 'logging',
  fire: 'fire',
  blowdown: 'blowdown',
  beaver: 'beaver flooding',
  ice_storm: 'an ice storm',
  abandonment: 'farm abandonment',
  glaciation: 'glacial ice',
  disease: 'tree disease',
  wildlife: 'animals feeding',
  exposure: 'wind exposure',
  old_growth: 'long-undisturbed forest',
};

/** What a sketch is drawn from. */
export type SketchSubject =
  | { kind: 'flora'; record: FloraRecord }
  | { kind: 'fauna'; record: FaunaRecord }
  | { kind: 'evidence'; record: EvidenceRecord }
  | { kind: 'sky'; record: SkyRecord }
  | { kind: 'place'; record: PlaceRecord };

/** A passage that opens as the player gets to know the subject. */
export interface Unlock {
  level: 'studied' | 'known';
  title: string;
  text: string;
}

export interface CatalogueEntry {
  /** `kind:id`, unique across the catalogue. */
  key: string;
  kind: SubjectKind;
  id: string;
  name: string;
  latin: string | null;
  group: EntryGroup;
  /** Finer heading within the group, e.g. the category of a piece of evidence. */
  subgroup: string | null;
  habitats: HabitatId[];
  seasons: Season[];
  /** Day parts in which it is active; empty when it makes no difference. */
  active: DayPart[];
  /** How to recognise it. */
  fieldMarks: string;
  indicates: string;
  caution: string | null;
  unlocks: Unlock[];
  /** 1 common – 5 rare. */
  rarity: number;
  verified: boolean;
  sources: string[];
  /** Names it might otherwise be recorded under. */
  aliases: string[];
  subject: SketchSubject;
}

const list = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

export const joinWords = list;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function growingConditions(r: FloraRecord): string {
  const mid = (v: [number, number]) => (v[0] + v[1]) / 2;
  const wet = mid(r.moisture);
  const sun = mid(r.light);
  const water = wet > 0.75 ? 'wet ground' : wet > 0.5 ? 'moist ground' : wet > 0.3 ? 'fairly dry ground' : 'dry ground';
  const light = sun > 0.7 ? 'full light' : sun > 0.45 ? 'half shade' : 'deep shade';
  const ph = r.ph ? `, at a pH of ${r.ph[0].toFixed(1)} to ${r.ph[1].toFixed(1)}` : '';
  const on = { soil: '', rock: ' It grows on bare rock.', bark: ' It grows on bark.', dead_wood: ' It lives on dead wood.', sphagnum: ' It roots in sphagnum.', water: ' It stands in water.' }[r.substrate] ?? '';
  return `Look for it in ${light} on ${water}${ph}.${on}`;
}

export function floraEntry(r: FloraRecord): CatalogueEntry {
  return {
    key: `flora:${r.id}`,
    kind: 'flora',
    id: r.id,
    name: r.name,
    latin: r.latin,
    group: r.group,
    subgroup: null,
    habitats: r.habitats,
    seasons: r.seasons,
    active: [],
    fieldMarks: r.idTips,
    indicates: r.indicates,
    caution: r.caution,
    unlocks: [
      { level: 'studied', title: 'Worth knowing', text: r.fact },
      { level: 'known', title: 'Where it thrives', text: growingConditions(r) },
    ],
    rarity: r.rarity,
    verified: r.verified,
    sources: r.sources,
    aliases: [],
    subject: { kind: 'flora', record: r },
  };
}

export function faunaEntry(r: FaunaRecord): CatalogueEntry {
  const sign = r.sign ? ` Sign to look for: ${r.sign.text.replace(/\.$/, '')}.` : '';
  return {
    key: `fauna:${r.id}`,
    kind: 'fauna',
    id: r.id,
    name: r.name,
    latin: r.latin,
    group: r.group,
    subgroup: null,
    habitats: r.habitats,
    seasons: r.seasons,
    active: r.active,
    fieldMarks: r.idTips,
    indicates: r.indicates,
    caution: null,
    unlocks: [
      { level: 'studied', title: 'Worth knowing', text: r.fact },
      { level: 'known', title: 'How it lives', text: `${r.behavior} ${r.diet ? `Eats ${r.diet.charAt(0).toLowerCase()}${r.diet.slice(1).replace(/\.$/, '')}.` : ''}${sign}`.trim() },
    ].filter((u) => u.text) as Unlock[],
    rarity: r.rarity,
    verified: r.verified,
    sources: r.sources,
    aliases: [],
    subject: { kind: 'fauna', record: r },
  };
}

const EVIDENCE_SUBGROUP: Record<EvidenceRecord['category'], string> = {
  human: 'Left by people',
  wind: 'Left by wind',
  fire: 'Left by fire',
  ice: 'Left by ice and frost',
  wildlife: 'Left by animals',
  water: 'Left by water',
  glacial: 'Left by the glacier',
  disease: 'Left by disease',
  succession: 'Written in the forest itself',
};

export function evidenceEntry(r: EvidenceRecord): CatalogueEntry {
  const points = [
    r.supports.length ? `Points to ${list(r.supports.map((p) => PROCESS_LABEL[p] ?? p))}.` : '',
    r.rulesOut.length ? `Argues against ${list(r.rulesOut.map((p) => PROCESS_LABEL[p] ?? p))}.` : '',
  ].filter(Boolean).join(' ');
  return {
    key: `evidence:${r.id}`,
    kind: 'evidence',
    id: r.id,
    name: r.name,
    latin: null,
    group: 'evidence',
    subgroup: EVIDENCE_SUBGROUP[r.category] ?? null,
    habitats: [],
    seasons: [],
    active: [],
    fieldMarks: r.see,
    indicates: r.means,
    caution: r.tellApart,
    unlocks: (
      [
        r.dating ? { level: 'studied', title: 'Dating it', text: r.dating } : { level: 'studied', title: 'What it argues', text: points },
        r.dating ? { level: 'known', title: 'What it argues', text: points } : null,
      ] as Array<Unlock | null>
    ).filter((u): u is Unlock => !!u?.text),
    rarity: 2,
    verified: r.verified,
    sources: r.sources,
    aliases: [],
    subject: { kind: 'evidence', record: r },
  };
}

export function skyEntry(r: SkyRecord): CatalogueEntry {
  return {
    key: `sky:${r.id}`,
    kind: 'sky',
    id: r.id,
    name: r.name,
    latin: r.meaning,
    group: 'sky',
    subgroup: null,
    habitats: [],
    seasons: [],
    active: ['night'],
    fieldMarks: r.find,
    indicates: r.season ? `Stands highest on ${r.season} evenings.` : '',
    caution: null,
    unlocks: [
      { level: 'studied', title: 'Worth knowing', text: r.fact },
      { level: 'known', title: 'What people have seen in it', text: r.people },
    ],
    rarity: 1,
    // The science was checked; some of the lore was not.
    verified: false,
    sources: r.sources,
    aliases: [],
    subject: { kind: 'sky', record: r },
  };
}

export function placeEntry(r: PlaceRecord): CatalogueEntry {
  return {
    key: `place:${r.id}`,
    kind: 'place',
    id: r.id,
    name: r.name,
    latin: null,
    group: 'place',
    subgroup: null,
    habitats: r.habitats,
    seasons: [],
    active: [],
    fieldMarks: r.description,
    indicates: '',
    caution: null,
    unlocks: [
      r.fact ? { level: 'studied' as const, title: 'Worth knowing', text: r.fact } : null,
      r.history ? { level: 'known' as const, title: 'What happened here', text: r.history } : null,
    ].filter((u) => u !== null),
    rarity: 1,
    verified: true,
    sources: [],
    aliases: [],
    subject: { kind: 'place', record: r },
  };
}

/* ---------- species already in the game ---------- */

/** The parts of a trees.json record the logbook reads. */
export interface TreeLike {
  id: string;
  name: string;
  latin: string;
  source: string[];
  verified: string[];
  type: string;
  evergreen: boolean;
  matureHeightM: number;
  maxAgeYears: number;
  shadeTolerance: string;
  soilPh: number[];
  moistureRange: number[];
  siteText: string;
  indicates: string;
  succession: string;
  habit: string;
  leaf: string;
  bark: string;
  litterEffect: string;
  history: string;
  look: { leaf: string; bark: string; summer: string; autumn: string };
}

const TREE_HABITATS: Record<string, HabitatId[]> = {
  eastern_hemlock: ['hemlock_ravine', 'stream'],
  red_spruce: ['spruce_fir', 'krummholz'],
  balsam_fir: ['spruce_fir', 'krummholz', 'bog'],
  paper_birch: ['hardwood', 'spruce_fir'],
  northern_red_oak: ['oak_ridge', 'hardwood'],
  white_oak: ['oak_ridge'],
  american_beech: ['hardwood', 'rich_cove'],
  american_chestnut: ['oak_ridge', 'hardwood'],
  american_elm: ['alder_bank', 'stream'],
  sugar_maple: ['hardwood', 'rich_cove'],
};

const LEAF_SHAPE: Record<string, FloraRecord['leafShape']> = { hemlock: 'needle', spruce: 'needle', fir: 'needle', maple: 'palmate' };

const SHADE_LIGHT: Record<string, [number, number]> = {
  'very tolerant': [0.05, 0.6],
  tolerant: [0.15, 0.7],
  intermediate: [0.35, 0.9],
  intolerant: [0.6, 1],
};

export function treeEntry(t: TreeLike): CatalogueEntry {
  const record: FloraRecord = {
    id: t.id,
    name: t.name,
    latin: t.latin,
    group: 'tree',
    form: 'tree',
    heightCm: t.matureHeightM * 100,
    colors: { leaf: t.look.summer, flower: null, fruit: null, autumn: t.evergreen ? null : t.look.autumn },
    flowerShape: 'none',
    petals: null,
    leafShape: LEAF_SHAPE[t.look.leaf] ?? 'oval',
    habitats: TREE_HABITATS[t.id] ?? ['hardwood'],
    substrate: 'soil',
    seasons: ['spring', 'summer', 'autumn', 'winter'],
    bloom: [],
    evergreen: t.evergreen,
    ph: [t.soilPh[0], t.soilPh[1]],
    moisture: [t.moistureRange[0], t.moistureRange[1]],
    light: SHADE_LIGHT[t.shadeTolerance] ?? [0.2, 1],
    idTips: `${t.habit} Leaf: ${t.leaf} Bark: ${t.bark}`,
    indicates: t.indicates,
    fact: t.history,
    caution: null,
    rarity: t.id === 'american_chestnut' ? 5 : 1,
    verified: t.verified.includes('indicates'),
    sources: t.source,
  };
  const entry = floraEntry(record);
  entry.unlocks[1] = { level: 'known', title: 'Its place in the forest', text: `${t.succession} ${t.litterEffect} It can live ${t.maxAgeYears} years.` };
  return entry;
}

/** The parts of a species.json flora record the logbook reads. */
export interface GameFloraLike {
  id: string;
  name: string;
  latin: string;
  form: string;
  terrains: string[];
  ph: number[];
  moisture: number[];
  sunlight: number[];
  description: string;
}

/** Colours, size and outline of the plantable species, which species.json does not carry. */
const GAME_FLORA: Record<string, Partial<FloraRecord>> = {
  speckled_alder: { group: 'shrub', form: 'shrub_tall', heightCm: 500, colors: { leaf: '#5f7d46', flower: '#8c5a3a', fruit: '#4a3a2c', autumn: '#7c8048' }, flowerShape: 'spike', leafShape: 'oval', bloom: ['spring'], seasons: ['spring', 'summer', 'autumn', 'winter'] },
  common_milkweed: { heightCm: 110, colors: { leaf: '#7f9a6c', flower: '#bd8496', fruit: '#93a07c', autumn: '#c2ab5c' }, flowerShape: 'umbel', petals: 5, leafShape: 'oval', bloom: ['summer'], seasons: ['summer', 'autumn'] },
  blue_flag_iris: { form: 'sedge_clump', heightCm: 70, colors: { leaf: '#6b8a58', flower: '#5b5c9c', fruit: '#7f8a55', autumn: '#a8965c' }, flowerShape: 'slipper', petals: 6, leafShape: 'strap', bloom: ['summer'], seasons: ['spring', 'summer', 'autumn'] },
  swamp_violet: { form: 'rosette', heightCm: 18, colors: { leaf: '#5f8a4c', flower: '#6f66a8', fruit: '#8a9a62', autumn: null }, flowerShape: 'cross', petals: 5, leafShape: 'heart', bloom: ['spring'], seasons: ['spring', 'summer'] },
  lowbush_blueberry: { group: 'shrub', form: 'shrub_low', heightCm: 35, colors: { leaf: '#64834e', flower: '#efe6e2', fruit: '#4a5a86', autumn: '#a23f34' }, flowerShape: 'bell', petals: 5, leafShape: 'oval', bloom: ['spring'], seasons: ['spring', 'summer', 'autumn', 'winter'] },
};

const TERRAIN_HABITATS: Record<string, HabitatId[]> = { bank: ['alder_bank', 'stream'], meadow: ['meadow', 'old_field'], stream: ['stream'] };

export function gameFloraEntry(s: GameFloraLike): CatalogueEntry {
  const base: FloraRecord = {
    id: s.id,
    name: s.name,
    latin: s.latin,
    group: 'wildflower',
    form: 'stalk',
    heightCm: 60,
    colors: { leaf: '#648049', flower: '#d9d2c0', fruit: null, autumn: null },
    flowerShape: 'cluster',
    petals: null,
    leafShape: 'oval',
    habitats: [...new Set(s.terrains.flatMap((t) => TERRAIN_HABITATS[t] ?? []))],
    substrate: 'soil',
    seasons: ['spring', 'summer', 'autumn'],
    bloom: ['summer'],
    evergreen: false,
    ph: [s.ph[0], s.ph[1]],
    moisture: [s.moisture[0], s.moisture[1]],
    light: [s.sunlight[0], s.sunlight[1]],
    idTips: s.description,
    indicates: '',
    fact: '',
    caution: null,
    rarity: 1,
    verified: false,
    sources: [],
  };
  const entry = floraEntry({ ...base, ...GAME_FLORA[s.id] });
  entry.indicates = `${capital(growingConditions(base).replace(/^Look for it in/, 'It marks'))}`;
  entry.unlocks = [{ level: 'studied', title: 'Where it thrives', text: growingConditions(base) }];
  return entry;
}

/** The parts of a species.json fauna record the logbook reads. */
export interface GameFaunaLike {
  id: string;
  name: string;
  latin: string;
  group: string;
  tolerance: string;
  description: string;
}

const GAME_FAUNA: Record<string, Partial<FaunaRecord>> = {
  midge_larva: { lengthCm: 1, colors: { main: '#a8382e', second: '#c86a55', accent: '#4a2320' } },
  caddisfly_larva: { lengthCm: 1.5, colors: { main: '#8a7a5c', second: '#c4b48c', accent: '#4a3a28' } },
  dragonfly_nymph: { lengthCm: 3, colors: { main: '#6f6440', second: '#96895c', accent: '#3f3a26' } },
  stonefly_larva: { lengthCm: 2.5, colors: { main: '#7d6234', second: '#c4a45c', accent: '#3a2c1a' } },
  brook_trout: { lengthCm: 22, colors: { main: '#4f5a3c', second: '#c8703c', accent: '#e8dcc0' } },
  eastern_clubtail: { lengthCm: 5.5, colors: { main: '#3a3a28', second: '#b8b05c', accent: '#4f7a78' } },
  monarch_butterfly: { lengthCm: 10, colors: { main: '#c9742c', second: '#d99a55', accent: '#231d1a' } },
  great_spangled_fritillary: { lengthCm: 8, colors: { main: '#c0803a', second: '#8a5a34', accent: '#e6e0d2' } },
};

const TOLERANCE_TEXT: Record<string, string> = {
  sensitive: 'Among the first to vanish when a stream warms, silts up or loses oxygen, so finding it means clean, cold water.',
  facultative: 'Puts up with middling conditions; it says the place is recovering or holding steady.',
  tolerant: 'Survives warm, silty, oxygen-poor water. When it is the only thing living there, the stream is in trouble.',
};

export function gameFaunaEntry(s: GameFaunaLike): CatalogueEntry {
  const aquatic = s.group === 'aquatic';
  const fish = s.group === 'water';
  const record: FaunaRecord = {
    id: s.id,
    name: s.name,
    latin: s.latin,
    group: fish ? 'fish' : 'insect',
    lengthCm: 5,
    colors: { main: '#7d6b4c', second: '#c4b48c', accent: '#3a2f22' },
    habitats: aquatic || fish ? ['stream'] : ['meadow', 'alder_bank'],
    seasons: aquatic || fish ? ['spring', 'summer', 'autumn', 'winter'] : ['spring', 'summer'],
    active: aquatic || fish ? [] : ['day'],
    diet: '',
    role: '',
    behavior: '',
    idTips: s.description,
    sign: null,
    call: null,
    indicates: aquatic || fish ? (TOLERANCE_TEXT[s.tolerance] ?? '') : '',
    fact: '',
    rarity: s.tolerance === 'sensitive' ? 3 : 1,
    verified: false,
    sources: [],
    ...GAME_FAUNA[s.id],
  };
  const entry = faunaEntry(record);
  if (aquatic) entry.group = 'stream_life';
  return entry;
}

export interface CatalogueSources {
  flora?: readonly FloraRecord[];
  fauna?: readonly FaunaRecord[];
  evidence?: readonly EvidenceRecord[];
  places?: readonly PlaceRecord[];
  sky?: readonly SkyRecord[];
  /** trees.json */
  trees?: readonly TreeLike[];
  /** species.json flora */
  gameFlora?: readonly GameFloraLike[];
  /** species.json fauna */
  gameFauna?: readonly GameFaunaLike[];
}

const binomial = (latin: string | null) => latin?.toLowerCase().split(/\s+/).slice(0, 2).join(' ') ?? '';

/**
 * Builds the whole catalogue. A species present in more than one source becomes one entry: the first source
 * listed below wins, and the other ids are kept as aliases so either can be recorded.
 */
export function buildCatalogue(s: CatalogueSources): CatalogueEntry[] {
  const out: CatalogueEntry[] = [];
  const byKey = new Map<string, CatalogueEntry>();
  const byLatin = new Map<string, CatalogueEntry>();
  const add = (e: CatalogueEntry) => {
    const latin = binomial(e.latin);
    const living = e.kind === 'flora' || e.kind === 'fauna';
    const twin = byKey.get(e.key) ?? (living && latin.includes(' ') ? byLatin.get(`${e.kind}:${latin}`) : undefined);
    if (twin) {
      if (twin.id !== e.id) twin.aliases.push(e.id);
      return;
    }
    out.push(e);
    byKey.set(e.key, e);
    if (living && latin.includes(' ')) byLatin.set(`${e.kind}:${latin}`, e);
  };
  s.trees?.forEach((t) => add(treeEntry(t)));
  s.flora?.forEach((r) => add(floraEntry(r)));
  s.gameFlora?.forEach((r) => add(gameFloraEntry(r)));
  s.fauna?.forEach((r) => add(faunaEntry(r)));
  s.gameFauna?.forEach((r) => add(gameFaunaEntry(r)));
  s.evidence?.forEach((r) => add(evidenceEntry(r)));
  s.sky?.forEach((r) => add(skyEntry(r)));
  s.places?.forEach((r) => add(placeEntry(r)));
  return out;
}
