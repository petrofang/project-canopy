/**
 * Painted foliage. Each species gets a sheet of leafy sprays drawn at true scale: a card a metre
 * wide holds a branchlet with dozens of hand-sized leaves in that species' arrangement, not one
 * leaf blown up to fit.
 *
 * The sheets hold data rather than colour, so the GPU can tint by species and season:
 *   R leaf brightness (0.5 = average) · G twig coverage · B a random value per leaf · A leaf coverage.
 * Leaves can therefore turn and fall one at a time, leaving the bare twigs behind.
 */
import { leafOutline, type LeafKind } from './LeafShapes';

export { leafOutline, type LeafKind };

/** Cells side by side on each sheet, so neighbouring sprays differ. */
export const SPRAY_CELLS = 2;
const CELL = 512;
/** Alpha at which leaf materials cut out; mip levels keep the same share of pixels above it. */
export const LEAF_ALPHA_TEST = 0.42;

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

/** How a broadleaf species hangs its leaves. Lengths in metres. */
interface Habit {
  /** Blade length and petiole length. */
  blade: number;
  petiole: number;
  arrangement: 'opposite' | 'alternate' | 'cluster';
  /** Distance between leaves along a twig. */
  internode: number;
  /** Side twigs along the main twig, their angle (rad) and length relative to it. */
  twigs: number;
  twigAngle: number;
  twigLength: number;
  /** Angle of leaves to the twig (rad). */
  leafAngle: number;
  /** Zigzag of the twig between leaves (rad). */
  zigzag: number;
}

const HABITS: Partial<Record<LeafKind, Habit>> = {
  maple: { blade: 0.115, petiole: 0.06, arrangement: 'opposite', internode: 0.075, twigs: 12, twigAngle: 0.85, twigLength: 0.6, leafAngle: 0.95, zigzag: 0.05 },
  silverMaple: { blade: 0.13, petiole: 0.07, arrangement: 'opposite', internode: 0.08, twigs: 12, twigAngle: 0.8, twigLength: 0.6, leafAngle: 0.9, zigzag: 0.05 },
  beech: { blade: 0.105, petiole: 0.008, arrangement: 'alternate', internode: 0.04, twigs: 18, twigAngle: 0.9, twigLength: 0.62, leafAngle: 0.8, zigzag: 0.16 },
  elm: { blade: 0.105, petiole: 0.008, arrangement: 'alternate', internode: 0.046, twigs: 14, twigAngle: 0.85, twigLength: 0.62, leafAngle: 0.75, zigzag: 0.14 },
  birch: { blade: 0.075, petiole: 0.025, arrangement: 'alternate', internode: 0.034, twigs: 15, twigAngle: 0.72, twigLength: 0.62, leafAngle: 0.95, zigzag: 0.1 },
  yellowBirch: { blade: 0.1, petiole: 0.018, arrangement: 'alternate', internode: 0.04, twigs: 17, twigAngle: 0.8, twigLength: 0.62, leafAngle: 0.9, zigzag: 0.1 },
  alder: { blade: 0.088, petiole: 0.016, arrangement: 'alternate', internode: 0.044, twigs: 11, twigAngle: 0.8, twigLength: 0.62, leafAngle: 0.95, zigzag: 0.1 },
  redOak: { blade: 0.17, petiole: 0.035, arrangement: 'cluster', internode: 0.06, twigs: 10, twigAngle: 0.85, twigLength: 0.58, leafAngle: 0.95, zigzag: 0.08 },
  whiteOak: { blade: 0.155, petiole: 0.015, arrangement: 'cluster', internode: 0.055, twigs: 11, twigAngle: 0.88, twigLength: 0.58, leafAngle: 0.95, zigzag: 0.12 },
  chestnut: { blade: 0.2, petiole: 0.015, arrangement: 'alternate', internode: 0.052, twigs: 11, twigAngle: 0.8, twigLength: 0.6, leafAngle: 0.9, zigzag: 0.08 },
};
type Pen = CanvasRenderingContext2D;
type Pt = [number, number];

/** Leaves and twigs are painted on separate canvases, so twigs survive when their leaves fall. */
interface Pens {
  leaf: Pen;
  twig: Pen;
}

