/**
 * Synthetic tree cores. Ring widths follow what dendrochronologists look for: a wide juvenile core that tapers with
 * age, year-to-year weather shared by every tree in the valley (so cores cross-date), slow growth under a closed
 * canopy, and the abrupt, sustained jump when neighbours are removed. Pure logic.
 */
import { Rng } from '../sim/Rng';

/**
 * `release`: neighbours gone, sudden light. `scar`: bark killed on one side. `topped`: the crown lost, and growth with it.
 * `tilted`: the trunk pushed over, and lopsided wood laid down ever after to hold it up. `start`: the first ring of a
 * shoot from a stump. `suppression`: neighbours closing in, which comes on too slowly to date.
 */
export type TellingKind = 'release' | 'scar' | 'topped' | 'tilted' | 'start';
export type RingEventKind = TellingKind | 'suppression';
export const TELLING: ReadonlySet<RingEventKind> = new Set<RingEventKind>(['release', 'scar', 'topped', 'tilted', 'start']);

export interface RingEvent {
  year: number;
  kind: RingEventKind;
}

export interface CoreSpec {
  species: string;
  ageYears: number;
  /** Year of the outermost ring. */
  coreYear: number;
  events: RingEvent[];
  seed: number;
}

export type WoodKind = 'conifer' | 'ring_porous' | 'diffuse_porous';

export interface Ring {
  year: number;
  widthMm: number;
  /** Fraction of the ring that is dense, dark latewood. */
  latewood: number;
  scar: boolean;
  /** Dense, dark wood laid down to hold up a leaning trunk, 0 - 1. */
  brace?: number;
}

export interface TreeCore {
  species: string;
  wood: WoodKind;
  coreYear: number;
  events: RingEvent[];
  /** Pith to bark: oldest first. */
  rings: Ring[];
}

interface Growth {
  wood: WoodKind;
  /** Typical ring (mm) of a mature tree in the canopy. */
  open: number;
  /** Typical ring (mm) under a closed canopy. */
  shaded: number;
}

const GROWTH: Record<string, Growth> = {
  eastern_hemlock: { wood: 'conifer', open: 1.7, shaded: 0.45 },
  red_spruce: { wood: 'conifer', open: 1.6, shaded: 0.45 },
  balsam_fir: { wood: 'conifer', open: 2, shaded: 0.6 },
  white_pine: { wood: 'conifer', open: 2.8, shaded: 0.9 },
  eastern_white_pine: { wood: 'conifer', open: 2.8, shaded: 0.9 },
  northern_red_oak: { wood: 'ring_porous', open: 2.2, shaded: 0.8 },
  white_oak: { wood: 'ring_porous', open: 1.6, shaded: 0.6 },
  american_chestnut: { wood: 'ring_porous', open: 2.8, shaded: 0.9 },
  american_elm: { wood: 'ring_porous', open: 2.2, shaded: 0.8 },
  white_ash: { wood: 'ring_porous', open: 2.1, shaded: 0.8 },
  american_beech: { wood: 'diffuse_porous', open: 1.6, shaded: 0.5 },
  sugar_maple: { wood: 'diffuse_porous', open: 1.7, shaded: 0.5 },
  paper_birch: { wood: 'diffuse_porous', open: 1.9, shaded: 0.7 },
  yellow_birch: { wood: 'diffuse_porous', open: 1.7, shaded: 0.6 },
};
const DEFAULT_GROWTH: Growth = { wood: 'diffuse_porous', open: 1.8, shaded: 0.55 };

/** Years averaged on either side of a ring when testing for a release (after Nowacki & Abrams 1997). */
export const RELEASE_WINDOW = 10;
/** Growth change that counts as a major release: the following decade at least doubles the preceding one. */
export const RELEASE_THRESHOLD = 1;

/** The valley's weather in one year as a growth factor; the same for every tree, so narrow years line up. */
function climate(year: number): number {
  const r = new Rng(Math.imul(year ^ 0x5bd1, 2654435761));
  r.next();
  const u = r.next();
  // One year in twelve or so is a drought or a late frost.
  return u < 0.08 ? 0.62 + r.next() * 0.12 : 0.88 + r.next() * 0.26;
}

