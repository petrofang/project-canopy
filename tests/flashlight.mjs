// The flashlight, looked at and timed (needs a build):
//   node tests/flashlight.mjs shots <output dir> [--only=forest,pond] [--day=20]   photographs each place dark, white and red
//   node tests/flashlight.mjs perf [rounds] [--options]                                  times GPU frames, variants interleaved
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';

const [, , command, arg] = process.argv;
const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;

/** Stands at an offset from a place and looks at a point `ahead` metres away, `drop` below the eye. */
const at = (place, dx, dz, yaw, pitch) => `(() => { const s = canopy.scene, p = s.terrain.land.place('${place}'); s.player.teleport(p.x + ${dx}, p.z + ${dz}, ${yaw}, ${pitch}); })()`;
/** Beside a pond, looking across the near shore. */
const shore = (id, back, pitch) => `(() => { const s = canopy.scene, w = s.terrain.land.waters.find((w) => w.id === '${id}'); s.player.teleport(w.x + w.rx + ${back}, w.z, Math.PI / 2 + 0.25, ${pitch}); })()`;
/** Facing a trunk of a species in the deep forest. */
const trunk = (id, away) => `(() => { const s = canopy.scene; const t = s.landscape.forest.trees.filter((t) => t.id === '${id}' && t.height > 9 && Math.abs(t.x) > 110 && Math.abs(t.x) < 260).sort((a, b) => Math.abs(a.z) - Math.abs(b.z))[0]; s.player.teleport(t.x + ${away}, t.z + ${away} * 0.35); s.player.lookAt(t.x - 1.5, t.y + 1.4, t.z); })()`;
export const VIEWS = {
  forest: trunk('sugar_maple', 5),
  hemlock: trunk('eastern_hemlock', 7),
  cove: at('cove', 32, 24, 0.9, -0.12),
  pond: shore('beaver_pond', 3, -0.1),
  bog: shore('bog_pool', 4, -0.12),
  stream: standBeside(9, 1, 0.6),
  farm: at('farm', 6, 8, 0.6, -0.06),
  farmwall: `(() => { const s = canopy.scene, e = s.evidence.pieces.find((p) => p.plan.id === 'stone_wall_small' || p.plan.id === 'stone_wall_large'); s.player.teleport(e.plan.x + 4, e.plan.z + 4); s.player.lookAt(e.plan.x, e.y + 0.4, e.plan.z); })()`,
  camp: `(() => { const c = canopy.scene.landscape.camp; const p = canopy.scene.player; p.teleport(c.x + 4, c.z + 9); p.lookAt(c.x - 2, c.y + 0.7, c.z); })()`,
  canopy: `(() => { ${trunk('sugar_maple', 5)}; canopy.scene.player.pitch = 0.75; })()`,
  summit: at('summit', 0, 20, 0.5, -0.15),
  ground: at('farm', 6, 8, 0.6, -0.75),
};

export async function start() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = ${flag('day', 20)}; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('${flag('light', 'night')}'); canopy.scene.adaptive = false; document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  return { cdp, errors };
}

async function shots() {
  const { cdp, errors } = await start();
  const only = flag('only', '').split(',').filter(Boolean);
  const modes = flag('modes', 'off,white,red').split(',');
  for (const [name, view] of Object.entries(VIEWS)) {
    if (only.length && !only.includes(name)) continue;
    await cdp.eval(view);
    await sleep(1500);
    for (const mode of modes) {
      while ((await cdp.eval(`canopy.scene.flashlight.mode`)) !== mode) await cdp.press('KeyL');
      await cdp.eval(`canopy.scene.flashlight.vision.level = ${flag('adapted', 0)}`);
      await sleep(1600);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      writeFileSync(join(arg, `${name}-${mode}.jpg`), Buffer.from(data, 'base64'));
    }
    console.log(name, await cdp.eval(`canopy.scene.fps + ' fps'`));
  }
  console.log(errors.length ? `ERRORS ${errors.slice(0, 5).join('\n')}` : 'no console errors');
  cdp.ws.close();
}

/**
 * GPU milliseconds of each render pass, from timestamp queries: far steadier than wall-clock time when the
 * machine is shared. Averages pairs of frames, since shadow maps take turns: { picture, rest (shadow maps), cpu }.
 */
