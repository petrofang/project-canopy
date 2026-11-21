import { litmusColor } from '../sim/Diagnostics';
import type { Tile } from '../sim/Types';

export type OverlayMode = 'none' | 'temp' | 'do' | 'turbidity' | 'ph' | 'moisture';

export interface OverlayDef {
  id: Exclude<OverlayMode, 'none'>;
  label: string;
  unit: string;
  min: number;
  max: number;
  stops: string[];
  /** Returns the metric for a tile, or null when it doesn't apply (e.g. pH on water). */
  value: (tile: Tile) => number | null;
}

export const OVERLAYS: OverlayDef[] = [
  {
    id: 'temp',
    label: 'Water temp',
    unit: '°C',
    min: 10,
    max: 28,
    stops: ['#2c4f8a', '#4d8fb5', '#9fc7c2', '#e8c77a', '#d4703c', '#a8322a'],
    value: (t) => t.water?.tempC ?? null,
  },
  {
    id: 'do',
    label: 'Dissolved O₂',
    unit: 'mg/L',
    min: 3,
    max: 11,
    stops: ['#8c2d22', '#c96a3a', '#d9b25a', '#7fae6a', '#3f8f88', '#2c5f8a'],
    value: (t) => t.water?.dissolvedOxygen ?? null,
  },
  {
    id: 'turbidity',
    label: 'Turbidity',
    unit: '',
    min: 0,
    max: 0.7,
    stops: ['#3b7f9a', '#6f9c8a', '#a89a62', '#8a6a3a', '#5a3f22'],
    value: (t) => t.water?.turbidity ?? null,
  },
  {
    id: 'ph',
    label: 'Soil pH',
    unit: '',
    min: 4,
    max: 8.5,
    stops: [4, 5, 6, 7, 8, 8.5].map(litmusColor),
    value: (t) => (t.water ? null : t.soil.ph),
  },
  {
    id: 'moisture',
    label: 'Soil moisture',
    unit: '%',
    min: 0,
    max: 1,
    stops: ['#b08a5a', '#a59a6a', '#7f9a7a', '#4f8a96', '#2f5f8a'],
    value: (t) => (t.water ? null : t.soil.moisture),
  },
];

function parse(c: string): [number, number, number] {
  if (c.startsWith('#')) {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = c.match(/\d+/g)!.map(Number);
  return [m[0], m[1], m[2]];
}

/** Samples a ramp at t ∈ [0, 1], returning sRGB components 0–1. */
export function sampleRamp(stops: string[], t: number): [number, number, number] {
  const v = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(v));
  const f = v - i;
  const a = parse(stops[i]);
  const b = parse(stops[i + 1]);
  return [0, 1, 2].map((k) => (a[k] + (b[k] - a[k]) * f) / 255) as [number, number, number];
}

export function overlayColor(def: OverlayDef, tile: Tile): [number, number, number] | null {
  const v = def.value(tile);
  if (v === null) return null;
  return sampleRamp(def.stops, (v - def.min) / (def.max - def.min));
}
