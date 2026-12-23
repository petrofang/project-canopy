import { HABITAT_LABEL } from '../nature/Logbook';
import { morningAt, slopeDegrees, type CampSpot, type SiteReport } from '../nature/Campsite';
import { CAMP_RANGE } from '../world/Camp';
import type { SceneManager } from '../world/SceneManager';
import { SaveStore } from './SaveStore';

/** Metres ahead of the player at which the tent goes up. */
const AHEAD = 4.4;
/** Holding the key this long (ms) puts the tent away again. */
const HOLD_MS = 450;
const JUDGE_INTERVAL = 0.22;
/** How far (m) to look for level ground when there is none here. */
const SCOUT_RANGE = 170;
const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

export interface CampSetupHooks {
  toast(message: string, kind: string): void;
  /** Runs a change behind a short fade. */
  fade(change: () => void): void;
  /** Called once the camp has moved. */
  changed(): void;
}

/** Choosing a place for the light camp: a see-through tent on the ground ahead, and what is good or bad about the spot. */
export class CampSetup {
  previewing = false;
  private readonly scene: SceneManager;
  private readonly hooks: CampSetupHooks;
  private readonly card: HTMLElement;
  private spot: CampSpot = { x: Infinity, z: 0, yaw: 0 };
  private report: SiteReport | null = null;
  private judged: CampSpot | null = null;
  private timer = 0;
  private pressedAt = 0;
  /** The key went down while choosing, so letting go pitches the tent. */
  private armed = false;
  private scout: { x: number; z: number; step: number; found: { x: number; z: number } | null } | null = null;

  constructor(root: HTMLElement, scene: SceneManager, hooks: CampSetupHooks) {
    this.scene = scene;
    this.hooks = hooks;
    this.card = document.createElement('aside');
    this.card.className = 'site-card hidden';
    root.appendChild(this.card);
  }

  /** Handles a key press. Returns whether it was meant for the camp. */
  keyDown(e: KeyboardEvent): boolean {
    if (e.code === 'KeyK') {
      if (e.repeat) return true;
      this.pressedAt = performance.now();
      if (this.previewing) this.armed = true;
      else if (this.atTent) this.pack();
      else this.begin();
      return true;
    }
    if (!this.previewing) return false;
    if (e.code === 'Escape') this.cancel();
    else if (e.code === 'KeyE') this.confirm();
    else return false;
    return true;
  }

  keyUp(code: string): void {
    if (code !== 'KeyK') return;
    const pitch = this.armed && this.previewing;
    this.armed = false;
    if (pitch) this.confirm();
  }

  private get atTent(): boolean {
    const p = this.scene.player.position;
    const near = this.scene.camp.nearest(p.x, p.z);
    return near.at === 'tent' && near.distance <= CAMP_RANGE;
  }

  begin(): void {
    this.previewing = true;
    this.armed = false;
    this.timer = 0;
    this.report = null;
    this.judged = null;
    this.update(0);
  }

  cancel(): void {
    if (!this.previewing) return;
    this.previewing = false;
    this.armed = false;
    this.scene.camp.hideGhost();
    this.card.classList.add('hidden');
  }

  confirm(): void {
    if (!this.previewing) return;
    const spot = { ...this.spot };
    const report = this.scene.siteReport(spot.x, spot.z);
    if (!report.ok) {
      this.hooks.toast(report.reasons[0].text, 'warning');
      return;
    }
    this.cancel();
    this.rustle();
    this.hooks.fade(() => {
      this.scene.camp.pitch(spot);
      const { fire } = this.scene.camp;
      this.hooks.toast(`Your tent is up. ${fire.why}`, 'info');
      // Guided wayfinding draws the tent on the map; otherwise it is for the player to remember.
      if (SaveStore.settings.wayfinding !== 'guided' && SaveStore.firstTime('tent-on-map')) this.hooks.toast('Your tent is not on the map. Unfold it with <kbd>M</kbd> and pencil a mark where you think you have pitched it, to find your way back.', 'info');
      this.hooks.changed();
    });
  }

  private pack(): void {
    this.rustle();
    this.hooks.fade(() => {
      this.scene.camp.pack();
      this.hooks.toast('All packed. You fluff up the flattened leaves, and nobody would know you had slept here.', 'info');
      this.hooks.changed();
    });
  }

  private rustle(): void {
    for (const [delay, kind] of [[0, 'leaves'], [260, 'leaves'], [520, 'soil'], [700, 'leaves']] as const) setTimeout(() => this.scene.sound.toolSound(kind), delay);
  }

