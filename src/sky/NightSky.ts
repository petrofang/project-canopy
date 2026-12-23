import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dot, exp, float, fwidth, max, min, mix, normalize, positionGeometry, pow, screenSize, select, sin, smoothstep, sqrt, step, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import figureData from '../data/constellations.json';
import catalogue from '../data/stars.json';
import { Ephemeris, METEOR_SHOWERS, airmass, altitudeOf, equatorial, horizontal, precess, rotate, showerActivity, starMap, unrotate, type MeteorShower, type PlanetId, type StarName, type Vec3 } from './Astronomy';
import { MILKY_WAY_LATITUDE, milkyWayTexture, moonTexture } from './NightTextures';
import { DeepSky } from './DeepSky';
import { SkyState, skyNoise } from './SkyDome';
import { auroraStrength } from './SkyWeather';

type Float = Node<'float'>;
type V3 = Node<'vec3'>;

const STARS = catalogue.stars as unknown as ReadonlyArray<readonly [hr: number, ra: number, dec: number, magnitude: number, bv: number]>;

export interface Constellation {
  id: string;
  name: string;
  meaning: string;
  /** When it stands highest in the evening. */
  season: string;
  find: string;
  fact: string;
  people: string;
  sources: string[];
  /** Pairs of indices into the star list. */
  lines: number[][];
}
export const CONSTELLATIONS: readonly Constellation[] = figureData;

const RAD = Math.PI / 180;
/** Magnitude of the faintest star seen on the darkest night. */
const FAINTEST = 5.4;
/**
 * Degrees from the moon's middle to its edge. The real one is 0.26, which on a screen is no wider than a bright star's
 * glow. People asked to draw the moon make it several times too large, and that is the size it needs to look right to
 * the bare eye. Glasses show more of the truth, though it still grows as they are raised.
 */
const MOON_BARE = 1.15;
const MOON_MAGNIFIED = 0.5;
/** Everyone sees the moon larger near the horizon, though a camera does not. This much larger, just as it rises. */
const MOON_ILLUSION = 0.35;
const HALO = 12;
/** The halo's own measure (degrees), whatever size the disc is drawn. */
const GLARE = 0.37;
/** Degrees from a figure's lines within which the eye is taken to rest on it. */
const NEAR_FIGURE = 7;
const MAGNETIC_NORTH = -14;
const METEOR_GONE = 1.6;
/** Magnitudes lost for each thickness of air looked through. */
const AIR_LOSS = 0.21;
const PLANET_COLOR: Record<string, [number, number, number]> = { Venus: [1, 0.97, 0.88], Mars: [1, 0.62, 0.36], Jupiter: [1, 0.94, 0.82], Saturn: [1, 0.87, 0.64] };
/** Rows: galactic x (toward the centre), y and z (north pole) in equatorial axes, J2000. */
const GALACTIC = [-0.0548755604, -0.8734370902, -0.4838350155, 0.4941094279, -0.44482963, 0.7469822445, -0.867666149, -0.1980763734, 0.4559837762];
const SIN_TILT = 0.39778;
const COS_TILT = 0.91748;

const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Colour of a star from its B-V index, softened toward white as the eye sees it. */
function starColor(bv: number): [number, number, number] {
  const t = Math.min(400, Math.max(10, 46 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))));
  const r = t <= 66 ? 1 : 1.2929 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 0.39 * Math.log(t) - 0.6318 : 1.1299 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 1 : 0.5432 * Math.log(t - 10) - 1.1963;
  const linear = [r, g, b].map((v) => Math.min(1, Math.max(0, v)) ** 2.2);
  const peak = Math.max(...linear);
  return linear.map((v) => 0.22 + 0.78 * (v / peak)) as [number, number, number];
}

const onScreen = (dir: V3) => cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(dir, 0)).xyz, 1));

function glowMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial();
  m.transparent = true;
  m.blending = THREE.AdditiveBlending;
  m.depthWrite = false;
  m.fog = false;
  m.side = THREE.DoubleSide;
  return m;
}

/** A quad from -1 to 1 each way, repeated with per-copy attributes. */
function instanced(count: number, attributes: Record<string, THREE.InstancedBufferAttribute>): THREE.InstancedBufferGeometry {
  const base = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  for (const [name, a] of Object.entries(attributes)) g.setAttribute(name, a);
  g.instanceCount = count;
  return g;
}

export interface NightConditions {
  yearDay: number;
  phase: number;
  cameraPos: THREE.Vector3;
  /** 0 full day – 1 full night. */
  twilight: number;
  /** Cloud cover, 0 – 1. */
  cloud: number;
  storm: number;
}

