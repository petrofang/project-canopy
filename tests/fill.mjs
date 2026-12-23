// Fills a game with what months of playing would: records, answered questions, finished field trips. Each is the source of a
// function to be run in the page, where `canopy` is. Shared by the tours and the book viewer.

/** Fills the logbook as months of walking would. `share` leaves some of it unmet. Runs in the page. */
export const live = `(share, days) => {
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
export const solve = `(id, day = 3, wrongFirst = false) => {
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
export const trip = `(id, day) => {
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

/** Leafs through a book as its owner would have by now, so that only what comes afterwards is new. */
export const leafThrough = `(book) => {
  for (const page of ['mysteries', 'letters', 'nature', 'year', 'places', 'skills', 'trips', 'own', ...['compass', 'map', 'sky', 'weather', 'tracks', 'camera'].map((g) => 'lessons:' + g), 'today']) book.open(page);
  book.close();
}`;
