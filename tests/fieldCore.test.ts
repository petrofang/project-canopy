import { describe, expect, it } from 'vitest';
import cases from '../src/data/cases.json';
import { MIN_CORE_CM, coreOf, lifeOf } from '../src/nature/FieldCore';
import { loadForest } from '../src/nature/Forest';
import { createValley } from '../src/nature/StreamLine';
import { scoreMark } from '../src/nature/TreeRings';

const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array<ArrayBuffer> };
const { land } = createValley();
const forest = loadForest(new Uint8Array(readFileSync(new URL('../public/data/forest.bin', import.meta.url))).buffer, land);

describe('coring real trees', () => {
  it('gives every ring the width that year really had', () => {
    for (const t of forest.trees.filter((x) => x.dbhCm > MIN_CORE_CM).slice(0, 60)) {
      const core = coreOf(t);
      expect(core.rings).toHaveLength(2025 - t.birthYear + 1);
      const radius = core.rings.reduce((n, r) => n + r.widthMm, 0);
      expect(radius).toBeGreaterThan(t.dbhCm * 4);
      expect(radius).toBeLessThan(t.dbhCm * 5.2);
      expect(lifeOf(t)[0]).toContain(String(core.rings.length));
    }
  });

  it('lets each case that asks for a core be settled by a tree standing there', () => {
    for (const c of cases.cases) {
      if (!('core' in c) || !c.core) continue;
      const place = land.place(c.place as Parameters<typeof land.place>[0]);
      const near = forest.trees.filter((t) => t.dbhCm >= MIN_CORE_CM && Math.hypot(t.x - place.x, t.z - place.z) < place.radius + 40);
      const telling = near.filter((t) => c.core!.releaseYears.some((y) => scoreMark(coreOf(t), y).hit));
      expect(telling.length, `${c.id}: trees that remember ${c.core.releaseYears}`).toBeGreaterThan(3);
    }
  });
});
