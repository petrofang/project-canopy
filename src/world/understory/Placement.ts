/**
 * Where every wild understory plant stands. Pure data in, pure data out: the same cell of the same
 * world always yields the same plants, so nothing needs saving and nothing shifts between visits.
 */
import type { FloraRecord, HabitatId, WorldQuery } from '../../nature/types';
import type { Season } from '../../sim/Types';

/** Side of one placement cell (m). */
export const CELL = 5;

export type Stage = 'leaf' | 'bloom' | 'fruit' | 'autumn' | 'winter';
export type Mount = 'ground' | 'trunk' | 'stone' | 'log';

/** One plant (or small natural clump) standing somewhere. */
export interface PlantSite {
  /** Index into the records given to {@link placeCell}. */
  species: number;
  mount: Mount;
  x: number;
  y: number;
  z: number;
  /** Turn about its own axis; on a trunk or log side, the direction it faces. */
  yaw: number;
  scale: number;
  /** Extra height, so neighbours never look cloned. */
  stretch: number;
  /** Which way is up for it: the ground's slope, or the face of a stone. */
  up: [number, number, number];
  tint: [number, number, number];
  /** 0 – 1, personal order in which plants thin out with distance. */
  rank: number;
}

/** Small stones and rotting limbs that rock- and wood-dwellers need. */
export interface PropSite {
  kind: 'stone' | 'log';
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Rise of a log along its length (rad). */
  pitch: number;
  /** Half-extents of a stone; radius, radius and half-length of a log (m). */
  size: [number, number, number];
  tint: number;
}

export interface CellPlants {
  plants: PlantSite[];
  props: PropSite[];
}

type Tree = ReturnType<WorldQuery['treesNear']>[number] & { radius?: number };
type Layer = 'shrub' | 'fern' | 'herb' | 'moss' | 'fungus';
const LAYERS: Layer[] = ['shrub', 'fern', 'herb', 'moss', 'fungus'];

/** Plants per square metre in each layer, then stones and rotting limbs per cell. */
const COVER: Record<HabitatId, { density: [number, number, number, number, number]; stones: number; logs: number }> = {
  stream: { density: [0.035, 0.2, 0.55, 0.2, 0.01], stones: 0.5, logs: 0.05 },
  alder_bank: { density: [0.06, 0.26, 0.6, 0.12, 0.01], stones: 0.1, logs: 0.04 },
  meadow: { density: [0.035, 0.06, 0.6, 0.02, 0], stones: 0.05, logs: 0 },
  old_field: { density: [0.06, 0.12, 0.6, 0.12, 0.015], stones: 0.15, logs: 0.05 },
  hardwood: { density: [0.045, 0.2, 0.95, 0.16, 0.05], stones: 0.22, logs: 0.14 },
  rich_cove: { density: [0.02, 0.26, 1.15, 0.14, 0.04], stones: 0.15, logs: 0.12 },
  hemlock_ravine: { density: [0.03, 0.14, 0.65, 0.42, 0.05], stones: 0.55, logs: 0.14 },
  oak_ridge: { density: [0.08, 0.16, 0.5, 0.3, 0.05], stones: 0.6, logs: 0.1 },
  spruce_fir: { density: [0.05, 0.07, 0.75, 0.62, 0.06], stones: 0.35, logs: 0.14 },
  krummholz: { density: [0.1, 0, 0.75, 0.45, 0], stones: 0.9, logs: 0.03 },
  alpine: { density: [0.06, 0, 0.95, 0.25, 0], stones: 1.6, logs: 0 },
  bog: { density: [0.26, 0, 0.6, 0.75, 0], stones: 0, logs: 0.04 },
  beaver_pond: { density: [0.12, 0.12, 0.5, 0.4, 0], stones: 0, logs: 0.07 },
  vernal_pool: { density: [0.05, 0.26, 0.6, 0.35, 0.01], stones: 0.05, logs: 0.07 },
};

