import type { Take, Note } from './Score';
import type { Voice } from './voices';

/**
 * Voices of the everyday animals of dooryard, field and pond. Where two species are easily confused by ear, the
 * difference a birder listens for (pitch, pace, whether it falls or stays level) is what is kept exact.
 */

type Sound = Omit<Note, 't'>;

/** Beak on wood: brief ringing under a dry click. */
function knock(s: Take, modes: readonly number[], a: number, ring: number): void {
  modes.forEach((f, i) => s.add({ d: ring * 5, f, a: (a * 0.55) / (1 + i * 0.6), attack: 0.001, decay: ring / (1 + i * 0.5) }));
  s.add({ d: 0.016, f: modes[modes.length - 1] * 1.25, a: a * 0.5, noise: 1, q: 1, attack: 0.001, decay: 0.004 });
}

/** Nasal toot of a nuthatch: even harmonics of a low note, loudest in one band. */
const toot = (d: number, f: number, centre: number, a: number): Sound => ({
  d, f: [f * 0.94, f, f * 1.01, f * 0.97], a, amp: [0.7, 1, 0.9, 0.4], attack: 0.014, release: 0.035, rough: 0.08, formants: [[centre, 420, 1], [centre * 1.55, 480, 0.4]],
});

export const NEIGHBOUR_VOICES: Readonly<Record<string, Voice>> = {
  blue_jay: {
    look: 'usually 2-3 harsh down-slurred jeers with energy at 2-5 kHz; sometimes a clear bell-like double whistle near 2 kHz',
    level: 1.25,
    compose(s) {
      if (s.chance(0.3)) {
        for (let i = s.i(2, 3); i > 0; i--) {
          s.put({ d: 0.1, f: [1850, 2350, 2150], a: 0.55, attack: 0.012, h: [1, 0.22, 0.1] }, 0.03);
          s.put({ d: 0.17, f: [2350, 2050, 1900], a: 0.65, attack: 0.012, release: 0.05, h: [1, 0.25, 0.1] }, s.n(0.35, 0.55));
        }
        return;
      }
      for (let i = s.i(2, 3); i > 0; i--) {
        s.put({ d: s.n(0.32, 0.42), f: [780, 860, 830, 700], a: 0.95, amp: [0.8, 1, 0.95, 0.5], attack: 0.015, release: 0.06, rough: 0.45, noise: 0.12, q: 1.4, formants: [[2550, 520, 1], [3800, 650, 0.7], [1700, 260, 0.35]] }, s.n(0.2, 0.32));
      }
    },
  },

  american_robin: {
    look: '6-10 rich whistled phrases of 2-3 slurs between 1.8 and 3.4 kHz with even pauses: cheerily, cheer-up',
    level: 0.52,
    compose(s) {
      const phrases = [
        [[2100, 2700, 2300], [2500, 2000], [2300, 2900]],
        [[2400, 3000], [2900, 2200]],
        [[2000, 2450, 2100], [2700, 3200, 2600], [2300, 2000]],
        [[3000, 2300, 2500], [2100, 2600]],
        [[2250, 2000, 2500], [2900, 2500], [2100, 2400]],
      ];
      let last = -1;
      for (let i = s.i(6, 10); i > 0; i--) {
        let k = s.i(0, phrases.length - 1);
        if (k === last) k = (k + 1) % phrases.length;
        last = k;
        for (const slur of phrases[k]) s.put({ d: s.n(0.11, 0.17), f: slur, a: s.n(0.75, 0.95), attack: 0.018, release: 0.035, h: [1, 0.12, 0.03] }, s.n(0.02, 0.05));
        s.rest(s.n(0.28, 0.42));
      }
    },
  },

  american_goldfinch: {
    look: 'per-chic-o-ree: groups of 4 light quick notes between 3 and 6 kHz, one group to each bound of the flight',
    level: 0.5,
    compose(s) {
      for (let i = s.i(3, 4); i > 0; i--) {
        s.put({ d: 0.055, f: [4000, 4700], a: 0.6, attack: 0.008, h: [1, 0.08] }, 0.035);
        s.put({ d: 0.06, f: [5300, 4200], a: 0.85, attack: 0.006, h: [1, 0.1] }, 0.035);
        s.put({ d: 0.05, f: [4300, 3700], a: 0.7, attack: 0.006, h: [1, 0.1] }, 0.03);
        s.put({ d: 0.11, f: [3600, 4300, 4100], a: 0.85, attack: 0.01, release: 0.04, h: [1, 0.12] }, s.n(0.45, 0.7));
      }
    },
  },

  white_breasted_nuthatch: {
    look: 'either 2-4 low nasal yanks, or a level run of 6-9 quick whi-whi-whi notes near 2 kHz',
    level: 0.85,
    compose(s) {
      if (s.chance(0.45)) {
        const f = s.n(700, 760);
        for (let i = s.i(6, 9); i > 0; i--) s.put(toot(0.085, f, 2100, 0.85), 0.05);
        return;
      }
      for (let i = s.i(2, 4); i > 0; i--) s.put({ ...toot(s.n(0.16, 0.21), 610, 1950, 0.95), rough: 0.2 }, s.n(0.14, 0.3));
    },
  },

  red_breasted_nuthatch: {
    look: 'a slow, even row of 4-7 tin-horn notes, thinner and higher than the white-breasted: energy near 3 kHz',
    level: 0.75,
    compose(s) {
      const f = s.n(960, 1040);
      const gap = s.n(0.24, 0.34);
      for (let i = s.i(4, 7); i > 0; i--) s.put({ ...toot(s.n(0.17, 0.21), f, 2950, 0.9), attack: 0.02 }, gap);
    },
  },

  downy_woodpecker: {
    look: 'a soft pik near 4 kHz; or a whinny of 14-20 notes falling from about 4 to 2.6 kHz; or a drumroll of about 16 taps a second',
    level: 0.95,
    compose(s) {
      const kind = s.n(0, 1);
      if (kind < 0.3) {
        for (let i = s.i(2, 3); i > 0; i--) s.put({ d: 0.045, f: [3700, 4300, 3500], a: 0.8, attack: 0.003, release: 0.018, h: [1, 0.15] }, s.n(0.5, 0.9));
        return;
      }
      if (kind < 0.7) {
        const count = s.i(14, 20);
        for (let i = 0; i < count; i++) {
          const u = i / count;
          const f = 4000 - 1500 * u ** 1.3;
          s.put({ d: 0.05, f: [f * 0.9, f * 1.07, f * 0.86], a: 0.85 * (1 - 0.45 * u), attack: 0.004, release: 0.016, h: [1, 0.16] }, 0.045 - 0.012 * u);
        }
        return;
      }
      const modes = [880, 1500, 2350];
      for (let i = s.i(13, 18); i > 0; i--) {
        knock(s, modes, 0.8, 0.011);
        s.rest(s.n(0.06, 0.064));
      }
    },
  },

  hairy_woodpecker: {
    look: 'a sharp loud peek near 4.6 kHz; or a rattle that keeps one pitch to the end; or a drumroll too fast to count, about 26 taps a second',
    level: 1.15,
    compose(s) {
      const kind = s.n(0, 1);
      if (kind < 0.35) {
        for (let i = s.i(2, 3); i > 0; i--) s.put({ d: 0.05, f: [4100, 5100, 4200], a: 0.95, attack: 0.002, release: 0.016, h: [1, 0.2] }, s.n(0.5, 0.9));
        return;
      }
      if (kind < 0.7) {
        const f = s.n(3400, 3700);
        for (let i = s.i(13, 19); i > 0; i--) s.put({ d: 0.042, f: [f * 0.88, f * 1.1, f * 0.9], a: 0.85, attack: 0.003, release: 0.014, h: [1, 0.22, 0.06] }, 0.022);
        return;
      }
      const modes = [640, 1120, 1800];
      const count = s.i(22, 29);
      for (let i = 0; i < count; i++) {
        knock(s, modes, 0.95 - (0.3 * i) / count, 0.013);
        s.rest(s.n(0.037, 0.04));
      }
    },
  },

  red_winged_blackbird: {
    look: 'conk-la-ree: 2 short liquid notes at 1.8-2.6 kHz, then a second of buzzing trill spread from 2.5 to 4.5 kHz',
    level: 0.8,
    compose(s) {
      s.put({ d: 0.07, f: [1850, 1600], a: 0.6, attack: 0.008, h: [1, 0.3, 0.1] }, 0.05);
      s.put({ d: 0.12, f: [2300, 2700, 2050], a: 0.8, attack: 0.012, release: 0.03, h: [1, 0.25, 0.08] }, 0.03);
      const d = s.n(0.75, 1.0);
      const rate = s.n(58, 70);
      s.add({ d, f: [3250, 3500, 3450, 3350], a: 0.95, amp: [0.6, 1, 0.95, 0.5], attack: 0.04, release: 0.12, am: [rate, 0.85], fm: [rate, 0.09], h: [0.8, 0.1], noise: 0.1, q: 3 });
      s.add({ d: d * 0.95, f: [2500, 2650, 2600], a: 0.45, amp: [0.6, 1, 0.4], attack: 0.05, release: 0.14, am: [rate, 0.8], fm: [rate, 0.05] }, 0.02);
      s.rest(d);
    },
  },

  song_sparrow: {
    look: '3 evenly spaced bright notes, a low buzz, then a mixed trill: 2-3 s between 2 and 7 kHz',
    level: 0.6,
    compose(s) {
      const intro = s.n(3300, 4300);
      for (let i = 0; i < 3; i++) s.put({ d: 0.085, f: [intro * 1.12, intro, intro * 1.05], a: 0.7 + i * 0.08, attack: 0.008, release: 0.025, h: [1, 0.1] }, 0.165 - i * 0.012);
      const buzz = s.n(2500, 3000);
      s.put({ d: s.n(0.24, 0.34), f: [buzz, buzz * 1.03], a: 0.75, attack: 0.02, release: 0.03, am: [88, 0.8], fm: [88, 0.06], h: [1, 0.2], noise: 0.08 }, 0.05);
      const top = s.n(4300, 5600);
      const shape = s.pick([[1.15, 0.8], [0.82, 1.15, 0.9], [1, 0.76, 1.05]]).map((r) => r * top);
      const every = s.n(0.07, 0.095);
      for (let i = s.i(7, 11); i > 0; i--) s.put({ d: every * 0.68, f: shape, a: 0.85, attack: 0.005, release: 0.016, h: [1, 0.1] }, every * 0.32);
      // A few odd notes to finish.
      for (let i = s.i(2, 4); i > 0; i--) {
        const f = s.n(2900, 4600);
        s.put({ d: s.n(0.05, 0.11), f: [f, f * s.pick([0.78, 1.18])], a: s.n(0.55, 0.8), attack: 0.006, release: 0.02, h: [1, 0.12] }, s.n(0.02, 0.05));
      }
    },
  },

  american_crow: {
    look: '3-5 flat hoarse caws of a quarter second, harmonics 500 Hz apart, strongest at 1.2-1.8 kHz',
    level: 1.45,
    spread: 0.07,
    compose(s) {
      const d = s.n(0.22, 0.32);
      for (let i = s.i(3, 5); i > 0; i--) {
        s.put({ d, f: [470, 560, 555, 500], a: 0.95, amp: [0.8, 1, 0.95, 0.55], attack: 0.016, release: 0.05, rough: 0.55, noise: 0.14, q: 1, formants: [[1250, 260, 1], [1800, 320, 0.8], [2600, 420, 0.2]] }, s.n(0.17, 0.28));
      }
    },
  },

  red_tailed_hawk: {
    look: 'one hoarse scream of 2-3 s sliding down from about 3.2 to 1.8 kHz: kee-eeee-arr',
    level: 0.95,
    compose(s) {
      const d = s.n(2.0, 2.7);
      s.put({ d, f: [2500, 3150, 3250, 3100, 2850, 2500, 2050, 1750], a: 0.9, amp: [0.5, 1, 1, 0.9, 0.75, 0.55, 0.3], attack: 0.05, release: 0.3, rough: 0.4, am: [92, 0.35], noise: 0.24, q: 3.4, h: [1, 0.2, 0.03] });
    },
  },

  bald_eagle: {
    look: 'thin, almost gull-like chirps: 1-2 slow whistles, then 5-8 quick ones tumbling from about 3.4 to 2.4 kHz',
    level: 0.6,
    compose(s) {
      for (let i = s.i(1, 2); i > 0; i--) s.put({ d: 0.16, f: [2600, 3300, 3000], a: 0.75, attack: 0.02, release: 0.04, h: [1, 0.12] }, 0.09);
      const count = s.i(5, 8);
      for (let i = 0; i < count; i++) {
        const f = 3300 - (900 * i) / count;
        s.put({ d: 0.1, f: [f * 0.86, f * 1.05, f * 0.84], a: 0.9 - (0.35 * i) / count, attack: 0.01, release: 0.03, h: [1, 0.16, 0.05] }, 0.05 + i * 0.006);
      }
    },
  },

  common_loon: {
    look: 'either a wail, gliding up from about 700 Hz to hold near 1.1 kHz and back, or a laughing tremolo of 9-12 shakes',
    level: 0.7,
    spread: 0.05,
    compose(s) {
      if (s.chance(0.5)) {
        const f = s.n(660, 740);
        for (let i = s.i(1, 2); i > 0; i--) {
          s.put({ d: s.n(1.9, 2.5), f: [f, f * 1.02, f * 1.5, f * 1.62, f * 1.6, f * 1.55, f * 1.05, f], a: 0.85, amp: [0.35, 0.7, 1, 1, 0.9, 0.7, 0.2], attack: 0.16, release: 0.4, h: [1, 0.16, 0.04] }, 0.6);
        }
        return;
      }
      for (let i = s.i(1, 2); i > 0; i--) {
        const count = s.i(9, 12);
        for (let k = 0; k < count; k++) {
          const arch = Math.sin((Math.PI * (k + 0.7)) / count);
          const f = 1080 + 240 * arch;
          s.put({ d: 0.115, f: [f * 0.88, f * 1.16, f * 0.92], a: 0.5 + 0.45 * arch, attack: 0.02, release: 0.035, h: [1, 0.15, 0.03] }, 0.012);
        }
        s.rest(0.5);
      }
    },
  },

  great_horned_owl: {
    look: '5 soft deep hoots near 300 Hz: hoo, a quick double, then two long: hoo-h-HOO-hoo-hoo',
    level: 0.8,
    spread: 0.08,
    compose(s) {
      const hoot = (d: number, f: number, a: number, gap: number) => s.put({ d, f: [f * 0.95, f, f, f * 0.97], a, attack: 0.05, release: Math.min(0.12, d * 0.4), h: [1, 0.13, 0.05, 0.015] }, gap);
      const f = s.n(285, 315);
      hoot(0.42, f, 0.75, 0.22);
      hoot(0.13, f * 1.02, 0.6, 0.07);
      hoot(0.24, f * 1.05, 0.95, 0.42);
      hoot(0.44, f, 0.9, 0.34);
      hoot(0.46, f * 0.98, 0.85, 0);
    },
  },

  northern_saw_whet_owl: {
    look: 'a mechanical row of 10-18 whistled toots on one pitch near 1.1 kHz, two a second',
    level: 0.45,
    spread: 0.05,
    compose(s) {
      const f = 1100;
      const gap = s.n(0.37, 0.44);
      const count = s.i(10, 18);
      for (let i = 0; i < count; i++) s.put({ d: 0.11, f: [f * 0.96, f, f * 0.99], a: 0.9 * Math.min(1, 0.5 + i * 0.12), attack: 0.02, release: 0.035, h: [1, 0.05] }, gap);
    },
  },

  mallard: {
    look: '5-9 nasal quacks, the first loudest and longest, each softer and shorter than the last',
    level: 1.25,
    spread: 0.06,
    compose(s) {
      const count = s.i(5, 9);
      for (let i = 0; i < count; i++) {
        const u = i / count;
        s.put({ d: 0.23 - 0.11 * u, f: [250, 290, 270, 220], a: 1 - 0.55 * u, amp: [0.8, 1, 0.8, 0.4], attack: 0.01, release: 0.04, rough: 0.35, noise: 0.05, q: 1, formants: [[1150, 260, 1], [1850, 330, 0.8], [2700, 400, 0.3]] }, 0.1 - 0.03 * u);
      }
    },
  },

  canada_goose: {
    look: '3-6 honks that break upward from about 300 to 600 Hz part way through, with strong harmonics to 2 kHz',
    level: 1.25,
    spread: 0.1,
    compose(s) {
      for (let i = s.i(3, 6); i > 0; i--) {
        s.put({ d: 0.1, f: [300, 330], a: 0.65, attack: 0.012, release: 0.01, rough: 0.2, formants: [[640, 200, 1], [1250, 280, 0.6]] });
        s.put({ d: s.n(0.18, 0.26), f: [560, 620, 590, 520], a: 1, amp: [0.9, 1, 0.8, 0.4], attack: 0.008, release: 0.05, rough: 0.15, formants: [[620, 220, 1], [1220, 300, 0.85], [1850, 380, 0.4]] }, s.n(0.22, 0.5));
      }
    },
  },

  ruby_throated_hummingbird: {
    look: 'scattered squeaky chips at 6-9 kHz over a faint low hum of wings',
    level: 0.55,
    compose(s) {
      const count = s.i(6, 11);
      for (let i = 0; i < count; i++) {
        const f = s.n(6600, 7800);
        s.put({ d: 0.032, f: [f, f * 1.12, f * 0.88], a: s.n(0.6, 0.95), attack: 0.004, release: 0.012 }, s.chance(0.6) ? s.n(0.05, 0.09) : s.n(0.18, 0.34));
      }
      s.notes.push({ t: 0, d: Math.max(0.8, s.at), f: 106, a: 0.07, h: [1, 0.6, 0.3], attack: 0.15, release: 0.25, am: [13, 0.2] });
    },
  },

  mourning_dove: {
    look: 'one low coo that jumps up and back, then 3 slow level coos near 480 Hz: coo-OO-oo, oo, oo',
    level: 0.6,
    spread: 0.05,
    compose(s) {
      const f = s.n(465, 495);
      const coo = (d: number, shape: number[], a: number, gap: number) => s.put({ d, f: shape.map((r) => r * f), a, attack: 0.07, release: 0.12, h: [1, 0.05, 0.015] }, gap);
      coo(0.85, [0.98, 1, 1.32, 1.3, 1.02, 0.98], 0.8, 0.34);
      coo(0.5, [1, 1.02, 1], 0.95, 0.3);
      coo(0.52, [1, 1.01, 0.99], 0.85, 0.3);
      coo(0.55, [1, 1, 0.97], 0.75, 0);
    },
  },

  coyote: {
    look: 'a few yaps breaking into 2-3 wavering howls between 500 Hz and 1.6 kHz, with yips over the top',
    level: 1.05,
    spread: 0.12,
    compose(s) {
      for (let i = s.i(2, 4); i > 0; i--) s.put({ d: 0.11, f: [620, 940, 700], a: 0.7, attack: 0.01, release: 0.035, rough: 0.3, formants: [[900, 260, 1], [1700, 380, 0.6]] }, s.n(0.08, 0.15));
      s.rest(0.12);
      for (let i = s.i(2, 3); i > 0; i--) {
        const top = s.n(980, 1300);
        s.add({ d: s.n(1.2, 1.9), f: [top * 0.55, top, top * 1.04, top * 0.9, top * 1.05, top * 0.82, top * 0.6], a: 0.85, amp: [0.5, 1, 0.95, 0.9, 0.7, 0.25], attack: 0.08, release: 0.25, h: [1, 0.35, 0.14, 0.05], fm: [s.n(4.5, 6.5), 0.02], pan: s.n(-0.3, 0.3) });
        const yips = s.i(2, 5);
        for (let k = 0; k < yips; k++) s.add({ d: 0.09, f: [900, 1500, 1050], a: s.n(0.25, 0.45), attack: 0.01, release: 0.03, h: [1, 0.3, 0.1], pan: s.n(-0.7, 0.7) }, 0.25 + k * s.n(0.17, 0.26));
        s.rest(s.n(1.1, 1.6));
      }
    },
  },

  eastern_gray_squirrel: {
    look: 'a scolding row of raspy kuks about 4 a second, often ending in a drawn-out, whining quaaa',
    level: 1.05,
    compose(s) {
      for (let i = s.i(5, 9); i > 0; i--) s.put({ d: 0.065, f: [620, 700, 560], a: 0.9, attack: 0.004, release: 0.02, rough: 0.5, noise: 0.22, q: 1.5, formants: [[2300, 500, 1], [3700, 700, 0.6], [1300, 260, 0.35]] }, s.n(0.13, 0.2));
      if (s.chance(0.65)) s.put({ d: s.n(0.55, 0.85), f: [640, 760, 730, 640, 560], a: 0.8, amp: [0.8, 1, 0.8, 0.45], attack: 0.03, release: 0.14, rough: 0.35, am: [34, 0.35], noise: 0.12, q: 1.4, formants: [[2100, 450, 1], [3400, 650, 0.5]] });
    },
  },

  woodchuck: {
    look: 'one piercing whistle near 3.5 kHz, then a quick tumble of softer, lower notes',
    level: 0.7,
    compose(s) {
      s.put({ d: s.n(0.2, 0.28), f: [3000, 3700, 3650, 3300], a: 1, attack: 0.012, release: 0.04, h: [1, 0.12] }, 0.09);
      const count = s.i(5, 8);
      for (let i = 0; i < count; i++) s.put({ d: 0.05, f: [2900 - i * 110, 2400 - i * 100], a: 0.55 - i * 0.045, attack: 0.006, release: 0.018, h: [1, 0.25, 0.08] }, 0.035);
    },
  },

  northern_flying_squirrel: {
    look: 'soft thin chirps at 4-6 kHz, one or two a second',
    level: 0.42,
    compose(s) {
      for (let i = s.i(4, 8); i > 0; i--) {
        const f = s.n(4600, 5300);
        s.put({ d: s.n(0.05, 0.08), f: [f * 0.9, f * 1.08, f * 0.94], a: s.n(0.6, 0.9), attack: 0.012, release: 0.025, h: [1, 0.06] }, s.n(0.3, 0.65));
      }
    },
  },

  american_toad: {
    look: 'one unbroken musical trill on a single pitch near 1.6 kHz, about 35 pulses a second for 6-12 s',
    level: 0.5,
    spread: 0.08,
    compose(s) {
      const every = 1 / s.n(32, 39);
      const count = Math.round(s.n(6.5, 11) / every);
      const f = 1600;
      for (let i = 0; i < count; i++) {
        const u = i / count;
        s.add({ d: every * 0.82, f: [f * 0.985, f, f * 0.995], a: Math.min(1, 0.15 + u * 7) * (u > 0.96 ? 0.7 : 1), attack: 0.006, release: 0.012, h: [1, 0.04] });
        s.rest(every);
      }
    },
  },
};
