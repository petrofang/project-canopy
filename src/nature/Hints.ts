/**
 * Hints for undiscovered entries: they teach where, when and how to look, and never give the name away.
 * Every phrase is chosen from alternatives, skipping any that shares a word with the subject's names.
 */
import type { Season } from '../sim/Types';
import type { CatalogueEntry } from './Catalogue';
import type { DayPart, EvidenceRecord, FaunaRecord, FloraRecord, HabitatId } from './types';

const HABITAT_PHRASES: Record<HabitatId, string[]> = {
  stream: ['in the stream', 'where the water runs fast', 'where the current is quick'],
  alder_bank: ['on the wet bank under the alders', 'on the wet, thicketed bank', 'close beside the water'],
  meadow: ['in the open meadow', 'in the open grass', 'out in the sun'],
  old_field: ['in the overgrown field', 'where a pasture is growing over', 'out in the sun'],
  hardwood: ['under the maples and beeches', 'under tall leafy trees', 'in broadleaf shade'],
  rich_cove: ['in the deep-soiled cove', 'where the soil is dark and deep', 'at the foot of a fertile slope'],
  hemlock_ravine: ['in the hemlock ravine', 'in the cool, dark ravine', 'in the deepest shade of the valley'],
  oak_ridge: ['on the dry oak ridge', 'on the dry, sunny ridge', 'high on thin, dry soil'],
  spruce_fir: ['in the spruce and fir', 'in the cold evergreen woods', 'up where the air smells of resin'],
  krummholz: ['among the stunted trees at timberline', 'where the wind keeps everything low', 'near the upper edge of the woods'],
  alpine: ['above treeline', 'on the bare summit', 'up in the wind'],
  bog: ['on the floating bog', 'on the quaking wet moss', 'where the ground gives underfoot'],
  beaver_pond: ['around the beaver pond', 'around the still pond', 'beside quiet water'],
  vernal_pool: ['at the spring pool that dries by August', 'at a pool that dries by August', 'at a small, short-lived pool'],
};

const PART_PHRASES: Record<DayPart, string[]> = {
  dawn: ['at dawn', 'at first light'],
  day: ['by day', 'in full daylight', 'while the sun is up'],
  dusk: ['at dusk', 'as the light goes'],
  night: ['after dark', 'at night', 'while you would rather be asleep'],
};

const SEASON_PHRASES: Record<Season, string[]> = {
  spring: ['in spring', 'before the leaves are out', 'early in the year'],
  summer: ['in summer', 'in the warm months'],
  autumn: ['in autumn', 'as the leaves turn', 'late in the year'],
  winter: ['in winter', 'when snow lies', 'in the cold months'],
};

const CALL_PHRASES: Record<string, string[]> = {
  whistle: ['Something whistles', 'A clear voice carries', 'Something calls'],
  trill: ['Something trills on and on', 'A long rippling song spills out', 'Something sings'],
  buzz: ['Something gives a buzzy call', 'A rasping voice sounds', 'Something calls'],
  drum: ['Something drums', 'A hollow beat sounds', 'Something can be felt as much as heard'],
  hoot: ['Something hoots', 'A deep voice asks questions', 'Something calls'],
  croak: ['Something croaks', 'A hoarse voice sounds', 'Something calls'],
  peep: ['Something peeps', 'A thin, high voice sounds', 'Something calls'],
  howl: ['Something cries out', 'A wild voice carries', 'Something calls'],
  chatter: ['Something chatters', 'A scolding voice sounds', 'Something calls'],
  flute: ['Something sings like a flute', 'A spiralling song rises', 'Something sings'],
};

const SIGN_PHRASES: Record<string, string[]> = {
  track: ['Look for its prints in mud or snow first.', 'Read the soft ground first.'],
  scat: ['Its droppings are easier to find than it is.', 'It leaves sign on logs and stones.'],
  browse: ['Look for nipped twigs and torn stems.', 'Its feeding marks give it away.'],
  nest: ['Watch where it carries food.', 'Watch where it keeps returning.'],
  den: ['Check hollows and rock crevices.', 'It has a sheltered place to come back to.'],
  burrow: ['Look for a hole in the ground or bank.', 'It goes to earth nearby.'],
  drumming_holes: ['Look for fresh holes in the trunks.', 'Fresh chips at the foot of a trunk give it away.'],
  web: ['Look for silk with the low sun behind it.', 'It lets its food come to it.'],
  egg_mass: ['Look for jelly in the shallows.', 'Look into the still shallows.'],
  tunnel: ['Look for runways under the litter or snow.', 'It keeps to covered ways.'],
};

