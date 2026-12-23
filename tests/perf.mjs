// Frame-cost benchmark: `npm run perf` (needs a build). Batches of frames are timed until the GPU has
// finished them, so the numbers are not capped by vsync. Pass --breakdown to switch subsystems off one at a time.
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';

const BREAKDOWN = process.argv.includes('--breakdown');
/** `--only=forest` limits the breakdown to matching rows. */
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '';

const RESTORE = `(() => {
  const s = canopy.sim; s.reset('sandbox');
  const banks = new Set(); for (const t of s.streamPath) for (const n of s.neighbors(t)) if (n.terrain === 'bank') banks.add(n);
  for (const b of banks) { s.plant(b.x, b.z, 'speckled_alder'); s.plant(b.x, b.z, 'blue_flag_iris'); }
  s.tiles.filter(t => t.terrain === 'meadow').slice(0, 12).forEach(m => s.plant(m.x, m.z, 'common_milkweed'));
  s.advanceDay(22);
})()`;

const VIEWS = {
  'open valley': `canopy.scene.player.teleport(-20, -60); canopy.scene.player.lookAt(0, -2, 40)`,
  'forest edge': `canopy.scene.player.teleport(0, 0); canopy.scene.player.lookAt(120, 10, 0)`,
  'inside forest': `(() => {
    const t = canopy.scene.landscape.forest.trees.filter((t) => t.id === 'sugar_maple' && Math.abs(t.x) > 108 && Math.abs(t.x) < 150 && Math.abs(t.z) < 130).sort((a, c) => Math.abs(a.x) - Math.abs(c.x))[0];
    const s = Math.sign(t.x);
    canopy.scene.player.teleport(t.x - s * 15, t.z + 7);
    canopy.scene.player.lookAt(t.x, canopy.scene.terrain.heightAt(t.x, t.z) + 7, t.z);
  })()`,
  'farm clearing': `(() => { const p = canopy.scene.terrain.land.place('farm'); canopy.scene.player.teleport(p.x, p.z); canopy.scene.player.lookAt(-520, 260, -500); })()`,
  'bog': `(() => { const p = canopy.scene.terrain.land.place('bog'); canopy.scene.player.teleport(p.x + 40, p.z + 30); canopy.scene.player.lookAt(p.x, p.z > 0 ? 50 : 50, p.z); })()`,
  'alder bank': standBeside(9, 1, 0.6),
};

/** Runs in the page: drives frames by hand and waits for the GPU after each batch. */
const MEASURE = `async (batches) => {
  const BATCH = 8, frames = batches * BATCH;
  const sm = canopy.scene;
  const queue = sm.renderer.backend.device?.queue;
  sm.renderer.setAnimationLoop(null);
  const cpu = [], total = [], parts = {};
  const wrapped = [];
  const wrap = (label, obj, name) => {
    const own = Object.hasOwn(obj, name), fn = obj[name];
    parts[label] = 0;
    obj[name] = function (...a) { const t = performance.now(); try { return fn.apply(this, a); } finally { parts[label] += performance.now() - t; } };
    wrapped.push(() => { if (own) obj[name] = fn; else delete obj[name]; });
  };
  // Three.js redraws shadows once per node frame, which only its own animation loop advances.
  const step = () => { sm.renderer._nodes.nodeFrame.update(); sm.frame(); };
  for (let i = 0; i < 10; i++) { step(); await queue?.onSubmittedWorkDone(); }
  wrap('atmosphere', sm.atmosphere, 'update'); wrap('water', sm.water, 'tick'); wrap('foliage', sm.foliage, 'tick');
  wrap('trees', sm.trees, 'tick'); wrap('forest lod', sm.landscape, 'updateLod'); wrap('wildlife', sm.wildlife, 'tick');
  wrap('sound', sm.sound, 'update'); wrap('hud', sm, 'onFrame'); wrap('render', sm.renderer, 'render');
  let draws = 0, tris = 0;
  const info = sm.renderer.info;
  // Batches average out the coarse polling of GPU completion.
  for (let b = 0; b < batches; b++) {
    const start = performance.now();
    for (let i = 0; i < BATCH; i++) {
      const t = performance.now();
      info.reset();
      step();
      draws += info.render.drawCalls / frames; tris += info.render.triangles / frames;
      cpu.push(performance.now() - t);
    }
    await queue?.onSubmittedWorkDone();
    total.push((performance.now() - start) / BATCH);
  }
  wrapped.forEach((undo) => undo());
  const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  sm.renderer.setAnimationLoop(() => sm.frame());
  return {
    cpu: median(cpu), total: median(total), draws: Math.round(draws), tris,
    parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, +(v / frames).toFixed(2)])),
  };
}`;

