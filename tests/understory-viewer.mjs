// Screenshots every understory species close up, in labelled sheets.
//   node tests/understory-viewer.mjs [sheets|zoom|stages|far|census|scene|all] [species id or scene name ...]
// Reads species from FLORA_JSON, or src/data/flora.json. Pictures go to SMOKE_SCREENSHOTS (default shots.local/).
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const mode = process.argv[2] ?? 'sheets';
const only = process.argv.slice(3);
process.env.SMOKE_SCREENSHOTS ??= resolve('shots.local');
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });

const source = [process.env.FLORA_JSON, 'src/data/flora.json', '../eco/src/data/flora.json'].find((p) => p && existsSync(p));
if (!source) throw new Error('No flora.json found; set FLORA_JSON.');
const records = JSON.parse(readFileSync(source, 'utf8')).flora;
const plants = records.filter((r) => r.form !== 'tree' && (mode === 'scene' || !only.length || only.includes(r.id)));

const bestStage = (r) => (r.bloom.length ? 'bloom' : 'leaf');
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

try {
  await build({ logLevel: 'error', build: { rolldownOptions: { input: ['index.html', 'tests/understory-viewer.html'] } } });
  const { cdp, errors } = await launch();
  errors.length = 0;
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${process.env.SMOKE_APP_PORT ?? 4174}/tests/understory-viewer.html` });
  await waitFor(() => cdp.eval('viewer.ready.then(() => true)'), 30000, 'the viewer');
  await cdp.eval(`viewer.load(${JSON.stringify(records)})`);

  const sheets = async (name, shots) => {
    for (const [i, page] of chunk(shots, 8).entries()) {
      await cdp.eval(`viewer.page(${JSON.stringify(page)})`);
      await sleep(200);
      await cdp.screenshot(`${name}-${i + 1}`);
      console.log(`${name}-${i + 1}: ${page.map((s) => s.id).join(', ')}`);
    }
  };
  if (mode === 'sheets' || mode === 'all') await sheets('species', plants.map((r) => ({ id: r.id, stage: bestStage(r) })));
  if (mode === 'zoom' || mode === 'all') await sheets('zoom', plants.filter((r) => r.bloom.length).map((r) => ({ id: r.id, stage: 'bloom', zoom: 3 })));
  if (mode === 'stages' || mode === 'all') {
    const shots = plants.flatMap((r) => [
      ...(r.colors.fruit && r.group !== 'lichen' && r.group !== 'fungus' ? [{ id: r.id, stage: 'fruit' }] : []),
      ...(r.colors.autumn ? [{ id: r.id, stage: 'autumn' }] : []),
      ...(r.group === 'shrub' || r.group === 'fern' ? [{ id: r.id, stage: 'winter' }] : []),
    ]);
    await sheets('stage', shots);
  }
  if (mode === 'far' || mode === 'all') await sheets('far', plants.map((r) => ({ id: r.id, stage: bestStage(r), detail: 'far' })));
  if (mode === 'census' || mode === 'all') {
    const rows = await cdp.eval('viewer.census()');
    for (const [id, stage, near, far] of rows) {
      const shrub = records.find((r) => r.id === id).group === 'shrub';
      const over = near > (shrub ? 1250 : 760) || far > 64;
      if (over || only.length) console.log(`${id} ${stage}: near ${near}, far ${far}${over ? '  OVER' : ''}`);
    }
    const nears = rows.map((r) => r[2]);
    const fars = rows.map((r) => r[3]);
    const mean = (l) => Math.round(l.reduce((a, b) => a + b, 0) / l.length);
    console.log(`near mean ${mean(nears)} max ${Math.max(...nears)}; far mean ${mean(fars)} max ${Math.max(...fars)}`);
  }
  if (mode === 'scene' || mode === 'all') {
    const shots = [
      ['hardwood-spring', { habitat: 'hardwood', season: 'spring', day: 9, measure: true }],
      ['hardwood-summer', { habitat: 'hardwood', season: 'summer', day: 6, x: 9, z: 4, yaw: 1 }],
      ['cove-spring-close', { habitat: 'rich_cove', season: 'spring', day: 9, eye: 0.6, pitch: -0.3 }],
      ['hemlock-summer', { habitat: 'hemlock_ravine', season: 'summer', day: 8, yaw: 2, measure: true }],
      ['spruce-summer', { habitat: 'spruce_fir', season: 'summer', day: 8, measure: true }],
      ['spruce-close', { habitat: 'spruce_fir', season: 'summer', day: 8, eye: 0.7, pitch: -0.45, yaw: 1.2 }],
      ['bog-summer', { habitat: 'bog', season: 'summer', day: 8, eye: 1.2, measure: true }],
      ['alpine-summer', { habitat: 'alpine', season: 'summer', day: 8, eye: 1.0 }],
      ['field-autumn', { habitat: 'old_field', season: 'autumn', day: 3 }],
      ['oak-autumn', { habitat: 'oak_ridge', season: 'autumn', day: 9 }],
      ['hardwood-winter', { habitat: 'hardwood', season: 'winter', day: 8 }],
      ['find-lungwort', { habitat: 'hardwood', season: 'summer', day: 6, find: 'lungwort' }],
      ['find-beard', { habitat: 'spruce_fir', season: 'summer', day: 8, find: 'old_mans_beard' }],
      ['find-map-lichen', { habitat: 'oak_ridge', season: 'summer', day: 8, find: 'map_lichen' }],
      ['find-polypore', { habitat: 'hardwood', season: 'summer', day: 6, find: 'birch_polypore', eye: 1.1 }],
      ['find-turkey-tail', { habitat: 'hardwood', season: 'summer', day: 6, find: 'turkey_tail' }],
      ['find-soldiers', { habitat: 'oak_ridge', season: 'summer', day: 6, find: 'british_soldiers', eye: 0.5 }],
    ].filter(([name]) => !only.length || only.includes(name));
    for (const [name, shot] of shots) {
      console.log(name, JSON.stringify(await cdp.eval(`viewer.scene(${JSON.stringify(shot)})`)));
      await sleep(200);
      await cdp.screenshot(`scene-${name}`);
    }
  }
  if (errors.length) console.log('Page errors:\n' + [...new Set(errors)].slice(0, 10).join('\n'));
} finally {
  cleanup();
}
process.exit(0);
