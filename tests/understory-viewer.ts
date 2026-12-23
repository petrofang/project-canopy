/** Contact sheets of every understory species, driven by understory-viewer.mjs. */
import * as THREE from 'three/webgpu';
import { normalViewGeometry } from 'three/tsl';
import type { FloraRecord, HabitatId, WorldQuery } from '../src/nature/types';
import type { Season } from '../src/sim/Types';
import { Atmosphere } from '../src/world/Atmosphere';
import { makeInstanced, windMaterial } from '../src/world/FoliageRenderer';
import { fbm } from '../src/world/TerrainMesh';
import { ViewDetail } from '../src/world/ViewDetail';
import { TreeGrowth, type TreeForm } from '../src/world/trees/TreeGrower';
import { barkGeometry, leafGeometry } from '../src/world/trees/TreeMesher';
import { applySeason, RENDER_TREES, speciesLooks } from '../src/world/trees/TreeMaterials';
import { placeCell } from '../src/world/understory/Placement';
import { buildPlant, triangleCount, type Detail, type Stage } from '../src/world/understory/PlantModels';
import { UnderstoryRenderer } from '../src/world/understory/UnderstoryRenderer';

const [CELL_W, CELL_H] = [400, 450];

export interface Shot {
  id: string;
  stage: Stage;
  detail?: Detail;
  /** Extra zoom toward the flower or fruit. */
  zoom?: number;
}

const container = document.getElementById('stage')!;
const sheet = document.getElementById('sheet') as HTMLCanvasElement;
const pen = sheet.getContext('2d')!;
const renderer = new THREE.WebGPURenderer({ antialias: true, trackTimestamp: true });
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, CELL_W / CELL_H, 0.005, 2600);
let atmosphere: Atmosphere;
let records = new Map<string, FloraRecord>();

const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0x5a4a36, roughness: 1 }));
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 3, 40).translate(0, 0, -0.2), new THREE.MeshStandardNodeMaterial({ color: 0x5b4c40, roughness: 1 }));
const stone = new THREE.Mesh(new THREE.SphereGeometry(0.31, 40, 24).translate(0, -0.31, 0), new THREE.MeshStandardNodeMaterial({ color: 0x77756f, roughness: 1 }));
const material = windMaterial(0);
material.normalNode = normalViewGeometry;

/** Where the telling detail is, as a fraction of the plant's height, if not at the top. */
const FOCUS: Record<string, number> = { jack_in_the_pulpit: 0.6, wild_ginger: 0.15, round_leaved_sundew: 0.12, pitcher_plant: 0.25, bunchberry: 0.85, partridgeberry: 0.5, bloodroot: 0.75 };

const onBark = (r: FloraRecord) => r.form === 'hanging_lichen' || r.form === 'bracket' || r.id === 'chaga' || r.id === 'lungwort';

async function draw(shot: Shot, x: number, y: number): Promise<number> {
  const r = records.get(shot.id)!;
  const g = buildPlant(r, shot.detail ?? 'near', shot.stage);
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const mesh = new THREE.Mesh(g, material);
  const bark = onBark(r);
  const rock = r.substrate === 'rock';
  if (r.form === 'hanging_lichen') mesh.rotation.z = Math.PI;
  scene.add(mesh);
  ground.visible = !bark && !rock;
  trunk.visible = bark;
  stone.visible = rock;
  const center = box.getCenter(new THREE.Vector3());
  if (r.form === 'hanging_lichen') center.y *= -1;
  const size = Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) * 0.95, (box.max.z - box.min.z) * 0.8);
  const zoom = shot.zoom ?? 1;
  if (zoom > 1) {
    const focus = FOCUS[r.id];
    center.y = focus === undefined ? box.max.y - size / zoom / 2.4 : focus * box.max.y;
    center.x = center.z = 0;
  }
  const d = (size / zoom / 2 / Math.tan((camera.fov * Math.PI) / 360)) * 1.12 + (zoom > 1 ? 0 : size * 0.2);
  const low = r.group === 'moss' || r.substrate === 'rock' || r.heightCm < 8;
  const pitch = bark ? 0.3 : low ? 0.85 : r.form === 'shrub_tall' ? 0.3 : 0.55;
  const yaw = 0.55;
  camera.position.set(center.x + Math.sin(yaw) * Math.cos(pitch) * d, center.y + Math.sin(pitch) * d, center.z + Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(center);
  await renderer.renderAsync(scene, camera);
  pen.drawImage(renderer.domElement, x, y, CELL_W, CELL_H);
  scene.remove(mesh);
  const triangles = triangleCount(g);
  pen.fillStyle = 'rgba(0,0,0,.55)';
  pen.fillRect(x, y + CELL_H - 40, CELL_W, 40);
  pen.fillStyle = '#eee';
  pen.font = '15px sans-serif';
  pen.fillText(`${r.name} (${shot.stage})`, x + 8, y + CELL_H - 22);
  pen.font = '12px sans-serif';
  pen.fillStyle = '#bbb';
  pen.fillText(`${r.latin} · ${shot.detail ?? 'near'} · ${triangles} tris · ${Math.round((box.max.y - box.min.y) * 100)} × ${Math.round((box.max.x - box.min.x) * 100)} cm`, x + 8, y + CELL_H - 7);
  g.dispose();
  return triangles;
}

