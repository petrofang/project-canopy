import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { WatershedSim } from '../sim/WatershedSim';
import { FoliageRenderer, makeInstanced } from './FoliageRenderer';
import { HALF_EXTENT, TerrainMesh, fbm, tileAt } from './TerrainMesh';
import { WaterSystem } from './WaterSystem';
import { WildlifeRenderer } from './WildlifeRenderer';

const FOG_COLOR = 0xd9b98f;
const SUN_POSITION = new THREE.Vector3(-30, 17, 8);

export type TileCallback = (x: number, z: number) => void;

export class SceneManager {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly terrain: TerrainMesh;
  readonly water: WaterSystem;
  readonly foliage: FoliageRenderer;
  readonly wildlife: WildlifeRenderer;
  backend: 'WebGPU' | 'WebGL2' = 'WebGL2';

  onTileHover: ((tile: [number, number] | null) => void) | null = null;
  onTileClick: TileCallback | null = null;

  private readonly container: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly hoverHighlight: THREE.Group;
  private readonly selectHighlight: THREE.Group;
  private hovered: [number, number] | null = null;
  private downAt: { x: number; y: number } | null = null;
  private lastTime = performance.now();
  private elapsed = 0;
  private frames = 0;
  fps = 0;
  private fpsTimer = 0;

  private constructor(container: HTMLElement, sim: WatershedSim) {
    this.container = container;
    this.renderer = new THREE.WebGPURenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(48, container.clientWidth / container.clientHeight, 0.1, 500);
    this.camera.position.set(24, 21, 30);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, -0.5, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 75;
    this.controls.maxPolarAngle = Math.PI * 0.47;

    this.scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0088);
    this.scene.background = new THREE.Color(FOG_COLOR);
    this.buildLighting();
    this.buildSky();

    this.terrain = new TerrainMesh(sim);
    this.water = new WaterSystem(sim, this.terrain);
    this.foliage = new FoliageRenderer(sim, this.terrain);
    this.wildlife = new WildlifeRenderer(sim, this.terrain);
    this.scene.add(this.terrain.mesh, this.water.group, this.foliage.group, this.wildlife.group);
    this.buildBackdrop();

    this.hoverHighlight = this.terrain.createHighlight(0xffffff, 0.16);
    this.selectHighlight = this.terrain.createHighlight(0xffc94d, 0.26);
    this.scene.add(this.hoverHighlight, this.selectHighlight);

