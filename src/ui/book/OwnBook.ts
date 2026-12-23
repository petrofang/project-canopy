/** The player's own natural history of the valley. It gets a tab once there is something in it worth calling a chapter. */
import { assemble, type Chapter } from '../../nature/FieldBook';
import type { BookItem, Desk, Outcome, Section, Spread } from './Desk';
import { esc } from './html';
import type { Findable } from './search';

export class OwnBook implements Section {
  readonly id = 'own' as const;
  readonly label = 'Your own book';
  private readonly desk: Desk;

  constructor(desk: Desk) {
    this.desk = desk;
  }

  /** From the first question answered: until then there is nothing in it that anybody could argue with. */
  present(): boolean {
    const { expedition } = this.desk.ctx;
    return expedition.bookDay !== null || expedition.solvedCount > 0;
  }

  private get ready(): boolean {
    return !assemble(this.desk.ctx.expedition).wants.length;
  }

  title(): string {
    return 'Your own book';
  }

  items(): BookItem[] {
    if (!this.present()) return [];
    return [{ key: 'b:begun', label: 'the beginning of your own book', route: 'own' }, ...(this.ready ? [{ key: 'b:ready', label: 'your own book, ready for the shelf', route: 'own' }] : [])];
  }

  findables(): Findable[] {
    if (!this.present()) return [];
    return [{ sort: 'Page', name: 'Your own book', words: `chapters ${assemble(this.desk.ctx.expedition).chapters.map((c) => c.title).join(' ')}`, note: 'A Natural History of the Valley', route: 'own' }];
  }

  spread(): Spread {
    const { expedition } = this.desk.ctx;
    const book = assemble(expedition);
    const done = expedition.bookDay;
    const wants = done !== null
      ? '<p class="lb-hint">It stands on the shelf beside hers. You can go on adding to it.</p>'
      : book.wants.length ? `<h3>Before it can stand on the shelf</h3><ul class="pp-needs">${book.wants.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`
        : '<p class="lb-hint">It is not complete. It says what you saw and why you think so, and somebody else could check it.</p><div class="bk-row"><button type="button" class="lb-primary" data-act="pp-shelve">Put it on the shelf beside hers</button></div>';
    const items = this.items().map((i) => `<i hidden ${this.desk.item(i.key)}></i>`).join('');
    return {
      flow: `<section class="bk-titlepage">${items}<h1 tabindex="-1">A Natural History<br>of the Valley</h1><p>being what one person saw there,<br>and what they made of it</p><p class="lb-quiet">${done === null ? 'unfinished' : `finished on day ${done}`}</p></section>
        <section class="bk-chapters"><h2>Chapters</h2><ol class="pp-chapters">${book.chapters.map((c) => `<li>${esc(c.title)}</li>`).join('')}${book.unwritten.map((t) => `<li class="blank">${esc(t)}</li>`).join('')}</ol>${wants}</section>
        ${book.chapters.map((c) => this.chapter(c)).join('')}`,
    };
  }

  private chapter(c: Chapter): string {
    const plates = c.plates.map((k) => `<canvas data-sketch="${esc(k)}" aria-hidden="true"></canvas>`).join('');
    const passages = c.passages.map((p) => (p.kind === 'claim' ? `<div class="pp-claim"><i>${esc(p.question)}</i><p>${esc(p.answer)}</p><small>${esc(p.grounds)}</small></div>` : p.kind === 'record' ? `<p><i>${esc(p.label)}.</i> ${esc(p.text)}</p>` : `<p>${esc(p.text)}</p>`)).join('');
    return `<section class="pp-chapter"><h2>${esc(c.title)}</h2>${plates ? `<div class="pp-plates">${plates}</div>` : ''}${passages}</section>`;
  }

  act(name: string): Outcome {
    if (name !== 'pp-shelve') return false;
    const { expedition, now } = this.desk.ctx;
    if (!this.ready) return true;
    expedition.finishBook(now().day);
    // Her last pages turn up when the book is finished.
    return 'letters:closing_promise';
  }
}
