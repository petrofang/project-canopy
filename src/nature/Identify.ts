/**
 * Identifying an animal: which field marks can be made out from here, what the marks noted so far say about each
 * animal it might be, and the sightings still waiting for a name. Pure logic; the field guide's words come from
 * data/fieldmarks*.json (see FieldMarks.ts).
 */
import type { Season } from '../sim/Types';
import { leaksName } from './Hints';
import { smallestMark, type Seeing } from './Optics';
import { HABITATS, type FaunaRecord, type HabitatId, type Means, type Observation } from './types';

export type View = 'front' | 'side' | 'back' | 'above' | 'below';
export type Form = 'male' | 'female' | 'young';

/** One thing to notice about an animal. */
export interface FieldMark {
  id: string;
  /** Part of the body, or 'voice', 'behaviour', 'size'. */
  part: string;
  text: string;
  /** Size (cm) of the feature itself, which decides how near one must be. */
  sizeCm: number;
  seenFrom: View[];
  /** Behaviours, seasons, hours, sex or age it is limited to, in plain words: "in flight", "male, summer or autumn". */
  when?: string;
}

export interface Lookalike {
  id: string;
  /** How this animal differs from that one. */
  tell: string;
  /** Marks that settle it. Without this the wording decides. */
  by?: string[];
}

export interface MarkSheet {
  id: string;
  /** Most telling first. */
  marks: FieldMark[];
  lookalikes: Lookalike[];
  /** Nothing else in these woods could be taken for it. */
  unmistakable?: boolean;
  /** Sex or age the game draws, where the marks differ. */
  shows?: Form;
  verified?: boolean;
  sources?: string[];
}

/** An animal somebody might name. */
export type Kind = Pick<FaunaRecord, 'id' | 'name' | 'latin' | 'group' | 'lengthCm' | 'habitats' | 'seasons' | 'colors' | 'idTips' | 'call'>;
/** A true look-alike that need not live in the valley: offered as an answer, never as the truth. */
export type Stranger = Omit<Kind, 'idTips' | 'call'> & { marks: FieldMark[] };

/* ---------------------------------------------------------------- what can be seen */

/** The circumstances of one glance. */
export interface Look {
  distanceM: number;
  /** By eye, or what the field glasses are worth just now. */
  seeing: Seeing;
  /** 0 pitch dark – 1 daylight. */
  light: number;
  /** Height of the observer above the animal (radians); negative when looking up. */
  elevation: number;
  /** Cosine between where it faces and where the observer stands: 1 head on, -1 from behind, null unknown. */
  facing: number | null;
  state?: string;
  season: Season;
  hour: number;
  /** Known by its voice alone. */
  byEar?: boolean;
  /** Sex or age, when the world says; otherwise the sheet's own. */
  form?: Form;
}

/** Light needed to be sure of a colour, and of a shape. */
const COLOUR_LIGHT = 0.3;
const SHAPE_LIGHT = 0.09;
/** Below this the eye sees no colour at all, however near. */
export const COLOUR_BLIND = 0.2;
const COLOUR = /\b(red|reddish|rust\w*|orange|yellow\w*|green\w*|blue\w*|purple|pink\w*|brown\w*|tawny|cinnamon|chestnut|buff\w*|golden\w*|bronze|maroon|gr[ae]y\w*|cream\w*|slate\w*|tan|amber|silver\w*)\b/i;

const VOICES = new Set(['singing', 'calling', 'drumming', 'heard']);
const FLYERS = new Set(['bird', 'insect']);

export const isVoice = (m: FieldMark) => canonPart(m.part) === 'voice';

export function viewsOf(look: Look, group?: string): Set<View> {
  const v = new Set<View>();
  // A small thing on the wing turns every way within a second or two.
  if (group === 'insect' && look.state === 'in flight') return new Set(['front', 'side', 'back', 'above', 'below']);
  if (look.elevation > 0.3) v.add('above');
  if (look.elevation < -0.2) v.add('below');
  if (Math.abs(look.elevation) < 1.05) {
    const c = look.facing;
    if (c === null || c > 0.35) v.add('front');
    if (c === null || c < -0.35) v.add('back');
    if (c === null || Math.abs(c) < 0.85) v.add('side');
  }
  return v;
}

