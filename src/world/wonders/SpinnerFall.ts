import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Observable } from '../../nature/types';
import { Facets, Flock, rgb } from './Flock';
import { dice, type Act, type Stage } from './Stage';

const DANCERS = 420;
const SPENT = 90;
const RISERS = 5;
/** Metres of brook, up and down from the player, that the swarm covers. */
const STRETCH = 15;

/** A March brown spinner, clear-winged, with two long tails. One unit is its body length of 14 mm. */
function spinner(): THREE.BufferGeometry {
  const k = new Facets();
  const [body, pale] = [rgb(0x9a5a34), rgb(0xd9b98c)];
  k.body([[-0.55, 0.05, 0.02, 0.02], [-0.2, 0.02, 0.05, 0.05], [0.15, 0, 0.075, 0.08], [0.4, 0, 0.09, 0.1], [0.5, 0, 0.05, 0.05]], 5, () => body);
  for (const s of [1, -1]) {
    k.tri([0.02 * s, 0.05, -0.5], [0.04 * s, 0.05, -0.5], [0.42 * s, 0.32, -2.1], pale);
    // Forelegs held out in front.
    k.tri([0.03 * s, 0, 0.4], [0.05 * s, 0, 0.4], [0.16 * s, 0.12, 1.15], pale);
  }
  k.wings([[0.06, 0.38, 0.1, 0.06], [0.45, 0.46, -0.12, 0.06], [0.85, 0.42, -0.2, 0.06], [1.12, 0.22, -0.06, 0.06]], 2, (s, c) => (c < 0.3 ? rgb(0xf6e2b8) : s > 0.5 ? rgb(0xf3e7cd) : rgb(0xe6cfa2)));
  return k.build();
}

/** Back of a brook trout as it rolls: olive, worm-marked, with a square-cut tail. */
function trout(): THREE.BufferGeometry {
  const k = new Facets();
  const [back, spot, flank, belly] = [rgb(0x39412a), rgb(0x8d9160), rgb(0x6a6a48), rgb(0xb5663c)];
  k.body([[-0.16, 0, 0.008, 0.022], [-0.1, 0, 0.018, 0.028], [0, 0, 0.032, 0.045], [0.08, 0, 0.034, 0.046], [0.14, 0, 0.026, 0.034], [0.19, -0.004, 0.008, 0.01]], 10, (z, up) => (up > 0.55 ? (Math.sin(z * 190 + up * 9) > 0.45 ? spot : back) : up > -0.3 ? flank : belly));
  k.tri([0, 0.043, 0.03], [0, 0.085, -0.015], [0, 0.038, -0.045], back);
  k.quad([0, 0.018, -0.155], [0, 0.055, -0.23], [0, -0.055, -0.23], [0, -0.018, -0.155], back);
  return k.build();
}

/** Mayfly spinners dancing over the riffle in the last sun, dying on the water, and the trout that wait below. */
export class SpinnerFall implements Act {
  readonly group = new THREE.Group();
  private readonly dancers: Flock;
  private readonly spent: Flock;
  private readonly fish: Flock;
  private readonly glint = uniform(new THREE.Color());
  private readonly centre = new THREE.Vector3();
  private readonly seeds: Array<{ u: number; v: number; phase: number; rate: number; height: number; column: number }> = [];
  private readonly rafts: Array<{ z: number; off: number; yaw: number; gone: number }> = [];
  private readonly rises: Array<{ x: number; y: number; z: number; t: number; yaw: number }> = [];
  private nextRise = 1;
  private flow = 1;

