import catalogue from '../data/stars.json';

/**
 * Where everything in the sky is, for an observer in northern New Hampshire. Pure arithmetic: no rendering.
 *
 * Time comes as the game keeps it. `yearDay` counts game days, 60 to the year, and turns over at dawn (phase 0.25);
 * its fraction is the time since then. `phase` is local mean solar time, 0 at midnight and 0.5 at noon.
 * World axes: +x east, +y up, -z true north, as in nature/Bearing.ts. The pole of the sky stands over -z, 44.2 degrees up.
 */

export const LATITUDE = 44.2;
export const LONGITUDE = -71.5;
export const YEAR_DAYS = 60;
export const REAL_DAYS_PER_GAME_DAY = 365.25 / YEAR_DAYS;
export const DAWN_PHASE = 0.25;
/** Game days from one new moon to the next. */
export const LUNAR_MONTH = 29.53;
/** Days from noon UT on 1 January 2000 to six in the morning, local time, on 20 March 2026. */
const EPOCH = 9574.95;
/** How far the moon stands east of the sun as the first day begins: a young crescent on the first evening. */
const FIRST_ELONGATION = 40;

const RAD = Math.PI / 180;
const OBLIQUITY = 23.4393 * RAD;
const SIN_LAT = Math.sin(LATITUDE * RAD);
const COS_LAT = Math.cos(LATITUDE * RAD);
const MOON_PARALLAX = 0.95;
/** The upper limb touches the horizon, lifted by refraction. */
export const RISE_ALTITUDE = -0.833;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const wrap = (v: number, n: number): number => ((v % n) + n) % n;

/** Phase of the day (0 – 1 from midnight) at a moment of the year. */
export const phaseOf = (yearDay: number): number => wrap(yearDay + DAWN_PHASE, 1);

/** The moment of the year when `phase` falls on the same day and night as `day`, which begin at dawn. */
export const momentOf = (day: number, phase: number): number => Math.floor(day) + wrap(phase - DAWN_PHASE, 1);

/** Real days since the start of 2000 (J2000). */
export const realDays = (yearDay: number): number => EPOCH + yearDay * REAL_DAYS_PER_GAME_DAY;

/** The real calendar date a game day stands for: day 0 is 20 March. */
export function calendarDate(yearDay: number): { month: number; day: number } {
  const d = new Date(Date.UTC(2026, 2, 20) + Math.floor(wrap(yearDay, YEAR_DAYS) * REAL_DAYS_PER_GAME_DAY + 1e-6) * 86400000);
  return { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Real days from 1 January, 0 – 365. */
export const dayOfRealYear = (yearDay: number): number => wrap(78.25 + yearDay * REAL_DAYS_PER_GAME_DAY, 365.25);

const meanSunLongitude = (days: number): number => wrap(280.46 + 0.9856474 * days, 360);

/** Ecliptic longitude of the sun, degrees. */
export function sunLongitude(yearDay: number): number {
  const d = realDays(yearDay);
  const g = (357.528 + 0.9856003 * d) * RAD;
  return wrap(280.46 + 0.9856474 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g), 360);
}

/** Local sidereal time in degrees: the right ascension now crossing the meridian. */
export const siderealTime = (yearDay: number, phase = phaseOf(yearDay)): number => wrap(meanSunLongitude(realDays(yearDay)) + (phase - 0.5) * 360, 360);

/** Unit vector toward a right ascension and declination in degrees: x to the March equinox, z to the pole. */
export function equatorial(ra: number, dec: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const c = Math.cos(dec * RAD);
  out.x = c * Math.cos(ra * RAD);
  out.y = c * Math.sin(ra * RAD);
  out.z = Math.sin(dec * RAD);
  return out;
}

/** Slow swing of the earth's axis since the star catalogue's date (2000), to 2026: three small turns, in degrees. */
const PRECESSION = { zeta: 0.1679, z: 0.1679, theta: 0.1459 };

/** Moves a star-map vector from the axes of the year 2000 to those of the game's year. */
export function precess(v: Vec3, out: Vec3 = v): Vec3 {
  const a = Math.atan2(v.y, v.x) + PRECESSION.zeta * RAD;
  const flat = Math.hypot(v.x, v.y);
  const c = Math.cos(PRECESSION.theta * RAD);
  const s = Math.sin(PRECESSION.theta * RAD);
  const x = c * flat * Math.cos(a) - s * v.z;
  const y = flat * Math.sin(a);
  const z = s * flat * Math.cos(a) + c * v.z;
  const turn = PRECESSION.z * RAD;
  out.x = x * Math.cos(turn) - y * Math.sin(turn);
  out.y = x * Math.sin(turn) + y * Math.cos(turn);
  out.z = z;
  return out;
}

export const declinationOf = (v: Vec3): number => Math.asin(v.z / Math.hypot(v.x, v.y, v.z)) / RAD;
export const rightAscensionOf = (v: Vec3): number => wrap(Math.atan2(v.y, v.x) / RAD, 360);

function ecliptic(lon: number, lat: number, out: Vec3): Vec3 {
  const c = Math.cos(lat * RAD);
  const x = c * Math.cos(lon * RAD);
  const y = c * Math.sin(lon * RAD);
  const z = Math.sin(lat * RAD);
  out.x = x;
  out.y = y * Math.cos(OBLIQUITY) - z * Math.sin(OBLIQUITY);
  out.z = y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY);
  return out;
}

