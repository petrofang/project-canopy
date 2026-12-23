/**
 * A pencil sketch that holds only what was seen: a rough grey shape, with detail and colour filled in where a mark
 * was made out. And, for an animal only heard, its voice drawn as pencil strokes: pitch upward, time to the right.
 */
import { canonPart } from '../../nature/Identify';
import type { CallSpec, FaunaRecord } from '../../nature/types';
import { bodyPlanOf, drawSketch } from './Sketches';
import { SHEET_H, SHEET_W, seedOf } from './sketch/pen';

/** x, y, half-width, half-height on the 400 x 300 sheet. */
type Patch = [number, number, number, number];
type Body = Record<string, Patch | Patch[]>;

/** Where each part lies in each kind of drawing. All of them face left. */
const BODIES: Record<string, Body> = {
  songbird: {
    head: [122, 90, 52, 42], bill: [78, 95, 34, 20], eye: [110, 87, 17, 15], crown: [122, 68, 42, 22], face: [114, 96, 32, 24], ears: [122, 66, 36, 26], throat: [102, 122, 28, 28], neck: [154, 88, 34, 34],
    breast: [128, 150, 46, 44], belly: [176, 196, 66, 32], side: [186, 180, 66, 28], back: [196, 116, 84, 46], wing: [210, 154, 82, 42], tail: [308, 220, 74, 56], rump: [262, 178, 42, 36], legs: [196, 236, 46, 30], coat: [196, 150, 150, 90],
  },
  owl: {
    head: [203, 66, 80, 56], bill: [201, 90, 20, 22], eye: [203, 76, 60, 32], crown: [203, 40, 66, 26], ears: [203, 34, 74, 30], face: [203, 78, 64, 40], throat: [203, 124, 50, 22], neck: [203, 124, 62, 24],
    breast: [203, 150, 62, 56], belly: [203, 206, 58, 56], wing: [[146, 196, 34, 76], [262, 196, 34, 76]], back: [[146, 186, 34, 76], [262, 186, 34, 76]], tail: [207, 276, 34, 30], legs: [203, 256, 44, 20], coat: [203, 160, 100, 140],
  },
  woodpecker: {
    head: [156, 68, 52, 46], bill: [116, 82, 36, 16], eye: [152, 74, 20, 16], crown: [168, 48, 46, 34], face: [150, 80, 36, 28], throat: [148, 106, 30, 26], neck: [158, 104, 32, 34],
    breast: [166, 130, 28, 34], belly: [174, 164, 28, 62], side: [186, 170, 22, 60], wing: [200, 160, 40, 82], back: [206, 146, 40, 78], tail: [158, 246, 44, 48], legs: [152, 164, 24, 40], coat: [184, 150, 70, 140],
  },
  heron: {
    head: [162, 44, 56, 26], bill: [104, 50, 56, 18], eye: [152, 44, 18, 14], crown: [168, 38, 50, 20], neck: [172, 108, 42, 74], throat: [168, 74, 30, 30], breast: [186, 160, 40, 36],
    back: [244, 148, 88, 54], wing: [250, 156, 88, 50], tail: [308, 196, 40, 34], legs: [228, 246, 48, 60], belly: [230, 186, 60, 24], coat: [230, 150, 120, 110],
  },
  duck: {
    head: [142, 108, 58, 50], bill: [82, 118, 34, 24], eye: [115, 103, 17, 15], crown: [150, 88, 52, 32], face: [122, 118, 34, 30], throat: [132, 146, 34, 34], neck: [146, 142, 40, 34], breast: [150, 180, 42, 42],
    back: [240, 146, 90, 28], wing: [244, 160, 88, 34], side: [230, 186, 86, 26], belly: [220, 198, 90, 20], tail: [330, 180, 46, 26], coat: [220, 160, 150, 70],
  },
  gamebird: {
    head: [118, 74, 48, 50], bill: [80, 108, 58, 48], eye: [115, 84, 19, 16], crown: [126, 62, 38, 28], face: [120, 88, 32, 28], throat: [118, 112, 28, 26], neck: [128, 116, 38, 38], breast: [138, 164, 48, 48],
    belly: [186, 192, 76, 34], side: [190, 182, 70, 26], back: [204, 132, 82, 40], wing: [216, 160, 74, 40], tail: [318, 158, 66, 72], rump: [268, 160, 34, 36], legs: [200, 246, 48, 40], coat: [196, 150, 140, 96],
  },
  hawk: {
    head: [175, 56, 56, 44], bill: [146, 66, 24, 22], eye: [172, 60, 18, 16], crown: [180, 38, 44, 22], face: [164, 62, 34, 28], throat: [172, 88, 28, 20], breast: [184, 136, 48, 58], belly: [188, 186, 44, 42],
    wing: [236, 160, 44, 80], back: [234, 146, 44, 76], tail: [256, 258, 46, 46], legs: [193, 240, 36, 28], coat: [206, 150, 90, 130],
  },
  deer: {
    head: [90, 68, 56, 42], face: [82, 74, 46, 34], eye: [104, 64, 18, 16], ears: [134, 44, 30, 26], antlers: [106, 20, 52, 42], throat: [112, 108, 40, 46], neck: [130, 110, 42, 48], tail: [310, 138, 34, 40],
    legs: [228, 232, 126, 60], back: [228, 122, 110, 32], belly: [228, 184, 80, 22], coat: [216, 146, 146, 74],
  },
  moose: {
    head: [84, 104, 58, 46], face: [74, 112, 48, 36], antlers: [130, 34, 76, 48], ears: [140, 72, 32, 22], throat: [118, 142, 32, 36], legs: [234, 220, 116, 76], back: [182, 88, 82, 36], thorax: [172, 90, 60, 36], tail: [316, 130, 22, 30], coat: [220, 130, 136, 72],
  },
  bear: { head: [92, 124, 60, 54], face: [68, 134, 42, 32], ears: [110, 84, 48, 26], back: [218, 94, 132, 36], legs: [222, 232, 132, 54], coat: [204, 156, 166, 100] },
  beaver: { head: [116, 142, 60, 56], face: [96, 164, 44, 34], ears: [146, 120, 24, 22], tail: [326, 240, 74, 36], back: [230, 156, 96, 70], legs: [180, 236, 70, 28], coat: [204, 176, 130, 84] },
  weasel: { head: [104, 132, 60, 44], face: [82, 138, 42, 34], ears: [112, 110, 26, 24], throat: [118, 166, 52, 32], tail: [326, 212, 74, 56], legs: [188, 230, 94, 38], back: [210, 136, 90, 32], belly: [200, 190, 70, 20], coat: [206, 164, 118, 70] },
  hare: { head: [112, 140, 54, 48], face: [100, 142, 42, 38], ears: [142, 84, 44, 66], legs: [224, 246, 96, 30], tail: [318, 218, 28, 26], back: [226, 150, 100, 40], belly: [160, 216, 54, 26], coat: [212, 186, 126, 76] },
  fox: { head: [92, 118, 56, 50], face: [84, 122, 48, 38], ears: [126, 82, 44, 36], throat: [122, 146, 40, 34], legs: [214, 230, 118, 56], tail: [318, 200, 78, 62], back: [216, 142, 96, 30], coat: [208, 162, 126, 62] },
  cat: { head: [112, 118, 62, 62], face: [114, 132, 56, 46], ears: [112, 66, 64, 42], throat: [118, 164, 44, 26], tail: [310, 138, 44, 42], legs: [212, 232, 116, 56], back: [222, 130, 94, 32], coat: [216, 160, 120, 74] },
  porcupine: { head: [92, 186, 50, 46], face: [84, 192, 42, 36], back: [226, 162, 146, 86], tail: [334, 236, 60, 44], legs: [186, 244, 90, 26], coat: [210, 176, 170, 100] },
  rodent: {
    head: [132, 114, 50, 48], face: [128, 116, 46, 36], eye: [138, 110, 22, 20], ears: [146, 84, 26, 26], belly: [168, 206, 36, 62], side: [226, 180, 44, 70], back: [214, 156, 66, 66], rump: [258, 228, 44, 44],
    tail: [308, 150, 60, 112], legs: [206, 254, 70, 24], coat: [228, 186, 92, 104],
  },
  bat: { head: [200, 96, 32, 32], face: [200, 100, 24, 24], ears: [200, 76, 36, 30], coat: [200, 150, 40, 72], wing: [200, 130, 196, 96] },
  frog: {
    head: [104, 136, 56, 42], face: [100, 144, 56, 32], eye: [112, 120, 24, 22], ears: [132, 154, 24, 22], throat: [106, 178, 48, 26], back: [188, 146, 92, 40], side: [180, 176, 90, 28], belly: [150, 200, 70, 26], legs: [196, 226, 124, 42], coat: [186, 166, 134, 74],
  },
  salamander: { head: [104, 106, 40, 36], face: [98, 104, 34, 32], back: [208, 142, 160, 56], side: [208, 150, 150, 50], belly: [200, 160, 130, 36], tail: [320, 140, 66, 44], legs: [190, 150, 130, 90], coat: [208, 142, 176, 90] },
  turtle: { head: [90, 140, 42, 38], face: [84, 142, 36, 32], neck: [128, 160, 34, 36], back: [230, 156, 116, 66], belly: [220, 206, 96, 18], legs: [190, 218, 140, 46], tail: [326, 210, 40, 28], coat: [200, 180, 160, 70] },
  snake: { head: [78, 100, 40, 34], face: [72, 98, 34, 28], back: [230, 170, 170, 116], side: [230, 170, 170, 116], belly: [84, 112, 44, 26], coat: [220, 160, 190, 130] },
  fish: { head: [66, 150, 50, 46], face: [54, 152, 38, 34], eye: [76, 144, 20, 18], back: [204, 116, 146, 34], side: [204, 152, 160, 26], belly: [190, 180, 130, 26], fins: [[220, 196, 130, 34], [130, 186, 60, 40]], tail: [340, 150, 50, 48], coat: [200, 150, 180, 70] },
  butterfly: {
    head: [200, 76, 30, 34], wing: [200, 124, 172, 104], 'wing edge': [[60, 96, 52, 70], [340, 96, 52, 70], [200, 236, 150, 36]], 'wing spots': [[92, 116, 62, 76], [308, 116, 62, 76]],
    hindwing: [[142, 200, 66, 70], [258, 200, 66, 70]], underwing: [[142, 190, 74, 60], [258, 190, 74, 60]], coat: [200, 130, 28, 72], thorax: [200, 110, 26, 30], abdomen: [200, 160, 22, 44],
  },
  dragonfly: { head: [200, 72, 34, 28], face: [200, 72, 34, 26], eye: [200, 72, 38, 26], thorax: [200, 110, 34, 34], wing: [200, 110, 196, 60], abdomen: [200, 214, 34, 92], coat: [200, 170, 170, 120] },
  beetle: { head: [200, 74, 48, 38], face: [200, 58, 40, 32], thorax: [200, 90, 44, 30], wing: [200, 178, 56, 80], 'wing spots': [200, 190, 52, 64], legs: [200, 150, 150, 120], abdomen: [200, 190, 50, 70], light: [200, 246, 50, 42], coat: [200, 150, 70, 116] },
  bee: { head: [128, 154, 34, 34], thorax: [176, 134, 48, 46], abdomen: [262, 152, 74, 62], tail: [302, 178, 34, 34], wing: [250, 78, 80, 44], legs: [170, 206, 90, 44], coat: [172, 134, 54, 50] },
  strider: { legs: [200, 150, 190, 120], coat: [200, 150, 30, 90], back: [200, 150, 30, 90] },
  shrimp: { coat: [200, 160, 180, 70], back: [210, 180, 160, 34], legs: [200, 140, 120, 44], tail: [330, 160, 40, 34] },
  spider: { abdomen: [200, 114, 50, 48], thorax: [200, 174, 28, 28], legs: [200, 150, 126, 126], coat: [200, 140, 60, 70] },
  mayfly: { wing: [188, 86, 60, 90], tail: [326, 104, 66, 72], legs: [150, 212, 66, 50], head: [114, 168, 34, 34], coat: [200, 176, 110, 34] },
};
const ANYWHERE: Patch = [200, 150, 176, 124];
/** Parts that fall back on a larger one where a drawing does not set them apart. */
const WITHIN: Record<string, string> = { bill: 'head', eye: 'head', crown: 'head', face: 'head', ears: 'head', throat: 'neck', neck: 'head', breast: 'belly', rump: 'back', side: 'back', belly: 'coat', back: 'coat', thorax: 'coat', abdomen: 'coat', hindwing: 'wing', underwing: 'wing', 'wing edge': 'wing', 'wing spots': 'wing', fins: 'coat' };