  constructor() {
    const wings = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false });
    wings.colorNode = this.glint as never;
    this.dancers = new Flock('spinners', spinner(), DANCERS, wings, 0.06);
    const flat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    flat.colorNode = this.glint as never;
    this.spent = new Flock('spent-spinners', spinner(), SPENT, flat, 0.06);
    const skin = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.22 });
    this.fish = new Flock('rising-trout', trout(), RISERS, skin);
    this.dancers.mesh.renderOrder = 6;
    this.spent.mesh.renderOrder = 5;
    this.group.add(this.dancers.mesh, this.spent.mesh, this.fish.mesh);
    const roll = dice(9);
    for (let i = 0; i < DANCERS; i++) this.seeds.push({ u: roll() * 2 - 1, v: roll() * 2 - 1, phase: roll(), rate: 0.3 + roll() * 0.16, height: 0.55 + roll() * 1.5, column: Math.floor(roll() * 6) });
    for (let i = 0; i < SPENT; i++) this.rafts.push({ z: roll() * 2 - 1, off: (roll() - 0.5) * 3, yaw: roll() * 6.28, gone: 0 });
  }

  private settle(stage: Stage): void {
    const z = Math.max(-92, Math.min(92, stage.eye.z));
    this.centre.set(stage.axisX(z), stage.waterAt(stage.axisX(z), z) ?? stage.heightAt(stage.axisX(z), z) + 0.5, z);
  }

  begin(stage: Stage): void {
    this.settle(stage);
    this.rises.length = 0;
    this.nextRise = 1.5;
    this.flow = 1;
  }

  private level(stage: Stage, z: number): number {
    return stage.waterAt(stage.axisX(z), z) ?? this.centre.y;
  }

  update(stage: Stage, strength: number): void {
    const { dt, time } = stage;
    if (Math.abs(stage.eye.z - this.centre.z) > 9) this.settle(stage);
    // Clear wings take the colour of the light: gold while the sun lasts, then grey.
    const k = 0.1 + stage.daylight * 0.75 + stage.golden * 1.05;
    this.glint.value.setRGB(k, k * (0.93 - 0.14 * stage.golden), k * (0.86 - 0.42 * stage.golden));
    const n = Math.round(DANCERS * strength);
    for (let i = 0; i < n; i++) {
      const s = this.seeds[i];
      // Each column hangs over its own patch of broken water and drifts a little.
      const zc = this.centre.z + (s.column - 2.5) * (STRETCH / 3) + Math.sin(time * 0.21 + s.column * 2) * 0.7;
      const z = zc + s.v * 1.5;
      const x = stage.axisX(z) + s.u * 1.1 + Math.sin(time * 0.9 + s.phase * 40) * 0.12;
      const f = (time * s.rate + s.phase) % 1;
      // Up hard on beating wings, then a long parachute down with the tails spread.
      const rising = f < 0.34;
      const y = rising ? (1 - Math.cos((f / 0.34) * Math.PI)) / 2 : 1 - ((f - 0.34) / 0.66) ** 1.15;
      const low = 0.5 + (s.column % 3) * 0.35;
      const flap = rising ? Math.sin(time * 95 + s.phase * 30) * 0.7 + 0.5 : 0.62 + Math.sin(time * 6 + s.phase * 9) * 0.05;
      this.dancers.set(i, x, this.centre.y + low + y * s.height, z, 0.0165, s.phase * 6.28 + Math.sin(time * 0.6 + i) * 0.6, rising ? -0.7 : 0.12, 0, flap);
    }
    this.dancers.commit(n);

    const late = Math.min(1, Math.max(0, (stage.progress - 0.25) * 2));
    const down = Math.round(SPENT * late * strength);
    for (let i = 0; i < down; i++) {
      const r = this.rafts[i];
      r.z += (dt * 0.34 * this.flow) / STRETCH;
      if (r.z > 1) {
        r.z = -1;
        r.gone = 0;
      }
      const z = this.centre.z + r.z * STRETCH;
      const x = stage.axisX(z) + r.off * 0.55 + Math.sin(z * 0.8 + i) * 0.25;
      this.spent.set(i, x, this.level(stage, z) + 0.012, z, r.gone ? 0.0001 : 0.0165, r.yaw + z * 0.2, 0, 0, i % 3 ? 0.02 : 0.9);
    }
    this.spent.commit(down);

    this.nextRise -= dt;
    if (this.nextRise <= 0 && strength > 0.4 && this.rises.length < RISERS) {
      this.nextRise = 0.9 + Math.random() * 2.6;
      const raft = this.rafts[Math.floor(Math.random() * Math.max(1, down))];
      const z = down && !raft.gone ? this.centre.z + raft.z * STRETCH : this.centre.z + (Math.random() - 0.5) * STRETCH * 1.6;
      const x = stage.axisX(z) + (down && !raft.gone ? raft.off * 0.55 : (Math.random() - 0.5) * 1.6);
      if (down) raft.gone = 1;
      const y = this.level(stage, z);
      this.rises.push({ x, y, z, t: 0, yaw: Math.PI + (Math.random() - 0.5) * 0.7 });
      stage.ripple(x, z, 0.75, 0.34);
      stage.sound('sip', x, y, z, 0.9);
    }
    let fish = 0;
    for (let i = this.rises.length - 1; i >= 0; i--) {
      const r = this.rises[i];
      const was = r.t;
      r.t += dt / 0.85;
      if (was < 0.5 && r.t >= 0.5) stage.ripple(r.x, r.z - 0.12, 0.45, 0.22);
      if (r.t >= 1) {
        this.rises.splice(i, 1);
        continue;
      }
      // Nose, back, tail: it rolls through the surface without leaving it.
      const arc = Math.sin(r.t * Math.PI);
      this.fish.set(fish++, r.x, r.y - 0.075 + arc * 0.075, r.z + 0.14 - r.t * 0.3, 1.1, r.yaw, -0.55 + r.t * 1.15, 0.12);
    }
    this.fish.commit(fish);
  }

  end(): void {
    this.dancers.commit(0);
    this.spent.commit(0);
    this.fish.commit(0);
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.centre);
    out.y += 1;
    return true;
  }

  observables(out: Observable[]): void {
    const { x, y, z } = this.centre;
    for (let i = 0; i < 6; i++) {
      const cz = z + (i - 2.5) * (STRETCH / 3);
      out.push({ kind: 'fauna', id: 'march_brown_mayfly', x: x + (i % 2) * 0.4, y: y + 1.2, z: cz, radius: 0.4, state: 'in a mating swarm', individual: 9100 + i });
    }
  }
}
