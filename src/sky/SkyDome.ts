import * as THREE from 'three/webgpu';
import { Fn, If, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, interleavedGradientNoise, max, min, mix, normalize, positionLocal, pow, screenCoordinate, smoothstep, sqrt, texture, texture3D, uniform, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { AZ_N, SUN_N, Scattering, VIEW_N, sunCoord, type Rgb } from './Scattering';
import type { Ephemeris, Vec3 } from './Astronomy';
import { highClouds, lowClouds, readMap } from './CloudTextures';
import type { SkyLook } from './SkyWeather';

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

/** Tiling noise painted once, for the northern lights: red = soft masses, green = fibres drawn out along x, blue = fine mottling. */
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
  look: SkyLook;
  /** Seconds since the last update, for drifting cloud. */
  dt: number;
  /** Optical thickness of the fog overhead; 0 in clear air. */
  fogAbove: number;
  /** Lightning, 0 - 1, and the unit bearing it comes from. */
  flash: number;
  flashX: number;
  flashZ: number;
}

/** Texture scales of low and high cloud over the plane of the sky. */
const LOW = 0.16;
const HIGH = 0.19;
/** Share of the light each kind of high cloud stops where it is thickest. */
const [CIRRUS, VEIL, RIPPLE, SHEET] = [0.6, 0.34, 0.74, 0.97];
const COS_22 = Math.cos((22 * Math.PI) / 180);
/** Texture drift of low cloud for each metre a second of wind. */
const LOW_PACE = 0.0001;

/** Uniforms shared by the dome, the fog and the stars, so they all agree about cloud and dusk. */
export class SkyState {
  readonly sunDir = uniform(new THREE.Vector3(0, 1, 0));
  /** Unit bearing of the sun along the ground. */
  readonly sunBearing = uniform(new THREE.Vector2(1, 0));
  readonly sunRow = uniform(1);
  /** 1 while any sunlight reaches the air, 0 in full night. */
  readonly sunlit = uniform(1);
  /** Share of the sky filled by heaped cloud. */
  readonly cover = uniform(0.3);
  /** How far a sheet of rain cloud has closed the sky. */
  readonly storm = uniform(0);
  /** Mares' tails, thin veil, mackerel ripples, grey sheet. */
  readonly high = uniform(new THREE.Vector4(0, 0, 0, 0));
  readonly drift = uniform(new THREE.Vector2());
  readonly driftHigh = uniform(new THREE.Vector2());
  /** Share of direct sun that gets down to the low clouds. */
  readonly openSky = uniform(1);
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
  /** Colours of a high grey sheet, of rain cloud, and of fog one stands in. */
  readonly sheetColor = uniform(new THREE.Color());
  readonly rainCloud = uniform(new THREE.Color());
  readonly fogWhite = uniform(new THREE.Color());
  readonly fogAbove = uniform(0);
  /** The ring that ice throws round the sun or moon: where, and how bright. */
  readonly haloDir = uniform(new THREE.Vector3(0, 1, 0));
  readonly haloColor = uniform(new THREE.Color(0, 0, 0));
  readonly haloOn = uniform(0);
  readonly dogEast = uniform(new THREE.Vector3(0, 1, 0));
  readonly dogWest = uniform(new THREE.Vector3(0, 1, 0));
  /** Rainbow opposite the sun. */
  readonly bow = uniform(0);
  readonly flash = uniform(0);
  readonly flashBearing = uniform(new THREE.Vector2(1, 0));

  /** What is painted on the sky in a direction: low cloud and high cloud. Each is read only when there is any. */
  private paint(dir: V3, level?: Float): { low: Node<'vec4'>; high: Node<'vec4'>; heap: Float } {
    const p = dir.xz.div(max(dir.y, 0).add(0.11)).toVar();
    const read = (map: THREE.Texture, uv: Node<'vec2'>) => {
      const t = texture(map, uv);
      return level ? t.level(level) : t;
    };
    const low = vec4(0, 0.5, 0.5, 0.5).toVar();
    const high = vec4(0).toVar();
    If(this.cover.add(this.storm).greaterThan(0.004), () => {
      low.assign(read(lowClouds(), p.mul(LOW).add(this.drift)));
    });
    If(dot(this.high, vec4(1)).greaterThan(0.004), () => {
      high.assign(read(highClouds(), p.mul(HIGH).add(this.driftHigh)));
    });
    const edge = float(1).sub(this.cover.mul(1.12));
    // Thin out toward the horizon, where we look along the layer into haze.
    const heap = smoothstep(edge, edge.add(0.15), low.r).mul(smoothstep(0, 0.05, this.cover)).mul(smoothstep(0.0, 0.14, dir.y));
    return { low: low as unknown as Node<'vec4'>, high: high as unknown as Node<'vec4'>, heap: heap as unknown as Float };
  }

