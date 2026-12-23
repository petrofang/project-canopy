/** How far the player has come toward something new: its section opened, the list it stands in opened, or itself read. */
export const Depth = { Section: 1, List: 2, Page: 3 } as const;
export type Depth = (typeof Depth)[keyof typeof Depth];

/**
 * What has come into the book since the player last looked. A mark leads one step further in each time it is followed:
 * the tab loses its dot when the section is opened, a group when its list is, and a title when it is read.
 * Pure logic; saved with the game.
 */
export class Newness {
  private readonly seen = new Map<string, Depth>();

  isNew(key: string, depth: Depth = Depth.Page): boolean {
    return (this.seen.get(key) ?? 0) < depth;
  }

  see(keys: Iterable<string>, depth: Depth = Depth.Page): void {
    for (const k of keys) if (this.isNew(k, depth)) this.seen.set(k, depth);
  }

  /** Takes everything there is as already read, as when a book is first opened or comes from an older save. */
  begin(keys: Iterable<string>): void {
    this.seen.clear();
    this.see(keys);
  }

  serialize(): Record<string, Depth> {
    return Object.fromEntries(this.seen);
  }

  load(saved: unknown): boolean {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return false;
    this.seen.clear();
    for (const [k, depth] of Object.entries(saved)) if (depth === 1 || depth === 2 || depth === 3) this.seen.set(k, depth);
    return true;
  }
}
