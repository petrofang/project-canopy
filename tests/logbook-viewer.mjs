// Builds the logbook viewer and photographs it: contact sheets of every sketch, then every page of the field book when it is
// empty, early on and well filled, at both sizes. Then it presses keys and follows links. No 3D scene, so it takes a minute.
//   node tests/logbook-viewer.mjs [sketches|pages|checks] [page names...]
// SMOKE_SCREENSHOTS=<dir>  where the PNGs go (default dist/logbook-shots)
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { leafThrough, live, solve, trip } from './fill.mjs';

const [only, ...names] = process.argv.slice(2);
const shots = resolve(process.env.SMOKE_SCREENSHOTS ?? 'dist/logbook-shots');
process.env.SMOKE_SCREENSHOTS = shots;

await build({ logLevel: 'warn', build: { outDir: 'dist/viewer', rollupOptions: { input: resolve('tests/logbook-viewer.html') } } });
process.env.SMOKE_DIST = 'dist/viewer';
// `vite preview` serves the root of the build, so the viewer stands in for the game's own page.
copyFileSync('dist/viewer/tests/logbook-viewer.html', 'dist/viewer/index.html');
mkdirSync(shots, { recursive: true });

// Imported late: the helper reads its settings as it loads.
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

/** Pages worth seeing in each state of the book. */
const EMPTY = { today: 'today', mysteries: 'mysteries', case: 'case:bare_banks', nature: 'nature', trees: 'kinds:tree', unfound: 'entry:flora:sugar_maple', year: 'year', places: 'places', unseen: 'place:blowdown', here: 'here', brook: 'brook', skills: 'skills', lessons: 'lessons', weather: 'lessons:weather', words: 'words' };
const EARLY = { today: 'today', mysteries: 'mysteries', case: 'case:tumbled_slope', solved: 'case:bare_banks', letters: 'letters', nature: 'nature', wildflowers: 'kinds:wildflower', entry: 'entry:evidence:cut_stump', naming: 'naming', places: 'places', reach: 'place:reach', brook: 'brook', skills: 'skills', trips: 'trips', trip: 'trip:row_of_alders', craft: 'craft:woods', own: 'own' };
const FULL = { today: 'today', mysteries: 'mysteries', case: 'case:never_cut', solved: 'case:house_field', letters: 'letters', nature: 'nature', birds: 'kinds:bird', bog: 'kinds:all@bog', maple: 'entry:flora:sugar_maple', 'maple-lives': 'tree:sugar_maple', deer: 'entry:fauna:white_tailed_deer', sky: 'entry:sky:UMa', album: 'album', hours: 'hours', year: 'year', places: 'places', farm: 'place:farm', reach: 'place:reach', here: 'here', brook: 'brook', skills: 'skills', trips: 'trips', trip: 'trip:dawn_count', craft: 'craft:birds', compass: 'lessons:compass', map: 'lessons:map/vees', tracks: 'lessons:tracks', camera: 'lessons:camera', words: 'words:Talus', own: 'own', search: 'search:maple' };

async function main() {
  const { cdp, errors } = await launch();
  const size = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1280, 720);
  await waitFor(() => cdp.eval('!!window.viewer'), 20000, 'viewer');

  if (only === 'sketches' || !only) {
    for (const sheet of await cdp.eval('viewer.sheets()')) {
      await size(1600, await cdp.eval(`viewer.sheet(${JSON.stringify(sheet)})`));
      await sleep(700);
      await cdp.screenshot(`sheet-${sheet}`);
      console.log(`sheet-${sheet}`);
    }
  }
  let failed = 0;
  const check = (name, ok, detail = '') => {
    if (!ok) failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `: ${detail}` : ''}`);
  };
  const photograph = async (state, pages) => {
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      await size(w, h);
      for (const [name, route] of Object.entries(pages)) {
        if (names.length && !names.includes(name) && !names.includes(state)) continue;
        await cdp.eval(`viewer.book.open(${JSON.stringify(route)})`);
        await sleep(330);
        await cdp.screenshot(`${state}-${name}-${h}`);
        const spill = await cdp.eval('viewer.overflow()');
        const text = await cdp.eval('viewer.text()');
        if (spill.length || text.body < 15 || text.least < 11.5) console.log(`${state}-${name}-${h}  ${spill.length ? `overflows: ${spill.join(', ')}` : ''} text ${text.body.toFixed(1)}, least ${text.least.toFixed(1)}`);
      }
    }
    await size(1280, 720);
  };

  if (only !== 'sketches') {
    const fill = {
      empty: `viewer.begin('naturalist')`,
      early: `(() => { viewer.begin('naturalist'); (${live})(0.12, 3); (${solve})('bare_banks', 1, true); const e = canopy.hud.expedition; viewer.at.day = 3; const p = canopy.scene.terrain.land.place('blowdown'); e.arrive('blowdown', { day: 3, season: 'spring', hour: 10, habitat: 'hardwood', elevationM: 400, x: p.x, z: p.z }); e.observe({ kind: 'evidence', id: 'snapped_trunk', day: 3, season: 'spring', hour: 10, habitat: 'hardwood', elevationM: 400, x: p.x, z: p.z }); for (const [id, n] of [['hermit_thrush', 2], ['raccoon', 1]]) for (let i = 0; i < n; i++) { const g = e.guide.sheet(id); e.sightings.note?.({ kind: 'fauna', id, day: 3, season: 'spring', hour: 6 + i, habitat: 'hardwood', elevationM: 400, x: 20, z: 30 }, g.marks.slice(0, 2 + i).map((m) => m.id)); } viewer.met.signs.length = 0; viewer.met.signs.push('barometer'); })()`,
      full: `(() => { viewer.begin('naturalist'); viewer.at.day = 47; viewer.at.hour = 18.4; (${live})(0.8, 47); for (const id of ['bare_banks', 'tumbled_slope', 'house_field', 'travelling_stone', 'pine_wood', 'many_trunks', 'spring_garden', 'vanishing_pool', 'beech_climber', 'ridge_fire']) (${solve})(id, 30, id === 'house_field'); (${trip})('dawn_count', 0); (${trip})('one_tree', 0); canopy.hud.expedition.trips.take('frog_night', 24); viewer.learn(); viewer.met.signs.length -= 2; (${leafThrough})(viewer.book); viewer.met.signs.push('smoke', 'crickets'); })()`,
      challenge: `(() => { viewer.begin('expedition'); canopy.sim.advanceDay(9); viewer.at.day = canopy.sim.day; })()`,
    };
    const pages = { empty: EMPTY, early: EARLY, full: FULL, challenge: { today: 'today', brook: 'brook', here: 'here' } };
    for (const [state, script] of Object.entries(fill)) {
      if (only === 'checks' && state !== 'full') continue;
      await cdp.eval(script);
      if (only !== 'checks') await photograph(state, pages[state]);
      if (state === 'full') await (await import('./book-checks.mjs')).checks(cdp, check, sleep);
    }
  }
  check('no errors in the console', !errors.length, errors.slice(0, 5).join(' | '));
  process.exitCode = failed ? 1 : 0;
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
