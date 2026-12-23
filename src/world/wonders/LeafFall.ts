import * as THREE from 'three/webgpu';
import { leafOutline } from '../trees/LeafShapes';
import { FoliageMaterial } from '../trees/FoliageMaterial';
import { Flock } from './Flock';
import { dice, type Act, type Stage } from './Stage';

const LEAVES = 4400;
const REACH = 17;
/** Seconds a fallen leaf lies before it is wanted again overhead. */
const LIES = 15;

/** A sugar maple leaf, a hand's breadth across, cupped as it dries. */
function leaf(): THREE.BufferGeometry {
  const { poly } = leafOutline('maple');
  const slim = poly.filter((_, i) => i % 2 === 0);
  const g = new THREE.ShapeGeometry(new THREE.Shape(slim.map(([x, y]) => new THREE.Vector2(x, y - 0.4)))).rotateX(-Math.PI / 2).toNonIndexed();
  const p = g.attributes.position;
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    p.setY(i, x * x * 0.42 + z * z * 0.18);
    const vein = Math.min(1, Math.abs(x) * 7 + 0.55);
    color.set([vein, vein * 0.97, vein * 0.9], i * 3);
  }
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g.scale(0.1, 0.1, 0.1);
}

const HUES: Array<[number, number, number]> = [0xd8602a, 0xdc9a30, 0xe0b23c, 0xc8481f, 0xd97a26, 0xb98a3a].map((h) => new THREE.Color(h).toArray() as [number, number, number]);

interface Falling {
  x: number;
  y: number;
  z: number;
  floor: number;
  /** Below zero it is waiting overhead; above LIES it is spent. */
  lain: number;
  wait: number;
  spin: number;
  swing: number;
  speed: number;
  size: number;
}

/** The morning the maples let go: a slow, steady rain of leaves with the sun coming through it. */
export class LeafFall implements Act {
  readonly group = new THREE.Group();
  private readonly flock: Flock;
  private readonly leaves: Falling[] = [];
  private readonly roll = dice(1017);
  private patter = 0;
  private frame = 0;
  private readonly middle = new THREE.Vector3();

  constructor() {
    const material = new FoliageMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
    this.flock = new Flock('falling-leaves', leaf(), LEAVES, material);
    this.group.add(this.flock.mesh);
    for (let i = 0; i < LEAVES; i++) {
      const c = HUES[Math.floor(this.roll() * HUES.length)];
      const k = 0.8 + this.roll() * 0.4;
      this.flock.paint(i, c[0] * k, c[1] * k, c[2] * k);
      this.leaves.push({ x: 0, y: 0, z: 0, floor: 0, lain: 0, wait: 0, spin: this.roll() * 6.28, swing: 0.6 + this.roll() * 1.5, speed: 0.75 + this.roll() * 0.75, size: 0.75 + this.roll() * 0.55 });
    }
  }

  private drop(stage: Stage, f: Falling, high: number): void {
    const a = this.roll() * Math.PI * 2;
    const r = 2 + this.roll() ** 0.72 * REACH;
    f.x = stage.eye.x + Math.cos(a) * r;
    f.z = stage.eye.z + Math.sin(a) * r;
    f.floor = stage.heightAt(f.x, f.z) + 0.03;
    f.y = f.floor + high;
    f.lain = 0;
  }

  begin(stage: Stage): void {
    // The first ones are already in the air.
    for (const f of this.leaves) {
      const down = this.roll() < 0.5;
      this.drop(stage, f, down ? 0 : 0.5 + this.roll() * 16);
      f.lain = down ? 0.01 + this.roll() * LIES : 0;
      f.wait = down || this.roll() < 0.75 ? 0 : this.roll() * 9;
    }
  }

  update(stage: Stage, strength: number): void {
    const { dt, time } = stage;
    const b = (stage.weather.windFrom * Math.PI) / 180;
    const wind = Math.min(2.4, stage.weather.windMs * 0.22);
    // It comes in breaths: a hush, then a tree lets go of a hundred at once.
    const breath = 0.5 + 0.5 * Math.sin(time * 0.31) * Math.sin(time * 0.13 + 1);
    const wx = -Math.sin(b) * wind * (0.5 + breath);
    const wz = Math.cos(b) * wind * (0.5 + breath);
    const n = Math.round(LEAVES * strength);
    this.frame++;
    let fresh = 40;
    for (let i = 0; i < n; i++) {
      const f = this.leaves[i];
      if (f.wait > 0) {
        f.wait -= dt * (0.35 + breath * 1.6);
        this.flock.set(i, f.x, f.y, f.z, 0.0001, 0);
        continue;
      }
      if (f.lain > 0) {
        f.lain += dt;
        const far = (f.x - stage.eye.x) ** 2 + (f.z - stage.eye.z) ** 2 > (REACH + 8) ** 2;
        if ((f.lain > LIES || far) && fresh-- > 0) {
          this.drop(stage, f, 9 + this.roll() * 9);
          f.wait = this.roll() * 2.5;
        }
        const sink = Math.min(1, Math.max(0, f.lain - LIES + 1.2));
        this.flock.set(i, f.x, f.y, f.z, f.size * Math.max(0.001, 1 - sink), f.spin, Math.sin(f.spin * 7) * 0.25, Math.cos(f.spin * 5) * 0.25);
        continue;
      }
      const t = time * (1.1 + f.swing * 0.5) + f.spin * 9;
      f.x += (wx + Math.cos(t) * f.swing * 0.55) * dt;
      f.z += (wz + Math.sin(t * 0.83) * f.swing * 0.55) * dt;
      f.y -= f.speed * (1 + 0.45 * Math.sin(t * 2)) * dt;
      f.spin += dt * f.swing * 0.5;
      // It drifts as it falls, and on a slope the ground is somewhere else by the time it lands.
      if ((i + this.frame) % 6 === 0) f.floor = stage.heightAt(f.x, f.z) + 0.03;
      if (f.y <= f.floor) {
        f.floor = stage.heightAt(f.x, f.z) + 0.03;
        f.y = f.floor;
        f.lain = 0.001;
      }
      this.flock.set(i, f.x, f.y, f.z, f.size, f.spin, Math.sin(t) * 0.95, Math.cos(t * 0.83 + 1) * 0.95);
    }
    this.flock.commit(n);
    this.middle.set(stage.eye.x + stage.look.x * 9, stage.eye.y + 2.5, stage.eye.z + stage.look.z * 9);
    this.patter -= dt;
    if (this.patter <= 0) {
      this.patter = 2.1;
      stage.sound('patter', stage.eye.x + Math.sin(time) * 5, stage.eye.y - 1.5, stage.eye.z + Math.cos(time) * 5, (0.35 + 0.65 * breath) * strength);
    }
  }

  end(): void {
    this.flock.commit(0);
  }

  /** It is all round you. */
  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return true;
  }
}
