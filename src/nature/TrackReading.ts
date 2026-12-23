/**
 * Working out who made a mark, the way a tracker does: count the toes, look for claws, measure, and step back
 * to see how the animal was moving. Pure logic over data/tracks.json.
 */
import data from '../data/tracks.json';
import { GAITS, type GaitId, type StampId } from './Gait';
import { rnd } from './noise';

export interface FootRecord {
  stamp: StampId;
  toes: number;
  /** Shortest and longest print, claws included where they show. */
  lengthCm: [number, number];
}

export interface TrackRecord {
  id: string;
  name: string;
  front: FootRecord;
  hind: FootRecord | null;
  /** Whether claws usually show. */
  claws: boolean;
  shape: string;
  usual: GaitId;
  tells: string;
  gait: string;
  notes?: string;
  verified: boolean;
  unchecked: string[];
  sources: string[];
}

export interface SignRecord {
  id: string;
  state: string;
  see: string;
  means: string;
  verified: boolean;
  sources: string[];
}

export const TRACKS = data.tracks as unknown as readonly TrackRecord[];
export const SIGNS = data.sign as readonly SignRecord[];
export const GAIT_WORDS = data.gaits as Record<GaitId, { name: string; words: string }>;
export const trackRecord = (id: string): TrackRecord | undefined => TRACKS.find((t) => t.id === id);
export const signRecord = (id: string, state: string): SignRecord | undefined => SIGNS.find((s) => s.id === id && s.state === state);

/** Every state an Observable of sign can have. An observation of one of these was made by sign. */
export const SIGN_STATES: ReadonlySet<string> = new Set(['tracks', ...SIGNS.map((s) => s.state)]);

/** Makers named in the sign list that have no print of their own here. */
const OTHER_NAMES: Record<string, string> = { barred_owl: 'Barred owl', yellow_bellied_sapsucker: 'Yellow-bellied sapsucker', pileated_woodpecker: 'Pileated woodpecker' };
export const makerName = (id: string): string => trackRecord(id)?.name ?? OTHER_NAMES[id] ?? id.replaceAll('_', ' ');

/** The foot that leaves this stamp. */
export function footOf(t: TrackRecord, stamp?: StampId): FootRecord {
  return t.hind && t.hind.stamp === stamp && t.front.stamp !== stamp ? t.hind : t.front;
}

const middle = (r: readonly [number, number]): number => Math.sqrt(r[0] * r[1]);

/** How easily two makers' prints are mistaken for each other: small is alike. */
function unlike(a: TrackRecord, b: TrackRecord, stamp: StampId | undefined): number {
  const fa = footOf(a, stamp);
  // Compare hind with hind where both have one.
  const fb = fa === a.hind && b.hind ? b.hind : b.front;
  const feet = fa === a.hind && !b.hind ? 1.5 : 0;
  return feet + Math.abs(fa.toes - fb.toes) * 1.1 + (a.shape === b.shape ? 0 : 1) + Math.abs(Math.log(middle(fa.lengthCm) / middle(fb.lengthCm))) * 1.6 + (a.claws === b.claws ? 0 : 0.5) + (a.usual === b.usual ? 0 : 0.4);
}

/** The maker of a print among the animals it is most easily confused with, in an order that gives nothing away. */
export function lookalikes(maker: string, stamp: StampId | undefined, count = 6): TrackRecord[] {
  const t = trackRecord(maker);
  if (!t) return [];
  const others = TRACKS.filter((o) => o !== t).sort((a, b) => unlike(t, a, stamp) - unlike(t, b, stamp)).slice(0, count - 1);
  return [t, ...others].sort((a, b) => a.name.localeCompare(b.name));
}

/** Who else might have left a sign like this: makers of the same sort of thing first. */
export function suspects(maker: string, state: string, seed: number, count = 4): string[] {
  const rank = (s: SignRecord): number => (s.state === state ? 0 : 1) + rnd(seed + s.see.length) * 0.9;
  const others = [...new Set(SIGNS.filter((s) => s.id !== maker).sort((a, b) => rank(a) - rank(b)).map((s) => s.id))].slice(0, count - 1);
  return [maker, ...others].sort((a, b) => makerName(a).localeCompare(makerName(b)));
}

/** What the player has made of the print so far. */
export interface Notes {
  toes: number | null;
  claws: boolean | null;
  lengthCm: number | null;
}

/** Whether an animal still fits what the player noted. Measuring by hand is forgiven a little. */
export function fits(t: TrackRecord, stamp: StampId | undefined, n: Notes): boolean {
  const all = t.hind ? [t.front, t.hind] : [t.front];
  // Where front and hind are drawn alike, either size will do.
  const own = all.filter((f) => f.stamp === stamp);
  const feet = own.length ? own : all;
  return (n.claws === null || n.claws === t.claws) && feet.some((f) => (n.toes === null || f.toes === n.toes) && (n.lengthCm === null || (n.lengthCm > f.lengthCm[0] * 0.8 && n.lengthCm < f.lengthCm[1] * 1.2)));
}

const count = (n: number): string => ['no', 'one', 'two', 'three', 'four', 'five'][n] ?? String(n);
const range = ([a, b]: readonly [number, number]): string => `${a} to ${b} cm`;

/**
 * Why a guess is wrong: the plainest mark that disagrees, in words that send the player back to look.
 * @param gait how the animal was moving here, which is not always its usual way
 */
export function disagreement(guess: string, maker: string, stamp: StampId | undefined, lengthCm: number, gait?: GaitId): string {
  const g = trackRecord(guess);
  const t = trackRecord(maker);
  if (!g || !t) return 'Not quite. Look again.';
  const truth = footOf(t, stamp);
  const own = truth === t.hind && g.hind ? g.hind : g.front;
  if (own.toes !== truth.toes) return own.toes === 2 || truth.toes === 2 ? `${g.name} prints ${own.toes === 2 ? 'are two halves of a hoof' : `show ${count(own.toes)} toes`}. Look at this one again.` : `${g.name} would show ${count(own.toes)} toes. Count these again.`;
  if (lengthCm > own.lengthCm[1] * 1.12) return `Too big. A ${g.name.toLowerCase()}'s print is ${range(own.lengthCm)} long.`;
  if (lengthCm < own.lengthCm[0] * 0.88) return `Too small. A ${g.name.toLowerCase()}'s print is ${range(own.lengthCm)} long.`;
  if (g.claws !== t.claws) return g.claws ? `${g.name} prints usually show claws. Do you see any here?` : `${g.name} prints seldom show claws. Look ahead of the toes.`;
  const going = gait ?? t.usual;
  if (!GAITS[guess]?.some((k) => k.id === going)) return `Close. But look at the trail: ${GAIT_WORDS[going].words.toLowerCase()}. That is not how a ${g.name.toLowerCase()} goes.`;
  return `Close cousins. ${t.shape === g.shape ? 'Compare the shape of the pad and the spread of the toes.' : 'Compare the outline.'}`;
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** A heading in words, from radians clockwise of north. */
export const pointName = (heading: number): string => POINTS[((Math.round((heading / (Math.PI * 2)) * 8) % 8) + 8) % 8];
