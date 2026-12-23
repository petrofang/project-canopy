import * as THREE from 'three/webgpu';
import { FocusWheel, Hands, MAGNIFICATION, TRUE_FIELD, lightGain, sharpness, usefulPower, type Seeing } from '../nature/Optics';
import { buildBinoculars, createBinocularUniforms } from './BinocularModel';
import { LensView } from './LensView';
import type { Sight } from './Sight';

const RAD = Math.PI / 180;
/** Seconds to bring them up, and to let them down. */
const UP = 0.56;
const DOWN = 0.38;
/** Share of the way up at which the eyecups meet the face: dark falls, and the view through the glass takes over. */
const DARK_FROM = 0.58;
const AT_EYE = 0.76;
const AIM_INTERVAL = 0.1;
/** Nobody runs with them at their eyes. */
const RUNNING = 4.6;
/** Share of the usual pace while watching where the glasses point instead of where the feet go. */
const SLOW = 0.42;
/**
 * An eye behind these glasses picks out about five times finer detail than a screen can show. Studying something draws
 * it closer to give that back: a deer needs little of it, a warbler all there is.
 */
const CLOSER = { least: 1.9, most: 5 };
/** Share of the field a studied animal should span. */
const SPAN = 0.1;

const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/** Chest height, just out of sight, and at the eyes. */
const LOW = { y: -0.4, z: -0.24, tip: -0.85 };
const HIGH = { y: -0.001, z: -0.034, tip: 0 };

export interface GlassesHolder {
  speed: number;
  crouching: boolean;
  position: { x: number; z: number };
  pace: number;
}

export interface GlassesLight {
  /** 0 (moonless night) – 1 (day). */
  light: number;
  haze: THREE.Color;
}

/** Something alive that the focus should prefer to the leaves around it. */
export interface Living {
  x: number;
  y: number;
  z: number;
  radius: number;
}

/**
 * The player's field glasses. Other systems read {@link raised}, {@link magnification}, {@link focusDistance} and
 * {@link seeing}; everything else is the business of the scene that draws them.
 */
export class Binoculars {
  /** Wanted at the eyes. */
  up = false;
  /** Wanted to study one thing: the eye settles on the middle of the field and the rest falls away. */
  intent: { radius: number; distance: number } | null = null;
  private attention = 1;
  readonly root: THREE.Group;
  readonly lens: LensView;
  readonly hands = new Hands();
  readonly focus = new FocusWheel();
  /** Animals about, for the focus to find. */
  living: () => readonly Living[] = () => [];
  /** Called when they start up or down, and as the wheel turns. */
  onSound: ((kind: 'up' | 'down' | 'wheel', volume: number) => void) | null = null;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly sight: Sight;
  private readonly cover: HTMLElement;
  private readonly uniforms = createBinocularUniforms();
  private raise = 0;
  private light = 1;
  /** Metres to what is in the middle of the field. */
  private subject = 60;
  private aimTimer = 0;
  private settle = 0;
  private dimmer = 0;
  private readonly eye = new THREE.Vector3();
  private readonly dir = new THREE.Vector3(0, 0, -1);
  private readonly lastDir = new THREE.Vector3(0, 0, -1);
  private readonly swim = new THREE.Vector2();
  private readonly turn = new THREE.Vector2();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1;

