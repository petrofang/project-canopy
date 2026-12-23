/**
 * Turns light into trail-camera pictures: a cheap sensor by day, and by night the flat grey world of infrared
 * lamps, where leaves shine, coats lose their colour and eyes throw the light straight back. Works on plain
 * arrays of linear light; no three.js.
 */
import { calendarDate, moonElongation } from '../sky/Astronomy';
import { rnd } from '../nature/noise';

/** Size of the picture between its two black strips, and the height of a strip. */
export const FILM = { width: 720, height: 506, strip: 22 };

export interface Exposure {
  width: number;
  height: number;
  /** Linear RGB, row by row from the top. */
  light: Float32Array;
}

let half: Float32Array | null = null;
/** Every 16-bit float, decoded once. */
function halfTable(): Float32Array {
  if (half) return half;
  half = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const e = (h >> 10) & 31;
    const m = h & 1023;
    const v = e === 0 ? m * 2 ** -24 : e === 31 ? (m ? 0 : 65504) : (1 + m / 1024) * 2 ** (e - 15);
    half[h] = h & 0x8000 ? -v : v;
  }
  return half;
}

/** Adds one reading of a half-float RGBA target to an exposure; lip where rows come from the bottom up. */
export function addReading(into: Exposure, pixels: Uint16Array, weight: number, flip: boolean): void {
  const { width, height, light } = into;
  const table = halfTable();
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    let p = (flip ? height - 1 - y : y) * stride;
    let q = y * width * 3;
    for (let x = 0; x < width; x++, p += 4, q += 3) {
      light[q] += Math.max(0, table[pixels[p]]) * weight;
      light[q + 1] += Math.max(0, table[pixels[p + 1]]) * weight;
      light[q + 2] += Math.max(0, table[pixels[p + 2]]) * weight;
    }
  }
}

/** Box blur, twice over, of one channel. */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = src;
  for (let pass = 0; pass < 2; pass++) {
    const across = new Float32Array(a.length);
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        across[y * w + x] = sum / (2 * r + 1);
        sum += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
      }
    }
    const down = new Float32Array(a.length);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += across[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        down[y * w + x] = sum / (2 * r + 1);
        sum += across[Math.min(h - 1, y + r + 1) * w + x] - across[Math.max(0, y - r) * w + x];
      }
    }
    a = down;
  }
  return a;
}

function percentile(v: Float32Array, share: number): number {
  const sample: number[] = [];
  for (let i = 0; i < v.length; i += 37) sample.push(v[i]);
  sample.sort((a, b) => a - b);
  return sample[Math.floor(share * (sample.length - 1))];
}

