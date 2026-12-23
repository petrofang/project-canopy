/**
 * Stand-alone page for judging trees by eye, lit by the game's own atmosphere. Driven by
 * tests/trees-viewer.mjs, which decides what to show and takes the pictures.
 */
import * as THREE from 'three/webgpu';
import { Atmosphere, type TimePreset } from '../src/world/Atmosphere';
import { makeInstanced } from '../src/world/FoliageRenderer';
import { foliageSheet, drawSpecimen, type LeafKind } from '../src/world/trees/LeafAtlas';
import { TreeGrowth, type TreeEnv } from '../src/world/trees/TreeGrower';
import { barkGeometry, farGeometry, leafGeometry, puffGeometry } from '../src/world/trees/TreeMesher';
import { RENDER_TREES, applySeason, speciesLooks } from '../src/world/trees/TreeMaterials';

type Tier = 'near' | 'mid' | 'far' | 'puff';
interface Item {
  id: string;
  tier?: Tier;
  forest?: boolean;
  size?: number;
  seed?: number;
  x: number;
  z?: number;
  label?: string;
}
interface Shot {
  items: Item[];
  eye: [number, number, number];
  look: [number, number, number];
  fov?: number;
  /** 0 first day of spring – 1. */
  year?: number;
  time?: Exclude<TimePreset, 'cycle'>;
  human?: [number, number];
  /** 0 open sky – 1 closed canopy overhead: how far the eye has adapted to forest shade. */
  canopy?: number;
}

const FOREST: TreeEnv = { openness: 0.15, lightX: 0, lightZ: 0, neighbors: [] };
const OPEN: TreeEnv = { openness: 1, lightX: 0, lightZ: 0, neighbors: [] };

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 2600);
const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#5c6238', roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);
const atmosphere = new Atmosphere(scene, renderer, [new THREE.Vector3(0, -500, 0)]);
const shown = new THREE.Group();
scene.add(shown);
const labels = document.querySelector('#labels')!;

/** A 1.75 m walker, for scale. */
const human = new THREE.Group();
{
  const cloth = new THREE.MeshStandardNodeMaterial({ color: '#8c3a2e' });
  const skin = new THREE.MeshStandardNodeMaterial({ color: '#c39a7c' });
  const part = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true;
    human.add(mesh);
  };
  part(new THREE.CapsuleGeometry(0.17, 0.42, 4, 10), cloth, 0, 1.17);
  part(new THREE.CapsuleGeometry(0.075, 0.68, 4, 8), cloth, -0.1, 0.42);
  part(new THREE.CapsuleGeometry(0.075, 0.68, 4, 8), cloth, 0.1, 0.42);
  part(new THREE.SphereGeometry(0.115, 16, 12), skin, 0, 1.63);
  scene.add(human);
}

function grow(item: Item) {
  const look = speciesLooks().get(item.id)!;
  const g = new TreeGrowth(look.record.form, item.seed ?? 11);
  return { look, sk: g.growTo(item.size ?? 0.95, item.forest ? FOREST : OPEN) };
}

function meshes(item: Item): THREE.InstancedMesh[] {
  const { look, sk } = grow(item);
  const conifer = look.record.type === 'conifer';
  const seed = item.seed ?? 11;
  const tier = item.tier ?? 'near';
  const bare = look.farBare && look.leafAmount.value < 0.65 ? look.farBare : look.far;
  switch (tier) {
    case 'far':
      return [makeInstanced(farGeometry(sk, conifer, look.barkColor, seed), bare, 1)];
    case 'puff':
      return [makeInstanced(puffGeometry(sk, conifer, look.barkColor, seed), bare, 1)];
    case 'mid':
      return [makeInstanced(barkGeometry(sk, conifer ? 0.07 : 0.08, look.barkColor, seed), look.bark, 1), makeInstanced(leafGeometry(sk, seed, 3), look.leaves, 1)];
    default:
      return [makeInstanced(barkGeometry(sk, 0.012, look.barkColor, seed), look.bark, 1), makeInstanced(leafGeometry(sk, seed), look.leaves, 1)];
  }
}

async function show(s: Shot): Promise<void> {
  applySeason(s.year ?? 0.4);
  for (const m of [...shown.children] as THREE.InstancedMesh[]) {
    m.geometry.dispose();
    m.dispose();
    shown.remove(m);
  }
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  atmosphere.setPreset(s.time ?? 'noon');
  (atmosphere as { canopy?: number }).canopy = s.canopy ?? 0;
  camera.fov = s.fov ?? 50;
  camera.updateProjectionMatrix();
  camera.position.set(...s.eye);
  camera.lookAt(...s.look);
  camera.updateMatrixWorld();
  human.visible = !!s.human;
  if (s.human) human.position.set(s.human[0], 0, s.human[1]);
  labels.innerHTML = '';
  for (const item of s.items) {
    for (const mesh of meshes(item)) {
      mesh.count = 1;
      mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(item.x, 0, item.z ?? 0));
      const tint = 0.9 + (((item.seed ?? 11) * 37 + Math.abs(item.x) * 13) % 20) / 100;
      mesh.setColorAt(0, new THREE.Color(tint, 1, 0.98));
      mesh.castShadow = item.tier !== 'far' && item.tier !== 'puff';
      mesh.receiveShadow = true;
      shown.add(mesh);
    }
    if (item.label) {
      const p = new THREE.Vector3(item.x, 0, item.z ?? 0).project(camera);
      const el = document.createElement('span');
      el.textContent = item.label;
      el.style.left = `${((p.x + 1) / 2) * innerWidth}px`;
      el.style.top = `${Math.min(innerHeight - 40, ((1 - p.y) / 2) * innerHeight + 8)}px`;
      labels.appendChild(el);
    }
  }
  // Shadows follow a point in front of the camera, as they follow the player in the game.
  atmosphere.update(0, new THREE.Vector3(s.look[0], 0, s.look[2]));
  for (let i = 0; i < 3; i++) await renderer.renderAsync(scene, camera);
  await new Promise((r) => setTimeout(r, 120));
}

