/**
 * The instruments carried in the hand, in metres. Anything long lies along y with its working end down. Proportions are
 * those of the real things except where a telling part (depth marks, rings, a thread) would vanish at arm's length.
 */
import { arc, F, type Finish, type Kit, type V2, type V3 } from './Kit';

const RUBBER: Finish = { color: 0x35332d, rough: 0.8 };
const HOLE: Finish = { color: 0x0b0a08, rough: 1 };

/** A stream net with a flat foot, to stand on the bed while stones are turned over above it. */
export function net(k: Kit, handle = 0.62): void {
  const w = 0.15;
  const shoulder = -0.13;
  const foot = -0.29;
  const hoop: V3[] = [[0, 0, 0], [-0.075, -0.012, 0], [-0.132, -0.055, 0], [-w, shoulder, 0], [-w, -0.21, 0], [-w + 0.006, foot + 0.012, 0], [-w + 0.03, foot, 0], [0, foot, 0], [w - 0.03, foot, 0], [w - 0.006, foot + 0.012, 0], [w, -0.21, 0], [w, shoulder, 0], [0.132, -0.055, 0], [0.075, -0.012, 0]];
  k.tube(hoop, 0.0062, F.steel, { closed: true, steps: 72, sides: 10 });
  // The bag: canvas where it is laced to the frame, then netting.
  const edge = (u: number): V2 => {
    const a = u * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const up = s > 0;
    return [Math.sign(c) * Math.abs(c) ** (up ? 0.8 : 0.35) * w, -0.15 + Math.sign(s) * Math.abs(s) ** (up ? 0.9 : 0.35) * (up ? 0.148 : 0.139)];
  };
  const bag = (u: number, d: number): V3 => {
    const [x, y] = edge(u);
    const narrow = 1 - 0.62 * d * d;
    const slack = Math.sin(u * 31 + d * 5) * 0.004 * Math.sin(Math.PI * d);
    return [x * narrow + slack, (y + 0.15) * narrow - 0.15 - 0.075 * d * d + slack, -0.2 * d - 0.01 * Math.sin(Math.PI * d)];
  };
  k.sheet(60, 3, (u, v) => {
    const p = bag(u, v * 0.17);
    const o = 0.0075 * (1 - v);
    const [x, y] = edge(u);
    return [p[0] + Math.sign(x) * Math.min(1, Math.abs(x) * 20) * o, p[1] + Math.sign(y + 0.15) * Math.min(1, Math.abs(y + 0.15) * 20) * o, p[2] + 0.004 * (1 - v)];
  }, { color: 0xb7a878, rough: 0.95, grain: 'weave' }, { metres: [0.9, 0.04] });
  const gauze: Finish = { color: 0xe6e2d2, rough: 0.9, alpha: 0.5, through: 'net' };
  k.sheet(48, 12, (u, v) => bag(u, 0.15 + 0.85 * v), gauze, { metres: [0.9, 0.21] });
  k.sheet(20, 4, (u, v) => {
    const p = bag(u, 1);
    return [p[0] * v, (p[1] + 0.225) * v - 0.225, p[2] - 0.006 * (1 - v * v)];
  }, gauze, { metres: [0.3, 0.05] });
  // Socket, ferrule and pole.
  k.turn([[0.008, -0.012], [0.0135, -0.004], [0.0135, 0.07], [0.012, 0.073]], F.steel, [0, 0, 0]);
  for (const y of [0.022, 0.05]) k.ball(0.0036, F.bright, [0, y, 0.0128], [1, 1, 0.5]);
  k.tube([[0, 0.066, 0], [0, handle, 0]], 0.0115, F.ash, { sides: 14, steps: 12 });
  k.turn([[0.0115, handle - 0.12], [0.0136, handle - 0.115], [0.0136, handle - 0.004], [0.009, handle + 0.003], [0, handle + 0.003]], RUBBER);
  k.group([w - 0.012, -0.158, 0.02], [0, 0, 0.04], () => thermometer(k, [0, 0, 0]), 1.4);
}

