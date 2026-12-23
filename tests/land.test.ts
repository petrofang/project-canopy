import { describe, expect, it } from 'vitest';
import { DAM_Z, LAND_HALF, Land, WORLD_HALF, snowAt, streamLevel, vernalFillAt, valleyGrade } from '../src/nature/Land';
import { Horizon } from '../src/nature/Horizon';
import { HABITATS, type HabitatId } from '../src/nature/types';

const land = new Land(() => 0, (x) => Math.abs(x));

describe('land', () => {
  it('contains every habitat, each big enough to explore', () => {
    const counts = new Map<HabitatId, number>();
    for (let x = -WORLD_HALF; x <= WORLD_HALF; x += 8) for (let z = -WORLD_HALF; z <= WORLD_HALF; z += 8) counts.set(land.habitatAt(x, z), (counts.get(land.habitatAt(x, z)) ?? 0) + 1);
    const area = Object.fromEntries(HABITATS.map((h) => [h, (counts.get(h) ?? 0) * 64]));
    for (const h of HABITATS) expect(area[h], h).toBeGreaterThan(h === 'vernal_pool' ? 250 : 4000);
  });

  it('puts each place in the habitat it is named for', () => {
    const at = (id: Parameters<Land['place']>[0]) => { const p = land.place(id); return land.habitatAt(p.x + 6, p.z); };
    expect([at('bog'), at('farm'), at('cove'), at('ridge'), at('spruce'), at('summit'), at('ravine'), at('beaver'), at('vernal')]).toEqual([
      'bog', 'old_field', 'rich_cove', 'oak_ridge', 'spruce_fir', 'alpine', 'hemlock_ravine', 'beaver_pond', 'vernal_pool',
    ]);
  });

  it('zones vegetation by elevation as the White Mountains do', () => {
    const summit = land.place('summit');
    expect(land.elevationM(summit.x, summit.z)).toBeGreaterThan(1450);
    expect(land.elevationM(summit.x, summit.z)).toBeLessThan(1917);
    const oak = land.place('ridge');
    expect(land.elevationM(oak.x, oak.z)).toBeLessThan(850);
  });

  it('lets the player walk from the stream to every place', () => {
    // Flood fill at walking resolution using the player's slope limit.
    const step = 8;
    const n = Math.floor((WORLD_HALF * 2) / step);
    const h = new Float32Array(n * n);
    const px = (i: number) => -WORLD_HALF + i * step;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = land.height(px(i), px(j));
    const seen = new Uint8Array(n * n);
    const cell = (x: number, z: number) => Math.round((z + WORLD_HALF) / step) * n + Math.round((x + WORLD_HALF) / step);
    const queue = [cell(20, 0)];
    seen[queue[0]] = 1;
    while (queue.length) {
      const c = queue.pop()!;
      for (const o of [c - 1, c + 1, c - n, c + n]) {
        if (o < 0 || o >= n * n || seen[o] || Math.abs(h[o] - h[c]) / step > 0.8) continue;
        seen[o] = 1;
        queue.push(o);
      }
    }
    for (const p of land.places) expect(seen[cell(p.x, p.z)], p.name).toBe(1);
  });

  it('keeps still water level and inside its basin', () => {
    for (const w of land.waters) {
      expect(land.waterAt(w.x, w.z), w.id).toBeCloseTo(w.level, 5);
      expect(land.height(w.x, w.z)).toBeLessThan(w.level - 0.4);
    }
    expect(streamLevel(DAM_Z - 20)).toBeCloseTo(streamLevel(DAM_Z), 5);
    expect(streamLevel(DAM_Z + 1)).toBeLessThan(streamLevel(DAM_Z) - 1);
    // Upstream of the pond the natural grade takes over again.
    expect(streamLevel(0)).toBeCloseTo(valleyGrade(0) - 0.55, 5);
  });

  it('dries the vernal pool by late summer and refills it for spring', () => {
    const w = land.waters.find((v) => v.id === 'vernal_pool')!;
    land.vernalFill = vernalFillAt(0.5);
    expect(land.waterAt(w.x, w.z)).toBeNull();
    land.vernalFill = vernalFillAt(0.02);
    expect(land.waterAt(w.x, w.z)).not.toBeNull();
  });

  it('whitens the summit before the valley', () => {
    expect(snowAt(260, 0.66)).toBeGreaterThan(0.9);
    expect(snowAt(0, 0.66)).toBe(0);
    expect(snowAt(0, 0.85)).toBe(1);
    expect(snowAt(260, 0.4)).toBe(0);
  });

  it('has finite ground everywhere', () => {
    for (let x = -LAND_HALF; x <= LAND_HALF; x += 37) for (let z = -LAND_HALF; z <= LAND_HALF; z += 37) expect(Number.isFinite(land.height(x, z))).toBe(true);
  });
});

describe('horizon', () => {
  it('never hides anything that can be seen, yet hides a good share of the land', () => {
    const horizon = new Horizon(land);
    let hidden = 0;
    let total = 0;
    for (const id of ['reach', 'farm', 'bog', 'summit', 'ravine'] as const) {
      const p = land.place(id);
      const eye = land.height(p.x + 5, p.z + 5) + 1.65;
      horizon.update(p.x + 5, eye, p.z + 5);
      for (let k = 0; k < 400; k++) {
        const x = Math.sin(k * 12.9) * 780;
        const z = Math.cos(k * 7.7) * 780;
        const top = land.height(x, z) + 22;
        total++;
        if (!horizon.hides(x, top, z, 25)) continue;
        hidden++;
        // March the real ground: something must stand above the line of sight to the top.
        const dist = Math.hypot(x - p.x - 5, z - p.z - 5);
        let blocked = false;
        for (let s = 4; s < dist - 4 && !blocked; s += 2) {
          const t = s / dist;
          blocked = land.height(p.x + 5 + (x - p.x - 5) * t, p.z + 5 + (z - p.z - 5) * t) > eye + (top - eye) * t;
        }
        expect(blocked, `${id} wrongly hides ${x.toFixed(0)},${z.toFixed(0)}`).toBe(true);
      }
    }
    expect(hidden / total).toBeGreaterThan(0.15);
  });
});
