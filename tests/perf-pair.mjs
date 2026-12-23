// Paired frame-cost comparison of two builds: `node tests/perf-pair.mjs <other build dir> [pairs] [--draw=ground|forest] [view ...]`.
// Both pages stay open in one browser and take turns, a few frames each, so whatever else the machine is doing
// weighs on both alike. Prints the median and quartiles of each, and of the ratio within pairs.
import { spawn } from 'node:child_process';
import { cleanup, connect, launch, sleep, waitFor } from './browser.mjs';

const draw = process.argv.find((a) => a.startsWith('--draw='))?.slice(7);
const [other, pairs = '14', ...only] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
/** Leaves only one part of the world to draw, without shadows, so that its shader decides the time. */
const ALONE = `(() => { const s = canopy.scene, keep = '${draw}' === 'ground' ? [s.terrain.mesh, s.landscape.wild.group] : [s.landscape.forest.group];
  for (const o of s.scene.children) if (!o.isLight && !o.isCamera && o !== s.landscape.group && !keep.includes(o)) { o.visible = false; Object.defineProperty(o, 'visible', { get: () => false, set() {} }); }
  for (const o of s.landscape.group.children) if (!keep.includes(o)) o.visible = false;
  s.renderer.shadowMap.enabled = false; })()`;
const PORT = Number(process.env.SMOKE_APP_PORT ?? 4174) + 1;
const teleport = (id, dx, dz, look) => `(() => { const s = canopy.scene, p = s.terrain.land.place('${id}'); s.player.teleport(p.x + ${dx}, p.z + ${dz}); s.player.lookAt(${look}); })()`;
const VIEWS = {
  'open valley': `canopy.scene.player.teleport(-20, -60); canopy.scene.player.lookAt(0, -2, 40)`,
  'at your feet': teleport('cove', 0, 0, 'p.x + 2, s.terrain.heightAt(p.x + 2, p.z) - 0.4, p.z'),
  'cove': teleport('cove', 20, 14, 'p.x, s.terrain.heightAt(p.x, p.z) + 1, p.z'),
  'spruce': teleport('spruce', 20, 14, 'p.x, s.terrain.heightAt(p.x, p.z) + 1, p.z'),
  'farm': teleport('farm', 0, 0, '-520, 260, -500'),
  'bog': teleport('bog', 40, 30, 'p.x, 50, p.z'),
};
const SETUP = `(() => {
  canopy.hud.hidePause(); canopy.sim.day = 22; canopy.scene.syncFromSim(); canopy.scene.adaptive = false; canopy.scene.setTimeOfDay('noon');
  const sm = canopy.scene, queue = sm.renderer.backend.device.queue;
  sm.renderer.setPixelRatio(1);
  sm.renderer.setAnimationLoop(null);
  const step = () => { sm.renderer._nodes.nodeFrame.update(); sm.frame(); };
  window.settle = async () => { for (let i = 0; i < 40; i++) { step(); await queue.onSubmittedWorkDone(); } };
  window.batch = async () => {
    step(); await queue.onSubmittedWorkDone();
    const t = performance.now(); let cpu = 0;
    for (let i = 0; i < 6; i++) { const c = performance.now(); step(); cpu += performance.now() - c; }
    await queue.onSubmittedWorkDone();
    return [(performance.now() - t) / 6, cpu / 6];
  };
})()`;
const quart = (a) => { const s = [...a].sort((x, y) => x - y); return [0.25, 0.5, 0.75].map((q) => s[Math.floor(q * (s.length - 1))]); };
const show = (a, d = 1) => { const [l, m, h] = quart(a); return `${m.toFixed(d).padStart(6)} (${l.toFixed(d)} – ${h.toFixed(d)})`; };

async function start(cdp) {
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="expedition"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 30000, 'HUD');
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  await cdp.eval(SETUP);
  if (draw) await cdp.eval(ALONE);
}

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1', '--outDir', other], { stdio: 'ignore' });
try {
  const { cdp: mine } = await launch();
  await start(mine);
  const theirs = await connect(`http://127.0.0.1:${PORT}/`);
  await start(theirs);
  console.log(`${'view'.padEnd(14)} ${'other build, ms'.padEnd(26)} ${'this build, ms'.padEnd(26)} this / other`);
  for (const [name, view] of Object.entries(VIEWS)) {
    if (only.length && !only.includes(name)) continue;
    for (const c of [mine, theirs]) await c.eval(`${view}; settle()`);
    const a = [], b = [], r = [];
    for (let i = 0; i < Number(pairs); i++) {
      const order = i % 2 ? [mine, theirs] : [theirs, mine];
      const got = new Map();
      for (const c of order) {
        // A page in the background is given less of the graphics card.
        await c.send('Page.bringToFront');
        got.set(c, await c.eval('batch()'));
      }
      a.push(got.get(theirs)[0]); b.push(got.get(mine)[0]); r.push(got.get(mine)[0] / got.get(theirs)[0]);
      await sleep(50);
    }
    console.log(`${name.padEnd(14)} ${show(a).padEnd(26)} ${show(b).padEnd(26)} ${show(r, 2)}`);
  }
} catch (err) {
  console.error(err);
} finally {
  server.kill();
  cleanup();
  process.exit(0);
}