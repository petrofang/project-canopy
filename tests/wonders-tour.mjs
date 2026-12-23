// Photographs the great moments of the year at their own day and hour. Needs a build.
// Usage: node tests/wonders-tour.mjs <output dir> [--only=big_night,hawk_kettle] [--shots=3] [--every=2.5] [--along=0.45]
//        [--day=12] [--fov=30] [--settle=6] [--js="canopy.scene..."] [--natural] (waits for the almanac instead of forcing)
//        --check instead makes sure that every one can come unforced and be witnessed.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const only = flag('only', '').split(',').filter(Boolean);
const natural = process.argv.includes('--natural');

/** Stands where each moment is best seen, forces nothing, and makes sure that it comes and can be witnessed. */
async function check(cdp) {
  const days = { big_night: [5, 0.4], sky_dance: [5, 0.4], nine_days: [7, 0.4], spinner_fall: [12, 0.4], luna_moths: [14, 0.4], firefly_field: [17, 0.4], hawk_kettle: [30, 0.4], moose_rut: [31, 0.4], fog_sea: [30, 0.4], painted_hills: [33, 0.4], leaf_fall: [36, 0.4], night_geese: [38, 0.06], ice_song: [48, 0.4], snow_fleas: [55, 0.4] };
  for (const [id, [day, along]] of Object.entries(days)) {
    const r = await cdp.eval(`(() => {
      const s = canopy.scene, w = s.wonders;
      canopy.sim.day = ${day}; w.force(null); w.almanac.load(null);
      for (let k = 0; k < 150; k++) w.update(0.05, (window.ran = (window.ran ?? 1000) + 0.05), 1);
      w.visit('${id}', ${along}); w.almanac.load(null); s.atmosphere.canopy = 0;
      let t = 0;
      for (; t < 120 && !w.almanac.witnessed('${id}'); t += 0.05) { w.face('${id}'); s.camera.updateMatrixWorld(true); w.update(0.05, (window.ran += 0.05), 1); }
      return { ok: w.almanac.witnessed('${id}'), text: s.clock + ', ' + t.toFixed(0) + ' s' };
    })()`);
    console.log(r.ok ? '  ok  ' : '  FAIL', id, 'day', day, r.text);
    await sleep(300);
  }
}

async function main() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause?.(); document.querySelector('.pause')?.classList.add('hidden'); document.querySelector('.status').parentElement.style.display = 'none'; canopy.scene.held.root.scale.setScalar(0); { const a = canopy.scene.wonders.almanac, was = a.onWitness; a.onWitness = (m, r, f) => { was?.(m, r, f); window.seen = [...(window.seen ?? []), r.id]; }; } 0`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 120000, 'first frames');
  // A stand-in for the player's lamp, for looking at things that happen in the dark.
  if (flag('lamp', '')) await cdp.eval(`(() => { const s = canopy.scene, l = s.camp.light.clone(); l.intensity = ${flag('lamp', '14')}; l.distance = 22; l.color.set(0xffe2b8); s.scene.add(l); const was = s.onFrame; s.onFrame = (dt) => { was?.(dt); const f = s.player.forward(); l.position.set(s.camera.position.x + f.x * 0.6, s.camera.position.y + 0.1, s.camera.position.z + f.z * 0.6); }; })()`);
  if (process.argv.includes('--check')) await check(cdp);
  const ids = process.argv.includes('--check') ? [] : only.length ? only : ['sky_dance'];
  for (const spec of ids) {
    const [id, dayText] = spec.split('@');
    const day = await cdp.eval(`(() => { const s = canopy.scene; s.wonders.force(null); canopy.sim.day = ${dayText ?? flag('day', 'null')} ?? s.wonders.visit('${id}').day; s.syncFromSim(); return canopy.sim.day; })()`);
    await sleep(1800);
    await cdp.eval(`(() => { const s = canopy.scene; s.wonders.visit('${id}', ${flag('along', '0.45')}); if (${!natural}) s.wonders.force('${id}'); if (${flag('fov', 'null')}) { const zoom = (s.zoomTo ??= s.setZoom.bind(s)); s.setZoom = () => {}; zoom(${flag('fov', 'null')}); } ${flag('js', '')}; return 0; })()`);
    await sleep(Number(flag('settle', '6')) * 1000);
    // Frames are slow and each counts for at most a twentieth of a second, so run the act on by itself.
    await cdp.eval(`(() => { const s = canopy.scene; for (let k = 0; k < ${Number(flag('ahead', '0')) * 20}; k++) s.wonders.update(0.05, (window.ran = (window.ran ?? s.elapsed) + 0.05), 1); })()`);
    for (let i = 0; i < Number(flag('shots', '1')); i++) {
      if (!process.argv.includes('--still')) await cdp.eval(`canopy.scene.wonders.face('${id}'); ${flag('js', '')}; 0`);
      await sleep(350);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
      writeFileSync(join(out, `${id}-${i}.jpg`), Buffer.from(data, 'base64'));
      await sleep(Number(flag('every', '2')) * 1000);
    }
    if (flag('ask', '')) console.log(await cdp.eval(flag('ask', '')));
    console.log(id, 'day', day, await cdp.eval(`canopy.scene.clock + ' ' + canopy.scene.fps + ' fps, active ' + JSON.stringify(canopy.scene.wonders.active) + ', seen ' + (window.seen ?? []).join(' ')`));
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 6));
  cdp.ws.close();
}

main()
  .catch((err) => console.error(err))
  .finally(() => {
    cleanup();
    process.exit(0);
  });
