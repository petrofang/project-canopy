/** River stones, and sacks of what is spread on the ground, for the planting kit. */
import * as THREE from 'three/webgpu';
import { fbm3 } from './Grain';
import { Needles, blade, seeded } from './Growing';
import { arc, F, type Finish, type Kit, type V2, type V3 } from './Kit';

/** A stone rolled round in a brook. */
export function cobble(k: Kit, r: number, squash: V3, finish: Finish, seed: number, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], close = 1): void {
  const across = k.seg(28 * close);
  const g = new THREE.SphereGeometry(1, across, k.seg(20 * close));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // Rounded, but remembering the flat faces it broke along.
    const box = 1 / Math.max(1e-6, (Math.abs(x) ** 2.7 + Math.abs(y) ** 2.7 + Math.abs(z) ** 2.7) ** (1 / 2.7));
    const q = r * (0.55 + 0.45 * box) * (0.86 + 0.28 * fbm3(x * 1.3 + seed, y * 1.3, z * 1.3));
    p.setXYZ(i, x * q * squash[0], y * q * squash[1], z * q * squash[2]);
  }
  g.computeVertexNormals();
  // Both edges of the seam share their normals, so no line shows.
  const n = g.attributes.normal;
  for (let j = 0; j < n.count; j += across + 1) {
    const e = j + across;
    const v = new THREE.Vector3(n.getX(j) + n.getX(e), n.getY(j) + n.getY(e), n.getZ(j) + n.getZ(e)).normalize();
    n.setXYZ(j, v.x, v.y, v.z);
    n.setXYZ(e, v.x, v.y, v.z);
  }
  k.add(g, finish, at, turn);
}

export const STONES = {
  quartzVeined: { color: 0x5c6468, rough: 0.3, grain: 'vein' },
  granite: { color: 0xb7b0a6, rough: 0.42, grain: 'granite' },
  slate: { color: 0x59615f, rough: 0.28, grain: 'stone' },
  sandstone: { color: 0xa87657, rough: 0.5, grain: 'stone' },
} satisfies Record<string, Finish>;

export function cobbles(k: Kit): void {
  cobble(k, 0.072, [1.28, 0.78, 1], STONES.quartzVeined, 2, [-0.028, 0.05, 0.012], [0.12, 0.35, 0.06]);
  cobble(k, 0.058, [1.15, 0.78, 1], STONES.granite, 7, [0.082, 0.04, 0.006], [0, 0.8, -0.1]);
  cobble(k, 0.05, [1.2, 0.7, 0.95], STONES.sandstone, 11, [0.022, 0.031, 0.088], [0.1, 0.2, 0]);
  cobble(k, 0.05, [1.25, 0.8, 0.95], STONES.slate, 17, [0.034, 0.112, -0.012], [0.1, 0.5, -0.24]);
  cobble(k, 0.026, [1.1, 0.75, 1], { ...STONES.granite, color: 0xd9d2c4 }, 23, [-0.055, 0.017, 0.092], [0, 0.4, 0]);
}

/** Height of the sack's mouth. */
const H = 0.118;

/** An open burlap sack, its mouth rolled down round what it holds, with some of it spilt in front if it stands on the ground. */
export function sack(k: Kit, what: string, standing = true): void {
  const radius = (v: number, a: number) => {
    const fold = 1 + 0.035 * Math.sin(a * 5 + 1) * (0.3 + v) + 0.02 * Math.sin(a * 9 + v * 7);
    return (0.074 + 0.022 * Math.sin(Math.PI * Math.min(1, 0.16 + v * 0.7)) - 0.001 * v ** 3) * fold * (v < 0.1 ? 0.86 + 1.4 * v : 1);
  };
  k.sheet(44, 18, (u, v) => {
    const a = u * Math.PI * 2;
    const q = radius(v, a);
    return [Math.sin(a) * q, H * v, Math.cos(a) * q * 0.9];
  }, F.burlap, { metres: [0.52, 0.13] });
  // The rolled mouth.
  k.sheet(44, 9, (u, v) => {
    const a = u * Math.PI * 2;
    const q = radius(1, a);
    const b = Math.PI * 1.75 * v - 0.6;
    const t = 0.0115 * (1 + 0.16 * Math.sin(a * 7 + 2));
    return [Math.sin(a) * (q + Math.cos(b) * t - 0.002), H + 0.002 + Math.sin(b) * t + 0.003 * Math.sin(a * 3), Math.cos(a) * (q * 0.9 + Math.cos(b) * t - 0.002)];
  }, { ...F.burlap, color: 0xcaa671 }, { metres: [0.52, 0.045] });

  const r = seeded(what.length * 7 + 1);
  const spot = (): [V3, number] => {
    const q = Math.sqrt(r()) * 0.97;
    const a = r() * Math.PI * 2;
    return [[Math.sin(a) * q * 0.077, heap(q), Math.cos(a) * q * 0.069], q];
  };
  /** A place on the ground in front. */
  const spilt = (near: number, far: number): V3 => {
    const a = -1 + 1.8 * r();
    const q = near + (far - near) * r();
    return [Math.sin(a) * q, 0.003, Math.cos(a) * q];
  };
  (CONTENTS[what] ?? CONTENTS.leaf_compost)(k, r, spot, standing ? spilt : null, Math.min(1, 0.22 + 0.4 * k.fine));
}

