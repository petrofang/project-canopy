/**
 * Authored surface textures: bark, ground covers and a decal atlas, painted by the generator in art/.
 *
 * On the graphics card each is a colour image (sRGB) and a relief image holding a tangent-space normal's x and y,
 * with +y up the image. Ground colour carries its height in alpha, and moss and decals their opacity. Workers fetch and
 * block-compress everything while the title screen is up: about 35 MB in place of 180.
 */
import * as THREE from 'three/webgpu';
import {
  Fn, If, clamp, cross, dFdx, dFdy, dot, float, inverseSqrt, mix, normalView, normalize, positionView, smoothstep, sqrt, texture, uv, vec2, vec3,
} from 'three/tsl';
import { compress, type BlockFormat, type Level } from './BlockCompress';
import { runJob, type TextureJob, type TextureResult } from './TextureWorker';
import { COVERS } from '../nature/GroundCover';

export const BARK_IDS = [
  'sugar_maple', 'silver_maple', 'american_beech', 'paper_birch', 'yellow_birch', 'red_oak', 'white_oak', 'american_chestnut',
  'american_elm', 'eastern_hemlock', 'red_spruce', 'black_spruce', 'balsam_fir', 'white_pine', 'tamarack', 'speckled_alder',
] as const;
export type BarkId = (typeof BARK_IDS)[number];

/** Layers of the ground array: the land's covers first, so a cover's number is its layer. */
export const GROUND_IDS = [...COVERS, 'snow', 'charred'] as const;
export type GroundId = (typeof GROUND_IDS)[number];

/** Real size of one bark tile, in metres: around the trunk, along the trunk. */
export const BARK_SIZE: Record<BarkId, readonly [number, number]> = {
  sugar_maple: [0.9, 1.8], silver_maple: [0.9, 1.8], american_beech: [0.9, 1.8], paper_birch: [0.7, 1.4], yellow_birch: [0.45, 0.9],
  red_oak: [0.9, 1.8], white_oak: [0.9, 1.8], american_chestnut: [1, 2], american_elm: [0.9, 1.8], eastern_hemlock: [0.9, 1.8],
  red_spruce: [0.8, 1.6], black_spruce: [0.6, 1.2], balsam_fir: [0.45, 0.9], white_pine: [1, 2], tamarack: [0.6, 1.2], speckled_alder: [0.26, 0.52],
};
/** Real size of the moss overlay: wraps around the trunk, stands once from the ground up. */
export const MOSS_SIZE: readonly [number, number] = [0.9, 0.9];

/** Real width of one ground tile, in metres. */
export const GROUND_SIZE: Record<GroundId, number> = {
  hardwood_litter: 1.5, needle_duff: 0.8, sphagnum: 1, feather_moss: 1, meadow_turf: 1, alpine_turf: 1, farm_soil: 1.2,
  stream_gravel: 1.5, wet_mud: 1.2, granite: 1.8, fieldstone: 0.9, snow: 2.4, charred: 1,
};

/** Bark texture for each tree id used by the forest, including names that differ from the texture's. */
export const BARK_FOR_TREE: Record<string, BarkId> = {
  ...(Object.fromEntries(BARK_IDS.map((id) => [id, id])) as Record<BarkId, BarkId>),
  northern_red_oak: 'red_oak',
  eastern_white_pine: 'white_pine',
};

