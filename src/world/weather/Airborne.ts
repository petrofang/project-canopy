import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, fract, max, mix, positionGeometry, pow, sin, smoothstep, texture, time, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { fbm } from '../../nature/noise';
import { eyeRight, windStrength, windToward } from './WeatherNodes';

/** A quad from -0.5 to 0.5, repeated with per-copy attributes. */
function copies(count: number, attributes: Record<string, [Float32Array, number]>): THREE.InstancedBufferGeometry {
  const base = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  for (const [name, [data, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
  g.instanceCount = count;
  return g;
}
const seedsFor = (count: number): Float32Array => Float32Array.from({ length: count * 4 }, () => Math.random());

let puff: THREE.DataTexture | null = null;
/** One soft, torn scrap of vapour. */
function puffTexture(): THREE.DataTexture {
  if (puff) return puff;
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot((x / n) * 2 - 1, (y / n) * 2 - 1);
      data.set([255, 255, 255, Math.min(255, Math.max(0, 1 - r) ** 1.5 * (0.35 + fbm(x * 0.06, y * 0.06) * 1.1) * 255)], (y * n + x) * 4);
    }
  }
  puff = new THREE.DataTexture(data, n, n);
  puff.minFilter = THREE.LinearMipmapLinearFilter;
  puff.magFilter = THREE.LinearFilter;
  puff.generateMipmaps = true;
  puff.needsUpdate = true;
  return puff;
}

const vapour = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });

/** Mist smoking off water that is warmer than the air, and scraps of fog drifting along the stream. One draw. */
export class MistField {
  readonly mesh: THREE.Mesh;
  readonly color = uniform(new THREE.Color(0.7, 0.75, 0.8));
  private readonly steam = uniform(0);
  private readonly wisps = uniform(0);

  constructor(anchors: readonly THREE.Vector3[], count = anchors.length) {
    const at = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = anchors[Math.floor((i / count) * anchors.length)] ?? new THREE.Vector3(0, -500, 0);
      at.set([a.x + (Math.random() - 0.5) * 7, a.y, a.z + (Math.random() - 0.5) * 7], i * 3);
    }
    const material = vapour();
    const map = varying(vec2(0), 'vMist');
    const fade = varying(float(0), 'vMistFade');
    material.positionNode = Fn(() => {
      const seed = attribute<'vec4'>('seed', 'vec4');
      const age = fract(time.mul(seed.y.mul(0.018).add(0.02)).add(seed.x)).toVar();
      // Steam climbs a few metres and is gone; wisps lie low and long.
      const rise = mix(float(0.7), age.mul(2.6).add(0.35), this.steam);
      const strength = max(this.steam.mul(0.34), this.wisps.mul(0.26)).mul(step3(seed.z, max(this.steam, this.wisps)));
      const run = windToward.mul(windStrength.mul(9).add(0.8)).mul(age.sub(0.5));
      const at = attribute<'vec3'>('anchor', 'vec3').add(vec3(run.x, rise.add(sin(time.mul(0.3).add(seed.z.mul(20))).mul(0.15)), run.y)).toVar();
      const size = mix(vec2(26, 4.2), vec2(9, 4.4), this.steam).mul(seed.w.mul(0.7).add(0.6)).mul(age.mul(0.6).add(0.6)).mul(strength.sign());
      const p = positionGeometry;
      map.assign(p.xy.add(0.5));
      const away = at.sub(cameraPosition).length();
      fade.assign(smoothstep(0, 0.25, age).mul(smoothstep(1, 0.55, age)).mul(strength).mul(smoothstep(2.5, 11, away)));
      return at.add(eyeRight().mul(p.x.mul(size.x))).add(vec3(0, p.y.mul(size.y), 0));
    })();
    material.colorNode = Fn(() => vec4(this.color, texture(puffTexture(), map).a.mul(fade)))();
    this.mesh = new THREE.Mesh(copies(count, { anchor: [at, 3], seed: [seedsFor(count), 4] }), material);
    this.mesh.name = 'mist';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
  }

  update(steam: number, wisps: number): void {
    this.steam.value = steam;
    this.wisps.value = wisps;
    this.mesh.visible = Math.max(steam, wisps) > 0.02;
  }
}

/** More of the scraps show as the mist thickens. */
const step3 = (rank: Node<'float'>, amount: Node<'float'>): Node<'float'> => smoothstep(rank.sub(0.25), rank.add(0.05), amount.mul(1.3)) as unknown as Node<'float'>;

/**
 * Smoke from the station's fire. In settled air it goes straight up; under a lid of cold air it stops short and spreads
 * out flat; with rain coming on and the air damp and unsettled it sinks and drags along the ground.
 */
export class Smoke {
  readonly mesh: THREE.Mesh;
  readonly color = uniform(new THREE.Color(0.5, 0.53, 0.57));
  private readonly lift = uniform(1);
  private readonly blow = uniform(new THREE.Vector2());

