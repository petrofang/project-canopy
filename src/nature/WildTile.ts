/**
 * Soil and water readings anywhere in the valley. The restorable reach is simulated tile by tile; wild
 * ground and water are described by their natural community, in the same shape, so every tool works everywhere.
 */
import type { Tile, WaterState } from '../sim/Types';
import { SUMMER_OPEN_C, SUMMER_SHADED_C } from '../sim/Seasons';
import { FAUNA, clamp, computeDissolvedOxygen, meetsWaterRule, type WatershedSim } from '../sim/WatershedSim';
import { FALL_Z, type Land } from './Land';

/** Water of the ponds: temperature in high summer (°C), flow and turbidity. */
const PONDS: Record<string, [number, number, number]> = {
  beaver_pond: [22, 0.08, 0.3],
  bog: [20, 0.02, 0.15],
  vernal_pool: [15, 0.02, 0.2],
  alpine: [12, 0.1, 0.02],
};

/** High in the hemlocks the brook has had less time to warm than where it leaves them. */
const RAVINE_COOLER_C = 1;

function wildWater(land: Land, sim: WatershedSim, x: number, z: number): WaterState {
  const { openWaterC, shadedWaterC } = sim.seasonInfo();
  const pond = PONDS[land.habitatAt(x, z)];
  let state: Omit<WaterState, 'dissolvedOxygen' | 'summerDO'>;
  if (pond) state = { tempC: Math.max(1, (openWaterC * pond[0]) / SUMMER_OPEN_C), summerC: pond[0], flow: pond[1], turbidity: pond[2] };
  else if (z < FALL_Z + 16) {
    // Never cleared, always shaded: what the whole brook was once like.
    state = { tempC: Math.max(1, shadedWaterC - RAVINE_COOLER_C), summerC: SUMMER_SHADED_C - RAVINE_COOLER_C, flow: 0.85, turbidity: 0.04 };
  } else {
    // Below the reach the brook carries whatever condition it left in.
    const last = sim.streamPath[z > 0 ? sim.streamPath.length - 1 : 0].water!;
    return { ...last };
  }
  return { ...state, dissolvedOxygen: computeDissolvedOxygen(state.tempC, state.flow, state.turbidity), summerDO: computeDissolvedOxygen(state.summerC, state.flow, state.turbidity) };
}

export function wildTile(land: Land, sim: WatershedSim, x: number, z: number, onWater: boolean): Tile {
  const water = onWater ? wildWater(land, sim, x, z) : null;
  const fauna = water ? FAUNA.filter((f) => f.group === 'aquatic' && f.rule.type === 'water' && meetsWaterRule(water, f.rule)).map((f) => f.id) : [];
  const soil = land.soilAt(x, z);
  return {
    x: Math.round(x),
    z: Math.round(z),
    elevation: land.height(x, z),
    terrain: onWater ? 'stream' : 'meadow',
    hasRiffle: false,
    soil,
    water,
    grassCover: clamp(soil.sunlight),
    plants: [],
    invasive: 0,
    hasDam: false,
    fauna,
    streaks: {},
  };
}