/** One leaf paint: brightness and the leaf's own random number. */
const ink = (light: number, own: number) => `rgb(${Math.round(255 * Math.min(1, light))},0,${Math.round(255 * own)})`;
const WOOD = '#fff';

function line(g: Pen, pts: Pt[], width: number, style: string): void {
  g.strokeStyle = style;
  g.lineWidth = width;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

/** A leaf on its stalk. Turned leaves are foreshortened, as if tipped away from the viewer. */
function leaf(g: Pen, kind: LeafKind, x: number, y: number, a: number, blade: number, petiole: number, light: number, own: number, turn: number): void {
  const bx = x + Math.sin(a) * petiole;
  const by = y - Math.cos(a) * petiole;
  if (petiole > 2) line(g, [[x, y], [bx, by]], Math.max(1, blade * 0.022), ink(light * 0.95, own));
  const { poly, veins } = leafOutline(kind);
  g.save();
  g.translate(bx, by);
  g.rotate(a);
  g.transform(turn, (1 - turn) * 0.35, 0, 1, 0, 0);
  g.scale(blade, -blade);
  // Light catches one half of a leaf more than the other because the blade folds at the midrib.
  const fold = g.createLinearGradient(-0.3, 0, 0.3, 0);
  fold.addColorStop(0, ink(light * 0.86, own));
  fold.addColorStop(0.49, ink(light * 0.94, own));
  fold.addColorStop(0.51, ink(light * 1.08, own));
  fold.addColorStop(1, ink(light * 1.16, own));
  g.fillStyle = fold;
  g.beginPath();
  poly.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  g.fill();
  g.strokeStyle = ink(light * 1.3, own);
  g.lineWidth = 0.9 / blade;
  g.beginPath();
  for (const [p, q] of veins) {
    g.moveTo(p[0], p[1]);
    g.lineTo(q[0], q[1]);
  }
  g.stroke();
  g.restore();
}

/** A branchlet with its side twigs, all in leaf, growing from the bottom centre of the cell. */
function paintSpray({ leaf: g, twig: twigPen }: Pens, rand: () => number, kind: LeafKind, ppm: number): void {
  const h = HABITS[kind]!;
  const blade = h.blade * ppm;
  const leaves: Array<{ x: number; y: number; a: number; size: number; z: number }> = [];
  const reach = blade + h.petiole * ppm;
  // Sprays have a rounded, uneven outline, so the square card they are painted on never shows.
  const lobe = rand() * 6.28;
  const spread = (x: number, y: number) => {
    const dx = (x - CELL * 0.5) / (CELL * 0.485);
    const dy = (y - CELL * 0.47) / (CELL * 0.465);
    const a = Math.atan2(dy, dx);
    const wave = 0.86 + 0.12 * Math.sin(a * 3 + lobe) + 0.12 * Math.sin(a * 7 - lobe * 2) + 0.14 * Math.sin(a * 12 + lobe * 3);
    return (Math.pow(Math.abs(dx), 2.2) + Math.pow(Math.abs(dy), 2.2)) / wave;
  };
  const fits = (x: number, y: number, a: number, size: number) => {
    // Leaves thin out toward the rim, so sprays melt into each other instead of reading as pads.
    const out = spread(x + Math.sin(a) * reach * size, y - Math.cos(a) * reach * size);
    return out < 1 && rand() > (out - 0.25) * 0.8;
  };
  const hang = (x: number, y: number, a: number, size: number) => {
    if (fits(x, y, a, size)) leaves.push({ x, y, a, size, z: rand() });
  };
  const twig = (x0: number, y0: number, a0: number, len: number, depth: number) => {
    const step = h.internode * ppm;
    const n = Math.max(2, Math.round(len / step));
    const main = depth === 0;
    let x = x0;
    let y = y0;
    let a = a0;
    const pts: Pt[] = [[x, y]];
    let side = rand() < 0.5 ? -1 : 1;
    let fork = side;
    const opposite = h.arrangement === 'opposite';
    // Side twigs come off the main twig, and shorter ones again off long side twigs.
    const every = main ? Math.max(1, Math.round((n * 0.9) / (opposite ? h.twigs / 2 : h.twigs))) : depth === 1 && len > blade * 2.4 ? 3 : 99;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      side = -side;
      a += side * h.zigzag * 0.5 + (rand() - 0.5) * 0.09 - (a - a0) * 0.25;
      x += Math.sin(a) * step;
      y -= Math.cos(a) * step;
      // Only the main twig runs on past the leaves, down to where it joins its branch.
      if (spread(x, y) > 0.8 && (!main || y < CELL * 0.7)) break;
      pts.push([x, y]);
      if (i % every === 0 && u < 0.93) {
        fork = -fork;
        // Lower side twigs are longer, giving the spray its fan outline.
        const l = len * (main ? h.twigLength * (1.08 - u * 0.66) : 0.42) * (0.82 + 0.36 * rand());
        for (const s of opposite && main ? [-1, 1] : [fork]) twig(x, y, a + s * (h.twigAngle + (rand() - 0.5) * 0.25), l, depth + 1);
      }
      if (h.arrangement === 'cluster' ? u > 0.5 : !main || u > 0.2) {
        for (const s of opposite ? [-1, 1] : [side]) hang(x, y, a + s * h.leafAngle * (0.75 + 0.45 * rand()), (0.82 + 0.34 * rand()) * (0.88 + 0.12 * u));
      }
    }
    // The bud end: a terminal leaf, or in oaks a whorl of leaves crowded at the tip.
    if (h.arrangement === 'cluster') {
      const k = 4 + Math.floor(rand() * 3);
      for (let i = 0; i < k; i++) hang(x, y, a + ((i + 0.5) / k - 0.5) * 3.3 + (rand() - 0.5) * 0.3, 0.8 + 0.35 * rand());
    } else hang(x, y, a + (rand() - 0.5) * 0.3, 0.9 + 0.25 * rand());
    line(twigPen, pts, main ? 4 : 3 - depth * 0.6, WOOD);
  };
  twig(CELL / 2, CELL - 3, 0, CELL * 0.8, 0);  // Shaded leaves first, sunlit ones on top.
  leaves.sort((p, q) => p.z - q.z);
  for (const l of leaves) {
    const turned = rand() < 0.3 ? 0.4 + 0.35 * rand() : 0.75 + 0.25 * rand();
    // Now and then a leaf shows its paler underside.
    const pale = rand() < (kind === 'silverMaple' ? 0.25 : 0.06) ? 1.28 : 1;
    leaf(g, kind, l.x, l.y, l.a, blade * l.size, h.petiole * ppm * l.size, (0.31 + 0.24 * l.z + 0.16 * rand()) * pale, rand(), turned);
  }
}

