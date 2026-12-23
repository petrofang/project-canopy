/**
 * The picture a pair of glasses makes. The narrow view is drawn into a square of its own, no larger than the round
 * field needs, then laid on the screen in one pass that puts in what lenses do: a round stop, a softer and darker
 * rim with a trace of colour, and blur for whatever stands well short of the distance focused on.
 */
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, clamp, cos, float, interleavedGradientNoise, log2, max, min, mix, perspectiveDepthToViewZ, screenCoordinate, screenSize, screenUV, sin,
  smoothstep, sqrt, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MAGNIFICATION, TRUE_FIELD } from '../nature/Optics';

const RAD = Math.PI / 180;
/** The drawn view is a little wider than the field, so its rim has something to blur into. */
const PAD = 1.05;
/** Vertical field of view (degrees) of the drawn square. */
export const LENS_FOV = (2 * Math.atan(Math.tan((TRUE_FIELD / 2) * RAD) * PAD)) / RAD;
const TAPS = 18;
const FEELERS = 6;
/** Widest blur, as a share of the drawn square's height. */
const WIDEST = 0.042;
/** Dioptres of misfocus the eye takes up by itself; the same as in Optics. */
const EYE_TAKES_UP = 1;

/**
 * Share of the screen's height that the round field fills. Strictly 8x against the naked-eye view would fill 0.78 of it;
 * a screen shows far less detail than an eye does, so the field is given nearly all the room there is.
 */
const FIELD_SHARE = 0.93;
/** How far a turn of the hand moves the view, against the naked eye's, for things to cross the screen at the same rate. */
export const lensTurn = (fov: number): number => Math.tan((TRUE_FIELD / 2) * RAD) / FIELD_SHARE / Math.tan((fov / 2) * RAD);

export class LensView {
  /** Reciprocal of the distance focused on (1/m). */
  readonly focus = uniform(1 / 60);
  /** 0 – 1 as the eye settles behind the glass and the field opens. */
  readonly open = uniform(0);
  /** Brightening, for the light a wide glass gathers. */
  readonly gain = uniform(1);
  /** Width (m) of the player's own pupil, which opens at night and lets misfocus show more. */
  readonly pupil = uniform(0.003);
  /** Where the eye sits behind the glass, off centre: the dark that swims in from one side after a jolt. */
  readonly eye = uniform(new THREE.Vector2());
  /** Height of the drawn view, one metre off. */
  private readonly spread = uniform(2 * Math.tan((LENS_FOV / 2) * RAD));
  private readonly near = uniform(0.08);
  private readonly far = uniform(4200);
  private readonly share = uniform(FIELD_SHARE);
  private readonly target: THREE.RenderTarget;
  private readonly pipeline: THREE.RenderPipeline;
  private readonly renderer: THREE.WebGPURenderer;
  private readonly size = new THREE.Vector2();

