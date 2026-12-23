/** Says in words where records were made: at places the player knows, or near them. */
import type { PlaceId } from '../../nature/Land';
import type { CatalogueEntry, Site } from '../../nature/Logbook';
import type { Desk } from './Desk';
import { esc, go } from './html';

/** Clues and creatures this far (m) beyond a place's edge still belong to it. */
const EDGE = 40;
/** Beyond that, and up to here, they are near it. */
const NEAR = 170;
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

interface Spot {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
}

function known(desk: Desk): Spot[] {
  const { logbook, visited } = desk.ctx.expedition;
  return logbook.entries.flatMap((e) => {
    const p = e.subject.kind === 'place' ? e.subject.record : null;
    return p && p.x !== undefined && p.z !== undefined && visited.has(e.id as PlaceId) ? [{ id: e.id, name: e.name, x: p.x, z: p.z, radius: p.radius ?? 60 }] : [];
  });
}

/** Up to three places, the most frequented first, each a link. */
export function whereabouts(desk: Desk, sites: readonly Site[]): string {
  const spots = known(desk);
  const said = new Map<string, number>();
  let away = 0;
  for (const s of sites) {
    let best: Spot | null = null;
    let least = NEAR;
    for (const p of spots) {
      const d = Math.hypot(p.x - s.x, p.z - s.z) - p.radius;
      if (d < least) [best, least] = [p, d];
    }
    if (!best) {
      away += s.n;
      continue;
    }
    const point = POINTS[Math.round((Math.atan2(s.x - best.x, -(s.z - best.z)) * 180) / Math.PI / 45 + 8) % 8];
    const link = go(`place:${best.id}`, esc(best.name), 'bk-link');
    const text = least <= EDGE ? link : `${point} of ${link}`;
    said.set(text, (said.get(text) ?? 0) + s.n);
  }
  const list = [...said].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([text]) => text);
  if (away || !list.length) list.push(list.length ? 'and away from any place you know' : 'away from any place you know');
  return list.join(', ');
}

/** Everything written down at a place, living things and evidence alike, most often met first. */
export function foundAt(desk: Desk, place: string): CatalogueEntry[] {
  const { logbook } = desk.ctx.expedition;
  const p = known(desk).find((q) => q.id === place);
  if (!p) return [];
  const list: Array<[CatalogueEntry, number]> = [];
  for (const e of logbook.entries) {
    if (e.kind === 'place' || e.kind === 'sky') continue;
    const n = (logbook.dataFor(e)?.sites ?? []).reduce((sum, s) => (Math.hypot(s.x - p.x, s.z - p.z) <= p.radius + EDGE ? sum + s.n : sum), 0);
    if (n) list.push([e, n]);
  }
  return list.sort((a, b) => Number(b[0].kind === 'evidence') - Number(a[0].kind === 'evidence') || b[1] - a[1]).map(([e]) => e);
}
