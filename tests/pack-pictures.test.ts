import { describe, expect, it } from 'vitest';
import toolData from '../src/data/tools.json';
import { AMENDMENTS, FLORA } from '../src/sim/WatershedSim';
import { picture } from '../src/ui/pack/pictures';
import { SPECIES, seedling } from '../src/world/held/Growing';
import { Kit } from '../src/world/held/Kit';
import { FILLINGS, sack } from '../src/world/held/Loads';

const sources = (id: string, state?: string) => picture(id, { size: 64, state }).match(/[\w./-]+\.webp/g)!;

describe('pictures of what is carried', () => {
  const carried: Array<[string, string?]> = [
    ['fieldbook'], ['map'], ['compass'], ['tent'], ['flashlight', 'off'], ['flashlight', 'white'], ['flashlight', 'red'],
    ...toolData.tools.map((t): [string] => [t.id]), ...FLORA.map((f): [string] => [`seed:${f.id}`]), ...AMENDMENTS.map((a): [string] => [`amend:${a.id}`]), ['cobble:'], ['clear:'],
  ];

  it('has one of its own for every tool, state and kit option, in both sizes', () => {
    const seen = new Set<string>();
    for (const [id, state] of carried) {
      const [large, small] = sources(id, state);
      expect(large, id).not.toMatch(/bundle/);
      expect(small, id).toMatch(/\.small/);
      seen.add(large);
    }
    expect(seen.size).toBe(carried.length);
  });

  it('shows a bundle for something it does not know, and an unlit flashlight unless told', () => {
    expect(sources('sextant')[0]).toMatch(/bundle/);
    expect(sources('flashlight')).toEqual(sources('flashlight', 'off'));
  });
});

describe('what is held in the hand', () => {
  const weigh = (make: (k: Kit) => void) => {
    const k = new Kit(1);
    make(k);
    let triangles = 0;
    for (const { geometry: g } of k.parts) {
      triangles += g.index!.count / 3;
      for (const name of ['position', 'normal', 'tint']) expect((g.attributes[name].array as Float32Array).every(Number.isFinite)).toBe(true);
    }
    return triangles;
  };

  it('grows every species of the kit, none too heavy for a small graphics chip', () => {
    expect([...SPECIES].sort()).toEqual(FLORA.map((f) => f.id).sort());
    for (const id of SPECIES) expect(weigh((k) => seedling(k, id)), id).toBeLessThan(20000);
  });

  it('fills a sack with each amendment', () => {
    expect([...FILLINGS].sort()).toEqual(AMENDMENTS.map((a) => a.id).sort());
    for (const id of FILLINGS) expect(weigh((k) => sack(k, id, false)), id).toBeLessThan(20000);
  });
});
