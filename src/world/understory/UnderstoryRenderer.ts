import * as THREE from 'three/webgpu';
import { normalViewGeometry } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FloraRecord, Observable, WorldQuery } from '../../nature/types';
import type { Season } from '../../sim/Types';
import { makeInstanced, windMaterial } from '../FoliageRenderer';
import { MOSSY, boulderMaterial, logMaterial } from '../StoneAndWood';
import { SHADOW_LAYER, uploadInstances, type ViewDetail } from '../ViewDetail';
import { CELL, placeCell, stageFor, stoneRadius, type PlantSite, type PropSite, type Stage } from './Placement';
import { buildPlant } from './PlantModels';

/** Time (ms) each frame may spend placing cells and rebuilding models. */
const FRAME_BUDGET_MS = 2;
/** Cells this close (m) to a newly arrived player are planted at once. */
const URGENT = 13;
/**
 * Instances per mesh. Three.js re-uploads instance matrices whole on every frame when they fit in a
 * 64 KB uniform buffer (1024 of them); one step larger and only changes are sent.
 */
const CAPACITY = 1088;
/** Taller plants cast shadows out to this distance (m). */
const SHADOW_RANGE = 20;
/** Clumps spill this far (m) past their cell. */
const SPILL = 1.5;
/** Observables are reported within this distance (m). */
const NOTICE = 9;
/** Most draw calls allowed at once; the smallest, farthest groups yield first. */
const MAX_DRAWS = 58;

interface Species {
  record: FloraRecord;
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  /** Coarse copy seen only by the shadow camera. */
  shadow: THREE.InstancedMesh | null;
  /** Stage the meshes show now, and the one they should. */
  shown: Stage | null;
  wanted: Stage | null;
  /** Distance (m) within which every petal is drawn, and beyond which it is lost in the litter. */
  detail: number;
  reach: number;
  counts: { near: number; far: number; shadow: number };
}

interface Planted extends PlantSite {
  matrix: Float32Array;
  close: boolean;
}

interface Cell {
  x: number;
  y: number;
  z: number;
  /** Radius (m) of a sphere around everything in it. */
  radius: number;
  plants: Planted[];
  props: Array<PropSite & { matrix: Float32Array; look: number[]; shade: [number, number, number] }>;
}

const STATE: Record<Stage, string> = { leaf: 'in leaf', bloom: 'in bloom', fruit: 'in fruit', autumn: 'in autumn colour', winter: 'in winter' };

function stateOf(r: FloraRecord, stage: Stage): string {
  if (r.group === 'fungus') return 'fruiting body';
  if (r.group === 'moss' || r.group === 'lichen') return 'growing';
  if (stage === 'winter') return r.evergreen ? 'evergreen in winter' : r.group === 'shrub' ? 'bare twigs' : 'dry stalks';
  if (stage === 'leaf' && r.group === 'fern') return 'fronds open';
  return STATE[stage];
}

/** Sway softens with height, so a tall shrub's tip moves no further than its size allows. */
function flexOf(r: FloraRecord): number {
  if (r.group === 'moss' || r.group === 'fungus' || r.form === 'cushion' || r.form === 'crust' || r.form === 'leafy_lichen' || r.form === 'cup_lichen') return 0;
  if (r.heightCm < 20) return 0.35;
  if (r.heightCm < 55) return 0.13;
  return r.heightCm < 125 ? 0.05 : 0.016;
}

function material(flex: number): THREE.MeshStandardNodeMaterial {
  const mat = windMaterial(flex);
  // Leaves are lit by the sky on whichever side faces it, so both faces keep the modelled normal.
  mat.normalNode = normalViewGeometry;
  return mat;
}

/** Joins seams, so the surface shades smoothly all round. */
function welded(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  return mergeVertices(g);
}

/** Weathered fieldstone matching {@link stoneRadius}. */
function stoneGeometry(): THREE.BufferGeometry {
  const g = welded(new THREE.IcosahedronGeometry(1, 2));
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const r = stoneRadius(x, y, z);
    pos.setXYZ(i, x * r, y * r, z * r);
  }
  g.computeVertexNormals();
  return g;
}

