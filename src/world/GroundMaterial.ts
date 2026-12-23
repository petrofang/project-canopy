import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, fract, interleavedGradientNoise, mat3, mix, normalWorldGeometry, normalize, positionView,
  positionWorld, screenCoordinate, select, smoothstep, texture, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { COVERS, COVER_COUNT, type CoverId, type GroundPoint } from '../nature/GroundCover';
import type { Season } from '../sim/Types';
import { groundWear } from './GroundWear';
import { MatteMaterial } from './MatteMaterial';
import { GROUND_IDS, GROUND_MEAN, GROUND_SIZE, RELIEF_RANGE, cloudTexture, textures, unpackNormal, type FloatNode, type GroundId, type SurfaceNodes, type Vec2Node, type Vec3Node } from './Textures';

/** Height (m) above which snow lies, driven by the season. */
export const snowLineUniform = uniform(400);
/** Rain lying on the ground, 0 dry – 1 soaked. */
export const groundWetness = uniform(0);
/** How much of the deciduous canopy is in leaf, 0 – 1. */
export const leafShade = uniform(1);
/** Seasonal multiplier on living ground cover. */
export const coverTint = uniform(new THREE.Color(1, 1, 1));
export const COVER_TINT: Record<Season, [number, number, number]> = {
  spring: [0.95, 1.12, 0.8],
  summer: [0.9, 1.02, 0.78],
  autumn: [1.35, 1.02, 0.72],
  winter: [1.25, 1.02, 0.86],
};

type Tints = Partial<Record<GroundId, [number, number, number]>>;
/** Daylight brings out more red in these than real ones show. */
const DUFF: [number, number, number] = [0.84, 0.93, 1];
const SOIL: [number, number, number] = [0.88, 0.96, 1.02];
/** How each cover turns with the year. Fresh leaves lie bright in autumn and are matted grey-brown by spring. */
const SEASON_TINT: Record<Season, Tints> = {
  spring: { hardwood_litter: [0.78, 0.8, 0.86], needle_duff: DUFF, farm_soil: SOIL, meadow_turf: [1.1, 1.36, 0.84], alpine_turf: [0.95, 0.95, 0.85], feather_moss: [0.86, 1.14, 0.85], sphagnum: [0.95, 1.1, 0.85] },
  summer: { hardwood_litter: [0.8, 0.82, 0.84], needle_duff: DUFF, farm_soil: SOIL, meadow_turf: [1.16, 1.3, 0.86], alpine_turf: [0.92, 1, 0.8], feather_moss: [0.82, 1.06, 0.88] },
  autumn: { hardwood_litter: [1.32, 1.02, 0.72], needle_duff: [1.02, 0.96, 0.9], farm_soil: SOIL, feather_moss: [0.86, 1.04, 0.88], meadow_turf: [1.5, 1.14, 0.86], alpine_turf: [1.45, 0.98, 0.68], sphagnum: [1.25, 0.86, 0.8] },
  winter: { hardwood_litter: [0.88, 0.86, 0.85], needle_duff: DUFF, farm_soil: SOIL, feather_moss: [0.86, 1, 0.88], meadow_turf: [1.75, 1.3, 1.1], alpine_turf: [1.3, 1.08, 0.92], sphagnum: [1.1, 0.85, 0.8] },
};
const tintNow = GROUND_IDS.map(() => new THREE.Vector3(1, 1, 1));

/** Moves the covers toward a season's colours; `k` = 1 goes all the way. */
export function easeCovers(season: Season, k: number): void {
  const [r, g, b] = COVER_TINT[season];
  const c = coverTint.value;
  c.setRGB(c.r + (r - c.r) * k, c.g + (g - c.g) * k, c.b + (b - c.b) * k);
  GROUND_IDS.forEach((id, i) => {
    const [x, y, z] = SEASON_TINT[season][id] ?? [1, 1, 1];
    const t = tintNow[i];
    t.set(t.x + (x - t.x) * k, t.y + (y - t.y) * k, t.z + (z - t.z) * k);
  });
}

/** A cover's average colour in a season, linear. */
export function coverColor(id: CoverId, season: Season, out: THREE.Color): THREE.Color {
  const [r, g, b] = SEASON_TINT[season][id] ?? [1, 1, 1];
  out.set(GROUND_MEAN[id]);
  return out.setRGB(out.r * r, out.g * g, out.b * b);
}

/** Amount of snow lying on a surface: above the snow line, on ground flat enough to hold it. */
export function snowMask(): FloatNode {
  const p = positionWorld;
  const drift = texture(cloudTexture(), p.xz.mul(1 / 23)).r.sub(0.5).mul(0.4);
  return smoothstep(snowLineUniform.sub(15), snowLineUniform.add(30), p.y).mul(smoothstep(0.5, 0.78, normalWorldGeometry.y.add(drift)));
}

