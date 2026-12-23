import type { FaunaRecord, Observable, WeatherNow, WorldQuery } from '../../nature/types';
import { Rng } from '../../sim/Rng';
import { createAnimal, prepareAnimal, type Animal } from './AnimalModels';
import type { FaunaContext } from './FaunaBrain';
import * as THREE from 'three/webgpu';

/**
 * Animals that belong to country beyond the valley: heard from far off, or seen crossing it. A loon needs a long
 * run over open water to take off, so no pond here can hold one; what reaches the valley is its voice from the
 * big lake over the hills, and now and then the bird itself, hurrying over between lakes and calling as it goes.
 */

/** Where a sound comes from beyond the hills: bearing (degrees true) and the ways it is told. */
interface Voice {
  id: string;
  bearing: number;
  /** Seconds between calls while it is about. */
  every: [number, number];
  /** Loudness on a still night (0 – 1), before distance. */
  volume: number;
}

const FAR: readonly Voice[] = [
  { id: 'common_loon', bearing: 118, every: [70, 210], volume: 0.8 },
  { id: 'coyote', bearing: 305, every: [150, 420], volume: 0.75 },
];

/** How far off (m) a voice from outside is placed: enough to dull it. The lake itself is a mile or more beyond. */
const FAR_OFF = 90;

/** Seconds between crossings, counted only while a loon might fly. */
const CROSSING: [number, number] = [260, 700];
/** Loons fly fast and straight, on quick stiff beats. */
const SPEED = 28;
const REACH = 340;
const HEIGHT: [number, number] = [42, 85];

type Heard = (record: FaunaRecord, position: { x: number; y: number; z: number }, volume: number) => void;

interface Flight {
  animal: Animal;
  dx: number;
  dz: number;
  /** Metres still to go. */
  left: number;
  callIn: number;
  called: number;
}

export class Passage {
  readonly group = new THREE.Group();
  /** Same contract as FaunaDirector.onCall. */
  onCall: Heard | null = null;

  private readonly byId: Map<string, FaunaRecord>;
  private readonly world: Pick<WorldQuery, 'heightAt'>;
  private readonly rng: Rng;
  private readonly waits: number[];
  private crossing: number;
  private flight: Flight | null = null;
  private time = 0;

  constructor(records: readonly FaunaRecord[], world: Pick<WorldQuery, 'heightAt'>, seed = 7_311) {
    this.group.name = 'passage';
    this.byId = new Map(records.map((r) => [r.id, r]));
    this.world = world;
    this.rng = new Rng(seed);
    this.waits = FAR.map((v) => this.between(v.every) * 0.5);
    this.crossing = this.between(CROSSING) * 0.6;
  }

  private between([a, b]: readonly [number, number]): number {
    return a + (b - a) * this.rng.next();
  }

  /** Builds the bird ahead of need, so its first crossing costs nothing. */
  prewarm(season: FaunaContext['season']): void {
    const loon = this.byId.get('common_loon');
    if (loon) prepareAnimal(loon, season);
  }

  private about(r: FaunaRecord | undefined, ctx: FaunaContext): r is FaunaRecord {
    return !!r && r.seasons.includes(ctx.season) && r.active.includes(ctx.dayPart);
  }

  update(dt: number, ctx: FaunaContext, weather?: Pick<WeatherNow, 'windMs' | 'rain'>): void {
    this.time += dt;
    // Rain and wind drown a sound that has come a mile.
    const noise = Math.min(1, (weather ? weather.rain + weather.windMs / 12 : 0) + Number(ctx.storm));
    FAR.forEach((v, i) => {
      const r = this.byId.get(v.id);
      if (!this.about(r, ctx) || (v.id === 'coyote' && ctx.dayPart === 'day')) return;
      this.waits[i] -= dt;
      if (this.waits[i] > 0) return;
      this.waits[i] = this.between(v.every);
      const volume = v.volume * (1 - noise) * (ctx.dayPart === 'night' ? 1 : 0.75) * (0.7 + 0.3 * this.rng.next());
      if (volume < 0.08) return;
      const a = ((v.bearing + (this.rng.next() - 0.5) * 14) * Math.PI) / 180;
      this.onCall?.(r, { x: ctx.x + Math.sin(a) * FAR_OFF, y: ctx.y + 6, z: ctx.z - Math.cos(a) * FAR_OFF }, volume);
    });

    const loon = this.byId.get('common_loon');
    if (this.flight) this.fly(this.flight, loon!, dt, ctx);
    else if (this.about(loon, ctx) && ctx.dayPart !== 'night' && noise < 0.5) {
      this.crossing -= dt;
      if (this.crossing <= 0) this.launch(ctx);
    }
  }

  /** Sends a loon over now; also for tests and photographs. */
  launch(ctx: Pick<FaunaContext, 'x' | 'z' | 'season'>): boolean {
    const loon = this.byId.get('common_loon');
    this.crossing = this.between(CROSSING);
    if (!loon || this.flight) return false;
    const animal = createAnimal(loon, { season: ctx.season, seed: this.rng.next() * 50 });
    // From one lake to the other, passing within easy sight but seldom straight overhead.
    const way = ((this.rng.next() < 0.5 ? 118 : 298) + (this.rng.next() - 0.5) * 30) * (Math.PI / 180);
    const dx = Math.sin(way);
    const dz = -Math.cos(way);
    const side = (this.rng.next() < 0.5 ? -1 : 1) * this.between([15, 55]);
    const x = ctx.x - dx * REACH - dz * side;
    const z = ctx.z - dz * REACH + dx * side;
    animal.object.position.set(x, this.world.heightAt(ctx.x, ctx.z) + this.between(HEIGHT), z);
    animal.object.rotation.y = Math.atan2(dx, dz);
    this.group.add(animal.object);
    this.flight = { animal, dx, dz, left: REACH * 2, callIn: 1.5, called: 0 };
    return true;
  }

  private fly(f: Flight, loon: FaunaRecord, dt: number, ctx: FaunaContext): void {
    const p = f.animal.object.position;
    p.x += f.dx * SPEED * dt;
    p.z += f.dz * SPEED * dt;
    f.left -= SPEED * dt;
    f.animal.animate('fly', this.time, dt, SPEED);
    f.callIn -= dt;
    f.called = Math.max(0, f.called - dt);
    if (f.callIn <= 0) {
      f.callIn = this.between([4, 8]);
      f.called = 2.6;
      const d = Math.hypot(p.x - ctx.x, p.y - ctx.y, p.z - ctx.z);
      this.onCall?.(loon, { x: p.x, y: p.y, z: p.z }, Math.max(0.04, 1 - d / 420) ** 1.4 * 0.8);
    }
    if (f.left > 0) return;
    f.animal.dispose();
    this.flight = null;
  }

  /** The bird in the air, if there is one. */
  observables(): Observable[] {
    if (!this.flight) return [];
    const { animal, dx, dz, called } = this.flight;
    const { x, y, z } = animal.object.position;
    return [{ kind: 'fauna', id: 'common_loon', x, y, z, radius: 0.48, state: called > 0 ? 'calling' : 'in flight', facing: { x: dx, z: dz } }];
  }

  dispose(): void {
    this.flight?.animal.dispose();
    this.flight = null;
    this.group.removeFromParent();
  }
}
