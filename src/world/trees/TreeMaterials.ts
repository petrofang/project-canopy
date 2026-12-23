import * as THREE from 'three/webgpu';
import {
  attribute,
  clamp,
  float,
  instanceColor,
  mix,
  mx_noise_float,
  normalViewGeometry,
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  step,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vertexColor,
} from 'three/tsl';
import { TREE_RECORDS, type TreeRecord } from '../../sim/TreeSpecies';
import { rnd, windStrength } from '../FoliageRenderer';
import { foliageCanvas, type LeafKind } from './LeafAtlas';

/** Bare twig colour of a leafless deciduous crown seen from afar (warm grey-brown). */
const TWIG = new THREE.Color('#5f5246');
/** Bark is lit by a blue sky fill; a slight warm bias keeps it brown rather than violet. */
const BARK_WARMTH = vec3(0.92, 0.86, 0.76);

/** What the renderer needs to grow and draw a species. */
export type RenderTree = Pick<TreeRecord, 'id' | 'type' | 'evergreen' | 'form' | 'look'>;

/**
 * Speckled alder is a riparian shrub-tree from species.json (not a forest tree), so its growth
 * form lives here: a clump of leaning stems with a low, rounded crown, 4–8 m tall.
 */
export const ALDER: RenderTree = {
  id: 'speckled_alder',
  type: 'broadleaf',
  evergreen: false,
  form: { kind: 'broadleaf', envelope: 'round', height: 7, crownWidth: 6.5, crownBase: 0.12, tropism: 0.22, gravity: 0.25, stems: 4, density: 260 },
  look: { leaf: 'beech', bark: '#6d665e', barkStyle: 'lenticelled', spring: '#8fb05a', summer: '#3f5e2e', autumn: '#66703a', winter: '#66703a', far: '#3b5530' },
};

export const RENDER_TREES: readonly RenderTree[] = [...TREE_RECORDS, ALDER];

const colorUniform = (c: THREE.Color) => uniform(c);
const numberUniform = (v: number) => uniform(v);
type ColorUniform = ReturnType<typeof colorUniform>;
type NumberUniform = ReturnType<typeof numberUniform>;

/** Shared, seasonally updated materials for one tree species. */
export interface SpeciesLook {
  record: RenderTree;
  leafKind: LeafKind;
  bark: THREE.MeshStandardNodeMaterial;
  leaves: THREE.MeshStandardNodeMaterial;
  /** Distant silhouette in leaf: solid, so the GPU can reject hidden pixels early. */
  far: THREE.MeshStandardNodeMaterial;
  /** Distant silhouette while leaves fall and through winter; null for evergreens. */
  farBare: THREE.MeshStandardNodeMaterial | null;
  barkColor: THREE.Color;
  /** Leaf colours: each card blends from A to B as `leafMix` rises past its own seed. */
  leafA: ColorUniform;
  leafB: ColorUniform;
  leafMix: NumberUniform;
  /** Fraction of leaf cards on the tree (0 bare – 1 full). */
  leafAmount: NumberUniform;
  farColor: ColorUniform;
  colors: { spring: THREE.Color; summer: THREE.Color; autumn: THREE.Color; winter: THREE.Color; far: THREE.Color };
}

/** GPU wind: crowns sway by height² above their own base; leaf cards also flutter. */
function swayNode(flex: number, flutter = 0) {
  const h = positionGeometry.y.max(0);
  // Gusts roll across the forest: phase comes from world position, which (unlike the instance index)
  // stays put when detail changes reshuffle the instances.
  const phase = positionLocal.x.mul(0.061).add(positionLocal.z.mul(0.047));
  const gust = sin(time.mul(0.9).sub(phase)).mul(0.6).add(sin(time.mul(0.37).add(phase.mul(0.7))).mul(0.4));
  const sway = gust.mul(windStrength).mul(flex).mul(h.mul(h));
  if (!flutter) return positionLocal.add(vec3(sway, 0, sway.mul(0.6)));
  const seed = attribute('seed', 'float');
  const f = sin(time.mul(7).add(seed.mul(60))).mul(windStrength).mul(flutter);
  return positionLocal.add(vec3(sway.add(f), f.mul(0.6), sway.mul(0.6).sub(f)));
}

