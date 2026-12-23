import * as THREE from 'three/webgpu';
import { float, positionWorld, uniform, vec3 } from 'three/tsl';
import type { Observable } from '../../nature/types';
import { createAnimal, type Animal } from '../fauna/AnimalModels';
import type { Pose } from '../fauna/models/Rig';
import { recordOf } from './SkyDance';
import { turnToward, type Act, type Stage } from './Stage';

interface Moth {
  animal: Animal;
  at: THREE.Vector3;
  vel: THREE.Vector3;
  /** Seconds left of what it is doing. */
  t: number;
  resting: boolean;
  rest: THREE.Vector3;
  yaw: number;
  seed: number;
}

/** Spots on the work table by the lantern: metres along it, across it and up from the flame. The last is the open logbook. */
const RESTS: Array<[number, number, number]> = [[-0.22, -0.05, -0.105], [0.2, 0.02, -0.105], [-0.28, 0.28, -0.07]];
/** How the table stands (see CampModels.buildStation). */
const TABLE = Math.PI / 2 + 0.42;

/** Three luna moths about the station lantern, late on a warm June night. */
export class LunaMoths implements Act {
  readonly group = new THREE.Group();
  private readonly lamp = new THREE.Vector3();
  private readonly moths: Moth[] = [];
  private readonly want = new THREE.Vector3();
  private readonly glow = uniform(0);
  private rustle = 0;

  constructor(lamp: THREE.Vector3) {
    this.lamp.copy(lamp);
    this.build();
  }

  /** The lantern's glass glows but throws no light of its own in this world, so the moths carry what they would catch. */
  private build(): void {
    const d = positionWorld.sub(uniform(this.lamp)).length();
    const lit = new Map<THREE.Material, THREE.Material>();
    for (let i = 0; i < 3; i++) {
      const animal = createAnimal(recordOf('luna_moth'), { season: 'spring', seed: i * 0.37 + 0.1 });
      animal.object.rotation.order = 'YXZ';
      animal.object.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const plain = o.material as THREE.MeshStandardNodeMaterial;
        let own = lit.get(plain) as THREE.MeshStandardNodeMaterial | undefined;
        if (!own) {
          own = plain.clone();
          own.emissiveNode = (own.colorNode as unknown as ReturnType<typeof vec3>).mul(vec3(0.82, 0.88, 0.5)).mul(float(0.5).div(d.mul(d).mul(5).add(1))).mul(this.glow);
          lit.set(plain, own);
        }
        o.material = own;
      });
      this.group.add(animal.object);
      this.moths.push({ animal, at: new THREE.Vector3(), vel: new THREE.Vector3(), t: 0, resting: false, rest: new THREE.Vector3(), yaw: 0, seed: i * 2.1 + 0.6 });
    }
  }

  begin(): void {
    this.moths.forEach((m, i) => {
      const a = i * 2.2 + 0.5;
      m.at.set(this.lamp.x + Math.cos(a) * 6, this.lamp.y + 2.6, this.lamp.z + Math.sin(a) * 6);
      m.vel.set(0, 0, 0);
      m.t = 6 + i * 4;
      m.resting = false;
      const [along, across, up] = RESTS[i];
      m.rest.set(this.lamp.x + along * Math.cos(TABLE) - across * Math.sin(TABLE), this.lamp.y + up, this.lamp.z + along * Math.sin(TABLE) + across * Math.cos(TABLE));
    });
  }

  update(stage: Stage, strength: number): void {
    const { dt, time } = stage;
    const { lamp, want } = this;
    this.glow.value = stage.night;
    this.moths.forEach((m, i) => {
      m.t -= dt;
      const near = m.at.distanceTo(m.rest);
      if (m.t <= 0) {
        if (m.resting) {
          m.resting = false;
          m.t = 7 + ((time * 7 + i * 3) % 9);
        } else if (strength > 0.4) {
          // Drops toward its place and only rests once it is really there.
          if (near < 0.05) {
            m.resting = true;
            m.t = 9 + ((time * 5 + i * 5) % 14);
          }
        }
      }
      const landing = !m.resting && m.t <= 0;
      let pose: Pose = 'fly';
      if (m.resting) {
        pose = 'perch';
        m.at.copy(m.rest);
        m.vel.set(0, 0, 0);
      } else {
        // Never a clean circle: it overshoots, tumbles and comes back.
        const s = m.seed;
        const a = time * (0.95 + i * 0.17) + s * 3 + Math.sin(time * 0.7 + s) * 1.3;
        const r = 0.38 + 0.2 * Math.sin(time * 0.53 + s * 2) + 0.14 * Math.sin(time * 1.9 + s) + (1 - strength) * 5;
        if (landing) want.copy(m.rest);
        else want.set(lamp.x + Math.cos(a) * r, lamp.y + 0.28 + 0.3 * Math.sin(time * 1.13 + s * 4) + 0.12 * Math.sin(time * 3.7 + s) + (1 - strength) * 2.5, lamp.z + Math.sin(a) * r);
        const pull = landing ? 9 : 7;
        m.vel.x += ((want.x - m.at.x) * pull - m.vel.x * 3.4) * dt;
        m.vel.y += ((want.y - m.at.y) * pull - m.vel.y * 3.4) * dt;
        m.vel.z += ((want.z - m.at.z) * pull - m.vel.z * 3.4) * dt;
        m.at.addScaledVector(m.vel, dt);
        if (!landing) m.at.y += Math.sin(time * 9.5 * 2 + s * 9) * 0.0025;
        if (Math.hypot(m.vel.x, m.vel.z) > 0.12) m.yaw = turnToward(m.yaw, Math.atan2(m.vel.x, m.vel.z), dt * 6);
      }
      m.animal.object.position.copy(m.at);
      m.animal.object.rotation.set(m.resting ? 0 : -0.25, m.yaw, m.resting ? 0 : Math.sin(time * 2.3 + m.seed) * 0.35);
      m.animal.object.visible = true;
      m.animal.animate(pose, time, dt, 1);
    });
    this.rustle -= dt;
    if (this.rustle <= 0) {
      this.rustle = 1.2 + Math.random() * 3;
      if (this.moths.some((m) => !m.resting)) stage.sound('mothWings', lamp.x, lamp.y + 0.1, lamp.z, 0.7);
    }
  }

  end(): void {
    for (const m of this.moths) m.animal.object.visible = false;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.lamp);
    return true;
  }

  observables(out: Observable[]): void {
    this.moths.forEach((m, i) => out.push({ kind: 'fauna', id: 'luna_moth', x: m.at.x, y: m.at.y, z: m.at.z, radius: 0.055, state: m.resting ? 'resting by the lamp' : 'circling the lamp', individual: 9200 + i }));
  }
}