/** A pocket thermometer in a brass guard, spring-clipped to the frame. */
function thermometer(k: Kit, at: V3): void {
  k.group(at, [0, 0, 0], () => {
    k.tube([[0, -0.085, -0.002], [0, 0.075, -0.002]], 0.0105, F.brass, { flat: 0.55, sides: 14 });
    k.sheet(1, 1, (u, v) => [-0.0078 + 0.0156 * u, -0.05 + 0.115 * v, 0.0046], { color: 0xffffff, rough: 0.4, print: 'scale' });
    k.tube([[0, -0.066, 0.006], [0, 0.026, 0.006]], 0.0022, { color: 0xc4190f, rough: 0.15 }, { sides: 8 });
    k.tube([[0, 0.026, 0.006], [0, 0.066, 0.006]], 0.002, { color: 0xdfe4e0, rough: 0.1 }, { sides: 8 });
    k.ball(0.0052, { color: 0xc4190f, rough: 0.12 }, [0, -0.068, 0.005]);
    k.ring(0.005, 0.0012, F.brass, [0, 0.082, 0], [0, 0, 0], 16);
    for (const y of [-0.028, 0.045]) k.box(0.024, 0.007, 0.012, F.bright, [-0.004, y, -0.006]);
  });
}

/** A push tube with one side cut away, so that the soil can be read top to bottom where it lies. */
export function corer(k: Kit): void {
  const r = 0.0225;
  const [bottom, top] = [-0.3, -0.02];
  const open = 0.98;
  const wall = 0.0022;
  // Whole tube at the neck and the cutting tip; between them only the back.
  k.turn([[0.017, -0.337], [r + 0.0012, bottom - 0.004], [r + 0.0012, bottom + 0.012], [r, bottom + 0.014]], F.steel, undefined, undefined, 28);
  k.turn([[0.015, bottom + 0.004], [0.0166, -0.337]], HOLE);
  k.turn([[r, top - 0.01], [r, 0.02], [0.0125, 0.034], [0.0125, 0.13]], F.steel, undefined, undefined, 28);
  k.turn([[r, bottom], [r, top]], F.steel, undefined, undefined, 28, [open, Math.PI * 2 - open]);
  k.turn([[r - wall, top], [r - wall, bottom]], F.steel, undefined, undefined, 28, [open, Math.PI * 2 - open]);
  for (const s of [-1, 1]) k.sheet(1, 1, (u, v) => [s * Math.sin(open) * (r - wall * (s > 0 ? u : 1 - u)), bottom + (top - bottom) * v, Math.cos(open) * (r - wall * (s > 0 ? u : 1 - u))], F.bright);
  // The soil itself, read from the top.
  k.tube([[0, top - 0.004, 0.0005], [0, bottom + 0.004, 0.0005]], (t) => r - wall - 0.0006 - 0.0012 * Math.sin(t * 40) ** 2, { color: 0xffffff, rough: 1, grain: 'profile' }, { sides: 26, steps: 34 });
  // Depth, painted beside the slot every ten centimetres.
  k.sheet(6, 1, (u, v) => {
    const a = open + 0.02 + 0.95 * u;
    return [Math.sin(a) * (r + 0.0004), top + 0.002 + (bottom - top - 0.004) * (1 - v), Math.cos(a) * (r + 0.0004)];
  }, { color: 0xffffff, rough: 0.5, print: 'depth' });
  // Cross handle.
  k.turn([[0.0165, 0.116], [0.0165, 0.156]], F.steel);
  k.turn([[0, 0.158], [0.0165, 0.156]], F.steel);
  k.tube([[-0.05, 0.136, 0], [0.05, 0.136, 0]], 0.0095, F.steel);
  for (const s of [-1, 1]) {
    k.group([s * 0.022, 0.136, 0], [0, 0, (-s * Math.PI) / 2], () => k.turn([[0.0128, 0], [0.0162, 0.003], [0.015, 0.02], [0.0178, 0.055], [0.0162, 0.088], [0.0184, 0.098], [0.013, 0.105], [0, 0.106]], F.darkWood, undefined, undefined, 18));
  }
}

