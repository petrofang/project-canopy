/**
 * What only shows through glasses: the stars too faint for the eye, a few famous clusters and clouds, and the
 * moons of Jupiter. Nothing here is drawn, or even laid out, until the glasses are raised at a dark sky.
 *
 * The bright stars elsewhere come from a catalogue. There are over a hundred thousand of these, so they are
 * scattered at random to the true counts, thicker along the Milky Way; they are not particular stars. The
 * clusters and nebulae are where they really are (OpenNGC, J2000).
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, exp, float, max, mix, normalize, positionGeometry, pow, screenSize, select, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { equatorial, precess, realDays, type Ephemeris, type Vec3 } from './Astronomy';
import { jovianMoons } from './JovianMoons';

type V3 = Node<'vec3'>;
const RAD = Math.PI / 180;
const CAPACITY = 1600;
/** Laid out this far (degrees) round the aim, and laid out again once it has moved by the second figure. */
const REACH = 6.4;
const MOVED = 2;
/** The catalogue takes over at the bright end; the far end is what 42 mm shows from a dark valley. */
const BRIGHTEST = 5.3;
const FAINTEST = 9.3;
const CELL = 4;
/** Stars to the faint limit per square degree, averaged over the sky. */
const DENSITY = 3.6;

interface Cluster {
  name: string;
  ra: number;
  dec: number;
  /** Degrees. */
  radius: number;
  stars: number;
  from: number;
  to: number;
}
const CLUSTERS: readonly Cluster[] = [
  { name: 'NGC 869', ra: 34.744, dec: 57.1173, radius: 0.13, stars: 34, from: 6.6, to: 9.2 },
  { name: 'NGC 884', ra: 35.6338, dec: 57.1441, radius: 0.13, stars: 28, from: 7, to: 9.2 },
  { name: 'Beehive', ra: 130.0925, dec: 19.672, radius: 0.75, stars: 42, from: 6.3, to: 9 },
  { name: 'Pleiades', ra: 56.75, dec: 24.117, radius: 0.8, stars: 46, from: 5.6, to: 9 },
  { name: 'M35', ra: 92.2711, dec: 24.3386, radius: 0.2, stars: 24, from: 8, to: 9.6 },
];
/** Glows: half-length and half-width (degrees), position angle of the long axis east of north, brightness. */
const CLOUDS = [
  { name: 'Andromeda Galaxy', ra: 10.6848, dec: 41.2691, long: 0.95, wide: 0.27, angle: 35, glow: 0.05, tint: [1, 0.95, 0.86] },
  { name: 'Orion Nebula', ra: 83.8187, dec: -5.3897, long: 0.36, wide: 0.28, angle: 20, glow: 0.13, tint: [0.78, 1, 0.94] },
  { name: 'Lagoon Nebula', ra: 270.922, dec: -24.3802, long: 0.38, wide: 0.2, angle: 90, glow: 0.05, tint: [1, 0.93, 0.93] },
  { name: 'Hercules Cluster', ra: 250.4235, dec: 36.4613, long: 0.13, wide: 0.13, angle: 0, glow: 0.08, tint: [1, 0.97, 0.88] },
] as const;

/** What the night sky lends: its rotation, and how much of a direction's light comes through. */
export interface SkyShare {
  toWorld: Node<'mat3'>;
  /** Faintest magnitude the bare eye could reach now, less the wash of moonlight. */
  limit: Node<'float'>;
  /** Magnitudes gained through the glasses. */
  extra: Node<'float'>;
  clear(dir: V3): Node<'float'>;
}

const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Pole and centre of the Milky Way on the star map. */
const POLE = { x: -0.867666149, y: -0.1980763734, z: 0.4559837762 };
const CENTRE = { x: -0.0548755604, y: -0.8734370902, z: -0.4838350155 };
const SIDE = { x: 0.4941094279, y: -0.44482963, z: 0.7469822445 };

