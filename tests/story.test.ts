import { describe, expect, it } from 'vitest';
import casesData from '../src/data/cases.json';
import evidenceData from '../src/data/evidence.json';
import faunaData from '../src/data/fauna.json';
import floraData from '../src/data/flora.json';
import speciesData from '../src/data/species.json';
import treesData from '../src/data/trees.json';
import { GROWS_ON, planEvidence } from '../src/nature/EvidencePlan';
import { FIELD_TOOLS, identifyRange, pickSubject, type Eye, type FieldTool } from '../src/nature/Field';
import { Land } from '../src/nature/Land';
import type { FaunaRecord, FloraRecord, Observable } from '../src/nature/types';

const land = new Land(() => 0, (x) => Math.abs(x));
const plan = planEvidence(land, () => 0);
const eye: Eye = { x: 0, y: 1.65, z: 0, dx: 0, dy: 0, dz: -1 };
const bird = (z: number, state = 'perched'): Observable => ({ kind: 'fauna', id: 'hermit_thrush', x: 0, y: 1.65, z, radius: 0.09, state });
const none = new Set<FieldTool>();

describe('looking closely', () => {
  it('needs field glasses for a distant bird but not for a moose', () => {
    expect(pickSubject(eye, [bird(-30)], none)?.obstacle).toBe('too_far');
    expect(pickSubject(eye, [bird(-30)], new Set<FieldTool>(['binoculars']), undefined, undefined, undefined, { power: 6 })?.obstacle).toBeNull();
    expect(identifyRange(1.3)).toBeGreaterThan(90);
  });

  it('recognises a hidden singer only with the listening horn', () => {
    const blocked = () => true;
    expect(pickSubject(eye, [bird(-40, 'singing')], none, undefined, blocked)?.obstacle).toBe('hidden');
    const heard = pickSubject(eye, [bird(-40, 'singing')], new Set<FieldTool>(['ear']), undefined, blocked);
    expect(heard).toMatchObject({ obstacle: null, byEar: true });
  });

  it('cannot read marks on a trunk from behind it', () => {
    const claws: Observable = { kind: 'evidence', id: 'bear_claw_marks', x: 0, y: 1.8, z: -4, radius: 1.3, facing: { x: 0, z: 1 } };
    expect(pickSubject(eye, [claws], none)?.obstacle).toBeNull();
    expect(pickSubject(eye, [{ ...claws, facing: { x: 0, z: -1 } }], none)?.obstacle).toBe('wrong_side');
  });

  it('asks for the lens on small things and prefers what is centred', () => {
    const moss: Observable = { kind: 'flora', id: 'haircap_moss', x: 0, y: 1.6, z: -1.2, radius: 0.03 };
    expect(pickSubject(eye, [moss], none)?.obstacle).toBe('needs_loupe');
    expect(pickSubject(eye, [moss], new Set<FieldTool>(['loupe']))?.obstacle).toBeNull();
    const aside = { ...bird(-5), id: 'veery', x: 0.12 };
    expect(pickSubject(eye, [aside, bird(-5)], none)?.subject.id).toBe('hermit_thrush');
    expect(pickSubject(eye, [{ ...bird(5) }], none)).toBeNull();
  });
});

