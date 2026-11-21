/**
 * Procedural tree growth with no rendering dependencies, so it can be unit tested.
 *
 * - Broadleaf trees use incremental space colonization (Runions et al. 2007). Branches grow
 *   toward free space in a species-shaped crown envelope. Space is withheld where neighbouring
 *   crowns stand and on the shaded side, so crowns lean toward the light. Growth is incremental:
 *   existing branches persist and thicken between stages, and lower limbs self-prune as the
 *   crown lifts.
 * - Conifers use an annual-whorl model. Each whorl sits at a fixed height and its branches
 *   lengthen with age, giving the excurrent cone of spruce and fir and the nodding leader and
 *   drooping sprays of hemlock.
 */

export type Vec3 = [number, number, number];

export type Envelope = 'oval' | 'round' | 'spreading' | 'vase' | 'columnar';

export interface BroadleafForm {
  kind: 'broadleaf';
  envelope: Envelope;
  /** Mature height and crown width (m) when open-grown. */
  height: number;
  crownWidth: number;
  /** Fraction of height that is clear bole when open-grown. */
  crownBase: number;
  /** Upward tropism (0 = none, 0.5 = strongly ascending). */
  tropism: number;
  /** Downward sag of long limbs. */
  gravity: number;
  /** Stems from the root collar (paper birch is often multi-stemmed). */
  stems: number;
  /** Attraction points at maturity; more = denser twig structure. */
  density: number;
}

export interface ConiferForm {
  kind: 'conifer';
  height: number;
  crownWidth: number;
  crownBase: number;
  /** Vertical spacing between whorls (m). */
  whorlSpacing: number;
  branchesPerWhorl: number;
  /** Branch elevation from horizontal (rad); negative points down. */
  branchPitch: number;
  /** Sag of branch tips (fraction of length). */
  droop: number;
  /** Upturn at branch tips (fraction of length). */
  tipUp: number;
  /** Leader arcs over (eastern hemlock). */
  nodding: boolean;
  /** Crown profile exponent: <1 fuller at the base, >1 narrow spire. */
  profile: number;
  /** Foliage arrangement on branchlets. */
  foliage: 'flat' | 'brush';
}

export type TreeForm = BroadleafForm | ConiferForm;

export interface Neighbor {
  /** Offset from this trunk (m). */
  x: number;
  z: number;
  /** Crown radius (m). */
  r: number;
}

export interface TreeEnv {
  /** 0 (deep forest) – 1 (open-grown). */
  openness: number;
  /** Unit XZ direction toward the most light (e.g. an open stream channel). */
  lightX: number;
  lightZ: number;
  neighbors: Neighbor[];
}

export interface TreeNode {
  p: Vec3;
  parent: number;
  r: number;
  alive: boolean;
}

export interface LeafSite {
  p: Vec3;
  /** Direction of the supporting shoot. */
  d: Vec3;
  /** Card size (m). */
  s: number;
  /** Foliage lies flat (conifer sprays) rather than facing outward. */
  flat: boolean;
}

export interface TreeSkeleton {
  nodes: TreeNode[];
  leaves: LeafSite[];
  height: number;
  crownRadius: number;
}

