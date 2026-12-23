import { beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, no types
import { printSize, STAMPS as PAINTED } from '../art/tracks.mjs';
import { FAUNA_RECORDS } from '../src/nature/Expedition';
import { GAITS, gaitOf, layPrints, Route } from '../src/nature/Gait';
import { calendarSnow, footingAt, GONE, snowDepthAt, wearOf, wetAt, type TrackMoment, type TrackWorld } from '../src/nature/TrackGround';
import { barkSignOf, marksOf, TrackPlanner, type Episode } from '../src/nature/TrackPlan';
import { disagreement, fits, lookalikes, SIGN_STATES, SIGNS, signRecord, TRACKS } from '../src/nature/TrackReading';
import { createValley } from '../src/nature/StreamLine';
import { GroundSheet } from '../src/world/tracks/GroundSheet';
import { PRINT_SHARE, STAMP_TABLE } from '../src/world/tracks/Stamps';

const { land, streamDistance } = createValley();
/** A hemlock every ten metres, standing in for the grown forest. */
const world: TrackWorld = {
  heightAt: (x, z) => land.height(x, z),
  waterAt: (x, z) => land.waterAt(x, z),
  habitatAt: (x, z) => land.habitatAt(x, z),
  streamDistance,
  treesNear(x, z, r) {
    const out = [];
    for (let i = Math.ceil((x - r) / 10); i <= (x + r) / 10; i++)
      for (let j = Math.ceil((z - r) / 10); j <= (z + r) / 10; j++) if (Math.hypot(i * 10 - x, j * 10 - z) < r) out.push({ x: i * 10, y: 0, z: j * 10, height: 20, id: 'eastern_hemlock' });
    return out;
  },
};
const phase = (day: number) => (day % 60) / 60;
const moment = (now: number, lastSnow = -Infinity): TrackMoment => ({ now, yearPhase: phase(now), lastSnow, lastRain: -Infinity, snow: (x, z) => snowDepthAt(world, x, z, phase(now)) });
const WINTER = 51;
const SUMMER = 20;

describe('prints', () => {
  it('are painted where the game looks for them, at the size field guides give', () => {
    const painted = Object.fromEntries(Object.entries(PAINTED as Record<string, unknown[]>).map(([id, v]) => [id, v.slice(0, 5)]));
    expect(painted).toEqual(STAMP_TABLE);
    for (const t of TRACKS) {
      for (const foot of [t.front, t.hind]) {
        // The vole's stamp holds four feet at once.
        if (!foot || foot.stamp === 'vole') continue;
        const [, , w, h, mm] = STAMP_TABLE[foot.stamp];
        const length = printSize(foot.stamp).length / 10;
        expect(PRINT_SHARE[foot.stamp]!, foot.stamp).toBeCloseTo((length * 10 * w) / (mm * h), 1);
        expect(length, `${t.name} ${foot.stamp}`).toBeGreaterThan(foot.lengthCm[0] * 0.93);
        expect(length, `${t.name} ${foot.stamp}`).toBeLessThan(foot.lengthCm[1] * 1.07);
      }
    }
  });

  it('are spaced as the agencies measured them', () => {
    // Metres between prints, or between groups for animals that lope. Sources are in tracks.json.
    const sourced: Array<[string, number, number, 'step' | 'group']> = [
      ['white_tailed_deer', 0.3, 0.5, 'step'], ['red_fox', 0.2, 0.38, 'step'], ['bobcat', 0.15, 0.45, 'step'], ['raccoon', 0.28, 0.34, 'step'],
      ['american_mink', 0.25, 0.61, 'group'], ['river_otter', 0.46, 0.76, 'group'], ['fisher', 0.6, 0.92, 'group'],
    ];
    for (const [id, lo, hi, kind] of sourced) {
      const d = gaitOf(id).stride / (kind === 'step' ? 2 : 1);
      expect(d, id).toBeGreaterThanOrEqual(lo);
      expect(d, id).toBeLessThanOrEqual(hi);
    }
  });

  it('fall as each gait should', () => {
    const line = new Route([{ x: 0, z: 0 }, { x: 0, z: -30 }]);
    // A hopping hare's big hind feet land ahead of its small front ones.
    const hare = layPrints(gaitOf('snowshoe_hare'), line, 0, 2, 1).slice(0, 4);
    const [front, hind] = [hare.filter((p) => p.stamp === 'hare_front'), hare.filter((p) => p.stamp === 'hare_hind')];
    expect(Math.min(...hind.map((p) => p.at))).toBeGreaterThan(Math.max(...front.map((p) => p.at)));
    // A trotting fox keeps to a line far narrower than a walking deer's.
    const spread = (id: string) => Math.max(...layPrints(gaitOf(id), line, 0, 20, 3).map((p) => Math.abs(p.x)));
    expect(spread('red_fox')).toBeLessThan(0.03);
    expect(spread('white_tailed_deer')).toBeGreaterThan(0.045);
    // Right feet fall to the right of the way it is going: east, when it heads north.
    for (const p of layPrints(gaitOf('white_tailed_deer'), line, 0, 10, 5)) expect(Math.sign(p.x)).toBe(p.right ? 1 : -1);
  });
});

describe('the stories of a day', () => {
  let planner: TrackPlanner;
  let winter: Episode[];
  beforeAll(() => {
    planner = new TrackPlanner(world, land);
    winter = planner.episodes(moment(WINTER, WINTER - 1.5), 0, 0, 3000);
  });

  it('are the same whoever asks, and different the next day', () => {
    const tell = (p: TrackPlanner, day: number) => JSON.stringify(p.day(day).slice(0, 12).map((e) => e.build()));
    expect(tell(new TrackPlanner(world, land), WINTER)).toBe(tell(planner, WINTER));
    expect(tell(planner, WINTER)).not.toBe(tell(planner, WINTER + 1));
  });

  it('belong to the season', () => {
    const makers = (day: number) => new Set(planner.day(day).flatMap((e) => e.build().trails.map((t) => t.maker)));
    const [snow, sun] = [makers(WINTER), makers(SUMMER)];
    for (const sleeper of ['black_bear', 'raccoon', 'great_blue_heron']) expect(snow.has(sleeper), sleeper).toBe(false);
    for (const id of ['raccoon', 'great_blue_heron', 'american_mink']) expect(sun.has(id), id).toBe(true);
    for (const id of ['fisher', 'snowshoe_hare', 'red_squirrel', 'meadow_vole']) expect(snow.has(id), id).toBe(true);
  });

  it('keep their feet dry and start in fitting places', () => {
    for (const e of [...winter, ...planner.day(SUMMER)]) {
      const s = e.build();
      for (const t of s.trails) {
        for (const p of t.route.points) {
          expect(Math.hypot(p.x - e.x, p.z - e.z), t.id).toBeLessThanOrEqual(e.reach);
          if (t.maker !== 'moose') expect(wetAt(world, p.x, p.z), `${t.id} in water`).toBe(false);
        }
        if (t.maker === 'american_mink') for (const p of t.route.points) expect(streamDistance(p.x, p.z)).toBeLessThan(5.5);
      }
      if (s.kind === 'deer_yard') for (const b of s.signs.filter((q) => q.state === 'bed')) expect(streamDistance(b.x, b.z)).toBeLessThan(90);
    }
  });

  it('mean something: the fox and the hare meet, and the vole goes no farther than the owl', () => {
    const hunts = winter.filter((e) => e.kind === 'fox_and_hare').map((e) => e.build()).filter((s) => s.trails.length);
    expect(hunts.length).toBeGreaterThan(0);
    for (const h of hunts) {
      const end = (id: string) => h.trails.find((t) => t.id.endsWith(`:${id}`))!.route.points.at(-1)!;
      expect(Math.hypot(end('hare').x - end('fox').x, end('hare').z - end('fox').z)).toBeLessThan(1);
      const caught = h.signs.some((s) => s.state === 'scuffle');
      expect(h.trails.some((t) => t.id.endsWith(':hare2')), h.tale).toBe(!caught && h.tale.includes('lived'));
    }
    const strikes = winter.filter((e) => e.kind === 'owl_and_vole').map((e) => e.build()).filter((s) => s.trails.length);
    expect(strikes.length).toBeGreaterThan(0);
    for (const s of strikes) {
      const stop = s.trails[0].route.points.at(-1)!;
      expect(Math.hypot(s.signs[0].x - stop.x, s.signs[0].z - stop.z)).toBeLessThan(0.1);
    }
  });

  it('are wiped out by new snow', () => {
    const before = planner.episodes(moment(WINTER + 0.9, WINTER - 1.5), 0, 0, 3000);
    const after = planner.episodes(moment(WINTER + 0.9, WINTER + 0.8), 0, 0, 3000);
    expect(before.length).toBeGreaterThan(60);
    expect(after.every((e) => e.madeAt >= WINTER + 0.8 || snowDepthAt(world, e.x, e.z, phase(WINTER + 0.9)) <= 0.03)).toBe(true);
    expect(after.length).toBeLessThan(before.length / 2);
    expect(calendarSnow(53)).toBeGreaterThan(53 - 14);
    expect(calendarSnow(25)).toBe(-Infinity);
  });

  it('sometimes end at the animal, for a while', () => {
    const m = moment(WINTER + 0.6, WINTER - 1.5);
    const found = planner.makers(m, 0, 0, 3000);
    expect(found.length).toBeGreaterThan(0);
    for (const f of found) expect(GAITS[f.id], f.id).toBeDefined();
    const later = planner.makers({ ...m, now: m.now + 1.5 }, 0, 0, 3000).map((f) => f.trail);
    expect(found.some((f) => later.includes(f.trail))).toBe(false);
  });

  it('leave marks only where the ground takes them', () => {
    const snow = moment(WINTER).snow;
    const deep = winter.find((e) => e.kind === 'fox_round')!.build().trails[0];
    const marks = marksOf(deep, world, snow);
    expect(marks.length).toBeGreaterThan(deep.route.length);
    expect(marks.every((m) => m.substrate === 'snow' && m.depth > 0)).toBe(true);
    // The same trail over summer leaves shows in patches, if at all.
    expect(marksOf(deep, world, () => 0).length).toBeLessThan(marks.length * 0.6);
    const bank = footingAt(world, land.place('reach').x, 0, 0);
    expect(bank.substrate).toBe('mud');
  });
});

describe('age', () => {
  it('softens a print until it is gone, faster in a spring thaw and after rain', () => {
    const at = (days: number, yearPhase = 0.85, lastRain = -Infinity, substrate: 'snow' | 'mud' = 'snow') => wearOf({ madeAt: 0, substrate, seed: 3 }, { now: days, yearPhase, lastRain });
    expect(at(0.02)).toBeLessThan(0.1);
    expect(at(1)).toBeGreaterThan(at(0.3));
    expect(at(4)).toBeGreaterThan(GONE);
    expect(at(1, 0.05)).toBeGreaterThan(at(1));
    expect(at(1, 0.4, 0.5, 'mud')).toBeGreaterThan(at(1, 0.4, -1, 'mud') + 0.3);
  });
});

describe('reading', () => {
  it('has a page, a gait and a source or an admission for every maker', () => {
    const known = new Set(FAUNA_RECORDS.map((f) => f.id));
    // These have tracks but, as yet, no entry in the catalogue.
    for (const id of ['raccoon', 'meadow_vole']) known.add(id);
    for (const t of TRACKS) {
      expect(known.has(t.id), t.id).toBe(true);
      expect(GAITS[t.id].some((g) => g.id === t.usual), t.id).toBe(true);
      if (t.verified) expect(t.sources.length, t.id).toBeGreaterThan(0);
    }
    for (const s of SIGNS) {
      expect(known.has(s.id), s.id).toBe(true);
      if (s.verified) expect(s.sources.length, `${s.id} ${s.state}`).toBeGreaterThan(0);
    }
  });

  it('covers every sign the stories and trees leave', () => {
    const planner = new TrackPlanner(world, land);
    for (const day of [8, SUMMER, 37, WINTER]) {
      for (const s of planner.day(day).flatMap((e) => e.build().signs)) {
        expect(signRecord(s.maker, s.state), `${s.maker} ${s.state}`).toBeDefined();
        expect(SIGN_STATES.has(s.state)).toBe(true);
      }
    }
    const trees = Array.from({ length: 4000 }, (_, i) => barkSignOf({ id: 'sugar_maple', x: i * 1.7, z: i * 0.9, dbhCm: 5 + (i % 60) }, 'hardwood', 'autumn'));
    const seen = new Set(trees.flatMap((b) => (b ? [b.stamp] : [])));
    expect(seen).toEqual(new Set(['rub', 'sapsucker', 'pileated']));
    for (const b of trees) if (b) expect(signRecord(b.maker, b.state), b.state).toBeDefined();
  });

  it('lets the marks themselves decide, and says which one was missed', () => {
    for (const t of TRACKS) {
      const foot = t.hind ?? t.front;
      const list = lookalikes(t.id, foot.stamp);
      expect(list).toContain(t);
      expect(list).toHaveLength(6);
      const mid = Math.sqrt(foot.lengthCm[0] * foot.lengthCm[1]);
      expect(fits(t, foot.stamp, { toes: foot.toes, claws: t.claws, lengthCm: mid }), t.id).toBe(true);
    }
    expect(disagreement('red_fox', 'fisher', 'fisher', 7.6)).toMatch(/four toes/);
    expect(disagreement('american_marten', 'fisher', 'fisher', 7.6)).toMatch(/too big/i);
    expect(disagreement('red_fox', 'bobcat', 'bobcat', 5.2)).toMatch(/claws/);
  });
});

describe('the drawn ground', () => {
  it('is flat between its corners, as triangles are', () => {
    const sheet = new GroundSheet((x, z) => Math.sin(x * 0.9) + Math.cos(z * 0.7));
    const at = (x: number, z: number) => sheet.at(x, z, { y: 0, nx: 0, ny: 1, nz: 0 }).y;
    // Out beyond the reach the squares are two metres wide, split from near-right to far-left.
    expect(at(300, 300)).toBeCloseTo(Math.sin(270) + Math.cos(210), 5);
    expect(at(301, 301)).toBeCloseTo((at(302, 300) + at(300, 302)) / 2, 5);
  });
});
