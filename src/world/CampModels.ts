import * as THREE from 'three/webgpu';
import { attribute, float, mix, positionLocal, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { snowMask } from './GroundMaterial';
import { Sculpt, add, clamp01, cross, lerp, mixC, norm, sub, tint, type Ground, type Paint, type V3 } from './evidence/Sculpt';
import { surfaceTexture } from './evidence/EvidenceTextures';

/** How brightly lanterns, and the tents they hang in, glow: 0 by day, about 1 at night. */
export const lanternGlow = uniform(0);
/** How brightly embers glow. */
export const emberGlow = uniform(1);

/** Surface of a piece of gear: glow (above 0 lantern light, below 0 embers), roughness, metalness, and how open to snow it is. */
type Surface = [number, number, number, number];
const CLOTH: Surface = [0, 0.92, 0, 0.7];
const INDOORS: Surface = [0, 0.95, 0, 0];
const METAL: Surface = [0, 0.42, 0.75, 0];
const DULL: Surface = [0, 0.75, 0.1, 0.2];

interface Vertex {
  p: V3;
  color: V3;
  surface?: Surface;
}

let gear: THREE.MeshStandardNodeMaterial | null = null;
/** One material for canvas, rope, metal and glass, painted by vertex attributes. */
function gearMaterial(): THREE.MeshStandardNodeMaterial {
  if (gear) return gear;
  gear = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  gear.name = 'camp-gear';
  const surface = attribute('surface', 'vec4');
  const color = attribute('color', 'vec3');
  const soft = texture(surfaceTexture('noise'), uv().mul(0.55));
  const weave = texture(surfaceTexture('noise'), uv().mul(4.3));
  const worn = color.mul(soft.g.mul(0.42).add(0.7)).mul(weave.r.mul(0.24).add(0.88));
  gear.colorNode = mix(worn, vec3(0.74, 0.78, 0.84), snowMask().mul(surface.w));
  gear.roughnessNode = surface.y;
  gear.metalnessNode = surface.z;
  // Cloth lit from behind takes the colour of the flame.
  gear.emissiveNode = mix(color, vec3(0.62, 0.3, 0.1), surface.w).mul(surface.x.max(0).mul(lanternGlow).add(surface.x.negate().max(0).mul(emberGlow)));
  return gear;
}

/** Collects cloth, rope and metal parts into one mesh. */
class Kit {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly uvs: number[] = [];
  private readonly srf: number[] = [];
  private readonly idx: number[] = [];

  /** Smooth-shaded sheet of rows × cols quads; `closed` joins the first and last columns. */
  sheet(rows: number, cols: number, at: (u: number, v: number) => Vertex, closed = false): void {
    const w = cols + 1;
    const verts = Array.from({ length: (rows + 1) * w }, (_, k) => at((k % w) / cols, Math.floor(k / w) / rows));
    const n = verts.map((): V3 => [0, 0, 0]);
    const base = this.pos.length / 3;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * w + j;
        for (const t of [[a, a + w, a + 1], [a + 1, a + w, a + w + 1]]) {
          const f = cross(sub(verts[t[1]].p, verts[t[0]].p), sub(verts[t[2]].p, verts[t[0]].p));
          if (Math.hypot(...f) < 1e-10) continue;
          for (const k of t) {
            n[k] = add(n[k], f);
            this.idx.push(base + k);
          }
        }
      }
    }
    if (closed) for (let i = 0; i <= rows; i++) n[i * w] = n[i * w + cols] = add(n[i * w], n[i * w + cols]);
    const span = (a: number, b: number) => Math.hypot(...sub(verts[a].p, verts[b].p));
    const across = Math.max(0.2, span(0, cols >> 1) + span(cols >> 1, cols), span(rows * w, rows * w + (cols >> 1)) * 2);
    const down = Math.max(0.2, span(0, rows * w), span(cols, rows * w + cols));
    verts.forEach((v, k) => {
      this.pos.push(...v.p);
      this.nrm.push(...norm(n[k]));
      this.col.push(...v.color);
      this.uvs.push(((k % w) / cols) * across + base * 0.013, (Math.floor(k / w) / rows) * down + base * 0.007);
      this.srf.push(...(v.surface ?? CLOTH));
    });
  }

  /** Round bar, rope or roll through a line of points. */
  rod(path: V3[], radius: number | ((t: number) => number), sides: number, color: V3, surface: Surface = DULL): void {
    const last = path.length - 1;
    const r = typeof radius === 'number' ? () => radius : radius;
    let ref: V3 = [0.31, 0.2, 0.93];
    const frames = path.map((p, i) => {
      const d = norm(sub(path[Math.min(last, i + 1)], path[Math.max(0, i - 1)]));
      const u = norm(cross(ref, d));
      const v = cross(d, u);
      ref = v;
      return { p, u, v };
    });
    this.sheet(last, sides, (s, t) => {
      const f = frames[Math.round(t * last)];
      const a = s * Math.PI * 2;
      const k = r(t);
      return { p: add(add(f.p, f.u, Math.cos(a) * k), f.v, Math.sin(a) * k), color, surface };
    }, true);
  }

  /** Turned shape: rings of [radius, height] above a point. */
  turned(at: V3, profile: Array<[number, number]>, sides: number, color: V3, surface: Surface = METAL): void {
    this.sheet(profile.length - 1, sides, (s, t) => {
      const [r, y] = profile[Math.round(t * (profile.length - 1))];
      const a = -s * Math.PI * 2;
      return { p: [at[0] + Math.cos(a) * r, at[1] + y, at[2] + Math.sin(a) * r], color, surface };
    }, true);
  }

  /** Stuffed shape: a sphere pushed about by `shape`, which maps unit directions to points. */
  stuffed(rows: number, cols: number, shape: (n: V3) => V3, color: (n: V3) => V3, surface: Surface = CLOTH): void {
    this.sheet(rows, cols, (s, t) => {
      const a = -s * Math.PI * 2;
      const b = t * Math.PI;
      const n: V3 = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)];
      return { p: shape(n), color: color(n), surface };
    }, true);
  }

  /** Straight-sided box around the axes of a frame. */
  box(at: Frame, a: [number, number], b: [number, number], h: [number, number], color: V3, surface: Surface = DULL): void {
    const c = (i: number, j: number, k: number) => at(a[i], b[j], h[k]);
    for (const q of [
      [c(0, 0, 1), c(1, 0, 1), c(0, 1, 1), c(1, 1, 1)], [c(0, 1, 0), c(1, 1, 0), c(0, 0, 0), c(1, 0, 0)],
      [c(0, 1, 1), c(1, 1, 1), c(0, 1, 0), c(1, 1, 0)], [c(1, 0, 1), c(0, 0, 1), c(1, 0, 0), c(0, 0, 0)],
      [c(1, 1, 1), c(1, 0, 1), c(1, 1, 0), c(1, 0, 0)], [c(0, 0, 1), c(0, 1, 1), c(0, 0, 0), c(0, 1, 0)],
    ]) this.sheet(1, 1, (u, v) => ({ p: q[Math.round(v) * 2 + Math.round(u)], color, surface }));
  }

  build(name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('surface', new THREE.Float32BufferAttribute(this.srf, 4));
    g.setIndex(this.idx);
    const mesh = new THREE.Mesh(g, gearMaterial());
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** Places things by distance along (a), across (b) and above the ground (h) from a point. */
type Frame = (a: number, b: number, h: number) => V3;
function frame(ground: Ground, cx: number, cz: number, angle: number): Frame {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const level = ground(cx, cz);
  return (a, b, h) => {
    const x = cx + a * c - b * s;
    const z = cz + a * s + b * c;
    // The hem follows the ground; higher up everything hangs level.
    return [x, lerp(ground(x, z), level, clamp01(h / 0.7)) + h, z];
  };
}

const ROPE = tint('#8d8468');
const STEEL = tint('#7d7f7e');
const BLACK = tint('#1d1c1a');
const POLE = tint('#6a5237');

/** Guy line from a tent to a peg in the ground. */
function guy(kit: Kit, from: V3, f: Frame, a: number, b: number): void {
  const peg = f(a, b, 0.05);
  kit.rod([from, add(mixC(from, peg, 0.5), [0, -0.02, 0]), peg], 0.0045, 3, ROPE);
  const out = norm(sub(peg, from));
  kit.rod([add(peg, [out[0] * 0.04, 0.02, out[2] * 0.04]), add(peg, [-out[0] * 0.03, -0.12, -out[2] * 0.03])], 0.009, 4, STEEL, METAL);
}

const arch = (at: V3, width: number, rise: number, height: number): V3[] =>
  [0, 1, 2, 3, 4, 5, 6].map((i) => add(at, [Math.cos((i / 6) * Math.PI) * width, rise + Math.sin((i / 6) * Math.PI) * height, 0]));

/** Candle lantern standing on (or hanging above) a point. */
function lantern(kit: Kit, at: V3, k = 1): void {
  const tin = tint('#77705f');
  const ringed = (profile: Array<[number, number]>) => profile.map(([r, y]): [number, number] => [r * k, y * k]);
  kit.turned(at, ringed([[0, 0], [0.048, 0], [0.05, 0.03], [0.036, 0.036]]), 10, tin);
  kit.turned(add(at, [0, 0.034 * k, 0]), ringed([[0.034, 0], [0.037, 0.05], [0.033, 0.1]]), 10, tint('#ffce8a'), [2.1, 0.25, 0, 0]);
  kit.turned(add(at, [0, 0.13 * k, 0]), ringed([[0.046, 0], [0.04, 0.014], [0.018, 0.034], [0.018, 0.046], [0, 0.05]]), 10, tin);
  kit.rod(arch(at, 0.045 * k, 0.14 * k, 0.075 * k), 0.0028 * k, 3, STEEL, METAL);
}

const stonePaint = (moss: number, soot = 0) => (_p: V3, n: V3): Paint => ({
  color: tint('#77726a', 0.55 - soot * 0.25 + 0.1 * n[1]),
  aux: [moss * clamp01(n[1]), 0.35, 0, 0.5],
});

/** Ring of field stones round a bed of ash and embers. */
function fireRing(s: Sculpt, kit: Kit, cx: number, cz: number, radius: number, stones: number, bed: 'ash' | 'mound'): void {
  for (let i = 0; i < stones; i++) {
    const a = (i / stones) * Math.PI * 2 + s.jit(0.09);
    const size = ((Math.PI * 2 * radius) / stones) * s.range(0.95, 1.2);
    const x = cx + Math.cos(a) * (radius + s.jit(0.03));
    const z = cz + Math.sin(a) * (radius + s.jit(0.03));
    s.stone(s.on(x, z, size * 0.18), [size * 0.8, size * s.range(0.62, 0.85), size], {
      round: 0.6, cuts: 4, rotation: [s.jit(0.2), -a, s.jit(0.2)],
      paint: (p, n) => stonePaint(0.12, clamp01(0.4 - ((p[0] - x) * Math.cos(a) + (p[2] - z) * Math.sin(a)) / size))(p, n),
    });
  }
  const mound = bed === 'mound';
  const rise = mound ? 0.07 : 0.03;
  s.disc(cx, cz, radius * (mound ? 1.45 : 1.25), 4, 14, (r) => rise * (1 - r * r) + 0.006, (r) => ({
    color: mixC(tint('#4c4842', 0.5), tint(mound ? '#8a765a' : '#5e5038', 0.6), clamp01(r * 1.5 - 0.2)),
    aux: [0, 1.35 - r * 0.95, 1, 0.1],
  }));
  // Charred sticks leaning together over the embers.
  const sticks = mound ? 5 : 7;
  for (let i = 0; i < sticks; i++) {
    const a = (i / sticks) * Math.PI * 2 + s.jit(0.3);
    const len = radius * s.range(0.75, 1);
    const thick = (mound ? 0.016 : 0.032) * s.range(0.8, 1.2);
    const from = s.on(cx + Math.cos(a) * len, cz + Math.sin(a) * len, rise + thick * 0.6);
    const to = s.on(cx - Math.cos(a) * 0.07, cz - Math.sin(a) * 0.07, rise + radius * 0.3 + s.jit(0.03));
    s.tube([from, mixC(from, to, 0.5), to], () => thick, {
      layer: 'sugar_maple', cols: 6, rows: 3,
      paint: (_a, _y, t) => ({ color: mixC(tint('#5d4c3a', 0.5), tint('#15120f'), clamp01(t * 2.2 - 0.4)), aux: [0, 0, 0, 0.2] }),
      capStart: { layer: 'wood', paint: { color: tint('#8b7355', 0.6) } },
    });
  }
  for (let i = 0; i < 9; i++) {
    const a = s.rand() * Math.PI * 2;
    const r = radius * 0.4 * Math.sqrt(s.rand());
    const c = s.on(cx + Math.cos(a) * r, cz + Math.sin(a) * r, rise + 0.02);
    const k = s.range(0.02, 0.038);
    kit.stuffed(3, 5, (n) => [c[0] + n[0] * k, c[1] + n[1] * k * 0.8, c[2] + n[2] * k], (n) => (n[1] > 0.5 ? tint('#4a423c') : tint('#ff6a22')), [-1.5, 1, 0, 0]);
  }
}

/** Log to sit on, flattened by years of use. */
function seat(s: Sculpt, x: number, z: number, angle: number, length: number, radius: number): void {
  const dx = Math.cos(angle) * length * 0.5;
  const dz = Math.sin(angle) * length * 0.5;
  const cap = { layer: 'wood' as const, paint: { color: tint('#8d7a5e', 0.55) } };
  s.tube([s.on(x - dx, z - dz, radius * 0.82), s.on(x, z, radius * 0.85), s.on(x + dx, z + dz, radius * 0.82)], (t) => radius * (1 - t * 0.08), {
    layer: 'sugar_maple', cols: 12, rows: 6,
    shape: (a) => 1 - 0.13 * Math.max(0, Math.cos(a)) ** 2,
    paint: (a, y) => ({ color: tint('#66584a', 0.6), aux: [Math.cos(a) < -0.2 ? 0.7 : 0.12, 0.3, Math.cos(a) > 0.75 && Math.abs(y - length / 2) < length * 0.36 ? 0.6 : 0, 0.4] }),
    capStart: cap, capEnd: cap,
  });
}

/** A weathered canvas wall tent on a pole frame, its door tied back on a lit room. */
function wallTent(kit: Kit, s: Sculpt, ground: Ground, cx: number, cz: number, angle: number): void {
  const f = frame(ground, cx, cz, angle);
  const L = 1.6;
  const W = 1.22;
  const EAVE = 1.02;
  const RIDGE = 2.05;
  const canvas = (h: number, a: number, b: number): V3 => {
    const damp = clamp01(1 - h / 0.4);
    return mixC(tint('#b9ae90', 0.78), tint('#6d6248', 0.7), damp * damp * 0.75 + 0.05 + 0.05 * Math.sin(a * 5 + b * 7));
  };
  // Lamplight pools on the cloth nearest the lamp hanging inside.
  const lit = (a: number, b: number, h: number, k = 0.9): Surface => [k * Math.exp(-((a - 0.35) ** 2 * 0.7 + b * b * 0.25 + (h - 1.35) ** 2 * 1.1)), 0.94, 0, 0.75];
  const roofAt = (b: number) => RIDGE - (RIDGE - EAVE) * (Math.abs(b) / W);
  /** Half-width of the end walls at a height. */
  const gable = (h: number) => (h > EAVE ? (W * (RIDGE - h)) / (RIDGE - EAVE) : W);
  for (const side of [-1, 1]) {
    kit.sheet(7, 12, (u, v) => {
      const a = lerp(-L - 0.06, L + 0.12, u);
      const b = side * v * (W + 0.17);
      const sag = 0.055 * Math.sin(Math.PI * Math.min(1, v * 1.15)) * (0.6 + 0.4 * Math.sin(u * Math.PI * 4) ** 2) + 0.03 * Math.sin(u * Math.PI);
      const h = roofAt(b) - sag + (v === 1 ? 0.012 * Math.cos(u * Math.PI * 8) : 0);
      return { p: f(a, b, h), color: canvas(h, a, b), surface: lit(a, b, h) };
    });
    kit.sheet(4, 12, (u, v) => {
      const a = lerp(-L, L, u);
      const h = EAVE * (1 - v) + 0.01;
      const b = side * (W - 0.035 * Math.sin(v * Math.PI) - 0.018 * Math.sin(u * Math.PI * 8) * v);
      return { p: f(a, b, h), color: canvas(h, a, b), surface: lit(a, b, h) };
    });
    // Half of the front, gathered back from the doorway.
    kit.sheet(9, 7, (u, v) => {
      const h = RIDGE * 0.985 * (1 - v) + 0.01;
      const outer = gable(h);
      const tied = 0.62 * Math.exp(-(((h - 0.85) / 0.5) ** 2));
      const inner = Math.min(outer, Math.max(0.42 * (1 - (h / RIDGE) ** 2.5), tied) + 0.01);
      const b = lerp(outer, inner, u);
      const fold = 0.035 * Math.sin(u * Math.PI * 5) * u * clamp01(outer - 0.1);
      return { p: f(L + fold, side * b, h), color: canvas(h, L, b), surface: lit(L, b, h, 0.6) };
    });
    for (const a of [-L, 0, L]) guy(kit, f(a, side * (W + 0.16), EAVE - 0.14), f, a * 1.12, side * (W + 1.05));
  }
  kit.sheet(8, 8, (u, v) => {
    const h = RIDGE * (1 - v) + 0.01;
    const b = lerp(-1, 1, u) * gable(h);
    return { p: f(-L + 0.03 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), b, h), color: canvas(h, -L, b), surface: lit(-L, b, h) };
  });
  const cut = { layer: 'wood' as const, paint: { color: tint('#a68f6c', 0.6) } };
  const pole = (from: V3, to: V3, r: number) => s.tube([from, mixC(from, to, 0.5), to], () => r, { layer: 'smooth', cols: 6, rows: 2, paint: () => ({ color: tint('#7a6a54', 0.5), aux: [0, 0.2, 0, 0.5] }), capStart: cut, capEnd: cut });
  pole(f(-L - 0.3, 0, RIDGE + 0.01), f(L + 0.42, 0, RIDGE + 0.01), 0.035);
  pole(f(L + 0.17, 0, 0), f(L + 0.17, 0, RIDGE - 0.02), 0.032);
  pole(f(-L - 0.1, 0, 0), f(-L - 0.1, 0, RIDGE - 0.02), 0.032);
  guy(kit, f(L + 0.38, 0, RIDGE), f, L + 1.75, 0.5);
  guy(kit, f(-L - 0.28, 0, RIDGE), f, -L - 1.6, 0);

  // Inside: duckboards, a cot under a wool blanket, and a crate for a bedside table.
  for (let i = 0; i < 6; i++) s.board(f(-L + 0.1, -0.85 + i * 0.34, 0.035), f(L - 0.05, -0.85 + i * 0.34, 0.035), 0.3, 0.03, [0, 1, 0], { color: tint('#8a785c', 0.55), aux: [0, 0, 0, 0.5] });
  kit.sheet(10, 14, (u, v) => {
    const a = lerp(-1.35, 0.6, u);
    const b = lerp(-1.08, -0.3, v);
    const edge = Math.min(v, 1 - v) * 8;
    const h = 0.42 + 0.07 * clamp01(edge) + 0.012 * Math.sin(a * 9 + b * 5);
    const stripe = u > 0.12 && u < 0.2;
    return { p: f(a, b, edge < 0.5 ? h - 0.16 : h), color: stripe ? tint('#3a352c') : u < 0.2 ? tint('#bdb6a2', 0.75) : tint('#6a3128', 0.75), surface: INDOORS };
  });
  for (const a of [-1.3, -0.4, 0.55]) for (const b of [-1, -0.36]) kit.rod([f(a, b, 0), f(a, b, 0.4)], 0.02, 5, POLE, INDOORS);
  kit.box(f, [-1.2, -0.75], [0.35, 0.8], [0.05, 0.42], tint('#7d6a4c', 0.7), INDOORS);
  kit.box(f, [-1.1, -0.85], [0.45, 0.68], [0.42, 0.47], tint('#3b4a44', 0.8), INDOORS);
  const hook = f(0.35, 0, RIDGE - 0.05);
  kit.rod([hook, add(hook, [0, -0.36, 0])], 0.003, 3, STEEL, METAL);
  lantern(kit, add(hook, [0, -0.58, 0]), 1.25);
}

