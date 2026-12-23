import { describe, expect, it } from 'vitest';
import { WatershedSim, plantSuitability, getFlora } from '../src/sim/WatershedSim';
import { carriedByKey, carriedItem } from '../src/ui/pack/carried';
import { Tact, offerFor, type OfferContext, type Sight } from '../src/ui/pack/offers';
import { HoldToPick, following, nearest, neighbour } from '../src/ui/pack/pointing';
import { KIT_OPTIONS, TRAY, fit } from '../src/ui/pack/tray';

describe('pointing at things in the pack', () => {
  // Three in a pocket, two of them below, and a longer row beside it, as in the pack.
  const spots = [['book', 0, 0], ['map', 110, 0], ['light', 0, 116], ['net', 340, 0], ['corer', 450, 2], ['kit', 340, 118]].map(([id, x, y]) => ({ id: id as string, x: x as number, y: y as number }));

  it('means the nearest thing, however poor the aim', () => {
    expect(nearest(spots, 300, 40)?.id).toBe('net');
    expect(nearest(spots, 9000, -50)?.id).toBe('corer');
  });

  it('moves by arrow along a row, over gaps, and down to what lies beneath', () => {
    expect(neighbour(spots, 'map', 1, 0)?.id).toBe('net');
    expect(neighbour(spots, 'corer', 1, 0)?.id).toBe('corer');
    expect(neighbour(spots, 'corer', 0, 1)?.id).toBe('kit');
    expect(neighbour(spots, 'light', 1, 0)?.id).toBe('kit');
    expect(neighbour(spots, 'kit', 0, -1)?.id).toBe('net');
  });

  it('can reach everything by arrows from anywhere', () => {
    for (const s of spots) {
      const seen = new Set([s.id]);
      for (const at of seen) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) seen.add(neighbour(spots, at, dx, dy)!.id);
      expect(seen.size, s.id).toBe(spots.length);
    }
  });

  it('steps through in order and round again', () => {
    expect(following(spots, 'kit', 1)?.id).toBe('book');
    expect(following(spots, 'book', -1)?.id).toBe('kit');
  });

  it('tells a tap, a quick pick and a look apart', () => {
    const press = (ms: number, points: boolean) => {
      const h = new HoldToPick();
      h.down(1000);
      if (points) h.point();
      return h.up(1000 + ms);
    };
    expect(press(120, false)).toBe('stay');
    // A jog of the mouse during a tap picks nothing.
    expect(press(120, true)).toBe('stay');
    expect(press(500, true)).toBe('take');
    expect(press(500, false)).toBe('stay');
    expect(press(1500, false)).toBe('close');
    // Opened by something other than a held key.
    expect(new HoldToPick().up(9000)).toBe('stay');
  });
});

describe('keys', () => {
  it('keep to the order in which tools were earned', () => {
    const tools = ['binoculars', 'net', 'borer', 'corer', 'loupe', 'tape', 'ear', 'tracks', 'camera', 'kit'];
    expect(carriedByKey('Digit3', tools)).toBe('borer');
    expect(carriedByKey('Digit0', tools)).toBe('kit');
    expect(carriedItem('kit', tools)?.key).toBe('0');
    expect(carriedByKey('Digit4', tools.slice(0, 2))).toBeNull();
    expect(carriedByKey('Tab', tools)).toBe('fieldbook');
    expect(carriedByKey('KeyH', tools.slice(0, 2))).toBeNull();
  });
});

