/**
 * What the ground does with a footprint: where snow, mud or bare soil will take one, how deep it goes, and how it
 * ages until it is gone. Times are in game days counted from dawn, as in SceneManager.yearDay.
 */
import { YEAR_LENGTH } from '../sim/Seasons';
import { snowAt } from './Land';
import { fbm, rnd, smoothstep } from './noise';
import type { HabitatId, WorldQuery } from './types';

export type Substrate = 'snow' | 'mud' | 'soil';

export interface TrackWorld extends WorldQuery {
  /** Metres to the middle of the stream. */
  streamDistance(x: number, z: number): number;
  /** 0 - 1, how bare feet have worn the ground: paths take prints where the litter beside them does not. */
  treadAt?(x: number, z: number): number;
  /** Answers wetAt directly, where the heights given are only approximate. */
  isWet?(x: number, z: number): boolean;
}

/** Everything about the present that decides what can be read. */
export interface TrackMoment {
  /** Game days since the first dawn. */
  now: number;
  /** 0 - 1 through the year. */
  yearPhase: number;
  /** When snow last fell enough to cover tracks. */
  lastSnow: number;
  /** When rain last beat on open ground. */
  lastRain: number;
  /** Settled snow (m) at a point. */
  snow(x: number, z: number): number;
}

/** Whether a point is under water. WorldQuery.waterAt also answers for the dry lip of the stream. */
export function wetAt(world: Pick<TrackWorld, 'heightAt' | 'waterAt' | 'isWet'>, x: number, z: number): boolean {
  if (world.isWet) return world.isWet(x, z);
  const w = world.waterAt(x, z);
  return w !== null && w > world.heightAt(x, z);
}

/** Greatest depth of settled snow (m) that prints are shown in. */
const FULL_SNOW = 0.3;
/** Hemlock and spruce hold snow in their crowns, which is why deer yard beneath them. */
const SHELTER: Partial<Record<HabitatId, number>> = { hemlock_ravine: 0.45, spruce_fir: 0.7 };

/** Settled snow at a point (m), until a weather system keeps account of real snowfall. */
export function snowDepthAt(world: Pick<WorldQuery, 'heightAt' | 'habitatAt'>, x: number, z: number, yearPhase: number): number {
  const cover = snowAt(world.heightAt(x, z), yearPhase);
  return cover <= 0 ? 0 : snowUnder(world.habitatAt(x, z), cover * FULL_SNOW);
}

/** Snow (m) that reaches the ground beneath the trees of a habitat, given what fell in the open. */
export const snowUnder = (habitat: HabitatId, open: number): number => Math.min(open, FULL_SNOW) * (SHELTER[habitat] ?? 1);

/** Wet places: mud shows where slow noise rises above this. */
const WET: Partial<Record<HabitatId, number>> = { bog: 0.34, beaver_pond: 0.4, vernal_pool: 0.46, alder_bank: 0.6 };
/** How seldom bare soil shows through leaves and grass. */
const BARE: Partial<Record<HabitatId, number>> = { hardwood: 0.6, rich_cove: 0.57, hemlock_ravine: 0.55, spruce_fir: 0.6, old_field: 0.6, meadow: 0.62, oak_ridge: 0.64, krummholz: 0.6, alpine: 0.62 };

export interface Footing {
  substrate: Substrate;
  /** 0 - 1, how well this ground takes a print. */
  clarity: number;
  /** Snow depth in metres, 0 on bare ground. */
  snow: number;
}