/** Decal atlas entries: 128 px cells [column, row, columns, rows] and real size of the cell in metres. Up the image is the tip or toe. */
const DECAL_TABLE = {
  leaf_sugar_maple: [0, 0, 2, 2, 0.159, 0.159], leaf_red_maple: [2, 0, 2, 2, 0.133, 0.133],
  leaf_red_oak: [4, 0, 2, 2, 0.2, 0.2], leaf_white_oak: [6, 0, 2, 2, 0.184, 0.184],
  leaf_beech: [0, 2, 1, 2, 0.064, 0.128], leaf_yellow_birch: [1, 2, 1, 2, 0.059, 0.118],
  leaf_paper_birch: [2, 2, 1, 2, 0.054, 0.108], leaf_chestnut: [3, 2, 1, 2, 0.108, 0.215],
  leaf_elm: [4, 2, 1, 2, 0.061, 0.123], leaf_aspen: [5, 2, 1, 1, 0.077, 0.077], samara: [5, 3, 1, 1, 0.04, 0.04],
  feather_turkey: [6, 2, 1, 2, 0.134, 0.269], twig_bare: [7, 2, 1, 2, 0.102, 0.205],
  track_moose: [0, 4, 1, 1, 0.212, 0.212], track_deer: [1, 4, 1, 1, 0.115, 0.115], track_bear_front: [2, 4, 1, 1, 0.198, 0.198],
  track_bear_hind: [3, 4, 1, 2, 0.128, 0.256], track_red_fox: [4, 4, 1, 1, 0.087, 0.087], track_bobcat: [5, 4, 1, 1, 0.079, 0.079],
  track_river_otter: [6, 4, 1, 1, 0.113, 0.113], track_wild_turkey: [7, 4, 1, 1, 0.16, 0.16],
  track_beaver_hind: [0, 5, 1, 1, 0.224, 0.224], track_great_blue_heron: [1, 5, 1, 1, 0.224, 0.224],
  track_ruffed_grouse: [2, 5, 1, 1, 0.079, 0.079], track_hare_hind: [4, 5, 1, 1, 0.173, 0.173], track_hare_front: [5, 5, 1, 1, 0.077, 0.077],
  feather_grouse: [6, 5, 1, 1, 0.125, 0.125], feather_blue_jay: [7, 5, 1, 1, 0.118, 0.118],
  acorn_red_oak: [0, 6, 1, 1, 0.04, 0.04], beechnut_husk: [1, 6, 1, 1, 0.044, 0.044], beechnuts: [2, 6, 1, 1, 0.031, 0.031],
  cone_hemlock: [3, 6, 1, 1, 0.027, 0.027], cone_red_spruce: [4, 6, 1, 1, 0.047, 0.047],
  birch_curl_white: [5, 6, 1, 1, 0.1, 0.1], birch_curl_gold: [6, 6, 1, 1, 0.1, 0.1], acorn_white_oak: [7, 6, 1, 1, 0.04, 0.04],
  twig_lichen: [0, 7, 2, 1, 0.205, 0.102], cap_russula: [2, 7, 1, 1, 0.1, 0.1], cap_bolete: [3, 7, 1, 1, 0.122, 0.122],
  cap_fly_agaric: [4, 7, 1, 1, 0.125, 0.125], cap_chanterelle: [5, 7, 1, 1, 0.079, 0.079],
  hemlock_sprig: [6, 7, 1, 1, 0.079, 0.079], cap_mycena: [7, 7, 1, 1, 0.031, 0.031],
} as const satisfies Record<string, readonly [number, number, number, number, number, number]>;
export type DecalId = keyof typeof DECAL_TABLE;
export const DECAL_IDS = Object.keys(DECAL_TABLE) as DecalId[];

export interface DecalInfo {
  /** Rectangle in the atlas as [u0, v0, u1, v1], v up. */
  uv: readonly [number, number, number, number];
  /** Real width and height of that rectangle, in metres. */
  size: readonly [number, number];
}

export function decalInfo(id: DecalId): DecalInfo {
  const [x, y, w, h, mw, mh] = DECAL_TABLE[id];
  return { uv: [x / 8, 1 - (y + h) / 8, (x + w) / 8, 1 - y / 8], size: [mw, mh] };
}

export interface TexturePair {
  albedo: THREE.Texture;
  /** Normal x and y. */
  detail: THREE.Texture;
}

