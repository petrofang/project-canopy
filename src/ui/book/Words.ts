/** The word list, and finding its words in running text so that each opens its meaning where it stands. Pure logic. */
import { esc } from './html';

export interface Term {
  term: string;
  meaning: string;
}

/** Everyday words that the list uses in a narrow sense. Linking these would mislead more often than it helped. */
const EVERYDAY = new Set(['stand', 'release', 'browse', 'pillow', 'cradle', 'mast', 'canopy']);

export class Words {
  readonly terms: readonly Term[];
  private readonly pattern: RegExp;
  private readonly byForm = new Map<string, Term>();
  /** Words already linked on this spread: once is enough. */
  private readonly linked = new Set<string>();

  constructor(terms: readonly Term[]) {
    this.terms = [...terms].sort((a, b) => a.term.localeCompare(b.term));
    const forms = this.terms.filter((t) => !EVERYDAY.has(t.term.toLowerCase())).flatMap((t) => {
      const w = t.term.toLowerCase();
      this.byForm.set(w, t);
      this.byForm.set(`${w}s`, t);
      return [`${w}s`, w];
    });
    this.pattern = new RegExp(`\\b(${forms.sort((a, b) => b.length - a.length).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '(?!)'})\\b`, 'gi');
  }

  get(term: string): Term | undefined {
    return this.terms.find((t) => t.term === term);
  }

  /** Begins another spread. */
  reset(): void {
    this.linked.clear();
  }

  /** Text made safe for the page, with the words of the list turned into links the first time each is met. */
  text(s: unknown): string {
    return esc(s).replace(this.pattern, (w: string) => {
      const t = this.byForm.get(w.toLowerCase())!;
      if (this.linked.has(t.term)) return w;
      this.linked.add(t.term);
      return `<button type="button" class="bk-word" data-act="word" data-arg="${esc(t.term)}">${w}</button>`;
    });
  }
}
