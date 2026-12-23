/**
 * Draws the paper map: a hand-surveyed topographic sheet, folded and carried for forty years, with the last
 * naturalist's pencil on top. One sheet unit is one metre on the ground, so the caller only sets a transform.
 */
import { DECLINATION } from '../../nature/Bearing';
import type { PlacedEvidence } from '../../nature/EvidencePlan';
import { FALL_Z, type Land, type PlaceId } from '../../nature/Land';
import { fbm, rnd } from '../../nature/noise';
import { CONTOUR_INTERVAL, INDEX_EVERY, type Pt, type TopoSheet } from '../../nature/Topo';
import type { TrailNetwork } from '../../nature/Trails';
import { PACE_M } from './MapNotes';

export const SHEET = { left: -846, right: 846, top: -872, bottom: 1072 };
/** Where the paper is folded. */
export const FOLDS = { x: [-423, 0, 423], z: [-224, 424] };

export interface SheetModel {
  land: Land;
  topo: TopoSheet;
  trails: TrailNetwork;
  evidence: readonly PlacedEvidence[];
  station: Pt;
}

const INK = '#35302b';
const BROWN = '#ad6c3b';
const ROCK = '#6d4527';
const BLUE = '#3c7ea6';
const WATER = '#b5d3dc';
const GREEN = '#c9daa6';
const PAPER = '#f0e7ce';
const BARE = '#f3ecd6';
const PENCIL = '#3f3d45';
export const SANS = "'Franklin Gothic Book', 'Franklin Gothic Medium', 'Gill Sans', 'Arial Narrow', Arial, sans-serif";
const SERIF = "'Century Schoolbook', 'Palatino Linotype', Palatino, Georgia, serif";
export const HAND = "'Segoe Print', 'Bradley Hand', 'Ink Free', 'Comic Sans MS', cursive";

const trace = (path: Path2D, pts: readonly Pt[], close = false): void => {
  pts.forEach((p, i) => (i ? path.lineTo(p.x, p.z) : path.moveTo(p.x, p.z)));
  if (close) path.closePath();
};

const pathOf = (lines: ReadonlyArray<readonly Pt[]>, close = false): Path2D => {
  const p = new Path2D();
  for (const l of lines) trace(p, l, close);
  return p;
};

function insideRings(rings: ReadonlyArray<readonly Pt[]>, x: number, z: number): boolean {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if (r[i].z > z !== r[j].z > z && x < ((r[j].x - r[i].x) * (z - r[i].z)) / (r[j].z - r[i].z) + r[i].x) inside = !inside;
    }
  }
  return inside;
}

const canvasOf = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};