/** Flat frond (hemlock, fir): side twigs in one plane, needles in two ranks along every twig. */
function paintFrond({ leaf: g, twig: twigPen }: Pens, rand: () => number, ppm: number, o: { needle: number; gap: number; angle: number; width: number; twigs: number; twigAngle: number; ragged: number; sub: number }): void {
  const needle = o.needle * ppm;
  const twig = (x0: number, y0: number, a0: number, len: number, depth: number) => {
    const step = o.gap * ppm;
    const n = Math.max(4, Math.round(len / step));
    let x = x0;
    let y = y0;
    let a = a0;
    const own = rand();
    const pts: Pt[] = [[x, y]];
    const tone = 0.4 + 0.16 * rand();
    const every = Math.max(2, Math.round((n * 0.9) / (depth ? o.sub : o.twigs)));
    let side = 1;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      a += (rand() - 0.5) * 0.05 * o.ragged;
      x += Math.sin(a) * step;
      y -= Math.cos(a) * step;
      pts.push([x, y]);
      if (depth < 2 && i % every === every - 1 && u < 0.92) {
        side = -side;
        const l = len * (depth ? 0.42 : 0.6) * (1.05 - u * 0.8) * (1 - 0.35 * o.ragged * rand());
        if (l > needle * 1.6) twig(x, y, a + side * (o.twigAngle + (rand() - 0.5) * (0.15 + 0.4 * o.ragged)), l, depth + 1);
        if (depth === 0 && o.ragged < 0.5 && l > needle * 1.6) twig(x, y, a - side * (o.twigAngle + (rand() - 0.5) * 0.12), l, 1);
      }
      // Older needles are dark; this year's tips are paler.
      const young = u > 0.72 ? 0.1 : 0;
      for (const s of [-1, 1]) {
        const na = a + s * (o.angle + (rand() - 0.5) * 0.3);
        const nl = needle * (0.72 + 0.4 * rand()) * (1 - 0.45 * u * u);
        const light = tone + young + 0.16 * (rand() - 0.4);
        line(g, [[x, y], [x + Math.sin(na) * nl, y - Math.cos(na) * nl]], o.width * ppm, ink(light, own));
      }
    }
    line(twigPen, pts, depth === 0 ? 3.4 : depth === 1 ? 1.8 : 1.2, WOOD);
  };
  twig(CELL / 2, CELL - 3, 0, CELL * 0.9, 0);
}

