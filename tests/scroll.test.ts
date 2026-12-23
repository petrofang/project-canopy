import { describe, expect, it } from 'vitest';
import { Scroll, zoomFactor, type ScrollTick } from '../src/ui/Scroll';

/** One swipe on a trackpad: it swells, then dies away for most of a second. */
function swipe(from: number, dir = 1, peak = 42): ScrollTick[] {
  const sizes = [2, 9, 24, peak, peak * 0.9];
  for (let s = peak * 0.8; s > 1; s *= 0.93) sizes.push(s);
  return sizes.map((s, i) => ({ deltaY: s * dir, wheelDeltaY: -Math.round(s * 1.2) * dir, timeStamp: from + i * 16 }));
}
const click = (at: number, dir = 1): ScrollTick => ({ deltaY: 100 * dir, wheelDeltaY: -120 * dir, timeStamp: at });
const total = (s: Scroll, how: 'pick' | 'dial', ticks: ScrollTick[]) => ticks.reduce((n, t) => n + s[how](t), 0);

describe('scrolling', () => {
  it('moves one step for one swipe, however many events it sends', () => {
    const s = new Scroll();
    expect(total(s, 'pick', swipe(0))).toBe(1);
    expect(total(s, 'pick', swipe(3000, -1))).toBe(-1);
    expect(total(s, 'pick', swipe(6000, 1, 160))).toBe(1);
  });

  it('counts a second swipe begun before the first has died away', () => {
    const s = new Scroll();
    const first = swipe(0).filter((t) => t.timeStamp < 600);
    expect(total(s, 'pick', [...first, ...swipe(610)])).toBe(2);
    expect(total(s, 'pick', [...swipe(5000).slice(0, 12), ...swipe(5200, -1)])).toBe(0);
  });

  it('moves one step for every click of a wheel, even spun fast', () => {
    const s = new Scroll();
    expect(total(s, 'pick', [0, 30, 60, 400, 900].map((t) => click(t)))).toBe(5);
    expect(total(s, 'dial', [2000, 2030, 2060].map((t) => click(t, -1)))).toBe(-3);
  });

  it('turns a dial in proportion to the swipe, not to the number of events', () => {
    const ticks = swipe(0);
    const px = ticks.reduce((n, t) => n + t.deltaY, 0);
    expect(total(new Scroll(), 'dial', ticks)).toBe(Math.trunc(px / 45));
  });

  it('magnifies alike for a click and for the same distance in small pieces', () => {
    let k = 1;
    for (let i = 0; i < 25; i++) k *= zoomFactor({ deltaY: 4 });
    expect(k).toBeCloseTo(zoomFactor({ deltaY: 100 }), 6);
  });
});