export const OPEN_ENV: TreeEnv = { openness: 1, lightX: 0, lightZ: 0, neighbors: [] };

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const norm = (v: Vec3): Vec3 => {
  const l = len(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** How much light reaches a horizontal direction (1 = open, ~0.15 = blocked by neighbours). */
export function azimuthLight(env: TreeEnv, dx: number, dz: number, reach: number): number {
  const l = Math.hypot(dx, dz) || 1;
  const ux = dx / l;
  const uz = dz / l;
  let light = 1;
  for (const n of env.neighbors) {
    const d = Math.hypot(n.x, n.z) || 1;
    if (d > reach + n.r * 2) continue;
    const cos = (n.x * ux + n.z * uz) / d;
    // Neighbours shade the side facing them; closer and larger crowns shade more.
    if (cos > 0) light -= cos * cos * Math.min(1, (n.r * 1.4) / d) * 0.8;
  }
  // Global light gradient toward openings, stronger on enclosed sites.
  light += (ux * env.lightX + uz * env.lightZ) * 0.25 * (1 - env.openness * 0.5);
  return Math.max(0.15, Math.min(1, light));
}

/** Persistent, incrementally growing tree. */
export class TreeGrowth {
  readonly form: TreeForm;
  private readonly seed: number;
  private readonly rand: () => number;
  private nodes: TreeNode[] = [];
  private points: Vec3[] = [];
  private size = 0;

  constructor(form: TreeForm, seed: number) {
    this.form = form;
    this.seed = seed;
    this.rand = rng(seed);
  }

  get currentSize(): number {
    return this.size;
  }

  /** Grows to `size` (0–1 of maturity) under `env` and returns the skeleton. Never shrinks. */
  growTo(size: number, env: TreeEnv = OPEN_ENV): TreeSkeleton {
    const s = Math.max(this.size, Math.min(1.2, Math.max(0.03, size)));
    this.size = s;
    return this.form.kind === 'conifer' ? growConifer(this.form, s, env, this.seed) : this.growBroadleaf(this.form, s, env);
  }

  // ---------------------------------------------------------------- broadleaf

  private envelopeRadius(form: BroadleafForm, t: number, w: number): number {
    // t = 0 at crown base, 1 at top.
    const dome = (c: number, h: number) => Math.sqrt(Math.max(0, 1 - Math.pow((t - c) / h, 2)));
    switch (form.envelope) {
      case 'vase':
        // American elm: narrow at the forks, flaring to a broad fountain top.
        return w * (0.18 + 0.82 * Math.pow(t, 0.55)) * (t > 0.8 ? dome(0.8, 0.2) : 1);
      case 'spreading':
        // Open-grown oaks and chestnut: broad, flat-topped, widest low in the crown.
        return w * dome(0.38, 0.62);
      case 'round':
        return w * dome(0.5, 0.5);
      case 'columnar':
        return w * 0.62 * dome(0.45, 0.55);
      case 'oval':
      default:
        return w * dome(0.5, 0.5) * (0.85 + 0.15 * (1 - t));
    }
  }

  private growBroadleaf(form: BroadleafForm, size: number, env: TreeEnv): TreeSkeleton {
    const rand = this.rand;
    const H = form.height * size;
    // Open-grown trees are wide and low-limbed; forest-grown ones are tall and narrow with a high bole.
    const W = (form.crownWidth / 2) * Math.pow(size, 0.9) * (0.62 + 0.38 * env.openness);
    const crownBase = H * Math.min(0.75, form.crownBase * (1 + (1 - env.openness) * 0.6) + (size < 0.25 ? 0.15 : 0));
    const seg = Math.max(0.12, H / 34);
    const influence = seg * 6;
    const kill = seg * 1.7;

    if (this.nodes.length === 0) {
      this.nodes.push({ p: [0, 0, 0], parent: -1, r: 0, alive: true });
      // Multi-stemmed species sprout extra stems from the root collar.
      for (let s = 1; s < form.stems; s++) {
        const a = (s / form.stems) * Math.PI * 2 + rand();
        this.nodes.push({ p: [Math.cos(a) * 0.12, seg * 0.6, Math.sin(a) * 0.12], parent: 0, r: 0, alive: true });
      }
    }

    this.pruneBelow(crownBase * 0.85);

    // Extend the leader up to the crown base, leaning gently toward the light.
    let top = this.axisTop();
    const leanK = 0.08 * (1 - env.openness * 0.6);
    while (this.nodes[top].p[1] < crownBase - seg * 0.5) {
      const p = this.nodes[top].p;
      const d = norm([env.lightX * leanK + (rand() - 0.5) * 0.12, 1, env.lightZ * leanK + (rand() - 0.5) * 0.12]);
      this.nodes.push({ p: [p[0] + d[0] * seg, p[1] + d[1] * seg, p[2] + d[2] * seg], parent: top, r: 0, alive: true });
      top = this.nodes.length - 1;
    }
    const cx = this.nodes[top].p[0];
    const cz = this.nodes[top].p[2];

    // Fill the (larger) envelope with fresh attraction points.
    const target = Math.round(30 + form.density * Math.pow(size, 1.2));
    const crownH = Math.max(seg * 2, H - crownBase);
    let tries = 0;
    while (this.points.length < target && tries++ < target * 12) {
      const t = rand();
      const y = crownBase + t * crownH;
      const rMax = this.envelopeRadius(form, t, W);
      if (rMax <= 0.01) continue;
      const a = rand() * Math.PI * 2;
      const rr = rMax * Math.sqrt(rand());
      // Elm's vase is open in the lower centre where its main limbs diverge.
      if (form.envelope === 'vase' && t < 0.55 && rr < rMax * 0.45) continue;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      if (env.neighbors.some((n) => Math.hypot(x - n.x, z - n.z) < n.r * 0.85)) continue;
      if (rand() > azimuthLight(env, x, z, W)) continue;
      if (this.nearestAlive([x, y, z]) < kill) continue;
      this.points.push([x, y, z]);
    }

    this.colonize(influence, kill, seg, form);
    this.computeRadii(H);
    return { nodes: this.nodes, leaves: this.broadleafLeaves(crownBase, seg, size), height: H, crownRadius: W };
  }

  private nearestAlive(p: Vec3): number {
    let bd = Infinity;
    for (const n of this.nodes) {
      if (!n.alive) continue;
      const d = Math.hypot(n.p[0] - p[0], n.p[1] - p[1], n.p[2] - p[2]);
      if (d < bd) bd = d;
    }
    return bd;
  }

  private colonize(influence: number, kill: number, seg: number, form: BroadleafForm): void {
    const pts = this.points;
    const closest = new Int32Array(pts.length).fill(-1);
    const closestD = new Float32Array(pts.length).fill(Infinity);
    // Only newly added nodes need checking against each point (incremental nearest search).
    const consider = (from: number) => {
      for (let pi = 0; pi < pts.length; pi++) {
        const pt = pts[pi];
        for (let ni = from; ni < this.nodes.length; ni++) {
          const n = this.nodes[ni];
          if (!n.alive) continue;
          const d = Math.hypot(n.p[0] - pt[0], n.p[1] - pt[1], n.p[2] - pt[2]);
          if (d < closestD[pi]) {
            closestD[pi] = d;
            closest[pi] = ni;
          }
        }
      }
    };
    consider(0);
    const alive = new Uint8Array(pts.length).fill(1);
    for (let iter = 0; iter < 40; iter++) {
      const pull = new Map<number, Vec3>();
      for (let pi = 0; pi < pts.length; pi++) {
        if (!alive[pi] || closestD[pi] > influence) continue;
        const n = this.nodes[closest[pi]];
        const d = norm([pts[pi][0] - n.p[0], pts[pi][1] - n.p[1], pts[pi][2] - n.p[2]]);
        const acc = pull.get(closest[pi]) ?? [0, 0, 0];
        acc[0] += d[0];
        acc[1] += d[1];
        acc[2] += d[2];
        pull.set(closest[pi], acc);
      }
      if (pull.size === 0) break;
      const before = this.nodes.length;
      for (const [ni, acc] of pull) {
        if (len(acc) < 0.05) continue;
        const n = this.nodes[ni];
        const dir = norm(acc);
        // Tropism lifts shoots toward the sky; long limbs sag under gravity.
        const reach = Math.hypot(n.p[0], n.p[2]);
        const d = norm([dir[0], dir[1] + form.tropism - form.gravity * Math.min(1, reach / 6), dir[2]]);
        this.nodes.push({ p: [n.p[0] + d[0] * seg, n.p[1] + d[1] * seg, n.p[2] + d[2] * seg], parent: ni, r: 0, alive: true });
      }
      if (this.nodes.length === before) break;
      consider(before);
      for (let pi = 0; pi < pts.length; pi++) if (alive[pi] && closestD[pi] < kill) alive[pi] = 0;
    }
    // Keep only unreached space for the next growth stage.
    this.points = pts.filter((_, i) => alive[i]);
  }

  /** Main axis: from the root, follow the child whose subtree reaches highest. */
  private axis(): number[] {
    const reachY = this.nodes.map((n) => (n.alive ? n.p[1] : -Infinity));
    const kids = new Map<number, number[]>();
    for (let i = this.nodes.length - 1; i > 0; i--) {
      const n = this.nodes[i];
      if (!n.alive) continue;
      reachY[n.parent] = Math.max(reachY[n.parent], reachY[i]);
      const list = kids.get(n.parent) ?? [];
      list.push(i);
      kids.set(n.parent, list);
    }
    const path = [0];
    for (;;) {
      const k = kids.get(path[path.length - 1]);
      if (!k?.length) break;
      path.push(k.reduce((a, b) => (reachY[a] >= reachY[b] ? a : b)));
    }
    return path;
  }

  private axisTop(): number {
    const path = this.axis();
    return path[path.length - 1];
  }

  /** Self-pruning: as the crown lifts, limbs leaving the trunk below it die and drop. */
  private pruneBelow(y: number): void {
    if (this.nodes.length < 4) return;
    const onAxis = new Set(this.axis());
    const dead = new Set<number>();
    for (let i = 1; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (!n.alive) continue;
      if (dead.has(n.parent) || (!onAxis.has(i) && onAxis.has(n.parent) && n.parent !== 0 && this.nodes[n.parent].p[1] < y)) dead.add(i);
    }
    for (const i of dead) this.nodes[i].alive = false;
  }

  /** Pipe model (da Vinci's rule): a parent's cross-section ≈ the sum of its children's. */
  private computeRadii(H: number): void {
    const tip = 0.006 + H * 0.0006;
    const acc = new Float64Array(this.nodes.length);
    const hasChild = new Uint8Array(this.nodes.length);
    for (let i = this.nodes.length - 1; i > 0; i--) if (this.nodes[i].alive) hasChild[this.nodes[i].parent] = 1;
    const exp = 2.1;
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (!n.alive) continue;
      n.r = hasChild[i] ? Math.pow(acc[i], 1 / exp) : tip;
      if (n.parent >= 0) acc[n.parent] += Math.pow(n.r, exp);
    }
  }

  private broadleafLeaves(crownBase: number, seg: number, size: number): LeafSite[] {
    // Foliage sits on the outer four nodes of every shoot.
    const depth = new Int32Array(this.nodes.length).fill(99);
    const hasChild = new Uint8Array(this.nodes.length);
    for (let i = this.nodes.length - 1; i > 0; i--) if (this.nodes[i].alive) hasChild[this.nodes[i].parent] = 1;
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (!n.alive) continue;
      if (!hasChild[i]) depth[i] = 0;
      if (n.parent >= 0) depth[n.parent] = Math.min(depth[n.parent], depth[i] + 1);
    }
    const leaves: LeafSite[] = [];
    const r = rng(this.seed ^ 0x5bd1e995);
    const card = Math.max(0.45, seg * 3.2) * (0.7 + 0.3 * size);
    this.nodes.forEach((n, i) => {
      if (!n.alive || depth[i] > 3 || n.parent < 0 || n.p[1] < crownBase * 0.9) return;
      const p = this.nodes[n.parent].p;
      leaves.push({ p: n.p, d: norm([n.p[0] - p[0], n.p[1] - p[1], n.p[2] - p[2]]), s: card * (0.75 + r() * 0.5), flat: false });
    });
    return leaves;
  }
}