type Test = (c: { state: string; flies: boolean; season: Season; hour: number; form: Form }) => boolean;
const is = (...states: string[]): Test => (c) => states.includes(c.state);
const IN_AIR: Test = (c) => c.state === 'in flight' || (c.state === 'fleeing' && c.flies);
const MOVING: Test = (c) => (c.state === 'fleeing' && !c.flies) || c.state === 'running';
/** Words understood in a mark's `when`. Within a family any one will do; every family mentioned must agree. */
const WHEN: ReadonlyArray<{ family: string; word: RegExp; test: Test }> = [
  { family: 'doing', word: /\b(in flight|flying|on the wing|flushed|soaring|flashing|taking off|takes off|flies)\b/, test: IN_AIR },
  { family: 'doing', word: /\b(perched|sitting|at rest|still)\b/, test: (c) => !IN_AIR(c) && !MOVING(c) && !['swimming', 'walking', 'climbing'].includes(c.state) },
  { family: 'doing', word: /\b(singing|calling|drumming|song|voice|heard|hooting)\b/, test: (c) => VOICES.has(c.state) },
  { family: 'doing', word: /\bresting|roosting\b/, test: is('resting', 'alert', 'watching you') },
  { family: 'doing', word: /\bforaging|feeding|hunting\b/, test: is('foraging', 'hunting', 'gathering food', 'feeding young') },
  { family: 'doing', word: /\bwalking\b/, test: is('walking') },
  { family: 'doing', word: /\brunning|fleeing|alarmed|bounding\b/, test: MOVING },
  { family: 'doing', word: /\bswimming|diving|afloat|on the water\b/, test: is('swimming') },
  { family: 'doing', word: /\bclimbing\b/, test: is('climbing', 'perched') },
  { family: 'doing', word: /\bbasking\b/, test: is('basking') },
  ...(['spring', 'summer', 'autumn', 'winter'] as const).map((s) => ({ family: 'season', word: new RegExp(`\\b${s}${s === 'autumn' ? '|\\bfall\\b' : ''}\\b`), test: ((c) => c.season === s) as Test })),
  { family: 'hour', word: /\bnight\b/, test: (c) => c.hour >= 20.5 || c.hour < 4.5 },
  { family: 'hour', word: /\bdusk|evening\b/, test: (c) => c.hour >= 17.5 && c.hour < 20.5 },
  { family: 'hour', word: /\bdawn\b/, test: (c) => c.hour >= 4.5 && c.hour < 8 },
  { family: 'form', word: /\bmales?\b/, test: (c) => c.form === 'male' },
  { family: 'form', word: /\bfemales?\b/, test: (c) => c.form === 'female' },
  { family: 'form', word: /\byoung|juveniles?|immatures?|efts?|fawns?\b/, test: (c) => c.form === 'young' },
];

/** Whether a mark's `when` holds. Words nobody has taught it are ignored rather than hiding the mark for good. */
export function whenHolds(when: string | undefined, look: Look, group: string, shows: Form = 'male'): boolean {
  if (!when) return true;
  const text = when.toLowerCase();
  const c = { state: look.state ?? '', flies: FLYERS.has(group) || /bat\b/.test(group), season: look.season, hour: look.hour, form: look.form ?? shows };
  const families = new Map<string, boolean>();
  for (const w of WHEN) if (w.word.test(text)) families.set(w.family, (families.get(w.family) ?? false) || w.test(c));
  return [...families.values()].every(Boolean);
}

/** The sex or age a mark belongs to, if it belongs to one. */
export function formOf(m: FieldMark): Form | null {
  const w = m.when?.toLowerCase() ?? '';
  const forms = ([['female', /\bfemales?\b/], ['male', /\bmales?\b/], ['young', /\b(young|juveniles?|immatures?|efts?|fawns?)\b/]] as const).filter(([, re]) => re.test(w));
  return forms.length === 1 ? forms[0][0] : null;
}

/**
 * How plainly a mark shows: 0 not at all, 1 only just, more the plainer. Size, distance and lens decide first; then
 * the side turned towards you, the light, and what the animal is doing.
 */
export function clarity(m: FieldMark, look: Look, kind: Pick<Kind, 'group' | 'id'>, shows?: Form): number {
  const calling = VOICES.has(look.state ?? '');
  if (isVoice(m)) return calling || look.byEar ? 2 : 0;
  if (look.byEar) return 0;
  if (!whenHolds(m.when, look, /_bat$/.test(kind.id) ? 'bat' : kind.group, shows)) return 0;
  if (m.seenFrom.length) {
    const seen = viewsOf(look, kind.group);
    if (!m.seenFrom.some((v) => seen.has(v))) return 0;
  }
  const plain = m.sizeCm / 100 / smallestMark(Math.max(0.3, look.distanceM), look.seeing);
  // Its own light shows best in the dark.
  if (canonPart(m.part) === 'light') return look.light < 0.6 ? Math.max(plain, 1.2) : 0;
  const colour = COLOUR.test(m.text);
  if (colour && look.light < COLOUR_BLIND) return 0;
  const need = colour ? COLOUR_LIGHT : SHAPE_LIGHT;
  const lit = plain * Math.min(1, (look.light / need) ** 1.5);
  return lit >= 1 ? lit : 0;
}

