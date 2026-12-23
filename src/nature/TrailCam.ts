/**
 * What a trail camera sees while nobody is there. Pure logic: a camera's surroundings are read once when it is
 * strapped up, and each hour that passes is then rolled from its own seed, so the same camera in the same place
 * always takes the same pictures however the hours were counted.
 *
 * One game day stands for about six real ones (sixty to the year), so a game day here brings about six
 * nights' worth of passers-by.
 */
import { Rng } from '../sim/Rng';
import { seasonOf } from '../sim/Seasons';
import type { Season } from '../sim/Types';
import { altitudeOf, azimuthOf, sunTimes, sunVector } from '../sky/Astronomy';
import { bearingTo, turn, wrap360 } from './Bearing';
import type { PlacedEvidence } from './EvidencePlan';
import type { Land } from './Land';
import { clamp01, smoothstep } from './noise';
import type { FaunaRecord, HabitatId, WeatherNow, WorldQuery } from './types';

/** Field of view of the lens (degrees), across and up the picture. */
export const LENS = { across: 52, up: 40 };
/** Pictures a card holds. */
export const CARD_FRAMES = 120;
/** Pictures of one animal within this time (hours) are one visit, as biologists count them. */
export const VISIT_HOURS = 0.5;
/** Nothing wild comes by while the player is this near (m). */
export const PRESENCE = 45;

const RAD = Math.PI / 180;
const HALF_VIEW = LENS.across / 2;

// ---------------------------------------------------------------- places animals have a reason to be

export type SpotKind = 'trail' | 'crossing' | 'bank' | 'pond' | 'dam' | 'den' | 'mast' | 'wall_gap' | 'wall' | 'browse' | 'log';

export interface Spot {
  kind: SpotKind;
  x: number;
  z: number;
  /** True bearing (degrees) that travellers follow here; either way along it. */
  along?: number;
}

/** What each kind of spot is called, and why it works. */
export const SPOTS: Record<SpotKind, { name: string; why: string }> = {
  trail: { name: 'an old path', why: 'Animals take the easy way too. A path that people have forgotten still has walkers.' },
  crossing: { name: 'a brook crossing', why: 'Low banks on both sides. Anything that would rather not swim or jump comes to a place like this.' },
  bank: { name: 'the brook’s edge', why: 'A bank is a road for whatever hunts along water.' },
  pond: { name: 'the water’s edge', why: 'Everything drinks, and some of them feed standing in it.' },
  dam: { name: 'a beaver dam', why: 'A dam is a bridge. Everything that wants dry feet uses it.' },
  den: { name: 'the rocks', why: 'Broken rock means dry holes, and dry holes have tenants. Keep back from any den in use: a disturbed mother may move her young.' },
  mast: { name: 'a nut or apple tree', why: 'When the nuts and apples fall, everyone within a mile seems to hear them land.' },
  wall_gap: { name: 'the end of a stone wall', why: 'A wall turns a walking animal along it, and a gap lets them all through one door.' },
  wall: { name: 'a stone wall', why: 'Small animals run the top and live inside. Hunters know it.' },
  browse: { name: 'browsed twigs', why: 'They have fed here before. They will be back.' },
  log: { name: 'fallen logs', why: 'Squirrels run along logs, and what eats squirrels follows them.' },
};

/** Everything about the world a camera's placement depends on. */
export interface CamWorld extends WorldQuery {
  readonly spots: readonly Spot[];
}

const MAST_TREES = new Set(['northern_red_oak', 'white_oak', 'american_beech', 'american_chestnut']);

/** Reads the likely spots out of the planned evidence and the run of the brook. */
export function findSpots(plan: readonly PlacedEvidence[], land: Land, axisX: (z: number) => number): Spot[] {
  const out: Spot[] = [];
  const bearing = (yaw: number) => wrap360(90 - yaw / RAD);
  const roads = plan.filter((e) => e.id === 'logging_road' || e.id === 'skid_scars');
  const walls = plan.filter((e) => e.id === 'stone_wall_large' || e.id === 'stone_wall_small');
  for (const e of plan) {
    switch (e.id) {
      case 'logging_road':
      case 'skid_scars': {
        // Roads bend with the slope, so their run is taken from the next piece along.
        const next = roads.filter((r) => r !== e && Math.hypot(r.x - e.x, r.z - e.z) < 20).sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0];
        out.push({ kind: 'trail', x: e.x, z: e.z, along: next ? bearingTo(e.x, e.z, next.x, next.z) : bearing(e.yaw) });
        break;
      }
      case 'beaver_dam': out.push({ kind: 'dam', x: e.x, z: e.z, along: bearing(e.yaw) }); break;
      case 'talus_slope': out.push({ kind: 'den', x: e.x, z: e.z }); break;
      case 'bear_claw_marks':
      case 'old_apple': out.push({ kind: 'mast', x: e.x, z: e.z }); break;
      case 'moose_browse':
      case 'deer_browse_line':
      case 'beaver_stump': out.push({ kind: 'browse', x: e.x, z: e.z }); break;
      case 'nurse_log':
      case 'aligned_deadfalls': out.push({ kind: 'log', x: e.x, z: e.z, along: bearing(e.yaw) }); break;
      case 'stone_wall_large':
      case 'stone_wall_small': {
        const along = bearing(e.yaw);
        out.push({ kind: 'wall', x: e.x, z: e.z, along });
        for (const s of [1, -1]) {
          const x = e.x + Math.sin(along * RAD) * 8 * s;
          const z = e.z - Math.cos(along * RAD) * 8 * s;
          if (walls.every((w) => w === e || Math.hypot(w.x - x, w.z - z) > 7)) out.push({ kind: 'wall_gap', x, z, along: wrap360(along + 90) });
        }
        break;
      }
    }
  }
  return [...out, ...findCrossings(land, axisX)];
}

