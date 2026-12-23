import * as THREE from 'three/webgpu';
import { knownDays } from '../../nature/KnownDays';
import { snowAt, snowLine } from '../../nature/Land';
import { clamp01, lerp, smoothstep } from '../../nature/noise';
import { SNOW_HEIGHTS, THUNDER_RANGE, WeatherModel, signsOf, stage, thunderDelay, type Ground, type SceneName, type Weather } from '../../nature/Weather';
import { wishes } from '../../nature/Wonders';
import { YEAR_LENGTH } from '../../sim/Seasons';
import type { WatershedSim } from '../../sim/WatershedSim';
import { sunTimes } from '../../sky/Astronomy';
import { lookOf } from '../../sky/SkyWeather';
import type { Atmosphere } from '../Atmosphere';
import { Bolt, Midges, MistField, Smoke } from './Airborne';
import { Precipitation } from './Precipitation';
import { WeatherStation } from './WeatherStation';
import {
  frostGround, frostTop, glazeOn, gustAt, iceLine, ladenOn, rainOn, rimeLine, rimeOn, wetGround, windGusts, windStrength, windToward, windTravel,
} from './WeatherNodes';

/** Seconds between looks at the model; what is shown glides between them. */
const LOOK_EVERY = 0.25;
/** Seconds for the shown weather to follow the model most of the way. */
const FOLLOW = 1.1;
/** A leap of more than this much of a day is a night slept or a clock set by hand: no gliding. */
const LEAP = 0.012;
/** Fresh snow this deep (cm) hides the ground. */
const HIDES = 0.8;

interface Terrain {
  heightAt(x: number, z: number): number;
  distanceToStream(x: number, z: number): number;
}
export interface Moment {
  /** Days since the first of spring. */
  yearDay: number;
  /** 0 - 1 through the year. */
  yearPhase: number;
  seasons: boolean;
  /** Leaves overhead, 0 – 1. */
  canopy: number;
}

/** Decides the weather from moment to moment and has everything show it. */
export class WeatherDirector {
  readonly group = new THREE.Group();
  readonly model: WeatherModel;
  readonly station: WeatherStation;
  /** Weather at the valley floor, and where the player stands. */
  readonly now: Weather;
  readonly here: Weather;
  /** What the weather has left lying. */
  left: Ground;
  /** Lightning has flashed this many km away. */
  onStrike: ((km: number) => void) | null = null;
  /** Its thunder has arrived. */
  onThunder: ((km: number) => void) | null = null;
  /** A raindrop lands on the stream here. */
  onDrop: ((x: number, z: number) => void) | null = null;
  /** The nose has noticed something: rain on the wind, or the first drops on dry ground. A line to show. */
  onScent: ((line: string) => void) | null = null;
  /** Fresh snow has covered or bared the ground around the player. */
  onSnowline: (() => void) | null = null;

  private readonly sim: WatershedSim;
  private readonly air: Atmosphere;
  private readonly terrain: Terrain;
  private readonly falling = new Precipitation();
  private readonly mist: MistField;
  private readonly smoke: Smoke;
  private readonly midges = new Midges();
  private readonly bolt = new Bolt();
  private readonly anchors: readonly THREE.Vector3[];
  private readonly hearth: THREE.Vector3;
  private targetNow: Weather;
  private targetHere: Weather;
  private forced: SceneName | null = null;
  private key = '';
  private moment = NaN;
  private timer = 0;
  private strikeTimer = 3;
  private echo = 0;
  private echoPower = 0;
  private dawnGlass = 1015;
  private dawnDay = NaN;
  private freshLine = 400;
  private snowDrawn = 400;
  /** Thunder on its way, and when it is due (ms). Told by the clock on the wall, since people count it. */
  private readonly thunder: Array<{ km: number; due: number }> = [];
  private readonly swarm = new THREE.Vector3();
  private swarmNear = false;
  /** Whether the smell of rain has been remarked on, which happens once for each time the ground dries out. */
  private smelt = false;
  private soaked = true;

