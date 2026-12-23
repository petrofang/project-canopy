import { describe, expect, it } from 'vitest';
import { CREW_ACTIONS_PER_DAY, WatershedSim, computeDissolvedOxygen } from '../src/sim/WatershedSim';
import { seasonOf } from '../src/sim/Seasons';
import { fieldGuide, kickNetSample, litmusColor, rankTrees } from '../src/sim/Diagnostics';
import type { Tile } from '../src/sim/Types';
import { createValley } from '../src/nature/StreamLine';
import { wildTile } from '../src/nature/WildTile';

/** Bank tiles touching the stream (8-neighbourhood). */
function riparianBanks(sim: WatershedSim): Tile[] {
  const out = new Set<Tile>();
  for (const s of sim.streamPath) for (const n of sim.neighbors(s)) if (n.terrain === 'bank') out.add(n);
  return [...out];
}

function sunnyMeadow(sim: WatershedSim): Tile {
  const t = sim.tiles.find((t) => t.terrain === 'meadow' && t.plants.length === 0 && t.soil.sunlight === 1);
  if (!t) throw new Error('no sunny meadow');
  return t;
}

function restoreStream(sim: WatershedSim): void {
  for (const bank of riparianBanks(sim)) {
    sim.plant(bank.x, bank.z, 'speckled_alder');
    sim.plant(bank.x, bank.z, 'blue_flag_iris');
  }
  sim.streamPath.forEach((t, i) => {
    if (i % 3 === 0) sim.placeRiffle(t.x, t.z);
  });
}

describe('watershed layout', () => {
  it('builds a connected 16x16 stream valley with banks and meadow', () => {
    const sim = new WatershedSim();
    expect(sim.tiles).toHaveLength(256);
    expect(sim.streamPath[0].z).toBe(0);
    expect(sim.streamPath.at(-1)!.z).toBe(15);
    for (let i = 1; i < sim.streamPath.length; i++) {
      const a = sim.streamPath[i - 1];
      const b = sim.streamPath[i];
      expect(Math.abs(a.x - b.x) + Math.abs(a.z - b.z)).toBe(1);
    }
    const terrains = new Set(sim.tiles.map((t) => t.terrain));
    expect(terrains).toEqual(new Set(['stream', 'bank', 'meadow']));
  });
});

describe('dissolved oxygen', () => {
  it('falls as water warms and rises with flow', () => {
    expect(computeDissolvedOxygen(12, 0.5, 0.1)).toBeGreaterThan(computeDissolvedOxygen(26, 0.5, 0.1));
    expect(computeDissolvedOxygen(18, 0.9, 0.1)).toBeGreaterThan(computeDissolvedOxygen(18, 0.2, 0.1));
    expect(computeDissolvedOxygen(18, 0.5, 0.0)).toBeGreaterThan(computeDissolvedOxygen(18, 0.5, 0.8));
  });
});

describe('degraded baseline', () => {
  it('starts warm, murky and dominated by midge larvae', () => {
    const sim = new WatershedSim();
    const h = sim.health();
    expect(h.meanTempC).toBeGreaterThan(21);
    expect(h.meanDO).toBeLessThan(7.0);
    expect(h.meanTurbidity).toBeGreaterThan(0.3);
    expect(h.faunaCounts['midge_larva']).toBeGreaterThan(0);
    expect(h.faunaCounts['dragonfly_nymph']).toBeUndefined();
    expect(h.faunaCounts['eastern_clubtail']).toBeUndefined();
  });

  it('stays degraded without intervention', () => {
    const sim = new WatershedSim();
    sim.advanceDay(10);
    expect(sim.faunaCounts()['dragonfly_nymph']).toBeUndefined();
  });
});

