/**
 * Questions that are worked out in a way of their own, instead of choosing one idea of four: by predicting and testing,
 * by laying events in order, by answering an objection, by saying what would change one's mind, by waiting for the
 * season that will decide, and by joining earlier answers into one. The evidence, and what it rules out, is the case
 * files' own; this only holds how far the argument has got. Pure logic.
 */
import data from '../data/reasoning.json';
import type { CaseBook, CaseRecord, Hypothesis } from './CaseFile';

interface Base {
  case: string;
  /** What this page asks of the player. */
  lead: string;
  sources?: string[];
}

export interface Predict extends Base {
  shape: 'predict';
  tests: Array<{ id: string; ask: string; go: string; clue: string; seen: string; said: string; options: Array<{ id: string; text: string }> }>;
  /** What each idea, taken seriously, expects of each test. */
  expects: Record<string, Record<string, string>>;
  /** What to think about when the player expects something else, by `idea.test`. */
  why: Record<string, string>;
}

export interface Order extends Base {
  shape: 'order';
  first: { text: string; when: string };
  last: { text: string; when: string };
  cards: Array<{ id: string; text: string; clue: string; when?: string }>;
  rules: Array<{ first: string; then: string; why: string }>;
  /** Cards wanted before the line can be judged. */
  least: number;
  holds: string;
}

export interface Revise extends Base {
  shape: 'revise';
  tempting: string;
  /** Put to somebody whose first thought was right. */
  objection: string;
  /** Put to somebody whose first thought was the tempting one, or another. */
  pressed: string;
  pressedOther: string;
  /** What each find says to it. */
  answers: Record<string, string>;
  /** Decisive finds wanted. */
  need: number;
  then: string;
}

export interface Doubt extends Base {
  shape: 'doubt';
  claim: string;
  ask: string;
  signs: Array<{ id: string; text: string; telling: boolean; why: string }>;
  need: number;
  /** Survey task that looks for them. */
  search: string;
  sayings: Array<{ id: string; text: string; sound: boolean; why: string }>;
}

export interface Wait extends Base {
  shape: 'wait';
  /** Ideas that only the other season will part. */
  rivals: [string, string];
  /** Why a find does not touch one of them, by `idea` or `idea.clue`. */
  spared: Record<string, string>;
  ask: string;
  plans: Array<{ id: string; text: string; good: boolean; why: string }>;
  /** Survey task to be done in that season. */
  task: string;
  season: string;
  settled: string;
}

export interface Join extends Base {
  shape: 'join';
  marks: Array<{ id: string; text: string; from: string; why: string }>;
  /** Why some other answer is not the one. */
  not: Record<string, string>;
  otherwise: string;
  holds: string;
}

export type Shape = Predict | Order | Revise | Doubt | Wait | Join;

/** How far an argument has got. `picks` holds choices by name, `line` things in order, `said` the last remark. */
export interface Thought {
  picks: Record<string, string>;
  line: string[];
  said: string | null;
}

export interface Conclusion {
  hypothesis: string;
  clues: string[];
  /** An idea held at first and given up. */
  gaveUp: string | null;
}

export const SHAPES = (data as unknown as { shapes: Shape[] }).shapes;

const blank = (): Thought => ({ picks: {}, line: [], said: null });
const surveyId = (caseId: string, task: string) => `survey:${caseId}.${task}`;

export class Reasoning {
  private readonly cases: CaseBook;
  private readonly thoughts = new Map<string, Thought>();

  constructor(cases: CaseBook) {
    this.cases = cases;
  }

  shape(caseId: string): Shape | null {
    return SHAPES.find((s) => s.case === caseId) ?? null;
  }

  thought(caseId: string): Readonly<Thought> {
    return this.thoughts.get(caseId) ?? blank();
  }

  private record(caseId: string): CaseRecord {
    return this.cases.get(caseId)!;
  }

  private idea(caseId: string, id: string): Hypothesis | undefined {
    return this.record(caseId).hypotheses.find((h) => h.id === id);
  }

  found(caseId: string): string[] {
    return this.cases.progress(caseId).found;
  }

  /* ---------------------------------------------------------------- predict */

