import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp, float, floor, fract, max, mix, normalize, positionGeometry, screenSize, sin, smoothstep, step, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { dice, type Act, type Stage } from './Stage';

const PHOTINUS = 0;
const CANDLE = 1;
const PHOTURIS = 2;
const ANSWER = 3;
const LIGHTS = 1150;
const SPREAD = 88;
/** Slices along each streak of light. */
const SLICES = 12;

type F = Node<'float'>;

/**
 * The old field on the best night of July. Four signals, each true to its maker: Photinus males drawing short rising
 * strokes low over the grass, candle fireflies guttering amber in the damp, Photuris flashing green along the trees,
 * and now and then an answer from below. All of it is worked out on the graphics card from one clock.
 */
export class FireflyField implements Act {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh;
  private readonly home: THREE.InstancedBufferAttribute;
  private readonly habit: THREE.InstancedBufferAttribute;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly clock = uniform(0);
  private readonly power = uniform(0);
  private laid = false;
  private readonly middle = new THREE.Vector3();

  constructor() {
    const strip = new THREE.PlaneGeometry(2, 1, 1, SLICES).translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = strip.index;
    g.setAttribute('position', strip.attributes.position);
    this.home = new THREE.InstancedBufferAttribute(new Float32Array(LIGHTS * 4), 4);
    this.habit = new THREE.InstancedBufferAttribute(new Float32Array(LIGHTS * 4), 4);
    g.setAttribute('home', this.home);
    g.setAttribute('habit', this.habit);
    g.instanceCount = 1;
    this.geometry = g;

    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    m.fog = false;
    const home = attribute<'vec4'>('home', 'vec4');
    const habit = attribute<'vec4'>('habit', 'vec4');
    const glow = varying(vec3(0), 'vGlow');
    const across = varying(float(0), 'vAcross');
    m.vertexNode = Fn(() => {
      const kind = habit.x;
      const seed = habit.y;
      const is = (k: number) => step(k - 0.5, kind).mul(step(kind, k + 0.5)) as unknown as F;
      const period = habit.z;
      const beat = this.clock.div(period).add(home.w).toVar();
      const turn = floor(beat);
      const t = fract(beat).mul(period).toVar();
      const h1 = fract(sin(turn.mul(12.99).add(seed.mul(78.2))).mul(43758.5));
      const h2 = fract(sin(turn.mul(39.35).add(seed.mul(11.1))).mul(24634.6));

      // Where the flash is made, a little further along each time.
      const wander = this.clock.mul(0.13).add(seed.mul(63));
      const roam = is(ANSWER).oneMinus();
      const ground = home.xyz.add(vec3(sin(wander).mul(2.6).add(h1.sub(0.5)), h2.mul(0.35), cos(wander.mul(0.83)).mul(2.6).add(h2.sub(0.5))).mul(roam));
      // The stroke: Photinus dips and climbs; the others hold more or less level.
      const s = positionGeometry.y;
      const dx = h1.mul(6.28);
      const heading = vec3(cos(dx), 0, sin(dx));
      const rise = s.mul(s).mul(0.62).sub(s.mul(0.16));
      const length = is(PHOTINUS).mul(0.4).add(is(CANDLE).mul(0.75)).add(is(PHOTURIS).mul(1.1)).add(is(ANSWER).mul(0.02));
      const at = ground.add(heading.mul(s.mul(length))).add(vec3(0, rise.mul(is(PHOTINUS)).add(s.mul(is(PHOTURIS)).mul(0.25)), 0)).toVar();

      // Brightness of each point of the stroke: lit as the insect passes, then the eye lets go of it.
      const lasts = is(PHOTINUS).mul(0.55).add(is(CANDLE).mul(1.05)).add(is(PHOTURIS).mul(0.75)).add(is(ANSWER).mul(0.4));
      const since = t.sub(s.mul(lasts)).toVar();
      const held = step(0, since).mul(exp(since.mul(-5.5)));
      const swell = smoothstep(-0.05, 0.2, s).mul(smoothstep(1.05, 0.7, s));
      const gutter = mix(float(1), sin(s.mul(56)).mul(0.5).add(0.5).pow(1.5).mul(0.95).add(0.05), is(CANDLE));
      const triple = mix(float(1), smoothstep(0.25, 0.75, sin(s.mul(18.85)).abs()), is(PHOTURIS));
      const silent = step(mix(float(0.12), float(0.62), is(ANSWER)), h2);
      const light = held.mul(swell).mul(gutter).mul(triple).mul(silent).mul(this.power).toVar();

      const yellowGreen = vec3(0.78, 1, 0.24);
      const amber = vec3(1, 0.56, 0.12);
      const green = vec3(0.34, 1, 0.42);
      const hue = yellowGreen.mul(is(PHOTINUS).add(is(ANSWER).mul(0.6))).add(amber.mul(is(CANDLE)).mul(0.8)).add(green.mul(is(PHOTURIS)).mul(1.25));

      const view = cameraViewMatrix.mul(vec4(at, 1)).toVar();
      const next = cameraViewMatrix.mul(vec4(at.add(heading.mul(length.mul(0.1))).add(vec3(0, float(0.06), 0)), 1));
      const d = view.z.negate().max(0.3).toVar();
      // Never thinner than a pixel or two, and dimmed instead, so far lights twinkle rather than vanish.
      const pixel = d.mul(2).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).div(screenSize.y);
      const real = float(0.03);
      const width = max(real, pixel.mul(2.1)).toVar();
      glow.assign(hue.mul(light).mul(mix(float(0.35), float(1), clamp(real.div(width), 0, 1))).mul(exp(d.mul(-0.006))).mul(3.4));
      across.assign(positionGeometry.x);
      const along = next.xy.sub(view.xy);
      const n = normalize(vec2(along.y.negate(), along.x).add(1e-5));
      // Quads end square, so spread the ends a little past the path for a round head.
      // Dark lengths fold to nothing where they stand, so they cost no pixels.
      const lit = step(0.002, light).mul(step(0.5, at.sub(cameraPosition).length()));
      const offset = n.mul(positionGeometry.x).mul(width).mul(lit);
      return cameraProjectionMatrix.mul(vec4(view.xy.add(offset), view.z, 1));
    })();
    m.colorNode = Fn(() => {
      const core = exp(across.mul(across).mul(-26));
      const halo = exp(across.mul(across).mul(-4)).mul(0.2);
      return vec4(glow.mul(core.add(halo)).mul(smoothstep(1, 0.7, across.abs())), 1);
    })();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'firefly-field';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.group.add(this.mesh);
  }

  /** Takes its places once: most over open grass, the ambers where it is damp, the greens along the trees. */
  private lay(stage: Stage): void {
    this.laid = true;
    const farm = stage.land.place('farm');
    const roll = dice(77);
    let n = 0;
    for (let i = 0; i < LIGHTS * 6 && n < LIGHTS; i++) {
      const a = roll() * Math.PI * 2;
      const r = Math.sqrt(roll()) * SPREAD;
      const x = farm.x + Math.cos(a) * r;
      const z = farm.z + Math.sin(a) * r;
      if (stage.land.habitatAt(x, z) !== 'old_field') continue;
      const pick = roll();
      const trees = stage.treesNear(x, z, 6);
      const kind = trees.length && pick < 0.7 ? PHOTURIS : pick > 0.94 ? ANSWER : pick > 0.8 ? CANDLE : PHOTINUS;
      const y = stage.heightAt(x, z) + (kind === PHOTURIS ? 2.5 + roll() * 7 : kind === ANSWER ? 0.12 : kind === CANDLE ? 0.5 + roll() * 0.9 : 0.45 + roll() * 0.85);
      const period = kind === PHOTURIS ? 5.2 : kind === CANDLE ? 4.4 : 3.6;
      // Males fall loosely into step with their neighbours, so waves of light cross the field.
      const wave = (x * 0.011 + z * 0.007) % 1;
      const phase = kind === PHOTINUS && roll() < 0.62 ? wave + roll() * 0.16 : kind === ANSWER ? wave + 0.42 + roll() * 0.12 : roll();
      this.home.setXYZW(n, x, y, z, phase + 4);
      this.habit.setXYZW(n, kind, roll(), period, 0);
      n++;
    }
    this.home.needsUpdate = this.habit.needsUpdate = true;
    this.geometry.instanceCount = Math.max(1, n);
    this.middle.set(farm.x, stage.heightAt(farm.x, farm.z) + 1, farm.z);
  }

  begin(stage: Stage): void {
    if (!this.laid) this.lay(stage);
    this.clock.value = 0;
  }

  update(stage: Stage, strength: number): void {
    this.clock.value += stage.dt;
    this.power.value = strength * Math.min(1, Math.max(0, stage.night - 0.35) / 0.4) * (1 - 0.35 * stage.moonlight);
  }

  end(): void {
    this.power.value = 0;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return this.power.value > 0.1;
  }
}
