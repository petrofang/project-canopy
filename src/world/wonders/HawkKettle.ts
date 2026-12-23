import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Observable } from '../../nature/types';
import { Facets, Flock, rgb } from './Flock';
import { dice, openest, skyline, type Act, type Stage } from './Stage';

const BIRDS = 112;
/** Seconds: gliding in, circling up, sliding away. */
const ARRIVE = 16;
const CLIMB = 74;
const LEAVE = 26;
const LAP = ARRIVE + CLIMB + LEAVE;
const FLOOR = 30;
const CEILING = 142;

/** Seen from below: pale wings edged in dark, a banded tail. One unit is a metre; wingspan 0.86. */
function hawk(): THREE.BufferGeometry {
  const k = new Facets();
  const [brown, rust, cream, edge, black] = [rgb(0x4d3b2d), rgb(0xa77450), rgb(0xe6dac6), rgb(0x2b221c), rgb(0x1c1815)];
  k.body([[-0.13, 0, 0.018, 0.014], [-0.05, 0, 0.042, 0.038], [0.05, 0, 0.05, 0.046], [0.12, 0.004, 0.034, 0.034], [0.165, 0.006, 0.028, 0.028], [0.2, -0.002, 0.006, 0.007]], 7, (z, up) => (up > 0.2 ? brown : z > 0.13 ? brown : rust));
  k.wings(
    [[0.035, 0.105, -0.075, 0.012], [0.12, 0.125, -0.085, 0.02], [0.22, 0.128, -0.08, 0.026], [0.3, 0.105, -0.055, 0.028], [0.37, 0.07, -0.02, 0.03], [0.425, 0.02, 0.0, 0.034]],
    5,
    (s, c) => (c > 0.78 || s > 0.93 ? edge : c < 0.16 ? rust : cream),
  );
  // A short fan: black and white bands, broad enough to count from the ground.
  const fan = [-0.115, -0.165, -0.182, -0.215, -0.23, -0.262, -0.275];
  const band = [cream, black, cream, black, cream, black];
  for (let i = 0; i + 1 < fan.length; i++) {
    const w = (z: number) => 0.02 + (-0.115 - z) * 0.46;
    k.quad([-w(fan[i]), 0, fan[i]], [w(fan[i]), 0, fan[i]], [w(fan[i + 1]), 0, fan[i + 1]], [-w(fan[i + 1]), 0, fan[i + 1]], band[i]);
  }
  return k.build();
}

/** Broad-winged hawks on passage, boiling up a thermal over the ridge and peeling off for the south-west. */
export class HawkKettle implements Act {
  readonly group = new THREE.Group();
  private readonly flock: Flock;
  private readonly foot = new THREE.Vector3();
  private readonly drift = new THREE.Vector2();
  private readonly seeds: Array<{ offset: number; angle: number; radius: number; wobble: number; lane: number; size: number }> = [];
  /** Sun coming through the flight feathers, and light thrown up from the hill. */
  private readonly through = uniform(0.3);
  private clock = 0;
  private whistle = 3;
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();
  private readonly middle = new THREE.Vector3();

  constructor() {
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
    this.flock = new Flock('hawks', hawk(), BIRDS, material, 0.035, this.through);
    this.group.add(this.flock.mesh);
    const roll = dice(51);
    for (let i = 0; i < BIRDS; i++) {
      this.seeds.push({ offset: (i / BIRDS + (roll() - 0.5) * 0.05) * LAP, angle: roll() * 6.28, radius: 9 + roll() ** 1.2 * 20, wobble: roll() * 6.28, lane: roll() - 0.5, size: 0.92 + roll() * 0.18 });
      const shade = 0.82 + roll() * 0.3;
      this.flock.paint(i, shade, shade, shade);
    }
  }

  begin(stage: Stage): void {
    const ridge = stage.land.place('ridge');
    // Over the warm western cliffs if there is sky that way, and otherwise wherever the trees leave a gap.
    const a = openest(skyline(stage, stage.eye.x, stage.eye.z), Math.PI * 0.95);
    this.foot.set(stage.eye.x + Math.cos(a) * 66, 0, stage.eye.z + Math.sin(a) * 66);
    this.foot.y = Math.max(stage.heightAt(this.foot.x, this.foot.z), stage.heightAt(ridge.x, ridge.z) - 10);
    this.clock = LAP;
    const b = (stage.weather.windFrom * Math.PI) / 180;
    this.drift.set(-Math.sin(b), Math.cos(b)).multiplyScalar(Math.min(0.35, stage.weather.windMs * 0.06));
  }

