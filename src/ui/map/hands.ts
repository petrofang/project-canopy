/**
 * The hands that hold the map: old wool gloves with the fingertips cut off, and the sleeves of a canvas coat.
 *
 * Each is knitted once, in pieces that turn at the wrist, the knuckles and the root of the thumb, and then only
 * laid down. What is behind the paper (`back`) and the thumb that lies on it (`front`) are separate, so the sheet
 * goes between. Shapes are given for a right hand, in hand units from the fork of the thumb: the sheet is toward
 * −x, the wrist toward +y. The left hand has its own pieces, because the light does not change sides with it.
 */
import { fbm, rnd } from '../../nature/noise';
import { HAND_SIZE, type Pose, type Side } from './grip';

const WOOL = '#66685a';
const WOOL_DARK = '#3f4238';
const SKIN = '#c49273';
/** The light on the hands, from over the left shoulder. */
const LIGHT = { x: -0.55, y: -0.83 };

/** Centre and half width at points along a finger, a hand or an arm. */
type Limb = ReadonlyArray<readonly [number, number, number]>;

const PALM: Limb = [[106, 262, 57], [101, 196, 58], [95, 118, 64], [88, 44, 66], [84, 8, 58]];
const THENAR: Limb = [[96, 206, 42], [72, 142, 50], [40, 76, 41], [16, 30, 31], [-6, 0, 26]];
const THUMB: Limb = [[60, 118, 40], [36, 66, 36], [14, 24, 29], [-22, -10, 24], [-56, -32, 22.5], [-88, -46, 19.5]];
const FINGERS: Array<{ limb: Limb; root: [number, number]; bare: number; opens: number }> = [
  { limb: [[122, 34, 32], [116, -44, 27], [78, -104, 23], [22, -134, 20], [-24, -128, 17]], root: [122, 0], bare: 0.74, opens: 0.1 },
  { limb: [[98, 10, 38], [82, -66, 30], [34, -110, 26], [-34, -124, 22], [-84, -106, 19]], root: [98, -10], bare: 0.62, opens: 0.16 },
  { limb: [[66, 6, 40], [40, -58, 31], [-8, -84, 26], [-66, -84, 22.5], [-108, -62, 19]], root: [66, -4], bare: 0.6, opens: 0.24 },
];
const THUMB_ROOT = [44, 78] as const;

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

/** A limb's centre line, filled in smoothly. */
function along(limb: Limb, steps = 9): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  const at = (i: number) => limb[Math.min(limb.length - 1, Math.max(0, i))];
  for (let i = 0; i < limb.length - 1; i++) {
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const c = (n: 0 | 1 | 2) => {
        const [a, b, d, e] = [at(i - 1)[n], at(i)[n], at(i + 1)[n], at(i + 2)[n]];
        return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
      };
      out.push([c(0), c(1), c(2)]);
    }
  }
  out.push([...limb[limb.length - 1]] as [number, number, number]);
  return out;
}

/** The outline of a limb with rounded ends, optionally thinned and shifted, for shading it round. */
function outline(line: Array<[number, number, number]>, thin = 1, dx = 0, dy = 0): Path2D {
  const p = new Path2D();
  const n = line.length - 1;
  const way = (i: number) => Math.atan2(line[Math.min(n, i + 1)][1] - line[Math.max(0, i - 1)][1], line[Math.min(n, i + 1)][0] - line[Math.max(0, i - 1)][0]);
  for (let i = 0; i <= n; i++) {
    const [x, y, r] = line[i];
    const a = way(i) - Math.PI / 2;
    const k = r * thin;
    p.lineTo(x + dx * r + Math.cos(a) * k, y + dy * r + Math.sin(a) * k);
  }
  const [ex, ey, er] = line[n];
  p.arc(ex + dx * er, ey + dy * er, er * thin, way(n) - Math.PI / 2, way(n) + Math.PI / 2);
  for (let i = n; i >= 0; i--) {
    const [x, y, r] = line[i];
    const a = way(i) + Math.PI / 2;
    const k = r * thin;
    p.lineTo(x + dx * r + Math.cos(a) * k, y + dy * r + Math.sin(a) * k);
  }
  const [sx, sy, sr] = line[0];
  p.arc(sx + dx * sr, sy + dy * sr, sr * thin, way(0) + Math.PI / 2, way(0) + Math.PI * 1.5);
  p.closePath();
  return p;
}

/** Paints the soft shadow of a shape without the shape. */
export function castOnly(g: CanvasRenderingContext2D, shape: Path2D, color: string, blur: number): void {
  const far = 6000;
  g.save();
  g.shadowColor = color;
  g.shadowBlur = blur;
  g.shadowOffsetX = far;
  g.setTransform(new DOMMatrix([1, 0, 0, 1, -far, 0]).multiply(g.getTransform()));
  g.fill(shape);
  g.restore();
}

