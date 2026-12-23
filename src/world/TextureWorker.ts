/** Reads one authored texture off the main thread: fetch, decode, fold in the height, build mips and compress. */
import { compress, mipChain, type BlockFormat, type Level } from './BlockCompress';

export interface TextureJob {
  id: number;
  url: string;
  /** Greyscale image folded into alpha. */
  heightUrl?: string;
  width: number;
  height: number;
  /** Null leaves the pixels as they are. */
  format: BlockFormat | null;
  /** Alpha is opacity, not data. */
  cutout?: boolean;
}
export interface TextureResult {
  id: number;
  levels: Level[] | null;
  /** Files that could not be read. */
  missing: string[];
}

async function pixels(url: string, w: number, h: number): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const blob = await res.blob();
  // A dev server answers unknown paths with its HTML page.
  if (!blob.type.startsWith('image/')) throw new Error(`Not an image: ${url}`);
  const img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  // Bottom row first: v runs up, on both graphics backends.
  g.setTransform(1, 0, 0, -1, 0, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  img.close();
  return g.getImageData(0, 0, w, h).data;
}

export async function runJob(job: TextureJob): Promise<TextureResult> {
  const { id, url, heightUrl, width, height, format } = job;
  const missing: string[] = [];
  const [base, relief] = await Promise.all([url, heightUrl].map((u) => (u ? pixels(u, width, height).catch(() => (missing.push(u), null)) : null)));
  if (!base) return { id, levels: null, missing };
  if (heightUrl) for (let i = 0; i < base.length; i += 4) base[i + 3] = relief ? relief[i] : 128;
  const levels = mipChain(base, width, height, job.cutout).map((l) => ({
    width: l.width,
    height: l.height,
    data: format ? compress(l.data, l.width, l.height, format) : new Uint8Array(l.data.buffer as ArrayBuffer),
  }));
  return { id, levels, missing };
}

// Only inside a worker: the module is also imported directly where workers do not exist.
if ('importScripts' in globalThis) {
  self.onmessage = async (e: MessageEvent<TextureJob>) => {
    const result = await runJob(e.data);
    (self as unknown as Worker).postMessage(result, (result.levels ?? []).map((l) => l.data.buffer));
  };
}