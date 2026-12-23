import * as THREE from 'three/webgpu';
import type { Land } from '../../nature/Land';
import type { Observable, WeatherNow } from '../../nature/types';
import type { Season } from '../../sim/Types';
import type { Sounding } from '../../sound/WonderSound';

/** What every moment can see of the world. One object, refilled each frame. */
export interface Stage {
  dt: number;
  /** Seconds since the game began. */
  time: number;
  readonly eye: THREE.Vector3;
  /** Unit view direction. */
  readonly look: THREE.Vector3;
  day: number;
  hour: number;
  season: Season;
  weather: WeatherNow;
  /** 0 – 1, how much of the moment's own hours have passed. */
  progress: number;
  night: number;
  daylight: number;
  golden: number;
  canopy: number;
  crouching: boolean;
  readonly sun: THREE.Vector3;
  readonly moon: THREE.Vector3;
  moonlight: number;
  /** Colour of the haze at the horizon. */
  readonly haze: THREE.Color;
  readonly land: Land;
  /** The field station's hearth. */
  readonly station: THREE.Vector3;
  heightAt(x: number, z: number): number;
  waterAt(x: number, z: number): number | null;
  /** Stream centreline x. */
  axisX(z: number): number;
  distanceToStream(x: number, z: number): number;
  treesNear(x: number, z: number, radius: number): Array<{ x: number; y: number; z: number; height: number; id: string }>;
  /** A ring on the brook. */
  ripple(x: number, z: number, size: number, strength: number): void;
  sound(name: string, x: number, y: number, z: number, volume?: number): Sounding | null;
}

/** One moment of the year on stage. Built once, hidden until its hour. */
export interface Act {
  readonly group: THREE.Object3D;
  begin(stage: Stage): void;
  /** @param strength 0 – 1, already smoothed */
  update(stage: Stage, strength: number): void;
  end(): void;
  /** Where the eye should go; false when there is nothing to see yet. */
  focus(out: THREE.Vector3): boolean;
  /** Shown on the days that follow. */
  linger?(stage: Stage, days: number | null): void;
  observables?(out: Observable[]): void;
}

/** Repeatable random numbers for laying things out. */
export function dice(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

export const turnToward = (from: number, to: number, most: number): number => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};

/** Steepest line (rise over run) to a treetop in each of sixteen directions from a point at eye level. */
export function skyline(stage: Pick<Stage, 'heightAt' | 'treesNear'>, x: number, z: number, reach = 42): number[] {
  const eye = stage.heightAt(x, z) + 1.65;
  const out = Array<number>(16).fill(0);
  for (const t of stage.treesNear(x, z, reach)) {
    const d = Math.max(1, Math.hypot(t.x - x, t.z - z));
    const rise = (t.y + t.height - eye) / d;
    const mid = (Math.atan2(t.z - z, t.x - x) / (Math.PI * 2)) * 16 + 16;
    const half = Math.max(0.5, (Math.atan2(t.height * 0.22, d) / (Math.PI * 2)) * 16);
    for (let k = Math.round(mid - half); k <= Math.round(mid + half); k++) out[k % 16] = Math.max(out[k % 16], rise);
  }
  return out;
}

/** Direction (radians, from +x toward +z) in which most sky shows, leaning toward a favoured one. */
export function openest(line: readonly number[], favour: number): number {
  let best = 0;
  let score = Infinity;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const s = line[k] + (line[(k + 1) % 16] + line[(k + 15) % 16]) * 0.5 - Math.cos(a - favour) * 0.5;
    if (s < score) {
      score = s;
      best = a;
    }
  }
  return best;
}
