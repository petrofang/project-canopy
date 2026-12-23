/**
 * Sunlight through a round earth's air, worked out once and stored in a small 3D table so the sky costs two texture
 * reads a pixel. Rayleigh, haze and ozone, with light bounced many times added after Hillaire (2020). The twilight
 * arch, the earth's shadow and the pink Belt of Venus above it come out of the geometry; none is painted on.
 */

const GROUND = 6360;
const TOP = 100;
const EYE = 0.35;
const RAY: Rgb = [5.802e-3, 13.558e-3, 33.1e-3];
const RAY_H = 8;
const MIE = 5.5e-3;
const MIE_EXT = 6.1e-3;
const MIE_H = 1.3;
/** The red here is the eye's, nearer 610 nm than the usual 680, where ozone takes as much as it does of green. */
const OZONE: Rgb = [1.85e-3, 1.8e-3, 0.085e-3];
const ALBEDO = 0.18;

export type Rgb = [number, number, number];

/** Table size: sun altitude, view height, azimuth from the sun. */
export const SUN_N = 32;
export const VIEW_N = 32;
export const AZ_N = 16;
const STEPS = 18;

const T_MU = 96;
const T_H = 24;
const M_MU = 24;
const M_H = 10;

/** Brightness the sky's brightest part should have at each sun altitude; the eye adapts, so dusk is not a thousandth of noon. */
const EXPOSURE: ReadonlyArray<readonly [number, number]> = [
  [-19, 0.0004], [-17, 0.006], [-15, 0.03], [-13, 0.09], [-11, 0.18], [-9, 0.27], [-7, 0.37], [-5.5, 0.47], [-4, 0.6], [-2, 0.78], [0, 0.9], [4, 1.02], [10, 1.12], [25, 1.2], [70, 1.2],
];

/** A table axis from `lo` to `hi` with its samples crowded round `centre`, where things change fastest. */
class Axis {
  readonly lo: number;
  readonly hi: number;
  private readonly centre: number;
  private readonly width: number;
  private readonly start: number;
  private readonly span: number;

  constructor(lo: number, hi: number, centre: number, width: number) {
    this.lo = lo;
    this.hi = hi;
    this.centre = centre;
    this.width = width;
    this.start = Math.asinh((lo - centre) / width);
    this.span = Math.asinh((hi - centre) / width) - this.start;
  }

  /** Place along the axis, 0 – 1. */
  at(v: number): number {
    const x = (Math.min(this.hi, Math.max(this.lo, v)) - this.centre) / this.width;
    return ((x < 0 ? -Math.log(Math.sqrt(x * x + 1) - x) : Math.log(x + Math.sqrt(x * x + 1))) - this.start) / this.span;
  }

  value(u: number): number {
    return this.centre + this.width * Math.sinh(this.start + u * this.span);
  }
}

const SUN_AXIS = new Axis(-19, 70, -2, 6);
const TRANS_AXIS = new Axis(-0.3, 1, 0, 0.05);
const MULTI_AXIS = new Axis(-0.3, 1, 0, 0.15);

/** Table coordinate, 0 – 1, of a sun altitude in degrees. */
export const sunCoord = (altitude: number): number => SUN_AXIS.at(altitude);

function exposureAt(altitude: number): number {
  let i = 1;
  while (i < EXPOSURE.length - 1 && EXPOSURE[i][0] < altitude) i++;
  const [a0, v0] = EXPOSURE[i - 1];
  const [a1, v1] = EXPOSURE[i];
  const t = Math.min(1, Math.max(0, (altitude - a0) / (a1 - a0)));
  return Math.exp(Math.log(v0) + (Math.log(v1) - Math.log(v0)) * t);
}

const ozone = (h: number) => Math.max(0, 1 - Math.abs(h - 25) / 15);
const phaseRay = (c: number) => (3 / (16 * Math.PI)) * (1 + c * c);

