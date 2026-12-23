import * as THREE from 'three/webgpu';
import type { WatershedSim } from '../sim/WatershedSim';
import type { Observable } from '../nature/types';
import type { Tile } from '../sim/Types';
import { tileCenterXZ, type TerrainMesh } from './TerrainMesh';
import type { WaterSystem } from './WaterSystem';
import { makeInstanced } from './FoliageRenderer';

type CreatureKind = 'dragonfly' | 'monarch' | 'fritillary' | 'trout';

interface Creature {
  kind: CreatureKind;
  object: THREE.Group;
  wings: THREE.Object3D[];
  home: THREE.Vector3;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  vel: THREE.Vector3;
  phase: number;
  timer: number;
  appear: number;
  leaving: boolean;
  dipping: boolean;
  /** Trout leap progress (−1 when swimming). */
  jump: number;
  jumpDir: number;
}

const SPAWNS: Array<{ fauna: string; kind: CreatureKind; perTile: number; max: number }> = [
  { fauna: 'eastern_clubtail', kind: 'dragonfly', perTile: 2, max: 28 },
  { fauna: 'monarch_butterfly', kind: 'monarch', perTile: 2, max: 24 },
  { fauna: 'great_spangled_fritillary', kind: 'fritillary', perTile: 2, max: 24 },
  { fauna: 'brook_trout', kind: 'trout', perTile: 1, max: 16 },
];

const MAX_FIREFLIES = 260;

