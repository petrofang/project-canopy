import { AMENDMENTS, getFauna, getFlora, type WatershedSim } from '../sim/WatershedSim';
import { SEASON_LENGTH, dayOfSeason, seasonOf } from '../sim/Seasons';
import { wonder } from '../nature/Wonders';
import type { ActionResult, ChangeKind, GameMode, Tile } from '../sim/Types';
import { CAMP_RANGE } from '../world/Camp';
import type { GroundTarget, SceneManager } from '../world/SceneManager';
import type { ToolKind } from '../world/HeldTool';
import { OVERLAYS, type OverlayMode } from '../world/OverlayRamps';
import { tileAt } from '../world/TerrainMesh';
import { Expedition, GLOSSARY } from '../nature/Expedition';
import { BASE_ELEVATION_M } from '../nature/Land';
import { HABITAT_LABEL } from '../nature/Logbook';
import type { TorchMode } from '../nature/NightSight';
import type { Observable } from '../nature/types';
import { MIN_CORE_CM } from '../nature/FieldCore';
import { COMPANY_M, outwardSigns } from '../nature/TreeSigns';
import type { GrownTree } from '../nature/Forest';
import { Vector3 } from 'three/webgpu';
import { trueToDial, type SkyView } from '../nature/Wayfinding';
import { moonDirection, moonPhase, polarisDirection, starDirection, sunDirection } from '../sky/Astronomy';
import { AlmanacPages } from './Almanac';
import { Book } from './book/Book';
import { gatherLessons, wayLesson } from './book/lessons';
import { CampSetup } from './CampSetup';
import { controlsHtml } from './controls';
import { measureAt, registerFieldTools } from './FieldTools';
import { Pack } from './pack/Pack';
import { Roll } from './pack/Roll';
import { Scroll } from './Scroll';
import { Toolbar } from './Toolbar';
import { CorePanel } from './CorePanel';
import { FieldStudy } from './FieldStudy';
import { Glasses } from './Glasses';
import { TrackCard } from './TrackCard';
import { IdentifyPanel } from './IdentifyPanel';
import { drawSketch } from './logbook/Sketches';
import { Calm } from './Calm';
import { LitmusOverlay } from './LitmusOverlay';
import { MicroscopeModal } from './MicroscopeModal';
import { Notices, type Attention, type NoticeOptions, type Priority } from './Notices';
import { Orienteering } from './Orienteering';
import { Wayfinding as MapDesk } from './map/Wayfinding';
import { SaveStore } from './SaveStore';
import { TrailCamera } from './TrailCamera';
import { Tutorial } from './Tutorial';
import { WonderNote } from './WonderNote';

const SEASON = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' } as const;
const LENS: OverlayMode[] = ['none', 'temp', 'do', 'turbidity', 'ph', 'moisture'];

interface Action {
  label: string;
  valid: boolean;
  tile?: Tile;
  run?: () => ActionResult;
  sound?: 'soil' | 'water' | 'stone' | 'leaves';
  tutorial?: string;
}

/** How much each kind of notice matters. Anything not listed is an ordinary note. */
const PRIORITY: Record<string, Priority> = { action: 'answer', warning: 'answer', info: 'answer', spawn: 'whisper', despawn: 'whisper', goal: 'news', tool: 'gift', morning: 'answer', find: 'answer', 'take-in': 'answer', voice: 'whisper' };
/** Shown the first time each light is used. */
const TORCH_NOTE: Record<TorchMode, string> = {
  white: 'White light shows true colours and detail, but it undoes your night vision, and wild animals notice it. Press <kbd>L</kbd> again for red.',
  red: 'Red light spares your night vision: the rods, the cells that see in the dark, barely respond to it. It disturbs most animals less, too.',
  off: 'Light off. Give your eyes a while and the dark will open up. In real life that takes half an hour.',
};

/** How far (m) forest trees are offered for a closer look. */
const TREE_RANGE = 34;
/** The same for somebody who knows trees by their shape, while they look. */
const KNOWN_TREE_RANGE = 100;

export interface HudOptions {
  /** Saved logbook, cases and tools. */
  field?: string;
  startTutorial?: boolean;
}

/** First-person field HUD: reticle prompts, tool belt, compass, notifications, field book and pause. */
export class HudController {
  private readonly sim: WatershedSim;
  private readonly scene: SceneManager;
  private readonly litmus = new LitmusOverlay();
  private readonly microscope: MicroscopeModal;
  private readonly tutorial: Tutorial;
  /** The one way for any system to tell the player something: `notices.say(text, priority)`. */
  readonly notices: Notices;
  private readonly calm: Calm;
  readonly expedition: Expedition;
  private readonly study: FieldStudy;
  /** Everything the player knows, in one book. Open it anywhere with `openBook(address)`; see book/route.ts. */
  private readonly logbook: Book;
  private readonly tent: CampSetup;
  private readonly core: CorePanel;
  /** Studying prints; its `ruler` is the tool for the belt. */
  readonly trackCard: TrackCard;
  /** The compass in use, bearings and lessons. */
  readonly wayfinding: Orienteering;
  /** What is in the player's hands. Other systems bring their tools with `toolbar.register`. */
  readonly toolbar: Toolbar;
  /** Everything carried, on B; the seedling tray; and the corner that shows what is in hand. */
  readonly pack: Pack;
  private readonly scroll = new Scroll();
  readonly trailcam: TrailCamera;
  private readonly almanac: AlmanacPages;
  /** The field glasses in use. */
  readonly glasses: Glasses;
  /** The paper map and the trail signs. */
  readonly mapDesk: MapDesk;
  private lens = 0;
  private readonly gaze = new Vector3();
  private renderedLog = 0;
  private shownStatus = 'playing';
  private target: GroundTarget | null = null;
  private action: Action | null = null;
  private pickTimer = 0;
  private saveTimer = 45;
  private soilAt: { x: number; z: number } | null = null;
  private moved = 0;
  private lastPos: { x: number; z: number } | null = null;
  private sleeping = false;
  private lastFrame = performance.now();
  private readonly wonderNote: WonderNote;
  private readonly el: Record<string, HTMLElement>;