/** Fast repeatable noise, roughly normal. */
function grain(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  const one = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  return () => one() + one() + one() - 1.5;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const EYE_LIGHT = 40;
/** Radiance given to eyes in the scene, far above anything the lamps light. */
export const EYE_RADIANCE = 400;

export interface Look {
  seed: number;
  /** Falling rain, snow or fog, which the lamps light up close to the lens. */
  sky: string;
}

/** Infrared: one grey channel, lit from beside the lens. */
export function developNight(e: Exposure, look: Look): ImageData {
  const { width: w, height: h, light } = e;
  const n = w * h;
  const ir = new Float32Array(n);
  const eyes = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const v = ((y + 0.5) / h) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const r = light[i * 3];
      const g = light[i * 3 + 1];
      const b = light[i * 3 + 2];
      if (r > EYE_LIGHT) {
        eyes[i] = Math.min(1, r / EYE_RADIANCE);
        continue;
      }
      const u = ((x + 0.5) / w) * 2 - 1;
      // The lamps throw a round pool of light, stronger in the middle.
      const beam = 1 / (1 + (u * u * 0.75 + (v - 0.1) * (v - 0.1) * 0.6) ** 1.5 * 1.5);
      // Living leaves reflect near infrared strongly; dyes and pigments that look dark hardly matter to it.
      ir[i] = (r * 1.05 + g * 0.85 + b * 0.25 + Math.max(0, g - Math.max(r, b)) * 3.2) * beam;
    }
  }
  // The camera sets its gain by the whole scene, but there is only so much light to amplify.
  const level = percentile(ir, 0.9);
  const gain = Math.min(1.05 / Math.max(1e-5, level), 9);
  const soft = blur(ir, w, h, 1);
  const veil = blur(ir, w, h, 38);
  const flare = blur(eyes, w, h, 5);
  const core = blur(eyes, w, h, 1);
  const noise = grain(look.seed + 11);
  const image = new ImageData(w, h);
  const out = image.data;
  const fog = look.sky === 'fog' ? 0.22 : look.sky === 'rain' || look.sky === 'thunderstorm' ? 0.05 : 0;
  let carry = 0;
  for (let y = 0; y < h; y++) {
    const band = noise() * 0.006;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const crisp = Math.min(3, Math.max(-3, (ir[i] - soft[i]) / (soft[i] + 0.02 / gain)));
      const lit = soft[i] * gain * (1 + 0.75 * crisp) + veil[i] * gain * 0.09 + fog;
      // A long shoulder: things near the lens bleach, but keep a little of their grain.
      const film = lit / (lit + 0.95);
      const v = 0.105 + 0.92 * film ** 0.72 + 0.05 * crisp * film;
      carry = carry * 0.35 + noise() * 0.65;
      const speck = carry * (0.07 - 0.04 * film) + band;
      const eye = Math.min(1, core[i] * 5) + Math.min(0.3, flare[i] * 5);
      const c = clamp(v + speck + eye) * 255;
      out[i * 4] = c;
      out[i * 4 + 1] = c;
      out[i * 4 + 2] = c * 0.995;
      out[i * 4 + 3] = 255;
    }
  }
  return image;
}

/** Daylight through a small plastic lens: a little flat, a little cold, blown out where the sky shows. */
export function developDay(e: Exposure, look: Look, dim: number): ImageData {
  const { width: w, height: h, light } = e;
  const n = w * h;
  const luma = new Float32Array(n);
  let logs = 0;
  for (let i = 0; i < n; i++) {
    luma[i] = light[i * 3] * 0.2126 + light[i * 3 + 1] * 0.7152 + light[i * 3 + 2] * 0.0722;
    logs += Math.log(1e-3 + luma[i]);
  }
  const gain = Math.min(0.135 / Math.exp(logs / n), 60);
  const soft = blur(luma, w, h, 1);
  const veil = blur(luma, w, h, 30);
  const noise = grain(look.seed + 5);
  const image = new ImageData(w, h);
  const out = image.data;
  // Cheap sensors lose colour as the light goes.
  const colour = 0.7 - 0.3 * dim;
  const rough = 0.018 + 0.04 * dim;
  const tone = (v: number) => {
    const x = Math.max(0, v);
    // Filmic middle with a hard white end.
    return clamp(((x * (2.4 * x + 0.03)) / (x * (2.25 * x + 0.6) + 0.14)) ** (1 / 2.05) * 1.03);
  };
  const cast = [0.985, 0.975, 1.07];
  let carry = 0;
  for (let y = 0; y < h; y++) {
    const v = ((y + 0.5) / h) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const u = ((x + 0.5) / w) * 2 - 1;
      const corner = 1 - 0.2 * Math.min(1, ((u * u + v * v) / 1.7) ** 1.6);
      // Soft focus, then the camera's own over-sharpening.
      const sharp = (soft[i] + (luma[i] - soft[i]) * 1.25) / Math.max(1e-4, luma[i]);
      const haze = Math.min(1.2, veil[i] * gain) * 0.022;
      carry = carry * 0.4 + noise() * 0.6;
      const l = luma[i];
      for (let k = 0; k < 3; k++) {
        const c = l + (light[i * 3 + k] - l) * colour;
        out[i * 4 + k] = clamp(tone(Math.max(0, c * sharp) * gain * cast[k] * corner + haze) + carry * rough + noise() * rough * 0.45) * 255;
      }
      out[i * 4 + 3] = 255;
    }
  }
  return image;
}

