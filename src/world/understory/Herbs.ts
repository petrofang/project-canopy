import * as THREE from 'three/webgpu';
import {
  DRY, GOLDEN, TAU, WHITE, along, alternate, arcPath, bell, berries, blossom, blossomFleck, dome, leafFn, lobes, on, patch, whorl,
  type Builder, type LeafFn, type Plant,
} from './Plant';
import { facing, frame, hex, mix, tone, type LeafStyle, type Outline, type Point } from './Sketch';

const MAROON = hex('#5e2430');

/** Three broad leaves in one whorl, three green sepals, three petals. */
function trillium(nodding: boolean): Builder {
  return (p) => {
    const { s, h } = p;
    const y = h * 0.72;
    const stem = arcPath([0, 0, 0], 0.7, y, 0.012);
    const top = stem[stem.length - 1];
    s.tube(stem, [0.0035, 0.0028], mix(p.stem, MAROON, 0.35), p.stem, 5);
    const leaf = leafFn(p, nodding ? 0.13 : 0.11, nodding ? 0.125 : 0.082, { outline: nodding ? 'rhombic' : 'ovate', segments: 6, ribs: 2, arch: 0.55, fold: 0.12, stripes: 0.05 }, nodding ? p.leaf : mix(p.leaf, hex('#5a5c42'), 0.3), 0.05);
    whorl(p, y, 3, leaf, { at: top, pitch: 0.16, r: nodding ? 0 : 0.008, vary: 0.05 });
    if (p.bloom) {
      const yaw = 1.75;
      const reach = nodding ? 0.03 : 0.004;
      const neck = arcPath(top, yaw, h * (nodding ? 0.2 : 0.24), reach, 2);
      const end = neck[neck.length - 1];
      s.tube(neck, 0.0018, p.stem, p.stem, 4);
      const head = facing(end, yaw, nodding ? 1.05 : 0.25);
      const L = nodding ? 0.036 : 0.038;
      if (!s.far) for (let i = 0; i < 3; i++) s.leaf(on(head, frame([0, 0, 0], (i / 3) * TAU + Math.PI / 3, 0.05)), L * 0.92, 0.012, mix(p.leaf, MAROON, nodding ? 0.3 : 0), { outline: 'lance', segments: 3, arch: 0.4 });
      blossom(s, on(head, frame([0, 0.001, 0])), 3, L, nodding ? 0.02 : 0.023, p.flower, { pitch: 0.42, arch: nodding ? 1.0 : 0.9, segments: 5, outline: 'ovate', throat: nodding ? tone(p.flower, 0.6) : hex('#9c1f4a'), reach: nodding ? 0.4 : 0.62 });
      if (!s.far) for (let i = 0; i < 6; i++) s.spine(on(head, frame([0, 0, 0], (i / 6) * TAU, 1.15)), 0.013, 0.0035, nodding ? hex('#8a6a55') : hex('#d8cfae'), hex('#cdb98a'));
      if (!s.far) s.blob(on(head, frame([0, 0.005, 0])), 0.004, 0.006, 0.004, nodding ? hex('#3c1420') : hex('#d8cfc0'));
    } else if (p.fruiting && p.stage === 'fruit') berries(p, [top[0], top[1] + h * 0.1, top[2]], 1, 0, 0.0085);
  };
}

/** Two mottled leaves and a nodding lily with swept-back tepals. */
const troutLily: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(3, 2), 0.09, (i) => {
    const blotch = hex('#4a3328');
    const flowering = i !== 2;
    for (let k = 0; k < (flowering ? 2 : 1); k++) {
      const seed = s.rand(0, 50);
      const c = s.vary(p.leaf, 0.05);
      s.leaf(frame([0, 0, 0], k * Math.PI + 0.3, 0.85), 0.14, 0.036, c, {
        outline: 'oval', segments: 9, ribs: 2, arch: 0.75, fold: 0.38,
        paint: (t, u) => mix(c, blotch, Math.sin(t * 23 + u * 2.1 + seed) * Math.sin(t * 9 + u * 6 + seed * 2) > 0.12 ? 0.62 : 0.04),
      });
    }
    if (!p.bloom || !flowering) return;
    const path = arcPath([0, 0, 0], 1.2, h * 1.08, 0.018, 3);
    const top = path[3];
    const hang: Point = [top[0] + 0.012, top[1] - 0.002, top[2] + 0.004];
    s.tube([...path, hang], [0.0016, 0.0011], mix(p.stem, MAROON, 0.4), p.stem, 4);
    const head = facing(hang, 1.25, 2.55);
    // Tepals start forward, then curl right back.
    blossom(s, head, 6, 0.03, 0.0085, p.flower, { pitch: 0.95, arch: 2.3, segments: 4, outline: 'lance', throat: mix(p.flower, hex('#8a5a28'), 0.35) });
    if (!s.far) for (let k = 0; k < 6; k++) s.spine(on(head, frame([0, 0, 0], (k / 6) * TAU, 1.38)), 0.017, 0.0022, hex('#c79a38'), hex('#7d3f22'));
  });
};

const springBeauty: Builder = (p) => {
  const { s, h } = p;
  patch(p, 3, 0.07, () => {
    const path = arcPath([0, 0, 0], s.rand(0, TAU), h * 0.95, 0.03, 3);
    s.tube(path, 0.0013, mix(p.stem, hex('#8a4a48'), 0.35), p.stem, 3);
    const leaf = leafFn(p, 0.085, 0.0095, { outline: 'lance', segments: 4, arch: 0.7, fold: 0.3 });
    const at = along(path, 0.45);
    for (const k of [0, 1]) leaf(frame(at, k * Math.PI + 0.4, 0.75), 1);
    if (!p.bloom) return;
    for (let k = 0; k < s.pick(4, 1); k++) {
      const q = along(path, 1 - k * 0.13);
      const yaw = k * 2.3;
      const tip: Point = [q[0] + Math.sin(yaw) * 0.013, q[1] + 0.01, q[2] + Math.cos(yaw) * 0.013];
      s.tube([q, tip], 0.0006, p.stem, p.stem, 3);
      if (k === 3) s.blob(frame(tip), 0.003, 0.004, 0.003, p.flower);
      else blossom(s, facing(tip, yaw, 0.5), 5, 0.0105, 0.0085, p.flower, { pitch: 0.4, segments: 2, outline: 'oval', throat: hex('#c98a98'), eye: hex('#d8b8a8'), eyeR: 0.0016 });
    }
  });
};

/** A single lobed leaf clasping the stalk, with a many-petalled white flower. */
const bloodroot: Builder = (p) => {
  const { s, h } = p;
  const open = p.bloom ? 0.8 : 1.25;
  patch(p, s.pick(3, 2), 0.1, (i) => {
    const c = s.vary(p.leaf, 0.07);
    const vein = mix(c, hex('#b8a088'), 0.4);
    const R = 0.062 * open;
    const y = h * (p.bloom ? 0.5 : 0.75);
    s.tube(arcPath([0, 0, 0], 3.6, y, 0.02, 2), 0.0017, hex('#8f6a4c'), p.stem, 4);
    const at = frame([Math.sin(3.6) * 0.02, y, Math.cos(3.6) * 0.02], 3.6, p.bloom ? 0.85 : 0.25);
    const tips: Array<[number, number]> = [-2.25, -1.5, -0.78, 0, 0.78, 1.5, 2.25].map((a, k) => [a, R * (1 - Math.abs(k - 3) * 0.05)]);
    if (s.far) s.fan(at, [-2.4, -1.2, 0, 1.2, 2.4].map((a) => [a, R * 0.92]), vein, c, { cup: 0.3 });
    else s.fan(at, lobes(tips, 0.72, 0.23, 0.34), vein, (k) => (k % 4 === 2 ? c : tone(c, 0.88)), { cup: p.bloom ? 0.55 : 0.18, soft: 0.35 });
    if (p.bloom && i < 2) {
      const stalk = arcPath([0, 0, 0], 0.5, h * 0.78, 0.008, 2);
      s.tube(stalk, 0.0018, hex('#a8705a'), p.stem, 4);
      const head = facing(stalk[2], 0.5, 0.2);
      blossom(s, head, p.r.petals ?? 8, 0.024, 0.0095, p.flower, { pitch: 0.3, arch: 0.25, outline: 'obovate', segments: 3 });
      if (!s.far) for (let k = 0; k < 10; k++) s.spine(on(head, frame([0, 0.001, 0], k * GOLDEN, 0.95)), 0.0075, 0.0022, hex('#d9a637'), hex('#dcae40'));
    }
  });
};