/** Folding work table with the logbook open on it. Returns where its lantern stands. */
function workTable(kit: Kit, s: Sculpt, ground: Ground, cx: number, cz: number, angle: number): V3 {
  const f = frame(ground, cx, cz, angle);
  const top = 0.72;
  const leg: Paint = { color: tint('#7e6c50', 0.5) };
  for (let i = 0; i < 4; i++) s.board(f(-0.68, -0.255 + i * 0.17, top), f(0.68, -0.255 + i * 0.17, top), 0.163, 0.028, [0, 1, 0], { color: tint('#97835f', 0.55 + s.rand() * 0.12), aux: [0, 0, 0, 0.5] });
  for (const a of [-0.55, 0.55]) {
    s.board(f(a, -0.3, 0), f(a, 0.26, top - 0.02), 0.045, 0.03, [1, 0, 0], leg);
    s.board(f(a + 0.03, 0.3, 0), f(a + 0.03, -0.26, top - 0.02), 0.045, 0.03, [1, 0, 0], leg);
  }
  s.board(f(-0.55, 0, 0.36), f(0.55, 0, 0.36), 0.04, 0.025, [0, 1, 0], leg);
  const on = top + 0.016;
  // The logbook: cover, then two pages rising from the spine.
  kit.box(f, [-0.23, 0.19], [-0.02, 0.27], [on, on + 0.008], tint('#4d3322'), INDOORS);
  kit.sheet(1, 10, (u, v) => {
    const k = Math.abs(u - 0.5) * 2;
    return { p: f(lerp(-0.22, 0.18, u), lerp(-0.012, 0.262, v), on + 0.012 + 0.024 * Math.sqrt(k) * (1 - k * 0.75)), color: tint('#d8cdaf', k < 0.12 ? 0.6 : 0.85), surface: INDOORS };
  });
  kit.rod([f(0.05, 0.05, on + 0.036), f(0.15, 0.17, on + 0.036)], 0.0045, 5, tint('#b08a3c'));
  kit.turned(f(0.52, 0.1, on), [[0, 0], [0.042, 0], [0.044, 0.09], [0.04, 0.09], [0.038, 0.03], [0, 0.03]], 10, tint('#54687a', 0.8), [0, 0.5, 0.1, 0]);
  // Plant press, strapped.
  kit.box(f, [-0.6, -0.33], [-0.26, 0], [on, on + 0.1], tint('#94805c', 0.7), INDOORS);
  for (const b of [-0.2, -0.07]) kit.box(f, [-0.606, -0.324], [b - 0.014, b + 0.014], [on, on + 0.106], tint('#5a3f28'), INDOORS);
  const lamp = f(0.34, -0.16, on);
  lantern(kit, lamp, 1.3);
  return add(lamp, [0, 0.11, 0]);
}