/** Members in a clump and its radius (m), by growth form and for species with habits of their own. */
const CLUMP: Record<string, [number, number, number]> = {
  rosette: [1, 5, 0.6], stalk: [2, 5, 0.7], whorl: [3, 8, 0.9], shrub_low: [2, 5, 1.1], shrub_tall: [1, 2, 1.5],
  fern_vase: [1, 4, 1.3], fern_carpet: [5, 11, 1.4], cushion: [2, 5, 0.5], carpet: [5, 11, 0.9], leafy_lichen: [2, 4, 0.4],
  gilled_mushroom: [1, 4, 0.5], coral: [1, 2, 0.3], pitcher: [1, 4, 0.7], cotton_tuft: [3, 8, 1.4], sedge_clump: [4, 9, 1.0], vine: [3, 6, 0.8],
  trout_lily: [6, 12, 1.2], spring_beauty: [4, 9, 0.9], canada_mayflower: [6, 13, 1.1], pink_ladys_slipper: [1, 3, 0.8], red_trillium: [2, 6, 1.0],
  round_leaved_sundew: [3, 7, 0.35], marsh_marigold: [2, 5, 0.9], ghost_pipe: [1, 3, 0.4], indian_cucumber_root: [2, 5, 0.9], common_juniper: [1, 2, 1.6],
  canada_goldenrod: [4, 9, 1.2], joe_pye_weed: [2, 5, 1.0], shining_clubmoss: [3, 7, 0.6], reindeer_lichen: [3, 8, 0.4],
  sphagnum_moss: [7, 13, 0.5], haircap_moss: [5, 11, 0.42], schrebers_moss: [6, 12, 0.45], stairstep_moss: [6, 12, 0.45], pincushion_moss: [2, 5, 0.4],
  bunchberry: [5, 11, 0.9], starflower: [3, 7, 0.9], wood_sorrel: [5, 11, 0.8],
};

/** Elbow room (m) around the middle of each growth form. */
const ROOM: Record<string, number> = { shrub_tall: 0.5, shrub_low: 0.26, fern_vase: 0.26, fern_carpet: 0.17, stalk: 0.1, carpet: 0.1, cushion: 0.09 };

/** Trees each bark-dweller grows on, chance per trunk, and height above the ground (m). */
const HOSTS: Record<string, { trees: RegExp; chance: number | ((foot: number, damp: boolean) => number); from: number; to: number; count: [number, number] }> = {
  old_mans_beard: { trees: /spruce|fir|tamarack|hemlock/, chance: 0.5, from: 1.3, to: 3.4, count: [2, 6] },
  // A lichen of old, broad-leaved bark in damp air: nearly every giant in the ravine and the cove, hardly a sapling anywhere.
  lungwort: { trees: /sugar_maple|red_maple|yellow_birch|beech|ash|oak|elm/, chance: (foot, damp) => Math.min(1, Math.max(0, (foot - 0.22) / 0.1)) * (damp ? 0.7 : 0.08), from: 0.6, to: 2.2, count: [3, 7] },
  tinder_conk: { trees: /birch|beech|maple/, chance: 0.08, from: 0.7, to: 3, count: [1, 3] },
  birch_polypore: { trees: /birch/, chance: 0.12, from: 0.8, to: 3.4, count: [1, 3] },
  chaga: { trees: /birch/, chance: 0.06, from: 1, to: 3, count: [1, 1] },
  turkey_tail: { trees: /oak|maple|beech|birch|chestnut|elm/, chance: 0.04, from: 0.08, to: 0.6, count: [1, 3] },
  artists_conk: { trees: /beech|maple|birch|elm|hemlock/, chance: 0.05, from: 0.15, to: 1.1, count: [1, 2] },
};
const ANY_HOST = { trees: /./, chance: 0.08, from: 0.4, to: 2, count: [1, 3] as [number, number] };