/** Footpaths, old roads and the ways over the brook, as places to watch. */
export function pathSpots(net: { trails: ReadonlyArray<{ points: ReadonlyArray<{ x: number; z: number }> }>; crossings: ReadonlyArray<{ a: { x: number; z: number }; b: { x: number; z: number } }> }): Spot[] {
  const out: Spot[] = [];
  // Points lie about two metres apart; every other one is plenty.
  for (const { points: p } of net.trails) for (let i = 2; i < p.length - 2; i += 2) out.push({ kind: 'trail', x: p[i].x, z: p[i].z, along: bearingTo(p[i - 2].x, p[i - 2].z, p[i + 2].x, p[i + 2].z) });
  for (const { a, b } of net.crossings) out.push({ kind: 'crossing', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, along: bearingTo(a.x, a.z, b.x, b.z) });
  return out;
}

/** Places where both banks of the brook are lowest: where a walking animal chooses to cross. */
function findCrossings(land: Land, axisX: (z: number) => number): Spot[] {
  const STEP = 6;
  const steep: Array<{ z: number; bank: number }> = [];
  for (let z = -480; z <= 700; z += STEP) {
    const x = axisX(z);
    const bed = land.height(x, z);
    const rise = (side: number) => land.height(x + side * 9, z) - bed;
    steep.push({ z, bank: land.waterAt(x + 9, z) !== null || land.waterAt(x - 9, z) !== null ? Infinity : Math.max(rise(1), rise(-1)) });
  }
  const reach = Math.round(55 / STEP);
  return steep.flatMap(({ z, bank }, i) => {
    if (!Number.isFinite(bank)) return [];
    for (let j = Math.max(0, i - reach); j <= Math.min(steep.length - 1, i + reach); j++) if (steep[j].bank < bank || (steep[j].bank === bank && j < i)) return [];
    return [{ kind: 'crossing' as const, x: axisX(z), z, along: 90 }];
  });
}

// ---------------------------------------------------------------- reading a placement

/** Where a camera hangs. */
export interface Mount {
  /** The lens. */
  x: number;
  y: number;
  z: number;
  /** True bearing it faces, and its tilt up from level (degrees). */
  heading: number;
  tilt: number;
  /** Height above the ground at the foot of the trunk (m). */
  height: number;
}

export interface SeenSpot {
  kind: SpotKind;
  distance: number;
  /** Degrees off the middle of the view. */
  off: number;
  /** 0 – 1: how well the camera covers it. */
  fit: number;
  along?: number;
}

/** What the camera looks out on. */
export interface Site {
  habitat: HabitatId;
  spots: SeenSpot[];
  /** Good spots close by that it is not looking at, nearest first. */
  missed: SeenSpot[];
  /** Grass and leaves that wave in front of the sensor, 0 – 1. */
  waves: number;
  /** Open sky ahead, 0 – 1. */
  open: number;
  /** Trunk or bank close in front of the lens, 0 (clear) – 1. */
  blocked: number;
  /** Metres by which the view passes over the ground five metres out. */
  over: number;
  /** Whether water lies in view near enough for swimmers. */
  water: boolean;
}

const GRASSY: Partial<Record<HabitatId, number>> = { meadow: 1, old_field: 0.9, bog: 0.6, alder_bank: 0.55, beaver_pond: 0.5, alpine: 0.45, stream: 0.3, krummholz: 0.2, oak_ridge: 0.12 };
const OPEN: Partial<Record<HabitatId, number>> = { meadow: 1, old_field: 0.9, bog: 0.9, beaver_pond: 0.85, alpine: 1, krummholz: 0.8, alder_bank: 0.55, stream: 0.5, oak_ridge: 0.45 };

/** Tilt (degrees) that looks at the ground a few metres off, as far as a stick wedged behind the case allows. */
export function levelTilt(world: Pick<WorldQuery, 'heightAt'>, x: number, y: number, z: number, heading: number): number {
  const d = 5;
  const ground = world.heightAt(x + Math.sin(heading * RAD) * d, z - Math.cos(heading * RAD) * d);
  return Math.max(-16, Math.min(12, Math.atan2(ground + 0.45 - y, d) / RAD));
}

