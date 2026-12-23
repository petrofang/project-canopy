import * as THREE from 'three/webgpu';
import { Fn, attribute, float, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { dice, type Act, type Stage } from './Stage';

const CRACKS = 18;
const STEPS = 190;
/** Room for the main split and the branches off it. */
const STRIPS = 7;

/** The beaver pond on the first bitter night: long falling whistles, a boom underfoot, and white splits racing across. */
export class IceSong implements Act {
  readonly group = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  /** When each crack began, by the act's own clock; far in the future until it is wanted. */
  private readonly bornAttribute: THREE.BufferAttribute;
  private readonly clock = uniform(0);
  private readonly light = uniform(0.2);
  private readonly fade = uniform(1);
  private readonly from: THREE.Vector3[] = [];
  private readonly to: THREE.Vector3[] = [];
  private next = 0;
  /** Splits not yet used, by number. */
  private readonly fresh: number[] = [];
  private wait = 1;
  private echo: { at: number; x: number; y: number; z: number } | null = null;
  private readonly middle = new THREE.Vector3();
  private y = 0;

  constructor() {
    const n = CRACKS * STRIPS * STEPS * 2;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('course', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.bornAttribute = new THREE.BufferAttribute(new Float32Array(n).fill(1e6), 1);
    this.bornAttribute.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('born', this.bornAttribute);
    const index: number[] = [];
    for (let s = 0; s < CRACKS * STRIPS; s++) {
      for (let i = 0; i + 1 < STEPS; i++) {
        const o = (s * STEPS + i) * 2;
        index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
    }
    g.setIndex(index);
    this.geometry = g;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const course = varying(attribute<'vec2'>('course', 'vec2'));
    const age = this.clock.sub(varying(attribute<'float'>('born', 'float')));
    m.colorNode = Fn(() => {
      // It crosses the pond in about a third of a second, bright at the running tip, then stays as a white seam.
      const reached = age.mul(3.2).sub(course.x).toVar();
      const seam = smoothstep(0.42, 0.12, course.y.abs()).add(smoothstep(1, 0, course.y.abs()).mul(0.22)).min(1);
      const tip = smoothstep(0.35, 0, reached).mul(1.4);
      const alpha = smoothstep(0, 0.015, reached).mul(seam).mul(float(0.5).add(tip.min(0.5))).mul(this.fade);
      return vec4(vec3(0.82, 0.9, 1).mul(this.light.mul(tip.add(1))), alpha);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'ice-cracks';
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    this.group.add(mesh);
  }

  /** Draws every split the pond will make, bank to bank, before the first of them runs. */
  prepare(stage: Stage): void {
    const pond = stage.land.waters.find((w) => w.id === 'beaver_pond')!;
    this.y = pond.level + 0.035;
    this.middle.set(pond.x, pond.level, pond.z);
    const roll = dice(404);
    const p = this.geometry.attributes.position as THREE.BufferAttribute;
    const c = this.geometry.attributes.course as THREE.BufferAttribute;
    const strip = (slot: number, x: number, z: number, heading: number, length: number, width: number, start: number) => {
      let a = heading;
      const step = length / STEPS;
      let gape = 0.8;
      for (let i = 0; i < STEPS; i++) {
        const u = i / (STEPS - 1);
        // Mostly straight, with sudden small changes of mind.
        a += roll() < 0.14 ? (roll() - 0.5) * 1.1 : (roll() - 0.5) * 0.12;
        a += (heading - a) * 0.16;
        x += Math.cos(a) * step;
        z += Math.sin(a) * step;
        const inside = ((x - pond.x) / (pond.rx * 0.97)) ** 2 + ((z - pond.z) / (pond.rz * 0.97)) ** 2 < 1;
        gape += (0.45 + roll() * 0.9 - gape) * 0.3;
        const w = inside ? width * (1 - u * 0.6) * gape : 0;
        const o = (slot * STEPS + i) * 2;
        p.setXYZ(o, x - Math.sin(a) * w, this.y, z + Math.cos(a) * w);
        p.setXYZ(o + 1, x + Math.sin(a) * w, this.y, z - Math.cos(a) * w);
        c.setXY(o, start + u * (length / 78), 1);
        c.setXY(o + 1, start + u * (length / 78), -1);
      }
    };
    for (let k = 0; k < CRACKS; k++) {
      const a = roll() * Math.PI * 2;
      const across = a + Math.PI + (roll() - 0.5) * 1.1;
      const x = pond.x + Math.cos(a) * pond.rx;
      const z = pond.z + Math.sin(a) * pond.rz;
      const long = pond.rx * (1.5 + roll() * 0.5);
      strip(k * STRIPS, x, z, across, long, 0.085, 0);
      this.from.push(new THREE.Vector3(x, this.y, z));
      this.to.push(new THREE.Vector3(x + Math.cos(across) * long, this.y, z + Math.sin(across) * long));
      for (let b = 1; b < STRIPS; b++) {
        const u = 0.15 + roll() * 0.7;
        strip(k * STRIPS + b, x + Math.cos(across) * long * u, z + Math.sin(across) * long * u, across + (roll() < 0.5 ? -1 : 1) * (0.45 + roll() * 0.6), 3 + roll() * 15, 0.05, (u * long) / 78);
      }
    }
    p.needsUpdate = c.needsUpdate = true;
  }

  begin(stage: Stage): void {
    this.wait = 2.5;
    // One or two are there already.
    if (this.next === 0) for (let i = 0; i < 4; i++) this.run(-60, stage);
  }

  /** Lets a split go: whichever of those left passes nearest to where the player is looking. */
  private run(at: number, stage: Stage): number {
    if (!this.fresh.length) for (let i = 0; i < CRACKS; i++) this.fresh.push(i);
    const x = stage.eye.x + stage.look.x * 11;
    const z = stage.eye.z + stage.look.z * 11;
    let best = 0;
    let gap = Infinity;
    this.fresh.forEach((k, i) => {
      const [a, b] = [this.from[k], this.to[k]];
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / a.distanceToSquared(b)));
      const d = Math.hypot(a.x + (b.x - a.x) * t - x, a.z + (b.z - a.z) * t - z);
      if (d < gap) {
        gap = d;
        best = i;
      }
    });
    const [k] = this.fresh.splice(best, 1);
    this.next++;
    const span = STRIPS * STEPS * 2;
    (this.bornAttribute.array as Float32Array).fill(at, k * span, (k + 1) * span);
    this.bornAttribute.needsUpdate = true;
    return k;
  }

  update(stage: Stage, strength: number): void {
    this.clock.value += stage.dt;
    this.fade.value = 1;
    this.light.value = 0.34 + stage.daylight * 0.75 + stage.moonlight * 0.4;
    this.wait -= stage.dt;
    const now = this.clock.value;
    if (this.wait <= 0 && strength > 0.2) {
      const k = this.run(now, stage);
      const [a, b] = [this.from[k], this.to[k]];
      const s = stage.sound('iceWhistle', a.x, a.y, a.z, 1);
      if (s) Object.assign(s, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      this.echo = { at: now + 0.18, x: b.x, y: b.y, z: b.z };
      // Sometimes one sets off the next.
      this.wait = Math.random() < 0.3 ? 1.1 + Math.random() : 5 + Math.random() * 9;
    }
    if (this.echo && now >= this.echo.at) {
      stage.sound('iceBoom', this.echo.x, this.echo.y, this.echo.z, 1);
      this.echo = null;
    }
  }

  end(): void {
    this.echo = null;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return this.next > 4;
  }

  /** The seams stay in the ice for the rest of the cold. */
  linger(stage: Stage): void {
    this.light.value = 0.34 + stage.daylight * 0.75 + stage.moonlight * 0.4;
    this.fade.value = stage.season === 'winter' ? 0.8 : 0;
  }
}
