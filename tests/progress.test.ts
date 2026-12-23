import { describe, expect, it } from 'vitest';
import evidenceData from '../src/data/evidence.json';
import { CRAFTS, STEP_COUNT } from '../src/nature/Crafts';
import { Expedition, type ExpeditionEvent } from '../src/nature/Expedition';
import { TRIPS_FOR_BOOK, assemble } from '../src/nature/FieldBook';
import { planEvidence } from '../src/nature/EvidencePlan';
import type { PlaceId } from '../src/nature/Land';
import { dayPartOf, type CatalogueEntry } from '../src/nature/Logbook';
import { createValley } from '../src/nature/StreamLine';
import { suggest, type Now } from '../src/nature/Suggest';
import { argue } from './argue';
import { TRIPS, suits } from '../src/nature/Trips';
import type { Act } from '../src/nature/Survey';
import type { HabitatId, Means, Observation, WeatherNow } from '../src/nature/types';
import { dayOfSeason, seasonOf } from '../src/sim/Seasons';

const { land } = createValley();
const plan = planEvidence(land, (z) => land.place('reach').x + z * 0);
const EVIDENCE = new Set(evidenceData.evidence.map((e) => e.id));
let seed = 7;
const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

/**
 * A player who walks from place to place through the days and seasons, using only what the game offers: they can
 * record what lives in the habitat they stand in, in its season and at its hour, and use the tools they have earned.
 */
class Walker {
  readonly e = new Expedition(land);
  readonly events: ExpeditionEvent[] = [];
  day = 0;
  hour = 6;
  at: PlaceId = 'reach';
  x = 0;
  z = 0;
  sky: WeatherNow['sky'] = 'fair';
  private readonly rings = new Set<string>();

  constructor() {
    this.e.onEvent = (ev) => this.events.push(ev);
    this.go('reach');
  }

  get season() {
    return seasonOf(this.day);
  }

  moment(x = this.x, z = this.z): Omit<Observation, 'kind' | 'id'> {
    return { day: this.day, season: this.season, hour: this.hour, habitat: land.habitatAt(x, z), elevationM: land.elevationM(x, z), x, z };
  }

  go(place: PlaceId, turn = 0): void {
    const p = land.place(place);
    this.at = place;
    this.x = p.x + Math.cos(turn) * p.radius * 0.6;
    this.z = p.z + Math.sin(turn) * p.radius * 0.6;
    this.e.arrive(place, this.moment());
  }

  stand(seconds = 28): void {
    const here = this.moment();
    for (let i = 0; i < seconds; i++) this.e.pass(1, here, false, this.sky);
  }

  /** Everything that could be looked at near here at this hour. */
  around(): CatalogueEntry[] {
    const { habitat } = this.moment();
    const part = dayPartOf(this.hour);
    return this.e.logbook.entries.filter((x) => {
      if (x.kind === 'sky') return part === 'night' && x.id !== 'moon' && (x.subject.kind !== 'sky' || !x.subject.record.season || x.subject.record.season === this.season);
      if (x.kind !== 'flora' && x.kind !== 'fauna') return false;
      if (x.group === 'stream_life') return false;
      return x.habitats.includes(habitat) && x.seasons.includes(this.season) && (!x.active.length || x.active.includes(part));
    });
  }

  see(x: CatalogueEntry, where = { x: this.x + rand() * 8 - 4, z: this.z + rand() * 8 - 4 }, distanceM = 2, means?: Means): void {
    const bloom = x.subject.kind === 'flora' && x.subject.record.bloom.includes(this.season);
    const state = x.kind === 'flora' ? (bloom ? 'in bloom' : 'in leaf') : x.group === 'bird' ? (rand() < 0.5 ? 'singing' : 'foraging') : x.kind === 'fauna' ? (rand() < 0.5 ? 'foraging' : 'resting') : undefined;
    this.e.observe({ ...this.moment(where.x, where.z), habitat: this.moment().habitat, kind: x.kind, id: x.id, state, distanceM, means });
  }

  look(n: number): void {
    const near = this.around();
    for (let i = 0; i < n && near.length; i++) this.see(near.splice(Math.floor(rand() * near.length), 1)[0]);
  }