  /** How an idea has fared against one test: what it expects, once the player has worked that out, and whether it held. */
  outcome(s: Predict, idea: string, test: string): { expected: string | null; result: 'holds' | 'fails' | 'untested' | null } {
    const expected = this.thought(s.case).picks[`${idea}.${test}`] ?? null;
    if (!expected) return { expected, result: null };
    const t = s.tests.find((x) => x.id === test)!;
    if (!this.found(s.case).includes(t.clue)) return { expected, result: 'untested' };
    return { expected, result: expected === t.seen ? 'holds' : 'fails' };
  }

  /** Whether an idea has been knocked down by its own prediction, or has stood every test. */
  standing(s: Predict, idea: string): 'fallen' | 'stands' | null {
    const all = s.tests.map((t) => this.outcome(s, idea, t.id).result);
    return all.includes('fails') ? 'fallen' : all.every((r) => r === 'holds') ? 'stands' : null;
  }

  /* ------------------------------------------------------------------ order */

  /** Cards whose evidence has been found. */
  cardsFor(s: Order): Order['cards'] {
    const found = this.found(s.case);
    return s.cards.filter((c) => found.includes(c.clue));
  }

  /** The first rule the line breaks, or null. */
  broken(s: Order): Order['rules'][number] | null {
    const { line } = this.thought(s.case);
    return s.rules.find((r) => line.includes(r.first) && line.includes(r.then) && line.indexOf(r.first) > line.indexOf(r.then)) ?? null;
  }

  /* ----------------------------------------------------------------- revise */

  /** The idea to be answered: the player's own, if it was wrong, or the one somebody else would put to them. */
  rival(s: Revise): string | null {
    const { first } = this.thought(s.case).picks;
    return !first ? null : this.idea(s.case, first)?.correct ? s.tempting : first;
  }

  /** Finds that the rival idea cannot explain, among those the player has pointed to. */
  answered(s: Revise): string[] {
    const rival = this.rival(s);
    const against = rival ? this.idea(s.case, rival)!.contradictedBy : [];
    return this.thought(s.case).line.filter((k) => against.includes(k));
  }

  private wanted(s: Revise): number {
    const rival = this.rival(s);
    const against = rival ? this.idea(s.case, rival)!.contradictedBy.filter((k) => this.record(s.case).clues.includes(k)) : [];
    return Math.min(s.need, against.length);
  }

  pressedEnough(s: Revise): boolean {
    return !!this.rival(s) && this.answered(s).length >= this.wanted(s);
  }

  /* ------------------------------------------------------------------ doubt */

  telling(s: Doubt): string[] {
    return this.thought(s.case).line.filter((id) => s.signs.find((x) => x.id === id)?.telling);
  }

  searched(s: Doubt | Wait): boolean {
    return this.found(s.case).includes(surveyId(s.case, s.shape === 'doubt' ? s.search : s.task));
  }

  /* ------------------------------------------------------------------- wait */

  /** Ideas not yet struck out. */
  left(s: Wait): string[] {
    const { line } = this.thought(s.case);
    return this.record(s.case).hypotheses.map((h) => h.id).filter((id) => !line.includes(id));
  }

  /** Two ideas are left, the player knows what would part them, and it is not yet to be had. */
  awaiting(caseId: string): string | null {
    const s = this.shape(caseId);
    if (s?.shape !== 'wait' || this.cases.state(caseId).solved || this.searched(s)) return null;
    return this.left(s).length === 2 && !!this.thought(caseId).picks.plan ? s.season : null;
  }

  /* ----------------------------------------------------------------- acting */

  /**
   * One step in an argument. Names and arguments: `expect` idea|test|option, `idea` idea; `lay` card, `lift` card,
   * `up` card, `down` card, `check`; `first` idea, `answer` clue, `now` idea; `sign` sign, `say` saying;
   * `strike` idea|clue, `plan` plan; `link` mark|case, `unlink` mark. Anything that makes no sense is ignored.
   */
  act(caseId: string, name: string, arg: string): boolean {
    const s = this.shape(caseId);
    if (!s || this.cases.state(caseId).solved) return false;
    const t: Thought = structuredClone(this.thought(caseId)) as Thought;
    const [a, b, c] = arg.split('|');
    const done = s.shape === 'predict' ? this.predict(s, t, name, a, b, c)
      : s.shape === 'order' ? this.order(s, t, name, a)
        : s.shape === 'revise' ? this.revise(s, t, name, a)
          : s.shape === 'doubt' ? this.doubt(s, t, name, a)
            : s.shape === 'wait' ? this.wait(s, t, name, a, b)
              : this.join(s, t, name, a, b);
    if (done) this.thoughts.set(caseId, t);
    return done;
  }

