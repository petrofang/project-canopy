/** What has come into the book since the player last looked. Pure logic; saved with the game. */
export class Newness {
  private readonly seen = new Set<string>();

  isNew(key: string): boolean {
    return !this.seen.has(key);
  }

  see(keys: Iterable<string>): void {
    for (const k of keys) this.seen.add(k);
  }

  /** Takes everything there is as already seen, as when a book is first opened or comes from an older save. */
  begin(keys: Iterable<string>): void {
    this.seen.clear();
    this.see(keys);
  }

  serialize(): string[] {
    return [...this.seen];
  }

  load(saved: unknown): boolean {
    if (!Array.isArray(saved)) return false;
    this.seen.clear();
    this.see(saved.filter((k): k is string => typeof k === 'string'));
    return true;
  }
}