describe('interventions', () => {
  it('alder shade cools adjacent stream tiles', () => {
    const sim = new WatershedSim();
    const target = sim.streamPath[8];
    const before = target.water!.tempC;
    const bank = sim.neighbors(target).find((n) => n.terrain === 'bank')!;
    expect(sim.plant(bank.x, bank.z, 'speckled_alder').ok).toBe(true);
    expect(bank.soil.sunlight).toBeLessThan(1);
    sim.advanceDay(6);
    expect(target.water!.tempC).toBeLessThan(before - 1);
  });

  it('a riffle aerates the stream but alone cannot cool it enough for nymphs', () => {
    const sim = new WatershedSim();
    const t = sim.streamPath[6];
    const doBefore = t.water!.dissolvedOxygen;
    expect(sim.placeRiffle(t.x, t.z).ok).toBe(true);
    expect(sim.placeRiffle(t.x, t.z).ok).toBe(false);
    sim.advanceDay(3);
    expect(t.water!.flow).toBeGreaterThan(0.7);
    expect(t.water!.dissolvedOxygen).toBeGreaterThan(doBefore);
    expect(t.fauna).not.toContain('dragonfly_nymph');
  });

  it('rejects riffles off-stream and plants on the wrong terrain', () => {
    const sim = new WatershedSim();
    const meadow = sunnyMeadow(sim);
    expect(sim.placeRiffle(meadow.x, meadow.z).ok).toBe(false);
    expect(sim.plant(meadow.x, meadow.z, 'speckled_alder').ok).toBe(false);
    const stream = sim.streamPath[0];
    expect(sim.plant(stream.x, stream.z, 'common_milkweed').ok).toBe(false);
  });

  it('soil amendments shift pH, organic matter and moisture', () => {
    const sim = new WatershedSim();
    const t = sunnyMeadow(sim);
    const { ph, organicMatter, moisture } = t.soil;
    sim.amendSoil(t.x, t.z, 'pine_needles');
    expect(t.soil.ph).toBeCloseTo(ph - 0.5);
    expect(t.soil.organicMatter).toBeCloseTo(organicMatter + 0.15);
    sim.amendSoil(t.x, t.z, 'crushed_limestone');
    expect(t.soil.ph).toBeCloseTo(ph + 0.1);
    sim.amendSoil(t.x, t.z, 'leaf_compost');
    expect(t.soil.moisture).toBeCloseTo(moisture + 0.1);
    for (let i = 0; i < 20; i++) sim.amendSoil(t.x, t.z, 'pine_needles');
    expect(t.soil.ph).toBe(4.0);
  });

  it('lowbush blueberry withers on neutral soil but thrives once acidified', () => {
    const sim = new WatershedSim();
    const [neutral, acid] = sim.tiles.filter((t) => t.terrain === 'meadow' && t.soil.ph > 6);
    sim.plant(neutral.x, neutral.z, 'lowbush_blueberry');
    while (acid.soil.ph > 5.2) sim.amendSoil(acid.x, acid.z, 'pine_needles');
    sim.plant(acid.x, acid.z, 'lowbush_blueberry');
    sim.advanceDay(10);
    expect(neutral.plants).toHaveLength(0);
    expect(sim.log.some((e) => e.kind === 'warning' && e.message.includes('Lowbush Blueberry withered'))).toBe(true);
    expect(acid.plants[0]?.blooming).toBe(true);
  });
});

