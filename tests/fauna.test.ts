import { describe, expect, it } from 'vitest';
import type { FaunaRecord, HabitatId, WorldQuery } from '../src/nature/types';
import { createAnimal } from '../src/world/fauna/AnimalModels';
import { abundance, FaunaBrain, flightDistance, type FaunaContext, type Individual } from '../src/world/fauna/FaunaBrain';
import { FaunaDirector } from '../src/world/fauna/FaunaDirector';
import { traitsOf } from '../src/world/fauna/FaunaTraits';

const record = (id: string, group: FaunaRecord['group'], lengthCm: number, o: Partial<FaunaRecord> = {}): FaunaRecord => ({
  id,
  name: id,
  latin: id,
  group,
  lengthCm,
  colors: { main: '#776655', second: '#ddccbb', accent: '#332211' },
  habitats: ['hardwood', 'meadow'],
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  active: ['dawn', 'day', 'dusk'],
  diet: '',
  role: '',
  behavior: '',
  idTips: '',
  sign: null,
  call: null,
  indicates: '',
  fact: '',
  rarity: 1,
  verified: true,
  sources: [],
  ...o,
});

const song = { text: 'fee-bee', pattern: 'whistle', lowHz: 3000, highHz: 4000, notes: 2, noteMs: 300, gapMs: 100 } as const;

const RECORDS: FaunaRecord[] = [
  record('hermit_thrush', 'bird', 17, { seasons: ['spring', 'summer', 'autumn'], habitats: ['hardwood'], call: song }),
  record('black_capped_chickadee', 'bird', 13, { call: song }),
  record('american_pipit', 'bird', 16, { habitats: ['alpine'], active: ['day'] }),
  record('great_blue_heron', 'bird', 115, { habitats: ['stream', 'beaver_pond', 'meadow'], seasons: ['spring', 'summer', 'autumn'] }),
  record('wood_duck', 'bird', 50, { habitats: ['stream', 'beaver_pond'], seasons: ['spring', 'summer', 'autumn'] }),
  record('white_tailed_deer', 'mammal', 170, { active: ['dawn', 'dusk', 'night'] }),
  record('wild_turkey', 'bird', 110),
  record('red_squirrel', 'mammal', 19, { habitats: ['hardwood'], active: ['dawn', 'day'] }),
  record('american_beaver', 'mammal', 80, { habitats: ['stream', 'beaver_pond'], active: ['dusk', 'night', 'dawn'] }),
  record('green_frog', 'amphibian', 8, { habitats: ['stream', 'meadow'], seasons: ['spring', 'summer', 'autumn'], active: ['day', 'dusk', 'night'], call: song }),
  record('blacknose_dace', 'fish', 7, { habitats: ['stream'], active: ['day', 'dawn', 'dusk'] }),
  record('mourning_cloak', 'insect', 3, { seasons: ['spring', 'summer', 'autumn'], active: ['day'] }),
  record('eastern_firefly', 'insect', 1.3, { habitats: ['meadow'], seasons: ['summer'], active: ['dusk', 'night'] }),
  record('spotted_salamander', 'amphibian', 18, { habitats: ['hardwood'], seasons: ['spring', 'summer', 'autumn'], active: ['night'] }),
];

/** Gentle hills with a 9 m wide brook along x = 0, woods to the west and meadow to the east. */
const world: WorldQuery = {
  heightAt: (x, z) => (Math.abs(x) < 4.5 ? -0.7 * (1 - (x / 4.5) ** 2) : 0.4 + Math.sin(x * 0.05) * 0.6 + Math.cos(z * 0.04) * 0.5 + 0.6),
  waterAt: (x) => (Math.abs(x) < 4.5 ? 0 : null),
  habitatAt: (x): HabitatId => (Math.abs(x) < 5 ? 'stream' : x < 0 ? 'hardwood' : 'meadow'),
  treesNear: (x, z, radius) => {
    const out = [];
    for (let tx = Math.ceil((x - radius) / 8) * 8; tx <= x + radius; tx += 8) {
      for (let tz = Math.ceil((z - radius) / 8) * 8; tz <= z + radius; tz += 8) {
        if (tx > -8 || Math.hypot(tx - x, tz - z) > radius) continue;
        out.push({ x: tx, y: world.heightAt(tx, tz), z: tz, height: 16, id: 'sugar_maple' });
      }
    }
    return out;
  },
};

