/** Field sketches of amphibians, reptiles, fish, insects and other small animals. */
import type { FaunaRecord } from '../../../nature/types';
import { INK, dark, light, mix, type Joint, type P, type Pen, type Pt } from './pen';

export type SmallPlan =
  | 'frog' | 'salamander' | 'turtle' | 'snake' | 'fish' | 'butterfly' | 'dragonfly' | 'beetle' | 'bee' | 'strider'
  | 'shrimp' | 'spider' | 'mayfly' | 'nymph' | 'larva' | 'case';

const mirror = (pts: readonly P[], cx: number, s: number): P[] => pts.map(([x, y, c]) => (c ? [cx + s * x, y, c] : [cx + s * x, y]) as P);

/* ---------- amphibians and reptiles ---------- */

function frog(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const t = r.id;
  const wood = /wood/.test(t);
  const peeper = /peeper/.test(t);
  const tree = /tree/.test(t) || peeper;
  const toad = /toad/.test(t);
  const green = /green|bull|mink/.test(t);
  pen.ground(240, 60, 340);
  const limb = (j: Joint[], c = main) => {
    const poly = pen.limb(j, c, { openTop: false, line: 1.2 });
    pen.detail(() => pen.clip(poly, () => {
      for (let i = 0; i < 5; i++) {
        const a = j[Math.min(j.length - 1, Math.floor((i / 5) * (j.length - 1)))];
        const b = j[Math.min(j.length - 1, Math.floor((i / 5) * (j.length - 1)) + 1)];
        const k = ((i / 5) * (j.length - 1)) % 1;
        const x = a[0] + (b[0] - a[0]) * k;
        const y = a[1] + (b[1] - a[1]) * k;
        pen.ink([[x - 4, y - 14], [x, y], [x + 4, y + 14]], 5, dark(main, 0.45), 0.38);
      }
    }));
    return poly;
  };
  const toes = (x: number, y: number, s: number, dirs: Pt[]) => {
    for (const [dx, dy] of dirs) {
      pen.ink([[x, y], [x + dx * s * 0.6, y + dy * s * 0.5], [x + dx * s, y + dy * s]], 4, INK, 0.85);
      pen.ink([[x, y], [x + dx * s * 0.6, y + dy * s * 0.5], [x + dx * s, y + dy * s]], 2.8, light(main, 0.12), 1);
      if (tree) pen.shape(pen.ellipse(x + dx * s, y + dy * s, 3.8, 3.2, 0, 10), light(main, 0.15), { line: 0.9 });
    }
  };
  // Far foreleg.
  limb([[158, 190, 9], [162, 214, 6.4], [152, 234, 5]], dark(main, 0.22));
  toes(152, 234, 1, [[-15, 3], [-10, 7], [2, 8]]);

  const body = pen.curve(
    [[66, 146], [74, 134], [92, 124], [106, 112], [120, 110], [132, 120], [160, 122], [200, 138], [244, 164], [278, 196], [288, 216], [272, 230], [228, 236], [184, 234], [146, 218], [118, 196], [94, 176], [74, 162]],
    true,
  );
  pen.wash(body, main, { shade: 0.2 });
  pen.detail(() => pen.clip(body, () => {
    pen.fill(pen.curve([[62, 152], [94, 158], [122, 172], [150, 196], [196, 214], [280, 222], [280, 250], [120, 250]], true), second, 0.95);
    if (green) {
      pen.blush(84, 144, 26, 16, accent, 0.9, 0.3);
      pen.blush(104, 166, 22, 9, '#d8c65c', 0.6, 0.4);
    }
    // Back markings.
    if (peeper) {
      pen.ink(pen.curve([[134, 124], [176, 158], [236, 196]]), 5, accent, 0.8);
      pen.ink(pen.curve([[214, 142], [190, 160], [160, 184]]), 5, accent, 0.8);
      pen.ink([[96, 124], [112, 128], [128, 126]], 4, accent, 0.7);
    } else if (!wood) {
      for (let i = 0; i < 12; i++) {
        const x = pen.range(130, 262);
        const y = 126 + (x - 130) * 0.5 + pen.range(2, 40);
        pen.fill(pen.curve([[x - 9, y], [x - 2, y - 6], [x + 8, y - 2], [x + 9, y + 5], [x, y + 7]], true), dark(main, 0.5), tree ? 0.55 : 0.35);
      }
    }
    if (tree && !peeper) pen.blush(262, 226, 28, 10, accent, 0.8);
    if (wood) {
      pen.fill(pen.curve([[66, 146], [90, 134], [114, 134], [138, 150], [146, 168], [126, 166], [104, 152], [82, 150]], true), accent, 0.95);
      pen.ink(pen.curve([[68, 154], [92, 158], [116, 170], [138, 184]]), 4, '#f3ecdc', 0.95);
    }
    if (toad || (tree && !peeper)) for (let i = 0; i < 46; i++) pen.shape(pen.ellipse(pen.range(110, 270), pen.range(122, 214), 2.4, 2, 0, 8), light(main, 0.2), { line: 0.6 });
    pen.stipple(body, 90, dark(main, 0.55), 0.5, 1.2, 0.35);
  }));
  pen.outline(body, 1.5);
  // Ridge down the back in true frogs.
  if (wood || green) {
    pen.ink(pen.curve([[134, 130], [180, 144], [226, 166], [green ? 236 : 268, green ? 172 : 194]]), 4, light(main, 0.3), 0.9);
    pen.ink(pen.curve([[134, 133], [180, 147], [226, 169], [green ? 236 : 268, green ? 175 : 197]]), 1, INK, 0.6);
  }
  // Eardrum.
  if (!tree) {
    const drum = pen.shape(pen.ellipse(132, 154, green ? 11 : 6.5, green ? 11.5 : 6.5), wood ? dark(accent, 0.1) : mix(main, second, 0.25), { line: 1 });
    pen.detail(() => pen.clip(drum, () => pen.dot(132, 154, 2.5, dark(main, 0.4), 0.5)));
  }

  // Folded hind leg.
  const thigh = pen.shape([[276, 206], [262, 184], [232, 178], [196, 192], [184, 206], [198, 220], [240, 226], [272, 224]], main, { line: 1.3 });
  pen.detail(() => pen.clip(thigh, () => { for (let i = 0; i < 4; i++) pen.ink([[204 + i * 20, 176], [208 + i * 20, 200], [204 + i * 20, 228]], 7, dark(main, 0.5), 0.4); }));
  limb([[196, 212, 9], [236, 228, 8.4], [276, 232, 5.4]]);
  limb([[278, 232, 5], [246, 240, 5], [212, 241, 4]]);
  toes(212, 241, 1.25, [[-26, -2], [-28, 4], [-16, 8], [-4, 8]]);
  limb([[136, 196, 10], [128, 218, 7], [116, 234, 5]]);
  toes(116, 235, 1.05, [[-18, 0], [-16, 6], [-6, 9], [6, 7]]);

  // Eye raised above the skull.
  pen.shape(pen.ellipse(112, 122, 14, 13.5), wood ? mix(main, accent, 0.4) : main, { line: 1.3 });
  pen.detail(() => {
    pen.fill(pen.ellipse(110, 122, 9.6, 9.4), '#c69a4a', 1);
    pen.fill(pen.ellipse(109, 122, 7.4, 5), '#14100d', 1);
    pen.dot(105, 119, 2.1, '#fffaf0', 0.95);
    pen.outline(pen.ellipse(110, 122, 9.6, 9.4), 0.9, INK, 0.8);
    pen.dot(74, 142, 1.5);
    pen.ink(pen.curve([[67, 152], [90, 156], [114, 164], [132, 174]]), 1.3, INK, 0.85);
    if (tree && !peeper) pen.fill(pen.curve([[100, 138], [114, 138], [116, 150], [102, 150]], true), '#efe9d8', 0.9);
  });
}

function salamander(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const spotted = /spotted/.test(r.id);
  const newt = /newt|eft/.test(r.id);
  const fat = spotted ? 1.25 : newt ? 0.95 : 0.8;
  const skin = newt ? accent : main;
  // Spine in plan view, head upper left, tail sweeping right.
  const spine: Joint[] = [[84, 110, 7], [98, 112, 17 * fat], [114, 118, 18 * fat], [132, 128, 13 * fat], [160, 146, 17 * fat], [192, 158, 18.5 * fat], [222, 158, 16 * fat], [244, 150, 12 * fat], [274, 136, 9.4 * fat], [306, 130, 7 * fat], [336, 138, 4.6 * fat], [360, 156, 1.4]];
  const leg = (x: number, y: number, dx: number, dy: number, bend: number) => {
    const k: Pt = [x + dx * 0.55 + bend, y + dy * 0.5];
    const f: Pt = [x + dx, y + dy];
    const w = spotted ? 7.4 : newt ? 4.8 : 4;
    pen.limb([[x, y, w * 1.15], [k[0], k[1], w], [f[0], f[1], w * 0.72]], skin, { openTop: false, line: 1.1 });
    for (const a of [-0.7, -0.2, 0.3, 0.8]) {
      const d = Math.atan2(dy, dx) + a - Math.sign(dy) * 0.25;
      pen.ink([f, [f[0] + Math.cos(d) * 6, f[1] + Math.sin(d) * 6], [f[0] + Math.cos(d) * 12, f[1] + Math.sin(d) * 12]], w * 0.45, dark(skin, 0.15), 1);
    }
  };
  leg(146, 122, 20, -36, 10);
  leg(134, 148, -26, 36, 4);
  leg(236, 142, 26, -34, -12);
  leg(226, 170, 14, 40, 16);
  const body = pen.limb(spine, skin, { openTop: false, line: 1.5, shade: 0.35, glow: 0.45 });
  pen.detail(() => pen.clip(body, () => {
    // Costal grooves.
    if (!newt) for (let i = 0; i < 9; i++) pen.ink(pen.curve([[156 + i * 9.5, 126 + i * 1.6], [159 + i * 9.5, 150 + i * 1.2], [154 + i * 9.5, 178 + i * 0.4]]), 1, dark(skin, 0.6), 0.45);
    if (spotted) {
      const dots: Array<[number, number, number]> = [[96, 104, 4.6], [100, 122, 4.4], [118, 110, 5], [118, 130, 4.6], [142, 128, 6], [150, 150, 6.4], [168, 138, 6.8], [178, 164, 6.8], [198, 148, 7.2], [208, 170, 6.6], [226, 148, 6.6], [238, 160, 5.8], [250, 142, 5.4], [268, 142, 5], [284, 130, 4.6], [304, 132, 4], [324, 134, 3.4]];
      for (const [x, y, s] of dots) {
        pen.fill(pen.ellipse(x, y, s, s * 0.92, x, 14), accent, 1);
        pen.outline(pen.ellipse(x, y, s, s * 0.92, x, 14), 0.8, dark(accent, 0.6), 0.7);
      }
    } else if (newt) {
      for (const [x, y] of [[130, 120], [152, 132], [174, 144], [198, 148], [222, 148], [246, 142], [140, 136], [166, 156], [192, 168], [218, 168]] as Pt[]) {
        pen.fill(pen.ellipse(x, y, 4.4, 4.2), '#2a1712', 0.95);
        pen.fill(pen.ellipse(x, y, 2.6, 2.4), '#b3261c', 1);
      }
      pen.stipple(body, 90, dark(skin, 0.6), 0.6, 1.2, 0.4);
    } else {
      // The broad red stripe from neck to tail, over salt-and-pepper sides.
      pen.wash(pen.limb([[96, 112, 8], [130, 127, 7], [160, 145, 10], [192, 157, 11.5], [222, 157, 9.6], [244, 149, 7.4], [274, 135, 6], [306, 129, 4.6], [340, 140, 2]], accent, { line: 0 }), accent, { alpha: 0.5, edge: 0.3 });
      pen.stipple(body, 130, light(second, 0.4), 0.5, 1.1, 0.75);
    }
  }));
  pen.outline(body, 1.4);
  pen.detail(() => {
    for (const [x, y] of [[92, 100 - (fat - 1) * 12], [87, 122 + (fat - 1) * 8]] as Pt[]) pen.eye(x, y, spotted ? 4.2 : 3.4);
    pen.ink(pen.curve([[112, 134 + fat * 1.5], [118, 126], [116, 106 - fat]]), 1, INK, 0.4);
  });
}

