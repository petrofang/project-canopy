import type { Expedition, ExpeditionEvent } from '../nature/Expedition';
import { OBSTACLE_TEXT, identifyRange, pickSubject, studySeconds, type FieldTool, type FocusTarget } from '../nature/Field';
import type { PlaceId } from '../nature/Land';
import type { CatalogueEntry, RecordResult } from '../nature/Logbook';
import type { Observable, Observation } from '../nature/types';
import type { SceneManager } from '../world/SceneManager';
import { readingTime, type NoticeOptions } from './Notices';
import { Insights } from './Insights';
import { ProgressNotes } from './ProgressNotes';
import placesData from '../data/places.json';
import { SIGN_STATES } from '../nature/TrackReading';
import type { TrackCard } from './TrackCard';

const PICK_INTERVAL = 0.12;
/** Seconds the question stands in full before it folds to its title. */
const LEAD_SECONDS = 9;
/** Finds after which the player no longer needs telling how to look closely. */
const PRACTISED = 8;
/** Vertical field of view while looking closely, by eye and through each tool. */
const FOV = { stars: 56, eye: 40, loupe: 26, glasses: null };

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
  /** Tracks and sign are worked out on a page of their own before they are written down. */
  sign?: Pick<TrackCard, 'label' | 'study'>;
  /** Takes over animals that have no name yet; see IdentifyPanel. */
  watch?: { update(dt: number, t: FocusTarget | null, looking: boolean): number | null; nameFor(id: string): string | null };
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
  private readonly lead: HTMLElement;
  private readonly vignette: HTMLElement;
  private target: FocusTarget | null = null;
  private held: Observable | null = null;
  private progress = 0;
  private pickTimer = 0;
  private slowTimer = 0;
  private doneId: string | null = null;
  private leadTimer = 0;
  private leadKey = '';
  readonly insights: Insights;
  readonly notes: ProgressNotes;
  /** Called when a tool has just been earned. */
  onTool: ((tool: FieldTool) => void) | null = null;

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
      <div class="lead-question"></div>`;
    root.appendChild(host);
    const q = (s: string) => host.querySelector<HTMLElement>(s)!;
    this.ring = q('.look-ring');
    this.label = q('.look-label');
    this.lead = q('.lead-question');
    this.vignette = q('.look-vignette');
    this.insights = new Insights(scene, expedition, hooks.toast);
    this.notes = new ProgressNotes(host, scene, expedition, hooks.toast);
    expedition.onEvent = (e) => this.announce(e);
  }

  /** What the player is aiming at right now, for tools that act on it. */
  get subject(): Observable | null {
    return this.target?.subject ?? null;
  }

  /** The same, with how far off it is and what is in the way. */
  get focus(): FocusTarget | null {
    return this.target;
  }

  /** The player is watching something alive, or looking closely. */
  get watching(): boolean {
    return this.looking || this.target?.subject.kind === 'fauna';
  }

  /** The page for naming an animal is open. */
  get naming(): boolean {
    return !!this.ring.closest('.identifying');
  }

  /** Opens the question in full, for a while. */
  showLead(): void {
    this.hushed = false;
    this.leadTimer = readingTime(this.lead.textContent ?? '') + LEAD_SECONDS;
    this.lead.classList.remove('slim');
  }

  /** By what means, and from how far, something is being seen. */
  private how(t: FocusTarget): Pick<Observation, 'means' | 'distanceM'> {
    if (t.subject.kind === 'sky') return { means: this.scene.binoculars.raised ? 'glasses' : 'eye' };
    const lens = t.distance < 2.2 && t.subject.radius < 0.12 && this.expedition.tools.has('loupe');
    return { means: t.byEar ? 'ear' : this.scene.binoculars.raised ? 'glasses' : lens ? 'lens' : 'eye', distanceM: Math.round(t.distance * 10) / 10 };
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
  note(subject: Observable, how: Partial<Observation> = {}): RecordResult | null {
    const p = this.scene.player.position;
    const at = subject.kind === 'sky' ? this.moment(p.x, p.z) : this.moment(subject.x, subject.z);
    const means = SIGN_STATES.has(subject.state ?? '') ? 'sign' : how.means;
    return this.expedition.observe({ ...at, ...how, means, kind: subject.kind, id: subject.id, state: subject.state });
  }

  /** @param wall seconds by the clock on the wall, for things that are read */
  update(dt: number, wall = dt): void {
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
      this.expedition.pass(1, this.moment(p.x, p.z), this.scene.compass.up, this.scene.weatherNow.sky, { from: this.scene.weatherNow.windFrom, ms: this.scene.weatherNow.windMs });
      this.renderLead();
      this.notes.update();
    }
    this.leadTimer -= wall;
    this.lead.classList.toggle('slim', this.hushed || this.leadTimer <= 0);

    const t = this.target;
    this.insights.update(dt, this.looking, t, !!t && t.subject.id === this.doneId);
    const tiny = t?.obstacle !== 'too_far' && !!t && t.distance < 2.2 && t.subject.radius < 0.12;
    const stars = t?.subject.kind === 'sky' && t.subject.id !== 'moon';
    const { binoculars } = this.scene;
    const zoom = !this.looking || binoculars.raised ? FOV.glasses : stars ? FOV.stars : tiny && this.expedition.tools.has('loupe') ? FOV.loupe : FOV.eye;
    this.scene.setZoom(zoom);
    binoculars.intent = this.looking && t && t.subject.kind !== 'sky' ? { radius: t.subject.radius, distance: t.distance } : null;
    this.vignette.classList.toggle('on', zoom === FOV.loupe);
    // Known figures show their lines at a glance; new ones are traced as you study them.
    this.scene.atmosphere.nightSky.showFigure(stars ? t.subject.id : null, this.isNewSky(t) ? this.progress : 0.5);

    const watched = this.hooks.watch?.update(dt, t, this.looking) ?? null;
    if (watched !== null) this.progress = watched;
    else if (!this.looking || !t || t.obstacle || t.subject.id === this.doneId) {
      this.progress = Math.max(0, this.progress - dt * 3);
      if (!this.looking) this.doneId = null;
    } else {
      if (this.held?.id !== t.subject.id) this.progress = 0;
      this.held = t.subject;
      // A blur teaches nothing.
      this.progress += (dt * (t.byEar ? 1 : binoculars.sharpAt(t.distance))) / studySeconds(this.isNew(t.subject), t.distance);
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
      (s) => this.scene.sight.blocked(eye, s, s.kind === 'fauna'),
      (s) => this.scene.lightAt(s.x, s.y, s.z),
      this.scene.binoculars.seeing,
    );
    if ((!this.target || this.target.obstacle) && eye.dy > 0.06) {
      const s = this.hooks.sky?.(eye.dx, eye.dy, eye.dz);
      // Glasses take in the Moon, but far too little sky for a constellation.
      if (s && (s.id === 'moon' || !this.scene.binoculars.raised) && !this.scene.sight.blocked(eye, s, false)) this.target = { subject: s, distance: 100, obstacle: null, byEar: false };
    }
    this.renderLabel();
  }

  /** What to say when something is out of reach and the glasses are, or might be, the answer. */
  private glassesHelp(t: FocusTarget): string | null {
    const { raised } = this.scene.binoculars;
    if (t.obstacle === 'too_dark' && raised) return 'Too dark to be sure from here.';
    if (t.obstacle !== 'too_far' || t.subject.kind !== 'fauna') return null;
    if (raised) return this.scene.binoculars.seeing.power < 4 ? 'Too far off for unsteady hands. Stand still, crouch, or lean on a tree.' : null;
    return this.expedition.tools.has('binoculars') && t.distance < identifyRange(t.subject.radius, { power: 6 }) ? 'Too far off to be sure. Raise your glasses with <kbd>G</kbd>, or go closer, slowly.' : null;
  }

  private renderLabel(): void {
    const t = this.target;
    const sign = t && this.hooks.sign?.label(t.subject, t.obstacle);
    if (sign) {
      if (this.label.innerHTML !== sign) this.label.innerHTML = sign;
      return;
    }
    const entry = t ? this.expedition.logbook.entry(t.subject.id, t.subject.kind) : undefined;
    if (!t || !entry) {
      this.label.textContent = '';
      return;
    }
    const level = this.expedition.logbook.level(entry);
    const glance = this.insights.glance(t, entry, level);
    const name = glance.name ?? (level === 'unknown' && entry.id !== 'moon' ? (this.hooks.watch?.nameFor(entry.id) ?? UNKNOWN_LABEL[entry.group] ?? 'Something new') : entry.name);
    const state = t.subject.state && !t.byEar ? ` · ${t.subject.state}` : '';
    const help = glance.sure && !glance.name && !this.looking ? '' : t.obstacle
      ? t.obstacle === 'too_dark' && this.scene.flashlight.on
        ? 'Too dark to be sure. Go closer with your light.'
        : this.glassesHelp(t) ?? OBSTACLE_TEXT[t.obstacle]
      : t.byEar && !this.looking
        ? 'You can hear it. Hold <kbd>V</kbd> to listen.'
        : level === 'unknown' && !this.looking && this.expedition.logbook.progress().found < PRACTISED
          ? 'Hold <kbd>V</kbd> or right mouse to look closely.'
          : '';
    const text = `<b class="${level}">${name}</b>${state}${glance.far ? ` · ${glance.far}` : ''}${help ? `<span>${help}</span>` : ''}${glance.remark ? `<span class="remark">${glance.remark}</span>` : ''}`;
    if (this.label.innerHTML !== text) this.label.innerHTML = text;
  }

  private finish(t: FocusTarget): void {
    this.progress = 0;
    this.doneId = t.subject.id;
    if (this.hooks.sign?.study(t.subject)) return;
    const state = t.byEar ? 'heard' : t.subject.state;
    const result = this.note({ ...t.subject, state }, this.how(t));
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
        toast('Something to puzzle out: {}.', 'event', { group: `arrival:${e.case.place}`, join: e.case.title, fresh: 25, leads: `case:${e.case.id}` });
        break;
      case 'case_ready':
        toast('You have enough to argue {}. Press <kbd>Tab</kbd> and make your case.', 'goal', { join: `<b>${e.case.title}</b>`, leads: `case:${e.case.id}` });
        this.hooks.progress('ready');
        break;
      case 'case_solved':
        cue('solved');
        // By the time the book is closed, these are old news.
        this.hooks.retract(`<b>${e.case.title}</b>`);
        this.hooks.retract(e.case.title);
        this.hooks.progress('answer');
        break;
      case 'tool':
        cue('tool');
        this.onTool?.(e.tool);
        this.notes.announce(e);
        break;
      case 'page':
        cue('page');
        break;
      case 'place_revealed':
        toast('Marked on your map: {}.', 'goal', { group: 'reward', join: e.name, leads: `place:${e.place}` });
        break;
      case 'place_reached':
        toast(e.name, 'place', { group: `arrival:${e.place}`, fresh: 25, leads: `place:${e.place}` });
        break;
      case 'rank':
        toast(`Your notes are getting good. You could call yourself a ${e.title.toLowerCase()}.`, 'event', { leads: 'skills' });
        break;
      default:
        this.notes.announce(e);
    }
  }

  /** A card for something new; for an old friend a line at most, and only when there is something new to say of it. */
  private showFind(r: RecordResult): void {
    const e = r.entry;
    if (e.kind === 'place') return;
    const { toast } = this.hooks;
    if (!r.isNew) {
      const better = r.levelUp === 'known' ? 'You know this well now.' : r.levelUp === 'studied' ? 'You know this better now.' : '';
      if (better || r.newFacts.length) toast(`<b>${e.name}.</b> ${[better, ...r.newFacts.slice(0, better ? 1 : 2)].filter(Boolean).join(' ')}`, 'again', { fresh: 15, leads: `entry:${e.key}` });
      return;
    }
    const lines = [`<small>New in your field book</small><h3>${e.name}</h3>`, e.latin ? `<i>${e.latin}</i>` : '', ...r.newFacts.slice(0, 1).map((f) => `<p>${f}</p>`)];
    if (e.indicates) lines.push(`<p class="indicates">${e.indicates}</p>`);
    if (e.caution && e.kind !== 'evidence') lines.push(`<p class="caution">${e.caution}</p>`);
    lines.push('<p class="tip"><kbd>Tab</kbd>its own page</p>');
    toast(`<div>${lines.join('')}</div>`, 'find', {
      page: 'find-card', fresh: 20, leads: `entry:${e.key}`,
      onShow: (el) => {
        const sketch = this.hooks.sketch?.(e);
        if (sketch) el.prepend(sketch);
      },
    });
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
    const more = progress.needed - progress.found.length;
    const state = progress.status === 'ready' ? 'Ready to answer in your field book' : more > 0 ? `${progress.found.length} of ${progress.needed} clues` : 'One more thing to measure';
    const task = progress.status !== 'ready' && place && Math.hypot(place.x - p.x, place.z - p.z) < place.radius + 30 ? this.notes.nextTask(c.id) : '';
    // A new question, a new clue, a new task or a new place: worth reading again.
    const key = [c.id, state, task, directions ? '' : place?.id].join();
    if (key !== this.leadKey) {
      this.leadKey = key;
      this.leadTimer = readingTime(`${c.question} ${directions} ${task}`) + LEAD_SECONDS;
    }
    this.lead.innerHTML = `<b>${c.title}</b><p>${c.question}</p><span>${state}${where}</span>${directions ? `<p class="directions">${directions}</p>` : task}`;
    this.lead.classList.toggle('ready', progress.status === 'ready');
  }
}
