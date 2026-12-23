/** How a print looks: a hollow with real walls, lit and shadowed by whatever light there is. One material for every mark. */
import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraViewMatrix, clamp, cross, dot, float, Fn, mat3, max, min, mix, normalize, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { groundTexture } from '../GroundMaterial';
import { SLOPE_SOFT, SURFACE } from './Stamps';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;
type V4 = THREE.Node<'vec4'>;

/** Direction toward the light that draws the shadows inside prints. */
export const trackLight = uniform(new THREE.Vector3(0.3, 0.6, 0.3));

/** Steps used to look down into a print, and to look back out of it toward the light. */
const LOOK_STEPS = 14;
const SHADE_STEPS = 6;

export interface TrackImages {
  height: THREE.Texture;
  slope: THREE.Texture;
}

async function image(name: string, base: string): Promise<THREE.Texture> {
  const res = await fetch(`${base}${name}.webp`);
  const blob = await res.blob();
  if (!res.ok || !blob.type.startsWith('image/')) throw new Error(`No ${name} image`);
  const tex = new THREE.Texture(await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export async function loadTrackImages(base = `${import.meta.env.BASE_URL}textures/decals/`): Promise<TrackImages> {
  const [height, slope] = await Promise.all([image('tracks', base), image('tracks_slope', base)]);
  return { height, slope };
}

/**
 * Vertex data besides position and normal:
 *   uv    place in the track images
 *   rect  the stamp's rectangle there, as min and max
 *   axis  world direction of +u, and metres per image cell (negative for a mirrored, left-hand print)
 *   look  wear; what it is in (0 soil, 0.5 mud, 1 snow, 2 bark); depth in metres; strength
 *   tint  colour of the soil or wood, and how far a print in snow goes through to it
 */
export function trackMaterial(images: TrackImages): THREE.MeshStandardNodeMaterial {
  const rect = attribute('rect', 'vec4') as unknown as V4;
  const axis = attribute('axis', 'vec4') as unknown as V4;
  const look = attribute('look', 'vec4') as unknown as V4;
  const tint = attribute('tint', 'vec4') as unknown as V4;

  const build = Fn(() => {
    const unit = axis.w.abs().toVar();
    const N = normalize((attribute('normal', 'vec3') as unknown as V3)).toVar();
    const T = normalize(axis.xyz.sub(N.mul(dot(axis.xyz, N)))).toVar();
    const B = cross(N, T).mul(axis.w.sign()).toVar();
    const wear = clamp(look.x, 0, 1).toVar();
    const bark = step(1.5, look.y).toVar();
    const snow = step(0.75, look.y).sub(bark).toVar();
    const mud = step(0.25, look.y).sub(snow).sub(bark).toVar();
    const deep = look.z.mul(float(1).sub(wear.mul(0.35))).toVar();
    const toUv = deep.div(unit).div(8).toVar();

    const inside = (st: V2) => clamp(st, rect.xy, rect.zw);
    /** Depth below the surface at a place in the image, in print depths. */
    const sink = (st: V2): F => {
      const h = texture(images.height, inside(st));
      return float(SURFACE).sub(mix(h.r, h.g, wear)).div(SURFACE);
    };

    // Look down into the hollow: walk along the line of sight until it meets the floor or a wall.
    const V = normalize(cameraPosition.sub(positionWorld)).toVar();
    const vz = max(dot(V, N), 0.3);
    const slide = vec2(dot(V, T), dot(V, B)).div(vz).negate().mul(toUv).toVar();
    const st = (uv() as unknown as V2).toVar();
    const at = float(0).toVar();
    const hit = float(0).toVar();
    const before = max(sink(st), 0).toVar();
    for (let i = 1; i <= LOOK_STEPS; i++) {
      const t = i / LOOK_STEPS;
      const floor = sink(st.add(slide.mul(t))).toVar();
      // How far the line has passed below the ground at this step, and had yet to go at the last.
      const over = float(t).sub(floor);
      const f = clamp(before.div(max(before.add(over), 1e-3)), 0, 1);
      const met = step(0, over).mul(float(1).sub(hit)).toVar();
      at.assign(mix(at, float(t - 1 / LOOK_STEPS).add(f.div(LOOK_STEPS)), met));
      hit.assign(max(hit, met));
      before.assign(max(floor.sub(t), 0));
    }
    at.assign(mix(1, at, hit));
    const p = inside(st.add(slide.mul(at))).toVar();
    const down = sink(p).toVar();

    const packed = texture(images.slope, p).mul(255).sub(128).div(127).toVar();
    const slope2 = mix(packed.xy, packed.zw, wear).toVar();
    const slope = slope2.mul(SLOPE_SOFT).div(max(float(1).sub(slope2.abs()), 0.03)).mul(deep).div(unit).toVar();
    // Mirrored prints run the other way along u, which T already says.
    const n = normalize(N.sub(T.mul(clamp(slope.x, -2.4, 2.4))).sub(B.mul(clamp(slope.y, -2.4, 2.4)))).toVar();

    // Look back out toward the light: a wall higher than that line throws its shadow here.
    const L = trackLight as unknown as V3;
    const lz = max(dot(L, N), 0.09);
    const out = vec2(dot(L, T), dot(L, B)).div(lz).mul(toUv).mul(max(down, 0)).toVar();
    const blocked = float(0).toVar();
    for (let i = 1; i <= SHADE_STEPS; i++) {
      const t = i / SHADE_STEPS;
      blocked.assign(max(blocked, down.mul(1 - t).sub(sink(p.add(out.mul(t)))).sub(0.03)));
    }
    const lit = float(1).sub(smoothstep(0.02, 0.17, blocked)).toVar();

    const hollow = clamp(down, 0, 1).toVar();
    // Less sky reaches the floor of a deep, narrow hole.
    const sky = float(1).sub(hollow.mul(clamp(deep.div(unit.mul(0.5)), 0, mix(0.4, 0.62, snow)))).toVar();
    const speck = texture(groundTexture(), positionWorld.xz.mul(1 / 0.9)).toVar();
    const litter = smoothstep(0.5, 0.8, speck.g).mul(smoothstep(0.35, 0.95, wear)).toVar();

    // Snow packed by a foot is a little greyer and bluer; thin snow is trodden through to the ground.
    const packedSnow = mix(vec3(0.78, 0.82, 0.88), vec3(0.6, 0.7, 0.83), hollow.mul(clamp(deep.mul(14), 0.35, 1)));
    const through = tint.a.mul(smoothstep(0.55, 0.95, hollow));
    const inSnow = mix(mix(packedSnow, tint.rgb, through), vec3(0.2, 0.15, 0.1), litter.mul(0.55).mul(hollow));
    const grain = speck.r.mul(0.5).add(0.75);
    const inMud = tint.rgb.mul(grain).mul(mix(1.2, 0.66, hollow)).mul(mix(1, 1.12, litter));
    const inSoil = tint.rgb.mul(grain).mul(mix(1.12, 0.52, hollow)).mul(mix(1, 1.2, litter));
    const inBark = tint.rgb.mul(mix(1, float(1).sub(tint.a), hollow)).mul(grain);
    const colour = inSnow.mul(snow).add(inMud.mul(mud)).add(inSoil.mul(float(1).sub(snow).sub(mud).sub(bark))).add(inBark.mul(bark)).mul(sky);

    const rough = mix(mix(0.92, 0.36, hollow.mul(mud).mul(float(1).sub(wear))), 0.8, snow);
    const present = smoothstep(0.012, mix(0.16, 0.09, snow), down.abs());
    const alpha = present.mul(look.w).mul(float(1).sub(smoothstep(0.75, 1.25, look.x)));
    return mat3(colour, n, vec3(rough, alpha, min(lit, mix(1, lit, clamp(deep.mul(220), 0, 1)))));
  });
  const result = build().toVar() as unknown as { element(column: number): V3 };
  const last = result.element(2);

  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, transparent: true, depthWrite: false });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  mat.colorNode = result.element(0);
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(result.element(1), 0)).xyz);
  mat.roughnessNode = last.x;
  mat.opacityNode = last.y;
  const nodes = mat as unknown as { receivedShadowNode: unknown };
  nodes.receivedShadowNode = Fn(([shadow]: [F]) => shadow.mul(last.z));
  return mat;
}
