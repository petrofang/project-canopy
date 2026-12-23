import { vi } from 'vitest';

// The ground's material paints textures on a canvas; the shape of the land needs none of it.
vi.mock('../src/world/GroundMaterial', async () => {
  const { MeshBasicMaterial } = await import('three/webgpu');
  return { groundMaterial: () => new MeshBasicMaterial(), wildGround: () => 0 };
});

/** The land exactly as the game lays it out, brook and all, with everything that shapes the trails. */
export async function buildValley() {
  const [{ WatershedSim }, { HALF_EXTENT, TerrainMesh }, { planEvidence, evidenceClearings }, { TreeIndex, planForest }, trails] = await Promise.all([
    import('../src/sim/WatershedSim'),
    import('../src/world/TerrainMesh'),
    import('../src/nature/EvidencePlan'),
    import('../src/nature/ForestPlan'),
    import('../src/nature/Trails'),
  ]);
  const terrain = new TerrainMesh(new WatershedSim({ mode: 'naturalist' }));
  const { land } = terrain;
  const course = terrain.centerline.map((p) => ({ x: p.x, z: p.y }));
  const evidence = planEvidence(land, (z) => terrain.axisX(z));
  const z = -HALF_EXTENT + 4;
  const station = { x: terrain.axisX(z) + 14, z };
  const forest = new TreeIndex(planForest(land, [{ ...station, radius: 12 }, ...evidenceClearings(evidence)]));
  const trunksNear = (x: number, z: number, r: number) => forest.near(x, z, r).map((t) => ({ x: t.x, z: t.z, radius: 0.34 * t.scale, height: 20 * t.scale }));
  const net = trails.planTrails(land, { station, course, evidence, trunksNear });
  return { land, course, evidence, station, trunksNear, net };
}
