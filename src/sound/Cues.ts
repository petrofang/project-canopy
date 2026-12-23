import { limiter, noteBuffer } from './graph';
import { seededRng, Take, type Note } from './Score';

/** Every small interface sound, by name. */
export const CUES = {
  /** Something is written in the logbook. */
  pencil(s: Take): void {
    for (let stroke = s.i(4, 6); stroke > 0; stroke--) {
      const d = s.n(0.05, 0.13);
      const f = s.n(2300, 3300);
      s.put({ d, f: [f, f * s.n(1.1, 1.5), f * 0.9], a: s.n(0.2, 0.34), amp: [0.4, 1, 0.6], noise: 1, q: 1.3, am: [s.n(70, 120), 0.45], attack: 0.012, release: 0.03 }, s.n(0.02, 0.07));
    }
    // The full stop.
    if (s.chance(0.5)) s.add({ d: 0.03, f: 900, a: 0.2, noise: 0.7, q: 2, attack: 0.001, decay: 0.007 }, 0.05);
  },

  pageTurn(s: Take): void {
    s.add({ d: 0.34, f: [1100, 2100, 3600, 2600], a: 0.26, amp: [0.15, 0.6, 1, 0.25], noise: 1, q: 0.8, am: [23, 0.35], attack: 0.06, release: 0.1, pan: 0.3 });
    s.add({ d: 0.13, f: [700, 480], a: 0.34, noise: 1, q: 0.9, attack: 0.008, decay: 0.045, pan: -0.25 }, 0.33);
    s.add({ d: 0.05, f: 3200, a: 0.12, noise: 1, q: 1, attack: 0.004, decay: 0.012, pan: -0.25 }, 0.34);
  },

  /** Something new has been noticed: three soft tines rising. */
  discovery(s: Take): void {
    const root = s.pick([392, 440, 349.2]);
    [1, 1.5, 2.25].forEach((r, i) => tine(s, root * r, 0.15 - i * 0.015, i * 0.13, i * 0.25 - 0.25));
  },

  /** A case comes together: the same tines as a small tune that arrives home. */
  caseSolved(s: Take): void {
    const root = 293.7;
    const tune: Array<[number, number, number]> = [[1, 0, 0.13], [1.5, 0.22, 0.13], [1.25, 0.44, 0.12], [1.6875, 0.66, 0.13], [1.5, 0.99, 0.13], [2, 1.32, 0.15]];
    for (const [r, at, a] of tune) tine(s, root * r, a, at + s.n(0, 0.015), s.n(-0.3, 0.3));
    tine(s, root / 2, 0.12, 1.33, -0.15);
    tine(s, root * 1.25, 0.08, 1.36, 0.3);
  },

  /** A page has been added to the field guide. */
  newPage(s: Take): void {
    CUES.pageTurn(s);
    tine(s, 523.3, 0.13, 0.42, -0.2);
    tine(s, 784, 0.12, 0.56, 0.2);
  },

  /** The increment borer biting into a trunk: two turns of dry wood on steel. */
  borer(s: Take): void {
    for (let turn = 0; turn < 2; turn++) {
      const f = s.n(150, 185);
      s.put({
        d: s.n(0.42, 0.55), f: [f * 0.8, f * 1.1, f * 1.35, f * 1.2], a: 0.22, amp: [0.2, 0.8, 1, 0.3], attack: 0.06, release: 0.12, rough: 0.6,
        noise: 0.12, q: 1, formants: [[620, 130, 1], [1180, 180, 0.6], [2100, 300, 0.2]],
      }, 0.13);
    }
    s.add({ d: 0.06, f: 480, a: 0.2, attack: 0.001, decay: 0.014, h: [1, 0.4] });
  },

  /** A hand lens swung open and locked. */
  loupe(s: Take): void {
    s.add({ d: 0.02, f: 2100, a: 0.26, noise: 0.6, q: 4, attack: 0.001, decay: 0.004 });
    s.add({ d: 0.06, f: 3150, a: 0.1, attack: 0.001, decay: 0.012 });
    s.add({ d: 0.025, f: 1500, a: 0.36, noise: 0.5, q: 4, attack: 0.001, decay: 0.006 }, 0.085);
    s.add({ d: 0.09, f: 2380, a: 0.12, attack: 0.001, decay: 0.02 }, 0.085);
  },

  /** One notch of the compass ring under the thumb. */
  ringNotch(s: Take): void {
    s.add({ d: 0.02, f: s.n(1750, 2050), a: 0.16, noise: 0.65, q: 4, attack: 0.001, decay: 0.0035 });
    s.add({ d: 0.03, f: s.n(620, 700), a: 0.1, noise: 0.4, q: 2, attack: 0.001, decay: 0.006 });
  },

  /** The ring dropping into place with the needle in the shed. */
  ringHome(s: Take): void {
    s.add({ d: 0.03, f: 1420, a: 0.2, noise: 0.5, q: 4, attack: 0.001, decay: 0.005 });
    s.add({ d: 0.07, f: [430, 380], a: 0.22, noise: 0.3, q: 2, attack: 0.002, decay: 0.016 }, 0.004);
  },

  /** Field glasses lifted from the chest: the strap slides, then rubber cups settle against the brow. */
  glassesUp(s: Take): void {
    s.add({ d: 0.2, f: [900, 1700, 1200], a: 0.11, amp: [0.2, 1, 0.3], noise: 1, q: 0.8, am: [31, 0.3], attack: 0.05, release: 0.08 });
    s.add({ d: 0.03, f: s.n(1900, 2300), a: 0.07, noise: 0.5, q: 5, attack: 0.001, decay: 0.006, pan: 0.2 }, 0.1);
    s.add({ d: 0.07, f: [240, 170], a: 0.2, noise: 0.8, q: 1.1, attack: 0.006, decay: 0.022 }, 0.31);
  },

  /** Let down again to hang against a jacket. */
  glassesDown(s: Take): void {
    s.add({ d: 0.17, f: [1500, 900], a: 0.09, amp: [0.3, 1, 0.2], noise: 1, q: 0.8, am: [27, 0.3], attack: 0.03, release: 0.08 });
    s.add({ d: 0.08, f: [210, 130], a: 0.22, noise: 0.75, q: 1, attack: 0.004, decay: 0.024 }, 0.24);
  },

  /** The focus wheel: old grease and fine threads. */
  focusWheel(s: Take): void {
    s.add({ d: 0.09, f: [s.n(620, 700), s.n(760, 860)], a: 0.1, amp: [0.3, 1, 0.4], noise: 0.9, q: 2.2, am: [s.n(85, 110), 0.7], attack: 0.015, release: 0.04 });
  },
};
export type CueName = keyof typeof CUES;