/** One painted piece and where its origin lies on it. */
interface Piece {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
}

class Pair {
  readonly side: Side;
  readonly fingers: Piece[];
  readonly palm: Piece;
  readonly ball: Piece;
  readonly arm: Piece;
  readonly thumb: Piece;
  readonly shadow: Piece;
  private readonly s: number;

  constructor(side: Side, s: number) {
    this.side = side;
    this.s = s;
    this.fingers = FINGERS.map((f, i) => this.piece([-140, -170, 170, 80], (g) => this.finger(g, f.limb, f.bare, i)));
    this.palm = this.piece([-40, -90, 190, 340], (g) => this.paintPalm(g));
    this.ball = this.piece([-40, -90, 190, 340], (g) => this.paintBall(g));
    this.arm = this.piece([-130, -40, 150, 1500], (g) => this.paintArm(g));
    this.thumb = this.piece([-130, -90, 120, 180], (g) => this.paintThumb(g));
    this.shadow = this.piece([-160, -120, 120, 150], (g) => {
      castOnly(g, outline(along(THUMB.slice(2))), 'rgb(38, 24, 10)', 16 * s);
    });
  }

  private piece([x0, y0, x1, y1]: [number, number, number, number], paint: (g: CanvasRenderingContext2D) => void): Piece {
    const { s, side } = this;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((x1 - x0) * s);
    canvas.height = Math.ceil((y1 - y0) * s);
    const g = canvas.getContext('2d')!;
    const left = side > 0 ? x0 : -x1;
    g.scale(s, s);
    g.translate(-left, -y0);
    g.scale(side, 1);
    paint(g);
    return { canvas, x: left, y: y0 };
  }

