/** The hands that hold the map: old wool gloves with the fingertips cut off. Drawn in sheet units. */
import { fbm, rnd } from '../../nature/noise';

const WOOL = '#66685a';
const WOOL_DARK = '#3f4238';
const SKIN = '#c49273';

let knit: HTMLCanvasElement | null = null;

/** Stocking stitch: columns of little Vs. */
function knitTile(): HTMLCanvasElement {
  if (knit) return knit;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = WOOL;
  g.fillRect(0, 0, 96, 96);
  g.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    for (let j = -1; j < 13; j++) {
      const x = i * 8 + 4;
      const y = j * 8;
      const v = rnd((i % 12) * 3.1 + ((j + 12) % 12) * 17.7);
      for (const s of [-1, 1]) {
        g.strokeStyle = `rgba(28, 30, 22, 0.5)`;
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(x, y + 8.6);
        g.lineTo(x + s * 3.3, y + 1.6);
        g.stroke();
        g.strokeStyle = `hsl(${68 + v * 16}, ${6 + v * 6}%, ${38 + v * 13 - (s > 0 ? 4 : 0)}%)`;
        g.lineWidth = 2.7;
        g.beginPath();
        g.moveTo(x + s * 0.3, y + 7.4);
        g.lineTo(x + s * 3.1, y + 1.4);
        g.stroke();
      }
    }
  }
  knit = c;
  return c;
}

