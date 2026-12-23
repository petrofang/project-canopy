// Photographs the whole of identifying an animal: an easy one, a hard one, a mistake put right, and one known only by
// ear. Usage: node tests/identify.mjs <output dir> [--size=1280x720] (needs a build). Fails if the flow does not work.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2] ?? 'dist/identify-shots';
const [width, height] = (process.argv.find((a) => a.startsWith('--size='))?.split('=')[1] ?? '1280x720').split('x').map(Number);
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name, ok, more = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${more ? `  ${more}` : ''}`);
};

async function main() {
  const { cdp, errors } = await launch();
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 120000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`(() => {
    canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden');
    const s = canopy.scene;
    s.setTimeOfDay('noon');
    // Headless pages cannot lock the pointer.
    Object.defineProperty(s, 'pointerLocked', { get: () => true });
    // Know each animal by its key, which stays its own; the wildlife reports whoever it is standing in for.
    const plain = s.fauna.observables.bind(s.fauna);
    s.fauna.observables = () => plain().map((o) => {
      const a = s.fauna.brain.animals.find((x) => x.record.id === o.id && Math.hypot(x.x - o.x, x.z - o.z) < 0.01);
      return a ? { ...o, individual: a.key } : o;
    });
    // Plants and signs would answer the look in place of the animal wherever the forest happens to grow thick; this is about the animals.
    window.plants = s.understory.observables.bind(s.understory);
    s.understory.observables = () => []; s.evidence.observables = () => [];
    window.follow = (id, off = 0) => {
      clearInterval(window.following);
      window.following = setInterval(() => {
        const o = s.fauna.observables().find((x) => x.id === id && x.individual === window.star);
        if (!o) return;
        window.seen = { state: o.state, d: Math.hypot(o.x - s.player.position.x, o.z - s.player.position.z) };
        s.player.lookAt(o.x, o.y, o.z);
        s.player.yaw += off;
      }, 40);
    };
    // Keeps an animal where it is, facing as told, as if it were at ease.
    window.pose = (state, pose, turn) => {
      const a = s.fauna.brain.animals.find((x) => x.key === window.star);
      const p = s.player.position;
      a.task = { kind: 'stay', pose, state }; a.timer = 1e6; a.calm = 1; a.alarm = Infinity; a.traits = { ...a.traits, wary: 0 };
      if (turn !== undefined) a.heading = Math.atan2(p.x - a.x, p.z - a.z) + turn;
    };
  })()`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  const shot = async (name) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
  };
  const page = () => cdp.eval(`(document.querySelector('.idn:not(.hidden)')?.innerText ?? '').replace(/\\n+/g, ' | ')`);
  const day = (n) => cdp.eval(`canopy.sim.day = ${n}; canopy.scene.syncFromSim()`);
  const look = (on) => cdp.eval(`canopy.hud.look(${on})`);
  const glasses = async (up) => {
    await cdp.eval(`canopy.hud.glasses.raise(${up})`);
    await waitFor(() => cdp.eval(`canopy.scene.binoculars.raised === ${up}`), 30000, 'the glasses');
    await sleep(900);
  };
  const key = async (n) => {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: String(n), code: `Digit${n}`, windowsVirtualKeyCode: 48 + n });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: String(n), code: `Digit${n}`, windowsVirtualKeyCode: 48 + n });
  };
  const option = (name) => cdp.eval(`Number([...document.querySelectorAll('.idn-choices button')].find((b) => b.querySelector('b').textContent === ${JSON.stringify(name)})?.dataset.n ?? 0)`);
  const level = (id) => cdp.eval(`(() => { const b = canopy.hud.expedition.logbook; return b.level(b.entry('fauna:${id}')); })()`);
  const bring = async (id, place, dist) => {
    await cdp.eval(`(() => {
      const s = canopy.scene, p = s.terrain.land.place('${place}');
      canopy.hud.look(false);
      s.player.teleport(p.x + p.radius * 0.5, p.z + 6); s.player.crouching = true;
      const before = new Set(s.fauna.brain.animals.map((a) => a.key));
      s.fauna.force('${id}', p.x + p.radius * 0.5 - 8, p.z);
      const a = s.fauna.brain.animals.find((x) => x.record.id === '${id}' && !before.has(x.key));
      window.star = a.key;
      const g = Math.atan2(p.z + 6 - a.z, p.x + p.radius * 0.5 - a.x);
      s.player.teleport(a.x + Math.cos(g) * ${dist}, a.z + Math.sin(g) * ${dist});
    })()`);
    await sleep(1500);
  };
  const debug = () => cdp.eval(`JSON.stringify({ subject: canopy.hud.subject()?.id, seen: window.seen, label: document.querySelector('.look-label')?.innerText })`);
  // Sets the star down on open ground, where neither trunk nor fern stands between it and the camera.
  const inTheOpen = async (dist) => {
    for (let seed = 0; seed < 8; seed++) {
      await place(dist, seed);
      await cdp.eval(`follow(canopy.scene.fauna.brain.animals.find((x) => x.key === window.star).record.id)`);
      await sleep(1300);
      if (await cdp.eval(`canopy.hud.subject()?.individual === window.star && !/in the way/.test(document.querySelector('.look-label')?.innerText ?? '')`)) return;
    }
  };
  const place = (dist, seed) => cdp.eval(`(() => {
    const s = canopy.scene, a = s.fauna.brain.animals.find((x) => x.key === window.star), T = s.terrain;
    let best = null;
    for (let tries = 0; tries < 240; tries++) {
      const px = a.x + ((tries * 7 + ${seed * 5}) % 31) - 15, pz = a.z + ((tries * 13 + ${seed * 3}) % 29) - 14, g = tries * 0.7 + ${seed};
      const x = px + Math.cos(g) * ${dist}, z = pz + Math.sin(g) * ${dist};
      const off = (o) => { const t = Math.max(0, Math.min(1, ((o.x - px) * (x - px) + (o.z - pz) * (z - pz)) / ${dist * dist})); return Math.hypot(px + (x - px) * t - o.x, pz + (z - pz) * t - o.z); };
      const slope = Math.abs(T.heightAt(x, z) - T.heightAt(px, pz));
      let cost = slope * 3;
      for (const t of s.landscape.trees.near(px, pz, ${dist} + 3)) if (off(t) < 1.1) cost += 20;
      for (const o of plants()) if (off(o) < 0.6) cost += 4;
      if (cost < (best?.cost ?? Infinity) && s.sight.blocked({ x: px, y: T.heightAt(px, pz) + 0.8, z: pz }, { x, y: T.heightAt(x, z) + 0.1, z, radius: 0.1 })) cost += 60;
      if (!best || cost < best.cost) best = { cost, px, pz, x, z };
    }
    a.task = { kind: 'stay', pose: 'perch', state: 'perched' }; a.timer = 1e6; a.calm = 1; a.traits = { ...a.traits, wary: 0 };
    a.support = null; a.tilt = 0; a.x = best.x; a.z = best.z; a.y = T.heightAt(best.x, best.z);
    s.player.teleport(best.px, best.pz);
  })()`);
  const until = (test, label, ms = 40000) => waitFor(() => cdp.eval(test), ms, label).catch(async () => check(label, false, await debug()));

  // 1. Easy: a moose needs no quiz.
  await day(20);
  await bring('moose', 'beaver', 60);
  await cdp.eval(`pose('foraging', 'forage', Math.PI / 2); follow('moose')`);
  await sleep(600);
  await glasses(true);
  await look(true);
  await until(`document.querySelectorAll('.idn-choices button').length > 0`, 'the moose offers a name');
  await sleep(500);
  await shot('1-easy-moose');
  check('a moose has one name to choose, and a way to decline it', (await cdp.eval(`document.querySelectorAll('.idn-choices button').length`)) === 2, await page());
  await key(1);
  await sleep(900);
  await shot('1-easy-moose-inked');
  check('the moose is in the logbook', (await level('moose')) === 'found');
  await look(false);
  await glasses(false);

  // 2. Hard: a brown thrush, side on, then left open, then worked out in the field book.
  // Early spring, before the leaves shade the ground.
  await day(6);
  await bring('hermit_thrush', 'sugarbush', 9);
  await inTheOpen(12);
  await cdp.eval(`pose('perched', 'perch', 0.1); follow('hermit_thrush')`);
  await sleep(500);
  await glasses(true);
  await look(true);
  await until(`document.querySelectorAll('.idn-notes li').length >= 1`, 'a first mark is written down');
  await shot('2-hard-first-mark');
  await until(`document.querySelectorAll('.idn-choices button').length > 2`, 'the thrush has rivals');
  await sleep(700);
  await shot('2-hard-partial');
  console.log('   ', await page());
  await key(await option('Not sure yet'));
  await look(false);
  await sleep(500);
  check('left open, it is not recorded', (await level('hermit_thrush')) === 'unknown');
  await cdp.eval(`clearInterval(window.following); canopy.hud.logbook.open('sightings')`);
  await sleep(700);
  await shot('2-hard-logbook-partial');
  await cdp.eval(`canopy.hud.logbook.close(); canopy.hud.hidePause(); pose('perched', 'perch', 1.9); follow('hermit_thrush')`);
  await sleep(400);
  await look(true);
  await until(`[...document.querySelectorAll('.idn-notes li')].some((l) => /rusty tail/.test(l.textContent))`, 'turned round, it shows its tail');
  await sleep(700);
  await shot('2-hard-second-look');
  await look(false);
  await cdp.eval(`clearInterval(window.following); canopy.hud.logbook.open('sightings')`);
  await sleep(300);
  await cdp.eval(`document.querySelector('.ids-card')?.click()`);
  await sleep(600);
  await shot('2-hard-logbook-compare');
  const spill = await cdp.eval(`[...document.querySelectorAll('.lb-page')].filter((p) => p.scrollHeight > p.clientHeight + 1).map((p) => p.scrollHeight - p.clientHeight)`);
  check('the comparison fits its page', spill.length === 0, spill.join());
  await cdp.eval(`document.querySelector('.ids-name[data-arg="hermit_thrush"]').click()`);
  await sleep(700);
  await shot('2-hard-inked');
  check('named at leisure, it is recorded', (await level('hermit_thrush')) === 'found');
  await cdp.eval(`canopy.hud.logbook.close(); canopy.hud.hidePause()`);

  await glasses(false);

  // 3. A mistake: too quick with a chickadee.
  await day(20);
  await bring('boreal_chickadee', 'bog', 11);
  await inTheOpen(8);
  await cdp.eval(`pose('perched', 'perch', Math.PI); follow('boreal_chickadee')`);
  await sleep(400);
  await look(true);
  await until(`document.querySelectorAll('.idn-notes li').length >= 1`, 'the chickadee gives a first mark');
  await look(false);
  await until(`document.querySelectorAll('.idn-choices button').length > 1`, 'looking away brings the question');
  console.log('   ', await page());
  // By mouse this time: once the glasses are down, the wheel runs down the list and a click decides.
  for (let n = await option('Black-capped Chickadee'); n > 0; n--) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 360, deltaX: 0, deltaY: 100 });
  await sleep(300);
  await shot('3-mistake-choosing');
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', clickCount: 1 });
  await sleep(500);
  await shot('3-mistake-pencilled');
  check('a wrong name waits in pencil', (await level('black_capped_chickadee')) === 'unknown' && (await cdp.eval(`canopy.hud.expedition.sightings.get('boreal_chickadee').guess`)) === 'black_capped_chickadee');
  await cdp.eval(`(() => { const s = canopy.scene, a = s.fauna.brain.animals.find((x) => x.key === star), p = s.player.position; s.player.teleport(a.x + (p.x - a.x) * 0.8, a.z + (p.z - a.z) * 0.8); pose('perched', 'perch', 0.9); })()`);
  await glasses(true);
  await look(true);
  await until(`!!document.querySelector('.idn-margin')`, 'the notes argue back');
  await sleep(600);
  await shot('3-mistake-questioned');
  console.log('   ', await page());
  await look(false);
  await cdp.eval(`clearInterval(window.following); canopy.hud.logbook.open('sightings')`);
  await sleep(600);
  await shot('3-mistake-logbook');
  await cdp.eval(`document.querySelector('.ids-name[data-arg="boreal_chickadee"]').click()`);
  await sleep(700);
  await shot('3-mistake-put-right');
  check('put right, it is recorded', (await level('boreal_chickadee')) === 'found' && /black-capped/.test(await cdp.eval(`document.querySelector('.lb-dates')?.textContent ?? ''`)));
  await cdp.eval(`canopy.hud.logbook.close(); canopy.hud.hidePause()`);

  await glasses(false);

  // 4. By ear alone.
  await cdp.eval(`canopy.hud.expedition.tools.add('ear')`);
  await bring('ovenbird', 'sugarbush', 55);
  await cdp.eval(`pose('singing', 'sing'); follow('ovenbird')`);
  await cdp.eval(`canopy.scene.landscape.trees.near = () => []`);
  await sleep(500);
  await look(true);
  await until(`document.querySelectorAll('.idn-choices button').length > 1`, 'a voice alone raises the question');
  await sleep(500);
  await shot('4-by-ear');
  console.log('   ', await page());
  await look(false);
  await cdp.eval(`clearInterval(window.following); canopy.hud.logbook.open('sightings')`);
  await sleep(300);
  await cdp.eval(`document.querySelector('.ids-card')?.click()`);
  await sleep(600);
  await shot('4-by-ear-logbook');
  await cdp.eval(`canopy.hud.logbook.close(); canopy.hud.hidePause()`);

  // 5. Saved and loaded, what is open stays open.
  check('open sightings are saved', await cdp.eval(`(() => { const e = canopy.hud.expedition, s = e.serialize(); e.load(s); return !!e.sightings.get('ovenbird'); })()`));
  check('no errors in the console', errors.length === 0, errors.slice(0, 3).join(' / '));
  cdp.ws.close();
}

main()
  .catch((err) => {
    console.error(err);
    failed++;
  })
  .finally(() => {
    cleanup();
    process.exit(failed ? 1 : 0);
  });