/** Conifers are a pure function of size: whorls sit at fixed heights, so growth is continuous. */
function growConifer(form: ConiferForm, size: number, env: TreeEnv, seed: number): TreeSkeleton {
  const H = form.height * size;
  const W = (form.crownWidth / 2) * Math.pow(size, 0.85) * (0.7 + 0.3 * env.openness);
  // Open-grown conifers keep branches to the ground; forest-grown ones self-prune.
  const crownBase = H * Math.min(0.7, (form.crownBase + 0.25) * (1 - env.openness));
  const nodes: TreeNode[] = [{ p: [0, 0, 0], parent: -1, r: 0, alive: true }];
  const leaves: LeafSite[] = [];
  const trunkR = 0.02 + H * 0.011;
  const spacing = form.whorlSpacing;
  const add = (p: Vec3, parent: number, r: number) => {
    nodes.push({ p, parent, r, alive: true });
    return nodes.length - 1;
  };

  // Leader, one node per whorl; hemlock's leader nods over at the top.
  const trunk: number[] = [0];
  const whorls = Math.max(2, Math.floor(H / spacing));
  for (let k = 1; k <= whorls; k++) {
    const y = Math.min(H, k * spacing);
    const fromTop = H - y;
    const nod = form.nodding && fromTop < 1.4 ? Math.pow(1 - fromTop / 1.4, 2) * 0.9 : 0;
    trunk.push(add([nod, y - nod * 0.4, 0], trunk[trunk.length - 1], Math.max(0.01, trunkR * Math.pow(1 - y / H, 0.9))));
  }
  nodes[0].r = trunkR;

  const crownH = Math.max(0.5, H - crownBase);
  for (let k = 1; k < trunk.length - 1; k++) {
    const base = nodes[trunk[k]].p;
    if (base[1] < crownBase) continue;
    const t = (base[1] - crownBase) / crownH; // 0 = bottom of crown, 1 = top
    const rw = rng(seed + k * 7919);
    const count = form.branchesPerWhorl + (rw() < 0.3 ? 1 : 0);
    const twist = k * 2.39996;
    for (let b = 0; b < count; b++) {
      const a = twist + (b / count) * Math.PI * 2 + (rw() - 0.5) * 0.5;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      // Cone profile: older, lower whorls carry longer branches; shaded sides stay short.
      const L = Math.max(0.12, W * Math.pow(1 - t, form.profile) * (0.8 + rw() * 0.35) * azimuthLight(env, dx, dz, W));
      const pitch = form.branchPitch * (1 - t * 0.6) + (t > 0.85 ? 0.5 : 0);
      const steps = 4;
      let prev = trunk[k];
      let prevP: Vec3 = base;
      const r0 = Math.max(0.008, 0.035 * Math.pow(L, 0.8));
      for (let s = 1; s <= steps; s++) {
        const u = s / steps;
        const y = base[1] + Math.sin(pitch) * L * u - form.droop * L * u * u + form.tipUp * L * u * u * u;
        const p: Vec3 = [base[0] + dx * Math.cos(pitch) * L * u, y, base[2] + dz * Math.cos(pitch) * L * u];
        const node = add(p, prev, Math.max(0.005, r0 * (1 - u * 0.85)));
        const dir = norm([p[0] - prevP[0], p[1] - prevP[1], p[2] - prevP[2]]);
        // Foliage clothes the outer two-thirds of each branch, with laterals for fuller sprays.
        if (u > 0.3) {
          const card = Math.max(0.35, L * 0.45) * (0.8 + rw() * 0.4);
          leaves.push({ p, d: dir, s: card, flat: form.foliage === 'flat' });
          if (L > 0.8 && s < steps) {
            for (const side of [-1, 1]) {
              const lx = -dz * side * card * 0.5;
              const lz = dx * side * card * 0.5;
              leaves.push({ p: [p[0] + lx, p[1] - card * 0.05, p[2] + lz], d: norm([dir[0] + lx, dir[1], dir[2] + lz]), s: card * 0.8, flat: form.foliage === 'flat' });
            }
          }
        }
        prev = node;
        prevP = p;
      }
    }
  }
  // Foliage around the leader so the spire reads at a distance.
  const top = nodes[trunk[trunk.length - 1]].p;
  for (let i = 0; i < 4; i++) {
    const y = top[1] - i * spacing * 0.6;
    if (y < crownBase) break;
    leaves.push({ p: [top[0], y, top[2]], d: [0, 1, 0], s: Math.max(0.35, W * 0.25), flat: false });
  }
  return { nodes, leaves, height: H, crownRadius: W };
}
