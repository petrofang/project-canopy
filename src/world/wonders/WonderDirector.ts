import * as THREE from 'three/webgpu';
import { Almanac, WONDERS, hourly, hoursOn, wonder, type WonderId, type WonderMoment, type WonderRecord } from '../../nature/Wonders';
import type { Observable, WeatherNow } from '../../nature/types';
import type { Season } from '../../sim/Types';
import type { WonderSound } from '../../sound/WonderSound';
import type { Atmosphere } from '../Atmosphere';
import type { Landscape } from '../Landscape';
import type { Player } from '../Player';
import type { TerrainMesh } from '../TerrainMesh';
import { BigNight } from './BigNight';
import { DrawnGround } from './DrawnGround';
import { FireflyField } from './FireflyField';
import { FogSea } from './FogSea';
import { HawkKettle } from './HawkKettle';
import { IceSong } from './IceSong';
import { LeafFall } from './LeafFall';
import { LunaMoths } from './LunaMoths';
import { MooseRut } from './MooseRut';
import { NightGeese } from './NightGeese';
import { SkyDance } from './SkyDance';
import { SnowFleas } from './SnowFleas';
import { SpinnerFall } from './SpinnerFall';
import { SpringCarpet } from './SpringCarpet';
import { skyline, type Act, type Stage } from './Stage';

/** The parts of the world the year's moments are played in; SceneManager is one. */
export interface WonderHost {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly player: Player;
  readonly atmosphere: Atmosphere;
  readonly terrain: TerrainMesh;
  readonly landscape: Landscape;
  readonly day: number;
  readonly hour: number;
  readonly season: Season;
  readonly weatherNow: WeatherNow;
}

/** Seconds for a moment to gather or fade when the weather changes its mind. */
const EASE = 5;
/** Looking within this angle of it counts as watching. */
const WATCHING = Math.cos(0.75);
const SHOWERS: Partial<Record<WonderId, string>> = { perseids: 'Perseids', geminids: 'Geminids' };

/** Brings on each of the year's great moments in its hour, when someone is there to see it. */
export class WonderDirector {
  readonly group = new THREE.Group();
  /** What happens when, and what has been seen. Listen to `almanac.onWitness`; save and load it with the game. */
  readonly almanac = new Almanac();
  sound: WonderSound | null = null;
  /** How much slower the clock should run for someone watching (1 = not at all). */
  pace = 1;
  /** What the player is looking at this moment, if it is one of the year's. */
  watching: WonderId | null = null;

  private readonly host: WonderHost;
  private readonly acts: Partial<Record<WonderId, Act>>;
  private readonly now = new Map<WonderId, number>();
  /** Smoothed strength of each act on stage. */
  private readonly shown = new Map<WonderId, number>();
  private readonly forced = new Set<WonderId>();
  private readonly stage: Stage;
  private readonly spot = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly moment: WonderMoment;
  private after = 0;

  constructor(host: WonderHost, lamp: THREE.Vector3) {
    this.host = host;
    this.group.name = 'wonders';
    const { land } = host.terrain;
    this.acts = {
      big_night: new BigNight(land.waters.find((w) => w.id === 'vernal_pool')!),
      sky_dance: new SkyDance(),
      nine_days: new SpringCarpet(),
      spinner_fall: new SpinnerFall(),
      luna_moths: new LunaMoths(lamp),
      firefly_field: new FireflyField(),
      hawk_kettle: new HawkKettle(),
      moose_rut: new MooseRut(),
      fog_sea: new FogSea(),
      leaf_fall: new LeafFall(),
      night_geese: new NightGeese(),
      ice_song: new IceSong(),
      snow_fleas: new SnowFleas(),
    };
    for (const act of Object.values(this.acts)) {
      act.group.visible = false;
      this.group.add(act.group);
    }
    const { terrain, landscape } = host;
    const ground = new DrawnGround(terrain);
    this.stage = {
      dt: 0, time: 0, eye: new THREE.Vector3(), look: new THREE.Vector3(), day: 0, hour: 12, season: 'spring', weather: host.weatherNow, progress: 0,
      night: 0, daylight: 1, golden: 0, canopy: 0, crouching: false, sun: new THREE.Vector3(0, 1, 0), moon: new THREE.Vector3(0, -1, 0), moonlight: 0,
      haze: new THREE.Color(), land, station: landscape.camp,
      heightAt: (x, z) => ground.at(x, z),
      waterAt: (x, z) => terrain.waterSurfaceAt(x, z),
      brook: terrain.centerline,
      treesNear: (x, z, r) => landscape.query.treesNear(x, z, r),
      sound: (name, x, y, z, volume) => this.sound?.play(name, x, y, z, volume) ?? null,
    };
    this.moment = { day: 0, hour: 12, sunrise: 6, sunset: 18, weather: this.stage.weather, moonlight: 0, health: 0 };
    const sky = host.atmosphere.nightSky;
    const before = sky.onMeteor;
    sky.onMeteor = (shower) => {
      before?.(shower);
      this.meteor(shower);
    };
  }

