/**
 * Where each piece of landscape evidence lies. The layout is authored, not scattered: every place tells one
 * story, and its clues must be findable, agree with each other and face the way the event really left them.
 */
import { CELLAR, DAM_Z, type Land, type PlaceId } from './Land';
import type { Clearing } from './ForestPlan';
import { EVEN_STAND } from './EvenStand';
import { rnd } from './noise';
import type { EvidenceId } from './types';

export interface PlacedEvidence {
  id: EvidenceId;
  place: PlaceId;
  x: number;
  z: number;
  /**
   * Rotation about y. It aims the piece's long axis (+x): the way a tree fell, the way a wall runs, the way
   * wind or ice was going, the way a road runs. Pieces ruled by slope (fire scars, talus) turn themselves instead.
   */
  yaw: number;
  seed: number;
  /** Radius (m) kept free of forest trees. */
  clear: number;
}

/** Ground each piece needs to itself. */
const CLEAR: Partial<Record<EvidenceId, number>> = {
  stone_wall_large: 3, stone_wall_small: 3, cellar_hole: 9, dooryard_lilac: 5, old_apple: 7, wolf_tree: 15, pasture_juniper: 3.5,
  weeviled_pine: 5, smooth_forest_floor: 2.6, even_aged_canopy: 4, pillow_and_cradle: 5, aligned_deadfalls: 8, snapped_trunk: 4,
  coppiced_trunks: 5, skid_scars: 5, logging_road: 7, sugarhouse_ruin: 8, charcoal_soil: 3, nurse_log: 5, stilt_rooted_birch: 4,
  glacial_erratic: 9, glacial_striations: 5, talus_slope: 8, ice_storm_crown: 9.5, deer_browse_line: 6, moose_browse: 5, fire_scar: 3.5, decayed_stump: 3,
};

