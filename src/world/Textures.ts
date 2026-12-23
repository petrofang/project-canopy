/**
 * Authored surface textures: bark, ground covers and a decal atlas, painted by the generator in art/.
 *
 * Every texture is an albedo (sRGB) plus a detail map (linear): RG = tangent-space normal XY with +Y up the
 * image, B = roughness. Ground layers also carry a height, folded into the detail map's alpha when loaded.
 * All bark shares one image size and all ground covers another, so the ground can live in texture arrays: the
 * shader then reads only the two layers that matter at each pixel, however many are blended across the terrain.
 */
import * as THREE from 'three/webgpu';
import {
  cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, Fn, If, interleavedGradientNoise, inverseSqrt, mat3, mix, normalView, normalWorld, normalize, positionView,
  positionWorld, screenCoordinate, select, smoothstep, sqrt, texture, uniformArray, uv, vec2, vec3, vec4,
} from 'three/tsl';

export const BARK_IDS = [
  'sugar_maple', 'silver_maple', 'american_beech', 'paper_birch', 'yellow_birch', 'red_oak', 'white_oak', 'american_chestnut',
  'american_elm', 'eastern_hemlock', 'red_spruce', 'black_spruce', 'balsam_fir', 'white_pine', 'tamarack', 'speckled_alder',
] as const;
export type BarkId = (typeof BARK_IDS)[number];

export const GROUND_IDS = [
  'hardwood_litter', 'needle_duff', 'sphagnum', 'feather_moss', 'meadow_turf', 'alpine_turf', 'farm_soil', 'stream_gravel',
  'wet_mud', 'granite', 'fieldstone', 'snow', 'charred',
] as const;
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
  detail: THREE.Texture;
}

export interface TextureSet {
  bark: Record<BarkId, TexturePair>;
  /** Trunk-base moss; its albedo has alpha. Repeats around the trunk only. */
  moss: TexturePair;
  /** Every ground layer, in GROUND_IDS order; detail alpha is height. */
  ground: { albedo: THREE.DataArrayTexture; detail: THREE.DataArrayTexture };
  /** Decal atlas; its albedo has alpha. */
  decals: TexturePair;
  /** Files that could not be loaded and are standing in as flat colour. */
  missing: string[];
  /** Colour and view-space normal of a bark, from cylindrical coordinates. Two texture reads. */
  barkNodes(id: BarkId, options?: BarkOptions): SurfaceNodes;
  /** Colour, opacity, normal and roughness of a decal; the geometry's uv must already address the atlas (see decalInfo). */
  decalNodes(options?: { uv?: Vec2Node; relief?: number }): SurfaceNodes & { opacity: FloatNode };
  /** Blended ground from per-vertex weights. At most five texture reads. */
  groundNodes(options: GroundOptions): SurfaceNodes;
  dispose(): void;
}

type FloatNode = THREE.Node<'float'>;
type Vec2Node = THREE.Node<'vec2'>;
type Vec3Node = THREE.Node<'vec3'>;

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
  /** Height above the ground in metres: grows moss at the trunk base (two more texture reads). */
  mossHeight?: FloatNode;
  /** Amount of that moss, 0 – 1. */
  mossAmount?: FloatNode | number;
}