/** The pale rod of wood a borer brings out, a ring for every year and bark at its outer end. */
export function treeCore(k: Kit, length: number, r: number): void {
  k.tube([[0, 0, 0], [0, length, 0]], r, { color: 0xe3b36e, rough: 0.62, grain: 'core' }, { sides: 18, steps: 90 });
  k.tube([[0, length, 0], [0, length + 0.011, 0]], (t) => r * (1.12 - 0.1 * t), { color: 0x6b4c36, rough: 1, grain: 'bark' }, { sides: 14, steps: 6 });
}

/** A hollow threaded bit in a cross handle, with its extractor drawn half out and a core lying in it. */
export function borer(k: Kit, options: { core?: boolean } = {}): void {
  const { core = true } = options;
  const r = 0.0098;
  k.turn([[r, -0.202], [r, 0.02], [0.0155, 0.026], [0.0155, 0.078], [0.0128, 0.082]], F.steel, undefined, undefined, 24);
  // Two threads winding up from a sharp hollow mouth.
  k.turn([[0.0062, -0.254], [0.0076, -0.245], [r + 0.0004, -0.202]], F.bright, undefined, undefined, 24);
  k.turn([[0.005, -0.236], [0.0062, -0.254]], HOLE);
  for (const start of [0, Math.PI]) {
    const helix = Array.from({ length: 34 }, (_, i): V3 => {
      const t = i / 33;
      const a = start + t * Math.PI * 4.4;
      const q = 0.0076 + 0.0054 * Math.min(1, t * 1.8);
      return [Math.cos(a) * q, -0.249 + 0.066 * t, Math.sin(a) * q];
    });
    k.tube(helix, (t) => 0.0034 * Math.min(1, t * 6 + 0.2) * Math.min(1, (1 - t) * 6 + 0.1), F.bright, { sides: 8, steps: 90 });
  }
  k.group([0, 0.052, 0], [0, 0, Math.PI / 2], () => {
    k.turn([[0, -0.152], [0.0105, -0.152], [0.0135, -0.149], [0.0135, 0.149], [0.0105, 0.152], [0, 0.152]], { color: 0x3f5b46, rough: 0.42, grain: 'enamel' }, undefined, undefined, 20);
    for (const s of [-1, 1]) k.turn([[0.0139, s * 0.128 - 0.006], [0.0139, s * 0.128 + 0.006]], F.steel);
  });
  k.turn([[0.0128, 0.082], [0.0165, 0.083], [0.0165, 0.092], [0.006, 0.093]], F.brass);
  if (!core) return;
  // The extractor is a springy half-round tongue.
  k.turn([[0.0068, 0.09], [0.0068, 0.25]], F.bright, undefined, undefined, 16, [Math.PI * 0.55, Math.PI * 1.45]);
  k.turn([[0.0062, 0.25], [0.0062, 0.09]], F.bright, undefined, undefined, 16, [Math.PI * 0.55, Math.PI * 1.45]);
  k.group([0, 0.1, 0.001], [0, 0, 0], () => treeCore(k, 0.135, 0.0058));
}

