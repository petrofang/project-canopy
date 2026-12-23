/** A specimen's own pages: what the player has seen of it, and for a tree, what is known of how it lives. */
import { rankTrees } from '../../sim/Diagnostics';
import { TREE_RECORDS } from '../../sim/TreeSpecies';
import { GROUPS, HABITAT_LABEL, type CatalogueEntry, type EntryLevel } from '../../nature/Logbook';
import type { HabitatId } from '../../nature/types';
import { elevationBar, hourDial, seasonWheel } from '../logbook/charts';
import type { Desk, Spread } from './Desk';
import { esc, go, LEVEL_LABEL, meter, plural, sourcesLine, when } from './html';
import { lessonRoute, lessonsAbout } from './lessons';
import type { Route } from './route';
import { whereabouts } from './whereabouts';

const percent = (v: number) => `${Math.round(v * 100)}%`;

type Trail = Array<[string, Route | null]>;

const groupLabel = (e: CatalogueEntry) => GROUPS.find((g) => g.id === e.group)?.label ?? e.group;
const treeOf = (e: CatalogueEntry) => (e.kind === 'flora' ? TREE_RECORDS.find((t) => t.id === e.id) : undefined);

function habitats(desk: Desk, e: CatalogueEntry): string {
  const seen = desk.ctx.expedition.logbook.dataFor(e)?.habitats ?? {};
  const all = [...new Set([...e.habitats, ...(Object.keys(seen) as HabitatId[])])];
  return `<ul class="lb-habitats">${all.map((h) => `<li>${go(`kinds:all@${h}`, `${esc(HABITAT_LABEL[h])}${seen[h] ? ` <b>${seen[h]}</b>` : ''}`, seen[h] ? 'seen' : '', `title="${seen[h] ? `Seen here ${seen[h]} times` : 'Not seen here yet'}"`)}</li>`).join('')}</ul>`;
}

/** Turns between the two spreads a tree has. */
function faces(e: CatalogueEntry, on: 'entry' | 'tree'): string {
  const t = treeOf(e);
  if (!t) return '';
  const tab = (route: Route, text: string, active: boolean) => go(route, text, active ? 'active' : '', active ? 'aria-current="true"' : '');
  return `<div class="bk-faces">${tab(`entry:${e.key}`, 'What you have seen', on === 'entry')}${tab(`tree:${t.id}`, 'How it lives', on === 'tree')}</div>`;
}

