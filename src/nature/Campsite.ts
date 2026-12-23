/**
 * Where a light camp may stand, and what waking there is like. The rules are Leave No Trace practice and
 * northern New England backcountry custom (sources in data/camp.json). Pure functions, shared by the
 * preview, the save file and tests.
 */
import campData from '../data/camp.json';
import type { Season } from '../sim/Types';
import { WORLD_HALF, type Land, type WaterBody } from './Land';
import { clamp01, smoothstep } from './noise';
import type { HabitatId } from './types';

/** 200 feet: the distance to keep from water and trails. */
export const SETBACK_M = 61;
/** Steepest ground (degrees) worth sleeping on. */
export const MAX_SLOPE_DEG = 8;
/** Distance (m) from the field station within which there is no point in pitching a tent. */
export const STATION_RANGE = 45;
/** Ground (m) the tent and kitchen need free of trunks and stones. */
const FOOTPRINT = 2.1;
/** How far (m) a dead top can reach when it falls. */
const DEADFALL_M = 20;

export type SiteReasonId = keyof typeof campData.site;

export interface SiteReason {
  id: SiteReasonId;
  /** Whether it rules the spot out, or only makes for a poorer night. */
  forbids: boolean;
  text: string;
}

export interface SiteReport {
  ok: boolean;
  /** What is wrong with the spot, worst first. */
  reasons: SiteReason[];
  /** How good a night it promises, 0 – 1. */
  quality: number;
  /** What is good about it, and how to camp there well. */
  tips: string[];
}

/** A trunk (with its size relative to a mature tree) or a boulder or log (with its radius). */
export interface NearObstacle {
  x: number;
  z: number;
  scale?: number;
  radius?: number;
}

export interface NearEvidence {
  id: string;
  x: number;
  z: number;
  yaw?: number;
  /** Radius (m) of ground it occupies. */
  clear?: number;
}

export interface SiteConditions {
  season: Season;
  heat?: boolean;
  storm?: boolean;
  /** 0 – 1. */
  snow?: number;
  /** The permanent camp. */
  station?: { x: number; z: number };
}

/** Standing dead or broken trees among the evidence. */
const DEADWOOD = new Set(['snapped_trunk', 'drowned_snags', 'ice_storm_crown', 'beech_bark_disease']);
const TRAIL = new Set(['logging_road', 'skid_scars']);
/** Half-length (m) of pieces that run along their x axis. */
const LONG: Record<string, number> = { stone_wall_large: 6, stone_wall_small: 6, beaver_dam: 6.5, logging_road: 4, skid_scars: 4 };

/** How well the ground takes a tent, 0 – 1. */
const DURABLE: Record<HabitatId, number> = {
  stream: 0, alder_bank: 0.4, meadow: 0.85, old_field: 0.95, hardwood: 1, rich_cove: 0.8, hemlock_ravine: 0.95, oak_ridge: 1,
  spruce_fir: 0.85, krummholz: 0.1, alpine: 0.05, bog: 0, beaver_pond: 0.3, vernal_pool: 0.3,
};

const shores = new WeakMap<WaterBody, Array<[number, number]>>();

/** Points around a pond's high-water shoreline, found once by walking out from its middle. */
function shoreline(land: Land, w: WaterBody): Array<[number, number]> {
  let pts = shores.get(w);
  if (!pts) {
    pts = Array.from({ length: 64 }, (_, i): [number, number] => {
      const dx = Math.cos((i / 64) * Math.PI * 2);
      const dz = Math.sin((i / 64) * Math.PI * 2);
      const limit = Math.max(w.rx, w.rz) * 1.35;
      let r = Math.min(w.rx, w.rz) * 0.5;
      while (r < limit && land.height(w.x + dx * r, w.z + dz * r) < w.level) r += 0.5;
      return [w.x + dx * r, w.z + dz * r];
    });
    shores.set(w, pts);
  }
  return pts;
}

/** Metres to the nearest stream bank or pond, wet or (for the vernal pool) dry. */
export function waterDistance(land: Land, x: number, z: number, streamDistance: number): number {
  let best = Math.max(0, streamDistance - 2.6);
  for (const w of land.waters) {
    if (Math.hypot(x - w.x, z - w.z) - Math.max(w.rx, w.rz) * 1.35 > best) continue;
    if (Math.hypot((x - w.x) / w.rx, (z - w.z) / w.rz) < 0.75) return 0;
    for (const [sx, sz] of shoreline(land, w)) best = Math.min(best, Math.hypot(x - sx, z - sz));
  }
  return best;
}

