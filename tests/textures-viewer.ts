// Page side of the texture viewer: `viewer.flat`, `viewer.trunks`, `viewer.ground`, `viewer.decals`.
import * as THREE from 'three/webgpu';
import { attribute, positionWorld } from 'three/tsl';
import { blendGround } from '../src/world/GroundMaterial';
import { MatteMaterial } from '../src/world/MatteMaterial';
import { BARK_SIZE, DECAL_IDS, GROUND_SIZE, barkUv, decalInfo, loadTextures, textureBytes, type BarkId, type DecalId, type GroundId } from '../src/world/Textures';

const flatPane = document.querySelector<HTMLDivElement>('#flat')!;
const labels = document.querySelector<HTMLDivElement>('#labels')!;

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
document.body.appendChild(renderer.domElement);
await renderer.init();

const start = performance.now();
const set = await loadTextures('/textures/');
const loadMs = Math.round(performance.now() - start);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 200);
let scene = new THREE.Scene();

function stage(sunHeight = 0.75): void {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9bccb);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3);
  sun.position.set(-0.75, sunHeight, 0.65);
  scene.add(sun, new THREE.HemisphereLight(0xcfdcec, 0x7a6a55, 1.5));
  labels.innerHTML = '';
  flatPane.style.display = 'none';
  renderer.domElement.style.display = 'block';
}

const label = (text: string, x: number) => {
  const el = document.createElement('div');
  el.className = 'tag';
  el.textContent = text;
  el.style.left = `${x}px`;
  labels.appendChild(el);
};

/** Draws one frame twice: the first compiles pipelines, the second is what gets photographed. */
async function draw(): Promise<void> {
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);
  renderer.render(scene, camera);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/** An upright limb laid out with barkUv(). */
function trunk(id: BarkId, radius: number, height: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, height, 48, 1, true);
  const at = g.getAttribute('uv');
  for (let i = 0; i < at.count; i++) at.setXY(i, ...barkUv(id, radius, at.getX(i), at.getY(i) * height));
  return g;
}

function groundMesh(layers: GroundId[], weigh: (x: number, z: number) => number[], size = 60): THREE.Mesh {
  const g = new THREE.PlaneGeometry(size, size, 120, 120).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  const w = layers.map(() => new Float32Array(p.count));
  for (let i = 0; i < p.count; i++) weigh(p.getX(i), p.getZ(i)).forEach((v, k) => (w[k][i] = v));
  w.forEach((a, k) => g.setAttribute(`w${k}`, new THREE.BufferAttribute(a, 1)));
  const mat = new MatteMaterial();
  const nodes = blendGround({ weights: Object.fromEntries(layers.map((id, k) => [id, attribute(`w${k}`, 'float') as THREE.Node<'float'>])) });
  mat.colorNode = nodes.color;
  mat.normalNode = nodes.normal;
  return new THREE.Mesh(g, mat);
}

