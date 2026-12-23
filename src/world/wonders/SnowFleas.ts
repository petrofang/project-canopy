import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraProjectionMatrix, float, floor, fract, max, min, positionGeometry, screenSize, sin, smoothstep, step, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import { dice, type Act, type Stage } from './Stage';

const FLEAS = 6500;
const REACH = 8;

/** Springtails out on the snow round the feet of the maples: pepper that moves when you look at it. */
export class SnowFleas implements Act {
  readonly group = new THREE.Group();
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly spots: THREE.InstancedBufferAttribute;
  private readonly clock = uniform(0);
  private readonly share = uniform(0);
  private readonly laid = new THREE.Vector2(Infinity, 0);
  private readonly middle = new THREE.Vector3();
  private found = false;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('uv', quad.attributes.uv);
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(FLEAS * 4), 4);
    g.setAttribute('spot', this.spots);
    g.instanceCount = 1;
    this.geometry = g;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const spot = attribute<'vec4'>('spot', 'vec4');
    const shade = varying(float(1), 'vShade');
    m.positionNode = Fn(() => {
      const seed = spot.w;
      const period = seed.mul(5.3).add(2.2);
      const beat = this.clock.div(period).add(seed.mul(17)).toVar();
      const turn = floor(beat);
      const f = min(fract(beat).mul(period).div(0.24), 1).toVar();
      const from = vec3(sin(turn.mul(12.9).add(seed.mul(91))), 0, sin(turn.mul(7.7).add(seed.mul(53)))).mul(0.045);
      const to = vec3(sin(turn.add(1).mul(12.9).add(seed.mul(91))), 0, sin(turn.add(1).mul(7.7).add(seed.mul(53)))).mul(0.045);
      const at = spot.xyz.add(from.add(to.sub(from).mul(f))).add(vec3(0, f.mul(f.oneMinus()).mul(0.24), 0)).toVar();
      const d = at.sub(cameraPosition).length().toVar();
      const pixel = d.mul(2).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).div(screenSize.y);
      const real = float(0.0026);
      const size = max(real, pixel.mul(1.15)).toVar();
      shade.assign(min(real.div(size).mul(1.6), 1).mul(step(seed, this.share)).mul(smoothstep(REACH + 1, REACH - 2, d)));
      return at.add(positionGeometry.mul(size));
    })();
    m.colorNode = vec3(0.022, 0.024, 0.04);
    m.opacityNode = shade.mul(smoothstep(0.5, 0.3, uv().sub(0.5).length()));
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'snow-fleas';
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.group.add(mesh);
  }

  /** They gather in the warm ring at the foot of a trunk, thickest in hollows, and thin out over the open snow. */
  private lay(stage: Stage): void {
    const { eye } = stage;
    this.laid.set(eye.x, eye.z);
    const roll = dice(Math.round(eye.x) * 13 + Math.round(eye.z));
    const trees = stage.treesNear(eye.x, eye.z, REACH + 2);
    const beds = trees.slice(0, 7).map((t) => ({ x: t.x, z: t.z, r: 0.35 + Math.min(0.5, t.height * 0.02), w: 1.5 }));
    for (let i = 0; i < 4; i++) beds.push({ x: eye.x + (roll() - 0.5) * 11, z: eye.z + (roll() - 0.5) * 11, r: 0.1, w: 0.7 });
    this.found = beds.length > 0;
    let best = Infinity;
    for (let i = 0; i < FLEAS; i++) {
      const b = beds[i % beds.length];
      const a = roll() * Math.PI * 2;
      const streak = 1 + Math.sin(a * 3 + b.x) * 0.5;
      const r = b.r + roll() ** 2.1 * b.w * streak;
      const x = b.x + Math.cos(a) * r;
      const z = b.z + Math.sin(a) * r;
      this.spots.setXYZW(i, x, stage.heightAt(x, z) + 0.012, z, roll());
    }
    for (const b of beds) {
      const d = Math.hypot(b.x - eye.x - stage.look.x * 2, b.z - eye.z - stage.look.z * 2);
      if (d < best) {
        best = d;
        this.middle.set(b.x + (eye.x - b.x) * 0.25, 0, b.z + (eye.z - b.z) * 0.25);
      }
    }
    this.middle.y = stage.heightAt(this.middle.x, this.middle.z);
    this.spots.needsUpdate = true;
    this.geometry.instanceCount = FLEAS;
  }

  begin(stage: Stage): void {
    this.lay(stage);
  }

  update(stage: Stage, strength: number): void {
    if (Math.hypot(stage.eye.x - this.laid.x, stage.eye.z - this.laid.y) > 4) this.lay(stage);
    this.clock.value += stage.dt;
    this.share.value = strength;
  }

  end(): void {
    this.share.value = 0;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return this.found;
  }
}