/** Coverage by distance: too close is a blur, too far is out of the sensor's reach. */
const reachFit = (d: number) => smoothstep(0.8, 2.6, d) * (1 - smoothstep(7, 15, d));

export function readSite(m: Mount, world: CamWorld): Site {
  const ahead = (d: number, off = 0): [number, number] => [m.x + Math.sin((m.heading + off) * RAD) * d, m.z - Math.cos((m.heading + off) * RAD) * d];
  const spots: SeenSpot[] = [];
  const missed: SeenSpot[] = [];
  const consider = (kind: SpotKind, x: number, z: number, along?: number, spread = 0) => {
    const distance = Math.hypot(x - m.x, z - m.z);
    if (distance > 20) return;
    const off = turn(m.heading, bearingTo(m.x, m.z, x, z));
    // Long things such as walls and dams fill more of the view than their middle does.
    const wide = Math.atan2(spread, Math.max(1, distance)) / RAD;
    const fit = reachFit(Math.max(spread ? 3 : 0, distance - spread * 0.5)) * (1 - smoothstep(HALF_VIEW * 0.75, HALF_VIEW * 1.15, Math.abs(off) - wide));
    const s: SeenSpot = { kind, distance, off, fit, along };
    if (fit > 0.12) spots.push(s);
    else missed.push(s);
  };
  const SPREAD: Partial<Record<SpotKind, number>> = { dam: 5, wall: 4, trail: 3.5, crossing: 3, den: 5, log: 3, browse: 1.5, wall_gap: 2 };
  for (const s of world.spots) consider(s.kind, s.x, s.z, s.along, SPREAD[s.kind] ?? 2);
  for (const t of world.treesNear(m.x, m.z, 14)) if (MAST_TREES.has(t.id) && t.height > 11 && Math.hypot(t.x - m.x, t.z - m.z) > 1) consider('mast', t.x, t.z, undefined, 2.5);

  // Water and banks are read off the ground itself.
  let water = false;
  let grass = 0;
  let open = 0;
  let samples = 0;
  for (const d of [2, 3.5, 5, 7, 10, 13]) {
    for (const off of [-20, -8, 8, 20]) {
      const [x, z] = ahead(d, off);
      const habitat = world.habitatAt(x, z);
      if (d < 7) grass += GRASSY[habitat] ?? 0.05;
      if (d < 7) samples++;
      open += (OPEN[habitat] ?? 0.12) / 24;
      if (world.waterAt(x, z) === null) continue;
      water = true;
      const kind: SpotKind = habitat === 'stream' || habitat === 'alder_bank' ? 'bank' : 'pond';
      if (!spots.some((s) => s.kind === kind)) spots.push({ kind, distance: d, off, fit: reachFit(d) });
    }
  }
  const trunk = Math.max(0, ...world.treesNear(m.x, m.z, 3.2).map((t) => {
    const d = Math.hypot(t.x - m.x, t.z - m.z);
    const off = Math.abs(turn(m.heading, bearingTo(m.x, m.z, t.x, t.z)));
    return d < 0.75 || off > HALF_VIEW ? 0 : (1 - off / HALF_VIEW) * (1 - smoothstep(1.2, 3.2, d));
  }));
  const slope = Math.tan(m.tilt * RAD);
  const bank = Math.max(0, ...[1.5, 2.5, 4].map((d) => (world.heightAt(...ahead(d)) > m.y + slope * d ? 1 - d / 6 : 0)));
  const over = m.y + slope * 5 - world.heightAt(...ahead(5));

  // Each kind counts once, by its best example.
  const best = (list: SeenSpot[], better: (a: SeenSpot, b: SeenSpot) => number) => [...new Map([...list].sort((a, b) => -better(a, b)).map((s) => [s.kind, s])).values()].sort(better);
  const found = best(spots, (a, b) => b.fit - a.fit);
  return {
    habitat: world.habitatAt(...ahead(4)),
    spots: found,
    missed: best(missed.filter((s) => s.distance < 16 && !found.some((f) => f.kind === s.kind)), (a, b) => a.distance - b.distance),
    waves: grass / samples,
    open,
    blocked: Math.max(trunk, bank),
    over,
    water,
  };
}

// ---------------------------------------------------------------- the animals

interface Habit {
  /** Passes per game day at a good spot's half strength, in its own habitat. */
  perDay: number;
  /** Relative activity by night, dawn, day and dusk. */
  acts: [night: number, dawn: number, day: number, dusk: number];
  /** Spring to winter. Default: all alike, within the seasons it is here at all. */
  year?: [number, number, number, number];
  lures?: Partial<Record<SpotKind, number>>;
  /** Walks far, and so may turn up outside its usual habitat. */
  roams?: boolean;
  /** Only ever at the water. */
  wet?: boolean;
  /** Likely to stop and feed in front of the lens. */
  lingers?: number;
  /** Travelling speed (m/s). */
  pace: number;
  company?: number;
}

