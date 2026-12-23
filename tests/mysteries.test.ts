import { describe, expect, it } from 'vitest';
import { settling } from '../src/nature/Coring';
import { Expedition, FLORA_RECORDS, type StoryCase } from '../src/nature/Expedition';
import { coreOf } from '../src/nature/FieldCore';
import { loadForest, type GrownTree } from '../src/nature/Forest';
import { TreeIndex } from '../src/nature/ForestPlan';
import type { PlaceId } from '../src/nature/Land';
import { SHAPES, type Order, type Predict, type Wait } from '../src/nature/Reasoning';
import { SOUGHT, limbsLivedUnder, remarkOn, type Surroundings } from '../src/nature/Seeking';
import { createValley } from '../src/nature/StreamLine';
import { outwardSigns } from '../src/nature/TreeSigns';
import { scoreMark } from '../src/nature/TreeRings';
import type { Observation, WorldQuery } from '../src/nature/types';
import { SPECIES_HEIGHT } from '../src/world/Landscape';
import { footOf, leanOf } from '../src/world/trees/Posture';
import { CELL, placeCell } from '../src/world/understory/Placement';
import { argue } from './argue';

const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array<ArrayBuffer> };
const { land } = createValley();
const forest = loadForest(new Uint8Array(readFileSync(new URL('../public/data/forest.bin', import.meta.url))).buffer, land);
const index = new TreeIndex(forest.trees);

const at = (place: PlaceId, more: Partial<Observation> = {}): Omit<Observation, 'kind' | 'id'> => {
  const p = land.place(place);
  return { day: 1, season: 'spring', hour: 12, habitat: land.habitatAt(p.x, p.z), elevationM: 400, x: p.x, z: p.z, ...more };
};

/** An expedition standing before one question, with its tools and everything about it found but what a survey measures. */
function before(caseId: string): { e: Expedition; c: StoryCase } {
  const e = new Expedition(land);
  const c = e.cases.get(caseId) as StoryCase;
  for (const t of c.requires?.tools ?? []) e.tools.add(t);
  if (land.places.some((p) => p.id === c.place)) e.arrive(c.place as PlaceId, at(c.place as PlaceId));
  return { e, c };
}
function find(e: Expedition, c: StoryCase, ...ids: string[]): void {
  for (const id of ids) {
    const x = e.logbook.entry(id)!;
    e.observe({ ...at(c.place as PlaceId), kind: x.kind, id });
  }
}

describe('choosing a tree to core', () => {
  const near = (c: StoryCase, reach = 0) => {
    const p = land.place(c.place as PlaceId);
    return forest.trees.filter((t) => t.dbhCm >= 14 && Math.hypot(t.x - p.x, t.z - p.z) < p.radius + reach);
  };
  const cases = () => (new Expedition(land).cases.cases as StoryCase[]).filter((c) => c.core);
  const signs = (t: GrownTree) => outwardSigns(t, index.near(t.x, t.z, 16)).join(' ');
  const share = (list: GrownTree[], c: StoryCase) => list.filter((t) => settling(t, c.core!).length).length / list.length;

  it('is a matter of looking: the trees that show something hold the date far oftener than the rest', () => {
    const telltale: Record<string, RegExp> = { tumbled_slope: /leans to the northwest/, many_trunks: /single root/, ridge_fire: /hollow of bare wood|single root/, broken_tops: /top is gone/ };
    for (const c of cases()) {
      const trees = near(c);
      const [showing, plain] = [trees.filter((t) => telltale[c.id].test(signs(t))), trees.filter((t) => /slim and straight/.test(signs(t)))];
      expect(showing.length, c.id).toBeGreaterThan(12);
      expect(share(showing, c), `${c.id}: of the ${showing.length} that show it`).toBeGreaterThan(0.6);
      expect(share(plain, c), `${c.id}: of the ${plain.length} that show nothing`).toBeLessThan(0.25);
    }
  });

  it('settles the date by any true mark in the wood, and by nothing else', () => {
    const kinds = new Set<string>();
    for (const c of cases()) {
      for (const t of near(c).slice(0, 160)) {
        const { e } = before(c.id);
        const reading = e.bore(t).find((r) => r.case.id === c.id);
        const marks = settling(t, c.core!);
        for (const m of marks) kinds.add(m.kind);
        // Marked where nothing happened, a core dates nothing.
        expect(e.markRing(t, scoreMark(coreOf(t), t.birthYear + 6)).length === 0 || marks.some((m) => Math.abs(m.year - t.birthYear - 6) <= 2)).toBe(true);
        if (!marks.length) {
          expect(reading?.text, `${c.id} ${t.birthYear}`).toMatch(t.birthYear >= c.core!.releaseYears[0] ? /Too young to have seen it/ : /Old enough/);
          continue;
        }
        const f = before(c.id).e;
        expect(f.markRing(t, scoreMark(coreOf(t), marks[0].year)).map((x) => x.id)).toContain(c.id);
        expect(f.cases.state(c.id).coreRead).toBe(true);
      }
    }
    expect([...kinds].sort()).toEqual(['release', 'scar', 'start', 'tilted', 'topped']);
  });

  it('learns from trees that are too young: three of an age date the clearing they grew up in', () => {
    const { e, c } = before('tumbled_slope');
    e.tools.add('borer');
    const young = near(c).filter((t) => t.birthYear >= 1940 && t.birthYear <= 1946 && !settling(t, c.core!).length);
    const [a, b, d] = young;
    const old = near(c).find((t) => t.birthYear < 1900 && !settling(t, c.core!).length)!;
    expect(e.bore(old)[0]).toMatchObject({ settled: false });
    expect(e.bore(a)[0].settled).toBe(false);
    // The same tree twice is still one tree.
    expect(e.bore(a)[0].settled).toBe(false);
    expect(e.bore(b)[0].settled).toBe(false);
    const f = new Expedition(land);
    f.load(e.serialize());
    f.tools.add('borer');
    expect(f.bore(d)[0]).toMatchObject({ settled: true });
    expect(f.cases.state(c.id).coreRead).toBe(true);
    expect(f.bore(d)).toEqual([]);
  });
});

