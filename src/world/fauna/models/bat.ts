import { Loft, MeshKit, mixRgb, ramp, rgb, type Station, type Weights } from './MeshKit';
import { EYE, fur } from './quadKit';
import { glance, type AnimalModel, type Animator } from './Rig';

/* ---------------------------------------------------------------- little brown bat (unit = head and body) */

function buildBat(lengthCm: number) {
  const k = new MeshKit(lengthCm / 100, 0.24);
  const coat = rgb(0x7d5f46);
  const skin = rgb(0x43362f);
  k.bone('root', null, 0, 0, 0);
  k.bone('body', 'root', 0, 0.2, 0);
  k.bone('head', 'body', 0, 0.24, 0.27);
  for (const [n, s] of [['L', 1], ['R', -1]] as const) {
    k.bone(`w${n}1`, 'body', s * 0.12, 0.25, 0.12);
    k.bone(`w${n}2`, `w${n}1`, s * 0.52, 0.25, 0.12);
    k.bone(`fold${n}`, 'body', s * 0.1, 0.2, 0.05);
  }
  const st: Station[] = [
    [-0.475, 0.205, -0.47, 0.18, 0.016],
    [-0.41, 0.245, -0.41, 0.14, 0.058],
    [-0.3, 0.31, -0.3, 0.1, 0.115],
    [-0.1, 0.34, -0.1, 0.06, 0.15],
    [0.1, 0.34, 0.1, 0.07, 0.15],
    [0.22, 0.33, 0.24, 0.12, 0.115],
    [0.3, 0.35, 0.32, 0.15, 0.1],
    [0.4, 0.33, 0.4, 0.16, 0.088],
    [0.48, 0.27, 0.47, 0.17, 0.052],
    [0.51, 0.235, 0.5, 0.185, 0.02],
  ];
  const body = k.loft(new Loft(st, st.map((_, i) => (i < 5 ? 'body' : 'head'))), 12, [1, 1, 2, 2, 2, 2, 2, 2, 1], (p) => fur(mixRgb(coat, rgb(0xa68c70), ramp(0.55, 0.8, p.s)), { m: skin, d: (p.t - 8) * 0.05, grain: 0.4, gloss: p.t > 8 ? 0.1 : -0.7 }));
  for (const s of [1, -1]) {
    const n = s > 0 ? 'L' : 'R';
    const finger = [0, 0.3, 0.52, 0.72, 0.88, 1];
    // Membrane from the ankle to the long finger tips, scalloped between the finger bones.
    k.sheet(
      8,
      3,
      (u, v) => {
        const x = 0.1 + u * 1.3;
        const lead = 0.18 + 0.2 * Math.sin(Math.min(1, u * 2.4) * Math.PI * 0.5) - 0.42 * u ** 2.4;
        const near = Math.min(...finger.map((q) => Math.abs(q - u)));
        const trail = -0.34 + 0.05 * u + 0.22 * u ** 3 + near * 0.7;
        return [s * x, 0.25 + 0.03 * Math.sin(v * Math.PI), lead + (trail - lead) * v];
      },
      (u): Weights => {
        const t = ramp(0.22, 0.42, u);
        return [[`w${n}1`, 1 - t], [`w${n}2`, t]];
      },
      [0, 1, 0],
      (u, v) => ({ c: mixRgb(skin, rgb(0x3b2f2a), v), m: rgb(0x4d3c33), d: v < 0.1 ? 0.03 : -0.03, streaks: 0.15 + u * 0.1, gloss: 0.12 }),
      undefined,
      (u, v) => [v * 0.8, u * 2],
    );
    // Folded wing: forearm along the flank, long fingers bundled back from the wrist, a flap of membrane between.
    k.tube([[s * 0.1, 0.22, -0.16, 0.02, 0.018], [s * 0.155, 0.2, -0.05, 0.034, 0.02], [s * 0.165, 0.22, 0.12, 0.028, 0.02], [s * 0.145, 0.245, 0.245, 0.02, 0.018], [s * 0.13, 0.245, 0.27, 0.006]], `fold${n}`, 7, 1, () => ({ c: mixRgb(skin, coat, 0.25), gloss: 0.12 }));
    k.tube([[s * 0.145, 0.24, 0.25, 0.012, 0.01], [s * 0.172, 0.2, 0.1, 0.045, 0.014], [s * 0.168, 0.18, -0.12, 0.06, 0.016], [s * 0.13, 0.17, -0.32, 0.036, 0.013], [s * 0.09, 0.17, -0.43, 0.006]], `fold${n}`, 7, 1, () => ({ c: skin, gloss: 0.12, streaks: 0.25 }));
    // Rounded, funnel-shaped ears with the bare skin showing inside.
    k.sheet(
      4,
      4,
      (u, v) => {
        const half = 0.052 * Math.sqrt(1 - (u * 0.98) ** 2.6) * (0.6 + 0.4 * Math.min(1, u * 3));
        const c = v * 2 - 1;
        return [s * (0.05 + 0.035 * u + c * half), 0.29 + 0.14 * u, 0.33 - (1 - c * c) * 0.035 * (1 - u * 0.6)];
      },
      'head',
      [0, 0, 1],
      () => ({ c: mixRgb(skin, coat, 0.45), gloss: 0.05 }),
      () => fur(mixRgb(coat, skin, 0.35)),
    );
    const e = body.find(0.45, 0.255, 6);
    k.patch(body, e.t, s * e.a, 0.014, EYE, { n: 6, dome: 0.4 });
  }
  return k.build();
}

const batMotion: Animator = (r, s) => {
  const { w, time, seed } = s;
  const fly = ramp(0.1, 0.6, w.fly);
  const f = time * 11 * Math.PI * 2 + seed * 11;
  r.move('root', 0, Math.sin(f) * -0.05 * fly, 0);
  // Roosting bats cling head-down against bark in front of them.
  r.rot('body', (1 - fly) * 1.45, glance(time, seed, 1.1) * 0.15 * fly);
  r.rot('head', (1 - fly) * -0.5, glance(time, seed, 2.3) * 0.5 * (1 - fly));
  for (const [n, side] of [['L', 1], ['R', -1]] as const) {
    r.scale(`w${n}1`, fly);
    r.scale(`fold${n}`, 1 - fly);
    r.rot(`w${n}1`, Math.cos(f) * 0.25, 0, side * (Math.sin(f) * 0.8 + 0.12));
    r.rot(`w${n}2`, 0, side * -0.15, side * (Math.sin(f - 1) * 0.6));
  }
};

export const littleBrownBat: AnimalModel = { build: (cm) => buildBat(cm), animate: batMotion, stride: 1 };
