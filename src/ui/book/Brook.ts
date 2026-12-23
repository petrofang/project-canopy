/** The brook of the reach: how it is, from top to bottom, what lives in it, and in the restoration challenge what is asked. */
import { FAUNA, type WatershedSim } from '../../sim/WatershedSim';
import type { FaunaSpecies, Tile } from '../../sim/Types';
import type { Desk, Spread } from './Desk';
import { esc, go, meter, plural } from './html';

/** What was asked for, nearest due first, with those already met told in a line. `limit` leaves the rest for the brook's page. */
export function objectivesHtml(desk: Desk, limit = Infinity): string {
  const { sim } = desk.ctx;
  const all = sim.objectiveProgress();
  const active = all.filter((p) => p.state.status === 'active').sort((a, b) => a.daysLeft - b.daysLeft);
  const done = all.filter((p) => p.state.status === 'complete');
  const failed = all.filter((p) => p.state.status === 'failed');
  const rows = active.slice(0, limit).map((p) => {
    const holding = p.def.sustainDays && p.progress >= 1 ? `holding, ${p.state.streak ?? 0} of ${p.def.sustainDays} days` : '';
    const due = p.daysLeft < 0 ? 'overdue' : `${plural(p.daysLeft, 'day')} left`;
    return `<li><b>${esc(p.def.title)}</b><span class="${p.daysLeft < 6 ? 'soon' : ''}">${holding || due}</span><p>${esc(p.def.description)}</p><i class="lb-meter"><i style="width:${Math.round(p.progress * 100)}%"></i></i></li>`;
  }).join('');
  const past = [
    done.length ? `<p class="bk-met">✓ ${done.map((p) => esc(p.def.title)).join(', ')}</p>` : '',
    failed.length ? `<p class="bk-missed">Too late for: ${failed.map((p) => esc(p.def.title)).join(', ')}</p>` : '',
  ].join('');
  return `<section class="bk-goals"><header><h2>What the brook needs</h2><span class="lb-quiet">${limit < active.length ? go('brook', `all ${all.length}, and the readings`, 'bk-link') : `${sim.stars} of ${all.length} met`}</span></header><ul>${rows}</ul>${past}</section>`;
}