  use(act: Act, value: number, spot: { x: number; z: number }, id?: string, distanceM = 2): void {
    this.e.measure({ ...this.moment(spot.x, spot.z), act, value, id, distanceM });
  }

  /** Does whatever this place asks for and the tools in hand allow. */
  survey(): void {
    const { e } = this;
    for (const c of e.openCases) {
      if (e.cases.state(c.id).solved) continue;
      // Some measurements only make sense once the player has thought about what would settle the matter.
      argue(e, c.id);
      for (const { task, done } of e.survey(c.id)) {
        const place = task.at ?? (c.place as PlaceId);
        if (done || place !== this.at || (task.tool && !e.tools.has(task.tool))) continue;
        const p = land.place(place);
        const pieces = plan.filter((q) => q.place === place && (task.ids ?? [task.clue]).includes(q.id));
        if (task.clue) this.find(task.clue, place);
        else if (task.act === 'core') {
          if (!this.rings.has(c.id)) e.readCore(c.id);
        } else if (task.act === 'look') {
          for (const id of task.ids!) {
            const x = e.logbook.entry(id)!;
            if (EVIDENCE.has(id) && !pieces.some((q) => q.id === id)) continue;
            if (!EVIDENCE.has(id) && !x.seasons.includes(this.season)) continue;
            this.see(x, pieces.find((q) => q.id === id) ?? p, task.far ? task.far + 3 : 2, task.means);
          }
        } else if (task.act === 'ruler' || task.act === 'height') {
          for (const q of pieces) this.use(task.act, 8, q, q.id);
        } else if (task.act === 'camera') {
          this.e.observe({ ...this.moment(p.x, p.z), kind: 'fauna', id: task.ids![0], means: 'camera', state: 'walking' });
        } else if (task.act === 'listen') {
          for (let k = 0; k < (task.n ?? 1); k++) {
            const r = p.radius * 0.7;
            [this.x, this.z] = [p.x + Math.cos(k * 1.7) * (k ? r : 0), p.z + Math.sin(k * 1.7) * (k ? r : 0)];
            this.stand();
          }
        }
        else {
          // Try spots in and just outside the place, as somebody walking about with the tool would.
          for (let i = 0; i < 120 && !e.survey(c.id).find((s) => s.task.id === task.id)!.done; i++) {
            const r = Math.sqrt(rand()) * (p.radius + (task.margin ?? 30));
            const a = rand() * Math.PI * 2;
            const spot = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
            if (task.act === 'net') {
              if (land.waterAt(spot.x, spot.z) === null) continue;
              this.use('net', 14, spot);
              const larva = e.logbook.entry(place === 'reach' ? 'midge_larva' : rand() < 0.5 ? 'stonefly_larva' : 'caddisfly_larva')!;
              e.observe({ ...this.moment(spot.x, spot.z), kind: 'fauna', id: larva.id, state: 'in the net' });
            } else if (task.act === 'slope') {
              const d = 2.5;
              const rise = Math.hypot(land.height(spot.x + d, spot.z) - land.height(spot.x - d, spot.z), land.height(spot.x, spot.z + d) - land.height(spot.x, spot.z - d)) / (2 * d);
              this.use('slope', (Math.atan(rise) * 180) / Math.PI, spot);
            } else this.use(task.act!, task.aim ?? (task.act === 'bore' ? 1893 + Math.floor(rand() * 20) : 5), spot, task.ids?.[0]);
          }
        }
      }
      // Clues that no survey task names.
      if (c.place === this.at || c.place === 'watershed') for (const k of c.clues) if (!k.startsWith('survey:') && !e.logbook.isFound(k, c.place)) this.find(k, this.at);
      if (e.cases.progress(c.id).status !== 'ready') continue;
      if (e.reasoning.shape(c.id)) {
        argue(e, c.id);
        expect(e.cases.state(c.id).solved, c.id).not.toBeNull();
        continue;
      }
      const right = c.hypotheses.find((h) => h.correct)!;
      const wrong = c.hypotheses.find((h) => !h.correct && c.clues.some((k) => h.contradictedBy.includes(k)))!;
      if (rand() < 0.4) e.solve(c.id, wrong.id, c.clues);
      expect(e.solve(c.id, right.id, [...c.clues, 'core']).outcome, c.id).toBe('solved');
    }
  }

