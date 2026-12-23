import { fieldGuide, rankTrees, soilCore, waterQualityLabel } from '../sim/Diagnostics';
import { FAUNA, GRID_SIZE, getFlora, type WatershedSim } from '../sim/WatershedSim';
import { TREE_RECORDS } from '../sim/TreeSpecies';
import { drawSpecimen, type LeafKind } from '../world/trees/LeafAtlas';
import { SEASON_LENGTH, dayOfSeason } from '../sim/Seasons';
import type { Tile } from '../sim/Types';
import type { SceneManager } from '../world/SceneManager';
import { OVERLAYS, overlayColor, type OverlayMode } from '../world/OverlayRamps';
import { HALF_EXTENT, TILE_SIZE, tileAt, tileCenterXZ } from '../world/TerrainMesh';

export type JournalPage = 'objectives' | 'survey' | 'here' | 'trees' | 'map' | 'almanac' | 'log' | 'controls';

const PAGES: Array<[JournalPage, string]> = [
  ['objectives', 'Objectives'],
  ['survey', 'Survey'],
  ['here', 'Here'],
  ['trees', 'Trees'],
  ['map', 'Map'],
  ['almanac', 'Almanac'],
  ['log', 'Log'],
  ['controls', 'Controls'],
];

const SEASON = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' } as const;

export class Journal {
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly sim: WatershedSim;
  private readonly scene: SceneManager;
  private page: JournalPage = 'objectives';
  private mapMode: OverlayMode = 'none';
  private tree = TREE_RECORDS[0].id;
  isOpen = false;
  onClose: (() => void) | null = null;
  /** Field notes on finding the way, shown under the log. */
  wayfinding: (() => string) | null = null;
  /** Weather, season and the great moments of the year. */
  almanac: (() => string) | null = null;