  constructor(root: HTMLElement, sim: WatershedSim, scene: SceneManager, options: HudOptions = {}) {
    this.sim = sim;
    this.scene = scene;
    root.innerHTML = this.template();
    const q = (s: string) => root.querySelector<HTMLElement>(s)!;
    this.el = {
      status: q('.status'),
      compass: q('.compass-strip'),
      prompt: q('.prompt'),
      reticle: q('.reticle'),
      hotbar: q('.hotbar'),
      option: q('.option-name'),
      lens: q('.lens-legend'),
      soil: q('.soil-card'),
      soilBody: q('.soil-card .body'),
      pause: q('.pause'),
      fade: q('.fade'),
      modal: q('.end-modal'),
      camp: q('.camp-hint'),
      backend: q('.backend'),
    };
    // First of all, so that while it is open its keys come before anybody else's.
    const roll = new Roll(root);
    this.microscope = new MicroscopeModal(root);
    this.microscope.onClose = () => this.scene.lockPointer();
    this.tutorial = new Tutorial(root);
    this.notices = new Notices(q('.hud-foot'));
    this.calm = new Calm(root, scene);
    this.expedition = new Expedition(scene.terrain.land);
    this.trackCard = new TrackCard(root, {
      tracks: () => scene.tracks,
      observe: (o) => this.study.note(o),
      crouching: () => scene.player.crouching,
      subject: () => this.study.subject,
      toast: (m, k) => this.toast(m, k),
    });
    this.trackCard.onClose = () => scene.lockPointer();
    this.study = new FieldStudy(root, scene, this.expedition, {
      sign: this.trackCard,
      subjects: () => this.subjects(),
      toast: (m, k, o) => this.toast(m, k, o),
      retract: (item) => this.notices.queue.retract(item),
      cue: (kind) => {
        const c = this.scene.cues;
        if (kind === 'write') c?.pencil();
        else if (kind === 'discover') c?.discovery();
        else if (kind === 'solved') c?.caseSolved();
        else if (kind === 'page') c?.newPage();
        else c?.loupe();
      },
      progress: (e) => this.tutorial.notify(e),
      sky: (dx, dy, dz) => this.skySubject(dx, dy, dz),
      watch: new IdentifyPanel(root, scene, this.expedition, {
        toast: (m, k) => this.toast(m, k),
        cue: (kind) => (kind === 'write' ? this.scene.cues?.pencil() : this.scene.cues?.discovery()),
        noticed: () => this.tutorial.notify('look'),
      }),
      sketch: (entry) => {
        const canvas = document.createElement('canvas');
        canvas.width = 276;
        canvas.height = 276;
        const g = canvas.getContext('2d');
        if (!g) return null;
        drawSketch(g, entry.subject.record, canvas.width, canvas.height);
        return canvas;
      },
    });
    this.glasses = new Glasses(root, scene, this.expedition, { clearHands: () => this.wayfinding.raise(false) });
    this.toolbar = new Toolbar(this.el.hotbar, this.el.option, this.expedition);
    this.toolbar.onChange = () => {
      this.calm.reach();
      const kind = this.handKind();
      if (this.pack?.isTray) this.pack.close();
      if (!this.toolbar.selected) this.scene.held.set(null);
      if (this.toolbar.selected === 'kit' && kind) this.scene.held.set(kind, this.toolbar.option?.id);
      this.pickTimer = 0;
    };
    this.study.notes.keyFor = (tool) => this.toolbar.keyFor(tool);
    this.study.onTool = (tool) => this.toolbar.welcome(tool);
    q('.hud-margin').append(q('.status'), q('.lead-question'), q('.trip-slip'), q('.tutorial'));
    const land = scene.terrain.land;
    const summit = land.place('summit');
    this.logbook = new Book(root, {
      expedition: this.expedition,
      sim,
      glossary: GLOSSARY,
      now: () => {
        const p = scene.player.position;
        return {
          day: scene.day, season: scene.season, dayOfSeason: dayOfSeason(scene.day), hour: scene.hour, habitat: land.habitatAt(p.x, p.z), x: p.x, z: p.z,
          weather: scene.weatherNow, weatherWords: scene.weather.words,
        };
      },
      keyFor: (tool) => this.toolbar.keyFor(tool),
      lessons: () => gatherLessons({ wayfinding: this.wayfinding.lessons, signs: this.almanac.noticed, logbook: this.expedition.logbook, hasCamera: this.expedition.tools.has('camera') }),
      way: () => this.wayfinding.notes,
      almanac: () => this.almanac.pages,
      tile: () => {
        const p = scene.player.position;
        const cell = tileAt(p.x, p.z);
        return cell ? (sim.tile(cell[0], cell[1]) ?? null) : null;
      },
      census: () => scene.landscape.forest.census(),
      album: () => (this.trailcam?.owned ? this.trailcam.album : null),
      elevationRange: [BASE_ELEVATION_M - 60, land.elevationM(summit.x, summit.z)],
      sheet: (host, options) => this.mapDesk.copy(host, options),
      reach: (host) => this.mapDesk.reach(host),
      ground: () => this.mapDesk.ground,
      cue: (kind) => (kind === 'write' ? scene.cues?.pencil() : scene.cues?.pageTurn()),
      solve: (c, h, k) => this.expedition.solve(c, h, k),
      readCore: (id) => this.expedition.readCore(id),
      canReadCore: (id) => {
        // Trees strewn about for want of a grown forest have no history to read, so the book lends one.
        if (this.scene.landscape.histories) return false;
        const spot = land.places.find((q) => q.id === this.expedition.cases.get(id)?.place);
        const p = scene.player.position;
        return this.expedition.tools.has('borer') && !!spot && Math.hypot(spot.x - p.x, spot.z - p.z) < spot.radius + 40;
      },
      openMap: (at) => this.toMap(at),
      openHelp: () => {
        this.leaveBook();
        this.showPause(true);
        this.showControls(true);
      },
    });
    this.logbook.onClose = () => this.mapDesk.resume() || this.scene.lockPointer();
    this.tent = new CampSetup(root, scene, { toast: (m, k) => this.toast(m, k), fade: (change) => this.pass(change, true), changed: () => this.save() });
    this.core = new CorePanel(root);
    this.core.onClose = () => this.scene.lockPointer();
    this.wayfinding = new Orienteering(root, scene, this.expedition, {
      toast: (m, k) => this.toast(m, k),
      cue: (kind) => (kind === 'write' ? this.scene.cues?.pencil() : this.scene.cues?.discovery()),
      ahead: () => this.knownSubject(),
      overcast: () => this.scene.weather.hidesSky,
      lesson: (html, id) => this.page(html, wayLesson(id)),
    });
    this.wayfinding.sky = () => this.skyView();
    this.trailcam = new TrailCamera(root, scene, this.expedition, {
      toast: (m, k) => this.toast(m, k),
      cue: (kind) => (kind === 'write' ? scene.cues?.pencil() : kind === 'page' ? scene.cues?.pageTurn() : scene.cues?.loupe()),
      save: () => this.save(),
      open: (route) => this.openBook(route),
      redraw: () => this.logbook.render(),
    });
    this.pack = new Pack(root, roll, {
      toolbar: this.toolbar,
      scene,
      expedition: this.expedition,
      open: {
        fieldbook: () => this.openBook(this.pressing()),
        map: () => this.toMap(),
        compass: () => this.wayfinding.raise(!this.wayfinding.up),
        flashlight: () => this.toggleTorch(),
        tent: () => this.tent.keyDown(new KeyboardEvent('keydown', { code: 'KeyK' })),
      },
      clearHands: () => {
        this.study.looking = false;
        this.glasses.raise(false);
        this.tent.cancel();
      },
      lowerCompass: () => this.wayfinding.raise(false),
      focus: () => this.study.focus,
      ground: () => this.target,
      trunk: () => this.boreable(),
      prompted: () => !this.el.prompt.classList.contains('hidden'),
      notify: (event) => this.tutorial.notify(event),
      rustle: () => scene.sound.started && scene.sound.toolSound('leaves'),
    });
    registerFieldTools(this.toolbar, scene, this.expedition, { glasses: this.glasses, camera: this.trailcam, ruler: this.trackCard.ruler }, {
      toast: (m, k) => this.toast(m, k),
      subject: () => this.study.subject,
      trunk: () => this.boreable(),
      look: (on) => (this.study.looking = on),
      takeCore: () => this.takeCore(),
      openTray: () => this.pack.openTray(),
      measure: (act, at, value, id) => this.expedition.measure(measureAt(this.scene, act, at, value, id)),
    });
    this.trackCard.expert = (f) => this.study.insights.sign(f.maker, f.state, f.ageDays, f.substrate);
    this.wonderNote = new WonderNote(scene.wonders, (html, id) => this.page(html, `year:${id}`));
    scene.wonders.almanac.load(options.field ? SaveStore.read()?.wonders : null);
    scene.fauna.onHint = (id, text) => {
      if (!SaveStore.firstTime(`fauna-${id}`)) return;
      // Two of them are about what the animal is doing this very moment.
      this.notices.say(text, id === 'noticed' || id === 'dazzled' ? 'answer' : 'note', { kind: 'hint' });
    };
    this.almanac = new AlmanacPages(root, scene, (m, k, leads) => this.toast(m, k, { leads }));
    this.almanac.onNotice = (id) => this.expedition.learn(`sign:${id}`);
    this.expedition.moments = () => scene.wonders.almanac.memories.map((m) => ({ name: wonder(m.id).name, day: m.day, season: seasonOf(m.day) }));
    this.almanac.load(options.field ? SaveStore.read()?.signs : null);
    this.expedition.load(options.field, sim.mode);
    this.wayfinding.load(options.field ? SaveStore.read()?.wayfinding : null);
    this.mapDesk = new MapDesk(root, scene, this.expedition, () => sim.tiles, (m, k) => this.toast(m, k));
    this.mapDesk.onPage = (id) => this.openBook(`place:${id}`);
    this.mapDesk.bearingSource = () => {
      const b = this.wayfinding.bearing;
      return b && { magnetic: trueToDial(b.true, 0), declinationSet: b.reference === 'true' };
    };
    if (options.field) this.mapDesk.load(SaveStore.read()?.map);
    this.trailcam.load(options.field ? SaveStore.read()?.trailcam : null);
    this.logbook.load(options.field ? SaveStore.read()?.book : null);
    this.applySettings();
    this.bind();
    this.toolbar.sync();
    this.renderedLog = sim.log.length;
    this.refresh('restore');
    sim.onChange((_s, kind) => this.refresh(kind));
    scene.onFrame = (dt) => this.frame(dt);
    scene.onDawn = () => this.dawn();
    scene.onLightning = (d) => {
      if (d < 0.6) this.toast('Lightning cracks close by.', 'event');
    };
    scene.weather.onScent = (line) => this.toast(line, 'event');
    this.el.backend.textContent = scene.backend;
    if (options.startTutorial) this.tutorial.start(sim.mode === 'naturalist');
    else if (options.field) this.tutorial.resume(sim.mode === 'naturalist');
    this.showPause(true);
  }

