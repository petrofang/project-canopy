import { joinWords } from '../nature/Catalogue';
import './notices.css';

/**
 * How much a notice matters:
 * - `whisper`: nice to know. Waits for a calm moment and is dropped if none comes.
 * - `note`: ordinary news of the valley.
 * - `news`: something the player should not miss. Never dropped.
 * - `gift`: a new tool in the pack. Goes before all other news.
 * - `answer`: a reply to what the player did this instant. Shown at once.
 */
export type Priority = 'whisper' | 'note' | 'news' | 'gift' | 'answer';

/**
 * What the player is doing: free to read, attending to something else, with an eye to the glasses, or behind a full
 * page such as the logbook. In the last two, only answers are shown.
 */
export type Attention = 'free' | 'busy' | 'glassing' | 'covered';

export interface NoticeOptions {
  /** Style of the line, as the class `t-<kind>`. */
  kind?: string;
  /** Notices of one group that meet in the queue are shown together, a line each. */
  group?: string;
  /** Fills the `{}` in the text. Notices that differ only in this are merged into one list. */
  join?: string;
  /** Seconds after which it is no longer worth saying, if sooner than usual. */
  fresh?: number;
  /** Something longer, with a heading: drawn on a card of this class instead of across the view. */
  page?: string;
  /** Page of the field book that says more (see ui/book/route.ts). While the notice is up, the book opens there. */
  leads?: string;
  /** Called as it is shown, with the element it is written in. */
  onShow?: (el: HTMLElement) => void;
  /** Asked when its turn comes: whether it is still true. */
  still?: () => boolean;
}

export interface NoticeLine {
  text: string;
  kind: string;
  items: string[];
}

export interface Notice {
  priority: Priority;
  group: string | null;
  fresh: number;
  page: string | null;
  leads: string | null;
  onShow: ((el: HTMLElement) => void) | null;
  still: (() => boolean) | null;
  lines: NoticeLine[];
  /** Seconds spent in the queue, and on screen. */
  waited: number;
  shown: number;
}

const RANK: Record<Priority, number> = { whisper: 0, note: 1, news: 2, gift: 3, answer: 4 };
/** Seconds after which a waiting notice is no longer worth showing. */
const STALE: Record<Priority, number> = { whisper: 25, note: 90, news: Infinity, gift: Infinity, answer: 4 };
/** Seconds after which important news stops waiting for the player to be free. */
const PATIENCE = 30;
/** Quiet between one notice and the next. */
const GAP = 0.6;
/** Seconds after which a notice on screen takes no more additions. */
const SETTLED = 2.5;
const MAX_LINES = 4;
const MAX_WAITING = 14;

/** A title that ends in a question mark needs no full stop after it. */
const lineText = (l: NoticeLine) => l.text.replace('{}', () => joinWords(l.items)).replace(/(\?(?:<\/\w+>)?)\./g, '$1');

/** Seconds needed to read some marked-up text at an easy pace. */
export function readingTime(html: string, most = 16): number {
  const words = html.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return Math.min(most, Math.max(3, 1.8 + words * 0.32));
}

/** One message at a time, the most important first. Pure logic; {@link Notices} draws it. */
export class NoticeQueue {
  current: Notice | null = null;
  private waiting: Notice[] = [];
  private gap = 0;

  get pending(): number {
    return this.waiting.length;
  }

  say(text: string, priority: Priority = 'note', o: NoticeOptions = {}): void {
    const line: NoticeLine = { text, kind: o.kind ?? priority, items: o.join === undefined ? [] : [o.join] };
    const group = o.group ?? null;
    const all = this.current ? [this.current, ...this.waiting] : this.waiting;
    for (const n of all) {
      if (n.group !== group) continue;
      const same = n.lines.find((l) => l.text === text);
      // Words already being read should not change under the reader's eye.
      if (n === this.current && n.shown > SETTLED && !(same && o.join === undefined)) continue;
      if (same) {
        if (o.join !== undefined && !same.items.includes(o.join)) same.items.push(o.join);
        n.leads = o.leads ?? n.leads;
        n.shown = Math.min(n.shown, 1);
        return this.raise(n, priority);
      }
      if (group && n.lines.length < MAX_LINES) {
        n.lines.push(line);
        n.leads ??= o.leads ?? null;
        n.shown = Math.min(n.shown, 1);
        return this.raise(n, priority);
      }
    }
    const made: Notice = { priority, group, fresh: o.fresh ?? STALE[priority], page: o.page ?? null, leads: o.leads ?? null, onShow: o.onShow ?? null, still: o.still ?? null, lines: [line], waited: 0, shown: 0 };
    if (priority !== 'answer') {
      this.waiting.push(made);
      if (this.waiting.length > MAX_WAITING) this.waiting.splice(this.waiting.indexOf(this.least()), 1);
      return;
    }
    // A reply cannot wait. What it interrupts comes back, unless it had been up long enough to read.
    const was = this.current;
    const returns = was && (was.priority === 'answer' ? was.page && !made.page : was.priority !== 'whisper');
    if (returns && was.shown < this.stay(was) * 0.5) this.waiting.unshift({ ...was, shown: 0, waited: 0 });
    this.current = made;
  }