/** A camp's meshes and where its flames burn, relative to its origin. */
export interface CampModel {
  group: THREE.Group;
  /** The light camp's fire ring, for places where a fire does no harm. */
  hearth: THREE.Group | null;
  /** Embers, shown while the fire in it burns. */
  coals: THREE.Mesh | null;
  fire: V3;
  lamp: V3;
}

/** The field station: wall tent, work table and a proper hearth. */
export function buildStation(ground: Ground): CampModel {
  const s = new Sculpt(411, ground);
  const kit = new Kit();
  wallTent(kit, s, ground, -3.1, -2.5, Math.atan2(2.5, 3.1));
  const lamp = workTable(kit, s, ground, 2.75, -1.35, Math.PI / 2 + 0.42);
  seat(s, -0.35, 1.75, 0.12, 1.9, 0.19);
  seat(s, 1.95, -1.75, 1.7, 0.42, 0.2);
  fireRing(s, kit, 0, 0, 0.52, 11, 'ash');
  // Kettle hung from a pole over the fire.
  const bark = (): Paint => ({ color: tint('#6d6152', 0.55), aux: [0, 0.25, 0, 0.5] });
  for (const [x, z] of [[-0.82, -0.34], [0.82, 0.3]]) {
    s.tube([s.on(x, z, -0.05), s.on(x, z, 0.5), s.on(x + 0.01, z, 0.98)], (t) => 0.026 - t * 0.006, { layer: 'smooth', cols: 6, rows: 3, paint: bark });
    s.tube([s.on(x, z, 0.82), s.on(x + 0.03, z + 0.07, 1)], () => 0.015, { layer: 'smooth', cols: 5, rows: 1, paint: bark });
  }
  s.tube([s.on(-1, -0.4, 0.97), s.on(0, -0.02, 0.955), s.on(1.02, 0.37, 0.97)], () => 0.02, { layer: 'smooth', cols: 6, rows: 3, paint: bark });
  const iron: Surface = [0, 0.6, 0.5, 0];
  const k = s.on(0.02, -0.01, 0.52);
  kit.turned(k, [[0, 0], [0.095, 0], [0.12, 0.04], [0.112, 0.11], [0.07, 0.15], [0.06, 0.155], [0.02, 0.168], [0.018, 0.19], [0, 0.192]], 12, BLACK, iron);
  kit.rod([add(k, [0.1, 0.07, 0]), add(k, [0.16, 0.11, 0]), add(k, [0.185, 0.15, 0])], (t) => 0.018 - t * 0.008, 6, BLACK, iron);
  kit.rod(arch(k, 0.1, 0.12, 0.15), 0.005, 4, BLACK, METAL);
  kit.rod([add(k, [0, 0.27, 0]), add(k, [0, 0.44, 0])], 0.004, 3, BLACK, METAL);
  // Split wood stacked out of the way.
  const pile = frame(ground, 0.35, -3.35, 0.2);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 7 - row; i++) {
      const b = (i - (6 - row) / 2) * 0.135;
      const r = s.range(0.055, 0.07);
      const end = { layer: 'wood' as const, paint: { color: tint('#b39468', 0.6 + s.rand() * 0.15) } };
      s.tube([pile(b, -0.23 + s.jit(0.03), 0.065 + row * 0.115), pile(b + s.jit(0.01), 0.23 + s.jit(0.03), 0.065 + row * 0.115)], () => r, {
        layer: 'sugar_maple', cols: 6, rows: 1, shape: (a) => (Math.cos(a - i * 1.7) > 0.3 ? 0.78 : 1.05),
        paint: (a) => ({ color: tint('#6b5b48', 0.6), aux: [0, 0.2, Math.cos(a - i * 1.7) > 0.1 ? 0.9 : 0, 0.7] }), capStart: end, capEnd: end,
      });
    }
  }
  const group = s.build('station');
  group.add(kit.build('station:gear'));
  return { group, hearth: null, coals: null, fire: s.on(0, 0, 0.05), lamp };
}

