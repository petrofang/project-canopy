process.env.SMOKE_SCREENSHOTS = 'shots.local';
const { cleanup, launch, sleep, waitFor } = await import('./tests/browser.mjs');
const { cdp, errors } = await launch();
try {
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, 'r');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = 20; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('noon'); canopy.scene.adaptive=false; 0`);
  await cdp.eval(`(() => { const s = canopy.scene; window.slow = []; const wrap = (o, k, n) => { const f = o[k]; o[k] = function (...a) { const t = performance.now(); const r = f.apply(this, a); const d = performance.now() - t; if (d > 18) slow.push(n + ' ' + d.toFixed(0)); return r; }; };
    wrap(s.foliage, 'tick', 'foliage'); wrap(s.landscape, 'updateLod', 'lod'); wrap(s.understory, 'update', 'understory'); wrap(s.landscape.wild, 'update', 'wild'); wrap(s.fauna, 'update', 'fauna'); wrap(s.atmosphere, 'update', 'atmosphere'); wrap(s.binoculars, 'tick', 'glasses'); wrap(s.binoculars, 'aim', 'aim'); wrap(s.renderer, 'render', 'render'); wrap(s.binoculars.lens, 'render', 'lens'); wrap(s, 'onFrame', 'hud'); wrap(s, 'changeView', 'change'); wrap(s.evidence, 'update', 'evidence'); wrap(s.renderer._pipelines, 'getForRender', 'PIPELINE'); wrap(s, 'frame', 'frame'); wrap(s.renderer.backend, 'createRenderPipeline', 'createpipe'); wrap(s.renderer._nodes, 'getForRender', 'nodes'); s.renderer.setAnimationLoop(() => s.frame()); })()`);
  await sleep(3000);
  for (const [place, yaw] of [['reach', 0.3], ['farm', -0.6], ['sugarbush', 1], ['summit', 2]]) {
    await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('${place}'); s.player.teleport(p.x+6, p.z+14, ${yaw}, -0.03); })()`);
    await sleep(4000);
    await cdp.eval(`slow.length = 0; canopy.hud.glasses.raise(true)`);
    await sleep(3000);
    console.log(place, 'UP', (await cdp.eval('slow.join(", ")')).slice(0, 900));
    await cdp.eval(`slow.length = 0; canopy.hud.glasses.raise(false)`);
    await sleep(2000);
    console.log(place, 'DOWN', (await cdp.eval('slow.join(", ")')).slice(0, 700));
  }
  console.log(errors.slice(0,3));
} catch (e) { console.error(e); } finally { cleanup(); process.exit(0); }
