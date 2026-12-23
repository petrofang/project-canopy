import * as THREE from 'three/webgpu';
import type { GrownTree } from '../nature/Forest';
import { LENS, dayOf, hourOf, levelTilt, pointInView, type Frame, type Mount } from '../nature/TrailCam';
import type { FaunaRecord } from '../nature/types';
import { altitudeOf, sunVector } from '../sky/Astronomy';
import { seasonOf, dayOfSeason } from '../sim/Seasons';
import { createAnimal, type Animal } from './fauna/AnimalModels';
import type { SceneManager } from './SceneManager';
import { CASE, buildTrailCam, type Outline, type TrailCamModel } from './TrailCamModel';
import { EYE_RADIANCE, FILM, addReading, developDay, developNight, drawStamp, drawWeather, type Exposure } from './TrailCamFilm';

const RAD = Math.PI / 180;
/** Below this height of the sun (degrees) the camera switches to its infrared lamps. */
const LAMPS_ON = -2.5;
/** Seconds the shutter stays open by night, and by day. */
const SHUTTER = { night: 0.05, day: 0.012 };
/** Longest smear drawn, in steps. */
const MAX_STEPS = 7;
/** Milliseconds a frame may spend bringing distant ground up to date before a picture is taken. */
const SETTLE_MS = 60;

/** How brightly each animal's eyes throw back light: those with a mirror behind the retina far outshine the rest. */
const SHINE: Array<[RegExp, number]> = [
  [/deer|moose|fox|bobcat|coyote|raccoon|lynx/, 1],
  [/fisher|marten|mink|otter|skunk|flying_squirrel|weasel|ermine/, 0.75],
  [/bear|hare|opossum|owl|woodcock/, 0.5],
  [/porcupine|beaver/, 0.25],
];
const shineOf = (id: string) => SHINE.find(([re]) => re.test(id))?.[1] ?? 0.08;

export const isNight = (at: number): boolean => altitudeOf(sunVector(at / 24)) < LAMPS_ON;

/** A trunk in front of the player that would hold a strap, and how the camera would hang on it. */
export interface Aim {
  tree: GrownTree;
  /** True bearing it would face, back past the player. */
  heading: number;
  height: number;
}

/** Where exactly a camera sits on its trunk. */
export interface Hold {
  tree: GrownTree;
  mount: Mount;
  /** Back of the case, against the bark. */
  seat: THREE.Vector3;
  outline: Outline;
}

export interface PhotoOrder {
  mount: Mount;
  frame: Frame;
  record: FaunaRecord | null;
  shot: [number, number];
  name: string;
  done(image: HTMLCanvasElement): void;
}

interface Eye {
  index: number;
  radius: number;
}

/** Cameras hanging on trees, and the darkroom that makes their pictures. */
export class TrailCams {
  readonly group = new THREE.Group();
  /** Trunk diameters (m) a strap can hold. */
  readonly fits = { min: 0.11, max: 0.75 };
  private readonly scene: SceneManager;
  private readonly models: TrailCamModel[] = [buildTrailCam(), buildTrailCam()];
  /** Held up against a trunk before it is strapped, and Maren's own, waiting where she left it. */
  private readonly held = buildTrailCam();
  private readonly lost = buildTrailCam();
  private readonly lostAt: { x: number; z: number } | null;
  private readonly eyes: THREE.Mesh[];
  /** Ground in front of each hanging camera, where the stems have been tied back. */
  private readonly clearings: Array<Array<{ x: number; z: number; radius: number }>> = [[], []];

