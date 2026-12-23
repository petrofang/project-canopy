/**
 * The paper map as it appears inside a book: the same printed sheet, reduced or cropped, with Maren's names, the
 * player's own pencil and ticks where they have been. Give it a host element with a size, and mount it.
 *
 * It never shows where the player is, where their tent stands or exactly where a record was made, unless guided
 * wayfinding is on. Records are handed over whole and grouped by place in here, so a page cannot leak one by mistake.
 */
import type { PlaceId } from '../../nature/Land';
import { tellWhere, whereabouts, type Ground, type Spot } from '../../nature/RecordPlaces';
import type { Pt } from '../../nature/Topo';
import type { MapNotes } from './MapNotes';
import { paintExact, paintNotes, paintTicks } from './pencil';
import { SANS, SHEET, halo, onName, type NameBox, type SheetArt } from './sheet';
import type { Tracing } from './tracing';
import './books.css';

/** What the map desk lends to every copy. */
export interface SheetSource {
  art(): SheetArt;
  notes: MapNotes;
  tracing: Tracing | null;
  station: Pt;
  half: number;
  ground(): Ground;
  revealed(): ReadonlySet<PlaceId>;
  /** How many different things have been recorded at each visited place. */
  counts(): ReadonlyMap<PlaceId | 'station', number>;
  guided(): boolean;
  player(): Pt & { bearing: number };
  tent(): Pt | null;
}

/** Where on the full-sized sheet a copy is looking: middle (m) and pixels to a metre. */
export interface SheetSpot extends Pt {
  scale?: number;
}

export interface SheetViewOptions {
  /** Middle of the crop (m). Default: chosen to suit `records`, or the whole map. */
  centre?: Pt;
  /** Pixels to a metre. Only with `centre`. */
  scale?: number;
  /** One subject's records. The copy shows how many were made at each visited place, and crops to those places. */
  records?: readonly Spot[];
  /** Ticks and counts to show instead of everything recorded so far. */
  places?: ReadonlyMap<PlaceId | 'station', number>;
  /** A place to ring in red pencil. */
  highlight?: PlaceId;
  /** Lays the survey tracing over it. */
  tracing?: boolean;
  /** Somebody chose a place the player knows of. Without it, `onOpen` is called with that place's position. */
  onPlace?(id: PlaceId): void;
  /** Somebody chose the map itself. */
  onOpen?(at: SheetSpot): void;
}

/** Bare copies already painted, newest last. Contours are slow to draw and never change. */
const PRINTS = new Map<string, HTMLCanvasElement>();
const PRINTS_KEPT = 8;
/** The crop of a whole copy: the map and its title, with the notes below the neatline folded under. */
const WHOLE = { x: 0, z: (SHEET.top + 806) / 2, size: 806 - SHEET.top };

export class SheetView {
  private readonly source: SheetSource;
  private options: SheetViewOptions = {};
  private el: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private watcher: ResizeObserver | null = null;
  private view = { x: 0, z: 0, scale: 1 };
  private names: ReadonlyMap<PlaceId, NameBox> = new Map();

  constructor(source: SheetSource) {
    this.source = source;
  }

  /** Puts the copy into `host`, filling it. A host that changes size is followed. */
  mount(host: HTMLElement, options: SheetViewOptions = {}): this {
    this.dispose();
    this.options = options;
    const live = !!(options.onOpen || options.onPlace);
    this.el = document.createElement(live ? 'button' : 'div');
    this.el.className = 'sheet-copy';
    if (live) {
      (this.el as HTMLButtonElement).type = 'button';
      this.el.setAttribute('aria-label', 'Unfold the map here');
      this.el.title = 'Unfold the map here';
      this.el.addEventListener('click', this.choose);
      this.el.addEventListener('pointermove', this.point);
    } else this.el.setAttribute('role', 'img');
    this.canvas = document.createElement('canvas');
    this.el.append(this.canvas);
    host.replaceChildren(this.el);
    this.watcher = new ResizeObserver(() => this.refresh());
    this.watcher.observe(this.el);
    this.refresh();
    return this;
  }