const viewer = {
  loadMs,
  megabytes: Math.round(textureBytes(set) / 1048576),
  missing: set.missing,
  backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',

  /** Raw albedo, each tiled 3 x 3. */
  async flat(ids: string[], kind: string): Promise<void> {
    renderer.domElement.style.display = 'none';
    labels.innerHTML = '';
    flatPane.style.display = 'grid';
    flatPane.innerHTML = '';
    for (const id of ids) {
      const url = `/textures/${kind}/${id}.webp`;
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error(`Cannot show ${url}`));
        img.src = url;
      });
      const div = document.createElement('div');
      const width = innerWidth / ids.length;
      div.style.background = `url(${url})`;
      const tile = kind === 'bark' ? Math.min(width / 3, innerHeight / 6) : Math.min(width / 3, innerHeight / 3);
      div.style.backgroundSize = `${tile}px auto`;
      div.innerHTML = `<span class="tag">${id}</span>`;
      flatPane.appendChild(div);
    }
  },

  /** Trunks at eye height, close enough to identify. */
  async trunks(ids: BarkId[], moss = false, distance = 1.7): Promise<void> {
    stage();
    const gap = 0.95;
    ids.forEach((id, i) => {
      const radius = id === 'speckled_alder' ? 0.05 : id === 'balsam_fir' ? 0.13 : Math.max(0.2, BARK_SIZE[id][0] * 0.3);
      const mat = new THREE.MeshStandardNodeMaterial();
      const nodes = set.barkNodes(id, moss ? { mossHeight: positionWorld.y } : undefined);
      mat.colorNode = nodes.color;
      mat.normalNode = nodes.normal;
      mat.roughnessNode = nodes.roughness;
      const mesh = new THREE.Mesh(trunk(id, radius, 4), mat);
      mesh.position.set((i - (ids.length - 1) / 2) * gap, 2, 0);
      scene.add(mesh);
      label(id, ((i + 0.3) * innerWidth) / ids.length);
    });
    scene.add(groundMesh(['hardwood_litter'], () => [1]));
    camera.position.set(0, moss ? 1.1 : 1.6, distance + 0.3);
    camera.lookAt(0, moss ? 0.6 : 1.55, 0);
    await draw();
  },

  /** One cover, or several meeting, seen by someone standing on it. */
  async ground(ids: GroundId[], pitch = 0.42): Promise<void> {
    stage(0.6);
    scene.add(groundMesh(ids, (x, z) => ids.map((_, k) => {
      if (ids.length === 1) return 1;
      const lane = (x + Math.sin(z * 0.8) * 0.5) / 1.6 + (ids.length - 1) / 2;
      return Math.max(0, 1 - Math.abs(Math.min(ids.length - 1, Math.max(0, lane)) - k));
    })));
    label(`${ids.join(' | ')}  (${ids.map((i) => GROUND_SIZE[i]).join(', ')} m)`, 6);
    camera.position.set(0, 1.65, 4);
    camera.lookAt(0, 1.65 - Math.tan(pitch) * 4, 0);
    await draw();
  },

  /** The atlas laid out at true size on soil. */
  async decals(on: GroundId = 'farm_soil', only?: DecalId[]): Promise<void> {
    stage(0.5);
    scene.add(groundMesh([on], () => [1]));
    const mat = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
    const nodes = set.decalNodes();
    mat.colorNode = nodes.color;
    mat.opacityNode = nodes.opacity.mul(0.95);
    mat.normalNode = nodes.normal;
    mat.roughnessNode = nodes.roughness;
    const ids = only ?? DECAL_IDS;
    let x = -0.95;
    let z = -0.62;
    for (const id of ids) {
      const { uv: [u0, v0, u1, v1], size } = decalInfo(id);
      const g = new THREE.PlaneGeometry(size[0], size[1]).rotateX(-Math.PI / 2);
      const at = g.getAttribute('uv');
      for (let i = 0; i < at.count; i++) at.setXY(i, u0 + at.getX(i) * (u1 - u0), v0 + at.getY(i) * (v1 - v0));
      const mesh = new THREE.Mesh(g, mat);
      if (x + size[0] > 0.98) {
        x = -0.95;
        z += 0.28;
      }
      mesh.position.set(x + size[0] / 2, 0.004, z);
      x += size[0] + 0.02;
      scene.add(mesh);
    }
    label(`decals on ${on}, true size`, 6);
    camera.position.set(0, 0.95, 0.12);
    camera.lookAt(0, 0, -0.22);
    await draw();
  },

  /** GPU time of a full-screen ground, in ms per frame. */
  async cost(ids: GroundId[] | null): Promise<number> {
    if (ids) await viewer.ground(ids, 0.9);
    else {
      stage();
      const plain = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0x776655 }));
      scene.add(plain);
      await draw();
    }
    const queue = (renderer.backend as unknown as { device?: GPUDeviceLike }).device?.queue;
    const batches: number[] = [];
    for (let k = 0; k < 9; k++) {
      const t = performance.now();
      for (let i = 0; i < 20; i++) renderer.render(scene, camera);
      await queue?.onSubmittedWorkDone();
      batches.push((performance.now() - t) / 20);
    }
    return batches.sort((a, b) => a - b)[4];
  },
};
interface GPUDeviceLike {
  queue: { onSubmittedWorkDone(): Promise<void> };
}

export type Viewer = typeof viewer;
Object.assign(window, { viewer });