/** A folding lens: steel rim, thick glass, swung out of the case that covers it in the pocket. */
export function loupe(k: Kit): void {
  const R = 0.034;
  k.group([0, 0.036, 0], [Math.PI / 2, 0, 0], () => {
    k.turn([[R - 0.004, -0.0062], [R + 0.001, -0.0066], [R + 0.0032, -0.0045], [R + 0.0032, 0.0045], [R + 0.001, 0.0066], [R - 0.004, 0.0062]], F.bright, undefined, undefined, 56);
    k.turn([[R - 0.004, 0.0062], [R - 0.0044, 0], [R - 0.004, -0.0062]], { color: 0x6b6b66, rough: 0.5, metal: 0.6 }, undefined, undefined, 56);
    // Both faces bulge.
    const lens: V2[] = [];
    for (let i = -8; i <= 8; i++) lens.push([(R - 0.0042) * Math.cos((i / 8) * (Math.PI / 2)) ** 0.82, Math.sin((i / 8) * (Math.PI / 2)) * 0.0086]);
    lens[0][0] = lens[16][0] = 0;
    k.turn(lens, { color: 0xf2f7f4, rough: 0.02, alpha: 0.05, through: 'lens' }, undefined, undefined, 56);
  });
  // Tongue, pivot and the two leaves of the case.
  k.box(0.013, 0.02, 0.0072, F.bright, [0, -0.005, 0]);
  const leaf: V2[] = [...arc(0, 0, 0.0125, 0.35, Math.PI - 0.35, 10), ...arc(0, -0.056, 0.0345, Math.PI - 0.16, Math.PI * 2 + 0.16, 26)];
  k.group([0, -0.011, 0], [0, 0, 0.62], () => {
    for (const s of [-1, 1]) {
      k.plate(leaf, 0.0024, F.steel, [0, 0, s * 0.0062], undefined, 0.0009);
      k.plate(leaf.map(([x, y]): V2 => [x * 0.8, (y + 0.05) * 0.8 - 0.05]), 0.0012, { color: 0x33302a, rough: 0.5, grain: 'leather' }, [0, -0.002, s * 0.0076], undefined, 0.0005);
    }
    k.ring(0.0075, 0.0014, F.brass, [0, -0.093, 0], [0, 0.5, 0], 20);
  });
  k.turn([[0, -0.0098], [0.0048, -0.0094], [0.0052, -0.0074], [0.0052, 0.0074], [0.0048, 0.0094], [0, 0.0098]], F.brass, [0, -0.011, 0], [Math.PI / 2, 0, 0], 18);
}

/** A leather-cased winding tape with its end drawn out to the right, or with `side` -1 to the left, where its numbers stand on their heads. */
export function tapeCase(k: Kit, pull = 0.12, side: 1 | -1 = 1): void {
  const R = 0.05;
  k.group([0, 0, 0], [Math.PI / 2, 0, 0], () => {
    k.turn([[0, -0.0145], [R - 0.004, -0.0145], [R, -0.0115], [R, 0.0115], [R - 0.004, 0.0145], [0, 0.0145]], F.leather, undefined, undefined, 48);
    for (const s of [-1, 1]) k.ring(R - 0.0045, 0.0009, { color: 0xd9c493, rough: 0.9 }, [0, s * 0.0147, 0], [Math.PI / 2, 0, 0], 60);
    k.turn([[R + 0.0004, -0.0035], [R + 0.0012, -0.003], [R + 0.0012, 0.003], [R + 0.0004, 0.0035]], F.brass, undefined, undefined, 48);
    k.turn([[0.019, 0.0145], [0.019, 0.0162], [0.0172, 0.0172], [0, 0.0172]], F.brass, undefined, undefined, 32);
  });
  // The folding crank.
  k.group([0, 0, 0.0185], [0, 0, 0.72], () => {
    k.plate([...arc(0, 0, 0.0062, Math.PI / 2, Math.PI * 1.5, 8), ...arc(0.034, 0, 0.005, -Math.PI / 2, Math.PI / 2, 8)], 0.0024, F.brass);
    k.turn([[0, -0.002], [0.0035, -0.002], [0.0035, 0.003], [0.0052, 0.005], [0.0056, 0.013], [0.0035, 0.0155], [0, 0.0155]], F.darkWood, [0.034, 0, 0], [Math.PI / 2, 0, 0], 14);
    k.ball(0.0036, F.bright, [0, 0, 0.0014], [1, 1, 0.6]);
  });
  // The mouth, and linen tape with its ring.
  k.box(0.015, 0.012, 0.024, F.brass, [side * 0.043, -0.04, 0], [0, 0, side * 0.05], 0.0015);
  const y0 = -0.0435;
  // It leaves the case on edge and is let twist, so that its numbers face the reader.
  const run = (t: number): V3 => [side * (0.046 + pull * t), y0 + 0.002 - 0.009 * Math.sin(Math.PI * t * 0.95) + 0.02 * t * t * t, 0.012 * t];
  k.sheet(40, 2, (u, v) => {
    const p = run(u);
    const a = (Math.PI / 2) * (1 - Math.min(1, u * 3.4)) ** 2 + 0.22;
    const s = (v - 0.5) * 0.026 * Math.min(1, 0.8 + u * 2);
    return [p[0], p[1] + s * Math.cos(a), p[2] - s * Math.sin(a)];
  }, { color: 0xffffff, rough: 0.6, print: 'tape' }, { print: (u, v) => (side > 0 ? [u, v] : [u, 1 - v]) });
  const end = run(1);
  k.box(0.008, 0.028, 0.004, F.brass, end, [-0.22, 0, 0], 0.0012);
  k.ring(0.0098, 0.0016, F.brass, [end[0] + side * 0.0125, end[1], end[2]], [-0.22, 0.3, 0], 26);
}

