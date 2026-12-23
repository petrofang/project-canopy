// Photographs everything the hand can hold, in the game, by day and at dusk, and checks that taking a thing up compiles nothing.
// Usage: node tests/hands-tour.mjs [output dir] [--light=noon,dusk] [--only=net,seed:red_spruce] [--weather=clear] (needs a build)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';

const out = process.argv[2]?.startsWith('--') ? process.env.SMOKE_SCREENSHOTS : (process.argv[2] ?? process.env.SMOKE_SCREENSHOTS);
const flag = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback).split(',');
const ALL = 'net,corer,borer,loupe,tape,ear,tracks,cobble,clear,seed:speckled_alder,seed:red_spruce,seed:northern_red_oak,seed:swamp_violet,amend:pine_needles,amend:crushed_limestone,amend:leaf_compost';

async function main() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = 20; canopy.scene.syncFromSim(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  await cdp.eval(standBeside(8, 1, 7));
  if (flag('weather', '')[0]) await cdp.eval(`canopy.scene.weather.force('${flag('weather', '')[0]}')`);
  mkdirSync(out, { recursive: true });
  const pipelines = () => cdp.eval(`canopy.scene.renderer._pipelines?.caches?.size ?? -1`);
  for (const light of flag('light', 'noon,dusk')) {
    await cdp.eval(`canopy.scene.setTimeOfDay('${light}')`);
    await sleep(4000);
    const before = await pipelines();
    for (const what of flag('only', ALL)) {
      await cdp.eval(`canopy.hud.calm.reach(60); canopy.scene.held.set('${what.split(':')[0]}', '${what}')`);
      await sleep(900);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      writeFileSync(join(out, `${light}-${what.replace(':', '_')}.jpg`), Buffer.from(data, 'base64'));
    }
    console.log(`${light}: ${before} pipelines before, ${await pipelines()} after`);
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
  cdp.ws.close();
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    cleanup();
    process.exit();
  });