function turtle(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const painted = /painted/.test(r.id);
  const limbColor = painted ? '#3a3c30' : mix(accent, main, 0.2);
  pen.ground(240, 60, 340);
  pen.limb([[172, 194, 16], [160, 220, 11], [150, 238, 9]], dark(limbColor, 0.35), { openTop: false });
  pen.limb([[270, 194, 15], [276, 220, 10], [268, 238, 8]], dark(limbColor, 0.35), { openTop: false });
  pen.limb([[304, 200, 9], [330, 214, 6], [352, 226, 1.5]], limbColor, { openTop: false });
  const neck = pen.limb([[146, 176, 20], [122, 160, 14], [104, 148, 12]], limbColor, { openTop: false, line: 1.2 });
  pen.detail(() => pen.clip(neck, () => { for (let i = 0; i < 5; i++) pen.ink(pen.curve([[112 + i * 8, 134 + i * 4], [116 + i * 8, 154 + i * 5], [108 + i * 8, 176 + i * 4]]), 1, INK, 0.4); }));
  const head = pen.shape([[62, 142], [68, 128], [84, 120], [104, 122], [118, 134], [116, 150], [98, 160], [78, 158], [64, 152]], dark(main, 0.6), { line: 1.4, glow: 0.6 });
  pen.detail(() => {
    pen.clip(head, () => {
      if (painted) for (const y of [128, 142, 154]) pen.ink(pen.curve([[62, y + 6], [88, y], [120, y + 4]]), 3, '#dcb83c', 0.95);
      else pen.blush(96, 160, 26, 8, accent, 0.9);
    });
    pen.fill(pen.ellipse(82, 134, 5.4, 5), '#c8a24a', 1);
    pen.eye(82, 134, 3.4);
    pen.ink(pen.curve([[63, 147], [78, 149], [96, 144]]), 1.2, INK, 0.85);
    pen.dot(66, 138, 1.2);
  });
  // Plastron edge, then the carapace with its ringed plates.
  pen.shape([[142, 196], [180, 206], [250, 208], [308, 198], [300, 214], [250, 220], [180, 218], [146, 208]], second, { line: 1.2 });
  const shell = pen.curve([[132, 190], [138, 162], [164, 128], [204, 108], [248, 108], [288, 132], [314, 168], [324, 194], [306, 202], [250, 206], [190, 204], [146, 198]], true);
  pen.wash(shell, main, { shade: 0.35, glow: 0.5 });
  pen.detail(() => pen.clip(shell, () => {
    const plates: P[][] = [
      [[164, 132, 1], [196, 112, 1], [206, 142, 1], [188, 168, 1], [152, 164, 1]],
      [[196, 112, 1], [248, 108, 1], [252, 138, 1], [206, 142, 1]],
      [[248, 108, 1], [288, 130, 1], [286, 156, 1], [252, 138, 1]],
      [[206, 142, 1], [252, 138, 1], [262, 170, 1], [226, 184, 1], [188, 168, 1]],
      [[252, 138, 1], [286, 156, 1], [312, 176, 1], [294, 184, 1], [262, 170, 1]],
    ];
    for (const p of plates) {
      const cx = p.reduce((s, q) => s + q[0], 0) / p.length;
      const cy = p.reduce((s, q) => s + q[1], 0) / p.length;
      const poly = pen.curve(p, true);
      pen.outline(poly, painted ? 3 : 1.6, painted ? '#a5a376' : INK, 0.8);
      if (painted) continue;
      for (const k of [0.8, 0.62, 0.45, 0.28]) pen.outline(poly.map(([x, y]) => [cx + (x - cx) * k, cy - 3 + (y - cy) * k] as Pt), 0.9, k > 0.5 ? dark(main, 0.6) : light(second, 0.1), 0.65);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 6.28;
        pen.ink([[cx, cy - 3], [cx + Math.cos(a) * 14, cy - 3 + Math.sin(a) * 9], [cx + Math.cos(a) * 26, cy - 3 + Math.sin(a) * 16]], 1, light(second, 0.05), 0.55);
      }
    }
    pen.ink(pen.curve([[134, 182], [180, 182], [226, 186], [290, 186], [322, 184]]), 1.5, INK, 0.75);
    for (let i = 0; i < 11; i++) pen.line(146 + i * 16, 183, 142 + i * 17, 206, painted ? 6 : 1.2, painted ? accent : INK, painted ? 0.9 : 0.65);
  }));
  pen.outline(shell, 1.7);
  for (const [x, dir] of [[160, -1], [286, 1]] as Pt[]) {
    const leg = pen.limb([[x, 200, 16], [x + dir * 10, 220, 12], [x + dir * 12, 238, 11]], limbColor, { openTop: false, line: 1.3 });
    pen.detail(() => {
      if (painted) pen.clip(leg, () => pen.ink(pen.curve([[x - 4, 200], [x + dir * 8, 220], [x + dir * 10, 240]]), 4, accent, 0.95));
      else pen.clip(leg, () => { for (let i = 0; i < 22; i++) pen.outline(pen.ellipse(x + dir * 6 + pen.jit(18), 200 + pen.range(0, 40), 3.4, 2.6, 0, 7), 0.7, dark(limbColor, 0.6), 0.6); });
      for (const d of [-9, -3, 3, 9]) pen.ink([[x + dir * 12 + d, 236], [x + dir * 12 + d - 2, 241], [x + dir * 12 + d - 4, 245]], 2.4, INK, 0.9);
    });
  }
}

function snake(pen: Pen, r: FaunaRecord): void {
  const { main, accent } = r.colors;
  pen.ground(236, 50, 350);
  // One continuous sinuous body, drawn from the far coil forward.
  const path = pen.curve([[352, 226], [330, 206], [296, 200], [262, 214], [230, 232], [190, 230], [172, 206], [190, 180], [232, 170], [276, 168], [304, 148], [292, 120], [254, 110], [212, 118], [172, 138], [136, 142], [108, 126], [92, 106]]);
  const n = path.length;
  const w = (t: number) => (t < 0.45 ? 1 + 10.5 * Math.pow(t / 0.45, 0.8) : t < 0.86 ? 11.5 : 11.5 - (t - 0.86) * 36);
  const ribbon = (a: number, b: number, off: number, half: (t: number) => number): Pt[] => {
    const l: Pt[] = [];
    const rr: Pt[] = [];
    for (let i = Math.floor(a * n); i < Math.min(n, Math.ceil(b * n)); i++) {
      const p = path[Math.max(0, i - 1)];
      const q = path[Math.min(n - 1, i + 1)];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nx = -(q[1] - p[1]) / d;
      const ny = (q[0] - p[0]) / d;
      const t = i / n;
      const c = off * w(t);
      const h = half(t);
      l.push([path[i][0] + nx * (c + h), path[i][1] + ny * (c + h)]);
      rr.push([path[i][0] + nx * (c - h), path[i][1] + ny * (c - h)]);
    }
    return [...l, ...rr.reverse()];
  };
  const parts = 6;
  for (let k = 0; k < parts; k++) {
    const a = k / parts;
    const b = Math.min(1, (k + 1) / parts + 0.012);
    const seg = ribbon(a, b, 0, w);
    pen.fill(seg, main, 1);
    pen.detail(() => {
      for (let i = Math.floor(a * n); i < b * n - 1; i += 2) {
        const p = path[i];
        const q = path[Math.min(n - 1, i + 1)];
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const nx = -(q[1] - p[1]) / d;
        const ny = (q[0] - p[0]) / d;
        const h = w(i / n);
        for (const s of [-0.45, 0.45]) pen.dot(p[0] + nx * h * s, p[1] + ny * h * s, h * 0.19, i % 4 ? '#17150f' : light(main, 0.25), 0.7);
      }
      pen.fill(ribbon(a, b, 0, (t) => w(t) * 0.17), light(accent, 0.15), 1);
      for (const s of [-0.74, 0.74]) pen.fill(ribbon(a, b, s, (t) => w(t) * 0.14), accent, 0.95);
    });
    const half = Math.floor(seg.length / 2);
    pen.ink(seg.slice(0, half), 1.5, INK, 0.85, false);
    pen.ink(seg.slice(half), 1.5, INK, 0.85, false);
  }
  const head = pen.shape([[104, 116], [98, 98], [84, 86], [66, 82], [56, 88], [60, 100], [74, 112], [92, 124]], main, { line: 1.5, glow: 0.5 });
  pen.detail(() => {
    pen.clip(head, () => {
      pen.blush(74, 108, 24, 6, light(accent, 0.3), 0.9, 0.6);
      pen.fill(pen.ellipse(90, 96, 3, 1.4, 0.8), accent, 1);
    });
    pen.fill(pen.ellipse(74, 92, 4.6, 4.4), '#b8923c', 1);
    pen.eye(74, 92, 3);
    pen.ink(pen.curve([[58, 98], [72, 104], [90, 114]]), 1.1, INK, 0.8);
    pen.ink([[57, 90], [46, 88], [38, 90]], 1.5, '#b03a2e', 1);
    pen.ink([[39, 90], [33, 87], [28, 82]], 1, '#b03a2e', 1);
    pen.ink([[39, 90], [32, 92], [26, 95]], 1, '#b03a2e', 1);
  });
}

