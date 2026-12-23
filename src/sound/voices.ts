import { NEIGHBOUR_VOICES } from './neighbourVoices';
import { seededRng, Take, type Note } from './Score';

/** How one species sounds. */
export interface Voice {
  /** What its sonogram shows, for checking a rendering against. */
  look: string;
  /** Loudness of the animal itself relative to the others: about 0.5 for a pure whistle, more for dry or broken sounds. */
  level: number;
  /** How much individuals differ in pitch (fraction). */
  spread?: number;
  compose(s: Take): void;
}

type Sound = Omit<Note, 't'>;

/** A beak on wood: the trunk's few resonances ringing briefly under a dry click. */
function tap(s: Take, modes: readonly number[], a: number, ring: number, later = 0): void {
  modes.forEach((f, i) => s.add({ d: ring * 5, f, a: (a * 0.55) / (1 + i * 0.6), attack: 0.001, decay: ring / (1 + i * 0.5) }, later));
  s.add({ d: 0.016, f: modes[modes.length - 1] * 1.25, a: a * 0.5, noise: 1, q: 1, attack: 0.001, decay: 0.004 }, later);
}

/** The buzzy tone of the wood warblers: a whistle modulated too fast to hear as a trill. */
const buzz = (d: number, f: number | number[], a = 1, rate = 120): Sound => ({
  d, f, a, attack: 0.018, release: 0.03, h: [1, 0.05], fm: [rate, 0.05], am: [rate, 0.55], noise: 0.07, q: 9,
});

/** Harsh nasal "dee" of a chickadee: a stack of close harmonics loudest around `centre`. */
const dee = (d: number, spacing: number, centre: number, rough: number, a = 1): Sound => ({
  d, f: [spacing, spacing * 1.03, spacing * 0.96], a, attack: 0.012, release: 0.035, rough,
  formants: [[centre, 750, 1], [centre * 1.45, 700, 0.3]],
});

