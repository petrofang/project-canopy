// Zero-dependency browser smoke test over the shared driver in browser.mjs. Fails on any console error.
// Set SMOKE_SCREENSHOTS=<existing dir> to save PNGs of key views.
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const { cdp, errors } = await launch();

  console.log('Project Canopy smoke test');
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-choice="expedition"]')`), 15000, 'title screen');
  check('title screen renders before the 3D chunk', true);
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 60000, '3D renderer');
  await cdp.screenshot('title');
  await cdp.eval(`document.querySelector('[data-choice="expedition"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  const backend = await cdp.eval(`canopy.scene.backend`);
  check('expedition starts with objectives, no crew or budget limits', await cdp.eval(`canopy.sim.mode === 'expedition' && canopy.sim.objectives.length === 7 && !canopy.sim.flags.crew && !canopy.sim.flags.economy`), `renderer ${backend}`);
  check('first-person tutorial opens', await cdp.eval(`!document.querySelector('.tutorial').classList.contains('hidden')`));
  await cdp.eval(`canopy.hud.hidePause()`);
  await sleep(1500);
  await cdp.screenshot('fp-camp-dawn');

  // The first frames build shadow pipelines and the sky environment; wait for the loop to run.
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  const start = await cdp.eval(`({ x: canopy.scene.player.position.x, z: canopy.scene.player.position.z })`);
  await cdp.keyDown('KeyW');
  const distance = () => cdp.eval(`Math.hypot(canopy.scene.player.position.x - ${start.x}, canopy.scene.player.position.z - ${start.z})`);
  // Steps are taken per frame, so a busy machine needs longer to cover the ground.
  await waitFor(async () => (await distance()) > 1.5, 20000, 'the player to walk').catch(() => {});
  await cdp.keyUp('KeyW');
  const walked = await distance();
  check('W walks the player across the terrain', walked > 1.5, `${walked.toFixed(1)} m`);

  // The compass is the only thing on screen that knows north, and only once it is raised.
  check('no compass strip or bearings on screen by default', await cdp.eval(`document.querySelector('.compass').classList.contains('hidden') && !/ m [NESW]/.test(document.querySelector('.lead-question').textContent)`));
  check('the compass is put away, and not drawn', await cdp.eval(`!canopy.scene.compass.up && !canopy.scene.compass.root.visible`));
  await cdp.eval(`(() => { const p = canopy.scene.player; p.teleport(${start.x}, ${start.z}, -1.1, -0.1); })()`);
  await cdp.press('KeyN');
  await waitFor(() => cdp.eval(`canopy.scene.compass.raised === 1 && canopy.scene.compass.root.visible && canopy.scene.compass.steady`), 90000, 'the needle to settle');
  const dial = await cdp.eval(`(() => { const c = canopy.scene.compass; const heading = ((-canopy.scene.player.yaw * 180) / Math.PI + 360) % 360; return { reading: c.reading, heading, error: ((c.reading - heading - 14 + 540) % 360) - 180, pull: c.pull }; })()`);
  check('N raises the compass, which reads heading plus declination', Math.abs(dial.error) < 1.5, `heading ${dial.heading.toFixed(1)}, reads ${dial.reading.toFixed(1)}`);
  await cdp.screenshot('fp-compass');
  await cdp.press('KeyE');
  await waitFor(() => cdp.eval(`canopy.hud.wayfinding.book.notes.length === 1`), 60000, 'the bearing');
  const taken = await cdp.eval(`({ set: canopy.hud.wayfinding.bearing, off: canopy.scene.compass.off })`);
  check('E takes a magnetic bearing and turns the ring to it', taken.set.reference === 'magnetic' && Math.abs(taken.set.true - dial.heading) < 2 && Math.abs(taken.off) < 2, `${taken.set.dial} magnetic, ${taken.set.true} true`);
  await cdp.press('KeyN');
  await waitFor(() => cdp.eval(`!canopy.scene.compass.up && !canopy.scene.compass.root.visible`), 30000, 'the compass to be lowered');
  check('N lowers it again', true);

  await cdp.eval(standBeside(10, 1, 0.3));
  await cdp.press('Digit2');
  await sleep(300);
  const netPrompt = await cdp.eval(`canopy.hud.action()`);
  await cdp.press('KeyE');
  await sleep(600);
  check('kick-net aimed at water opens the microscope', await cdp.eval(`canopy.hud.microscopeOpen()`), netPrompt ?? 'no prompt');
  await cdp.screenshot('fp-microscope');
  await cdp.eval(`canopy.hud.closeMicroscope(); canopy.hud.hidePause()`);

  await cdp.eval(standBeside(10, 1, 3.4));
  await cdp.press('Digit4');
  await sleep(300);
  const plantPrompt = await cdp.eval(`canopy.hud.action()`);
  const tileKey = await cdp.eval(`(() => { const t = canopy.scene.pickGround()?.tile; return t ? [t.x, t.z] : null; })()`);
  await cdp.press('KeyE');
  await sleep(400);
  const planted = tileKey && (await cdp.eval(`canopy.sim.tile(${tileKey[0]}, ${tileKey[1]}).plants.some(p => p.speciesId === 'speckled_alder')`));
  check('E plants an alder where the player aims', !!planted, plantPrompt ?? 'no prompt');
  await cdp.press('KeyZ', 2);
  await sleep(300);
  check('Ctrl+Z undoes the planting', tileKey && (await cdp.eval(`canopy.sim.tile(${tileKey[0]}, ${tileKey[1]}).plants.length === 0`)));

  await cdp.press('Tab');
  await sleep(400);
  check('Tab opens the field journal', await cdp.eval(`canopy.hud.journalOpen()`));
  await cdp.eval(`canopy.hud.journal('map')`);
  await sleep(300);
  await cdp.screenshot('fp-journal-map');
  await cdp.eval(`canopy.hud.closeJournal(); canopy.hud.hidePause()`);

  await cdp.press('KeyO');
  await sleep(300);
  check('O toggles the survey lens overlay', await cdp.eval(`canopy.scene.scene.getObjectByName('analysis-overlay').visible`));
  for (let i = 0; i < 5; i++) await cdp.press('KeyO');

  const day = await cdp.eval(`canopy.sim.day`);
  await cdp.eval(`(() => { const c = canopy.scene.landscape.camp; canopy.scene.player.teleport(c.x + 1.5, c.z + 2.5); })()`);
  await cdp.press('KeyR');
  await sleep(2600);
  check('R by the campfire sleeps until dawn', await cdp.eval(`canopy.sim.day === ${day + 1} && canopy.scene.atmosphere.phase > 0.25 && canopy.scene.atmosphere.phase < 0.3`));

  // Restore the reach and let it mature, then tour it.
  await cdp.eval(`(() => {
    const s = canopy.sim; s.reset('sandbox');
    const banks = new Set(); for (const t of s.streamPath) for (const n of s.neighbors(t)) if (n.terrain === 'bank') banks.add(n);
    for (const b of banks) { s.plant(b.x, b.z, 'speckled_alder'); s.plant(b.x, b.z, 'blue_flag_iris'); }
    s.streamPath.forEach((t, i) => i % 3 === 0 && s.placeRiffle(t.x, t.z));
    s.tiles.filter(t => t.terrain === 'meadow').slice(0, 12).forEach(m => s.plant(m.x, m.z, 'common_milkweed'));
    // A streamside grove of native trees on soil prepared to suit them.
    const grove = ['eastern_hemlock', 'sugar_maple', 'american_elm', 'american_beech', 'paper_birch', 'northern_red_oak'];
    [...banks].filter(b => b.plants.length < 3).slice(0, grove.length).forEach((b, i) => { b.soil.ph = 5.6; b.soil.moisture = 0.62; s.plant(b.x, b.z, grove[i]); });
    s.advanceDay(22);
  })()`);
  await sleep(3000);
  await cdp.eval(`canopy.scene.trees.flush()`);
  const grown = await cdp.eval(`canopy.scene.trees.individuals.map(t => [t.id, t.height])`);
  const tallest = {};
  for (const [id, h] of grown) tallest[id] = Math.max(tallest[id] ?? 0, h);
  check('planted native trees grow from saplings', grown.length >= 4 && grown.every(([, h]) => h > 3), Object.entries(tallest).map(([id, h]) => `${id} ${h.toFixed(1)} m`).join(', '));
  const census = await cdp.eval(`canopy.scene.landscape.forest.census()`);
  check('surrounding forest is zoned into native species', Object.values(census).filter((n) => n > 20).length >= 8, JSON.stringify(census));
  await cdp.eval(`(() => { const t = canopy.scene.trees.individuals.find((t) => t.id === 'sugar_maple') ?? canopy.scene.trees.individuals[0]; canopy.scene.player.teleport(t.x + 3, t.z + 3); canopy.hud.journal('trees'); document.querySelector('[data-tree="sugar_maple"]').click(); })()`);
  await sleep(400);
  check('journal Trees page shows the species guide', await cdp.eval(`document.querySelector('.tree-name')?.textContent.includes('Sugar Maple') && document.querySelectorAll('.tree-tabs button').length === 10`));
  if (process.env.SMOKE_SCREENSHOTS) await cdp.screenshot('fp-journal-trees');
  await cdp.eval(`canopy.hud.closeJournal()`);
  const wildlife = await cdp.eval(`canopy.scene.wildlife.activeCount`);
  check('restored reach spawns animated wildlife', wildlife > 0, `${wildlife} creatures`);
  const fps = await waitFor(() => cdp.eval(`canopy.scene.fps`), 5000, 'frame counter');
  check('render loop is running', fps > 0, `${fps} fps`);
  if (process.env.SMOKE_SCREENSHOTS) {
    const shot = async (name, preset, setup) => {
      await cdp.eval(`canopy.scene.setTimeOfDay('${preset}'); ${setup}`);
      await sleep(2200);
      await cdp.screenshot(name);
    };
    await shot('fp-stream-dusk', 'dusk', standBeside(9, 1, 0.6));
    await shot('fp-riffle-noon', 'noon', standBeside(12, -1, 0.2));
    await shot('fp-valley-dawn', 'dawn', `(() => { const p = canopy.scene.player; p.teleport(-20, -60); p.lookAt(0, -2, 40); })()`);
    await shot('fp-camp-night', 'night', `(() => { const c = canopy.scene.landscape.camp; const p = canopy.scene.player; p.teleport(c.x + 1.5, c.z + 3.5); p.lookAt(c.x, c.y + 0.4, c.z); })()`);
    await shot('fp-falls', 'noon', `(() => { const t = canopy.scene.terrain; const z = -150; const x = t.axisX(z) + 5; const p = canopy.scene.player; p.teleport(x, -100); p.lookAt(t.axisX(z), t.waterLevelAt(z) + 3, z); })()`);
    const grove = `(() => { const all = canopy.scene.trees.individuals; const t = all.find((t) => t.id === 'sugar_maple') ?? all[0]; const p = canopy.scene.player; p.teleport(t.x + 14, t.z + 10); p.lookAt(t.x, canopy.scene.terrain.heightAt(t.x, t.z) + 6, t.z); })()`;
    await shot('fp-grove-noon', 'noon', grove);
    const forestView = (id) => `(() => {
      const t = canopy.scene.landscape.forest.trees.filter((t) => t.id === '${id}' && Math.abs(t.x) > 108 && Math.abs(t.x) < 150 && Math.abs(t.z) < 130).sort((a, c) => Math.abs(a.x) - Math.abs(c.x))[0];
      const p = canopy.scene.player; const s = Math.sign(t.x);
      p.teleport(t.x - s * 15, t.z + 7); p.lookAt(t.x, canopy.scene.terrain.heightAt(t.x, t.z) + 7, t.z);
    })()`;
    await shot('fp-forest-maple', 'noon', forestView('sugar_maple'));
    await shot('fp-forest-hemlock', 'dusk', forestView('eastern_hemlock'));
    await cdp.eval(`canopy.sim.day = 36`);
    await shot('fp-grove-autumn', 'noon', grove);
    await shot('fp-forest-maple-autumn', 'noon', forestView('sugar_maple'));
    await shot('fp-valley-autumn', 'dawn', `(() => { const p = canopy.scene.player; p.teleport(-20, -60); p.lookAt(0, -2, 40); })()`);
    await cdp.eval(`canopy.sim.day = 52`);
    await shot('fp-valley-winter', 'noon', `(() => { const p = canopy.scene.player; p.teleport(-20, -60); p.lookAt(0, -2, 40); })()`);
  }
  check('no console errors or exceptions', errors.length === 0, errors.slice(0, 3).join(' | '));

  const failed = checks.filter((c) => !c.ok).length;
  console.log(failed ? `\n${failed} check(s) failed.` : `\nAll ${checks.length} checks passed.`);
  cdp.ws.close();
  return failed;
}

main()
  .then((failed) => {
    cleanup();
    process.exit(failed ? 1 : 0);
  })
  .catch((err) => {
    console.error(err);
    cleanup();
    process.exit(1);
  });
