import * as THREE from 'three/webgpu';
import { DECLINATION, bearingOfYaw, turn, wrap360 } from '../nature/Bearing';
import { dialReading, localAttraction, offCourse, stepNeedle, type Iron, type Needle } from '../nature/Wayfinding';
import { buildCompass, createCompassUniforms, type CompassParts } from './CompassModel';

const RAD = Math.PI / 180;

/** Where the compass is held, in metres from the eye, and how far its dial is tipped back from facing the reader. */
interface Pose {
  x: number;
  y: number;
  z: number;
  tip: number;
}
const LOWERED: Pose = { x: 0.03, y: -0.3, z: -0.2, tip: 78 };
const RAISED: Pose = { x: 0, y: -0.066, z: -0.2, tip: 34 };
const CLOSE: Pose = { x: 0, y: -0.004, z: -0.114, tip: 14 };

/** Degrees of the ring that the thumb takes at one push, before it lifts and reaches back for the next. */
const PUSH = 13;
/** Degrees the ring may trail behind the hand that is turning it. */
const SLACK = 1.2;

const ease = (t: number) => t * t * (3 - 2 * t);

export interface CompassHolder {
  yaw: number;
  pitch: number;
  speed: number;
  position: { x: number; z: number };
}

export interface CompassLight {
  night: number;
  daylight: number;
  /** Colour of the horizon. */
  haze: THREE.Color;
  /** 0 (open ground) – 1 (closed canopy). */
  canopy: number;
}

/** The compass in the player's hand: its needle, ring and screw, and how it is held. */
export class Compass {
  readonly root = new THREE.Group();
  /** Held up in front of the player. */
  up = false;
  /** Brought close to read. */
  close = false;
  /** Bearing the ring is set to, and is turning toward. */
  bezel = 0;
  /** Whether a key is turning the ring, which then keeps right up with it. */
  gripped = false;
  /** Where the declination screw stands. */
  adjustment = 0;
  /** Old iron lying about the valley. */
  irons: readonly Iron[] = [];
  readonly needle: Needle = { angle: DECLINATION, rate: 0 };
  /** Local attraction where the player stands, degrees. */
  pull = 0;
  heading = 0;

  private readonly parts: CompassParts;
  private readonly uniforms = createCompassUniforms();
  private raise = 0;
  private near = 0;
  private shownBezel = 0;
  private shownScrew = 0;
  /** The thumb on the ring: how far round it has gone with it (degrees), whether it is reaching back, how far it is off the ring and how hard on it. */
  private readonly thumb = { at: 0, to: 0, back: false, lift: 0, lean: 0, idle: Infinity };
  private lastYaw = 0;
  private lag = 0;
  private stride = 0;
  private time = 0;
  private readonly bubble = { x: 0, y: 14, vx: 0, vy: 0 };
  private readonly quat = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  constructor(camera: THREE.Camera) {
    this.parts = buildCompass(this.uniforms);
    this.root.name = 'compass';
    this.root.add(this.parts.body, this.parts.bezel, this.parts.needle, this.parts.glass);
    this.root.scale.setScalar(0.001);
    this.root.visible = false;
    camera.add(this.root);
  }

  /** 0 (in the pocket) – 1 (held up). */
  get raised(): number {
    return ease(this.raise);
  }

  /** The bearing it would give for the way the player now faces, going by where the needle actually is. */
  get reading(): number {
    return dialReading(this.heading, this.needle.angle, this.adjustment);
  }

  /** Degrees still to turn, right positive, to bring red into the shed. */
  get off(): number {
    return offCourse(this.bezel, this.heading, this.needle.angle, this.adjustment);
  }

  /** Whether the needle has all but stopped swinging. */
  get steady(): boolean {
    return Math.abs(this.needle.rate) < 3 && Math.abs(turn(this.needle.angle, DECLINATION + this.pull)) < 1;
  }

  tick(dt: number, holder: CompassHolder, sky: CompassLight): void {
    this.raise = THREE.MathUtils.clamp(this.raise + (this.up ? dt / 0.42 : -dt / 0.3), 0, 1);
    this.heading = bearingOfYaw(holder.yaw);
    const turned = -turn(0, ((holder.yaw - this.lastYaw) / RAD) % 360);
    this.lastYaw = holder.yaw;
    this.root.visible = this.raise > 0;
    if (!this.root.visible) {
      // In the pocket the needle keeps to north; only its last few degrees of swing are left to see.
      this.needle.angle = wrap360(DECLINATION + 25);
      this.needle.rate = 0;
      this.near = 0;
      return;
    }
    this.time += dt;
    this.near = THREE.MathUtils.clamp(this.near + (this.close && this.up ? dt / 0.3 : -dt / 0.24), 0, 1);

    const { x, z } = holder.position;
    this.pull = localAttraction(x, z, this.irons);
    const pace = holder.speed / 3.2;
    const tilt = Math.max(0, Math.abs(holder.pitch / RAD) - 8);
    stepNeedle(this.needle, dt, { north: DECLINATION + this.pull, turnRate: dt > 0 ? turned / dt : 0, shake: pace, tilt, time: this.time });

    this.pose(dt, turned, pace);
    this.turnParts(dt, tilt);
    this.light(dt, sky);
  }

