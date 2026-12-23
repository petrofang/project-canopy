import type { Expedition } from '../nature/Expedition';
import { SOUGHT, remarkOn } from '../nature/Seeking';
import type { SceneManager } from '../world/SceneManager';

/** Seconds a spot must go on saying the same thing before it is worth saying, and between one remark and the next. */
const SETTLE = 1.6;
const REST = 14;
/** Seconds before the same remark may come again: long enough to have gone somewhere else and come back. */
const FORGET = 240;
const TRUNKS_M = 9;
const PLANTS_M = 3.5;

/**
 * Says what a practised searcher would, while the player is looking for one of the small, shy clues of an open case.
 * It never says where the thing is.
 */
export class Seeker {
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly say: (text: string) => void;
  private readonly said = new Map<string, number>();
  private clock = 0;
  private next = 0;
  private last = -Infinity;
  private pending: { key: string; since: number } | null = null;

  constructor(scene: SceneManager, expedition: Expedition, say: (text: string) => void) {
    this.scene = scene;
    this.expedition = expedition;
    this.say = say;
  }

  /** The clue being looked for here: one still wanted by an open case whose place this is. */
  private wanted(): string | null {
    const { x, z } = this.scene.player.position;
    const { cases, openCases } = this.expedition;
    for (const c of openCases) {
      if (cases.state(c.id).solved) continue;
      const place = this.scene.terrain.land.places.find((p) => p.id === c.place);
      if (!place || Math.hypot(place.x - x, place.z - z) > place.radius + 15) continue;
      const missing = cases.progress(c.id).missing.find((k) => SOUGHT.includes(k));
      if (missing) return missing;
    }
    return null;
  }

  update(dt: number, looking: boolean): void {
    this.clock += dt;
    const { scene } = this;
    if (looking) scene.fallenWood.turnAhead();
    if ((this.next -= dt) > 0) return;
    this.next = 0.8;
    const clue = this.wanted();
    if (!clue) return;
    const { x, z } = scene.player.position;
    const w = scene.weatherNow;
    const remark = remarkOn(clue, {
      habitat: scene.terrain.land.habitatAt(x, z), season: scene.season, hour: scene.hour, raining: w.rain > 0.06, tempC: w.tempC,
      trunks: scene.landscape.trees.near(x, z, TRUNKS_M).filter((t) => t.dbhCm >= 14).map((t) => ({ id: t.id, cm: t.dbhCm, distance: Math.hypot(t.x - x, t.z - z) })),
      plants: new Set(scene.understory.observables().filter((o) => Math.hypot(o.x - x, o.z - z) < PLANTS_M).map((o) => o.id)),
      log: scene.fallenWood.nearest(x, z),
    });
    if (!remark) {
      this.pending = null;
      return;
    }
    const key = `${clue}:${remark.key}`;
    if (this.pending?.key !== key) this.pending = { key, since: this.clock };
    if (this.clock - this.pending.since < SETTLE || this.clock - this.last < REST || this.clock - (this.said.get(key) ?? -Infinity) < FORGET) return;
    this.said.set(key, this.clock);
    this.last = this.clock;
    this.say(remark.text);
  }
}