describe('emergent restoration chain', () => {
  it('alder shade + riffles → cool, oxygenated water → nymphs → adult dragonflies; milkweed → monarchs', () => {
    const sim = new WatershedSim();
    restoreStream(sim);

    sim.advanceDay(5);
    const h1 = sim.health();
    expect(h1.meanTempC).toBeLessThan(18);
    const nymphTiles = sim.streamPath.filter((t) => t.fauna.includes('dragonfly_nymph'));
    expect(nymphTiles.length).toBeGreaterThan(0);
    for (const t of nymphTiles) {
      expect(t.water!.dissolvedOxygen).toBeGreaterThanOrEqual(7.5);
      expect(t.water!.turbidity).toBeLessThanOrEqual(0.3);
    }
    expect(sim.log.some((e) => e.kind === 'spawn' && e.message.includes('Dragonfly Nymphs detected'))).toBe(true);

    sim.advanceDay(6);
    const counts = sim.faunaCounts();
    expect(counts['eastern_clubtail']).toBeGreaterThan(0);
    expect(counts['brook_trout']).toBeGreaterThan(0);
    expect(counts['midge_larva']).toBeUndefined();
    for (const t of sim.tiles.filter((t) => t.fauna.includes('eastern_clubtail'))) {
      expect(t.streaks['dragonfly_nymph']).toBeGreaterThanOrEqual(5);
    }
    expect(sim.log.some((e) => e.message.includes('Eastern Clubtail Dragonflies emerged'))).toBe(true);

    const meadow = sunnyMeadow(sim);
    expect(sim.plant(meadow.x, meadow.z, 'common_milkweed').ok).toBe(true);
    sim.advanceDay(4);
    expect(meadow.plants[0].blooming).toBe(true);
    expect(meadow.fauna).toContain('monarch_butterfly');
    expect(sim.log.some((e) => e.message.includes('Monarch Butterflies emerged'))).toBe(true);

    expect(sim.health().score).toBeGreaterThan(h1.score - 1);
    expect(sim.health().grade).toMatch(/[AB]/);
  });

  it('stonefly larvae appear only in the coldest, most aerated reaches', () => {
    const sim = new WatershedSim();
    restoreStream(sim);
    sim.streamPath.forEach((t) => sim.placeRiffle(t.x, t.z));
    sim.advanceDay(10);
    const stoneflies = sim.streamPath.filter((t) => t.fauna.includes('stonefly_larva'));
    expect(stoneflies.length).toBeGreaterThan(0);
    for (const t of stoneflies) {
      expect(t.water!.dissolvedOxygen).toBeGreaterThanOrEqual(9.0);
      expect(t.water!.tempC).toBeLessThanOrEqual(16);
    }
  });

  it('swamp violets under alder shade host fritillaries', () => {
    const sim = new WatershedSim();
    restoreStream(sim);
    const shaded = sim.tiles.find((t) => t.terrain === 'bank' && t.plants.length < 3 && t.soil.sunlight < 0.6)!;
    expect(sim.plant(shaded.x, shaded.z, 'swamp_violet').ok).toBe(true);
    sim.advanceDay(5);
    expect(shaded.fauna).toContain('great_spangled_fritillary');
  });
});

describe('diagnostics', () => {
  it('maps pH to litmus colours from red (acid) to blue (alkaline)', () => {
    const red = litmusColor(4.0).match(/\d+/g)!.map(Number);
    const blue = litmusColor(8.0).match(/\d+/g)!.map(Number);
    expect(red[0]).toBeGreaterThan(red[2]);
    expect(blue[2]).toBeGreaterThan(blue[0]);
  });

  it('kick-net samples reflect live water quality', () => {
    const sim = new WatershedSim();
    const degraded = kickNetSample(sim.streamPath[8]).map((s) => s.speciesId);
    expect(degraded).toContain('midge_larva');
    restoreStream(sim);
    sim.advanceDay(10);
    const restored = sim.streamPath.flatMap((t) => kickNetSample(t).map((s) => s.speciesId));
    expect(restored).toContain('dragonfly_nymph');
    expect(fieldGuide(sim, sim.streamPath[0]).hints).toBeInstanceOf(Array);
  });
});