function toTop(r: number, mu: number): number {
  return -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + (GROUND + TOP) ** 2));
}

export class Scattering {
  /** RGBA rows for the 3D tables; alpha unused. `sky` is ready to show, `haze` still needs the sun's glow shape. */
  readonly sky = new Float32Array(SUN_N * VIEW_N * AZ_N * 4);
  readonly haze = new Float32Array(SUN_N * VIEW_N * AZ_N * 4);
  private readonly gain = new Float64Array(SUN_N);
  private readonly trans = new Float64Array(T_MU * T_H * 3);
  private readonly multi = new Float64Array(M_MU * M_H * 3);
  private readonly t: Rgb = [0, 0, 0];
  private readonly m: Rgb = [0, 0, 0];

  constructor() {
    this.bakeTransmittance();
    this.bakeMultiple();
    this.bakeSky();
  }

  private bakeTransmittance(): void {
    for (let j = 0; j < T_H; j++) {
      const r = GROUND + TOP * (j / (T_H - 1)) ** 2;
      for (let i = 0; i < T_MU; i++) {
        const mu = TRANS_AXIS.value(i / (T_MU - 1));
        const length = toTop(r, mu);
        let ray = 0;
        let mie = 0;
        let oz = 0;
        const n = 32;
        for (let s = 0; s < n; s++) {
          const a = s / n;
          const b = (s + 1) / n;
          const d = length * ((a + b) / 2);
          const dt = length / n;
          // Below ground the air only thickens, so the earth's own shadow falls off smoothly.
          const h = Math.max(-12, Math.sqrt(r * r + d * d + 2 * r * d * mu) - GROUND);
          ray += Math.exp(-h / RAY_H) * dt;
          mie += Math.exp(-h / MIE_H) * dt;
          oz += ozone(h) * dt;
        }
        for (let c = 0; c < 3; c++) this.trans[(j * T_MU + i) * 3 + c] = Math.exp(-(RAY[c] * ray + MIE_EXT * mie + OZONE[c] * oz));
      }
    }
  }

  /** Share of sunlight left at a height (km) when the sun stands at `mu` (sine of its altitude there). */
  private transmittance(h: number, mu: number, out: Rgb): void {
    this.bilinear(this.trans, T_MU, T_H, TRANS_AXIS.at(mu), Math.sqrt(Math.min(1, Math.max(0, h / TOP))), out);
  }

  private bilinear(table: Float64Array, w: number, h: number, u: number, v: number, out: Rgb): void {
    const x = Math.min(w - 1.001, Math.max(0, u * (w - 1)));
    const y = Math.min(h - 1.001, Math.max(0, v * (h - 1)));
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const k = (j * w + i) * 3;
    for (let c = 0; c < 3; c++) {
      const a = table[k + c] * (1 - fx) + table[k + 3 + c] * fx;
      const b = table[k + w * 3 + c] * (1 - fx) + table[k + w * 3 + 3 + c] * fx;
      out[c] = a * (1 - fy) + b * fy;
    }
  }

