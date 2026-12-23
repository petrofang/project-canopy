/**
 * What is in the planting kit, how it is laid out in the tray, and whether each thing suits a piece of ground. Every
 * judgement is the simulation's own (`plantSuitability` and the rules of planting), only put into words. Pure logic.
 */
import { AMENDMENTS, FLORA, MAX_PLANTS_PER_TILE, getFlora, plantSuitability } from '../../sim/WatershedSim';
import type { FloraSpecies, Tile } from '../../sim/Types';
import type { ToolOption } from '../Toolbar';

export interface TrayGroup {
  id: string;
  title: string;
  options: readonly ToolOption[];
}

const seeds = (list: readonly FloraSpecies[], group: string): ToolOption[] => list.map((f) => ({ id: `seed:${f.id}`, label: f.name, group }));
const FIRST = ['speckled_alder', 'blue_flag_iris', 'swamp_violet', 'common_milkweed', 'lowbush_blueberry'];
const low = FLORA.filter((f) => !f.tree).sort((a, b) => FIRST.indexOf(a.id) - FIRST.indexOf(b.id));

/** The first four groups make the upper row of the tray, ten things in all, one to a number key. */
export const TRAY: readonly TrayGroup[] = [
  { id: 'bank', title: 'For the banks and the meadow', options: seeds(low, 'bank') },
  { id: 'soil', title: 'To change the soil', options: AMENDMENTS.map((a) => ({ id: `amend:${a.id}`, label: a.name, group: 'soil' })) },
  { id: 'stream', title: 'The brook', options: [{ id: 'cobble:', label: 'River cobbles', group: 'stream' }] },
  { id: 'clear', title: 'To dig', options: [{ id: 'clear:', label: 'Spade', group: 'clear' }] },
  { id: 'forest', title: 'Forest trees, for the bank or the meadow', options: seeds(FLORA.filter((f) => f.tree), 'forest') },
];

/** Everything in the kit, in the order of the tray, which is the order `[` and `]` step through it. */
export const KIT_OPTIONS: readonly ToolOption[] = TRAY.flatMap((g) => g.options);

const damp = (m: number) => (m < 0.35 ? 'dry' : m < 0.55 ? 'middling' : m < 0.86 ? 'damp' : 'wet');
const ph = (v: number) => String(+v.toFixed(1));

/** Where a plant does well, in one line, from the ranges it is simulated by. */
function likes(sp: FloraSpecies): string {
  const where = sp.terrains.length > 1 ? 'Bank or meadow' : sp.terrains[0] === 'bank' ? 'The bank, close to the water' : 'Open meadow';
  const [from, to] = sp.moisture.map(damp);
  const [least, most] = sp.sunlight;
  const light = most < 0.75 ? 'in shade' : least >= 0.5 ? 'in full sun' : least >= 0.35 ? 'in sun or light shade' : 'in sun or shade';
  return `${where}. ${from === to ? `${from[0].toUpperCase()}${from.slice(1)}` : `${from[0].toUpperCase()}${from.slice(1)} to ${to}`} ground, ${light}, pH ${ph(sp.ph[0])} to ${ph(sp.ph[1])}.`;
}

/** What each thing is for. */
export function purpose(id: string): string {
  const [kind, which] = id.split(':');
  if (kind === 'seed') return likes(getFlora(which)!);
  if (kind === 'amend') return AMENDMENTS.find((a) => a.id === which)!.description;
  return kind === 'cobble' ? 'Stack them in the channel. Water that tumbles over stones takes up oxygen.' : 'Dig out knotweed by the roots, or notch a beaver dam to let the water through.';
}

/** What a plant does for the brook or the ground, by the figures it is simulated with. */
export function worth(id: string): string {
  const [kind, which] = id.split(':');
  const sp = kind === 'seed' ? getFlora(which)! : null;
  if (!sp?.tree) return sp?.description ?? '';
  return `Beside the brook, a grown one cools the water by up to ${sp.effects.streamCoolingC} °C, ${sp.tree.evergreen ? 'winter as well as summer' : 'while it is in leaf'}.`;
}

/** The ground the player was looking at when the tray came out. */
export interface Plot {
  tile: Tile;
  onWater: boolean;
  /** Away from the brook, where nothing may be planted. */
  wild: boolean;
}

export type Fit = 'good' | 'fair' | 'poor' | 'no';

/** Whether something in the kit suits a plot, and why not if it does not. Null when nothing was being looked at. */
export function fit(id: string, plot: Plot | null): { fit: Fit; says: string } | null {
  if (!plot) return null;
  const { tile, onWater, wild } = plot;
  if (wild) return { fit: 'no', says: 'This ground needs no mending. The kit is for the brook below the station.' };
  const no = (says: string) => ({ fit: 'no' as const, says });
  const yes = (says: string) => ({ fit: 'good' as const, says });
  const [kind, which] = id.split(':');
  const land = tile.terrain === 'bank' ? 'the bank' : 'meadow';
  if (kind === 'cobble') {
    if (!onWater) return no('You are looking at dry ground. These go in the water.');
    if (tile.hasRiffle) return no('There are cobbles here already.');
    return tile.hasDam ? no('A beaver dam holds the water back here.') : yes('They would do good right where you are looking.');
  }
  if (kind === 'clear') {
    if (onWater && tile.hasDam) return yes('There is a dam here that could be notched.');
    return !onWater && tile.invasive > 0 ? yes('There is knotweed to dig out here.') : no('Nothing here needs digging out.');
  }
  if (onWater) return no(kind === 'seed' ? 'You are looking at open water. It cannot root there.' : 'You are looking at water. This is for the soil.');
  if (kind === 'amend') return { fit: 'fair', says: `The soil you are looking at is pH ${tile.soil.ph.toFixed(1)}.` };
  const sp = getFlora(which)!;
  if (!sp.terrains.includes(tile.terrain)) return no(`Not here: you are looking at ${land}.`);
  if (tile.plants.some((p) => p.speciesId === sp.id)) return no('It is growing here already.');
  if (tile.plants.length >= MAX_PLANTS_PER_TILE) return no('There is no room left on this patch.');
  if (tile.invasive > 0.5) return no('The knotweed here would smother it. Dig that out first.');
  const s = plantSuitability(tile, sp);
  if (!s.limitingFactor) return yes('The ground you are looking at would suit it well.');
  const { soil } = tile;
  const why = s.limitingFactor === 'ph' ? (soil.ph > sp.ph[1] ? 'not acid enough' : 'too acid') : s.limitingFactor === 'moisture' ? (soil.moisture < sp.moisture[0] ? 'too dry' : 'too wet') : soil.sunlight > sp.sunlight[1] ? 'too sunny' : 'too shady';
  return s.overall >= 0.5 ? { fit: 'fair', says: `It would live here, though the ground is a little ${why}.` } : { fit: 'poor', says: `It would probably die here. The ground is ${why}.` };
}
