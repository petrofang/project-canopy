/**
 * The survey book's pages on weather and season: signs the player has noticed and what they are worth, Maren's lines on
 * what may be coming, and the great moments witnessed. Also reads out the station's instruments when looked at closely.
 */
import * as THREE from 'three/webgpu';
import weatherData from '../data/weather.json';
import { conditionsLine, wonder } from '../nature/Wonders';
import type { SceneManager } from '../world/SceneManager';
import './almanac.css';

interface WeatherLesson {
  id: string;
  title: string;
  body: string;
  tryIt: string;
  truth: string;
}

const LESSONS = new Map((weatherData.lessons as WeatherLesson[]).map((l) => [l.id, l]));
/** Shortest time (s) between two remarks on the weather. */
const QUIET = 75;
/** Most of Maren's lines shown at once. */
const LINES = 4;

export class AlmanacPages {
  /** Told of each sign of the weather the first time the player notices it. */
  onNotice: ((id: string) => void) | null = null;
  private readonly scene: SceneManager;
  private readonly toast: (message: string, kind: string) => void;
  private readonly readout: HTMLElement;
  private readonly noticed = new Set<string>();
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private timer = 0;
  private quiet = 40;

  constructor(root: HTMLElement, scene: SceneManager, toast: (message: string, kind: string) => void) {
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
    this.toast(`${LESSONS.get(id)!.title}. A page on it is in your survey book (<kbd>J</kbd>, Almanac).`, 'info');
  }

  /** The page, as HTML. */
  page(): string {
    const { almanac } = this.scene.wonders;
    const { day, season } = this.scene;
    const lines = almanac.signs(day).filter((s) => !almanac.witnessed(s.id, Math.floor(day / 60)));
    const seen = [...almanac.memories].reverse();
    const lessons = [...this.noticed].map((id) => LESSONS.get(id)!);
    const list = (items: string[], none: string) => (items.length ? items.join('') : `<p class="almanac-none">${none}</p>`);
    return `<h2>Maren's almanac</h2>${list(
      [...new Map(lines.map((l) => [l.id, l])).values()].slice(0, LINES).map((l) => `<p class="almanac-line">${wonder(l.id).maren}</p>`),
      `She has written nothing for these days of ${season}. Look again in a few.`,
    )}
      <h2>What you have witnessed</h2>${list(
        seen.map((m) => `<details class="almanac-memory"><summary>${wonder(m.id).name}</summary><p>${wonder(m.id).passage}</p><p><small>${conditionsLine(m)}</small></p></details>`),
        'Nothing yet. The valley keeps its appointments whether anyone comes or not.',
      )}
      <h2>Reading the weather</h2><div class="way-lessons">${list(
        lessons.map((l) => `<details><summary>${l.title}</summary><p>${l.body}</p><p><b>Try it.</b> ${l.tryIt}</p><p><b>How well this works.</b> ${l.truth}</p></details>`),
        'Signs you notice in the sky, on the ground and at the station are written here.',
      )}</div>`;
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
