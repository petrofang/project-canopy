// Tries to break a new game the way a newcomer would: guessing, wandering off, reloading half-way, coming back
// with an old or damaged save, sleeping the year away. Usage: node tests/newcomer.mjs [output dir] (needs a build).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};

async function main() {
  const { cdp, errors } = await launch();
  const js = (code) => cdp.eval(code);
  const shoot = async (name) => {
    if (!out) return;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    writeFileSync(join(out, `newcomer-${name}.jpg`), Buffer.from(data, 'base64'));
  };
  const begin = async (choice) => {
    await waitFor(() => js(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 120000, '3D renderer');
    await js(`document.querySelector('[data-choice="${choice}"]').click()`);
    await waitFor(() => js(`!!window.canopy?.hud`), 20000, 'HUD');
    await js(`canopy.hud.hidePause()`);
    await waitFor(() => js(`canopy.scene.fps > 0`), 60000, 'first frames');
  };
  const reload = async (choice) => {
    await js(`delete window.canopy`);
    await cdp.send('Page.reload');
    await sleep(1500);
    await begin(choice);
  };
  const press = (act, arg) => js(`(() => { const b = document.querySelector('.lb-backdrop [data-act="${act}"]${arg ? `[data-arg="${arg}"]` : ''}'); if (!b || b.disabled) return false; b.click(); return true; })()`);
  const see = (id) => js(`(() => { const s = canopy.scene, e = s.evidence.pieces.find((p) => p.plan.id === '${id}').plan; canopy.hud.expedition.observe({ kind: 'evidence', id: '${id}', day: s.day, season: s.season, hour: s.hour, habitat: 'meadow', elevationM: 300, x: e.x, z: e.z }); })()`);
  const save = () => js(`document.querySelector('.pause [data-act="save"]').click()`);
  const goTo = (id) => js(`(() => { const p = canopy.scene.terrain.land.place('${id}'); canopy.scene.player.teleport(p.x + 5, p.z + 5); })()`);
  const says = (re) => waitFor(() => js(`${re}.test(document.querySelector('.notice.on')?.textContent ?? '')`), 25000, String(re)).then(() => true, () => false);

  await begin('naturalist');
  console.log('Guessing');
  await cdp.press('Tab');
  await sleep(400);
  await press('tab', 'mysteries');
  await press('case', 'bare_banks');
  await press('idea', 'cut');
  check('nothing can be argued before anything is found', !(await press('argue')), await js(`document.querySelector('.lb-hint')?.textContent`));
  await cdp.press('Tab');
  await see('cut_stump');
  await see('logging_road');
  await js(`(() => { const s = canopy.scene, p = s.player.position; canopy.hud.expedition.observe({ kind: 'fauna', id: 'midge_larva', day: s.day, season: s.season, hour: s.hour, habitat: 'stream', elevationM: 200, x: p.x, z: p.z }); })()`);
  await js(`(() => { const s = canopy.scene, r = s.terrain.land.place('reach'); canopy.hud.expedition.measure({ act: 'net', value: 25, x: r.x, z: r.z, day: s.day, season: s.season, hour: s.hour, place: 'reach', habitat: 'meadow' }); })()`);
  await cdp.press('Tab');
  await sleep(300);
  await press('tab', 'mysteries');
  await press('case', 'bare_banks');
  await press('pin', 'cut_stump');
  await press('pin', 'logging_road');
  await press('pin', 'midge_larva');
  const known = await js(`JSON.stringify([...canopy.hud.expedition.revealed, ...canopy.hud.expedition.tools])`);
  const reasons = new Set();
  for (const idea of ['wind', 'beaver', 'never', 'wind']) {
    await press('idea', idea);
    await press('argue');
    await sleep(150);
    reasons.add(await js(`document.querySelector('.lb-verdict')?.textContent`));
  }
  check('every wrong idea gets its own reason, and none unlocks anything', reasons.size === 3 && (await js(`!canopy.hud.expedition.cases.state('bare_banks').solved && JSON.stringify([...canopy.hud.expedition.revealed, ...canopy.hud.expedition.tools])`)) === known, `${reasons.size} reasons; known ${known}`);
  await cdp.press('Tab');
  await js(`canopy.hud.hidePause()`);

  console.log('Leaving half-way');
  await cdp.press('Enter');
  const lesson = await js(`document.querySelector('.tutorial h3').textContent`);
  await save();
  await reload('continue');
  check('the clues and the wrong turnings are remembered', await js(`(() => { const e = canopy.hud.expedition; return e.logbook.isFound('cut_stump') && e.cases.state('bare_banks').refuted.length === 3; })()`));
  check('the opening lessons take up where they left off', (await js(`document.querySelector('.tutorial:not(.hidden) h3')?.textContent`)) === lesson, lesson);
  check('coming back is quiet', !(await js(`canopy.hud.notices.queue.current || canopy.hud.notices.queue.pending`)));

  console.log('Wandering off');
  await goTo('summit');
  check('a place nobody has mentioned announces itself', await says(/Bald Summit/));
  const sealed = await waitFor(() => js(`/cannot read yet.*shape of the wind/is.test(document.querySelector('.notice-page.on')?.textContent ?? '')`), 40000, 'the sealed story').then(() => true, () => false);
  check('and says its story has to wait for a tool', sealed);
  await shoot('summit');
  await js(`canopy.scene.player.teleport(755, 755, -2.4, 0)`);
  await cdp.keyDown('KeyW');
  await sleep(4000);
  await cdp.keyUp('KeyW');
  const edge = await js(`({ x: canopy.scene.player.position.x, y: canopy.scene.player.position.y, z: canopy.scene.player.position.z })`);
  check('the edge of the valley holds', Math.abs(edge.x) <= 760 && Math.abs(edge.z) <= 760 && Number.isFinite(edge.y));
  await shoot('edge');

  console.log('Sleeping the year away');
  const from = await js(`canopy.scene.day`);
  await js(`(() => { const c = canopy.scene.landscape.camp; canopy.scene.player.teleport(c.x + 1.5, c.z + 2.5); })()`);
  let most = 0;
  for (let i = 0; i < 12; i++) {
    const day = await js(`canopy.scene.day`);
    await cdp.press('KeyY');
    await waitFor(() => js(`canopy.scene.day >= ${day + 5} && !document.querySelector('.fade').classList.contains('on')`), 20000, 'five days');
    most = Math.max(most, await js(`document.querySelectorAll('.notice.on').length + canopy.hud.notices.queue.pending`));
    if (i === 8) await shoot('winter-morning');
    await sleep(300);
  }
  check('a whole year can be slept through', (await js(`canopy.scene.day`)) === from + 60 && (await js(`canopy.scene.season`)) === 'spring');
  check('without a heap of messages by the bed', most <= 3, `at most ${most} at once`);
  await says(/first light/);
  await shoot('morning');

  console.log('Old and damaged saves');
  const kept = await js(`(() => { document.querySelector('.pause [data-act="save"]').click(); const s = JSON.parse(localStorage.getItem('canopy.save.v3')); const f = JSON.parse(s.field); delete s.camp; delete s.wayfinding; delete f.visited; f.tools = f.tools.filter((t) => t !== 'binoculars'); s.field = JSON.stringify(f); localStorage.setItem('canopy.save.v3', JSON.stringify(s)); localStorage.removeItem('canopy.tutorialStep'); return canopy.scene.day; })()`);
  await reload('continue');
  check('a save from before tents and compasses opens', (await js(`canopy.scene.day`)) === kept && (await js(`canopy.hud.expedition.logbook.isFound('cut_stump') && canopy.hud.expedition.tools.has('binoculars')`)));
  check('and is not put through the opening lessons again', await js(`document.querySelector('.tutorial').classList.contains('hidden')`));
  for (const [name, broken] of [['a save cut short', `(() => { const s = JSON.parse(localStorage.getItem('canopy.save.v3')); s.field = s.field.slice(0, 40); return JSON.stringify(s); })()`], ['a save that is not a save', `'{"sim":7}'`]]) {
    await js(`(() => { const bad = ${broken}; localStorage.setItem('canopy.save.v3', bad); sessionStorage.setItem('bad', bad); })()`);
    await reload('continue');
    check(`${name} is owned up to, and a copy is kept`, (await says(/could not be read/)) && (await js(`localStorage.getItem('canopy.save.damaged') === sessionStorage.getItem('bad')`)));
    check(`${name} still lets the player in`, await js(`canopy.scene.fps > 0 && canopy.hud.expedition.revealed.has('reach')`));
  }
  const real = errors.filter((e) => !/Discarding unreadable save/.test(e));
  check('no console errors or exceptions', real.length === 0, real.slice(0, 3).join(' | '));
  cdp.ws.close();
}

main()
  .catch((err) => {
    console.error(err);
    failed++;
  })
  .then(() => {
    cleanup();
    console.log(failed ? `${failed} check(s) failed.` : 'All checks passed.');
    process.exit(failed ? 1 : 0);
  });