  private predict(s: Predict, t: Thought, name: string, idea: string, test: string, option: string): boolean {
    if (!s.expects[idea]) return false;
    if (name === 'idea') {
      t.picks.idea = idea;
      t.said = null;
      return true;
    }
    if (name !== 'expect' || !s.expects[idea][test]) return false;
    t.picks.idea = idea;
    if (s.expects[idea][test] !== option) {
      t.said = s.why[`${idea}.${test}`] ?? 'Follow the idea through. If it were true, what would have to be so?';
      return true;
    }
    t.picks[`${idea}.${test}`] = option;
    t.said = null;
    return true;
  }

  private order(s: Order, t: Thought, name: string, card: string): boolean {
    t.said = null;
    const at = t.line.indexOf(card);
    switch (name) {
      case 'lay':
        if (at >= 0 || !this.cardsFor(s).some((c) => c.id === card)) return false;
        t.line.push(card);
        break;
      case 'lift':
        if (at < 0) return false;
        t.line.splice(at, 1);
        break;
      case 'up':
      case 'down': {
        const to = at + (name === 'up' ? -1 : 1);
        if (at < 0 || to < 0 || to >= t.line.length) return false;
        [t.line[at], t.line[to]] = [t.line[to], t.line[at]];
        break;
      }
      case 'check': {
        const missing = this.cardsFor(s).filter((c) => !t.line.includes(c.id)).length;
        const broken = this.broken(s);
        if (t.line.length < s.least) t.said = 'Too few to make a story of yet. Find more of what is lying about, and lay it in its place.';
        else if (missing) t.said = `You have left ${missing === 1 ? 'one of your finds' : 'some of your finds'} out of it. Everything has to go somewhere.`;
        else t.said = broken ? broken.why : s.holds;
        t.picks.checked = !missing && !broken && t.line.length >= s.least ? 'holds' : 'broken';
        return true;
      }
      default:
        return false;
    }
    delete t.picks.checked;
    return true;
  }

  private revise(s: Revise, t: Thought, name: string, arg: string): boolean {
    if (name === 'first') {
      if (t.picks.first || !this.idea(s.case, arg) || !this.found(s.case).length) return false;
      t.picks.first = arg;
      t.said = null;
      return true;
    }
    if (name === 'answer') {
      if (!t.picks.first || t.line.includes(arg) || !this.found(s.case).includes(arg)) return false;
      const rival = this.idea(s.case, this.rival(s)!)!;
      const decisive = rival.contradictedBy.includes(arg);
      if (decisive) t.line.push(arg);
      t.said = s.answers[`${rival.id}.${arg}`] ?? s.answers[arg] ?? (decisive ? 'Yes. That will not go with it at all.' : 'That could be so either way. It does not settle anything.');
      return true;
    }
    if (name !== 'now' || !this.pressedEnough(s)) return false;
    const h = this.idea(s.case, arg);
    if (!h) return false;
    t.picks.now = arg;
    t.said = h.correct ? null : arg === this.rival(s) ? 'You have just shown why it cannot be that.' : h.feedback;
    return true;
  }

  private doubt(s: Doubt, t: Thought, name: string, arg: string): boolean {
    if (name === 'sign') {
      const sign = s.signs.find((x) => x.id === arg);
      if (!sign || t.line.includes(arg)) return false;
      t.line.push(arg);
      t.said = sign.why;
      return true;
    }
    const saying = s.sayings.find((x) => x.id === arg);
    if (name !== 'say' || !saying || this.telling(s).length < s.need || !this.searched(s)) return false;
    t.picks.say = arg;
    t.said = saying.why;
    return true;
  }

  private wait(s: Wait, t: Thought, name: string, arg: string, clue: string): boolean {
    if (name === 'strike') {
      const h = this.idea(s.case, arg);
      if (!h || t.line.includes(arg) || !this.found(s.case).includes(clue)) return false;
      if (!s.rivals.includes(arg) && h.contradictedBy.includes(clue)) {
        t.line.push(arg);
        t.said = h.feedback;
      } else t.said = s.spared[`${arg}.${clue}`] ?? s.spared[arg] ?? 'That could be so either way. It does not rule this out.';
      return true;
    }
    const plan = s.plans.find((p) => p.id === arg);
    if (name !== 'plan' || !plan || this.left(s).length > 2) return false;
    t.said = plan.why;
    if (plan.good) t.picks.plan = arg;
    return true;
  }

