/** What is printed or painted on the tools: scales and numbers, drawn on a canvas. Used by the pictures and by the tools in the hand. */
import type { PrintName } from './Kit';

type Pen = CanvasRenderingContext2D;

export interface Print {
  w: number;
  h: number;
  draw(g: Pen, w: number, h: number): void;
}

const FACE = '"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", Arial, sans-serif';
const INK = '#1d1a15';
const RED = '#a5281a';

function ground(g: Pen, w: number, h: number, color: string, age: string): void {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const [x, y, r] = [((i * 0.618) % 1) * w, ((i * 0.381 + 0.13) % 1) * h, (0.12 + 0.3 * ((i * 0.77) % 1)) * h];
    const blot = g.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, age);
    blot.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

const bar = (g: Pen, x: number, y: number, w: number, h: number, color = INK) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};

function word(g: Pen, s: string, x: number, y: number, size: number, color = INK, room?: number): void {
  g.font = `700 ${size}px ${FACE}`;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Narrow faces are not everywhere; a wide one is squeezed into the room there is.
  g.fillText(s, x, y, room);
}

/** The prints a tool in the hand may wear. The map and the notebook's cover belong to the pictures alone. */
export const PRINTS: Partial<Record<PrintName, Print>> = {
  // Seventeen centimetres long: a chequered bar to be read in a photograph, then centimetres and, on the far edge, inches.
  card: {
    w: 1088, h: 372,
    draw(g, w, h) {
      ground(g, w, h, '#f1e8cf', 'rgba(150,112,58,0.16)');
      const cm = w / 17;
      for (let i = 0; i < 17; i++) {
        bar(g, i * cm, h - 44, cm, 44, i % 2 ? '#f7f1de' : INK);
        for (let m = 0; m < 10; m++) bar(g, i * cm + (m * cm) / 10 - 1.4, h - 44 - (m ? (m === 5 ? 52 : 34) : 78), m ? 3 : 5, m ? (m === 5 ? 52 : 34) : 78);
        if (i) word(g, String(i), i * cm, h - 150, 62, INK, cm * 0.78);
      }
      bar(g, 0, h - 47, w, 4);
      const inch = cm * 2.54;
      for (let i = 0; i * inch < w * 4; i++) {
        const x = (i * inch) / 4;
        if (x > w) break;
        bar(g, x - 2, 0, i % 4 ? 3 : 5, i % 4 ? (i % 2 ? 26 : 40) : 62, RED);
        if (i && i % 4 === 0) word(g, String(i / 4), x, 92, 50, RED);
      }
      g.strokeStyle = 'rgba(70,50,28,0.6)';
      g.lineWidth = 5;
      g.strokeRect(2, 2, w - 4, h - 4);
    },
  },
  // The tape reads across a trunk, not round it: each printed centimetre is a little over three long.
  tape: {
    w: 1024, h: 172,
    draw(g, w, h) {
      ground(g, w, h, '#f0dc9a', 'rgba(140,96,30,0.18)');
      const step = w / 6;
      for (let i = 0; i <= 6; i++) {
        for (let m = 0; m < 5; m++) bar(g, i * step + (m * step) / 5 - 3, 0, m ? 6 : 10, m ? 48 : 84);
        for (let m = 0; m < 5; m++) bar(g, i * step + (m * step) / 5 - 3, h - (m ? 26 : 40), 6, m ? 26 : 40);
        word(g, String(30 - i * 5), i * step + step * 0.5, h * 0.62, 88, i % 2 ? INK : RED, step * 0.56);
      }
      bar(g, 0, 0, w, 6);
      bar(g, 0, h - 6, w, 6);
    },
  },
  // Degrees above and below the level, a few short of level.
  dial: {
    w: 512, h: 512,
    draw(g, w, h) {
      ground(g, w, h, '#f4efdd', 'rgba(150,120,60,0.1)');
      g.save();
      g.translate(w / 2, h / 2);
      g.rotate(-0.2);
      for (let d = -90; d <= 90; d += 5) {
        for (const s of [0, Math.PI]) {
          g.save();
          g.rotate((d * Math.PI) / 180 + s);
          const long = d % 30 === 0;
          bar(g, w * 0.36, long ? -5 : -3, w * 0.13, long ? 10 : 6, d === 0 ? RED : INK);
          if (long && Math.abs(d) < 90) {
            g.translate(w * 0.285, 0);
            g.rotate(-(d * Math.PI) / 180 - s);
            word(g, String(Math.abs(d)), 0, 0, 62, d === 0 ? RED : INK);
          }
          g.restore();
        }
      }
      bar(g, -w * 0.17, -5, w * 0.34, 10, RED);
      g.beginPath();
      g.arc(0, 0, 22, 0, 7);
      g.fillStyle = '#8b6a34';
      g.fill();
      g.restore();
    },
  },
  scale: {
    w: 128, h: 944,
    draw(g, w, h) {
      ground(g, w, h, '#f8f4e6', 'rgba(150,120,60,0.1)');
      for (let i = 0; i <= 30; i++) {
        const y = h * (0.94 - i * 0.03);
        const n = i % 5 === 0 ? 46 : 26;
        bar(g, 0, y - 3, n, 6);
        bar(g, w - n, y - 3, n, 6);
      }
    },
  },
  depth: {
    w: 128, h: 2048,
    draw(g, w, h) {
      ground(g, w, h, '#efe9d6', 'rgba(110,84,50,0.2)');
      for (let i = 0; i <= 32; i++) {
        const y = (i / 32) * h;
        const ten = i % 10 === 0;
        bar(g, 0, y - (ten ? 9 : 4), ten ? w : i % 5 ? w * 0.36 : w * 0.6, ten ? 18 : 8, ten ? RED : INK);
        if (ten && i) {
          g.save();
          g.translate(w * 0.55, y - 86);
          g.rotate(-Math.PI / 2);
          word(g, String(i), 0, 0, 112);
          g.restore();
        }
      }
    },
  },
};
