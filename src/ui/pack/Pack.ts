import type { Expedition } from '../../nature/Expedition';
import { identifyRange, type FieldTool, type FocusTarget } from '../../nature/Field';
import type { GrownTree } from '../../nature/Forest';
import type { TorchMode } from '../../nature/NightSight';
import { TOOLS } from '../../nature/Toolkit';
import { SIGN_STATES } from '../../nature/TrackReading';
import type { GroundTarget, SceneManager } from '../../world/SceneManager';
import { MARKS, TALL_EVIDENCE } from '../FieldTools';
import type { Toolbar } from '../Toolbar';
import { ALWAYS, carriedByKey, carriedItem, isAlways, loopKey, type AlwaysId } from './carried';
import { Tact, offerFor, type Offer, type Sight } from './offers';
import { picture } from './pictures';
import { Roll, rollEm, type Layout } from './Roll';
import { KIT_OPTIONS, TRAY, fit, purpose, worth } from './tray';

/** Loops sewn into the canvas, one for each tool there is to earn. */
const LOOPS = 10;
const TICK = 0.15;
/** Tools a beginner carries but may not think of. Later ones are remembered as they are earned. */
const FIRST_FINDS = 8;
/** Dark enough to want a light. */
const DARK = 0.6;
const key = (k: string) => `<kbd class="pk-key">${k}</kbd>`;
/** Used for as long as E is held down. */
const HELD = new Set(['loupe', 'ear']);
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);
/** A roll of canvas tied with a strap, for the pack itself. */
const BUNDLE = '<svg viewBox="0 0 40 26" aria-hidden="true"><path d="M5 5h29q4 0 4 8t-4 8H5z" fill="#6f6546"/><path d="M5 5h29q2 0 3 3H5z" fill="#8f8460"/><ellipse cx="6" cy="13" rx="4" ry="8" fill="#5a5138"/><path d="M6 8.500q2.200 1 2.200 4.500T6 17.500 4 13t2-2.500 1.200 2.500" fill="none" stroke="#a89c74" stroke-width="1"/><path d="M14 5v16M28 5v16" stroke="#4d2f1a" stroke-width="3.200"/><path d="M14 5v16M28 5v16" stroke="#8a5a34" stroke-width="1.800"/><path d="M12.400 12h3.200v3h-3.200zM26.400 12h3.200v3h-3.200z" fill="none" stroke="#d9b56a" stroke-width="1"/></svg>';

export interface PackHooks {
  toolbar: Toolbar;
  scene: SceneManager;
  expedition: Expedition;
  /** Opens or raises the things that are always carried. */
  open: Record<AlwaysId, () => void>;
  /** Puts down whatever would be in the way: glasses, a tent half chosen, a long look. */
  clearHands(): void;
  /** Puts the compass away, to free the hands for a tool. */
  lowerCompass(): void;
  /** What the player is aiming at, the ground under the reticle, and the trunk within reach. */
  focus(): FocusTarget | null;
  ground(): GroundTarget | null;
  trunk(): GrownTree | null;
  /** Something under the reticle already says what E does. */
  prompted(): boolean;
  /** Told when the pack is opened, and when something is taken from it. */
  notify(event: 'pack' | 'take'): void;
  rustle(): void;
}

/**
 * Everything the player carries: the canvas roll on B, the seedling tray, the corner that shows what is in hand, and
 * the quiet offer of the right tool.
 */
export class Pack {
  private readonly hooks: PackHooks;
  private readonly roll: Roll;
  private readonly corner: HTMLElement;
  private readonly chip: HTMLElement;
  private readonly tact = new Tact();
  /** Carried but never yet taken up. */
  private readonly fresh = new Set<string>();
  /** Not yet seen in the pack since it was earned. */
  private readonly unseen = new Set<string>();
  /** Kept so that the browser does not forget them. */
  private readonly shelf: HTMLImageElement[] = [];
  private offer: Offer | null = null;
  private timer = 0;
  private plotKey = '';

  constructor(root: HTMLElement, roll: Roll, hooks: PackHooks) {
    this.hooks = hooks;
    this.roll = roll;
    this.corner = document.createElement('div');
    this.corner.className = 'pk-corner';
    this.chip = document.createElement('div');
    this.chip.className = 'pk-offer';
    root.append(this.chip, this.corner);
    this.unwrap();
    roll.onToggle = (open) => {
      hooks.rustle();
      if (open) hooks.toolbar.tuck();
      else if (hooks.toolbar.selected === 'kit') hooks.toolbar.reveal('strip');
      root.classList.toggle('pack-dark', hooks.scene.atmosphere.night > DARK);
    };
  }

