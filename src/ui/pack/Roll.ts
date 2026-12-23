import { Scroll } from '../Scroll';
import { layCloth } from './cloth';
import { HoldToPick, following, nearest, neighbour, type Spot } from './pointing';
import './pack.css';

/** Something laid out on the canvas to choose from: the pack, or the seedling tray. */
export interface Layout {
  name: 'pack' | 'tray';
  label: string;
  /** Everything on the canvas. Whatever can be chosen has `data-pick` with its id. */
  html(): string;
  /** What the luggage tag says of a thing. */
  about(id: string): string;
  /** Where the eye falls first. */
  start: string | null;
  choose(id: string): void;
  /** What a key on the keyboard picks out, if anything. */
  byKey(code: string): string | null;
  /** Keys that roll it up again. */
  toggles: readonly string[];
}

/** Keys the player walks with. They go on working with the pack open; the arrow keys point instead. */
const WALKING = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyC']);
const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const TAKE = new Set(['Enter', 'NumpadEnter', 'Space', 'KeyE']);
/** Travel (px) before the pointer counts as pointing, so that a jogged mouse picks nothing. */
const JOG = 8;
const PENCIL = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M1.500 1.500 5 11.500 32 38.500q3 .5 5-1.500t1.500-5L11.500 5z" fill="#1c140c" opacity=".35" transform="translate(1.500 2.500)"/><path d="M1.500 1.500 5 11 11 5z" fill="#e9cf9c"/><path d="M1.500 1.500 3 5.800 5.800 3z" fill="#26221f"/><path d="M5 11 8 8 35 35 32 38z" fill="#8c3a22"/><path d="M8 8 11 5 38 32 35 35z" fill="#b5512f"/><path d="M29.500 35.500 35.500 29.500 38 32q1 3-1.500 5.500T31.500 38z" fill="#caa35a"/><path d="M1.500 1.500 5 11 32 38q3 .8 5.200-1.300T38 32L11 5z" fill="none" stroke="#1f150d" stroke-width=".9"/></svg>';

/** Body text of the canvas (px), which everything on it is measured in: 15 in a 720-line window, 22 in a 1080-line one. */
export const rollEm = (): number => Math.max(12, Math.min(0.021 * innerHeight, 0.0118 * innerWidth, 30));

/**
 * A roll of canvas across the lower part of the view, to point at and choose from. The mouse stays captured and
 * moves a pencil of our own, since letting it go and catching it again is slow, and browsers may refuse.
 */
export class Roll {
  /** Called when it is unrolled and rolled up. */
  onToggle: ((open: boolean) => void) | null = null;
  private readonly host: HTMLElement;
  private readonly el: HTMLElement;
  private readonly body: HTMLElement;
  private readonly tag: HTMLElement;
  private readonly pencil: HTMLElement;
  private readonly scroll = new Scroll();
  private readonly hold = new HoldToPick();
  private layout: Layout | null = null;
  private spots: Spot[] = [];
  private at: string | null = null;
  private x = 0;
  private y = 0;
  private travel = 0;
  private swallow = false;
  /** The key that made a choice does nothing more until it is let go. */
  private spent = '';

  constructor(host: HTMLElement) {
    this.host = host;
    layCloth();
    this.el = document.createElement('div');
    this.el.className = 'pk-roll';
    this.el.setAttribute('role', 'listbox');
    this.el.innerHTML = `<div class="pk-sheet"><div class="pk-body"></div><div class="pk-tag" aria-live="polite"></div></div><i class="pk-bolt"></i><i class="pk-pencil">${PENCIL}</i>`;
    host.appendChild(this.el);
    this.body = this.el.querySelector('.pk-body')!;
    this.tag = this.el.querySelector('.pk-tag')!;
    this.pencil = this.el.querySelector('.pk-pencil')!;
    // Ahead of the game's own keys and mouse, but only while it is open.
    window.addEventListener('keydown', (e) => this.keydown(e), true);
    window.addEventListener('keyup', (e) => this.keyup(e), true);
    window.addEventListener('mousemove', (e) => this.move(e), true);
    window.addEventListener('mousedown', (e) => this.press(e), true);
    window.addEventListener('mouseup', (e) => this.release(e), true);
    window.addEventListener('wheel', (e) => this.wheel(e), { capture: true, passive: true });
    window.addEventListener('resize', () => this.layout && this.measure());
  }

  get open(): Layout['name'] | null {
    return this.layout?.name ?? null;
  }

  /** What is being pointed at. */
  get pointing(): string | null {
    return this.layout ? this.at : null;
  }

