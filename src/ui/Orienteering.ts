import type { Expedition } from '../nature/Expedition';
import { DECLINATION } from '../nature/Bearing';
import { HABITAT_LABEL } from '../nature/Logbook';
import {
  Apprenticeship, Journey, PaceCounter, WayfindingBook, backBearing, bearingText, directionOf, readsTrue,
  type Feat, type Lesson, type SetBearing, type SkyView,
} from '../nature/Wayfinding';
import type { SceneManager } from '../world/SceneManager';
import { measureAt } from './FieldTools';

/** How long (s) N must be held before the compass comes close. */
const HOLD = 0.3;
const TICK = 0.2;
/** Degrees off a bearing that still count as facing along it. */
const ON_COURSE = 6;
const LESSON_SECONDS = 24;
/** Degrees per second at which the declination screw turns, and degrees between its clicks. */
const SCREW_SPEED = 8;
const SCREW_CLICK = 2;
/** Latitude of the valley, which is how high Polaris stands. */
const LATITUDE = 44.2;

const FEAT_TEXT: Record<Feat, (place: string) => string> = {
  bearing: (place) => `${place}. You walked a bearing and came out where you meant to.`,
  sun: (place) => `${place}. You came here by the sun, with the compass in your pocket.`,
  stars: (place) => `${place}. You came here in the dark, by the stars.`,
};

export interface OrienteeringHooks {
  toast(message: string, kind: string): void;
  cue(kind: 'write' | 'discover'): void;
  /** Name of whatever the player is looking at, if they know it. */
  ahead(): string | null;
  /** Whether cloud hides the sun and stars. */
  overcast(): boolean;
}

