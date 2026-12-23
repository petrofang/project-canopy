import { describe, expect, it } from 'vitest';
import lore from '../src/data/weather.json';
import { knownDays } from '../src/nature/KnownDays';
import { FREE, NORMAL_MAX_C, NORMAL_MIN_C, SCENES, WeatherModel, cricketChirps, rainMm, signsOf, snowCm, stage, thunderDelay, type KnownDays, type Weather } from '../src/nature/Weather';
import { WatershedSim } from '../src/sim/WatershedSim';
import { calendarDate } from '../src/sky/Astronomy';

const hours = (n: number) => n / 24;
const known = (o: Partial<Record<'storms' | 'heat', number[]>>): KnownDays => ({ strict: true, storms: new Set(o.storms), heat: new Set(o.heat) });
/** Game days of midsummer, autumn and midwinter. */
const [JULY, OCTOBER, JANUARY] = [19, 33, 50];

describe('climate', () => {
  it('keeps to the normals of a valley at 300 m, month by month', () => {
    const months = Array.from({ length: 12 }, () => ({ n: 0, max: 0, min: 0, wet: 0, snow: 0 }));
    for (const seed of [1337, 7, 99]) {
      const model = new WeatherModel(seed);
      for (let day = 0; day < 60 * 10; day++) {
        const m = months[calendarDate(day).month - 1];
        const w = model.forecast(day, 24);
        m.n++;
        m.max += Math.max(...w.map((v) => v.tempC));
        m.min += Math.min(...w.map((v) => v.tempC));
        m.wet += w.reduce((mm, v) => mm + rainMm(v.rain) + snowCm(v.snowfall) * 0.8, 0) > 0.25 ? 1 : 0;
        m.snow += w.reduce((cm, v) => cm + snowCm(v.snowfall), 0);
      }
    }
    months.forEach((m, i) => {
      expect(Math.abs(m.max / m.n - NORMAL_MAX_C[i]), `high, month ${i + 1}`).toBeLessThan(2.2);
      expect(Math.abs(m.min / m.n - NORMAL_MIN_C[i]), `low, month ${i + 1}`).toBeLessThan(2.2);
      // Measurable rain or snow falls on 11 to 17 days in every month at Saint Johnsbury.
      expect((m.wet / m.n) * 30).toBeGreaterThan(10);
      expect((m.wet / m.n) * 30).toBeLessThan(17);
    });
    expect((months[0].snow / months[0].n) * 31).toBeGreaterThan(30);
    expect(months[6].snow).toBe(0);
  });

  it('gives the same weather for the same seed and date, however it is asked', () => {
    const a = new WeatherModel(5);
    const b = new WeatherModel(5);
    for (let t = 200; t < 206; t += 0.13) a.ground(t);
    expect(a.at(205.7)).toEqual(b.at(205.7));
    expect(a.ground(205.9)).toEqual(b.ground(205.9));
    expect(new WeatherModel(6).at(205.7).pressure).not.toBeCloseTo(b.at(205.7).pressure, 3);
  });

  it('changes smoothly, with no jump at dawn or midnight', () => {
    const model = new WeatherModel(1337);
    let last: Weather | null = null;
    for (let t = 0; t < 60; t += hours(0.05)) {
      const w = model.at(t);
      if (last) {
        const at = `day ${t.toFixed(3)}`;
        expect(Math.abs(w.tempC - last.tempC), at).toBeLessThan(1);
        expect(Math.abs(w.pressure - last.pressure), at).toBeLessThan(0.6);
        expect(Math.abs(w.rain + w.snowfall - last.rain - last.snowfall), at).toBeLessThan(0.16);
        expect(Math.abs(w.cover - last.cover), at).toBeLessThan(0.14);
        expect(Math.abs(w.fog - last.fog), at).toBeLessThan(0.12);
      }
      last = w;
    }
  });
});

describe('height', () => {
  it('cools with height by day, and pools cold air in the valley on still clear nights', () => {
    const model = new WeatherModel(1337);
    let inverted = 0;
    let fogged = 0;
    let above = 0;
    for (let day = 0; day < 240; day++) {
      const noon = model.at(day + hours(8));
      expect(model.at(day + hours(8), 240).tempC).toBeLessThan(noon.tempC - 1.5);
      const dawn = model.at(day + hours(23.4));
      if (dawn.pool > 3) {
        expect(model.at(day + hours(23.4), 45).tempC).toBeGreaterThan(dawn.tempC);
        inverted++;
      }
      if (dawn.fog > 0.7 && dawn.pool > 3) {
        fogged++;
        if (model.at(day + hours(23.4), 60).fog < 0.1) above++;
      }
    }
    expect(inverted).toBeGreaterThan(30);
    expect(fogged).toBeGreaterThan(10);
    // Nearly always one can climb out into the sun.
    expect(above / fogged).toBeGreaterThan(0.9);
  });

  it('coats the summit in rime from freezing cloud, and lays snow there before the valley', () => {
    const model = new WeatherModel(1337);
    let rime = 0;
    let higher = 0;
    let lower = 0;
    for (let t = 34; t < 46; t += 0.25) {
      const g = model.ground(t);
      rime = Math.max(rime, g.rime);
      higher += g.snowCm[4];
      lower += g.snowCm[0];
    }
    expect(rime).toBeGreaterThan(0.4);
    expect(higher).toBeGreaterThan(lower * 1.5);
  });
});

