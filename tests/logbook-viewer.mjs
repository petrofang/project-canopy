// Builds the logbook viewer page and photographs it: contact sheets of every sketch, then the main logbook pages.
//   node tests/logbook-viewer.mjs [sketches|pages]
// LOGBOOK_DATA=<dir>       where flora.json, fauna.json, evidence.json, places.json and cases.json are (default src/data)
// SMOKE_SCREENSHOTS=<dir>  where the PNGs go (default dist/logbook-shots)
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const only = process.argv[2];
const dataDir = resolve(process.env.LOGBOOK_DATA ?? 'src/data');
const shots = resolve(process.env.SMOKE_SCREENSHOTS ?? 'dist/logbook-shots');
process.env.SMOKE_SCREENSHOTS = shots;

await build({ logLevel: 'warn', build: { rollupOptions: { input: resolve('tests/logbook-viewer.html') } } });
// `vite preview` serves the root of dist, so the viewer stands in for the game's own page.
copyFileSync('dist/tests/logbook-viewer.html', 'dist/index.html');
const data = {};
for (const name of ['flora', 'fauna', 'evidence', 'places', 'cases']) {
  const file = join(dataDir, `${name}.json`);
  if (existsSync(file)) Object.assign(data, JSON.parse(readFileSync(file, 'utf8')));
}
writeFileSync('dist/logbook-data.json', JSON.stringify(data));
mkdirSync(shots, { recursive: true });

// Imported late: the helper reads its settings as it loads.
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

async function main() {
  const { cdp, errors } = await launch();
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => cdp.eval('!!window.viewer'), 20000, 'viewer');

  if (only !== 'pages') {
    for (const sheet of await cdp.eval('viewer.sheets()')) {
      const height = await cdp.eval(`viewer.sheet(${JSON.stringify(sheet)})`);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height, deviceScaleFactor: 1, mobile: false });
      await sleep(700);
      await cdp.screenshot(`sheet-${sheet}`);
      console.log(`sheet-${sheet}`);
    }
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  }
  if (only !== 'sketches') {
    for (const [name, expression] of await cdp.eval('viewer.pages()')) {
      await cdp.eval(expression);
      await sleep(250);
      await cdp.screenshot(name);
      const spill = await cdp.eval('viewer.overflow()');
      console.log(name + (spill.length ? `  overflows: ${spill.join(', ')}` : ''));
    }
    const checks = await cdp.eval('viewer.check()');
    if (!checks.length) throw new Error('No checks ran');
    for (const [name, ok] of checks) console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  }
  if (errors.length) {
    console.log('Console errors:', errors.slice(0, 5));
    process.exitCode = 1;
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    cleanup();
    process.exit();
  });
