/**
 * Animals seen but not yet named. Each keeps a sketch of only what was made out, and can be laid beside the animals it
 * might be, mark against mark, for as long as the player likes.
 */
import type { Expedition } from '../../nature/Expedition';
import { canonPart, isVoice, midName, type FieldMark, type Sighting } from '../../nature/Identify';
import { HABITAT_LABEL, type CatalogueEntry } from '../../nature/Logbook';
import type { FaunaRecord, Means } from '../../nature/types';
import { UNKNOWN_ANIMAL, clock, partWords } from '../IdentifyPanel';
import { drawPartial, drawVoice, prepare } from '../logbook/PartialSketch';
import { drawSketch } from '../logbook/Sketches';
import type { Desk, Outcome, Spread } from './Desk';
import { blank, esc, go } from './html';

const PER_SPREAD = 12;
const MAX_ROWS = 7;
const BY: Record<Means, string> = { eye: 'by eye', glasses: 'through the glasses', lens: 'under the lens', ear: 'by ear', camera: 'on the trail camera', sign: 'from its sign' };
const PART_LABEL: Record<string, string> = { size: 'size', behaviour: 'habits', eye: 'eye', coat: 'colour', legs: 'legs', side: 'sides' };

export class Sightings {
  private readonly desk: Desk;

  constructor(desk: Desk) {
    this.desk = desk;
  }

  private get expedition(): Expedition {
    return this.desk.ctx.expedition;
  }

  /* ---------- pages ---------- */

  spread(id: string): Spread {
    const list = this.expedition.sightings.list();
    const s = this.chosen(id);
    if (s) return this.comparePage(s);
    if (!list.length) {
      return { crumbs: [['To name', null]], left: '<h2 tabindex="-1">Still to name</h2><p class="lb-quiet lb-none">Nothing is waiting for a name. When you watch an animal you do not know, what you manage to see of it is kept here until you can say what it was.</p>', right: '' };
    }
    const cards = list.slice(0, PER_SPREAD).map((x) => this.card(x));
    return {
      crumbs: [['To name', null]],
      left: `<header class="lb-head"><h2 tabindex="-1">Still to name</h2><span class="lb-quiet">${list.length} waiting</span></header><div class="ids-cards">${cards.slice(0, PER_SPREAD / 2).join('')}</div>`,
      right: `${cards.length > PER_SPREAD / 2 ? `<header class="lb-head"></header><div class="ids-cards">${cards.slice(PER_SPREAD / 2).join('')}</div>` : blank('beech', 'Working out who it was', 'Open one to lay your notes beside the animals it might be, mark against mark. If they fit more than one, leave it open. The next time you meet it, what you see is added here.')}`,
    };
  }

  /** With only one waiting there is nothing to choose from: go straight to it. */
  private chosen(id: string): Sighting | undefined {
    const list = this.expedition.sightings.list();
    return list.find((x) => x.id === id) ?? (list.length === 1 ? list[0] : undefined);
  }

  /** A small picture of one of them, for the first page. */
  thumb(s: Sighting): string {
    return go(`naming:${s.id}`, `<canvas data-partial="${esc(s.id)}" aria-hidden="true"></canvas><b class="${s.guess ? 'ids-pencil' : ''}">${esc(this.title(s))}</b><span>day ${s.seen[s.seen.length - 1].day}</span>`, 'bk-thumb');
  }
  private title(s: Sighting): string {
    const { guide } = this.expedition;
    if (s.guess) return `${guide.kind(s.guess)!.name}?`;
    return this.heardOnly(s) ? 'An unfamiliar voice' : (UNKNOWN_ANIMAL[guide.kind(s.id)!.group] ?? 'Something unfamiliar');
  }

  private marks(s: Sighting): FieldMark[] {
    return s.marks.flatMap((m) => this.expedition.guide.mark(s.id, m) ?? []);
  }

  private heardOnly(s: Sighting): boolean {
    const marks = this.marks(s);
    return marks.length > 0 && marks.every(isVoice);
  }