  dispose(): void {
    this.watcher?.disconnect();
    this.watcher = null;
    this.el?.remove();
    this.el = this.canvas = null;
  }

  /** Where one subject has been recorded, in words. Safe to print beside any copy. */
  words(records: readonly Spot[]): string {
    return tellWhere(whereabouts(records, this.source.ground()));
  }

  /** Paints it again, after new records, new pencil or a new size. */
  refresh(): void {
    const { canvas, el, source, options } = this;
    const w = el?.clientWidth ?? 0;
    const h = el?.clientHeight ?? 0;
    if (!canvas || !el || !w || !h) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const art = source.art();
    const ground = source.ground();
    const ticks = options.records ? new Map(whereabouts(options.records, ground).places.map((p) => [p.id, p.n])) : (options.places ?? source.counts());
    this.view = this.frame(w, h, ticks);
    const { x, z, scale } = this.view;
    const g = canvas.getContext('2d')!;
    g.drawImage(this.print(art, canvas.width, canvas.height, scale * ratio), 0, 0);
    g.setTransform(scale * ratio, 0, 0, scale * ratio, canvas.width / 2 - x * scale * ratio, canvas.height / 2 - z * scale * ratio);
    if (options.tracing) source.tracing?.paint(g, art, true);

    const small = w < 200;
    const letter = small ? 11 : Math.min(17, Math.max(12, w / 38));
    paintNotes(g, art, source.notes, { half: source.half, scale, letter: small ? 0 : letter * 0.8, plain: true });
    const { land, visited } = ground;
    // A crop for one subject names only the places it was found; the full copy names all the player has heard of.
    const named = land.places.filter((p) => (options.records ? ticks.has(p.id) : source.revealed().has(p.id) || visited.has(p.id)));
    const there = named.filter((p) => visited.has(p.id)).map((p) => ({ x: p.x, z: p.z, n: ticks.get(p.id) ?? 0 }));
    const station = ticks.get('station');
    if (station && options.records) there.push({ ...source.station, n: station });
    // One of something needs no counting.
    if (options.records) for (const t of there) if (t.n === 1) t.n = 0;
    const size = letter / scale;
    const taken: Array<[number, number, number, number]> = there.map((t) => [t.x - size * 0.5, t.z - size * 0.6, t.x + size * (t.n ? 0.9 + 0.65 * String(t.n).length : 0.7), t.z + size * 0.5]);
    if (!options.tracing) {
      // On a small crop several names would only cover each other; the words beside it say which places these are.
      this.lettering(g, size * 0.85, taken, small);
      const half = { x: w / 2 / scale, z: h / 2 / scale };
      this.names = art.letterNames(g, small ? null : source.revealed(), new Map(small && named.length > 1 ? [] : named.map((p) => [p.id, p.name.replace(/^The /, '')])), taken, size, { left: Math.max(x - half.x, SHEET.left + 30), right: Math.min(x + half.x, SHEET.right - 30), top: z - half.z, bottom: z + half.z });
      paintTicks(g, art, there, scale, letter);
    }
    const ringed = options.highlight && land.places.find((p) => p.id === options.highlight);
    if (ringed) art.scrawl(g, Array.from({ length: 19 }, (_, i) => ({ x: ringed.x + (Math.cos(i * 0.37) * 15) / scale, z: ringed.z + (Math.sin(i * 0.37) * 13) / scale })), 1.6 / scale, 7, 'red', 0.35);
    if (source.guided()) paintExact(g, { player: source.player(), tent: source.tent(), records: options.records }, scale);
  }