  /** Looks for a clue here; evidence must really lie here, and living things must be in season and awake. */
  find(id: string, place: PlaceId): void {
    const x = this.e.logbook.entry(id)!;
    if (EVIDENCE.has(id)) {
      const piece = plan.find((q) => q.id === id && q.place === place);
      if (piece) this.see(x, piece);
      return;
    }
    if (x.group === 'stream_life') return;
    if (x.seasons.includes(this.season) && (!x.active.length || x.active.includes(dayPartOf(this.hour)))) this.see(x, land.place(place));
  }

  /** Goes on foot, a few metres at a time. */
  walk(to: PlaceId): void {
    const p = land.place(to);
    const [x0, z0] = [this.x, this.z];
    const steps = Math.ceil(Math.hypot(p.x - x0, p.z - z0) / 20);
    for (let i = 0; i <= steps; i++) this.e.pass(1, this.moment(x0 + ((p.x - x0) * i) / steps, z0 + ((p.z - z0) * i) / steps));
    this.go(to);
  }

  /** Strolls outward from here until the country changes to what is wanted. */
  wander(habitat: HabitatId): void {
    for (let r = 0; r < 220; r += 12) {
      for (let a = 0; a < 6; a += 0.7) {
        const [x, z] = [this.x + Math.cos(a) * r, this.z + Math.sin(a) * r];
        if (land.habitatAt(x, z) !== habitat) continue;
        [this.x, this.z] = [x, z];
        return;
      }
    }
  }

  /** Takes on whatever is offered, and does one thing for one trip that suits this hour. */
  trip(): void {
    const { e } = this;
    for (const t of e.offeredTrips) if (e.trips.status(t.id) === 'waiting') e.trips.take(t.id, this.day);
    const options = e.offeredTrips.flatMap((t) => (e.trips.status(t.id) === 'done' ? [] : e.trips.remaining(t).filter((s) => suits(s, { season: this.season, hour: this.hour })).map((s) => ({ t, s }))));
    if (!options.length) return;
    const { t, s: step } = options[Math.floor(rand() * options.length)];
    const known = [...e.revealed];
    const places = known.filter((id) => !step.places || step.places.includes(id));
    for (let i = 0; i < 3 && places.length; i++) {
      this.go(places[Math.floor(rand() * places.length)], rand() * 6);
      if (step.kind === 'record' && step.habitats) this.wander(step.habitats[Math.floor(rand() * step.habitats.length)]);
      if (step.kind === 'listen') this.stand();
      else if (step.kind === 'nightwalk') this.walk(places[Math.floor(rand() * places.length)]);
      else if (step.kind === 'act') this.use(step.act, 12, { x: this.x + i * 4, z: this.z }, step.ids?.[0]);
      else if (step.follow) {
        const c = e.trips.choice(t.id);
        this.see(e.logbook.entry(c?.id ?? 'sugar_maple')!, c ?? undefined);
      } else if (step.groups?.includes('stream_life')) e.observe({ ...this.moment(), kind: 'fauna', id: i % 2 ? 'stonefly_larva' : 'caddisfly_larva', state: 'in the net' });
      else {
        const wanted = this.around().filter((x) => ((!step.ids && !step.groups) || step.ids?.includes(x.id) || step.groups?.includes(x.group)) && (!step.kinds || step.kinds.includes(x.kind)));
        for (let k = 0; k < 2 && wanted.length; k++) this.see(wanted[Math.floor(rand() * wanted.length)]);
      }
    }
  }
}

function now(w: Walker): Now {
  const { habitat } = w.moment();
  return { day: w.day, season: w.season, dayOfSeason: dayOfSeason(w.day), hour: w.hour, habitat, x: w.x, z: w.z };
}