  /** Darkens a shape toward its edges and lights the side toward the sky. */
  private round(g: CanvasRenderingContext2D, line: Array<[number, number, number]>, dark: string, light: string, steps = 9): void {
    g.save();
    g.clip(outline(line));
    g.fillStyle = dark;
    g.fillRect(-400, -400, 900, 2200);
    g.fillStyle = light;
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 1);
      g.fill(outline(line, 1.02 - t, LIGHT.x * this.side * t * 0.42, LIGHT.y * t * 0.42));
    }
    g.restore();
  }

  /** Rubs a piece out gradually from one point to another, where it runs into the next. */
  private melt(g: CanvasRenderingContext2D, from: readonly [number, number], to: readonly [number, number]): void {
    const away = g.createLinearGradient(from[0], from[1], to[0], to[1]);
    away.addColorStop(0, 'rgba(0, 0, 0, 0)');
    away.addColorStop(1, 'rgba(0, 0, 0, 1)');
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = away;
    g.fillRect(-400, -400, 900, 900);
    g.restore();
  }

  private wool(g: CanvasRenderingContext2D, line: Array<[number, number, number]>, turn: number, contact = 12): void {
    const shape = outline(line);
    const wool = g.createPattern(knitTile(), 'repeat')!;
    wool.setTransform(new DOMMatrix().translate(this.side * 3, 0).rotate(turn + this.side * 2).scale(0.8));
    g.save();
    if (contact) {
      g.shadowColor = 'rgba(16, 12, 5, 0.6)';
      g.shadowBlur = contact * this.s;
      g.shadowOffsetX = 2 * this.s;
      g.shadowOffsetY = 4 * this.s;
    }
    g.fillStyle = WOOL;
    g.fill(shape);
    g.restore();
    g.fillStyle = wool;
    g.fill(shape);
    this.round(g, line, 'rgba(14, 14, 8, 0.5)', 'rgba(238, 234, 208, 0.062)');
  }

  private flesh(g: CanvasRenderingContext2D, line: Array<[number, number, number]>): void {
    g.fillStyle = SKIN;
    g.fill(outline(line));
    this.round(g, line, 'rgba(92, 46, 28, 0.62)', 'rgba(255, 216, 184, 0.088)');
  }

  /** The raw edge where the end of a glove finger was cut away, across the limb at a point on it. */
  private cut(g: CanvasRenderingContext2D, line: Array<[number, number, number]>, i: number, seed: number): void {
    const [x, y, r] = line[i];
    const a = Math.atan2(line[i + 1][1] - y, line[i + 1][0] - x);
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.lineCap = 'round';
    g.strokeStyle = WOOL_DARK;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-1, -r * 0.98);
    g.quadraticCurveTo(7, 0, -1, r * 0.98);
    g.stroke();
    g.strokeStyle = '#7d7f6f';
    g.lineWidth = 1.2;
    for (let j = 0; j < 10; j++) {
      const v = -0.92 + (j / 9) * 1.84;
      const px = 1 + (1 - v * v) * 3.5;
      g.beginPath();
      g.moveTo(px, v * r);
      g.quadraticCurveTo(px + 3, v * r + (rnd(j + seed) - 0.5) * 3, px + 3 + rnd(j * 3.3 + seed) * 7, v * r + (rnd(j * 1.7 + seed) - 0.5) * 8);
      g.stroke();
    }
    g.restore();
  }

  private finger(g: CanvasRenderingContext2D, limb: Limb, bare: number, i: number): void {
    const line = along(limb);
    const cut = Math.round(line.length * bare);
    this.flesh(g, line.slice(cut - 4));
    // The last joint, seen from its side.
    const [jx, jy, jr] = line[Math.min(line.length - 2, cut + 5)];
    g.strokeStyle = 'rgba(96, 48, 32, 0.4)';
    g.lineWidth = 1.6;
    for (const d of [-3, 2]) {
      g.beginPath();
      g.moveTo(jx + d, jy - jr * 0.9);
      g.quadraticCurveTo(jx + d + 3, jy - jr * 0.5, jx + d + 1, jy - jr * 0.15);
      g.stroke();
    }
    this.wool(g, line.slice(0, cut + 1), -58 + i * 6, 10);
    this.cut(g, line, cut, i * 11 + this.side);
    this.melt(g, limb[0].slice(0, 2).map((v, n) => v + (limb[1][n] - v) * 0.62) as [number, number], limb[0].slice(0, 2) as unknown as [number, number]);
  }

  private paintPalm(g: CanvasRenderingContext2D): void {
    this.wool(g, along(PALM), -8, 0);
    // Folds, where the hand closes on the sheet and at the heel.
    g.save();
    g.clip(outline(along(PALM)));
    g.lineCap = 'round';
    for (const [w, a, d] of [[5, 0.2, 'M 132 52 C 116 66 92 66 70 52'], [4, 0.24, 'M 146 92 C 130 104 118 106 104 102'], [3.5, 0.22, 'M 150 176 C 124 188 98 190 70 184'], [3, 0.18, 'M 154 200 C 126 212 98 214 64 206']] as const) {
      g.strokeStyle = `rgba(16, 16, 9, ${a})`;
      g.lineWidth = w;
      g.stroke(new Path2D(d));
      g.strokeStyle = `rgba(226, 222, 190, ${a * 0.35})`;
      g.lineWidth = w * 0.6;
      g.translate(LIGHT.x * -3 * this.side, 3.5);
      g.stroke(new Path2D(d));
      g.translate(LIGHT.x * 3 * this.side, -3.5);
    }
    g.restore();
    if (this.side < 0) this.darn(g, 129, 128);
  }

  /** The ball of the thumb, up to where the thumb itself takes over. */
  private paintBall(g: CanvasRenderingContext2D): void {
    this.wool(g, along(THENAR), -34, 12);
    this.melt(g, [86, 150], [106, 226]);
    this.melt(g, [16, 32], [0, 4]);
  }

  /** The left one has been mended, with what wool there was. */
  private darn(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.save();
    g.translate(x, y);
    g.rotate(0.12);
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      for (const across of [false, true]) {
        const o = -16 + i * 4;
        const l = 17 + rnd(i * 2.3 + (across ? 5 : 0)) * 6 - Math.abs(i - 4) * 1.2;
        g.strokeStyle = across ? 'rgba(146, 132, 98, 0.7)' : 'rgba(92, 82, 58, 0.75)';
        g.lineWidth = 2.1;
        g.setLineDash(across ? [5, 3] : []);
        g.beginPath();
        if (across) {
          g.moveTo(-l, o);
          g.lineTo(l, o + 1);
        } else {
          g.moveTo(o, -l);
          g.lineTo(o + 1, l);
        }
        g.stroke();
      }
    }
    g.restore();
  }

  private paintThumb(g: CanvasRenderingContext2D): void {
    const line = along(THUMB);
    const cut = 31;
    const skin = line.slice(cut - 6);
    this.flesh(g, skin);
    g.save();
    g.clip(outline(skin));
    const tip = g.createRadialGradient(-84, -48, 4, -82, -46, 30);
    tip.addColorStop(0, 'rgba(240, 178, 150, 0.4)');
    tip.addColorStop(0.8, 'rgba(188, 100, 78, 0.12)');
    tip.addColorStop(1, 'rgba(120, 60, 42, 0.2)');
    g.fillStyle = tip;
    g.fillRect(-120, -80, 70, 70);
    g.strokeStyle = 'rgba(104, 54, 36, 0.38)';
    g.lineWidth = 1.5;
    for (const d of [0, 4.5, 8]) {
      g.beginPath();
      g.moveTo(-50 - d, -48 - d * 0.4);
      g.quadraticCurveTo(-54 - d, -36 - d * 0.4, -57 - d, -21 - d * 0.3);
      g.stroke();
    }
    // Nail.
    g.translate(-90, -52);
    g.rotate(0.34);
    const nail = new Path2D('M -12 -8 C -16 -4 -16 5 -11 8 C -2 12 11 10 14 7 C 17 2 17 -5 13 -8 C 4 -12 -6 -11 -12 -8 Z');
    g.fillStyle = 'rgba(118, 62, 44, 0.42)';
    g.translate(0.8, 1.2);
    g.fill(nail);
    g.translate(-0.8, -1.2);
    const horn = g.createLinearGradient(-12 * this.side, -9, 12 * this.side, 9);
    horn.addColorStop(0, '#f0d4c2');
    horn.addColorStop(1, '#cf9d86');
    g.fillStyle = horn;
    g.fill(nail);
    g.strokeStyle = 'rgba(250, 238, 226, 0.75)';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(-13, -6);
    g.quadraticCurveTo(-16.5, 0, -11.5, 6.5);
    g.stroke();
    g.restore();

    this.wool(g, line.slice(0, cut + 1), -58, 0);
    this.cut(g, line, cut, 40 + this.side);
    // The root melts into the hand behind the paper, whichever way the thumb is lying.
    this.melt(g, [18, 30], [44, 76]);
  }

  /** The sleeve and the ribbed cuff over it, from the wrist down past the bottom of any window. */
  private paintArm(g: CanvasRenderingContext2D): void {
    const cloth: Array<[number, number, number]> = [[0, 98, 73], [0, 300, 82], [2, 700, 100], [4, 1420, 124]];
    const sleeve = along(cloth, 6);
    g.fillStyle = '#4c3e2a';
    g.fill(outline(sleeve));
    g.save();
    g.clip(outline(sleeve));
    // Canvas weave, and creases that ring the arm.
    for (let i = 0; i < 260; i++) {
      const y = 20 + rnd(i * 1.9) * 1460;
      const x = (rnd(i * 5.3) - 0.5) * 240;
      g.strokeStyle = i % 2 ? 'rgba(20, 14, 6, 0.12)' : 'rgba(190, 164, 120, 0.07)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 3, y + 26);
      g.stroke();
    }
    g.lineCap = 'round';
    for (let i = 0; i < 13; i++) {
      const y = 118 + i * 92 + rnd(i * 7.7) * 40;
      const from = i % 2 ? -110 : -20 + rnd(i) * 30;
      const to = from + 90 + rnd(i * 3.1) * 40;
      const crease = new Path2D(`M ${from} ${y} Q ${(from + to) / 2} ${y + 22 + rnd(i * 2.2) * 16} ${to} ${y - 8}`);
      g.strokeStyle = 'rgba(14, 10, 4, 0.34)';
      g.lineWidth = 9;
      g.stroke(crease);
      g.translate(0, -9);
      g.strokeStyle = 'rgba(178, 150, 104, 0.13)';
      g.lineWidth = 7;
      g.stroke(crease);
      g.translate(0, 9);
    }
    g.restore();
    this.round(g, sleeve, 'rgba(10, 7, 3, 0.66)', 'rgba(196, 164, 112, 0.05)');

    const rib: Array<[number, number, number]> = [[0, -4, 57], [0, 30, 61], [1, 74, 68]];
    const cuff = new Path2D('M -56 -22 C -30 -31 30 -31 56 -22 C 59 10 64 50 72 88 C 34 101 -34 101 -72 88 C -64 50 -59 10 -56 -22 Z');
    g.save();
    g.shadowColor = 'rgba(12, 8, 3, 0.6)';
    g.shadowBlur = 12 * this.s;
    g.shadowOffsetY = 5 * this.s;
    g.fillStyle = '#5d6050';
    g.fill(cuff);
    g.restore();
    g.save();
    g.clip(cuff);
    for (let i = -9; i <= 9; i++) {
      // Ribs crowd together as they go round the wrist.
      const x = Math.sin((i / 9) * 1.45) * 60;
      const wander = fbm(i + 20 + this.side * 3, 2) * 3;
      for (const [d, w, c] of [[2.4, 4.6, 'rgba(18, 18, 10, 0.5)'], [-1.8, 3.4, 'rgba(178, 180, 156, 0.24)']] as const) {
        g.strokeStyle = c;
        g.lineWidth = w * Math.max(0.45, Math.cos((i / 9) * 1.45));
        g.beginPath();
        g.moveTo(x + d, -34);
        g.quadraticCurveTo(x * 1.06 + d + wander, 30, x * 1.27 + d, 104);
        g.stroke();
      }
    }
    g.strokeStyle = 'rgba(16, 16, 8, 0.4)';
    g.lineWidth = 6;
    g.stroke(new Path2D('M -58 -24 C -30 -33 30 -33 58 -24'));
    g.fillStyle = 'rgba(14, 14, 8, 0.5)';
    g.fillRect(-100, -50, 200, 170);
    g.fillStyle = 'rgba(232, 228, 196, 0.06)';
    const band = along(rib);
    for (let i = 1; i < 9; i++) g.fill(outline(band, 1.25 - i * 0.12, LIGHT.x * this.side * i * 0.045, -0.02));
    g.restore();
  }
}

