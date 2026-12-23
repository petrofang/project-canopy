import { AMENDMENTS, FLORA } from '../sim/WatershedSim';
import type { Expedition } from '../nature/Expedition';
import type { GrownTree } from '../nature/Forest';
import type { Act, Measure } from '../nature/Survey';
import { hash2 } from '../nature/noise';
import type { Observable } from '../nature/types';
import type { SceneManager } from '../world/SceneManager';
import { SPECIES_HEIGHT } from '../world/Landscape';
import type { Glasses } from './Glasses';
import type { Toolbar, ToolOption } from './Toolbar';
import type { HandTool } from './TrailCamera';

/** Everything in the planting kit, one ring of choices. The part before the colon says what kind of work it is. */
export const KIT_OPTIONS: readonly ToolOption[] = [
  ...FLORA.map((f) => ({ id: `seed:${f.id}`, label: f.name, group: 'seed' })).sort((a, b) => Number(b.id === 'seed:speckled_alder') - Number(a.id === 'seed:speckled_alder')),
  { id: 'cobble:', label: 'River cobbles', group: 'cobble' },
  ...AMENDMENTS.map((a) => ({ id: `amend:${a.id}`, label: a.name, group: 'amend' })),
  { id: 'clear:', label: 'Spade', group: 'clear' },
];

export interface FieldToolHooks {
  toast(message: string, kind: string): void;
  /** What the player is aiming at. */
  subject(): Observable | null;
  /** The trunk within arm's reach, if any. */
  trunk(): GrownTree | null;
  look(on: boolean): void;
  takeCore(): void;
  measure(act: Act, at: { x: number; z: number }, value?: number, id?: string): void;
}

/** Marks worth laying a card beside, and what it shows. */
const MARKS: Record<string, { size: (seed: number) => number; say: (cm: number) => string }> = {
  bear_claw_marks: { size: (s) => 9 + s * 3, say: (cm) => `Up to five marks to a set, ${cm.toFixed(0)} cm across.` },
  beaver_stump: { size: () => 0, say: () => 'Grooves in pairs, laid close together, all the way round the wood.' },
  moose_browse: { size: (s) => 210 + s * 40, say: (cm) => `Torn at ${(cm / 100).toFixed(1)} m. That is out of reach of a deer.` },
  deer_browse_line: { size: () => 150, say: (cm) => `The twigs stop at ${(cm / 100).toFixed(1)} m, as if somebody had drawn a line.` },
};
const CARD_REACH = 6;
/** Farthest top (m) worth sighting with the clinometer. */
const SIGHT = 45;
const TALL_EVIDENCE = new Set(['ice_storm_crown', 'snapped_trunk', 'flag_trees', 'wolf_tree', 'drowned_snags', 'weeviled_pine']);

