import { describe, expect, it } from 'vitest';
import * as A from '../src/sky/Astronomy';
import * as THREE from 'three/webgpu';
import { NightSky } from '../src/sky/NightSky';
import type { SkyState } from '../src/sky/SkyDome';
import catalogue from '../src/data/stars.json';
import figures from '../src/data/constellations.json';

// As in src/nature/Bearing.ts, which this branch does not have yet.
const turn = (from: number, to: number) => ((((to - from + 180) % 360) + 360) % 360) - 180;
const bearingTo = (x0: number, z0: number, x1: number, z1: number) => ((Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI + 360) % 360;

const stars = catalogue.stars as number[][];
const names = catalogue.names as Record<string, number>;
const place = (name: string, day: number, hour: number) => {
  const v = A.rotate(A.skyRotation(A.siderealTime(A.momentOf(day, hour / 24), hour / 24)), A.starMap(name as A.StarName));
  return { altitude: A.altitudeOf(v), azimuth: A.azimuthOf(v), v };
};
const highest = (name: string, day: number) => Math.max(...Array.from({ length: 24 * 12 }, (_, i) => place(name, day, i / 12).altitude));
const lowest = (name: string, day: number) => Math.min(...Array.from({ length: 24 * 12 }, (_, i) => place(name, day, i / 12).altitude));
const [SPRING, SUMMER, WINTER] = [0, 15.1, 45.3];

describe('the turning sky', () => {
  it('holds Polaris nearly still at the height of the latitude', () => {
    for (let h = 0; h < 24; h += 2) {
      const p = place('Polaris', 7, h);
      expect(Math.abs(p.altitude - 44.2)).toBeLessThan(0.8);
      expect(Math.min(p.azimuth, 360 - p.azimuth)).toBeLessThan(1.1);
    }
  });

  it('turns 15 degrees an hour, counter-clockwise about the pole for someone facing north', () => {
    const pole = A.horizontal(0, 90, 7, 0);
    const angle = (hour: number) => {
      const { v } = place('Dubhe', 7, hour);
      // Facing north, east (+x) is on the right.
      const up = { x: 0, y: Math.cos(44.2 * (Math.PI / 180)), z: Math.sin(44.2 * (Math.PI / 180)) };
      expect(Math.abs(up.y * pole.y + up.z * pole.z)).toBeLessThan(1e-9);
      return Math.atan2(v.y * up.y + v.z * up.z, v.x) * (180 / Math.PI);
    };
    for (const h of [1, 9, 20]) expect((angle(h + 1) - angle(h) + 540) % 360 - 180).toBeCloseTo(15.25, 0);
  });

  it('carries stars from east to west, highest in the south', () => {
    expect(highest('Sirius', WINTER)).toBeCloseTo(90 - 44.2 - 16.72, 0);
    const best = Array.from({ length: 288 }, (_, i) => place('Sirius', WINTER, i / 12)).reduce((a, b) => (b.altitude > a.altitude ? b : a));
    expect(best.azimuth).toBeGreaterThan(176);
    expect(best.azimuth).toBeLessThan(184);
    expect(place('Sirius', WINTER, 21).v.x).toBeGreaterThan(0);
    expect(place('Sirius', WINTER, 4).v.x).toBeLessThan(0);
  });

  it('brings stars up about four minutes earlier each real day', () => {
    const rises = (day: number) => {
      for (let h = 12; h < 36; h += 0.005) if (place('Aldebaran', day, h % 24).altitude > 0 && h > 12.01) return h;
      return NaN;
    };
    // One game day is a little over six real ones.
    expect(((rises(38) - rises(39)) * 60) / A.REAL_DAYS_PER_GAME_DAY).toBeCloseTo(3.94, 0);
  });
});

describe('the seasons of the stars', () => {
  it('puts Vega nearly overhead on summer evenings', () => {
    expect(place('Vega', 22, 22).altitude).toBeGreaterThan(80);
  });

  it('stands Orion in the south on winter evenings and hides it in midsummer', () => {
    const o = place('Alnilam', 50, 21.5);
    expect(o.altitude).toBeGreaterThan(40);
    expect(Math.abs(o.azimuth - 180)).toBeLessThan(25);
    for (let h = 20; h < 28; h++) expect(place('Alnilam', SUMMER, h % 24).altitude).toBeLessThan(0);
  });

  it('never lets the Big Dipper set, and keeps Cassiopeia across the pole from it', () => {
    for (const s of ['Dubhe', 'Merak', 'Phecda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid']) expect(lowest(s, 7)).toBeGreaterThan(3);
    const [, ra1] = stars[names.Megrez];
    const [, ra2] = stars[names.Schedar];
    expect(Math.abs(Math.abs(ra1 - ra2) - 180)).toBeLessThan(12);
    expect(place('Alioth', 7, 23).altitude).toBeGreaterThan(70);
    expect(place('Schedar', 7, 23).altitude).toBeLessThan(15);
  });
});

describe('the sun', () => {
  const noonHeight = (day: number) => Math.max(...Array.from({ length: 60 }, (_, i) => A.altitudeOf(A.sunVector(A.momentOf(day, 0.45 + i / 600), 0.45 + i / 600))));
  const bearing = (day: number, phase: number) => A.azimuthOf(A.sunVector(Math.floor(day) + phase - 0.25, phase));

  it('climbs to 69 degrees at midsummer and 22 at midwinter', () => {
    expect(noonHeight(SUMMER)).toBeCloseTo(69.2, 0);
    expect(noonHeight(WINTER)).toBeCloseTo(22.4, 0);
    expect(A.azimuthOf(A.sunVector(A.momentOf(20, 0.5), 0.5))).toBeGreaterThan(170);
  });

  it('rises northeast in summer, due east at the equinox and southeast in winter', () => {
    const [summer, equinox, winter] = [SUMMER, SPRING, WINTER].map((d) => ({ d, t: A.sunTimes(d) }));
    expect(Math.abs(bearing(summer.d, summer.t.sunrise) - 55.2)).toBeLessThan(1.2);
    expect(Math.abs(bearing(equinox.d, equinox.t.sunrise) - 89.2)).toBeLessThan(1.2);
    expect(Math.abs(bearing(winter.d, winter.t.sunrise) - 122.7)).toBeLessThan(1.2);
    expect(Math.abs(summer.t.dayLength - 15.47)).toBeLessThan(1 / 6);
    expect(Math.abs(equinox.t.dayLength - 12.2)).toBeLessThan(1 / 6);
    expect(Math.abs(winter.t.dayLength - 8.91)).toBeLessThan(1 / 6);
  });

  it('orders the twilights, longest at midsummer', () => {
    for (let d = 0; d < 60; d += 5) {
      const t = A.sunTimes(d);
      expect(t.astronomical![0]).toBeLessThan(t.nautical![0]);
      expect(t.nautical![0]).toBeLessThan(t.civil![0]);
      expect(t.civil![0]).toBeLessThan(t.sunrise);
      expect(t.sunset).toBeLessThan(t.civil![1]);
      expect(t.nautical![1]).toBeLessThan(t.astronomical![1]);
    }
    const length = (d: number) => A.sunTimes(d).astronomical![1] - A.sunTimes(d).sunset;
    expect(length(SUMMER)).toBeGreaterThan(length(SPRING) * 1.2);
  });

  it('runs smoothly through midnight and dawn', () => {
    const e = new A.Ephemeris();
    const last = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 400; i++) {
      const moment = 14 + i / 100;
      e.update(Math.floor(moment), A.phaseOf(moment));
      if (i) {
        expect(A.separation(last, e.sun.dir)).toBeLessThan(3.8);
        expect(A.separation(last, e.sun.dir)).toBeGreaterThan(3);
      }
      Object.assign(last, e.sun.dir);
    }
  });

  it('keeps the calendar', () => {
    expect(A.calendarDate(0)).toEqual({ month: 3, day: 20 });
    expect(A.calendarDate(15.1).month).toBe(6);
    expect(A.calendarDate(60)).toEqual({ month: 3, day: 20 });
  });
});

