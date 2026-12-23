/**
 * Everything the player uses to find their way that is not the compass: the paper map, the trail signs, and
 * the certain landmarks that settle an "I think I am here". The HUD only has to pass on keys and frames.
 */
import type { Expedition } from '../../nature/Expedition';
import { WORLD_HALF } from '../../nature/Land';
import { bearingOfYaw } from '../../nature/Bearing';
import type { TrailSign } from '../../nature/Trails';
import type { SceneManager } from '../../world/SceneManager';
import { SaveStore } from '../SaveStore';
import type { PlaceId } from '../../nature/Land';
import { kindsAt, type Ground, type Spot } from '../../nature/RecordPlaces';
import { GRID_SIZE } from '../../sim/WatershedSim';
import { TILE_SIZE } from '../../world/TerrainMesh';
import type { Tile } from '../../sim/Types';
import type { Landmark } from './MapNotes';
import { PaperMap, type BearingSource } from './PaperMap';
import { SheetView, type SheetSource, type SheetSpot, type SheetViewOptions } from './SheetView';
import { Tracing } from './tracing';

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
  private readonly source: SheetSource;
  /** Brings back whatever the map was laid over. */
  private under: (() => void) | null = null;
  /** The map was put aside for a page of the logbook, and comes back when the book is shut. */
  private waiting = false;
  private turning = false;
  /** Turns the logbook to a place's page. */
  onPage: ((id: PlaceId) => void) | null = null;

  constructor(root: HTMLElement, scene: SceneManager, expedition: Expedition, tiles: () => readonly Tile[], toast: (message: string, kind: string) => void) {
    this.scene = scene;
    this.expedition = expedition;
    this.toast = toast;
    const { trails, player } = scene;
    const land = scene.terrain.land;
    const tracing = new Tracing({ tiles, tile: TILE_SIZE, grid: GRID_SIZE, course: trails.course, day: () => scene.day });
    const ground = (): Ground => ({ land, trails: trails.network, station: trails.station, visited: expedition.visited });
    const where = () => ({ x: player.position.x, z: player.position.z, bearing: bearingOfYaw(player.yaw), day: scene.day });
    // The setting belongs to the compass; without it, nobody is shown where they are.
    const guided = () => SaveStore.settings.wayfinding === 'guided';
    const tent = () => scene.camp.spot;
    const counts = () => {
      const { logbook } = expedition;
      return kindsAt(logbook.entries.flatMap((e) => (e.kind === 'place' || e.kind === 'sky' ? [] : [logbook.dataFor(e)?.sites ?? []])), ground());
    };
    this.map = new PaperMap(
      root,
      { land, course: trails.course, trails: trails.network, evidence: scene.evidencePlan, station: trails.station, tracing },
      {
        revealed: () => expedition.revealed,
        visited: () => expedition.visited,
        player: where,
        guided,
        tent,
        counts,
        openPage: (id) => this.turnToPage(id),
        onClose: () => {
          if (this.turning) return;
          const back = this.under;
          this.under = null;
          if (back) back();
          else scene.lockPointer();
        },
        cue: (kind) => (kind === 'unfold' ? scene.cues?.newPage() : scene.cues?.pencil()),
      },
    );
    this.source = { art: () => this.map.sheet, notes: this.map.notes, tracing, station: trails.station, half: WORLD_HALF, ground, revealed: () => expedition.revealed, counts, guided, player: where, tent };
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

  /** Unfolds the sheet: as it was left, at a point, or over the reach with the survey traced on it. `back` is called when it is folded away. */
  open(at?: SheetSpot | 'tracing' | null, back: (() => void) | null = null): void {
    document.exitPointerLock();
    this.showSign(null);
    // Going over to the map from a page that came from the map is only going back to it.
    this.under = this.waiting ? null : back;
    this.waiting = false;
    if (at === 'tracing') this.map.openTracing();
    else if (at) this.map.openAt(at.x, at.z, at.scale);
    else this.map.open();
  }

  /** Call when a book is shut. Returns true if the map was waiting under it, and is open again. */
  resume(): boolean {
    if (!this.waiting) return false;
    this.open();
    return true;
  }

  private turnToPage(id: PlaceId): void {
    // If the map was lying on the book, this goes back to the book; otherwise the map waits under it.
    this.waiting = !this.under;
    this.under = null;
    this.turning = true;
    this.map.close();
    this.turning = false;
    this.onPage?.(id);
  }

  /** Puts a copy of the sheet into a page. Call `refresh` on it after changes and `dispose` when the page is turned. */
  copy(host: HTMLElement, options?: SheetViewOptions): SheetView {
    return new SheetView(this.source).mount(host, options);
  }

  /** Middle and scale (for `copy`) that fit the survey tracing into a host. */
  reach(host: HTMLElement): { centre: { x: number; z: number }; scale: number } {
    const f = this.source.tracing!.frame;
    return { centre: { x: f.x, z: f.z }, scale: Math.min(host.clientWidth / (f.width + 14), host.clientHeight / (f.height + 14)) };
  }

  /** What tells which place a record belongs to, for pages that link to places. See nature/RecordPlaces. */
  get ground(): Ground {
    return this.source.ground();
  }

  /** Where one subject has been recorded, in words: named places, and roughly where the others were. */
  whereWords(records: readonly Spot[]): string {
    return new SheetView(this.source).words(records);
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
