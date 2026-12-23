import * as THREE from 'three/webgpu';
import { fireAdvice, readCamp, type CampSpot, type SiteConditions } from '../nature/Campsite';
import type { Land } from '../nature/Land';
import { CampGhost, TENT, buildFlames, buildHalo, buildLightCamp, buildStation, emberGlow, lanternGlow, type CampModel, type GhostTone } from './CampModels';

/** Within this distance (m) of either camp the player can sleep, wait and rest. */
export const CAMP_RANGE = 6;
/** Camps farther off than this are not drawn. */
const DRAW_RANGE = 320;
/** The light camp's fire is out whenever the player is farther away than this (m). */
const ATTENDED = 40;
const FIRE_COLOR = new THREE.Color(0xffa055);
const CANDLE_COLOR = new THREE.Color(0xffa95c);
/** Cell (m) of the remembered ground heights under the preview. */
const CELL = 0.5;

interface Circle {
  x: number;
  z: number;
  radius: number;
}
/** What the player walks around, and where no grass grows, in each camp's own frame. */
const STATION_SOLID: Array<[number, number, number]> = [[0, 0, 0.5], [-3.9, -3.15, 1.15], [-3.1, -2.5, 1.2], [-2.2, -1.77, 1.1], [2.75, -1.35, 0.55]];
const STATION_BARE: Array<[number, number, number]> = [...STATION_SOLID, [0, 0, 1.3]];
const TENT_SOLID: Array<[number, number, number]> = [-0.7, 0, 0.7].map((a) => [TENT.x + a * Math.cos(TENT.angle), TENT.z + a * Math.sin(TENT.angle), 0.5]);
const TENT_BARE: Array<[number, number, number]> = [...TENT_SOLID.map(([x, z, r]): [number, number, number] => [x, z, r + 0.28]), [1.3, 0.5, 0.45], [0.62, 1.12, 0.25], [-0.98, 0.5, 0.3]];

interface Ground {
  readonly land: Land;
  heightAt(x: number, z: number): number;
}

/** A camp standing in the world. */
interface Pitched {
  model: CampModel;
  root: THREE.Group;
  flames: THREE.Mesh;
  halo: THREE.Sprite;
  /** Whether flames stand in the hearth right now. */
  burning: boolean;
}

export interface CampMarker {
  id: 'station' | 'tent';
  glyph: string;
  label: string;
  x: number;
  z: number;
}

/**
 * The field station and the light camp the player carries. One lamp serves both, because adding a light
 * at run time makes three.js rebuild every material: it goes to whichever camp is nearer.
 */
export class Camp {
  readonly group = new THREE.Group();
  readonly station: THREE.Vector3;
  /** Where the light camp stands, or null while it is packed. */
  spot: CampSpot | null = null;
  /** Whether an open fire does no harm at the light camp today, and why. */
  fire: { ok: boolean; why: string } = { ok: false, why: '' };
  /** Called when tents or fires come and go. */
  onChange: (() => void) | null = null;

  private readonly terrain: Ground;
  private readonly light = new THREE.PointLight(FIRE_COLOR, 0, 18, 1.8);
  private readonly home: Pitched;
  private readonly tent: Pitched;
  private readonly ghost = new CampGhost();
  private readonly heights = new Map<number, number>();
  /** The camp the lamp is at, and how far it has faded in. */
  private lit: Pitched | null = null;
  private fade = 0;

  constructor(terrain: Ground, station: THREE.Vector3) {
    this.terrain = terrain;
    this.station = station;
    this.home = this.stand(buildStation(this.groundAround(station.x, station.z, 0)), 0.85);
    this.home.root.position.copy(station);
    this.setBurning(this.home, true);
    this.tent = this.stand(buildLightCamp(() => 0), 0.52);
    this.tent.root.visible = false;
    this.group.add(this.light, this.ghost.mesh);
  }

  private stand(model: CampModel, flameSize: number): Pitched {
    const flames = buildFlames(flameSize);
    const halo = buildHalo(2.3 * flameSize);
    const root = new THREE.Group();
    root.add(model.group, flames, halo);
    this.group.add(root);
    const camp = { model, root, flames, halo, burning: false };
    this.setBurning(camp, false);
    return camp;
  }