  constructor(scene: SceneManager) {
    this.scene = scene;
    this.group.name = 'trail-cameras';
    for (const m of [...this.models, this.held, this.lost]) this.group.add(m.root);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(EYE_RADIANCE, EYE_RADIANCE, EYE_RADIANCE), fog: false });
    this.eyes = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), glow));
    for (const e of this.eyes) {
      e.visible = false;
      this.group.add(e);
    }
    const wolf = scene['evidencePlan'].find((e) => e.id === 'wolf_tree');
    this.lostAt = wolf ? { x: wolf.x, z: wolf.z } : null;
    scene.scene.add(this.group);
  }

  /** Shows everything once so its shaders are built behind the title screen; call the result to put it away. */
  reveal(): () => void {
    const hidden: THREE.Object3D[] = [];
    this.group.traverse((o) => {
      if (!o.visible) hidden.push(o);
      o.visible = true;
      o.frustumCulled = false;
    });
    return () => {
      for (const o of hidden) o.visible = false;
      this.group.traverse((o) => (o.frustumCulled = true));
    };
  }

  // ---------------------------------------------------------------- on the tree

  /** The trunk in front of the player that would take a camera, facing back at them. */
  trunkAhead(): Aim | null {
    const { position: p, pitch } = this.scene.player;
    const f = this.scene.player.forward();
    let best: GrownTree | null = null;
    let bestScore = 0.86;
    for (const t of this.scene.landscape.trees.near(p.x, p.z, 3)) {
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      const straight = ((t.x - p.x) * f.x + (t.z - p.z) * f.z) / Math.max(d, 1e-3);
      if (t.dbhCm < this.fits.min * 100 || t.dbhCm > this.fits.max * 100 || d > 2.7 || straight < bestScore) continue;
      best = t;
      bestScore = straight;
    }
    if (!best) return null;
    const eye = this.scene.camera.position.y;
    const reach = Math.hypot(best.x - p.x, best.z - p.z) - best.dbhCm / 200;
    const foot = this.scene.terrain.heightAt(best.x, best.z);
    const height = THREE.MathUtils.clamp(eye + Math.tan(pitch) * reach - foot, 0.22, 1.85);
    return { tree: best, heading: (Math.atan2(-f.x, f.z) / RAD + 360) % 360, height };
  }

  /** Works out how a camera sits against the bark. */
  hold({ tree, heading, height }: Aim): Hold {
    const y = this.scene.terrain.heightAt(tree.x, tree.z) + height;
    const outline = this.trunkOutline(tree, y, heading);
    // Rests on the farthest bark within the width of the case.
    const near = outline.filter(([x]) => Math.abs(x) < CASE.w * 0.55).map(([, z]) => z);
    const back = near.length ? Math.max(...near) : Math.max(...outline.map(([, z]) => z));
    const out = back + 0.002;
    const dir = new THREE.Vector3(Math.sin(heading * RAD), 0, -Math.cos(heading * RAD));
    const seat = new THREE.Vector3(tree.x, y, tree.z).addScaledVector(dir, out);
    const lens = seat.clone().addScaledVector(dir, CASE.lensZ);
    const tilt = levelTilt(this.scene.terrain, lens.x, lens.y, lens.z, heading);
    return { tree, seat, outline: outline.map(([x, z]) => [x, z - out]), mount: { x: lens.x, y: lens.y + CASE.lensY, z: lens.z, heading, tilt, height } };
  }

  /** Outline of the bark at a height, about the trunk's middle, turned so that +z is the way the camera faces. */
  private trunkOutline(tree: GrownTree, y: number, heading: number): Outline {
    const drawn = this.scene.landscape.forest.trees.find((t) => Math.abs(t.x - tree.x) < 0.01 && Math.abs(t.z - tree.z) < 0.01);
    const r = tree.dbhCm / 200;
    const round: Outline = Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * Math.PI * 2) * r, Math.sin((i / 20) * Math.PI * 2) * r]);
    const bark = drawn?.meshes.tiers[0][0].geometry.attributes.position;
    if (!drawn || !bark) return round;
    const m = new THREE.Matrix4().fromArray(drawn.matrix);
    const v = new THREE.Vector3();
    // Rings of the trunk above and below, brought to this height along the line between them.
    const rings = new Map<number, Array<[number, number, number]>>();
    for (let i = 0; i < bark.count; i++) {
      v.fromBufferAttribute(bark, i).applyMatrix4(m);
      if (Math.abs(v.y - y) > 1.4 || Math.hypot(v.x - tree.x, v.z - tree.z) > r * 2.2 + 0.1) continue;
      const key = Math.round(v.y * 8);
      if (!rings.has(key)) rings.set(key, []);
      rings.get(key)!.push([v.x - tree.x, v.y, v.z - tree.z]);
    }
    const whole = [...rings.values()].filter((g) => g.length >= 5).map((g) => ({ g, y: g.reduce((s, p) => s + p[1], 0) / g.length }));
    const below = whole.filter((g) => g.y <= y).sort((a, b) => b.y - a.y)[0];
    const above = whole.filter((g) => g.y > y).sort((a, b) => a.y - b.y)[0];
    const c = Math.cos(heading * RAD);
    const s = Math.sin(heading * RAD);
    // Into the camera's frame: +z is (sin, -cos) of the heading, +x its left-hand side seen from the front.
    const local = (x: number, z: number): [number, number] => [-x * c - z * s, x * s - z * c];
    const SECTORS = 96;
    const radius = (g: Array<[number, number, number]>) => {
      const around = g.map(([x, , z]) => local(x, z)).sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
      return Array.from({ length: SECTORS }, (_, k) => {
        const angle = ((k + 0.5) / SECTORS) * Math.PI * 2;
        const [dx, dz] = [Math.cos(angle), Math.sin(angle)];
        // Trunks are drawn with flat sides, so the bark lies on the straight line between two corners.
        for (let i = 0; i < around.length; i++) {
          const [ax, az] = around[i];
          const [ex, ez] = [around[(i + 1) % around.length][0] - ax, around[(i + 1) % around.length][1] - az];
          const cross = dx * ez - dz * ex;
          if (Math.abs(cross) < 1e-9) continue;
          const out = (ax * ez - az * ex) / cross;
          const along = (ax * dz - az * dx) / cross;
          if (out > 0 && along >= -1e-6 && along <= 1 + 1e-6) return out;
        }
        return r;
      });
    };
    const a = below && radius(below.g);
    const b = above && radius(above.g);
    if (!a && !b) return round;
    const t = a && b ? (y - below.y) / Math.max(0.01, above.y - below.y) : 0;
    return Array.from({ length: SECTORS }, (_, k) => {
      const ra = (a ?? b)![k];
      const rb = (b ?? a)![k];
      const q = ra + (rb - ra) * t;
      const angle = ((k + 0.5) / SECTORS) * Math.PI * 2;
      return [Math.cos(angle) * q, Math.sin(angle) * q];
    });
  }

  private pose(model: TrailCamModel, seat: THREE.Vector3, heading: number, tilt: number): void {
    model.root.position.copy(seat);
    // The model looks along +z; a bearing runs clockwise from -z. A wedge behind the case gives the tilt.
    model.root.rotation.set(-tilt * RAD * 0.5, Math.PI - heading * RAD, 0, 'YXZ');
    model.root.visible = true;
  }

  /** Hangs camera `slot` where it is recorded to be, or puts it away. */
  hang(slot: number, at: { mount: Mount; tree: { x: number; z: number } } | null): void {
    const model = this.models[slot];
    this.clearings[slot] = at ? [[0.6, 0.65], [1.6, 0.95], [2.8, 1.35]].map(([d, radius]) => ({ ...pointInView(at.mount, d, 0), radius })) : [];
    this.scene.clearGround();
    if (!at) {
      model.root.visible = false;
      return;
    }
    const tree = this.scene.landscape.trees.near(at.tree.x, at.tree.z, 0.5)[0];
    if (!tree) {
      const { x, y, z, heading, tilt } = at.mount;
      this.pose(model, new THREE.Vector3(x - Math.sin(heading * RAD) * CASE.lensZ, y, z + Math.cos(heading * RAD) * CASE.lensZ), heading, tilt);
      model.tie(null);
      return;
    }
    const h = this.hold({ tree, heading: at.mount.heading, height: at.mount.height });
    model.tie(h.outline);
    this.pose(model, h.seat, at.mount.heading, at.mount.tilt);
  }

  get cleared(): Array<{ x: number; z: number; radius: number }> {
    return this.clearings.flat();
  }

  /** Holds a camera up against a trunk to try it, or lowers it. */
  offer(h: Hold | null): void {
    this.held.root.visible = !!h;
    if (!h) return;
    this.held.root.children[1].visible = false;
    this.pose(this.held, h.seat, h.mount.heading, h.mount.tilt);
  }

  /** Maren's camera on the wolf tree, until the player has worked out that wood and taken it. */
  showLost(show: boolean): void {
    const at = this.lostAt;
    if (!show || !at || this.lost.root.visible) {
      if (!show) this.lost.root.visible = false;
      return;
    }
    const { player, evidence, terrain } = this.scene;
    if (Math.hypot(player.position.x - at.x, player.position.z - at.z) > 45) return;
    const heading = 40;
    const y = terrain.heightAt(at.x, at.z) + 1.15;
    // The great trunk is a model of its own; feel for its bark from all round.
    const ray = new THREE.Raycaster();
    const outline: Outline = [];
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dir = new THREE.Vector3(-Math.cos(a) * Math.cos(heading * RAD) + Math.sin(a) * Math.sin(heading * RAD), 0, -Math.cos(a) * Math.sin(heading * RAD) - Math.sin(a) * Math.cos(heading * RAD));
      ray.set(new THREE.Vector3(at.x, y, at.z).addScaledVector(dir, 3), dir.clone().negate());
      ray.far = 3;
      const hit = ray.intersectObjects(evidence.group.children.filter((o) => Math.hypot(o.position.x - at.x, o.position.z - at.z) < 1), true)[0];
      if (hit) outline.push([Math.cos(a) * (3 - hit.distance), Math.sin(a) * (3 - hit.distance)]);
    }
    if (outline.length < 12) return;
    const front = Math.max(...outline.filter(([x]) => Math.abs(x) < 0.12).map(([, z]) => z));
    // Its bark is deeply ridged, and the strap lies on the ridges.
    this.lost.tie(outline.map(([x, z]) => [x * 1.03, z * 1.03 - front]));
    this.pose(this.lost, new THREE.Vector3(at.x + Math.sin(heading * RAD) * front, y, at.z - Math.cos(heading * RAD) * front), heading, 0);
    this.lost.root.rotation.z = 0.09;
  }

  /** Whether the player is looking at Maren's camera. */
  get facingLost(): boolean {
    return this.lost.root.visible && this.looksAt(this.lost.root.position, 3.2);
  }

  /** Whether the player looks at a point from close by. */
  looksAt(p: THREE.Vector3Like, range: number): boolean {
    const eye = this.scene.camera.position;
    const to = new THREE.Vector3(p.x - eye.x, p.y - eye.y, p.z - eye.z);
    const d = to.length();
    return d < range && to.dot(this.scene.camera.getWorldDirection(new THREE.Vector3())) / d > Math.cos(Math.atan2(0.28, d));
  }

  // ---------------------------------------------------------------- the darkroom

  private readonly orders: PhotoOrder[] = [];
  private busy: { order: PhotoOrder; stage: Stage } | null = null;
  private away = false;
  private target: THREE.RenderTarget | null = null;
  private readonly lens = new THREE.PerspectiveCamera(LENS.up, FILM.width / FILM.height, 0.05, 4200);
  private readonly lamp = new Borrowed();
  private readonly bodies: { hidden: Array<[THREE.Object3D, number]>; lights: Array<[THREE.Light, number]> } = { hidden: [], lights: [] };

  /** Asks for a picture. The newest request is made first. */
  order(o: PhotoOrder): void {
    this.orders.push(o);
  }

  cancelOrders(): void {
    this.orders.length = 0;
  }

  get developing(): boolean {
    return this.busy !== null || this.orders.length > 0;
  }

  /**
   * Takes one step towards the pictures asked for, in place of drawing the player's view; the screen keeps its last
   * picture meanwhile. Returns whether it used this frame.
   */
  expose(): boolean {
    if (!this.busy) {
      const order = this.orders.pop();
      if (!order) {
        if (this.away) this.comeBack();
        return false;
      }
      this.busy = { order, stage: new Stage(order) };
    }
    const { stage } = this.busy;
    if (stage.waiting) return true;
    const { sim, atmosphere } = { sim: this.scene['sim'], atmosphere: this.scene.atmosphere };
    const view = this.scene['view'];
    const now = { zoom: view.zoom, glass: view.glass, day: sim.day, phase: atmosphere.phase, preset: atmosphere.preset, canopy: atmosphere.canopy, clouds: atmosphere.clouds, exposure: this.scene.renderer.toneMappingExposure };
    this.away = true;
    try {
      sim.day = dayOf(stage.order.frame.at);
      atmosphere.preset = 'cycle';
      atmosphere.phase = hourOf(stage.order.frame.at) / 24;
      if (this.travel(stage, now.day)) this.take(stage);
    } catch (err) {
      console.warn('A trail camera picture failed', err);
      stage.finish(null);
      this.busy = null;
    } finally {
      sim.day = now.day;
      view.zoom = now.zoom;
      view.glass = now.glass;
      atmosphere.preset = now.preset;
      atmosphere.phase = now.phase;
      atmosphere.canopy = now.canopy;
      atmosphere.clouds = now.clouds;
      this.scene.renderer.toneMappingExposure = now.exposure;
    }
    return true;
  }

  /** Brings the world round the camera to its hour and season. Returns whether it is ready. */
  private travel(stage: Stage, today: number): boolean {
    const s = this.scene;
    const { mount, frame } = stage.order;
    const a = s.atmosphere;
    this.lens.position.set(mount.x, mount.y, mount.z);
    this.lens.rotation.set(mount.tilt * RAD, -mount.heading * RAD, 0, 'YXZ');
    this.lens.updateMatrixWorld();
    a.yearDay = s.yearDay;
    const wet = frame.sky === 'thunderstorm' ? 1 : frame.sky === 'rain' ? 0.6 : 0;
    a.setStorm(wet);
    a.clouds = frame.sky === 'clear' ? 0.05 : frame.sky === 'overcast' || frame.sky === 'fog' || frame.sky === 'snow' ? 0.95 : now(frame);
    a.canopy = Math.min(1, s.landscape.trees.near(mount.x, mount.z, 14).filter((t) => t.scale > 0.35).length / 4);
    a.update(0, this.lens.position);
    if (stage.settled) return true;

    const until = performance.now() + SETTLE_MS;
    s['applyYear'](0);
    const view = s['view'];
    view.zoom = 1;
    view.glass = null;
    view.invalidate();
    view.update(this.lens, a.lightDir);
    const then = dayOf(frame.at);
    // Plants change little within a season, and changing them is slow; today's will do for last week's picture.
    const day = seasonOf(today) === seasonOf(then) ? today : then;
    const near = Math.hypot(s.player.position.x - mount.x, s.player.position.z - mount.z) < 30;
    s.landscape.wild.update(this.lens.position, near ? 8 : 40);
    let more = false;
    do more = s.trails.update(mount.x, mount.z) || s.evidence.update(mount.x, mount.z);
    while (more && performance.now() < until);
    s.landscape.updateLod(view);
    s.trees.tick();
    s.foliage.tick(0, view, true);
    do s.understory.update(view, true, seasonOf(day), dayOfSeason(day));
    while (!s.understory.settled && performance.now() < until);
    stage.settled = !more && s.understory.settled;
    if (stage.settled) s.understory.update(view, true, seasonOf(day), dayOfSeason(day));
    return stage.settled;
  }

  private take(stage: Stage): void {
    const { renderer, scene, atmosphere, camp, terrain } = this.scene;
    const { order } = stage;
    const { record } = order;
    const night = stage.night;
    this.target ??= new THREE.RenderTarget(FILM.width, FILM.height, {
      // The same make as the screen's own buffer, so every material's pipeline already fits it.
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.ColorManagement.workingColorSpace as THREE.ColorSpace,
      samples: renderer.samples, depthBuffer: renderer.depth, stencilBuffer: renderer.stencil, generateMipmaps: false,
    });
    if (record && !stage.animal) stage.place(record, this.scene, this.lens);
    if (stage.animal) scene.add(stage.animal.object);
    this.dressSet(night);
    if (night) {
      const lamp = this.lamp.borrow(camp['light']);
      // Lit from a little above the real lamps, or everything that lies flat would be left dark.
      lamp.position.set(order.mount.x, order.mount.y + 0.6, order.mount.z);
      lamp.color.setRGB(1, 1, 1);
      lamp.intensity = 46;
      lamp.distance = 0;
      lamp.decay = 1.75;
      lamp.updateMatrixWorld();
      (scene.background as THREE.Color).setRGB(0, 0, 0);
      scene.environmentIntensity = 0.004;
      // Light thrown back off the ground fills the shadows, and all of it dies away with distance: a black fog does both.
      atmosphere['hemi'].color.setRGB(1, 1, 1);
      atmosphere['hemi'].groundColor.setRGB(1, 1, 1);
      atmosphere['hemi'].intensity = 0.38;
      const air = atmosphere['dome'].state;
      air.fogAway.value.setRGB(0, 0, 0);
      air.fogToward.value.setRGB(0, 0, 0);
      atmosphere['fogDensity'].value = 0.052;
      stage.step(this.lens, terrain);
      if (stage.animal && record) stage.lightEyes(this.eyes, shineOf(record.id), this.lens);
    } else {
      stage.step(this.lens, terrain);
      atmosphere.sun.shadow.autoUpdate = false;
      atmosphere.sun.shadow.needsUpdate = true;
    }
    const before = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.lens);
    } finally {
      renderer.setRenderTarget(before);
      stage.animal?.object.removeFromParent();
      this.strikeSet();
    }
    stage.waiting = true;
    renderer
      .readRenderTargetPixelsAsync(this.target, 0, 0, FILM.width, FILM.height)
      .then((pixels) => {
        stage.waiting = false;
        addReading(stage.exposure, pixels as Uint16Array, 1 / stage.steps, this.scene.backend === 'WebGL2');
        if (++stage.taken < stage.steps) return;
        stage.finish(develop(order, stage.exposure, night));
        this.busy = null;
      })
      .catch((err: unknown) => {
        console.warn('A trail camera picture could not be read back', err);
        stage.finish(null);
        this.busy = null;
      });
  }

  /** Clears the scene of the player, the living cast and this very camera; by night, of all light but the lamps. */
  private dressSet(night: boolean): void {
    const { hidden, lights } = this.bodies;
    const s = this.scene;
    const hide = (o: THREE.Object3D) => {
      hidden.push([o, o.layers.mask]);
      o.layers.mask = 0;
    };
    // Layers rather than visibility: a hidden light would make three.js rebuild every material.
    const drawn = (o: THREE.Object3D) => (o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine;
    for (const root of [s.camera, s.fauna.group, s.wildlife.group, s.highlight, this.group]) root.traverse((o) => drawn(o) && !this.eyes.includes(o as THREE.Mesh) && hide(o));
    if (!night) return;
    s.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) {
        const l = o as THREE.Light;
        lights.push([l, l.intensity]);
        l.intensity = 0;
      } else if (drawn(o) && o.layers.mask && !this.eyes.includes(o as THREE.Mesh)) {
        // Skies, mist and other things that glow of themselves are dark to the lamps.
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[];
        if ((o as THREE.Sprite).isSprite || (!Array.isArray(m) && (m as THREE.MeshBasicMaterial).isMeshBasicMaterial) || (!Array.isArray(m) && /Basic/.test(m.type))) hide(o);
      }
    });
  }

  private strikeSet(): void {
    const { hidden, lights } = this.bodies;
    for (const [o, mask] of hidden) o.layers.mask = mask;
    for (const [l, intensity] of lights) l.intensity = intensity;
    hidden.length = lights.length = 0;
    this.lamp.restore();
    for (const e of this.eyes) e.visible = false;
  }

  /** Returns every part of the world to where and when the player is. */
  private comeBack(): void {
    this.away = false;
    const s = this.scene;
    s.atmosphere.setStorm(s['sim'].weather.stormDays > 0 ? 1 : 0);
    s.atmosphere.update(0, s.camera.position);
    s['applyYear'](0);
    s['view'].invalidate();
    s.atmosphere.sun.shadow.needsUpdate = true;
  }
}