export function generateRings(spec: CoreSpec): TreeCore {
  const g = GROWTH[spec.species] ?? DEFAULT_GROWTH;
  const n = Math.max(1, Math.round(spec.ageYears));
  const firstYear = spec.coreYear - n + 1;
  const events = spec.events.filter((e) => e.year >= firstYear && e.year <= spec.coreYear).sort((a, b) => a.year - b.year);
  const rng = new Rng(spec.seed);
  // A tree whose first event is a release must have started life in the shade.
  let shaded = events.find((e) => e.kind !== 'scar' && e.kind !== 'start' && e.kind !== 'tilted')?.kind === 'release';
  let releasedAt = -Infinity;
  let scarredAt = -Infinity;
  let level = shaded ? g.shaded : g.open;
  let drift = 0;
  const rings: Ring[] = [];
  for (let i = 0; i < n; i++) {
    const year = firstYear + i;
    let scar = false;
    for (const e of events) {
      if (e.year !== year) continue;
      if (e.kind === 'release') {
        shaded = false;
        releasedAt = i;
      } else if (e.kind === 'suppression' || e.kind === 'topped') {
        shaded = true;
      } else if (e.kind === 'scar') {
        scar = true;
        scarredAt = i;
      }
    }
    const since = i - releasedAt;
    // Young wood near the pith is wide even in modest light; freed trees surge, then settle as gaps close.
    const juvenile = shaded || Number.isFinite(releasedAt) ? 1 : 1 + 0.7 * Math.exp(-i / 14);
    const surge = since >= 0 ? 1 + 0.75 * Math.exp(-since / 16) : 1;
    const target = shaded ? g.shaded : g.open * juvenile * surge;
    // Release shows within a year or two; the squeeze of closing neighbours comes on gradually.
    level += (target - level) * (target > level ? (since === 0 ? 0.62 : 0.8) : 0.22);
    drift = drift * 0.55 + (rng.next() - 0.5) * 0.16;
    const injury = i - scarredAt;
    const healing = injury === 0 ? 0.6 : injury > 0 && injury < 5 ? 1.18 : 1;
    const widthMm = Math.max(0.12, level * climate(year) * (1 + drift) * healing);
    const latewood = Math.min(0.6, Math.max(0.12, (g.wood === 'conifer' ? 0.26 : g.wood === 'ring_porous' ? 0.45 : 0.14) + (rng.next() - 0.5) * 0.1 + (widthMm < 0.6 ? 0.08 : 0)));
    const tilted = events.find((e) => e.kind === 'tilted')?.year ?? Infinity;
    rings.push({ year, widthMm: Math.round(widthMm * 1000) / 1000, latewood, scar, ...(year >= tilted ? { brace: 0.35 + 0.65 * Math.exp(-(year - tilted) / 14) } : {}) });
  }
  return { species: spec.species, wood: g.wood, coreYear: spec.coreYear, events, rings };
}

/** Relative change in mean growth between the decade before a ring and the decade starting with it (1 = doubled). */
export function growthChange(rings: readonly Ring[], index: number, window = RELEASE_WINDOW): number {
  const before = rings.slice(Math.max(0, index - window), index);
  const after = rings.slice(index, index + window);
  if (before.length < 4 || after.length < 4) return 0;
  const mean = (a: readonly Ring[]) => a.reduce((s, r) => s + r.widthMm, 0) / a.length;
  return mean(after) / mean(before) - 1;
}

/** Years of major release found from the widths alone, strongest ring of each episode. */
export function detectReleases(rings: readonly Ring[], threshold = RELEASE_THRESHOLD): number[] {
  const change = rings.map((_, i) => growthChange(rings, i));
  const out: number[] = [];
  for (let i = 0; i < rings.length; i++) {
    if (change[i] < threshold) continue;
    let peak = i;
    while (i + 1 < rings.length && change[i + 1] >= threshold) {
      i++;
      if (change[i] > change[peak]) peak = i;
    }
    out.push(rings[peak].year);
  }
  return out;
}

export interface MarkScore {
  hit: boolean;
  /** What was found there. */
  kind?: TellingKind;
  /** The release meant, when one is near enough to talk about. */
  year: number | null;
  /** Rings between the mark and the release: negative when marked too early. */
  offset: number;
  /** 1 on the very ring, falling to 0 at the edge of the tolerance and beyond. */
  score: number;
  feedback: string;
}

