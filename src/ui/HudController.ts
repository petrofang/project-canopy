import { fieldGuide, waterQualityLabel } from '../sim/Diagnostics';
import { AMENDMENTS, CREW_ACTIONS_PER_DAY, FAUNA, FLORA, getFlora, type WatershedSim } from '../sim/WatershedSim';
import { SEASON_LENGTH, dayOfSeason } from '../sim/Seasons';
import type { ActionResult, ChangeKind, GameMode, Tile } from '../sim/Types';
import type { SceneManager } from '../world/SceneManager';
import { OVERLAYS, type OverlayMode } from '../world/OverlayRamps';
import { LitmusOverlay } from './LitmusOverlay';
import { MicroscopeModal } from './MicroscopeModal';
import { SaveStore } from './SaveStore';
import { Tutorial } from './Tutorial';

type ToolId = 'soil' | 'kicknet' | 'guide' | 'riffle' | 'clear' | 'undam' | `amend:${string}` | `plant:${string}`;

interface ToolDef {
  id: ToolId;
  icon: string;
  label: string;
  hint: string;
  swatch?: string;
}

const FLORA_SWATCH: Record<string, string> = {
  speckled_alder: '#3f6b30',
  common_milkweed: '#d987b8',
  blue_flag_iris: '#5b5fc7',
  swamp_violet: '#6a3fa0',
  lowbush_blueberry: '#3b4f9a',
};

const DIAGNOSTIC_TOOLS: ToolDef[] = [
  { id: 'soil', icon: '🧪', label: 'Soil Corer + Litmus', hint: 'Click any tile to pull a soil core and dip a test strip.' },
  { id: 'kicknet', icon: '🔬', label: 'Kick-Net Microscope', hint: 'Click a stream tile to sample macroinvertebrates.' },
  { id: 'guide', icon: '📖', label: 'Field Guide', hint: 'Click a tile to see its species and restoration hints.' },
];

const INTERVENTION_TOOLS: ToolDef[] = [
  { id: 'riffle', icon: '🪨', label: 'Place Stream Riffle', hint: 'Click a stream tile to build a cobble riffle that aerates the water.' },
  ...AMENDMENTS.map((a) => ({
    id: `amend:${a.id}` as ToolId,
    icon: a.id === 'pine_needles' ? '🌲' : a.id === 'crushed_limestone' ? '⬜' : '🍂',
    label: a.name,
    hint: a.description,
  })),
];

const PLANT_TOOLS: ToolDef[] = FLORA.map((f) => ({
  id: `plant:${f.id}` as ToolId,
  icon: '',
  label: f.name,
  hint: `${f.description} (${f.terrains.join('/')} · pH ${f.ph[0]}–${f.ph[1]})`,
  swatch: FLORA_SWATCH[f.id],
}));

const STEWARDSHIP_TOOLS: ToolDef[] = [
  { id: 'clear', icon: '✂', label: 'Clear Knotweed', hint: 'Click an infested tile to dig out invasive Japanese Knotweed rhizomes.' },
  { id: 'undam', icon: '⛏', label: 'Remove Beaver Dam', hint: 'Notch a beaver dam to restore flow. Dams trap silt but warm and still the water.' },
];

const ALL_TOOLS = [...DIAGNOSTIC_TOOLS, ...INTERVENTION_TOOLS, ...STEWARDSHIP_TOOLS, ...PLANT_TOOLS];

const SEASON_LABEL = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' } as const;

export interface HudOptions {
  startTutorial?: boolean;
}

export class HudController {
  private readonly sim: WatershedSim;
  private readonly scene: SceneManager;
  private readonly root: HTMLElement;
  private readonly litmus = new LitmusOverlay();
  private readonly microscope: MicroscopeModal;
  private tool: ToolId = 'soil';
  private selected: Tile | null = null;
  private inspectorMode: 'soil' | 'guide' = 'guide';
  private toastTimer = 0;
  private renderedLog = 0;
  private saveTimer = 0;
  private overlay: OverlayMode = 'none';
  private shownStatus: string = 'playing';
  private readonly tutorial: Tutorial;

