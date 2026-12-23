import { limiter, noteBuffer } from './graph';
import { seededRng, splitScore, Take, scoreDuration, type Note } from './Score';
import { compose } from './voices';

interface Voice {
  /** Metres at which it has dropped to half. */
  carries: number;
  compose(s: Take): void;
}

/** One goose: the voice breaks upward in the middle, honk to hink. */
function honk(s: Take, later: number, a: number): void {
  const f = s.n(270, 400);
  const d = s.n(0.16, 0.3);
  s.add({
    d, f: [f * 0.9, f, f * s.n(1.45, 1.7), f * 1.5, f * 1.2], a, amp: [0.5, 1, 0.9, 0.7, 0.2], attack: 0.018, release: 0.06, rough: 0.25, noise: 0.05,
    formants: [[1050, 260, 1], [1900, 400, 0.6], [620, 180, 0.45]], pan: s.n(-0.35, 0.35),
  }, later);
}

/** Sounds that belong to one moment of the year and to nothing else. */
export const WONDER_VOICES = {
  /** The woodcock on the ground. */
  peent: {
    carries: 34,
    compose(s) {
      s.add({ d: 0.25, f: [3300, 4000, 3950, 3500], a: 0.9, attack: 0.025, release: 0.035, h: [1, 0.12], am: [168, 0.85], fm: [84, 0.09], noise: 0.22, q: 2.5 });
      s.add({ d: 0.24, f: [2700, 3000, 2800], a: 0.35, attack: 0.03, release: 0.04, am: [168, 0.85], fm: [84, 0.08] });
    },
  },
  /** Air through his outer wing feathers on the climb: four seconds of it, faster and higher as he goes. */
  twitter: {
    carries: 46,
    compose(s) {
      for (let i = 0; i < 66; i++) {
        const lift = 1 + (0.12 * i) / 66;
        s.add({ d: 0.03, f: [4300 * lift, 5300 * lift, 4900 * lift], a: s.n(0.35, 0.55), attack: 0.006, release: 0.012 });
        s.rest(s.n(0.052, 0.066));
      }
    },
  },
  /** The song of the fall: liquid chirps in threes and fours. */
  tumble: {
    carries: 60,
    compose(s) {
      for (let group = 0; group < 7; group++) {
        const top = 5200 - group * 120 + s.n(-150, 150);
        for (let i = 0; i < 4; i++) {
          const f = top * (1 - i * 0.11);
          s.put({ d: 0.07, f: [f * 0.86, f, f * 0.76], a: 0.95 - i * 0.08, h: [1, 0.05] }, 0.032);
        }
        s.rest(s.n(0.1, 0.2));
      }
    },
  },
  /** A flock on the move, everyone talking. */
  geese: {
    carries: 105,
    compose(s) {
      for (let i = 0; i < 15; i++) honk(s, s.n(0, 3.2), s.n(0.2, 0.75));
      // A pair answering each other, close together.
      for (let i = 0; i < 3; i++) {
        honk(s, 0.6 + i * 0.42, 0.7);
        honk(s, 0.82 + i * 0.42, 0.55);
      }
    },
  },
  /** A split running across the ice: the high notes outrun the low. */
  iceWhistle: {
    carries: 90,
    compose(s) {
      const top = s.n(2600, 4200);
      const d = s.n(0.5, 0.9);
      s.add({ d, f: [top, top * 0.42, top * 0.2, top * 0.115, top * 0.07, 92], a: 0.75, amp: [0.5, 1, 0.85, 0.6, 0.4, 0.15], attack: 0.001, release: 0.2, h: [1, 0.2, 0.06], noise: 0.06, q: 14 });
      s.add({ d: d * 1.5, f: [top * 0.7, top * 0.3, top * 0.14, 88], a: 0.3, amp: [0.3, 1, 0.5, 0.1], attack: 0.004, release: 0.3, pan: s.n(-0.6, 0.6) }, s.n(0.12, 0.3));
      s.add({ d: 0.03, f: 3800, a: 0.45, noise: 1, q: 0.8, attack: 0.001, decay: 0.008 });
    },
  },
  /** The whole sheet moving: more felt than heard. */
  iceBoom: {
    carries: 120,
    compose(s) {
      const f = s.n(48, 66);
      s.add({ d: 2.6, f: [f * 1.7, f * 1.1, f, f * 0.94], a: 0.95, attack: 0.012, decay: 0.7, release: 0.5, h: [1, 0.5, 0.22, 0.1] });
      s.add({ d: 1.4, f: [190, 120, 95], a: 0.5, attack: 0.004, decay: 0.28, noise: 0.5, q: 1.4 });
      for (let i = s.i(3, 6); i > 0; i--) s.add({ d: s.n(0.2, 0.5), f: [s.n(260, 420), s.n(90, 130)], a: s.n(0.1, 0.25), attack: 0.003, decay: 0.09, pan: s.n(-0.7, 0.7) }, s.n(0.25, 2));
    },
  },
  /** A trout taking a fly off the top: a kiss and a drip. */
  sip: {
    carries: 9,
    compose(s) {
      s.add({ d: 0.07, f: [420, 780, 1150], a: 0.5, attack: 0.004, release: 0.02, noise: 0.35, q: 3 });
      s.add({ d: 0.16, f: [900, 620], a: 0.22, attack: 0.01, decay: 0.05, noise: 0.9, q: 1.2 }, 0.05);
      s.add({ d: 0.05, f: [1300, 1900], a: 0.16, attack: 0.002, decay: 0.014 }, s.n(0.16, 0.3));
    },
  },
  /** Leaves landing on leaves. Three seconds, meant to overlap itself. */
  patter: {
    carries: 26,
    compose(s) {
      for (let i = 0; i < 60; i++) {
        s.add({ d: s.n(0.012, 0.04), f: s.n(2600, 6200), a: s.n(0.03, 0.2), noise: 1, q: 1.1, attack: 0.002, decay: s.n(0.004, 0.014), pan: s.n(-0.95, 0.95) }, s.n(0, 3));
      }
    },
  },
  /** A bull moose: a short nasal grunt from very deep in the chest. */
  bullGrunt: {
    carries: 70,
    compose(s) {
      const f = s.n(82, 98);
      s.add({ d: 0.3, f: [f * 0.92, f * 1.12, f], a: 0.95, amp: [0.6, 1, 0.3], attack: 0.025, release: 0.09, rough: 0.55, noise: 0.1, q: 1, formants: [[260, 90, 1], [540, 130, 0.65], [1150, 260, 0.2]] });
    },
  },
  /** A cow moose, calling: it wavers up, holds, and falls away. */
  cowMoan: {
    carries: 95,
    compose(s) {
      const f = s.n(205, 235);
      s.add({
        d: s.n(2.6, 3.4), f: [f * 0.8, f, f * 1.18, f * 1.22, f * 1.16, f * 1.02, f * 0.72], a: 0.8, amp: [0.25, 0.7, 1, 1, 0.9, 0.6, 0.15], attack: 0.18, release: 0.4,
        fm: [4.6, 0.022], rough: 0.22, noise: 0.05, formants: [[430, 120, 1], [860, 170, 0.6], [2150, 350, 0.18]],
      });
    },
  },
  /** Big soft wings against lamp glass. */
  mothWings: {
    carries: 3.2,
    compose(s) {
      for (let i = s.i(5, 11); i > 0; i--) s.put({ d: 0.03, f: s.n(240, 420), a: s.n(0.12, 0.35), noise: 0.8, q: 1.4, attack: 0.004, decay: 0.01 }, s.n(0.035, 0.07));
      if (s.chance(0.6)) s.add({ d: 0.05, f: 2600, a: 0.1, attack: 0.001, decay: 0.012 });
    },
  },
} satisfies Record<string, Voice>;
export type WonderVoice = keyof typeof WONDER_VOICES;

