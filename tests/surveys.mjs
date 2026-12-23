// Does every measurement the site surveys ask for, in the real valley with the real tools, to prove that each can be
// done: that the evidence can be aimed at from a sensible distance, that the ground is steep enough, that the needle
// settles. Needs a build. Usage: node tests/surveys.mjs [case ids...]
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const only = process.argv.slice(2);
let failed = false;

async function main() {
  const { cdp, errors } = await launch();
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.advanceDay(8); canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('noon'); canopy.scene.setQuality('low')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 90000, 'first frames');
  const tasks = await cdp.eval(`canopy.hud.expedition.cases.cases.flatMap((c) => canopy.hud.expedition.survey(c.id).filter((s) => s.task.act && s.task.act !== 'core').map((s) => ({ ...s.task, case: c.id, place: s.task.at ?? c.place })))`);
  const done = (t) => cdp.eval(`canopy.hud.expedition.survey('${t.case}').find((s) => s.task.id === '${t.id}').done`);
  const until = async (t, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (await done(t)) return true; return done(t); };
  for (const t of tasks) {
    if (only.length && !only.includes(t.case)) continue;
    const p = `canopy.scene.terrain.land.place('${t.place}')`;
    let ok = false;
    let note = '';
    if (t.tool && t.tool !== 'binoculars') await cdp.eval(`canopy.hud.toolbar.select('${t.tool}')`);
    if (['look', 'ruler', 'height'].includes(t.act)) {
      // Every piece of the right kind here, or the nearest plant of it.
      const spots = await cdp.eval(`(() => { const e = canopy.scene.evidence.pieces.filter((q) => q.plan.place === '${t.place}' && ${JSON.stringify(t.ids)}.includes(q.plan.id)).map((q) => [q.plan.x, q.plan.z, q.plan.id]); return e.length ? e : ${JSON.stringify(t.ids)}.map((id) => [${p}.x, ${p}.z, id, true]); })()`);
      const back = t.far ? t.far + 4 : t.act === 'height' ? 11 : t.act === 'ruler' ? 2.6 : 3;
      for (const [x, z, id, living] of spots) {
        if (ok) break;
        // From several sides, as anybody would try if a trunk were in the way.
        for (let side = 0; side < 6 && !ok; side++) {
          const a = side * 1.05;
          await cdp.eval(`canopy.scene.player.teleport(${x} + Math.cos(${a}) * ${living ? 18 * (side + 1) / 3 : back + (t.near > 8 ? 4 : 0)}, ${z} + Math.sin(${a}) * ${living ? 18 * (side + 1) / 3 : back + (t.near > 8 ? 4 : 0)})`);
          await sleep(living ? 4500 : 900);
          const aimed = await cdp.eval(`(() => { const s = canopy.scene, me = s.player.position; const all = [...s.evidence.observables(me.x, me.z, 60), ...s.understory.observables()].filter((o) => ${living ? `${JSON.stringify(t.ids)}.includes(o.id)` : `o.id === '${id}'`}).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)); const o = all[0]; if (!o) return null; ${living ? `s.player.teleport(o.x + 1.3, o.z + 0.4); s.player.crouching = true;` : ''} s.player.lookAt(o.x, o.y, o.z); return Math.hypot(o.x - s.player.position.x, o.z - s.player.position.z); })()`);
          if (aimed === null) continue;
          await sleep(500);
          if (living) await cdp.eval(`(() => { const s = canopy.scene, me = s.player.position, o = s.understory.observables().filter((o) => ${JSON.stringify(t.ids)}.includes(o.id))[0]; if (o) s.player.lookAt(o.x, o.y, o.z); })()`);
          await sleep(400);
          note = `${await cdp.eval(`canopy.hud.subject()?.id ?? 'nothing'`)} at ${aimed.toFixed(1)} m`;
          if (t.act === 'look') {
            if (t.means === 'glasses') await waitFor(() => cdp.eval(`canopy.hud.glasses.raise(true), canopy.scene.binoculars.raised`), 30000, 'the glasses');
            await cdp.eval(`canopy.hud.look(true)`);
            const before = await cdp.eval(`canopy.hud.expedition.survey('${t.case}').find((s) => s.task.id === '${t.id}').count`);
            for (let i = 0; i < 26; i++) { await sleep(250); if ((await cdp.eval(`canopy.hud.expedition.survey('${t.case}').find((s) => s.task.id === '${t.id}').count`)) > before) break; }
            await cdp.eval(`canopy.hud.look(false); canopy.hud.glasses.raise(false)`);
            const after = await cdp.eval(`canopy.hud.expedition.survey('${t.case}').find((s) => s.task.id === '${t.id}').count`);
            ok = await done(t);
            if (after > before) break;
          } else {
            const before = await cdp.eval(`canopy.hud.expedition.survey('${t.case}').find((s) => s.task.id === '${t.id}').count`);
            await cdp.eval(`canopy.hud.use()`);
            ok = await done(t);
            if ((await cdp.eval(`canopy.hud.expedition.survey('${t.case}').find((s) => s.task.id === '${t.id}').count`)) > before) break;
          }
        }
        await cdp.eval(`canopy.scene.player.crouching = false`);
      }
    } else if (t.act === 'bearing') {
      await cdp.eval(`(() => { const s = canopy.scene, p = ${p}; const q = s.evidence.pieces.find((q) => q.plan.place === '${t.place}' && ['aligned_deadfalls', 'flag_trees'].includes(q.plan.id)).plan; s.player.teleport(q.x + 3, q.z + 3, (-${t.aim} * Math.PI) / 180, -0.1); canopy.hud.wayfinding.raise(true); })()`);
      await waitFor(() => cdp.eval(`canopy.scene.compass.raised === 1 && canopy.scene.compass.steady`), 60000, 'the needle').catch(() => undefined);
      await cdp.eval(`canopy.hud.wayfinding.use()`);
      ok = await until(t, 40000);
      await cdp.eval(`canopy.hud.wayfinding.raise(false)`);
    } else if (t.act === 'listen' && (t.apart || t.seasons?.[0] === 'winter')) {
      note = 'done only once it has been thought of: covered by playthrough.mjs';
      ok = true;
    } else if (t.act === 'listen') {
      await cdp.eval(`(() => { const s = canopy.scene, p = ${p}; s.setTimeOfDay('dusk'); s.player.teleport(p.x + Math.min(24, p.radius * 0.9), p.z + 8); })()`);
      ok = await until(t, 120000);
      await cdp.eval(`canopy.scene.setTimeOfDay('noon')`);
    } else if (t.act === 'plant' || t.act === 'riffle' || t.act === 'camera') {
      note = t.act === 'camera' ? 'nights with the camera are covered by trailcam-play.mjs' : 'planting and riffles are covered by smoke.mjs';
      ok = true;
    } else {
      // Tools used on the ground, the water or a trunk: walk about until it works.
      for (let i = 0; i < 40 && !ok; i++) {
        const said = await cdp.eval(`(() => {
          const s = canopy.scene, land = s.terrain.land, p = ${p}, a = ${i} * 2.4, r = Math.sqrt((${i} + 0.5) / 40) * (p.radius + ${t.margin ?? 0});
          let x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
          if ('${t.act}' === 'bore' || '${t.act}' === 'girth') { const q = s.landscape.trees.near(x, z, 14).filter((q) => q.dbhCm > 18)[0]; if (!q) return 'no tree'; s.player.teleport(q.x + 1.6, q.z); s.player.lookAt(q.x, q.y + 1.6, q.z); }
          else {
            if ('${t.act}' === 'net') { let found = false; for (let k = 0; k < 260 && !found; k++) { const b = k * 2.4, d = Math.sqrt(k / 260) * p.radius; x = p.x + Math.cos(b + ${i}) * d; z = p.z + Math.sin(b + ${i}) * d; found = land.waterAt(x, z) !== null && land.waterAt(x + 2.4, z) === null; } if (!found) return 'no water'; s.player.teleport(x + 2.4, z); s.player.lookAt(x, land.waterAt(x, z), z); }
            else { if (land.waterAt(x, z) !== null) return 'wet'; s.player.teleport(x, z); s.player.lookAt(x - 1.6, land.height(x - 1.6, z), z); }
          }
          s.player.update(0);
          s.camera.updateMatrixWorld(true);
          return 'tried';
        })()`);
        if (said !== 'tried') { note = said; continue; }
        await sleep(350);
        if (t.act === 'bore') await cdp.eval(`canopy.hud.takeCore(); canopy.hud.core.close()`);
        else await cdp.eval(`canopy.hud.use(); canopy.hud.closeMicroscope()`);
        await cdp.eval(`canopy.hud.hidePause()`);
        ok = await done(t);
        note = `${i + 1} tries`;
      }
    }
    const finding = await cdp.eval(`canopy.hud.expedition.survey('${t.case}').find((s) => s.task.id === '${t.id}').finding`);
    if (!ok) failed = true;
    console.log(`${ok ? '  ✓' : '  ✗'} ${t.case}.${t.id} (${t.act}): ${finding ?? note}${finding && note ? `  [${note}]` : ''}`);
  }
  const ours = errors.filter((x) => !/AudioContext encountered an error/.test(x));
  if (ours.length) { failed = true; console.log('ERRORS', ours.slice(0, 4)); }
}

main()
  .catch((e) => { console.error(e); failed = true; })
  .finally(() => { cleanup(); process.exit(failed ? 1 : 0); });
