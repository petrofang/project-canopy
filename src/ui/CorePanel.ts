import { coreOf, lifeOf } from '../nature/FieldCore';
import type { GrownTree } from '../nature/Forest';
import type { MarkScore } from '../nature/TreeRings';
import { CoreView } from './logbook/CoreView';
import './core.css';

/** The increment borer's view: a core from the tree in front of the player, to count and mark. */
export class CorePanel {
  isOpen = false;
  onClose: (() => void) | null = null;
  private readonly root: HTMLElement;
  private view: CoreView | null = null;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'core-panel hidden';
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    host.appendChild(this.root);
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.isOpen) return;
        e.stopImmediatePropagation();
        if (['Escape', 'KeyE', 'Tab'].includes(e.code) && !e.repeat) {
          e.preventDefault();
          this.close();
        } else if (this.view?.key(e)) e.preventDefault();
      },
      true,
    );
  }

  /** @param said what the core has to say to the questions open here, before anything is marked */
  open(tree: GrownTree, name: string, said: readonly string[], onMark: (score: MarkScore, year: number) => string | null): void {
    this.view?.dispose();
    this.root.innerHTML = '<div class="core-card"><h2></h2><div class="core-life"></div><div class="core-host"></div><p class="core-help">Drag to move along the wood. Wide rings mean light, narrow ones mean waiting. If something ever happened to this tree, mark the ring where it shows: a sudden jump in growth, a sudden pinch, wood that turns dark and stays so, or a black seam where a wound has healed. <kbd>E</kbd> puts the core back.</p></div>';
    this.root.querySelector('h2')!.textContent = `${name}, ${Math.round(tree.dbhCm)} cm through`;
    const life = this.root.querySelector('.core-life')!;
    for (const line of lifeOf(tree)) {
      const p = document.createElement('p');
      p.textContent = line;
      life.appendChild(p);
    }
    const say = (text: string) => {
      const p = document.createElement('p');
      p.className = 'core-said';
      p.textContent = text;
      life.querySelectorAll('.core-said').forEach((old) => old.remove());
      life.appendChild(p);
    };
    if (said.length) say(said.join(' '));
    this.root.classList.remove('hidden');
    this.isOpen = true;
    this.view = new CoreView(this.root.querySelector<HTMLElement>('.core-host')!, coreOf(tree), {
      onMark: (score, year) => {
        const answer = onMark(score, year);
        if (answer) say(answer);
      },
    });
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.add('hidden');
    this.view?.dispose();
    this.view = null;
    this.onClose?.();
  }
}