describe('offering the right tool', () => {
  const nothing: Sight = { ground: null, trunk: false, mark: false, tiny: false, tall: false, evidence: false, faraway: false, knotweed: false, still: true };
  const at = (sight: Partial<Sight>, more: Partial<OfferContext> = {}) =>
    offerFor({ sight: { ...nothing, ...sight }, carried: new Set(['binoculars', 'net', 'corer', 'borer', 'tape', 'kit']), inHand: null, tasks: [], fresh: new Set(), ...more })?.id ?? null;

  it('goes by what is in view and what the question has asked for', () => {
    expect(at({ trunk: true })).toBeNull();
    expect(at({ trunk: true }, { tasks: [{ tool: 'borer', act: 'core' }] })).toBe('borer');
    expect(at({ ground: 'dry' }, { tasks: [{ tool: 'net', act: 'net' }] })).toBeNull();
    expect(at({ ground: 'water' }, { tasks: [{ tool: 'net', act: 'net' }] })).toBe('net');
    expect(at({ faraway: true })).toBe('binoculars');
    expect(at({ evidence: true }, { tasks: [{ act: 'bearing' }] })).toBe('compass');
  });

  it('says nothing when the right thing is in hand, or is not carried', () => {
    const tasks = [{ tool: 'borer', act: 'core' }, { tool: 'tape', act: 'girth' }] as OfferContext['tasks'];
    expect(at({ trunk: true }, { tasks, inHand: 'borer' })).toBeNull();
    expect(at({ mark: true }, { tasks: [{ tool: 'tracks', act: 'ruler' }] })).toBeNull();
  });

  it('is made once, for a few seconds, and then not again for a good while', () => {
    const tact = new Tact();
    const offer = { id: 'net' };
    expect(tact.update(0.2, offer), 'not at a passing glance').toBeNull();
    let shown = 0;
    for (let t = 0; t < 40; t += 0.2) if (tact.update(0.2, offer)) shown += 0.2;
    expect(shown).toBeGreaterThan(4);
    expect(shown).toBeLessThan(9);
    for (let t = 0; t < 30; t += 0.2) tact.update(0.2, null);
    tact.update(0.5, offer);
    expect(tact.update(0.2, offer), 'and may be made again later').toEqual(offer);
  });
});

describe('the seedling tray', () => {
  const sim = new WatershedSim({ mode: 'expedition' });
  const bank = sim.tiles.find((t) => t.terrain === 'bank' && !t.plants.length && !t.invasive)!;
  const meadow = sim.tiles.find((t) => t.terrain === 'meadow' && !t.plants.length && !t.invasive)!;
  const says = (id: string, tile = bank, onWater = false) => fit(id, { tile, onWater, wild: false })!;

  it('puts ten things on the number keys, and everything within one step of its neighbour', () => {
    expect(TRAY.slice(0, -1).flatMap((g) => g.options)).toHaveLength(10);
    expect(KIT_OPTIONS[0].id).toBe('seed:speckled_alder');
    expect(new Set(KIT_OPTIONS.map((o) => o.id)).size).toBe(KIT_OPTIONS.length);
  });

  it('judges ground exactly as planting there would', () => {
    for (const tile of [bank, meadow]) {
      for (const { id } of KIT_OPTIONS.filter((o) => o.id.startsWith('seed:'))) {
        const sp = getFlora(id.slice(5))!;
        const verdict = says(id, tile).fit;
        const taken = new WatershedSim({ mode: 'expedition' });
        Object.assign(taken.tile(tile.x, tile.z)!.soil, tile.soil);
        const planted = taken.plant(tile.x, tile.z, sp.id).ok;
        expect(verdict !== 'no', `${id} on ${tile.terrain}`).toBe(planted);
        if (planted) expect(verdict).toBe(plantSuitability(tile, sp).overall >= 0.5 ? (plantSuitability(tile, sp).limitingFactor ? 'fair' : 'good') : 'poor');
      }
    }
  });

  it('says why not', () => {
    const sour = { ...bank, soil: { ...bank.soil, ph: 7.4, moisture: 0.6, sunlight: 0.9 } };
    expect(says('seed:lowbush_blueberry', sour)).toEqual({ fit: 'poor', says: expect.stringContaining('not acid enough') });
    expect(says('seed:common_milkweed').says).toContain('the bank');
    expect(says('cobble:').fit).toBe('no');
    expect(says('seed:speckled_alder', bank, true).fit).toBe('no');
    expect(fit('seed:speckled_alder', null)).toBeNull();
  });
});
