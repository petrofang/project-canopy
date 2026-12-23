import { renderNotes, renderSteps, type Note } from './Score';

/** A fixed soft limiter: untouched up to half scale, then bending so nothing ever leaves it above 0.85. */
export function limiter(ctx: BaseAudioContext, output: AudioNode): GainNode {
  const reach = 4;
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = ((i / (curve.length - 1)) * 2 - 1) * reach;
    const size = Math.abs(x);
    curve[i] = Math.sign(x) * (size < 0.5 ? size : 0.5 + 0.35 * Math.tanh((size - 0.5) / 0.35));
  }
  const shaper = ctx.createWaveShaper();
  shaper.curve = curve;
  // The curve is indexed −1…1, so shrink the signal to fit its wider reach.
  const input = ctx.createGain();
  input.gain.value = 1 / reach;
  input.connect(shaper).connect(output);
  return input;
}

export function noteBuffer(ctx: BaseAudioContext, notes: readonly Note[], seed: number): AudioBuffer {
  const r = renderNotes(notes, ctx.sampleRate, seed);
  const buffer = ctx.createBuffer(r.right ? 2 : 1, r.left.length, ctx.sampleRate);
  buffer.copyToChannel(r.left, 0);
  if (r.right) buffer.copyToChannel(r.right, 1);
  return buffer;
}

/** A buffer of exactly `length` seconds whose notes wrap around the end, so it loops without a seam. */
export function* loopBuffer(ctx: BaseAudioContext, notes: readonly Note[], length: number, seed: number): Generator<void, AudioBuffer> {
  const r = yield* renderSteps(notes, ctx.sampleRate, seed);
  const samples = Math.round(length * ctx.sampleRate);
  const buffer = ctx.createBuffer(r.right ? 2 : 1, samples, ctx.sampleRate);
  const shift = Math.round(r.start * ctx.sampleRate);
  const wrap = (from: Float32Array, to: Float32Array) => {
    for (let i = 0; i < from.length; i++) to[(i + shift) % samples] += from[i];
  };
  wrap(r.left, buffer.getChannelData(0));
  yield;
  if (r.right) wrap(r.right, buffer.getChannelData(1));
  return buffer;
}
