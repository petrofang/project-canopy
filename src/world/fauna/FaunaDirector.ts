import * as THREE from 'three/webgpu';
import type { FaunaRecord, Observable, WorldQuery } from '../../nature/types';
import type { Season } from '../../sim/Types';
import { createAnimal, prepareAnimal, type Animal } from './AnimalModels';
import { FaunaBrain, type FaunaContext, type Individual, type Support } from './FaunaBrain';

export type { FaunaContext } from './FaunaBrain';

interface View {
  animal: Animal;
  season: Season;
  perch: THREE.Mesh | null;
  /** The support the perch mesh currently shows. */
  shown: Support | null;
}

/** Pixels vanish below roughly this ratio of size to distance. */
const VISIBLE_RATIO = 1 / 1100;
/** New bodies per frame, so a flock arriving never costs a visible hitch. */
const BUILDS_PER_FRAME = 1;

/** Dead side branch: a crooked, tapering rod along +Z, one unit long and one unit thick. */
function branchGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.35, 1, 1, 6, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    p.setX(i, p.getX(i) + Math.sin(z * 7) * 0.5 * z * (1 - z));
    p.setY(i, p.getY(i) + Math.sin(z * 5 + 1) * 0.4 * z * (1 - z));
  }
  g.computeVertexNormals();
  return g;
}

/** Only songbirds sing; the rest call, and some make their music on wood or with their wings. */
function describe(one: Individual): string {
  if (one.state !== 'singing') return one.state;
  if (one.record.call?.pattern === 'drum') return 'drumming';
  return one.record.group === 'bird' && one.record.lengthCm < 22 ? 'singing' : 'calling';
}

/** Keeps the living cast around the player and draws it. */
export class FaunaDirector {
  readonly group = new THREE.Group();
  /** Called whenever an animal can be heard; volume is 0 – 1 at the player's ear. */
  onCall: ((record: FaunaRecord, position: { x: number; y: number; z: number }, volume: number) => void) | null = null;

  private readonly records: readonly FaunaRecord[];
  private readonly brain: FaunaBrain;
  private readonly views = new Map<number, View>();
  private readonly branch = branchGeometry();
  private readonly bark = new THREE.MeshStandardMaterial({ color: 0x5b5147, roughness: 0.96 });
  private readonly stalk = new THREE.MeshStandardMaterial({ color: 0x6f6a45, roughness: 0.9 });
  private readonly eye = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private time = 0;
  /** Above 1 through glasses, which show small bodies farther off. */
  zoom = 1;

  constructor(records: readonly FaunaRecord[], world: WorldQuery, seed?: number) {
    this.group.name = 'fauna';
    this.records = records;
    this.brain = new FaunaBrain(records, world, seed);
    this.brain.onCall = (record, position, volume) => this.onCall?.(record, position, volume);
  }

  /** Animals alive around the player, including any under water. */
  get count(): number {
    return this.brain.animals.length;
  }

  /** Optional: builds every body of a season behind a loading screen instead of as each species first appears. */
  prewarm(season: Season): void {
    for (const r of this.records) if (r.seasons.includes(season)) prepareAnimal(r, season);
  }

  update(dt: number, ctx: FaunaContext): void {
    this.time += dt;
    this.brain.update(dt, ctx);
    this.eye.set(ctx.x, ctx.y, ctx.z);
    const alive = new Set<number>();
    let builds = BUILDS_PER_FRAME;
    for (const one of this.brain.animals) {
      alive.add(one.key);
      let view = this.views.get(one.key);
      // Coats and antlers change with the season.
      if (view && view.season !== ctx.season && one.record.group === 'mammal') {
        this.drop(one.key);
        view = undefined;
      }
      if (!view) {
        if (builds-- <= 0) continue;
        view = this.build(one, ctx.season);
      }
      this.present(one, view, dt);
    }
    for (const key of [...this.views.keys()]) if (!alive.has(key)) this.drop(key);
  }

  private build(one: Individual, season: Season): View {
    const animal = createAnimal(one.record, { season, seed: one.key * 0.618 });
    animal.object.rotation.order = 'YXZ';
    const view: View = { animal, season, perch: null, shown: null };
    this.group.add(animal.object);
    this.views.set(one.key, view);
    return view;
  }

  private present(one: Individual, view: View, dt: number): void {
    const { object, size } = view.animal;
    this.showPerch(one, view);
    object.position.set(one.x, one.y, one.z);
    const d = object.position.distanceTo(this.eye);
    const glows = one.record.id === 'eastern_firefly' && one.pose === 'fly';
    object.visible = !one.hidden && (glows || (size * this.zoom) / Math.max(1, d) > VISIBLE_RATIO);
    if (view.perch) view.perch.visible = object.visible;
    if (!object.visible) return;
    object.rotation.set(one.tilt, one.heading, one.bank);
    view.animal.animate(one.pose, this.time, dt, one.speed);
  }

  private showPerch(one: Individual, view: View): void {
    const s = one.support;
    if (view.shown === s) return;
    view.shown = s;
    view.perch?.removeFromParent();
    view.perch = null;
    if (!s || s.kind === 'trunk') return;
    const mesh = new THREE.Mesh(this.branch, s.kind === 'branch' ? this.bark : this.stalk);
    this.a.set(s.x, s.y, s.z);
    this.b.set(s.tipX, s.tipY, s.tipZ);
    const r = s.kind === 'branch' ? 0.011 + one.size * 0.028 : 0.0025 + one.size * 0.012;
    // Feet rest on top of the wood, not inside it.
    if (s.kind === 'branch') {
      this.a.y -= r * 0.45;
      this.b.y -= r * 0.45;
    }
    mesh.position.copy(this.a);
    mesh.scale.set(r, r, this.a.distanceTo(this.b));
    mesh.lookAt(this.b);
    mesh.castShadow = s.kind === 'branch';
    this.group.add(mesh);
    view.perch = mesh;
  }

  private drop(key: number): void {
    const view = this.views.get(key);
    if (!view) return;
    view.animal.dispose();
    view.perch?.removeFromParent();
    this.views.delete(key);
  }

  /** Everything alive that can be seen right now, for aiming and recording. */
  observables(): Observable[] {
    const out: Observable[] = [];
    for (const one of this.brain.animals) {
      const view = this.views.get(one.key);
      if (one.hidden || !view?.animal.object.visible) continue;
      const body = Math.max(0.05, Math.min(view.animal.size, one.size * 1.2) * 0.5);
      // Swimmers float at the waterline and a web's owner sits at its hub; everything else stands on its feet.
      const lift = one.pose === 'swim' || one.traits.niche === 'web' ? 0 : body * 0.7;
      out.push({ kind: 'fauna', id: one.record.id, x: one.x, y: one.y + lift, z: one.z, radius: body, state: describe(one) });
    }
    return out;
  }

  /** Puts a species down near a point whatever the season; returns where it settled. */
  force(id: string, x: number, z: number): { x: number; y: number; z: number } | null {
    const one = this.brain.spawn(id, x, z);
    return one && { x: one.x, y: one.y, z: one.z };
  }

  dispose(): void {
    for (const key of [...this.views.keys()]) this.drop(key);
    this.branch.dispose();
    this.bark.dispose();
    this.stalk.dispose();
    this.group.removeFromParent();
  }
}