describe('questions with a shape of their own', () => {
  it('are few, and speak only of clues, ideas and tasks that exist', () => {
    const e = new Expedition(land);
    expect(SHAPES.map((s) => s.shape).sort()).toEqual(['doubt', 'join', 'order', 'predict', 'revise', 'wait']);
    for (const s of SHAPES) {
      const c = e.cases.get(s.case) as StoryCase;
      const ideas = c.hypotheses.map((h) => h.id);
      const clues = new Set([...c.clues, 'core']);
      if (s.shape === 'predict') {
        expect(Object.keys(s.expects).sort()).toEqual([...ideas].sort());
        for (const t of s.tests) {
          expect(clues, t.clue).toContain(t.clue);
          for (const [idea, x] of Object.entries(s.expects)) {
            expect(t.options.map((o) => o.id)).toContain(x[t.id]);
            expect(s.why[`${idea}.${t.id}`]).toBeTruthy();
          }
        }
        // Only the right idea may come through every test.
        const survive = Object.entries(s.expects).filter(([, x]) => s.tests.every((t) => x[t.id] === t.seen)).map(([id]) => id);
        expect(survive).toEqual(c.hypotheses.filter((h) => h.correct).map((h) => h.id));
      } else if (s.shape === 'order') {
        for (const card of s.cards) expect(clues, card.clue).toContain(card.clue);
        for (const r of s.rules) for (const id of [r.first, r.then]) expect(s.cards.map((x) => x.id)).toContain(id);
      } else if (s.shape === 'revise') {
        for (const key of Object.keys(s.answers)) expect(clues).toContain(key.includes('.') && ideas.includes(key.split('.')[0]) ? key.slice(key.indexOf('.') + 1) : key);
      } else if (s.shape === 'join') {
        for (const id of [...s.marks.map((m) => m.from), ...Object.keys(s.not)]) expect(e.cases.get(id), id).toBeDefined();
        for (const m of s.marks) expect(c.requires?.solved, 'nobody is asked for a page they may not have').toContain(m.from);
      } else {
        const task = s.shape === 'doubt' ? s.search : s.task;
        expect(c.survey!.map((t) => t.id)).toContain(task);
        expect(c.key).toContain(`survey:${c.id}.${task}`);
      }
      expect(e.reasoning.conclusion(s.case), 'nothing follows from nothing').toBeNull();
    }
  });

  it('predict: an idea falls by what it said itself, and a wrong forecast is argued with, not accepted', () => {
    const { e, c } = before('tumbled_slope');
    const r = e.reasoning;
    const s = r.shape(c.id) as Predict;
    r.act(c.id, 'expect', 'ordinary|direction|northwest');
    expect(r.outcome(s, 'ordinary', 'direction').expected).toBeNull();
    expect(r.thought(c.id).said).toContain('west and northwest');
    r.act(c.id, 'expect', 'ordinary|direction|east');
    r.act(c.id, 'expect', 'hurricane|direction|northwest');
    expect(r.outcome(s, 'ordinary', 'direction').result).toBe('untested');
    e.measure({ ...at('blowdown'), act: 'bearing', value: 318 });
    expect([r.standing(s, 'ordinary'), r.standing(s, 'hurricane')]).toEqual(['fallen', null]);
    find(e, c, 'aligned_deadfalls', 'even_aged_canopy', 'pillow_and_cradle');
    expect(e.conclude(c.id), 'two of its forecasts are still to be made').toBeNull();
    argue(e, c.id);
    expect(e.cases.state(c.id).solved?.hypothesis).toBe('hurricane');
  });

  it('order: takes any order the evidence allows, and says what is wrong with one it does not', () => {
    const { e, c } = before('pine_wood');
    const r = e.reasoning;
    const s = r.shape(c.id) as Order;
    find(e, c, 'stone_wall_large', 'barbed_wire_tree', 'wolf_tree', 'pasture_juniper');
    for (const [i, year] of [1893, 1901].entries()) e.measure({ ...at('erratic'), x: at('erratic').x + i * 9, act: 'bore', value: year });
    for (const id of ['wire', 'wall', 'juniper', 'wolf', 'crowd']) r.act(c.id, 'lay', id);
    r.act(c.id, 'lay', 'pines');
    expect(r.thought(c.id).line, 'a card is only in the hand once its clue is').not.toContain('pines');
    r.act(c.id, 'check', '');
    expect(r.thought(c.id).said).toContain('1874');
    expect(e.conclude(c.id)).toBeNull();
    r.act(c.id, 'down', 'wire');
    r.act(c.id, 'check', '');
    expect(r.thought(c.id).said).toBe(s.holds);
    expect(e.conclude(c.id)?.outcome).toBe('solved');
  });

  it('revise: a first thought is broken by the finds it cannot explain, and is remembered as having been wrong', () => {
    const { e, c } = before('ridge_fire');
    const r = e.reasoning;
    find(e, c, 'coppiced_trunks');
    r.act(c.id, 'first', 'skid');
    find(e, c, 'fire_scar', 'charcoal_soil');
    e.measure({ ...at('ridge'), act: 'corer', value: 4.6 });
    r.act(c.id, 'answer', 'coppiced_trunks');
    expect(r.thought(c.id).said).toContain('does not say which');
    r.act(c.id, 'now', 'fire');
    expect(r.thought(c.id).picks.now, 'not before the first idea has been answered').toBeUndefined();
    r.act(c.id, 'answer', 'fire_scar');
    r.act(c.id, 'answer', 'charcoal_soil');
    r.act(c.id, 'now', 'fire');
    expect(e.conclude(c.id), 'the date is still wanted').toBeNull();
    e.readCore(c.id);
    expect(e.conclude(c.id)?.outcome).toBe('solved');
    expect(e.cases.state(c.id).refuted).toEqual(['skid']);
  });

  it('revise: somebody right the first time still has to answer the likeliest objection', () => {
    const { e, c } = before('ridge_fire');
    find(e, c, 'fire_scar', 'charcoal_soil');
    e.reasoning.act(c.id, 'first', 'fire');
    expect(e.reasoning.rival(e.reasoning.shape(c.id) as never)).toBe('skid');
    expect(e.conclude(c.id)).toBeNull();
  });

  it('doubt: searching counts only when one knows what for, in different places, and claims no more than was done', () => {
    const { e, c } = before('never_cut');
    find(e, c, 'nurse_log', 'stilt_rooted_birch', 'pillow_and_cradle');
    const stand = (k: number) => { for (let i = 0; i < 8; i++) e.pass(1, at('ravine', { x: at('ravine').x + (k % 2 ? 27 : -14), z: at('ravine').z - 40 + k * 27 })); };
    for (let k = 0; k < 4; k++) stand(k);
    expect(e.surveys.count(c.id, 'search')).toBe(0);
    for (const id of ['logs', 'stumps', 'wall', 'rings']) e.reasoning.act(c.id, 'sign', id);
    for (let k = 0; k < 3; k++) stand(k);
    stand(2);
    expect(e.surveys.count(c.id, 'search')).toBe(3);
    stand(3);
    expect(e.surveys.has('survey:never_cut.search')).toBe(true);
    e.measure({ ...at('ravine'), act: 'slope', value: 31 });
    e.measure({ ...at('ravine'), act: 'net', value: 6 });
    e.reasoning.act(c.id, 'say', 'never');
    expect(e.conclude(c.id)).toBeNull();
    e.reasoning.act(c.id, 'say', 'looked');
    expect(e.conclude(c.id)?.outcome).toBe('solved');
  });

  it('wait: leaves two ideas standing until winter, and does not go on asking about them meanwhile', () => {
    const { e, c } = before('leaning_trees');
    const r = e.reasoning;
    const s = r.shape(c.id) as Wait;
    find(e, c, 'flag_trees', 'diapensia');
    for (let i = 0; i < 2; i++) e.measure({ ...at('summit', { x: at('summit').x + i * 9 }), act: 'height', value: 1.4 + i, id: 'flag_trees' });
    e.measure({ ...at('summit'), act: 'bearing', value: 138 });
    const blow = (season: 'summer' | 'winter', from: number) => { for (let i = 0; i < 12; i++) e.pass(1, at('summit', { season, x: at('summit').x + from / 60 }), false, 'fair', { from, ms: 7 }); };
    r.act(c.id, 'strike', 'sun|survey:leaning_trees.bearing');
    expect(r.left(s)).toHaveLength(4);
    r.act(c.id, 'plan', 'winter');
    expect(r.awaiting(c.id), 'not while others are standing').toBeNull();
    r.act(c.id, 'strike', 'air|flag_trees');
    r.act(c.id, 'strike', 'cut|diapensia');
    expect([...r.left(s)].sort()).toEqual([...s.rivals].sort());
    r.act(c.id, 'plan', 'noon');
    expect(r.awaiting(c.id)).toBeNull();
    r.act(c.id, 'plan', 'winter');
    expect(r.awaiting(c.id)).toBe('winter');
    expect(e.leadCase(at('summit').x, at('summit').z)?.id).not.toBe(c.id);
    blow('summer', 300);
    blow('winter', 160);
    expect(e.conclude(c.id)).toBeNull();
    blow('winter', 300);
    expect(e.conclude(c.id)?.outcome).toBe('solved');
  });

  it('comes back from a save half argued, and shrugs off a damaged one', () => {
    const { e, c } = before('ridge_fire');
    find(e, c, 'fire_scar');
    e.reasoning.act(c.id, 'first', 'skid');
    const f = new Expedition(land);
    f.load(e.serialize());
    expect(f.reasoning.thought(c.id)).toEqual(e.reasoning.thought(c.id));
    f.load(JSON.stringify({ version: 2, reasoning: { ridge_fire: { picks: { first: 7 }, line: 'x' }, nowhere: {}, pine_wood: 3 }, cores: { many_trunks: [[1, 2], 'x'], ridge_fire: 4 } }));
    expect(f.reasoning.thought(c.id)).toEqual({ picks: {}, line: [], said: null });
  });
});