export function entryPage(desk: Desk, e: CatalogueEntry, crumbs: Trail, history: string, prints: string): Spread {
  const { expedition } = desk.ctx;
  const { logbook } = expedition;
  const level = logbook.level(e);
  if (level === 'unknown') {
    const named = desk.named(e);
    return {
      crumbs,
      left: `<canvas class="lb-plate" data-sketch="${esc(e.key)}" data-faint="1"></canvas><h2 class="lb-name" tabindex="-1">${named ? esc(e.name) : 'Not yet found'}</h2><p class="lb-quiet">${esc(groupLabel(e))}</p>${named ? faces(e, 'entry') : ''}`,
      right: `<h2>Where to look</h2><p class="lb-hint">${esc(logbook.hint(e))}</p>${e.habitats.length ? `<h3>Habitats to try</h3>${habitats(desk, e)}` : ''}
        <p>${named ? 'You carry its seedlings, but have not yet looked closely at one growing here.' : 'Look closely at it and this page fills in: what it is, how to know it again, and what it says about the ground it stands on.'}</p>`,
    };
  }
  const d = logbook.dataFor(e)!;
  const req = logbook.requirement(e);
  const means = e.kind === 'evidence' ? 'What it means' : e.kind === 'sky' ? 'When to look' : 'What it tells you';
  const states = Object.entries(d.states).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, n]) => `${esc(s)}${n > 1 ? ` ×${n}` : ''}`).join(', ');
  const unlocks = e.unlocks.map((u) => {
    const open = level === 'known' || (u.level === 'studied' && level === 'studied');
    return open ? `<div class="lb-fact"><h3>${esc(u.title)}</h3><p>${desk.words.text(u.text)}</p></div>` : `<div class="lb-fact locked"><h3>${esc(u.title)}</h3><p>Opens once this is ${u.level}.</p></div>`;
  }).join('');
  const reached = (l: EntryLevel) => l === 'found' || level === 'known' || (l === 'studied' && level === 'studied');
  const ladder = (['found', 'studied', 'known'] as const).map((l) => `<li class="${reached(l) ? 'done' : ''}">${LEVEL_LABEL[l]}</li>`).join('');
  const caution = e.caution ? `<p class="${e.kind === 'evidence' ? 'lb-apart' : 'lb-caution'}"><b>${e.kind === 'evidence' ? 'Telling it apart' : 'Take care'}.</b> ${desk.words.text(e.caution)}</p>` : '';
  const rows: Array<[string, string]> = [['First', `${esc(when(d.first))}`], ...(d.count > 1 ? [['Last', esc(when(d.last))] as [string, string]] : [])];
  if (states) rows.push(['Noted', states]);
  if (e.kind !== 'sky') rows.push(['Where', whereabouts(desk, d.sites)]);
  const t = treeOf(e);
  if (t) rows.push(['Likes', `pH ${t.soilPh[0].toFixed(1)} to ${t.soilPh[1].toFixed(1)}; moisture ${percent(t.moistureRange[0])} to ${percent(t.moistureRange[1])}; ${esc(t.shadeTolerance)} of shade`]);
  const cases = expedition.openCases.filter((c) => c.clues.includes(e.id) && (expedition.cases.state(c.id).solved?.clues.includes(e.id) || (!expedition.cases.state(c.id).solved && logbook.isFound(e.id, c.place))));
  if (cases.length) rows.push(['Evidence', cases.map((c) => go(`case:${c.id}`, `“${esc(c.title)}”`, 'bk-link')).join(', ')]);
  const lessons = [...lessonsAbout(e.key, desk.ctx.lessons()), ...(e.group === 'moss' ? desk.ctx.lessons().filter((l) => l.key === 'sky/moss') : [])];
  if (lessons.length) rows.push(['Lesson', lessons.map((l) => go(lessonRoute(l.key), esc(l.title), 'bk-link')).join(', ')]);
  return {
    crumbs,
    left: `<canvas class="lb-plate" data-sketch="${esc(e.key)}"></canvas>
      <h2 class="lb-name" tabindex="-1" ${desk.item(`e:${e.key}:${level}`)}>${esc(e.name)} ${e.latin ? `<i>${esc(e.latin)}</i>` : ''}</h2>${faces(e, 'entry')}
      <p>${desk.words.text(e.fieldMarks)}</p>${caution}${e.indicates ? `<h3>${means}</h3><p>${desk.words.text(e.indicates)}</p>` : ''}${prints}`,
    right: `<header class="lb-head"><ol class="lb-ladder">${ladder}</ol><span class="lb-quiet">${plural(d.count, 'record')}, ${plural(d.days, 'day')}</span></header>
      <div class="lb-charts"><figure>${seasonWheel(d, e.seasons)}<figcaption>Seasons</figcaption></figure><figure>${hourDial(d, e.active)}<figcaption>Hours</figcaption></figure>${e.kind === 'sky' ? '' : `<figure>${elevationBar(d, desk.ctx.elevationRange)}<figcaption>Height</figcaption></figure><figure><div class="bk-sheet"></div><figcaption>Where</figcaption></figure>`}</div>
      ${e.habitats.length ? habitats(desk, e) : ''}
      <dl class="lb-dates">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}${history}</dl>${unlocks}
      ${req.next ? `<div class="lb-next">${meter(req.progress)}<p><b>To know it better.</b> ${esc(req.advice.slice(0, 2).join(' '))}</p></div>` : ''}${sourcesLine(e.sources, e.verified)}`,
  };
}

