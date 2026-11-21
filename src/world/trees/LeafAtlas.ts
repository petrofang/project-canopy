/**
 * Procedurally painted foliage textures, one per species. Leaves are painted in neutral
 * luminance so species and season colour can be applied as a tint on the GPU. The same
 * outline functions draw botanical specimens for the field journal.
 */

export type LeafKind = 'hemlock' | 'spruce' | 'fir' | 'birch' | 'redOak' | 'whiteOak' | 'beech' | 'chestnut' | 'elm' | 'maple';

type Pt = [number, number];

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const saw = (x: number) => x - Math.floor(x);

/**
 * Leaf blade outline in unit space: petiole at (0,0), tip at (0,1). Returns the polygon and a
 * list of vein end points (for drawing venation).
 */
export function leafOutline(kind: LeafKind): { poly: Pt[]; veins: Pt[][] } {
  const N = 90;
  const left: Pt[] = [];
  const right: Pt[] = [];
  const veins: Pt[][] = [];
  if (kind === 'maple') {
    // Palmate, five lobes with a few coarse teeth, opposite-veined from the petiole.
    const poly: Pt[] = [];
    const lobes = [-1.95, -1.05, 0, 1.05, 1.95];
    const lobeLen = [0.36, 0.52, 0.62, 0.52, 0.36];
    const steps = 240;
    for (let i = 0; i <= steps; i++) {
      const a = -2.55 + (i / steps) * 5.1;
      let r = 0.17;
      lobes.forEach((la, k) => {
        const d = Math.abs(a - la);
        const peak = Math.max(0, 1 - d / 0.42);
        r = Math.max(r, 0.17 + (lobeLen[k] - 0.17) * Math.pow(peak, 0.85));
      });
      // Sparse, coarse teeth.
      r *= 1 + 0.07 * Math.max(0, Math.sin(a * 11)) ** 3;
      poly.push([Math.sin(a) * r, 0.36 + Math.cos(a) * r]);
    }
    for (let k = 0; k < 5; k++) veins.push([[0, 0.36], [Math.sin(lobes[k]) * lobeLen[k] * 0.92, 0.36 + Math.cos(lobes[k]) * lobeLen[k] * 0.92]]);
    return { poly: [[0, 0.3], ...poly], veins };
  }

  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let w: number;
    let teeth = 0;
    let asym = 0;
    switch (kind) {
      case 'redOak': {
        // Obovate, 7–11 lobes cut halfway to the midrib, each ending in a bristle point.
        const env = 0.42 * Math.sin(Math.PI * Math.pow(t, 1.25));
        const lobe = 1 - Math.abs(saw(t * 4.5 + 0.25) - 0.5) * 2;
        w = env * (0.38 + 0.62 * Math.pow(lobe, 2.2)) + (lobe > 0.93 ? 0.03 : 0);
        break;
      }
      case 'whiteOak': {
        // Obovate with 7–9 rounded, finger-like lobes separated by deep rounded sinuses.
        const env = 0.42 * Math.sin(Math.PI * Math.pow(t, 1.2));
        const lobe = Math.abs(Math.sin(Math.PI * (t * 4 + 0.2)));
        w = env * (0.28 + 0.72 * Math.pow(lobe, 0.7));
        break;
      }
      case 'beech':
        w = 0.27 * Math.sin(Math.PI * Math.pow(t, 0.9));
        teeth = 0.06 * Math.pow(saw(t * 13), 2);
        break;
      case 'birch':
        w = 0.33 * Math.sin(Math.PI * Math.pow(t, 0.72)) * (1 - 0.25 * t);
        teeth = 0.05 * saw(t * 18) + 0.03 * saw(t * 36);
        break;
      case 'elm':
        w = 0.3 * Math.sin(Math.PI * Math.pow(t, 0.82));
        teeth = 0.05 * saw(t * 16) + 0.025 * saw(t * 32);
        asym = 0.07;
        break;
      case 'chestnut':
        w = 0.18 * Math.sin(Math.PI * Math.pow(t, 0.95));
        // Large, widely spaced, hooked (forward-curving) teeth.
        teeth = 0.22 * Math.pow(saw(t * 15), 3);
        break;
      default:
        w = 0.1 * Math.sin(Math.PI * t);
    }
    const base = Math.max(0, w * (1 + teeth));
    // Asymmetric base (elm): one side starts higher along the midrib.
    const lw = t < 0.2 ? base * Math.min(1, t / 0.2 + asym * 3) : base;
    const rw = t < 0.2 + asym ? base * Math.max(0, (t - asym) / 0.2) : base;
    left.push([-lw, t]);
    right.push([rw, t]);
  }
  // Pinnate veins: oaks run to the lobe tips, others parallel and straight (beech especially).
  const count = kind === 'redOak' ? 5 : kind === 'whiteOak' ? 4 : kind === 'chestnut' ? 15 : kind === 'beech' ? 12 : 9;
  for (let k = 1; k <= count; k++) {
    const t = kind === 'redOak' ? (k - 0.25) / 4.5 : kind === 'whiteOak' ? (k - 0.3) / 4 : k / (count + 1.2);
    if (t >= 0.97) continue;
    const tipT = Math.min(1, t + (kind === 'beech' || kind === 'chestnut' ? 0.06 : 0.1));
    const ti = Math.min(N, Math.round(tipT * N));
    veins.push([[0, t], [left[ti][0] * 0.95, left[ti][1]]]);
    veins.push([[0, t], [right[ti][0] * 0.95, right[ti][1]]]);
  }
  veins.push([[0, 0], [0, 0.97]]);
  return { poly: [...left, ...right.reverse()], veins };
}