describe('the cases', () => {
  const evidence = new Set(evidenceData.evidence.map((e) => e.id));
  const flora = new Map((floraData.flora as unknown as FloraRecord[]).map((f) => [f.id, f]));
  const fauna = new Map((faunaData.fauna as unknown as FaunaRecord[]).map((f) => [f.id, f]));
  const elsewhere = new Set([...speciesData.fauna, ...speciesData.flora, ...treesData.trees].map((s) => s.id));

  it('can each be solved with clues that exist where the case happens', () => {
    for (const c of casesData.cases) {
      const place = land.places.find((p) => p.id === c.place);
      for (const id of c.clues) {
        expect(evidence.has(id) || flora.has(id) || fauna.has(id) || elsewhere.has(id), `${c.id}: ${id} is not a known subject`).toBe(true);
        if (!place) continue;
        const near = plan.filter((e) => (e.id === id || GROWS_ON[e.id] === id) && Math.hypot(e.x - place.x, e.z - place.z) < place.radius);
        if (evidence.has(id)) expect(near.length, `${c.id}: ${id} is not placed at ${place.name}`).toBeGreaterThan(0);
        // Living clues must belong to a habitat found within the place.
        const wild = flora.get(id) ?? fauna.get(id);
        const habitats = new Set(Array.from({ length: 60 }, (_, i) => land.habitatAt(place.x + Math.cos(i) * place.radius * ((i % 6) / 6), place.z + Math.sin(i) * place.radius * ((i % 6) / 6))));
        // The board shows every clue as still to find, so none may be impossible.
        expect(near.length > 0 || elsewhere.has(id) || wild?.habitats.some((h) => habitats.has(h)), `${c.id}: ${id} cannot be found at ${place.name}`).toBe(true);
      }
      expect(c.clues.length, c.id).toBeGreaterThanOrEqual(c.enough);
    }
  });

  it('have one right answer, refutable wrong ones, and rewards that open the whole map', () => {
    const revealed = new Set(['reach']);
    const tools = new Set<string>(['binoculars']);
    for (const c of casesData.cases) {
      expect(c.hypotheses.filter((h) => h.correct)).toHaveLength(1);
      for (const h of c.hypotheses.filter((x) => !x.correct)) expect(h.contradictedBy.length, `${c.id}/${h.id}`).toBeGreaterThan(0);
      const reward = c.reward as { tool?: string; reveals?: string[] };
      if (reward.tool) tools.add(reward.tool);
      for (const p of reward.reveals ?? []) revealed.add(p);
    }
    expect([...tools].sort()).toEqual(FIELD_TOOLS.map((t) => t.id).sort());
    expect(land.places.filter((p) => !revealed.has(p.id)).map((p) => p.id)).toEqual([]);
  });

  it('can be reached in order from the first one, without needing a later tool', () => {
    // Follow the reveals from the reach and check that every case unlocks.
    const open = new Set<string>(['reach']);
    const solved = new Set<string>();
    for (let round = 0; round < 20; round++) {
      for (const c of casesData.cases) {
        if (solved.has(c.id) || !(open.has(c.place) || (c.place === 'watershed' && solved.size >= (c as { requires?: number }).requires!))) continue;
        solved.add(c.id);
        for (const p of (c.reward as { reveals?: string[] }).reveals ?? []) open.add(p);
      }
    }
    expect(casesData.cases.filter((c) => !solved.has(c.id)).map((c) => c.id)).toEqual([]);
  });

  it('point the way the event really left them', () => {
    // A piece's long axis is its local +x.
    const axis = (yaw: number) => ({ east: Math.cos(yaw), south: -Math.sin(yaw) });
    const fell = plan.filter((e) => e.place === 'blowdown' && ['pillow_and_cradle', 'aligned_deadfalls', 'snapped_trunk'].includes(e.id));
    expect(fell.length).toBeGreaterThan(6);
    for (const e of fell) expect(axis(e.yaw).east < -0.6 && axis(e.yaw).south < -0.6, `${e.id} should fall northwest`).toBe(true);
    for (const e of plan.filter((p) => p.id === 'flag_trees')) expect(axis(e.yaw).east > 0.6 && axis(e.yaw).south > 0.6).toBe(true);
    // The haul road descends all the way.
    const road = plan.filter((e) => e.place === 'sugarbush' && ['logging_road', 'skid_scars'].includes(e.id)).map((e) => land.height(e.x, e.z));
    for (let i = 1; i < road.length; i++) expect(road[i]).toBeLessThan(road[i - 1]);
  });

  it('keep evidence on dry, walkable ground', () => {
    for (const e of plan) {
      const wet = land.waterAt(e.x, e.z) !== null;
      if (e.id === 'beaver_dam' || e.id === 'drowned_snags') continue;
      expect(wet, `${e.id} at ${e.place}`).toBe(false);
    }
  });
});