/**
 * Stars, planets, moon, Milky Way, meteors and northern lights. One matrix turns the whole star map about the pole.
 * All of it is drawn at the far plane, so hills and trees hide it, and none of it by day but the moon.
 */
export class NightSky {
  readonly group = new THREE.Group();
  readonly ephemeris = new Ephemeris();
  /** Set to force the northern lights (0 – 1); null leaves them to chance. */
  aurora: number | null = null;
  /** Called as a meteor falls, with the name of its shower or null for a stray. */
  onMeteor: ((shower: string | null) => void) | null = null;

  private readonly state: SkyState;
  private readonly toWorld = uniform(new THREE.Matrix3());
  private readonly galaxyToWorld = uniform(new THREE.Matrix3());
  private readonly limit = uniform(-5);
  private readonly extra = uniform(0);
  private readonly moonWash = uniform(0);
  private readonly clock = uniform(0);
  private readonly moonDir = uniform(new THREE.Vector3(0, -1, 0));
  private readonly moonUp = uniform(new THREE.Vector3(0, 1, 0));
  /** 1 high in the sky, larger as the moon nears the horizon. */
  private readonly moonSwell = uniform(1);
  /** Magnification of the view, 1 for the bare eye. */
  private readonly power = clamp(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.abs().div(1.483), 1, 12);
  private readonly moonRadius = mix(float(MOON_MAGNIFIED), float(MOON_BARE), pow(this.power, -0.7)).mul(this.moonSwell);
  /** No star shines through the dark part of the moon. */
  private readonly moonEdge = this.moonRadius.mul(RAD).cos();
  private readonly moonHalo = uniform(0);
  private readonly moonFace = uniform(new THREE.Color());
  private readonly earthshine = uniform(0);
  private readonly meteorFrom = uniform(new THREE.Vector3(0, 1, 0));
  private readonly meteorTo = uniform(new THREE.Vector3(0, 1, 0.1));
  private readonly meteorAge = uniform(METEOR_GONE);
  private readonly meteorPower = uniform(0);
  private readonly auroraPower = uniform(0);
  private readonly figure = uniform(-1);
  private readonly figurePower = uniform(0);
  private readonly guidePower = uniform(0);

  private readonly stars: THREE.Mesh;
  private readonly starPlaces: THREE.InstancedBufferAttribute;
  private readonly galaxy: THREE.Mesh;
  private readonly moon: THREE.Mesh;
  private readonly figures: THREE.Mesh;
  private readonly meteor: THREE.Mesh;
  private readonly lights: THREE.Mesh;
  private readonly deep: DeepSky;
  /** Magnitudes gained and the way they point, while field glasses are up; null for the bare eye. */
  glasses: { gain: number; dir: THREE.Vector3 } | null = null;

  private planetsAt = NaN;
  /** Everything is shown for the first few updates, so that its shaders are built behind the title screen. */
  private warmUp = 3;
  private last = performance.now();
  private meteorWait = 4;
  private meteorLife = 0.6;
  private shown: string | null = null;
  private figureTarget = 0;
  private guide = false;
  private starry = false;
  private readonly gaze: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly spot: Vec3 = { x: 0, y: 0, z: 0 };
  /** Star-map endpoints of every figure segment, and the figure each belongs to. */
  private readonly segments: Float64Array;
  private readonly segmentFigure: Uint8Array;

