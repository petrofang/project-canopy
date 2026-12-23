/** The player's right hand in an old leather glove, the same pair that hold the compass and the field glasses. Metres. */
import { F, type Finish, type Kit, type V3 } from './Kit';

const GLOVE = F.glove;
const CUFF: Finish = { color: 0x5b5f4e, rough: 0.95, grain: 'weave' };

/** Rounds off the end of a finger, with a slight swelling at each joint. */
const finger = (r: number) => (t: number): number => r * (1 - 0.2 * t) * (1 + 0.05 * Math.cos(t * 19)) * Math.sqrt(1 - 0.85 * Math.max(0, (t - 0.84) / 0.16) ** 2);

function digit(k: Kit, points: V3[], r: number): void {
  k.tube(points, finger(r), GLOVE, { sides: 10, steps: 16 });
}

function arm(k: Kit, from: V3, to: V3): void {
  const at = (t: number): V3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
  k.tube([at(0), at(0.35), at(0.62)], (t) => 0.025 + 0.005 * t, GLOVE, { sides: 16, steps: 8, flat: 0.86 });
  k.tube([at(0.5), at(0.56)], 0.0325, GLOVE, { sides: 16 });
  // Long enough to leave the view whichever way the tool is held.
  k.tube([at(0.54), at(0.8), at(1.5), at(3.4)], (t) => 0.031 + 0.024 * t, CUFF, { sides: 16, steps: 6 });
}

/** Closed round a shaft that runs along y, thumb uppermost and nearest the eye. `r` is the shaft's radius. */
export function fist(k: Kit, r = 0.013): void {
  const o = r + 0.0085;
  for (let i = 0; i < 4; i++) {
    const y = 0.027 - i * 0.0185;
    const s = [1, 1.04, 1, 0.9][i];
    digit(k, [[0.034, y - 0.002, -0.004], [0.024, y, -o - 0.004], [-0.002, y + 0.001, -o - 0.005], [-o - 0.004, y, -0.008], [-o, y - 0.001, 0.01], [-0.008 * s, y - 0.002, o]], 0.0102 * s);
  }
  k.ball(0.034, GLOVE, [0.0305, -0.002, 0.004], [0.62, 1.22, 0.86], [0, 0.35, 0.06], 18);
  digit(k, [[0.034, 0.0, 0.026], [0.022, 0.022, 0.031], [0.002, 0.035, o + 0.009], [-0.017, 0.037, o + 0.001]], 0.0122);
  arm(k, [0.034, -0.014, 0.012], [0.105, -0.12, 0.085]);
}

/** Open beneath something it carries, whose underside is `r` across and rests at y = 0. */
export function cradle(k: Kit, r = 0.034): void {
  k.ball(0.044, GLOVE, [0.012, -0.0145, 0.004], [1.06, 0.4, 1], undefined, 18);
  for (let i = 0; i < 4; i++) {
    const z = -0.033 + i * 0.0195;
    const w = Math.sqrt(Math.max(0.2, 1 - (z / 0.06) ** 2)) * r;
    digit(k, [[-0.012, -0.013, z], [-w * 0.75, -0.0135, z * 1.05], [-w - 0.011, -0.002, z], [-w - 0.0165, 0.018, z * 0.94], [-w - 0.012, 0.033, z * 0.9]], 0.0098);
  }
  digit(k, [[0.034, -0.012, 0.026], [0.026, -0.006, 0.044], [0.01, 0.01, r + 0.017], [-0.006, 0.027, r + 0.014]], 0.012);
  arm(k, [0.034, -0.018, 0.006], [0.13, -0.075, 0.1]);
}

/** Something flat between thumb and fingers: fingers behind, thumb across the front. `d` is half its thickness. */
export function pinch(k: Kit, d = 0.002): void {
  for (let i = 0; i < 4; i++) {
    const y = 0.024 - i * 0.0175;
    const s = [1, 1.05, 0.98, 0.86][i];
    digit(k, [[0.04, y - 0.006, 0.004], [0.027, y - 0.001, -d - 0.013], [0.004, y + 0.002, -d - 0.0125], [-0.024 * s, y + 0.004, -d - 0.0095]], 0.0098 * s);
  }
  k.ball(0.032, GLOVE, [0.045, -0.006, 0.009], [0.66, 1.2, 0.72], [0, 0.4, 0.1], 18);
  digit(k, [[0.045, -0.004, 0.026], [0.03, 0.01, d + 0.02], [0.012, 0.019, d + 0.0125], [-0.012, 0.022, d + 0.0098]], 0.012);
  arm(k, [0.046, -0.018, 0.014], [0.115, -0.125, 0.09]);
}
