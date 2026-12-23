/** What the book must do whichever page it is open at: finding, going back, keys, words, what is new. Run in the viewer over a full book. */
export async function checks(cdp, check, sleep) {
  const js = (code) => cdp.eval(code);
  const route = () => js('viewer.book.route');
  const text = () => js(`document.querySelector('.bk-paper').textContent`);
  const press = (...keys) => keys.reduce((p, k) => p.then(() => cdp.press(k)), Promise.resolve());
  const click = (selector) => js(`(() => { const b = document.querySelector(${JSON.stringify(selector)}); b?.click(); return !!b; })()`);
  const type = async (words) => {
    await js(`viewer.book.isOpen || viewer.book.open()`);
    await js(`document.querySelector('.lb-search input').focus()`);
    await js(`(() => { const i = document.querySelector('.lb-search input'); i.value = ${JSON.stringify(words)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  };
  console.log('Finding things');
  for (const [words, sort, to] of [['sugar maple', 'Tree', 'entry:flora:sugar_maple'], ['old farm', 'Place', 'place:farm'], ['no shade', 'Mystery', 'case:bare_banks'], ['two norths', 'Lesson', 'lessons:compass/declination'], ['coppice', 'Word', 'words:Coppice'], ['lilac deed', 'Maren’s page', 'letters:house_field'], ['big night', 'Moment', 'year:big_night'], ['dawn count', 'Field trip', 'trip:dawn_count']]) {
    await type(words);
    const found = await js(`[...document.querySelectorAll('.bk-results button')].map((b) => [b.querySelector('i').textContent, b.dataset.go])`);
    check(`“${words}” finds its ${sort.toLowerCase()}`, found.some(([s, r]) => s === sort && r === to), found.slice(0, 3).map((f) => f.join(' ')).join('; '));
  }
  await type('tent');
  check('a key can be found by what it does', await js(`[...document.querySelectorAll('.bk-results li')].some((l) => /K/.test(l.querySelector('kbd')?.textContent ?? ''))`));
  const hidden = await js(`(() => { const b = canopy.hud.expedition.logbook, e = b.entries.find((e) => e.kind !== 'place' && b.level(e) === 'unknown' && e.name.length > 8 && !canopy.hud.expedition.tools.has('kit')) ?? b.entries.find((e) => (e.kind === 'fauna') && b.level(e) === 'unknown'); return { name: e.name, latin: e.latin }; })()`);
  await type(hidden.name);
  check('searching for something unfound gives nothing away', !(await text()).includes(hidden.latin ?? '???') && !(await js(`[...document.querySelectorAll('.bk-results b')].some((b) => b.textContent === ${JSON.stringify(hidden.name)})`)), hidden.name);
  // Nothing unfound may be named on any page.
  const leaks = await js(`(() => {
    const e = canopy.hud.expedition, b = e.logbook, names = b.entries.filter((x) => (x.kind === 'fauna' || x.kind === 'flora') && b.level(x) === 'unknown' && x.latin).map((x) => x.latin), out = [];
    for (const r of ['today', 'mysteries', 'nature', 'kinds:all', 'kinds:tree', 'kinds:bird', 'year', 'places', 'place:reach', 'here', 'brook', 'skills', 'trips', 'lessons:tracks', 'words', 'own']) { viewer.book.open(r); const t = document.querySelector('.lb-spread').textContent; for (const n of names) if (t.includes(n)) out.push(r + ': ' + n); }
    return out; })()`);
  check('no page gives the name of anything not yet found', !leaks.length, leaks.slice(0, 4).join(', '));

  console.log('Getting about');
  await js(`viewer.book.close(); viewer.book.load(viewer.book.serialize()); viewer.book.open('place:farm')`);
  await click('.bk-strip [data-go^="entry:"]');
  const entry = await route();
  await click('.lb-dates [data-go^="case:"]');
  const answered = await route();
  await click('.bk-found ~ .bk-reward [data-go^="place:"]');
  const next = await route();
  check('a place leads to a find, the find to its question, the question to the next place', /^entry:evidence/.test(entry) && /^case:/.test(answered) && /^place:/.test(next), [entry, answered, next].join(' → '));
  await press('Backspace');
  const one = await route();
  await click('.lb-back');
  const two = await route();
  await press('Backspace');
  check('Back retraces it, across sections', one === answered && two === entry && (await route()) === 'place:farm', [one, two, await route()].join(' → '));
  await press('Digit3');
  check('3 opens Nature, and says so', (await route()) === 'nature' && /^Nature/.test(await js(`document.querySelector('.lb-book [aria-live]').textContent`)) && (await js(`document.querySelector('.lb-tabs [aria-current]').textContent`)).startsWith('Nature'));
  const KEY = { ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40], PageDown: ['PageDown', 34], Slash: ['/', 191], Backspace: ['Backspace', 8] };
  const tap = async (code) => {
    const [key, vk] = KEY[code];
    for (const t of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type: t, key, code, windowsVirtualKeyCode: vk });
  };
  await tap('ArrowRight');
  await tap('ArrowRight');
  await press('Enter');
  await js(`document.activeElement.dataset.go && document.activeElement.click()`);
  const list = await route();
  check('arrows and Enter open a kind', /^kinds:/.test(list), list);
  await js(`viewer.book.open('kinds:all')`);
  await tap('PageDown');
  check('Page Down turns over', /^2 of/.test(await js(`document.querySelector('.lb-pager span').textContent`)));
  await tap('Slash');
  check('/ goes to the search', await js(`document.activeElement === document.querySelector('.lb-search input')`));
  await type('maple');
  await press('Escape');
  check('Esc leaves the search for the page before it', (await route()) === 'kinds:all' && (await js(`viewer.book.isOpen && !document.querySelector('.lb-search input').value`)), await route());
  await press('Escape');
  check('Esc closes the book', !(await js('viewer.book.isOpen')));
  await js(`viewer.book.open()`);
  check('and it opens again where it was left', (await route()) === 'kinds:all');
  await js(`viewer.book.close(); viewer.at.day++; viewer.book.open()`);
  check('on a new day it opens at Today', (await route()) === 'today');
  await press('KeyJ');
  const brook = await route();
  await press('KeyJ');
  check('J turns to the brook, and closes the book from there', brook === 'brook' && !(await js('viewer.book.isOpen')));

  console.log('Words, and what is new');
  await js(`viewer.book.open('case:bare_banks')`);
  await click('.bk-word');
  const gloss = await js(`document.querySelector('.bk-gloss')?.textContent`);
  await press('Escape');
  check('a word opens its meaning in place, and Esc puts it away', !!gloss && (await js(`viewer.book.isOpen && !document.querySelector('.bk-gloss')`)), gloss?.slice(0, 60));
  await js(`viewer.book.close(); viewer.met.signs.push('sound'); viewer.book.open('today')`);
  const tab = (id) => js(`/new/.test(document.querySelector('.lb-tabs .${id}').getAttribute('aria-label') ?? '')`);
  const marked = await tab('skills');
  await js(`viewer.book.open('skills')`);
  const led = await js(`[...document.querySelectorAll('.bk-new')].map((d) => d.closest('[data-go]')?.dataset.go).join()`);
  await js(`viewer.book.open('today')`);
  check('a tab loses its mark once opened, and the list goes on pointing the way', !(await tab('skills')) && /lessons:weather/.test(led), led);
  await js(`canopy.hud.expedition.observe({ kind: 'flora', id: 'sugar_maple', day: 47, season: 'winter', hour: 11, habitat: 'hardwood', elevationM: 400, x: 12, z: 12 }); viewer.book.open('today')`);
  check('what the player writes down is not marked as news to them', !(await tab('nature')));
  await js(`viewer.book.open('lessons:weather/sound'); viewer.book.open('today')`);
  const still = await js(`(() => { const n = document.querySelector('.bk-also'); return !!n && /falls sound/.test(n.textContent); })()`);
  check('something new is marked until it has been looked at', marked && !still);
  check('the book comes back from its save just as it was', await js(`(() => { const a = viewer.book.serialize(); viewer.book.load(a); return viewer.book.serialize() === a; })()`));
  let heard = await js(`(() => { window.heard = 0; window.addEventListener('keydown', () => window.heard++); return true; })()`);
  await press('KeyW');
  heard = await js('window.heard');
  await press('Tab');
  check('keys stay out of the game while it is open, and Tab closes it', heard === 0 && !(await js('viewer.book.isOpen')));

  console.log('Arguing');
  await js(`viewer.book.open('case:never_cut')`);
  await js(`(() => { const e = canopy.hud.expedition, c = e.cases.get('never_cut'), p = canopy.scene.terrain.land.place('ravine'); for (const k of c.clues) if (!k.startsWith('survey:')) { const x = e.logbook.entry(k); e.observe({ kind: x.kind, id: x.id, day: 47, season: 'winter', hour: 12, habitat: 'hemlock_ravine', elevationM: 400, x: p.x, z: p.z }); } for (const { task } of e.survey('never_cut')) if (task.act) for (let i = 0; i < (task.n ?? 1); i++) e.measure({ act: task.act, value: 31 + i * 40, distanceM: 2, day: 47, season: 'winter', hour: 12, habitat: 'hemlock_ravine', elevationM: 400, x: p.x + i * 6, z: p.z }); viewer.book.render(); window.right = c.hypotheses.find((h) => h.correct).id; window.wrong = c.hypotheses.find((h) => !h.correct && c.clues.some((k) => h.contradictedBy.includes(k))).id; })()`);
  await js(`document.querySelector('[data-act="idea"][data-arg="' + wrong + '"]').click()`);
  for (let i = 0; i < 8; i++) await js(`document.querySelectorAll('.lb-clue[data-act="pin"]')[${i}]?.click()`);
  await sleep(200);
  await click('[data-act="argue"]');
  await sleep(300);
  await cdp.screenshot('full-case-wrong-720');
  check('a wrong idea is answered on the same page', await js(`!!document.querySelector('.lb-verdict.wrong')`));
  const spill = await js('viewer.overflow()');
  check('with room for the answer', !spill.length, spill.join());
  await js(`document.querySelector('[data-act="idea"][data-arg="' + right + '"]').click()`);
  await click('[data-act="argue"]');
  await sleep(300);
  await cdp.screenshot('full-case-right-720');
  check('the right one brings Maren’s page beside it', await js(`!!document.querySelector('.lb-verdict.solved') && !!document.querySelector('.lb-letter')`));
}
