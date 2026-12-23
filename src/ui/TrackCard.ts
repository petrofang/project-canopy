/**
 * Kneeling over a print with a ruler. Shows it life-size on the notebook page with the shape of the trail beside it,
 * and lets the player work out who made it before anything is written down.
 */
import type { TrackField, TrackFinding } from '../world/tracks/TrackField';
import type { Observable } from '../nature/types';
import type { StampId } from '../nature/Gait';
import { ageInWords } from '../nature/TrackGround';
import {
  disagreement, fits, footOf, GAIT_WORDS, lookalikes, makerName, pointName, signRecord, SIGN_STATES, suspects, trackRecord, type Notes, type TrackRecord,
} from '../nature/TrackReading';
import { PRINT_SHARE, STAMPS, SURFACE } from '../world/tracks/Stamps';
import './track-card.css';

export interface TrackCardHooks {
  tracks(): TrackField | null;
  /** Writes the observation down once the player has worked it out. */
  observe(o: Observable): void;
  crouching(): boolean;
  /** Whatever the player is aiming at. */
  subject(): Observable | null;
  toast(message: string, kind: string): void;
}

/** A tool as the belt sees it. */
export interface HandTool {
  readonly selected: boolean;
  select(): void;
  deselect(): void;
  /** E or left click. Returns false when there was nothing to use it on. */
  use(): boolean;
}

/** CSS pixels to the millimetre, at the size a browser calls true. */
const LIFE = 96 / 25.4;
const SHEET = { w: 400, h: 440 };
const INK: [number, number, number] = [58, 46, 34];
const IMAGE = 1024;

/** Draws stamps from the same heights the ground uses. */
class PrintPen {
  private pixels: Uint8ClampedArray | null = null;

  private heights(tracks: TrackField): Uint8ClampedArray {
    if (!this.pixels) {
      const c = new OffscreenCanvas(IMAGE, IMAGE);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(tracks.images.height.image as ImageBitmap, 0, 0);
      this.pixels = g.getImageData(0, 0, IMAGE, IMAGE).data;
    }
    return this.pixels;
  }

  /**
   * Draws a stamp centred at (x, y), toes up unless turned. `scale` is pixels to the millimetre.
   * 'relief' is a shaded pencil drawing, 'solid' a flat tracing.
   */
  draw(g: CanvasRenderingContext2D, tracks: TrackField, stamp: StampId, x: number, y: number, scale: number, o: { turn?: number; right?: boolean; wear?: number; size?: number; style: 'relief' | 'solid' }): void {
    const data = this.heights(tracks);
    const s = STAMPS[stamp];
    const size = o.size ?? 1;
    const w = Math.max(3, Math.ceil(s.width * 1000 * scale * size));
    const h = Math.max(3, Math.ceil(s.length * 1000 * scale * size));
    const [u0, v0, u1, v1] = s.uv;
    const wear = Math.min(1, o.wear ?? 0);
    const at = (px: number, py: number): number => {
      const fx = (o.right === false ? 1 - px / w : px / w) * (u1 - u0) + u0;
      const fy = v1 - (py / h) * (v1 - v0);
      const a = Math.min(IMAGE - 2, Math.max(0, fx * IMAGE - 0.5));
      const b = Math.min(IMAGE - 2, Math.max(0, fy * IMAGE - 0.5));
      const i = Math.floor(a);
      const j = Math.floor(b);
      const read = (m: number, n: number) => {
        const k = ((j + n) * IMAGE + i + m) * 4;
        return data[k] * (1 - wear) + data[k + 1] * wear;
      };
      const tx = a - i;
      const ty = b - j;
      return ((read(0, 0) * (1 - tx) + read(1, 0) * tx) * (1 - ty) + (read(0, 1) * (1 - tx) + read(1, 1) * tx) * ty) / 255 - SURFACE;
    };
    const img = new ImageData(w, h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const here = at(i, j);
        const hollow = Math.max(0, -here / SURFACE);
        let ink: number;
        if (o.style === 'solid') ink = Math.min(1, Math.max(0, (hollow - 0.24) * 5)) * 0.82;
        else {
          // Lit from the upper left, as drawings are.
          const lit = (at(i + 1, j) - here + (at(i, j + 1) - here)) * Math.min(12, w / 34);
          const hatch = 0.9 + 0.1 * Math.sin((i + j * 1.7) * 0.9);
          ink = Math.min(0.94, Math.max(0, hollow * 0.34 + lit * 1.5) * hatch);
        }
        img.data.set([INK[0], INK[1], INK[2], ink * 255], (j * w + i) * 4);
      }
    }
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d')!.putImageData(img, 0, 0);
    g.save();
    g.translate(x, y);
    g.rotate(o.turn ?? 0);
    g.drawImage(c, -w / 2, -h / 2);
    g.restore();
  }
}

