// Photographs every place a map appears, as somebody a few weeks into the valley would find it: the paper map, the
// field book's Places pages and one of its entries, the page of the brook, and the tracing over the reach.
// Usage: node tests/onemap-tour.mjs <output dir> [--size=1280x720] [--only=places,entry]   (needs a build)
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'dist-ssr/onemap';
process.env.SMOKE_SCREENSHOTS = out;
mkdirSync(out, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');
const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const [width, height] = flag('size', '1280x720').split('x').map(Number);
const only = flag('only', '').split(',').filter(Boolean);

/** A few weeks of play: places reached and heard of, records in and out of them, a mended brook, pencil on the map. */
export const PLAYED = `(() => {
  const { scene: s, sim, hud } = canopy, x = hud.expedition, land = s.terrain.land;
  hud.hidePause();
  document.querySelector('.tutorial')?.classList.add('hidden');
  sim.day = 22;
  const note = (kind, id, px, pz, day = 20, hour = 11) => x.logbook.record({ kind, id, x: px, z: pz, day, hour, season: 'summer', habitat: land.habitatAt(px, pz), elevationM: land.elevationM(px, pz) });
  for (const id of ['reach', 'falls', 'farm', 'sugarbush', 'erratic']) { const p = land.place(id); x.arrive(id, { x: p.x, z: p.z, day: 18, hour: 10, season: 'summer', habitat: land.habitatAt(p.x, p.z), elevationM: land.elevationM(p.x, p.z) }); }
  for (const id of ['vernal', 'blowdown', 'ravine']) x.revealed.add(id);
  const at = (id, dx, dz) => { const p = land.place(id); return [p.x + dx, p.z + dz]; };
  note('fauna', 'hermit_thrush', ...at('falls', 8, 6)); note('fauna', 'hermit_thrush', ...at('sugarbush', -20, 14), 21); note('fauna', 'hermit_thrush', -190, 40, 21, 18); note('fauna', 'hermit_thrush', -260, 150, 19, 7);
  const flora = x.logbook.entries.filter((e) => e.kind === 'flora').slice(0, 24);
  flora.forEach((e, i) => note('flora', e.id, ...at(['reach', 'farm', 'sugarbush', 'erratic', 'falls'][i % 5], (i % 7) * 4 - 12, (i % 3) * 7 - 7)));
  sim.streamPath.forEach((t, i) => { if (i === 6 || i === 11) sim.placeRiffle(t.x, t.z); if (i === 15) t.hasDam = true; });
  sim.tiles.filter((t) => t.terrain === 'bank').forEach((t, i) => { if (i % 5 === 0) sim.plant(t.x, t.z, 'speckled_alder'); else if (i % 13 === 3) t.invasive = 1; });
  hud.mapDesk.map.notes.addMark({ x: 210, z: 60 }, 'spring, good water');
  hud.mapDesk.map.notes.addLine([{ x: 40, z: -86 }, { x: 80, z: -40 }, { x: 150, z: -10 }, { x: 206, z: 54 }]);
  const c = s.landscape.camp; s.player.teleport(c.x + 2, c.z + 5);
})()`;

const settled = `canopy.hud.mapDesk.map.sharp?.view === Object.values(canopy.hud.mapDesk.map.view).join()`;
const click = (selector) => `document.querySelector(${JSON.stringify(selector)})?.click()`;

const SHOTS = {
  sheet: [`canopy.hud.mapDesk.open()`, settled],
  'sheet-close': [`canopy.hud.mapDesk.map.look(150, 20, 1.6)`, settled],
  shut: [`canopy.hud.mapDesk.map.close()`],
  places: [`canopy.hud.logbook.open('places')`],
  entry: [`canopy.hud.logbook.showEntry('hermit_thrush')`],
  'places-known': [`canopy.scene.terrain.land.places.forEach((p) => { canopy.hud.expedition.revealed.add(p.id); canopy.hud.expedition.visited.add(p.id); }); canopy.hud.logbook.open('places')`],
  'entry-place': [`canopy.hud.logbook.showEntry('place:farm')`],
  'shut-book': [`canopy.hud.logbook.close()`],
  survey: [`canopy.hud.journal('survey')`],
  tracing: [`document.querySelector('.bk-reach .bk-sheet button').click()`, settled],
  'tracing-land': [`document.querySelector('[data-reading="ph"]').click()`, settled],
  'shut-map': [`canopy.hud.mapDesk.map.close()`],
  'shut-survey': [`canopy.hud.closeJournal()`],
  tag: [`canopy.hud.mapDesk.open({ x: 200, z: 60, scale: 1.3 })`, settled],
  guided: [`localStorage.setItem('canopy.settings', JSON.stringify({ wayfinding: 'guided' })); canopy.hud.mapDesk.map.close(); canopy.hud.logbook.showEntry('hermit_thrush')`],
};

let failed = false;
try {
  const { cdp, errors } = await launch();
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`localStorage.setItem('canopy.settings', '{}')`);
  await cdp.eval(PLAYED);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 120000, 'first frames');
  for (const [name, [body, until]] of Object.entries(SHOTS)) {
    await cdp.eval(body);
    await sleep(900);
    if (until) await waitFor(() => cdp.eval(until), 60000, name);
    if (name.startsWith('shut') || (only.length && !only.includes(name))) continue;
    if (name === 'tag') await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(width / 2 + 120 * 1.3), y: Math.round(height / 2 + 110 * 1.3) });
    await sleep(500);
    await cdp.screenshot(`${name}-${width}`);
    console.log(name);
  }
  if (errors.length) throw new Error([...new Set(errors)].join('\n'));
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  cleanup();
}
process.exit(failed ? 1 : 0);