/**
 * The camp's lamp, moved to the camera for a night picture and then put back. A light of the camera's own would be
 * paid for by every material in the valley, on every frame.
 */
class Borrowed {
  private light: THREE.PointLight | null = null;
  private readonly at = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private distance = 0;
  private decay = 0;

  borrow(light: THREE.PointLight): THREE.PointLight {
    this.light = light;
    this.at.copy(light.position);
    this.color.copy(light.color);
    this.distance = light.distance;
    this.decay = light.decay;
    return light;
  }

  restore(): void {
    if (!this.light) return;
    this.light.position.copy(this.at);
    this.light.color.copy(this.color);
    this.light.distance = this.distance;
    this.light.decay = this.decay;
    this.light = null;
  }
}

/** Clouds left to the date itself. */
const now = (f: Frame): number | null => (f.sky === 'fair' ? null : 0.8);

function develop(order: PhotoOrder, exposure: Exposure, night: boolean): HTMLCanvasElement {
  const { frame } = order;
  const altitude = altitudeOf(sunVector(frame.at / 24));
  const look = { seed: frame.seed, sky: frame.sky };
  const picture = night ? developNight(exposure, look) : developDay(exposure, look, THREE.MathUtils.clamp(1 - (altitude + 1) / 9, 0, 1));
  const c = document.createElement('canvas');
  c.width = FILM.width;
  c.height = FILM.height + FILM.strip * 2;
  const g = c.getContext('2d')!;
  g.putImageData(picture, 0, FILM.strip);
  g.translate(0, FILM.strip);
  drawWeather(g, frame.sky, night, frame.seed);
  drawStamp(g, { yearDay: frame.at / 24, hour: hourOf(frame.at), tempC: frame.tempC, shot: order.shot, name: order.name });
  return c;
}

