import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import treeData from '../src/data/trees.json';
import { BARK_FOR_TREE, BARK_IDS, BARK_SIZE, DECAL_IDS, GROUND_IDS, GROUND_SIZE, barkUv, decalInfo, loadTextures } from '../src/world/Textures';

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
    expect(set.bark.red_oak.albedo.image).toMatchObject({ width: 1, height: 1 });
    expect(set.bark.red_oak.albedo.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(set.bark.red_oak.detail.colorSpace).toBe(THREE.NoColorSpace);
    // Snow stays bright and mud dark even without their images.
    const texel = (id: (typeof GROUND_IDS)[number]) => (set.ground.albedo.image.data as Uint8Array)[1024 * 1024 * 4 * GROUND_IDS.indexOf(id)];
    expect(texel('snow')).toBeGreaterThan(texel('wet_mud') + 100);
  });

  it('refuses a weight list that does not match its layers', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const set = await loadTextures('/nowhere/');
    expect(() => set.groundNodes({ layers: ['snow', 'granite'], weights: [] })).toThrow(/weight/);
  });
});
