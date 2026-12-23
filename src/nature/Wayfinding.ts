/**
 * Finding the way with a compass, by counting paces, and by sun and stars. Pure rules: no rendering, no DOM.
 *
 * All angles are degrees and all bearings run clockwise. "True" bearings are measured from the map's north (−z).
 * "Dial" bearings are what the compass shows: magnetic until its declination screw has been set, true afterwards.
 */
import lessonData from '../data/wayfinding.json';
import { DECLINATION, bearingTo, turn, wrap360 } from './Bearing';
import type { PlaceId } from './Land';

const RAD = Math.PI / 180;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (e0: number, e1: number, v: number) => {
  const t = clamp01((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ needle */

export interface Needle {
  /** True bearing of the red end. */
  angle: number;
  /** Degrees per second, clockwise. */
  rate: number;
}

export interface NeedleForces {
  /** True bearing of the field at this spot, local iron included. */
  north: number;
  /** How fast the compass body is being turned, degrees per second clockwise. */
  turnRate: number;
  /** 0 standing, 1 walking, about 2 running. */
  shake: number;
  /** Degrees the dial is off level beyond what the hand corrects for. */
  tilt: number;
  /** Seconds, to vary the shaking. */
  time: number;
}

/** Undamped swing (radians per second) and damping ratio of a needle in liquid: it settles in two or three seconds. */
const SWING = 3.4;
const DAMPING = 0.45;
/** Share of a turn that the liquid passes on to the needle. */
const LIQUID_DRAG = 0.35;
/** Degrees per second squared by which walking jars it. */
const JOLT = 80;

/** A magnetised needle on its pivot: a damped spring toward the field, dragged by the liquid and jolted by each step. */
export function stepNeedle(n: Needle, dt: number, f: NeedleForces): void {
  // Tilted steeply, the needle rubs on the capsule and is carried round with it.
  const rub = smooth(30, 70, Math.abs(f.tilt));
  const damp = 2 * DAMPING * SWING * (1 + 2.5 * rub);
  const carried = f.turnRate * (LIQUID_DRAG + (1 - LIQUID_DRAG) * rub);
  let t = f.time;
  for (let left = Math.min(dt, 0.25); left > 1e-6; ) {
    const h = Math.min(left, 1 / 120);
    const pull = (-SWING * SWING * Math.sin((n.angle - f.north) * RAD)) / RAD;
    const jolt = JOLT * f.shake * f.shake * (Math.sin(t * 11.3) + 0.8 * Math.sin(t * 7.1 + 1.3) + 0.4 * Math.sin(t * 17.7 + 0.4));
    n.rate += (pull - damp * (n.rate - carried) + jolt) * h;
    n.angle = wrap360(n.angle + n.rate * h);
    t += h;
    left -= h;
  }
}

/** Something of iron, magnetised by the earth's field as all old iron is. */
export interface Iron {
  x: number;
  z: number;
  /** How strongly it bends the field: the cube of the distance (m) at which its own field would equal the earth's. */
  strength: number;
}

export const IRON_STRENGTH = { sugarhouse_ruin: 3, barbed_wire_tree: 0.12 } as const;

/** Degrees (clockwise positive) by which nearby iron pulls the needle off magnetic north. Falls away as the cube of distance. */
export function localAttraction(x: number, z: number, irons: readonly Iron[]): number {
  const mx = Math.sin(DECLINATION * RAD);
  const mz = -Math.cos(DECLINATION * RAD);
  let fx = mx;
  let fz = mz;
  for (const iron of irons) {
    const dx = x - iron.x;
    const dz = z - iron.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 900) continue;
    const k = iron.strength / (d2 + 0.1) ** 1.5;
    const along = (3 * (mx * dx + mz * dz)) / Math.max(d2, 1e-6);
    fx += k * (along * dx - mx);
    fz += k * (along * dz - mz);
  }
  return turn(DECLINATION, bearingTo(0, 0, fx, fz));
}

/* ----------------------------------------------------------- bezel and bearings */

/**
 * The bearing the compass would give for the way it points. `adjustment` is where the declination screw has put
 * the orienting arrow: 0 as it left the factory (magnetic bearings), DECLINATION once set (true bearings).
 */
export const dialReading = (heading: number, needle: number, adjustment: number): number => wrap360(heading - needle + adjustment);

/** How far the holder must still turn (positive: to the right) to bring red into the shed for the bearing on the bezel. */
export const offCourse = (bezel: number, heading: number, needle: number, adjustment: number): number => turn(dialReading(heading, needle, adjustment), bezel);

export const backBearing = (bearing: number): number => wrap360(bearing + 180);

export const dialToTrue = (dial: number, adjustment: number): number => wrap360(dial + DECLINATION - adjustment);
export const trueToDial = (bearing: number, adjustment: number): number => wrap360(bearing - DECLINATION + adjustment);

/** Whether a dial set this way reads true bearings. */
export const readsTrue = (adjustment: number): boolean => Math.abs(turn(adjustment, DECLINATION)) < 0.5;

/** 7 → "007°", as bearings are written. */
export const bearingText = (bearing: number): string => `${String(Math.round(wrap360(bearing)) % 360).padStart(3, '0')}°`;

/* ------------------------------------------------------- pacing and dead reckoning */

/** Double paces the player walks in 100 m at an ordinary walk. Longer strides at a run make the count come up short. */
export const PACES_PER_100M = 80;

export class PaceCounter {
  private steps = 0;

  step(): void {
    this.steps++;
  }

  reset(): void {
    this.steps = 0;
  }

  /** Each time the left foot lands. */
  get doublePaces(): number {
    return this.steps >> 1;
  }

  metres(per100 = PACES_PER_100M): number {
    return (this.doublePaces * 100) / per100;
  }
}

/** Keeps a running position from bearings and paces, and says how far it may be trusted. */
export class DeadReckoning {
  /** Metres east and south of the start. */
  x = 0;
  z = 0;
  travelled = 0;

  leg(trueBearing: number, doublePaces: number, per100 = PACES_PER_100M): void {
    const d = (doublePaces * 100) / per100;
    this.x += Math.sin(trueBearing * RAD) * d;
    this.z -= Math.cos(trueBearing * RAD) * d;
    this.travelled += d;
  }

  get homeBearing(): number {
    return bearingTo(this.x, this.z, 0, 0);
  }

  get homeDistance(): number {
    return Math.hypot(this.x, this.z);
  }

  /** Metres the estimate may be out: about three degrees of bearing and five in a hundred of pacing. */
  get uncertainty(): number {
    return this.travelled * Math.hypot(Math.sin(3 * RAD), 0.05);
  }
}

/* ---------------------------------------------------------------- sun and stars */

/** Where something stands in the sky. */
export interface Direction {
  /** True bearing of the point on the horizon below it. */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
}

/** What can be seen of the sky. Leave out, or null, whatever is hidden or not yet known. */
export interface SkyView {
  /** Local solar hour, 0 – 24. */
  hour: number;
  sun?: Direction | null;
  polaris?: Direction | null;
  /** Orion's belt. */
  orion?: Direction | null;
  /** `lit`: share of the face that is lit, 0 – 1. `tilt`: degrees clockwise that the line through its horns leans from upright. */
  moon?: (Direction & { lit: number; tilt?: number }) | null;
}

export const directionOf = (v: { x: number; y: number; z: number }): Direction => ({
  azimuth: bearingTo(0, 0, v.x, v.z),
  altitude: Math.atan2(v.y, Math.hypot(v.x, v.z)) / RAD,
});

export type NaturalMethod = 'noon_shadow' | 'shadow_stick' | 'watch' | 'polaris' | 'orion' | 'crescent_moon';

export interface DirectionEstimate {
  method: NaturalMethod;
  /** True bearing of what the method would call north. */
  north: number;
  /** Signed error of the method itself right now. */
  error: number;
  /** Further degrees of play in doing it by eye. */
  play: number;
  grade: 'good' | 'fair' | 'rough' | 'misleading';
}

/** Degrees of slop in judging each method by eye. */
const PLAY: Record<NaturalMethod, number> = { noon_shadow: 3, shadow_stick: 4, watch: 5, polaris: 2, orion: 4, crescent_moon: 10 };

function estimate(method: NaturalMethod, north: number): DirectionEstimate {
  const error = turn(0, north);
  const play = PLAY[method];
  const worst = Math.abs(error) + play;
  return { method, north: wrap360(north), error, play, grade: worst <= 6 ? 'good' : worst <= 13 ? 'fair' : worst <= 25 ? 'rough' : 'misleading' };
}

/** The shortest shadow of the day points north. At any other time it points away from the sun, wherever that is. */
export const noonShadow = (sun: Direction): DirectionEstimate => estimate('noon_shadow', sun.azimuth + 180);

/** Marks the tip of a stick's shadow twice; the line from first mark to second runs west to east. */
export function shadowStick(first: Direction, second: Direction): DirectionEstimate {
  const tip = (s: Direction) => {
    const length = 1 / Math.tan(Math.max(1, s.altitude) * RAD);
    return { x: -Math.sin(s.azimuth * RAD) * length, z: Math.cos(s.azimuth * RAD) * length };
  };
  const a = tip(first);
  const b = tip(second);
  return estimate('shadow_stick', bearingTo(a.x, a.z, b.x, b.z) - 90);
}

/** Hour hand to the sun; south lies halfway to twelve. It supposes the sun's bearing changes evenly, which it does not. */
export const watchMethod = (sun: Direction, solarHour: number): DirectionEstimate => estimate('watch', sun.azimuth - 15 * (solarHour - 12) + 180);

export const byPolaris = (star: Direction): DirectionEstimate => estimate('polaris', star.azimuth);

/** The belt rises due east and sets due west; between times it is no guide. Null when it stands too high to tell. */
export function byOrion(belt: Direction): DirectionEstimate | null {
  if (belt.altitude > 25 || belt.altitude < -1) return null;
  return estimate('orion', belt.azimuth < 180 ? belt.azimuth - 90 : belt.azimuth - 270);
}

/** A line through the horns of a crescent, carried down to the horizon, meets it roughly in the south. */
export function byCrescent(moon: Direction & { lit: number; tilt?: number }): DirectionEstimate | null {
  if (moon.lit > 0.6 || moon.lit < 0.02 || moon.altitude < 5) return null;
  return estimate('crescent_moon', moon.azimuth - Math.tan((moon.tilt ?? 0) * RAD) * moon.altitude + 180);
}

/** Every natural method usable at this moment, best first. `later` is the sun's place a quarter of an hour on, for the shadow stick. */
export function naturalMethods(sky: SkyView, later?: Direction): DirectionEstimate[] {
  const out: Array<DirectionEstimate | null> = [];
  const { sun, polaris, orion, moon, hour } = sky;
  if (sun && sun.altitude > 2) {
    if (Math.abs(hour - 12) < 0.75) out.push(noonShadow(sun));
    if (later && sun.altitude > 8) out.push(shadowStick(sun, later));
    out.push(watchMethod(sun, hour));
  }
  if (polaris && polaris.altitude > 3) out.push(byPolaris(polaris));
  if (orion) out.push(byOrion(orion));
  if (moon) out.push(byCrescent(moon));
  return out.filter((e) => e !== null).sort((a, b) => Math.abs(a.error) + a.play - Math.abs(b.error) - b.play);
}

/* ---------------------------------------------------------------------- lessons */

export interface Lesson {
  id: string;
  title: string;
  body: string;
  tryIt: string;
  /** How well this works. */
  truth: string;
  /** 'start', or what the player does to earn it. */
  unlock: string;
  verified: boolean;
  sources: string[];
}

export const LESSONS: readonly Lesson[] = lessonData.lessons;

export interface BearingNote {
  day: number;
  hour: number;
  /** As read from the dial. */
  dial: number;
  reference: 'magnetic' | 'true';
  /** Where the player stood and, if known, what they sighted. */
  from: string;
  toward: string | null;
  x: number;
  z: number;
}

/** The bearing now on the bezel. */
export interface SetBearing {
  dial: number;
  reference: 'magnetic' | 'true';
  /** The same direction as a true bearing, as a map would show it. */
  true: number;
  /** Where it was set. */
  x: number;
  z: number;
}

export type Feat = 'bearing' | 'sun' | 'stars';
const FEATS: readonly Feat[] = ['bearing', 'sun', 'stars'];
const NOTES_KEPT = 40;
/** A bearing this close (degrees) to one already taken today within so many metres is the same one, read again. */
const SAME_BEARING = 4;
const SAME_SPOT = 3;

/** What the player has learned and written down about finding the way. */
export class WayfindingBook {
  /** Where the declination screw stands. */
  adjustment = 0;
  bezel = 0;
  notes: BearingNote[] = [];
  /** The place and day of each first arrival by skill. */
  readonly feats = new Map<Feat, { place: PlaceId; day: number }>();
  private course: { x: number; z: number } | null = null;
  private readonly known = new Set<string>();

  constructor() {
    this.reset();
  }

  private reset(): void {
    this.adjustment = 0;
    this.bezel = 0;
    this.notes = [];
    this.course = null;
    this.feats.clear();
    this.known.clear();
    for (const l of LESSONS) if (l.unlock === 'start') this.known.add(l.id);
  }

  /** Every lesson in order, with whether the player has come to it yet. */
  get lessons(): Array<Lesson & { unlocked: boolean }> {
    return LESSONS.map((l) => ({ ...l, unlocked: this.known.has(l.id) }));
  }

  knows(id: string): boolean {
    return this.known.has(id);
  }

  /** Opens a lesson. Returns it the first time only. */
  learn(id: string): Lesson | null {
    const lesson = LESSONS.find((l) => l.id === id);
    if (!lesson || this.known.has(id)) return null;
    this.known.add(id);
    return lesson;
  }

  get bearing(): SetBearing | null {
    if (!this.course) return null;
    return { dial: this.bezel, reference: readsTrue(this.adjustment) ? 'true' : 'magnetic', true: dialToTrue(this.bezel, this.adjustment), ...this.course };
  }

  /** Puts a dial bearing on the bezel, to be followed from here. */
  setBearing(dial: number, x: number, z: number): void {
    this.bezel = wrap360(dial);
    this.course = { x, z };
  }

  /** Writes a bearing down. One read again from the same spot only corrects the figure, and returns false. */
  write(note: BearingNote): boolean {
    const again = this.notes.findIndex((n) => n.day === note.day && n.reference === note.reference && Math.hypot(n.x - note.x, n.z - note.z) < SAME_SPOT && Math.abs(turn(n.dial, note.dial)) <= SAME_BEARING);
    if (again >= 0) {
      this.notes[again] = { ...note, toward: note.toward ?? this.notes[again].toward };
      return false;
    }
    this.notes.push(note);
    if (this.notes.length > NOTES_KEPT) this.notes.shift();
    return true;
  }

  /** Records a first arrival by skill. False if that has been done before. */
  achieve(feat: Feat, place: PlaceId, day: number): boolean {
    if (this.feats.has(feat)) return false;
    this.feats.set(feat, { place, day });
    return true;
  }

  serialize(): string {
    return JSON.stringify({ version: 1, adjustment: this.adjustment, bezel: this.bezel, course: this.course, notes: this.notes, known: [...this.known], feats: [...this.feats] });
  }

  /** Restores a save; anything missing or damaged is left as at the start. */
  load(saved: string | null | undefined): void {
    this.reset();
    let raw: Record<string, unknown> = {};
    try {
      raw = JSON.parse(saved ?? '{}') ?? {};
    } catch {
      return;
    }
    const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    if (number(raw.adjustment)) this.adjustment = Math.max(-40, Math.min(40, raw.adjustment));
    if (number(raw.bezel)) this.bezel = wrap360(raw.bezel);
    const course = raw.course as { x?: unknown; z?: unknown } | null;
    if (course && number(course.x) && number(course.z)) this.course = { x: course.x, z: course.z };
    if (Array.isArray(raw.notes)) {
      this.notes = (raw.notes as BearingNote[]).filter((n) => n && number(n.dial) && number(n.day) && number(n.hour) && typeof n.from === 'string').slice(-NOTES_KEPT);
    }
    if (Array.isArray(raw.known)) for (const id of raw.known) if (LESSONS.some((l) => l.id === id)) this.known.add(id as string);
    if (Array.isArray(raw.feats)) {
      for (const f of raw.feats as Array<[Feat, { place: PlaceId; day: number }]>) if (Array.isArray(f) && FEATS.includes(f[0]) && f[1]) this.feats.set(f[0], f[1]);
    }
  }
}

/* ------------------------------------------------------- noticing what the player does */

/** One moment of the walk, as the rules below see it. */
export interface Situation {
  x: number;
  z: number;
  heading: number;
  /** Degrees above level. */
  pitch: number;
  speed: number;
  compassUp: boolean;
  /** Degrees still to turn to bring red into the shed, if a bearing is set. */
  off: number | null;
  bearingsTaken: number;
  /** Double paces since the bearing was set. */
  paces: number;
  streamDistance: number;
  sky: SkyView;
  /** Whether the sky shows between the trees. */
  open: boolean;
  /** Local attraction on the needle, degrees. */
  iron: number;
  /** Whether something is already in the logbook. */
  found(id: 'moss' | 'flag_trees' | 'pillow_and_cradle' | 'aligned_deadfalls'): boolean;
}

/** Hands out a lesson when the player does the thing it is about. */
export class Apprenticeship {
  private readonly held = new Map<string, number>();
  private last: { x: number; z: number } | null = null;
  private followed = 0;
  private fromAfar = false;

  /** Forget a walk in progress, as after a jump to somewhere else. */
  restart(): void {
    this.last = null;
    this.followed = 0;
    this.fromAfar = false;
    this.held.clear();
  }

  /** Lessons earned by this moment. May repeat ones already known. */
  update(dt: number, s: Situation): string[] {
    const out: string[] = [];
    /** Something kept up for a while. */
    const hold = (id: string, seconds: number, doing: boolean) => {
      const t = doing ? (this.held.get(id) ?? 0) + dt : 0;
      this.held.set(id, t);
      if (t >= seconds) out.push(id);
    };
    const facing = (d: Direction, wide: number) => Math.abs(turn(s.heading, d.azimuth)) < wide;
    const looksAt = (d: Direction | null | undefined, wide = 14) => !!d && s.open && d.altitude > 0 && facing(d, wide) && s.pitch > d.altitude - 26 && s.pitch < d.altitude + 20;

    hold('red_in_shed', 1, s.compassUp && s.off !== null && Math.abs(s.off) < 5);
    hold('back_bearing', 1.2, s.compassUp && s.off !== null && Math.abs(s.off) > 173);
    hold('local_attraction', 0.8, s.compassUp && Math.abs(s.iron) > 5);
    if (s.bearingsTaken >= 2) out.push('declination');
    if (s.off !== null && s.paces >= PACES_PER_100M) out.push('pacing');

    // Beside the brook for a good way.
    const moved = this.last ? Math.hypot(s.x - this.last.x, s.z - this.last.z) : 0;
    this.last = { x: s.x, z: s.z };
    if (moved > 20) this.followed = 0;
    else if (s.streamDistance < 14) this.followed += moved;
    else if (s.streamDistance > 30) this.followed = 0;
    if (this.followed > 150) out.push('handrail');
    // Coming down to the brook on a bearing from well back.
    if (s.off === null) this.fromAfar = false;
    else if (s.streamDistance > 70) this.fromAfar = true;
    else if (s.streamDistance < 7 && this.fromAfar && s.paces > 60) out.push('aiming_off');

    const { sun, hour } = s.sky;
    const sunny = !!sun && s.open && sun.altitude > 8;
    const nearNoon = Math.abs(hour - 12) < 0.4;
    hold('shadow_stick', 10, sunny && s.speed < 0.2 && s.pitch < -22 && !s.compassUp);
    // Up at the sun, or down at one's own shadow.
    hold('noon_sun', 2, sunny && nearNoon && !s.compassUp && ((facing(sun, 20) && s.pitch > 5) || (Math.abs(turn(s.heading, sun.azimuth)) > 160 && s.pitch < -14)));
    hold('watch', 2, sunny && Math.abs(hour - 12) > 1 && looksAt(sun, 12));
    hold('polaris', 2.5, looksAt(s.sky.polaris));
    hold('orion', 2, !!s.sky.orion && s.sky.orion.altitude < 25 && looksAt(s.sky.orion));
    hold('crescent_moon', 2, !!s.sky.moon && s.sky.moon.lit > 0.02 && s.sky.moon.lit < 0.6 && looksAt(s.sky.moon));
    if (s.found('flag_trees') || s.found('pillow_and_cradle') || s.found('aligned_deadfalls')) out.push('natural_compasses');
    if (s.found('moss')) out.push('moss');
    return out;
  }
}

/** One step of a journey between places. */
export interface TripStep {
  x: number;
  z: number;
  compassUp: boolean;
  /** What stands in the sky to steer by. */
  sky: 'sun' | 'stars' | null;
  streamDistance: number;
}

/**
 * Watches how the player gets from place to place, to notice when they do it by skill: along a bearing, or
 * straight across country with nothing but the sky. It cannot read minds, so it asks for a long, straight walk
 * under an open sky, away from the brook, with the compass put away the whole time.
 */
export class Journey {
  private at: { x: number; z: number } | null = null;
  private course: { x: number; z: number; bearing: number; path: number } | null = null;
  private free = { x: 0, z: 0, path: 0, sun: 0, stars: 0, brook: 0 };
  private inside: PlaceId | null = null;

  /** A bearing (true) is set here. */
  setCourse(x: number, z: number, bearing: number): void {
    this.course = { x, z, bearing, path: 0 };
  }

  restart(): void {
    this.at = null;
    this.course = null;
    this.inside = null;
  }

  private begin(x: number, z: number): void {
    this.free = { x, z, path: 0, sun: 0, stars: 0, brook: 0 };
  }

  /** Call often. `place` is where the player now stands, if anywhere. Returns the skill shown on arriving, if any. */
  step(s: TripStep, place: { id: PlaceId; x: number; z: number; radius: number } | null): Feat | null {
    const moved = this.at ? Math.hypot(s.x - this.at.x, s.z - this.at.z) : Infinity;
    if (moved > 25) {
      this.course = null;
      this.begin(s.x, s.z);
      this.inside = place?.id ?? null;
      this.at = { x: s.x, z: s.z };
      return null;
    }
    this.at = { x: s.x, z: s.z };
    if (this.course) this.course.path += moved;
    if (s.compassUp) this.begin(s.x, s.z);
    this.free.path += moved;
    if (s.sky) this.free[s.sky] += moved;
    if (s.streamDistance < 18) this.free.brook += moved;

    const was = this.inside;
    this.inside = place?.id ?? null;
    if (!place) {
      if (was) this.begin(s.x, s.z);
      return null;
    }
    if (place.id === was) return null;

    const { course, free } = this;
    if (course) {
      const d = Math.hypot(place.x - course.x, place.z - course.z);
      const walked = Math.hypot(s.x - course.x, s.z - course.z);
      const wide = Math.max(7, Math.min(20, (Math.asin(Math.min(1, place.radius / d)) / RAD) * 0.7));
      if (walked > 80 && course.path < walked * 1.4 && Math.abs(turn(course.bearing, bearingTo(course.x, course.z, place.x, place.z))) < wide) {
        this.course = null;
        return 'bearing';
      }
    }
    const net = Math.hypot(s.x - free.x, s.z - free.z);
    if (net > 150 && free.path < net * 1.3 && free.brook < free.path * 0.35) {
      if (free.sun > free.path * 0.5) return 'sun';
      if (free.stars > free.path * 0.5) return 'stars';
    }
    return null;
  }
}