/** Row-major rotation from equatorial axes to world axes at a sidereal time in degrees. */
export function skyRotation(lst: number, out: number[] | Float64Array = new Array(9)): number[] | Float64Array {
  const c = Math.cos(lst * RAD);
  const s = Math.sin(lst * RAD);
  out[0] = -s;
  out[1] = c;
  out[2] = 0;
  out[3] = COS_LAT * c;
  out[4] = COS_LAT * s;
  out[5] = SIN_LAT;
  out[6] = SIN_LAT * c;
  out[7] = SIN_LAT * s;
  out[8] = -COS_LAT;
  return out;
}

export function rotate(m: ArrayLike<number>, v: Vec3, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const { x, y, z } = v;
  out.x = m[0] * x + m[1] * y + m[2] * z;
  out.y = m[3] * x + m[4] * y + m[5] * z;
  out.z = m[6] * x + m[7] * y + m[8] * z;
  return out;
}

/** The reverse of {@link rotate}: from the world back to the star map. */
export function unrotate(m: ArrayLike<number>, v: Vec3, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const { x, y, z } = v;
  out.x = m[0] * x + m[3] * y + m[6] * z;
  out.y = m[1] * x + m[4] * y + m[7] * z;
  out.z = m[2] * x + m[5] * y + m[8] * z;
  return out;
}

/** World direction of a point on the star map. */
export const horizontal = (ra: number, dec: number, yearDay: number, phase = phaseOf(yearDay)): Vec3 => rotate(skyRotation(siderealTime(yearDay, phase)), equatorial(ra, dec));

/** Degrees above the horizon. */
export const altitudeOf = (v: Vec3): number => Math.asin(Math.max(-1, Math.min(1, v.y))) / RAD;
/** Compass bearing in degrees: 0 north, 90 east. */
export const azimuthOf = (v: Vec3): number => wrap(Math.atan2(v.x, -v.z) / RAD, 360);
export const separation = (a: Vec3, b: Vec3): number => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))) / RAD;

export const sunEquatorial = (yearDay: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 => ecliptic(sunLongitude(yearDay), 0, out);

/** How far the moon stands east of the sun, 0 – 360 degrees: 0 new, 90 first quarter, 180 full. */
export const moonElongation = (yearDay: number): number => wrap(FIRST_ELONGATION + (360 * yearDay) / LUNAR_MONTH, 360);

export function moonEquatorial(yearDay: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const lon = sunLongitude(yearDay) + moonElongation(yearDay);
  const node = 125.04 - 0.0529538 * realDays(yearDay);
  return ecliptic(lon, 5.14 * Math.sin((lon - node) * RAD), out);
}

/** Lit share of the moon's face, 0 – 1. */
export const moonIllumination = (yearDay: number): number => (1 - Math.cos(moonElongation(yearDay) * RAD)) / 2;

/** Brightness of the moon next to a full one. A half moon gives only about a tenth of the light. */
export function moonBrightness(yearDay: number): number {
  const i = Math.abs(180 - moonElongation(yearDay));
  return 10 ** (-0.4 * (0.026 * i + 4e-9 * i ** 4));
}

/** Light the moon throws on the ground, 0 – 1 (a full moon high overhead). */
export function moonlight(yearDay: number, phase = phaseOf(yearDay)): number {
  const alt = altitudeOf(moonVector(yearDay, phase));
  if (alt <= 0) return 0;
  return moonBrightness(yearDay) * Math.sin(alt * RAD) * 10 ** (-0.4 * 0.2 * (airmass(alt) - 1));
}

/** Atmosphere looked through, relative to straight up. */
export const airmass = (altitude: number): number => 1 / (Math.sin(Math.max(0, altitude) * RAD) + 0.50572 * (Math.max(0, altitude) + 6.07995) ** -1.6364);

/** Being close, the moon hangs lower for us than from the middle of the earth. */
function lower(v: Vec3): Vec3 {
  v.y -= MOON_PARALLAX * RAD;
  const n = 1 / Math.hypot(v.x, v.y, v.z);
  v.x *= n;
  v.y *= n;
  v.z *= n;
  return v;
}

/** Unit vectors toward the sun and moon in the world. */
export const moonVector = (yearDay: number, phase = phaseOf(yearDay)): Vec3 => lower(rotate(skyRotation(siderealTime(yearDay, phase)), moonEquatorial(yearDay)));
export const sunVector = (yearDay: number, phase = phaseOf(yearDay)): Vec3 => rotate(skyRotation(siderealTime(yearDay, phase)), sunEquatorial(yearDay));

export type PlanetId = 'Venus' | 'Mars' | 'Jupiter' | 'Saturn';
export const PLANETS: readonly PlanetId[] = ['Venus', 'Mars', 'Jupiter', 'Saturn'];

/** Mean orbits at J2000 (Standish, JPL): size (au), eccentricity, inclination, longitude and its daily motion, perihelion, node. */
const ORBITS: Record<PlanetId | 'Earth', readonly [number, number, number, number, number, number, number]> = {
  Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 1.602130474, 131.60246718, 76.67984255],
  Earth: [1.00000261, 0.01671123, 0, 100.46457166, 0.985609106, 102.93768193, 0],
  Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, 0.524032929, -23.94362959, 49.55953891],
  Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 0.083086762, 14.72847983, 100.47390909],
  Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 0.033470629, 92.59887831, 113.66242448],
};

