import { describe, expect, it } from 'vitest';
import { WeatherModel } from '../src/nature/Weather';
import { suits, wishes, type WonderMoment } from '../src/nature/Wonders';
import { sunTimes } from '../src/sky/Astronomy';

const sun = (day: number) => {
  const { sunrise, sunset } = sunTimes(day);
  return { sunrise: sunrise * 24, sunset: sunset * 24 };
};

/** Wishes met in the middle of their hours, over several years and seeds. */
function met(granted: boolean): { met: string[]; missed: string[] } {
  const out = { met: [] as string[], missed: [] as string[] };
  for (const seed of [3, 71, 4242]) {
    const model = new WeatherModel(seed);
    for (const year of [0, 1, 2]) {
      const asked = wishes(year, sun);
      model.favours = granted ? asked : [];
      for (const w of asked) {
        const hour = (w.hours[0] + w.hours[1]) / 2;
        const weather = model.at(w.day + (hour - 6) / 24);
        const moment: WonderMoment = { day: w.day, hour, ...sun(w.day), weather, moonlight: 1, health: 1 };
        (suits(w.weather, moment, 0) ? out.met : out.missed).push(`${w.id} ${weather.sky} ${weather.tempC.toFixed(1)} C, ${weather.windMs.toFixed(1)} m/s from ${weather.windFrom.toFixed(0)}, rain ${weather.rain.toFixed(2)}`);
      }
    }
  }
  return out;
}

describe("the weather and the year's moments", () => {
  it('gives each moment the day it asks for, which chance alone would seldom do', () => {
    const favoured = met(true);
    expect(favoured.missed).toEqual([]);
    expect(met(false).met.length).toBeLessThan(favoured.met.length * 0.5);
  });

  it('leaves every other day as it was', () => {
    const plain = new WeatherModel(71);
    const kind = new WeatherModel(71);
    kind.favours = wishes(0, sun);
    const asked = new Set(kind.favours.flatMap((f) => [f.day - 1, f.day, f.day + 1, f.day + 2]));
    const quiet = Array.from({ length: 60 }, (_, d) => d).filter((d) => !asked.has(d));
    expect(quiet.length).toBeGreaterThan(3);
    for (const d of quiet) expect(kind.at(d + 0.3)).toEqual(plain.at(d + 0.3));
  });
});