/* ---------- fish ---------- */

function fin(pen: Pen, pts: P[], color: string, rays: Array<[Pt, Pt]>, edge?: [string, string]): void {
  const poly = pen.curve(pts, true);
  pen.wash(poly, color, { alpha: 0.75, shade: 0.1 });
  pen.detail(() => pen.clip(poly, () => {
    for (const [a, b] of rays) pen.line(a[0], a[1], b[0], b[1], 0.9, dark(color, 0.6), 0.5);
    if (edge) {
      pen.ink([[pts[1][0], pts[1][1]], [pts[2][0], pts[2][1]]], 9, edge[1], 0.9, false);
      pen.ink([[pts[1][0], pts[1][1]], [pts[2][0], pts[2][1]]], 5, edge[0], 1, false);
    }
  }));
  pen.outline(poly, 1.1);
}

const rays = (x0: number, x1: number, y0: number, dx: number, dy: number, n = 9): Array<[Pt, Pt]> =>
  Array.from({ length: n }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / (n - 1);
    return [[x, y0], [x + dx, y0 + dy]] as [Pt, Pt];
  });

function fish(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const trout = /trout|char|salmon/.test(r.id);
  const sculpin = /sculpin/.test(r.id);
  pen.detail(() => { for (let i = 0; i < 7; i++) pen.ink(pen.curve([[50 + pen.range(0, 40), 60 + i * 31], [200, 55 + i * 31 + pen.jit(5)], [340 + pen.jit(20), 61 + i * 31]]), 0.8, '#5d7884', 0.22); });

  if (sculpin) {
    fin(pen, [[330, 142, 1], [364, 122], [368, 178], [330, 160, 1]], main, rays(334, 340, 150, 34, 0, 2));
    fin(pen, [[158, 124, 1], [172, 102], [210, 102], [218, 126, 1]], main, rays(162, 214, 126, 5, -30));
    fin(pen, [[224, 128, 1], [238, 102], [304, 116], [316, 140, 1]], main, rays(228, 312, 138, 6, -38, 12));
    fin(pen, [[216, 176, 1], [230, 200], [296, 190], [308, 164, 1]], light(main, 0.3), rays(220, 304, 172, 6, 34, 11));
    const body = pen.curve([[46, 156], [56, 138], [84, 122], [118, 114], [158, 118], [206, 126], [262, 134], [332, 142], [334, 160], [262, 170], [200, 180], [146, 192], [96, 190], [62, 178]], true);
    pen.wash(body, main, { shade: 0.3 });
    pen.detail(() => pen.clip(body, () => {
      pen.blush(150, 194, 110, 14, light(second, 0.3), 0.9);
      for (const [x, w] of [[174, 20], [226, 18], [280, 15], [322, 8]] as Pt[]) pen.blush(x, 146, w, 38, accent, 0.65);
      pen.stipple(body, 150, dark(main, 0.6), 0.8, 2.6, 0.45);
      pen.stipple(body, 60, light(second, 0.3), 0.8, 2, 0.5);
    }));
    pen.outline(body, 1.5);
    fin(pen, [[136, 176, 1], [150, 160], [204, 186], [196, 214], [164, 224], [136, 206]], light(main, 0.1), [[[138, 180], [206, 178]], [[138, 182], [204, 192]], [[138, 184], [198, 206]], [[138, 186], [186, 216]], [[138, 188], [170, 222]], [[138, 190], [152, 220]]]);
    pen.detail(() => {
      pen.fill(pen.ellipse(86, 128, 9, 8), light(main, 0.3), 1);
      pen.eye(86, 127, 6.4);
      pen.ink(pen.curve([[46, 158], [64, 168], [90, 168]]), 1.6, INK, 0.9);
      pen.ink(pen.curve([[122, 130], [134, 150], [126, 176]]), 1.3, INK, 0.7);
    });
    return;
  }

  const d = trout ? 1 : 0.72;
  const y = (v: number) => 150 + (v - 150) * d;
  const finColor = trout ? second : light(main, 0.35);
  const white: [string, string] | undefined = trout ? ['#f6f0e0', '#2a221e'] : undefined;
  fin(pen, trout ? [[322, y(136), 1], [366, y(110)], [360, y(150)], [366, y(192)], [322, y(166), 1]] : [[322, y(138), 1], [366, y(98)], [348, y(150)], [366, y(202)], [322, y(164), 1]], trout ? mix(main, second, 0.35) : finColor, Array.from({ length: 11 }, (_, i) => [[324, y(140 + i * 2)], [368, y(108 + i * 8.6)]] as [Pt, Pt]));
  fin(pen, [[178, y(108), 1], [194, y(72)], [238, y(92)], [244, y(114), 1]], mix(main, finColor, 0.3), rays(182, 240, y(112), 8, -40 * d));
  if (trout) fin(pen, [[290, 128, 1], [298, 114], [310, 116], [304, 132, 1]], main, []);
  fin(pen, [[262, y(182), 1], [272, y(214)], [296, y(200)], [294, y(172), 1]], finColor, rays(266, 292, y(178), 6, 34 * d, 7), white);
  fin(pen, [[204, y(194), 1], [212, y(224)], [238, y(212)], [230, y(190), 1]], finColor, rays(208, 228, y(190), 8, 32 * d, 6), white);
  const body = pen.curve([[40, y(152)], [54, y(136)], [84, y(116)], [126, y(102)], [178, y(98)], [232, y(108)], [286, y(126)], [330, y(138)], [332, y(164)], [286, y(178)], [230, y(196)], [172, y(204)], [118, y(200)], [76, y(184)], [50, y(166)]], true);
  pen.wash(body, main, { shade: 0.05 });
  pen.detail(() => pen.clip(body, () => {
    const g = pen.g;
    const grad = g.createLinearGradient(0, y(104), 0, y(204));
    if (trout) {
      grad.addColorStop(0, 'rgba(0,0,0,0.12)');
      grad.addColorStop(0.45, 'rgba(110,116,110,0.12)');
      grad.addColorStop(0.68, `${second}cc`);
      grad.addColorStop(0.86, `${second}ee`);
      grad.addColorStop(1, '#f4ecdaee');
    } else {
      grad.addColorStop(0, 'rgba(0,0,0,0.1)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0)');
      grad.addColorStop(0.62, `${second}ff`);
      grad.addColorStop(1, '#f8f4e8ff');
    }
    g.fillStyle = grad;
    g.fillRect(30, 60, 320, 180);
    if (trout) {
      // Worm-track vermiculations above, pale spots and blue-haloed red ones along the side.
      for (let i = 0; i < 44; i++) {
        const x = pen.range(100, 316);
        const yy = 104 + (x - 178) * (x > 178 ? 0.16 : 0.06) + pen.range(0, 22);
        pen.ink(pen.curve([[x, yy], [x + 4, yy - 3], [x + 8, yy + 2], [x + 13, yy - 1]]), 1.6, light(accent, 0), 0.75);
      }
      for (let i = 0; i < 32; i++) pen.dot(pen.range(110, 312), pen.range(136, 172), pen.range(1.8, 3), '#e0cf9a', 0.75);
      for (let i = 0; i < 9; i++) {
        const x = 128 + i * 20 + pen.jit(6);
        const yy = 152 + pen.jit(9);
        pen.fill(pen.ellipse(x, yy, 4.4, 4.2), '#8fa8c0', 0.9);
        pen.dot(x, yy, 2, '#c23a28', 1);
      }
    } else {
      pen.ink(pen.curve([[42, 150], [110, 146], [200, 149], [280, 151], [332, 151]]), 13, accent, 0.92, false);
      pen.stipple(body, 90, dark(main, 0.6), 0.8, 1.7, 0.5);
    }
    for (let row = 0; row < 9; row++) for (let k = 0; k < 28; k++) {
      const x = 112 + k * 8 + (row % 2) * 4;
      pen.ink([[x, y(112 + row * 10) - 3], [x + 3, y(112 + row * 10)], [x, y(112 + row * 10) + 3]], 0.6, INK, 0.16);
    }
  }));
  pen.outline(body, 1.5);
  fin(pen, [[112, y(178), 1], [130, y(176)], [162, y(204)], [146, y(210)], [120, y(196), 1]], finColor, [[[114, y(182)], [160, y(204)]], [[116, y(186)], [152, y(206)]], [[118, y(190)], [144, y(208)]]], white);
  pen.detail(() => {
    pen.ink(pen.curve([[104, y(118)], [116, y(146)], [106, y(180)], [90, y(188)]]), 1.4, INK, 0.75);
    pen.ink(pen.curve([[94, y(122)], [102, y(146)], [94, y(172)]]), 0.9, INK, 0.4);
    pen.ink(pen.curve([[41, y(154)], [58, y(160)], [trout ? 86 : 64, y(164)]]), 1.5, INK, 0.9);
    pen.fill(pen.ellipse(74, y(140), 8.4, 8), trout ? '#d0b26a' : '#d8cc9a', 1);
    pen.eye(74, y(140), 5);
    pen.outline(pen.ellipse(74, y(140), 8.6, 8.2), 0.9);
    pen.dot(52, y(143), 1.3);
  });
}

/* ---------- insects with broad wings ---------- */