/** Height above the bare ground of whatever lies there to stand on, such as the sticks of a dam. */
function footing({ terrain, evidence }: SceneManager, x: number, z: number): number {
  const REACH = 1.3;
  const ground = terrain.heightAt(x, z);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, ground + REACH, z), new THREE.Vector3(0, -1, 0), 0, REACH);
  const near = evidence.group.children.filter((o) => Math.hypot(o.position.x - x, o.position.z - z) < 12);
  const hit = ray.intersectObjects(near, true)[0];
  return hit ? REACH - hit.distance : 0;
}

/** One picture in the making. */
class Stage {
  readonly order: PhotoOrder;
  readonly night: boolean;
  readonly exposure: Exposure = { width: FILM.width, height: FILM.height, light: new Float32Array(FILM.width * FILM.height * 3) };
  settled = false;
  waiting = false;
  taken = 0;
  /** Moments the open shutter is split into, to smear whatever moves. */
  steps = 1;
  animal: Animal | null = null;
  private eyes: Eye[] = [];
  private readonly from = new THREE.Vector3();
  /** Height (m) of a dam, mound or log underfoot. */
  private lift = 0;

  constructor(order: PhotoOrder) {
    this.order = order;
    this.night = isNight(order.frame.at);
  }

  finish(image: HTMLCanvasElement | null): void {
    this.animal?.dispose();
    this.animal = null;
    if (image) this.order.done(image);
  }

