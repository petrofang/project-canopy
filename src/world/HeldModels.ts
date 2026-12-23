import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraProjectionMatrix, float, fract, mix, normalView, positionView, positionViewDirection, smoothstep, texture, uniform, uv, vec4 } from 'three/tsl';
import { grain, noise3, type Grain, type GrainKind } from './held/Grain';
import { SPECIES, pot, seedling } from './held/Growing';
import { cradle, fist, pinch } from './held/Hand';
import { borer, card, cast, clinometer, corer, horn, loupe, net, spade, tapeCase } from './held/Instruments';
import { Kit, type Finish, type PrintName, type V3 } from './held/Kit';
import { STONES, cobble, sack } from './held/Loads';
import { PRINTS } from './held/Prints';

/** Tools kept for looking and measuring. */
export type FieldKind = 'loupe' | 'borer' | 'tape' | 'ear' | 'tracks';
export type ToolKind = 'corer' | 'net' | 'cobble' | 'seed' | 'amend' | 'clear' | FieldKind;

/** How each thing is held up to the eye: moved, turned (radians) and scaled within the lower right of the view, with the glove that holds it. */
const HELD: Record<ToolKind, { at: V3; turn: V3; scale?: number; make(k: Kit, variant?: string): void }> = {
  net: {
    at: [0.06, 0.135, -0.05], turn: [0.1, 0.5, 2.72], scale: 0.7,
    make: (k) => {
      net(k, 0.36);
      k.group([0, 0.2, 0], [0, 0, Math.PI], () => fist(k, 0.012), 1.3);
    },
  },
  corer: {
    at: [0.03, 0.12, -0.02], turn: [-0.05, 0.1, -0.66], scale: 0.85,
    make: (k) => {
      corer(k);
      k.group([0.066, 0.136, 0], [2.05, 0, Math.PI / 2], () => fist(k, 0.0165));
    },
  },
  borer: {
    at: [0.0, 0.05, 0], turn: [-0.2, 0.1, -0.7],
    make: (k) => {
      borer(k);
      k.group([0.085, 0.052, 0], [2.05, 0, Math.PI / 2], () => fist(k, 0.0135));
    },
  },
  clear: {
    at: [0.05, 0.16, -0.05], turn: [0.15, 0.25, 2.62], scale: 0.62,
    make: (k) => {
      spade(k, 0.33);
      k.group([0, 0.24, -0.006], [0, 0, Math.PI], () => fist(k, 0.0158), 1.35);
    },
  },
  loupe: {
    at: [-0.08, 0.085, 0.14], turn: [0, 0.1, 0.3], scale: 1.1,
    make: (k) => {
      loupe(k);
      k.group([0.042, -0.07, 0], [0, 0, 0.1], () => pinch(k, 0.0085));
    },
  },
  tape: {
    at: [-0.06, 0.085, 0.09], turn: [0, 0.25, 0.1],
    make: (k) => {
      tapeCase(k, 0.1, -1);
      k.group([-0.012, 0.078, -0.006], [0, 0, 0.1], () => clinometer(k));
      k.group([0.034, 0.002, 0], [0, 0, 0], () => pinch(k, 0.0165));
    },
  },
  ear: {
    at: [-0.03, 0.07, 0.06], turn: [-0.5, 0.5, 0.55],
    make: (k) => {
      horn(k);
      k.group([0, -0.045, 0], [0, 0.5, 0], () => fist(k, 0.0165));
    },
  },
  tracks: {
    at: [-0.09, 0.05, 0.08], turn: [-0.35, 0.1, 0.1],
    make: (k) => {
      card(k);
      k.group([-0.03, 0.055, -0.03], [0, 0, 0.12], () => cast(k, 0.86));
      k.group([0.075, -0.006, 0], [0, 0, 0], () => pinch(k, 0.0015));
    },
  },
  cobble: {
    at: [-0.02, 0.02, 0.04], turn: [0.35, 0.2, 0],
    make: (k) => {
      cobble(k, 0.062, [1.28, 0.78, 1], STONES.quartzVeined, 2, [-0.006, 0.043, 0], [0.12, 0.35, 0.06], 2.6);
      cradle(k, 0.052);
    },
  },
  seed: {
    at: [-0.03, 0.03, 0.03], turn: [0.3, 0.1, 0],
    make: (k, variant) => {
      k.group([0, 0.062, 0], [0, 0, 0], () => {
        pot(k);
        seedling(k, variant ?? SPECIES[0]);
      });
      cradle(k, 0.034);
    },
  },
  amend: {
    at: [-0.03, 0.0, 0.0], turn: [0.45, 0.1, 0], scale: 0.86,
    make: (k, variant) => {
      sack(k, variant ?? 'leaf_compost', false);
      cradle(k, 0.066);
    },
  },
};
export const TOOL_KINDS = Object.keys(HELD) as ToolKind[];

