/** A small, self-contained catalogue for the logbook tests; also what the viewer shows when no data files exist. */
import type { CaseRecord } from '../src/nature/CaseFile';
import type { PlaceRecord } from '../src/nature/Logbook';
import type { EvidenceId, EvidenceRecord, FaunaRecord, FloraRecord } from '../src/nature/types';

const plant: FloraRecord = {
  id: 'painted_trillium', name: 'Painted Trillium', latin: 'Trillidium undulatum', group: 'wildflower', form: 'whorl', heightCm: 30,
  colors: { leaf: '#587a55', flower: '#f0ebe6', fruit: '#b23a35', autumn: null },
  flowerShape: 'trillium', petals: 3, leafShape: 'oval', habitats: ['spruce_fir', 'hemlock_ravine', 'hardwood'], substrate: 'soil',
  seasons: ['spring', 'summer', 'autumn'], bloom: ['spring'], evergreen: false, ph: [4, 5.5], moisture: [0.4, 0.7], light: [0.1, 0.4],
  idTips: 'Three wavy white petals, each with a red V at its base.', indicates: 'Cool, acidic woodland soil.', fact: 'Ants carry its seeds.',
  caution: null, rarity: 2, verified: false, sources: [],
};

export const FLORA: FloraRecord[] = [
  plant,
  { ...plant, id: 'hemlock_varnish_shelf', name: 'Hemlock Varnish Shelf', latin: 'Ganoderma tsugae', group: 'fungus', form: 'bracket', flowerShape: 'none', leafShape: 'none', habitats: ['hemlock_ravine'], substrate: 'dead_wood', bloom: [], colors: { leaf: '#9a3f28', flower: null, fruit: null, autumn: null } },
  { ...plant, id: 'bog_laurel', name: 'Bog Laurel', latin: 'Kalmia polifolia', group: 'shrub', form: 'shrub_low', flowerShape: 'cluster', leafShape: 'lance', habitats: ['bog'], substrate: 'sphagnum', evergreen: true, seasons: ['spring', 'summer', 'autumn', 'winter'] },
];

const bird: FaunaRecord = {
  id: 'hermit_thrush', name: 'Hermit Thrush', latin: 'Catharus guttatus', group: 'bird', lengthCm: 17,
  colors: { main: '#7a6a52', second: '#e6e0d2', accent: '#9c5a34' }, habitats: ['hardwood', 'hemlock_ravine', 'spruce_fir'],
  seasons: ['spring', 'summer', 'autumn'], active: ['dawn', 'dusk'], diet: 'Insects and berries', role: 'Forest-floor insect eater.',
  behavior: 'Raises its tail and lets it sink.', idTips: 'Rusty tail, bold breast spots.', sign: null,
  call: { text: 'A clear note, then a swirl', pattern: 'flute', lowHz: 1700, highHz: 7000, notes: 8, noteMs: 170, gapMs: 40 },
  indicates: 'Woodland interior.', fact: 'It winters farther north than its relatives.', rarity: 2, verified: false, sources: [],
};

export const FAUNA: FaunaRecord[] = [
  bird,
  { ...bird, id: 'american_beaver', name: 'American Beaver', latin: 'Castor canadensis', group: 'mammal', lengthCm: 80, colors: { main: '#5a3d28', second: '#7a5a40', accent: '#2b2623' }, habitats: ['beaver_pond', 'stream'], call: null, sign: { kind: 'browse', text: 'Gnawed stumps' } },
  { ...bird, id: 'spring_peeper', name: 'Spring Peeper', latin: 'Pseudacris crucifer', group: 'amphibian', lengthCm: 2.5, colors: { main: '#a07a52', second: '#e9e0cc', accent: '#5c412b' }, habitats: ['vernal_pool'], seasons: ['spring'], call: { ...bird.call!, pattern: 'peep' } },
];

const evidence = (id: EvidenceId, name: string, category: EvidenceRecord['category'], rest: Partial<EvidenceRecord> = {}): EvidenceRecord => ({
  id, name, category, see: `${name}, as seen.`, means: `What it means.`, tellApart: 'How to tell.', dating: 'How to date it.', supports: [], rulesOut: [], verified: false, sources: [], ...rest,
});

export const EVIDENCE: EvidenceRecord[] = [
  evidence('pillow_and_cradle', 'Pillow and cradle', 'wind', { supports: ['blowdown', 'old_growth'], rulesOut: ['cultivation'] }),
  evidence('aligned_deadfalls', 'Aligned deadfalls', 'wind', { supports: ['blowdown'] }),
  evidence('snapped_trunk', 'Snapped trunk', 'wind', { supports: ['blowdown', 'ice_storm'] }),
  evidence('cut_stump', 'Cut stump', 'human', { supports: ['logging'] }),
  evidence('fire_scar', 'Fire scar', 'fire', { supports: ['fire'] }),
];

export const PLACES: PlaceRecord[] = [
  { id: 'blowdown', name: 'The Tumbled Slope', description: 'Old trunks lie all one way under the moss.', habitats: ['hardwood'], x: 1000, z: 1000, radius: 80, hint: 'Climb the east-facing side and look at the ground.', history: 'The hurricane of 1938 came through here.' },
  { id: 'reach', name: 'The Reach', description: 'Open banks and warm water.', habitats: ['stream', 'meadow'], x: 0, z: 0, radius: 100 },
];

export const CASES: CaseRecord[] = [
  {
    id: 'tumbled', place: 'blowdown', title: 'Which way did they fall?', question: 'What laid this forest down?',
    intro: 'The ground is all humps and hollows.', clues: ['pillow_and_cradle', 'aligned_deadfalls', 'snapped_trunk'], enough: 2,
    core: { species: 'eastern_hemlock', rings: 156, releaseYears: [1939], coreYear: 2025 },
    hypotheses: [
      { id: 'wind', text: 'One great wind, all at once.', correct: true, process: 'blowdown', feedback: 'Everything lies the same way.', contradictedBy: [], supportedBy: ['pillow_and_cradle', 'aligned_deadfalls', 'snapped_trunk', 'core'] },
      { id: 'loggers', text: 'Loggers felled them.', correct: false, process: 'logging', feedback: 'A saw leaves a flat stump.', contradictedBy: ['pillow_and_cradle', 'snapped_trunk', 'aligned_deadfalls'] },
      { id: 'ordinary', text: 'Old trees fell one by one.', correct: false, feedback: 'They would lie every which way.', contradictedBy: ['aligned_deadfalls', 'core'] },
    ],
    explanation: 'The storm of September 1938.', reward: { tool: 'borer', reveals: ['reach'], page: 'It sounded like a train that never arrived.' },
  },
];
