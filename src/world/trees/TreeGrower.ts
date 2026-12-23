/**
 * Procedural tree growth with no rendering dependencies, so it can be unit tested.
 *
 * Trees are built from their species' branching architecture rather than from a generic shape:
 * {@link growBroadleaf} raises a trunk that carries limbs, branches and leafy shoots, and
 * {@link growConifer} stacks tiers of branches on a straight leader. In both, the site (open or
 * crowded, light from one side) decides which branches live and how far they reach.
 */
import { growBroadleaf } from './BroadleafGrowth';
import { growConifer } from './ConiferGrowth';

export type Vec3 = [number, number, number];

export type Envelope = 'oval' | 'round' | 'spreading' | 'vase' | 'columnar';

export interface BroadleafForm {
  kind: 'broadleaf';
  /** Overall crown outline that limbs grow out to. */
  envelope: Envelope;
  /** Mature height and crown width (m) when open-grown. */
  height: number;
  crownWidth: number;
  /** Fraction of height that is clear bole when open-grown. */
  crownBase: number;
  /** Stems from the root collar. Two means "sometimes twinned"; three or more is always a clump. */
  stems: number;
  /** Main limbs on a mature open-grown tree. */
  limbs: number;
  /** Fraction of the crown's height the trunk keeps to before it dissolves into limbs. */
  leader: number;
  /** Degrees from vertical at which limbs leave the trunk: [lowest, highest]. */
  limbAngle: [number, number];
  /** Bend over a limb's length (rad): positive arches out and down, negative sweeps up. */
  limbCurve: number;
  /** How crooked limbs are (0 straight – 1 gnarled). */
  crook: number;
  /** How far outer twigs hang (0 none – 1 weeping). */
  droop: number;
  /** How flat the foliage lies (0 all round – 1 horizontal sprays). */
  layered: number;
  /** Trunk thickness relative to a typical tree of this height. */
  girth: number;
  /** Real width (m) of one leafy spray; the leaf texture is painted to this scale. */
  spray: number;
  /** Sprays on a mature open-grown tree. */
  sprays: number;
}

export interface ConiferForm {
  kind: 'conifer';
  height: number;
  crownWidth: number;
  crownBase: number;
  /** Vertical spacing between tiers of branches (m). */
  whorlSpacing: number;
  branchesPerWhorl: number;
  /** Branch elevation from horizontal (rad): [lowest, highest]; negative points down. */
  branchPitch: [number, number];
  /** Sag of branch tips (fraction of length). */
  droop: number;
  /** Upturn at branch tips (fraction of length). */
  tipUp: number;
  /** Leader arcs over (eastern hemlock). */
  nodding: boolean;
  /** Crown profile exponent: below 1 fuller at the base, above 1 a narrow spire. */
  profile: number;
  /** 0 perfectly regular tiers – 1 ragged, with missing and overlong branches. */
  irregular: number;
  /** Branch length at the very top relative to the profile: gives black spruce its club. */
  club?: number;
  /** Fraction of each branch, from the trunk, that carries no foliage. */
  bareInner: number;
  /** How the needles are held. */
  foliage: 'flat' | 'brush' | 'plume' | 'tuft';
  girth: number;
  spray: number;
  sprays: number;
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

/** One leafy spray: a twig with dozens of leaves, or a needled branchlet. */
export interface LeafSite {
  /** Where the spray joins its branch. */
  p: Vec3;
  /** Direction the spray grows in. */
  d: Vec3;
  /** Direction its upper leaf surfaces face. */
  f: Vec3;
  /** Spray size (m). */
  s: number;
  /** Main limb the spray belongs to; sprays of one limb form one foliage mass. */
  m: number;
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

/**
 * A tree that grows and never shrinks. Every branch has a fixed place on the trunk and its own
 * random numbers, so the same limbs lengthen and thicken from one size to the next while the
 * lowest are shed as the crown lifts.
 */
export class TreeGrowth {
  readonly form: TreeForm;
  private readonly seed: number;
  private size = 0;

  constructor(form: TreeForm, seed: number) {
    this.form = form;
    this.seed = seed;
  }

  get currentSize(): number {
    return this.size;
  }

  /** Grows to `size` (0–1 of maturity) under `env` and returns the skeleton. */
  growTo(size: number, env: TreeEnv = OPEN_ENV): TreeSkeleton {
    this.size = Math.max(this.size, Math.min(1.2, Math.max(0.03, size)));
    return this.form.kind === 'conifer' ? growConifer(this.form, this.size, env, this.seed) : growBroadleaf(this.form, this.size, env, this.seed);
  }
}