/** A bar marking a stretch of some scale, for soil and light. */
const range = (label: string, from: number, to: number, lo: number, hi: number, said: string): string =>
  `<div class="bk-range"><dt>${label}</dt><dd><i><i style="left:${((from - lo) / (hi - lo)) * 100}%;width:${((to - from) / (hi - lo)) * 100}%"></i></i>${said}</dd></div>`;

/** What is known of a native tree: its leaf, bark and form, its ground, its neighbours and its history here. */
export function treePage(desk: Desk, e: CatalogueEntry, crumbs: Trail): Spread {
  const t = treeOf(e)!;
  const tile = desk.ctx.tile();
  const fit = tile && tile.terrain !== 'stream' ? rankTrees(tile).find((r) => r.id === t.id) : undefined;
  const stands = desk.ctx.census()[t.id] ?? 0;
  const planted = desk.ctx.sim.tiles.reduce((n, q) => n + q.plants.filter((p) => p.speciesId === t.id).length, 0);
  const checked = new Set(t.verified);
  const tick = (field: string) => (checked.has(field) ? ' <span class="lb-verified" title="Checked against the source">✓</span>' : '');
  const here = fit ? `<p class="bk-pencil">${percent(fit.score)} suited to the ground you are standing on${fit.limitingFactor && fit.score < 0.99 ? `, held back by the ${fit.limitingFactor === 'ph' ? 'acidity' : fit.limitingFactor === 'sunlight' ? 'light' : 'moisture'}` : ''}.</p>` : '';
  const para = (title: string, text: string, field = '') => `<h3>${title}</h3><p>${desk.words.text(text)}${field ? tick(field) : ''}</p>`;
  return {
    crumbs: [...crumbs.slice(0, -1), [e.name, `entry:${e.key}`], ['How it lives', null]],
    left: `<canvas class="lb-plate specimen" data-specimen="${esc(t.look.leaf)}" aria-hidden="true"></canvas>
      <h2 class="lb-name tree-name" tabindex="-1">${esc(t.name)} <i>${esc(t.latin)}</i></h2>${faces(e, 'tree')}
      <dl class="bk-marks"><dt>Form</dt><dd>${esc(t.habit)}${tick('habit')}</dd><dt>Leaf</dt><dd>${esc(t.leaf)}${tick('leaf')}</dd><dt>Bark</dt><dd>${esc(t.bark)}${tick('bark')}</dd></dl>`,
    right: `<p class="lb-quiet">${t.type === 'conifer' ? 'Conifer' : 'Broadleaf'}, ${t.evergreen ? 'evergreen' : 'deciduous'}. To ${t.matureHeightM} m, and ${t.maxAgeYears} years. ${stands ? `${stands} in this valley${planted ? `, and ${planted} you planted` : ''}.` : planted ? `${planted} you planted.` : ''}</p>
      <dl class="bk-ranges">${range('Acidity', t.soilPh[0], t.soilPh[1], 3.5, 8.5, `pH ${t.soilPh[0].toFixed(1)} to ${t.soilPh[1].toFixed(1)}`)}${range('Moisture', t.moistureRange[0], t.moistureRange[1], 0, 1, `${percent(t.moistureRange[0])} to ${percent(t.moistureRange[1])}`)}<div class="bk-range"><dt>Shade</dt><dd>${esc(t.shadeTolerance)}${tick('shadeTolerance')}</dd></div><div class="bk-range"><dt>Growth</dt><dd>${esc(t.growthRate)}, full effect in ${t.growthDays} days</dd></div></dl>${here}
      ${para('What it tells you', t.indicates, 'indicates')}${para('Where it grows', t.siteText, 'siteText')}${para('In the soil', t.litterEffect, 'litterEffect')}${para('Among other trees', t.succession, 'succession')}${para('Its history here', t.history)}${sourcesLine(t.source, checked.size > 0).replace('checked against its source', 'where marked, checked against its source')}`,
  };
}