export interface GroundOptions {
  /** Layers to blend: any number up to eight, typically 3 – 4. */
  layers: readonly GroundId[];
  /** One weight per layer, usually vertex attributes. They need not add up to one. */
  weights: readonly FloatNode[];
  relief?: number;
  /** World position in metres; defaults to positionWorld.xz. */
  position?: Vec2Node;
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

const GROUND_PX = 1024;
const DETAIL_PX = 512;
const FLAT_DETAIL: readonly number[] = [128, 128, 235, 255];
const FALLBACK: Record<string, readonly number[]> = {
  hardwood_litter: [112, 89, 68, 255], needle_duff: [104, 74, 50, 255], sphagnum: [118, 117, 72, 255], feather_moss: [97, 98, 50, 255],
  meadow_turf: [99, 101, 56, 255], alpine_turf: [114, 106, 74, 255], farm_soil: [98, 78, 60, 255], stream_gravel: [121, 117, 109, 255],
  wet_mud: [79, 66, 52, 255], granite: [144, 141, 135, 255], fieldstone: [128, 125, 118, 255], snow: [229, 232, 235, 255],
  charred: [64, 58, 54, 255], paper_birch: [190, 186, 176, 255],
};
const BARK_FALLBACK: readonly number[] = [124, 113, 101, 255];

/** Decodes an image without letting alpha or colour profiles disturb the stored numbers. */
async function bitmap(url: string, flipY: boolean): Promise<ImageBitmap> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  // A dev server answers unknown paths with its HTML page.
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error(`Not an image: ${url}`);
  return createImageBitmap(blob, { imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

function configure<T extends THREE.Texture>(tex: T, name: string, srgb: boolean): T {
  tex.name = name;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Pixels of an opaque image at the wanted size, or null when it cannot be loaded. */
async function pixels(url: string, size: number, missing: string[]): Promise<Uint8ClampedArray | null> {
  try {
    const img = await bitmap(url, false);
    const canvas = new OffscreenCanvas(size, size);
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    // Bottom row first, matching the flipped bitmaps used elsewhere.
    g.setTransform(1, 0, 0, -1, 0, size);
    g.drawImage(img, 0, 0, size, size);
    img.close();
    return g.getImageData(0, 0, size, size).data;
  } catch {
    missing.push(url);
    return null;
  }
}

async function loadPair(base: string, name: string, fallback: readonly number[], missing: string[]): Promise<TexturePair> {
  const one = async (suffix: string, srgb: boolean, flat: readonly number[]): Promise<THREE.Texture> => {
    const url = `${base}${name}${suffix}.webp`;
    try {
      // The bitmap is already bottom-up: WebGPU and WebGL then agree without a flip on upload.
      const tex = new THREE.Texture(await bitmap(url, true));
      tex.flipY = false;
      return configure(tex, name + suffix, srgb);
    } catch {
      missing.push(url);
      return configure(new THREE.DataTexture(new Uint8Array(flat), 1, 1), name + suffix, srgb);
    }
  };
  const [albedo, detail] = await Promise.all([one('', true, fallback), one('_detail', false, FLAT_DETAIL)]);
  return { albedo, detail };
}

async function loadGround(base: string, missing: string[]): Promise<TextureSet['ground']> {
  const n = GROUND_IDS.length;
  const albedo = new Uint8Array(GROUND_PX * GROUND_PX * 4 * n);
  const detail = new Uint8Array(DETAIL_PX * DETAIL_PX * 4 * n);
  await Promise.all(GROUND_IDS.map(async (id, layer) => {
    const [a, d, h] = await Promise.all([
      pixels(`${base}${id}.webp`, GROUND_PX, missing), pixels(`${base}${id}_detail.webp`, DETAIL_PX, missing), pixels(`${base}${id}_height.webp`, DETAIL_PX, missing),
    ]);
    const fill = (to: Uint8Array, size: number, from: Uint8ClampedArray | null, flat: readonly number[]) => {
      const start = size * size * 4 * layer;
      if (from) to.set(from, start);
      else new Uint32Array(to.buffer, start, size * size).fill(new Uint32Array(new Uint8Array(flat).buffer)[0]);
    };
    fill(albedo, GROUND_PX, a, FALLBACK[id]);
    fill(detail, DETAIL_PX, d, FLAT_DETAIL);
    const start = DETAIL_PX * DETAIL_PX * 4 * layer;
    for (let i = 0; i < DETAIL_PX * DETAIL_PX; i++) detail[start + i * 4 + 3] = h ? h[i * 4] : 128;
  }));
  const array = (data: Uint8Array<ArrayBuffer>, size: number, name: string, srgb: boolean) =>
    configure(new THREE.DataArrayTexture(data, size, size, n), name, srgb);
  return { albedo: array(albedo, GROUND_PX, 'ground', true), detail: array(detail, DETAIL_PX, 'ground_detail', false) };
}

let macro: THREE.DataTexture | null = null;

/** Small tiling cloud noise: R chooses where the ground shows its second, turned copy, G drifts its brightness. */
function macroTexture(): THREE.DataTexture {
  if (macro) return macro;
  const size = 128;
  const rand = (i: number) => {
    const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
    return v - Math.floor(v);
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const cloud = (x: number, y: number, seed: number) => {
    let sum = 0;
    let amp = 0.5;
    for (let cells = 8; cells <= 64; cells *= 2) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const at = (a: number, b: number) => rand((a % cells) + (b % cells) * 71 + cells * 13 + seed);
      const u = smooth(fx - i);
      sum += amp * THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i, j), at(i + 1, j), u), THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), u), smooth(fy - j));
      amp *= 0.5;
    }
    return sum / 0.9375;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) data.set([cloud(x, y, 0) * 255, cloud(x, y, 977) * 255, 0, 255], (y * size + x) * 4);
  }
  macro = configure(new THREE.DataTexture(data, size, size), 'ground_macro', false);
  macro.anisotropy = 1;
  return macro;
}

