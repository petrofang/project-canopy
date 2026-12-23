/**
 * Leaf blade outlines, traced from the diagnostic features of each species. Unit space: the
 * petiole joins at (0,0) and the tip is at (0,1).
 */

export type LeafKind =
  | 'hemlock'
  | 'spruce'
  | 'blackSpruce'
  | 'fir'
  | 'pine'
  | 'tamarack'
  | 'birch'
  | 'yellowBirch'
  | 'alder'
  | 'redOak'
  | 'whiteOak'
  | 'beech'
  | 'chestnut'
  | 'elm'
  | 'maple'
  | 'silverMaple';

export type Pt = [number, number];
/** Right-hand edge from base to tip; a third entry of 1 marks a sharp point. */
type EdgePt = [number, number, 1?];

/** Lobed leaves, right half only. */
const LOBED: Partial<Record<LeafKind, { edge: EdgePt[]; veins: Array<[Pt, Pt]> }>> = {
  // Sugar maple: five lobes, U-shaped sinuses, a square-shouldered central lobe, few teeth.
  maple: {
    edge: [
      [0, 0.02], [0.07, -0.05], [0.18, -0.07], [0.3, -0.04], [0.43, -0.07, 1], [0.38, 0.04], [0.34, 0.1], [0.4, 0.16], [0.49, 0.17], [0.62, 0.21, 1], [0.57, 0.31],
      [0.6, 0.42], [0.69, 0.57, 1], [0.56, 0.52], [0.47, 0.6, 1], [0.38, 0.51], [0.26, 0.42], [0.19, 0.44], [0.18, 0.56], [0.22, 0.65], [0.34, 0.76, 1], [0.21, 0.75], [0.14, 0.83], [0, 1.03, 1],
    ],
    veins: [[[0, 0], [0, 0.98]], [[0, 0], [0.64, 0.52]], [[0, 0], [0.4, -0.05]], [[0.3, 0.24], [0.56, 0.22]], [[0, 0.44], [0.3, 0.72]]],
  },
  // Silver maple: cut nearly to the base, with narrow-waisted, jagged lobes.
  silverMaple: {
    edge: [
      [0, 0.02], [0.05, -0.02], [0.15, -0.05], [0.28, -0.14, 1], [0.27, -0.04], [0.36, -0.03, 1], [0.24, 0.04], [0.12, 0.09], [0.2, 0.12], [0.32, 0.12], [0.45, 0.07, 1], [0.43, 0.16], [0.6, 0.2, 1],
      [0.53, 0.29], [0.72, 0.5, 1], [0.52, 0.43], [0.48, 0.54, 1], [0.38, 0.38], [0.22, 0.26], [0.09, 0.22], [0.09, 0.36], [0.13, 0.5], [0.28, 0.6, 1], [0.2, 0.66], [0.28, 0.8, 1], [0.12, 0.79], [0, 1.03, 1],
    ],
    veins: [[[0, 0], [0, 0.98]], [[0, 0], [0.66, 0.46]], [[0, 0], [0.26, -0.11]], [[0.3, 0.2], [0.55, 0.19]], [[0, 0.4], [0.25, 0.75]]],
  },
  // Northern red oak: ascending lobes cut about halfway in, each ending in bristle tips.
  redOak: {
    edge: [
      [0, 0], [0.04, 0.05], [0.08, 0.12], [0.16, 0.16], [0.27, 0.22, 1], [0.21, 0.26], [0.16, 0.3], [0.21, 0.33], [0.33, 0.34, 1], [0.32, 0.39], [0.42, 0.48, 1], [0.3, 0.47], [0.19, 0.49],
      [0.24, 0.55], [0.38, 0.58, 1], [0.34, 0.63], [0.41, 0.75, 1], [0.28, 0.71], [0.17, 0.7], [0.19, 0.76], [0.29, 0.8, 1], [0.24, 0.84], [0.26, 0.92, 1], [0.12, 0.86], [0.09, 0.92], [0, 1.02, 1],
    ],
    veins: [[[0, 0], [0, 0.98]], [[0, 0.1], [0.24, 0.2]], [[0, 0.26], [0.39, 0.46]], [[0, 0.45], [0.38, 0.72]], [[0, 0.63], [0.25, 0.9]]],
  },
  // White oak: rounded, finger-like lobes with deep rounded sinuses and no bristles.
  whiteOak: {
    edge: [
      [0, 0], [0.03, 0.07], [0.07, 0.13], [0.18, 0.2], [0.21, 0.25], [0.16, 0.28], [0.07, 0.27], [0.09, 0.33], [0.24, 0.4], [0.33, 0.47], [0.31, 0.52], [0.22, 0.52], [0.08, 0.47], [0.1, 0.54],
      [0.26, 0.63], [0.36, 0.72], [0.33, 0.77], [0.24, 0.76], [0.1, 0.67], [0.11, 0.75], [0.21, 0.85], [0.23, 0.92], [0.17, 0.94], [0.08, 0.88], [0.07, 0.95], [0.04, 1], [0, 1.01],
    ],
    veins: [[[0, 0], [0, 0.98]], [[0, 0.12], [0.18, 0.24]], [[0, 0.28], [0.29, 0.48]], [[0, 0.47], [0.31, 0.73]], [[0, 0.66], [0.19, 0.9]]],
  },
};