function butterfly(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const t = r.id;
  const luna = /luna/.test(t);
  const tiger = /swallowtail/.test(t);
  const cloak = /cloak/.test(t);
  const viceroy = /viceroy/.test(t);
  const monarch = viceroy || /monarch/.test(t);
  const frit = /fritillary/.test(t);
  const copper = /copper/.test(t);
  const arctic = /arctic/.test(t);
  const cx = 200;
  for (const s of [-1, 1]) {
    const m = (pts: P[]) => mirror(pts, cx, s);
    // Hindwing first; the forewing overlaps it.
    const hind = pen.curve(
      m(
        luna
          ? [[8, 142, 1], [46, 138], [84, 152], [88, 184], [70, 206], [60, 236], [70, 270], [60, 290], [46, 282], [44, 250], [36, 218], [16, 190]]
          : tiger
            ? [[8, 142, 1], [50, 138], [94, 154], [104, 186], [92, 212], [74, 226], [76, 254], [66, 258], [60, 230], [38, 224], [18, 196]]
            : [[8, 142, 1], [50, 138], [92, 154], [104, 184], [92, 214], [64, 232], [36, 228], [16, 200]],
      ),
      true,
    );
    const fore = pen.curve(
      m(
        luna
          ? [[8, 118, 1], [50, 84], [104, 62], [150, 62], [168, 76], [146, 106], [118, 138], [70, 150], [12, 146]]
          : cloak
            ? [[8, 118, 1], [52, 78], [108, 50], [140, 50], [142, 66, 1], [150, 78], [136, 104], [118, 142], [68, 154], [12, 146]]
            : [[8, 118, 1], [50, 78], [108, 50], [146, 50], [154, 66], [140, 100], [120, 142], [68, 154], [12, 146]],
      ),
      true,
    );
    const veins = (target: Pt[], from: Pt, ends: Pt[], color: string, w: number, a: number) => pen.clip(target, () => {
      for (const e of ends) pen.ink(pen.curve([[cx + s * from[0], from[1]], [cx + s * (from[0] + e[0]) * 0.52, (from[1] + e[1]) * 0.5 - 2], [cx + s * e[0], e[1]]]), w, color, a, false);
    });
    const foreEnds: Pt[] = [[150, 54], [150, 72], [142, 92], [132, 114], [120, 138], [84, 152]];
    const hindEnds: Pt[] = [[98, 160], [104, 184], [96, 208], [78, 226], [52, 232], [28, 222]];
    const wing = (poly: Pt[], isFore: boolean) => {
      pen.wash(poly, main, { shade: 0.1, glow: 0.3, edge: 0.3 });
      pen.detail(() => {
        pen.clip(poly, () => {
          const rim = (w: number, c: string, a = 1) => {
            pen.g.save();
            pen.outline(poly, w * 2, c, a);
            pen.g.restore();
          };
          if (monarch) rim(12, accent);
          if (cloak) {
            rim(13, accent);
            for (let i = 0; i < 9; i++) {
              const p: Pt = isFore ? [128 - i * 2.4, 66 + i * 9] : [88 - Math.max(0, i - 2) * 8, 164 + i * 7];
              pen.dot(cx + s * p[0], p[1], 2.8, '#5a78b0', 1);
            }
          }
          if (tiger) {
            rim(isFore ? 9 : 15, accent);
            if (isFore) for (const [a, b] of [[[34, 92], [28, 148]], [[62, 72], [54, 134]], [[90, 56], [80, 112]], [[116, 46], [108, 88]]] as Pt[][]) pen.ink([[cx + s * a[0], a[1]], [cx + s * (a[0] + b[0]) * 0.5, (a[1] + b[1]) / 2], [cx + s * b[0], b[1]]], 9, accent, 0.95);
            else {
              pen.ink([[cx + s * 22, 138], [cx + s * 26, 180], [cx + s * 36, 222]], 7, accent, 0.95);
              for (const [x, y] of [[84, 196], [68, 212], [52, 214]] as Pt[]) pen.blush(cx + s * x, y, 8, 6, '#5a78b0', 0.95);
              pen.dot(cx + s * 38, 214, 4, '#c4552c', 1);
            }
          }
          if (luna) {
            pen.ink(pen.curve(mirror([[4, 116], [50, 84], [104, 62], [150, 60]], cx, s)), isFore ? 9 : 0.01, accent, 0.95, false);
            pen.ink(pen.curve(mirror(isFore ? [[142, 78], [122, 112], [96, 142]] : [[82, 160], [70, 196], [46, 220]], cx, s)), 1.6, dark(main, 0.35), 0.6);
          }
          if (frit) {
            rim(5, accent, 0.4);
            for (const [k, n] of [[0.86, 9], [0.7, 8], [0.52, 6]] as Pt[]) for (let i = 0; i < n; i++) {
              const u = i / (n - 1);
              const p: Pt = isFore ? [144 * k - u * 26, 60 + u * 84 * k + (1 - k) * 60] : [98 * k - u * 62 * k, 158 + u * 66 * k];
              pen.ink([[cx + s * (p[0] - 4), p[1] - 3], [cx + s * p[0], p[1]], [cx + s * (p[0] + 1), p[1] + 5]], 4, '#2b211b', 0.85);
            }
            pen.blush(cx + s * 20, isFore ? 134 : 170, 34, 26, dark(second, 0.35), 0.65);
          }
          if (copper) {
            rim(7, dark(main, 0.4), 0.8);
            pen.blush(cx + s * 70, isFore ? 104 : 178, 50, 40, '#7d5a8a', 0.4);
            if (!isFore) for (let i = 0; i < 6; i++) pen.ink([[cx + s * (90 - i * 12), 206 + i * 3.4], [cx + s * (85 - i * 12), 198 + i * 4], [cx + s * (80 - i * 12), 208 + i * 3.4]], 3.4, accent, 1);
            for (const p of (isFore ? [[60, 104], [88, 92], [92, 112], [104, 84]] : [[50, 176], [70, 172]]) as Pt[]) pen.dot(cx + s * p[0], p[1], 3, dark(accent, 0.75), 0.8);
          }
          if (arctic) {
            for (let i = 0; i < 90; i++) {
              const x = pen.range(10, 150);
              const y = pen.range(50, 234);
              pen.line(cx + s * x, y, cx + s * (x + pen.range(3, 9)), y + pen.jit(2), 1.1, i % 3 ? accent : light(second, 0.35), 0.4);
            }
            rim(5, accent, 0.35);
          }
        });
        veins(poly, isFore ? [14, 122] : [12, 150], isFore ? foreEnds : hindEnds, monarch ? accent : dark(main, 0.55), monarch ? 3.4 : 1, monarch ? 1 : 0.5);
        if (monarch) for (let i = 0; i < 16; i++) {
          const u = i / 15;
          const p: Pt = isFore ? [149 - u * 30, 56 + u * 84] : [100 - u * u * 66, 162 + u * 62];
          pen.dot(cx + s * p[0], p[1], 1.6, '#f4eee0', 1);
          pen.dot(cx + s * (p[0] - 5), p[1] + 1, 1.3, '#f4eee0', 1);
        }
        // The line across the hindwing that no monarch has.
        if (viceroy && !isFore) pen.ink(pen.curve(mirror([[66, 144], [78, 166], [78, 190], [60, 208], [34, 210]], cx, s)), 4, accent, 1, false);
        if (luna) {
          const [ex, ey]: Pt = isFore ? [92, 98] : [56, 180];
          pen.fill(pen.ellipse(cx + s * ex, ey, 7, 5.4, s * -0.4), '#e8d27a', 1);
          pen.fill(pen.ellipse(cx + s * ex, ey, 3.6, 2.8, s * -0.4), '#4a3a3a', 1);
          pen.outline(pen.ellipse(cx + s * ex, ey, 7.4, 5.8, s * -0.4), 1.2, accent, 0.95);
        }
      });
      pen.outline(poly, 1.4);
    };
    wing(hind, false);
    wing(fore, true);
  }
  // Body and antennae: feathered in moths, clubbed in butterflies.
  const furry = luna || frit;
  const bodyColor = luna ? second : arctic || copper ? dark(main, 0.3) : tiger ? accent : dark(accent, 0.05);
  const abdomen = pen.shape([[cx, 142], [cx + 8, 152], [cx + 8, 178], [cx + 3, 202], [cx, 206], [cx - 3, 202], [cx - 8, 178], [cx - 8, 152]], cloak ? '#3a2024' : bodyColor, { line: 1.1 });
  pen.detail(() => pen.clip(abdomen, () => { for (let i = 0; i < 7; i++) pen.line(cx - 10, 154 + i * 7, cx + 10, 154 + i * 7, 1, light(bodyColor, 0.5), 0.4); }));
  const thorax = pen.shape([[cx, 104], [cx + 11, 112], [cx + 12, 132], [cx + 7, 146], [cx - 7, 146], [cx - 12, 132], [cx - 11, 112]], cloak ? '#3a2024' : bodyColor, { line: 1.1 });
  if (furry || !pen.flat) pen.coat(thorax, 46, 1.57, 8, light(bodyColor, 0.45), 0.5);
  pen.shape(pen.ellipse(cx, 98, 7, 7), cloak ? '#3a2024' : bodyColor, { line: 1.1 });
  for (const s of [-1, 1]) {
    const a = pen.curve([[cx + s * 3, 92], [cx + s * 14, 68], [cx + s * 34, 48]]);
    pen.ink(a, luna ? 2.4 : 1.5, luna ? '#b0a060' : INK, 0.95, false);
    if (luna) pen.fur(a, 11, 2.4, 1.2 * s, '#b0a060', 1, 0.9), pen.fur(a, 11, 2.4, -1.2 * s, '#b0a060', 1, 0.9);
    else pen.ink([[cx + s * 31, 51], [cx + s * 35, 47], [cx + s * 38, 44]], 4.6, INK, 1);
    pen.detail(() => pen.dot(cx + s * 5, 97, 2.6, '#1a1412', 1));
  }
}