/** Ways each layer can be laid: turned and shifted, so its features never line up into rows. */
const LAYINGS = [0, 2.18, 4.05, 1.13, 5.31, 3.02].map((a, i) => new THREE.Vector4(Math.cos(a), Math.sin(a), (i * 0.37) % 1, (i * 0.61) % 1));

export interface BlendOptions {
  /** Weight of each layer, usually vertex attributes. They need not add up to one. */
  weights: Partial<Record<GroundId, FloatNode>>;
  /** World position in metres; defaults to positionWorld.xz. */
  position?: Vec2Node;
  relief?: number;
}

/**
 * Painted ground: at each pixel the two heaviest layers, meeting where the taller of them stands out, so leaves lie over
 * gravel and moss fills the gaps between stones. Most pixels cost one colour read, and one of relief when near.
 */
export function blendGround({ weights, position = positionWorld.xz as Vec2Node, relief = 1 }: BlendOptions): SurfaceNodes {
  const { ground } = textures();
  const layers = Object.entries(weights) as Array<[GroundId, FloatNode]>;
  const sizes = uniformArray(GROUND_IDS.map((id) => new THREE.Vector2(1 / GROUND_SIZE[id], Math.log2(1024 / GROUND_SIZE[id]))), 'vec2');
  const means = uniformArray(GROUND_IDS.map((id) => new THREE.Vector3(...new THREE.Color(GROUND_MEAN[id]).toArray())), 'vec3');
  const tints = uniformArray(tintNow, 'vec3');
  const layings = uniformArray(LAYINGS, 'vec4');

  const packed = Fn(() => {
    // z runs south while image v runs up: negate it to keep the tangent frame right-handed.
    const at = vec2(position.x, position.y.negate()).toVar();
    const dx = dFdx(at);
    const dy = dFdy(at);
    const long = dot(dx, dx).toVar();
    const short = dot(dy, dy).toVar();
    // A pixel on level ground is long and thin. Filter for a width between the two: sharper than the usual
    // choice, at the price of one plain read instead of several.
    const wide = long.max(short).max(1e-12).log2().mul(0.5).toVar();
    const thin = long.min(short).max(1e-12).log2().mul(0.5);
    const pixel = wide.add(thin).mul(0.5).max(wide.sub(1.7)).toVar();
    const cloud = texture(cloudTexture(), at.mul(1 / 19)).toVar();
    const broad = texture(cloudTexture(), vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8))).mul(1 / 131)).toVar();

    // The two heaviest layers. Clouds shift the balance, so covers lie in patches and never as a gradient.
    const w1 = float(0.0001).toVar();
    const w2 = float(0).toVar();
    const w3 = float(0).toVar();
    const i1 = float(GROUND_IDS.indexOf(layers[0][0])).toVar();
    const i2 = i1.toVar();
    const n = [cloud.x, cloud.y, cloud.z, broad.x, cloud.x.oneMinus(), cloud.y.oneMinus(), cloud.z.oneMinus(), cloud.w];
    layers.forEach(([id, weight], k) => {
      const w = weight.mul(id === 'snow' ? n[k % 8].mul(0.35).add(0.85) : n[k % 8].mul(1.1).add(0.45)).toVar();
      const index = float(GROUND_IDS.indexOf(id));
      If(w.greaterThan(w1), () => {
        w3.assign(w2);
        w2.assign(w1);
        i2.assign(i1);
        w1.assign(w);
        i1.assign(index);
      }).ElseIf(w.greaterThan(w2), () => {
        w3.assign(w2);
        w2.assign(w);
        i2.assign(index);
      }).ElseIf(w.greaterThan(w3), () => {
        w3.assign(w);
      });
    });
    // Taking off the third keeps its changes of place with the second unseen.
    const second = w2.sub(w3).max(0);
    const share = second.div(w1.sub(w3).add(second).max(1e-4)).toVar();

    const laying = broad.w.mul(3).add(cloud.w.mul(5)).toVar();
    const v1 = laying.floor().toVar();
    const edge = smoothstep(0.86, 1, fract(laying)).toVar();
    const meeting = share.greaterThan(0.27).toVar();

    const place = (index: FloatNode, variant: FloatNode) => {
      const t = vec4(layings.element(variant.mod(LAYINGS.length).toInt()) as never).toVar();
      const size = vec2(sizes.element(index.toInt()) as never).toVar();
      const st = vec2(at.x.mul(t.x).sub(at.y.mul(t.y)), at.x.mul(t.y).add(at.y.mul(t.x))).mul(size.x).add(t.zw).toVar();
      return { t, st, lod: pixel.add(size.y).toVar() };
    };
    const paint = (index: FloatNode, { st, lod }: ReturnType<typeof place>) => {
      const mean = vec3(means.element(index.toInt()) as never);
      const out = vec4(mean, 0.5).toVar();
      // From far off a tile is a smudge that repeats; its average looks more natural and costs nothing.
      If(lod.lessThan(6.6), () => {
        out.assign(mix(texture(ground.albedo, st).depth(index.toInt()).level(lod), out, smoothstep(5, 6.6, lod)));
      });
      return vec4(out.rgb.mul(vec3(tints.element(index.toInt()) as never)), out.a).toVar();
    };

    const near = place(i1, v1);
    const one = paint(i1, near);
    const color = one.rgb.toVar();
    const top = i1.toVar();
    const topLaying = near.t.toVar();
    const topAt = near.st.toVar();
    const topLod = near.lod.toVar();
    If(meeting.or(edge.greaterThan(0)), () => {
      const other = select(meeting, i2, i1).toVar();
      const next = place(other, select(meeting, v1, v1.add(1)));
      const two = paint(other, next);
      const lead = select(meeting, share.sub(0.5).mul(2.4), edge.sub(0.5).mul(1.6)).add(two.a.sub(one.a).mul(0.75));
      const f = clamp(lead.mul(7).add(0.5), 0, 1).mul(select(meeting, smoothstep(0.27, 0.33, share), float(1))).toVar();
      color.assign(mix(color, two.rgb, f));
      If(f.greaterThan(0.5), () => {
        top.assign(other);
        topLaying.assign(next.t);
        topAt.assign(next.st);
        topLod.assign(next.lod);
      });
    });

    const N = normalWorldGeometry;
    const normal = N.toVar();
    If(positionView.z.greaterThan(-RELIEF_RANGE), () => {
      const fade = smoothstep(-RELIEF_RANGE, -RELIEF_RANGE * 0.55, positionView.z);
      const xy = texture(ground.detail, topAt).depth(top.toInt()).level(topLod.sub(1)).rg.sub(0.5).mul(fade).toVar();
      // Turn the relief back into the world's frame, then slide that onto the slope.
      const back = vec2(xy.x.mul(topLaying.x).add(xy.y.mul(topLaying.y)), xy.y.mul(topLaying.x).sub(xy.x.mul(topLaying.y)));
      const b = unpackNormal(back.add(0.5) as Vec2Node, relief).toVar();
      const T = normalize(vec3(1, 0, 0).sub(N.mul(N.x))).toVar();
      normal.assign(normalize(T.mul(b.x).add(normalize(cross(N, T)).mul(b.y)).add(N.mul(b.z))));
    });

    // Broad drifts of light and dark, in the range real ground has.
    const drift = cloud.y.mul(0.3).add(broad.y.mul(0.34)).add(0.68);
    return mat3(color.mul(drift), normal, vec3(top, cloud.xz));
  })().toVar() as unknown as { element(column: number): Vec3Node };
  return { color: packed.element(0), normal: normalize(cameraViewMatrix.mul(vec4(packed.element(1), 0)).xyz) as Vec3Node, roughness: float(0.95) };
}

