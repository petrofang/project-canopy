import { describe, expect, it } from 'vitest';
import { surveySite } from './surveySite';
import { Expedition } from '../src/nature/Expedition';
import { MARK_SHEETS } from '../src/nature/FieldMarks';
import { leaksName } from '../src/nature/Hints';
import { FieldGuide, Sightings, canonPart, clarity, whenHolds, type Kind, type Look } from '../src/nature/Identify';
import { Land, type PlaceId } from '../src/nature/Land';
import type { Observation, SubjectKind } from '../src/nature/types';
import type { Season } from '../src/sim/Types';

const land = new Land(() => 0, (x) => Math.abs(x));
const fresh = () => new Expedition(land);
const { guide, logbook } = fresh();
/** Every animal that can be met and watched; stream life is named in the tray instead. */
const FAUNA = logbook.entries.filter((e) => e.kind === 'fauna' && e.group !== 'stream_life');

const glance = (o: Partial<Look> = {}): Look => ({ distanceM: 6, seeing: { power: 1 }, light: 1, elevation: 0, facing: 0, state: 'perched', season: 'summer', hour: 10, ...o });
const sighting = (id: string, o: Partial<Observation> = {}): Observation => ({ kind: 'fauna', id, day: 20, season: 'summer', hour: 10, habitat: 'hardwood', elevationM: 400, x: 0, z: 0, ...o });
const shown = (id: string, look: Look) => guide.sheet(id).marks.filter((m) => clarity(m, look, guide.kind(id)!, guide.sheet(id).shows) > 0).map((m) => m.id);

describe('field marks', () => {
  it('describe every animal in the valley, without giving away its name', () => {
    const sheets = new Map(MARK_SHEETS.map((s) => [s.id, s]));
    for (const id of ['hermit_thrush', 'garden_orbweaver', 'brook_trout', 'monarch_butterfly']) expect(sheets.has(id), id).toBe(true);
    for (const e of FAUNA) {
      const raw = sheets.get(e.id);
      expect(raw, `${e.id} has marks`).toBeDefined();
      expect(raw!.marks.length, e.id).toBeGreaterThanOrEqual(4);
      expect(raw!.marks.length, e.id).toBeLessThanOrEqual(7);
      expect(raw!.sources?.length, e.id).toBeGreaterThan(0);
      const noun = e.name.toLowerCase().split(/[\s-]+/).at(-1)!;
      for (const m of raw!.marks) expect(m.text.toLowerCase().split(/[^a-z]+/).includes(noun), `${e.name}: ${m.text}`).toBe(false);
      for (const l of raw!.lookalikes) {
        for (const by of l.by ?? []) expect(raw!.marks.some((m) => m.id === by), `${e.id} / ${l.id} / ${by}`).toBe(true);
        expect(l.tell.toLowerCase().includes(noun) && !guide.kind(l.id)?.name.toLowerCase().includes(noun), `${e.name}: ${l.tell}`).toBe(false);
      }
    }
  });

  it('show only when near enough, from the right side, in enough light', () => {
    expect(shown('hermit_thrush', glance({ distanceM: 3 }))).toContain('eye');
    expect(shown('hermit_thrush', glance({ distanceM: 30 }))).not.toContain('eye');
    expect(shown('hermit_thrush', glance({ distanceM: 60, seeing: { power: 6 } }))).toContain('eye');
    expect(shown('hermit_thrush', glance({ facing: 1 }))).toEqual(expect.arrayContaining(['breast']));
    expect(shown('hermit_thrush', glance({ facing: -1 }))).toEqual(expect.arrayContaining(['tail', 'back']));
    expect(shown('hermit_thrush', glance({ facing: -1 }))).not.toContain('breast');
    // By moonlight there is a shape, but no telling rust from brown.
    const night = shown('hermit_thrush', glance({ light: 0.12, distanceM: 10 }));
    expect(night).toContain('size');
    expect(night).not.toContain('tail');
  });

  it('wait for the right behaviour, season and sex', () => {
    expect(shown('dark_eyed_junco', glance({ facing: -1 }))).not.toContain('tail');
    expect(shown('dark_eyed_junco', glance({ facing: -1, state: 'fleeing' }))).toContain('tail');
    expect(shown('white_tailed_deer', glance({ facing: -1, distanceM: 20, state: 'fleeing' }))).toContain('tail');
    expect(shown('american_pipit', glance())).toContain('bob');
    expect(shown('snowshoe_hare', glance({ season: 'winter' }))).toContain('coat_winter');
    expect(shown('snowshoe_hare', glance())).not.toContain('coat_winter');
    expect(shown('hermit_thrush', glance({ state: 'singing' }))).toContain('voice');
    expect(shown('hermit_thrush', glance({ state: 'heard', byEar: true, distanceM: 60 }))).toEqual(['voice']);
    expect(shown('belted_kingfisher', glance({ facing: 1 }))).toContain('belly');
    expect(whenHolds('female', glance(), 'bird')).toBe(false);
    expect(whenHolds('male, summer or autumn', glance({ season: 'winter' }), 'mammal')).toBe(false);
    expect(whenHolds('when wet and shiny', glance(), 'amphibian')).toBe(true);
  });

  it('can always be seen well enough, some time, to rule out every other choice', () => {
    const states = ['perched', 'in flight', 'singing', 'foraging', 'walking', 'fleeing', 'swimming', 'resting', 'climbing', 'basking'];
    for (const e of FAUNA) {
      for (const season of e.seasons) {
        const seen = new Set<string>();
        for (const state of states) for (const facing of [1, 0, -1]) for (const elevation of [-0.5, 0, 0.6]) for (const id of shown(e.id, glance({ state, facing, elevation, season, distanceM: 1.6 }))) seen.add(id);
        for (const habitat of e.habitats) {
          const choices = guide.choices(e.id, { habitat, season, seen: [] });
          expect(guide.settled(e.id, [...seen], choices), `${e.id} in ${habitat}, ${season}: ${choices}`).toBe(true);
        }
      }
    }
  });
});

