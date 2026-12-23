/**
 * What the stand simulation knows about each tree species. The numbers are rounded from the standard
 * sources rather than fitted to plot data:
 *  [SNA]   Burns & Honkala 1990, Silvics of North America, USDA Agriculture Handbook 654
 *  [FEIS]  USDA Fire Effects Information System species reviews (also cited in data/trees.json)
 *  [JAB]   Botkin, Janak & Wallis 1972, J. Ecology 60: the JABOWA growth model at Hubbard Brook, NH
 *  [SOR]   Pacala et al. 1996, Ecological Monographs 66: SORTIE height, light, mortality and dispersal
 *  [CAN]   Canham et al. 1994, Can. J. Forest Research 24: light under the crowns of nine northern species
 *  [DG]    Del Tredici 2001, Botanical Review 67: sprouting in temperate trees
 * Chestnut and elm are healthy here by design: no blight, no Dutch elm disease.
 */

export interface StandSpecies {
  id: string;
  /** Height (m) that PlannedTree.scale = 1 stands for (form.height in trees.json, else flora.json). */
  matureHeight: number;
  /** Greatest height (m) and trunk diameter (cm) on a good site here. */
  maxHeight: number;
  maxDbh: number;
  /** Height gained per cm of trunk at first, as the rate in H = Hmax (1 − e^(−bD)) [SOR]. */
  heightRate: number;
  /** Best diameter growth (cm a year) in full light on a good site [SNA]. */
  growth: number;
  /** 0 needs full sun … 1 lives for decades in deep shade [SNA, JAB]. */
  tolerance: number;
  maxAge: number;
  /** Crown radius (m) = base + slope · dbh, and crown depth as a share of height [SOR]. */
  crown: [base: number, slope: number, depth: number];
  /** Leaf area (m²/m²) held over the ground a crown covers [CAN]. */
  leafArea: number;
  /** Mean seed travel (m): most seed, and the wind- or jay-carried share that goes further [SOR, SNA]. */
  dispersal: [near: number, far: number, farShare: number];
  /** Seed crop per unit basal area, and seed always arriving from beyond the valley. */
  seed: number;
  seedRain: number;
  /** Establishment on leaf litter, on bare or burned soil, and in old pasture sod [SNA]. */
  seedbed: [litter: number, bare: number, sod: number];
  /** Chance that a cut or burned young tree sprouts from its stump, and the dbh (cm) where that halves [DG]. */
  sprout: [chance: number, halfDbh: number];
  /** Trunk diameter (cm) at which half survive a surface fire (bark thickness) [FEIS]. */
  fireDbh: number;
  /** Relative chance of being thrown or snapped by wind, and of losing its top to ice. */
  wind: number;
  ice: number;
  /** Half-life (years) of a standing dead tree, and years until its log has sunk into the ground. */
  snagYears: number;
  logYears: number;
}