/** Readings from the top of the reach to the bottom, on one strip of paper. `brief` leaves the explanation to the label. */
function profile(sim: WatershedSim, brief = false): string {
  const path = sim.streamPath;
  const [w, left, right] = [560, 92, 8];
  const x = (i: number) => left + (i / (path.length - 1)) * (w - left - right);
  const band = (y: number, h: number, label: string, unit: string, value: (t: Tile) => number, lo: number, hi: number, good: [number, number]) => {
    const at = (v: number) => y + h - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * h;
    const line = path.map((t, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${at(value(t)).toFixed(1)}`).join('');
    const first = value(path[0]);
    const last = value(path[path.length - 1]);
    const say = (v: number) => (hi > 5 ? v.toFixed(0) : v.toFixed(1));
    return `<g><rect class="good" x="${left}" y="${at(good[1])}" width="${w - left - right}" height="${Math.max(1, at(good[0]) - at(good[1]))}"/><path class="base" d="M${left},${y + h}H${w - right}"/><path class="line" d="${line}"/>
      <text class="name" x="0" y="${y + h * 0.42}">${label}</text><text x="0" y="${y + h * 0.42 + 15}">${unit}</text><text class="end" x="${left - 6}" y="${at(first) + 4}">${say(first)}</text><title>${label}: ${say(first)} at the top, ${say(last)} at the bottom</title></g>`;
  };
  const marks = path.map((t, i) => {
    const banks = sim.neighbors(t).filter((n) => n.terrain !== 'stream');
    const planted = banks.reduce((n, b) => n + b.plants.length, 0);
    const weed = banks.some((b) => b.invasive > 0);
    return `<g transform="translate(${x(i).toFixed(1)},168)">${planted ? `<path class="plant" d="M0 9V1M0 5q-5 0-5-5 5 0 5 5zM0 3q5 0 5-5-5 0-5 5z"/>` : '<path class="bare" d="M-2 9h4"/>'}${t.hasRiffle ? '<path class="stone" d="M-5 21q2-5 5 0 2-5 5 0z"/>' : ''}${t.hasDam ? '<path class="dam" d="M-5 16h10M-5 19h10M-5 22h10"/>' : ''}${weed ? '<path class="weed" d="M-3 26l6 6M3 26l-6 6"/>' : ''}</g>`;
  }).join('');
  const below = [
    sim.tiles.some((t) => t.plants.length) ? '<span class="plant">planted banks</span>' : '', path.some((t) => t.hasRiffle) ? '<span>riffles</span>' : '',
    path.some((t) => t.hasDam) ? '<span>dams</span>' : '', sim.tiles.some((t) => t.invasive > 0) ? '<span class="weed">knotweed</span>' : '',
  ].filter(Boolean);
  const about = `From the top of the reach, on the left, down to the bottom. The green bands are where it could be healthy. Warmth and oxygen are for high summer, which decides who can live here.`;
  const drawn = below.length ? 206 : 166;
  return `<figure class="bk-profile${brief ? ' brief' : ''}"><svg viewBox="0 0 ${w} ${drawn}" role="img" aria-label="Temperature, oxygen and silt along the brook. ${about}">
    ${band(6, 42, 'Warmth', '°C in July', (t) => t.water!.summerC, 8, 26, [8, 16])}${band(60, 42, 'Oxygen', 'mg/L then', (t) => t.water!.summerDO, 3, 12, [7.5, 12])}${band(114, 42, 'Silt', '0 to 1', (t) => t.water!.turbidity, 0, 1, [0, 0.3])}${below.length ? marks : ''}</svg>
    ${brief ? '' : `<figcaption>${about}${below.length ? ` Below: ${below.join(', ')}.` : ' Nothing is planted along it yet.'}</figcaption>`}</figure>`;
}

const TOLERANCE: Record<FaunaSpecies['tolerance'], string> = { sensitive: 'asks for cold, clear water', facultative: 'gets by in fair water', tolerant: 'puts up with almost anything' };

function animals(desk: Desk): string {
  const { sim, expedition } = desk.ctx;
  const { faunaCounts } = sim.health();
  return `<ul class="bk-lives">${FAUNA.map((f) => {
    const n = faunaCounts[f.id] ?? 0;
    const e = expedition.logbook.entry(f.id, 'fauna');
    const met = !!e && expedition.logbook.level(e) !== 'unknown';
    // The challenge names its animals in what it asks for; elsewhere a name has to be earned.
    const known = met || (sim.flags.objectives && (n > 0 || sim.sighted.includes(f.id)));
    const where = n ? `in ${plural(n, 'reach', 'reaches')}` : 'not here now';
    const name = known ? (met ? go(`entry:${e!.key}`, esc(f.name), 'bk-link') : esc(f.name)) : n ? 'Somebody you have not named' : 'Not met yet';
    return `<li class="${n ? 'here' : ''} ${known ? '' : 'unknown'} ${f.tolerance}"><b>${name}</b><span>${known || n ? where : ''}</span><i>${TOLERANCE[f.tolerance]}</i></li>`;
  }).join('')}</ul>`;
}

const GRADES: Record<string, string> = { A: 'Thriving', B: 'On the mend', C: 'Uneasy', D: 'Poorly', F: 'In trouble' };

export function brookPage(desk: Desk): Spread {
  const { sim } = desk.ctx;
  const h = sim.health();
  const weed = sim.tiles.filter((t) => t.invasive > 0).length;
  const dams = sim.streamPath.filter((t) => t.hasDam).length;
  const notes = [...sim.log].reverse().filter((e) => e.kind !== 'action').slice(0, sim.flags.objectives ? 2 : 7);
  const readings = [
    ['Water today', `${h.meanTempC.toFixed(1)} °C`], ['In high summer', `${h.summerTempC.toFixed(1)} °C`], ['Oxygen then', `${h.summerDO.toFixed(1)} mg/L`], ['Silt', h.meanTurbidity.toFixed(2)],
    ...(weed ? [['Knotweed', plural(weed, 'patch', 'patches')]] : []), ...(dams ? [['Beaver dams', String(dams)]] : []),
  ];
  const crowded = sim.flags.objectives && sim.objectiveProgress().filter((p) => p.state.status === 'active').length > 4;
  const diary = notes.length && !crowded ? `<h2>Notes on the brook</h2><ul class="bk-diary">${notes.map((e) => `<li class="${e.kind}"><span>Day ${e.day}</span>${esc(e.message)}</li>`).join('')}</ul>` : '';
  const goals = sim.flags.objectives ? objectivesHtml(desk) : '';
  return {
    crumbs: [['The Cut-Over Reach', 'place:reach'], ['The brook', null]],
    left: `<header class="bk-health"><h2 tabindex="-1">The brook</h2>${meter(h.score / 100)}<p><i>${GRADES[h.grade] ?? ''}</i> <span class="lb-quiet">${h.score} of 100</span></p></header>
      <div class="bk-reach${goals ? ' brief' : ''}"><div><dl class="bk-readings">${readings.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <p>Shade cools it, stones give it air, and roots hold the banks.</p><p class="lb-quiet">${go('place:reach', 'What else was found here', 'bk-link')}. The readings are traced on the map: press it to unfold.</p></div><div class="bk-sheet"></div></div>${profile(sim, !!goals)}${goals ? `<h2>Who lives in it</h2>${animals(desk).replace('bk-lives', 'bk-lives brief')}` : ''}`,
    right: goals ? `${goals}${diary}` : `<h2>Who lives in it</h2>${animals(desk)}${diary}`,
  };
}
