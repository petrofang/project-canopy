import { HEAT_WAVE_CHANCE, STORM_CHANCE } from '../sim/Disturbances';
import { Rng } from '../sim/Rng';
import { seasonOf } from '../sim/Seasons';
import type { WatershedSim } from '../sim/WatershedSim';
import { FREE, type KnownDays } from './Weather';

/** Days a heat wave lasts in the simulation. */
const HEAT_LASTS = 3;

/**
 * The storm and heat days the restoration model has rolled, so that the sky can show them. Tomorrow's are known a day
 * ahead: they are the first thing each dawn draws from the saved random state, so reading a copy of it gives nothing
 * away to the model and lets the barometer start to fall in time.
 */
export function knownDays(sim: Pick<WatershedSim, 'day' | 'flags' | 'log' | 'weather' | 'rng'>): KnownDays {
  if (!sim.flags.disturbances) return FREE;
  const storms = new Set<number>();
  const heat = new Set<number>();
  const hot = (day: number) => {
    for (let d = 0; d < HEAT_LASTS; d++) heat.add(day + d);
  };
  for (const e of sim.log) {
    if (e.kind !== 'event' || e.day < sim.day - 6) continue;
    if (e.message.includes('thunderstorm rolls in')) storms.add(e.day);
    else if (e.message.includes('Heat wave')) hot(e.day);
  }
  const { stormDays, heatDays } = sim.weather;
  // Set by hand, or from a save whose diary was cut short.
  if (stormDays > 0 && !storms.has(sim.day) && !storms.has(sim.day - 1)) storms.add(sim.day);
  for (let d = 0; d < heatDays; d++) heat.add(sim.day + d);

  const ahead = new Rng(sim.rng.state);
  const season = seasonOf(sim.day + 1);
  if (stormDays === 0 && ahead.next() < STORM_CHANCE[season]) storms.add(sim.day + 1);
  if (season === 'summer' && heatDays === 0 && ahead.next() < HEAT_WAVE_CHANCE) hot(sim.day + 1);
  return { strict: true, storms, heat };
}