describe('the moon', () => {
  const dayWith = (elongation: number) => ((elongation - A.moonElongation(0) + 360) % 360) * (A.LUNAR_MONTH / 360);

  it('is opposite the sun when full, and rises about sunset', () => {
    for (const month of [0, 1]) {
      const full = dayWith(180) + month * A.LUNAR_MONTH;
      expect(A.separation(A.sunEquatorial(full), A.moonEquatorial(full))).toBeGreaterThan(174);
      expect(A.moonIllumination(full)).toBeCloseTo(1, 3);
      const day = Math.floor(full);
      const set = A.sunTimes(day).sunset;
      expect(Math.abs(A.altitudeOf(A.moonVector(A.momentOf(day, set), set)))).toBeLessThan(12);
    }
  });

  it('is near the sun when new and high at sunset at first quarter', () => {
    const fresh = dayWith(0);
    expect(A.separation(A.sunEquatorial(fresh), A.moonEquatorial(fresh))).toBeLessThan(5.3);
    expect(A.moonBrightness(fresh)).toBeLessThan(0.001);
    const quarter = Math.floor(dayWith(90));
    const set = A.sunTimes(quarter).sunset;
    const v = A.moonVector(A.momentOf(quarter, set), set);
    expect(A.altitudeOf(v)).toBeGreaterThan(38);
    expect(Math.abs(A.azimuthOf(v) - 180)).toBeLessThan(35);
  });

  it('lights the ground by phase and height', () => {
    expect(A.moonBrightness(dayWith(90))).toBeGreaterThan(0.05);
    expect(A.moonBrightness(dayWith(90))).toBeLessThan(0.15);
    expect(A.moonlight(dayWith(180), 0.5)).toBe(0);
  });
});