describe('seasons', () => {
  it('cycles spring → summer → autumn → winter every 15 days', () => {
    expect([0, 15, 30, 45, 60].map(seasonOf)).toEqual(['spring', 'summer', 'autumn', 'winter', 'spring']);
  });

  it('halts blooming and adult insects in winter while aquatic larvae persist', () => {
    const sim = new WatershedSim({ mode: 'sandbox' });
    restoreStream(sim);
    const meadow = sunnyMeadow(sim);
    sim.plant(meadow.x, meadow.z, 'common_milkweed');
    sim.advanceDay(20);
    expect(meadow.fauna).toContain('monarch_butterfly');
    sim.advanceDay(46 - sim.day);
    expect(sim.seasonInfo().season).toBe('winter');
    expect(meadow.plants[0].blooming).toBe(false);
    const counts = sim.faunaCounts();
    expect(counts['monarch_butterfly']).toBeUndefined();
    expect(counts['eastern_clubtail']).toBeUndefined();
    expect(counts['dragonfly_nymph']).toBeGreaterThan(0);
  });

  it('young alders cast less shade than mature ones when maturity is enabled', () => {
    const sim = new WatershedSim({ mode: 'sandbox' });
    const target = sim.streamPath[8];
    const bank = sim.neighbors(target).find((n) => n.terrain === 'bank')!;
    sim.plant(bank.x, bank.z, 'speckled_alder');
    const young = sim.shadeCount(target);
    sim.advanceDay(12);
    expect(young).toBeLessThan(0.5);
    expect(sim.shadeCount(target)).toBeCloseTo(1);
  });
});

describe('water through the year', () => {
  const { land } = createValley();
  const falls = land.place('falls');
  const year = (sim: WatershedSim) => Array.from({ length: 60 }, () => {
    const day = { open: sim.streamPath[8].water!.tempC, shaded: wildTile(land, sim, falls.x, falls.z, true).water!.tempC, midges: sim.faunaCounts().midge_larva ?? 0 };
    sim.advanceDay(1);
    return day;
  });
  const days = year(new WatershedSim({ mode: 'naturalist' }));

  it('is cold in April, in the twenties only in summer, and near freezing in winter', () => {
    // Day 0 is 20 March and a game day is about six real ones, so April is days 2 to 7.
    for (const d of days.slice(2, 8)) expect(d.open).toBeGreaterThan(5);
    for (const d of days.slice(0, 8)) expect(d.open).toBeLessThan(12);
    expect(days.flatMap((d, i) => (d.open > 20.5 ? [i] : [])).every((i) => i > 13 && i < 30)).toBe(true);
    expect(Math.max(...days.map((d) => d.open))).toBeGreaterThan(24);
    expect(Math.max(...days.slice(48, 56).map((d) => d.open))).toBeLessThan(3);
    for (let i = 1; i < days.length; i++) expect(Math.abs(days[i].open - days[i - 1].open)).toBeLessThan(2);
  });

  it('is always cooler in the shade while the sun has any strength, by enough to read on a thermometer', () => {
    for (const d of days.slice(0, 36)) expect(d.open - d.shaded).toBeGreaterThan(2);
    expect(Math.max(...days.map((d) => d.shaded))).toBeLessThan(15);
  });

  it('keeps the same larvae in April as in August, because they have to live through both', () => {
    expect(new Set(days.map((d) => d.midges)).size).toBe(1);
    expect(days[0].midges).toBeGreaterThan(20);
  });

  it('reads a save from before the water had seasons', () => {
    const sim = new WatershedSim({ mode: 'expedition' });
    const old = JSON.parse(sim.serialize());
    for (const t of old.tiles) if (t.water) t.water = { flow: 0.3, turbidity: 0.2, tempC: 15, dissolvedOxygen: 9.4 };
    sim.load(JSON.stringify(old));
    expect(sim.streamPath[3].water).toMatchObject({ summerC: 15, summerDO: 9.4 });
    expect(sim.health().score).toBeGreaterThan(40);
  });
});