const HABITS: Record<string, Habit> = {
  white_tailed_deer: { perDay: 0.7, acts: [0.6, 2.3, 0.45, 2.3], year: [1, 0.9, 1.35, 0.6], lures: { trail: 2.2, crossing: 2, mast: 2.4, wall_gap: 2.6, browse: 2, pond: 0.8, bank: 0.5 }, roams: true, lingers: 0.4, pace: 0.9, company: 0.3 },
  moose: { perDay: 0.07, acts: [1, 2, 0.5, 2], lures: { pond: 3.5, browse: 3, crossing: 2, trail: 1.8, bank: 1 }, roams: true, lingers: 0.5, pace: 1 },
  black_bear: { perDay: 0.11, acts: [0.5, 1.6, 0.8, 1.8], year: [1, 1.1, 1.4, 0], lures: { mast: 3.5, trail: 2.2, crossing: 1.2, log: 0.8, pond: 0.6, wall_gap: 1.4 }, roams: true, lingers: 0.3, pace: 0.9 },
  fisher: { perDay: 0.05, acts: [0.9, 1.8, 0.5, 1.8], lures: { log: 3, den: 2, dam: 2.4, trail: 1.6, crossing: 1.6, bank: 1.2, wall: 1 }, roams: true, pace: 1.4 },
  bobcat: { perDay: 0.045, acts: [1.2, 2, 0.4, 2], year: [1, 0.8, 1, 1.2], lures: { den: 4, trail: 3, wall: 2, wall_gap: 1.6, dam: 1.6, log: 1.4, crossing: 1.4 }, roams: true, lingers: 0.12, pace: 0.8 },
  red_fox: { perDay: 0.16, acts: [1.3, 1.7, 0.25, 1.7], lures: { trail: 3.4, wall_gap: 3, wall: 1.4, dam: 1.6, crossing: 1 }, roams: true, pace: 1.6 },
  american_marten: { perDay: 0.05, acts: [1, 1.6, 0.5, 1.6], lures: { log: 3, trail: 1, crossing: 1 }, pace: 1.4 },
  snowshoe_hare: { perDay: 0.45, acts: [1.4, 1.6, 0.15, 1.6], lures: { trail: 1.2, browse: 1.4, log: 0.5 }, lingers: 0.35, pace: 0.7 },
  porcupine: { perDay: 0.13, acts: [1.8, 0.6, 0.1, 1], lures: { den: 3, mast: 1.2, log: 1 }, lingers: 0.2, pace: 0.35 },
  red_squirrel: { perDay: 1.4, acts: [0, 1.7, 1.2, 0.5], lures: { log: 2, mast: 1.6, wall: 1.2 }, lingers: 0.55, pace: 0.8 },
  eastern_chipmunk: { perDay: 1, acts: [0, 1, 1.4, 0.3], lures: { wall: 2.6, log: 1.8, mast: 2 }, lingers: 0.5, pace: 0.8 },
  american_beaver: { perDay: 0.16, acts: [2, 1, 0.05, 1.8], year: [1, 1, 1.3, 0.15], lures: { dam: 3, pond: 2, browse: 1.5, bank: 1 }, wet: true, lingers: 0.3, pace: 0.4 },
  river_otter: { perDay: 0.035, acts: [1, 1.6, 0.5, 1.6], lures: { dam: 5, bank: 2.4, pond: 2.4, crossing: 1.5 }, wet: true, pace: 1.1, company: 0.35 },
  american_mink: { perDay: 0.05, acts: [1.5, 1.5, 0.3, 1.5], lures: { dam: 4, bank: 3, pond: 2, crossing: 1.4 }, wet: true, pace: 1.1 },
  wild_turkey: { perDay: 0.22, acts: [0, 1.4, 1, 0.8], lures: { trail: 1.6, mast: 2.4, wall_gap: 1.6 }, lingers: 0.5, pace: 0.7, company: 0.6 },
  ruffed_grouse: { perDay: 0.13, acts: [0, 1.6, 0.7, 1.2], lures: { log: 3, trail: 1 }, lingers: 0.4, pace: 0.4 },
  spruce_grouse: { perDay: 0.08, acts: [0, 1.6, 0.7, 1.2], lures: { log: 1, trail: 1.4 }, lingers: 0.4, pace: 0.35 },
  great_blue_heron: { perDay: 0.06, acts: [0, 1.5, 1, 1], lures: { pond: 3, bank: 2.4, dam: 1.6 }, wet: true, lingers: 0.6, pace: 0.35 },
  wood_duck: { perDay: 0.06, acts: [0, 1.7, 0.6, 1.5], lures: { pond: 3, dam: 1 }, wet: true, lingers: 0.4, pace: 0.4, company: 0.4 },
  american_woodcock: { perDay: 0.03, acts: [0.8, 1.8, 0.1, 1.8], lingers: 0.5, pace: 0.25 },
  coyote: { perDay: 0.12, acts: [1.4, 1.7, 0.3, 1.7], lures: { trail: 3.2, wall_gap: 1.6, crossing: 1.4, dam: 1 }, roams: true, pace: 1.5, company: 0.2 },
  raccoon: { perDay: 0.2, acts: [2, 0.7, 0.03, 1.2], year: [1, 1, 1.3, 0.2], lures: { bank: 2.4, pond: 2, dam: 2.8, crossing: 2, mast: 1.2, log: 1 }, roams: true, lingers: 0.35, pace: 0.6, company: 0.2 },
  striped_skunk: { perDay: 0.12, acts: [2, 0.6, 0.02, 1.2], year: [1, 1, 1.2, 0.05], lures: { wall: 1.8, wall_gap: 2.2, trail: 1.6 }, lingers: 0.4, pace: 0.45 },
  ermine: { perDay: 0.05, acts: [1.3, 1.4, 0.7, 1.4], lures: { wall: 3, log: 2.4, dam: 1.6, den: 1.6 }, pace: 1.6 },
  woodchuck: { perDay: 0.2, acts: [0, 1.3, 1.1, 1.3], year: [0.8, 1, 0.8, 0], lures: { wall: 2.4, wall_gap: 2 }, lingers: 0.6, pace: 0.4 },
  eastern_gray_squirrel: { perDay: 0.35, acts: [0, 1.7, 1.1, 0.7], lures: { mast: 3, log: 1.6, wall: 1 }, lingers: 0.5, pace: 0.8 },
  canada_goose: { perDay: 0.05, acts: [0, 1.4, 1, 1], lures: { pond: 3, bank: 1 }, wet: true, lingers: 0.6, pace: 0.4, company: 0.7 },
  mallard: { perDay: 0.06, acts: [0, 1.6, 0.8, 1.3], lures: { pond: 3, bank: 1.6, dam: 1 }, wet: true, lingers: 0.5, pace: 0.4, company: 0.5 },
  hermit_thrush: { perDay: 0.05, acts: [0, 1.6, 0.8, 1.2], lures: { log: 0.6, trail: 0.6 }, lingers: 0.6, pace: 0.4 },
};
/** Out from an hour after sunset for about two hours, and again before sunrise (Animal Diversity Web, Glaucomys sabrinus). */
const FLYING_SQUIRREL: Habit = { perDay: 0.3, acts: [1, 0, 0, 0], lures: { log: 1.2, mast: 1.6 }, lingers: 0.5, pace: 0.7 };
/** Common to seldom seen, by the catalogue's rarity, for animals not described above. */
const BY_RARITY = [0.45, 0.16, 0.06, 0.03, 0.012];