function dragonfly(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  if (/jewelwing|damsel|bluet/.test(r.id)) {
    // At rest on a stem, wings closed over the back.
    pen.ink(pen.curve([[70, 290], [120, 214], [176, 150], [236, 60]]), 6, INK, 0.7, false);
    pen.ink(pen.curve([[70, 290], [120, 214], [176, 150], [236, 60]]), 4.4, '#7d8a55', 1, false);
    for (const [x, y, dx] of [[150, 128, 20], [160, 136, 14], [170, 146, 6]] as Array<[number, number, number]>) pen.ink([[x - 4, y - 4], [x + dx * 0.4 + 2, y + 8], [x + dx + 6, y + 24 - dx * 0.4]], 1.7, INK, 0.95);
    const abdomen = pen.limb([[160, 124, 6], [208, 150, 3.4], [264, 184, 3.2], [318, 218, 3.4], [334, 228, 4.6]], main, { openTop: false, line: 1.1, glow: 0.7 });
    pen.detail(() => pen.clip(abdomen, () => { for (let i = 0; i < 9; i++) pen.line(176 + i * 18, 122 + i * 11.4, 170 + i * 18, 146 + i * 11.4, 1.3, INK, 0.7); }));
    for (const k of [1, 0]) {
      const wing = pen.curve([[152, 112, 1], [188, 100 - k * 14], [246, 84 - k * 20], [306, 92 - k * 16], [330, 116 - k * 12], [316, 138 - k * 8], [262, 142 - k * 6], [204, 134 - k * 6]], true);
      pen.wash(wing, k ? light(accent, 0.12) : accent, { glow: 0.6, alpha: 0.96 });
      pen.detail(() => pen.clip(wing, () => {
        for (let i = 0; i < 9; i++) pen.ink(pen.curve([[154, 112], [230, 92 - k * 16 + i * 6], [330, 84 - k * 14 + i * 7]]), 0.8, light(main, 0.35), 0.55);
        for (let i = 0; i < 18; i++) pen.line(196 + i * 7.4, 80 - k * 16, 192 + i * 7.4, 146, 0.6, light(main, 0.35), 0.35);
      }));
      pen.outline(wing, 1.3);
    }
    const thorax = pen.shape([[128, 104], [142, 92], [162, 100], [170, 118], [160, 132], [142, 124]], main, { line: 1.3, glow: 0.7 });
    pen.detail(() => pen.clip(thorax, () => { for (let i = 0; i < 3; i++) pen.line(136 + i * 9, 92 + i * 4, 144 + i * 9, 128 + i * 4, 1.6, INK, 0.6); }));
    pen.shape([[108, 92], [118, 82], [130, 86], [132, 98], [122, 106], [110, 102]], main, { line: 1.2, glow: 0.6 });
    pen.shape(pen.ellipse(113, 91, 7.4, 8.4, 0.4), '#2a1c18', { line: 1, glow: 0.8 });
    return;
  }
  const cx = 200;
  const club = /clubtail/.test(r.id);
  for (const s of [-1, 1]) {
    for (const hind of [true, false]) {
      const pts: P[] = hind
        ? [[8, 116, 1], [36, 114], [96, 122], [152, 138], [168, 150], [156, 160], [104, 158], [50, 156], [22, 148], [8, 130]]
        : [[8, 100, 1], [44, 88], [104, 74], [160, 62], [176, 68], [168, 82], [120, 96], [56, 110], [10, 110]];
      const wing = pen.curve(mirror(pts, cx, s), true);
      pen.wash(wing, '#cfd6cf', { alpha: 0.55, shade: 0.06, glow: 0.2, edge: 0.15 });
      pen.detail(() => pen.clip(wing, () => {
        const at = (u: number, v: number): Pt => (hind ? [cx + s * (8 + u * 156), 116 + u * 36 + v * (12 + 26 * Math.sin(Math.min(1, u * 1.5) * 2.4))] : [cx + s * (8 + u * 166), 104 - u * 38 + v * (6 + 22 * Math.sin(u * 2.8))]);
        for (const v of [0.02, 0.28, 0.55, 0.8]) pen.ink([at(0, v), at(0.3, v), at(0.6, v), at(0.98, v)], v < 0.1 ? 1.8 : 0.9, INK, 0.65, false);
        for (let i = 1; i < 24; i++) pen.ink([at(i / 24, -0.1), at(i / 24 + 0.008, 0.4), at(i / 24, 1.05)], 0.55, INK, 0.42);
        const st = at(0.86, 0.1);
        pen.ink([[st[0] - s * 7, st[1] + (hind ? -1 : 2)], st, [st[0] + s * 7, st[1] + (hind ? 2 : -2)]], 3.6, dark(accent, 0.05), 0.95, false);
      }));
      pen.outline(wing, 1.1);
    }
  }
  for (const s of [-1, 1]) for (const [y, dx, dy] of [[92, 20, -22], [98, 26, -8]] as Array<[number, number, number]>) pen.ink([[cx + s * 8, y], [cx + s * dx, y + dy * 0.6], [cx + s * (dx - 6), y + dy * 1.6]], 1.8, INK, 0.95);
  const blue = second;
  const abdomen = pen.limb(club ? [[cx, 128, 8], [cx, 146, 5], [cx, 200, 4.4], [cx, 234, 6], [cx, 252, 10], [cx, 272, 7], [cx, 280, 3]] : [[cx, 128, 10], [cx, 142, 8.4], [cx, 162, 6], [cx, 220, 6.6], [cx, 262, 5.6], [cx, 276, 3]], club ? main : blue, { openTop: false, line: 1.3 });
  pen.detail(() => pen.clip(abdomen, () => {
    for (let i = 0; i < 9; i++) {
      const y = 142 + i * 15.4;
      pen.line(cx - 13, y, cx + 13, y, 1.3, INK, 0.75);
      if (club) {
        pen.ink([[cx, y + 2], [cx, y + 7], [cx, y + 12]], 2.4, second, 1);
        if (i > 5) for (const s of [-1, 1]) pen.dot(cx + s * 7, y + 6, 2.6, second, 1);
      } else pen.ink([[cx, y - 12], [cx, y - 4], [cx, y]], 3, dark(accent, 0.05), 0.7);
    }
  }));
  for (const s of [-1, 1]) pen.ink([[cx + s * 1.6, 276], [cx + s * 4, 284], [cx + s * 3, 291]], 2, INK, 0.95);
  const thorax = pen.shape([[cx, 82], [cx + 14, 88], [cx + 18, 106], [cx + 13, 126], [cx, 134], [cx - 13, 126], [cx - 18, 106], [cx - 14, 88]], club ? second : main, { line: 1.4 });
  pen.detail(() => pen.clip(thorax, () => {
    pen.coat(thorax, 40, 1.57, 7, dark(main, 0.5), 0.3);
    if (club) for (const s of [-1, 1]) for (const k of [3, 10]) pen.ink([[cx + s * k, 84], [cx + s * (k + 1), 106], [cx + s * k, 130]], 3.4, main, 0.95);
  }));
  for (const s of [-1, 1]) {
    const eye = pen.shape(pen.ellipse(cx + s * (club ? 10 : 8), 72, 10, 10.5, s * 0.5), club ? accent : mix(main, '#7a6a4a', 0.35), { line: 1.2, glow: 0.7 });
    pen.detail(() => pen.clip(eye, () => pen.blush(cx + s * 8, 78, 8, 7, INK, 0.4)));
  }
  pen.shape([[cx - 7, 64], [cx, 58], [cx + 7, 64], [cx + 4, 72], [cx - 4, 72]], light(club ? second : main, 0.2), { line: 1 });
}

/* ---------- small invertebrates ---------- */

function jointed(pen: Pen, pts: Pt[], w: number, color = INK): void {
  pen.ink(pts, w + 1, INK, 0.9, false);
  pen.ink(pts, w * 0.72, color, 1, false);
}

function beetle(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const tiger = /tiger/.test(r.id);
  const fly = /firefl|lightning/.test(r.id);
  const cx = 200;
  const c = dark(main, 0.15);
  for (const s of [-1, 1]) {
    const L = tiger ? 1.2 : 0.82;
    jointed(pen, [[cx + s * 18, 112], [cx + s * (18 + 34 * L), 88], [cx + s * (18 + 52 * L), 58], [cx + s * (18 + 58 * L), 46]], tiger ? 3 : 3.6, c);
    jointed(pen, [[cx + s * 26, 138], [cx + s * (26 + 44 * L), 136], [cx + s * (26 + 72 * L), 158], [cx + s * (26 + 84 * L), 166]], tiger ? 3 : 3.6, c);
    jointed(pen, [[cx + s * 26, 160], [cx + s * (26 + 46 * L), 180], [cx + s * (26 + 66 * L), 224], [cx + s * (26 + 74 * L), 244]], tiger ? 3 : 3.6, c);
    pen.ink(pen.curve([[cx + s * 8, 66], [cx + s * 26, 40], [cx + s * 52, 22]]), tiger ? 1.8 : 3, INK, 0.95, false);
    if (tiger) {
      const jaw = pen.curve(mirror([[3, 58], [12, 46], [6, 32, 1], [4, 42], [1, 50]], cx, s), true);
      pen.wash(jaw, accent, {});
      pen.outline(jaw, 1.1);
    }
  }
  if (fly) {
    // The lantern: last segments beneath the wing covers.
    const tip = pen.shape([[cx - 16, 222], [cx + 16, 222], [cx + 12, 246], [cx, 254], [cx - 12, 246]], accent, { line: 1.2 });
    pen.detail(() => {
      pen.blush(cx, 246, 46, 30, accent, 0.55);
      pen.clip(tip, () => pen.line(cx - 16, 234, cx + 16, 234, 1.1));
    });
  }
  const abdomen: P[] = tiger
    ? [[cx, 120], [cx + 26, 124], [cx + 34, 150], [cx + 35, 190], [cx + 24, 226], [cx, 242], [cx - 24, 226], [cx - 35, 190], [cx - 34, 150], [cx - 26, 124]]
    : fly
      ? [[cx, 110], [cx + 24, 112], [cx + 29, 150], [cx + 28, 200], [cx + 17, 232], [cx, 238], [cx - 17, 232], [cx - 28, 200], [cx - 29, 150], [cx - 24, 112]]
      : [[cx, 116], [cx + 34, 122], [cx + 46, 156], [cx + 44, 200], [cx + 26, 234], [cx, 244], [cx - 26, 234], [cx - 44, 200], [cx - 46, 156], [cx - 34, 122]];
  const el = pen.shape(abdomen, main, { line: 1.5, glow: tiger ? 0.75 : 0.45, shade: 0.35 });
  pen.detail(() => {
    pen.clip(el, () => {
      if (fly) for (const s of [-1, 1]) pen.ink(pen.curve(mirror([[24, 112], [28, 150], [27, 200], [15, 232]], cx, s)), 4.6, second, 0.95, false);
      if (tiger) for (const s of [-1, 1]) for (const [x, y] of [[29, 176], [27, 206], [15, 226]] as Pt[]) pen.fill(pen.ellipse(cx + s * x, y, 4, 2.8), accent, 1);
      pen.stipple(el, 150, dark(main, 0.6), 0.5, 1.1, 0.5);
      for (const s of [-1, 1]) for (const x of [8, 16]) pen.ink(pen.curve(mirror([[x, 124], [x + 2, 170], [x - 3, 230]], cx, s)), 0.8, dark(main, 0.6), 0.45);
      pen.blush(cx - 14, 150, 9, 30, light(main, 0.8), 0.45);
    });
    pen.ink([[cx, 120], [cx, 180], [cx, 238]], 1.5, INK, 0.9, false);
  });
  const shield = pen.shape(
    fly ? [[cx, 66], [cx + 20, 76], [cx + 26, 104], [cx + 14, 112], [cx - 14, 112], [cx - 26, 104], [cx - 20, 76]] : [[cx, 82], [cx + 18, 86], [cx + 22, 104], [cx + 17, 120], [cx - 17, 120], [cx - 22, 104], [cx - 18, 86]],
    fly ? second : main,
    { line: 1.4, glow: 0.6 },
  );
  if (fly) pen.detail(() => pen.clip(shield, () => {
    pen.blush(cx - 11, 94, 8, 12, '#cf7a6a', 0.9);
    pen.blush(cx + 11, 94, 8, 12, '#cf7a6a', 0.9);
    pen.fill(pen.ellipse(cx, 92, 6, 10), '#1f1a18', 1);
  }));
  else {
    pen.shape([[cx, 56], [cx + 15, 62], [cx + 18, 76], [cx + 10, 86], [cx - 10, 86], [cx - 18, 76], [cx - 15, 62]], main, { line: 1.3, glow: 0.6 });
    for (const s of [-1, 1]) pen.shape(pen.ellipse(cx + s * 17, 70, 6.6, 7.4), '#2a211c', { line: 1.1, glow: 0.7 });
  }
}