function heliocentric(id: keyof typeof ORBITS, days: number, out: Vec3): Vec3 {
  const [a, e, inc, l0, rate, peri, node] = ORBITS[id];
  const m = (l0 + rate * days - peri) * RAD;
  let ecc = m;
  for (let i = 0; i < 5; i++) ecc -= (ecc - e * Math.sin(ecc) - m) / (1 - e * Math.cos(ecc));
  const px = a * (Math.cos(ecc) - e);
  const py = a * Math.sqrt(1 - e * e) * Math.sin(ecc);
  const w = (peri - node) * RAD;
  const x = px * Math.cos(w) - py * Math.sin(w);
  const y = px * Math.sin(w) + py * Math.cos(w);
  const n = node * RAD;
  const i = inc * RAD;
  out.x = x * Math.cos(n) - y * Math.cos(i) * Math.sin(n);
  out.y = x * Math.sin(n) + y * Math.cos(i) * Math.cos(n);
  out.z = y * Math.sin(i);
  return out;
}

const earth: Vec3 = { x: 0, y: 0, z: 0 };

/** Direction of a planet on the star map; returns its magnitude. */
export function planetEquatorial(id: PlanetId, yearDay: number, out: Vec3): number {
  const days = realDays(yearDay);
  heliocentric('Earth', days, earth);
  heliocentric(id, days, out);
  const r = Math.hypot(out.x, out.y, out.z);
  const sunEarth = Math.hypot(earth.x, earth.y, earth.z);
  out.x -= earth.x;
  out.y -= earth.y;
  out.z -= earth.z;
  const d = Math.hypot(out.x, out.y, out.z);
  const { x, y, z } = out;
  out.x = x / d;
  out.y = (y * Math.cos(OBLIQUITY) - z * Math.sin(OBLIQUITY)) / d;
  out.z = (y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY)) / d;
  const i = Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - sunEarth * sunEarth) / (2 * r * d)))) / RAD;
  precess(out);
  const distance = 5 * Math.log10(r * d);
  if (id === 'Venus') return -4.4 + distance + 0.0009 * i + 0.000239 * i * i - 6.5e-7 * i ** 3;
  if (id === 'Mars') return -1.52 + distance + 0.016 * i;
  return (id === 'Jupiter' ? -9.4 : -9.3) + distance + (id === 'Jupiter' ? 0.005 : 0.044) * i;
}

/** Times of day as phases, 0 – 1 from midnight. */
export interface SunTimes {
  sunrise: number;
  sunset: number;
  /** Hours from sunrise to sunset. */
  dayLength: number;
  /** Sun 6, 12 and 18 degrees down: outdoor work needs a lamp; the horizon fades; full night. Null if never that dark. */
  civil: [dawn: number, dusk: number] | null;
  nautical: [dawn: number, dusk: number] | null;
  astronomical: [dawn: number, dusk: number] | null;
}

