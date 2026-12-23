import * as THREE from 'three/webgpu';
import { If, diffuseColor, float, lightPosition, lightViewPosition, normalView, positionView, positionViewDirection, positionWorld, renderGroup, texture, uniform, vec2 } from 'three/tsl';
import { BEAM_ANGLE, BEAM_REACH, NightVision, beamProfile, beamStrength, clearHold, nextMode, type Beam, type Hold, type TorchMode } from '../nature/NightSight';
import { TORCH_LAYER, TorchShadows } from './TorchShadows';

const WHITE = new THREE.Color(1, 0.9, 0.74);
const RED = new THREE.Color(1, 0.035, 0.012);
const BRIGHTNESS = { white: 20, red: 15 };
/** With the beam on something nearer than this (m), the eye narrows and it all looks less bright. */
const DAZZLE = 7;
const SHADOW_SIZE = 512;
/** Nearest thing (m) that throws a shadow. */
const NEAREST = 0.06;
/** The beam's shadows are redrawn every nth frame. */
const SHADOW_INTERVAL = 2;
/** Frames over which the shaders are built behind the title screen. */
const WARM_FRAMES = 4;
/** Share of light that rough surfaces throw straight back whatever way they face; thin leaves and grass more, silty water too. */
const BACKSCATTER = { solid: 0.24, leaf: 0.55, water: 0.4 };
/** Where the lens sits in the left hand, relative to the eye. */
const HAND = new THREE.Vector3(-0.27, -0.25, -0.5);
/** The hand aims to meet the line of sight this far (m) ahead. */
const AIM = 11;

/** Beam pattern across the lens: the smooth profile, faint rings from the reflector, and small flaws. */
function cookieTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size);
  const edge = Math.tan(BEAM_ANGLE);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = ((i + 0.5) / size) * 2 - 1;
      const v = ((j + 0.5) / size) * 2 - 1;
      const angle = Math.atan(Math.hypot(u, v) * edge);
      const turn = Math.atan2(v, u);
      const rings = 1 + 0.07 * Math.sin(angle * 62) * Math.exp(-angle * 3.2);
      const flaws = 1 + 0.05 * Math.sin(turn * 3 + 1.1) + 0.04 * Math.sin(turn * 7 + angle * 9) + 0.04 * Math.sin(u * 9 + 2) * Math.sin(v * 7 + 1);
      // Stored as a square root, which keeps the dim spill free of banding.
      data[j * size + i] = 255 * Math.sqrt(Math.min(1, beamProfile(angle) * rings * flaws));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const beamPower = uniform(0).setGroup(renderGroup);
const beamRight = uniform(new THREE.Vector3(1, 0, 0)).setGroup(renderGroup);
const beamUp = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
const beamForward = uniform(new THREE.Vector3(0, 0, -1)).setGroup(renderGroup);

interface LitContext {
  reflectedLight: { directDiffuse: THREE.Node<'vec3'> };
}

/**
 * Lights only what the beam falls on, and costs one comparison per pixel while switched off. Three.js
 * builds every light into every material, so the light must exist from the start; branching on a
 * uniform is what makes it nearly free until it is wanted.
 */
class TorchNode extends THREE.SpotLightNode {
  static get type(): string {
    return 'TorchNode';
  }

  private readonly cookie = texture(cookieTexture());

  setup(builder: THREE.NodeBuilder): undefined {
    If(beamPower.greaterThan(0), () => {
      const ray = positionWorld.sub(lightPosition(this.light!)).toVar();
      const along = ray.dot(beamForward).toVar();
      const distance = ray.length().toVar();
      If(along.greaterThan(distance.mul(Math.cos(BEAM_ANGLE))).and(distance.lessThan(BEAM_REACH)), () => {
        this.across = vec2(ray.dot(beamRight), ray.dot(beamUp)).div(along.mul(Math.tan(BEAM_ANGLE)));
        this.ray = ray;
        this.distance = distance;
        super.setup(builder);
      });
    });
    return undefined;
  }

  private declare across: THREE.Node<'vec2'>;
  private declare ray: THREE.Node<'vec3'>;
  private declare distance: THREE.Node<'float'>;

  setupDirect(builder: THREE.NodeBuilder): { lightColor: THREE.Node; lightDirection: THREE.Node } {
    const pattern = this.cookie.sample(this.across.mul(0.5).add(0.5)).level(float(0)).r;
    const d = this.distance;
    // Gentler than the inverse square: the eye evens out near and far.
    const fall = d.div(6).pow(1.8).add(1).reciprocal().mul(d.div(BEAM_REACH).pow(4).oneMinus());
    // Tested a little nearer the lens, or everything thin would shade itself.
    const lifted = positionWorld.sub(this.ray.div(d).mul(d.mul(0.004).add(0.05)));
    const lightColor = (this.colorNode as THREE.Node<'vec3'>).context({ shadowPositionWorld: lifted }).mul(pattern.mul(pattern)).mul(fall).toVar();
    const { directDiffuse } = (builder.context as LitContext).reflectedLight;
    const { transparent, side } = builder.material;
    const back = transparent ? BACKSCATTER.water : side === THREE.DoubleSide ? BACKSCATTER.leaf : BACKSCATTER.solid;
    directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(back / Math.PI));
    // Leaves, blades and hollow shells are often seen from behind; mirror the light so the side in view is the side lit.
    const toLens = lightViewPosition(this.light!).sub(positionView).normalize().toVar();
    const behind = normalView.dot(positionViewDirection).lessThan(0);
    const lightDirection = toLens.sub(normalView.mul(normalView.dot(toLens).mul(2).mul(float(behind)))).toVar();
    return { lightColor, lightDirection };
  }
}

