/**
 * Everything the player uses to find their way that is not the compass: the paper map, the trail signs, and
 * the certain landmarks that settle an "I think I am here". The HUD only has to pass on keys and frames.
 */
import type { Expedition } from '../../nature/Expedition';
import { bearingOfYaw } from '../../nature/Bearing';
import type { TrailSign } from '../../nature/Trails';
import type { SceneManager } from '../../world/SceneManager';
import { SaveStore } from '../SaveStore';
import type { Landmark } from './MapNotes';
import { PaperMap, type BearingSource } from './PaperMap';

const ARROWS = { left: '←', right: '→', ahead: '↑', back: '↓' } as const;
/** How near (m) the middle of a place one must come before there is no doubt about it. */
const CERTAIN = 32;

export class Wayfinding {
  readonly map: PaperMap;
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly toast: (message: string, kind: string) => void;
  private readonly board: HTMLElement;
  private sign: TrailSign | null = null;
  private at: string | null = null;
  private lookTimer = 0;
  private placeTimer = 0;

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, toast: (message: string, kind: string) => void) {
    this.scene = scene;
    this.expedition = expedition;
    this.toast = toast;
    const { trails, player } = scene;
    this.map = new PaperMap(
      root,
      { land: scene.terrain.land, course: trails.course, trails: trails.network, evidence: scene.evidencePlan, station: trails.station },
      {
        revealed: () => expedition.revealed,
        visited: () => expedition.visited,
        player: () => ({ x: player.position.x, z: player.position.z, bearing: bearingOfYaw(player.yaw), day: scene.day }),
        // The setting belongs to the compass; without it, nobody is shown where they are.
        guided: () => (SaveStore.settings as { wayfinding?: string }).wayfinding === 'guided',
        onClose: () => scene.lockPointer(),
        cue: (kind) => (kind === 'unfold' ? scene.cues?.newPage() : scene.cues?.pencil()),
      },
    );
    this.board = document.createElement('div');
    this.board.className = 'trail-sign hidden';
    this.board.setAttribute('role', 'status');
    root.appendChild(this.board);
    this.map.prepare();
  }

  get isOpen(): boolean {
    return this.map.isOpen;
  }

  /** Lets the hand compass offer its reading when a line is being laid off. */
  set bearingSource(source: BearingSource | null) {
    this.map.bearingSource = source;
  }

  open(): void {
    document.exitPointerLock();
    this.showSign(null);
    this.map.open();
  }

  /** Keys while the map is up. */
  key(e: KeyboardEvent): void {
    this.map.key(e);
  }

  serialize(): string {
    return this.map.serialize();
  }

  load(saved: string | null | undefined): void {
    this.at = null;
    this.map.load(saved);
  }

  update(dt: number): void {
    this.map.update(dt);
    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      this.lookTimer = 0.15;
      this.showSign(this.map.isOpen ? null : this.scene.trails.signInView(this.scene.camera));
    }
    this.placeTimer -= dt;
    if (this.placeTimer <= 0) {
      this.placeTimer = 0.5;
      const here = this.landmark();
      if (here?.id !== this.at) {
        this.at = here?.id ?? null;
        if (here) this.arrive(here);
      }
    }
  }

  private arrive(here: Landmark): void {
    const words = this.map.arrive(here);
    if (words) this.toast(words, 'goal');
  }

  /** Where the player is, if it is somewhere that cannot be mistaken for anywhere else. */
  private landmark(): Landmark | null {
    const { x, z } = this.scene.player.position;
    const near = (p: { x: number; z: number }, reach: number) => Math.hypot(p.x - x, p.z - z) < reach;
    const { trails, terrain } = this.scene;
    for (const c of trails.network.crossings) if (near({ x: (c.a.x + c.b.x) / 2, z: (c.a.z + c.b.z) / 2 }, 5)) return { id: c.id, name: c.name, x, z };
    if (near(trails.station, 12)) return { id: 'station', name: 'Field Station', x, z };
    const place = terrain.land.placeAt(x, z);
    // The rim of a wide place could be anywhere; its heart could not. Nor does an unvisited place name itself.
    return place && this.expedition.visited.has(place.id) && near(place, Math.min(place.radius, CERTAIN)) ? { id: place.id, name: place.name, x, z } : null;
  }

  private showSign(sign: TrailSign | null): void {
    if (sign === this.sign) return;
    this.sign = sign;
    this.board.classList.toggle('hidden', !sign);
    if (!sign) return;
    this.board.replaceChildren(
      ...sign.boards.map((b) => {
        const row = document.createElement('div');
        if (b.metres === null) {
          row.className = 'title';
          row.textContent = b.text;
          return row;
        }
        const arrow = document.createElement('i');
        arrow.textContent = ARROWS[b.arrow!];
        const name = document.createElement('b');
        name.textContent = b.text;
        const far = document.createElement('span');
        far.textContent = `${b.metres} m`;
        row.append(arrow, name, far);
        return row;
      }),
    );
    const node = this.scene.trails.network.node(sign.node);
    this.arrive({ id: sign.id, name: node?.place ? node.name : 'the trail sign', x: sign.x, z: sign.z });
  }
}