  constructor(renderer: THREE.WebGPURenderer) {
    this.renderer = renderer;
    // The same kind of target the renderer keeps for the whole screen, so every material's pipeline serves both.
    this.target = new THREE.RenderTarget(8, 8, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      samples: renderer.samples,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: true,
    });
    this.target.texture.colorSpace = THREE.ColorManagement.workingColorSpace;
    const depth = new THREE.DepthTexture(8, 8);
    depth.type = THREE.UnsignedIntType;
    this.target.depthTexture = depth;
    this.pipeline = new THREE.RenderPipeline(renderer, this.picture());
  }

  private picture(): Node<'vec4'> {
    const image = this.target.texture;
    const depth = this.target.depthTexture!;
    const { spread } = this;
    // Blur radius for a distance, as a share of the square: misfocus at the eye, times its pupil, back through the glass.
    const blurOf = (uv: Node<'vec2'>) => {
      const z = perspectiveDepthToViewZ(texture(depth, uv).r, this.near, this.far).negate();
      const dioptres = max(float(1).div(z).sub(this.focus).abs().mul(MAGNIFICATION ** 2).sub(EYE_TAKES_UP), 0);
      return min(dioptres.mul(this.pupil).div(spread.mul(2 * MAGNIFICATION)), WIDEST);
    };
    return Fn(() => {
      const p = screenUV.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1)).mul(2).div(this.share).toVar();
      const r = p.length().toVar();
      const color = vec3(0).toVar();
      const stop = mix(float(0.3), float(1), this.open).toVar();
      If(r.lessThan(stop.add(0.03)), () => {
        const uv = p.div(PAD).mul(0.5).add(0.5).toVar();
        const rim = smoothstep(0.5, 1, r).toVar();
        // Old glass is sharpest in the middle.
        const soft = rim.mul(rim).mul(0.0021).toVar();
        const own = blurOf(uv).toVar();
        const turn = interleavedGradientNoise(screenCoordinate.xy).mul(6.283).toVar();
        // Something near and out of focus spreads over sharp things beside it, so feel for it round about.
        const reach = own.toVar();
        Loop(FEELERS, ({ i }: { i: Node<'int'> }) => {
          const a = float(i).mul(2.4).add(turn);
          const d = sqrt(float(i).add(0.7).div(FEELERS)).mul(WIDEST);
          reach.assign(max(reach, min(blurOf(uv.add(vec2(cos(a), sin(a)).mul(d))), d.add(0.004)).mul(0.98)));
        });
        const wide = max(reach, soft).toVar();
        const texels = float(this.height);
        const level = log2(max(wide.mul(texels).mul(2 / Math.sqrt(TAPS)), 1)).toVar();
        const sum = vec4(texture(image, uv).level(max(level.sub(1), 0).mul(smoothstep(0, 0.002, max(own, soft)))).rgb, 1).toVar();
        If(wide.mul(texels).greaterThan(0.35), () => {
          Loop(TAPS, ({ i }: { i: Node<'int'> }) => {
            const a = float(i).mul(2.39996).add(turn);
            const d = sqrt(float(i).add(0.5).div(TAPS)).mul(wide).toVar();
            const at = uv.add(vec2(cos(a), sin(a)).mul(d)).toVar();
            const theirs = max(blurOf(at), soft);
            const w = clamp(theirs.sub(d).div(wide.mul(0.35).add(0.0004)).add(1), 0, 1).toVar();
            sum.addAssign(vec4(texture(image, at).level(level).rgb.mul(w), w));
          });
        });
        color.assign(sum.rgb.div(sum.a));
        // A trace of colour at the rim, warm outward and cool inward.
        const split = p.mul(rim).mul(0.0016);
        const here = texture(image, uv).level(float(0.5)).rgb;
        color.r.addAssign(texture(image, uv.add(split)).level(float(0.5)).r.sub(here.r).mul(rim).mul(0.8));
        color.b.addAssign(texture(image, uv.sub(split)).level(float(0.5)).b.sub(here.b).mul(rim).mul(0.8));
        const off = p.sub(this.eye).length();
        const shade = float(1).sub(smoothstep(0.35, 1.12, off).mul(0.42)).mul(float(1).sub(smoothstep(float(1), float(1.35), off)));
        color.assign(max(color, vec3(0)).mul(shade).mul(this.gain).mul(smoothstep(stop.add(0.004), stop.sub(mix(float(0.3), float(0.014), this.open)), r)).mul(smoothstep(0, 0.35, this.open)));
      });
      return vec4(color, 1);
    })() as unknown as Node<'vec4'>;
  }

  private readonly height = uniform(700);

  /** @param sharpness share of full resolution to draw at */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sharpness = 1): void {
    const { renderer, target } = this;
    renderer.getDrawingBufferSize(this.size);
    const n = Math.max(64, Math.round(this.size.y * this.share.value * PAD * sharpness));
    if (target.width !== n) target.setSize(n, n);
    this.height.value = n;
    this.spread.value = 2 * Math.tan((camera.fov / 2) * RAD);
    this.near.value = camera.near;
    this.far.value = camera.far;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    this.pipeline.render();
  }
}