export interface TextureSet {
  bark: Record<BarkId, TexturePair>;
  /** Trunk-base moss; its albedo has alpha. Repeats around the trunk only. */
  moss: TexturePair;
  /** Array textures holding every ground layer, in GROUND_IDS order; albedo alpha is height. */
  ground: TexturePair;
  /** Decal atlas; its albedo has alpha. */
  decals: TexturePair;
  /** Files that could not be loaded and are standing in as flat colour. */
  missing: string[];
  /** Settles once every file has arrived or been given up on. Never rejects. */
  ready: Promise<void>;
  /** Colour and view-space normal of a bark. Two texture reads near by, one beyond RELIEF_RANGE. */
  barkNodes(id: BarkId, options?: BarkOptions): SurfaceNodes;
  /** Colour, opacity, normal and roughness of a decal; the geometry's uv must already address the atlas (see decalInfo). */
  decalNodes(options?: { uv?: Vec2Node; relief?: number }): SurfaceNodes & { opacity: FloatNode };
  dispose(): void;
}

export type FloatNode = THREE.Node<'float'>;
export type Vec2Node = THREE.Node<'vec2'>;
export type Vec3Node = THREE.Node<'vec3'>;

export interface SurfaceNodes {
  /** Linear albedo: colorNode. */
  color: Vec3Node;
  /** View-space normal: normalNode. */
  normal: Vec3Node;
  /** roughnessNode. */
  roughness: FloatNode;
}

export interface BarkOptions {
  /** Bark coordinates in tiles; defaults to the geometry's uv, as laid out by barkUv(). */
  uv?: Vec2Node;
  /** Relief strength; 1 is as painted. */
  relief?: number;
  /** Height above the ground in metres: grows moss at the trunk base (one more read, only where it grows). */
  mossHeight?: FloatNode;
  /** Amount of that moss, 0 – 1. */
  mossAmount?: FloatNode | number;
}

/**
 * Bark coordinates for a point on a limb: `turn` is 0 – 1 around it, `along` metres from its base. The number of
 * repeats is whole, so the texture closes without a seam.
 */
export function barkUv(id: BarkId, radius: number, turn: number, along: number): [number, number] {
  const [w, h] = BARK_SIZE[id];
  const repeats = Math.max(1, Math.round((2 * Math.PI * radius) / w));
  // Thin limbs cannot carry a whole tile at true scale; shrink the length to match so the bark is not stretched.
  const squash = (repeats * w) / (2 * Math.PI * Math.max(radius, 1e-3));
  return [turn * repeats, (along / h) * Math.max(1, squash)];
}

/** Average colour of each ground layer and bark, for matching other things to them and for standing in when a file is missing. */
export const GROUND_MEAN: Record<GroundId, string> = {
  hardwood_litter: '#856b50', needle_duff: '#735439', feather_moss: '#605b30', sphagnum: '#757046', meadow_turf: '#616139', alpine_turf: '#736a49',
  farm_soil: '#6d553f', stream_gravel: '#7a746a', wet_mud: '#584837', granite: '#908c82', fieldstone: '#807e74', snow: '#e3e6e7', charred: '#443d37',
};
export const BARK_MEAN: Record<BarkId, string> = {
  sugar_maple: '#807a71', silver_maple: '#878379', american_beech: '#979892', paper_birch: '#c3beb3', yellow_birch: '#98876c', red_oak: '#7a756d',
  white_oak: '#999489', american_chestnut: '#7d6f60', american_elm: '#7b746b', eastern_hemlock: '#776556', red_spruce: '#817061', black_spruce: '#7b6f64',
  balsam_fir: '#86877f', white_pine: '#6d625a', tamarack: '#856a5b', speckled_alder: '#7c7062',
};

/** Corrections to painted bark under the forest's warm light: yellow birch is bronze and dull silver, not gold. */
export const BARK_TINT: Partial<Record<BarkId, readonly [number, number, number]>> = {
  yellow_birch: [0.68, 0.72, 0.8], paper_birch: [0.9, 0.87, 0.84], american_beech: [0.86, 0.79, 0.79], tamarack: [0.8, 0.86, 0.92], red_spruce: [0.84, 0.86, 0.9],
};
/** Average colour of a bark as drawn, linear. */
export function barkColor(id: BarkId): THREE.Color {
  const [r, g, b] = BARK_TINT[id] ?? [1, 1, 1];
  const c = new THREE.Color(BARK_MEAN[id]);
  return c.setRGB(c.r * r, c.g * g, c.b * b);
}