const FOUND: Record<TellingKind, (year: number) => string> = {
  release: (y) => `Narrow rings, then suddenly wide ones: in ${y} the trees around this one were gone and it had the light to itself.`,
  scar: (y) => `That dark seam is a wound. Heat killed the bark on this side in ${y}, and every ring since has been closing over it.`,
  topped: (y) => `Good rings, then suddenly pinched ones. This tree came into the summer of ${y} without its top, and for years it had little to grow with.`,
  tilted: (y) => `Even rings, then dark, lopsided ones. From the summer of ${y} this tree was propping itself up: something had pushed it over, and not quite down.`,
  start: (y) => `The first ring of all. A stump sends up its shoots the next growing season, so the old tree was lost in the twelvemonth before the summer of ${y}.`,
};
const NEARLY: Partial<Record<TellingKind, string>> = {
  scar: 'Close. Look for a dark seam lying across a ring.',
  topped: 'Close. Look for the place where good rings suddenly pinch.',
  tilted: 'Close. Look for the place where the wood turns dark and stays so.',
  start: 'Close. It is the very first ring you want, right at the pith.',
};

/** Judges the ring the player marked as the moment something happened to this tree. */
export function scoreMark(core: TreeCore, year: number, tolerance = 2): MarkScore {
  const telling = core.events.filter((e) => TELLING.has(e.kind));
  if (!telling.length) return { hit: false, year: null, offset: 0, score: 0, feedback: 'This tree grew steadily all its life. No neighbour was ever taken from beside it.' };
  const mark = telling.reduce((a, b) => (Math.abs(b.year - year) < Math.abs(a.year - year) ? b : a));
  const kind = mark.kind as TellingKind;
  const nearest = mark.year;
  const offset = year - nearest;
  const off = Math.abs(offset);
  if (off <= tolerance) {
    const exact = off === 0 ? 'Exactly there.' : `Within ${off === 1 ? 'a ring' : `${off} rings`}.`;
    return {
      hit: true,
      kind,
      year: nearest,
      offset,
      score: 1 - (off / (tolerance + 1)) * 0.6,
      feedback: `${exact} ${FOUND[kind](nearest)}`,
    };
  }
  const index = core.rings.findIndex((r) => r.year === year);
  const change = index < 0 ? 0 : growthChange(core.rings, index);
  const weather = index > 0 && core.rings[index].widthMm > core.rings[index - 1].widthMm * 1.25 && change < 0.4;
  const feedback = weather
    ? 'One wide ring is only one good summer. Look for a jump that lasts ten years or more.'
    : off <= 12 && NEARLY[kind]
      ? NEARLY[kind]!
    : off <= 12
      ? offset < 0
        ? 'Close, but growth is still slow here. Follow the rings toward the bark until they open up.'
        : 'Close, but the tree is already growing fast here. Step back toward the pith to where it began.'
      : change < 0
        ? 'Growth slows down here. Look for the opposite: narrow rings followed at once by wide ones.'
        : 'The rings on both sides look much alike. Compare ten rings before with ten rings after.';
  return { hit: false, year: null, offset, score: 0, feedback };
}

/** Turns a case's core description into a spec for `generateRings`. */
export function coreFromCase(core: { rings: number; releaseYears: number[]; species?: string; coreYear?: number }, seedText: string, coreYear = 2025): CoreSpec {
  const year = core.coreYear ?? coreYear;
  let seed = 7;
  for (const ch of seedText) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const releases = core.releaseYears.map((y) => (y < 1000 ? year - y : y)).sort((a, b) => a - b);
  const events: RingEvent[] = [];
  releases.forEach((y, i) => {
    // Between two releases the canopy must have closed again, or the second could not show.
    if (i) events.push({ year: Math.round(releases[i - 1] + Math.min(18, (y - releases[i - 1]) * 0.45)), kind: 'suppression' });
    events.push({ year: y, kind: 'release' });
  });
  return { species: core.species ?? 'eastern_hemlock', ageYears: core.rings, coreYear: year, events, seed };
}