describe('finding the way', () => {
  const across = (name: A.StarName, day: number, rising: boolean) => {
    let [lo, hi] = [0, 0];
    for (let i = 0; i < 2400; i++) {
      const [p, q] = [i / 2400, (i + 1) / 2400];
      const [a, b] = [A.starDirection(name, day, p).altitude, A.starDirection(name, day, q % 1).altitude];
      if (rising ? a < 0 && b >= 0 : a >= 0 && b < 0) [lo, hi] = [p, q];
    }
    return A.starDirection(name, day, (lo + hi) / 2).azimuth;
  };

  it('keeps the pole of the sky exactly over true north, at the height of the latitude', () => {
    for (let i = 0; i < 40; i++) {
      const pole = A.horizontal(77, 90, i * 1.37, (i * 0.171) % 1);
      expect(pole.x).toBeCloseTo(0, 9);
      expect(bearingTo(0, 0, pole.x, pole.z) % 360).toBeCloseTo(0, 6);
      expect(A.altitudeOf(pole)).toBeCloseTo(44.2, 6);
      const polaris = A.polarisDirection(i * 1.37);
      expect(Math.abs(turn(0, polaris.azimuth))).toBeLessThan(0.95);
      expect(Math.abs(polaris.altitude - 44.2)).toBeLessThan(0.7);
    }
  });

  it('leads from the pointers of the Dipper to Polaris, five steps on', () => {
    for (const hour of [20, 23, 2, 5]) {
      const [merak, dubhe, polaris] = (['Merak', 'Dubhe', 'Polaris'] as const).map((n) => place(n, 7, hour).v);
      const step = A.separation(merak, dubhe);
      const on = A.separation(dubhe, polaris);
      expect(on / step).toBeGreaterThan(4.8);
      expect(on / step).toBeLessThan(5.6);
      // How far the line through the pointers passes from Polaris.
      const n = { x: merak.y * dubhe.z - merak.z * dubhe.y, y: merak.z * dubhe.x - merak.x * dubhe.z, z: merak.x * dubhe.y - merak.y * dubhe.x };
      const miss = Math.abs(n.x * polaris.x + n.y * polaris.y + n.z * polaris.z) / Math.hypot(n.x, n.y, n.z);
      expect(Math.asin(miss) * (180 / Math.PI)).toBeLessThan(3.2);
    }
  });

  it("raises Orion's belt due east and sets it due west", () => {
    expect(Math.abs(across('Mintaka', 50, true) - 90)).toBeLessThan(0.6);
    expect(Math.abs(across('Mintaka', 50, false) - 270)).toBeLessThan(0.6);
    for (const star of ['Alnilam', 'Alnitak'] as const) {
      expect(Math.abs(across(star, 50, true) - 90)).toBeLessThan(3);
      expect(Math.abs(across(star, 50, false) - 270)).toBeLessThan(3);
    }
  });

  it('puts the noon sun due south, and the sun due east and west at equinox sunrise and sunset', () => {
    for (let d = 0; d < 60; d += 4) expect(Math.abs(turn(180, A.sunDirection(d, 0.5).azimuth))).toBeLessThan(8);
    const t = A.sunTimes(30.6);
    expect(Math.abs(A.sunDirection(30, t.sunrise).azimuth - 90)).toBeLessThan(2.5);
    expect(Math.abs(A.sunDirection(30, t.sunset).azimuth - 270)).toBeLessThan(2.5);
  });

  it('turns the lit edge of the moon to the sun all night long', () => {
    for (let day = 1; day < 29; day += 2) {
      for (const p of [0.1, 0.35, 0.6, 0.85]) {
        const { fraction, waxing, limb } = A.moonPhase(day, p);
        const moon = A.moonDirection(day, p);
        const sun = A.sunDirection(day, p);
        const [m, s] = [A.moonVector(A.momentOf(day, p), p), A.sunVector(A.momentOf(day, p), p)];
        // Step from the moon toward its lit edge, and we should be nearer the sun.
        const [c, k] = [Math.cos((limb * Math.PI) / 180) * 0.01, Math.sin((limb * Math.PI) / 180) * 0.01];
        const flat = Math.hypot(m.x, m.z);
        const next = { x: m.x - (m.z / flat) * k - ((m.x * m.y) / flat) * c, y: m.y + flat * c, z: m.z + (m.x / flat) * k - ((m.z * m.y) / flat) * c };
        const size = Math.hypot(next.x, next.y, next.z);
        const gained = A.separation(m, s) - A.separation({ x: next.x / size, y: next.y / size, z: next.z / size }, s);
        expect(gained).toBeGreaterThan(0.5);
        // The lit share agrees with how far apart the two are seen to stand.
        expect(Math.abs((1 - Math.cos((A.separation(m, s) * Math.PI) / 180)) / 2 - fraction)).toBeLessThan(0.02);
        if (sun.altitude < 5 && sun.altitude > -5 && p > 0.5 && fraction > 0.1 && fraction < 0.9) expect(moon.altitude > 0).toBe(waxing);
      }
    }
  });

  it('brings the moon up about fifty minutes later each day', () => {
    const later: number[] = [];
    for (let d = 8; d < 24; d++) {
      const [a, b] = [A.moonTimes(d).rise, A.moonTimes(d + 1).rise];
      if (a < 1.4 && b < 1.4 && b > a) later.push((b - a) * 1440);
    }
    expect(later.length).toBeGreaterThan(8);
    expect(later.reduce((x, y) => x + y) / later.length).toBeGreaterThan(38);
    expect(later.reduce((x, y) => x + y) / later.length).toBeLessThan(62);
    expect(A.moonPhase(11.5).name).toBe('full');
    expect(A.moonPhase(0).name).toBe('waxing crescent');
  });

  it('answers for daylight, twilight, horizon, cloud and storm whether a star can be seen', () => {
    const sky = new NightSky();
    const at = (day: number, phase: number, cloud = 0, storm = 0) => {
      const state = (sky as unknown as { state: SkyState }).state;
      state.dark.value = A.sunDirection(day, phase).altitude < -15 ? 1 : 0;
      state.cover.value = Math.max(cloud, storm);
      state.storm.value = storm;
      sky.update({ yearDay: day, phase, cameraPos: new THREE.Vector3(), twilight: state.dark.value, cloud, storm });
    };
    at(3, 0.95);
    for (const star of ['Polaris', 'Dubhe', 'Merak', 'Arcturus'] as const) expect(sky.isVisible(star), star).toBe(true);
    expect(sky.isVisible('Antares')).toBe(false);
    at(3, 0.5);
    expect(sky.isVisible('Polaris')).toBe(false);
    expect(sky.constellationAt(new THREE.Vector3(0, 1, -1))).toBeNull();
    at(3, 0.95, 1, 1);
    expect(sky.isVisible('Polaris')).toBe(false);
    at(3, 0.95);
    const v = A.rotate(sky.ephemeris.rotation, A.starMap('Megrez'));
    expect(sky.constellationAt(new THREE.Vector3(v.x, v.y, v.z))?.id).toBe('UMa');
  });
});

