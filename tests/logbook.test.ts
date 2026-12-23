import { describe, expect, it } from 'vitest';
import speciesData from '../src/data/species.json';
import treesData from '../src/data/trees.json';
import { CORE_CLUE, CaseBook, type CaseRecord } from '../src/nature/CaseFile';
import { leaksName } from '../src/nature/Hints';
import { Logbook, buildCatalogue } from '../src/nature/Logbook';
import { coreFromCase, detectReleases, generateRings, growthChange, scoreMark } from '../src/nature/TreeRings';
import { HABITATS, type Observation } from '../src/nature/types';
import { CASES, EVIDENCE, FAUNA, FLORA, PLACES } from './logbookFixtures';

const book = () => new Logbook(buildCatalogue({ flora: FLORA, fauna: FAUNA, evidence: EVIDENCE, places: PLACES, trees: treesData.trees, gameFlora: speciesData.flora, gameFauna: speciesData.fauna }));

let day = 0;
/** An observation far in time from every other one, unless told otherwise. */
const see = (id: string, over: Partial<Observation> = {}): Observation => ({
  kind: 'flora', id, day: (day += 3), season: 'summer', hour: 10, habitat: 'hardwood', elevationM: 400, x: 0, z: 0, ...over,
});

describe('logbook levels', () => {
  it('deepens a plant record through seasons and stages, not repetition', () => {
    const log = book();
    const first = log.record(see('painted_trillium', { season: 'spring', state: 'in bloom' }))!;
    expect(first).toMatchObject({ isNew: true, levelUp: 'found' });
    const again = log.record(see('painted_trillium', { season: 'spring', state: 'in bloom' }))!;
    expect(again).toMatchObject({ isNew: false, levelUp: null, newFacts: [] });
    const fruit = log.record(see('painted_trillium', { season: 'summer', state: 'in fruit' }))!;
    expect(fruit.levelUp).toBe('studied');
    const fact = FLORA.find((f) => f.id === 'painted_trillium')!.fact;
    expect(fruit.newFacts).toContain(fact);
  });

  it('lets patience reach the top where a species offers no variety', () => {
    const log = book();
    const spec = { ...FLORA[0], id: 'one_note', name: 'One Note', latin: 'Unica nota', seasons: ['spring' as const], habitats: ['bog' as const] };
    const solo = new Logbook(buildCatalogue({ flora: [spec] }));
    for (let i = 0; i < 20; i++) solo.record(see('one_note', { season: 'spring', habitat: 'bog' }));
    expect(solo.level(solo.entry('one_note')!)).toBe('known');
    // Where variety exists, days alone are not enough.
    for (let i = 0; i < 20; i++) log.record(see('painted_trillium', { season: 'spring', habitat: 'spruce_fir' }));
    expect(log.level(log.entry('painted_trillium')!)).not.toBe('known');
  });

  it('keeps evidence at "found" until it helps to solve a case', () => {
    const log = book();
    for (let i = 0; i < 12; i++) log.record(see('cut_stump', { kind: 'evidence', x: i * 100, season: (['spring', 'autumn'] as const)[i % 2] }));
    expect(log.level(log.entry('cut_stump')!)).toBe('found');
    const [credit] = log.creditCase('a_case', ['cut_stump']);
    expect(credit.levelUp).toBe('known');
    expect(log.creditCase('a_case', ['cut_stump'])).toEqual([]);
  });

  it('records a species under either of its ids as one entry', () => {
    const log = book();
    const twins = log.entries.filter((e) => e.aliases.length);
    for (const e of twins) expect(log.entry(e.aliases[0], e.kind)).toBe(e);
    expect(new Set(log.entries.map((e) => e.key)).size).toBe(log.entries.length);
    expect(log.record(see('no_such_thing'))).toBeNull();
  });
});

describe('spam suppression', () => {
  it('ignores the same subject nearby within a short time, including across dawn and between two neighbours', () => {
    const log = book();
    const at = { day: 5, hour: 5.5 };
    log.record(see('painted_trillium', at));
    log.record(see('painted_trillium', { ...at, x: 200 }));
    expect(log.record(see('painted_trillium', { day: 6, hour: 6.5, x: 10 }))?.suppressed).toBe(true);
    expect(log.record(see('painted_trillium', { day: 5, hour: 5.7, x: 205 }))?.suppressed).toBe(true);
    expect(log.dataFor(log.entry('painted_trillium')!)!.count).toBe(2);
    expect(log.record(see('painted_trillium', { day: 6, hour: 12 }))?.suppressed).toBe(false);
  });
});

