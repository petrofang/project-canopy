import * as THREE from 'three/webgpu';
import { Fn, cameraViewMatrix, dot, float, instanceColor, max, mix, positionLocal, positionWorld, sin, smoothstep, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * What the weather does to everything it touches, as shader values: one wind for trees, grass and water, and the wet,
 * frost, ice and snow it leaves on them. All are uniforms, so no weather ever rebuilds a material.
 */
type Float = Node<'float'>;
type V3 = Node<'vec3'>;

/** Wind over the land: 1 is a breeze of about 3 m/s, 2.6 a storm. */
export const windStrength = uniform(1);
/** Unit vector (x, z) pointing the way the air is going. */
export const windToward = uniform(new THREE.Vector2(1, 0));
/** How far (m) the air has travelled: gusts are a pattern carried along by it. */
export const windTravel = uniform(new THREE.Vector2());
/** 0 steady – 1 squally. */
export const windGusts = uniform(0.4);

/** 0 dry – 1 streaming wet. */
export const wetGround = uniform(0);
/** White frost on the ground, and the height (m) it reaches up from the valley floor. */
export const frostGround = uniform(0);
export const frostTop = uniform(20);
/** Clear ice on every twig. */
export const glazeOn = uniform(0);
/** Snow lying on boughs. */
export const ladenOn = uniform(0);
/** Rime on the windward side of everything above a height (m). */
export const rimeOn = uniform(0);
export const rimeLine = uniform(180);
/** Rain falling on open water. */
export const rainOn = uniform(0);
/** Height (m) above which ponds are frozen. */
export const iceLine = uniform(400);

/** Three long swells of wind at odd angles, so no gust repeats while one is watching. */
const SWELLS: ReadonlyArray<readonly [kx: number, kz: number, phase: number, share: number]> = [
  [0.081, 0.049, 0, 0.5],
  [-0.052, 0.134, 1.3, 0.3],
  [0.213, -0.118, 2.1, 0.2],
];

/** Strength of the gust passing over a place, about 0.1 – 1.6 with a mean near 0.7. */
const gustNode = (place: Node<'vec2'>): Float => {
  const q = place.sub(windTravel);
  let g: Float = float(0);
  for (const [kx, kz, phase, share] of SWELLS) g = g.add(sin(dot(q, vec2(kx, kz)).add(phase)).mul(share));
  return max(g.mul(windGusts.mul(0.9).add(0.25)).add(0.7), 0.08);
};

/** The same gust for the game's own use: what one hears and feels where one stands. */
export function gustAt(x: number, z: number): number {
  const qx = x - windTravel.value.x;
  const qz = z - windTravel.value.y;
  let g = 0;
  for (const [kx, kz, phase, share] of SWELLS) g += Math.sin(qx * kx + qz * kz + phase) * share;
  return Math.max(0.08, g * (windGusts.value * 0.9 + 0.25) + 0.7);
}

/**
 * Bending of a plant in the wind (m): it leans downwind as each gust passes and rocks about that lean at its own pace.
 * `reach` is how far its tip goes in a breeze; `pace` its natural rate; `phase` sets neighbours a little apart.
 */
export function bendNode(reach: Float, pace: number, phase: Float, flutter: Float | null = null): V3 {
  const gust = gustNode(positionLocal.xz as unknown as Node<'vec2'>);
  const rock = sin(time.mul(pace).add(phase)).mul(0.55).add(sin(time.mul(pace * 0.43).add(phase.mul(1.7))).mul(0.3));
  const lean = gust.mul(windStrength).mul(reach).mul(rock.add(0.6));
  // A little across the wind as well, so nothing swings in a plane.
  const side = lean.mul(sin(time.mul(pace * 0.71).add(phase.mul(2.3)))).mul(0.25);
  const x = windToward.x.mul(lean).sub(windToward.y.mul(side));
  const z = windToward.y.mul(lean).add(windToward.x.mul(side));
  if (!flutter) return vec3(x, 0, z) as unknown as V3;
  const f = flutter.mul(gust).mul(windStrength);
  return vec3(x.add(f), f.mul(0.6), z.sub(f)) as unknown as V3;
}

const SNOW = vec3(0.8, 0.84, 0.9);

/** How much rime a point carries, 0 – 1. */
const rimeAt = (y: Float): Float => rimeOn.mul(smoothstep(rimeLine.sub(8), rimeLine.add(22), y));

/** Snow as the leaf materials must be told of it: they gain light meant for thin green leaves, and each tree has its own tint. */
const LEAF_SNOW = vec3(0.3, 0.335, 0.44).div(max(instanceColor, vec3(0.25)));

/** Leaves and twigs wearing whatever the weather has put on them. `grain` is 0 – 1 noise that breaks the coat up; `ice` how clearly glaze shows. */
export const coated = (color: V3, grain: Float, hold: number, ice = 0.3): V3 =>
  Fn(() => {
    const load = max(ladenOn.mul(hold).mul(0.72), rimeAt(positionWorld.y as unknown as Float));
    const coat = smoothstep(float(1).sub(load), float(1.35).sub(load), grain.mul(0.7).add(0.3));
    return mix(mix(color, LEAF_SNOW, glazeOn.mul(ice)), LEAF_SNOW, coat.mul(0.86));
  })() as unknown as V3;

/** Broad leaves turn up their pale undersides as a gust goes through. */
export const leafFlash = (color: V3, own: Float): V3 => {
  const gust = gustNode(positionWorld.xz as unknown as Node<'vec2'>).mul(windStrength);
  return mix(color, vec3(0.4, 0.46, 0.36), smoothstep(1.15, 2.6, gust.add(own.mul(0.9))).mul(0.5)) as unknown as V3;
};

/** The mean of {@link coated}, for crowns too far away to show it leaf by leaf. */
export const coatedFar = (color: V3, hold: number): V3 => {
  const load = max(ladenOn.mul(hold), rimeAt(positionWorld.y as unknown as Float));
  return mix(mix(color, LEAF_SNOW, glazeOn.mul(0.26)), LEAF_SNOW, load.mul(load).mul(0.55)) as unknown as V3;
};

/** Ground colour with rain soaked into it and frost over it. `soak` is how much it darkens. */
export const weathered = (color: V3, grain: Float, soak = 0.28): V3 => {
  const frost = frostGround.mul(smoothstep(frostTop.add(14), frostTop.sub(6), positionWorld.y)).mul(smoothstep(0.2, 0.75, grain).mul(0.5).add(0.4));
  return mix(color.mul(float(1).sub(wetGround.mul(soak))), vec3(0.66, 0.71, 0.77), frost.mul(0.58)) as unknown as V3;
};

/** Low plants under frost or a dusting of snow. */
export const dusted = (color: V3, grain: Float): V3 => mix(weathered(color, grain, 0.16), SNOW, max(ladenOn.mul(0.75), rimeAt(positionWorld.y as unknown as Float)).mul(grain.mul(0.5).add(0.4))) as unknown as V3;

/** Roughness of a surface that rain can slick. */
export const slicked = (dry: number, grain: Float, wettest = 0.42): Float => mix(float(dry), mix(float(wettest), float(dry), grain.mul(0.6)), max(wetGround, glazeOn)) as unknown as Float;

/** The viewer's own right and up, in world axes, for things that always face the eye. */
export const eyeRight = (): V3 => vec4(1, 0, 0, 0).mul(cameraViewMatrix).xyz as unknown as V3;
export const eyeUp = (): V3 => vec4(0, 1, 0, 0).mul(cameraViewMatrix).xyz as unknown as V3;