/** Body length (cm) below which an animal seldom warms the sensor enough to fire it: mice, voles, moles. */
const SMALLEST = 20;

const isGlider = (id: string) => id.includes('flying_squirrel');

/** Habits of a species, or null if it is not the kind of animal that walks past a camera. */
export function habitOf(r: FaunaRecord): Habit | null {
  const known = HABITS[r.id];
  if (known) return known;
  if (isGlider(r.id)) return FLYING_SQUIRREL;
  if (r.group !== 'mammal' || r.lengthCm < SMALLEST || r.id.includes('bat')) return null;
  const on = (part: FaunaRecord['active'][number]) => (r.active.includes(part) ? 1.4 : 0.1);
  return { perDay: BY_RARITY[Math.max(0, Math.min(4, r.rarity - 1))], acts: [on('night'), on('dawn'), on('day'), on('dusk')], lures: { trail: 1.6, wall_gap: 1.2, crossing: 1, bank: 0.8 }, roams: r.lengthCm > 40, pace: 0.9 };
}

/** Relative activity at an hour, averaging about 1 over the day. */
export function activityAt(r: FaunaRecord, hour: number, sunrise: number, sunset: number): number {
  const h = habitOf(r);
  if (!h) return 0;
  if (isGlider(r.id)) {
    const since = (hour - sunset + 24) % 24;
    const until = (sunrise - hour + 24) % 24;
    return since > 0.7 && since < 3.2 ? 5 : until > 0.3 && until < 2.2 ? 4 : since < 12 && until < 12 && since > 0.7 && until > 0.3 ? 0.25 : 0;
  }
  const [night, dawn, day, dusk] = h.acts;
  const bell = (c: number) => Math.exp(-(((((hour - c + 36) % 24) - 12) / 1.6) ** 2));
  const up = smoothstep(sunrise - 0.6, sunrise + 0.6, hour) * (1 - smoothstep(sunset - 0.6, sunset + 0.6, hour));
  const flat = night + (day - night) * up;
  const a = bell(sunrise);
  const b = bell(sunset);
  return flat + (dawn - flat) * a * 0.9 + (dusk - flat) * b * 0.9;
}

// ---------------------------------------------------------------- pictures