  constructor(sim: WatershedSim, air: Atmosphere, terrain: Terrain, camp: { x: number; z: number }, anchors: readonly THREE.Vector3[]) {
    this.sim = sim;
    this.air = air;
    this.terrain = terrain;
    this.anchors = anchors;
    this.model = new WeatherModel(sim.seed);
    this.sync();
    this.targetNow = this.targetHere = this.model.at(sim.day);
    this.now = structuredClone(this.targetNow);
    this.here = structuredClone(this.targetNow);
    this.left = this.model.ground(sim.day);
    this.mist = new MistField(anchors);
    this.hearth = new THREE.Vector3(camp.x, terrain.heightAt(camp.x, camp.z), camp.z);
    this.smoke = new Smoke(this.hearth);
    this.station = new WeatherStation(terrain, camp);
    this.group.name = 'weather';
    this.group.add(this.falling.mesh, this.mist.mesh, this.smoke.mesh, this.midges.mesh, this.bolt.mesh, this.station.group);
  }

  /** Learns from the simulation which days it has called stormy or hot. */
  sync(): void {
    const { day, weather, rng, flags } = this.sim;
    const key = `${day}|${rng.state}|${weather.stormDays}|${weather.heatDays}|${flags.disturbances}|${flags.seasons}`;
    if (key === this.key) return;
    this.key = key;
    this.model.setKnown(knownDays(this.sim));
    // Under fixed skies nothing is in season.
    const year = Math.floor(day / YEAR_LENGTH);
    const sun = (d: number) => {
      const { sunrise, sunset } = sunTimes(d);
      return { sunrise: sunrise * 24, sunset: sunset * 24 };
    };
    this.model.favours = flags.seasons ? [year, year + 1].flatMap((y) => wishes(y, sun)) : [];
    this.timer = 0;
  }

  /** Sets the weather by hand, for tests and pictures; null gives it back to the calendar. */
  force(name: SceneName | null): void {
    this.forced = name;
    this.moment = NaN;
    this.thunder.length = 0;
  }

  /** Shows every part at once so that its shaders can be built behind the title screen; returns a way back. */
  reveal(): () => void {
    const parts = [...this.group.children, this.air.towers.mesh];
    const before = parts.map((p) => p.visible);
    for (const p of parts) p.visible = true;
    return () => parts.forEach((p, i) => (p.visible = before[i]));
  }

  // ---------------------------------------------------------------- what others may ask

  /** The weather in a word or two. */
  get words(): string {
    const { here, now } = this;
    if (now.sky === 'thunderstorm') return 'thunderstorm';
    if (here.freezing > 0.5 && here.rain > 0.03) return 'freezing rain';
    if (here.snowfall > 0.03 && here.snowfall >= here.rain) return here.snowfall < 0.16 ? 'flurries' : here.snowfall < 0.34 ? 'light snow' : here.snowfall < 0.66 ? 'snow' : 'heavy snow';
    if (here.rain > 0.03) return here.rain < 0.13 ? 'drizzle' : here.rain < 0.28 ? 'light rain' : here.rain < 0.6 ? 'rain' : 'downpour';
    if (here.fog > 0.5) return here.fogTop > this.hearth.y + 90 || now.fog < 0.4 ? 'in the cloud' : 'fog';
    if (here.tempC > 30) return 'hot and close';
    return now.cover > 0.8 ? 'overcast' : now.cover > 0.4 ? 'cloudy' : now.cover > 0.15 ? 'some cloud' : 'clear';
  }

  /** Whether cloud or fog hides sun and stars. */
  get hidesSky(): boolean {
    return this.now.cover > 0.82 || this.here.fog > 0.6;
  }

  /** Ids of the lessons in data/weather.json whose sign can be seen, heard or felt just now. */
  get signs(): string[] {
    return signsOf(this.now, this.here, this.left, this.air.night > 0.6);
  }

  /** 0 – 1: how far wind and rain drown the sound of footsteps. */
  get masking(): number {
    return clamp01(0.75 * this.here.rain ** 0.6 + 0.35 * smoothstep(3, 11, this.here.windMs));
  }