/** Where the air stays damp enough for the big leafy lichens. */
const DAMP: ReadonlySet<HabitatId> = new Set<HabitatId>(['hemlock_ravine', 'rich_cove', 'stream', 'alder_bank']);

const RARITY = [1, 1, 0.55, 0.28, 0.13, 0.06];

function hash(...n: number[]): number {
  let h = 0x811c9dc5;
  for (const v of n) {
    h = Math.imul(h ^ (v | 0), 0x01000193);
    h ^= h >>> 15;
  }
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}

function textHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Rand = (a?: number, b?: number) => number;
function random(seed: number): Rand {
  let state = seed;
  return (a = 0, b = 1) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a);
  };
}

/** Smooth noise in 0 – 1. */
function field(x: number, z: number, seed: number): number {
  const [xi, zi] = [Math.floor(x), Math.floor(z)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v] = [s(x - xi), s(z - zi)];
  const at = (i: number, j: number) => hash(xi + i, zi + j, seed) / 4294967296;
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * u;
  return top + (at(0, 1) + (at(1, 1) - at(0, 1)) * u - top) * v;
}

function layerOf(r: FloraRecord): Layer {
  if (r.form === 'shrub_low' || r.form === 'shrub_tall') return 'shrub';
  if (r.group === 'fern') return 'fern';
  if (r.group === 'fungus') return 'fungus';
  if (r.group === 'moss' || r.group === 'lichen') return 'moss';
  return 'herb';
}

const isBracket = (r: FloraRecord) => r.form === 'bracket' || (r.form === 'crust' && r.group === 'fungus');
/** Lives on standing trunks. */
const climbs = (r: FloraRecord) => r.substrate === 'bark' || (r.substrate === 'dead_wood' && isBracket(r));

interface Community {
  ground: Record<Layer, number[]>;
  trunk: number[];
  stone: number[];
  log: number[];
}
const communities = new WeakMap<readonly FloraRecord[], Map<HabitatId, Community>>();

/** The species that belong together in a habitat, sorted by what they grow on. */
function communityOf(records: readonly FloraRecord[], habitat: HabitatId): Community {
  let byHabitat = communities.get(records);
  if (!byHabitat) communities.set(records, (byHabitat = new Map()));
  let c = byHabitat.get(habitat);
  if (!c) {
    c = { ground: { shrub: [], fern: [], herb: [], moss: [], fungus: [] }, trunk: [], stone: [], log: [] };
    for (const [i, r] of records.entries()) {
      if (r.form === 'tree' || !r.habitats.includes(habitat)) continue;
      if (climbs(r)) c.trunk.push(i);
      if (r.substrate === 'dead_wood') c.log.push(i);
      else if (r.substrate === 'rock') c.stone.push(i);
      else if (r.substrate !== 'bark') c.ground[layerOf(r)].push(i);
    }
    byHabitat.set(habitat, c);
  }
  return c;
}

/** Trunk radius (m) at a height; estimated from the tree's height unless the world supplies it. */
export function trunkRadius(tree: Tree, height: number): number {
  const foot = tree.radius ?? Math.max(0.05, tree.height * (tree.id.includes('birch') ? 0.0068 : 0.0112));
  return foot * (1 - 0.8 * Math.min(1, height / Math.max(1, tree.height)));
}

/** Faces along which a fieldstone has split: outward direction and distance from the middle. */
const SPLITS = ([
  [0.12, 1, 0.08, 0.8], [0.95, 0.35, -0.2, 0.86], [-0.8, 0.45, 0.45, 0.82], [0.25, 0.3, 0.95, 0.84], [-0.35, 0.4, -0.9, 0.87], [0.75, 0.55, 0.65, 0.9], [-0.98, -0.1, -0.35, 0.92],
  [0.6, -0.3, -0.85, 0.9], [0, -1, 0, 0.85],
] as const).map(([x, y, z, d]) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l, d] as const;
});