function barkPattern(style: string) {
  const p = positionGeometry;
  switch (style) {
    case 'papery': {
      // Paper birch: chalk-white with dark horizontal lenticels, darker and rougher at the base.
      const lenticel = smoothstep(0.42, 0.62, mx_noise_float(p.mul(vec3(2.5, 24, 2.5))));
      const base = smoothstep(0.2, 2.2, p.y);
      return mix(float(1), float(0.3), lenticel.mul(0.85)).mul(mix(float(0.5), float(1), base));
    }
    case 'lenticelled': {
      // Speckled alder: grey-brown with pale horizontal lenticels ("speckles").
      const lenticel = smoothstep(0.5, 0.68, mx_noise_float(p.mul(vec3(4, 30, 4))));
      return float(0.9).add(lenticel.mul(0.7));
    }
    case 'smooth':
      // Beech and fir: smooth, faintly mottled.
      return float(0.9).add(mx_noise_float(p.mul(vec3(1.6, 0.9, 1.6))).mul(0.12));
    case 'scaly':
      return float(0.8).add(smoothstep(-0.2, 0.6, mx_noise_float(p.mul(vec3(9, 5, 9)))).mul(0.32));
    case 'plated':
      return float(0.78).add(smoothstep(-0.3, 0.5, mx_noise_float(p.mul(vec3(4.5, 2.2, 4.5)))).mul(0.36));
    default:
      // Furrowed / ridged: long vertical ridges.
      return float(0.66).add(smoothstep(-0.35, 0.45, mx_noise_float(p.mul(vec3(10, 1.4, 10)))).mul(0.5));
  }
}

const HAZE_CELLS = 16;
let haze: THREE.DataTexture | null = null;

/** Tiling smooth noise, one byte per texel: far cheaper per pixel than evaluating noise in the shader. */
function hazeTexture(): THREE.DataTexture {
  if (haze) return haze;
  const size = HAZE_CELLS * 4;
  const lattice = Array.from({ length: HAZE_CELLS * HAZE_CELLS }, (_, i) => rnd(i * 3.1 + 5));
  const at = (x: number, y: number) => lattice[(y % HAZE_CELLS) * HAZE_CELLS + (x % HAZE_CELLS)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const data = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = Math.floor(i / 4);
      const y = Math.floor(j / 4);
      const tx = ease((i % 4) / 4);
      const n = THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(x, y), at(x + 1, y), tx), THREE.MathUtils.lerp(at(x, y + 1), at(x + 1, y + 1), tx), ease((j % 4) / 4));
      data[j * size + i] = 255 * (0.5 + (n - 0.5) * 0.65);
    }
  }
  haze = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  haze.wrapS = haze.wrapT = THREE.RepeatWrapping;
  haze.minFilter = haze.magFilter = THREE.LinearFilter;
  haze.needsUpdate = true;
  return haze;
}