/** Fallen limb along Z, a unit in radius and two long: a little crooked, broken at the ends, with the stubs of its branches. */
function limbGeometry(): THREE.BufferGeometry {
  const bend = (z: number) => 0.35 * Math.sin(z * 2.1 + 0.4) - 0.13;
  const g = new THREE.CylinderGeometry(0.7, 1, 2, 8, 5).rotateX(Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const a = Math.atan2(y, x);
    const knot = 1 + 0.1 * Math.sin(z * 5 + a * 2) + 0.07 * Math.sin(z * 9 - a * 3);
    // Snapped, not sawn: the ends run out in long splinters.
    const torn = Math.abs(z) > 0.99 && Math.hypot(x, y) > 0.1 ? 0.13 * Math.sin(a * 3 + z) + 0.08 * Math.sin(a * 5) : 0;
    pos.setXYZ(i, x * knot + bend(z), y * knot, z + torn * Math.sign(z));
  }
  g.computeVertexNormals();
  const stubs = [[-0.45, 0.9, 2.4], [0.2, 2.6, 3.6], [0.62, 0.2, 1.7]].map(([z, a, length]) =>
    new THREE.CylinderGeometry(0.12, 0.3, length, 5, 1, true).translate(0, length / 2, 0).rotateX(0.5).scale(1, 1, 0.12).rotateZ(a - Math.PI / 2).translate(bend(z), 0, z));
  return mergeGeometries([g, ...stubs]);
}

/**
 * The living forest floor: wildflowers, ferns, shrubs, mosses, lichens and fungi around the player.
 * Cells are planted once and cached; each pass copies the ones in view into instanced meshes, in full
 * detail nearby and a few triangles each beyond, thinning out toward {@link radius}.
 */
export class UnderstoryRenderer {
  readonly group = new THREE.Group();
  /** Distance (m) at which the last plants fade out. */
  radius = 38;
  /** Scales the distance to which plants keep full detail. */
  detail = 1;

  private readonly world: WorldQuery;
  private readonly records: FloraRecord[];
  private readonly species: Species[];
  private readonly stones: THREE.InstancedMesh;
  private readonly logs: THREE.InstancedMesh;
  /** Shade and moss of each stone; length, girth and moss of each limb. */
  private readonly stoneLooks: THREE.InstancedBufferAttribute;
  private readonly limbLooks: THREE.InstancedBufferAttribute;
  private readonly cells = new Map<string, Cell>();
  /** Cells still to plant, nearest last. */
  private queue: Array<[number, number]> = [];
  private readonly around = { x: Infinity, z: Infinity, radius: 0, far: false };
  private readonly eye = new THREE.Vector3(Infinity, 0, 0);
  private season: Season | null = null;
  private day = 0;
  private dirty = true;
  private sinceDraw = 0;
  private seen: Observable[] = [];
  private readonly seenAt = { x: Infinity, z: Infinity, version: -1 };
  private version = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly wood = new THREE.Color();

