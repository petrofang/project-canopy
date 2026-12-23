/**
 * The player's trail cameras and what they have brought home: where each hung and for how long, the pictures,
 * what the player made of them, and what a season of pictures adds up to. Pure state, saved with the game.
 */
import type { FaunaRecord, Observable } from './types';
import { bearingTo, turn } from './Bearing';
import {
  CARD_FRAMES, LENS, hourOf, lessons, pointInView, readSite, rollHour,
  type Card, type CamWorld, type EmptyCause, type Frame, type Mount, type Weathering,
} from './TrailCam';

/** Species named from pictures before the spare camera turns up. */
export const SPARE_AFTER = 5;
const MAX_PICTURES = 260;
const VERSION = 1;

export interface Deployment extends Card {
  id: number;
  /** Which of the player's cameras: 0 is Maren's, 1 the spare. */
  camera: number;
  tree: { x: number; z: number };
  /** Where it hangs, in words. */
  place: string;
  /** Game hours when it was strapped up, and taken down (null while it hangs). */
  from: number;
  until: number | null;
  /** Next whole hour still to be lived through. */
  next: number;
  /** Pictures on the card not yet looked at. */
  frames: Frame[];
  empties: number;
  /** Hours lost with the card full. */
  full: number;
}

export interface Picture {
  /** Deployment it came from. */
  from: number;
  frame: Frame;
  /** What the player has made of it, once they have it right. */
  named: string | null;
  /** Glued into the logbook. */
  pasted: boolean;
}

/** An animal in a photograph, for whoever helps the player to work out what it is. */
export interface PhotoSubject extends Observable {
  kind: 'fauna';
  distanceM: number;
  /** The side of it that shows. */
  side: 'left' | 'right' | 'front' | 'back';
  /** 0 – 1 share of its length inside the picture. */
  inFrame: number;
  /** Taken by infrared: no colour. */
  night: boolean;
  /** Smeared by its own speed. */
  blurred: boolean;
  /** The picture itself, once developed. */
  image?: string;
}

export interface CardReading {
  deployment: Deployment;
  pictures: Picture[];
  lessons: string[];
  /** Whole days since the last look. */
  days: number;
}

export interface Occupancy {
  /** Places tried, and those where it was named. */
  tried: number;
  found: number;
  nights: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round = (v: number, n = 100) => Math.round(v * n) / n;

export class TrailCamBook {
  deployments: Deployment[] = [];
  pictures: Picture[] = [];
  seed = 1;
  /** The spare from the station trunk has turned up. */
  spare = false;

  /** Cameras hanging in the woods. */
  get hanging(): Deployment[] {
    return this.deployments.filter((d) => d.until === null);
  }

  /** Number of a camera in the pack, or null if all are out. */
  get inHand(): number | null {
    for (const c of this.spare ? [0, 1] : [0]) if (!this.hanging.some((d) => d.camera === c)) return c;
    return null;
  }

  get album(): Picture[] {
    return this.pictures.filter((p) => p.frame.species);
  }

  deployment(id: number): Deployment | undefined {
    return this.deployments.find((d) => d.id === id);
  }

  strap(mount: Mount, tree: { x: number; z: number }, place: string, at: number, world: CamWorld, weather: Weathering): Deployment | null {
    const camera = this.inHand;
    if (camera === null) return null;
    const id = 1 + Math.max(0, ...this.deployments.map((d) => d.id));
    const d: Deployment = {
      id, camera, tree, place, mount,
      seed: (Math.imul(this.seed, 2654435761) ^ (id * 7919)) >>> 0,
      site: readSite(mount, world),
      from: at, until: null, next: Math.ceil(at), empties: 0, full: 0,
      // It always takes one of the ground in front as it wakes, which is the way to check its aim.
      frames: [{ id: 0, at, tempC: weather.tempC, sky: weather.sky, species: null, cause: 'setup', seed: id }],
    };
    this.deployments.push(d);
    return d;
  }

  takeDown(id: number, at: number): void {
    const d = this.deployment(id);
    if (d && d.until === null) d.until = at;
  }

  /** Lives through every whole hour up to now. `present` says whether the player was close by, 0 – 1. */
  advance(at: number, records: readonly FaunaRecord[], world: CamWorld, weatherAt: (at: number) => Weathering, present: (d: Deployment, at: number) => number): void {
    for (const d of this.hanging) {
      // A reloaded or altered clock may run backwards; begin again from there.
      if (at < d.next - 1.5) d.next = Math.ceil(at);
      for (; d.next + 1 <= at; d.next++) {
        if (d.frames.length >= CARD_FRAMES) {
          d.full++;
          continue;
        }
        const crowd = present(d, d.next);
        const frames = rollHour(d, d.next, records, weatherAt(d.next + 0.5), world);
        for (const f of frames) {
          // A person near by keeps wild things off, but not the grass.
          if ((f.species || f.cause === 'gone') && (f.seed % 1000) / 1000 < crowd) continue;
          if (d.frames.length < CARD_FRAMES) d.frames.push(f);
        }
      }
    }
  }