  place(record: FaunaRecord, scene: SceneManager, lens: THREE.PerspectiveCamera): void {
    const { frame: f, mount } = this.order;
    const animal = createAnimal(record, { season: seasonOf(dayOf(f.at)), seed: f.seed * 0.618 });
    const { x, z } = pointInView(mount, f.distance ?? 4, f.off ?? 0);
    const speed = f.speed ?? 0;
    const pose = f.pose ?? 'walk';
    this.animal = animal;
    animal.object.rotation.order = 'YXZ';
    this.from.set(x, 0, z);
    // Long enough for the pose to settle and the stride to reach any point.
    const time = (f.seed % 977) * 0.37;
    for (let k = 40; k > 0; k--) animal.animate(pose, time - k / 30, 1 / 30, speed);
    const focal = FILM.height / 2 / Math.tan((lens.fov / 2) * RAD);
    const travel = ((speed * this.shutter) / Math.max(1, f.distance ?? 4)) * focal;
    this.steps = Math.max(1, Math.min(MAX_STEPS, Math.ceil(travel / 3)));
    this.eyes = findEyes(animal);
    if (pose !== 'swim') this.lift = footing(scene, x, z);
    this.ground(scene.terrain);
  }

  private get shutter(): number {
    return this.night ? SHUTTER.night : SHUTTER.day;
  }