describe('a whole game, walked through', () => {
  const w = new Walker();
  const milestones: Record<string, number> = {};
  const mark = (k: string) => (milestones[k] ??= w.day);
  let silent = 0;
  let checks = 0;
  for (; w.day < 240; w.day++) {
    for (const hour of [6, 11, 15, 19, 23]) {
      w.hour = hour;
      const known = [...w.e.revealed];
      const lead = w.e.leadCase(w.x, w.z);
      const place = lead && land.places.some((p) => p.id === lead.place) && rand() < 0.7 ? (lead.place as PlaceId) : known[Math.floor(rand() * known.length)];
      w.go(place, rand() * 6);
      w.look(3);
      w.stand(3);
      w.survey();
      if (lead?.place === 'watershed') for (const p of ['reach', 'ravine', 'reach'] as const) { w.go(p); w.survey(); }
      if (hour === 23) w.e.observe({ ...w.moment(), kind: 'sky', id: 'moon', state: ['waxing crescent', 'full', 'last quarter', 'waning crescent'][Math.floor(w.day / 7) % 4] });
      w.trip();
      checks++;
      const s = suggest(w.e, now(w));
      expect(new Set(s.map((x) => x.sort)).size).toBe(s.length);
      if (!s.length) silent++;
      if (w.e.solvedCount === 1) mark('first answer');
      if (w.e.crafts.stepsEarned >= 1) mark('first craft');
      if (w.e.trips.done.size >= 1) mark('first trip');
      if (w.e.solvedCount === w.e.cases.cases.length) mark('last answer');
      if (!assemble(w.e).wants.length) mark('book');
    }
    // Lessons of finding the way come from walking, not from the logbook.
    // So do prints in the mud, and weather.
    if (w.day % 5 === 2) for (const id of ['red_fox', 'moose', 'white_tailed_deer', 'fisher', 'bobcat', 'snowshoe_hare', 'american_mink'].slice(0, 1 + w.day / 5)) w.e.observe({ ...w.moment(), kind: 'fauna', id, state: 'tracks', means: 'sign' });
    w.e.learn(`sign:${['halo', 'mares_tails', 'red_sky', 'smoke', 'dew'][w.day % 5]}`);
    w.sky = (['fair', 'rain', 'overcast', 'fog', 'clear'] as const)[w.day % 5];
    if (w.day === 6) for (const l of ['handrail', 'pacing', 'noon_sun', 'polaris']) w.e.learn(`lesson:${l}`);
    if (w.e.solvedCount === w.e.cases.cases.length && w.e.trips.done.size === TRIPS.length && w.e.crafts.stepsEarned === STEP_COUNT) break;
  }

  it('answers every question, finishes every field trip and learns every craft', () => {
    expect(w.e.cases.cases.filter((c) => !w.e.cases.state(c.id).solved).map((c) => c.id)).toEqual([]);
    expect(TRIPS.filter((t) => w.e.trips.status(t.id) !== 'done').map((t) => `${t.id}: ${w.e.trips.remaining(t).map((s) => s.id)}`)).toEqual([]);
    expect(CRAFTS.flatMap((c) => { const s = w.e.crafts.next(c.id); return s ? [`${s.id}: ${w.e.crafts.needs(s).filter((n) => !n.met).map((n) => n.text)}`] : []; })).toEqual([]);
    expect(w.e.rank).toEqual({ title: 'Keeper of the valley', next: null });
  });

  it('spreads its firsts: something in the first days, seasons in the middle, the book after a year', () => {
    expect(milestones['first answer']).toBeLessThanOrEqual(1);
    expect(milestones['first craft']).toBeLessThanOrEqual(2);
    expect(milestones.book).toBeGreaterThanOrEqual(45);
    expect(milestones.book).toBeLessThan(120);
    // Learning is not over in the first season.
    const steps = w.events.filter((ev) => ev.type === 'craft').length;
    expect(steps).toBe(STEP_COUNT);
    expect(silent / checks).toBeLessThan(0.01);
  });

  it('ends in a book made of what was really written and argued, and only then with her last pages', () => {
    w.e.moments = () => [{ name: 'The big night', day: 3, season: 'spring' }];
    const book = assemble(w.e);
    w.e.moments = () => [];
    expect(JSON.stringify(book)).toContain('The big night (day 3)');
    expect(book.unwritten).toEqual([]);
    const claims = book.chapters.flatMap((c) => c.passages.filter((p) => p.kind === 'claim'));
    expect(claims).toHaveLength(w.e.cases.cases.length);
    const text = JSON.stringify(book);
    expect(text).toContain('I had thought otherwise at first');
    expect(text).not.toMatch(/undefined|NaN|\{\w+\}|survey:|…/);
    const before = w.e.pages.length;
    w.e.finishBook(w.day);
    w.e.finishBook(w.day);
    expect(w.e.pages.length).toBe(before + 3);
    expect(w.events.filter((ev) => ev.type === 'book')).toHaveLength(1);
    expect(w.e.pages.at(-1)!.text).toContain('Maren Thorne');
  });

  it('comes back from a save exactly as it was, and quietly', () => {
    const f = new Expedition(land);
    const events: ExpeditionEvent[] = [];
    f.onEvent = (ev) => events.push(ev);
    f.load(w.e.serialize());
    expect(events).toEqual([]);
    expect(JSON.parse(f.serialize())).toEqual(JSON.parse(w.e.serialize()));
    expect(f.rank).toEqual(w.e.rank);
    expect(f.crafts.stepsEarned).toBe(w.e.crafts.stepsEarned);
    expect(assemble(f)).toEqual(assemble(w.e));
    expect(f.pages).toEqual(w.e.pages);
  });
});

