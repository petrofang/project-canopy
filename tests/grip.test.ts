import { describe, expect, it } from 'vitest';
import { BEND_MAX, Grips, type Keep, type Pose, type View } from '../src/ui/map/grip';

const SHEET = { left: -846, right: 846, top: -872, bottom: 1072 };
const fit = (900 - 36) / (SHEET.bottom - SHEET.top);
const whole: View = { width: 1600, height: 900, x: 0, z: 100, scale: fit, fit };
const FRAME = 1 / 60;
const deg = (d: number) => (d * Math.PI) / 180;

const held = (view = whole): Grips => {
  const g = new Grips(SHEET);
  g.place(view);
  return g;
};

/** Distance (px) from the sheet's edge of a point on the screen, worked out afresh. */
function offEdge(g: Grips, view: View, p: Pose): number {
  const a = -(g.turn + g.sag.turn);
  const dx = (p.x - view.width / 2 - g.sag.x) / view.scale;
  const dy = (p.y - view.height / 2 - g.sag.y) / view.scale;
  const x = view.x + dx * Math.cos(a) - dy * Math.sin(a);
  const z = view.z + dx * Math.sin(a) + dy * Math.cos(a);
  const out = Math.max(SHEET.left - x, x - SHEET.right, SHEET.top - z, z - SHEET.bottom);
  return Math.abs(out) * view.scale;
}

/** Whether the lines from each fork of the thumb down through the wrist and along the forearm meet. */
function crossed([l, r]: readonly Pose[]): boolean {
  const path = (p: Pose) => {
    const lean = -p.side * Math.sin(p.arm);
    return [[p.x, p.y], [p.wristX, p.wristY], [p.wristX + lean * 700, p.wristY + Math.cos(p.arm) * 700]];
  };
  const turn = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const [a, b] = [path(l), path(r)];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) if (turn(a[i], a[i + 1], b[j]) * turn(a[i], a[i + 1], b[j + 1]) < 0 && turn(b[j], b[j + 1], a[i]) * turn(b[j], b[j + 1], a[i + 1]) < 0) return true;
  return false;
}

function check(g: Grips, view = whole): void {
  const poses = g.poses();
  const holding = g.spots().map((s) => s.mode === 'hold');
  expect(holding.some(Boolean), 'somebody has the sheet').toBe(true);
  expect(crossed(poses), 'arms cross').toBe(false);
  poses.forEach((p, i) => {
    expect(Math.abs(p.bend)).toBeLessThanOrEqual(BEND_MAX);
    expect(Math.abs(p.arm)).toBeLessThan(deg(50));
    if (!holding[i]) return;
    // Within a hair: the sheet sinks a degree while one hand has it.
    expect(p.strain).toBeLessThan(1.03);
    expect(offEdge(g, view, p)).toBeLessThan(0.01);
  });
}

function settle(g: Grips, view = whole, keep: Keep[] = [], each?: () => void): number {
  let n = 0;
  for (; n < 1200 && g.step(FRAME, view, keep); n++) each?.();
  return n * FRAME;
}