describe('disturbances', () => {
  it('storms flush silt off bare banks', () => {
    const calm = new WatershedSim({ mode: 'lab' });
    const stormy = new WatershedSim({ mode: 'lab' });
    stormy.weather.stormDays = 2;
    calm.advanceDay(1);
    stormy.advanceDay(1);
    expect(stormy.meanStreamTurbidity()).toBeGreaterThan(calm.meanStreamTurbidity() + 0.1);
  });

  it('knotweed grows, spreads, smothers natives and can be removed', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const t = sunnyMeadow(sim);
    sim.plant(t.x, t.z, 'common_milkweed');
    t.invasive = 0.6;
    const before = sim.coverOf(t);
    for (let i = 0; i < 12; i++) sim.advanceDay(1);
    expect(t.invasive).toBeGreaterThan(0.9);
    expect(sim.tiles.filter((x) => x.invasive > 0).length).toBeGreaterThan(1);
    expect(t.plants).toHaveLength(0);
    expect(sim.coverOf(t)).toBeLessThan(before);
    expect(sim.plant(t.x, t.z, 'common_milkweed').ok).toBe(false);
    expect(sim.removeInvasive(t.x, t.z).ok).toBe(true);
    expect(t.invasive).toBe(0);
  });

  it('a beaver dam slows and warms the pond but clears water downstream', () => {
    const base = new WatershedSim({ mode: 'lab' });
    const dammed = new WatershedSim({ mode: 'lab' });
    const i = 12;
    dammed.streamPath[i].hasDam = true;
    base.advanceDay(4);
    dammed.advanceDay(4);
    expect(dammed.streamPath[i].water!.flow).toBeLessThan(base.streamPath[i].water!.flow * 0.6);
    expect(dammed.streamPath[i].water!.tempC).toBeGreaterThan(base.streamPath[i].water!.tempC);
    expect(dammed.streamPath[i + 1].water!.turbidity).toBeLessThan(base.streamPath[i + 1].water!.turbidity);
    expect(dammed.placeRiffle(dammed.streamPath[i].x, dammed.streamPath[i].z).ok).toBe(false);
    const s = dammed.streamPath[i];
    expect(dammed.removeDam(s.x, s.z).ok).toBe(true);
    expect(s.hasDam).toBe(false);
  });
});

describe('campaign rules', () => {
  it('limits the field crew to a fixed number of actions per day', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const riffles = sim.streamPath.slice(0, CREW_ACTIONS_PER_DAY + 1);
    const results = riffles.map((t) => sim.placeRiffle(t.x, t.z).ok);
    expect(results.filter(Boolean)).toHaveLength(CREW_ACTIONS_PER_DAY);
    expect(results.at(-1)).toBe(false);
    sim.advanceDay(1);
    expect(sim.actionsLeft).toBe(CREW_ACTIONS_PER_DAY);
  });

  it('fails missed objectives and loses after sustained ecological collapse', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    while (sim.status === 'playing' && sim.day < 130) sim.advanceDay(1);
    expect(sim.status).toBe('lost');
    expect(sim.objectives.find((o) => o.id === 'cool_channel')!.status).toBe('failed');
    expect(sim.stars).toBe(0);
    const day = sim.day;
    sim.advanceDay(1);
    expect(sim.day).toBe(day);
    expect(sim.placeRiffle(sim.streamPath[0].x, sim.streamPath[0].z).ok).toBe(false);
  });

  it('a steady restoration effort completes objectives and wins', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const banks = riparianBanks(sim);
    const meadows = sim.tiles.filter((t) => t.terrain === 'meadow').slice(0, 6);
    while (sim.status === 'playing' && sim.day < 120) {
      const todo: Array<() => boolean> = [];
      for (const t of sim.tiles) {
        if (t.hasDam) todo.push(() => sim.removeDam(t.x, t.z).ok);
        if (t.invasive > 0) todo.push(() => sim.removeInvasive(t.x, t.z).ok);
      }
      for (const b of banks) todo.push(() => sim.plant(b.x, b.z, 'speckled_alder').ok);
      sim.streamPath.forEach((t, i) => i % 3 === 0 && todo.push(() => sim.placeRiffle(t.x, t.z).ok));
      for (const m of meadows) todo.push(() => sim.plant(m.x, m.z, 'common_milkweed').ok);
      for (const b of banks) todo.push(() => sim.plant(b.x, b.z, 'blue_flag_iris').ok);
      for (const act of todo) if (sim.actionsLeft > 0) act();
      sim.advanceDay(1);
    }
    expect(sim.status).toBe('won');
    expect(sim.objectives.find((o) => o.id === 'nymphs')!.status).toBe('complete');
    expect(sim.stars).toBeGreaterThanOrEqual(5);
    expect(sim.log.some((e) => e.kind === 'goal' && e.message.includes('Pristine Headwaters'))).toBe(true);
  });
});

