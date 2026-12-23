/**
 * Procedural field sketches in pencil and wash for every entry the logbook can hold. Each is drawn from the
 * record's own colours and form, the same way every time, and scales to any box.
 */
import type { PlaceRecord, SketchSubject } from '../../nature/Logbook';
import type { EvidenceRecord, FaunaRecord, FloraRecord, SkyRecord } from '../../nature/types';
import { birdPlan, drawBird, type BirdPlan } from './sketch/birds';
import { drawEvidence } from './sketch/evidence';
import { drawLowly } from './sketch/lowly';
import { drawMammal, mammalPlan, type MammalPlan } from './sketch/mammals';
import { Pen, SHEET_H, SHEET_W, seedOf } from './sketch/pen';
import { drawPlace } from './sketch/places';
import { drawPlant } from './sketch/plants';
import { drawSky } from './sketch/sky';
import { drawSmall, smallPlan, type SmallPlan } from './sketch/small';
import { drawTree } from './sketch/trees';

export type SketchRecord = FloraRecord | FaunaRecord | EvidenceRecord | PlaceRecord | SkyRecord;
export type BodyPlan = BirdPlan | MammalPlan | SmallPlan;

export interface SketchOptions {
  /** Draw only a faint pencil shape, as for something not yet recorded. */
  silhouette?: boolean;
}

/** Which build an animal is drawn with. */
export function bodyPlanOf(r: FaunaRecord): BodyPlan {
  return r.group === 'bird' ? birdPlan(r) : r.group === 'mammal' ? mammalPlan(r) : smallPlan(r);
}

export function subjectOf(r: SketchRecord): SketchSubject {
  if ('lines' in r) return { kind: 'sky', record: r };
  if ('form' in r) return { kind: 'flora', record: r };
  if ('lengthCm' in r) return { kind: 'fauna', record: r };
  if ('see' in r) return { kind: 'evidence', record: r };
  return { kind: 'place', record: r };
}

function draw(pen: Pen, r: SketchRecord): void {
  const s = subjectOf(r);
  if (s.kind === 'evidence') return drawEvidence(pen, s.record.id);
  if (s.kind === 'place') return drawPlace(pen, s.record);
  if (s.kind === 'sky') return;
  if (s.kind === 'fauna') return s.record.group === 'bird' ? drawBird(pen, s.record) : s.record.group === 'mammal' ? drawMammal(pen, s.record) : drawSmall(pen, s.record);
  const f = s.record;
  if (f.form === 'tree') return drawTree(pen, f);
  if (f.group === 'moss' || f.group === 'lichen' || f.group === 'fungus') return drawLowly(pen, f);
  if (!drawPlant(pen, f)) drawLowly(pen, f);
}

/** Drawings keep a margin, since antlers and wingtips reach past the nominal sheet. */
const MARGIN = 14;

/**
 * One scratch sheet, reused and kept in ordinary memory: hundreds of short-lived GPU canvases make browsers drop
 * drawing contexts, leaving sketches blank.
 */
let scratch: HTMLCanvasElement | null = null;

/** Fits the sketch into a `width` × `height` box at the context's current origin. */
export function drawSketch(ctx: CanvasRenderingContext2D, record: SketchRecord, width: number, height: number, options: SketchOptions = {}): void {
  if ('lines' in record) return drawSky(ctx, record, width, height, !!options.silhouette);
  const scale = Math.min(width / (SHEET_W + MARGIN * 2), height / (SHEET_H + MARGIN * 2));
  const seed = seedOf(record.id);
  const place = (g: CanvasRenderingContext2D) => {
    g.translate((width - SHEET_W * scale) / 2, (height - SHEET_H * scale) / 2);
    g.scale(scale, scale);
  };
  const m = ctx.getTransform();
  const density = Math.hypot(m.a, m.b);
  const scene = 'see' in record || 'description' in record;
  if (!options.silhouette && !scene) {
    ctx.save();
    place(ctx);
    draw(new Pen(ctx, seed, scale * density), record);
    ctx.restore();
    return;
  }

  const sheet = (scratch ??= document.createElement('canvas'));
  // Setting the size also clears the sheet and resets its state.
  sheet.width = Math.max(1, Math.ceil(width * density));
  sheet.height = Math.max(1, Math.ceil(height * density));
  const g = sheet.getContext('2d', { willReadFrequently: true })!;
  g.scale(density, density);
  g.save();
  place(g);
  draw(new Pen(g, seed, scale * density, !!options.silhouette && !('description' in record)), record);
  g.restore();
  if (scene) {
    // Landscapes have no edge of their own; the wash runs out before the paper does.
    const w = (SHEET_W + MARGIN * 2) * scale;
    const h = (SHEET_H + MARGIN * 2) * scale;
    const fade = (x0: number, y0: number, x1: number, y1: number) => {
      const grad = g.createLinearGradient(x0, y0, x1, y1);
      for (const [t, a] of [[0, 0], [0.09, 0.8], [0.15, 1], [0.85, 1], [0.91, 0.8], [1, 0]]) grad.addColorStop(t, `rgba(0,0,0,${a})`);
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = grad;
      g.fillRect(0, 0, width, height);
    };
    fade((width - w) / 2, 0, (width + w) / 2, 0);
    fade(0, (height - h) / 2, 0, (height + h) / 2);
  }
  if (!options.silhouette) {
    ctx.drawImage(sheet, 0, 0, width, height);
    return;
  }
  if ('description' in record) {
    // A landscape has no outline to show; an unvisited one is a pale pencil rough instead.
    ctx.save();
    ctx.filter = 'grayscale(1)';
    ctx.globalAlpha *= 0.3;
    ctx.drawImage(sheet, 0, 0, width, height);
    ctx.restore();
    return;
  }
  // An unrecorded subject is only its shape, shaded lightly with the side of a pencil.
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = 'rgba(108, 100, 86, 0.2)';
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(84, 76, 64, 0.26)';
  g.lineWidth = 0.7;
  g.beginPath();
  for (let d = -height; d < width; d += 4) {
    g.moveTo(d, height);
    g.lineTo(d + height, 0);
  }
  g.stroke();
  ctx.drawImage(sheet, 0, 0, width, height);
}