/** Each entry disables one subsystem (off) and puts it back (on). */
const hide = (path) => ({ off: `canopy.scene.${path}.visible = false`, on: `canopy.scene.${path}.visible = true` });
const tier = (i) => {
  const set = (v) => `canopy.scene.landscape.forest.variants.forEach((m) => m.tiers[${i}].forEach((o) => (o.visible = ${v})))`;
  return { off: set(false), on: set(true) };
};
const TOGGLES = {
  'everything hidden': { off: `canopy.scene.scene.visible = false`, on: `canopy.scene.scene.visible = true` },
  'no shadows': { off: `canopy.scene.renderer.shadowMap.enabled = false`, on: `canopy.scene.renderer.shadowMap.enabled = true` },
  'no forest': hide('landscape.forest.group'),
  'no near forest': tier(0),
  'no mid forest': tier(1),
  'no far forest': tier(2),
  'no planted trees': hide('trees.group'),
  'no herbs/grass': hide('foliage.group'),
  'no water': hide('water.group'),
  'no terrain': hide('terrain.mesh'),
  'no landscape': hide('landscape.group'),
  'no waterfall': hide('waterfall.group'),
  'no sky': { off: `canopy.scene.atmosphere.sky.material.visible = false`, on: `canopy.scene.atmosphere.sky.material.visible = true` },
  'no mist': { off: `canopy.scene.atmosphere.mist.forEach(m => m.visible = false)`, on: `canopy.scene.atmosphere.mist.forEach(m => m.visible = true)` },
  'without horizon culling': {
    off: `canopy.scene.landscape.horizon.hides = () => false; canopy.scene.view.invalidate()`,
    on: `delete canopy.scene.landscape.horizon.hides; canopy.scene.view.invalidate()`,
  },
  'half resolution': { off: `canopy.scene.renderer.setPixelRatio(0.5)`, on: `canopy.scene.renderer.setPixelRatio(1)` },
};

async function main() {
  const { cdp } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 60000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="expedition"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause()`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  console.log('GPU', await cdp.eval(`navigator.gpu?.requestAdapter().then((a) => a ? [a.info.vendor, a.info.architecture, a.info.description].join(' ') : 'none')`), '| 1600x900,', await cdp.eval(`canopy.scene.backend`));
  await cdp.eval(RESTORE);
  await sleep(2500);
  await cdp.eval(`canopy.scene.adaptive = false; canopy.scene.trees.flush(); canopy.scene.setTimeOfDay('noon')`);
  await sleep(2500);

  const report = async (label) => {
    const r = await cdp.eval(`(${MEASURE})(6)`);
    console.log(`${label.padEnd(30)} ${r.total.toFixed(1).padStart(6)} ms  (cpu ${r.cpu.toFixed(1).padStart(5)})  ${(1000 / r.total).toFixed(0).padStart(4)} fps  ${(r.tris / 1e6).toFixed(2)}M tris  ${r.draws} draws`);
    return r;
  };
  for (const [name, view] of Object.entries(VIEWS)) {
    await cdp.eval(view);
    await sleep(1200);
    const base = await report(name);
    if (!BREAKDOWN) continue;
    console.log('    cpu ms', JSON.stringify(base.parts));
    for (const [label, t] of Object.entries(TOGGLES).filter(([l]) => l.includes(ONLY))) {
      await cdp.eval(t.off);
      await sleep(300);
      await report(`  ${label}`);
      await cdp.eval(t.on);
      await sleep(300);
    }
  }
  cdp.ws.close();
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
