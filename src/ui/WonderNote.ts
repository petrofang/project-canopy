import { conditionsLine, type WonderMemory, type WonderRecord } from '../nature/Wonders';
import type { WonderDirector } from '../world/wonders/WonderDirector';
import './wonders.css';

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
  private readonly say: (html: string, id: string) => void;
  private readonly director: WonderDirector;
  private readonly waiting: Array<{ memory: WonderMemory; record: WonderRecord; since: number }> = [];

  /** @param say puts a page before the player when there is a quiet moment */
  constructor(director: WonderDirector, say: (html: string, id: string) => void) {
    this.director = director;
    this.say = say;
    const before = director.almanac.onWitness;
    director.almanac.onWitness = (memory, record, first) => {
      before?.(memory, record, first);
      if (first) this.waiting.push({ memory, record, since: 0 });
    };
  }

  update(dt: number): void {
    const next = this.waiting[0];
    if (!next) return;
    next.since += dt;
    if (next.since < PATIENCE && (next.since < 4 || this.director.watching === next.record.id)) return;
    this.waiting.shift();
    this.say(memoryPage(next.memory, next.record).outerHTML, next.record.id);
  }
}
