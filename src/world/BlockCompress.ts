/**
 * Block compression for the authored textures: BC1 for colour, BC3 for colour with a height or opacity in alpha,
 * BC5 for normals. It runs in a worker while the title screen is up and cuts the memory to a quarter or an eighth, which
 * matters on laptops whose graphics share the main memory. Pure arithmetic on arrays, no browser needed.
 */

/** Endpoints and two-bit indices for sixteen colours: the two colours furthest apart along the block's main direction. */
function colorBlock(px: Uint8ClampedArray, out: Uint32Array, o: number): void {
  let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0, mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < 64; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (r < r0) r0 = r;
    if (r > r1) r1 = r;
    if (g < g0) g0 = g;
    if (g > g1) g1 = g;
    if (b < b0) b0 = b;
    if (b > b1) b1 = b;
    mr += r;
    mg += g;
    mb += b;
  }
  mr >>= 4;
  mg >>= 4;
  mb >>= 4;
  // Which way red and blue run as green rises.
  let crg = 0, cbg = 0;
  for (let i = 0; i < 64; i += 4) {
    const g = px[i + 1] - mg;
    crg += (px[i] - mr) * g;
    cbg += (px[i + 2] - mb) * g;
  }
  const dr = crg < 0 ? r0 - r1 : r1 - r0;
  const dg = g1 - g0;
  const db = cbg < 0 ? b0 - b1 : b1 - b0;
  let lo = Infinity, hi = -Infinity, at0 = 0, at1 = 0;
  for (let i = 0; i < 64; i += 4) {
    const d = px[i] * dr + px[i + 1] * dg + px[i + 2] * db;
    if (d < lo) {
      lo = d;
      at0 = i;
    }
    if (d > hi) {
      hi = d;
      at1 = i;
    }
  }
  // Pull the ends in a little: most pixels lie between the extremes.
  const inset = (a: number, b: number) => a + ((b - a) >> 4);
  let c1 = pack565(inset(px[at0], px[at1]), inset(px[at0 + 1], px[at1 + 1]), inset(px[at0 + 2], px[at1 + 2]));
  let c0 = pack565(inset(px[at1], px[at0]), inset(px[at1 + 1], px[at0 + 1]), inset(px[at1 + 2], px[at0 + 2]));
  if (c0 < c1) [c0, c1] = [c1, c0];
  out[o] = (c0 | (c1 << 16)) >>> 0;
  if (c0 === c1) {
    out[o + 1] = 0;
    return;
  }
  const ar = ((c0 >> 11) * 527 + 23) >> 6, ag = (((c0 >> 5) & 63) * 259 + 33) >> 6, ab = ((c0 & 31) * 527 + 23) >> 6;
  const vr = (((c1 >> 11) * 527 + 23) >> 6) - ar, vg = ((((c1 >> 5) & 63) * 259 + 33) >> 6) - ag, vb = (((c1 & 31) * 527 + 23) >> 6) - ab;
  const k = 3 / (vr * vr + vg * vg + vb * vb);
  let bits = 0;
  for (let i = 15; i >= 0; i--) {
    const p = i * 4;
    const t = ((px[p] - ar) * vr + (px[p + 1] - ag) * vg + (px[p + 2] - ab) * vb) * k;
    // Steps from the first colour to the second are numbered 0, 2, 3, 1.
    bits = (bits << 2) | (t < 0.5 ? 0 : t < 1.5 ? 2 : t < 2.5 ? 3 : 1);
  }
  out[o + 1] = bits >>> 0;
}

const pack565 = (r: number, g: number, b: number): number => (((r * 31 + 128) / 255) << 11) | (((g * 63 + 128) / 255) << 5) | ((b * 31 + 128) / 255);