/** When the sun crosses an altitude on a day, before (-1) or after (1) noon; null if it never does. */
export function sunCrossing(day: number, altitude: number, side: -1 | 1): number | null {
  let phase = 0.5 + side * 0.25;
  const v: Vec3 = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 6; i++) {
    // Morning before dawn belongs to the same daylight, so the count runs straight through.
    const moment = Math.floor(day) + phase - DAWN_PHASE;
    sunEquatorial(moment, v);
    const cosH = (Math.sin(altitude * RAD) - SIN_LAT * v.z) / (COS_LAT * Math.hypot(v.x, v.y));
    if (Math.abs(cosH) > 1) return null;
    const noon = 0.5 + (wrap(rightAscensionOf(v) - meanSunLongitude(realDays(moment)) + 180, 360) - 180) / 360;
    phase = noon + (side * Math.acos(cosH)) / (2 * Math.PI);
  }
  return phase;
}

export function sunTimes(day: number): SunTimes {
  const pair = (altitude: number): [number, number] | null => {
    const dawn = sunCrossing(day, altitude, -1);
    const dusk = sunCrossing(day, altitude, 1);
    return dawn === null || dusk === null ? null : [dawn, dusk];
  };
  const [sunrise, sunset] = pair(RISE_ALTITUDE)!;
  return { sunrise, sunset, dayLength: (sunset - sunrise) * 24, civil: pair(-6), nautical: pair(-12), astronomical: pair(-18) };
}

/** When the moon next rises and sets from midday on a day, as phases counted on from its midnight (so 1.1 is early next morning). */
export function moonTimes(day: number): { rise: number; set: number } {
  const height = (p: number) => altitudeOf(moonVector(Math.floor(day) + p - DAWN_PHASE, p % 1)) + 0.3;
  const find = (rising: boolean) => {
    const step = 1 / 96;
    for (let p = 0.5; p < 1.6; p += step) {
      let [a, b] = [p, p + step];
      if (height(a) <= 0 !== rising || height(b) <= 0 === rising) continue;
      for (let i = 0; i < 12; i++) {
        const m = (a + b) / 2;
        if (height(m) <= 0 === rising) a = m;
        else b = m;
      }
      return (a + b) / 2;
    }
    return NaN;
  };
  return { rise: find(true), set: find(false) };
}

// ---- Finding the way. Bearings are true, in degrees clockwise from north (-z); altitudes are degrees above the horizon. ----

export interface SkyPosition {
  azimuth: number;
  altitude: number;
}

export type StarName = keyof typeof catalogue.names;
export const STAR_NAMES = Object.keys(catalogue.names) as StarName[];

const position = (v: Vec3): SkyPosition => ({ azimuth: azimuthOf(v), altitude: altitudeOf(v) });

export const sunDirection = (yearDay: number, phase = phaseOf(yearDay)): SkyPosition => position(sunVector(momentOf(yearDay, phase), phase));
export const moonDirection = (yearDay: number, phase = phaseOf(yearDay)): SkyPosition => position(moonVector(momentOf(yearDay, phase), phase));

/** A named star's place on the star map, in the axes of the game's year. */
export function starMap(name: StarName, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const [, ra, dec] = catalogue.stars[catalogue.names[name]];
  return precess(equatorial(ra, dec, out));
}

export const starDirection = (name: StarName, yearDay: number, phase = phaseOf(yearDay)): SkyPosition => position(rotate(skyRotation(siderealTime(momentOf(yearDay, phase), phase)), starMap(name)));
/** Polaris stands within about 0.6 degrees of the true pole, so its bearing is never more than a degree from north. */
export const polarisDirection = (yearDay: number, phase = phaseOf(yearDay)): SkyPosition => starDirection('Polaris', yearDay, phase);