export const VOICES: Readonly<Record<string, Voice>> = {
  hermit_thrush: {
    look: '1 long flat whistle, then a cascade of short notes in two voices; next phrase starts at a new pitch',
    level: 0.55,
    compose(s) {
      let high = s.chance(0.5);
      for (let song = 0; song < 3; song++) {
        // High and low opening whistles alternate; every pitch is a whole multiple of one low fundamental.
        const root = s.n(600, 690);
        const open = high ? s.pick([5, 6]) : s.pick([3, 4]);
        high = !high;
        s.put({ d: s.n(0.38, 0.52), f: open * root, a: 0.62, attack: 0.07, release: 0.06, h: [1, 0.03] }, 0.025);
        // Each turn leaps up and spirals back down; the second is its echo.
        const turns = s.pick([
          [[6, 9, 8, 7, 5], [6, 8, 7, 6, 4]],
          [[9, 7, 8, 6, 7], [8, 6, 7, 5, 6]],
          [[7, 9, 6, 8, 5], [6, 8, 5, 7, 5]],
          [[8, 9, 7, 8, 6], [7, 8, 6, 7, 5]],
        ]);
        // A quick slide joins the whistle to the first turn.
        if (turns[0][0] / open < 1.7) s.put({ d: 0.05, f: [open * root, turns[0][0] * root], a: 0.4, attack: 0.01, release: 0.012, pan: -0.2 }, 0.008);
        turns.forEach((turn, echo) => {
          const a = echo ? 0.4 : 0.85;
          turn.forEach((step, i) => {
            const d = s.n(0.055, 0.085);
            const f = step * root;
            s.add({ d: d * 1.5, f: i % 2 ? [f * 0.95, f, f] : [f, f, f * 0.96], a: a * (1 - i * 0.07), release: 0.05, h: [1, 0.03], pan: -0.45 });
            // The other side of the syrinx answers a few harmonics below.
            s.add({ d: d * 1.7, f: Math.max(3, step - (i % 2 ? 1 : 2)) * root, a: a * 0.42, attack: 0.02, release: 0.06, pan: 0.55 }, d * 0.45);
            s.rest(d);
          });
          // Each turn dissolves in a shimmer on two neighbouring pitches.
          const f = (turn[4] + (echo ? 1 : 0)) * root;
          s.add({ d: 0.24, f, a: a * 0.5, amp: [1, 0.8, 0.1], fm: [27, 0.032], pan: 0.35 });
          s.add({ d: 0.26, f: f * 0.78, a: a * 0.24, amp: [1, 0.7, 0], fm: [31, 0.028], pan: -0.5 }, 0.02);
          s.rest(echo ? 0.3 : 0.17);
        });
        if (song < 2) s.rest(s.n(1.4, 2.1));
      }
    },
  },

  wood_thrush: {
    look: '2-3 faint low bups, 3 flat flute notes at different pitches, then a high two-voiced trill',
    level: 0.5,
    compose(s) {
      const first = s.i(0, 3);
      const next = s.i(1, 3);
      for (let song = 0; song < 2; song++) {
        for (let i = s.i(2, 3); i > 0; i--) s.put({ d: 0.045, f: [2000, 1850], a: 0.14 }, 0.05);
        const phrase = [
          [[3500, 0.15], [2350, 0.18], [3150, 0.34]],
          [[2650, 0.13], [3550, 0.15], [2250, 0.36]],
          [[3150, 0.14], [2100, 0.17], [3900, 0.32]],
          [[2300, 0.15], [2950, 0.13], [2500, 0.36]],
        ][(first + song * next) % 4];
        phrase.forEach(([f, d], i) => {
          const last = i === 2;
          s.put({ d, f: last ? [f * 0.96, f, f, f * 0.985] : [f, f, f * 0.98], a: last ? 1 : 0.85, attack: 0.02, release: 0.05, h: [1, 0.07, 0.02] }, 0.022);
        });
        const top = s.n(6300, 7200);
        s.add({ d: 0.5, f: [top, top * 1.04, top], a: 0.34, amp: [0.5, 1, 0.8, 0.1], fm: [62, 0.05], am: [62, 0.7], pan: 0.5 });
        s.add({ d: 0.46, f: top * 0.62, a: 0.3, amp: [0.6, 1, 0.6, 0], fm: [48, 0.035], am: [48, 0.65], pan: -0.5 }, 0.03);
        s.rest(0.5);
        if (!song) s.rest(s.n(1.5, 2.2));
      }
    },
  },

  veery: {
    look: '5-6 rolling, wavering down-slurs, each starting lower than the last, doubled in two voices',
    level: 0.5,
    compose(s) {
      s.put({ d: 0.09, f: [2900, 3150], a: 0.45, h: [1, 0.05] }, 0.05);
      const tops = s.chance(0.6) ? [4500, 4250, 3600, 3150, 2800] : [4400, 4200, 3750, 3300, 3000, 2700];
      tops.forEach((top, i) => {
        const d = s.n(0.27, 0.32) + i * 0.012;
        const a = 0.95 - i * 0.09;
        const roll = s.n(27, 31);
        s.add({ d, f: [top * 0.92, top, top * 0.86, top * 0.74, top * 0.7], a, attack: 0.03, release: 0.09, fm: [roll, 0.055], h: [1, 0.05], pan: -0.45 });
        s.add({ d: d * 0.95, f: [top * 1.1, top * 1.18, top * 1.02, top * 0.9], a: a * 0.45, attack: 0.03, release: 0.1, fm: [roll * 1.13, 0.045], pan: 0.5 }, 0.03);
        s.rest(d + 0.015);
      });
    },
  },

  bicknells_thrush: {
    look: 'low chook-chook, 2-3 wiry up-down slurs, then a thin ending that stays level or rises',
    level: 0.5,
    compose(s) {
      const wiry = { h: [1, 0.22, 0.1], fm: [74, 0.035] as [number, number] };
      s.put({ d: 0.07, f: [2700, 2900], a: 0.35, ...wiry }, 0.05);
      s.put({ d: 0.07, f: [2700, 2950], a: 0.4, ...wiry }, 0.07);
      for (let i = s.i(2, 3); i > 0; i--) {
        s.add({ d: 0.2, f: [3900, 5300, 4700, 3700], a: 0.8, attack: 0.02, release: 0.04, ...wiry, pan: -0.4 });
        s.add({ d: 0.18, f: [4700, 6000, 5500], a: 0.3, attack: 0.02, release: 0.04, fm: [58, 0.03], pan: 0.45 }, 0.02);
        s.rest(s.n(0.23, 0.26));
      }
      s.put({ d: 0.08, f: 5500, a: 0.7, ...wiry }, 0.025);
      s.put({ d: 0.07, f: [5000, 4500], a: 0.6, ...wiry }, 0.02);
      s.put({ d: 0.07, f: [4500, 4700], a: 0.6, ...wiry }, 0.02);
      const end = s.n(5700, 6500);
      s.add({ d: 0.36, f: [5100, end, end], a: 0.65, amp: [0.8, 1, 0.8, 0.2], ...wiry, pan: -0.3 });
      s.add({ d: 0.32, f: [4100, 4700, 4800], a: 0.28, amp: [0.8, 1, 0.3], fm: [66, 0.04], pan: 0.4 }, 0.02);
    },
  },

  black_throated_blue_warbler: {
    look: '3-5 slow husky buzzes near 4 kHz, the last sliding up',
    level: 0.5,
    compose(s) {
      const count = s.i(2, 4);
      for (let i = 0; i < count; i++) s.put(buzz(s.n(0.2, 0.25), [3700, 3950 + i * 90, 3900 + i * 90], 0.7 + i * 0.06, 96), s.n(0.07, 0.1));
      s.put({ ...buzz(s.n(0.4, 0.5), [3900, 4200, 4900, 5900, 6200], 1, 104), release: 0.05 });
    },
  },

  black_throated_green_warbler: {
    look: 'zee-zee-zoo-zoo-zee: buzzes on two flat levels, about 5.5 and 4.3 kHz',
    level: 0.48,
    compose(s) {
      const zee = s.n(5300, 5700);
      const zoo = s.n(4150, 4450);
      if (s.chance(0.55)) {
        // Unaccented: slower and even.
        s.put(buzz(0.22, zee, 0.8), 0.06);
        s.put(buzz(0.22, zee, 0.85), 0.05);
        s.put(buzz(0.16, [zoo * 1.03, zoo], 0.9, 105), 0.04);
        s.put(buzz(0.16, [zoo * 1.03, zoo], 0.95, 105), 0.05);
        s.put(buzz(0.3, [zee * 0.98, zee * 1.02], 1), 0);
      } else {
        // Accented: a quick run, one low note, one high.
        for (let i = s.i(4, 6); i > 0; i--) s.put(buzz(0.085, zee, 0.75), 0.03);
        s.put(buzz(0.16, [zoo * 1.04, zoo], 0.9, 105), 0.05);
        s.put(buzz(0.27, [zee * 1.02, zee * 1.05], 1), 0);
      }
    },
  },

  ovenbird: {
    look: '9-12 identical two-part chevrons in about 3 s, growing steadily louder',
    level: 0.85,
    compose(s) {
      const count = s.i(9, 12);
      for (let i = 0; i < count; i++) {
        const loud = 0.1 + 0.9 * Math.pow((i + 1) / count, 1.5);
        s.put({ d: 0.065, f: [3500, 5000, 4300], a: loud * 0.6, attack: 0.006, h: [1, 0.12] }, 0.028);
        s.put({ d: 0.1, f: [3700, 6300, 5000, 3400, 2900], a: loud, attack: 0.008, release: 0.025, h: [1, 0.16, 0.05] }, 0.115 - i * 0.005);
      }
    },
  },

  winter_wren: {
    look: '100+ tiny notes over 6-8 s between 3 and 9 kHz: blocks of fast trill joined by tinkling warbles',
    level: 0.5,
    compose(s) {
      const length = s.n(5.2, 6.8);
      let trill = s.chance(0.5);
      while (s.at < length) {
        if (trill) {
          const top = s.n(5200, 8000);
          const shape = s.pick([[1, 0.68], [0.72, 1, 0.66], [0.7, 1], [1, 0.74, 0.95]]).map((r) => r * top);
          const every = s.n(0.042, 0.07);
          const count = s.i(9, 18);
          for (let i = 0; i < count; i++) {
            s.add({ d: every * 0.72, f: shape, a: 0.55 + 0.4 * Math.sin((Math.PI * (i + 1)) / (count + 1)), attack: 0.005, release: 0.012, h: [1, 0.05] });
            s.rest(every);
          }
          s.rest(s.n(0.01, 0.05));
        } else {
          let f = s.n(4200, 6500);
          for (let i = s.i(7, 14); i > 0; i--) {
            f = Math.min(7800, Math.max(3700, f * s.pick([0.72, 0.82, 0.9, 1.12, 1.24, 1.4])));
            const bend = s.pick([0.78, 0.88, 1.12, 1.18]);
            s.put({ d: s.n(0.03, 0.075), f: s.chance(0.3) ? [f, f * bend, f] : [f, f * bend], a: s.n(0.5, 1), attack: 0.006, release: 0.014, h: [1, 0.05] }, s.n(0.008, 0.025));
          }
        }
        trill = !trill;
      }
      // It ends on a very fast, high, thin trill.
      const top = s.n(6600, 7600);
      for (let i = 0; i < 16; i++) s.put({ d: 0.024, f: [top, top * 0.82], a: 0.75 - i * 0.03, attack: 0.004, release: 0.008 }, 0.011);
    },
  },

  white_throated_sparrow: {
    look: '2 long flat whistles, then 3-4 triplets on one pitch: Old Sam Peabody-Peabody-Peabody',
    level: 0.48,
    compose(s) {
      const whistle = (d: number, f: number, a: number): Sound => ({
        d, f: [f * 0.992, f, f, f * 0.996], a, attack: 0.035, release: 0.045, h: [1, 0.05, 0.02], fm: [s.n(8, 11), 0.0022],
      });
      const rising = s.chance(0.5);
      // Rising: low, then a major third up. Falling: down a whole step, then a minor third.
      const old = rising ? s.n(2850, 3100) : s.n(3950, 4250);
      const sam = rising ? old * 1.25 : old / 1.122;
      const peabody = rising ? sam * 0.992 : sam / 1.189;
      s.put(whistle(s.n(0.42, 0.6), old, 0.8), 0.09);
      s.put(whistle(s.n(0.6, 0.75), sam, 0.95), 0.1);
      for (let i = s.i(3, 4), k = 0; i > 0; i--, k++) {
        const f = peabody * (1 - k * 0.003);
        s.put(whistle(0.2, f, 1 - k * 0.1), 0.03);
        s.put(whistle(0.085, f, 0.8 - k * 0.1), 0.025);
        s.put(whistle(0.105, f, 0.85 - k * 0.1), 0.055);
      }
    },
  },

  dark_eyed_junco: {
    look: 'one identical chevron repeated 14-20 times, about 12 a second, on one pitch',
    level: 0.6,
    compose(s) {
      const f = s.n(4300, 5000);
      const shape = s.pick([[1.18, 0.86, 1.02], [0.86, 1.2, 0.95], [1.22, 0.88]]).map((r) => r * f);
      const every = s.n(0.074, 0.094);
      const count = s.i(14, 20);
      for (let i = 0; i < count; i++) {
        s.add({ d: every * 0.66, f: shape, a: Math.min(1, 0.45 + i * 0.12) * (i > count - 3 ? 0.8 : 1), attack: 0.005, release: 0.02, h: [1, 0.1, 0.03] });
        s.rest(every);
      }
    },
  },

  boreal_chickadee: {
    look: 'a wheezy high tsick, then 1-2 slow, low, husky harmonic stacks',
    level: 0.9,
    compose(s) {
      for (let call = s.i(1, 2); call > 0; call--) {
        s.put({ d: 0.06, f: [5200, 6300, 4700], a: 0.6, noise: 0.35, q: 5, h: [1, 0.1] }, 0.03);
        s.put({ d: 0.045, f: [4600, 3900], a: 0.5, noise: 0.35, q: 5 }, 0.035);
        for (let i = s.i(1, 2); i > 0; i--) s.put({ ...dee(s.n(0.24, 0.3), 330, 3050, 0.6, 0.95), am: [58, 0.45] }, 0.05);
        s.rest(call > 1 ? s.n(0.7, 1.1) : 0);
      }
    },
  },

  black_capped_chickadee: {
    look: 'either chick-a (fast high chevrons) and 2-4 harmonic-stack dees, or a pure fee-bee dropping a little over a tone',
    level: 0.62,
    compose(s) {
      if (s.chance(0.35)) {
        const fee = s.n(3850, 4100);
        const bee = fee / 1.145;
        s.put({ d: s.n(0.36, 0.42), f: [fee * 1.02, fee, fee * 0.965], a: 0.85, attack: 0.03, release: 0.04 }, 0.1);
        // The second note has a tiny catch in its middle.
        s.put({ d: 0.2, f: [bee, bee], a: 0.95, attack: 0.025, release: 0.025 }, 0.012);
        s.put({ d: 0.22, f: [bee, bee * 0.995], a: 0.9, attack: 0.02, release: 0.05 });
        return;
      }
      for (let call = s.i(1, 2); call > 0; call--) {
        for (let i = s.i(1, 2); i > 0; i--) s.put({ d: 0.048, f: [6100, 7800, 6500], a: 0.6, h: [1, 0.05] }, 0.022);
        s.put({ d: 0.04, f: [6900, 5000], a: 0.6 }, 0.02);
        s.put({ d: 0.05, f: [4300, 5200, 3900], a: 0.65, h: [1, 0.2], noise: 0.15 }, 0.03);
        for (let i = s.i(2, 4); i > 0; i--) s.put(dee(s.n(0.15, 0.18), 430, 3900, 0.18, 0.95), 0.035);
        s.rest(call > 1 ? s.n(0.8, 1.3) : 0);
      }
    },
  },

  canada_jay: {
    look: 'soft down-slurred whistles near 2 kHz with low chuckles and clicks between',
    level: 0.55,
    compose(s) {
      for (let i = s.i(2, 3); i > 0; i--) {
        const f = s.n(2100, 2500);
        s.put({ d: s.n(0.3, 0.4), f: [f * 0.95, f * 1.12, f, f * 0.72, f * 0.66], a: 0.8, amp: [0.8, 1, 0.7, 0.35], attack: 0.04, release: 0.09, h: [1, 0.18, 0.05] }, 0.12);
        if (s.chance(0.6)) {
          for (let k = s.i(3, 5); k > 0; k--) s.put({ d: 0.05, f: [330, 290], a: 0.5, rough: 0.3, formants: [[1450, 350, 1], [2500, 500, 0.4]] }, 0.045);
        } else {
          for (let k = s.i(2, 4); k > 0; k--) s.put({ d: 0.03, f: [2300, 1900], a: 0.5, attack: 0.001, decay: 0.007 }, 0.07);
        }
        s.rest(s.n(0.2, 0.4));
      }
    },
  },

  spruce_grouse: {
    look: 'a soft flutter of low wingbeats near 90 Hz, about 12 a second for a second or so',
    level: 0.6,
    spread: 0.06,
    compose(s) {
      const count = s.i(13, 18);
      for (let i = 0; i < count; i++) {
        const a = 0.35 + 0.65 * Math.sin((Math.PI * (i + 1)) / (count + 1));
        s.add({ d: 0.085, f: [104, 84], a: a * 0.9, attack: 0.018, release: 0.04, h: [1, 0.3, 0.1] });
        s.add({ d: 0.06, f: 190, a: a * 0.35, noise: 1, q: 1.4, attack: 0.02, release: 0.03 }, 0.01);
        s.rest(0.1 - i * 0.0016);
      }
    },
  },

  ruffed_grouse: {
    look: 'about 45 thumps at 40 Hz over 8-10 s: a second apart at first, blurring together at the end',
    level: 1,
    spread: 0.04,
    compose(s) {
      const count = s.i(42, 49);
      const slow = s.n(0.82, 0.98);
      for (let i = 0; i < count; i++) {
        const last = Math.max(0, i - count + 6);
        const gap = 0.05 + slow * Math.exp(-i / 6.6) + last * 0.004;
        const a = (0.42 + 0.58 * Math.min(1, i / 26)) * (1 - last * 0.12);
        // The upper harmonics are faint but let a small speaker carry the beat.
        s.add({ d: Math.min(0.17, gap * 1.35 + 0.02), f: [47, 41, 38], a, attack: 0.022, release: 0.06, h: [1, 0.42, 0.2, 0.05] });
        s.add({ d: Math.min(0.09, gap), f: 95, a: a * 0.13, noise: 1, q: 1.5, attack: 0.02, release: 0.04 }, 0.008);
        s.rest(gap);
      }
    },
  },

  american_woodcock: {
    look: 'either single broad buzzes of a quarter second, seconds apart, or a wing twitter turning into falling chirps',
    level: 0.85,
    compose(s) {
      if (s.chance(0.6)) {
        for (let i = s.i(2, 3); i > 0; i--) {
          s.add({ d: 0.25, f: [3300, 4000, 3950, 3500], a: 0.9, attack: 0.025, release: 0.035, h: [1, 0.12], am: [168, 0.85], fm: [84, 0.09], noise: 0.22, q: 2.5 });
          s.add({ d: 0.24, f: [2700, 3000, 2800], a: 0.35, attack: 0.03, release: 0.04, am: [168, 0.85], fm: [84, 0.08] });
          s.rest(i > 1 ? s.n(2.3, 3.2) : 0.25);
        }
        return;
      }
      // Wing twitter of the climb.
      const beats = s.i(38, 48);
      for (let i = 0; i < beats; i++) {
        const lift = 1 + (0.22 * i) / beats;
        s.add({ d: 0.03, f: [4300 * lift, 5300 * lift, 4900 * lift], a: 0.3 + (0.35 * i) / beats, attack: 0.006, release: 0.012 });
        s.rest(0.058 - (0.012 * i) / beats);
      }
      s.rest(0.12);
      // Liquid chirps of the tumble back down.
      for (let group = 0; group < 4; group++) {
        const top = 5300 - group * 260;
        for (let i = 0; i < 4; i++) {
          const f = top * (1 - i * 0.11);
          s.put({ d: 0.065, f: [f * 0.86, f, f * 0.78], a: 0.85 - i * 0.08, h: [1, 0.05] }, 0.035);
        }
        s.rest(s.n(0.1, 0.18));
      }
    },
  },

  bobolink: {
    look: '30-45 unlike notes in 3.5 s: low twangy ones first, then a rising jangle with two voices at once',
    level: 0.7,
    compose(s) {
      for (let i = s.i(3, 5); i > 0; i--) s.put({ d: s.n(0.09, 0.14), f: s.pick([1900, 2150, 2450, 2850]), a: 0.7, h: [1, 0.45, 0.25, 0.1], release: 0.05, decay: 0.12 }, 0.03);
      const count = s.i(28, 38);
      for (let i = 0; i < count; i++) {
        const lift = i / count;
        const f = Math.min(6400, 2450 * Math.pow(2, lift * 1.1) * s.pick([0.8, 0.94, 1.12, 1.33, 1.5]));
        const d = s.n(0.035, 0.09);
        const kind = s.n(0, 1);
        const bend = s.pick([0.75, 0.86, 1, 1.15, 1.25]);
        if (kind < 0.22) s.add({ d: d * 1.3, f, a: 0.6, fm: [105, 0.05], am: [105, 0.5], h: [1, 0.2], noise: 0.08 });
        else s.add({ d, f: [f, f * bend], a: s.n(0.6, 0.95), attack: 0.004, release: 0.02, h: [1, 0.22, 0.1], pan: kind > 0.6 ? -0.3 : 0 });
        const under = f * (f > 3700 ? 0.63 : 1.5);
        if (kind > 0.6) s.add({ d: d * 1.1, f: [under, under * (2 - bend)], a: 0.4, attack: 0.004, h: [1, 0.3], pan: 0.35 }, 0.005);
        s.rest(d + s.n(0.012, 0.04));
      }
    },
  },

  barred_owl: {
    look: '9 hoots near 400 Hz in two groups; the last slides down and wavers: you-allll',
    level: 0.75,
    spread: 0.06,
    compose(s) {
      const hoot = (d: number, f: number[], a: number, gap: number, fm?: [number, number]) =>
        s.put({ d, f, a, attack: 0.035, release: Math.min(0.09, d * 0.4), h: [1, 0.24, 0.1, 0.03], noise: 0.04, q: 2, fm }, gap);
      hoot(0.17, [350, 370, 360], 0.6, 0.14);
      hoot(0.23, [380, 420, 405], 0.8, 0.12);
      hoot(0.14, [365, 380], 0.6, 0.1);
      hoot(0.44, [400, 430, 415, 350], 1, s.n(0.42, 0.55));
      hoot(0.17, [350, 370, 360], 0.65, 0.14);
      hoot(0.23, [380, 420, 405], 0.85, 0.12);
      hoot(0.14, [365, 380], 0.65, 0.09);
      hoot(0.3, [410, 440, 430], 1, 0.015);
      hoot(s.n(0.65, 0.85), [425, 410, 370, 310, 262], 0.95, 0, [13, 0.028]);
    },
  },

  pileated_woodpecker: {
    look: 'either 10-15 ringing kuks rising then falling, or a deep 15-a-second drumroll that speeds up and fades',
    level: 1.1,
    compose(s) {
      if (s.chance(0.6)) {
        const count = s.i(10, 15);
        for (let i = 0; i < count; i++) {
          const arch = Math.sin((Math.PI * (i + 0.6)) / count);
          const f = 1080 + 330 * arch;
          s.put({ d: s.n(0.065, 0.08), f: [f * 0.82, f * 1.08, f, f * 0.86], a: 0.5 + 0.5 * arch, attack: 0.008, release: 0.025, h: [1, 0.7, 0.22, 0.05] }, s.n(0.07, 0.1) + (i > count - 4 ? 0.025 : 0));
        }
        return;
      }
      const trunk = s.n(0.92, 1.12);
      const modes = [430 * trunk, 760 * trunk, 1240 * trunk, 1700 * trunk];
      const count = s.i(17, 26);
      for (let i = 0; i < count; i++) {
        const u = i / count;
        tap(s, modes, Math.min(1, 0.6 + u * 2) * (u > 0.55 ? 1 - (u - 0.55) * 1.7 : 1), 0.02);
        s.rest(0.074 - 0.02 * u);
      }
    },
  },

  yellow_bellied_sapsucker: {
    look: 'a quick roll of 5-7 taps, then single and double taps spaced ever farther apart',
    level: 1.5,
    spread: 0.08,
    compose(s) {
      const modes = [720, 1280, 2050];
      for (let i = s.i(5, 7); i > 0; i--) {
        tap(s, modes, 0.9, 0.012);
        s.rest(s.n(0.046, 0.055));
      }
      let gap = 0.1;
      for (let i = s.i(7, 9); i > 0; i--) {
        s.rest(gap * s.n(0.85, 1.15));
        tap(s, modes, s.n(0.65, 0.9), 0.012);
        if (s.chance(0.35)) tap(s, modes, 0.55, 0.012, 0.055);
        gap *= 1.17;
      }
    },
  },

  belted_kingfisher: {
    look: '40-60 dry broadband pulses, about 25 a second, between 2 and 7 kHz',
    level: 1.2,
    compose(s) {
      const count = s.i(42, 60);
      const surge = s.n(1.5, 3);
      for (let i = 0; i < count; i++) {
        const u = i / count;
        const swell = Math.sin(u * surge * Math.PI);
        const f = 3300 * (1 + 0.12 * swell);
        s.add({ d: 0.024, f: [f * 0.8, f * 1.4, f * 0.85], a: (0.55 + 0.4 * swell * swell) * Math.min(1, (count - i) / 5), attack: 0.003, release: 0.01, h: [1, 0.3, 0.05], noise: 0.35, q: 2.5 });
        // The rattle hurries and drags.
        s.rest(s.n(0.033, 0.038) * (1.08 - 0.14 * swell));
      }
    },
  },

  great_blue_heron: {
    look: 'one to three hoarse barks of up to half a second, dense harmonics from 200 Hz to 2 kHz',
    level: 1.4,
    spread: 0.08,
    compose(s) {
      const count = s.i(1, 3);
      for (let i = 0; i < count; i++) {
        s.put({
          d: i ? s.n(0.24, 0.34) : s.n(0.5, 0.62), f: [170, 215, 200, 185, 150], a: i ? 0.75 : 1, amp: [0.7, 1, 0.9, 0.55],
          attack: 0.03, release: 0.09, rough: 0.8, am: [54, 0.6], noise: 0.16, q: 0.8, formants: [[620, 260, 0.9], [1250, 330, 1], [1900, 350, 0.35]],
        }, s.n(0.22, 0.4));
      }
    },
  },

  wood_duck: {
    look: '2-4 rising squeals, oo-EEK, from about 1.2 up to 3 kHz with harmonics',
    level: 0.65,
    compose(s) {
      for (let i = s.i(2, 4); i > 0; i--) {
        s.put({ d: 0.12, f: [1150, 1350], a: 0.55, attack: 0.02, h: [1, 0.35, 0.12] }, 0.01);
        s.put({ d: s.n(0.26, 0.34), f: [1500, 2450, 2850, 2800, 2350], a: 0.9, amp: [0.6, 1, 0.9, 0.4], attack: 0.02, release: 0.06, h: [1, 0.4, 0.16], rough: 0.08 }, s.n(0.16, 0.26));
      }
    },
  },

  common_raven: {
    look: 'usually 2-4 deep rolling croaks, harmonics strongest near 1.1 kHz; sometimes hollow bell-like knocks',
    level: 1.5,
    spread: 0.07,
    compose(s) {
      if (s.chance(0.72)) {
        for (let i = s.i(2, 4); i > 0; i--) {
          s.put({
            d: s.n(0.27, 0.38), f: [165, 192, 185, 150], a: 0.95, amp: [0.8, 1, 0.9, 0.5], attack: 0.02, release: 0.06,
            rough: 0.35, am: [s.n(33, 38), 0.6], noise: 0.06, q: 1, formants: [[560, 170, 0.55], [1080, 230, 1], [1650, 260, 0.35]],
          }, s.n(0.2, 0.32));
        }
        return;
      }
      for (let i = s.i(2, 3); i > 0; i--) {
        s.put({ d: 0.09, f: [640, 560], a: 0.8, attack: 0.002, decay: 0.03, h: [1, 0.35] }, 0.06);
        s.add({ d: 0.22, f: [1180, 1120], a: 0.35, attack: 0.002, decay: 0.05 });
        s.put({ d: 0.24, f: [790, 740], a: 1, attack: 0.002, decay: 0.06, h: [1, 0.25, 0.1] }, s.n(0.4, 0.6));
      }
    },
  },

  american_pipit: {
    look: 'either thin double flight notes sweeping down through 5-7 kHz, or 12-20 repeats of one tinkling note',
    level: 0.5,
    compose(s) {
      if (s.chance(0.5)) {
        for (let i = s.i(2, 3); i > 0; i--) {
          s.put({ d: 0.05, f: [5900, 6900, 5400], a: 0.8 }, 0.055);
          s.put({ d: 0.055, f: [6100, 7000, 5000], a: 0.95 }, s.n(0.35, 0.6));
        }
        return;
      }
      const f = s.n(4900, 5700);
      for (let i = s.i(12, 20), k = 0; i > 0; i--, k++) s.put({ d: 0.09, f: [f * 0.86, f * 1.14, f * 1.02], a: Math.min(0.9, 0.4 + k * 0.07), h: [1, 0.05] }, 0.05);
    },
  },

  broad_winged_hawk: {
    look: 'a short note joined to a very long one, both flat near 4.2 kHz',
    level: 0.4,
    compose(s) {
      const f = s.n(4050, 4350);
      s.put({ d: 0.14, f: [f * 0.93, f * 1.01, f], a: 0.8, attack: 0.02, release: 0.02, h: [1, 0.05] }, 0.03);
      s.put({ d: s.n(0.8, 1.1), f: [f * 0.99, f * 1.015, f * 1.01, f, f * 0.96], a: 0.9, amp: [0.8, 1, 0.9, 0.7, 0.25], attack: 0.04, release: 0.15, h: [1, 0.05] });
    },
  },

  wild_turkey: {
    look: 'a one-second tumble of about 13 wobbling notes falling in pitch, or a row of cracked two-part yelps',
    level: 1.05,
    spread: 0.05,
    compose(s) {
      if (s.chance(0.65)) {
        const count = s.i(12, 15);
        for (let i = 0; i < count; i++) {
          const f = 800 - (230 * i) / count;
          s.put({ d: 0.062, f: [f * 0.8, f * 1.22, f * 0.8], a: (i < 2 ? 0.7 : 1) * (1 - (0.4 * i) / count), attack: 0.01, release: 0.018, rough: 0.22, formants: [[850, 300, 1], [1550, 330, 0.75], [2400, 400, 0.2]] }, 0.011);
        }
        return;
      }
      for (let i = s.i(5, 7); i > 0; i--) {
        s.put({ d: 0.17, f: [820, 900, 890, 640, 600], a: 0.75, attack: 0.015, release: 0.04, rough: 0.3, formants: [[900, 300, 1], [1700, 380, 0.7]] }, s.n(0.15, 0.2));
      }
    },
  },

  moose: {
    look: 'either one wavering 2-3 s moan with harmonics from 150 to 600 Hz, or 3-4 short low grunts a second apart',
    level: 0.95,
    spread: 0.08,
    compose(s) {
      if (s.chance(0.55)) {
        s.put({
          d: s.n(2.3, 3), f: [165, 215, 262, 270, 250, 265, 240, 235, 190, 150].map((f) => f * s.n(0.93, 1.07)), a: 0.95, amp: [0.3, 0.8, 1, 0.95, 1, 0.85, 0.55, 0.2], attack: 0.15, release: 0.35,
          fm: [s.n(3, 4.4), 0.016], rough: 0.2, noise: 0.03, q: 1, formants: [[290, 120, 1], [540, 130, 0.7], [900, 180, 0.12]],
        });
        return;
      }
      for (let i = s.i(3, 4); i > 0; i--) {
        s.put({ d: s.n(0.25, 0.34), f: [104, 132, 122, 92], a: 0.95, amp: [0.8, 1, 0.5], attack: 0.03, release: 0.12, rough: 0.35, noise: 0.08, q: 1, formants: [[250, 100, 1], [480, 130, 0.6]] }, s.n(0.65, 1));
      }
    },
  },

  white_tailed_deer: {
    look: '1-3 explosive breath bursts of a third of a second, noise from 0.8 to 4 kHz',
    level: 1,
    compose(s) {
      for (let i = s.i(1, 3); i > 0; i--) {
        s.add({ d: 0.34, f: [1500, 2300, 2100, 1500], a: 0.95, amp: [1, 0.75, 0.3, 0.1, 0.03], noise: 1, q: 1.5, attack: 0.012, release: 0.12 });
        // Air whistling through the nostrils.
        s.add({ d: 0.22, f: [2300, 2900, 2600], a: 0.22, amp: [0.6, 1, 0.2], noise: 0.5, q: 14, rough: 0.4 });
        s.rest(0.34 + s.n(0.5, 0.9));
      }
    },
  },

  american_beaver: {
    look: 'one sharp broadband crack over a low thump, then a second of falling splash',
    level: 1.7,
    spread: 0.08,
    compose(s) {
      s.add({ d: 0.3, f: [150, 82, 70], a: 0.6, attack: 0.002, decay: 0.07, h: [1, 0.25] });
      s.add({ d: 0.14, f: [900, 520], a: 0.65, noise: 1, q: 0.7, attack: 0.001, decay: 0.03 });
      s.add({ d: 0.05, f: 1500, a: 0.45, noise: 1, q: 0.7, attack: 0.001, decay: 0.009 });
      s.add({ d: 1.1, f: [700, 1150, 950], a: 0.32, noise: 1, q: 0.8, attack: 0.09, decay: 0.28, release: 0.3 }, 0.05);
      for (let i = s.i(5, 9); i > 0; i--) s.add({ d: 0.05, f: [s.n(420, 700), s.n(850, 1350)], a: s.n(0.05, 0.14), attack: 0.004, decay: 0.018 }, s.n(0.25, 1.1));
    },
  },

  river_otter: {
    look: 'a few bird-like chirps arching between 2 and 5 kHz, then a low run of chuckles',
    level: 0.6,
    compose(s) {
      for (let i = s.i(2, 4); i > 0; i--) {
        const f = s.n(3300, 4100);
        s.put({ d: s.n(0.11, 0.17), f: [f * 0.72, f * 1.08, f, f * 0.8], a: 0.8, attack: 0.012, h: [1, 0.18, 0.06], rough: 0.05 }, s.n(0.1, 0.2));
      }
      if (s.chance(0.7)) for (let i = s.i(5, 8); i > 0; i--) s.put({ d: 0.05, f: [380, 430, 340], a: 0.5, rough: 0.35, formants: [[1650, 380, 1], [900, 250, 0.4]] }, 0.05);
    },
  },

  red_fox: {
    look: 'either a hoarse rising-falling scream of a second, or a quick row of 3-5 yapping barks',
    level: 1.4,
    spread: 0.06,
    compose(s) {
      if (s.chance(0.5)) {
        s.put({
          d: s.n(0.8, 1.1), f: [600, 860, 980, 900, 970, 860, 880, 620].map((f) => f * s.n(0.94, 1.06)), a: 0.9, amp: [0.5, 1, 0.95, 0.9, 0.4], attack: 0.05, release: 0.16,
          rough: 1, am: [230, 0.6], noise: 0.4, q: 1.2, formants: [[1000, 260, 1], [1850, 350, 0.75], [2700, 400, 0.2]],
        });
        return;
      }
      for (let i = s.i(3, 5), k = 0; i > 0; i--, k++) {
        s.put({ d: 0.14, f: [520, 790, 700, 480], a: 0.75 + k * 0.05, attack: 0.012, release: 0.05, rough: 0.35, noise: 0.14, q: 1, formants: [[780, 220, 1], [1500, 320, 0.7]] }, s.n(0.1, 0.15));
      }
    },
  },

  porcupine: {
    look: '2-4 whining slurs around 400-700 Hz with upper harmonics; sometimes a clatter of teeth',
    level: 0.6,
    spread: 0.08,
    compose(s) {
      for (let i = s.i(2, 4); i > 0; i--) {
        const f = s.n(400, 540);
        s.put({ d: s.n(0.4, 0.85), f: [f * 0.82, f * 1.05, f * 1.3, f * 1.22, f * 0.9], a: 0.8, amp: [0.5, 1, 0.9, 0.3], attack: 0.06, release: 0.12, fm: [7, 0.02], rough: 0.12, formants: [[620, 220, 1], [1200, 300, 0.5]] }, s.n(0.12, 0.3));
      }
      if (s.chance(0.5)) for (let i = s.i(8, 13); i > 0; i--) s.put({ d: 0.02, f: 1350, a: 0.6, noise: 0.75, q: 3, attack: 0.001, decay: 0.005 }, 0.045);
    },
  },

  red_squirrel: {
    look: 'either a 2-3 s rattle of falling pulses, about 17 a second, or squeaky peeps answered by barks',
    level: 1.05,
    compose(s) {
      if (s.chance(0.7)) {
        const count = s.i(36, 54);
        for (let i = 0; i < count; i++) {
          const u = i / count;
          const f = 4300 * (1 - 0.14 * u);
          s.add({ d: 0.03, f: [f * 1.35, f, f * 0.62], a: Math.min(1, 0.45 + u * 3) * (1 - 0.35 * u), attack: 0.002, release: 0.014, h: [1, 0.35, 0.15], noise: 0.25, q: 2 });
          s.rest(s.n(0.053, 0.061) + 0.008 * u);
        }
        return;
      }
      for (let i = s.i(4, 7); i > 0; i--) {
        s.put({ d: 0.07, f: [4900, 6600, 5500], a: 0.6, h: [1, 0.08] }, 0.04);
        for (let k = s.i(1, 3); k > 0; k--) s.put({ d: 0.045, f: [3300, 2500], a: 0.8, attack: 0.002, h: [1, 0.5, 0.2], noise: 0.25, q: 2 }, 0.09);
        s.rest(s.n(0.1, 0.22));
      }
    },
  },

  eastern_chipmunk: {
    look: 'evenly repeated single notes: sharp chips sweeping down through 5 kHz, or slower hollow chucks near 1.4 kHz',
    level: 0.95,
    compose(s) {
      if (s.chance(0.6)) {
        const every = s.n(0.3, 0.38);
        for (let i = s.i(9, 14); i > 0; i--) {
          s.add({ d: 0.042, f: [3900, 6100, 4600, 3300], a: s.n(0.75, 0.95), attack: 0.003, release: 0.015, h: [1, 0.1] });
          s.rest(every * s.n(0.94, 1.06));
        }
        return;
      }
      const every = s.n(0.44, 0.58);
      for (let i = s.i(7, 10); i > 0; i--) {
        s.add({ d: 0.07, f: [1650, 1350, 1180], a: s.n(1.5, 1.7), attack: 0.002, decay: 0.02, h: [1, 0.4, 0.12] });
        s.add({ d: 0.012, f: 2600, a: 0.3, noise: 1, q: 1.5, attack: 0.001, decay: 0.004 });
        s.rest(every * s.n(0.94, 1.06));
      }
    },
  },

  wood_frog: {
    look: '2-3 clusters of 3-4 short quacks, energy at about 600-1700 Hz',
    level: 1,
    spread: 0.07,
    compose(s) {
      for (let i = s.i(2, 3); i > 0; i--) {
        const count = s.i(3, 4);
        for (let k = 0; k < count; k++) {
          s.put({ d: k === count - 1 ? 0.085 : 0.055, f: [205, 230, 175], a: 0.95 - k * 0.08, attack: 0.006, release: 0.022, rough: 0.4, noise: 0.06, q: 1, formants: [[720, 180, 0.55], [1280, 260, 1], [1900, 300, 0.3]] }, s.n(0.035, 0.05));
        }
        s.rest(s.n(0.28, 0.5));
      }
    },
  },

  spring_peeper: {
    look: 'pure short whistles rising slightly from about 2.8 to 3.1 kHz, about one a second',
    level: 0.5,
    spread: 0.05,
    compose(s) {
      const every = s.n(0.75, 1.05);
      for (let i = s.i(4, 6); i > 0; i--) {
        s.add({ d: s.n(0.12, 0.16), f: [2740, 2850, 3040], a: s.n(0.8, 0.95), amp: [0.6, 1, 0.9], attack: 0.018, release: 0.03, h: [1, 0.03] });
        s.rest(every * s.n(0.95, 1.05));
      }
    },
  },

  gray_treefrog: {
    look: 'two trills of 14-22 pulses, about 24 a second, with parallel bands at 1.1 and 2.2 kHz',
    level: 0.65,
    compose(s) {
      const every = 1 / s.n(21, 27);
      for (let call = 0; call < 2; call++) {
        const count = s.i(14, 22);
        for (let i = 0; i < count; i++) {
          s.add({ d: every * 0.78, f: [1050, 1130, 1110], a: Math.min(1, 0.35 + i * 0.09), amp: [0.6, 1, 0.5], attack: 0.006, release: 0.014, h: [0.55, 1, 0.04] });
          s.rest(every);
        }
        if (!call) s.rest(s.n(1.4, 2.1));
      }
    },
  },

  green_frog: {
    look: '1-3 plucked notes, abrupt start and quick decay, bands near 400 and 1300 Hz, each a little lower and softer',
    level: 1.2,
    spread: 0.07,
    compose(s) {
      const count = s.i(1, 3);
      for (let i = 0; i < count; i++) {
        const f = 205 * (1 - i * 0.05);
        const a = 1 - i * 0.24;
        s.add({ d: 0.28, f: [f * 1.12, f, f * 0.94, f * 0.9], a, attack: 0.003, decay: 0.075, release: 0.08, formants: [[400, 140, 1], [820, 200, 0.3]] });
        // The twang: upper partials that die first.
        s.add({ d: 0.14, f: [f * 1.12, f, f * 0.95], a: a * 0.75, attack: 0.002, decay: 0.03, am: [f / 4, 0.4], formants: [[1300, 260, 1], [1750, 300, 0.4]] });
        s.rest(s.n(0.42, 0.55));
      }
    },
  },

  ...NEIGHBOUR_VOICES,
};

/**
 * One performance by one animal. `seed` is the individual, which keeps its own pitch and tempo;
 * `performance` numbers its songs, so it never sings two exactly alike.
 */
export function compose(id: string, seed: number, performance: number): Note[] {
  const voice = VOICES[id];
  if (!voice) return [];
  const own = seededRng(seed, 1);
  const pitch = 1 + (own.next() * 2 - 1) * (voice.spread ?? 0.03);
  const tempo = 1 + (own.next() * 2 - 1) * 0.05;
  const rng = seededRng(seed, performance + 2);
  const take = new Take(rng);
  voice.compose(take);
  let first = Infinity;
  for (const n of take.notes) first = Math.min(first, n.t);
  return take.notes.map((n) => {
    const bend = pitch * (1 + (rng.next() - 0.5) * 0.008);
    return {
      ...n,
      t: (n.t - first) * tempo,
      d: n.d * tempo,
      f: typeof n.f === 'number' ? n.f * bend : n.f.map((f) => f * bend),
      a: (n.a ?? 1) * voice.level * (0.93 + rng.next() * 0.14),
    };
  });
}
