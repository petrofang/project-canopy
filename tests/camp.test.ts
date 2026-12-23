import { describe, expect, it } from 'vitest';
import camp from '../src/data/camp.json';
import { SETBACK_M, fireAdvice, lingering, morningAt, readCamp, siteReport, slopeDegrees, waterDistance, type NearEvidence, type NearObstacle, type SiteConditions, type SiteReasonId } from '../src/nature/Campsite';
import { planEvidence } from '../src/nature/EvidencePlan';
import { Land } from '../src/nature/Land';
import { HABITATS } from '../src/nature/types';
import { SaveStore } from '../src/ui/SaveStore';

const land = new Land(() => 0, (x) => Math.abs(x));
const SUMMER: SiteConditions = { season: 'summer' };
/** A sheltering ring of trunks that leaves room for a tent. */
const ring = (x: number, z: number, r = 7): NearObstacle[] => Array.from({ length: 6 }, (_, i) => ({ x: x + Math.cos(i) * r, z: z + Math.sin(i) * r, scale: 0.9 }));
const judge = (x: number, z: number, o: { trees?: NearObstacle[]; evidence?: NearEvidence[]; now?: SiteConditions } = {}) =>
  siteReport(land, x, z, o.trees ?? ring(x, z), o.evidence ?? [], Math.abs(x), o.now ?? SUMMER);
const ids = (r: ReturnType<typeof judge>, forbids = true) => r.reasons.filter((q) => q.forbids === forbids).map((q) => q.id);

/** The first spot in a habitat that passes with nothing said against it. */
function perfect(habitat: string): { x: number; z: number } {
  for (let x = -720; x <= 720; x += 9) for (let z = -720; z <= 720; z += 9) if (land.habitatAt(x, z) === habitat && !judge(x, z).reasons.length) return { x, z };
  throw new Error(`no good site in ${habitat}`);
}

describe('choosing a campsite', () => {
  it('approves level, sheltered ground well away from water', () => {
    const p = perfect('hardwood');
    const r = judge(p.x, p.z);
    expect(r).toMatchObject({ ok: true, reasons: [], quality: 1 });
    expect(r.tips.length).toBeGreaterThan(0);
  });

  it.each<[SiteReasonId, () => ReturnType<typeof judge>]>([
    ['water', () => judge(30, 0)],
    ['bog', () => { const b = land.place('bog'); return judge(b.x + 45, b.z); }],
    ['alpine', () => { const s = land.place('summit'); return judge(s.x - 20, s.z - 20); }],
    ['steep', () => { let x = 330; while (slopeDegrees(land, x, -300) <= 12) x += 2; return judge(x, -300); }],
    ['evidence', () => { const p = perfect('hardwood'); return judge(p.x, p.z, { evidence: [{ id: 'cellar_hole', x: p.x + 3, z: p.z, clear: 9 }] }); }],
    ['room', () => { const p = perfect('hardwood'); return judge(p.x, p.z, { trees: [{ x: p.x + 1, z: p.z, scale: 1 }] }); }],
    ['station', () => { const p = perfect('hardwood'); return judge(p.x, p.z, { now: { ...SUMMER, station: { x: p.x + 20, z: p.z } } }); }],
  ])('rules out a spot for %s', (id, at) => {
    const r = at();
    expect(ids(r)).toContain(id);
    expect(r.ok).toBe(false);
    expect(r.quality).toBeLessThan(0.3);
    expect(r.reasons[0].forbids).toBe(true);
  });

  it.each<[SiteReasonId, (p: { x: number; z: number }) => ReturnType<typeof judge>]>([
    ['deadwood', (p) => judge(p.x, p.z, { evidence: [{ id: 'snapped_trunk', x: p.x + 12, z: p.z, clear: 4 }] })],
    ['trail', (p) => judge(p.x, p.z, { evidence: [{ id: 'logging_road', x: p.x + 40, z: p.z, clear: 7 }] })],
    ['wind', (p) => judge(p.x, p.z, { trees: [] })],
  ])('allows but marks down a spot for %s', (id, at) => {
    const r = at(perfect('hardwood'));
    expect(r.ok).toBe(true);
    expect(ids(r, false)).toEqual([id]);
    expect(r.quality).toBeLessThan(0.9);
  });

  it('marks down hollows, where cold air and rain collect', () => {
    let found = 0;
    for (let x = 150; x < 700 && found < 6; x += 11) for (let z = -600; z < 600 && found < 6; z += 11) {
      const r = judge(x, z);
      if (!r.ok || !ids(r, false).includes('hollow')) continue;
      found++;
      expect(r.quality).toBeLessThan(0.7);
    }
    expect(found).toBe(6);
  }, 30000);

  it('asks for care among spring wildflowers, but not in summer or on deep snow', () => {
    let spot: { x: number; z: number } | null = null;
    for (let x = -330; x < -150 && !spot; x += 3) for (let z = 0; z < 180 && !spot; z += 3) if (land.habitatAt(x, z) === 'rich_cove' && judge(x, z).ok) spot = { x, z };
    const at = (now: SiteConditions) => ids(judge(spot!.x, spot!.z, { now }), false);
    expect(at({ season: 'spring' })).toContain('fragile');
    expect(at({ season: 'summer' })).not.toContain('fragile');
    expect(at({ season: 'spring', snow: 1 })).not.toContain('fragile');
  });

  it('measures the setback from every water, including the dry vernal pool', () => {
    const v = land.place('vernal');
    land.vernalFill = 0;
    expect(waterDistance(land, v.x, v.z, v.x)).toBe(0);
    expect(waterDistance(land, v.x + 40, v.z, v.x + 40)).toBeLessThan(SETBACK_M);
    land.vernalFill = 1;
    for (const w of land.waters) expect(waterDistance(land, w.x + w.rx * 1.4 + SETBACK_M + 5, w.z, 500)).toBeGreaterThan(SETBACK_M);
  });

  it('keeps tents off the length of a wall, not just its middle', () => {
    const p = perfect('hardwood');
    const wall = (yaw: number) => ids(judge(p.x, p.z, { evidence: [{ id: 'stone_wall_small', x: p.x + 5.5, z: p.z, yaw, clear: 3 }] }));
    expect(wall(0)).toContain('evidence');
    expect(wall(Math.PI / 2)).not.toContain('evidence');
  });

  it('leaves room to camp in every kind of dry country', () => {
    const evidence = planEvidence(land, () => 0);
    const open = new Set<string>();
    for (let x = -740; x <= 740; x += 7) for (let z = -740; z <= 740; z += 7) {
      const h = land.habitatAt(x, z);
      if (open.has(h) || slopeDegrees(land, x, z) > 8) continue;
      if (judge(x, z, { evidence: evidence.filter((e) => Math.hypot(e.x - x, e.z - z) < 75) }).ok) open.add(h);
    }
    for (const h of ['hardwood', 'rich_cove', 'oak_ridge', 'spruce_fir', 'old_field', 'meadow']) expect(open, h).toContain(h);
    for (const h of ['bog', 'alpine', 'krummholz', 'stream', 'beaver_pond', 'vernal_pool']) expect(open, h).not.toContain(h);
  }, 30000);
});

