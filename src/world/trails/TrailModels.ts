import * as THREE from 'three/webgpu';
import type { BogBridge, Cairn, Crossing, TrailSign } from '../../nature/Trails';
import { Sculpt, add, tint, type Ground, type Paint, type V3 } from '../evidence/Sculpt';

/** Turn (radians) of an arrow that points right as drawn. */
const ARROW = { left: Math.PI, right: 0, ahead: -Math.PI / 2, back: Math.PI / 2 } as const;

/** Height (m) of a sign board, and the gap between boards. */
const BOARD = 0.165;
const GAP = 0.018;
const TOP = 1.72;

const silver = (k = 1): Paint => ({ color: tint('#8c8375', k), aux: [0, 0.25, 0, 0.5] });
const stained = (k = 1): Paint => ({ color: tint('#6b4c31', k), aux: [0, 0.1, 0, 0.5] });
const lichened = (seed: number) => (p: V3): Paint => ({
  color: tint('#8f8a80', 0.86 + 0.2 * Math.sin(p[0] * 5 + p[2] * 3 + seed)),
  aux: [0.02, 0.5 + 0.35 * Math.sin(p[0] * 3.1 + p[1] * 4 + seed), 0, 0.5],
});

/** One row of the lettering sheet: where its board is, and which strip of the texture it shows. */
interface Lettering {
  corners: [V3, V3, V3, V3];
  normal: V3;
  row: number;
  width: number;
}

const signWidth = (s: TrailSign): number => Math.max(...s.boards.map((b) => 0.33 + (b.text.length + (b.metres === null ? 0 : 7)) * (b.metres === null ? 0.066 : 0.056)));

/** Lettering for every sign on one sheet, so all of it draws at once. */
export class SignLettering {
  readonly mesh: THREE.Mesh;