  private setBurning(camp: Pitched, burning: boolean): void {
    camp.burning = burning;
    const { model, flames, halo } = camp;
    flames.position.fromArray(model.fire);
    flames.visible = burning;
    if (model.coals) model.coals.visible = burning;
    if (this.lit === camp) this.fade = 0;
    halo.position.fromArray(burning ? model.fire : model.lamp);
    if (burning) halo.position.y += 0.25;
  }

  /** Ground height around a point in its own frame, relative to the point. */
  private groundAround(x: number, z: number, yaw: number): (dx: number, dz: number) => number {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const base = this.terrain.heightAt(x, z);
    return (dx, dz) => this.terrain.heightAt(x + dx * c + dz * s, z - dx * s + dz * c) - base;
  }

  // ---------------------------------------------------------------- pitching

  /** Sets up the light camp, moving it if it stands elsewhere. */
  pitch(spot: CampSpot): void {
    this.spot = { ...spot };
    const { root, model } = this.tent;
    root.remove(model.group);
    // Materials are shared; only the geometry, shaped to the ground, belongs to this pitch.
    model.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.tent.model = buildLightCamp(this.groundAround(spot.x, spot.z, spot.yaw));
    root.add(this.tent.model.group);
    root.position.set(spot.x, this.terrain.heightAt(spot.x, spot.z), spot.z);
    root.rotation.y = spot.yaw;
    root.visible = true;
    this.setBurning(this.tent, false);
    this.onChange?.();
  }

  pack(): void {
    this.spot = null;
    this.tent.root.visible = false;
    this.onChange?.();
  }

  save(): CampSpot | null {
    return this.spot && { ...this.spot };
  }

  /** Restores a saved camp; anything unreadable leaves it packed. */
  load(saved: unknown): void {
    const spot = readCamp(saved);
    if (spot) this.pitch(spot);
    else this.pack();
  }

  /** Lays the light camp's small hearth, or does without, as weather and season change. */
  setConditions(now: SiteConditions): void {
    if (!this.spot) return;
    this.fire = fireAdvice(this.terrain.land.habitatAt(this.spot.x, this.spot.z), now);
    this.tent.model.hearth!.visible = this.fire.ok;
  }

  // ---------------------------------------------------------------- where things are

  /** Flame of the lantern on the station's work table. */
  get stationLamp(): THREE.Vector3 {
    return new THREE.Vector3().fromArray(this.home.model.lamp).add(this.station);
  }

  /** The nearer camp and its distance (m). */
  nearest(x: number, z: number): { at: 'station' | 'tent'; distance: number } {
    const home = Math.hypot(x - this.station.x, z - this.station.z);
    const tent = this.spot ? Math.hypot(x - this.spot.x, z - this.spot.z) : Infinity;
    return tent < home ? { at: 'tent', distance: tent } : { at: 'station', distance: home };
  }

  /** Metres to the nearest crackling fire. */
  fireDistance(x: number, z: number): number {
    const home = Math.hypot(x - this.station.x, z - this.station.z);
    return this.spot && this.tent.burning ? Math.min(home, Math.hypot(x - this.spot.x, z - this.spot.z)) : home;
  }

  /** Both camps, for the compass and maps. */
  get markers(): CampMarker[] {
    const out: CampMarker[] = [{ id: 'station', glyph: '⌂', label: 'field station', x: this.station.x, z: this.station.z }];
    if (this.spot) out.push({ id: 'tent', glyph: '△', label: 'your tent', x: this.spot.x, z: this.spot.z });
    return out;
  }

