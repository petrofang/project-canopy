import { describe, expect, it } from 'vitest';
import stars from '../src/data/stars.json';
import { Expedition, SKY_RECORDS } from '../src/nature/Expedition';
import { leaksName } from '../src/nature/Hints';
import { dayPart } from '../src/nature/Land';
import { createValley } from '../src/nature/StreamLine';

describe('the night sky in the logbook', () => {
  const book = new Expedition(createValley().land).logbook;
  const night = { season: 'winter' as const, hour: 21, habitat: 'meadow' as const, elevationM: 300, x: 0, z: 0 };

  it('has an entry for the Moon and every constellation, drawn from real stars', () => {
    expect(SKY_RECORDS.length).toBeGreaterThan(40);
    for (const r of SKY_RECORDS) {
      expect(book.entry(r.id, 'sky')?.name).toBe(r.name);
      for (const i of r.lines.flat()) expect(stars.stars[i], `${r.id} star ${i}`).toBeDefined();
    }
  });

  it('hints at unknown figures without naming them', () => {
    for (const r of SKY_RECORDS) expect(leaksName(book.hint(book.entry(r.id, 'sky')!), [r.name, r.meaning]), r.id).toBe(false);
  });

  it('comes to know the Moon through its phases', () => {
    const phases = ['waxing crescent', 'first quarter', 'full moon'];
    phases.forEach((state, i) => book.record({ ...night, kind: 'sky', id: 'moon', day: 46 + i * 7, state }));
    expect(book.level(book.entry('moon', 'sky')!)).not.toBe('found');
  });

  it('calls it evening by the sun, not the clock', () => {
    expect(dayPart(16.5, 7.3, 16.3)).toBe('dusk');
    expect(dayPart(16.5, 4.3, 19.7)).toBe('day');
    expect(dayPart(20, 4.3, 19.7)).toBe('dusk');
  });
});