/** Unpacks a stored normal: x and y scaled by `relief`, z rebuilt. */
const unpack = (rg: Vec2Node, relief: number): Vec3Node => {
  const xy = rg.mul(2).sub(1).mul(relief).toVar();
  return vec3(xy, sqrt(clamp(float(1).sub(dot(xy, xy)), 0.05, 1)));
};

/** Tilts the view-space surface normal by a tangent-space one, with the frame taken from how `st` runs across the screen. */
function perturb(st: Vec2Node, n: Vec3Node): Vec3Node {
  const N = normalView;
  const dpx = dFdx(positionView);
  const dpy = dFdy(positionView);
  const dx = dFdx(st);
  const dy = dFdy(st);
  const a = cross(dpy, N);
  const b = cross(N, dpx);
  const T = a.mul(dx.x).add(b.mul(dy.x));
  const B = a.mul(dx.y).add(b.mul(dy.y));
  // One common scale keeps the frame right on both faces and when the image is mirrored.
  const inv = inverseSqrt(dot(T, T).max(dot(B, B)).max(1e-20));
  return normalize(T.mul(n.x.mul(inv)).add(B.mul(n.y.mul(inv))).add(N.mul(n.z)));
}

function barkNodes(set: TextureSet, id: BarkId, { uv: st = uv(), relief = 1, mossHeight, mossAmount = 1 }: BarkOptions = {}): SurfaceNodes {
  const pair = set.bark[id];
  const detail = texture(pair.detail, st);
  let color: Vec3Node = texture(pair.albedo, st).rgb;
  let bump: Vec3Node = unpack(detail.rg, relief);
  let roughness: FloatNode = detail.b;
  if (mossHeight) {
    // Whole repeats around the trunk stay whole: the moss tile wraps as often as the bark does.
    const at = vec2(st.x, clamp(mossHeight.div(MOSS_SIZE[1]), 0.004, 0.996));
    const moss = texture(set.moss.albedo, at);
    const mossDetail = texture(set.moss.detail, at);
    const cover = smoothstep(0.3, 0.7, moss.a.mul(mossAmount));
    color = mix(color, moss.rgb, cover);
    bump = mix(bump, unpack(mossDetail.rg, relief), cover);
    roughness = mix(roughness, mossDetail.b, cover);
  }
  return { color, normal: perturb(st, bump), roughness };
}

/** Second copy of the same layer: turned by an odd angle and shifted, so its features never line up with the first. */
const TURN = { cos: Math.cos(2.18), sin: Math.sin(2.18), x: 0.37, y: 0.61 };

