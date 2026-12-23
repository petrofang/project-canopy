// Photographs every piece of landscape evidence as a walker first meets it, from afar and close by, in summer, late
// autumn and snow. Usage: node tests/clue-shots.mjs <output dir> [--views=<file>] [--only=beaver_dam,cellar_hole]
// [--when=summer,late_autumn,snow] [--light=noon] [--all] (needs a build). The first run with --views writes down where it stood; later
// runs stand in the same places, so that two builds can be compared. --all takes every piece of a kind, not one per place.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
const flag = (name, fallback = '') => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = flag('only').split(',').filter(Boolean);
const DAYS = { spring: 6, summer: 22, late_autumn: 43, snow: 52 };
const when = flag('when', 'summer,late_autumn,snow').split(',');
const kept = flag('views');

async function main() {
  const { cdp, errors } = await launch();
  const js = (code) => cdp.eval(code);
  await waitFor(() => js(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 120000, '3D renderer');
  await js(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => js(`!!window.canopy?.hud`), 20000, 'HUD');
  await js(`canopy.hud.hidePause(); canopy.scene.adaptive = false; canopy.scene.weather.force('${flag('sky', 'fair')}'); canopy.scene.held.root.scale.setScalar(0.0001); document.head.insertAdjacentHTML('beforeend', '<style>#hud, .lb-backdrop, .pause, .tutorial { display: none !important }</style>')`);
  await waitFor(() => js(`canopy.scene.fps > 0`), 60000, 'first frames');

  /** One of each kind at each place: the one nearest its middle, from the side the player comes. */
  const plan = await js(`(() => {
    const s = canopy.scene, land = s.terrain.land, seen = new Set(), views = [];
    const near = (e) => { const p = land.place(e.place); return Math.hypot(e.x - p.x, e.z - p.z); };
    for (const e of [...s.evidence.pieces].map((p) => p.plan).sort((a, b) => near(a) - near(b))) {
      const key = e.place + '-' + e.id;
      if (seen.has(key) && !${process.argv.includes('--all')}) continue;
      const n = views.filter((v) => v.key.startsWith(key)).length;
      seen.add(key);
      const p = land.place(e.place);
      const at = near(e) > 3 ? Math.atan2(p.z - e.z, p.x - e.x) : Math.atan2(-p.z * 0.4 - e.z * 0.6, -p.x);
      views.push({ key: n ? key + '-' + n : key, id: e.id, x: e.x, z: e.z, angle: at });
    }
    return views;
  })()`);
  const views = kept && existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : plan;
  // Finishes ground, plants and clues at once, however slow the machine.
  const settled = async () => {
    await sleep(350);
    await js(`(() => {
      const s = canopy.scene, u = s.understory, { x, z } = s.player.position, now = performance.now;
      s.player.update(0);
      s.camera.updateMatrixWorld();
      s.view.update(s.camera, s.atmosphere.lightDir);
      s.landscape.wild.update(s.camera.position, Infinity);
      while (s.evidence.update(x, z));
      while (s.trails.update(x, z));
      // With the clock stopped it does everything in one go, and draws it once.
      u.draw = () => {};
      performance.now = () => 0;
      try { for (let i = 0; i < 9 && !u.settled; i++) u.update(s.view, false, s.season, (s.sim.day % 15) + 1); }
      finally { performance.now = now; delete u.draw; }
      u.dirty = true;
      s.view.invalidate();
    })()`);
  };

  for (const season of when) {
    await js(`canopy.sim.day = ${DAYS[season]}; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('${flag('light', 'noon')}')`);
    for (const v of views) {
      if (only.length && !only.includes(v.id)) continue;
      if (!v.far) {
        await js(`canopy.scene.player.teleport(${v.x} + Math.cos(${v.angle}) * 14, ${v.z} + Math.sin(${v.angle}) * 14)`);
        await settled();
        const f = await js(`(() => { const f = canopy.scene.evidence.pieces.find((p) => p.plan.x === ${v.x} && p.plan.z === ${v.z}).focus; return { x: f.x, z: f.z, up: f.y - canopy.scene.terrain.heightAt(f.x, f.z), radius: f.radius }; })()`);
        const far = Math.max(9, f.radius * 3 + 8);
        const close = Math.max(2.4, Math.min(9, f.radius * 2.4));
        Object.assign(v, { aim: [f.x, f.up, f.z], far: [f.x + Math.cos(v.angle) * far, f.z + Math.sin(v.angle) * far], near: [f.x + Math.cos(v.angle) * close, f.z + Math.sin(v.angle) * close] });
      }
      for (const range of ['far', 'near']) {
        const [x, z] = v[range];
        await js(`(() => { const s = canopy.scene; s.player.teleport(${x}, ${z}); s.player.lookAt(${v.aim[0]}, s.terrain.heightAt(${v.aim[0]}, ${v.aim[2]}) + ${v.aim[1]}, ${v.aim[2]}); })()`);
        await settled();
        await sleep(range === 'far' ? 1300 : 700);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
        writeFileSync(join(out, `${v.key}-${season}-${range}.jpg`), Buffer.from(data, 'base64'));
      }
      console.log(season, v.key);
    }
  }
  if (kept) writeFileSync(kept, JSON.stringify(views, null, 1));
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
  cdp.ws.close();
}

main()
  .catch((err) => console.error(err))
  .finally(() => {
    cleanup();
    process.exit(0);
  });