/** A sighting clinometer: a small alloy block with a floating scale behind a window and an eyehole in its edge. */
export function clinometer(k: Kit): void {
  k.box(0.07, 0.052, 0.017, { color: 0x8c9094, rough: 0.36, metal: 0.85, grain: 'steel' }, undefined, undefined, 0.004);
  k.group([-0.006, 0, 0.0085], [Math.PI / 2, 0, 0], () => {
    k.turn([[0.0225, -0.001], [0.0225, 0.0018], [0.0205, 0.0022], [0.0205, 0.0004]], F.black, undefined, undefined, 40);
  });
  const spot = (u: number, v: number): V2 => [Math.sin(u * Math.PI * 2) * 0.5 * v, Math.cos(u * Math.PI * 2) * 0.5 * v];
  k.sheet(30, 1, (u, v) => [-0.006 - spot(u, v)[0] * 0.0414, spot(u, v)[1] * 0.0414, 0.0092], { color: 0xffffff, rough: 0.22, print: 'dial' }, { print: (u, v) => [0.5 - spot(u, v)[0], 0.5 + spot(u, v)[1]] });
  k.turn([[0.0068, 0], [0.0068, 0.0025], [0.004, 0.0028], [0.0036, 0.0006], [0, 0.0006]], F.black, [0.034, 0.012, 0], [0, 0, -Math.PI / 2], 20);
  k.ring(0.0055, 0.0011, F.brass, [-0.037, -0.019, 0], [0.3, 0.2, 0], 18);
}

/** An ear trumpet: a wide mouth to gather sound, narrowing through a bend to a tip for the ear. */
export function horn(k: Kit): void {
  // Axis of the horn from the mouth (at +y) back to the tip.
  const line: V3[] = [[0, 0.13, 0], [0, 0.07, 0], [0, 0.0, 0], [0.002, -0.06, 0], [0.014, -0.106, 0], [0.042, -0.13, 0], [0.07, -0.116, 0], [0.079, -0.09, 0]];
  const r = (t: number) => 0.0066 + 0.026 * (1 - t) ** 1.15 + 0.047 * Math.max(0, 1 - t * 2.9) ** 2.6;
  k.tube(line, r, F.brass, { sides: 40, steps: 60, cap: false, up: [0, 0, 1] });
  k.tube(line.slice(0, 4), (t) => r(t * 0.66) - 0.0016, { color: 0x8a6630, rough: 0.42, metal: 1, grain: 'brass' }, { sides: 40, steps: 40, up: [0, 0, 1] });
  k.group([0, 0.13, 0], [Math.PI / 2, 0, 0], () => k.ring(0.0788, 0.0032, F.brass, undefined, undefined, 56));
  for (const [y, q] of [[0.028, 0.0215], [-0.03, 0.0172]] as V2[]) k.turn([[q + 0.0006, y - 0.004], [q + 0.0026, y - 0.002], [q + 0.0026, y + 0.002], [q + 0.0014, y + 0.004]], F.brass, undefined, undefined, 36);
  // The tip that goes in the ear, turned from pale horn.
  k.group([0.079, -0.09, 0], [0, 0, -0.16], () => {
    k.turn([[0.0076, -0.006], [0.0098, -0.003], [0.0098, 0.003], [0.0076, 0.005]], F.brass, undefined, undefined, 24);
    k.turn([[0.0066, 0.004], [0.0072, 0.01], [0.0125, 0.018], [0.0148, 0.026], [0.0136, 0.034], [0.0088, 0.041], [0.0036, 0.0435], [0.003, 0.034]], { color: 0xe6d3a6, rough: 0.25 }, undefined, undefined, 28);
    k.turn([[0.0031, 0.0425], [0, 0.04]], HOLE, undefined, undefined, 12);
  });
}