/** Seconds of watching before a mark is sure enough to write down. */
export const secondsToNote = (clear: number) => 0.45 + 0.75 / Math.max(1, clear);

/* ---------------------------------------------------------------- parts */

/** Matches at the start of a word, so "ear" finds "ear_tufts" but not "bear". */
const word = (alternatives: string) => new RegExp(`(^|[^a-z])(${alternatives})`);
const PARTS: ReadonlyArray<[string, RegExp]> = ([
  ['voice', 'voice|song|call|sound|drum'],
  ['behaviour', 'behaviou?r|habit|flight|gait|walk|posture|movement|manner|web'],
  ['light', 'light|glow|flash'],
  ['size', 'size|shape|build|silhouette|overall|proportion|outline'],
  ['bill', 'bill|beak'],
  ['eye', 'eye|brow|supercil|spectacle'],
  ['crown', 'crown|cap|crest|forehead'],
  ['face', 'face|facial|cheek|mask|lore|muzzle|mouth|lip|jaw|snout|nose|whisker|teeth'],
  ['ears', 'ear|tuft'],
  ['throat', 'throat|bib|chin|dewlap'],
  ['neck', 'neck|nape|collar|ruff'],
  ['breast', 'breast|chest'],
  ['hindwing', 'hindwing'],
  ['underwing', 'underwing'],
  ['wing edge', 'wing_edge|wing edge|border|margin'],
  ['wing spots', 'wing_spot|wing spot'],
  ['wing', 'wing|elytra|forewing'],
  ['tail', 'tail'],
  ['rump', 'rump'],
  ['belly', 'belly|underpart|underside|plastron|below'],
  ['side', 'side|flank'],
  ['back', 'back|mantle|upperpart|shell|carapace|dorsal|spine'],
  ['legs', 'leg|feet|foot|toe|thigh|paw'],
  ['antlers', 'antler'],
  ['fins', 'fin'],
  ['thorax', 'thorax|shoulder'],
  ['abdomen', 'abdomen'],
  ['head', 'head|hood'],
  ['coat', 'coat|fur|skin|colou?r|pelage|plumage|body|surface|texture|pattern'],
] as const).map(([part, w]) => [part, word(w)]);

const parts = new Map<string, string>();
/** One name for each part of the body, so the marks of different animals can stand side by side. */
export function canonPart(part: string): string {
  let c = parts.get(part);
  if (!c) {
    const p = part.toLowerCase();
    c = PARTS.find(([name]) => name === p)?.[0] ?? PARTS.find(([, re]) => re.test(p))?.[0] ?? p;
    parts.set(part, c);
  }
  return c;
}

/** The part a loose description is about: the body first, and only then what it does with it. */
function partOfText(text: string): string {
  const t = text.toLowerCase();
  const about = ([name]: readonly [string, RegExp]) => ['voice', 'behaviour', 'light', 'size'].includes(name);
  return (PARTS.find((p) => !about(p) && p[1].test(t)) ?? PARTS.find((p) => about(p) && p[1].test(t)))?.[0] ?? 'coat';
}

/* ---------------------------------------------------------------- the field guide */

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !/^(the|and|with|its|this|that|than|not|one|has|are|for|from|here|when|more|very|down)$/.test(w)));
function alike(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.max(1, Math.min(x.size, y.size));
}
const binomial = (latin: string) => latin.toLowerCase().split(/\s+/).slice(0, 2).join(' ');

export function sizeWords(r: Pick<Kind, 'group' | 'lengthCm'>): string {
  const cm = r.lengthCm;
  if (r.group === 'bird') return cm < 14.5 ? 'smaller than a sparrow' : cm < 19 ? 'about sparrow-sized' : cm < 28 ? 'about robin-sized' : cm < 38 ? 'between a robin and a crow' : cm < 55 ? 'about crow-sized' : 'very large';
  if (r.group === 'mammal') return cm < 11 ? 'mouse-sized' : cm < 32 ? 'squirrel-sized' : cm < 72 ? 'cat-sized' : cm < 125 ? 'dog-sized' : 'larger than a person';
  return cm < 2.6 ? 'under an inch long' : cm < 6 ? 'no longer than a thumb' : cm < 12 ? 'about finger-length' : 'longer than a hand';
}

