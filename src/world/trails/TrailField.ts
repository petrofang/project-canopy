import * as THREE from 'three/webgpu';
import type { PlacedEvidence } from '../../nature/EvidencePlan';
import type { TreeIndex } from '../../nature/ForestPlan';
import type { Pt } from '../../nature/Topo';
import { planBlazes, planTrails, type TrailNetwork, type TrailSign, type Trunk } from '../../nature/Trails';
import type { TerrainMesh } from '../TerrainMesh';
import type { ForestRenderer } from '../trees/ForestRenderer';
import { buildBlazes, type PaintedTree } from './Blazes';
import { DrawnGround, treadGeometry, treadMaterial } from './Tread';
import { DECK_HALF, DECK_LAP, DECK_RISE, PLANK_RISE, STONE_TOP, SignLettering, buildBogBridge, buildBridge, buildCairn, buildSign, buildSteppingStones } from './TrailModels';

/** Trail points (about 2 m each) per strip of tread. */
const STRIP = 22;
/** Distance (m) within which each kind of thing is drawn. */
const SEE = { tread: 65, sign: 90, cairn: 170, crossing: 120, plank: 60 };
const KEEP = 30;
/** Trunk radius (m) of a full-grown tree, as the player's own collisions have it. */
const TRUNK = 0.34;
const FULL_HEIGHT = 20;

interface Piece {
  x: number;
  z: number;
  see: number;
  build: () => THREE.Object3D;
  object: THREE.Object3D | null;
}

/** A raised way to walk: a bridge deck, a line of stones, a plank. Heights are of its surface at each end. */
interface Deck {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ya: number;
  yb: number;
  half: number;
  /** Metres over which the ends come down to the ground, and the sides (0 = a sheer drop). */
  ramp: number;
  side: number;
}

const trunks = (trees: TreeIndex) => (x: number, z: number, r: number): Trunk[] => trees.near(x, z, r).map((t) => ({ x: t.x, z: t.z, radius: TRUNK * t.scale, height: FULL_HEIGHT * t.scale }));

const courseOf = (terrain: TerrainMesh): Pt[] => terrain.centerline.map((p) => ({ x: p.x, z: p.y }));

/** Plans the paths from the station to the known places, weaving between the trees that stand there. */
export const layTrails = (terrain: TerrainMesh, evidence: readonly PlacedEvidence[], trees: TreeIndex, station: Pt): TrailNetwork =>
  planTrails(terrain.land, { station, course: courseOf(terrain), evidence, trunksNear: trunks(trees) });

export interface TrailSetting {
  terrain: TerrainMesh;
  network: TrailNetwork;
  station: Pt;
  trees: TreeIndex;
  forest: ForestRenderer;
}

/** The old paths on the ground: tread, paint, signs, cairns and the ways over water. */
export class TrailField {
  readonly group = new THREE.Group();
  readonly network: TrailNetwork;
  readonly station: Pt;
  readonly course: readonly Pt[];
  private readonly terrain: TerrainMesh;
  private readonly pieces: Piece[] = [];
  private readonly decks: Deck[] = [];
  private readonly readable: Array<{ sign: TrailSign; x: number; y: number; z: number; radius: number }> = [];
  private readonly solid: Array<{ x: number; z: number; radius: number }> = [];

  constructor({ terrain, network, station, trees, forest }: TrailSetting) {
    this.terrain = terrain;
    this.station = { x: station.x, z: station.z };
    this.course = courseOf(terrain);
    const { land } = terrain;
    this.network = network;
    this.group.name = 'trails';

    const ground = new DrawnGround(land);
    for (const t of this.network.trails) {
      for (let i = 0; i < t.points.length - 1; i += STRIP) {
        const to = Math.min(t.points.length - 1, i + STRIP);
        const mid = t.points[Math.floor((i + to) / 2)];
        this.pieces.push({
          x: mid.x, z: mid.z, see: SEE.tread, object: null,
          build: () => {
            const mesh = new THREE.Mesh(treadGeometry(land, ground, t, i, to), treadMaterial());
            ground.forget();
            mesh.receiveShadow = true;
            mesh.name = 'tread';
            // Before other see-through things, which stand on it.
            mesh.renderOrder = -1;
            return mesh;
          },
        });
      }
    }
    const place = (x: number, z: number, see: number, make: (ground: (dx: number, dz: number) => number) => THREE.Object3D) => {
      const y = land.height(x, z);
      this.pieces.push({
        x, z, see, object: null,
        build: () => {
          const o = make((dx, dz) => land.height(x + dx, z + dz) - y);
          o.position.set(x, y, z);
          return o;
        },
      });
    };
    this.network.signs.forEach((s, i) => {
      place(s.x, s.z, SEE.sign, (g) => buildSign(s, 31 + i, g));
      const n = s.boards.length;
      this.readable.push({ sign: s, x: s.x, y: land.height(s.x, s.z) + 1.72 - (n - 1) * 0.09, z: s.z, radius: 0.5 + n * 0.06 });
      this.solid.push({ x: s.x, z: s.z, radius: 0.12 });
    });
    if (this.network.signs.length) this.group.add(new SignLettering(this.network.signs, (x, z) => land.height(x, z)).mesh);
    for (const c of this.network.cairns) {
      place(c.x, c.z, SEE.cairn, (g) => buildCairn(c, g));
      this.solid.push({ x: c.x, z: c.z, radius: 0.4 });
    }
    for (const c of this.network.crossings) {
      place(c.a.x, c.a.z, SEE.crossing, (g) => (c.kind === 'bridge' ? buildBridge(c, g) : buildSteppingStones(c, g)));
      const lap = c.kind === 'bridge' ? DECK_LAP : 0;
      const l = Math.hypot(c.b.x - c.a.x, c.b.z - c.a.z);
      const ux = ((c.b.x - c.a.x) / l) * lap;
      const uz = ((c.b.z - c.a.z) / l) * lap;
      this.decks.push({
        ax: c.a.x - ux, az: c.a.z - uz, bx: c.b.x + ux, bz: c.b.z + uz,
        ya: c.kind === 'bridge' ? c.ya + DECK_RISE : c.water + STONE_TOP, yb: c.kind === 'bridge' ? c.yb + DECK_RISE : c.water + STONE_TOP,
        half: c.kind === 'bridge' ? DECK_HALF : 0.5, ramp: 0.9, side: c.kind === 'bridge' ? 0 : 0.5,
      });
    }
    this.network.bogBridges.forEach((b, i) => {
      place(b.a.x, b.a.z, SEE.plank, (g) => buildBogBridge(b, 500 + i, g));
      this.decks.push({ ax: b.a.x, az: b.a.z, bx: b.b.x, bz: b.b.z, ya: land.height(b.a.x, b.a.z) + PLANK_RISE, yb: land.height(b.b.x, b.b.z) + PLANK_RISE, half: 0.24, ramp: 0.3, side: 0.26 });
    });

    const painted = new Map<string, PaintedTree>();
    for (const t of forest.trees) painted.set(`${t.x.toFixed(2)},${t.z.toFixed(2)}`, { x: t.x, z: t.z, matrix: t.matrix, bark: t.meshes.tiers[0][0].geometry });
    const blazes = buildBlazes(planBlazes(this.network, trunks(trees)), painted);
    if (blazes) this.group.add(blazes);
  }

