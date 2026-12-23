import type { Expedition, ExpeditionEvent } from '../nature/Expedition';
import { toolRecord } from '../nature/Toolkit';
import { toolGlyph } from './Toolbar';
import { whenFor } from '../nature/Suggest';
import { words } from '../nature/Insight';
import type { SceneManager } from '../world/SceneManager';
import './progress.css';

const CARD_SECONDS = 13;
const TOOL_SECONDS = 18;
/** Abilities that speak when the player takes in a place, and so need the gesture explained once. */
const TAKING_IN = new Set(['odd_one_out', 'stand_reading', 'ground_for_trees', 'animal_hours', 'water_glance', 'water_tenants', 'ghost_pool', 'water_upstream', 'light_left', 'weather_tomorrow', 'map_in_the_head', 'sun_and_star_north', 'way_home']);

interface Card {
  heading: string;
  title: string;
  text: string;
  tip?: string;
  /** Whether it is still worth saying by the time its turn comes. */
  still?: () => boolean;
}

/** The quiet side of getting better: a card when something has been learned, and a slip for the trip in hand. */
export class ProgressNotes {
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly lead: HTMLElement;
  private readonly slip: HTMLElement;
  private readonly card: HTMLElement;
  private readonly tool: HTMLElement;
  private readonly queue: Card[] = [];
  /** The key a tool is on. Set by whoever owns the toolbar. */
  keyFor: (tool: string) => string | null = () => null;
  toast: (message: string, kind: string) => void = () => undefined;
  private toolTimer = 0;
  private readonly earned: string[] = [];
  private timer = 0;
  private explained = false;

  constructor(host: HTMLElement, lead: HTMLElement, scene: SceneManager, expedition: Expedition) {
    this.scene = scene;
    this.expedition = expedition;
    this.lead = lead;
    this.slip = document.createElement('div');
    this.slip.className = 'trip-slip';
    this.card = document.createElement('aside');
    this.card.className = 'craft-card hidden';
    this.tool = document.createElement('aside');
    this.tool.className = 'tool-card hidden';
    host.append(this.slip, this.card, this.tool);
  }

  announce(e: ExpeditionEvent): void {
    // Shown on the next beat, once the places that come with it are on the map.
    if (e.type === 'tool') this.earned.push(e.tool);
    else if (e.type === 'case_sealed') this.queue.push({ heading: 'A story you cannot read yet', title: e.case.title, text: e.case.tease ?? '', still: () => this.expedition.lacking(e.case).length > 0 });
    else if (e.type === 'survey') {
      const title = this.expedition.cases.get(e.caseId)?.title;
      const open = this.expedition.openCases.some((c) => c.id === e.caseId);
      if (e.done && e.finding && open) this.toast(`<b>${e.finding}.</b> Pinned to the evidence for ${title}.`, 'goal');
      else if (!e.done) this.toast('Good. One more like that, somewhere else here, would tell you something.', 'info');
      this.scene.cues?.pencil();
    } else if (e.type === 'craft') {
      const tip = !this.explained && TAKING_IN.has(e.step.id) ? 'Hold <kbd>V</kbd> on nothing in particular to take in where you are: the view, the ground, water or the sky.' : undefined;
      if (tip) this.explained = true;
      this.queue.push({ heading: e.craft.name, title: e.step.title, text: e.step.gives, tip });
    } else if (e.type === 'trip_offered') {
      this.queue.push({ heading: 'An assignment of Maren’s', title: e.trip.title, text: 'It is in your logbook, under Crafts & trips. There is no hurry about it.' });
    } else if (e.type === 'trip_done') {
      this.queue.push({ heading: 'Field trip finished', title: e.trip.title, text: 'Maren’s own note on it is among her pages now.' });
    } else if (e.type === 'trip_step') this.render(e.step.text);
    if (e.type === 'trip_step' || e.type === 'trip_done') this.scene.cues?.pencil();
    if (e.type === 'craft') this.scene.cues?.newPage();
  }

