import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { Fn, abs, cameraPosition, clamp, exp, float, fog, max, mix, positionWorld, sin, uniform, vec2 } from 'three/tsl';
import { DAWN_PHASE, momentOf, sunTimes, type SunTimes } from '../sky/Astronomy';
import { NightSky, type NightConditions } from '../sky/NightSky';
import { SkyDome, type SkyConditions } from '../sky/SkyDome';
import { CloudTowers } from '../sky/CloudTowers';
import { plainSky, type SkyLook } from '../sky/SkyWeather';

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

const SKY_SCALE = 1500;
const SHAFTS = 10;
const ENV_REFRESH_PHASE = 0.012;
/** Fog thins away through this much height (m) at its top, and hill cloud through this much at its foot. */
const FOG_EDGE = 13;
const CLOUD_EDGE = 26;
/** Light lost per metre in the thickest valley fog and in cloud on a hill. */
const FOG_THICK = 0.034;
const CLOUD_THICK = 0.03;
/** Shares of change in the weather that call for the land's skylight to be worked out again. */
const RELIGHT = 0.07;

export type TimePreset = 'cycle' | 'dawn' | 'noon' | 'dusk' | 'night';
/** Moments that move with the seasons: just after sunrise, just before sunset, last light, full dark, and getting up. */
export type SkyMoment = Exclude<TimePreset, 'cycle'> | 'evening' | 'dark' | 'wake';

const C = {
  sunLow: new THREE.Color(0xff8848),
  sunGolden: new THREE.Color(0xffc489),
  sunHigh: new THREE.Color(0xfff3e2),
  moon: new THREE.Color(0x8ea4cf),
  hemiSkyNight: new THREE.Color(0x4a6094),
  hemiSkyDay: new THREE.Color(0xc3ccc4),
  /** Light of a cloudy day, which has no colour to speak of. */
  cloudLight: new THREE.Color(0xc6cad2),
  /** Light filtered through leaves: what fills the shade inside a forest. */
  canopy: new THREE.Color(0xb9c48a),
  hemiGround: new THREE.Color(0x5c4c34),
};

function shaftTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 256);
  for (let y = 0; y < 256; y++) {
    const v = y / 255;
    const along = Math.sin(v * Math.PI) ** 1.5 * (0.4 + 0.6 * v);
    for (let x = 0; x < 64; x++) {
      const u = (x / 63) * 2 - 1;
      const across = Math.exp(-u * u * 3.5);
      const a = along * across * 255;
      const i = (y * 64 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sky, sun/moon, fog, image-based lighting and light shafts on a day/night cycle. The weather
 * comes in as `look`; rain, snow and mist themselves are drawn by world/weather.
 * `phase` is local solar time: 0 = midnight, 0.5 = noon. Sunrise and sunset move with the season.
 */
export class Atmosphere {
  phase = 0.7;
  preset: TimePreset = 'cycle';
  /** Real seconds per full day. */
  cycleSeconds = 420;
  /** 0 (night) – 1 (full day). */
  daylight = 1;
  /** 0 – 1, strongest at sunrise/sunset. */
  golden = 0;
  /** Set once the renderer is initialized; PMREM baking needs a live GPU context. */
  ready = false;
  readonly sun: THREE.DirectionalLight;
  /** Direction toward the active light (sun or moon). */
  readonly lightDir = new THREE.Vector3();

  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGPURenderer;
  /** Stars, moon and planets; ask it what the player is looking at. */
  readonly nightSky: NightSky;
  /** Set to replace the weather's clouds with plain fair-weather ones covering this much of the sky (0 – 1), for looking at stars. */
  clouds: number | null = null;
  /** The weather to show. Whoever decides the weather writes into this. */
  look: SkyLook = plainSky(0.2);
  readonly towers: CloudTowers;
  /** Unit bearing (x, z) of the lightning now flashing. */
  readonly flashFrom = new THREE.Vector2(1, 0);
  /** Share of direct sun or moonlight reaching the ground here, eased as clouds go over. */
  sunThrough = 1;
  /** Snow on the ground here, 0 – 1: it throws the light of the sky back up. */
  snowLight = 0;
  /** Set when time has leapt, so that light does not ease in from another day. */
  leapt = true;
  private readonly dome: SkyDome;
  private readonly envScene = new THREE.Scene();
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.CubeRenderTarget | null = null;
  private lastEnvPhase = -1;
  private lastEnvLook = 0;
  private readonly hemi: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly fogDensity = uniform(0.0011);
  /** Valley fog: light lost per metre, and height of its top. */
  private readonly valleyFog = uniform(0);
  private readonly fogTop = uniform(12);
  /** Cloud on the hills: light lost per metre, height of its foot, and its thickness below the eye. */
  private readonly hillCloud = uniform(0);
  private readonly cloudFoot = uniform(260);
  private readonly cloudAtEye = uniform(0);
  private readonly plain = plainSky();
  private readonly shafts: THREE.Mesh[] = [];
  private readonly shaftAnchors: THREE.Vector3[] = [];
  private readonly sunDir = new THREE.Vector3();
  private readonly moonDir = new THREE.Vector3();
  private day = 0;
  /** Passed to the sky's parts each frame, reused to keep the garbage collector idle. */
  private readonly conditions: SkyConditions & NightConditions;
  private timesDay = NaN;
  private timesCache: SunTimes | null = null;
  private readonly sunColor = new THREE.Color();
  private time = 0;
  /** 0 (open sky) – 1 (closed canopy) above the viewer. */
  canopy = 0;
  /** 0–1 lightning flash level, decays quickly. */
  flash = 0;

  constructor(scene: THREE.Scene, renderer: THREE.WebGPURenderer) {
    this.scene = scene;
    this.renderer = renderer;

    this.dome = new SkyDome(SKY_SCALE);
    this.nightSky = new NightSky(this.dome.state);
    this.conditions = { sky: this.nightSky.ephemeris, yearDay: 0, phase: 0, cameraPos: new THREE.Vector3(), twilight: 0, cloud: 0, storm: 0, look: this.look, dt: 0, fogAbove: 0, flash: 0, flashX: 1, flashZ: 0 };
    this.towers = new CloudTowers(this.dome.state);
    scene.add(this.dome.mesh, this.nightSky.group, this.towers.mesh);
    this.envScene.add(this.dome.envMesh);
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -55;
    cam.right = 55;
    cam.top = 55;
    cam.bottom = -55;
    cam.near = 1;
    cam.far = 260;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xa6bcd6, 0x463a28, 0.8);
    scene.add(this.hemi);
    this.fog = new THREE.FogExp2(0xc9a681, 0.009);
    scene.fog = this.fog;
    scene.fogNode = this.fogNode();
    scene.background = new THREE.Color(0x000000);

    const shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      opacity: 0,
    });
    for (let i = 0; i < SHAFTS; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shaftMat);
      m.matrixAutoUpdate = false;
      m.renderOrder = 20;
      this.shafts.push(m);
      this.shaftAnchors.push(new THREE.Vector3((Math.random() - 0.5) * 70, 0, (Math.random() - 0.5) * 70));
      scene.add(m);
    }

    this.update(0, new THREE.Vector3(30, 20, 30));
  }

  /**
   * The date, in game days since the first day of spring (60 to the year, turning over at phase 0.25). Set it every
   * frame before `update`; the time within the day is taken from `phase`. Left alone, it counts dawns by itself.
   */
  get yearDay(): number {
    return momentOf(this.day, this.phase);
  }

  set yearDay(value: number) {
    this.day = Math.floor(value);
  }

  /** Sunrise, sunset and twilights of the present day, as phases. */
  get sunTimes(): SunTimes {
    if (!this.timesCache || this.timesDay !== this.day) {
      this.timesCache = sunTimes(this.day);
      this.timesDay = this.day;
    }
    return this.timesCache;
  }

  /** Phase at which a moment falls on the present day. */
  phaseAt(moment: SkyMoment): number {
    const { sunrise, sunset, nautical } = this.sunTimes;
    if (moment === 'dawn') return sunrise + 0.012;
    // The day turns over at 0.25, so nobody gets up before then, however early the sun.
    if (moment === 'wake') return Math.max(DAWN_PHASE + 0.012, sunrise + 0.008);
    if (moment === 'noon') return 0.5;
    if (moment === 'dusk') return sunset - 0.012;
    if (moment === 'evening') return sunset + 0.012;
    if (moment === 'dark') return Math.min(0.96, (nautical?.[1] ?? 0.93) + 0.02);
    return 0.97;
  }

  /** Mean colour of the haze round the horizon, and of fog one stands in. */
  get haze(): THREE.Color {
    return this.dome.haze;
  }

  get fogWhite(): THREE.Color {
    return this.dome.state.fogWhite.value;
  }

  setPreset(preset: TimePreset): void {
    this.preset = preset;
    if (preset !== 'cycle') this.phase = this.phaseAt(preset);
  }

  /**
   * Air between the eye and everything else: haze everywhere, fog lying level in the valley with an open sky over it,
   * and cloud down on the hills. Each layer is thinned at its edge, and how much of it a line of sight passes through
   * is worked out exactly, so one can walk up out of the fog and look down on it.
   */
  private fogNode() {
    // x: how much of what is seen is air; y: how much of that air is fog rather than haze.
    const air = Fn(() => {
      const ray = positionWorld.sub(cameraPosition).toVar();
      const far = ray.length().toVar();
      const y = positionWorld.y;
      // Slow swells keep the top of the fog from looking like a sheet of glass.
      const top = this.fogTop.add(sin(positionWorld.x.mul(0.021)).add(sin(positionWorld.z.mul(0.017).add(1))).mul(1.6));
      // Fog above a height: the thinning edge, then the full layer below it. Likewise cloud below a height.
      const fogOver = (at: Node<'float'>) => {
        const under = top.sub(at);
        const u = clamp(under.div(FOG_EDGE), 0, 1).toVar();
        return { u, over: u.mul(u).mul(FOG_EDGE / 2).add(max(under.sub(FOG_EDGE), 0)) };
      };
      const there = fogOver(y);
      const eye = fogOver(cameraPosition.y);
      const over = y.sub(this.cloudFoot);
      const w = clamp(over.div(CLOUD_EDGE), 0, 1);
      const cloudUnder = w.mul(w).mul(CLOUD_EDGE / 2).add(max(over.sub(CLOUD_EDGE), 0));
      const rise = abs(ray.y).max(0.25);
      const slant = far.div(rise);
      const thick = abs(there.over.sub(eye.over)).mul(this.valleyFog).add(abs(cloudUnder.sub(this.cloudAtEye)).mul(this.hillCloud)).mul(slant);
      // Level lines of sight pass through whatever is at the eye's own height.
      const level = far.mul(there.u.mul(this.valleyFog).add(w.mul(this.hillCloud)));
      const layer = mix(level, thick, clamp(abs(ray.y).sub(0.25).mul(2), 0, 1)).toVar();
      const haze = far.mul(this.fogDensity).toVar();
      const depth = haze.mul(haze).add(layer).toVar();
      return vec2(float(1).sub(exp(depth.negate())), layer.div(layer.add(haze.mul(haze).mul(0.4)).add(1e-4)));
    })().toVar();
    const away = positionWorld.sub(cameraPosition).xz;
    return fog(mix(this.dome.state.fogColor(away.div(max(away.length(), 1e-4))), this.dome.state.fogWhite as never, air.y), air.x);
  }

  /** 0 (day) – 1 (deep night) for nocturnal effects. */
  get night(): number {
    return 1 - smooth(-0.12, 0.05, this.sunDir.y);
  }

  /** @param shaded middle of the area where shadows are drawn */
  update(dt: number, cameraPos: THREE.Vector3, shaded = cameraPos): void {
    this.time += dt;
    if (this.preset === 'cycle') {
      const before = this.phase;
      this.phase = (before + dt / this.cycleSeconds) % 1;
      if (before < DAWN_PHASE && this.phase >= DAWN_PHASE) this.day++;
    }
    const night = this.nightSky;
    const { ephemeris } = night;
    ephemeris.update(this.day, this.phase);
    this.sunDir.copy(ephemeris.sun.dir);
    this.moonDir.copy(ephemeris.moon.dir);
    let look = this.look;
    if (this.clouds !== null) {
      look = this.plain;
      look.clouds.cumulus = this.clouds;
    }
    const { clouds, gloom } = look;
    const closed = 1 - (1 - clouds.nimbus) * (1 - 0.88 * clouds.alto);
    const fogAbove = this.setFog(look, cameraPos.y);
    const now = this.conditions;
    now.yearDay = this.day;
    now.phase = this.phase;
    now.cameraPos = cameraPos;
    now.look = look;
    now.cloud = Math.max(closed, clouds.cumulus);
    now.storm = Math.max(closed, 1 - Math.exp(-fogAbove * 1.5));
    now.dt = dt;
    now.fogAbove = fogAbove;
    now.flash = this.flash;
    now.flashX = this.flashFrom.x;
    now.flashZ = this.flashFrom.y;
    this.dome.update(now);
    now.twilight = this.dome.state.dark.value;
    night.update(now);

    const e = this.sunDir.y;
    this.daylight = smooth(-0.1, 0.22, e);
    this.golden = smooth(-0.05, 0.05, e) * (1 - smooth(0.17, 0.4, e));

    // The sun goes in and out as heaps of cloud cross it.
    const lamp = e > -0.04 ? ephemeris.sun.dir : ephemeris.moon.dir;
    const through = (1 - this.dome.state.cloudAt(lamp)) ** 1.15;
    this.sunThrough += (through - this.sunThrough) * (dt > 0 && !this.leapt ? 1 - Math.exp(-dt * 1.3) : 1);
    this.leapt = false;
    // Moonlight goes with the square root of its strength, as the eye judges it.
    const moonlight = Math.sqrt(ephemeris.moonlight) * smooth(-0.04, -0.17, e);
    if (e > -0.04) {
      this.lightDir.copy(this.sunDir);
      if (e < 0.12) this.sunColor.copy(C.sunLow).lerp(C.sunGolden, smooth(-0.04, 0.12, e));
      else this.sunColor.copy(C.sunGolden).lerp(C.sunHigh, smooth(0.12, 0.6, e));
      this.sun.intensity = smooth(-0.04, 0.08, e) * (2.4 + 0.9 * Math.min(1, e)) * (0.02 + 0.98 * this.sunThrough);
    } else {
      // With no moon up there is no light to cast a shadow; leave the lamp overhead, unlit.
      if (moonlight > 0.001) this.lightDir.copy(this.moonDir);
      else this.lightDir.set(0.25, 0.94, 0.23).normalize();
      this.sunColor.copy(C.moon);
      this.sun.intensity = 1.7 * moonlight * this.sunThrough;
    }
    this.sun.color.copy(this.sunColor);
    this.sun.target.position.copy(shaded).setY(shaded.y - 2);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.lightDir, 120);

    // The sky goes on lighting the land well after sunset; by full dark the eye has opened to what is left.
    const skylight = smooth(-0.29, 0.05, e) * (1 - this.daylight);
    this.hemi.color.copy(C.hemiSkyNight).lerp(C.hemiSkyDay, Math.max(this.daylight, 0.4 * skylight));
    this.hemi.groundColor.copy(C.hemiGround).multiplyScalar(0.45 + 0.55 * this.daylight);
    this.hemi.color.lerp(C.cloudLight, closed * 0.8 * this.daylight);
    this.hemi.color.lerp(C.canopy, this.canopy * 0.7 * this.daylight);
    this.hemi.intensity = (0.78 + 0.25 * moonlight + 1.1 * skylight + (0.16 + 0.75 * this.canopy) * this.daylight) * (1 + closed * Math.max(-0.05, 0.85 - 1.05 * gloom) * this.daylight) * (1 + 0.55 * this.snowLight * closed) * (1 + 0.45 * (1 - this.sunThrough) * (1 - closed) * this.daylight);

    this.fog.color.copy(this.dome.haze);
    this.fog.density = this.fogDensity.value = 0.0006 + 0.0016 * look.haze + 0.0005 * (1 - this.daylight) + 0.0007 * this.golden * (1 - closed) + 0.0042 * look.rain ** 1.3 + 0.0125 * look.snowfall ** 1.2;
    this.placeTowers(look, dt);
    this.dome.mesh.position.copy(cameraPos);
    night.group.position.copy(cameraPos);

    this.updateShafts(cameraPos);
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3.5);
      this.hemi.intensity += this.flash * 2.4 * (1 - 0.6 * this.daylight);
    }

    // Midday sun is HDR-bright; pull exposure down so the valley doesn't wash out.
    const high = smooth(0.25, 0.8, e);
    // Under trees the eye opens up, and leaves hide the blue sky that would otherwise tint the shade.
    this.renderer.toneMappingExposure = (0.62 - 0.2 * high + 0.3 * (1 - this.daylight)) * (1 + 0.55 * this.canopy * this.daylight) * (1 + 0.32 * closed * this.daylight);
    this.scene.environmentIntensity = (0.1 + 0.18 * this.daylight + 0.3 * skylight - 0.06 * high) * (1 - 0.65 * this.canopy) * (1 + 1.9 * closed * this.daylight);
    (this.scene.background as THREE.Color).copy(this.fog.color);
    const step = Math.abs(e) < 0.2 ? ENV_REFRESH_PHASE / 2 : ENV_REFRESH_PHASE;
    const signature = closed + 0.6 * gloom + 0.4 * clouds.cumulus + Math.min(1, fogAbove) * 0.5;
    if (this.ready && (Math.abs(this.phase - this.lastEnvPhase) > step || Math.abs(signature - this.lastEnvLook) > RELIGHT || this.lastEnvPhase < 0)) {
      this.lastEnvLook = signature;
      this.refreshEnvironment();
    }
  }

  private refreshEnvironment(): void {
    try {
      this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { renderTarget: this.envTarget });
      this.scene.environment = this.envTarget.texture;
    } catch (err) {
      console.warn('Environment map unavailable', err);
    }
    this.lastEnvPhase = this.phase;
  }

  private updateShafts(cameraPos: THREE.Vector3): void {
    const strength = this.golden * smooth(-0.02, 0.05, this.sunDir.y) * this.sunThrough;
    const mat = this.shafts[0].material as THREE.MeshBasicMaterial;
    mat.opacity = strength * 0.055;
    mat.color.copy(this.sunColor);
    const axis = this.lightDir;
    const x = new THREE.Vector3();
    const z = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const basis = new THREE.Matrix4();
    this.shafts.forEach((s, i) => {
      s.visible = strength > 0.01;
      if (!s.visible) return;
      const anchor = this.shaftAnchors[i].clone().add(cameraPos).setY(cameraPos.y - 1.5);
      const length = 90;
      const center = anchor.clone().addScaledVector(axis, length * 0.45);
      toCam.copy(cameraPos).sub(center).normalize();
      x.crossVectors(axis, toCam).normalize();
      z.crossVectors(x, axis).normalize();
      const width = 4 + (i % 4) * 2.5 + Math.sin(this.time * 0.2 + i) * 0.8;
      basis.makeBasis(x.multiplyScalar(width), axis.clone().multiplyScalar(length), z);
      basis.setPosition(center);
      s.matrix.copy(basis);
      s.matrixWorldNeedsUpdate = true;
    });
  }

  /** Sets the layers of fog and hill cloud; returns how thick the fog is straight up from the eye. */
  private setFog(look: SkyLook, y: number): number {
    const fogLoss = FOG_THICK * look.fog ** 1.4;
    const cloudLoss = CLOUD_THICK * look.deck;
    this.valleyFog.value = fogLoss;
    this.fogTop.value = look.fogTop;
    this.hillCloud.value = cloudLoss;
    this.cloudFoot.value = look.cloudBase;
    const under = look.fogTop - y;
    const u = Math.min(1, Math.max(0, under / FOG_EDGE));
    const over = y - look.cloudBase;
    const w = Math.min(1, Math.max(0, over / CLOUD_EDGE));
    this.cloudAtEye.value = (w * w * CLOUD_EDGE) / 2 + Math.max(0, over - CLOUD_EDGE);
    return ((u * u * FOG_EDGE) / 2 + Math.max(0, under - FOG_EDGE)) * fogLoss + cloudLoss * w * 110;
  }

  private placeTowers(look: SkyLook, dt: number): void {
    const { clouds, stormKm, stormFrom } = look;
    const t = this.towers;
    // Some heaps always ride higher than others; a closed sky hides them all.
    const open = (1 - clouds.nimbus) * (1 - clouds.alto);
    t.amount.value = open * smooth(0.06, 0.6, clouds.cumulus) * (0.55 + 0.45 * clouds.tower);
    t.growth.value = clouds.tower;
    const pace = ((look.windMs + 4) / 1000) * 14 * dt;
    t.travel.value.x = (t.travel.value.x + look.windX * pace) % 1000;
    t.travel.value.y = (t.travel.value.y + look.windZ * pace) % 1000;
    const bearing = (stormFrom * Math.PI) / 180;
    const km = Math.min(60, Math.max(14, stormKm * 1.7));
    t.head.value.set(Math.sin(bearing) * km, -Math.cos(bearing) * km);
    t.headPower.value = Number.isFinite(stormKm) ? smooth(32, 20, stormKm) * smooth(4, 9, stormKm) * smooth(0.25, 0.7, clouds.tower) * open : 0;
    t.lensPower.value = clouds.lenticular * open;
    t.settle();
  }
}
