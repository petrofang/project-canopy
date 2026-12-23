/** Stone and dead wood: boulders, logs and snags, wearing the same granite, bark and moss as everything around them. */
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, cameraViewMatrix, dFdx, dFdy, float, int, mat3, mix, normalGeometry, normalWorldGeometry, normalize, positionView, positionWorld, select,
  smoothstep, texture, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { HabitatId } from '../nature/types';
import { snowMask } from './GroundMaterial';
import { MatteMaterial } from './MatteMaterial';
import { GROUND_IDS, GROUND_MEAN, GROUND_SIZE, RELIEF_RANGE, cloudTexture, reliefNormal, textures, unpackNormal, type BarkId, type FloatNode, type GroundId, type Vec2Node, type Vec3Node } from './Textures';
import { weathered } from './weather/WeatherNodes';
import { surfaceTexture } from './evidence/EvidenceTextures';

export const SNOW = vec3(0.78, 0.82, 0.88);

/** How readily moss covers stone and fallen wood, 0 – 1. */
export const MOSSY: Partial<Record<HabitatId, number>> = { stream: 0.8, alder_bank: 0.7, hemlock_ravine: 1, spruce_fir: 0.95, rich_cove: 0.85, hardwood: 0.65, krummholz: 0.4, oak_ridge: 0.3, alpine: 0.05, meadow: 0.2, old_field: 0.2 };

/** Metres of surface one pixel covers, as a power of two. */
export const pixelSize = (): FloatNode => dFdx(positionWorld).length().max(dFdy(positionWorld).length()).max(1e-6).log2();

/** One layer of the ground array at a place in metres. `pixel` comes from pixelSize(). */
export function groundLayer(id: GroundId, metres: Vec2Node, pixel: FloatNode): THREE.Node<'vec4'> {
  const size = GROUND_SIZE[id];
  return texture(textures().ground.albedo, metres.div(size)).depth(int(GROUND_IDS.indexOf(id))).level(pixel.add(Math.log2(1024 / size)));
}

/** Multiplier that brings a layer's average to white, so that a colour of its own can be laid on. */
export function whiten(id: GroundId): Vec3Node {
  const c = new THREE.Color(GROUND_MEAN[id]);
  return vec3(1 / c.r, 1 / c.g, 1 / c.b);
}

/** Moss where the surface faces up and `amount` allows, frayed by noise. Read only where it grows. */
export function mossOver(under: Vec3Node, amount: FloatNode, metres: Vec2Node, pixel: FloatNode): Vec3Node {
  return Fn(() => {
    const out = vec3(under).toVar();
    const cover = smoothstep(0.42, 0.56, amount).toVar();
    If(cover.greaterThan(0), () => {
      const moss = groundLayer('feather_moss', metres, pixel);
      out.assign(mix(out, moss.rgb, smoothstep(0.35, 0.65, cover.add(moss.a.sub(0.5).mul(0.6)))));
    });
    return out;
  })();
}

let stone: MatteMaterial | null = null;

/**
 * Lichened granite for loose boulders, mapped straight from the world so it needs no coordinates of its own. The
 * geometry's `stone` holds each boulder's shade and how mossy it is. (Instance colours multiply in by themselves.)
 */
