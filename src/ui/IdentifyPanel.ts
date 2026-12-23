/**
 * Watching an animal nobody has named yet. A page of the notebook lies open at the right edge of the view: marks are
 * written on it one by one as they become visible, a sketch fills in beside them, and when there is enough to go on it
 * asks what the animal might be. Whatever is left unanswered waits in the logbook.
 */
import type { Expedition } from '../nature/Expedition';
import type { FocusTarget } from '../nature/Field';
import { COLOUR_BLIND, canonPart, clarity, isVoice, midName, secondsToNote, type FieldMark, type Look } from '../nature/Identify';
import { HABITAT_LABEL } from '../nature/Logbook';
import { SIGN_STATES } from '../nature/TrackReading';
import type { FaunaRecord, Observable, Observation } from '../nature/types';
import type { SceneManager } from '../world/SceneManager';
import { Scroll } from './Scroll';
import { drawPartial, drawVoice } from './logbook/PartialSketch';
import './identify.css';

export interface WatchHooks {
  cue(kind: 'write' | 'discover'): void;
  /** A first mark was written down. */
  noticed(): void;
  toast(message: string, kind: string): void;
}

const GLANCE_EVERY = 0.1;
/** Seconds without anything new to note before the choices are offered. */
const PAUSE = 1.1;
/** Seconds the page stays once the player looks away. */
const STAY = 10;
const STAY_BRIEF = 4;
const LOST_AFTER = 2.5;
/** Seconds a pencilled name is left alone before the choices come back. */
const HOLD = 6;

export const UNKNOWN_ANIMAL: Record<string, string> = {
  bird: 'An unfamiliar bird', mammal: 'An unfamiliar animal', amphibian: 'Something small and damp', reptile: 'An unfamiliar reptile',
  fish: 'An unfamiliar fish', insect: 'An unfamiliar insect', other_invertebrate: 'A small creature you do not know',
};

const PART_WORDS: Record<string, string> = { size: 'its size', behaviour: 'what it does', voice: 'its voice', coat: 'its colour', light: 'its light', side: 'its sides', 'wing edge': 'the edges of the wings', 'wing spots': 'the spots on the wings', underwing: 'the underside of the wings' };
export const partWords = (parts: readonly string[]) => parts.map((p) => PART_WORDS[p] ?? `the ${p}`).join(' and ');
export const clock = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

interface Session {
  id: string;
  individual: number | undefined;
  /** Marks known when this look began; they are written fainter. */
  before: Set<string>;
  noting: FieldMark | null;
  progress: number;
  /** Seconds since there was last something new to see. */
  idle: number;
  asking: boolean;
  /** Marks noted when it was last worked out whether they are enough, and the answer. */
  counted: number;
  enough: boolean;
  /** Seconds before it may ask again. */
  hold: number;
  options: string[];
  /** Choice under the wheel, or -1. */
  at: number;
  /** Seconds since the animal was last under the eye. */
  lost: number;
  stay: number;
  asked: string | null;
  /** Mark just written, to be seen being written once. */
  fresh: string | null;
  /** How plainly that mark shows. */
  clear: number;
  /** What it was last seen doing. */
  state: string;
}

