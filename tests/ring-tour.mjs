// Turns the compass ring with real keys, photographs it, and checks what the keys may and may not do. Needs a build.
//   node tests/ring-tour.mjs [output dir]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

process.env.SMOKE_SCREENSHOTS = process.argv[2] ?? process.env.SMOKE_SCREENSHOTS ?? 'shots.local';
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');
const { takeBearing, turnRingHome, ringOff } = await import('./ring-hand.mjs');

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail === '' ? '' : ` (${detail})`}`);
};

async function main() {
  const { cdp, errors } = await launch();
  const js = (code) => cdp.eval(code);
  const ring = () => js(`canopy.scene.compass.bezel`);
  const notes = () => js(`canopy.hud.wayfinding.book.notes.length`);
  const note = () => js(`document.querySelector('.compass-note').innerText.replace(/\\s+/g, ' ')`);
  const apart = (a, b) => ((b - a + 540) % 360) - 180;
  const stand = async (place, heading, light, ring = 0) => {
    await js(`(() => { const { scene, hud } = canopy, p = scene.terrain.land.place('${place}'); scene.setTimeOfDay('${light}'); scene.player.teleport(p.x + 6, p.z + 14, ${(-heading * Math.PI) / 180}, -0.12); hud.wayfinding.raise(false); hud.wayfinding.setBearing(${ring}); })()`);
    await sleep(600);
    await cdp.press('KeyN');
    await waitFor(() => js(`canopy.scene.compass.raised === 1 && canopy.scene.compass.steady`), 90000, 'the needle');
  };
  await waitFor(() => js(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await js(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => js(`!!window.canopy?.hud`), 60000, 'HUD');
  await js(`document.querySelector('.pause [data-act="controls"]').click()`);
  await js(`[...document.querySelectorAll('.pause dt')].find((d) => /Hold still/.test(d.textContent))?.scrollIntoView({ block: 'center' })`);
  await sleep(500);
  await cdp.screenshot('11-key-list');
  await js(`canopy.hud.hidePause(); canopy.scene.adaptive = false; canopy.sim.day = 20; canopy.scene.syncFromSim(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => js(`canopy.scene.fps > 0`), 120000, 'first frames');

  // Something in hand that would do harm: the planting kit, aimed at good ground.
  await js(`canopy.hud.toolbar.select('kit')`);
  const option = () => js(`canopy.hud.toolbar.option?.id`);
  const plants = () => js(`canopy.sim.tiles.flat().reduce((n, t) => n + t.plants.length, 0)`);
  await stand('farm', 60, 'noon');
  const [kit, planted] = [await option(), await plants()];
  await cdp.screenshot('1-raised');
  check('the note teaches the keys', /Q and E turn the ring\. Put its N on the red end; the letter at the arrow is the way you face/.test(await note()), await note());

  let at = 0;
  // On a busy machine a press may last longer than a tap; only the short ones count.
  await js(`(() => { let down = 0; addEventListener('keydown', (e) => (down = e.timeStamp)); addEventListener('keyup', (e) => (window.pressed = e.timeStamp - down)); })()`);
  const tap = async (key) => {
    for (let i = 0; i < 12; i++) {
      at = await ring();
      await cdp.press(key);
      await sleep(250);
      if ((await js(`window.pressed`)) < 150) return apart(at, await ring());
    }
    return NaN;
  };
  const [byE, byQ] = [await tap('KeyE'), await tap('KeyQ')];
  check('a tap of E turns the ring one degree clockwise, and of Q one degree back', byE === -1 && byQ === 1, `${byE}, ${byQ}`);
  // Clockwise as drawn on the screen, not as reckoned.
  const nAt = () => js(`(() => { const { scene } = canopy, b = scene.compass.parts.bezel; b.updateWorldMatrix(true, false); const at = (x, y) => new b.position.constructor(x, y, 10).applyMatrix4(b.matrixWorld).project(scene.camera); const c = at(0, 0), n = at(0, 24); return (Math.atan2((n.x - c.x) * scene.camera.aspect, n.y - c.y) * 180) / Math.PI; })()`);
  const n0 = await nAt();
  await cdp.keyDown('KeyE');
  await waitFor(async () => Math.abs(apart(n0, await nAt())) > 20, 20000, 'the ring').catch(() => 0);
  const n1 = await nAt();
  await cdp.screenshot('2-turning-clockwise');
  await cdp.keyUp('KeyE');
  check('held, E carries the N clockwise on the screen', apart(n0, n1) > 20, `${n0.toFixed(0)} to ${n1.toFixed(0)}`);
  await cdp.keyDown('KeyQ');
  await sleep(900);
  await cdp.screenshot('3-turning-anticlockwise');
  await cdp.keyUp('KeyQ');
  at = await ring();
  await sleep(700);
  check('it stops when the key comes up, on a whole degree', (await ring()) === at && Number.isInteger(at), at);
  check('and nothing was noted while it was out of line', (await notes()) === 0);

  for (const [name, stop] of [['losing focus', `window.dispatchEvent(new Event('blur'))`], ['opening the logbook', `canopy.hud.logbook.open()`], ['lowering the compass', `canopy.hud.wayfinding.raise(false)`]]) {
    await cdp.keyDown('KeyQ');
    await sleep(450);
    await js(stop);
    await sleep(300);
    at = await ring();
    await sleep(500);
    check(`${name} stops it`, (await ring()) === at && Number.isInteger(at));
    await cdp.keyUp('KeyQ');
    await js(`canopy.hud.logbook.close?.(); canopy.hud.hidePause(); canopy.hud.wayfinding.raise(true)`);
  }
  check('Q and E reached nothing in hand', (await option()) === kit && (await plants()) === planted, kit);

  await turnRingHome(cdp);
  await cdp.screenshot('4-lined-up');
  const waited = await waitFor(async () => (await notes()) === 1, 40000, 'the bearing').catch(() => false);
  await sleep(700);
  await cdp.screenshot('5-noted');
  const taken = await js(`({ ...canopy.hud.wayfinding.bearing, off: canopy.scene.compass.off })`);
  check('lined up and held still, it is noted', !!waited && Math.abs(apart(taken.true, 60)) < 2, `${taken.dial} ${taken.reference}; ${await note()}`);
  await sleep(4000);
  check('once', (await notes()) === 1);
  // Follow it: walk off, look about, come back into line.
  await cdp.keyDown('KeyW');
  await sleep(2500);
  await cdp.keyUp('KeyW');
  for (const h of [130, 60, 20, 60]) {
    await js(`canopy.scene.player.yaw = ${(-h * Math.PI) / 180}`);
    await sleep(1500);
  }
  await waitFor(() => js(`canopy.scene.compass.steady`), 60000, 'the needle');
  await sleep(3500);
  check('following it with the body notes nothing new', (await notes()) === 1 && Math.abs(await ringOff(cdp)) < 3, `off ${(await ringOff(cdp)).toFixed(1)}`);
  await js(`canopy.scene.player.yaw = ${(-140 * Math.PI) / 180}`);
  await sleep(1000);
  check('turning the ring again makes a new one', (await takeBearing(cdp)) && (await notes()) === 2);

  await stand('erratic', 300, 'noon', 40);
  await cdp.keyDown('KeyN');
  await sleep(1500);
  await cdp.keyDown('KeyE');
  await sleep(700);
  await cdp.screenshot('6-close-turning');
  await cdp.keyUp('KeyE');
  // The thumb at work: a few frames of a slow turn, cut out and laid side by side.
  await sleep(900);
  const frames = [];
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 3; k++) await cdp.press('KeyQ');
    await sleep(130);
    frames.push(`data:image/png;base64,${(await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 460, y: 280, width: 540, height: 480, scale: 1 } })).data}`);
  }
  const strip = await js(`(async () => { const c = document.createElement('canvas'); c.width = 1620; c.height = 960; const g = c.getContext('2d'); const f = ${JSON.stringify(frames)}; for (let i = 0; i < f.length; i++) { const m = new Image(); m.src = f[i]; await m.decode(); g.drawImage(m, (i % 3) * 540, Math.floor(i / 3) * 480); } return c.toDataURL('image/png').split(',')[1]; })()`);
  writeFileSync(join(process.env.SMOKE_SCREENSHOTS, 'thumb-strip.png'), Buffer.from(strip, 'base64'));
  await turnRingHome(cdp);
  await sleep(1800);
  await cdp.screenshot('7-close-lined-up');
  await cdp.keyUp('KeyN');

  await stand('farm', 200, 'night', 150);
  for (let i = 0; i < 3 && (await js(`canopy.scene.flashlight.mode`)) !== 'red'; i++) await cdp.press('KeyL');
  await sleep(1500);
  await cdp.keyDown('KeyQ');
  await sleep(800);
  await cdp.screenshot('8-night-red-turning');
  await cdp.keyUp('KeyQ');
  await turnRingHome(cdp);
  await sleep(2500);
  await cdp.screenshot('9-night-red-lined-up');
  // Back to front: N on the dark end.
  await js(`canopy.scene.setTimeOfDay('noon'); canopy.hud.wayfinding.turnRing(180)`);
  await sleep(2500);
  check('the N on the dark end is pointed out', /dark end/.test(await note()), await note());
  await cdp.screenshot('10-dark-end');
  check('no console errors', errors.filter((x) => !/AudioContext encountered an error/.test(x)).length === 0, errors.slice(0, 2).join(' | '));
}

main()
  .catch((e) => { console.error(e); failed++; })
  .finally(() => { cleanup(); process.exit(failed ? 1 : 0); });
