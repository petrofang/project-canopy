// Visual tour: screenshots every place in the watershed. Usage: node tests/tour.mjs <output dir> [--only=bog,summit]
// [--day=8] [--light=noon] (needs a build). Days 0-14 spring, 15-29 summer, 30-44 autumn, 45-59 winter.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = flag('only', '').split(',').filter(Boolean);

async function main() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 120000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = ${flag('day', 20)}; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('${flag('light', 'noon')}'); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  const places = await cdp.eval(`canopy.scene.terrain.land.places.map((p) => ({ id: p.id, x: p.x, z: p.z, radius: p.radius }))`);
  for (const p of places) {
    if (only.length && !only.includes(p.id)) continue;
    // Stand back from the middle and look across it.
    const back = Math.min(p.radius * 0.75, 40);
    await cdp.eval(`(() => { const s = canopy.scene, x = ${p.x} + ${back * 0.8}, z = ${p.z} + ${back * 0.6}; s.player.teleport(x, z); s.player.lookAt(${p.x}, s.terrain.heightAt(${p.x}, ${p.z}) + 3, ${p.z}); })()`);
    await sleep(2600);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(join(out, `${p.id}.jpg`), Buffer.from(data, 'base64'));
    console.log(p.id, await cdp.eval(`canopy.scene.terrain.land.elevationM(${p.x}, ${p.z}) + ' m, ' + canopy.scene.fps + ' fps'`));
  }
  // --evidence=cut_stump,wolf_tree photographs one of each from a few metres away.
  for (const id of flag('evidence', '').split(',').filter(Boolean)) {
    await cdp.eval(`(() => { const s = canopy.scene, e = s.evidence.pieces.find((p) => p.plan.id === '${id}'); s.player.teleport(e.plan.x + 5, e.plan.z + 6); })()`);
    await waitFor(() => cdp.eval(`!!canopy.scene.evidence.pieces.find((p) => p.plan.id === '${id}').focus`), 60000, id);
    await cdp.eval(`(() => { const s = canopy.scene, f = s.evidence.pieces.find((p) => p.plan.id === '${id}').focus; const a = Math.atan2(f.z - s.player.position.z, f.x - s.player.position.x); s.player.lookAt(f.x, f.y, f.z); })()`);
    await sleep(2200);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(join(out, `e-${id}.jpg`), Buffer.from(data, 'base64'));
    console.log(id, await cdp.eval(`canopy.scene.fps + ' fps, aiming at ' + (canopy.hud.subject()?.id ?? 'nothing')`));
  }
  // --fauna=moose:beaver,hermit_thrush:ravine brings an animal close at a place and photographs it.
  for (const spec of flag('fauna', '').split(',').filter(Boolean)) {
    const [id, place] = spec.split(':');
    const found = await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('${place}'); s.player.teleport(p.x + p.radius * 0.7, p.z + 6); s.player.crouching = true; return s.fauna.force('${id}', s.player.position.x - 9, s.player.position.z - 4); })()`);
    await sleep(1500);
    const aim = `(() => { const s = canopy.scene, o = s.fauna.observables().find((o) => o.id === '${id}'); if (!o) return null; s.player.lookAt(o.x, o.y, o.z); s.setZoom(Math.min(60, Math.max(6, (o.radius * 5 / Math.hypot(o.x - s.player.position.x, o.z - s.player.position.z)) * 57))); return o.state; })()`;
    let state = null;
    for (let i = 0; i < 12; i++) { state = await cdp.eval(aim); await sleep(250); }
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(join(out, `f-${id}.jpg`), Buffer.from(data, 'base64'));
    const around = await cdp.eval(`[...new Set(canopy.scene.fauna.observables().map((o) => o.id))].join(' ')`);
    console.log(id, found ? state : 'could not be placed', '| around:', around);
  }
  // --floor=cove,bog crouches and looks at the ground.
  for (const id of flag('floor', '').split(',').filter(Boolean)) {
    await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('${id}'), x = p.x + p.radius * 0.45, z = p.z + 5; s.player.crouching = true; s.player.teleport(x, z); s.player.lookAt(x - 4, s.terrain.heightAt(x - 4, z - 3) + 0.1, z - 3); })()`);
    await sleep(6000);
    await cdp.eval(`(() => { const s = canopy.scene; const x = s.player.position.x, z = s.player.position.z; s.player.lookAt(x - 4, s.terrain.heightAt(x - 4, z - 3) + 0.1, z - 3); })()`);
    await sleep(1500);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(join(out, `g-${id}.jpg`), Buffer.from(data, 'base64'));
    console.log(id, await cdp.eval(`[...new Set(canopy.scene.understory.observables().map((o) => o.id + ' (' + o.state + ')'))].join(', ')`));
  }
  if (process.argv.includes('--study')) {
    // Look closely at the nearest tree, and photograph the field card.
    await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('cove'); s.player.teleport(p.x, p.z); const t = s.landscape.trees.near(p.x, p.z, 25).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[1]; s.player.teleport(t.x + 5, t.z + 3); s.player.lookAt(t.x, t.y + 1.7, t.z); canopy.hud.look(true); })()`);
    await sleep(3200);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    writeFileSync(join(out, 'study.jpg'), Buffer.from(data, 'base64'));
    console.log('studied', await cdp.eval(`JSON.stringify(canopy.hud.expedition.logbook.recent(3).map((r) => r.entry.name))`));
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