interface Painter {
  g: CanvasRenderingContext2D;
  rand: () => number;
}

/** Paints one leaf blade at (x,y) pointing at angle `a` (radians, 0 = up), of length `len` px. */
function paintLeaf(p: Painter, kind: LeafKind, x: number, y: number, a: number, len: number, shade: number, specimen = false): void {
  const { g } = p;
  const { poly, veins } = leafOutline(kind);
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(len, -len);
  // Petiole; maple's blade sits higher in its unit outline, so its stalk is longer.
  g.strokeStyle = specimen ? '#5d6b3a' : `rgb(${shade * 150},${shade * 150},${shade * 140})`;
  g.lineWidth = 2 / len;
  g.beginPath();
  g.moveTo(0, -0.08);
  g.lineTo(0, kind === 'maple' ? 0.34 : 0.02);
  g.stroke();
  g.beginPath();
  poly.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  if (specimen) {
    const grad = g.createLinearGradient(-0.3, 0, 0.3, 1);
    grad.addColorStop(0, '#4f6e34');
    grad.addColorStop(1, '#6f8e44');
    g.fillStyle = grad;
  } else {
    // Neutral luminance: darker toward the base, lighter edges catch the light.
    const v = Math.round(255 * shade);
    const grad = g.createLinearGradient(0, 0, 0, 1);
    grad.addColorStop(0, `rgb(${v * 0.78},${v * 0.78},${v * 0.78})`);
    grad.addColorStop(1, `rgb(${v},${v},${v})`);
    g.fillStyle = grad;
  }
  g.fill();
  g.strokeStyle = specimen ? 'rgba(200,220,160,0.55)' : `rgba(255,255,255,${0.18 + 0.1 * p.rand()})`;
  g.lineWidth = (specimen ? 1.2 : 1.4) / len;
  for (const v of veins) {
    g.beginPath();
    g.moveTo(v[0][0], v[0][1]);
    g.lineTo(v[1][0], v[1][1]);
    g.stroke();
  }
  if (specimen) {
    g.strokeStyle = 'rgba(40,55,25,0.6)';
    g.lineWidth = 1 / len;
    g.beginPath();
    poly.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
    g.stroke();
  }
  g.restore();
}