/** Spruce: stiff needles all round every twig, like a bottlebrush. */
function paintBrush({ leaf: g, twig: twigPen }: Pens, rand: () => number, ppm: number, needleM: number, twigs: number): void {
  const needle = needleM * ppm;
  const twig = (x0: number, y0: number, a0: number, len: number, depth: number) => {
    const step = 0.0046 * ppm;
    const n = Math.max(6, Math.round(len / step));
    let x = x0;
    let y = y0;
    let a = a0;
    const own = rand();
    const pts: Pt[] = [[x, y]];
    const every = Math.max(3, Math.round((n * 0.9) / (depth ? 5 : twigs)));
    let side = rand() < 0.5 ? -1 : 1;
    const place: Array<[number, number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const u = i / n;
      a += (rand() - 0.5) * 0.05;
      x += Math.sin(a) * step;
      y -= Math.cos(a) * step;
      pts.push([x, y]);
      place.push([x, y, a, u]);
      if (depth < 2 && i % every === every - 1 && u < 0.9) {
        side = -side;
        for (const s of depth ? [side] : [side, -side]) {
          const l = len * (depth ? 0.45 : 0.5) * (1.05 - u * 0.75) * (0.7 + 0.4 * rand());
          twig(x, y, a + s * (0.85 + (rand() - 0.5) * 0.35), l, depth + 1);
        }
      }
    }
    line(twigPen, pts, depth ? 1.8 : 3.4, WOOD);
    for (const [px, py, pa, u] of place) {
      for (let k = 0; k < 4; k++) {
        const na = pa + (rand() - 0.5) * 2.5;
        const nl = needle * (0.65 + 0.45 * rand()) * (1 - 0.3 * u);
        const light = 0.32 + 0.3 * rand() + (u > 0.75 ? 0.08 : 0);
        line(g, [[px, py], [px + Math.sin(na) * nl, py - Math.cos(na) * nl]], 2.2, ink(light, own));
      }
    }
  };
  twig(CELL / 2, CELL - 3, 0, CELL * 0.86, 0);
}

/** White pine: long soft needles, five to a bundle, tufted toward the ends of bare twigs. */
function paintPlume({ leaf: g, twig: twigPen }: Pens, rand: () => number, ppm: number): void {
  const needle = 0.105 * ppm;
  const tufts: Array<[number, number, number]> = [];
  const twig = (x0: number, y0: number, a0: number, len: number, depth: number) => {
    const n = 12;
    let x = x0;
    let y = y0;
    let a = a0;
    const pts: Pt[] = [[x, y]];
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      a += (rand() - 0.5) * 0.12 - (a > 0 ? 0.02 : -0.02);
      x += (Math.sin(a) * len) / n;
      y -= (Math.cos(a) * len) / n;
      pts.push([x, y]);
      if (depth === 0 && (i === 3 || i === 4 || i === 6 || i === 8 || i === 10)) for (const s of [-1, 1]) twig(x, y, a + s * (0.7 + 0.25 * rand()), len * (0.6 - 0.36 * u) * (0.85 + 0.3 * rand()), 1);
      if (u > (depth ? 0.3 : 0.5)) tufts.push([x, y, a]);
    }
    line(twigPen, pts, depth ? 2.6 : 4, WOOD);
    tufts.push([x, y, a], [x, y, a]);
  };
  twig(CELL / 2, CELL - 3, 0, CELL * 0.76, 0);
  for (let pass = 0; pass < 2; pass++) {
    for (const [x, y, a] of tufts) {
      for (let b = 0; b < 3; b++) {
        const ba = a + (rand() - 0.5) * 2;
        const own = rand();
        const light = (pass ? 0.48 : 0.34) + 0.18 * rand();
        for (let k = 0; k < 5; k++) {
          const na = ba + (k - 2) * 0.075 + (rand() - 0.5) * 0.05;
          const nl = needle * (0.75 + 0.3 * rand());
          const mx = x + Math.sin(na) * nl * 0.55;
          const my = y - Math.cos(na) * nl * 0.55;
          line(g, [[x, y], [mx, my], [mx + Math.sin(na * 1.08) * nl * 0.45, my - Math.cos(na * 1.08) * nl * 0.45]], 1.25, ink(light + 0.08 * rand(), own));
        }
      }
    }
  }
}

