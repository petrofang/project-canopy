import type { Expedition, ExpeditionEvent } from '../nature/Expedition';
import { FIELD_TOOLS, OBSTACLE_TEXT, pickSubject, studySeconds, type FocusTarget } from '../nature/Field';
import type { PlaceId } from '../nature/Land';
import type { CatalogueEntry, RecordResult } from '../nature/Logbook';
import type { Observable, Observation } from '../nature/types';
import type { SceneManager } from '../world/SceneManager';
import { readingTime, type NoticeOptions } from './Notices';
import placesData from '../data/places.json';

const PICK_INTERVAL = 0.12;
/** Seconds the question stands in full before it folds to its title. */
const LEAD_SECONDS = 9;
/** Finds after which the player no longer needs telling how to look closely. */
const PRACTISED = 8;
/** Vertical field of view while looking closely, by eye and through each tool. */
const FOV = { stars: 56, eye: 40, loupe: 26, binoculars: 13 };

const UNKNOWN_LABEL: Record<string, string> = {
  tree: 'A tree you have not recorded', shrub: 'An unfamiliar shrub', wildflower: 'An unfamiliar wildflower', fern: 'An unfamiliar fern',
  moss: 'A moss you do not know', lichen: 'A lichen you do not know', fungus: 'An unfamiliar fungus', graminoid: 'A grass or sedge you do not know',
  bird: 'An unfamiliar bird', mammal: 'An animal you have not recorded', amphibian: 'Something small and damp', reptile: 'A reptile you do not know',
  sky: 'A figure among the stars', fish: 'A fish', insect: 'An unfamiliar insect', other_invertebrate: 'A small creature you do not know', evidence: 'Something odd about this',
};

export interface FieldStudyHooks {
  /** Everything near the player that can be looked at. */
  subjects(): Observable[];
  /** What the eye rests on in the sky, in the given direction. */
  sky?(dx: number, dy: number, dz: number): Observable | null;
  toast(message: string, kind: string, options?: NoticeOptions): void;
  /** Takes back anything still waiting to be said about a subject. */
  retract(item: string): void;
  /** Something worth telling the tutorial. */
  progress(event: 'look' | 'ready' | 'answer'): void;
  cue(kind: 'write' | 'discover' | 'solved' | 'page' | 'tool'): void;
  sketch?(entry: CatalogueEntry): HTMLCanvasElement | null;
}

/**
 * Looking closely: aim, hold steady while the ring fills, and the subject goes into the logbook. Shows
 * the field card for new finds and the question currently being pursued.
 */