/** One plucked kalimba tine: a warm fundamental, a brief glassy overtone and the thumb leaving the metal. */
function tine(s: Take, f: number, a: number, later: number, pan: number): void {
  s.add({ d: 1.6, f, a, attack: 0.004, decay: 0.42, release: 0.3, pan }, later);
  s.add({ d: 0.7, f: f * 2.01, a: a * 0.16, attack: 0.004, decay: 0.16, pan }, later);
  s.add({ d: 0.22, f: f * 5.4, a: a * 0.09, attack: 0.002, decay: 0.05, pan }, later);
  s.add({ d: 0.03, f: 420, a: a * 0.5, noise: 1, q: 1.2, attack: 0.002, decay: 0.008, pan }, later);
}

export function composeCue(name: CueName, take: number): Note[] {
  const s = new Take(seededRng(take, 77));
  CUES[name](s);
  return s.notes;
}

/** Quiet sounds for the logbook and the hand tools. Each performance is slightly different. */
export class Cues {
  private readonly ctx: BaseAudioContext;
  private readonly out: GainNode;
  private takes = Math.floor(Math.random() * 1e6);

  constructor(ctx: BaseAudioContext, output: AudioNode) {
    this.ctx = ctx;
    this.out = limiter(ctx, output);
  }

  play(name: CueName, volume = 1): void {
    const take = this.takes++;
    const source = this.ctx.createBufferSource();
    source.buffer = noteBuffer(this.ctx, composeCue(name, take), take);
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.out);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  }

  pencil(): void {
    this.play('pencil');
  }

  pageTurn(): void {
    this.play('pageTurn');
  }

  discovery(): void {
    this.play('discovery');
  }

  caseSolved(): void {
    this.play('caseSolved');
  }

  newPage(): void {
    this.play('newPage');
  }

  borer(): void {
    this.play('borer');
  }

  loupe(): void {
    this.play('loupe');
  }
}