/** Distance (m) beyond which surfaces are drawn without their fine relief. */
export const RELIEF_RANGE = 22;

const GROUND_PX = 1024;
const RELIEF_PX = 512;

const rgba = (hex: string, alpha: number): number[] => {
  const v = parseInt(hex.slice(1), 16);
  return [v >> 16, (v >> 8) & 255, v & 255, alpha];
};
const FLAT_RELIEF = [128, 128, 255, 255];

/** Every mip level of a single colour. */
function flat(color: readonly number[], width: number, height: number, format: BlockFormat | null): Level[] {
  const texel = new Uint32Array(new Uint8Array(color).buffer)[0];
  const levels: Level[] = [];
  for (let w = width, h = height; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    const px = new Uint8Array(new Uint32Array(w * h).fill(texel).buffer);
    levels.push({ data: format ? compress(px, w, h, format) : px, width: w, height: h });
    if (w === 1 && h === 1) return levels;
  }
}

const FORMATS: Record<BlockFormat, THREE.CompressedPixelFormat> = { bc1: THREE.RGB_S3TC_DXT1_Format, bc3: THREE.RGBA_S3TC_DXT5_Format, bc5: THREE.RED_GREEN_RGTC2_Format };

function blank(name: string, format: BlockFormat | null, srgb: boolean, color: readonly number[], layers = 0): THREE.Texture {
  const levels = flat(color, 4, 4, format);
  let tex: THREE.Texture;
  if (format) tex = layers ? new THREE.CompressedArrayTexture([], 4, 4, layers, FORMATS[format]) : new THREE.CompressedTexture([], 4, 4, FORMATS[format]);
  else tex = layers ? new THREE.DataArrayTexture(null, 4, 4, layers) : new THREE.DataTexture(null, 4, 4);
  tex.name = name;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  fill(tex, layers ? Array.from({ length: layers }, () => levels) : levels);
  return tex;
}

/** Puts finished pixels into a texture: one image's levels, or those of every layer of an array. */
function fill(tex: THREE.Texture, levels: Level[] | Level[][]): void {
  const layered = Array.isArray(levels[0]) ? (levels as Level[][]) : null;
  const joined = layered
    ? layered[0].map(({ width, height, data }, m) => {
      const all = new Uint8Array(data.length * layered.length);
      layered.forEach((l, i) => all.set(l[m].data, i * data.length));
      return { width, height, data: all };
    })
    : (levels as Level[]);
  const { width, height, data } = joined[0];
  tex.dispose();
  const compressed = (tex as THREE.CompressedTexture).isCompressedTexture;
  tex.image = { width, height, depth: layered?.length, data: compressed ? undefined : data };
  // Arrays of plain pixels only take their first level from here; the graphics card makes the rest.
  tex.generateMipmaps = !compressed && !!layered;
  if (!tex.generateMipmaps) tex.mipmaps = joined;
  tex.needsUpdate = true;
}

/** Unpacks a stored normal: x and y scaled by `relief`, z rebuilt. */
export const unpackNormal = (rg: Vec2Node, relief = 1): Vec3Node => {
  const xy = rg.mul(2).sub(1).mul(relief).toVar();
  return vec3(xy, sqrt(clamp(float(1).sub(dot(xy, xy)), 0.05, 1)));
};

/**
 * Bends the view-space surface normal by a relief image, with the frame taken from how `st` runs across the screen.
 * Beyond RELIEF_RANGE it skips the read and the arithmetic.
 */