/** The order is the species index in the forest file: append, never reorder. */
export const STAND_SPECIES: readonly StandSpecies[] = [
  { id: 'sugar_maple', matureHeight: 28, maxHeight: 31, maxDbh: 90, heightRate: 0.052, growth: 0.42, tolerance: 0.9, maxAge: 400, crown: [0.7, 0.108, 0.55], leafArea: 4.6, dispersal: [15, 70, 0.12], seed: 1.2, seedRain: 0.05, seedbed: [1, 0.8, 0.05], sprout: [0.8, 38], fireDbh: 48, wind: 0.8, ice: 0.8, snagYears: 9, logYears: 45 },
  { id: 'american_beech', matureHeight: 22, maxHeight: 28, maxDbh: 75, heightRate: 0.058, growth: 0.42, tolerance: 1, maxAge: 320, crown: [0.9, 0.11, 0.62], leafArea: 5, dispersal: [9, 90, 0.15], seed: 1.2, seedRain: 0.03, seedbed: [1, 0.6, 0.03], sprout: [0.35, 18], fireDbh: 60, wind: 0.9, ice: 1.1, snagYears: 7, logYears: 40 },
  { id: 'yellow_birch', matureHeight: 21, maxHeight: 27, maxDbh: 85, heightRate: 0.055, growth: 0.47, tolerance: 0.62, maxAge: 330, crown: [0.8, 0.105, 0.5], leafArea: 3.6, dispersal: [30, 140, 0.3], seed: 1.3, seedRain: 0.08, seedbed: [0.5, 1.5, 0.08], sprout: [0.4, 14], fireDbh: 52, wind: 0.8, ice: 1, snagYears: 9, logYears: 40 },
  { id: 'paper_birch', matureHeight: 20, maxHeight: 23, maxDbh: 50, heightRate: 0.075, growth: 0.56, tolerance: 0.1, maxAge: 150, crown: [0.6, 0.095, 0.42], leafArea: 2.6, dispersal: [40, 220, 0.4], seed: 1.5, seedRain: 0.25, seedbed: [0.15, 1.9, 0.35], sprout: [0.55, 18], fireDbh: 45, wind: 0.8, ice: 1.4, snagYears: 6, logYears: 25 },
  { id: 'northern_red_oak', matureHeight: 25, maxHeight: 28, maxDbh: 95, heightRate: 0.05, growth: 0.54, tolerance: 0.48, maxAge: 300, crown: [0.7, 0.112, 0.5], leafArea: 3.6, dispersal: [14, 130, 0.15], seed: 0.7, seedRain: 0.05, seedbed: [0.8, 0.9, 0.06], sprout: [0.9, 42], fireDbh: 27, wind: 0.9, ice: 0.9, snagYears: 11, logYears: 60 },
  { id: 'white_oak', matureHeight: 21, maxHeight: 24, maxDbh: 95, heightRate: 0.048, growth: 0.42, tolerance: 0.5, maxAge: 500, crown: [0.8, 0.115, 0.5], leafArea: 3.8, dispersal: [12, 110, 0.12], seed: 0.6, seedRain: 0.02, seedbed: [0.8, 0.9, 0.06], sprout: [0.8, 30], fireDbh: 21, wind: 0.5, ice: 0.7, snagYears: 16, logYears: 80 },
  { id: 'american_chestnut', matureHeight: 30, maxHeight: 31, maxDbh: 110, heightRate: 0.05, growth: 0.56, tolerance: 0.5, maxAge: 260, crown: [0.8, 0.108, 0.52], leafArea: 3.9, dispersal: [12, 110, 0.12], seed: 0.6, seedRain: 0.03, seedbed: [0.8, 0.9, 0.05], sprout: [0.97, 70], fireDbh: 33, wind: 0.8, ice: 0.9, snagYears: 30, logYears: 140 },
  { id: 'american_elm', matureHeight: 26, maxHeight: 30, maxDbh: 105, heightRate: 0.05, growth: 0.52, tolerance: 0.5, maxAge: 280, crown: [0.8, 0.112, 0.5], leafArea: 3.6, dispersal: [40, 180, 0.3], seed: 1, seedRain: 0.05, seedbed: [0.4, 1.2, 0.1], sprout: [0.6, 25], fireDbh: 50, wind: 0.8, ice: 1, snagYears: 8, logYears: 35 },
  { id: 'eastern_hemlock', matureHeight: 22, maxHeight: 27, maxDbh: 105, heightRate: 0.042, growth: 0.4, tolerance: 1, maxAge: 700, crown: [0.9, 0.088, 0.75], leafArea: 4.3, dispersal: [18, 80, 0.2], seed: 1.1, seedRain: 0.03, seedbed: [0.45, 1, 0.03], sprout: [0, 1], fireDbh: 65, wind: 1.1, ice: 0.6, snagYears: 18, logYears: 130 },
  { id: 'eastern_white_pine', matureHeight: 30, maxHeight: 36, maxDbh: 110, heightRate: 0.042, growth: 0.62, tolerance: 0.35, maxAge: 380, crown: [0.6, 0.074, 0.45], leafArea: 3.2, dispersal: [40, 200, 0.35], seed: 1.1, seedRain: 0.1, seedbed: [0.22, 1.4, 0.6], sprout: [0, 1], fireDbh: 40, wind: 2.2, ice: 1, snagYears: 16, logYears: 95 },
  { id: 'red_spruce', matureHeight: 20, maxHeight: 25, maxDbh: 65, heightRate: 0.05, growth: 0.36, tolerance: 0.88, maxAge: 380, crown: [0.55, 0.066, 0.65], leafArea: 4.8, dispersal: [22, 90, 0.25], seed: 1, seedRain: 0.05, seedbed: [0.65, 0.9, 0.2], sprout: [0, 1], fireDbh: 70, wind: 1.2, ice: 0.75, snagYears: 17, logYears: 85 },
  { id: 'balsam_fir', matureHeight: 17, maxHeight: 20, maxDbh: 42, heightRate: 0.062, growth: 0.46, tolerance: 0.88, maxAge: 160, crown: [0.5, 0.066, 0.65], leafArea: 4.8, dispersal: [22, 80, 0.2], seed: 1.3, seedRain: 0.05, seedbed: [0.9, 0.9, 0.12], sprout: [0, 1], fireDbh: 80, wind: 1.5, ice: 1, snagYears: 8, logYears: 45 },
  { id: 'black_spruce', matureHeight: 11, maxHeight: 15, maxDbh: 32, heightRate: 0.075, growth: 0.28, tolerance: 0.75, maxAge: 250, crown: [0.4, 0.058, 0.7], leafArea: 3.4, dispersal: [18, 70, 0.2], seed: 1, seedRain: 0.04, seedbed: [0.8, 0.9, 0.1], sprout: [0, 1], fireDbh: 80, wind: 0.8, ice: 0.5, snagYears: 16, logYears: 80 },
  { id: 'tamarack', matureHeight: 15, maxHeight: 20, maxDbh: 50, heightRate: 0.062, growth: 0.42, tolerance: 0.05, maxAge: 220, crown: [0.5, 0.07, 0.6], leafArea: 1.8, dispersal: [22, 80, 0.2], seed: 1, seedRain: 0.05, seedbed: [0.5, 1.1, 0.1], sprout: [0, 1], fireDbh: 60, wind: 0.9, ice: 0.7, snagYears: 14, logYears: 70 },
  { id: 'silver_maple', matureHeight: 24, maxHeight: 28, maxDbh: 105, heightRate: 0.055, growth: 0.62, tolerance: 0.4, maxAge: 160, crown: [0.8, 0.118, 0.55], leafArea: 3.5, dispersal: [35, 160, 0.3], seed: 1.1, seedRain: 0.08, seedbed: [0.4, 1.4, 0.08], sprout: [0.85, 32], fireDbh: 60, wind: 1.2, ice: 1.5, snagYears: 6, logYears: 25 },
];

export const SPECIES_INDEX: Readonly<Record<string, number>> = Object.fromEntries(STAND_SPECIES.map((s, i) => [s.id, i]));