  private pose(dt: number, turned: number, pace: number): void {
    const up = ease(this.raise);
    const near = ease(this.near);
    const at = (k: keyof Pose) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(LOWERED[k], RAISED[k], up), CLOSE[k], near * up);
    // The hand trails a little behind a quick turn, and rises and falls with each step.
    this.lag += (THREE.MathUtils.clamp(turned / Math.max(dt, 1 / 240) / 200, -1, 1) - this.lag) * (1 - Math.exp(-dt * 9));
    this.stride += dt * (4.6 + 2.4 * Math.min(2, pace));
    const sway = Math.min(1.6, pace) * (1 - 0.4 * near);
    const breath = Math.sin(this.time * 1.5) * 0.0006;
    this.root.position.set(at('x') - this.lag * 0.007 + Math.cos(this.stride) * 0.0032 * sway, at('y') + breath + Math.sin(this.stride * 2) * 0.0036 * sway, at('z'));
    this.root.rotation.set(-at('tip') * RAD + Math.sin(this.stride * 2 + 0.6) * 0.022 * sway, 0, this.lag * 0.05 + Math.cos(this.stride) * 0.02 * sway);
  }

  private turnParts(dt: number, tilt: number): void {
    const trail = turn(this.shownBezel, this.bezel) * Math.exp(-dt * (this.gripped ? 30 : 14));
    const shown = wrap360(this.bezel - (this.gripped ? THREE.MathUtils.clamp(trail, -SLACK, SLACK) : trail));
    this.moveThumb(dt, turn(this.shownBezel, shown));
    this.shownBezel = shown;
    this.shownScrew += (this.adjustment - this.shownScrew) * (1 - Math.exp(-dt * 20));
    const ring = this.shownBezel * RAD;
    this.parts.bezel.rotation.z = ring;
    const needle = -turn(0, this.needle.angle - this.heading) * RAD;
    this.parts.needle.rotation.set(0, 0, needle);
    // The red end dips toward the earth, more so when the dial is far from level.
    this.parts.needle.rotateX(-(1.2 + 0.05 * Math.min(60, tilt)) * RAD);
    const u = this.uniforms;
    u.needleOnDial.value = needle - ring;
    u.shed.value = -this.shownScrew * RAD;
    const c = Math.cos(ring);
    const s = Math.sin(ring);
    u.shadow.value.set(0.7 * c - 1.2 * s, -0.7 * s - 1.2 * c);
  }

  /** Pushes the ring round, lifts, reaches back for another push, and comes to rest where it began. */
  private moveThumb(dt: number, moved: number): void {
    const t = this.thumb;
    const turning = Math.abs(moved) > 0.02;
    t.idle = turning ? 0 : t.idle + dt;
    if (t.back) {
      t.at += (t.to - t.at) * (1 - Math.exp(-dt * 24));
      if (Math.abs(t.to - t.at) < 1.5) t.back = false;
    } else if (turning) {
      t.at = THREE.MathUtils.clamp(t.at + moved, -PUSH, PUSH);
      if (Math.abs(t.at) === PUSH) {
        t.back = true;
        t.to = -Math.sign(moved) * PUSH * 0.8;
      }
    } else if (t.idle > 0.3) t.at *= Math.exp(-dt * 6);
    t.lift += ((t.back ? 1 : 0) - t.lift) * (1 - Math.exp(-dt * 30));
    t.lean += ((t.idle < 0.3 && !t.back ? 1 : 0) - t.lean) * (1 - Math.exp(-dt * 18));
    this.uniforms.thumb.value.set(t.at * RAD, t.lift, t.lean);
  }

  /** The bubble, and the light the glass reflects. */
  private light(dt: number, sky: CompassLight): void {
    const u = this.uniforms;
    this.root.updateMatrix();
    // Which way is up, seen from the dial.
    this.root.parent!.getWorldQuaternion(this.quat).multiply(this.root.quaternion).invert();
    this.v.set(0, 1, 0).applyQuaternion(this.quat);
    const b = this.bubble;
    const reach = 16.5;
    const level = Math.hypot(this.v.x, this.v.y) || 1;
    const out = Math.min(1, level * 3) * reach;
    const h = Math.min(dt, 0.05);
    b.vx += (((this.v.x / level) * out - b.x) * 60 - b.vx * 9) * h;
    b.vy += (((this.v.y / level) * out - b.y) * 60 - b.vy * 9) * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
    const r = Math.hypot(b.x, b.y);
    if (r > reach) {
      b.x *= reach / r;
      b.y *= reach / r;
    }
    u.bubble.value.set(b.x, b.y);
    u.night.value = sky.night;
    u.woods.value = 0.55 + 0.4 * sky.canopy;
    u.haze.value.set(sky.haze.r, sky.haze.g, sky.haze.b);
    u.sky.value.set(0.42, 0.52, 0.66).multiplyScalar(0.04 + 0.96 * sky.daylight).lerp(u.haze.value, 0.35);
  }
}