describe('fire at the light camp', () => {
  it('is only lit where and when it does no harm', () => {
    expect(fireAdvice('hardwood', { season: 'summer' }).ok).toBe(true);
    expect(fireAdvice('hardwood', { season: 'spring' }).ok).toBe(false);
    expect(fireAdvice('hardwood', { season: 'summer', heat: true }).ok).toBe(false);
    expect(fireAdvice('hardwood', { season: 'summer', storm: true }).ok).toBe(false);
    expect(fireAdvice('old_field', { season: 'autumn' }).ok).toBe(false);
    for (const h of ['spruce_fir', 'hemlock_ravine', 'alpine', 'krummholz', 'bog', 'oak_ridge'] as const) expect(fireAdvice(h, { season: 'summer' }).ok, h).toBe(false);
  });
});

describe('waking at camp', () => {
  it('has a line for every habitat and season', () => {
    for (const h of HABITATS) for (const s of ['spring', 'summer', 'autumn', 'winter'] as const) expect(camp.morning[h][s].length, `${h} ${s}`).toBeGreaterThan(20);
  });

  it('names somewhere different within a walk', () => {
    const v = land.place('vernal');
    const m = morningAt(land, v.x + 75, v.z, 'spring');
    expect(m.habitat).toBe('hardwood');
    expect(m.nearby).toEqual({ habitat: 'vernal_pool', line: camp.morning.vernal_pool.spring });
  });

  it('lingers after a good night and never costs anything after a poor one', () => {
    expect(lingering(0)).toBe(1);
    expect(lingering(0.6)).toBe(1);
    expect(lingering(1)).toBe(3);
  });
});

describe('saving the camp', () => {
  it('survives the save file, and old or damaged saves just leave it packed', () => {
    const store = new Map<string, string>();
    const window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } };
    Object.assign(globalThis, { window });
    const base = { sim: '{}', player: { x: 0, z: 0, yaw: 0, pitch: 0 }, phase: 0.3 };
    const spot = { x: 120.5, z: -44, yaw: 1.2 };
    SaveStore.write({ ...base, camp: spot });
    expect(readCamp(SaveStore.read()!.camp)).toEqual(spot);
    SaveStore.write({ ...base, camp: null });
    expect(readCamp(SaveStore.read()!.camp)).toBeNull();
    SaveStore.write(base);
    expect(readCamp(SaveStore.read()!.camp)).toBeNull();
    for (const bad of ['tent', 7, {}, { x: '1', z: 2 }, { x: 1e6, z: 0, yaw: 0 }, { x: NaN, z: 0 }]) expect(readCamp(bad)).toBeNull();
    expect(readCamp({ x: 1, z: 2 })).toEqual({ x: 1, z: 2, yaw: 0 });
    Reflect.deleteProperty(globalThis, 'window');
  });
});