  private bakeMultiple(): void {
    const dirs = 24;
    const steps = 12;
    for (let j = 0; j < M_H; j++) {
      const h = 0.05 + (TOP - 1) * (j / (M_H - 1)) ** 2;
      const r = GROUND + h;
      for (let i = 0; i < M_MU; i++) {
        const mus = MULTI_AXIS.value(i / (M_MU - 1));
        const sx = Math.sqrt(1 - mus * mus);
        const second: Rgb = [0, 0, 0];
        const again: Rgb = [0, 0, 0];
        for (let d = 0; d < dirs; d++) {
          const y = 1 - (2 * (d + 0.5)) / dirs;
          const a = d * 2.39996;
          const ring = Math.sqrt(1 - y * y);
          const x = ring * Math.cos(a);
          const z = ring * Math.sin(a);
          const disc = r * r * (y * y - 1) + GROUND * GROUND;
          const hit = y < 0 && disc > 0 ? -r * y - Math.sqrt(disc) : 0;
          const length = hit > 0 ? hit : toTop(r, y);
          const through: Rgb = [1, 1, 1];
          for (let s = 0; s < steps; s++) {
            const dist = length * ((s + 0.5) / steps) ** 2;
            const dt = length * (((s + 1) / steps) ** 2 - (s / steps) ** 2);
            const px = x * dist;
            const py = r + y * dist;
            const pr = Math.sqrt(px * px + py * py + z * z * dist * dist);
            const ph = Math.max(0, pr - GROUND);
            this.transmittance(ph, (px * sx + py * mus) / pr, this.t);
            const dr = Math.exp(-ph / RAY_H);
            const dm = Math.exp(-ph / MIE_H);
            for (let c = 0; c < 3; c++) {
              const scatter = RAY[c] * dr + MIE * dm;
              const ext = RAY[c] * dr + MIE_EXT * dm + OZONE[c] * ozone(ph);
              const part = (through[c] * (1 - Math.exp(-ext * dt))) / Math.max(1e-9, ext);
              second[c] += (scatter * this.t[c] * part) / (4 * Math.PI * dirs);
              again[c] += (scatter * part) / dirs;
              through[c] *= Math.exp(-ext * dt);
            }
          }
          if (hit > 0) {
            this.transmittance(0, mus, this.t);
            for (let c = 0; c < 3; c++) second[c] += (through[c] * this.t[c] * Math.max(0, mus) * ALBEDO) / (Math.PI * dirs);
          }
        }
        for (let c = 0; c < 3; c++) this.multi[(j * M_MU + i) * 3 + c] = second[c] / (1 - Math.min(0.95, again[c]));
      }
    }
  }

  private multiple(h: number, mu: number, out: Rgb): void {
    this.bilinear(this.multi, M_MU, M_H, MULTI_AXIS.at(mu), Math.sqrt(Math.min(1, Math.max(0, h / TOP))), out);
  }