  private readonly el: {
    day: HTMLElement;
    season: HTMLElement;
    crew: HTMLElement;
    weather: HTMLElement;
    health: HTMLElement;
    metrics: HTMLElement;
    toolHint: HTMLElement;
    inspector: HTMLElement;
    log: HTMLElement;
    hover: HTMLElement;
    toast: HTMLElement;
    backend: HTMLElement;
    objectives: HTMLElement;
    indicators: HTMLElement;
    legend: HTMLElement;
    undo: HTMLButtonElement;
    menu: HTMLElement;
    modal: HTMLElement;
  };

  constructor(root: HTMLElement, sim: WatershedSim, scene: SceneManager, options: HudOptions = {}) {
    this.root = root;
    this.sim = sim;
    this.scene = scene;
    root.innerHTML = this.template();
    const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    this.el = {
      day: q('.day-count'),
      season: q('.season'),
      crew: q('.crew'),
      weather: q('.weather'),
      health: q('.health'),
      metrics: q('.metrics'),
      toolHint: q('.tool-hint'),
      inspector: q('.inspector-body'),
      log: q('.log-list'),
      hover: q('.hover-tip'),
      toast: q('.toast'),
      backend: q('.backend'),
      objectives: q('.objective-list'),
      indicators: q('.indicator-chips'),
      legend: q('.overlay-legend'),
      undo: q('.undo'),
      menu: q('.menu-dropdown'),
      modal: q('.end-modal'),
    };
    this.microscope = new MicroscopeModal(root);
    this.tutorial = new Tutorial(root);
    // The overlay is a terrain-owned mesh; the HUD just decides when it shows.
    scene.scene.add(scene.terrain.createOverlay());
    this.bind();
    this.setTool('soil');
    this.refresh('restore');
    sim.onChange((_s, kind) => this.refresh(kind));
    scene.onTileClick = (x, z) => this.handleTileClick(x, z);
    scene.onTileHover = (t) => this.showHover(t);
    setInterval(() => (this.el.backend.textContent = `${scene.backend} · ${scene.fps} fps`), 1000);
    this.el.backend.textContent = scene.backend;
    if (options.startTutorial) this.tutorial.start();
  }

  private template(): string {
    const btn = (t: ToolDef) =>
      `<button class="tool" data-tool="${t.id}" title="${t.hint}">${
        t.swatch ? `<i class="swatch" style="background:${t.swatch}"></i>` : `<span class="icon">${t.icon}</span>`
      }<span>${t.label}</span></button>`;
    return `
      <header class="topbar glass">
        <div class="brand"><div><b>Project Canopy</b><small>Watershed Restoration</small></div></div>
        <div class="day"><small>Day</small><b class="day-count">0</b></div>
        <div class="season"></div>
        <div class="crew"></div>
        <div class="health"></div>
        <div class="metrics"></div>
        <div class="weather"></div>
        <div class="time-controls">
          <button class="undo" title="Undo (Ctrl+Z)">↶ Undo</button>
          <button class="advance" data-days="1" title="Space">Advance 1 Day ▸</button>
          <button class="advance" data-days="5" title="Shift+Space">Advance 5 Days ⏩</button>
          <div class="menu">
            <button class="menu-toggle" title="Menu">☰</button>
            <div class="menu-dropdown glass hidden">
              <button data-menu="campaign">New campaign</button>
              <button data-menu="sandbox">New sandbox</button>
              <button data-menu="save">Save now</button>
              <button data-menu="load">Load last save</button>
              <button data-menu="tutorial">Replay tutorial</button>
            </div>
          </div>
        </div>
      </header>
      <aside class="toolbox glass">
        <h3>Diagnostics</h3>
        <div class="tool-group">${DIAGNOSTIC_TOOLS.map(btn).join('')}</div>
        <h3>Interventions</h3>
        <div class="tool-group">${INTERVENTION_TOOLS.map(btn).join('')}</div>
        <h3>Stewardship</h3>
        <div class="tool-group">${STEWARDSHIP_TOOLS.map(btn).join('')}</div>
        <h3>Plant Native Flora</h3>
        <div class="tool-group">${PLANT_TOOLS.map(btn).join('')}</div>
        <p class="tool-hint"></p>
      </aside>
      <aside class="inspector glass">
        <div class="inspector-tabs">
          <button data-mode="soil">Soil Core</button>
          <button data-mode="guide">Field Guide</button>
        </div>
        <div class="inspector-body"><p class="muted">Select a tile in the valley to inspect it.</p></div>
      </aside>
      <section class="objectives glass">
        <h3>Objectives</h3>
        <ul class="objective-list"></ul>
        <h3>Indicator species</h3>
        <div class="indicator-chips"></div>
      </section>
      <section class="eventlog glass">
        <h3>Emergent Event Log</h3>
        <ul class="log-list"></ul>
      </section>
      <div class="overlay-bar glass">
        <span class="muted small">Map overlay</span>
        <button data-overlay="none" class="active">Natural</button>
        ${OVERLAYS.map((o) => `<button data-overlay="${o.id}">${o.label}</button>`).join('')}
        <div class="overlay-legend hidden"></div>
      </div>
      <div class="hover-tip glass hidden"></div>
      <div class="toast hidden"></div>
      <div class="end-modal hidden"></div>
      <div class="backend"></div>`;
  }

