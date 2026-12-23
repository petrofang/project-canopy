import type { WatershedSim } from './WatershedSim';
import type { Tile } from './Types';

export const STORM_CHANCE = { spring: 0.1, summer: 0.05, autumn: 0.08, winter: 0.03 } as const;
export const HEAT_WAVE_CHANCE = 0.1;
const KNOTWEED_CHANCE = 0.05;
const KNOTWEED_GROWTH = 0.07;
const KNOTWEED_SPREAD_THRESHOLD = 0.55;
const KNOTWEED_SPREAD_CHANCE = 0.2;
const BEAVER_CHANCE = 0.04;
const BEAVER_MIN_ALDERS = 4;
const MAX_DAMS = 2;

function alderCount(sim: WatershedSim): number {
  return sim.tiles.reduce((n, t) => n + t.plants.filter((p) => p.speciesId === 'speckled_alder').length, 0);
}

/** Rolls the day's random events. Runs before plant/hydrology steps so effects apply the same day. */
export function rollDisturbances(sim: WatershedSim): void {
  const { season } = sim.seasonInfo();
  const rng = sim.rng;

  if (sim.weather.stormDays === 0 && rng.next() < STORM_CHANCE[season]) {
    sim.weather.stormDays = 2;
    sim.record('event', '⛈ A thunderstorm rolls in! Runoff from bare ground will cloud the stream for two days.');
  }
  if (season === 'summer' && sim.weather.heatDays === 0 && rng.next() < HEAT_WAVE_CHANCE) {
    sim.weather.heatDays = 3;
    sim.record('event', '☀ Heat wave: three days of blazing sun will warm unshaded reaches by 3 °C.');
  }

  if (season !== 'winter' && rng.next() < KNOTWEED_CHANCE) {
    const candidates = sim.tiles.filter((t) => t.terrain !== 'stream' && t.invasive === 0 && sim.coverOf(t) < 0.6);
    const tile = rng.pick(candidates);
    if (tile) {
      tile.invasive = 0.25;
      sim.record('event', `Invasive Japanese Knotweed has sprouted at (${tile.x}, ${tile.z}). Dig it out before it spreads.`);
    }
  }

  const dams = sim.streamPath.filter((t) => t.hasDam).length;
  if (season !== 'winter' && dams < MAX_DAMS && alderCount(sim) >= BEAVER_MIN_ALDERS && rng.next() < BEAVER_CHANCE) {
    const sites = sim.streamPath.filter(
      (t) => !t.hasDam && !t.hasRiffle && sim.neighbors(t).some((n) => n.plants.some((p) => p.speciesId === 'speckled_alder')),
    );
    const site = rng.pick(sites);
    if (site) {
      site.hasDam = true;
      const felled = sim.neighbors(site).find((n) => n.plants.some((p) => p.speciesId === 'speckled_alder'));
      if (felled) felled.plants = felled.plants.filter((p) => p.speciesId !== 'speckled_alder');
      sim.record(
        'event',
        `🦫 A beaver felled an alder and dammed the stream at (${site.x}, ${site.z}). The pond traps silt but slows and warms the water.`,
      );
    }
  }
}

/** Knotweed grows each day outside winter and colonizes neighbours once established. */
export function stepInvasives(sim: WatershedSim): void {
  if (sim.seasonInfo().season === 'winter') return;
  const spreading: Tile[] = [];
  for (const t of sim.tiles) {
    if (t.invasive <= 0) continue;
    t.invasive = Math.min(1, t.invasive + KNOTWEED_GROWTH);
    if (t.invasive > KNOTWEED_SPREAD_THRESHOLD) spreading.push(t);
  }
  for (const t of spreading) {
    if (sim.rng.next() >= KNOTWEED_SPREAD_CHANCE) continue;
    const target = sim.rng.pick(sim.neighbors(t).filter((n) => n.terrain !== 'stream' && n.invasive === 0));
    if (target) {
      target.invasive = 0.2;
      sim.record('warning', `Knotweed is spreading to (${target.x}, ${target.z}).`);
    }
  }
}

export function decayWeather(sim: WatershedSim): void {
  if (sim.weather.stormDays > 0) sim.weather.stormDays--;
  if (sim.weather.heatDays > 0) sim.weather.heatDays--;
}