export function boulderMaterial(): MatteMaterial {
  if (stone) return stone;
  stone = new MatteMaterial();
  const n = normalWorldGeometry;
  const p = positionWorld;
  const { albedo, detail } = textures().ground;
  const own = attribute('stone', 'vec2');
  // One function for colour and relief: they share their reading of the shape.
  const packed = Fn(() => {
    const px = pixelSize().toVar();
    // Each face takes the picture from the side it looks to most.
    const a = n.abs().toVar();
    const top = a.y.greaterThan(a.x.max(a.z).mul(0.8)).toVar();
    const side = a.x.greaterThan(a.z).toVar();
    const at = select(top, vec2(p.x, p.z.negate()), select(side, vec2(p.z, p.y), vec2(p.x, p.y))).toVar();
    const cloud = texture(cloudTexture(), p.xz.add(p.y.mul(0.7)).mul(1 / 5)).toVar();
    // Lichen crusts one side of a stone and leaves the next bare.
    const crusted = cloud.x.greaterThan(0.52).toVar();
    const layer = select(crusted, float(GROUND_IDS.indexOf('fieldstone')), float(GROUND_IDS.indexOf('granite'))).toVar();
    const scale = select(crusted, float(1 / GROUND_SIZE.fieldstone), float(1 / GROUND_SIZE.granite)).toVar();
    const lod = px.add(scale.log2()).add(10).toVar();
    const damp = smoothstep(-0.5, 0.35, n.y).mul(0.4).add(0.6);
    const bare = texture(albedo, at.mul(scale)).depth(layer.toInt()).level(lod).rgb.mul(own.x).mul(damp) as Vec3Node;
    const mossy = own.y.mul(0.72).add(n.y.sub(0.5).mul(0.3)).add(cloud.y.sub(0.5).mul(0.5)).sub(0.04);
    const color = mossOver(bare, mossy as FloatNode, at as Vec2Node, px).toVar();
    const normal = n.toVar();
    If(positionView.z.greaterThan(-RELIEF_RANGE), () => {
      const b = unpackNormal(texture(detail, at.mul(scale)).depth(layer.toInt()).level(lod.sub(1)).rg as Vec2Node, 1.2).toVar();
      const T = select(top, vec3(1, 0, 0), select(side, vec3(0, 0, 1), vec3(1, 0, 0)));
      const B = select(top, vec3(0, 0, -1), vec3(0, 1, 0));
      normal.assign(normalize(n.mul(b.z).add(T.mul(b.x)).add(B.mul(b.y))));
    });
    return mat3(color, normal, cloud.xyz);
  })().toVar() as unknown as { element(column: number): Vec3Node };
  stone.colorNode = mix(weathered(packed.element(0), packed.element(2).x as FloatNode), SNOW, snowMask().mul(0.94));
  stone.normalNode = cameraViewMatrix.mul(vec4(packed.element(1), 0)).xyz.normalize();
  stone.skyNode = float(2.6);
  return stone;
}

/** Bare weathered wood, silvered and checked. `at` is in metres, u across the grain. */
function wood(at: Vec2Node): Vec3Node {
  const grain = texture(surfaceTexture('wood'), at.div(vec2(0.32, 2.1))).rgb;
  const stain = texture(cloudTexture(), at.mul(vec2(0.3, 0.11))).x;
  return grain.mul(2).mul(stain.mul(0.7).add(0.65)) as Vec3Node;
}

/**
 * Fallen trunk. The geometry's `span` holds how many bark tiles go round it, its length and girth in metres, and how
 * mossy it is. `bark` is null once rot has taken the bark off. `axis` is the way the geometry lies.
 */
export function logMaterial(bark: BarkId | null, tile: readonly [number, number] = [1, 1], axis: 'x' | 'z' = 'x'): MatteMaterial {
  const mat = new MatteMaterial();
  const span = attribute('span', 'vec4');
  const metres = vec2(uv().x.mul(span.z), uv().y.mul(span.y)).toVar();
  const px = pixelSize().toVar();
  const cut = normalGeometry[axis].abs().greaterThan(0.9);
  const cloud = texture(cloudTexture(), positionWorld.xz.mul(1 / 3.7).add(positionWorld.y.mul(0.17))).toVar();
  let skin = wood(metres as Vec2Node);
  if (bark) {
    const st = vec2(uv().x.mul(span.x), uv().y.mul(span.y).div(tile[1])).toVar() as Vec2Node;
    skin = texture(textures().bark[bark].albedo, st).rgb;
    mat.normalNode = reliefNormal(textures().bark[bark].detail, st);
  }
  const face = select(cut, vec3(0.2, 0.145, 0.09), skin) as Vec3Node;
  const up = normalWorldGeometry.y;
  const damp = smoothstep(-0.7, 0.3, up).mul(0.45).add(0.55);
  const mossy = span.w.mul(0.7).add(up.mul(0.2)).add(cloud.x.sub(0.5).mul(0.5)).sub(0.08);
  mat.colorNode = mix(weathered(mossOver(face.mul(damp) as Vec3Node, mossy as FloatNode, positionWorld.xz.add(positionWorld.y) as Vec2Node, px), cloud.y as FloatNode), SNOW, snowMask().mul(0.94));
  mat.skyNode = float(2.6);
  return mat;
}

/** Standing dead wood. */
export function snagMaterial(): MatteMaterial {
  const mat = new MatteMaterial({ side: THREE.DoubleSide });
  mat.colorNode = wood(vec2(uv().x.mul(1.4), positionWorld.y) as Vec2Node);
  mat.skyNode = float(2.6);
  return mat;
}