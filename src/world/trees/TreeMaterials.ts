import * as THREE from 'three/webgpu';
import {
  attribute,
  float,
  fract,
  fwidth,
  instanceColor,
  max,
  mix,
  normalViewGeometry,
  positionGeometry,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import { TREE_RECORDS, type TreeRecord } from '../../sim/TreeSpecies';
import { BARK_FOR_TREE, barkColor, textures, type BarkId } from '../Textures';
import { LEAF_FLOOR, LEAF_TOP, leavesAt } from '../../nature/LeafCalendar';
import { bendNode, coated, coatedFar, leafFlash, wetGround } from '../weather/WeatherNodes';
import { FoliageMaterial } from './FoliageMaterial';
import { foliageSheet, LEAF_ALPHA_TEST, type LeafKind } from './LeafAtlas';
import { rng, type TreeForm } from './TreeGrower';

/** Bare twig colour of a leafless deciduous crown seen from afar (warm grey-brown). */
const TWIG = new THREE.Color('#5f5246');
/** Distant trunks are plain sticks; a little darker, as the grooves of real bark make it. */
const FAR_BARK = 0.9;
/** How far moss takes hold on the foot of each bark, 0 – 1. Rough bark in damp shade suits it best. */
const MOSSY: Partial<Record<BarkId, number>> = {
  eastern_hemlock: 0.95, yellow_birch: 0.9, sugar_maple: 0.75, red_spruce: 0.8, balsam_fir: 0.7, black_spruce: 0.85, american_beech: 0.6, silver_maple: 0.6, american_elm: 0.7,
};
/** Flat flakes hold none of the sparkle of real leaves; this matches their average brightness. */
const FAR_GAIN = vec3(1.3, 1.2, 1.35);

/** Colours and textures of a species. Leaf colours are the reflectance of one leaf in daylight. */
interface TreeLook {
  leaf: string;
  spring: string;
  summer: string;
  autumn: string;
  /** Second autumn colour; leaves and whole trees vary between the two. */
  autumn2?: string;
  winter: string;
  far: string;
  /** Share of leaves that hang on, dry, through winter. */
  marcescent?: number;
}

/** What the renderer needs to grow and draw a species. */
export type RenderTree = Pick<TreeRecord, 'id' | 'type' | 'evergreen'> & { form: TreeForm; look: TreeLook };

/**
 * Speckled alder is a riparian shrub-tree from species.json (not a forest tree), so its growth
 * form lives here: a clump of leaning stems with a low, rounded crown, 4–8 m tall.
 */
export const ALDER: RenderTree = {
  id: 'speckled_alder',
  type: 'broadleaf',
  evergreen: false,
  form: { kind: 'broadleaf', envelope: 'round', height: 7, crownWidth: 7, crownBase: 0.16, stems: 5, limbs: 26, leader: 0.9, limbAngle: [58, 26], limbCurve: 0.15, crook: 0.45, droop: 0.08, layered: 0.35, girth: 0.8, spray: 0.72, sprays: 900 },
  look: { leaf: 'alder', spring: '#8aa552', summer: '#4d6a34', autumn: '#6b7038', winter: '#6b6440', far: '#465f31' },
};

/**
 * Trees of the wider northeastern forest that the player meets but does not plant, so they have
 * no ecology record. Forms follow the USDA silvics descriptions of each species.
 */
const WILD_TREES: readonly RenderTree[] = [
  {
    // The giant of the forest: level branches in well separated tiers, each ending in soft plumes.
    id: 'eastern_white_pine',
    type: 'conifer',
    evergreen: true,
    form: { kind: 'conifer', height: 34, crownWidth: 13, crownBase: 0.22, whorlSpacing: 1.15, branchesPerWhorl: 5, branchPitch: [0.02, 0.5], droop: 0.12, tipUp: 0.2, nodding: false, profile: 0.55, irregular: 0.75, bareInner: 0.42, foliage: 'plume', girth: 0.95, spray: 1.15, sprays: 2300 },
    look: { leaf: 'pine', spring: '#7f9f62', summer: '#597d56', autumn: '#617f54', winter: '#547651', far: '#557852' },
  },
  {
    // Bronze-gold bark peeling in curls; a broad, irregular crown with long drooping limbs.
    id: 'yellow_birch',
    type: 'broadleaf',
    evergreen: false,
    form: { kind: 'broadleaf', envelope: 'round', height: 22, crownWidth: 13, crownBase: 0.3, stems: 1, limbs: 17, leader: 0.75, limbAngle: [68, 24], limbCurve: 0.25, crook: 0.4, droop: 0.25, layered: 0.45, girth: 1, spray: 1.05, sprays: 2150 },
    look: { leaf: 'yellowBirch', spring: '#9cb45a', summer: '#567538', autumn: '#d0a62e', autumn2: '#c08a2c', winter: '#b08a3c', far: '#4f6c36' },
  },
  {
    // The only deciduous conifer here: thin, airy, gold in autumn and bare in winter.
    id: 'tamarack',
    type: 'conifer',
    evergreen: false,
    form: { kind: 'conifer', height: 19, crownWidth: 5.6, crownBase: 0.12, whorlSpacing: 0.42, branchesPerWhorl: 3, branchPitch: [-0.06, 0.45], droop: 0.12, tipUp: 0.12, nodding: false, profile: 0.95, irregular: 0.55, bareInner: 0.12, foliage: 'tuft', girth: 0.8, spray: 0.85, sprays: 1600 },
    look: { leaf: 'tamarack', spring: '#9dbb5e', summer: '#6b8a48', autumn: '#d29f2c', autumn2: '#c08426', winter: '#a87a34', far: '#658446' },
  },
  {
    // Bog spruce: a ragged pole with short, drooping skirts and a dense club at the top.
    id: 'black_spruce',
    type: 'conifer',
    evergreen: true,
    form: { kind: 'conifer', height: 13, crownWidth: 2.7, crownBase: 0.06, whorlSpacing: 0.3, branchesPerWhorl: 4, branchPitch: [-0.35, 0.2], droop: 0.2, tipUp: 0.25, nodding: false, profile: 0.6, irregular: 0.6, club: 0.95, bareInner: 0.05, foliage: 'brush', girth: 0.8, spray: 0.68, sprays: 1700 },
    look: { leaf: 'blackSpruce', spring: '#748c5c', summer: '#4d6c54', autumn: '#4d6c54', winter: '#47654e', far: '#48674f' },
  },
  {
    // Riverbank maple: a short trunk splitting into long arching limbs whose tips turn up.
    id: 'silver_maple',
    type: 'broadleaf',
    evergreen: false,
    form: { kind: 'broadleaf', envelope: 'vase', height: 25, crownWidth: 19, crownBase: 0.16, stems: 1, limbs: 11, leader: 0.35, limbAngle: [46, 16], limbCurve: 0.75, crook: 0.3, droop: 0.3, layered: 0.15, girth: 1.25, spray: 1.2, sprays: 2050 },
    look: { leaf: 'silverMaple', spring: '#a9b468', summer: '#5a7a42', autumn: '#c2ae48', autumn2: '#b98a4a', winter: '#b98a4a', far: '#547240' },
  },
];

export const RENDER_TREES: readonly RenderTree[] = [...(TREE_RECORDS as unknown as readonly RenderTree[]), ALDER, ...WILD_TREES];

const colorUniform = (c: THREE.Color) => uniform(c);
const numberUniform = (v: number) => uniform(v);
type ColorUniform = ReturnType<typeof colorUniform>;
type NumberUniform = ReturnType<typeof numberUniform>;

/** Shared, seasonally updated materials for one tree species. */
export interface SpeciesLook {
  record: RenderTree;
  leafKind: LeafKind;
  barkId: BarkId;
  bark: THREE.MeshStandardNodeMaterial;
  leaves: THREE.MeshStandardNodeMaterial;
  /** Distant silhouette in leaf: solid, so the GPU can reject hidden pixels early. */
  far: THREE.MeshStandardNodeMaterial;
  /** Distant silhouette while leaves fall and through winter; null for evergreens. */
  farBare: THREE.MeshStandardNodeMaterial | null;
  barkColor: THREE.Color;
  /** Leaf colours: each leaf turns from A to B as `leafMix` rises past its own random number. */
  leafA: ColorUniform;
  leafB: ColorUniform;
  /** Second autumn colour, for variety within and between trees. */
  leafC: ColorUniform;
  leafMix: NumberUniform;
  /** Fraction of leaves on the tree (0 bare – 1 full). */
  leafAmount: NumberUniform;
  farColor: ColorUniform;
  /** The same six for the top of the mountain; trees between take a blend by height. */
  high: Pick<SpeciesLook, 'leafA' | 'leafB' | 'leafC' | 'leafMix' | 'leafAmount' | 'farColor'>;
  colors: { spring: THREE.Color; summer: THREE.Color; autumn: THREE.Color; autumn2: THREE.Color; winter: THREE.Color; far: THREE.Color };
}

/** GPU wind: crowns sway by height² above their own base; leaf cards also flutter. */
function swayNode(flex: number, flutter = 0) {
  const h = positionGeometry.y.max(0);
  // Gusts roll across the forest: phase comes from world position, which (unlike the instance index)
  // stays put when detail changes reshuffle the instances.
  const phase = positionLocal.x.mul(0.061).add(positionLocal.z.mul(0.047));
  const reach = h.mul(h).mul(flex);
  if (!flutter) return positionLocal.add(bendNode(reach, 1.1, phase));
  const seed = attribute('seed', 'float');
  return positionLocal.add(bendNode(reach, 1.1, phase, sin(time.mul(7).add(seed.mul(60))).mul(flutter)));
}

const TWIG_TILE = 3.5;
let twigs: THREE.DataTexture | null = null;

/**
 * Tiling tangle of fine lines, for the haze of twigs a bare crown makes from afar. Values are
 * spread evenly over 0–1 at every mip level, so cutting at `x` keeps exactly that share of pixels
 * at any distance.
 */
function twigTexture(): THREE.DataTexture {
  if (twigs) return twigs;
  const size = 128;
  const rand = rng(911);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  const grow = (x: number, y: number, a: number, len: number, w: number) => {
    for (let i = 0; i < 6; i++) {
      const nx = x + Math.sin(a) * (len / 6);
      const ny = y - Math.cos(a) * (len / 6);
      g.lineWidth = w;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          g.beginPath();
          g.moveTo(x + ox, y + oy);
          g.lineTo(nx + ox, ny + oy);
          g.stroke();
        }
      }
      x = nx;
      y = ny;
      a += (rand() - 0.5) * 0.35;
      if (w > 0.7) grow(x, y, a + (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.5), len * 0.5, w * 0.6);
    }
  };
  for (let i = 0; i < 15; i++) {
    const v = 110 + Math.floor(rand() * 145);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    grow(rand() * size, rand() * size, (rand() - 0.5) * 2.2, 46, 1.7);
  }
  const px = g.getImageData(0, 0, size, size).data;
  let level = Float32Array.from({ length: size * size }, (_, i) => px[i * 4] + rand());
  const mipmaps: Array<{ data: Uint8Array; width: number; height: number }> = [];
  for (let s = size; s >= 1; s >>= 1) {
    const order = Array.from(level.keys()).sort((p, q) => level[q] - level[p]);
    const data = new Uint8Array(s * s);
    order.forEach((i, rank) => (data[i] = (255 * (rank + 0.5)) / order.length));
    mipmaps.push({ data, width: s, height: s });
    const half = s >> 1;
    if (!half) break;
    const src = level;
    level = Float32Array.from({ length: half * half }, (_, i) => {
      const x = (i % half) * 2;
      const y = Math.floor(i / half) * 2;
      return (src[y * s + x] + src[y * s + x + 1] + src[(y + 1) * s + x] + src[(y + 1) * s + x + 1]) / 4 + rand() * 0.5;
    });
  }
  twigs = new THREE.DataTexture(mipmaps[0].data, size, size, THREE.RedFormat);
  twigs.mipmaps = mipmaps as never;
  twigs.generateMipmaps = false;
  twigs.wrapS = twigs.wrapT = THREE.RepeatWrapping;
  twigs.magFilter = THREE.LinearFilter;
  twigs.minFilter = THREE.LinearMipmapNearestFilter;
  twigs.needsUpdate = true;
  return twigs;
}