/** Feathery compound leaves below a leaning row of upside-down breeches. */
const dutchmansBreeches: Builder = (p) => {
  const { s, h } = p;
  const leaves = s.pick(4, 3);
  for (let i = 0; i < leaves; i++) {
    const yaw = i * 1.75 + 0.5;
    const path = arcPath([0, 0, 0], yaw, h * 0.52, 0.05, 2);
    s.tube(path, 0.0014, mix(p.stem, hex('#b08070'), 0.3), p.stem, 3);
    for (let b = -1; b <= 1; b++) {
      const at = frame(path[2], yaw + b * 0.95, 0.25);
      if (s.far) {
        s.leaf(at, 0.075, 0.05, p.leaf, { arch: 0.4 });
        continue;
      }
      s.spine(at, 0.07, 0.0022, p.stem);
      for (let k = 0; k < 9; k++) {
        const z = 0.01 + Math.floor((k + 1) / 2) * 0.0125;
        const side = k === 0 ? 0 : k % 2 ? 1 : -1;
        const c = s.vary(p.leaf, 0.1);
        for (const fork of [-0.3, 0.3]) s.leaf(on(at, frame([0, -z * z * 3, k === 0 ? 0.062 : z], side * 0.8 + fork, 0.1)), side ? 0.029 * (1 - z * 7) + 0.008 : 0.015, 0.0066, c, { segments: 1, outline: 'lance', arch: 0.2 });
      }
    }
  }
  if (!p.bloom) return;
  const yaw = 1.1;
  const path = arcPath([0, 0, 0], yaw, h, 0.12, 5, 2.6);
  s.tube(path, [0.0017, 0.0008], hex('#a87868'), hex('#a87868'), 3);
  for (let i = 0; i < s.pick(5, 3); i++) {
    const q = along(path, 0.99 - i * 0.085 * s.pick(1, 2));
    const hang: Point = [q[0] + 0.003, q[1] - 0.009, q[2] - 0.003];
    const size = i === 0 ? 0.65 : 1;
    if (s.far) {
      s.blob(frame([hang[0], hang[1] - 0.007, hang[2]]), 0.009, 0.01, 0.005, p.flower);
      continue;
    }
    s.tube([q, hang], 0.0005, hex('#a87868'), hex('#a87868'), 2);
    for (const side of [-1, 1]) {
      // Each spur is a trouser leg, up and out from the yellow waist.
      const leg = on(facing([hang[0], hang[1] - 0.014 * size, hang[2]], yaw + Math.PI / 2, side * 0.52, size), frame([0, 0.008, 0]));
      s.blob(leg, 0.0042, 0.0098, 0.0038, s.vary(p.flower, 0.04), 1, mix(p.flower, hex('#d9b0a8'), 0.4));
    }
    s.blob(frame([hang[0], hang[1] - 0.0165 * size, hang[2]]), 0.0032, 0.0042, 0.0032, hex('#d8ac38'), -1);
  }
};

const wildGinger: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(4, 3), 0.13, (i) => {
    for (const k of s.pick([0, 1], [0])) {
      const yaw = k * 2.6 + 0.4;
      const path = arcPath([0, 0, 0], yaw, h * 0.72, 0.05, 2);
      s.tube(path, 0.002, mix(p.stem, hex('#8a7a60'), 0.3), p.stem, 4);
      const c = s.vary(p.leaf, 0.08);
      const vein = mix(c, hex('#b8c49a'), 0.35);
      s.leaf(frame(path[2], yaw, 0.15), 0.1, 0.125, c, { outline: 'heart', segments: 6, ribs: 2, fold: 0.22, arch: 0.65, vein, stripes: 0.1 });
    }
    // The cup lies on the ground, under the leaves.
    if (p.bloom && i < 2 && !s.far) {
      const at = facing([0.028, 0.008, 0.03], 0.75, 1.15);
      s.lathe(at, [[0.0095, 0.012], [0.009, 0.006], [0.006, -0.002], [0, -0.004]], 6, (row) => tone(p.flower, row === 0 ? 1.3 : 0.9));
      for (let k = 0; k < 3; k++) s.leaf(on(at, frame([0, 0.012, 0], (k / 3) * TAU, 0.2), frame([0, 0, 0.006])), 0.018, 0.009, p.flower, { outline: 'lance', segments: 3, arch: 0.9 });
    }
  });
};

/** Tall stem carrying one great leaf divided into many three-lobed leaflets. */
const blueCohosh: Builder = (p) => {
  const { s, h } = p;
  const y = h * 0.62;
  const stem = arcPath([0, 0, 0], 0.4, y, 0.02, 2);
  s.tube(stem, [0.0045, 0.0032], mix(p.stem, hex('#6a5a6e'), 0.4), p.stem, 5);
  const blue = mix(p.leaf, hex('#728f78'), 0.15);
  const leaflet = (at: THREE.Matrix4, size: number) => {
    const c = s.vary(blue, 0.09);
    if (s.far) return s.leaf(at, 0.095 * size, 0.065 * size, c, { outline: 'obovate' });
    const L = 0.074 * size;
    s.fan(on(at, frame([0, 0, L * 0.35])), [[-2.7, L * 0.33], [-1.5, L * 0.36], [-0.72, L * 0.62], [-0.4, L * 0.46], [0, L * 0.72], [0.4, L * 0.46], [0.72, L * 0.62], [1.5, L * 0.36], [2.7, L * 0.33]], mix(c, hex('#b8c8b0'), 0.25), c, { closed: true, cup: -0.12 });
  };
  for (let i = 0; i < 3; i++) {
    const yaw = (i / 3) * TAU + 0.2;
    const arm = arcPath(stem[2], yaw, h * 0.16, 0.12, 2, 1.1);
    s.tube(arm, 0.0018, p.stem, p.stem, 3);
    for (let j = -1; j <= 1; j++) {
      const a = yaw + j * 1.0;
      const q: Point = [arm[2][0] + Math.sin(a) * 0.05, arm[2][1] + 0.012, arm[2][2] + Math.cos(a) * 0.05];
      s.tube([arm[2], q], 0.0009, p.stem, p.stem, 3);
      if (s.far) leaflet(frame(arm[2], a, 0.05), 1);
      else for (let k = -1; k <= 1; k++) leaflet(frame(q, a + k * 1.15, 0.02), k ? 0.85 : 1);
    }
  }
  if (p.bloom || p.fruiting) {
    const top = arcPath(stem[2], 2.2, h * 0.3, 0.025, 2);
    s.tube(top, 0.0014, p.stem, p.stem, 3);
    if (p.fruiting) berries(p, top[2], 9, 0.022, 0.0052, p.fruit, 0);
    else if (s.far) s.blob(frame(top[2]), 0.02, 0.02, 0.02, p.flower);
    else for (let k = 0; k < 7; k++) blossom(s, facing([top[2][0] + s.rand(-0.018, 0.018), top[2][1] - k * 0.006, top[2][2] + s.rand(-0.018, 0.018)], k * GOLDEN, 0.7), 6, 0.0075, 0.0045, p.flower, { segments: 1, eye: hex('#8a8a48'), eyeR: 0.0016 });
  }
};

/** Whorl of deeply veined leaves under four white bracts: a dogwood an inch across. */
const bunchberry: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(3, 2), 0.075, () => {
    const y = h * 0.62;
    s.tube([[0, 0, 0], [0, y, 0]], 0.0016, mix(p.stem, hex('#7a4038'), 0.35), p.stem, 3);
    const vein = mix(p.leaf, hex('#c3cba8'), 0.34);
    const leaf = leafFn(p, 0.056, 0.032, { outline: 'oval', segments: 4, ribs: 2, arch: 0.6, fold: 0.24, vein }, p.leaf, 0.07);
    // Six leaves in truth two large and four small.
    for (let i = 0; i < s.pick(6, 4); i++) leaf(frame([0, y + (i % 3 ? 0 : 0.002), 0], (i / s.pick(6, 4)) * TAU + s.rand(-0.1, 0.1), 0.16), i % 3 ? 0.92 : 1.1);
    const top: Point = [0, y + h * 0.17, 0];
    if (p.bloom) {
      s.tube([[0, y, 0], top], 0.0011, p.stem, p.stem, 3);
      const head = facing(top, s.rand(0, TAU), 0.12);
      blossom(s, head, 4, 0.0175, 0.0145, p.flower, { pitch: 0.16, arch: 0.2, segments: 3, outline: 'ovate', throat: mix(p.flower, hex('#b8c890'), 0.35) });
      if (!s.far) for (let k = 0; k < 8; k++) s.blob(on(head, frame([Math.sin(k * GOLDEN) * 0.0017 * Math.sqrt(k), 0.002, Math.cos(k * GOLDEN) * 0.0017 * Math.sqrt(k)])), 0.0013, 0.0021, 0.0013, k % 4 !== 3 ? hex('#a9ad6c') : hex('#6c5450'), -1);
    } else if (p.fruiting) berries(p, [0, y + h * 0.09, 0], 6, 0.0065, 0.0043, p.fruit, 0);
  });
};

const bluebeadLily: Builder = (p) => {
  const { s } = p;
  const leaf = leafFn(p, 0.21, 0.068, { outline: 'obovate', segments: 6, ribs: 2, arch: 1.05, fold: 0.3 }, p.leaf, 0.06);
  for (let i = 0; i < 3; i++) leaf(frame([0, 0, 0], (i / 3) * TAU + 0.3, 0.88), 1 - i * 0.08);
  if (!p.bloom && !p.fruiting) return;
  const H = p.h * 0.95;
  const path = arcPath([0, 0, 0], 1.4, H, 0.02, 3);
  s.tube(path, 0.0018, p.stem, p.stem, 4);
  for (let i = 0; i < s.pick(5, 3); i++) {
    const yaw = i * 1.4;
    if (p.bloom) {
      const q: Point = [path[3][0] + Math.sin(yaw) * 0.016, path[3][1] - 0.001, path[3][2] + Math.cos(yaw) * 0.016];
      s.tube([path[3], [q[0], q[1] + 0.006, q[2]], q], 0.0007, p.stem, p.stem, 3);
      if (s.far) s.blob(frame([q[0], q[1] - 0.008, q[2]]), 0.008, 0.011, 0.008, p.flower);
      else blossom(s, facing(q, yaw, 2.5), 6, 0.0165, 0.0052, p.flower, { pitch: 1.12, arch: 1.0, segments: 3, outline: 'lance' });
    } else {
      const q: Point = [path[3][0] + Math.sin(yaw) * 0.017, path[3][1] + 0.014 - (i % 2) * 0.008, path[3][2] + Math.cos(yaw) * 0.017];
      s.tube([path[3], q], 0.0007, p.stem, p.stem, 3);
      s.blob(frame(q), 0.0052, 0.0058, 0.0052, p.fruit, 1, tone(p.fruit, 0.4));
    }
  }
};

