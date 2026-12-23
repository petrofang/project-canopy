// Screenshots of the paper map alone: whole, close up, mid-unfold, and with a position being worked out.
//   node tests/map-viewer.mjs [shots…]      Pictures go to SMOKE_SCREENSHOTS, or dist-ssr/map (git-ignored) by default.
import { mkdirSync } from 'node:fs';
import { build } from 'vite';

process.env.SMOKE_SCREENSHOTS ??= 'dist-ssr/map';
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

const wanted = process.argv.slice(2);
const all = `[...viewer.land.places.map((p) => p.id)]`;
/** Sightings from a spot onto places, with small reading errors as a hand compass gives. */
const sight = (x, z, ...targets) => targets.map(([id, slip]) => `(() => { const p = viewer.land.place('${id}'); const b = Math.atan2(p.x - ${x}, -(p.z - ${z})) * 180 / Math.PI + 14 + ${slip}; viewer.map.notes.addBearing({ x: p.x, z: p.z, bearing: b, north: 'magnetic', use: 'sighting' }); })()`).join(';');

const SHOTS = {
  unfold: `viewer.map.fit(); viewer.map.ask = () => {}; await new Promise((r) => setTimeout(r, 1500)); viewer.map.paintFolding(0.3)`,
  whole: `delete viewer.map.ask; viewer.map.fit()`,
  'whole-known': `${all}.forEach((id) => { viewer.revealed.add(id); viewer.visited.add(id); }); viewer.map.keepSheet(); viewer.map.fit()`,
  summit: `viewer.map.look(-470, -420, 1.7)`,
  valley: `viewer.map.look(80, 20, 1.55)`,
  ridge: `viewer.map.look(430, -270, 1.9)`,
  south: `viewer.map.look(-150, 390, 1.5)`,
  margin: `viewer.map.look(0, 900, 0.95)`,
  close: `viewer.map.look(45, -75, 4)`,
  bearings: `${sight(118, -40, ['summit', 1], ['ridge', -1.5], ['erratic', 2])}; viewer.map.notes.addLine([{x:40,z:-86},{x:36,z:-40},{x:30,z:-8},{x:70,z:4},{x:110,z:-20}]); Object.assign(viewer.map.notes.addMark({x:210,z:60}), {label:'spring? good water'}); viewer.map.notes.setPin({x:104,z:-58},{x:118,z:-40},3); viewer.map.setTool('bearing'); viewer.map.look(150, 40, 1.45)`,
  protractor: `viewer.map.openForm({ x: 320, z: 170 }); viewer.map.pending.bearing = 118; viewer.map.writeForm(); viewer.map.look(150, 60, 1.3, -28); viewer.map.placeForm(viewer.map.pending)`,
  settled: `viewer.map.closeForm(); viewer.map.notes.settle({ id: 'sign', name: 'Trail sign', x: 0, z: 0 }); viewer.map.setTool('pin'); viewer.map.look(110, -30, 3)`,
};

let failed = false;
try {
  await build({ logLevel: 'error', build: { target: 'es2022', outDir: 'dist', rollupOptions: { input: ['index.html', 'tests/map-viewer.html'] } } });
  const { cdp, errors } = await launch();
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${process.env.SMOKE_APP_PORT ?? 4174}/tests/map-viewer.html` });
  await waitFor(() => cdp.eval('!!window.viewer'), 120000, 'map viewer');
  await sleep(2500);
  for (const [name, setup] of Object.entries(SHOTS)) {
    await cdp.eval(`(async () => { ${setup} })()`);
    if (wanted.length && !wanted.includes(name)) continue;
    if (name !== 'unfold') await waitFor(() => cdp.eval(`viewer.map.sharp?.view === Object.values(viewer.map.view).join()`), 30000, `${name} to settle`);
    await sleep(300);
    await cdp.screenshot(name);
    console.log(name);
  }
  if (errors.length) {
    failed = true;
    console.error([...new Set(errors)].join('\n'));
  }
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  cleanup();
}
process.exit(failed ? 1 : 0);