  private highCover(high: Node<'vec4'>): { hair: Float; veil: Float; ripple: Float; sheet: Float } {
    return {
      hair: high.r.mul(this.high.x).mul(CIRRUS) as unknown as Float,
      veil: high.b.mul(0.7).add(0.45).mul(this.high.y).mul(VEIL) as unknown as Float,
      ripple: high.g.mul(this.high.z).mul(RIPPLE) as unknown as Float,
      sheet: clamp(this.high.w.mul(1.35).sub(high.b.mul(0.35).mul(float(1).sub(this.high.w))), 0, 1).mul(SHEET) as unknown as Float,
    };
  }

  /** Share of light that fog lets down from a height. */
  unfogged(up: Float): Float {
    return exp(this.fogAbove.negate().div(max(up, 0.035))) as unknown as Float;
  }

  /** How much of what lies beyond the clouds is hidden toward a direction, 0 – 1. In vertex shaders pass a mip level. */
  cloud(dir: V3, level?: Float): Float {
    const { high, heap } = this.paint(dir, level);
    const h = this.highCover(high);
    const open = (v: Float) => float(1).sub(v);
    const through = open(h.hair).mul(open(h.veil)).mul(open(h.ripple)).mul(open(h.sheet)).mul(open(heap)).mul(open(this.storm as unknown as Float));
    return float(1).sub(through.mul(this.unfogged(dir.y as unknown as Float))) as unknown as Float;
  }

  /** The same answer for the game's own use. */
  cloudAt(dir: Vec3): number {
    const k = 1 / (Math.max(dir.y, 0) + 0.11);
    const x = dir.x * k;
    const y = dir.z * k;
    const cover = this.cover.value;
    const { x: cirrus, y: veil, z: ripple, w: sheet } = this.high.value;
    let open = 1 - this.storm.value;
    if (cover > 0.004) {
      const edge = 1 - cover * 1.12;
      open *= 1 - ease(edge, edge + 0.15, readMap(lowClouds(), x * LOW + this.drift.value.x, y * LOW + this.drift.value.y, 0)) * ease(0, 0.05, cover) * ease(0, 0.14, dir.y);
    }
    if (cirrus + veil + ripple + sheet > 0.004) {
      const u = x * HIGH + this.driftHigh.value.x;
      const v = y * HIGH + this.driftHigh.value.y;
      const soft = readMap(highClouds(), u, v, 2);
      open *= 1 - readMap(highClouds(), u, v, 0) * cirrus * CIRRUS;
      open *= 1 - (soft * 0.7 + 0.45) * veil * VEIL;
      open *= 1 - readMap(highClouds(), u, v, 1) * ripple * RIPPLE;
      open *= 1 - Math.min(1, Math.max(0, sheet * 1.35 - soft * 0.35 * (1 - sheet))) * SHEET;
    }
    return 1 - open * Math.exp(-this.fogAbove.value / Math.max(dir.y, 0.035));
  }

