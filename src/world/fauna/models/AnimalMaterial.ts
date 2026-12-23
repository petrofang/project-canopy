import * as THREE from 'three/webgpu';
import { attribute, clamp, float, fwidth, max, mix, normalView, normalWorld, positionViewDirection, smoothstep, texture, uv, vec3 } from 'three/tsl';

const SIZE = 256;

function tileNoise(seed: number, cells: [number, number]): (u: number, v: number) => number {
  const [nx, ny] = cells;
  const lattice = new Float32Array(nx * ny);
  let s = seed >>> 0;
  for (let i = 0; i < lattice.length; i++) {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    lattice[i] = ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  }
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * nx;
    const y = (((v % 1) + 1) % 1) * ny;
    const x0 = Math.floor(x) % nx;
    const y0 = Math.floor(y) % ny;
    const x1 = (x0 + 1) % nx;
    const y1 = (y0 + 1) % ny;
    const fx = ease(x - Math.floor(x));
    const fy = ease(y - Math.floor(y));
    const a = lattice[y0 * nx + x0] * (1 - fx) + lattice[y0 * nx + x1] * fx;
    const b = lattice[y1 * nx + x0] * (1 - fx) + lattice[y1 * nx + x1] * fx;
    return a * (1 - fy) + b * fy;
  };
}

/** Tiling plumage and fur detail. R: hair grain, G: cross bars, B: lengthwise streaks, A: round spots. */
function patternTexture(): THREE.DataTexture {
  const fine = tileNoise(11, [14, 96]);
  const finer = tileNoise(29, [28, 128]);
  const wobble = tileNoise(47, [8, 10]);
  const patch = tileNoise(83, [12, 12]);
  const step = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const u = i / SIZE;
      const v = j / SIZE;
      const w = wobble(u, v);
      const o = (j * SIZE + i) * 4;
      data[o] = 255 * (fine(u, v) * 0.6 + finer(u, v) * 0.4);
      data[o + 1] = 255 * step(0.1, 0.5, Math.sin((u * 7 + (w - 0.5) * 0.7) * Math.PI * 2) + (patch(u, v) - 0.5) * 0.9);
      // Dashes and spots sit in staggered rows, jittered so they never read as a grid.
      const row = v * 12;
      const r = Math.floor(row);
      const along = u * 5 + (r % 2) * 0.5 + (wobble(r / 12 + 0.03, 0.4) - 0.5) * 0.9;
      const cu = along - Math.floor(along) - 0.5;
      const cv = row - r - 0.5 + (w - 0.5) * 0.5;
      data[o + 2] = 255 * step(1, 0.55, Math.hypot(cu / 0.42, cv / 0.24));
      const row2 = v * 8;
      const r2 = Math.floor(row2);
      const a2 = u * 7 + (r2 % 2) * 0.5 + (w - 0.5) * 0.5;
      data[o + 3] = 255 * step(1, 0.6, Math.hypot((a2 - Math.floor(a2) - 0.5) / 0.3, (row2 - r2 - 0.5 + (patch(u, v) - 0.5) * 0.3) / 0.33));
    }
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Shared by every animal: vertex-painted colours, crisp markings and mip-mapped fine pattern. */
export interface AnimalMaterials {
  body: THREE.MeshStandardNodeMaterial;
  glass: THREE.MeshStandardNodeMaterial;
  glow: THREE.MeshBasicMaterial;
}

let shared: AnimalMaterials | null = null;

function paintNodes(tex: THREE.DataTexture) {
  const a = attribute('paintA', 'vec4');
  const b = attribute('paintB', 'vec4');
  const pat = attribute('pattern', 'vec4');
  const s = texture(tex, uv());
  const edge = max(fwidth(a.w), float(0.004));
  const marked = mix(a.xyz, b.xyz, smoothstep(edge.negate(), edge, a.w));
  const fine = pat.y.mul(s.g).add(pat.z.mul(s.b)).add(pat.w.mul(s.a));
  const dark = mix(marked, marked.mul(vec3(0.2, 0.17, 0.15)), clamp(fine, 0, 1));
  const lit = mix(dark, vec3(0.72, 0.68, 0.58), clamp(fine.negate(), 0, 1));
  const color = lit.mul(s.r.sub(0.5).mul(pat.x).mul(2).add(1).max(0.1));
  // Filmic tone mapping deepens warm browns towards orange; pull them back to natural pelage tones.
  const grey = color.dot(vec3(0.3, 0.55, 0.15));
  return { color: mix(vec3(grey), color, 0.74), gloss: b.w };
}

export function animalMaterials(): AnimalMaterials {
  if (shared) return shared;
  const tex = patternTexture();
  const body = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const n = paintNodes(tex);
  // Hair and feather tips catch light at grazing angles, which keeps silhouettes soft.
  const rim = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(3);
  const gloss = n.gloss.max(0);
  const sheen = n.gloss.negate().max(0);
  // Fur (negative gloss) scatters light back from its guard hairs, so even black coats keep their form in shade.
  const facing = normalView.dot(positionViewDirection).abs();
  const halo = float(1).sub(facing).pow(1.6).mul(sheen);
  // Guard hairs lying along the back mirror the sky.
  const sky = normalWorld.y.mul(0.5).add(0.5).pow(2).mul(sheen);
  body.colorNode = n.color.mul(rim.mul(float(1).sub(gloss)).mul(0.45).add(1)).add(mix(n.color, vec3(0.17, 0.145, 0.12), 0.6).mul(halo)).add(vec3(0.018, 0.015, 0.012).mul(sky));
  // Dark pelts would sink into flat silhouettes under trees. Raising only the indirect light they return, most
  // along the back, models them in shade, leaves sunlit coats alone and still goes dark at night.
  const dark = smoothstep(0.03, 0.22, n.color.dot(vec3(0.3, 0.55, 0.15))).oneMinus();
  // Sunlit ground lights bellies and the undersides of wings, which is how a soaring hawk shows its pattern.
  const under = smoothstep(-0.1, -0.9, normalWorld.y);
  body.aoNode = sky.mul(2).add(halo.mul(1.1)).add(sheen.mul(0.35)).mul(dark).add(under.mul(1.8)).add(1.35);
  body.roughnessNode = float(0.96).sub(gloss.mul(0.88)).sub(sheen.mul(0.22));

  const glass = new THREE.MeshStandardNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const g = paintNodes(tex);
  glass.colorNode = g.color;
  glass.roughnessNode = float(0.25);
  // In the translucent material the gloss channel carries opacity.
  glass.opacityNode = g.gloss;

  const glow = new THREE.MeshBasicMaterial({ color: 0xc9f25a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  shared = { body, glass, glow };
  return shared;
}