/** Gives the toolbar's own tools their behaviour. Other systems register over these with something better. */
export function registerFieldTools(bar: Toolbar, scene: SceneManager, expedition: Expedition, own: { glasses: Glasses; camera: HandTool; ruler: HandTool }, hooks: FieldToolHooks): void {
  const { glasses, camera, ruler } = own;
  const { land } = scene.terrain;
  const eyes = { use: () => hooks.look(true), release: () => hooks.look(false), deselect: () => hooks.look(false) };
  const hold = (kind: Parameters<SceneManager['held']['set']>[0]) => ({ select: () => scene.held.set(kind) });
  const near = (s: Observable) => Math.hypot(s.x - scene.player.position.x, s.z - scene.player.position.z);

  bar.register({
    id: 'binoculars', use: () => glasses.use(), again: () => glasses.raise(!glasses.up), deselect: () => glasses.deselect(),
    select: () => {
      scene.held.set(null);
      glasses.select();
    },
  });
  bar.register({ id: 'loupe', ...eyes, ...hold('loupe') });
  bar.register({ id: 'ear', ...eyes, ...hold('ear') });
  // The HUD works out what these three would do to the ground or the water.
  bar.register({ id: 'net', ...hold('net') });
  bar.register({ id: 'corer', ...hold('corer') });
  bar.register({ id: 'kit', options: KIT_OPTIONS });
  bar.register({
    id: 'borer', ...hold('borer'), use: hooks.takeCore,
    prompt: () => (hooks.trunk() ? null : { label: 'Stand close to a good-sized trunk', valid: false }),
  });

  bar.register({
    id: 'camera', use: () => camera.use(), deselect: () => camera.deselect(),
    select: () => {
      scene.held.set(null);
      camera.select();
    },
  });

  /** What the tape and clinometer would measure now. */
  const target = (): { kind: 'girth'; tree: GrownTree } | { kind: 'height'; x: number; z: number; m: number; id: string; name: string } | { kind: 'slope'; x: number; z: number } | null => {
    const s = hooks.subject();
    if (s?.kind === 'evidence' && TALL_EVIDENCE.has(s.id) && near(s) < SIGHT) {
      return { kind: 'height', x: s.x, z: s.z, m: s.y + s.radius - land.height(s.x, s.z), id: s.id, name: expedition.logbook.nameOf(s.id) };
    }
    const tree = hooks.trunk();
    if (tree) return { kind: 'girth', tree };
    if (s?.kind === 'flora' && near(s) > 4 && near(s) < SIGHT) {
      const t = scene.landscape.trees.near(s.x, s.z, 0.6)[0];
      if (t) return { kind: 'height', x: t.x, z: t.z, m: t.scale * (SPECIES_HEIGHT.get(t.id) ?? 20) * (t.brokenTop ? 0.8 : 1), id: t.id, name: expedition.logbook.nameOf(t.id) };
    }
    const g = scene.pickGround();
    return g && !g.onWater ? { kind: 'slope', x: g.point.x, z: g.point.z } : null;
  };
  bar.register({
    id: 'tape', ...hold('tape'),
    prompt: () => {
      const t = target();
      if (!t) return { label: 'Aim at a trunk, a treetop or the slope', valid: false };
      return { label: t.kind === 'girth' ? 'Put the tape round this trunk' : t.kind === 'height' ? 'Sight the top and work out the height' : 'Lay the clinometer on the slope', valid: true };
    },
    use: () => {
      const t = target();
      if (!t) return;
      scene.held.trigger();
      if (t.kind === 'girth') {
        const cm = Math.round(t.tree.dbhCm);
        hooks.toast(`${cm} cm through, at chest height.`, 'action');
        hooks.measure('girth', t.tree, cm, t.tree.id);
      } else if (t.kind === 'height') {
        hooks.toast(`${t.m < 5 ? t.m.toFixed(1) : Math.round(t.m)} m tall.`, 'action');
        hooks.measure('height', t, t.m, t.id);
      } else {
        const d = 2.5;
        const rise = Math.hypot(land.height(t.x + d, t.z) - land.height(t.x - d, t.z), land.height(t.x, t.z + d) - land.height(t.x, t.z - d)) / (2 * d);
        const degrees = (Math.atan(rise) * 180) / Math.PI;
        hooks.toast(`${Math.round(degrees)} degrees.${degrees > 30 ? ' You would want both hands.' : degrees < 4 ? ' As good as level.' : ''}`, 'action');
        hooks.measure('slope', t, degrees);
      }
    },
  });

  const mark = (): Observable | null => {
    const s = hooks.subject();
    return s && s.id in MARKS && near(s) < CARD_REACH ? s : null;
  };
  bar.register({
    id: 'tracks',
    select: () => {
      scene.held.set('tracks');
      ruler.select();
    },
    deselect: () => ruler.deselect(),
    // Prints and droppings say for themselves what can be done with them.
    prompt: () => (mark() ? { label: 'Lay the card beside it', valid: true } : null),
    use: () => {
      // A print or a sign on the ground gets a page of its own.
      if (ruler.use()) return;
      const s = mark();
      if (!s) return;
      scene.held.trigger();
      const m = MARKS[s.id];
      const cm = m.size(hash2(s.x, s.z));
      hooks.toast(m.say(cm), 'action');
      hooks.measure('ruler', s, cm, s.id);
    },
  });
}

/** A measurement as the expedition wants it, taken where the thing measured stands. */
export function measureAt(scene: SceneManager, act: Act, at: { x: number; z: number }, value?: number, id?: string): Measure {
  const { land } = scene.terrain;
  const p = scene.player.position;
  return {
    act, value, id, x: at.x, z: at.z, day: scene.day, season: scene.season, hour: scene.hour,
    habitat: land.habitatAt(at.x, at.z), elevationM: land.elevationM(at.x, at.z), distanceM: Math.hypot(at.x - p.x, at.z - p.z),
  };
}
