import './glasses.css';
import type { Expedition } from '../nature/Expedition';
import type { SceneManager } from '../world/SceneManager';

/** A press shorter than this (s) leaves the glasses up; a longer one lets them down again on release. */
const HOLD = 0.35;
/** The two hints are shown until they have been taken up, or this many times. */
const SHOWINGS = 4;
const PUT_DOWN = new Set(['KeyN', 'KeyH', 'KeyM', 'KeyJ', 'KeyF']);

export interface GlassesHooks {
  /** Puts away anything else in the hands. */
  clearHands(): void;
}

/** The player's side of the field glasses: G to raise them, the wheel to focus, and two short hints. */
export class Glasses {
  private readonly root: HTMLElement;
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly hooks: GlassesHooks;
  private readonly note: HTMLElement;
  private held: { since: number; raised: boolean } | null = null;
  private shown = 0;
  private turned = false;
  private studied = false;
  private wasRaised = false;
  private lastTurn = 0;

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, hooks: GlassesHooks) {
    this.root = root;
    this.scene = scene;
    this.expedition = expedition;
    this.hooks = hooks;
    this.note = document.createElement('div');
    this.note.className = 'glasses-note';
    root.appendChild(this.note);
  }

  get up(): boolean {
    return this.scene.binoculars.up;
  }

  /** Returns whether the key was for the glasses. */
  keyDown(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.code === 'KeyG') {
      if (!e.repeat && this.expedition.tools.has('binoculars')) {
        // The event's own time: on a slow machine, handlers can run long after the key moved.
        this.held = { since: e.timeStamp, raised: !this.up };
        if (!this.up) this.raise(true);
      }
      return true;
    }
    if (!this.up) return false;
    // Reaching for the compass, the camera, a map, the journal or a tool lets them down first.
    if (PUT_DOWN.has(e.code) || e.code.startsWith('Digit')) this.raise(false);
    if (e.code === 'KeyV') this.studied = true;
    return false;
  }

  keyUp(e: KeyboardEvent): void {
    if (e.code !== 'KeyG' || !this.held) return;
    const tapped = e.timeStamp - this.held.since < HOLD * 1000;
    // A tap raises or lowers them; holding shows a quick look and no more.
    if (!tapped || !this.held.raised) this.raise(false);
    this.held = null;
  }

  wheel(dir: number): boolean {
    if (!this.up) return false;
    if (dir && this.scene.binoculars.raised) {
      const now = performance.now();
      const quick = now - this.lastTurn < 70;
      this.lastTurn = now;
      this.turned = true;
      // Rolled away from the hand, it reaches farther off.
      this.scene.binoculars.turnWheel(-dir * (quick ? 2.5 : 1));
    }
    return true;
  }

  /* For a tool belt: taking them in hand raises them, putting them back lets them down. */

  select(): void {
    if (this.expedition.tools.has('binoculars')) this.raise(true);
  }

  deselect(): void {
    this.raise(false);
  }

  /** E or a click: raises them if they are down; if they are up, focuses afresh on what is in the middle. */
  use(): void {
    if (!this.up) this.select();
    else this.scene.binoculars.refocus();
  }

  /** Lets go of the key, as when the window loses the mouse. */
  release(): void {
    if (this.held?.raised) this.raise(false);
    this.held = null;
  }

  raise(up: boolean): void {
    if (up) this.hooks.clearHands();
    this.scene.binoculars.up = up;
  }

  /** Call once a frame. */
  update(): void {
    const { raised } = this.scene.binoculars;
    // The belt steps aside while they are on their way up, so nothing is drawn across them.
    this.root.classList.toggle('glasses-rising', this.up || raised);
    if (raised === this.wasRaised) return;
    this.wasRaised = raised;
    this.root.classList.toggle('glasses-up', raised);
    const hints = raised && this.shown < SHOWINGS ? [this.studied ? '' : 'Hold <kbd>V</kbd> on an animal to study it', this.turned ? '' : 'They focus by themselves; the <kbd>wheel</kbd> turns the focus by hand', this.shown ? '' : '<kbd>G</kbd> lets them down'].filter(Boolean) : [];
    if (raised) this.shown++;
    this.note.innerHTML = hints.map((h) => `<span>${h}</span>`).join('');
    this.note.classList.toggle('on', hints.length > 0);
  }
}