describe('choices', () => {
  it('always hold the right answer, and a fair rival unless nothing else looks like it', () => {
    for (const e of FAUNA) {
      const all = guide.sheet(e.id).marks.map((m) => m.id);
      for (const season of e.seasons) for (const habitat of e.habitats) for (const seen of [[], all.slice(-1), all]) {
        const c = guide.choices(e.id, { habitat, season, seen });
        expect(c, e.id).toContain(e.id);
        expect(c.length, e.id).toBeLessThanOrEqual(4);
        if (c.length === 1) expect(guide.sheet(e.id).unmistakable, `${e.id} ${habitat} ${season}`).toBe(true);
        for (const wrong of c) if (wrong !== e.id) expect(guide.question(e.id, wrong, all)?.text, `${e.id} taken for ${wrong}`).toBeTruthy();
      }
    }
  });

  it('need no quiz for a moose, and a hard look for a thrush', () => {
    expect(guide.choices('moose', { habitat: 'bog', season: 'summer', seen: ['size'] })).toEqual(['moose']);
    const thrushes = guide.choices('hermit_thrush', { habitat: 'hardwood', season: 'summer', seen: ['size'] });
    expect(thrushes).toEqual(expect.arrayContaining(['veery', 'wood_thrush']));
    expect(guide.settled('hermit_thrush', ['size'], thrushes)).toBe(false);
    expect(guide.lookAgain('hermit_thrush', ['size'], thrushes)).toContain('tail');
    expect(guide.settled('hermit_thrush', ['tail', 'breast', 'eye'], thrushes)).toBe(true);
    expect(guide.evidence('hermit_thrush', ['tail', 'breast'], 'hermit_thrush').score).toBeGreaterThan(guide.evidence('hermit_thrush', ['tail', 'breast'], 'veery').score);
  });

  it('by ear, are animals with voices', () => {
    for (const id of guide.choices('spring_peeper', { habitat: 'vernal_pool', season: 'spring', seen: ['voice'] })) expect(guide.sheet(id).marks.some((m) => canonPart(m.part) === 'voice'), id).toBe(true);
  });

  it('do not name the animal when saying where to look again', () => {
    for (const e of FAUNA) for (const part of guide.lookAgain(e.id, [], guide.choices(e.id, { habitat: e.habitats[0], season: e.seasons[0], seen: [] }))) expect(leaksName(part, [e.name, e.latin ?? '']), `${e.name}: ${part}`).toBe(false);
  });
});

describe('an animal nobody has described', () => {
  const plain: Kind = { id: 'snow_bunting', name: 'Snow Bunting', latin: 'Plectrophenax nivalis', group: 'bird', lengthCm: 16, habitats: ['alpine'], seasons: ['winter'], colors: { main: '#fff', second: '#fff', accent: '#000' }, idTips: 'White wings flash in flight, rusty crown, and a small orange bill.', call: null };

  it('falls back to its identification tips, and survives a careless file', () => {
    const g = new FieldGuide([plain]);
    expect(g.sheet('snow_bunting').marks.map((m) => canonPart(m.part))).toEqual(expect.arrayContaining(['wing', 'crown', 'bill', 'size']));
    const messy = new FieldGuide([plain, guide.kind('american_pipit')!], [{ id: 'snow_bunting', marks: [{ text: 'white wings' }, { part: 'wing', text: '' }, null], lookalikes: [{ id: 'american_pipit' }, { id: 'gone', tell: 'x' }] } as never, { id: 'unheard_of', marks: [] } as never]);
    expect(messy.sheet('snow_bunting').marks.map((m) => m.text)).toEqual(['white wings', 'about sparrow-sized']);
    expect(messy.choices('snow_bunting', { habitat: 'alpine', season: 'winter', seen: [] })).toEqual(expect.arrayContaining(['snow_bunting', 'american_pipit']));
  });
});