  /**
   * Puts everything on stage at once so its shaders can be compiled behind the title screen. Returns a function that
   * clears it again.
   */
  reveal(): () => void {
    this.refresh(0, 0, 1);
    for (const act of Object.values(this.acts)) act.prepare?.(this.stage);
    const hidden: THREE.Object3D[] = [];
    this.group.traverse((o) => {
      if (!o.visible) hidden.push(o);
      o.visible = true;
    });
    return () => {
      for (const o of hidden) o.visible = false;
    };
  }

  /** Middle of the ground a moment belongs to. */
  private centre(w: WonderRecord, out: THREE.Vector3): THREE.Vector3 {
    const { eye, land, station } = this.stage;
    if (w.place === null) return out.copy(eye);
    if (w.place === 'station') return out.copy(station);
    const p = land.place(w.place);
    return out.set(p.x, land.height(p.x, p.z), p.z);
  }

  /** @param health 0 – 1 state of the brook */
  update(dt: number, time: number, health: number): void {
    const { stage, moment, now, shown } = this;
    this.refresh(dt, time, health);
    this.almanac.update(moment, now);
    this.pace = 1;
    this.watching = null;
    this.after -= dt;
    const settle = this.after <= 0;
    if (settle) this.after = 0.7;
    for (const w of WONDERS) {
      const act = this.acts[w.id];
      const forced = this.forced.has(w.id);
      const wanted = forced ? 1 : (now.get(w.id) ?? 0);
      if (!act) {
        if (wanted > 0 && !SHOWERS[w.id]) this.passive(w, dt);
        continue;
      }
      let level = shown.get(w.id) ?? 0;
      if (wanted <= 0 && level <= 0) {
        if (settle && act.linger) this.leaveBehind(w, act);
        continue;
      }
      const away = Math.hypot(this.centre(w, this.spot).x - stage.eye.x, this.spot.z - stage.eye.z);
      const here = w.place === null ? stage.canopy < 0.95 : away < w.range * (level > 0 ? 1.12 : 1);
      const target = here ? wanted : 0;
      if (level <= 0) {
        if (target <= 0) continue;
        act.group.visible = true;
        this.progress(w, forced);
        act.begin(stage);
        level = forced ? 1 : 0.001;
      }
      level = forced && here ? 1 : Math.max(0, Math.min(1, level + Math.sign(target - level) * Math.min(Math.abs(target - level), dt / EASE)));
      shown.set(w.id, level);
      if (level <= 0) {
        act.end();
        act.group.visible = false;
        if (act.linger) this.leaveBehind(w, act);
        continue;
      }
      this.progress(w, forced);
      act.update(stage, level);
      this.watch(w, act, dt, level);
    }
    this.sound?.update(dt, stage.eye.x, stage.eye.y, stage.eye.z, stage.look.x, stage.look.z);
  }

  private refresh(dt: number, time: number, health: number): void {
    const { host, stage, moment } = this;
    const { atmosphere: a, camera } = host;
    const e = a.nightSky.ephemeris;
    camera.getWorldPosition(stage.eye);
    camera.getWorldDirection(stage.look);
    stage.dt = dt;
    stage.time = time;
    stage.day = moment.day = host.day;
    stage.hour = moment.hour = host.hour;
    stage.season = host.season;
    stage.weather = moment.weather = host.weatherNow;
    stage.night = a.night;
    stage.daylight = a.daylight;
    stage.golden = a.golden;
    stage.canopy = a.canopy;
    stage.crouching = host.player.crouching;
    stage.sun.copy(e.sun.dir as THREE.Vector3);
    stage.moon.copy(e.moon.dir as THREE.Vector3);
    stage.moonlight = moment.moonlight = Math.sqrt(e.moonlight) * a.night;
    stage.haze.copy((host.scene.fog as THREE.FogExp2).color);
    const { sunrise, sunset } = a.sunTimes;
    moment.sunrise = sunrise * 24;
    moment.sunset = sunset * 24;
    moment.health = health;
  }

  private progress(w: WonderRecord, forced: boolean): void {
    const { moment, stage } = this;
    const [from, to] = hoursOn(w, moment);
    const hour = moment.hour < from && moment.hour + 24 <= to + 1 ? moment.hour + 24 : moment.hour;
    stage.progress = Math.max(0, Math.min(1, (hour - from) / (to - from)));
    if (forced && hourly(w, moment) <= 0) stage.progress = 0.45;
  }

  private leaveBehind(w: WonderRecord, act: Act): void {
    const { stage } = this;
    const near = Math.hypot(this.centre(w, this.spot).x - stage.eye.x, this.spot.z - stage.eye.z) < w.range + 30;
    act.group.visible = near;
    if (near) act.linger!(stage, this.almanac.since(w.id, stage.day));
  }