/** What a foot meets at a point, given the snow lying there (m). */
export function footingAt(world: TrackWorld, x: number, z: number, snow: number): Footing {
  if (snow > 0.05) return { substrate: 'snow', clarity: 0.75 + 0.25 * smoothstep(0.05, 0.12, snow), snow };
  const n = fbm(x * 0.13 + 71, z * 0.13 - 19);
  const d = world.streamDistance(x, z);
  if (d < 5.5) {
    // The wet lip between the water and the grass.
    const lip = smoothstep(1.4, 2, d) * (1 - smoothstep(4, 5.5, d));
    return { substrate: 'mud', clarity: lip * (0.55 + 0.45 * smoothstep(0.3, 0.5, n)), snow: 0 };
  }
  const habitat = world.habitatAt(x, z);
  const wet = WET[habitat];
  if (wet !== undefined) return { substrate: 'mud', clarity: smoothstep(wet - 0.05, wet + 0.1, n), snow: 0 };
  const bare = BARE[habitat] ?? 0.6;
  return { substrate: 'soil', clarity: 0.62 * Math.max(smoothstep(bare - 0.06, bare + 0.08, n), world.treadAt?.(x, z) ?? 0), snow: 0 };
}

/** Past this much wear a mark can no longer be made out. */
export const GONE = 1.25;

/** How worn a mark is: 0 crisp, 1 a soft dent, GONE nothing. */
export function wearOf(mark: { madeAt: number; substrate: Substrate; seed: number }, m: Pick<TrackMoment, 'now' | 'yearPhase' | 'lastRain'>): number {
  const days = Math.max(0, m.now - mark.madeAt);
  // Winter keeps a print; the sun of early spring undoes it.
  const p = ((m.yearPhase % 1) + 1) % 1;
  const thaw = p < 0.2 ? 2.2 : p > 0.75 ? 1 : 1.7;
  const life = mark.substrate === 'snow' ? 2.6 / thaw : mark.substrate === 'mud' ? 3.2 : 1.8;
  const rained = mark.substrate !== 'snow' && m.lastRain > mark.madeAt ? 0.5 : 0;
  return Math.max(0, (days / life) ** 0.8 + rained + (rnd(mark.seed * 0.71) - 0.5) * 0.08);
}

/** How old a mark looks, in a tracker's words. */
export function ageInWords(days: number, substrate: Substrate): string {
  const hours = days * 24;
  if (hours < 3) return substrate === 'snow' ? 'Knife-edged, with loose grains still in it. Made within an hour or two.' : 'Sharp, and shining wet inside. Made within an hour or two.';
  if (hours < 14) return substrate === 'snow' ? 'The edges are firm but losing their bite. Several hours old.' : 'The rim has begun to dry. Several hours old.';
  if (hours < 36) return 'The edges are rounded and a few specks have blown in. About a day old.';
  return 'Soft and widened, with litter in the bottom. Two days old or more.';
}

/**
 * When snow last fell, by a fixed calendar, for a world without a weather system: every few days while snow lies.
 * Returns -Infinity when there has been none lately.
 */
export function calendarSnow(now: number): number {
  for (let day = Math.floor(now); day > now - 14; day--) {
    const p = (((day % YEAR_LENGTH) + YEAR_LENGTH) % YEAR_LENGTH) / YEAR_LENGTH;
    if ((p < 0.7 && p > 0.06) || rnd(day * 3.77 + 5) > 0.34) continue;
    const at = day + rnd(day * 1.91) * 0.9;
    if (at <= now) return at;
  }
  return -Infinity;
}

/** How far each animal sinks into firm snow (m), before the depth of the snow limits it. */
const SINK: Record<string, number> = {
  white_tailed_deer: 0.075, moose: 0.14, black_bear: 0.05, red_fox: 0.032, bobcat: 0.034, fisher: 0.034, american_marten: 0.02, american_mink: 0.014, river_otter: 0.032,
  american_beaver: 0.04, raccoon: 0.03, snowshoe_hare: 0.026, porcupine: 0.03, red_squirrel: 0.011, meadow_vole: 0.006, ruffed_grouse: 0.014, wild_turkey: 0.032, great_blue_heron: 0.02,
};

export function printDepth(maker: string, footing: Footing): number {
  const sink = SINK[maker] ?? 0.03;
  return footing.substrate === 'snow' ? Math.min(sink, footing.snow * 0.95) : footing.substrate === 'mud' ? Math.min(sink * 0.6, 0.032) : Math.min(sink * 0.4, 0.012);
}
