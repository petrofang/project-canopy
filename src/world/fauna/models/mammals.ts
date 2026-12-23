import type { Season } from '../../../sim/Types';
import { littleBrownBat } from './bat';
import { bear, bobcat, fox } from './carnivores';
import { coyote, ermine, raccoon, skunk, woodchuck } from './fieldMammals';
import { fisher, marten, mink, otter } from './mustelids';
import { buildQuad, quad, quadAnimator, type QuadMotion, type QuadSpec } from './quadKit';
import type { AnimalModel } from './Rig';
import { beaver, chipmunk, hare, porcupine, redSquirrel } from './smallMammals';
import { deer, deerLook, moose } from './ungulates';
import { deerMouse, flying, graySquirrel, meadowVole, starNosedMole } from './woodlandMammals';

/** A species whose coat or antlers change through the year; the first look also defines how it moves. */
const seasonal = (looks: Record<string, QuadSpec>, variant: (s: Season, seed: number) => string, motion: QuadMotion, stride: number): AnimalModel => {
  const base = Object.values(looks)[0];
  return { build: (cm, v) => buildQuad(looks[v] ?? base, cm), animate: quadAnimator(base, motion), stride: (stride * base.ref) / 100, variant };
};

export const MAMMALS: Record<string, AnimalModel> = {
  white_tailed_deer: seasonal(
    { red: deer({ grey: false, buck: false }), grey: deer({ grey: true, buck: false }), grey_buck: deer({ grey: true, buck: true }) },
    deerLook,
    { headFollow: -0.32, swing: 0.36, tailUp: 2.1, alertNeck: 0.12, arch: 0.2 },
    0.75,
  ),
  moose: seasonal(
    { antlered: moose(true), bare: moose(false) },
    (s) => (s === 'winter' || s === 'spring' ? 'bare' : 'antlered'),
    { headFollow: -0.1, forageY: 0.75, swing: 0.32, draft: 1.2, tailUp: 0.2, alertNeck: 0.15, arch: 0.12 },
    0.7,
  ),
  black_bear: quad(bear, { headFollow: -0.35, swing: 0.34, draft: 0.5, arch: 0.25, tailSway: 0.04 }, 0.6),
  red_fox: quad(fox, { headFollow: -0.35, swing: 0.4, draft: 0.27, tailUp: 0.35, arch: 0.22 }, 0.62),
  bobcat: quad(bobcat, { headFollow: -0.4, swing: 0.36, draft: 0.34, tailUp: 0.3, arch: 0.28 }, 0.6),
  fisher: quad(fisher, { headFollow: -0.4, forageY: 0.03, swing: 0.5, draft: 0.2, bounds: true, tailUp: 0.2, arch: 0.42 }, 0.62),
  american_marten: quad(marten, { headFollow: -0.4, forageY: 0.03, swing: 0.5, draft: 0.22, bounds: true, tailUp: 0.25, arch: 0.42 }, 0.68),
  american_mink: quad(mink, { headFollow: -0.4, forageY: 0.02, swing: 0.5, draft: 0.17, bounds: true, tailUp: 0.15, arch: 0.45 }, 0.55),
  river_otter: quad(otter, { headFollow: -0.4, forageY: 0.03, swing: 0.45, draft: 0.17, bounds: true, tailUp: 0.1, arch: 0.36 }, 0.5),
  snowshoe_hare: seasonal(
    { summer: hare(false), winter: hare(true) },
    (s) => (s === 'winter' ? 'winter' : 'summer'),
    { headFollow: -0.5, forageY: 0.03, swing: 0.55, bounds: true, arch: 0.35, tailUp: 0.2 },
    1.1,
  ),
  red_squirrel: quad(redSquirrel, { sitsUp: true, swing: 0.6, bounds: true, arch: 0.35, tailUp: -0.4, tailSway: 0.06 }, 0.8),
  eastern_chipmunk: quad(chipmunk, { sitsUp: true, swing: 0.6, bounds: true, arch: 0.3, tailUp: -0.25, tailSway: 0.06 }, 0.8),
  porcupine: quad(porcupine, { headFollow: -0.5, forageY: 0.085, swing: 0.32, arch: 0.05, draft: 0.2, tailSway: 0.18 }, 0.35),
  american_beaver: quad(beaver, { headFollow: -0.5, forageY: 0.05, swing: 0.35, arch: 0.05, draft: 0.19, tailSway: 0.03 }, 0.35),
  little_brown_bat: littleBrownBat,
  coyote: quad(coyote, { headFollow: -0.35, swing: 0.4, draft: 0.36, tailUp: 0.12, arch: 0.2, tailSway: 0.08 }, 0.66),
  raccoon: quad(raccoon, { headFollow: -0.4, forageY: 0.03, swing: 0.36, draft: 0.17, arch: 0.24, tailUp: 0.1, stands: true, alertNeck: 0.1 }, 0.5),
  striped_skunk: quad(skunk, { headFollow: -0.4, forageY: 0.012, swing: 0.36, draft: 0.12, arch: 0.12, tailUp: -0.7, tailSway: 0.08 }, 0.42),
  woodchuck: quad(woodchuck, { headFollow: -0.5, forageY: 0.05, swing: 0.36, arch: 0.14, draft: 0.17, stands: true, tailSway: 0.05 }, 0.4),
  eastern_gray_squirrel: quad(graySquirrel, { sitsUp: true, swing: 0.6, bounds: true, arch: 0.35, tailUp: -0.4, tailSway: 0.08 }, 0.85),
  northern_flying_squirrel: flying,
  deer_mouse: quad(deerMouse, { sitsUp: true, swing: 0.6, bounds: true, arch: 0.3, tailSway: 0.12 }, 0.8),
  meadow_vole: quad(meadowVole, { headFollow: -0.5, forageY: 0.1, swing: 0.45, arch: 0.08, draft: 0.17, tailSway: 0.08 }, 0.5),
  star_nosed_mole: quad(starNosedMole, { headFollow: -0.4, forageY: 0.06, swing: 0.45, arch: 0.05, draft: 0.17, tailSway: 0.14, alertNeck: 0.05 }, 0.4),
  ermine: seasonal(
    { brown: ermine(false), white: ermine(true) },
    (s) => (s === 'winter' ? 'white' : 'brown'),
    { headFollow: -0.4, forageY: 0.02, swing: 0.5, draft: 0.15, bounds: true, tailUp: 0.2, arch: 0.5, stands: true },
    0.6,
  ),
};