describe('saving', () => {
  it('round-trips and tolerates damage', () => {
    const log = book();
    log.record(see('painted_trillium', { state: 'in bloom', x: 12, z: -40 }));
    log.record(see('painted_trillium', { season: 'spring', habitat: 'spruce_fir', x: 90 }));
    log.record(see('cut_stump', { kind: 'evidence' }));
    const saved = log.serialize();
    const copy = book();
    expect(copy.load(saved)).toBe(true);
    expect(copy.serialize()).toBe(saved);
    expect(copy.progress()).toEqual(log.progress());

    const hurt = JSON.parse(saved);
    hurt.version = 99;
    hurt.entries['flora:painted_trillium'].hours = 'gone';
    hurt.entries['flora:painted_trillium'].sites = [null, { x: 'a' }, { x: 1, z: 2 }];
    hurt.entries['evidence:cut_stump'] = 7;
    hurt.entries['flora:from_a_later_version'] = { count: 3 };
    expect(copy.load(hurt)).toBe(true);
    expect(copy.dataFor(copy.entry('painted_trillium')!)!.sites).toHaveLength(1);
    expect(copy.level(copy.entry('cut_stump')!)).toBe('unknown');
    expect(copy.serialize()).toContain('from_a_later_version');
    expect(copy.load('{nonsense')).toBe(false);
    expect(copy.load(null)).toBe(false);
  });
});

describe('hints', () => {
  it('never leak a name, in any habitat', () => {
    const log = book();
    const hard = HABITATS.flatMap((h) => {
      const word = h.split('_')[0];
      return FLORA.slice(0, 1).map((f) => ({ ...f, id: `${h}_thing`, name: `${word} spring dusk tree`, latin: `Habitans ${h}`, habitats: [h] }));
    });
    const all = [...log.entries, ...buildCatalogue({ flora: hard })];
    for (const e of all) {
      const hint = log.hint(e);
      expect(hint.length, e.id).toBeGreaterThan(20);
      expect(leaksName(hint, [e.name, e.latin ?? '', e.id]), `${e.name}: ${hint}`).toBe(false);
    }
  });

  it('offers what could be found here and now first', () => {
    const log = book();
    const [top] = log.hints({ habitat: 'spruce_fir', season: 'spring', hour: 10 });
    const e = log.entry(top.key)!;
    expect(top.now).toBe(true);
    expect(e.habitats).toContain('spruce_fir');
    expect(e.seasons).toContain('spring');
  });

  it('speaks of the place and hour the player is in', () => {
    const log = book();
    const [top] = log.hints({ habitat: 'hemlock_ravine', season: 'summer', hour: 19, group: 'bird' });
    expect(top.text).toMatch(/at dusk in the hemlock ravine/);
  });
});

