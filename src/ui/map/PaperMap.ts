import './map.css';
import { magneticToTrue, wrap360 } from '../../nature/Bearing';
import type { Land, PlaceId } from '../../nature/Land';
import type { PlacedEvidence } from '../../nature/EvidencePlan';
import { pathLength, surveySteps, type Pt, type TopoSheet } from '../../nature/Topo';
import type { TrailNetwork } from '../../nature/Trails';
import { MapNotes, paces, type Landmark, type PencilMark } from './MapNotes';
import { alongBearing, describeFix, drawnBearing, resect, type BearingLine } from './plotting';
import { Grips, HAND_SIZE, wrapPi, type Keep, type Pose, type Side, type View } from './grip';
import { Hands, castOnly } from './hands';
import { FOLDS, SHEET, SheetArt } from './sheet';

export type MapTool = 'hold' | 'mark' | 'measure' | 'bearing' | 'pin' | 'rub';

export interface MapWorld {
  land: Land;
  /** The brook's centre line, head to foot. */
  course: readonly Pt[];
  trails: TrailNetwork;
  evidence: readonly PlacedEvidence[];
  station: Pt;
}

export interface MapHooks {
  revealed(): ReadonlySet<PlaceId>;
  visited(): ReadonlySet<PlaceId>;
  /** Where the player really is. Only ever shown when wayfinding is guided. */
  player(): { x: number; z: number; bearing: number; day: number };
  guided(): boolean;
  onClose(): void;
  cue?(kind: 'unfold' | 'pencil'): void;
}

/** A reading from the hand compass: the magnetic bearing it gives, and whether its dial already allows for declination. */
export type BearingSource = () => { magnetic: number; declinationSet: boolean } | null;

const TOOLS: Array<{ id: MapTool; label: string; icon: string; help: string }> = [
  { id: 'hold', label: 'Hold', icon: '<path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V10m0-5.5v-1a1.5 1.5 0 0 1 3 0V10m0-5a1.5 1.5 0 0 1 3 0v6m0-3.500a1.500 1.500 0 0 1 3 0V14c0 4-2.500 7-6.500 7S7.500 19 6 16l-2-4a1.600 1.600 0 0 1 2.700-1.600L8 12"/>', help: 'Drag to move the sheet and scroll to bring it closer. Hold the right button, or <kbd>Q</kbd> <kbd>E</kbd>, to turn it until the map lies the way the land lies.' },
  { id: 'mark', label: 'Mark', icon: '<path d="M4 20l1.200-4.500L16 4.700a1.800 1.800 0 0 1 2.600 0l.700.700a1.800 1.800 0 0 1 0 2.600L8.500 18.800 4 20z"/><path d="M14.500 6.500l3 3"/>', help: 'Click to pencil a mark and write beside it. Click a mark again to change its words.' },
  { id: 'measure', label: 'Measure', icon: '<path d="M4 17c3-9 6 2 9-4s4-6 7-6"/><path d="M4 14v6M20 4v6"/>', help: 'Draw along the way you mean to walk. The line tells you how far it is, and how many paces to count.' },
  { id: 'bearing', label: 'Bearing', icon: '<path d="M3 17a9 9 0 0 1 18 0z"/><path d="M12 17l5-6M12 11.500V9M7 13l-1.500-1.500"/>', help: 'Click something you can see from where you stand, then give its bearing. Two or three lines cross where you are.' },
  { id: 'pin', label: 'I think I am here', icon: '<path d="M12 21s6-6.500 6-11a6 6 0 0 0-12 0c0 4.500 6 11 6 11z"/><path d="M12 8v2.500M12 13v.100"/>', help: 'Click where you think you are. When you next reach somewhere certain, the map will show how close you were.' },
  { id: 'rub', label: 'Rub out', icon: '<path d="M8 19l-4-4 9-10 6 5.500L11 19H8zM9 10l6 5.500M11 19h9"/>', help: 'Click pencil work to rub it out. <kbd>Ctrl</kbd> <kbd>Z</kbd> brings it back.' },
];

/** Resolution (pixels per metre) of the picture kept for moving the map about. */
const KEPT = 1.5;
const SETTLE_MS = 130;
const UNFOLD_MS = 900;
const FOLD_MS = 460;
const LOWER_MS = 480;
/** At the waist the sheet lies nearly flat: what is left of its height, and how far down the view its middle is. */
const FLAT = 0.36;
const WAIST = 0.385;
const TURN_STEP = (5 * Math.PI) / 180;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const smooth = (t: number) => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1));
/** The sheet's shadow is kept small and soft: pixels per metre, and room round the edge (m). */
const SHADE = 0.2;
const SHADE_ROOM = 130;

/** The survey sheet, unfolded in both hands. Knows where the player is, and does not say. */
export class PaperMap {
  isOpen = false;
  readonly notes = new MapNotes();
  bearingSource: BearingSource | null = null;
  private readonly world: MapWorld;
  private readonly hooks: MapHooks;
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly note: HTMLElement;
  private readonly form: HTMLFormElement;
  private readonly label: HTMLInputElement;
  private readonly survey: Generator<void, TopoSheet>;
  private art: SheetArt | null = null;
  private topo: TopoSheet | null = null;
  /** The whole sheet at moderate resolution, and the part in view drawn sharp once it lies still. */
  private kept: HTMLCanvasElement | null = null;
  private keptFor = '';
  /** The same at half the size, for when all of it is in view: a third of the work for a small graphics chip. */
  private half: { canvas: HTMLCanvasElement; of: string } | null = null;
  private sharp: { canvas: HTMLCanvasElement; view: string } | null = null;
  private view = { x: 0, z: 100, scale: 0, turn: 0 };
  /** Who has hold of the sheet, and the gloves they wear. */
  private readonly grips = new Grips(SHEET);
  private readonly hands = new Hands();
  private poses: [Pose, Pose] | null = null;
  private shade: HTMLCanvasElement | null = null;
  private cursor: { x: number; y: number } | null = null;
  /** Where a zoom step is heading, about a point that stays put; or on the way back to the whole sheet. */
  private nearing: { scale: number; x: number; y: number } | null = null;
  private homing = false;
  /** Whether the map is held down at the waist, and how far it has got there. */
  private lowered = false;
  private low = 0;
  /** Time of the last frame while anything moves, 0 when all is still. */
  private clock = 0;
  private tool: MapTool = 'hold';
  private drag: { mode: 'pan' | 'turn' | 'draw' | 'dial'; x: number; y: number; moved: number } | null = null;
  private drawing: Pt[] = [];
  private pending: BearingLine | null = null;
  private labelling: PencilMark | null = null;
  private lastNorth: BearingLine['north'] = 'magnetic';
  private readout = '';
  /** Unfolding or folding away: how far open it is, and where the hands have it. */
  private motion: { open: number; opening: boolean; grips: Array<{ side: Side; x: number; z: number; inward: number }> } | null = null;
  private frameAsked = false;
  private settleTimer = 0;
  private prepareTimer = 0;
  private guidedTimer = 0;

