import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Sounding } from '../../sound/WonderSound';
import { Facets, Flock, rgb } from './Flock';
import { dice, type Act, type Stage } from './Stage';

const MOST = 58;
const SPEED = 16;
/** Bearing they hold (degrees): south, and a little west. */
const COURSE = (198 * Math.PI) / 180;
const REACH = 300;

/** Neck out, wings broad and blunt; wingspan 1.6 m. */
function goose(): THREE.BufferGeometry {
  const k = new Facets();
  const [brown, pale, black, white, wing] = [rgb(0x6b5c4b), rgb(0xb9aa94), rgb(0x14120f), rgb(0xd8d2c6), rgb(0x54483b)];
  k.body(
    [[-0.42, 0.01, 0.05, 0.02], [-0.3, 0, 0.085, 0.06], [-0.12, -0.01, 0.115, 0.1], [0.08, -0.01, 0.11, 0.1], [0.2, 0.01, 0.07, 0.07], [0.27, 0.025, 0.036, 0.038], [0.5, 0.04, 0.027, 0.029], [0.56, 0.05, 0.036, 0.038], [0.62, 0.048, 0.03, 0.03], [0.68, 0.036, 0.012, 0.01]],
    7,
    (z, up) => (z > 0.24 ? (z > 0.53 && z < 0.6 && up < 0 ? white : black) : z < -0.35 ? (up > 0 ? black : white) : up > 0 ? brown : pale),
  );
  k.wings([[0.08, 0.15, -0.19, 0.03], [0.26, 0.2, -0.17, 0.035], [0.45, 0.18, -0.15, 0.03], [0.64, 0.08, -0.13, 0.02], [0.8, -0.05, -0.11, 0.01]], 2, (s, c) => (c > 0.6 || s > 0.75 ? rgb(0x2f2822) : wing));
  return k.build();
}

/** Canada geese crossing the moon, heard long before they are seen. */
export class NightGeese implements Act {
  readonly group = new THREE.Group();
  private readonly flock: Flock;
  private readonly lift = uniform(new THREE.Color());
  private readonly from = new THREE.Vector3();
  private readonly lead = new THREE.Vector3();
  private readonly dir = new THREE.Vector2(Math.sin(COURSE), -Math.cos(COURSE));
  private along = 0;
  private wait = 0;
  private count = 0;
  private long = 1;
  private crossing = -1;
  private talk = 0;
  private readonly voices: Sounding[] = [];
  private flown = 0;

  constructor() {
    // Lit by hand: dark birds, faintly silvered, against a sky that is always brighter than they are.
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    material.colorNode = this.lift as never;
    this.flock = new Flock('geese', goose(), MOST, material, 0.08);
    this.group.add(this.flock.mesh);
  }

  begin(): void {
    this.wait = 1.5;
    this.crossing = -1;
    this.flown = 0;
  }

  /** Lays a course that takes them across the moon, or the last light, as seen from where the player stands. */
  private launch(stage: Stage): void {
    const roll = dice(stage.day * 31 + this.flown++ * 7 + 3);
    const aim = stage.moon.y > 0.1 && stage.moonlight > 0.02 ? stage.moon : stage.sun;
    const flat = Math.hypot(aim.x, aim.z) || 1;
    const up = Math.max(0.3, Math.min(1.2, aim === stage.moon ? aim.y / flat : 0.42));
    const height = 44 + roll() * 14;
    const away = Math.min(150, height / up);
    this.count = 26 + Math.floor(roll() * (MOST - 26));
    this.long = 0.38 + roll() * 0.24;
    this.from.set(stage.eye.x + (aim.x / flat) * away - this.dir.x * REACH, stage.eye.y + away * up, stage.eye.z + (aim.z / flat) * away - this.dir.y * REACH);
    this.along = 0;
    this.crossing = 0;
    this.talk = 0;
  }

  update(stage: Stage, strength: number): void {
    const { dt, time } = stage;
    if (this.crossing < 0) {
      this.wait -= dt;
      if (this.wait <= 0 && strength > 0.3) this.launch(stage);
      this.flock.commit(0);
      return;
    }
    this.along += SPEED * dt;
    if (this.along > REACH * 2.15) {
      this.crossing = -1;
      this.wait = 16 + Math.random() * 26;
      return;
    }
    const { from, dir, lead } = this;
    lead.set(from.x + dir.x * this.along, from.y + Math.sin(time * 0.3) * 1.5, from.z + dir.y * this.along);
    const k = 0.12 + stage.moonlight * 1.9 + stage.daylight * 1.1;
    this.lift.value.setRGB(k * 0.8, k * 0.87, k);
    const right = Math.floor(this.count * this.long);
    for (let i = 0; i < this.count; i++) {
      const arm = i === 0 ? 0 : i <= right ? 1 : -1;
      const rank = i === 0 ? 0 : i <= right ? i : i - right;
      // Lines breathe: a slack place opens, runs back down the arm and closes.
      const slack = Math.sin(rank * 0.45 - time * 0.55 + arm) * 0.55 + Math.sin(rank * 1.7 + time * 0.31) * 0.3;
      const back = rank * 1.75 + slack;
      const side = arm * (rank * 1.32 + Math.sin(rank * 0.8 + time * 0.4) * 0.4);
      const x = lead.x - dir.x * back - dir.y * side;
      const z = lead.z - dir.y * back + dir.x * side;
      const y = lead.y + Math.sin(rank * 0.6 + time * 0.7 + arm) * 0.35;
      const beat = time * 4.1 * Math.PI * 2 * (0.94 + ((i * 0.618) % 1) * 0.12) - rank * 0.5;
      this.flock.set(i, x, y, z, 0.95 + ((i * 0.37) % 1) * 0.12, Math.atan2(dir.x, dir.y), 0, Math.sin(time * 0.6 + i) * 0.04, 0.1 + Math.sin(beat) * 0.48);
    }
    this.flock.commit(this.count);
    this.talk -= dt;
    if (this.talk <= 0) {
      this.talk = 1.5 + Math.random() * 0.8;
      const back = Math.random() * 30;
      const s = stage.sound('geese', lead.x - dir.x * back, lead.y, lead.z - dir.y * back, 0.8);
      if (s) this.voices.push(s);
    }
    for (let i = this.voices.length - 1; i >= 0; i--) {
      const v = this.voices[i];
      v.x += dir.x * SPEED * dt;
      v.z += dir.y * SPEED * dt;
    }
    if (this.voices.length > 6) this.voices.shift();
  }

  end(): void {
    this.voices.length = 0;
    this.flock.commit(0);
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.lead);
    return this.crossing >= 0;
  }
}