export class DeepSky {
  readonly mesh: THREE.Mesh;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly shape: THREE.InstancedBufferAttribute;
  private readonly laidAt: Vec3 = { x: 0, y: 0, z: 0 };
  private count = 0;
  private moonsFrom = 0;
  private moonsAt = NaN;
  private readonly v: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(sky: SkyShare) {
    const attr = (size: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.place = attr(4);
    this.tint = attr(4);
    this.shape = attr(2);
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('place', this.place);
    g.setAttribute('tint', this.tint);
    g.setAttribute('shape', this.shape);
    // One unseen star, so that the shader is built with the rest.
    this.place.setXYZW(0, 0, 0, 1, 30);
    g.instanceCount = 1;
    this.mesh = new THREE.Mesh(g, this.material(sky));
    this.mesh.name = 'deep-sky';
    this.mesh.frustumCulled = false;
  }

  private material(sky: SkyShare): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial();
    m.transparent = true;
    m.blending = THREE.AdditiveBlending;
    m.depthWrite = false;
    m.fog = false;
    m.side = THREE.DoubleSide;
    // Direction and magnitude; colour and brightness; half-length and half-width of a glow (zero for a star).
    const place = attribute<'vec4'>('place', 'vec4');
    const tint = attribute<'vec4'>('tint', 'vec4');
    const shape = attribute<'vec2'>('shape', 'vec2');
    const light = varying(vec3(0), 'vDeep');
    const cloudy = varying(float(0), 'vCloudy');
    m.vertexNode = Fn(() => {
      const dir = normalize(sky.toWorld.mul(place.xyz)).toVar();
      const pole = sky.toWorld.mul(vec3(0, 0, 1)).toVar();
      const east = normalize(cross(pole, dir)).toVar();
      const north = cross(dir, east);
      const isCloud = step(1e-6, shape.x).toVar();
      cloudy.assign(isCloud);
      const air = float(1).div(max(dir.y, 0.03));
      const magnitude = place.w.add(min1(air).mul(0.21));
      const seen = smoothstep(0, 1.8, sky.limit.add(sky.extra).sub(magnitude)).mul(step(0, dir.y)).toVar();
      const star = pow(10, magnitude.sub(5.5).mul(-0.24)).mul(1.5);
      light.assign(tint.xyz.mul(mix(clamp(star, 0.03, 3.4).mul(seen), tint.w.mul(smoothstep(8, 13, sky.limit.add(sky.extra).add(4))), isCloud)).mul(sky.clear(dir as unknown as V3)));
      // Width of one pixel, as an angle.
      const pixel = float(2).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(screenSize.y));
      const point = pixel.mul(mix(float(2), float(1.35), smoothstep(5.5, 9, magnitude)));
      const size = mix(vec2(point), shape, isCloud);
      const at = dir.add(east.mul(positionGeometry.x.mul(size.x))).add(north.mul(positionGeometry.y.mul(size.y)));
      const clip = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(at, 0)).xyz, 1)).toVar();
      const hidden = seen.mul(float(1).sub(isCloud)).add(isCloud).lessThan(0.003).or(clip.w.lessThan(0));
      return vec4(select(hidden, vec2(2, 2), clip.xy), select(hidden, float(1), clip.w), select(hidden, float(1), clip.w));
    })();
    m.colorNode = Fn(() => {
      const p = positionGeometry.xy;
      // A glow is laid out square to north, then turned to its own angle by its shape.
      const r = p.length();
      const star = exp(r.mul(r).mul(-3.6));
      const cloud = exp(r.mul(-4.2)).mul(1.25).add(exp(r.mul(r).mul(-3)).mul(0.35));
      return vec4(light.mul(mix(star, cloud, cloudy)).mul(smoothstep(1, 0.75, r)), 1);
    })();
    return m;
  }

  /**
   * @param gaze direction of view on the star map, or null with the glasses down
   */
  update(gaze: Vec3 | null, sky: Ephemeris): void {
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    if (!gaze) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    const moved = gaze.x * this.laidAt.x + gaze.y * this.laidAt.y + gaze.z * this.laidAt.z < Math.cos(MOVED * RAD);
    if (moved || !this.count) this.lay(gaze);
    // Jupiter's moons go round by the clock of the night, not by the hurrying calendar.
    const day = realDays(Math.floor(sky.moment)) + (sky.moment % 1);
    if (moved || !(Math.abs(day - this.moonsAt) < 0.004)) {
      this.moons(sky, day);
      for (const a of [this.place, this.tint, this.shape]) a.needsUpdate = true;
    }
    g.instanceCount = this.count;
  }

  private put(v: Vec3, magnitude: number, tint: readonly number[], brightness = 1, long = 0, wide = 0): void {
    if (this.count >= CAPACITY) return;
    const i = this.count++;
    this.place.setXYZW(i, v.x, v.y, v.z, magnitude);
    this.tint.setXYZW(i, tint[0], tint[1], tint[2], brightness);
    this.shape.setXY(i, long * RAD, wide * RAD);
  }

  private lay(gaze: Vec3): void {
    Object.assign(this.laidAt, gaze);
    this.count = 0;
    const near = Math.cos(REACH * RAD);
    const { v } = this;
    const inReach = () => v.x * gaze.x + v.y * gaze.y + v.z * gaze.z > near;
    const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
    const b0 = Math.asin(Math.max(-1, Math.min(1, dot(gaze, POLE)))) / RAD;
    const l0 = Math.atan2(dot(gaze, SIDE), dot(gaze, CENTRE)) / RAD;
    for (let row = Math.floor((b0 - REACH + 90) / CELL); row <= Math.floor((b0 + REACH + 90) / CELL); row++) {
      if (row < 0 || row >= 180 / CELL) continue;
      const mid = (row + 0.5) * CELL - 90;
      const columns = Math.max(3, Math.round((360 * Math.cos(mid * RAD)) / CELL));
      const width = 360 / columns;
      const spread = Math.min(180, REACH / Math.max(0.03, Math.cos(Math.min(89, Math.abs(mid) + CELL / 2) * RAD)));
      for (let c = Math.floor((l0 - spread) / width); c <= Math.floor((l0 + spread) / width); c++) {
        const column = ((c % columns) + columns) % columns;
        const l = (column + 0.5) * width;
        const inner = 0.75 + 0.45 * Math.cos(l * RAD);
        // Four or five times as many along the Milky Way as at its poles.
        const crowd = 0.45 + 2.1 * inner * Math.exp(-Math.abs(mid) / 11);
        const n = Math.round(DENSITY * CELL * CELL * crowd * (0.85 + 0.3 * hash(row * 97 + column)));
        for (let k = 0; k < n; k++) {
          const seed = row * 7919 + column * 613 + k * 3.17;
          const lat = (row + hash(seed)) * CELL - 90;
          const lon = (column + hash(seed + 0.7)) * width;
          const cb = Math.cos(lat * RAD);
          const [x, y, z] = [cb * Math.cos(lon * RAD), cb * Math.sin(lon * RAD), Math.sin(lat * RAD)];
          v.x = CENTRE.x * x + SIDE.x * y + POLE.x * z;
          v.y = CENTRE.y * x + SIDE.y * y + POLE.y * z;
          v.z = CENTRE.z * x + SIDE.z * y + POLE.z * z;
          if (!inReach()) continue;
          // Each magnitude fainter holds nearly three times as many.
          const magnitude = FAINTEST + Math.log10(hash(seed + 1.9) * (1 - 10 ** (-0.46 * (FAINTEST - BRIGHTEST))) + 10 ** (-0.46 * (FAINTEST - BRIGHTEST))) / 0.46;
          const warm = hash(seed + 2.3);
          this.put(v, magnitude, [0.82 + 0.18 * warm, 0.9, 1 - 0.24 * warm]);
        }
      }
    }
    for (const c of CLUSTERS) {
      precess(equatorial(c.ra, c.dec), v);
      if (v.x * gaze.x + v.y * gaze.y + v.z * gaze.z < near) continue;
      for (let k = 0; k < c.stars; k++) {
        const seed = c.ra * 13 + k * 5.3;
        const r = c.radius * hash(seed) ** 0.8;
        const a = hash(seed + 1.1) * Math.PI * 2;
        precess(equatorial(c.ra + (Math.cos(a) * r) / Math.cos(c.dec * RAD), c.dec + Math.sin(a) * r), v);
        this.put(v, c.from + (c.to - c.from) * Math.sqrt(hash(seed + 2.2)), [0.88, 0.94, 1]);
      }
    }
    for (const c of CLOUDS) {
      precess(equatorial(c.ra, c.dec), v);
      if (v.x * gaze.x + v.y * gaze.y + v.z * gaze.z < near) continue;
      // A string of round glows along the long axis makes an oval lying at any angle.
      const beads = Math.max(1, Math.round((c.long / c.wide) * 2 - 1));
      for (let k = 0; k < beads; k++) {
        const at = beads === 1 ? 0 : ((k / (beads - 1)) * 2 - 1) * (c.long - c.wide);
        precess(equatorial(c.ra + (at * Math.sin(c.angle * RAD)) / Math.cos(c.dec * RAD), c.dec + at * Math.cos(c.angle * RAD)), v);
        const fall = Math.exp(-3 * (at / c.long) ** 2);
        this.put(v, 5, c.tint, (c.glow / Math.sqrt(beads)) * fall, c.wide * 1.5, c.wide * 1.5);
      }
    }
    this.moonsFrom = this.count;
    this.moonsAt = NaN;
  }

  private moons(sky: Ephemeris, day: number): void {
    this.moonsAt = day;
    this.count = this.moonsFrom;
    const jupiter = sky.planets.find((p) => p.id === 'Jupiter');
    if (!jupiter) return;
    const { map } = jupiter;
    // West along the ecliptic, which Jupiter's equator keeps to within a few degrees.
    const tilt = 23.44 * RAD;
    const pole = { x: 0, y: -Math.sin(tilt), z: Math.cos(tilt) };
    const west = { x: map.y * pole.z - map.z * pole.y, y: map.z * pole.x - map.x * pole.z, z: map.x * pole.y - map.y * pole.x };
    const length = Math.hypot(west.x, west.y, west.z) || 1;
    const { v } = this;
    for (const m of jovianMoons(day)) {
      if (m.hidden) continue;
      const k = ((m.west / 3600) * RAD) / length;
      v.x = map.x + west.x * k;
      v.y = map.y + west.y * k;
      v.z = map.z + west.z * k;
      this.put(v, m.magnitude, [1, 0.97, 0.9]);
    }
  }
}

const min1 = (air: Node<'float'>) => clamp(air.sub(1), 0, 20);