  update(dt: number): void {
    if (!this.previewing) return;
    if (this.armed && performance.now() - this.pressedAt > HOLD_MS) return this.cancel();
    const { player, camp } = this.scene;
    const x = player.position.x - Math.sin(player.yaw) * AHEAD;
    const z = player.position.z - Math.cos(player.yaw) * AHEAD;
    const moved = Math.hypot(x - this.spot.x, z - this.spot.z) > 0.03;
    this.spot = { x, z, yaw: player.yaw };
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = JUDGE_INTERVAL;
      if (!this.report || !this.judged || Math.hypot(x - this.judged.x, z - this.judged.z) > 0.12) {
        this.report = this.scene.siteReport(x, z);
        this.judged = { ...this.spot };
        this.render();
      }
    }
    if (this.report?.reasons.some((r) => r.id === 'steep') && this.search(x, z)) this.render();
    if (moved || !this.judged || this.timer === JUDGE_INTERVAL) camp.showGhost(this.spot, !this.report?.ok ? 'bad' : this.report.quality >= 0.7 ? 'good' : 'fair');
  }

  /** Looks a little farther each frame for level ground, spiralling out. Returns whether it has just found some. */
  private search(x: number, z: number): boolean {
    let s = this.scout;
    if (!s || Math.hypot(s.x - x, s.z - z) > 25) s = this.scout = { x, z, step: 0, found: null };
    if (s.found) return false;
    const { land } = this.scene.terrain;
    for (let k = 0; k < 4; k++) {
      const i = ++s.step;
      const r = 6 * Math.sqrt(i);
      if (r > SCOUT_RANGE) return false;
      const px = s.x + Math.cos(i * 2.39996) * r;
      const pz = s.z + Math.sin(i * 2.39996) * r;
      if (slopeDegrees(land, px, pz) > 7 || !this.scene.siteReport(px, pz).ok) continue;
      s.found = { x: px, z: pz };
      return true;
    }
    return false;
  }

  private render(): void {
    const r = this.report!;
    const { land } = this.scene.terrain;
    // One or two reasons are enough to move on; no need to list every fault.
    const lines = r.reasons.filter((q) => r.ok || q.forbids).slice(0, 2).map((q) => `<li class="${q.forbids ? 'no' : 'but'}">${q.text}</li>`);
    if (r.ok) {
      for (const t of r.tips) lines.push(`<li class="tip">${t}</li>`);
      const m = morningAt(land, this.spot.x, this.spot.z, this.scene.season);
      const near = m.nearby ? `, with the ${HABITAT_LABEL[m.nearby.habitat].toLowerCase()} close by` : '';
      lines.push(`<li class="wake">You would wake in the ${HABITAT_LABEL[m.habitat].toLowerCase()}${near}.</li>`);
    } else if (this.scout?.found && r.reasons.some((q) => q.id === 'steep')) {
      const p = this.scene.player.position;
      const dx = this.scout.found.x - p.x;
      const dz = this.scout.found.z - p.z;
      const bearing = Math.round((Math.atan2(dx, -dz) / Math.PI) * 4 + 8) % 8;
      lines.push(`<li class="tip">There is a level bench about ${Math.max(10, Math.round(Math.hypot(dx, dz) / 10) * 10)} m to the ${COMPASS[bearing]}.</li>`);
    }
    const verdict = !r.ok ? 'Not here' : r.quality >= 0.85 ? 'A fine spot' : r.quality >= 0.7 ? 'A good spot' : 'It would do';
    this.card.className = `site-card ${!r.ok ? 'bad' : r.quality >= 0.7 ? 'good' : 'fair'}`;
    this.card.innerHTML = `<h3>${verdict}</h3><ul>${lines.join('')}</ul><p>${r.ok ? '<kbd>K</kbd> or <kbd>E</kbd> pitch the tent' : 'Walk on a little'} · hold <kbd>K</kbd> or <kbd>Esc</kbd> to put it away</p>`;
  }

  /** What to say on waking at the nearer camp. */
  morning(quality: number): string[] {
    const { camp, terrain, season, player } = this.scene;
    const at = camp.nearest(player.position.x, player.position.z).at;
    const spot = at === 'tent' && camp.spot ? camp.spot : camp.station;
    const m = morningAt(terrain.land, spot.x, spot.z, season);
    const slept = at === 'station' ? '' : quality >= 0.7 ? ' You slept well, and the morning feels long.' : '';
    const out = [`<b>${HABITAT_LABEL[m.habitat]}, first light.</b> ${m.line}${slept}`];
    if (m.nearby) out.unshift(`<b>A short walk away: ${HABITAT_LABEL[m.nearby.habitat].toLowerCase()}.</b> ${m.nearby.line}`);
    return out;
  }
}