/** Lights the scene; the valley's mist and light shafts have no place here. */
function light(at: THREE.Vector3): void {
  atmosphere.update(0.016, at);
  scene.traverse((o) => {
    if (o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o.material.blending === THREE.AdditiveBlending)) o.visible = false;
  });
}

async function init(): Promise<void> {
  renderer.setPixelRatio(1);
  renderer.setSize(CELL_W, CELL_H);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  await renderer.init();
  atmosphere = new Atmosphere(scene, renderer, []);
  atmosphere.ready = true;
  atmosphere.preset = 'cycle';
  atmosphere.phase = 0.4;
  atmosphere.cycleSeconds = 1e9;
  atmosphere.sun.castShadow = false;
  scene.add(ground, trunk, stone);
  light(new THREE.Vector3());
  // Brighter than the game, to judge shape and colour.
  renderer.toneMappingExposure *= 1.4;
}

/* ------------------------------------------------------- mocked forest floor */

const WOODS: Partial<Record<HabitatId, string[]>> = {
  hardwood: ['sugar_maple', 'american_beech', 'paper_birch', 'sugar_maple'],
  rich_cove: ['sugar_maple', 'american_elm', 'sugar_maple'],
  hemlock_ravine: ['eastern_hemlock', 'eastern_hemlock', 'paper_birch'],
  oak_ridge: ['northern_red_oak', 'white_oak'],
  spruce_fir: ['red_spruce', 'balsam_fir', 'balsam_fir', 'paper_birch'],
  krummholz: [],
};
const SPACING = 5.5;
const EXTENT = 48;
const EYE = 1.65;

class Woods implements WorldQuery {
  readonly group = new THREE.Group();
  readonly habitat: HabitatId;
  private readonly trees: ReturnType<WorldQuery['treesNear']> = [];

