/**
 * One generation of trees beside many. On the upper edge of the hurricane slope a pure stand of paper birch came up in
 * the sunlight of 1939, all at once; just above it stands the older wood the wind left alone. The grown forest already
 * has both, blurred together. This sharpens the line between them so that a walker can see it.
 */
import type { FallenLog, Forest, GrownTree } from './Forest';
import type { Land } from './Land';
import { hash2 } from './noise';

/** Middle of the stand, from the middle of the blowdown, and its radius (m). */
export const EVEN_STAND = { dx: -2, dz: -38, radius: 15 };
/** How far (m) beyond the stand the old wood is looked after. */
const OLD_WOOD = 24;
/** Elbow room (m) between stems of eighty-odd years. */
const SPACING = 3.1;

export function tendStands(forest: Forest, land: Land): Forest {
  const p = land.place('blowdown');
  const [cx, cz, r] = [p.x + EVEN_STAND.dx, p.z + EVEN_STAND.dz, EVEN_STAND.radius];
  const inside = (t: { x: number; z: number }, margin = 0) => (t.x - cx) ** 2 + (t.z - cz) ** 2 < (r + margin) ** 2;

  const birch = (x: number, z: number, seed: number): GrownTree => {
    const k = hash2(x, z);
    return {
      id: 'paper_birch', x, y: land.height(x, z) - 0.12, z, seed, scale: 0.84 + 0.05 * k, dbhCm: 25 + 4 * hash2(z, x),
      birthYear: 1939 + Math.floor(hash2(x + 3, z) * 4), releases: [], sprout: 0, brokenTop: false, sapling: false, lean: null,
    };
  };
  const stand: GrownTree[] = [];
  const room = (x: number, z: number) => stand.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 > SPACING * SPACING);
  // Those of the right age keep their places; the gaps are filled on a loose grid.
  for (const t of forest.trees) if (inside(t) && t.birthYear >= 1938 && t.birthYear < 1953 && !t.sapling && room(t.x, t.z)) stand.push(birch(t.x, t.z, t.seed));
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      const x = cx + (i + (j % 2) * 0.5) * 2.1 + (hash2(i, j) - 0.5) * 0.9;
      const z = cz + j * 1.9 + (hash2(j, i + 40) - 0.5) * 0.9;
      if (inside({ x, z }) && room(x, z)) stand.push(birch(x, z, 900_000 + i * 31 + j));
    }
  }

  /** Uphill of the stand, where the wind did not reach: the patriarchs are there; let them be seen for what they are. */
  const old = (t: GrownTree) => t.z < cz && !inside(t) && inside(t, OLD_WOOD) && t.birthYear < 1900;
  // Its dead lie where they fell, one at a time and every way.
  const fallen = ([[-9, -23, 0.5, 62, 0.72], [7, -20.5, 2.7, 54, 0.6], [15, -27, 1.4, 70, 0.8]] as const).map(([dx, dz, angle, dbhCm, decay]): FallenLog => {
    const [x, z, length] = [cx + dx, cz + dz, 11];
    return { id: 'sugar_maple', x, z, angle, length, dbhCm, decay, y: land.height(x, z), topY: land.height(x + Math.cos(angle) * length, z + Math.sin(angle) * length), fellYear: 1985, cause: 'decay' };
  });
  return {
    ...forest,
    trees: [...forest.trees.filter((t) => !inside(t)).map((t) => (old(t) ? { ...t, dbhCm: Math.min(88, t.dbhCm * 1.5), scale: Math.min(1.12, t.scale * 1.08) } : t)), ...stand],
    snags: forest.snags.filter((s) => !inside(s, 1)),
    logs: [...fallen, ...forest.logs.filter((l) => !inside({ x: l.x + Math.cos(l.angle) * l.length * 0.5, z: l.z + Math.sin(l.angle) * l.length * 0.5 }, 1))],
  };
}