  /** Stands the animal on the slope, or floats it. */
  private ground(terrain: { heightAt(x: number, z: number): number; waterSurfaceAt(x: number, z: number): number | null }): void {
    const { object, size } = this.animal!;
    const f = this.order.frame;
    const theta = Math.PI - (f.facing ?? 0) * RAD;
    const gone = (f.speed ?? 0) * this.shutter * (this.taken / this.steps);
    const x = this.from.x + Math.sin(theta) * gone;
    const z = this.from.z + Math.cos(theta) * gone;
    if (f.pose === 'swim') object.position.set(x, terrain.waterSurfaceAt(x, z) ?? terrain.heightAt(x, z), z);
    else {
      const reach = size * 0.28;
      const fore = terrain.heightAt(x + Math.sin(theta) * reach, z + Math.cos(theta) * reach);
      const hind = terrain.heightAt(x - Math.sin(theta) * reach, z - Math.cos(theta) * reach);
      object.position.set(x, (fore + hind) / 2 - 0.012 + this.lift, z);
      object.rotation.x = -Math.atan2(fore - hind, reach * 2);
    }
    object.rotation.y = theta;
  }

  /** Moves the animal on to this moment of the exposure. */
  step(_lens: THREE.PerspectiveCamera, terrain: SceneManager['terrain']): void {
    if (!this.animal) return;
    const f = this.order.frame;
    const dt = this.shutter / this.steps;
    if (this.taken) this.animal.animate(f.pose ?? 'walk', (f.seed % 977) * 0.37 + this.taken * dt, dt, f.speed ?? 0);
    this.ground(terrain);
    this.animal.object.updateMatrixWorld(true);
  }