  /** The quiet moment when a tool joins the bar: what it is, what it shows, and which question it may answer. */
  private present(id: string): void {
    const t = toolRecord(id);
    if (!t) return;
    const known = new Set([...this.expedition.openCases, ...this.expedition.sealedCases].map((c) => c.id));
    const uses = this.expedition.usesFor(t.id);
    const next = uses.find((c) => known.has(c.id)) ?? uses[0];
    const helps = !next ? '' : known.has(next.id) ? `It may be what you need for “${next.title}”.` : 'You have not come to the place it is for. You will know it when you do.';
    const key = this.keyFor(id);
    this.tool.innerHTML = `${toolGlyph(id)}<div><small>Now in your pack${key ? `, on key ${key}` : ''}</small><h3>${t.name}</h3><p>${t.gives}</p><p>${t.notice}</p>${helps ? `<p class="helps">${helps}</p>` : ''}</div>`;
    this.tool.classList.remove('hidden', 'leaving');
    this.toolTimer = TOOL_SECONDS;
  }

  /** What is still to be done on the survey of a case, in one line for the corner of the screen. */
  nextTask(caseId: string): string {
    const left = this.expedition.survey(caseId).filter((s) => !s.done && (!s.task.tool || this.expedition.tools.has(s.task.tool)));
    // Measurements first: they are what the place has over a walk.
    const next = left.find((s) => s.task.act) ?? left[0];
    if (!next) return '';
    const key = next.task.tool ? this.keyFor(next.task.tool) : null;
    const some = next.count ? ` ${words(next.count).replace(/^./, (c) => c.toUpperCase())} done.` : '';
    return `<p class="next-task">${key ? `<kbd>${key}</kbd> ` : ''}${next.task.text}${some}</p>`;
  }

  /** Forgets anything still waiting to be shown, as when another game is loaded. */
  clear(): void {
    this.queue.length = 0;
    this.timer = 0;
    this.card.classList.add('hidden');
    this.toolTimer = 0;
    this.earned.length = 0;
    this.tool.classList.add('hidden');
  }

  /** Call about once a second. */
  update(dt: number): void {
    this.render();
    // Nothing is said while the player is looking through the glasses; it keeps.
    if (this.scene.binoculars.raised) return;
    const tool = this.toolTimer > 6 ? undefined : this.earned.shift();
    if (tool) this.present(tool);
    if (this.toolTimer > 0) {
      this.toolTimer -= dt;
      this.tool.classList.toggle('leaving', this.toolTimer <= 1);
      if (this.toolTimer <= 0) this.tool.classList.add('hidden');
    }
    if (this.timer > 0) {
      this.timer -= dt;
      this.card.classList.toggle('leaving', this.timer <= 1);
      if (this.timer > 0) return;
      this.card.classList.add('hidden');
    }
    let next = this.queue.shift();
    while (next?.still && !next.still()) next = this.queue.shift();
    if (!next) return;
    this.card.innerHTML = `<small>${next.heading}</small><h3>${next.title}</h3><p>${next.text}</p>${next.tip ? `<p class="tip">${next.tip}</p>` : ''}`;
    this.card.classList.remove('hidden', 'leaving');
    this.timer = CARD_SECONDS;
  }

  private render(finished?: string): void {
    const { trips } = this.expedition;
    const { listening } = trips;
    const trip = listening?.trip ?? (trips.hand ? trips.get(trips.hand) : undefined);
    let html = '';
    if (trip) {
      const now = { season: this.scene.season, hour: this.scene.hour };
      // The step that can be met soonest; failing that, whichever comes first.
      const steps = trips.remaining(trip).map((step) => ({ step, when: whenFor(step, now) })).sort((a, b) => (a.when?.soon ?? 3) - (b.when?.soon ?? 3));
      const step = listening?.step ?? steps[0]?.step;
      if (step) {
        const when = steps.find((s) => s.step === step)?.when;
        const got = trips.got(trip.id, step.id).length;
        const tail = listening ? '' : !when ? `For ${step.seasons!.join(' or ')}.` : when.phrase ? `${when.phrase}.` : step.n > 1 && got ? `${got === 1 ? 'One' : words(got).replace(/^./, (c) => c.toUpperCase())} so far, of ${words(step.n)}.` : '';
        html = `<b>${trip.title}</b><p>${listening ? 'Keep still. Listen.' : `${step.short}. ${tail}`}</p>${listening ? `<i style="width:${Math.round(listening.share * 100)}%"></i>` : ''}`;
      }
    }
    if (finished) html ||= `<p>${finished}</p>`;
    if (this.slip.innerHTML !== html) this.slip.innerHTML = html;
    this.slip.style.top = `${this.lead.offsetTop + this.lead.offsetHeight + (this.lead.textContent ? 16 : 0)}px`;
  }
}