/** A hand gripping the sheet's edge at height z, thumb over the paper. `side` is −1 for the left edge, 1 for the right. */
export function paintHand(g: CanvasRenderingContext2D, x: number, z: number, side: -1 | 1): void {
  g.save();
  g.translate(x, z);
  g.scale(side * 1.22, 1.22);
  g.rotate(-0.06);
  // Origin on the paper's edge; +x away from the sheet, +y toward the wrist.
  const thumb = new Path2D('M 34 -26 C 8 -42 -30 -58 -62 -66 C -84 -71 -101 -62 -102 -46 C -103 -32 -88 -24 -70 -20 C -44 -14 -20 4 -4 32 C 6 52 22 60 40 58 Z');
  const glove = new Path2D('M 6 -40 C 22 -74 58 -84 86 -66 C 120 -44 134 4 138 60 C 142 118 150 170 168 230 L 40 258 C 34 196 20 150 6 108 C -4 78 -6 58 -8 38 C -26 6 -38 -4 -56 -14 L -46 -58 C -24 -54 -6 -48 6 -40 Z');
  const cuff = new Path2D('M 36 226 L 166 198 L 190 296 L 52 322 Z');

  // Shadow of the thumb on the paper.
  g.save();
  g.shadowColor = 'rgba(40, 24, 8, 0.55)';
  g.shadowBlur = 16;
  g.shadowOffsetY = 9;
  g.fillStyle = '#7a5b45';
  g.fill(thumb);
  g.restore();

  const flesh = g.createLinearGradient(-60, -72, -44, -12);
  flesh.addColorStop(0, '#d9ab8b');
  flesh.addColorStop(0.45, SKIN);
  flesh.addColorStop(1, '#8a5b42');
  g.fillStyle = flesh;
  g.fill(thumb);
  g.save();
  g.clip(thumb);
  // Rounded away at the tip, and creased at the joint.
  const tip = g.createRadialGradient(-72, -48, 8, -70, -46, 38);
  tip.addColorStop(0, 'rgba(236, 188, 160, 0.5)');
  tip.addColorStop(0.7, 'rgba(180, 110, 84, 0)');
  tip.addColorStop(1, 'rgba(110, 62, 42, 0.45)');
  g.fillStyle = tip;
  g.fillRect(-110, -80, 80, 70);
  // Nail.
  g.save();
  g.translate(-84, -51);
  g.rotate(0.27);
  const nail = new Path2D('M -13 -8 C -17 -4 -17 5 -12 8 C -2 12 12 10 15 7 C 18 2 18 -5 14 -8 C 4 -12 -6 -11 -13 -8 Z');
  g.fillStyle = 'rgba(118, 68, 48, 0.4)';
  g.translate(0.8, 1.2);
  g.fill(nail);
  g.translate(-0.8, -1.2);
  const horn = g.createLinearGradient(-15, -9, 10, 9);
  horn.addColorStop(0, '#efd2bf');
  horn.addColorStop(1, '#cf9d86');
  g.fillStyle = horn;
  g.fill(nail);
  g.strokeStyle = 'rgba(250, 238, 226, 0.75)';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(-14, -6);
  g.quadraticCurveTo(-17.500, 0, -12.500, 6.500);
  g.stroke();
  g.restore();
  g.restore();

  // Wool, over the rest of the hand.
  const wool = g.createPattern(knitTile(), 'repeat')!;
  wool.setTransform(new DOMMatrix().rotate(-14).scale(0.82));
  g.save();
  g.shadowColor = 'rgba(20, 12, 4, 0.5)';
  g.shadowBlur = 20;
  g.shadowOffsetY = 8;
  g.fillStyle = WOOL;
  g.fill(glove);
  g.restore();
  g.fillStyle = wool;
  g.fill(glove);
  g.save();
  g.clip(glove);
  const round = g.createLinearGradient(-20, 60, 160, 20);
  round.addColorStop(0, 'rgba(18, 18, 10, 0.5)');
  round.addColorStop(0.3, 'rgba(255, 248, 220, 0.12)');
  round.addColorStop(0.62, 'rgba(255, 248, 220, 0.02)');
  round.addColorStop(1, 'rgba(12, 12, 6, 0.62)');
  g.fillStyle = round;
  g.fillRect(-110, -100, 300, 380);
  // Folds where the thumb meets the palm.
  g.strokeStyle = 'rgba(20, 20, 12, 0.36)';
  g.lineCap = 'round';
  for (const [w, d] of [[5, 'M -8 34 C 12 30 34 12 46 -14'], [3.5, 'M 4 60 C 28 52 52 32 66 4'], [3, 'M 14 150 C 44 140 80 142 120 128']] as const) {
    g.lineWidth = w;
    g.stroke(new Path2D(d));
  }
  g.restore();

  // Frayed edge where the thumb of the glove was cut away.
  g.strokeStyle = WOOL_DARK;
  g.lineWidth = 5.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-46, -59);
  g.quadraticCurveTo(-57, -38, -56, -13);
  g.stroke();
  g.lineWidth = 1.2;
  g.strokeStyle = '#77796a';
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const px = -47 - Math.sin(t * 2.2) * 9;
    const py = -58 + t * 44;
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(px - 3 - rnd(i * 3.3) * 6, py + (rnd(i) - 0.5) * 7);
    g.stroke();
  }

  // Coat sleeve, running back to the shoulder.
  const sleeve = new Path2D('M 44 292 L 196 262 C 262 470 330 720 420 1000 L 214 1040 C 142 800 86 560 44 292 Z');
  const cloth = g.createLinearGradient(60, 420, 300, 370);
  cloth.addColorStop(0, '#231d14');
  cloth.addColorStop(0.35, '#5a4a33');
  cloth.addColorStop(1, '#1f1a12');
  g.fillStyle = cloth;
  g.fill(sleeve);

  // Ribbed cuff.
  g.fillStyle = '#54564a';
  g.fill(cuff);
  g.save();
  g.clip(cuff);
  for (let i = 0; i < 16; i++) {
    const px = 30 + i * 10;
    g.strokeStyle = i % 2 ? 'rgba(20, 20, 12, 0.5)' : 'rgba(170, 172, 150, 0.26)';
    g.lineWidth = 4.2;
    g.beginPath();
    g.moveTo(px, 232 - i * 2.2 + fbm(i, 2) * 3);
    g.lineTo(px + 24, 330 - i * 2);
    g.stroke();
  }
  g.restore();
  g.restore();
}