  constructor(parent: HTMLElement, world: MapWorld, hooks: MapHooks) {
    this.world = world;
    this.hooks = hooks;
    this.survey = surveySteps(world.land, { course: world.course, relief: world.trails.relief });
    this.root = document.createElement('div');
    this.root.className = 'paper-map hidden';
    this.root.innerHTML = `
      <canvas aria-label="Survey map of the valley"></canvas>
      <div class="pm-tools" role="toolbar" aria-label="Map tools">
        ${TOOLS.map((t, i) => `<button type="button" data-tool="${t.id}" title="${t.label} (${i + 1})"><svg viewBox="0 0 24 24">${t.icon}</svg><span>${t.label}</span><kbd>${i + 1}</kbd></button>`).join('')}
        <hr>
        <button type="button" data-act="north"><svg viewBox="0 0 24 24"><path d="M12 21V4M7 9l5-6 5 6"/></svg><span>North up</span></button>
        <button type="button" data-act="fit"><svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM9.300 4v16M14.700 4v16"/></svg><span>Whole sheet</span></button>
        <button type="button" data-act="close"><svg viewBox="0 0 24 24"><path d="M4 7l5-2v13l-5 2zM9 5l6 2v13l-6-2M15 7l5-2v13l-5 2"/></svg><span>Fold away</span><kbd>M</kbd></button>
      </div>
      <aside class="pm-note" aria-live="polite"></aside>
      <form class="pm-bearing hidden" autocomplete="off">
        <h3>Lay off a bearing</h3>
        <label class="pm-degrees"><input name="bearing" type="number" min="0" max="360" step="1" inputmode="numeric" aria-label="Bearing in degrees"><span>&deg;</span></label>
        <button type="button" data-act="compass" class="hidden">Take it from the compass</button>
        <fieldset><legend>Measured from</legend>
          <label><input type="radio" name="north" value="magnetic"> the needle (magnetic north)</label>
          <label><input type="radio" name="north" value="true"> true north</label></fieldset>
        <fieldset><legend>This is</legend>
          <label><input type="radio" name="use" value="sighting"> something I can see, looking from where I stand</label>
          <label><input type="radio" name="use" value="heading"> where I will start, and the way I will walk</label></fieldset>
        <div class="pm-row"><button type="submit" class="primary">Draw the line</button><button type="button" data-act="cancel">Leave it</button></div>
      </form>
      <input class="pm-label hidden" type="text" maxlength="40" placeholder="write a note" aria-label="Label for this mark">`;
    parent.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas')!;
    this.g = this.canvas.getContext('2d')!;
    this.note = this.root.querySelector('.pm-note')!;
    this.form = this.root.querySelector('.pm-bearing')!;
    this.label = this.root.querySelector('.pm-label')!;
    this.bind();
  }

  // ---------------------------------------------------------------- life

  /** Draws the survey up a little at a time, so opening the map later is instant. */
  prepare(): void {
    if (this.prepareTimer) return;
    this.prepareTimer = window.setTimeout(() => {
      this.prepareTimer = 0;
      const start = performance.now();
      if (this.topo) return this.hands.prepare(this.handSize);
      while (!this.topo && performance.now() - start < 5) this.advance();
      this.prepare();
    }, 40);
  }

  private advance(): void {
    const s = this.survey.next();
    if (!s.done) return;
    this.topo = s.value;
    this.art = new SheetArt({ land: this.world.land, topo: s.value, trails: this.world.trails, evidence: this.world.evidence, station: this.world.station });
  }

  open(): void {
    if (this.isOpen) return;
    while (!this.topo) this.advance();
    this.isOpen = true;
    this.root.classList.remove('hidden', 'folding');
    this.lower(false);
    this.low = 0;
    this.resize();
    if (!this.view.scale) this.fit();
    this.keepSheet();
    this.setTool('hold');
    this.hooks.cue?.('unfold');
    this.grips.still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.settleHands();
    this.motion = this.grips.still ? null : { open: this.motion?.open ?? 0, opening: true, grips: this.foldingHands() };
    this.ask();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.finishLabel();
    this.closeForm();
    this.drag = null;
    this.root.classList.add('folding');
    this.motion = { open: this.motion?.open ?? 1, opening: false, grips: this.motion?.grips ?? this.foldingHands() };
    this.ask();
    this.hooks.onClose();
  }

  /** Call every frame; it only works while guided wayfinding needs the player's mark kept up to date. */
  update(dt: number): void {
    if (!this.isOpen || !this.hooks.guided()) return;
    this.guidedTimer -= dt;
    if (this.guidedTimer > 0) return;
    this.guidedTimer = 0.25;
    this.ask();
  }

  /** The player has reached somewhere they cannot be mistaken about. Returns something to tell them, if there is. */
  arrive(landmark: Landmark): string | null {
    const words = this.notes.settle(landmark);
    if (words && this.isOpen) this.ask();
    return words;
  }

  serialize(): string {
    return this.notes.serialize();
  }

  load(saved: string | null | undefined): void {
    this.notes.load(saved);
    this.ask();
  }

  // ---------------------------------------------------------------- input