const attr4 = (name: string) => attribute(name, 'vec4');

/** Light on ground under trees: how much sky and scattered light reaches it, and how much sun once shadows are no longer drawn. */
function canopyLight(shade: THREE.Node<'vec4'>): { sky: FloatNode; sun: FloatNode; beyond: FloatNode } {
  const roof = clamp(shade.x.add(shade.y.mul(leafShade)), 0, 1).toVar();
  const beyond = smoothstep(30, 54, positionView.z.negate()).toVar();
  return { sky: mix(float(1.35), float(2.7), roof), sun: roof.mul(beyond).mul(-0.74).add(1), beyond };
}

/** Coarse dither that lets one surface dissolve into another without blending. */
export const dither = (): FloatNode => interleavedGradientNoise(screenCoordinate.xy);

const materials = new Map<boolean, MatteMaterial>();

/**
 * The land's own surface. Geometry carries what writeGround() lays down. With `frayed`, a piece laid over the
 * terrain dissolves into it as its coverage runs out.
 */
export function groundMaterial(frayed = false): MatteMaterial {
  let mat = materials.get(frayed);
  if (mat) return mat;
  mat = new MatteMaterial();
  mat.name = frayed ? 'ground-frayed' : 'ground';
  const groups = [attr4('ground0'), attr4('ground1'), attr4('ground2')];
  const shade = attr4('groundShade');
  const tint = attr4('groundTint');
  const wear = groundWear.node().toVar();
  // Evergreens hold a good part of the snow up in their crowns.
  const snow = smoothstep(snowLineUniform.sub(15), snowLineUniform.add(30), positionWorld.y).mul(smoothstep(0.45, 0.72, normalWorldGeometry.y)).mul(shade.x.mul(-0.3).add(1)).toVar();
  const kept = wear.oneMinus().mul(snow.oneMinus());
  const weights = Object.fromEntries(COVERS.map((id, i) => {
    const w = groups[i >> 2][(['x', 'y', 'z', 'w'] as const)[i & 3]] as FloatNode;
    return [id, id === 'farm_soil' ? w.mul(kept).add(wear.mul(snow.oneMinus()).mul(1.3)) : w.mul(kept)];
  })) as Partial<Record<GroundId, FloatNode>>;
  weights.snow = snow.mul(1.25) as FloatNode;
  const nodes = blendGround({ weights });
  const soak = clamp(tint.w.add(groundWetness.mul(0.75)), 0, 1).mul(snow.oneMinus());
  const light = canopyLight(shade);
  // Far off, seedlings and ferns too small to draw still hide much of the forest floor in summer.
  const undergrowth = light.beyond.mul(shade.y.mul(leafShade).mul(0.8).add(shade.x.mul(0.4)).min(0.8)).mul(snow.oneMinus());
  mat.colorNode = mix(nodes.color.mul(mix(tint.rgb.mul(2), vec3(1), snow)).mul(soak.mul(-0.45).add(1)), vec3(0.052, 0.068, 0.022), undergrowth);
  mat.normalNode = nodes.normal;
  mat.skyNode = light.sky;
  mat.sunNode = light.sun;
  mat.glossNode = soak.mul(soak);
  if (frayed) mat.maskNode = shade.z.greaterThan(dither().mul(0.9).add(0.05));
  materials.set(frayed, mat);
  return mat;
}

