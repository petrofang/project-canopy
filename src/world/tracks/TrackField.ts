/**
 * Prints and other sign around the player. Keeps the stories near by worked out, lays every mark that is close
 * enough to see into one mesh, and answers what a mark is when the player studies it.
 */
import * as THREE from 'three/webgpu';
import type { GaitId, StampId } from '../../nature/Gait';
import type { GrownTree } from '../../nature/Forest';
import type { Land } from '../../nature/Land';
import { rnd } from '../../nature/noise';
import { calendarSnow, footingAt, GONE, snowDepthAt, wearOf, wetAt, type Substrate, type TrackMoment, type TrackWorld } from '../../nature/TrackGround';
import { barkSignOf, marksOf, TrackPlanner, type BarkSign, type Episode, type Mark, type Sign, type Story, type Trail, type TrailEnd } from '../../nature/TrackPlan';
import type { Observable, WeatherNow } from '../../nature/types';
import type { Season } from '../../sim/Types';
import { wildGround } from '../GroundMaterial';
import { HALF_EXTENT } from '../TerrainMesh';
import { GroundSheet, type GroundPoint } from './GroundSheet';
import { Bits, SIGN_HEIGHT, SIGN_RADIUS, writeSign } from './SignModels';
import { STAMPS } from './Stamps';
import { loadTrackImages, trackLight, trackMaterial, type TrackImages } from './TrackMaterial';

export interface TrackFieldOptions {
  land: Land;
  world: TrackWorld;
  /** Living trees near a point, with the drawn trunk each one uses. */
  trees(x: number, z: number, radius: number): GrownTree[];
  trunk(tree: GrownTree): { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 } | null;
  /** Ground people use, left free of stories. */
  keepOff?: ReadonlyArray<{ x: number; z: number; radius: number }>;
}

export interface TrackContext {
  x: number;
  z: number;
  /** SceneManager.yearDay and yearPhase. */
  yearDay: number;
  yearPhase: number;
  season: Season;
  weather: WeatherNow;
  /** Direction toward the sun or moon. */
  light: THREE.Vector3;
  /** Set while a flashlight is the brightest light: direction from the ground toward it. */
  torch?: THREE.Vector3 | null;
}

/** What there is to know about a mark being studied. */
export interface TrackFinding {
  /** Changes with the trail, not with the print. */
  key: string;
  maker: string;
  state: string;
  substrate: Substrate;
  ageDays: number;
  wear: number;
  tale: string;
  /** For prints: the print itself, and those around it in the frame of the trail (metres; along is forward). */
  print?: { stamp: StampId; right: boolean; scale: number };
  /** How it was moving at this point. */
  gait?: GaitId;
  pattern?: Array<{ stamp: StampId; along: number; across: number; turn: number; right: boolean; scale: number }>;
  trail?: Pick<Trail, 'from' | 'to' | 'resting'>;
  /** Heading of travel in radians, 0 north, clockwise. */
  heading?: number;
}

/** Radius (m) around the player in which stories are kept ready. */
const RANGE = 42;
/** A mark is drawn out to this many times its own size. */
const VISIBLE = 330;
const MAX_VERTICES = 26000;
/** Boot prints kept, as separate slots at the front of the mesh. */
const BOOTS = 170;
const BOOT_VERTICES = BOOTS * 4;
/** Time (ms) a frame may give to laying marks. */
const LAY_BUDGET = 1.2;
/** Side (m) of the largest flat patch: longer marks bend with the ground. */
const PATCH = 0.3;

const KIND: Record<Substrate, number> = { soil: 0, mud: 0.5, snow: 1 };
/** Shelled cone scales, seen as a whole. */
const LITTER = new THREE.Color(0x5a4433);
const WET_SOIL = new THREE.Color(0x3d2f20);
const REACH_SOIL = new THREE.Color(0x5d4a34);
const OLD_WOOD = { sapsucker: new THREE.Color(0x3a2c20), pileated: new THREE.Color(0xa07448), rub: new THREE.Color(0xc79a62) };

interface Told {
  episode: Episode;
  story: Story;
  /** One list per trail, filled in turn. */
  marks: Array<Mark[] | null>;
}

interface BarkMark {
  sign: BarkSign;
  /** World position and outward normal of each point of a grid up the trunk; null when the trunk was missed. */
  grid: { nx: number; ny: number; points: Float32Array; normals: Float32Array } | null;
  x: number;
  y: number;
  z: number;
}

type Found = { mark: Mark; trail: Trail; story: Story } | { sign: Sign; story: Story } | { bark: BarkMark };