export type FramePose = 'walk' | 'run' | 'forage' | 'alert' | 'idle' | 'swim';
/** Why there is a picture with nobody in it. */
export type EmptyCause = 'grass' | 'sun' | 'gone' | 'stray' | 'setup';

export interface Frame {
  /** Unique on this camera. */
  id: number;
  /** Game hours since dawn of day 0 (see {@link hoursAt}). */
  at: number;
  tempC: number;
  sky: WeatherNow['sky'];
  species: string | null;
  cause?: EmptyCause;
  /** Pictures sharing a number show the same animal on the same visit. */
  visit?: number;
  /** Where it stands: metres out, and degrees right of the middle of the view. */
  distance?: number;
  off?: number;
  /** True bearing it faces. */
  facing?: number;
  pose?: FramePose;
  /** m/s */
  speed?: number;
  /** Varies gait, antlers and the grain of the picture. */
  seed: number;
}

/** Days begin at dawn, so the small hours belong to the day before. */
export const hoursAt = (day: number, hour: number): number => day * 24 + ((hour - 6 + 24) % 24);
export const dayOf = (at: number): number => Math.floor(at / 24);
export const hourOf = (at: number): number => ((at % 24) + 30) % 24;
export const seasonAt = (at: number): Season => seasonOf(dayOf(at));

const mix = (...n: number[]): number => {
  let h = 2166136261;
  for (const v of n) h = Math.imul((h ^ (v | 0)) >>> 0, 16777619) ^ (h >>> 13);
  return h >>> 0;
};
const word = (s: string): number => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

/** Sun over a camera at one moment: how high, and how nearly it looks into it. */
export function sunAhead(heading: number, at: number): { altitude: number; off: number } {
  const v = sunVector(at / 24);
  return { altitude: altitudeOf(v), off: Math.abs(turn(heading, azimuthOf(v))) };
}

export interface Weathering {
  tempC: number;
  sky: WeatherNow['sky'];
  windMs: number;
}

const YEAR: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const WAVES: Record<Season, number> = { spring: 0.6, summer: 1, autumn: 0.8, winter: 0.2 };

/** How likely an animal of this length (m) is to be noticed, given height, tilt and clutter. */
function noticed(site: Site, height: number, length: number): number {
  const small = 1 - smoothstep(0.25, 0.9, length);
  // Set at chest height for deer, a camera looks straight over a squirrel.
  const low = 1 - small * 0.75 * smoothstep(0.75, 1.5, height);
  const passed = 1 - clamp01(small + 0.3) * smoothstep(0.9, 2.4, site.over);
  return low * passed * (1 - 0.75 * site.blocked) * (0.55 + 0.45 * (1 - small));
}

let sunDay = NaN;
let sunCache = { sunrise: 0.25, sunset: 0.75 };
/** Hours of sunrise and sunset, remembered from one species to the next. */
function sunHours(at: number): [number, number] {
  if (dayOf(at) !== sunDay) sunCache = sunTimes((sunDay = dayOf(at)));
  return [sunCache.sunrise * 24, sunCache.sunset * 24];
}

/** Expected passes per hour of one species, before the player's own presence. */
export function passRate(r: FaunaRecord, m: Mount, site: Site, at: number): number {
  const h = habitOf(r);
  const season = seasonAt(at);
  if (!h || !r.seasons.includes(season)) return 0;
  if (h.wet && !site.water && !site.spots.some((s) => s.kind === 'dam')) return 0;
  const [sunrise, sunset] = sunHours(at);
  const home = r.habitats.includes(site.habitat) || (h.wet && site.water) ? 1 : h.roams ? 0.25 : 0.03;
  const draw = site.spots.reduce((sum, s) => sum + (h.lures?.[s.kind] ?? 0) * s.fit * (s.kind === 'mast' ? (season === 'autumn' ? 1.3 : 0.3) : 1), 0);
  return (h.perDay / 24) * activityAt(r, hourOf(at), sunrise, sunset) * (h.year?.[YEAR.indexOf(season)] ?? 1) * home * (0.42 + 1.2 * draw) * noticed(site, m.height, r.lengthCm / 100);
}

export interface Card {
  /** Tells this camera's luck from another's. */
  seed: number;
  mount: Mount;
  site: Site;
}

