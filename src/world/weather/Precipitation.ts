import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraViewMatrix, cross, float, max, mix, mod, normalize, positionGeometry, sin, smoothstep, step, time, uniform, varying, vec2, vec3, vec4, cameraProjectionMatrix } from 'three/tsl';
import { eyeRight, eyeUp } from './WeatherNodes';

const COUNT = 20000;
/** The falling rain or snow fills a box of this size (m) that goes about with the watcher. */
const BOX = new THREE.Vector3(24, 14, 24);
const RAIN_SPEED = 8.5;
const SNOW_SPEED = 1.15;

/**
 * Rain and snow, in one instanced draw that the graphics card moves by itself. Drops turn to flakes one at a time as
 * the air cools, so a storm can change over while one watches.
 */
export class Precipitation {
  readonly mesh: THREE.Mesh;
  readonly color = uniform(new THREE.Color(0.6, 0.65, 0.7));
  /** How plainly it shows: less by night, or flakes would be black specks against firelit snow. */
  readonly shows = uniform(1);
  private readonly geometry: THREE.InstancedBufferGeometry;
  /** Share of drops that are flakes. */
  private readonly snow = uniform(0);
  /** How far rain and snow have fallen and blown (m), kept within one box so nothing drifts out of precision. */
  private readonly rainPath = uniform(new THREE.Vector3());
  private readonly snowPath = uniform(new THREE.Vector3());
  /** Way the rain is slanting. */
  private readonly slant = uniform(new THREE.Vector3(0, -1, 0));
  /** 0 drizzle – 1 downpour: how long and stout the streaks are. */
  private readonly heavy = uniform(0);

  constructor() {
    const seeds = new Float32Array(COUNT * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const base = new THREE.PlaneGeometry(1, 1);
    const g = (this.geometry = new THREE.InstancedBufferGeometry());
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = COUNT;

    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const look = varying(vec4(0), 'vDrop');
    const box = vec3(BOX.x, BOX.y, BOX.z);
    material.vertexNode = Fn(() => {
      const seed = attribute<'vec4'>('seed', 'vec4');
      const flake = step(seed.w, this.snow);
      const path = mix(this.rainPath, this.snowPath, flake);
      const at = mod(seed.xyz.mul(box).add(path).sub(cameraPosition), box).sub(box.mul(vec3(0.5, 0.42, 0.5))).toVar();
      // Flakes wander as they come down.
      const t = time.add(seed.x.mul(60));
      at.addAssign(vec3(sin(t.mul(1.1)).add(sin(t.mul(2.3).add(seed.y.mul(9))).mul(0.4)), 0, sin(t.mul(0.9).add(seed.z.mul(20)))).mul(flake).mul(0.22));
      const away = max(at.length(), 0.3);
      const right = eyeRight();
      const up = eyeUp();
      const side = normalize(cross(this.slant, at.div(away)));
      // Nothing is drawn thinner than about a pixel; it fades instead, or it would sparkle.
      const least = away.mul(0.0012);
      const width = mix(mix(float(0.005), float(0.011), this.heavy), mix(float(0.018), float(0.052), seed.y.mul(seed.y)), flake);
      const drawn = max(width, least.mul(mix(float(1), float(1.5), flake)));
      const length = mix(mix(float(0.12), float(0.52), this.heavy).mul(seed.y.mul(0.8).add(0.6)), drawn, flake);
      const p = positionGeometry;
      const corner = mix(side.mul(p.x.mul(drawn)).add(this.slant.mul(p.y.mul(length))), right.mul(p.x.mul(drawn)).add(up.mul(p.y.mul(length))), flake);
      const edge = smoothstep(BOX.x / 2, BOX.x / 2 - 5, vec2(at.x, at.z).length()).mul(smoothstep(0.35, 1.3, away));
      const thin = width.div(drawn);
      look.assign(vec4(p.xy.mul(2), flake, edge.mul(mix(thin.mul(0.42).add(0.1).mul(mix(float(0.7), float(1), this.heavy)), mix(thin, float(1), 0.35).mul(0.92), flake))));
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(cameraPosition.add(at).add(corner), 1)));
    })();
    material.colorNode = Fn(() => {
      const soft = smoothstep(1, 0.25, look.xy.length());
      const streak = smoothstep(1, 0.2, look.x.abs()).mul(smoothstep(1, 0.3, look.y.abs()));
      return vec4(this.color.mul(mix(float(1), float(1.35), look.z)), look.w.mul(mix(streak, soft, look.z)).mul(this.shows));
    })();
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'precipitation';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 25;
  }

  /** `rain` and `snowfall` are 0 – 1; the wind is a vector in m/s; `shelter` is how closed the leaves are overhead. */
  update(dt: number, rain: number, snowfall: number, windX: number, windZ: number, shelter: number): void {
    const total = rain + snowfall;
    this.mesh.visible = total > 0.008;
    if (!this.mesh.visible) return;
    const share = snowfall / total;
    this.snow.value = share;
    const heavy = Math.min(1, rain * 1.25);
    this.heavy.value = heavy;
    // Leaves catch the rain and let it go again in fewer, fatter drops.
    const amount = Math.min(1, 0.025 + (rain ** 0.8 * (1 - share) * 0.4 + snowfall ** 1.15 * 0.98)) * (1 - 0.5 * shelter * (1 - share));
    this.geometry.instanceCount = Math.max(1, Math.round(COUNT * amount * Math.min(1, total * 12)));
    const fall = RAIN_SPEED * (0.42 + 0.58 * heavy);
    const calm = 1 - 0.6 * shelter;
    this.slant.value.set(windX * calm * 0.75, -fall, windZ * calm * 0.75).normalize();
    advance(this.rainPath.value, windX * calm * 0.75 * dt, -fall * dt, windZ * calm * 0.75 * dt);
    advance(this.snowPath.value, windX * calm * 0.9 * dt, -SNOW_SPEED * dt, windZ * calm * 0.9 * dt);
  }
}

function advance(v: THREE.Vector3, x: number, y: number, z: number): void {
  v.set((v.x + x) % BOX.x, (v.y + y) % BOX.y, (v.z + z) % BOX.z);
}