describe('signs', () => {
  /** Chance of rain or snow within a day and a half: over all moments, and when a sign shows. */
  function omen(sign: (w: Weather) => boolean, within = 30, at = (day: number) => 4 + (day % 5) * 3): { usual: number; after: number; n: number } {
    let all = 0;
    let wet = 0;
    let n = 0;
    let hit = 0;
    for (const seed of [1337, 7]) {
      const model = new WeatherModel(seed);
      for (let day = 0; day < 300; day++) {
        const t = day + hours(at(day));
        const now = model.at(t);
        if (now.rain + now.snowfall > 0.03) continue;
        const comes = model.hoursToWet(t, within) !== null;
        all++;
        if (comes) wet++;
        if (!sign(now)) continue;
        n++;
        if (comes) hit++;
      }
    }
    return { usual: wet / all, after: hit / Math.max(1, n), n };
  }

  it('mean something: a halo, mackerel sky and a falling glass bring rain; valley fog brings a fair day', () => {
    const halo = omen((w) => w.clouds.veil > 0.5);
    const mackerel = omen((w) => w.clouds.mackerel > 0.4);
    const glass = omen((w) => w.pressureTrend < -1.5, 18);
    const fog = omen((w) => w.fog > 0.6 && w.pool > 2.5, 12, () => 23.5);
    for (const o of [halo, mackerel, glass]) {
      expect(o.n).toBeGreaterThan(20);
      expect(o.after).toBeGreaterThan(o.usual + 0.2);
    }
    expect(fog.n).toBeGreaterThan(8);
    expect(fog.after).toBeLessThan(fog.usual);
  });

  it('reads the temperature from a cricket, and the distance from thunder', () => {
    // Dolbear: the count in fifteen seconds plus forty is the Fahrenheit temperature.
    expect(cricketChirps((70 - 32) / 1.8) / 4 + 40).toBeCloseTo(70, 5);
    expect(cricketChirps(4)).toBe(0);
    // Five seconds to the mile.
    expect(thunderDelay(1.609, 20)).toBeCloseTo(4.7, 1);
  });
});

describe('agreement with the restoration model', () => {
  it('foresees exactly the storm and heat days that the simulation then rolls', () => {
    const sim = new WatershedSim({ mode: 'expedition', seed: 11 });
    let storms = 0;
    let heat = 0;
    for (let i = 0; i < 150; i++) {
      sim.status = 'playing';
      const before = sim.rng.state;
      const told = knownDays(sim);
      expect(sim.rng.state).toBe(before);
      sim.advanceDay(1);
      expect(told.storms.has(sim.day)).toBe(sim.weather.stormDays > 0);
      if (sim.weather.stormDays > 0) storms++;
      if (sim.weather.heatDays > 0) {
        expect(told.heat.has(sim.day)).toBe(true);
        heat++;
      }
    }
    expect(storms).toBeGreaterThan(3);
    expect(heat).toBeGreaterThan(2);
  });

  it('puts a storm in the sky on storm days, and on no others', () => {
    for (const day of [5, JULY, OCTOBER, JANUARY]) {
      const w = new WeatherModel(1337, known({ storms: [day] })).forecast(day, 24);
      const worst = w.reduce((a, b) => (b.rain > a.rain ? b : a));
      expect(worst.rain, `day ${day}`).toBeGreaterThan(0.6);
      expect(worst.pressure).toBeLessThan(1012);
      // Rain on snow, not snow, is what clouds a winter stream.
      if (day === JANUARY) expect(worst.tempC).toBeGreaterThan(1);
      else expect(w.some((v) => v.sky === 'thunderstorm')).toBe(true);
      // On a summer storm day the thunderheads can be watched building through early afternoon.
      if (day === JULY) expect(w.some((v, h) => h > 5 && h < 9 && v.clouds.tower > 0.5 && v.clouds.nimbus < 0.3 && v.rain < 0.05)).toBe(true);
    }
    const quiet = new WeatherModel(1337, known({}));
    for (let t = 0; t < 240; t += hours(0.5)) {
      const w = quiet.at(t);
      expect(w.sky).not.toBe('thunderstorm');
      expect(w.rain).toBeLessThan(0.5);
    }
  });

  it('is hot in a heat wave and never so hot outside one', () => {
    const wave = new WeatherModel(1337, known({ heat: [JULY, JULY + 1, JULY + 2] }));
    expect(wave.at(JULY + 1 + hours(9)).tempC).toBeGreaterThan(30);
    const plain = new WeatherModel(1337, known({}));
    for (let day = 15; day < 30; day++) expect(plain.at(day + hours(9)).tempC).toBeLessThan(31.5);
  });
});

it('points only at lessons that exist, and each sky brings up its own', () => {
  const ids = new Set(lore.lessons.map((l) => l.id));
  const model = new WeatherModel(1337);
  const seen = new Set<string>();
  for (let t = 0; t < 60; t += hours(1)) for (const id of signsOf(model.at(t), model.at(t), model.ground(t), Math.floor(t * 24) % 24 > 14)) seen.add(id);
  expect([...seen].filter((id) => !ids.has(id))).toEqual([]);
  // One year in one valley shows nearly all of them.
  expect(seen.size).toBeGreaterThan(14);
  for (const l of [...lore.lessons, ...lore.sayings]) expect(l.sources.length > 0 || !l.verified, l.id).toBe(true);
});

it('stages every kind of weather by hand, each called by its own name', () => {
  for (const name of SCENES) expect(stage(name, JULY + 0.3).weather.sky, name).toBeTruthy();
  for (const name of ['clear', 'fair', 'overcast', 'fog', 'rain', 'thunderstorm', 'snow', 'freezing_rain'] as const) expect(stage(name, JULY + 0.3).weather.sky).toBe(name);
  expect(FREE.strict).toBe(false);
});
