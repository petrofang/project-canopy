import * as THREE from 'three/webgpu';
import { diffuseColor, float, normalView, positionViewDirection, uniform, vec3 } from 'three/tsl';

type Adds = { addAssign(n: unknown): void };

/** Plain matte lighting: sun, shade from the sky, and a wet sheen where asked for. */
class MatteLightingModel extends THREE.PhongLightingModel {
  constructor() {
    super(false);
  }

  override direct({ lightDirection, lightColor, reflectedLight }: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder): void {
    const { sunNode, glossNode } = builder.material as unknown as MatteMaterial;
    const light = normalView.dot(lightDirection as never).clamp().mul(lightColor as never);
    let sum = diffuseColor.rgb.mul(light).mul(sunNode as never).mul(1 / Math.PI);
    if (glossNode) {
      const half = positionViewDirection.add(lightDirection as never).normalize();
      sum = sum.add(light.mul(normalView.dot(half).clamp().pow(60)).mul(glossNode as never).mul(0.12));
    }
    (reflectedLight.directDiffuse as unknown as Adds).addAssign(sum);
  }

  override indirect(builder: THREE.NodeBuilder): void {
    const { irradiance, reflectedLight, ambientOcclusion } = (builder as unknown as { context: { irradiance: never; ambientOcclusion: never; reflectedLight: { indirectDiffuse: Adds } } }).context;
    const { skyNode, glossNode } = builder.material as unknown as MatteMaterial;
    let sum = diffuseColor.rgb.mul(irradiance).mul(skyNode as never).mul(ambientOcclusion).mul(1 / Math.PI);
    if (glossNode) {
      // Water lying on the ground mirrors the sky at a low angle.
      const grazing = float(1).sub(normalView.dot(positionViewDirection).clamp()).pow(5);
      sum = sum.add(vec3(irradiance).mul(grazing).mul(glossNode as never).mul(0.12));
    }
    reflectedLight.indirectDiffuse.addAssign(sum);
  }
}

/**
 * Material for ground, stone and dead wood. Like the foliage's, it leaves out the environment map (several texture
 * reads for a tint nobody sees on leaf litter) and the full specular model, which pays for the painted textures.
 */
export class MatteMaterial extends THREE.MeshStandardNodeMaterial {
  /** Multiplies light from the sky. */
  skyNode: THREE.Node = uniform(1.4);
  /** Multiplies light from the sun or moon. */
  sunNode: THREE.Node = float(1);
  /** 0 dry – 1 standing wet; null leaves the sheen out of the shader. */
  glossNode: THREE.Node | null = null;

  static override get type(): string {
    return 'MatteMaterial';
  }

  override setupEnvironment(): null {
    return null;
  }

  override setupLightingModel(): THREE.PhysicalLightingModel {
    return new MatteLightingModel() as never;
  }
}