  constructor(source: THREE.Vector3, count = 46) {
    const material = vapour();
    const map = varying(vec2(0), 'vSmoke');
    const fade = varying(float(0), 'vSmokeFade');
    material.positionNode = Fn(() => {
      const seed = attribute<'vec4'>('seed', 'vec4');
      const age = fract(time.mul(0.055).add(seed.x)).toVar();
      const climb = mix(age.mul(9).min(1).mul(1.1).sub(age.mul(0.7)), pow(age, 0.85).mul(15), this.lift.mul(this.lift));
      const curl = sin(time.mul(0.7).add(age.mul(9)).add(seed.y)).mul(age).mul(0.55);
      const spread = seed.yz.sub(0.5).mul(age).mul(mix(float(7), float(1.6), this.lift));
      const run = this.blow.mul(age.mul(18));
      const at = vec3(run.x.add(curl).add(spread.x), climb.add(0.55), run.y.add(curl.mul(0.6)).add(spread.y)).add(vec3(source.x, source.y, source.z)).toVar();
      const size = age.mul(mix(float(4.4), float(2.5), this.lift)).add(0.28).mul(seed.w.mul(0.5).add(0.75));
      const p = positionGeometry;
      map.assign(p.xy.add(0.5));
      fade.assign(smoothstep(0, 0.05, age).mul(pow(float(1).sub(age), 1.6)).mul(0.5).mul(smoothstep(0.6, 2.4, at.sub(cameraPosition).length())));
      return at.add(eyeRight().mul(p.x.mul(size))).add(vec3(0, p.y.mul(size), 0));
    })();
    material.colorNode = Fn(() => vec4(this.color, texture(puffTexture(), map).a.mul(fade)))();
    this.mesh = new THREE.Mesh(copies(count, { seed: [seedsFor(count), 4] }), material);
    this.mesh.name = 'smoke';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 16;
  }

  update(lift: number, windX: number, windZ: number, distance: number): void {
    this.lift.value = lift;
    this.blow.value.set(windX * 0.42, windZ * 0.42);
    this.mesh.visible = distance < 260;
  }
}

/** Midges dancing in a column over the water's edge: only on mild, damp, nearly windless evenings. */
export class Midges {
  readonly mesh: THREE.Mesh;
  private readonly spot = uniform(new THREE.Vector3());
  private readonly amount = uniform(0);

  constructor(count = 110) {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0x16130f });
    const dot = varying(vec2(0), 'vMidge');
    const fade = varying(float(0), 'vMidgeFade');
    material.positionNode = Fn(() => {
      const s = attribute<'vec4'>('seed', 'vec4');
      const t = time.mul(s.w.mul(1.4).add(1.6)).add(s.x.mul(50));
      const sway = vec3(sin(t).add(sin(t.mul(2.7)).mul(0.5)), sin(t.mul(1.9).add(s.y.mul(9))).mul(1.5), sin(t.mul(1.3).add(s.z.mul(9))).add(sin(t.mul(3.1)).mul(0.4)));
      const at = this.spot.add(s.xyz.sub(0.5).mul(vec3(1.1, 1.7, 1.1))).add(sway.mul(0.12)).toVar();
      const away = at.sub(cameraPosition).length();
      const size = max(float(0.011), away.mul(0.0017));
      dot.assign(positionGeometry.xy.mul(2));
      fade.assign(smoothstep(0, 0.1, this.amount.sub(s.w.mul(0.7))).mul(smoothstep(26, 12, away)).mul(0.8));
      return at.add(eyeRight().mul(positionGeometry.x.mul(size))).add(vec3(0, positionGeometry.y.mul(size), 0));
    })();
    material.opacityNode = smoothstep(1, 0.4, dot.length()).mul(fade);
    this.mesh = new THREE.Mesh(copies(count, { seed: [seedsFor(count), 4] }), material);
    this.mesh.name = 'midges';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 17;
  }

  update(amount: number, spot: THREE.Vector3 | null): void {
    this.mesh.visible = amount > 0.05 && spot !== null;
    this.amount.value = amount;
    if (spot) this.spot.value.copy(spot);
  }
}

/** A stroke of lightning beyond the hills, drawn at its true distance. */
export class Bolt {
  readonly mesh: THREE.Mesh;
  private readonly at = uniform(new THREE.Vector2(1, 0));
  private readonly power = uniform(0);
  private readonly mirror = uniform(1);

  constructor() {
    const line: number[] = [];
    const across: number[] = [];
    const index: number[] = [];
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const stroke = (x: number, y: number, slope: number, end: number, width: number, depth: number) => {
      let first = true;
      while (y > end) {
        const base = line.length / 3;
        line.push(x, y, width, x, y, width);
        across.push(-1, 1);
        if (!first) index.push(base - 2, base - 1, base, base, base - 1, base + 1);
        first = false;
        if (depth > 0 && rand() < 0.13) stroke(x, y, slope + (rand() < 0.5 ? -1 : 1) * (0.25 + 0.55 * rand()), y - 0.06 - rand() * 0.24, width * 0.3, depth - 1);
        const step = 0.008 + rand() * 0.026;
        x += (slope + (rand() - 0.5) * 3) * step;
        y -= step;
      }
    };
    stroke(0, 1, 0.05, 0, 1, 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
    g.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
    g.setIndex(index);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    material.vertexNode = Fn(() => {
      const p = positionGeometry;
      const away = this.at.length();
      const right = vec3(this.at.y.negate(), 0, this.at.x).div(away);
      const thick = max(p.z.mul(0.008), away.mul(0.0009).mul(p.z.mul(0.7).add(0.3))).mul(attribute<'float'>('across', 'float'));
      const world = vec3(this.at.x, p.y.mul(2.3).sub(0.05), this.at.y).add(right.mul(p.x.mul(1.5).mul(this.mirror).add(thick)));
      const clip = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(world, 0)).xyz, 1));
      return vec4(clip.xy, clip.w, clip.w);
    })();
    material.colorNode = vec4(vec3(0.85, 0.9, 1).mul(this.power).mul(3), 1);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'lightning';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -40;
    this.mesh.visible = false;
  }

  strike(km: number, x: number, z: number): void {
    this.at.value.set(x * km, z * km);
    this.mirror.value = Math.random() < 0.5 ? -1 : 1;
  }

  update(flash: number): void {
    this.power.value = flash * flash;
    this.mesh.visible = flash > 0.12;
  }
}
