// Photographs every texture, tiled flat and lit in 3D. Needs a build for the shared browser driver:
//   npx vite build; node tests/textures-viewer.mjs [bark|ground|blend|decals|cost ...]
// Screenshots go to SMOKE_SCREENSHOTS (default art/.cache/shots).
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';

process.env.SMOKE_SCREENSHOTS ??= 'art/.cache/shots';
process.env.SMOKE_APP_PORT ??= '4186';
process.env.SMOKE_CDP_PORT ??= '9346';
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

const PORT = Number(process.env.SMOKE_APP_PORT) + 1;
const BARKS = [
  ['sugar_maple', 'silver_maple', 'american_beech', 'paper_birch'],
  ['yellow_birch', 'red_oak', 'white_oak', 'american_chestnut'],
  ['american_elm', 'eastern_hemlock', 'white_pine', 'red_spruce'],
  ['black_spruce', 'tamarack', 'balsam_fir', 'speckled_alder'],
];
const GROUNDS = ['hardwood_litter', 'needle_duff', 'sphagnum', 'feather_moss', 'meadow_turf', 'alpine_turf', 'farm_soil', 'stream_gravel', 'wet_mud', 'granite', 'fieldstone', 'snow', 'charred'];
const BLENDS = [['meadow_turf', 'hardwood_litter', 'needle_duff', 'feather_moss'], ['granite', 'alpine_turf', 'snow'], ['meadow_turf', 'wet_mud', 'stream_gravel'], ['farm_soil', 'charred', 'fieldstone', 'sphagnum']];

async function main() {
  const asked = process.argv.slice(2);
  const want = (k) => !asked.length || asked.includes(k);
  // Its own cache keeps the shared node_modules untouched.
  const server = await createServer({ cacheDir: 'art/.cache/vite', server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false }, optimizeDeps: { include: ['three/webgpu', 'three/tsl'] }, logLevel: 'error' });
  await server.listen();
  const { cdp, errors } = await launch();
  await sleep(500);
  errors.length = 0;
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/tests/textures-viewer.html` });
  await waitFor(async () => (await cdp.eval('!!window.viewer')) || (errors.length && Promise.reject(new Error(errors.join('\n')))), 60000, 'viewer').catch((e) => {
    throw new Error(`${e.message}\n${errors.join('\n')}`);
  });
  console.log(await cdp.eval('`${viewer.backend}, textures loaded in ${viewer.loadMs} ms, ${viewer.megabytes} MB, missing: ${viewer.missing.join() || "none"}`'));
  const shoot = async (call, name) => {
    await cdp.eval(call);
    await sleep(250);
    await cdp.screenshot(name);
  };
  if (want('bark')) {
    for (const [i, ids] of BARKS.entries()) {
      await shoot(`viewer.flat(${JSON.stringify(ids)}, 'bark')`, `bark-${i + 1}-tiled`);
      await shoot(`viewer.trunks(${JSON.stringify(ids)})`, `bark-${i + 1}-lit`);
    }
    await shoot(`viewer.trunks(['sugar_maple', 'yellow_birch', 'eastern_hemlock', 'red_oak'], true)`, 'bark-moss');
  }
  if (want('ground')) {
    for (let i = 0; i < GROUNDS.length; i += 2) await shoot(`viewer.flat(${JSON.stringify(GROUNDS.slice(i, i + 2))}, 'ground')`, `ground-${i / 2 + 1}-tiled`);
    for (const id of GROUNDS) await shoot(`viewer.ground(['${id}'])`, `ground-${id}`);
  }
  if (want('blend')) for (const [i, ids] of BLENDS.entries()) await shoot(`viewer.ground(${JSON.stringify(ids)}, 0.5)`, `blend-${i + 1}`);
  if (want('decals')) {
    await shoot(`viewer.decals('farm_soil')`, 'decals-soil');
    await shoot(`viewer.decals('snow')`, 'decals-snow');
  }
  if (want('cost')) {
    const ms = async (a) => (await cdp.eval(`viewer.cost(${JSON.stringify(a)})`)).toFixed(2);
    console.log(`frame cost at 1600x900: plain ${await ms(null)} ms, one layer ${await ms(['hardwood_litter'])} ms, four layers ${await ms(BLENDS[0])} ms`);
  }
  if (errors.length) throw new Error(`Console errors:\n${errors.join('\n')}`);
  cdp.ws.close();
  await server.close();
}

main()
  .then(() => {
    cleanup();
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    cleanup();
    process.exit(1);
  });
