/**
 * The stream survey, drawn on a square of tracing paper that lies over the map at the restorable reach. One reading
 * at a time in coloured pencil, with riffles, dams, knotweed and plantings pencilled in.
 */
import type { Tile } from '../../sim/Types';
import type { Pt } from '../../nature/Topo';
import { resample } from '../../nature/Trails';
import { OVERLAYS, sampleRamp, type OverlayDef } from '../../world/OverlayRamps';
import { ring } from './pencil';
import type { PencilColor, SheetArt } from './sheet';

export type Reading = OverlayDef['id'];

export interface SurveySource {
  tiles(): readonly Tile[];
  /** Metres to a tile, and tiles to a side. */
  tile: number;
  grid: number;
  /** The brook's centre line, head to foot. */
  course: readonly Pt[];
  day(): number;
}

/** How each reading is titled, how finely it is told apart, and how its figures are written. */
const READINGS: Record<Reading, { title: string; step: number; write(v: number): string; range(lo: number, hi: number): string }> = {
  temp: { title: 'Water temperature, °C', step: 2, write: (v) => `${Math.round(v)}°`, range: (a, b) => `${a}–${b}` },
  do: { title: 'Oxygen in the water, mg/L', step: 1, write: (v) => v.toFixed(1), range: (a, b) => `${a}–${b}` },
  turbidity: { title: 'Cloudiness of the water (0 is clear)', step: 0.1, write: (v) => v.toFixed(2), range: (a, b) => `${a.toFixed(1)}–${b.toFixed(1)}` },
  ph: { title: 'Soil acidity, pH', step: 0.5, write: (v) => v.toFixed(1), range: (a, b) => `${a.toFixed(1)}–${b.toFixed(1)}` },
  moisture: { title: 'Moisture in the soil', step: 0.1, write: (v) => `${Math.round(v * 100)}%`, range: (a, b) => `${Math.round(a * 100)}–${Math.round(b * 100)}%` },
};
export const READING_NAMES: ReadonlyArray<[Reading, string]> = [['temp', 'Temp'], ['do', 'Oxygen'], ['turbidity', 'Turbidity'], ['ph', 'pH'], ['moisture', 'Moisture']];

/** Pixels per metre of the finished tracing. */
const K = 5;
const EDGE = 12;
const FOOT = 58;

