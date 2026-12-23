// Plays every case as a newcomer would: walk up, look closely with V, open the logbook, argue. The order is whatever
// the game offers next, so it follows changes to the chain of cases, tools and places without being told of them.
// Usage: node tests/playthrough.mjs <output dir> [--only=pine_wood,cove] [--light=noon] (needs a build).
// Teleports between places but walks the last stretch. Writes a photograph of every clue as it is first seen,
// and report.json with distances. Exits non-zero when a case cannot be finished.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';

const out = process.argv[2];
const flag = (name, fallback = '') => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = flag('only').split(',').filter(Boolean);
const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const CASES = read('cases').cases;
const SHAPES = Object.fromEntries(read('reasoning').shapes.map((s) => [s.case, s]));
const HINTS = Object.fromEntries(read('places').places.map((p) => [p.id, p.hint]));
const EVIDENCE = new Set(read('evidence').evidence.map((e) => e.id));
const FAUNA = new Set(read('fauna').fauna.map((e) => e.id));
const FLORA = new Set(read('flora').flora.map((e) => e.id));

const NEED = Object.fromEntries([...read('fauna').fauna, ...read('flora').flora].map((r) => [r.id, { seasons: r.seasons, active: r.active }]));
const NAMES = Object.fromEntries(read('fauna').fauna.map((f) => [f.id, f.name]));
const AQUATIC = new Set(read('species').fauna.filter((f) => f.group === 'aquatic').map((f) => f.id));

/** The season and light in which most of a case's living clues are about; null means any will do. */
function when(c, season) {
  const living = c.clues.filter((k) => NEED[k] && !LUCK.has(k)).map((k) => NEED[k]);
  const count = (s) => living.filter((n) => n.seasons.includes(s)).length;
  const order = [season, 'spring', 'summer', 'autumn', 'winter'];
  const best = order.reduce((a, b) => (count(b) > count(a) ? b : a));
  const beasts = living.filter((n) => n.active);
  const night = beasts.filter((n) => n.active.includes('night')).length > beasts.filter((n) => n.active.includes('day')).length;
  // Spring flowers take a few days to come up.
  return { season: best, day: best === 'spring' && living.some((n) => !n.active && n.seasons.length < 4) ? 5 : 1, light: night ? 'night' : flag('light', 'noon') };
}
/** Clues seen by chance rather than by looking; missing them is not a failure. */
const LUCK = new Set(['black_bear']);

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  return ok;
};

/** Steering and searching helpers that live in the page, so they act on every frame. */
const HELPERS = `(() => {
  const s = canopy.scene, p = s.player, book = canopy.hud.expedition.logbook;
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const play = window.play = { aim: null, notices: [] };
  (function loop() { const a = play.aim?.(); if (a) p.lookAt(a.x, a.y, a.z); requestAnimationFrame(loop); })();
  const seen = new Set();
  new MutationObserver(() => { for (const el of document.querySelectorAll('#hud .notice.on, #hud .notice-page.on')) { const t = el.textContent.trim().replace(/\\s+/g, ' '); if (t && !seen.has(t)) { seen.add(t); play.notices.push(t); } } }).observe(document.querySelector('#hud'), { childList: true, subtree: true, characterData: true });
  play.here = () => ({ x: p.position.x, z: p.position.z });
  play.ground = (x, z) => s.terrain.heightAt(x, z);
  play.piece = (id, place) => {
    const here = p.position, c = s.terrain.land.place(place);
    return s.evidence.pieces.filter((e) => e.plan.id === id && (!c || Math.hypot(e.plan.x - c.x, e.plan.z - c.z) < c.radius + 40))
      .sort((a, b) => Math.hypot(a.plan.x - here.x, a.plan.z - here.z) - Math.hypot(b.plan.x - here.x, b.plan.z - here.z));
  };
  play.tree = (id, x, z, r) => s.landscape.trees.near(x, z, r).filter((t) => t.id === id && t.scale > 0.35).map((t) => ({ x: t.x, y: t.y + 1.6, z: t.z, radius: 0.45, n: Math.hypot(t.x - x, t.z - z) })).sort((a, b) => a.n - b.n);
  // Walks a widening ring round a place, noting where each wanted plant is first met.
  play.survey = async (ids, cx, cz, radius) => {
    const found = {}, count = {}, spots = new Set();
    let walked = 0, px = p.position.x, pz = p.position.z;
    for (let r = 0; r <= radius; r += 8) {
      const n = Math.max(1, Math.round((r * 6.283) / 9));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (s.terrain.land.waterAt(x, z) !== null && s.terrain.land.waterAt(x, z) - play.ground(x, z) > 0.8) continue;
        walked += Math.hypot(x - px, z - pz); px = x; pz = z;
        p.teleport(x, z); await frame(); await frame();
        for (const o of s.understory.observables()) {
          if (!ids.includes(o.id)) continue;
          const key = o.id + Math.round(o.x * 5) + ',' + Math.round(o.z * 5);
          if (!spots.has(key)) { spots.add(key); count[o.id] = (count[o.id] ?? 0) + 1; }
          found[o.id] ??= { x: o.x, y: o.y, z: o.z, radius: o.radius, state: o.state, walked: Math.round(walked), from: Math.round(Math.hypot(o.x - cx, o.z - cz)) };
        }
      }
    }
    return { found, count };
  };
  // A clue counts where the case is: a logging road by the brook says nothing about one in the sugarbush.
  play.at = null;
  // Thinks through whatever tells the player what to go and measure.
  play.think = (id) => {
    const r = canopy.hud.expedition.reasoning, s = r.shape(id);
    if (s?.shape === 'doubt') for (const x of s.signs) if (x.telling && r.telling(s).length < s.need) r.act(id, 'sign', x.id);
    if (s?.shape === 'wait') { for (const h of canopy.hud.expedition.cases.get(id).hypotheses) for (const k of r.found(id)) if (!s.rivals.includes(h.id)) r.act(id, 'strike', h.id + '|' + k); r.act(id, 'plan', s.plans.find((p) => p.good).id); }
  };
  play.found = (id) => (play.at ? book.isFound(id, play.at) : book.isFound(id));
  return true;
})()`;