  /** Where a bird is `t` seconds into its passage. */
  private locate(i: number, t: number, out: THREE.Vector3): number {
    const s = this.seeds[i];
    const at = (u: number) => {
      const h = FLOOR + (CEILING - FLOOR) * u ** 0.92;
      const r = s.radius * (0.7 + 0.55 * u) + Math.sin(u * 17 + s.wobble) * 1.6;
      const a = s.angle + (u * CLIMB * 7.6) / (r + 2.5);
      // The column leans with the wind.
      out.set(this.foot.x + Math.cos(a) * r + this.drift.x * h, this.foot.y + h + Math.sin(u * 31 + s.wobble) * 1.2, this.foot.z + Math.sin(a) * r + this.drift.y * h);
      return a;
    };
    if (t < ARRIVE) {
      at(0);
      const back = ARRIVE - t;
      const ease = back * back * 0.35 + back * 2;
      out.x += ease * 1.5 + s.lane * back * 4;
      out.z -= ease * 1.6 - s.lane * back * 4;
      out.y += ease * 0.42;
      return 0;
    }
    if (t < ARRIVE + CLIMB) {
      at((t - ARRIVE) / CLIMB);
      return 1;
    }
    at(1);
    const on = t - ARRIVE - CLIMB;
    const run = on * on * 0.6 * Math.exp(-on * 0.02) + on * 3;
    out.x -= run * 0.95 + s.lane * on * 1.4;
    out.z += run * 0.85 - s.lane * on * 1.4;
    out.y -= run * 0.13;
    return 2;
  }

  update(stage: Stage, strength: number): void {
    this.clock += stage.dt;
    this.through.value = 0.34 * stage.daylight;
    const { p, q } = this;
    const shown = Math.round(BIRDS * Math.min(1, strength * 1.2));
    this.middle.set(0, 0, 0);
    let circling = 0;
    for (let i = 0; i < shown; i++) {
      const s = this.seeds[i];
      const t = (this.clock + s.offset) % LAP;
      const phase = this.locate(i, t, p);
      this.locate(i, t + 0.12, q);
      const vx = q.x - p.x;
      const vy = q.y - p.y;
      const vz = q.z - p.z;
      const yaw = Math.atan2(vx, vz);
      // Circling birds lean into the turn with wings level; gliders fold a little and droop their tips.
      const roll = phase === 1 ? 0.42 + Math.sin(t * 0.8 + s.wobble) * 0.1 : Math.sin(t * 0.7 + s.wobble) * 0.08;
      const effort = phase !== 1 && Math.sin(t * 0.55 + s.wobble * 3) > 0.86 ? Math.sin(t * 19) * 0.42 : 0;
      const flap = effort + (phase === 1 ? 0.06 : -0.1) + Math.sin(t * 2.1 + s.wobble) * 0.025;
      const fade = Math.min(1, t / 3, (LAP - t) / 4);
      this.flock.set(i, p.x, p.y, p.z, s.size * Math.max(0.001, fade), yaw, -Math.atan2(vy, Math.hypot(vx, vz)) * 0.5, roll, flap);
      if (phase === 1) {
        this.middle.add(p);
        circling++;
      }
    }
    if (circling) this.middle.divideScalar(circling);
    else this.middle.set(this.foot.x, this.foot.y + 80, this.foot.z);
    this.flock.commit(shown);
    this.whistle -= stage.dt;
    if (this.whistle <= 0) {
      this.whistle = 7 + Math.random() * 9;
      stage.sound('broad_winged_hawk', this.middle.x + (Math.random() - 0.5) * 30, this.middle.y, this.middle.z, 0.75);
    }
  }

  end(): void {
    this.flock.commit(0);
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return true;
  }

  observables(out: Observable[]): void {
    for (let i = 0; i < 24; i++) {
      this.locate(i, (this.clock + this.seeds[i].offset) % LAP, this.p);
      out.push({ kind: 'fauna', id: 'broad_winged_hawk', x: this.p.x, y: this.p.y, z: this.p.z, radius: 0.34, state: 'on passage', individual: 9000 + i });
    }
  }
}