describe('readings of water', () => {
  it('are compared only when taken within a day or two of each other, and can be taken again', () => {
    const { e } = before('bare_banks');
    const read = (place: PlaceId, day: number, value: number) => e.measure({ ...at(place, { day }), act: 'net', value });
    read('reach', 1, 6);
    read('falls', 18, 12.5);
    const task = () => e.survey('bare_banks').find((s) => s.task.id === 'shade')!;
    expect([task().done, task().stale]).toEqual([false, true]);
    // The open water again, on the later day: now they stand side by side.
    expect(read('reach', 19, 24).map((x) => [x.task.id, x.done])).toEqual([['open', true], ['shade', true]]);
    expect(task().finding).toBe('Shaded water, 12.5 °C');
    expect(e.surveys.name('survey:bare_banks.open')).toBe('Open water, 24.0 °C');
  });
});

describe('readings of water that come out alike', () => {
  it('say so in the cold months, instead of claiming a difference that is not there', () => {
    const said = (open: number, shaded: number) => {
      const { e } = before('bare_banks');
      e.measure({ ...at('reach'), act: 'net', value: open });
      e.measure({ ...at('falls'), act: 'net', value: shaded });
      return e.surveys.means('survey:bare_banks.shade');
    };
    expect(said(5.6, 2.6)).toMatch(/on the way down to here/);
    expect(said(1.2, 3.4)).toMatch(/^Much alike today/);
  });
});