  constructor(parent: HTMLElement, sim: WatershedSim, scene: SceneManager) {
    this.sim = sim;
    this.scene = scene;
    this.root = document.createElement('div');
    this.root.className = 'journal-backdrop hidden';
    this.root.innerHTML = `
      <div class="journal">
        <nav>${PAGES.map(([id, label]) => `<button data-page="${id}">${label}</button>`).join('')}</nav>
        <div class="page"></div>
        <p class="journal-foot">Tab or Esc to close</p>
      </div>`;
    parent.appendChild(this.root);
    this.body = this.root.querySelector('.page')!;
    this.root.querySelectorAll<HTMLButtonElement>('[data-page]').forEach((b) =>
      b.addEventListener('click', () => {
        this.page = b.dataset.page as JournalPage;
        this.render();
      }),
    );
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  open(page?: JournalPage): void {
    if (page) this.page = page;
    this.isOpen = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.add('hidden');
    this.onClose?.();
  }

  toggle(page?: JournalPage): void {
    if (this.isOpen && (!page || page === this.page)) this.close();
    else this.open(page);
  }

  render(): void {
    if (!this.isOpen) return;
    this.root.querySelectorAll<HTMLButtonElement>('[data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === this.page));
    const s = this.sim.seasonInfo();
    const header = `<header><h1>Stream Survey</h1><span>Day ${this.sim.day} · ${SEASON[s.season]} ${dayOfSeason(this.sim.day)}/${SEASON_LENGTH} · ${this.scene.clock}</span></header>`;
    let content = '';
    switch (this.page) {
      case 'objectives':
        content = this.objectives();
        break;
      case 'survey':
        content = this.survey();
        break;
      case 'here':
        content = this.here();
        break;
      case 'trees':
        content = this.treesPage();
        break;
      case 'map':
        content = this.mapPage();
        break;
      case 'almanac':
        content = this.almanac?.() ?? '';
        break;
      case 'log':
        content = `<h2>Notes</h2><ul class="journal-log">${this.sim.log
          .slice(-60)
          .reverse()
          .map((e) => `<li class="log-${e.kind}"><span>Day ${e.day}</span>${e.message}</li>`)
          .join('')}</ul>${this.wayfinding?.() ?? ''}`;
        break;
      case 'controls':
        content = this.controls();
        break;
    }
    this.body.innerHTML = header + content;
    if (this.page === 'map') this.drawMap();
    if (this.page === 'trees') this.wireTrees();
  }

  private objectives(): string {
    if (!this.sim.flags.objectives) return '<h2>Objectives</h2><p class="muted">Sandbox expedition: no deadlines. Restore the valley at your own pace.</p>';
    const rows = this.sim
      .objectiveProgress()
      .map((p) => {
        const st = p.state.status;
        const mark = st === 'complete' ? '★' : st === 'failed' ? '✕' : '○';
        const sustain = p.def.sustainDays && st === 'active' && p.progress >= 1 ? ` · holding ${p.state.streak ?? 0}/${p.def.sustainDays} days` : '';
        const due = st === 'active' ? (p.daysLeft >= 0 ? `${p.daysLeft} days left` : 'overdue') : st === 'complete' ? `met on day ${p.state.day}` : `missed on day ${p.state.day}`;
        return `<li class="obj obj-${st}"><span class="mark">${mark}</span><div><b>${p.def.title}${p.def.final ? ' <em>final</em>' : ''}</b>
          <p>${p.def.description}</p><span class="muted">${due}${sustain}</span>
          <div class="bar"><i style="width:${Math.round(p.progress * 100)}%"></i></div></div></li>`;
      })
      .join('');
    return `<h2>Objectives <span class="muted">${this.sim.stars}/${this.sim.objectives.length} ★</span></h2><ul class="objective-list">${rows}</ul>`;
  }

  private survey(): string {
    const h = this.sim.health();
    const species = FAUNA.map((f) => {
      const n = h.faunaCounts[f.id] ?? 0;
      const seen = this.sim.sighted.includes(f.id) || n > 0;
      return `<li class="${n ? 'present' : seen ? 'seen' : 'unseen'} tol-${f.tolerance}"><b>${seen ? f.name : '— undocumented —'}</b>
        <span>${seen ? `<i>${f.latin}</i> · ${n ? `${n} reach${n > 1 ? 'es' : ''}` : 'not present'}` : f.tolerance}</span></li>`;
    }).join('');
    const w = this.sim.weather;
    const weather = [w.stormDays ? `thunderstorm (${w.stormDays}d)` : '', w.heatDays ? `heat wave (${w.heatDays}d)` : ''].filter(Boolean).join(', ') || 'settled';
    return `<h2>Watershed survey</h2>
      <div class="survey-grade"><b>${h.grade}</b><span>Health ${h.score}/100</span></div>
      <dl class="readings">
        <dt>Mean stream temp</dt><dd>${h.meanTempC.toFixed(1)} °C today, ${h.summerTempC.toFixed(1)} °C in high summer</dd>
        <dt>Dissolved O₂</dt><dd>${h.meanDO.toFixed(1)} mg/L today, ${h.summerDO.toFixed(1)} in high summer</dd>
        <dt>Turbidity</dt><dd>${h.meanTurbidity.toFixed(2)}</dd>
        <dt>Weather</dt><dd>${weather}</dd>
        <dt>Knotweed</dt><dd>${this.sim.tiles.filter((t) => t.invasive > 0).length} tiles</dd>
        <dt>Beaver dams</dt><dd>${this.sim.streamPath.filter((t) => t.hasDam).length}</dd>
      </dl>
      <h3>Indicator species</h3><ul class="species-list">${species}</ul>`;
  }

  private currentTile(): Tile | null {
    const p = this.scene.player.position;
    const cell = tileAt(p.x, p.z);
    return cell ? (this.sim.tile(cell[0], cell[1]) ?? null) : null;
  }

  private here(): string {
    const tile = this.currentTile();
    if (!tile) return '<h2>Here</h2><p class="muted">You are outside the survey reach. Walk back down into the valley.</p>';
    const g = fieldGuide(this.sim, tile);
    const list = (items: { name: string; detail: string }[], empty: string) =>
      items.length ? `<ul class="entries">${items.map((i) => `<li><b>${i.name}</b><span>${i.detail}</span></li>`).join('')}</ul>` : `<p class="muted">${empty}</p>`;
    const readings = tile.water
      ? `<dt>Water</dt><dd>${tile.water.tempC.toFixed(1)} °C · DO ${tile.water.dissolvedOxygen.toFixed(1)} · ${waterQualityLabel(tile.water)}</dd>
         <dt>Turbidity</dt><dd>${tile.water.turbidity.toFixed(2)} · flow ${tile.water.flow.toFixed(2)}</dd>`
      : (() => {
          const c = soilCore(tile);
          return `<dt>Soil</dt><dd>pH ${c.ph.toFixed(1)} (${c.phLabel.toLowerCase()})</dd><dt>Moisture</dt><dd>${c.moisturePct}% · organic ${c.organicPct}%</dd><dt>Sunlight</dt><dd>${c.sunlightPct}%</dd>`;
        })();
    return `<h2>${g.title}</h2><dl class="readings">${readings}</dl>
      <h3>Growing here</h3>${list(g.activeFlora, 'Nothing planted.')}
      <h3>Living here</h3>${list(g.activeFauna, 'No indicator species.')}
      <h3>Notes to self</h3><ul class="hints">${g.hints.map((h) => `<li>${h}</li>`).join('') || '<li>Conditions here are excellent.</li>'}</ul>`;
  }

  /** Native tree guide: researched habit, leaf, bark and what each species indicates, plus fit here. */
  private treesPage(): string {
    const r = TREE_RECORDS.find((t) => t.id === this.tree) ?? TREE_RECORDS[0];
    const tile = this.currentTile();
    const ranked = tile && tile.terrain !== 'stream' ? rankTrees(tile) : [];
    const fit = ranked.find((t) => t.id === r.id);
    const census = this.scene.landscape.forest.census();
    const planted = this.sim.tiles.reduce((n, t) => n + t.plants.filter((p) => p.speciesId === r.id).length, 0);
    const tabs = TREE_RECORDS.map((t) => {
      const score = ranked.find((x) => x.id === t.id)?.score;
      const dot = score === undefined ? '' : `<i class="fit fit-${score >= 0.85 ? 'good' : score >= 0.6 ? 'fair' : 'poor'}"></i>`;
      return `<button data-tree="${t.id}" class="${t.id === r.id ? 'active' : ''}">${dot}${t.name}</button>`;
    }).join('');
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const here = fit
      ? `${pct(fit.score)} suited to the ground you stand on${fit.limitingFactor && fit.score < 0.99 ? ` — limited by ${fit.limitingFactor === 'ph' ? 'soil pH' : fit.limitingFactor}` : ''}.`
      : 'Stand on dry ground in the reach to judge how well it would grow here.';
    const flora = getFlora(r.id);
    const verified = new Set(r.verified);
    const v = (field: string) => (verified.has(field) ? ' <span class="verified" title="Confirmed against the cited source">✓</span>' : '');
    return `<h2>Native trees</h2>
      <div class="tree-guide">
        <nav class="tree-tabs">${tabs}</nav>
        <article>
          <div class="tree-head">
            <canvas class="specimen" width="180" height="220"></canvas>
            <div>
              <h3 class="tree-name">${r.name} <i>${r.latin}</i></h3>
              <p class="muted">${r.type === 'conifer' ? 'Conifer' : 'Broadleaf'} · ${r.evergreen ? 'evergreen' : 'deciduous'} · to ${r.matureHeightM} m · lives ${r.maxAgeYears} yrs</p>
              <dl class="readings">
                <dt>Shade tolerance</dt><dd>${r.shadeTolerance}${v('shadeTolerance')}</dd>
                <dt>Soil pH</dt><dd>${r.soilPh[0].toFixed(1)} – ${r.soilPh[1].toFixed(1)}</dd>
                <dt>Soil moisture</dt><dd>${pct(r.moistureRange[0])} – ${pct(r.moistureRange[1])}</dd>
                <dt>Growth</dt><dd>${r.growthRate} · full effect in ${flora?.tree?.matureDays ?? r.growthDays} days</dd>
                <dt>In this valley</dt><dd>${census[r.id] ?? 0} in the forest · ${planted} planted</dd>
              </dl>
              <p class="fit-here">${here}</p>
            </div>
          </div>
          <h3>Indicates</h3><p>${r.indicates}${v('indicates')}</p>
          <h3>Where it grows</h3><p>${r.siteText}${v('siteText')}</p>
          <h3>Form</h3><p>${r.habit}${v('habit')} <b>Leaf:</b> ${r.leaf}${v('leaf')} <b>Bark:</b> ${r.bark}${v('bark')}</p>
          <h3>In the soil</h3><p>${r.litterEffect}${v('litterEffect')}</p>
          <h3>Succession</h3><p>${r.succession}${v('succession')}</p>
          <h3>History</h3><p>${r.history}</p>
          <p class="sources muted">Source: ${r.source.map((u) => `<a href="${u}" target="_blank" rel="noopener">${new URL(u).hostname}</a>`).join(', ')} · ✓ = confirmed against source</p>
        </article>
      </div>`;
  }

  private wireTrees(): void {
    this.body.querySelectorAll<HTMLButtonElement>('[data-tree]').forEach((b) =>
      b.addEventListener('click', () => {
        this.tree = b.dataset.tree!;
        this.render();
      }),
    );
    const canvas = this.body.querySelector<HTMLCanvasElement>('canvas.specimen');
    const r = TREE_RECORDS.find((t) => t.id === this.tree);
    if (canvas && r) drawSpecimen(canvas.getContext('2d')!, r.look.leaf as LeafKind, canvas.width, canvas.height);
  }

  private mapPage(): string {
    return `<h2>Survey map</h2>
      <div class="map-modes"><button data-map="none" class="${this.mapMode === 'none' ? 'active' : ''}">Terrain</button>${OVERLAYS.map(
        (o) => `<button data-map="${o.id}" class="${this.mapMode === o.id ? 'active' : ''}">${o.label}</button>`,
      ).join('')}</div>
      <canvas class="map-canvas" width="560" height="560"></canvas>
      <p class="muted small">▲ you · ⌂ field station · △ your tent · ■ riffle · ≡ beaver dam · ✕ knotweed · ● plantings</p>`;
  }

  private drawMap(): void {
    this.body.querySelectorAll<HTMLButtonElement>('[data-map]').forEach((b) =>
      b.addEventListener('click', () => {
        this.mapMode = b.dataset.map as OverlayMode;
        this.render();
      }),
    );
    const canvas = this.body.querySelector<HTMLCanvasElement>('.map-canvas')!;
    const g = canvas.getContext('2d')!;
    const W = canvas.width;
    const cell = W / GRID_SIZE;
    const def = OVERLAYS.find((o) => o.id === this.mapMode);
    g.fillStyle = '#e9e0c9';
    g.fillRect(0, 0, W, W);
    for (const t of this.sim.tiles) {
      let fill: string;
      const rgb = def ? overlayColor(def, t) : null;
      if (rgb) fill = `rgb(${rgb.map((v) => Math.round(v * 255)).join(',')})`;
      else if (def) fill = '#d8cfb8';
      else fill = t.terrain === 'stream' ? '#8aa3a3' : t.terrain === 'bank' ? '#b9bf98' : '#d3cfa6';
      g.fillStyle = fill;
      g.globalAlpha = def ? 0.85 : 0.75;
      g.fillRect(t.x * cell, t.z * cell, cell, cell);
    }
    g.globalAlpha = 1;
    // Pencil grid and the stream's true course.
    g.strokeStyle = 'rgba(60, 50, 35, 0.15)';
    for (let i = 0; i <= GRID_SIZE; i++) {
      g.beginPath();
      g.moveTo(i * cell, 0);
      g.lineTo(i * cell, W);
      g.moveTo(0, i * cell);
      g.lineTo(W, i * cell);
      g.stroke();
    }
    const toMap = (wx: number, wz: number): [number, number] => [((wx + HALF_EXTENT) / (TILE_SIZE * GRID_SIZE)) * W, ((wz + HALF_EXTENT) / (TILE_SIZE * GRID_SIZE)) * W];
    g.strokeStyle = '#3f6a78';
    g.lineWidth = 4;
    g.beginPath();
    this.scene.terrain.centerline.forEach((p, i) => {
      const [x, y] = toMap(p.x, p.y);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();
    g.font = '14px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const t of this.sim.tiles) {
      const [cx, cz] = tileCenterXZ(t.x, t.z);
      const [x, y] = toMap(cx, cz);
      g.fillStyle = '#2d281f';
      if (t.hasRiffle) g.fillText('■', x, y);
      if (t.hasDam) g.fillText('≡', x, y);
      if (t.invasive > 0) {
        g.fillStyle = '#8a2f2a';
        g.fillText('✕', x + cell * 0.25, y - cell * 0.25);
      }
      t.plants.forEach((_, i) => {
        g.fillStyle = '#3d5a2c';
        g.beginPath();
        g.arc(x - cell * 0.28 + i * cell * 0.18, y + cell * 0.28, 3.2, 0, Math.PI * 2);
        g.fill();
      });
    }
    g.font = '18px Georgia, serif';
    for (const m of this.scene.camp.markers) {
      // A camp beyond the survey sits on the edge of the map, in its direction.
      const [mx, my] = toMap(m.x, m.z);
      g.fillStyle = m.id === 'tent' ? '#8a5a32' : '#2d281f';
      g.fillText(m.glyph, Math.min(W - 12, Math.max(12, mx)), Math.min(W - 12, Math.max(10, my)));
    }
    const p = this.scene.player.position;
    const [px, py] = toMap(p.x, p.z);
    g.save();
    g.translate(Math.min(W - 8, Math.max(8, px)), Math.min(W - 8, Math.max(8, py)));
    g.rotate(-this.scene.player.yaw + Math.PI);
    g.fillStyle = '#9a3b22';
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(7, 8);
    g.lineTo(0, 4);
    g.lineTo(-7, 8);
    g.closePath();
    g.fill();
    g.restore();
  }

  private controls(): string {
    const rows: Array<[string, string]> = [
      ['Click', 'Capture mouse / resume'],
      ['W A S D', 'Walk'],
      ['Shift', 'Stride'],
      ['C', 'Crouch'],
      ['1 – 9, 0', 'Take up a tool'],
      ['Wheel / Q', 'In the planting kit: next choice / next kind of work'],
      ['E / Left click', 'Use tool'],
      ['V / right mouse', 'Look closely'],
      ['Enter', 'Put a message away, or open the question in hand'],
      ['N', 'Raise or lower the compass; hold to look closer'],
      ['Wheel / [ ]', 'With the compass up: turn the ring'],
      ['E', 'With the compass up: take a bearing'],
      ['X (hold)', 'With the compass up: turn the declination screw'],
      ['L', 'Flashlight: white, red, off'],
      ['R', 'Sleep until dawn (at camp)'],
      ['T', 'Wait for evening (at camp)'],
      ['Y', 'Rest five days (at camp)'],
      ['K', 'Pitch your tent, or pack it up'],
      ['B', 'Core a tree (once you have the borer)'],
      ['Tab', 'Logbook'],
      ['J', 'Stream survey (this book)'],
      ['F', 'Journal: here'],
      ['M', 'Unfold the paper map'],
      ['O', 'Cycle survey lens'],
      ['Ctrl+Z', 'Undo last action'],
      ['Esc', 'Pause'],
    ];
    return `<h2>Controls</h2><dl class="readings keys">${rows.map(([k, v]) => `<dt><kbd>${k}</kbd></dt><dd>${v}</dd>`).join('')}</dl>`;
  }
}