/** Tamarack: fine twigs beaded with little rosettes of soft needles, very see-through. */
function paintTufts({ leaf: g, twig: twigPen }: Pens, rand: () => number, ppm: number): void {
  const needle = 0.026 * ppm;
  const twig = (x0: number, y0: number, a0: number, len: number, depth: number) => {
    const step = 0.021 * ppm;
    const n = Math.max(3, Math.round(len / step));
    let x = x0;
    let y = y0;
    let a = a0;
    const pts: Pt[] = [[x, y]];
    const every = Math.max(2, Math.round((n * 0.9) / (depth ? 3 : 7)));
    let side = 1;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      a += (rand() - 0.5) * 0.12;
      x += Math.sin(a) * step;
      y -= Math.cos(a) * step;
      pts.push([x, y]);
      if (depth < 2 && i % every === 0 && u < 0.92) {
        side = -side;
        for (const s of depth ? [side] : [side, -side]) twig(x, y, a + s * (0.8 + (rand() - 0.5) * 0.4), len * (depth ? 0.4 : 0.52) * (1.05 - u * 0.7) * (0.7 + 0.4 * rand()), depth + 1);
      }
      const own = rand();
      const k = 13;
      const tone = 0.42 + 0.18 * rand();
      for (let j = 0; j < k; j++) {
        const na = (j / k) * Math.PI * 2 + rand() * 0.4;
        const nl = needle * (0.6 + 0.45 * rand());
        line(g, [[x, y], [x + Math.sin(na) * nl, y - Math.cos(na) * nl]], 1.25, ink(tone + 0.14 * rand(), own));
      }
    }
    line(twigPen, pts, depth ? 1.9 : 3.4, WOOD);
  };
  twig(CELL / 2, CELL - 3, 0, CELL * 0.88, 0);
}

function paintCell(pens: Pens, kind: LeafKind, rand: () => number, metres: number): void {
  const ppm = CELL / metres;
  for (const pen of [pens.leaf, pens.twig]) pen.lineCap = pen.lineJoin = 'round';
  switch (kind) {
    case 'hemlock':
      return paintFrond(pens, rand, ppm, { needle: 0.014, gap: 0.005, angle: 1.3, width: 0.0052, twigs: 30, twigAngle: 0.95, ragged: 1, sub: 9 });
    case 'fir':
      return paintFrond(pens, rand, ppm, { needle: 0.024, gap: 0.005, angle: 1.15, width: 0.0042, twigs: 12, twigAngle: 0.88, ragged: 0.3, sub: 7 });
    case 'spruce':
      return paintBrush(pens, rand, ppm, 0.021, 16);
    case 'blackSpruce':
      return paintBrush(pens, rand, ppm, 0.016, 16);
    case 'pine':
      return paintPlume(pens, rand, ppm);
    case 'tamarack':
      return paintTufts(pens, rand, ppm);
    default:
      return paintSpray(pens, rand, kind, ppm);
  }
}

export interface FoliageSheet {
  width: number;
  height: number;
  /** RGBA levels from full size down to 1×1. */
  mipmaps: Array<{ data: Uint8Array; width: number; height: number }>;
  /** Share of each cell that is covered by leaves. */
  coverage: number;
}