const context = (o: Partial<FaunaContext> = {}): FaunaContext => ({ x: 14, y: 2.5, z: 0, forwardX: 0, forwardZ: -1, speed: 0, crouching: false, season: 'summer', dayPart: 'day', storm: 0, health: 1, ...o });

const run = (brain: FaunaBrain, seconds: number, ctx: FaunaContext, each?: () => void) => {
  for (let t = 0; t < seconds; t += 0.05) {
    brain.update(0.05, ctx);
    each?.();
  }
};

/** One animal and nothing else, already settled. */
const lone = (id: string, x: number, z: number, seed = 5): [FaunaBrain, Individual] => {
  const brain = new FaunaBrain(RECORDS, world, seed);
  // Far from the player, so nothing arrives and nothing reacts while it settles.
  const a = brain.spawn(id, x, z)!;
  Object.assign(brain, { populate: () => {} });
  return [brain, a];
};

describe('abundance', () => {
  const [thrush, , pipit, heron, , deer] = RECORDS;
  const now = { season: 'summer', dayPart: 'day', storm: 0, health: 1 } as const;

  it('keeps animals to their habitats and seasons', () => {
    expect(abundance(thrush, 'hardwood', now)).toBeGreaterThan(0);
    expect(abundance(thrush, 'meadow', now)).toBe(0);
    expect(abundance(thrush, 'hardwood', { ...now, season: 'winter' })).toBe(0);
    expect(abundance(pipit, 'alpine', now)).toBeGreaterThan(0);
    expect(abundance(pipit, 'hardwood', now)).toBe(0);
  });

  it('favours the right hour, fair weather, common species and a healthy brook', () => {
    expect(abundance(deer, 'meadow', { ...now, dayPart: 'dusk' })).toBeGreaterThan(5 * abundance(deer, 'meadow', now));
    expect(abundance(thrush, 'hardwood', { ...now, storm: true })).toBeLessThan(abundance(thrush, 'hardwood', now));
    expect(abundance({ ...thrush, rarity: 5 }, 'hardwood', now)).toBeLessThan(0.2 * abundance(thrush, 'hardwood', now));
    expect(abundance(heron, 'stream', { ...now, health: 0.2 })).toBeLessThan(0.5 * abundance(heron, 'stream', now));
    expect(abundance(RECORDS[10], 'stream', { ...now, health: 0 })).toBe(0);
  });
});

describe('FaunaBrain population', () => {
  it('fills the surroundings with varied, suitable animals, never popping up in view', () => {
    const brain = new FaunaBrain(RECORDS, world, 7);
    const ctx = context();
    const seen = new Set<number>();
    run(brain, 60, ctx, () => {
      for (const a of brain.animals) {
        if (seen.has(a.key)) continue;
        seen.add(a.key);
        const d = Math.hypot(a.homeX - ctx.x, a.homeZ - ctx.z);
        const ahead = ((a.homeX - ctx.x) * ctx.forwardX + (a.homeZ - ctx.z) * ctx.forwardZ) / d;
        if (a.age < 0.06) expect(d > 44 || ahead < 0.35).toBe(true);
      }
    });
    expect(brain.animals.length).toBeGreaterThanOrEqual(12);
    expect(brain.animals.length).toBeLessThanOrEqual(22);
    expect(new Set(brain.animals.map((a) => a.record.id)).size).toBeGreaterThanOrEqual(6);
    for (const a of brain.animals) expect(a.record.id).not.toBe('american_pipit');
  });

  it('changes the cast between a summer night and a winter day', () => {
    const cast = (o: Partial<FaunaContext>) => {
      const ids = new Set<string>();
      for (const seed of [1, 2, 3]) {
        const brain = new FaunaBrain(RECORDS, world, seed);
        run(brain, 20, context(o), () => brain.animals.forEach((a) => ids.add(a.record.id)));
      }
      return ids;
    };
    const night = cast({ dayPart: 'night' });
    expect(night.has('eastern_firefly')).toBe(true);
    const winter = cast({ season: 'winter' });
    expect(winter.has('black_capped_chickadee')).toBe(true);
    for (const id of ['hermit_thrush', 'great_blue_heron', 'eastern_firefly', 'green_frog', 'mourning_cloak']) expect(winter.has(id)).toBe(false);
  });

  it('replays exactly from the same seed', () => {
    const trace = (seed: number) => {
      const brain = new FaunaBrain(RECORDS, world, seed);
      const calls: string[] = [];
      brain.onCall = (r, p) => calls.push(`${r.id}@${p.x.toFixed(3)}`);
      for (let i = 0; i < 1200; i++) brain.update(0.05, context({ x: 14 + i * 0.05, speed: 1 }));
      return JSON.stringify([brain.animals.map((a) => [a.record.id, a.x, a.y, a.z, a.state]), calls]);
    };
    expect(trace(11)).toBe(trace(11));
    expect(trace(11)).not.toBe(trace(12));
  });

  it('leaves animals behind once the player is far away', () => {
    const brain = new FaunaBrain(RECORDS, world, 3);
    run(brain, 5, context());
    const old = new Set(brain.animals.map((a) => a.key));
    run(brain, 5, context({ x: 400 }));
    for (const a of brain.animals) expect(old.has(a.key)).toBe(false);
  });
});