describe('animals named from their marks', () => {
  it('count toward crafts, trips and surveys once they have a name, mistakes and all', () => {
    const e = new Expedition(land);
    e.trips.take('dawn_count', 2);
    const p = land.place('reach');
    const met = (day: number) => ({ kind: 'fauna' as const, id: 'hermit_thrush', day, season: 'spring' as const, hour: 6, habitat: 'hardwood' as const, elevationM: 400, x: p.x + day * 50, z: p.z, state: 'singing' });
    e.sightings.note(met(1), []);
    e.identify('hermit_thrush', 'veery');
    expect(e.trips.got('dawn_count', 'voices')).toEqual([]);
    e.identify('hermit_thrush', 'hermit_thrush');
    // It was met before the trip was taken on, so it is known but does not count.
    expect(e.logbook.level(e.logbook.entry('hermit_thrush')!)).not.toBe('unknown');
    expect(e.trips.got('dawn_count', 'voices')).toEqual([]);
    e.sightings.note({ ...met(3), id: 'ovenbird' }, []);
    e.identify('ovenbird', 'ovenbird');
    expect(e.trips.got('dawn_count', 'voices')).toEqual(['fauna:ovenbird']);
    expect(JSON.stringify(assemble(e))).toContain('the hermit thrush for the veery');
  });
});

describe('field crafts', () => {
  const near = land.place('farm');
  const bird = (e: Expedition, id: string, day: number, hour: number, habitat: HabitatId = 'hardwood') =>
    e.observe({ kind: 'fauna', id, day, season: seasonOf(day), hour, habitat, elevationM: 400, x: near.x + day, z: near.z, state: 'perched' });

  it('come from variety and not from looking at one thing again and again', () => {
    const e = new Expedition(land);
    for (let i = 0; i < 40; i++) bird(e, 'black_capped_chickadee', i % 15, 6 + (i % 5) * 3);
    expect(e.crafts.level('birds')).toBe(0);
    for (const [i, id] of ['ovenbird', 'hermit_thrush', 'pileated_woodpecker', 'wild_turkey'].entries()) bird(e, id, 1, 9, i % 2 ? 'oak_ridge' : 'hardwood');
    expect(e.crafts.has('bird_by_shape')).toBe(true);
    expect(e.crafts.has('bird_by_voice')).toBe(false);
  });

  it('gives an old save what its logbook already shows, without a fanfare', () => {
    const e = new Expedition(land);
    for (const [i, id] of ['ovenbird', 'hermit_thrush', 'pileated_woodpecker', 'wild_turkey', 'veery'].entries()) bird(e, id, 1, 9, i % 2 ? 'oak_ridge' : 'hardwood');
    const old = JSON.stringify({ version: 1, logbook: e.logbook.serialize() });
    const f = new Expedition(land);
    let said = 0;
    f.onEvent = () => said++;
    f.load(old);
    expect(f.crafts.has('bird_by_shape')).toBe(true);
    expect(said).toBe(0);
    for (const bad of ['{"version":2,"crafts":7,"trips":[],"surveys":"x","bookDay":"y"}', '{"version":2,"crafts":{"earned":["flying",3],"marks":[1]},"trips":{"trips":{"nowhere":{},"dawn_count":{"got":{"stops":[1,"0,0"]},"notes":[{}]}},"hand":"nowhere"}}']) {
      f.load(bad);
      expect(f.crafts.has('bird_by_shape')).toBe(false);
      expect(f.trips.hand).toBeNull();
      expect(f.bookDay).toBeNull();
    }
    expect(f.trips.got('dawn_count', 'stops')).toEqual(['0,0']);
  });
});

