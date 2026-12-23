// The first minutes of a new game, photographed. Checks that nothing on screen overlaps anything else.
// Usage: node tests/opening.mjs <output dir> [--size=1280x720] (needs a build).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, standBeside, waitFor } from './browser.mjs';

const out = process.argv[2];
const [width, height] = (process.argv.find((a) => a.startsWith('--size='))?.slice(7) ?? '1280x720').split('x').map(Number);

/** Every piece of text or furniture that may be on screen, with its box. */
const BOXES = `(() => {
  const parts = ['.status', '.tutorial', '.lead-question', '.notice', '.notice-page', '.idn', '.trip-slip', '.hotbar-wrap', '.camp-hint', '.prompt', '.look-label', '.site-card', '.lens-legend', '.soil-card', '.compass-note', '.pk-corner', '.pk-offer', '.pk-roll.open'];
  const seen = (el) => { let o = 1; for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= Number(s.opacity); } return o; };
  return parts.flatMap((sel) => [...document.querySelectorAll('#hud ' + sel)].flatMap((el) => {
    const r = el.getBoundingClientRect();
    if (seen(el) < 0.1 || r.width < 2 || r.height < 2 || !el.textContent.trim()) return [];
    return [{ sel, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), text: el.textContent.trim().replace(/\\s+/g, ' ').slice(0, 50) }];
  }));
})()`;

let clashes = 0;
async function main() {
  const { cdp, errors } = await launch();
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 120000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause()`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');

  let n = 0;
  const shot = async (name) => {
    const boxes = await cdp.eval(BOXES);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
    writeFileSync(join(out, `${width}-${String(n++).padStart(2, '0')}-${name}.jpg`), Buffer.from(data, 'base64'));
    const over = [];
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1) over.push(`${a.sel} x ${b.sel}`);
    }));
    for (const b of boxes) if (b.x < 0 || b.y < 0 || b.x + b.w > width || b.y + b.h > height) over.push(`${b.sel} runs off the screen`);
    clashes += over.length;
    console.log(`${over.length ? '✗' : '✓'} ${name}: ${boxes.map((b) => b.sel).join(' ')}${over.length ? `  OVERLAP ${over.join(', ')}` : ''}`);
  };
  const face = (x, y, z) => cdp.eval(`canopy.scene.player.lookAt(${x}, ${y}, ${z})`);
  const walk = async (metres, ms = 40000) => {
    const from = await cdp.eval(`({ x: canopy.scene.player.position.x, z: canopy.scene.player.position.z })`);
    await cdp.keyDown('KeyW');
    await waitFor(() => cdp.eval(`Math.hypot(canopy.scene.player.position.x - ${from.x}, canopy.scene.player.position.z - ${from.z}) > ${metres}`), ms, 'walking').catch(() => undefined);
    await cdp.keyUp('KeyW');
  };
  const study = async (kind, id) => {
    const start = Date.now();
    await cdp.keyDown('KeyV');
    const ok = await waitFor(() => cdp.eval(`canopy.hud.expedition.logbook.isFound('${id}')`), 30000, id).catch(() => false);
    await cdp.keyUp('KeyV');
    console.log(`  ${id} took ${((Date.now() - start) / 1000).toFixed(1)} s to record, at ${await cdp.eval('canopy.scene.fps')} fps`);
    return ok;
  };

  await sleep(1500);
  await shot('waking');
  await cdp.press('Enter');
  await sleep(600);
  await shot('go-and-look');
  // Down the hill toward the brook, as told.
  await face(0, 0, 0);
  await walk(16);
  await sleep(1200);
  await shot('walking');
  const tree = await cdp.eval(`(() => { const s = canopy.scene, p = s.player.position; const t = s.landscape.trees.near(p.x, p.z, 80).filter((t) => t.scale > 0.6).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; s.player.teleport(t.x + 5, t.z + 3); s.player.lookAt(t.x, t.y + 1.6, t.z); return t.id; })()`);
  await sleep(500);
  await shot('aim-at-a-tree');
  await study('flora', tree);
  await sleep(700);
  await shot('first-find');
  await cdp.eval(standBeside(10, 1, 0.3));
  await sleep(1800);
  await shot('at-the-brook');
  const stump = await cdp.eval(`(() => { const s = canopy.scene, p = s.player.position; const e = s.evidence.pieces.filter((p) => p.plan.id === 'cut_stump').sort((a, b) => Math.hypot(a.plan.x - p.x, a.plan.z - p.z) - Math.hypot(b.plan.x - p.x, b.plan.z - p.z))[0]; s.player.teleport(e.plan.x + 3, e.plan.z + 2.4); return e.plan; })()`);
  await waitFor(() => cdp.eval(`canopy.scene.evidence.observables(${stump.x}, ${stump.z}, 3).length > 0`), 30000, 'stump');
  await cdp.eval(`(() => { const f = canopy.scene.evidence.observables(${stump.x}, ${stump.z}, 3)[0]; canopy.scene.player.lookAt(f.x, f.y, f.z); })()`);
  await study('evidence', 'cut_stump');
  await sleep(700);
  await shot('first-clue');
  await cdp.eval(standBeside(10, 1, 0.3));
  await cdp.press('KeyB');
  await sleep(500);
  await shot('the-pack');
  await cdp.press('Digit2');
  await sleep(400);
  await shot('kick-net-in-hand');
  await cdp.press('KeyE');
  await sleep(1200);
  await shot('in-the-tray');
  await cdp.eval(`canopy.hud.closeMicroscope(); canopy.hud.hidePause()`);
  await sleep(1500);
  await shot('ready-to-argue');
  await sleep(4000);
  await shot('four-seconds-on');
  await face(-520, 60, -500);
  await sleep(20000);
  await shot('looking-at-the-hills');
  await cdp.eval(`(() => { const c = canopy.scene.landscape.camp; canopy.scene.player.teleport(c.x + 1.5, c.z + 3.5); canopy.scene.player.lookAt(c.x, c.y + 0.4, c.z); })()`);
  await sleep(1500);
  await shot('by-the-fire');
  await cdp.eval(`canopy.scene.setTimeOfDay('night'); canopy.scene.player.teleport(-30, 10); canopy.scene.player.lookAt(-30, 60, -60)`);
  await sleep(26000);
  await shot('night-sky');
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
  console.log(clashes ? `${clashes} overlap(s)` : 'Nothing overlaps.');
  cdp.ws.close();
  return clashes + errors.length;
}

main()
  .catch((err) => {
    console.error(err);
    return 1;
  })
  .then((bad) => {
    cleanup();
    process.exit(bad ? 1 : 0);
  });
