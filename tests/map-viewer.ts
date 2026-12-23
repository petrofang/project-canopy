// Opens the paper map on its own, without the 3D world, for looking at and for screenshots (see map-viewer.mjs).
import '../src/ui/style.css';
import { WatershedSim } from '../src/sim/WatershedSim';
import { TreeIndex, planForest } from '../src/nature/ForestPlan';
import { evidenceClearings, planEvidence } from '../src/nature/EvidencePlan';
import type { PlaceId } from '../src/nature/Land';
import { planTrails } from '../src/nature/Trails';
import { PaperMap } from '../src/ui/map/PaperMap';
import { HALF_EXTENT, TerrainMesh } from '../src/world/TerrainMesh';

const terrain = new TerrainMesh(new WatershedSim({ mode: 'naturalist' }));
const { land } = terrain;
const course = terrain.centerline.map((p) => ({ x: p.x, z: p.y }));
const evidence = planEvidence(land, (z) => terrain.axisX(z));
const z = -HALF_EXTENT + 4;
const station = { x: terrain.axisX(z) + 14, z };
const forest = new TreeIndex(planForest(land, [{ ...station, radius: 12 }, ...evidenceClearings(evidence)]));
const trails = planTrails(land, { station, course, evidence, trunksNear: (x, z, r) => forest.near(x, z, r).map((t) => ({ x: t.x, z: t.z, radius: 0.34 * t.scale, height: 20 * t.scale })) });

const revealed = new Set<PlaceId>(['reach', 'farm', 'falls', 'vernal', 'erratic', 'sugarbush']);
const visited = new Set<PlaceId>(['reach', 'farm', 'falls']);
const player = { x: 96, z: 120, bearing: 40, day: 3 };
const map = new PaperMap(document.querySelector('#hud')!, { land, course, trails, evidence, station }, {
  revealed: () => revealed,
  visited: () => visited,
  player: () => player,
  guided: () => location.hash === '#guided',
  onClose: () => undefined,
});
window.addEventListener('keydown', (e) => (map.isOpen ? map.key(e) : e.code === 'KeyM' && map.open()));
document.body.style.background = '#4a5a3c';
map.open();
Object.assign(window, { viewer: { map, land, trails, revealed, visited, player } });
