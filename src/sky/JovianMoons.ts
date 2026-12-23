/**
 * Where Jupiter's four bright moons stand beside it, by the low-accuracy method in Meeus, Astronomical Algorithms
 * (2nd ed., ch. 44): good to a small fraction of the planet's width, which is all that glasses can show.
 */
const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);

export interface JovianMoon {
  name: 'Io' | 'Europa' | 'Ganymede' | 'Callisto';
  magnitude: number;
  /** Arcseconds west of the planet along its equator; negative is east. */
  west: number;
  /** In front of or behind the disc, where it cannot be told from the planet. */
  hidden: boolean;
}

/** Epoch angle and daily motion (degrees), distance (Jupiter radii) and usual magnitude at opposition. */
const MOONS = [
  { name: 'Io', from: 163.8069, daily: 203.4058646, out: 5.9057, magnitude: 5 },
  { name: 'Europa', from: 358.414, daily: 101.2916335, out: 9.3966, magnitude: 5.3 },
  { name: 'Ganymede', from: 5.7176, daily: 50.234518, out: 14.9883, magnitude: 4.6 },
  { name: 'Callisto', from: 224.8092, daily: 21.48798, out: 26.3627, magnitude: 5.7 },
] as const;

/** @param d days since J2000 (JD 2451545.0) */
export function jovianMoons(d: number): JovianMoon[] {
  const V = 172.74 + 0.00111588 * d;
  const M = 357.529 + 0.9856003 * d;
  const N = 20.02 + 0.0830853 * d + 0.329 * sin(V);
  const J = 66.115 + 0.9025179 * d - 0.329 * sin(V);
  const A = 1.915 * sin(M) + 0.02 * sin(2 * M);
  const B = 5.555 * sin(N) + 0.168 * sin(2 * N);
  const K = J + A - B;
  const R = 1.00014 - 0.01671 * cos(M) - 0.00014 * cos(2 * M);
  const r = 5.20872 - 0.25208 * cos(N) - 0.00611 * cos(2 * N);
  const distance = Math.sqrt(r * r + R * R - 2 * r * R * cos(K));
  const psi = Math.asin((R / distance) * sin(K)) / RAD;
  // Seen as they were when the light left, half an hour or more ago.
  const then = d - distance / 173;
  // Equatorial radius of Jupiter at 1 au.
  const radius = 98.44 / distance;
  return MOONS.map(({ name, from, daily, out, magnitude }) => {
    const x = out * sin(from + daily * then + psi - B);
    return { name, magnitude: magnitude + 5 * Math.log10(distance / 4.2), west: x * radius, hidden: Math.abs(x) < 1.1 };
  });
}
