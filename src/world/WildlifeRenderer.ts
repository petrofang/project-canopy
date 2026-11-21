import * as THREE from 'three/webgpu';
import type { WatershedSim } from '../sim/WatershedSim';
import type { Tile } from '../sim/Types';
import { tileCenterXZ, type TerrainMesh } from './TerrainMesh';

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
}

const SPAWNS: Array<{ fauna: string; kind: CreatureKind; perTile: number; max: number }> = [
  { fauna: 'eastern_clubtail', kind: 'dragonfly', perTile: 2, max: 28 },
  { fauna: 'monarch_butterfly', kind: 'monarch', perTile: 2, max: 24 },
  { fauna: 'great_spangled_fritillary', kind: 'fritillary', perTile: 2, max: 24 },
  { fauna: 'brook_trout', kind: 'trout', perTile: 1, max: 16 },
];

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

  const base = kind === 'monarch' ? '#e8761a' : '#d98a2b';
  for (const p of [fore, hind]) {
    g.fillStyle = base;
    g.fill(p);
  }
  g.save();
  g.clip(fore);
  g.fillStyle = kind === 'monarch' ? '#f19a3e' : '#c46d1c';
  g.fillRect(0, 0, 90, 140);
  g.restore();

  g.strokeStyle = '#1a120c';
  if (kind === 'monarch') {
    g.lineWidth = 5;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(6, 124);
      g.quadraticCurveTo(80 + i * 20, 70 - i * 10, 120 + i * 24, i < 3 ? 30 + i * 6 : 200 - i * 8);
      g.stroke();
    }
  } else {
    g.fillStyle = '#1a120c';
    for (let i = 0; i < 18; i++) {
      const x = 40 + ((i * 53) % 170);
      const y = 40 + ((i * 89) % 170);
      g.beginPath();
      g.ellipse(x, y, 7, 4, i, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#3a2412';
    g.fillRect(0, 100, 40, 60);
  }
  g.lineWidth = 14;
  g.strokeStyle = '#140d08';
  g.stroke(fore);
  g.stroke(hind);
  g.fillStyle = '#f5f1e6';
  for (let i = 0; i < 22; i++) {
    const t = i / 22;
    const x = 60 + Math.sin(t * Math.PI) * 170;
    const y = 20 + t * 220;
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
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
  private readonly creatures = new Map<string, Creature>();
  private readonly mats: Record<string, THREE.Material>;
  private readonly geos: Record<string, THREE.BufferGeometry>;

  constructor(sim: WatershedSim, terrain: TerrainMesh) {
    this.sim = sim;
    this.terrain = terrain;
    this.mats = {
      dragonBody: new THREE.MeshStandardMaterial({ color: 0x1f7a6a, metalness: 0.6, roughness: 0.3 }),
      dragonEye: new THREE.MeshStandardMaterial({ color: 0x3ec46d, metalness: 0.3, roughness: 0.2 }),
      dragonWing: new THREE.MeshStandardMaterial({
        color: 0xdde8f0,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
        roughness: 0.1,
      }),
      butterflyBody: new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.8 }),
      monarchWing: new THREE.MeshStandardMaterial({ map: wingTexture('monarch'), alphaTest: 0.5, transparent: true, side: THREE.DoubleSide, roughness: 0.7 }),
      fritWing: new THREE.MeshStandardMaterial({ map: wingTexture('fritillary'), alphaTest: 0.5, transparent: true, side: THREE.DoubleSide, roughness: 0.7 }),
      trout: new THREE.MeshStandardMaterial({ color: 0x5a6b3a, roughness: 0.4, metalness: 0.2 }),
      troutBelly: new THREE.MeshStandardMaterial({ color: 0xd9784a, roughness: 0.5 }),
    };
    this.geos = {
      abdomen: new THREE.CylinderGeometry(0.012, 0.02, 0.42, 6).rotateX(Math.PI / 2).translate(0, 0, -0.18),
      thorax: new THREE.SphereGeometry(0.035, 8, 6).scale(1, 1, 1.5),
      eye: new THREE.SphereGeometry(0.028, 8, 6),
      dragonWing: new THREE.PlaneGeometry(0.3, 0.055).translate(0.15, 0, 0).rotateX(-Math.PI / 2),
      butterflyBody: new THREE.CylinderGeometry(0.012, 0.015, 0.2, 6).rotateX(Math.PI / 2),
      butterflyWing: new THREE.PlaneGeometry(0.26, 0.26).translate(0.13, 0, 0).rotateX(Math.PI / 2),
      troutBody: new THREE.SphereGeometry(0.5, 12, 8).scale(0.1, 0.11, 0.42),
      troutBelly: new THREE.SphereGeometry(0.5, 10, 6).scale(0.085, 0.06, 0.34).translate(0, -0.025, 0),
      troutTail: new THREE.ConeGeometry(0.08, 0.14, 4).rotateX(-Math.PI / 2).scale(0.3, 1, 1).translate(0, 0, -0.25),
    };
    this.sync();
  }

  private buildDragonfly(): Pick<Creature, 'object' | 'wings'> {
    const g = new THREE.Group();
    const body = new THREE.Group();
    body.add(new THREE.Mesh(this.geos.abdomen, this.mats.dragonBody), new THREE.Mesh(this.geos.thorax, this.mats.dragonBody));
    const eyeL = new THREE.Mesh(this.geos.eye, this.mats.dragonEye);
    eyeL.position.set(0.025, 0.01, 0.06);
    const eyeR = eyeL.clone();
    eyeR.position.x = -0.025;
    body.add(eyeL, eyeR);
    const wings: THREE.Object3D[] = [];
    for (const z of [0.02, -0.04]) {
      for (const side of [1, -1]) {
        const w = new THREE.Mesh(this.geos.dragonWing, this.mats.dragonWing);
        w.position.set(0, 0.02, z);
        w.scale.x = side;
        w.userData.side = side;
        body.add(w);
        wings.push(w);
      }
    }
    body.traverse((o) => (o.castShadow = true));
    g.add(body);
    g.scale.setScalar(1.6);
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
    g.scale.setScalar(kind === 'monarch' ? 1.5 : 1.3);
    return { object: g, wings };
  }

  private buildTrout(): Pick<Creature, 'object' | 'wings'> {
    const g = new THREE.Group();
    const tail = new THREE.Mesh(this.geos.troutTail, this.mats.trout);
    g.add(new THREE.Mesh(this.geos.troutBody, this.mats.trout), new THREE.Mesh(this.geos.troutBelly, this.mats.troutBelly), tail);
    g.scale.setScalar(1.5);
    return { object: g, wings: [tail] };
  }

  private spawn(kind: CreatureKind, tile: Tile, index: number): Creature {
    const [cx, cz] = tileCenterXZ(tile.x, tile.z);
    const parts =
      kind === 'dragonfly' ? this.buildDragonfly() : kind === 'trout' ? this.buildTrout() : this.buildButterfly(kind);
    const groundY = kind === 'trout' ? this.terrain.waterLevelAt(cz) - 0.22 : Math.max(this.terrain.heightAt(cx, cz), this.terrain.waterLevelAt(cz));
    const home = new THREE.Vector3(cx, groundY, cz);
    const phase = (tile.x * 3.7 + tile.z * 1.9 + index * 2.3) % (Math.PI * 2);
    const pos = home.clone().add(new THREE.Vector3(Math.cos(phase), kind === 'trout' ? 0 : 1, Math.sin(phase)));
    const c: Creature = {
      kind,
      ...parts,
      home,
      pos,
      target: pos.clone(),
      vel: new THREE.Vector3(),
      phase,
      timer: index * 0.4,
      appear: 0,
      leaving: false,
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
  }

  get activeCount(): number {
    return this.creatures.size;
  }

  tick(dt: number, time: number): void {
    for (const [key, c] of this.creatures) {
      c.appear = THREE.MathUtils.clamp(c.appear + (c.leaving ? -dt : dt) * 0.8, 0, 1);
      if (c.leaving && c.appear <= 0) {
        this.group.remove(c.object);
        this.creatures.delete(key);
        continue;
      }
      const base = c.object.userData.baseScale as number;
      c.object.scale.setScalar(Math.max(0.001, base * c.appear));
      if (c.kind === 'dragonfly') this.tickDragonfly(c, dt, time);
      else if (c.kind === 'trout') this.tickTrout(c, dt, time);
      else this.tickButterfly(c, dt, time);
    }
  }

  private tickDragonfly(c: Creature, dt: number, time: number): void {
    c.timer -= dt;
    if (c.timer <= 0) {
      // Dart to a new perch-point over the water, then hover.
      const a = Math.random() * Math.PI * 2;
      const r = 0.6 + Math.random() * 2.4;
      c.target.set(c.home.x + Math.cos(a) * r, c.home.y + 0.5 + Math.random() * 1.2, c.home.z + Math.sin(a) * r);
      c.timer = 0.6 + Math.random() * 1.8;
    }
    const toTarget = c.target.clone().sub(c.pos);
    const dist = toTarget.length();
    const desired = toTarget.normalize().multiplyScalar(Math.min(9, dist * 7));
    c.vel.lerp(desired, 1 - Math.exp(-dt * 10));
    c.pos.addScaledVector(c.vel, dt);
    c.object.position.copy(c.pos);
    c.object.position.y += Math.sin(time * 9 + c.phase) * 0.015;
    if (c.vel.lengthSq() > 0.05) {
      const heading = Math.atan2(c.vel.x, c.vel.z);
      c.object.rotation.y = THREE.MathUtils.lerp(c.object.rotation.y, heading, 1 - Math.exp(-dt * 12));
    }
    c.wings.forEach((w, i) => {
      const side = w.userData.side as number;
      w.rotation.z = side * Math.sin(time * 55 + i * 1.3) * 0.45;
    });
  }

  private tickButterfly(c: Creature, dt: number, time: number): void {
    const w = 0.55 + (c.phase % 0.3);
    const t = time * w + c.phase;
    const a = 1.6;
    const next = new THREE.Vector3(
      c.home.x + Math.sin(t) * a,
      c.home.y + 1.1 + Math.sin(t * 3.1) * 0.25 + Math.sin(time * 7 + c.phase) * 0.05,
      c.home.z + (Math.sin(2 * t) / 2) * a,
    );
    c.vel.copy(next).sub(c.pos).divideScalar(Math.max(dt, 1e-3));
    c.pos.copy(next);
    c.object.position.copy(next);
    if (c.vel.lengthSq() > 1e-4) c.object.rotation.y = Math.atan2(c.vel.x, c.vel.z);
    const flap = 0.25 + (Math.sin(time * 14 + c.phase) * 0.5 + 0.5) * 1.1;
    c.wings.forEach((wing) => (wing.rotation.z = (wing.userData.side as number) * flap));
  }

  private tickTrout(c: Creature, dt: number, time: number): void {
    const t = time * 0.35 + c.phase;
    const next = new THREE.Vector3(c.home.x + Math.sin(t * 1.3) * 0.5, c.home.y + Math.sin(time * 1.5 + c.phase) * 0.04, c.home.z + Math.sin(t) * 1.6);
    c.vel.copy(next).sub(c.pos).divideScalar(Math.max(dt, 1e-3));
    c.pos.copy(next);
    c.object.position.copy(next);
    if (c.vel.lengthSq() > 1e-5) c.object.rotation.y = Math.atan2(c.vel.x, c.vel.z);
    c.wings[0].rotation.y = Math.sin(time * 8 + c.phase) * 0.5;
  }
}