describe('campaign economy', () => {
  it('expedition mode keeps seasons, disturbances and objectives but drops crew and budget limits', () => {
    const sim = new WatershedSim({ mode: 'expedition' });
    expect(sim.objectives).toHaveLength(7);
    expect(sim.costOf('plant:speckled_alder')).toBe(0);
    const banks = riparianBanks(sim).slice(0, CREW_ACTIONS_PER_DAY + 4);
    expect(banks.every((b) => sim.plant(b.x, b.z, 'speckled_alder').ok)).toBe(true);
    sim.advanceDay(46);
    expect(sim.seasonInfo().season).toBe('winter');
  });

  it('charges data-driven costs and blocks purchases the budget cannot cover', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const start = sim.funds;
    const bank = riparianBanks(sim)[0];
    expect(sim.plant(bank.x, bank.z, 'speckled_alder').ok).toBe(true);
    expect(sim.funds).toBe(start - sim.costOf('plant:speckled_alder'));
    const meadow = sunnyMeadow(sim);
    sim.amendSoil(meadow.x, meadow.z, 'crushed_limestone');
    expect(sim.funds).toBe(start - sim.costOf('plant:speckled_alder') - sim.costOf('amend:crushed_limestone'));
    sim.funds = 1;
    const t = sim.streamPath[3];
    const r = sim.placeRiffle(t.x, t.z);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Not enough funds/);
    expect(t.hasRiffle).toBe(false);
  });

  it('pays a daily grant, species stipends and a one-time first-sighting bonus', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const before = sim.funds;
    const income = sim.dailyIncome();
    sim.advanceDay(1);
    expect(sim.funds).toBeGreaterThanOrEqual(before + income - 1e-9);
    const tile = sim.streamPath[5];
    tile.fauna = [...tile.fauna, 'stonefly_larva'];
    expect(sim.dailyIncome()).toBeGreaterThan(income);
  });

  it('undo refunds a purchase; sandbox and lab are free', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const start = sim.funds;
    const t = sim.streamPath[2];
    sim.placeRiffle(t.x, t.z);
    sim.undo();
    expect(sim.funds).toBe(start);
    const sandbox = new WatershedSim({ mode: 'sandbox' });
    expect(sandbox.costOf('riffle')).toBe(0);
    sandbox.funds = 0;
    expect(sandbox.placeRiffle(t.x, t.z).ok).toBe(true);
  });
});

describe('persistence & undo', () => {
  it('undo reverts actions and days, including the crew budget', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const t = sim.streamPath[4];
    sim.placeRiffle(t.x, t.z);
    expect(sim.actionsLeft).toBe(CREW_ACTIONS_PER_DAY - 1);
    sim.advanceDay(5);
    expect(sim.undo()).toBe(true);
    expect(sim.day).toBe(0);
    expect(t.hasRiffle).toBe(true);
    expect(sim.undo()).toBe(true);
    expect(t.hasRiffle).toBe(false);
    expect(sim.actionsLeft).toBe(CREW_ACTIONS_PER_DAY);
    expect(sim.undo()).toBe(false);
  });

  it('save → load round-trips state and replays identical randomness', () => {
    const a = new WatershedSim({ mode: 'campaign' });
    restoreStreamWithin(a);
    a.advanceDay(7);
    const save = a.serialize();
    const b = new WatershedSim();
    b.load(save);
    expect(b.mode).toBe('campaign');
    expect(b.day).toBe(7);
    a.advanceDay(20);
    b.advanceDay(20);
    expect(b.serialize()).toBe(a.serialize());
  });

  it('reset starts a fresh game in place', () => {
    const sim = new WatershedSim({ mode: 'campaign' });
    const tiles = sim.tiles[0];
    sim.advanceDay(3);
    sim.reset('sandbox');
    expect(sim.day).toBe(0);
    expect(sim.mode).toBe('sandbox');
    expect(sim.objectives).toHaveLength(0);
    expect(sim.tiles[0]).toBe(tiles);
    expect(sim.canUndo).toBe(false);
  });
});