describe('the planets', () => {
  it('match the real sky of 2026', () => {
    const at = (id: A.PlanetId, day: number) => {
      const v = { x: 0, y: 0, z: 0 };
      const magnitude = A.planetEquatorial(id, day, v);
      return { v, magnitude, elongation: A.separation(v, A.sunEquatorial(day)) };
    };
    // 20 March 2026: Jupiter in Gemini near 6h 58m, +23; Saturn just past the sun in Pisces.
    const jupiter = at('Jupiter', 0);
    expect(A.separation(jupiter.v, A.equatorial(104.5, 23))).toBeLessThan(2);
    expect(jupiter.magnitude).toBeLessThan(-2);
    expect(at('Saturn', 0).elongation).toBeLessThan(12);
    for (let d = 0; d < 120; d += 3) {
      expect(at('Venus', d).elongation).toBeLessThan(48);
      expect(at('Venus', d).magnitude).toBeLessThan(-3.3);
      for (const id of A.PLANETS) expect(Math.abs(A.declinationOf(at(id, d).v))).toBeLessThan(30);
    }
  });
});

describe('the star data', () => {
  it('is a real catalogue, complete to fourth magnitude', () => {
    expect(stars.length).toBeGreaterThan(1400);
    expect(stars.filter((s) => s[3] <= 4).length).toBeGreaterThan(400);
    for (const [, ra, dec, mag, bv] of stars) {
      expect(ra >= 0 && ra < 360 && dec > -60 && dec <= 90 && mag > -1.5 && mag < 6.5 && bv > -0.4 && bv < 4).toBe(true);
    }
    // Known positions: Sirius 6h 45m 09s, -16 42 58; Vega 18h 36m 56s, +38 47 01.
    expect(stars[names.Sirius].slice(1, 4)).toEqual([101.287, -16.716, -1.46]);
    expect(stars[names.Vega].slice(1, 4)).toEqual([279.235, 38.784, 0.03]);
  });

  it('draws every figure between stars that belong together', () => {
    expect(figures.length).toBeGreaterThanOrEqual(35);
    expect(new Set(figures.map((f) => f.id)).size).toBe(figures.length);
    for (const f of figures) {
      expect(['spring', 'summer', 'autumn', 'winter']).toContain(f.season);
      for (const text of [f.name, f.meaning, f.find, f.fact, f.people]) expect(text.length).toBeGreaterThanOrEqual(3);
      expect(f.sources.every((s) => s.startsWith('https://'))).toBe(true);
      for (const [a, b] of f.lines) expect(A.separation(A.equatorial(stars[a][1], stars[a][2]), A.equatorial(stars[b][1], stars[b][2]))).toBeLessThan(23);
    }
  });

  it('names the season when each figure stands high in the evening', () => {
    const middle = { spring: 7, summer: 22, autumn: 37, winter: 52 };
    for (const f of figures) {
      const indices = [...new Set(f.lines.flat())];
      const height = (day: number) => Math.max(...[21, 22].map((h) => indices.reduce((sum, i) => sum + A.altitudeOf(A.horizontal(stars[i][1], stars[i][2], A.momentOf(day, h / 24), h / 24)), 0) / indices.length));
      const seasons = Object.entries(middle).map(([s, d]) => [s, height(d)] as const).sort((a, b) => b[1] - a[1]);
      expect(seasons.slice(0, 2).map(([s]) => s), `${f.id} ${seasons.map(([s, h]) => `${s} ${h.toFixed(0)}`).join(', ')}`).toContain(f.season);
    }
  });
});
