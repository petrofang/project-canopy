import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraViewMatrix, clamp, dFdx, dFdy, dot, float, fract, interleavedGradientNoise, mat3, mix, normalWorldGeometry, normalize, positionView,
  positionWorld, screenCoordinate, select, smoothstep, step, texture, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { COVERS, COVER_COUNT, GroundCover, groundPoint, type CoverId, type GroundPoint } from '../nature/GroundCover';
import type { Land } from '../nature/Land';
import type { Season } from '../sim/Types';
import { groundWear } from './GroundWear';
import { MatteMaterial } from './MatteMaterial';
import { GROUND_IDS, GROUND_MEAN, GROUND_SIZE, RELIEF_RANGE, cloudTexture, textures, type FloatNode, type GroundId, type SurfaceNodes, type Vec2Node, type Vec3Node } from './Textures';
import { LEAF_FLOOR, LEAF_TOP, leavesAt } from '../nature/LeafCalendar';
import { glazeOn, weathered, wetGround } from './weather/WeatherNodes';

/** Height (m) above which snow lies, driven by the season. */
export const snowLineUniform = uniform(400);
/** How much of the deciduous canopy is in leaf, on the valley floor and at the top of the hardwoods. */
const leafEnds = uniform(new THREE.Vector2(1, 1));
const leafShade = mix(leafEnds.x, leafEnds.y, smoothstep(LEAF_FLOOR, LEAF_TOP, positionWorld.y)).toVar();
/** This year's leaves lying loose over everything near a tree, 0 – 1. */
const freshLeaves = uniform(0);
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
const DUFF: [number, number, number] = [0.76, 0.91, 1.04];
const SOIL: [number, number, number] = [0.88, 0.96, 1.02];
/** How each cover turns with the year. Fresh leaves lie bright in autumn and are matted grey-brown by spring. */
const SEASON_TINT: Record<Season, Tints> = {
  spring: { hardwood_litter: [0.78, 0.8, 0.86], needle_duff: DUFF, farm_soil: SOIL, meadow_turf: [1.1, 1.36, 0.84], alpine_turf: [0.95, 0.95, 0.85], feather_moss: [0.86, 1.14, 0.85], sphagnum: [0.95, 1.1, 0.85] },
  summer: { hardwood_litter: [0.76, 0.82, 0.9], needle_duff: DUFF, farm_soil: SOIL, meadow_turf: [1.16, 1.3, 0.86], alpine_turf: [0.92, 1, 0.8], feather_moss: [0.82, 1.06, 0.88] },
  autumn: { hardwood_litter: [1.32, 1.02, 0.72], needle_duff: [0.92, 0.95, 0.96], farm_soil: SOIL, feather_moss: [0.86, 1.04, 0.88], meadow_turf: [1.5, 1.14, 0.86], alpine_turf: [1.45, 0.98, 0.68], sphagnum: [1.25, 0.86, 0.8] },
  winter: { hardwood_litter: [0.88, 0.86, 0.85], needle_duff: DUFF, farm_soil: SOIL, feather_moss: [0.86, 1, 0.88], meadow_turf: [1.75, 1.3, 1.1], alpine_turf: [1.3, 1.08, 0.92], sphagnum: [1.1, 0.85, 0.8] },
};
const SNOW = GROUND_IDS.indexOf('snow');
const layerTable = GROUND_IDS.map((id) => new THREE.Vector4(1, 1, 1, 1 / GROUND_SIZE[id]));

/** Moves the covers toward a season's colours; `k` = 1 goes all the way. */
export function easeCovers(season: Season, k: number): void {
  const [r, g, b] = COVER_TINT[season];
  const c = coverTint.value;
  c.setRGB(c.r + (r - c.r) * k, c.g + (g - c.g) * k, c.b + (b - c.b) * k);
  GROUND_IDS.forEach((id, i) => {
    const [x, y, z] = SEASON_TINT[season][id] ?? [1, 1, 1];
    const t = layerTable[i];
    t.set(t.x + (x - t.x) * k, t.y + (y - t.y) * k, t.z + (z - t.z) * k, t.w);
  });
}

