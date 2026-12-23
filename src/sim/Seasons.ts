import type { Season } from './Types';

export const SEASON_LENGTH = 15;
export const YEAR_LENGTH = SEASON_LENGTH * 4;
const ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export interface SeasonEffects {
  season: Season;
  /** Added to the unshaded stream equilibrium temperature. */
  airTempDelta: number;
  /** Added to spring-fed headwater temperature. */
  springTempDelta: number;
  /** Added to base stream flow (snowmelt / summer low-flow). */
  flowDelta: number;
  /** Multiplier on shade from deciduous canopy. */
  canopy: number;
  bloom: boolean;
  /** Adult flying insects active. */
  airFauna: boolean;
}

const EFFECTS: Record<Season, Omit<SeasonEffects, 'season'>> = {
  spring: { airTempDelta: 0, springTempDelta: 0, flowDelta: 0.08, canopy: 1, bloom: true, airFauna: true },
  summer: { airTempDelta: 2, springTempDelta: 1, flowDelta: -0.08, canopy: 1, bloom: true, airFauna: true },
  autumn: { airTempDelta: -3, springTempDelta: -1, flowDelta: 0, canopy: 0.7, bloom: false, airFauna: true },
  winter: { airTempDelta: -7, springTempDelta: -3, flowDelta: 0.02, canopy: 0.25, bloom: false, airFauna: false },
};

export const NEUTRAL_SEASON: SeasonEffects = {
  season: 'spring',
  airTempDelta: 0,
  springTempDelta: 0,
  flowDelta: 0,
  canopy: 1,
  bloom: true,
  airFauna: true,
};

export function seasonOf(day: number): Season {
  return ORDER[Math.floor((((day % YEAR_LENGTH) + YEAR_LENGTH) % YEAR_LENGTH) / SEASON_LENGTH)];
}

/** Seasons since the first spring, so that two days can be told to lie in different ones. */
export const seasonIndex = (day: number): number => Math.floor(day / SEASON_LENGTH);

export function seasonEffects(day: number): SeasonEffects {
  const season = seasonOf(day);
  return { season, ...EFFECTS[season] };
}

/** 1-based day within the current season. */
export function dayOfSeason(day: number): number {
  return (day % SEASON_LENGTH) + 1;
}