  /** Takes what is on the card. Empty pictures from earlier cards are thrown away. */
  collect(id: number, at: number): CardReading | null {
    const d = this.deployment(id);
    if (!d) return null;
    this.discardEmpties();
    const pictures = d.frames.map((frame): Picture => ({ from: d.id, frame, named: null, pasted: false }));
    const since = d.frames[0]?.at ?? d.from;
    const days = Math.max(0, (at - since) / 24);
    const reading = { deployment: d, pictures, lessons: lessons(d.frames, d, days), days };
    d.empties += d.frames.filter((f) => !f.species && f.cause !== 'setup').length;
    d.frames = [];
    this.pictures.push(...pictures);
    this.trim();
    return reading;
  }

  discardEmpties(): void {
    this.pictures = this.pictures.filter((p) => p.frame.species);
  }

  /** Keeps the album to a size a save can carry; pasted and rare pictures go last. */
  private trim(): void {
    if (this.pictures.length <= MAX_PICTURES) return;
    const often = new Map<string, number>();
    for (const p of this.pictures) often.set(p.frame.species ?? '', (often.get(p.frame.species ?? '') ?? 0) + 1);
    const worth = (p: Picture) => (p.pasted ? 1e6 : 0) + (p.frame.species ? 1000 / often.get(p.frame.species)! : 0) + p.frame.at * 1e-3;
    const cut = [...this.pictures].sort((a, b) => worth(a) - worth(b)).slice(0, this.pictures.length - MAX_PICTURES);
    this.pictures = this.pictures.filter((p) => !cut.includes(p));
  }

  /** Records what the player says it is. Right answers carry over to the other pictures of the same visit. */
  name(p: Picture, id: string): boolean {
    if (p.frame.species !== id) return false;
    for (const q of this.pictures) if (q.from === p.from && q.frame.visit === p.frame.visit && q.frame.species === id) q.named = id;
    p.named = id;
    return true;
  }

  /** Species named so far, most often seen first. */
  get named(): string[] {
    const visits = new Map<string, Set<string>>();
    for (const p of this.pictures) {
      if (!p.named) continue;
      if (!visits.has(p.named)) visits.set(p.named, new Set());
      visits.get(p.named)!.add(`${p.from}:${p.frame.visit}`);
    }
    return [...visits].sort((a, b) => b[1].size - a[1].size).map(([id]) => id);
  }

  /** Visits in each hour of the day, counting each animal's stay once. */
  activity(id: string): number[] {
    const hours = new Array<number>(24).fill(0);
    const counted = new Set<string>();
    for (const p of this.pictures) {
      const key = `${p.from}:${p.frame.visit}`;
      if (p.named !== id || counted.has(key)) continue;
      counted.add(key);
      hours[Math.floor(hourOf(p.frame.at)) % 24]++;
    }
    return hours;
  }

  occupancy(id: string, now: number): Occupancy {
    // A camera moved a few steps is still the same place.
    const places: Array<{ x: number; z: number; found: boolean; nights: number }> = [];
    for (const d of this.deployments) {
      const nights = ((d.until ?? now) - d.from) / 24;
      if (nights < 0.5) continue;
      const found = this.pictures.some((p) => p.from === d.id && p.named === id);
      const near = places.find((q) => Math.hypot(q.x - d.mount.x, q.z - d.mount.z) < 40);
      if (near) {
        near.found ||= found;
        near.nights += nights;
      } else places.push({ x: d.mount.x, z: d.mount.z, found, nights });
    }
    return { tried: places.length, found: places.filter((p) => p.found).length, nights: Math.round(places.reduce((n, p) => n + p.nights, 0)) };
  }

  /** The player has learned enough from pictures to deserve a second camera. True only when it first turns up. */
  findSpare(): boolean {
    if (this.spare || this.named.length < SPARE_AFTER) return false;
    this.spare = true;
    return true;
  }

  reset(seed: number): void {
    this.deployments = [];
    this.pictures = [];
    this.spare = false;
    this.seed = seed >>> 0 || 1;
  }