const TIME = `async (pairs) => {
  const sm = canopy.scene, r = sm.renderer, b = r.backend;
  r.setAnimationLoop(null);
  b.trackTimestamp = true;
  const step = () => { r._nodes.nodeFrame.update(); sm.frame(); };
  const drain = async () => { await r.resolveTimestampsAsync('render'); return b.timestampQueryPool.render.timestamps; };
  for (let i = 0; i < 4; i++) step();
  await drain();
  const out = [];
  for (let p = 0; p < pairs; p++) {
    const t = performance.now();
    step(); step();
    const cpu = (performance.now() - t) / 2;
    // The picture is by far the longest pass; the others are shadow maps.
    const all = [...(await drain()).values()].sort((x, y) => y - x);
    out.push({ picture: (all[0] + all[1]) / 2, rest: all.slice(2).reduce((x, y) => x + y, 0) / 2, cpu });
  }
  b.trackTimestamp = false;
  r.setAnimationLoop(() => sm.frame());
  return out;
}`;

const set = (mode, shadows = true) => `(() => { const f = canopy.scene.flashlight; f.light.visible = true; f.timeShadows = ${shadows}; while (f.mode !== '${mode}') f.cycle(); f.glow = ${mode === 'off' ? 0 : 1}; })()`;

async function perf() {
  const { cdp, errors } = await start();
  const rounds = Number(arg) || 12;
  await sleep(4000);
  console.log(rounds, 'interleaved rounds, 1600x900,', await cdp.eval(`canopy.scene.backend`), '(GPU ms, lower quartile)');
  const built = await cdp.eval(`(async () => {
    const f = canopy.scene.flashlight, device = canopy.scene.renderer.backend.device;
    let made = 0;
    for (const k of ['createRenderPipeline', 'createRenderPipelineAsync']) { const fn = device[k].bind(device); device[k] = (d) => { made++; return fn(d); }; }
    const frames = async (n) => { for (let k = 0; k < n; k++) await new Promise(requestAnimationFrame); };
    // Evidence is still being built near the camp; wait until nothing new is compiled on its own.
    for (let quiet = 0; quiet < 3; ) { const before = made; await frames(15); quiet = made === before ? quiet + 1 : 0; }
    made = 0;
    for (let i = 0; i < 6; i++) { f.cycle(); await frames(10); }
    return made;
  })()`);
  console.log('pipelines built by six presses of the switch:', built);
  const variants = { off: set('off'), 'on, no shadows': set('white', false), on: set('white') };
  // What the switched-off light costs, against none at all and against an ordinary spotlight left at zero.
  // Slow: three.js rebuilds every material each time a light comes or goes.
  if (process.argv.includes('--options')) {
    await cdp.eval(`(() => {
      const f = canopy.scene.flashlight, SpotLight = Object.getPrototypeOf(f.light.constructor);
      const plain = (window.plainLight = new SpotLight(0xffffff, 0, 35, 0.66, 0.5));
      plain.castShadow = true; plain.shadow.autoUpdate = false; plain.shadow.mapSize.set(512, 512); plain.visible = false;
      canopy.scene.scene.add(plain, plain.target);
    })()`);
    const only = (own, plain) => `(() => { ${set('off')}; canopy.scene.flashlight.light.visible = ${own}; plainLight.visible = ${plain}; })()`;
    for (const k of Object.keys(variants)) delete variants[k];
    Object.assign(variants, { off: only(true, false), 'no light at all': only(false, false), 'plain spotlight': only(false, true) });
  }
  const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const low = (a) => [...a].sort((x, y) => x - y)[a.length >> 2] ?? 0;
  for (const name of flag('only', 'forest,pond,farmwall').split(',')) {
    await cdp.eval(VIEWS[name]);
    await sleep(3000);
    const samples = Object.fromEntries(Object.keys(variants).map((k) => [k, []]));
    for (const v of Object.values(variants)) { await cdp.eval(v); await cdp.eval(`(${TIME})(1)`); }
    for (let r = 0; r < rounds; r++) {
      const order = Object.entries(variants);
      if (r % 2) order.reverse();
      for (const [k, v] of order) {
        await cdp.eval(v);
        const got = await cdp.eval(`(${TIME})(3)`);
        samples[k].push({ picture: median(got.map((g) => g.picture)), rest: median(got.map((g) => g.rest)), cpu: median(got.map((g) => g.cpu)) });
      }
    }
    console.log(name);
    const base = samples.off;
    for (const [k, list] of Object.entries(samples)) {
      const ratio = median(list.map((x, i) => x.picture / base[i].picture));
      const change = k === 'off' ? '' : `   ${((ratio - 1) * 100).toFixed(1).padStart(5)}% against off, round by round`;
      console.log(`  ${k.padEnd(16)} picture ${low(list.map((x) => x.picture)).toFixed(1).padStart(6)} ms   shadow maps ${low(list.map((x) => x.rest)).toFixed(2)} ms   cpu ${low(list.map((x) => x.cpu)).toFixed(1)} ms${change}`);
    }
    await cdp.eval(set('off'));
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
  cdp.ws.close();
}

if (command === 'perf' || command === 'shots') (command === 'perf' ? perf() : shots())
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    cleanup();
    process.exit();
  });