/** Where the parts of the light camp stand, for the preview, collisions and clearing grass. */
export const TENT = { x: -0.7, z: -0.6, angle: 0.72, half: 1.15, width: 0.72, rear: 0.56, front: 1.14, back: 0.74 };
const KITCHEN = { x: 1.3, z: 0.55 };
const HEARTH = { x: 1.55, z: -0.75, radius: 0.32 };

/** Height of the tent's ridge, and half its width on the ground, at a fraction of the way to the door. */
const ridge = (u: number) => lerp(TENT.back, TENT.front, u) - 0.05 * Math.sin(Math.PI * u);
const half = (u: number) => lerp(TENT.rear, TENT.width, u);

/** The light camp: a two-person ridge tent, a stove, a candle lantern and, where it does no harm, a small fire. */
export function buildLightCamp(ground: Ground): CampModel {
  const s = new Sculpt(77, ground);
  const kit = new Kit();
  const f = frame(ground, TENT.x, TENT.z, TENT.angle);
  const L = TENT.half;
  const fly = tint('#8f8a68', 0.78);
  const trim = tint('#4b4f40', 0.7);
  const lit = (a: number, b: number, h: number, k = 0.8): Surface => [k * Math.exp(-((a - 0.45) ** 2 * 1.3 + b * b * 1.1 + (h - 0.7) ** 2 * 1.6)), 0.7, 0, 0.8];
  for (const side of [-1, 1]) {
    kit.sheet(8, 14, (u, v) => {
      const pull = Math.sin(u * Math.PI * 2) ** 2;
      const a = lerp(-L, L, u) + (u > 0.99 ? 0.14 * (1 - v) : 0);
      const b = side * (half(u) * v - (0.05 + 0.02 * pull) * Math.sin(Math.PI * v)) * (1 - 0.05 * pull * v);
      const h = ridge(u) * (1 - v) - 0.045 * Math.sin(Math.PI * v) * (0.5 + 0.5 * pull) + v * (0.035 + 0.035 * pull) + 0.02;
      const seam = v < 0.02 || v > 0.98 || u > 0.99;
      return { p: f(a, b, h), color: seam ? trim : mixC(fly, trim, 0.25 * clamp01(1 - h / 0.25)), surface: lit(a, b, h) };
    });
    // Door rolled back along the front edge.
    const roll = [0, 0.2, 0.4, 0.6, 0.8].map((v) => f(L + 0.12 * (1 - v), side * (half(1) * v - 0.05 * Math.sin(Math.PI * v) + 0.02), ridge(1) * (1 - v) - 0.03));
    kit.rod(roll, (t) => 0.022 + 0.018 * Math.sin(Math.PI * clamp01(t * 1.05)), 7, fly, lit(L, 0.3, 0.6, 0.4));
    guy(kit, f(0.05, side * half(0.5) * 0.45, ridge(0.5) * 0.5), f, 0.05, side * (half(0.5) + 0.62));
    for (const u of [0, 0.5, 1]) {
      const peg = f(lerp(-L, L, u), side * (half(u) + 0.05), 0.03);
      kit.rod([add(peg, [0, 0.005, 0]), add(peg, [0, -0.1, 0])], 0.007, 4, STEEL, METAL);
    }
  }
  kit.sheet(6, 6, (u, v) => {
    const h = ridge(0) * (1 - v) + 0.02 + 0.03 * v;
    const b = lerp(-1, 1, u) * half(0) * v;
    const a = -L - 0.34 * Math.sin((v * Math.PI) / 2) * Math.cos((u - 0.5) * Math.PI);
    return { p: f(a, b, h), color: v > 0.95 ? trim : fly, surface: lit(a, b, h) };
  });
  const tip = f(L + 0.14, 0, ridge(1) + 0.02);
  const tail = f(-L, 0, ridge(0) + 0.02);
  kit.rod([f(L + 0.1, 0, 0), f(L + 0.1, 0, 0.5), add(tip, [0, 0.05, 0])], 0.009, 6, STEEL, METAL);
  kit.rod([f(-L, 0, 0), add(tail, [0, 0.03, 0])], 0.009, 6, STEEL, METAL);
  guy(kit, tip, f, L + 1.1, 0);
  guy(kit, tail, f, -L - 0.95, 0);

  // Groundsheet, pad, sleeping bag and a rolled jacket for a pillow.
  kit.sheet(6, 6, (u, v) => ({ p: f(lerp(-L + 0.03, L - 0.05, v), lerp(-1, 1, u) * (half(v) - 0.07), 0.05), color: tint('#3d4038', 0.8), surface: INDOORS }));
  kit.sheet(8, 8, (u, v) => {
    const edge = Math.min(u, 1 - u) < 0.05 || v < 0.01 || v > 0.99;
    return { p: f(lerp(-0.95, 0.92, v), lerp(-0.3, 0.27, u), edge ? 0.05 : 0.09), color: tint('#7c6a3c', 0.7), surface: INDOORS };
  });
  const ca = Math.cos(TENT.angle);
  const sa = Math.sin(TENT.angle);
  const squash = (v: number, k: number) => Math.sign(v) * Math.abs(v) ** k;
  const bag = f(-0.02, -0.02, 0.15);
  kit.stuffed(9, 14, (n) => {
    const a = squash(n[2], 0.55) * 0.87;
    const b = squash(n[0], 0.7) * 0.3 * lerp(0.62, 1, clamp01(a + 0.9));
    const h = n[1] * 0.095 * (1 + 0.14 * Math.sin(a * 17)) - (a > 0.45 && n[1] > 0 ? 0.03 : 0);
    return [bag[0] + a * ca - b * sa, bag[1] + h, bag[2] + a * sa + b * ca];
  }, (n) => (n[2] > 0.55 && n[1] > 0.1 && n[0] > -0.1 ? tint('#a08a62', 0.75) : tint('#5d3a2c', 0.85)), INDOORS);
  const pillow = f(0.76, -0.02, 0.13);
  kit.stuffed(5, 8, (n) => [pillow[0] + n[2] * 0.09 * ca - n[0] * 0.19 * sa, pillow[1] + n[1] * 0.05, pillow[2] + n[2] * 0.09 * sa + n[0] * 0.19 * ca], () => tint('#6c675a', 0.75), INDOORS);

  // Pack leaning against the tent: body, lid, pockets and lid straps.
  const at = s.on(-0.98, 0.5);
  const tan = tint('#8a7850');
  const hide = tint('#4a3524', 0.8);
  const packed = (x: number, y: number, z: number): V3 => {
    const turn = 0.6;
    const lean = z - y * 0.24;
    return [at[0] + x * Math.cos(turn) - lean * Math.sin(turn), at[1] + y, at[2] + x * Math.sin(turn) + lean * Math.cos(turn)];
  };
  const pouch = (x: number, y: number, z: number, w: number, h: number, d: number, color: V3) =>
    kit.stuffed(8, 12, (n) => packed(x + squash(n[0], 0.45) * w, y + squash(n[1], 0.5) * h, z + squash(n[2], 0.5) * d), () => color);
  pouch(0, 0.27, 0, 0.155, 0.27, 0.1, tan);
  pouch(0, 0.555, 0.012, 0.165, 0.055, 0.125, tint('#6b5c3d'));
  pouch(0, 0.19, 0.115, 0.105, 0.115, 0.04, tint('#7a6a47'));
  for (const side of [-1, 1]) {
    pouch(side * 0.165, 0.17, 0, 0.035, 0.12, 0.06, tint('#7a6a47'));
    kit.rod([packed(side * 0.06, 0.55, 0.128), packed(side * 0.06, 0.5, 0.108), packed(side * 0.06, 0.4, 0.094), packed(side * 0.06, 0.31, 0.12)], 0.008, 4, hide);
  }
  // Stove and pot on a flat stone; lantern on another.
  s.stone(s.on(KITCHEN.x, KITCHEN.z, 0.02), [0.44, 0.09, 0.38], { round: 0.3, cuts: 3, paint: stonePaint(0.1) });
  const burner = s.on(KITCHEN.x, KITCHEN.z, 0.062);
  kit.turned(burner, [[0, 0], [0.05, 0], [0.055, 0.02], [0.055, 0.06], [0.03, 0.075], [0.012, 0.08], [0.012, 0.11], [0.03, 0.115], [0.03, 0.125], [0, 0.125]], 10, tint('#8c7a4e'));
  kit.turned(add(burner, [0, 0.124, 0]), [[0.024, 0], [0.034, 0.014], [0.03, 0.02]], 10, tint('#5a86ff'), [1.6, 1, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const c = Math.cos(i * 2.1 + 0.4);
    const z = Math.sin(i * 2.1 + 0.4);
    kit.rod([[0.02, 0.11], [0.075, 0.122], [0.075, 0.147]].map(([r, h]) => add(burner, [c * r, h, z * r])), 0.0035, 4, STEEL, METAL);
  }
  const pot = add(burner, [0, 0.148, 0]);
  kit.turned(pot, [[0, 0], [0.078, 0], [0.084, 0.008], [0.084, 0.1], [0.088, 0.104], [0.084, 0.108], [0.05, 0.12], [0.012, 0.124], [0.012, 0.138], [0, 0.14]], 14, tint('#8f918f', 0.8));
  kit.rod([add(pot, [0.084, 0.085, 0]), add(pot, [0.15, 0.075, 0.03]), add(pot, [0.2, 0.07, 0.05])], 0.006, 5, BLACK);
  kit.turned(s.on(KITCHEN.x - 0.3, KITCHEN.z + 0.12), [[0, 0.004], [0.038, 0.004], [0.041, 0.08], [0.037, 0.08], [0.035, 0.03], [0, 0.03]], 9, tint('#7a4a38', 0.85), [0, 0.5, 0.1, 0]);
  s.stone(s.on(0.62, 1.12, 0.05), [0.3, 0.19, 0.27], { round: 0.45, cuts: 5, paint: stonePaint(0.35) });
  const lamp = s.on(0.62, 1.12, 0.14);
  lantern(kit, lamp, 1.2);

  const group = s.build('light-camp');
  group.add(kit.build('light-camp:gear'));

  const hs = new Sculpt(78, ground);
  const embers = new Kit();
  fireRing(hs, embers, HEARTH.x, HEARTH.z, HEARTH.radius, 9, 'mound');
  const hearth = hs.build('light-camp-hearth');
  const coals = embers.build('light-camp-hearth:gear');
  hearth.add(coals);
  group.add(hearth);
  return { group, hearth, coals, fire: hs.on(HEARTH.x, HEARTH.z, 0.09), lamp: add(lamp, [0, 0.1, 0]) };
}

// ------------------------------------------------------------------ light you can see

let flame: THREE.MeshBasicNodeMaterial | null = null;
function flameMaterial(): THREE.MeshBasicNodeMaterial {
  if (flame) return flame;
  flame = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  flame.name = 'camp-flame';
  const seed = attribute('seed', 'float');
  const p = uv();
  const rise = time.mul(0.42);
  const slow = texture(surfaceTexture('noise'), vec2(seed.add(p.x.mul(0.12)), p.y.mul(0.2).sub(rise.mul(0.6)).add(seed))).r;
  const fine = texture(surfaceTexture('noise'), vec2(seed.mul(2).add(p.x.mul(0.3)), p.y.mul(0.34).sub(rise))).g;
  const x = p.x.sub(0.5).mul(2).add(slow.sub(0.5).mul(p.y).mul(1.5)).abs();
  const width = p.y.oneMinus().max(0).pow(0.8).mul(smoothstep(-0.12, 0.25, p.y)).mul(0.72);
  const body = smoothstep(0, 1, width.sub(x).div(width.mul(0.75).add(0.01))).mul(smoothstep(0, 0.5, fine.add(0.42).sub(p.y.mul(0.75)))).mul(smoothstep(0, 0.1, p.y));
  const heat = body.mul(p.y.oneMinus().mul(0.8).add(0.25)).clamp(0, 1);
  flame.colorNode = mix(vec3(1.15, 0.17, 0.01), vec3(1.9, 0.82, 0.15), heat.pow(1.5));
  flame.opacityNode = body.mul(0.95);
  return flame;
}

/** Three tongues of flame on upright cards, meant to be turned to face the viewer. */
export function buildFlames(size: number): THREE.Mesh {
  const pos: number[] = [];
  const uvs: number[] = [];
  const seed: number[] = [];
  const idx: number[] = [];
  [[-0.11, 0.62, 0.05, 0.3], [0.12, 0.72, -0.03, 0.34], [0, 1, 0, 0.42]].forEach(([x, h, z, w], i) => {
    const b = i * 4;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      pos.push((x + (u - 0.5) * w) * size, v * h * size, z * size);
      uvs.push(u, v);
      seed.push(i * 0.37 + 0.11);
    }
    idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, flameMaterial());
  mesh.renderOrder = 12;
  return mesh;
}

let haloTexture: THREE.CanvasTexture | null = null;
/** Soft bloom of light in the air around a flame. */
export function buildHalo(size: number): THREE.Sprite {
  if (!haloTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const g = canvas.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) grad.addColorStop(i / 10, `rgba(255, 190, 110, ${((1 - i / 10) ** 2.6).toFixed(3)})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    haloTexture = new THREE.CanvasTexture(canvas);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
  sprite.scale.setScalar(size);
  sprite.renderOrder = 13;
  return sprite;
}

// ------------------------------------------------------------------ preview

const GHOST_COLORS = { good: new THREE.Color(0xb9d49a), fair: new THREE.Color(0xe8cd8c), bad: new THREE.Color(0xd98a72) };
export type GhostTone = keyof typeof GHOST_COLORS;

/** A see-through sketch of the camp whose every point keeps its height above whatever ground it is moved over. */
export class CampGhost {
  readonly mesh: THREE.Mesh;
  private readonly color = uniform(new THREE.Color());
  /** Each vertex as x, height above the ground, z. */
  private readonly plan: number[] = [];

  constructor() {
    const alpha: number[] = [];
    const idx: number[] = [];
    const plan = this.plan;
    const strip = (rows: number, cols: number, at: (u: number, v: number) => { x: number; z: number; h: number; k: number }) => {
      const base = plan.length / 3;
      const w = cols + 1;
      for (let i = 0; i <= rows; i++) {
        for (let j = 0; j <= cols; j++) {
          const q = at(j / cols, i / rows);
          plan.push(q.x, q.h, q.z);
          alpha.push(q.k);
          if (i === rows || j === cols) continue;
          const k = base + i * w + j;
          idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
        }
      }
    };
    const c = Math.cos(TENT.angle);
    const s = Math.sin(TENT.angle);
    const tent = (a: number, b: number, h: number, k: number) => ({ x: TENT.x + a * c - b * s, z: TENT.z + a * s + b * c, h, k });
    const along = (u: number) => lerp(-TENT.half, TENT.half, u);
    for (const side of [-1, 1]) {
      strip(3, 6, (u, v) => tent(along(u), side * half(u) * v, ridge(u) * (1 - v) + 0.04, 0.46 - 0.2 * v));
      strip(1, 8, (u, v) => tent(along(u), side * (half(u) + 0.02 + v * 0.05), 0.07, 0.85));
    }
    for (const u of [0, 1]) strip(1, 6, (t, v) => tent(along(u) + (v - 0.5) * 0.05, lerp(-1, 1, t) * half(u), 0.07, 0.85));
    strip(1, 2, (u, v) => tent(along(u), (v - 0.5) * 0.03, ridge(u) + 0.05, 0.8));
    for (const [x, z, r, k] of [[HEARTH.x, HEARTH.z, HEARTH.radius, 0.85], [KITCHEN.x, KITCHEN.z, 0.17, 0.6]]) {
      strip(1, 20, (u, v) => ({ x: x + Math.cos(u * Math.PI * 2) * (r + v * 0.05), z: z + Math.sin(u * Math.PI * 2) * (r + v * 0.05), h: 0.07, k }));
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(plan.slice(), 3));
    g.setAttribute('alpha', new THREE.Float32BufferAttribute(alpha, 1));
    g.setIndex(idx);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    mat.name = 'camp-ghost';
    mat.colorNode = this.color;
    mat.opacityNode = attribute('alpha', 'float').mul(float(0.88).add(positionLocal.x.add(time.mul(1.2)).sin().mul(0.08)));
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'camp-ghost';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    this.mesh.visible = false;
  }

  setTone(tone: GhostTone): void {
    this.color.value.copy(GHOST_COLORS[tone]);
  }

  place(x: number, z: number, yaw: number, height: (x: number, z: number) => number): void {
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const base = height(x, z);
    for (let i = 0; i < pos.count; i++) {
      const px = this.plan[i * 3];
      const pz = this.plan[i * 3 + 2];
      pos.setY(i, height(x + px * c + pz * s, z - px * s + pz * c) - base + this.plan[i * 3 + 1]);
    }
    pos.needsUpdate = true;
    this.mesh.position.set(x, base, z);
    this.mesh.rotation.y = yaw;
  }
}