/** Matches the shade on the ground, and the leaves come down on it, to the leaf calendar. */
export function settleLeaves(yearPhase: number): void {
  const low = leavesAt(yearPhase, 0).amount;
  leafEnds.value.set(low, leavesAt(yearPhase, 1).amount);
  freshLeaves.value = yearPhase > 0.5 && yearPhase < 0.95 ? 1 - low : 0;
}

/** A cover's average colour in a season, linear. */
export function coverColor(id: CoverId, season: Season, out: THREE.Color): THREE.Color {
  const [r, g, b] = SEASON_TINT[season][id] ?? [1, 1, 1];
  out.set(GROUND_MEAN[id]);
  return out.setRGB(out.r * r, out.g * g, out.b * b);
}

const covers = new WeakMap<Land, GroundCover>();
const scratch = { point: groundPoint(), color: new THREE.Color() };

/** Average summer colour (linear) of wild ground at a point, for things that must match it. */
export function wildGround(land: Land, x: number, z: number, flat: number, out: THREE.Color): THREE.Color {
  let cover = covers.get(land);
  if (!cover) covers.set(land, (cover = new GroundCover(land)));
  const { weights, tint } = cover.at(x, z, land.height(x, z), flat, scratch.point);
  let total = 0;
  out.setRGB(0, 0, 0);
  COVERS.forEach((id, i) => {
    total += weights[i];
    out.add(coverColor(id, 'summer', scratch.color).multiplyScalar(weights[i]));
  });
  return out.multiplyScalar(tint[0] / total);
}

/** Amount of snow lying on a surface: above the snow line, on ground flat enough to hold it. */
export function snowMask(): FloatNode {
  const p = positionWorld;
  const drift = texture(cloudTexture(), p.xz.mul(1 / 23)).r.sub(0.5).mul(0.4);
  return smoothstep(snowLineUniform.sub(15), snowLineUniform.add(30), p.y).mul(smoothstep(0.5, 0.78, normalWorldGeometry.y.add(drift)));
}

export interface BlendOptions {
  /** Weight of each layer, usually vertex attributes. They need not add up to one. */
  weights: Partial<Record<GroundId, FloatNode>>;
  /** World position in metres; defaults to positionWorld.xz. */
  position?: Vec2Node;
  relief?: number;
  /** Slow drift of the land, 0 – 1, from the vertices; it varies what repeats. */
  broad?: FloatNode | number;
}

/**
 * Painted ground: at each pixel the two heaviest layers, meeting where the taller of them stands out, so leaves lie over
 * gravel and moss fills the gaps between stones. Most pixels cost one colour read, and one of relief when near.
 */
