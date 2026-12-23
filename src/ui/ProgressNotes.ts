import type { Expedition, ExpeditionEvent } from '../nature/Expedition';
import type { FieldStudyHooks } from './FieldStudy';
import { toolRecord } from '../nature/Toolkit';
import { picture } from './pack/pictures';
import { whenFor } from '../nature/Suggest';
import { quarter, words } from '../nature/Insight';
import { AGAIN, windSuits } from '../nature/Survey';
import type { SceneManager } from '../world/SceneManager';
import './progress.css';

/** Abilities that speak when the player takes in a place, and so need the gesture explained once. */
const TAKING_IN = new Set(['odd_one_out', 'stand_reading', 'ground_for_trees', 'animal_hours', 'water_glance', 'water_tenants', 'ghost_pool', 'water_upstream', 'light_left', 'weather_tomorrow', 'map_in_the_head', 'sun_and_star_north', 'way_home']);

/** The quiet side of getting better: a card in the notice queue when something has been learned, and a slip for the trip in hand. */
export class ProgressNotes {
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly slip: HTMLElement;
  private readonly toast: FieldStudyHooks['toast'];
  /** The key a tool is on. Set by whoever owns the toolbar. */
  keyFor: (tool: string) => string | null = () => null;
  private readonly earned: string[] = [];
  private explained = false;

  constructor(host: HTMLElement, scene: SceneManager, expedition: Expedition, toast: FieldStudyHooks['toast']) {
    this.scene = scene;
    this.expedition = expedition;
    this.toast = toast;
    this.slip = document.createElement('div');
    this.slip.className = 'trip-slip';
    host.append(this.slip);
  }

  private card(heading: string, title: string, text: string, tip = '', leads?: string, still?: () => boolean): void {
    this.toast(`<small>${heading}</small><h3>${title}</h3><p>${text}</p>${tip ? `<p class="tip">${tip}</p>` : ''}`, 'craft', { page: 'craft-card', fresh: Infinity, leads, still });
  }

  announce(e: ExpeditionEvent): void {
    // Shown on the next beat, once the places that come with it are on the map.
    if (e.type === 'tool') this.earned.push(e.tool);
    else if (e.type === 'case_sealed') this.card('A story you cannot read yet', e.case.title, e.case.tease ?? '', '', 'mysteries', () => this.expedition.lacking(e.case).length > 0);
    else if (e.type === 'survey') {
      const title = this.expedition.cases.get(e.caseId)?.title;
      const open = this.expedition.openCases.some((c) => c.id === e.caseId);
      if (e.done && e.finding && open) this.toast(`<b>${e.finding}.</b> Pinned to the evidence for ${title}.`, 'goal', { leads: `case:${e.caseId}` });
      else if (!e.done && e.task.with) this.toast('Water changes from week to week. Take this reading and the other within a day or two of each other, or there is no comparing them.', 'info');
      else if (!e.done) this.toast('Good. One more like that, somewhere else here, would tell you something.', 'info');
      this.scene.cues?.pencil();
    } else if (e.type === 'craft') {
      const tip = !this.explained && TAKING_IN.has(e.step.id) ? 'Hold <kbd>V</kbd> on nothing in particular to take in where you are: the view, the ground, water or the sky.' : undefined;
      if (tip) this.explained = true;
      this.card(e.craft.name, e.step.title, e.step.gives, tip, `craft:${e.craft.id}`);
    } else if (e.type === 'trip_offered') {
      this.toast('Maren left you something to do. It is in your field book, under Skills: {}.', 'event', { join: `<b>${e.trip.title}</b>`, leads: `trip:${e.trip.id}` });
    } else if (e.type === 'trip_done') {
      this.card('Field trip finished', e.trip.title, 'Maren’s own note on it is among her pages now.', '', `letters:${e.trip.id}`);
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
    this.toast(`${picture(id, { size: 84 })}<div><small>Now in your pack${key ? `, on key ${key}` : ''}</small><h3>${t.name}</h3><p>${t.gives}</p><p>${t.notice}</p>${helps ? `<p class="helps">${helps}</p>` : ''}</div>`, 'tool', { page: 'tool-card' });
  }

  /** What is still to be done on the survey of a case, in one line for the corner of the screen. */
  nextTask(caseId: string): string {
    const counsel = this.expedition.reasoning.counsel(caseId, this.scene.season);
    if (counsel) return `<p class="next-task">${counsel}</p>`;
    const left = this.expedition.survey(caseId).filter((s) => !s.done && this.expedition.meant(caseId, s.task.id) && (!s.task.tool || this.expedition.tools.has(s.task.tool)));
    // Measurements first: they are what the place has over a walk.
    const next = left.find((s) => s.task.act) ?? left[0];
    if (!next) return '';
    const key = next.task.tool ? this.keyFor(next.task.tool) : null;
    const some = next.stale ? ` ${AGAIN}` : next.count && (next.task.n ?? 1) > 1 ? ` ${words(next.count).replace(/^./, (c) => c.toUpperCase())} done.` : '';
    const { windFrom: from, windMs: ms } = this.scene.weatherNow;
    const calm = next.task.wind && this.scene.season === next.task.seasons?.[0] && !windSuits(next.task, { from, ms }) ? ` Not just now: the wind is ${ms < 2.5 ? 'too light' : `in the ${quarter(from)}`}.` : '';
    return `<p class="next-task">${key ? `<kbd>${key}</kbd> ` : ''}${next.task.text}${calm}${some}</p>`;
  }

  /** Forgets anything still waiting to be shown, as when another game is loaded. */
  clear(): void {
    this.earned.length = 0;
  }

  /** Call about once a second. */
  update(): void {
    this.render();
    for (const id of this.earned.splice(0)) this.present(id);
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
  }
}
