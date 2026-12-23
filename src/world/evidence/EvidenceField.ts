import * as THREE from 'three/webgpu';
import type { PlacedEvidence } from '../../nature/EvidencePlan';
import type { GroundPoint } from '../../nature/GroundCover';
import type { Land } from '../../nature/Land';
import type { EvidenceId, Observable } from '../../nature/types';
import { buildEvidence } from './EvidenceModels';

/** Pieces are built and shown within this distance (m) of the player. */
const SHOW = 150;
/** Built pieces are kept until the player is this far (m) away. */
const HIDE = 175;

/** Solid parts, as circles in the piece's own frame: [x, z, radius]. Anything else can be walked through. */
const wall: Array<[number, number, number]> = Array.from({ length: 12 }, (_, i) => [i - 5.5, 0, 0.5]);
const SOLID: Partial<Record<EvidenceId, Array<[number, number, number]>>> = {
  stone_wall_large: wall,
  stone_wall_small: wall,
  glacial_erratic: [[0, 0, 3.1]],
  wolf_tree: [[0, 0, 0.95]],
  weeviled_pine: [[0, 0, 0.5]],
  old_apple: [[0, 0, 0.4]],
  sugarhouse_ruin: [[0, 0, 1.8]],
  stilt_rooted_birch: [[0, 0, 0.7]],
  barbed_wire_tree: [[0, 0, 0.4]],
  fire_scar: [[0, 0, 0.4]],
  frost_crack: [[0, 0, 0.35]],
  bear_claw_marks: [[0, 0, 0.3]],
  beech_bark_disease: [[0, 0, 0.3]],
  cut_stump: [[0, 0, 0.35]],
};

interface Piece {
  plan: PlacedEvidence;
  y: number;
  object: THREE.Object3D | null;
  focus: Observable | null;
  /** Lichens and the like growing on it. */
  also: Observable[];
}

/** Lays the planned evidence out on the land, building each piece as the player comes near. */
export class EvidenceField {
  readonly group = new THREE.Group();
  private readonly land: Land;
  private readonly pieces: Piece[];
  /** What the land wears at a point. `corners` remembers the points it was worked out from. Set before the first update. */
  coverAt: ((x: number, z: number, out: GroundPoint, corners: Map<string, GroundPoint>) => GroundPoint) | null = null;

  constructor(land: Land, plan: readonly PlacedEvidence[]) {
    this.land = land;
    this.pieces = plan.map((p) => ({ plan: p, y: land.height(p.x, p.z), object: null, focus: null, also: [] }));
  }

  private build(p: Piece): void {
    const { id, seed, x, z, yaw } = p.plan;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const world = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const corners = new Map<string, GroundPoint>();
    const { object, focus, viewFrom, also } = buildEvidence(id, seed, (lx, lz) => {
      const [wx, wz] = world(lx, lz);
      return this.land.height(wx, wz) - p.y;
    }, this.coverAt ? (lx, lz, out) => this.coverAt!(...world(lx, lz), out, corners) : undefined);
    corners.clear();
    object.position.set(x, p.y, z);
    object.rotation.y = yaw;
    p.object = object;
    const [fx, fz] = world(focus.x, focus.z);
    p.focus = { kind: 'evidence', id, x: fx, y: p.y + focus.y, z: fz, radius: Math.max(0.25, focus.radius) };
    p.also = also.map((a) => {
      const [ax, az] = world(a.x, a.z);
      const [vx, vz] = world(a.facing[0], a.facing[1]);
      return { kind: 'flora', id: a.id, x: ax, y: p.y + a.y, z: az, radius: a.radius, facing: { x: vx - x, z: vz - z } };
    });
    if (object.userData.oneSided) {
      const [vx, vz] = world(viewFrom.x, viewFrom.z);
      p.focus.facing = { x: vx - x, z: vz - z };
    }
    this.group.add(object);
  }

  /** Shows what is near and builds at most one new piece per call. Returns whether any are still to be built. */
  update(x: number, z: number): boolean {
    let next: Piece | null = null;
    let nearest = SHOW;
    for (const p of this.pieces) {
      const d = Math.hypot(p.plan.x - x, p.plan.z - z);
      if (p.object) {
        p.object.visible = d < SHOW;
        if (d > HIDE) {
          this.group.remove(p.object);
          // Materials are shared between pieces; only the geometry belongs to this one.
          p.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
          p.object = null;
          p.focus = null;
          p.also = [];
        }
      } else if (d < nearest) {
        nearest = d;
        next = p;
      }
    }
    if (next) this.build(next);
    return next !== null;
  }

  /** Lays the ground on built pieces again, after the reach around them has changed. */
  repaint(within: number): void {
    for (const p of this.pieces) {
      if (Math.max(Math.abs(p.plan.x), Math.abs(p.plan.z)) > within) continue;
      p.object?.traverse((o) => (o as THREE.Mesh).geometry?.userData.repaint?.());
    }
  }

  observables(x: number, z: number, range = 120): Observable[] {
    return this.pieces.flatMap((p) => (p.focus && Math.hypot(p.plan.x - x, p.plan.z - z) < range ? [p.focus, ...p.also] : []));
  }

  /** Solid parts near a point, for collisions. */
  obstacles(x: number, z: number): Array<{ x: number; z: number; radius: number }> {
    const out: Array<{ x: number; z: number; radius: number }> = [];
    for (const { plan } of this.pieces) {
      const solid = SOLID[plan.id];
      if (!solid || (plan.x - x) ** 2 + (plan.z - z) ** 2 > 100) continue;
      const c = Math.cos(plan.yaw);
      const s = Math.sin(plan.yaw);
      for (const [lx, lz, radius] of solid) out.push({ x: plan.x + lx * c + lz * s, z: plan.z - lx * s + lz * c, radius });
    }
    return out;
  }
}