/** Tileable paper: cloudy mottling with fibres, as darkness in the alpha channel. */
function paperTile(): HTMLCanvasElement {
  const n = 384;
  const [c, g] = canvasOf(n, n);
  const img = g.createImageData(n, n);
  const wrap = (size: number, seed: number) => (x: number, y: number) => {
    const fx = (x / n) * size;
    const fy = (y / n) * size;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const s = (a: number, b: number) => rnd(((a + size) % size) * 7.31 + ((b + size) % size) * 113.7 + seed);
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    return (s(i, j) * (1 - su) + s(i + 1, j) * su) * (1 - sv) + (s(i, j + 1) * (1 - su) + s(i + 1, j + 1) * su) * sv;
  };
  const a = wrap(6, 1);
  const b = wrap(19, 2);
  const d = wrap(64, 3);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = a(x, y) * 0.4 + b(x, y) * 0.3 + d(x, y) * 0.18 + rnd(x * 3.1 + y * 917.3) * 0.12;
      img.data.set([96, 66, 30, Math.max(0, (v - 0.4) * 74)], (y * n + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 260; i++) {
    const x = rnd(i * 2.3) * n;
    const y = rnd(i * 5.9 + 4) * n;
    const t = rnd(i * 7.7) * 6.28;
    const l = 5 + rnd(i * 3.3) * 14;
    g.strokeStyle = rnd(i) < 0.5 ? 'rgba(255,250,232,0.22)' : 'rgba(92,62,30,0.13)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(t) * l * 0.5 + 3, y + Math.sin(t) * l * 0.5, x + Math.cos(t) * l, y + Math.sin(t) * l);
    g.stroke();
  }
  return c;
}

/** Graphite catches only the tooth of the paper. */
function graphiteTile(color: string): HTMLCanvasElement {
  const n = 160;
  const [c, g] = canvasOf(n, n);
  g.fillStyle = color;
  g.fillRect(0, 0, n, n);
  const img = g.getImageData(0, 0, n, n);
  for (let k = 0; k < n * n; k++) img.data[k * 4 + 3] = 118 + Math.min(1, rnd(k * 1.37) * 0.75 + fbm((k % n) * 0.31, Math.floor(k / n) * 0.31) * 0.5) * 137;
  g.putImageData(img, 0, 0);
  return c;
}

interface NameSpec {
  dx: number;
  dz: number;
  tilt: number;
  align: CanvasTextAlign;
  note: string;
}

/** Where each name is pencilled, relative to its place, and what Maren jotted beside it. */
const NAMES: Record<PlaceId, NameSpec> = {
  reach: { dx: -96, dz: 34, tilt: -4, align: 'right', note: 'used to hear it from here' },
  falls: { dx: 46, dz: -62, tilt: -3, align: 'left', note: 'cold feet, July' },
  ravine: { dx: -26, dz: -14, tilt: 3, align: 'right', note: 'take the temperature' },
  farm: { dx: 78, dz: 6, tilt: -2, align: 'left', note: 'the lilac still blooms' },
  sugarbush: { dx: 58, dz: 18, tilt: 4, align: 'left', note: 'steam in March' },
  vernal: { dx: 24, dz: 20, tilt: -3, align: 'left', note: 'April, after dark' },
  blowdown: { dx: 0, dz: -44, tilt: -5, align: 'center', note: 'mind your ankles' },
  cove: { dx: 22, dz: 34, tilt: 2, align: 'center', note: 'first week of May' },
  bog: { dx: 0, dz: 116, tilt: -2, align: 'center', note: 'keep to the edges' },
  beaver: { dx: 78, dz: 16, tilt: -3, align: 'left', note: 'sit still at dusk' },
  erratic: { dx: 34, dz: 24, tilt: 3, align: 'left', note: 'good lunch' },
  ridge: { dx: 34, dz: 44, tilt: -4, align: 'left', note: 'acorns, turkeys' },
  talus: { dx: -30, dz: -2, tilt: 2, align: 'right', note: 'cold air. why?' },
  spruce: { dx: 16, dz: 88, tilt: -4, align: 'center', note: 'quietest place I know' },
  summit: { dx: -66, dz: 74, tilt: -3, align: 'center', note: 'see it all at once' },
};

/** Something she meant to go back to. Near enough to make one look, too far off to give it away. */
const QUERIES: Partial<Record<PlaceId, [number, number]>> = { blowdown: [52, 46], bog: [-104, -62], talus: [-66, 52], spruce: [-44, -58] };

/** Her pencil, the red one, or a coloured pencil as a hex colour. */
export type PencilColor = 'graphite' | 'red' | `#${string}`;

/** Where a name is lettered: from (x, z) along the tilt, `w` metres long. */
export interface NameBox extends Pt {
  w: number;
  size: number;
  tilt: number;
  align: CanvasTextAlign;
}

export class SheetArt {
  readonly outline: Path2D;
  private readonly model: SheetModel;
  private readonly paper = paperTile();
  private readonly pencils = new Map<PencilColor, HTMLCanvasElement>([['graphite', graphiteTile(PENCIL)], ['red', graphiteTile('#9c3524')]]);
  /** Where her names stand on the full-sized sheet. */
  readonly names = new Map<PlaceId, NameBox>();
  private readonly rub: HTMLCanvasElement;
  private readonly thin: Path2D;
  private readonly index = new Path2D();
  private readonly woods: Path2D;
  private readonly scrub: Path2D;
  private readonly marsh: Path2D;
  private readonly tufts = new Path2D();
  private readonly dots = new Path2D();
  private readonly cliffTop: Path2D;
  private readonly hachures = new Path2D();
  private readonly walls = new Path2D();
  private readonly paths: Path2D;
  private readonly roads: Path2D;

  constructor(model: SheetModel) {
    this.model = model;
    const { topo, trails, evidence } = model;
    const h = topo.half;
    this.outline = wornEdge();
    this.rub = rubMask();
    this.thin = pathOf(topo.contours.filter((c) => !c.index).map((c) => c.points));
    for (const c of topo.contours) {
      if (!c.index) continue;
      // Leave a gap where each figure sits.
      const gaps = topo.labels.filter((l) => l.elevation === c.elevation);
      let run: Pt[] = [];
      for (const p of c.points) {
        if (gaps.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < String(l.elevation).length * 4.3)) {
          if (run.length > 1) trace(this.index, run);
          run = [];
        } else run.push(p);
      }
      if (run.length > 1) trace(this.index, run);
    }
    this.woods = pathOf([[{ x: -h, z: -h }, { x: h, z: -h }, { x: h, z: h }, { x: -h, z: h }], ...topo.open], true);
    this.scrub = pathOf(topo.scrub, true);
    this.marsh = pathOf(topo.marsh, true);
    this.scatterSymbols();
    this.cliffTop = pathOf(topo.cliffs);
    for (const line of topo.cliffs) this.hachure(line);
    for (const e of evidence) {
      if (!e.id.startsWith('stone_wall')) continue;
      const dx = Math.cos(e.yaw) * 6;
      const dz = -Math.sin(e.yaw) * 6;
      trace(this.walls, [{ x: e.x - dx, z: e.z - dz }, { x: e.x + dx, z: e.z + dz }]);
    }
    this.paths = pathOf(trails.trails.filter((t) => t.kind === 'path').map((t) => t.points));
    this.roads = pathOf(trails.trails.filter((t) => t.kind === 'road').map((t) => t.points));
  }

  /** Reed tufts over the marshes, and dots for dwarf trees. */
  private scatterSymbols(): void {
    const { topo } = this.model;
    const h = topo.half;
    const ponds = topo.ponds.filter((p) => p.id !== 'vernal_pool').map((p) => p.points);
    for (let j = 0, z = -h + 8; z < h - 6; z += 15, j++) {
      for (let x = -h + 8 + (j % 2) * 15; x < h - 8; x += 30) {
        const px = x + (rnd(x + z * 3) - 0.5) * 9;
        const pz = z + (rnd(x * 2 + z) - 0.5) * 6;
        if (insideRings(topo.marsh, px, pz) && !insideRings(ponds, px, pz)) tuft(this.tufts, px, pz);
      }
    }
    for (let z = -h; z < h; z += 7) {
      for (let x = -h; x < h; x += 7) {
        const px = x + rnd(x * 1.9 + z) * 4;
        const pz = z + rnd(x + z * 2.3) * 4;
        if (!insideRings(topo.scrub, px, pz)) continue;
        this.dots.moveTo(px + 1.15, pz);
        this.dots.arc(px, pz, 1.15, 0, 7);
      }
    }
  }

  /** Ticks down the face of a cliff. */
  private hachure(line: readonly Pt[]): void {
    let since = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      since += l;
      if (since < 3.4) continue;
      since = 0;
      // Lower ground is to the right of the line.
      const long = (5.5 + rnd(b.x * 3 + b.z) * 4) / l;
      this.hachures.moveTo(b.x, b.z);
      this.hachures.lineTo(b.x - (b.z - a.z) * long, b.z + (b.x - a.x) * long);
    }
  }

  /** The bare sheet and everything printed on it. */
  paint(g: CanvasRenderingContext2D): void {
    const { topo } = this.model;
    const h = topo.half;
    g.save();
    g.clip(this.outline);
    g.fillStyle = PAPER;
    g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);

    g.save();
    g.beginPath();
    g.rect(-h, -h, h * 2, h * 2);
    g.clip();
    g.fillStyle = BARE;
    g.fillRect(-h, -h, h * 2, h * 2);
    // The green plate never lined up perfectly with the black.
    g.save();
    g.translate(1.6, 1.1);
    g.fillStyle = GREEN;
    g.globalAlpha = 0.86;
    g.fill(this.woods, 'evenodd');
    g.fillStyle = BARE;
    g.globalAlpha = 0.55;
    g.fill(this.scrub, 'evenodd');
    g.globalAlpha = 1;
    g.fillStyle = '#8fae6a';
    g.fill(this.dots);
    g.restore();
    g.fillStyle = 'rgba(176, 208, 214, 0.34)';
    g.fill(this.marsh, 'evenodd');

    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = BROWN;
    g.globalAlpha = 0.82;
    g.lineWidth = 0.95;
    g.stroke(this.thin);
    g.globalAlpha = 1;
    g.lineWidth = 2.1;
    g.stroke(this.index);

    g.strokeStyle = BLUE;
    g.lineWidth = 1;
    g.stroke(this.tufts);
    this.water(g);
    g.strokeStyle = ROCK;
    g.lineWidth = 1.1;
    g.stroke(this.hachures);
    g.lineWidth = 2.2;
    g.stroke(this.cliffTop);
    this.culture(g);

    g.fillStyle = BROWN;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `500 13px ${SANS}`;
    for (const l of topo.labels) turned(g, String(l.elevation), l.x, l.z, l.angle);
    this.crosses(g);
    g.restore();

    this.margin(g);
    g.restore();
  }

  private water(g: CanvasRenderingContext2D): void {
    const { stream, ponds } = this.model.topo;
    g.strokeStyle = BLUE;
    // The brook gathers width as it goes.
    const step = 6;
    for (let i = 0; i < stream.length - 1; i += step) {
      g.lineWidth = 2.6 + (i / stream.length) * 3;
      g.stroke(pathOf([stream.slice(i, i + step + 1)]));
    }
    for (const pond of ponds) {
      if (pond.id === 'vernal_pool') continue;
      const shore = pathOf([pond.points], true);
      g.fillStyle = WATER;
      g.fill(shore);
      g.lineWidth = 1.7;
      g.stroke(shore);
      const c = pond.points.reduce((s, p) => ({ x: s.x + p.x / pond.points.length, z: s.z + p.z / pond.points.length }), { x: 0, z: 0 });
      // Engraved water lines, closest at the shore.
      [0.9, 0.78, 0.63, 0.45].forEach((k, i) => {
        g.lineWidth = 0.75;
        g.globalAlpha = 0.62 - i * 0.12;
        g.stroke(pathOf([pond.points.map((p) => ({ x: c.x + (p.x - c.x) * k, z: c.z + (p.z - c.z) * k }))], true));
      });
      g.globalAlpha = 1;
    }
    // Falls: bars across the brook.
    const at = stream.findIndex((p) => p.z > FALL_Z);
    const p = stream[at];
    const q = stream[at + 3];
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const ux = (q.x - p.x) / l;
    const uz = (q.z - p.z) / l;
    g.lineWidth = 2;
    g.beginPath();
    for (const k of [-2.5, 2.5]) {
      g.moveTo(p.x + ux * k - uz * 8, p.z + uz * k + ux * 8);
      g.lineTo(p.x + ux * k + uz * 8, p.z + uz * k - ux * 8);
    }
    g.stroke();
    const tarn = ponds.find((o) => o.id === 'tarn')?.points[0];
    if (!tarn) return;
    g.fillStyle = BLUE;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `italic 13px ${SERIF}`;
    halo(g, 'Tarn', tarn.x + 8, tarn.z + 10);
  }

  private culture(g: CanvasRenderingContext2D): void {
    const { trails, evidence, station, topo, land } = this.model;
    g.save();
    g.lineCap = 'butt';
    // Old road: cased, and broken to show it is no longer kept up.
    g.strokeStyle = INK;
    g.lineWidth = 5.4;
    g.setLineDash([13, 4.5]);
    g.stroke(this.roads);
    g.setLineDash([]);
    g.strokeStyle = '#f6efda';
    g.lineWidth = 3.1;
    g.stroke(this.roads);
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.setLineDash([8.5, 5]);
    g.stroke(this.paths);
    g.lineCap = 'round';
    g.lineWidth = 2.6;
    g.setLineDash([0.01, 4.6]);
    g.stroke(this.walls);
    g.setLineDash([]);
    g.lineWidth = 0.7;
    g.stroke(this.walls);

    g.fillStyle = INK;
    g.lineWidth = 1.7;
    for (const c of trails.crossings) {
      const l = Math.hypot(c.b.x - c.a.x, c.b.z - c.a.z);
      const ux = (c.b.x - c.a.x) / l;
      const uz = (c.b.z - c.a.z) / l;
      const mx = (c.a.x + c.b.x) / 2;
      const mz = (c.a.z + c.b.z) / 2;
      g.beginPath();
      if (c.kind === 'bridge') {
        for (const s of [-1, 1]) {
          const ox = -uz * 4 * s;
          const oz = ux * 4 * s;
          g.moveTo(mx - ux * 11 + ox * 1.9, mz - uz * 11 + oz * 1.9);
          g.lineTo(mx - ux * 7.5 + ox, mz - uz * 7.5 + oz);
          g.lineTo(mx + ux * 7.5 + ox, mz + uz * 7.5 + oz);
          g.lineTo(mx + ux * 11 + ox * 1.9, mz + uz * 11 + oz * 1.9);
        }
        g.stroke();
      } else {
        for (let k = -7; k <= 7; k += 3.5) {
          g.moveTo(mx + ux * k + 1.3, mz + uz * k);
          g.arc(mx + ux * k, mz + uz * k, 1.3, 0, 7);
        }
        g.fill();
      }
      g.font = `italic 12.5px ${SANS}`;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      halo(g, c.kind === 'bridge' ? 'Footbridge' : 'Ford', mx - 15, mz + 13);
    }
    for (const e of evidence) if (e.id === 'cellar_hole' || e.id === 'sugarhouse_ruin') ruin(g, e.x - 4.5, e.z - 4.5);

    // The field station, with its flag.
    g.fillRect(station.x - 5.5, station.z - 5.5, 11, 11);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(station.x, station.z - 5);
    g.lineTo(station.x, station.z - 21);
    g.stroke();
    g.beginPath();
    g.moveTo(station.x, station.z - 21);
    g.lineTo(station.x + 11, station.z - 17.5);
    g.lineTo(station.x, station.z - 14);
    g.fill();
    g.font = `15.5px ${SANS}`;
    g.textAlign = 'left';
    halo(g, 'Field Station', station.x + 14, station.z - 6);

    // The mountain as a surveyed point; lesser tops and forks in the path as spot heights.
    topo.summits.slice(0, 7).forEach((s, i) => {
      if (Math.max(Math.abs(s.x), Math.abs(s.z)) > topo.half - 25) return;
      if (i > 0) return spot(g, s.x, s.z, s.elevation);
      g.lineWidth = 1.9;
      g.beginPath();
      g.moveTo(s.x, s.z - 9);
      g.lineTo(s.x + 8.5, s.z + 6);
      g.lineTo(s.x - 8.5, s.z + 6);
      g.closePath();
      g.stroke();
      g.beginPath();
      g.arc(s.x, s.z + 1, 1.5, 0, 7);
      g.fill();
      g.font = `16px ${SANS}`;
      halo(g, String(s.elevation), s.x + 13, s.z);
    });
    for (const n of trails.nodes) if (n.kind === 'junction') spot(g, n.x, n.z, land.elevationM(n.x, n.z));
    g.restore();
  }

  /** Faint crosses every 200 m, for judging distance by eye. */
  private crosses(g: CanvasRenderingContext2D): void {
    g.strokeStyle = 'rgba(40, 36, 32, 0.42)';
    g.lineWidth = 0.7;
    g.beginPath();
    for (let x = -600; x <= 600; x += 200) {
      for (let z = -600; z <= 600; z += 200) {
        g.moveTo(x - 5, z);
        g.lineTo(x + 5, z);
        g.moveTo(x, z - 5);
        g.lineTo(x, z + 5);
      }
    }
    g.stroke();
  }

  // ---------------------------------------------------------------- margin

  private margin(g: CanvasRenderingContext2D): void {
    const h = this.model.topo.half;
    g.strokeStyle = INK;
    g.fillStyle = INK;
    g.lineWidth = 1.8;
    g.strokeRect(-h, -h, h * 2, h * 2);
    g.lineWidth = 0.7;
    g.strokeRect(-h - 6, -h - 6, h * 2 + 12, h * 2 + 12);
    // Black and white bar round the neatline, 100 m to a block.
    for (let a = -750; a < 750; a += 200) {
      g.fillRect(a, -h - 6, 100, 6);
      g.fillRect(a, h, 100, 6);
      g.fillRect(-h - 6, a, 6, 100);
      g.fillRect(h, a, 6, 100);
    }
    g.font = `11.5px ${SANS}`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    for (let v = -600; v <= 600; v += 200) {
      const s = String(v + 800);
      g.fillText(s, v, -h - 15);
      g.fillText(s, v, h + 16);
      turned(g, s, -h - 16, v, -Math.PI / 2);
      turned(g, s, h + 16, v, Math.PI / 2);
    }

    g.textBaseline = 'alphabetic';
    g.letterSpacing = '6px';
    g.font = `600 33px ${SERIF}`;
    g.fillText('FIELD STATION QUADRANGLE', 3, -h - 46);
    g.letterSpacing = '1.6px';
    g.font = `15px ${SANS}`;
    g.textAlign = 'left';
    g.fillText('NORTHERN NEW ENGLAND', -h, -h - 62);
    g.textAlign = 'right';
    g.fillText('EDITION OF 1961', h, -h - 62);
    g.letterSpacing = '0px';
    g.font = `italic 14px ${SERIF}`;
    g.fillText('Paths walked and corrected 1983', h, -h - 43);
    g.textAlign = 'left';
    g.fillText('Topographic, one sheet', -h, -h - 43);

    const top = h + 52;
    g.font = `13px ${SANS}`;
    [
      'Surveyed on foot by plane table and aneroid.', 'Heights in metres above the sea, as the', 'altimeter reads them on a settled day.', 'Figures in the border are metres; crosses',
      'on the map stand 200 metres apart.', '', 'Green shows closed forest; dots, dwarf trees', 'near the treeline. White is open ground.',
    ].forEach((s, i) => g.fillText(s, -h, top + i * 18));

    this.declination(g, -h + 378, top + 162);
    this.scales(g, -30, top + 4);
    this.legend(g, h - 300, top - 2);
  }

  private declination(g: CanvasRenderingContext2D, x: number, z: number): void {
    const len = 142;
    const a = (DECLINATION * Math.PI) / 180;
    const degrees = `${Math.abs(DECLINATION)}°`;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, z);
    g.lineTo(x, z - len);
    g.moveTo(x, z);
    g.lineTo(x + Math.sin(a) * len, z - Math.cos(a) * len);
    g.stroke();
    // Half an arrowhead for the needle and a star for the pole, as such diagrams are drawn.
    g.save();
    g.translate(x + Math.sin(a) * len, z - Math.cos(a) * len);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, -4);
    g.lineTo(-5, 11);
    g.lineTo(0, 9);
    g.fill();
    g.restore();
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 3.6 : 9;
      g.lineTo(x + Math.sin((i * Math.PI) / 5) * r, z - len - 10 - Math.cos((i * Math.PI) / 5) * r);
    }
    g.fill();
    g.lineWidth = 1;
    g.beginPath();
    g.arc(x, z, 88, -Math.PI / 2 + a, -Math.PI / 2);
    g.stroke();
    g.textAlign = 'center';
    g.font = `15px ${SANS}`;
    g.fillText('MN', x + Math.sin(a) * (len + 20) - 3, z - Math.cos(a) * (len + 20) + 5);
    g.font = `13px ${SANS}`;
    g.fillText(degrees, x + Math.sin(a / 2) * 104, z - Math.cos(a / 2) * 104 + 4);
    g.font = `italic 12.5px ${SERIF}`;
    g.fillText('True north (star) and', x, z + 19);
    g.fillText(`magnetic north, ${degrees} west`, x, z + 35);
  }

  private scales(g: CanvasRenderingContext2D, x: number, z: number): void {
    g.textAlign = 'center';
    const bar = (y: number, unit: number, count: number, name: string) => {
      const x0 = x - (unit * count) / 2;
      g.lineWidth = 1.1;
      g.strokeRect(x0, y, unit * count, 7);
      for (let i = 0; i < count; i += 2) g.fillRect(x0 + i * unit, y, unit, 7);
      // One block again in fifths, to the left of zero.
      g.strokeRect(x0 - unit, y, unit, 7);
      for (let i = 0; i < 5; i += 2) g.fillRect(x0 - unit + (i * unit) / 5, y, unit / 5, 7);
      g.font = `12.5px ${SANS}`;
      for (let i = -1; i <= count; i++) g.fillText(String(Math.abs(i) * 100), x0 + i * unit, y - 6);
      g.textAlign = 'left';
      g.font = `italic 13px ${SERIF}`;
      g.fillText(name, x0 + unit * count + 13, y + 9);
      g.textAlign = 'center';
    };
    bar(z + 8, 100, 3, 'metres');
    bar(z + 52, 100 * PACE_M, 2, 'paces');
    g.font = `12.5px ${SANS}`;
    g.fillText('A pace is two steps: count each time the same foot lands.', x, z + 84);
    g.font = `600 14px ${SANS}`;
    g.letterSpacing = '1.4px';
    g.fillText(`CONTOUR INTERVAL ${CONTOUR_INTERVAL} METRES`, x, z + 118);
    g.letterSpacing = '0px';
    g.font = `12.5px ${SANS}`;
    g.fillText(`Every ${CONTOUR_INTERVAL * INDEX_EVERY} metres the line is heavier and carries its height.`, x, z + 136);
  }

  private legend(g: CanvasRenderingContext2D, x: number, z: number): void {
    const rows: Array<[string, (x: number, y: number) => void]> = [
      ['Footpath', (a, y) => sample(g, INK, 2, [8.5, 5], a, y)],
      ['Old haul road', (a, y) => {
        sample(g, INK, 5.4, [13, 4.5], a, y);
        sample(g, PAPER, 3.1, [], a, y);
      }],
      ['Stone wall', (a, y) => {
        sample(g, INK, 0.7, [], a, y);
        sample(g, INK, 2.6, [0.01, 4.6], a, y);
      }],
      ['Cliff, ticks downhill', (a, y) => {
        sample(g, ROCK, 2.2, [], a, y - 3);
        g.strokeStyle = ROCK;
        g.lineWidth = 1.1;
        g.beginPath();
        for (let k = 1; k < 44; k += 3.6) {
          g.moveTo(a + k, y - 3);
          g.lineTo(a + k, y + 3.5 + rnd(k) * 2);
        }
        g.stroke();
      }],
      ['Brook, with falls', (a, y) => {
        sample(g, BLUE, 3.4, [], a, y);
        g.strokeStyle = BLUE;
        g.lineWidth = 2;
        g.beginPath();
        for (const k of [20, 25]) {
          g.moveTo(a + k, y - 6);
          g.lineTo(a + k, y + 6);
        }
        g.stroke();
      }],
      ['Bog or marsh', (a, y) => {
        const p = new Path2D();
        for (const c of [10, 33]) tuft(p, a + c, y + 3);
        g.strokeStyle = BLUE;
        g.lineWidth = 1;
        g.stroke(p);
      }],
      ['Ruin or cellar', (a, y) => {
        g.strokeStyle = INK;
        ruin(g, a + 17, y - 4.5);
      }],
    ];
    g.textAlign = 'left';
    g.font = `13px ${SANS}`;
    rows.forEach(([label, draw], i) => {
      const y = z + i * 23;
      draw(x + 8, y - 4);
      g.fillStyle = INK;
      g.fillText(label, x + 68, y);
    });
    const colors = [...new Set(this.model.trails.trails.flatMap((t) => (t.blaze ? [t.blaze] : [])))];
    g.font = `italic 12.5px ${SERIF}`;
    g.fillText(`Paths are blazed on trees in ${colors.length > 1 ? `${colors.slice(0, -1).join(', ')} or ${colors[colors.length - 1]}` : colors[0]},`, x, z + 166);
    g.fillText('and marked by cairns where there are no trees.', x, z + 182);
  }

  // ---------------------------------------------------------------- pencil

  pencilStyle(g: CanvasRenderingContext2D, color: PencilColor = 'graphite'): CanvasPattern | string {
    let tile = this.pencils.get(color);
    if (!tile) this.pencils.set(color, (tile = graphiteTile(color)));
    const p = g.createPattern(tile, 'repeat');
    p?.setTransform(new DOMMatrix().scale(0.42));
    return p ?? PENCIL;
  }

  /** A line as a hand draws it: not quite straight, and gone over twice. */
  scrawl(g: CanvasRenderingContext2D, pts: readonly Pt[], width: number, seed: number, color: PencilColor = 'graphite', wobble = 1): void {
    g.save();
    g.strokeStyle = this.pencilStyle(g, color);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const pass of [0, 1]) {
      g.globalAlpha = pass ? 0.45 : 0.92;
      g.lineWidth = width * (pass ? 0.7 : 1);
      g.beginPath();
      let run = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[i];
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        const n = Math.max(1, Math.ceil(l / 9));
        for (let k = i ? 1 : n; k <= n; k++) {
          run += l / n;
          const x = a.x + ((b.x - a.x) * k) / n + (fbm(run * 0.045 + pass * 9, seed) - 0.47) * 2.2 * wobble;
          const z = a.z + ((b.z - a.z) * k) / n + (fbm(run * 0.045 + pass * 9, seed + 40) - 0.47) * 2.2 * wobble;
          if (i === 0) g.moveTo(x, z);
          else g.lineTo(x, z);
        }
      }
      g.stroke();
    }
    g.restore();
  }

  write(g: CanvasRenderingContext2D, s: string, x: number, z: number, size: number, tilt = 0, align: CanvasTextAlign = 'left', color: PencilColor = 'graphite'): void {
    g.save();
    g.translate(x, z);
    g.rotate((tilt * Math.PI) / 180);
    g.font = `${size}px ${HAND}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    // Clears the contours a little, as a rubber does before writing.
    g.strokeStyle = 'rgba(238, 232, 206, 0.34)';
    g.lineWidth = size * 0.3;
    g.lineJoin = 'round';
    g.strokeText(s, 0, 0);
    const lead = this.pencilStyle(g, color);
    g.fillStyle = lead;
    g.fillText(s, 0, 0);
    g.lineWidth = size * 0.018;
    g.strokeStyle = lead;
    g.strokeText(s, 0, 0);
    g.restore();
  }

  /** The pool the surveyors missed, because it is not always there. She did not. */
  private paintPool(g: CanvasRenderingContext2D, revealed: ReadonlySet<PlaceId>): void {
    const { land, topo } = this.model;
    const pool = topo.ponds.find((p) => p.id === 'vernal_pool');
    if (!pool || !revealed.has('vernal')) return;
    const v = land.place('vernal');
    this.scrawl(g, pool.points, 1.5, 5);
    for (let k = -4; k <= 4; k += 2) this.scrawl(g, [{ x: v.x - 7 + Math.abs(k), z: v.z + k }, { x: v.x + 7 - Math.abs(k), z: v.z + k }], 0.9, k + 9);
  }

  private paintQuery(g: CanvasRenderingContext2D, id: PlaceId, size: number): void {
    const q = QUERIES[id];
    if (!q) return;
    const p = this.model.land.place(id);
    this.write(g, '?', p.x + q[0], p.z + q[1], size, rnd(q[0]) * 20 - 10, 'center');
  }

  /**
   * Her names lettered large enough to read on a reduced copy of the sheet. Each goes as near to where she wrote it
   * as the others leave room for. `words` is what to write; `within` is the part of the sheet on show.
   * Without `revealed` the copy is a small one: no queries, and only the names that fit.
   */
  letterNames(g: CanvasRenderingContext2D, revealed: ReadonlySet<PlaceId> | null, words: ReadonlyMap<PlaceId, string>, taken: ReadonlyArray<[number, number, number, number]>, size: number, within: { left: number; right: number; top: number; bottom: number }): Map<PlaceId, NameBox> {
    const { land } = this.model;
    const boxes = [...taken];
    const out = new Map<PlaceId, NameBox>();
    if (revealed) {
      this.paintPool(g, revealed);
      for (const p of land.places) if (!revealed.has(p.id)) this.paintQuery(g, p.id, size * 1.3);
    }
    g.save();
    g.font = `${size}px ${HAND}`;
    const gap = size * 0.85;
    for (const p of land.places) {
      const text = words.get(p.id);
      if (!text || p.x < within.left || p.x > within.right || p.z < within.top || p.z > within.bottom) continue;
      const w = g.measureText(text).width;
      const spots: Array<[number, number]> = [];
      for (const k of [1, 1.8, 2.8]) {
        const sides: Array<[number, number]> = [[p.x + gap * 1.5 * k, p.z], [p.x - gap * 1.1 * k - w, p.z], [p.x - w / 2, p.z - gap * 1.25 * k], [p.x - w / 2, p.z + gap * 1.25 * k], [p.x + gap * k, p.z - gap * k], [p.x + gap * k, p.z + gap * k], [p.x - gap * k - w, p.z - gap * k], [p.x - gap * k - w, p.z + gap * k]];
        if (NAMES[p.id].align === 'right') sides.unshift(sides[1]);
        spots.push(...sides);
      }
      const free = ([x, z]: [number, number]) => x > within.left && x + w < within.right && z - size * 0.7 > within.top && z + size * 0.7 < within.bottom && boxes.every(([l, t, rr, b]) => x > rr || x + w < l || z - size * 0.5 > b || z + size * 0.5 < t);
      const spot = spots.find(free) ?? (revealed ? spots[0] : null);
      if (!spot) continue;
      const [x, z] = spot;
      boxes.push([x, z - size * 0.5, x + w, z + size * 0.5]);
      this.write(g, text, x, z, size, NAMES[p.id].tilt * 0.4);
      out.set(p.id, { x, z, w, size, tilt: NAMES[p.id].tilt * 0.4, align: 'left' });
    }
    g.restore();
    return out;
  }

  /** What the last naturalist wrote: names only for places the player has learned of. */
  paintMaren(g: CanvasRenderingContext2D, revealed: ReadonlySet<PlaceId>, visited: ReadonlySet<PlaceId>): void {
    const { land, topo } = this.model;
    this.paintPool(g, revealed);
    this.names.clear();
    for (const p of land.places) {
      const n = NAMES[p.id];
      if (revealed.has(p.id)) {
        const x = p.x + n.dx;
        const z = p.z + n.dz;
        const inset = n.align === 'left' ? 4 : n.align === 'right' ? -4 : 0;
        const name = p.name.replace(/^The /, '');
        this.write(g, name, x, z, 24, n.tilt, n.align);
        g.font = `24px ${HAND}`;
        this.names.set(p.id, { x, z, w: g.measureText(name).width, size: 24, tilt: n.tilt, align: n.align });
        if (visited.has(p.id)) this.write(g, n.note, x + inset, z + 25, 14.5, n.tilt, n.align);
      } else this.paintQuery(g, p.id, 30);
    }
    this.write(g, 'Lost? Walk till you strike the brook, then follow it.  M.T.', -topo.half + 4, topo.half + 276, 20, -1);
  }

  /** Folds, stains and handling, over everything else on the sheet. */
  paintWear(g: CanvasRenderingContext2D): void {
    const { left, right, top, bottom } = SHEET;
    const w = right - left;
    const h = bottom - top;
    g.save();
    g.clip(this.outline);
    g.drawImage(this.rub, left, top, w, h);
    g.globalCompositeOperation = 'multiply';
    const tile = g.createPattern(this.paper, 'repeat')!;
    tile.setTransform(new DOMMatrix().scale(0.95));
    g.fillStyle = tile;
    g.fillRect(left, top, w, h);

    // Handled edges and a long, uneven yellowing.
    const edge = g.createRadialGradient(20, 60, h * 0.36, 0, 80, h * 0.72);
    edge.addColorStop(0, 'rgba(255,255,255,0)');
    edge.addColorStop(0.7, 'rgba(178,128,66,0.1)');
    edge.addColorStop(1, 'rgba(120,76,34,0.36)');
    g.fillStyle = edge;
    g.fillRect(left, top, w, h);
    const stain = (x: number, z: number, r: number, a: number) => {
      const s = g.createRadialGradient(x, z, r * 0.2, x, z, r);
      s.addColorStop(0, `rgba(160,108,52,${a * 0.6})`);
      s.addColorStop(0.86, `rgba(160,108,52,${a})`);
      s.addColorStop(1, 'rgba(160,108,52,0)');
      g.fillStyle = s;
      g.fillRect(x - r, z - r, r * 2, r * 2);
    };
    stain(620, 640, 190, 0.09);
    stain(690, 560, 120, 0.07);
    stain(-560, -760, 150, 0.07);
    stain(-770, 330, 130, 0.08);
    // Someone's mug.
    g.strokeStyle = 'rgba(122, 76, 34, 0.2)';
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 1.72 + 0.6;
      g.lineWidth = 2 + fbm(i * 0.3, 2) * 6;
      g.globalAlpha = Math.min(1, 0.35 + fbm(i * 0.22, 7) * 0.9);
      g.beginPath();
      g.arc(612, 962, 62 + fbm(i * 0.2, 3) * 2, a, a + 0.13);
      g.stroke();
    }
    g.globalAlpha = 1;

    // Each panel tilts its own way, so each takes the light differently.
    const shade = (along: 'x' | 'z', a: number, b: number, dark: number, flip: boolean, cross0: number, cross1: number) => {
      const s = along === 'x' ? g.createLinearGradient(a, 0, b, 0) : g.createLinearGradient(0, a, 0, b);
      const at = (k: number) => (flip ? 1 - k : k);
      s.addColorStop(at(0), `rgba(84, 58, 28, ${dark})`);
      s.addColorStop(at(0.17), `rgba(84, 58, 28, ${dark * 0.4})`);
      s.addColorStop(at(1), 'rgba(84, 58, 28, 0)');
      g.fillStyle = s;
      if (along === 'x') g.fillRect(a, cross0, b - a, cross1 - cross0);
      else g.fillRect(cross0, a, cross1 - cross0, b - a);
    };
    const xs = [left, ...FOLDS.x, right];
    const zs = [top, ...FOLDS.z, bottom];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) shade('x', xs[i], xs[i + 1], 0.17, (i + j) % 2 === 1, zs[j], zs[j + 1]);
    for (let j = 0; j < zs.length - 1; j++) shade('z', zs[j], zs[j + 1], 0.12, j % 2 === 0, left, right);
    const crease = (x0: number, z0: number, x1: number, z1: number) => {
      const v = x0 === x1;
      for (const [mode, style, off] of [['multiply', 'rgba(86, 60, 32, 0.34)', 0], ['source-over', 'rgba(255, 249, 230, 0.42)', 1.7]] as const) {
        g.globalCompositeOperation = mode;
        g.strokeStyle = style;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x0 + (v ? off : 0), z0 + (v ? 0 : off));
        g.lineTo(x1 + (v ? off : 0), z1 + (v ? 0 : off));
        g.stroke();
      }
    };
    for (const x of FOLDS.x) crease(x, top, x, bottom);
    for (const z of FOLDS.z) crease(left, z, right, z);
    g.restore();
  }
}

// ------------------------------------------------------------------ symbols

function turned(g: CanvasRenderingContext2D, s: string, x: number, z: number, angle: number): void {
  g.save();
  g.translate(x, z);
  g.rotate(angle);
  g.fillText(s, 0, 0);
  g.restore();
}

/** Whether a point lies on a lettered name, or on the note under it. */
export function onName(b: NameBox, p: Pt): boolean {
  const a = (-b.tilt * Math.PI) / 180;
  const dx = p.x - b.x;
  const dz = p.z - b.z;
  const x = dx * Math.cos(a) - dz * Math.sin(a) + (b.align === 'right' ? b.w : b.align === 'center' ? b.w / 2 : 0);
  const z = dx * Math.sin(a) + dz * Math.cos(a);
  return x > -4 && x < b.w + 4 && z > -b.size * 0.7 && z < b.size * 1.5;
}

/** Lettering with the other plates cut away behind it. */
export function halo(g: CanvasRenderingContext2D, s: string, x: number, z: number): void {
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(240, 232, 206, 0.8)';
  g.lineWidth = 3.6;
  g.strokeText(s, x, z);
  g.restore();
  g.fillText(s, x, z);
}

function spot(g: CanvasRenderingContext2D, x: number, z: number, elevation: number): void {
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x - 3, z - 3);
  g.lineTo(x + 3, z + 3);
  g.moveTo(x + 3, z - 3);
  g.lineTo(x - 3, z + 3);
  g.stroke();
  g.font = `12px ${SANS}`;
  g.textAlign = 'left';
  halo(g, String(elevation), x + 7, z + 1);
}

function tuft(path: Path2D, x: number, z: number): void {
  path.moveTo(x - 8, z);
  path.lineTo(x + 8, z);
  for (const k of [-4, -2, 0, 2, 4]) {
    path.moveTo(x + k * 0.8, z - 1);
    path.lineTo(x + k * 1.25, z - 6.2 + Math.abs(k) * 0.6);
  }
}

function ruin(g: CanvasRenderingContext2D, x: number, z: number): void {
  g.setLineDash([2.4, 1.7]);
  g.lineWidth = 1.5;
  g.strokeRect(x, z, 9, 9);
  g.setLineDash([]);
}

function sample(g: CanvasRenderingContext2D, color: string, width: number, dash: number[], x: number, y: number): void {
  g.save();
  g.lineCap = dash[0] === 0.01 ? 'round' : 'butt';
  g.strokeStyle = color;
  g.lineWidth = width;
  g.setLineDash(dash);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + 44, y);
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ paper

function wornEdge(): Path2D {
  const { left, right, top, bottom } = SHEET;
  const pts: Pt[] = [];
  const side = (x0: number, z0: number, x1: number, z1: number, seed: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(l / 9);
    // Inward.
    const nx = -(z1 - z0) / l;
    const nz = (x1 - x0) / l;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      // Frayed a little everywhere, nicked where the folds meet the edge, blunt at the corners.
      const fold = Math.min(...(x0 === x1 ? FOLDS.z.map((f) => Math.abs(z - f)) : FOLDS.x.map((f) => Math.abs(x - f))));
      const nick = Math.max(0, 1 - fold / 13) * (5 + rnd(seed + i) * 5);
      const corner = Math.max(0, 1 - Math.min(i, n - i) / 2.5) * 6;
      const w = Math.max(0, (fbm(i * 0.31, seed) - 0.3) * 5 + rnd(i * 1.7 + seed) * 1.1 + nick + corner);
      pts.push({ x: x + nx * w, z: z + nz * w });
    }
  };
  side(left, top, right, top, 1);
  side(right, top, right, bottom, 2);
  side(right, bottom, left, bottom, 3);
  side(left, bottom, left, top, 4);
  return pathOf([pts], true);
}

/** Pale patches where decades of folding have rubbed the ink away. */
function rubMask(): HTMLCanvasElement {
  const s = 0.75;
  const [c, g] = canvasOf(Math.ceil((SHEET.right - SHEET.left) * s), Math.ceil((SHEET.bottom - SHEET.top) * s));
  g.scale(s, s);
  g.translate(-SHEET.left, -SHEET.top);
  const blot = (x: number, z: number, r: number, a: number) => {
    const k = g.createRadialGradient(x, z, 0, x, z, r);
    k.addColorStop(0, `rgba(246,238,216,${a})`);
    k.addColorStop(1, 'rgba(246,238,216,0)');
    g.fillStyle = k;
    g.fillRect(x - r, z - r, r * 2, r * 2);
  };
  const crease = (x0: number, z0: number, x1: number, z1: number, seed: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0);
    const v = x0 === x1;
    for (let d = 0; d < l; d += 2.2) {
      const wear = Math.max(0, fbm(d * 0.012, seed) - 0.3) * 1.9;
      const off = (rnd(d + seed) - 0.5) * 4.5;
      blot(v ? x0 + off : x0 + d, v ? z0 + d : z0 + off, 1.6 + rnd(d * 2.1 + seed) * 3.6, Math.min(1, wear * (0.35 + rnd(d * 3 + seed) * 0.5)));
    }
  };
  FOLDS.x.forEach((x, i) => crease(x, SHEET.top, x, SHEET.bottom, i * 7 + 3));
  FOLDS.z.forEach((z, i) => crease(SHEET.left, z, SHEET.right, z, i * 5 + 31));
  for (const x of FOLDS.x) for (const z of FOLDS.z) for (let i = 0; i < 26; i++) blot(x + (rnd(i * 3 + x) - 0.5) * 24, z + (rnd(i * 5 + z) - 0.5) * 24, 3 + rnd(i + x + z) * 8, 0.45);
  return c;
}
