import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import treeData from '../src/data/trees.json';
import { BARK_FOR_TREE, BARK_IDS, BARK_SIZE, DECAL_IDS, GROUND_IDS, GROUND_SIZE, barkUv, decalInfo, loadTextures, type GroundId } from '../src/world/Textures';
import { compress, mipChain } from '../src/world/BlockCompress';
import { COVERS } from '../src/nature/GroundCover';

// The project has no node typings, so files are read through Vite: bytes as data URLs, painters as untyped modules.
const FILES = import.meta.glob<string>('../public/textures/**/*.webp', { query: '?inline', import: 'default', eager: true });
const PAINTERS = import.meta.glob<Record<string, any>>('../art/{bark,ground,decals}.mjs');
const base64 = (url: string) => url.slice(url.indexOf(',') + 1);
/** Only the first bytes: decoding megabytes of base64 would be slow. */
const header = (url: string) => Uint8Array.from(atob(base64(url).slice(0, 64)), (c) => c.charCodeAt(0));

/** Pixel size of a webp file, from its header. */
function webpSize(b: Uint8Array): [number, number] {
  const kind = String.fromCharCode(...b.subarray(12, 16));
  const u16 = (i: number) => b[i] | (b[i + 1] << 8);
  if (kind === 'VP8X') return [(u16(24) | (b[26] << 16)) + 1, (u16(27) | (b[29] << 16)) + 1];
  if (kind === 'VP8 ') return [u16(26) & 0x3fff, u16(28) & 0x3fff];
  throw new Error(`Unexpected webp kind ${kind}`);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('texture files', () => {
  it('has every image at the size the loader expects, within the download budget', () => {
    const want: Array<[string, number, number]> = [
      ...BARK_IDS.flatMap((id): Array<[string, number, number]> => [[`bark/${id}`, 512, 1024], [`bark/${id}_detail`, 512, 1024]]),
      ['bark/moss_base', 512, 512], ['bark/moss_base_detail', 512, 512],
      ...GROUND_IDS.flatMap((id): Array<[string, number, number]> => [[`ground/${id}`, 1024, 1024], [`ground/${id}_detail`, 512, 512], [`ground/${id}_height`, 512, 512]]),
      ['decals/atlas', 1024, 1024], ['decals/atlas_detail', 1024, 1024],
    ];
    for (const [name, w, h] of want) {
      const file = FILES[`../public/textures/${name}.webp`];
      expect(file, name).toBeDefined();
      expect(webpSize(header(file)), name).toEqual([w, h]);
    }
    const bytes = Object.values(FILES).reduce((n, f) => n + (base64(f).length * 3) / 4, 0);
    expect(bytes).toBeLessThan(12 * 1024 * 1024);
  });

  it('describes real sizes exactly as they were painted', async () => {
    const load = (name: string) => PAINTERS[`../art/${name}.mjs`]();
    const { ATLAS } = await load('decals');
    expect(Object.keys(ATLAS.items).sort()).toEqual([...DECAL_IDS].sort());
    for (const id of DECAL_IDS) {
      const { x, y, w, h, mm } = ATLAS.items[id];
      const info = decalInfo(id);
      expect(info.uv, id).toEqual([x / 8, 1 - (y + h) / 8, (x + w) / 8, 1 - y / 8]);
      info.size.forEach((s, k) => expect(Math.abs(s * 1000 - mm[k]), id).toBeLessThan(0.6));
    }
    const { BARKS } = await load('bark');
    for (const id of BARK_IDS) expect(BARKS[id].size, id).toEqual(BARK_SIZE[id].map((m) => Math.round(m * 1000)));
    const { GROUNDS } = await load('ground');
    for (const id of GROUND_IDS) expect(GROUNDS[id].size, id).toBe(Math.round(GROUND_SIZE[id] * 1000));
  });
});

describe('bark mapping', () => {
  it('has a bark for every tree in the forest', () => {
    for (const t of treeData.trees) expect(BARK_FOR_TREE[t.id], t.id).toBeDefined();
  });

  it('closes around the trunk with a whole number of tiles, unstretched on thin limbs', () => {
    for (const radius of [0.02, 0.1, 0.31, 0.6]) {
      const [u, v] = barkUv('red_oak', radius, 1, 1);
      expect(Number.isInteger(u)).toBe(true);
      const across = (2 * Math.PI * radius) / u / BARK_SIZE.red_oak[0];
      const along = 1 / v / BARK_SIZE.red_oak[1];
      expect(across / along).toBeGreaterThan(0.95);
      expect(across / along).toBeLessThan(1.6);
    }
  });
});

describe('loadTextures', () => {
  it('falls back to flat colour when nothing can be loaded', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const set = await loadTextures('/nowhere/');
    expect(warn).toHaveBeenCalledOnce();
    expect(set.missing).toHaveLength(BARK_IDS.length * 2 + 4 + GROUND_IDS.length * 3);
    expect(set.bark.red_oak.albedo.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(set.bark.red_oak.detail.colorSpace).toBe(THREE.NoColorSpace);
    // Snow stays bright and mud dark even without their images.
    const { data, width, height } = set.ground.albedo.image as { data: Uint8Array; width: number; height: number };
    const texel = (id: GroundId) => data[width * height * 4 * GROUND_IDS.indexOf(id)];
    expect(texel('snow')).toBeGreaterThan(texel('wet_mud') + 100);
  });

  it('keeps the ground layers in the order the land names its covers', () => {
    expect(GROUND_IDS.slice(0, COVERS.length)).toEqual([...COVERS]);
  });
});

describe('block compression', () => {
  /** Reads a BC1 colour block back, as the graphics card does. */
  const color = (b: Uint8Array, o: number, i: number): number[] => {
    const c = [0, 2].map((k) => {
      const v = b[o + k] | (b[o + k + 1] << 8);
      return [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31];
    });
    const k = (b[o + 4 + (i >> 2)] >> ((i & 3) * 2)) & 3;
    const t = [0, 1, 1 / 3, 2 / 3][k];
    return c[0].map((v, n) => v + (c[1][n] - v) * t);
  };
  /** Reads one channel of a BC4 block back. */
  const channel = (b: Uint8Array, o: number, i: number): number => {
    let bits = 0;
    for (let k = 0; k < 3; k++) bits |= ((b[o + 2 + ((i * 3 + k) >> 3)] >> ((i * 3 + k) & 7)) & 1) << k;
    return bits === 0 ? b[o] : bits === 1 ? b[o + 1] : b[o] + ((b[o + 1] - b[o]) * (bits - 1)) / 7;
  };

  it('keeps colours, heights and slopes close to the original', () => {
    // A brown-to-grey ramp with a height running the other way.
    const px = Uint8Array.from({ length: 64 }, (_, k) => [90 + (k >> 2) * 6, 70 + (k >> 2) * 7, 40 + (k >> 2) * 9, 250 - (k >> 2) * 15][k & 3]);
    const bc3 = compress(px, 4, 4, 'bc3');
    const bc5 = compress(px, 4, 4, 'bc5');
    expect([compress(px, 4, 4, 'bc1').length, bc3.length, bc5.length]).toEqual([8, 16, 16]);
    for (let i = 0; i < 16; i++) {
      color(bc3, 8, i).forEach((v, k) => expect(Math.abs(v - px[i * 4 + k])).toBeLessThan(26));
      expect(Math.abs(channel(bc3, 0, i) - px[i * 4 + 3])).toBeLessThan(18);
      expect(Math.abs(channel(bc5, 0, i) - px[i * 4])).toBeLessThan(8);
      expect(Math.abs(channel(bc5, 8, i) - px[i * 4 + 1])).toBeLessThan(9);
    }
  });

  it('gives clear pixels their neighbours\u2019 colour, so cut-out edges do not fringe', () => {
    const px = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 64; i++) if (i % 8 > 4) px.set([200, 100, 50, 255], i * 4);
    const [top, half] = mipChain(px, 8, 8, true);
    expect([...top.data.slice(4 * 4, 4 * 4 + 4)]).toEqual([200, 100, 50, 0]);
    expect([...half.data.slice(2 * 4, 2 * 4 + 3)]).toEqual([200, 100, 50]);
  });
});