const cellsAcross = (m: Mark, length: number): number => Math.min(8, Math.max(1, Math.ceil((length * m.scale) / PATCH)));
const verticesOf = (m: Mark): number => (cellsAcross(m, STAMPS[m.stamp].width) + 1) * (cellsAcross(m, STAMPS[m.stamp].length) + 1);

const ATTRIBUTES = [['position', 3], ['normal', 3], ['uv', 2], ['rect', 4], ['axis', 4], ['look', 4], ['tint', 4]] as const;
type Arrays = Record<(typeof ATTRIBUTES)[number][0], Float32Array>;

export class TrackField {
  readonly group = new THREE.Group();
  /** The print images, which the notebook draws from too. */
  readonly images: TrackImages;
  /** Depth of settled snow (m) at a point. The weather system may put its own here. */
  snowDepth: ((x: number, z: number) => number) | null = null;
  /** Height (m) of the snow surface above the ground mesh, once snow is drawn with thickness. */
  lift: ((x: number, z: number) => number) | null = null;
  /** Game days at which snow last covered tracks and rain last beat on them. Set by weather, or by the calendar. */
  lastSnow = -Infinity;
  lastRain = -Infinity;

  private readonly o: TrackFieldOptions;
  private readonly planner: TrackPlanner;
  private readonly sheet: GroundSheet;
  private readonly told = new Map<string, Told>();
  private readonly trunks = new Map<number, BarkMark | null>();
  private readonly soil = new Map<number, THREE.Color>();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private readonly bits: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private readonly models = new WeakMap<Sign, Bits>();
  private shown: Sign[] = [];
  private readonly back: Arrays;
  private readonly found = new WeakMap<Observable, Found>();
  private readonly met = new Set<string>();
  private moment: TrackMoment;
  private phase = 0;
  private season: Season = 'spring';
  private weatherSnows = false;
  private listIn = 0;
  private changed = true;
  private job: { marks: Mark[]; bark: BarkMark[]; at: number; vertex: number } | null = null;
  private laidAt = { x: Infinity, z: 0, now: -1 };
  /** Where the player settled, and when: what is made after that must not appear under their eyes. */
  private here = { x: Infinity, z: 0, since: 0 };
  /** The player's own prints, in the slots at the front of the mesh. */
  private readonly boots: Array<Mark | null> = new Array(BOOTS).fill(null);
  private bootCount = 0;
  private readonly p0: GroundPoint = { y: 0, nx: 0, ny: 1, nz: 0 };