  constructor(state: SkyState = new SkyState()) {
    this.state = state;
    const { planets } = this.ephemeris;
    const count = STARS.length + planets.length;
    const places = new Float32Array(count * 4);
    const tints = new Float32Array(count * 4);
    STARS.forEach(([, ra, dec, magnitude, bv], i) => {
      const v = precess(equatorial(ra, dec));
      places.set([v.x, v.y, v.z, magnitude], i * 4);
      tints.set([...starColor(bv), 0.1 + ((i * 0.618034) % 1) * 0.9], i * 4);
    });
    // A seed of zero marks a planet: a disc, however small, that does not twinkle.
    planets.forEach((p, i) => {
      places.set([0, 0, 1, 9], (STARS.length + i) * 4);
      tints.set([...PLANET_COLOR[p.id], 0], (STARS.length + i) * 4);
    });
    this.starPlaces = new THREE.InstancedBufferAttribute(places, 4);
    this.starPlaces.setUsage(THREE.DynamicDrawUsage);
    this.stars = this.buildStars(count, new THREE.InstancedBufferAttribute(tints, 4));

    const total = CONSTELLATIONS.reduce((n, c) => n + c.lines.length, 0);
    this.segments = new Float64Array(total * 6);
    this.segmentFigure = new Uint8Array(total);
    const from = new Float32Array(total * 4);
    const to = new Float32Array(total * 3);
    let k = 0;
    CONSTELLATIONS.forEach((c, f) => {
      for (const [a, b] of c.lines) {
        for (let e = 0; e < 3; e++) {
          this.segments[k * 6 + e] = from[k * 4 + e] = places[a * 4 + e];
          this.segments[k * 6 + 3 + e] = to[k * 3 + e] = places[b * 4 + e];
        }
        this.segmentFigure[k] = from[k * 4 + 3] = f;
        k++;
      }
    });
    this.figures = this.buildFigures(total, from, to);
    this.galaxy = this.buildGalaxy();
    this.moon = this.buildMoon();
    this.meteor = this.buildMeteor();
    this.lights = this.buildAurora();
    this.deep = new DeepSky({ toWorld: this.toWorld, limit: this.limit.sub(this.moonWash), extra: this.extra, moonDir: this.moonDir, moonEdge: this.moonEdge as unknown as Float, clear: (dir) => this.clear(dir, float(1)) });
    // Before every other see-through thing: mist, water and smoke lie in front of the sky.
    Object.entries({ galaxy: this.galaxy, aurora: this.lights, stars: this.stars, figures: this.figures, meteor: this.meteor, deep: this.deep.mesh, moon: this.moon }).forEach(([name, m], i) => {
      m.name = name;
      m.frustumCulled = false;
      m.renderOrder = -60 + i;
      this.group.add(m);
    });
    this.group.name = 'night-sky';
  }

  /** Share of light that comes through the cloud in a direction. */
  private clear(dir: V3, level?: Float): Float {
    return pow(float(1).sub(this.state.cloud(dir, level)), 2.2);
  }

  private buildStars(count: number, tints: THREE.InstancedBufferAttribute): THREE.Mesh {
    const material = glowMaterial();
    const place = attribute<'vec4'>('place', 'vec4');
    const tint = attribute<'vec4'>('tint', 'vec4');
    const glow = varying(vec3(0), 'vGlow');
    const soft = varying(float(0), 'vSoft');
    material.vertexNode = Fn(() => {
      const dir = normalize(this.toWorld.mul(place.xyz)).toVar();
      const up = max(dir.y, 0).toVar();
      const air = float(1).div(up.add(pow(up.mul(57.3).add(6.08), -1.6364).mul(0.50572))).toVar();
      // Low stars are dimmed and reddened by the air; stars near the moon or the last twilight drown in light.
      const magnitude = place.w.add(air.sub(1).mul(AIR_LOSS)).toVar();
      const nearSun = max(dot(normalize(dir.xz), this.state.sunBearing), 0).mul(float(1).sub(this.state.dark)).mul(1.6);
      const nearMoon = this.moonWash.mul(pow(max(dot(dir, this.moonDir), 0), 6).mul(1.7).add(0.9));
      const seen = smoothstep(0, 1.6, this.limit.add(this.extra).sub(nearSun).sub(nearMoon).sub(magnitude)).mul(step(-0.01, dir.y)).mul(step(dot(dir, this.moonDir), this.moonEdge)).toVar();
      const zoom = clamp(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.div(1.483), 1, 6);
      const power = min(pow(10, magnitude.sub(1).mul(-0.25)).mul(3.1), 11).mul(pow(zoom, 0.6));
      const twitch = min(pow(air, 0.75).mul(0.085), 0.62).mul(step(0.05, tint.w));
      const beat = sin(this.clock.mul(tint.w.mul(5).add(6)).add(tint.w.mul(251))).mul(sin(this.clock.mul(tint.w.mul(3).add(9.7)).add(tint.w.mul(97)))).toVar();
      const red = exp(air.sub(1).mul(vec3(0, -0.028, -0.07)));
      const shimmer = vec3(1).add(vec3(0.5, -0.2, -0.45).mul(beat).mul(twitch));
      glow.assign(tint.xyz.mul(red).mul(shimmer).mul(power).mul(seen).mul(beat.mul(twitch).add(1)).mul(this.clear(dir as unknown as V3, float(1))));
      const unit = max(screenSize.y.div(900), 0.75);
      // A planet is all light and no width; in glasses its glare must leave room for its moons.
      const bare = mix(float(0.45), float(1), max(step(0.05, tint.w), step(zoom, 2)));
      const size = float(2).add(float(1).sub(exp(max(float(4.2).sub(magnitude), 0).mul(-0.4))).mul(1.4)).mul(unit).mul(pow(zoom, 0.25)).mul(bare).toVar();
      soft.assign(clamp(size.sub(2.2).mul(0.12), 0, 0.5));
      const clip = onScreen(dir as unknown as V3).toVar();
      const spread = positionGeometry.xy.mul(size).mul(2).div(screenSize).mul(clip.w);
      const hidden = seen.lessThan(0.003).or(clip.w.lessThan(0));
      return vec4(select(hidden, vec2(2, 2), clip.xy.add(spread)), select(hidden, float(1), clip.w), select(hidden, float(1), clip.w));
    })();
    material.colorNode = Fn(() => {
      const r = positionGeometry.xy.length();
      const core = exp(r.mul(r).mul(-5.5));
      const skirt = pow(max(float(1).sub(r), 0), 2.5).mul(0.22);
      return vec4(glow.mul(mix(core, core.mul(1.15).add(skirt), soft.mul(2))).mul(smoothstep(1, 0.8, r)), 1);
    })();
    return new THREE.Mesh(instanced(count, { place: this.starPlaces, tint: tints }), material);
  }

