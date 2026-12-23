/**
 * Where each piece of landscape evidence lies. The layout is authored, not scattered: every place tells one
 * story, and its clues must be findable, agree with each other and face the way the event really left them.
 */
import { DAM_Z, type Land, type PlaceId } from './Land';
import type { Clearing } from './ForestPlan';
import { rnd } from './noise';
import type { EvidenceId } from './types';

export interface PlacedEvidence {
  id: EvidenceId;
  place: PlaceId;
  x: number;
  z: number;
  /**
   * Rotation about y. It aims the piece's long axis (+x): the way a tree fell, the way a wall runs, the way
   * wind or ice was going. Pieces ruled by slope (fire scars, tracks, talus) turn themselves instead.
   */
  yaw: number;
  seed: number;
  /** Radius (m) kept free of forest trees. */
  clear: number;
}

/** Ground each piece needs to itself. */
const CLEAR: Partial<Record<EvidenceId, number>> = {
  stone_wall_large: 3, stone_wall_small: 3, cellar_hole: 9, dooryard_lilac: 5, old_apple: 7, wolf_tree: 15, pasture_juniper: 3.5,
  weeviled_pine: 5, smooth_forest_floor: 5, even_aged_canopy: 9, pillow_and_cradle: 5, aligned_deadfalls: 8, snapped_trunk: 4,
  coppiced_trunks: 5, skid_scars: 5, logging_road: 7, sugarhouse_ruin: 8, charcoal_soil: 3, nurse_log: 5, stilt_rooted_birch: 4,
  glacial_erratic: 9, glacial_striations: 5, talus_slope: 10, ice_storm_crown: 6, deer_browse_line: 6, moose_browse: 3,
};

/** Living things that are part of a piece, and can be looked at on it. */
export const GROWS_ON: Partial<Record<EvidenceId, string>> = { glacial_erratic: 'rock_tripe' };

/** Rotation that points a piece's long axis along a compass bearing (degrees clockwise from north, −z). */
export const bearingToYaw = (degrees: number): number => Math.PI / 2 - (degrees * Math.PI) / 180;

/** Fall of the hurricane's trees, lean of the summit's flagged spruces, and travel of the ice. */
const NORTHWEST = 315;
const SOUTHEAST = 135;
const ICE_FLOW = 155;

