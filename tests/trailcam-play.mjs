// Plays through the trail camera: finds Maren's, straps it up by the beaver dam, sleeps, looks through the card,
// names what came by, glues a print into the logbook and loads it all back.
//   node tests/trailcam-play.mjs <output dir>   (needs a build)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2] ?? 'dist/trailcam';
mkdirSync(out, { recursive: true });
let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed = true;
};

async function main() {
  const { cdp, errors } = await launch();
  const shot = async (name) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const start = async (choice) => {
    await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
    await cdp.eval(`document.querySelector('[data-choice="${choice}"]').click()`);
    await waitFor(() => cdp.eval(`!!window.canopy?.hud && canopy.scene.fps > 0`), 90000, 'HUD');
    await cdp.eval(`canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  };
  // The sandbox hands out every tool, so hers would already be off its tree.
  await start('naturalist');
  await cdp.eval(`canopy.sim.day = 33; canopy.scene.syncFromSim(); canopy.scene.atmosphere.phase = 0.42;`);

  // Maren's own, on the wolf tree.
  await cdp.eval(`(() => { const s = canopy.scene, w = s.evidencePlan.find((e) => e.id === 'wolf_tree'); s.player.teleport(w.x + Math.sin(0.7) * 2.6, w.z - Math.cos(0.7) * 2.6); s.player.lookAt(w.x, s.terrain.heightAt(w.x, w.z) + 1.15, w.z); })()`);
  await waitFor(() => cdp.eval(`canopy.scene.trailcams.lost.root.visible`), 60000, "Maren's camera");
  await cdp.eval(`(() => { const s = canopy.scene, p = s.trailcams.lost.root.position; s.player.teleport(p.x + 0.8, p.z - 0.9); s.player.lookAt(p.x, p.y, p.z); })()`);
  await sleep(1500);
  await shot('0-marens');
  check(await cdp.eval(`/M. Thorne/.test(document.querySelector('.tc-prompt').textContent)`), "Maren's camera is described when looked at");

  // The reward, then a tree by the dam.
  await cdp.eval(`(() => { const e = canopy.hud.expedition; e.tools.add('camera'); canopy.hud.trailcam.select(); })()`);
  const tree = await cdp.eval(`(() => { const s = canopy.scene, spots = canopy.hud.trailcam.world.spots.filter((k) => k.kind === 'dam' || k.kind === 'crossing'), fits = s.trailcams.fits;
    let best = null, d0 = 1e9; for (const k of spots) for (const t of s.landscape.trees.near(k.x, k.z, 12)) { const d = Math.hypot(t.x - k.x, t.z - k.z); if (t.dbhCm > 12 && t.dbhCm < 60 && Math.abs(d - 6) < d0 && s.landscape.litter.every((l) => Math.hypot(l.x - (t.x + k.x) / 2, l.z - (t.z + k.z) / 2) > 2.5)) { d0 = Math.abs(d - 6); best = { x: t.x, z: t.z, kx: k.x, kz: k.z, kind: k.kind, r: t.dbhCm / 200 }; } } return best; })()`);
  console.log('tree', tree);
  const stand = `(() => { const s = canopy.scene, t = ${JSON.stringify(tree)}, d = Math.hypot(t.kx - t.x, t.kz - t.z), ux = (t.kx - t.x) / d, uz = (t.kz - t.z) / d, back = t.r + 0.95; s.player.teleport(t.x + ux * back, t.z + uz * back); s.player.lookAt(t.x, s.terrain.heightAt(t.x, t.z) + 0.95, t.z); })()`;
  await cdp.eval(stand);
  await sleep(2500);
  await shot('1-aim');
  check(await cdp.eval(`/Strap the camera here/.test(document.querySelector('.tc-prompt').textContent)`), 'offers to strap the camera to a trunk');
  await cdp.press('KeyH');
  await sleep(900);
  await shot('2-strapped');
  check((await cdp.eval(`canopy.hud.trailcam.book.hanging.length`)) === 1, 'H straps it up');

  // Away, and four nights.
  await cdp.eval(`(() => { const s = canopy.scene; s.player.teleport(s.landscape.camp.x + 1.5, s.landscape.camp.z + 3.5); canopy.hud.trailcam.deselect(); s.sleep(6); })()`);
  await waitFor(() => cdp.eval(`canopy.hud.trailcam.book.hanging[0].frames.length > 1`), 60000, 'pictures on the card');
  await cdp.eval(stand);
  await sleep(2500);
  await shot('3-waiting');
  const programs = await cdp.eval(`canopy.scene.renderer.info.memory.programs ?? canopy.scene.renderer.info.programs?.length ?? -1`);
  await cdp.eval(`(() => { const t = canopy.scene.trailcams, log = (window.tcLog = []); for (const k of ['travel', 'take', 'expose', 'comeBack']) { const f = t[k].bind(t); t[k] = (...a) => { const s = performance.now(); try { return f(...a); } finally { log.push([k, Math.round(s), Math.round(performance.now() - s)]); } }; } })()`);
  await cdp.press('KeyE');
  const t0 = Date.now();
  await waitFor(() => cdp.eval(`!!document.querySelector('.tc-photo img.ready')`), 60000, 'the first picture');
  console.log('first picture after', Date.now() - t0, 'ms');
  await waitFor(() => cdp.eval(`!canopy.scene.trailcams.developing`), 120000, 'the rest of the sheet');
  console.log('sheet of', await cdp.eval(`document.querySelectorAll('.tc-print').length`), 'after', Date.now() - t0, 'ms; programs', programs, '->', await cdp.eval(`canopy.scene.renderer.info.memory.programs ?? canopy.scene.renderer.info.programs?.length ?? -1`));
  const log = await cdp.eval(`window.tcLog`);
  console.log('longest steps (ms):', ['travel', 'take', 'expose'].map((k) => `${k} ${Math.max(...log.filter((l) => l[0] === k).map((l) => l[2]))}`).join(', '), '| first steps:', log.slice(0, 24).map((l) => l.join(' ')).join('; '));
  await sleep(500);
  await shot('4-card');
  console.log(await cdp.eval(`JSON.stringify(canopy.hud.trailcam.book.pictures.map((p) => p.frame.species ?? p.frame.cause))`));

  // A wrong guess, then the right one.
  await cdp.eval(`(() => { const v = canopy.hud.trailcam.album, right = v.shown.frame.species; [...document.querySelectorAll('.tc-choices [data-act=name]')].find((b) => b.dataset.arg !== right).click(); })()`);
  check(await cdp.eval(`/Look again/.test(document.querySelector('.tc-reply').textContent)`), 'a wrong name is met with its field marks');
  await shot('5-wrong');
  await cdp.eval(`(() => { const v = canopy.hud.trailcam.album; document.querySelector('.tc-choices [data-arg="' + v.shown.frame.species + '"]').click(); })()`);
  const id = await cdp.eval(`canopy.hud.trailcam.album.shown.named`);
  check(!!id && (await cdp.eval(`canopy.hud.expedition.logbook.dataFor(canopy.hud.expedition.logbook.entry('${id}', 'fauna'))?.count`)) >= 1, `naming it records an observation (${id})`);
  await cdp.eval(`document.querySelector('[data-act=paste]').click()`);
  // Name everything else, for the album and the hours.
  await cdp.eval(`(() => { const t = canopy.hud.trailcam; for (const p of t.book.album) if (!p.named) t.answer(p, p.frame.species); canopy.hud.logbook.open('album'); })()`);
  await waitFor(() => cdp.eval(`[...document.querySelectorAll('.tc-print img')].every((i) => i.classList.contains('ready'))`), 120000, 'the album prints');
  await waitFor(() => cdp.eval(`!canopy.scene.trailcams.developing`), 120000, 'the album');
  await sleep(600);
  await shot('6-album');
  await cdp.eval(`canopy.hud.logbook.open('hours')`);
  await sleep(300);
  await shot('7-hours');
  await cdp.eval(`canopy.hud.logbook.open('lessons:camera')`);
  await sleep(300);
  await shot('8-practice');
  await cdp.press('KeyH');
  const turned = await cdp.eval(`canopy.hud.logbook.route`);
  await cdp.press('KeyH');
  check(turned === 'album' && (await cdp.eval(`!canopy.hud.logbook.isOpen`)), 'H turns to the album, and from there puts the book away');
  await sleep(1500);
  await shot('9-back');
  await cdp.eval(`canopy.hud.logbook.showEntry('fauna:${id}')`);
  await sleep(900);
  check(await cdp.eval(`!!document.querySelector('.tc-pasted img')?.src`), 'the print is glued in beside its entry');
  await shot('10-logbook');
  await cdp.eval(`canopy.hud.logbook.close()`);

  // Everything comes back with the game.
  const before = await cdp.eval(`canopy.hud.trailcam.serialize()`);
  await cdp.send('Page.reload');
  await sleep(1500);
  await start('continue');
  check((await cdp.eval(`canopy.hud.trailcam.serialize()`)) === before, 'cameras and album survive a reload');
  check(await cdp.eval(`canopy.scene.trailcams.models[0].root.visible`), 'the camera still hangs on its tree');
  await cdp.eval(stand);
  await sleep(1500);
  await cdp.press('KeyH');
  await sleep(800);
  if (await cdp.eval(`canopy.hud.logbook.isOpen`)) await cdp.press('KeyH');
  check((await cdp.eval(`canopy.hud.trailcam.book.inHand`)) === 0, 'H takes it down again');
  check(errors.length === 0, `no console errors ${JSON.stringify([...new Set(errors)].slice(0, 4))}`);
  cdp.ws.close();
}

main()
  .catch((err) => {
    failed = true;
    console.error(err);
  })
  .finally(() => {
    cleanup();
    process.exit(failed ? 1 : 0);
  });
