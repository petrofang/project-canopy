/** Finding things anywhere in the book. Pure logic: each section says what it holds, and says only what the player knows. */
import type { Route } from './route';

export interface Findable {
  /** What sort of thing it is, in a word or two: "Tree", "Mystery", "Lesson". */
  sort: string;
  name: string;
  /** Other words it answers to. */
  words?: string;
  /** A line shown beneath the name. */
  note?: string;
  route: Route;
}

/** Lower case, without accents or typographic marks, so that "Robbins'" and "robbins’" are the same. */
export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[–—]/g, '-');

const starts = (text: string, term: string) => text.startsWith(term) || text.includes(` ${term}`) || text.includes(`-${term}`);

/** The best matches first. Every word asked for must be answered. */
export function find(items: readonly Findable[], query: string, limit = 24): Findable[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const scored: Array<{ item: Findable; score: number; i: number }> = [];
  items.forEach((item, i) => {
    const name = fold(item.name);
    const rest = fold(`${item.sort} ${item.words ?? ''} ${item.note ?? ''}`);
    let score = name === terms.join(' ') ? 20 : name.startsWith(terms.join(' ')) ? 8 : 0;
    for (const t of terms) {
      const s = starts(name, t) ? 6 : name.includes(t) ? 4 : starts(rest, t) ? 2 : rest.includes(t) && t.length > 2 ? 1 : 0;
      if (!s) return;
      score += s;
    }
    scored.push({ item, score, i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map((s) => s.item);
}
