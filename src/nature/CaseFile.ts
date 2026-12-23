/**
 * "What happened here?" cases. The player gathers clues at a place, picks a hypothesis and pins the clues that
 * support it; the engine answers with reasoning, not just right or wrong. Pure logic.
 */
import type { EvidenceRecord, ProcessId } from './types';
import { joinWords } from './Catalogue';
import type { RecordResult } from './Logbook';

/** Clue id under which a correctly read tree core can be pinned and cited in `contradictedBy`. */
export const CORE_CLUE = 'core';

export interface Hypothesis {
  id: string;
  text: string;
  correct: boolean;
  feedback: string;
  /** Clues that cannot be squared with this idea. */
  contradictedBy: string[];
  /** Clues that argue for it. Without this, `process` or the case's own clues decide. */
  supportedBy?: string[];
  /** Lets each clue's own `supports` / `rulesOut` weigh in. */
  process?: ProcessId;
}

export interface CaseCore {
  /** Age of the cored tree. */
  rings: number;
  /** Years in which growth suddenly jumped: calendar years, or years before coring when below 1000. */
  releaseYears: number[];
  species?: string;
  coreYear?: number;
}

export interface CaseRecord {
  id: string;
  /** Place id. */
  place: string;
  title: string;
  question: string;
  intro: string;
  /** Evidence, flora or fauna ids. */
  clues: string[];
  core?: CaseCore;
  hypotheses: Hypothesis[];
  explanation: string;
  reward: { tool?: string; reveals?: string[]; page?: string; /** Added to the page when the tool comes with it. */ toolPage?: string };
  /** Clues needed before an answer may be offered. Default: 60 % of them. */
  enough?: number;
  /** Clues without which there is no answering at all. */
  key?: string[];
}

/** What the engine needs from the logbook. `Logbook` satisfies it. */
export interface ClueLookup {
  isFound(id: string, placeId?: string): boolean;
  nameOf(id: string): string;
  evidenceOf?(id: string): EvidenceRecord | null;
  creditCase?(caseId: string, clueIds: readonly string[], placeId?: string): RecordResult[];
}

export type CaseStatus = 'unopened' | 'open' | 'ready' | 'solved';
export type Bearing = 'supports' | 'contradicts' | 'neutral';

export interface CaseProgress {
  status: CaseStatus;
  found: string[];
  missing: string[];
  /** Clues needed before an answer may be offered. */
  needed: number;
  /** Clues still wanted that no others can stand in for. */
  lacking: string[];
  coreRead: boolean;
}

export interface ClueVerdict {
  id: string;
  name: string;
  bearing: Bearing;
  /** Why, in a sentence. */
  text: string;
}

export interface Verdict {
  /** `not_ready`: too few clues found; `unsupported`: too little pinned to judge; both leave no mark against the idea. */
  outcome: 'solved' | 'wrong' | 'unsupported' | 'not_ready';
  feedback: string;
  clues: ClueVerdict[];
  /** What the idea, as argued, still leaves open. */
  unexplained: string[];
  explanation?: string;
  reward?: CaseRecord['reward'];
  /** Logbook entries credited by solving the case. */
  credited: RecordResult[];
}

export interface CaseState {
  solved: { hypothesis: string; clues: string[] } | null;
  attempts: number;
  /** Hypotheses already argued and refuted. */
  refuted: string[];
  coreRead: boolean;
}

export const CASEFILE_VERSION = 1;

/** Clues that must be pinned before an idea is judged. */
export const MIN_PINNED = 2;

const blankState = (): CaseState => ({ solved: null, attempts: 0, refuted: [], coreRead: false });
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string'))] : []);
const sentence = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

export class CaseBook {
  readonly cases: readonly CaseRecord[];
  private readonly lookup: ClueLookup;
  private states = new Map<string, CaseState>();

  constructor(cases: readonly CaseRecord[], lookup: ClueLookup) {
    this.cases = cases;
    this.lookup = lookup;
  }

  get(id: string): CaseRecord | undefined {
    return this.cases.find((c) => c.id === id);
  }

  state(id: string): Readonly<CaseState> {
    return this.states.get(id) ?? blankState();
  }