  /** 0 – 1: how strongly animals are driven to shelter. */
  get shelter(): number {
    const { here, now } = this;
    return clamp01(Math.max(here.rain * 1.25, here.snowfall * 0.9, now.sky === 'thunderstorm' ? 0.9 : 0, smoothstep(9, 17, here.windMs) * 0.6));
  }

  /** Snow (cm) lying at a height above the valley floor: the season's pack and whatever has just fallen on it. */
  snowDepth(height: number, yearPhase: number): number {
    return 45 * snowAt(height, yearPhase) + freshAt(this.left, height);
  }

  /** Snow cover, 0 – 1: the season's, or fresh snow's if that lies lower. */
  snowCover(height: number, yearPhase: number): number {
    return Math.max(snowAt(height, yearPhase), smoothstep(this.freshLine - 15, this.freshLine + 30, height));
  }

  /** Height (m) of the edge of the snow. */
  snowLine(yearPhase: number, seasons: boolean): number {
    const usual = seasons ? snowLine(yearPhase) : 400;
    iceLine.value = usual;
    const line = Math.min(usual, this.freshLine);
    if (Math.abs(line - this.snowDrawn) > 9) {
      this.snowDrawn = line;
      this.onSnowline?.();
    }
    return line;
  }

  // ---------------------------------------------------------------- every frame

  update(dt: number, m: Moment, eye: THREE.Vector3): void {
    this.sync();
    const height = eye.y - 1.7;
    const leapt = !(Math.abs(m.yearDay - this.moment) < LEAP);
    this.moment = m.yearDay;
    this.timer -= dt;
    if (leapt || this.timer <= 0) {
      this.timer = LOOK_EVERY;
      this.look(m, height, eye);
    }
    const k = leapt ? 1 : 1 - Math.exp(-dt / FOLLOW);
    follow(this.now, this.targetNow, k);
    follow(this.here, this.targetHere, k);
    if (leapt) {
      this.air.leapt = true;
      this.station.settle(this.now.windFrom);
      this.thunder.length = 0;
    }

    this.blow(dt, k);
    this.dress(k);
    const { now, here } = this;
    const look = lookOf(now, this.air.look);
    look.rain = here.rain;
    look.snowfall = here.snowfall;
    look.windMs = here.windMs;
    this.air.snowLight = this.snowCover(height, m.seasons ? m.yearPhase : 0.4);
    this.placeLenses(eye);
    this.strike(dt);

    // Drops go on falling from the leaves for a while after the rain.
    const drips = m.canopy * smoothstep(0.35, 1, this.left.wet) * (here.tempC > 0 ? 0.07 : 0);
    const wind = here.windMs * (0.55 + 0.45 * gustAt(eye.x, eye.z));
    this.falling.update(dt, Math.max(here.rain, drips), here.snowfall, windToward.value.x * wind, windToward.value.y * wind, m.canopy);
    // Rain is seen by the light of the cloud behind it.
    const glow = this.falling.color.value.copy(this.air.haze).multiplyScalar(1.7);
    glow.addScalar(0.012 + 0.13 * this.air.night + this.air.flash * 0.5);
    this.falling.shows.value = 1 - 0.6 * this.air.night;

    const wisps = clamp01(now.fog * 0.9 + 0.22 * now.dew + 0.35 * smoothstep(0.05, 0.3, here.rain) * smoothstep(8, 15, now.tempC));
    this.mist.update(now.steam, wisps);
    this.mist.color.value.copy(this.air.haze).lerp(this.air.fogWhite, 0.65);
    this.smoke.color.value.copy(this.air.haze).multiplyScalar(0.9).addScalar(0.02);
    this.smoke.update(now.smokeLift, windToward.value.x * now.windMs, windToward.value.y * now.windMs, eye.distanceTo(this.hearth));
    this.midges.update(now.midges, this.swarmNear ? this.swarm : null);
    if (this.station.group.position.distanceTo(eye) < 90) this.station.update(dt, now, this.dawnGlass, gustAt(this.hearth.x, this.hearth.z));
    this.station.group.visible = this.station.group.position.distanceTo(eye) < 200;
    this.splash(dt, eye);
  }

