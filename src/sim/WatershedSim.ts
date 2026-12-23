import speciesData from '../data/species.json';
import amendmentData from '../data/amendments.json';
import objectiveData from '../data/objectives.json';
import economyData from '../data/economy.json';
import { Rng } from './Rng';
import { NEUTRAL_SEASON, SUMMER_OPEN_C, SUMMER_SHADED_C, seasonEffects, type SeasonEffects } from './Seasons';
import { rollDisturbances, stepInvasives, decayWeather } from './Disturbances';
import { TREE_FLORA, coolingWeight } from './TreeSpecies';
import type {
  ActionResult,
  Amendment,
  ChangeKind,
  EconomyConfig,
  FaunaSpecies,
  FloraSpecies,
  GameMode,
  GameStatus,
  HealthSummary,
  LogEntry,
  LogKind,
  ObjectiveCondition,
  ObjectiveDef,
  ObjectiveState,
  PlantInstance,
  SimFlags,
  TerrainType,
  Tile,
  WaterRule,
  WaterState,
  WeatherState,
} from './Types';

export const FLORA: readonly FloraSpecies[] = [...(speciesData.flora as unknown as FloraSpecies[]), ...TREE_FLORA];
export const FAUNA: readonly FaunaSpecies[] = speciesData.fauna as unknown as FaunaSpecies[];
export const AMENDMENTS: readonly Amendment[] = amendmentData.amendments as Amendment[];
export const OBJECTIVES: readonly ObjectiveDef[] = objectiveData.objectives as unknown as ObjectiveDef[];
export const ECONOMY: Readonly<EconomyConfig> = economyData as EconomyConfig;

export const GRID_SIZE = 16;
export const MAX_PLANTS_PER_TILE = 3;
export const MAX_HISTORY = 40;
export const COLLAPSE_SCORE = 8;
export const COLLAPSE_DAYS = 5;

const BASE_FLOW = 0.3;
const RIFFLE_FLOW_BONUS = 0.45;
const FLOW_CARRY = 0.7;
/** What one mature alder takes off the summer heat of the water beside it (°C). */
const COOLING_C = 2.5;
const HEAT_WAVE_C = 3;
const MAX_SHADE_COUNT = 4;
const MIN_SUNLIGHT = 0.15;
const OWN_TILE_SHADE = 0.35;
const DEATH_HEALTH = 0.2;
const DAM_POND_REACH = 2;
const SNAPSHOT_VERSION = 3;

export const MODE_FLAGS: Record<GameMode, SimFlags> = {
  lab: { seasons: false, disturbances: false, objectives: false, crew: false, maturity: false, economy: false },
  sandbox: { seasons: true, disturbances: false, objectives: false, crew: false, maturity: true, economy: false },
  campaign: { seasons: true, disturbances: true, objectives: true, crew: true, maturity: true, economy: true },
  /** First-person exploration: walking and real time pace play instead of crew hours and funds. */
  expedition: { seasons: true, disturbances: true, objectives: true, crew: false, maturity: true, economy: false },
  /** The story: explore, record and read the land at any pace. The stream is still yours to mend. */
  naturalist: { seasons: true, disturbances: false, objectives: false, crew: false, maturity: true, economy: false },
};

export const CREW_ACTIONS_PER_DAY = 6;
/** Days for a planting to reach full effect when maturity is enabled. */
const MATURITY_DAYS = 12;

export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));

export function getFlora(id: string): FloraSpecies | undefined {
  return FLORA.find((f) => f.id === id);
}

export function getFauna(id: string): FaunaSpecies | undefined {
  return FAUNA.find((f) => f.id === id);
}

export function getAmendment(id: string): Amendment | undefined {
  return AMENDMENTS.find((a) => a.id === id);
}

/**
 * Dissolved oxygen (mg/L): freshwater saturation from temperature (APHA polynomial),
 * scaled by aeration from flow and reduced by suspended sediment demand.
 */
export function computeDissolvedOxygen(tempC: number, flow: number, turbidity: number): number {
  const t = tempC;
  const saturation = 14.62 - 0.3898 * t + 0.006969 * t * t - 0.00005897 * t * t * t;
  const aeration = 0.5 + 0.5 * clamp(flow);
  return Math.max(0, saturation * aeration - 1.5 * clamp(turbidity));
}

/** Score 0..1 for how well a value sits inside [lo, hi], falling off linearly over `tolerance`. */
function rangeSuitability(v: number, [lo, hi]: [number, number], tolerance: number): number {
  if (v < lo) return clamp(1 - (lo - v) / tolerance);
  if (v > hi) return clamp(1 - (v - hi) / tolerance);
  return 1;
}