  /** Puts a spark in each eye that faces the lamps. */
  lightEyes(sparks: THREE.Mesh[], shine: number, lens: THREE.PerspectiveCamera): void {
    const mesh = this.animal!.object.children.find((o): o is THREE.SkinnedMesh => (o as THREE.SkinnedMesh).isSkinnedMesh);
    if (!mesh || this.eyes.length < 2) return;
    const at = this.eyes.map((e) => mesh.localToWorld(mesh.getVertexPosition(e.index, new THREE.Vector3())));
    const mid = at[0].clone().add(at[1]).multiplyScalar(0.5);
    const ahead = new THREE.Vector3(0, 0, 1).transformDirection(headMatrix(mesh, this.eyes[0].index));
    this.eyes.forEach((e, k) => {
      const spark = sparks[k];
      const out = at[k].clone().sub(mid).normalize();
      const to = lens.position.clone().sub(at[k]);
      const d = to.length();
      // Eyes look outward and forward; the mirror behind them answers over a wide cone.
      const facing = out.multiplyScalar(0.62).addScaledVector(ahead, 0.78).normalize().dot(to.divideScalar(d));
      const strength = shine * THREE.MathUtils.smoothstep(facing, -0.12, 0.5);
      spark.visible = strength > 0.04;
      if (!spark.visible) return;
      // Never smaller than the sensor can catch, since the flare is what the eye notices.
      const r = Math.max(e.radius * 0.8, d * 0.0011) * (0.5 + 0.5 * strength);
      spark.position.copy(at[k]).addScaledVector(to, r * 0.8);
      spark.scale.setScalar(r);
      spark.updateMatrixWorld();
    });
  }
}