async function main() {
  const { cdp, errors } = await launch();
  const js = (code) => cdp.eval(code);
  await waitFor(() => js(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 120000, '3D renderer');
  await js(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => js(`!!window.canopy?.hud`), 20000, 'HUD');
  await js(`canopy.hud.hidePause()`);
  await waitFor(() => js(`canopy.scene.fps > 0`), 60000, 'first frames');
  await js(HELPERS);

  const report = [];
  const shoot = async (name) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
  };
  const clickOn = (act, arg) => js(`(() => { const b = document.querySelector('.lb-backdrop [data-act="${act}"]${arg ? `[data-arg="${arg}"]` : ''}'); if (!b || b.disabled) return false; b.click(); return true; })()`);
  const place = (id) => js(`(() => { const q = canopy.scene.terrain.land.places.find((q) => q.id === '${id}'); return q ? { x: q.x, z: q.z, radius: q.radius, name: q.name } : null; })()`);

  /** Walks toward a point with the real keys, sidestepping what is in the way. Returns metres still to go. */
  const walkTo = async (x, z, stop, seconds = 60) => {
    const left = () => js(`Math.hypot(canopy.scene.player.position.x - ${x}, canopy.scene.player.position.z - ${z})`);
    await js(`play.aim = () => ({ x: ${x}, y: play.ground(${x}, ${z}) + 1.1, z: ${z} })`);
    let d = await left();
    if (d <= stop) return d;
    await cdp.keyDown('KeyW');
    let stuck = 0;
    let side = 'KeyD';
    for (let t = 0; t < seconds * 4 && d > stop; t++) {
      await sleep(250);
      const now = await left();
      stuck = now > d - 0.1 ? stuck + 1 : 0;
      d = now;
      if (stuck < 4) continue;
      side = side === 'KeyD' ? 'KeyA' : 'KeyD';
      await cdp.keyDown(side);
      await sleep(900);
      await cdp.keyUp(side);
      stuck = 0;
    }
    await cdp.keyUp('KeyW');
    return d;
  };

  /** Rests by the station fire until a season comes round, five days at a time. */
  const restUntil = async (season, from = 1) => {
    let presses = 0;
    while (((await js(`canopy.scene.season`)) !== season || (await js(`(canopy.scene.day % 15) + 1`)) < from) && presses++ < 14) {
      const day = await js(`canopy.scene.day`);
      await js(`play.aim = null; (() => { const c = canopy.scene.landscape.camp; canopy.scene.player.teleport(c.x + 1.5, c.z + 2.5); })()`);
      await cdp.press('KeyY');
      await waitFor(() => js(`canopy.scene.day >= ${day + 5}`), 15000, 'five days to pass');
      await waitFor(() => js(`!document.querySelector('.fade').classList.contains('on')`), 15000, 'waking');
      await sleep(400);
    }
  };

  const study = async (id, ms = 25000) => {
    // No use holding on when the label already says why not.
    if (await js(`/way|far|side|small to tell|dark to be/.test(document.querySelector('.look-label span')?.textContent.replace(/right mouse.*/, '') ?? '')`)) return false;
    await cdp.keyDown('KeyV');
    // An animal is named by choosing it from the page of field marks, once there are marks enough to choose by.
    const answer = NAMES[id] ? `[...document.querySelectorAll('.idn-choices button')].find((b) => b.querySelector('b')?.textContent === ${JSON.stringify(NAMES[id])})?.click(); ` : '';
    const ok = await waitFor(() => js(`${answer}play.found('${id}')`), ms, id).catch(() => false);
    if (ok) await sleep(250);
    await cdp.keyUp('KeyV');
    return !!ok;
  };

  /** Walks up to something standing still, photographs it as first seen, and looks closely. */
  const approach = async (id, spot, tag, note) => {
    const from = await js(`play.here()`);
    // Come from where the player already is, and walk the last stretch.
    const start = Math.max(9, spot.radius * 3 + 8);
    const angle = Math.atan2(from.z - spot.z, from.x - spot.x);
    for (const turn of [0, 0.9, -0.9, 1.9, -1.9, 3.1]) {
      const a = angle + turn;
      await js(`canopy.scene.player.crouching = false; canopy.scene.player.teleport(${spot.x + Math.cos(a) * start}, ${spot.z + Math.sin(a) * start})`);
      await js(`play.aim = () => (${JSON.stringify({ x: spot.x, y: spot.y, z: spot.z })})`);
      await sleep(900);
      if (!turn) await shoot(`${tag}-far`);
      const near = Math.min(start, Math.max(spot.radius < 0.3 ? 1.5 : 2.4, Math.min(9, spot.radius * 2.4)));
      const left = await walkTo(spot.x, spot.z, near, 14);
      if (spot.radius < 0.3) await js(`canopy.scene.player.crouching = true`);
      await js(`play.aim = () => (${JSON.stringify({ x: spot.x, y: spot.y, z: spot.z })})`);
      await sleep(900);
      const label = await js(`document.querySelector('.look-label').textContent.trim()`);
      if (!turn) await shoot(`${tag}-near`);
      const already = await js(`play.found('${id}')`);
      if (already || (await study(id))) {
        if (turn) await shoot(`${tag}-near`);
        note.push(`recorded from ${left.toFixed(1)} m${turn ? ` after stepping round ${Math.round((turn * 180) / Math.PI)} degrees` : ''}`);
        await js(`canopy.scene.player.crouching = false`);
        return true;
      }
      note.push(`from ${left.toFixed(1)} m aimed at ${await js(`JSON.stringify([canopy.hud.subject()?.id, canopy.hud.subject()?.state])`)} "${label.slice(0, 60)}"`);
    }
    await js(`canopy.scene.player.crouching = false`);
    return false;
  };

  /** Waits quietly for an animal, then follows it with the eye. */
  const wait = async (id, centre, tag, note, seconds) => {
    // Seconds as the valley counts them: a slow machine simulates less in each of ours.
    const clock = () => js(`canopy.scene.elapsed`);
    const began = await clock();
    const wall = Date.now();
    await js(`canopy.scene.player.crouching = true`);
    const beast = `canopy.scene.fauna.observables().filter((o) => o.id === '${id}').sort((a, b) => Math.hypot(a.x - canopy.scene.player.position.x, a.z - canopy.scene.player.position.z) - Math.hypot(b.x - canopy.scene.player.position.x, b.z - canopy.scene.player.position.z))[0]`;
    let ok = false;
    let photographed = false;
    while (!ok && (await clock()) - began < seconds && Date.now() - wall < seconds * 6000) {
      const seen = await js(`(() => { const o = ${beast}; return o ? { x: o.x, y: o.y, z: o.z, radius: o.radius, state: o.state, d: Math.hypot(o.x - canopy.scene.player.position.x, o.z - canopy.scene.player.position.z) } : null; })()`);
      if (!seen) {
        await sleep(800);
        continue;
      }
      if (!note.length) note.push(`first about after ${Math.round((await clock()) - began)} s, ${seen.d.toFixed(0)} m off, ${seen.state}`);
      if (seen.d > Math.max(2.2, seen.radius * 22)) await walkTo(seen.x, seen.z, Math.max(1.6, seen.radius * 18), 12);
      await js(`play.aim = () => ${beast}`);
      await sleep(700);
      if (!photographed) await shoot(`${tag}-near`);
      photographed = true;
      ok = await study(id, 12000);
      if (!ok && note.length < 4) note.push(`aimed at ${await js(`JSON.stringify([canopy.hud.subject()?.id ?? null, document.querySelector('.look-label').textContent.trim().slice(0, 70)])`)}`);
    }
    await js(`canopy.scene.player.crouching = false; play.aim = null`);
    if (ok) note.push(`recorded after ${Math.round((await clock()) - began)} s`);
    return ok;
  };

  /** Sweeps the kick-net in the nearest water of a place. */
  const net = async (id, tag, note, reach = true) => {
    // The brown water of the reach first, then the clear water of the ravine.
    if (reach) await js(standBeside(10, 1, 0.3));
    else await js(`(() => { const s = canopy.scene, z = -245, x = s.terrain.axisX(z); play.aim = null; s.player.teleport(x + 3.6, z); s.player.lookAt(x + 0.4, s.terrain.waterLevelAt(z), z); })()`);
    await js(`play.aim = null`);
    await take('net');
    await sleep(500);
    note.push(`prompt "${await js(`canopy.hud.action()`)}"`);
    await cdp.press('KeyE');
    await sleep(900);
    await shoot(`${tag}-near`);
    await js(`canopy.hud.closeMicroscope(); canopy.hud.hidePause()`);
    if (await js(`play.found('${id}')`)) return true;
    return reach ? net(id, tag, note, false) : false;
  };

  /** Takes a tool up by the key it is on. */
  const take = async (tool) => {
    const slot = await js(`canopy.hud.toolbar.carried.indexOf('${tool}')`);
    if (slot < 0) return false;
    if ((await js(`canopy.hud.toolbar.selected`)) !== tool) await cdp.press(`Digit${(slot + 1) % 10}`);
    await sleep(250);
    return (await js(`canopy.hud.toolbar.selected`)) === tool;
  };
  const glassesDown = () => js(`canopy.hud.glasses.raise(false)`);

  /** Leaves the trail camera by the dam or the browsed saplings, sleeps, and names what it caught. */
  const watchByNight = async (task, centre) => {
    const kinds = task.ids[0] === 'american_beaver' ? ['dam', 'crossing'] : null;
    const tree = await js(`(() => { const s = canopy.scene, spots = canopy.hud.trailcam.world.spots.filter((k) => Math.hypot(k.x - ${centre.x}, k.z - ${centre.z}) < ${centre.radius + 30} && ${kinds ? `${JSON.stringify(kinds)}.includes(k.kind)` : 'true'}); let best = null, off = 1e9; for (const k of spots) for (const t of s.landscape.trees.near(k.x, k.z, 12)) { const d = Math.hypot(t.x - k.x, t.z - k.z); if (t.dbhCm > 12 && t.dbhCm < 60 && Math.abs(d - 6) < off && s.landscape.litter.every((l) => Math.hypot(l.x - (t.x + k.x) / 2, l.z - (t.z + k.z) / 2) > 2.5)) { off = Math.abs(d - 6); best = { x: t.x, z: t.z, kx: k.x, kz: k.z, r: t.dbhCm / 200 }; } } return best; })()`);
    if (!tree || !(await take('camera'))) return false;
    const d = Math.hypot(tree.kx - tree.x, tree.kz - tree.z);
    const back = tree.r + 0.95;
    const stand = () => js(`(() => { const s = canopy.scene; play.aim = null; s.player.teleport(${tree.x + ((tree.kx - tree.x) / d) * back}, ${tree.z + ((tree.kz - tree.z) / d) * back}); s.player.lookAt(${tree.x}, s.terrain.heightAt(${tree.x}, ${tree.z}) + 0.95, ${tree.z}); })()`);
    await stand();
    await sleep(1800);
    await cdp.press('KeyE');
    await sleep(700);
    if (!(await js(`canopy.hud.trailcam.book.hanging.length`))) return false;
    for (let night = 0; night < 3; night++) {
      await js(`(() => { const c = canopy.scene.landscape.camp; canopy.scene.player.teleport(c.x + 1.5, c.z + 2.5); })()`);
      const day = await js(`canopy.scene.day`);
      await cdp.press('KeyY');
      await waitFor(() => js(`canopy.scene.day >= ${day + 5} && !document.querySelector('.fade').classList.contains('on')`), 20000, 'the nights').catch(() => false);
      await sleep(1500);
      await stand();
      await sleep(1500);
      await cdp.press('KeyE');
      await sleep(1500);
      // Name every picture, as the album asks.
      await js(`(() => { const t = canopy.hud.trailcam; for (const p of t.book.album) if (!p.named && p.frame.species) t.answer(p, p.frame.species); })()`);
      if (await js(`canopy.hud.logbook.isOpen`)) await cdp.press('KeyH');
      await js(`canopy.hud.hidePause()`);
      if (await js(`canopy.hud.expedition.logbook.isFound('${task.ids[0]}')`)) break;
    }
    await stand();
    await sleep(1200);
    await cdp.press('KeyH');
    await sleep(700);
    if (await js(`canopy.hud.logbook.isOpen`)) await cdp.press('KeyH');
    await js(`canopy.hud.hidePause()`);
    return true;
  };

  /** Does one measurement of a site survey with the tool it asks for, as the line in the margin tells the player to. */
  const measure = async (c, task, light) => {
    const state = () => js(`(() => { const s = canopy.hud.expedition.survey('${c.id}').find((s) => s.task.id === '${task.id}'); return { done: s.done, count: s.count }; })()`);
    if ((await state()).done) return true;
    const centre = (await place(task.at ?? c.place)) ?? (await place('reach'));
    if (task.tool && task.act !== 'camera' && !(await take(task.tool))) return false;
    if (task.tool === 'binoculars') await glassesDown();
    const ids = JSON.stringify(task.ids ?? []);
    const note = [];
    if (task.act === 'camera') {
      await watchByNight(task, centre);
    } else if (['look', 'ruler', 'height'].includes(task.act)) {
      for (const id of task.ids) {
        const spots = EVIDENCE.has(id) ? await js(`play.piece('${id}', '${task.at ?? c.place}').map((e) => ({ x: e.plan.x, z: e.plan.z }))`) : [{ x: centre.x, z: centre.z, living: true }];
        for (const spot of spots.slice(0, 5)) {
          const before = await state();
          if (before.done) return true;
          let at = spot;
          if (spot.living) {
            const met = await js(`play.survey(['${id}'], ${centre.x}, ${centre.z}, ${Math.min(centre.radius, 40)})`);
            if (!met.found[id]) continue;
            at = met.found[id];
          }
          const back = task.far ? task.far + 5 : task.act === 'height' ? 11 : task.act === 'ruler' ? 2.6 : spot.living ? 1.3 : Math.min(3.4, task.near ?? 9);
          for (let side = 0; side < 6; side++) {
            const a = side * 1.05;
            await js(`canopy.scene.player.crouching = ${!!spot.living}; canopy.scene.player.teleport(${at.x} + Math.cos(${a}) * ${back + (id === 'glacial_erratic' ? 3 : 0)}, ${at.z} + Math.sin(${a}) * ${back + (id === 'glacial_erratic' ? 3 : 0)})`);
            await js(spot.living ? `play.aim = () => (${JSON.stringify({ x: at.x, y: at.y, z: at.z })})` : `play.aim = () => canopy.scene.evidence.observables(${at.x}, ${at.z}, 3).find((o) => o.id === '${id}')`);
            await waitFor(() => js(`canopy.hud.subject()?.id === '${id}'`), 3000, 'aim').catch(() => false);
            if (task.means === 'glasses') {
              await cdp.press('KeyG');
              await waitFor(() => js(`canopy.scene.binoculars.raised`), 20000, 'the glasses').catch(() => false);
            }
            if (task.act === 'look') {
              await cdp.keyDown('KeyV');
              await waitFor(async () => (await state()).count > before.count, 9000, 'a look').catch(() => false);
              await cdp.keyUp('KeyV');
            } else {
              await cdp.press('KeyE');
              await sleep(500);
            }
            if (task.means === 'glasses') await glassesDown();
            if ((await state()).count > before.count) break;
          }
          await js(`play.aim = null; canopy.scene.player.crouching = false`);
        }
      }
    } else if (task.act === 'bearing') {
      await js(`(() => { const s = canopy.scene, q = s.evidence.pieces.find((q) => q.plan.place === '${task.at ?? c.place}' && ['aligned_deadfalls', 'flag_trees'].includes(q.plan.id)).plan; play.aim = null; s.player.teleport(q.x + 3, q.z + 3, (-${task.aim} * Math.PI) / 180, -0.1); })()`);
      await cdp.press('KeyN');
      await waitFor(() => js(`canopy.scene.compass.raised === 1 && canopy.scene.compass.steady`), 60000, 'the needle').catch(() => false);
      await cdp.press('KeyE');
      await waitFor(async () => (await state()).done, 40000, 'the bearing').catch(() => false);
      await shoot(`${c.tag}-bearing`);
      await cdp.press('KeyN');
    } else if (task.act === 'listen' && task.apart) {
      // Four corners of the place, looking round in each.
      for (let k = 0; k < 9 && !(await state()).done; k++) {
        const a = k * 1.9;
        await js(`(() => { const s = canopy.scene, x = ${centre.x} + Math.cos(${a}) * ${centre.radius * 0.72}, z = ${centre.z} + Math.sin(${a}) * ${centre.radius * 0.72}; if (s.terrain.land.waterAt(x, z) !== null) return; play.aim = null; s.player.teleport(x, z); s.player.lookAt(${centre.x}, s.terrain.heightAt(x, z) + 1.2, ${centre.z}); })()`);
        const had = (await state()).count;
        await waitFor(async () => (await state()).count > had, 45000, 'a look round').catch(() => false);
      }
    } else if (task.act === 'listen') {
      await js(`(() => { const s = canopy.scene; s.setTimeOfDay('night'); play.aim = null; s.player.teleport(${centre.x} + Math.min(24, ${centre.radius} * 0.9), ${centre.z} + 8); })()`);
      await waitFor(async () => (await state()).done, 150000, 'the evening').catch(() => false);
      await js(`canopy.scene.setTimeOfDay('${light}')`);
    } else {
      // The ground, the water or a trunk: walk about until the tool has something to work on.
      if (task.act === 'riffle') await js(`canopy.hud.toolbar.choose('cobble:')`);
      if (task.act === 'plant') await js(`canopy.hud.toolbar.choose('seed:${task.ids[0]}')`);
      for (let i = 0; i < 44 && !(await state()).done; i++) {
        const ready = await js(`(() => { const s = canopy.scene, land = s.terrain.land, act = '${task.act}', i = ${i}, r = Math.sqrt((i + 0.5) / 44) * (${centre.radius} + ${task.margin ?? 0}), x = ${centre.x} + Math.cos(i * 2.4) * r, z = ${centre.z} + Math.sin(i * 2.4) * r; play.aim = null;
          if (act === 'bore' || act === 'girth') { const q = s.landscape.trees.near(x, z, 14).filter((q) => q.dbhCm > 18)[0]; if (!q) return false; s.player.teleport(q.x + 1.6, q.z); s.player.lookAt(q.x, q.y + 1.6, q.z); }
          else if (act === 'riffle' || act === 'plant' || (act === 'net' && '${task.at ?? c.place}' === 'reach')) { const t = canopy.sim.streamPath[3 + i % 12], [cx, cz] = s.water.nearestChannelPoint((t.x + 0.5) * 12 - 96, (t.z + 0.5) * 12 - 96), side = i % 2 ? 1 : -1, off = act === 'plant' ? 4.4 : 0.2; s.player.teleport(cx + side * (act === 'plant' ? 7 : 3.6), cz); const ax = cx + side * off; s.player.lookAt(ax, act === 'plant' ? land.height(ax, cz) : s.terrain.waterLevelAt(cz), cz); }
          else if (act === 'net') { let ok = false, px = 0, pz = 0; for (let k = 0; k < 260 && !ok; k++) { const b = k * 2.4 + i, d = Math.sqrt(k / 260) * ${centre.radius}; px = ${centre.x} + Math.cos(b) * d; pz = ${centre.z} + Math.sin(b) * d; ok = land.waterAt(px, pz) !== null && land.waterAt(px + 2.4, pz) === null; } if (!ok) return false; s.player.teleport(px + 2.4, pz); s.player.lookAt(px, land.waterAt(px, pz), pz); }
          else { if (land.waterAt(x, z) !== null) return false; const h = ${JSON.stringify(task.habitats ?? null)}; if (h && !h.includes(land.habitatAt(x, z))) return false; s.player.teleport(x, z); s.player.lookAt(x - 1.6, land.height(x - 1.6, z), z); }
          return true; })()`);
        if (!ready) continue;
        // On a slow machine the look has to catch up with the feet before the tool finds anything.
        await js(`new Promise((done) => { let n = 6; const next = () => (n-- ? requestAnimationFrame(next) : done()); next(); })`);
        await sleep(450);
        await cdp.press('KeyE');
        await sleep(500);
        if (await js(`canopy.hud.core.isOpen`)) await cdp.press('Escape');
        await js(`canopy.hud.closeMicroscope(); canopy.hud.hidePause()`);
        note.push(i);
      }
    }
    return (await state()).done;
  };

  /**
   * Bores trees as somebody would who has read the line in the margin: first an ordinary one, to see what that is good
   * for, then ones that show from outside that something happened to them, until one gives the date.
   */
  const core = async (c, centre, row) => {
    const show = { tumbled_slope: `t.lean !== null && !t.sprout && t.dbhCm > 24`, many_trunks: `t.sprout`, ridge_fire: `t.scar != null`, broken_tops: `t.brokenTop` }[c.id];
    const trees = await js(`(() => { const s = canopy.scene; const all = s.landscape.trees.near(${centre.x}, ${centre.z}, ${centre.radius}).filter((t) => t.dbhCm >= 16 && !s.trails?.network?.blocks?.(t.x, t.z, 0)); const shown = all.filter((t) => ${show}); const spot = (t) => ({ x: t.x, y: t.y, z: t.z }); const plain = all.find((t) => !(${show}) && !t.releases.length && t.lean === null); return { all: all.length, shown: shown.length, plain: plain && spot(plain), picks: shown.filter((_, i) => i % Math.max(1, Math.floor(shown.length / 7)) === 0).slice(0, 7).map(spot) }; })()`);
    row.core = `${trees.shown} of ${trees.all} trees show something from outside`;
    row.cored = [];
    const bore = async (t, name) => {
      await js(`canopy.scene.player.teleport(${t.x + 4}, ${t.z + 1})`);
      await walkTo(t.x, t.z, 1.5, 9);
      await js(`play.aim = () => ({ x: ${t.x}, y: ${t.y + 1.5}, z: ${t.z} })`);
      await take('borer');
      await sleep(500);
      const signs = await js(`document.querySelector('.prompt .signs')?.textContent.trim() ?? ''`);
      if (name) await shoot(`${row.tag}-${name}-tree`);
      await cdp.press('KeyE');
      await sleep(700);
      if (!(await js(`canopy.hud.core.isOpen`))) return false;
      const said = await js(`document.querySelector('.core-said')?.textContent ?? ''`);
      // Mark whatever the wood shows, nearest the bark first.
      const years = await js(`canopy.hud.core.view.core.events.filter((e) => e.kind !== 'suppression').map((e) => e.year).reverse()`);
      let answer = '';
      for (const y of years) {
        await js(`canopy.hud.core.view.mark(${y})`);
        await sleep(200);
        answer = await js(`document.querySelector('.lb-core-note').textContent + ' / ' + (document.querySelector('.core-said')?.textContent ?? '')`);
        if (await js(`canopy.hud.expedition.cases.progress('${c.id}').coreRead`)) break;
      }
      if (name) await shoot(`${row.tag}-${name}-core`);
      await cdp.press('Escape');
      await js(`play.aim = null; canopy.hud.hidePause()`);
      row.cored.push({ signs, said, answer });
      return js(`canopy.hud.expedition.cases.progress('${c.id}').coreRead`);
    };
    if (trees.plain) {
      await bore(trees.plain, 'plain');
      check('an ordinary tree still has something to say', /Too young|Old enough|stump/.test(row.cored[0]?.said ?? '') || /pinned/.test(row.cored[0]?.answer ?? ''), row.cored[0]?.said);
    }
    for (const [i, t] of trees.picks.entries()) {
      if (await js(`canopy.hud.expedition.cases.progress('${c.id}').coreRead`)) break;
      await bore(t, i ? '' : 'chosen');
    }
    row.core += `; dated by core ${row.cored.length} (${row.cored.at(-1)?.signs}) ${row.cored.at(-1)?.answer}`;
    return js(`canopy.hud.expedition.cases.progress('${c.id}').coreRead`);
  };

  // ------------------------------------------------------------------ questions argued in a way of their own

  const openCase = async (c) => {
    await js(`play.aim = null`);
    if (!(await js(`canopy.hud.logbook.isOpen`))) await cdp.press('Tab');
    await sleep(500);
    await clickOn('tab', 'mysteries');
    await sleep(150);
    let shown = await clickOn('case', c.id);
    for (let i = 0; !shown && i < 2 && (await clickOn('turn', '1')); i++) shown = await clickOn('case', c.id);
    await sleep(500);
    return shown;
  };
  const shutBook = async () => {
    if (await js(`canopy.hud.logbook.isOpen`)) await cdp.press('Tab');
    await sleep(300);
    await js(`canopy.hud.hidePause()`);
  };
  /** One click on the page of a question, and what the page answers. */
  const step = async (c, name, ...args) => {
    const clicked = await clickOn(`rs-${name}`, [c.id, ...args].join('|'));
    await sleep(120);
    return clicked ? await js(`document.querySelector('.rs-said')?.textContent ?? ''`) : null;
  };

  /** What the page asks for before anything has been measured. */
  const thinkFirst = async (c, tag) => {
    const s = SHAPES[c.id];
    if (!s || !['predict', 'doubt'].includes(s.shape)) return;
    check('its page opens before anything is known', await openCase(c));
    if (s.shape === 'predict') {
      await step(c, 'idea', 'ordinary');
      check('a forecast that does not follow is argued with', (await step(c, 'expect', 'ordinary', 'direction', 'northwest')) === s.why['ordinary.direction']);
      await shoot(`${tag}-z0-forecast`);
      for (const [idea, x] of Object.entries(s.expects)) {
        await step(c, 'idea', idea);
        for (const [test, option] of Object.entries(x)) await step(c, 'expect', idea, test, option);
      }
      await step(c, 'idea', 'hurricane');
      await shoot(`${tag}-z1-before`);
      check('nothing can be concluded from forecasts alone', !(await js(`!!document.querySelector('[data-act="rs-conclude"]')`)));
    } else {
      for (const x of s.signs.filter((q) => !q.telling).slice(0, 2)) check(`"${x.text}" is no test, and it says why`, (await step(c, 'sign', x.id)) === x.why);
      for (const x of s.signs.filter((q) => q.telling).slice(0, s.need)) await step(c, 'sign', x.id);
      await shoot(`${tag}-z1-doubt`);
    }
    await shutBook();
  };

  /** The argument itself, wrong steps and all. */
  const reason = async (c, tag) => {
    const s = SHAPES[c.id];
    check('the case is in the logbook', await openCase(c));
    const can = () => js(`!!document.querySelector('[data-act="rs-conclude"]')`);
    if (s.shape === 'predict') {
      await step(c, 'idea', 'ordinary');
      await shoot(`${tag}-z2-fallen`);
      check('a rival idea has fallen by its own forecast', await js(`document.querySelectorAll('.rs-ideas .refuted').length > 0`));
      await step(c, 'idea', 'hurricane');
    } else if (s.shape === 'order') {
      const laid = [...s.cards].reverse();
      for (const card of laid) await step(c, 'lay', card.id);
      const said = await step(c, 'check');
      check('an order that cannot be is answered with the reason', s.rules.some((r) => r.why === said), said);
      await shoot(`${tag}-z2-clash`);
      for (let k = 0; k < 40 && !(await can()); k++) {
        const wrong = await js(`(() => { const r = canopy.hud.expedition.reasoning; return r.broken(r.shape('${c.id}')); })()`);
        // Carry the earlier of the two up past the later.
        if (wrong) for (let j = 0; j < s.cards.length && (await js(`(() => { const l = canopy.hud.expedition.reasoning.thought('${c.id}').line; return l.indexOf('${wrong.first}') > l.indexOf('${wrong.then}'); })()`)); j++) await step(c, 'up', wrong.first);
        else await step(c, 'check');
      }
    } else if (s.shape === 'revise') {
      await shoot(`${tag}-z0-first`);
      await step(c, 'first', s.tempting);
      check('a find that settles nothing is said to settle nothing', (await step(c, 'answer', 'coppiced_trunks')) === s.answers[`${s.tempting}.coppiced_trunks`]);
      await step(c, 'answer', 'fire_scar');
      await shoot(`${tag}-z2-pressed`);
      await step(c, 'answer', 'charcoal_soil');
      await step(c, 'now', c.hypotheses.find((h) => h.correct).id);
    } else if (s.shape === 'doubt') {
      const over = s.sayings.find((x) => !x.sound);
      check('claiming too much is refused', (await step(c, 'say', over.id)) === over.why && !(await can()));
      await step(c, 'say', s.sayings.find((x) => x.sound).id);
    } else if (s.shape === 'wait') {
      const bearing = `survey:${c.id}.bearing`;
      await step(c, 'hold', 'sun');
      check('what the two ideas share does not part them', (await step(c, 'strike', 'sun', bearing)) === s.spared.sun);
      for (const id of ['air', 'cut']) {
        await step(c, 'hold', id);
        await step(c, 'strike', id, bearing);
      }
      const poor = s.plans.find((p) => !p.good);
      check('a test that cannot fail is refused', (await step(c, 'plan', poor.id)) === poor.why);
      await step(c, 'plan', s.plans.find((p) => p.good).id);
      await shoot(`${tag}-z2-two-left`);
      check('it waits for the season', !(await can()));
      await shutBook();
      await restUntil('winter');
      const centre = await place(c.place);
      await js(`(() => { const s = canopy.scene, q = s.evidence.pieces.find((q) => q.plan.id === 'flag_trees').plan; s.weather.force('wind'); s.setTimeOfDay('noon'); s.player.teleport(q.x + 3, q.z + 3); play.aim = () => ({ x: q.x, y: play.ground(q.x, q.z) + 1, z: q.z }); })()`);
      await waitFor(() => js(`canopy.hud.expedition.survey('${c.id}').find((q) => q.task.id === '${s.task}').done`), 90000, 'the winter wind').catch(() => false);
      await shoot(`${tag}-winter`);
      await js(`canopy.scene.weather.force(null)`);
      check('what was waited for can be met in winter', await js(`canopy.hud.expedition.survey('${c.id}').find((q) => q.task.id === '${s.task}').done`), centre.name);
      await openCase(c);
    } else {
      const m = s.marks[0];
      check('the wrong page is turned down with a reason', (await step(c, 'link', m.id, 'ridge_fire')) === s.not.ridge_fire);
      await shoot(`${tag}-z2-joining`);
      for (const q of s.marks) await step(c, 'link', q.id, q.from);
    }
    await shoot(`${tag}-z2-whole`);
    check('the argument holds together', await can());
    await clickOn('rs-conclude', c.id);
    await sleep(700);
  };

  /** By day a salamander lies up under rotten wood. Rolls the limbs round the pool one after another. */
  const underLimbs = async (id, shot, note) => {
    const light = await js(`canopy.scene.hour`);
    await js(`canopy.scene.setTimeOfDay('noon')`);
    const n = await js(`canopy.scene.fallenWood.limbs.length`);
    let ok = false;
    let rolled = 0;
    for (let k = 0; k < n && !ok; k++) {
      const l = `canopy.scene.fallenWood.limbs[${k}]`;
      await js(`(() => { const s = canopy.scene, l = ${l}; s.player.crouching = true; s.player.teleport(l.x + 1.1, l.z + 0.7); play.aim = () => ({ x: l.x, y: l.y + 0.05, z: l.z }); })()`);
      await sleep(1200);
      if (!k) await shoot(`${shot}-limb`);
      await cdp.keyDown('KeyV');
      if (await waitFor(() => js(`${l}.open === 1`), 15000, 'a limb to roll').catch(() => false)) rolled++;
      if (await js(`canopy.scene.fallenWood.host === ${l}`)) {
        await sleep(600);
        await shoot(`${shot}-under`);
        await cdp.keyUp('KeyV');
        await sleep(300);
        ok = await study(id, 40000);
        if (!ok) note.push(`somebody at home, but "${await js(`document.querySelector('.look-label').textContent.trim()`)}"`);
      }
      await cdp.keyUp('KeyV');
      await sleep(300);
    }
    await js(`play.aim = null; canopy.scene.player.crouching = false; canopy.scene.setTimeOfDay(${light} > 19 || ${light} < 5 ? 'night' : 'noon')`);
    check('rotten limbs by the pool can be rolled aside by day', rolled > 0, ok ? `one was at home under limb ${rolled}` : `${rolled} rolled; ${note.join('; ') || 'nobody at home'}`);
    note.push(ok ? `under a limb, the ${rolled}${['st', 'nd', 'rd'][rolled - 1] ?? 'th'} rolled` : 'nobody under the limbs');
    return ok;
  };

  /** Argues a question in the ordinary way: a wrong idea first, for the answer it gets, and then the right one. */
  const chooseOfFour = async (c, tag) => {
    const right = c.hypotheses.find((h) => h.correct);
    // The wrong idea a player would be likeliest to hold: one the clues in hand can answer.
    const wrong = c.hypotheses.find((h) => !h.correct);
    check('the case is in the logbook', await openCase(c));
    await sleep(200);
    await shoot(`${tag}-z1-case`);
    await clickOn('idea', wrong.id);
    const pins = await js(`[...document.querySelectorAll('.lb-clue[data-act="pin"]')].map((b) => b.dataset.arg)`);
    for (const id of pins) {
      await clickOn('pin', id);
      await sleep(60);
    }
    await clickOn('argue');
    await sleep(400);
    await shoot(`${tag}-z2-wrong`);
    const refuted = await js(`({ solved: !!canopy.hud.expedition.cases.state('${c.id}').solved, refuted: canopy.hud.expedition.cases.state('${c.id}').refuted.includes('${wrong.id}'), text: document.querySelector('.lb-verdict')?.textContent.trim().replace(/\\s+/g, ' ') })`);
    check('a wrong idea is answered with a reason', !refuted.solved && refuted.refuted && refuted.text?.includes(wrong.feedback.slice(0, 40)));
    await clickOn('idea', right.id);
    await sleep(100);
    await clickOn('argue');
    await sleep(700);
  };

  /** Writes a case off as solved, so the ones after it open as they should. */
  const settle = (c) => js(`(() => { const e = canopy.hud.expedition; for (const k of ${JSON.stringify(c.clues)}) for (const kind of ['evidence', 'flora', 'fauna']) if (e.logbook.entry(k, kind)) { const q = canopy.scene.terrain.land.places.find((q) => q.id === '${c.place}') ?? { x: 0, z: 0 }; e.observe({ kind, id: k, day: canopy.scene.day, season: canopy.scene.season, hour: 12, habitat: 'hardwood', elevationM: 400, x: q.x, z: q.z }); } for (const { task } of e.survey('${c.id}')) if (task.act === 'core') e.readCore('${c.id}'); else if (task.act) for (let i = 0; i < (task.n ?? 1); i++) { const q = canopy.scene.terrain.land.places.find((q) => q.id === (task.at ?? '${c.place}')) ?? { x: 0, z: 0 }; const at = { day: canopy.scene.day, season: 'spring', hour: 21, habitat: task.habitats?.[0] ?? 'hardwood', elevationM: 400, x: q.x + i * 6, z: q.z }; if (task.act === 'camera') e.observe({ ...at, kind: 'fauna', id: task.ids[0], means: 'camera', state: 'walking' }); else if (task.act === 'listen') { play.think('${c.id}'); for (let j = 0; j < (task.n ?? 1); j++) for (let k = 0; k < 30; k++) e.pass(1, { ...at, season: task.seasons?.[0] ?? 'spring', x: q.x + j * (task.apart ?? 0) }); } else e.measure({ ...at, act: task.act, value: task.aim ?? task.min ?? (['falls', 'ravine'].includes(task.at ?? '${c.place}') ? 6 : 9), id: task.ids?.[i % task.ids.length], distanceM: task.far ?? 2, means: task.means }); } for (const k of ${JSON.stringify(c.clues)}) for (const kind of ['evidence', 'flora', 'fauna']) if (e.logbook.entry(k, kind)) { const q = canopy.scene.terrain.land.places.find((q) => q.id === '${c.place}') ?? { x: 0, z: 0 }; e.observe({ kind, id: k, day: canopy.scene.day, season: canopy.scene.season, hour: 12, habitat: 'hardwood', elevationM: 400, x: q.x, z: q.z }); } e.solve('${c.id}', '${c.hypotheses.find((h) => h.correct).id}', ${JSON.stringify(c.clues)}); return !!e.cases.state('${c.id}').solved; })()`);

  let n = 0;
  const tried = new Set();
  for (;;) {
    // Whatever the game offers next, in its own order.
    const next = await js(`canopy.hud.expedition.openCases.filter((q) => !canopy.hud.expedition.cases.state(q.id).solved).map((q) => q.id)`);
    const c = CASES.find((q) => q.id === next.find((id) => !tried.has(id)));
    if (!c) break;
    tried.add(c.id);
    n++;
    const tag = `${String(n).padStart(2, '0')}-${c.id}`;
    const row = { n, id: c.id, tag, place: c.place, clues: {} };
    if (only.length && !only.includes(c.id)) {
      await settle(c);
      continue;
    }
    console.log(`\n${n}. ${c.title}`);
    const want = when(c, await js(`canopy.scene.season`));
    await restUntil(want.season, want.day);
    await js(`canopy.scene.setTimeOfDay('${want.light}')`);
    // Nobody finds a salamander in the dark without a light.
    for (let i = 0; i < 3 && (await js(`canopy.scene.flashlight.mode`)) !== (want.light === 'night' ? 'white' : 'off'); i++) await cdp.press('KeyL');
    row.when = `${want.season} ${await js(`(canopy.scene.day % 15) + 1`)}, ${want.light}`;

    const centre = await place(c.place);
    await js(`play.at = ${centre ? `'${c.place}'` : 'null'}`);
    if (centre) {
      // Arrive from the brook, the side a newcomer comes from.
      const back = Math.atan2(-centre.z * 0.4, -centre.x);
      const edge = centre.radius + 9;
      row.hint = HINTS[c.place];
      let arrived = false;
      let left = 0;
      // Try the straight way in, then go round, as anyone would on meeting a cliff.
      for (const turn of [0, 0.9, -0.9, 1.8, -1.8]) {
        await js(`canopy.scene.player.teleport(${centre.x + Math.cos(back + turn) * edge}, ${centre.z + Math.sin(back + turn) * edge}); play.aim = () => ({ x: ${centre.x}, y: play.ground(${centre.x}, ${centre.z}) + 2, z: ${centre.z} })`);
        await sleep(1200);
        if (!turn) await shoot(`${tag}-arrive`);
        await cdp.keyDown('ShiftLeft');
        left = await walkTo(centre.x, centre.z, centre.radius - 4, 25);
        await cdp.keyUp('ShiftLeft');
        arrived = await waitFor(() => js(`canopy.hud.expedition.visited.has('${c.place}')`), 6000, 'arrival').catch(() => false);
        if (arrived) {
          row.approach = turn ? 'the straight way in is blocked; came round' : 'straight in';
          break;
        }
      }
      check(`walking in from the edge reaches ${centre.name}`, !!arrived, row.approach ?? `${left.toFixed(0)} m from the middle`);
      await sleep(1500);
      row.lead = await js(`document.querySelector('.lead-question').textContent.trim().replace(/\\s+/g, ' ').slice(0, 200)`);
    }

    await thinkFirst(c, tag);
    const plants = c.clues.filter((k) => FLORA.has(k) && k !== 'black_spruce');
    const survey = plants.length && centre ? await js(`play.survey(${JSON.stringify(plants)}, ${centre.x}, ${centre.z}, ${Math.min(centre.radius, 72)})`) : { found: {}, count: {} };
    for (const id of c.clues) {
      const note = [];
      const shot = `${tag}-${id}`;
      let ok = await js(`canopy.hud.expedition.logbook.isFound('${id}'${centre ? `, '${c.place}'` : ''})`);
      let from = null;
      if (ok && !centre) note.push('found on the way');
      else if (EVIDENCE.has(id)) {
        const spots = await js(`play.piece('${id}', '${c.place}').map((e) => ({ x: e.plan.x, z: e.plan.z }))`);
        if (spots.length) {
          from = Math.round(Math.min(...spots.map((e) => Math.hypot(e.x - centre.x, e.z - centre.z))));
          await js(`canopy.scene.player.teleport(${spots[0].x + 12}, ${spots[0].z + 6})`);
          await waitFor(() => js(`!!play.piece('${id}', '${c.place}')[0].focus`), 60000, `${id} to be built`);
          const focus = await js(`(() => { const f = play.piece('${id}', '${c.place}')[0].focus; return { x: f.x, y: f.y, z: f.z, radius: f.radius }; })()`);
          await js(`canopy.scene.player.teleport(${centre.x}, ${centre.z})`);
          ok = await approach(id, focus, shot, note);
          note.push(`${spots.length} here`);
        }
      } else if (FAUNA.has(id)) {
        if (!LUCK.has(id)) {
          await js(`(() => { const a = 0.6, r = ${centre.radius} * 0.62; canopy.scene.player.teleport(${centre.x} + Math.cos(a) * r, ${centre.z} + Math.sin(a) * r); })()`);
          if (id === 'spotted_salamander') ok = await underLimbs(id, shot, note);
          ok ||= await wait(id, centre, shot, note, 150);
        } else note.push('left to luck');
      } else if (AQUATIC.has(id)) ok = await net(id, shot, note);
      else {
        let spot = survey.found[id];
        if (!FLORA.has(id) || id === 'black_spruce') {
          const trees = await js(`play.tree('${id}', ${centre.x}, ${centre.z}, ${centre.radius})`);
          if (trees[0]) spot = { ...trees[0], from: Math.round(trees[0].n) };
          note.push(`${trees.length} trees`);
        } else note.push(`${survey.count[id] ?? 0} plants, met after ${spot?.walked ?? '-'} m of looking`);
        // Lichens may grow on a piece of evidence instead of the forest floor. Take the side facing the way in.
        if (!spot) {
          spot = await js(`(() => { const s = canopy.scene, o = s.evidence.observables(${centre.x}, ${centre.z}, ${centre.radius}).filter((o) => o.id === '${id}').sort((a, b) => (b.facing?.x ?? 0) - (a.facing?.x ?? 0))[0]; return o ? { x: o.x, y: o.y, z: o.z, radius: o.radius, facing: o.facing, from: Math.round(Math.hypot(o.x - ${centre.x}, o.z - ${centre.z})) } : null; })()`);
          if (spot?.facing) await js(`canopy.scene.player.teleport(${spot.x + spot.facing.x * 12}, ${spot.z + spot.facing.z * 12})`);
        }
        if (spot) {
          from = spot.from;
          ok = await approach(id, spot, shot, note);
        }
      }
      row.clues[id] = { ok: !!ok, from, note: note.join('; ') };
      // Animals keep their own hours; what matters is that enough of them turn up to argue from.
      if (FAUNA.has(id) && !ok) console.log(`  – ${id} did not turn up`);
      else check(`${id} can be found and recorded`, !!ok && (from === null || from <= centre.radius), `${from === null ? '' : `${from} m from the middle; `}${note.join('; ')}`);
      await js(`play.aim = null`);
    }

    if (c.core && centre) {
      if (await js(`canopy.hud.expedition.tools.has('borer')`)) check('a real tree here holds the date', await core(c, centre, row), row.core);
    }

    // The site survey, with whatever tools have been earned by now.
    row.survey = {};
    for (const task of c.survey ?? []) {
      if (!task.act || task.act === 'core' || task.seasons?.[0] === 'winter') continue;
      if (task.tool && !(await js(`canopy.hud.expedition.tools.has('${task.tool}')`))) {
        row.survey[task.id] = `no ${task.tool} yet`;
        continue;
      }
      let done = await measure({ ...c, tag }, task, want.light);
      if (!done && (await js(`canopy.hud.expedition.survey('${c.id}').find((s) => s.task.id === '${task.id}').stale`))) {
        // The first of the pair was read long ago, on the way to something else. The book says to take it again.
        const said = await js(`canopy.hud.notes?.nextTask?.('${c.id}') ?? ''`);
        const other = c.survey.find((t) => t.id === task.with);
        done = await measure({ ...c, tag }, { ...task, at: other.at, text: other.text }, want.light);
        row.survey.again = said;
      }
      await glassesDown();
      const finding = await js(`canopy.hud.expedition.survey('${c.id}').find((s) => s.task.id === '${task.id}').finding`);
      row.survey[task.id] = done ? (finding ?? 'done') : 'NOT DONE';
      // A photograph of a shy animal is a matter of nights, not of skill.
      if (task.id === 'reach' && task.act === 'camera') continue;
      check(`the survey can be done: ${task.text}`, done, finding ?? '');
    }

    const own = SHAPES[c.id];
    if (own?.shape !== 'wait') check('there is enough here to argue from', (await js(`canopy.hud.expedition.cases.progress('${c.id}').status`)) === 'ready');
    const before = await js(`({ tools: canopy.hud.expedition.tools.size, revealed: [...canopy.hud.expedition.revealed] })`);
    await (own ? reason(c, tag) : chooseOfFour(c, tag));
    await shoot(`${tag}-z3-solved`);
    row.verdict = await js(`document.querySelector('.lb-verdict')?.textContent.trim().replace(/\\s+/g, ' ').slice(0, 160)`);
    check('the right idea is accepted', await js(`!!canopy.hud.expedition.cases.state('${c.id}').solved`), row.verdict);
    const after = await js(`({ tools: canopy.hud.expedition.tools.size, revealed: [...canopy.hud.expedition.revealed] })`);
    row.reveals = after.revealed.filter((q) => !before.revealed.includes(q));
    if (c.reward.tool) check(`it earns the ${c.reward.tool}`, after.tools === before.tools + 1);
    check('its places are on the map', (c.reward.reveals ?? []).every((q) => after.revealed.includes(q)), row.reveals.join(', ') || 'nothing new');
    check("Maren's page can be read", await js(`(document.querySelector('.lb-letter')?.textContent ?? '').includes(${JSON.stringify((c.reward.page ?? '').split(' - ')[0].slice(0, 30))})`));
    await cdp.press('Tab');
    await sleep(300);
    await js(`canopy.hud.hidePause()`);
    row.next = await js(`(() => { const e = canopy.hud.expedition, q = canopy.scene.player.position, l = e.leadCase(q.x, q.z); return l ? l.id : null; })()`);
    row.notices = await js(`play.notices.splice(0)`);
    row.ok = !!(await js(`canopy.hud.expedition.cases.state('${c.id}').solved`));
    // Do not let one stubborn case hide the rest.
    if (!row.ok) await settle(c);
    report.push(row);
    writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  }

  // The first question is answered before the borer is earned. Go back with it, as its margin says.
  const slope = CASES.find((q) => q.id === 'tumbled_slope');
  if (!only.length || only.includes(slope.id)) {
    console.log(`\n${slope.title} (again, with a borer)`);
    await js(`canopy.scene.setTimeOfDay('noon')`);
    const row = report.find((r) => r.id === slope.id) ?? { tag: 'slope' };
    check('a tree on the slope remembers 1938', await core(slope, await place(slope.place), row), row.core);
    writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  }

  const shut = CASES.filter((q) => !tried.has(q.id)).map((q) => q.id);
  check('every case is offered in the end', shut.length === 0, shut.join(', '));
  check('no console errors or exceptions', errors.length === 0, errors.slice(0, 3).join(' | '));
  const failed = checks.filter((q) => !q.ok);
  console.log(failed.length ? `\n${failed.length} of ${checks.length} checks failed:\n${failed.map((q) => `  ${q.name} — ${q.detail}`).join('\n')}` : `\nAll ${checks.length} checks passed.`);
  cdp.ws.close();
  return failed.length;
}

main()
  .catch((err) => {
    console.error(err);
    return 1;
  })
  .then((failed) => {
    cleanup();
    process.exit(failed ? 1 : 0);
  });