  private bind(): void {
    this.root.querySelectorAll<HTMLButtonElement>('.tool').forEach((b) =>
      b.addEventListener('click', () => this.setTool(b.dataset.tool as ToolId)),
    );
    this.root.querySelectorAll<HTMLButtonElement>('.advance').forEach((b) =>
      b.addEventListener('click', () => this.advance(Number(b.dataset.days))),
    );
    this.root.querySelectorAll<HTMLButtonElement>('.inspector-tabs button').forEach((b) =>
      b.addEventListener('click', () => {
        this.inspectorMode = b.dataset.mode as 'soil' | 'guide';
        this.renderInspector(true);
      }),
    );
    window.addEventListener('keydown', (e) => {
      if (this.microscope.isOpen || e.target instanceof HTMLInputElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.advance(e.shiftKey ? 5 : 1);
      } else if (e.key === '1') this.setTool('soil');
      else if (e.key === '2') this.setTool('kicknet');
      else if (e.key === '3') this.setTool('guide');
      else if (e.key === '4') this.setTool('riffle');
    });
    this.el.undo.addEventListener('click', () => this.undo());
    this.root.querySelectorAll<HTMLButtonElement>('[data-overlay]').forEach((b) =>
      b.addEventListener('click', () => this.setOverlay(b.dataset.overlay as OverlayMode)),
    );
    this.root.querySelector('.menu-toggle')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.menu.classList.toggle('hidden');
    });
    window.addEventListener('click', () => this.el.menu.classList.add('hidden'));
    this.root.querySelectorAll<HTMLButtonElement>('[data-menu]').forEach((b) =>
      b.addEventListener('click', () => this.handleMenu(b.dataset.menu!)),
    );
  }

  private handleMenu(action: string): void {
    this.el.menu.classList.add('hidden');
    if (action === 'campaign' || action === 'sandbox') this.newGame(action);
    else if (action === 'save') this.toast(SaveStore.write(this.sim.serialize()) ? 'Survey saved.' : 'Saving failed — storage unavailable.');
    else if (action === 'load') {
      const save = SaveStore.read();
      if (!save) return this.toast('No saved survey found.', true);
      try {
        this.sim.load(save);
        this.toast(`Loaded ${this.sim.mode} survey · day ${this.sim.day}.`);
      } catch (err) {
        this.toast(`Could not load save: ${(err as Error).message}`, true);
      }
    } else if (action === 'tutorial') this.tutorial.start();
  }

  newGame(mode: GameMode): void {
    this.sim.reset(mode);
    this.selected = null;
    this.el.inspector.innerHTML = '<p class="muted">Select a tile in the valley to inspect it.</p>';
    this.toast(mode === 'campaign' ? 'New campaign started. Check the objectives panel.' : 'Sandbox started — experiment freely.');
  }

  private undo(): void {
    if (this.sim.undo()) this.toast('Undid last step.');
    else this.toast('Nothing to undo.', true);
  }

  private setOverlay(mode: OverlayMode): void {
    this.overlay = mode;
    this.root.querySelectorAll<HTMLButtonElement>('[data-overlay]').forEach((b) => b.classList.toggle('active', b.dataset.overlay === mode));
    this.scene.terrain.updateOverlay(mode);
    const def = OVERLAYS.find((o) => o.id === mode);
    this.el.legend.classList.toggle('hidden', !def);
    if (def) {
      const fmt = (v: number) => (def.unit === '%' ? `${Math.round(v * 100)}%` : `${+v.toFixed(2)}${def.unit ? ` ${def.unit}` : ''}`);
      this.el.legend.innerHTML = `<span>${fmt(def.min)}</span><i style="background:linear-gradient(90deg,${def.stops.join(',')})"></i><span>${fmt(def.max)}</span>`;
      this.tutorial.notify('overlay');
    }
  }

  private setTool(id: ToolId): void {
    this.tool = id;
    this.root.querySelectorAll<HTMLButtonElement>('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === id));
    const def = ALL_TOOLS.find((t) => t.id === id);
    this.el.toolHint.textContent = def?.hint ?? '';
  }

  private advance(days: number): void {
    if (this.sim.status !== 'playing') return this.toast('The survey has ended. Start a new game from the menu (☰).', true);
    this.sim.advanceDay(days);
    this.tutorial.notify('advance');
    this.toast(`Advanced ${days} day${days > 1 ? 's' : ''} — now day ${this.sim.day}`);
  }

  private handleTileClick(x: number, z: number): void {
    const tile = this.sim.tile(x, z);
    if (!tile) return;
    this.selected = tile;
    this.scene.select(x, z);
    const tool = this.tool;

    if (tool === 'soil') {
      this.inspectorMode = 'soil';
      this.renderInspector(true);
      this.tutorial.notify('soil');
      return;
    }
    if (tool === 'kicknet') {
      if (tile.terrain !== 'stream') {
        this.toast('Kick-net sampling requires a stream tile.', true);
      } else {
        this.microscope.show(tile);
        this.tutorial.notify('kicknet');
      }
      this.inspectorMode = 'guide';
      this.renderInspector(true);
      return;
    }
    if (tool === 'guide') {
      this.inspectorMode = 'guide';
      this.renderInspector(true);
      return;
    }

    let result: ActionResult;
    if (tool === 'riffle') result = this.sim.placeRiffle(x, z);
    else if (tool === 'clear') result = this.sim.removeInvasive(x, z);
    else if (tool === 'undam') result = this.sim.removeDam(x, z);
    else if (tool.startsWith('amend:')) result = this.sim.amendSoil(x, z, tool.slice(6));
    else result = this.sim.plant(x, z, tool.slice(6));
    this.toast(result.message, !result.ok);
    if (result.ok) this.tutorial.notify(tool);
    if (tool.startsWith('amend:') && result.ok) this.inspectorMode = 'soil';
    else this.inspectorMode = 'guide';
    this.renderInspector(true);
  }

  private refresh(kind: ChangeKind): void {
    this.scene.syncFromSim();
    if (this.overlay !== 'none') this.scene.terrain.updateOverlay(this.overlay);
    if (kind === 'restore') {
      this.el.log.innerHTML = '';
      this.renderedLog = Math.max(0, this.sim.log.length - 60);
      if (this.selected) this.selected = this.sim.tile(this.selected.x, this.selected.z) ?? null;
    }
    const h = this.sim.health();
    this.el.day.textContent = String(this.sim.day);
    const hue = Math.round((h.score / 100) * 120);
    this.el.health.innerHTML = `
      <small>Watershed Health</small>
      <div class="health-row"><b class="grade" style="color:hsl(${hue},45%,62%)">${h.grade}</b>
      <div class="meter"><i style="width:${h.score}%;background:hsl(${hue},40%,48%)"></i></div><span>${h.score}</span></div>`;
    const doClass = h.meanDO >= 7.5 ? 'good' : h.meanDO >= 5.5 ? 'fair' : 'poor';
    const tClass = h.meanTempC <= 16 ? 'good' : h.meanTempC <= 20 ? 'fair' : 'poor';
    const turbClass = h.meanTurbidity <= 0.3 ? 'good' : h.meanTurbidity <= 0.45 ? 'fair' : 'poor';
    this.el.metrics.innerHTML = `
      <div class="metric ${tClass}"><small>Mean Temp</small><b>${h.meanTempC.toFixed(1)}°C</b></div>
      <div class="metric ${doClass}"><small>Mean DO</small><b>${h.meanDO.toFixed(1)} mg/L</b></div>
      <div class="metric ${turbClass}"><small>Turbidity</small><b>${h.meanTurbidity.toFixed(2)}</b></div>`;
    const species = FAUNA.filter((f) => h.faunaCounts[f.id])
      .map((f) => `<span class="chip tol-${f.tolerance}" title="${f.description}">${f.name} · ${h.faunaCounts[f.id]}</span>`)
      .join('');
    this.el.indicators.innerHTML = species || '<span class="muted small">No indicator species present.</span>';
    this.renderStatusBar();
    this.renderObjectives();
    this.renderLog();
    this.renderInspector(false);
    this.el.undo.disabled = !this.sim.canUndo;
    this.scheduleSave();
    if (this.sim.status !== this.shownStatus) {
      this.shownStatus = this.sim.status;
      if (this.sim.status !== 'playing') this.showEndModal();
      else this.el.modal.classList.add('hidden');
    }
  }

  private renderStatusBar(): void {
    const s = this.sim.seasonInfo();
    this.el.season.innerHTML = this.sim.flags.seasons
      ? `<small>Season</small><b class="season-${s.season}">${SEASON_LABEL[s.season]}</b><span class="muted small"> ${dayOfSeason(this.sim.day)}/${SEASON_LENGTH}</span>`
      : '<small>Season</small><b class="muted">Lab</b>';
    if (this.sim.flags.crew) {
      const pips = Array.from({ length: CREW_ACTIONS_PER_DAY }, (_, i) => `<i class="${i < this.sim.actionsLeft ? 'on' : ''}"></i>`).join('');
      this.el.crew.innerHTML = `<small>Crew hours</small><div class="pips">${pips}</div>`;
      this.el.crew.classList.remove('hidden');
    } else this.el.crew.classList.add('hidden');
    const w = this.sim.weather;
    const alerts: string[] = [];
    if (w.stormDays > 0) alerts.push(`<span class="alert storm">Thunderstorm · ${w.stormDays}d</span>`);
    if (w.heatDays > 0) alerts.push(`<span class="alert heat">Heat wave · ${w.heatDays}d</span>`);
    const dams = this.sim.streamPath.filter((t) => t.hasDam).length;
    const weeds = this.sim.tiles.filter((t) => t.invasive > 0).length;
    if (dams) alerts.push(`<span class="alert dam">Beaver dams · ${dams}</span>`);
    if (weeds) alerts.push(`<span class="alert weed">Knotweed · ${weeds} tiles</span>`);
    if (this.sim.lowHealthDays > 0) alerts.push(`<span class="alert collapse">Collapse ${this.sim.lowHealthDays}/5</span>`);
    this.el.weather.innerHTML = alerts.join('');
  }

  private renderObjectives(): void {
    if (!this.sim.flags.objectives) {
      this.el.objectives.innerHTML = `<li class="muted small">${this.sim.mode === 'sandbox' ? 'Sandbox mode: no objectives or deadlines.' : 'Lab mode.'}</li>`;
      return;
    }
    this.el.objectives.innerHTML = this.sim
      .objectiveProgress()
      .map((p) => {
        const st = p.state.status;
        const mark = st === 'complete' ? '★' : st === 'failed' ? '✕' : '○';
        const sustain = p.def.sustainDays && st === 'active' && p.progress >= 1 ? ` · holding ${p.state.streak ?? 0}/${p.def.sustainDays}d` : '';
        const due = st === 'active' ? (p.daysLeft >= 0 ? `${p.daysLeft}d left` : 'overdue') : `day ${p.state.day}`;
        return `<li class="obj obj-${st}${p.def.final ? ' final' : ''}" title="${p.def.description}">
          <span class="mark">${mark}</span>
          <div><b>${p.def.title}</b><span class="muted small">${due}${sustain}</span>
          <div class="bar"><i style="width:${Math.round(p.progress * 100)}%"></i></div></div></li>`;
      })
      .join('');
  }

  private showEndModal(): void {
    const won = this.sim.status === 'won';
    const total = this.sim.objectives.length;
    this.el.modal.innerHTML = `
      <div class="end-card glass">
        <h2>${won ? 'Watershed restored' : 'Survey abandoned'}</h2>
        <p class="stars">${'★'.repeat(this.sim.stars)}${'☆'.repeat(total - this.sim.stars)}</p>
        <p>${won ? `Stonefly larvae thrive in cold, clear riffles after ${this.sim.day} days of fieldwork.` : 'The stream could not recover in time. Shade, bank cover and riffles are the keys to a living stream.'}</p>
        <p class="muted small">${this.sim.stars}/${total} objectives achieved · Health ${this.sim.health().score}</p>
        <div class="title-actions">
          <button data-end="campaign" class="primary">New campaign</button>
          <button data-end="sandbox">Sandbox</button>
          <button data-end="view">Keep exploring</button>
        </div>
      </div>`;
    this.el.modal.classList.remove('hidden');
    this.el.modal.querySelectorAll<HTMLButtonElement>('[data-end]').forEach((b) =>
      b.addEventListener('click', () => {
        this.el.modal.classList.add('hidden');
        if (b.dataset.end !== 'view') this.newGame(b.dataset.end as GameMode);
      }),
    );
  }

  private scheduleSave(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => SaveStore.write(this.sim.serialize()), 400);
  }

  private renderLog(): void {
    const entries = this.sim.log.slice(this.renderedLog);
    this.renderedLog = this.sim.log.length;
    for (const e of entries) {
      const li = document.createElement('li');
      li.className = `log-${e.kind} fresh`;
      li.innerHTML = `<span class="log-day">D${e.day}</span>${e.message}`;
      this.el.log.prepend(li);
      setTimeout(() => li.classList.remove('fresh'), 2500);
    }
    while (this.el.log.children.length > 80) this.el.log.lastElementChild!.remove();
  }

  private renderInspector(animate: boolean): void {
    this.root.querySelectorAll<HTMLButtonElement>('.inspector-tabs button').forEach((b) =>
      b.classList.toggle('active', b.dataset.mode === this.inspectorMode),
    );
    const tile = this.selected;
    if (!tile) return;
    if (this.inspectorMode === 'soil') {
      // Re-dipping the strip on every change makes soil shifts visibly animate.
      if (!animate && this.el.inspector.querySelector('.litmus') === null) return;
      this.el.inspector.innerHTML = `<h2>${this.tileTitle(tile)}</h2><div class="litmus-host"></div>`;
      this.litmus.render(this.el.inspector.querySelector('.litmus-host')!, tile);
      return;
    }
    this.litmus.dispose();
    const guide = fieldGuide(this.sim, tile);
    const water = tile.water
      ? `<dl class="readings">
          <dt>Temp</dt><dd>${tile.water.tempC.toFixed(1)} °C</dd>
          <dt>Diss. O₂</dt><dd>${tile.water.dissolvedOxygen.toFixed(2)} mg/L</dd>
          <dt>Turbidity</dt><dd>${tile.water.turbidity.toFixed(2)}</dd>
          <dt>Flow</dt><dd>${tile.water.flow.toFixed(2)}${tile.hasRiffle ? ' · riffle' : ''}${tile.hasDam ? ' · beaver dam' : ''}</dd>
          <dt>Shade</dt><dd>${this.sim.shadeCount(tile).toFixed(1)}/4 mature alders</dd>
        </dl>`
      : `<dl class="readings">
          <dt>pH</dt><dd>${tile.soil.ph.toFixed(2)}</dd>
          <dt>Moisture</dt><dd>${Math.round(tile.soil.moisture * 100)}%</dd>
          <dt>Organic</dt><dd>${Math.round(tile.soil.organicMatter * 100)}%</dd>
          <dt>Sunlight</dt><dd>${Math.round(tile.soil.sunlight * 100)}%</dd>
          <dt>Ground cover</dt><dd>${Math.round(this.sim.coverOf(tile) * 100)}%</dd>
          ${tile.invasive > 0 ? `<dt>Knotweed</dt><dd class="poor">${Math.round(tile.invasive * 100)}%</dd>` : ''}
        </dl>`;
    const list = (items: { name: string; detail: string }[], empty: string) =>
      items.length ? `<ul class="entries">${items.map((i) => `<li><b>${i.name}</b><span class="muted">${i.detail}</span></li>`).join('')}</ul>` : `<p class="muted small">${empty}</p>`;
    this.el.inspector.innerHTML = `
      <h2>${guide.title}</h2>
      ${water}
      <h3>Flora</h3>${list(guide.activeFlora, 'Nothing planted here.')}
      <h3>Fauna</h3>${list(guide.activeFauna, 'No indicator species present.')}
      <h3>Ecological hints</h3>
      <ul class="hints">${guide.hints.map((h) => `<li>${h}</li>`).join('') || '<li class="muted">Conditions here are excellent.</li>'}</ul>`;
  }

  private tileTitle(tile: Tile): string {
    const name = tile.terrain === 'stream' ? 'Stream bed' : tile.terrain === 'bank' ? 'Riparian bank' : 'Meadow';
    return `${name} (${tile.x}, ${tile.z})`;
  }

  private showHover(t: [number, number] | null): void {
    const tile = t ? this.sim.tile(t[0], t[1]) : null;
    if (!tile) {
      this.el.hover.classList.add('hidden');
      return;
    }
    const plants = tile.plants.map((p) => getFlora(p.speciesId)!.name).join(', ');
    const flags = [tile.hasDam ? 'beaver dam' : '', tile.invasive > 0 ? `knotweed ${Math.round(tile.invasive * 100)}%` : ''].filter(Boolean).join(' · ');
    const detail = tile.water
      ? `${tile.water.tempC.toFixed(1)}°C · DO ${tile.water.dissolvedOxygen.toFixed(1)} · ${waterQualityLabel(tile.water)}`
      : `pH ${tile.soil.ph.toFixed(1)} · moisture ${Math.round(tile.soil.moisture * 100)}%`;
    this.el.hover.innerHTML = `<b>${this.tileTitle(tile)}</b> · ${detail}${flags ? ` · <span class="poor">${flags}</span>` : ''}${plants ? ` · <span class="muted">${plants}</span>` : ''}`;
    this.el.hover.classList.remove('hidden');
  }

  private toast(message: string, error = false): void {
    this.el.toast.textContent = message;
    this.el.toast.classList.toggle('error', error);
    this.el.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.el.toast.classList.add('hidden'), 3200);
  }
}
