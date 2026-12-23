/** Keeps developed trail-camera pictures as small JPEGs in the browser's database, so each is only made once. */
const DB = 'canopy.photos';
const STORE = 'photos';
/** Pictures held ready in memory. */
const READY = 120;

export class PhotoStore {
  private readonly ready = new Map<string, string>();
  private readonly making = new Map<string, Promise<string>>();
  private readonly db: Promise<IDBDatabase | null>;

  constructor() {
    this.db = new Promise((resolve) => {
      try {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => resolve(null);
      } catch {
        // Private windows may refuse; pictures are then made again when wanted.
        resolve(null);
      }
    });
  }

  private async read(key: string): Promise<Blob | null> {
    const db = await this.db;
    if (!db) return null;
    return new Promise((resolve) => {
      const r = db.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result instanceof Blob ? r.result : null);
      r.onerror = () => resolve(null);
    });
  }

  private async write(change: (s: IDBObjectStore) => void): Promise<void> {
    const db = await this.db;
    if (!db) return;
    try {
      change(db.transaction(STORE, 'readwrite').objectStore(STORE));
    } catch (err) {
      console.warn('Trail camera pictures could not be kept', err);
    }
  }

  /** The picture, if it is ready at this moment. */
  peek(key: string): string | null {
    return this.ready.get(key) ?? null;
  }

  /** Finds a picture, or has it made. */
  get(key: string, make: () => Promise<HTMLCanvasElement>): Promise<string> {
    const url = this.ready.get(key);
    if (url) return Promise.resolve(url);
    let job = this.making.get(key);
    if (!job) {
      job = this.fetch(key, make).finally(() => this.making.delete(key));
      this.making.set(key, job);
    }
    return job;
  }

  /** Forgets requests still waiting, so that they can be made again. */
  forgetWaiting(): void {
    this.making.clear();
  }

  private async fetch(key: string, make: () => Promise<HTMLCanvasElement>): Promise<string> {
    let blob = await this.read(key);
    if (!blob) {
      const canvas = await make();
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
      if (!blob) throw new Error('No picture');
      const made = blob;
      void this.write((s) => s.put(made, key));
    }
    const url = URL.createObjectURL(blob);
    this.ready.set(key, url);
    if (this.ready.size > READY) {
      const [oldest, old] = this.ready.entries().next().value!;
      this.ready.delete(oldest);
      // Something on the page may still be showing it.
      setTimeout(() => URL.revokeObjectURL(old), 60000);
    }
    return url;
  }

  /** Drops every kept picture that is not wanted any more. */
  async keepOnly(wanted: ReadonlySet<string>): Promise<void> {
    await this.write((s) => {
      const r = s.getAllKeys();
      r.onsuccess = () => {
        for (const k of r.result) if (!wanted.has(String(k))) s.delete(k);
      };
    });
  }
}