function bee(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  // Visiting a flower, seen from the side.
  pen.detail(() => {
    pen.ink(pen.curve([[92, 294], [100, 256], [104, 226]]), 3.6, '#6f8a4a', 1);
    for (let i = 0; i < 11; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      pen.shape(pen.ellipse(104 + Math.cos(a) * 27, 224 + Math.sin(a) * 19, 16, 6.4, a, 14), '#c9a2be', { line: 0.8 });
    }
    pen.blush(104, 220, 16, 9, '#c9973a', 0.9);
  });
  const black = second;
  const leg = (pts: Pt[]) => jointed(pen, pts, 5, black);
  leg([[150, 176], [136, 200], [122, 208], [112, 220]]);
  leg([[176, 184], [172, 212], [156, 226], [142, 230]]);
  leg([[204, 184], [222, 214], [212, 238], [196, 252]]);
  const abdomen = pen.curve([[196, 126], [226, 108], [264, 108], [298, 130], [314, 164], [300, 194], [266, 204], [226, 196], [200, 176]], true);
  pen.wash(abdomen, black, { shade: 0.2 });
  pen.detail(() => pen.clip(abdomen, () => {
    const tri = /tricolou?red|orange/.test(r.id);
    const band = (x: number, w: number, c: string) => pen.ink(pen.curve([[x + 8, 96], [x + 20, 150], [x + 2, 212]]), w, c, 1, false);
    band(202, 24, main);
    if (tri) band(228, 32, accent);
    band(256, 20, main);
    pen.coat(abdomen, 260, 0.35, 13, dark(main, 0.45), 0.3);
    pen.coat(abdomen, 100, 0.35, 13, light(main, 0.5), 0.35);
  }));
  pen.fur(abdomen, 9, 3, 0.7, dark(main, 0.5), 1, 0.7);
  const thorax = pen.curve([[140, 142], [150, 116], [176, 102], [204, 112], [214, 142], [204, 174], [176, 186], [150, 172]], true);
  pen.wash(thorax, main, { shade: 0.35 });
  pen.detail(() => {
    pen.clip(thorax, () => {
      pen.blush(180, 124, 26, 11, black, 0.85, 0.2);
      pen.coat(thorax, 200, -0.6, 12, dark(main, 0.45), 0.4);
    });
  });
  pen.fur(thorax, 9, 3, 0.7, dark(main, 0.5), 1, 0.75);
  for (const k of [1, 0]) {
    const wing = pen.curve([[178, 118, 1], [214, 84 - k * 12], [272, 54 - k * 10], [308, 58 - k * 10], [308, 78 - k * 6], [262, 104], [212, 122]], true);
    pen.wash(wing, '#cbc3ac', { alpha: 0.55, shade: 0.1, glow: 0.4 });
    pen.detail(() => pen.clip(wing, () => {
      for (const e of [[306, 60], [300, 80], [262, 100]] as Pt[]) pen.ink(pen.curve([[180, 118], [230, 88 + (e[1] - 60) * 0.4 - k * 8], [e[0], e[1] - k * 8]]), 1.4, '#6a553c', 0.85);
      pen.line(248, 70 - k * 10, 256, 100, 1, '#6a553c', 0.8);
      pen.line(276, 60 - k * 10, 276, 92, 1, '#6a553c', 0.8);
    }));
    pen.outline(wing, 1.2);
  }
  const head = pen.shape([[118, 140], [130, 128], [146, 134], [150, 156], [138, 174], [122, 172], [114, 158]], black, { line: 1.3, glow: 0.5 });
  pen.fur(head, 6, 4, 0.7, main, 0.9, 0.8);
  pen.shape(pen.ellipse(131, 152, 6, 11, 0.2), '#17120f', { line: 1, glow: 0.9 });
  pen.ink([[122, 138], [106, 126], [100, 138], [94, 152]], 3, INK, 0.95, false);
  pen.ink(pen.curve([[122, 172], [116, 188], [112, 208]]), 2.2, '#6a3a24', 0.95);
}

function strider(pen: Pen, r: FaunaRecord): void {
  const { main, second } = r.colors;
  const cx = 200;
  const feet: Array<[number, number]> = [[-138, 96], [138, 96], [-116, 232], [116, 232]];
  pen.detail(() => {
    for (let i = 0; i < 9; i++) pen.ink(pen.curve([[40 + pen.jit(12), 40 + i * 28], [200, 36 + i * 28 + pen.jit(6)], [360 + pen.jit(12), 41 + i * 28]]), 0.8, '#5d7884', 0.28);
    // Each foot rests in its own dimple; the shadows below are rounder than the feet.
    for (const [dx, y] of feet) {
      pen.blush(cx + dx, y, 24, 15, '#6f8f9a', 0.5);
      for (const k of [12, 19, 27]) pen.outline(pen.ellipse(cx + dx, y, k, k * 0.6), 0.8, '#4a6672', 0.6 - k * 0.014);
    }
  });
  for (const s of [-1, 1]) {
    jointed(pen, [[cx + s * 8, 134], [cx + s * 62, 108], [cx + s * 122, 92], [cx + s * 138, 96]], 2.8, main);
    jointed(pen, [[cx + s * 8, 156], [cx + s * 54, 176], [cx + s * 104, 222], [cx + s * 116, 232]], 2.6, main);
    jointed(pen, [[cx + s * 7, 106], [cx + s * 20, 90], [cx + s * 14, 70]], 3.4, main);
    pen.ink(pen.curve([[cx + s * 4, 86], [cx + s * 16, 66], [cx + s * 26, 44]]), 1.6, INK, 0.95);
    pen.dot(cx + s * 7, 92, 3.4, '#1a1412', 1);
  }
  const body = pen.shape([[cx, 82], [cx + 7, 92], [cx + 11, 118], [cx + 11, 160], [cx + 6, 200], [cx, 214], [cx - 6, 200], [cx - 11, 160], [cx - 11, 118], [cx - 7, 92]], main, { line: 1.3 });
  pen.detail(() => pen.clip(body, () => {
    pen.ink(pen.curve([[cx + 9, 110], [cx + 10, 156], [cx + 5, 200]]), 2.6, light(second, 0.2), 0.95, false);
    pen.ink(pen.curve([[cx - 9, 110], [cx - 10, 156], [cx - 5, 200]]), 2.6, light(second, 0.2), 0.95, false);
    pen.line(cx, 104, cx, 206, 1.1, INK, 0.7);
    for (let i = 0; i < 6; i++) pen.line(cx - 9, 164 + i * 7, cx + 9, 164 + i * 7, 0.8, INK, 0.5);
  }));
}

function shrimp(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.detail(() => { for (let i = 0; i < 6; i++) pen.ink(pen.curve([[50, 40 + i * 42], [200, 34 + i * 42 + pen.jit(7)], [350, 42 + i * 42]]), 0.8, '#5d7884', 0.22); });
  // Belly up, as it always swims: eleven pairs of leaf-like legs beating above it.
  for (let i = 0; i < 11; i++) {
    const x = 122 + i * 12.6;
    const len = 58 - Math.abs(i - 4) * 4.4;
    const sway = Math.sin(i * 0.75) * 13;
    const leaf = pen.curve([[x - 5, 160, 1], [x - 9 + sway * 0.4, 160 - len * 0.5], [x - 4 + sway, 160 - len], [x + 7 + sway, 160 - len + 6], [x + 9 + sway * 0.4, 160 - len * 0.45], [x + 5, 160, 1]], true);
    pen.wash(leaf, second, { alpha: 0.72, shade: 0.12 });
    pen.outline(leaf, 1);
    pen.detail(() => {
      pen.ink(pen.curve([[x, 158], [x + sway * 0.3, 160 - len * 0.5], [x + 2 + sway, 160 - len + 5]]), 1, accent, 0.6);
      pen.fur(leaf.slice(Math.floor(leaf.length * 0.25), Math.floor(leaf.length * 0.7)), 6, 3, 0.8, accent, 0.6, 0.6);
    });
  }
  const body = pen.limb([[88, 154, 8], [112, 162, 11], [160, 170, 11.5], [214, 170, 10.5], [262, 164, 8], [308, 154, 6], [338, 142, 4.4]], main, { openTop: false, alpha: 0.85, line: 1.3, glow: 0.6 });
  pen.detail(() => pen.clip(body, () => {
    for (let i = 0; i < 20; i++) pen.ink(pen.curve([[112 + i * 11.6, 150 - i * 0.5], [115 + i * 11.6, 168 - i], [111 + i * 11.6, 184 - i * 1.4]]), 1, dark(main, 0.5), 0.5);
    pen.ink(pen.curve([[100, 164], [200, 173], [336, 143]]), 3.4, accent, 0.55, false);
  }));
  for (const d of [-1, 1]) {
    const fork = pen.curve([[336, 142, 1], [354, 134 + d * 9], [374, 122 + d * 19, 1], [352, 142 + d * 8]], true);
    pen.wash(fork, accent, {});
    pen.outline(fork, 1.1);
    pen.fur(fork, 7, 4, 0.7, accent, 0.7, 0.7);
  }
  pen.shape([[62, 148], [68, 136], [84, 134], [96, 144], [94, 162], [78, 168], [66, 162]], main, { line: 1.3, alpha: 0.9 });
  const clasper = pen.shape([[68, 138], [54, 126], [44, 106], [50, 98], [60, 112], [78, 130]], main, { line: 1.2 });
  pen.stipple(clasper, 12, accent, 0.8, 1.4);
  pen.ink([[66, 158], [54, 166], [48, 170]], 3.4, dark(main, 0.3), 1);
  pen.dot(46, 171, 6.2, '#17120f', 1);
  pen.detail(() => pen.dot(44, 169, 1.8, '#fffaf0', 0.9));
  for (const d of [0, 7]) pen.ink(pen.curve([[68, 150 + d * 0.4], [44, 146 + d], [24, 138 + d * 1.6]]), 1.2, INK, 0.75);
}