  /** Lays the clouds over the colour of the open sky. Kinds of cloud that are not about cost nothing. */
  layClouds(color: V3 & { assign(v: unknown): void; addAssign(v: unknown): void }, dir: V3, cosAz: Float, near4: Float): void {
    const up = max(dir.y, 0);
    const { low, high, heap } = this.paint(dir);
    const near8 = near4.mul(near4).toVar();
    const near24 = near8.mul(near8).mul(near8).toVar();
    const nearSun = near24.mul(0.8).add(near4.mul(0.35)).add(1);
    const sun = mix(this.cloudAway, this.cloudToward, cosAz.mul(0.5).add(0.5).mul(float(1).sub(up.mul(0.6)))).mul(nearSun).toVar() as unknown as V3;
    const air = exp(up.mul(-9)).mul(0.55).toVar() as unknown as Float;
    If(dot(this.high, vec4(1)).greaterThan(0.004), () => {
      const h = this.highCover(high);
      // Ice cloud is thin and glows; ripples have a little body of their own.
      const ice = sun.mul(float(1.07).sub(high.g.mul(this.high.z).mul(0.3))).add(this.cloudShade);
      color.assign(mix(color, ice, max(max(h.hair, h.veil), h.ripple).mul(float(1).sub(air))));
      If(this.haloOn.greaterThan(0.004), () => {
        const c = dot(dir, this.haloDir);
        // A sharp inner edge, reddish, fading outward through white.
        const edge = smoothstep(COS_22 - 0.032, COS_22 - 0.0006, c).toVar();
        const ring = smoothstep(COS_22 + 0.0026, COS_22 - 0.0008, c).mul(edge.mul(edge).mul(edge).mul(edge));
        const red = smoothstep(COS_22 - 0.004, COS_22 + 0.0014, c);
        const near = smoothstep(0.9988, 1, max(dot(dir, this.dogEast), dot(dir, this.dogWest)));
        const dogs = near.mul(near).mul(near).mul(1.3);
        const glow = this.haloColor.mul(ring.add(dogs)).mul(mix(vec3(0.94, 1, 1.08), vec3(1.2, 0.9, 0.68), red));
        color.addAssign(glow.mul(high.b.mul(0.8).add(0.6)));
      });
      If(this.high.w.greaterThan(0.004), () => {
        // Through a grey sheet the sun is a bright place, then only a paler one.
        const ghost = near24.mul(near24).mul(near24).mul(near8).mul(near8).mul(1.6).add(near8.mul(near8).mul(near4).mul(0.45)).mul(float(1).sub(this.high.w.mul(0.72))).mul(this.sunlit);
        color.assign(mix(color, (this.sheetColor as unknown as V3).mul(high.b.mul(0.34).add(0.83)).add(sun.mul(ghost)), h.sheet));
      });
    });
    If(this.cover.greaterThan(0.004), () => {
      const depth = smoothstep(0, 0.62, low.r.sub(float(1).sub(this.cover.mul(1.12)))).toVar();
      // Heaps from below: grey flat bases, bright where the sun gets into their edges.
      const flank = dot(low.yz.mul(2).sub(1), this.sunBearing).mul(float(1.05).sub(this.sunDir.y)).mul(0.75);
      const body = sun.mul(float(1.16).sub(depth.mul(0.95)).add(flank).max(0.06)).mul(this.openSky).add(this.cloudShade.mul(float(1.1).sub(depth.mul(0.55))));
      color.assign(mix(color, mix(body, min(color, vec3(1.5)), air), heap));
    });
    If(this.storm.greaterThan(0.004), () => {
      color.assign(mix(color, (this.rainCloud as unknown as V3).mul(low.a.mul(0.62).add(0.69)).mul(up.mul(-0.12).add(1.06)), this.storm));
    });
    If(this.bow.greaterThan(0.004), () => {
      // Red outside at 42 degrees from the point opposite the sun, violet inside; the second bow the other way about.
      const c = dot(dir, this.sunDir).negate();
      const t = c.sub(0.7365).div(0.0235).toVar();
      const w = c.sub(0.6205).div(-0.041).toVar();
      const hues = (k: Float) => vec3(smoothstep(0, 0.2, k).mul(smoothstep(0.58, 0.3, k)), smoothstep(0.18, 0.44, k).mul(smoothstep(0.84, 0.52, k)), smoothstep(0.46, 0.7, k).mul(smoothstep(1.05, 0.8, k)));
      const inside = smoothstep(0.9, 1.2, t).mul(smoothstep(9, 1, t)).mul(0.07);
      color.addAssign(hues(t as unknown as Float).add(inside).add(hues(w as unknown as Float).mul(0.32)).mul(this.bow).mul((this.cloudToward as unknown as V3).add(this.cloudShade)).mul(0.62));
    });
    If(this.flash.greaterThan(0.004), () => {
      const lamp = pow(max(dot(dir.xz, this.flashBearing), 0), 5).mul(1.4).add(0.18);
      color.addAssign(vec3(0.72, 0.8, 1).mul(this.flash).mul(lamp).mul(max(this.storm, heap)).mul(low.a.add(0.4)));
    });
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
  private readonly rose = new THREE.Color();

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
      // Behind a closed sheet of rain cloud there is no need to work out the blue.
      If(s.sunlit.greaterThan(0).and(s.storm.lessThan(0.995).or(dir.y.lessThan(0.05))), () => {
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
      If(dir.y.greaterThan(0), () => {
        s.layClouds(color as never, dir as never, cosAz as never, near4 as never);
      });
      // The far country dissolves into the same haze that the sky ends in.
      color.assign(mix(color, haze, float(1).sub(smoothstep(-0.005, 0.045, dir.y)).mul(mix(float(0.55), float(1), smoothstep(0.004, -0.004, dir.y)))));
      If(s.fogAbove.greaterThan(0.002), () => {
        color.assign(mix((s.fogWhite as unknown as V3).mul(near4.mul(0.3).add(1)), color, s.unfogged(dir.y as never)));
      });
      const grain = interleavedGradientNoise(screenCoordinate.xy).sub(0.5);
      return vec4(max(color.mul(grain.mul(0.03).add(1)).add(grain.mul(0.0006)), vec3(0)), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), material);
    mesh.frustumCulled = false;
    return mesh;
  }

  update({ sky, look, dt, fogAbove, flash, flashX, flashZ }: SkyConditions): void {
    const s = this.state;
    const { clouds, gloom } = look;
    const altitude = sky.sunAltitude;
    const d = sky.sun.dir;
    s.sunDir.value.set(d.x, d.y, d.z);
    const flat = Math.hypot(d.x, d.z) || 1;
    s.sunBearing.value.set(d.x / flat, d.z / flat);
    s.sunRow.value = (sunCoord(altitude) * (SUN_N - 1) + 0.5) / SUN_N;
    s.sunlit.value = altitude > -18.9 ? 1 : 0;
    s.cover.value = clouds.cumulus;
    s.storm.value = clouds.nimbus;
    s.high.value.set(clouds.cirrus, clouds.veil, clouds.mackerel, clouds.alto);
    const closed = 1 - (1 - clouds.nimbus) * (1 - 0.88 * clouds.alto);
    s.openSky.value = 1 - 0.93 * closed;
    // Low cloud goes with the wind we feel, only faster; the ice cloud above it nearly always from the west.
    const pace = (look.windMs + 4) * LOW_PACE * dt;
    s.drift.value.set((s.drift.value.x - look.windX * pace) % 1, (s.drift.value.y - look.windZ * pace) % 1);
    s.driftHigh.value.set((s.driftHigh.value.x - 0.0005 * dt) % 1, (s.driftHigh.value.y - 0.00012 * dt) % 1);
    s.dark.value = ease(-4, -14, altitude);
    s.moonGlow.value = Math.sqrt(sky.moonlight) * s.dark.value * (1 - 0.8 * closed);
    s.fogAbove.value = fogAbove;
    s.flash.value = flash;
    s.flashBearing.value.set(flashX, flashZ);

    const c = this.rgb;
    this.air.sunlight(altitude, 0.35, c);
    s.sunDisc.value.fromArray(c).multiplyScalar(7);
    // Cloud toward the sunset still sees the sun a while after cloud overhead has lost it.
    this.air.sunlight(altitude + 1.3, CLOUD_KM, c);
    this.temper(c);
    s.cloudToward.value.fromArray(c).multiplyScalar(0.085);
    this.air.sunlight(altitude - 0.6, CLOUD_KM, c);
    this.temper(c);
    s.cloudAway.value.fromArray(c).multiplyScalar(0.075);
    this.air.sample(altitude, 0.55, -0.4, c);
    s.cloudShade.value.fromArray(c).multiplyScalar(0.9);
    const night = s.dark.value;
    s.cloudShade.value.r += 0.0016 * night + 0.02 * s.moonGlow.value;
    s.cloudShade.value.g += 0.0021 * night + 0.028 * s.moonGlow.value;
    s.cloudShade.value.b += 0.0032 * night + 0.043 * s.moonGlow.value;

    this.haziness(altitude, 1, s.fogToward.value);
    this.haziness(altitude, -0.75, s.fogAway.value);
    // Under cloud the light comes evenly from all sides, and the distance takes the colour of the cloud.
    const day = ease(-8, 9, altitude);
    const moonlit = 0.03 * s.moonGlow.value;
    const grey = (v: number, out: THREE.Color) => out.setRGB((0.0045 + v * day) * 0.95 + moonlit * 0.7, 0.0058 + v * day + moonlit * 0.9, (0.008 + v * day) * 1.05 + moonlit * 1.2);
    grey(0.5 - 0.2 * clouds.alto, s.sheetColor.value);
    grey(0.4 - 0.33 * gloom, s.rainCloud.value);
    {
      grey(0.5 - 0.2 * clouds.alto + (0.4 - 0.33 * gloom - 0.5 + 0.2 * clouds.alto) * clouds.nimbus, this.grey);
      s.fogToward.value.lerp(this.grey, closed ** 0.7);
      s.fogAway.value.lerp(this.grey, closed ** 0.7);
      s.cloudShade.value.lerp(this.grey, closed * 0.85);
    }
    // Fog is lit from within: white by day, faintly warm toward a low sun, grey by night.
    grey(0.74, s.fogWhite.value);
    s.fogWhite.value.lerp(this.grey, closed);
    s.fogWhite.value.lerp(this.rose.copy(s.fogToward.value).multiplyScalar(1.45), 0.45 * (1 - closed) * (1 - ease(6, 24, altitude)));

    const byNight = altitude < -5;
    const lamp = byNight ? sky.moon.dir : d;
    const up = byNight ? sky.moonAltitude : altitude;
    s.haloDir.value.set(lamp.x, lamp.y, lamp.z);
    const ice = clouds.veil * Math.max(0, 1 - 1.25 * clouds.alto) * (1 - clouds.nimbus) * ease(-1, 4, up);
    s.haloOn.value = ice;
    if (byNight) s.haloColor.value.setRGB(0.05, 0.056, 0.068).multiplyScalar(ice * Math.sqrt(sky.moonlight) * 0.95);
    else s.haloColor.value.copy(s.cloudToward.value).multiplyScalar(ice * 0.24);
    // Mock suns stand level with the sun, a little outside the ring when it is high, and not at all when it is higher still.
    const sinUp = Math.sin((up * Math.PI) / 180);
    const cosUp2 = 1 - sinUp * sinUp;
    const turn = Math.acos(Math.min(1, Math.max(-1, (Math.cos((22.6 * Math.PI) / 180) - sinUp * sinUp) / Math.max(1e-3, cosUp2))));
    const dogs = !byNight && up < 42 && up > 0;
    for (const [side, dog] of [[1, s.dogEast.value], [-1, s.dogWest.value]] as const) {
      if (!dogs) dog.set(0, -1, 0);
      else dog.set(lamp.x * Math.cos(turn) - side * lamp.z * Math.sin(turn), lamp.y, side * lamp.x * Math.sin(turn) + lamp.z * Math.cos(turn));
    }
    // A rainbow wants rain on one side and an open, low sun on the other.
    s.bow.value = ease(0.01, 0.12, look.rain) * ease(0.75, 0.35, clouds.nimbus) * ease(0.6, 0.2, clouds.alto) * ease(1, 5, altitude) * ease(42, 34, altitude);
    this.haze.copy(s.fogAway.value).lerp(s.fogToward.value, 0.35);
  }

  /** Sunset light on cloud is softened by all the paler light round it. */
  private temper(c: Rgb): void {
    const mean = c[0] * 0.45 + c[1] * 0.4 + c[2] * 0.15;
    for (let i = 0; i < 3; i++) c[i] += (mean - c[i]) * 0.3;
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