export function reliefNormal(map: THREE.Texture, st: Vec2Node, relief = 1): Vec3Node {
  return Fn(() => {
    const N = normalView;
    const dpx = dFdx(positionView).toVar();
    const dpy = dFdy(positionView).toVar();
    const dx = dFdx(st).toVar();
    const dy = dFdy(st).toVar();
    const out = N.toVar();
    If(positionView.z.greaterThan(-RELIEF_RANGE), () => {
      const px = vec2(RELIEF_PX);
      const spread = dx.mul(px);
      const drop = dy.mul(px);
      const lod = dot(spread, spread).max(dot(drop, drop)).max(1e-6).log2().mul(0.5);
      const fade = smoothstep(-RELIEF_RANGE, -RELIEF_RANGE * 0.6, positionView.z);
      const n = unpackNormal(texture(map, st).level(lod).rg.sub(0.5).mul(fade).add(0.5) as Vec2Node, relief).toVar();
      const a = cross(dpy, N);
      const b = cross(N, dpx);
      const T = a.mul(dx.x).add(b.mul(dy.x)).toVar();
      const B = a.mul(dx.y).add(b.mul(dy.y)).toVar();
      // One common scale keeps the frame right on both faces and when the image is mirrored.
      const inv = inverseSqrt(dot(T, T).max(dot(B, B)).max(1e-20));
      out.assign(normalize(T.mul(n.x.mul(inv)).add(B.mul(n.y.mul(inv))).add(N.mul(n.z))));
    });
    return out;
  })();
}

function barkNodes(set: TextureSet, id: BarkId, { uv: st = uv(), relief = 1, mossHeight, mossAmount = 1 }: BarkOptions = {}): SurfaceNodes {
  const pair = set.bark[id];
  const bare = texture(pair.albedo, st).rgb.mul(vec3(...(BARK_TINT[id] ?? [1, 1, 1]))) as Vec3Node;
  const color = mossHeight
    ? Fn(() => {
      const out = bare.toVar();
      // Whole repeats around the trunk stay whole: the moss tile wraps as often as the bark does.
      const at = vec2(st.x, clamp(mossHeight.div(MOSS_SIZE[1]), 0.004, 0.996)).toVar();
      const lod = dFdx(at).length().max(dFdy(at).length()).mul(512).max(1).log2().toVar();
      If(mossHeight.lessThan(MOSS_SIZE[1]), () => {
        const moss = texture(set.moss.albedo, at).level(lod);
        out.assign(mix(out, moss.rgb, smoothstep(0.3, 0.7, moss.a.mul(mossAmount))));
      });
      return out;
    })()
    : bare;
  return { color, normal: reliefNormal(pair.detail, st, relief), roughness: float(0.94) };
}

function create(format: (f: BlockFormat) => BlockFormat | null): TextureSet {
  const pair = (name: string, color: readonly number[], alpha: boolean, layers = 0): TexturePair => ({
    albedo: blank(name, format(alpha ? 'bc3' : 'bc1'), true, color, layers),
    detail: blank(`${name}_detail`, format('bc5'), false, FLAT_RELIEF, layers),
  });
  const moss = pair('moss_base', rgba('#50561e', 0), true);
  const decals = pair('atlas', [90, 75, 60, 0], true);
  const set: TextureSet = {
    bark: Object.fromEntries(BARK_IDS.map((id) => [id, pair(id, rgba(BARK_MEAN[id], 255), false)])) as Record<BarkId, TexturePair>,
    moss,
    ground: pair('ground', rgba('#6d5f49', 128), true, GROUND_IDS.length),
    decals,
    missing: [],
    ready: Promise.resolve(),
    barkNodes: (id, options) => barkNodes(set, id, options),
    decalNodes({ uv: st = uv(), relief = 1 } = {}) {
      const albedo = texture(decals.albedo, st);
      return { color: albedo.rgb, opacity: albedo.a, normal: reliefNormal(decals.detail, st, relief), roughness: float(0.9) };
    },
    dispose() {
      for (const p of [...Object.values(set.bark), moss, set.ground, decals]) {
        p.albedo.dispose();
        p.detail.dispose();
      }
    },
  };
  for (const t of [moss.albedo, moss.detail, decals.albedo, decals.detail]) t.wrapT = THREE.ClampToEdgeWrapping;
  for (const t of [decals.albedo, decals.detail]) t.wrapS = THREE.ClampToEdgeWrapping;
  // Even before the files arrive each ground layer has its own colour, so nothing depends on them.
  fill(set.ground.albedo, GROUND_IDS.map((id) => flat(rgba(GROUND_MEAN[id], 128), 4, 4, format('bc3'))));
  return set;
}