    this.bindEvents();
  }

  static async create(container: HTMLElement, sim: WatershedSim): Promise<SceneManager> {
    const sm = new SceneManager(container, sim);
    await sm.renderer.init();
    const backend = sm.renderer.backend as unknown as { isWebGPUBackend?: boolean };
    sm.backend = backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    sm.renderer.setAnimationLoop(() => sm.frame());
    return sm;
  }

  private buildLighting(): void {
    const sun = new THREE.DirectionalLight(0xffc68a, 3.6);
    sun.position.copy(SUN_POSITION);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = -26;
    cam.right = 26;
    cam.top = 26;
    cam.bottom = -26;
    cam.near = 1;
    cam.far = 90;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 4;
    this.scene.add(sun, sun.target);

    this.scene.add(new THREE.HemisphereLight(0xb9d4ff, 0x5a4a2e, 0.85));
    const rim = new THREE.DirectionalLight(0x9fc2ff, 0.35);
    rim.position.set(20, 10, 25);
    this.scene.add(rim);
  }

  private buildSky(): void {
    const geo = new THREE.SphereGeometry(400, 32, 16);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const horizon = new THREE.Color(0xf4c690);
    const zenith = new THREE.Color(0x5d86bd);
    const sunGlow = new THREE.Color(0xffe0a8);
    const sunDir = SUN_POSITION.clone().normalize();
    const c = new THREE.Color();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      c.copy(horizon).lerp(zenith, Math.pow(Math.max(0, v.y), 0.55));
      c.lerp(sunGlow, Math.pow(Math.max(0, v.dot(sunDir)), 12) * 0.9);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -1;
    this.scene.add(sky);
  }

  /** Far meadow + misty treeline so the 16x16 site sits in a continuous valley. */
  private buildBackdrop(): void {
    const size = 220;
    const geo = new THREE.PlaneGeometry(size, size, 110, 110).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const meadow = new THREE.Color(0x8a8a48);
    const forest = new THREE.Color(0x3b5230);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const inside = Math.abs(wx) < HALF_EXTENT - 1 && Math.abs(wz) < HALF_EXTENT - 1;
      const ridge = Math.max(0, Math.hypot(wx, wz) - 40) * 0.12;
      pos.setY(i, this.terrain.heightAt(wx, wz) + ridge - (inside ? 0.6 : 0.02));
      c.copy(meadow).lerp(forest, Math.min(1, fbm(wx * 0.05, wz * 0.05) * 1.4 - 0.2 + ridge * 0.15));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const far = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    far.receiveShadow = true;
    this.scene.add(far);

    const pine = new THREE.ConeGeometry(1.4, 5, 7).translate(0, 2.5, 0);
    const trees = makeInstanced(pine, new THREE.MeshStandardMaterial({ color: 0x2f4a2c, roughness: 0.9, flatShading: true }), 420);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const tint = new THREE.Color();
    let n = 0;
    for (let i = 0; i < 2000 && n < 420; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 30 + Math.random() * 70;
      const wx = Math.cos(a) * r;
      const wz = Math.sin(a) * r;
      if (this.terrain.distanceToStream(wx, wz) < 6) continue;
      const ridge = Math.max(0, Math.hypot(wx, wz) - 40) * 0.12;
      const s = 0.7 + Math.random() * 0.9;
      m.compose(new THREE.Vector3(wx, this.terrain.heightAt(wx, wz) + ridge - 0.2, wz), q, new THREE.Vector3(s, s * (0.9 + Math.random() * 0.5), s));
      trees.setMatrixAt(n, m);
      trees.setColorAt(n, tint.setHSL(0.27 + Math.random() * 0.06, 0.3, 0.6 + Math.random() * 0.4));
      n++;
    }
    trees.count = n;
    trees.castShadow = true;
    this.scene.add(trees);
  }

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', (e) => {
      this.updatePointer(e);
      const tile = this.pick();
      if (tile?.[0] !== this.hovered?.[0] || tile?.[1] !== this.hovered?.[1]) {
        this.hovered = tile;
        if (tile) this.terrain.placeHighlight(this.hoverHighlight, tile[0], tile[1]);
        else this.hoverHighlight.visible = false;
        this.onTileHover?.(tile);
      }
    });
    el.addEventListener('pointerleave', () => {
      this.hovered = null;
      this.hoverHighlight.visible = false;
      this.onTileHover?.(null);
    });
    el.addEventListener('pointerdown', (e) => (this.downAt = { x: e.clientX, y: e.clientY }));
    el.addEventListener('pointerup', (e) => {
      if (!this.downAt || e.button !== 0) return;
      const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
      this.downAt = null;
      if (moved > 5) return;
      this.updatePointer(e);
      const tile = this.pick();
      if (tile) this.onTileClick?.(tile[0], tile[1]);
    });
    window.addEventListener('resize', () => this.resize());
  }

  private updatePointer(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }

  private pick(): [number, number] | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.terrain.mesh, false)[0];
    return hit ? tileAt(hit.point.x, hit.point.z) : null;
  }

  select(x: number, z: number): void {
    this.terrain.placeHighlight(this.selectHighlight, x, z);
  }

  /** Pushes the latest simulation state into every visual subsystem. */
  syncFromSim(): void {
    this.terrain.updateColors();
    this.water.update();
    this.foliage.update();
    this.wildlife.sync();
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private frame(): void {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;
    this.frames++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 1) {
      this.fps = Math.round(this.frames / this.fpsTimer);
      this.frames = 0;
      this.fpsTimer = 0;
    }
    const pulse = 0.2 + Math.sin(this.elapsed * 4) * 0.06;
    const fill = this.selectHighlight.getObjectByName('fill') as THREE.Mesh;
    (fill.material as THREE.MeshBasicMaterial).opacity = pulse;

    this.water.tick(dt);
    this.foliage.tick(dt, this.elapsed);
    this.wildlife.tick(dt, this.elapsed);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