function spider(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const cx = 200;
  const cy = 142;
  pen.detail(() => {
    const spokes = 18;
    const end = (i: number): Pt => {
      const a = (i / spokes) * Math.PI * 2 + 0.1;
      const l = 150 + Math.sin(i * 2.7) * 24;
      return [cx + Math.cos(a) * l * 1.2, cy + Math.sin(a) * l];
    };
    for (let i = 0; i < spokes; i++) pen.ink([[cx, cy], [(cx + end(i)[0]) / 2, (cy + end(i)[1]) / 2], end(i)], 0.8, '#6f6a5c', 0.55, false);
    for (let k = 3; k < 17; k++) for (let i = 0; i < spokes; i++) {
      const p = end(i);
      const q = end((i + 1) % spokes);
      const t = k / 17.5;
      const a: Pt = [cx + (p[0] - cx) * t, cy + (p[1] - cy) * t];
      const b: Pt = [cx + (q[0] - cx) * t, cy + (q[1] - cy) * t];
      pen.ink([a, [(a[0] + b[0]) / 2 + (cx - (a[0] + b[0]) / 2) * 0.03, (a[1] + b[1]) / 2 + (cy - (a[1] + b[1]) / 2) * 0.03], b], 0.55, '#6f6a5c', 0.5, false);
    }
    // The zigzag band of silk below the hub.
    pen.ink(Array.from({ length: 15 }, (_, i) => [cx + (i % 2 ? 6 : -6), 212 + i * 4] as Pt), 3, '#fbf8ee', 1, false);
    pen.ink(Array.from({ length: 15 }, (_, i) => [cx + (i % 2 ? 7 : -7), 213 + i * 4] as Pt), 0.7, INK, 0.4, false);
  });
  // Head down at the hub, legs held in pairs.
  const legs: Pt[][] = [
    [[8, 176], [34, 204], [52, 244], [56, 262]],
    [[9, 172], [46, 194], [74, 224], [82, 238]],
    [[9, 164], [32, 160], [50, 156], [58, 152]],
    [[8, 160], [44, 118], [66, 74], [70, 54]],
  ];
  for (const s of [-1, 1]) for (const l of legs) {
    const pts = l.map(([x, y]) => [cx + s * x, y] as Pt);
    pen.ink(pen.curve(pts), 5, INK, 0.95);
    pen.detail(() => {
      const c = pen.curve(pts);
      for (const k of [0.3, 0.52, 0.72, 0.9]) {
        const i = Math.floor(c.length * k);
        pen.ink(c.slice(i, i + Math.max(2, Math.floor(c.length * 0.1))), 3.6, k < 0.4 ? '#a8542c' : accent, 0.95, false);
      }
    });
  }
  const ab = pen.shape([[cx, 160], [cx + 16, 150], [cx + 27, 126], [cx + 25, 102], [cx + 14, 84], [cx, 78], [cx - 14, 84], [cx - 25, 102], [cx - 27, 126], [cx - 16, 150]], main, { line: 1.5, glow: 0.5 });
  pen.detail(() => pen.clip(ab, () => {
    for (const s of [-1, 1]) {
      pen.fill(pen.curve(mirror([[28, 146], [14, 146], [9, 134], [20, 126], [30, 126]], cx, s), true), accent, 1);
      pen.fill(pen.curve(mirror([[30, 120], [16, 120], [9, 108], [20, 102], [30, 104]], cx, s), true), accent, 1);
      pen.fill(pen.curve(mirror([[26, 98], [12, 100], [7, 90], [16, 82], [26, 88]], cx, s), true), accent, 1);
      for (const y of [140, 126, 112, 98]) pen.dot(cx + s * 5, y, 1.9, accent, 1);
    }
  }));
  const ceph = pen.shape([[cx, 192], [cx + 9, 188], [cx + 12, 174], [cx + 8, 162], [cx - 8, 162], [cx - 12, 174], [cx - 9, 188]], light(second, 0.15), { line: 1.3 });
  pen.coat(ceph, 40, 1.57, 6, '#6f6a5c', 0.5);
  for (const s of [-1, 1]) pen.ink([[cx + s * 4, 191], [cx + s * 9, 201], [cx + s * 5, 208]], 2.6, INK, 0.95);
}

