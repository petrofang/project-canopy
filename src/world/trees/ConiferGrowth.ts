import { azimuthLight, rng, type ConiferForm, type TreeEnv, type TreeSkeleton, type Vec3 } from './TreeGrower';
import { Wood, along, blend, clamp01, lerp, norm, sideways, smooth } from './Wood';

const GOLDEN = 2.39996;
const UP: Vec3 = [0, 1, 0];

/**
 * Conifer architecture: one straight leader with tiers of branches at fixed heights, longest at
 * the foot of the living crown. Each branch is a flat frond: a main axis with twigs to both sides
 * that shorten toward its tip.
 */
export function growConifer(form: ConiferForm, size: number, env: TreeEnv, seed: number): TreeSkeleton {
  const H = form.height * size;
  const open = clamp01(env.openness);
  const W = (form.crownWidth / 2) * Math.pow(size, 0.85) * (0.68 + 0.32 * open);
  // Open-grown conifers keep branches near the ground; forest-grown ones shed their lower half.
  const baseFrac = lerp(Math.max(form.crownBase, 0.36 + form.crownBase * 0.4), form.crownBase, open) * smooth(0.02, 0.45, size);
  const base = Math.max(0.12 * size, H * baseFrac);
  const crownH = Math.max(0.4, H - base);
  const spray = form.spray * lerp(0.45, 1, smooth(0.03, 0.45, size));
  /** Gap above a tier at height y. The lowest were laid down when the tree was a slow seedling. */
  const gapAt = (y: number) => form.whorlSpacing * lerp(0.35, 1, smooth(0, form.height * 0.22, y));

  const wood = new Wood();
  const onTrunk = new Uint8Array(4000);
  const lean = rng(seed ^ 0x51ed270b);
  const bend = [(lean() - 0.5) * 0.02, (lean() - 0.5) * 0.02, lean() * 6.28];
  const axis = (y: number): Vec3 => {
    const fromTop = H - y;
    const reach = Math.min(1.7, H * 0.14);
    const nod = form.nodding && fromTop < reach ? Math.pow(1 - fromTop / reach, 2) * reach * 0.62 : 0;
    return [bend[0] * y + 0.05 * Math.sin(y * 0.5 + bend[2]) + Math.cos(bend[2]) * nod, y - nod * 0.45, bend[1] * y + Math.sin(bend[2]) * nod];
  };

  let trunk = 0;
  let tiers = 1;
  for (let rung = gapAt(0); rung < H - gapAt(rung) * 0.4; rung += gapAt(rung), tiers++) {
    const k = tiers;
    const tr = rng(seed + k * 7919);
    const y = rung + (tr() - 0.5) * 0.7 * form.irregular * gapAt(rung);
    trunk = wood.add(axis(y), trunk);
    onTrunk[trunk] = 1;
    const t = (y - base) / crownH;
    if (t < 0) {
      // A few dead, broken branches linger below the living crown.
      if (open < 0.6 && t > -0.45 && y > 1.6 && tr() < 0.5) {
        const a = tr() * 6.28;
        const d = norm([Math.cos(a), -0.25 + 0.2 * tr(), Math.sin(a)]);
        const l = W * (0.15 + 0.3 * tr());
        const mid = wood.add(along(wood.at(trunk), d, l * 0.5), trunk);
        wood.add(along(wood.at(mid), norm([d[0] + tr() * 0.3, d[1] - 0.15, d[2]]), l * 0.5), mid);
      }
      continue;
    }
    const count = form.branchesPerWhorl + (tr() < 0.35 ? 1 : 0);
    for (let b = 0; b < count; b++) {
      const br = rng(seed + k * 7919 + b * 104729 + 3);
      if (br() < form.irregular * 0.3) continue;
      const a = k * GOLDEN + (b / count) * Math.PI * 2 + (br() - 0.5) * (0.35 + form.irregular * 0.9);
      // Branches starved of light by a neighbour die.
      if (azimuthLight(env, Math.cos(a), Math.sin(a), W) < 0.2 + 0.35 * br()) continue;
      branch(trunk, a, t, br, k * 8 + b);
    }
  }
  trunk = wood.add(axis(H), trunk);
  onTrunk[trunk] = 1;
  crownTip();

  function branch(from: number, a: number, t: number, br: () => number, m: number): void {
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    let profile = Math.pow(1 - t, form.profile);
    // The lowest living tiers are already failing in shade.
    profile *= 0.72 + 0.28 * smooth(0, 0.12 + 0.1 * (1 - open), t);
    if (form.club) profile = Math.max(profile * 0.8, form.club * (0.55 + 0.45 * Math.sin(Math.PI * clamp01((t - 0.72) / 0.28))) * smooth(0.7, 0.8, t) * smooth(1, 0.93, t));
    const vary = 1 + (br() - 0.5) * (0.2 + form.irregular * 0.9);
    const L = Math.max(0.1 + 0.16 * spray, W * profile * vary * azimuthLight(env, dx, dz, W));
    const pitch = lerp(form.branchPitch[0], form.branchPitch[1], Math.pow(t, 0.8)) + (br() - 0.5) * (0.12 + form.irregular * 0.3);
    const origin = wood.at(from);
    const steps = L > 1.2 ? 4 : L > 0.5 ? 3 : 2;
    const shape = (u: number): Vec3 => [
      origin[0] + dx * Math.cos(pitch) * L * u,
      origin[1] + Math.sin(pitch) * L * u - form.droop * L * u * u * (1 - t * 0.6) + form.tipUp * L * u * u * u,
      origin[2] + dz * Math.cos(pitch) * L * u,
    ];
    let prev = from;
    let last = origin;
    const line: Array<{ node: number; p: Vec3; d: Vec3; u: number }> = [];
    for (let s = 1; s <= steps; s++) {
      const p = shape(s / steps);
      prev = wood.add(p, prev);
      line.push({ node: prev, p, d: norm([p[0] - last[0], p[1] - last[1], p[2] - last[2]]), u: s / steps });
      last = p;
    }
    const place = (u: number) => line[Math.min(steps - 1, Math.max(0, Math.ceil(u * steps) - 1))];

    // Fronds: sprays fork off both sides of the branch, spanning a leaf-shaped outline.
    const plume = form.foliage === 'plume';
    const gap = spray * (plume ? 0.13 : form.foliage === 'flat' ? 0.14 : 0.11);
    const inner = Math.min(form.bareInner, 1 - (spray * 0.8) / L);
    const n = Math.max(1, Math.round((L * (1 - Math.max(0, inner))) / gap));
    let side = br() < 0.5 ? -1 : 1;
    for (let i = 0; i <= n; i++) {
      const u = lerp(Math.max(0.04, inner), 1, i / n);
      const at = place(u);
      const p = shape(u);
      if (i === n) {
        shoot(at.node, p, at.d, 0, br, m, 1, L);
        break;
      }
      side = -side;
      const out = sideways(at.d);
      const reach = Math.max(0, L * 0.42 * (1 - u) * (0.75 + 0.5 * br()) - spray * 0.3);
      const fork = 0.85 + 0.35 * br();
      const lat = norm(blend(Math.cos(fork), at.d, Math.sin(fork) * side, out));
      shoot(at.node, p, lat, 0, br, m, 0.9, L);
      // Long branches carry a second rank of sprays further out along each side twig.
      for (let l = spray * 0.55; l < reach; l += spray * 0.55) {
        const q = along(p, lat, l);
        q[1] -= form.droop * l * 0.25;
        shoot(at.node, q, norm(blend(1, lat, 0.35 * (br() - 0.5), at.d)), l, br, m, 0.95, L);
      }
    }
  }

  /** One spray; `k` scales it, and short branches near the top carry only small ones. */
  function shoot(node: number, p: Vec3, d: Vec3, out: number, br: () => number, m: number, k: number, L: number): void {
    const size = spray * k * (0.82 + 0.36 * br()) * Math.min(1, 0.3 + (0.62 * L) / spray);
    const jitter: Vec3 = [br() - 0.5, br() - 0.5, br() - 0.5];
    let dir = d;
    let face: Vec3;
    switch (form.foliage) {
      case 'flat':
        dir = norm([d[0], d[1] - form.droop * (0.25 + 0.5 * br()), d[2]]);
        // Hanging side twigs show some face to the side, so level sprays never vanish edge-on.
        face = norm(blend(1, UP, 1.5, jitter));
        break;
      case 'plume':
        // White pine: soft tufts that turn up at the ends of level branches.
        dir = norm([d[0], d[1] + 0.12 + 0.4 * br(), d[2]]);
        face = norm(blend(0.7, UP, 1.7, jitter));
        break;
      case 'tuft':
        face = norm(blend(0.35, UP, 1.8, jitter));
        break;
      default:
        dir = norm([d[0], d[1] - (out > 0 ? 0.25 : 0.08) - 0.2 * br(), d[2]]);
        face = norm(blend(0.6, UP, 1.6, jitter));
    }
    wood.shoots.push({ node, p, d: dir, f: face, m, size });
  }

  /** Upright shoots around the leader carry the crown to a point. */
  function crownTip(): void {
    const top = wood.at(trunk);
    const under = wood.at(wood.nodes[trunk].parent);
    const lead = norm([top[0] - under[0], top[1] - under[1], top[2] - under[2]]);
    const s = Math.min(spray * 0.62, crownH * 0.2);
    for (let i = 0; i < 6; i++) {
      const a = i * GOLDEN;
      const back = -s * (0.75 - 0.12 * i);
      const d = i < 3 ? lead : norm(blend(1, lead, 0.4, [Math.cos(a), 0, Math.sin(a)]));
      wood.shoots.push({ node: trunk, p: along(top, lead, back), d, f: [Math.cos(a), 0.1, Math.sin(a)], m: tiers * 8 + i, size: s });
    }
  }

  return wood.finish({
    count: Math.max(26, form.sprays * Math.pow(Math.min(1, size), 1.1) * (0.74 + 0.26 * open)),
    trunkRadius: form.girth * (0.012 + 0.0098 * H) * (0.85 + 0.25 * open),
    exponent: 2.2,
    twig: 0.004 + 0.003 * Math.min(1, size),
    height: H,
    crownRadius: W,
    crownBase: base,
    onTrunk,
    trunkCount: 1,
  });
}
