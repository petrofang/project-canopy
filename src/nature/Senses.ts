/**
 * How animals find out that someone is there, and how near they let that someone come. Pure logic.
 *
 * Every sense gives a ratio: how far it would reach over how far away the person is. Above 1 the person
 * is plainly noticed; a little below 1 something seems wrong. Ratios feed `awareness`, which runs from
 * 0 (unaware) through 0.5 (knows, and watches) to 1 (leaving).
 *
 * Distances in the literature are for people walking up in the open. The player's ordinary walk (WALK)
 * is quicker than a real one so that crossing the valley is not a chore; it counts here as an ordinary walk.
 */
import type { HabitatId } from './types';
import type { Season } from '../sim/Types';

/** The player's ordinary walking speed (m/s), counted as a normal human walk. */
export const WALK = 3.2;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/* ---------------------------------------------------------------- the ground and the view */

export type Footing = 'leaves' | 'wet_leaves' | 'needles' | 'moss' | 'grass' | 'gravel' | 'rock' | 'snow' | 'water';

/** Loudness of an ordinary footfall on each footing; dry autumn leaves are 1. */
const LOUDNESS: Record<Footing, number> = {
  leaves: 1, wet_leaves: 0.4, needles: 0.32, moss: 0.2, grass: 0.42, gravel: 0.8, rock: 0.45, snow: 0.55, water: 0.85,
};

/** What is underfoot. */
export function footingAt(habitat: HabitatId, season: Season, snow: number, rain: number, wading: boolean): Footing {
  if (wading) return 'water';
  if (snow > 0.35) return 'snow';
  switch (habitat) {
    case 'stream': return 'gravel';
    case 'alpine': return 'rock';
    case 'bog': return 'moss';
    case 'spruce_fir': case 'krummholz': return 'moss';
    case 'hemlock_ravine': return 'needles';
    case 'meadow': case 'old_field': case 'beaver_pond': return 'grass';
    default:
      // Broadleaf litter: crisp once it has fallen, matted and quieter after a winter under snow.
      return rain > 0.15 || season === 'spring' ? 'wet_leaves' : season === 'autumn' ? 'leaves' : 'needles';
  }
}

/** How loudly a person moves, 0 (still) to about 1.6 (running through dry leaves). */
export function noiseOf(speed: number, crouching: boolean, footing: Footing): number {
  if (speed < 0.08) return 0;
  const pace = speed / WALK;
  return LOUDNESS[footing] * Math.min(1.6, pace ** 1.3) * (crouching ? 0.7 : 1);
}

/** How far the eye carries (relative to a typical clearing), by habitat with leaves on and with bare twigs. */
const OPENNESS: Record<HabitatId, [number, number]> = {
  alpine: [1.5, 1.5], meadow: [1.3, 1.3], beaver_pond: [1.25, 1.3], bog: [1.1, 1.15], old_field: [1.05, 1.15], stream: [0.9, 1.05],
  oak_ridge: [0.75, 0.95], vernal_pool: [0.75, 0.95], hardwood: [0.68, 0.92], rich_cove: [0.65, 0.92], hemlock_ravine: [0.62, 0.65],
  krummholz: [0.6, 0.6], alder_bank: [0.52, 0.8], spruce_fir: [0.48, 0.5],
};

export const openness = (habitat: HabitatId, season: Season): number => OPENNESS[habitat][season === 'winter' ? 1 : 0];

/** Greatest distance (m) at which a deer-sized body shows between the trunks. */
export function sightline(habitat: HabitatId, season: Season): number {
  const o = openness(habitat, season);
  return o > 1 ? 160 + (o - 1) * 480 : 40 + (o - 0.48) * 175;
}

/** Hiding cover for something on the ground, 0 (none) to 1. */
export const coverOf = (habitat: HabitatId, season: Season): number => clamp01(1.45 - openness(habitat, season) * 1.05);

/* ---------------------------------------------------------------- wind */

