/** Markup shared by the pages of the field book. Everything that comes from data or the player goes through `esc`. */
import type { EntryLevel, Moment } from '../../nature/Logbook';
import type { Route } from './route';

export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const clock = (h: number): string => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
export const when = (m: Moment): string => `Day ${m.day}, ${m.season}, ${clock(m.hour)}`;
export const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/** A link to another page of the book. */
export const go = (route: Route, inner: string, cls = '', extra = ''): string => `<button type="button" data-go="${esc(route)}"${cls ? ` class="${cls}"` : ''}${extra ? ` ${extra}` : ''}>${inner}</button>`;

/** Only web addresses become links; anything else is shown as text. */
export function sourceLink(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:') return `<a href="${esc(u.href)}" target="_blank" rel="noopener">${esc(u.hostname.replace(/^www\./, ''))}</a>`;
  } catch {
    // Not an address.
  }
  return esc(url);
}

/** Where a page's facts come from, and whether anybody checked. */
export function sourcesLine(sources: readonly string[], verified: boolean): string {
  const mark = verified ? '<span class="lb-verified">✓ checked against its source</span>' : '<span class="lb-unverified">not yet checked against a source</span>';
  const list = [...new Map(sources.map((s) => [sourceLink(s).replace(/href="[^"]*"/, ''), sourceLink(s)])).values()];
  return `<p class="lb-sources">${mark}${list.length ? ` · ${list.join(', ')}` : ''}</p>`;
}

export const LEVEL_LABEL: Record<EntryLevel, string> = { unknown: 'Not yet found', found: 'Found', studied: 'Studied', known: 'Known' };

export function pips(level: EntryLevel): string {
  const n = level === 'known' ? 3 : level === 'studied' ? 2 : level === 'found' ? 1 : 0;
  return `<span class="lb-pips ${level}" role="img" title="${LEVEL_LABEL[level]}" aria-label="${LEVEL_LABEL[level]}">${'●'.repeat(n)}${'○'.repeat(3 - n)}</span>`;
}

export const meter = (share: number): string => `<i class="lb-meter"><i style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></i></i>`;

/** A page in Maren's hand. A dash and initials at the end are her signature, set on their own line. */
export function hand(text: string, title = ''): string {
  const [, body, sign] = /^([\s\S]*?)(?:\s+[-–—]\s*((?:[A-Z][\w.]*\.?\s*){1,3}))?$/.exec(text.trim()) ?? [null, text, undefined];
  return `<article class="lb-letter${body!.length > 620 ? ' long' : ''}">${title ? `<h3>${esc(title)}</h3>` : ''}<p>${esc(body)}</p>${sign ? `<p class="lb-sign">${esc(sign)}</p>` : ''}</article>`;
}

/** What a page says before there is anything on it: what will gather here, and how. */
export const blank = (leaf: string, title: string, text: string): string => `<div class="bk-blank"><canvas data-leaf="${leaf}" aria-hidden="true"></canvas><h3>${title}</h3><p>${text}</p></div>`;

/** Marks something as part of the book, so that it is known to have been looked at, with a dot while it is new. */
export const newDot = '<i class="bk-new" role="img" aria-label="new" title="New since you last looked"></i>';
