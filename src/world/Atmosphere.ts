import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { fbm } from './TerrainMesh';

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

const SKY_SCALE = 1500;
const SHAFTS = 10;
const MIST_PUFFS = 70;
const ENV_REFRESH_PHASE = 0.012;
const RAIN_DROPS = 2200;
const RAIN_RADIUS = 22;

export type TimePreset = 'cycle' | 'dawn' | 'noon' | 'dusk' | 'night';
const PRESET_PHASE: Record<Exclude<TimePreset, 'cycle'>, number> = { dawn: 0.27, noon: 0.5, dusk: 0.72, night: 0.97 };

const C = {
  sunLow: new THREE.Color(0xff8848),
  sunGolden: new THREE.Color(0xffc489),
  sunHigh: new THREE.Color(0xfff3e2),
  moon: new THREE.Color(0x8ea4cf),
  fogNight: new THREE.Color(0x182233),
  fogDay: new THREE.Color(0x9fadb2),
  fogGolden: new THREE.Color(0xc29f7b),
  hemiSkyNight: new THREE.Color(0x3d4f78),
  hemiSkyDay: new THREE.Color(0xc3ccc4),
  /** Light filtered through leaves: what fills the shade inside a forest. */
  canopy: new THREE.Color(0xb9c48a),
  hemiGround: new THREE.Color(0x5c4c34),
};

function shaftTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 256);
  for (let y = 0; y < 256; y++) {
    const v = y / 255;
    const along = Math.sin(v * Math.PI) ** 1.5 * (0.4 + 0.6 * v);
    for (let x = 0; x < 64; x++) {
      const u = (x / 63) * 2 - 1;
      const across = Math.exp(-u * u * 3.5);
      const a = along * across * 255;
      const i = (y * 64 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mistTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 2 - 1;
      const v = (y / size) * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      const n = fbm(x * 0.06, y * 0.06);
      const a = Math.max(0, 1 - r) ** 1.6 * (0.5 + n * 0.8);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.min(255, a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sky, sun/moon, fog, image-based lighting, light shafts and valley mist on a day/night cycle.
 * `phase` is 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset.
 */
export class Atmosphere {
  phase = 0.7;
  preset: TimePreset = 'cycle';
  /** Real seconds per full day. */
  cycleSeconds = 420;
  /** 0 (night) – 1 (full day). */
  daylight = 1;
  /** 0 – 1, strongest at sunrise/sunset. */
  golden = 0;
  /** Set once the renderer is initialized; PMREM baking needs a live GPU context. */
  ready = false;
  readonly sun: THREE.DirectionalLight;
  /** Direction toward the active light (sun or moon). */
  readonly lightDir = new THREE.Vector3();

  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGPURenderer;
  private readonly sky: SkyMesh;
  private readonly envSky: SkyMesh;
  private readonly envScene = new THREE.Scene();
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.RenderTarget | null = null;
  private lastEnvPhase = -1;
  private readonly hemi: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly stars: THREE.Points;
  private readonly shafts: THREE.Mesh[] = [];
  private readonly shaftAnchors: THREE.Vector3[] = [];
  private readonly mist: THREE.Sprite[] = [];
  private readonly sunDir = new THREE.Vector3();
  private readonly sunColor = new THREE.Color();
  private storm = 0;
  private time = 0;
  private readonly rain: THREE.InstancedMesh;
  private readonly rainDrops: Float32Array;
  /** 0 (open sky) – 1 (closed canopy) above the viewer. */
  canopy = 0;
  /** 0–1 lightning flash level, decays quickly. */
  flash = 0;

  constructor(scene: THREE.Scene, renderer: THREE.WebGPURenderer, mistAnchors: THREE.Vector3[]) {
    this.scene = scene;
    this.renderer = renderer;

    this.sky = new SkyMesh();
    this.sky.scale.setScalar(SKY_SCALE);
    this.configureSky(this.sky);
    scene.add(this.sky);
    this.envSky = new SkyMesh();
    this.envSky.scale.setScalar(50);
    this.configureSky(this.envSky);
    this.envSky.showSunDisc.value = 0;
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -55;
    cam.right = 55;
    cam.top = 55;
    cam.bottom = -55;
    cam.near = 1;
    cam.far = 260;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xa6bcd6, 0x463a28, 0.8);
    scene.add(this.hemi);
    this.fog = new THREE.FogExp2(0xc9a681, 0.009);
    scene.fog = this.fog;
    scene.background = new THREE.Color(0x000000);

    const starPos: number[] = [];
    for (let i = 0; i < 1600; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      if (u < 0.05) continue;
      starPos.push(Math.cos(a) * r * 3600, u * 3600, Math.sin(a) * r * 3600);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(this.stars);

    const shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      opacity: 0,
    });
    for (let i = 0; i < SHAFTS; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shaftMat);
      m.matrixAutoUpdate = false;
      m.renderOrder = 20;
      this.shafts.push(m);
      this.shaftAnchors.push(new THREE.Vector3((Math.random() - 0.5) * 70, 0, (Math.random() - 0.5) * 70));
      scene.add(m);
    }

    const mistTex = mistTexture();
    for (let i = 0; i < MIST_PUFFS; i++) {
      const anchor = mistAnchors[Math.floor((i / MIST_PUFFS) * mistAnchors.length)] ?? new THREE.Vector3();
      const mat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, depthWrite: false, opacity: 0, color: 0xffffff });
      const s = new THREE.Sprite(mat);
      const size = 14 + Math.random() * 18;
      s.scale.set(size * 1.8, size * 0.35, 1);
      s.position.copy(anchor).add(new THREE.Vector3((Math.random() - 0.5) * 10, 0.6 + Math.random() * 1.5, (Math.random() - 0.5) * 10));
      s.userData.base = s.position.clone();
      s.userData.drift = Math.random() * Math.PI * 2;
      s.renderOrder = 15;
      this.mist.push(s);
      scene.add(s);
    }

    const drop = new THREE.PlaneGeometry(0.012, 0.6);
    const crossed = drop.clone().rotateY(Math.PI / 2);
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([...drop.toNonIndexed().attributes.position.array, ...crossed.toNonIndexed().attributes.position.array], 3),
    );
    this.rain = new THREE.InstancedMesh(
      dropGeo,
      new THREE.MeshBasicMaterial({ color: 0xa8b4bf, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
      RAIN_DROPS,
    );
    this.rain.frustumCulled = false;
    this.rain.count = 0;
    this.rainDrops = new Float32Array(RAIN_DROPS * 3);
    for (let i = 0; i < RAIN_DROPS; i++) {
      this.rainDrops.set([(Math.random() - 0.5) * 2 * RAIN_RADIUS, Math.random() * 18, (Math.random() - 0.5) * 2 * RAIN_RADIUS], i * 3);
    }
    scene.add(this.rain);
    this.update(0, new THREE.Vector3(30, 20, 30));
  }

  private configureSky(sky: SkyMesh): void {
    sky.turbidity.value = 7;
    sky.rayleigh.value = 1.6;
    sky.mieCoefficient.value = 0.006;
    sky.mieDirectionalG.value = 0.82;
    sky.cloudCoverage.value = 0.38;
    sky.cloudDensity.value = 0.45;
  }

  setPreset(preset: TimePreset): void {
    this.preset = preset;
    if (preset !== 'cycle') this.phase = PRESET_PHASE[preset];
  }

  /** 0–1 storm darkness (thunderstorms in the simulation). */
  setStorm(amount: number): void {
    this.storm = amount;
  }

  /** 0 (day) – 1 (deep night) for nocturnal effects. */
  get night(): number {
    return 1 - smooth(-0.12, 0.05, this.sunDir.y);
  }

  update(dt: number, cameraPos: THREE.Vector3): void {
    this.time += dt;
    if (this.preset === 'cycle') this.phase = (this.phase + dt / this.cycleSeconds) % 1;
    const theta = (this.phase - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(theta), Math.sin(theta) * 0.9, 0.35).normalize();
    const e = this.sunDir.y;
    this.daylight = smooth(-0.1, 0.22, e);
    this.golden = smooth(-0.04, 0.06, e) * (1 - smooth(0.2, 0.45, e));

    const isSun = e > -0.04;
    if (isSun) {
      this.lightDir.copy(this.sunDir);
      if (e < 0.12) this.sunColor.copy(C.sunLow).lerp(C.sunGolden, smooth(-0.04, 0.12, e));
      else this.sunColor.copy(C.sunGolden).lerp(C.sunHigh, smooth(0.12, 0.6, e));
      this.sun.intensity = smooth(-0.04, 0.08, e) * (2.4 + 0.9 * Math.min(1, e)) * (1 - this.storm * 0.65);
    } else {
      this.lightDir.set(-this.sunDir.x, -this.sunDir.y, this.sunDir.z).normalize();
      this.sunColor.copy(C.moon);
      this.sun.intensity = 0.95 * smooth(0.02, 0.2, this.lightDir.y) * (1 - this.storm * 0.8);
    }
    this.sun.color.copy(this.sunColor);
    this.sun.target.position.copy(cameraPos).setY(cameraPos.y - 2);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.lightDir, 120);

    this.hemi.color.copy(C.hemiSkyNight).lerp(C.hemiSkyDay, this.daylight);
    this.hemi.groundColor.copy(C.hemiGround).multiplyScalar(0.45 + 0.55 * this.daylight);
    this.hemi.color.lerp(C.canopy, this.canopy * 0.7 * this.daylight);
    this.hemi.intensity = (0.32 + (0.62 + 0.75 * this.canopy) * this.daylight) * (1 - this.storm * 0.3);

    this.fog.color.copy(C.fogNight).lerp(C.fogDay, this.daylight).lerp(C.fogGolden, this.golden * 0.7);
    if (this.storm > 0) this.fog.color.lerp(new THREE.Color(0x6d7479).multiplyScalar(0.3 + 0.7 * this.daylight), this.storm * 0.7);
    this.fog.density = 0.0011 + 0.0009 * (1 - this.daylight) + 0.0011 * this.golden + 0.008 * this.storm;

    for (const sky of [this.sky, this.envSky]) {
      sky.sunPosition.value.copy(this.sunDir);
      sky.rayleigh.value = 1.2 + this.golden * 1.4;
      sky.turbidity.value = 6 + this.golden * 4 + this.storm * 8;
      sky.cloudCoverage.value = 0.38 + this.storm * 0.5;
    }
    this.sky.position.copy(cameraPos);
    this.sky.visible = this.daylight > 0.001 || this.golden > 0;
    (this.stars.material as THREE.PointsMaterial).opacity = this.night * (1 - this.storm) * 0.85;
    this.stars.position.copy(cameraPos);

    this.updateShafts(cameraPos);
    this.updateMist(dt);
    this.updateRain(dt, cameraPos);
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3.5);
      this.hemi.intensity += this.flash * 3;
    }

    // Midday sun is HDR-bright; pull exposure down so the valley doesn't wash out.
    const high = smooth(0.25, 0.8, e);
    // Under trees the eye opens up, and leaves hide the blue sky that would otherwise tint the shade.
    this.renderer.toneMappingExposure = (0.62 - 0.2 * high + 0.3 * (1 - this.daylight)) * (1 + 0.55 * this.canopy * this.daylight);
    this.scene.environmentIntensity = (0.08 + 0.2 * this.daylight - 0.06 * high) * (1 - 0.65 * this.canopy);
    (this.scene.background as THREE.Color).copy(this.fog.color);
    if (this.ready && (Math.abs(this.phase - this.lastEnvPhase) > ENV_REFRESH_PHASE || this.lastEnvPhase < 0)) this.refreshEnvironment();
  }

  private refreshEnvironment(): void {
    try {
      const next = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
      this.envTarget?.dispose();
      this.envTarget = next;
      this.scene.environment = next.texture;
      this.lastEnvPhase = this.phase;
    } catch (err) {
      console.warn('Environment map unavailable', err);
      this.lastEnvPhase = this.phase;
    }
  }

  private updateShafts(cameraPos: THREE.Vector3): void {
    const strength = this.golden * smooth(-0.02, 0.05, this.sunDir.y) * (1 - this.storm);
    const mat = this.shafts[0].material as THREE.MeshBasicMaterial;
    mat.opacity = strength * 0.055;
    mat.color.copy(this.sunColor);
    const axis = this.lightDir;
    const x = new THREE.Vector3();
    const z = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const basis = new THREE.Matrix4();
    this.shafts.forEach((s, i) => {
      s.visible = strength > 0.01;
      if (!s.visible) return;
      const anchor = this.shaftAnchors[i].clone().add(cameraPos).setY(cameraPos.y - 1.5);
      const length = 90;
      const center = anchor.clone().addScaledVector(axis, length * 0.45);
      toCam.copy(cameraPos).sub(center).normalize();
      x.crossVectors(axis, toCam).normalize();
      z.crossVectors(x, axis).normalize();
      const width = 4 + (i % 4) * 2.5 + Math.sin(this.time * 0.2 + i) * 0.8;
      basis.makeBasis(x.multiplyScalar(width), axis.clone().multiplyScalar(length), z);
      basis.setPosition(center);
      s.matrix.copy(basis);
      s.matrixWorldNeedsUpdate = true;
    });
  }

  private updateRain(dt: number, cameraPos: THREE.Vector3): void {
    if (this.storm <= 0) {
      this.rain.count = 0;
      return;
    }
    const m = new THREE.Matrix4();
    const d = this.rainDrops;
    for (let i = 0; i < RAIN_DROPS; i++) {
      d[i * 3 + 1] -= dt * 14;
      if (d[i * 3 + 1] < -2) d[i * 3 + 1] += 20;
      // Wrap drops in a box around the viewer so rain always surrounds you.
      const x = ((((d[i * 3] - cameraPos.x) % (RAIN_RADIUS * 2)) + RAIN_RADIUS * 3) % (RAIN_RADIUS * 2)) - RAIN_RADIUS + cameraPos.x;
      const z = ((((d[i * 3 + 2] - cameraPos.z) % (RAIN_RADIUS * 2)) + RAIN_RADIUS * 3) % (RAIN_RADIUS * 2)) - RAIN_RADIUS + cameraPos.z;
      m.makeTranslation(x + d[i * 3 + 1] * 0.06, cameraPos.y - 3 + d[i * 3 + 1], z);
      this.rain.setMatrixAt(i, m);
    }
    this.rain.count = Math.floor(RAIN_DROPS * this.storm);
    this.rain.instanceMatrix.needsUpdate = true;
  }

  private updateMist(dt: number): void {
    const amount = (0.25 + 0.75 * Math.max(this.golden, 1 - this.daylight)) * (1 - this.daylight * 0.55) + this.storm * 0.3;
    const tint = this.fog.color.clone().lerp(new THREE.Color(0xffffff), 0.25 * this.daylight);
    for (const s of this.mist) {
      const mat = s.material as THREE.SpriteMaterial;
      mat.opacity = Math.min(0.32, amount * 0.22);
      mat.color.copy(tint);
      s.userData.drift += dt * 0.05;
      const base = s.userData.base as THREE.Vector3;
      s.position.set(base.x + Math.sin(s.userData.drift) * 4, base.y + Math.sin(s.userData.drift * 1.7) * 0.3, base.z + Math.cos(s.userData.drift * 0.8) * 4);
    }
  }
}
