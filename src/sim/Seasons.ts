import { leavesAt } from '../nature/LeafCalendar';
import type { Season } from './Types';

export const SEASON_LENGTH = 15;
export const YEAR_LENGTH = SEASON_LENGTH * 4;
const ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export interface SeasonEffects {
  season: Season;
  /** Slow water in full sun (°C). */
  openWaterC: number;
  /** Water fresh out of the ground, or that has never left the shade (°C). */
  shadedWaterC: number;
  /** Added to base stream flow (snowmelt / summer low-flow). */
  flowDelta: number;
  /** Multiplier on shade from deciduous canopy, as the ecology counts it. */
  canopy: number;
  /** Share of leaves really on the trees today, which is what shades the water today. */
  leaves: number;
  bloom: boolean;
  /** Adult flying insects active. */
  airFauna: boolean;
}

const EFFECTS: Record<Season, Pick<SeasonEffects, 'flowDelta' | 'canopy' | 'bloom' | 'airFauna'>> = {
  spring: { flowDelta: 0.08, canopy: 1, bloom: true, airFauna: true },
  summer: { flowDelta: -0.08, canopy: 1, bloom: true, airFauna: true },
  autumn: { flowDelta: 0, canopy: 0.7, bloom: false, airFauna: true },
  winter: { flowDelta: 0.02, canopy: 0.25, bloom: false, airFauna: false },
};

/** Open and shaded water in the hottest weeks of summer (°C). */
export const SUMMER_OPEN_C = 25.5;
export const SUMMER_SHADED_C = 14;

/**
 * A brook in northern Vermont through the year: [day of the 60-day year, open water, shaded water], °C. A game day is
 * about six real ones and day 0 is 20 March. Shaded water keeps near the ground it came from, which stays close to the
 * year's mean air temperature (about 6 °C here); open slow water follows the air and the sun, and passes it both ways.
 */
const WATER_YEAR: ReadonlyArray<[number, number, number]> = [
  [0, 5.6, 3.6], [3, 8, 5], [5, 10.4, 6.4], [7, 13.2, 7.8], [10, 17.4, 9.8], [13, 21, 11.6], [16, 23.6, 13], [20, SUMMER_OPEN_C, SUMMER_SHADED_C],
  [24, 24.8, 13.8], [28, 20.6, 12.4], [32, 15.6, 10.6], [36, 10.4, 8.6], [40, 6, 6.6], [44, 3, 4.8], [48, 1.2, 3.4], [54, 0.9, 2.6], [57, 2.8, 2.8],
];

function waterOn(day: number): [number, number] {
  const d = ((day % YEAR_LENGTH) + YEAR_LENGTH) % YEAR_LENGTH;
  const i = WATER_YEAR.findLastIndex(([from]) => from <= d);
  const a = WATER_YEAR[i];
  const [to, open, shaded] = WATER_YEAR[i + 1] ?? [YEAR_LENGTH, WATER_YEAR[0][1], WATER_YEAR[0][2]];
  const t = (d - a[0]) / (to - a[0]);
  return [a[1] + (open - a[1]) * t, a[2] + (shaded - a[2]) * t];
}

/** Perpetual midsummer, for the modes without a calendar. */
export const NEUTRAL_SEASON: SeasonEffects = {
  season: 'spring',
  openWaterC: SUMMER_OPEN_C,
  shadedWaterC: SUMMER_SHADED_C,
  flowDelta: 0,
  canopy: 1,
  leaves: 1,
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
  const [openWaterC, shadedWaterC] = waterOn(day);
  return { season, openWaterC, shadedWaterC, leaves: leavesAt(day / YEAR_LENGTH).amount, ...EFFECTS[season] };
}

/** 1-based day within the current season. */
export function dayOfSeason(day: number): number {
  return (day % SEASON_LENGTH) + 1;
}