/** How much of the picture each detail tier covers, and its average colour, seen from `distance`. */
async function measure(id: string, distance: number, year: number) {
  const out: Record<string, { cover: string; rgb: number[] }> = {};
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).translate(0, 0, -400), new THREE.MeshBasicNodeMaterial({ color: '#ff00ff', fog: false }));
  scene.add(backdrop);
  ground.visible = false;
  const fog = scene.fog;
  scene.fog = null;
  const probe = document.createElement('canvas');
  probe.width = innerWidth;
  probe.height = innerHeight;
  const g = probe.getContext('2d', { willReadFrequently: true })!;
  for (const tier of ['near', 'mid', 'far', 'puff'] as Tier[]) {
    await show({ items: [{ id, tier, x: 0, forest: true }], eye: [0, 14, distance], look: [0, 14, 0], fov: 12, year });
    await renderer.renderAsync(scene, camera);
    g.drawImage(renderer.domElement, 0, 0);
    const d = g.getImageData(0, 0, probe.width, probe.height).data;
    const key = [d[0], d[1], d[2]];
    let n = 0;
    const sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - key[0]) + Math.abs(d[i + 1] - key[1]) + Math.abs(d[i + 2] - key[2]) < 60) continue;
      n++;
      for (let k = 0; k < 3; k++) sum[k] += d[i + k];
    }
    out[tier] = { cover: (n / 1000).toFixed(1), rgb: sum.map((v) => Math.round(v / Math.max(1, n))) };
  }
  scene.remove(backdrop);
  scene.fog = fog;
  ground.visible = true;
  return out;
}

/** Painted sheets and journal leaves, laid out on the page as they are stored. */
function sheets(kinds: LeafKind[], metres: number[]): number[] {
  labels.innerHTML = '';
  renderer.domElement.style.display = 'none';
  document.body.style.background = '#b9c4c9';
  document.querySelectorAll('canvas.sheet').forEach((c) => c.remove());
  return kinds.map((kind, k) => {
    const s = foliageSheet(kind, metres[k]);
    const c = document.createElement('canvas');
    c.className = 'sheet';
    c.width = s.width;
    c.height = s.height;
    c.style.cssText = `position:absolute;left:${(k % 2) * 800}px;top:${Math.floor(k / 2) * 300}px;width:600px;height:300px`;
    const g = c.getContext('2d')!;
    const img = g.createImageData(s.width, s.height);
    const src = s.mipmaps[0].data;
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        const i = ((s.height - 1 - y) * s.width + x) * 4;
        const leaf = src[i + 3] > 107;
        const v = src[i] / 127;
        img.data.set(leaf ? [v * 90, v * 125, v * 55, 255] : [95, 82, 70, src[i + 1]], (y * s.width + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
    document.body.appendChild(c);
    const j = document.createElement('canvas');
    j.className = 'sheet';
    j.width = 200;
    j.height = 300;
    j.style.cssText = `position:absolute;left:${(k % 2) * 800 + 600}px;top:${Math.floor(k / 2) * 300}px;background:#efe6cf`;
    drawSpecimen(j.getContext('2d')!, kind, 200, 300);
    document.body.appendChild(j);
    return s.coverage;
  });
}

/** Triangles per tier and growth time for every species. */
function stats() {
  return RENDER_TREES.map((r) => {
    const look = speciesLooks().get(r.id)!;
    const conifer = r.type === 'conifer';
    const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const times: number[] = [];
    let row = { bark: 0, leaves: 0, mid: 0, far: 0, puff: 0 };
    for (let k = 0; k < 5; k++) {
      const t0 = performance.now();
      const sk = new TreeGrowth(r.form, 11 + k).growTo(1, k % 2 ? FOREST : OPEN);
      const bark = tris(barkGeometry(sk, 0.012, look.barkColor, 1));
      const leaves = tris(leafGeometry(sk, 1));
      const mid = tris(leafGeometry(sk, 1, 3)) + tris(barkGeometry(sk, conifer ? 0.07 : 0.08, look.barkColor, 1));
      const far = tris(farGeometry(sk, conifer, look.barkColor, 1));
      const puff = tris(puffGeometry(sk, conifer, look.barkColor, 1));
      times.push(performance.now() - t0);
      const m = Math.max;
      row = { bark: m(row.bark, bark), leaves: m(row.leaves, leaves), mid: m(row.mid, mid), far: m(row.far, far), puff: m(row.puff, puff) };
    }
    return { id: r.id, ...row, near: row.bark + row.leaves, 'worst ms': Math.max(...times).toFixed(1), 'median ms': times.sort((a, b) => a - b)[2].toFixed(1) };
  });
}

const t0 = performance.now();
await renderer.init();
atmosphere.ready = true;
speciesLooks();
const viewer = { ready: true, buildMs: performance.now() - t0, show, sheets, stats, measure, species: RENDER_TREES.map((r) => ({ id: r.id, type: r.type, height: r.form.height, width: r.form.crownWidth, leaf: r.look.leaf, spray: r.form.spray })) };
(window as unknown as { viewer: typeof viewer }).viewer = viewer;