const starflower: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(3, 2), 0.09, (i) => {
    const y = h * 0.66;
    s.tube([[0, 0, 0], [0.003, y, 0]], 0.0011, p.stem, p.stem, 3);
    const n = s.pick(7, 5);
    const leaf = leafFn(p, 0.068, 0.0185, { outline: 'lance', segments: 4, arch: 0.45, fold: 0.2 });
    for (let k = 0; k < n; k++) leaf(frame([0.003, y, 0], (k / n) * TAU + s.rand(-0.15, 0.15), 0.14), s.rand(0.62, 1.1));
    if (!p.bloom) return;
    for (let k = 0; k < (i === 0 ? 2 : 1); k++) {
      const path = arcPath([0.003, y, 0], k * 2.6 + i, h * 0.3, 0.014, 2);
      s.tube(path, 0.0005, p.stem, p.stem, 3);
      const head = facing(path[2], k * 2.6 + i, 0.3);
      blossom(s, head, p.r.petals ?? 7, 0.0085, 0.0046, p.flower, { pitch: 0.14, arch: 0.2, segments: 2 });
      if (!s.far) for (let j = 0; j < 7; j++) s.spine(on(head, frame([0, 0, 0], (j / 7) * TAU, 0.8)), 0.0042, 0.0009, hex('#e4dcc0'), hex('#c99a30'));
    }
  });
};

const goldthread: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(7, 5), 0.09, (i) => {
    const y = h * s.rand(0.35, 0.6);
    const yaw = s.rand(0, TAU);
    const path = arcPath([0, 0, 0], yaw, y, 0.012, 2);
    s.tube(path, 0.0007, mix(p.stem, hex('#a88a40'), 0.3), p.stem, 3);
    const c = s.vary(p.leaf, 0.12);
    for (let k = -1; k <= 1; k++) {
      const at = frame(path[2], yaw + k * 1.9, 0.12);
      if (s.far) s.leaf(at, 0.022, 0.02, c, { outline: 'obovate' });
      else s.fan(on(at, frame([0, 0, 0.007])), [[-2.5, 0.0075], [-1.5, 0.009], [-1.05, 0.0118], [-0.75, 0.0102], [-0.35, 0.0135], [0, 0.0118], [0.35, 0.0135], [0.75, 0.0102], [1.05, 0.0118], [1.5, 0.009], [2.5, 0.0075]], mix(c, hex('#a8b888'), 0.3), (n) => (n % 2 ? c : tone(c, 0.85)), { closed: true, cup: 0.12 });
    }
    if (p.bloom && i < s.pick(3, 2)) {
      const stalk = arcPath([0.006, 0, 0.004], yaw + 2, h, 0.012, 2);
      s.tube(stalk, 0.0006, hex('#8a6a48'), p.stem, 3);
      const head = facing(stalk[2], yaw, 0.35);
      blossom(s, head, 6, 0.0085, 0.0038, p.flower, { pitch: 0.12, arch: 0.15, segments: 2, eye: hex('#b9b45c'), eyeR: 0.0016 });
      if (!s.far) for (let j = 0; j < 8; j++) s.spine(on(head, frame([0, 0, 0], j * GOLDEN, 0.95)), 0.0042, 0.0008, WHITE, hex('#d9c98a'));
    }
  });
};

const canadaMayflower: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(6, 5), 0.13, (i) => {
    const fertile = i % 3 !== 2;
    if (!fertile) {
      // Most plants in a carpet are a single leaf.
      s.tube([[0, 0, 0], [0.004, h * 0.4, 0]], 0.0009, p.stem, p.stem, 3);
      leafFn(p, 0.07, 0.05, { outline: 'heart', segments: 4, arch: 0.6, fold: 0.22, ribs: 2 })(frame([0.004, h * 0.4, 0], 1, 0.35), 1);
      return;
    }
    const path = arcPath([0, 0, 0], s.rand(0, TAU), h * 0.95, 0.014, 3);
    s.tube(path, 0.0012, p.stem, p.stem, 3);
    const leaf = leafFn(p, 0.058, 0.036, { outline: 'heart', segments: 4, arch: 0.6, fold: 0.22, ribs: 2 });
    leaf(frame(along(path, 0.4), 0.5, 0.3), 1);
    leaf(frame(along(path, 0.62), 0.5 + Math.PI * 0.9, 0.35), 0.72);
    if (p.bloom) {
      if (s.far) s.blob(frame(along(path, 0.95)), 0.007, 0.018, 0.007, p.flower);
      else for (let k = 0; k < 15; k++) {
        const q = along(path, 0.72 + (k / 15) * 0.28);
        const a = k * GOLDEN;
        const r = 0.0058 * (1 - k / 26);
        blossomFleck(s, facing([q[0] + Math.sin(a) * r, q[1] + 0.003, q[2] + Math.cos(a) * r], a, 0.9), 0.0033, s.vary(p.flower, 0.08));
      }
    } else if (p.fruiting) {
      for (let k = 0; k < s.pick(6, 1); k++) {
        const q = along(path, 0.76 + k * 0.04 + s.pick(0, 0.1));
        const a = k * GOLDEN;
        const c = mix(p.fruit, hex('#c9a890'), s.rand(0, 0.35));
        s.blob(frame([q[0] + Math.sin(a) * 0.005, q[1], q[2] + Math.cos(a) * 0.005]), 0.0032 * s.pick(1, 2), 0.0032 * s.pick(1, 2), 0.0032 * s.pick(1, 2), c);
      }
    }
  });
};

/** Two ribbed leaves and one nodding pink pouch, veined and creased down the front. */
const ladysSlipper: Builder = (p) => {
  const { s, h } = p;
  const leaf = leafFn(p, 0.2, 0.082, { outline: 'oval', segments: 7, ribs: 2, arch: 0.85, fold: 0.34, vein: mix(p.leaf, hex('#b9c79a'), 0.22), stripes: 0.03 }, p.leaf, 0.04);
  leaf(frame([0, 0, 0.004], 0.35, 0.62), 1);
  leaf(frame([0, 0, -0.004], 0.35 + Math.PI * 0.94, 0.55), 0.92);
  if (p.stage === 'fruit' || p.stage === 'autumn') {
    const path = arcPath([0, 0, 0], 1.2, h * 0.9, 0.02, 3);
    s.tube(path, 0.002, p.stem, DRY, 4);
    s.blob(facing(along(path, 1), 1.2, 0.3), 0.006, 0.019, 0.006, p.fruit, 1);
    return;
  }
  if (!p.bloom) return;
  const yaw = 1.2;
  const path = arcPath([0, 0, 0], yaw, h, 0.02, 4, 3);
  s.tube(path, [0.0027, 0.0018], p.stem, p.stem, 5);
  const top = path[4];
  s.leaf(frame(top, yaw + Math.PI, 1.0), 0.045, 0.013, p.leaf, { outline: 'lance', segments: 4, arch: 1.2 });
  const neck: Point = [top[0] + Math.sin(yaw) * 0.011, top[1] - 0.004, top[2] + Math.cos(yaw) * 0.011];
  s.tube([top, neck], 0.0026, p.stem, p.stem, 4);
  if (s.far) {
    s.blob(frame([neck[0] + 0.012, neck[1] - 0.026, neck[2] + 0.005]), 0.017, 0.027, 0.017, p.flower);
    return;
  }
  const maroon = hex('#6d4038');
  s.within(frame(neck, yaw), () => {
    // Pouch: rows run from the top down; the front (k = 0) folds inward along the cleft.
    const rows = 8;
    const sides = 14;
    const L = 0.056;
    s.surface(
      frame([0, 0, 0.006], 0, 0, 0),
      Array.from({ length: rows + 1 }, (_, i) => {
        const t = i / rows;
        const r = 0.0195 * Math.sin(Math.PI * Math.min(0.985, 0.13 + t * 0.87)) ** 0.62 * (0.72 + 0.4 * t);
        return Array.from({ length: sides }, (_, k): Point => {
          const a = (k / sides) * TAU;
          const cleft = k === 0 ? 0.52 : k === 1 || k === sides - 1 ? 1.06 : 1;
          return [Math.sin(a) * r * 0.92 * cleft, -t * L, Math.cos(a) * r * cleft + 0.006 + Math.sin(t * Math.PI) * 0.005];
        });
      }),
      (i, k) => {
        const veined = mix(p.flower, hex('#a34a68'), k === 0 ? 0.6 : (k % 2 ? 0.3 : 0.02) + (i % 3 === 0 ? 0.12 : 0));
        return mix(veined, hex('#e6c3c8'), Math.max(0, 0.42 - i * 0.07));
      },
      true,
      0.38,
    );
    // Dorsal sepal hoods the opening; two petals twist down at the sides; fused sepals behind.
    s.leaf(frame([0, 0.001, 0], 0, 0.62), 0.04, 0.015, maroon, { outline: 'lance', segments: 5, arch: 1.5, vein: mix(maroon, p.leaf, 0.4) });
    for (const side of [-1, 1]) s.leaf(frame([side * 0.003, -0.001, 0.003], side * 1.05, 0.12, side * 0.8), 0.048, 0.0105, maroon, { outline: 'lance', segments: 6, arch: 1.7, wave: 0.55, vein: mix(maroon, p.leaf, 0.35) });
    s.leaf(frame([0, -0.002, -0.002], Math.PI, -0.5), 0.034, 0.016, mix(maroon, p.leaf, 0.4), { outline: 'ovate', segments: 4, arch: 1.0 });
    s.blob(frame([0, -0.001, 0.007]), 0.0055, 0.0035, 0.0065, mix(p.leaf, hex('#d8c8b0'), 0.4));
  });
};

