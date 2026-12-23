/**
 * Reading an increment core: a magnified strip of real, varying ring widths on its wooden mount. The player drags
 * along it, counts, and clicks the ring where growth suddenly jumped.
 */
import { Rng } from '../../sim/Rng';
import { scoreMark, type MarkScore, type Ring, type TreeCore } from '../../nature/TreeRings';

export interface CoreViewOptions {
  /** Called for every ring marked, right or wrong. */
  onMark?: (score: MarkScore, year: number) => void;
  /** Rings either side of the release that still count. */
  tolerance?: number;
}

const HEIGHT = 292;
const CORE_TOP = 112;
const CORE_H = 92;
const OVERVIEW_TOP = 246;
const OVERVIEW_H = 26;
/** Pith to first ring (mm). */
const PITH_MM = 1.5;
const MARGIN = 40;
const MIN_ZOOM = 5;
const MAX_ZOOM = 48;

const TONES = {
  conifer: { early: '#e6cc9c', late: '#9a6234' },
  ring_porous: { early: '#d2ab74', late: '#b98a52' },
  diffuse_porous: { early: '#e2c79a', late: '#b98f5e' },
} as const;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class CoreView {
  readonly element: HTMLElement;
  private readonly core: TreeCore;
  private readonly options: CoreViewOptions;
  private readonly canvas: HTMLCanvasElement;
  private readonly note: HTMLElement;
  private readonly readout: HTMLElement;
  private readonly resize: ResizeObserver;
  /** Outer edge of each ring (mm from the pith). */
  private readonly edges: number[] = [];
  private readonly lengthMm: number;
  private zoom = 13;
  /** Left edge of the view (mm). */
  private left = 0;
  private width = 0;
  private cursor: number;
  private drag: { x: number; left: number; moved: boolean; overview: boolean } | null = null;
  private marked: { year: number; hit: boolean } | null = null;
  private frame = 0;

  constructor(host: HTMLElement, core: TreeCore, options: CoreViewOptions = {}) {
    this.core = core;
    this.options = options;
    let mm = PITH_MM;
    for (const r of core.rings) this.edges.push((mm += r.widthMm));
    this.lengthMm = mm;
    this.cursor = core.rings.length - 1;

    this.element = document.createElement('div');
    this.element.className = 'lb-core';
    this.element.innerHTML = `
      <canvas tabindex="0" role="img" aria-label="Tree core. Arrow keys move ring by ring, Enter marks a ring."></canvas>
      <div class="lb-core-bar">
        <span class="lb-core-readout" aria-live="polite"></span>
        <button type="button" data-core="out" title="Smaller (−)">−</button>
        <button type="button" data-core="in" title="Larger (+)">+</button>
        <button type="button" data-core="mark" class="lb-primary">Mark this ring</button>
      </div>
      <p class="lb-core-note" aria-live="polite">Dots are pencilled every ten years: two at each fifty, three at each hundred. The bark is on the right.</p>`;
    host.append(this.element);
    this.canvas = this.element.querySelector('canvas')!;
    this.readout = this.element.querySelector('.lb-core-readout')!;
    this.note = this.element.querySelector('.lb-core-note')!;

    this.canvas.addEventListener('pointerdown', this.down);
    this.canvas.addEventListener('pointermove', this.move);
    this.canvas.addEventListener('pointerup', this.up);
    this.canvas.addEventListener('pointercancel', () => (this.drag = null));
    this.canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.element.querySelectorAll<HTMLButtonElement>('[data-core]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.core === 'mark') this.mark(this.core.rings[this.cursor].year);
        else this.zoomBy(b.dataset.core === 'in' ? 1.35 : 1 / 1.35);
      }),
    );
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.element);
    this.layout();
    // Begin at the bark, where the years are known.
    this.panTo(this.lengthMm);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.element.remove();
  }

  /** Handles a key; returns false if it means nothing here. */
  key(e: KeyboardEvent): boolean {
    const step = e.shiftKey ? 10 : 1;
    switch (e.key) {
      case 'ArrowLeft':
        this.setCursor(this.cursor - step, true);
        return true;
      case 'ArrowRight':
        this.setCursor(this.cursor + step, true);
        return true;
      case 'Home':
        this.setCursor(0, true);
        return true;
      case 'End':
        this.setCursor(this.core.rings.length - 1, true);
        return true;
      case '+':
      case '=':
        this.zoomBy(1.35);
        return true;
      case '-':
        this.zoomBy(1 / 1.35);
        return true;
      case 'Enter':
        if (document.activeElement instanceof HTMLButtonElement) return false;
        this.mark(this.core.rings[this.cursor].year);
        return true;
      default:
        return false;
    }
  }

  /** Marks a ring as the moment growth jumped, and says how that reads. */
  mark(year: number): MarkScore {
    const score = scoreMark(this.core, year, this.options.tolerance);
    this.marked = { year, hit: score.hit };
    this.note.textContent = score.feedback;
    this.note.classList.toggle('hit', score.hit);
    this.setCursor(this.core.rings.findIndex((r) => r.year === year), true);
    this.options.onMark?.(score, year);
    return score;
  }

  private layout(): void {
    const w = Math.round(this.element.clientWidth);
    if (!w || w === this.width) return;
    this.width = w;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(HEIGHT * dpr);
    this.canvas.style.height = `${HEIGHT}px`;
    this.panTo(this.left + this.viewMm / 2);
  }

  private get viewMm(): number {
    return this.width / this.zoom;
  }

  private toX(mm: number): number {
    return MARGIN + (mm - this.left) * this.zoom;
  }

  private panTo(center: number): void {
    const pad = (MARGIN * 2) / this.zoom;
    this.left = clamp(center - this.viewMm / 2, 0, Math.max(0, this.lengthMm - this.viewMm + pad));
    this.queue();
  }

  private zoomBy(f: number): void {
    const at = this.edges[this.cursor];
    this.zoom = clamp(this.zoom * f, MIN_ZOOM, MAX_ZOOM);
    this.panTo(at);
  }

  private setCursor(i: number, follow = false): void {
    this.cursor = clamp(i, 0, this.core.rings.length - 1);
    if (follow) {
      const x = this.toX(this.edges[this.cursor]);
      if (x < MARGIN + 30 || x > this.width - MARGIN - 30) this.panTo(this.edges[this.cursor]);
    }
    this.queue();
  }

  private ringAt(x: number): number {
    const mm = (x - MARGIN) / this.zoom + this.left;
    const i = this.edges.findIndex((e) => mm <= e);
    return i < 0 ? this.edges.length - 1 : i;
  }

  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * this.width, y: ((e.clientY - r.top) / r.height) * HEIGHT };
  }

  private down = (e: PointerEvent): void => {
    const { x, y } = this.local(e);
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.focus({ preventScroll: true });
    this.drag = { x, left: this.left, moved: false, overview: y > OVERVIEW_TOP - 6 };
    if (this.drag.overview) this.panTo((x / this.width) * this.lengthMm);
  };

  private move = (e: PointerEvent): void => {
    const { x } = this.local(e);
    if (!this.drag) return this.setCursor(this.ringAt(x));
    if (Math.abs(x - this.drag.x) > 4) this.drag.moved = true;
    if (this.drag.overview) this.panTo((x / this.width) * this.lengthMm);
    else if (this.drag.moved) this.panTo(this.drag.left - (x - this.drag.x) / this.zoom + this.viewMm / 2);
  };

  private up = (e: PointerEvent): void => {
    const { x, y } = this.local(e);
    const d = this.drag;
    this.drag = null;
    if (d && !d.moved && !d.overview && y > CORE_TOP - 26 && y < CORE_TOP + CORE_H + 16) this.mark(this.core.rings[this.ringAt(x)].year);
  };

  private wheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (e.ctrlKey) this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    else this.panTo(this.left + this.viewMm / 2 + (e.deltaY + e.deltaX) / this.zoom);
  };

  private queue(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  private draw(): void {
    const g = this.canvas.getContext('2d');
    if (!g || !this.width) return;
    const dpr = this.canvas.width / this.width;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, this.width, HEIGHT);
    this.drawMount(g);
    g.save();
    g.beginPath();
    g.roundRect(this.toX(0) - 6, CORE_TOP, this.lengthMm * this.zoom + 14, CORE_H, 10);
    g.clip();
    // The strip runs on past the window; the mount's own ends frame it.
    g.beginPath();
    g.rect(4, CORE_TOP, this.width - 8, CORE_H);
    g.clip();
    this.core.rings.forEach((r, i) => this.drawRing(g, r, i));
    this.drawPith(g);
    this.drawGrain(g);
    g.restore();
    this.drawCurve(g);
    this.drawCursor(g);
    this.drawOverview(g);
    const r = this.core.rings[this.cursor];
    const back = this.core.coreYear - r.year;
    this.readout.textContent = `${r.year}  ·  ${back ? `${back} ${back === 1 ? 'ring' : 'rings'} in from the bark` : 'the outermost ring'}  ·  ${r.widthMm.toFixed(1)} mm${r.scar ? '  ·  scarred' : ''}`;
  }

  private drawMount(g: CanvasRenderingContext2D): void {
    const y = CORE_TOP - 16;
    const h = CORE_H + 32;
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, '#8a6a48');
    grad.addColorStop(0.14, '#a98556');
    grad.addColorStop(0.18, '#5f452c');
    grad.addColorStop(0.82, '#6d5134');
    grad.addColorStop(0.86, '#a07c50');
    grad.addColorStop(1, '#77593a');
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(4, y, this.width - 8, h, 5);
    g.fill();
    g.strokeStyle = 'rgba(50, 34, 20, 0.6)';
    g.lineWidth = 1;
    g.stroke();
  }

  /** Path along a ring boundary, bowed like the circle it is part of. */
  private boundary(g: CanvasRenderingContext2D, mm: number, down: boolean): void {
    const x = this.toX(mm);
    const sag = Math.min(CORE_H * 0.42, (CORE_H * CORE_H) / (8 * Math.max(8, mm * this.zoom)));
    const a = down ? CORE_TOP : CORE_TOP + CORE_H;
    const b = down ? CORE_TOP + CORE_H : CORE_TOP;
    g.lineTo(x - sag, a);
    g.quadraticCurveTo(x + sag, CORE_TOP + CORE_H / 2, x - sag, b);
  }

  private drawRing(g: CanvasRenderingContext2D, r: Ring, i: number): void {
    const inner = i ? this.edges[i - 1] : PITH_MM;
    const outer = this.edges[i];
    const x0 = this.toX(inner);
    const x1 = this.toX(outer);
    if (x1 < -40 || x0 > this.width + 40) return;
    const w = x1 - x0;
    const { early, late } = TONES[this.core.wood];
    const grad = g.createLinearGradient(x0, 0, x1, 0);
    grad.addColorStop(0, early);
    if (this.core.wood === 'conifer') {
      grad.addColorStop(Math.max(0.05, 1 - r.latewood * 1.7), early);
      grad.addColorStop(Math.max(0.1, 1 - r.latewood * 0.6), late);
      grad.addColorStop(1, '#7d4a26');
    } else {
      grad.addColorStop(this.core.wood === 'ring_porous' ? 0.35 : 0.8, this.core.wood === 'ring_porous' ? late : early);
      grad.addColorStop(1, late);
    }
    g.fillStyle = grad;
    g.beginPath();
    this.boundary(g, inner, true);
    this.boundary(g, outer, false);
    g.closePath();
    g.fill();

    // Vessels: a row of large pores opening each ring in oak and ash, fine and scattered in maple and birch.
    if (this.core.wood !== 'conifer' && w > 3) {
      const ringPorous = this.core.wood === 'ring_porous';
      const rng = new Rng(Math.imul(r.year, 2654435761));
      const pores = ringPorous ? 20 : Math.min(60, Math.round(w * 1.1));
      g.fillStyle = ringPorous ? 'rgba(84, 52, 26, 0.75)' : 'rgba(110, 74, 40, 0.42)';
      for (let k = 0; k < pores; k++) {
        const u = rng.next();
        const v = rng.next();
        const x = x0 + (ringPorous ? 1 + u * Math.min(w * 0.3, this.zoom * 0.28) : u * w);
        g.beginPath();
        g.arc(x, CORE_TOP + (ringPorous ? (k + v * 0.6) / pores : v) * CORE_H, ringPorous ? Math.min(2.4, this.zoom * 0.09) : 0.8, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (r.brace) {
      // Heavier toward one side of the core, as it is toward one side of the tree.
      const shade = g.createLinearGradient(0, CORE_TOP, 0, CORE_TOP + CORE_H);
      shade.addColorStop(0, `rgba(96, 40, 18, ${0.12 * r.brace})`);
      shade.addColorStop(1, `rgba(96, 40, 18, ${0.62 * r.brace})`);
      g.fillStyle = shade;
      g.beginPath();
      this.boundary(g, inner, true);
      this.boundary(g, outer, false);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = this.core.wood === 'conifer' ? 'rgba(92, 50, 22, 0.75)' : 'rgba(104, 62, 28, 0.8)';
    g.lineWidth = clamp(w * 0.1, 0.6, 1.6);
    g.beginPath();
    this.boundary(g, outer, true);
    g.stroke();
    if (r.scar) {
      g.strokeStyle = 'rgba(28, 18, 12, 0.9)';
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(x0 + w * 0.3, CORE_TOP);
      g.quadraticCurveTo(x0 + w * 0.7, CORE_TOP + CORE_H * 0.3, x0 + w * 0.4, CORE_TOP + CORE_H * 0.62);
      g.stroke();
    }

    // Dots pencilled on the wood, as dendrochronologists do it.
    if (r.year % 10 === 0) {
      const n = r.year % 100 === 0 ? 3 : r.year % 50 === 0 ? 2 : 1;
      g.fillStyle = 'rgba(38, 34, 32, 0.92)';
      for (let k = 0; k < n; k++) {
        g.beginPath();
        g.arc((x0 + x1) / 2, CORE_TOP + CORE_H * 0.8 - k * 7, clamp(w * 0.3, 1.3, 2.3), 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  private drawPith(g: CanvasRenderingContext2D): void {
    const x = this.toX(PITH_MM);
    if (x < -20) return;
    g.fillStyle = '#7a5230';
    g.beginPath();
    g.moveTo(this.toX(0) - 8, CORE_TOP);
    this.boundary(g, PITH_MM, true);
    g.lineTo(this.toX(0) - 8, CORE_TOP + CORE_H);
    g.fill();
  }

  /** Fibres, wood rays and the round section of the core. */
  private drawGrain(g: CanvasRenderingContext2D): void {
    g.lineWidth = 0.6;
    for (let k = 0; k < 26; k++) {
      const y = CORE_TOP + ((k + 0.5) / 26) * CORE_H;
      g.strokeStyle = k % 4 ? 'rgba(120, 80, 44, 0.13)' : 'rgba(255, 244, 214, 0.2)';
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= this.width; x += 60) g.lineTo(x, y + Math.sin((x + this.left * this.zoom) * 0.011 + k * 1.7) * 1.3);
      g.stroke();
    }
    const round = g.createLinearGradient(0, CORE_TOP, 0, CORE_TOP + CORE_H);
    round.addColorStop(0, 'rgba(60, 34, 14, 0.42)');
    round.addColorStop(0.2, 'rgba(255, 248, 226, 0.2)');
    round.addColorStop(0.42, 'rgba(255, 248, 226, 0)');
    round.addColorStop(1, 'rgba(50, 28, 12, 0.48)');
    g.fillStyle = round;
    g.fillRect(0, CORE_TOP, this.width, CORE_H);
  }

  /** Once the release is found, the widths are plotted so the jump can be seen as a graph. */
  private drawCurve(g: CanvasRenderingContext2D): void {
    if (!this.marked?.hit) return;
    const base = CORE_TOP - 26;
    const max = Math.max(...this.core.rings.map((r) => r.widthMm));
    this.core.rings.forEach((r, i) => {
      const x0 = this.toX(i ? this.edges[i - 1] : PITH_MM);
      const x1 = this.toX(this.edges[i]);
      if (x1 < 0 || x0 > this.width) return;
      const h = (r.widthMm / max) * 52;
      g.fillStyle = r.year >= this.marked!.year ? 'rgba(111, 138, 90, 0.7)' : 'rgba(138, 90, 50, 0.45)';
      g.fillRect(x0 + 0.5, base - h, Math.max(1, x1 - x0 - 1), h);
    });
    g.strokeStyle = 'rgba(60, 50, 35, 0.5)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(8, base + 0.5);
    g.lineTo(this.width - 8, base + 0.5);
    g.stroke();
  }

  private drawCursor(g: CanvasRenderingContext2D): void {
    const inner = this.cursor ? this.edges[this.cursor - 1] : PITH_MM;
    const outer = this.edges[this.cursor];
    g.fillStyle = 'rgba(255, 238, 170, 0.34)';
    g.beginPath();
    this.boundary(g, inner, true);
    this.boundary(g, outer, false);
    g.closePath();
    g.fill();
    const x = clamp((this.toX(inner) + this.toX(outer)) / 2, 26, this.width - 26);
    const tag = (at: number, y: number, text: string, color: string) => {
      g.font = '14px Georgia, serif';
      const w = g.measureText(text).width + 14;
      const left = clamp(at - w / 2, 4, this.width - w - 4);
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(left, y, w, 21, 4);
      g.fill();
      g.beginPath();
      g.moveTo(at - 5, y + 20);
      g.lineTo(at + 5, y + 20);
      g.lineTo(at, y + 28);
      g.fill();
      g.fillStyle = '#f6efdc';
      g.textBaseline = 'middle';
      g.fillText(text, left + 7, y + 11);
    };
    if (this.marked) {
      const i = this.core.rings.findIndex((r) => r.year === this.marked!.year);
      const mx = this.toX(this.edges[i] - this.core.rings[i].widthMm / 2);
      if (mx > 0 && mx < this.width) {
        g.strokeStyle = this.marked.hit ? '#4f7a3a' : '#a04a32';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(mx, CORE_TOP - 6);
        g.lineTo(mx, CORE_TOP + CORE_H + 8);
        g.stroke();
        g.beginPath();
        g.arc(mx, CORE_TOP + CORE_H + 9, 5, 0, Math.PI * 2);
        g.fillStyle = g.strokeStyle;
        g.fill();
      }
    }
    tag(x, this.marked?.hit ? 4 : CORE_TOP - 46, String(this.core.rings[this.cursor].year), '#4a3826');
  }

  private drawOverview(g: CanvasRenderingContext2D): void {
    const k = this.width / this.lengthMm;
    g.fillStyle = TONES[this.core.wood].early;
    g.fillRect(0, OVERVIEW_TOP, this.width, OVERVIEW_H);
    g.fillStyle = 'rgba(112, 66, 30, 0.6)';
    for (const e of this.edges) g.fillRect(e * k, OVERVIEW_TOP, 0.6, OVERVIEW_H);
    const x = Math.max(0, (this.left - MARGIN / this.zoom) * k);
    const w = Math.min(this.width - x, this.viewMm * k);
    g.fillStyle = 'rgba(30, 20, 12, 0.32)';
    g.fillRect(0, OVERVIEW_TOP, x, OVERVIEW_H);
    g.fillRect(x + w, OVERVIEW_TOP, this.width - x - w, OVERVIEW_H);
    g.strokeStyle = '#3d2e22';
    g.lineWidth = 2;
    g.strokeRect(x + 1, OVERVIEW_TOP + 1, w - 2, OVERVIEW_H - 2);
  }
}