/** Everything the camera photographs in one whole hour, in order. */
export function rollHour(card: Card, hour: number, records: readonly FaunaRecord[], weather: Weathering, world: WorldQuery): Frame[] {
  const { mount: m, site } = card;
  const season = seasonAt(hour);
  const out: Array<Omit<Frame, 'id'>> = [];
  const luck = (tag: number) => new Rng(mix(card.seed, hour, tag));
  const wet = weather.sky === 'rain' || weather.sky === 'thunderstorm' || weather.sky === 'freezing_rain';
  const empty = (rng: Rng, cause: EmptyCause, rate: number) => {
    // A stirring meadow can fire it several times an hour.
    for (let left = rate; left > 0; left--) if (rng.next() < left) out.push({ at: hour + rng.next(), tempC: weather.tempC, sky: weather.sky, species: null, cause, seed: Math.floor(rng.next() * 1e6) });
  };
  empty(luck(1), 'stray', 0.035);
  const [sunrise, sunset] = sunHours(hour);
  const h = hourOf(hour + 0.5);
  const lit = h > sunrise && h < sunset;
  // The sensor reacts to warm things moving: sun-warmed grass in a breeze, by day.
  empty(luck(2), 'grass', site.waves ** 1.5 * WAVES[season] * (lit ? 0.42 : 0.05) * Math.min(3, weather.windMs / 2.5));
  const sun = sunAhead(m.heading, hour + 0.5);
  if (sun.altitude > 0 && sun.altitude < 24 && !wet) empty(luck(3), 'sun', (1 - smoothstep(14, 38, sun.off)) * (0.25 + 0.75 * site.open) * 1.1);

  for (const r of records) {
    const rate = passRate(r, m, site, hour + 0.5) * (wet ? 0.6 : 1);
    if (rate <= 0) continue;
    const rng = luck(word(r.id));
    if (rng.next() >= rate) continue;
    out.push(...pass(card, r, habitOf(r)!, hour + rng.next() * 0.9, weather, rng, world));
  }
  return out.sort((a, b) => a.at - b.at).map((f, i) => ({ id: hour * 100 + i, ...f }));
}

/** One animal's visit: usually a single picture, sometimes a few, and sometimes only where it was. */
function pass(card: Card, r: FaunaRecord, h: Habit, at: number, weather: Weathering, rng: Rng, world: WorldQuery): Array<Omit<Frame, 'id'>> {
  const { mount: m, site } = card;
  const size = r.lengthCm / 100;
  const spot = site.spots.find((s) => (h.lures?.[s.kind] ?? 0) > 0.4 && rng.next() < 0.75 * s.fit + 0.15) ?? null;
  const far = Math.min(14, 2.6 + size * 5.5);
  // Middle distances are likeliest: near ones are over in a stride, far ones are too cool to trip it.
  const wander = 1.3 + size * 0.7 + (far - 1.3 - size * 0.7) * ((rng.next() + rng.next()) / 2) ** 1.2;
  let distance = spot && spot.distance < far * 1.25 ? Math.max(1.3 + size * 0.6, spot.distance + (rng.next() - 0.5) * 2) : wander;
  const either = rng.next() < 0.5 ? 0 : 180;
  let facing = wrap360(spot?.along !== undefined ? spot.along + either + (rng.next() - 0.5) * 30 : rng.next() * 360);
  const lingers = rng.next() < (h.lingers ?? 0.08);
  const roll = rng.next();
  let pose: FramePose = lingers ? (roll < 0.7 ? 'forage' : 'idle') : roll < 0.12 ? 'alert' : roll < 0.22 ? 'run' : 'walk';
  const pace = pose === 'run' ? h.pace * 2.8 : pose === 'walk' ? h.pace * (0.8 + rng.next() * 0.4) : 0;

  // The shutter opens a good half second after the sensor fires, and the animal has not waited.
  const across = Math.sin((facing - m.heading) * RAD);
  const start = lingers || pose === 'alert' ? (rng.next() - 0.5) * 34 : (rng.next() - 0.55) * 50 * Math.sign(across || 1);
  const off = start + (Math.atan2(across * pace * (0.35 + rng.next() * 0.9), distance) / RAD);
  distance = Math.max(1.1 + size * 0.5, distance + Math.cos((facing - m.heading) * RAD) * pace * 0.4);
  const visit = hourKey(at, r.id);
  const base = { at, tempC: weather.tempC, sky: weather.sky, seed: Math.floor(rng.next() * 1e6) };
  const half = Math.atan2(size * 0.5 * Math.abs(across), distance) / RAD;
  if (Math.abs(off) - half * 0.7 > HALF_VIEW) return [{ ...base, species: null, cause: 'gone' }];

  let place = settle(m, distance, off, r, world);
  if (!place) return [{ ...base, species: null, cause: 'gone' }];
  if (place.swims) pose = 'swim';
  // One that has heard the shutter looks at it.
  if (pose === 'alert' && rng.next() < 0.6) facing = wrap360(m.heading + off + 180 + (rng.next() - 0.5) * 70);
  const frames: Array<Omit<Frame, 'id'>> = [{ ...base, species: r.id, visit, distance: place.distance, off: place.off, facing, pose, speed: place.swims ? 0.4 : pace }];
  for (let k = 1; k < 3 && lingers && rng.next() < 0.5; k++) {
    place = settle(m, Math.max(1.4 + size * 0.5, distance + (rng.next() - 0.5) * 2.4), Math.max(-HALF_VIEW, Math.min(HALF_VIEW, off + (rng.next() - 0.5) * 24)), r, world);
    if (!place) break;
    frames.push({ ...base, at: at + k * (0.015 + rng.next() * 0.05), seed: base.seed + k, species: r.id, visit, distance: place.distance, off: place.off, facing: wrap360(facing + (rng.next() - 0.5) * 140), pose: place.swims ? 'swim' : rng.next() < 0.35 ? 'alert' : pose, speed: 0 });
  }
  return frames;
}