function groundNodes(set: TextureSet, { layers, weights, relief = 1, position = positionWorld.xz }: GroundOptions): SurfaceNodes {
  if (!layers.length || layers.length !== weights.length || layers.length > 8) throw new Error('groundNodes needs one weight per layer, for 1 to 8 layers');
  const slices = uniformArray(layers.map((id) => GROUND_IDS.indexOf(id)), 'int');
  const scales = uniformArray(layers.map((id) => 1 / GROUND_SIZE[id]), 'float');

  // Packs colour with roughness and the bent normal with height, so one function's work serves all three outputs.
  const blend = Fn(() => {
    // z runs south while image v runs up: negate it to keep the tangent frame right-handed.
    const at = vec2(position.x, position.y.negate()).toVar();
    const cloud = texture(macroTexture(), at.mul(1 / 19)).rg.toVar();
    const gx = dFdx(at).toVar();
    const gy = dFdy(at).toVar();

    // The heaviest two layers, and the third's weight to make their changeovers seamless.
    const w1 = float(-1).toVar();
    const w2 = float(-1).toVar();
    const w3 = float(0).toVar();
    const i1 = float(0).toVar();
    const i2 = float(0).toVar();
    weights.forEach((weight, i) => {
      const w = weight.max(0).toVar();
      If(w.greaterThan(w1), () => {
        w3.assign(w2);
        w2.assign(w1);
        i2.assign(i1);
        w1.assign(w);
        i1.assign(i);
      }).ElseIf(w.greaterThan(w2), () => {
        w3.assign(w2);
        w2.assign(w);
        i2.assign(i);
      }).ElseIf(w.greaterThan(w3), () => {
        w3.assign(w);
      });
    });
    const first = w1.sub(w3.max(0)).max(1e-4);
    const second = w2.sub(w3.max(0)).max(0);
    /** 0 where one layer rules, 0.5 where two are equal. */
    const share = second.div(first.add(second)).toVar();

    // Tiling is broken up by laying each layer straight or turned, as the clouds dictate. Where a single layer rules,
    // the second pair of reads cross-fades the two; between layers it is needed for the
    // neighbour, so they swap across a narrow dithered line.
    // Away from those borders nothing needs a second pair, and most ground costs just two reads and the cloud.
    const EDGE = 0.06;
    const lone = share.lessThan(EDGE).toVar();
    const dissolve = interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.02).mul(smoothstep(0, EDGE, share));
    const turned = cloud.x.add(dissolve).greaterThan(0.5).toVar();
    const fade = float(0.5).sub(cloud.x.sub(0.5).abs().mul(10)).max(0).mul(smoothstep(EDGE, 0, share));
    const t = select(lone, fade, share.sub(EDGE).div(1 - EDGE * 2)).toVar();

    const turn = (p: Vec2Node) => vec2(p.x.mul(TURN.cos).sub(p.y.mul(TURN.sin)), p.x.mul(TURN.sin).add(p.y.mul(TURN.cos)));
    /** Reads one layer, straight or turned, with its relief brought back into the world's frame. */
    const read = (index: THREE.Node<'int'>, spun: THREE.Node<'bool'>) => {
      const slice = slices.element(index) as unknown as THREE.Node<'int'>;
      const scale = scales.element(index) as unknown as FloatNode;
      const st = select(spun, turn(at).add(vec2(TURN.x, TURN.y)), at).mul(scale).toVar();
      // Explicit gradients: the choice of layer jumps from pixel to pixel, which would confuse automatic ones.
      const a = select(spun, turn(gx), gx).mul(scale).toVar();
      const b = select(spun, turn(gy), gy).mul(scale).toVar();
      const detail = texture(set.ground.detail, st).depth(slice).grad(a, b).toVar();
      const flat = detail.rg.mul(2).sub(1).toVar();
      const back = vec2(flat.x.mul(TURN.cos).add(flat.y.mul(TURN.sin)), flat.y.mul(TURN.cos).sub(flat.x.mul(TURN.sin)));
      detail.assign(vec4(select(spun, back, flat).mul(0.5).add(0.5), detail.ba));
      return { color: texture(set.ground.albedo, st).depth(slice).grad(a, b).rgb, detail };
    };
    const one = read(i1.toInt(), turned);
    const color = one.color.toVar();
    const detail = one.detail.toVar();

    If(t.greaterThan(0.004), () => {
      const two = read(select(lone, i1, i2).toInt(), select(lone, turned.not(), turned));
      // Height decides who shows: leaves keep lying over gravel, moss fills between stones. Pinned at both ends.
      const pin = t.mul(float(1).sub(t)).mul(4);
      const lead = t.add(two.detail.a.sub(detail.a).mul(0.55).mul(pin));
      const f = clamp(lead.sub(0.5).mul(3.2).add(0.5), 0, 1).toVar();
      color.assign(mix(color, two.color, f));
      detail.assign(mix(detail, two.detail, f));
    });

    // Broad drifts of light and dark, in the shade range of real ground.
    const drift = cloud.y.sub(0.5).mul(0.55).add(1);
    return mat3(color.mul(drift), detail.rgb, vec3(0));
  });
  const packed = blend().toVar() as unknown as { element(column: number): Vec3Node };
  const color = packed.element(0);
  const detail = packed.element(1);
  // World frame: tangent along +x and bitangent along -z, slid onto the slope.
  const n = unpack(detail.rg, relief);
  const N = normalWorld;
  const T = normalize(vec3(1, 0, 0).sub(N.mul(N.x)));
  const B = normalize(cross(N, T));
  const world = normalize(T.mul(n.x).add(B.mul(n.y)).add(N.mul(n.z)));
  return { color, normal: normalize(cameraViewMatrix.mul(vec4(world, 0)).xyz), roughness: detail.b };
}