export function blendGround({ weights, position = positionWorld.xz as Vec2Node, relief = 1, broad = 0.5 }: BlendOptions): SurfaceNodes & { noise: Vec3Node } {
  const { ground } = textures();
  const layers = Object.entries(weights) as Array<[GroundId, FloatNode]>;
  /** Each layer's colour for the season, and how many of its tiles fit in a metre. */
  const table = uniformArray(layerTable, 'vec4');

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
    const wide1 = float(broad as FloatNode).toVar();

    // The two heaviest layers. Clouds shift the balance, so covers lie in patches and never as a gradient.
    // Four at a time and without branches: graphics chips dislike long ladders of ifs.
    const n = [cloud.x, cloud.y, cloud.z, wide1, cloud.x.oneMinus(), cloud.y.oneMinus(), cloud.z.oneMinus(), cloud.w];
    const each = layers.map(([id, weight], k) => weight.mul(id === 'snow' ? n[k % 8].mul(0.35).add(0.85) : n[k % 8].mul(1.1).add(0.45)));
    const fours = Array.from({ length: Math.ceil(layers.length / 4) }, (_, g) => ({
      w: vec4(each[g * 4], each[g * 4 + 1] ?? 0, each[g * 4 + 2] ?? 0, each[g * 4 + 3] ?? 0).toVar(),
      ids: vec4(...([0, 1, 2, 3].map((k) => (layers[g * 4 + k] ? GROUND_IDS.indexOf(layers[g * 4 + k][0]) : 0)) as [number, number, number, number])),
    }));
    const heaviest = () => {
      const m = fours.slice(1).reduce((sum, f) => sum.max(f.w), fours[0].w as THREE.Node<'vec4'>).toVar();
      return m.x.max(m.y).max(m.z.max(m.w)).max(1e-4).toVar();
    };
    /** Which layer weighs `w`; it is then taken out of the running. */
    const take = (w: FloatNode) => {
      const index = float(0).toVar();
      for (const f of fours) {
        const hit = step(vec4(w), f.w).toVar();
        index.addAssign(dot(hit, f.ids));
        f.w.assign(f.w.mul(hit.oneMinus()));
      }
      return index.min(GROUND_IDS.length - 1).toVar();
    };
    const w1 = heaviest();
    const i1 = take(w1);
    const w2 = heaviest();
    const i2 = take(w2);
    const w3 = heaviest();
    // Taking off the third keeps its changes of place with the second unseen.
    const second = w2.sub(w3).max(0);
    const share = second.div(w1.sub(w3).add(second).max(1e-4)).toVar();

    const laying = wide1.mul(3).add(cloud.w.mul(5)).toVar();
    const v1 = laying.floor().toVar();
    const edge = smoothstep(0.86, 1, fract(laying)).toVar();
    const meeting = share.greaterThan(0.27).toVar();

    /** Where on its tile a layer is read. Every laying is turned and shifted, so features never line up into rows. */
    const place = (index: FloatNode, laid: FloatNode) => {
      const row = vec4(table.element(index.toInt()) as never).toVar();
      // Snow lies in one piece, as the wind left it: on so plain a surface any join would show.
      const variant = laid.mul(step(0.5, index.sub(SNOW).abs())).toVar();
      const angle = variant.mul(2.4);
      const turn = vec2(angle.cos(), angle.sin()).toVar();
      const st = vec2(at.x.mul(turn.x).sub(at.y.mul(turn.y)), at.x.mul(turn.y).add(at.y.mul(turn.x))).mul(row.w).add(vec2(variant.mul(0.37), variant.mul(0.61))).toVar();
      const lod = pixel.add(row.w.log2()).add(10).toVar();
      // From far off a tile is a smudge that repeats; its average looks more natural.
      return { row, turn, st, lod: lod.add(smoothstep(4.6, 6.6, lod).mul(4)).toVar() };
    };
    const paint = (index: FloatNode, { row, st, lod }: ReturnType<typeof place>) => {
      const out = texture(ground.albedo, st).depth(index.toInt()).level(lod).toVar();
      return vec4(out.rgb.mul(row.rgb), out.a).toVar();
    };

    const near = place(i1, v1);
    const one = paint(i1, near);
    const color = one.rgb.toVar();
    const top = i1.toVar();
    const topLaying = near.turn.toVar();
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
        topLaying.assign(next.turn);
        topAt.assign(next.st);
        topLod.assign(next.lod);
      });
    });

    /** 0 on snow, which has none of the earth's stains and only soft ripples. */
    const earthy = step(0.5, top.sub(SNOW).abs()).toVar();
    const N = normalWorldGeometry;
    const normal = N.toVar();
    If(positionView.z.greaterThan(-RELIEF_RANGE), () => {
      const fade = smoothstep(-RELIEF_RANGE, -RELIEF_RANGE * 0.55, positionView.z);
      const xy = texture(ground.detail, topAt).depth(top.toInt()).level(topLod.sub(1)).rg.sub(0.5).mul(fade).toVar();
      // Turn the relief back into the world's frame. The land is near enough level to lay it straight on.
      const back = vec2(xy.x.mul(topLaying.x).add(xy.y.mul(topLaying.y)), xy.y.mul(topLaying.x).sub(xy.x.mul(topLaying.y))).mul(relief * 2.3).mul(earthy.mul(0.6).add(0.4));
      normal.assign(normalize(N.add(vec3(back.x, 0, back.y.negate()))));
    });

    // Broad drifts of light and dark, in the range real ground has.
    const drift = cloud.y.mul(0.46).add(wide1.mul(0.38)).add(0.58);
    const warmth = mix(vec3(1.07, 1, 0.88), vec3(0.93, 1, 1.1), cloud.z);
    return mat3(color.mul(mix(vec3(1, 1.02, 1.06), warmth.mul(drift), earthy)), normal, vec3(cloud.xz, wide1));
  })().toVar() as unknown as { element(column: number): Vec3Node };
  return { color: packed.element(0), normal: normalize(cameraViewMatrix.mul(vec4(packed.element(1), 0)).xyz) as Vec3Node, roughness: float(0.95), noise: packed.element(2) };
}