  constructor(records: readonly FloraRecord[], world: WorldQuery) {
    this.world = world;
    this.records = records.filter((r) => r.form !== 'tree');
    const materials = new Map<number, THREE.MeshStandardNodeMaterial>();
    const share = (flex: number) => {
      let mat = materials.get(flex);
      if (!mat) materials.set(flex, (mat = material(flex)));
      return mat;
    };
    const blank = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) blank.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    blank.setIndex([0, 1, 2]);
    this.species = this.records.map((record) => {
      const mat = share(flexOf(record));
      const mesh = () => {
        const m = makeInstanced(blank, mat, CAPACITY);
        m.receiveShadow = true;
        m.visible = false;
        this.group.add(m);
        return m;
      };
      const tall = record.heightCm >= 55;
      const shadow = tall ? mesh() : null;
      if (shadow) {
        shadow.castShadow = true;
        shadow.receiveShadow = false;
        shadow.layers.set(SHADOW_LAYER);
      }
      return { record, near: mesh(), far: mesh(), shadow, shown: null, wanted: null, detail: 6, reach: 38, counts: { near: 0, far: 0, shadow: 0 } };
    });
    this.stones = makeInstanced(stoneGeometry(), boulderMaterial(), CAPACITY);
    this.logs = makeInstanced(limbGeometry(), logMaterial(null, undefined, 'z'), CAPACITY);
    this.stoneLooks = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2);
    this.stones.geometry.setAttribute('stone', this.stoneLooks);
    this.limbLooks = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
    this.logs.geometry.setAttribute('span', this.limbLooks);
    for (const m of [this.stones, this.logs]) {
      m.receiveShadow = true;
      m.visible = false;
      this.group.add(m);
    }
  }

  /** Call every frame. `viewChanged` is what `view.update` returned. */
  update(view: ViewDetail, viewChanged: boolean, season: Season, dayOfSeason: number): void {
    const start = performance.now();
    const day = Math.min(15, Math.max(1, Math.floor(dayOfSeason)));
    const first = this.season === null;
    if (season !== this.season || day !== this.day) {
      this.season = season;
      this.day = day;
      for (const sp of this.species) sp.wanted = stageFor(sp.record, season, day);
      this.dirty = true;
      this.version++;
    }
    for (const sp of this.species) {
      if (sp.shown === sp.wanted) continue;
      if (!first && performance.now() - start > FRAME_BUDGET_MS) break;
      this.dress(sp);
    }

    const { x, z } = view.position;
    this.eye.copy(view.position);
    if (Math.hypot(x - this.around.x, z - this.around.z) > 2 || this.around.radius !== this.radius || (view.glass ? viewChanged : this.around.far)) this.survey(x, z, view);
    let planted = false;
    while (this.queue.length) {
      const [i, j] = this.queue[this.queue.length - 1];
      const urgent = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) < URGENT;
      if (!urgent && performance.now() - start > FRAME_BUDGET_MS) break;
      this.queue.pop();
      this.plant(i, j);
      this.dirty = planted = true;
      if (urgent) this.sinceDraw = Infinity;
    }
    this.sinceDraw++;
    // New cells arrive beyond the fade distance, so drawing them can wait for a frame with time to spare.
    if (viewChanged || this.sinceDraw === Infinity || (this.dirty && (planted ? this.sinceDraw > 12 : true))) this.draw(view);
  }

  /** Whether everything around the viewpoint is planted and in season. */
  get settled(): boolean {
    return !this.queue.length && this.species.every((sp) => sp.shown === sp.wanted);
  }

  /** Identifiable plants near the player, nearest first. Recomputed only when something changed. */
  observables(): Observable[] {
    const { x, z } = this.eye;
    if (Math.hypot(x - this.seenAt.x, z - this.seenAt.z) < 0.4 && this.seenAt.version === this.version) return this.seen;
    Object.assign(this.seenAt, { x, z, version: this.version });
    const found: Array<[number, Observable]> = [];
    const [i0, i1, j0, j1] = this.span(x, z, NOTICE + SPILL);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        for (const p of this.cells.get(`${i},${j}`)?.plants ?? []) {
          const sp = this.species[p.species];
          const d = Math.hypot(p.x - x, p.z - z);
          if (!sp.shown || d > NOTICE) continue;
          const sphere = sp.near.geometry.boundingSphere!;
          const hangs = sp.record.form === 'hanging_lichen';
          found.push([d, {
            kind: 'flora', id: sp.record.id,
            x: p.x, y: p.y + sphere.center.y * p.scale * (hangs ? -1 : 1), z: p.z,
            radius: Math.max(0.05, sphere.radius * p.scale),
            state: stateOf(sp.record, sp.shown),
          }]);
        }
      }
    }
    this.seen = found.sort((a, b) => a[0] - b[0]).map((f) => f[1]);
    return this.seen;
  }

  /**
   * Tall shrubs standing near a line of sight (a unit bearing over the ground), for judging what they hide.
   * Only planted ground is known: round the player, and where the glasses are pointed.
   */
  thickets(x: number, z: number, dx: number, dz: number, length: number, add: (x: number, y: number, z: number, radius: number, height: number) => void): void {
    let last = '';
    for (let at = CELL / 2; at < length; at += CELL / 2) {
      const [i, j] = [Math.floor((x + dx * at) / CELL), Math.floor((z + dz * at) / CELL)];
      const key = `${i},${j}`;
      if (key === last) continue;
      last = key;
      for (const p of this.cells.get(key)?.plants ?? []) {
        const { record, shown, near } = this.species[p.species];
        if (!shown || (shown === 'winter' && !record.evergreen) || record.heightCm < 70) continue;
        const { center, radius } = near.geometry.boundingSphere!;
        add(p.x, p.y, p.z, radius * p.scale * 0.6, (center.y + radius * 0.75) * p.scale * p.stretch);
      }
    }
  }

  /** Swaps in the models for a species' new season. */
  private dress(sp: Species): void {
    const stage = sp.wanted;
    sp.shown = stage;
    this.dirty = true;
    this.version++;
    if (!stage) return;
    const [near, far] = [buildPlant(sp.record, 'near', stage), buildPlant(sp.record, 'far', stage)];
    for (const mesh of [sp.near, sp.far]) if (mesh.geometry.boundingSphere) mesh.geometry.dispose();
    sp.near.geometry = near;
    sp.far.geometry = far;
    if (sp.shadow) sp.shadow.geometry = far;
    const size = near.boundingSphere!.radius * 2;
    sp.detail = Math.min(12, Math.max(4.5, 3.2 + size * 11));
    sp.reach = Math.max(12, 9 + size * 58);
  }

  private span(x: number, z: number, r: number): [number, number, number, number] {
    return [Math.floor((x - r) / CELL), Math.floor((x + r) / CELL), Math.floor((z - r) / CELL), Math.floor((z + r) / CELL)];
  }

  /** Lists the cells to plant around a point and forgets those left far behind. */
  private survey(x: number, z: number, view: ViewDetail): void {
    Object.assign(this.around, { x, z, radius: this.radius, far: view.glass !== null });
    const r = this.radius + CELL;
    const away = (i: number, j: number) => Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z);
    const [i0, i1, j0, j1] = this.span(x, z, r);
    const todo: Array<[number, number, number]> = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (away(i, j) < r && !this.cells.has(`${i},${j}`)) todo.push([i, j, away(i, j)]);
    if (view.glass) {
      // The far ground in the glasses, from what they are pointed at outward; the player's own plot can wait.
      const { centre } = view;
      const span = (a: number, b: number): [number, number] => [Math.floor((Math.min(a, b) - 25) / CELL), Math.floor((Math.max(a, b) + 25) / CELL)];
      const [p0, p1] = span(x, centre.x + view.ahead.x * 45);
      const [q0, q1] = span(z, centre.z + view.ahead.z * 45);
      for (let j = q0; j <= q1; j++) {
        for (let i = p0; i <= p1; i++) {
          const [cx, cz] = [(i + 0.5) * CELL, (j + 0.5) * CELL];
          if (away(i, j) >= r && !this.cells.has(`${i},${j}`) && view.throughGlass(cx, cz, CELL * 0.71)) todo.push([i, j, Math.hypot(cx - centre.x, cz - centre.z) * 0.2]);
        }
      }
    }
    this.queue = todo.sort((a, b) => b[2] - a[2]).map(([i, j]) => [i, j]);
    for (const key of this.cells.keys()) {
      const [i, j] = key.split(',').map(Number);
      if (away(i, j) > this.radius * 1.5 + CELL && !view.throughGlass((i + 0.5) * CELL, (j + 0.5) * CELL, 15)) this.cells.delete(key);
    }
  }

  private bareGround: ReadonlyArray<{ x: number; z: number; radius: number }> = [];
  /** Circles in which nothing taller than `tallest` (cm) may grow. Set before the first update. */
  openings: ReadonlyArray<{ x: number; z: number; radius: number; tallest: number }> = [];
  /** Whether loose stones lie about at a point. */
  stony: (x: number, z: number) => boolean = () => true;
  /** How worn the ground is by feet, 0 to 1. */
  tread: (x: number, z: number) => number = () => 0;

  /** Keeps wild plants out of tents and hearths. */
  setBareGround(circles: ReadonlyArray<{ x: number; z: number; radius: number }>): void {
    const same = (a: { x: number; z: number; radius: number }) => (b: { x: number; z: number; radius: number }) => a.x === b.x && a.z === b.z && a.radius === b.radius;
    const before = this.bareGround;
    const changed = [...before.filter((c) => !circles.some(same(c))), ...circles.filter((c) => !before.some(same(c)))];
    this.bareGround = circles;
    // Replant what the change touches, from the next update on.
    for (const [key, cell] of this.cells) if (changed.some((c) => Math.hypot(c.x - cell.x, c.z - cell.z) < c.radius + CELL)) this.cells.delete(key);
    this.queue = [];
    this.around.x = Infinity;
    this.dirty = true;
    this.version++;
  }

  private plant(i: number, j: number): void {
    const cell = placeCell(this.records, this.world, i, j);
    const open = (p: { x: number; z: number }) => this.bareGround.every((c) => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > c.radius * c.radius) && this.tread(p.x, p.z) < 0.3;
    const [x, z] = [(i + 0.5) * CELL, (j + 0.5) * CELL];
    const near = this.openings.filter((c) => Math.hypot(c.x - x, c.z - z) < c.radius + CELL);
    const low = (p: { x: number; z: number }, height: number) => near.every((c) => height <= c.tallest || (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > c.radius * c.radius);
    const plants = cell.plants.filter((p) => open(p) && low(p, this.records[p.species].heightCm));
    const props = cell.props.filter((p) => open(p) && low(p, 100) && (p.kind === 'log' || this.stony(p.x, p.z)));
    let [bottom, top] = [Infinity, -Infinity];
    for (const p of [...plants, ...props]) {
      bottom = Math.min(bottom, p.y);
      top = Math.max(top, p.y);
    }
    if (bottom === Infinity) bottom = top = this.world.heightAt(x, z);
    const planted = plants.map((p): Planted => {
      this.q.setFromUnitVectors(this.up, this.v.fromArray(p.up)).multiply(this.turn.setFromAxisAngle(this.up, p.yaw));
      // Hanging lichens are modelled growing upward; turn them over, still facing out.
      if (this.records[p.species].form === 'hanging_lichen') this.q.multiply(this.turn.setFromAxisAngle(this.v.set(0, 0, 1), Math.PI));
      const matrix = new Float32Array(16);
      this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s.set(p.scale, p.scale * p.stretch, p.scale)).toArray(matrix);
      return { ...p, matrix, close: false };
    });
    const placed = props.map((p) => {
      this.q.setFromEuler(new THREE.Euler(-p.pitch, p.yaw, 0, 'YXZ'));
      const matrix = new Float32Array(16);
      this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s.fromArray(p.size)).toArray(matrix);
      const worn = (p.tint * 7.3) % 1;
      const moss = (MOSSY[this.world.habitatAt(p.x, p.z)] ?? 0.45) * (0.45 + 0.65 * worn);
      if (p.kind === 'stone') return { ...p, matrix, look: [p.tint, moss], shade: [1, 1, 1] as [number, number, number] };
      // Wood goes from silver to the red-brown of rot.
      const c = this.wood.setHSL(0.075, 0.12 + worn * 0.24, 0.5 - worn * 0.17);
      return { ...p, matrix, look: [1, p.size[2] * 2, p.size[0] * 6.28, moss], shade: [c.r, c.g, c.b] as [number, number, number] };
    });
    this.cells.set(`${i},${j}`, { x, y: (bottom + top) / 2 + 0.6, z, radius: Math.hypot(CELL * 0.71 + SPILL, (top - bottom) / 2 + 1.2), plants: planted, props: placed });
    this.version++;
  }

  private draw(view: ViewDetail): void {
    this.dirty = false;
    this.sinceDraw = 0;
    for (const sp of this.species) sp.counts.near = sp.counts.far = sp.counts.shadow = 0;
    let [stones, logs] = [0, 0];
    const cells = [...this.cells.values()].map((cell) => ({ cell, d: view.distance(cell.x, cell.z) })).sort((a, b) => a.d - b.d);
    for (const { cell, d: away } of cells) {
      if (away > this.radius + cell.radius) break;
      const visible = view.sees(cell.x, cell.y, cell.z, cell.radius);
      const shades = away < SHADOW_RANGE + cell.radius;
      if (!visible && !shades) continue;
      for (const p of cell.plants) {
        const sp = this.species[p.species];
        if (!sp.shown) continue;
        const d = view.distance(p.x, p.z);
        // Plants drop out one by one with distance, small kinds first, each shrinking away gradually.
        const end = Math.min(this.radius, sp.reach) * (0.5 + 0.5 * p.rank);
        const size = Math.min(1, (end - d) / 5);
        if (size <= 0.02) continue;
        if (sp.shadow && d < SHADOW_RANGE && sp.counts.shadow < CAPACITY) this.put(sp.shadow, sp.counts.shadow++, p, size);
        if (!visible) continue;
        const swap = sp.detail * this.detail * (0.88 + p.rank * 0.24);
        p.close = d < (p.close ? swap * 1.12 : swap);
        if (p.close && sp.counts.near < CAPACITY) this.put(sp.near, sp.counts.near++, p, size);
        else if (sp.counts.far < CAPACITY) this.put(sp.far, sp.counts.far++, p, size);
      }
      if (!visible) continue;
      for (const p of cell.props) {
        const size = Math.min(1, (this.radius - view.distance(p.x, p.z)) / 6);
        if (size <= 0.02) continue;
        const mesh = p.kind === 'stone' ? this.stones : this.logs;
        const n = p.kind === 'stone' ? stones++ : logs++;
        if (n >= CAPACITY) continue;
        this.put(mesh, n, { matrix: p.matrix, tint: p.shade }, size);
        const looks = p.kind === 'stone' ? this.stoneLooks : this.limbLooks;
        looks.array.set(p.look, n * looks.itemSize);
      }
    }

    // Keep within the draw budget: thin, distant groups go before anything near.
    const groups = this.species.filter((sp) => sp.counts.far > 0).sort((a, b) => a.counts.far * a.reach - b.counts.far * b.reach);
    let draws = 2 + groups.length + this.species.filter((sp) => sp.counts.near > 0).length;
    for (const sp of groups) {
      if (draws <= MAX_DRAWS) break;
      sp.counts.far = 0;
      draws--;
    }
    const show = (mesh: THREE.InstancedMesh, count: number) => {
      mesh.visible = count > 0;
      uploadInstances(mesh, count);
    };
    for (const sp of this.species) {
      show(sp.near, sp.counts.near);
      show(sp.far, sp.counts.far);
      if (sp.shadow) show(sp.shadow, sp.counts.shadow);
    }
    show(this.stones, Math.min(stones, CAPACITY));
    show(this.logs, Math.min(logs, CAPACITY));
    for (const [looks, n] of [[this.stoneLooks, stones], [this.limbLooks, logs]] as const) {
      if (!n) continue;
      looks.clearUpdateRanges();
      looks.addUpdateRange(0, Math.min(n, CAPACITY) * looks.itemSize);
      looks.needsUpdate = true;
    }
  }

  private put(mesh: THREE.InstancedMesh, i: number, p: { matrix: Float32Array; tint: [number, number, number] }, size: number): void {
    const out = mesh.instanceMatrix.array as Float32Array;
    out.set(p.matrix, i * 16);
    if (size < 1) for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) out[i * 16 + k] *= size;
    mesh.instanceColor!.array.set(p.tint, i * 3);
  }
}