  /** Clip position for a quad drawn as a line, `width` pixels to each side, from direction a (x = -1) to b (x = 1). */
  private stroke(a: V3, b: V3, width: Float): Node<'vec4'> {
    const p = onScreen(a).toVar();
    const q = onScreen(b).toVar();
    const along = positionGeometry.x.mul(0.5).add(0.5);
    const s = q.xy.div(q.w).sub(p.xy.div(p.w)).mul(screenSize);
    const n = normalize(vec2(s.y.negate(), s.x).add(1e-5));
    const at = mix(p, q, along);
    const offset = n.mul(positionGeometry.y).mul(width).mul(2).div(screenSize).mul(at.w);
    const behind = min(p.w, q.w).lessThan(0.05);
    return vec4(select(behind, vec2(2, 2), at.xy.add(offset)), select(behind, float(1), at.w), select(behind, float(1), at.w)) as unknown as Node<'vec4'>;
  }

  private buildFigures(count: number, from: Float32Array, to: Float32Array): THREE.Mesh {
    const material = glowMaterial();
    const a = attribute<'vec4'>('segmentFrom', 'vec4');
    const b = attribute<'vec3'>('segmentTo', 'vec3');
    const shade = varying(float(0), 'vShade');
    material.vertexNode = Fn(() => {
      const p = normalize(this.toWorld.mul(a.xyz)).toVar();
      const q = normalize(this.toWorld.mul(b)).toVar();
      // Stop short of the stars, so they stand clear of the line.
      const gap = min(float(0.013).div(max(p.sub(q).length(), 1e-4)), 0.3);
      const chosen = select(a.w.sub(this.figure).abs().lessThan(0.5), this.figurePower, float(0));
      shade.assign(max(chosen, this.guidePower.mul(0.4)).mul(smoothstep(-0.02, 0.1, min(p.y, q.y))).mul(this.clear(normalize(p.add(q)) as unknown as V3, float(2))));
      return this.stroke(normalize(mix(p, q, gap)) as unknown as V3, normalize(mix(q, p, gap)) as unknown as V3, max(screenSize.y.div(900), 0.8).mul(1.3) as unknown as Float);
    })();
    material.colorNode = Fn(() => {
      const v = positionGeometry.y;
      return vec4(vec3(0.2, 0.29, 0.42).mul(shade).mul(exp(v.mul(v).mul(-3))), 1);
    })();
    return new THREE.Mesh(instanced(count, { segmentFrom: new THREE.InstancedBufferAttribute(from, 4), segmentTo: new THREE.InstancedBufferAttribute(to, 3) }), material);
  }

