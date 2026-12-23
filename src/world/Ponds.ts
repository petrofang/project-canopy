import * as THREE from 'three/webgpu';
import { cameraPosition, float, mix, normalize, positionWorld, smoothstep, texture, time, transformNormalToView, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Land, WaterBody } from '../nature/Land';
import { snowLineUniform } from './GroundMaterial';
import { cloudTexture } from './Textures';

/** Water colours: tannin-dark in the bog, green-brown in the beaver pond, clear on the summit. */
const TINT: Record<WaterBody['id'], number> = { beaver_pond: 0x1b2113, bog_pool: 0x140c06, vernal_pool: 0x17140c, tarn: 0x16232a };

/** Still water: the beaver pond, bog pool, vernal pool and summit tarn. Freezes under snow. */
export class Ponds {
  readonly group = new THREE.Group();
  private readonly land: Land;
  private readonly vernal: THREE.Mesh;

  constructor(land: Land) {
    this.land = land;
    const meshes = land.waters.map((w) => {
      const geo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(w.rx * 1.25, 1, w.rz * 1.25);
      const mesh = new THREE.Mesh(geo, material(TINT[w.id]));
      mesh.position.set(w.x, w.level, w.z);
      mesh.renderOrder = 2;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    });
    this.vernal = meshes[land.waters.findIndex((w) => w.id === 'vernal_pool')];
  }

  update(): void {
    const w = this.land.waters.find((v) => v.id === 'vernal_pool')!;
    this.vernal.position.y = w.level - (1 - this.land.vernalFill) * (w.depth + 0.1);
    this.vernal.visible = this.land.vernalFill > 0.02;
  }
}

function material(color: number): THREE.MeshPhysicalNodeMaterial {
  const mat = new THREE.MeshPhysicalNodeMaterial({ transparent: true, depthWrite: false });
  const p = positionWorld;
  // Two drifting noise fields cross into irregular cat's-paws; they calm with distance so the far
  // water mirrors the sky instead of aliasing into stripes.
  const w1 = texture(cloudTexture(), p.xz.mul(1 / 7).add(vec2(time.mul(0.011), time.mul(0.017)))).r;
  const w2 = texture(cloudTexture(), p.zx.mul(1 / 11).sub(vec2(time.mul(0.014), time.mul(0.008)))).r;
  const calm = smoothstep(4, 60, p.distance(cameraPosition)).oneMinus();
  const frozen = smoothstep(snowLineUniform.sub(15), snowLineUniform.add(20), p.y);
  const chop = frozen.oneMinus().mul(calm.mul(0.16).add(0.02));
  mat.normalNode = transformNormalToView(normalize(vec3(w1.sub(0.5).mul(chop), 1, w2.sub(0.5).mul(chop))));
  mat.colorNode = mix(uniform(new THREE.Color(color)), vec3(0.62, 0.68, 0.74), frozen);
  mat.roughnessNode = mix(float(0.06), float(0.45), frozen);
  const edge = uv().sub(0.5).length().mul(2);
  mat.opacityNode = mix(0.9, 0.97, frozen).mul(smoothstep(1, 0.92, edge));
  mat.ior = 1.333;
  return mat;
}