/** Share of pixels in a channel that survive the alpha test. */
function coverageOf(data: Uint8Array, channel: number): number {
  let n = 0;
  const cut = LEAF_ALPHA_TEST * 255;
  for (let i = channel; i < data.length; i += 4) if (data[i] > cut) n++;
  return n / (data.length / 4);
}

/** Value that all but the highest `share` of pixels fall below. */
function valueAt(data: Uint8Array, channel: number, share: number): number {
  const counts = new Uint32Array(256);
  for (let i = channel; i < data.length; i += 4) counts[data[i]]++;
  let left = share * (data.length / 4);
  let a = 255;
  while (a > 1 && (left -= counts[a]) > 0) a--;
  return a;
}

const TWIG = 1;
const LEAF = 3;

/**
 * Mip levels whose leaf coverage is rescaled to keep as many pixels as the full-size sheet, so
 * distant crowns stay full. Twigs keep their true share, for drawing as partial coverage. Leaf
 * brightness is averaged by coverage and empty pixels get the mean, so no dark fringe creeps in.
 */
function buildMipmaps(base: Uint8Array, width: number, height: number): FoliageSheet['mipmaps'] {
  const target = coverageOf(base, LEAF);
  let src = new Float32Array(base.length);
  let light = 0;
  let leafy = 0;
  for (let i = 0; i < base.length; i += 4) {
    const a = base[i + LEAF] / 255;
    src[i] = base[i] * a;
    src[i + TWIG] = base[i + TWIG];
    src[i + 2] = base[i + 2] * a;
    src[i + LEAF] = a;
    light += src[i];
    leafy += a;
  }
  const mean = light / Math.max(1, leafy);
  for (let i = 0; i < base.length; i += 4) {
    if (base[i + LEAF] > 8) continue;
    base[i] = mean;
    base[i + 2] = 128;
  }
  const levels = [{ data: base, width, height }];
  let w = width;
  let h = height;
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1);
    const nh = Math.max(1, h >> 1);
    const dst = new Float32Array(nw * nh * 4);
    const out = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      const y0 = Math.min(h - 1, y * 2) * w;
      const y1 = Math.min(h - 1, y * 2 + 1) * w;
      for (let x = 0; x < nw; x++) {
        const x0 = Math.min(w - 1, x * 2);
        const x1 = Math.min(w - 1, x * 2 + 1);
        const o = (y * nw + x) * 4;
        const [p, q, r, s] = [(y0 + x0) * 4, (y0 + x1) * 4, (y1 + x0) * 4, (y1 + x1) * 4];
        for (let c = 0; c < 4; c++) dst[o + c] = (src[p + c] + src[q + c] + src[r + c] + src[s + c]) * 0.25;
        const a = dst[o + LEAF];
        out[o] = a > 0.01 ? dst[o] / a : mean;
        out[o + TWIG] = dst[o + TWIG];
        out[o + 2] = a > 0.01 ? dst[o + 2] / a : 128;
        out[o + LEAF] = 255 * a;
      }
    }
    const gain = Math.min(6, (LEAF_ALPHA_TEST * 255 + 1) / valueAt(out, LEAF, target));
    for (let i = LEAF; i < out.length; i += 4) out[i] = Math.min(255, out[i] * gain);
    levels.push({ data: out, width: nw, height: nh });
    src = dst;
    w = nw;
    h = nh;
  }
  return levels;
}

function pen(width: number): Pen {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = CELL;
  return c.getContext('2d', { willReadFrequently: true })!;
}

