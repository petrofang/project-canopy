import { describe, expect, it } from 'vitest';
import { turn, wrap360 } from '../src/nature/Bearing';
import { RingTurn, SteadyHand, type Stance, type Way } from '../src/nature/Ring';
import { WayfindingBook } from '../src/nature/Wayfinding';

/** Holds a key for some seconds and lets go. Returns where the ring stops. */
function hold(way: Way, from: number, seconds: number, home: number | null = null, frame = 1 / 60): number {
  const ring = new RingTurn();
  ring.start(way, from);
  for (let left = seconds; left > 1e-9; left -= frame) ring.advance(Math.min(left, frame), home);
  return ring.stop(home);
}

describe('turning the ring', () => {
  it('moves one degree for a tap, however short, and clockwise lowers the bearing at the arrow', () => {
    for (const seconds of [0, 0.03, 0.09, 0.15]) {
      expect(hold(1, 90, seconds)).toBe(89);
      expect(hold(-1, 90, seconds)).toBe(91);
    }
    expect(hold(1, 0, 0.05)).toBe(359);
  });

  it('starts gently, turns half round in about two seconds, and does the same at any frame rate', () => {
    const turned = (s: number, frame?: number) => wrap360(-hold(1, 0, s, null, frame));
    expect(turned(0.35)).toBeLessThan(6);
    expect(turned(2)).toBeGreaterThan(160);
    expect(turned(2.3)).toBeLessThan(230);
    expect(Math.abs(turned(1.5, 1 / 10) - turned(1.5, 1 / 120))).toBeLessThanOrEqual(1);
  });

  it('stops on a whole degree within one of where it was let go', () => {
    const ring = new RingTurn();
    ring.start(-1, 10);
    ring.advance(1.4, null);
    const at = ring.bezel;
    const stopped = ring.stop(null);
    expect(stopped).toBe(Math.round(stopped));
    expect(turn(at, stopped)).toBeGreaterThanOrEqual(-0.05);
    expect(turn(at, stopped)).toBeLessThanOrEqual(1);
  });

  it('drags a little as red comes home, and settles there if let go close by, but does not catch', () => {
    // Seconds spent within two degrees of the shed, going by at speed.
    const within = (home: number | null) => {
      const ring = new RingTurn();
      ring.start(1, 200);
      let n = 0;
      for (let t = 0; t < 3; t += 1 / 240) {
        ring.advance(1 / 240, home);
        if (Math.abs(turn(ring.bezel, 80)) < 2) n++;
      }
      return n / 240;
    };
    expect(within(80)).toBeGreaterThan(within(null) * 1.8);
    expect(within(80)).toBeLessThan(0.2);

    const ring = new RingTurn();
    ring.start(1, 200);
    while (turn(80.4, ring.bezel) > 1.6) ring.advance(1 / 240, 80.4);
    expect(ring.stop(80.4)).toBe(80);
    expect(ring.cameHome).toBe(true);
    // Taps stay exact, even beside the shed.
    expect(hold(1, 82, 0.05, 80)).toBe(81);
    expect(hold(-1, 80, 0.05, 80)).toBe(81);
  });
});

describe('noting a bearing', () => {
  const here: Stance = { x: 0, z: 0, heading: 50, speed: 0, off: 1, steady: true };
  /** Stands so for a while. Returns everything said. */
  const stand = (h: SteadyHand, seconds: number, s: Partial<Stance> | ((t: number) => Partial<Stance>) = {}) => {
    const out: string[] = [];
    for (let t = 0; t < seconds; t += 0.05) {
      const said = h.update(0.05, { ...here, ...(typeof s === 'function' ? s(t) : s) });
      if (said) out.push(said);
    }
    return out;
  };
  const touched = () => {
    const h = new SteadyHand();
    h.touch(0, 0, 50);
    return h;
  };

  it('comes of turning the ring into line and holding still for about a second, once', () => {
    const h = touched();
    expect(stand(h, 0.8)).toEqual([]);
    expect(stand(h, 30)).toEqual(['note']);
    h.touch(0, 0, 50);
    expect(stand(h, 2)).toEqual(['note']);
  });

  it('does not come of following a bearing already set', () => {
    // Set and noted, then walked and turned about, coming back into line again and again.
    const h = touched();
    stand(h, 2);
    expect(stand(h, 60, (t) => ({ x: t, heading: 50 + 40 * Math.sin(t), off: 40 * Math.sin(t), speed: t % 9 < 4 ? 1.4 : 0 }))).toEqual([]);
    expect(stand(h, 5, { x: 60 })).toEqual([]);
    // Set to a figure from the map, and brought into line by turning the body.
    const map = touched();
    expect(stand(map, 1, { off: 70 })).toEqual([]);
    stand(map, 1, (t) => ({ heading: 50 + 70 * t, off: 70 - 70 * t }));
    expect(stand(map, 5, { heading: 120, off: 0 })).toEqual([]);
    // Set in line, but walked away from at once.
    const walk = touched();
    stand(walk, 2, (t) => ({ x: t * 1.4, speed: 1.4 }));
    expect(stand(walk, 5, { x: 2.8 })).toEqual([]);
  });

  it('waits for the needle, the feet and the hand', () => {
    for (const s of [{ steady: false }, { speed: 1 }, { off: 9 }] as Array<Partial<Stance>>) {
      const h = touched();
      expect(stand(h, 2, s)).toEqual([]);
      expect(stand(h, 2)).toEqual(['note']);
    }
    const h = touched();
    expect(stand(h, 5, (t) => ({ heading: 50 + 4 * Math.sin(t * 6) }))).toEqual([]);
  });

  it('has a word for someone who keeps trying with a needle that will not settle, and only one', () => {
    const h = new SteadyHand();
    const said: string[] = [];
    for (let i = 0; i < 20; i++) {
      h.touch(i, 0, 50);
      said.push(...stand(h, 1, { x: i, speed: 1.2, steady: false, off: 12 }));
    }
    expect(said).toEqual(['restless']);
    // Walking with a set ring is not trying.
    expect(stand(touched(), 30, { speed: 1.2, steady: false })).toEqual([]);
  });

  it('corrects a bearing read again from the same spot instead of writing it twice', () => {
    const book = new WayfindingBook();
    const note = { day: 1, hour: 9, dial: 359, reference: 'magnetic' as const, from: 'the farm', toward: 'Red Oak', x: 0, z: 0 };
    expect(book.write(note)).toBe(true);
    expect(book.write({ ...note, dial: 2, toward: null, x: 1 })).toBe(false);
    expect(book.notes).toMatchObject([{ dial: 2, toward: 'Red Oak' }]);
    expect(book.write({ ...note, dial: 20 })).toBe(true);
    expect(book.write({ ...note, x: 12 })).toBe(true);
    expect(book.write({ ...note, day: 2 })).toBe(true);
    expect(book.notes).toHaveLength(4);
  });
});