/** Shamrock leaves with five-petalled, pink-veined flowers. */
const woodSorrel: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(11, 6), 0.115, (i, edge) => {
    const yaw = s.rand(0, TAU);
    const y = h * s.rand(0.5, 0.85) * (1 - edge * 0.2);
    const path = arcPath([0, 0, 0], yaw, y, 0.014, 2);
    s.tube(path, 0.0007, mix(p.stem, hex('#a07868'), 0.35), p.stem, 3);
    const c = s.vary(p.leaf, 0.1);
    for (let k = 0; k < 3; k++) s.leaf(frame(path[2], yaw + (k / 3) * TAU, 0.05), 0.0205, 0.0245, c, { outline: 'obcordate', segments: 3, fold: 0.26, arch: 0.6, vein: mix(c, hex('#c8d8a8'), 0.3), edge: tone(c, 0.9) });
    if (p.bloom && i < s.pick(4, 2)) {
      const stalk = arcPath([0.004, 0, 0.002], yaw + 2.4, h * 1.05, 0.012, 2);
      s.tube(stalk, 0.0006, hex('#a88878'), p.stem, 3);
      blossom(s, facing(stalk[2], yaw, 0.45), 5, 0.0105, 0.0075, p.flower, { pitch: 0.35, outline: 'obovate', segments: 3, throat: hex('#b0567c'), eye: hex('#d0b850'), eyeR: 0.0016 });
    }
  }, [0.8, 1.15]);
};

/** Two tiers of whorled leaves, small nodding flowers tucked beneath the upper one. */
const cucumberRoot: Builder = (p) => {
  const { s, h } = p;
  const [y1, y2] = [h * 0.58, h * 0.96];
  const path = arcPath([0, 0, 0], 0.6, y2, 0.012, 3);
  s.tube(path, [0.0024, 0.0016], p.stem, p.stem, 4);
  const at1 = along(path, 0.6);
  whorl(p, y1, s.pick(8, 6), leafFn(p, 0.105, 0.033, { outline: 'lance', segments: 5, arch: 0.45 }), { at: at1, pitch: 0.12 });
  // The heart of the upper whorl flushes red as the berries ripen.
  const flush = p.fruiting ? hex('#a03038') : undefined;
  const upper: LeafFn = (at, size) => {
    const c = s.vary(p.leaf, 0.08);
    s.leaf(at, 0.055 * size, 0.029 * size, c, { outline: 'ovate', segments: 4, arch: 0.4, paint: flush ? (t) => mix(flush, c, Math.min(1, t * 2.4)) : undefined });
  };
  whorl(p, y2, s.pick(4, 3), upper, { at: path[3], pitch: 0.18 });
  if (p.bloom) {
    for (let k = 0; k < s.pick(4, 1); k++) {
      const yaw = k * 1.7 + 0.8;
      const q: Point = [path[3][0] + Math.sin(yaw) * 0.018, y2 - 0.013, path[3][2] + Math.cos(yaw) * 0.018];
      s.tube([path[3], [(q[0] + path[3][0]) / 2, y2 + 0.003, (q[2] + path[3][2]) / 2], q], 0.0006, p.stem, p.stem, 3);
      const head = facing(q, yaw, 2.6);
      blossom(s, head, 6, 0.009, 0.0035, p.flower, { pitch: 0.7, arch: 1.9, segments: 3, outline: 'lance' });
      // Three long, dark, backswept styles.
      if (!s.far) for (let j = 0; j < 3; j++) s.spine(on(head, frame([0, 0.001, 0], (j / 3) * TAU, 0.15)), 0.0125, 0.0013, hex('#6a2a28'), hex('#7d3028'));
    }
  } else if (p.fruiting) {
    for (let k = 0; k < 3; k++) {
      const q: Point = [path[3][0] + Math.sin(k * 2.1) * 0.01, y2 + 0.016, path[3][2] + Math.cos(k * 2.1) * 0.01];
      s.tube([path[3], q], 0.0006, hex('#8a3038'), hex('#8a3038'), 3);
      s.blob(frame(q), 0.0042, 0.0042, 0.0042, p.fruit);
    }
  }
};