/** Workers that share the reading out between them. */
class Crew {
  private readonly idle: Worker[] = [];
  private readonly waiting: Array<() => void> = [];
  private readonly all: Worker[] = [];

  constructor() {
    if (typeof Worker === 'undefined') return;
    const cores = navigator.hardwareConcurrency || 4;
    for (let i = 0; i < Math.min(4, Math.max(1, cores - 2)); i++) this.all.push(new Worker(new URL('./TextureWorker.ts', import.meta.url), { type: 'module' }));
    this.idle.push(...this.all);
  }

  async run(job: TextureJob): Promise<TextureResult> {
    if (!this.all.length) return runJob(job);
    while (!this.idle.length) await new Promise<void>((r) => this.waiting.push(r));
    const worker = this.idle.pop()!;
    try {
      return await new Promise<TextureResult>((resolve) => {
        worker.onmessage = (e: MessageEvent<TextureResult>) => resolve(e.data);
        worker.onerror = () => resolve({ id: job.id, levels: null, missing: [job.url] });
        worker.postMessage(job);
      });
    } finally {
      this.idle.push(worker);
      this.waiting.shift()?.();
    }
  }

  dismiss(): void {
    for (const w of this.all) w.terminate();
  }
}

async function read(set: TextureSet, base: string, format: (f: BlockFormat) => BlockFormat | null): Promise<void> {
  const crew = new Crew();
  // Without compression, half the size keeps the memory in bounds.
  const shrink = format('bc1') ? 1 : 2;
  // Workers run in their own place, so paths must be complete.
  const root = typeof document === 'undefined' ? base : new URL(base, document.baseURI).href;
  let id = 0;
  const get = async (path: string, width: number, height: number, f: BlockFormat, extra: Partial<TextureJob> = {}) => {
    const { levels, missing } = await crew.run({ id: id++, url: `${root}${path}.webp`, width: width / shrink, height: height / shrink, format: format(f), ...extra });
    set.missing.push(...missing);
    return levels;
  };
  const load = async (tex: THREE.Texture, ...job: Parameters<typeof get>) => {
    const levels = await get(...job);
    if (levels) fill(tex, levels);
  };
  const ground = async (tex: THREE.Texture, suffix: string, px: number, f: BlockFormat) => {
    const layers = await Promise.all(GROUND_IDS.map((g) => get(`ground/${g}${suffix}`, px, px, f, suffix ? {} : { heightUrl: `${root}ground/${g}_height.webp` })));
    if (layers.some((l) => l)) fill(tex, layers.map((l, i) => l ?? flat(suffix ? FLAT_RELIEF : rgba(GROUND_MEAN[GROUND_IDS[i]], 128), px / shrink, px / shrink, format(f))));
  };
  await Promise.all([
    ground(set.ground.albedo, '', GROUND_PX, 'bc3'),
    ground(set.ground.detail, '_detail', RELIEF_PX, 'bc5'),
    ...BARK_IDS.flatMap((b) => [load(set.bark[b].albedo, `bark/${b}`, 512, 1024, 'bc1'), load(set.bark[b].detail, `bark/${b}_detail`, 256, 512, 'bc5')]),
    load(set.moss.albedo, 'bark/moss_base', 512, 512, 'bc3', { cutout: true }),
    load(set.moss.detail, 'bark/moss_base_detail', 256, 256, 'bc5'),
    load(set.decals.albedo, 'decals/atlas', 1024, 1024, 'bc3', { cutout: true }),
    load(set.decals.detail, 'decals/atlas_detail', 512, 512, 'bc5'),
  ]);
  crew.dismiss();
  if (set.missing.length) console.warn(`${set.missing.length} texture files missing; using flat colour`, set.missing);
}

