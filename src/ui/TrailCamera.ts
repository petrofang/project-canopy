import { FAUNA_RECORDS, type Expedition } from '../nature/Expedition';
import { HABITAT_LABEL } from '../nature/Logbook';
import { PRESENCE, dayOf, findSpots, habitOf, hourOf, hoursAt, pathSpots, seasonAt, type CamWorld, type Spot, type Weathering } from '../nature/TrailCam';
import { TrailCamBook, photoSubject, type Deployment, type PhotoSubject, type Picture } from '../nature/TrailCamBook';
import type { FaunaRecord } from '../nature/types';
import type { SceneManager } from '../world/SceneManager';
import { isNight, type Aim } from '../world/TrailCams';
import { PhotoStore } from './PhotoStore';
import { TrailCamView, pictureKey } from './TrailCamView';

/** How often (s) the woods are brought up to date, and the prompt under the reticle. */
const TICK = 2;
const LOOK = 0.12;
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const point = (bearing: number) => POINTS[Math.round(bearing / 45) % 8];
/** Air is coldest before sunrise and warmest in mid-afternoon. */
const swing = (hour: number) => 5 * Math.sin(((hour - 9) / 24) * Math.PI * 2);

export interface TrailCameraHooks {
  toast(message: string, kind: string): void;
  cue(kind: 'write' | 'tool' | 'page'): void;
  save(): void;
  /** Gives the mouse back to the game after a page is closed. */
  resume(): void;
}

/** A tool that a toolbar can pick up, put down and use. */
export interface HandTool {
  select(): void;
  deselect(): void;
  /** Uses it on whatever is in front of the player; returns whether it did anything. */
  use(): boolean;
}