/** Drops and flakes near the lens, bright in the lamps by night. */
export function drawWeather(g: CanvasRenderingContext2D, sky: string, night: boolean, seed: number): void {
  const { width: w, height: h } = FILM;
  const snow = sky === 'snow';
  if (!snow && sky !== 'rain' && sky !== 'thunderstorm' && sky !== 'freezing_rain') return;
  g.save();
  for (let k = 0; k < (snow ? 90 : 60); k++) {
    const x = rnd(seed + k * 3.7) * w;
    const y = rnd(seed + k * 5.9 + 1) * h;
    const near = rnd(seed + k * 7.3 + 2) ** 3;
    g.globalAlpha = (night ? 0.5 : 0.22) * (1 - near * 0.75);
    if (snow) {
      const r = 1 + near * 13;
      const spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, '#fff');
      spot.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = spot;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    } else {
      g.strokeStyle = night ? '#e8e8e8' : '#c4c9cc';
      g.lineWidth = 0.7 + near * 3;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 2 + near * 4, y + 14 + near * 60);
      g.stroke();
    }
  }
  g.restore();
}

export interface Stamp {
  /** Day and hour since the first dawn, as days. */
  yearDay: number;
  hour: number;
  tempC: number;
  /** Place in its burst. */
  shot: [number, number];
  name: string;
}

/** The camera's own record of the moment, in the strips above and below the picture. */
export function drawStamp(g: CanvasRenderingContext2D, s: Stamp): void {
  const { width: w, height: h, strip } = FILM;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, strip);
  g.fillRect(0, h + strip, w, strip);
  g.fillStyle = '#f4f4f4';
  g.font = 'bold 15px "Lucida Console", Consolas, monospace';
  g.textBaseline = 'middle';
  const { month, day } = calendarDate(s.yearDay);
  const seconds = Math.floor((s.hour * 3600) % 60);
  const two = (v: number) => String(v).padStart(2, '0');
  const h24 = Math.floor(s.hour) % 24;
  // The year turns over between the seasons of the game, on the last night of December.
  const year = 2026 + Math.floor(s.yearDay / 60) + (month < 3 || (month === 3 && day < 20) ? 1 : 0);
  const y = strip / 2 + 1;
  g.textAlign = 'left';
  g.fillText(`${year}-${two(month)}-${two(day)}  ${h24 % 12 || 12}:${two(Math.floor((s.hour % 1) * 60))}:${two(seconds)} ${h24 < 12 ? 'AM' : 'PM'}`, 10, y);
  g.fillText(`M ${s.shot[0]}/${s.shot[1]}`, w * 0.44, y);
  g.textAlign = 'right';
  g.fillText(`${Math.round(s.tempC * 1.8 + 32)}°F ${Math.round(s.tempC)}°C`, w - 10, y);
  drawMoon(g, w - 150, y - 0.5, 7, moonElongation(s.yearDay));
  g.textAlign = 'left';
  g.fillStyle = '#f4f4f4';
  g.fillText(s.name.toUpperCase(), 10, h + strip + y);
  g.restore();
}

/** The moon as it stood that night: lit from the right while it grows, from the left as it shrinks. */
export function drawMoon(g: CanvasRenderingContext2D, x: number, y: number, r: number, elongation: number, lit = '#f4f4f4', dark = '#000'): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = dark;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  const k = Math.cos((elongation * Math.PI) / 180);
  const growing = elongation < 180;
  g.fillStyle = lit;
  g.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = -Math.PI / 2 + (i / 24) * Math.PI;
    g.lineTo(Math.cos(a) * r * (growing ? 1 : -1), Math.sin(a) * r);
  }
  for (let i = 24; i >= 0; i--) {
    const a = -Math.PI / 2 + (i / 24) * Math.PI;
    g.lineTo(Math.cos(a) * r * k * (growing ? 1 : -1), Math.sin(a) * r);
  }
  g.fill();
  g.strokeStyle = lit;
  g.lineWidth = 1;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}