async function canCompress(): Promise<boolean> {
  try {
    const { gpu } = navigator as unknown as { gpu?: { requestAdapter(): Promise<{ features: ReadonlySet<string> } | null> } };
    return (await gpu?.requestAdapter())?.features.has('texture-compression-bc') ?? false;
  } catch {
    return false;
  }
}

let shared: TextureSet | null = null;

/** The one set everything draws from. Where nothing has been loaded (tests, some viewers) it holds flat colours. */
export function textures(): TextureSet {
  return (shared ??= create(() => null));
}

/**
 * Makes the shared set and starts filling it. The textures exist at once, so materials can be built while
 * the files are on their way; wait for `ready` before drawing.
 */
export async function beginTextures(base = `${import.meta.env.BASE_URL}textures/`): Promise<TextureSet> {
  if (shared) return shared;
  const blocks = await canCompress();
  if (shared) return shared;
  const format = (f: BlockFormat) => (blocks ? f : null);
  const set = (shared = create(format));
  set.ready = read(set, base, format).catch((err) => console.warn('Textures unavailable; using flat colour', err));
  return set;
}

/** Loads every texture. Never rejects: files that are missing or broken stay flat, listed in `missing`. */
export async function loadTextures(base?: string): Promise<TextureSet> {
  const set = await beginTextures(base);
  await set.ready;
  return set;
}

/** Bytes the set takes on the graphics card. */
export function textureBytes(set: TextureSet): number {
  let sum = 0;
  for (const t of [...Object.values(set.bark), set.moss, set.ground, set.decals].flatMap((p) => [p.albedo, p.detail])) {
    if (t.mipmaps?.length) for (const m of t.mipmaps) sum += (m as { data: Uint8Array }).data.length;
    else sum += (((t.image as { data: Uint8Array }).data.length * 4) / 3) | 0;
  }
  return sum;
}

let macro: THREE.DataTexture | null = null;

/** Small tiling cloud noise in four independent channels: it chooses variants, frays borders and drifts brightness. */
export function cloudTexture(): THREE.DataTexture {
  if (macro) return macro;
  const size = 128;
  const rand = (i: number) => {
    const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
    return v - Math.floor(v);
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const cloud = (seed: number) => {
    const out = new Float32Array(size * size);
    let amp = 0.5;
    for (let cells = 8; cells <= 64; cells *= 2) {
      const lattice = Float32Array.from({ length: cells * cells }, (_, i) => rand(i + cells * 131 + seed));
      const at = (a: number, b: number) => lattice[(b % cells) * cells + (a % cells)];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * cells;
          const fy = (y / size) * cells;
          const i = Math.floor(fx);
          const j = Math.floor(fy);
          const u = smooth(fx - i);
          const top = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
          const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
          out[y * size + x] += amp * (top + (low - top) * smooth(fy - j));
        }
      }
      amp *= 0.5;
    }
    return out;
  };
  const channels = [0, 97711, 31337, 55217].map(cloud);
  const data = new Uint8ClampedArray(size * size * 4);
  // Stretch the range: sums of noise huddle round the middle.
  channels.forEach((c, k) => c.forEach((v, i) => (data[i * 4 + k] = 255 * ((v / 0.9375 - 0.5) * 1.5 + 0.5))));
  macro = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  macro.name = 'cloud';
  macro.wrapS = macro.wrapT = THREE.RepeatWrapping;
  macro.magFilter = THREE.LinearFilter;
  macro.minFilter = THREE.LinearMipmapLinearFilter;
  macro.generateMipmaps = true;
  macro.needsUpdate = true;
  return macro;
}
