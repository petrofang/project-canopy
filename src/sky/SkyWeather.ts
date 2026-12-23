import { CLEAR_SKY, type Clouds, type Weather } from '../nature/Weather';

/** Weather as the sky and air show it. */
export interface SkyLook {
  clouds: Clouds;
  /** How dark the undersides of thick cloud are: 0 bright grey – 1 black as a thunderhead. */
  gloom: number;
  /** Blur over distance, 0 – 1. */
  haze: number;
  rain: number;
  snowfall: number;
  /** Fog lying in the valley, 0 – 1, and the world height (m) of its top. */
  fog: number;
  fogTop: number;
  /** World height (m) of low cloud; whatever stands above it is hidden, as far as `deck` (0 – 1) is closed. */
  cloudBase: number;
  deck: number;
  /** Mist rising from warm water, 0 – 1. */
  steam: number;
  /** Direction low cloud travels (unit x, z) and its speed (m/s). */
  windX: number;
  windZ: number;
  windMs: number;
  /** Km to a thunderhead and its bearing (degrees), or Infinity. */
  stormKm: number;
  stormFrom: number;
}

const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function lookOf(w: Weather, out: SkyLook = plainSky()): SkyLook {
  const { clouds } = w;
  Object.assign(out.clouds, clouds);
  const from = (w.windFrom * Math.PI) / 180;
  out.gloom = Math.min(1, 0.06 + clouds.nimbus * (0.26 + 0.34 * clouds.tower + 0.36 * ease(0.3, 1, w.rain)));
  out.haze = w.haze;
  out.rain = w.rain;
  out.snowfall = w.snowfall;
  out.fog = w.fog;
  out.fogTop = w.fogTop;
  out.cloudBase = w.cloudBase;
  out.deck = ease(0.26, 0.55, Math.max(clouds.nimbus, clouds.cumulus));
  out.steam = w.steam;
  out.windX = -Math.sin(from);
  out.windZ = Math.cos(from);
  out.windMs = w.windMs;
  out.stormKm = w.thunderKm ?? Infinity;
  out.stormFrom = w.thunderFrom;
  return out;
}

/** An open sky with some fair-weather cloud. */
export function plainSky(cumulus = 0): SkyLook {
  return {
    clouds: { ...CLEAR_SKY, cumulus }, gloom: 0, haze: 0.2, rain: 0, snowfall: 0, fog: 0, fogTop: 12, cloudBase: 260, deck: 0, steam: 0,
    windX: 1, windZ: 0, windMs: 2, stormKm: Infinity, stormFrom: 270,
  };
}

const hash = (n: number): number => {
  const v = Math.sin(n * 91.3458 + 17.17) * 47453.5453;
  return v - Math.floor(v);
};

/** Strength of the northern lights on the night after a day, 0 (nearly always) – 1. They favour the equinoxes. */
export function auroraStrength(day: number): number {
  const d = Math.floor(day);
  const season = Math.cos((((d % 60) + 60) % 60) * (Math.PI / 15));
  const chance = 0.08 + 0.05 * season;
  const roll = hash(d * 3.7 + 5);
  return roll < chance ? 0.55 + 0.45 * (1 - roll / chance) : 0;
}
