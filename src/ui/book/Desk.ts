/** What the pages of the field book are given to work with, and what each section must offer in return. */
import type { Verdict } from '../../nature/CaseFile';
import type { Expedition } from '../../nature/Expedition';
import type { CatalogueEntry } from '../../nature/Logbook';
import type { Now } from '../../nature/Suggest';
import { TREE_RECORDS } from '../../sim/TreeSpecies';
import type { Tile } from '../../sim/Types';
import type { WatershedSim } from '../../sim/WatershedSim';
import type { Album } from './Album';
import type { LessonPage } from './lessons';
import { Depth, type Newness } from './Newness';
import type { Ground } from '../../nature/RecordPlaces';
import type { SheetSpot, SheetView, SheetViewOptions } from '../map/SheetView';
import { newDot } from './html';
import type { Route, SectionId } from './route';
import type { Findable } from './search';
import type { Words } from './Words';

/** Trees carried, by name, as seedlings in the planting kit. */
const SEEDLINGS = new Set(TREE_RECORDS.map((t) => t.id));

export interface BookNow extends Now {
  /** The weather in a word or two, or nothing. */
  weatherWords: string;
}

/** A great moment of the year that the player was there for. */
export interface Witnessed {
  id: string;
  name: string;
  passage: string;
  /** Date, hour and weather, in words. */
  conditions: string;
  day: number;
}

export interface BookContext {
  expedition: Expedition;
  sim: WatershedSim;
  now(): BookNow;
  /** The key a tool is on, or null while it is not carried. */
  keyFor(tool: string): string | null;
  /** Every lesson come to so far, in order. */
  lessons(): LessonPage[];
  /** Maren's lines for these days, and what has been witnessed. */
  almanac(): { lines: Array<{ text: string; place: string | null }>; witnessed: Witnessed[] };
  /** The survey tile the player stands on, or null outside the reach. */
  tile(): Tile | null;
  /** Trees of each kind standing in the valley. */
  census(): Readonly<Record<string, number>>;
  album(): Album | null;
  /** Lowest and highest ground (m). */
  elevationRange: [number, number];
  /** Lays a copy of the paper map in a page. Pages ask for one with {@link Desk.sheet}, which clears it away again. */
  sheet(host: HTMLElement, options: SheetViewOptions): SheetView;
  /** Middle and scale at which a copy shows the surveyed reach, for the tracing. */
  reach(host: HTMLElement): Pick<SheetViewOptions, 'centre' | 'scale'>;
  /** What tells which place a record belongs to. */
  ground(): Ground;
  /** Unfolds the map itself: as it was left, at a point, or with the brook's readings traced on it. It folds back to this page. */
  openMap(at?: SheetSpot | 'tracing'): void;
  cue(kind: 'write' | 'page'): void;
  solve(caseId: string, hypothesis: string, clues: readonly string[]): Verdict;
  readCore(caseId: string): void;
  /** A core is read where the tree stands, by somebody with a borer. */
  canReadCore(caseId: string): boolean;
}

/** The context, with what the book itself lends to its pages. */
export class Desk {
  readonly ctx: BookContext;
  readonly words: Words;
  readonly newness: Newness;

  constructor(ctx: BookContext, words: Words, newness: Newness) {
    this.ctx = ctx;
    this.words = words;
    this.newness = newness;
  }

  private readonly sheets: SheetView[] = [];

  /** A copy of the map in a page, until the page is turned. */
  sheet(host: HTMLElement | null, options: SheetViewOptions): void {
    if (host) this.sheets.push(this.ctx.sheet(host, { onOpen: (at) => this.ctx.openMap(at), ...options }));
  }

  clearSheets(): void {
    for (const s of this.sheets.splice(0)) s.dispose();
  }

  /** Attribute for an element that stands for something in the book: once shown, it is no longer new. */
  item(key: string): string {
    return `data-item="${key}"`;
  }

  /** Marks a title in a list until it has been read. Seeing it there is enough for whatever leads to the list. */
  dot(key: string): string {
    return `${this.told(key)}${this.newness.isNew(key) ? newDot : ''}`;
  }

  /** For something the page names in passing: its section need not announce it again. */
  told(key: string): string {
    return `<template data-told="${key}"></template>`;
  }

  /** Marks what leads to a list while something in it has not been shown there. */
  dotFor(keys: readonly string[]): string {
    return keys.some((k) => this.newness.isNew(k, Depth.List)) ? newDot : '';
  }

  /** Whether the player may be told what something is called: they have recorded it, or carry its seedlings by name. */
  named(e: CatalogueEntry): boolean {
    const { logbook, tools } = this.ctx.expedition;
    if (e.kind === 'place') return this.ctx.expedition.visited.has(e.id as never) || this.ctx.expedition.revealed.has(e.id as never);
    return logbook.level(e) !== 'unknown' || (e.kind === 'flora' && tools.has('kit') && SEEDLINGS.has(e.id));
  }
}

export interface Spread {
  /** The way here from the head of the section, after the section's own name. */
  crumbs?: Array<[string, Route | null]>;
  left?: string;
  right?: string;
  /** One sheet over both pages. */
  wide?: string;
  /** Text that runs from page to page, over as many spreads as it needs. */
  flow?: string;
  /** For pages turned by the section itself. */
  sheets?: number;
  /** What the page turner says, instead of "2 of 5". */
  turner?: string;
}

/** What came of pressing something: nothing of ours, stay and draw again, or another page. */
export type Outcome = boolean | Route | { to: Route; replace: true };

export interface BookItem {
  key: string;
  label: string;
  route: Route;
}

export interface Section {
  readonly id: SectionId;
  readonly label: string;
  /** Whether it has a tab yet. */
  present?(): boolean;
  /** Pages one step inside the section, always in reach from any other of its pages. */
  leaves?(): Array<{ route: Route; label: string }>;
  title(route: Route): string;
  spread(route: Route, sheet: number): Spread;
  act?(name: string, arg: string, route: Route): Outcome;
  /**
   * Everything in the section that can be new: what has come from Maren, from being told or from having learned something.
   * What the player wrote down is not news to them.
   */
  items(): BookItem[];
  findables(): Findable[];
  /** Called when the page is in place, for whatever has to be drawn or measured. */
  paint?(root: HTMLElement, route: Route): void;
  /** Keys with a meaning of their own on a page. */
  key?(e: KeyboardEvent, route: Route): boolean;
  /** The page beside this one, where turning over moves along a list. */
  beside?(route: Route, by: number): Route | null;
  /** The page is being left, or the book closed. */
  leave?(closing: boolean): void;
}
