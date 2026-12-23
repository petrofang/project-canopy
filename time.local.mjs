process.env.SMOKE_SCREENSHOTS = 'shots.local';
const { cleanup, launch, sleep, waitFor } = await import('./tests/browser.mjs');
const { cdp, errors } = await launch();
try {
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, 'r');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = 20; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('noon'); canopy.scene.adaptive=false; canopy.scene.frame = canopy.scene.frame.bind(canopy.scene); 0`);
  await sleep(3000);
  const time = (n) => cdp.eval(`(async () => { const t = []; let last = performance.now(); for (let i = 0; i < ${n}; i++) { await new Promise(requestAnimationFrame); const now = performance.now(); t.push(now - last); last = now; } t.sort((a, b) => a - b); return { median: +t[t.length >> 1].toFixed(1), worst: +t.at(-1).toFixed(0) }; })()`);
  for (const [place, yaw] of [['reach', 0.3], ['farm', -0.6], ['sugarbush', 1], ['summit', 2]]) {
    await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('${place}'); s.player.teleport(p.x+6, p.z+14, ${yaw}, -0.03); })()`);
    await sleep(3000);
    for (let k = 0; k < 2; k++) {
      const eye = await time(25), tri = await cdp.eval('canopy.scene.renderer.info.render.triangles');
      await cdp.eval(`canopy.hud.glasses.raise(true)`);
      const up = await time(25);
      await sleep(1500);
      const glass = await time(25), tri2 = await cdp.eval('canopy.scene.renderer.info.render.triangles');
      await cdp.eval(`canopy.hud.glasses.raise(false)`);
      await time(20);
      console.log(place, 'eye', eye, tri, '| raising', up, '| glasses', glass, tri2);
    }
  }
  console.log(errors.slice(0,3));
} catch (e) { console.error(e); } finally { cleanup(); process.exit(0); }