/** Striped, hooded spathe around its club, overtopped by two three-parted leaves. */
const jackInThePulpit: Builder = (p) => {
  const { s, h } = p;
  const stemTop: Point = [0, h * 0.34, 0];
  const purple = hex('#5a3a48');
  s.tube([[0, 0, 0], stemTop], [0.0058, 0.0045], mix(p.stem, purple, 0.35), p.stem, 5);
  for (const k of [0, 1]) {
    const yaw = k * 2.5 + 2.4;
    const petiole = arcPath(stemTop, yaw, h * 0.6, 0.045, 3, 1.4);
    s.tube(petiole, [0.0034, 0.0022], p.stem, p.stem, 4);
    const leaflet = leafFn(p, 0.145, 0.074, { outline: 'ovate', segments: 5, ribs: 2, arch: 0.6, fold: 0.18, stripes: 0.09 }, p.leaf, 0.04);
    for (let j = -1; j <= 1; j++) leaflet(frame(petiole[3], yaw + j * 1.45, 0.06), (j ? 0.88 : 1) * (k ? 0.85 : 1));
  }
  if (p.fruiting) {
    s.tube([stemTop, [0.004, h * 0.52, 0.006]], 0.004, p.stem, p.stem, 4);
    if (s.far) s.blob(frame([0.005, h * 0.58, 0.007]), 0.014, 0.026, 0.014, p.fruit);
    else for (let k = 0; k < 24; k++) {
      const t = k / 24;
      const r = 0.0115 * Math.sin(Math.PI * (0.18 + t * 0.72));
      s.blob(frame([0.005 + Math.sin(k * GOLDEN) * r, h * 0.52 + t * 0.045, 0.007 + Math.cos(k * GOLDEN) * r]), 0.0045, 0.0045, 0.0045, s.vary(p.fruit, 0.18));
    }
    return;
  }
  if (!p.bloom && p.stage !== 'leaf') return;
  const base: Point = [0.01, h * 0.47, 0.014];
  s.tube([stemTop, base], 0.0042, p.stem, p.stem, 4);
  const pale = mix(p.leaf, hex('#c3cfa0'), 0.55);
  if (s.far) {
    s.blob(frame([base[0], base[1] + 0.035, base[2]]), 0.014, 0.045, 0.014, mix(pale, purple, 0.3));
    s.leaf(frame([base[0], base[1] + 0.07, base[2] - 0.01], 0.6, 0.35), 0.06, 0.04, mix(p.leaf, purple, 0.35), { arch: 1 });
    return;
  }
  const yaw = 0.6;
  s.within(frame(base, yaw), () => {
    const sides = 14;
    const stripe = (k: number) => (k % 2 ? mix(purple, p.leaf, 0.12) : pale);
    s.lathe(frame([0, 0, 0]), [[0.0205, 0.064], [0.0162, 0.052], [0.0145, 0.026], [0.0105, 0.006], [0, 0]], sides, (row, k) => tone(stripe(k), row > 2 ? 0.8 : 1), { lift: (row, k) => (row === 0 ? (1 - Math.cos((k / sides) * TAU)) * 0.008 - 0.004 : 0) });
    s.fan(frame([0, 0.045, 0]), Array.from({ length: 8 }, (_, k) => [(k / 8) * TAU, 0.0142]), hex('#241c18'), hex('#33271f'), { closed: true, soft: 0 });
    // Hood: rises from the back rim, then arches forward over the club.
    const hood = 7;
    s.surface(
      frame([0, 0.066, -0.0165]),
      Array.from({ length: hood + 1 }, (_, i) => {
        const t = i / hood;
        const w = 0.0245 * Math.max(0, Math.sin(Math.PI * (0.3 + t ** 1.4 * 0.7))) ** 0.75;
        const y = 0.034 * Math.sin(Math.min(1, t * 1.35) * 1.7) - t * t * 0.016;
        const z = 0.078 * t ** 1.25;
        return [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((u): Point => [u * w, y - u * u * 0.007 * (1 - t * 0.4), z + u * u * 0.006 * (1 - t)]);
      }).reverse(),
      (i, k) => tone(k % 2 ? mix(purple, p.leaf, 0.25) : mix(p.leaf, purple, 0.12), 0.85 + i * 0.02),
      false,
      0.3,
    );
    s.tube([[0, 0.03, 0.002], [0, 0.076, 0.004]], [0.0031, 0.0037], hex('#8a9a68'), hex('#6e5a4a'), 5);
    s.blob(frame([0, 0.076, 0.004]), 0.0037, 0.0037, 0.0037, hex('#6e5a4a'));
  });
};

/** Creeping mat: trailing stems with small paired leaves. */
function trailing(p: Plant, runners: number, reach: number, pairs: number, leaf: LeafFn, each?: (at: Point, yaw: number, run: number, i: number) => void): void {
  const { s } = p;
  for (let run = 0; run < runners; run++) {
    const from = run * GOLDEN;
    let yaw = from + s.rand(-1.4, 1.4);
    const r0 = reach * 0.42 * Math.sqrt(run / runners);
    let at: Point = [Math.sin(from) * r0, 0.006, Math.cos(from) * r0];
    const step = reach / pairs;
    const path: Point[] = [at];
    for (let i = 0; i < pairs; i++) {
      yaw += s.rand(-0.6, 0.6);
      at = [at[0] + Math.sin(yaw) * step, 0.007 + s.rand(0, 0.006), at[2] + Math.cos(yaw) * step];
      path.push(at);
      const size = 1 - (i / pairs) * 0.35;
      for (const side of [-1, 1]) leaf(frame(at, yaw + side * 1.35, 0.3), size * s.rand(0.85, 1.1));
      each?.(at, yaw, run, i);
    }
    if (!s.far) s.tube(path, 0.0011, hex('#7a6248'), p.stem, 2);
  }
}

const partridgeberry: Builder = (p) => {
  const { s } = p;
  const vein = mix(p.leaf, hex('#cfd8b8'), 0.5);
  const leaf: LeafFn = (at, size) => {
    const c = s.vary(p.leaf, 0.12);
    s.leaf(at, 0.018 * size, 0.0165 * size, c, { outline: 'round', segments: 3, fold: 0.12, arch: 0.4, paint: (_, u) => (Math.abs(u) < 0.2 ? vein : c), soft: 0.4 });
  };
  const scaled: LeafFn = s.far ? (at, size) => leaf(at, size * 1.7) : leaf;
  trailing(p, s.pick(6, 4), 0.15, s.pick(6, 3), scaled, (at, yaw, run, i) => {
    if (p.bloom && i === s.pick(4, 2) && run % s.pick(2, 4) === 0) {
      // Flowers come in fused pairs, fringed inside.
      for (const side of [-1, 1]) {
        const q: Point = [at[0] + side * 0.004, at[1] + 0.012, at[2]];
        s.tube([at, q], 0.0011, WHITE, WHITE, 3);
        blossom(s, facing(q, yaw + side, 0.4), 4, 0.0075, 0.0048, p.flower, { segments: 1, pitch: 0.35, throat: hex('#e0c0c0') });
      }
    } else if ((p.fruiting || p.stage === 'winter') && i === s.pick(3, 1) && run % s.pick(2, 4) === 0) s.blob(frame([at[0], at[1] + 0.006, at[2]]), 0.0048, 0.0043, 0.0048, p.fruit, 1);
  });
};

const twinflower: Builder = (p) => {
  const { s, h } = p;
  trailing(p, s.pick(5, 4), 0.14, s.pick(5, 3), leafFn(p, s.pick(0.016, 0.03), s.pick(0.0145, 0.026), { outline: 'round', segments: 3, fold: 0.1, arch: 0.3 }), (at, yaw, run, i) => {
    if (i !== 2 || run > s.pick(4, 0)) return;
    const y = p.bloom ? h : h * 0.35;
    const path = arcPath(at, yaw, y * s.rand(0.8, 1), 0.01, 2);
    if (!p.bloom) return;
    s.tube(path, 0.0007, hex('#8a6a50'), p.stem, 2);
    for (const side of [-1, 1]) {
      const q: Point = [path[2][0] + Math.cos(yaw) * side * 0.009, path[2][1] - 0.003, path[2][2] - Math.sin(yaw) * side * 0.009];
      s.tube([path[2], [(q[0] + path[2][0]) / 2, path[2][1] + 0.005, (q[2] + path[2][2]) / 2], q], 0.0005, hex('#8a6a50'), p.stem, 2);
      bell(s, facing(q, yaw + side * 1.57, 2.7), 0.0125, 0.0045, p.flower, mix(p.flower, WHITE, 0.45), 4);
    }
  });
};

/** Waxy white pipes with scales for leaves, each bowed to a single nodding flower. */
const ghostPipe: Builder = (p) => {
  const { s, h } = p;
  const wax = p.leaf;
  const shade = mix(wax, hex('#b9a8a0'), 0.35);
  const upright = p.stage === 'fruit' || p.stage === 'autumn';
  const old = p.stage === 'autumn' ? hex('#5a4a40') : wax;
  for (let i = 0; i < 5; i++) {
    const a = i * GOLDEN;
    const r = 0.0085 * Math.sqrt(i);
    const H = h * s.rand(0.55, 0.98);
    const yaw = a + s.rand(-0.5, 0.5);
    const base: Point = [Math.sin(a) * r, 0, Math.cos(a) * r];
    const path = arcPath(base, a, H * 0.86, 0.02, 3);
    const top = path[3];
    const crook: Point[] = upright
      ? [[top[0], top[1] + 0.014, top[2]]]
      : [[top[0] + Math.sin(yaw) * 0.006, top[1] + 0.012, top[2] + Math.cos(yaw) * 0.006], [top[0] + Math.sin(yaw) * 0.018, top[1] + 0.012, top[2] + Math.cos(yaw) * 0.018], [top[0] + Math.sin(yaw) * 0.024, top[1] + 0.003, top[2] + Math.cos(yaw) * 0.024]];
    const c = s.vary(old, 0.04);
    s.tube([...path, ...crook], [0.0034, 0.0025], tone(shade, 0.85), c, 5);
    if (!s.far) for (let k = 0; k < 6; k++) s.leaf(frame(along(path, 0.12 + k * 0.16), k * GOLDEN, 1.2), 0.0125, 0.007, mix(c, hex('#8a7a78'), k % 3 === 0 ? 0.3 : 0.05), { outline: 'ovate', segments: 2, arch: -0.3, soft: 0.2 });
    const end = crook[crook.length - 1];
    if (upright) s.blob(frame([end[0], end[1] + 0.007, end[2]]), 0.0065, 0.0085, 0.0065, s.far ? c : mix(c, hex('#a08870'), 0.3), 1);
    else if (s.far) s.blob(frame([end[0], end[1] - 0.008, end[2]]), 0.0075, 0.012, 0.0075, c);
    else {
      const head = facing([end[0], end[1] + 0.002, end[2]], yaw, 2.75);
      s.lathe(head, [[0.0082, 0.0215], [0.0074, 0.0165], [0.0066, 0.007], [0.0028, 0]], 10, (row, k) => (row === 0 ? mix(c, hex('#6a5a58'), 0.28) : row === 3 ? shade : k % 2 && row ? tone(c, 0.86) : c), { warp: (row, k) => (k % 2 ? 0.9 : 1.05 + (row === 0 ? 0.1 : 0)), lift: (row, k) => (row === 0 && k % 2 ? -0.0025 : 0) });
      s.fan(on(head, frame([0, 0.016, 0])), Array.from({ length: 5 }, (_, k) => [(k / 5) * TAU, 0.0074]), hex('#c8a86a'), hex('#a89888'), { closed: true, soft: 0 });
    }
  }
};

/** Rosette of water-holding leaves, swollen and red-veined, each with a flared bristly lip. */
const pitcherPlant: Builder = (p) => {
  const { s, h } = p;
  const green = mix(hex('#7b8c44'), p.leaf, 0.15);
  const vein = mix(p.flower, hex('#7a1826'), 0.65);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * TAU + s.rand(-0.2, 0.2);
    const size = s.rand(0.85, 1.15);
    const body = s.vary(mix(green, vein, s.rand(0.05, 0.4)), 0.07);
    s.within(frame([Math.sin(yaw) * 0.008, 0.002, Math.cos(yaw) * 0.008], yaw, 0, 0, size), () => {
      // Lies along the moss, then swells and turns upward to the mouth.
      const L = [[0, 0.004, 0.0045], [0.034, 0.005, 0.01], [0.07, 0.022, 0.0185], [0.1, 0.056, 0.0195], [0.115, 0.09, 0.0185]];
      const sides = 8;
      if (s.far) {
        s.leaf(frame([0, 0.004, 0], 0, 0.55), 0.135, 0.042, body, { outline: 'obovate', arch: -0.7 });
        s.leaf(frame([0, 0.085, 0.108], 0, 1.0), 0.045, 0.055, mix(body, vein, 0.45), { arch: -0.4 });
        return;
      }
      const tilt = [0.05, 0.3, 0.7, 1.15, 1.35];
      const rows = L.map(([z, y, r], j) =>
        Array.from({ length: sides }, (_, k): Point => {
          const a = (k / sides) * TAU;
          const [sx, up] = [Math.sin(a) * r, Math.cos(a) * r];
          return [sx, Math.max(0.001, y + up * Math.cos(tilt[j]) + 0.004), z - up * Math.sin(tilt[j])];
        }),
      );
      s.surface(frame([0, 0, 0]), rows.reverse(), (row, k) => mix(body, vein, (k % 2 ? 0.55 : 0.05) * (row < 3 ? 1 : 0.4)), true, 0.05);
      // Dark, wet throat just below the rim.
      s.fan(frame([0, 0.083, 0.1135], 0, 0.22), Array.from({ length: 7 }, (_, k) => [(k / 7) * TAU, 0.0165]), hex('#15100c'), hex('#2c1a16'), { closed: true, soft: 0 });
      // The wing along the inner side.
      s.leaf(frame([0, 0.012, 0.022], 0, 0.85, Math.PI / 2), 0.075, 0.016, mix(body, vein, 0.2), { outline: 'oval', segments: 2, arch: -0.5, fold: 0 });
      // Flared hood standing at the back of the mouth, heart-shaped and netted red.
      const hood = [0, 0.3, 0.62, 0.88, 1].map((t, j) =>
        [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((u): Point => {
          const w = [0.0165, 0.03, 0.039, 0.033, 0.019][j];
          const notch = j === 4 ? -Math.abs(u) * 0.004 + (u === 0 ? -0.006 : 0) : 0;
          return [u * w, 0.09 + t * 0.043 + notch, 0.128 + t * 0.012 - u * u * (0.017 - t * 0.004) + Math.sin(u * 5) * 0.0015 * t];
        }),
      );
      s.surface(frame([0, 0, 0]), hood.reverse(), (row, k) => mix(body, vein, k % 2 ? 0.85 : 0.18 + (row % 2) * 0.22), false, 0.2);
    });
  }
  if (!p.bloom && !p.fruiting) return;
  const yaw = 0.9;
  const path = arcPath([0, 0, 0], yaw, h, 0.014, 2, 3);
  const top = path[2];
  const head: Point = [top[0] + Math.sin(yaw) * 0.022, top[1] - 0.004, top[2] + Math.cos(yaw) * 0.022];
  s.tube([...path, [top[0] + Math.sin(yaw) * 0.01, top[1] + 0.006, top[2] + Math.cos(yaw) * 0.01], head], [0.0028, 0.0022], mix(p.stem, vein, 0.3), mix(p.stem, vein, 0.45), 4);
  if (s.far) return s.blob(frame([head[0], head[1] - 0.014, head[2]]), 0.024, 0.02, 0.024, p.flower);
  const down = facing(head, yaw, Math.PI - 0.25);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU;
    s.leaf(on(down, frame([0, 0, 0], a, -0.05)), 0.027, 0.019, mix(p.flower, hex('#5a2028'), 0.4), { outline: 'ovate', segments: 2, arch: -0.5, soft: 0.2 });
    if (p.bloom) s.leaf(on(down, frame([0, 0.004, 0], a + 0.6, 0.25)), 0.038, 0.0165, p.flower, { outline: 'obovate', segments: 3, arch: -1.3, soft: 0.25 });
  }
  // The umbrella-like style that shelters the pollen.
  s.fan(on(down, frame([0, 0.018, 0])), Array.from({ length: 10 }, (_, k) => [(k / 10) * TAU, k % 2 ? 0.0135 : 0.0175]), hex('#b0a860'), hex('#a39a50'), { closed: true, cup: -0.35 });
};