/* ---------------------------------------------------------------- one skin for everything */

/** Where each print lies on the shared sheet (px, from the top left); everything unprinted reads the blank patch. */
const SHEET = 1024;
const PLACES: Partial<Record<PrintName, [x: number, y: number, w: number, h: number]>> = {
  card: [0, 0, 1024, 350], tape: [0, 354, 1024, 172], dial: [0, 530, 300, 300], scale: [304, 530, 66, 488], depth: [374, 530, 60, 490],
};
const BLANK: [number, number] = [0.75, 0.2];

function printSheet(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = SHEET;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, SHEET, SHEET);
  for (const [name, [x, y, w, h]] of Object.entries(PLACES)) {
    const p = PRINTS[name as PrintName]!;
    const one = document.createElement('canvas');
    one.width = p.w;
    one.height = p.h;
    p.draw(one.getContext('2d')!, p.w, p.h);
    g.drawImage(one, x, y, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Fine grain for every surface, repeating. */
function speckle(): THREE.DataTexture {
  const n = 128;
  const data = new Uint8Array(n * n);
  const wrap = (x: number, y: number, f: number) => {
    // Blended with itself shifted by a tile, so that it repeats without a seam.
    const [u, v] = [x / n, y / n];
    const at = (a: number, b: number) => noise3((u + a) * f, (v + b) * f, f);
    return (at(0, 0) * (1 - u) + at(-1, 0) * u) * (1 - v) + (at(0, -1) * (1 - u) + at(-1, -1) * u) * v;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[y * n + x] = 255 * Math.min(1, Math.max(0, 0.5 + 1.3 * (0.55 * wrap(x, y, 24) + 0.45 * wrap(x, y, 61) - 0.5)));
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Strength of the fine grain, and its repeats in a metre across and along. */
const FINE: Partial<Record<GrainKind, [number, number, number]>> = {
  wood: [0.6, 26, 2.2], steel: [0.22, 22, 2], brass: [0.16, 9, 9], leather: [0.6, 11, 11], weave: [0.7, 14, 14], burlap: [1, 8, 8], cord: [0.7, 20, 20], clay: [0.35, 9, 9], plaster: [0.2, 9, 9],
  soil: [1.3, 7, 7], stone: [0.35, 7, 7], granite: [1, 5, 5], vein: [0.3, 7, 7], bark: [0.9, 9, 5], leaf: [0.3, 9, 9], fleck: [0.5, 14, 14], enamel: [0.25, 9, 9],
};
/** Weaves are far finer than the vertices, so only their average darkness is used. */
const EVEN: Partial<Record<GrainKind, number>> = { weave: 0.72, burlap: 0.72, cord: 0.85 };

/** Held nearer than the camera's near plane allows, and squeezed into a thin slice of depth in front of the world, so that nothing it touches can cut into it. */
const NEAR = 0.006;
const heldClip = Fn((builder: { renderer: THREE.WebGPURenderer }) => {
  const p = cameraProjectionMatrix.mul(positionView).toVar();
  const z = p.w.sub(NEAR).mul(0.05);
  const webgpu = builder.renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
  return vec4(p.xy, webgpu ? z : z.mul(2).sub(p.w), p.w);
}) as unknown as () => THREE.Node<'vec4'>;

/** Light from all round on whatever is held, in step with the fill light, so that it reads as well in the open as in the shade. */
export const heldLift = uniform(new THREE.Color(0, 0, 0));

interface Skins {
  solid: THREE.Material;
  clear: THREE.Material;
}
let skins: Skins | null = null;

/** Two materials dress everything ever held, so nothing new is compiled when a tool is first taken up. */
function dress(): Skins {
  if (skins) return skins;
  const surface = attribute<'vec4'>('surface', 'vec4');
  const tint = attribute<'vec3'>('color', 'vec3');
  const solid = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  solid.name = 'held';
  solid.fog = false;
  solid.vertexNode = heldClip();
  const fine = texture(speckle(), attribute<'vec2'>('weft', 'vec2')).r.sub(0.5).mul(surface.z);
  const paint = tint.mul(texture(printSheet(), uv()).rgb).mul(fine.add(1));
  solid.colorNode = paint;
  solid.emissiveNode = paint.mul(heldLift);
  // Toward the outline a sun behind the thing would leave a broken white line, so it turns matt there.
  const edge = float(1).sub(normalView.dot(positionViewDirection).abs()).clamp(0, 1).pow(3);
  solid.roughnessNode = mix(surface.x.add(fine.mul(0.25)).clamp(0.05, 1), float(1), edge);
  solid.metalnessNode = surface.y.mul(edge.oneMinus());

  const clear = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  clear.name = 'held-clear';
  clear.fog = false;
  clear.vertexNode = heldClip();
  // Netting is threads with gaps; glass is even all over.
  const cell = fract(uv().mul(170)).sub(0.5).abs();
  const thread = smoothstep(0.28, 0.42, cell.x.max(cell.y));
  clear.colorNode = tint;
  clear.emissiveNode = tint.mul(heldLift);
  clear.roughnessNode = surface.x;
  clear.metalnessNode = float(0);
  clear.opacityNode = surface.w.mul(mix(float(1), thread.mul(0.85).add(0.15), surface.z));
  return (skins = { solid, clear });
}

const srgb = new THREE.Color();
const G: Grain = { r: 1, g: 1, b: 1, rough: 0, metal: 1, h: 0 };

/** Joins parts into one geometry with their finishes worn into the vertices. */
function join(parts: Kit['parts']): THREE.BufferGeometry {
  let [n, m] = [0, 0];
  for (const { geometry: g } of parts) {
    n += g.attributes.position.count;
    m += g.index!.count;
  }
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const uvs = new Float32Array(n * 2);
  const color = new Float32Array(n * 3);
  const surface = new Float32Array(n * 4);
  const weft = new Float32Array(n * 2);
  const index = new Uint32Array(m);
  let [at, to] = [0, 0];
  for (const { geometry: g, finish: f } of parts) {
    const a = g.attributes;
    const count = a.position.count;
    position.set(a.position.array as Float32Array, at * 3);
    normal.set(a.normal.array as Float32Array, at * 3);
    srgb.set(f.color);
    const kind = f.grain ?? 'plain';
    const [amount, across, along] = FINE[kind] ?? [0, 1, 1];
    const even = EVEN[kind];
    const place = f.print && PLACES[f.print];
    for (let i = 0; i < count; i++) {
      const o = at + i;
      const [x, y, z] = [a.rest.getX(i), a.rest.getY(i), a.rest.getZ(i)];
      const [u, v] = [a.uv.getX(i), a.uv.getY(i)];
      if (even) {
        G.r = G.g = G.b = even;
        G.rough = 0;
        G.metal = 1;
      } else grain(kind, x, y, z, u, v, G);
      color[o * 3] = srgb.r * G.r * a.tint.getX(i);
      color[o * 3 + 1] = srgb.g * G.g * a.tint.getY(i);
      color[o * 3 + 2] = srgb.b * G.b * a.tint.getZ(i);
      // Polished edges a pixel wide would glitter as the hand moves.
      surface[o * 4] = Math.max(f.rough + G.rough, f.metal ? 0.5 : f.veins ? 0.5 : 0);
      // Fully metal, a thing is only as bright as what stands round it, and in a wood that is dark.
      surface[o * 4 + 1] = (f.metal ?? 0) * G.metal * 0.65;
      if (f.alpha === undefined) surface[o * 4 + 2] = amount;
      else {
        surface[o * 4 + 2] = f.through === 'net' ? 1 : 0;
        surface[o * 4 + 3] = f.alpha;
      }
      weft[o * 2] = (x + z * 0.8) * across;
      weft[o * 2 + 1] = (y + z * 0.35) * along;
      if (f.through === 'net') uvs.set([u, v], o * 2);
      else if (place) uvs.set([(place[0] + 1 + u * (place[2] - 2)) / SHEET, 1 - (place[1] + 1 + (1 - v) * (place[3] - 2)) / SHEET], o * 2);
      else uvs.set(BLANK, o * 2);
    }
    const from = g.index!;
    for (let i = 0; i < from.count; i++) index[to + i] = from.getX(i) + at;
    at += count;
    to += from.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uvs, 2], ['color', color, 3], ['surface', surface, 4], ['weft', weft, 2]] as Array<[string, Float32Array, number]>) out.setAttribute(name, new THREE.BufferAttribute(data, size));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

const isClear = (f: Finish) => f.alpha !== undefined;

/** One thing held in a gloved hand, as at most two meshes. `variant` names the seedling or what is in the sack. */
export function buildHeld(kind: ToolKind, variant?: string): THREE.Group {
  const pose = HELD[kind];
  const k = new Kit(1);
  pose.make(k, variant);
  const { solid, clear } = dress();
  const root = new THREE.Group();
  for (const [material, see] of [[solid, false], [clear, true]] as Array<[THREE.Material, boolean]>) {
    const parts = k.parts.filter((p) => isClear(p.finish) === see);
    if (!parts.length) continue;
    const mesh = new THREE.Mesh(join(parts), material);
    mesh.name = `held-${kind}${see ? '-clear' : ''}`;
    mesh.frustumCulled = false;
    if (see) mesh.renderOrder = 1001;
    mesh.position.set(...pose.at);
    mesh.rotation.set(...pose.turn);
    mesh.scale.setScalar(pose.scale ?? 1);
    root.add(mesh);
  }
  return root;
}
