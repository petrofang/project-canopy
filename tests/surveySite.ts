import type { Expedition } from '../src/nature/Expedition';
import type { Land } from '../src/nature/Land';
import { argue } from './argue';

/** Does the measuring part of a site's survey, and first whatever thinking tells the player what to measure. */
export function surveySite(e: Expedition, land: Land, id: string): void {
  for (const { task } of e.survey(id)) {
    const p = land.places.find((q) => q.id === (task.at ?? e.cases.get(id)!.place))!;
    if (task.act === 'core') e.readCore(id);
    else if (task.act === 'listen') {
      argue(e, id);
      for (let k = 0; k < (task.n ?? 1); k++) for (let i = 0; i < 30; i++) e.pass(1, { day: 3, season: task.seasons?.[0] ?? 'spring', hour: 21, habitat: 'vernal_pool', elevationM: 400, x: p.x + k * (task.apart ?? 0), z: p.z });
    } else if (task.act) {
      for (let i = 0; i < (task.n ?? 1); i++) e.measure({ act: task.act, value: task.aim ?? 30, id: task.ids?.[i % task.ids.length], distanceM: task.far ?? 2, means: task.means, day: 3, season: 'summer', hour: 12, habitat: task.habitats?.[0] ?? 'hardwood', elevationM: 400, x: p.x + i * 5, z: p.z });
    }
  }
}
