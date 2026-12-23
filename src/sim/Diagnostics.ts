import { FAUNA, FLORA, getFauna, getFlora, plantSuitability, type WatershedSim } from './WatershedSim';
import type { FaunaSpecies, Tile, WaterState } from './Types';

const LITMUS_STOPS: Array<[number, [number, number, number]]> = [
  [4.0, [215, 38, 61]],
  [5.0, [244, 96, 54]],
  [6.0, [246, 201, 69]],
  [7.0, [124, 195, 107]],
  [8.0, [46, 134, 171]],
  [8.5, [91, 60, 136]],
];

/** Universal-indicator style colour for a soil pH value. */
export function litmusColor(ph: number): string {
  const v = Math.min(8.5, Math.max(4.0, ph));
  for (let i = 0; i < LITMUS_STOPS.length - 1; i++) {
    const [p0, c0] = LITMUS_STOPS[i];
    const [p1, c1] = LITMUS_STOPS[i + 1];
    if (v <= p1) {
      const t = (v - p0) / (p1 - p0);
      const c = c0.map((ch, k) => Math.round(ch + (c1[k] - ch) * t));
      return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    }
  }
  const last = LITMUS_STOPS[LITMUS_STOPS.length - 1][1];
  return `rgb(${last[0]}, ${last[1]}, ${last[2]})`;
}

export function phLabel(ph: number): string {
  if (ph < 5.0) return 'Strongly acidic';
  if (ph < 6.0) return 'Acidic';
  if (ph < 6.8) return 'Slightly acidic';
  if (ph <= 7.3) return 'Neutral';
  if (ph < 8.0) return 'Slightly alkaline';
  return 'Alkaline';
}

export interface SoilCoreLayer {
  name: string;
  thicknessCm: number;
  color: string;
  note: string;
}