/** Foliage sheet for a species whose sprays are `metres` wide. */
export function foliageSheet(kind: LeafKind, metres: number): FoliageSheet {
  const width = CELL * SPRAY_CELLS;
  const pens = { leaf: pen(width), twig: pen(width) };
  for (let k = 0; k < SPRAY_CELLS; k++) {
    for (const p of [pens.leaf, pens.twig]) p.setTransform(1, 0, 0, 1, k * CELL, 0);
    paintCell(pens, kind, mulberry(kind.length * 7919 + kind.charCodeAt(0) * 31 + kind.charCodeAt(1) + k * 977), metres);
  }
  const base = new Uint8Array(width * CELL * 4);
  const row = width * 4;
  const leaves = pens.leaf.getImageData(0, 0, width, CELL).data;
  const twigs = pens.twig.getImageData(0, 0, width, CELL).data;
  // Rows bottom-up, so v = 0 is where the twig joins its branch.
  for (let y = 0; y < CELL; y++) base.set(leaves.subarray(y * row, (y + 1) * row), (CELL - 1 - y) * row);
  for (let y = 0; y < CELL; y++) for (let x = 0; x < width; x++) base[((CELL - 1 - y) * width + x) * 4 + TWIG] = twigs[(y * width + x) * 4 + 3];
  const coverage = coverageOf(base, LEAF);
  return { width, height: CELL, mipmaps: buildMipmaps(base, width, CELL), coverage };
}

const NEEDLED: Partial<Record<LeafKind, { metres: number; color: [number, number, number] }>> = {
  hemlock: { metres: 0.45, color: [92, 128, 68] },
  fir: { metres: 0.4, color: [78, 122, 82] },
  spruce: { metres: 0.4, color: [92, 124, 74] },
  blackSpruce: { metres: 0.3, color: [84, 116, 86] },
  pine: { metres: 0.6, color: [98, 142, 98] },
  tamarack: { metres: 0.4, color: [132, 170, 88] },
};

/** Botanical specimen for the field book: one natural-coloured leaf, or a needled sprig. */
export function drawSpecimen(g: CanvasRenderingContext2D, kind: LeafKind, w: number, h: number): void {
  g.clearRect(0, 0, w, h);
  const needled = NEEDLED[kind];
  if (needled) {
    const pens = { leaf: pen(CELL), twig: pen(CELL) };
    paintCell(pens, kind, mulberry(17), needled.metres);
    pens.twig.globalCompositeOperation = 'source-in';
    pens.twig.fillStyle = '#7a5c42';
    pens.twig.fillRect(0, 0, CELL, CELL);
    // Turn the brightness channel into needle green.
    const img = pens.leaf.getImageData(0, 0, CELL, CELL);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const light = (d[i] / 255) * 2;
      for (let k = 0; k < 3; k++) d[i + k] = light * needled.color[k];
    }
    pens.leaf.putImageData(img, 0, 0);
    const s = Math.min(w, h) * 0.96;
    for (const p of [pens.twig, pens.leaf]) g.drawImage(p.canvas, (w - s) / 2, (h - s) / 2, s, s);
    return;
  }
  const lobed = kind === 'maple' || kind === 'silverMaple';
  const { poly, veins } = leafOutline(kind);
  const width = poly.reduce((m, [x]) => Math.max(m, Math.abs(x)), 0) * 2;
  const stalk = lobed ? 0.34 : 0.12;
  const len = Math.min((h * 0.92) / (1.03 + stalk), (w * 0.92) / width);
  const y = (h + len * (1.03 + stalk)) / 2 - len * stalk;
  g.save();
  g.translate(w / 2, y);
  g.scale(len, -len);
  g.lineCap = 'round';
  g.strokeStyle = lobed ? '#8a5a42' : '#7a7a44';
  g.lineWidth = 0.018;
  g.beginPath();
  g.moveTo(0.03, -stalk);
  g.quadraticCurveTo(-0.01, -stalk * 0.5, 0, 0.02);
  g.stroke();
  const grad = g.createLinearGradient(-width / 2, 0, width / 2, 0);
  grad.addColorStop(0, '#4d7034');
  grad.addColorStop(0.495, '#587d3b');
  grad.addColorStop(0.505, '#6b9147');
  grad.addColorStop(1, '#779c50');
  g.beginPath();
  poly.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = 'rgba(40,58,24,0.65)';
  g.lineWidth = 1.1 / len;
  g.stroke();
  g.strokeStyle = 'rgba(206,222,162,0.7)';
  veins.forEach(([p, q], i) => {
    g.lineWidth = (i ? 1.3 : 2.4) / len;
    g.beginPath();
    g.moveTo(p[0], p[1]);
    g.lineTo(q[0], q[1]);
    g.stroke();
  });
  g.restore();
}
