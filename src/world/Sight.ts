import { ENOUGH, firstScreen, shareSeen, type CrownProfile, type Screen } from '../nature/Sightline';
import type { Landscape } from './Landscape';
import type { TerrainMesh } from './TerrainMesh';
import { speciesLooks } from './trees/TreeMaterials';
import type { TreeRenderer } from './trees/TreeRenderer';
import type { UnderstoryRenderer } from './understory/UnderstoryRenderer';

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Trees are gathered along the line in steps of this length (m), and this far to each side. */
const STEP = 18;
const ASIDE = 9;

/** What stands between the eye and a thing: the lie of the land, trunks and leaves. */
export class Sight {
  private readonly terrain: TerrainMesh;
  private readonly landscape: Landscape;
  private readonly planted: TreeRenderer;
  private readonly shrubs: UnderstoryRenderer;

  constructor(terrain: TerrainMesh, landscape: Landscape, planted: TreeRenderer, shrubs: UnderstoryRenderer) {
    this.terrain = terrain;
    this.landscape = landscape;
    this.planted = planted;
    this.shrubs = shrubs;
  }

  /** Trees near a line across the ground, in no particular order. */
  private screens(eye: Point, dx: number, dz: number, length: number): Screen[] {
    const out: Screen[] = [];
    const looks = speciesLooks();
    const { trees, forest } = this.landscape;
    for (let from = 0; from < length; from += STEP) {
      const to = Math.min(length, from + STEP);
      const mid = (from + to) / 2;
      for (const t of trees.near(eye.x + dx * mid, eye.z + dz * mid, Math.hypot(STEP / 2, ASIDE))) {
        const along = (t.x - eye.x) * dx + (t.z - eye.z) * dz;
        // Each tree belongs to one step only.
        if (along < from || along >= to) continue;
        out.push({ x: t.x, y: t.y, z: t.z, scale: t.scale, trunk: t.dbhCm / 200, crown: forest.crowns.get(t.id) ?? null, leaf: leafOf(looks.get(t.id)) });
      }
    }
    for (const t of this.planted.individuals) {
      if (Math.hypot(t.x - eye.x, t.z - eye.z) > length + ASIDE) continue;
      const crown = forest.crowns.get(t.id);
      if (!crown) {
        // Alders and other kinds that only the player plants grow as thickets.
        out.push({ x: t.x, y: this.terrain.heightAt(t.x, t.z), z: t.z, scale: 1, trunk: 0, crown: bush(t.height * 0.42, t.height), leaf: leafOf(looks.get(t.id)) });
        continue;
      }
      out.push({ x: t.x, y: this.terrain.heightAt(t.x, t.z), z: t.z, scale: t.height / crown.height, trunk: t.height * 0.009, crown, leaf: leafOf(looks.get(t.id)) });
    }
    this.shrubs.thickets(eye.x, eye.z, dx, dz, length, (x, y, z, radius, height) => out.push({ x, y, z, scale: 1, trunk: 0, crown: bush(radius, height), leaf: 1 }));
    return out;
  }

  /** Whether the ground rises between the eye and a point. */
  private hill(eye: Point, to: Point, flat: number): boolean {
    const step = Math.max(1.5, flat / 60);
    for (let at = step; at < flat - 2; at += step) {
      const t = at / flat;
      if (this.terrain.heightAt(eye.x + (to.x - eye.x) * t, eye.z + (to.z - eye.z) * t) > eye.y + (to.y - eye.y) * t + 0.15) return true;
    }
    return false;
  }

  /** Whether too little of something shows to know it by. */
  blocked(eye: Point, body: Point & { radius: number }, woods = true): boolean {
    const flat = Math.hypot(body.x - eye.x, body.z - eye.z);
    if (flat < 6) return false;
    if (this.hill(eye, body, flat)) return true;
    if (!woods) return false;
    return shareSeen(eye, body, this.screens(eye, (body.x - eye.x) / flat, (body.z - eye.z) / flat, flat)) < ENOUGH;
  }

  /** Metres to whatever ends the view in a direction: ground, trunk or a depth of leaves. Infinity in open sky. */
  distance(eye: Point, dir: Point, reach = 900): number {
    let ground = Infinity;
    for (let at = 2; at < reach; at += Math.max(0.5, at * 0.03)) {
      const x = eye.x + dir.x * at;
      const z = eye.z + dir.z * at;
      const y = eye.y + dir.y * at;
      if (y > eye.y + 260) break;
      if (y < Math.max(this.terrain.heightAt(x, z), this.terrain.waterSurfaceAt(x, z) ?? -Infinity)) {
        ground = at;
        break;
      }
    }
    const flat = Math.hypot(dir.x, dir.z);
    if (flat < 0.2) return ground;
    const length = Math.min(260, ground) * flat;
    return Math.min(ground, firstScreen(eye, dir, Math.min(260, ground), this.screens(eye, dir.x / flat, dir.z / flat, length)));
  }

  /** Whether the player has a trunk to lean on. */
  brace(x: number, z: number): boolean {
    return this.landscape.trees.near(x, z, 1.3).some((t) => t.dbhCm > 12 && Math.hypot(t.x - x, t.z - z) < t.dbhCm / 200 + 0.75);
  }
}

/** A shrub as a sight line meets it: leafy from a little above the ground, thickest in the middle. */
const bush = (radius: number, height: number): CrownProfile => ({ height, radius: BUSH_SHAPE.map((r) => r * radius), thickness: BUSH_LEAF });
const BUSH_SHAPE = Float32Array.from([0.15, 0.3, 0.5, 0.7, 0.85, 1, 1, 1, 0.95, 0.8, 0.6, 0.35]);
const BUSH_LEAF = new Float32Array(12).fill(0.75);

/** Bare twigs still break up a view a little. */
const leafOf = (look: { leafAmount: { value: number } } | undefined): number => 0.08 + 0.92 * (look?.leafAmount.value ?? 1);