  private template(): string {
    return `
      <div class="hud-margin"><div class="status"></div></div>
      <div class="compass hidden"><div class="compass-strip"></div><i class="compass-tick"></i></div>
      <div class="reticle"></div>
      <div class="prompt hidden"></div>
      <div class="hud-foot"><div class="camp-hint hidden"><kbd>R</kbd> Sleep until dawn <kbd>T</kbd> Wait for evening <kbd>Y</kbd> Rest five days<span class="pack"> <kbd>K</kbd> Pack up</span></div></div>
      <div class="lens-legend hidden"></div>
      <aside class="soil-card hidden"><button class="close" title="Close">✕</button><div class="body"></div></aside>
      <div class="hotbar-wrap">
        <div class="option-name"></div>
        <div class="hotbar"></div>
      </div>
      <div class="pause hidden">
        <div class="pause-card">
          <h1>Project Canopy</h1>
          <p class="muted">Click anywhere to step back into the valley.</p>
          <div class="pause-actions">
            <button data-act="resume" class="primary">Resume</button>
            <button data-act="book">Field book</button>
            <button data-act="controls" aria-expanded="false">Keys</button>
            <button data-act="save">Save</button>
            <button data-act="load">Load last save</button>
            <button data-act="skip" class="hidden">Skip the opening lessons</button>
            <button data-act="naturalist">Begin a new field book</button>
            <button data-act="expedition">New restoration challenge</button>
            <button data-act="sandbox">New sandbox</button>
          </div>
          <div class="settings">
            <label>Mouse sensitivity <input type="range" min="0.3" max="2.5" step="0.05" data-set="sensitivity"></label>
            <label>Volume <input type="range" min="0" max="1" step="0.05" data-set="volume"></label>
            <label>Light <select data-set="time"><option value="cycle">Natural cycle</option><option value="dawn">Hold dawn</option><option value="noon">Hold noon</option><option value="dusk">Hold dusk</option><option value="night">Hold night</option></select></label>
            <label>Quality <select data-set="quality"><option value="low">Low (fastest)</option><option value="medium">Medium</option><option value="high">High</option></select></label>
            <label>Wayfinding <select data-set="wayfinding"><option value="orienteering">Orienteering</option><option value="guided">Guided (directions on screen)</option></select></label>
          </div>
        </div>
        <div class="controls-card hidden" role="region" aria-label="Keys">${controlsHtml()}</div>
      </div>
      <div class="fade"></div>
      <div class="end-modal hidden"></div>
      <div class="backend"></div>`;
  }

  // ---------------------------------------------------------------- input

