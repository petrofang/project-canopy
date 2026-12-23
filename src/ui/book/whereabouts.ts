/** Says in words where records were made, with links to the places. Never closer than that: see nature/RecordPlaces. */
import { placeOf, whereabouts as told } from '../../nature/RecordPlaces';
import type { PlaceId } from '../../nature/Land';
import type { CatalogueEntry, Site } from '../../nature/Logbook';
import type { Desk } from './Desk';
import { esc, go } from './html';

const times = (n: number) => (n === 1 ? '' : n === 2 ? ' twice' : ` ${n} times`);

/** The places of one subject's records, most first, each a link; and roughly what sort of ground the others were on. */
export function whereabouts(desk: Desk, sites: readonly Site[]): string {
  const { places, elsewhere } = told(sites, desk.ctx.ground());
  const named = places.slice(0, 4).map((p) => `${p.id === 'station' ? esc(p.name) : go(`place:${p.id}`, esc(p.name), 'bk-link')}${times(p.n)}`);
  if (places.length > 4) named.push(`${places.length - 4} more places`);
  const rest = elsewhere.slice(0, 2).map((e) => `${esc(e.words)}${times(e.n)}`);
  return [...named, ...rest].join('; ');
}

/** Everything written down at each place visited: evidence first, then what was met there most often. */
export function finds(desk: Desk): Map<PlaceId | 'station', CatalogueEntry[]> {
  const { logbook } = desk.ctx.expedition;
  const ground = desk.ctx.ground();
  const at = new Map<PlaceId | 'station', Array<[CatalogueEntry, number]>>();
  for (const e of logbook.entries) {
    if (e.kind === 'place' || e.kind === 'sky') continue;
    const here = new Map<PlaceId | 'station', number>();
    for (const s of logbook.dataFor(e)?.sites ?? []) {
      const id = placeOf(s, ground);
      if (id) here.set(id, (here.get(id) ?? 0) + s.n);
    }
    for (const [id, n] of here) at.set(id, [...(at.get(id) ?? []), [e, n]]);
  }
  const first = (e: CatalogueEntry) => Number(e.kind === 'evidence');
  return new Map([...at].map(([id, list]) => [id, list.sort((a, b) => first(b[0]) - first(a[0]) || b[1] - a[1]).map(([e]) => e)]));
}