  private card(s: Sighting): string {
    const last = s.seen[s.seen.length - 1];
    const doubt = this.expedition.sightings.question(s.id);
    const n = s.marks.length;
    return `<button type="button" class="ids-card" ${this.desk.item(`n:${s.id}`)} data-go="naming:${esc(s.id)}"><canvas data-partial="${esc(s.id)}" aria-hidden="true"></canvas>
      <b class="${s.guess ? 'ids-pencil' : ''}">${esc(this.title(s))}</b><span>${esc(HABITAT_LABEL[last.habitat])}, day ${last.day} · ${n} ${n === 1 ? 'mark' : 'marks'}</span>${doubt ? '<em>Look again</em>' : ''}</button>`;
  }

  private circumstances(s: Sighting): string {
    const o = s.seen[s.seen.length - 1];
    const states = [...new Set(s.seen.map((x) => x.state).filter((x) => x && x !== 'heard'))];
    const how = o.means ? `${BY[o.means]}${o.distanceM && o.distanceM >= 1 ? `, ${Math.round(o.distanceM)} m off` : ''}` : '';
    return [`Day ${o.day}, ${o.season}, ${clock(o.hour)}`, `${HABITAT_LABEL[o.habitat].toLowerCase()}, ${Math.round(o.elevationM)} m up`, states.join(', '), how, s.times > 1 ? `met ${s.times} times` : ''].filter(Boolean).map(esc).join(' · ');
  }

  private comparePage(s: Sighting): Spread {
    const { guide, sightings } = this.expedition;
    const choices = sightings.choices(s.id);
    const mine = this.marks(s);
    const doubt = sightings.question(s.id);
    const byPart = (marks: readonly FieldMark[]) => {
      const out = new Map<string, string[]>();
      for (const m of marks) out.set(canonPart(m.part), [...(out.get(canonPart(m.part)) ?? []), m.text]);
      return out;
    };
    const notes = byPart(mine);
    const theirs = choices.map((c) => byPart(this.inSeason(c, s)));
    // What was seen comes first, then whatever else could tell the choices apart.
    const count = (p: string) => theirs.filter((t) => t.has(p)).length;
    const others = [...new Set(theirs.flatMap((t) => [...t.keys()]))].filter((p) => !notes.has(p)).sort((a, b) => count(b) - count(a));
    const rest = guide.lookAgain(s.id, s.marks, choices);
    const room = Math.max(0, MAX_ROWS - notes.size);
    const rows = [...notes.keys(), ...[...rest.filter((p) => others.includes(p)), ...others.filter((p) => !rest.includes(p))].slice(0, room)];
    const mark = doubt && canonPart(guide.mark(s.id, doubt.mark)!.part);
    const cell = (t: string[] | undefined) => (t ? esc(t.join('; ')) : '');
    const table = rows.map((p) => `<tr class="${p === mark ? 'doubt' : ''}"><th scope="row">${esc(PART_LABEL[p] ?? p)}</th>
      <td class="mine">${notes.has(p) ? cell(notes.get(p)) : `<i>not ${p === 'voice' ? 'heard' : 'seen'}</i>`}</td>${theirs.map((t, i) => `<td class="${choices[i] === s.guess ? 'guess' : ''}">${cell(t.get(p)) || '<i>·</i>'}</td>`).join('')}</tr>`).join('');
    const heard = this.heardOnly(s);
    const advice = guide.settled(s.id, s.marks, choices)
      ? choices.length > 1 ? 'Your notes are enough to tell these apart.' : ''
      : rest.length ? `Your notes fit more than one of these. Next time, look at ${partWords(rest)}.` : 'Your notes fit more than one of these.';
    const wide = `<div class="ids-compare" ${this.desk.item(`n:${s.id}`)}>
        <header class="ids-title"><h2 tabindex="-1" class="${s.guess ? 'ids-pencil' : ''}">${esc(this.title(s))}</h2><span class="lb-quiet">${this.circumstances(s)}</span></header>
        ${doubt ? `<p class="ids-doubt">${esc(doubt.text)}</p>` : ''}
        <table class="ids-table n${choices.length}"><thead><tr><td></td>
          <th class="mine" scope="col"><canvas data-partial="${esc(s.id)}"></canvas><b>What you ${heard ? 'heard' : 'saw'}</b></th>
          ${choices.map((c) => `<th scope="col" class="${c === s.guess ? 'guess' : ''}"><canvas data-kind="${esc(c)}"${heard ? ' data-voice="1"' : ''}></canvas><b>${esc(guide.kind(c)!.name)}</b></th>`).join('')}</tr></thead>
          <tbody>${table}</tbody>
          <tfoot><tr><td></td><td class="mine"><button type="button" class="ids-leave" data-act="sight-name" data-arg="">${s.unsure ? 'Left open for now' : 'Not sure. Leave it open'}</button></td>
          ${choices.map((c) => `<td>${c === s.guess && !doubt ? '<span class="ids-pencil">in pencil</span>' : `<button type="button" class="ids-name" data-act="sight-name" data-arg="${esc(c)}">${c === s.guess ? 'Keep it in pencil' : 'This is it'}</button>`}</td>`).join('')}</tr></tfoot></table>
        ${advice ? `<p class="ids-advice">${esc(advice)}</p>` : ''}
      </div>`;
    return { crumbs: [['To name', 'naming'], [this.title(s), null]], wide };
  }