export class IdentifyPanel {
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly hooks: WatchHooks;
  private readonly root: HTMLElement;
  private readonly page: HTMLElement;
  private session: Session | null = null;
  private timer = 0;
  private looking = false;
  /** Known animal whose sex and age have been looked over in this glance. */
  private metKey = '';

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, hooks: WatchHooks) {
    this.scene = scene;
    this.expedition = expedition;
    this.hooks = hooks;
    this.root = root;
    this.page = document.createElement('aside');
    this.page.className = 'idn hidden';
    this.page.setAttribute('aria-live', 'polite');
    root.appendChild(this.page);
    this.page.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button[data-n]');
      if (b) this.choose(Number(b.dataset.n));
    });
    // Ahead of the game's own keys, but only while a question is being asked.
    window.addEventListener('keydown', this.keydown, true);
    window.addEventListener('wheel', this.wheel, { capture: true, passive: true });
    window.addEventListener('mousedown', this.mousedown, true);
  }

  /** What to call an animal that has no name in ink: the pencilled one, if there is one. */
  nameFor(id: string): string | null {
    const guess = this.expedition.sightings.get(this.resolve(id))?.guess;
    return guess ? `${this.expedition.guide.kind(guess)?.name}?` : null;
  }

  /**
   * One frame of looking. Returns how far along the mark now being made out is (0 to 1), or null when the subject is
   * not this panel's business.
   */
  update(dt: number, t: FocusTarget | null, looking: boolean): number | null {
    this.looking = looking;
    // Prints and other sign have a page of their own.
    if (SIGN_STATES.has(t?.subject.state ?? '')) t = null;
    const s = t?.subject;
    const entry = s?.kind === 'fauna' ? this.expedition.logbook.entry(s.id, 'fauna') : undefined;
    const unknown = !!entry && entry.group !== 'stream_life' && this.expedition.logbook.level(entry) === 'unknown';
    if (this.session && this.expedition.logbook.level(this.expedition.logbook.entry(this.session.id, 'fauna')!) !== 'unknown') this.close();
    if (t && s && entry && !unknown && looking && !t.obstacle) this.meet(entry.id, s, t);
    if (!looking) this.metKey = '';

    if (unknown && looking && !t!.obstacle) {
      if (this.session?.id !== entry.id) this.begin(entry.id, s!);
      const session = this.session!;
      session.lost = 0;
      session.stay = session.asking ? STAY : STAY_BRIEF;
      this.watch(dt, session, s!, t!);
      return session.noting ? session.progress : 0;
    }
    if (this.session) this.linger(dt, this.session);
    return unknown ? 0 : null;
  }

  private resolve(id: string): string {
    return this.expedition.logbook.entry(id, 'fauna')?.id ?? id;
  }

  /* ---------------------------------------------------------------- watching */

  private begin(id: string, s: Observable): void {
    const known = this.expedition.sightings.get(id);
    this.session = { id, individual: s.individual, before: new Set(known?.marks), noting: null, progress: 0, idle: 0, asking: false, counted: 0, enough: false, hold: 0, options: [], at: -1, lost: 0, stay: STAY_BRIEF, asked: null, fresh: null, clear: 1, state: s.state ?? '' };
    this.timer = 0;
    this.render();
  }

  private glance(s: Observable, t: FocusTarget): Look {
    const { scene } = this;
    const e = scene.camera.matrixWorld.elements;
    const dx = e[12] - s.x;
    const dy = e[13] - s.y;
    const dz = e[14] - s.z;
    const flat = Math.hypot(dx, dz) || 1e-6;
    return {
      distanceM: t.distance,
      seeing: scene.binoculars.seeing,
      // By red light everything is red or black.
      light: scene.flashlight.mode === 'red' && scene.atmosphere.night > 0.5 ? Math.min(COLOUR_BLIND - 0.01, scene.lightAt(s.x, s.y, s.z)) : scene.lightAt(s.x, s.y, s.z),
      elevation: Math.atan2(dy, flat),
      facing: s.facing ? (s.facing.x * dx + s.facing.z * dz) / flat : null,
      state: s.state,
      season: scene.season,
      hour: scene.hour,
      byEar: t.byEar,
    };
  }

  private watch(dt: number, q: Session, s: Observable, t: FocusTarget): void {
    if ((s.state ?? '') !== q.state) {
      q.state = s.state ?? '';
      const doing = this.page.querySelector('.idn-state');
      if (doing) doing.textContent = q.state;
    }
    const { guide, sightings } = this.expedition;
    const kind = guide.kind(q.id)!;
    const sheet = guide.sheet(q.id);
    const noted = sightings.get(q.id)?.marks ?? [];
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = GLANCE_EVERY;
      const look = this.glance(s, t);
      const clear = (m: FieldMark) => (noted.includes(m.id) ? 0 : clarity(m, look, kind, sheet.shows));
      if (q.noting && !clear(q.noting)) q.noting = null;
      if (!q.noting) {
        q.progress = 0;
        // Its size comes first, as it does to anyone; then whatever tells the most.
        const open = sheet.marks.filter((m) => clear(m) > 0);
        q.noting = open.find((m) => canonPart(m.part) === 'size' && noted.length === 0) ?? open[0] ?? null;
      }
      if (q.noting) q.clear = clear(q.noting);
    }
    if (q.noting) {
      q.idle = 0;
      // A blur teaches nothing.
      q.progress += (dt * (t.byEar ? 1 : this.scene.binoculars.sharpAt(t.distance))) / secondsToNote(q.clear);
      if (q.progress >= 1) this.write(q, q.noting, s, t);
    } else q.idle += dt;
    const marks = sightings.get(q.id)?.marks.length ?? 0;
    if (marks !== q.counted) {
      q.counted = marks;
      q.enough = this.enough(q.id);
    }
    q.hold -= dt;
    if (!q.asking && marks && q.hold <= 0 && (q.idle > PAUSE || q.enough)) this.ask(q);
  }

  /** Whether the notes already leave only one answer standing. */
  private enough(id: string): boolean {
    const { guide, sightings } = this.expedition;
    const s = sightings.get(id);
    return !!s && guide.settled(id, s.marks, sightings.choices(id));
  }

  private write(q: Session, m: FieldMark, s: Observable, t: FocusTarget): void {
    const { sightings } = this.expedition;
    const first = !sightings.get(q.id)?.marks.length;
    sightings.note(this.moment(q.id, s, t), [m.id]);
    q.noting = null;
    q.progress = 0;
    q.fresh = m.id;
    this.timer = 0;
    this.hooks.cue('write');
    if (first) this.hooks.noticed();
    const doubt = sightings.question(q.id);
    if (doubt && doubt.text !== q.asked) {
      q.asked = doubt.text;
      this.ask(q);
    } else if (q.asking) this.ask(q);
    else this.render();
  }

  private moment(id: string, s: Observable, t: FocusTarget): Observation {
    const { scene } = this;
    const { land } = scene.terrain;
    return {
      kind: 'fauna', id, day: scene.day, season: scene.season, hour: scene.hour, habitat: land.habitatAt(s.x, s.z), elevationM: land.elevationM(s.x, s.z), x: s.x, z: s.z,
      state: t.byEar ? 'heard' : s.state,
      means: t.byEar ? 'ear' : scene.binoculars.raised ? 'glasses' : t.distance < 2.2 && s.radius < 0.12 && this.expedition.tools.has('loupe') ? 'lens' : 'eye',
      distanceM: Math.round(t.distance * 10) / 10,
      ...(s.awareness !== undefined && s.awareness < 0.25 ? { unaware: true } : {}),
      ...(s.individual !== undefined ? { individual: s.individual } : {}),
    };
  }

  /** A known animal: only its sex and age can still be news. */
  private meet(id: string, s: Observable, t: FocusTarget): void {
    const key = `${id}/${s.individual ?? ''}/${s.state ?? ''}`;
    if (key === this.metKey) return;
    this.metKey = key;
    const { guide, sightings } = this.expedition;
    const sheet = guide.sheet(id);
    const look = this.glance(s, t);
    const fresh = sightings.meet(id, sheet.marks.filter((m) => clarity(m, look, guide.kind(id)!, sheet.shows) > 0).map((m) => m.id));
    for (const form of fresh) this.hooks.toast(`Your first ${form === 'young' ? 'young ' : `${form} `}${midName(guide.kind(id)!.name)}.`, 'hint');
  }

  private linger(dt: number, q: Session): void {
    q.noting = null;
    q.lost += dt;
    q.stay -= dt;
    q.hold -= dt;
    const s = this.expedition.sightings.get(q.id);
    // Opening the logbook or the menu puts the page away too.
    if (!s?.marks.length || q.stay <= 0 || !this.scene.pointerLocked) return this.close();
    // It left, or was let go, before there was anything to decide on: say where the notes went.
    if (q.lost > LOST_AFTER && !q.asking && q.hold <= 0) {
      this.ask(q);
      q.stay = STAY;
    }
  }

  private close(): void {
    this.session = null;
    this.page.replaceChildren();
    this.page.classList.add('hidden');
    this.root.classList.remove('identifying');
  }

  /* ---------------------------------------------------------------- naming */

  private ask(q: Session): void {
    q.asking = true;
    const options = this.expedition.sightings.choices(q.id);
    if (options.join() !== q.options.join()) q.at = -1;
    q.options = options;
    if (this.looking) q.stay = STAY;
    this.render();
  }

  private choose(n: number): void {
    const q = this.session;
    if (!q?.asking || n < 1 || n > q.options.length + 1) return;
    q.at = -1;
    const guess = q.options[n - 1] ?? null;
    const { outcome } = this.expedition.identify(q.id, guess);
    if (outcome === 'inked') return this.close();
    this.hooks.cue('write');
    if (outcome === 'unsure') return this.close();
    q.asking = false;
    q.hold = q.stay = HOLD;
    // A name that the notes already argue with is questioned at the next mark, or in the logbook; not on the spot.
    q.asked = this.expedition.sightings.question(q.id)?.text ?? null;
    this.render(true);
  }

  private get answering(): boolean {
    return !!this.session?.asking && this.scene.pointerLocked;
  }

  private keydown = (e: KeyboardEvent): void => {
    if (!this.answering || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
    if (!n || Number(n) > this.session!.options.length + 1) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) this.choose(Number(n));
  };

  private readonly scroll = new Scroll();
  /** Once the glasses are lowered the wheel runs down the list; until then it belongs to them. */
  private wheel = (e: WheelEvent): void => {
    if (!this.answering || this.looking || this.scene.binoculars.raised || !e.deltaY) return;
    e.stopImmediatePropagation();
    const step = this.scroll.pick(e);
    if (!step) return;
    const q = this.session!;
    const n = q.options.length + 1;
    q.at = q.at < 0 ? (step > 0 ? 0 : n - 1) : (q.at + step + n) % n;
    q.stay = STAY;
    this.page.querySelectorAll('button[data-n]').forEach((b, i) => b.classList.toggle('on', i === q.at));
  };

  private mousedown = (e: MouseEvent): void => {
    if (!this.answering || e.button !== 0 || this.looking || this.session!.at < 0) return;
    e.stopImmediatePropagation();
    this.choose(this.session!.at + 1);
  };

  /* ---------------------------------------------------------------- the page */

  /** One line for each choice: the first thing to check that is not in the notes already. */
  private check(id: string, truth: string, noted: readonly string[]): string {
    const { guide } = this.expedition;
    const heard = noted.length > 0 && noted.every((m) => isVoice(guide.mark(truth, m)!));
    const marks = guide.sheet(id).marks.filter((m) => isVoice(m) === heard);
    return (id === truth ? marks.find((m) => !noted.includes(m.id)) : undefined)?.text ?? marks[0]?.text ?? guide.sheet(id).marks[0]?.text ?? '';
  }

  private render(pencilled = false): void {
    const q = this.session;
    if (!q) return;
    const { guide, sightings } = this.expedition;
    const kind = guide.kind(q.id)!;
    const s = sightings.get(q.id);
    const marks = s?.marks ?? [];
    const heardOnly = marks.length > 0 && marks.every((m) => isVoice(guide.mark(q.id, m)!));
    this.page.classList.toggle('hidden', !marks.length);
    this.root.classList.toggle('identifying', marks.length > 0);
    if (!marks.length) return;

    const here = s!.seen[s!.seen.length - 1];
    const guess = s!.guess ? guide.kind(s!.guess)!.name : null;
    const doubt = guess && !pencilled ? sightings.question(q.id) : null;
    const choices = q.asking ? q.options : [];
    const rest = q.asking ? guide.lookAgain(q.id, marks, choices) : [];
    const el = (tag: string, cls: string, text = '') => {
      const n = document.createElement(tag);
      n.className = cls;
      n.textContent = text;
      return n;
    };
    this.page.replaceChildren();
    const head = el('header', 'idn-head');
    head.append(el('b', guess ? 'idn-pencil' : '', guess ? `${guess}?` : heardOnly ? 'An unfamiliar voice' : (UNKNOWN_ANIMAL[kind.group] ?? 'Something unfamiliar')), el('span', '', `${HABITAT_LABEL[here.habitat].toLowerCase()}, ${clock(here.hour)}`), el('span', 'idn-state', heardOnly ? '' : q.state));
    const sketch = document.createElement('canvas');
    sketch.className = 'idn-sketch';
    const notes = el('ul', 'idn-notes');
    marks.forEach((id) => {
      const li = el('li', q.before.has(id) ? 'before' : id === q.fresh ? 'fresh' : '', guide.mark(q.id, id)!.text);
      if (doubt?.mark === id) li.classList.add('doubt');
      notes.append(li);
    });
    q.fresh = null;
    this.page.append(head, sketch, notes);
    if (doubt) this.page.append(el('p', 'idn-margin', doubt.text));
    if (pencilled) this.page.append(el('p', 'idn-say', 'In pencil for now. Keep watching, or compare them in your field book.'));
    if (q.asking) {
      const list = el('ol', 'idn-choices');
      const row = (n: number, name: string, line: string, cls = '') => {
        const b = el('button', cls) as HTMLButtonElement;
        b.type = 'button';
        b.dataset.n = String(n);
        b.classList.toggle('on', n - 1 === q.at);
        b.append(el('kbd', '', String(n)), el('b', '', name));
        if (line) b.append(el('i', '', line));
        const li = document.createElement('li');
        li.append(b);
        list.append(li);
      };
      choices.forEach((id, i) => row(i + 1, guide.kind(id)!.name, this.check(id, q.id, marks), s!.guess === id ? 'pencilled' : ''));
      row(choices.length + 1, 'Not sure yet', 'the notes will keep in your field book', 'unsure');
      this.page.append(el('p', 'idn-ask', choices.length === 1 ? 'Nothing else looks like this' : doubt ? 'What is it, then?' : 'What could it be?'), list);
      if (rest.length) this.page.append(el('p', 'idn-say', `To be sure, look at ${partWords(rest)}.`));
    }
    if (heardOnly && kind.call) drawVoice(sketch, kind.call, q.id);
    else drawPartial(sketch, kind as FaunaRecord, marks.map((m) => guide.mark(q.id, m)!.part));
  }
}