  private bind(): void {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', () => (this.drag = null));
    c.addEventListener('pointerleave', () => (this.cursor = null));
    this.root.addEventListener(
      'wheel',
      (e) => {
        if ((e.target as HTMLElement).closest('form, .pm-tools')) return;
        e.preventDefault();
        if (e.shiftKey) this.turnBy(Math.sign(e.deltaY || e.deltaX) * TURN_STEP);
        else this.zoomAt(e.offsetX, e.offsetY, Math.exp(-Math.sign(e.deltaY) * 0.16));
      },
      { passive: false },
    );
    this.root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => this.setTool(b.dataset.tool as MapTool)));
    this.root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) =>
      b.addEventListener('click', () => {
        const act = b.dataset.act;
        if (act === 'north') this.northUp();
        else if (act === 'fit') this.goHome();
        else if (act === 'close') this.close();
        else if (act === 'cancel') this.closeForm();
        else if (act === 'compass') this.takeFromCompass();
      }),
    );
    this.form.addEventListener('input', () => this.readForm());
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.layLine();
    });
    // Typing a note or a number is not steering the map.
    for (const el of [this.form, this.label]) {
      el.addEventListener('keydown', (e) => {
        const k = e as KeyboardEvent;
        k.stopPropagation();
        if (k.key === 'Escape') {
          if (el === this.form) this.closeForm();
          else this.finishLabel();
        }
        if (k.key === 'Enter' && el === this.label) this.finishLabel();
      });
    }
    this.label.addEventListener('blur', () => this.finishLabel());
    window.addEventListener('resize', () => {
      if (!this.isOpen) return;
      this.resize();
      this.ask();
    });
  }

  /** Keys while the map is open. Returns whether the key meant something. */
  key(e: KeyboardEvent): boolean {
    const pan = 60 / this.view.scale;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      e.preventDefault();
      if (this.notes.undo()) this.changed();
      return true;
    }
    if (e.code.startsWith('Digit')) {
      const t = TOOLS[Number(e.code.slice(5)) - 1];
      if (t) this.setTool(t.id);
      return !!t;
    }
    switch (e.code) {
      case 'KeyM':
        this.close();
        break;
      case 'Escape':
        if (this.pending) this.closeForm();
        else this.close();
        break;
      case 'KeyQ':
        this.turnBy(-TURN_STEP);
        break;
      case 'KeyE':
        this.turnBy(TURN_STEP);
        break;
      case 'ArrowLeft':
      case 'KeyA':
        this.panBy(-pan, 0);
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.panBy(pan, 0);
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.panBy(0, -pan);
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.panBy(0, pan);
        break;
      case 'Equal':
      case 'NumpadAdd':
        this.zoomAt(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2, 1.25);
        break;
      case 'Minus':
      case 'NumpadSubtract':
        this.zoomAt(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2, 0.8);
        break;
      case 'Space':
        // Drop the map to the waist for a look at the land, and up again.
        e.preventDefault();
        this.lower(!this.lowered);
        break;
      default:
        return false;
    }
    return true;
  }

  private lower(down: boolean): void {
    this.lowered = down;
    this.root.classList.toggle('lowered', down);
    if (this.grips.still) this.low = +down;
    this.ask();
  }

  private down(e: PointerEvent): void {
    // A touch brings the map back up before anything is drawn on it.
    if (this.lowered) return this.lower(false);
    this.canvas.setPointerCapture(e.pointerId);
    this.finishLabel();
    this.cursor = { x: e.offsetX, y: e.offsetY };
    this.homing = false;
    const mode = e.button === 2 ? 'turn' : e.button === 0 && this.tool === 'measure' ? 'draw' : e.button === 0 && this.onDial(e) ? 'dial' : 'pan';
    this.drag = { mode, x: e.offsetX, y: e.offsetY, moved: 0 };
    if (mode === 'draw') this.drawing = [this.toSheet(e.offsetX, e.offsetY)];
  }

  private move(e: PointerEvent): void {
    const d = this.drag;
    this.cursor = { x: e.offsetX, y: e.offsetY };
    // A hand near the pencil may have to make way.
    if (this.poses?.some((h) => !h.gone && Math.hypot(h.x - e.offsetX, h.y - e.offsetY) < 220)) this.ask();
    if (!d) return;
    const dx = e.offsetX - d.x;
    const dy = e.offsetY - d.y;
    d.moved += Math.hypot(dx, dy);
    if (d.mode === 'turn') {
      const cx = this.canvas.clientWidth / 2;
      const cy = this.canvas.clientHeight / 2;
      this.setTurn(this.grips.turn + wrapPi(Math.atan2(e.offsetY - cy, e.offsetX - cx) - Math.atan2(d.y - cy, d.x - cx)));
    } else if (d.mode === 'draw') {
      const p = this.toSheet(e.offsetX, e.offsetY);
      const last = this.drawing[this.drawing.length - 1];
      if (Math.hypot(p.x - last.x, p.z - last.z) * this.view.scale > 2.5) this.drawing.push(p);
      this.readout = this.lengthText(this.drawing);
      this.renderNote();
      this.ask();
    } else if (d.mode === 'dial') this.turnDial(e);
    else if (d.moved > 4) {
      const { scale, turn } = this.view;
      const c = Math.cos(turn) / scale;
      const s = Math.sin(turn) / scale;
      this.panTo(this.view.x - dx * c - dy * s, this.view.z + dx * s - dy * c);
    }
    d.x = e.offsetX;
    d.y = e.offsetY;
  }

  private up(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    this.ask();
    if (d.mode === 'draw') {
      const line = this.notes.addLine(this.drawing);
      this.drawing = [];
      if (line) {
        this.readout = this.lengthText(line.points);
        this.changed();
      } else this.ask();
      return;
    }
    if (d.mode !== 'pan' || d.moved > 5 || e.button !== 0) return;
    const p = this.toSheet(e.offsetX, e.offsetY);
    const half = this.topo!.half;
    const onMap = Math.abs(p.x) < half && Math.abs(p.z) < half;
    if (this.tool === 'rub') {
      const what = this.notes.erase(p, 16 / this.view.scale);
      if (what) this.changed();
    } else if (!onMap) return;
    else if (this.tool === 'mark') {
      const near = this.notes.marks.find((m) => Math.hypot(m.x - p.x, m.z - p.z) * this.view.scale < 14);
      this.startLabel(near ?? this.notes.addMark(p));
      this.changed();
    } else if (this.tool === 'bearing') this.openForm(this.snap(p));
    else if (this.tool === 'pin') {
      const at = this.hooks.player();
      this.notes.setPin(p, at, at.day);
      this.changed();
    }
  }

  /** Lines are laid from the printed or pencilled point one meant to hit. */
  private snap(p: Pt): Pt {
    const { trails, land, station } = this.world;
    const known: Pt[] = [
      station,
      ...this.topo!.summits,
      ...this.notes.marks,
      ...trails.nodes.filter((n) => n.kind === 'junction'),
      ...trails.crossings.map((c) => ({ x: (c.a.x + c.b.x) / 2, z: (c.a.z + c.b.z) / 2 })),
      ...land.places.filter((q) => this.hooks.revealed().has(q.id)),
    ];
    let best = p;
    let reach = 11 / this.view.scale;
    for (const k of known) {
      const d = Math.hypot(k.x - p.x, k.z - p.z);
      if (d < reach) {
        reach = d;
        best = { x: k.x, z: k.z };
      }
    }
    return best;
  }

  private changed(): void {
    this.hooks.cue?.('pencil');
    this.renderNote();
    this.ask();
  }

  private lengthText(pts: readonly Pt[]): string {
    const m = pathLength(pts);
    return `<b>${Math.round(m)} m</b> along the line, about <b>${paces(m)} paces</b>.`;
  }

  setTool(tool: MapTool): void {
    this.finishLabel();
    this.closeForm();
    this.tool = tool;
    this.readout = '';
    this.root.dataset.tool = tool;
    this.root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    this.renderNote();
    this.ask();
  }

  private renderNote(): void {
    const sightings = this.notes.bearings.filter((b) => b.use === 'sighting').length;
    const parts = [`<p>${TOOLS.find((t) => t.id === this.tool)!.help}</p>`];
    if (this.readout) parts.push(`<p class="strong">${this.readout}</p>`);
    if (this.tool === 'bearing' && sightings) parts.push(`<p class="strong">${describeFix(resect(this.notes.bearings), sightings)}</p>`);
    const pin = this.notes.pin;
    if (this.tool === 'pin' && pin) parts.push(`<p class="strong">${pin.settled ? `Last time you were ${pin.settled.metres} m out. The red ring is where you really stood.` : 'Your pin is down. Now go and find something certain.'}</p>`);
    if (this.tool === 'hold') parts.push(`<p class="faint"><kbd>Space</kbd> lowers the map so you can see the land.${this.hooks.guided() ? ' Guided wayfinding is on: the red arrow is you.' : ''}</p>`);
    this.note.innerHTML = parts.join('');
  }

  // ---------------------------------------------------------------- labels

  private startLabel(mark: PencilMark): void {
    this.labelling = mark;
    const [x, y] = this.toScreen(mark);
    this.label.value = mark.label;
    this.label.style.left = `${Math.min(this.canvas.clientWidth - 230, x + 12)}px`;
    this.label.style.top = `${y - 16}px`;
    this.label.classList.remove('hidden');
    // After the click that placed the mark has finished with the focus.
    setTimeout(() => this.label.focus());
  }

  private finishLabel(): void {
    const mark = this.labelling;
    if (!mark) return;
    this.labelling = null;
    this.notes.setLabel(mark, this.label.value);
    this.label.classList.add('hidden');
    this.label.blur();
    this.ask();
  }

  // ---------------------------------------------------------------- bearings

  private openForm(p: Pt): void {
    const reading = this.bearingSource?.() ?? null;
    this.pending = { ...p, bearing: 0, north: this.lastNorth, use: this.pending?.use ?? 'sighting' };
    this.form.classList.remove('hidden');
    this.form.querySelector('[data-act="compass"]')!.classList.toggle('hidden', !reading);
    this.writeForm();
    if (reading) this.takeFromCompass();
    this.placeForm(p);
    const input = this.field('bearing');
    setTimeout(() => {
      input.focus();
      input.select();
    });
    this.ask();
  }

  /** Beside the protractor, on whichever side has room. */
  private placeForm(p: Pt): void {
    const [x, y] = this.toScreen(p);
    const w = 268;
    const gap = this.dialRadius + 26;
    const left = x + gap + w < this.canvas.clientWidth - 200 ? x + gap : Math.max(12, x - gap - w);
    this.form.style.left = `${left}px`;
    this.form.style.top = `${clamp(y - 150, 12, Math.max(12, this.canvas.clientHeight - this.form.offsetHeight - 12))}px`;
  }

  private closeForm(): void {
    if (!this.pending) return;
    this.pending = null;
    this.form.classList.add('hidden');
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.ask();
  }

  private field(name: string): HTMLInputElement {
    return this.form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  }

  private writeForm(): void {
    const l = this.pending!;
    this.field('bearing').value = String(Math.round(l.bearing));
    this.form.querySelectorAll<HTMLInputElement>('[type="radio"]').forEach((r) => (r.checked = r.value === l[r.name as 'north' | 'use']));
  }

  private readForm(): void {
    if (!this.pending) return;
    const checked = (name: string) => this.form.querySelector<HTMLInputElement>(`[name="${name}"]:checked`)?.value;
    const typed = Number(this.field('bearing').value);
    this.pending = { ...this.pending, bearing: Number.isFinite(typed) ? wrap360(typed) : 0, north: checked('north') === 'true' ? 'true' : 'magnetic', use: checked('use') === 'heading' ? 'heading' : 'sighting' };
    this.ask();
  }

  private takeFromCompass(): void {
    const reading = this.bearingSource?.();
    if (!reading || !this.pending) return;
    // A compass with its declination set shows true bearings on the dial, and that is what gets copied down.
    this.pending = { ...this.pending, bearing: Math.round(reading.declinationSet ? magneticToTrue(reading.magnetic) : reading.magnetic), north: reading.declinationSet ? 'true' : 'magnetic' };
    this.writeForm();
    this.ask();
  }

  private layLine(): void {
    if (!this.pending) return;
    this.lastNorth = this.pending.north;
    this.notes.addBearing(this.pending);
    this.closeForm();
    this.changed();
  }

  private readonly dialRadius = 118;

  private onDial(e: PointerEvent): boolean {
    if (!this.pending) return false;
    const [x, y] = this.toScreen(this.pending);
    return Math.hypot(e.offsetX - x, e.offsetY - y) < this.dialRadius + 14;
  }

  private turnDial(e: PointerEvent): void {
    const l = this.pending;
    if (!l) return;
    const p = this.toSheet(e.offsetX, e.offsetY);
    const drawn = (Math.atan2(p.x - l.x, -(p.z - l.z)) * 180) / Math.PI;
    // Undo whatever drawnBearing would add, to get back the figure to read off.
    const offset = drawnBearing({ ...l, bearing: 0 });
    this.pending = { ...l, bearing: wrap360(Math.round(drawn - offset)) };
    this.writeForm();
    this.ask();
  }

  // ---------------------------------------------------------------- the view

  private toSheet(sx: number, sy: number): Pt {
    const { x, z, scale } = this.view;
    const { sag } = this.grips;
    const turn = this.view.turn + sag.turn;
    const dx = (sx - this.canvas.clientWidth / 2 - sag.x) / scale;
    const dy = (sy - this.canvas.clientHeight / 2 - sag.y) / scale;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    return { x: x + dx * c + dy * s, z: z - dx * s + dy * c };
  }

  private toScreen(p: Pt): [number, number] {
    const { x, z, scale } = this.view;
    const { sag } = this.grips;
    const turn = this.view.turn + sag.turn;
    const c = Math.cos(turn) * scale;
    const s = Math.sin(turn) * scale;
    return [this.canvas.clientWidth / 2 + sag.x + (p.x - x) * c - (p.z - z) * s, this.canvas.clientHeight / 2 + sag.y + (p.x - x) * s + (p.z - z) * c];
  }

  private get fitScale(): number {
    return Math.min((this.canvas.clientHeight - 36) / (SHEET.bottom - SHEET.top), (this.canvas.clientWidth - 80) / (SHEET.right - SHEET.left));
  }

  fit(): void {
    this.look(0, (SHEET.top + SHEET.bottom) / 2, this.fitScale);
  }

  /** The whole sheet again, north up, with the hands bringing it back. */
  private goHome(): void {
    if (this.grips.still) return this.fit();
    this.homing = true;
    this.nearing = null;
    this.northUp();
  }

  private northUp(): void {
    this.grips.turnTo(this.grips.turn - wrapPi(this.grips.turn), false);
    this.ask();
  }

  /** Looks at a point (m) at a given scale (pixels per metre) and turn (degrees clockwise). */
  look(x: number, z: number, scale: number, turn = 0): void {
    this.view = { x, z, scale, turn: (turn * Math.PI) / 180 };
    this.nearing = null;
    this.homing = false;
    this.grips.follow(this.view.turn);
    this.settleHands();
    this.ask();
  }

  private panTo(x: number, z: number): void {
    this.view.x = clamp(x, SHEET.left, SHEET.right);
    this.view.z = clamp(z, SHEET.top, SHEET.bottom);
    this.ask();
  }

  private panBy(right: number, down: number): void {
    const c = Math.cos(this.view.turn);
    const s = Math.sin(this.view.turn);
    this.panTo(this.view.x + right * c + down * s, this.view.z - right * s + down * c);
  }

  private zoomAt(sx: number, sy: number, k: number): void {
    this.homing = false;
    this.nearing = { scale: clamp((this.nearing?.scale ?? this.view.scale) * k, this.fitScale * 0.75, 5), x: sx, y: sy };
    if (this.grips.still) this.approach(1);
    this.ask();
  }

  /** Carries the sheet part of the way to where a zoom step or "whole sheet" is taking it. Over in a few frames. */
  private approach(dt: number): void {
    const near = this.nearing;
    if (near) {
      const before = this.toSheet(near.x, near.y);
      const left = Math.log(near.scale / this.view.scale) * Math.exp(-dt / 0.055);
      this.view.scale = Math.abs(left) < 0.002 ? near.scale : near.scale * Math.exp(-left);
      const after = this.toSheet(near.x, near.y);
      this.panTo(this.view.x + before.x - after.x, this.view.z + before.z - after.z);
      if (this.view.scale === near.scale) this.nearing = null;
    } else if (this.homing) {
      const k = Math.exp(-dt / 0.12);
      const z = (SHEET.top + SHEET.bottom) / 2;
      const { view } = this;
      const left = Math.log(this.fitScale / view.scale) * k;
      const close = Math.abs(left) < 0.001 && Math.hypot(view.x, view.z - z) * view.scale * k < 0.4;
      view.x = close ? 0 : view.x * k;
      view.z = close ? z : z + (view.z - z) * k;
      view.scale = close ? this.fitScale : this.fitScale * Math.exp(-left);
      this.homing = !close;
    }
  }

  private setTurn(turn: number): void {
    this.grips.follow(turn);
    this.view.turn = wrapPi(turn);
    this.ask();
  }

  private turnBy(by: number): void {
    this.grips.turnTo(this.grips.goal + by);
    this.ask();
  }

  private resize(): void {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.root.clientWidth * ratio);
    this.canvas.height = Math.round(this.root.clientHeight * ratio);
    this.sharp = null;
    this.hands.prepare(this.handSize);
    this.settleHands();
  }

  /** The largest a hand is drawn, in canvas pixels to the hand unit. */
  private get handSize(): number {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    return Math.min((h - 36) / 864, (w - 80) / 752) * HAND_SIZE * ratio * 1.1;
  }

  // ---------------------------------------------------------------- the hands

  private get held(): View {
    return { width: this.canvas.clientWidth, height: this.canvas.clientHeight, x: this.view.x, z: this.view.z, scale: this.view.scale, fit: this.fitScale };
  }

  /** Hands at ease on the sheet as it lies, without a movement to get there. */
  private settleHands(): void {
    if (this.view.scale && this.canvas.clientWidth) this.grips.place(this.held, this.wanted());
  }

  /** What is being read or drawn, and must not disappear under a thumb. */
  private wanted(): Keep[] {
    const out: Keep[] = [];
    // The mouse that turns the sheet is not pointing at anything on it.
    if (this.cursor && this.drag?.mode !== 'turn') out.push({ ...this.cursor, r: 30 });
    if (this.labelling) out.push({ x: this.label.offsetLeft - 16, y: this.label.offsetTop, w: this.label.offsetWidth + 16, h: this.label.offsetHeight, r: 10 });
    if (this.pending) {
      const [x, y] = this.toScreen(this.pending);
      out.push({ x, y, r: this.dialRadius + 6 });
    }
    return out;
  }

  private get ratio(): number {
    return this.canvas.width / (this.canvas.clientWidth || 1);
  }

  // ---------------------------------------------------------------- drawing

  /** Print, the last naturalist's pencil and forty years of folding, everything that does not change in the hand. */
  private paintSheet(g: CanvasRenderingContext2D): void {
    const art = this.art!;
    art.paint(g);
    art.paintMaren(g, this.hooks.revealed(), this.hooks.visited());
    art.paintWear(g);
  }

  private keepSheet(): void {
    const known = [...this.hooks.revealed(), '|', ...this.hooks.visited()].join();
    if (this.kept && this.keptFor === known) return;
    const c = this.kept ?? document.createElement('canvas');
    c.width = Math.ceil((SHEET.right - SHEET.left) * KEPT);
    c.height = Math.ceil((SHEET.bottom - SHEET.top) * KEPT);
    const g = c.getContext('2d')!;
    g.scale(KEPT, KEPT);
    g.translate(-SHEET.left, -SHEET.top);
    this.paintSheet(g);
    this.kept = c;
    this.keptFor = known;
    this.sharp = null;
  }

  private ask(): void {
    if (this.frameAsked) return;
    this.frameAsked = true;
    requestAnimationFrame((now) => {
      this.frameAsked = false;
      this.render(now);
    });
  }

  private transform(g: CanvasRenderingContext2D): void {
    const { x, z, scale, turn } = this.view;
    const { sag } = this.grips;
    const k = this.ratio;
    const flat = this.tilt(1) - this.tilt(0);
    g.setTransform(k, 0, 0, k * flat, this.canvas.width / 2 + sag.x * k, this.canvas.height * this.tilt(0.5) + sag.y * k);
    g.rotate(turn + sag.turn);
    g.scale(scale, scale);
    g.translate(-x, -z);
  }

  private render(now: number): void {
    if (!this.art || !this.kept) return;
    const { g, canvas, motion } = this;
    // After a rest, the first frame is one frame long.
    const dt = this.clock ? clamp((now - this.clock) / 1000, 0.001, 0.25) : 1 / 60;
    this.clock = now;
    const own = this.view;
    if (motion) {
      motion.open += (motion.opening ? 1000 / UNFOLD_MS : -1000 / FOLD_MS) * dt;
      if (motion.open > 0 && motion.open < 1) {
        if (this.low) this.view = this.lowView(own);
        this.paintFolding(motion.open, motion.grips);
        this.view = own;
        this.ask();
        return;
      }
      this.motion = null;
      if (!motion.opening) this.root.classList.add('hidden');
    }
    if (!this.isOpen) {
      this.clock = 0;
      return;
    }
    this.approach(dt);
    this.low = clamp(this.low + ((this.lowered ? 1 : -1) * dt * 1000) / LOWER_MS, 0, 1);
    // Held away from the eye, all of the sheet comes into view, wherever one was reading.
    if (this.low) this.view = this.lowView(own);
    const busy = this.grips.step(dt, this.held, this.low ? [] : this.wanted()) || !!this.nearing || this.homing || (this.low > 0 && this.low < 1);
    own.turn = this.view.turn = wrapPi(this.grips.turn);
    const { sag } = this.grips;
    const poses = (this.poses = this.grips.poses());
    if (this.low) {
      const h = canvas.clientHeight;
      for (const p of poses) {
        const by = this.tilt(p.y / h) * h - p.y;
        p.y += by;
        p.wristY += by;
      }
    }
    const view = Object.values(this.view).join();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of poses) this.hands.back(g, p, this.ratio);
    this.paintShade(g);
    this.transform(g);
    if (this.sharp?.view === view && !sag.turn && !this.low) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.sharp.canvas, 0, 0);
      this.transform(g);
    } else {
      // Lying flat it is squeezed one way only, which shimmers without the slower filter.
      g.imageSmoothingQuality = this.low ? 'high' : 'low';
      g.drawImage(this.view.scale * this.ratio < KEPT * 0.45 ? this.halved() : this.kept, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
      clearTimeout(this.settleTimer);
      this.settleTimer = window.setTimeout(() => this.sharpen(view), SETTLE_MS);
    }
    if (sag.turn) this.paintSag(g, sag.turn);
    this.paintPencil(g);
    this.transform(g);
    this.paintThumbs(g, poses);
    this.view = own;
    if (busy) this.ask();
    else this.clock = 0;
  }

  private lowView(own: { x: number; z: number; scale: number; turn: number }): typeof own {
    const k = smooth(this.low);
    const z = (SHEET.top + SHEET.bottom) / 2;
    const scale = own.scale * (Math.min(own.scale, this.fitScale) / own.scale) ** k;
    // The middle goes back in step with the scale, so the sheet draws straight away.
    const t = own.scale === scale ? k : (1 / scale - 1 / own.scale) / (1 / this.fitScale - 1 / own.scale);
    return { x: own.x * (1 - t), z: own.z + (z - own.z) * t, scale, turn: own.turn };
  }

  /** Where a height in the view (0 – 1) goes as the map is lowered. */
  private tilt(y: number): number {
    const k = smooth(this.low);
    return 0.5 + WAIST * k + (y - 0.5) * (1 - (1 - FLAT) * k);
  }

  private halved(): HTMLCanvasElement {
    if (this.half?.of === this.keptFor) return this.half.canvas;
    const kept = this.kept!;
    const canvas = this.half?.canvas ?? document.createElement('canvas');
    canvas.width = kept.width >> 1;
    canvas.height = kept.height >> 1;
    const g = canvas.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(kept, 0, 0, canvas.width, canvas.height);
    this.half = { canvas, of: this.keptFor };
    return canvas;
  }

  /** The sheet's own shadow, on the hands and the ground below it. */
  private paintShade(g: CanvasRenderingContext2D): void {
    const w = SHEET.right - SHEET.left + SHADE_ROOM * 2;
    const h = SHEET.bottom - SHEET.top + SHADE_ROOM * 2;
    if (!this.shade) {
      this.shade = document.createElement('canvas');
      this.shade.width = Math.ceil(w * SHADE);
      this.shade.height = Math.ceil(h * SHADE);
      const s = this.shade.getContext('2d')!;
      s.scale(SHADE, SHADE);
      s.translate(SHADE_ROOM - SHEET.left, SHADE_ROOM - SHEET.top);
      castOnly(s, this.art!.outline, 'rgba(0, 0, 0, 0.62)', 78 * SHADE);
    }
    this.transform(g);
    // Always straight down the screen, however the sheet is turned.
    const m = new DOMMatrix([1, 0, 0, 1, 0, 14 * this.ratio]).multiply(g.getTransform());
    g.setTransform(m);
    g.drawImage(this.shade, SHEET.left - SHADE_ROOM, SHEET.top - SHADE_ROOM, w, h);
  }

  /** The side nobody is holding falls away from the light. */
  private paintSag(g: CanvasRenderingContext2D, sag: number): void {
    const a = -this.view.turn;
    const cx = (SHEET.left + SHEET.right) / 2;
    const cz = (SHEET.top + SHEET.bottom) / 2;
    const reach = 950 * Math.sign(sag);
    const fall = g.createLinearGradient(cx, cz, cx + Math.cos(a) * reach, cz + Math.sin(a) * reach);
    fall.addColorStop(0, 'rgba(36, 24, 8, 0)');
    fall.addColorStop(1, `rgba(36, 24, 8, ${Math.min(0.2, Math.abs(sag) * 8)})`);
    g.fillStyle = fall;
    g.fillRect(SHEET.left + 8, SHEET.top + 8, SHEET.right - SHEET.left - 16, SHEET.bottom - SHEET.top - 16);
  }

  /** Thumbs over the edge, and their shadows where there is paper to fall on. Expects the sheet's own transform. */
  private paintThumbs(g: CanvasRenderingContext2D, poses: readonly Pose[]): void {
    g.save();
    g.beginPath();
    g.rect(SHEET.left + 3, SHEET.top + 3, SHEET.right - SHEET.left - 6, SHEET.bottom - SHEET.top - 6);
    g.clip();
    for (const p of poses) this.hands.shadow(g, p, this.ratio);
    g.restore();
    for (const p of poses) this.hands.front(g, p, this.ratio);
  }

  /** Redraws what is in view at full resolution once the map lies still. */
  private sharpen(view: string): void {
    if (!this.isOpen || this.drag || this.motion || this.clock || this.low || Object.values(this.view).join() !== view) return;
    const c = this.sharp?.canvas ?? document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d')!;
    this.transform(g);
    this.paintSheet(g);
    this.sharp = { canvas: c, view };
    this.ask();
  }

  /** Accordion first, then the long folds: each panel foreshortened and shaded as it turns to face the reader. */
  private paintFolding(p: number, grips = this.foldingHands()): void {
    const { g, canvas } = this;
    // A bundle small enough for both hands; they draw it apart, and then the long folds drop open.
    const across = (1 - smooth((p - 0.16) / 0.56)) * 1.22;
    const down = (1 - smooth((p - 0.4) / 0.6)) * 1.2;
    const xs = [SHEET.left, ...FOLDS.x, SHEET.right];
    const zs = [SHEET.top, ...FOLDS.z, SHEET.bottom];
    // Rises from the pack as it opens, and stays centred on what will be in view.
    const cx = this.view.x;
    const cz = this.view.z;
    const size = 0.86 + 0.14 * ease(p);
    this.transform(g);
    const lie = new DOMMatrix([1, 0, 0, 1, 0, (1 - ease(p / 0.62)) * canvas.height * 0.86])
      .multiply(g.getTransform())
      .translate(cx, cz)
      .scale(size, size)
      .translate(-cx, -cz);
    const kx = Math.cos(across);
    const kz = Math.cos(down);
    const poses = grips.map(({ side, x, z, inward }) => {
      const i = xs.findLastIndex((v, n) => n < xs.length - 1 && x >= v);
      const j = zs.findLastIndex((v, n) => n < zs.length - 1 && z >= v);
      const lean = (i % 2 ? 1 : -1) * Math.sin(across) * 0.16;
      const q = lie.transformPoint({
        x: cx + (x - cx) * kx + (j % 2 ? 1 : -1) * Math.sin(down) * 0.1 * (z - zs[j]),
        y: cz + (z - cz) * kz + lean * (x - xs[i] - (i % 2 ? xs[i + 1] - xs[i] : 0)),
      });
      return this.grips.poseAt(side, q.x / this.ratio, q.y / this.ratio, inward + this.view.turn);
    });
    this.poses = null;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const q of poses) this.hands.back(g, q, this.ratio);
    g.setTransform(lie);
    let x = cx + (SHEET.left - cx) * kx;
    for (let i = 0; i < xs.length - 1; i++) {
      const w = xs[i + 1] - xs[i];
      const lean = (i % 2 ? 1 : -1) * Math.sin(across) * 0.16;
      let z = cz + (SHEET.top - cz) * kz;
      for (let j = 0; j < zs.length - 1; j++) {
        const h = zs[j + 1] - zs[j];
        g.save();
        // Alternate edges lie nearer the eye, which is what makes it an accordion rather than a squashed picture.
        g.transform(kx, lean, (j % 2 ? 1 : -1) * Math.sin(down) * 0.1, kz, x, z + (i % 2 ? -lean * w : 0));
        g.drawImage(this.kept!, (xs[i] - SHEET.left) * KEPT, (zs[j] - SHEET.top) * KEPT, w * KEPT, h * KEPT, 0, 0, w + 0.8, h + 0.8);
        g.fillStyle = `rgba(30, 20, 8, ${(i % 2 ? 0.5 : 0.12) * Math.sin(across) + (j % 2 ? 0.4 : 0.1) * Math.sin(down)})`;
        g.fillRect(0, 0, w + 0.8, h + 0.8);
        g.restore();
        z += h * kz;
      }
      x += w * kx;
    }
    for (const q of poses) this.hands.front(g, q, this.ratio);
  }

  /** Where each hand has the sheet while it opens or folds. One that will end up out of view still helps. */
  private foldingHands(): Array<{ side: Side; x: number; z: number; inward: number }> {
    const helper = new Grips(SHEET);
    helper.follow(this.view.turn);
    helper.place({ ...this.held, x: 0, z: (SHEET.top + SHEET.bottom) / 2, scale: this.fitScale });
    const now = this.grips.spots();
    return helper.spots().map((s, i) => (now[i].mode === 'gone' ? s : now[i]));
  }

  /** Everything the player has drawn, over the print. */
  private paintPencil(g: CanvasRenderingContext2D): void {
    const art = this.art!;
    const { notes } = this;
    const half = this.topo!.half;
    // Pencil is a real width on the paper, but never too fine to see.
    const lead = Math.max(1.5, 1.3 / this.view.scale);
    const text = Math.max(14, 12.5 / this.view.scale);
    g.save();
    g.beginPath();
    g.rect(-half, -half, half * 2, half * 2);
    g.clip();
    notes.lines.forEach((l, i) => {
      art.scrawl(g, l.points, lead * 1.15, i + 3, 'graphite', 0.4);
      const mid = l.points[Math.floor(l.points.length / 2)];
      const m = pathLength(l.points);
      art.write(g, `${Math.round(m)} m, ${paces(m)} p`, mid.x + text * 0.6, mid.z - text * 0.9, text * 0.95);
    });
    if (this.drawing.length > 1) art.scrawl(g, this.drawing, lead * 1.15, 1, 'graphite', 0.4);

    const fix = resect(notes.bearings);
    if (fix && fix.cuts.length === 3) {
      g.save();
      g.beginPath();
      fix.cuts.forEach((c) => g.lineTo(c.x, c.z));
      g.closePath();
      g.globalAlpha = 0.3;
      g.fillStyle = art.pencilStyle(g, 'red');
      g.fill();
      g.restore();
      art.scrawl(g, [...fix.cuts, fix.cuts[0]], lead, 71, 'red', 0.3);
    }
    notes.bearings.forEach((b, i) => this.paintBearing(g, b, lead, text, i + 11));
    if (this.pending) this.paintBearing(g, this.pending, lead, text, 99);
    if (fix) this.ring(g, fix.at, Math.max(7, 7 / this.view.scale), lead, 'red', 83);

    for (const [i, m] of notes.marks.entries()) {
      const r = Math.max(4.5, 5 / this.view.scale);
      art.scrawl(g, [{ x: m.x - r, z: m.z - r }, { x: m.x + r, z: m.z + r }], lead * 1.2, i, 'graphite', 0.4);
      art.scrawl(g, [{ x: m.x + r, z: m.z - r }, { x: m.x - r, z: m.z + r }], lead * 1.2, i + 50, 'graphite', 0.4);
      if (m.label && m !== this.labelling) art.write(g, m.label, m.x + r * 1.9, m.z - r * 0.4, text * 1.15, -2);
    }
    this.paintPin(g, lead, text);
    if (this.hooks.guided()) {
      const p = this.hooks.player();
      const r = 13 / this.view.scale;
      const tip = (turn: number, k: number) => alongBearing(p, p.bearing + turn, r * k);
      g.save();
      g.beginPath();
      for (const q of [tip(0, 1.3), tip(142, 1), tip(180, 0.4), tip(218, 1)]) g.lineTo(q.x, q.z);
      g.closePath();
      g.globalAlpha = 0.85;
      g.fillStyle = '#a8331f';
      g.fill();
      g.restore();
    }
    g.restore();
    if (this.pending) this.paintDial(g, this.pending);
  }

  private ring(g: CanvasRenderingContext2D, p: Pt, r: number, lead: number, color: 'graphite' | 'red', seed: number): void {
    const pts = Array.from({ length: 19 }, (_, i) => ({ x: p.x + Math.cos(i * 0.37) * r, z: p.z + Math.sin(i * 0.37) * r }));
    this.art!.scrawl(g, pts, lead, seed, color, 0.35);
  }

  private paintBearing(g: CanvasRenderingContext2D, b: BearingLine, lead: number, text: number, seed: number): void {
    const art = this.art!;
    const way = drawnBearing(b);
    // As far as the edge of the map.
    const half = this.topo!.half;
    const d = alongBearing({ x: 0, z: 0 }, way, 1);
    const reach = Math.min(d.x ? ((d.x > 0 ? half : -half) - b.x) / d.x : Infinity, d.z ? ((d.z > 0 ? half : -half) - b.z) / d.z : Infinity);
    art.scrawl(g, [b, alongBearing(b, way, reach)], lead * 0.85, seed, 'graphite', 0.25);
    this.ring(g, b, Math.max(5, 5 / this.view.scale), lead, 'graphite', seed + 20);
    const out = Math.min(reach * 0.6, 120 / this.view.scale);
    if (b.use === 'heading') {
      const tip = alongBearing(b, way, out * 1.5);
      const barb = Math.max(9, 9 / this.view.scale);
      art.scrawl(g, [alongBearing(tip, way + 155, barb), tip, alongBearing(tip, way + 205, barb)], lead, seed + 5, 'graphite', 0.2);
    }
    const at = alongBearing(b, way, out);
    // Written along the line, and never upside down on the sheet.
    const tilt = wrap360(way - 90 + 90) - 90;
    const flip = tilt > 90 ? 180 : 0;
    const lift = alongBearing(at, tilt + flip, text * 0.75);
    art.write(g, `${Math.round(b.bearing)}° ${b.north === 'magnetic' ? 'mag' : 'true'}`, lift.x, lift.z, text * 0.95, tilt + flip, 'center');
  }

  private paintPin(g: CanvasRenderingContext2D, lead: number, text: number): void {
    const pin = this.notes.pin;
    if (!pin) return;
    const art = this.art!;
    const r = Math.max(8, 9 / this.view.scale);
    this.ring(g, pin, r, lead * 1.3, 'graphite', 61);
    this.ring(g, pin, r * 0.22, lead * 1.5, 'graphite', 62);
    art.write(g, 'here?', pin.x + r * 1.5, pin.z - r * 0.7, text * 1.2, -3);
    if (!pin.settled) return;
    // The truth, in red, once it can no longer spoil anything.
    this.ring(g, pin.truth, r * 0.8, lead * 1.2, 'red', 63);
    const l = Math.hypot(pin.truth.x - pin.x, pin.truth.z - pin.z);
    if (l > r * 2.2) {
      const at = (k: number) => ({ x: pin.x + (pin.truth.x - pin.x) * k, z: pin.z + (pin.truth.z - pin.z) * k });
      art.scrawl(g, [at(r / l), at(1 - (r * 0.8) / l)], lead, 64, 'red', 0.4);
    }
    art.write(g, `was here, ${pin.settled.metres} m`, pin.truth.x + r * 1.3, pin.truth.z + r * 1.1, text, -2, 'left', 'red');
  }

  /** A celluloid protractor, its zero on whichever north the figure is measured from. */
  private paintDial(g: CanvasRenderingContext2D, l: BearingLine): void {
    if (this.low) return;
    const [x, y] = this.toScreen(l);
    const k = this.ratio;
    const r = this.dialRadius;
    g.save();

    g.setTransform(k, 0, 0, k, x * k, y * k);
    g.rotate(this.view.turn + (l.north === 'magnetic' ? (magneticToTrue(0) * Math.PI) / 180 : 0));
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.arc(0, 0, r * 0.34, 0, 7, true);
    g.fillStyle = 'rgba(244, 238, 206, 0.34)';
    g.fill();
    g.strokeStyle = 'rgba(60, 44, 24, 0.55)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.moveTo(r * 0.34, 0);
    g.arc(0, 0, r * 0.34, 0, 7);
    g.stroke();
    g.fillStyle = '#33291b';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let a = 0; a < 360; a += 5) {
      g.save();
      g.rotate((a * Math.PI) / 180);
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(0, -r + (a % 30 === 0 ? 13 : a % 10 === 0 ? 9 : 5));
      g.stroke();
      if (a % 30 === 0) {
        g.font = `${a % 90 === 0 ? 600 : 400} 11px 'Franklin Gothic Medium', Arial, sans-serif`;
        g.fillText(a === 0 ? (l.north === 'magnetic' ? 'MN' : 'N') : String(a), 0, -r + 22);
      }
      g.restore();
    }
    // The arm reads the bearing itself, which for a sighting points away from the drawn line.
    g.rotate((l.bearing * Math.PI) / 180);
    g.strokeStyle = '#a8331f';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r + 2);
    g.moveTo(-5, -r + 12);
    g.lineTo(0, -r + 1);
    g.lineTo(5, -r + 12);
    g.stroke();
    g.restore();
  }
}