  private raise(n: Notice, priority: Priority): void {
    if (RANK[priority] > RANK[n.priority] && priority !== 'answer') n.priority = priority;
  }

  private least(): Notice {
    return this.waiting.reduce((a, b) => (RANK[b.priority] < RANK[a.priority] ? b : a));
  }

  private stay(n: Notice): number {
    if (!n.page) return readingTime(this.textOf(n));
    // A find can be read again in the logbook, so its card is only a glimpse, and shorter still with a new tool waiting.
    if (n.priority === 'answer') return Math.min(this.waiting.some((w) => w.priority === 'gift') ? 3.5 : 9, readingTime(this.textOf(n)));
    return readingTime(this.textOf(n), 24);
  }

  textOf(n: Notice): string {
    return n.lines.map(lineText).join(' ');
  }

  update(dt: number, attention: Attention = 'free'): void {
    const now = this.current;
    const away = attention === 'covered' || attention === 'glassing';
    if (now && (!away || (now.priority === 'answer' && !(now.page && attention === 'covered')))) {
      now.shown += dt;
      if (now.shown >= this.stay(now)) this.dismiss();
    }
    // Nothing goes stale behind a page the player is reading.
    if (!away) {
      for (const n of this.waiting) n.waited += dt;
      this.waiting = this.waiting.filter((n) => n.waited < n.fresh && (n.still?.() ?? true));
    }
    this.gap -= dt;
    if (this.current || this.gap > 0 || away) return;
    const able = this.waiting.filter((n) => attention === 'free' || n.priority === 'answer' || ((n.priority === 'news' || n.priority === 'gift') && n.waited > PATIENCE));
    if (!able.length) return;
    const next = able.reduce((a, b) => (RANK[b.priority] > RANK[a.priority] ? b : a));
    this.waiting.splice(this.waiting.indexOf(next), 1);
    this.current = next;
  }

  /** Takes back whatever was going to be said about something joined into a list, such as a question since answered. */
  retract(item: string): void {
    const keep = (n: Notice) => {
      n.lines = n.lines.filter((l) => !l.items.includes(item) || (l.items = l.items.filter((k) => k !== item)).length > 0);
      return n.lines.length > 0;
    };
    this.waiting = this.waiting.filter(keep);
    if (this.current && !keep(this.current)) this.current = null;
  }

  /** Puts the current notice away. Returns whether there was one. */
  dismiss(): boolean {
    if (!this.current) return false;
    this.current = null;
    this.gap = GAP;
    return true;
  }

  /** Forgets all but the news and any pages, as after a night's sleep. */
  settle(): void {
    const lasting = (n: Notice) => n.priority === 'news' || n.priority === 'gift' || (!!n.page && n.priority !== 'answer');
    this.waiting = this.waiting.filter(lasting);
    if (this.current && lasting(this.current) && this.current.shown < 2) this.waiting.unshift({ ...this.current, shown: 0 });
    this.current = null;
    this.gap = 0;
  }

  clear(): void {
    this.waiting = [];
    this.current = null;
    this.gap = 0;
  }
}

/** The one line of writing low in the view where the valley, and every system in it, speaks to the player. */
export class Notices {
  readonly queue = new NoticeQueue();
  private readonly el: HTMLElement;
  private readonly page: HTMLElement;
  private shown: Notice | null = null;
  private html = '';
  private last = performance.now();

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'notice';
    host.prepend(this.el);
    this.page = document.createElement('aside');
    this.page.className = 'notice-page lesson';
    host.before(this.page);
    for (const el of [this.el, this.page]) {
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
    }
  }

  /** Tells the player something. `text` may carry simple markup, so never pass it anything the player typed. */
  say(text: string, priority: Priority = 'note', options: NoticeOptions = {}): void {
    this.queue.say(text, priority, options);
    if (priority === 'answer') this.draw();
  }

  dismiss(): boolean {
    const had = this.queue.dismiss();
    this.draw();
    return had;
  }

  /** Runs on the wall clock, so slow frames do not stretch the time given for reading. */
  update(attention: Attention): void {
    const now = performance.now();
    this.queue.update(Math.min(1, (now - this.last) / 1000), attention);
    this.last = now;
    this.draw();
  }

  private draw(): void {
    const n = this.queue.current;
    this.el.classList.toggle('on', !!n && !n.page);
    this.el.classList.toggle('answer', n?.priority === 'answer');
    if (n?.page) this.page.className = `notice-page ${n.page} on`;
    else this.page.classList.remove('on');
    if (!n) {
      this.shown = null;
      return;
    }
    const html = n.page ? n.lines.map(lineText).join('') : n.lines.map((l) => `<p class="t-${l.kind}">${lineText(l)}</p>`).join('');
    if (this.shown === n && html === this.html) return;
    const el = n.page ? this.page : this.el;
    el.innerHTML = html;
    if (this.shown !== n) n.onShow?.(el);
    this.shown = n;
    this.html = html;
  }
}