/** Both hands, knitted at a size that suits the screen and laid down as often as wanted. */
export class Hands {
  private pairs: [Pair, Pair] | null = null;
  private made = 0;

  /** Makes them ready for hands of `size` screen pixels to the unit. Costs something only when they were too small. */
  prepare(size: number): void {
    const s = Math.min(1.6, Math.max(HAND_SIZE, size));
    if (this.pairs && this.made >= s * 0.92) return;
    this.made = s;
    this.pairs = [new Pair(-1, s), new Pair(1, s)];
  }

  /** Fingers, palm, cuff and sleeve: all that the sheet lies over. */
  back(g: CanvasRenderingContext2D, pose: Pose, ratio: number): void {
    if (pose.gone || !this.pairs) return;
    const pair = this.pairs[pose.side < 0 ? 0 : 1];
    const k = pose.size * ratio;
    const base = this.stand(pose, ratio);
    this.lay(g, pair.palm, base, k, pose.side);
    FINGERS.forEach((f, i) => this.lay(g, pair.fingers[i], base, k, pose.side, f.root, pose.open * f.opens));
    this.lay(g, pair.ball, base, k, pose.side);
    this.lay(g, pair.arm, new DOMMatrix([1, 0, 0, 1, pose.wristX * ratio, pose.wristY * ratio]).rotate((pose.side * pose.arm * 180) / Math.PI), k, pose.side);
    if (pose.behind) this.thumb(g, pose, ratio);
  }