const heap = (q: number): number => H - 0.008 + 0.04 * Math.sqrt(Math.max(0, 1 - q * q));

const mound = (k: Kit, finish: Finish) =>
  k.sheet(28, 10, (u, v) => {
    const a = u * Math.PI * 2;
    const [x, z] = [Math.sin(a) * v * 0.08, Math.cos(a) * v * 0.072];
    return [x, heap(v) - 0.003 + 0.006 * (fbm3(x * 90, 2, z * 90) - 0.5), z];
  }, finish);

type Filling = (k: Kit, r: () => number, spot: () => [V3, number], spilt: ((near: number, far: number) => V3) | null, few: number) => void;

const CONTENTS: Record<string, Filling> = {
  crushed_limestone(k, r, spot, spilt, few) {
    mound(k, { color: 0xcfcbbf, rough: 1, grain: 'plaster' });
    const chip = (p: V3, s: number) => {
      const g = new THREE.IcosahedronGeometry(s, 0);
      const q = g.attributes.position;
      const push = Array.from({ length: 12 }, () => 0.62 + 0.62 * r());
      // Corners shared by several faces must move together.
      const corners = new Map<string, number>();
      for (let i = 0; i < q.count; i++) {
        const key = [q.getX(i), q.getY(i), q.getZ(i)].map((v) => Math.round((v / s) * 100)).join();
        if (!corners.has(key)) corners.set(key, push[corners.size % 12]);
        const m = corners.get(key)!;
        q.setXYZ(i, q.getX(i) * m, q.getY(i) * m * 0.8, q.getZ(i) * m);
      }
      g.computeVertexNormals();
      const shade = r();
      k.add(g, { color: shade > 0.7 ? 0xf2efe6 : shade > 0.3 ? 0xd9d6cc : 0xb6b6b2, rough: 0.85, grain: 'stone' }, p, [r() * 6, r() * 6, r() * 6]);
    };
    for (let i = 0; i < 210 * few; i++) chip(spot()[0], 0.0058 + 0.0062 * r() ** 2);
    if (spilt) for (let i = 0; i < 17; i++) chip(spilt(0.105, 0.15), 0.005 + 0.006 * r());
  },
  pine_needles(k, r, spot, spilt, few) {
    mound(k, { color: 0x5e3a20, rough: 1, grain: 'soil' });
    const rust = new Needles();
    const straw = new Needles();
    const bundle = (needles: Needles, p: V3, turn: number, tilt: number, shade: number) => {
      const d = new THREE.Vector3(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt));
      // White pine: five to a bundle.
      for (let i = 0; i < 5; i++) {
        const q = d.clone().add(new THREE.Vector3((r() - 0.5) * 0.22, (r() - 0.5) * 0.16, (r() - 0.5) * 0.22)).normalize();
        needles.add(new THREE.Vector3(...p), q, new THREE.Vector3(0, 1, 0.3), 0.05 + 0.02 * r(), 0.0017, shade * (0.85 + 0.3 * r()), 0.5);
      }
    };
    for (let i = 0; i < 230 * few; i++) {
      const [p, q] = spot();
      const inward = Math.atan2(-p[0], -p[2]) + (r() - 0.5) * 2.2;
      bundle(i % 3 ? rust : straw, [p[0] * 1.03, p[1] + 0.002 + 0.004 * r(), p[2] * 1.03], q > 0.55 ? inward : r() * 6.3, 0.1 + 0.3 * r(), 0.8 + 0.4 * r());
    }
    // A few hang over the edge, and some lie on the ground.
    for (let i = 0; i < 8; i++) {
      const a = -1.3 + 2.6 * r();
      bundle(i % 2 ? rust : straw, [Math.sin(a) * 0.074, H + 0.014, Math.cos(a) * 0.066], a + (r() - 0.5) * 2, -0.1 - 0.35 * r(), 1);
    }
    if (spilt) for (let i = 0; i < 30; i++) {
      const p = spilt(0.09, 0.125);
      bundle(i % 3 ? rust : straw, [p[0], 0.002 + 0.004 * r(), p[2]], 1.57 + (r() - 0.5) * 2.4 + (i % 2) * Math.PI, 0.02, 0.8 + 0.3 * r());
    }
    rust.into(k, { color: 0xb86f35, rough: 0.5 });
    straw.into(k, { color: 0xd8a45a, rough: 0.5 });
    k.group([0.012, 0.167, 0.03], [0.9, 0.3, 1.15], () => pineCone(k));
  },
  leaf_compost(k, r, spot, spilt, few) {
    mound(k, F.soil);
    const crumb: Finish = { color: 0x4a3323, rough: 1, grain: 'soil' };
    for (let i = 0; i < 120 * few; i++) k.ball(0.0042 + 0.0056 * r(), r() > 0.4 ? crumb : { ...crumb, color: 0x2f2018 }, spot()[0], [1, 0.75, 1], [r() * 3, r() * 3, 0], 7);
    if (spilt) for (let i = 0; i < 13; i++) k.ball(0.004 + 0.005 * r(), crumb, spilt(0.1, 0.135), [1, 0.75, 1], undefined, 7);
    // Last year's leaves, part way to being soil.
    const dead = (color: number, name: string): Finish => ({ color, rough: 0.8, grain: 'leaf', through: 'thin', veins: name });
    blade(k, 'maple', dead(0xb9762f, 'maple'), [-0.045, 0.156, 0.01], [0.75, 0.05, 0.5], [0.1, 1, 0.55], { size: 0.072, curl: 0.7, fold: 0.22, ripple: 0.05 });
    blade(k, 'beech', dead(0xc79a5a, 'beech'), [0.02, 0.153, -0.03], [0.9, 0.05, 0.5], [0, 1, 0.5], { size: 0.056, curl: 0.9, fold: 0.35, ripple: 0.04 });
    blade(k, 'redOak', dead(0x9a5a30, 'redOak'), [-0.02, 0.16, -0.03], [-0.6, -0.1, 0.5], [0, 1, 0.4], { size: 0.07, curl: 0.9, fold: 0.3, ripple: 0.05 });
    if (spilt) blade(k, 'birch', dead(0xd2a848, 'birch'), [0.045, 0.004, 0.1], [0.8, 0.02, 0.5], [0, 1, 0.3], { size: 0.036, curl: 0.4, fold: 0.2, ripple: 0.04 });
    // Whoever makes the soil is at home.
    k.tube([[0.004, 0.15, 0.048], [0.016, 0.153, 0.053], [0.028, 0.147, 0.05], [0.036, 0.142, 0.056], [0.047, 0.134, 0.054]], (t) => 0.0027 * Math.min(1, 6 * t + 0.35, 5 * (1 - t) + 0.3), { color: 0xc98577, rough: 0.3 }, { sides: 9, steps: 30, tint: (t) => (t > 0.24 && t < 0.36 ? [1.15, 1, 0.95] : [0.94 + 0.06 * Math.sin(t * 160), 0.9, 0.9]) });
  },
};

export const FILLINGS = Object.keys(CONTENTS);

/** A white pine's cone: long, open, tipped with resin. */
function pineCone(k: Kit): void {
  const n = Math.round(56 * Math.min(1.2, k.fine + 0.2));
  const scale: V2[] = [...arc(0, 0.0125, 0.0062, -0.3, Math.PI + 0.3, 8), [-0.0032, 0], [0.0032, 0]];
  k.tube([[0, -0.036, 0], [0, 0.036, 0]], 0.0042, { color: 0x5c3d28, rough: 0.9 });
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const s = 0.6 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.84 * t));
    k.group([0, -0.034 + 0.068 * t, 0], [0, i * 2.39996, 0], () => {
      k.group([0, 0, 0.003], [0.62 - 0.35 * t, 0, 0], () => k.plate(scale.map(([x, y]): V2 => [x * s, y * s]), 0.0016, { color: (t * 7) % 1 > 0.5 ? 0x9a6a42 : 0x85573a, rough: 0.75, grain: 'wood' }, undefined, undefined, 0.0004));
    });
  }
}