  private edit(id: string): CaseState {
    let s = this.states.get(id);
    if (!s) this.states.set(id, (s = blankState()));
    return s;
  }

  clueName(id: string): string {
    return id === CORE_CLUE ? 'Tree core' : this.lookup.nameOf(id);
  }

  progress(id: string): CaseProgress {
    const c = this.get(id);
    if (!c) return { status: 'unopened', found: [], missing: [], needed: 0, lacking: [], coreRead: false };
    const s = this.state(id);
    const found = c.clues.filter((k) => this.lookup.isFound(k, c.place));
    const missing = c.clues.filter((k) => !found.includes(k));
    const needed = Math.min(c.clues.length, c.enough ?? Math.max(MIN_PINNED, Math.ceil(c.clues.length * 0.6)));
    const have = found.length + (s.coreRead ? 1 : 0);
    if (s.coreRead) found.push(CORE_CLUE);
    const lacking = (c.key ?? []).filter((k) => !found.includes(k));
    const status = s.solved ? 'solved' : have >= needed && !lacking.length ? 'ready' : have || this.lookup.isFound(c.place) ? 'open' : 'unopened';
    return { status, found, missing, needed, lacking, coreRead: s.coreRead };
  }

  /** Notes that the player has marked the growth release in the case's core. */
  readCore(id: string): void {
    if (this.get(id)?.core) this.edit(id).coreRead = true;
  }

  /** How one clue bears on one idea, from the case's own reasoning first and the evidence's second. */
  bearing(c: CaseRecord, h: Hypothesis, clue: string): Bearing {
    if (h.contradictedBy.includes(clue)) return 'contradicts';
    if (h.supportedBy?.includes(clue)) return 'supports';
    const evidence = h.process ? this.lookup.evidenceOf?.(clue) : null;
    if (evidence && h.process) {
      if (evidence.supports.includes(h.process)) return 'supports';
      // A case's own clue is never turned against its right answer by the general rule.
      if (!h.correct && evidence.rulesOut.includes(h.process)) return 'contradicts';
    }
    if (h.correct && !h.supportedBy) return c.clues.includes(clue) || clue === CORE_CLUE ? 'supports' : 'neutral';
    return 'neutral';
  }

  private explain(clue: string, bearing: Bearing): ClueVerdict {
    const name = this.clueName(clue);
    const means = clue === CORE_CLUE ? 'The rings date a sudden burst of growth, when neighbours stopped shading this tree.' : this.lookup.evidenceOf?.(clue)?.means;
    const because = means ? ` ${sentence(means)}` : '';
    const text =
      bearing === 'supports'
        ? `Fits.${because}`
        : bearing === 'contradicts'
          ? `Does not fit.${because}`
          : 'Could be true either way; it does not settle this.';
    return { id: clue, name, bearing, text };
  }

