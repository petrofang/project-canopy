import { describe, expect, it } from 'vitest';
import { Expedition, type ExpeditionEvent } from '../src/nature/Expedition';
import { Land, type PlaceId } from '../src/nature/Land';
import { TOOLS } from '../src/nature/Toolkit';
import type { Observation, SubjectKind } from '../src/nature/types';

const land = new Land(() => 0, (x) => Math.abs(x));

/** Records a subject at a place, a few metres from its centre. */
function see(e: Expedition, id: string, place: PlaceId, day = 20, hour = 10): void {
  const entry = e.logbook.entry(id)!;
  const p = land.place(place);
  const o: Observation = { kind: entry.kind as SubjectKind, id, day, season: 'summer', hour, habitat: 'hardwood', elevationM: 400, x: p.x + 4, z: p.z + 3 };
  e.observe(o);
}

/** Does the measuring part of a site's survey. */
function measure(e: Expedition, id: string): void {
  for (const { task } of e.survey(id)) {
    const p = land.places.find((q) => q.id === (task.at ?? e.cases.get(id)!.place))!;
    if (task.act === 'core') e.readCore(id);
    else if (task.act === 'listen') {
      for (let i = 0; i < 30; i++) e.pass(1, { day: 3, season: 'spring', hour: 21, habitat: 'vernal_pool', elevationM: 400, x: p.x, z: p.z });
    } else if (task.act) {
      for (let i = 0; i < (task.n ?? 1); i++) e.measure({ act: task.act, value: task.aim ?? 30, id: task.ids?.[i % task.ids.length], distanceM: task.far ?? 2, means: task.means, day: 3, season: 'summer', hour: 12, habitat: task.habitats?.[0] ?? 'hardwood', elevationM: 400, x: p.x + i * 5, z: p.z });
    }
  }
}

/** Solves a case honestly: finds all its clues in place, measures what needs measuring, then argues the right answer. */
function play(e: Expedition, id: string): void {
  const c = e.cases.get(id)!;
  const place = land.places.find((p) => p.id === c.place);
  measure(e, id);
  for (const k of c.clues) if (!k.startsWith('survey:') && !e.logbook.isFound(k, c.place)) see(e, k, (place?.id ?? 'reach') as PlaceId);
  const right = c.hypotheses.find((h) => h.correct)!;
  expect(e.solve(id, right.id, c.clues).outcome, id).toBe('solved');
}

describe('expedition', () => {
  it('can be played from the first case to the last', () => {
    const e = new Expedition(land);
    const events: ExpeditionEvent[] = [];
    e.onEvent = (ev) => events.push(ev);
    for (let guard = 0; guard < 40; guard++) {
      const next = e.openCases.find((c) => !e.cases.state(c.id).solved);
      if (!next) break;
      play(e, next.id);
    }
    expect(e.solvedCount).toBe(e.cases.cases.length);
    expect(e.tools.size).toBe(TOOLS.length);
    expect(e.revealed.size).toBe(land.places.length);
    expect(e.pages.at(-1)!.text).toContain('Maren Thorne');
    expect(events.filter((x) => x.type === 'case_solved')).toHaveLength(e.cases.cases.length);
    expect(events.some((x) => x.type === 'rank')).toBe(true);
  });

  it('announces a case when its first clue is found and again when it can be answered', () => {
    const e = new Expedition(land);
    const seen: string[] = [];
    e.onEvent = (ev) => { if (ev.type === 'case_open' || ev.type === 'case_ready') seen.push(`${ev.type}:${ev.case.id}`); };
    see(e, 'cut_stump', 'reach');
    see(e, 'logging_road', 'reach');
    see(e, 'logging_road', 'reach', 24);
    // Two clues, but nobody has yet put a thermometer in the water.
    expect(seen).toEqual(['case_open:bare_banks']);
    measure(e, 'bare_banks');
    expect(seen).toEqual(['case_open:bare_banks', 'case_ready:bare_banks']);
  });

  it('refuses a guess that the evidence contradicts, and gives nothing for it', () => {
    const e = new Expedition(land);
    see(e, 'cut_stump', 'reach');
    see(e, 'logging_road', 'reach');
    measure(e, 'bare_banks');
    const v = e.solve('bare_banks', 'beaver', ['cut_stump', 'logging_road']);
    expect(v.outcome).toBe('wrong');
    expect(v.clues.every((c) => c.bearing === 'contradicts')).toBe(true);
    expect([...e.tools]).toEqual(['binoculars', 'net']);
  });

  it('keeps the last question back until most of the valley has been read', () => {
    const e = new Expedition(land);
    expect(e.openCases.some((c) => c.id === 'why_the_stream_died')).toBe(false);
  });

  it('survives saving, loading and damaged saves', () => {
    const e = new Expedition(land);
    play(e, 'bare_banks');
    const f = new Expedition(land);
    const events: ExpeditionEvent[] = [];
    f.onEvent = (ev) => events.push(ev);
    f.load(e.serialize());
    expect(f.solvedCount).toBe(1);
    expect(f.tools.has('corer')).toBe(true);
    expect(f.revealed.has('farm')).toBe(true);
    expect(f.rank).toEqual(e.rank);
    expect(events).toEqual([]);
    for (const bad of [null, '', '{', '[]', '{"tools":7,"revealed":["nowhere"]}']) {
      const g = new Expedition(land);
      g.load(bad);
      expect([...g.revealed]).toEqual(['reach', 'blowdown']);
    }
  });
});