const hex = (rgb: readonly number[]): PencilColor => `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

/** The step a value falls in, counted from the bottom of the ramp. */
export function stepOf(id: Reading, v: number): number {
  const def = OVERLAYS.find((o) => o.id === id)!;
  return Math.floor((Math.min(def.max, Math.max(def.min, v)) - def.min) / READINGS[id].step + 1e-6);
}

/** A reading between tile centres, from whichever of the four tiles around have one; null where none do. */
export function readingAt(value: (t: Tile) => number | null, s: Pick<SurveySource, 'tile' | 'grid'>, tiles: readonly (Tile | undefined)[], x: number, z: number): number | null {
  const half = (s.tile * s.grid) / 2;
  const fx = (x + half) / s.tile - 0.5;
  const fz = (z + half) / s.tile - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  let sum = 0;
  let weight = 0;
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const t = i + a < 0 || i + a >= s.grid ? undefined : tiles[(j + b) * s.grid + i + a];
    const v = t ? value(t) : null;
    const w = (a ? fx - i : 1 - fx + i) * (b ? fz - j : 1 - fz + j);
    if (v === null || w <= 0) continue;
    sum += v * w;
    weight += w;
  }
  return weight > 0.12 ? sum / weight : null;
}

/** Whether the reach fills enough of the view, and lies near enough to the middle, for a tracing of it to be any use. */
export function reachInView(view: { x: number; z: number; scale: number }, width: number, height: number, size = 192): boolean {
  return size * view.scale > 0.28 * Math.min(width, height) && Math.abs(view.x) * view.scale < width * 0.45 && Math.abs(view.z) * view.scale < height * 0.45;
}

export class Tracing {
  /** Whether the tracing is lying on the map. */
  laid = false;
  /** What is coloured in, or null for the brook works and plantings alone. */
  reading: Reading | null = 'temp';
  private readonly source: SurveySource;
  private readonly half: number;
  private picture: HTMLCanvasElement | null = null;
  private drawn = '';

  constructor(source: SurveySource) {
    this.source = source;
    this.half = (source.tile * source.grid) / 2;
  }

  /** The part of the map the tracing covers, legend and all. */
  get frame(): { x: number; z: number; width: number; height: number } {
    const w = (this.half + EDGE) * 2;
    return { x: 0, z: FOOT / 2 - EDGE / 2, width: w, height: w + FOOT - EDGE };
  }

  /** Whether the tracing is lying over a point, hiding what is pencilled there. */
  covers({ x, z }: Pt): boolean {
    return this.laid && Math.max(Math.abs(x), Math.abs(z)) < this.half + EDGE;
  }

  /** Lays the tracing on whatever sheet is being painted, if it is down. */
  paint(g: CanvasRenderingContext2D, art: SheetArt, always = false): void {
    if (!this.laid && !always) return;
    const f = this.frame;
    g.save();
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.draw(art), f.x - f.width / 2, f.z - f.height / 2, f.width, f.height);
    g.restore();
  }

  private draw(art: SheetArt): HTMLCanvasElement {
    const { source, reading } = this;
    const tiles = source.tiles();
    const def = OVERLAYS.find((o) => o.id === reading);
    let sum = 0;
    tiles.forEach((t, i) => (sum += (i + 1) * ((def?.value(t) ?? 0) + (t.hasRiffle ? 3 : 0) + (t.hasDam ? 7 : 0) + (t.invasive > 0 ? 13 : 0) + t.plants.length * 17)));
    const key = `${reading}|${source.day()}|${sum.toFixed(3)}`;
    if (this.picture && this.drawn === key) return this.picture;
    const c = (this.picture ??= document.createElement('canvas'));
    this.drawn = key;
    const f = this.frame;
    c.width = Math.round(f.width * K);
    c.height = Math.round(f.height * K);
    const g = c.getContext('2d')!;
    g.scale(K, K);
    g.translate(f.width / 2 - f.x, f.height / 2 - f.z);
    this.paper(g);
    const grid: (Tile | undefined)[] = new Array(source.grid ** 2);
    for (const t of tiles) grid[t.z * source.grid + t.x] = t;
    const steps = def ? (def.id === 'ph' || def.id === 'moisture' ? this.shadeLand(g, art, def, grid) : this.shadeBrook(g, art, def, grid)) : new Set<number>();
    const works = this.works(g, art, tiles);
    this.legend(g, art, def ?? null, steps, works);
    return c;
  }

  private paper(g: CanvasRenderingContext2D): void {
    const f = this.frame;
    const l = f.x - f.width / 2 + 1;
    const t = f.z - f.height / 2 + 1;
    const [w, h] = [f.width - 2, f.height - 2];
    g.fillStyle = 'rgba(250, 247, 234, 0.58)';
    g.fillRect(l, t, w, h);
    // The skin of the paper catches a little light, and its cut edge a little more.
    const sheen = g.createLinearGradient(l, t, l + w, t + h);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(120, 104, 70, 0.1)');
    g.fillStyle = sheen;
    g.fillRect(l, t, w, h);
    g.strokeStyle = 'rgba(110, 96, 66, 0.5)';
    g.lineWidth = 0.35;
    g.strokeRect(l, t, w, h);
    for (const [x, a] of [[l + 3, -0.7], [l + w - 3, 0.75]]) {
      g.save();
      g.translate(x, t + 3);
      g.rotate(a);
      g.fillStyle = 'rgba(222, 200, 138, 0.62)';
      g.fillRect(-11, -3.6, 22, 7.2);
      g.restore();
    }
  }

  private color(def: OverlayDef, step: number): PencilColor {
    const mid = (step + 0.5) * READINGS[def.id].step;
    return hex(sampleRamp(def.stops, mid / (def.max - def.min)));
  }

  /** Coloured pencil in long slanting strokes, changing where the reading does and closer together where it is higher. */
  private shadeLand(g: CanvasRenderingContext2D, art: SheetArt, def: OverlayDef, grid: readonly (Tile | undefined)[]): Set<number> {
    const { half } = this;
    const seen = new Set<number>();
    const gap = 2.1;
    const slant = 0.62;
    let row = 0;
    for (let z0 = -half - half * 2 * slant; z0 < half; z0 += gap, row++) {
      let run: { step: number; from: number } | null = null;
      const finish = (to: number) => {
        if (!run) return;
        const { step, from } = run;
        run = null;
        const high = (step + 0.5) * READINGS[def.id].step > (def.max - def.min) / 2;
        if ((!high && row % 2) || to - from < 1.5) return;
        g.globalAlpha = 1;
        art.scrawl(g, [{ x: from, z: z0 + (from + half) * slant }, { x: to, z: z0 + (to + half) * slant }], 1.5, row, this.color(def, step), 0.5);
      };
      for (let x = -half + 1; x <= half - 1; x += 2) {
        const z = z0 + (x + half) * slant;
        const i = Math.floor((x + half) / this.source.tile);
        const j = Math.floor((z + half) / this.source.tile);
        const here = z > -half && z < half ? grid[j * this.source.grid + i] : undefined;
        const v = here && def.value(here) !== null ? readingAt(def.value, this.source, grid, x, z) : null;
        const step = v === null ? null : stepOf(def.id, v);
        if (run && run.step !== step) finish(x - 0.6);
        if (step !== null) {
          seen.add(step);
          run ??= { step, from: x };
        }
      }
      finish(half - 1);
    }
    // A figure here and there, as they were read.
    for (let j = 2; j < this.source.grid; j += 4) {
      for (let i = 2; i < this.source.grid; i += 4) {
        const t = grid[j * this.source.grid + i];
        const v = t && def.value(t);
        if (t && v !== null && v !== undefined) art.write(g, READINGS[def.id].write(v), ...this.middle(t), 6.4, -3, 'center');
      }
    }
    return seen;
  }

  /** Short strokes across the brook, bank to bank, with the figure written beside it every so often. */
  private shadeBrook(g: CanvasRenderingContext2D, art: SheetArt, def: OverlayDef, grid: readonly (Tile | undefined)[]): Set<number> {
    const { course } = this.source;
    const seen = new Set<number>();
    const wet = grid.filter((t): t is Tile => !!t?.water);
    const valueAt = (p: Pt): number => {
      // The brook winds outside its own tiles now and then, so ask the nearest two.
      let sum = 0;
      let weight = 0;
      for (const t of wet) {
        const [x, z] = this.middle(t);
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > this.source.tile * 1.7) continue;
        const w = 1 / (d + 2) ** 2;
        sum += def.value(t)! * w;
        weight += w;
      }
      return weight ? sum / weight : NaN;
    };
    const line = resample(course.filter((p) => Math.abs(p.z) < this.half + 12), 1.7);
    line.forEach((p, i) => {
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > this.half - 1) return;
      const v = valueAt(p);
      if (Number.isNaN(v)) return;
      // Across the general run of the water rather than every kink in it.
      const [a, b] = [line[Math.max(0, i - 7)], line[Math.min(line.length - 1, i + 7)]];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const ux = (b.x - a.x) / l;
      const uz = (b.z - a.z) / l;
      const step = stepOf(def.id, v);
      seen.add(step);
      const w = 5.6;
      art.scrawl(g, [{ x: p.x - uz * w - ux * 1.5, z: p.z + ux * w - uz * 1.5 }, { x: p.x + uz * w + ux * 1.5, z: p.z - ux * w + uz * 1.5 }], 1.5, i, this.color(def, step), 0.4);
      if (i % 22 === 14) art.write(g, READINGS[def.id].write(v), p.x + 11, p.z + 2, 6.8, -3);
    });
    return seen;
  }

  private middle(t: Tile): [number, number] {
    return [(t.x + 0.5) * this.source.tile - this.half, (t.z + 0.5) * this.source.tile - this.half];
  }

  /** Brook works, knotweed and plantings. Returns which there are, for the legend. */
  private works(g: CanvasRenderingContext2D, art: SheetArt, tiles: readonly Tile[]): Array<[string, (x: number, z: number) => void]> {
    const { course } = this.source;
    const riffle = (x: number, z: number, ux = 0, uz = 1) => {
      for (const k of [-3, 0, 3]) art.scrawl(g, [-5, -2.5, 0, 2.5, 5].map((s, i) => ({ x: x + ux * (k + (i % 2 ? 1.4 : -1.4)) - uz * s, z: z + uz * (k + (i % 2 ? 1.4 : -1.4)) + ux * s })), 1, k + 5, 'graphite', 0.15);
    };
    const dam = (x: number, z: number, ux = 0, uz = 1) => {
      for (const k of [-1.3, 1.3]) art.scrawl(g, [{ x: x + ux * k - uz * 8, z: z + uz * k + ux * 8 }, { x: x + ux * k + uz * 8, z: z + uz * k - ux * 8 }], 1.4, k + 9, 'graphite', 0.3);
      for (let s = -6; s <= 6; s += 3) art.scrawl(g, [{ x: x - ux * 3 - uz * (s - 1), z: z - uz * 3 + ux * (s - 1) }, { x: x + ux * 3 - uz * (s + 1), z: z + uz * 3 + ux * (s + 1) }], 0.8, s + 20, 'graphite', 0.2);
    };
    const knotweed = (x: number, z: number) => {
      art.scrawl(g, [{ x: x - 2.4, z: z - 2.4 }, { x: x + 2.4, z: z + 2.4 }], 1.2, 3, 'red', 0.2);
      art.scrawl(g, [{ x: x + 2.4, z: z - 2.4 }, { x: x - 2.4, z: z + 2.4 }], 1.2, 4, 'red', 0.2);
    };
    const planting = (x: number, z: number) => {
      art.scrawl(g, [{ x, z: z + 3.6 }, { x, z: z - 1 }], 0.9, 5, '#2f5a2a', 0.1);
      ring(g, art, { x, z: z - 2 }, 1.9, 1, '#2f5a2a', 6);
    };
    const across = (t: Tile): [number, number, number, number] => {
      const [x, z] = this.middle(t);
      let at = 1;
      let best = Infinity;
      course.forEach((p, i) => {
        const d = Math.hypot(p.x - x, p.z - z);
        if (i && d < best) [at, best] = [i, d];
      });
      const [a, b] = [course[at - 1], course[at]];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return [b.x, b.z, (b.x - a.x) / l, (b.z - a.z) / l];
    };
    const kinds: Array<[string, (t: Tile) => boolean, (t: Tile) => void, (x: number, z: number) => void]> = [
      ['planting', (t) => t.plants.length > 0, (t) => t.plants.forEach((_, i) => planting(this.middle(t)[0] - 3.8 + i * 3.8, this.middle(t)[1] + (i % 2) * 2.4)), planting],
      ['riffle', (t) => !!t.hasRiffle, (t) => riffle(...across(t)), riffle],
      ['dam', (t) => !!t.hasDam, (t) => dam(...across(t)), dam],
      ['knotweed', (t) => t.invasive > 0, (t) => knotweed(this.middle(t)[0] + 3, this.middle(t)[1] - 3), knotweed],
    ];
    return kinds.flatMap(([name, has, draw, sample]): Array<[string, (x: number, z: number) => void]> => {
      const all = tiles.filter(has);
      all.forEach(draw);
      return all.length ? [[name, sample]] : [];
    });
  }

  private legend(g: CanvasRenderingContext2D, art: SheetArt, def: OverlayDef | null, steps: ReadonlySet<number>, works: ReadonlyArray<[string, (x: number, z: number) => void]>): void {
    const left = -this.half + 2;
    const top = this.half + 9;
    const day = `day ${this.source.day()}`;
    art.write(g, def ? `${READINGS[def.id].title}, ${day}` : `The brook and its banks, ${day}`, left, top, 8.6, -0.5);
    if (def) {
      const list = [...steps].sort((a, b) => a - b);
      const w = Math.min(30, (this.half * 2 - 4) / Math.max(1, list.length));
      const { step, range } = READINGS[def.id];
      list.forEach((s, i) => {
        const x = left + i * w;
        for (let k = 0; k < 6; k++) art.scrawl(g, [{ x: x + k * 2.2, z: top + 14 }, { x: x + k * 2.2 + 3.4, z: top + 8 }], 1.5, k + i, this.color(def, s), 0.3);
        art.write(g, range(def.min + s * step, Math.min(def.max, def.min + (s + 1) * step)), x, top + 20, 6, 0);
      });
    }
    works.forEach(([name, sample], i) => {
      const x = left + 5 + i * 47;
      sample(x, top + 31);
      art.write(g, name, x + (name === 'planting' || name === 'knotweed' ? 6 : 10), top + 31, 6.8);
    });
    if (!works.length) art.write(g, 'nothing planted or built here yet', left, top + 31, 6.8);
  }
}

/** The slip of paper by the tools for laying the tracing down, choosing a reading, and taking it up again. */
export class TracingSlip {
  private readonly el: HTMLElement;
  private readonly tracing: Tracing;
  private readonly changed: () => void;

  constructor(root: HTMLElement, tracing: Tracing, changed: () => void) {
    this.tracing = tracing;
    this.changed = changed;
    this.el = document.createElement('div');
    this.el.className = 'pm-tracing hidden';
    this.el.innerHTML = `<button type="button" data-lay><svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v13H5zM16 4v3h3M8 11c3-2 4 3 8 0M8 15c3-2 4 3 8 0"/></svg><span>Stream survey</span><kbd>O</kbd></button>
      <div class="pm-readings" role="group" aria-label="Reading">${READING_NAMES.map(([id, name]) => `<button type="button" data-reading="${id}">${name}</button>`).join('')}</div>`;
    root.appendChild(this.el);
    this.el.querySelector('[data-lay]')!.addEventListener('click', () => {
      tracing.laid = !tracing.laid;
      this.update();
    });
    this.el.querySelectorAll<HTMLButtonElement>('[data-reading]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.reading as Reading;
        tracing.reading = tracing.reading === id ? null : id;
        this.update();
      }),
    );
  }

  get offered(): boolean {
    return !this.el.classList.contains('hidden');
  }

  /** Offered while the reach is in view, or while there is a tracing down to take up. */
  offer(inView: boolean): void {
    this.el.classList.toggle('hidden', !inView && !this.tracing.laid);
  }

  /** Down, through each reading in turn, and up again. */
  next(): void {
    const t = this.tracing;
    const i = READING_NAMES.findIndex(([id]) => id === t.reading);
    if (!t.laid) [t.laid, t.reading] = [true, READING_NAMES[0][0]];
    else if (i >= 0 && i < READING_NAMES.length - 1) t.reading = READING_NAMES[i + 1][0];
    else t.laid = false;
    this.update();
  }

  update(): void {
    const t = this.tracing;
    this.el.querySelector('[data-lay]')!.setAttribute('aria-pressed', String(t.laid));
    this.el.querySelector('.pm-readings')!.classList.toggle('hidden', !t.laid);
    this.el.querySelectorAll<HTMLButtonElement>('[data-reading]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.reading === t.reading)));
    this.changed();
  }
}