function wingTexture(kind: 'monarch' | 'fritillary'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const fore = new Path2D();
  fore.moveTo(4, 120);
  fore.bezierCurveTo(40, 10, 200, -10, 250, 40);
  fore.bezierCurveTo(240, 90, 160, 130, 4, 130);
  const hind = new Path2D();
  hind.moveTo(4, 128);
  hind.bezierCurveTo(120, 120, 200, 170, 170, 230);
  hind.bezierCurveTo(120, 260, 30, 220, 4, 140);

  const base = kind === 'monarch' ? '#c8621c' : '#b9772e';
  for (const p of [fore, hind]) {
    g.fillStyle = base;
    g.fill(p);
  }
  // Scale texture: fine speckle so wings don't read as flat colour.
  g.save();
  g.clip(fore);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${i % 2 ? '40,20,8' : '255,220,170'},0.08)`;
    g.fillRect(Math.random() * 256, Math.random() * 140, 2, 2);
  }
  g.restore();

  g.strokeStyle = '#17100b';
  if (kind === 'monarch') {
    g.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(6, 124);
      g.quadraticCurveTo(80 + i * 20, 70 - i * 10, 120 + i * 24, i < 3 ? 30 + i * 6 : 200 - i * 8);
      g.stroke();
    }
  } else {
    g.fillStyle = '#1b120b';
    for (let i = 0; i < 22; i++) {
      const x = 40 + ((i * 53) % 170);
      const y = 30 + ((i * 89) % 180);
      g.beginPath();
      g.ellipse(x, y, 7, 3.5, i, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#3a2614';
    g.fillRect(0, 100, 40, 60);
  }
  g.lineWidth = 13;
  g.strokeStyle = '#120c08';
  g.stroke(fore);
  g.stroke(hind);
  g.fillStyle = '#e8e2d2';
  for (let i = 0; i < 22; i++) {
    const t = i / 22;
    g.beginPath();
    g.arc(60 + Math.sin(t * Math.PI) * 170, 20 + t * 220, 2.5, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WildlifeRenderer {
  readonly group = new THREE.Group();
  private readonly sim: WatershedSim;
  private readonly terrain: TerrainMesh;
  private readonly water: WaterSystem;
  private readonly creatures = new Map<string, Creature>();
  private readonly mats: Record<string, THREE.Material>;
  private readonly geos: Record<string, THREE.BufferGeometry>;
  private readonly fireflies: THREE.InstancedMesh;
  private fireflySeeds: Array<{ x: number; y: number; z: number; phase: number; speed: number }> = [];

  constructor(sim: WatershedSim, terrain: TerrainMesh, water: WaterSystem) {
    this.sim = sim;
    this.terrain = terrain;
    this.water = water;
    this.mats = {
      dragonBody: new THREE.MeshStandardMaterial({ color: 0x2f3524, metalness: 0.25, roughness: 0.45 }),
      dragonStripe: new THREE.MeshStandardMaterial({ color: 0x9a9a52, roughness: 0.6 }),
      dragonEye: new THREE.MeshStandardMaterial({ color: 0x3f6a52, metalness: 0.2, roughness: 0.15 }),
      dragonWing: new THREE.MeshPhysicalMaterial({
        color: 0xe6eef2,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        roughness: 0.05,
        iridescence: 0.8,
        iridescenceIOR: 1.4,
      }),
      butterflyBody: new THREE.MeshStandardMaterial({ color: 0x1a130e, roughness: 0.85 }),
      monarchWing: new THREE.MeshStandardMaterial({ map: wingTexture('monarch'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75 }),
      fritWing: new THREE.MeshStandardMaterial({ map: wingTexture('fritillary'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75 }),
      trout: new THREE.MeshStandardMaterial({ color: 0x45502f, roughness: 0.35, metalness: 0.15 }),
      troutBelly: new THREE.MeshStandardMaterial({ color: 0xb8673e, roughness: 0.45 }),
    };
    this.geos = {
      abdomen: new THREE.CylinderGeometry(0.008, 0.014, 0.3, 6).rotateX(Math.PI / 2).translate(0, 0, -0.13),
      stripe: new THREE.CylinderGeometry(0.0145, 0.0145, 0.02, 6).rotateX(Math.PI / 2),
      thorax: new THREE.SphereGeometry(0.024, 10, 8).scale(1, 1, 1.5),
      eye: new THREE.SphereGeometry(0.018, 10, 8),
      dragonWing: new THREE.PlaneGeometry(0.21, 0.042).translate(0.105, 0, 0).rotateX(-Math.PI / 2),
      butterflyBody: new THREE.CylinderGeometry(0.008, 0.01, 0.13, 6).rotateX(Math.PI / 2),
      butterflyWing: new THREE.PlaneGeometry(0.17, 0.17).translate(0.085, 0, 0).rotateX(Math.PI / 2),
      troutBody: new THREE.SphereGeometry(0.5, 16, 10).scale(0.08, 0.09, 0.36),
      troutBelly: new THREE.SphereGeometry(0.5, 12, 8).scale(0.068, 0.05, 0.3).translate(0, -0.02, 0),
      troutTail: new THREE.ConeGeometry(0.07, 0.12, 4).rotateX(-Math.PI / 2).scale(0.25, 1, 1).translate(0, 0, -0.22),
    };
    this.fireflies = makeInstanced(
      new THREE.SphereGeometry(0.025, 6, 4),
      new THREE.MeshBasicMaterial({ color: 0xc9f27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      MAX_FIREFLIES,
    );
    this.group.add(this.fireflies);
    this.sync();
  }

  private buildDragonfly(): Pick<Creature, 'object' | 'wings'> {
    const g = new THREE.Group();
    const body = new THREE.Group();
    body.add(new THREE.Mesh(this.geos.abdomen, this.mats.dragonBody), new THREE.Mesh(this.geos.thorax, this.mats.dragonBody));
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(this.geos.stripe, this.mats.dragonStripe);
      ring.position.z = -0.05 - i * 0.045;
      ring.scale.setScalar(1 - i * 0.08);
      body.add(ring);
    }
    // Clubtails have widely separated eyes, unlike darners.
    const eyeL = new THREE.Mesh(this.geos.eye, this.mats.dragonEye);
    eyeL.position.set(0.02, 0.008, 0.042);
    const eyeR = eyeL.clone();
    eyeR.position.x = -0.02;
    body.add(eyeL, eyeR);
    const wings: THREE.Object3D[] = [];
    for (const z of [0.012, -0.022]) {
      for (const side of [1, -1]) {
        const w = new THREE.Mesh(this.geos.dragonWing, this.mats.dragonWing);
        w.position.set(0, 0.014, z);
        w.scale.x = side;
        w.userData.side = side;
        body.add(w);
        wings.push(w);
      }
    }
    body.traverse((o) => (o.castShadow = true));
    g.add(body);
    g.scale.setScalar(1.25);
    return { object: g, wings };
  }

  private buildButterfly(kind: 'monarch' | 'fritillary'): Pick<Creature, 'object' | 'wings'> {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(this.geos.butterflyBody, this.mats.butterflyBody));
    const wings: THREE.Object3D[] = [];
    for (const side of [1, -1]) {
      const w = new THREE.Mesh(this.geos.butterflyWing, kind === 'monarch' ? this.mats.monarchWing : this.mats.fritWing);
      w.scale.x = side;
      w.userData.side = side;
      w.castShadow = true;
      g.add(w);
      wings.push(w);
    }
    g.scale.setScalar(kind === 'monarch' ? 1.2 : 1.05);
    return { object: g, wings };
  }

  private buildTrout(): Pick<Creature, 'object' | 'wings'> {
    const g = new THREE.Group();
    const tail = new THREE.Mesh(this.geos.troutTail, this.mats.trout);
    g.add(new THREE.Mesh(this.geos.troutBody, this.mats.trout), new THREE.Mesh(this.geos.troutBelly, this.mats.troutBelly), tail);
    g.scale.setScalar(1.3);
    return { object: g, wings: [tail] };
  }

  private spawn(kind: CreatureKind, tile: Tile, index: number): Creature {
    const [tcx, tcz] = tileCenterXZ(tile.x, tile.z);
    const onWater = kind === 'trout' || kind === 'dragonfly';
    const [ccx, ccz] = onWater ? this.water.nearestChannelPoint(tcx, tcz) : [tcx, tcz];
    const spread = onWater ? 2.5 : 3.5;
    const cx = ccx + Math.sin(index * 2.4 + tile.x) * (onWater ? 0.5 : spread);
    const cz = ccz + Math.cos(index * 2.4 + tile.z) * spread;
    const parts = kind === 'dragonfly' ? this.buildDragonfly() : kind === 'trout' ? this.buildTrout() : this.buildButterfly(kind);
    const groundY =
      kind === 'trout' ? this.terrain.waterLevelAt(cz) - 0.2 : Math.max(this.terrain.heightAt(cx, cz), this.terrain.waterLevelAt(cz));
    const home = new THREE.Vector3(cx, groundY, cz);
    const phase = (tile.x * 3.7 + tile.z * 1.9 + index * 2.3) % (Math.PI * 2);
    const pos = home.clone().add(new THREE.Vector3(Math.cos(phase) * 0.6, kind === 'trout' ? 0 : 1, Math.sin(phase) * 0.6));
    const c: Creature = {
      kind,
      ...parts,
      home,
      pos,
      target: pos.clone(),
      vel: new THREE.Vector3(),
      phase,
      timer: index * 0.4 + Math.random() * 3,
      appear: 0,
      leaving: false,
      dipping: false,
      jump: -1,
      jumpDir: 0,
    };
    c.object.position.copy(pos);
    c.object.userData.baseScale = c.object.scale.x;
    c.object.scale.setScalar(0.001);
    this.group.add(c.object);
    return c;
  }

  /** Reconciles creature instances with simulation fauna. */
  sync(): void {
    const wanted = new Set<string>();
    for (const spec of SPAWNS) {
      let n = 0;
      for (const tile of this.sim.tiles) {
        if (!tile.fauna.includes(spec.fauna)) continue;
        for (let k = 0; k < spec.perTile && n < spec.max; k++, n++) {
          const key = `${spec.kind}:${tile.x},${tile.z}:${k}`;
          wanted.add(key);
          const existing = this.creatures.get(key);
          if (!existing) this.creatures.set(key, this.spawn(spec.kind, tile, k));
          else existing.leaving = false;
        }
      }
    }
    for (const [key, c] of this.creatures) if (!wanted.has(key)) c.leaving = true;
    this.seedFireflies();
  }

  /** Fireflies gather over vegetated, moist banks; more restoration means more lights. */
  private seedFireflies(): void {
    const sites = this.sim.tiles.filter((t) => t.terrain !== 'stream' && t.plants.length > 0 && t.soil.moisture > 0.45);
    const count = Math.min(MAX_FIREFLIES, sites.length * 6);
    this.fireflySeeds = Array.from({ length: count }, (_, i) => {
      const t = sites[i % sites.length];
      const [cx, cz] = tileCenterXZ(t.x, t.z);
      const x = cx + Math.sin(i * 12.9) * 5;
      const z = cz + Math.cos(i * 7.3) * 5;
      return { x, y: this.terrain.heightAt(x, z) + 0.5 + (i % 5) * 0.3, z, phase: i * 1.37, speed: 0.3 + (i % 7) * 0.05 };
    });
  }

  /** Animals of the restored reach, for looking closely. */
  observables(): Observable[] {
    const ids = Object.fromEntries(SPAWNS.map((s) => [s.kind, s.fauna]));
    return [...this.creatures.values()].filter((c) => c.object.visible).map((c) => {
      const p = c.object.position;
      return { kind: 'fauna', id: ids[c.kind], x: p.x, y: p.y, z: p.z, radius: c.kind === 'trout' ? 0.2 : 0.12, state: c.kind === 'trout' ? 'swimming' : 'in flight' };
    });
  }

  get activeCount(): number {
    return this.creatures.size;
  }

  /** @param night 0 (day) – 1 (night): insects roost, fireflies glow. */
  tick(dt: number, time: number, night = 0): void {
    const active = 1 - Math.min(1, Math.max(0, (night - 0.35) / 0.4));
    for (const [key, c] of this.creatures) {
      c.appear = THREE.MathUtils.clamp(c.appear + (c.leaving ? -dt : dt) * 0.8, 0, 1);
      if (c.leaving && c.appear <= 0) {
        this.group.remove(c.object);
        this.creatures.delete(key);
        continue;
      }
      const base = c.object.userData.baseScale as number;
      const visible = c.kind === 'trout' ? 1 : active;
      c.object.scale.setScalar(Math.max(0.001, base * c.appear * visible));
      c.object.visible = c.appear * visible > 0.01;
      if (!c.object.visible) continue;
      if (c.kind === 'dragonfly') this.tickDragonfly(c, dt, time);
      else if (c.kind === 'trout') this.tickTrout(c, dt, time);
      else this.tickButterfly(c, dt, time);
    }
    this.tickFireflies(time, night);
  }

  private tickDragonfly(c: Creature, dt: number, time: number): void {
    c.timer -= dt;
    const waterY = this.terrain.waterLevelAt(c.pos.z);
    if (c.dipping && c.pos.y - waterY < 0.08) {
      // Oviposition: tap the surface, leaving a ring.
      this.water.spawnRipple(c.pos.x, c.pos.z, 0.3, 0.2);
      c.dipping = false;
      c.timer = 0;
    }
    if (c.timer <= 0) {
      const a = Math.random() * Math.PI * 2;
      const r = 1 + Math.random() * 5;
      c.dipping = Math.random() < 0.22;
      const tx = c.home.x + Math.cos(a) * (c.dipping ? Math.min(r, 1.2) : r);
      const tz = c.home.z + Math.sin(a) * (c.dipping ? Math.min(r, 1.2) : r);
      c.target.set(tx, c.dipping ? this.terrain.waterLevelAt(tz) + 0.02 : c.home.y + 0.4 + Math.random() * 1.6, tz);
      c.timer = c.dipping ? 3 : 0.7 + Math.random() * 2.2;
    }
    const toTarget = c.target.clone().sub(c.pos);
    const dist = toTarget.length();
    const desired = toTarget.normalize().multiplyScalar(Math.min(8, dist * 6));
    c.vel.lerp(desired, 1 - Math.exp(-dt * 9));
    c.pos.addScaledVector(c.vel, dt);
    c.object.position.copy(c.pos);
    c.object.position.y += Math.sin(time * 9 + c.phase) * 0.008;
    if (c.vel.lengthSq() > 0.05) {
      const heading = Math.atan2(c.vel.x, c.vel.z);
      let diff = heading - c.object.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      c.object.rotation.y += diff * (1 - Math.exp(-dt * 12));
    }
    c.wings.forEach((w, i) => {
      w.rotation.z = (w.userData.side as number) * Math.sin(time * 60 + i * 1.3) * 0.4;
    });
  }

  private tickButterfly(c: Creature, dt: number, time: number): void {
    const w = 0.5 + (c.phase % 0.3);
    const t = time * w + c.phase;
    const a = 2.6;
    const next = new THREE.Vector3(
      c.home.x + Math.sin(t) * a,
      c.home.y + 0.9 + Math.sin(t * 3.1) * 0.22 + Math.sin(time * 7 + c.phase) * 0.04,
      c.home.z + (Math.sin(2 * t) / 2) * a,
    );
    c.vel.copy(next).sub(c.pos).divideScalar(Math.max(dt, 1e-3));
    c.pos.copy(next);
    c.object.position.copy(next);
    if (c.vel.lengthSq() > 1e-4) c.object.rotation.y = Math.atan2(c.vel.x, c.vel.z);
    // Flap-and-glide rhythm.
    const glide = Math.sin(time * 0.9 + c.phase) > 0.6;
    const flap = glide ? 0.35 : 0.2 + (Math.sin(time * 13 + c.phase) * 0.5 + 0.5) * 1.15;
    c.wings.forEach((wing) => (wing.rotation.z = (wing.userData.side as number) * flap));
  }

  private tickTrout(c: Creature, dt: number, time: number): void {
    const waterY = this.terrain.waterLevelAt(c.home.z);
    if (c.jump >= 0) {
      c.jump += dt / 0.8;
      const t = c.jump;
      const x = c.home.x + Math.sin(c.jumpDir) * (t - 0.5) * 0.9;
      const z = c.home.z + Math.cos(c.jumpDir) * (t - 0.5) * 0.9;
      c.object.position.set(x, waterY - 0.15 + Math.sin(Math.PI * Math.min(1, t)) * 0.75, z);
      c.object.rotation.set(-Math.cos(Math.PI * Math.min(1, t)) * 0.9, c.jumpDir, 0);
      if (t >= 1) {
        this.water.spawnRipple(x, z, 0.7, 0.28);
        c.jump = -1;
        c.object.rotation.x = 0;
        c.timer = 8 + Math.random() * 14;
      }
      return;
    }
    c.timer -= dt;
    if (c.timer <= 0) {
      // Rising to take an insect off the surface.
      c.jump = 0;
      c.jumpDir = Math.random() * Math.PI * 2;
      this.water.spawnRipple(c.home.x, c.home.z, 0.5, 0.22);
      return;
    }
    const t = time * 0.35 + c.phase;
    const next = new THREE.Vector3(c.home.x + Math.sin(t * 1.3) * 0.5, c.home.y + Math.sin(time * 1.5 + c.phase) * 0.03, c.home.z + Math.sin(t) * 2.5);
    c.vel.copy(next).sub(c.pos).divideScalar(Math.max(dt, 1e-3));
    c.pos.copy(next);
    c.object.position.copy(next);
    if (c.vel.lengthSq() > 1e-5) c.object.rotation.y = Math.atan2(c.vel.x, c.vel.z);
    c.wings[0].rotation.y = Math.sin(time * 8 + c.phase) * 0.45;
  }

  private tickFireflies(time: number, night: number): void {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    const glowLevel = Math.max(0, (night - 0.4) / 0.6);
    if (glowLevel <= 0) {
      this.fireflies.count = 0;
      return;
    }
    this.fireflySeeds.forEach((f, i) => {
      const t = time * f.speed + f.phase;
      p.set(f.x + Math.sin(t) * 1.6, f.y + Math.sin(t * 1.7) * 0.4, f.z + Math.cos(t * 0.8) * 1.6);
      // Each firefly flashes in a slow, species-typical rhythm.
      const flash = Math.max(0, Math.sin(time * 1.6 + f.phase * 3)) ** 6;
      m.compose(p, q, s.setScalar(0.8 + flash * 1.2));
      this.fireflies.setMatrixAt(i, m);
      this.fireflies.setColorAt(i, col.setRGB(0.8, 1, 0.45).multiplyScalar(flash * glowLevel));
    });
    this.fireflies.count = this.fireflySeeds.length;
    this.fireflies.instanceMatrix.needsUpdate = true;
    this.fireflies.instanceColor!.needsUpdate = true;
  }
}
