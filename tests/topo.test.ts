import { describe, expect, it } from 'vitest';
import { Land } from '../src/nature/Land';
import { CONTOUR_INTERVAL, INDEX_EVERY, Relief, altitude, isolines, pathLength, simplify, smoothLine, surveyLand, type Pt } from '../src/nature/Topo';

/** Twice the signed area: positive when a ring runs clockwise on the sheet (x right, z down). */
const spin = (pts: readonly Pt[]) => pts.reduce((sum, p, i) => sum + (i ? pts[i - 1].x * p.z - p.x * pts[i - 1].z : 0), 0);

describe('isolines', () => {
  it('traces a round hill as rings of the right size, with the high ground on the left', () => {
    const hill = new Relief(100, 4, (x, z) => 80 - Math.hypot(x, z));
    const rings = isolines(hill.h, hill.n, 100, [30, 50]);
    expect(rings.map((r) => [r.level, r.closed])).toEqual([[30, true], [50, true]]);
    for (const r of rings) {
      for (const p of r.points) expect(Math.hypot(p.x, p.z)).toBeCloseTo(80 - r.level, 0);
      expect(spin(r.points)).toBeLessThan(0);
    }
    const hollow = new Relief(100, 4, (x, z) => Math.hypot(x, z));
    expect(spin(isolines(hollow.h, hollow.n, 100, [40])[0].points)).toBeGreaterThan(0);
  });

  it('keeps every line whole across a saddle: closed, or running from edge to edge', () => {
    const pass = new Relief(60, 4, (x, z) => (x * x - z * z) / 60 + Math.sin(x * 0.4) * Math.cos(z * 0.4) * 3);
    const lines = isolines(pass.h, pass.n, 60, [-10, -2, 0.1, 2, 10]);
    expect(lines.length).toBeGreaterThan(6);
    for (const l of lines) {
      if (l.closed) continue;
      for (const p of [l.points[0], l.points[l.points.length - 1]]) expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeCloseTo(60, 5);
    }
  });

  it('smooths and thins lines without moving their ends or losing the shape', () => {
    const zigzag = Array.from({ length: 21 }, (_, i) => ({ x: i * 5, z: i % 2 ? 0.2 : 0 }));
    expect(simplify(zigzag, 0.5)).toEqual([zigzag[0], zigzag[20]]);
    const bent = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }];
    const round = smoothLine(bent, false, 3);
    expect([round[0], round[round.length - 1]]).toEqual([bent[0], bent[2]]);
    expect(pathLength(round)).toBeLessThan(20);
    expect(pathLength(round)).toBeGreaterThan(16);
  });
});

describe('the survey', () => {
  const axis = (z: number) => Math.sin(z * 0.012) * 18;
  const land = new Land(axis, (x, z) => Math.abs(x - axis(z)));
  const course = Array.from({ length: 381 }, (_, i) => ({ x: axis(i * 4 - 760), z: i * 4 - 760 }));
  const sheet = surveyLand(land, { course });

  it('draws contours at the altimeter heights they are labelled with', () => {
    expect(sheet.contours.length).toBeGreaterThan(60);
    let off = 0;
    let n = 0;
    for (const c of sheet.contours) {
      expect(c.elevation % CONTOUR_INTERVAL).toBe(0);
      expect(c.index).toBe(c.elevation % (CONTOUR_INTERVAL * INDEX_EVERY) === 0);
      for (let i = 0; i < c.points.length; i += 9) {
        off += Math.abs(altitude(sheet.relief.at(c.points[i].x, c.points[i].z)) - c.elevation);
        n++;
      }
    }
    // Drawn smooth, but on average within a fraction of the interval.
    expect(off / n).toBeLessThan(CONTOUR_INTERVAL * 0.25);
    for (const l of sheet.labels) expect(Math.abs(land.elevationM(l.x, l.z) - l.elevation)).toBeLessThan(CONTOUR_INTERVAL);
  });

  it('points the V of every contour upstream where it crosses the brook', () => {
    let crossings = 0;
    for (const c of sheet.contours) {
      const i = c.points.findIndex((p) => Math.abs(p.x - axis(p.z)) < 1.5 && p.z > -700 && p.z < 380 && Math.abs(p.z + 122) > 30);
      if (i < 0) continue;
      const beside = [-1, 1].map((dir) => {
        let k = i;
        while (c.points[k] && Math.abs(c.points[k].x - axis(c.points[k].z)) < 14) k += dir;
        return c.points[k];
      });
      if (!beside[0] || !beside[1]) continue;
      crossings++;
      // Upstream is north, which is −z.
      for (const p of beside) expect(p.z, `${c.elevation} m`).toBeGreaterThan(c.points[i].z);
    }
    expect(crossings).toBeGreaterThan(5);
  });

  it('rings each pond around its middle, and finds the marshes and open ground', () => {
    for (const w of land.waters) {
      const pond = sheet.ponds.find((p) => p.id === w.id)!;
      const far = pond.points.map((p) => Math.hypot((p.x - w.x) / w.rx, (p.z - w.z) / w.rz));
      expect(Math.min(...far), w.id).toBeGreaterThan(0.6);
      expect(Math.max(...far), w.id).toBeLessThan(1.35);
    }
    expect(sheet.marsh.length).toBeGreaterThanOrEqual(2);
    expect(sheet.open.length).toBeGreaterThanOrEqual(3);
    for (const ring of [...sheet.marsh, ...sheet.open, ...sheet.scrub]) for (const p of ring) expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThanOrEqual(sheet.half);
  });

  it('marks the ridge cliff with its drop on the right-hand side of the line', () => {
    const talus = land.place('talus');
    const cliff = sheet.cliffs.find((c) => c.some((p) => Math.hypot(p.x - talus.x, p.z - talus.z) < 40));
    expect(cliff).toBeDefined();
    const mid = Math.floor(cliff!.length / 2);
    const [a, b] = [cliff![mid - 1], cliff![mid + 1]];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const right = { x: -(b.z - a.z) / l, z: (b.x - a.x) / l };
    expect(land.height(b.x + right.x * 5, b.z + right.z * 5)).toBeLessThan(land.height(b.x - right.x * 2, b.z - right.z * 2) - 2);
  });

  it('puts the highest spot height on the mountain', () => {
    const top = land.place('summit');
    expect(Math.hypot(sheet.summits[0].x - top.x, sheet.summits[0].z - top.z)).toBeLessThan(80);
  });
});