/** Who can live in a water. They are there all year, so it is the worst of summer that decides. */
export function meetsWaterRule(water: WaterState, rule: WaterRule): boolean {
  if (rule.minDO !== undefined && water.summerDO < rule.minDO) return false;
  if (rule.maxDO !== undefined && water.summerDO > rule.maxDO) return false;
  if (rule.maxTurbidity !== undefined && water.turbidity > rule.maxTurbidity) return false;
  if (rule.minTempC !== undefined && water.summerC < rule.minTempC) return false;
  if (rule.maxTempC !== undefined && water.summerC > rule.maxTempC) return false;
  return true;
}

export interface PlantSuitability {
  overall: number;
  ph: number;
  moisture: number;
  sunlight: number;
  limitingFactor: 'ph' | 'moisture' | 'sunlight' | null;
}

export function plantSuitability(tile: Tile, species: FloraSpecies): PlantSuitability {
  const ph = rangeSuitability(tile.soil.ph, species.ph, 0.75);
  const moisture = rangeSuitability(tile.soil.moisture, species.moisture, 0.3);
  const sunlight = rangeSuitability(tile.soil.sunlight, species.sunlight, 0.3);
  const overall = Math.min(ph, moisture, sunlight);
  let limitingFactor: PlantSuitability['limitingFactor'] = null;
  if (overall < 1) {
    limitingFactor = ph === overall ? 'ph' : moisture === overall ? 'moisture' : 'sunlight';
  }
  return { overall, ph, moisture, sunlight, limitingFactor };
}

/** Column of the winding channel centerline for a given row. */
export function streamCenterX(z: number): number {
  return 7.5 + 3.2 * Math.sin(z * 0.42 + 0.6);
}

export interface WatershedOptions {
  seed?: number;
  mode?: GameMode;
}

export interface SimSnapshot {
  version: number;
  seed: number;
  mode: GameMode;
  day: number;
  status: GameStatus;
  weather: WeatherState;
  objectives: ObjectiveState[];
  lowHealthDays: number;
  actionsLeft: number;
  funds: number;
  sighted: string[];
  rngState: number;
  tiles: Tile[];
  log: LogEntry[];
}

export interface ObjectiveProgress {
  def: ObjectiveDef;
  state: ObjectiveState;
  /** 0 – 1 progress toward meeting all conditions now. */
  progress: number;
  daysLeft: number;
}

type ChangeListener = (sim: WatershedSim, kind: ChangeKind) => void;

export class WatershedSim {
  readonly size = GRID_SIZE;
  readonly seed: number;
  readonly tiles: Tile[] = [];
  /** Stream tiles ordered from spring (upstream) to mouth (downstream). */
  readonly streamPath: Tile[] = [];
  log: LogEntry[] = [];
  day = 0;
  mode: GameMode;
  flags: SimFlags;
  status: GameStatus = 'playing';
  weather: WeatherState = { stormDays: 0, heatDays: 0 };
  objectives: ObjectiveState[] = [];
  lowHealthDays = 0;
  actionsLeft = CREW_ACTIONS_PER_DAY;
  funds = ECONOMY.startingFunds;
  /** Fauna ids ever recorded, for first-sighting bonuses. */
  sighted: string[] = [];
  readonly rng: Rng;

  private readonly baseMoisture = new Map<Tile, number>();
  private readonly listeners = new Set<ChangeListener>();
  private history: string[] = [];

  constructor(options: WatershedOptions = {}) {
    this.seed = options.seed ?? 1337;
    this.mode = options.mode ?? 'lab';
    this.flags = { ...MODE_FLAGS[this.mode] };
    this.rng = new Rng(this.seed ^ 0x9e3779b9);
    const rand = new Rng(this.seed);
    const streamCells = this.buildStreamPath();
    const streamKeys = new Set(streamCells.map(([x, z]) => `${x},${z}`));

    for (let z = 0; z < GRID_SIZE; z++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const isStream = streamKeys.has(`${x},${z}`);
        let dist = 0;
        if (!isStream) {
          dist = Infinity;
          for (const [sx, sz] of streamCells) {
            dist = Math.min(dist, Math.max(Math.abs(sx - x), Math.abs(sz - z)));
          }
        }
        const terrain: TerrainType = isStream ? 'stream' : dist <= 2 ? 'bank' : 'meadow';
        const jitter = (rand.next() - 0.5) * 0.3;
        const baseMoisture = terrain === 'stream' ? 1 : terrain === 'bank' ? (dist === 1 ? 0.62 : 0.52) : 0.28 + jitter * 0.2;
        const tile: Tile = {
          x,
          z,
          elevation: terrain === 'stream' ? -0.6 - z * 0.04 : 0.15 + dist * 0.18 - z * 0.04 + jitter * 0.4,
          terrain,
          hasRiffle: false,
          soil: {
            ph: terrain === 'stream' ? 7.2 : terrain === 'bank' ? 6.7 + jitter : 6.4 + jitter,
            moisture: baseMoisture,
            organicMatter: terrain === 'stream' ? 0.05 : terrain === 'bank' ? 0.18 : 0.12 + jitter * 0.1,
            sunlight: 1,
            nitrogen: 0.15,
          },
          water: isStream ? { flow: BASE_FLOW, turbidity: 0.6, tempC: this.seasonInfo().openWaterC, dissolvedOxygen: 0, summerC: SUMMER_OPEN_C, summerDO: 0 } : null,
          grassCover: terrain === 'stream' ? 0 : 0.2,
          plants: [],
          invasive: 0,
          hasDam: false,
          fauna: [],
          streaks: {},
        };
        this.baseMoisture.set(tile, baseMoisture);
        this.tiles.push(tile);
      }
    }
    for (const [x, z] of streamCells) this.streamPath.push(this.tile(x, z)!);