function mayfly(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.detail(() => {
    pen.ink(pen.curve([[40, 252], [160, 238], [360, 214]]), 9, INK, 0.75, false);
    pen.ink(pen.curve([[40, 252], [160, 238], [360, 214]]), 7, '#8a9a5c', 1, false);
  });
  const leg = (pts: Pt[]) => {
    jointed(pen, pts, 2.8, second);
    pen.detail(() => { for (let i = 1; i < pts.length; i++) pen.dot((pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2, 2.2, accent, 1); });
  };
  leg([[126, 172], [100, 156], [74, 176], [62, 188]]);
  leg([[142, 182], [130, 208], [118, 232], [108, 242]]);
  leg([[154, 184], [166, 212], [176, 228], [170, 236]]);
  // Upright sails, veined and mottled.
  for (const k of [1, 0]) {
    const wing = pen.curve([[142, 164, 1], [142 + k * 16, 120], [158 + k * 20, 66], [190 + k * 22, 26], [214 + k * 18, 24], [226 + k * 12, 52], [216 + k * 8, 102], [188, 150], [164, 168]], true);
    pen.wash(wing, light(main, 0.38), { alpha: 0.8, shade: 0.15 });
    pen.detail(() => pen.clip(wing, () => {
      for (let i = 0; i < 9; i++) pen.ink(pen.curve([[148, 164], [164 + i * 6 + k * 14, 104], [178 + i * 7 + k * 16, 20 + i * 12]]), 1, accent, 0.7);
      for (let i = 0; i < 13; i++) pen.line(138 + i * 3 + k * 10, 152 - i * 10, 220 + k * 8, 146 - i * 9, 0.6, accent, 0.4);
      for (const [x, y] of [[176, 104], [196, 82], [184, 66], [204, 56], [172, 132], [206, 100]] as Pt[]) pen.blush(x + k * 14, y, 9, 6, accent, 0.65);
    }));
    pen.outline(wing, 1.2);
  }
  const small = pen.shape([[160, 168, 1], [174, 144], [196, 136], [202, 148], [188, 166], [170, 174]], light(main, 0.3), { alpha: 0.85, line: 1.1 });
  pen.detail(() => pen.clip(small, () => { for (let i = 0; i < 4; i++) pen.line(162, 168, 184 + i * 6, 138 + i * 9, 0.8, accent, 0.6); }));
  const abdomen = pen.limb([[156, 172, 10], [198, 178, 8.4], [244, 174, 7], [286, 158, 5], [300, 150, 3]], main, { openTop: false, line: 1.3 });
  pen.detail(() => pen.clip(abdomen, () => { for (let i = 0; i < 10; i++) pen.ink([[176 + i * 12, 162 - Math.max(0, i - 4) * 3], [180 + i * 12, 176 - Math.max(0, i - 4) * 3], [175 + i * 12, 188 - Math.max(0, i - 4) * 3]], 3, second, 0.8); }));
  for (const d of [0, 1]) pen.ink(pen.curve([[300, 150], [336, 118 - d * 12], [382, 92 - d * 32]]), 1.7, accent, 0.95);
  pen.shape([[118, 164], [128, 150], [150, 152], [166, 164], [164, 182], [144, 188], [126, 180]], main, { line: 1.3 });
  pen.shape([[102, 160], [110, 150], [122, 154], [126, 168], [116, 176], [104, 172]], main, { line: 1.2 });
  pen.shape(pen.ellipse(109, 160, 6.6, 8), dark(accent, 0.3), { line: 1, glow: 0.8 });
  pen.ink([[104, 154], [96, 144], [92, 134]], 1.2, INK, 0.9);
}

/* ---------- life under the stones ---------- */

function nymph(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  const cx = 200;
  const dragon = /dragon|clubtail|darner/.test(r.id);
  pen.detail(() => pen.shape([[96, 220], [130, 70], [210, 28], [300, 80], [318, 210], [230, 284], [140, 274]], '#b9b3a2', { line: 0.8, alpha: 0.4, shade: 0.35 }));
  for (const s of [-1, 1]) {
    const w = dragon ? 5 : 5.6;
    jointed(pen, [[cx + s * 14, 104], [cx + s * 46, 86], [cx + s * 58, 58], [cx + s * 66, 46]], w, main);
    jointed(pen, [[cx + s * 16, 126], [cx + s * 58, 126], [cx + s * 84, 106], [cx + s * 94, 98]], w, main);
    jointed(pen, [[cx + s * 16, 146], [cx + s * 56, 164], [cx + s * 76, 198], [cx + s * 84, 210]], w, main);
    pen.detail(() => {
      for (const p of [[46, 86], [58, 126], [56, 164]] as Pt[]) pen.dot(cx + s * p[0], p[1], 3.4, accent, 0.7);
      if (!dragon) pen.fur([[cx + s * 18, 150], [cx + s * 40, 160], [cx + s * 58, 166], [cx + s * 76, 198]], 8, 3, s, accent, 0.8, 0.7);
    });
    pen.ink(pen.curve(dragon ? [[cx + s * 8, 66], [cx + s * 16, 54], [cx + s * 22, 46]] : [[cx + s * 8, 58], [cx + s * 30, 34], [cx + s * 70, 18]]), dragon ? 3 : 1.8, INK, 0.95);
    if (!dragon) pen.ink(pen.curve([[cx + s * 5, 236], [cx + s * 20, 260], [cx + s * 42, 288]]), 2.4, accent, 0.95);
  }
  const ab = pen.curve(
    dragon
      ? [[cx, 144], [cx + 24, 150], [cx + 36, 182], [cx + 32, 220], [cx + 12, 250], [cx, 262, 1], [cx - 12, 250], [cx - 32, 220], [cx - 36, 182], [cx - 24, 150]]
      : [[cx, 144], [cx + 16, 148], [cx + 17, 190], [cx + 9, 236], [cx, 242], [cx - 9, 236], [cx - 17, 190], [cx - 16, 148]],
    true,
  );
  pen.wash(ab, main, { shade: 0.35 });
  pen.detail(() => pen.clip(ab, () => {
    for (let i = 0; i < 9; i++) {
      const y = 158 + i * 10.4;
      pen.ink(pen.curve([[cx - 38, y - 2], [cx, y + 3], [cx + 38, y - 2]]), 1.4, INK, 0.7);
      pen.dot(cx, y - 4, 2.4, second, 0.9);
      for (const s of [-1, 1]) pen.blush(cx + s * (dragon ? 20 : 10), y - 4, 7, 3.4, second, 0.75);
    }
  }));
  pen.outline(ab, 1.4);
  for (const s of [-1, 1]) {
    const pads = dragon ? [[[4, 126], [20, 130], [24, 176], [10, 196, 1], [3, 160]]] : [[[4, 122], [23, 122], [26, 142], [12, 152, 1], [3, 140]], [[4, 142], [23, 144], [24, 164], [12, 174, 1], [3, 160]]];
    for (const p of pads as P[][]) pen.shape(mirror(p, cx, s), mix(main, second, 0.3), { line: 1.2 });
  }
  const pro = pen.shape(dragon ? [[cx, 92], [cx + 20, 98], [cx + 24, 118], [cx + 14, 132], [cx - 14, 132], [cx - 24, 118], [cx - 20, 98]] : [[cx, 88], [cx + 22, 92], [cx + 25, 108], [cx + 18, 122], [cx - 18, 122], [cx - 25, 108], [cx - 22, 92]], main, { line: 1.4 });
  pen.detail(() => pen.clip(pro, () => { for (const s of [-1, 1]) pen.outline(pen.ellipse(cx + s * 10, 108, 6, 9, s * 0.4), 2, second, 0.9); }));
  const head = pen.shape(dragon ? [[cx, 60], [cx + 22, 66], [cx + 28, 80], [cx + 16, 96], [cx - 16, 96], [cx - 28, 80], [cx - 22, 66]] : [[cx, 54], [cx + 17, 60], [cx + 22, 76], [cx + 14, 90], [cx - 14, 90], [cx - 22, 76], [cx - 17, 60]], main, { line: 1.4 });
  pen.detail(() => pen.clip(head, () => pen.ink(pen.curve([[cx - 12, 80], [cx, 68], [cx + 12, 80]]), 3, second, 0.95)));
  for (const s of [-1, 1]) pen.shape(pen.ellipse(cx + s * (dragon ? 23 : 18), 74, dragon ? 8 : 5, dragon ? 9 : 6, s * -0.3), dark(accent, 0.2), { line: 1.1, glow: 0.8 });
}

function larva(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.detail(() => {
    pen.blush(200, 246, 180, 34, '#7a6a4e', 0.4);
    pen.stipple([[40, 226], [360, 226], [360, 280], [40, 280]], 130, '#5a4c36', 0.7, 1.8, 0.5);
  });
  // The figure-of-eight wriggle of a bloodworm.
  const path: Joint[] = [[84, 126, 9], [104, 104, 11], [136, 98, 11.5], [168, 116, 11.5], [186, 148, 11.5], [208, 180, 11.5], [242, 194, 11], [276, 180, 10.5], [294, 150, 10], [312, 124, 8.6], [334, 116, 6.6]];
  const body = pen.limb(path, main, { openTop: false, line: 1.5, glow: 0.7, shade: 0.3 });
  pen.detail(() => pen.clip(body, () => {
    const c = pen.curve(path.map(([x, y]) => [x, y] as Pt));
    for (let i = 6; i < c.length - 2; i += Math.floor(c.length / 13)) {
      const dx = c[i + 1][0] - c[i - 1][0];
      const dy = c[i + 1][1] - c[i - 1][1];
      const d = Math.hypot(dx, dy) || 1;
      pen.ink([[c[i][0] - (dy / d) * 13, c[i][1] + (dx / d) * 13], c[i], [c[i][0] + (dy / d) * 13, c[i][1] - (dx / d) * 13]], 1.5, accent, 0.7);
    }
    pen.ink(c, 4, light(second, 0.2), 0.45, false);
  }));
  pen.shape(pen.ellipse(78, 132, 11, 9.6, -0.8), dark(main, 0.35), { line: 1.4, glow: 0.6 });
  pen.detail(() => { pen.dot(72, 130, 2, INK, 1); pen.dot(77, 138, 1.6, INK, 1); });
  for (const [x, y] of [[90, 142], [97, 138]] as Pt[]) pen.ink([[x, y - 4], [x + 3, y + 5], [x + 2, y + 12]], 4, dark(main, 0.1), 1);
  for (const a of [-0.5, 0, 0.5]) pen.ink([[334, 116], [344, 112 + a * 12], [354, 110 + a * 24]], 2.2, dark(main, 0.2), 0.95);
}

function caddis(pen: Pen, r: FaunaRecord): void {
  const { main, second, accent } = r.colors;
  pen.ground(222, 60, 350);
  for (const [dx, dy] of [[-20, 40], [-4, 44], [12, 42]] as Pt[]) jointed(pen, [[104 + dx * 0.4, 168], [98 + dx, 186], [92 + dx * 1.2, 166 + dy], [84 + dx * 1.2, 172 + dy]], 3.4, accent);
  const soft = pen.limb([[82, 150, 9], [104, 158, 11], [134, 164, 14]], second, { openTop: false, line: 1.2 });
  pen.detail(() => pen.clip(soft, () => { for (const x of [98, 112]) pen.ink([[x, 140], [x + 3, 158], [x - 1, 176]], 9, accent, 0.75); }));
  pen.shape(pen.ellipse(74, 146, 11, 9.4, 0.4), dark(accent, 0.1), { line: 1.3, glow: 0.6 });
  pen.detail(() => pen.dot(69, 143, 1.8, '#f0e6cc', 0.95));
  // The case: a tapering tube of chosen grains and twigs.
  const tube = pen.curve([[120, 140], [140, 134], [210, 138], [290, 152], [336, 168], [344, 178], [334, 188], [286, 196], [206, 200], [140, 192], [122, 180], [116, 160]], true);
  pen.wash(tube, dark(main, 0.3), { shade: 0.3 });
  pen.clip(tube, () => {
    for (let row = 0; row < 6; row++) for (let k = 0; k < 17; k++) {
      const x = 122 + k * 13.4 + (row % 2) * 7;
      const y = 140 + row * 11.6 + (x - 122) * 0.06;
      const s = pen.range(6, 8.6);
      const grain = pen.curve(Array.from({ length: 7 }, (_, i) => [x + Math.cos((i / 7) * 6.28) * s * pen.range(0.8, 1.1), y + Math.sin((i / 7) * 6.28) * s * 0.78 * pen.range(0.8, 1.1)] as P), true);
      pen.wash(grain, [main, second, '#9a8f86', '#6f6250', '#b59a78', '#5f5f58'][Math.floor(pen.rand() * 6)], { shade: 0.35 });
      pen.outline(grain, 0.9, INK, 0.75);
    }
  });
  pen.outline(tube, 1.6);
  for (const [a, b] of [[[196, 134], [268, 146]], [[152, 196], [236, 204]]] as Pt[][]) {
    pen.ink([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 1], b], 6.4, INK, 0.9, false);
    pen.ink([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 1], b], 4.8, '#8a6a42', 1, false);
  }
}

const DRAW: Record<SmallPlan, (pen: Pen, r: FaunaRecord) => void> = {
  frog, salamander, turtle, snake, fish, butterfly, dragonfly, beetle, bee, strider, shrimp, spider, mayfly, nymph, larva, case: caddis,
};

export function smallPlan(r: FaunaRecord): SmallPlan {
  const t = `${r.id} ${r.name}`.toLowerCase().replace(/_/g, ' ');
  if (r.group === 'fish') return 'fish';
  if (r.group === 'amphibian') return /frog|toad|peeper/.test(t) ? 'frog' : 'salamander';
  if (r.group === 'reptile') return /turtle|slider|cooter/.test(t) ? 'turtle' : 'snake';
  if (/caddis/.test(t)) return 'case';
  if (/nymph|stonefly/.test(t)) return 'nymph';
  if (/mayfly/.test(t)) return 'mayfly';
  if (/larva|midge|worm|caterpillar|leech/.test(t)) return 'larva';
  if (/dragonfly|damsel|jewelwing|darner|clubtail|skimmer|bluet|meadowhawk/.test(t)) return 'dragonfly';
  if (/butterfly|moth|swallowtail|fritillary|cloak|copper|arctic|admiral|monarch|viceroy|azure|skipper/.test(t)) return 'butterfly';
  if (/\bbee\b|bumble|wasp|hornet/.test(t)) return 'bee';
  if (/strider/.test(t)) return 'strider';
  if (/shrimp|crayfish|scud|amphipod/.test(t)) return 'shrimp';
  if (/spider|weaver|harvestman|tick/.test(t)) return 'spider';
  return r.group === 'other_invertebrate' ? 'larva' : 'beetle';
}

export function drawSmall(pen: Pen, r: FaunaRecord): void {
  DRAW[smallPlan(r)](pen, r);
}
