/** Small things left on the ground: droppings, bitten twigs, cone scales. Merged into one mesh by TrackField. */
import * as THREE from 'three/webgpu';
import { rnd } from '../../nature/noise';
import type { Sign } from '../../nature/TrackPlan';

/** Growing vertex lists for one merged, vertex-coloured mesh. */
export class Bits {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  readonly index: number[] = [];

  clear(): void {
    this.position.length = this.normal.length = this.color.length = this.index.length = 0;
  }
}

const v = new THREE.Vector3();
const m = new THREE.Matrix4();
const local = new THREE.Matrix4();
const base = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const normals = new THREE.Matrix3();
const c = new THREE.Color();

function unit(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return g.index ? g : (() => {
    g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    return g;
  })();
}
/** One pellet, dimpled at one end and pointed at the other, along x. */
const pellet = (() => {
  const g = new THREE.SphereGeometry(0.5, 8, 6).rotateZ(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getX(i) > 0.42) p.setX(i, 0.56);
  g.computeVertexNormals();
  return g;
})();
/** A curved pellet. */
const bean = (() => {
  const g = new THREE.SphereGeometry(0.5, 7, 6).rotateZ(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) ** 2 * 0.9);
  g.computeVertexNormals();
  return g;
})();
const lump = (() => {
  const g = new THREE.SphereGeometry(0.5, 10, 7);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(0.86 + 0.28 * rnd(Math.round(v.x * 9) * 3 + Math.round(v.y * 9) * 17 + Math.round(v.z * 9) * 91));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
})();
/** A stick one long and one through, along x, cut on a slant at both ends. */
const stick = (() => {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 7, 3).rotateZ(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setY(i, p.getY(i) + Math.sin(x * 5) * 0.22);
  }
  return g;
})();
const scale = unit(new THREE.CircleGeometry(0.5, 5).scale(1, 0.8, 1).rotateX(-Math.PI / 2));
const needle = unit(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0).rotateX(-Math.PI / 2));

interface Put {
  x?: number;
  y?: number;
  z?: number;
  size: [number, number, number];
  turn?: [number, number, number];
  color: number;
  /** Random lightening and darkening of the whole piece and of its vertices. */
  vary?: number;
}