  constructor(signs: readonly TrailSign[], heightAt: (x: number, z: number) => number) {
    const rows: Lettering[] = [];
    const words: TrailSign['boards'] = [];
    for (const s of signs) {
      const f = frameOf(s);
      const w = signWidth(s);
      s.boards.forEach((b, i) => {
        const y = heightAt(s.x, s.z) + TOP - i * (BOARD + GAP);
        const at = (side: number, up: number): V3 => [s.x + f.right[0] * side + f.out[0] * 0.066, y + up, s.z + f.right[2] * side + f.out[2] * 0.066];
        rows.push({ corners: [at(-w / 2, -BOARD / 2), at(w / 2, -BOARD / 2), at(w / 2, BOARD / 2), at(-w / 2, BOARD / 2)], normal: f.out, row: words.length, width: w });
        words.push(b);
      });
    }
    this.mesh = new THREE.Mesh(this.geometry(rows, words.length), this.material(rows, words));
    this.mesh.name = 'trail-lettering';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  private geometry(rows: readonly Lettering[], count: number): THREE.BufferGeometry {
    const pos: number[] = [];
    const nrm: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (const r of rows) {
      const k = pos.length / 3;
      r.corners.forEach((c, i) => {
        pos.push(...c);
        nrm.push(...r.normal);
        uvs.push(i === 1 || i === 2 ? 1 : 0, 1 - (r.row + (i < 2 ? 1 : 0)) / count);
      });
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    return g;
  }

  private material(rows: readonly Lettering[], words: TrailSign['boards']): THREE.MeshStandardNodeMaterial {
    const W = 768;
    const H = 64;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H * words.length;
    const g = c.getContext('2d')!;
    words.forEach((b, i) => {
      // Letters keep their proportions whatever the board's length.
      const across = W / rows[i].width;
      const k = (H / BOARD) * 0.074;
      g.save();
      g.translate(0, H * (i + 0.5));
      g.scale(across / (H / BOARD), 1);
      const right = (rows[i].width * H) / BOARD;
      g.font = `${b.metres === null ? k * 1.28 : k * 1.12}px 'Franklin Gothic Demi', 'Franklin Gothic Medium', 'Arial Narrow', Arial, sans-serif`;
      g.textBaseline = 'middle';
      const cut = (text: string, x: number, align: CanvasTextAlign) => {
        g.textAlign = align;
        // A router leaves a shadowed upper lip; the paint sits in the bottom of the cut.
        g.fillStyle = 'rgba(28, 18, 10, 0.85)';
        g.fillText(text, x - 0.4, 0.4);
        g.fillStyle = '#e4d6ae';
        g.fillText(text, x + 0.5, 2);
      };
      const arrow = (turn: number, x: number) => {
        for (const [color, dx, dy] of [['rgba(28, 18, 10, 0.85)', -0.4, -1.2], ['#e4d6ae', 0.5, 0.5]] as const) {
          g.save();
          g.translate(x + dx, dy);
          g.rotate(turn);
          g.strokeStyle = color;
          g.lineWidth = 4.2;
          g.beginPath();
          g.moveTo(-15, 0);
          g.lineTo(13, 0);
          g.moveTo(4, -9);
          g.lineTo(14, 0);
          g.lineTo(4, 9);
          g.stroke();
          g.restore();
        }
      };
      const text = b.text.toUpperCase();
      if (b.metres === null) cut(text, right / 2, 'center');
      else {
        arrow(ARROW[b.arrow!], 27);
        cut(text, 53, 'left');
        cut(`${b.metres} m`, right - 13, 'right');
      }
      g.restore();
    });
    // Weather takes a little of every letter.
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < words.length * 260; i++) {
      const v = Math.sin(i * 91.7) * 43758.5;
      const x = (v - Math.floor(v)) * W;
      const w = Math.sin(i * 17.3 + 2) * 9731.3;
      const y = (w - Math.floor(w)) * c.height;
      g.fillStyle = `rgba(0,0,0,${0.12 + ((i * 7) % 10) * 0.035})`;
      g.fillRect(x, y, 2 + ((i * 13) % 14), 1);
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mat = new THREE.MeshStandardNodeMaterial({ map, transparent: true, depthWrite: false, roughness: 0.9 });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -2;
    return mat;
  }
}

function frameOf(s: TrailSign): { out: V3; right: V3 } {
  const r = (s.faces * Math.PI) / 180;
  const out: V3 = [Math.sin(r), 0, -Math.cos(r)];
  // The reader's right: they look back along `out`.
  return { out, right: [out[2], 0, -out[0]] };
}

/** A post and routed boards. Built about the foot of the post, in world directions. */
export function buildSign(s: TrailSign, seed: number, ground: Ground): THREE.Group {
  const k = new Sculpt(seed, ground);
  const { out, right } = frameOf(s);
  const w = signWidth(s);
  const posts = w > 1.15 ? [-w * 0.32, w * 0.32] : [0];
  for (const side of posts) {
    const x = right[0] * side;
    const z = right[2] * side;
    const lean = k.jit(0.02);
    k.tube(
      [[x, ground(x, z) - 0.35, z], [x + lean * 0.4, 0.8, z], [x + lean, TOP + 0.17 + k.jit(0.03), z + lean]],
      (t) => 0.052 - t * 0.006,
      { layer: 'wood', cols: 9, rows: 6, paint: (a, y) => ({ color: tint('#8c8375', 0.8 + 0.16 * Math.sin(a * 3 + y * 5)), aux: [Math.max(0, 0.75 - y * 0.9), 0.35, 0, 0.5] }), capEnd: { layer: 'endgrain', paint: silver(0.8), bulge: 0.01 } },
    );
  }
  s.boards.forEach((_, i) => {
    const y = TOP - i * (BOARD + GAP);
    const tilt = k.jit(0.006);
    const mid: V3 = [out[0] * 0.049, y, out[2] * 0.049];
    const a = add(add(mid, right, -w / 2), [0, 1, 0], tilt);
    const b = add(add(mid, right, w / 2), [0, 1, 0], -tilt);
    k.board(a, b, BOARD, 0.03, out, stained(0.86 + k.rand() * 0.22), 'wood');
    for (const side of posts) {
      // Carriage bolts, bleeding a little rust.
      k.pebble(add(add(mid, right, side), out, 0.016), [0.018, 0.018, 0.018], () => ({ color: tint('#4a3a30') }), 'rust');
    }
  });
  return k.build('trail-sign');
}

/** Stones stacked by passing hands, each layer resting in the joints of the one below. */
export function buildCairn(c: Cairn, ground: Ground): THREE.Group {
  const k = new Sculpt(c.seed, ground);
  const paint = lichened(c.seed);
  let y = -0.06;
  let r = 0.36 + c.height * 0.26;
  for (let layer = 0; y < c.height; layer++) {
    const h = 0.15 + k.rand() * 0.07;
    const n = Math.max(1, Math.round((r * 6.28) / 0.42) - (layer > 2 ? 1 : 0));
    const turn = k.rand() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * 6.28 + k.jit(0.14);
      const out = n > 1 ? r * (0.62 + k.jit(0.06)) : 0;
      const x = Math.cos(a) * out;
      const z = Math.sin(a) * out;
      const base = layer === 0 ? ground(x, z) : 0;
      k.stone([x, base + y + h / 2, z], [0.4 + k.rand() * 0.14, h * 1.22, 0.3 + k.rand() * 0.12], { round: 0.42, cuts: 6, rotation: [k.jit(0.12), -a + k.jit(0.4), k.jit(0.12)], paint });
    }
    // Rubble fills the heart, so no daylight shows.
    if (n > 2) k.stone([0, y + h / 2, 0], [r * 1.05, h * 1.1, r * 1.05], { round: 0.5, cuts: 5, paint });
    y += h * 0.9;
    r *= 0.77;
  }
  // One pale stone on top, to catch the eye in cloud.
  k.stone([k.jit(0.03), y + 0.07, k.jit(0.03)], [0.2, 0.17, 0.16], { round: 0.5, cuts: 5, rotation: [k.jit(0.2), k.rand() * 6, k.jit(0.2)], paint: () => ({ color: tint('#d9d5cb'), aux: [0, 0.1, 0, 0.5] }) });
  return k.build('cairn');
}

/** Height (m) of a bridge deck above the bank it rests on. */
export const DECK_RISE = 0.36;
/** How far (m) a bridge reaches past the water's edge at each end. */
export const DECK_LAP = 0.75;
export const DECK_HALF = 0.55;

/** Two spruce stringers, split-log treads and a peeled pole to hold on to. Origin at end a. */
export function buildBridge(c: Crossing, ground: Ground): THREE.Group {
  const k = new Sculpt(4711, ground);
  const l = Math.hypot(c.b.x - c.a.x, c.b.z - c.a.z);
  const d: V3 = [(c.b.x - c.a.x) / l, 0, (c.b.z - c.a.z) / l];
  const s: V3 = [-d[2], 0, d[0]];
  const span = l + DECK_LAP * 2;
  const rise = c.yb - c.ya;
  /** A point t metres along from the near end of the deck, to one side, above deck level. */
  const at = (t: number, side: number, up: number): V3 => {
    const m = t - DECK_LAP;
    return [d[0] * m + s[0] * side, DECK_RISE + (rise * m) / l + up - Math.sin((t / span) * Math.PI) * 0.035, d[2] * m + s[2] * side];
  };
  for (const side of [-0.33, 0.33]) {
    k.tube([at(-0.25, side, -0.21), at(span * 0.5, side + k.jit(0.03), -0.2), at(span + 0.25, side, -0.21)], (t) => 0.155 - t * 0.022, {
      layer: 'scaly', cols: 10, rows: 12,
      paint: (a, y) => ({ color: tint('#6a5a49', 0.9), aux: [0.62 * Math.max(0, Math.cos(a)) + 0.25 * Math.sin(y * 1.7), 0.4, 0, 0.5] }),
      capStart: { layer: 'endgrain', paint: silver(0.75) }, capEnd: { layer: 'endgrain', paint: silver(0.75) },
    });
  }
  // Treads: half-logs, flat side up, no two alike.
  for (let t = 0.06; t < span - 0.05; ) {
    const w = 0.17 + k.rand() * 0.07;
    const reach = DECK_HALF + k.jit(0.05);
    const y = k.jit(0.007);
    const skew = k.jit(0.02);
    const tone = 0.78 + k.rand() * 0.4;
    const moss = k.rand() < 0.3 ? 0.42 : 0.12;
    k.board(at(t + w / 2 - skew, -reach, -0.03 + y), at(t + w / 2 + skew, reach, -0.03 + y + k.jit(0.006)), w - 0.018, 0.058, [0, 1, 0], { color: tint('#8f8574', tone), aux: [moss, 0.2, 0, 0.5] }, 'wood');
    t += w;
  }
  const post = (t: number) => {
    const foot = at(t, DECK_HALF - 0.02, -0.25);
    const top = at(t, DECK_HALF + 0.06, 0.92);
    k.tube([foot, top], (u) => 0.042 - u * 0.006, { layer: 'wood', cols: 7, rows: 3, paint: () => silver(0.85), capEnd: { layer: 'endgrain', paint: silver(0.8) } });
    return top;
  };
  const posts = [0.35, span / 2, span - 0.35].map(post);
  const rail = [at(-0.1, DECK_HALF + 0.05, 0.83), add(posts[1], [0, -0.06, 0]), at(span + 0.15, DECK_HALF + 0.05, 0.86)];
  k.tube(rail, (t) => 0.036 - t * 0.006, { layer: 'wood', cols: 7, rows: 12, paint: (a) => ({ color: tint('#a2977f', 0.9 + 0.1 * Math.cos(a)), aux: [0, 0.3, 0, 0.5] }), capStart: { layer: 'endgrain', paint: silver() }, capEnd: { layer: 'endgrain', paint: silver() } });
  // Flat stones carry each end and make the step up.
  for (const [t, dir] of [[0, -1], [span, 1]] as const) {
    for (const side of [-0.3, 0.32]) {
      const p = at(t + dir * -0.1, side, 0);
      k.stone([p[0], ground(p[0], p[2]) - 0.02, p[2]], [0.62, 0.3, 0.5], { round: 0.3, cuts: 6, rotation: [0, k.rand() * 6, 0], paint: () => ({ color: tint('#827d74'), aux: [0.55, 0.45, 0, 0.5] }) });
    }
    const q = at(t + dir * 0.42, 0, 0);
    k.stone([q[0], ground(q[0], q[2]) + 0.03, q[2]], [0.62, 0.24, 0.72], { round: 0.35, cuts: 6, rotation: [0, k.jit(0.4) + Math.atan2(-d[2], d[0]), 0], paint: () => ({ color: tint('#8a857b'), aux: [0.3, 0.45, 0, 0.5] }) });
  }
  return k.build('log-bridge');
}

/** Height (m) of a stepping stone's top above the water. */
export const STONE_TOP = 0.19;

/** Boulders walked into place a stride apart. Origin at end a. */
export function buildSteppingStones(c: Crossing, ground: Ground): THREE.Group {
  const k = new Sculpt(977, ground);
  const l = Math.hypot(c.b.x - c.a.x, c.b.z - c.a.z);
  const ux = (c.b.x - c.a.x) / l;
  const uz = (c.b.z - c.a.z) / l;
  const n = Math.max(3, Math.round(l / 0.72));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * l;
    const off = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * 0.11 + k.jit(0.05);
    const x = ux * t - uz * off;
    const z = uz * t + ux * off;
    const bed = ground(x, z);
    const top = c.water - c.ya + STONE_TOP + k.jit(0.025);
    // Deep enough to rest on the bed.
    const h = Math.max(0.3, top - bed + 0.12);
    const wide = 0.62 + k.rand() * 0.16;
    k.stone([x, top - h / 2, z], [wide, h, wide * (0.78 + k.rand() * 0.14)], {
      round: 0.3, detail: 3, cuts: 7, lump: 0.1, rotation: [k.jit(0.04), k.rand() * 6.28, k.jit(0.04)],
      // Dark and slick at the waterline, dry and pale where boots land.
      paint: (p) => {
        const dry = Math.min(1, Math.max(0, (p[1] - (top - STONE_TOP)) / 0.09));
        return { color: tint('#8d877b', 0.42 + dry * 0.7), aux: [dry < 0.5 ? 0.42 : 0.16, dry * 0.4, 0, 0.5] };
      },
    });
  }
  return k.build('stepping-stones');
}

