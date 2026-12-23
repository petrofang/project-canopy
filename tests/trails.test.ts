import { beforeAll, describe, expect, it } from 'vitest';
import { bearingTo, turn } from '../src/nature/Bearing';
import { pathLength, type Pt } from '../src/nature/Topo';
import { MAX_GRADE, TRAIL_PLACES, arrowFor, planBlazes, signName } from '../src/nature/Trails';
import { buildValley } from './valley';

let v: Awaited<ReturnType<typeof buildValley>>;
beforeAll(async () => {
  v = await buildValley();
}, 180000);

const near = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.z - q.z);

describe('trails over the real valley', () => {
  it('joins the station to every place it means to, and to no other', () => {
    const reached = v.net.distancesFrom('station');
    for (const id of TRAIL_PLACES) expect(reached.has(id), id).toBe(true);
    const points = v.net.trails.flatMap((t) => t.points);
    const left = v.land.places.filter((p) => !TRAIL_PLACES.includes(p.id));
    expect(left.length).toBeGreaterThanOrEqual(6);
    for (const p of left) {
      expect(reached.has(p.id), p.name).toBe(false);
      // Nor does a path happen to wander through the middle of one.
      expect(Math.min(...points.map((q) => near(p, q))), p.name).toBeGreaterThan(Math.min(p.radius * 0.8, 40));
    }
  });

  it('runs unbroken from node to node', () => {
    for (const t of v.net.trails) {
      expect(near(t.points[0], v.net.node(t.from)!), t.id).toBeLessThan(0.01);
      expect(near(t.points[t.points.length - 1], v.net.node(t.to)!), t.id).toBeLessThan(0.01);
      for (let i = 1; i < t.points.length; i++) expect(near(t.points[i - 1], t.points[i]), t.id).toBeLessThan(4.5);
    }
  });

  it('keeps to grades a person can walk', () => {
    const grades: number[] = [];
    for (const t of v.net.trails) {
      for (let i = 4; i < t.points.length; i++) {
        const [a, b] = [t.points[i - 4], t.points[i]];
        grades.push(Math.abs(v.land.height(a.x, a.z) - v.land.height(b.x, b.z)) / pathLength(t.points.slice(i - 4, i + 1)));
      }
    }
    grades.sort((a, b) => a - b);
    expect(grades[Math.floor(grades.length * 0.95)]).toBeLessThan(MAX_GRADE + 0.03);
    // The player is turned back by anything steeper than 1.1.
    expect(grades[grades.length - 1]).toBeLessThan(0.6);
  });

  it('stays dry except at its two crossings', () => {
    expect(v.net.crossings.map((c) => c.kind).sort()).toEqual(['bridge', 'stones']);
    for (const t of v.net.trails) {
      for (const p of t.points) {
        const water = v.land.waterAt(p.x, p.z);
        if (water === null || water < v.land.height(p.x, p.z) + 0.05) continue;
        const crossing = Math.min(...v.net.crossings.map((c) => near(p, { x: (c.a.x + c.b.x) / 2, z: (c.a.z + c.b.z) / 2 })));
        expect(crossing, `${t.id} wades at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(6);
      }
    }
    for (const c of v.net.crossings) {
      expect(near(c.a, c.b), c.name).toBeLessThan(10);
      expect(Math.min(c.ya, c.yb), c.name).toBeGreaterThan(c.water);
      expect(v.net.trails.some((t) => t.points.some((p) => near(p, c.a) < 1.5) && t.points.some((p) => near(p, c.b) < 1.5)), `${c.name} is used`).toBe(true);
    }
  });

  it('bends round trunks and walls instead of running through them', () => {
    const walls = v.evidence.filter((e) => e.id.startsWith('stone_wall'));
    let blocked = 0;
    for (const t of v.net.trails.filter((q) => q.kind === 'path')) {
      for (const p of t.points) {
        blocked += v.trunksNear(p.x, p.z, 2).some((w) => near(p, w) < w.radius + 0.25) ? 1 : 0;
        for (const w of walls) {
          const along = (p.x - w.x) * Math.cos(w.yaw) - (p.z - w.z) * Math.sin(w.yaw);
          const off = Math.abs((p.x - w.x) * Math.sin(w.yaw) + (p.z - w.z) * Math.cos(w.yaw));
          expect(Math.abs(along) < 5.5 && off < 0.3, `wall across ${t.id}`).toBe(false);
        }
      }
    }
    // In thick spruce a step may brush past a bough.
    expect(blocked).toBeLessThan(6);
  });

  it('writes signs that tell the truth about where each way leads and how far', () => {
    for (const s of v.net.signs) {
      const node = v.net.node(s.node)!;
      expect(near(s, node)).toBeLessThan(3.5);
      const reached = v.net.distancesFrom(node.id);
      for (const b of s.boards) {
        if (b.metres === null) {
          expect(b.text).toBe(signName(node.name));
          continue;
        }
        const [id, way] = [...reached].find(([k]) => signName(v.net.node(k)!.name) === b.text)!;
        expect(Math.abs(way.metres - b.metres), `${s.id} to ${id}`).toBeLessThanOrEqual(10);
        const pts = way.first.from === node.id ? way.first.points : [...way.first.points].reverse();
        // As seen by someone standing on the path and facing the sign.
        const facing = (s.faces + 180) % 360;
        expect(b.arrow).toBe(arrowFor(facing, bearingTo(pts[0].x, pts[0].z, pts[Math.min(6, pts.length - 1)].x, pts[Math.min(6, pts.length - 1)].z)));
      }
      expect(Math.abs(turn(s.faces, bearingTo(s.x, s.z, node.x, node.z)))).toBeLessThan(2);
    }
    expect(v.net.signs.some((s) => s.node === 'station')).toBe(true);
  });

  it('paints real trunks beside the path, and builds cairns where there are none', () => {
    const blazes = planBlazes(v.net, v.trunksNear);
    expect(blazes.length).toBeGreaterThan(60);
    for (const b of blazes) {
      expect(v.trunksNear(b.x, b.z, 0.1)).toHaveLength(1);
      expect(v.net.nearest(b.x, b.z)!.distance).toBeLessThan(3.7);
    }
    const alpine = v.net.cairns.filter((c) => v.land.habitatAt(c.x, c.z) === 'alpine');
    expect(alpine.length).toBeGreaterThan(8);
    for (const c of v.net.cairns) expect(['alpine', 'krummholz', 'oak_ridge']).toContain(v.land.habitatAt(c.x, c.z));
  });

  it('reports wear in the middle of the tread and none beside it', () => {
    const t = v.net.trails.find((q) => q.from === 'sugarbush' || q.to === 'sugarbush')!;
    const i = Math.floor(t.points.length / 2);
    const [a, b] = [t.points[i], t.points[i + 1]];
    const l = near(a, b);
    expect(v.net.treadAt(a.x, a.z)).toBeCloseTo(t.wear, 1);
    expect(v.net.treadAt(a.x - ((b.z - a.z) / l) * 1.6, a.z + ((b.x - a.x) / l) * 1.6)).toBe(0);
    expect(v.net.treadAt(600, 600)).toBe(0);
  });
});
