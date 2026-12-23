import type { Expedition } from '../nature/Expedition';
import { DECLINATION } from '../nature/Bearing';
import { HABITAT_LABEL } from '../nature/Logbook';
import { LINED_UP, RingTurn, SteadyHand, type Way } from '../nature/Ring';
import {
  Apprenticeship, Journey, PaceCounter, WayfindingBook, backBearing, bearingText, directionOf, readsTrue,
  type Feat, type Lesson, type SetBearing, type SkyView,
} from '../nature/Wayfinding';
import type { SceneManager } from '../world/SceneManager';
import { measureAt } from './FieldTools';

/** How long (s) N must be held before the compass comes close. */
const HOLD = 0.3;
const TICK = 0.2;
/** Which way each key turns the ring, as seen from above. */
const TWIST: Partial<Record<string, Way>> = { KeyQ: -1, KeyE: 1 };
/** Degrees between the notches of the ring, and the least time (ms) between clicks that can still be told apart. */
const NOTCH = 2;
const PATTER = 75;
/** Longest gap between frames (s) that still turns the ring in full. */
const HITCH = 0.25;
/** Red this near the wrong end of the shed (degrees) is somebody reading the needle back to front. */
const DARK_END = 14;
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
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
  /** Puts a lesson before the player when there is a quiet moment. */
  lesson(html: string): void;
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
  private readonly pace = new PaceCounter();
  private readonly apprentice = new Apprenticeship();
  private readonly journey = new Journey();
  private readonly mosses: string[];
  private timer = 0;
  private held: { since: number; raised: boolean } | null = null;
  private readonly ring = new RingTurn();
  private readonly hand = new SteadyHand();
  /** The key turning the ring, when it was last seen to (ms), and the last notch and when it clicked. */
  private twist: { code: string; at: number; notch: number; clicked: number } | null = null;
  /** Keys that went down for the compass, and so are not for anything else until they come up. */
  private readonly pressed = new Set<string>();
  private screw: { from: number; to: number; clicks: number } | null = null;
  private lastTurn = 0;
  private taken = 0;
  /** Whether the bearing on the ring was taken, not just set, and so is written in the notes. */
  private noted = false;
  private triedClose = false;
  private triedTwist = false;

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, hooks: OrienteeringHooks) {
    this.root = root;
    this.scene = scene;
    this.expedition = expedition;
    this.hooks = hooks;
    this.sky = () => this.plainSky();
    this.mosses = expedition.logbook.entries.filter((e) => e.group === 'moss').map((e) => e.id);
    const host = document.createElement('div');
    host.innerHTML = '<div class="compass-note"></div>';
    root.appendChild(host);
    this.note = host.querySelector('.compass-note')!;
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
    const way = TWIST[e.code];
    if (way) {
      if (!e.repeat) this.pressed.delete(e.code);
      // Still held from turning the ring when the compass went down.
      if (!this.up) return this.pressed.has(e.code);
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) this.startTwist(e.code, way, e.timeStamp);
      return true;
    }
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

  /** Returns whether the key had gone down for turning the ring. */
  keyUp(e: KeyboardEvent): boolean {
    if (this.twist?.code === e.code) this.still(e.timeStamp);
    if (this.pressed.delete(e.code)) return true;
    if (e.code === 'KeyX') this.releaseScrew();
    if (e.code !== 'KeyN' || !this.held) return false;
    const tapped = e.timeStamp - this.held.since < HOLD * 1000;
    if (tapped && !this.held.raised) this.raise(false);
    this.scene.compass.close = false;
    this.held = null;
    return false;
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

  /** With the compass in the way there is no using anything else. Returns whether it is up. */
  use(): boolean {
    return this.up;
  }

  /** Whether the ring and the needle agree, so that the travel arrow can be read. */
  private get lined(): boolean {
    return Math.abs(this.scene.compass.off) < LINED_UP;
  }

  /** Whether the ring has just been lined up with the wrong end of the needle. */
  private get backToFront(): boolean {
    return this.hand.waiting && Math.abs(this.scene.compass.off) > 180 - DARK_END;
  }

  /** Whether the player has stopped somewhere other than where the bearing was noted. */
  private get elsewhere(): boolean {
    const { position: p, speed } = this.scene.player;
    const b = this.bearing;
    return speed < 0.3 && !(this.noted && b && Math.hypot(b.x - p.x, b.z - p.z) < 3);
  }

  /** Puts the ring back where the player left it. */
  private settleRing(): void {
    this.scene.compass.bezel = this.book.bezel;
  }

  /** Lets go of everything, as when the window loses the mouse. */
  release(): void {
    this.still();
    this.held = null;
    this.scene.compass.close = false;
    this.releaseScrew();
  }

  raise(up: boolean): void {
    if (this.scene.compass.up === up) return;
    this.still();
    this.hand.forget();
    this.scene.compass.up = up;
    if (!up) {
      this.scene.compass.close = false;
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
    this.still();
    this.setBearing(Math.round(this.book.bezel) + by);
    this.touch();
    this.click(0.12);
  }

  /** The player's own hand has been on the ring: whatever it comes to rest on may be a bearing. */
  private touch(): void {
    const { player, compass } = this.scene;
    this.hand.touch(player.position.x, player.position.z, compass.heading);
  }

  /** The bearing at which red would be home, once the needle has settled enough to be felt for. */
  private get home(): number | null {
    return this.scene.compass.steady ? this.scene.compass.reading : null;
  }

  private startTwist(code: string, way: Way, at: number): void {
    if (this.screw) return;
    this.still(at);
    this.pressed.add(code);
    this.triedTwist = true;
    this.ring.start(way, this.book.bezel);
    this.twist = { code, at, notch: Math.floor(this.ring.bezel / NOTCH), clicked: at };
    this.scene.compass.gripped = true;
    this.scene.cues?.play('ringNotch', 0.45);
  }

  /** Follows the key down by the clock, so that a slow machine turns the ring no differently. */
  private turnTwist(now: number): void {
    const t = this.twist!;
    this.ring.advance(Math.min(HITCH, Math.max(0, now - t.at) / 1000), this.home);
    t.at = Math.max(t.at, now);
    this.carry(this.ring.bezel);
    const notch = Math.floor(this.ring.bezel / NOTCH);
    if (this.ring.cameHome) this.scene.cues?.play('ringHome', 0.5);
    else if (notch === t.notch || now - t.clicked < PATTER) return;
    else this.scene.cues?.play('ringNotch', 0.3);
    t.notch = notch;
    t.clicked = now;
  }

  /** Lets go of the ring if a key is turning it. */
  still(now = performance.now()): void {
    if (!this.twist) return;
    this.turnTwist(now);
    this.twist = null;
    this.carry(this.ring.stop(this.home));
    this.scene.compass.gripped = false;
    if (this.ring.cameHome) this.scene.cues?.play('ringHome', 0.4);
    this.renderNote();
  }

  /** Takes the ring round to a bearing, which counts by whole degrees. */
  private carry(bezel: number): void {
    const whole = Math.round(bezel) % 360;
    if (whole !== this.book.bezel || this.noted) this.setBearing(whole);
    this.scene.compass.bezel = bezel;
    this.touch();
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
    this.still();
    this.hand.forget();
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
    this.setBearing(this.book.bezel);
    this.click(0.9);
    compass.close = false;
    this.hooks.toast(readsTrue(s.to) ? 'The shed leans 14° west and stays there. Your compass now reads true, like the map.' : 'The screw is back at zero. Your compass reads magnetic bearings again.', 'goal');
  }

  /** Watches for the ring brought into line and held there, which is how a bearing is taken. */
  private readBearing(dt: number): void {
    const { compass, player } = this.scene;
    const { x: px, z: pz } = player.position;
    const said = this.hand.update(dt, { x: px, z: pz, heading: compass.heading, speed: player.speed, off: compass.off, steady: compass.steady });
    if (said === 'restless') this.hooks.toast(Math.abs(compass.pull) > 5 ? 'The needle will not settle here. Something of iron is pulling at it. Go ten paces off and try again.' : 'The needle will not settle. Stand still, hold level, and try again.', 'warning');
    if (said === 'note') this.noteBearing();
  }

  private noteBearing(): void {
    this.setBearing(this.book.bezel);
    this.noted = true;
    const { dial, reference, x, z } = this.bearing!;
    const land = this.scene.terrain.land;
    const from = land.placeAt(x, z)?.name ?? HABITAT_LABEL[land.habitatAt(x, z)].toLowerCase();
    const toward = this.hooks.ahead();
    const fresh = this.book.write({ day: this.scene.day, hour: this.scene.hour, dial, reference, from, toward, x, z });
    this.renderNote();
    this.expedition.measure(measureAt(this.scene, 'bearing', { x, z }, this.bearing!.true));
    if (!fresh) return;
    this.taken++;
    this.hooks.cue('write');
    this.hooks.toast(`Bearing ${bearingText(dial)} ${reference}${toward ? `, to the ${toward.toLowerCase()}` : ''}. Written in your field notes.`, 'action');
  }

  /* ---------------------------------------------------------------- each frame */

  update(dt: number): void {
    if (this.held && performance.now() - this.held.since >= HOLD * 1000) this.triedClose = this.scene.compass.close = true;
    this.root.classList.toggle('compass-close', this.scene.compass.close);
    if (this.twist) this.turnTwist(performance.now());
    else if (this.screw) this.turnScrew(dt);
    else if (this.up) this.readBearing(dt);
    this.timer += dt;
    if (this.timer < TICK) return;
    this.observe(this.timer);
    this.renderNote();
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

  /** A trace of wind says where north is only once the player has worked out what made it; sooner would give the answer away. */
  private settled(id: string): boolean {
    const e = this.expedition.logbook.entry(id, 'evidence');
    return !!e && !!this.expedition.logbook.dataFor(e)?.cases.length;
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
      compassUp: compass.up && !this.twist && !this.screw && !this.backToFront,
      off: this.bearing ? compass.off : null,
      bearingsTaken: this.taken,
      paces: this.pace.doublePaces,
      streamDistance,
      sky,
      open,
      iron: compass.pull,
      found: (id) => (id === 'moss' ? this.mosses.some((m) => this.known(m)) : this.settled(id)),
    });
    for (const id of earned) this.learn(id);
  }

  /** Opens a lesson and shows it once. Others may call this too: opening the map might teach 'declination'. */
  learn(id: string): boolean {
    const lesson = this.book.learn(id);
    if (lesson) {
      this.hooks.lesson(`<small>Finding your way</small><h3>${lesson.title}</h3><p>${lesson.body}</p>`);
      this.expedition.learn(`lesson:${id}`);
    }
    return !!lesson;
  }

  private renderNote(): void {
    let html = '';
    if (this.up) {
      const b = this.bearing;
      if (this.screw) html = `<p><b>${Math.round(Math.abs(this.scene.compass.adjustment))}°</b> west</p>`;
      else if (this.lined) html = `<p><b>${bearingText(this.book.bezel)}</b> ${readsTrue(this.book.adjustment) ? 'true' : 'magnetic'}${this.noted ? ' <i>noted</i>' : ''}</p><p>Red is home. The arrow points ${POINTS[Math.round(this.book.bezel / 45) % 8]}.</p>${this.hand.waiting && !this.twist ? '<p>Hold still to note it.</p>' : ''}`;
      else if (this.backToFront && !this.twist) html = '<p>That is the dark end of the needle. The N belongs on the red one.</p>';
      else if (b) html = `<p><b>${bearingText(b.dial)}</b> ${b.reference}${this.noted ? ` <i>back ${bearingText(backBearing(b.dial))}</i>` : ''}</p>${this.noted ? '<p>Turn yourself until the red end lies in the red outline.</p>' : ''}`;
      if (b && this.paces > 0 && !this.screw) html += `<p>${this.paces} double paces</p>`;
      const hints = [
        this.lined || this.noted || (this.triedTwist && this.book.knows('red_in_shed')) ? '' : `<kbd>Q</kbd> and <kbd>E</kbd> turn the ring. Put ${readsTrue(this.book.adjustment) ? 'the red outline round' : 'its N on'} the red end; the letter at the arrow is the way you face`,
        this.triedClose ? '' : 'Hold <kbd>N</kbd> to look closer',
        this.book.notes.length ? '' : 'To note a bearing, point the arrow at something, line up the ring and hold still',
        this.lined && !this.hand.waiting && this.elsewhere ? 'Tap <kbd>Q</kbd> or <kbd>E</kbd> to note this bearing from here' : '',
        this.book.knows('declination') && !readsTrue(this.book.adjustment) ? 'Hold <kbd>X</kbd> to turn the brass screw' : '',
      ].filter(Boolean);
      if (hints.length && !this.screw) html += `<span>${hints.slice(0, 2).join('<br>')}</span>`;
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
  }
}