describe('turning the map in the hands', () => {
  it.each([360, -360, 180, -137])('eases through %i° hand over hand, within reach, and ends exactly there', (by) => {
    const g = held();
    g.turnTo(deg(by), false);
    const seconds = settle(g, whole, [], () => check(g));
    expect(g.turn).toBe(deg(by));
    expect(g.sag).toEqual({ turn: 0, x: 0, y: 0 });
    expect(g.spots().every((s) => s.mode === 'hold')).toBe(true);
    // No more than two fresh grips a hand for each half turn, and at an easy pace.
    expect(g.regrips).toBeGreaterThanOrEqual(2);
    expect(g.regrips).toBeLessThanOrEqual(Math.ceil(Math.abs(by) / 180) * 4);
    expect(seconds).toBeGreaterThan(Math.abs(by) / 180);
    expect(seconds).toBeLessThan(1.2 + Math.abs(by) / 90);
  });

  it.each([20, 90, -90, 400, -1500])('goes exactly with a mouse dragging it at %i° a second', (pace) => {
    const g = held();
    for (let i = 1; i * FRAME * Math.abs(pace) <= 720; i++) {
      g.follow(deg(pace * FRAME * i));
      g.step(FRAME, whole);
      expect(g.turn).toBe(deg(pace * FRAME * i));
      check(g);
    }
  });

  it('survives being flung about in single frames and at low frame rates', () => {
    const g = held();
    for (let i = 0; i < 400; i++) {
      g.follow(Math.sin(i * 12.9898) * 9);
      g.step(i % 3 ? 0.2 : FRAME, whole);
      check(g);
    }
  });

  it('follows a small turn with both grips and lets go of neither', () => {
    for (const by of [30, -30]) {
      const g = held();
      const before = g.spots().map((s) => s.u);
      g.turnTo(deg(by));
      settle(g, whole, [], () => expect(g.spots().map((s) => s.mode)).toEqual(['hold', 'hold']));
      expect(g.spots().map((s) => s.u)).toEqual(before);
      expect(g.poses().every((p) => p.bend !== 0)).toBe(true);
    }
  });

  it('leads a right turn with the right hand and a left turn with the left', () => {
    for (const [by, free] of [[180, 0], [-180, 1]]) {
      const g = held();
      g.turnTo(deg(by), false);
      while (g.spots().every((s) => s.mode === 'hold')) g.step(FRAME, whole);
      expect(g.spots()[free].mode).toBe('move');
    }
  });

  it('keeps up with a key held down', () => {
    const g = held();
    for (let i = 0; i < 90; i++) {
      if (i % 2 === 0) g.turnTo(g.goal + deg(5));
      g.step(FRAME, whole);
      expect(Math.abs(g.goal - g.turn)).toBeLessThan(deg(32));
      check(g);
    }
    const after = settle(g);
    expect(g.turn).toBe(g.goal);
    expect(after).toBeLessThan(1.4);
  });
});

describe('hands and what is in view', () => {
  const close: View = { ...whole, scale: fit * 5 };

  it('leaves no hand floating when the edges are out of view, and brings them back', () => {
    const g = held();
    settle(g, close);
    expect(g.poses().every((p) => p.gone)).toBe(true);
    // The left edge comes back into view.
    const left = { ...close, x: SHEET.left + 300 / close.scale };
    settle(g, left);
    const [l, r] = g.poses();
    expect(l.gone).toBe(false);
    expect(offEdge(g, left, l)).toBeLessThan(0.01);
    expect(r.gone).toBe(true);
  });

  it('passes behind the sheet, never over it, on the way out of view', () => {
    // A corner in view and a hand on it, and then only the middle of the sheet.
    const g = held({ ...whole, x: -300, z: -200, scale: fit * 1.4 });
    settle(g, close, [], () => {
      for (const p of g.poses()) {
        const inside = Math.abs(p.x - 800) < SHEET.right * close.scale - 60 && p.y < 450 + 972 * close.scale - 60;
        if (!p.gone && p.open > 0.98 && inside) expect(p.behind).toBe(true);
      }
    });
    expect(g.poses().every((p) => p.gone)).toBe(true);
  });

  it('is carried by a small pan and never leaves the edge in a large one', () => {
    const g = held();
    const before = g.spots().map((s) => s.u);
    settle(g, { ...whole, x: 40, z: 130 });
    expect(g.spots().map((s) => s.u)).toEqual(before);
    for (let i = 0; i < 120; i++) {
      const view = { ...whole, z: 130 - i * 6 };
      g.step(FRAME, view);
      g.spots().forEach((s, j) => s.mode === 'hold' && expect(offEdge(g, view, g.poses()[j])).toBeLessThan(0.01));
    }
  });

  it('slides out from under the pencil, and does not let go to do it', () => {
    const g = held();
    const [l] = g.poses();
    const pencil: Keep = { x: l.x + 30, y: l.y - 14, r: 30 };
    settle(g, whole, [pencil], () => check(g));
    // From the fork of the left thumb to its tip, which lies up and across the paper.
    const [after] = g.poses();
    for (const t of [0, 0.5, 1]) {
      const x = after.x + t * after.size * (88 * Math.cos(-after.hand) + 46 * Math.sin(-after.hand));
      const y = after.y + t * after.size * (88 * Math.sin(-after.hand) - 46 * Math.cos(-after.hand));
      expect(Math.hypot(x - pencil.x, y - pencil.y)).toBeGreaterThan(pencil.r + 8);
    }
    expect(g.regrips).toBe(0);
  });

  it('simply stands at the new grips when motion is unwelcome', () => {
    const g = held();
    g.still = true;
    g.turnTo(deg(150), false);
    expect(g.turn).toBe(deg(150));
    expect(g.step(FRAME, whole)).toBe(false);
    check(g);
    expect(g.poses().map((p) => p.open)).toEqual([0, 0]);
  });
});
