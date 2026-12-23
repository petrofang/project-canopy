/** A slip that comes up when the player points at a place they have been to, and leads to its page in the logbook. */
import type { PlaceId } from '../../nature/Land';

export interface TagHooks {
  /** The visited place at a point on the screen, by its name or its tick, and what to say of it. */
  find(x: number, y: number): { id: PlaceId; name: string; words: string } | null;
  open(id: PlaceId): void;
}

export class PlaceTag {
  private readonly el: HTMLButtonElement;
  private readonly hooks: TagHooks;
  private id: PlaceId | null = null;
  private at = { x: 0, y: 0 };

  constructor(root: HTMLElement, canvas: HTMLCanvasElement, hooks: TagHooks) {
    this.hooks = hooks;
    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'pm-place hidden';
    root.appendChild(this.el);
    this.el.addEventListener('click', () => this.open());
    canvas.addEventListener('pointermove', (e) => (e.buttons ? this.hide() : this.point(e.offsetX, e.offsetY)));
    // A finger has no way to point without touching.
    canvas.addEventListener('click', (e) => this.point(e.offsetX, e.offsetY));
    canvas.addEventListener('wheel', () => this.hide(), { passive: true });
  }

  private point(x: number, y: number): void {
    const found = this.hooks.find(x, y);
    if (!found) {
      // Stays while the pointer makes its way over to it.
      if (this.id && Math.hypot(x - this.at.x, y - this.at.y) > 90) this.hide();
      return;
    }
    if (found.id === this.id) return;
    this.id = found.id;
    this.at = { x, y };
    this.el.innerHTML = '<b></b><span></span><kbd>Enter</kbd>';
    this.el.querySelector('b')!.textContent = found.name;
    this.el.querySelector('span')!.textContent = found.words;
    this.el.classList.remove('hidden');
    const room = this.el.parentElement!;
    this.el.style.left = `${Math.max(8, Math.min(room.clientWidth - this.el.offsetWidth - 200, x + 16))}px`;
    this.el.style.top = `${Math.max(8, Math.min(room.clientHeight - this.el.offsetHeight - 8, y + 18))}px`;
  }

  /** Opens the page on offer. Returns whether there was one. */
  open(): boolean {
    const { id } = this;
    if (!id) return false;
    this.hide();
    this.hooks.open(id);
    return true;
  }

  hide(): void {
    this.id = null;
    this.el.classList.add('hidden');
  }
}