  private join(s: Join, t: Thought, name: string, mark: string, from: string): boolean {
    const m = s.marks.find((x) => x.id === mark);
    if (!m) return false;
    if (name === 'link') {
      if (!this.cases.state(from).solved) return false;
      if (m.from === from) {
        t.picks[mark] = from;
        t.said = m.why;
      } else t.said = s.not[from] ?? s.otherwise;
      return true;
    }
    if (name !== 'unlink' || !t.picks[mark]) return false;
    delete t.picks[mark];
    t.said = null;
    return true;
  }

  /* --------------------------------------------------------------- concluding */

  /** What the argument comes to, once it is whole and the evidence for it is in hand. Null until then. */
  conclusion(caseId: string): Conclusion | null {
    const s = this.shape(caseId);
    if (!s || this.cases.progress(caseId).status !== 'ready') return null;
    const right = this.record(caseId).hypotheses.find((h) => h.correct)!;
    const found = this.found(caseId);
    const bears = (k: string) => this.cases.bearing(this.record(caseId), right, k) === 'supports';
    const { picks } = this.thought(caseId);
    let whole = false;
    let gaveUp: string | null = null;
    if (s.shape === 'predict') whole = this.standing(s, right.id) === 'stands' && Object.keys(s.expects).some((i) => i !== right.id && this.standing(s, i) === 'fallen');
    else if (s.shape === 'order') whole = picks.checked === 'holds';
    else if (s.shape === 'revise') {
      whole = this.pressedEnough(s) && picks.now === right.id;
      gaveUp = picks.first !== right.id ? picks.first : null;
    } else if (s.shape === 'doubt') whole = !!s.sayings.find((x) => x.id === picks.say)?.sound && this.searched(s);
    else if (s.shape === 'wait') whole = this.left(s).length === 2 && !!picks.plan && this.searched(s);
    else whole = s.marks.every((m) => picks[m.id] === m.from);
    return whole ? { hypothesis: right.id, clues: found.filter(bears), gaveUp } : null;
  }

  /** One line for the corner of the screen when the next thing to do is to think, not to look. */
  counsel(caseId: string, season?: string): string | null {
    const s = this.shape(caseId);
    if (!s || this.cases.state(caseId).solved) return null;
    const { picks } = this.thought(caseId);
    if (this.conclusion(caseId)) return 'It holds together. Open your logbook and write it down.';
    switch (s.shape) {
      case 'predict':
        return Object.keys(picks).some((k) => k.includes('.')) ? null : 'Before you measure anything, open your logbook and say what you expect to find.';
      case 'revise':
        return !picks.first && this.found(caseId).length ? 'You must have a first thought by now. Put it in your logbook, and see if it lasts.' : null;
      case 'doubt':
        return this.telling(s).length < s.need && this.found(caseId).length ? 'What would you have to find here to change your mind? Decide that first, in your logbook.' : null;
      case 'wait':
        if (this.awaiting(caseId)) return season === s.season ? null : `Two ideas are left. Come back in ${s.season}, and it will be settled.`;
        return !picks.plan && this.found(caseId).length > 2 ? 'Some of the ideas about this can be struck out already. See to it in your logbook.' : null;
      default:
        return null;
    }
  }

  serialize(): object {
    return Object.fromEntries(this.thoughts);
  }

  load(raw: unknown): void {
    this.thoughts.clear();
    if (typeof raw !== 'object' || raw === null) return;
    for (const s of SHAPES) {
      const v = (raw as Record<string, unknown>)[s.case] as Partial<Thought> | undefined;
      if (typeof v !== 'object' || v === null) continue;
      const picks = typeof v.picks === 'object' && v.picks !== null ? Object.fromEntries(Object.entries(v.picks).filter(([, p]) => typeof p === 'string')) : {};
      const line = Array.isArray(v.line) ? [...new Set(v.line.filter((k): k is string => typeof k === 'string'))] : [];
      this.thoughts.set(s.case, { picks, line, said: typeof v.said === 'string' ? v.said : null });
    }
  }
}