describe('cases', () => {
  const [storm] = CASES;
  const found = (log: Logbook, ids: string[]) => ids.forEach((id) => log.record(see(id, { kind: log.entry(id)!.kind, x: 1000, z: 1000 })));

  it('solves a case end to end: gather, argue wrongly, learn, answer, get the reward', () => {
    const log = book();
    const cases = new CaseBook(CASES, log);
    expect(cases.progress(storm.id).status).toBe('unopened');
    found(log, ['pillow_and_cradle']);
    expect(cases.progress(storm.id).status).toBe('open');
    expect(cases.submit(storm.id, 'wind', ['pillow_and_cradle']).outcome).toBe('not_ready');
    found(log, ['aligned_deadfalls', 'snapped_trunk']);
    expect(cases.progress(storm.id).status).toBe('ready');
    expect(cases.submit(storm.id, 'wind', ['aligned_deadfalls']).outcome).toBe('unsupported');

    const wrong = cases.submit(storm.id, 'loggers', ['snapped_trunk', 'pillow_and_cradle']);
    expect(wrong.outcome).toBe('wrong');
    expect(wrong.feedback).toContain('saw');
    expect(wrong.clues.map((c) => c.bearing)).toEqual(['contradicts', 'contradicts']);
    expect(wrong.unexplained.join(' ')).toContain('aligned deadfalls');
    expect(cases.state(storm.id)).toMatchObject({ solved: null, refuted: ['loggers'], attempts: 1 });

    const right = cases.submit(storm.id, 'wind', ['pillow_and_cradle', 'aligned_deadfalls']);
    expect(right.outcome).toBe('solved');
    expect(right.explanation).toBe(storm.explanation);
    expect(right.reward).toEqual(storm.reward);
    expect(right.credited.map((c) => c.entry.id)).toEqual(['pillow_and_cradle', 'aligned_deadfalls']);
    expect(log.level(log.entry('pillow_and_cradle')!)).toBe('studied');
    expect(log.level(log.entry('snapped_trunk')!)).toBe('found');

    const copy = new CaseBook(CASES, log);
    expect(copy.load(cases.serialize())).toBe(true);
    expect(copy.progress(storm.id).status).toBe('solved');
    // Answering again changes nothing and credits nothing.
    expect(copy.submit(storm.id, 'wind', ['pillow_and_cradle', 'aligned_deadfalls']).credited).toEqual([]);
  });

  it('can solve every case from its own clues, even one with a single clue', () => {
    const one: CaseRecord = { ...storm, id: 'one', clues: ['cut_stump'], hypotheses: [{ id: 'saw', text: '', correct: true, feedback: 'Yes.', contradictedBy: [] }] };
    for (const c of [...CASES, one]) {
      const log = book();
      const cases = new CaseBook([c], log);
      found(log, c.clues);
      expect(cases.submit(c.id, c.hypotheses.find((h) => h.correct)!.id, c.clues).outcome, c.id).toBe('solved');
    }
  });

  it('only counts clues recorded at the place itself', () => {
    const log = book();
    const cases = new CaseBook(CASES, log);
    storm.clues.forEach((id) => log.record(see(id, { kind: 'evidence', x: -900, z: 0 })));
    expect(cases.progress(storm.id).found).toEqual([]);
  });

  it('lets a tree core argue against an idea once it has been read', () => {
    const log = book();
    const cases = new CaseBook(CASES, log);
    found(log, ['aligned_deadfalls', 'pillow_and_cradle', 'snapped_trunk']);
    expect(cases.submit(storm.id, 'ordinary', ['snapped_trunk', CORE_CLUE]).outcome).toBe('unsupported');
    cases.readCore(storm.id);
    const v = cases.submit(storm.id, 'ordinary', ['snapped_trunk', CORE_CLUE]);
    expect(v.clues.find((c) => c.id === CORE_CLUE)?.bearing).toBe('contradicts');
  });
});

describe('tree rings', () => {
  const spec = { species: 'eastern_hemlock', ageYears: 156, coreYear: 2025, events: [{ year: 1939, kind: 'release' as const }], seed: 5 };

  it('shows a release as a sustained doubling of growth, and nothing of the kind without one', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { rings } = generateRings({ ...spec, seed });
      expect(rings).toHaveLength(156);
      expect(rings.at(-1)!.year).toBe(2025);
      const years = detectReleases(rings);
      expect(years, `seed ${seed}`).toHaveLength(1);
      expect(Math.abs(years[0] - 1939)).toBeLessThanOrEqual(3);
      const calm = generateRings({ ...spec, seed, events: [] });
      expect(detectReleases(calm.rings)).toEqual([]);
    }
  });

  it('shows both releases of a tree freed twice', () => {
    const core = generateRings(coreFromCase({ rings: 180, releaseYears: [1880, 1948] }, 'twice'));
    for (const y of [1880, 1948]) expect(growthChange(core.rings, core.rings.findIndex((r) => r.year === y))).toBeGreaterThan(1);
  });

  it('scores the marked ring and points the way without giving the year away', () => {
    const core = generateRings(spec);
    expect(scoreMark(core, 1939)).toMatchObject({ hit: true, score: 1, offset: 0 });
    expect(scoreMark(core, 1941).hit).toBe(true);
    const early = scoreMark(core, 1932);
    expect(early).toMatchObject({ hit: false, score: 0 });
    expect(early.feedback).not.toContain('1939');
  });
});
