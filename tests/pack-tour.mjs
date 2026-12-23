// Plays with the pack as a player would, with real keys, mouse and trackpad: what is in it, picking each thing out of
// it, the seedling tray, a quick pick, and what the corner of the screen says. Needs a build.
//   node tests/pack-tour.mjs [output dir] [--quick]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';

const out = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? process.env.SMOKE_SCREENSHOTS ?? 'dist/pack-shots';
const quick = process.argv.includes('--quick');
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail === '' ? '' : ` (${detail})`}`);
};

async function main() {
  const { cdp, errors } = await launch();
  const js = (code) => cdp.eval(code);
  let screen = [1280, 720];
  const size = async (width, height) => {
    screen = [width, height];
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(700);
  };
  const shot = async (name) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
    writeFileSync(join(out, `${name}-${screen[1]}.jpg`), Buffer.from(data, 'base64'));
  };

  /* ---------- the player's hands ---------- */
  let mouse = [640, 300];
  const event = (type, more = {}) => cdp.send('Input.dispatchMouseEvent', { type, x: mouse[0], y: mouse[1], ...more });
  const click = async (button = 'left') => {
    await event('mousePressed', { button, clickCount: 1 });
    await event('mouseReleased', { button, clickCount: 1 });
  };
  const locked = () => js(`canopy.scene.pointerLocked`);
  /** Catches the mouse as a player does, by clicking in the view. */
  const capture = async () => {
    if (await locked()) return true;
    await js(`canopy.hud.hidePause()`);
    mouse = [screen[0] / 2, 200];
    await event('mouseMoved');
    await click();
    return waitFor(locked, 6000, 'the mouse to be caught').catch(() => false);
  };
  /** Moves the mouse a little at a time until the pencil is on something. */
  const pointAt = async (id) => {
    const target = await js(`(() => { const c = document.querySelector('.pk-roll [data-pick="${id}"]'); if (!c) return null; const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.55]; })()`);
    if (!target) return false;
    for (let i = 0; i < 40; i++) {
      const at = await js(`(() => { const r = document.querySelector('.pk-pencil').getBoundingClientRect(); return [r.left, r.top]; })()`);
      const free = !(await locked());
      const dx = free ? target[0] - mouse[0] : target[0] - at[0];
      const dy = free ? target[1] - mouse[1] : target[1] - at[1];
      if (Math.hypot(dx, dy) < 6) break;
      const k = Math.min(1, 60 / Math.hypot(dx, dy));
      mouse = [mouse[0] + dx * k, mouse[1] + dy * k];
      await event('mouseMoved');
    }
    await sleep(120);
    return (await state()).pointing === id;
  };
  /**
   * One swipe of two fingers: many small events, dying away. The driver's own wheel always says it is a mouse's, so
   * these are made in the page.
   */
  const swipe = async (dir) => {
    await js(`(async () => { for (const d of [2, 5, 9, 14, 17, 15, 12, 9, 7, 5, 3, 2, 1, 1]) { const e = new WheelEvent('wheel', { deltaY: ${dir} * d, bubbles: true }); Object.defineProperty(e, 'wheelDeltaY', { value: ${dir} * -3 * d }); canopy.scene.canvas.dispatchEvent(e); await new Promise((r) => setTimeout(r, 12)); } })()`);
    await sleep(260);
  };
  const wheelClick = async (dir) => {
    await event('mouseWheel', { deltaX: 0, deltaY: dir * 100 });
    await sleep(260);
  };
  const state = () => js(`canopy.hud.pack.state`);
  const corner = () => js(`document.querySelector('.pk-words').innerText.replace(/\\s+/g, ' ').trim()`);
  const give = (...tools) => js(`(() => { const e = canopy.hud.expedition; for (const t of ${JSON.stringify(tools)}) e.tools.add(t); canopy.hud.toolbar.sync(); })()`);
  const quiet = () => js(`canopy.hud.notices.queue.clear()`);
  const overflow = () => js(`(() => { const bad = []; for (const el of document.querySelectorAll('.pk-roll.open :is(.pk-cell b, .pk-tag, .pk-hem, h4)')) { const r = el.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || el.scrollWidth > el.clientWidth + 1) bad.push(el.textContent.slice(0, 24)); } const r = document.querySelector('.pk-tag').getBoundingClientRect(), p = [...document.querySelectorAll('.pk-tag > *')].at(-1)?.getBoundingClientRect(); if (p && p.bottom > r.bottom + 1) bad.push('tag spills'); return bad.join(' | '); })()`);
  const openPack = async () => {
    await cdp.press('KeyB');
    await sleep(350);
    return (await state()).open === 'pack';
  };

  // Without this a headless page has no focus, and may not catch the mouse.
  await cdp.send('Page.bringToFront');
  await size(1280, 720);
  await waitFor(() => js(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await js(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => js(`!!window.canopy?.hud`), 20000, 'HUD');
  await js(`canopy.hud.hidePause()`);
  await waitFor(() => js(`canopy.scene.fps > 0`), 120000, 'first frames');
  await js(`canopy.scene.setTimeOfDay('noon')`);
  check('the mouse can be caught', await capture());

  console.log('A new player');
  await sleep(1500);
  await shot('01-at-rest');
  check('the corner says where everything is, before anything is in hand', /B ?Your pack/.test(await corner()), await corner());
  const facing = await js(`[canopy.scene.player.yaw, canopy.scene.player.pitch].join()`);
  check('B opens the pack', await openPack());
  await sleep(300);
  await shot('02-first-pack');
  const shown = await js(`({ things: [...document.querySelectorAll('.pk-roll [data-pick]')].map((c) => c.dataset.pick).join(), empty: document.querySelectorAll('.pk-cell.empty').length, said: document.querySelector('.pk-cell.empty').textContent.trim() })`);
  check('two tools and the five things always carried, and eight loops that say nothing', shown.things === 'fieldbook,map,compass,flashlight,tent,binoculars,net' && shown.empty === 8 && !shown.said, JSON.stringify(shown));
  await pointAt('net');
  await sleep(250);
  await shot('03-pointing-at-the-net');
  check('pointing with the mouse says what a thing is for', (await state()).pointing === 'net' && /lives in a stream/.test(await js(`document.querySelector('.pk-tag').textContent`)));
  check('the view does not turn meanwhile', (await js(`[canopy.scene.player.yaw, canopy.scene.player.pitch].join()`)) === facing && (await locked()));
  const spot = await js(`canopy.scene.player.position.x + ',' + canopy.scene.player.position.z`);
  await cdp.keyDown('KeyW');
  await sleep(1200);
  await cdp.keyUp('KeyW');
  check('walking goes on with the pack open', (await js(`canopy.scene.player.position.x + ',' + canopy.scene.player.position.z`)) !== spot && (await state()).open === 'pack');
  await click();
  await sleep(500);
  check('a click takes the net in hand and rolls the pack up', (await js(`canopy.hud.toolbar.selected`)) === 'net' && !(await state()).open, await corner());
  await sleep(500);
  await shot('04-net-in-hand');
  await sleep(9000);
  check('after a while the corner still says what is in hand', /Kick-net/.test(await corner()) && (await js(`Number(getComputedStyle(document.querySelector('.pk-corner')).opacity) >= 0.45`)), await corner());
  await shot('05-net-later');

  console.log('By the keyboard alone');
  await openPack();
  for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowDown']) await cdp.press(k);
  const walkedTo = (await state()).pointing;
  await cdp.press('ArrowUp');
  await cdp.press('ArrowRight');
  await cdp.press('ArrowRight');
  await cdp.press('Enter');
  await sleep(400);
  check('arrows and Enter take the field glasses, and they come up', (await js(`canopy.hud.toolbar.selected + canopy.hud.glasses.up`)) === 'binocularstrue', `by way of ${walkedTo}`);
  await openPack();
  check('opening the pack lowers the glasses', !(await js(`canopy.hud.glasses.up`)));
  await cdp.press('KeyB');
  check('B again closes it', !(await state()).open);
  await openPack();
  await cdp.press('Digit2');
  await sleep(200);
  check('a number still works with the pack open', (await js(`canopy.hud.toolbar.selected`)) === 'net' && !(await state()).open);
  await openPack();
  const steps = [(await state()).pointing];
  for (const d of [1, 1, -1, 0]) {
    await (d ? swipe(d) : wheelClick(1));
    steps.push((await state()).pointing);
  }
  check('one swipe of a trackpad is one step, and so is one click of a wheel', steps.join() === 'net,fieldbook,map,fieldbook,map', steps.join());
  await cdp.press('KeyB');

  console.log('A quick pick');
  await cdp.keyDown('KeyB');
  await sleep(450);
  await pointAt('flashlight');
  await shot('06-quick-pick');
  await cdp.keyUp('KeyB');
  await sleep(300);
  check('hold, point, let go: the flashlight is on', (await js(`canopy.scene.flashlight.mode`)) === 'white' && !(await state()).open);
  await cdp.keyDown('KeyB');
  await sleep(1100);
  await cdp.keyUp('KeyB');
  await sleep(100);
  check('held without pointing it was only a look, and nothing changes', !(await state()).open && (await js(`canopy.scene.flashlight.mode + canopy.hud.toolbar.selected`)) === 'whitenet');
  await cdp.press('KeyL');
  await cdp.press('KeyL');

  console.log('Each of the other things');
  for (const [id, is, back] of [
    ['compass', `canopy.scene.compass.up`, 'KeyN'],
    ['tent', `canopy.hud.camp.previewing`, 'KeyK'],
    ['map', `canopy.hud.mapDesk.isOpen`, 'KeyM'],
    ['fieldbook', `canopy.hud.logbook.isOpen`, 'Tab'],
  ]) {
    await capture();
    await openPack();
    const pointed = await pointAt(id);
    await click();
    await sleep(900);
    check(`the ${id} comes out of the pack`, pointed && (await js(is)));
    if (id === 'compass') await shot('07-compass-up');
    if (id === 'tent') await js(`canopy.hud.camp.cancel()`);
    else await cdp.press(back);
    await sleep(400);
  }
  await capture();
  await openPack();
  await js(`document.exitPointerLock()`);
  await sleep(500);
  check('Escape closes the pack without bringing up the pause page', !(await state()).open && (await js(`document.querySelector('.pause').classList.contains('hidden') && canopy.scene.player.enabled`)));
  await shot('08-mouse-loose');
  check('and a click catches the mouse again', (await capture()) && (await waitFor(() => js(`!document.querySelector('.reticle').classList.contains('loose')`), 4000, 'the word to go').catch(() => false)));

  console.log('A tool is earned');
  await quiet();
  await js(`(() => { const e = canopy.hud.expedition; e.tools.add('corer'); e.onEvent({ type: 'tool', tool: 'corer' }); })()`);
  await waitFor(() => js(`!!document.querySelector('.tool-card.on') && document.querySelector('.slot.joined')?.dataset.tool === 'corer'`), 12000, 'the new tool').then(() => check('the corer is seen going into its place, with its card', true), () => check('the corer is seen going into its place, with its card', false));
  await sleep(1800);
  await shot('09-tool-earned');
  await quiet();
  await openPack();
  await sleep(200);
  check('and is marked as new in the pack, once', await js(`document.querySelector('[data-pick="corer"]').classList.contains('fresh')`));
  await shot('10-new-in-the-pack');
  await cdp.press('KeyB');
  await openPack();
  check('but not the second time', !(await js(`document.querySelector('[data-pick="corer"]').classList.contains('fresh')`)));
  await cdp.press('KeyB');

  console.log('Half-way: the right tool offers itself');
  await give('borer', 'loupe', 'tape');
  await js(`canopy.hud.toolbar.select(null); canopy.hud.expedition.revealed.add('sugarbush'); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await js(`(() => { const s = canopy.scene, p = s.terrain.land.place('sugarbush'), t = s.landscape.trees.near(p.x, p.z, 30).filter((t) => t.dbhCm > 25)[0]; s.player.teleport(t.x + 1.5, t.z + 0.6); s.player.update(0); s.player.lookAt(t.x, t.y + 1.5, t.z); })()`);
  const offered = await waitFor(async () => (await state()).offer, 15000, 'an offer').catch(() => null);
  await sleep(500);
  await shot('11-offered-at-a-trunk');
  check('at a trunk, with a core still to be taken here, the borer offers itself', offered === 'borer', offered ?? 'nothing');
  await openPack();
  check('and the pack opens with it under the pencil', (await state()).pointing === 'borer' && (await js(`document.querySelector('[data-pick="borer"]').classList.contains('apt')`)));
  await shot('12-pack-at-a-trunk');
  await cdp.press('Enter');
  await sleep(600);
  check('Enter takes it, and E is ready to use it', (await js(`canopy.hud.toolbar.selected`)) === 'borer' && /core/.test(await js(`document.querySelector('.prompt:not(.hidden)')?.textContent ?? ''`)));
  await shot('13-borer-in-hand');
  await cdp.press('KeyB');
  await cdp.press('KeyB');
  check('B no longer cores a tree', !(await js(`canopy.hud.core.isOpen`)));
  await cdp.press('KeyE');
  await sleep(700);
  check('E does', await js(`canopy.hud.core.isOpen`));
  await cdp.press('KeyE');
  await sleep(300);
  check('and E puts the core back', !(await js(`canopy.hud.core.isOpen`)));
  await capture();

  console.log('All ten');
  await give('ear', 'tracks', 'camera', 'kit');
  for (const [w, h] of quick ? [[1280, 720]] : [[1920, 1080], [1280, 720]]) {
    await size(w, h);
    await openPack();
    await pointAt('tracks');
    await sleep(300);
    await shot('14-full-pack');
    check(`everything fits at ${w} by ${h}`, !(await overflow()), await overflow());
    if (h === 1080) await cdp.press('KeyB');
  }
  await cdp.press('KeyB');
  const taken = [];
  for (const id of await js(`canopy.hud.toolbar.carried`)) {
    await openPack();
    const about = [];
    const pointed = await pointAt(id);
    about.push(await overflow());
    await click();
    await sleep(350);
    if (id === 'kit') {
      check('taking the kit out of the pack lays out the tray', (await state()).open === 'tray');
      await cdp.press('KeyQ');
    }
    if (!pointed || (await js(`canopy.hud.toolbar.selected`)) !== id || about.join('')) taken.push(`${id} ${about}`);
  }
  check('each of the ten can be pointed at and taken', !taken.length, taken.join());
  await cdp.press('Digit7');
  await sleep(350);
  await shot('15-row-on-a-number');
  check('a number shows the whole row', (await js(`document.querySelector('.hotbar-wrap').matches('.show-row.out')`)) && (await js(`document.querySelectorAll('.slot').length`)) === 10);
  await sleep(5600);
  check('for a few seconds', !(await js(`document.querySelector('.hotbar-wrap').classList.contains('out')`)));

  console.log('The seedling tray');
  await js(standBeside(10, 1, 3.4));
  await sleep(400);
  await cdp.press('Digit0');
  await sleep(450);
  check('key 0 takes up the kit and lays it out', (await state()).open === 'tray');
  await shot('16-tray');
  for (const [w, h] of quick ? [] : [[1920, 1080], [1280, 720]]) {
    await size(w, h);
    const spills = [];
    for (const id of await js(`[...document.querySelectorAll('.pk-roll [data-pick]')].map((c) => c.dataset.pick)`)) {
      await pointAt(id);
      const o = await overflow();
      if (o) spills.push(`${id}: ${o}`);
    }
    check(`every label and note in the tray fits at ${w} by ${h}`, !spills.length, spills.join('; '));
    await pointAt('seed:american_elm');
    await sleep(250);
    await shot('17-tray-elm');
  }
  // One of each kind, without a scroll: by number, by mouse and by arrows.
  const plants = () => js(`canopy.sim.tiles.reduce((n, t) => n + t.plants.length, 0)`);
  let before = await plants();
  await cdp.press('Digit1');
  await sleep(500);
  await shot('18-alder-chosen');
  check('1 takes the alder, and the strip shows what lies either side', (await js(`canopy.hud.toolbar.option.id`)) === 'seed:speckled_alder' && (await js(`document.querySelector('.hotbar-wrap').matches('.show-kit.out')`)));
  await cdp.press('KeyE');
  await sleep(400);
  check('an alder goes in', (await plants()) === before + 1);
  before = await plants();
  await cdp.press('KeyQ');
  await sleep(300);
  await pointAt('seed:american_elm');
  await click();
  await sleep(400);
  await js(standBeside(7, 1, 3.4));
  await sleep(500);
  await cdp.press('KeyE');
  await sleep(400);
  check('a forest tree, picked with the mouse, goes in', (await plants()) === before + 1 && (await js(`canopy.hud.toolbar.option.id`)) === 'seed:american_elm', await js(`canopy.hud.toolbar.option.id`));
  const ph = () => js(`canopy.sim.tiles.reduce((n, t) => n + t.soil.ph, 0)`);
  const sour = await ph();
  await cdp.press('KeyQ');
  await sleep(300);
  await cdp.press('Digit6');
  await sleep(300);
  await cdp.press('KeyE');
  await sleep(300);
  check('an amendment goes on', (await ph()) !== sour, await js(`canopy.hud.toolbar.option.id`));
  await js(standBeside(12, 1, 0.2));
  await sleep(500);
  await cdp.press('KeyQ');
  await sleep(300);
  await shot('19-tray-at-the-water');
  await cdp.press('ArrowRight');
  await cdp.press('ArrowRight');
  await cdp.press('ArrowRight');
  const stones = (await state()).pointing;
  await cdp.press('Enter');
  await sleep(300);
  await cdp.press('KeyE');
  await sleep(400);
  check('cobbles, picked with the arrows, go into the brook', stones === 'cobble:' && (await js(`canopy.sim.tiles.filter((t) => t.hasRiffle).length`)) === 1, stones);
  const passed = [];
  for (const act of [() => cdp.press('BracketRight'), () => swipe(1), () => swipe(-1), () => cdp.press('BracketLeft')]) {
    await act();
    await sleep(120);
    passed.push(await js(`canopy.hud.toolbar.option.id`));
  }
  check('brackets and swipes step through the kit by exactly one', passed.join() === 'clear:,seed:eastern_hemlock,clear:,cobble:', passed.join());

  console.log('Night');
  await js(`canopy.hud.toolbar.select('corer'); canopy.scene.setTimeOfDay('night'); (() => { const p = canopy.scene.terrain.land.place('farm'); canopy.scene.player.teleport(p.x + 10, p.z, 1.5, -0.06); })()`);
  await sleep(3500);
  await quiet();
  await sleep(600);
  await shot('20-night');
  check('after dark the corner shows the flashlight and its key', await js(`!!document.querySelector('.pk-light.off')`));
  await openPack();
  await pointAt('flashlight');
  await sleep(200);
  await shot('21-night-pack');
  await click();
  await sleep(1200);
  await shot('22-night-lit');
  check('and lights it', (await js(`canopy.scene.flashlight.mode`)) === 'white' && (await js(`!!document.querySelector('.pk-light.white')`)));
  await js(`canopy.scene.player.pitch = 0.6`);
  await sleep(5200);
  await shot('23-stars');
  check('under the stars it only fades', await js(`(() => { const o = Number(getComputedStyle(document.querySelector('.pk-corner')).opacity); return o > 0.05 && o < 0.3; })()`));

  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await cdp.press('KeyB');
  await sleep(80);
  check('with less motion asked for, it is simply there', await js(`(() => { const s = getComputedStyle(document.querySelector('.pk-sheet')); return parseFloat(s.transitionDuration) === 0; })()`));
  const took = await js(`(async () => { const p = canopy.hud.pack; p.close(); const t = []; for (let i = 0; i < 12; i++) { const a = performance.now(); p.open(); document.querySelector('.pk-roll').getBoundingClientRect(); t.push(performance.now() - a); p.close(); } return t.sort((a, b) => a - b)[6].toFixed(1); })()`);
  check('it opens in a fraction of a frame', Number(took) < 16, `${took} ms as a rule`);

  const real = errors.filter((x) => !/AudioContext encountered/.test(x));
  check('no console errors', !real.length, real.slice(0, 3).join(' | '));
}

main()
  .catch((e) => {
    console.error(e);
    failed++;
  })
  .finally(() => {
    cleanup();
    console.log(failed ? `${failed} failed` : 'All well.');
    process.exit(failed ? 1 : 0);
  });