  private bakeSky(): void {
    const r0 = GROUND + EYE;
    for (let s = 0; s < SUN_N; s++) {
      const altitude = SUN_AXIS.value(s / (SUN_N - 1));
      const sy = Math.sin((altitude * Math.PI) / 180);
      const sx = Math.cos((altitude * Math.PI) / 180);
      let peak = 0;
      for (let v = 0; v < VIEW_N; v++) {
        const y = Math.max(0.0005, (v / (VIEW_N - 1)) ** 2);
        const flat = Math.sqrt(1 - y * y);
        const length = toTop(r0, y);
        for (let a = 0; a < AZ_N; a++) {
          const cosAz = (a / (AZ_N - 1)) * 2 - 1;
          const x = flat * cosAz;
          const z2 = flat * flat * (1 - cosAz * cosAz);
          const phase = phaseRay(x * sx + y * sy);
          const through: Rgb = [1, 1, 1];
          const sky: Rgb = [0, 0, 0];
          const haze: Rgb = [0, 0, 0];
          for (let i = 0; i < STEPS; i++) {
            const dist = length * ((i + 0.5) / STEPS) ** 2;
            const dt = length * (((i + 1) / STEPS) ** 2 - (i / STEPS) ** 2);
            const px = x * dist;
            const py = r0 + y * dist;
            const pr = Math.sqrt(px * px + py * py + z2 * dist * dist);
            const h = Math.max(0, pr - GROUND);
            const mu = (px * sx + py * sy) / pr;
            this.transmittance(h, mu, this.t);
            this.multiple(h, mu, this.m);
            const dr = Math.exp(-h / RAY_H);
            const dm = Math.exp(-h / MIE_H);
            const oz = ozone(h);
            for (let c = 0; c < 3; c++) {
              const ext = RAY[c] * dr + MIE_EXT * dm + OZONE[c] * oz;
              const keep = Math.exp(-ext * dt);
              const part = (through[c] * (1 - keep)) / Math.max(1e-9, ext);
              sky[c] += part * (RAY[c] * dr * (this.t[c] * phase + this.m[c]) + MIE * dm * this.m[c]);
              haze[c] += part * MIE * dm * this.t[c];
              through[c] *= keep;
            }
          }
          const k = ((a * VIEW_N + v) * SUN_N + s) * 4;
          for (let c = 0; c < 3; c++) {
            this.sky[k + c] = sky[c];
            this.haze[k + c] = haze[c];
          }
          peak = Math.max(peak, (sky[0] + haze[0] * 0.1) * 0.3 + sky[1] * 0.6 + sky[2] * 0.1);
        }
      }
      const gain = exposureAt(altitude) / peak;
      this.gain[s] = gain;
      // Dusk spans more light than a picture can hold; the eye evens it out, so lift the dim side of the sky.
      const even = 0.36 * Math.min(1, Math.max(0, (1 - altitude) / 7));
      const vivid = 1 + 0.22 * Math.min(1, Math.max(0, (8 - altitude) / 8));
      for (let v = 0; v < VIEW_N; v++) {
        for (let a = 0; a < AZ_N; a++) {
          const k = ((a * VIEW_N + v) * SUN_N + s) * 4;
          const own = (this.sky[k] + this.haze[k] * 0.1) * 0.3 + this.sky[k + 1] * 0.6 + this.sky[k + 2] * 0.1;
          const lift = gain * Math.max(1, peak / Math.max(own, peak * 1e-5)) ** even;
          for (let c = 0; c < 3; c++) {
            // A little more colour at dusk, which three wavelengths alone understate.
            this.sky[k + c] = Math.max(0, own + (this.sky[k + c] - own) * vivid) * lift;
            this.haze[k + c] *= lift;
          }
          this.sky[k + 3] = this.haze[k + 3] = 1;
        }
      }
    }
  }

  /** Sky colour toward a view (`up` = sine of its height, `cosAz` = cosine of its angle from the sun's bearing), without the sun's glow. */
  sample(altitude: number, up: number, cosAz: number, out: Rgb): Rgb {
    const x = sunCoord(altitude) * (SUN_N - 1);
    const y = Math.sqrt(Math.min(1, Math.max(0, up))) * (VIEW_N - 1);
    const z = (Math.min(1, Math.max(-1, cosAz)) * 0.5 + 0.5) * (AZ_N - 1);
    const i = Math.min(SUN_N - 2, Math.floor(x));
    const j = Math.min(VIEW_N - 2, Math.floor(y));
    const l = Math.min(AZ_N - 2, Math.floor(z));
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let q = 0; q < 8; q++) {
        const a = q & 1;
        const b = (q >> 1) & 1;
        const d = q >> 2;
        const w = (a ? x - i : 1 - x + i) * (b ? y - j : 1 - y + j) * (d ? z - l : 1 - z + l);
        sum += w * (this.sky[(((l + d) * VIEW_N + j + b) * SUN_N + i + a) * 4 + c] + this.haze[(((l + d) * VIEW_N + j + b) * SUN_N + i + a) * 4 + c] * 0.08);
      }
      out[c] = sum;
    }
    return out;
  }

  /** Colour and strength of sunlight arriving at a height (km), on the same scale as the sky. */
  sunlight(altitude: number, height: number, out: Rgb): Rgb {
    this.transmittance(height, Math.sin((altitude * Math.PI) / 180), out);
    const x = sunCoord(altitude) * (SUN_N - 1);
    const i = Math.min(SUN_N - 2, Math.floor(x));
    const gain = this.gain[i] * (1 - x + i) + this.gain[i + 1] * (x - i);
    for (let c = 0; c < 3; c++) out[c] *= gain;
    return out;
  }
}