function buildLook(r: RenderTree): SpeciesLook {
  const L = r.look;
  const colors = {
    spring: new THREE.Color(L.spring),
    summer: new THREE.Color(L.summer),
    autumn: new THREE.Color(L.autumn),
    winter: new THREE.Color(L.winter),
    far: new THREE.Color(L.far),
  };
  const leafA = uniform(colors.summer.clone());
  const leafB = uniform(colors.summer.clone());
  const leafMix = uniform(0);
  const leafAmount = uniform(1);
  const farColor = uniform(colors.far.clone());
  const conifer = r.type === 'conifer';

  const bark = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  bark.colorNode = vertexColor().mul(barkPattern(L.barkStyle)).mul(BARK_WARMTH).mul(instanceColor);
  bark.positionNode = swayNode(conifer ? 0.0007 : 0.0009);

  const tex = new THREE.CanvasTexture(foliageCanvas(L.leaf as LeafKind));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const leaves = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.78, alphaTest: 0.45 });
  const s = texture(tex, uv());
  const seed = attribute('seed', 'float');
  // Cards turn one by one in autumn rather than the whole crown at once.
  const turn = clamp(leafMix.mul(1.6).sub(seed.mul(0.6)), 0, 1);
  leaves.colorNode = s.rgb.mul(mix(leafA, leafB, turn)).mul(vertexColor()).mul(instanceColor);
  leaves.opacityNode = s.a.mul(step(seed, leafAmount));
  // Keep the soft crown normals on both faces (no back-face flip).
  leaves.normalNode = normalViewGeometry;
  leaves.positionNode = swayNode(conifer ? 0.0007 : 0.0009, conifer ? 0.006 : 0.018);

  const far = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
  const leafyAttr = attribute('leafy', 'float');
  far.colorNode = vertexColor().mul(mix(vec3(1, 1, 1), farColor, leafyAttr)).mul(instanceColor);
  far.positionNode = swayNode(conifer ? 0.0006 : 0.0008);
  // A bare deciduous crown seen from afar is a see-through haze of twigs: dither it away with leaf fall.
  // Coarse (metre-scale) cells so distant crowns thin out without pixel sparkle.
  let farBare: THREE.MeshStandardNodeMaterial | null = null;
  if (!r.evergreen) {
    farBare = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, alphaTest: 0.5, side: THREE.DoubleSide });
    farBare.colorNode = far.colorNode;
    farBare.positionNode = far.positionNode;
    const p = positionGeometry;
    const haze = texture(hazeTexture(), vec2(p.x.add(p.z.mul(0.6)), p.y.add(p.z.mul(0.35))).mul(0.85 / HAZE_CELLS)).r;
    farBare.opacityNode = mix(float(1), step(haze, leafAmount.mul(0.62).add(0.38)), leafyAttr);
  }

  return { record: r, leafKind: L.leaf as LeafKind, bark, leaves, far, farBare, barkColor: new THREE.Color(L.bark), leafA, leafB, leafMix, leafAmount, farColor, colors };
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
    if (r.evergreen) {
      // New shoots flush pale in late spring; needles darken through winter.
      const flush = Math.sin(Math.PI * k(0.06, 0.24)) * 0.45;
      tmpA.copy(c.summer).lerp(c.spring, flush).lerp(c.winter, k(0.72, 0.8) * (1 - k(0.97, 1)));
      look.leafA.value.copy(tmpA);
      look.leafB.value.copy(tmpA);
      look.leafMix.value = 0;
      look.leafAmount.value = 1;
    } else {
      const marcescent = (r.look as { marcescent?: number }).marcescent ?? 0;
      tmpA.copy(c.spring).lerp(c.summer, k(0.04, 0.3));
      tmpB.copy(c.autumn).lerp(c.winter, k(0.66, 0.76));
      look.leafA.value.copy(tmpA);
      look.leafB.value.copy(tmpB);
      look.leafMix.value = k(0.5, 0.66);
      const leafOut = 0.65 + 0.35 * k(0, 0.05);
      const fall = 1 - (1 - marcescent) * k(0.66, 0.76);
      look.leafAmount.value = p < 0.5 ? leafOut : fall;
    }
    // Distant crowns: summer silhouette colour shifted by the current foliage hue, fading to bare twigs.
    const mixNow = THREE.MathUtils.clamp(look.leafMix.value * 1.3 - 0.15, 0, 1);
    tmpA.copy(look.leafA.value).lerp(look.leafB.value, mixNow);
    look.farColor.value.setRGB(
      (c.far.r * tmpA.r) / Math.max(0.02, c.summer.r),
      (c.far.g * tmpA.g) / Math.max(0.02, c.summer.g),
      (c.far.b * tmpA.b) / Math.max(0.02, c.summer.b),
    );
    if (!r.evergreen) look.farColor.value.lerp(TWIG, 1 - look.leafAmount.value);
  }
}