/** Flat rosette of round pads fringed with red, dew-tipped hairs. */
const sundew: Builder = (p) => {
  const { s, h } = p;
  const green = hex('#7f8a48');
  const red = mix(p.leaf, hex('#a8322c'), 0.45);
  const dew = hex('#f0c9b8');
  const n = s.pick(10, 7);
  for (let i = 0; i < n; i++) {
    const yaw = i * GOLDEN;
    const L = 0.016 + (i / n) * 0.016;
    const lift = 0.5 - (i / n) * 0.32;
    const end: Point = [Math.sin(yaw) * L * Math.cos(lift), 0.004 + L * Math.sin(lift), Math.cos(yaw) * L * Math.cos(lift)];
    s.tube([[0, 0.003, 0], end], [0.0011, 0.001], mix(green, red, 0.4), red, 3);
    const R = 0.0058 * (0.8 + 0.3 * (i / n)) * s.pick(1, 1.5);
    const pad = on(frame(end, yaw, lift * 0.6), frame([0, 0, R * 0.85]));
    s.fan(pad, Array.from({ length: s.pick(8, 5) }, (_, k) => [(k / s.pick(8, 5)) * TAU, R]), mix(green, red, 0.45), red, { closed: true, cup: 0.18 });
    if (s.far) continue;
    for (let k = 0; k < 17; k++) {
      const rim = k < 11;
      const a = rim ? (k / 11) * TAU : k * GOLDEN;
      const r = rim ? R * 0.92 : R * 0.5;
      const hair = on(pad, frame([Math.sin(a) * r, 0.0005, Math.cos(a) * r], a, rim ? 0.35 : 1.1));
      const len = rim ? 0.0052 : 0.0034;
      s.spine(hair, len, 0.0008, red, hex('#c8483c'));
      s.leaf(on(hair, frame([0, 0, len * 0.86])), 0.0017, 0.0014, dew, { segments: 1, outline: 'round', arch: 0, fold: 0.4, soft: 0.8 });
    }
  }
  if (p.bloom || p.fruiting) {
    const path = arcPath([0, 0.003, 0], 0.7, h, 0.012, 4, 3);
    s.tube(path, 0.0008, mix(p.stem, red, 0.5), p.stem, 3);
    for (let k = 0; k < s.pick(5, 1); k++) {
      const q = along(path, 1 - k * 0.09);
      if (p.bloom && k === 1) blossom(s, facing([q[0] + 0.003, q[1] + 0.002, q[2]], 1.4, 0.5), 5, 0.0052, 0.0036, p.flower, { segments: 2, pitch: 0.4 });
      else s.blob(frame([q[0] + 0.0025, q[1], q[2]]), 0.0017, 0.003, 0.0017, p.bloom ? mix(green, p.flower, 0.25) : p.fruit);
    }
  }
};

/** Slim sedge stems, each topped with silky tufts. */
const cottonGrass: Builder = (p) => {
  const { s, h } = p;
  const silk = p.bloom || p.fruiting;
  const blades = s.pick(22, 9);
  for (let i = 0; i < blades; i++) s.leaf(frame([s.rand(-0.02, 0.02), 0, s.rand(-0.02, 0.02)], i * GOLDEN, s.rand(1.0, 1.4)), h * s.rand(0.35, 0.65), s.pick(0.0035, 0.007), s.vary(p.leaf, 0.14), { outline: 'needle', segments: 3, arch: s.rand(0.3, 1.1), fold: 0.3 });
  if (!silk) return;
  for (let i = 0; i < 4; i++) {
    const yaw = i * 1.9 + 0.4;
    const path = arcPath([Math.sin(yaw) * 0.01, 0, Math.cos(yaw) * 0.01], yaw, h * s.rand(0.8, 1), 0.05, 3);
    s.tube(path, 0.0011, p.stem, p.stem, 3);
    const top = path[3];
    if (s.far) {
      s.blob(frame([top[0], top[1] + 0.002, top[2]]), 0.0165, 0.02, 0.0165, p.flower, 0, tone(p.flower, 0.85));
      continue;
    }
    s.blob(frame([top[0], top[1] + 0.003, top[2]]), 0.0125, 0.0165, 0.0125, p.flower, 1, tone(p.flower, 0.86));
    for (let k = 0; k < 54; k++) {
      const v = 1 - (2 * (k + 0.5)) / 54;
      s.spine(frame([top[0], top[1] + 0.002, top[2]], k * GOLDEN, Math.asin(v) * 0.9 - 0.12), s.rand(0.0175, 0.0235), 0.0125, tone(p.flower, 0.97), p.flower, 0.75);
    }
    s.spine(frame([top[0], top[1] - 0.006, top[2]], yaw, 0.6), 0.016, 0.003, hex('#6a5a44'));
  }
};

const cardinalFlower: Builder = (p) => {
  const { s, h } = p;
  const path = arcPath([0, 0, 0], 0.8, h, 0.03, 4);
  s.tube(path, [0.0042, 0.002], mix(p.stem, hex('#6a3a38'), 0.3), p.stem, 5);
  alternate(p, path, s.pick(16, 9), 0.05, p.bloom ? 0.6 : 0.95, leafFn(p, 0.125, 0.034, { outline: 'lance', segments: 4, teeth: 0.12, arch: 0.7 }), { pitch: 0.5, taper: 0.55 });
  if (!p.bloom) return;
  const n = s.pick(18, 5);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const q = along(path, 0.66 + t * 0.34);
    const yaw = i * GOLDEN + 0.4;
    if (s.far) {
      s.leaf(frame(q, yaw, 0.35), 0.045, 0.05, p.flower, { outline: 'obovate' });
      continue;
    }
    if (t > 0.78) {
      s.spine(frame(q, yaw, 0.9), 0.022 * (1.3 - t), 0.005, p.flower, tone(p.flower, 0.7));
      continue;
    }
    const c = s.vary(p.flower, 0.08);
    const mouth: Point = [q[0] + Math.sin(yaw) * 0.019, q[1] + 0.012, q[2] + Math.cos(yaw) * 0.019];
    s.tube([q, mouth], [0.0022, 0.0026], tone(c, 0.8), c, 3);
    // Three broad lobes hang below, two narrow ones spread above.
    const face = frame(mouth, yaw, 0);
    for (const k of [-1, 0, 1]) s.leaf(on(face, frame([0, 0, 0], k * 0.75, -0.75)), 0.032, 0.0155, c, { segments: 2, outline: 'oval', arch: 0.4, soft: 0.3 });
    for (const side of [-1, 1]) s.leaf(on(face, frame([0, 0, 0], side * 1.25, 0.5)), 0.029, 0.007, c, { segments: 1, outline: 'lance', soft: 0.3 });
    s.spine(on(face, frame([0, 0.001, 0], 0, 0.95)), 0.017, 0.002, tone(c, 0.75), hex('#8a8a90'));
  }
};