  private constructor(options: TrackFieldOptions, images: TrackImages) {
    this.o = options;
    this.images = images;
    this.group.name = 'tracks';
    this.planner = new TrackPlanner(options.world, options.land, undefined, options.keepOff);
    this.sheet = new GroundSheet((x, z) => options.world.heightAt(x, z));
    this.moment = { now: 0, yearPhase: 0, lastSnow: -Infinity, lastRain: -Infinity, snow: (x, z) => this.snow(x, z) };
    const g = new THREE.BufferGeometry();
    this.back = {} as Arrays;
    for (const [name, size] of ATTRIBUTES) {
      const a = new THREE.BufferAttribute(new Float32Array(MAX_VERTICES * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      this.back[name] = new Float32Array(MAX_VERTICES * size);
    }
    const index = new THREE.BufferAttribute(new Uint32Array(MAX_VERTICES * 6), 1);
    index.setUsage(THREE.DynamicDrawUsage);
    g.setIndex(index);
    for (let i = 0; i < BOOTS; i++) this.square(index.array as Uint32Array, i * 6, i * 4, 1);
    this.mesh = new THREE.Mesh(g, trackMaterial(images));
    this.mesh.name = 'prints';
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.bits = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
    this.bits.name = 'sign';
    this.bits.receiveShadow = this.bits.castShadow = true;
    this.fillBits([]);
    for (const m of [this.mesh, this.bits]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  static async create(options: TrackFieldOptions): Promise<TrackField | null> {
    try {
      return new TrackField(options, await loadTrackImages());
    } catch (err) {
      console.warn('No tracks:', err);
      return null;
    }
  }

  private snow(x: number, z: number): number {
    return this.snowDepth?.(x, z) ?? snowDepthAt(this.o.world, x, z, this.phase);
  }

  private index(): Uint32Array {
    return this.mesh.geometry.index!.array as Uint32Array;
  }

  /** Two triangles over four vertices laid out left to right, back to front. */
  private square(index: Uint32Array, at: number, v: number, row: number): void {
    index[at] = v;
    index[at + 1] = v + 1;
    index[at + 2] = v + row + 1;
    index[at + 3] = v + 1;
    index[at + 4] = v + row + 2;
    index[at + 5] = v + row + 1;
  }

  // ---------------------------------------------------------------- keeping up with the player

  update(dt: number, c: TrackContext): void {
    this.phase = c.yearPhase;
    this.season = c.season;
    trackLight.value.copy(c.torch ?? c.light);
    // Once real snowfall has been seen, the calendar is no longer needed.
    if (c.weather.snowfall > 0.15) {
      this.weatherSnows = true;
      this.lastSnow = c.yearDay;
    } else if (!this.weatherSnows) this.lastSnow = calendarSnow(c.yearDay);
    if (c.weather.rain > 0.25) this.lastRain = c.yearDay;
    const elapsed = c.yearDay - this.moment.now;
    if (elapsed < -0.01) this.forget();
    if (this.lastSnow > this.moment.lastSnow && elapsed >= 0) this.clearBoots();
    this.moment.now = c.yearDay;
    this.moment.yearPhase = c.yearPhase;
    this.moment.lastSnow = this.lastSnow;
    this.moment.lastRain = this.lastRain;

    const moved = Math.hypot(c.x - this.here.x, c.z - this.here.z) > 30;
    // After a night's sleep the player looks out on whatever went by.
    if (moved || elapsed > 0.04) this.here = { x: c.x, z: c.z, since: c.yearDay };
    this.listIn -= dt;
    if (moved || this.listIn <= 0) {
      this.listIn = 0.6;
      this.list(c.x, c.z);
    }
    this.workOut(c.x, c.z);
    const stale = Math.hypot(c.x - this.laidAt.x, c.z - this.laidAt.z) > 4.5 || Math.abs(c.yearDay - this.laidAt.now) > 0.12;
    if (!this.job && (this.changed || stale)) this.begin(c.x, c.z);
    if (this.job) this.lay();
  }

  /** Starts afresh, for a new game or an earlier save. */
  private forget(): void {
    this.told.clear();
    this.met.clear();
    this.clearBoots();
    this.here.x = Infinity;
    this.changed = true;
  }

  /** Works everything out at once, behind a loading screen or after a jump. */
  settle(c: TrackContext): void {
    this.listIn = 0;
    this.here.x = Infinity;
    for (let i = 0; i < 900; i++) {
      this.update(1, c);
      if (!this.job && !this.changed && ![...this.told.values()].some((t) => t.marks.includes(null))) return;
    }
  }

  private list(x: number, z: number): void {
    const near = new Set<string>();
    for (const episode of this.planner.episodes(this.moment, x, z, RANGE)) {
      const known = this.told.get(episode.id);
      // Nobody walks past unseen: what happens while the player is here is found when they come back.
      if (!known && episode.madeAt > this.here.since) continue;
      near.add(episode.id);
      if (known?.episode === episode) continue;
      this.told.set(episode.id, { episode, story: { id: episode.id, kind: episode.kind, tale: '', trails: [], signs: [] }, marks: [null] });
    }
    for (const id of this.told.keys()) {
      if (near.has(id)) continue;
      this.told.delete(id);
      this.changed = true;
    }
  }

  /** One small piece of work a frame: tell a story, lay one of its trails, or look at a tree. */
  private workOut(x: number, z: number): void {
    for (const t of this.told.values()) {
      if (t.story.tale === '' && t.marks[0] === null) {
        t.story = t.episode.build();
        t.marks = t.story.trails.map(() => null);
        if (t.story.tale === '') t.story = { ...t.story, tale: ' ' };
        this.changed = true;
        return;
      }
      const i = t.marks.indexOf(null);
      if (i < 0) continue;
      t.marks[i] = marksOf(t.story.trails[i], this.o.world, this.moment.snow);
      this.changed = true;
      return;
    }
    for (const tree of this.o.trees(x, z, 24)) {
      if (this.trunks.has(tree.seed)) continue;
      const sign = barkSignOf(tree, this.o.world.habitatAt(tree.x, tree.z), this.season);
      if (!sign) {
        this.trunks.set(tree.seed, null);
        continue;
      }
      this.trunks.set(tree.seed, this.bark(tree, sign));
      this.changed = true;
      return;
    }
  }

  // ---------------------------------------------------------------- laying marks

  private begin(x: number, z: number): void {
    this.changed = false;
    this.laidAt = { x, z, now: this.moment.now };
    const near: Array<{ mark: Mark; key: number }> = [];
    const consider = (mark: Mark): void => {
      const size = STAMPS[mark.stamp].length * mark.scale;
      const d = Math.hypot(mark.x - x, mark.z - z);
      if (d > Math.min(RANGE + 6, Math.max(9, size * VISIBLE)) || wearOf(mark, this.moment) > GONE) return;
      near.push({ mark, key: d / Math.max(size, 0.05) });
    };
    for (const t of this.told.values()) {
      for (const list of t.marks) list?.forEach(consider);
      for (const s of t.story.signs) if (s.stamp) consider(this.signMark(s));
    }
    // When there is too much, what looks smallest goes first.
    near.sort((a, b) => a.key - b.key);
    const bark = [...this.trunks.values()].filter((b): b is BarkMark => !!b?.grid && Math.hypot(b.x - x, b.z - z) < 40);
    // Within what fits, mud lies lowest, then beds and troughs, then feet, the latest on top.
    let room = MAX_VERTICES - BOOT_VERTICES - 3000;
    const kept = near.filter(({ mark }) => (room -= verticesOf(mark)) > 0).map((n) => n.mark);
    const layer = (m: Mark) => (m.stamp === 'mud' ? 0 : STAMPS[m.stamp].strip || STAMPS[m.stamp].width > 0.4 ? 1 : 2) * 1000 + m.madeAt - this.moment.now;
    kept.sort((a, b) => layer(a) - layer(b));
    this.job = { marks: kept, bark, at: 0, vertex: BOOT_VERTICES };
    this.writeBits(x, z);
  }

  private signMark(s: Sign): Mark {
    const f = footingAt(this.o.world, s.x, s.z, this.snow(s.x, s.z));
    if (s.stamp === 'mud') return { stamp: 'mud', x: s.x, z: s.z, heading: s.heading, right: true, scale: s.scale, depth: 0.012, through: 0, substrate: 'soil', clarity: 0.6, madeAt: this.moment.now, maker: s.maker, seed: s.seed };
    // Things pawed or pressed hard show on any ground.
    const depth = { bed: 0.09, scuffle: 0.07, wings: 0.09, roost: 0.16, scrape: 0.05, scratch: 0.045 }[s.stamp as string] ?? 0.05;
    const onSnow = f.substrate === 'snow';
    return {
      stamp: s.stamp!, x: s.x, z: s.z, heading: s.heading, right: s.seed % 2 === 0, scale: s.scale, depth: onSnow ? Math.min(depth, f.snow) : Math.min(depth, 0.035), substrate: f.substrate,
      clarity: onSnow || s.stamp === 'scrape' || s.stamp === 'scratch' ? 1 : 0.45, madeAt: s.madeAt, maker: s.maker, seed: s.seed,
      through: s.stamp === 'scrape' || s.stamp === 'scratch' ? 1 : onSnow ? Math.max(0, 1 - (f.snow - depth) / 0.05) : 0,
    };
  }

  /** Ground colour under a print, remembered by the metre or two. */
  private soilAt(x: number, z: number, substrate: Substrate): THREE.Color {
    const key = (Math.floor(x / 1.5) + 2048) * 8192 + Math.floor(z / 1.5) + 2048 + (substrate === 'mud' ? 67108864 : 0);
    let c = this.soil.get(key);
    if (!c) {
      if (this.soil.size > 4000) this.soil.clear();
      c = new THREE.Color();
      if (Math.max(Math.abs(x), Math.abs(z)) < HALF_EXTENT) c.copy(REACH_SOIL);
      else wildGround(this.o.land, x, z, this.sheet.at(x, z, this.p0).ny, c);
      c.lerp(WET_SOIL, substrate === 'mud' ? 0.62 : 0.3);
      this.soil.set(key, c);
    }
    return c;
  }

  private lay(): void {
    const job = this.job!;
    const start = performance.now();
    for (; job.at < job.marks.length; job.at++) {
      if (job.at % 16 === 15 && performance.now() - start > LAY_BUDGET) return;
      const next = this.writeMark(this.back, job.vertex, job.marks[job.at]);
      if (next < 0) {
        job.at = job.marks.length;
        break;
      }
      job.vertex = next;
    }
    for (const b of job.bark) {
      const next = this.writeBark(this.back, job.vertex, b);
      if (next < 0) break;
      job.vertex = next;
    }
    this.show(job.vertex);
    this.job = null;
  }

  /** Moves the finished marks into view, leaving boot prints as they are. */
  private show(vertices: number): void {
    const g = this.mesh.geometry;
    const live = this.live();
    // Boot prints age along with the rest.
    this.boots.forEach((b, i) => b && this.writeMark(live, i * 4, b, i));
    for (const [name, size] of ATTRIBUTES) {
      const a = g.attributes[name] as THREE.BufferAttribute;
      const from = BOOT_VERTICES * size;
      (a.array as Float32Array).set(this.back[name].subarray(from, vertices * size), from);
      a.clearUpdateRanges();
      a.addUpdateRange(0, vertices * size);
      a.needsUpdate = true;
    }
    const index = g.index!;
    index.clearUpdateRanges();
    index.addUpdateRange(0, this.indexCount);
    index.needsUpdate = true;
    g.setDrawRange(0, this.indexCount);
  }

  private indexCount = BOOTS * 6;
  private readonly tone = new THREE.Color();

  private put(to: Arrays, v: number, p: GroundPoint, x: number, z: number, lift: number): void {
    to.position[v * 3] = x + p.nx * lift;
    to.position[v * 3 + 1] = p.y + p.ny * lift;
    to.position[v * 3 + 2] = z + p.nz * lift;
    to.normal[v * 3] = p.nx;
    to.normal[v * 3 + 1] = p.ny;
    to.normal[v * 3 + 2] = p.nz;
  }

  /** Writes one mark from vertex `v` on; returns the next free vertex, or -1 when the mesh is full. */
  private writeMark(to: Arrays, v: number, m: Mark, boot = -1): number {
    const s = STAMPS[m.stamp];
    const w = s.width * m.scale;
    const l = s.length * m.scale;
    const nx = boot >= 0 ? 1 : cellsAcross(m, s.width);
    const ny = boot >= 0 ? 1 : cellsAcross(m, s.length);
    const count = (nx + 1) * (ny + 1);
    if (v + count > MAX_VERTICES) return -1;
    if (boot < 0) {
      // The first mark of a job starts the index again behind the boots.
      if (v === BOOT_VERTICES) this.indexCount = BOOTS * 6;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, this.indexCount += 6) this.square(this.index(), this.indexCount, v + j * (nx + 1) + i, nx);
    }
    const sin = Math.sin(m.heading);
    const cos = Math.cos(m.heading);
    const [u0, v0, u1, v1] = s.uv;
    const wear = wearOf(m, this.moment);
    // Bare mud between the prints is as pale as their rims, or nothing would show in it.
    const soil = m.stamp === 'mud' ? this.tone.copy(m.maker ? LITTER : this.soilAt(m.x, m.z, m.substrate)).multiplyScalar(m.maker ? 1.1 : 1.55) : this.soilAt(m.x, m.z, m.substrate);
    // Snow lets feet drag and grains fall back; nothing in it is as sharp as in mud.
    const soft = STAMPS[m.stamp].strip ? 0.35 : m.substrate === 'snow' ? 0.14 : m.substrate === 'mud' ? 0.02 : 0.25;
    const strength = m.substrate === 'snow' ? 1 : Math.min(1, m.clarity * (m.substrate === 'mud' ? 1.2 : 1.6));
    const mirror = m.right ? 1 : -1;
    for (let j = 0; j <= ny; j++) {
      const fy = j / ny;
      for (let i = 0; i <= nx; i++, v++) {
        const fx = i / nx;
        const across = (fx - 0.5) * w;
        const along = (fy - 0.5) * l;
        const x = m.x + cos * across + sin * along;
        const z = m.z + sin * across - cos * along;
        const p = this.sheet.at(x, z, this.p0);
        if (this.lift) p.y += this.lift(x, z);
        // Wide marks bridge the creases of the ground, so they ride a little higher to clear them.
        this.put(to, v, p, x, z, w > 0.4 ? 0.012 : 0.004);
        to.uv[v * 2] = m.right ? u0 + (u1 - u0) * fx : u1 - (u1 - u0) * fx;
        to.uv[v * 2 + 1] = v0 + (v1 - v0) * fy;
        const inset = 0.0006;
        to.rect.set([u0 + inset, v0 + inset, u1 - inset, v1 - inset], v * 4);
        to.axis.set([cos * mirror, 0, sin * mirror, s.cell * m.scale * mirror], v * 4);
        const fade = (m.fade0 ?? 1) * (1 - fy) + (m.fade1 ?? 1) * fy;
        to.look.set([Math.min(1.3, soft + wear * (1 - soft)), KIND[m.substrate], m.depth, strength * fade], v * 4);
        to.tint.set([soil.r, soil.g, soil.b, m.through], v * 4);
      }
    }
    return v;
  }

  /** The player's own print. Cheap: four vertices in a ring of slots. */
  step(x: number, z: number, yaw: number, now = this.moment.now): void {
    if (wetAt(this.o.world, x, z)) return;
    const f = footingAt(this.o.world, x, z, this.snow(x, z));
    if (f.clarity < 0.3) return;
    this.bootCount++;
    const right = this.bootCount % 2 === 0;
    const heading = -yaw;
    const side = right ? 0.085 : -0.085;
    const depth = f.substrate === 'snow' ? Math.min(0.055, f.snow) : f.substrate === 'mud' ? 0.02 : 0.008;
    const mark: Mark = {
      stamp: 'boot', x: x + Math.cos(heading) * side, z: z + Math.sin(heading) * side, heading: heading + (right ? 0.12 : -0.12), right, scale: 1, depth, substrate: f.substrate, clarity: f.clarity,
      madeAt: now, maker: 'you', seed: this.bootCount, through: f.substrate === 'snow' ? Math.max(0, 1 - (f.snow - depth) / 0.05) : 0,
    };
    const slot = this.bootCount % BOOTS;
    this.boots[slot] = mark;
    this.writeMark(this.live(), slot * 4, mark, slot);
    for (const [name, size] of ATTRIBUTES) {
      const a = this.mesh.geometry.attributes[name] as THREE.BufferAttribute;
      a.addUpdateRange(slot * 4 * size, 4 * size);
      a.needsUpdate = true;
    }
  }

  private live(): Arrays {
    return Object.fromEntries(ATTRIBUTES.map(([name]) => [name, (this.mesh.geometry.attributes[name] as THREE.BufferAttribute).array])) as Arrays;
  }

  /** Forgets the player's own trail, after new snow or a new game. */
  clearBoots(): void {
    this.boots.fill(null);
    const look = this.mesh.geometry.attributes.look as THREE.BufferAttribute;
    (look.array as Float32Array).fill(0, 0, BOOT_VERTICES * 4);
    look.addUpdateRange(0, BOOT_VERTICES * 4);
    look.needsUpdate = true;
  }

  // ---------------------------------------------------------------- marks on trunks

  /** Lays a grid on the trunk as it is drawn, by looking in at it from outside. */
  private bark(tree: GrownTree, sign: BarkSign): BarkMark {
    const s = STAMPS[sign.stamp];
    const y = tree.y + sign.height;
    const miss: BarkMark = { sign, grid: null, x: tree.x, y, z: tree.z };
    const trunk = this.o.trunk(tree);
    if (!trunk) return miss;
    const { geometry, matrix } = trunk;
    const pos = geometry.attributes.position;
    const index = geometry.index;
    const h = s.length * sign.scale;
    const tri: number[] = [];
    const reach = Math.max(0.2, tree.dbhCm / 100);
    const a = new THREE.Vector3();
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    // Only the bole near the mark, in world space.
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      let near = false;
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < 3; k++) {
        const c = corners[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(matrix);
        near ||= Math.hypot(c.x - tree.x, c.z - tree.z) < reach;
        lo = Math.min(lo, c.y);
        hi = Math.max(hi, c.y);
      }
      if (near && hi > y - h * 0.6 && lo < y + h * 0.6) for (const c of corners) tri.push(c.x, c.y, c.z);
    }
    const ray = new THREE.Ray();
    const look = (angle: number, height: number, out: THREE.Vector3): boolean => {
      ray.direction.set(-Math.cos(angle), 0, -Math.sin(angle));
      ray.origin.set(tree.x + Math.cos(angle) * 2, height, tree.z + Math.sin(angle) * 2);
      let best = Infinity;
      for (let i = 0; i < tri.length; i += 9) {
        const hit = ray.intersectTriangle(corners[0].fromArray(tri, i), corners[1].fromArray(tri, i + 3), corners[2].fromArray(tri, i + 6), false, a);
        const d = hit ? ray.origin.distanceTo(hit) : Infinity;
        if (d < best) {
          best = d;
          out.copy(a);
        }
      }
      return best < 3;
    };
    const mid = new THREE.Vector3();
    if (!look(sign.facing, y, mid)) return miss;
    const r = Math.max(0.015, Math.hypot(mid.x - tree.x, mid.z - tree.z));
    const nx = 6;
    const ny = 6;
    // A young stem is narrower than the mark: wrap no further than the eye can follow.
    const w = Math.min(s.width * sign.scale, r * 2.7);
    const points = new Float32Array((nx + 1) * (ny + 1) * 3);
    const normals = new Float32Array(points.length);
    const p = new THREE.Vector3();
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const angle = sign.facing - ((i / nx - 0.5) * w) / r;
        const height = y + (j / ny - 0.5) * h;
        if (!look(angle, height, p)) p.set(tree.x + Math.cos(angle) * r, height, tree.z + Math.sin(angle) * r);
        const k = (j * (nx + 1) + i) * 3;
        normals.set([Math.cos(angle), 0, Math.sin(angle)], k);
        points.set([p.x + Math.cos(angle) * 0.006, p.y, p.z + Math.sin(angle) * 0.006], k);
      }
    }
    return { sign, grid: { nx, ny, points, normals }, x: mid.x, y, z: mid.z };
  }