describe('the last question', () => {
  it('waits for most of the valley, and for the four pages it is made of', () => {
    const e = new Expedition(land);
    const last = e.cases.get('why_the_stream_died') as StoryCase;
    const others = (e.cases.cases as StoryCase[]).filter((c) => c !== last);
    const solved = (ids: string[]) => {
      const f = new Expedition(land);
      f.load(JSON.stringify({ version: 2, tools: ['net', 'kit'], cases: JSON.stringify({ version: 1, cases: Object.fromEntries(ids.map((id) => [id, { solved: { hypothesis: f.cases.get(id)!.hypotheses.find((h) => h.correct)!.id, clues: [] } }])) }) }));
      return f.openCases.some((c) => c.id === last.id);
    };
    const ids = others.map((c) => c.id);
    const needed = last.requires!.solved!;
    const rest = ids.filter((id) => !needed.includes(id));
    expect(solved([...needed, ...rest.slice(0, 7)])).toBe(false);
    expect(solved([...needed, ...rest.slice(0, 8)])).toBe(true);
    expect(solved([...needed.slice(1), ...rest])).toBe(false);
  });
});

describe('looking for small, shy things', () => {
  const here: Surroundings = { habitat: 'hemlock_ravine', season: 'spring', hour: 12, raining: false, tempC: 9, trunks: [], plants: new Set(), log: null };

  it('says what kind of spot it is, and never where the thing is', () => {
    const trunk = (id: string, cm: number, distance = 3) => ({ id, cm, distance });
    expect(remarkOn('lungwort', { ...here, trunks: [trunk('yellow_birch', 60)] })?.key).toBe('giant');
    expect(remarkOn('lungwort', { ...here, trunks: Array.from({ length: 6 }, () => trunk('eastern_hemlock', 60)) })?.key).toBe('needles');
    expect(remarkOn('lungwort', { ...here, habitat: 'hardwood', trunks: [trunk('sugar_maple', 60)] })).toBeNull();
    expect(remarkOn('diapensia', { ...here, habitat: 'krummholz' })?.key).toBe('sheltered');
    expect(remarkOn('diapensia', { ...here, habitat: 'alpine', plants: new Set(['map_lichen']) })?.key).toBe('company');
    expect(remarkOn('pitcher_plant', { ...here, habitat: 'bog', plants: new Set(['cotton_grass']) })?.key).toBe('wet');
    const amphibian = (o: Partial<Surroundings>) => remarkOn('spotted_salamander', { ...here, habitat: 'vernal_pool', ...o })?.key;
    expect([amphibian({}), amphibian({ log: 1.5 }), amphibian({ hour: 22 }), amphibian({ hour: 22, raining: true }), amphibian({ season: 'winter' })]).toEqual(['day', 'log', 'dry', 'rain', 'winter']);
    for (const id of SOUGHT) expect(new Expedition(land).logbook.entry(id), id).toBeDefined();
  });

  it('puts somebody under a few of the rotten limbs every day, and not always the same ones', () => {
    const days = Array.from({ length: 45 }, (_, day) => limbsLivedUnder(day, 7));
    expect(days.every((d) => d.size === 3)).toBe(true);
    for (let i = 0; i < 7; i++) expect(days.filter((d) => d.has(i)).length).toBeGreaterThan(8);
  });

  it('puts lungwort on many of the old broad-leaved trees of the ravine and hardly anywhere on young ones', () => {
    const world: WorldQuery = {
      heightAt: (x, z) => land.height(x, z), waterAt: (x, z) => land.waterAt(x, z), habitatAt: (x, z) => land.habitatAt(x, z),
      treesNear: (x, z, r) => index.near(x, z, r).map((t) => { const [leanX, leanZ] = leanOf(t); return { x: t.x, y: t.y, z: t.z, id: t.id, height: t.scale * (SPECIES_HEIGHT.get(t.id) ?? 20), radius: footOf(t), leanX, leanZ }; }),
    };
    const p = land.place('ravine');
    const wearing = new Set<GrownTree>();
    let patches = 0;
    for (let i = Math.floor((p.x - p.radius) / CELL); i <= (p.x + p.radius) / CELL; i++) {
      for (let j = Math.floor((p.z - p.radius) / CELL); j <= (p.z + p.radius) / CELL; j++) {
        for (const s of placeCell(FLORA_RECORDS, world, i, j).plants) {
          if (FLORA_RECORDS[s.species].id !== 'lungwort' || Math.hypot(s.x - p.x, s.z - p.z) > p.radius) continue;
          patches++;
          wearing.add(index.near(s.x, s.z, 3).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]);
        }
      }
    }
    expect(patches).toBeGreaterThan(35);
    expect(wearing.size).toBeGreaterThan(7);
    for (const t of wearing) expect(/hemlock|spruce|fir|pine/.test(t.id), t.id).toBe(false);
    expect([...wearing].filter((t) => t.dbhCm < 22)).toHaveLength(0);
  });
});