const ANIMAL_PHRASES: Record<FaunaRecord['group'], string[]> = {
  bird: ['Something with wings moves', 'Something flits about', 'Something quick moves'],
  mammal: ['Something with fur passes', 'Something warm-blooded passes', 'Something keeps out of sight'],
  amphibian: ['Something with damp skin waits', 'Something moist and quiet hides', 'Something hides'],
  reptile: ['Something scaly basks', 'Something slow to warm up lies still', 'Something basks'],
  fish: ['Something holds steady in the current', 'A shadow holds its place', 'Something swims'],
  insect: ['Something with six legs is busy', 'Something small is busy', 'Something very small lives'],
  other_invertebrate: ['Something small without a backbone lives', 'Something many-legged lives', 'Something very small lives'],
};

const ANIMAL_TIPS: Record<FaunaRecord['group'], string[]> = {
  bird: ['Stand still and listen before you look.', 'Stay put for a minute and let it come.'],
  mammal: ['Walk slowly, keep quiet and let it show itself.', 'Go gently; it will hear you first.'],
  amphibian: ['Go after rain, and look low.', 'Damp evenings are best.'],
  reptile: ['Try sunny, sheltered spots in mid-morning.', 'Try warm stones and logs.'],
  fish: ['Keep your shadow off the water.', 'Approach from downstream, low and slow.'],
  insect: ['Get down close and wait.', 'Crouch and look closely.'],
  other_invertebrate: ['Get down close and wait.', 'Crouch and look closely.'],
};

const STREAM_TIPS = ['Turn over a cobble in the riffle with the net below it.', 'Lift a cobble and look underneath.'];

const PLANT_PHRASES: Record<FloraRecord['group'], string[]> = {
  tree: ['A tree you have not named yet stands', 'Something tall you have not named yet stands', 'Something with a trunk stands'],
  shrub: ['A woody plant without a single trunk grows', 'Something with many woody stems grows', 'Something branching low grows'],
  wildflower: ['A small plant worth kneeling for grows', 'Something worth kneeling for grows', 'Something green grows'],
  fern: ['Something feathery that never flowers grows', 'Something green that never flowers grows', 'Something that never flowers grows'],
  moss: ['A soft green carpet with no true roots spreads', 'Something soft and green spreads', 'Something very small spreads'],
  lichen: ['A partnership of two living things grows', 'Something neither plant nor animal grows', 'Something slow grows'],
  fungus: ['Something neither plant nor animal pushes up', 'Something that feeds without light appears', 'Something appears'],
  graminoid: ['Something slender and wind-pollinated grows', 'Something slim that sways in the breeze grows', 'Something slender grows'],
};

const SUBSTRATE_PHRASES: Record<FloraRecord['substrate'], string[]> = {
  soil: [''],
  rock: ['on bare rock', 'on stone', 'where there is no soil at all'],
  bark: ['on living bark', 'on the trunks', 'well off the ground'],
  dead_wood: ['on rotting logs', 'on dead timber', 'on something fallen'],
  sphagnum: ['rooted in wet peat', 'in the wettest hollows'],
  water: ['with its feet in water', 'standing in the shallows'],
};

const EVIDENCE_PHRASES: Record<EvidenceRecord['category'], string[]> = {
  human: ['People worked this land once, and one trace of it is still waiting to be read.', 'Someone left a mark here long ago. Look for straight lines and right angles, which nature seldom makes.', 'Someone was here long before you.'],
  wind: ['One great storm can be read for centuries afterwards. Look at the ground, and at how things have fallen.', 'Moving air has left its signature. Compare which way things lean or lie.'],
  fire: ['Heat leaves marks that outlast the flames. Look low on the uphill side of old trunks, and into the soil.', 'Something burned here once. Look low, and dig a little.', 'Great heat passed this way once.'],
  ice: ['A hard season leaves its mark. Look up into the crowns and along the trunks.', 'Bitter cold did this. Look at the older trees from top to bottom.', 'Bitter weather did this.'],
  wildlife: ['An animal has been at work, and the height of its mark is a clue in itself. Look at stems and bark.', 'Something fed or worked here. Measure what it did against your own height.'],
  water: ['Water stood or ran differently here once. Look for things that could not have grown where they are.', 'The level was not always what it is now. Look along the shore.'],
  glacial: ['A great moving weight crossed this ground. Look at the bedrock, and at what does not belong on it.', 'Something enormous passed long ago. Look at the bare stone.', 'Something enormous passed long ago.'],
  disease: ['Some of the forest is sick, and the bark shows it first.', 'Something is ailing here. Look at the trunks.', 'Something is ailing here.'],
  succession: ['The living forest keeps its own record. Compare the sizes, ages and shapes of its trees.', 'Not all history is written by people. Compare the young growth with the old.', 'Not all history is written by people.'],
};