  private bind(): void {
    const canvas = this.scene.canvas;
    canvas.addEventListener('click', () => {
      if (!this.scene.pointerLocked && !this.modalOpen) this.scene.lockPointer();
    });
    this.el.pause.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button, input, select, label, .controls-card')) return;
      this.scene.lockPointer();
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = this.scene.pointerLocked;
      this.scene.player.enabled = locked;
      if (!locked) this.tent.cancel();
      if (!locked) this.wayfinding.release();
      if (!locked) this.glasses.release();
      // Escape, with the pack open, only closes the pack.
      const slipped = !locked && this.pack.isOpen;
      if (slipped) this.pack.close();
      if (locked || slipped) this.loosen(slipped);
      const paused = !locked && !this.modalOpen && !slipped;
      this.showPause(paused);
      this.scene.paused = paused;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.scene.pointerLocked) return;
      if (e.button === 0) this.use();
      if (e.button === 2 && !this.wayfinding.look(true)) this.study.looking = true;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.letGo();
      if (e.button !== 2) return;
      this.study.looking = false;
      this.wayfinding.look(false);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyV') this.study.looking = false;
      if (!this.wayfinding.keyUp(e) && e.code === 'KeyE') this.letGo();
      this.tent.keyUp(e.code);
      this.glasses.keyUp(e);
    });
    window.addEventListener('blur', () => (this.study.looking = false));
    window.addEventListener('blur', () => this.wayfinding.release());
    window.addEventListener('blur', () => this.glasses.release());
    document.addEventListener(
      'wheel',
      (e) => {
        if (!this.scene.pointerLocked) return;
        if (this.glasses.up) this.glasses.wheel(this.scroll.dial(e));
        else if (this.wayfinding.up) this.wayfinding.wheel(this.scroll.dial(e));
        else this.toolbar.cycle(this.scroll.pick(e));
      },
      { passive: true },
    );
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        if (!this.logbook.isOpen && !this.microscope.isOpen) this.openBook(this.pressing());
        return;
      }
      if (this.logbook.isOpen) return;
      if (this.mapDesk.isOpen) {
        this.mapDesk.key(e);
        return;
      }
      if (this.microscope.isOpen) return;
      if (e.code === 'Escape' && this.el.reticle.classList.contains('loose')) return this.showPause(true);
      if (!this.sleeping && this.pack.keyDown(e)) return;
      if (!this.sleeping && this.tent.keyDown(e)) return;
      if (!this.sleeping && this.glasses.keyDown(e)) return;
      if (!this.sleeping && this.wayfinding.keyDown(e)) return;
      if (e.code === 'Enter' && !this.tutorial.next() && !this.notices.dismiss()) this.study.showLead();
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        this.toast(this.sim.undo() ? 'Undid your last action.' : 'Nothing to undo.', 'info');
        return;
      }
      // Reaching for anything else lets the glasses down, however they were raised.
      if (this.glasses.up && e.code.startsWith('Digit') && e.code !== `Digit${this.toolbar.keyFor('binoculars')}`) this.glasses.raise(false);
      if (!e.repeat && this.toolbar.key(e.code)) return;
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') this.toolbar.cycle(e.code === 'BracketRight' ? 1 : -1);
      else if (e.code === 'KeyE') this.use(e.repeat);
      else if (e.code === 'KeyV') this.study.looking = true;
      else if (e.code === 'KeyR') this.trySleep();
      else if (e.code === 'KeyY') this.trySleep(5);
      else if (e.code === 'KeyT') this.waitForEvening();
      else if (e.code === 'KeyH' && !e.repeat) this.trailcam.press();
      else if (e.code === 'KeyJ') this.openBook('brook');
      else if (e.code === 'KeyF') this.openBook('here');
      else if (e.code === 'KeyM') this.toMap();
      else if (e.code === 'KeyO') this.cycleLens();
      else if (e.code === 'KeyL' && !e.repeat) this.toggleTorch();
    });
    this.el.soil.querySelector('.close')!.addEventListener('click', () => this.closeSoil());
    this.el.pause.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => b.addEventListener('click', () => this.pauseAction(b.dataset.act!)));
    this.el.pause.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-set]').forEach((input) =>
      input.addEventListener('input', () => {
        const key = input.dataset.set!;
        if (key === 'time') {
          this.scene.setTimeOfDay(input.value as Parameters<SceneManager['setTimeOfDay']>[0]);
          return;
        }
        const s = SaveStore.settings;
        if (key === 'quality') s.quality = input.value as typeof s.quality;
        else if (key === 'wayfinding') s.wayfinding = input.value as typeof s.wayfinding;
        else s[key as 'sensitivity' | 'volume'] = Number(input.value);
        SaveStore.settings = s;
        this.applySettings();
      }),
    );
  }

  private get modalOpen(): boolean {
    return this.trackCard.isOpen || this.core.isOpen || this.logbook.isOpen || this.mapDesk.isOpen || this.microscope.isOpen || !this.el.modal.classList.contains('hidden');
  }

  private applySettings(): void {
    const s = SaveStore.settings;
    this.scene.player.sensitivity = 0.0022 * s.sensitivity;
    this.scene.sound.setVolume(s.volume);
    this.scene.setQuality(s.quality);
    this.el.pause?.querySelectorAll<HTMLInputElement>('input[data-set]').forEach((i) => (i.value = String(s[i.dataset.set as 'sensitivity' | 'volume'])));
    const q = this.el.pause?.querySelector<HTMLSelectElement>('select[data-set="quality"]');
    if (q) q.value = s.quality;
    const guided = s.wayfinding === 'guided';
    const w = this.el.pause?.querySelector<HTMLSelectElement>('select[data-set="wayfinding"]');
    if (w) w.value = s.wayfinding;
    this.study.guided = this.wayfinding.guided = guided;
    this.el.compass.parentElement!.classList.toggle('hidden', !guided);
  }

  /** The mouse has got away though the player is still walking about: a click brings it back. */
  private loosen(loose: boolean): void {
    this.el.reticle.classList.toggle('loose', loose);
    if (loose) this.scene.player.enabled = true;
  }

  private showPause(show: boolean): void {
    this.el.pause.classList.toggle('hidden', !show);
    this.el.pause.querySelector('[data-act="skip"]')!.classList.toggle('hidden', !this.tutorial.active);
    if (!show) this.showControls(false);
    if (show) this.scene.sound.suspend();
  }

  /** Every key there is, beside the pause menu. */
  private showControls(show: boolean): void {
    this.el.pause.querySelector('.controls-card')!.classList.toggle('hidden', !show);
    this.el.pause.classList.toggle('with-controls', show);
    const button = this.el.pause.querySelector<HTMLElement>('[data-act="controls"]')!;
    button.setAttribute('aria-expanded', String(show));
    if (show) button.focus({ preventScroll: true });
  }

  private pauseAction(act: string): void {
    if (act === 'resume') this.scene.lockPointer();
    else if (act === 'book') this.openBook();
    else if (act === 'controls') this.showControls(this.el.pause.querySelector('.controls-card')!.classList.contains('hidden'));
    else if (act === 'skip') {
      this.tutorial.finish();
      this.scene.lockPointer();
    }
    else if (act === 'save') this.toast(this.save() ? 'Expedition saved.' : 'Saving failed — storage unavailable.', 'info');
    else if (act === 'load') {
      const save = SaveStore.read();
      if (!save) return this.toast('No saved expedition found.', 'warning');
      try {
        this.sim.load(save.sim);
        this.expedition.load(save.field, this.sim.mode);
        this.study.notes.clear();
        this.notices.queue.clear();
        this.toolbar.sync();
        this.wayfinding.load(save.wayfinding);
        this.trailcam.load(save.trailcam);
        this.mapDesk.load(save.map);
        this.scene.wonders.almanac.load(save.wonders);
        this.almanac.load(save.signs);
        this.logbook.load(save.book);
        this.scene.player.teleport(save.player.x, save.player.z, save.player.yaw, save.player.pitch);
        this.scene.atmosphere.phase = save.phase;
        this.scene.camp.load(save.camp);
        this.toast(`Loaded day ${this.sim.day}.`, 'info');
      } catch (err) {
        this.toast(`Could not load save: ${(err as Error).message}`, 'warning');
      }
    } else if (act === 'naturalist' || act === 'expedition' || act === 'sandbox') this.newGame(act);
  }

  newGame(mode: GameMode): void {
    this.sim.reset(mode);
    this.expedition.load(null, mode);
    this.study.notes.clear();
    this.toolbar.sync();
    this.tent.cancel();
    this.scene.camp.load(null);
    this.mapDesk.load(null);
    this.wayfinding.load(null);
    this.trailcam.load(null);
    this.scene.wonders.almanac.load(null);
    this.almanac.load(null);
    this.logbook.load(null);
    const camp = this.scene.landscape.camp;
    this.scene.player.teleport(camp.x + 1.5, camp.z + 3.5, Math.PI, -0.06);
    this.scene.atmosphere.phase = 0.262;
    this.closeSoil();
    this.notices.queue.clear();
    this.el.modal.classList.add('hidden');
    this.toast(mode === 'naturalist' ? 'A clean page. The first line is yours.' : mode === 'expedition' ? 'A new expedition begins at dawn.' : 'Sandbox: no deadlines, no disturbances.', 'info');
  }

  save(): boolean {
    const p = this.scene.player;
    return SaveStore.write({
      sim: this.sim.serialize(),
      player: { x: p.position.x, z: p.position.z, yaw: p.yaw, pitch: p.pitch },
      phase: this.scene.atmosphere.phase,
      field: this.expedition.serialize(),
      camp: this.scene.camp.save(),
      wayfinding: this.wayfinding.serialize(),
      trailcam: this.trailcam.serialize(),
      map: this.mapDesk.serialize(),
      wonders: this.scene.wonders.almanac.serialize(),
      signs: this.almanac.serialize(),
      book: this.logbook.serialize(),
    });
  }

  /** Name of what the player is looking at, if it is in their logbook. */
  private knownSubject(): string | null {
    const s = this.study.subject;
    const book = this.expedition.logbook;
    const e = s && book.entry(s.id, s.kind);
    return e && book.level(e) !== 'unknown' ? e.name : null;
  }

  /** Everything near the player that can be looked at closely. */
  private subjects(): Observable[] {
    const p = this.scene.player.position;
    const out: Observable[] = [...this.scene.observables(p.x, p.z)];
    for (const t of this.scene.landscape.trees.near(p.x, p.z, this.study.looking && this.expedition.crafts.has('tree_at_a_distance') ? KNOWN_TREE_RANGE : TREE_RANGE)) {
      const h = 20 * t.scale;
      // The trunk at eye level, and the crown.
      out.push({ kind: 'flora', id: t.id, x: t.x, y: t.y + Math.min(1.6, h * 0.4), z: t.z, radius: 0.45 });
      out.push({ kind: 'flora', id: t.id, x: t.x, y: t.y + h * 0.7, z: t.z, radius: h * 0.22 });
    }
    return out;
  }

  // ---------------------------------------------------------------- tools

  /** What the toolbar tool would do to the ground or water: one of the old kinds of work, or null for the rest. */
  private handKind(): ToolKind | null {
    const { selected, option } = this.toolbar;
    if (selected === 'corer' || selected === 'net') return selected;
    return selected === 'kit' && option ? (option.id.split(':')[0] as ToolKind) : null;
  }

  private option(): string | null {
    return this.toolbar.option?.id.split(':')[1] || null;
  }

  private cycleLens(): void {
    this.lens = (this.lens + 1) % LENS.length;
    const mode = LENS[this.lens];
    this.scene.terrain.updateOverlay(mode);
    const def = OVERLAYS.find((o) => o.id === mode);
    this.el.lens.classList.toggle('hidden', !def);
    if (def) {
      const fmt = (v: number) => (def.unit === '%' ? `${Math.round(v * 100)}%` : `${+v.toFixed(2)}${def.unit ? ` ${def.unit}` : ''}`);
      this.el.lens.innerHTML = `<b>Survey lens · ${def.label}</b><div><span>${fmt(def.min)}</span><i style="background:linear-gradient(90deg,${def.stops.join(',')})"></i><span>${fmt(def.max)}</span></div>`;
    }
  }

  /** Off, white, red, off: works whatever tool is in hand. */
  private toggleTorch(): void {
    const mode = this.scene.flashlight.cycle();
    this.scene.sound.toolSound('switch');
    this.pickTimer = 0;
    if (SaveStore.firstTime(`torch-${mode}`)) this.toast(TORCH_NOTE[mode], 'info');
  }

  /** Works out what the current tool would do at the current target. */
  private resolveAction(t: GroundTarget | null): Action | null {
    if (!t || this.wayfinding.up || this.glasses.up) return null;
    const tile = t.tile;
    const kind = this.handKind();
    if (!tile || !kind) return null;
    if (t.wild && kind !== 'corer' && kind !== 'net') return null;
    const sim = this.sim;
    const where = t.wild ? HABITAT_LABEL[this.scene.terrain.land.habitatAt(t.point.x, t.point.z)].toLowerCase() : tile.terrain === 'stream' ? 'stream' : tile.terrain === 'bank' ? 'riparian bank' : 'meadow';
    switch (kind) {
      case 'corer':
        if (t.onWater) return { label: 'The corer needs dry ground', valid: false };
        return { label: `Pull a soil core · ${where}`, valid: true, tile, sound: 'soil', tutorial: 'soil' };
      case 'net':
        if (!t.onWater) return { label: 'Aim the kick-net at the water', valid: false };
        return { label: 'Sweep the kick-net', valid: true, tile, sound: 'water', tutorial: 'kicknet' };
      case 'cobble':
        if (!t.onWater || tile.terrain !== 'stream') return { label: 'Cobbles go in the channel', valid: false };
        if (tile.hasRiffle) return { label: 'A riffle already tumbles here', valid: false };
        if (tile.hasDam) return { label: 'A beaver dam holds this reach', valid: false };
        return {
          label: 'Stack cobbles into a riffle',
          valid: true,
          tile,
          sound: 'stone',
          tutorial: 'riffle',
          run: () => {
            this.scene.water.setRiffleAnchor(tile, t.point.x, t.point.z);
            return sim.placeRiffle(tile.x, tile.z);
          },
        };
      case 'seed': {
        const sp = getFlora(this.option()!)!;
        if (t.onWater) return { label: `${sp.name} can't root in open water`, valid: false };
        if (!sp.terrains.includes(tile.terrain)) return { label: `${sp.name} belongs on ${sp.terrains.join(' or ')} ground`, valid: false };
        if (tile.plants.some((p) => p.speciesId === sp.id)) return { label: `${sp.name} is already established here`, valid: false };
        if (tile.plants.length >= 3) return { label: 'This patch is fully planted', valid: false };
        return {
          label: `Plant ${sp.name} · ${where}`,
          valid: true,
          tile,
          sound: 'leaves',
          tutorial: `plant:${sp.id}`,
          run: () => {
            this.scene.foliage.setAnchor(tile, sp.id, t.point.x, t.point.z);
            this.scene.trees.setAnchor(tile, sp.id, t.point.x, t.point.z);
            return sim.plant(tile.x, tile.z, sp.id);
          },
        };
      }
      case 'amend': {
        const a = AMENDMENTS.find((x) => x.id === this.option())!;
        if (t.onWater || tile.terrain === 'stream') return { label: 'Amendments are for soil, not water', valid: false };
        return { label: `Spread ${a.name} · pH ${tile.soil.ph.toFixed(1)}`, valid: true, tile, sound: 'soil', run: () => sim.amendSoil(tile.x, tile.z, a.id) };
      }
      case 'clear':
        if (tile.hasDam && t.onWater) return { label: 'Notch the beaver dam', valid: true, tile, sound: 'water', run: () => sim.removeDam(tile.x, tile.z) };
        if (tile.invasive > 0 && !t.onWater) return { label: 'Dig out the knotweed', valid: true, tile, sound: 'soil', run: () => sim.removeInvasive(tile.x, tile.z) };
        return { label: tile.terrain === 'stream' ? 'No dam to clear here' : 'No knotweed to clear here', valid: false };
      default:
        return null;
    }
  }

  use(held = false): void {
    if (this.sleeping) return;
    if (this.tent.previewing) return this.tent.confirm();
    if (this.glasses.up) return this.glasses.use();
    if (this.wayfinding.use()) return;
    this.calm.reach();
    if (this.trailcam.use()) return;
    // Empty hands: looking closely is all there is to do.
    if (!this.toolbar.tool) {
      this.study.looking = true;
      return;
    }
    if (this.toolbar.tool.use) {
      if (!held) this.toolbar.tool.use();
      return;
    }
    this.target = this.scene.pickGround();
    const action = this.resolveAction(this.target);
    if (!action) return;
    if (!action.valid) {
      this.toast(action.label, 'warning');
      return;
    }
    this.scene.held.trigger();
    if (action.sound) this.scene.sound.toolSound(action.sound);
    const kind = this.handKind();
    const at = this.target!.point;
    const measure = (act: Parameters<typeof measureAt>[1], value?: number, id?: string) => this.expedition.measure(measureAt(this.scene, act, at, value, id));
    if (kind === 'corer' && action.tile) {
      measure('corer', action.tile.soil.ph);
      this.openSoil(action.tile, this.target?.wild ? HABITAT_LABEL[this.scene.terrain.land.habitatAt(this.target.point.x, this.target.point.z)] : undefined);
    } else if (kind === 'net' && action.tile) {
      document.exitPointerLock();
      this.microscope.show(action.tile);
      // Whatever is wriggling in the tray goes into the logbook.
      for (const id of action.tile.fauna) if (getFauna(id)?.group === 'aquatic') this.study.note({ kind: 'fauna', id, x: at.x, y: at.y, z: at.z, radius: 0.02, state: 'in the net' });
      measure('net', action.tile.water?.tempC);
    } else if (action.run) {
      const result = action.run();
      this.toast(result.message, result.ok ? 'action' : 'warning');
      if (!result.ok) return;
      if (kind === 'seed') measure('plant', undefined, this.option() ?? undefined);
      if (kind === 'cobble') measure('riffle');
    }
    if (action.tutorial) this.tutorial.notify(action.tutorial);
    this.pickTimer = 0;
  }

  private letGo(): void {
    if (this.toolbar.tool) this.toolbar.tool.release?.();
    else this.study.looking = false;
  }

  private openSoil(tile: Tile, wildName?: string): void {
    this.el.soil.classList.remove('hidden');
    const name = wildName ? wildName : tile.terrain === 'bank' ? 'Riparian bank' : tile.terrain === 'stream' ? 'Streambed' : 'Meadow';
    this.el.soilBody.innerHTML = `<h2>${name} · soil core</h2><div class="litmus-host"></div>`;
    this.litmus.render(this.el.soilBody.querySelector('.litmus-host')!, tile);
    this.soilAt = { x: this.scene.player.position.x, z: this.scene.player.position.z };
  }

  private closeSoil(): void {
    this.el.soil.classList.add('hidden');
    this.litmus.dispose();
    this.soilAt = null;
  }

  /** Opens the field book: at an address, or without one where it was left. */
  private openBook(to?: string): void {
    document.exitPointerLock();
    this.study.looking = false;
    const was = this.logbook.isOpen;
    this.logbook.open(to);
    if (!was) this.scene.cues?.pageTurn();
    this.tutorial.notify('journal');
  }

  /** What the player most likely opens the book for: whatever has just been said, or a question that can now be answered. */
  private pressing(): string | undefined {
    const said = this.notices.queue.current?.leads;
    if (said) return said;
    const { x, z } = this.scene.player.position;
    const lead = this.expedition.leadCase(x, z);
    return lead && this.expedition.cases.progress(lead.id).status === 'ready' && this.logbook.newness.isNew(`c:${lead.id}:ready`) ? `case:${lead.id}` : undefined;
  }

  /** Unfolds the map, over the book if it is open; folding it away brings the book back at the same page. */
  private toMap(at?: Parameters<MapDesk['open']>[0]): void {
    const page = this.logbook.isOpen ? this.logbook.route : null;
    if (page) this.leaveBook();
    this.wayfinding.learn('declination');
    this.mapDesk.open(at, page ? () => this.logbook.open(page) : null);
  }

  /** Puts the book away without going back to the game, for something else that wants the screen. */
  private leaveBook(): void {
    const back = this.logbook.onClose;
    this.logbook.onClose = null;
    this.logbook.close();
    this.logbook.onClose = back;
  }

  /** The Moon or the constellation in a direction, if it can be seen. */
  private skySubject(dx: number, dy: number, dz: number): Observable | null {
    const { atmosphere, camera } = this.scene;
    const at = (id: string, x: number, y: number, z: number, state?: string): Observable => ({
      kind: 'sky', id, x: camera.position.x + x * 100, y: camera.position.y + y * 100, z: camera.position.z + z * 100, radius: 4, state,
    });
    if (this.scene.weather.hidesSky) return null;
    const m = moonDirection(this.scene.yearDay);
    const flat = Math.cos((m.altitude * Math.PI) / 180);
    const moon = [Math.sin((m.azimuth * Math.PI) / 180) * flat, Math.sin((m.altitude * Math.PI) / 180), -Math.cos((m.azimuth * Math.PI) / 180) * flat];
    const phase = moonPhase(this.scene.yearDay);
    if (m.altitude > 1 && phase.fraction > 0.04 && dx * moon[0] + dy * moon[1] + dz * moon[2] > 0.9985) return at('moon', moon[0], moon[1], moon[2], phase.name);
    const c = atmosphere.nightSky.constellationAt(this.gaze.set(dx, dy, dz));
    return c && c.separation < 5 ? at(c.id, dx, dy, dz) : null;
  }

  /** What the wayfinding lessons can see of the sky. */
  private skyView(): SkyView {
    const { atmosphere, yearDay, hour } = this.scene;
    if (this.scene.weather.hidesSky) return { hour };
    const up = (d: { azimuth: number; altitude: number }) => (d.altitude > 0 ? d : null);
    const stars = atmosphere.nightSky;
    const phase = moonPhase(yearDay);
    const moon = up(moonDirection(yearDay));
    // The horns lie across the line that points at the sun.
    const tilt = ((((phase.limb - 90) % 180) + 270) % 180) - 90;
    return {
      hour,
      sun: up(sunDirection(yearDay)),
      polaris: stars.isVisible('Polaris') ? polarisDirection(yearDay) : null,
      orion: stars.isVisible('Alnilam') ? starDirection('Alnilam', yearDay) : null,
      moon: moon && phase.fraction > 0.04 ? { ...moon, lit: phase.fraction, tilt } : null,
    };
  }

  /** The trunk in front of the player, if it is close and stout enough to bore. */
  private boreable(): GrownTree | null {
    const p = this.scene.player.position;
    const f = this.scene.player.forward();
    let best: GrownTree | null = null;
    let bestD = 2.6;
    for (const t of this.scene.landscape.trees.near(p.x, p.z, 3)) {
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (t.dbhCm < MIN_CORE_CM || d > bestD || (t.x - p.x) * f.x + (t.z - p.z) * f.z < d * 0.6) continue;
      best = t;
      bestD = d;
    }
    return best;
  }

  private takeCore(): void {
    if (!this.expedition.tools.has('borer')) return;
    const tree = this.boreable();
    if (!tree) return this.toast('Stand close to a good-sized trunk to take a core.', 'warning');
    document.exitPointerLock();
    this.scene.cues?.borer();
    this.expedition.measure(measureAt(this.scene, 'bore', tree, tree.birthYear, tree.id));
    const pinned = (c: { id: string; title: string }) => this.toast(`That dates something for <b>${c.title}</b>. The core is pinned to its evidence.`, 'goal', { leads: `case:${c.id}` });
    const read = this.expedition.bore(tree);
    const asked = this.expedition.datable(tree).length > 0;
    for (const r of read) if (r.settled) pinned(r.case);
    this.core.open(tree, this.expedition.logbook.nameOf(tree.id), read.map((r) => r.text), (score) => {
      const dated = this.expedition.markRing(tree, score);
      for (const c of dated) pinned(c);
      if (dated.length) return `That is the date you came for. It is pinned to the evidence for ${dated.map((c) => c.title).join(' and ')}.`;
      return score.hit && asked ? 'True, and written in the wood. But one tree can lose one neighbour in any year. It is not what happened to all of them.' : null;
    });
  }

  private waitForEvening(): void {
    if (this.scene.campDistance > CAMP_RANGE) return this.toast('Sit down at camp to let time pass. Press K to pitch your tent.', 'warning');
    this.pass(() => this.toast(this.scene.waitForEvening() === 'evening' ? 'The light goes long and gold.' : 'Dark now. The woods sound different.', 'event'));
  }

  private trySleep(nights = 1): void {
    if (this.scene.campDistance > CAMP_RANGE) return this.toast('You can sleep at the station, or in your tent. Press K to pitch it.', 'warning');
    if (this.sim.status !== 'playing') return;
    this.pass(() => {
      const quality = this.scene.sleep(nights);
      for (const line of this.tent.morning(quality)) this.toast(line, 'morning', { group: 'morning' });
      this.tutorial.notify('sleep');
    });
  }

  /** Fades out, lets time pass, and fades back in. */
  private pass(change: () => void, brief = false): void {
    if (this.sleeping) return;
    this.sleeping = true;
    this.el.fade.classList.toggle('brief', brief);
    this.el.fade.classList.add('on');
    setTimeout(() => {
      if (!brief) this.notices.queue.settle();
      change();
      setTimeout(() => {
        this.el.fade.classList.remove('on');
        this.sleeping = false;
      }, brief ? 250 : 700);
    }, brief ? 480 : 1300);
  }

  private dawn(): void {
    const s = this.sim.seasonInfo();
    const text = `Day ${this.sim.day}, ${s.season}.${this.sim.health().grade === 'A' ? ' The valley is thriving.' : ''}`;
    // On waking, the morning comes before any other news.
    this.notices.say(text, this.sleeping ? 'answer' : 'note', { kind: 'day', group: 'morning' });
    const line = this.scene.wonders.morning();
    if (line) this.notices.say(`<i>From Maren's almanac.</i> ${line}`, this.sleeping ? 'answer' : 'note', { kind: 'almanac', group: 'morning', leads: 'year' });
    this.save();
  }

  // ---------------------------------------------------------------- per-frame

  private frame(dt: number): void {
    // However the pause screen was left, for the valley or for the book, the game is awake again.
    if (this.scene.paused && (this.modalOpen || this.el.pause.classList.contains('hidden'))) this.scene.paused = false;
    // Reading takes as long as it takes, however slow the frames.
    const now = performance.now();
    const wall = Math.min(1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const p = this.scene.player.position;
    if (this.lastPos) {
      this.moved += Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
      if (this.moved > 12) this.tutorial.notify('move');
    }
    this.lastPos = { x: p.x, z: p.z };

    this.pickTimer -= dt;
    if (this.pickTimer <= 0) {
      this.pickTimer = 0.1;
      this.toolbar.sync();
      this.target = this.scene.pickGround();
      this.action = this.resolveAction(this.target);
      const a = this.tent.previewing ? null : this.action;
      const held = this.tent.previewing || this.wayfinding.up ? null : (this.toolbar.tool?.prompt?.() ?? null);
      const bore = this.toolbar.selected === 'borer' && this.boreable();
      this.el.prompt.classList.toggle('hidden', !bore && !((held || a) && this.worthPrompting((held ?? a)!)));
      if (bore) {
        const signs = outwardSigns(bore, this.scene.landscape.trees.near(bore.x, bore.z, COMPANY_M));
        this.el.prompt.innerHTML = `<kbd>E</kbd> Take a core from this tree${signs.length ? `<span class="signs">${signs.join(' ')}</span>` : ''}`;
        this.el.prompt.classList.remove('dim');
      } else if (held) {
        this.el.prompt.innerHTML = held.valid ? `<kbd>E</kbd> ${held.label}` : `<span class="invalid">${held.label}</span>`;
        this.el.prompt.classList.toggle('dim', !held.valid);
      } else if (a) {
        this.el.prompt.innerHTML = a.valid ? `<kbd>E</kbd> ${a.label}` : `<span class="invalid">${a.label}</span>`;
        this.el.prompt.classList.toggle('dim', !a.valid);
      }
      this.el.reticle.classList.toggle('active', !!a?.valid);
      // Against the stars, a solid dot would pass for one of them.
      this.el.reticle.classList.toggle('sky', this.scene.player.pitch > 0.12 && this.scene.atmosphere.night > 0.7);
      const showTile = !!a && this.toolbar.selected === 'kit';
      this.scene.showTile(showTile && !this.target?.wild ? (a.tile ?? this.target?.tile ?? null) : null);
      this.el.camp.classList.toggle('hidden', !this.calm.campKeys || this.tent.previewing || this.wayfinding.up);
      this.el.camp.classList.toggle('at-tent', this.scene.camp.nearest(p.x, p.z).at === 'tent');
      this.renderStatus();
      if (this.scene.atmosphere.night > 0.6 && !this.scene.flashlight.on && !this.sleeping && this.el.pause.classList.contains('hidden') && SaveStore.firstTime('torch-dark')) this.toast('It is getting dark. There is a flashlight in your pack: press <kbd>L</kbd>.', 'hint');
    }
    if (this.wayfinding.guided) this.renderCompass();
    this.study.hushed = this.tutorial.hushes || this.calm.stargazing;
    this.study.update(dt, wall);
    this.calm.update(wall, CAMP_RANGE);
    this.pack.update(wall, this.attention === 'free');
    if (this.tutorial.needsTools) this.calm.reach(1);
    const attention = this.attention;
    const speaking = this.notices.queue.current;
    // A lesson need not blink for every bird that crosses the view.
    const elsewhere = (attention === 'covered' && !this.pack.isOpen) || attention === 'glassing' || this.study.looking || this.calm.stargazing;
    this.tutorial.update(wall, elsewhere || (!!speaking && (speaking.priority !== 'answer' || !!speaking.page)));
    this.notices.update(attention);
    this.tent.update(dt);
    this.mapDesk.update(dt);
    if (attention === 'covered' || this.sleeping || this.tent.previewing) this.wayfinding.still();
    this.wayfinding.update(dt);
    this.trailcam.update(dt);
    this.glasses.update();
    this.wonderNote.update(dt);
    this.almanac.update(dt);
    if (this.soilAt && Math.hypot(p.x - this.soilAt.x, p.z - this.soilAt.z) > 8) this.closeSoil();

    this.saveTimer -= dt;
    if (this.saveTimer <= 0) {
      this.saveTimer = 45;
      this.save();
    }
  }

  private renderStatus(): void {
    const s = this.sim.seasonInfo();
    const weather = this.scene.weather.words;
    this.el.status.innerHTML = `<b>Day ${this.sim.day}</b> · ${SEASON[s.season]}, ${dayOfSeason(this.sim.day)} of ${SEASON_LENGTH} · ${this.scene.clock}${weather ? ` · <span class="weather">${weather}</span>` : ''}`;
  }

  private renderCompass(): void {
    // 360° spread over 1440px; the strip scrolls with heading.
    const heading = ((-this.scene.player.yaw * 180) / Math.PI + 360 * 10) % 360;
    const marks: string[] = [];
    const label = (deg: number, text: string, cls = '') => {
      let d = deg - heading;
      d = ((d + 540) % 360) - 180;
      if (Math.abs(d) < 75) marks.push(`<span class="${cls}" style="left:${50 + (d / 150) * 100}%">${text}</span>`);
    };
    const cards: Array<[number, string]> = [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
    for (const [deg, txt] of cards) label(deg, txt, txt.length === 1 ? 'cardinal' : '');
    for (let d = 0; d < 360; d += 15) label(d, '·', 'tick');
    const bearing = (x: number, z: number) => ((Math.atan2(x - this.scene.player.position.x, -(z - this.scene.player.position.z)) * 180) / Math.PI + 360) % 360;
    for (const m of this.scene.camp.markers) label(bearing(m.x, m.z), m.glyph, 'poi');
    for (const p of this.scene.terrain.land.places) {
      if (!this.expedition.revealed.has(p.id) || Math.hypot(p.x - this.scene.player.position.x, p.z - this.scene.player.position.z) < p.radius) continue;
      label(bearing(p.x, p.z), this.expedition.visited.has(p.id) ? '◆' : '◇', 'poi place');
    }
    this.el.compass.innerHTML = marks.join('');
  }

  // ---------------------------------------------------------------- sim events

  private refresh(kind: ChangeKind): void {
    this.scene.syncFromSim();
    if (LENS[this.lens] !== 'none') this.scene.terrain.updateOverlay(LENS[this.lens]);
    if (kind === 'restore') this.renderedLog = this.sim.log.length;
    for (const e of this.sim.log.slice(this.renderedLog)) {
      if (e.kind === 'spawn' || e.kind === 'despawn' || e.kind === 'event' || e.kind === 'goal' || (e.kind === 'warning' && !e.message.includes('withered'))) {
        this.toast(e.message, e.kind);
      }
    }
    this.renderedLog = this.sim.log.length;
    this.logbook.refresh();
    if (this.sim.mode === 'sandbox' && this.tutorial.active && kind === 'restore') this.tutorial.hide();
    if (this.sim.status !== this.shownStatus) {
      this.shownStatus = this.sim.status;
      if (this.sim.status !== 'playing') this.showEndModal();
    }
  }

  /** Says plainly that a save was lost, rather than opening an empty book without a word. */
  warnDamagedSave(copied: boolean): void {
    this.toast(`Your saved field book could not be read, so this is a fresh one.${copied ? ' The damaged file is kept in this browser as <b>canopy.save.damaged</b>.' : ''}`, 'warning');
  }

  private toast(message: string, kind: string, options: NoticeOptions = {}): void {
    this.notices.say(message, PRIORITY[kind] ?? 'note', { kind, ...options });
  }

  /** A lesson, or a page about something just witnessed. It keeps until there is a quiet moment. */
  private page(html: string, leads: string): void {
    this.notices.say(html, 'note', { page: 'lesson', fresh: Infinity, leads, onShow: () => this.scene.cues?.pencil() });
  }

  /** Whether the player has eyes to spare for a notice. */
  private get attention(): Attention {
    if (this.modalOpen || this.pack.isOpen || !this.el.pause.classList.contains('hidden')) return 'covered';
    if (this.glasses.up) return 'glassing';
    return this.study.watching || this.study.naming || this.calm.stargazing ? 'busy' : 'free';
  }

  /** A tool that works anywhere, or not here, need only say so while it is in use. */
  private worthPrompting(a: { valid: boolean }): boolean {
    const kind = this.handKind() ?? this.toolbar.selected;
    return this.calm.toolsOut || (a.valid && (kind === 'net' || kind === 'cobble' || kind === 'clear' || kind === 'tracks'));
  }

  private showEndModal(): void {
    const won = this.sim.status === 'won';
    const total = this.sim.objectives.length;
    document.exitPointerLock();
    this.el.modal.innerHTML = `
      <div class="end-card">
        <h2>${won ? 'The valley breathes again' : 'The survey is called off'}</h2>
        <p class="stars">${'★'.repeat(this.sim.stars)}${'☆'.repeat(total - this.sim.stars)}</p>
        <p>${won ? `After ${this.sim.day} days, stonefly larvae cling to cold, clear riffles beneath your alders.` : 'The stream could not recover in time. Shade, bank cover and riffles are the keys to a living stream.'}</p>
        <div class="pause-actions">
          <button data-end="expedition" class="primary">New expedition</button>
          <button data-end="sandbox">Sandbox expedition</button>
          <button data-end="view">Keep walking</button>
        </div>
      </div>`;
    this.el.modal.classList.remove('hidden');
    this.el.modal.querySelectorAll<HTMLButtonElement>('[data-end]').forEach((b) =>
      b.addEventListener('click', () => {
        this.el.modal.classList.add('hidden');
        if (b.dataset.end !== 'view') this.newGame(b.dataset.end as GameMode);
        this.scene.lockPointer();
      }),
    );
  }

  /** Test/debug hooks for automation (no pointer lock needed). */
  get debug() {
    return {
      toolbar: this.toolbar,
      pack: this.pack,
      use: () => this.use(),
      sleep: () => this.trySleep(),
      /** Pages of the older survey book, by their old names, or any address in the new one. */
      journal: (page?: string) => (page === 'controls' ? (this.showPause(true), this.showControls(true)) : this.openBook(page ?? 'brook')),
      closeJournal: () => this.logbook.close(),
      action: () => this.action?.label ?? null,
      microscopeOpen: () => this.microscope.isOpen,
      journalOpen: () => this.logbook.isOpen,
      closeMicroscope: () => this.microscope.close(),
      hidePause: () => this.showPause(false),
      expedition: this.expedition,
      logbook: this.logbook,
      core: this.core,
      takeCore: () => this.takeCore(),
      camp: this.tent,
      mapDesk: this.mapDesk,
      wayfinding: this.wayfinding,
      trailcam: this.trailcam,
      glasses: this.glasses,
      look: (on: boolean) => (this.study.looking = on),
      trackCard: this.trackCard,
      subject: () => this.study.subject,
      noticeSign: (id: string) => this.almanac.noticed.add(id),
      notices: this.notices,
      calm: this.calm,
    };
  }
}