  /** The station is printed on the sheet, but too small to read once it is reduced. */
  private lettering(g: CanvasRenderingContext2D, size: number, taken: Array<[number, number, number, number]>, small: boolean): void {
    const { station } = this.source;
    if (small || size < 18) return;
    g.save();
    g.fillStyle = '#35302b';
    g.font = `${size}px ${SANS}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const w = g.measureText('Station').width;
    const x = station.x + 14;
    const z = station.z + size * 0.75;
    halo(g, 'Station', x, z);
    taken.push([station.x - 8, station.z - 8, x + w, z + size * 0.6]);
    g.restore();
  }

  private frame(w: number, h: number, ticks: ReadonlyMap<PlaceId | 'station', number>): { x: number; z: number; scale: number } {
    const { centre, scale, records } = this.options;
    if (centre) return { x: centre.x, z: centre.z, scale: scale ?? Math.min(w, h) / 400 };
    const whole = { x: WHOLE.x, z: WHOLE.z, scale: Math.min(w, h) / WHOLE.size };
    if (!records || !ticks.size) return whole;
    const at = [...ticks.keys()].map((id) => (id === 'station' ? this.source.station : this.source.ground().land.places.find((p) => p.id === id)!));
    const [l, r] = [Math.min(...at.map((p) => p.x)), Math.max(...at.map((p) => p.x))];
    const [t, b] = [Math.min(...at.map((p) => p.z)), Math.max(...at.map((p) => p.z))];
    const size = Math.max(r - l, b - t) * 1.25 + 330;
    if (size > WHOLE.size * 0.8) return whole;
    const keep = (v: number, lo: number, hi: number) => Math.min(hi - size / 2, Math.max(lo + size / 2, v));
    return { x: keep((l + r) / 2, SHEET.left, SHEET.right), z: keep((t + b) / 2, SHEET.top, SHEET.bottom), scale: Math.min(w, h) / size };
  }

  /** The bare sheet at this size: print, wear and folds. */
  private print(art: SheetArt, width: number, height: number, scale: number): HTMLCanvasElement {
    const { x, z } = this.view;
    const key = [width, height, x, z, scale].map((v) => v.toFixed(3)).join();
    let c = PRINTS.get(key);
    PRINTS.delete(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const g = c.getContext('2d')!;
      g.setTransform(scale, 0, 0, scale, width / 2 - x * scale, height / 2 - z * scale);
      art.paint(g);
      art.paintWear(g);
    }
    PRINTS.set(key, c);
    if (PRINTS.size > PRINTS_KEPT) PRINTS.delete(PRINTS.keys().next().value!);
    return c;
  }

  private at(e: MouseEvent): Pt {
    const box = this.canvas!.getBoundingClientRect();
    return { x: this.view.x + (e.clientX - box.left - box.width / 2) / this.view.scale, z: this.view.z + (e.clientY - box.top - box.height / 2) / this.view.scale };
  }

  /** The place the player knows of under a point: its name, or its tick. */
  private placeAt(p: Pt): PlaceId | null {
    for (const [id, box] of this.names) if (onName(box, p)) return id;
    const { land, visited } = this.source.ground();
    return land.places.find((q) => this.names.has(q.id) && visited.has(q.id) && Math.hypot(q.x - p.x, q.z - p.z) * this.view.scale < 12)?.id ?? null;
  }

  private readonly point = (e: PointerEvent): void => {
    const id = this.placeAt(this.at(e));
    this.el!.title = id ? this.source.ground().land.places.find((p) => p.id === id)!.name : 'Unfold the map here';
  };

  private readonly choose = (e: MouseEvent): void => {
    const { onPlace, onOpen, records, centre } = this.options;
    // Pressed from the keyboard, there is no point on the map to go by.
    const p = e.detail ? this.at(e) : null;
    const id = p && this.placeAt(p);
    if (id && onPlace) return onPlace(id);
    const place = id && this.source.ground().land.places.find((q) => q.id === id);
    if (place) onOpen?.({ x: place.x, z: place.z, scale: 1.5 });
    else if (!p || records || centre) onOpen?.(this.view.scale * WHOLE.size > this.el!.clientWidth * 1.05 ? { x: this.view.x, z: this.view.z, scale: records ? 1.3 : undefined } : { x: 0, z: 100 });
    else onOpen?.({ ...p, scale: 1.3 });
  };
}