export function planEvidence(land: Land, axisX: (z: number) => number): PlacedEvidence[] {
  const out: PlacedEvidence[] = [];
  const add = (place: PlaceId, id: EvidenceId, x: number, z: number, bearing = (rnd(x * 3.1 + z) * 360) | 0) => {
    out.push({ id, place, x, z, yaw: bearingToYaw(bearing), seed: 1 + Math.floor(rnd(out.length * 7.7 + x) * 9999), clear: CLEAR[id] ?? 2.5 });
  };
  /** A run of wall segments (12 m each) between two points, with the odd gap where it has fallen. */
  const wall = (place: PlaceId, id: EvidenceId, x0: number, z0: number, x1: number, z1: number) => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(length / 11.5));
    const bearing = (Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI;
    for (let i = 0; i < n; i++) {
      if (n > 4 && rnd(x0 + z0 * 2 + i * 9.1) < 0.12) continue;
      const t = (i + 0.5) / n;
      add(place, id, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, bearing);
    }
  };
  const at = (id: PlaceId) => land.place(id);

  // The reach: cut within the last few years. Firm stumps line both banks and a haul road leaves east.
  for (let i = 0; i < 9; i++) {
    const z = -56 + i * 14;
    add('reach', 'cut_stump', axisX(z) + (i % 2 ? 7.5 : -7.5) + (rnd(i) - 0.5) * 3, z);
  }
  add('reach', 'logging_road', axisX(26) + 34, 26, 80);
  add('reach', 'logging_road', axisX(24) + 48, 23, 80);

  // The old farm: house, dooryard and ploughed field inside small-stone walls; pasture wall beyond.
  const f = at('farm');
  add('farm', 'cellar_hole', f.x - 14, f.z - 26, 90);
  add('farm', 'dooryard_lilac', f.x - 5, f.z - 19);
  add('farm', 'old_apple', f.x - 30, f.z - 12);
  add('farm', 'old_apple', f.x - 38, f.z - 24);
  wall('farm', 'stone_wall_small', f.x - 10, f.z - 8, f.x + 50, f.z - 8);
  wall('farm', 'stone_wall_small', f.x + 50, f.z - 8, f.x + 50, f.z + 42);
  wall('farm', 'stone_wall_small', f.x + 50, f.z + 42, f.x - 10, f.z + 42);
  wall('farm', 'stone_wall_small', f.x - 10, f.z + 42, f.x - 10, f.z + 4);
  add('farm', 'smooth_forest_floor', f.x + 14, f.z + 12);
  add('farm', 'smooth_forest_floor', f.x + 34, f.z + 26);
  wall('farm', 'stone_wall_large', f.x - 62, f.z + 50, f.x - 62, f.z - 40);
  add('farm', 'pasture_juniper', f.x - 50, f.z + 26);
  add('farm', 'deer_browse_line', f.x + 58, f.z - 38);

  // Sheep pasture gone to pine, with the stone the ice left in the middle of it.
  const e = at('erratic');
  add('erratic', 'glacial_erratic', e.x, e.z);
  add('erratic', 'glacial_striations', e.x + 14, e.z + 11, ICE_FLOW);
  add('erratic', 'wolf_tree', e.x - 26, e.z - 16);
  wall('erratic', 'stone_wall_large', e.x - 38, e.z + 24, e.x + 36, e.z + 30);
  add('erratic', 'barbed_wire_tree', e.x - 14, e.z + 20, 94);
  add('erratic', 'barbed_wire_tree', e.x + 24, e.z + 23, 94);
  for (const [dx, dz] of [[-10, -26], [12, -20], [-32, 6], [26, -6]]) add('erratic', 'pasture_juniper', e.x + dx, e.z + dz);
  for (const [dx, dz] of [[20, -30], [-20, 10], [34, 12]]) add('erratic', 'weeviled_pine', e.x + dx, e.z + dz);

  // The sugarbush: one haul road, scars facing it from both sides, sprouting stumps all around.
  const s = at('sugarbush');
  // The road runs straight down the hill, as hauling with gravity does.
  let rx = s.x + 30;
  let rz = s.z - 8;
  for (let i = 0; i < 9; i++) {
    add('sugarbush', i === 2 || i === 4 || i === 7 ? 'skid_scars' : 'logging_road', rx, rz);
    const e = 4;
    const gx = land.height(rx + e, rz) - land.height(rx - e, rz);
    const gz = land.height(rx, rz + e) - land.height(rx, rz - e);
    const g = Math.hypot(gx, gz) || 1;
    rx -= (gx / g) * 8.5;
    rz -= (gz / g) * 8.5;
  }
  for (const [dx, dz] of [[-22, -22], [4, -26], [28, -18], [-30, 16], [-4, 22], [20, 28]]) add('sugarbush', 'coppiced_trunks', s.x + dx, s.z + dz);
  for (const [dx, dz] of [[-12, -14], [14, -13], [-16, 13], [9, 18], [36, 4]]) add('sugarbush', 'decayed_stump', s.x + dx, s.z + dz);
  add('sugarbush', 'sugarhouse_ruin', s.x + 34, s.z + 24);
  add('sugarbush', 'bear_claw_marks', s.x - 38, s.z - 8);
  add('sugarbush', 'bear_claw_marks', s.x + 14, s.z - 36);
  for (const [dx, dz] of [[-34, -2], [-40, 6], [10, -42]]) add('sugarbush', 'beech_bark_disease', s.x + dx, s.z + dz);

  // The hurricane slope: everything points northwest.
  const b = at('blowdown');
  for (const [dx, dz] of [[-6, 8], [18, -14], [-24, -20], [26, 22]]) add('blowdown', 'pillow_and_cradle', b.x + dx, b.z + dz, NORTHWEST);
  for (const [dx, dz] of [[8, 0], [-18, 22]]) add('blowdown', 'aligned_deadfalls', b.x + dx, b.z + dz, NORTHWEST);
  for (const [dx, dz] of [[-30, 2], [12, 26], [34, -4]]) add('blowdown', 'snapped_trunk', b.x + dx, b.z + dz, NORTHWEST);
  add('blowdown', 'even_aged_canopy', b.x - 4, b.z - 30);

  // The burned ridge.
  const r = at('ridge');
  for (const [dx, dz] of [[-10, 6], [14, -12], [-26, -24], [30, 20], [-34, 28]]) add('ridge', 'fire_scar', r.x + dx, r.z + dz);
  add('ridge', 'charcoal_soil', r.x + 2, r.z + 16);
  add('ridge', 'charcoal_soil', r.x - 40, r.z + 6);
  for (const [dx, dz] of [[22, 2], [-18, 14], [6, -30]]) add('ridge', 'coppiced_trunks', r.x + dx, r.z + dz);

  // The ravine nobody could reach with a plough or an ox.
  const v = at('ravine');
  const side = (z: number, off: number) => axisX(z) + off;
  add('ravine', 'nurse_log', side(v.z + 10, 15), v.z + 10);
  add('ravine', 'nurse_log', side(v.z - 18, -17), v.z - 18);
  add('ravine', 'stilt_rooted_birch', side(v.z - 4, 12), v.z - 4);
  add('ravine', 'stilt_rooted_birch', side(v.z + 24, -14), v.z + 24);
  add('ravine', 'pillow_and_cradle', side(v.z + 2, -20), v.z + 2, 95);
  add('ravine', 'pillow_and_cradle', side(v.z - 26, 20), v.z - 26, 140);

  // Beaver pond: a dam right across the valley floor, drowned trees behind it.
  const p = at('beaver');
  for (let i = -2; i <= 2; i++) add('beaver', 'beaver_dam', axisX(DAM_Z) + i * 13, DAM_Z - 1 + Math.abs(i) * -1.2, 90);
  for (const [dx, dz] of [[-20, -6], [14, -16], [-6, 12], [24, 8]]) add('beaver', 'drowned_snags', p.x + dx, p.z + dz);
  for (const [dx, dz] of [[-46, 4], [-44, 14], [47, -4], [45, 16], [-36, -36], [34, -38], [50, 4]]) {
    // Step back from the middle of the pond to the first dry ground.
    let k = 1;
    while (k < 1.7 && land.waterAt(p.x + dx * k, p.z + dz * k) !== null) k += 0.04;
    add('beaver', 'beaver_stump', p.x + dx * (k + 0.04), p.z + dz * (k + 0.04));
  }

  // The ice-storm band.
  const w = at('spruce');
  for (const [dx, dz] of [[-12, 10], [16, -8], [-28, -18], [30, 22]]) add('spruce', 'ice_storm_crown', w.x + dx, w.z + dz);
  for (const [dx, dz] of [[4, 20], [-22, 26], [26, -28]]) add('spruce', 'snapped_trunk', w.x + dx, w.z + dz);
  for (const [dx, dz] of [[-4, -10], [12, 12], [-36, 6]]) add('spruce', 'moose_browse', w.x + dx, w.z + dz);

  const t = at('talus');
  for (const dz of [-20, 0, 20]) add('talus', 'talus_slope', t.x, t.z + dz);
  add('talus', 'glacial_striations', t.x + 27, t.z + 6, ICE_FLOW);
  add('talus', 'frost_crack', t.x - 16, t.z + 10);
  add('talus', 'frost_crack', t.x - 18, t.z - 14);

  // Flags stream southeast, away from the winter wind.
  const m = at('summit');
  for (let i = 0; i < 7; i++) {
    const a = 0.4 + i * 0.5;
    const d = 112 + rnd(i * 3) * 16;
    add('summit', 'flag_trees', m.x + Math.cos(a) * d, m.z + Math.sin(a) * d, SOUTHEAST);
  }
  add('summit', 'glacial_striations', m.x + 10, m.z + 6, ICE_FLOW);
  add('summit', 'glacial_striations', m.x - 34, m.z + 30, ICE_FLOW);
  return out;
}

/** Ground the forest must leave open around the evidence. */
export function evidenceClearings(plan: readonly PlacedEvidence[]): Clearing[] {
  return plan.map((e) => ({ x: e.x, z: e.z, radius: e.clear }));
}