/**
 * Distance from the middle of a unit stone to its surface, in a unit direction: a split block whose edges a few thousand
 * winters have rounded.
 */
export function stoneRadius(x: number, y: number, z: number): number {
  let near = 0;
  for (const [nx, ny, nz, d] of SPLITS) near += (Math.max(0, x * nx + y * ny + z * nz) / d) ** 14;
  return (0.97 + 0.03 * Math.sin(5.3 * x + 3.7 * z + 0.6) * Math.sin(4.9 * y + 2)) / near ** (1 / 14);
}

/** Point and outward normal on a placed stone, `lean` (rad) off vertical toward `a`. */
export function stoneSurface(s: PropSite, a: number, lean: number): { p: [number, number, number]; n: [number, number, number] } {
  const [c, k] = [Math.cos(s.yaw), Math.sin(s.yaw)];
  const at = (al: number, le: number): [number, number, number] => {
    const [dx, dy, dz] = [Math.sin(al) * Math.sin(le), Math.cos(le), Math.cos(al) * Math.sin(le)];
    const r = stoneRadius(dx, dy, dz);
    const [x, y, z] = [dx * r * s.size[0], dy * r * s.size[1], dz * r * s.size[2]];
    return [s.x + x * c + z * k, s.y + y, s.z - x * k + z * c];
  };
  const p = at(a, lean);
  const e = 0.06;
  const l = Math.max(lean, 0.08);
  const [q0, q1, q2] = [at(a, l - e), at(a, l + e), at(a - e / Math.sin(l), l)];
  const q3 = at(a + e / Math.sin(l), l);
  const u = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
  const v = [q3[0] - q2[0], q3[1] - q2[1], q3[2] - q2[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = (Math.hypot(n[0], n[1], n[2]) || 1) * (n[1] < 0 ? -1 : 1);
  return { p, n: [n[0] / len, n[1] / len, n[2] / len] };
}

/** Everything growing in one {@link CELL}-sized square; clumps may spill a little over its edge. */
export function placeCell(records: readonly FloraRecord[], world: WorldQuery, i: number, j: number): CellPlants {
  const rand = random(hash(i, j, 7919));
  const [x0, z0] = [i * CELL, j * CELL];
  const [mx, mz] = [x0 + CELL / 2, z0 + CELL / 2];
  const plants: PlantSite[] = [];
  const props: PropSite[] = [];
  const taken: Array<[number, number, number]> = [];
  const trees: Tree[] = world.treesNear(mx, mz, CELL * 0.71 + 1.5);
  const seeds = records.map((r) => textHash(r.id));
  const dry = (x: number, z: number) => world.waterAt(x, z) === null;
  const free = (x: number, z: number, room: number) =>
    trees.every((t) => Math.hypot(t.x - x, t.z - z) > trunkRadius(t, 0) + 0.1 + room * 0.5) && taken.every(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) > (tr + room) * 0.85);

  const put = (species: number, mount: Mount, p: [number, number, number], yaw: number, up: [number, number, number] = [0, 1, 0]) => {
    const k = rand(0.86, 1.14);
    const warm = rand(-0.06, 0.06);
    plants.push({ species, mount, x: p[0], y: p[1], z: p[2], yaw, scale: rand(0.78, 1.2), stretch: rand(0.9, 1.12), up, tint: [k * (1 + warm), k, k * (1 - warm)], rank: rand() });
  };

  /** Picks by abundance: rarity, and drifts where this species happens to do well. */
  const pick = (from: number[], x: number, z: number): number => {
    let total = 0;
    const weights = from.map((s) => {
      const drift = field(x / 16 + (seeds[s] % 97), z / 16 + (seeds[s] % 89), seeds[s]);
      const w = (RARITY[records[s].rarity] ?? 0.3) * (0.08 + 2.6 * Math.max(0, drift - 0.3) ** 1.5);
      total += w;
      return w;
    });
    let r = rand(0, total);
    for (let k = 0; k < from.length; k++) if ((r -= weights[k]) <= 0) return from[k];
    return from[from.length - 1];
  };

  const slope = (x: number, y: number, z: number): [number, number, number] => {
    const e = 0.25;
    const [nx, nz] = [(y - world.heightAt(x + e, z)) / e, (y - world.heightAt(x, z + e)) / e];
    const len = Math.hypot(nx, 1, nz);
    return [nx / len, 1 / len, nz / len];
  };

  const cover = COVER[world.habitatAt(mx, mz)];

  // Rotting limbs, with what feeds on them.
  if (rand() < cover.logs && dry(mx, mz)) {
    const [x, z] = [x0 + rand(1, CELL - 1), z0 + rand(1, CELL - 1)];
    const yaw = rand(0, Math.PI);
    const half = rand(0.5, 1.1);
    const r = rand(0.065, 0.12);
    const [ex, ez] = [Math.sin(yaw) * half, Math.cos(yaw) * half];
    if (dry(x + ex, z + ez) && dry(x - ex, z - ez) && free(x, z, 0.3) && free(x + ex, z + ez, 0.1) && free(x - ex, z - ez, 0.1)) {
      const [ha, hb] = [world.heightAt(x + ex, z + ez), world.heightAt(x - ex, z - ez)];
      const pitch = Math.atan2(ha - hb, half * 2);
      const log: PropSite = { kind: 'log', x, y: (ha + hb) / 2 + r * 0.55, z, yaw, pitch, size: [r, r, half], tint: rand(0.8, 1.15) };
      props.push(log);
      for (let k = -1; k <= 1; k++) taken.push([x + ex * k * 0.7, z + ez * k * 0.7, r + 0.05]);
      const { log: eaters } = communityOf(records, world.habitatAt(x, z));
      if (eaters.length) {
        const s = pick(eaters, x, z);
        const bracket = isBracket(records[s]);
        const side = rand() < 0.5 ? 1 : -1;
        for (let k = Math.round(rand(2, 5)); k > 0; k--) {
          const t = rand(-0.85, 0.85);
          const [px, py, pz] = [x + ex * t, log.y + Math.sin(pitch) * half * t, z + ez * t];
          if (bracket) {
            const out = yaw + (side * Math.PI) / 2;
            put(s, 'log', [px + Math.sin(out) * r * 0.92, py - r * 0.1, pz + Math.cos(out) * r * 0.92], out);
            plants[plants.length - 1].scale *= 0.7;
          } else {
            const across = rand(-0.4, 0.4);
            put(s, 'log', [px + Math.cos(yaw) * Math.sin(across) * r, py + Math.cos(across) * r * 0.97, pz - Math.sin(yaw) * Math.sin(across) * r], rand(0, 6.28), [Math.cos(yaw) * Math.sin(across), Math.cos(across), -Math.sin(yaw) * Math.sin(across)]);
          }
        }
      }
    }
  }

  // Small stones, with lichens on their upper faces.
  for (let n = Math.floor(cover.stones + rand()); n > 0; n--) {
    const [x, z] = [x0 + rand(0, CELL), z0 + rand(0, CELL)];
    const size = rand(0.13, 0.4) * rand(0.75, 1);
    if (!dry(x, z) || !free(x, z, size)) continue;
    const half: [number, number, number] = [size * rand(0.8, 1.2), size * rand(0.5, 0.75), size];
    const stone: PropSite = { kind: 'stone', x, y: world.heightAt(x, z) + half[1] * 0.35, z, yaw: rand(0, 6.28), pitch: 0, size: half, tint: rand(0.78, 1.12) };
    props.push(stone);
    taken.push([x, z, size * 0.9]);
    const { stone: crusts } = communityOf(records, world.habitatAt(x, z));
    if (!crusts.length || size < 0.17 || rand() < 0.15) continue;
    const s = pick(crusts, x, z);
    const count = Math.max(1, Math.round(rand(0.6, 1.3) * (size / 0.14)));
    for (let k = 0; k < count; k++) {
      const { p, n: up } = stoneSurface(stone, k * 2.4 + rand(0, 1), count === 1 ? rand(0, 0.35) : rand(0.35, 0.85));
      put(s, 'stone', p, rand(0, 6.28), up);
      plants[plants.length - 1].scale *= Math.min(1, 0.45 + size * 1.4);
    }
  }

  // Trunks rooted in this cell carry lichens and shelf fungi, facing outward.
  for (const t of trees) {
    if (Math.floor(t.x / CELL) !== i || Math.floor(t.z / CELL) !== j || t.height < 5) continue;
    const { trunk } = communityOf(records, world.habitatAt(t.x, t.z));
    for (const s of trunk) {
      const host = HOSTS[records[s].id] ?? ANY_HOST;
      const roll = rand();
      const chance = typeof host.chance === 'number' ? host.chance : host.chance(trunkRadius(t, 0), DAMP.has(world.habitatAt(t.x, t.z)));
      if (!host.trees.test(t.id) || roll > chance) continue;
      const side = rand(0, 6.28);
      const middle = rand(host.from, host.to);
      const count = Math.round(rand(...host.count));
      for (let k = 0; k < count; k++) {
        const h = Math.min(host.to, Math.max(host.from, middle + (k - (count - 1) / 2) * rand(0.18, 0.4)));
        const a = side + rand(-0.6, 0.6);
        const r = trunkRadius(t, h) * 0.97;
        put(s, 'trunk', [t.x + (t.leanX ?? 0) * h + Math.sin(a) * r, t.y + h, t.z + (t.leanZ ?? 0) * h + Math.cos(a) * r], a);
      }
    }
  }

  // Ground cover, layer by layer from the tallest, in clumps.
  const lush = 0.3 + 1.4 * field(mx / 11, mz / 11, 5);
  for (const [l, layer] of LAYERS.entries()) {
    const wanted = cover.density[l] * CELL * CELL * (layer === 'shrub' ? 0.5 + lush * 0.5 : lush) * (world.vigorAt?.(mx, mz) ?? 1);
    let left = Math.floor(wanted) + (rand() < wanted % 1 ? 1 : 0);
    for (let tries = 0; left > 0 && tries < 8; tries++) {
      let [cx, cz] = [x0 + rand(0, CELL), z0 + rand(0, CELL)];
      const near = trees[Math.floor(rand(0, trees.length))];
      if (layer === 'moss' && near && rand() < 0.4) {
        // Moss gathers on the damp rise at the foot of a tree.
        const a = rand(0, 6.28);
        const r = trunkRadius(near, 0) + 0.3;
        [cx, cz] = [near.x + Math.sin(a) * r, near.z + Math.cos(a) * r];
        if (Math.abs(cx - mx) > CELL / 2 + 0.6 || Math.abs(cz - mz) > CELL / 2 + 0.6) continue;
      }
      const from = communityOf(records, world.habitatAt(cx, cz)).ground[layer];
      if (!from.length) continue;
      const s = pick(from, cx, cz);
      const r = records[s];
      const [lo, hi, radius] = CLUMP[r.id] ?? CLUMP[r.form] ?? [1, 4, 0.7];
      const count = Math.min(left, Math.max(1, Math.round(rand(lo, hi) * (r.rarity >= 4 ? 0.6 : 1))));
      const room = r.group === 'moss' ? 0.085 : (ROOM[r.form] ?? 0.07);
      const turn = rand(0, 6.28);
      const flat = r.form === 'carpet' || r.form === 'cushion' || r.group === 'moss' || r.group === 'lichen';
      for (let k = 0; k < count; k++) {
        const a = turn + k * 2.39996;
        const d = count === 1 ? 0 : radius * Math.sqrt((k + 0.4) / count) * rand(0.8, 1.2);
        const [x, z] = [cx + Math.sin(a) * d, cz + Math.cos(a) * d];
        const water = world.waterAt(x, z);
        const ground = world.heightAt(x, z);
        if (r.substrate === 'water' ? water === null || water - ground > 0.45 : water !== null) continue;
        if (!free(x, z, room) || !r.habitats.includes(world.habitatAt(x, z))) continue;
        const up = flat || r.form === 'rosette' ? slope(x, ground, z) : ([0, 1, 0] as [number, number, number]);
        // Too steep for a small rosette to hold on.
        if (up[1] < 0.55) continue;
        put(s, 'ground', [x, ground - 0.004, z], rand(0, 6.28), up);
        taken.push([x, z, room]);
        left--;
      }
    }
  }
  return { plants, props };
}

/* ------------------------------------------------------------------ seasons */

const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];
/** First and last day of flowering, counted from the first day of spring, where the default is wrong. */
const FLOWERING: Record<string, [number, number]> = {
  beaked_hazelnut: [1, 6],
  bloodroot: [3, 9],
  dutchmans_breeches: [4, 11],
  trout_lily: [4, 11],
  spring_beauty: [3, 11],
  common_lilac: [9, 15],
  witch_hazel: [36, 45],
  canada_goldenrod: [22, 37],
  new_england_aster: [25, 40],
};