const BUILDS = [/owl/, /duck|mallard|goose|loon|merganser|teal/, /heron|bittern|egret/, /woodpecker|sapsucker|flicker/, /hawk|eagle|vulture|falcon|osprey|harrier|raven/, /grouse|turkey|woodcock|snipe/, /moose|deer(?! mouse)/, /bear/, /fox|coyote|wolf/, /bobcat|lynx/, /otter|mink|fisher|marten|ermine|weasel|skunk/, /bat$/, /butterfly|moth|swallowtail|fritillary|monarch|viceroy|cloak|copper|arctic/, /dragonfly|jewelwing|darner|clubtail/, /frog|toad|peeper/, /salamander|newt/, /turtle/, /snake/];
/** Whether two animals are built alike enough for one to pass for the other at a glance. */
const sameBuild = (a: Kind, b: Kind) => BUILDS.findIndex((r) => r.test(a.name.toLowerCase())) === BUILDS.findIndex((r) => r.test(b.name.toLowerCase()));

export type Bearing = 'for' | 'against' | 'silent';
/** What the notes say about one animal it might be: ids of the marks that fit, that do not, and that settle nothing. */
export interface Evidence {
  id: string;
  for: string[];
  against: string[];
  silent: string[];
  /** Higher is likelier. */
  score: number;
}

export interface Circumstances {
  habitat: HabitatId;
  season: Season;
  /** Marks noted so far. */
  seen: readonly string[];
  /** An answer already given, which stays among the choices. */
  guess?: string | null;
}

const MAX_CHOICES = 4;
/** Animals nobody lists as look-alikes only make up the numbers to here. */
const PADDED_CHOICES = 3;
const isKind = (v: Partial<Kind> | undefined): v is Kind => !!v && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.group === 'string';

export class FieldGuide {
  private readonly kinds = new Map<string, Kind>();
  /** Other ids that mean an animal already listed. */
  private readonly same = new Map<string, string>();
  private readonly sheets = new Map<string, MarkSheet>();
  private readonly strangers = new Set<string>();

  constructor(kinds: readonly Kind[], sheets: readonly Partial<MarkSheet>[] = [], strangers: readonly Stranger[] = []) {
    const latin = new Map<string, string>();
    for (const k of kinds) {
      this.kinds.set(k.id, k);
      latin.set(binomial(k.latin), k.id);
      latin.set(k.name.toLowerCase(), k.id);
    }
    for (const s of strangers) {
      if (!isKind(s) || this.kinds.has(s.id)) continue;
      const twin = latin.get(binomial(s.latin)) ?? latin.get(s.name.toLowerCase());
      if (twin) {
        this.same.set(s.id, twin);
        continue;
      }
      this.kinds.set(s.id, { ...s, idTips: s.marks.map((m) => m.text).join(', '), call: null });
      this.strangers.add(s.id);
      this.sheets.set(s.id, this.tidy({ id: s.id, marks: s.marks }, this.kinds.get(s.id)!));
    }
    for (const s of sheets) {
      const kind = typeof s?.id === 'string' ? this.kinds.get(s.id) : undefined;
      if (kind && !this.sheets.has(kind.id)) this.sheets.set(kind.id, this.tidy(s, kind));
    }
  }

  kind(id: string): Kind | undefined {
    return this.kinds.get(this.same.get(id) ?? id);
  }

  /** True for an animal offered only as a possible mistake. */
  isStranger(id: string): boolean {
    return this.strangers.has(id);
  }

  /** The marks of an animal; one that nobody has described falls back to its identification tips. */
  sheet(id: string): MarkSheet {
    const kind = this.kind(id);
    let s = this.sheets.get(kind?.id ?? id);
    if (!s) {
      s = kind ? this.tidy({ id: kind.id }, kind) : { id, marks: [], lookalikes: [] };
      this.sheets.set(s.id, s);
    }
    return s;
  }

  mark(id: string, markId: string): FieldMark | undefined {
    return this.sheet(id).marks.find((m) => m.id === markId);
  }