/** Tilt of the ground under a tent (degrees), ignoring bumps a sleeping pad would hide. */
export function slopeDegrees(land: Land, x: number, z: number): number {
  let gx = 0;
  let gz = 0;
  for (const [e, o] of [[1.4, 0.9], [2.4, -0.9]]) {
    gx += (land.height(x + e, z + o) - land.height(x - e, z + o)) / (4 * e);
    gz += (land.height(x + o, z + e) - land.height(x + o, z - e)) / (4 * e);
  }
  return (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
}

/** How far (m) a spot lies below the ground around it. Negative on knolls and crests, 0 on an even slope. */
export function hollowDepth(land: Land, x: number, z: number, radius: number): number {
  let ring = 0;
  for (let i = 0; i < 12; i++) ring += land.height(x + Math.cos((i / 6) * Math.PI) * radius, z + Math.sin((i / 6) * Math.PI) * radius);
  let mid = land.height(x, z);
  for (let i = 0; i < 4; i++) mid += land.height(x + Math.cos((i / 2) * Math.PI) * 1.5, z + Math.sin((i / 2) * Math.PI) * 1.5);
  return ring / 12 - mid / 5;
}

function evidenceGap(e: NearEvidence, x: number, z: number): number {
  const half = LONG[e.id] ?? 0;
  const c = Math.cos(e.yaw ?? 0);
  const s = Math.sin(e.yaw ?? 0);
  const along = Math.max(-half, Math.min(half, (x - e.x) * c - (z - e.z) * s));
  const body = half ? 1 : Math.max(1, (e.clear ?? 2.5) * 0.6);
  return Math.hypot(x - e.x - along * c, z - e.z + along * s) - body;
}

/**
 * Judges a spot for the light camp.
 *
 * @param treesNear trunks, boulders and logs within about 25 m
 * @param evidenceNear landscape evidence within about 70 m
 * @param streamDistance metres to the stream centreline
 */
export function siteReport(
  land: Land,
  x: number,
  z: number,
  treesNear: readonly NearObstacle[],
  evidenceNear: readonly NearEvidence[],
  streamDistance: number,
  now: SiteConditions = { season: 'summer' },
): SiteReport {
  const reasons: SiteReason[] = [];
  const say = (id: SiteReasonId, forbids: boolean, m = 0) => reasons.push({ id, forbids, text: campData.site[id].replace('{m}', String(Math.floor(m))) });
  const habitat = land.habitatAt(x, z);
  const snow = now.snow ?? 0;

  const water = waterDistance(land, x, z, streamDistance);
  const slope = slopeDegrees(land, x, z);
  if (habitat === 'bog') say('bog', true);
  if (habitat === 'alpine' || habitat === 'krummholz') say('alpine', true);
  if (water < SETBACK_M && habitat !== 'bog') say('water', true, water);
  if (now.station && Math.hypot(x - now.station.x, z - now.station.z) < STATION_RANGE) say('station', true);
  if (slope > MAX_SLOPE_DEG) say('steep', true);
  if (evidenceNear.some((e) => evidenceGap(e, x, z) < 2.4)) say('evidence', true);
  if (treesNear.some((t) => Math.hypot(t.x - x, t.z - z) < FOOTPRINT + (t.radius ?? 0.3 * (t.scale ?? 1)))) say('room', true);

  let quality = snow > 0.6 ? 1 : DURABLE[habitat];
  const trees = treesNear.filter((t) => t.radius === undefined && (t.scale ?? 1) > 0.3 && Math.hypot(t.x - x, t.z - z) < 18).length;
  if (evidenceNear.some((e) => DEADWOOD.has(e.id) && Math.hypot(e.x - x, e.z - z) < DEADFALL_M)) {
    quality *= 0.5;
    say('deadwood', false);
  }
  const hollow = Math.max(hollowDepth(land, x, z, 9), hollowDepth(land, x, z, 22) * 0.45);
  if (hollow > 0.55) {
    quality *= 0.65;
    say('hollow', false);
  }
  const crest = -hollowDepth(land, x, z, 40);
  if (trees < 3 || (crest > 4 && trees < 6)) {
    quality *= 0.8;
    say('wind', false);
  }
  if (slope > 4.5 && slope <= MAX_SLOPE_DEG) {
    quality *= 1 - 0.3 * clamp01((slope - 4) / 4);
    say('slope', false);
  }
  if (evidenceNear.some((e) => TRAIL.has(e.id) && evidenceGap(e, x, z) < SETBACK_M)) {
    quality *= 0.8;
    say('trail', false);
  }
  if (habitat === 'rich_cove' && now.season === 'spring' && snow < 0.6) {
    quality *= 0.75;
    say('fragile', false);
  }
  reasons.sort((a, b) => Number(b.forbids) - Number(a.forbids));

  const ok = !reasons.some((r) => r.forbids);
  const tips: string[] = [];
  if (ok) {
    if (!reasons.length) tips.push('Level, dry and out of the wind. Good campsites are found, not made.');
    const ground = snow > 0.6 ? campData.ground.snow : (campData.ground as Partial<Record<HabitatId, string>>)[habitat];
    if (ground) tips.push(ground);
  }
  return { ok, reasons, quality: ok ? clamp01(quality) : clamp01(quality) * 0.25, tips };
}

/** Whether an open fire does no harm here now, and why. */
export function fireAdvice(habitat: HabitatId, now: SiteConditions): { ok: boolean; why: string } {
  const open = habitat === 'meadow' || habitat === 'old_field';
  const why: keyof typeof campData.fire =
    habitat === 'spruce_fir' || habitat === 'hemlock_ravine' ? 'duff'
    : habitat !== 'hardwood' && habitat !== 'rich_cove' && habitat !== 'oak_ridge' && !open ? 'fragile'
    : now.storm ? 'storm'
    : now.heat ? 'heat'
    : (now.snow ?? 0) > 0.6 ? 'ok'
    : habitat === 'oak_ridge' ? 'ridge'
    : open && now.season !== 'summer' ? 'grass'
    : now.season === 'spring' ? 'spring'
    : 'ok';
  return { ok: why === 'ok', why: campData.fire[why] };
}

export interface Morning {
  habitat: HabitatId;
  /** What to look and listen for at first light. */
  line: string;
  /** Somewhere different within a short walk. */
  nearby: { habitat: HabitatId; line: string } | null;
}

/** Places worth camping beside, though not in. */
const NOTABLE: readonly HabitatId[] = ['beaver_pond', 'bog', 'vernal_pool', 'alpine', 'krummholz', 'hemlock_ravine'];

/** What waking at a spot is like. */
export function morningAt(land: Land, x: number, z: number, season: Season): Morning {
  const habitat = land.habitatAt(x, z);
  let nearby: Morning['nearby'] = null;
  for (let r = 35; r <= 125 && !nearby; r += 15) {
    for (let i = 0; i < 16 && !nearby; i++) {
      const h = land.habitatAt(x + Math.cos((i / 8) * Math.PI) * r, z + Math.sin((i / 8) * Math.PI) * r);
      if (h !== habitat && NOTABLE.includes(h)) nearby = { habitat: h, line: campData.morning[h][season] };
    }
  }
  return { habitat, line: campData.morning[habitat][season], nearby };
}

/** How much longer the morning lingers after a night at a site: 1 (as usual) to 3 (a very good night). */
export const lingering = (quality: number): number => 1 + 2 * smoothstep(0.6, 0.95, quality);

/** Where the light camp stands, and the way its door faces. */
export interface CampSpot {
  x: number;
  z: number;
  yaw: number;
}

/** Reads a saved camp. Older saves have none, and a damaged one counts as packed away. */
export function readCamp(saved: unknown): CampSpot | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const { x, z, yaw } = saved as Record<string, unknown>;
  if (typeof x !== 'number' || typeof z !== 'number' || !(Math.abs(x) <= WORLD_HALF) || !(Math.abs(z) <= WORLD_HALF)) return null;
  return { x, z, yaw: typeof yaw === 'number' && Number.isFinite(yaw) ? yaw : 0 };
}
