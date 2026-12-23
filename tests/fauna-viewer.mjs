// Screenshots every species close up, twelve to a page, for judging the models by eye.
//   node tests/fauna-viewer.mjs [--ids a,b,c] [--pose fly] [--yaw 60] [--pitch 12] [--cols 4] [--per 12] [--time 1.3] [--season winter] [--seed 1] [--speed 1] [--tag name] [--no-build]
// --habitat puts them to live in a small brook valley instead (--seconds 6, --day-part night).
// --shade lights them by sky alone, as under trees.
// --tight frames the body alone, ignoring webs and glassy wings. Images go to SMOKE_SCREENSHOTS (default dist/fauna). Species come from src/data/fauna.json, or FAUNA_JSON.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { cleanup, launch, waitFor } from './browser.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const flag = (name) => process.argv.includes(`--${name}`);

const dataPath = [process.env.FAUNA_JSON, 'src/data/fauna.json', '../eco/src/data/fauna.json'].find((p) => p && existsSync(p));
if (!dataPath) throw new Error('No fauna.json found; set FAUNA_JSON');
const all = JSON.parse(readFileSync(dataPath, 'utf8')).fauna;
const ids = arg('ids', null)?.split(',');
const records = ids ? ids.map((id) => all.find((r) => r.id === id)).filter(Boolean) : all;

if (!flag('no-build')) {
  await build({
    logLevel: 'warn',
    build: { rollupOptions: { input: { index: resolve('index.html'), viewer: resolve('tests/fauna-viewer.html') } } },
  });
}
const outDir = (process.env.SMOKE_SCREENSHOTS ??= resolve('dist/fauna'));
mkdirSync(outDir, { recursive: true });

let failed = false;
try {
  const { cdp, errors } = await launch();
  const port = process.env.SMOKE_APP_PORT ?? 4174;
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/tests/fauna-viewer.html` });
  await waitFor(() => cdp.eval('!!window.viewer && innerWidth === 1600'), 30000, 'viewer');
  errors.length = 0;
  const per = Number(arg('per', 12));
  const opts = {
    cols: Number(arg('cols', 4)),
    yaw: Number(arg('yaw', 60)),
    pitch: Number(arg('pitch', 12)),
    time: Number(arg('time', 1.3)),
    speed: Number(arg('speed', 0)),
    pose: arg('pose', null),
    tight: flag('tight'),
    shade: flag('shade'),
    season: arg('season', 'summer'),
    seed: Number(arg('seed', 0)),
    seconds: Number(arg('seconds', 6)),
    dayPart: arg('day-part', 'day'),
  };
  const report = [];
  for (let i = 0; i * per < records.length; i++) {
    const page = records.slice(i * per, (i + 1) * per);
    report.push(...(await cdp.eval(`viewer.${flag('habitat') ? 'habitat' : 'show'}(${JSON.stringify(page)}, ${JSON.stringify(opts)})`)));
    await cdp.screenshot(`${arg('tag', 'fauna')}-${i + 1}`);
  }
  for (const r of report) console.log(`${r.id.padEnd(30)} ${String(r.triangles).padStart(5)} tri  ${r.meshes} mesh  ${r.sizeM} m`);
  console.log(`${report.length} species, screenshots in ${outDir}`);
  if (errors.length) {
    failed = true;
    console.error([...new Set(errors)].slice(0, 5).join('\n'));
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  cleanup();
}
process.exit(failed ? 1 : 0);