function restoreStreamWithin(sim: WatershedSim): void {
  for (const b of riparianBanks(sim).slice(0, CREW_ACTIONS_PER_DAY)) sim.plant(b.x, b.z, 'speckled_alder');
}


describe('native trees', () => {
  const streamside = (sim: WatershedSim) => sim.neighbors(sim.streamPath[8]).find((n) => n.terrain === 'bank')!;
  const grown = (speciesId: string) => ({ speciesId, ageDays: 200, health: 1, blooming: false });

  it('evergreen shade keeps cooling the stream in winter while oak shade drops with its leaves', () => {
    const sim = new WatershedSim({ mode: 'sandbox' });
    const bank = streamside(sim);
    const reach = sim.streamPath[8];
    const shadeIn = (id: string, day: number) => {
      bank.plants = [grown(id)];
      sim.day = day;
      return sim.shadeCount(reach);
    };
    expect(seasonOf(20)).toBe('summer');
    expect(seasonOf(50)).toBe('winter');
    expect(shadeIn('eastern_hemlock', 50)).toBeCloseTo(shadeIn('eastern_hemlock', 20));
    expect(shadeIn('northern_red_oak', 50)).toBeLessThan(shadeIn('northern_red_oak', 20) * 0.5);
    // Hemlock is the densest streamside shade of all.
    expect(shadeIn('eastern_hemlock', 20)).toBeGreaterThan(shadeIn('speckled_alder', 20));
  });

  it('litter drifts soil pH: hemlock acidifies, sugar maple sweetens', () => {
    const drift = (id: string, startPh: number) => {
      const sim = new WatershedSim();
      const tile = streamside(sim);
      tile.soil.ph = startPh;
      tile.soil.moisture = 0.65;
      expect(sim.plant(tile.x, tile.z, id).ok).toBe(true);
      sim.advanceDay(40);
      expect(tile.plants.some((p) => p.speciesId === id)).toBe(true);
      return tile.soil.ph - startPh;
    };
    expect(drift('eastern_hemlock', 5.8)).toBeLessThan(-0.3);
    expect(drift('sugar_maple', 5.8)).toBeGreaterThan(0.2);
  });

  it('young trees mature over their species growth time, birch fastest', () => {
    const sim = new WatershedSim({ mode: 'sandbox' });
    const at = (id: string) => sim.maturity({ speciesId: id, ageDays: 20, health: 1, blooming: false });
    expect(at('paper_birch')).toBeGreaterThan(at('white_oak'));
    expect(at('white_oak')).toBeLessThan(1);
  });

  it('reads the site and ranks the trees it suits', () => {
    const sim = new WatershedSim();
    const tile = streamside(sim);
    Object.assign(tile.soil, { ph: 4.8, moisture: 0.75, sunlight: 0.3 });
    const ranked = rankTrees(tile);
    expect(ranked).toHaveLength(10);
    expect(ranked.slice(0, 3).map((t) => t.id)).toContain('eastern_hemlock');
    expect(ranked.slice(-3).map((t) => t.id)).toContain('paper_birch');
    expect(fieldGuide(sim, tile).hints.some((h) => h.startsWith('Site reading:') && h.includes('Eastern Hemlock'))).toBe(true);
  });
});
