/**
 * When a tool the player carries is the one for what they are looking at. It goes by the kind of thing in view and
 * by what the question in hand has already asked for in words, never by which thing is the clue. Pure logic.
 */
import type { SurveyTask } from '../../nature/Survey';

/** What is in front of the player, as far as tools are concerned. */
export interface Sight {
  /** Ground or water within reach under the reticle. */
  ground: 'water' | 'dry' | null;
  /** A trunk stout enough to bore or measure, within arm's reach. */
  trunk: boolean;
  /** A print, dropping, claw mark or the like within reach. */
  mark: boolean;
  /** Something very small, close to. */
  tiny: boolean;
  /** Something tall, standing far enough off to be sighted. */
  tall: boolean;
  /** Any piece of evidence. */
  evidence: boolean;
  /** An animal too far off to name by eye, that the glasses would bring near enough. */
  faraway: boolean;
  knotweed: boolean;
  /** Standing still. */
  still: boolean;
}

export interface OfferContext {
  sight: Sight;
  carried: ReadonlySet<string>;
  inHand: string | null;
  /** Things still to do for the question in hand, at the place where it is asked. */
  tasks: ReadonlyArray<Pick<SurveyTask, 'tool' | 'act'>>;
  /** Tools the player has not used yet, and so may not think of. */
  fresh: ReadonlySet<string>;
}

export interface Offer {
  id: string;
  /** For the kit: which part of it. */
  option?: string;
}

/** Whether a task's tool has something to work on in view. */
function calls(task: Pick<SurveyTask, 'tool' | 'act'>, s: Sight): boolean {
  switch (task.act) {
    case 'net': return s.ground === 'water';
    case 'corer': return s.ground === 'dry';
    case 'bore': case 'core': case 'girth': return s.trunk;
    case 'height': return s.tall;
    case 'slope': return s.ground === 'dry';
    case 'ruler': return s.mark;
    case 'look': return task.tool === 'loupe' ? s.tiny || (s.evidence && !s.tall) : s.tall || s.faraway;
    case 'bearing': return s.evidence;
    case 'listen': return s.still && !s.evidence;
    case 'camera': return s.trunk;
    case 'plant': return s.ground === 'dry';
    case 'riffle': return s.ground === 'water';
    // A clue to be found with a tool in hand, such as what lives in the water.
    default: return task.tool === 'net' && s.ground === 'water';
  }
}

/** Something new in the pack is worth pointing out the first time it could be of use. */
function suits(tool: string, s: Sight): boolean {
  if (tool === 'net') return s.ground === 'water';
  if (tool === 'corer') return s.ground === 'dry';
  if (tool === 'borer' || tool === 'tape' || tool === 'camera') return s.trunk;
  if (tool === 'loupe') return s.tiny;
  return tool === 'tracks' && s.mark;
}

export function offerFor({ sight, carried, inHand, tasks, fresh }: OfferContext): Offer | null {
  const has = (id: string) => carried.has(id) && inHand !== id;
  if (sight.faraway && has('binoculars')) return { id: 'binoculars' };
  if (sight.mark && has('tracks')) return { id: 'tracks' };
  for (const t of tasks) {
    const id = t.tool ?? (t.act === 'bearing' ? 'compass' : null);
    if (!id || !calls(t, sight)) continue;
    // The right thing is already in hand.
    if (id === inHand) return null;
    if (id === 'compass' || carried.has(id)) return { id, option: t.act === 'riffle' ? 'cobble:' : undefined };
  }
  if (sight.knotweed && has('kit')) return { id: 'kit', option: 'clear:' };
  // With something in hand the player has made up their mind.
  if (!inHand) for (const id of [...fresh].reverse()) if (has(id) && suits(id, sight)) return { id };
  return null;
}

/** How long (s) a thing must be wanted before it is offered, how long it is offered, and how long it then keeps quiet. */
const NOTICE = 0.45;
const LINGER = 7;
const HUSH = 45;

/** Keeps offers from becoming nagging: each is made once, for a few seconds, and then left alone for a good while. */
export class Tact {
  private wanted: string | null = null;
  private forS = 0;
  private readonly said = new Map<string, number>();
  private readonly quiet = new Map<string, number>();

  /** @returns the offer to show now, if any */
  update(dt: number, offer: Offer | null): Offer | null {
    for (const [id, left] of this.quiet) {
      if (left > dt) this.quiet.set(id, left - dt);
      else this.quiet.delete(id);
    }
    if (offer?.id !== this.wanted) {
      this.wanted = offer?.id ?? null;
      this.forS = 0;
    }
    if (!offer || this.quiet.has(offer.id)) return null;
    this.forS += dt;
    if (this.forS < NOTICE) return null;
    const said = (this.said.get(offer.id) ?? 0) + dt;
    if (said > LINGER) {
      this.said.delete(offer.id);
      this.quiet.set(offer.id, HUSH);
      return null;
    }
    this.said.set(offer.id, said);
    return offer;
  }
}