  constructor(camera: THREE.PerspectiveCamera, renderer: THREE.WebGPURenderer, container: HTMLElement, sight: Sight) {
    this.camera = camera;
    this.sight = sight;
    this.root = buildBinoculars(this.uniforms);
    this.root.visible = false;
    camera.add(this.root);
    this.lens = new LensView(renderer);
    this.cover = document.createElement('div');
    this.cover.className = 'glasses-cover';
    Object.assign(this.cover.style, { position: 'absolute', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none' });
    container.appendChild(this.cover);
  }

  /** Whether the player is looking through them now. */
  get raised(): boolean {
    return this.raise >= AT_EYE;
  }

  /** Times nearer things look: 8 through the glasses, 1 without. */
  get magnification(): number {
    return this.raised ? MAGNIFICATION : 1;
  }

  /** How much closer the middle of the field is drawn while studying; 1 when not. */
  get closer(): number {
    return this.attention;
  }

  /** Metres they are focused at. */
  get focusDistance(): number {
    return this.focus.distance;
  }

  /** What they are worth just now for telling detail, with these hands in this light. */
  get seeing(): Seeing {
    return { power: this.raised ? usefulPower(this.hands.sway, this.light) : 1 };
  }

  /** 0 (hanging at the chest) – 1 (at the eyes), for whatever else the hands hold. */
  get busy(): number {
    return smooth(0, 0.3, this.raise);
  }

  /** Whether they are pointed at open sky. */
  get skyward(): boolean {
    return this.raised && this.subject > 3000;
  }

  /** How sharp something at this distance (m) looks now, 0 – 1. */
  sharpAt(distance: number): number {
    return this.raised ? sharpness(distance, this.focus.distance) : 1;
  }

  /** Gives the wheel back to the focus assist. */
  refocus(): void {
    this.focus.release();
  }

  /** Turns the focus wheel by hand; positive for farther off. */
  turnWheel(notches: number): void {
    this.focus.turn(notches);
    this.onSound?.('wheel', 0.5);
  }

  /**
   * Call after the player has moved and before anything looks at the camera.
   * @returns whether the view has just passed to or from the glass
   */
  tick(dt: number, holder: GlassesHolder, sky: GlassesLight): boolean {
    const was = this.raised;
    const from = this.raise;
    if (this.up && holder.speed > RUNNING) this.up = false;
    this.raise = THREE.MathUtils.clamp(this.raise + (this.up ? dt / UP : -dt / DOWN), 0, 1);
    if (from === 0 && this.raise > 0) this.onSound?.('up', 1);
    if (this.raise < from && from === 1) this.onSound?.('down', 1);
    holder.pace = 1 - (1 - SLOW) * this.busy;
    this.light = sky.light;
    const { intent } = this;
    const want = intent ? THREE.MathUtils.clamp((SPAN * TRUE_FIELD * RAD * intent.distance) / (2 * intent.radius), CLOSER.least, CLOSER.most) : 1;
    this.attention += (want - this.attention) * (1 - Math.exp(-dt * 5));
    if (!this.raised || (!intent && this.attention < 1.002)) this.attention = 1;
    const { x, z } = holder.position;
    this.hands.step(dt, { speed: holder.speed, crouching: holder.crouching, braced: this.raise > 0 && this.sight.brace(x, z) });
    if (this.raise <= 0) {
      if (from > 0) this.show(sky);
      this.settle = 0;
      return was;
    }

    if (this.raised) {
      if (!was) this.aim(true);
      // The point looked at stays in the middle; the tremor grows in from nothing.
      this.settle = Math.min(1, this.settle + dt / 0.5);
      // Whoever studies something holds their breath.
      const k = RAD * this.settle * this.calm / Math.sqrt(this.attention);
      this.camera.rotation.y += this.hands.x * k;
      this.camera.rotation.x += this.hands.y * k;
      this.look(dt);
    }
    this.show(sky);
    return was !== this.raised;
  }

  private aim(start: boolean): void {
    this.camera.updateMatrixWorld();
    const e = this.camera.matrixWorld.elements;
    this.eye.set(e[12], e[13], e[14]);
    this.dir.set(-e[8], -e[9], -e[10]);
    const { eye, dir } = this;
    let ahead = this.sight.distance(eye, dir);
    let best = Infinity;
    for (const o of this.living()) {
      const dx = o.x - eye.x;
      const dy = o.y - eye.y;
      const dz = o.z - eye.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 1.5 || d > 500) continue;
      const off = Math.acos(Math.min(1, (dx * dir.x + dy * dir.y + dz * dir.z) / d)) - o.radius / d;
      if (off > 0.013 || off >= best) continue;
      if (d > ahead * 1.05 + 1.5 && this.sight.blocked(eye, o)) continue;
      best = off;
      ahead = d;
    }
    this.subject = Math.min(5000, ahead);
    if (start) {
      this.lastDir.copy(dir);
      this.focus.raise(this.subject);
      this.swim.set(0.7, -0.5);
    }
  }

  private look(dt: number): void {
    this.aimTimer -= dt;
    if (this.aimTimer <= 0) {
      this.aimTimer = AIM_INTERVAL;
      this.aim(false);
    }
    const e = this.camera.matrixWorld.elements;
    this.dir.set(-e[8], -e[9], -e[10]);
    const swing = this.dir.angleTo(this.lastDir) / RAD;
    // Turning fast leaves the eye behind for a moment, and dark swims in at one side.
    if (dt > 0) {
      const right = this.turn.set(e[0], e[2]);
      const across = ((this.dir.x - this.lastDir.x) * right.x + (this.dir.z - this.lastDir.z) * right.y) / dt;
      this.turn.set(THREE.MathUtils.clamp(across * 1.1, -0.5, 0.5), THREE.MathUtils.clamp(((this.dir.y - this.lastDir.y) / dt) * -1.1, -0.5, 0.5));
      this.swim.lerp(this.turn, 1 - Math.exp(-dt * 7));
    }
    this.lastDir.copy(this.dir);
    if (this.focus.step(dt, this.subject, swing)) this.onSound?.('wheel', 0.16);
    const u = this.lens;
    u.focus.value = 1 / this.focus.distance;
    u.open.value = smooth(AT_EYE, 1, this.raise);
    // The sky behind the stars gains nothing: magnified, it is spread as thin as it is gathered.
    this.dimmer += ((this.skyward && this.light < 0.4 ? 1 : 0) - this.dimmer) * (1 - Math.exp(-dt * 4));
    u.gain.value = THREE.MathUtils.lerp(lightGain(this.light), 1.05, this.dimmer);
    u.pupil.value = THREE.MathUtils.lerp(0.0052, 0.0027, this.light);
    u.eye.value.copy(this.swim);
  }

  /** Where the glasses are on their way up, and how dark it is behind the eyecups. */
  private show(sky: GlassesLight): void {
    const at = Math.min(1, this.raise / AT_EYE);
    const k = 1 - (1 - at) ** 2.2;
    this.root.visible = this.raise > 0 && !this.raised;
    this.root.position.set(0, THREE.MathUtils.lerp(LOW.y, HIGH.y, k), THREE.MathUtils.lerp(LOW.z, HIGH.z, k ** 1.6));
    this.root.rotation.set(LOW.tip * (1 - k), 0, 0.05 * Math.sin(at * Math.PI));
    this.uniforms.haze.value.set(sky.haze.r, sky.haze.g, sky.haze.b);
    this.uniforms.scene.value.set(sky.haze.r, sky.haze.g, sky.haze.b).multiplyScalar(1.15);
    const dark = this.raised ? 0 : smooth(DARK_FROM, AT_EYE - 0.02, this.raise);
    this.cover.style.opacity = String(dark);
  }
}

export { LENS_FOV, lensTurn } from './LensView';