/** A field card of centimetres and inches. */
export function card(k: Kit): void {
  k.sheet(10, 4, (u, v) => [(u - 0.5) * 0.17, (v - 0.5) * 0.058, 0.0007 + 0.002 * Math.sin(Math.PI * u)], { color: 0xffffff, rough: 0.7, print: 'card' });
  k.sheet(10, 4, (u, v) => [(0.5 - u) * 0.17, (v - 0.5) * 0.058, -0.0007 + 0.002 * Math.sin(Math.PI * u)], { color: 0xe9dfc2, rough: 0.8, grain: 'paper' });
}

/** Height (m) of a fox-sized dog track, standing out of the plaster as it was pressed into the mud. */
function paw(x: number, y: number): number {
  const dome = (cx: number, cy: number, rx: number, ry: number, turn: number, h: number) => {
    const [dx, dy] = [x - cx, y - cy];
    const [a, b] = [(dx * Math.cos(turn) + dy * Math.sin(turn)) / rx, (-dx * Math.sin(turn) + dy * Math.cos(turn)) / ry];
    const d = a * a + b * b;
    return d < 1 ? h * Math.sqrt(1 - d) ** 0.7 : 0;
  };
  let h = 0;
  for (const s of [-1, 1]) {
    h = Math.max(h, dome(s * 0.0092, 0.0245, 0.0068, 0.0108, -s * 0.06, 0.0085), dome(s * 0.0246, 0.0095, 0.0066, 0.0104, s * -0.3, 0.008));
    h = Math.max(h, dome(s * 0.0098, 0.0395, 0.0014, 0.0034, -s * 0.05, 0.0065), dome(s * 0.0292, 0.0238, 0.0014, 0.0032, -s * 0.3, 0.006));
    h = Math.max(h, dome(s * 0.0108, -0.019, 0.0092, 0.0086, s * 0.35, 0.0082));
  }
  return Math.max(h, dome(0, -0.0105, 0.0128, 0.0112, 0, 0.0092));
}

/** Plaster of Paris lifted from a track, mud still in its creases. */
export function cast(k: Kit, size = 1): void {
  const edge = (a: number) => 0.0555 * (1 + 0.045 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 5 + 2) + 0.015 * Math.sin(a * 11));
  const top = (r: number, a: number): V3 => {
    const q = edge(a) * r;
    const [x, y] = [Math.sin(a) * q * 0.92, Math.cos(a) * q * 1.06];
    const lip = r > 0.93 ? -0.006 * ((r - 0.93) / 0.07) ** 2 : 0;
    return [x * size, y * size, (0.011 + lip + paw(x, y + 0.001) + 0.0006 * Math.sin(x * 240) * Math.sin(y * 190)) * size];
  };
  k.sheet(k.fine > 1 ? 92 : 64, k.fine > 1 ? 50 : 30, (u, v) => top(Math.max(1e-4, 1 - v), u * Math.PI * 2), F.plaster, {
    tint: (u, v) => {
      const [x, y] = top(Math.max(1e-4, 1 - v), u * Math.PI * 2);
      const at = paw(x / size, y / size + 0.001);
      const near = Math.max(paw(x / size + 0.0025, y / size + 0.001), paw(x / size - 0.0025, y / size + 0.001), paw(x / size, y / size + 0.0035), paw(x / size, y / size - 0.0015));
      // Mud lies in the angle where each pad meets the slab.
      const mud = at < 0.0035 && near > 0 ? 0.8 : at < 0.0055 && at > 0 ? 0.35 : at ? 0 : 0.14;
      return [1 - 0.55 * mud, 1 - 0.68 * mud, 1 - 0.8 * mud];
    },
  });
  k.sheet(48, 3, (u, v) => {
    const a = u * Math.PI * 2;
    const p = top(1, a);
    return [p[0] * (1 - 0.03 * v), p[1] * (1 - 0.03 * v), p[2] * (1 - v) - 0.004 * v * size];
  }, F.plaster);
}

