import { describe, expect, it } from 'vitest';
import { FAUNA_RECORDS, FLORA_RECORDS, SKY_RECORDS } from '../src/nature/Expedition';
import type { WeatherNow } from '../src/nature/types';
import { Almanac, WONDERS, conditionsLine, hourly, hoursOn, wishes, wonder, type WonderId, type WonderMoment } from '../src/nature/Wonders';
import { LEAF_FLOOR, LEAF_TOP, leavesAt } from '../src/nature/LeafCalendar';
import { WONDER_VOICES, composeWonder, type WonderVoice } from '../src/sound/WonderSound';
import { renderNotes } from '../src/sound/Score';
import { calendarDate, moonlight, sunTimes } from '../src/sky/Astronomy';
import trees from '../src/data/trees.json';

const FAIR: WeatherNow = { sky: 'fair', tempC: 12, windMs: 2, windFrom: 180, rain: 0, snowfall: 0, fog: 0, pressure: 1017, pressureTrend: 0 };
const RAIN: WeatherNow = { ...FAIR, sky: 'rain', rain: 0.6, tempC: 9 };
const sun = (day: number) => {
  const t = sunTimes(day);
  return { sunrise: t.sunrise * 24, sunset: t.sunset * 24 };
};
const at = (day: number, hour: number, weather: Partial<WeatherNow> = {}, health = 1): WonderMoment => ({
  day, hour, ...sun(day), weather: { ...FAIR, ...weather }, health, moonlight: moonlight(day + (((hour - 6 + 24) % 24) / 24), hour / 24),
});
const hash = (n: number) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

/** What SceneManager.weatherNow gives before there is a weather system: no wind to speak of, always from the west. */
const plain = (day: number, hour: number): WeatherNow => {
  const usual = [9, 21, 10, -7][Math.floor((day % 60) / 15)];
  return { ...FAIR, tempC: usual + 5 * Math.sin(((hour - 9) / 24) * Math.PI * 2), windMs: 2.5, windFrom: 270 };
};
/** Weather that takes no notice of anyone: rain, wind and cold drawn at random each half day. */
const fickle = (day: number, hour: number): WeatherNow => {
  const k = day * 2 + (hour >= 6 && hour < 18 ? 0 : 1);
  const wet = hash(k + 0.3) < 0.3;
  const base = plain(day, hour);
  return { ...base, tempC: base.tempC + (hash(k + 5) - 0.5) * 12, windMs: hash(k + 9) * 9, windFrom: hash(k + 2) * 360, rain: wet && base.tempC > 0 ? 0.5 : 0, snowfall: wet && base.tempC <= 0 ? 0.5 : 0, sky: wet ? 'rain' : hash(k + 7) < 0.3 ? 'overcast' : 'clear' };
};

/** Hours for which each moment happens in a year. */
function live(weather: (day: number, hour: number) => WeatherNow, year: number, almanac = new Almanac()): Map<WonderId, number> {
  const hours = new Map<WonderId, number>();
  for (let day = year * 60; day < (year + 1) * 60; day++) {
    for (let h = 6; h < 30; h += 0.1) {
      const hour = h % 24;
      for (const [id] of almanac.update(at(day, hour, weather(day, hour)))) hours.set(id, (hours.get(id) ?? 0) + 0.1);
    }
  }
  return hours;
}