function patches(body: Body, part: string): Patch[] {
  for (let p: string | undefined = part; p; p = WITHIN[p]) {
    const at = body[p];
    if (at) return typeof at[0] === 'number' ? [at as Patch] : (at as Patch[]);
  }
  return part in WITHIN || part === 'coat' || part === 'legs' || part === 'tail' || part === 'wing' ? [ANYWHERE] : [];
}

let full: HTMLCanvasElement | null = null;
let mask: HTMLCanvasElement | null = null;
const sheet = (c: HTMLCanvasElement | null, w: number, h: number): HTMLCanvasElement => {
  c ??= document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** Sets a canvas up for its size on the page and returns its context, in page pixels. */
export function prepare(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number; dpr: number } | null {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d')!;
  g.scale(dpr, dpr);
  return { g, w, h, dpr };
}

/** Draws what the notes amount to. `parts` are the body parts whose marks were seen. */
export function drawPartial(canvas: HTMLCanvasElement, record: FaunaRecord, parts: readonly string[]): void {
  const at = prepare(canvas);
  if (!at) return;
  const { g, w, h, dpr } = at;
  g.globalAlpha = 0.95;
  drawSketch(g, record, w, h, { silhouette: true });
  g.globalAlpha = 1;
  const body = BODIES[bodyPlanOf(record)] ?? {};
  const seen = [...new Set(parts.map(canonPart))].flatMap((p) => patches(body, p));
  if (!seen.length) return;

  mask = sheet(mask, canvas.width, canvas.height);
  const m = mask.getContext('2d')!;
  const scale = Math.min(w / (SHEET_W + 28), h / (SHEET_H + 28)) * dpr;
  m.translate((canvas.width - SHEET_W * scale) / 2, (canvas.height - SHEET_H * scale) / 2);
  m.scale(scale, scale);
  for (const [x, y, rx, ry] of seen) {
    m.save();
    m.translate(x, y);
    m.scale(rx, ry);
    const fade = m.createRadialGradient(0, 0, 0.55, 0, 0, 1.12);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = fade;
    m.fillRect(-1.2, -1.2, 2.4, 2.4);
    m.restore();
  }
  full = sheet(full, canvas.width, canvas.height);
  const f = full.getContext('2d')!;
  f.save();
  f.scale(dpr, dpr);
  drawSketch(f, record, w, h);
  f.restore();
  f.globalCompositeOperation = 'destination-in';
  f.drawImage(mask, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(full, 0, 0);
}

/** A voice in pencil, as birders draw them. */
export function drawVoice(canvas: HTMLCanvasElement, call: CallSpec, seed: string, lowest = call.lowHz): void {
  const at = prepare(canvas);
  if (!at) return;
  const { g, w, h } = at;
  let roll = seedOf(seed) || 1;
  const rnd = () => ((roll = (roll * 48271) % 2147483647) / 2147483647) - 0.5;
  // Pitch on the scale the ear hears it. Voices laid side by side share one scale, set by the lowest of them.
  const floor = lowest < 700 ? 60 : 700;
  const y = (hz: number) => h * (0.86 - (0.72 * Math.log2(Math.max(floor, Math.min(9000, hz)) / floor)) / Math.log2(9000 / floor));
  g.strokeStyle = 'rgba(70, 62, 50, 0.22)';
  g.lineWidth = 0.8;
  g.setLineDash([2, 4]);
  for (const hz of [250, 1000, 2000, 4000].filter((v) => v > floor)) {
    g.beginPath();
    g.moveTo(w * 0.07, y(hz));
    g.lineTo(w * 0.95, y(hz));
    g.stroke();
  }
  g.setLineDash([]);
  const n = Math.max(1, Math.min(call.notes, 26));
  const each = call.noteMs + call.gapMs;
  const span = Math.max(900, each * n);
  const x = (ms: number) => w * (0.09 + (0.84 * ms) / span);
  const lo = y(call.lowHz);
  const hi = y(call.highHz);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = x(i * each);
    const b = Math.max(a + 2, x(i * each + call.noteMs));
    const wob = () => rnd() * 1.6;
    const line = (pts: Array<[number, number]>, width = 1.7, alpha = 0.8) => {
      g.strokeStyle = `rgba(52, 46, 38, ${alpha})`;
      g.lineWidth = width;
      g.beginPath();
      pts.forEach(([px, py], k) => (k ? g.lineTo(px + wob() * 0.4, py + wob()) : g.moveTo(px, py + wob())));
      g.stroke();
    };
    const curve = (f: (t: number) => number, width?: number) => line(Array.from({ length: 13 }, (_, k): [number, number] => [a + ((b - a) * k) / 12, f(k / 12)]), width);
    const step = lo + (hi - lo) * (n > 1 ? i / (n - 1) : 0.5);
    switch (call.pattern) {
      case 'whistle': curve(() => step, 2.2); break;
      case 'peep': curve((t) => lo + (hi - lo) * t, 2.2); break;
      case 'hoot': curve((t) => lo + (hi - lo) * Math.sin(t * Math.PI), 3); break;
      case 'howl': curve((t) => lo + (hi - lo) * Math.sin(t * Math.PI) ** 0.7, 2.4); break;
      case 'flute': curve((t) => (lo + hi) / 2 + ((lo - hi) / 2) * Math.sin(t * 9 + i) * (0.4 + t * 0.6), 1.7); break;
      case 'trill': curve((t) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin(t * Math.PI * 6)), 1.2); break;
      default:
        // Buzzes, rattles, croaks and drums have no clear pitch: a smear of strokes from low to high.
        for (let px = a; px <= b; px += call.pattern === 'drum' ? 4 : 2.6) line([[px, lo], [px + 0.8, hi]], call.pattern === 'drum' ? 2.4 : 1.1, 0.62);
    }
  }
}