  constructor(habitat: HabitatId) {
    this.habitat = habitat;
    const g = new THREE.PlaneGeometry(EXTENT * 2.4, EXTENT * 2.4, 160, 160).rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const [litter, duff] = [new THREE.Color(habitat === 'alpine' ? '#77735f' : '#7d6143'), new THREE.Color('#5a4c30')];
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const [x, z] = [pos.getX(i), pos.getZ(i)];
      pos.setY(i, this.heightAt(x, z));
      c.copy(litter).lerp(duff, fbm(x * 0.6, z * 0.6)).multiplyScalar(0.75 + 0.5 * fbm(x * 3, z * 3)).toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const floor = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 }));
    floor.receiveShadow = true;
    this.group.add(floor);

    const kinds = WOODS[habitat] ?? [];
    const looks = speciesLooks();
    const stands = [...new Set(kinds)].map((id) => {
      const sk = new TreeGrowth(RENDER_TREES.find((r) => r.id === id)!.form as TreeForm, 11).growTo(0.8);
      const look = looks.get(id)!;
      return { id, height: sk.height, meshes: [makeInstanced(barkGeometry(sk, 0.02, look.barkColor, 3), look.bark, 200), makeInstanced(leafGeometry(sk, 5, 2), look.leaves, 200)], n: 0 };
    });
    const m = new THREE.Matrix4();
    const n = Math.floor(EXTENT / SPACING);
    for (let j = -n; j <= n && kinds.length; j++) {
      for (let i = -n; i <= n; i++) {
        const r = (k: number) => Math.abs(Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453) % 1;
        const [x, z] = [(i + 0.5 + (r(1) - 0.5) * 0.7) * SPACING, (j + 0.5 + (r(2) - 0.5) * 0.7) * SPACING];
        if (Math.hypot(x, z) < 1.6 || r(3) < 0.18) continue;
        const stand = stands.find((s) => s.id === kinds[Math.floor(r(4) * kinds.length)])!;
        const k = 0.75 + r(5) * 0.45;
        const y = this.heightAt(x, z) - 0.1;
        m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r(6) * 6.28), new THREE.Vector3(k, k, k));
        for (const mesh of stand.meshes) mesh.setMatrixAt(stand.n, m);
        stand.n++;
        this.trees.push({ x, y, z, height: stand.height * k, id: stand.id });
      }
    }
    for (const s of stands) for (const mesh of s.meshes) {
      mesh.count = s.n;
      // Trunks alone cast shadows here, leaving dappled light to judge the plants by.
      mesh.castShadow = mesh === s.meshes[0];
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  heightAt(x: number, z: number): number {
    return (fbm(x * 0.05 + 3, z * 0.05) - 0.5) * 6 + (fbm(x * 0.5, z * 0.5) - 0.5) * 0.3;
  }
  waterAt(): number | null {
    return null;
  }
  habitatAt(): HabitatId {
    return this.habitat;
  }
  treesNear(x: number, z: number, radius: number): ReturnType<WorldQuery['treesNear']> {
    return this.trees.filter((t) => Math.hypot(t.x - x, t.z - z) < radius);
  }
}

export interface SceneShot {
  habitat: HabitatId;
  season: Season;
  day: number;
  x?: number;
  z?: number;
  /** Eye height (m), heading and tilt (rad). */
  eye?: number;
  yaw?: number;
  pitch?: number;
  measure?: boolean;
  /** Stand in front of the nearest plant of this species instead. */
  find?: string;
}
const SEASON_PHASE: Record<Season, number> = { spring: 0.14, summer: 0.4, autumn: 0.62, winter: 0.88 };
let woods: Woods | null = null;
let understory: UnderstoryRenderer | null = null;