/** Hills too far to walk to: colour and season only. */
export function distantMaterial(): MatteMaterial {
  const mat = new MatteMaterial();
  mat.colorNode = mix(attribute('color', 'vec3').mul(coverTint), vec3(0.78, 0.82, 0.88), snowMask().mul(0.94));
  return mat;
}

/** Vertex data for the ground material, written point by point. */
export class GroundAttributes {
  private readonly groups: Uint8Array[];
  private readonly tint: Uint8Array;
  private readonly shade: Uint8Array;

  constructor(count: number) {
    this.groups = [0, 1, 2].map(() => new Uint8Array(count * 4));
    this.tint = new Uint8Array(count * 4);
    this.shade = new Uint8Array(count * 4);
  }

  /** @param cover how much of a frayed piece is there, 0 – 1 */
  write(i: number, p: GroundPoint, cover = 1): void {
    const o = i * 4;
    const byte = (v: number) => Math.max(0, Math.min(255, v * 255 + 0.5));
    let top = 1;
    for (let k = 0; k < COVER_COUNT; k++) top = Math.max(top, p.weights[k]);
    for (let k = 0; k < COVER_COUNT; k++) this.groups[k >> 2][o + (k & 3)] = byte(p.weights[k] / top);
    for (let k = 0; k < 3; k++) this.tint[o + k] = byte(p.tint[k] * 0.5);
    this.tint[o + 3] = byte(p.wet);
    this.shade[o] = byte(p.evergreen);
    this.shade[o + 1] = byte(p.deciduous);
    this.shade[o + 2] = byte(cover);
  }

  read(i: number, out: GroundPoint): GroundPoint {
    const o = i * 4;
    for (let k = 0; k < COVER_COUNT; k++) out.weights[k] = this.groups[k >> 2][o + (k & 3)] / 255;
    for (let k = 0; k < 3; k++) out.tint[k] = this.tint[o + k] / 127.5;
    out.wet = this.tint[o + 3] / 255;
    out.evergreen = this.shade[o] / 255;
    out.deciduous = this.shade[o + 1] / 255;
    return out;
  }

  /** Repeats one point's data at another. */
  copy(from: number, to: number): void {
    for (const a of [...this.groups, this.tint, this.shade]) a.copyWithin(to * 4, from * 4, from * 4 + 4);
  }

  /** Sends changed data to the graphics card. */
  touch(g: THREE.BufferGeometry): void {
    for (const name of ['ground0', 'ground1', 'ground2', 'groundTint', 'groundShade']) (g.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  attach(g: THREE.BufferGeometry): void {
    this.groups.forEach((a, k) => g.setAttribute(`ground${k}`, new THREE.BufferAttribute(a, 4, true)));
    g.setAttribute('groundTint', new THREE.BufferAttribute(this.tint, 4, true));
    g.setAttribute('groundShade', new THREE.BufferAttribute(this.shade, 4, true));
  }
}