// Zero-dependency browser smoke test over the shared driver in browser.mjs. Fails on any console error.
// Set SMOKE_SCREENSHOTS=<existing dir> to save PNGs of key views.
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';
import { takeBearing, turnRingHome } from './ring-hand.mjs';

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
  // Slow machines simulate less time per second, so wait for the distance rather than the clock.
  const distance = () => cdp.eval(`Math.hypot(canopy.scene.player.position.x - ${start.x}, canopy.scene.player.position.z - ${start.z})`);
  await waitFor(async () => (await distance()) > 3, 15000, 'the player to walk').catch(() => undefined);
  await cdp.keyUp('KeyW');
  const walked = await distance();
  check('W walks the player across the terrain', walked > 3, `${walked.toFixed(1)} m`);

  // The compass is the only thing on screen that knows north, and only once it is raised.
  check('no compass strip or bearings on screen by default', await cdp.eval(`document.querySelector('.compass').classList.contains('hidden') && !/ m [NESW]/.test(document.querySelector('.lead-question').textContent)`));
  check('the compass is put away, and not drawn', await cdp.eval(`!canopy.scene.compass.up && !canopy.scene.compass.root.visible`));
  await cdp.eval(`(() => { const p = canopy.scene.player; p.teleport(${start.x}, ${start.z}, -1.1, -0.1); })()`);
  await cdp.press('KeyN');
  await waitFor(() => cdp.eval(`canopy.scene.compass.raised === 1 && canopy.scene.compass.root.visible && canopy.scene.compass.steady`), 90000, 'the needle to settle');
  const dial = await cdp.eval(`(() => { const c = canopy.scene.compass; const heading = ((-canopy.scene.player.yaw * 180) / Math.PI + 360) % 360; return { reading: c.reading, heading, error: ((c.reading - heading - 14 + 540) % 360) - 180, pull: c.pull }; })()`);
  check('N raises the compass, which reads heading plus declination', Math.abs(dial.error) < 1.5, `heading ${dial.heading.toFixed(1)}, reads ${dial.reading.toFixed(1)}`);
  await cdp.screenshot('fp-compass');
  // Read it as a player would: turn the ring until N is on the red end, then see which letter stands at the arrow.
  const letters = [];
  const ringOf = () => cdp.eval(`canopy.scene.compass.bezel`);
  const left = await ringOf();
  for (const [want, dialBearing] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    await cdp.eval(`canopy.scene.player.yaw = ${(-(dialBearing - 14) * Math.PI) / 180}`);
    await sleep(400);
    await waitFor(() => cdp.eval(`canopy.scene.compass.steady`), 60000, 'the needle').catch(() => undefined);
    if (want === 'E') check('the ring stays where the hand left it', Math.abs((await ringOf()) - left) < 2);
    await turnRingHome(cdp);
    await sleep(900);
    letters.push(await cdp.eval(`(() => { const c = canopy.scene.compass, deg = (r) => ((r * 180) / Math.PI + 720) % 360, ring = deg(c.parts.bezel.rotation.z), needle = deg(new c.parts.needle.rotation.constructor().setFromQuaternion(c.parts.needle.quaternion, 'ZYX').z); return { want: '${want}', at: 'NESW'[Math.round(ring / 90) % 4], apart: Math.abs(((ring - needle + 540) % 360) - 180) }; })()`));
  }
  check('with N turned onto the red end, the letter at the arrow is the way the player faces', letters.every((l) => l.want === l.at && l.apart < 3), letters.map((l) => `${l.want}:${l.at} ${l.apart.toFixed(1)}`).join(', '));
  await cdp.eval(`canopy.scene.player.yaw = -1.1`);
  await sleep(300);
  await waitFor(() => cdp.eval(`canopy.scene.compass.steady`), 60000, 'the needle').catch(() => undefined);
  await takeBearing(cdp);
  const taken = await cdp.eval(`({ set: canopy.hud.wayfinding.bearing, off: canopy.scene.compass.off })`);
  check('the ring lined up with Q and E, and held still, is noted as a magnetic bearing', (await cdp.eval(`canopy.hud.wayfinding.book.notes.at(-1)?.dial`)) === taken.set.dial && taken.set.reference === 'magnetic' && Math.abs(taken.set.true - dial.heading) < 2 && Math.abs(taken.off) < 2, `${taken.set.dial} magnetic, ${taken.set.true} true`);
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
  await cdp.press('KeyB');
  await sleep(300);
  const packed = await cdp.eval(`canopy.hud.pack.state.open === 'pack' && document.querySelectorAll('.pk-roll [data-pick]').length === 9 && document.querySelectorAll('.pk-cell.empty').length === 6`);
  await cdp.screenshot('fp-pack');
  await cdp.press('KeyB');
  check('B opens the pack on everything carried, and closes it', packed && !(await cdp.eval(`canopy.hud.pack.isOpen`)));
  await cdp.press('Digit4');
  await sleep(300);
  check('the planting kit lies open to choose from', await cdp.eval(`canopy.hud.pack.isTray && canopy.hud.pack.state.pointing === 'seed:speckled_alder'`));
  await cdp.screenshot('fp-tray');
  await cdp.press('KeyE');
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

  await cdp.press('KeyJ');
  await sleep(400);
  check('J opens the field book at the brook, with what it needs', await cdp.eval(`canopy.hud.logbook.isOpen && canopy.hud.logbook.route === 'brook' && document.querySelectorAll('.bk-goals li').length === 7`));
  await cdp.screenshot('fp-book-brook');
  // The brook's page carries a tracing over the one map, and leads to it and back.
  await cdp.eval(`document.querySelector('.bk-reach .bk-sheet button').click()`);
  await waitFor(() => cdp.eval(`canopy.hud.mapDesk.isOpen && !canopy.hud.logbook.isOpen && canopy.hud.mapDesk.map.sharp !== null`), 60000, 'the map from the brook page');
  const traced = await cdp.eval(`document.querySelector('.pm-tracing [data-lay]').getAttribute('aria-pressed') === 'true'`);
  await cdp.press('KeyO');
  const next = await cdp.eval(`document.querySelector('.pm-tracing [data-reading][aria-pressed="true"]')?.dataset.reading`);
  await cdp.eval(`document.querySelector('.pm-tracing [data-lay]').click()`);
  await cdp.press('KeyM');
  check('the survey is traced over the map, and folding it away brings the brook page back', traced && next === 'do' && (await cdp.eval(`canopy.hud.logbook.isOpen && canopy.hud.logbook.route === 'brook' && !canopy.hud.mapDesk.isOpen`)), [traced, next].join());
  await cdp.press('KeyF');
  await sleep(300);
  check('F turns to what is known of the ground underfoot', await cdp.eval(`canopy.hud.logbook.route === 'here' && /The (soil|water) here/.test(document.querySelector('.lb-spread').textContent)`));
  await cdp.eval(`canopy.hud.closeJournal(); canopy.hud.hidePause()`);

  const before = errors.length;
  await cdp.press('KeyM');
  await waitFor(() => cdp.eval(`canopy.hud.mapDesk.isOpen && canopy.hud.mapDesk.map.sharp !== null`), 60000, 'paper map');
  await cdp.screenshot('fp-paper-map');
  const mapDrawn = await cdp.eval(`(() => { const c = document.querySelector('.paper-map > canvas'); return c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] > 0; })()`);
  await cdp.press('KeyM');
  await sleep(300);
  check('M unfolds the paper map and folds it away', mapDrawn && !(await cdp.eval(`canopy.hud.mapDesk.isOpen`)) && errors.length === before);
  await cdp.eval(`canopy.hud.hidePause()`);

  // No copy of the map may change with where the player or their tent is, or where exactly something was recorded.
  const pictures = (x, z, dx) => cdp.eval(`(async () => {
    const { scene, hud } = canopy, desk = hud.mapDesk, farm = scene.terrain.land.place('farm');
    hud.expedition.visited.add('farm');
    scene.player.teleport(${x}, ${z}, ${x} / 100);
    scene.camp.spot = { x: ${z}, z: ${x}, yaw: 0 };
    const hash = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0; return h; };
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:400px';
    document.body.append(host);
    const out = [];
    for (const records of [undefined, [{ x: farm.x + ${dx}, z: farm.z - ${dx} }]]) { const v = desk.copy(host, { records }); out.push(hash(v.canvas)); v.dispose(); }
    host.remove();
    desk.open({ x: 100, z: 0, scale: 1.5 });
    const map = desk.map, still = () => map.sharp?.view === Object.values(map.view).join();
    while (map.motion || !still()) await new Promise((r) => setTimeout(r, 100));
    map.render();
    out.push(hash(map.canvas));
    map.close();
    scene.camp.spot = null;
    hud.hidePause();
    return out.join();
  })()`);
  // Both well away from any place, since arriving at one rightly adds a tick.
  const one = await pictures(-150, 60, 20);
  const two = await pictures(180, 60, -35);
  await cdp.eval(`localStorage.setItem('canopy.settings', JSON.stringify({ wayfinding: 'guided' }))`);
  const guided = await pictures(180, 60, -35);
  await cdp.eval(`localStorage.setItem('canopy.settings', JSON.stringify({ wayfinding: 'orienteering' })); canopy.hud.expedition.visited.delete('farm')`);
  check('no map shows where the player, the tent or a record is, unless guided', one === two && guided.split(',').every((h, i) => h !== two.split(',')[i]), `${one} | ${two} | ${guided}`);

  // Round the houses: the book's copy to the map and back, then from the map to a place's page and back.
  await cdp.eval(`canopy.hud.expedition.visited.add('farm'); (() => { const l = canopy.scene.terrain.land, p = l.place('farm'); canopy.hud.expedition.logbook.record({ kind: 'place', id: 'farm', x: p.x, z: p.z, day: 1, hour: 9, season: 'spring', habitat: 'old_field', elevationM: 400 }); })(); canopy.hud.logbook.open('place:farm')`);
  await sleep(300);
  const handsReady = await cdp.eval(`(() => { document.querySelector('.lb-spread [data-act="map"][data-arg="place:farm"]').click(); const m = canopy.hud.mapDesk.map; return !m.motion || JSON.stringify(m.motion.grips) === JSON.stringify(m.foldingHands()); })()`);
  await sleep(1200);
  const centred = await cdp.eval(`(() => { const { view } = canopy.hud.mapDesk.map, p = canopy.scene.terrain.land.place('farm'); return canopy.hud.mapDesk.isOpen && !canopy.hud.logbook.isOpen && view.x === p.x && view.z === p.z; })()`);
  await cdp.press('KeyM');
  const back = await cdp.eval(`canopy.hud.logbook.isOpen && canopy.hud.logbook.route === 'place:farm' && !canopy.hud.mapDesk.isOpen`);
  await cdp.press('KeyM');
  const fromBook = await cdp.eval(`canopy.hud.mapDesk.isOpen && !canopy.hud.logbook.isOpen`);
  await cdp.press('KeyM');
  await cdp.press('Tab');
  await cdp.eval(`canopy.hud.hidePause()`);
  await cdp.press('KeyM');
  await sleep(1200);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800, y: 450 });
  await sleep(200);
  await cdp.eval(`document.querySelector('.pm-place:not(.hidden)').click()`);
  const page = await cdp.eval(`canopy.hud.logbook.isOpen && !canopy.hud.mapDesk.isOpen && document.querySelector('.lb-name').textContent.includes('The Old Farm')`);
  await cdp.press('Tab');
  const returned = await cdp.eval(`canopy.hud.mapDesk.isOpen && !canopy.hud.logbook.isOpen`);
  await cdp.press('KeyM');
  check('the book and the map lead to each other, and each closes back to where the player came from', centred && handsReady && back && fromBook && page && returned && (await cdp.eval(`!canopy.hud.mapDesk.isOpen && !canopy.hud.logbook.isOpen`)), [centred, handsReady, back, fromBook, page, returned].join());
  await cdp.eval(`canopy.hud.expedition.visited.delete('farm'); canopy.hud.hidePause()`);

  await cdp.press('KeyO');
  await sleep(300);
  check('O toggles the survey lens overlay', await cdp.eval(`canopy.scene.scene.getObjectByName('analysis-overlay').visible`));
  for (let i = 0; i < 5; i++) await cdp.press('KeyO');

  // Aimed five metres along the line of sight; the beam follows the view a frame later.
  const beam = `(() => { const { camera, flashlight } = canopy.scene; const p = camera.getWorldDirection(camera.position.clone()).multiplyScalar(5).add(camera.position); return flashlight.beamHits(p.x, p.y, p.z); })()`;
  const torch = [];
  for (const mode of ['white', 'red', 'off']) {
    await cdp.press('KeyL');
    const shown = await cdp.eval(`canopy.scene.flashlight.mode`);
    const corner = await waitFor(() => cdp.eval(`(document.querySelector('.pk-light')?.className ?? 'pk-light off') === 'pk-light ${mode}'`), 5000, 'the corner').catch(() => false);
    const lit = await waitFor(() => cdp.eval(mode === 'off' ? `${beam} === 0` : `${beam} > 0.5`), 15000, `the beam (${mode})`).catch(() => false);
    torch.push(shown === mode && corner && lit);
  }
  check('L cycles the flashlight: white, red, off', torch.every(Boolean) && errors.length === 0, torch.join(', '));

  const day = await cdp.eval(`canopy.sim.day`);
  await cdp.eval(`(() => { const c = canopy.scene.landscape.camp; canopy.scene.player.teleport(c.x + 1.5, c.z + 2.5); })()`);
  await cdp.press('KeyR');
  await sleep(2600);
  check('R by the campfire sleeps until dawn', await cdp.eval(`canopy.sim.day === ${day + 1} && canopy.scene.atmosphere.phase > 0.25 && canopy.scene.atmosphere.phase < 0.3`));

  // Carry the light camp into the woods, well away from the station.
  const site = await cdp.eval(`(() => {
    const s = canopy.scene;
    for (let i = 1; i < 6000; i++) {
      const r = 3 * Math.sqrt(i), x = 270 + Math.cos(i * 2.39996) * r, z = -60 + Math.sin(i * 2.39996) * r;
      if (s.siteReport(x, z).quality < 0.7) continue;
      s.player.teleport(x, z + 4.4, 0, -0.15);
      return { x, z };
    }
    return null;
  })()`);
  await cdp.press('KeyK');
  await sleep(700);
  const verdict = await cdp.eval(`document.querySelector('.site-card:not(.hidden) h3')?.textContent`);
  check('K shows a preview of the camp and judges the ground', !!verdict && (await cdp.eval(`canopy.scene.scene.getObjectByName('camp-ghost').visible`)), verdict ?? 'no card');
  await cdp.screenshot('fp-camp-preview');
  await cdp.press('KeyK');
  await waitFor(() => cdp.eval(`canopy.scene.camp.spot !== null`), 6000, 'the tent').catch(() => undefined);
  const spot = await cdp.eval(`canopy.scene.camp.spot`);
  const fromStation = spot ? await cdp.eval(`Math.hypot(${spot.x} - canopy.scene.landscape.camp.x, ${spot.z} - canopy.scene.landscape.camp.z)`) : 0;
  check('K again pitches it there, away from the station', !!site && !!spot && Math.hypot(spot.x - site.x, spot.z - site.z) < 1 && fromStation > 100, `${fromStation.toFixed(0)} m away`);
  await sleep(1200);
  await cdp.screenshot('fp-camp-tent');
  check('the first tent brings a word about marking it on the map', await waitFor(() => cdp.eval(`/pencil a mark/.test(document.querySelector('.notice.on')?.textContent ?? '')`), 30000, 'the word').catch(() => false));
  const eve = await cdp.eval(`canopy.sim.day`);
  await cdp.press('KeyR');
  await sleep(2600);
  const morning = await cdp.eval(`document.querySelector('.t-morning')?.textContent ?? ''`);
  check('R sleeps in the tent and wakes among its habitat', (await cdp.eval(`canopy.sim.day === ${eve + 1} && canopy.scene.atmosphere.phase > 0.25 && canopy.scene.atmosphere.phase < 0.3`)) && /first light/.test(morning), morning.slice(0, 70));
  await cdp.screenshot('fp-camp-morning');
  check('the tent is in the save file', await cdp.eval(`Math.abs(JSON.parse(localStorage.getItem('canopy.save.v3')).camp.x - ${spot?.x ?? 0}) < 0.01`));
  await cdp.press('KeyK');
  await waitFor(() => cdp.eval(`canopy.scene.camp.spot === null`), 6000, 'packing').catch(() => undefined);
  check('K beside the tent packs it up', await cdp.eval(`canopy.scene.camp.spot === null`));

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
  check('the grown forest is loaded, with its history', await cdp.eval(`canopy.scene.landscape.grown.logs.length > 100 && canopy.scene.landscape.forest.trees.length > 15000`));
  check('surrounding forest is zoned into native species', Object.values(census).filter((n) => n > 20).length >= 8, JSON.stringify(census));
  await cdp.eval(`(() => { const t = canopy.scene.trees.individuals.find((t) => t.id === 'sugar_maple') ?? canopy.scene.trees.individuals[0]; canopy.scene.player.teleport(t.x + 3, t.z + 3); canopy.hud.journal('trees'); document.querySelector('[data-go="entry:flora:sugar_maple"]').click(); document.querySelector('[data-go="tree:sugar_maple"]').click(); })()`);
  await sleep(400);
  check('a tree in the planting kit has its guide in the book', await cdp.eval(`document.querySelector('.tree-name')?.textContent.includes('Sugar Maple') && /shade/i.test(document.querySelector('.bk-ranges').textContent) && /Among other trees/.test(document.querySelector('.lb-spread').textContent)`));
  if (process.env.SMOKE_SCREENSHOTS) await cdp.screenshot('fp-book-tree');
  await cdp.eval(`canopy.hud.closeJournal()`);
  const wildlife = await cdp.eval(`canopy.scene.wildlife.activeCount`);
  check('restored reach spawns animated wildlife', wildlife > 0, `${wildlife} creatures`);
  const fps = await waitFor(() => cdp.eval(`canopy.scene.fps`), 5000, 'frame counter');
  const inTheWay = await cdp.eval(`canopy.scene.trails.network.trails.reduce((n, t) => n + t.points.filter((p) => canopy.scene.landscape.trees.near(p.x, p.z, 1).some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.34 * q.scale)).length, 0)`);
  check('no tree stands in a footpath', inTheWay === 0, `${inTheWay} blocked points`);
  check('render loop is running', fps > 0, `${fps} fps`);
  // Solve the first mystery the way a player would: walk up, look closely, open the book, make the case.
  await cdp.eval(`canopy.scene.setTimeOfDay('noon'); canopy.hud.hidePause()`);
  const lookAt = async (id) => {
    await cdp.eval(`(() => { const s = canopy.scene, e = s.evidence.pieces.find((p) => p.plan.id === '${id}'); s.player.teleport(e.plan.x + 4, e.plan.z + 3); })()`);
    await waitFor(() => cdp.eval(`!!canopy.scene.evidence.pieces.find((p) => p.plan.id === '${id}').focus`), 60000, `${id} to be built`);
    await cdp.eval(`(() => { const s = canopy.scene, f = s.evidence.pieces.find((p) => p.plan.id === '${id}').focus; s.player.lookAt(f.x, f.y, f.z); })()`);
    await cdp.keyDown('KeyV');
    const seen = await waitFor(() => cdp.eval(`canopy.hud.expedition.logbook.isFound('${id}')`), 60000, `${id} to be recorded`).catch(() => false);
    await cdp.keyUp('KeyV');
    return seen;
  };
  check('looking closely records evidence in the logbook', (await lookAt('cut_stump')) && (await lookAt('logging_road')));
  await cdp.screenshot('story-find');
  await cdp.press('Tab');
  await sleep(500);
  check('Tab opens the field book', await cdp.eval(`canopy.hud.logbook.isOpen`), await cdp.eval(`canopy.hud.logbook.route`));
  const click = (act, arg) => cdp.eval(`(() => { const b = document.querySelector('.lb-backdrop [data-act="${act}"]${arg ? `[data-arg="${arg}"]` : ''}'); b?.click(); return !!b; })()`);
  const steps = [['tab', 'mysteries'], ['case', 'bare_banks'], ['idea', 'beaver'], ['pin', 'cut_stump'], ['pin', 'logging_road'], ['argue']];
  let clicked = true;
  for (const [act, arg] of steps) {
    clicked = (await click(act, arg)) && clicked;
    await sleep(200);
  }
  check('a wrong idea is argued against, not rewarded', clicked && (await cdp.eval(`!canopy.hud.expedition.cases.state('bare_banks').solved && canopy.hud.expedition.cases.state('bare_banks').refuted.includes('beaver')`)));
  await cdp.screenshot('story-wrong');
  await click('idea', 'cut');
  await sleep(200);
  await click('argue');
  await sleep(300);
  check('the right case is solved and opens the old farm', await cdp.eval(`!!canopy.hud.expedition.cases.state('bare_banks').solved && canopy.hud.expedition.tools.has('corer') && canopy.hud.expedition.revealed.has('farm')`));
  await cdp.screenshot('story-solved');
  await cdp.press('Tab');
  await sleep(300);
  check('Tab closes the field book', await cdp.eval(`!canopy.hud.logbook.isOpen`));

  // Find the Great Bear in the northern sky and write it down.
  await cdp.eval(`canopy.scene.setTimeOfDay('night'); canopy.scene.player.teleport(-30, 10)`);
  await waitFor(() => cdp.eval(`canopy.scene.atmosphere.nightSky.isVisible('Polaris')`), 30000, 'the stars to come out');
  const polaris = await cdp.eval(`canopy.hud.wayfinding.sky().polaris`);
  check('Polaris stands over true north at the height of our latitude', Math.abs(((polaris.azimuth + 180) % 360) - 180) < 1.5 && Math.abs(polaris.altitude - 44.2) < 1.5, `bearing ${polaris.azimuth.toFixed(1)}, ${polaris.altitude.toFixed(1)} degrees up`);
  const bear = await cdp.eval(`(() => { const s = canopy.scene, V = s.camera.position.constructor; let best = null; for (let a = -180; a < 180; a += 3) for (let h = 15; h < 88; h += 3) { const c = Math.cos(h * Math.PI / 180), d = new V(Math.sin(a * Math.PI / 180) * c, Math.sin(h * Math.PI / 180), -Math.cos(a * Math.PI / 180) * c); const f = s.atmosphere.nightSky.constellationAt(d); if (f?.id === 'UMa' && (!best || f.separation < best.s)) best = { s: f.separation, x: d.x, y: d.y, z: d.z }; } if (best) { const e = s.camera.position; s.player.lookAt(e.x + best.x * 50, e.y + best.y * 50, e.z + best.z * 50); } return best; })()`);
  await cdp.keyDown('KeyV');
  const learned = bear && (await waitFor(() => cdp.eval(`canopy.hud.expedition.logbook.level(canopy.hud.expedition.logbook.entry('UMa', 'sky')) !== 'unknown'`), 60000, 'the Bear to be recorded').catch(() => false));
  await sleep(600);
  await cdp.screenshot('story-stars');
  await cdp.keyUp('KeyV');
  check('a constellation can be studied into the logbook', !!learned);
  await cdp.eval(`canopy.scene.setTimeOfDay('noon')`);

  // Watch a deer from right across the reach, with the glasses and without.
  await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('reach'); s.fauna.brain.animals.length = 0;
    for (let i = 0; i < 900; i++) { const a = i * 2.39996, r = Math.sqrt(i) * 2.2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, b = i * 1.7, px = x + Math.sin(b) * 130, pz = z - Math.cos(b) * 130;
      const eye = { x: px, y: s.terrain.heightAt(px, pz) + 1.65, z: pz }, body = { x, y: s.terrain.heightAt(x, z) + 0.8, z, radius: 0.8 };
      if (s.terrain.waterSurfaceAt(px, pz) !== null || s.sight.blocked(eye, body) || !s.fauna.force('white_tailed_deer', x, z)) continue;
      s.player.teleport(px, pz); return; } })()`);
  const watch = () => cdp.eval(`(() => { const o = canopy.scene.fauna.observables().find((o) => o.id === 'white_tailed_deer'); if (o) canopy.scene.player.lookAt(o.x, o.y, o.z); return !!canopy.hud.expedition.sightings.get('white_tailed_deer') && !!document.querySelector('.idn-choices button'); })()`);
  await cdp.keyDown('KeyV');
  for (let i = 0; i < 12; i++) await watch().then(() => sleep(200));
  check('a deer 130 m off cannot be named by eye', !(await watch()));
  await cdp.keyUp('KeyV');
  await cdp.press('KeyG');
  await waitFor(() => cdp.eval(`canopy.scene.binoculars.raised`), 20000, 'the glasses').catch(() => undefined);
  await cdp.keyDown('KeyV');
  const named = await waitFor(watch, 60000, 'the deer to be noted').catch(() => false);
  const note = await cdp.eval(`(() => { const o = canopy.hud.expedition.sightings.get('white_tailed_deer')?.seen[0]; return o && { means: o.means, distanceM: o.distanceM }; })()`);
  await cdp.screenshot('story-glasses');
  check('G raises the glasses, and through them it can', !!named && note?.means === 'glasses' && note.distanceM > 100, JSON.stringify(note));
  await cdp.eval(`[...document.querySelectorAll('.idn-choices button')].find((b) => /Deer/.test(b.textContent))?.click()`);
  await cdp.keyUp('KeyV');
  check('naming it from its field marks puts it in the logbook', await cdp.eval(`canopy.hud.expedition.logbook.isFound('white_tailed_deer')`));
  await cdp.press('KeyG');
  await waitFor(() => cdp.eval(`!canopy.scene.binoculars.raised && canopy.scene.camera.fov > 60`), 20000, 'the glasses to come down').catch(() => undefined);
  await cdp.keyDown('KeyG');
  await waitFor(() => cdp.eval(`canopy.scene.binoculars.raised`), 20000, 'a quick look').catch(() => undefined);
  await sleep(500);
  await cdp.keyUp('KeyG');
  check('a tap toggles them; held, they come down on release', await waitFor(() => cdp.eval(`!canopy.scene.binoculars.raised`), 20000, 'release').catch(() => false));

  // Weather passes over without a new shader, and the almanac keeps account of it.
  await cdp.eval(`canopy.scene.setTimeOfDay('noon'); canopy.scene.weather.force('noreaster')`);
  await waitFor(() => cdp.eval(`canopy.scene.weatherNow.snowfall > 0.6`), 60000, 'the snow').catch(() => undefined);
  await sleep(1500);
  await cdp.screenshot('story-snow');
  check('a snowstorm falls when the weather calls for one', await cdp.eval(`canopy.scene.weatherNow.snowfall > 0.6 && canopy.scene.weather.words.includes('snow')`), await cdp.eval('canopy.scene.weather.words'));
  await cdp.eval(`canopy.scene.weather.force(null); canopy.hud.journal('almanac')`);
  await sleep(500);
  check('the almanac page opens', await cdp.eval(`/Maren’s almanac/.test(document.querySelector('.lb-spread').textContent)`));
  await cdp.screenshot('story-almanac');
  await cdp.eval(`document.querySelector('.bk-help').click()`);
  await sleep(200);
  check('? in the book opens the keys on the pause screen', await cdp.eval(`!canopy.hud.logbook.isOpen && !document.querySelector('.pause').classList.contains('hidden') && document.querySelectorAll('.controls-card dt').length > 25`));
  await cdp.screenshot('fp-keys');
  await cdp.eval(`canopy.hud.hidePause()`);

  // Core a real tree in the sugarbush and mark the year the loggers came through.
  await cdp.eval(`(() => { const { scene, hud } = canopy; hud.expedition.tools.add('borer'); hud.expedition.revealed.add('sugarbush'); const p = scene.terrain.land.place('sugarbush'); const t = scene.landscape.trees.near(p.x, p.z, 50).filter((t) => t.dbhCm > 25 && t.releases.includes(1948)).sort((a, b) => b.dbhCm - a.dbhCm)[0]; scene.player.teleport(t.x + 1.4, t.z); scene.player.lookAt(t.x, t.y + 1.6, t.z); window.bored = t; })()`);
  await cdp.press(`Digit${await cdp.eval(`canopy.hud.toolbar.keyFor('borer')`)}`);
  await sleep(500);
  await cdp.press('KeyE');
  await sleep(900);
  check('E draws a core with a ring for every year of the tree', await cdp.eval(`canopy.hud.core.isOpen && canopy.hud.core.view.core.rings.length === 2026 - bored.birthYear`), await cdp.eval(`document.querySelector('.core-card h2').textContent + ', born ' + bored.birthYear`));
  await cdp.eval(`canopy.hud.core.view.mark(1948)`);
  await sleep(300);
  await cdp.screenshot('story-core');
  check('marking the release settles when the wood was cut', await cdp.eval(`canopy.hud.expedition.cases.progress('many_trunks').coreRead`));
  await cdp.press('Escape');
  const rest = await cdp.eval(`(async () => {
    const { hud, scene } = canopy, pause = document.querySelector('.pause'), was = pause.classList.contains('hidden');
    pause.classList.remove('hidden');
    scene.paused = true;
    const drawn = scene.frameCount, phase = scene.atmosphere.phase;
    await new Promise((r) => setTimeout(r, 2000));
    const frames = scene.frameCount - drawn, moved = scene.atmosphere.phase - phase, still = scene.paused;
    pause.classList.toggle('hidden', true);
    await new Promise((r) => setTimeout(r, 700));
    pause.classList.toggle('hidden', was);
    return { frames, moved, still, awake: !scene.paused };
  })()`);
  check('paused, the valley waits and is hardly drawn', rest.still && rest.awake && rest.moved < 1e-5 && rest.frames > 2 && rest.frames < 13, JSON.stringify(rest));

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
