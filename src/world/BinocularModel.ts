/**
 * The field glasses themselves: an old pair of 8x42s of the porro-prism pattern, modelled at true size in millimetres.
 * The line of sight is -z, +y is up, and the origin lies between the two eyecups, so the maker's end is far away and
 * the player looks at the eyepieces. One mesh for the glasses, strap and gloves; one for the glass in the eyepieces.
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, dot, float, max, mix, normalView, positionView, positionViewDirection, smoothstep, texture, uniform, uv, vec3, vec4, cameraProjectionMatrix } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rnd } from '../nature/noise';
import { Mould, drawHide, engrave, grain, type Look, type V2, type V3 } from './CompassModel';

/** Half the distance between the eyes, and between the two front lenses. */
const EYE_X = 32;
const FRONT_X = 60;

const LEATHERETTE = 1;
const PLATE = 2;

const ATLAS_W = 2048;
const ATLAS_H = 1024;
/** Pebbled covering in the lower left quarter; the engraved prism plates above it. The right half is laid out as the compass's is. */
const coverUv = (a: number, b: number): V2 => [0.005 + (((a * 0.0032) % 0.48) + 0.48) % 0.48, 0.01 + (((b * 0.0064) % 0.46) + 0.46) % 0.46];
const PLATE_W = 48;
const PLATE_H = 50;
const plateUv = (side: number, x: number, y: number): V2 => [(side < 0 ? 0.005 : 0.255) + ((x / PLATE_W) * 0.98 + 0.01) * 0.245, 0.51 + ((y / PLATE_H) * 0.98 + 0.01) * 0.48];

const FACE = '"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", Arial, sans-serif';

function atlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = ATLAS_W;
  c.height = ATLAS_H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#dcdcd6';
  g.fillRect(0, 0, ATLAS_W, ATLAS_H);
  // Pebbled vulcanite, rubbed smooth in patches where hands have been.
  g.save();
  g.beginPath();
  g.rect(0, ATLAS_H / 2, ATLAS_W / 2, ATLAS_H / 2);
  g.clip();
  g.fillStyle = '#8f8f8a';
  g.fillRect(0, ATLAS_H / 2, ATLAS_W / 2, ATLAS_H / 2);
  for (let i = 0; i < 15000; i++) {
    const x = rnd(i * 1.31) * ATLAS_W * 0.5;
    const y = ATLAS_H / 2 + rnd(i * 2.17 + 4) * ATLAS_H * 0.5;
    const r = 2 + rnd(i * 3.7) * 2.6;
    g.fillStyle = 'rgba(20,20,18,0.55)';
    g.beginPath();
    g.arc(x + 0.8, y + 1, r, 0, 6.3);
    g.fill();
    g.fillStyle = `rgba(${200 + rnd(i) * 40},${200 + rnd(i) * 38},${190 + rnd(i) * 34},0.8)`;
    g.beginPath();
    g.arc(x, y, r * 0.72, 0, 6.3);
    g.fill();
  }
  for (let i = 0; i < 12; i++) {
    const x = rnd(i * 9.1) * ATLAS_W * 0.5;
    const y = ATLAS_H * (0.5 + rnd(i * 5.3) * 0.5);
    const r = 60 + rnd(i) * 90;
    const rub = g.createRadialGradient(x, y, 0, x, y, r);
    rub.addColorStop(0, 'rgba(190,186,172,0.5)');
    rub.addColorStop(1, 'rgba(190,186,172,0)');
    g.fillStyle = rub;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();

  // The two prism plates, black enamel worn to brass along their edges.
  const px = (ATLAS_W * 0.245) / PLATE_W;
  for (const side of [-1, 1]) {
    const x0 = ATLAS_W * (side < 0 ? 0.005 : 0.255);
    const y0 = ATLAS_H * 0.01;
    const [w, h] = [ATLAS_W * 0.245, ATLAS_H * 0.48];
    g.fillStyle = '#2b2c28';
    g.fillRect(x0 - 5, y0 - 5, w + 10, h + 10);
    grain(g, x0, y0, w, h, 0.1, 7 + side);
    for (let i = 0; i < 46; i++) {
      const a = rnd(i * 3.3 + side);
      const horizontal = i % 2 === 0;
      const at = i % 4 < 2 ? 0 : 1;
      const [x, y] = horizontal ? [x0 + a * w, y0 + at * h] : [x0 + at * w, y0 + a * h];
      const r = 3 + rnd(i * 7.7 + side) ** 3 * 22;
      g.fillStyle = `rgba(${150 + rnd(i) * 30},${116 + rnd(i) * 22},62,${0.4 + rnd(i * 2.9) * 0.5})`;
      g.beginPath();
      g.ellipse(x, y, horizontal ? r * 2.2 : r * 0.55, horizontal ? r * 0.55 : r * 2.2, 0, 0, 6.3);
      g.fill();
    }
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(214,206,186,${0.05 + rnd(i * 4.1 + side) * 0.2})`;
      g.lineWidth = 0.6 + rnd(i);
      const [x, y] = [x0 + rnd(i * 2.3 + side) * w, y0 + rnd(i * 6.7 + side) * h];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd(i * 5.1) - 0.5) * 90, y + (rnd(i * 8.9) - 0.5) * 60);
      g.stroke();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const line = (s: string, y: number, size: number) => {
      g.font = `600 ${size * px}px ${FACE}`;
      engrave(g, 1.1, 'rgba(232,226,206,0.9)', () => g.fillText(s, x0 + w * (side < 0 ? 0.25 : 0.75), y0 + y * h));
    };
    if (side < 0) {
      line('8 × 42', 0.36, 6.6);
      line('FIELD 7.5°', 0.53, 3.7);
    } else {
      line('394 FT', 0.34, 4.8);
      line('AT 1000 YDS', 0.48, 3.5);
      // Scratched in by hand with a needle.
      g.save();
      g.translate(x0 + w * 0.72, y0 + h * 0.66);
      g.rotate(-0.12);
      g.font = `400 ${5 * px}px "Field Pencil", "Bradley Hand", cursive`;
      g.fillStyle = 'rgba(214,190,132,0.75)';
      g.fillText('M.T.', 0, 0);
      g.restore();
    }
  }
  // The worn patch and the glove leather, where the compass's mould expects them.
  grain(g, ATLAS_W * 0.76, ATLAS_H * 0.5, ATLAS_W * 0.24, ATLAS_H * 0.5, 0.2, 31);
  drawHide(g, ATLAS_W * 0.5, 0, ATLAS_W * 0.5, ATLAS_H * 0.5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const ENAMEL: Look = { color: 0x2c2d29, roughness: 0.42, metalness: 0.15 };
const WORN: Look = { color: 0x6b6250, roughness: 0.42, metalness: 0.5 };
const BRASS: Look = { color: 0xa07c42, roughness: 0.36, metalness: 0.9 };
const RUBBER: Look = { color: 0x1c1c1a, roughness: 0.88 };
const COVER: Look = { color: 0x4a4a44, roughness: 0.78, kind: LEATHERETTE };
const LEATHER: Look = { color: 0x8f7350, roughness: 0.8 };
const STRAP: Look = { color: 0x5a3d26, roughness: 0.85 };

/** A turned part: radii and distances along the line of sight, from the eye end forward. */
function turned(profile: ReadonlyArray<readonly [radius: number, z: number, look: Look]>, x: number, segments = 40): THREE.BufferGeometry {
  const m = new Mould();
  for (let i = 1; i < profile.length; i++) {
    const [r0, z0] = profile[i - 1];
    const [r1, z1, look] = profile[i];
    const around = look.kind === LEATHERETTE;
    // Mould turns its bands from low z to high.
    m.band([r1, z1], [r0, z0], segments, look, around ? { uv: (px, py) => coverUv(Math.atan2(py, px) * r0, z0 + r0 * 0.4) } : {});
  }
  return m.build().translate(x, 0, 0);
}

/** Leatherette wound round a barrel, with an even grain; bands above would stretch theirs. */
function sleeve(x: number, r0: number, z0: number, r1: number, z1: number): THREE.BufferGeometry {
  const m = new Mould();
  const n = 40;
  const rows = 4;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n; i++) {
      const p = (a: number, t: number): V3 => {
        const r = r0 + (r1 - r0) * t;
        return [x + Math.cos(a) * r, Math.sin(a) * r, z0 + (z1 - z0) * t];
      };
      const [a0, a1] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      const [t0, t1] = [j / rows, (j + 1) / rows];
      const n0: V3 = [Math.cos(a0), Math.sin(a0), 0];
      const n1: V3 = [Math.cos(a1), Math.sin(a1), 0];
      const u = (a: number, t: number): V2 => [0.01 + ((a / 6.2832) * 0.47), 0.02 + t * 0.44];
      m.quad(p(a0, t1), p(a1, t1), p(a1, t0), p(a0, t0), COVER, [n0, n1, n1, n0], [u(a0, t1), u(a1, t1), u(a1, t0), u(a0, t0)]);
    }
  }
  return m.build();
}

/** The body that holds the prisms: an egg-shaped block stepping out from the eyepiece to the wide front barrel. */
function housing(side: number): THREE.BufferGeometry {
  const outline: V2[] = [];
  const n = 36;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // Rounder and larger at the outer end, over the front lens.
    const out = Math.cos(a) * side > 0;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const px = 46 * side + Math.sign(c) * Math.abs(c) ** 0.8 * (out ? 41 : 34);
    outline.push([px, Math.sign(s) * Math.abs(s) ** 0.82 * (24.5 + (c * side + 1) * 2.2)]);
  }
  const m = new Mould();
  const x0 = Math.min(...outline.map((p) => p[0]));
  const y0 = Math.min(...outline.map((p) => p[1]));
  const map = (x: number, y: number): V2 => plateUv(side, ((x - x0) / 75) * PLATE_W, ((y - y0) / 57) * PLATE_H);
  const plate: Look = { color: 0xffffff, roughness: 0.45, metalness: 0.2, kind: PLATE };
  m.slab(outline, -76, -44, 2.2, plate, map, undefined, WORN);
  // Leatherette round the sides of the block.
  for (let i = 0; i < n; i++) {
    const [a, b] = [outline[i], outline[(i + 1) % n]];
    const grow = 1.012;
    const g = (p: V2, z: number): V3 => [46 * side + (p[0] - 46 * side) * grow, p[1] * grow, z];
    const norm = (p: V2): V3 => {
      const l = Math.hypot(p[0] - 46 * side, p[1]) || 1;
      return [(p[0] - 46 * side) / l, p[1] / l, 0];
    };
    const u = (k: number) => 0.01 + (k / n) * 0.47;
    m.quad(g(a, -73), g(b, -73), g(b, -49), g(a, -49), COVER, [norm(a), norm(b), norm(b), norm(a)], [[u(i), 0.02], [u(i + 1), 0.02], [u(i + 1), 0.22], [u(i), 0.22]]);
  }
  // Front face of the block.
  const back = outline.map(([x, y]): V2 => [-x, y]);
  m.slab(back, 74, 77, 1.5, ENAMEL, (x, y) => [0.8 + ((x + 90) % 30) * 0.004, 0.1 + (y + 40) * 0.002], ([x, y, z]) => [-x, y, -z]);
  // Screws holding the plate down.
  for (const [dx, dy] of [[-22, 17], [24, 18], [-22, -17], [24, -18]]) {
    const [cx, cy] = [46 * side + dx * side, dy];
    m.disc(1.9, -43.7, 10, BRASS, null, cx, cy);
    m.strip([cx - 1.5, cy - 0.4], [cx + 1.5, cy + 0.4], 0.45, -43.6, { color: 0x17130d, roughness: 0.9 });
  }
  return m.build();
}

const eyepiece = (side: number): THREE.BufferGeometry => turned([
  [10.6, -7.5, RUBBER], [11.5, -4, RUBBER], [15.2, -0.8, RUBBER], [17, 0, RUBBER], [18.2, -1, RUBBER], [18, -7, RUBBER], [17, -11, RUBBER],
  [17.4, -11.6, WORN], [17.4, -14, WORN], [16, -14.6, BRASS], [15.6, -16, BRASS], [16.2, -17, ENAMEL], [16.2, -33, ENAMEL], [17.4, -34, WORN], [17.4, -37, WORN], [20, -38.5, ENAMEL], [21, -45, ENAMEL],
], side * EYE_X, 44);

const barrel = (side: number): THREE.BufferGeometry[] => [
  turned([[27.4, -75, ENAMEL], [27.4, -79, WORN], [25, -81, ENAMEL], [25, -84, ENAMEL]], side * FRONT_X),
  sleeve(side * FRONT_X, 25.2, -83, 27.6, -132),
  turned([[27.4, -131, ENAMEL], [28.4, -133, WORN], [28.4, -149, ENAMEL], [27.8, -151, BRASS], [25.4, -151.4, WORN], [23.5, -148, ENAMEL], [22, -128, RUBBER], [2, -127, { color: 0x20283a, roughness: 0.1, metalness: 0.3 }]], side * FRONT_X),
];

/** The hinge, its arms and the wheel that slides the eyepieces in and out. */
function bridge(): THREE.BufferGeometry[] {
  const knurled = new Mould();
  const wheel: Look = { color: 0x34352f, roughness: 0.5, metalness: 0.3 };
  knurled.band([13, -61], [13, -48], 60, wheel, { knurl: 0.8 });
  knurled.band([13, -48], [11.6, -46.8], 60, WORN);
  knurled.disc(11.6, -46.8, 40, { ...ENAMEL, roughness: 0.35 });
  const arms = new Mould();
  for (const side of [-1, 1]) {
    // Slim arms to the eyepieces, which rock a little in every old pair.
    const outline: V2[] = side > 0 ? [[3, -4], [22, -5.5], [22, 5.5], [3, 4]] : [[-22, -5.5], [-3, -4], [-3, 4], [-22, 5.5]];
    arms.slab(outline, -32, -26, 1, ENAMEL, (x, y) => [0.8 + (x + 30) * 0.002, 0.2 + y * 0.004], undefined, WORN);
    const strong: V2[] = side > 0 ? [[2, -8], [24, -12], [24, 12], [2, 8]] : [[-24, -12], [-2, -8], [-2, 8], [-24, 12]];
    arms.slab(strong, -90, -64, 1.6, ENAMEL, (x, y) => [0.8 + (x + 30) * 0.002, 0.2 + y * 0.004], undefined, WORN);
  }
  return [
    knurled.build(),
    arms.build(),
    turned([[0.5, -19.5, BRASS], [4.4, -20, BRASS], [5.2, -21, WORN], [5.2, -47, ENAMEL]], 0, 20),
    turned([[8, -60, ENAMEL], [8.6, -62, WORN], [8.6, -112, ENAMEL], [7, -114, WORN], [0.5, -114.4, WORN]], 0, 24),
  ];
}

/** Leather neck strap: hangs from a lug beside each eyepiece and falls away toward the chest. */
function strap(): THREE.BufferGeometry {
  const m = new Mould();
  for (const s of [-1, 1]) {
    m.limb([[86 * s, 6, -52], [91 * s, 0, -48], [90 * s, -26, -30], [84 * s, -70, 4], [70 * s, -130, 60]], () => [5.2, 1.3], 14, 6, () => STRAP, false, true);
    m.barrel(83 * s - 2, 83 * s + 2, 6, -52, 3, 8, BRASS);
  }
  return m.build();
}

/** Gloved hands round the barrels from outside, thumbs beneath, forefingers up near the wheel. */
function hands(): THREE.BufferGeometry {
  const m = new Mould();
  const round = (t: number) => Math.sqrt(1 - 0.8 * Math.max(0, (t - 0.76) / 0.24) ** 2);
  const leather = () => LEATHER;
  for (const s of [-1, 1]) {
    // Palm, heel and cuff, falling away to the elbow.
    m.limb([[94 * s, -2, -100], [101 * s, -20, -84], [104 * s, -46, -60], [108 * s, -84, -22], [116 * s, -140, 40]], (t) => [15 + 12 * t, 24 - 3 * t + 6 * Math.max(0, t - 0.6)], 9, 12, leather, false, true);
    // Fingers lie across the top of the barrel, reaching in toward the hinge.
    for (const [z, inward, up] of [[-72, 16, 37], [-94, 26, 36], [-115, 29, 35], [-135, 37, 33]]) {
      m.limb([[97 * s, -4, z + 4], [94 * s, 18, z + 2], [80 * s, up - 3, z], [60 * s, up + 1, z], [(inward + 8) * s, up - 6, z + 1], [inward * s, up - 14, z + 2]], (t) => [(10 - 1.6 * t) * round(t), (9.4 - 2.2 * t) * round(t)], 18, 14, leather, true, true);
    }
    // Thumb along the underside.
    m.limb([[96 * s, -20, -86], [84 * s, -33, -82], [66 * s, -37, -84], [48 * s, -34, -90]], (t) => [(12 - 2.4 * t) * round(t), (11 - 2.6 * t) * round(t)], 9, 9, leather, true, true);
  }
  return m.build();
}

export const createBinocularUniforms = () => ({
  /** What the far end is pointed at, as the small bright disc that floats behind each eyepiece. */
  scene: uniform(new THREE.Vector3(0.4, 0.45, 0.4)),
  haze: uniform(new THREE.Vector3(0.4, 0.42, 0.42)),
});
export type BinocularUniforms = ReturnType<typeof createBinocularUniforms>;

/** Held nearer than the camera's own near plane allows, so depth is worked out afresh in a thin slice in front of the world. */
const NEAR = 0.006;
const heldClip = Fn((builder: { renderer: THREE.WebGPURenderer }) => {
  const p = cameraProjectionMatrix.mul(positionView).toVar();
  const d = p.w;
  const z = d.sub(NEAR).div(1 - NEAR).mul(0.05);
  const webgpu = builder.renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
  return vec4(p.xy, webgpu ? z : z.mul(2).sub(p.w), p.w);
}) as unknown as () => THREE.Node<'vec4'>;

export function buildBinoculars(u: BinocularUniforms): THREE.Group {
  const solid = new THREE.MeshStandardNodeMaterial();
  solid.fog = false;
  const surface = attribute<'vec4'>('surface', 'vec4');
  const print = texture(atlas(), uv()).rgb;
  solid.vertexNode = heldClip();
  solid.colorNode = attribute<'vec3'>('color', 'vec3').mul(print);
  solid.roughnessNode = surface.x;
  solid.metalnessNode = surface.y;
  const facing = max(dot(normalView, positionViewDirection), 0);
  // Dark enamel would sink to a hole in the shade; its edges catch the sky.
  solid.emissiveNode = u.haze.mul(float(1).sub(facing).pow(3)).mul(0.09).mul(print.r.add(0.4));

  const parts = [
    ...[-1, 1].flatMap((s) => [eyepiece(s), housing(s), ...barrel(s)]),
    ...bridge(),
    strap(),
    hands(),
  ];
  const body = new THREE.Mesh(mergeGeometries(parts), solid);
  body.name = 'binoculars-body';
  body.receiveShadow = true;

  // Eyepiece glass: coated blue, with the exit pupil shining a little way behind it.
  const lens = new THREE.MeshBasicNodeMaterial();
  lens.fog = false;
  lens.vertexNode = heldClip();
  lens.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2).toVar();
    // The disc seems to hang behind the lens, so it slides across as the eye moves.
    const slide = positionViewDirection.xy.mul(-0.9);
    const pupil = smoothstep(0.31, 0.27, p.sub(slide).length());
    const r = p.length();
    const coat = vec3(0.22, 0.3, 0.62).mul(u.haze).mul(smoothstep(0.2, 1, r).mul(0.16).add(0.025));
    const glint = smoothstep(0.2, 0.04, p.sub(vec3(-0.42, 0.5, 0).xy).length()).mul(0.35);
    return mix(coat.add(u.haze.mul(glint)), u.scene, pupil);
  })();
  const glass = new THREE.Mesh(mergeGeometries([-1, 1].map((s) => new THREE.CircleGeometry(10.7, 32).translate(s * EYE_X, 0, -7))), lens);
  glass.name = 'binoculars-glass';

  const root = new THREE.Group();
  root.name = 'binoculars';
  root.add(body, glass);
  for (const m of [body, glass]) m.frustumCulled = false;
  root.scale.setScalar(0.001);
  return root;
}
