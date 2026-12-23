// Photographs the compass in the hand, in different lights and at different headings.
//   node tests/compass-viewer.mjs [shot names…]          in a bare clearing (--webgl for the fallback renderer)
//   node tests/compass-viewer.mjs --game [shot names…]   in the valley itself
// Pictures go to SMOKE_SCREENSHOTS, or shots.local/ (git-ignored) by default.
import { mkdirSync } from 'node:fs';
import { build } from 'vite';

process.env.SMOKE_SCREENSHOTS ??= 'shots.local';
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');
const { takeBearing } = await import('./ring-hand.mjs');

const SHOTS = {
  'noon-north': { heading: 0, bezel: 0 },
  'noon-north-close': { heading: 0, bezel: 14, close: true },
  'noon-east-close': { heading: 90, bezel: 104, close: true },
  'macro-raised': { heading: 40, bezel: 54, fov: 32, pitch: -20 },
  'macro-close': { heading: 200, bezel: 300, close: true, fov: 34 },
  'dusk-set': { heading: 118, bezel: 118, phase: 0.735, adjustment: -14 },
  'dusk-set-close': { heading: 118, bezel: 118, phase: 0.735, adjustment: -14, close: true },
  'night-west': { heading: 270, bezel: 284, phase: 0.97 },
  'night-west-close': { heading: 270, bezel: 284, phase: 0.97, close: true },
  swinging: { heading: 60, bezel: 74, settle: 0.1 },
  down: { heading: 30, bezel: 44, pitch: -50 },
};
/** Where to stand (a place, or an offset from camp), which way to face and what to have set. */
const GAME = {
  'noon-north': { place: 'farm', heading: 0, light: 'noon', bezel: 14 },
  'noon-north-close': { place: 'farm', heading: 0, light: 'noon', bezel: 14, close: true },
  'noon-east': { place: 'reach', heading: 90, light: 'noon', bezel: 0 },
  'dusk-set': { place: 'ridge', heading: 250, light: 'dusk', bezel: 264 },
  'dusk-set-close': { place: 'ridge', heading: 250, light: 'dusk', bezel: 264, close: true },
  'night-north': { place: 'farm', heading: 0, light: 'night', bezel: 0 },
  'night-north-close': { place: 'farm', heading: 0, light: 'night', bezel: 0, close: true },
  'woods-true': { place: 'sugarbush', heading: 118, light: 'noon', bezel: 118, adjustment: -14 },
  'take-bearing': { place: 'erratic', heading: 300, light: 'noon', take: true },
  walking: { place: 'farm', heading: 40, light: 'noon', bezel: 54, walk: true },
  iron: { place: 'sugarbush', offset: [31.5, 26], heading: 0, light: 'noon', bezel: 14 },
  screw: { place: 'erratic', heading: 0, light: 'noon', bezel: 14, script: `w.book.learn('declination')`, hold: 'KeyX' },
  directions: { place: 'vernal', offset: [60, 60], heading: 200, light: 'noon', down: true },
  guided: { place: 'vernal', offset: [60, 60], heading: 200, light: 'noon', down: true, script: `(() => { const s = document.querySelector('[data-set="wayfinding"]'); s.value = 'guided'; s.dispatchEvent(new Event('input')); })()` },
  journal: { place: 'farm', heading: 0, light: 'noon', down: true, script: `hud.journal('log'); document.querySelectorAll('.notice-pages details')[1].open = true` },
};
const game = process.argv.includes('--game');
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));

async function inTheClearing(cdp) {
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${process.env.SMOKE_APP_PORT ?? 4174}/tests/compass-viewer.html${process.argv.includes('--webgl') ? '?webgl' : ''}` });
  await waitFor(() => cdp.eval('!!window.compassViewer'), 60000, 'the viewer');
  for (const [name, shot] of Object.entries(SHOTS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const r = await cdp.eval(`compassViewer.show(${JSON.stringify(shot)})`);
    await cdp.screenshot(`compass-${name}`);
    await sleep(120);
    await cdp.screenshot(`compass-${name}`);
    console.log(`${name.padEnd(18)} reads ${r.reading.toFixed(1)}, off ${r.off.toFixed(1)}  (${r.triangles} triangles, ${r.meshes} meshes)`);
  }
}

async function inTheValley(cdp) {
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.scene.adaptive = false; canopy.sim.day = 20; document.querySelector('.notice-page').style.visibility = '${process.argv.includes('--clean') ? 'hidden' : 'visible'}'; canopy.scene.syncFromSim(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 120000, 'first frames');
  for (const [name, s] of Object.entries(GAME)) {
    if (wanted.length && !wanted.includes(name)) continue;
    await cdp.eval(`(() => {
      const { scene, hud } = canopy, w = hud.wayfinding, p = scene.terrain.land.place('${s.place}');
      scene.setTimeOfDay('${s.light}');
      scene.player.teleport(p.x + ${s.offset?.[0] ?? 6}, p.z + ${s.offset?.[1] ?? 14}, ${(-s.heading * Math.PI) / 180}, -0.12);
      w.raise(true);
      w.book.adjustment = scene.compass.adjustment = ${s.adjustment ?? 0};
      ${s.bezel === undefined ? '' : `w.setBearing(${s.bezel});`}
      scene.compass.close = ${!!s.close};
      if (${!!s.down}) w.raise(false);
      ${s.script ?? ''};
    })()`);
    await sleep(1500);
    if (s.take) await takeBearing(cdp);
    if (s.walk) await cdp.keyDown('KeyW');
    if (s.hold) await cdp.keyDown(s.hold);
    // The needle settles in game time, which runs slow on a busy machine.
    if (s.walk || s.down || s.hold) await sleep(2500);
    else await waitFor(() => cdp.eval(`canopy.scene.compass.steady`), 60000, 'a steady needle');
    await sleep(3500);
    await cdp.screenshot(`compass-game-${name}`);
    if (s.walk) await cdp.keyUp('KeyW');
    if (s.hold) await cdp.keyUp(s.hold);
    console.log(name.padEnd(18), await cdp.eval(`(() => { const c = canopy.scene.compass; return 'reads ' + c.reading.toFixed(1) + ', heading ' + c.heading.toFixed(1) + ', off ' + c.off.toFixed(1) + ', ' + canopy.scene.fps + ' fps, note: ' + document.querySelector('.compass-note').textContent; })()`));
  }
}

let failed = false;
try {
  await build({ logLevel: 'error', build: { rolldownOptions: { input: ['index.html', 'tests/compass-viewer.html'] } } });
  const { cdp, errors } = await launch();
  if (game) await inTheValley(cdp);
  else await inTheClearing(cdp);
  if (errors.length) {
    failed = true;
    console.error([...new Set(errors)].slice(0, 8).join('\n'));
  }
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  cleanup();
}
process.exit(failed ? 1 : 0);
