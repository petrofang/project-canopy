import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, smoothstep, time, uv, vec3 } from 'three/tsl';
import { FALL_Z, fbm, valleyGrade, type TerrainMesh } from './TerrainMesh';

const SPRAY = 60;
const WIDTH = 4.2;

function puffTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Droplet {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  age: number;
  life: number;
}

/** Headwater falls: a streaked falling curtain, foaming plunge pool and drifting spray. */
export class Waterfall {
  readonly group = new THREE.Group();
  /** Base of the falls (plunge pool centre). */
  readonly base: THREE.Vector3;
  private readonly spray: Droplet[] = [];
  private readonly spawnRng = () => Math.random();

  constructor(terrain: TerrainMesh) {
    const x = terrain.axisX(FALL_Z);
    const top = valleyGrade(FALL_Z - 4) - 0.5;
    const bottom = terrain.waterLevelAt(FALL_Z + 4);
    this.base = new THREE.Vector3(x, bottom, FALL_Z + 2.2);
    const dir = new THREE.Vector2(terrain.axisX(FALL_Z + 6) - terrain.axisX(FALL_Z - 6), 12).normalize();
    const yaw = Math.atan2(dir.x, dir.y);

    // Curtain: a curved sheet that pours over the lip and bows outward as it falls.
    const height = top - bottom;
    const geo = new THREE.PlaneGeometry(WIDTH, height + 0.6, 12, 24);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) / WIDTH;
      const t = 1 - (pos.getY(i) + (height + 0.6) / 2) / (height + 0.6);
      // Ballistic bow: water leaves the lip horizontally, then drops.
      pos.setZ(i, 0.8 * Math.sqrt(t) + 0.15 * Math.sin(u * 7 + t * 3));
      pos.setX(i, pos.getX(i) * (1 + t * 0.25));
    }
    geo.computeVertexNormals();
    const st = uv();
    const streak = mx_noise_float(vec3(st.x.mul(26), st.y.mul(3).add(time.mul(2.6)), time.mul(0.4))).mul(0.5).add(0.5);
    const fine = mx_noise_float(vec3(st.x.mul(70), st.y.mul(9).add(time.mul(5.5)), 1.7)).mul(0.5).add(0.5);
    const white = streak.mul(0.6).add(fine.mul(0.4));
    const mat = new THREE.MeshStandardNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.35 });
    mat.colorNode = mix(vec3(0.42, 0.5, 0.52), vec3(0.93, 0.95, 0.96), smoothstep(0.35, 0.8, white));
    const sideFade = smoothstep(0.0, 0.12, st.x).mul(smoothstep(1.0, 0.88, st.x));
    mat.opacityNode = float(0.45).add(white.mul(0.5)).mul(sideFade);
    const curtain = new THREE.Mesh(geo, mat);
    curtain.position.set(x, (top + bottom) / 2, FALL_Z);
    curtain.rotation.y = yaw;
    curtain.renderOrder = 4;
    this.group.add(curtain);

    // Plunge pool: churning white foam that thins outward.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3.4, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
    const pm = pool.material as THREE.MeshBasicNodeMaterial;
    const r = st.sub(0.5).length().mul(2);
    const churn = mx_noise_float(vec3(st.mul(9), time.mul(1.3))).mul(0.5).add(0.5);
    pm.colorNode = vec3(0.92, 0.95, 0.95);
    pm.opacityNode = smoothstep(1.0, 0.2, r).mul(smoothstep(0.35, 0.75, churn)).mul(0.75);
    pool.position.copy(this.base).add(new THREE.Vector3(0, 0.05, 0));
    pool.renderOrder = 5;
    this.group.add(pool);

    // Mossy boulders frame the lip and the pool.
    const stone = new THREE.IcosahedronGeometry(1, 2);
    const sp = stone.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i);
      v.multiplyScalar(0.75 + fbm(v.x * 2 + 11, v.z * 2 + v.y) * 0.5);
      v.y *= 0.7;
      sp.setXYZ(i, v.x, v.y, v.z);
    }
    stone.computeVertexNormals();
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.85 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x46552f, roughness: 0.95 });
    const placements: Array<[number, number, number, number]> = [
      [-WIDTH * 0.75, -1.4, top - 0.3, 1.5],
      [WIDTH * 1.15, -1.6, top - 0.5, 1.5],
      [-WIDTH * 0.9, 2.5, bottom - 0.2, 1.9],
      [WIDTH * 0.95, 3.2, bottom - 0.3, 1.6],
      [-WIDTH * 0.5, 5.2, bottom - 0.4, 1.1],
      [WIDTH * 0.45, 5.6, bottom - 0.4, 0.9],
      [0.2, -2.6, top - 0.5, 1.2],
    ];
    const rot = new THREE.Matrix4().makeRotationY(yaw);
    placements.forEach(([ox, oz, y, s], i) => {
      const off = new THREE.Vector3(ox, 0, oz).applyMatrix4(rot);
      const rock = new THREE.Mesh(stone, i % 3 === 0 ? mossMat : rockMat);
      rock.position.set(x + off.x, y, FALL_Z + off.z);
      rock.scale.set(s * 1.2, s, s);
      rock.rotation.set(i * 0.7, i * 1.3, i * 0.4);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    });

    const puffMat = new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, depthWrite: false, opacity: 0 });
    for (let i = 0; i < SPRAY; i++) {
      const sprite = new THREE.Sprite(puffMat.clone());
      sprite.renderOrder = 6;
      this.group.add(sprite);
      const d: Droplet = { sprite, vel: new THREE.Vector3(), age: 0, life: 1 };
      this.respawn(d);
      d.age = Math.random() * d.life;
      this.spray.push(d);
    }
  }

  private respawn(d: Droplet): void {
    const r = this.spawnRng;
    d.sprite.position.set(this.base.x + (r() - 0.5) * WIDTH, this.base.y + 0.2, this.base.z - 1 + (r() - 0.5) * 1.5);
    d.vel.set((r() - 0.5) * 1.2, 0.8 + r() * 1.4, 0.5 + r() * 1.2);
    d.age = 0;
    d.life = 1.8 + r() * 2.2;
  }

  tick(dt: number, daylight: number): void {
    for (const d of this.spray) {
      d.age += dt;
      if (d.age >= d.life) this.respawn(d);
      d.vel.y -= dt * 0.25;
      d.sprite.position.addScaledVector(d.vel, dt);
      const t = d.age / d.life;
      const size = 1.2 + t * 3.5;
      d.sprite.scale.set(size, size, 1);
      const m = d.sprite.material as THREE.SpriteMaterial;
      m.opacity = Math.sin(Math.PI * t) * 0.22 * (0.35 + 0.65 * daylight);
    }
  }
}
