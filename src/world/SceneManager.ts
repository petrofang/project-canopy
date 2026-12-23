import * as THREE from 'three/webgpu';
import type { WatershedSim } from '../sim/WatershedSim';
import type { Season, Tile } from '../sim/Types';
import { Atmosphere, type TimePreset } from './Atmosphere';
import { Camp } from './Camp';
import { FallenWood } from './FallenWood';
import { evidenceClearings, evidenceOpenings, planEvidence } from '../nature/EvidencePlan';
import { tendStands } from '../nature/EvenStand';
import { EvidenceField } from './evidence/EvidenceField';
import { applyEvidenceSeason } from './evidence/EvidenceModels';
import { FAUNA_RECORDS, FLORA_RECORDS } from '../nature/Expedition';
import { dayPart } from '../nature/Land';
import { loadForest } from '../nature/Forest';
import { IRON_STRENGTH } from '../nature/Wayfinding';
import { FaunaDirector, type FaunaContext } from './fauna/FaunaDirector';
import { Passage } from './fauna/Passage';
import { UnderstoryRenderer } from './understory/UnderstoryRenderer';
import { FoliageRenderer } from './FoliageRenderer';
import { Binoculars, LENS_FOV, lensTurn } from './Binoculars';
import { WeatherDirector } from './weather/WeatherDirector';
import { gustAt, windStrength } from './weather/WeatherNodes';
import { Compass } from './Compass';
import { Flashlight } from './Flashlight';
import { HeldTool } from './HeldTool';
import { Landscape } from './Landscape';
import { Player } from './Player';
import { Sight } from './Sight';
import { Soundscape } from './Soundscape';
import { TrailCams } from './TrailCams';
import { HALF_EXTENT, TerrainMesh, tileAt, tileCenterXZ } from './TerrainMesh';
import { WaterSystem } from './WaterSystem';
import { Waterfall } from './Waterfall';
import { SHADOW_LAYER, ViewDetail } from './ViewDetail';
import { WildlifeRenderer } from './WildlifeRenderer';
import { TrailField, layTrails } from './trails/TrailField';
import { TreeRenderer } from './trees/TreeRenderer';
import { applySeason } from './trees/TreeMaterials';
import { YEAR_LENGTH, dayOfSeason } from '../sim/Seasons';
import { lingering, siteReport, type SiteConditions, type SiteReport } from '../nature/Campsite';
import { SkyHold } from '../sky/SkyHold';
import { MAGNIFICATION, STAR_GAIN } from '../nature/Optics';
import { vernalFillAt } from '../nature/Land';
import type { PlacedEvidence } from '../nature/EvidencePlan';
import type { TrailEnd } from '../nature/TrackPlan';
import { snowUnder } from '../nature/TrackGround';
import { Ambience } from '../sound/Ambience';
import { AlarmSounds } from '../sound/AlarmSounds';
import { CallSynth } from '../sound/CallSynth';
import { Cues } from '../sound/Cues';
import type { DayPart, HabitatId, Observable, WeatherNow } from '../nature/types';
import { wildTile } from '../nature/WildTile';
import { easeCovers, settleLeaves, snowLineUniform } from './GroundMaterial';
import { groundWear } from './GroundWear';
import { beginTextures } from './Textures';
import { attachTracks, trackContext } from './tracks/attach';
import type { TrackField } from './tracks/TrackField';
import { WonderSound } from '../sound/WonderSound';
import { WonderDirector } from './wonders/WonderDirector';

/** Seconds of real time per in-game day. */
export const DAY_SECONDS = 480;
const DAWN = 0.25;
/** After a good night the morning lingers for about an hour and a half after waking. */
const MORNING_LASTS = 0.068;
const BASE_FOV = 68;

export type Quality = 'low' | 'medium' | 'high';
/** Frame rates (per second) at which the picture is softened or sharpened to stay smooth. */
const TOO_SLOW = 36;
const PLENTY = 56;
const MIN_SHARPNESS = 0.6;
/** Shadows are redrawn every nth frame; they move too slowly for anyone to notice. */
const SHADOW_INTERVAL = 2;
/** Between pictures (ms) while the pause screen is up. */
const PAUSED_MS = 250;

const QUALITY: Record<Quality, { pixelRatio: number; shadow: number; grass: number; herbs: number; trees: number; lod: number }> = {
  low: { pixelRatio: 0.75, shadow: 1024, grass: 24, herbs: 12, trees: 30, lod: 85 },
  medium: { pixelRatio: 1, shadow: 2048, grass: 34, herbs: 20, trees: 45, lod: 130 },
  high: { pixelRatio: 1.5, shadow: 2048, grass: 44, herbs: 30, trees: 75, lod: 200 },
};

export interface GroundTarget {
  point: THREE.Vector3;
  tile: Tile | null;
  /** Outside the restorable reach: readable, but not to be planted or altered. */
  wild: boolean;
  onWater: boolean;
  distance: number;
}