/** Painted sprays for a leaf kind at true scale, with coverage-preserving mip levels. */
function sprayTexture(kind: LeafKind, metres: number): THREE.DataTexture {
  const sheet = foliageSheet(kind, metres);
  const tex = new THREE.DataTexture(sheet.mipmaps[0].data, sheet.width, sheet.height, THREE.RGBAFormat);
  tex.mipmaps = sheet.mipmaps as never;
  tex.generateMipmaps = false;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildLook(r: RenderTree): SpeciesLook {
  const L = r.look;
  const colors = {
    spring: new THREE.Color(L.spring),
    summer: new THREE.Color(L.summer),
    autumn: new THREE.Color(L.autumn),
    autumn2: new THREE.Color(L.autumn2 ?? L.autumn),
    winter: new THREE.Color(L.winter),
    far: new THREE.Color(L.far),
  };
  const calendar = () => ({
    leafA: uniform(colors.summer.clone()), leafB: uniform(colors.autumn.clone()), leafC: uniform(colors.autumn2.clone()),
    leafMix: uniform(0), leafAmount: uniform(1), farColor: uniform(colors.far.clone()),
  });
  const low = calendar();
  const high = calendar();
  // Spring climbs the mountain and autumn comes down it.
  const up = smoothstep(LEAF_FLOOR, LEAF_TOP, positionWorld.y);
  const [leafA, leafB, leafC, farColor] = [mix(low.leafA, high.leafA, up), mix(low.leafB, high.leafB, up), mix(low.leafC, high.leafC, up), mix(low.farColor, high.farColor, up)];
  const [leafMix, leafAmount] = [mix(low.leafMix, high.leafMix, up), mix(low.leafAmount, high.leafAmount, up)];
  const conifer = r.type === 'conifer';
  const flex = conifer ? 0.00045 : 0.00055;

  // The instance colour (each tree's own tint) is multiplied in by three.js itself.
  const bark = new FoliageMaterial();
  bark.translucencyNode = float(0) as never;
  const barkId = BARK_FOR_TREE[r.id];
  const shade = attribute('color', 'vec4');
  const skin = textures().barkNodes(barkId, { mossHeight: positionGeometry.y, mossAmount: shade.a.mul(MOSSY[barkId] ?? 0.45) });
  // Old paper birches are dark and broken at the foot.
  const foot = barkId === 'paper_birch' ? mix(float(0.55), float(1), smoothstep(0.1, 1.3, positionGeometry.y)) : float(1);
  bark.colorNode = coated(shade.rgb.mul(skin.color).mul(foot), skin.color.g.mul(2.4).clamp(0, 1), 0.3, 0.05).mul(wetGround.mul(0.3).oneMinus());
  bark.normalNode = skin.normal;
  bark.positionNode = swayNode(flex);

  const leaves = new FoliageMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
  // Alpha sets how many of a pixel's samples are covered: smooth edges from the multisampling that is
  // already paid for.
  leaves.coverByAlpha();
  const spray = texture(sprayTexture(L.leaf as LeafKind, r.form.spray), uv());
  const seed = attribute('seed', 'float');
  const own = mix(spray.b, seed, 0.45);
  // Trees of one species turn in different shades; the tint is the only thing that tells them apart.
  const tree = fract(instanceColor.r.mul(53.7).add(instanceColor.g.mul(31.3)));
  const turned = mix(leafB, leafC, smoothstep(0.3, 0.7, own.mul(0.55).add(tree.mul(0.45))));
  const turn = leafMix.mul(1.7).sub(own.mul(0.7)).clamp(0, 1);
  const green = mix(leafA, turned, turn).mul(spray.r.mul(2));
  // The pale undersides of silver maple leaves flash white in the wind.
  const blade = L.leaf === 'silverMaple' ? mix(green, vec3(0.46, 0.5, 0.44).mul(spray.r), smoothstep(0.6, 0.85, spray.r).mul(0.5)) : green;
  // Leaves drop one by one and leave their twigs behind.
  const held = smoothstep(own.sub(0.06), own.add(0.06), leafAmount.mul(1.12).sub(0.06));
  const leaf = spray.a.mul(held);
  const isLeaf = leaf.sub(LEAF_ALPHA_TEST).div(fwidth(leaf).max(0.02)).add(0.5).clamp(0, 1);
  // Twigs finer than a pixel cover part of its samples, so a bare crown is a haze, not a scatter of dots.
  const twig = spray.g.mul(2).clamp(0, 1);
  const alpha = max(isLeaf, twig);
  const shown = conifer ? blade : leafFlash(blade, own);
  leaves.colorNode = vec4(coated(mix(vec3(TWIG.r, TWIG.g, TWIG.b), shown, isLeaf).mul(vertexColor().rgb), own, conifer ? 1 : 0.7), alpha);
  leaves.maskNode = alpha.greaterThan(0.1);
  leaves.maskShadowNode = max(leaf, twig.mul(0.8)).greaterThan(LEAF_ALPHA_TEST);
  leaves.translucencyNode = isLeaf.mul(conifer ? 0.45 : 1) as never;
  // Keep the soft crown normals on both faces (no back-face flip).
  leaves.normalNode = normalViewGeometry;
  leaves.positionNode = swayNode(flex, conifer ? 0.006 : 0.014);

  const far = new FoliageMaterial({ roughness: 0.92, side: THREE.DoubleSide });
  const leafyAttr = attribute('leafy', 'float');
  const farRgb = coatedFar(vertexColor().rgb.mul(mix(vec3(FAR_BARK), FAR_GAIN.mul(farColor), leafyAttr)), conifer ? 1 : 0.7);
  far.colorNode = farRgb;
  far.normalNode = normalViewGeometry;
  far.translucencyNode = leafyAttr.mul(conifer ? 0.3 : 0.7) as never;
  far.positionNode = swayNode(flex);
  // A bare deciduous crown seen from afar is a see-through haze of twigs.
  let farBare: FoliageMaterial | null = null;
  if (!r.evergreen) {
    farBare = new FoliageMaterial({ roughness: 0.92, side: THREE.DoubleSide });
    // Partial coverage of each pixel's samples gives a true haze, without sorting or blending.
    farBare.coverByAlpha();
    farBare.normalNode = normalViewGeometry;
    farBare.positionNode = far.positionNode;
    farBare.translucencyNode = float(0) as never;
    const p = positionGeometry;
    const rank = texture(twigTexture(), vec2(p.x.add(p.z.mul(0.63)), p.y.add(p.z.mul(0.29))).div(TWIG_TILE)).r;
    farBare.colorNode = vec4(farRgb, mix(float(1), leafAmount.mul(1.1).add(conifer ? 0.16 : 0.2).add(rank.sub(0.5).mul(-0.7)).clamp(0, 1), leafyAttr));
  }

  return { record: r, leafKind: L.leaf as LeafKind, barkId, bark, leaves, far, farBare, barkColor: barkColor(barkId), ...low, high, colors };
}

let looks: Map<string, SpeciesLook> | null = null;

/** Materials for every native tree species (built once, shared by forest and planted trees). */
export function speciesLooks(): Map<string, SpeciesLook> {
  if (!looks) looks = new Map(RENDER_TREES.map((r) => [r.id, buildLook(r)]));
  return looks;
}

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

/**
 * Applies the foliage calendar for `yearPhase` (0 = first day of spring, 0.25 summer, 0.5
 * autumn, 0.75 winter): spring flush, summer green, autumn colour, leaf fall and marcescence.
 */
export function applySeason(yearPhase: number): void {
  const p = ((yearPhase % 1) + 1) % 1;
  const k = (a: number, b: number) => THREE.MathUtils.clamp((p - a) / (b - a), 0, 1);
  for (const look of speciesLooks().values()) {
    const c = look.colors;
    const r = look.record;
    for (const at of [look, look.high]) {
      if (r.evergreen) {
        // New shoots flush pale in late spring; needles darken through winter.
        const flush = Math.sin(Math.PI * k(0.06, 0.24)) * 0.45;
        tmpA.copy(c.summer).lerp(c.spring, flush).lerp(c.winter, k(0.72, 0.8) * (1 - k(0.97, 1)));
        at.leafA.value.copy(tmpA);
        at.leafB.value.copy(tmpA);
        at.leafC.value.copy(tmpA);
        at.leafMix.value = 0;
        at.leafAmount.value = 1;
      } else {
        const now = leavesAt(p, at === look ? 0 : 1, r.look.marcescent ?? 0);
        at.leafA.value.copy(c.spring).lerp(c.summer, now.summer);
        at.leafB.value.copy(c.autumn).lerp(c.winter, now.dry);
        at.leafC.value.copy(c.autumn2).lerp(c.winter, now.dry);
        at.leafMix.value = now.turned;
        at.leafAmount.value = now.amount;
      }
      // Distant crowns: summer silhouette colour shifted by the current foliage hue, fading to bare twigs.
      const mixNow = THREE.MathUtils.clamp(at.leafMix.value * 1.3 - 0.15, 0, 1);
      tmpB.copy(at.leafB.value).lerp(at.leafC.value, 0.5);
      tmpA.copy(at.leafA.value).lerp(tmpB, mixNow);
      at.farColor.value.setRGB(
        (c.far.r * tmpA.r) / Math.max(0.02, c.summer.r),
        (c.far.g * tmpA.g) / Math.max(0.02, c.summer.g),
        (c.far.b * tmpA.b) / Math.max(0.02, c.summer.b),
      );
      if (!r.evergreen) at.farColor.value.lerp(TWIG, 1 - at.leafAmount.value);
    }
  }
}