  /** A choice's marks as they would be at the time of year it was seen. */
  private inSeason(id: string, s: Sighting): FieldMark[] {
    const { season } = s.seen[s.seen.length - 1];
    const seasons = /\b(spring|summer|autumn|winter)\b/g;
    return this.expedition.guide.sheet(id).marks.filter((m) => {
      const named = m.when?.match(seasons);
      return !named || named.includes(season);
    });
  }

  /** Lines for the page of an animal already named: sexes and ages met, and what it was first taken for. */
  history(e: CatalogueEntry): string {
    const f = e.kind === 'fauna' ? this.expedition.sightings.known(e.id) : undefined;
    if (!f) return '';
    const wrong = f.mistakenFor ? this.expedition.guide.kind(f.mistakenFor)?.name : undefined;
    return `${f.forms.length ? `<dt>Seen as</dt><dd>${esc(f.forms.join(', '))}</dd>` : ''}${wrong ? `<dt>At first</dt><dd class="ids-was">you wrote ${esc(midName(wrong))}</dd>` : ''}`;
  }

  /* ---------- acting ---------- */

  act(name: string, arg: string, open: string): Outcome {
    const s = this.chosen(open);
    if (name !== 'sight-name' || !s) return false;
    const { outcome } = this.expedition.identify(s.id, arg || null);
    // A right answer turns straight to the animal's own page.
    if (outcome === 'inked') return { to: `entry:fauna:${s.id}`, replace: true };
    this.desk.ctx.cue('write');
    return outcome === 'unsure' ? { to: 'naming', replace: true } : true;
  }

  /** Fills in the drawings. */  paint(root: HTMLElement): void {

    const { guide, sightings } = this.expedition;
    const voices = [...root.querySelectorAll<HTMLCanvasElement>('canvas[data-voice]')].flatMap((c) => guide.kind(c.dataset.kind!)?.call?.lowHz ?? []);
    const lowest = voices.length ? Math.min(...voices) : undefined;
    root.querySelectorAll<HTMLCanvasElement>('canvas[data-partial]').forEach((c) => {
      const s = sightings.get(c.dataset.partial!);
      const kind = s && guide.kind(s.id);
      if (!s || !kind) return;
      if (this.heardOnly(s) && kind.call) drawVoice(c, kind.call, s.id, lowest);
      else drawPartial(c, kind as FaunaRecord, this.marks(s).map((m) => m.part));
    });
    root.querySelectorAll<HTMLCanvasElement>('canvas[data-kind]').forEach((c) => {
      const kind = guide.kind(c.dataset.kind!);
      if (!kind) return;
      if (c.dataset.voice && kind.call) return drawVoice(c, kind.call, kind.id, lowest);
      const at = prepare(c);
      if (at) drawSketch(at.g, kind as FaunaRecord, at.w, at.h);
    });
  }
}