async function stage3d(shot: SceneShot): Promise<Record<string, unknown>> {
  document.body.classList.add('scene');
  renderer.setSize(1600, 900);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  atmosphere.sun.castShadow = true;
  atmosphere.sun.shadow.camera.layers.enable(1);
  ground.visible = trunk.visible = stone.visible = false;
  if (woods?.habitat !== shot.habitat) {
    if (woods) scene.remove(woods.group);
    if (understory) scene.remove(understory.group);
    woods = new Woods(shot.habitat);
    understory = new UnderstoryRenderer([...records.values()], woods);
    scene.add(woods.group, understory.group);
  }
  const floor = understory!;
  applySeason(SEASON_PHASE[shot.season]);
  const eye = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 2600);
  const [x, z] = [shot.x ?? 0, shot.z ?? 0];
  eye.position.set(x, woods!.heightAt(x, z) + (shot.eye ?? EYE), z);
  eye.rotation.set(shot.pitch ?? -0.35, shot.yaw ?? 0, 0, 'YXZ');
  if (shot.find) {
    const list = [...records.values()].filter((r) => r.form !== 'tree');
    const cells = Array.from({ length: 169 }, (_, k) => [(k % 13) - 6, Math.floor(k / 13) - 6]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    const site = cells.flatMap(([i, j]) => placeCell(list, woods!, i, j).plants).find((p) => list[p.species].id === shot.find);
    if (!site) return { missing: shot.find };
    const side = site.mount === 'trunk' || (site.mount === 'log' && list[site.species].form === 'bracket');
    const a = side ? site.yaw + 0.5 : site.yaw;
    const back = shot.eye ?? 0.8;
    eye.position.set(site.x + Math.sin(a) * back, site.y + back * (side ? 0.25 : 0.7), site.z + Math.cos(a) * back);
    eye.lookAt(site.x, site.y, site.z);
  }
  light(eye.position);
  const view = new ViewDetail();
  const updates: number[] = [];
  const begun = performance.now();
  let frames = 0;
  for (; frames < 400; frames++) {
    const t = performance.now();
    const changed = view.update(eye, atmosphere.lightDir);
    floor.update(view, changed, shot.season, shot.day);
    if (frames > 0) updates.push(performance.now() - t);
  }
  const planted = performance.now() - begun;
  const busy = updates.filter((u) => u > 0.3).sort((a, b) => a - b);
  await renderer.renderAsync(scene, eye);
  await renderer.renderAsync(scene, eye);
  const out: Record<string, unknown> = {
    near: floor.observables().length,
    plantsPerM2: +(floor.observables().length / (Math.PI * 81)).toFixed(2),
    firstUpdateMs: Math.round(planted - updates.reduce((a, b) => a + b, 0)),
    busyUpdates: busy.length,
    medianUpdateMs: +(busy[busy.length >> 1] ?? 0).toFixed(1),
    p95UpdateMs: +(busy[Math.floor(busy.length * 0.95)] ?? 0).toFixed(1),
  };
  const meshes = floor.group.children.filter((c) => c.visible) as THREE.InstancedMesh[];
  const seen = meshes.filter((c) => c.layers.mask === 1);
  out.draws = seen.length;
  out.shadowDraws = meshes.length - seen.length;
  out.instances = seen.reduce((n, m) => n + m.count, 0);
  out.triangles = seen.reduce((n, m) => n + (m.count * m.geometry.index!.count) / 3, 0);
  if (shot.measure) {
    // GPU timestamps of single frames; the quickest are the ones other programs left alone.
    const time = async () => {
      const runs: number[] = [];
      for (let b = 0; b < 40; b++) {
        await renderer.renderAsync(scene, eye);
        await renderer.resolveTimestampsAsync('render');
        runs.push(renderer.info.render.timestamp);
      }
      return runs.sort((a, b) => a - b)[8];
    };
    // Trees off, so their cost and overdraw don't drown the measurement.
    const stand = woods!.group.children.slice(1);
    for (const o of stand) o.visible = false;
    await time();
    const [mine, empty]: [number[], number[]] = [[], []];
    for (let k = 0; k < 3; k++) {
      floor.group.visible = true;
      mine.push(await time());
      floor.group.visible = false;
      empty.push(await time());
    }
    floor.group.visible = true;
    for (const o of stand) o.visible = true;
    out.frameMs = +Math.min(...mine).toFixed(2);
    out.understoryMs = +(Math.min(...mine) - Math.min(...empty)).toFixed(2);
    const t = performance.now();
    for (let i = 0; i < 200; i++) {
      view.invalidate();
      floor.update(view, view.update(eye, atmosphere.lightDir), shot.season, shot.day);
    }
    out.redrawMs = +((performance.now() - t) / 200).toFixed(2);
    await renderer.renderAsync(scene, eye);
  }
  return out;
}

const viewer = {
  scene: stage3d,
  ready: init(),
  load(list: FloraRecord[]): number {
    records = new Map(list.map((r) => [r.id, r]));
    return records.size;
  },
  /** Draws up to eight species, four to a row. */
  async page(shots: Shot[]): Promise<number[]> {
    pen.fillStyle = '#1c1d1a';
    pen.fillRect(0, 0, 1600, 900);
    const out: number[] = [];
    for (const [i, shot] of shots.entries()) out.push(await draw(shot, (i % 4) * CELL_W, Math.floor(i / 4) * CELL_H));
    return out;
  },
  /** Triangle counts for every species, stage and detail. */
  census(): Array<[string, Stage, number, number]> {
    const out: Array<[string, Stage, number, number]> = [];
    for (const r of records.values()) {
      if (r.form === 'tree') continue;
      for (const stage of ['leaf', 'bloom', 'fruit', 'autumn', 'winter'] as Stage[]) out.push([r.id, stage, triangleCount(buildPlant(r, 'near', stage)), triangleCount(buildPlant(r, 'far', stage))]);
    }
    return out;
  },
};
export type Viewer = typeof viewer;
(window as unknown as { viewer: Viewer }).viewer = viewer;
