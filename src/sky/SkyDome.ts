import * as THREE from 'three/webgpu';
import { Fn, If, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, interleavedGradientNoise, max, min, mix, normalize, positionLocal, pow, screenCoordinate, smoothstep, sqrt, texture, texture3D, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { AZ_N, SUN_N, Scattering, VIEW_N, sunCoord, type Rgb } from './Scattering';
import type { Ephemeris, Vec3 } from './Astronomy';

type Float = Node<'float'>;
type V3 = Node<'vec3'>;

const NOISE = 256;
const CLOUD_KM = 9;
const SUN_COS = Math.cos((0.3 * Math.PI) / 180);

const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function lattice(period: number, seed: number): (x: number, y: number) => number {
  const table = new Float32Array(period * period);
  for (let i = 0; i < table.length; i++) {
    const v = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
    table[i] = v - Math.floor(v);
  }
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = ease(0, 1, x - i);
    const v = ease(0, 1, y - j);
    const at = (a: number, b: number) => table[(((b % period) + period) % period) * period + (((a % period) + period) % period)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

let noise: THREE.DataTexture | null = null;

/** Tiling noise painted once: red = soft cloud masses, green = fibres drawn out along x, blue = fine mottling. */
export function skyNoise(): THREE.DataTexture {
  if (noise) return noise;
  const data = new Uint8Array(NOISE * NOISE * 4);
  const mass = [4, 8, 16, 32, 64].map((p, i) => lattice(p, i + 1));
  const warp = [4, 8].map((p, i) => lattice(p, i + 11));
  const fine = [16, 32, 64, 128].map((p, i) => lattice(p, i + 21));
  // Stretched lattices still tile: each axis keeps its own whole number of cells.
  const fibre = (x: number, y: number, k: number) => fine[k](x, y);
  for (let y = 0; y < NOISE; y++) {
    for (let x = 0; x < NOISE; x++) {
      const u = x / NOISE;
      const v = y / NOISE;
      let m = 0;
      mass.forEach((n, i) => (m += n(u * (4 << i), v * (4 << i)) * [0.44, 0.27, 0.16, 0.08, 0.05][i]));
      const bend = (warp[0](u * 4, v * 4) - 0.5) * 0.16 + (warp[1](u * 8, v * 8) - 0.5) * 0.05;
      const f = fibre(u * 16, (v + bend) * 64, 2) * 0.4 + fibre(u * 16, (v + bend) * 32, 1) * 0.35 + fibre(u * 32, (v + bend) * 128, 3) * 0.25;
      const b = fine[0](u * 16, v * 16) * 0.4 + fine[1](u * 32, v * 32) * 0.3 + fine[2](u * 64, v * 64) * 0.3;
      data.set([ease(0.18, 0.82, m) * 255, f * 255, b * 255, 255], (y * NOISE + x) * 4);
    }
  }
  noise = new THREE.DataTexture(data, NOISE, NOISE);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.magFilter = THREE.LinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

/** One channel of the sky noise at a texture coordinate, 0 – 1. */
function readNoise(u: number, v: number, channel: number): number {
  const data = skyNoise().image.data as Uint8Array;
  const x = u * NOISE - 0.5;
  const y = v * NOISE - 0.5;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const at = (a: number, b: number) => data[(((b % NOISE) + NOISE) % NOISE) * NOISE * 4 + (((a % NOISE) + NOISE) % NOISE) * 4 + channel];
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * (x - i);
  const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * (x - i);
  return (top + (low - top) * (y - j)) / 255;
}

function table(values: Float32Array): THREE.Data3DTexture {
  const half = new Uint16Array(values.length);
  for (let i = 0; i < values.length; i++) half[i] = THREE.DataUtils.toHalfFloat(values[i]);
  const t = new THREE.Data3DTexture(half, SUN_N, VIEW_N, AZ_N);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export interface SkyConditions {
  sky: Ephemeris;
  /** 0 clear – 1 overcast. */
  cover: number;
  storm: number;
  /** Seconds, for drifting cloud. */
  time: number;
}

/** Uniforms shared by the dome, the fog and the stars, so they all agree about cloud and dusk. */
export class SkyState {
  readonly sunDir = uniform(new THREE.Vector3(0, 1, 0));
  /** Unit bearing of the sun along the ground. */
  readonly sunBearing = uniform(new THREE.Vector2(1, 0));
  readonly sunRow = uniform(1);
  /** 1 while any sunlight reaches the air, 0 in full night. */
  readonly sunlit = uniform(1);
  readonly cover = uniform(0.3);
  readonly storm = uniform(0);
  readonly drift = uniform(new THREE.Vector2());
  /** 0 by day – 1 when the last twilight has gone. */
  readonly dark = uniform(0);
  /** Skylight scattered from the moon, 0 – 1. */
  readonly moonGlow = uniform(0);
  readonly sunDisc = uniform(new THREE.Color());
  readonly cloudToward = uniform(new THREE.Color());
  readonly cloudAway = uniform(new THREE.Color());
  readonly cloudShade = uniform(new THREE.Color());
  readonly fogToward = uniform(new THREE.Color());
  readonly fogAway = uniform(new THREE.Color());

  /** How much of what lies beyond the clouds is hidden toward a direction, 0 – 1. In vertex shaders pass a mip level. */
  cloud(dir: V3, level?: Float): Float {
    const p = dir.xz.div(max(dir.y, 0).add(0.11));
    const read = (uv: Node<'vec2'>) => {
      const t = texture(skyNoise(), uv);
      return level ? t.level(level) : t;
    };
    const mass = read(p.mul(0.085).add(this.drift)).r;
    const veil = read(p.mul(vec2(0.13, 0.17)).add(this.drift.mul(1.7)).add(mass.mul(0.12)));
    const body = mass.mul(0.72).add(veil.g.mul(0.28)).add(veil.b.sub(0.5).mul(0.1));
    const edge = float(1.02).sub(this.cover.mul(1.12));
    const shape = mix(smoothstep(edge, edge.add(0.52), body), float(1), this.storm.mul(0.95));
    // Thin out toward the horizon, where we look along the layer into haze.
    return clamp(shape.mul(mix(veil.g.mul(0.9).add(0.42), float(1), this.cover)), 0, 1).mul(mix(smoothstep(0, 0.16, dir.y), float(1), this.storm));
  }

  /** The same answer for the game's own use. */
  cloudAt(dir: Vec3): number {
    const k = 1 / (Math.max(dir.y, 0) + 0.11);
    const x = dir.x * k;
    const y = dir.z * k;
    const { x: dx, y: dy } = this.drift.value;
    const mass = readNoise(x * 0.085 + dx, y * 0.085 + dy, 0);
    const u = x * 0.13 + dx * 1.7 + mass * 0.12;
    const v = y * 0.17 + dy * 1.7 + mass * 0.12;
    const fibre = readNoise(u, v, 1);
    const body = mass * 0.72 + fibre * 0.28 + (readNoise(u, v, 2) - 0.5) * 0.1;
    const cover = this.cover.value;
    const edge = 1.02 - cover * 1.12;
    const shape = (ease(edge, edge + 0.52, body) * (1 - 0.95 * this.storm.value) + 0.95 * this.storm.value) * (fibre * 0.9 + 0.42 + (0.58 - fibre * 0.9) * cover);
    const rim = ease(0, 0.16, dir.y);
    return Math.min(1, Math.max(0, shape)) * (rim + (1 - rim) * this.storm.value);
  }

  /** Haze colour along a view: warm toward a low sun, cool away from it. */
  fogColor(bearing: Node<'vec2'>): V3 {
    const f = dot(bearing, this.sunBearing).mul(0.5).add(0.5);
    return mix(this.fogAway, this.fogToward, f.mul(f)) as unknown as V3;
  }
}

/** The whole sky apart from stars and moon, in one draw: scattered light, sun and high cloud. */
export class SkyDome {
  readonly state = new SkyState();
  readonly mesh: THREE.Mesh;
  /** A copy without the sun's disc, for lighting the land. */
  readonly envMesh: THREE.Mesh;
  /** Mean haze colour round the horizon. */
  readonly haze = new THREE.Color();
  private readonly air = new Scattering();
  private readonly skyTable = table(this.air.sky);
  private readonly hazeTable = table(this.air.haze);
  private readonly rgb: Rgb = [0, 0, 0];
  private readonly grey = new THREE.Color();

  constructor(radius: number) {
    this.mesh = this.build(radius, true);
    this.mesh.name = 'sky-dome';
    this.mesh.renderOrder = 1000;
    this.envMesh = this.build(50, false);
  }

  private build(radius: number, visible: boolean): THREE.Mesh {
    const s = this.state;
    const material = new THREE.MeshBasicNodeMaterial();
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.vertexNode = Fn(() => {
      const clip = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1));
      return vec4(clip.xy, clip.w, clip.w);
    })();
    material.colorNode = Fn(() => {
      const dir = normalize(positionLocal).toVar();
      const up = max(dir.y, 0).toVar();
      const bearing = dir.xz.div(max(dir.xz.length(), 1e-4)).toVar();
      const cosAz = dot(bearing, s.sunBearing);
      const color = vec3(0).toVar();
      const toSun = max(dot(dir, s.sunDir), 0).toVar();
      const near4 = toSun.mul(toSun).mul(toSun).mul(toSun).toVar();
      If(s.sunlit.greaterThan(0), () => {
        const coord = vec3(s.sunRow, sqrt(up).mul((VIEW_N - 1) / VIEW_N).add(0.5 / VIEW_N), cosAz.mul(0.5).add(0.5).mul((AZ_N - 1) / AZ_N).add(0.5 / AZ_N)).toVar();
        // Haze throws light forward: a broad glow (Henyey-Greenstein, g = 0.78) and a tight bright ring about the sun.
        const spread = float(1.6084).sub(toSun.mul(1.56));
        const glow = float(0.03116).div(spread.mul(sqrt(spread))).add(pow(near4, 15).mul(0.35)).add(pow(near4, 225).mul(2.2));
        color.assign(texture3D(this.skyTable, coord).rgb.add(texture3D(this.hazeTable, coord).rgb.mul(glow)));
        if (visible) color.addAssign(s.sunDisc.mul(smoothstep(SUN_COS, SUN_COS + 0.000006, toSun).add(pow(near4, 3000).mul(0.05))));
      });

      // Night: airglow and scattered starlight, a little brighter low down.
      const low = exp(up.mul(-3.2));
      const night = mix(vec3(0.0036, 0.0062, 0.0142), vec3(0.0092, 0.0142, 0.0238), low);
      color.addAssign(night.mul(s.dark).add(vec3(0.013, 0.027, 0.056).mul(low.mul(0.6).add(0.4)).mul(s.moonGlow)));

      const haze = s.fogColor(bearing);
      const cover = float(0).toVar();
      If(dir.y.greaterThan(0), () => {
        cover.assign(s.cloud(dir));
        const nearSun = pow(near4, 6).mul(0.8).add(near4.mul(0.35));
        const lit = mix(s.cloudAway, s.cloudToward, cosAz.mul(0.5).add(0.5).mul(float(1).sub(up.mul(0.6)))).mul(nearSun.add(1));
        // Thick cloud shades itself; thin cloud glows.
        const cloud = lit.mul(mix(float(1), float(0.42), cover.mul(cover))).add(s.cloudShade);
        const through = exp(up.mul(-9)).mul(0.55).mul(float(1).sub(s.storm)).toVar();
        const behind = min(color, vec3(1.5));
        color.assign(mix(color, mix(cloud, behind, through), cover));
      });
      // The far country dissolves into the same haze that the sky ends in.
      color.assign(mix(color, haze, float(1).sub(smoothstep(-0.005, 0.045, dir.y)).mul(mix(float(0.55), float(1), smoothstep(0.004, -0.004, dir.y)))));
      const grain = interleavedGradientNoise(screenCoordinate.xy).sub(0.5);
      return vec4(max(color.mul(grain.mul(0.03).add(1)).add(grain.mul(0.0006)), vec3(0)), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), material);
    mesh.frustumCulled = false;
    return mesh;
  }

  update({ sky, cover, storm, time }: SkyConditions): void {
    const s = this.state;
    const altitude = sky.sunAltitude;
    const d = sky.sun.dir;
    s.sunDir.value.set(d.x, d.y, d.z);
    const flat = Math.hypot(d.x, d.z) || 1;
    s.sunBearing.value.set(d.x / flat, d.z / flat);
    s.sunRow.value = (sunCoord(altitude) * (SUN_N - 1) + 0.5) / SUN_N;
    s.sunlit.value = altitude > -18.9 ? 1 : 0;
    s.cover.value = Math.min(1, cover + storm);
    s.storm.value = storm;
    s.drift.value.set((time * 0.00055) % 1000, (time * 0.0002) % 1000);
    s.dark.value = ease(-4, -14, altitude);
    s.moonGlow.value = Math.sqrt(sky.moonlight) * s.dark.value;

    const c = this.rgb;
    this.air.sunlight(altitude, 0.35, c);
    s.sunDisc.value.fromArray(c).multiplyScalar(7);
    // Cloud toward the sunset still sees the sun a while after cloud overhead has lost it.
    this.air.sunlight(altitude + 1.3, CLOUD_KM, c);
    s.cloudToward.value.fromArray(c).multiplyScalar(0.085);
    this.air.sunlight(altitude - 0.6, CLOUD_KM, c);
    s.cloudAway.value.fromArray(c).multiplyScalar(0.075);
    this.air.sample(altitude, 0.55, -0.4, c);
    s.cloudShade.value.fromArray(c).multiplyScalar(0.9);
    const night = s.dark.value;
    s.cloudShade.value.r += 0.0016 * night + 0.02 * s.moonGlow.value;
    s.cloudShade.value.g += 0.0021 * night + 0.028 * s.moonGlow.value;
    s.cloudShade.value.b += 0.0032 * night + 0.043 * s.moonGlow.value;

    this.haziness(altitude, 1, s.fogToward.value);
    this.haziness(altitude, -0.75, s.fogAway.value);
    if (storm > 0) {
      const grey = 0.012 + 0.16 * ease(-8, 8, altitude);
      this.grey.setRGB(grey * 0.92, grey, grey * 1.06);
      s.fogToward.value.lerp(this.grey, storm * 0.85);
      s.fogAway.value.lerp(this.grey, storm * 0.85);
      s.cloudShade.value.lerp(this.grey, storm * 0.85);
      s.cloudToward.value.multiplyScalar(1 - storm * 0.85);
      s.cloudAway.value.multiplyScalar(1 - storm * 0.85);
    }
    this.haze.copy(s.fogAway.value).lerp(s.fogToward.value, 0.35);
  }

  private haziness(altitude: number, cosAz: number, out: THREE.Color): void {
    const c = this.rgb;
    const night = this.state.dark.value;
    const moon = this.state.moonGlow.value;
    this.air.sample(altitude, 0.05, cosAz, c);
    let r = c[0];
    let g = c[1];
    let b = c[2];
    this.air.sample(altitude, 0.3, cosAz, c);
    r = r * 0.5 + c[0] * 0.5;
    g = g * 0.5 + c[1] * 0.5;
    b = b * 0.5 + c[2] * 0.5;
    // Haze over the hills is dimmer and greyer than open sky; once the sun has gone they stand dark against it.
    const grey = r * 0.3 + g * 0.5 + b * 0.2;
    const k = 0.2 + 0.36 * ease(-5, 9, altitude);
    out.setRGB((r * 0.7 + grey * 0.3) * k + 0.0058 * night + 0.0085 * moon, (g * 0.7 + grey * 0.3) * k + 0.0092 * night + 0.0175 * moon, (b * 0.7 + grey * 0.3) * k + 0.016 * night + 0.036 * moon);
  }

  dispose(): void {
    for (const m of [this.mesh, this.envMesh]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.skyTable.dispose();
    this.hazeTable.dispose();
  }
}