describe('the almanac', () => {
  it('keeps every appointment every year in ordinary weather, and nearly every one in bad', () => {
    const settled = new Almanac();
    const rough = new Almanac();
    const missed: string[] = [];
    for (let year = 0; year < 6; year++) {
      const easy = live(plain, year, settled);
      const hard = live(fickle, year, rough);
      // An hour is twenty seconds at the usual pace, and longer for someone watching.
      for (const w of WONDERS) {
        expect(easy.get(w.id) ?? 0, `${w.id}, year ${year}`).toBeGreaterThan(0.75);
        if (!((hard.get(w.id) ?? 0) > 0.75)) missed.push(`${w.id} ${year}`);
      }
    }
    expect(missed.length, missed.join(', ')).toBeLessThanOrEqual(6 * WONDERS.length * 0.08);
  }, 60000);

  it('comes at its best in a year whose weather grants its wishes', () => {
    for (let year = 0; year < 3; year++) {
      for (const { id, day, hours, weather } of wishes(year, sun)) {
        const kind: WeatherNow = {
          ...FAIR, sky: weather.rainMin ? 'rain' : weather.fogMin ? 'fog' : 'clear', fog: weather.fogMin ?? 0, rain: weather.rainMin ?? 0, tempC: weather.tempMin ?? weather.tempMax ?? 12,
          windMs: weather.windMin ?? weather.windMax ?? 2, windFrom: weather.windFrom?.[0] ?? 180,
        };
        // Early in its window, so that nothing is being settled for; the moon keeps its own calendar.
        if (id === 'night_geese') continue;
        const almanac = new Almanac([{ ...wonder(id), grace: 0 }]);
        expect(almanac.update(at(day, ((hours[0] + hours[1]) / 2) % 24, kind)).get(id), `${id}, year ${year}`).toBe(1);
      }
    }
  });

  it('unfolds the same way twice', () => {
    expect([...live(fickle, 1)]).toEqual([...live(fickle, 1)]);
  }, 60000);

  it('sends the salamanders out in the first warm rain after dark, and not before', () => {
    const night = (weather: Partial<WeatherNow>, day = 4, hour = 21) => new Almanac().update(at(day, hour, weather)).has('big_night');
    expect(night(RAIN)).toBe(true);
    expect(night({})).toBe(false);
    expect(night({ ...RAIN, tempC: 1 })).toBe(false);
    expect(night(RAIN, 4, 14)).toBe(false);
    expect(night(RAIN, 20)).toBe(false);
  });

  it('lets a shower keep the ground wet for a few hours', () => {
    const a = new Almanac();
    a.update(at(4, 17, RAIN));
    expect(a.update(at(4, 21, { tempC: 9 })).has('big_night')).toBe(true);
    expect(a.update(at(5, 21, { tempC: 9 })).has('big_night')).toBe(false);
  });

  it('settles for less only on its last days, and only if it has not come', () => {
    const wind = { windFrom: 180 };
    expect(new Almanac().update(at(29, 12, wind)).has('hawk_kettle')).toBe(false);
    expect(new Almanac().update(at(30, 12, wind)).has('hawk_kettle')).toBe(true);
    const flown = new Almanac();
    flown.update(at(29, 12, { windFrom: 320, windMs: 5 }));
    expect(flown.update(at(30, 12, wind)).has('hawk_kettle')).toBe(false);
  });

  it('needs clean water for a spinner fall', () => {
    const evening = (health: number) => new Almanac().update(at(12, sun(12).sunset - 0.3, { tempC: 15 }, health)).has('spinner_fall');
    expect(evening(0.8)).toBe(true);
    expect(evening(0.3)).toBe(false);
  });

  it('waits for a moon to send the geese over', () => {
    const night = (light: number) => new Almanac().update({ ...at(34, 21), moonlight: light }).has('night_geese');
    expect(night(0.5)).toBe(true);
    expect(night(0)).toBe(false);
  });

  it('runs past midnight without a break', () => {
    const w = wonder('luna_moths');
    const day = { ...sun(13) };
    expect(hourly(w, { ...day, hour: 23.9 })).toBe(1);
    expect(hourly(w, { ...day, hour: 0.2 })).toBe(1);
    expect(hourly(w, { ...day, hour: 3 })).toBe(0);
    expect(hoursOn(wonder('sky_dance'), day)[0]).toBeCloseTo(day.sunset + wonder('sky_dance').hours.from);
  });

  it('meets the showers on their real dates', () => {
    for (const [id, month, date] of [['perseids', 8, 12], ['geminids', 12, 13]] as const) {
      const [from, to] = wonder(id).window.map((d, i) => calendarDate(d + i * 0.99));
      const days = (m: number, d: number) => m * 31 + d;
      expect(days(from.month, from.day)).toBeLessThanOrEqual(days(month, date));
      expect(days(to.month, to.day)).toBeGreaterThanOrEqual(days(month, date));
    }
  });
});