    if (this.flags.objectives) this.objectives = OBJECTIVES.map((o) => ({ id: o.id, status: 'active' }));

    // Settle the degraded baseline into steady state before day 0.
    for (let i = 0; i < 15; i++) this.stepEnvironment();
    this.evaluateFauna(true);
    this.sighted = Object.keys(this.faunaCounts());
    this.record('info', 'Survey begins: a silted, sun-baked stream cuts through cleared meadow. Restore the watershed!');
  }

  private buildStreamPath(): Array<[number, number]> {
    const cells: Array<[number, number]> = [];
    let x = Math.round(streamCenterX(0));
    cells.push([x, 0]);
    for (let z = 0; z < GRID_SIZE; z++) {
      if (z > 0) cells.push([x, z]);
      const target = Math.round(streamCenterX(z));
      while (x !== target) {
        x += Math.sign(target - x);
        cells.push([x, z]);
      }
    }
    return cells;
  }

  // ---------------------------------------------------------------- queries

  tile(x: number, z: number): Tile | undefined {
    if (x < 0 || z < 0 || x >= GRID_SIZE || z >= GRID_SIZE) return undefined;
    return this.tiles[z * GRID_SIZE + x];
  }

  neighbors(tile: Tile, radius = 1): Tile[] {
    const out: Tile[] = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dz === 0) continue;
        const n = this.tile(tile.x + dx, tile.z + dz);
        if (n) out.push(n);
      }
    }
    return out;
  }

  seasonInfo(): SeasonEffects {
    return this.flags.seasons ? seasonEffects(this.day) : NEUTRAL_SEASON;
  }

  /** 0 – 1 fraction of a plant's ecological effect it delivers at its current age. */
  maturity(p: PlantInstance): number {
    if (!this.flags.maturity) return 1;
    const days = getFlora(p.speciesId)?.tree?.matureDays ?? MATURITY_DAYS;
    return clamp(0.25 + (0.75 * p.ageDays) / days);
  }

  /** Seasonal fraction of a plant's canopy in leaf: evergreens keep theirs through winter. */
  leafOut(speciesId: string, season = this.seasonInfo()): number {
    return getFlora(speciesId)?.tree?.evergreen ? 1 : season.canopy;
  }

  /**
   * Canopy shading a stream tile, in mature-alder equivalents (each cools 2.5 °C), weighted by
   * each species' cooling, maturity and seasonal leaf-out, then capped.
   * @param leaves share of leaves on deciduous trees; by default what the ecology allows for the season
   */
  shadeCount(tile: Tile, leaves = this.seasonInfo().canopy): number {
    const season = { ...this.seasonInfo(), canopy: leaves };
    let count = 0;
    for (const n of this.neighbors(tile)) {
      for (const p of n.plants) {
        const sp = getFlora(p.speciesId);
        if (!sp?.effects.streamCoolingC) continue;
        count += coolingWeight(sp) * this.maturity(p) * this.leafOut(p.speciesId, season);
      }
    }
    return Math.min(MAX_SHADE_COUNT, count);
  }

  /** Vegetative ground cover 0..1 used for runoff calculations. Knotweed's shallow roots destabilize banks. */
  coverOf(tile: Tile): number {
    let cover = tile.grassCover - tile.invasive * 0.4;
    for (const p of tile.plants) cover += (getFlora(p.speciesId)?.cover ?? 0) * p.health;
    return clamp(cover);
  }

  /** Stream tiles impounded by a beaver dam (the dam reach plus a short backwater upstream). */
  pondedTiles(): Set<Tile> {
    const ponded = new Set<Tile>();
    this.streamPath.forEach((t, i) => {
      if (!t.hasDam) return;
      for (let k = Math.max(0, i - DAM_POND_REACH); k <= i; k++) ponded.add(this.streamPath[k]);
    });
    return ponded;
  }

  meanStreamTurbidity(): number {
    return this.streamPath.reduce((s, t) => s + t.water!.turbidity, 0) / this.streamPath.length;
  }

  faunaCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const t of this.tiles) for (const f of t.fauna) counts[f] = (counts[f] ?? 0) + 1;
    return counts;
  }

  health(): HealthSummary {
    const mean = (of: (w: WaterState) => number) => this.streamPath.reduce((s, t) => s + of(t.water!), 0) / this.streamPath.length;
    const [meanTempC, meanDO, summerTempC, summerDO] = [mean((w) => w.tempC), mean((w) => w.dissolvedOxygen), mean((w) => w.summerC), mean((w) => w.summerDO)];
    const meanTurbidity = this.meanStreamTurbidity();
    const faunaCounts = this.faunaCounts();

    const weights: Record<FaunaSpecies['tolerance'], number> = { tolerant: 0, facultative: 1, sensitive: 2 };
    let bioMax = 0;
    let bio = 0;
    for (const sp of FAUNA) {
      // Out-of-season adults shouldn't count against the score.
      if (sp.group === 'air' && !this.seasonInfo().airFauna) continue;
      const w = weights[sp.tolerance];
      bioMax += w;
      if (faunaCounts[sp.id]) bio += w;
    }
    const tempScore = clamp((28 - summerTempC) / 14);
    const doScore = clamp((summerDO - 4) / 6);
    const turbScore = clamp(1 - meanTurbidity / 0.8);
    const bioScore = bioMax > 0 ? bio / bioMax : 0;
    const score = Math.round(100 * (0.25 * tempScore + 0.3 * doScore + 0.2 * turbScore + 0.25 * bioScore));
    const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
    return {
      score,
      grade,
      meanTempC,
      meanDO,
      summerTempC,
      summerDO,
      meanTurbidity,
      speciesPresent: Object.keys(faunaCounts).length,
      faunaCounts,
    };
  }

  // ---------------------------------------------------------------- objectives

  private conditionProgress(c: ObjectiveCondition, h: HealthSummary): number {
    switch (c.type) {
      case 'meanTempMax':
        return h.summerTempC <= c.value ? 1 : clamp(1 - (h.summerTempC - c.value) / 6);
      case 'meanTurbidityMax':
        return h.meanTurbidity <= c.value ? 1 : clamp(1 - (h.meanTurbidity - c.value) / 0.3);
      case 'faunaPresent':
        return h.faunaCounts[c.id] ? 1 : 0;
      case 'faunaTilesMin':
        return clamp((h.faunaCounts[c.id] ?? 0) / c.value);
      case 'healthMin':
        return clamp(h.score / c.value);
    }
  }

  objectiveProgress(): ObjectiveProgress[] {
    const h = this.health();
    return this.objectives.map((state) => {
      const def = OBJECTIVES.find((o) => o.id === state.id)!;
      const parts = def.conditions.map((c) => this.conditionProgress(c, h));
      return {
        def,
        state,
        progress: state.status === 'complete' ? 1 : parts.reduce((a, b) => a + b, 0) / parts.length,
        daysLeft: def.deadline - this.day,
      };
    });
  }

  get stars(): number {
    return this.objectives.filter((o) => o.status === 'complete').length;
  }

  private evaluateObjectives(): void {
    if (!this.flags.objectives || this.status !== 'playing') return;
    for (const p of this.objectiveProgress()) {
      if (p.state.status !== 'active') continue;
      const met = p.progress >= 1;
      p.state.streak = met ? (p.state.streak ?? 0) + 1 : 0;
      if (met && p.state.streak >= (p.def.sustainDays ?? 1)) {
        p.state.status = 'complete';
        p.state.day = this.day;
        this.record('goal', `★ Objective complete: ${p.def.title}!`);
        if (this.flags.economy && !p.def.final) {
          this.funds += ECONOMY.objectiveReward;
          this.record('goal', `Grant award: +${ECONOMY.objectiveReward} funds for meeting "${p.def.title}".`);
        }
        if (p.def.final) {
          this.status = 'won';
          this.record('goal', `The watershed is restored! ${this.stars}/${this.objectives.length} objectives achieved.`);
        }
      } else if (this.day > p.def.deadline) {
        p.state.status = 'failed';
        p.state.day = this.day;
        this.record('warning', `Objective missed: ${p.def.title}.`);
        if (p.def.final) {
          this.status = 'lost';
          this.record('warning', 'Time has run out for the watershed.');
        }
      }
    }

    if (this.status !== 'playing') return;
    this.lowHealthDays = this.health().score <= COLLAPSE_SCORE ? this.lowHealthDays + 1 : 0;
    if (this.lowHealthDays === 2) this.record('warning', 'The watershed is collapsing! Act fast or the survey will be abandoned.');
    if (this.lowHealthDays >= COLLAPSE_DAYS) {
      this.status = 'lost';
      this.record('warning', `Ecological collapse: Watershed Health stayed at ${COLLAPSE_SCORE} or below for ${COLLAPSE_DAYS} days.`);
    }
  }

  // ---------------------------------------------------------------- events

  onChange(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(kind: ChangeKind): void {
    for (const l of this.listeners) l(this, kind);
  }

  record(kind: LogKind, message: string): void {
    this.log.push({ day: this.day, kind, message });
  }

  // ---------------------------------------------------------------- persistence & undo

  snapshot(): SimSnapshot {
    return structuredClone({
      version: SNAPSHOT_VERSION,
      seed: this.seed,
      mode: this.mode,
      day: this.day,
      status: this.status,
      weather: this.weather,
      objectives: this.objectives,
      lowHealthDays: this.lowHealthDays,
      actionsLeft: this.actionsLeft,
      funds: this.funds,
      sighted: this.sighted,
      rngState: this.rng.state,
      tiles: this.tiles,
      log: this.log,
    });
  }

  /** Restores a snapshot in place so references held by renderers stay valid. */
  restore(snap: SimSnapshot, kind: ChangeKind = 'restore'): void {
    if (snap.version !== SNAPSHOT_VERSION) throw new Error(`Unsupported save version ${snap.version}`);
    if (snap.seed !== this.seed || snap.tiles.length !== this.tiles.length) throw new Error('Save belongs to a different watershed.');
    const s = structuredClone(snap);
    this.mode = s.mode;
    this.flags = { ...MODE_FLAGS[s.mode] };
    this.day = s.day;
    this.status = s.status;
    this.weather = s.weather;
    this.objectives = s.objectives;
    this.lowHealthDays = s.lowHealthDays;
    this.actionsLeft = s.actionsLeft;
    this.funds = s.funds;
    this.sighted = s.sighted;
    this.rng.state = s.rngState;
    this.log = s.log;
    // Before the water had seasons, its one temperature was a summer one.
    for (const { water: w } of s.tiles) if (w && !Number.isFinite(w.summerC)) [w.summerC, w.summerDO] = [w.tempC, w.dissolvedOxygen];
    s.tiles.forEach((t, i) => Object.assign(this.tiles[i], t));
    this.emit(kind);
  }

  serialize(): string {
    return JSON.stringify(this.snapshot());
  }

  load(json: string): void {
    this.restore(JSON.parse(json) as SimSnapshot);
    this.history = [];
  }

  /** Starts a fresh game in the given mode. */
  reset(mode: GameMode): void {
    const fresh = new WatershedSim({ seed: this.seed, mode });
    this.restore(fresh.snapshot());
    this.history = [];
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  undo(): boolean {
    const prev = this.history.pop();
    if (!prev) return false;
    this.restore(JSON.parse(prev) as SimSnapshot);
    return true;
  }

  private checkpoint(): void {
    this.history.push(this.serialize());
    if (this.history.length > MAX_HISTORY) this.history.shift();
  }

  // ---------------------------------------------------------------- interventions

  private guard(cost = 0): ActionResult | null {
    if (this.status !== 'playing') return this.fail('The survey has ended. Start a new game from the menu.');
    if (this.flags.crew && this.actionsLeft <= 0) {
      return this.fail('Your field crew is out of hours today. Advance the day to keep working.');
    }
    if (this.flags.economy && this.funds < cost) {
      return this.fail(`Not enough funds: this costs ${cost}, you have ${Math.floor(this.funds)}. Stipends from indicator species grow as the stream recovers.`);
    }
    return null;
  }

  placeRiffle(x: number, z: number): ActionResult {
    const tile = this.tile(x, z);
    if (!tile || tile.terrain !== 'stream') return this.fail('Riffles can only be built on stream tiles.');
    if (tile.hasRiffle) return this.fail('A riffle already exists here.');
    if (tile.hasDam) return this.fail('A beaver dam occupies this reach.');
    const cost = ECONOMY.costs.riffle;
    const blocked = this.guard(cost);
    if (blocked) return blocked;
    this.checkpoint();
    tile.hasRiffle = true;
    return this.succeed(`Built a cobble riffle at (${x}, ${z}). Tumbling water will aerate downstream reaches.`, cost);
  }

  amendSoil(x: number, z: number, amendmentId: string): ActionResult {
    const tile = this.tile(x, z);
    const amendment = getAmendment(amendmentId);
    if (!tile || !amendment) return this.fail('Unknown tile or amendment.');
    if (tile.terrain === 'stream') return this.fail('Soil amendments must be applied to bank or meadow soil.');
    const blocked = this.guard(amendment.cost);
    if (blocked) return blocked;
    this.checkpoint();
    const s = tile.soil;
    s.ph = clamp(s.ph + amendment.phDelta, 4.0, 8.5);
    s.organicMatter = clamp(s.organicMatter + amendment.organicDelta);
    s.moisture = clamp(s.moisture + amendment.moistureDelta);
    return this.succeed(`Applied ${amendment.name} at (${x}, ${z}) → pH ${s.ph.toFixed(1)}, organic ${(s.organicMatter * 100).toFixed(0)}%.`, amendment.cost);
  }

  plant(x: number, z: number, speciesId: string): ActionResult {
    const tile = this.tile(x, z);
    const species = getFlora(speciesId);
    if (!tile || !species) return this.fail('Unknown tile or species.');
    if (!species.terrains.includes(tile.terrain)) {
      return this.fail(`${species.name} can only be planted on ${species.terrains.join(' or ')} tiles.`);
    }
    if (tile.plants.some((p) => p.speciesId === speciesId)) return this.fail(`${species.name} is already growing here.`);
    if (tile.plants.length >= MAX_PLANTS_PER_TILE) return this.fail('This tile is fully planted.');
    if (tile.invasive > 0.5) return this.fail('Dense knotweed smothers this tile. Clear the invasives first.');
    const blocked = this.guard(species.cost);
    if (blocked) return blocked;
    this.checkpoint();
    const plant: PlantInstance = { speciesId, ageDays: 0, health: 0.6, blooming: false };
    tile.plants.push(plant);
    this.recomputeSunlight();
    const suit = plantSuitability(tile, species);
    const warn = suit.overall < 0.5 ? ` Warning: poor ${suit.limitingFactor} match — it may wither.` : '';
    return this.succeed(`Planted ${species.name} at (${x}, ${z}).${warn}`, species.cost);
  }

  removeInvasive(x: number, z: number): ActionResult {
    const tile = this.tile(x, z);
    if (!tile || tile.invasive <= 0) return this.fail('No knotweed grows here.');
    const blocked = this.guard(ECONOMY.costs.clearInvasive);
    if (blocked) return blocked;
    this.checkpoint();
    tile.invasive = 0;
    return this.succeed(`Dug out Japanese Knotweed rhizomes at (${x}, ${z}).`, ECONOMY.costs.clearInvasive);
  }

  removeDam(x: number, z: number): ActionResult {
    const tile = this.tile(x, z);
    if (!tile || !tile.hasDam) return this.fail('There is no beaver dam here.');
    const blocked = this.guard(ECONOMY.costs.removeDam);
    if (blocked) return blocked;
    this.checkpoint();
    tile.hasDam = false;
    return this.succeed(`Notched the beaver dam at (${x}, ${z}). The pond drains and flow resumes.`, ECONOMY.costs.removeDam);
  }

  private succeed(message: string, cost = 0): ActionResult {
    if (this.flags.crew) this.actionsLeft--;
    if (this.flags.economy) this.funds -= cost;
    this.record('action', message);
    this.emit('action');
    return { ok: true, message };
  }

  /** Price of an action in campaign funds (0 outside economy mode). */
  costOf(action: 'riffle' | 'clear' | 'undam' | `amend:${string}` | `plant:${string}`): number {
    if (!this.flags.economy) return 0;
    if (action === 'riffle') return ECONOMY.costs.riffle;
    if (action === 'clear') return ECONOMY.costs.clearInvasive;
    if (action === 'undam') return ECONOMY.costs.removeDam;
    if (action.startsWith('amend:')) return getAmendment(action.slice(6))?.cost ?? 0;
    return getFlora(action.slice(6))?.cost ?? 0;
  }

  /** Daily income: base grant plus a stipend per indicator species currently present. */
  dailyIncome(): number {
    const counts = this.faunaCounts();
    let income = ECONOMY.dailyGrant;
    for (const sp of FAUNA) if (counts[sp.id]) income += ECONOMY.stipendPerSpecies[sp.tolerance];
    return income;
  }

  private stepEconomy(): void {
    if (!this.flags.economy) return;
    this.funds += this.dailyIncome();
    for (const id of Object.keys(this.faunaCounts())) {
      if (this.sighted.includes(id)) continue;
      this.sighted.push(id);
      const sp = getFauna(id)!;
      const bonus = ECONOMY.firstSightingBonus[sp.tolerance];
      if (bonus > 0) {
        this.funds += bonus;
        this.record('goal', `Grant award: +${bonus} funds for documenting the first ${sp.name}.`);
      }
    }
  }

  private fail(message: string): ActionResult {
    return { ok: false, message };
  }

  // ---------------------------------------------------------------- simulation

  advanceDay(days = 1): void {
    if (this.status !== 'playing') return;
    this.checkpoint();
    for (let i = 0; i < days && this.status === 'playing'; i++) {
      this.day++;
      if (this.flags.disturbances) rollDisturbances(this);
      this.stepPlants();
      if (this.flags.disturbances) stepInvasives(this);
      this.stepEnvironment();
      this.evaluateFauna(false);
      this.stepEconomy();
      this.evaluateObjectives();
      decayWeather(this);
    }
    this.actionsLeft = CREW_ACTIONS_PER_DAY;
    this.emit('day');
  }

  private stepPlants(): void {
    const season = this.seasonInfo();
    for (const tile of this.tiles) {
      for (const plant of [...tile.plants]) {
        const species = getFlora(plant.speciesId)!;
        const suit = plantSuitability(tile, species);
        plant.ageDays++;
        plant.health = clamp(plant.health + (suit.overall - plant.health) * 0.3 - tile.invasive * 0.25);
        plant.blooming = season.bloom && plant.ageDays >= species.bloomDays && plant.health >= 0.5;
        if (plant.health < DEATH_HEALTH) {
          tile.plants.splice(tile.plants.indexOf(plant), 1);
          const cause = tile.invasive > 0.3 ? 'smothered by knotweed' : `unsuitable soil ${suit.limitingFactor}`;
          this.record('warning', `${species.name} withered at (${tile.x}, ${tile.z}) — ${cause}.`);
        }
      }
    }
  }

  private recomputeSunlight(): void {
    const season = this.seasonInfo();
    for (const tile of this.tiles) {
      let shade = 0;
      for (const p of tile.plants) {
        const sp = getFlora(p.speciesId);
        if (sp?.form !== 'tree') continue;
        // A tree shades the ground beneath it; planted saplings only once they size up.
        shade += OWN_TILE_SHADE * (sp.tree ? this.maturity(p) : 1) * this.leafOut(p.speciesId, season);
      }
      for (const n of this.neighbors(tile)) {
        for (const p of n.plants) {
          shade += (getFlora(p.speciesId)?.effects.shadeSunlight ?? 0) * this.maturity(p) * this.leafOut(p.speciesId, season);
        }
      }
      tile.soil.sunlight = clamp(1 - shade, MIN_SUNLIGHT, 1);
    }
  }

  /** Leaf litter drifts soil pH toward each tree's litter chemistry and builds organic matter. */
  private stepLitter(): void {
    for (const tile of this.tiles) {
      for (const p of tile.plants) {
        const t = getFlora(p.speciesId)?.tree;
        if (!t) continue;
        const k = t.litterRate * this.maturity(p) * p.health;
        for (const [n, w] of [[tile, 1], ...this.neighbors(tile).map((x) => [x, 0.35] as const)] as const) {
          if (n.terrain === 'stream') continue;
          n.soil.ph = clamp(n.soil.ph + (t.litterPh - n.soil.ph) * k * w, 4, 8.5);
          n.soil.organicMatter = clamp(n.soil.organicMatter + 0.03 * k * w);
        }
      }
    }
  }

  private stepEnvironment(): void {
    // Nitrogen fixation & organic enrichment from alders.
    for (const tile of this.tiles) {
      for (const p of tile.plants) {
        const n = getFlora(p.speciesId)?.effects.nitrogenPerDay ?? 0;
        if (n <= 0) continue;
        for (const t of [tile, ...this.neighbors(tile)]) {
          if (t.terrain === 'stream') continue;
          t.soil.nitrogen = clamp(t.soil.nitrogen + n * p.health);
          t.soil.organicMatter = clamp(t.soil.organicMatter + n * 0.5 * p.health);
        }
      }
    }

    this.stepLitter();
    this.recomputeSunlight();

    for (const tile of this.tiles) {
      if (tile.terrain === 'stream') continue;
      const s = tile.soil;
      const moistureTarget = clamp(this.baseMoisture.get(tile)! + 0.25 * s.organicMatter + 0.15 * (1 - s.sunlight));
      s.moisture = clamp(s.moisture + (moistureTarget - s.moisture) * 0.15);
      const grassTarget = clamp(0.1 + 0.5 * s.organicMatter + 0.35 * s.moisture - 0.25 * (1 - s.sunlight) - 0.5 * tile.invasive);
      tile.grassCover = clamp(tile.grassCover + (grassTarget - tile.grassCover) * 0.1);
    }

    this.stepHydrology();
  }

  /** Propagates flow, temperature, turbidity and DO from spring to mouth. */
  private stepHydrology(): void {
    const season = this.seasonInfo();
    const storm = this.weather.stormDays > 0;
    const baseFlow = clamp(BASE_FLOW + season.flowDelta + (storm ? 0.2 : 0), 0.05, 1);
    const heat = this.weather.heatDays > 0 ? HEAT_WAVE_C : 0;
    const ponded = this.pondedTiles();

    let upstream: WaterState = {
      flow: baseFlow,
      turbidity: storm ? 0.3 : 0.1,
      tempC: season.shadedWaterC,
      dissolvedOxygen: 10,
      summerC: SUMMER_SHADED_C,
      summerDO: 10,
    };
    let carriedTurbidity = upstream.turbidity;
    for (const tile of this.streamPath) {
      const w = tile.water!;
      const pond = ponded.has(tile);

      w.flow = clamp(baseFlow + (tile.hasRiffle ? RIFFLE_FLOW_BONUS : 0) + FLOW_CARRY * (upstream.flow - baseFlow));
      if (pond) w.flow *= 0.4;

      const settle = (now: number, local: number, above: number) => now + (0.6 * local + 0.4 * above - now) * 0.5;
      const still = pond ? 1.5 : 0;
      w.summerC = clamp(settle(w.summerC, SUMMER_OPEN_C + heat - COOLING_C * this.shadeCount(tile, 1) + still, upstream.summerC), 10, 28);
      // Today's leaves draw today's water from what the sun would make of it toward what the ground does.
      const shade = Math.min(1, (COOLING_C * this.shadeCount(tile, season.leaves)) / (SUMMER_OPEN_C - SUMMER_SHADED_C));
      const today = season.openWaterC + heat + (season.shadedWaterC - season.openWaterC - heat) * shade + still;
      w.tempC = clamp(settle(w.tempC, today, upstream.tempC), 0.5, 28);

      let runoff = 0;
      let filter = 0;
      let landCount = 0;
      for (const n of this.neighbors(tile)) {
        if (n.terrain === 'stream') continue;
        landCount++;
        runoff += (1 - this.coverOf(n)) * 0.75;
        for (const p of n.plants) filter += (getFlora(p.speciesId)?.effects.turbidityFilter ?? 0) * p.health * this.maturity(p);
      }
      runoff = landCount > 0 ? runoff / landCount : 0;
      if (storm) runoff *= 2.2;
      const localTurbidity = clamp(0.05 + runoff - Math.min(0.35, filter) - (tile.hasRiffle ? 0.05 : 0), 0.02, 1);
      const targetTurbidity = 0.7 * localTurbidity + 0.3 * carriedTurbidity;
      w.turbidity = clamp(w.turbidity + (targetTurbidity - w.turbidity) * 0.5);

      w.dissolvedOxygen = computeDissolvedOxygen(w.tempC, w.flow, w.turbidity);
      w.summerDO = computeDissolvedOxygen(w.summerC, w.flow, w.turbidity);
      upstream = w;
      // Dams trap sediment, sending clearer water downstream.
      carriedTurbidity = tile.hasDam ? w.turbidity * 0.35 : w.turbidity;
    }
  }

  private evaluateFauna(silent: boolean): void {
    const before = this.faunaCounts();
    const meanTurbidity = this.meanStreamTurbidity();
    const season = this.seasonInfo();
    const waterSpecies = FAUNA.filter((f) => f.rule.type === 'water');
    const derivedSpecies = FAUNA.filter((f) => f.rule.type !== 'water');

    for (const tile of this.tiles) {
      const present: string[] = [];
      const passes = (sp: FaunaSpecies): boolean => {
        if (sp.group === 'air' && !season.airFauna) return false;
        const rule = sp.rule;
        switch (rule.type) {
          case 'water':
            return tile.water !== null && meetsWaterRule(tile.water, rule);
          case 'emergence':
            return tile.water !== null && (tile.streaks[rule.from] ?? 0) >= rule.minDays;
          case 'host':
            return (
              tile.plants.some((p) => p.speciesId === rule.hostPlant && p.blooming) &&
              (rule.maxWatershedTurbidity === undefined || meanTurbidity <= rule.maxWatershedTurbidity)
            );
        }
      };
      // Water indicators first so emergence rules see today's streaks.
      for (const sp of waterSpecies) if (passes(sp)) present.push(sp.id);
      this.updateStreaks(tile, waterSpecies, present);
      for (const sp of derivedSpecies) if (passes(sp)) present.push(sp.id);
      this.updateStreaks(tile, derivedSpecies, present);
      tile.fauna = present;
    }

    if (silent) return;
    const after = this.faunaCounts();
    for (const sp of FAUNA) {
      const had = before[sp.id] ?? 0;
      const has = after[sp.id] ?? 0;
      if (!had && has) this.record('spawn', `${sp.emergeMessage} (${has} tile${has > 1 ? 's' : ''})`);
      else if (had && !has) this.record('despawn', sp.departMessage);
    }
  }

  private updateStreaks(tile: Tile, species: FaunaSpecies[], present: string[]): void {
    for (const sp of species) {
      if (present.includes(sp.id)) tile.streaks[sp.id] = (tile.streaks[sp.id] ?? 0) + 1;
      else delete tile.streaks[sp.id];
    }
  }
}