/** Loads every texture. Never rejects: files that are missing or broken become flat 1x1 stand-ins, listed in `missing`. */
export async function loadTextures(base = `${import.meta.env.BASE_URL}textures/`): Promise<TextureSet> {
  const missing: string[] = [];
  const [bark, moss, decals, ground] = await Promise.all([
    Promise.all(BARK_IDS.map(async (id) => [id, await loadPair(`${base}bark/`, id, FALLBACK[id] ?? BARK_FALLBACK, missing)] as const)),
    loadPair(`${base}bark/`, 'moss_base', [80, 86, 38, 0], missing),
    loadPair(`${base}decals/`, 'atlas', [90, 75, 60, 0], missing),
    loadGround(`${base}ground/`, missing),
  ]);
  for (const t of [moss.albedo, moss.detail, decals.albedo, decals.detail]) t.wrapT = THREE.ClampToEdgeWrapping;
  for (const t of [decals.albedo, decals.detail]) t.wrapS = THREE.ClampToEdgeWrapping;
  if (missing.length) console.warn(`${missing.length} texture files missing; using flat colour`, missing);
  const set: TextureSet = {
    bark: Object.fromEntries(bark) as Record<BarkId, TexturePair>,
    moss,
    ground,
    decals,
    missing,
    barkNodes: (id, options) => barkNodes(set, id, options),
    decalNodes({ uv: st = uv(), relief = 1 } = {}) {
      const albedo = texture(decals.albedo, st);
      const detail = texture(decals.detail, st);
      return { color: albedo.rgb, opacity: albedo.a, normal: perturb(st, unpack(detail.rg, relief)), roughness: detail.b };
    },
    groundNodes: (options) => groundNodes(set, options),
    dispose() {
      for (const p of [...Object.values(set.bark), moss, ground, decals]) {
        p.albedo.dispose();
        p.detail.dispose();
      }
    },
  };
  return set;
}
