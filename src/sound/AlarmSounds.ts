import type { AlarmSound } from '../nature/Wariness';
import type { FaunaRecord } from '../nature/types';

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Noises animals make in a hurry, which are not calls: a burst of wings, a splash, hoofs on the ground. */
export class AlarmSounds {
  private readonly ctx: BaseAudioContext;
  private readonly output: AudioNode;
  private readonly noise: AudioBuffer;

  constructor(ctx: BaseAudioContext, output: AudioNode) {
    this.ctx = ctx;
    this.output = output;
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** @param ear where the player stands, facing `ahead` */
  play(sound: AlarmSound, record: FaunaRecord, at: Point, volume: number, ear: Point, ahead: { x: number; z: number }): void {
    const dx = at.x - ear.x;
    const dz = at.z - ear.z;
    const d = Math.hypot(dx, dz) || 1;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.9, Math.min(0.9, (-ahead.z * dx + ahead.x * dz) / d));
    pan.connect(this.output);
    const level = Math.min(1, volume);
    const bulk = Math.min(1.5, record.lengthCm / 100);
    let end = 0.4;
    if (sound === 'wings') {
      // Short stiff wings beaten so fast that the strokes blur into a whir, fading as it goes.
      const rate = 20 - bulk * 9;
      const beats = Math.round(rate * 1.5);
      for (let i = 0; i < beats; i++) this.puff(pan, i / rate, 0.042, 520 - i * 5, 0.8, level * 0.5 * (1 - i / beats) ** 1.3);
      end = 1.8;
    } else if (sound === 'splash') {
      this.puff(pan, 0, 0.1, 700, 0.6, level * 0.45);
      this.puff(pan, 0.05, 0.35, 1900, 0.5, level * 0.2);
      end = 0.7;
    } else if (sound === 'bound') {
      if (volume < 0.4) this.thump(pan, 0, 95, level * 0.7);
      else {
        // Bounds, each landing on all four feet at once, with a crash of brush.
        for (let i = 0; i < 5; i++) {
          const fade = level * (1 - i * 0.17);
          this.thump(pan, i * 0.36, 78 - bulk * 12, fade * 0.7);
          this.puff(pan, i * 0.36 + 0.02, 0.14, 1500, 0.4, fade * 0.16);
        }
        end = 2.2;
      }
    }
    setTimeout(() => pan.disconnect(), (end + 0.3) * 1000);
  }

  private puff(to: AudioNode, after: number, seconds: number, hz: number, q: number, level: number): void {
    const t = this.ctx.currentTime + 0.01 + after;
    const source = this.ctx.createBufferSource();
    const band = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.noise;
    band.type = 'bandpass';
    band.frequency.value = hz;
    band.Q.value = q;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + seconds * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + seconds);
    source.connect(band).connect(gain).connect(to);
    source.start(t, Math.random() * 1.5, seconds + 0.02);
  }

  private thump(to: AudioNode, after: number, hz: number, level: number): void {
    const t = this.ctx.currentTime + 0.01 + after;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(hz * 0.5, t + 0.12);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.14);
    osc.connect(gain).connect(to);
    osc.start(t);
    osc.stop(t + 0.16);
  }
}