/** Rotation of the bone that carries a vertex, relative to its rest. */
function headMatrix(mesh: THREE.SkinnedMesh, index: number): THREE.Matrix4 {
  const weights = mesh.geometry.attributes.skinWeight;
  const bones = mesh.geometry.attributes.skinIndex;
  let best = 0;
  for (let k = 1; k < 4; k++) if (weights.getComponent(index, k) > weights.getComponent(index, best)) best = k;
  const b = bones.getComponent(index, best);
  return new THREE.Matrix4().multiplyMatrices(mesh.skeleton.bones[b].matrixWorld, mesh.skeleton.boneInverses[b]);
}

const eyeCache = new WeakMap<THREE.BufferGeometry, Eye[]>();

/** Finds an animal's eyes by their wet shine: the glossiest dark patches either side of the head. */
function findEyes(animal: Animal): Eye[] {
  const mesh = animal.object.children.find((o): o is THREE.SkinnedMesh => (o as THREE.SkinnedMesh).isSkinnedMesh);
  const g = mesh?.geometry;
  if (!g) return [];
  let found = eyeCache.get(g);
  if (found) return found;
  found = [];
  const { position: p, paintA, paintB } = g.attributes;
  for (const side of [1, -1]) {
    const wet: number[] = [];
    if (paintA && paintB) for (let i = 0; i < p.count; i++) if (paintB.getW(i) > 0.87 && Math.sign(p.getX(i)) === side && paintA.getX(i) + paintA.getY(i) + paintA.getZ(i) < 0.9) wet.push(i);
    if (!wet.length) continue;
    const c = new THREE.Vector3();
    for (const i of wet) c.add(new THREE.Vector3().fromBufferAttribute(p, i));
    c.divideScalar(wet.length);
    const far = (i: number) => c.distanceTo(new THREE.Vector3().fromBufferAttribute(p, i));
    found.push({ index: wet.reduce((a, b) => (far(b) < far(a) ? b : a)), radius: Math.max(...wet.map(far)) });
  }
  eyeCache.set(g, found);
  return found;
}