  private buildGalaxy(): THREE.Mesh {
    // A belt of sky either side of the galactic plane, textured in galactic coordinates.
    const g = new THREE.PlaneGeometry(1, 1, 120, 24);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const map = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const l = map.getX(i) * Math.PI * 2;
      const b = (map.getY(i) * 2 - 1) * MILKY_WAY_LATITUDE * RAD;
      pos.setXYZ(i, Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b));
    }
    const material = glowMaterial();
    const shine = varying(float(0), 'vShine');
    const fade = smoothstep(2.6, 5.2, this.limit.sub(this.moonWash.mul(1.5)));
    // It is all so soft that air and cloud need working out only at the corners of the mesh.
    material.vertexNode = Fn(() => {
      const dir = this.galaxyToWorld.mul(positionGeometry).toVar();
      shine.assign(exp(float(-0.17).div(max(dir.y, 0.012))).mul(fade).mul(0.15).mul(this.clear(dir as unknown as V3, float(2))));
      const clip = onScreen(dir as unknown as V3);
      return vec4(clip.xy, clip.w, clip.w);
    })();
    material.colorNode = Fn(() => {
      const light = texture(milkyWayTexture(), uv()).rgb;
      // Glasses show the real things where the bare eye has faint smudges, away from the Milky Way itself.
      const smudge = smoothstep(16, 20, uv().y.mul(2).sub(1).abs().mul(MILKY_WAY_LATITUDE)).mul(step(0.1, this.extra));
      return vec4(light.mul(light).mul(shine).mul(float(1).sub(smudge)), 1);
    })();
    return new THREE.Mesh(g, material);
  }

  private buildMoon(): THREE.Mesh {
    const material = glowMaterial();
    // By day only the disc is drawn; by night there is room for the halo.
    const size = varying(float(1), 'vMoonSize');
    const spread = mix(float(1.06), float(HALO).div(size), step(0.001, this.moonHalo));
    material.vertexNode = Fn(() => {
      size.assign(this.moonRadius);
      const east = normalize(cross(this.moonDir, this.moonUp));
      const north = cross(east, this.moonDir);
      const k = mix(this.moonRadius.mul(1.06), float(HALO), step(0.001, this.moonHalo)).mul(RAD).tan();
      const clip = onScreen(this.moonDir.add(east.mul(positionGeometry.x.mul(k))).add(north.mul(positionGeometry.y.mul(k))) as unknown as V3);
      return vec4(clip.xy, clip.w, clip.w);
    })();
    material.colorNode = Fn(() => {
      const p = positionGeometry.xy.mul(spread).toVar();
      const r = p.length().toVar();
      const color = vec3(0).toVar();
      const cover = this.state.cloud(this.moonDir as unknown as V3).toVar();
      const edge = max(fwidth(r), 0.01).toVar();
      If(r.lessThan(edge.add(1)), () => {
        const z = sqrt(max(float(1).sub(r.mul(r)), 0));
        const east = normalize(cross(this.moonDir, this.moonUp));
        const north = cross(east, this.moonDir);
        const n = east.mul(p.x).add(north.mul(p.y)).sub(this.moonDir.mul(z));
        const sun = dot(n, this.state.sunDir);
        const ground = texture(moonTexture(), p.mul(0.5).add(0.5)).r;
        // Dust throws light straight back, so a full moon looks flat, not shaded like a ball.
        const lit = smoothstep(-0.02, 0.1, sun).mul(pow(max(sun, 0), 0.35));
        // Cloud goes over the face a little at a time.
        cover.assign(this.state.cloud(normalize(this.moonDir.add(east.mul(p.x).add(north.mul(p.y)).mul(size.mul(RAD)))) as unknown as V3));
        color.assign(this.moonFace.mul(ground).mul(lit).add(vec3(0.55, 0.72, 1).mul(this.earthshine).mul(ground)).mul(smoothstep(edge.add(1), float(1).sub(edge), r)));
      });
      const out = max(r.sub(1), 0).mul(size.div(GLARE)).add(1).toVar();
      const halo = exp(out.mul(-0.4)).mul(0.13).add(exp(out.mul(-0.13)).mul(0.035)).add(pow(max(float(1).sub(r.mul(size).div(HALO)), 0), 2).mul(0.012)).mul(mix(float(0.85), float(1), smoothstep(0.9, 1.1, r)));
      color.addAssign(this.moonFace.mul(halo).mul(this.moonHalo).mul(smoothstep(1, 0.8, positionGeometry.xy.length())));
      return vec4(color.mul(float(1).sub(cover).mul(0.96).add(0.04)), 1);
    })();
    return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  }

  private buildMeteor(): THREE.Mesh {
    const material = glowMaterial();
    material.vertexNode = Fn(() => this.stroke(normalize(this.meteorFrom) as unknown as V3, normalize(this.meteorTo) as unknown as V3, max(screenSize.y.div(900), 0.8).mul(2.2) as unknown as Float))();
    material.colorNode = Fn(() => {
      const along = positionGeometry.x.mul(0.5).add(0.5);
      const v = positionGeometry.y;
      const behind = this.meteorAge.mul(1.25).sub(along).toVar();
      const tail = smoothstep(0, 0.02, behind).mul(exp(behind.mul(-6)));
      const flare = smoothstep(0, 0.6, along).mul(smoothstep(1, 0.86, along));
      const narrow = exp(v.mul(v).mul(mix(float(-4), float(-14), clamp(behind.mul(2), 0, 1))));
      return vec4(mix(vec3(0.75, 0.9, 1), vec3(0.6, 1, 0.75), smoothstep(0.1, 0.5, behind)).mul(tail).mul(flare).mul(narrow).mul(this.meteorPower), 1);
    })();
    return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  }

  private buildAurora(): THREE.Mesh {
    const material = glowMaterial();
    const g = new THREE.PlaneGeometry(1, 1, 64, 8);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const map = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const az = (MAGNETIC_NORTH + (map.getX(i) - 0.5) * 160) * RAD;
      const alt = map.getY(i) * 46 * RAD;
      pos.setXYZ(i, Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    }
    const world = varying(vec3(0), 'vWorld');
    material.vertexNode = Fn(() => {
      world.assign(positionGeometry);
      const clip = onScreen(positionGeometry as unknown as V3);
      return vec4(clip.xy, clip.w, clip.w);
    })();
    material.colorNode = Fn(() => {
      const u = uv().x;
      const v = uv().y;
      const t = this.clock;
      const color = vec3(0).toVar();
      const curtain = (seed: number, base: number, height: number, power: number) => {
        const sway = texture(skyNoise(), vec2(u.mul(0.35).add(t.mul(0.0016)).add(seed), t.mul(0.0011).add(seed * 1.7))).r;
        const arch = u.sub(0.5).mul(u.sub(0.5)).mul(-0.45);
        const h = v.sub(arch.add(base).add(sway.sub(0.5).mul(0.22))).toVar();
        const rays = texture(skyNoise(), vec2(u.mul(2.3).add(sway.mul(0.5)).add(t.mul(0.004)).add(seed), t.mul(0.007).add(seed))).b;
        const bright = texture(skyNoise(), vec2(u.mul(0.8).sub(t.mul(0.005)).add(seed * 3), seed * 0.7)).r;
        const tall = rays.mul(1.7).sub(0.25).mul(height);
        const shape = smoothstep(-0.03, 0.02, h).mul(exp(max(h, 0).div(max(tall, 0.02)).mul(-1.6)));
        const tint = mix(vec3(0.12, 0.62, 0.3), vec3(0.55, 0.1, 0.3), smoothstep(0.04, 0.42, h));
        color.addAssign(tint.mul(shape).mul(smoothstep(0.2, 0.75, bright)).mul(rays.mul(0.8).add(0.35)).mul(power));
      };
      curtain(0.13, 0.27, 0.32, 1);
      curtain(0.57, 0.4, 0.4, 0.45);
      const veil = exp(v.sub(0.3).mul(v.sub(0.3)).mul(-26)).mul(0.1);
      color.addAssign(vec3(0.12, 0.5, 0.24).mul(veil));
      const side = smoothstep(0, 0.22, u).mul(smoothstep(1, 0.78, u)).mul(smoothstep(1, 0.7, v)).mul(smoothstep(0, 0.1, v));
      return vec4(color.mul(side).mul(this.auroraPower).mul(0.135).mul(this.clear(normalize(world) as unknown as V3)), 1);
    })();
    return new THREE.Mesh(g, material);
  }

  update({ yearDay, phase, twilight, cloud, storm }: NightConditions): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const sky = this.ephemeris;
    sky.update(yearDay, phase);
    const s = sky.sunAltitude;
    this.clock.value = (now / 1000) % 3600;

    // Venus shows just after sunset, first-magnitude stars in civil dusk, and the rest by full night.
    const limit = s > 0 ? -5 : -4.6 + ((FAINTEST + 4.6) * (ease(0, -17, s) + Math.min(1, -s / 16))) / 2;
    this.limit.value = limit - storm * 9;
    this.moonWash.value = Math.sqrt(sky.moonlight) * twilight * 1.35;

    const m = sky.rotation;
    this.toWorld.value.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);
    const e = this.galaxyToWorld.value.elements;
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) e[col * 3 + row] = m[row * 3] * GALACTIC[col * 3] + m[row * 3 + 1] * GALACTIC[col * 3 + 1] + m[row * 3 + 2] * GALACTIC[col * 3 + 2];
    if (!(Math.abs(sky.moment - this.planetsAt) < 0.02)) this.placePlanets();

    const warming = this.warmUp > 0;
    this.extra.value = this.glasses && s < 0 ? this.glasses.gain : 0;
    if (this.glasses && s < -5 && storm < 0.6) this.deep.update(unrotate(m, this.glasses.dir, this.spot), sky);
    else this.deep.update(null, sky);
    if (warming) this.deep.mesh.visible = true;
    if (warming) this.warmUp--;
    this.starry = limit > 1.2 && storm < 0.4 && cloud < 0.85;
    this.stars.visible = (limit > -4.5 && storm < 0.9) || warming;
    this.galaxy.visible = (this.stars.visible && limit - this.moonWash.value * 1.5 > 2.7) || warming;

    const moon = sky.moon.dir;
    this.moonDir.value.set(moon.x, moon.y, moon.z);
    // The moon's axis stands almost square to the ecliptic.
    this.moonUp.value.set(-m[1] * SIN_TILT + m[2] * COS_TILT, -m[4] * SIN_TILT + m[5] * COS_TILT, -m[7] * SIN_TILT + m[8] * COS_TILT);
    this.moon.visible = (sky.moonAltitude > -2.5 && sky.moonLit > 0.004 && storm < 0.95) || warming;
    const low = 1 - ease(0, 16, sky.moonAltitude);
    this.moonSwell.value = 1 + MOON_ILLUSION * (1 - ease(0, 22, sky.moonAltitude));
    // A thin moon close to a high sun is lost in the glare.
    const glare = s > -4 ? ease(0.012, 0.09, sky.moonLit) : 1;
    const strength = (0.42 + 0.7 * ease(2, -9, s)) * (1 - 0.45 * low) * glare;
    this.moonFace.value.setRGB(strength, strength * (0.97 - 0.28 * low), strength * (0.9 - 0.52 * low));
    this.earthshine.value = 0.022 * (1 - sky.moonLit) * twilight * (1 - low);
    this.moonHalo.value = twilight * sky.moonLit ** 1.3 * (0.6 + cloud * 0.9);

    const surge = 0.72 + 0.28 * Math.sin(now / 9000) * Math.sin(now / 23000 + 1);
    this.auroraPower.value = (this.aurora ?? auroraStrength(sky.moment)) * surge * ease(0.55, 1, twilight) * (1 - Math.min(0.8, this.moonWash.value * 0.55)) * (1 - storm);
    this.lights.visible = this.auroraPower.value > 0.01 || warming;

    const k = 1 - Math.exp(-dt * 4);
    this.figurePower.value += (this.starry ? this.figureTarget - this.figurePower.value : -this.figurePower.value) * k;
    this.guidePower.value += ((this.guide && this.starry ? 1 : 0) - this.guidePower.value) * k;
    this.figures.visible = this.figurePower.value > 0.01 || this.guidePower.value > 0.01 || warming;

    if (this.meteorAge.value < METEOR_GONE) this.meteorAge.value += dt / this.meteorLife;
    if (this.starry) {
      this.meteorWait -= dt;
      if (this.meteorWait <= 0) this.fallingStar();
    }
    this.meteor.visible = this.meteorAge.value < METEOR_GONE || warming;
  }

  private placePlanets(): void {
    const { planets, moment } = this.ephemeris;
    this.planetsAt = moment;
    const from = STARS.length * 4;
    const data = this.starPlaces.array;
    for (let i = 0; i < planets.length; i++) {
      const { map, magnitude } = planets[i];
      const o = from + i * 4;
      data[o] = map.x;
      data[o + 1] = map.y;
      data[o + 2] = map.z;
      data[o + 3] = magnitude;
    }
    this.starPlaces.clearUpdateRanges();
    this.starPlaces.addUpdateRange(from, planets.length * 4);
    this.starPlaces.needsUpdate = true;
  }

  /** Meteors a minute from a shower at this moment: its real strength on the date, times the height of its radiant. */
  private showerRate(m: MeteorShower): number {
    const { moment, phase } = this.ephemeris;
    const activity = showerActivity(m, moment);
    if (activity < 0.02) return 0;
    return Math.max(0, horizontal(m.ra, m.dec, moment, phase).y) * activity * m.rate * 0.13;
  }

  /** Lets a meteor fall now, from a shower's radiant if one is active, and picks when the next will come. */
  fallingStar(): void {
    // Strays about once a minute; at the peak of the best showers, one every few seconds.
    let rate = 1.3;
    for (const m of METEOR_SHOWERS) rate += this.showerRate(m);
    let pick = Math.random() * rate - 1.3;
    let shower: MeteorShower | null = null;
    for (const m of METEOR_SHOWERS) {
      if (pick < 0) break;
      const share = this.showerRate(m);
      if (share > 0) shower = m;
      pick -= share;
    }
    this.meteorWait = (-Math.log(1 - Math.random() * 0.98) * 60) / rate + 0.8;

    const az = Math.random() * Math.PI * 2;
    const alt = (18 + 50 * Math.random()) * RAD;
    const start = this.meteorFrom.value.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt));
    const end = this.meteorTo.value;
    if (shower) {
      // Away from the radiant, as rails run away from where they meet.
      const r = horizontal(shower.ra, shower.dec, this.ephemeris.moment, this.ephemeris.phase);
      end.set(start.x - r.x, start.y - r.y, start.z - r.z);
    } else end.set(Math.random() - 0.5, -Math.random() * 0.6, Math.random() - 0.5);
    end.addScaledVector(start, -end.dot(start)).normalize();
    const length = (7 + Math.random() * 13) * RAD;
    end.multiplyScalar(Math.sin(length)).addScaledVector(start, Math.cos(length));
    this.meteorPower.value = (0.5 + Math.random() ** 3 * 3.5) * (1 - Math.min(0.7, this.moonWash.value * 0.4));
    this.meteorLife = 0.35 + Math.random() * 0.5;
    this.meteorAge.value = 0;
    this.onMeteor?.(shower?.name ?? null);
  }

  /**
   * The constellation the eye rests on: the one whose lines pass nearest `dir` (a world direction), with the distance
   * in degrees. Null by day, under cloud, at the horizon, or away from any figure.
   */
  constellationAt(dir: THREE.Vector3): { id: string; separation: number } | null {
    const length = dir.length();
    if (!this.starry || length === 0 || dir.y / length < 0.03) return null;
    this.gaze.x = dir.x / length;
    this.gaze.y = dir.y / length;
    this.gaze.z = dir.z / length;
    const v = unrotate(this.ephemeris.rotation, this.gaze, this.gaze);
    const s = this.segments;
    let best = Infinity;
    let figure = -1;
    for (let i = 0; i < this.segmentFigure.length; i++) {
      const o = i * 6;
      const dx = s[o + 3] - s[o];
      const dy = s[o + 4] - s[o + 1];
      const dz = s[o + 5] - s[o + 2];
      const t = Math.min(1, Math.max(0, ((v.x - s[o]) * dx + (v.y - s[o + 1]) * dy + (v.z - s[o + 2]) * dz) / (dx * dx + dy * dy + dz * dz)));
      const d = (v.x - s[o] - t * dx) ** 2 + (v.y - s[o + 1] - t * dy) ** 2 + (v.z - s[o + 2] - t * dz) ** 2;
      if (d < best) {
        best = d;
        figure = this.segmentFigure[i];
      }
    }
    const separation = (2 * Math.asin(Math.min(1, Math.sqrt(best) / 2))) / RAD;
    return separation > NEAR_FIGURE ? null : { id: CONSTELLATIONS[figure].id, separation };
  }

  /**
   * How well a star or planet can be seen now, 0 (not at all) – 1 (plainly): dark enough, above the horizon, and clear
   * of cloud and moonlight. Hills and trees are not considered; the caller knows where the ground is.
   */
  visibility(name: StarName | PlanetId): number {
    const sky = this.ephemeris;
    const planet = sky.planets.find((p) => p.id === name);
    const dir = planet ? planet.dir : rotate(sky.rotation, starMap(name as StarName, this.spot), this.spot);
    if (dir.y <= 0.005) return 0;
    const bare = planet ? planet.magnitude : STARS[catalogue.names[name as StarName]][3];
    const magnitude = bare + (airmass(altitudeOf(dir)) - 1) * AIR_LOSS;
    const flat = Math.hypot(dir.x, dir.z) || 1;
    const bearing = this.state.sunBearing.value;
    const nearSun = (Math.max(0, dir.x * bearing.x + dir.z * bearing.y) / flat) * (1 - this.state.dark.value) * 1.6;
    const m = sky.moon.dir;
    const nearMoon = this.moonWash.value * (Math.max(0, dir.x * m.x + dir.y * m.y + dir.z * m.z) ** 6 * 1.7 + 0.9);
    return ease(0, 1.6, this.limit.value - nearSun - nearMoon - magnitude) * (1 - this.state.cloudAt(dir)) ** 2.2;
  }

  /** Whether a player looking the right way could pick out this star or planet now. */
  isVisible(name: StarName | PlanetId): boolean {
    return this.visibility(name) > 0.25;
  }

  /** Draws one constellation's lines faintly (strength 0 – 1); null lets them fade away. */
  showFigure(id: string | null, strength = 1): void {
    this.figureTarget = id === null ? 0 : strength;
    if (id === null || id === this.shown) return;
    this.shown = id;
    this.figure.value = CONSTELLATIONS.findIndex((c) => c.id === id);
    this.figurePower.value = 0;
  }

  /** Shows every constellation's lines at once, fainter still. */
  setGuide(on: boolean): void {
    this.guide = on;
  }
}
