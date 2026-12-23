import { azimuthLight, rng, type BroadleafForm, type Envelope, type TreeEnv, type TreeSkeleton, type Vec3 } from './TreeGrower';
import { Wood, along, blend, clamp01, cross, lerp, norm, sideways, smooth } from './Wood';

const GOLDEN = 2.39996;
const UP: Vec3 = [0, 1, 0];

/** Crown radius (0–1) at height fraction t of the crown (0 base – 1 top). */
function outline(kind: Envelope, t: number): number {
  if (t > 1) return 0;
  const egg = (widest: number, base: number, shoulder: number) => {
    if (t < widest) return base + (1 - base) * Math.sin((Math.max(0, t) / widest) * Math.PI * 0.5);
    return Math.pow(1 - Math.pow((t - widest) / (1 - widest), shoulder), 1 / shoulder);
  };
  switch (kind) {
    case 'vase':
      // American elm: narrow at the fork, flaring into a broad fountain with a domed top.
      return t < 0.74 ? 0.2 + 0.8 * Math.pow(Math.max(0, t) / 0.74, 1.15) : egg(0.74, 1, 2.1);
    case 'spreading':
      return egg(0.3, 0.72, 2.5);
    case 'round':
      return egg(0.42, 0.55, 2.15);
    case 'columnar':
      return egg(0.36, 0.5, 1.55);
    case 'oval':
    default:
      return egg(0.36, 0.6, 1.95);
  }
}

/**
 * Broadleaf architecture: a trunk carries limbs in a spiral, limbs carry branches to both sides,
 * branches carry leafy shoots. Every limb grows out to its own share of the crown outline, so the
 * crown has lobes and sky gaps, and only its outer, lit part holds leaves.
 */