const joePyeWeed: Builder = (p) => {
  const { s, h } = p;
  const purple = hex('#6b4a5a');
  for (let k = 0; k < 2; k++) {
    const yaw0 = k * 2.7;
    const H = h * (k ? 0.82 : 1);
    const path = arcPath([k * 0.06, 0, k * 0.04], yaw0, H * 0.93, 0.06, 4);
    s.tube(path, [0.006, 0.0035], mix(p.stem, purple, 0.55), mix(p.stem, purple, 0.35), 5);
    const leaf = leafFn(p, 0.19, 0.056, { outline: 'lance', segments: 3, arch: 0.75, fold: 0.18 });
    const tiers = s.pick(5, 3);
    for (let i = 0; i < tiers; i++) {
      const at = along(path, 0.24 + (i / tiers) * 0.72);
      whorl(p, at[1], 4, leaf, { at, pitch: 0.22, yaw: i * 0.7 });
    }
    const top = path[4];
    if (p.stage === 'leaf') continue;
    const color = p.bloom ? p.flower : p.stage === 'winter' ? DRY : p.fruit;
    if (s.far) {
      s.blob(frame([top[0], top[1] + 0.03, top[2]]), 0.13, 0.07, 0.13, color);
      continue;
    }
    // Rounded head of many small dusty clusters.
    for (let i = 0; i < 13; i++) {
      const t = Math.sqrt((i + 0.4) / 13);
      const a = i * GOLDEN;
      const q: Point = [top[0] + Math.sin(a) * t * 0.115, top[1] + 0.095 * (1 - t * t * 0.75) + s.rand(-0.006, 0.006), top[2] + Math.cos(a) * t * 0.115];
      if (i % 3 === 0) s.tube([top, q], 0.0014, mix(p.stem, purple, 0.4), p.stem, 2);
      const c = s.vary(color, 0.13);
      s.blob(frame(q, i), 0.036, 0.026, 0.036, c, 0, tone(c, 0.68));
      for (let j = 0; j < 4; j++) s.spine(frame(q, j * 1.6 + i, 0.75), 0.043, 0.017, c, mix(c, WHITE, 0.25));
    }
  }
};

const aster: Builder = (p) => {
  const { s, h } = p;
  for (let k = 0; k < s.pick(3, 2); k++) {
    const yaw0 = k * 2.1 + 0.5;
    const path = arcPath([Math.sin(yaw0) * 0.03, 0, Math.cos(yaw0) * 0.03], yaw0, h * [0.95, 0.85, 0.74][k], 0.12, 3);
    s.tube(path, [0.004, 0.002], mix(p.stem, hex('#5a4438'), 0.4), p.stem, 4);
    alternate(p, path, s.pick(24, 8), 0.1, 0.95, leafFn(p, 0.095, s.pick(0.021, 0.034), { outline: 'lance', segments: 1, arch: 0.5 }), { pitch: 0.45, taper: 0.5 });
    const show = p.bloom || p.stage === 'fruit' || p.stage === 'autumn' || p.stage === 'winter';
    if (!show) continue;
    for (let i = 0; i < s.pick(5, 2); i++) {
      const q = along(path, 0.99 - (i % 5) * 0.05);
      const a = i * GOLDEN + k;
      const reach = i === 0 ? 0 : 0.035 + (i % 3) * 0.022;
      const tip: Point = [q[0] + Math.sin(a) * reach, q[1] + 0.035 + (i % 2) * 0.012, q[2] + Math.cos(a) * reach];
      if (!s.far) s.tube([q, tip], 0.0012, p.stem, p.stem, 2);
      if (!p.bloom) {
        s.blob(frame(tip), 0.008, 0.007, 0.008, p.fruit);
        continue;
      }
      const head = facing(tip, a, 0.45);
      if (s.far) {
        s.fan(head, Array.from({ length: 5 }, (_, j) => [(j / 5) * TAU, 0.025]), hex('#c99a3a'), p.flower, { closed: true });
        continue;
      }
      const c = s.vary(p.flower, 0.1);
      for (let j = 0; j < 13; j++) s.leaf(on(head, frame([0, 0, 0], (j / 13) * TAU + s.rand(-0.06, 0.06), 0.16)), 0.0265, 0.0072, c, { segments: 1, outline: 'obovate', arch: 0.1, fold: 0 });
      s.lathe(on(head, frame([0, 0.001, 0])), [[0, 0.004], [0.0066, 0.0016]], 6, (row) => (row ? hex('#b8842e') : hex('#cfa03c')));
    }
  }
};

const goldenrod: Builder = (p) => {
  const { s, h } = p;
  for (let k = 0; k < s.pick(3, 2); k++) {
    const yaw0 = k * 2.1 + 0.3;
    const path = arcPath([Math.sin(yaw0) * 0.03, 0, Math.cos(yaw0) * 0.03], yaw0, h * [0.98, 0.86, 0.76][k], 0.12, 3, 2.6);
    s.tube(path, [0.0036, 0.0014], p.stem, p.stem, 3);
    alternate(p, path, s.pick(20, 7), 0.12, 0.76, leafFn(p, 0.125, s.pick(0.0225, 0.036), { outline: 'lance', segments: 1, arch: 0.6 }), { pitch: 0.5, taper: 0.45 });
    if (p.stage === 'leaf') continue;
    const color = p.bloom ? p.flower : p.fruit;
    // One-sided sprays curve out and down, longest at the foot of the pyramid.
    for (let i = 0; i < s.pick(9, 5); i++) {
      const t = i / s.pick(9, 5);
      const at = along(path, 0.74 + t * 0.26);
      const yaw = i * GOLDEN;
      const L = 0.125 * (1 - t * 0.78);
      if (s.far) {
        s.leaf(frame(at, yaw, 0.5), L * 1.15, 0.035, color, { arch: 1.3, outline: 'lance' });
        continue;
      }
      const spray: Point[] = [0, 0.34, 0.67, 1].map((u) => [at[0] + Math.sin(yaw) * L * u, at[1] + L * (0.62 * u - 0.72 * u * u), at[2] + Math.cos(yaw) * L * u]);
      const beads = Math.round(7 * (1 - t * 0.55));
      for (let j = 0; j < beads; j++) {
        const q = along(spray, 0.18 + (j / beads) * 0.82);
        const c = s.vary(color, 0.14);
        for (const side of [0, 1]) s.leaf(frame([q[0], q[1] - 0.001, q[2]], yaw + (side ? 0.9 : -0.9) + s.rand(-0.4, 0.4), 0.6), 0.024, 0.02, c, { segments: 1, outline: 'round', arch: 0, soft: 0.6 });
      }
    }
  }
};

const cinquefoil: Builder = (p) => {
  const { s } = p;
  const gray = mix(p.leaf, hex('#98a088'), 0.3);
  patch(p, 5, 0.032, (i) => {
    for (let k = 0; k < s.pick(4, 1); k++) {
      const yaw = k * GOLDEN * 1.1;
      const at = frame([Math.sin(yaw) * 0.006, 0.006, Math.cos(yaw) * 0.006], yaw, 0.35);
      const c = s.vary(gray, 0.12);
      for (let j = -1; j <= 1; j++) {
        const m = on(at, frame([0, 0, 0.003], j * 0.95));
        if (s.far) s.leaf(m, 0.013, 0.011, c, { outline: 'obovate' });
        else s.fan(on(m, frame([0, 0, 0.004])), [[-2.8, 0.004], [-0.9, 0.0048], [-0.55, 0.0068], [-0.28, 0.0055], [0, 0.0076], [0.28, 0.0055], [0.55, 0.0068], [0.9, 0.0048], [2.8, 0.004]], mix(c, hex('#c0c8a8'), 0.25), c, { cup: 0.15 });
      }
    }
    if (p.bloom && i < s.pick(4, 3)) blossom(s, facing([0.003, 0.018, 0.002], i, 0.25), 5, 0.0068, 0.0078, p.flower, { outline: 'round', segments: 3, pitch: 0.25, eye: hex('#b8902a'), eyeR: 0.0014 });
  });
};

const marshMarigold: Builder = (p) => {
  const { s, h } = p;
  const n = s.pick(11, 6);
  for (let i = 0; i < n; i++) {
    const yaw = i * GOLDEN;
    const outer = i / n;
    const path = arcPath([Math.sin(yaw) * 0.012, 0, Math.cos(yaw) * 0.012], yaw, h * (0.62 - outer * 0.3) * s.rand(0.85, 1.1), 0.05 + outer * 0.09, 2, 1.4);
    s.tube(path, 0.0026, p.stem, p.stem, 4);
    const R = 0.052 * s.rand(0.8, 1.15);
    const c = s.vary(p.leaf, 0.1);
    const ring = s.pick([-2.75, -2.3, -1.7, -1.1, -0.55, 0, 0.55, 1.1, 1.7, 2.3, 2.75], [-2.6, -1.3, 0, 1.3, 2.6]);
    s.fan(on(frame(path[2], yaw, 0.2), frame([0, 0, 0.006])), ring.map((a, k) => [a, R * (0.86 + 0.14 * Math.abs(Math.sin(a / 1.5)) + (k % 2) * 0.03)]), mix(c, hex('#b8cf98'), 0.35), (k) => (k % 2 ? c : tone(c, 0.9)), { cup: 0.12 });
  }
  if (!p.bloom) return;
  for (let i = 0; i < s.pick(6, 3); i++) {
    const yaw = i * GOLDEN + 0.6;
    const path = arcPath([0, 0, 0], yaw, h * s.rand(0.75, 1), 0.03 + (i % 4) * 0.022, 2, 1.3);
    s.tube(path, 0.0018, p.stem, p.stem, 3);
    const head = facing(path[2], yaw, 0.35);
    blossom(s, head, p.r.petals ?? 5, 0.0205, 0.0185, p.flower, { pitch: 0.38, arch: 0.5, segments: 3, outline: 'round', eye: hex('#b89a28'), eyeR: 0.004 });
    if (!s.far) for (let k = 0; k < 7; k++) s.spine(on(head, frame([0, 0.001, 0], k * GOLDEN, 0.75)), 0.0085, 0.0022, hex('#c9a02c'), hex('#dcb840'));
  }
};