  private writeBark(to: Arrays, v: number, b: BarkMark): number {
    const { nx, ny, points, normals } = b.grid!;
    const n = (nx + 1) * (ny + 1);
    if (v + n > MAX_VERTICES) return -1;
    if (v === BOOT_VERTICES) this.indexCount = BOOTS * 6;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, this.indexCount += 6) this.square(this.index(), this.indexCount, v + j * (nx + 1) + i, nx);
    const s = STAMPS[b.sign.stamp];
    const [u0, v0, u1, v1] = s.uv;
    const wood = OLD_WOOD[b.sign.stamp];
    const depth = { sapsucker: 0.005, pileated: 0.05, rub: 0.004 }[b.sign.stamp];
    const wear = b.sign.stamp === 'rub' && this.season === 'winter' ? 0.4 : 0.1;
    for (let k = 0; k < n; k++, v++) {
      const i = k % (nx + 1);
      const j = Math.floor(k / (nx + 1));
      to.position.set(points.subarray(k * 3, k * 3 + 3), v * 3);
      to.normal.set(normals.subarray(k * 3, k * 3 + 3), v * 3);
      to.uv.set([u0 + (u1 - u0) * (i / nx), v0 + (v1 - v0) * (j / ny)], v * 2);
      to.rect.set([u0, v0, u1, v1], v * 4);
      // +u runs to the right as the trunk is faced.
      to.axis.set([normals[k * 3 + 2], 0, -normals[k * 3], s.cell * b.sign.scale], v * 4);
      to.look.set([wear, 2, depth, 1], v * 4);
      to.tint.set([wood.r, wood.g, wood.b, b.sign.stamp === 'rub' ? 0.12 : 0.72], v * 4);
    }
    return v;
  }

  // ---------------------------------------------------------------- droppings and twigs

  /** Shows the droppings and twigs near by. Each is modelled once and kept while its story is near. */
  private writeBits(x: number, z: number): void {
    const near: Sign[] = [];
    for (const t of this.told.values()) for (const s of t.story.signs) if (s.kind !== 'mark' && Math.hypot(s.x - x, s.z - z) < 26) near.push(s);
    if (near.length === this.shown.length && near.every((s, i) => s === this.shown[i])) return;
    this.shown = near;
    const up = new THREE.Vector3();
    const parts = near.map((s) => {
      let b = this.models.get(s);
      if (!b) {
        b = new Bits();
        const p = this.sheet.at(s.x, s.z, this.p0);
        writeSign(b, s, p.y + (this.lift?.(s.x, s.z) ?? 0), up.set(p.nx, p.ny, p.nz));
        this.models.set(s, b);
      }
      return b;
    });
    this.fillBits(parts);
  }

  private fillBits(parts: readonly Bits[]): void {
    const g = new THREE.BufferGeometry();
    // Never empty: a mesh without vertices would build no pipeline while the game loads.
    const lists = parts.length ? parts : [{ position: [0, -99, 0, 0, -99, 0, 0, -99, 0], normal: [0, 1, 0, 0, 1, 0, 0, 1, 0], color: new Array<number>(9).fill(0), index: [0, 1, 2] }];
    for (const name of ['position', 'normal', 'color'] as const) {
      const all = new Float32Array(lists.reduce((n, b) => n + b[name].length, 0));
      let at = 0;
      for (const b of lists) {
        all.set(b[name], at);
        at += b[name].length;
      }
      g.setAttribute(name, new THREE.BufferAttribute(all, 3));
    }
    const index = new Uint32Array(lists.reduce((n, b) => n + b.index.length, 0));
    let at = 0;
    let first = 0;
    for (const b of lists) {
      for (const i of b.index) index[at++] = i + first;
      first += b.position.length / 3;
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    this.bits.geometry.dispose();
    this.bits.geometry = g;
  }

  // ---------------------------------------------------------------- reading them

  /** Prints and sign within reach of a careful look. `state` says what each is; `id` is the maker. */
  observables(x: number, z: number, range = 5): Observable[] {
    const out: Array<{ o: Observable; d: number }> = [];
    const add = (o: Observable, d: number, f: Found): void => {
      this.found.set(o, f);
      out.push({ o, d });
    };
    for (const t of this.told.values()) {
      t.marks.forEach((list, i) => {
        if (!list || this.moment.now - t.story.trails[i].madeAt > 5) return;
        for (const m of list) {
          const d = Math.hypot(m.x - x, m.z - z);
          if (d > range || !m.maker || STAMPS[m.stamp].strip || wearOf(m, this.moment) > 1.1) continue;
          add({ kind: 'fauna', id: m.maker, x: m.x, y: this.sheet.at(m.x, m.z, this.p0).y, z: m.z, radius: Math.max(0.035, STAMPS[m.stamp].length * m.scale * 0.42), state: 'tracks' }, d, { mark: m, trail: t.story.trails[i], story: t.story });
        }
      });
      for (const s of t.story.signs) {
        const d = Math.hypot(s.x - x, s.z - z);
        if (d > range + 3 || wearOf({ madeAt: s.madeAt, substrate: 'mud', seed: s.seed }, this.moment) > GONE + 0.6) continue;
        const y = this.sheet.at(s.x, s.z, this.p0).y + (SIGN_HEIGHT[s.kind] ?? 0.02);
        add({ kind: 'fauna', id: s.maker, x: s.x, y, z: s.z, radius: s.stamp === 'scratch' ? 0.22 : SIGN_RADIUS[s.kind], state: s.state }, d, { sign: s, story: t.story });
      }
    }
    out.sort((a, b) => a.d - b.d);
    const near = out.slice(0, 60).map((n) => n.o);
    for (const b of this.trunks.values()) {
      if (!b?.grid || Math.hypot(b.x - x, b.z - z) > 9) continue;
      const o: Observable = { kind: 'fauna', id: b.sign.maker, x: b.x, y: b.y, z: b.z, radius: STAMPS[b.sign.stamp].length * 0.42, state: b.sign.state };
      this.found.set(o, { bark: b });
      near.push(o);
    }
    return near;
  }

  /** What is known about something returned by observables(), or null when it is not a mark. */
  reading(o: Observable | null): TrackFinding | null {
    const f = o && this.found.get(o);
    if (!f) return null;
    const { now } = this.moment;
    if ('bark' in f) return { key: `bark:${f.bark.x.toFixed(1)},${f.bark.z.toFixed(1)}`, maker: f.bark.sign.maker, state: f.bark.sign.state, substrate: 'soil', ageDays: 5, wear: 0.5, tale: '' };
    if ('sign' in f) {
      const s = f.sign;
      const substrate = footingAt(this.o.world, s.x, s.z, this.snow(s.x, s.z)).substrate;
      return { key: `${f.story.id}:${s.state}`, maker: s.maker, state: s.state, substrate, ageDays: now - s.madeAt, wear: wearOf({ madeAt: s.madeAt, substrate, seed: s.seed }, this.moment), tale: f.story.tale };
    }
    const { mark: m, trail } = f;
    const list = this.told.get(f.story.id)?.marks[f.story.trails.indexOf(trail)] ?? [];
    const s = Math.sin(m.heading);
    const c = Math.cos(m.heading);
    const span = Math.max(0.5, Math.min(4.2, STAMPS[m.stamp].length * 14));
    const pattern = list.flatMap((q) => {
      const dx = q.x - m.x;
      const dz = q.z - m.z;
      const along = dx * s - dz * c;
      const across = dx * c + dz * s;
      const strip = STAMPS[q.stamp].strip;
      return !strip && q.maker && Math.abs(along) < span && Math.abs(across) < span * 0.4 ? [{ stamp: q.stamp, along, across, turn: q.heading - m.heading, right: q.right, scale: q.scale }] : [];
    });
    return {
      key: trail.id, maker: m.maker, state: 'tracks', substrate: m.substrate, ageDays: now - m.madeAt, wear: wearOf(m, this.moment), tale: f.story.tale,
      print: { stamp: m.stamp, right: m.right, scale: m.scale }, pattern, gait: m.gait, trail: { from: trail.from, to: trail.to, resting: trail.resting }, heading: m.heading,
    };
  }

  /**
   * An animal that should be found where its own fresh trail stops, offered once as the player comes within reach
   * but is not yet on top of it. Whoever owns the animals puts it there.
   */
  makerAhead(x: number, z: number, min = 16, max = 48): TrailEnd | null {
    for (const e of this.planner.makers(this.moment, x, z, max)) {
      if (this.met.has(e.trail) || !this.told.has(e.trail.split(':')[0]) || Math.hypot(e.x - x, e.z - z) < min) continue;
      this.met.add(e.trail);
      return e;
    }
    return null;
  }

  /** Stories the player is standing among, for notes and tests. */
  stories(): Story[] {
    return [...this.told.values()].map((t) => t.story);
  }

  /** Where the nearest story of a kind can be read, within a long walk. For tests and tours. */
  find(kind: string, x = 0, z = 0, state?: string): { x: number; z: number; story: Story } | null {
    let best: { x: number; z: number; story: Story; d: number } | null = null;
    for (const e of this.planner.episodes(this.moment, x, z, 2400)) {
      if (e.kind !== kind) continue;
      const story = e.build();
      if (state && !story.signs.some((s) => s.state === state)) continue;
      const d = Math.hypot(e.x - x, e.z - z) + rnd(e.x) * 0.01;
      if (story.trails.length + story.signs.length && (!best || d < best.d)) best = { x: e.x, z: e.z, story, d };
    }
    return best;
  }
}