/** First and last day of flowering in a 60-day year, or null if it never flowers. */
function flowering(r: FloraRecord): [number, number] | null {
  if (!r.bloom.length) return null;
  const known = FLOWERING[r.id];
  if (known) return known;
  const order = r.bloom.map((s) => SEASONS.indexOf(s)).sort((a, b) => a - b);
  const [first, last] = [order[0], order[order.length - 1]];
  const lag = textHash(r.id) % 5;
  return first === last ? [first * 15 + 3 + lag, first * 15 + 11 + lag] : [first * 15 + 9 + lag, last * 15 + 4 + lag];
}

/**
 * What a species shows on a given day (1 – 15) of a season, or null when nothing is above ground.
 */
export function stageFor(r: FloraRecord, season: Season, dayOfSeason: number): Stage | null {
  if (!r.seasons.includes(season)) return null;
  const lag = textHash(r.id) % 4;
  if (r.group === 'moss' || r.group === 'lichen') return season === 'winter' ? 'winter' : 'leaf';
  if (r.group === 'fungus') {
    // Soft mushrooms wait for the first warm rains; conks last all year.
    if (!r.seasons.includes('winter') && season === 'summer' && dayOfSeason < 3 + lag) return null;
    return season === 'winter' ? 'winter' : 'leaf';
  }
  const woody = r.group === 'shrub';
  const day = SEASONS.indexOf(season) * 15 + dayOfSeason;
  const blooms = flowering(r);
  if (blooms && day >= blooms[0] && day <= blooms[1]) return 'bloom';
  switch (season) {
    case 'spring': {
      if (r.evergreen) return 'leaf';
      const leafOut = woody ? 5 + lag : Math.min(3 + lag, blooms ? blooms[0] - 1 : 9);
      if (dayOfSeason < leafOut) return woody ? 'winter' : null;
      // Ephemerals yellow and sink away as the canopy closes.
      return !r.seasons.includes('summer') && dayOfSeason >= 14 ? 'autumn' : 'leaf';
    }
    case 'summer':
      return blooms && day > blooms[1] + 4 && r.colors.fruit ? 'fruit' : 'leaf';
    case 'autumn':
      if (r.evergreen && !r.colors.autumn) return r.colors.fruit && blooms ? 'fruit' : 'leaf';
      if (dayOfSeason < 4 + lag) return blooms && day > blooms[1] && r.colors.fruit ? 'fruit' : 'leaf';
      return 'autumn';
    default:
      return 'winter';
  }
}
