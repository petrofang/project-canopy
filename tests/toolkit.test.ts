import { describe, expect, it } from 'vitest';
import casesData from '../src/data/cases.json';
import toolsData from '../src/data/tools.json';
import { Expedition, type StoryCase } from '../src/nature/Expedition';
import { createValley } from '../src/nature/StreamLine';
import { TOOLS, startingTools } from '../src/nature/Toolkit';
import { TRIPS } from '../src/nature/Trips';

const cases = casesData.cases as unknown as StoryCase[];

/**
 * Every state the story can be in, as the set of cases solved. Only what the rules allow is followed: a case can
 * be finished once its place is known and its tools are in hand.
 */
function explore() {
  const seen = new Map<number, number[]>();
  const queue = [0];
  while (queue.length) {
    const state = queue.pop()!;
    if (seen.has(state)) continue;
    const solved = cases.filter((_, i) => state & (1 << i));
    const tools = new Set<string>([...startingTools(), ...solved.flatMap((c) => c.reward.tool ?? [])]);
    const places = new Set<string>(['reach', 'blowdown', ...solved.flatMap((c) => c.reward.reveals ?? [])]);
    const leads = cases.flatMap((c, i) => {
      if (state & (1 << i)) return [];
      const known = c.requires?.cases ? solved.length >= c.requires.cases && (c.requires.solved ?? []).every((id) => solved.some((s) => s.id === id)) : places.has(c.place);
      return known && (c.requires?.tools ?? []).every((t) => tools.has(t)) ? [i] : [];
    });
    seen.set(state, leads);
    for (const i of leads) queue.push(state | (1 << i));
  }
  return seen;
}

describe('the chain of tools', () => {
  it('always leaves a question the player can finish with what they carry, and usually a choice of two or three', () => {
    const states = explore();
    // One question cannot be finished before winter. It must never be all there is to do.
    const waits = cases.findIndex((c) => c.survey?.some((s) => s.seasons?.length === 1 && c.key?.includes(s.id)));
    expect(cases[waits].id).toBe('leaning_trees');
    const total = (1 << cases.length) - 1;
    expect(states.has(total), 'the whole story can be finished').toBe(true);
    let single = 0;
    for (const [state, leads] of states) {
      if (state === total) continue;
      const left = cases.filter((_, i) => !(state & (1 << i))).map((c) => c.id);
      expect(leads.length, `stuck with ${left.join(', ')} unsolved`).toBeGreaterThan(0);
      if (left.length > 1) expect(leads.some((i) => i !== waits), `nothing to do before winter with ${left.join(', ')} unsolved`).toBe(true);
      if (leads.length === 1 && left.length > 4) single++;
    }
    expect(single / states.size, 'states with only one way forward').toBeLessThan(0.03);
  });

  it('asks for a tool only when some other case has given it, and gives none that is not used twice', () => {
    const start = new Set<string>(startingTools());
    for (const t of toolsData.tools) {
      const given = cases.filter((c) => c.reward.tool === t.id);
      expect(given.length, `${t.id} is given once`).toBe(start.has(t.id) ? 0 : 1);
      const surveys = cases.filter((c) => c.survey?.some((s) => s.tool === t.id)).map((c) => c.id);
      const trips = TRIPS.filter((x) => x.opens.tool === t.id).map((x) => x.id);
      expect(surveys.length + trips.length, `${t.id} is used at ${surveys}`).toBeGreaterThanOrEqual(2);
      expect(given[0]?.survey?.some((s) => s.tool === t.id && given[0].key?.includes(s.id)) ?? false, `${t.id} is needed to earn itself`).toBe(false);
    }
    // Whatever a case cannot be answered without, it says so.
    for (const c of cases) {
      for (const k of c.key ?? []) {
        const task = c.survey!.find((s) => s.id === k);
        expect(task, `${c.id}: ${k}`).toBeDefined();
        const { tool } = task!;
        if (tool) expect(c.requires?.tools, `${c.id} needs ${tool}`).toContain(tool);
      }
      for (const s of c.survey ?? []) {
        if (s.clue) expect(c.clues, `${c.id}: ${s.id}`).toContain(s.clue);
        for (const h of [...(s.for ?? []), ...(s.against ?? [])]) expect(c.hypotheses.map((x) => x.id), `${c.id}: ${s.id}`).toContain(h);
        for (const h of s.against ?? []) expect(c.hypotheses.find((x) => x.id === h)!.correct, `${c.id}: ${s.id} argues against the answer`).toBe(false);
      }
      expect(c.survey!.length, c.id).toBeGreaterThanOrEqual(3);
      expect(c.survey!.length, c.id).toBeLessThanOrEqual(5);
      if (c.requires?.tools?.some((t) => !start.has(t)) && !c.requires.cases) expect(c.tease, `${c.id} says nothing to somebody without the tools`).toBeTruthy();
    }
  });

  it('lets somebody who wanders ahead see a story without letting them read it', () => {
    const { land } = createValley();
    const e = new Expedition(land);
    const seen: string[] = [];
    e.onEvent = (ev) => ev.type === 'case_sealed' && seen.push(`${ev.case.id}: ${ev.missing}`);
    const p = land.place('sugarbush');
    e.arrive('sugarbush', { day: 1, season: 'spring', hour: 10, habitat: 'hardwood', elevationM: 400, x: p.x, z: p.z });
    expect(seen).toEqual(['many_trunks: borer', 'beech_climber: tracks']);
    expect(e.openCases.map((c) => c.id)).not.toContain('many_trunks');
    e.tools.add('borer');
    expect(e.openCases.map((c) => c.id)).toContain('many_trunks');
  });

  it('never takes a tool back from an old save', () => {
    const e = new Expedition(createValley().land);
    const old = { version: 1, logbook: '{"version":1,"entries":{}}', cases: JSON.stringify({ version: 1, cases: { bare_banks: { solved: { hypothesis: 'cut', clues: ['cut_stump'] }, attempts: 1, refuted: [], coreRead: false } } }), tools: ['binoculars', 'loupe'], revealed: ['farm'], visited: ['reach'] };
    e.load(JSON.stringify(old));
    // The lens it had, the tools that used to be free, and what its solved case gives now.
    for (const t of ['binoculars', 'loupe', 'net', 'corer', 'kit'] as const) expect(e.tools.has(t), t).toBe(true);
    expect(e.cases.state('bare_banks').solved).not.toBeNull();
    const again = new Expedition(createValley().land);
    again.load(e.serialize());
    expect([...again.tools]).toEqual([...e.tools]);
    e.load(null, 'sandbox');
    expect(e.tools.size).toBe(TOOLS.length);
    e.load(null, 'naturalist');
    expect([...e.tools]).toEqual(['binoculars', 'net']);
  });
});