  /** @param heldSince when the key now held down was pressed, for a quick pick */
  show(layout: Layout, heldSince = NaN): void {
    const fresh = !this.layout;
    this.layout = layout;
    this.at = null;
    this.travel = 0;
    this.hold.down(heldSince);
    this.el.className = `pk-roll ${layout.name}`;
    this.el.setAttribute('aria-label', layout.label);
    this.redraw();
    // The pencil starts on what is already in hand, or on whatever suits what is being looked at.
    const start = this.spots.find((s) => s.id === layout.start) ?? this.spots[0];
    if (start) this.point(start, true);
    void this.el.offsetWidth;
    this.el.classList.add('open');
    this.host.classList.add('pack-open');
    if (fresh) this.onToggle?.(true);
  }

  close(): void {
    if (!this.layout) return;
    this.layout = null;
    this.el.classList.remove('open');
    this.host.classList.remove('pack-open');
    this.onToggle?.(false);
  }

  /** Draws everything afresh where it lies, as when the ground in front of the player has changed. */
  redraw(): void {
    if (!this.layout) return;
    // They are unpacked already, and must not blink.
    this.body.innerHTML = this.layout.html().replaceAll('decoding="async"', 'decoding="sync"');
    this.measure();
    if (this.at) this.mark(this.at);
  }

  private measure(): void {
    // Where things will lie once it is unrolled, whatever the animation is doing.
    const frame = this.el.getBoundingClientRect();
    this.spots = [...this.body.querySelectorAll<HTMLElement>('[data-pick]')].map((c) => {
      const r = c.getBoundingClientRect();
      return { id: c.dataset.pick!, x: r.left - frame.left + r.width / 2, y: r.top - frame.top + r.height / 2 };
    });
  }

  private mark(id: string): void {
    this.at = id;
    for (const c of this.body.querySelectorAll<HTMLElement>('[data-pick]')) {
      const on = c.dataset.pick === id;
      c.classList.toggle('on', on);
      c.setAttribute('aria-selected', String(on));
    }
    this.tag.innerHTML = this.layout!.about(id);
  }

  private point(s: Spot, jump: boolean): void {
    if (jump) {
      this.x = s.x + rollEm() * 1.6;
      this.y = s.y - rollEm() * 0.7;
    }
    this.pencil.style.transform = `translate(${this.x}px, ${this.y}px)`;
    if (s.id !== this.at) this.mark(s.id);
  }

  private take(id: string | null): void {
    const { layout } = this;
    if (!layout || !id) return;
    this.close();
    layout.choose(id);
  }

  /* ---------------------------------------------------------------- hands on it */

  private keydown(e: KeyboardEvent): void {
    const { layout } = this;
    if (e.repeat && e.code === this.spent) e.stopImmediatePropagation();
    if (!layout || WALKING.has(e.code)) return;
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.code)) return;
    e.preventDefault();
    const arrow = ARROWS[e.code];
    if (arrow) {
      const to = neighbour(this.spots, this.at, ...arrow);
      this.hold.point();
      if (to) this.point(to, true);
      return;
    }
    if (e.repeat) return;
    this.spent = e.code;
    if (layout.toggles.includes(e.code) || e.code === 'Escape') this.close();
    else if (TAKE.has(e.code)) this.take(this.at);
    else this.take(layout.byKey(e.code));
  }

  private keyup(e: KeyboardEvent): void {
    if (e.code === this.spent) this.spent = '';
    if (!this.layout?.toggles.includes(e.code)) return;
    const did = this.hold.up(e.timeStamp);
    if (did === 'take') this.take(this.at);
    else if (did === 'close') this.close();
  }

  private move(e: MouseEvent): void {
    if (!this.layout) return;
    e.stopImmediatePropagation();
    const frame = this.el.getBoundingClientRect();
    if (document.pointerLockElement) {
      this.x += e.movementX;
      this.y += e.movementY;
    } else {
      this.x = e.clientX - frame.left;
      this.y = e.clientY - frame.top;
    }
    this.x = Math.min(frame.width - 4, Math.max(4, this.x));
    this.y = Math.min(frame.height - 4, Math.max(4, this.y));
    this.travel += Math.abs(e.movementX) + Math.abs(e.movementY);
    const s = nearest(this.spots, this.x, this.y);
    if (!s) return;
    if (this.travel > JOG) this.hold.point();
    this.point(s, false);
  }

  private press(e: MouseEvent): void {
    if (!this.layout) return;
    e.stopImmediatePropagation();
    this.swallow = true;
    if (e.button === 0) this.take(this.at);
    else if (e.button === 2) this.close();
  }

  private release(e: MouseEvent): void {
    if (!this.swallow) return;
    this.swallow = false;
    e.stopImmediatePropagation();
  }

  private wheel(e: WheelEvent): void {
    if (!this.layout) return;
    e.stopImmediatePropagation();
    const by = this.scroll.pick(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? { deltaY: e.deltaX, deltaMode: e.deltaMode, timeStamp: e.timeStamp } : e);
    const to = by ? following(this.spots, this.at, by) : null;
    if (!to) return;
    this.hold.point();
    this.point(to, true);
  }
}