describe('bearing witness', () => {
  it('writes a moment down once a year, after it has been watched a while', () => {
    const a = new Almanac();
    const heard: boolean[] = [];
    a.onWitness = (_m, _r, first) => heard.push(first);
    const now = at(4, 21, RAIN);
    expect(a.attend('big_night', 5, now, 200, -20)).toBe(false);
    expect(a.attend('big_night', 20, now, 200, -20)).toBe(true);
    expect(a.attend('big_night', 60, now, 200, -20)).toBe(false);
    expect(a.attend('big_night', 60, at(64, 21, RAIN), 200, -20)).toBe(true);
    expect(heard).toEqual([true, false]);
    expect(conditionsLine(a.memories[0])).toBe('13 April, first year, 21:00. Rain, 9 °C, light wind from the south.');
  });

  it('remembers through a save, and shrugs off a bad one', () => {
    const a = new Almanac();
    a.update(at(4, 21, RAIN));
    a.attend('big_night', 60, at(4, 21, RAIN), 1, 2);
    const b = new Almanac();
    b.load(a.serialize());
    expect(b.memories).toEqual(a.memories);
    expect(b.since('big_night', 6)).toBe(2);
    expect(b.since('big_night', 20)).toBe(null);
    for (const bad of ['{', '{"memories":[{"id":"nope"}],"last":3}', null]) b.load(bad);
    expect(b.memories).toEqual([]);
  });

  it('reads Maren out a day ahead, once, and not for what has been seen', () => {
    const a = new Almanac();
    expect(a.morningLine(0)).toBe(null);
    const line = a.morningLine(2);
    expect(line?.record.id).toBe('big_night');
    expect(a.morningLine(2)?.record.id).toBe('sky_dance');
    expect(a.morningLine(3)).toBe(null);
    a.attend('big_night', 60, at(4, 21, RAIN), 0, 0);
    expect(a.morningLine(62)?.record.id).toBe('sky_dance');
  });
});

describe('what the wonders say', () => {
  it('names real things, cites its sources and owns up to what was not checked', () => {
    const known = new Set([...FAUNA_RECORDS, ...FLORA_RECORDS, ...SKY_RECORDS, ...trees.trees, { id: 'brook_trout' }].map((r) => r.id));
    for (const w of WONDERS) {
      for (const s of w.subjects) expect(known.has(s), `${w.id}: ${s}`).toBe(true);
      expect(w.sources.length, w.id).toBeGreaterThan(0);
      expect(w.signs.length, w.id).toBeGreaterThan(0);
      if (!w.verified) expect(w.unchecked.length, w.id).toBeGreaterThan(0);
      for (const text of [w.maren, w.passage, ...w.signs]) expect(text).not.toMatch(/!|—/);
      expect(w.window[1]).toBeGreaterThanOrEqual(w.window[0]);
    }
  });

  it('asks the weather for one day each', () => {
    const asked = wishes(2, sun);
    expect(new Set(asked.map((w) => w.day)).size).toBe(asked.length);
    for (const w of asked) {
      const [from, to] = wonder(w.id).window;
      expect(w.day - 120).toBeGreaterThanOrEqual(from);
      expect(w.day - 120).toBeLessThanOrEqual(to);
    }
  });
});

describe('leaves on the mountain', () => {
  const on = (day: number, up: number) => leavesAt(day / 60, up);

  it('stays bare over the spring flowers, then greens from the valley up', () => {
    expect(LEAF_TOP).toBeGreaterThan(LEAF_FLOOR);
    for (const day of wonder('nine_days').window) expect(on(day, 0).amount).toBeLessThan(0.3);
    expect(on(10, 0).amount).toBeGreaterThan(on(10, 1).amount + 0.3);
    for (const day of [15, 20, 28]) for (const up of [0, 1]) expect(on(day, up).amount).toBe(1);
  });

  it('turns from the top down, and lets go in the same order', () => {
    expect(on(32, 1).turned).toBeGreaterThan(on(32, 0).turned + 0.3);
    expect(on(37, 1).amount).toBeLessThan(on(37, 0).amount - 0.3);
    // Plenty still to fall on the morning they fall.
    expect(on(wonder('leaf_fall').window[0], 0).amount).toBeGreaterThan(0.9);
    expect(on(42, 0).amount).toBe(0);
    expect(leavesAt(50 / 60, 0, 0.2).amount).toBeCloseTo(0.2);
    expect(leavesAt(1 / 60, 0, 0.2).amount).toBeCloseTo(0.2);
  });
});

describe('the sounds of it', () => {
  it('renders every voice clean and within bounds', () => {
    for (const name of Object.keys(WONDER_VOICES) as WonderVoice[]) {
      const { left } = renderNotes(composeWonder(name, 3), 16000, 3);
      let peak = 0;
      for (const v of left) peak = Math.max(peak, Math.abs(v));
      expect(Number.isFinite(peak) && peak > 0.02 && peak < 4, `${name}: ${peak}`).toBe(true);
    }
  });
});