  /** Argues a hypothesis from the pinned clues. Clues that have not been found are ignored. */
  submit(id: string, hypothesisId: string, supportingClueIds: readonly string[]): Verdict {
    const c = this.get(id);
    const h = c?.hypotheses.find((x) => x.id === hypothesisId);
    if (!c || !h) return { outcome: 'not_ready', feedback: 'Choose an idea to argue for first.', clues: [], unexplained: [], credited: [] };
    const p = this.progress(id);
    if (p.status === 'unopened' || p.status === 'open') {
      const more = p.needed - p.found.length;
      return {
        outcome: 'not_ready',
        feedback: more > 0 ? `Too early to say. Find at least ${more} more ${more === 1 ? 'clue' : 'clues'} here before you argue a case.` : 'Too early to say. There is something still to be measured here.',
        clues: [],
        unexplained: [],
        credited: [],
      };
    }

    const pinned = [...new Set(supportingClueIds)].filter((k) => k === CORE_CLUE ? p.coreRead : this.lookup.isFound(k, c.place));
    // A case with a single clue can only ever have one pinned.
    const enoughPins = Math.min(MIN_PINNED, c.clues.length);
    if (pinned.length < enoughPins) {
      return {
        outcome: 'unsupported',
        feedback: `An idea is only as good as its evidence. Pin at least ${enoughPins} ${enoughPins === 1 ? 'clue' : 'clues'} that you think support it.`,
        clues: [],
        unexplained: [],
        credited: [],
      };
    }

    const clues = pinned.map((k) => this.explain(k, this.bearing(c, h, k)));
    const names = (b: Bearing) => clues.filter((v) => v.bearing === b).map((v) => v.name.toLowerCase());
    const against = names('contradicts');
    const inFavour = names('supports');
    // Found clues the player left off the board that this idea would have to answer for, or could have used.
    const loose = p.found.filter((k) => !pinned.includes(k));
    const unexplained: string[] = [];
    if (against.length) unexplained.push(`Your own evidence argues back: ${joinWords(against)}.`);
    const ignored = loose.filter((k) => this.bearing(c, h, k) === 'contradicts').map((k) => this.clueName(k).toLowerCase());
    if (ignored.length) unexplained.push(`You left out something you have seen here that does not fit: ${joinWords(ignored)}.`);

    const s = this.edit(id);
    const supportable = c.clues.filter((k) => this.bearing(c, h, k) === 'supports').length;
    if (h.correct && inFavour.length >= Math.min(enoughPins, Math.max(1, supportable)) && !against.length) {
      const spare = loose.filter((k) => this.bearing(c, h, k) === 'supports').map((k) => this.clueName(k).toLowerCase());
      if (spare.length) unexplained.push(`You could also have called on ${joinWords(spare)}.`);
      const unseen = p.missing.length;
      if (unseen) unexplained.push(`${unseen === 1 ? 'One more clue is' : `${unseen} more clues are`} still out there, and would make the case stronger.`);
      if (s.solved) return { outcome: 'solved', feedback: h.feedback, clues, unexplained, explanation: c.explanation, reward: c.reward, credited: [] };
      s.attempts++;
      const used = clues.filter((v) => v.bearing === 'supports').map((v) => v.id);
      s.solved = { hypothesis: h.id, clues: used };
      const credited = this.lookup.creditCase?.(c.id, used, c.place) ?? [];
      return { outcome: 'solved', feedback: h.feedback, clues, unexplained, explanation: c.explanation, reward: c.reward, credited };
    }

    if (h.correct) {
      // Said without confirming the idea: the argument is judged, not the guess.
      return {
        outcome: 'unsupported',
        feedback: 'What you have pinned does not carry this idea. Ask of each clue: would it look like this if the idea were true, and would it look different if it were not?',
        clues,
        unexplained,
        credited: [],
      };
    }

    s.attempts++;
    if (!s.refuted.includes(h.id)) s.refuted.push(h.id);
    if (!against.length && !ignored.length) unexplained.push('Nothing you pinned rules the idea out by itself, but another idea explains more of what you have seen.');
    const coreHint = c.core && !s.coreRead ? ' A tree core could tell you when it happened.' : '';
    return { outcome: 'wrong', feedback: `${sentence(h.feedback)}${coreHint}`, clues, unexplained, credited: [] };
  }

  serialize(): string {
    return JSON.stringify({ version: CASEFILE_VERSION, cases: Object.fromEntries(this.states) });
  }

  /** Tolerant of damaged saves; returns false, changing nothing, when the save is not a case file at all. */
  load(saved: string | object | null | undefined): boolean {
    let raw: unknown = saved;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        return false;
      }
    }
    const all = (raw as { cases?: unknown } | null)?.cases;
    if (typeof all !== 'object' || all === null || Array.isArray(all)) return false;
    const states = new Map<string, CaseState>();
    for (const [id, v] of Object.entries(all as Record<string, unknown>)) {
      if (typeof v !== 'object' || v === null) continue;
      const o = v as Record<string, unknown>;
      const solved = o.solved as { hypothesis?: unknown; clues?: unknown } | null | undefined;
      states.set(id, {
        solved: solved && typeof solved.hypothesis === 'string' ? { hypothesis: solved.hypothesis, clues: strings(solved.clues) } : null,
        attempts: typeof o.attempts === 'number' && o.attempts > 0 ? Math.floor(o.attempts) : 0,
        refuted: strings(o.refuted),
        coreRead: o.coreRead === true,
      });
    }
    this.states = states;
    return true;
  }
}