/** Height (m) of a bog bridge's walking surface above the ground. */
export const PLANK_RISE = 0.15;

/** Two hewn planks on log sills. Origin at end a. */
export function buildBogBridge(b: BogBridge, seed: number, ground: Ground): THREE.Group {
  const k = new Sculpt(seed, ground);
  const dx = b.b.x - b.a.x;
  const dz = b.b.z - b.a.z;
  const l = Math.hypot(dx, dz);
  const d: V3 = [dx / l, 0, dz / l];
  const s: V3 = [-d[2], 0, d[0]];
  const end = ground(dx, dz);
  const at = (t: number, side: number, up: number): V3 => [d[0] * t + s[0] * side, (end * t) / l + up, d[2] * t + s[2] * side];
  for (const t of [0.28, l - 0.28]) {
    k.tube([at(t, -0.42, 0.03), at(t + k.jit(0.05), 0.42, 0.03)], () => 0.075, {
      layer: 'scaly', cols: 8, rows: 3, paint: (a) => ({ color: tint('#51453a'), aux: [0.75 * Math.max(0, Math.cos(a)), 0.2, 0, 0.5] }),
      capStart: { layer: 'endgrain', paint: silver(0.6) }, capEnd: { layer: 'endgrain', paint: silver(0.6) },
    });
  }
  for (const side of [-0.125, 0.125]) {
    k.board(at(k.jit(0.06), side + k.jit(0.012), PLANK_RISE - 0.04), at(l + k.jit(0.06), side + k.jit(0.012), PLANK_RISE - 0.04 + k.jit(0.012)), 0.21, 0.075, [0, 1, 0], { color: tint('#847a69', 0.82 + k.rand() * 0.3), aux: [0.3 + k.rand() * 0.2, 0.2, 0, 0.5] }, 'wood', 0.012);
  }
  return k.build('bog-bridge');
}