export function composeWonder(name: WonderVoice, take: number): Note[] {
  const s = new Take(seededRng(take, 131));
  (WONDER_VOICES[name] as Voice).compose(s);
  return s.notes;
}

/** Something sounding in the world. Move `x`, `y`, `z` and the sound goes with it. */
export interface Sounding {
  x: number;
  y: number;
  z: number;
  /** Seconds it will last. */
  readonly length: number;
}

interface Live extends Sounding {
  volume: number;
  carries: number;
  gain: GainNode;
  tone: BiquadFilterNode;
  pan: StereoPannerNode;
  pending: number;
}

const MOST = 9;
const CHUNK = 0.4;

/** Plays the year's special sounds from places in the world, some of them moving fast. */
export class WonderSound {
  private readonly ctx: BaseAudioContext;
  private readonly out: GainNode;
  private readonly live: Live[] = [];
  private readonly ear = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0 };
  private takes = 1;
  private since = 0;

  constructor(ctx: BaseAudioContext, output: AudioNode) {
    this.ctx = ctx;
    this.out = limiter(ctx, output);
  }

  update(dt: number, x: number, y: number, z: number, forwardX: number, forwardZ: number): void {
    const l = Math.hypot(forwardX, forwardZ) || 1;
    Object.assign(this.ear, { x, y, z, rightX: -forwardZ / l, rightZ: forwardX / l });
    this.since += dt;
    if (this.since < 0.05) return;
    this.since = 0;
    for (const s of this.live) this.locate(s, 0.07);
  }

  /** @param name one of the voices here, or the id of any animal that has one */
  play(name: WonderVoice | (string & {}), x: number, y: number, z: number, volume = 1): Sounding | null {
    if (this.live.length >= MOST) return null;
    const take = this.takes++;
    const own = name in WONDER_VOICES ? (name as WonderVoice) : null;
    const notes = own ? composeWonder(own, take) : compose(name, take % 5, take);
    if (!notes.length) return null;
    const { ctx } = this;
    const s: Live = {
      x, y, z, volume, length: scoreDuration(notes), carries: own ? WONDER_VOICES[own].carries : 40,
      gain: ctx.createGain(), tone: ctx.createBiquadFilter(), pan: ctx.createStereoPanner(), pending: 0,
    };
    s.tone.type = 'lowpass';
    s.tone.Q.value = 0;
    s.tone.connect(s.gain).connect(s.pan).connect(this.out);
    this.locate(s, 0);
    this.live.push(s);
    const chunks = splitScore(notes, CHUNK);
    s.pending = chunks.length;
    const start = ctx.currentTime + 0.04;
    const next = (i: number): void => {
      const source = ctx.createBufferSource();
      source.buffer = noteBuffer(ctx, chunks[i], take * 31 + i);
      source.connect(s.tone);
      source.onended = () => {
        source.disconnect();
        if (--s.pending <= 0) this.finish(s);
      };
      source.start(Math.max(ctx.currentTime, start + Math.min(...chunks[i].map((n) => n.t))));
      if (i + 1 < chunks.length) setTimeout(() => next(i + 1), 40);
    };
    next(0);
    return s;
  }

  private locate(s: Live, glide: number): void {
    const dx = s.x - this.ear.x;
    const dz = s.z - this.ear.z;
    const d = Math.hypot(dx, s.y - this.ear.y, dz);
    const level = s.volume / (1 + (d / s.carries) ** 1.7);
    const side = ((dx * this.ear.rightX + dz * this.ear.rightZ) / Math.max(d, 0.01)) * 0.85 * Math.min(1, d / 2);
    const cutoff = Math.max(1400, 17000 * Math.exp(-d / (s.carries * 2.2)));
    if (!glide) {
      s.gain.gain.value = level;
      s.pan.pan.value = side;
      s.tone.frequency.value = cutoff;
      return;
    }
    const now = this.ctx.currentTime;
    s.gain.gain.setTargetAtTime(level, now, glide);
    s.pan.pan.setTargetAtTime(side, now, glide);
    s.tone.frequency.setTargetAtTime(cutoff, now, glide);
  }

  private finish(s: Live): void {
    const i = this.live.indexOf(s);
    if (i >= 0) this.live.splice(i, 1);
    s.tone.disconnect();
    s.gain.disconnect();
    s.pan.disconnect();
  }
}
