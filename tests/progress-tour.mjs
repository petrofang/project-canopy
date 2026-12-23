// Photographs what the player earns: the toolbar as it grows, cards, field crafts at work, and the logbook pages on
// crafts, trips, surveys and the player's own book. Needs a build. Fails on console errors or a failed check.
//   node tests/progress-tour.mjs [output dir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2] ?? 'dist/progress-shots';
mkdirSync(out, { recursive: true });
let failed = false;
const check = (name, ok, detail = '') => {
  if (!ok) failed = true;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `: ${detail}` : ''}`);
};

/** Fills the logbook as months of walking would. `share` leaves some of it unmet. Runs in the page. */
const live = `(share, days) => {
  const e = canopy.hud.expedition, land = canopy.scene.terrain.land;
  const season = (d) => ['spring', 'summer', 'autumn', 'winter'][Math.floor((d % 60) / 15)];
  const hours = { dawn: 6.2, day: 12.4, dusk: 19.1, night: 22.6 };
  let s = 5; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const list = e.logbook.entries.filter((x) => x.kind === 'flora' || x.kind === 'fauna' || x.kind === 'sky').filter(() => r() < share);
  for (let day = 0; day < days; day++) for (let i = 0; i < 9; i++) {
    const x = list[Math.floor(r() * list.length)];
    if (x.seasons.length && !x.seasons.includes(season(day))) continue;
    const part = x.active.length ? x.active[Math.floor(r() * x.active.length)] : 'day';
    const habitat = x.habitats[Math.floor(r() * x.habitats.length)] ?? 'meadow';
    const bloom = x.subject.record.bloom?.includes(season(day));
    const p = land.places[Math.floor(r() * land.places.length)];
    e.observe({ kind: x.kind, id: x.id, day, season: season(day), hour: hours[part], habitat, elevationM: 330 + Math.floor(r() * 500), x: p.x + r() * 60 - 30, z: p.z + r() * 60 - 30, state: x.kind === 'fauna' ? ['singing', 'foraging', 'resting'][Math.floor(r() * 3)] : bloom ? 'in bloom' : x.kind === 'flora' ? 'in leaf' : ['waxing crescent', 'full', 'last quarter'][Math.floor(r() * 3)] });
  }
}`;
/** Works a case through: goes there, finds the clues, does the survey, argues it. Runs in the page. */
const solve = `(id, day = 3, wrongFirst = false) => {
  const e = canopy.hud.expedition, land = canopy.scene.terrain.land, c = e.cases.get(id);
  const p = land.places.find((q) => q.id === c.place) ?? land.place('reach');
  const at = (q, hour = 12) => ({ day, season: ['spring', 'summer', 'autumn', 'winter'][Math.floor((day % 60) / 15)], hour, habitat: land.habitatAt(q.x, q.z), elevationM: land.elevationM(q.x, q.z), x: q.x, z: q.z });
  e.arrive(p.id, at(p));
  for (const k of c.clues) if (!k.startsWith('survey:')) { const x = e.logbook.entry(k); e.observe({ ...at(p), kind: x.kind, id: x.id }); }
  for (const { task } of e.survey(id)) {
    const q = land.places.find((o) => o.id === (task.at ?? c.place)) ?? p;
    if (task.act === 'core') e.readCore(id);
    else if (task.act === 'camera') e.observe({ ...at(q, 22), kind: 'fauna', id: task.ids[0], means: 'camera', state: 'walking' });
    else if (task.act === 'listen') for (let i = 0; i < 30; i++) e.pass(1, { ...at(q, 21), season: 'spring' });
    else if (task.act) for (let i = 0; i < (task.n ?? 1); i++) e.measure({ ...at(q), x: q.x + i * 6, act: task.act, value: task.aim ?? { net: q.id === 'reach' ? 19.4 : 9.1, corer: task.id === 'poor' ? 4.9 : 6.7, bore: 1894 + i * 9, girth: 31 + i * 40, height: 11 + i * 2, slope: 31, ruler: 11 }[task.act], id: task.ids?.[i % task.ids.length], distanceM: task.far ?? 2, means: task.means, habitat: task.habitats?.[0] ?? at(q).habitat });
  }
  if (wrongFirst) e.solve(id, c.hypotheses.find((h) => !h.correct && c.clues.some((k) => h.contradictedBy.includes(k))).id, c.clues);
  return e.solve(id, c.hypotheses.find((h) => h.correct).id, [...c.clues, 'core']).outcome;
}`;
/** Takes a trip on and meets each of its steps. Runs in the page. */
const trip = `(id, day) => {
  const e = canopy.hud.expedition, land = canopy.scene.terrain.land, t = e.trips.get(id);
  e.trips.take(id, day);
  const inSeason = { spring: 0, summer: 15, autumn: 30, winter: 45 };
  for (const s of t.steps) for (let i = 0; i < 40 && !e.trips.stepDone(t, s); i++) {
    const season = s.seasons ? s.seasons[i % s.seasons.length] : ['spring', 'summer', 'autumn', 'winter'][i % 4];
    const d = Math.max(day, 0) - (Math.max(day, 0) % 60) + inSeason[season] + (i % 14), hour = s.hours ? s.hours[0] + 0.6 : { dawn: 6, day: 11, dusk: 19, night: 22 }[s.parts?.[s.parts.length - 1] ?? ['day', 'dusk', 'dawn'][i % 3]];
    const p = land.place(s.places ? s.places[i % s.places.length] : land.places[i % land.places.length].id), h = s.habitats?.[i % s.habitats.length] ?? land.habitatAt(p.x, p.z);
    const m = { day: d, season, hour, habitat: h, elevationM: 400, x: p.x + (i % 5) * 14 - 28, z: p.z };
    if (s.kind === 'listen') for (let k = 0; k < s.seconds + 3; k++) e.pass(1, m);
    else if (s.kind === 'act') e.measure({ ...m, act: s.act, value: 14, id: s.ids?.[0] });
    else if (s.kind === 'nightwalk') { const a = land.place('reach'), b = land.place('farm'); for (let k = 0; k <= 40; k++) e.pass(1, { ...m, hour: 23, x: a.x + (b.x - a.x) * k / 40, z: a.z + (b.z - a.z) * k / 40 }); }
    else { const pool = e.logbook.entries.filter((x) => (s.ids?.includes(x.id) || s.groups?.includes(x.group) || (!s.ids && !s.groups)) && (!s.kinds || s.kinds.includes(x.kind)) && !s.not?.includes(x.id) && (!x.seasons.length || x.seasons.includes(season)) && (!s.habitats || x.habitats.includes(h) )); const x = s.follow ? e.logbook.entry(e.trips.choice(id)?.id ?? 'yellow_birch') : pool[(i * 5) % pool.length]; if (x) { const c = e.trips.choice(id); e.observe({ ...m, kind: x.kind, id: x.id, state: 'foraging', ...(s.follow && c ? { x: c.x, z: c.z } : {}) }); } }
  }
  return e.trips.status(id);
}`;

async function main() {
  const { cdp, errors } = await launch();
  const size = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const toolbar = () => cdp.eval(`[...document.querySelectorAll('.slot[data-tool]')].map((s) => s.querySelector('.key').textContent + s.dataset.tool).join(' ')`);
  await size(1280, 720);
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 90000, 'first frames');
  check('a new story begins with two tools', (await toolbar()) === '1binoculars 2net', await toolbar());
  await sleep(1500);
  await shot('start-720');

  // The glasses are a tool like any other: their key raises them, the same key or another tool lets them down.
  const key = (code) => cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: '${code}' })); canopy.hud.glasses.up`);
  const ups = [await key('Digit1'), await key('Digit1'), await key('Digit1'), await key('Digit2'), await key('KeyG'), await key('Digit2')];
  check('key 1 raises and lowers the glasses, and another tool puts them away', ups.join() === 'true,false,true,false,true,false', ups.join());

  // The first survey, by hand: the net in the brook, with the real key.
  await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('reach'); s.setTimeOfDay('noon'); for (const i of [6, 7, 8, 9]) { const t = canopy.sim.streamPath[i]; const [x, z] = s.water.nearestChannelPoint((t.x + 0.5) * 12 - 96, (t.z + 0.5) * 12 - 96); s.player.teleport(x + 3.4, z); s.player.lookAt(x, s.terrain.waterLevelAt(z), z); s.player.update(0); if (s.pickGround()?.onWater) break; } })()`);
  await cdp.press('Digit2');
  await sleep(900);
  await shot('net-720');
  await cdp.press('KeyE');
  await sleep(700);
  check('the net takes the temperature for the survey', await cdp.eval(`canopy.hud.expedition.survey('bare_banks').find((s) => s.task.id === 'open').done`), await cdp.eval(`canopy.hud.expedition.survey('bare_banks').find((s) => s.task.id === 'open').finding`));
  await cdp.eval(`canopy.hud.closeMicroscope(); canopy.hud.hidePause()`);
  check('the first case is answered', (await cdp.eval(`(${solve})('bare_banks', 0)`)) === 'solved');
  await sleep(2600);
  check('the corer joins the bar on key 3', (await toolbar()).endsWith('3corer'), await toolbar());
  await shot('tool-earned-720');

  // Wandering ahead.
  await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('sugarbush'); s.player.teleport(p.x + 14, p.z + 12); s.player.lookAt(p.x - 4, p.y ?? s.player.position.y + 3, p.z + 22); })()`);
  await sleep(19000);
  await shot('sealed-720');
  check('a place that cannot be read yet says so', await cdp.eval(`canopy.hud.expedition.sealedCases.some((c) => c.id === 'many_trunks')`));
  await cdp.eval(`canopy.hud.logbook.open('cases')`);
  await sleep(900);
  await shot('cases-early-720');
  await cdp.eval(`canopy.hud.logbook.showCase('house_field')`);
  await sleep(900);
  await shot('case-survey-720');
  await cdp.eval(`canopy.hud.logbook.open('contents')`);
  await sleep(900);
  await shot('contents-early-720');
  await cdp.eval(`canopy.hud.logbook.open('progress')`);
  await sleep(600);
  await shot('progress-early-720');
  await cdp.eval(`canopy.hud.logbook.close(); canopy.hud.hidePause()`);

  // The middle of the game.
  await cdp.eval(`(${live})(0.5, 24)`);
  for (const id of ['tumbled_slope', 'house_field', 'travelling_stone', 'many_trunks', 'pine_wood', 'spring_garden']) await cdp.eval(`(${solve})('${id}', 20, ${id === 'house_field'})`);
  await cdp.eval(`(${trip})('dawn_count', 0); canopy.hud.expedition.trips.take('frog_night', 24); canopy.hud.toolbar.sync(); canopy.sim.day = 24; canopy.scene.syncFromSim()`);
  await size(1920, 1080);
  await cdp.eval(`canopy.hud.logbook.open('progress')`);
  for (const [w, h] of [[1920, 1080], [1280, 720]]) {
    await size(w, h);
    const tag = `-${h}`;
    const click = async (act, arg, name) => {
      await cdp.eval(`document.querySelector('[data-act="${act}"]${arg ? `[data-arg="${arg}"]` : ''}')?.click()`);
      await sleep(900);
      await shot(name + tag);
      const spill = await cdp.eval(`[...document.querySelectorAll('.lb-page')].map((p) => p.scrollHeight - p.clientHeight).filter((n) => n > 1).join()`);
      if (spill) console.log(`    ${name}${tag} needs scrolling by ${spill} px`);
    };
    await click('tab', 'progress', 'progress-mid');
    await click('pp-craft', 'woods', 'craft');
    await click('pp-back', '', 'back');
    await click('pp-trip', 'frog_night', 'trip');
    await click('tab', 'progress', 'back');
    await click('pp-trip', 'dawn_count', 'trip-done');
    await click('tab', 'contents', 'contents-mid');
    await click('tab', 'cases', 'cases-mid');
    await cdp.eval(`canopy.hud.logbook.showCase('never_cut')`);
    await sleep(900);
    await shot(`case-ravine${tag}`);
    await cdp.eval(`canopy.hud.logbook.showCase('house_field')`);
    await sleep(900);
    await shot(`case-solved${tag}`);
  }
  await cdp.eval(`canopy.hud.logbook.close(); canopy.hud.hidePause()`);

  // Crafts at work in the woods, with the tape in hand.
  await size(1280, 720);
  await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('sugarbush'); s.player.teleport(p.x, p.z); const t = s.landscape.trees.near(p.x, p.z, 30).filter((t) => t.dbhCm > 25 && canopy.hud.expedition.logbook.level(canopy.hud.expedition.logbook.entry(t.id)) !== 'unknown')[0]; s.player.teleport(t.x + 1.9, t.z + 0.9); s.player.lookAt(t.x, t.y + 1.7, t.z); canopy.hud.toolbar.select('tape'); })()`);
  await sleep(2500);
  await shot('tape-720');
  await cdp.press('KeyE');
  await sleep(600);
  check('the tape measures a trunk', /cm through/.test(await cdp.eval(`document.querySelector('.toasts').textContent`)), await cdp.eval(`document.querySelector('.toasts').firstElementChild?.textContent`));
  const crafts = await cdp.eval(`canopy.hud.expedition.crafts.stepsEarned`);
  await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('sugarbush'); s.player.teleport(p.x + 22, p.z + 4); s.player.yaw = 1.2; s.player.pitch = -0.02; canopy.hud.look(true); })()`);
  await sleep(3000);
  await shot('take-in-720');
  console.log('    out:', await cdp.eval(`document.querySelector('.take-in').textContent`), `(${crafts} steps)`);
  await cdp.eval(`canopy.hud.look(false); canopy.hud.expedition.trips.take('frog_night', 24)`);

  // The end: everything answered, and the book put on the shelf.
  await cdp.eval(`(${live})(1, 60)`);
  for (const id of ['ridge_fire', 'vanishing_pool', 'beech_climber', 'lost_lake', 'never_cut', 'closing_pond', 'rockfall', 'broken_tops', 'leaning_trees', 'why_the_stream_died']) check(id, (await cdp.eval(`(${solve})('${id}', 40, ${id === 'rockfall'})`)) === 'solved');
  for (const id of ['one_tree', 'big_night', 'winter_count', 'star_walk', 'stone_by_stone']) check(`trip ${id}`, (await cdp.eval(`(${trip})('${id}', 0)`)) === 'done');
  await cdp.eval(`(() => { const e = canopy.hud.expedition, land = canopy.scene.terrain.land; for (const l of ['polaris', 'noon_sun', 'watch', 'pacing']) e.learn('lesson:' + l); for (const p of land.places) e.arrive(p.id, { day: 50, season: 'winter', hour: 12, habitat: land.habitatAt(p.x, p.z), elevationM: 400, x: p.x, z: p.z }); })()`);
  await cdp.eval(`(() => { const e = canopy.hud.expedition; ['red_fox', 'moose', 'white_tailed_deer', 'fisher', 'bobcat', 'american_mink'].forEach((id, i) => e.observe({ kind: 'fauna', id, state: 'tracks', means: 'sign', day: 46, season: 'winter', hour: 11, habitat: 'spruce_fir', elevationM: 700, x: i * 60, z: 400 })); ['waxing crescent', 'full', 'last quarter'].forEach((state, i) => e.observe({ kind: 'sky', id: 'moon', state, day: 2 + i * 7, season: 'spring', hour: 21, habitat: 'meadow', elevationM: 300, x: 0, z: 0 })); })()`);
  await cdp.eval(`canopy.hud.toolbar.sync()`);
  check('the bar is full, with the tenth tool on 0', /^1.* 0\w+$/.test(await toolbar()) && (await toolbar()).split(' ').length === 10, await toolbar());
  await sleep(1200);
  await shot('toolbar-full-720');
  await cdp.eval(`canopy.hud.toolbar.select('kit')`);
  await sleep(900);
  await shot('kit-720');
  await cdp.eval(`document.querySelectorAll('.tool-card, .craft-card, .way-lesson, .find-card').forEach((c) => c.classList.add('hidden')); canopy.hud.expedition.onEvent = null; canopy.hud.toolbar.select(null)`);
  // Through the glasses, whatever is said stands beside the round field.
  await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('farm'); s.setTimeOfDay('noon'); s.player.teleport(p.x + 20, p.z + 30); s.player.yaw = 1.5; s.player.pitch = 0; canopy.hud.toolbar.select('binoculars'); })()`);
  await waitFor(() => cdp.eval(`canopy.scene.binoculars.raised`), 60000, 'the glasses');
  await sleep(2500);
  for (const [w, h] of [[1920, 1080], [1280, 720]]) { await size(w, h); await sleep(1200); await shot(`glasses-${h}`); }
  await cdp.eval(`canopy.hud.toolbar.select(null)`);
  // Look into water, at the ground and at the sky with everything learned.
  const learned = await cdp.eval(`canopy.hud.expedition.crafts.stepsEarned`);
  const say = async (name, setup) => {
    await cdp.eval(`(() => { const s = canopy.scene, land = s.terrain.land; canopy.hud.look(false); ${setup} })()`);
    await sleep(2500);
    await cdp.eval(`canopy.hud.look(true)`);
    await sleep(name === 'view' ? 9000 : 3500);
    await shot(`say-${name}-720`);
    console.log(`    ${name}: ${await cdp.eval(`document.querySelector('.look-label').textContent + ' | ' + (document.querySelector('.take-in.on')?.textContent ?? '')`)}`);
    await cdp.eval(`canopy.hud.look(false)`);
  };
  await say('view', `s.setTimeOfDay('noon'); const p = land.place('farm'); s.player.teleport(p.x + 20, p.z + 30); s.player.yaw = 1.5; s.player.pitch = 0.0;`);
  await say('water', `const t = canopy.sim.streamPath[9], [x, z] = s.water.nearestChannelPoint((t.x + 0.5) * 12 - 96, (t.z + 0.5) * 12 - 96); s.player.teleport(x + 3.2, z); s.player.lookAt(x, s.terrain.waterLevelAt(z), z);`);
  await say('ground', `const p = land.place('cove'); s.player.teleport(p.x + 6, p.z + 6); s.player.pitch = -0.62;`);
  await say('sky', `s.setTimeOfDay('dusk'); const p = land.place('farm'); s.player.teleport(p.x + 10, p.z); s.player.yaw = 1.5; s.player.pitch = 0.6;`);
  await cdp.eval(`canopy.scene.setTimeOfDay('night')`);
  await sleep(1500);
  await say('dipper', `const p = land.place('farm'); s.player.teleport(p.x + 10, p.z); const v = s.atmosphere.nightSky, up = [...Array(60)].flatMap((_, i) => [...Array(30)].map((_, j) => [i * 6, 12 + j * 2.4])).find(([a, h]) => { const r = Math.PI / 180, d = s.camera.position.clone().set(Math.sin(a * r) * Math.cos(h * r), Math.sin(h * r), -Math.cos(a * r) * Math.cos(h * r)); return v.constellationAt(d)?.id === 'UMa'; }); if (up) { s.player.yaw = (-up[0] * Math.PI) / 180; s.player.pitch = (up[1] * Math.PI) / 180; }`);
  console.log(`    ${learned} craft steps earned`);
  for (const [w, h] of [[1920, 1080], [1280, 720]]) {
    await size(w, h);
    await cdp.eval(`canopy.hud.logbook.open('progress'); document.querySelector('[data-act="pp-book"]').click()`);
    await sleep(700);
    await shot(`book-0-${h}`);
    for (let i = 1; i < 6; i++) {
      await cdp.eval(`document.querySelector('[data-act="pp-turn"][data-arg="1"]:not(:disabled)')?.click()`);
      await sleep(900);
      await shot(`book-${i}-${h}`);
      const spill = await cdp.eval(`[...document.querySelectorAll('.lb-page')].map((p) => p.scrollHeight - p.clientHeight).filter((n) => n > 1).join()`);
      if (spill) console.log(`    book-${i}-${h} needs scrolling by ${spill} px`);
    }
  }
  await cdp.eval(`canopy.hud.logbook.open('progress'); document.querySelector('[data-act="pp-book"]').click(); document.querySelector('[data-act="pp-shelve"]')?.click()`);
  await sleep(700);
  await shot('closing-720');
  check('her last pages turn up when the book is finished', await cdp.eval(`canopy.hud.expedition.pages.at(-1).id === 'closing_shelf' && /brook still talked/.test(document.querySelector('.lb-spread').textContent)`));
  const saved = await cdp.eval(`(() => { const e = canopy.hud.expedition; e.load(e.serialize()); const a = e.serialize(); e.load(a); return e.serialize() === a && e.cases.cases.every((c) => e.cases.state(c.id).solved); })()`);
  check('saving and loading changes nothing', saved);
  const ours = errors.filter((x) => !/AudioContext encountered an error from the audio device/.test(x));
  check('no console errors', !ours.length, ours.slice(0, 3).join(' | '));
}

main()
  .catch((e) => { console.error(e); failed = true; })
  .finally(() => { cleanup(); process.exit(failed ? 1 : 0); });