const attr4 = (name: string) => attribute(name, 'vec4');

/** Light on ground under trees: how much sky and scattered light reaches it, and how much sun once shadows are no longer drawn. */
function canopyLight(shade: THREE.Node<'vec4'>): { sky: FloatNode; sun: FloatNode; beyond: FloatNode } {
  const roof = clamp(shade.x.add(shade.y.mul(leafShade)), 0, 1).toVar();
  const beyond = smoothstep(30, 54, positionView.z.negate()).toVar();
  return { sky: mix(float(2), float(2.9), roof), sun: roof.mul(beyond).mul(-0.74).add(1), beyond };
}

/** Coarse dither that lets one surface dissolve into another without blending. */
export const dither = (): FloatNode => interleavedGradientNoise(screenCoordinate.xy);

/** The soft mottling other modules shade their earth with. */
export { cloudTexture as groundTexture };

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
  const drifted = shade.y.mul(freshLeaves).mul(0.5).toVar();
  const wear = groundWear.node().mul(drifted.oneMinus()).toVar();
  // Evergreens hold a good part of the snow up in their crowns.
  const snow = smoothstep(snowLineUniform.sub(15), snowLineUniform.add(30), positionWorld.y).mul(smoothstep(0.45, 0.72, normalWorldGeometry.y)).mul(shade.x.mul(-0.3).add(1)).toVar();
  const kept = wear.oneMinus().mul(snow.oneMinus());
  const weights = Object.fromEntries(COVERS.map((id, i) => {
    const w = groups[i >> 2][(['x', 'y', 'z', 'w'] as const)[i & 3]] as FloatNode;
    return [id, id === 'farm_soil' ? w.mul(kept).add(wear.mul(snow.oneMinus()).mul(1.3)) : id === 'hardwood_litter' ? w.mul(kept).add(drifted.mul(snow.oneMinus()).mul(0.8)) : w.mul(kept)];
  })) as Partial<Record<GroundId, FloatNode>>;
  weights.snow = snow.mul(1.25) as FloatNode;
  const nodes = blendGround({ weights, broad: shade.w });
  const soak = clamp(tint.w.add(wetGround.max(glazeOn).mul(0.75)), 0, 1).mul(snow.oneMinus());
  const light = canopyLight(shade);
  // Far off, seedlings and ferns too small to draw still hide much of the forest floor in summer.
  const thicket = smoothstep(0.2, 0.75, nodes.noise.x.mul(0.6).add(nodes.noise.z.mul(0.4)));
  const undergrowth = light.beyond.mul(shade.y.max(groups[0].x.mul(0.7)).mul(leafShade).mul(1.4).add(shade.x.mul(0.5)).min(0.95)).mul(thicket.mul(0.7).add(0.3)).mul(snow.oneMinus());
  const bare = weathered(nodes.color.mul(mix(tint.rgb.mul(2), vec3(1), snow)).mul(soak.mul(-0.38).add(1)) as Vec3Node, nodes.noise.x as FloatNode, 0);
  mat.colorNode = mix(bare, vec3(0.05, 0.07, 0.021), undergrowth);
  mat.normalNode = nodes.normal;
  // Leaves overhead turn the shade green; snow would show it far more than the eye, adapting, does.
  // It also needs none of the extra light that dark litter does, or it burns out to blank white.
  mat.skyNode = mix(vec3(1), vec3(0.98, 0.9, 1.25), snow.mul(clamp(shade.x.add(shade.y.mul(leafShade)), 0, 1))).mul(light.sky).mul(snow.mul(-0.3).add(1));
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
    this.shade[o + 3] = byte(p.drift);
  }

  read(i: number, out: GroundPoint): GroundPoint {
    const o = i * 4;
    for (let k = 0; k < COVER_COUNT; k++) out.weights[k] = this.groups[k >> 2][o + (k & 3)] / 255;
    for (let k = 0; k < 3; k++) out.tint[k] = this.tint[o + k] / 127.5;
    out.wet = this.tint[o + 3] / 255;
    out.evergreen = this.shade[o] / 255;
    out.deciduous = this.shade[o + 1] / 255;
    out.drift = this.shade[o + 3] / 255;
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