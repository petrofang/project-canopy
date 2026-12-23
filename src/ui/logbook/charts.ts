/** The player's own records as small pencilled charts, returned as SVG markup. All text passed in must be escaped. */
import { SEASONS, dayPartOf, type EntryData } from '../../nature/Logbook';
import type { DayPart } from '../../nature/types';
import type { Season } from '../../sim/Types';

const SEASON_COLOR: Record<Season, string> = { spring: '#8aa65c', summer: '#c9a03e', autumn: '#b8683a', winter: '#7f98a6' };
const INK = '#4a3e2c';

const polar = (r: number, a: number): string => `${(60 + Math.cos(a) * r).toFixed(1)},${(60 + Math.sin(a) * r).toFixed(1)}`;

function wedge(r0: number, r1: number, a0: number, a1: number): string {
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${polar(r0, a0)} L${polar(r1, a0)} A${r1},${r1} 0 ${big} 1 ${polar(r1, a1)} L${polar(r0, a1)} A${r0},${r0} 0 ${big} 0 ${polar(r0, a0)}Z`;
}

/** Year as a wheel, spring at the top. Dotted quarters are seasons in which it can be found but has not been. */
export function seasonWheel(d: EntryData, expected: readonly Season[]): string {
  const max = Math.max(1, ...SEASONS.map((s) => d.seasons[s] ?? 0));
  const parts = SEASONS.map((s, i) => {
    const a0 = -Math.PI * 0.75 + (i * Math.PI) / 2 + 0.035;
    const a1 = a0 + Math.PI / 2 - 0.07;
    const n = d.seasons[s] ?? 0;
    const mid = (a0 + a1) / 2;
    const could = !expected.length || expected.includes(s);
    const fill = n ? `<path d="${wedge(20, 24 + 22 * (0.35 + 0.65 * (n / max)), a0, a1)}" fill="${SEASON_COLOR[s]}" fill-opacity="0.8" stroke="${INK}" stroke-width="0.8"/>` : '';
    const rim = `<path d="${wedge(20, 46, a0, a1)}" fill="none" stroke="${INK}" stroke-opacity="${could ? 0.55 : 0.14}" stroke-width="0.8" ${n ? '' : 'stroke-dasharray="2 3"'}/>`;
    return `${rim}${fill}<text x="${60 + Math.cos(mid) * 56}" y="${60 + Math.sin(mid) * 53 + 3}" text-anchor="middle" opacity="${n ? 1 : could ? 0.6 : 0.3}">${s === 'autumn' ? 'aut' : s.slice(0, 3)}</text>`;
  }).join('');
  const seen = SEASONS.filter((s) => d.seasons[s]).join(', ');
  return `<svg class="lb-chart" viewBox="-6 -4 132 132" role="img" aria-label="Seen in ${seen}">${parts}</svg>`;
}

/** Twenty-four-hour dial, noon at the top and night shaded. */
export function hourDial(d: EntryData, active: readonly DayPart[]): string {
  const max = Math.max(1, ...d.hours);
  const angle = (h: number) => ((h - 12) / 24) * Math.PI * 2 - Math.PI / 2;
  let out = `<path d="${wedge(20, 46, angle(20.5), angle(28.5))}" fill="#5f6a78" fill-opacity="0.2"/>`;
  for (let h = 0; h < 24; h++) {
    const could = active.length > 0 && active.includes(dayPartOf(h + 0.5));
    if (could) out += `<path d="${wedge(47.5, 49.5, angle(h) + 0.02, angle(h + 1) - 0.02)}" fill="#8a5a32" fill-opacity="0.5"/>`;
    const n = d.hours[h];
    if (n) out += `<path d="${wedge(20, 24 + 22 * (0.3 + 0.7 * (n / max)), angle(h) + 0.02, angle(h + 1) - 0.02)}" fill="#a8763e" fill-opacity="0.85" stroke="${INK}" stroke-width="0.7"/>`;
  }
  out += `<circle cx="60" cy="60" r="20" fill="none" stroke="${INK}" stroke-opacity="0.5" stroke-width="0.8"/><circle cx="60" cy="60" r="46" fill="none" stroke="${INK}" stroke-opacity="0.35" stroke-width="0.8"/>`;
  for (const [h, label] of [[12, 'noon'], [18, '18'], [0, '0'], [6, '6']] as Array<[number, string]>) {
    const a = angle(h);
    out += `<text x="${60 + Math.cos(a) * (h === 12 || h === 0 ? 56 : 55)}" y="${60 + Math.sin(a) * 55 + 3}" text-anchor="middle">${label}</text>`;
  }
  return `<svg class="lb-chart" viewBox="-6 -4 132 132" role="img" aria-label="Hours at which you have seen it">${out}</svg>`;
}

/** Height range on a small mountain profile. */
export function elevationBar(d: EntryData, range: readonly [number, number]): string {
  const lo = Math.min(range[0], d.minElevationM);
  const hi = Math.max(range[1], d.maxElevationM);
  const y = (m: number) => 106 - ((m - lo) / Math.max(1, hi - lo)) * 92;
  const y0 = y(d.minElevationM);
  const y1 = y(d.maxElevationM);
  const top = Math.min(y1, y0 - 4);
  const id = `lbclip${Math.round(d.minElevationM)}-${Math.round(d.maxElevationM)}`;
  const profile = 'M8,106 L26,88 L38,80 L50,52 L58,44 L68,14 L78,34 L88,52 L98,84 L112,106Z';
  const labels = d.maxElevationM - d.minElevationM < 20
    ? `<text x="118" y="${top + 3}" text-anchor="end">${Math.round(d.maxElevationM)} m</text>`
    : `<text x="118" y="${Math.min(top + 3, y0 - 8)}" text-anchor="end">${Math.round(d.maxElevationM)} m</text><text x="118" y="${y0 + 4}" text-anchor="end">${Math.round(d.minElevationM)} m</text>`;
  return `<svg class="lb-chart" viewBox="-6 -4 132 132" role="img" aria-label="Found from ${Math.round(d.minElevationM)} to ${Math.round(d.maxElevationM)} metres">
    <clipPath id="${id}"><path d="${profile}"/></clipPath>
    <path d="${profile}" fill="#8f8a70" fill-opacity="0.18" stroke="${INK}" stroke-opacity="0.6" stroke-width="0.9"/>
    <rect x="0" y="${top}" width="120" height="${Math.max(5, y0 - top + 2)}" fill="#6f8a5a" fill-opacity="0.75" clip-path="url(#${id})"/>
    ${labels}</svg>`;
}