/** The forest grown offline by art/grow-forest, or null if it cannot be fetched. */
async function fetchForest(): Promise<ArrayBuffer | null> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}data/forest.bin`);
    return r.ok ? await r.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export class SceneManager {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly terrain: TerrainMesh;
  readonly water: WaterSystem;
  readonly foliage: FoliageRenderer;
  readonly trees: TreeRenderer;
  readonly wildlife: WildlifeRenderer;
  readonly landscape: Landscape;
  readonly camp: Camp;
  readonly waterfall: Waterfall;
  readonly evidence: EvidenceField;
  /** Limbs round the vernal pool that can be rolled aside. */
  readonly fallenWood: FallenWood;
  readonly evidencePlan: readonly PlacedEvidence[];
  /** The old footpaths, with their signs, blazes, cairns and bridges. */
  readonly trails: TrailField;
  readonly fauna: FaunaDirector;
  /** Loons and coyotes from beyond the valley. */
  readonly passage: Passage;
  /** Wildflowers, ferns, shrubs, mosses, lichens and fungi. */
  readonly understory: UnderstoryRenderer;
  /** The great moments of the year. */
  readonly wonders: WonderDirector;
  readonly atmosphere: Atmosphere;
  /** Rain, snow, wind and fog, and the instruments at the station. `weather.force('snow')` sets it by hand. */
  readonly weather: WeatherDirector;
  readonly player: Player;
  readonly held: HeldTool;
  readonly compass: Compass;
  /** The field glasses: whether they are up, how far they magnify and where they are focused. */
  readonly binoculars: Binoculars;
  /** What stands between the eye and a thing. */
  readonly sight: Sight;
  readonly flashlight: Flashlight;
  readonly trailcams: TrailCams;
  /** Prints and other animal sign; null if their images could not be loaded. */
  tracks: TrackField | null = null;
  private maker: TrailEnd | null = null;
  readonly sound = new Soundscape();
  readonly highlight: THREE.Group;
  backend: 'WebGPU' | 'WebGL2' = 'WebGL2';
  fps = 0;
  /** Called every frame after the world updates (HUD hook). */
  onFrame: ((dt: number) => void) | null = null;
  /** Called after the day rolls over at dawn. */
  onDawn: (() => void) | null = null;
  /** Called when lightning strikes, with its distance in km. */
  onLightning: ((distance: number) => void) | null = null;

  private readonly sim: WatershedSim;
  private readonly container: HTMLElement;
  private lastTime = performance.now();
  private fpsSince = performance.now();
  private elapsed = 0;
  private frames = 0;
  private frameCount = 0;
  /** While the pause screen is up, so that a game left open does not work the computer hard. */
  paused = false;
  /** Share of full resolution currently rendered, lowered when the graphics card falls behind. */
  sharpness = 1;
  /** Lets the picture soften to keep motion smooth. */
  adaptive = true;
  private maxPixelRatio = 1;
  private steadySeconds = 0;
  private healthCache = 0;
  private healthTimer = 0;
  private voices: CallSynth | null = null;
  private alarms: AlarmSounds | null = null;
  private readonly glare = (x: number, y: number, z: number): number => this.flashlight.alarms(x, y, z);
  private ambience: Ambience | null = null;
  /** Interface sounds; null until audio has started. */
  cues: Cues | null = null;
  private listenTimer = 0;
  private here: HabitatId = 'meadow';
  private pondDistance = Infinity;
  private callSeed = 1;
  private canopyTimer = 0;
  private canopyTarget = 0;
  private readonly view = new ViewDetail();
  private targetFov = BASE_FOV;
  /** The sharpness that belongs to the view not in use: through the glasses, or without them. */
  private otherSharpness = 1;
  private readonly farView = { distance: 60 };
  private readonly skyHold = new SkyHold();
  private readonly starGaze = { gain: STAR_GAIN, dir: new THREE.Vector3() };
  private readonly falls: THREE.Vector3;
  /** How much slower than usual this morning passes. */
  private linger = 1;
  /** Share of the player's usual noise that animals hear; less once they have learned to walk quietly. */
  footfall = 1;

  private constructor(container: HTMLElement, sim: WatershedSim, forest: ArrayBuffer | null) {
    this.sim = sim;
    this.container = container;
    this.renderer = new THREE.WebGPURenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, container.clientWidth / container.clientHeight, 0.08, 4200);
    this.scene.add(this.camera);

    this.terrain = new TerrainMesh(sim);
    this.water = new WaterSystem(sim, this.terrain);
    this.foliage = new FoliageRenderer(sim, this.terrain);
    this.trees = new TreeRenderer(sim, this.terrain);
    this.wildlife = new WildlifeRenderer(sim, this.terrain, this.water);
    const evidence = planEvidence(this.terrain.land, (z) => this.terrain.axisX(z));
    this.evidencePlan = evidence;
    this.evidence = new EvidenceField(this.terrain.land, evidence);
    this.evidence.coverAt = (x, z, out, corners) => this.terrain.coverAt(x, z, out) ?? this.landscape.wild.coverAt(x, z, out, corners);
    this.landscape = new Landscape(this.terrain, evidenceClearings(evidence), forest && tendStands(loadForest(forest, this.terrain.land), this.terrain.land), (trees, station) => layTrails(this.terrain, evidence, trees, station));
    this.camp = new Camp(this.terrain, this.landscape.camp);
    this.camp.onChange = () => {
      this.camp.setConditions(this.siteConditions());
      this.clearGround();
    };
    this.foliage.setBareGround(this.camp.bareGround);
    groundWear.setCircles('camp', this.camp.bareGround);
    this.scene.add(this.camp.group);
    this.trails = new TrailField({ terrain: this.terrain, network: this.landscape.trails, station: this.landscape.camp, trees: this.landscape.trees, forest: this.landscape.forest });
    groundWear.set('trails', (x, z) => this.trails.wearAt(x, z));
    this.waterfall = new Waterfall(this.terrain);
    this.fauna = new FaunaDirector(FAUNA_RECORDS, this.landscape.query);
    this.passage = new Passage(FAUNA_RECORDS, this.landscape.query);
    this.understory = new UnderstoryRenderer(FLORA_RECORDS, this.landscape.query);
    this.fallenWood = new FallenWood(this.terrain.land, this.landscape.query);
    this.foliage.tread = this.understory.tread = (x, z) => this.trails.treadAt(x, z);
    this.understory.setBareGround(this.camp.bareGround);
    this.understory.openings = evidenceOpenings(evidence);
    this.understory.stony = (x, z) => !this.terrain.land.ploughed(x, z);
    this.scene.add(this.terrain.mesh, this.water.group, this.foliage.group, this.trees.group, this.wildlife.group, this.landscape.group, this.waterfall.group, this.evidence.group, this.fauna.group, this.passage.group, this.understory.group, this.trails.group);
    this.scene.add(this.terrain.createOverlay());

    // Where mist rises: all down the stream, and over each pond by its size.
    const mistAnchors = this.terrain.centerline
      .filter((p, i) => i % 3 === 0 && Math.abs(p.y) < HALF_EXTENT + 260)
      .map((p) => new THREE.Vector3(p.x, this.terrain.waterLevelAt(p.y), p.y));
    for (const w of this.terrain.land.waters) {
      const n = Math.ceil((w.rx * w.rz) / 14);
      for (let i = 0; i < n; i++) mistAnchors.push(new THREE.Vector3(w.x + Math.cos(i * 2.4) * w.rx * Math.sqrt(i / n), w.level, w.z + Math.sin(i * 2.4) * w.rz * Math.sqrt(i / n)));
    }
    this.atmosphere = new Atmosphere(this.scene, this.renderer);
    this.weather = new WeatherDirector(sim, this.atmosphere, this.terrain, this.landscape.camp, mistAnchors);
    this.weather.onStrike = (km) => this.onLightning?.(km);
    this.weather.onThunder = (km) => this.sound.thunder(km);
    this.weather.onDrop = (x, z) => this.water.spawnRipple(x, z, 0.1, 0.4);
    this.weather.onSnowline = () => this.foliage.setBareGround(this.camp.bareGround);
    this.scene.add(this.weather.group);
    this.atmosphere.cycleSeconds = DAY_SECONDS;
    this.atmosphere.phase = 0.262;
    this.atmosphere.sun.shadow.camera.layers.enable(SHADOW_LAYER);

    this.highlight = this.terrain.createHighlight(0xe8d6a8, 0.16);
    this.scene.add(this.highlight);

    this.player = new Player(this.camera, this.trails.footing(), this.renderer.domElement);
    this.sound.onStart = (ctx, output) => {
      this.voices = new CallSynth(ctx, output);
      this.alarms = new AlarmSounds(ctx, output);
      this.ambience = new Ambience(ctx, output);
      this.cues = new Cues(ctx, output);
      this.wonders.sound = new WonderSound(ctx, output);
    };
    this.fauna.beam = (x, y, z) => this.flashlight.beamHits(x, y, z);
    this.fauna.onAlarm = (sound, record, at, volume) => this.alarms?.play(sound, record, at, volume, this.player.position, this.player.forward());
    this.fauna.onCall = this.passage.onCall = (record, at, volume) => this.voices?.play(record, { ...at, volume, seed: this.callSeed++ });
    this.player.obstacles = (x, z) => [...this.landscape.trees.near(x, z, 3).map((t) => ({ x: t.x, z: t.z, radius: 0.34 * t.scale })), ...this.evidence.obstacles(x, z), ...this.camp.obstacles(x, z), ...this.trails.obstacles(x, z), ...this.weather.station.obstacles];
    this.player.onStep = (surface, intensity) => {
      this.sound.footstep(surface, intensity);
      this.tracks?.step(this.player.position.x, this.player.position.z, this.player.yaw);
    };
    const camp = this.landscape.camp;
    this.player.teleport(camp.x + 1.5, camp.z + 3.5, Math.PI, -0.06);
    this.held = new HeldTool(this.camera);
    this.compass = new Compass(this.camera);
    this.sight = new Sight(this.terrain, this.landscape, this.trees, this.understory);
    this.binoculars = new Binoculars(this.camera, this.renderer, container, this.sight);
    this.binoculars.living = () => [...this.fauna.observables(), ...this.passage.observables(), ...this.wonders.observables(), ...this.wildlife.observables()];
    this.binoculars.onSound = (kind, volume) => this.cues?.play(kind === 'up' ? 'glassesUp' : kind === 'down' ? 'glassesDown' : 'focusWheel', volume);
    this.compass.irons = evidence.flatMap((e) => (e.id in IRON_STRENGTH ? [{ x: e.x, z: e.z, strength: IRON_STRENGTH[e.id as keyof typeof IRON_STRENGTH] }] : []));
    this.flashlight = new Flashlight(this.scene, this.camera, [this.terrain.mesh], [this.foliage['grass']]);
    this.flashlight.trunks = (x, z, r) => this.landscape.trees.near(x, z, r).map((t) => ({ x: t.x, z: t.z, radius: 0.39 * t.scale }));
    this.trailcams = new TrailCams(this);
    this.falls = this.waterfall.base;
    this.wonders = new WonderDirector(this, this.camp.stationLamp);
    this.scene.add(this.wonders.group, this.fallenWood.group);

    window.addEventListener('resize', () => this.resize());
  }

  static async create(container: HTMLElement, sim: WatershedSim): Promise<SceneManager> {
    // Textures arrive while the world is being built.
    const textures = await beginTextures();
    const sm = new SceneManager(container, sim, await fetchForest());
    await sm.renderer.init();
    const backend = sm.renderer.backend as unknown as { isWebGPUBackend?: boolean };
    sm.backend = backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    sm.atmosphere.ready = true;
    // Build every pipeline (≈40 tree materials among them) behind the title screen, so the first
    // seconds of play don't hitch while shaders compile.
    sm.applyYear(0);
    sm.landscape.wild.update(sm.camera.position, Infinity);
    groundWear.update(sm.camera.position.x, sm.camera.position.z);
    while (sm.evidence.update(sm.player.position.x, sm.player.position.z)) await new Promise((r) => setTimeout(r));
    while (sm.trails.update(sm.player.position.x, sm.player.position.z)) await new Promise((r) => setTimeout(r));
    sm.view.update(sm.camera, sm.atmosphere.lightDir);
    sm.landscape.updateLod(sm.view);
    sm.understory.update(sm.view, true, sm.season, dayOfSeason(sim.day));
    sm.fauna.prewarm(sm.season);
    sm.passage.prewarm(sm.season);
    sm.tracks = await attachTracks(sm);
    if (sm.tracks) sm.tracks.snowDepth = (x, z) => snowUnder(sm.terrain.land.habitatAt(x, z), sm.weather.snowDepth(sm.terrain.heightAt(x, z), sm.yearPhase) / 100);
    const conceal = sm.camp.reveal();
    const putAway = sm.trailcams.reveal();
    const clearStage = sm.wonders.reveal();
    const calm = sm.weather.reveal();
    sm.compass.root.visible = sm.binoculars.root.visible = true;
    // Winter's see-through crowns too, or the first leaf fall would hitch.
    sm.landscape.forest.applySeason('bare');
    await textures.ready;
    await sm.renderer.compileAsync(sm.scene, sm.camera);
    applySeason(sm.yearPhase);
    sm.landscape.forest.applySeason();
    await sm.renderer.compileAsync(sm.scene, sm.camera);
    conceal();
    putAway();
    clearStage();
    calm();
    sm.compass.root.visible = sm.binoculars.root.visible = false;
    // One frame through the glasses, unseen, so that raising them later costs nothing.
    sm.binoculars.lens.render(sm.scene, sm.camera, 0.2);
    sm.renderer.setAnimationLoop(() => sm.frame());
    return sm;
  }

  /** Keeps plants out of the camps and from in front of the trail cameras. */
  clearGround(): void {
    const bare = [...this.camp.bareGround, ...this.trailcams.cleared];
    this.foliage.setBareGround(bare);
    this.understory.setBareGround(bare);
    groundWear.setCircles('camp', this.camp.bareGround);
  }

  /** Narrows the view to look closely (vertical degrees), or null to return to the naked eye. */
  setZoom(fov: number | null): void {
    this.targetFov = fov ?? BASE_FOV;
  }

  get day(): number {
    return this.sim.day;
  }

  get season(): Season {
    return this.sim.seasonInfo().season;
  }

  /** Hour of the day, 0 – 24. */
  get hour(): number {
    return this.atmosphere.phase * 24;
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  lockPointer(): void {
    this.sound.start();
    // Browsers may refuse (no user gesture, headless); the pause screen covers that case.
    const request = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
    request?.catch?.(() => undefined);
  }

  setTimeOfDay(preset: TimePreset): void {
    this.atmosphere.setPreset(preset);
  }

  /** Trades fidelity for frame rate: resolution, shadow detail, grass and forest detail distances. */
  setQuality(level: Quality): void {
    const q = QUALITY[level];
    this.maxPixelRatio = Math.min(window.devicePixelRatio, q.pixelRatio);
    this.sharpness = this.otherSharpness = 1;
    this.renderer.setPixelRatio(this.maxPixelRatio);
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    const shadow = this.atmosphere.sun.shadow;
    if (shadow.mapSize.x !== q.shadow) {
      shadow.mapSize.set(q.shadow, q.shadow);
      shadow.map?.dispose();
      shadow.map = null;
    }
    this.foliage.setGrassRadius(q.grass);
    this.foliage.nearDistance = q.herbs;
    this.understory.radius = q.grass;
    this.understory.detail = q.herbs / 20;
    this.landscape.forest.nearDistance = q.trees;
    this.landscape.forest.lodDistance = q.lod;
    this.landscape.forest.farDistance = q.lod * 2.5;
    this.view.invalidate();
  }

  /** 0 – 1 through the simulated year (0 = first day of spring), advancing smoothly through each day. */
  get yearPhase(): number {
    if (!this.sim.flags.seasons) return 0.4;
    const sinceDawn = (this.atmosphere.phase - DAWN + 1) % 1;
    return ((this.sim.day + sinceDawn) % YEAR_LENGTH) / YEAR_LENGTH;
  }

  /** Date for the sky, in game days since the first of spring. It runs on past a year, as the moon does. */
  get yearDay(): number {
    const sinceDawn = (this.atmosphere.phase - DAWN + 1) % 1;
    return (this.sim.flags.seasons ? this.sim.day : 24) + sinceDawn;
  }

  /** The weather right now, at the valley floor. For the air where the player stands, see `weather.here`. */
  get weatherNow(): WeatherNow {
    return this.weather.now;
  }

  /** Part of the day by the real sunrise and sunset. */
  get dayPart(): DayPart {
    const { sunrise, sunset } = this.atmosphere.sunTimes;
    return dayPart(this.hour, sunrise * 24, sunset * 24);
  }

  /** 24h clock string for the current phase, in 10-minute steps. */
  get clock(): string {
    const minutes = Math.floor(this.atmosphere.phase * 144) * 10;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  /** Metres to the nearer camp. */
  get campDistance(): number {
    return this.camp.nearest(this.player.position.x, this.player.position.z).distance;
  }

  /** How well lit a point is for the eye, 0 (pitch dark) to 1: by the sky, the campfire and the flashlight. */
  lightAt(x: number, y: number, z: number): number {
    const { daylight, canopy, sun, night } = this.atmosphere;
    const moon = 0.13 * night * Math.min(1, sun.intensity) * (1 - 0.7 * canopy);
    const fire = 0.6 * Math.max(0, 1 - this.camp.fireDistance(x, z) / 9);
    const torch = this.flashlight.beamHits(x, y, z) * (this.flashlight.mode === 'red' ? 0.6 : 1);
    return Math.min(1, daylight * 2.5 + moon + fire + torch);
  }

  /** Roughly how far (m) the ground is along the line of sight, up to 8 m. */
  private groundAhead(): number {
    const e = this.camera.matrixWorld.elements;
    for (let d = 1; d < 8; d += 0.5) if (e[13] - e[9] * d < this.terrain.heightAt(e[12] - e[8] * d, e[14] - e[10] * d)) return d;
    return 8;
  }

  private siteConditions(x = this.camp.spot?.x ?? 0, z = this.camp.spot?.z ?? 0): SiteConditions {
    const { heatDays, stormDays } = this.sim.weather;
    const snow = this.sim.flags.seasons ? this.weather.snowCover(this.terrain.heightAt(x, z), this.yearPhase) : 0;
    return { season: this.season, heat: heatDays > 0, storm: stormDays > 0, snow, station: this.landscape.camp };
  }

  /** Judges a spot for the light camp from everything that stands around it. */
  siteReport(x: number, z: number): SiteReport {
    const within = (range: number) => (o: { x: number; z: number }) => (o.x - x) ** 2 + (o.z - z) ** 2 < range * range;
    const planted = this.trees.individuals.filter(within(25)).map((t) => ({ x: t.x, z: t.z, scale: t.height / 20 }));
    const near = [...this.landscape.trees.near(x, z, 25), ...planted, ...this.landscape.litter.filter(within(8))];
    return siteReport(this.terrain.land, x, z, near, this.evidencePlan.filter(within(75)), this.terrain.distanceToStream(x, z), this.siteConditions(x, z));
  }

  /** Sleeps through to the next dawn (or several), advancing the simulation. Returns how good a night it was, 0 – 1. */
  sleep(nights = 1): number {
    const { x, z } = this.player.position;
    const { spot } = this.camp;
    // The station's cot is dry and dull; a well-chosen site is better.
    const quality = spot && this.camp.nearest(x, z).at === 'tent' ? this.siteReport(spot.x, spot.z).quality : 0.6;
    this.sim.advanceDay(nights);
    this.atmosphere.preset = 'cycle';
    this.atmosphere.phase = DAWN;
    this.atmosphere.yearDay = this.yearDay;
    this.atmosphere.phase = this.atmosphere.phaseAt('wake');
    this.linger = lingering(quality);
    this.onDawn?.();
    return quality;
  }

  /** Lets the day run on to evening, or from evening into full night. */
  waitForEvening(): 'evening' | 'dark' {
    const { phase } = this.atmosphere;
    const moment = phase >= DAWN && phase < this.atmosphere.phaseAt('evening') - 0.01 ? 'evening' : 'dark';
    this.atmosphere.preset = 'cycle';
    // Never back in time: late at night, or in the small hours, it is already dark.
    if (phase >= DAWN) this.atmosphere.phase = Math.max(phase, this.atmosphere.phaseAt(moment));
    return moment;
  }

  /** Marches a ray from the eye to find the ground or water surface the player is looking at. */
  pickGround(maxDist = 6.5): GroundTarget | null {
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const p = new THREE.Vector3();
    for (let t = 0.3; t <= maxDist; t += 0.08) {
      p.copy(origin).addScaledVector(dir, t);
      const ground = this.terrain.heightAt(p.x, p.z);
      if (p.y > ground + 2.5) continue;
      const water = this.terrain.waterSurfaceAt(p.x, p.z);
      const surface = Math.max(ground, water ?? -Infinity);
      if (p.y <= surface) {
        p.y = surface;
        const cell = tileAt(p.x, p.z);
        const raw = cell ? (this.sim.tile(cell[0], cell[1]) ?? null) : null;
        const onWater = water !== null && water > ground + 0.02;
        const tile = raw ? this.effectiveTile(raw, p, onWater) : wildTile(this.terrain.land, this.sim, p.x, p.z, onWater);
        return { point: p.clone(), tile, wild: !raw, onWater, distance: t };
      }
    }
    return null;
  }

  /**
   * Sim tiles are 12 m, so dry bank beside the water can sit inside a "stream" tile and a meander can
   * carry water into a bank tile. Map dry ground to the nearest land tile and water to the nearest reach.
   */
  private effectiveTile(tile: Tile, p: THREE.Vector3, onWater: boolean): Tile {
    const wantStream = onWater;
    if ((tile.terrain === 'stream') === wantStream) return tile;
    let best = tile;
    let bestD = Infinity;
    for (const n of this.sim.neighbors(tile)) {
      if ((n.terrain === 'stream') !== wantStream) continue;
      const [cx, cz] = tileCenterXZ(n.x, n.z);
      const d = (cx - p.x) ** 2 + (cz - p.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  /** Compares the water of a reach with the water two reaches above it. Null at the head of the reach. */
  waterAbove<T>(tile: Tile, compare: (here: NonNullable<Tile['water']>, above: NonNullable<Tile['water']>) => T): T | null {
    const i = this.sim.streamPath.indexOf(tile);
    const above = i >= 2 ? this.sim.streamPath[i - 2].water : null;
    return above && tile.water ? compare(tile.water, above) : null;
  }

  showTile(tile: Tile | null): void {
    if (tile) this.terrain.placeHighlight(this.highlight, tile.x, tile.z);
    else this.highlight.visible = false;
  }

  /** Pushes the latest simulation state into every visual subsystem. */
  syncFromSim(): void {
    this.terrain.updateColors();
    this.evidence.repaint(HALF_EXTENT + 10);
    this.water.update();
    this.foliage.update();
    this.trees.sync();
    this.wildlife.sync();
    this.weather.sync();
    this.camp.setConditions(this.siteConditions());
  }

  /** Lets a fresh trail end at the animal that made it, put there while nobody is looking. */
  private meetMaker(): void {
    const { x, z } = this.player.position;
    this.maker ??= this.tracks?.makerAhead(x, z) ?? null;
    if (!this.maker) return;
    const { id, x: mx, z: mz } = this.maker;
    const away = Math.hypot(mx - x, mz - z);
    if (away > 80 || away < 12) this.maker = null;
    const y = this.terrain.heightAt(mx, mz) + 0.4;
    const ahead = this.camera.getWorldDirection(new THREE.Vector3());
    const e = this.camera.position;
    const inView = (mx - e.x) * ahead.x + (y - e.y) * ahead.y + (mz - e.z) * ahead.z > away * 0.45;
    if (!this.maker || (inView && !this.sight.blocked(e, { x: mx, y, z: mz, radius: 0.4 }))) return;
    this.fauna.force(id, mx, mz, true);
    this.maker = null;
  }

  /** Things around the player that can be looked at closely (trees are listed separately). */
  observables(x: number, z: number): Observable[] {
    return [...this.foliage.observables(x, z, 16), ...this.wildlife.observables(), ...this.evidence.observables(x, z), ...this.fauna.observables(), ...this.passage.observables(), ...this.understory.observables(), ...this.wonders.observables(), ...this.fallenWood.observables(), ...(this.tracks?.observables(x, z) ?? [])];
  }

  /** Distance and flow of the nearest stream reach, for sound and HUD. */
  private nearestReach(): { dist: number; flow: number; riffle: number } {
    const px = this.player.position.x;
    const pz = this.player.position.z;
    const dist = this.terrain.distanceToStream(px, pz);
    let flow = 0.3;
    let riffle = 0;
    let best = Infinity;
    for (const t of this.sim.streamPath) {
      const [cx, cz] = tileCenterXZ(t.x, t.z);
      const d = Math.hypot(cx - px, cz - pz);
      if (d < best) {
        best = d;
        flow = t.water!.flow;
      }
      if (t.hasRiffle) riffle = Math.max(riffle, Math.exp(-d / 12));
    }
    return { dist, flow, riffle };
  }

  /** Animal voices and the sound of the place itself, heard from where the player stands. */
  private updateVoices(dt: number, waterDistance: number): void {
    if (!this.voices || !this.ambience) return;
    const { x, z } = this.player.position;
    const ahead = this.player.forward();
    const land = this.terrain.land;
    this.listenTimer -= dt;
    if (this.listenTimer <= 0) {
      this.listenTimer = 0.5;
      this.here = land.habitatAt(x, z);
      this.voices.setHabitat(this.here);
      this.pondDistance = Math.min(...land.waters.map((w) => Math.max(0, Math.hypot(w.x - x, w.z - z) - Math.min(w.rx, w.rz))));
    }
    this.voices.setListener(x, this.camera.position.y, z, ahead.x, ahead.z);
    this.ambience.update({
      dt,
      habitat: this.here,
      canopy: this.atmosphere.canopy,
      season: this.season,
      dayPart: this.dayPart,
      wind: windStrength.value,
      gust: gustAt(x, z),
      tempC: this.weather.here.tempC,
      storm: this.weather.here.rain,
      waterDistance,
      pondDistance: this.pondDistance,
      elevation: Math.min(1, Math.max(0, this.player.position.y / 260)),
      snow: this.weather.snowCover(this.player.position.y, this.yearPhase),
      health: this.healthCache,
    });
  }

  private updateCompass(dt: number): void {
    const { night, daylight, canopy } = this.atmosphere;
    this.compass.tick(dt, this.player, { night, daylight, canopy, haze: (this.scene.fog as THREE.FogExp2).color });
    this.held.stowed = Math.max(this.compass.raised, this.binoculars.busy);
    // Nothing between the eye and a lens.
    if (this.camera.fov < BASE_FOV - 10) this.compass.root.visible = false;
  }

  /** Passes the view to the glasses, or back to the bare eye. It happens in the dark behind the eyecups, so nothing shows. */
  private changeView(): void {
    const glass = this.binoculars.raised;
    this.camera.fov = glass ? LENS_FOV : BASE_FOV;
    this.camera.aspect = glass ? 1 : this.container.clientWidth / this.container.clientHeight;
    this.camera.updateProjectionMatrix();
    this.player.lookScale = glass ? lensTurn(BASE_FOV) : 1;
    this.view.zoom = this.fauna.zoom = glass ? MAGNIFICATION : 1;
    if (!glass) this.view.glass = this.atmosphere.nightSky.glasses = null;
    // The round field is a third of the screen, so it can be drawn sharper than the whole; each keeps its own measure.
    [this.sharpness, this.otherSharpness] = [this.otherSharpness, this.sharpness];
    this.steadySeconds = 0;
    this.renderer.setPixelRatio(this.maxPixelRatio * (glass ? 1 : this.sharpness));
    this.view.invalidate();
  }

  private updateGlasses(dt: number): void {
    const { atmosphere: a, binoculars: b } = this;
    const light = Math.min(1, a.daylight + 0.3 * a.nightSky.ephemeris.moonlight);
    if (b.tick(dt, this.player, { light, haze: (this.scene.fog as THREE.FogExp2).color })) this.changeView();
    if (!b.raised) return this.skyHold.letGo();
    const fov = LENS_FOV / b.closer;
    if (Math.abs(this.camera.fov - fov) > 0.002) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.player.lookScale = lensTurn(BASE_FOV) / b.closer;
      this.view.zoom = this.fauna.zoom = MAGNIFICATION * b.closer;
    }
    this.farView.distance = THREE.MathUtils.clamp(b.focusDistance, 25, 260);
    this.view.glass = this.farView;
    this.camera.getWorldDirection(this.starGaze.dir);
    if (b.skyward) this.skyHold.follow(a.nightSky.ephemeris.rotation, this.starGaze.dir, this.player);
    else this.skyHold.letGo();
    a.nightSky.glasses = this.starGaze;
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = this.binoculars.raised ? 1 : w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /** Moves foliage, ground cover, snow and pool levels smoothly through the year. */
  private applyYear(dt: number): void {
    const phase = this.yearPhase;
    applySeason(phase);
    applyEvidenceSeason(phase);
    this.landscape.forest.applySeason();
    easeCovers(this.sim.seasonInfo().season, dt > 0 ? 1 - Math.exp(-dt * 0.8) : 1);
    settleLeaves(this.sim.flags.seasons ? phase : 0.4);
    snowLineUniform.value = this.weather.snowLine(phase, this.sim.flags.seasons);
    this.terrain.land.vernalFill = this.sim.flags.seasons ? vernalFillAt(phase) : 1;
    this.landscape.ponds.update();
  }

  /** Once a second: trades resolution for smoothness, quickly when slow and cautiously when fast. */
  private adaptSharpness(): void {
    if (!this.adaptive || document.hidden || this.elapsed < 5) return;
    this.steadySeconds = this.fps >= PLENTY ? this.steadySeconds + 1 : 0;
    let next = this.sharpness;
    if (this.fps < TOO_SLOW) next = Math.max(MIN_SHARPNESS, this.sharpness * (this.fps < TOO_SLOW * 0.7 ? 0.82 : 0.91));
    else if (this.steadySeconds >= 6) {
      next = Math.min(1, this.sharpness * 1.08);
      this.steadySeconds = 0;
    }
    if (Math.abs(next - this.sharpness) < 0.01) return;
    this.sharpness = next;
    if (!this.binoculars.raised) this.renderer.setPixelRatio(this.maxPixelRatio * next);
  }

  private frame(): void {
    const now = performance.now();
    if (this.paused && now - this.lastTime < PAUSED_MS) return;
    // Paused, the valley all but stands still, and is drawn only often enough to show a changed setting.
    const dt = this.paused ? 0.0005 : Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.paused) {
      // A rest says nothing about how fast this computer is.
      this.frames = 0;
      this.fpsSince = now;
    }
    if (this.trailcams.expose()) {
      // Pictures from the trail cameras are made in place of the view, which says nothing about its speed.
      this.frames = 0;
      this.fpsSince = now;
      return;
    }
    this.elapsed += dt;
    this.frames++;
    // Wall-clock time: `dt` is capped, which would hide any frame rate below 20.
    if (now - this.fpsSince >= 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsSince));
      this.frames = 0;
      this.fpsSince = now;
      this.adaptSharpness();
    }

    const before = this.atmosphere.phase;
    if (!this.binoculars.raised && Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov += (this.targetFov - this.camera.fov) * (1 - Math.exp(-dt * 7));
      this.camera.updateProjectionMatrix();
      // Mouse movement feels the same through a lens as without one.
      this.player.lookScale = this.camera.fov / BASE_FOV;
      this.view.zoom = Math.min(5, BASE_FOV / this.camera.fov);
    }
    this.held.root.visible = this.camera.fov > BASE_FOV - 6 && !this.binoculars.raised;
    this.flashlight.body.visible = this.held.root.visible && this.binoculars.busy < 0.6;
    this.player.update(dt);
    this.updateGlasses(dt);
    this.canopyTimer -= dt;
    if (this.canopyTimer <= 0) {
      this.canopyTimer = 0.4;
      const near = this.landscape.trees.near(this.player.position.x, this.player.position.z, 14);
      this.canopyTarget = Math.min(1, near.filter((t) => t.scale > 0.35).length / 4);
    }
    this.atmosphere.canopy += (this.canopyTarget - this.atmosphere.canopy) * (1 - Math.exp(-dt * 0.9));
    if (this.atmosphere.phase < DAWN || this.atmosphere.phase > this.atmosphere.phaseAt('wake') + MORNING_LASTS) this.linger = 1;
    this.atmosphere.cycleSeconds = DAY_SECONDS * Math.max(this.linger, this.wonders.pace);
    this.atmosphere.yearDay = this.yearDay;
    this.weather.update(dt, { yearDay: this.yearDay, yearPhase: this.yearPhase, seasons: this.sim.flags.seasons, canopy: this.atmosphere.canopy }, this.camera.position);
    this.atmosphere.update(dt, this.camera.position, this.view.glass ? this.view.centre : this.camera.position);
    // Real-time days: each dawn the watershed advances one simulated day.
    if (this.atmosphere.preset === 'cycle' && before < DAWN && this.atmosphere.phase >= DAWN && this.sim.status === 'playing') {
      this.sim.advanceDay(1);
      this.onDawn?.();
    }

    this.water.tick(dt);
    this.waterfall.tick(dt, this.atmosphere.daylight);
    const viewChanged = this.view.update(this.camera, this.atmosphere.lightDir);
    this.flashlight.update(dt, Math.min(1.6, this.player.speed / 3.2), this.atmosphere.night, Math.max(0, 1 - this.camp.fireDistance(this.player.position.x, this.player.position.z) / 9), this.flashlight.on ? this.groundAhead() : Infinity);
    this.renderer.toneMappingExposure *= this.flashlight.exposure;
    this.foliage.tick(dt, this.view, viewChanged);
    this.trees.tick();
    this.applyYear(dt);
    if (viewChanged) this.landscape.updateLod(this.view);
    this.understory.update(this.view, viewChanged, this.season, dayOfSeason(this.sim.day));
    this.landscape.wild.update(this.camera.position, 5, this.view.glass ? this.view.centre : null);
    groundWear.update(this.camera.position.x, this.camera.position.z);
    if (this.frameCount % 3 === 0) this.evidence.update(this.player.position.x, this.player.position.z);
    if (this.frameCount % 3 === 1) this.trails.update(this.player.position.x, this.player.position.z);
    this.wildlife.tick(dt, this.elapsed, this.atmosphere.night);
    const ahead = this.player.forward();
    const around: FaunaContext = {
      x: this.player.position.x,
      y: this.player.position.y,
      z: this.player.position.z,
      forwardX: ahead.x,
      forwardZ: ahead.z,
      speed: this.player.speed * this.footfall,
      crouching: this.player.crouching,
      season: this.season,
      dayPart: this.dayPart,
      storm: this.weather.shelter,
      // Only the brook from the reach down is ailing; the ponds and the ravine are as they should be.
      health: Math.abs(this.player.position.x) < 110 && Math.abs(this.player.position.z) < 110 ? this.healthCache : 1,
      weather: this.weatherNow,
      snow: this.sim.flags.seasons ? this.weather.snowCover(this.player.position.y, this.yearPhase) : 0,
      shade: this.atmosphere.canopy,
      glare: this.glare,
    };
    this.fauna.update(dt, around);
    this.passage.update(dt, around, this.weatherNow);
    this.tracks?.update(dt, trackContext(this));
    if (this.frameCount % 20 === 7) this.meetMaker();
    if (this.sim.flags.seasons) this.wonders.update(dt, this.elapsed, this.healthCache);
    this.fallenWood.update(dt, this.camera, { day: this.sim.day, season: this.season, night: this.atmosphere.night > 0.6 });
    this.camp.tick(dt, this.elapsed, this.atmosphere.night, this.player.position);
    this.held.tick(dt, Math.min(1, this.player.speed / 3.2), this.elapsed);
    this.updateCompass(dt);
    this.held.fill.intensity = 0.6 - 0.48 * this.atmosphere.night;
    // Some of the beam spills onto a compass held up at night.
    if (this.compass.up && this.flashlight.on) this.held.fill.intensity = 0.5;
    this.held.fill.color.set(this.flashlight.mode === 'red' && this.compass.up ? 0xff3a20 : 0xfff1e0);

    this.healthTimer -= dt;
    if (this.healthTimer <= 0) {
      this.healthTimer = 2;
      this.healthCache = this.sim.health().score / 100;
      this.landscape.reachVigor = 0.06 + 0.8 * this.healthCache ** 1.6;
    }
    const reach = this.nearestReach();
    this.sound.update({
      dt,
      streamDist: reach.dist,
      flow: reach.flow,
      riffle: reach.riffle,
      fallsDist: this.camera.position.distanceTo(this.falls) / this.weather.here.carry,
      campDist: this.camp.fireDistance(this.player.position.x, this.player.position.z),
      storm: this.weather.here.rain,
    });
    this.updateVoices(dt, reach.dist);

    // Eight times nearer would put every leaf on trees 400 m off; half that is as much as shows.
    this.landscape.forest.detailScale = (1 - 0.3 * this.atmosphere.canopy) * (this.binoculars.raised ? 0.55 : 1);
    this.onFrame?.(dt);
    const shadow = this.atmosphere.sun.shadow;
    shadow.autoUpdate = false;
    if (this.frameCount++ % SHADOW_INTERVAL === 0) shadow.needsUpdate = true;
    if (this.binoculars.raised) this.binoculars.lens.render(this.scene, this.camera, this.sharpness);
    else this.renderer.render(this.scene, this.camera);
  }
}