  private circles(station: Array<[number, number, number]>, tent: Array<[number, number, number]>): Circle[] {
    const out = station.map(([x, z, radius]) => ({ x: this.station.x + x, z: this.station.z + z, radius }));
    if (!this.spot) return out;
    const { x, z, yaw } = this.spot;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const [dx, dz, radius] of tent) out.push({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, radius });
    return out;
  }

  /** Solid parts near a point, for collisions. */
  obstacles(x: number, z: number): Circle[] {
    return this.nearest(x, z).distance > 9 ? [] : this.circles(STATION_SOLID, TENT_SOLID);
  }

  /** Ground covered by tents and hearths, where no grass stands. */
  get bareGround(): Circle[] {
    return this.circles(STATION_BARE, TENT_BARE);
  }

  // ---------------------------------------------------------------- preview

  /** Ground height read from a coarse grid that is filled in as it is needed: lookups are the slow part. */
  private readonly smoothHeight = (x: number, z: number): number => {
    const i = Math.floor(x / CELL);
    const j = Math.floor(z / CELL);
    const at = (a: number, b: number) => {
      const key = (a + 4096) * 8192 + b + 4096;
      let h = this.heights.get(key);
      if (h === undefined) this.heights.set(key, (h = this.terrain.heightAt(a * CELL, b * CELL)));
      return h;
    };
    const u = x / CELL - i;
    const v = z / CELL - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };

  showGhost(spot: CampSpot, tone: GhostTone): void {
    if (this.heights.size > 20000) this.heights.clear();
    this.ghost.setTone(tone);
    this.ghost.place(spot.x, spot.z, spot.yaw, this.smoothHeight);
    this.ghost.mesh.visible = true;
  }

  hideGhost(): void {
    this.ghost.mesh.visible = false;
  }

  // ---------------------------------------------------------------- every frame

  /**
   * Shows everything at once so its shaders can be compiled behind the title screen. Returns a function
   * that puts things back.
   */
  reveal(): () => void {
    const before: Array<[THREE.Object3D, boolean, boolean]> = [];
    this.group.traverse((o) => {
      before.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    return () => {
      for (const [o, visible, culled] of before) {
        o.visible = visible;
        o.frustumCulled = culled;
      }
    };
  }

  tick(dt: number, time: number, night: number, viewer: THREE.Vector3): void {
    // Slow, small wavering: a hearth breathes, a candle hardly moves.
    const breath = Math.sin(time * 1.7) * 0.5 + Math.sin(time * 2.9 + 1.3) * 0.3 + Math.sin(time * 4.7 + 0.4) * 0.2;
    emberGlow.value = 0.85 + breath * 0.15;
    lanternGlow.value = night * (1 + breath * 0.03);

    // A fire is only lit for the evening, and never left alone.
    const near = this.nearest(viewer.x, viewer.z);
    const evening = this.spot !== null && this.fire.ok && night > (this.tent.burning ? 0.02 : 0.1) && Math.hypot(this.spot.x - viewer.x, this.spot.z - viewer.z) < ATTENDED;
    if (evening !== this.tent.burning) this.setBurning(this.tent, evening);

    for (const camp of [this.home, this.tent]) {
      const pitched = camp === this.home || this.spot !== null;
      const away = camp.root.position.distanceTo(viewer);
      camp.root.visible = pitched && away < DRAW_RANGE;
      if (!camp.root.visible) continue;
      camp.flames.rotation.y = Math.atan2(viewer.x - camp.root.position.x, viewer.z - camp.root.position.z) - camp.root.rotation.y;
      camp.halo.material.opacity = night * (camp.burning ? 0.3 + breath * 0.03 : 0.34);
    }

    const host = near.at === 'tent' ? this.tent : this.home;
    if (this.lit !== host) {
      this.fade -= dt * 2;
      if (this.fade <= 0 || !this.lit) {
        this.lit = host;
        this.fade = 0;
      }
    } else this.fade = Math.min(1, this.fade + dt * 1.2);
    const { burning, model, root } = this.lit;
    this.light.position.fromArray(burning ? model.fire : model.lamp);
    this.light.position.y += burning ? 1.05 : 0.32;
    this.light.position.applyAxisAngle(THREE.Object3D.DEFAULT_UP, root.rotation.y).add(root.position);
    this.light.color.copy(burning ? FIRE_COLOR : CANDLE_COLOR);
    const strength = this.lit === this.home ? 5 + 17 * night : burning ? 3 + 12 * night : 7 * night;
    this.light.intensity = strength * this.fade * (1 + breath * (burning ? 0.12 : 0.04));
  }
}