  private tidy(raw: Partial<MarkSheet>, kind: Kind): MarkSheet {
    const marks: FieldMark[] = [];
    const used = new Set<string>();
    const add = (m: Partial<FieldMark>) => {
      if (typeof m?.text !== 'string' || !m.text.trim()) return;
      const part = typeof m.part === 'string' && m.part ? m.part : partOfText(m.text);
      const base = typeof m.id === 'string' && m.id ? m.id : part;
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}${n}`;
      used.add(id);
      marks.push({
        id,
        part,
        text: m.text.trim(),
        sizeCm: typeof m.sizeCm === 'number' && m.sizeCm > 0 ? m.sizeCm : kind.lengthCm * 0.2,
        seenFrom: Array.isArray(m.seenFrom) ? m.seenFrom : [],
        ...(typeof m.when === 'string' && m.when ? { when: m.when } : {}),
      });
    };
    if (Array.isArray(raw.marks)) raw.marks.forEach(add);
    if (!marks.length) {
      for (const text of kind.idTips.split(/[,;.]\s*(?:and\s+)?/).map((t) => t.trim()).filter((t) => t.length > 5).slice(0, 5)) add({ text: text.charAt(0).toLowerCase() + text.slice(1), part: partOfText(text) });
    }
    if (kind.call && !marks.some(isVoice)) add({ part: 'voice', text: kind.call.text.charAt(0).toLowerCase() + kind.call.text.slice(1).replace(/\.$/, ''), sizeCm: 1 });
    // Everything has a size, and it is the first thing one sees.
    if (!marks.some((m) => canonPart(m.part) === 'size')) add({ part: 'size', text: sizeWords(kind), sizeCm: kind.lengthCm });
    const looks = Array.isArray(raw.lookalikes) ? raw.lookalikes : [];
    return {
      id: kind.id,
      marks,
      lookalikes: looks.filter((l) => typeof l?.id === 'string').map((l) => ({ id: l.id, tell: typeof l.tell === 'string' ? l.tell : '', ...(Array.isArray(l.by) ? { by: l.by } : {}) })),
      ...(raw.unmistakable ? { unmistakable: true } : {}),
      ...(raw.shows ? { shows: raw.shows } : {}),
      verified: raw.verified ?? false,
      sources: raw.sources ?? [],
    };
  }

  /* ---------- evidence ---------- */

  private lookalike(truth: string, candidate: string): Lookalike | undefined {
    return this.sheet(truth).lookalikes.find((l) => this.kind(l.id)?.id === candidate);
  }

  /** How one mark of an animal bears on the idea that it is something else. */
  bearing(truth: string, m: FieldMark, candidate: string): Bearing {
    if (truth === candidate) return 'for';
    const other = this.kind(candidate);
    const self = this.kind(truth);
    if (!other || !self) return 'silent';
    const part = canonPart(m.part);
    const theirs = this.sheet(candidate).marks.filter((x) => canonPart(x.part) === part);
    const close = theirs.some((x) => alike(x.text, m.text) >= 0.6);
    const l = this.lookalike(truth, candidate);
    if (l?.by?.includes(m.id)) return 'against';
    if (part === 'voice') return theirs.length && !close ? 'against' : 'silent';
    if (part === 'size') {
      const ratio = self.lengthCm / other.lengthCm;
      return ratio > 1.4 || ratio < 0.71 ? 'against' : 'for';
    }
    // Where the look-alikes were compared by hand, the marks not named settle nothing.
    if (l?.by) return close ? 'for' : 'silent';
    if (l && alike(m.text, l.tell) >= 0.6) return 'against';
    if (!theirs.length) return 'silent';
    return close ? 'for' : 'against';
  }

  /** Weighs the marks noted so far for or against one candidate. */
  evidence(truth: string, seen: readonly string[], candidate: string): Evidence {
    const e: Evidence = { id: candidate, for: [], against: [], silent: [], score: 0 };
    this.sheet(truth).marks.forEach((m, i) => {
      if (!seen.includes(m.id)) return;
      const b = this.bearing(truth, m, candidate);
      e[b].push(m.id);
      const weight = i === 0 ? 3 : i === 1 ? 2.2 : i === 2 ? 1.6 : 1;
      e.score += b === 'for' ? weight : b === 'against' ? -weight : 0;
    });
    return e;
  }

  /** True once the notes rule out every other choice. */
  settled(truth: string, seen: readonly string[], choices: readonly string[]): boolean {
    return choices.every((c) => c === truth || this.evidence(truth, seen, c).against.length > 0);
  }

  /** Parts of the body worth another look, because they would rule out a choice still standing. */
  lookAgain(truth: string, seen: readonly string[], choices: readonly string[]): string[] {
    const out: string[] = [];
    const names = [this.kind(truth)?.name ?? '', truth];
    for (const c of choices) {
      if (c === truth || this.evidence(truth, seen, c).against.length) continue;
      const m = this.sheet(truth).marks.find((x) => !seen.includes(x.id) && this.bearing(truth, x, c) === 'against');
      const part = m && canonPart(m.part);
      if (part && !out.includes(part) && !leaksName(part, names)) out.push(part);
    }
    return out.slice(0, 2);
  }

  /** How many marks would rule a candidate out, counting only those on show whatever the animal is doing. */
  private tellsApart(truth: string, candidate: string, byEar: boolean): number {
    return this.sheet(truth).marks.filter((m) => (byEar ? isVoice(m) : !isVoice(m) && !WHEN.some((w) => w.family === 'doing' && w.word.test(m.when ?? ''))) && this.bearing(truth, m, candidate) === 'against').length;
  }

  private declared(id: string): Set<string> {
    return new Set(this.sheet(id).lookalikes.flatMap((l) => this.kind(l.id)?.id ?? []));
  }

  /* ---------- choices ---------- */

  /**
   * The animals it might be, the true one always among them, in alphabetical order so that position says nothing.
   * One name alone is offered only for an animal that could be nothing else, and only once that much has been seen.
   */
  choices(truth: string, at: Circumstances): string[] {
    const kind = this.kind(truth);
    if (!kind) return [];
    const sheet = this.sheet(truth);
    const seen = sheet.marks.filter((m) => at.seen.includes(m.id));
    const byEar = seen.length > 0 && seen.every(isVoice);
    if (sheet.unmistakable && !at.guess && (seen.length >= 3 || sheet.marks.slice(0, 2).some((m) => seen.includes(m)))) return [kind.id];

    const declared = this.declared(kind.id);
    // The look-alikes of a look-alike are fair company too.
    const cousins = new Set([...declared].flatMap((d) => [...this.declared(d)]));
    const scored: Array<{ id: string; score: number; known: boolean }> = [];
    for (const k of this.kinds.values()) {
      if (k.id === kind.id) continue;
      const known = declared.has(k.id) || this.declared(k.id).has(kind.id);
      if (!known && (k.group !== kind.group || this.strangers.has(k.id))) continue;
      const voice = this.sheet(k.id).marks.some(isVoice);
      if (byEar && !voice) continue;
      const ratio = Math.max(k.lengthCm, kind.lengthCm) / Math.min(k.lengthCm, kind.lengthCm);
      const here = k.habitats.includes(at.habitat);
      const now = k.seasons.includes(at.season);
      let score = (known ? 6 : cousins.has(k.id) ? 1.5 : 0) + (now ? 5 : 0) + (here ? 3 : 0) - Math.min(5, (ratio - 1) * 2.5) - (this.strangers.has(k.id) ? 0.5 : 0) - (known || sameBuild(k, kind) ? 0 : 2.5);
      if (byEar && kind.call && k.call) score += (k.call.pattern === kind.call.pattern ? 2 : 0) - Math.abs(Math.log2((k.call.lowHz + k.call.highHz) / (kind.call.lowHz + kind.call.highHz)));
      // A rival that nothing could ever rule out would be a trap; it is offered only when there is no other.
      if (this.tellsApart(kind.id, k.id, byEar) < (known || byEar ? 1 : 2)) score -= 50;
      scored.push({ id: k.id, score, known });
    }
    scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
    // Beyond the true look-alikes, only animals that could be here now and are not absurd.
    const fair = scored.filter((s, i) => i < 1 || s.score >= 6);
    const guess = at.guess ? this.kind(at.guess)?.id : undefined;
    const out = new Set<string>([kind.id, ...(guess ? [guess] : [])]);
    for (const s of fair) if (out.size < (s.known ? MAX_CHOICES : PADDED_CHOICES)) out.add(s.id);
    return [...out].sort((a, b) => (this.kind(a)!.name < this.kind(b)!.name ? -1 : 1));
  }

  /** Why a name cannot be right, in the words of the notes; null while nothing noted argues against it. */
  question(truth: string, guess: string, seen: readonly string[]): { text: string; mark: string } | null {
    const wrong = this.kind(guess);
    if (!wrong || wrong.id === truth) return null;
    const against = this.evidence(truth, seen, wrong.id).against;
    if (!against.length) return null;
    const names = [this.kind(truth)?.name ?? '', this.kind(truth)?.latin ?? ''];
    const l = this.lookalike(truth, wrong.id);
    const m = this.mark(truth, against[0])!;
    const lead = `You wrote ${midName(wrong.name)}.`;
    if (l?.tell && !leaksName(l.tell, names)) return { text: `${lead} ${l.tell}`, mark: m.id };
    const theirs = this.sheet(wrong.id).marks.find((x) => canonPart(x.part) === canonPart(m.part));
    return { text: `${lead} Your notes say \u201c${m.text}\u201d.${theirs ? ` That one has \u201c${theirs.text}\u201d.` : ''}`, mark: m.id };
  }
}

/** Names in running text, small letters except for the people and places in them. */
export const midName = (name: string): string =>
  name.replace(/^(\w)(?=[a-z])/, (c) => c.toLowerCase()).replace(/ ([A-Z])(?=[a-z]+)/g, (_, c: string) => ` ${c.toLowerCase()}`)
    .replace(/\b(american|canada|canadian|swainson|bicknell|white mountain|cooper|nashville|virginia)/gi, (w) => w.replace(/\b\w/g, (c) => c.toUpperCase()));

/* ---------------------------------------------------------------- sightings waiting for a name */

/** An animal seen but not yet named. All sightings of the same unknown kind share one entry, and their notes add up. */
export interface Sighting {
  /** What it truly is. Never shown. */
  id: string;
  /** Ids of the marks noted, in the order they were. */
  marks: string[];
  /** When and where, oldest first. Every one goes into the record once it has a name. */
  seen: Observation[];
  /** Times met. */
  times: number;
  /** A name given in pencil. */
  guess: string | null;
  /** Names already tried and struck out. */
  struck: string[];
  /** The player looked at the choices and said "not sure". */
  unsure: boolean;
}

/** What is known of the sexes and ages of a named animal, and how it got its name. */
export interface Familiar {
  forms: Form[];
  /** Name it first went by, if that was wrong. */
  mistakenFor?: string;
}

export interface Answer {
  outcome: 'inked' | 'pencilled' | 'unsure';
  /** Sightings to write into the logbook. */
  record: Observation[];
}

const MAX_OPEN = 80;
const MAX_SEEN = 8;
const SAME_HOURS = 2.5;
const SAME_METRES = 40;
const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
const FORMS: readonly Form[] = ['male', 'female', 'young'];
const MEANS: readonly Means[] = ['eye', 'glasses', 'lens', 'ear', 'camera', 'sign'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string'))] : []);
const num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const hours = (o: Observation) => o.day * 24 + ((o.hour - 6 + 24) % 24);

export class Sightings {
  private readonly guide: FieldGuide;
  private open = new Map<string, Sighting>();
  private familiar = new Map<string, Familiar>();

  constructor(guide: FieldGuide) {
    this.guide = guide;
  }

  get(id: string): Sighting | undefined {
    return this.open.get(id);
  }

  /** Latest first. */
  list(): Sighting[] {
    return [...this.open.values()].sort((a, b) => hours(b.seen[b.seen.length - 1]) - hours(a.seen[a.seen.length - 1]));
  }

  known(id: string): Familiar | undefined {
    return this.familiar.get(id);
  }

  /**
   * Writes down a glimpse of an animal not yet named, with whatever marks were made out. Safe to call for every new
   * mark: one encounter stays one encounter.
   */
  note(o: Observation, marks: readonly string[]): Sighting {
    let s = this.open.get(o.id);
    if (!s) {
      s = { id: o.id, marks: [], seen: [], times: 0, guess: null, struck: [], unsure: false };
      this.open.set(o.id, s);
      if (this.open.size > MAX_OPEN) this.open.delete(this.open.keys().next().value!);
    }
    for (const m of marks) {
      if (!this.guide.mark(o.id, m) || s.marks.includes(m)) continue;
      s.marks.push(m);
      s.unsure = false;
    }
    const last = s.seen[s.seen.length - 1];
    const again = last && Math.abs(hours(last) - hours(o)) < SAME_HOURS && Math.hypot(last.x - o.x, last.z - o.z) < SAME_METRES;
    if (again) {
      // The nearest, clearest look is the one worth keeping.
      if ((o.distanceM ?? Infinity) < (last.distanceM ?? Infinity)) last.distanceM = o.distanceM;
      if (o.means && last.means === 'ear' && o.means !== 'ear') last.means = o.means;
      if (o.state && !last.state) last.state = o.state;
      return s;
    }
    s.times++;
    s.seen.push({ ...o });
    // When full, let go of the one nearest to another: what matters is every place it was met.
    if (s.seen.length > MAX_SEEN) {
      let drop = 1;
      let least = Infinity;
      for (let i = 1; i < s.seen.length - 1; i++) {
        const d = Math.min(...s.seen.map((q, j) => (j === i ? Infinity : Math.hypot(q.x - s.seen[i].x, q.z - s.seen[i].z))));
        if (d < least) [drop, least] = [i, d];
      }
      s.seen.splice(drop, 1);
    }
    return s;
  }

  choices(id: string): string[] {
    const s = this.open.get(id);
    const last = s?.seen[s.seen.length - 1];
    return s && last ? this.guide.choices(id, { habitat: last.habitat, season: last.season, seen: s.marks, guess: s.guess }) : [];
  }

  /** Gives it a name, or with null leaves it open. The right one is inked; any other waits in pencil. */
  answer(id: string, guess: string | null): Answer {
    const s = this.open.get(id);
    if (!s) return { outcome: 'unsure', record: [] };
    if (guess === null) {
      s.unsure = true;
      return { outcome: 'unsure', record: [] };
    }
    const named = this.guide.kind(guess)?.id ?? guess;
    if (named !== id) {
      if (s.guess && s.guess !== named && !s.struck.includes(s.guess)) s.struck.push(s.guess);
      s.guess = named;
      s.unsure = false;
      return { outcome: 'pencilled', record: [] };
    }
    const mistakenFor = s.guess ?? s.struck[s.struck.length - 1];
    this.settle(id);
    if (mistakenFor) this.familiar.get(id)!.mistakenFor = mistakenFor;
    return { outcome: 'inked', record: s.seen };
  }

  /** What argues against the pencilled name, if anything noted does. */
  question(id: string): { text: string; mark: string } | null {
    const s = this.open.get(id);
    return s?.guess ? this.guide.question(id, s.guess, s.marks) : null;
  }

  /** The animal is known, by whatever means: its open entry is closed and what was seen of it kept. */
  settle(id: string): void {
    const s = this.open.get(id);
    this.open.delete(id);
    if (!this.familiar.has(id)) this.familiar.set(id, { forms: [] });
    if (s) this.meet(id, s.marks);
  }

  /** Notes the sexes and ages of a known animal that these marks show; returns any not met before. */
  meet(id: string, marks: readonly string[]): Form[] {
    let f = this.familiar.get(id);
    if (!f) this.familiar.set(id, (f = { forms: [] }));
    const fresh: Form[] = [];
    for (const m of marks) {
      const mark = this.guide.mark(id, m);
      const form = mark && formOf(mark);
      if (form && !f.forms.includes(form)) {
        f.forms.push(form);
        fresh.push(form);
      }
    }
    return fresh;
  }

  /* ---------- saving ---------- */

  serialize(): string {
    return JSON.stringify({ version: 1, open: [...this.open.values()], familiar: Object.fromEntries(this.familiar) });
  }

  /** Replaces everything with a save. A save from before there were sightings, or a damaged one, gives an empty list. */
  load(saved: string | null | undefined): void {
    this.open = new Map();
    this.familiar = new Map();
    let raw: unknown;
    try {
      raw = JSON.parse(saved ?? 'null');
    } catch {
      return;
    }
    if (!isObject(raw)) return;
    for (const v of Array.isArray(raw.open) ? raw.open : []) {
      if (!isObject(v) || typeof v.id !== 'string' || !this.guide.kind(v.id) || this.guide.isStranger(v.id)) continue;
      const seen = (Array.isArray(v.seen) ? v.seen : []).flatMap((o) => observation(o, v.id as string));
      if (!seen.length) continue;
      const marks = strings(v.marks).filter((m) => this.guide.mark(v.id as string, m));
      const guess = typeof v.guess === 'string' && this.guide.kind(v.guess) && v.guess !== v.id ? v.guess : null;
      this.open.set(v.id, { id: v.id, marks, seen: seen.slice(-MAX_SEEN), times: Math.max(seen.length, num(v.times, 1)), guess, struck: strings(v.struck).filter((k) => this.guide.kind(k)), unsure: v.unsure === true });
    }
    for (const [id, v] of Object.entries(isObject(raw.familiar) ? raw.familiar : {})) {
      if (!isObject(v)) continue;
      this.familiar.set(id, { forms: strings(v.forms).filter((f): f is Form => FORMS.includes(f as Form)), ...(typeof v.mistakenFor === 'string' ? { mistakenFor: v.mistakenFor } : {}) });
    }
  }
}

function observation(v: unknown, id: string): Observation[] {
  if (!isObject(v) || !Number.isFinite(v.x) || !Number.isFinite(v.z) || !Number.isFinite(v.day)) return [];
  return [{
    kind: 'fauna',
    id,
    day: v.day as number,
    season: SEASONS.includes(v.season as Season) ? (v.season as Season) : 'spring',
    hour: num(v.hour, 12),
    habitat: HABITATS.includes(v.habitat as HabitatId) ? (v.habitat as HabitatId) : 'hardwood',
    elevationM: num(v.elevationM, 0),
    x: v.x as number,
    z: v.z as number,
    ...(typeof v.state === 'string' ? { state: v.state } : {}),
    ...(MEANS.includes(v.means as Means) ? { means: v.means as Means } : {}),
    ...(typeof v.distanceM === 'number' ? { distanceM: v.distanceM } : {}),
    ...(v.unaware === true ? { unaware: true } : {}),
    ...(typeof v.individual === 'number' ? { individual: v.individual } : {}),
  }];
}