describe('field trips', () => {
  const setOut = (id: string) => {
    const e = new Expedition(land);
    e.trips.take(id, 0);
    return e;
  };
  const p = land.place('reach');
  const morning = (x: number, z = p.z, hour = 6) => ({ day: 1, season: 'spring' as const, hour, habitat: 'meadow' as const, elevationM: 300, x, z });

  it('count standing still, in different spots, and only at the right hour', () => {
    const e = setOut('dawn_count');
    for (let i = 0; i < 60; i++) e.pass(1, morning(p.x + i * 3));
    expect(e.trips.got('dawn_count', 'stops')).toHaveLength(0);
    const stand = (x: number, hour = 6) => { for (let i = 0; i < 20; i++) e.pass(1, morning(x, p.z, hour)); };
    stand(p.x);
    stand(p.x + 20);
    stand(p.x + 90, 14);
    expect(e.trips.got('dawn_count', 'stops')).toHaveLength(1);
    stand(p.x + 90);
    stand(p.x + 160);
    expect(e.trips.stepDone(TRIPS[0], TRIPS[0].steps[0])).toBe(true);
  });

  it('follow one tree and no other through the year', () => {
    const e = setOut('one_tree');
    const tree = (day: number, x: number, id = 'sugar_maple') => e.observe({ kind: 'flora', id, day, season: seasonOf(day), hour: 10, habitat: 'hardwood', elevationM: 400, x, z: 5 });
    tree(1, 5);
    tree(16, 60);
    tree(17, 5, 'red_spruce');
    expect(e.trips.got('one_tree', 'seasons')).toEqual(['spring']);
    for (const day of [18, 33, 48]) tree(day, 5.5);
    expect(e.trips.status('one_tree')).toBe('done');
    expect(e.pages.map((x) => x.id)).toContain('one_tree');
  });

  it('do not accept a night walk with the compass out', () => {
    const e = setOut('star_walk');
    const sky = (id: string) => e.observe({ ...morning(p.x, p.z, 22), kind: 'sky', id });
    for (const id of ['UMa', 'UMi', 'Leo', 'Boo', 'Vir']) sky(id);
    const farm = land.place('farm');
    const walk = (compassAt: number) => {
      for (let i = 0; i <= 60; i++) e.pass(1, { ...morning(p.x + ((farm.x - p.x) * i) / 60, p.z + ((farm.z - p.z) * i) / 60, 22) }, i === compassAt);
    };
    walk(30);
    expect(e.trips.status('star_walk')).toBe('under_way');
    walk(-1);
    expect(e.trips.status('star_walk')).toBe('done');
  });

  it('each say where they come from, and wait for a season they can be met in', () => {
    for (const t of TRIPS) {
      if (t.programme) expect(t.programme.sources.length, t.id).toBeGreaterThan(0);
      for (const s of t.steps) {
        const ids = s.kind === 'record' || s.kind === 'act' ? (s.ids ?? []) : [];
        if (ids.length) expect(ids.filter((id) => new Expedition(land).logbook.entry(id)).length, `${t.id}.${s.id}`).toBeGreaterThanOrEqual(s.distinct === 'subject' ? Math.min(s.n, ids.length) : 1);
        if (s.after) expect(t.steps.some((x) => x.id === s.after)).toBe(true);
      }
    }
    expect(TRIPS_FOR_BOOK).toBeLessThan(TRIPS.length / 2);
  });
});