describe('water line', () => {
  it.each(['white_tailed_deer', 'red_squirrel', 'wild_turkey', 'spotted_salamander'])('%s stays dry, even when chased', (id) => {
    const [brain, a] = lone(id, -7, 0);
    // Chase it towards the brook from the woods.
    for (let i = 0; i < 1600; i++) {
      brain.update(0.05, context({ x: a.x - 6, z: a.z + 1, speed: 5, dayPart: id === 'red_squirrel' || id === 'wild_turkey' ? 'day' : 'night' }));
      if (a.task.kind !== 'fly') expect(world.waterAt(a.x, a.z)).toBeNull();
    }
  });

  it.each(['blacknose_dace', 'wood_duck'])('%s stays in the water', (id) => {
    const [brain, a] = lone(id, 0, 0);
    for (let i = 0; i < 2400; i++) {
      brain.update(0.05, context({ x: i % 600 < 200 ? a.x + 2 : 60, z: a.z, speed: 3 }));
      if (a.task.kind !== 'fly') expect(world.waterAt(a.x, a.z)).not.toBeNull();
      if (id === 'blacknose_dace') {
        expect(a.y).toBeLessThan(0);
        expect(a.y).toBeGreaterThanOrEqual(world.heightAt(a.x, a.z));
      }
    }
  });

  it('lets a heron wade the shallows but never the deep', () => {
    const [brain, a] = lone('great_blue_heron', 6, 0);
    let wet = 0;
    for (let i = 0; i < 8000; i++) {
      brain.update(0.05, context({ x: 80 }));
      if (a.task.kind === 'fly') continue;
      const depth = Math.max(0, -world.heightAt(a.x, a.z));
      if (world.waterAt(a.x, a.z) === null) continue;
      wet++;
      expect(depth).toBeLessThanOrEqual(traitsOf(a.record).wade + 1e-6);
    }
    expect(wet).toBeGreaterThan(0);
  });
});

describe('resting', () => {
  it('a butterfly settles on something solid at night', () => {
    const [brain, a] = lone('mourning_cloak', -24, 0);
    run(brain, 30, context({ x: 60, dayPart: 'night' }));
    expect(a.state).toBe('resting');
    expect(a.support !== null || a.y - world.heightAt(a.x, a.z) < 0.05).toBe(true);
  });
});