  /** How worn the ground is by feet (0 – 1), for terrain, litter and plants that should give way to the path. */
  treadAt(x: number, z: number): number {
    return this.network.treadAt(x, z);
  }

  /** Shows what is near and builds at most one new piece per call. Returns whether any are still to be built. */
  update(x: number, z: number): boolean {
    let next: Piece | null = null;
    let nearest = Infinity;
    for (const p of this.pieces) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (p.object) {
        p.object.visible = d < p.see;
        if (d > p.see + KEEP) {
          this.group.remove(p.object);
          // Materials are shared; the geometry is this piece's own.
          p.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
          p.object = null;
        }
      } else if (d < p.see && d < nearest) {
        nearest = d;
        next = p;
      }
    }
    if (!next) return false;
    next.object = next.build();
    this.group.add(next.object);
    return true;
  }

  /** The sign being looked at from close enough, and from the side it was written on. */
  signInView(camera: THREE.Camera, reach = 6.5): TrailSign | null {
    const m = camera.matrixWorld.elements;
    let best: TrailSign | null = null;
    let bestOff = Infinity;
    for (const r of this.readable) {
      const dx = r.x - m[12];
      const dy = r.y - m[13];
      const dz = r.z - m[14];
      const d = Math.hypot(dx, dy, dz);
      if (d > reach || d < 0.2) continue;
      const f = (r.sign.faces * Math.PI) / 180;
      if (-dx * Math.sin(f) + dz * Math.cos(f) < 0.15 * d) continue;
      const along = -(dx * m[8] + dy * m[9] + dz * m[10]);
      if (along <= 0) continue;
      const off = Math.sqrt(Math.max(0, d * d - along * along));
      if (off < r.radius + 0.12 * d * 0.5 && off < bestOff) {
        bestOff = off;
        best = r.sign;
      }
    }
    return best;
  }

  /** Posts and cairns near a point, for collisions. */
  obstacles(x: number, z: number): Array<{ x: number; z: number; radius: number }> {
    return this.solid.filter((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < 9);
  }

  /** Height of a bridge, stone or plank underfoot, or null where there is only ground. */
  deckAt(x: number, z: number): number | null {
    for (const d of this.decks) {
      const lx = d.bx - d.ax;
      const lz = d.bz - d.az;
      if (Math.abs(x - (d.ax + d.bx) / 2) > 7 || Math.abs(z - (d.az + d.bz) / 2) > 7) continue;
      const l = Math.hypot(lx, lz);
      const along = ((x - d.ax) * lx + (z - d.az) * lz) / l;
      const off = Math.abs((x - d.ax) * lz - (z - d.az) * lx) / l;
      const past = Math.max(0, -along, along - l);
      if (past > d.ramp || off > d.half + d.side) continue;
      const deck = d.ya + (d.yb - d.ya) * Math.min(1, Math.max(0, along / l));
      const k = Math.max(past / d.ramp, d.side ? Math.max(0, off - d.half) / d.side : 0);
      if (k === 0) return deck;
      const under = this.terrain.groundAt(x, z);
      return deck + (under - deck) * k;
    }
    return null;
  }

  /** The terrain as feet find it: the same ground, with the bridges, stones and planks to stand on. */
  footing(): TerrainMesh {
    const { terrain } = this;
    const walked = Object.create(terrain) as TerrainMesh;
    walked.groundAt = (x, z) => this.deckAt(x, z) ?? terrain.groundAt(x, z);
    walked.waterSurfaceAt = (x, z) => {
      const water = terrain.waterSurfaceAt(x, z);
      return water !== null && (this.deckAt(x, z) ?? -Infinity) > water ? null : water;
    };
    return walked;
  }
}