/** A garden spade: dished blade with folded treads, riveted socket, ash shaft and a D grip. */
export function spade(k: Kit, shaft = 0.44): void {
  const w = 0.088;
  const h = 0.255;
  const blade = (z0: number) => (u: number, v: number): V3 => {
    const s = u * 2 - 1;
    const round = v > 0.72 ? 1 - 0.32 * ((v - 0.72) / 0.28) ** 2.2 : 1;
    const x = s * w * round * (1 - 0.05 * v);
    const tip = 0.014 * (1 - s * s) * Math.max(0, (v - 0.7) / 0.3) ** 2;
    return [x, -h * v - tip, z0 - 0.016 * (1 - s * s) + 0.012 * v * v + 0.004 * Math.exp(-s * s * 40) * (1 - v)];
  };
  // Ground bright at the edge, dark where the soil never scours it.
  const worn = (_: number, v: number): V3 => {
    const q = 0.52 + 0.6 * v ** 1.6;
    return [q, q * 0.98, q * 0.94];
  };
  const face: Finish = { color: 0xb6b7b4, rough: 0.36, metal: 0.95, grain: 'steel' };
  k.sheet(16, 22, blade(0.0012), face, { tint: worn });
  k.sheet(16, 22, (u, v) => blade(-0.0012)(1 - u, v), face, { tint: worn });
  for (const s of [-1, 1]) k.box(0.066, 0.007, 0.019, F.steel, [s * 0.053, 0.001, -0.0035], [0, 0, s * 0.02], 0.002);
  // Socket, open at the back, tapering up the shaft.
  k.turn([[0.0165, -0.075], [0.0205, -0.02], [0.0205, 0.02], [0.0178, 0.14], [0.0165, 0.142]], F.steel, [0, 0, -0.008]);
  k.ball(0.0165, F.steel, [0, -0.075, -0.0085], [1, 1.9, 0.8]);
  for (const y of [0.045, 0.105]) k.ball(0.004, F.bright, [0, y, 0.0106], [1, 1, 0.5]);
  k.tube([[0, 0.12, -0.008], [0, shaft, -0.004]], 0.0158, F.ash, { sides: 16, steps: 16 });
  const top = shaft + 0.095;
  for (const s of [-1, 1]) k.tube([[s * 0.004, shaft - 0.035, -0.004], [s * 0.018, shaft + 0.018, -0.004], [s * 0.046, shaft + 0.052, -0.004], [s * 0.05, top, -0.004]], (t) => 0.0125 - 0.003 * t, F.ash, { sides: 12, steps: 22, up: [0, 0, 1] });
  k.turn([[0.0172, shaft - 0.05], [0.0172, shaft - 0.026]], F.steel, [0, 0, -0.004]);
  k.group([0, top - 0.004, -0.004], [0, 0, Math.PI / 2], () => k.turn([[0, -0.062], [0.0125, -0.062], [0.0135, -0.056], [0.0135, -0.04], [0.0158, 0], [0.0135, 0.04], [0.0135, 0.056], [0.0125, 0.062], [0, 0.062]], F.darkWood, undefined, undefined, 18));
}