export interface SoilCoreReport {
  ph: number;
  phColor: string;
  phLabel: string;
  moisturePct: number;
  organicPct: number;
  nitrogenPct: number;
  sunlightPct: number;
  layers: SoilCoreLayer[];
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const c = a.map((ch, i) => Math.round(ch + (b[i] - ch) * Math.min(1, Math.max(0, t))));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export function soilCore(tile: Tile): SoilCoreReport {
  const s = tile.soil;
  const oThickness = Math.round(2 + s.organicMatter * 14);
  const layers: SoilCoreLayer[] = [
    {
      name: 'O — Litter & humus',
      thicknessCm: oThickness,
      color: mixRgb([122, 94, 60], [38, 26, 16], s.organicMatter),
      note: s.organicMatter > 0.4 ? 'Rich, crumbly humus' : s.organicMatter > 0.2 ? 'Thin leaf litter' : 'Nearly bare',
    },
    {
      name: 'A — Topsoil',
      thicknessCm: Math.round(10 + s.organicMatter * 10),
      color: mixRgb([150, 116, 78], [66, 48, 32], s.moisture * 0.7 + s.organicMatter * 0.3),
      note: s.moisture > 0.6 ? 'Damp and dark' : s.moisture > 0.35 ? 'Moist' : 'Dry, compacted',
    },
    {
      name: tile.terrain === 'stream' ? 'Hyporheic gravel' : 'B — Subsoil',
      thicknessCm: 18,
      color: tile.terrain === 'stream' ? 'rgb(120, 116, 104)' : mixRgb([176, 132, 84], [120, 92, 64], s.moisture),
      note: tile.terrain === 'stream' ? 'Sand & pebbles' : 'Iron-stained clay loam',
    },
    {
      name: 'C — Parent material',
      thicknessCm: 12,
      color: 'rgb(138, 128, 112)',
      note: 'Weathered glacial till',
    },
  ];
  return {
    ph: s.ph,
    phColor: litmusColor(s.ph),
    phLabel: phLabel(s.ph),
    moisturePct: Math.round(s.moisture * 100),
    organicPct: Math.round(s.organicMatter * 100),
    nitrogenPct: Math.round(s.nitrogen * 100),
    sunlightPct: Math.round(s.sunlight * 100),
    layers,
  };
}

export interface KickNetSpecimen {
  speciesId: string;
  name: string;
  count: number;
  tolerance: FaunaSpecies['tolerance'];
}

/** Macroinvertebrates collected by a kick-net sample on a stream tile. */
export function kickNetSample(tile: Tile): KickNetSpecimen[] {
  if (!tile.water) return [];
  const w = tile.water;
  const counts: Record<string, number> = {
    midge_larva: Math.round(5 + 10 * Math.max(0, 1 - w.summerDO / 7)),
    caddisfly_larva: Math.round(2 + 3 * Math.min(1, (w.summerDO - 5.5) / 3)),
    dragonfly_nymph: Math.round(2 + 2 * Math.min(1, (w.summerDO - 7.5) / 2)),
    stonefly_larva: Math.round(2 + Math.min(2, (w.summerDO - 9) * 2)),
  };
  return tile.fauna
    .map((id) => getFauna(id)!)
    .filter((sp) => sp.group === 'aquatic')
    .map((sp) => ({ speciesId: sp.id, name: sp.name, count: Math.max(1, counts[sp.id] ?? 1), tolerance: sp.tolerance }));
}

/** The condition of the water as its larvae would grade it: by its summers. */
export function waterQualityLabel(w: WaterState): string {
  if (w.summerDO >= 9 && w.turbidity <= 0.2) return 'Pristine';
  if (w.summerDO >= 7.5 && w.turbidity <= 0.3) return 'Good';
  if (w.summerDO >= 5.5) return 'Fair';
  return 'Poor';
}

export interface FieldGuideEntry {
  id: string;
  name: string;
  detail: string;
}

export interface FieldGuideReport {
  title: string;
  activeFlora: FieldGuideEntry[];
  activeFauna: FieldGuideEntry[];
  hints: string[];
}

const fmt = (v: number, d = 1) => v.toFixed(d);

export function fieldGuide(sim: WatershedSim, tile: Tile): FieldGuideReport {
  const activeFlora = tile.plants.map((p) => {
    const sp = getFlora(p.speciesId)!;
    const state = p.health < 0.35 ? 'struggling' : p.blooming ? 'blooming' : `growing (day ${p.ageDays})`;
    return { id: sp.id, name: sp.name, detail: `${state}, vigor ${Math.round(p.health * 100)}%` };
  });
  const activeFauna = tile.fauna.map((id) => {
    const sp = getFauna(id)!;
    return { id, name: sp.name, detail: `${sp.tolerance} · ${tile.streaks[id] ?? 0} day streak` };
  });
  const hints: string[] = [];

  if (tile.water) {
    const w = tile.water;
    const shade = sim.shadeCount(tile);
    if (w.summerC > 16) {
      hints.push(`In the heat of summer this water would reach ${fmt(w.summerC)} °C. Trees on adjacent banks shade it: each mature alder cools 2.5 °C, a hemlock more, and evergreens keep shading through winter (${fmt(shade)}/4 now).`);
    }
    if (tile.hasDam) {
      hints.push('A beaver dam ponds this reach: silt settles out downstream, but the still water warms and loses oxygen. Notch it with Remove Beaver Dam if trout need the flow.');
    }
    if (w.flow < 0.6 && !tile.hasRiffle) {
      hints.push(`Sluggish flow (${fmt(w.flow, 2)}). Build a riffle here or just upstream to tumble and aerate the water.`);
    }
    if (w.turbidity > 0.3) {
      hints.push(`Turbidity ${fmt(w.turbidity, 2)} — bare banks shed silt. Plant Blue Flag Iris on adjacent banks and compost bare soil to grow cover.`);
    }
    for (const sp of FAUNA) {
      if (tile.fauna.includes(sp.id) || sp.rule.type !== 'water' || sp.rule.maxDO !== undefined) continue;
      const r = sp.rule;
      const needs: string[] = [];
      if (r.minDO !== undefined && w.summerDO < r.minDO) needs.push(`DO ≥ ${r.minDO} in summer (would be ${fmt(w.summerDO)})`);
      if (r.maxTurbidity !== undefined && w.turbidity > r.maxTurbidity) needs.push(`turbidity ≤ ${r.maxTurbidity} (now ${fmt(w.turbidity, 2)})`);
      if (r.maxTempC !== undefined && w.summerC > r.maxTempC) needs.push(`temp ≤ ${r.maxTempC} °C in summer (would be ${fmt(w.summerC)})`);
      if (needs.length) hints.push(`${sp.name} needs ${needs.join(', ')}.`);
    }
    const nymphDays = tile.streaks['dragonfly_nymph'] ?? 0;
    if (nymphDays > 0 && !tile.fauna.includes('eastern_clubtail')) {
      hints.push(`Dragonfly Nymphs have thrived ${nymphDays}/5 days — adults emerge at 5.`);
    }
  } else {
    if (tile.invasive > 0) {
      hints.push(`Japanese Knotweed covers ${Math.round(tile.invasive * 100)}% of this tile — it smothers natives and its shallow roots let banks erode. Use Clear Knotweed.`);
    }
    for (const sp of FLORA) {
      if (sp.tree || !sp.terrains.includes(tile.terrain)) continue;
      const suit = plantSuitability(tile, sp);
      if (suit.overall >= 0.99) {
        hints.push(`✓ ${sp.name} would thrive here.`);
        continue;
      }
      let fix = '';
      if (suit.limitingFactor === 'ph') {
        fix = tile.soil.ph > sp.ph[1] ? 'soil too alkaline — add Pine Needles' : 'soil too acidic — add Crushed Limestone';
      } else if (suit.limitingFactor === 'moisture') {
        fix = tile.soil.moisture < sp.moisture[0] ? 'too dry — add Leaf Compost' : 'too wet';
      } else if (suit.limitingFactor === 'sunlight') {
        fix = tile.soil.sunlight > sp.sunlight[1] ? 'too sunny — plant Speckled Alder nearby for shade' : 'too shady';
      }
      hints.push(`${sp.name}: ${Math.round(suit.overall * 100)}% suitable (${fix}).`);
    }
    hints.push(siteReading(tile));
    const meanTurb = sim.meanStreamTurbidity();
    for (const p of tile.plants) {
      if (p.speciesId === 'common_milkweed' && !tile.fauna.includes('monarch_butterfly')) {
        hints.push(
          !p.blooming
            ? 'Milkweed must bloom before Monarchs arrive.'
            : `Monarchs need a watershed turbidity ≤ 0.4 (now ${fmt(meanTurb, 2)}).`,
        );
      }
      if (p.speciesId === 'swamp_violet' && !p.blooming) hints.push('Swamp Violets need damp shade to bloom and host Fritillaries.');
    }
  }

  const title = tile.water
    ? `Stream reach (${tile.x}, ${tile.z}) — ${waterQualityLabel(tile.water)}`
    : `${tile.terrain === 'bank' ? 'Riparian bank' : 'Meadow'} (${tile.x}, ${tile.z})`;
  return { title, activeFlora, activeFauna, hints };
}

export interface TreeFit {
  id: string;
  name: string;
  /** 0 – 1 */
  score: number;
  limitingFactor: 'ph' | 'moisture' | 'sunlight' | null;
}

/** Native trees ranked by how well this ground suits them. */
export function rankTrees(tile: Tile): TreeFit[] {
  return FLORA.filter((sp) => sp.tree && sp.terrains.includes(tile.terrain))
    .map((sp) => {
      const s = plantSuitability(tile, sp);
      // Overall is the limiting factor; the mean breaks ties between equally limited species.
      return { id: sp.id, name: sp.name, score: s.overall * 0.8 + ((s.ph + s.moisture + s.sunlight) / 3) * 0.2, limitingFactor: s.limitingFactor };
    })
    .sort((a, b) => b.score - a.score);
}

/** One-line forester's reading of the ground: what would naturally grow here. */
export function siteReading(tile: Tile): string {
  const s = tile.soil;
  const acidity = s.ph < 5 ? 'strongly acidic' : s.ph < 6 ? 'acidic' : s.ph < 7 ? 'near-neutral' : 'base-rich';
  const wet = s.moisture < 0.35 ? 'dry' : s.moisture < 0.55 ? 'mesic' : 'moist';
  const light = s.sunlight > 0.75 ? 'open' : s.sunlight > 0.45 ? 'part-shaded' : 'shaded';
  const best = rankTrees(tile)
    .filter((t) => t.score >= 0.7)
    .slice(0, 3)
    .map((t) => t.name);
  const site = `${light}, ${wet}, ${acidity} ground (pH ${s.ph.toFixed(1)})`;
  return best.length ? `Site reading: ${site} — suits ${best.join(', ')}.` : `Site reading: ${site} — no native tree would thrive here yet.`;
}