class TorchLight extends THREE.SpotLight {}
TorchLight.registerNode(TorchNode);

/** The flashlight in the player's left hand: a real light with a beam pattern and shadows of its own. */
export class Flashlight {
  mode: TorchMode = 'off';
  readonly vision = new NightVision();
  private readonly light = new TorchLight(0xffffff, 0, BEAM_REACH, BEAM_ANGLE);
  private readonly shadows: TorchShadows;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly skip: readonly THREE.Object3D[];
  /** The flashlight itself, held in view. */
  readonly body = new THREE.Group();
  private readonly lens = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
  /** Smoothed direction, trailing the view as a hand does. */
  private readonly aim = new THREE.Vector3(0, 0, -1);
  private readonly beam: Beam = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1 };
  /** Eases between off (0) and on (1), so the switch never snaps. */
  private glow = 0;
  private raised = 1;
  private frame = 0;
  private iris = 1;
  private time = 0;
  private night = 0;
  /** Standing trunks near a point, so that the hand can keep the beam clear of them. */
  trunks: ((x: number, z: number, radius: number) => ReadonlyArray<{ x: number; z: number; radius: number }>) | null = null;
  /** How the light is held just now, easing toward where it should be. */
  private readonly hold: Hold = { right: HAND.x, ahead: -HAND.z };
  /** Whether shadows follow the beam (they can be paused to measure what they cost). */
  timeShadows = true;

  /**
   * @param skip things too large or too near to cast shadows in the beam
   * @param extras meshes that only cast shadows in the beam
   */
  constructor(scene: THREE.Scene, camera: THREE.Camera, skip: readonly THREE.Object3D[], extras: readonly THREE.InstancedMesh[]) {
    this.scene = scene;
    this.camera = camera;
    this.skip = skip;
    this.shadows = new TorchShadows(extras);
    const { shadow } = this.light;
    // Never switched off: three.js would rebuild every material.
    this.light.castShadow = true;
    shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    // Close to the lens: a trunk cut through by this plane would let the light past in a dead straight slice.
    shadow.camera.near = NEAREST;
    shadow.camera.layers.set(TORCH_LAYER);
    // The same few centimetres as ever, in a depth that is spread out from the nearest thing it holds.
    shadow.bias = -0.0013 * NEAREST;
    shadow.normalBias = 0.035;
    // The lens is as wide as a coin, not a point: edges are soft.
    shadow.radius = 2.6;
    shadow.autoUpdate = false;
    scene.add(this.light, this.light.target, this.shadows.group);
    this.buildBody();
    this.body.scale.setScalar(0.85);
    camera.add(this.body);
    this.shadows.scan(scene, skip);
    this.shadows.prime();
  }

  private buildBody(): void {
    const metal = new THREE.MeshStandardMaterial({ color: 0x6b7178, roughness: 0.45, metalness: 0.3 });
    metal.depthTest = this.lens.depthTest = false;
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, z: number, order: number) => {
      const mesh = new THREE.Mesh(geo.rotateX(-Math.PI / 2), m);
      mesh.position.z = z;
      mesh.renderOrder = order;
      this.body.add(mesh);
    };
    // Drawn far to near, since tools ignore depth.
    add(new THREE.CylinderGeometry(0.031, 0.031, 0.006, 20), this.lens, -0.004, 999);
    add(new THREE.CylinderGeometry(0.034, 0.022, 0.05, 20), metal, 0.025, 1000);
    add(new THREE.CylinderGeometry(0.019, 0.019, 0.17, 16), metal, 0.13, 1001);
  }

  /** The next press of the switch. */
  cycle(): TorchMode {
    this.mode = nextMode(this.mode);
    return this.mode;
  }

  get on(): boolean {
    return this.mode !== 'off';
  }

  /** How strongly the beam falls on a point, 0 to 1, whatever its colour. For eyeshine and seeing. */
  beamHits(x: number, y: number, z: number): number {
    return this.on ? beamStrength(this.beam, x, y, z) : 0;
  }

  /** How much the light would alarm an animal at a point, 0 to 1. Most hardly notice red. */
  alarms(x: number, y: number, z: number): number {
    return this.beamHits(x, y, z) * (this.mode === 'red' ? 0.12 : 1);
  }

  /** Multiplier for the scene's exposure: the eye opens in the dark, and narrows behind a white beam. */
  get exposure(): number {
    return this.vision.exposure * (this.mode === 'white' ? 1 - 0.15 * this.glow * this.night : 1);
  }

  /**
   * @param walk 0 (standing) to 1 (walking) and beyond
   * @param night 0 (day) to 1
   * @param firelight 0 to 1, light at the player's feet that keeps the eye from adapting
   * @param ahead metres to the ground along the line of sight
   */
  update(dt: number, walk: number, night: number, firelight: number, ahead: number): void {
    this.time += dt;
    this.night = night;
    this.vision.update(dt, night * (1 - firelight), this.mode);
    this.glow += ((this.on ? 1 : 0) - this.glow) * (1 - Math.exp(-dt * 28));
    if (!this.on && this.glow < 0.01) this.glow = 0;

    const warming = this.frame < WARM_FRAMES;
    this.raised = warming ? 1 : this.raised + ((this.on ? 1 : 0) - this.raised) * (1 - Math.exp(-dt * 9));
    this.pose(dt, walk);

    if (this.on) {
      // Daylight drowns a flashlight; the game's exposure alone would not.
      this.light.color.copy(this.mode === 'red' ? RED : WHITE);
      this.lens.color.copy(this.light.color).multiplyScalar(this.mode === 'red' ? 2.5 : 6);
    }
    this.iris += (THREE.MathUtils.clamp(ahead / DAZZLE, 0.4, 1) - this.iris) * (1 - Math.exp(-dt * 3));
    this.light.intensity = (this.light.color.equals(RED) ? BRIGHTNESS.red : BRIGHTNESS.white) * this.glow * this.iris * (0.12 + 0.88 * night);
    beamPower.value = this.light.intensity;

    if (warming) this.light.shadow.needsUpdate = true;
    else if (this.glow > 0 && this.timeShadows) {
      this.shadows.update(dt, this.light.position, beamForward.value, this.scene, this.skip);
      // On the frames when the sun's or moon's shadows rest.
      if (this.frame % SHADOW_INTERVAL === 1) this.light.shadow.needsUpdate = true;
    }
    this.frame++;
  }

  /** Moves the hand: it trails the view, trembles a little, and swings with each step. */
  private pose(dt: number, walk: number): void {
    const t = this.time;
    const m = this.camera.matrixWorld;
    const eye = new THREE.Vector3().setFromMatrixPosition(m);
    const view = new THREE.Vector3().setFromMatrixColumn(m, 2).negate();
    const lag = 1 - Math.exp(-dt * 13);
    this.aim.lerp(view, this.glow < 0.05 || this.aim.dot(view) < 0.2 ? 1 : lag).normalize();

    const sway = new THREE.Vector3(
      Math.sin(t * 0.9) * 0.004 + Math.sin(t * 2.3 + 1) * 0.002 + Math.cos(t * 4.5) * 0.016 * walk,
      Math.sin(t * 1.1 + 2) * 0.004 + Math.sin(t * 2.9) * 0.002 + Math.sin(t * 9) * 0.011 * walk,
      0,
    );
    const hand = HAND.clone();
    const want: Hold = { right: HAND.x, ahead: -HAND.z };
    if (this.on && this.trunks) {
      const flat = Math.hypot(view.x, view.z) || 1;
      const [fx, fz] = [view.x / flat, view.z / flat];
      clearHold(this.trunks(eye.x, eye.z, 3).map((q) => ({ right: (q.z - eye.z) * fx - (q.x - eye.x) * fz, ahead: (q.x - eye.x) * fx + (q.z - eye.z) * fz, radius: q.radius })), want);
    }
    const ease = 1 - Math.exp(-dt * 7);
    this.hold.right += (want.right - this.hold.right) * ease;
    this.hold.ahead += (want.ahead - this.hold.ahead) * ease;
    hand.x = this.hold.right;
    hand.z = -this.hold.ahead;
    hand.x += Math.cos(t * 4.5 + 1) * 0.012 * walk;
    hand.y += Math.sin(t * 9 + 1) * 0.012 * walk - (1 - this.raised) * 0.4;
    this.body.position.copy(hand);
    hand.y += (1 - this.raised) * 0.4;
    const lens = hand.applyMatrix4(m);

    const right = new THREE.Vector3().setFromMatrixColumn(m, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(m, 1);
    const dir = eye.addScaledVector(this.aim, AIM).sub(lens).normalize().addScaledVector(right, sway.x).addScaledVector(up, sway.y).normalize();
    this.light.position.copy(lens);
    this.light.target.position.copy(lens).add(dir);
    this.light.updateMatrixWorld();
    this.light.target.updateMatrixWorld();
    beamForward.value.copy(dir);
    beamRight.value.crossVectors(dir, up).normalize();
    beamUp.value.crossVectors(beamRight.value, dir);
    this.body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir.clone().transformDirection(this.camera.matrixWorldInverse));
    Object.assign(this.beam, { x: lens.x, y: lens.y, z: lens.z, dx: dir.x, dy: dir.y, dz: dir.z });
  }
}