function stroke(g: CanvasRenderingContext2D, pts: Pt[], width: number, style: string): void {
  g.strokeStyle = style;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

/** Flat, two-ranked needle spray (hemlock, fir), drawn from the bottom centre toward the top. */
function paintFlatSpray(p: Painter, size: number, needle: number, density: number, kind: 'hemlock' | 'fir'): void {
  const { g, rand } = p;
  const twig = (x0: number, y0: number, a: number, len: number, depth: number) => {
    const steps = Math.max(6, Math.round(len / (needle * 0.35)));
    let x = x0;
    let y = y0;
    const pts: Pt[] = [[x, y]];
    for (let i = 0; i < steps; i++) {
      const u = i / steps;
      const ang = a + Math.sin(u * 3 + depth) * 0.08;
      x += Math.sin(ang) * (len / steps);
      y -= Math.cos(ang) * (len / steps);
      pts.push([x, y]);
      // Needles in two flat ranks; hemlock's shorten toward the tip and vary in length.
      const nl = needle * (kind === 'hemlock' ? 0.7 + 0.5 * rand() : 1) * (1 - u * 0.45);
      for (const side of [-1, 1]) {
        if (rand() > density) continue;
        const na = ang + side * (kind === 'fir' ? 1.25 : 1.4) + (rand() - 0.5) * 0.25;
        const v = Math.round(255 * (0.72 + rand() * 0.28));
        stroke(g, [[x, y], [x + Math.sin(na) * nl, y - Math.cos(na) * nl]], needle * (kind === 'fir' ? 0.2 : 0.17), `rgb(${v},${v},${v})`);
      }
      if (depth < 2 && i > 1 && i < steps - 2 && rand() < 0.22) {
        const side = rand() < 0.5 ? -1 : 1;
        twig(x, y, ang + side * (0.75 + rand() * 0.3), len * (0.42 - u * 0.2), depth + 1);
      }
    }
    stroke(g, pts, Math.max(1.5, needle * 0.14 * (2 - depth * 0.6)), 'rgb(120,110,96)');
  };
  twig(size / 2, size * 0.98, 0, size * 0.92, 0);
}

/** Spruce bottlebrush: stiff four-sided needles radiating all around the twig. */
function paintBrush(p: Painter, size: number): void {
  const { g, rand } = p;
  const shoot = (x0: number, y0: number, a: number, len: number, depth: number) => {
    const steps = Math.round(len / 4);
    let x = x0;
    let y = y0;
    const pts: Pt[] = [[x, y]];
    for (let i = 0; i < steps; i++) {
      const u = i / steps;
      x += Math.sin(a) * (len / steps);
      y -= Math.cos(a) * (len / steps);
      pts.push([x, y]);
      for (let k = 0; k < 4; k++) {
        const na = a + (rand() - 0.5) * 3.2;
        const nl = size * 0.045 * (0.7 + rand() * 0.5) * (1 - u * 0.3);
        const v = Math.round(255 * (0.62 + rand() * 0.38));
        stroke(g, [[x, y], [x + Math.sin(na) * nl, y - Math.cos(na) * nl * 0.85]], 2.2, `rgb(${v},${v},${v})`);
      }
      if (depth < 1 && i > 2 && i < steps - 3 && rand() < 0.12) shoot(x, y, a + (rand() < 0.5 ? -0.7 : 0.7), len * 0.45, depth + 1);
    }
    stroke(g, pts, 2.5, 'rgb(130,104,86)');
  };
  shoot(size / 2, size * 0.98, 0, size * 0.9, 0);
  shoot(size / 2, size * 0.75, -0.55, size * 0.5, 1);
  shoot(size / 2, size * 0.62, 0.6, size * 0.45, 1);
}

/** Broadleaf shoot: a forking twig bearing alternate (or opposite, maple) leaves. */
function paintBroadleafShoot(p: Painter, size: number, kind: LeafKind): void {
  const { g, rand } = p;
  const leafLen: Record<string, number> = { redOak: 0.36, whiteOak: 0.35, beech: 0.28, birch: 0.26, elm: 0.27, chestnut: 0.4, maple: 0.34 };
  const L = size * (leafLen[kind] ?? 0.28);
  const opposite = kind === 'maple';
  const twig = (x0: number, y0: number, a: number, len: number, depth: number) => {
    const steps = 6;
    let x = x0;
    let y = y0;
    const pts: Pt[] = [[x, y]];
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const ang = a + (rand() - 0.5) * 0.25;
      x += Math.sin(ang) * (len / steps);
      y -= Math.cos(ang) * (len / steps);
      pts.push([x, y]);
      if (i < 2 && depth === 0) continue;
      const sides = opposite ? [-1, 1] : [i % 2 ? -1 : 1];
      for (const side of sides) {
        const la = ang + side * (0.75 + rand() * 0.45);
        paintLeaf(p, kind, x, y, la, L * (0.75 + 0.35 * u) * (0.85 + rand() * 0.25) * (depth ? 0.85 : 1), 0.7 + rand() * 0.3);
      }
      if (depth < 1 && (i === 1 || i === 2 || i === 4)) twig(x, y, ang + (i === 2 ? 0.8 : -0.8), len * (i === 1 ? 0.7 : 0.55), depth + 1);
    }
    // Terminal leaf (oaks cluster theirs at the twig tip).
    paintLeaf(p, kind, x, y, a + (rand() - 0.5) * 0.4, L * 1.05, 0.85 + rand() * 0.15);
    stroke(g, pts, 3 - depth, 'rgb(118,104,92)');
  };
  twig(size / 2, size * 0.98, 0, size * 0.5, 0);
}