/** Unit vector the wind blows toward (x east, z south) for a bearing it blows from, in degrees true. */
export function windVector(fromDeg: number): { x: number; z: number } {
  const a = (fromDeg * Math.PI) / 180;
  return { x: -Math.sin(a), z: Math.cos(a) };
}

/**
 * Strength of a person's scent at an animal, as reach over distance. It trails downwind in a widening,
 * wavering plume; in still air it only pools close by, and a gale or rain breaks it up.
 * @param dx metres from the person to the animal
 */
export function scentRatio(dx: number, dz: number, reach: number, windFrom: number, windMs: number, rain: number): number {
  if (reach <= 0) return 0;
  const d = Math.max(0.5, Math.hypot(dx, dz));
  const pool = (reach * 0.12) / d;
  if (windMs < 0.4) return pool;
  const w = windVector(windFrom);
  const along = dx * w.x + dz * w.z;
  if (along <= 0) return (pool * 0.5) / (1 + windMs * 0.3);
  const half = 3 + along * 0.32;
  const across = Math.abs(dx * w.z - dz * w.x);
  const carry = clamp01(windMs / 1.2) * (windMs > 5 ? Math.max(0.45, 1 - (windMs - 5) * 0.09) : 1) * (1 - 0.5 * clamp01(rain));
  return Math.max(pool, ((reach * carry) / d) * Math.exp(-((across / half) ** 2)));
}

/* ---------------------------------------------------------------- noticing */

export interface SenseReach {
  /** How far (m) it makes out an ordinary walker in a clearing by day. */
  sight: number;
  /** How far it hears an ordinary walker in dry leaves on a still day. */
  hearing: number;
  /** How far a person's scent carries to it on a light breeze. */
  scent: number;
  /** When its eyes work best. */
  eyes: 'day' | 'night' | 'both';
}

export interface Situation {
  /** Metres from the person to the animal. */
  dx: number;
  dz: number;
  distance: number;
  speed: number;
  crouching: boolean;
  noise: number;
  /** The ground hides them from each other. */
  blocked: boolean;
  /** Mean openness of the ground between. */
  open: number;
  /** 0 (full light) to 1 (night). */
  dark: number;
  /** 0 – 1 shade the person stands in. */
  shade: number;
  /** The person stands out against the sky or snow. */
  outlined: number;
  windFrom: number;
  windMs: number;
  rain: number;
  fog: number;
  /** 0 – 1 nearness of rushing water to the animal. */
  rush: number;
  /** cos of the angle between where it faces and where the person is. */
  ahead: number;
  /** Head down, feeding. */
  busy: boolean;
  /** 0 – 1 light thrown on the animal that would trouble it. */
  glare: number;
}

export interface Perception {
  sight: number;
  hearing: number;
  scent: number;
}

const EYES_AT_NIGHT = { day: 0.3, both: 0.6, night: 0.85 };

export function perceive(s: SenseReach, at: Situation, out: Perception = { sight: 0, hearing: 0, scent: 0 }): Perception {
  const d = Math.max(0.5, at.distance);
  const pace = Math.min(2, at.speed / WALK);
  // Movement is what gives people away: a still figure is seen for what it is only from much nearer.
  const motion = pace < 0.03 ? 0.3 : 0.5 + 0.5 * Math.min(1, pace) + Math.max(0, pace - 1) * 0.35;
  const posture = at.crouching ? 0.62 : 1;
  const light = 1 + (EYES_AT_NIGHT[s.eyes] - 1) * at.dark;
  const haze = (1 - 0.65 * clamp01(at.fog)) * (1 - 0.25 * clamp01(at.rain));
  const facing = at.ahead > -0.6 ? 1 : 0.45;
  out.sight = at.blocked ? 0 : ((s.sight * at.open * motion * posture * light * haze * facing) / d) * (1 - 0.22 * at.shade * (1 - at.dark)) * (1 + 0.35 * at.outlined) * (at.busy ? 0.7 : 1);
  if (at.glare > 0.05 && !at.blocked) out.sight = Math.max(out.sight, 0.6 + at.glare * 2.2);
  const mask = 1 / (1 + 0.13 * Math.max(0, at.windMs - 1.5) + 1.3 * clamp01(at.rain) + 1.4 * at.rush);
  out.hearing = (s.hearing * at.noise * mask) / d;
  out.scent = scentRatio(at.dx, at.dz, s.scent, at.windFrom, at.windMs, at.rain);
  return out;
}

