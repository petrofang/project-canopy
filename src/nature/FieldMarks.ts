/** Loads the field marks: data/fieldmarks.json and, once it exists, data/fieldmarks-new.json. */
import { FieldGuide, type Kind, type MarkSheet, type Stranger } from './Identify';

interface MarkFile {
  fieldmarks?: MarkSheet[];
  strangers?: Stranger[];
}

/** Matched by pattern, so a file that is not there yet is simply not loaded. */
const files = Object.entries(import.meta.glob<MarkFile | MarkSheet[]>('../data/fieldmarks*.json', { eager: true, import: 'default' }))
  .sort(([a], [b]) => a.length - b.length)
  .map(([, file]) => file);

/** The list of sheets, whatever the file calls it. */
const sheetsOf = (f: MarkFile | MarkSheet[]): MarkSheet[] => {
  if (Array.isArray(f)) return f;
  return f.fieldmarks ?? Object.values(f).find((v): v is MarkSheet[] => Array.isArray(v) && v.some((x) => Array.isArray((x as MarkSheet)?.marks))) ?? [];
};

export const MARK_SHEETS: readonly MarkSheet[] = files.flatMap(sheetsOf);
export const STRANGERS: readonly Stranger[] = files.flatMap((f) => (Array.isArray(f) ? [] : (f.strangers ?? [])));

export const fieldGuide = (kinds: readonly Kind[]): FieldGuide => new FieldGuide(kinds, MARK_SHEETS, STRANGERS);