/** Everything that makes up one sign, written at its place on the ground. `up` is the slope there. */
export function writeSign(out: Bits, s: Sign, y: number, up: THREE.Vector3): void {
  let k = s.seed;
  const r = () => rnd(k++ * 1.37 + 3);
  const span = (a: number, b: number) => a + (b - a) * r();
  q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, up);
  base.compose(v.set(s.x, y, s.z), q, new THREE.Vector3(s.scale, s.scale, s.scale));
  base.multiply(local.makeRotationY(-s.heading));
  const put = (g: THREE.BufferGeometry, o: Put): void => {
    local.compose(new THREE.Vector3(o.x ?? 0, o.y ?? 0, o.z ?? 0), q.setFromEuler(e.set(...(o.turn ?? [0, 0, 0]))), new THREE.Vector3(...o.size));
    m.multiplyMatrices(base, local);
    normals.getNormalMatrix(m);
    const start = out.position.length / 3;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const whole = 1 + (r() - 0.5) * (o.vary ?? 0.3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      out.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).applyMatrix3(normals).normalize();
      out.normal.push(v.x, v.y, v.z);
      c.set(o.color).multiplyScalar(whole * (0.92 + 0.16 * rnd(i * 3.1 + k)));
      out.color.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < g.index!.count; i++) out.index.push(start + g.index!.getX(i));
  };
  /** Pellets in a heap: the first lie on the ground and the rest on those. */
  const heap = (g: THREE.BufferGeometry, n: number, spread: number, size: [number, number, number], color: number, pile = 1) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28;
      const d = spread * r() ** 0.75;
      put(g, { x: Math.cos(a) * d, z: Math.sin(a) * d, y: size[1] * (0.42 + pile * Math.max(0, 1 - d / spread) * 1.5 * r()), size: [size[0] * span(0.85, 1.12), size[1] * span(0.88, 1.1), size[2] * span(0.88, 1.1)], turn: [r() * 6, r() * 6.28, (r() - 0.5) * 0.7], color });
    }
  };
  switch (s.kind) {
    case 'pellets':
      return heap(pellet, 26, 0.075, [0.015, 0.0095, 0.0095], 0x3b2e20);
    case 'moose_pellets':
      return heap(pellet, 34, 0.15, [0.029, 0.02, 0.02], 0x5b452b);
    case 'hare_pellets':
      return heap(pellet, 11, 0.24, [0.0115, 0.0105, 0.0105], 0x8f7a55, 0);
    case 'porcupine_scat':
      return heap(bean, 42, 0.2, [0.025, 0.0105, 0.0105], 0x6d5334, 0.7);
    case 'scat': {
      const n = 4;
      for (let i = 0; i < n; i++) put(i === n - 1 ? bean : lump, { x: (i - 1.5) * 0.026, z: Math.sin(i * 1.3) * 0.006, y: 0.008, size: [0.036, 0.0185 - (i === n - 1 ? 0.007 : 0), 0.0185 - (i === n - 1 ? 0.007 : 0)], turn: [0, (r() - 0.5) * 0.7, 0], color: 0x3a3129 });
      return put(bean, { x: 0.012, z: 0.026, y: 0.008, size: [0.05, 0.016, 0.016], turn: [0, 0.6, 0], color: 0x40362c });
    }
    case 'bear_scat':
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4;
        const d = 0.02 + 0.007 * i;
        put(lump, { x: Math.cos(a) * d, z: Math.sin(a) * d, y: 0.02 + 0.03 * Math.max(0, 1 - i / 7), size: [0.075, 0.042, 0.05], turn: [0, a, 0.1], color: 0x2a1c18 });
      }
      return heap(lump, 34, 0.095, [0.006, 0.005, 0.005], 0x8a5a3a, 5);
    case 'otter_scat':
      for (let i = 0; i < 9; i++) put(lump, { x: (r() - 0.5) * 0.11, z: (r() - 0.5) * 0.09, y: 0.005, size: [span(0.03, 0.055), 0.016, span(0.025, 0.045)], turn: [0, r() * 6, 0], color: 0x2b2d25 });
      for (let i = 0; i < 46; i++) put(scale, { x: (r() - 0.5) * 0.12, z: (r() - 0.5) * 0.1, y: 0.0135 + r() * 0.003, size: [0.0042, 0.004, 0.0042], turn: [(r() - 0.5) * 0.9, r() * 6, (r() - 0.5) * 0.9], color: 0xb9bcae });
      return;
    case 'owl_pellet':
      put(lump, { y: 0.012, size: [0.052, 0.026, 0.027], color: 0x6b6862 });
      put(lump, { x: 0.017, y: 0.011, z: 0.003, size: [0.032, 0.022, 0.023], color: 0x5f5d58 });
      for (let i = 0; i < 7; i++) put(stick, { x: (r() - 0.5) * 0.045, z: (r() - 0.5) * 0.024, y: 0.021 + r() * 0.004, size: [span(0.008, 0.016), 0.0013, 0.0013], turn: [0, r() * 6, (r() - 0.5) * 0.8], color: 0xd9d1bd });
      return;
    case 'nip_twigs': {
      // A hemlock spray, flat, with its paler undersides here and there and the bitten end white.
      const bough = (x: number, z: number, a: number, length: number) => {
        put(stick, { x: x + (Math.cos(a) * length) / 2, z: z - (Math.sin(a) * length) / 2, y: 0.008, size: [length, 0.0028, 0.0028], turn: [0, a, 0], color: 0x6d5038 });
        for (let d = 0.012; d < length; d += 0.0042) {
          for (const side of [-1, 1]) put(needle, { x: x + Math.cos(a) * d, z: z - Math.sin(a) * d, y: 0.009, size: [0.0135 * (1.1 - (d / length) * 0.5), 1, 0.0021], turn: [0, a + side * span(1.05, 1.35), span(-0.05, 0.12)], color: r() < 0.12 ? 0x8fa08a : 0x35512c });
        }
      };
      const L = span(0.13, 0.2);
      bough(-L / 2, 0, 0, L);
      for (let i = 0; i < 4; i++) bough(-L / 2 + L * (0.18 + i * 0.17), 0, (i % 2 ? 1 : -1) * span(0.6, 0.85), L * span(0.32, 0.5));
      return put(stick, { x: -L / 2 - 0.0015, y: 0.008, size: [0.004, 0.0042, 0.0034], turn: [0, 0, 0.75], color: 0xe2d2a6 });
    }
    case 'browse_torn':
    case 'browse_cut': {
      const torn = s.kind === 'browse_torn';
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + r();
        const h = torn ? span(0.55, 1.05) : span(0.18, 0.42);
        const lean = span(0.08, 0.34);
        const x = Math.cos(a) * 0.05;
        const z = Math.sin(a) * 0.05;
        // Written along x, then stood up and leaned outward.
        const stem = (len: number, from: number, thick: number, tilt: number, turn: number, color: number) => {
          const rise = Math.PI / 2 - tilt;
          const cx = x + Math.cos(turn) * Math.sin(tilt) * (from + len / 2);
          const cz = z - Math.sin(turn) * Math.sin(tilt) * (from + len / 2);
          put(stick, { x: cx, y: Math.cos(tilt) * (from + len / 2), z: cz, size: [len, thick, thick], turn: [0, turn, rise], color, vary: 0.15 });
        };
        stem(h, 0, torn ? 0.0062 : 0.0048, lean, a, 0x66513f);
        // Side twigs still whole, with a bud at each tip.
        for (let b = 0; b < 3; b++) {
          const up = h * span(0.3, 0.85);
          const way = a + span(-1.6, 1.6);
          const reach = h * span(0.12, 0.24);
          const at = { x: x + Math.cos(a) * Math.sin(lean) * up, y: Math.cos(lean) * up, z: z - Math.sin(a) * Math.sin(lean) * up };
          put(stick, { x: at.x + Math.cos(way) * reach * 0.4, y: at.y + reach * 0.4, z: at.z - Math.sin(way) * reach * 0.4, size: [reach * 1.13, 0.0024, 0.0024], turn: [0, way, 0.785], color: 0x735a44 });
          put(lump, { x: at.x + Math.cos(way) * reach * 0.8, y: at.y + reach * 0.8, z: at.z - Math.sin(way) * reach * 0.8, size: [0.009, 0.0048, 0.0048], turn: [0, way, 0.785], color: 0x8a4f34 });
        }
        if (torn) {
          // A ragged tuft of pale fibre, and a strip of bark hanging.
          for (let f = 0; f < 5; f++) stem(span(0.008, 0.02), h - 0.003, 0.0016, lean + (r() - 0.5) * 0.5, a + (r() - 0.5) * 0.9, 0xd8c493);
        } else {
          const top = { x: x + Math.cos(a) * Math.sin(lean) * h, y: Math.cos(lean) * h, z: z - Math.sin(a) * Math.sin(lean) * h };
          put(scale, { ...top, size: [0.0105, 1, 0.0066], turn: [0, a, 0.75], color: 0xe6d8ac, vary: 0.05 });
        }
      }
      return;
    }
    case 'cones': {
      for (let i = 0; i < 620; i++) {
        const a = r() * 6.28;
        const d = r() ** 0.62 * 0.7;
        put(scale, { x: Math.cos(a) * d, z: Math.sin(a) * d * 0.85, y: 0.006 + r() * 0.004, size: [0.0145, 1, 0.016], turn: [(r() - 0.5) * 1.1, r() * 6, (r() - 0.5) * 1.1], color: r() < 0.3 ? 0x9a7a58 : r() < 0.5 ? 0x6f5540 : 0x54402f });
      }
      for (let i = 0; i < 16; i++) {
        const a = r() * 6.28;
        const d = r() * 0.5;
        put(stick, { x: Math.cos(a) * d, z: Math.sin(a) * d * 0.85, y: 0.007, size: [0.034, 0.0058, 0.0058], turn: [0, r() * 6, 0.1], color: 0x9b7148 });
      }
      return;
    }
    case 'chewed_sticks':
      for (let i = 0; i < 6; i++) put(stick, { x: (r() - 0.5) * 0.3, z: (r() - 0.5) * 0.34, y: 0.012 + i * 0.004, size: [span(0.24, 0.62), span(0.014, 0.03), span(0.014, 0.03)], turn: [0, span(-0.6, 0.6) + (i % 3 ? 0 : 1), span(-0.04, 0.04)], color: 0xcdb98c, vary: 0.2 });
      return;
    case 'mark':
  }
}

/** Size (m) by which a sign can be aimed at. */
export const SIGN_RADIUS: Record<Sign['kind'], number> = {
  pellets: 0.09, moose_pellets: 0.17, hare_pellets: 0.2, porcupine_scat: 0.2, scat: 0.08, bear_scat: 0.12, otter_scat: 0.09, owl_pellet: 0.05, nip_twigs: 0.12, browse_torn: 0.3, browse_cut: 0.16,
  cones: 0.4, chewed_sticks: 0.25, mark: 0.35,
};
/** Height (m) of what is worth looking at. */
export const SIGN_HEIGHT: Partial<Record<Sign['kind'], number>> = { browse_torn: 0.8, browse_cut: 0.3 };
