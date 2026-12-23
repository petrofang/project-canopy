/** What is in the pack, apart from the pictures: names, keys, and one plain line on what each thing is for. Pure data. */
import { toolRecord } from '../../nature/Toolkit';

export interface Carried {
  id: string;
  name: string;
  /** Short enough for the label under it. */
  short: string;
  key: string;
  /** What it is for. */
  what: string;
  /** What choosing it does, or what E does once it is in hand. */
  use: string;
}

/** Carried from the first morning, each with a letter of its own. */
export const ALWAYS = [
  { id: 'fieldbook', name: 'Field book', short: 'Field book', key: 'Tab', what: 'Everything you have found, the questions you are working on, and Maren’s pages.', use: 'Opens where you left it.' },
  { id: 'map', name: 'Map', short: 'Map', key: 'M', what: 'The whole valley on paper. You can write on it, but it will not say where you are.', use: 'Unfolds in your hands.' },
  { id: 'compass', name: 'Compass', short: 'Compass', key: 'N', what: 'Shows which way is north, and helps you walk a straight line.', use: 'Raises it. N puts it away.' },
  { id: 'flashlight', name: 'Flashlight', short: 'Flashlight', key: 'L', what: 'White light to see by. Red light, which spares your eyes for the dark.', use: 'White, then red, then off.' },
  { id: 'tent', name: 'Tent', short: 'Tent', key: 'K', what: 'Sleep out, and wake among different animals.', use: 'Looks for a good spot ahead of you.' },
] as const satisfies readonly Carried[];

export type AlwaysId = (typeof ALWAYS)[number]['id'];
export const isAlways = (id: string): id is AlwaysId => ALWAYS.some((c) => c.id === id);

/** The key a tool in the n-th loop is on. */
export const loopKey = (n: number): string => String((n + 1) % 10);

/** Everything there is to say about something carried. Tools take their key from their place in the row. */
export function carriedItem(id: string, tools: readonly string[]): Carried | null {
  const always = ALWAYS.find((c) => c.id === id);
  if (always) return always;
  const t = toolRecord(id);
  const n = tools.indexOf(id);
  return t && n >= 0 ? { id, name: t.name, short: t.short, key: loopKey(n), what: t.what, use: t.use } : null;
}

/** What a key takes out of the pack. */
export function carriedByKey(code: string, tools: readonly string[]): string | null {
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return tools[(Number(digit[1]) + 9) % 10] ?? null;
  if (code === 'KeyG' && tools.includes('binoculars')) return 'binoculars';
  if (code === 'KeyH' && tools.includes('camera')) return 'camera';
  return ALWAYS.find((c) => (c.key === 'Tab' ? 'Tab' : `Key${c.key}`) === code)?.id ?? null;
}
