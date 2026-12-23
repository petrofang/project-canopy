import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, clamp, float, mix, positionGeometry, positionWorld, pow, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { skyNoise } from '../../sky/SkyDome';
import { backdropHeight } from '../WildTerrain';
import type { Act, Stage } from './Stage';

const HALF = 2600;
/** Compressed height (m) of the top of the fog. */
export const FOG_TOP = 72;
const LAYERS = [-13, -8, -4, 0];
const CELLS = 150;

/**
 * Radiation fog filling the valley to the brim, seen from above at sunrise. A few sheets one below another, each fading
 * where the ground comes up through it, so shores are soft and ridges stand out as islands.
 */
export class FogSea implements Act {
  readonly group = new THREE.Group();
  private readonly clock = uniform(0);
  private readonly power = uniform(0);
  private readonly lit = uniform(new THREE.Color());
  private readonly shade = uniform(new THREE.Color());
  /** Fog so far off that it is all one brightness. */
  private readonly far = uniform(new THREE.Color());
  private readonly sun = uniform(new THREE.Vector3(0, 1, 0));
  private readonly middle = new THREE.Vector3();
  private readonly gold = new THREE.Color();
  private readonly geometry: THREE.BufferGeometry;
  private baked = false;
  private readonly bank: THREE.Mesh;

  constructor() {
    // Fine over the valley, coarse beyond it: the grid stretches toward its edges.
    const g = new THREE.PlaneGeometry(2, 2, CELLS, CELLS).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const warp = (v: number) => (v * 0.42 + v ** 5 * 0.58) * HALF;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, warp(p.getX(i)), 0, warp(p.getZ(i)));
    g.setAttribute('ground', new THREE.BufferAttribute(new Float32Array(p.count).fill(-60), 1));
    this.geometry = g;

    LAYERS.forEach((offset, k) => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
      // It makes its own distance; the valley's haze would iron it flat.
      m.fog = false;
      const top = k === LAYERS.length - 1;
      const ground = varying(attribute<'float'>('ground', 'float'));
      const at = positionWorld.xz;
      const drift = this.clock.mul(0.35);
      const swell = (uvAt: ReturnType<typeof vec2>) => {
        const a = texture(skyNoise(), uvAt.div(620).add(vec2(drift.mul(0.0011), drift.mul(-0.0006)))).r;
        const b = texture(skyNoise(), uvAt.div(230).sub(vec2(drift.mul(0.0021), drift.mul(0.0013)))).r;
        const c = texture(skyNoise(), uvAt.div(74).add(vec2(drift.mul(-0.004), drift.mul(0.003)))).b;
        return a.mul(0.55).add(b.mul(0.33)).add(c.mul(0.12));
      };
      const rough = texture(skyNoise(), positionGeometry.xz.div(620).add(vec2(drift.mul(0.0011), drift.mul(-0.0006)))).level(float(1)).r.mul(0.6).add(texture(skyNoise(), positionGeometry.xz.div(230).sub(vec2(drift.mul(0.0021), drift.mul(0.0013)))).level(float(1)).r.mul(0.4));
      m.positionNode = positionGeometry.add(vec3(0, rough.sub(0.5).mul(26), 0));
      m.colorNode = Fn(() => {
        const d = at.sub(cameraPosition.xz).length().toVar();
        const h = swell(at as unknown as ReturnType<typeof vec2>).toVar();
        // Slopes of the billows toward and away from the sun, softened with distance so the far fog lies flat.
        const e = 14;
        const hs = swell(at.add(this.sun.xz.mul(e)) as unknown as ReturnType<typeof vec2>);
        const relief = clamp(h.sub(hs).mul(9).mul(smoothstep(2400, 150, d).mul(0.85).add(0.15)).add(0.5), 0, 1);
        const light = mix(mix(this.shade, this.lit, pow(relief, 1.2)).mul(h.mul(0.7).add(0.62)), this.far, smoothstep(350, 2300, d).mul(0.9));
        const depth = float(FOG_TOP + offset).add(h.sub(0.5).mul(17)).sub(ground).toVar();
        const shore = smoothstep(0, top ? 15 : 22, depth);
        // Looking straight down there is less of it to look through than looking across.
        const away = cameraPosition.y.sub(FOG_TOP + offset).div(d.max(1)).clamp(0, 1);
        const body = mix(float(top ? 0.97 : 0.8), float(top ? 0.8 : 0.6), away);
        const far = smoothstep(HALF * 0.98, HALF * 0.55, d);
        return vec4(light, shore.mul(body).mul(this.power).mul(far));
      })();
      const mesh = new THREE.Mesh(g, m);
      mesh.name = `fog-sea-${k}`;
      mesh.position.y = FOG_TOP + offset;
      mesh.frustumCulled = false;
      mesh.renderOrder = 14 + k * 0.1;
      this.group.add(mesh);
    });
    // The fog runs on to the edge of the world: a bank that meets the sky.
    const bank = new THREE.CylinderGeometry(HALF * 1.2, HALF * 1.2, 1, 64, 6, true).translate(0, 0.5, 0);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide });
    m.fog = false;
    const high = positionGeometry.y;
    m.colorNode = vec4(this.far, smoothstep(1, 0.45, high).mul(this.power));
    this.bank = new THREE.Mesh(bank, m);
    this.bank.name = 'fog-bank';
    this.bank.frustumCulled = false;
    this.bank.renderOrder = 13.9;
    this.group.add(this.bank);
  }

  begin(stage: Stage): void {
    if (this.baked) return;
    this.baked = true;
    const p = this.geometry.attributes.position;
    const ground = this.geometry.attributes.ground as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) ground.setX(i, backdropHeight(stage.land, p.getX(i), p.getZ(i)));
    ground.needsUpdate = true;
  }

  update(stage: Stage, strength: number): void {
    this.clock.value += stage.dt;
    // Its top always stands a little above the eye's own level.
    this.bank.position.set(stage.eye.x, FOG_TOP - 60, stage.eye.z);
    this.bank.scale.y = Math.max(1, stage.eye.y - FOG_TOP + 60 + 95);
    // From inside there is no sea, only grey; let it go before the player walks down into it.
    const above = Math.min(1, Math.max(0, (stage.eye.y - FOG_TOP - 9) / 14));
    // The sun gets to work on it: it thins from about an hour after rising.
    const burnt = Math.min(1, Math.max(0, (1 - stage.progress) / 0.28));
    this.power.value = strength * above * burnt;
    this.sun.value.copy(stage.sun).setY(0).normalize();
    const day = stage.daylight;
    this.gold.setRGB(1, 0.74, 0.52).lerp(new THREE.Color(1, 0.97, 0.93), Math.min(1, Math.max(0, stage.sun.y * 3.2)));
    const k = 0.05 + day * 1.05 + stage.golden * 0.25;
    this.lit.value.copy(this.gold).multiplyScalar(k);
    this.shade.value.setRGB(0.4, 0.47, 0.62).multiplyScalar(0.06 + day * 0.78).lerp(stage.haze, 0.28);
    const flat = Math.hypot(stage.look.x, stage.look.z) || 1;
    this.far.value.copy(this.lit.value).lerp(this.shade.value, 0.32).lerp(stage.haze, 0.12);
    this.middle.set(stage.eye.x + (stage.look.x / flat) * 320, FOG_TOP + 40, stage.eye.z + (stage.look.z / flat) * 320);
  }

  end(): void {
    this.power.value = 0;
  }

  focus(out: THREE.Vector3): boolean {
    out.copy(this.middle);
    return this.power.value > 0.3;
  }
}

