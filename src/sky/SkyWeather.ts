/** Weather and chance events of the sky, fixed by the date so that a night always looks the same when reloaded. */

const hash = (n: number): number => {
  const v = Math.sin(n * 91.3458 + 17.17) * 47453.5453;
  return v - Math.floor(v);
};

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Cloud cover, 0 – 1, drifting between fair and cloudy over half days. Most nights are clear enough for stars. */
export function cloudCover(moment: number): number {
  const t = moment * 2;
  const i = Math.floor(t);
  const v = hash(i) + (hash(i + 1) - hash(i)) * smooth(t - i);
  const cloudy = 0.12 + 0.62 * Math.max(0, v - 0.2) ** 1.4;
  // Cloud built by the day's warmth tends to melt away after sunset.
  const night = 0.5 + 0.5 * Math.cos((moment + 0.25) * Math.PI * 2);
  return cloudy * (1 - 0.35 * night);
}

/** Strength of the northern lights on the night after a day, 0 (nearly always) – 1. They favour the equinoxes. */
export function auroraStrength(day: number): number {
  const d = Math.floor(day);
  const season = Math.cos((((d % 60) + 60) % 60) * (Math.PI / 15));
  const chance = 0.08 + 0.05 * season;
  const roll = hash(d * 3.7 + 5);
  return roll < chance ? 0.55 + 0.45 * (1 - roll / chance) : 0;
}
