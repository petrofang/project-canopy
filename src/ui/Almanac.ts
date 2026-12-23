/**
 * Weather and season as the player comes to notice them: the signs met so far, Maren's lines on what may be coming, and
 * the great moments witnessed, all for the field book. Also reads out the station's instruments when looked at closely.
 */
import * as THREE from 'three/webgpu';
import weatherData from '../data/weather.json';
import { conditionsLine, wonder } from '../nature/Wonders';
import type { SceneManager } from '../world/SceneManager';
import type { Witnessed } from './book/Desk';
import './almanac.css';

const LESSONS = new Map(weatherData.lessons.map((l) => [l.id, l]));
/** Shortest time (s) between two remarks on the weather. */
const QUIET = 75;

export class AlmanacPages {
  /** Told of each sign of the weather the first time the player notices it. */
  onNotice: ((id: string) => void) | null = null;
  private readonly scene: SceneManager;
  private readonly toast: (message: string, kind: string, leads: string) => void;
  private readonly readout: HTMLElement;
  /** Signs of the weather met so far, in order. */
  readonly noticed = new Set<string>();
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private timer = 0;
  private quiet = 40;

  constructor(root: HTMLElement, scene: SceneManager, toast: (message: string, kind: string, leads: string) => void) {
    this.scene = scene;
    this.toast = toast;
    this.readout = document.createElement('div');
    this.readout.className = 'station-reading';
    this.readout.setAttribute('role', 'status');
    root.appendChild(this.readout);
  }

  update(dt: number): void {
    this.quiet -= dt;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.25;
    const { weather, camera, binoculars } = this.scene;
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.ahead);
    const reading = binoculars.raised ? null : weather.station.reading(this.eye, this.ahead);
    this.readout.classList.toggle('on', !!reading);
    if (reading) {
      if (this.readout.textContent !== reading.text) this.readout.textContent = reading.text;
      if (this.notice(reading.id)) this.remark(reading.id);
      return;
    }
    if (this.quiet > 0 || binoculars.raised) return;
    const fresh = weather.signs.find((id) => LESSONS.has(id) && !this.noticed.has(id));
    if (fresh && this.notice(fresh)) this.remark(fresh);
  }

  private notice(id: string): boolean {
    if (!LESSONS.has(id) || this.noticed.has(id)) return false;
    this.noticed.add(id);
    this.onNotice?.(id);
    return true;
  }

  private remark(id: string): void {
    this.quiet = QUIET;
    this.toast(`${LESSONS.get(id)!.title}. Press <kbd>Tab</kbd> for the page on it.`, 'hint', `lessons:weather/${id}`);
  }

  /** What Maren wrote for these days and has not yet come true this year, and everything witnessed. */
  get pages(): { lines: Array<{ text: string; place: string | null }>; witnessed: Witnessed[] } {
    const { almanac } = this.scene.wonders;
    const { day } = this.scene;
    const coming = new Set(almanac.signs(day).filter((s) => !almanac.witnessed(s.id, Math.floor(day / 60))).map((s) => s.id));
    const latest = new Map(almanac.memories.map((m) => [m.id, m]));
    return {
      lines: [...coming].map((id) => ({ text: wonder(id).maren, place: wonder(id).place ?? null })),
      witnessed: [...latest.values()].map((m) => ({ id: m.id, name: wonder(m.id).name, passage: wonder(m.id).passage, conditions: conditionsLine(m), day: m.day })),
    };
  }

  serialize(): string {
    return JSON.stringify([...this.noticed]);
  }

  load(saved: string | null | undefined): void {
    this.noticed.clear();
    try {
      const ids: unknown = JSON.parse(saved ?? '[]');
      if (Array.isArray(ids)) for (const id of ids) if (LESSONS.has(id as string)) this.noticed.add(id as string);
    } catch {
      // Unreadable: the signs will be noticed afresh.
    }
    for (const id of this.noticed) this.onNotice?.(id);
  }
}