/** Stiff tuft of sedge blades with short dark spikes. */
const sedge: Builder = (p) => {
  const { s, h } = p;
  for (let i = 0; i < s.pick(46, 18); i++) {
    const yaw = i * GOLDEN;
    const r = 0.055 * Math.sqrt(i / s.pick(46, 18));
    const old = i % 7 === 0 && p.stage !== 'bloom' ? DRY : p.leaf;
    s.leaf(frame([Math.sin(yaw) * r, 0, Math.cos(yaw) * r], yaw + s.rand(-0.5, 0.5), 1.42 - (r / 0.055) * 0.38), h * s.rand(0.65, 1.05), s.pick(0.0048, 0.009), s.vary(old, 0.12), { outline: 'needle', segments: 3, arch: s.rand(0.3, 0.95), fold: 0.35 });
  }
  if (!p.bloom && !p.fruiting) return;
  for (let i = 0; i < s.pick(6, 3); i++) {
    const yaw = i * 2.1;
    const path = arcPath([Math.sin(yaw) * 0.018, 0, Math.cos(yaw) * 0.018], yaw, h * s.rand(0.8, 1.05), 0.02, 2);
    s.tube(path, 0.0009, p.stem, p.stem, 3);
    const dark = p.bloom ? p.flower : p.fruit;
    for (const t of s.pick([1, 0.86, 0.74], [1])) {
      const q = along(path, t);
      s.blob(frame([q[0], q[1], q[2]]), 0.0026, 0.0085, 0.0026, dark, 0);
    }
  }
};

/** Tight evergreen cushion of tiny rosettes. */
const diapensia: Builder = (p) => {
  const { s, h } = p;
  const R = 0.095;
  const H = h * 0.62;
  const at = (t: number, a: number): Point => [Math.sin(a) * R * t, H * Math.sqrt(Math.max(0, 1 - t * t * 0.96)), Math.cos(a) * R * t];
  s.lathe(frame([0, 0, 0]), [[0, H * 0.94], [R * 0.55, H * 0.8], [R * 0.86, H * 0.45], [R * 0.98, 0]], s.pick(10, 5), () => tone(p.leaf, 0.6));
  const n = s.pick(42, 6);
  for (let i = 0; i < n; i++) {
    const t = Math.sqrt((i + 0.5) / n) * 0.97;
    const a = i * GOLDEN;
    const c = s.vary(p.leaf, 0.16);
    const m = facing(at(t, a), a, t * 0.95);
    const k = s.pick(5, 2);
    for (let j = 0; j < k; j++) s.leaf(on(m, frame([0, -0.001, 0], (j / k) * TAU + i, 0.55)), s.pick(0.019, 0.036), s.pick(0.0105, 0.026), c, { segments: 1, outline: 'obovate', arch: 0.5, fold: 0.25 });
  }
  if (p.bloom) {
    for (let i = 0; i < s.pick(6, 2); i++) {
      const t = Math.sqrt((i + 0.6) / 7) * 0.85;
      const a = i * GOLDEN + 1;
      const q = at(t, a);
      const tip: Point = [q[0] * 1.06, q[1] + 0.02, q[2] * 1.06];
      s.tube([q, tip], 0.0009, hex('#7a4a3c'), hex('#8a5a48'), 3);
      blossom(s, facing(tip, a, 0.4), 5, 0.0105, 0.0112, p.flower, { pitch: 0.55, arch: 0.9, outline: 'round', segments: s.pick(3, 1), eye: hex('#cdb858'), eyeR: 0.002 });
    }
  }
};

const mountainCranberry: Builder = (p) => {
  const { s, h } = p;
  patch(p, s.pick(12, 6), 0.1, (i) => {
    const yaw = s.rand(0, TAU);
    const H = h * s.rand(0.55, 0.9);
    const path = arcPath([0, 0, 0], yaw, H, 0.02, 2);
    if (!s.far) s.tube(path, 0.0011, hex('#7a5a40'), p.stem, 2);
    alternate(p, path, s.pick(9, 4), 0.2, 1, leafFn(p, s.pick(0.0155, 0.034), s.pick(0.0092, 0.02), { outline: 'obovate', segments: s.pick(2, 1), arch: 0.5, fold: 0.15 }, p.leaf, 0.14), { pitch: 0.4, taper: 0.1 });
    if (p.bloom && i % s.pick(2, 4) === 0) for (let k = 0; k < s.pick(3, 1); k++) s.blob(facing([path[2][0] + Math.sin(k * 2) * 0.005, path[2][1], path[2][2] + Math.cos(k * 2) * 0.005], k * 2, 0.5), 0.0032, 0.0046, 0.0032, mix(p.flower, WHITE, 0.25), 0, p.flower);
    if (p.fruiting && i % s.pick(2, 4) === 0) for (let k = 0; k < s.pick(2, 1); k++) s.blob(frame([path[2][0] + k * 0.008 - 0.004, path[2][1] - 0.004, path[2][2] + 0.005]), 0.0046, 0.0046, 0.0046, p.fruit);
  });
};

export const HERBS: Record<string, Builder> = {
  red_trillium: trillium(true),
  painted_trillium: trillium(false),
  trout_lily: troutLily,
  spring_beauty: springBeauty,
  bloodroot,
  dutchmans_breeches: dutchmansBreeches,
  wild_ginger: wildGinger,
  blue_cohosh: blueCohosh,
  bunchberry,
  bluebead_lily: bluebeadLily,
  starflower,
  goldthread,
  canada_mayflower: canadaMayflower,
  pink_ladys_slipper: ladysSlipper,
  wood_sorrel: woodSorrel,
  indian_cucumber_root: cucumberRoot,
  jack_in_the_pulpit: jackInThePulpit,
  partridgeberry,
  twinflower,
  ghost_pipe: ghostPipe,
  pitcher_plant: pitcherPlant,
  round_leaved_sundew: sundew,
  cotton_grass: cottonGrass,
  cardinal_flower: cardinalFlower,
  joe_pye_weed: joePyeWeed,
  new_england_aster: aster,
  canada_goldenrod: goldenrod,
  diapensia,
  mountain_cranberry: mountainCranberry,
  bigelows_sedge: sedge,
  robbins_cinquefoil: cinquefoil,
  marsh_marigold: marshMarigold,
};

const OUTLINE_OF: Record<string, Outline> = { oval: 'oval', heart: 'heart', needle: 'needle', lance: 'lance', round: 'round', strap: 'strap', palmate: 'round', three_lobed: 'obovate', frond: 'lance', scale: 'ovate', none: 'oval' };
/** Leaf width as a fraction of its length. */
const ASPECT: Record<string, number> = { oval: 0.5, heart: 0.85, needle: 0.06, lance: 0.24, round: 0.95, strap: 0.12, palmate: 1, three_lobed: 0.8, frond: 0.3, scale: 0.5, none: 0.4 };

function genericFlower(p: Plant, at: Point): void {
  const { s, r } = p;
  if (!p.bloom) {
    if (p.fruiting) berries(p, at, 4, 0.01, 0.004);
    return;
  }
  const size = Math.min(0.02, 0.006 + p.h * 0.03);
  switch (r.flowerShape) {
    case 'none':
      return;
    case 'spike':
      for (let i = 0; i < s.pick(16, 3); i++) blossomFleck(s, facing([at[0], at[1] - (i / s.pick(16, 3)) * p.h * 0.25, at[2]], i * GOLDEN, 1), size * 0.5, s.vary(p.flower));
      return;
    case 'umbel':
    case 'cluster':
    case 'ball':
      return dome(p, frame(at), size * 2, size, 14, size * 0.4, p.flower);
    case 'bell':
      return bell(s, facing(at, 0.6, 2.3), size * 1.5, size * 0.6, p.flower);
    default:
      return blossom(s, facing(at, 0.6, 0.35), r.petals ?? (r.flowerShape === 'daisy' ? 14 : 5), size, r.flowerShape === 'daisy' ? size * 0.25 : size * 0.65, p.flower, { eye: hex('#c9a040'), segments: 2 });
  }
}

/** Any wildflower without a portrait of its own, drawn from its record alone. */
export const genericHerb: Builder = (p) => {
  const { s, r, h } = p;
  const shape = r.leafShape;
  const style: LeafStyle = { outline: OUTLINE_OF[shape], segments: 4, arch: 0.6, ribs: shape === 'oval' || shape === 'strap' ? 2 : 1 };
  const L = Math.min(0.22, Math.max(0.012, h * (r.form === 'stalk' ? 0.16 : 0.45)));
  const leaf = leafFn(p, L, L * ASPECT[shape], style);
  const path = arcPath([0, 0, 0], 0.5, h * 0.96, h * 0.05, 3);
  if (r.form === 'carpet' || r.form === 'vine') {
    trailing(p, s.pick(6, 4), 0.16, s.pick(6, 3), leafFn(p, s.pick(0.018, 0.034), s.pick(0.018, 0.034) * ASPECT[shape], { ...style, segments: 3 }), (at, _yaw, run, i) => {
      if (i === 2 && run % 2 === 0) genericFlower(p, [at[0], at[1] + h * 0.7, at[2]]);
    });
    return;
  }
  if (r.form === 'rosette') whorl(p, 0.004, s.pick(7, 6), leaf, { pitch: 0.5 });
  else if (r.form === 'whorl') {
    s.tube([[0, 0, 0], [0, h * 0.65, 0]], 0.0018, p.stem, p.stem, 4);
    whorl(p, h * 0.65, 5, leaf, { pitch: 0.15 });
  } else alternate(p, path, s.pick(14, 8), 0.1, 0.85, leaf, { pitch: 0.45 });
  if (p.bloom || p.fruiting || r.form === 'stalk') {
    s.tube(path, [0.0022, 0.0014], p.stem, p.stem, 4);
    genericFlower(p, path[3]);
  }
};
