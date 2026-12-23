/** Holds the compass up in a bare clearing, in any light and at any heading; driven by compass-viewer.mjs. */
import * as THREE from 'three/webgpu';
import { Atmosphere } from '../src/world/Atmosphere';
import { Compass } from '../src/world/Compass';
import { fbm } from '../src/world/TerrainMesh';

export interface CompassShot {
  /** True heading, degrees. */
  heading?: number;
  /** Degrees above level. */
  pitch?: number;
  phase?: number;
  bezel?: number;
  adjustment?: number;
  close?: boolean;
  /** Narrows the view to study the model (vertical degrees). */
  fov?: number;
  /** Seconds since the last quick turn; short times catch the needle swinging. */
  settle?: number;
}

const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: location.search.includes('webgl') });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 4200);
scene.add(camera);

const ground = new THREE.PlaneGeometry(300, 300, 150, 150).rotateX(-Math.PI / 2);
const tints = new Float32Array(ground.attributes.position.count * 3);
for (let i = 0; i < ground.attributes.position.count; i++) {
  const [x, z] = [ground.attributes.position.getX(i), ground.attributes.position.getZ(i)];
  new THREE.Color(0x56622f).lerp(new THREE.Color(0x6b5a3e), fbm(x * 0.3, z * 0.3)).multiplyScalar(0.6 + fbm(x, z) * 0.6).toArray(tints, i * 3);
}
ground.setAttribute('color', new THREE.BufferAttribute(tints, 3));
scene.add(new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
for (let i = 0; i < 60; i++) {
  const a = i * 2.4;
  const d = 9 + i * 1.1;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 14, 9), new THREE.MeshStandardMaterial({ color: 0x5d5247, roughness: 1 }));
  trunk.position.set(Math.cos(a) * d, 7, Math.sin(a) * d);
  scene.add(trunk);
}

let atmosphere: Atmosphere;
let compass: Compass;
/** Stands in for the lamp that travels with the player's tools. */
const fill = new THREE.PointLight(0xfff1e0, 0.6, 1.5);
fill.position.set(0.42, -0.05, -0.42);
camera.add(fill);

async function show(o: CompassShot = {}) {
  const yaw = (-(o.heading ?? 0) * Math.PI) / 180;
  const pitch = ((o.pitch ?? -8) * Math.PI) / 180;
  camera.position.set(0, 1.65, 0);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  camera.fov = o.fov ?? 68;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  atmosphere.phase = o.phase ?? 0.5;
  atmosphere.update(0.016, camera.position);
  compass.up = true;
  compass.close = o.close ?? false;
  compass.free = false;
  compass.bezel = o.bezel ?? 0;
  compass.adjustment = o.adjustment ?? 0;
  const holder = { yaw: yaw + 1.2, pitch, speed: 0, position: { x: 0, z: 0 } };
  const sky = { night: atmosphere.night, daylight: atmosphere.daylight, canopy: 0, haze: (scene.fog as THREE.FogExp2).color };
  for (let t = 0; t < 3; t += 1 / 60) compass.tick(1 / 60, holder, sky);
  for (let t = 0; t < 0.25; t += 1 / 60) {
    holder.yaw = yaw + 1.2 * Math.max(0, 1 - t / 0.2);
    compass.tick(1 / 60, holder, sky);
  }
  holder.yaw = yaw;
  for (let t = 0; t < (o.settle ?? 5); t += 1 / 60) compass.tick(1 / 60, holder, sky);
  let triangles = 0;
  let meshes = 0;
  compass.root.traverse((m) => {
    const g = (m as THREE.Mesh).geometry;
    if (!g) return;
    meshes++;
    triangles += (g.index?.count ?? g.attributes.position.count) / 3;
  });
  await renderer.compileAsync(scene, camera);
  for (let i = 0; i < 2; i++) await renderer.renderAsync(scene, camera);
  return { triangles, meshes, reading: compass.reading, off: compass.off };
}

await renderer.init();
atmosphere = new Atmosphere(scene, renderer);
atmosphere.ready = true;
atmosphere.cycleSeconds = 1e9;
atmosphere.sun.castShadow = false;
compass = new Compass(camera);
Object.assign(window, { compassViewer: { show } });