/** Everything the player does with the compass, and the quiet lessons that come of it. */
export class Orienteering {
  readonly book = new WayfindingBook();
  /** Old strip and directions on screen; skill goes unremarked. */
  guided = false;
  /** What can be seen of the sky. Replace to supply real stars and the moon. */
  sky: () => SkyView;
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly hooks: OrienteeringHooks;
  private readonly root: HTMLElement;
  private readonly note: HTMLElement;
  private readonly card: HTMLElement;
  private readonly pace = new PaceCounter();
  private readonly apprentice = new Apprenticeship();
  private readonly journey = new Journey();
  private readonly mosses: string[];
  private readonly queue: Lesson[] = [];
  private cardTimer = 0;
  private timer = 0;
  private held: { since: number; raised: boolean } | null = null;
  private taking: { time: number; calm: number } | null = null;
  private screw: { from: number; to: number; clicks: number } | null = null;
  private lastTurn = 0;
  private taken = 0;
  /** Whether the bearing on the ring was read with E, and so is written in the notes. */
  private noted = false;
  private triedClose = false;
  private triedRing = false;

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, hooks: OrienteeringHooks) {
    this.root = root;
    this.scene = scene;
    this.expedition = expedition;
    this.hooks = hooks;
    this.sky = () => this.plainSky();
    this.mosses = expedition.logbook.entries.filter((e) => e.group === 'moss').map((e) => e.id);
    const host = document.createElement('div');
    host.innerHTML = '<div class="compass-note"></div><aside class="way-lesson hidden"></aside>';
    root.appendChild(host);
    this.note = host.querySelector('.compass-note')!;
    this.card = host.querySelector('.way-lesson')!;
    const footstep = scene.player.onStep;
    scene.player.onStep = (surface, intensity) => {
      footstep?.(surface, intensity);
      this.pace.step();
    };
  }

  get up(): boolean {
    return this.scene.compass.up;
  }

  /** The bearing on the ring and where it was set, or null if none has been. For the map. */
  get bearing(): SetBearing | null {
    return this.book.bearing;
  }

  /** Lessons in order, each with whether it has been come to yet. For the logbook. */
  get lessons(): Array<Lesson & { unlocked: boolean }> {
    return this.book.lessons;
  }

  /** Double paces since the bearing was set. */
  get paces(): number {
    return this.pace.doublePaces;
  }

  /* ---------------------------------------------------------------- input */

  /** Returns whether the key was for the compass. */
  keyDown(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.code === 'KeyN') {
      if (!e.repeat) {
        // The event's own time: on a slow machine, handlers can run long after the key moved.
        this.held = { since: e.timeStamp, raised: !this.up };
        if (!this.up) this.raise(true);
      }
      return true;
    }
    if (!this.up) return false;
    // Reaching for a tool puts the compass away.
    if (e.code.startsWith('Digit')) this.raise(false);
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      this.turnRing((e.code === 'BracketRight' ? 1 : -1) * (e.repeat ? 3 : 1));
      return true;
    }
    if (e.code === 'KeyX') {
      if (!e.repeat) this.startScrew();
      return true;
    }
    return false;
  }

  keyUp(e: KeyboardEvent): void {
    if (e.code === 'KeyX') this.releaseScrew();
    if (e.code !== 'KeyN' || !this.held) return;
    const tapped = e.timeStamp - this.held.since < HOLD * 1000;
    if (tapped && !this.held.raised) this.raise(false);
    this.scene.compass.close = false;
    this.held = null;
  }

  /** The right mouse button brings a raised compass close. Returns whether it was used. */
  look(on: boolean): boolean {
    if (!on) {
      this.scene.compass.close = false;
      return false;
    }
    if (!this.up) return false;
    this.triedClose = this.scene.compass.close = true;
    return true;
  }

  wheel(dir: number): boolean {
    if (!this.up || !dir) return false;
    const now = performance.now();
    const gap = now - this.lastTurn;
    this.lastTurn = now;
    this.turnRing(dir * (gap < 60 ? 6 : gap < 140 ? 3 : 1));
    return true;
  }

  /** Holds the ring to the way ahead, or lets it go when that is the bearing already held. False if the compass is not up. */
  use(): boolean {
    if (!this.up) return false;
    if (this.taking || this.screw) return true;
    if (this.bearing && this.onCourse) {
      this.book.clearBearing();
      this.noted = false;
      this.settleRing();
      this.click(0.3);
      this.renderNote();
    } else {
      this.taking = { time: 0, calm: 0 };
      this.scene.compass.free = true;
    }
    return true;
  }

  private get onCourse(): boolean {
    return Math.abs(this.scene.compass.off) < ON_COURSE;
  }

  /** The ring stands at the bearing held, or follows the needle when there is none. */
  private settleRing(): void {
    const { compass } = this.scene;
    compass.free = !this.bearing;
    if (this.bearing) compass.bezel = this.book.bezel;
  }

  /** Lets go of everything, as when the window loses the mouse. */
  release(): void {
    this.held = null;
    this.scene.compass.close = false;
    this.releaseScrew();
  }

  raise(up: boolean): void {
    if (this.scene.compass.up === up) return;
    this.scene.compass.up = up;
    if (!up) {
      this.scene.compass.close = false;
      this.taking = null;
      this.releaseScrew();
      this.settleRing();
    }
    this.root.classList.toggle('compass-up', up);
    if (this.scene.sound.started) this.scene.sound.toolSound('leaves');
    this.renderNote();
  }

  /** Sets a dial bearing to follow from here. */
  setBearing(dial: number): void {
    const { x, z } = this.scene.player.position;
    this.book.setBearing(dial, x, z);
    this.settleRing();
    this.journey.setCourse(x, z, this.book.bearing!.true);
    this.pace.reset();
    this.noted = false;
  }

  private turnRing(by: number): void {
    this.taking = null;
    this.triedRing = true;
    this.setBearing(Math.round(this.scene.compass.bezel) + by);
    this.click(0.12);
  }

  private click(volume: number): void {
    this.scene.cues?.play('loupe', volume);
  }

  private startScrew(): void {
    if (!this.book.knows('declination')) {
      this.hooks.toast('There is a small brass screw in the dial. You are not sure yet what it is for.', 'info');
      return;
    }
    const from = this.book.adjustment;
    this.taking = null;
    this.settleRing();
    this.screw = { from, to: readsTrue(from) ? 0 : DECLINATION, clicks: 0 };
    this.scene.compass.close = true;
  }

  /** Let go before it clicks home, the screw slips back to where it was. */
  private releaseScrew(): void {
    if (!this.screw) return;
    this.scene.compass.adjustment = this.screw.from;
    this.scene.compass.close = false;
    this.screw = null;
  }

  private turnScrew(dt: number): void {
    const s = this.screw!;
    const { compass } = this.scene;
    const way = Math.sign(s.to - s.from);
    compass.adjustment += way * SCREW_SPEED * dt;
    const turned = Math.abs(compass.adjustment - s.from);
    if (Math.floor(turned / SCREW_CLICK) > s.clicks) {
      s.clicks++;
      this.click(0.3);
    }
    if (turned < Math.abs(s.to - s.from)) return;
    this.screw = null;
    this.book.adjustment = compass.adjustment = s.to;
    if (this.bearing) this.setBearing(this.book.bezel);
    this.click(0.9);
    compass.close = false;
    this.hooks.toast(readsTrue(s.to) ? 'The shed leans 14° west and stays there. Your compass now reads true, like the map.' : 'The screw is back at zero. Your compass reads magnetic bearings again.', 'goal');
  }

  private readBearing(dt: number): void {
    const t = this.taking!;
    const { compass, player } = this.scene;
    t.time += dt;
    t.calm = compass.steady && player.speed < 0.3 ? t.calm + dt : 0;
    if (t.calm < 0.35) {
      if (t.time > 6) {
        this.taking = null;
        this.settleRing();
        this.hooks.toast('The needle will not settle. Stand still, hold level, and try again.', 'warning');
      }
      return;
    }
    this.taking = null;
    this.setBearing(Math.round(compass.reading));
    this.noted = true;
    this.taken++;
    const { dial, reference, x, z } = this.bearing!;
    const land = this.scene.terrain.land;
    const from = land.placeAt(x, z)?.name ?? HABITAT_LABEL[land.habitatAt(x, z)].toLowerCase();
    const toward = this.hooks.ahead();
    this.book.write({ day: this.scene.day, hour: this.scene.hour, dial, reference, from, toward, x, z });
    this.hooks.cue('write');
    this.expedition.measure(measureAt(this.scene, 'bearing', { x, z }, this.bearing!.true));
    this.hooks.toast(`Bearing ${bearingText(dial)} ${reference}${toward ? `, to the ${toward.toLowerCase()}` : ''}. Written in your field notes.`, 'action');
  }

  /* ---------------------------------------------------------------- each frame */

  update(dt: number): void {
    if (this.held && performance.now() - this.held.since >= HOLD * 1000) this.triedClose = this.scene.compass.close = true;
    this.root.classList.toggle('compass-close', this.scene.compass.close);
    if (this.taking) this.readBearing(dt);
    if (this.screw) this.turnScrew(dt);
    this.timer += dt;
    if (this.timer < TICK) return;
    this.observe(this.timer);
    this.renderNote();
    this.showLessons(this.timer);
    this.timer = 0;
  }

  /** The sun as the valley has it now, and Polaris on a clear night. */
  private plainSky(): SkyView {
    const { atmosphere: a, hour } = this.scene;
    if (this.hooks.overcast()) return { hour };
    const sun = a.daylight > 0.15 ? directionOf(a.lightDir) : null;
    return { hour, sun, polaris: a.night > 0.8 ? { azimuth: 0, altitude: LATITUDE } : null };
  }

  private known(id: string): boolean {
    const e = this.expedition.logbook.entry(id);
    return !!e && this.expedition.logbook.level(e) !== 'unknown';
  }

  private observe(dt: number): void {
    const { player, compass, terrain, atmosphere } = this.scene;
    const { x, z } = player.position;
    const sky = this.sky();
    const open = atmosphere.canopy < 0.6;
    const streamDistance = terrain.distanceToStream(x, z);
    const place = terrain.land.placeAt(x, z);
    const steer = !open ? null : sky.sun && sky.sun.altitude > 5 ? 'sun' : sky.polaris ? 'stars' : null;
    const feat = this.journey.step({ x, z, compassUp: compass.up, sky: steer, streamDistance }, place);
    if (feat) this.expedition.learn(`feat:${feat}`);
    if (feat && place && !this.guided && this.book.achieve(feat, place.id, this.scene.day)) {
      this.hooks.toast(FEAT_TEXT[feat](place.name), 'goal');
      this.hooks.cue('discover');
    }
    const earned = this.apprentice.update(dt, {
      x,
      z,
      heading: compass.heading,
      pitch: (player.pitch * 180) / Math.PI,
      speed: player.speed,
      compassUp: compass.up && !this.taking && !this.screw,
      off: this.bearing ? compass.off : null,
      bearingsTaken: this.taken,
      paces: this.pace.doublePaces,
      streamDistance,
      sky,
      open,
      iron: compass.pull,
      found: (id) => (id === 'moss' ? this.mosses.some((m) => this.known(m)) : this.known(id)),
    });
    for (const id of earned) this.learn(id);
  }

  /** Opens a lesson and shows it once. Others may call this too: opening the map might teach 'declination'. */
  learn(id: string): boolean {
    const lesson = this.book.learn(id);
    if (lesson) {
      this.queue.push(lesson);
      this.expedition.learn(`lesson:${id}`);
    }
    return !!lesson;
  }

  private showLessons(dt: number): void {
    if (this.cardTimer > 0) {
      this.cardTimer -= dt;
      this.card.classList.toggle('leaving', this.cardTimer < 1);
      if (this.cardTimer > 0) return;
      this.card.classList.add('hidden');
    }
    const next = this.queue.shift();
    if (!next) return;
    this.card.innerHTML = `<small>Finding your way</small><h3>${next.title}</h3><p>${next.body}</p>`;
    this.card.classList.remove('hidden', 'leaving');
    this.cardTimer = LESSON_SECONDS;
  }

  private renderNote(): void {
    let html = '';
    if (this.up) {
      const b = this.bearing;
      if (this.taking) html = '<p>Letting the needle settle…</p>';
      else if (this.screw) html = `<p><b>${Math.round(Math.abs(this.scene.compass.adjustment))}°</b> west</p>`;
      else if (b) html = `<p><b>${bearingText(b.dial)}</b> ${b.reference}${this.noted ? ` <i>back ${bearingText(backBearing(b.dial))}</i>` : ''}</p><p>${this.onCourse ? 'On your bearing. Follow the arrow.' : 'Turn until the red end lies in the red outline.'}</p>`;
      if (b && this.paces > 0 && !this.screw) html += `<p>${this.paces} double paces</p>`;
      const hints = [
        b ? (this.onCourse ? '<kbd>E</kbd> lets the ring go' : '<kbd>E</kbd> takes a new bearing') : this.book.notes.length ? '' : 'The letter at the arrow is the way you face',
        this.triedClose ? '' : 'Hold <kbd>N</kbd> to look closer',
        b || this.book.notes.length ? '' : '<kbd>E</kbd> holds that bearing',
        this.triedRing ? '' : '<kbd>Wheel</kbd> turns the ring',
        this.book.knows('declination') && !readsTrue(this.book.adjustment) ? 'Hold <kbd>X</kbd> to turn the brass screw' : '',
      ].filter(Boolean);
      if (hints.length && !this.taking && !this.screw) html += `<span>${hints.slice(0, 2).join('<br>')}</span>`;
    }
    if (this.note.innerHTML !== html) this.note.innerHTML = html;
  }

  /** Field notes on finding the way, for the journal. */
  journalPage(): string {
    const notes = this.book.notes.slice(-8).reverse();
    const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 6) * 10).padStart(2, '0')}`;
    const bearings = notes.map((n) => `<li><span>Day ${n.day}, ${clock(n.hour)}</span>${bearingText(n.dial)} ${n.reference}, from ${n.from}${n.toward ? ` to the ${n.toward.toLowerCase()}` : ''}</li>`).join('');
    const lessons = this.lessons
      .filter((l) => l.unlocked)
      .map((l) => `<details><summary>${l.title}</summary><p>${l.body}</p><p><b>Try it.</b> ${l.tryIt}</p><p><b>How well this works.</b> ${l.truth}</p></details>`)
      .join('');
    const feats = [...this.book.feats]
      .map(([feat, { place, day }]) => `<li><span>Day ${day}</span>${FEAT_TEXT[feat](this.scene.terrain.land.place(place).name)}</li>`)
      .join('');
    return `${feats ? `<h2>Found by skill</h2><ul class="journal-log">${feats}</ul>` : ''}${bearings ? `<h2>Bearings</h2><ul class="journal-log">${bearings}</ul>` : ''}<h2>Finding your way</h2><div class="way-lessons">${lessons}</div>`;
  }

  /* ---------------------------------------------------------------- saving */

  serialize(): string {
    return this.book.serialize();
  }

  load(saved: string | null | undefined): void {
    this.book.load(saved);
    for (const l of this.lessons) if (l.unlocked) this.expedition.learn(`lesson:${l.id}`, true);
    for (const feat of this.book.feats.keys()) this.expedition.learn(`feat:${feat}`, true);
    this.raise(false);
    this.settleRing();
    this.scene.compass.adjustment = this.book.adjustment;
    this.journey.restart();
    this.apprentice.restart();
    this.pace.reset();
    this.taken = this.book.notes.length;
    this.noted = false;
    this.queue.length = 0;
    this.cardTimer = 0;
    this.card.classList.add('hidden');
  }
}