/** Rounds an edge through its smooth points while keeping sharp ones sharp. */
function trace(edge: EdgePt[]): Pt[] {
  const out: Pt[] = [[edge[0][0], edge[0][1]]];
  const slope = (i: number): Pt => {
    if (edge[i][2] || i === 0 || i === edge.length - 1) return [0, 0];
    return [(edge[i + 1][0] - edge[i - 1][0]) / 2, (edge[i + 1][1] - edge[i - 1][1]) / 2];
  };
  for (let i = 0; i < edge.length - 1; i++) {
    const a = edge[i];
    const b = edge[i + 1];
    const chord: Pt = [b[0] - a[0], b[1] - a[1]];
    const ma = a[2] ? chord : slope(i);
    const mb = b[2] ? chord : slope(i + 1);
    for (let s = 1; s <= 4; s++) {
      const t = s / 4;
      const t2 = t * t;
      const t3 = t2 * t;
      const h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
      out.push([h[0] * a[0] + h[1] * ma[0] + h[2] * b[0] + h[3] * mb[0], h[0] * a[1] + h[1] * ma[1] + h[2] * b[1] + h[3] * mb[1]]);
    }
  }
  return out;
}

/** Toothed, unlobed leaves: half-width along the blade, teeth, and side-vein count. */
const SIMPLE: Partial<Record<LeafKind, { width: number; belly: number; taper: number; teeth: number; depth: number; double: boolean; veins: number; lift: number; skew: number }>> = {
  // Beech: elliptical, a small tooth at the end of each straight parallel vein.
  beech: { width: 0.27, belly: 0.86, taper: 1.1, teeth: 11, depth: 0.05, double: false, veins: 11, lift: 0.13, skew: 0 },
  // Paper birch: egg-shaped, broadest a third of the way up, doubly toothed.
  birch: { width: 0.33, belly: 0.62, taper: 1.15, teeth: 9, depth: 0.09, double: true, veins: 7, lift: 0.17, skew: 0 },
  yellowBirch: { width: 0.27, belly: 0.74, taper: 1.15, teeth: 12, depth: 0.07, double: true, veins: 10, lift: 0.15, skew: 0 },
  // Speckled alder: broad oval, wavy double teeth, deeply sunken veins.
  alder: { width: 0.36, belly: 0.8, taper: 0.85, teeth: 9, depth: 0.1, double: true, veins: 10, lift: 0.14, skew: 0 },
  // American elm: doubly toothed with one side of the base lower than the other.
  elm: { width: 0.28, belly: 0.8, taper: 1.1, teeth: 14, depth: 0.08, double: true, veins: 14, lift: 0.12, skew: 0.07 },
  // American chestnut: long and narrow with big hooked teeth.
  chestnut: { width: 0.155, belly: 0.9, taper: 0.95, teeth: 15, depth: 0.3, double: false, veins: 15, lift: 0.06, skew: 0 },
};

const cache = new Map<LeafKind, { poly: Pt[]; veins: Pt[][] }>();

/** Closed blade outline and vein segments. */
export function leafOutline(kind: LeafKind): { poly: Pt[]; veins: Pt[][] } {
  const hit = cache.get(kind);
  if (hit) return hit;
  let shape: { poly: Pt[]; veins: Pt[][] };
  const lobed = LOBED[kind];
  if (lobed) {
    const right = trace(lobed.edge);
    const left = right.slice(1, -1).map(([x, y]): Pt => [-x, y]);
    const veins = lobed.veins.flatMap(([a, b]): Pt[][] => (b[0] === 0 ? [[a, b]] : [[a, b], [[-a[0], a[1]], [-b[0], b[1]]]]));
    shape = { poly: [...right, ...left.reverse()], veins };
  } else {
    const o = SIMPLE[kind] ?? SIMPLE.beech!;
    const saw = (x: number) => x - Math.floor(x);
    const half = (t: number, skew: number): number => {
      const u = Math.max(0, (t - skew) / (1 - skew));
      const blade = o.width * Math.pow(Math.sin(Math.PI * Math.pow(u, o.belly)), o.taper);
      // Teeth rise slowly and drop sharply, so they point toward the leaf tip.
      const tooth = Math.pow(saw(t * o.teeth), 2) + (o.double ? 0.45 * saw(t * o.teeth * 3) : 0);
      return Math.max(0, blade * (1 - o.depth * 0.5 + o.depth * tooth * Math.min(1, u * 8)));
    };
    const N = o.teeth * 6;
    const right: Pt[] = [];
    const left: Pt[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      right.push([half(t, 0), t]);
      if (i && i < N) left.push([-half(t, o.skew), t]);
    }
    const veins: Pt[][] = [[[0, 0], [0, 0.97]]];
    for (let k = 1; k <= o.veins; k++) {
      const t = 0.06 + ((k - 0.5) / o.veins) * 0.82;
      const e = Math.min(0.98, t + o.lift);
      veins.push([[0, t], [half(e, 0) * 0.93, e]], [[0, t], [-half(e, o.skew) * 0.93, e]]);
    }
    shape = { poly: [...right, ...left.reverse()], veins };
  }
  cache.set(kind, shape);
  return shape;
}