/** How far around a piece no fern, shrub or tall flower may hide it (m), and how tall (cm) one may still grow there. */
const OPEN: Partial<Record<EvidenceId, [radius: number, tallest: number]>> = {
  moose_browse: [7, 40], ice_storm_crown: [8, 60], decayed_stump: [3, 25], fire_scar: [4, 45], frost_crack: [4, 60], skid_scars: [4.5, 45], charcoal_soil: [4, 30],
  cellar_hole: [6.5, 45], smooth_forest_floor: [6, 25], cut_stump: [2, 40], pillow_and_cradle: [3.5, 35], beaver_dam: [8, 60], beaver_stump: [2.2, 35], logging_road: [4, 40],
  glacial_striations: [4, 25], talus_slope: [7, 45], nurse_log: [3.5, 40], stilt_rooted_birch: [2.5, 35], bear_claw_marks: [4, 60], dooryard_lilac: [4, 60],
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
  let placed = 0;
  const add = (place: PlaceId, id: EvidenceId, x: number, z: number, bearing = (rnd(x * 3.1 + z) * 360) | 0) => {
    out.push({ id, place, x, z, yaw: bearingToYaw(bearing), seed: 1 + Math.floor(rnd(placed++ * 7.7 + x) * 9999), clear: CLEAR[id] ?? 2.5 });
  };
  /** Adds to a place without changing the shape of anything laid out after it. */
  const more: typeof add = (...piece) => {
    const before = placed;
    add(...piece);
    placed = before;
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
  // One pair of ruts, straight from the bank to the trees.
  for (let i = 0; i < 7; i++) {
    const [x, z] = [axisX(26) + 13 + i * 8.6, 28 - i * 1.7];
    (i < 2 ? add : more)('reach', 'logging_road', x, z, 79);
  }

  // The old farm: house, dooryard and ploughed field inside small-stone walls; pasture wall beyond.
  const f = at('farm');
  add('farm', 'cellar_hole', CELLAR.x, CELLAR.z, 90);
  add('farm', 'dooryard_lilac', f.x - 5, f.z - 19);
  add('farm', 'old_apple', f.x - 30, f.z - 12);
  add('farm', 'old_apple', f.x - 38, f.z - 24);
  wall('farm', 'stone_wall_small', f.x - 10, f.z - 8, f.x + 50, f.z - 8);
  wall('farm', 'stone_wall_small', f.x + 50, f.z - 8, f.x + 50, f.z + 42);
  wall('farm', 'stone_wall_small', f.x + 50, f.z + 42, f.x - 10, f.z + 42);
  wall('farm', 'stone_wall_small', f.x - 10, f.z + 42, f.x - 10, f.z + 4);
  // Under the pines that have crept in over the east wall: level here, all humps and hollows just across it.
  add('farm', 'smooth_forest_floor', f.x + 42, f.z + 11);
  add('farm', 'smooth_forest_floor', f.x + 41, f.z + 30);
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
  const road: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    road.push([rx, rz]);
    const e = 4;
    const gx = land.height(rx + e, rz) - land.height(rx - e, rz);
    const gz = land.height(rx, rz + e) - land.height(rx, rz - e);
    const g = Math.hypot(gx, gz) || 1;
    rx -= (gx / g) * 8.5;
    rz -= (gz / g) * 8.5;
  }
  for (let i = 0; i < 9; i++) {
    const [[x0, z0], [x1, z1]] = [road[Math.max(0, i - 1)], road[i + 1]];
    add('sugarbush', i === 2 || i === 4 || i === 7 ? 'skid_scars' : 'logging_road', road[i][0], road[i][1], (Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI);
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
  add('blowdown', 'even_aged_canopy', b.x + EVEN_STAND.dx, b.z + EVEN_STAND.dz);

  // The burned ridge.
  const r = at('ridge');
  for (const [dx, dz] of [[-10, 6], [14, -12], [-26, -24], [30, 20], [-34, 28]]) add('ridge', 'fire_scar', r.x + dx, r.z + dz);
  // Bare faces of old root pits, open to the way up from the maples and to the crest.
  add('ridge', 'charcoal_soil', r.x + 2, r.z + 16, 225);
  add('ridge', 'charcoal_soil', r.x - 40, r.z + 6, 45);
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
  for (let i = -2; i <= 2; i++) {
    const crest = (x: number) => DAM_Z - land.damAt(x, DAM_Z).below;
    const x = axisX(DAM_Z) + i * 13;
    add('beaver', 'beaver_dam', x, crest(x), 90 + (Math.atan2(crest(x + 6) - crest(x - 6), 12) * 180) / Math.PI);
  }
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
  // One long apron, its back against the foot of the cliff.
  for (const dz of [-17, -8.5, 0, 8.5, 17]) {
    let x = t.x;
    while (x < t.x + 20 && land.height(x + 1.5, t.z + dz) - land.height(x, t.z + dz) < 1.4) x += 0.5;
    (Math.abs(dz) === 8.5 ? more : add)('talus', 'talus_slope', x - 3.2, t.z + dz, 180);
  }
  // Ice went by at the bottom of the wall as well as over it; here a walker can reach what it left.
  add('talus', 'glacial_striations', t.x - 9, t.z - 1, ICE_FLOW);
  // Bark in the winter sun warms and chills the most, so the seams face south: a little west of it, and a little east.
  add('talus', 'frost_crack', t.x - 16, t.z + 10, 125);
  add('talus', 'frost_crack', t.x - 18, t.z - 14, 65);

  // Flags stream southeast, away from the winter wind.
  const m = at('summit');
  for (let i = 0; i < 7; i++) {
    const a = 0.4 + i * 0.5;
    const d = 112 + rnd(i * 3) * 16;
    add('summit', 'flag_trees', m.x + Math.cos(a) * d, m.z + Math.sin(a) * d, SOUTHEAST);
  }
  // And a few islands of spruce that hold on well above the rest, seen side-on from the top.
  for (const [bearing, d] of [[42, 46], [58, 62], [222, 50], [236, 68]]) {
    const a = (bearing * Math.PI) / 180;
    more('summit', 'flag_trees', m.x + Math.sin(a) * d, m.z - Math.cos(a) * d, SOUTHEAST);
  }
  add('summit', 'glacial_striations', m.x + 10, m.z + 6, ICE_FLOW);
  add('summit', 'glacial_striations', m.x - 34, m.z + 30, ICE_FLOW);
  return out;
}

/** Ground where only low plants may stand, so that nothing hides a piece: circles, and the tallest growth (cm) allowed in each. */
export function evidenceOpenings(plan: readonly PlacedEvidence[]): Array<Clearing & { tallest: number }> {
  return plan.flatMap((e) => {
    const o = OPEN[e.id];
    if (!o) return [];
    const own = { x: e.x, z: e.z, radius: o[0], tallest: o[1] };
    // The level field says nothing without the rough ground over the wall, so that must show too.
    return e.id === 'smooth_forest_floor' ? [own, { x: e.x + 18, z: e.z, radius: 11, tallest: 40 }] : [own];
  });
}

/** Ground the forest must leave open around the evidence. */
export function evidenceClearings(plan: readonly PlacedEvidence[]): Clearing[] {
  return plan.map((e) => ({ x: e.x, z: e.z, radius: e.clear }));
}