  /** Someone is standing in the right place, facing it. */
  private watch(w: WonderRecord, act: Act, dt: number, level: number): void {
    const { stage, to } = this;
    if (level < 0.35 || !act.focus(to)) return;
    to.sub(stage.eye);
    const d = to.length();
    if (d > w.witness.within) return;
    if (level > 0.5) this.pace = Math.max(this.pace, w.linger);
    if (d > 2.5 && to.dot(stage.look) < d * WATCHING) return;
    this.watching = w.id;
    this.almanac.attend(w.id, dt, this.moment, stage.eye.x, stage.eye.z);
  }

  /** Moments the rest of the valley already puts on: coloured hills. Being there is enough. */
  private passive(w: WonderRecord, dt: number): void {
    const { stage } = this;
    const away = Math.hypot(this.centre(w, this.spot).x - stage.eye.x, this.spot.z - stage.eye.z);
    if (away < w.witness.within) this.almanac.attend(w.id, dt, this.moment, stage.eye.x, stage.eye.z);
  }

  private meteor(shower: string | null): void {
    const { stage } = this;
    if (!shower || stage.canopy > 0.6 || stage.look.y < 0.05) return;
    for (const w of WONDERS) if (SHOWERS[w.id] === shower && this.now.has(w.id)) this.almanac.attend(w.id, 1, this.moment, stage.eye.x, stage.eye.z, w.witness.meteors);
  }

  /** A line from Maren Thorne's almanac for this morning, if something is due; most mornings there is none. */
  morning(): string | null {
    return this.almanac.morningLine(this.host.day, this.moment.health)?.text ?? null;
  }

  /** Living things taking part, for looking closely. */
  observables(): Observable[] {
    const out: Observable[] = [];
    for (const [id, level] of this.shown) if (level > 0.3) this.acts[id]?.observables?.(out);
    return out;
  }

  // ---------------------------------------------------------------- for testing

  /** Makes a moment happen here and now, whatever the date; null puts everything back. */
  force(id: WonderId | null): void {
    if (id === null) this.forced.clear();
    else this.forced.add(id);
  }

  /** Puts the player where a moment is best seen, at its hour. Set the day first; `day` says which. */
  visit(id: WonderId, along = 0.45): { day: number; hour: number } {
    const w = wonder(id);
    const { host } = this;
    this.refresh(0, this.stage.time, 1);
    const [from, to] = hoursOn(w, this.moment);
    const hour = from + (to - from) * along;
    host.atmosphere.preset = 'cycle';
    host.atmosphere.phase = (hour % 24) / 24;
    const c = this.centre(w, new THREE.Vector3());
    const a = 0.6;
    if (w.id === 'luna_moths' && this.acts.luna_moths!.focus(c)) host.player.teleport(c.x + 1.2, c.z + 1.6);
    else if (w.id === 'fog_sea' || w.id === 'painted_hills') host.player.teleport(c.x + 96, c.z - 26);
    else if (w.id === 'hawk_kettle') this.clearing(c, w.range * 0.45);
    else if (w.view.back) host.player.teleport(c.x + Math.cos(a) * w.view.back, c.z + Math.sin(a) * w.view.back);
    host.player.update(0);
    if (w.id === 'fog_sea' || w.id === 'painted_hills') host.player.lookAt(host.player.position.x + this.stage.sun.x * 300 + 120, host.player.position.y - 62, host.player.position.z + this.stage.sun.z * 300 + 90);
    else host.player.lookAt(c.x, c.y + w.view.lift, c.z);
    host.player.update(0);
    return { day: w.window[0], hour };
  }

  /** Moves the player to the most open ground near a point. */
  private clearing(c: THREE.Vector3, radius: number): void {
    let best = Infinity;
    const at = { x: c.x, z: c.z };
    for (let x = -radius; x <= radius; x += radius / 9) {
      for (let z = -radius; z <= radius; z += radius / 9) {
        if (Math.hypot(x, z) > radius) continue;
        const line = skyline(this.stage, c.x + x, c.z + z).sort((p, q) => p - q);
        const s = line[2] * 3 + line[5] + Math.hypot(x, z) / radius / 4;
        if (s < best) {
          best = s;
          Object.assign(at, { x: c.x + x, z: c.z + z });
        }
      }
    }
    this.host.player.teleport(at.x, at.z);
  }

  /** Turns the player to face it. */
  face(id: WonderId): boolean {
    if (!this.acts[id]?.focus(this.to)) return false;
    this.host.player.lookAt(this.to.x, this.to.y, this.to.z);
    this.host.player.update(0);
    return true;
  }

  get active(): Array<[WonderId, number]> {
    return [...this.shown].filter(([, level]) => level > 0);
  }
}
