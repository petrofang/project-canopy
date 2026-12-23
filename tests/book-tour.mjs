// Asks the field book the questions a player asks, in the real game with real keys, and counts the steps each takes. A step is
// one key, one click, or one word typed. `before` is what the same question took in the two books and the album this
// one replaced, or null where they had no answer. Then photographs the book over the valley.
//   node tests/book-tour.mjs [output dir]     (needs a build)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';
import { leafThrough, live, solve, trip } from './fill.mjs';

const out = process.argv[2] ?? 'dist/book-tour';
mkdirSync(out, { recursive: true });
const key = (code) => ['key', code];
const click = (to) => ['click', `[data-go="${to}"]`];
const tab = (id) => ['click', `[data-act="tab"][data-arg="${id}"]`];
const type = (words) => ['type', words];
const at = (id) => `(() => { const p = canopy.scene.terrain.land.place('${id}'); canopy.scene.player.teleport(p.x + 3, p.z + 3); })()`;

/** Each begins in the valley with the book shut, last left at Nature earlier the same day unless `fresh`. */
const QUESTIONS = [
  { ask: 'What should I do now?', before: 2, fresh: true, steps: [key('Tab')], answer: /Worth doing today/ },
  { ask: 'What is still missing for my question?', before: 3, fresh: true, steps: [key('Tab')], answer: /(To do there|Still to do)/ },
  { ask: 'What is this I just found?', before: 4, setup: `canopy.hud.expedition.observe({ kind: 'flora', id: window.newcomer, day: canopy.scene.day, season: canopy.scene.season, hour: 10, habitat: 'meadow', elevationM: 300, x: 5, z: 5 })`, steps: [key('Tab')], answer: 'newcomer' },
  { ask: 'What was that animal I half saw?', before: 3, fresh: true, steps: [key('Tab'), ['click', '[data-go^="naming:"]']], answer: /What you (saw|heard)/ },
  { ask: 'What is new since I last looked?', before: null, fresh: true, steps: [key('Tab')], answer: /New in the book/ },
  { ask: 'Where did I see a wall of small stones?', before: 4, steps: [key('Tab'), key('Slash'), type('small stones'), key('Enter')], answer: /Where.*The Old Farm/ },
  { ask: 'What have I found at the Old Farm?', before: null, steps: [key('Tab'), tab('places'), click('place:farm')], answer: /Found here \d+.*wall/ },
  { ask: 'What happened at the Old Farm, and what did Maren say?', before: 5, steps: [key('Tab'), tab('mysteries'), ['click', '[data-act="case"][data-arg="house_field"]']], answer: /ploughed.*Averys/ },
  { ask: 'Which question does this clue belong to?', before: null, setup: `canopy.hud.logbook.showEntry('evidence:stone_wall_small')`, open: true, steps: [['click', '.lb-dates [data-go^="case:"]']], answer: /The field by the house/ },
  { ask: 'How is the brook doing?', before: 2, steps: [key('KeyJ')], answer: /The brook.*of 100.*Oxygen/ },
  { ask: 'What is the ground like where I stand?', before: 1, setup: at('reach'), steps: [key('KeyF')], answer: /The (soil|water) here/ },
  { ask: 'What lives in a place like this?', before: 3, setup: at('sugarbush'), steps: [key('KeyF')], answer: /What you know of this ground.*could be about now/ },
  { ask: 'How do I read the compass?', before: 3, steps: [key('Tab'), tab('skills'), click('lessons:compass')], answer: /The red end of the needle/ },
  { ask: 'What did that ring round the sun mean?', before: 3, steps: [key('Tab'), key('Slash'), type('ring sun'), key('Enter')], answer: /A ring around the sun or moon.*How well this works/ },
  { ask: 'What does “coppice” mean?', before: 3, steps: [key('Tab'), key('Slash'), type('coppice'), key('Enter')], answer: /Coppice.*clump of trunks/ },
  { ask: 'And a hard word in what I am reading?', before: 3, setup: `canopy.hud.logbook.showCase('bare_banks')`, open: true, steps: [['click', '.bk-word']], answer: /Riffle.*All the words/ },
  { ask: 'What ground does a sugar maple want?', before: 3, steps: [key('Tab'), key('Slash'), type('sugar maple'), key('Enter')], answer: /Likes.*pH/ },
  { ask: 'When are deer about?', before: 5, steps: [key('Tab'), key('Slash'), type('deer'), key('Enter')], answer: /Seasons.*Hours/ },
  { ask: 'How do I pitch the tent?', before: 2, steps: [key('Escape'), ['click', '.pause [data-act="controls"]']], answer: /place for your tent/, on: '.pause' },
  { ask: 'What can I go and do for Maren?', before: 2, steps: [key('Tab'), tab('skills')], answer: /Field trips/ },
];

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `: ${detail}` : ''}`);
};

async function main() {
  const { cdp, errors } = await launch();
  const js = (code) => cdp.eval(code);
  const size = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => writeFileSync(join(out, `${name}.png`), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await size(1280, 720);
  await waitFor(() => js(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await js(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => js(`!!window.canopy?.hud && canopy.scene.fps > 0`), 120000, 'the valley');
  await js(`canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await js(`canopy.hud.logbook.open('today')`);
  await sleep(700);
  await shot('game-first-day-720');
  await js(`canopy.hud.logbook.close(); canopy.hud.hidePause()`);

  // Two seasons on.
  await js(`(${live})(0.6, 24); for (const id of ['bare_banks', 'tumbled_slope', 'house_field', 'travelling_stone', 'pine_wood', 'many_trunks']) (${solve})(id, 20, id === 'house_field'); (${trip})('dawn_count', 0);
    (() => { const e = canopy.hud.expedition, b = e.logbook; canopy.sim.day = 24; canopy.scene.syncFromSim(); for (const id of ['hermit_thrush', 'moose', 'fisher', 'luna_moth', 'common_loon']) if (b.level(b.entry(id, 'fauna')) === 'unknown') { e.sightings.note({ kind: 'fauna', id, day: 23, season: 'summer', hour: 7, habitat: 'hardwood', elevationM: 400, x: 9, z: 9 }, e.guide.sheet(id).marks.slice(0, 2).map((m) => m.id)); break; }
      e.observe({ kind: 'flora', id: 'sugar_maple', day: 20, season: 'summer', hour: 11, habitat: 'hardwood', elevationM: 400, x: 12, z: 12 }); window.newcomer = b.entries.find((x) => x.group === 'wildflower' && b.level(x) === 'unknown').id; canopy.hud.toolbar.sync(); })()`);
  await js(`canopy.hud.logbook.open('skills'); canopy.hud.logbook.close(); canopy.hud.hidePause()`);

  const KEYS = { Slash: ['/', 191] };
  const press = async (code) => {
    if (!KEYS[code]) return cdp.press(code);
    for (const t of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type: t, key: KEYS[code][0], code, windowsVirtualKeyCode: KEYS[code][1] });
  };
  const rows = [];
  for (const q of QUESTIONS) {
    await js(`canopy.hud.logbook.close(); canopy.hud.hidePause(); canopy.hud.notices.queue.clear()`);
    // The day it was last open decides where it opens; the page it was left at is Nature.
    await js(`canopy.hud.logbook.at = { route: 'nature', sheet: 0, focus: null }; canopy.hud.logbook.day = canopy.scene.day - ${q.fresh ? 1 : 0}`);
    if (/ring round/.test(q.ask)) await js(`canopy.hud.noticeSign('halo')`);
    if (q.setup) await js(q.setup);
    await sleep(350);
    let ok = true;
    for (const [how, what] of q.steps) {
      if (how === 'key' && what === 'Escape' && q.on === '.pause') await js(`document.dispatchEvent(new Event('pointerlockchange'))`);
      else if (how === 'key') await press(what);
      else if (how === 'click') ok = (await js(`(() => { const b = document.querySelector(${JSON.stringify(`${q.on ? '' : '.lb-backdrop '}${what}`)}); b?.click(); return !!b; })()`)) && ok;
      else await cdp.send('Input.insertText', { text: what });
      await sleep(220);
    }
    const text = await js(`document.querySelector('${q.on ?? '.bk-paper'}').textContent.replace(/\\s+/g, ' ')`);
    const found = q.answer === 'newcomer' ? text.includes(await js(`canopy.hud.expedition.logbook.entry(newcomer).name`)) && (await js(`canopy.hud.logbook.route`)).startsWith('entry:') : q.answer.test(text);
    check(`${q.ask}`, ok && found, `${q.steps.length} ${q.steps.length === 1 ? 'step' : 'steps'}, before ${q.before ?? 'no answer'}`);
    if (!ok || !found) console.log('     at', await js(`canopy.hud.logbook.route`), '|', text.slice(0, 160));
    rows.push({ ask: q.ask, before: q.before, after: q.steps.length, answered: ok && found });
  }
  writeFileSync(join(out, 'questions.json'), JSON.stringify(rows, null, 1));
  const both = rows.filter((r) => r.before !== null);
  const mean = (list) => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1);
  console.log(`    ${rows.length} questions. Before: ${both.length} answered, ${mean(both.map((r) => r.before))} steps on average. Now: ${rows.filter((r) => r.answered).length} answered, ${mean(rows.map((r) => r.after))}.`);

  // A book in use: leafed through already, with one thing come since.
  await js(`(${leafThrough})(canopy.hud.logbook); canopy.hud.hidePause(); canopy.hud.noticeSign('smoke')`);
  const drawn = () => waitFor(() => js(`![...document.querySelectorAll('.lb-spread canvas[data-sketch]:not([data-drawn])')].some((c) => c.clientWidth)`), 10000, 'the drawings');
  for (const [w, h] of [[1920, 1080], [1280, 720]]) {
    await size(w, h);
    for (const [name, route] of [['today', 'today'], ['nature', 'nature'], ['reach', 'place:reach'], ['brook', 'brook']]) {
      await js(`canopy.hud.logbook.open('${route}')`);
      if (name === 'nature') await shot(`game-nature-at-once-${h}`);
      await drawn();
      await sleep(400);
      await shot(`game-${name}-${h}`);
    }
    await js(`document.querySelector('.bk-help').click()`);
    await sleep(500);
    await shot(`game-keys-${h}`);
    await js(`canopy.hud.hidePause()`);
  }
  // A page turning, caught halfway.
  await js(`canopy.hud.logbook.open('nature')`);
  await sleep(600);
  await js(`(() => { canopy.hud.logbook.open('places'); const a = document.querySelector('.bk-leaf').getAnimations()[0]; if (a) { a.pause(); a.currentTime = 105; } })()`);
  await sleep(300);
  await shot('game-turning-720');
  const ours = errors.filter((x) => !/AudioContext encountered an error from the audio device/.test(x));
  check('no console errors', !ours.length, ours.slice(0, 3).join(' | '));
}

main()
  .catch((e) => { console.error(e); failed++; })
  .finally(() => { cleanup(); process.exit(failed ? 1 : 0); });