const hourKey = (at: number, id: string) => mix(Math.round(at * 100), word(id)) % 1e8;

/** World position of a point in the camera's view. */
export function pointInView(m: Mount, distance: number, off: number): { x: number; z: number } {
  const a = (m.heading + off) * RAD;
  return { x: m.x + Math.sin(a) * distance, z: m.z - Math.cos(a) * distance };
}

/** Finds firm footing near where the animal was seen; null if there is none it would use. */
function settle(m: Mount, distance: number, off: number, r: FaunaRecord, world: WorldQuery): { distance: number; off: number; swims: boolean } | null {
  const size = r.lengthCm / 100;
  const swimmer = r.id === 'american_beaver' || r.id === 'river_otter' || r.id === 'wood_duck';
  const wades = r.id === 'moose' ? 0.9 : r.id === 'great_blue_heron' ? 0.45 : r.id === 'american_mink' ? 0.1 : size > 1 ? 0.3 : 0.03;
  for (let k = 0; k < 14; k++) {
    // Closest alternatives first, stepping out to either side.
    const d = distance + (k % 5) * 0.55 * (k % 2 ? -1 : 1);
    const a = off + Math.ceil(k / 2) * 2.2 * (k % 2 ? 1 : -1);
    if (d < 1 + size * 0.4) continue;
    const { x, z } = pointInView(m, d, a);
    if (world.treesNear(x, z, 0.35 + Math.min(0.6, size * 0.25)).length) continue;
    const surface = world.waterAt(x, z);
    const depth = surface === null ? 0 : surface - world.heightAt(x, z);
    const swims = swimmer && depth > 0.16;
    if (depth > wades && !swims) continue;
    if (r.id === 'wood_duck' && !swims) continue;
    // Out of sight below the lip of a bank, or up against the lens on a rise.
    if (world.heightAt(x, z) > m.y + d * 0.8) continue;
    return { distance: d, off: a, swims };
  }
  return null;
}

// ---------------------------------------------------------------- what the results teach

const times = (n: number) => (n === 1 ? 'Once' : n === 2 ? 'Twice' : `${n} times`);
const several = (n: number, what: string) => (n === 1 ? `One picture is ${what}` : `${n} pictures are ${what}`);
const sideOf = (off: number) => (Math.abs(off) > 125 ? 'behind it' : off > 0 ? 'off to its right' : 'off to its left');

/** Plain advice drawn from what a card holds, most useful first. */
export function lessons(frames: readonly Frame[], card: Pick<Card, 'mount' | 'site'>, days: number): string[] {
  const { site, mount } = card;
  const count = (cause: EmptyCause) => frames.filter((f) => f.cause === cause).length;
  const visits = new Set(frames.flatMap((f) => (f.species ? [f.visit] : []))).size;
  const out: string[] = [];
  const grass = count('grass');
  const sun = count('sun');
  const gone = count('gone');
  if (grass >= 4 && grass > visits) out.push(`${several(grass, 'only grass')}, warm from the sun and stirring in the wind. Over bare ground or leaf litter it would have slept until something came.`);
  if (sun >= 3) out.push(`${several(sun, 'glare')}. It faces ${mount.heading < 180 ? 'the sunrise' : 'the sunset'}. North is the kindest direction for a camera.`);
  if (site.blocked > 0.45) out.push('Something stands close in front of the lens and hides most of what goes by.');
  else if (site.over > 1.7 && mount.height > 1.3) out.push('It hangs high and looks over the ground. Anything smaller than a deer can pass beneath it unseen.');
  const main = site.spots[0];
  if (gone >= 2 && gone * 2 > visits) {
    const square = main?.along !== undefined && Math.abs(Math.sin((main.along - mount.heading) * RAD)) > 0.8;
    out.push(`${times(gone)} it woke too late, and the animal had gone. ${square ? 'It looks square across their path. Turned to look along it, it would have them in view for longer.' : 'Hang it a little farther back from where they walk.'}`);
  }
  const good = site.spots.find((s) => s.fit > 0.4);
  if (good && visits >= 2) out.push(`You aimed it at ${SPOTS[good.kind].name}. ${SPOTS[good.kind].why}`);
  else if (!good && site.missed.length) out.push(`${capital(SPOTS[site.missed[0].kind].name)} is only ${Math.round(site.missed[0].distance)} metres away, but ${sideOf(site.missed[0].off)}. ${SPOTS[site.missed[0].kind].why}`);
  else if (!good && days >= 1) out.push('This is open woods, where an animal may walk anywhere. Look for what narrows its choices: a crossing, an old road, a gap in a wall, a log over the brook.');
  return out;
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