  serialize(): string {
    const frame = (f: Frame): Frame => ({ ...f, at: round(f.at, 1000), tempC: round(f.tempC, 10), ...(f.distance === undefined ? {} : { distance: round(f.distance), off: round(f.off!), facing: Math.round(f.facing!), speed: round(f.speed ?? 0) }) });
    const used = new Set(this.pictures.map((p) => p.from));
    return JSON.stringify({
      version: VERSION,
      seed: this.seed,
      spare: this.spare,
      deployments: this.deployments.map(({ site: _site, ...d }) => ({ ...d, frames: d.frames.map(frame) })).filter((d) => d.until === null || used.has(d.id) || d.until - d.from > 12),
      pictures: this.pictures.map((p) => ({ ...p, frame: frame(p.frame) })),
    });
  }

  /** Restores a save. Damaged parts are dropped rather than guessed at. */
  load(saved: string | null | undefined, world: CamWorld, freshSeed: number): void {
    this.reset(freshSeed);
    let raw: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(saved ?? '{}');
      if (isObject(parsed)) raw = parsed;
    } catch {
      return;
    }
    if (num(raw.seed)) this.seed = raw.seed;
    this.spare = raw.spare === true;
    const frameOk = (f: unknown): f is Frame => isObject(f) && num(f.id) && num(f.at) && num(f.tempC) && num(f.seed) && (f.species === null || (typeof f.species === 'string' && num(f.distance) && num(f.off) && num(f.facing)));
    for (const d of Array.isArray(raw.deployments) ? raw.deployments : []) {
      if (!isObject(d) || !isObject(d.mount) || !isObject(d.tree) || ![d.id, d.seed, d.from, d.next, d.mount.x, d.mount.y, d.mount.z, d.mount.heading, d.mount.tilt, d.mount.height, d.tree.x, d.tree.z].every(num)) continue;
      const kept = d as unknown as Deployment;
      this.deployments.push({ ...kept, until: num(d.until) ? d.until : null, camera: d.camera === 1 ? 1 : 0, empties: num(d.empties) ? d.empties : 0, full: num(d.full) ? d.full : 0, place: String(d.place ?? ''), frames: (Array.isArray(d.frames) ? d.frames : []).filter(frameOk), site: readSite(kept.mount, world) });
    }
    for (const p of Array.isArray(raw.pictures) ? raw.pictures : []) {
      if (!isObject(p) || !frameOk(p.frame) || !this.deployment(p.from as number)) continue;
      this.pictures.push({ from: p.from as number, frame: p.frame, named: typeof p.named === 'string' ? p.named : null, pasted: p.pasted === true });
    }
  }
}

/** Describes the animal in a picture without giving its name away in anything but `id`. */
export function photoSubject(d: Pick<Deployment, 'mount'>, f: Frame, record: FaunaRecord, night: boolean, heightAt: (x: number, z: number) => number): PhotoSubject {
  const { x, z } = pointInView(d.mount, f.distance ?? 4, f.off ?? 0);
  const facing = f.facing ?? 0;
  const length = record.lengthCm / 100;
  // Which way it is turned, seen from the lens: 0 looks straight back at it, positive shows its left side.
  const seen = turn(bearingTo(x, z, d.mount.x, d.mount.z), facing);
  const half = (Math.atan2((length / 2) * Math.abs(Math.sin((seen * Math.PI) / 180)), f.distance ?? 4) * 180) / Math.PI;
  const beyond = Math.abs(f.off ?? 0) + half - LENS.across / 2;
  return {
    kind: 'fauna',
    id: record.id,
    x, y: heightAt(x, z) + length * 0.3, z,
    radius: Math.max(0.05, length * 0.5),
    state: f.pose === 'forage' ? 'feeding' : f.pose === 'swim' ? 'swimming' : f.pose === 'run' ? 'running' : f.pose === 'walk' ? 'walking' : f.pose === 'alert' ? 'watching' : 'standing',
    awareness: 0,
    facing: { x: Math.sin((facing * Math.PI) / 180), z: -Math.cos((facing * Math.PI) / 180) },
    distanceM: f.distance ?? 4,
    side: Math.abs(seen) < 35 ? 'front' : Math.abs(seen) > 145 ? 'back' : seen > 0 ? 'left' : 'right',
    inFrame: Math.max(0, Math.min(1, 1 - beyond / Math.max(1, half * 2))),
    night,
    blurred: (f.speed ?? 0) > (night ? 1.2 : 4),
  };
}

export const EMPTY_TEXT: Record<EmptyCause, string> = {
  grass: 'Nothing but warm grass, stirring in the wind.',
  sun: 'The low sun, straight into the lens.',
  gone: 'Nobody here. Something was, a moment ago.',
  stray: 'Nothing. A gust, or a falling leaf.',
  setup: 'The ground in front of it, as you left it. This is what it can see.',
};
