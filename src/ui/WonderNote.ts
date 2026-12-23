import { conditionsLine, type WonderMemory, type WonderRecord } from '../nature/Wonders';
import type { WonderDirector } from '../world/wonders/WonderDirector';
import './wonders.css';

/** Seconds a note stays: long enough to read twice, unhurried. */
const STAYS = 26;
/** Longest it holds its tongue while the moment is still going on. */
const PATIENCE = 40;

/** A page for one memory: what it was, when, and in what weather. Used by the note, and fit for the logbook. */
export function memoryPage(memory: WonderMemory, record: WonderRecord): HTMLElement {
  const page = document.createElement('article');
  page.className = 'wonder-page';
  for (const [tag, text] of [['h3', record.name], ['p', record.passage], ['small', conditionsLine(memory)]] as const) {
    const el = document.createElement(tag);
    el.textContent = text;
    page.append(el);
  }
  return page;
}

/**
 * Tells the player what they have just watched, once it is over or they have turned away; never before, and never while
 * they are still looking.
 */
export class WonderNote {
  /** Called as the note is written, for the scratch of a pencil. */
  onShow: (() => void) | null = null;
  private readonly root = document.createElement('aside');
  private readonly director: WonderDirector;
  private readonly waiting: Array<{ memory: WonderMemory; record: WonderRecord; since: number }> = [];
  private left = 0;

  constructor(parent: HTMLElement, director: WonderDirector) {
    this.director = director;
    this.root.className = 'wonder-note';
    parent.append(this.root);
    const before = director.almanac.onWitness;
    director.almanac.onWitness = (memory, record, first) => {
      before?.(memory, record, first);
      if (first) this.waiting.push({ memory, record, since: 0 });
    };
  }

  update(dt: number): void {
    if (this.left > 0) {
      this.left -= dt;
      if (this.left <= 0) this.root.classList.remove('on');
      return;
    }
    const next = this.waiting[0];
    if (!next) return;
    next.since += dt;
    if (next.since < PATIENCE && (next.since < 4 || this.director.watching === next.record.id)) return;
    this.waiting.shift();
    this.root.replaceChildren(memoryPage(next.memory, next.record));
    this.root.classList.add('on');
    this.left = STAYS;
    this.onShow?.();
  }
}
