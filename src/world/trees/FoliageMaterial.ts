import * as THREE from 'three/webgpu';
import { diffuseColor, float, mix, normalView, positionViewDirection, uniform, vec3 } from 'three/tsl';

/**
 * Light passing through a leaf loses its blue and red: what comes out the far side is a warm
 * yellow-green (or a glowing orange in autumn), whatever colour the leaf reflects.
 */
const TRANSMITTED = vec3(1.5, 1.3, 0.55);
/** Leaves are a mat of small tilted mirrors and lamps; as flat cards they need this much more light. */
const SUN_GAIN = 1.7;
/** Light under a canopy has already been filtered by other leaves, so it is never sky blue. */
const CANOPY_AMBIENT = vec3(5.2, 4.7, 3.5);
/** Bark has no such colour cast. */
const BARK_AMBIENT = vec3(4.5, 4.05, 4.25);

/** Diffuse lighting for thin leaves: wraps round the crown and shines through from behind. */
class FoliageLightingModel extends THREE.PhongLightingModel {
  constructor() {
    super(false);
  }

  override direct({ lightDirection, lightColor, reflectedLight }: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder): void {
    const material = builder.material as unknown as FoliageMaterial;
    const through = float(material.translucencyNode as never);
    const facing = normalView.dot(lightDirection as never);
    const front = facing.mul(0.72).add(0.28).clamp();
    // Everything on the far side of the crown glows a little; leaves right between you and the sun, a lot.
    const behind = facing.mul(-0.5).add(0.5).mul(0.42);
    const against = positionViewDirection.dot(lightDirection as never).negate().clamp().pow(3).mul(0.75);
    const lit = vec3(front).add(TRANSMITTED.mul(behind.add(against)).mul(through));
    (reflectedLight.directDiffuse as unknown as { addAssign(n: unknown): void }).addAssign(lit.mul(diffuseColor.rgb).mul(lightColor as never).mul(SUN_GAIN / Math.PI));
  }

  override indirect(builder: THREE.NodeBuilder): void {
    const { irradiance, reflectedLight, ambientOcclusion } = (builder as unknown as { context: { irradiance: never; ambientOcclusion: never; reflectedLight: { indirectDiffuse: { addAssign(n: unknown): void } } } }).context;
    const through = float((builder.material as unknown as FoliageMaterial).translucencyNode as never).sign();
    reflectedLight.indirectDiffuse.addAssign(diffuseColor.rgb.mul(irradiance).mul(mix(BARK_AMBIENT, CANOPY_AMBIENT, through)).mul(ambientOcclusion).mul(1 / Math.PI));
  }
}

/**
 * Material for everything on a tree, lit as leaves are; with no translucency it suits matte bark.
 * It skips the environment map (two texture lookups for a
 * faint sky tint that only turned leaves blue) and specular, so it is also the cheaper one to draw.
 */
export class FoliageMaterial extends THREE.MeshStandardNodeMaterial {
  /** 0 opaque (bark on a distant tree) – 1 thin leaf. */
  translucencyNode: THREE.Node = uniform(1);

  static override get type(): string {
    return 'FoliageMaterial';
  }

  constructor(parameters?: THREE.MeshStandardNodeMaterialParameters) {
    super(parameters);
    // A shadow cast by other leaves is only partly dark: some sun has come through them.
    this.receivedShadowNode = ((shadow: ReturnType<typeof float>) => vec3(0.42, 0.42, 0.24).mul(shadow.oneMinus()).add(shadow)) as never;
  }

  /**
   * Lets alpha choose how many of a pixel's samples are drawn. The samples themselves are solid, so
   * the picture's own alpha is kept at 1; otherwise three.js brightens every leaf edge on output.
   */
  coverByAlpha(): void {
    this.alphaToCoverage = true;
    this.blending = THREE.CustomBlending;
    this.blendSrc = THREE.OneFactor;
    this.blendDst = THREE.ZeroFactor;
    this.blendSrcAlpha = THREE.ZeroFactor;
    this.blendDstAlpha = THREE.OneFactor;
  }

  override setupEnvironment(): null {
    return null;
  }

  override setupLightingModel(): THREE.PhysicalLightingModel {
    return new FoliageLightingModel() as never;
  }
}
