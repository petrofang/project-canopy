// Stages one evidence object at a time beside a 1.7 m figure, lit like the game at mid-morning.
import * as THREE from 'three/webgpu';
import { EVIDENCE_IDS, type EvidenceId } from '../src/nature/types';
import { applyEvidenceSeason, buildEvidence } from '../src/world/evidence/EvidenceModels';
import { fbm } from '../src/world/TerrainMesh';

/** Pieces whose story depends on a slope. */
const SLOPED: Partial<Record<EvidenceId, [number, number]>> = {
  fire_scar: [0.05, 0.22], talus_slope: [0.02, -0.28], charcoal_soil: [0, -0.2], stone_wall_large: [0.08, -0.03], skid_scars: [0, -0.1], logging_road: [0, -0.12], aligned_deadfalls: [0.03, -0.05],
};

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fadb2);
scene.fog = new THREE.FogExp2(0x9fadb2, 0.004);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 500);
const sun = new THREE.DirectionalLight(0xffe9cc, 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 17, bottom: -13, near: 1, far: 90 });
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 3;
scene.add(sun, sun.target, new THREE.HemisphereLight(0xb4c4d6, 0x5a4c38, 2.1));

function figure(): THREE.Group {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3f5a78, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb98a68, roughness: 0.8 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number) => {
    const m = new THREE.Mesh(geo.translate(x, y, 0), mat);
    m.castShadow = true;
    g.add(m);
  };
  for (const x of [-0.09, 0.09]) add(new THREE.CapsuleGeometry(0.075, 0.68, 3, 8), dark, x, 0.42);
  add(new THREE.CapsuleGeometry(0.17, 0.36, 4, 10), cloth, 0, 1.13);
  for (const x of [-0.235, 0.235]) add(new THREE.CapsuleGeometry(0.05, 0.5, 3, 8), cloth, x, 1.07);
  add(new THREE.SphereGeometry(0.11, 12, 10), skin, 0, 1.59);
  return g;
}

let stage: THREE.Group | null = null;

export interface ShotOptions {
  /** Metres from the focus to the camera. */
  distance?: number;
  /** Turn around the clue from its best viewpoint (degrees). */
  orbit?: number;
  slope?: [number, number];
  phase?: number;
  seed?: number;
  human?: boolean;
  lookUp?: number;
}

async function show(id: EvidenceId, o: ShotOptions = {}) {
  if (stage) {
    scene.remove(stage);
    stage.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
  }
  stage = new THREE.Group();
  const [sx, sz] = o.slope ?? SLOPED[id] ?? [0, 0];
  const ground = (x: number, z: number) => sx * x + sz * z + (fbm(x * 0.4 + 3, z * 0.4) - fbm(3, 0)) * 0.16;
  const t0 = performance.now();
  const { object, focus, viewFrom } = buildEvidence(id, o.seed ?? 7, ground);
  const ms = performance.now() - t0;
  stage.add(object);

  const plane = new THREE.PlaneGeometry(90, 90, 180, 180).rotateX(-Math.PI / 2);
  const pos = plane.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const [x, z] = [pos.getX(i), pos.getZ(i)];
    pos.setY(i, ground(x, z));
    c.set(0x5f6a34).lerp(new THREE.Color(0x5c4e38), Math.min(1, 0.35 + fbm(x * 0.5, z * 0.5) * 0.7)).multiplyScalar(0.75 + fbm(x * 3, z * 3) * 0.5);
    c.toArray(col, i * 3);
  }
  plane.setAttribute('color', new THREE.BufferAttribute(col, 3));
  plane.computeVertexNormals();
  const floor = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  floor.receiveShadow = true;
  stage.add(floor);

  const base = Math.atan2(viewFrom.x, viewFrom.z) + THREE.MathUtils.degToRad(o.orbit ?? 0);
  const d = o.distance ?? Math.max(6, focus.radius * 1.9);
  const cx = focus.x + Math.sin(base) * d;
  const cz = focus.z + Math.cos(base) * d;
  camera.position.set(cx, ground(cx, cz) + 1.7, cz);
  camera.lookAt(focus.x, focus.y + (o.lookUp ?? 0), focus.z);
  if (o.human !== false) {
    // To the left of the clue, as seen from the camera.
    const off = Math.min(focus.radius + 0.7, d * 0.8);
    const [hx, hz] = [focus.x - Math.cos(base) * off + Math.sin(base) * 0.6, focus.z + Math.sin(base) * off + Math.cos(base) * 0.6];
    const h = figure();
    h.position.set(hx, ground(hx, hz), hz);
    h.rotation.y = base;
    stage.add(h);
  }
  scene.add(stage);
  // Sun over the camera's left shoulder, low enough to rake across the surface.
  sun.target.position.set(focus.x, focus.y, focus.z);
  sun.position.set(focus.x + Math.sin(base - 0.95) * 30, focus.y + 27, focus.z + Math.cos(base - 0.95) * 30);
  applyEvidenceSeason(o.phase ?? 0.2);

  let triangles = 0;
  let meshes = 0;
  object.traverse((m) => {
    const g = (m as THREE.Mesh).geometry;
    if (!g) return;
    meshes++;
    triangles += (g.index?.count ?? g.attributes.position.count) / 3;
  });
  document.getElementById('label')!.textContent = `${id}  ·  ${triangles} triangles, ${meshes} meshes  ·  ${d.toFixed(1)} m`;
  await renderer.compileAsync(scene, camera);
  for (let i = 0; i < 2; i++) await renderer.renderAsync(scene, camera);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  return { triangles, meshes, ms };
}

await renderer.init();
Object.assign(window, { evidence: { ids: EVIDENCE_IDS, show } });