export class FieldStudy {
  /** Set while the look key or button is held. */
  looking = false;
  /** Give the distance and direction of the next question, instead of directions in words. */
  guided = false;
  /** Keep the question to its title for now. */
  hushed = false;
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly hooks: FieldStudyHooks;
  private readonly ring: HTMLElement;
  private readonly label: HTMLElement;
  private readonly card: HTMLElement;
  private readonly lead: HTMLElement;
  private readonly vignette: HTMLElement;
  private target: FocusTarget | null = null;
  private held: Observable | null = null;
  private progress = 0;
  private pickTimer = 0;
  private slowTimer = 0;
  private cardTimer = 0;
  private doneId: string | null = null;
  private leadTimer = 0;
  private leadKey = '';

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, hooks: FieldStudyHooks) {
    this.scene = scene;
    this.expedition = expedition;
    this.hooks = hooks;
    const host = document.createElement('div');
    host.className = 'field-study';
    host.innerHTML = `
      <div class="look-vignette"></div>
      <svg class="look-ring" viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"></circle><circle class="fill" cx="22" cy="22" r="19" pathLength="1"></circle></svg>
      <div class="look-label"></div>
      <aside class="find-card hidden"></aside>
      <div class="lead-question"></div>`;
    root.appendChild(host);
    const q = (s: string) => host.querySelector<HTMLElement>(s)!;
    this.ring = q('.look-ring');
    this.label = q('.look-label');
    this.card = q('.find-card');
    this.lead = q('.lead-question');
    this.vignette = q('.look-vignette');
    expedition.onEvent = (e) => this.announce(e);
  }

  /** What the player is aiming at right now, for tools that act on it. */
  get subject(): Observable | null {
    return this.target?.subject ?? null;
  }

  /** The player is watching something alive, looking closely, or reading the card of a find. */
  get watching(): boolean {
    return this.looking || this.reading || this.target?.subject.kind === 'fauna';
  }

  /** A find card is up. */
  get reading(): boolean {
    return this.cardTimer > 0;
  }

  /** Opens the question in full, for a while. */
  showLead(): void {
    this.hushed = false;
    this.leadTimer = readingTime(this.lead.textContent ?? '') + LEAD_SECONDS;
    this.lead.classList.remove('slim');
  }

  private moment(x: number, z: number): Omit<Observation, 'kind' | 'id'> {
    const land = this.scene.terrain.land;
    return {
      day: this.scene.day,
      season: this.scene.season,
      hour: this.scene.hour,
      habitat: land.habitatAt(x, z),
      elevationM: land.elevationM(x, z),
      x,
      z,
    };
  }

  /** Records something noticed by other means, such as larvae in the kick-net. */
  note(subject: Observable): RecordResult | null {
    const p = this.scene.player.position;
    const at = subject.kind === 'sky' ? this.moment(p.x, p.z) : this.moment(subject.x, subject.z);
    return this.expedition.observe({ ...at, kind: subject.kind, id: subject.id, state: subject.state });
  }

  update(dt: number): void {
    this.pickTimer -= dt;
    if (this.pickTimer <= 0) {
      this.pickTimer = PICK_INTERVAL;
      this.pick();
    }
    this.slowTimer -= dt;
    if (this.slowTimer <= 0) {
      this.slowTimer = 1;
      const p = this.scene.player.position;
      const place = this.scene.terrain.land.placeAt(p.x, p.z);
      if (place) this.expedition.arrive(place.id as PlaceId, this.moment(p.x, p.z));
      this.renderLead();
    }
    this.leadTimer -= dt;
    this.lead.classList.toggle('slim', this.hushed || this.leadTimer <= 0);
    if (this.cardTimer > 0 && (this.cardTimer -= dt) <= 0) this.card.classList.add('leaving');

    const t = this.target;
    const tiny = t?.obstacle !== 'too_far' && !!t && t.distance < 2.2 && t.subject.radius < 0.12;
    const stars = t?.subject.kind === 'sky' && t.subject.id !== 'moon';
    const zoom = !this.looking ? null : stars ? FOV.stars : tiny && this.expedition.tools.has('loupe') ? FOV.loupe : this.expedition.tools.has('binoculars') && (t?.distance ?? 99) > 6 ? FOV.binoculars : FOV.eye;
    this.scene.setZoom(zoom);
    this.vignette.classList.toggle('on', this.looking && zoom !== FOV.eye && zoom !== FOV.stars);
    // Known figures show their lines at a glance; new ones are traced as you study them.
    this.scene.atmosphere.nightSky.showFigure(stars ? t.subject.id : null, this.isNewSky(t) ? this.progress : 0.5);

    if (!this.looking || !t || t.obstacle || t.subject.id === this.doneId) {
      this.progress = Math.max(0, this.progress - dt * 3);
      if (!this.looking) this.doneId = null;
    } else {
      if (this.held?.id !== t.subject.id) this.progress = 0;
      this.held = t.subject;
      this.progress += dt / studySeconds(this.isNew(t.subject), t.distance);
      if (this.progress >= 1) this.finish(t);
    }
    this.ring.style.setProperty('--p', String(Math.min(1, this.progress)));
    this.ring.classList.toggle('on', this.looking || this.progress > 0.02);
  }

  private isNewSky(t: FocusTarget | null): boolean {
    return !!t && this.isNew(t.subject);
  }

  private isNew(s: Observable): boolean {
    const e = this.expedition.logbook.entry(s.id, s.kind);
    return !e || this.expedition.logbook.level(e) === 'unknown';
  }

  private pick(): void {
    const cam = this.scene.camera;
    const m = cam.matrixWorld.elements;
    const eye = { x: m[12], y: m[13], z: m[14], dx: -m[8], dy: -m[9], dz: -m[10] };
    const book = this.expedition.logbook;
    this.target = pickSubject(
      eye,
      this.hooks.subjects(),
      this.expedition.tools,
      (s) => {
        const g = book.entry(s.id, s.kind)?.group;
        return g === 'moss' || g === 'lichen' ? s.radius < 0.16 : s.radius < 0.02;
      },
      (s) => this.blocked(eye, s),
    );
    if ((!this.target || this.target.obstacle) && eye.dy > 0.06) {
      const s = this.hooks.sky?.(eye.dx, eye.dy, eye.dz);
      if (s && !this.blocked(eye, s)) this.target = { subject: s, distance: 100, obstacle: null, byEar: false };
    }
    this.renderLabel();
  }

  /** Marches the line of sight over the ground. */
  private blocked(eye: { x: number; y: number; z: number }, s: Observable): boolean {
    const d = Math.hypot(s.x - eye.x, s.z - eye.z);
    if (d < 6) return false;
    const step = Math.max(1.5, d / 40);
    for (let at = step; at < d - 2; at += step) {
      const t = at / d;
      if (this.scene.terrain.heightAt(eye.x + (s.x - eye.x) * t, eye.z + (s.z - eye.z) * t) > eye.y + (s.y - eye.y) * t + 0.15) return true;
    }
    return false;
  }

  private renderLabel(): void {
    const t = this.target;
    const entry = t ? this.expedition.logbook.entry(t.subject.id, t.subject.kind) : undefined;
    if (!t || !entry) {
      this.label.textContent = '';
      return;
    }
    const level = this.expedition.logbook.level(entry);
    const name = level === 'unknown' ? (UNKNOWN_LABEL[entry.group] ?? 'Something new') : entry.name;
    const state = t.subject.state && !t.byEar ? ` · ${t.subject.state}` : '';
    const help = t.obstacle
      ? OBSTACLE_TEXT[t.obstacle]
      : t.byEar && !this.looking
        ? 'You can hear it. Hold <kbd>V</kbd> to listen.'
        : level === 'unknown' && !this.looking && this.expedition.logbook.progress().found < PRACTISED
          ? 'Hold <kbd>V</kbd> or right mouse to look closely.'
          : '';
    const text = `<b class="${level}">${name}</b>${state}${help ? `<span>${help}</span>` : ''}`;
    if (this.label.innerHTML !== text) this.label.innerHTML = text;
  }

  private finish(t: FocusTarget): void {
    this.progress = 0;
    this.doneId = t.subject.id;
    const state = t.byEar ? 'heard' : t.subject.state;
    const result = this.note({ ...t.subject, state });
    if (result?.suppressed) this.hooks.toast(`${result.entry.name}: already noted here.`, 'info');
    this.renderLabel();
  }

  // ---------------------------------------------------------------- telling the player

  private announce(e: ExpeditionEvent): void {
    const { toast, cue } = this.hooks;
    switch (e.type) {
      case 'recorded':
        this.showFind(e.result);
        if (e.result.entry.kind !== 'place') this.hooks.progress('look');
        cue(e.result.isNew ? 'discover' : 'write');
        break;
      case 'case_open':
        toast('Something to puzzle out: {}.', 'event', { group: `arrival:${e.case.place}`, join: e.case.title, fresh: 25 });
        break;
      case 'case_ready':
        toast('You have enough to argue {}. Open the logbook with <kbd>Tab</kbd> and make your case.', 'goal', { join: `<b>${e.case.title}</b>` });
        this.hooks.progress('ready');
        break;
      case 'case_solved':
        cue('solved');
        // By the time the book is closed, these are old news.
        this.hooks.retract(`<b>${e.case.title}</b>`);
        this.hooks.retract(e.case.title);
        this.hooks.progress('answer');
        break;
      case 'tool': {
        const tool = FIELD_TOOLS.find((t) => t.id === e.tool)!;
        toast(`You now carry Maren's <b>${tool.name.toLowerCase()}</b>. ${tool.gives}`, 'goal', { group: 'reward' });
        cue('tool');
        break;
      }
      case 'page':
        cue('page');
        break;
      case 'place_revealed':
        toast('Marked on your map: {}.', 'goal', { group: 'reward', join: e.name });
        break;
      case 'place_reached':
        toast(e.name, 'place', { group: `arrival:${e.place}`, fresh: 25 });
        break;
      case 'rank':
        toast(`Your notes are getting good. You could call yourself a ${e.title.toLowerCase()}.`, 'event');
        break;
    }
  }

  private showFind(r: RecordResult): void {
    const e = r.entry;
    if (e.kind === 'place') return;
    const heading = r.isNew ? 'New in your logbook' : r.levelUp === 'studied' ? 'You know this better now' : r.levelUp === 'known' ? 'You know this well' : 'Noted again';
    this.card.innerHTML = '';
    const sketch = this.hooks.sketch?.(e);
    if (sketch) this.card.appendChild(sketch);
    const body = document.createElement('div');
    const add = (tag: string, text: string, cls = '') => {
      const el = document.createElement(tag);
      el.textContent = text;
      if (cls) el.className = cls;
      body.appendChild(el);
    };
    add('small', heading);
    add('h3', e.name);
    if (e.latin) add('i', e.latin);
    for (const fact of r.newFacts.slice(0, r.isNew ? 1 : 3)) add('p', fact);
    if (r.isNew && e.indicates) add('p', e.indicates, 'indicates');
    if (r.isNew && e.caution && e.kind !== 'evidence') add('p', e.caution, 'caution');
    this.card.appendChild(body);
    this.card.classList.remove('hidden', 'leaving');
    this.cardTimer = Math.min(12, readingTime(this.card.textContent ?? ''));
  }

  /** The question being pursued, with how far along it is and which way to walk. */
  private renderLead(): void {
    const p = this.scene.player.position;
    const c = this.expedition.leadCase(p.x, p.z);
    if (!c) {
      this.lead.textContent = '';
      return;
    }
    const progress = this.expedition.cases.progress(c.id);
    const place = this.scene.terrain.land.places.find((q) => q.id === c.place);
    let where = '';
    let directions = '';
    if (place) {
      const d = Math.hypot(place.x - p.x, place.z - p.z);
      if (progress.status === 'ready') where = '';
      else if (d > place.radius && !this.guided) directions = placesData.places.find((q) => q.id === place.id)?.hint ?? '';
      else if (d > place.radius) {
        const bearing = ((Math.atan2(place.x - p.x, -(place.z - p.z)) * 180) / Math.PI + 360) % 360;
        where = ` · ${place.name}, ${Math.round(d / 10) * 10} m ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing / 45) % 8]}`;
      }
    }
    const state = progress.status === 'ready' ? 'Ready to answer in your logbook' : `${progress.found.length} of ${progress.needed} clues`;
    // A new question, a new clue or a new place: worth reading again.
    const key = [c.id, state, directions ? '' : place?.id].join();
    if (key !== this.leadKey) {
      this.leadKey = key;
      this.leadTimer = readingTime(`${c.question} ${directions}`) + LEAD_SECONDS;
    }
    this.lead.innerHTML = `<b>${c.title}</b><p>${c.question}</p><span>${state}${where}</span>${directions ? `<p class="directions">${directions}</p>` : ''}`;
    this.lead.classList.toggle('ready', progress.status === 'ready');
  }
}
