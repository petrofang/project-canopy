/**
 * Simulated ten-minute outings through the real valley, for tuning how earned a sighting feels. A runner,
 * a walker, someone crouching along into the wind with frequent stops, and someone sitting still.
 */
import { identifyRange } from '../src/nature/Field';
import { FAUNA_RECORDS } from '../src/nature/Expedition';
import { loadForest } from '../src/nature/Forest';
import { TreeIndex } from '../src/nature/ForestPlan';
import type { PlaceId } from '../src/nature/Land';
import { sightline, windVector } from '../src/nature/Senses';
import { createValley } from '../src/nature/StreamLine';
import type { DayPart, WorldQuery } from '../src/nature/types';
import type { Season } from '../src/sim/Types';
import { FaunaBrain, type FaunaContext, type Individual } from '../src/world/fauna/FaunaBrain';

const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array<ArrayBuffer> };
const { land } = createValley();
const trees = new TreeIndex(loadForest(new Uint8Array(readFileSync(new URL('../public/data/forest.bin', import.meta.url))).buffer, land).trees);

export const valley: WorldQuery = {
  heightAt: (x, z) => land.height(x, z),
  waterAt: (x, z) => land.waterAt(x, z),
  habitatAt: (x, z) => land.habitatAt(x, z),
  treesNear: (x, z, r) => trees.near(x, z, r).map((t) => ({ x: t.x, y: t.y, z: t.z, id: t.id, height: t.scale * 20 })),
};

export type Gait = 'runner' | 'walker' | 'stalker' | 'sitter';

export interface Outing {
  /** Animals or families seen well enough to name for two seconds, still at their business or at least not leaving. */
  good: number;
  /** Of those, the ones that never knew they were watched. */
  unaware: number;
  /** Good views of anything 60 cm or longer, snakes aside. */
  large: number;
  /** Large ones that never knew. */
  largeUnaware: number;
  /** Large animals seen only as they left. */
  lost: number;
  species: Set<string>;
  big: string[];
  /** Nearest distance (m) to each large animal while it was at ease. */
  nearest: number;
}

export interface Trip {
  gait: Gait;
  place: PlaceId;
  season?: Season;
  dayPart?: DayPart;
  seed?: number;
  seconds?: number;
  windFrom?: number;
  windMs?: number;
  each?: (brain: FaunaBrain, ctx: FaunaContext, t: number) => void;
}

/** Beyond this many body lengths, nobody without glasses already to their eyes would notice an animal. */
const NOTICED = 110;
const bodyOf = (a: Individual): number => Math.max(0.05, a.size * 1.1 * 0.5);