  /** The thumb's shadow, which the caller keeps to the paper. */
  shadow(g: CanvasRenderingContext2D, pose: Pose, ratio: number): void {
    if (pose.gone || pose.behind || !this.pairs) return;
    const pair = this.pairs[pose.side < 0 ? 0 : 1];
    const k = pose.size * ratio;
    const fall = 5 + pose.open * 24;
    const base = new DOMMatrix([1, 0, 0, 1, fall * 0.5 * k, fall * k]).multiply(this.stand(pose, ratio));
    g.globalAlpha = 0.62 - pose.open * 0.38;
    this.lay(g, pair.shadow, base, k, pose.side, THUMB_ROOT, -pose.open * 0.3);
    g.globalAlpha = 1;
  }

  /** The thumb, over the paper. */
  front(g: CanvasRenderingContext2D, pose: Pose, ratio: number): void {
    if (!pose.gone && !pose.behind) this.thumb(g, pose, ratio);
  }

  private thumb(g: CanvasRenderingContext2D, pose: Pose, ratio: number): void {
    if (this.pairs) this.lay(g, this.pairs[pose.side < 0 ? 0 : 1].thumb, this.stand(pose, ratio), pose.size * ratio, pose.side, THUMB_ROOT, -pose.open * 0.3);
  }

  private stand(pose: Pose, ratio: number): DOMMatrix {
    return new DOMMatrix([1, 0, 0, 1, pose.x * ratio, pose.y * ratio]).rotate((pose.side * pose.hand * 180) / Math.PI);
  }

  private lay(g: CanvasRenderingContext2D, piece: Piece, base: DOMMatrix, k: number, side: Side, root: readonly [number, number] = [0, 0], turn = 0): void {
    const m = turn ? base.translate(side * root[0] * k, root[1] * k).rotate((side * turn * 180) / Math.PI).translate(-side * root[0] * k, -root[1] * k) : base;
    g.setTransform(m);
    g.drawImage(piece.canvas, piece.x * k, piece.y * k, (piece.canvas.width / this.made) * k, (piece.canvas.height / this.made) * k);
  }
}

