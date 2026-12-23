import type { Expedition, ExpeditionEvent } from '../nature/Expedition';
import { whenFor } from '../nature/Suggest';
import { words } from '../nature/Insight';
import type { SceneManager } from '../world/SceneManager';
import './progress.css';

const CARD_SECONDS = 13;
/** Abilities that speak when the player takes in a place, and so need the gesture explained once. */
const TAKING_IN = new Set(['odd_one_out', 'stand_reading', 'ground_for_trees', 'animal_hours', 'water_glance', 'water_tenants', 'ghost_pool', 'water_upstream', 'light_left', 'weather_tomorrow', 'map_in_the_head', 'sun_and_star_north', 'way_home']);

interface Card {
  heading: string;
  title: string;
  text: string;
  tip?: string;
}

/** The quiet side of getting better: a card when something has been learned, and a slip for the trip in hand. */
export class ProgressNotes {
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly lead: HTMLElement;
  private readonly slip: HTMLElement;
  private readonly card: HTMLElement;
  private readonly queue: Card[] = [];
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
    host.append(this.slip, this.card);
  }

  announce(e: ExpeditionEvent): void {
    if (e.type === 'craft') {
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

  /** Forgets anything still waiting to be shown, as when another game is loaded. */
  clear(): void {
    this.queue.length = 0;
    this.timer = 0;
    this.card.classList.add('hidden');
  }

  /** Call about once a second. */
  update(dt: number): void {
    this.render();
    if (this.timer > 0) {
      this.timer -= dt;
      this.card.classList.toggle('leaving', this.timer <= 1);
      if (this.timer > 0) return;
      this.card.classList.add('hidden');
    }
    const next = this.queue.shift();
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