export function outing({ gait, place, season = 'summer', dayPart = 'dusk', seed = 1, seconds = 600, windFrom = 270, windMs = 2.5, each }: Trip): Outing {
  const brain = new FaunaBrain(FAUNA_RECORDS, valley, seed * 7919 + 13);
  const p = land.place(place);
  const wind = windVector(windFrom);
  const ctx: FaunaContext = { x: p.x + 8, y: 0, z: p.z + 6, forwardX: 1, forwardZ: 0, speed: 0, crouching: gait === 'stalker', season, dayPart, storm: 0, health: 1, weather: { windFrom, windMs, rain: 0, fog: 0 } };
  // Start a stalk downwind of the middle, and work up into the wind.
  if (gait === 'stalker') {
    ctx.x += wind.x * 60;
    ctx.z += wind.z * 60;
  }
  // Several places are named for a pond: start on its bank.
  for (let r = 0; (land.waterAt(ctx.x, ctx.z) ?? -Infinity) - land.height(ctx.x, ctx.z) > 0.3 && r < 80; r += 2) ctx.x += 2;
  let heading = seed * 2.4;
  let turnIn = 0;
  let look = heading;
  const side = seed % 2 ? 0.5 : -0.5;
  const dt = 0.1;
  const views = new Map<number, { t: number; calm: boolean; large: boolean; id: string }>();
  const lost = new Set<number>();
  let nearest = Infinity;
  // Glasses in steady hands.
  const seeing = { power: 5 };
  for (let t = 0; t < seconds; t += dt) {
    const speed = gait === 'runner' ? 6.2 : gait === 'walker' ? 3.2 : gait === 'stalker' ? (t % 18 < 7 ? 1.6 : 0) : 0;
    turnIn -= dt;
    if (turnIn <= 0) {
      turnIn = 9 + ((seed * 37 + t * 13) % 11);
      const home = Math.hypot(p.x - ctx.x, p.z - ctx.z) > 85;
      if (gait === 'stalker') heading = Math.atan2(-wind.z, -wind.x) + Math.sin(t * 0.13 + seed) * 0.9;
      else heading += Math.sin(t * 1.7 + seed * 5) * 1.3;
      if (home) heading = Math.atan2(p.z - ctx.z, p.x - ctx.x) + Math.sin(t + seed) * 0.5;
    }
    look = speed ? heading + Math.sin(t * 0.5) * 0.7 : look + 0.12 * dt * (1 + Math.sin(t * 0.21));
    const nx = ctx.x + Math.cos(heading) * speed * dt;
    const nz = ctx.z + Math.sin(heading) * speed * dt;
    const deep = (land.waterAt(nx, nz) ?? -Infinity) - land.height(nx, nz) > 1.1;
    if (deep) heading += side;
    else {
      ctx.x = nx;
      ctx.z = nz;
    }
    ctx.y = land.height(ctx.x, ctx.z);
    ctx.speed = deep ? 0 : speed;
    ctx.forwardX = Math.cos(look);
    ctx.forwardZ = Math.sin(look);
    brain.update(dt, ctx);
    each?.(brain, ctx, t);
    for (const a of brain.animals) {
      if (a.hidden || a.size < 0.05 || a.record.group === 'fish' || a.record.group === 'insect') continue;
      const dx = a.x - ctx.x;
      const dz = a.z - ctx.z;
      const d = Math.hypot(dx, dz);
      if ((dx * ctx.forwardX + dz * ctx.forwardZ) / Math.max(d, 1) < 0.72) continue;
      if (d > Math.min(identifyRange(bodyOf(a), seeing), a.size * (a.state === 'frozen' ? 20 : NOTICED)) || d > sightline(land.habitatAt(ctx.x, ctx.z), season) || hidden(ctx, a)) continue;
      const large = a.size >= 0.6 && a.record.group !== 'reptile';
      if (a.leaving || a.state === 'fleeing') {
        if (large && !views.has(a.flock)) lost.add(a.flock);
        continue;
      }
      const v = views.get(a.flock) ?? { t: 0, calm: true, large, id: a.record.id };
      v.t += dt;
      if (v.t < 2 && a.awareness >= 0.5) v.calm = false;
      views.set(a.flock, v);
      if (large && a.awareness < 0.5) nearest = Math.min(nearest, d);
    }
  }
  const seen = [...views.values()].filter((v) => v.t >= 2);
  return {
    good: seen.length,
    unaware: seen.filter((v) => v.calm).length,
    large: seen.filter((v) => v.large).length,
    largeUnaware: seen.filter((v) => v.large && v.calm).length,
    lost: [...lost].filter((k) => (views.get(k)?.t ?? 0) < 2).length,
    species: new Set(seen.map((v) => v.id)),
    big: seen.filter((v) => v.large).map((v) => v.id),
    nearest,
  };
}

function hidden(ctx: FaunaContext, a: Individual): boolean {
  const d = Math.hypot(a.x - ctx.x, a.z - ctx.z);
  const eye = ctx.y + (ctx.crouching ? 0.95 : 1.65);
  for (let i = 1; i < d / 7; i++) {
    const f = (i * 7) / d;
    if (land.height(ctx.x + (a.x - ctx.x) * f, ctx.z + (a.z - ctx.z) * f) > eye + (a.y + a.size * 0.6 - eye) * f + 0.15) return true;
  }
  return false;
}