/** One channel of sixteen pixels in eight even steps. */
function channelBlock(px: Uint8ClampedArray, channel: number, out: Uint32Array, o: number): void {
  let lo = 255, hi = 0;
  for (let i = channel; i < 64; i += 4) {
    const v = px[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === hi) {
    out[o] = hi | (lo << 8);
    out[o + 1] = 0;
    return;
  }
  const k = 7 / (hi - lo);
  // 48 bits of three-bit indices, split across the words: 16 in the first, 32 in the second.
  let low = 0, high = 0;
  for (let i = 15; i >= 0; i--) {
    const step = ((hi - px[i * 4 + channel]) * k + 0.5) | 0;
    const code = step === 0 ? 0 : step === 7 ? 1 : step + 1;
    if (i < 8) low |= code << (i * 3);
    else high |= code << ((i - 8) * 3);
  }
  out[o] = (hi | (lo << 8) | ((low & 0xffff) << 16)) >>> 0;
  out[o + 1] = ((low >>> 16) | (high << 8)) >>> 0;
}

export type BlockFormat = 'bc1' | 'bc3' | 'bc5';

export interface Level {
  data: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

/** Compresses one RGBA image. */
export function compress(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, format: BlockFormat): Uint8Array<ArrayBuffer> {
  const cols = Math.max(1, Math.ceil(width / 4));
  const rows = Math.max(1, Math.ceil(height / 4));
  const words = format === 'bc1' ? 2 : 4;
  const out = new Uint32Array(cols * rows * words);
  const block = new Uint8ClampedArray(64);
  const from = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height);
  const to = new Uint32Array(block.buffer);
  let o = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, o += words) {
      for (let j = 0; j < 4; j++) {
        const row = Math.min(height - 1, y * 4 + j) * width;
        for (let i = 0; i < 4; i++) to[j * 4 + i] = from[row + Math.min(width - 1, x * 4 + i)];
      }
      if (format === 'bc1') colorBlock(block, out, o);
      else if (format === 'bc3') {
        channelBlock(block, 3, out, o);
        colorBlock(block, out, o + 2);
      } else {
        channelBlock(block, 0, out, o);
        channelBlock(block, 1, out, o + 2);
      }
    }
  }
  return new Uint8Array(out.buffer);
}

/** Every mip level of an image, each half the last. With `cutout`, colour is weighted by alpha so edges keep their own colour. */
export function mipChain(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, cutout = false): Array<{ data: Uint8ClampedArray | Uint8Array; width: number; height: number }> {
  const levels = [{ data: rgba, width, height }];
  while (width > 1 || height > 1) {
    const src = levels[levels.length - 1].data;
    const w = Math.max(1, width >> 1);
    const h = Math.max(1, height >> 1);
    const dx = width > 1 ? 4 : 0;
    const dy = height > 1 ? width * 4 : 0;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0, o = 0; y < h; y++) {
      for (let x = 0; x < w; x++, o += 4) {
        const a = y * dy * 2 + x * dx * 2;
        const b = a + dx, c = a + dy, d = c + dx;
        const sum = src[a + 3] + src[b + 3] + src[c + 3] + src[d + 3];
        if (cutout && sum > 0) for (let k = 0; k < 3; k++) out[o + k] = (src[a + k] * src[a + 3] + src[b + k] * src[b + 3] + src[c + k] * src[c + 3] + src[d + k] * src[d + 3]) / sum;
        else for (let k = 0; k < 3; k++) out[o + k] = (src[a + k] + src[b + k] + src[c + k] + src[d + k] + 2) >> 2;
        out[o + 3] = (sum + 2) >> 2;
      }
    }
    levels.push({ data: out, width: w, height: h });
    width = w;
    height = h;
  }
  if (cutout) {
    // Clear pixels carry no colour of their own; give them their neighbourhood's, or filtering fringes every edge.
    for (let l = levels.length - 2; l >= 0; l--) {
      const { data, width: w, height: h } = levels[l];
      const up = levels[l + 1];
      for (let y = 0, o = 0; y < h; y++) {
        for (let x = 0; x < w; x++, o += 4) {
          if (data[o + 3] > 8) continue;
          const p = (Math.min(up.height - 1, y >> 1) * up.width + Math.min(up.width - 1, x >> 1)) * 4;
          data[o] = up.data[p];
          data[o + 1] = up.data[p + 1];
          data[o + 2] = up.data[p + 2];
        }
      }
    }
  }
  return levels;
}