const cache = new Map<LeafKind, HTMLCanvasElement>();

/** 512² RGBA foliage card for a species (cached). */
export function foliageCanvas(kind: LeafKind): HTMLCanvasElement {
  const hit = cache.get(kind);
  if (hit) return hit;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const p: Painter = { g, rand: mulberry(kind.length * 7919 + kind.charCodeAt(0)) };
  if (kind === 'spruce') paintBrush(p, size);
  else if (kind === 'hemlock') paintFlatSpray(p, size, size * 0.055, 0.95, 'hemlock');
  else if (kind === 'fir') paintFlatSpray(p, size, size * 0.075, 0.97, 'fir');
  else paintBroadleafShoot(p, size, kind);
  cache.set(kind, c);
  return c;
}

/** Botanical specimen drawing for the journal: one natural-coloured leaf or needle sprig. */
export function drawSpecimen(g: CanvasRenderingContext2D, kind: LeafKind, w: number, h: number): void {
  const p: Painter = { g, rand: mulberry(17) };
  g.clearRect(0, 0, w, h);
  if (kind === 'spruce' || kind === 'hemlock' || kind === 'fir') {
    const card = foliageCanvas(kind);
    // Colour the neutral card with a natural needle green.
    const tmp = document.createElement('canvas');
    tmp.width = tmp.height = card.width;
    const t = tmp.getContext('2d')!;
    t.drawImage(card, 0, 0);
    t.globalCompositeOperation = 'multiply';
    t.fillStyle = kind === 'spruce' ? '#4c6a3e' : '#46683a';
    t.fillRect(0, 0, tmp.width, tmp.height);
    t.globalCompositeOperation = 'destination-in';
    t.drawImage(card, 0, 0);
    const s = Math.min(w, h) * 0.95;
    g.drawImage(tmp, (w - s) / 2, (h - s) / 2, s, s);
    return;
  }
  const len = h * (kind === 'maple' ? 0.95 : 0.82);
  paintLeaf(p, kind, w / 2, h * (kind === 'maple' ? 0.78 : 0.9), 0, len, 1, true);
}