  private look(m: Moment, height: number, eye: THREE.Vector3): void {
    if (this.forced) {
      const base = stage(this.forced, m.yearDay);
      this.targetNow = base.weather;
      this.targetHere = stage(this.forced, m.yearDay, height).weather;
      this.left = base.ground;
      this.dawnGlass = base.weather.pressure - base.weather.pressureTrend;
    } else {
      this.targetNow = this.model.at(m.yearDay);
      this.targetHere = this.model.at(m.yearDay, height);
      this.left = this.model.ground(m.yearDay);
      const day = Math.floor(m.yearDay);
      if (day !== this.dawnDay) {
        this.dawnDay = day;
        this.dawnGlass = this.model.at(day).pressure;
      }
    }
    this.freshLine = lineOf(this.left);
    this.sniff(m.yearDay);
    // A swarm keeps to its own bit of bank until the walker has left it well behind.
    let best = 45 * 45;
    this.swarmNear = this.swarmNear && this.targetNow.midges > 0.05 && Math.hypot(this.swarm.x - eye.x, this.swarm.z - eye.z) < 60;
    if (!this.swarmNear && this.targetNow.midges > 0.05) {
      for (const a of this.anchors) {
        const d = (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2;
        if (d >= best) continue;
        best = d;
        this.swarmNear = true;
        this.swarm.set(a.x + 1.6, a.y + 1.75, a.z + 0.8);
      }
    }
  }

  private sniff(moment: number): void {
    const { wet } = this.left;
    const { rain, tempC } = this.targetHere;
    if (wet > 0.3) this.soaked = true;
    else if (this.soaked && wet < 0.12) this.soaked = this.smelt = false;
    if (this.smelt || wet > 0.25 || tempC < 8) return;
    const begun = rain > 0.03;
    if (!begun && (this.forced || this.model.hoursToWet(moment, 0.5) === null)) return;
    this.smelt = true;
    this.onScent?.(begun ? 'The first drops bring up the smell of dry earth.' : 'The wind smells of rain.');
  }

  private blow(dt: number, k: number): void {
    const { here } = this;
    const from = (here.windFrom * Math.PI) / 180;
    windToward.value.set(-Math.sin(from), Math.cos(from));
    windStrength.value += (Math.min(3.1, Math.max(0.05, here.windMs / 3.1)) - windStrength.value) * k;
    windGusts.value = clamp01((here.gustMs / Math.max(0.4, here.windMs) - 1.3) / 1.1);
    windTravel.value.addScaledVector(windToward.value, (here.windMs * 1.15 + 0.35) * dt);
  }

  /** Wet, frost, ice and snow on the ground and the trees. */
  private dress(k: number): void {
    const { left, now, here } = this;
    const ease = (u: { value: number }, to: number) => (u.value += (to - u.value) * k);
    ease(wetGround, Math.max(left.wet, smoothstep(0, 0.12, here.rain) * 0.5) * (now.tempC > -1 ? 1 : 0.4));
    ease(frostGround, Math.min(1, now.frost + 0.2 * now.dew));
    frostTop.value = 26;
    ease(glazeOn, left.glaze);
    ease(ladenOn, left.laden);
    ease(rimeOn, left.rime);
    rimeLine.value = 178;
    ease(rainOn, here.rain);
  }

  /** The lenses stand over the lee of the summit whatever the wind does; only the watcher moves. */
  private placeLenses(eye: THREE.Vector3): void {
    const { towers } = this.air;
    towers.lens.value.set((SUMMIT.x - eye.x) / 1000 + windToward.value.x * 0.5 - 0.35, 1.05 - eye.y / 1000, (SUMMIT.z - eye.z) / 1000 + windToward.value.y * 0.5 - 0.9);
  }

  private strike(dt: number): void {
    const { now, air } = this;
    for (let i = this.thunder.length - 1; i >= 0; i--) {
      const t = this.thunder[i];
      if (performance.now() < t.due) continue;
      this.thunder.splice(i, 1);
      this.onThunder?.(t.km);
    }
    // The stroke flickers as more current runs down the same channel.
    if (this.echo > 0) {
      this.echo -= dt;
      if (this.echo <= 0) air.flash = Math.max(air.flash, this.echoPower);
    }
    this.bolt.update(air.flash);
    if (now.thunderKm === null || now.thunderKm > 26) return;
    this.strikeTimer -= dt;
    if (this.strikeTimer > 0) return;
    this.strikeTimer = (0.45 + Math.random() * 1.1) * lerp(5.5, 13, clamp01(now.thunderKm / 24));
    const km = Math.max(0.35, now.thunderKm + (Math.random() - 0.4) * 2.6);
    const bearing = ((now.thunderFrom + (Math.random() - 0.5) * 44) * Math.PI) / 180;
    air.flashFrom.set(Math.sin(bearing), -Math.cos(bearing));
    air.flash = 1 / (1 + (km / 5) ** 1.6);
    this.echo = 0.07 + Math.random() * 0.12;
    this.echoPower = air.flash * (0.4 + Math.random() * 0.5);
    this.bolt.strike(km, air.flashFrom.x, air.flashFrom.y);
    this.onStrike?.(km);
    if (km < THUNDER_RANGE * Math.min(1.25, now.carry)) this.thunder.push({ km, due: performance.now() + thunderDelay(km, now.tempC) * 1000 });
  }

  private splash(dt: number, eye: THREE.Vector3): void {
    const drops = this.here.rain * 34 * dt + Math.random();
    if (!this.onDrop || this.here.rain < 0.02 || this.terrain.distanceToStream(eye.x, eye.z) > 11) return;
    for (let i = 1; i < drops; i++) {
      const x = eye.x + (Math.random() - 0.5) * 16;
      const z = eye.z + (Math.random() - 0.5) * 16;
      if (this.terrain.distanceToStream(x, z) < 1.8) this.onDrop(x, z);
    }
  }
}

const SUMMIT = { x: -520, z: -500 };

function freshAt(g: Ground, height: number): number {
  const f = Math.min(SNOW_HEIGHTS.length - 1.001, Math.max(0, height / (SNOW_HEIGHTS[1] - SNOW_HEIGHTS[0])));
  const i = Math.floor(f);
  return lerp(g.snowCm[i], g.snowCm[i + 1], f - i);
}

/** Height (m) of the lower edge of fresh snow. */
export function lineOf(g: Ground): number {
  const { snowCm } = g;
  if (snowCm[0] >= HIDES) return -10 - 45 * smoothstep(HIDES, 4, snowCm[0]);
  for (let i = 1; i < snowCm.length; i++) {
    if (snowCm[i] < HIDES) continue;
    return lerp(SNOW_HEIGHTS[i - 1], SNOW_HEIGHTS[i], (HIDES - snowCm[i - 1]) / (snowCm[i] - snowCm[i - 1])) - 10;
  }
  return 400;
}

/** Moves one weather toward another: numbers glide, bearings go the short way round. */
function follow(out: Weather, to: Weather, k: number): void {
  const a = out as unknown as Record<string, unknown>;
  const b = to as unknown as Record<string, unknown>;
  for (const key in b) {
    const v = b[key];
    if (typeof v !== 'number' || typeof a[key] !== 'number') {
      if (key !== 'clouds') a[key] = v;
    } else if (key === 'windFrom' || key === 'thunderFrom') a[key] = ((a[key] as number) + ((((v - (a[key] as number)) % 360) + 540) % 360 - 180) * k + 360) % 360;
    else a[key] = (a[key] as number) + (v - (a[key] as number)) * k;
  }
  const c = out.clouds as unknown as Record<string, number>;
  const d = to.clouds as unknown as Record<string, number>;
  for (const key in d) c[key] += (d[key] - c[key]) * k;
}