/** For the small and shy, where a general hint would leave somebody walking about all day. */
const SEEKING: Record<string, string> = {
  lungwort: 'Look up and down the oldest broad-leaved trunks, where the air is damp. Conifers do not suit it. Go all the way round each one.',
  diapensia: 'Get down among the stones on the highest and barest ground, where the wind never lets snow lie. It keeps below your boot tops.',
  pitcher_plant: 'Walk out on the wet moss, clear of the trees, and look down. It holds rain, and there is red in it.',
  spotted_salamander: 'On a mild night of rain after the thaw, take a light round the pool that dries. By day, roll a rotten limb on the slope beside it.',
};

const WORD = /[a-zà-ÿ]+/g;
/** Words in names too ordinary to give anything away. */
const HARMLESS = new Set(['the', 'and', 'with', 'its', 'for', 'ssp', 'var', 'spp']);

/** True if any word of the text is, or shares a stem with, a word of the names. */
export function leaksName(text: string, names: readonly string[]): boolean {
  const given = names.flatMap((n) => n.toLowerCase().replace(/_/g, ' ').match(WORD) ?? []).filter((w) => w.length > 2 && !HARMLESS.has(w));
  const words = text.toLowerCase().match(WORD) ?? [];
  return words.some((w) => given.some((g) => w === g || (w.length > 3 && g.length > 3 && (w.startsWith(g) || g.startsWith(w)))));
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Where and when the hint should speak of, if the subject can be met then. */
export interface HintContext {
  habitat?: HabitatId;
  season?: Season;
  part?: DayPart;
}

export function hintFor(e: CatalogueEntry, now: HintContext = {}): string {
  const names = [e.name, e.latin ?? '', e.id, ...e.aliases];
  const id = e.subject.record.id;
  if (SEEKING[id] && !leaksName(SEEKING[id], names)) return SEEKING[id];
  const seed = hash(e.id);
  const safe = (options: readonly string[] | undefined): string => options?.find((o) => !leaksName(o, names)) ?? '';
  const vary = <T>(items: readonly T[], salt: number): T | undefined => (items.length ? items[(seed >>> salt) % items.length] : undefined);
  const phrase = (...parts: string[]) => `${parts.filter(Boolean).join(' ')}.`;
  const during = (seasons: readonly Season[]) => {
    const s = now.season && seasons.includes(now.season) ? now.season : vary(seasons, 7);
    return s ? safe(SEASON_PHRASES[s]) : '';
  };

  const habitat = now.habitat && e.habitats.includes(now.habitat) ? now.habitat : vary(e.habitats, 3);
  const where = habitat ? safe(HABITAT_PHRASES[habitat]) : '';
  const seasonal = e.seasons.length > 0 && e.seasons.length < 4;
  let text = '';
  let tip = '';

  switch (e.subject.kind) {
    case 'fauna': {
      const r = e.subject.record;
      // The edges of the day say more than "by day".
      const edges = e.active.filter((p) => p !== 'day');
      const usual = e.active.length < 4 ? vary(edges.length ? edges : e.active, 5) : undefined;
      const part = now.part && e.active.includes(now.part) && e.active.length < 4 ? now.part : usual;
      const when = part ? safe(PART_PHRASES[part]) : '';
      const what = (r.call && safe(CALL_PHRASES[r.call.pattern])) || safe(ANIMAL_PHRASES[r.group]) || 'Something lives';
      const season = seasonal ? during(e.seasons) : '';
      text = phrase(what, when, where) + (season ? ` Try ${season}.` : '');
      if (e.group === 'stream_life') tip = safe(STREAM_TIPS);
      else tip = (r.sign && seed % 2 ? safe(SIGN_PHRASES[r.sign.kind]) : '') || safe(ANIMAL_TIPS[r.group]);
      break;
    }
    case 'flora': {
      const r = e.subject.record;
      text = phrase(safe(PLANT_PHRASES[r.group]) || 'Something grows', safe(SUBSTRATE_PHRASES[r.substrate]), where);
      const bloom = during(r.bloom);
      const season = seasonal ? during(e.seasons) : '';
      if (bloom) tip = `${safe(['It is easiest to pick out when it flowers,', 'It shows itself best'])} ${bloom}.`;
      else if (season) tip = `Try ${season}.`;
      else if (r.evergreen) tip = safe(['It keeps its green all year, so look when everything else is bare.', 'Look when everything else is bare.']);
      break;
    }
    case 'evidence':
      text = safe(EVIDENCE_PHRASES[e.subject.record.category]);
      break;
    case 'sky': {
      const { season, find } = e.subject.record;
      text = season ? `On a clear ${season} evening, there is a figure among the stars that you have not learned.` : 'Look up. Something bright up there is worth writing down.';
      tip = leaksName(find, names) ? '' : find;
      break;
    }
    case 'place': {
      const own = e.subject.record.hint;
      text = own && !leaksName(own, names) ? own : phrase('There is a spot you have not reached yet', where);
      break;
    }
  }
  const full = [text, tip].filter(Boolean).join(' ');
  return full && !leaksName(full, names) ? full : 'Something here has not been written down yet.';
}
