// Grows the valley's forest from old woods to today and writes public/data/forest.bin.
// Usage: node art/grow-forest.mjs [--budget=21800] [--seed=1775] [--out=public/data/forest.bin]
// The same seed always gives the same bytes. Needs node 22.18+ (runs TypeScript directly).
import './ts-loader.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { createValley } = await import('../src/nature/StreamLine.ts');
const { growStands } = await import('../src/nature/StandSim.ts');
const { sampleStand } = await import('../src/nature/StandSample.ts');
const { encodeForest } = await import('../src/nature/ForestFile.ts');
const { MAX_SLOPE, slopeAt } = await import('../src/nature/StandSite.ts');

const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const out = resolve(flag('out', fileURLToPath(new URL('../public/data/forest.bin', import.meta.url))));

const start = performance.now();
const seconds = () => `${((performance.now() - start) / 1000).toFixed(0)} s`;
const valley = createValley();
const { land } = valley;
const stand = growStands(valley, {
  seed: Number(flag('seed', 1775)),
  onYear: (year, living) => year % 50 === 0 && console.log(`${year}: ${living} trees, ${seconds()}`),
});
// The coarse site map can miss a ledge or a wet edge, so ask the land itself once more.
stand.trees = stand.trees.filter((t) => land.waterAt(t.x, t.z) === null && slopeAt(land, t.x, t.z) <= MAX_SLOPE);
const sample = sampleStand(stand, land, Number(flag('budget', 21800)));
const bytes = encodeForest({ year: stand.year, ...sample });
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, bytes);
console.log(`${stand.trees.length} trees grown; kept ${sample.trees.length} trees, ${sample.snags.length} snags, ${sample.logs.length} logs`);
console.log(`${out}: ${(bytes.length / 1024).toFixed(0)} KB, sha256 ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}, ${seconds()}`);