export type MoonPhaseName = 'new' | 'waxing crescent' | 'first quarter' | 'waxing gibbous' | 'full' | 'waning gibbous' | 'last quarter' | 'waning crescent';
const PHASES: readonly MoonPhaseName[] = ['new', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full', 'waning gibbous', 'last quarter', 'waning crescent'];

export interface MoonPhase {
  /** Lit share of the face, 0 – 1. */
  fraction: number;
  waxing: boolean;
  name: MoonPhaseName;
  /** Days since new moon. */
  age: number;
  /** Which way the lit edge faces, in degrees clockwise from straight up as seen in the sky: it always points at the sun. */
  limb: number;
}

export function moonPhase(yearDay: number, phase = phaseOf(yearDay)): MoonPhase {
  const moment = momentOf(yearDay, phase);
  const e = moonElongation(moment);
  const moon = moonVector(moment, phase);
  const sun = sunVector(moment, phase);
  const flat = Math.hypot(moon.x, moon.z) || 1e-9;
  // Rightward and upward from the moon, as we face it.
  const right = (-sun.x * moon.z + sun.z * moon.x) / flat;
  const up = (sun.y - moon.y * (sun.x * moon.x + sun.y * moon.y + sun.z * moon.z)) / flat;
  // The four turning points last about two days each; the rest is crescent and gibbous.
  const quarter = Math.round(e / 90) % 4;
  const near = Math.abs(((e + 45) % 90) - 45) < 10;
  return { fraction: moonIllumination(moment), waxing: e < 180, name: PHASES[near ? quarter * 2 : Math.floor(e / 90) * 2 + 1], age: (e / 360) * LUNAR_MONTH, limb: wrap(Math.atan2(right, up) / RAD, 360) };
}

export interface MeteorShower {
  name: string;
  /** Peak, in days from 1 January. */
  peak: number;
  /** Days either side with a fair showing. */
  width: number;
  ra: number;
  dec: number;
  /** Meteors an hour at the peak under a perfect sky. */
  rate: number;
}

export const METEOR_SHOWERS: readonly MeteorShower[] = [
  { name: 'Quadrantids', peak: 2.8, width: 3, ra: 230, dec: 49, rate: 80 },
  { name: 'Lyrids', peak: 111.5, width: 3, ra: 271, dec: 34, rate: 18 },
  { name: 'Eta Aquariids', peak: 125, width: 6, ra: 338, dec: -1, rate: 50 },
  { name: 'Delta Aquariids', peak: 210, width: 8, ra: 340, dec: -16, rate: 25 },
  { name: 'Perseids', peak: 223.5, width: 6, ra: 48, dec: 58, rate: 100 },
  { name: 'Orionids', peak: 293.5, width: 5, ra: 95, dec: 16, rate: 20 },
  { name: 'Leonids', peak: 320.5, width: 4, ra: 152, dec: 22, rate: 15 },
  { name: 'Geminids', peak: 347.5, width: 4, ra: 112, dec: 33, rate: 150 },
  { name: 'Ursids', peak: 355.5, width: 3, ra: 217, dec: 76, rate: 10 },
];

/** Share of a shower's peak on a date, 0 – 1. */
export function showerActivity(shower: MeteorShower, yearDay: number): number {
  const d = wrap(dayOfRealYear(yearDay) - shower.peak + 182.6, 365.25) - 182.6;
  return Math.exp(-((d / shower.width) ** 2));
}

export interface Body {
  /** Direction on the star map. */
  readonly map: Vec3;
  /** Direction in the world. */
  readonly dir: Vec3;
}

const body = (): Body => ({ map: { x: 1, y: 0, z: 0 }, dir: { x: 0, y: -1, z: 0 } });

/** Everything that moves in the sky at one moment, updated in place. */
export class Ephemeris {
  /** Moment of the year, in game days since the first. */
  moment = NaN;
  phase = 0;
  /** Row-major rotation from the star map to the world. */
  readonly rotation = new Float64Array(9);
  readonly sun = body();
  readonly moon = body();
  readonly planets = PLANETS.map((id) => ({ id, magnitude: 0, ...body() }));
  /** Degrees above the horizon. */
  sunAltitude = 0;
  moonAltitude = 0;
  /** Lit share of the moon's face. */
  moonLit = 0;
  /** 0 – 1: light on the ground from the moon. */
  moonlight = 0;

  update(yearDay: number, phase: number): void {
    const moment = momentOf(yearDay, phase);
    if (moment === this.moment && phase === this.phase) return;
    this.moment = moment;
    this.phase = phase;
    skyRotation(siderealTime(moment, phase), this.rotation);
    rotate(this.rotation, sunEquatorial(moment, this.sun.map), this.sun.dir);
    lower(rotate(this.rotation, moonEquatorial(moment, this.moon.map), this.moon.dir));
    for (const p of this.planets) {
      p.magnitude = planetEquatorial(p.id, moment, p.map);
      rotate(this.rotation, p.map, p.dir);
    }
    this.sunAltitude = altitudeOf(this.sun.dir);
    this.moonAltitude = altitudeOf(this.moon.dir);
    this.moonLit = moonIllumination(moment);
    this.moonlight = this.moonAltitude <= 0 ? 0 : moonBrightness(moment) * this.moon.dir.y * 10 ** (-0.08 * (airmass(this.moonAltitude) - 1));
  }
}