describe('reaction to people', () => {
  const approach = (id: string, speed: number, crouching: boolean, from: number, to: number, x = 40) => {
    const [brain, a] = lone(id, x, 0);
    run(brain, 1, context({ x: 200, dayPart: 'dusk' }));
    let nearest = Infinity;
    for (let d = from; d > to; d -= speed * 0.05) {
      brain.update(0.05, context({ x: a.x + d, z: a.z, y: 1.6, speed, crouching, dayPart: 'dusk' }));
      if (a.state === 'fleeing') return { fled: true, at: d, a };
      nearest = d;
    }
    return { fled: false, at: nearest, a };
  };

  it('a deer bounds off from a hurried walker long before a crouched one', () => {
    const hurried = approach('white_tailed_deer', 3.2, false, 60, 3);
    const patient = approach('white_tailed_deer', 0.8, true, 60, 3);
    expect(hurried.fled).toBe(true);
    expect(hurried.at).toBeGreaterThan(20);
    expect(patient.at).toBeLessThan(hurried.at * 0.4);
  });

  it('a chickadee tolerates a quiet observer at arm’s length', () => {
    expect(approach('black_capped_chickadee', 0.5, true, 12, 1, -24).fled).toBe(false);
  });

  it('fleeing opens the distance', () => {
    const [brain, b] = lone('white_tailed_deer', 40, 0);
    run(brain, 0.5, context({ x: 200 }));
    const px = b.x + 12;
    const pz = b.z;
    run(brain, 5, context({ x: px, z: pz, speed: 4 }));
    expect(Math.hypot(b.x - px, b.z - pz)).toBeGreaterThan(30);
  });

  it('one alarmed turkey takes the flock with it', () => {
    const brain = new FaunaBrain(RECORDS, world, 4);
    Object.assign(brain, { populate: () => {} });
    const birds = [brain.spawn('wild_turkey', 40, 0)!, brain.spawn('wild_turkey', 44, 14)!];
    Object.assign(birds[1], { flock: birds[0].flock });
    run(brain, 0.2, context({ x: 200 }));
    run(brain, 1.2, context({ x: birds[0].x - 9, z: birds[0].z - 9, speed: 3 }));
    expect(birds[0].state).toBe('fleeing');
    expect(birds[1].state).toBe('fleeing');
  });

  it('distance to flight grows with speed and shrinks with stealth and trust', () => {
    const t = traitsOf(RECORDS[5]);
    expect(flightDistance(t, 5, false, 0)).toBeGreaterThan(flightDistance(t, 2, false, 0));
    expect(flightDistance(t, 2, true, 0)).toBeLessThan(flightDistance(t, 2, false, 0));
    expect(flightDistance(t, 2, false, 1)).toBeLessThan(flightDistance(t, 2, false, 0));
  });
});

describe('FaunaDirector', () => {
  it('draws the cast, reports it to the field glass and passes on calls', () => {
    const director = new FaunaDirector(RECORDS, world, 9);
    const heard: number[] = [];
    director.onCall = (_r, _p, volume) => heard.push(volume);
    const at = director.force('hermit_thrush', -24, 3)!;
    for (let i = 0; i < 2400; i++) director.update(0.05, context({ x: at.x + 12, z: at.z, dayPart: 'dawn' }));
    expect(director.count).toBeGreaterThanOrEqual(10);
    const thrush = director.observables().find((o) => o.id === 'hermit_thrush');
    expect(thrush).toMatchObject({ kind: 'fauna' });
    expect(thrush!.radius).toBeGreaterThan(0.04);
    expect(heard.length).toBeGreaterThan(3);
    expect(Math.min(...heard)).toBeGreaterThan(0);
    expect(Math.max(...heard)).toBeLessThanOrEqual(1);
    director.dispose();
    expect(director.group.children).toHaveLength(0);
  });
});

describe('animal bodies', () => {
  const ids: Array<[string, FaunaRecord['group'], number]> = [
    ['black_capped_chickadee', 'bird', 13],
    ['great_blue_heron', 'bird', 115],
    ['moose', 'mammal', 270],
    ['red_fox', 'mammal', 65],
    ['green_frog', 'amphibian', 8],
    ['garter_snake', 'reptile', 60],
    ['water_strider', 'insect', 1.4],
  ];
  it.each(ids)('%s is life size, light and stays finite in every pose', (id, group, lengthCm) => {
    const animal = createAnimal(record(id, group, lengthCm));
    expect(animal.triangles).toBeLessThanOrEqual(group === 'bird' ? 780 : id === 'moose' ? 2200 : 1600);
    expect(animal.meshes).toBeLessThanOrEqual(3);
    expect(animal.size).toBeGreaterThan(lengthCm / 100 / 1.2);
    expect(animal.size).toBeLessThan((lengthCm / 100) * 3.2);
    for (const pose of ['idle', 'walk', 'run', 'fly', 'perch', 'forage', 'alert', 'swim', 'sing'] as const) {
      for (let i = 0; i < 20; i++) animal.animate(pose, i * 0.13, 0.05, 1);
      animal.object.updateMatrixWorld(true);
      animal.object.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true));
    }
    animal.dispose();
  });

  it('gives the deer antlers only in autumn, and only some of them', () => {
    const deer = record('white_tailed_deer', 'mammal', 170);
    const weight = (season: FaunaContext['season'], seed: number) => createAnimal(deer, { season, seed }).triangles;
    const seeds = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
    expect(new Set(seeds.map((s) => weight('autumn', s))).size).toBe(2);
    expect(new Set(seeds.map((s) => weight('summer', s))).size).toBe(1);
  });
});