  /** Fetches and unpacks every picture while nobody is waiting for one, so that the first look is as quick as the rest. */
  private unwrap(): void {
    const shelf = document.createElement('div');
    const em = rollEm();
    shelf.innerHTML = [
      ...[...ALWAYS, ...TOOLS].map((c) => picture(c.id, { size: Math.round(em * 5.3) })),
      ...(['white', 'red'] as const).map((state) => picture('flashlight', { size: Math.round(em * 5.3), state })),
      ...KIT_OPTIONS.map((o) => picture(o.id, { size: Math.round(em * 4.2) })),
    ].join('');
    this.shelf.push(...shelf.querySelectorAll('img'));
    for (const img of this.shelf) void img.decode().catch(() => undefined);
  }

  get isOpen(): boolean {
    return this.roll.open !== null;
  }

  /** Whether the seedling tray is what lies open. */
  get isTray(): boolean {
    return this.roll.open === 'tray';
  }

  close(): void {
    this.roll.close();
  }

  /** B or Q going down in the open. Returns whether it was for the pack. */
  keyDown(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.code !== 'KeyB' && e.code !== 'KeyQ')) return false;
    // With the compass up, Q belongs to its ring.
    if (e.code === 'KeyQ' && this.hooks.scene.compass.up) return false;
    if (e.repeat) return true;
    if (e.code === 'KeyB') this.open(e.timeStamp);
    else if (this.hooks.toolbar.selected === 'kit') this.openTray(e.timeStamp);
    return true;
  }

  /** @param heldSince when the key now held down was pressed, for a quick pick */
  open(heldSince = NaN): void {
    const { toolbar } = this.hooks;
    this.hooks.clearHands();
    const offered = this.wanted()?.id;
    const layout: Layout = {
      name: 'pack',
      label: 'Your pack',
      html: () => this.packHtml(offered),
      about: (id) => this.aboutCarried(id, id === offered),
      start: offered ?? this.inHand ?? 'fieldbook',
      choose: (id) => this.choose(id),
      byKey: (code) => carriedByKey(code, toolbar.carried),
      toggles: ['KeyB'],
    };
    this.roll.show(layout, heldSince);
    this.unseen.clear();
    this.hooks.notify('pack');
  }

  /** Lays the planting kit out to choose from. */
  openTray(heldSince = NaN): void {
    const { toolbar } = this.hooks;
    this.hooks.clearHands();
    const firstTen = TRAY.slice(0, -1).flatMap((g) => g.options);
    this.plotKey = this.plot();
    const hint = this.offer?.id === 'kit' ? this.offer.option : undefined;
    this.roll.show({
      name: 'tray',
      label: 'The planting kit',
      html: () => this.trayHtml(),
      about: (id) => this.aboutOption(id),
      start: hint ?? toolbar.option?.id ?? null,
      choose: (id) => toolbar.choose(id),
      byKey: (code) => {
        const digit = /^Digit(\d)$/.exec(code);
        return digit ? (firstTen[(Number(digit[1]) + 9) % 10]?.id ?? null) : null;
      },
      toggles: ['KeyQ', 'KeyB'],
    }, heldSince);
  }

  private choose(id: string): void {
    this.hooks.notify('take');
    if (isAlways(id)) return this.hooks.open[id]();
    this.hooks.lowerCompass();
    this.hooks.toolbar.take(id as FieldTool);
  }

  /** What the player is holding, whichever way it was raised. */
  private get inHand(): string | null {
    return this.hooks.scene.compass.up ? 'compass' : this.hooks.toolbar.selected;
  }

  /* ---------------------------------------------------------------- the roll */

  private packHtml(offered: string | undefined): string {
    const tools = this.hooks.toolbar.carried;
    const size = Math.round(rollEm() * 5.3);
    const torch = this.hooks.scene.flashlight.mode;
    const cell = (id: string) => {
      const c = carriedItem(id, tools)!;
      const marks = [id === this.inHand && 'held', id === offered && 'apt', this.unseen.has(id) && 'fresh'].filter(Boolean).join(' ');
      return `<div class="pk-cell ${marks}" role="option" data-pick="${id}"><span class="pk-pic">${picture(id, { size, state: id === 'flashlight' ? torch : undefined })}</span><i class="pk-strap"></i>${key(c.key)}<b>${c.short}</b></div>`;
    };
    const loops = Array.from({ length: LOOPS }, (_, i) => (tools[i] ? cell(tools[i]) : '<div class="pk-cell empty" aria-hidden="true"><i class="pk-strap"></i></div>'));
    return `<div class="pk-pocket">${ALWAYS.map((c) => cell(c.id)).join('')}</div><div class="pk-loops">${loops.join('')}</div>
      <p class="pk-hem">Point and click, or arrows and ${key('Enter')}. ${key('B')} rolls it up. For a quick pick, hold ${key('B')}, point, and let go.</p>`;
  }

  private aboutCarried(id: string, offered: boolean): string {
    const { toolbar, scene } = this.hooks;
    const c = carriedItem(id, toolbar.carried);
    if (!c) return '';
    let use = isAlways(id) ? c.use : `In hand, ${HELD.has(id) ? 'hold' : 'press'} ${key('E')} to ${lower(c.use)}.`;
    if (id === 'compass' && scene.compass.up) use = 'Puts it back in your pocket.';
    if (id === 'flashlight') use = { off: 'Off now. White comes first, then red.', white: 'White now. Red comes next, then off.', red: 'Red now. Off comes next.' }[scene.flashlight.mode];
    if (id === 'binoculars') use = `Comes straight up to your eyes. ${key('G')} lowers them.`;
    if (id === 'kit') use = 'Lays everything in it out in front of you, to choose from.';
    const state = id === this.inHand ? '<p class="pk-note">In your hands now.</p>' : offered ? '<p class="pk-note">Of use where you are looking.</p>' : this.unseen.has(id) ? '<p class="pk-note">New in your pack.</p>' : '';
    return `<h3>${c.name}</h3><p>${c.what}</p><p class="pk-use">${use}</p>${state}`;
  }

  /* ---------------------------------------------------------------- the tray */

  private get target(): GroundTarget | null {
    const t = this.hooks.ground();
    return t?.tile ? t : null;
  }

  private fit(id: string) {
    const t = this.target;
    return fit(id, t && { tile: t.tile!, onWater: t.onWater, wild: t.wild });
  }

  /** Changes when the ground being looked at does. */
  private plot(): string {
    const t = this.target;
    return t ? [t.tile!.x, t.tile!.z, t.onWater, t.wild, t.tile!.plants.length, t.tile!.hasRiffle].join() : '';
  }

  private trayHtml(): string {
    const size = Math.round(rollEm() * 4.2);
    let n = 0;
    const groups = TRAY.map((g) => {
      const cells = g.options.map((o) => {
        const how = this.fit(o.id)?.fit ?? '';
        const digit = n < 10 ? key(loopKey(n)) : '';
        n++;
        return `<div class="pk-cell ${how ? `fit-${how}` : ''} ${o.id === this.hooks.toolbar.option?.id ? 'held' : ''}" role="option" data-pick="${o.id}"><span class="pk-pic">${picture(o.id, { size })}</span>${digit}<i class="pk-fit"></i><b>${o.label}</b></div>`;
      }).join('');
      return `<section class="pk-group" data-group="${g.id}" style="--n:${g.options.length}"><h4>${g.title}</h4>${cells}</section>`;
    }).join('');
    return `${groups}<p class="pk-hem">Point and click, arrows and ${key('Enter')}, or a number. ${key('Q')} puts the tray away.</p>`;
  }

  private aboutOption(id: string): string {
    const o = TRAY.flatMap((g) => g.options).find((x) => x.id === id);
    if (!o) return '';
    const f = this.fit(id);
    const more = worth(id);
    return `<h3>${o.label}</h3><p>${purpose(id)}</p>${more ? `<p class="pk-more">${more}</p>` : ''}${f ? `<p class="pk-fits fit-${f.fit}"><i class="pk-fit"></i>${f.says}</p>` : '<p class="pk-use">Look at some ground nearby and this will say how it suits.</p>'}`;
  }

  /* ---------------------------------------------------------------- the right tool */

  private sight(): Sight {
    const { scene, expedition } = this.hooks;
    const t = this.hooks.focus();
    const g = this.target;
    const s = t?.subject;
    const near = !!t && t.distance < 6;
    return {
      ground: !g ? null : g.onWater ? 'water' : 'dry',
      trunk: !!this.hooks.trunk(),
      mark: near && (s!.id in MARKS || SIGN_STATES.has(s!.state ?? '')),
      tiny: !!t && t.distance < 2.2 && s!.radius < 0.12 && s!.kind !== 'fauna',
      tall: s?.kind === 'evidence' && TALL_EVIDENCE.has(s.id),
      evidence: near && s!.kind === 'evidence',
      faraway: s?.kind === 'fauna' && t!.obstacle === 'too_far' && !scene.binoculars.up && expedition.tools.has('binoculars') && t!.distance < identifyRange(s.radius, { power: 6 }),
      knotweed: !!g && !g.wild && !g.onWater && g.tile!.invasive > 0,
      still: scene.player.speed < 0.2,
    };
  }

  /** What the question in hand still wants done, where the player stands. */
  private tasks() {
    const { scene, expedition } = this.hooks;
    const p = scene.player.position;
    const c = expedition.leadCase(p.x, p.z);
    if (!c || expedition.cases.progress(c.id).status === 'ready') return [];
    return expedition.survey(c.id).flatMap(({ task, done }) => {
      const place = scene.terrain.land.places.find((q) => q.id === (task.at ?? c.place));
      return !done && place && Math.hypot(place.x - p.x, place.z - p.z) < place.radius + (task.margin ?? 30) ? [task] : [];
    });
  }

  private wanted(): Offer | null {
    const { expedition } = this.hooks;
    if (expedition.logbook.progress().found < FIRST_FINDS && !this.met.has('net')) this.fresh.add('net');
    return offerFor({ sight: this.sight(), carried: new Set(this.hooks.toolbar.carried), inHand: this.inHand, tasks: this.tasks(), fresh: this.fresh });
  }

  private readonly met = new Set<string>();

  private renderOffer(o: Offer | null): void {
    const html = o ? `${picture(o.option ?? o.id, { size: 40 })}${key(carriedItem(o.id, this.hooks.toolbar.carried)!.key)}<span>${carriedItem(o.id, this.hooks.toolbar.carried)!.short}</span>` : '';
    // It fades with its words still on it.
    if (html && this.chip.innerHTML !== html) this.chip.innerHTML = html;
    this.chip.classList.toggle('on', !!o);
  }

  /* ---------------------------------------------------------------- the corner */

  private renderCorner(): void {
    const { toolbar, scene } = this.hooks;
    const { selected, option } = toolbar;
    const torch = scene.flashlight.mode;
    const id = this.inHand;
    const item = id && carriedItem(id, toolbar.carried);
    const has = item ? `<span class="pk-has">${picture(option?.id ?? item.id, { size: 60 })}</span>` : `<span class="pk-has bundle">${BUNDLE}</span>`;
    let use = '';
    if (id === 'compass') use = `${key('N')}Put it away`;
    else if (selected === 'kit') use = `${key('Q')}The tray`;
    else if (item && !this.hooks.prompted()) use = `${key('E')}${HELD.has(item.id) ? `Hold to ${lower(item.use)}` : item.use}`;
    const dark = scene.atmosphere.night > DARK && torch === 'off';
    const light = torch !== 'off' || dark ? `<div class="pk-light ${torch}">${picture('flashlight', { size: 40, state: torch as TorchMode })}${key('L')}</div>` : '';
    const html = `${light}<div class="pk-words">${item ? `<b>${option?.label ?? item.name}</b>` : ''}${use ? `<span>${use}</span>` : ''}<span class="pk-b">${key('B')}${item ? 'Pack' : 'Your pack'}</span></div>${has}`;
    if (this.corner.dataset.html === html) return;
    this.corner.dataset.html = html;
    this.corner.innerHTML = html;
  }

  /** Call every frame. @param free the player has eyes for something new */
  update(dt: number, free: boolean): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    const since = TICK - this.timer;
    this.timer = TICK;
    const { toolbar } = this.hooks;
    if (toolbar.selected) {
      this.met.add(toolbar.selected);
      this.fresh.delete(toolbar.selected);
    }
    if (free) {
      for (const t of toolbar.arrive()) {
        this.fresh.add(t);
        this.unseen.add(t);
      }
    }
    if (this.isTray && this.plot() !== this.plotKey) {
      this.plotKey = this.plot();
      this.roll.redraw();
    }
    this.offer = this.tact.update(since, free && !this.isOpen ? this.wanted() : null);
    this.renderOffer(this.offer);
    this.renderCorner();
  }

  /** For tests: what is on offer, and what is being pointed at. */
  get state(): { open: string | null; pointing: string | null; offer: string | null } {
    return { open: this.roll.open, pointing: this.roll.pointing, offer: this.offer?.id ?? null };
  }
}