export class TrackCard {
  isOpen = false;
  onClose: (() => void) | null = null;
  /** The ruler on the tool belt. Works on whatever print or sign is in view. */
  readonly ruler: HandTool;
  /** What a practised tracker sees in it without kneeling; null for a beginner. */
  expert: ((f: TrackFinding) => string | null) | null = null;
  private readonly root: HTMLElement;
  private readonly hooks: TrackCardHooks;
  private readonly pen = new PrintPen();
  /** Trails and signs already worked out. */
  private readonly read = new Set<string>();
  private holding = false;
  private notes: Notes = { toes: null, claws: null, lengthCm: null };
  private dragging: (() => void) | null = null;

  constructor(host: HTMLElement, hooks: TrackCardHooks) {
    this.hooks = hooks;
    this.root = document.createElement('div');
    this.root.className = 'track-panel hidden';
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    host.appendChild(this.root);
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.isOpen) return;
        e.stopImmediatePropagation();
        if (['Escape', 'Tab', 'KeyV', 'KeyE'].includes(e.code) && !e.repeat) {
          e.preventDefault();
          this.close();
        }
      },
      true,
    );
    const card = this;
    this.ruler = {
      get selected() {
        return card.holding;
      },
      select: () => (this.holding = true),
      deselect: () => (this.holding = false),
      use: () => {
        const o = this.hooks.subject();
        return !!o && this.open(o);
      },
    } as HandTool;
  }

  private finding(o: Observable): TrackFinding | null {
    return o.state && SIGN_STATES.has(o.state) ? (this.hooks.tracks()?.reading(o) ?? null) : null;
  }

  /** What to show under the reticle for a mark, or null when the subject is something else. */
  label(o: Observable, obstacle: string | null): string | null {
    const f = this.finding(o);
    if (!f) return null;
    if (this.read.has(f.key)) return `<b class="found">${makerName(f.maker)}</b> · ${f.state}`;
    const what = f.print ? 'Tracks' : (f.state[0].toUpperCase() + f.state.slice(1));
    const size = this.holding && f.print ? ` · about ${this.lengthCm(f).toFixed(this.lengthCm(f) < 3 ? 1 : 0)} cm long` : '';
    const glance = this.expert?.(f);
    if (glance) return `${glance}${size}<span>${obstacle ? 'Go closer to measure it.' : 'Hold <kbd>V</kbd> to work it through.'}</span>`;
    const help = obstacle ? 'Go closer.' : f.print && !this.hooks.crouching() ? 'Press <kbd>C</kbd> to get down to it.' : 'Hold <kbd>V</kbd> to study it.';
    return `<b class="unknown">${what}</b>${size}<span>${help}</span>`;
  }

  /** The player has looked long enough. Returns false when this is not a mark, or is one already read. */
  study(o: Observable): boolean {
    const f = this.finding(o);
    if (!f || this.read.has(f.key)) return false;
    if (f.print && !this.hooks.crouching()) {
      this.hooks.toast('Get down to it. Press <kbd>C</kbd> to crouch.', 'info');
      return true;
    }
    return this.open(o);
  }

  /** True length of the print on the page, in cm: from the back of the heel to the tip of the longest toe or claw. */
  private lengthCm(f: TrackFinding): number {
    const { stamp, scale } = f.print!;
    return (PRINT_SHARE[stamp] ?? 0.6) * STAMPS[stamp].length * scale * 100;
  }

  open(o: Observable): boolean {
    const f = this.finding(o);
    const tracks = this.hooks.tracks();
    if (!f || !tracks) return false;
    this.notes = { toes: null, claws: null, lengthCm: null };
    this.isOpen = true;
    this.root.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    if (f.print && trackRecord(f.maker)) this.showPrint(o, f, tracks);
    else this.showSign(o, f);
    return true;
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.dragging?.();
    this.dragging = null;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
    this.onClose?.();
  }

  // ---------------------------------------------------------------- prints

  private showPrint(o: Observable, f: TrackFinding, tracks: TrackField): void {
    const print = f.print!;
    const length = this.lengthCm(f) * 10;
    // Large feet are drawn at half size, and the ruler with them.
    const part = length * LIFE > SHEET.h * 0.92 ? 0.5 : 1;
    this.root.innerHTML = `
      <div class="track-card">
        <section class="track-page">
          <h2>${f.substrate === 'snow' ? 'A print in the snow' : f.substrate === 'mud' ? 'A print in the mud' : 'A print in soft ground'}</h2>
          <div class="track-sheet"><canvas class="track-print"></canvas><canvas class="track-ruler" title="Drag to measure. Double-click to turn."></canvas></div>
          <p class="track-quiet">${part === 1 ? 'Drawn about life size.' : 'Drawn at half size, ruler and all.'} Drag the ruler. Double-click turns it.</p>
        </section>
        <section class="track-page">
          <canvas class="track-trail"></canvas>
          <p class="track-age">${ageInWords(f.ageDays, f.substrate)}</p>
          <div class="track-ask"><span>Toes</span>${[2, 3, 4, 5].map((n) => `<button data-toes="${n}">${n === 2 ? 'a split hoof' : n}</button>`).join('')}</div>
          <div class="track-ask"><span>Claws</span><button data-claws="1">they show</button><button data-claws="0">none show</button></div>
          <div class="track-ask"><span>Length</span><input type="number" min="0.5" max="35" step="0.5" aria-label="Length in centimetres"> cm</div>
          <h3>Who fits?</h3>
          <div class="track-suspects"></div>
          <p class="track-verdict" role="status"></p>
        </section>
      </div>`;
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    const sheet = this.context(q('.track-print'), SHEET.w, SHEET.h);
    this.pen.draw(sheet, tracks, print.stamp, SHEET.w * 0.54, SHEET.h / 2, LIFE * part, { right: print.right, wear: f.wear, size: print.scale, style: 'relief' });
    this.layRuler(q('.track-ruler'), part);
    this.drawTrail(q('.track-trail'), f, tracks);

    const suspectsBox = q('.track-suspects');
    const list = lookalikes(f.maker, print.stamp);
    const largest = Math.max(...list.map((t) => STAMPS[this.stampFor(t, f)].length * 1000));
    const small = Math.min(1.2, 74 / largest);
    for (const t of list) {
      const b = document.createElement('button');
      b.dataset.id = t.id;
      const c = document.createElement('canvas');
      this.pen.draw(this.context(c, 92, 78), tracks, this.stampFor(t, f), 46, 39, small, { style: 'solid' });
      const name = document.createElement('span');
      name.textContent = t.name;
      b.append(c, name);
      b.addEventListener('click', () => this.name(o, f, t.id));
      suspectsBox.appendChild(b);
    }
    const refresh = () => {
      for (const b of suspectsBox.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('aside', !fits(trackRecord(b.dataset.id!)!, print.stamp, this.notes));
      const left = suspectsBox.querySelectorAll('button:not(.aside)').length;
      q('.track-verdict').textContent = left === 0 ? 'Nobody fits all of that. Look again.' : left === 1 ? 'One left.' : '';
    };
    const pick = (attribute: 'toes' | 'claws', set: (v: number | null) => void) =>
      this.root.querySelectorAll<HTMLButtonElement>(`[data-${attribute}]`).forEach((b) =>
        b.addEventListener('click', () => {
          const on = !b.classList.contains('on');
          b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('on', on && x === b));
          set(on ? Number(b.dataset[attribute]) : null);
          refresh();
        }),
      );
    pick('toes', (v) => (this.notes.toes = v));
    pick('claws', (v) => (this.notes.claws = v === null ? null : v === 1));
    q<HTMLInputElement>('input').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.notes.lengthCm = v > 0 ? v : null;
      refresh();
    });
  }

  /** The same foot, front or hind, of another animal. */
  private stampFor(t: TrackRecord, f: TrackFinding): StampId {
    const maker = trackRecord(f.maker)!;
    const hind = footOf(maker, f.print!.stamp) === maker.hind;
    return hind && t.hind ? t.hind.stamp : t.front.stamp;
  }

  private context(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * dpr;
    c.height = h * dpr;
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    return g;
  }

  /** A folding rule, centimetres on one edge and inches on the other. */
  private layRuler(c: HTMLCanvasElement, part: number): void {
    const cm = LIFE * 10 * part;
    const n = Math.floor((SHEET.h - 40) / cm);
    const w = 46;
    const h = n * cm + 16;
    const g = this.context(c, w, h);
    g.fillStyle = '#d9b978';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(70, 45, 20, 0.6)';
    g.strokeRect(0.5, 0.5, w - 1, h - 1);
    g.fillStyle = g.strokeStyle = '#3a2a18';
    g.font = '10px Georgia, serif';
    g.lineWidth = 0.8;
    const tick = (x: number, y: number, l: number) => {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + l, y);
      g.stroke();
    };
    const zero = h - 8;
    for (let i = 0; i <= n * 10; i++) if (part === 1 || i % 5 === 0) tick(w, zero - (i * cm) / 10, i % 10 === 0 ? -13 : i % 5 === 0 ? -9 : -5);
    for (let i = 1; i < n; i++) g.fillText(String(i), w - 25, zero - i * cm + 3.5);
    const inch = cm * 2.54;
    for (let i = 0; i * inch <= n * cm * 4; i++) if (zero - (i * inch) / 4 > 4) tick(0, zero - (i * inch) / 4, i % 4 === 0 ? 11 : 5);
    for (let i = 1; zero - i * inch > 8; i++) g.fillText(String(i), 13, zero - i * inch + 3.5);
    g.fillText('cm', w - 19, zero + 5);
    g.fillText('in', 3, zero + 5);

    let x = 14;
    let y = (SHEET.h - h) / 2;
    let turned = false;
    const place = () => (c.style.transform = `translate(${x}px, ${y}px)${turned ? ' rotate(90deg)' : ''}`);
    place();
    let grab: { x: number; y: number } | null = null;
    c.addEventListener('pointerdown', (e) => {
      grab = { x: e.clientX - x, y: e.clientY - y };
      e.preventDefault();
    });
    c.addEventListener('dblclick', () => {
      turned = !turned;
      place();
    });
    const move = (e: PointerEvent) => {
      if (!grab) return;
      x = Math.max(-w - h / 2, Math.min(SHEET.w, e.clientX - grab.x));
      y = Math.max(-h + 30, Math.min(SHEET.h - 30, e.clientY - grab.y));
      place();
    };
    const drop = () => (grab = null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    this.dragging = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
    };
  }

  /** The trail from above, running left to right, with a bar for scale. */
  private drawTrail(c: HTMLCanvasElement, f: TrackFinding, tracks: TrackField): void {
    const w = 400;
    const h = 128;
    const g = this.context(c, w, h);
    const prints = f.pattern ?? [];
    const reach = Math.max(0.3, ...prints.map((p) => Math.abs(p.along))) * 1.06 + 0.02;
    const scale = Math.min(w / 2 / reach, 620);
    for (const p of prints) {
      const x = w / 2 + p.along * scale;
      const y = h / 2 - 6 + p.across * scale;
      if (x < 6 || x > w - 6 || y < 4 || y > h - 24) continue;
      // Too small to draw as itself, a print is still a dot in the pattern.
      const mm = scale / 1000;
      if (STAMPS[p.stamp].length * scale < 7) {
        g.fillStyle = `rgb(${INK.join(',')})`;
        g.beginPath();
        g.ellipse(x, y, 2, 1.4, 0, 0, 7);
        g.fill();
      } else this.pen.draw(g, tracks, p.stamp, x, y, mm, { turn: Math.PI / 2 + p.turn, right: p.right, size: p.scale, style: 'solid' });
    }
    const bar = [0.1, 0.25, 0.5, 1, 2].find((b) => b * scale > 46) ?? 2;
    g.strokeStyle = g.fillStyle = 'rgba(60, 48, 34, 0.75)';
    g.beginPath();
    g.moveTo(10, h - 12);
    g.lineTo(10 + bar * scale, h - 12);
    g.stroke();
    g.font = 'italic 12px Georgia, serif';
    g.fillText(bar < 1 ? `${bar * 100} cm` : `${bar} m`, 16 + bar * scale, h - 8);
    const going = 'going this way →';
    g.fillText(going, w - 8 - g.measureText(going).width, h - 8);
  }

  private name(o: Observable, f: TrackFinding, guess: string): void {
    const verdict = this.root.querySelector<HTMLElement>('.track-verdict')!;
    if (guess !== f.maker) {
      this.root.querySelector(`[data-id="${guess}"]`)!.classList.add('wrong');
      verdict.textContent = disagreement(guess, f.maker, f.print!.stamp, this.lengthCm(f), f.gait);
      return;
    }
    const t = trackRecord(f.maker)!;
    const pages = this.root.querySelectorAll('.track-page');
    const gait = GAIT_WORDS[f.gait ?? t.usual];
    const right = pages[1];
    const trail = right.querySelector('.track-trail')!;
    right.innerHTML = '';
    right.appendChild(trail);
    const add = (tag: string, text: string, cls = '') => {
      const el = document.createElement(tag);
      el.textContent = text;
      if (cls) el.className = cls;
      right.appendChild(el);
    };
    add('h2', t.name);
    add('p', t.tells);
    add('p', t.gait);
    add('p', `A tracker would call this ${gait.name}.`, 'track-quiet');
    if (t.notes) add('p', t.notes, 'track-quiet');
    add('h3', 'What happened here');
    add('p', `${f.tale} It was going ${pointName(f.heading ?? 0)}, from ${f.trail!.from} toward ${f.trail!.to}.`);
    add('p', ageInWords(f.ageDays, f.substrate), 'track-quiet');
    if (f.trail!.resting && f.ageDays < 0.3) add('p', 'This is fresh. Whoever made it may not be far along the trail. Go softly.', 'track-fresh');
    if (!t.verified) add('p', 'The measurements on this page have not been checked against a tracking book.', 'track-quiet');
    this.closing(right);
    this.written(o, f);
  }

  // ---------------------------------------------------------------- other sign

  private showSign(o: Observable, f: TrackFinding): void {
    const s = signRecord(f.maker, f.state);
    this.root.innerHTML = '<div class="track-card small"><section class="track-page"><h2></h2><p class="track-see"></p><h3>Who left this?</h3><div class="track-names"></div><p class="track-verdict" role="status"></p></section></div>';
    const q = (sel: string) => this.root.querySelector<HTMLElement>(sel)!;
    q('h2').textContent = f.state[0].toUpperCase() + f.state.slice(1);
    q('.track-see').textContent = s?.see ?? '';
    for (const id of suspects(f.maker, f.state, Math.round(o.x * 3 + o.z))) {
      const b = document.createElement('button');
      b.textContent = makerName(id);
      b.addEventListener('click', () => {
        if (id !== f.maker) {
          b.classList.add('wrong');
          const other = signRecord(id, f.state);
          q('.track-verdict').textContent = other ? `Not ${makerName(id).toLowerCase()}. You would see this: ${other.see}` : `${makerName(id)} would leave something else. Look again.`;
          return;
        }
        q('h3').textContent = makerName(f.maker);
        q('.track-names').remove();
        q('.track-verdict').textContent = '';
        q('.track-see').insertAdjacentHTML('afterend', '<p class="track-means"></p>');
        q('.track-means').textContent = `${s?.means ?? ''} ${f.tale.trim()}`;
        this.closing(q('.track-page'));
        this.written(o, f);
      });
      q('.track-names').appendChild(b);
    }
  }

  private closing(page: Element): void {
    const p = document.createElement('p');
    p.className = 'track-quiet track-foot';
    p.innerHTML = '<kbd>V</kbd> or <kbd>Esc</kbd> to stand up and look around.';
    page.appendChild(p);
  }

  private written(o: Observable, f: TrackFinding): void {
    this.read.add(f.key);
    this.hooks.observe(o);
  }
}