describe('sightings', () => {
  it('add up over several glimpses, and keep every place', () => {
    const s = new Sightings(guide);
    s.note(sighting('veery'), ['size']);
    s.note(sighting('veery', { hour: 10.1, x: 5 }), ['back', 'nonsense']);
    s.note(sighting('veery', { day: 22, x: 300 }), ['eye']);
    expect(s.list()).toHaveLength(1);
    expect(s.get('veery')).toMatchObject({ marks: ['size', 'back', 'eye'], times: 2 });
    expect(s.get('veery')!.seen).toHaveLength(2);
  });

  it('ink the right name, pencil a wrong one, and question it once a mark argues back', () => {
    const e = fresh();
    e.sightings.note(sighting('hermit_thrush'), ['size']);
    expect(e.identify('hermit_thrush', 'veery').outcome).toBe('pencilled');
    expect(e.sightings.question('hermit_thrush')).toBeNull();
    expect(e.logbook.level(e.logbook.entry('hermit_thrush')!)).toBe('unknown');
    expect(e.logbook.level(e.logbook.entry('veery')!)).toBe('unknown');
    e.sightings.note(sighting('hermit_thrush', { hour: 10.2 }), ['tail']);
    expect(e.sightings.question('hermit_thrush')!.text).toBe('You wrote veery. This tail is redder than the back, and the breast spots are bold.');
    expect(e.sightings.choices('hermit_thrush')).toContain('veery');
    expect(e.identify('hermit_thrush', null).outcome).toBe('unsure');
    expect(e.identify('hermit_thrush', 'hermit_thrush').outcome).toBe('inked');
    expect(e.logbook.level(e.logbook.entry('hermit_thrush')!)).toBe('found');
    expect(e.sightings.list()).toEqual([]);
    expect(e.sightings.known('hermit_thrush')?.mistakenFor).toBe('veery');
  });

  it('remember the sexes and ages met', () => {
    const e = fresh();
    e.sightings.note(sighting('bobolink'), ['size']);
    e.identify('bobolink', 'bobolink');
    expect(e.sightings.meet('bobolink', ['size', 'nape'])).toEqual(['male']);
    expect(e.sightings.meet('bobolink', ['belly'])).toEqual([]);
  });

  it('survive saving, and leave old saves and damaged ones unharmed', () => {
    const e = fresh();
    e.observe(sighting('moose'));
    e.sightings.note(sighting('american_mink', { means: 'glasses', distanceM: 12, state: 'walking' }), ['chin']);
    e.identify('american_mink', 'fisher');
    const f = fresh();
    f.load(e.serialize());
    expect(f.sightings.get('american_mink')).toEqual(e.sightings.get('american_mink'));
    const old = JSON.parse(e.serialize());
    delete old.sightings;
    const g = fresh();
    g.load(JSON.stringify(old));
    expect(g.sightings.list()).toEqual([]);
    expect(g.logbook.level(g.logbook.entry('moose')!)).toBe('found');
    for (const bad of ['{', '7', '{"open":[{"id":"unicorn"},{"id":"moose","seen":[{"x":"a"}]},{"id":"moose","marks":4,"seen":[{"x":1,"z":2,"day":3}],"guess":"unicorn"}],"familiar":[1]}']) {
      const s = new Sightings(guide);
      s.load(bad);
      expect(s.list().every((o) => o.id === 'moose' && o.marks.length === 0 && o.guess === null)).toBe(true);
    }
  });
});

describe('cases', () => {
  it('can all be solved when every animal has to be named by hand, even back at camp', () => {
    const e = fresh();
    for (let guard = 0; guard < 40; guard++) {
      const c = e.openCases.find((k) => !e.cases.state(k.id).solved);
      if (!c) break;
      const place = land.places.find((p) => p.id === c.place);
      surveySite(e, land, c.id);
      for (const id of c.clues) {
        // Measurements are nobody's entry in the logbook.
        if (id.startsWith('survey:')) continue;
        const entry = logbook.entry(id)!;
        const at = land.place((place?.id ?? 'reach') as PlaceId);
        const season = (entry.seasons[0] ?? 'summer') as Season;
        const o: Observation = { kind: entry.kind as SubjectKind, id: entry.id, day: 20, season, hour: 10, habitat: entry.habitats[0] ?? 'hardwood', elevationM: 400, x: at.x + 4, z: at.z + 3 };
        if (entry.kind !== 'fauna' || entry.group === 'stream_life') e.observe(o);
        else if (!logbook.entry(id) || !e.logbook.isFound(id, c.place)) {
          e.sightings.note(o, []);
          expect(e.sightings.choices(entry.id)).toContain(entry.id);
          e.identify(entry.id, entry.id);
          expect(e.logbook.isFound(id, c.place), id).toBe(true);
        }
      }
      expect(e.solve(c.id, c.hypotheses.find((h) => h.correct)!.id, c.clues).outcome, c.id).toBe('solved');
    }
    expect(e.solvedCount).toBe(17);
  });
});