/** Seconds of peace before a fully alarmed animal has forgotten about it. */
const FORGETS = 34;

/** Awareness after a moment of these impressions. It rises fast on good evidence and fades slowly without. */
export function notice(awareness: number, p: Perception, dt: number): number {
  const best = Math.max(p.sight, p.hearing, p.scent);
  // Hints from several senses together are worth more than any one of them.
  const sum = best + 0.3 * (p.sight + p.hearing + p.scent - best);
  if (sum < 0.7) return Math.max(0, awareness - dt / FORGETS);
  const ceiling = sum >= 1 ? 0.8 : 0.42;
  if (awareness > ceiling) return Math.max(ceiling, awareness - dt / FORGETS);
  return Math.min(ceiling, awareness + dt * Math.min(2.5, (sum - 0.6) * 0.9));
}

/* ---------------------------------------------------------------- giving way */

export interface Approach {
  speed: number;
  crouching: boolean;
  /** cos of the angle between the person's heading and the animal: 1 is straight at it. */
  direct: number;
  /** 0 (never met) to 1 (thoroughly used to this person). */
  calm: number;
  /** Cover where the animal stands, 0 – 1. */
  cover: number;
  /** Others of its kind with it. */
  company: number;
  resting: boolean;
  scented: boolean;
}

/**
 * Metres at which an animal that knows about the person gives way, from its usual flight distance.
 * Speed, directness, distance from refuge and company lengthen it (Stankowich & Blumstein 2005); resting
 * animals sit tighter than active ones (69 m against 115 m in brown bears, Moen et al. 2012).
 */
export function flightDistance(usual: number, a: Approach): number {
  const pace = a.speed / WALK;
  const haste = pace < 0.03 ? 0.36 : 0.45 + 0.55 * Math.min(1, pace) + Math.min(0.4, Math.max(0, pace - 1) * 0.42);
  const aim = pace < 0.03 ? 1 : 0.72 + 0.28 * Math.max(0, a.direct);
  return usual * haste * aim * (a.crouching ? 0.72 : 1) * (1 - 0.5 * a.calm) * (1.22 - 0.4 * a.cover) * (1 + Math.min(0.3, a.company * 0.06)) * (a.resting ? 0.6 : 1) * (a.scented ? 1.35 : 1);
}

/* ---------------------------------------------------------------- the hush */

/** Seconds of sitting still until the woods have quite forgotten someone. In life it is nearer ten minutes, but a day here lasts eight. */
export const WAKE_SECONDS = 150;
const SETTLE = WAKE_SECONDS / 3.2;

/**
 * How disturbed the woods around the person are: 0 at peace, 1 silent and hidden. It rises within
 * seconds of blundering about and fades with stillness: half gone after a fifth of the time,
 * the shyest animals only at the end.
 */
export class Hush {
  level = 0;

  update(dt: number, speed: number, crouching: boolean, noise: number): void {
    const pace = Math.min(1.5, speed / WALK);
    const stir = pace < 0.03 ? 0 : clamp01(Math.max(noise * 0.95, pace * (crouching ? 0.4 : 0.8)));
    if (stir > this.level) this.level += (stir - this.level) * (1 - Math.exp(-dt / 7));
    else this.level += (stir - this.level) * (1 - Math.exp(-dt / (SETTLE * (stir > 0 ? 1.6 : 1))));
  }

  /** An alarm call, a flushed bird, a crash through the brush. */
  startle(amount: number): void {
    this.level = Math.min(1, this.level + amount * (1 - this.level));
  }

  /** 0 – 1 readiness to carry on of an animal that settles once the hush has fallen to `settles`. */
  ease(settles: number): number {
    return clamp01((settles - this.level) / 0.16 + 0.5);
  }
}
