export type TerrainType = 'stream' | 'bank' | 'meadow';

export interface SoilState {
  /** 4.0 – 8.5 */
  ph: number;
  /** 0 – 1 */
  moisture: number;
  /** 0 – 1 */
  organicMatter: number;
  /** 0 – 1, reduced by nearby canopy */
  sunlight: number;
  /** 0 – 1, enriched by nitrogen-fixing alders */
  nitrogen: number;
}

export interface WaterState {
  /** 0 – 1 (velocity / aeration index) */
  flow: number;
  /** 0 – 1 */
  turbidity: number;
  /** Today's reading, °C. */
  tempC: number;
  /** Today's reading, mg/L. */
  dissolvedOxygen: number;
  /**
   * The same water in the hottest weeks of summer, under the shade it has now. Larvae and fish live here all year,
   * so this, and not today's reading, decides who they are.
   */
  summerC: number;
  summerDO: number;
}

export interface PlantInstance {
  speciesId: string;
  ageDays: number;
  /** 0 – 1 */
  health: number;
  blooming: boolean;
}

export interface Tile {
  x: number;
  z: number;
  elevation: number;
  terrain: TerrainType;
  hasRiffle: boolean;
  soil: SoilState;
  water: WaterState | null;
  /** 0 – 1 grass / ground cover */
  grassCover: number;
  plants: PlantInstance[];
  /** 0 – 1 Japanese Knotweed infestation */
  invasive: number;
  /** Beaver dam impounding this reach */
  hasDam: boolean;
  /** Fauna ids currently present on this tile */
  fauna: string[];
  /** Consecutive days each fauna id has been present */
  streaks: Record<string, number>;
}

export type FloraForm = 'tree' | 'stalk' | 'blade' | 'tuft' | 'shrub';

export interface FloraEffects {
  shadeSunlight?: number;
  streamCoolingC?: number;
  nitrogenPerDay?: number;
  turbidityFilter?: number;
}

/** Researched traits of a native forest tree (see src/data/trees.json). */
export interface TreeTraits {
  type: 'conifer' | 'broadleaf';
  evergreen: boolean;
  /** Days from seedling to full ecological effect. */
  matureDays: number;
  /** pH the litter drifts its soil toward, and how fast per mature day. */
  litterPh: number;
  litterRate: number;
  shadeTolerance: string;
  matureHeightM: number;
  maxAgeYears: number;
  growthRate: string;
  siteText: string;
  indicates: string;
  succession: string;
  habit: string;
  leaf: string;
  bark: string;
  litterEffect: string;
  history: string;
  source: string[];
  verified: string[];
}

export interface FloraSpecies {
  id: string;
  name: string;
  latin: string;
  form: FloraForm;
  /** Present for native forest trees. */
  tree?: TreeTraits;
  terrains: TerrainType[];
  ph: [number, number];
  moisture: [number, number];
  sunlight: [number, number];
  bloomDays: number;
  cover: number;
  /** Purchase price in campaign funds. */
  cost: number;
  effects: FloraEffects;
  description: string;
}

export interface WaterRule {
  type: 'water';
  minDO?: number;
  maxDO?: number;
  maxTurbidity?: number;
  minTempC?: number;
  maxTempC?: number;
}

export interface EmergenceRule {
  type: 'emergence';
  from: string;
  minDays: number;
}

export interface HostRule {
  type: 'host';
  hostPlant: string;
  maxWatershedTurbidity?: number;
}

export type FaunaRule = WaterRule | EmergenceRule | HostRule;

export interface FaunaSpecies {
  id: string;
  name: string;
  latin: string;
  group: 'aquatic' | 'water' | 'air';
  tolerance: 'tolerant' | 'facultative' | 'sensitive';
  rule: FaunaRule;
  emergeMessage: string;
  departMessage: string;
  description: string;
}

export interface Amendment {
  id: string;
  name: string;
  phDelta: number;
  organicDelta: number;
  moistureDelta: number;
  cost: number;
  description: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

export type LogKind = 'spawn' | 'despawn' | 'action' | 'warning' | 'info' | 'event' | 'goal';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SimFlags {
  seasons: boolean;
  disturbances: boolean;
  objectives: boolean;
  /** Limited field-crew actions per day. */
  crew: boolean;
  /** Plants' shade and filtering scale with age. */
  maturity: boolean;
  /** Interventions cost funds; income comes from grants, indicator stipends and rewards. */
  economy: boolean;
}

export interface EconomyConfig {
  startingFunds: number;
  dailyGrant: number;
  stipendPerSpecies: Record<'tolerant' | 'facultative' | 'sensitive', number>;
  firstSightingBonus: Record<'tolerant' | 'facultative' | 'sensitive', number>;
  objectiveReward: number;
  costs: { riffle: number; clearInvasive: number; removeDam: number };
}

export type GameMode = 'lab' | 'sandbox' | 'campaign' | 'expedition' | 'naturalist';
export type GameStatus = 'playing' | 'won' | 'lost';

export interface WeatherState {
  stormDays: number;
  heatDays: number;
}

export type ObjectiveCondition =
  | { type: 'meanTempMax'; value: number }
  | { type: 'meanTurbidityMax'; value: number }
  | { type: 'faunaPresent'; id: string }
  | { type: 'faunaTilesMin'; id: string; value: number }
  | { type: 'healthMin'; value: number };

export interface ObjectiveDef {
  id: string;
  title: string;
  description: string;
  deadline: number;
  final?: boolean;
  /** Conditions must hold for this many consecutive days. */
  sustainDays?: number;
  conditions: ObjectiveCondition[];
}

export interface ObjectiveState {
  id: string;
  status: 'active' | 'complete' | 'failed';
  day?: number;
  streak?: number;
}

export type ChangeKind = 'action' | 'day' | 'restore';

export interface LogEntry {
  day: number;
  kind: LogKind;
  message: string;
}

export interface HealthSummary {
  /** 0 – 100 */
  score: number;
  grade: string;
  /** Today's readings. */
  meanTempC: number;
  meanDO: number;
  /** What the hottest weeks of summer would make of it; see WaterState. */
  summerTempC: number;
  summerDO: number;
  meanTurbidity: number;
  speciesPresent: number;
  /** fauna id -> number of tiles where present */
  faunaCounts: Record<string, number>;
}