/** The trail camera in the player's hands: strapping it up, looking through its card, and saying who came by. */
export class TrailCamera implements HandTool {
  readonly book = new TrailCamBook();
  readonly view: TrailCamView;
  /**
   * Set by whoever teaches identification from field marks. Given the animal in a picture, help the player to
   * decide, then call `answer` with the kind they settle on, or null if they gave up. While this is unset the album
   * asks with a short list of names.
   */
  onIdentify: ((subject: PhotoSubject, answer: (id: string | null) => void) => void) | null = null;
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly hooks: TrailCameraHooks;
  private readonly root: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly photos = new PhotoStore();
  private readonly spots: Spot[];
  private readonly world: CamWorld;
  private readonly records: ReadonlyMap<string, FaunaRecord>;
  private selected = false;
  private tick = 0;
  private lookTimer = 0;
  private last = NaN;
  private readonly hung = ['', ''];
  private offered = '';

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, hooks: TrailCameraHooks) {
    this.scene = scene;
    this.expedition = expedition;
    this.hooks = hooks;
    this.root = root;
    this.prompt = document.createElement('div');
    this.prompt.className = 'tc-prompt hidden';
    root.appendChild(this.prompt);
    this.records = new Map(FAUNA_RECORDS.map((r) => [r.id, r]));
    const { terrain, landscape } = scene;
    this.spots = [...findSpots(scene['evidencePlan'], terrain.land, (z) => terrain.axisX(z)), ...pathSpots(scene.trails.network)];
    this.world = { ...landscape.query, spots: this.spots };
    this.view = new TrailCamView(root, {
      book: this.book,
      now: () => this.now,
      record: (id) => this.records.get(id),
      image: (p) => this.image(p),
      choices: (p) => (this.onIdentify ? null : this.choices(p)),
      ask: (p, answer) => this.onIdentify?.(this.subjectOf(p), answer),
      answer: (p, id) => this.answer(p, id),
      paste: (p) => {
        p.pasted = true;
        hooks.cue('write');
        hooks.save();
      },
      onPageTurn: () => hooks.cue('page'),
    });
    this.view.onClose = () => {
      scene.trailcams.cancelOrders();
      this.photos.forgetWaiting();
      this.book.discardEmpties();
      hooks.save();
      hooks.resume();
    };
  }

  /** Adds places worth watching that other systems know of, such as footpaths, game trails and dens. */
  addSpots(spots: readonly Spot[]): void {
    this.spots.push(...spots);
  }

  get isOpen(): boolean {
    return this.view.isOpen;
  }

  private get owned(): boolean {
    return this.expedition.tools.has('camera');
  }

  private get now(): number {
    return hoursAt(this.scene.day, this.scene.hour);
  }

  // ---------------------------------------------------------------- in the hand

  select(): void {
    this.selected = true;
    this.lookTimer = 0;
  }

  deselect(): void {
    this.selected = false;
    this.lookTimer = 0;
  }

  /** E or left click: looks through a camera in front of the player, or straps up the one in hand. */
  use(): boolean {
    if (!this.owned) return false;
    const d = this.facing();
    if (d) {
      this.look(d);
      return true;
    }
    return this.selected && this.strap();
  }

  /** H: strap it up, take it down, or open the album. */
  press(): void {
    const { toast } = this.hooks;
    if (!this.owned) {
      if (this.scene.trailcams.facingLost) toast('Somebody strapped this here years ago and meant to come back. Work out what this wood used to be, and it is yours to use.', 'info');
      return;
    }
    const d = this.facing();
    if (d) return this.takeDown(d);
    if (this.strap()) return;
    if (this.book.album.length || this.book.inHand === null) return this.openAlbum();
    toast('Stand close to a trunk no thicker than you could reach round, look at the height you want, and press <kbd>H</kbd>. The camera will look back past you.', 'info');
  }

  openAlbum(): void {
    document.exitPointerLock();
    this.view.open();
    this.hooks.cue('page');
  }

  private facing(): Deployment | null {
    return this.book.hanging.find((d) => this.scene.trailcams.looksAt(d.mount, 2.7)) ?? null;
  }

  private strap(): boolean {
    const aim = this.book.inHand === null ? null : this.scene.trailcams.trunkAhead();
    if (!aim) return false;
    const { mount, tree } = this.scene.trailcams.hold(aim);
    const { land } = this.scene.terrain;
    const place = land.placeAt(mount.x, mount.z)?.name ?? HABITAT_LABEL[land.habitatAt(mount.x, mount.z)];
    const first = !this.book.deployments.length;
    if (!this.book.strap(mount, { x: tree.x, z: tree.z }, place, this.now, this.world, this.weather())) return false;
    this.sync();
    this.lookTimer = 0;
    this.hooks.cue('tool');
    const next = first ? ' You tie back the stems in front of it. Now the hard part, which is to go away. Come back tomorrow and press <kbd>E</kbd> on it.' : '';
    this.hooks.toast(`Strapped up ${mount.height.toFixed(1)} m off the ground, looking ${point(mount.heading)}.${next}`, first ? 'info' : 'action');
    this.hooks.save();
    return true;
  }

  private look(d: Deployment): void {
    this.advance();
    const reading = this.book.collect(d.id, this.now);
    document.exitPointerLock();
    this.view.open(reading?.pictures.length ? reading : null);
    this.hooks.cue('page');
  }

  private takeDown(d: Deployment): void {
    this.advance();
    this.book.takeDown(d.id, this.now);
    this.sync();
    this.hooks.cue('tool');
    this.hooks.toast('You take the camera down.', 'action');
    if (d.frames.some((f) => f.cause !== 'setup')) return this.look(d);
    d.frames = [];
    this.hooks.save();
  }

  // ---------------------------------------------------------------- while time passes

  private weather(at = this.now): Weathering {
    const w = this.scene.weatherNow;
    // Only the present hours can be sure of the sky; those slept through were nobody's to see.
    const recent = Math.abs(at - this.now) < 4;
    return { tempC: w.tempC - swing(this.scene.hour) + swing(hourOf(at)), sky: recent ? w.sky : 'fair', windMs: recent ? w.windMs : 2.5 };
  }

  private advance(): void {
    const now = this.now;
    // Asleep in a tent, a person is less of a presence than on their feet.
    const slept = now - this.last > 2;
    this.last = now;
    const p = this.scene.player.position;
    this.book.advance(now, FAUNA_RECORDS, this.world, (at) => this.weather(at), (d) => {
      if (Math.hypot(p.x - d.mount.x, p.z - d.mount.z) > PRESENCE) return 0;
      return slept ? 0.5 : 1;
    });
  }

  /** Hangs the models where the book says they are. */
  private sync(): void {
    for (const slot of [0, 1]) {
      const d = this.book.hanging.find((q) => q.camera === slot) ?? null;
      const key = d ? `${this.book.seed}:${d.id}` : '';
      if (this.hung[slot] === key) continue;
      this.hung[slot] = key;
      this.scene.trailcams.hang(slot, d);
    }
  }

  /** Call every frame. */
  update(dt: number): void {
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = TICK;
      if (this.book.hanging.length) this.advance();
      this.scene.trailcams.showLost(!this.owned);
    }
    this.lookTimer -= dt;
    if (this.lookTimer > 0) return;
    this.lookTimer = LOOK;
    this.renderPrompt();
  }

  private renderPrompt(): void {
    const cams = this.scene.trailcams;
    let text = '';
    let aim: Aim | null = null;
    const near = this.owned ? this.facing() : null;
    if (near) {
      const days = (this.now - near.from) / 24;
      const waiting = near.frames.filter((f) => f.cause !== 'setup').length;
      const up = days < 0.9 ? 'Up since today' : days < 1.5 ? 'Up a day' : `Up ${Math.round(days)} days`;
      const news = waiting ? `${waiting} new ${waiting === 1 ? 'picture' : 'pictures'}` : 'no new pictures';
      text = `<b>${near.camera ? 'The spare trail camera' : 'Maren’s trail camera'}</b>${up}, ${news}<br><kbd>E</kbd>Look through the card<kbd class="then">H</kbd>Take it down`;
    } else if (!this.owned) {
      if (cams.facingLost) text = '<b>A trail camera</b>Cracked, chewed, and strapped on years ago. The tape says M. Thorne.';
    } else if (this.book.inHand !== null && (this.selected || !this.book.deployments.length)) {
      aim = cams.trunkAhead();
      if (aim) text = `<kbd>H</kbd>Strap the camera here, ${aim.height.toFixed(1)} m up, looking ${point(aim.heading)}`;
    }
    this.root.classList.toggle('tc-near', !!text && !aim);
    this.prompt.classList.toggle('hidden', !text);
    if (this.prompt.innerHTML !== text) this.prompt.innerHTML = text;

    // Held up against the bark, once it has moved enough to notice.
    const key = this.selected && aim ? `${aim.tree.x}:${Math.round(aim.heading / 2)}:${Math.round(aim.height * 50)}` : '';
    if (key === this.offered) return;
    this.offered = key;
    cams.offer(key && aim ? cams.hold(aim) : null);
  }

  // ---------------------------------------------------------------- pictures

  private image(p: Picture): Promise<string> {
    return this.photos.get(pictureKey(this.book, p), () => new Promise((done) => {
      const d = this.book.deployment(p.from)!;
      const burst = this.book.pictures.filter((q) => q.from === p.from && q.frame.visit !== undefined && q.frame.visit === p.frame.visit);
      this.scene.trailcams.order({
        mount: d.mount,
        frame: p.frame,
        record: p.frame.species ? (this.records.get(p.frame.species) ?? null) : null,
        shot: [Math.max(1, burst.indexOf(p) + 1), Math.max(1, burst.length)],
        name: d.place,
        done,
      });
    }));
  }

  /** The animal in a picture, for identifying it from its field marks. */
  subjectOf(p: Picture): PhotoSubject {
    const d = this.book.deployment(p.from)!;
    const s = photoSubject(d, p.frame, this.records.get(p.frame.species!)!, isNight(p.frame.at), (x, z) => this.scene.terrain.heightAt(x, z));
    s.image = this.photos.peek(pictureKey(this.book, p)) ?? undefined;
    return s;
  }

  /** Five kinds of about the right size and country, the right one among them. */
  private choices(p: Picture): FaunaRecord[] {
    const truth = this.records.get(p.frame.species!)!;
    const season = seasonAt(p.frame.at);
    const unlike = (r: FaunaRecord) => Math.abs(Math.log(r.lengthCm / truth.lengthCm)) + (r.group === truth.group ? 0 : 0.8) + (r.habitats.some((h) => truth.habitats.includes(h)) ? 0 : 0.5);
    const others = [...this.records.values()].filter((r) => r !== truth && habitOf(r) && r.seasons.includes(season)).sort((a, b) => unlike(a) - unlike(b)).slice(0, 4);
    return [truth, ...others].sort((a, b) => a.name.localeCompare(b.name));
  }

  private answer(p: Picture, id: string): boolean {
    if (!this.book.name(p, id)) return false;
    const s = this.subjectOf(p);
    const { land } = this.scene.terrain;
    const { at, pose } = p.frame;
    this.expedition.observe({
      kind: 'fauna', id, day: dayOf(at), season: seasonAt(at), hour: hourOf(at),
      habitat: land.habitatAt(s.x, s.z), elevationM: land.elevationM(s.x, s.z), x: s.x, z: s.z,
      state: s.state, means: 'camera', distanceM: s.distanceM, unaware: pose !== 'alert',
    });
    if (this.book.findSpare()) this.hooks.toast('In the bottom of the station trunk, under a pair of winter socks, is a second camera. The note on it says: spare, eats batteries. You can hang two now.', 'goal');
    this.hooks.save();
    return true;
  }

  /** Prints glued in beside a logbook entry, as HTML. They fill in as they are found. */
  pasted(id: string): string {
    const glued = this.book.pictures.filter((p) => p.pasted && p.named === id).slice(-2);
    if (!glued.length) return '';
    setTimeout(() => {
      for (const p of glued) {
        const key = CSS.escape(pictureKey(this.book, p));
        void this.image(p).then((url) => this.root.querySelectorAll<HTMLImageElement>(`.tc-pasted img[data-key="${key}"]`).forEach((img) => (img.src = url)));
      }
    });
    const print = (p: Picture) => `<figure class="tc-pasted"><img data-key="${pictureKey(this.book, p)}" alt="Trail camera picture"><figcaption>Day ${dayOf(p.frame.at)}, ${seasonAt(p.frame.at)}. ${this.book.deployment(p.from)?.place ?? ''}</figcaption></figure>`;
    return `<div>${glued.map(print).join('')}</div>`;
  }

  // ---------------------------------------------------------------- saving

  serialize(): string {
    return this.book.serialize();
  }

  /** Restores a save, or begins afresh with null. */
  load(saved: string | null | undefined): void {
    this.scene.trailcams.cancelOrders();
    this.photos.forgetWaiting();
    this.book.load(saved, this.world, Math.floor(Math.random() * 2 ** 31));
    this.last = NaN;
    this.sync();
    void this.photos.keepOnly(new Set(this.book.pictures.map((p) => pictureKey(this.book, p))));
  }
}
