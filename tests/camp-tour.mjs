// Photographs the field station, and the light camp pitched in several habitats, by day, dusk and night (needs a build).
// Usage: node tests/camp-tour.mjs <output dir> [--only=station,hardwood] [--light=noon,dusk,night] [--day=20] [--close]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = flag('only', '').split(',').filter(Boolean);
const lights = flag('light', 'noon,dusk,night').split(',');
const close = process.argv.includes('--close');

/** Finds the best site in a habitat, looking outward from a place, and pitches there. */
const pitchIn = (habitat, place) => `(() => {
  const s = canopy.scene, land = s.terrain.land, p = land.place('${place}');
  let best = null;
  for (let i = 1; i < 9000 && (!best || best.q < 0.9); i++) {
    const r = 4 * Math.sqrt(i), x = p.x + Math.cos(i * 2.39996) * r, z = p.z + Math.sin(i * 2.39996) * r;
    if (Math.abs(x) > 740 || Math.abs(z) > 740 || land.habitatAt(x, z) !== '${habitat}') continue;
    const e = 2, slope = Math.hypot(land.height(x + e, z) - land.height(x - e, z), land.height(x, z + e) - land.height(x, z - e)) / (2 * e);
    if (slope > 0.16) continue;
    const rep = s.siteReport(x, z);
    if (rep.ok && (!best || rep.quality > best.q)) best = { x, z, q: rep.quality };
  }
  if (!best) return null;
  s.camp.pitch({ x: best.x, z: best.z, yaw: 0.6 });
  return { ...best, fire: s.camp.fire };
})()`;

/** Stands a distance off the camp at an angle from its front, and looks at it. */
const view = (at, distance, turn, up) => `(() => {
  const s = canopy.scene, c = ${at === 'station' ? '{ x: s.landscape.camp.x, z: s.landscape.camp.z, yaw: 0 }' : 's.camp.spot'};
  const a = c.yaw + ${turn};
  s.player.teleport(c.x + Math.sin(a) * ${distance}, c.z + Math.cos(a) * ${distance});
  s.player.lookAt(c.x, s.terrain.heightAt(c.x, c.z) + ${up}, c.z);
})()`;

async function main() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = ${flag('day', 20)}; canopy.scene.adaptive = false; canopy.scene.syncFromSim(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 90000, 'first frames');
  const shoot = async (name) => {
    await sleep(2400);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
  };
  // Pitching must not build new shaders: they are all compiled behind the title screen.
  const programs = () => cdp.eval(`(() => { const p = canopy.scene.renderer._pipelines; return [...p.programs.fragment.values()].map((s) => s.name || '(unnamed)'); })()`);
  await sleep(4000);
  const before = await programs();
  await cdp.eval(`(() => { const s = canopy.scene, c = s.landscape.camp; s.camp.pitch({ x: c.x + 12, z: c.z + 8, yaw: 0 }); s.player.teleport(c.x + 12, c.z + 14, 0, -0.1); })()`);
  await cdp.press('KeyK');
  await sleep(4000);
  console.log('shaders built by pitching:', (await programs()).slice(before.length).join(', ') || 'none');
  await cdp.press('Escape');
  console.log('triangles', await cdp.eval(`JSON.stringify(canopy.scene.camp.group.children.filter((o) => o.isGroup).map((g) => { let t = 0, m = 0; g.traverse((o) => { if (o.isMesh) { m++; t += o.geometry.index.count / 3; } }); return m + ' meshes, ' + t + ' triangles'; }))`));

  const sites = [
    ['station', null], ['hardwood', 'vernal'], ['old_field', 'farm'], ['spruce_fir', 'spruce'], ['oak_ridge', 'ridge'], ['rich_cove', 'cove'], ['meadow', 'reach'],
  ];
  for (const [id, place] of sites) {
    if (only.length && !only.includes(id)) continue;
    if (place) {
      const site = await cdp.eval(pitchIn(id, place));
      if (!site) {
        console.log(id, 'no site');
        continue;
      }
      console.log(id, `(${site.x.toFixed(0)}, ${site.z.toFixed(0)}) quality ${site.q.toFixed(2)} · ${site.fire.why}`);
    }
    const angles = place ? (close ? [['close', 2.7, 0.35, 0.35]] : [['', 4.6, 0.25, 0.55]]) : close ? [['close', 3.4, 0.75, 0.6], ['table', 3.2, 1.9, 0.5]] : [['', 6.2, 0.42, 0.75]];
    for (const light of lights) {
      await cdp.eval(`canopy.scene.setTimeOfDay('${light}')`);
      for (const [tag, d, turn, up] of angles) {
        await cdp.eval(view(place ? 'tent' : 'station', d, turn, up));
        await shoot([id, tag, light].filter(Boolean).join('-'));
      }
    }
    console.log(id, await cdp.eval(`canopy.scene.fps + ' fps, ' + canopy.scene.renderer.info.render.triangles + ' triangles'`));
  }
  if (close && (!only.length || only.includes('station'))) {
    for (const light of lights) {
      await cdp.eval(`(() => { const s = canopy.scene, c = s.landscape.camp; s.setTimeOfDay('${light}'); s.player.teleport(c.x + 1.35, c.z - 0.45); s.player.lookAt(c.x + 2.7, c.y + 0.7, c.z - 1.3); })()`);
      await shoot(`station-desk-${light}`);
    }
  }
  // --preview: what the player sees while choosing a site, good and bad.
  if (process.argv.includes('--preview')) {
    await cdp.eval(`canopy.scene.camp.pack(); canopy.scene.setTimeOfDay('noon')`);
    for (const [name, x, z] of [['good', 277, -23], ['steep', -430, -250], ['alpine', -500, -470], ['bog', -350, 350], ['cove', -174, 48], ['field', 330, 190]]) {
      await cdp.eval(`(() => { const p = canopy.scene.player; p.teleport(${x}, ${z}, 0.6, -0.2); })()`);
      await cdp.press('KeyK');
      await shoot(`preview-${name}`);
      console.log(name, await cdp.eval(`document.querySelector('.site-card').innerText`));
      await cdp.press('Escape');
    }
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
  cdp.ws.close();
}

main()
  .catch((err) => console.error(err))
  .finally(() => {
    cleanup();
    process.exit(0);
  });