export function growBroadleaf(form: BroadleafForm, size: number, env: TreeEnv, seed: number): TreeSkeleton {
  const H = form.height * size;
  const open = clamp01(env.openness);
  // Open-grown trees are wide and low-limbed; forest-grown ones are narrow on a long clear bole.
  const W = (form.crownWidth / 2) * Math.pow(size, 0.9) * (0.54 + 0.46 * open);
  const clear = lerp(Math.max(form.crownBase, 0.42 + 0.32 * form.crownBase), form.crownBase, open);
  const baseFrac = lerp(Math.min(clear, 0.12), clear, smooth(0.05, 0.45, size));
  const spray = form.spray * lerp(0.42, 1, smooth(0.03, 0.5, size));

  const wood = new Wood();
  const onTrunk = new Uint8Array(20000);
  const pick = rng(seed ^ 0x3c6ef372);
  const stems = form.stems > 2 ? form.stems : form.stems === 2 && pick() < 0.5 ? 2 : 1;
  const stemTurn = pick() * Math.PI * 2;

  for (let s = 0; s < stems; s++) {
    const r = rng(seed + s * 7907);
    const height = H * (s ? 0.8 + 0.18 * r() : 1);
    const width = stems > 1 ? W * 0.72 : W;
    const base = height * baseFrac * (s ? 0.9 : 1);
    const crownH = Math.max(0.3, height - base);
    const leaderTop = base + crownH * form.leader;
    const leanAz = stemTurn + (s / stems) * Math.PI * 2;
    const lean = stems > 1 ? (stems > 2 ? 0.26 : 0.1) * (0.8 + 0.4 * r()) : 0;
    const wander = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28];
    /** Trunk position at height y: gentle sweeps, plus a lean toward light or away from sister stems. */
    const axis = (y: number): Vec3 => {
      const a = (0.05 + 0.16 * form.crook) * Math.min(1, y / 3);
      const pull = 0.035 * (1 - open * 0.6) * y;
      const out = lean * y * (1 - 0.25 * clamp01(y / Math.max(1, form.height)));
      return [
        a * (Math.sin(y * 0.42 + wander[0]) + 0.5 * Math.sin(y * 0.97 + wander[1]) - Math.sin(wander[0]) - 0.5 * Math.sin(wander[1])) + env.lightX * pull + Math.cos(leanAz) * out,
        y,
        a * (Math.sin(y * 0.39 + wander[2]) + 0.5 * Math.sin(y * 1.05 + wander[3]) - Math.sin(wander[2]) - 0.5 * Math.sin(wander[3])) + env.lightZ * pull + Math.sin(leanAz) * out,
      ];
    };

    // Limb heights are fixed on the trunk for life, spaced in proportion to height.
    const leaderFrac = form.crownBase + (1 - form.crownBase) * form.leader;
    let ratio = Math.exp(Math.log(leaderFrac / Math.max(0.1, form.crownBase)) / Math.max(1, form.limbs / Math.sqrt(stems)));
    let halvings = 0;
    const wanted = (form.limbs / Math.sqrt(stems)) * 0.7;
    while (Math.log(leaderTop / Math.max(0.05, base)) / Math.log(ratio) < wanted && halvings < 6) {
      // Young trees fit extra limbs between the permanent ones; those are shed as the crown lifts.
      ratio = Math.sqrt(ratio);
      halvings++;
    }
    const heights: Array<{ y: number; id: number }> = [];
    for (let y = 0.2, k = 0; y < leaderTop; y *= ratio, k++) {
      // The same limb has the same id, and so the same shape, at every size.
      if (y >= base) heights.push({ y, id: k / 2 ** halvings });
    }

    let trunk = 0;
    let trunkY = 0;
    const raise = (y: number) => {
      const steps = Math.ceil((y - trunkY) / Math.max(0.12, height / 14));
      for (let i = 1; i <= steps; i++) {
        trunk = wood.add(axis(trunkY + ((y - trunkY) * i) / steps), trunk);
        onTrunk[trunk] = 1;
      }
      trunkY = Math.max(trunkY, y);
    };
    const c = axis(base + crownH * 0.4);
    /** Crowns bulge and hollow where limbs have won or lost their space. */
    const bulge = (a: number, t: number) => 1 + 0.13 * Math.sin(a * 2 + wander[0]) + 0.1 * Math.sin(a * 3 + t * 5 + wander[1]) + 0.08 * Math.sin(a * 5 - t * 8 + wander[2]);
    const mass = s * 64;
    heights.forEach(({ y, id }, i) => {
      raise(y);
      const lr = rng(seed + s * 7907 + Math.round(id * 64) * 131 + 17);
      limb(trunk, id * GOLDEN + (lr() - 0.5) * 0.9, clamp01((y - base) / crownH), lr, mass + i, 1);
    });
    raise(leaderTop);
    // The trunk ends by dividing into a few ascending leaders that fill the crown's top.
    const tops = form.leader > 0.85 ? 2 : 3;
    for (let i = 0; i < tops; i++) {
      const lr = rng(seed + s * 7907 + i * 379 + 5);
      limb(trunk, wander[0] + (i / tops) * Math.PI * 2 + lr() * 0.7, i ? 0.97 : 1.15, lr, mass + heights.length + i, 1.05);
    }

    /** One limb, from trunk node `from`, with its branches and shoots. `t` = height in the crown. */
    function limb(from: number, az: number, t: number, lr: () => number, m: number, boost: number): void {
      const light = azimuthLight(env, Math.cos(az), Math.sin(az), W);
      // Vigour differs from limb to limb: this is what breaks up the outline.
      const vigor = (lr() < 0.16 ? 0.55 : 0.78 + 0.34 * lr()) * (0.35 + 0.65 * light) * boost;
      let phi = (lerp(form.limbAngle[0], form.limbAngle[1], Math.pow(clamp01(t), 0.8)) * (0.88 + 0.24 * lr()) * Math.PI) / 180;
      if (t > 1.1) phi *= form.envelope === 'vase' ? 0.8 : 0.35;
      const inside = (p: Vec3, slack: number): boolean => {
        const ty = (p[1] - base) / crownH;
        if (ty > 1.02) return false;
        const dx = p[0] - c[0];
        const dz = p[2] - c[2];
        const reach = width * outline(form.envelope, Math.max(0, ty)) * bulge(Math.atan2(dz, dx), ty) * slack;
        if (dx * dx + dz * dz > reach * reach) return false;
        return !env.neighbors.some((n) => Math.hypot(p[0] - n.x, p[2] - n.z) < n.r * 0.8);
      };
      const ds = Math.max(0.09, Math.max(width, crownH * 0.4) / 8);
      const expected = Math.max(width * 0.9, crownH * Math.cos(Math.min(1.2, phi)) * 0.75);
      const line = [from];
      const dirs: Vec3[] = [];
      let p = wood.at(from);
      let sway = 0;
      let turn = 0;
      for (let i = 0; i < 20; i++) {
        // Crooked limbs change course at each fork; the change persists for a while, then fades.
        turn = turn * 0.55 + (lr() - 0.5) * form.crook * 0.9;
        sway = sway * 0.55 + (lr() - 0.5) * form.crook * 0.7;
        az += turn * 0.6;
        phi = Math.min(2.1, Math.max(0.03, phi + (form.limbCurve * ds) / expected + sway * 0.5));
        const d: Vec3 = [Math.sin(phi) * Math.cos(az), Math.cos(phi), Math.sin(phi) * Math.sin(az)];
        const q = along(p, d, ds);
        if (i > 1 && !inside(q, vigor)) break;
        line.push(wood.add(q, line[line.length - 1]));
        dirs.push(d);
        p = q;
      }
      const L = dirs.length * ds;
      const n = line.length - 1;
      leafy(line, dirs, 0.72, m, lr);

      let side = lr() < 0.5 ? -1 : 1;
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        if (u < 0.16 || (form.envelope === 'vase' && wood.at(line[i])[1] < base + crownH * 0.2)) continue;
        const forks = i === n ? 1 : u > 0.3 && lr() < 0.45 ? 2 : 1;
        for (let k = 0; k < forks; k++) {
          side = -side;
          const len = Math.max(spray * 0.7, Math.min(width * 0.55, L * (0.5 * (1 - u) + 0.15)) * (0.65 + 0.6 * lr()));
          branch(line[i], dirs[i - 1], side, len, m, lr, inside, vigor);
        }
      }
    }

    function branch(from: number, parent: Vec3, side: number, len: number, m: number, lr: () => number, inside: (p: Vec3, slack: number) => boolean, vigor: number, depth = 0): void {
      const out = sideways(parent);
      const over = cross(out, parent);
      const roll = (lr() - 0.42) * 2.4 * (1 - form.layered * 0.85);
      const fork = 0.75 + 0.4 * lr();
      const lateral = blend(Math.cos(roll) * side, out, Math.sin(roll) * (over[1] < 0 ? -1 : 1), over);
      let d = norm(blend(Math.cos(fork), parent, Math.sin(fork), lateral));
      const steps = Math.min(5, Math.max(2, Math.round(len / (spray * 0.6))));
      const ds = len / steps;
      const line = [from];
      const dirs: Vec3[] = [];
      let p = wood.at(from);
      // Shoots turn up toward the light; pendulous species let their outer twigs hang.
      const lift = 0.16 * (1 - form.layered) - 0.12 * form.layered * d[1];
      for (let i = 0; i < steps; i++) {
        const u = (i + 1) / steps;
        d = norm([d[0] + (lr() - 0.5) * 0.3, d[1] + lift - form.droop * u * 0.75 + (lr() - 0.5) * 0.16, d[2] + (lr() - 0.5) * 0.3]);
        const q = along(p, d, ds);
        if (i > 0 && !inside(q, vigor * 1.12)) break;
        line.push(wood.add(q, line[line.length - 1]));
        dirs.push(d);
        p = q;
      }
      leafy(line, dirs, depth ? 0.15 : 0.35, m, lr);
      if (depth || len < spray * 1.5) return;
      let turn = side;
      for (let i = 1; i < line.length; i++) {
        turn = -turn;
        branch(line[i], dirs[i - 1], turn, Math.max(spray * 0.5, len * 0.42 * (1 - (i / line.length) * 0.5)), m, lr, inside, vigor, 1);
      }
    }

    /** Lines the outer part of a twig with places for sprays, alternating sides. */
    function leafy(line: number[], dirs: Vec3[], from: number, m: number, lr: () => number): void {
      const n = dirs.length;
      let side = lr() < 0.5 ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const a = wood.at(line[i]);
        const d = dirs[i];
        const segment = Math.hypot(wood.at(line[i + 1])[0] - a[0], wood.at(line[i + 1])[1] - a[1], wood.at(line[i + 1])[2] - a[2]);
        const count = Math.max(1, Math.round(segment / (spray * 0.2)));
        for (let j = 1; j <= count; j++) {
          const u = (i + j / count) / n;
          if (u < from) continue;
          const p = along(a, d, (segment * j) / count);
          const ty = (p[1] - base) / crownH;
          const dx = p[0] - c[0];
          const dz = p[2] - c[2];
          const depth = Math.hypot(dx, dz) / Math.max(0.2, width * outline(form.envelope, Math.min(0.97, Math.max(0, ty))));
          // The shaded interior is bare: leaves there cost the tree more than they earn.
          const lit = Math.max(depth, ty * ty * 1.05);
          if (lr() > smooth(0.12, 0.62, lit)) continue;
          // An elm's limbs are clean up to where the fountain opens.
          if (form.envelope === 'vase' && lr() > smooth(0.12, 0.5, ty)) continue;
          side = -side;
          const tip = i === n - 1 && j === count;
          const out = sideways(d);
          const spread = tip ? (lr() - 0.5) * 0.5 : side * (0.65 + 0.5 * lr());
          let sd = norm(blend(1, d, spread, out));
          sd = norm([sd[0], sd[1] * (1 - form.layered * 0.4) - form.droop * (0.25 + 0.6 * lr()) + (lr() - 0.5) * 0.3 * (1 - form.layered), sd[2]]);
          const away = norm([dx, (ty - 0.35) * width, dz]);
          const loose = 1.2 * (1 - form.layered * 0.45);
          const f = norm(blend(0.5 + 0.5 * form.layered, UP, 0.75 * (1 - form.layered * 0.7), away, loose, [lr() - 0.5, lr() - 0.5, lr() - 0.5]));
          wood.shoots.push({ node: j * 2 > count ? line[i + 1] : line[i], p, d: sd, f, m, size: spray * (0.8 + 0.4 * lr()) });
        }
      }
    }
  }

  const count = Math.max(24, form.sprays * Math.pow(Math.min(1, size), 1.15) * (0.72 + 0.28 * open));
  return wood.finish({
    count,
    trunkRadius: form.girth * (0.012 + 0.0098 * H) * (0.84 + 0.4 * open) * (stems > 1 ? 0.75 : 1),
    exponent: 2.35,
    twig: 0.004 + 0.0025 * Math.min(1, size),
    height: H,
    crownRadius: W,
    crownBase: H * baseFrac,
    onTrunk,
    trunkCount: stems,
  });
}
