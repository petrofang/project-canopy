import type { Expedition } from '../nature/Expedition';
import type { FieldTool } from '../nature/Field';
import { TOOLS, toolRecord } from '../nature/Toolkit';
import { loopKey } from './pack/carried';
import { picture } from './pack/pictures';
import './toolbar.css';

export interface ToolOption {
  id: string;
  label: string;
  /** Options sharing a group are stepped through together; Q goes from group to group. */
  group?: string;
}

/** What a tool does when the player has it in hand. Register one with {@link Toolbar.register}. */
export interface Tool {
  id: FieldTool;
  /** Defaults to its name in tools.json. */
  name?: string;
  /** Taken up, and put down. */
  select?(): void;
  deselect?(): void;
  /** Its key pressed while it is already in hand. */
  again?(): void;
  /** Taken up by the player's own key, or out of the pack. */
  taken?(): void;
  /** Left mouse or E, pressed and let go. */
  use?(): void;
  release?(): void;
  /** What using it now would do, shown under the reticle. */
  prompt?(): { label: string; valid: boolean } | null;
  options?: readonly ToolOption[];
}

/** Seconds the row of tools stays in view once a number has been pressed, a choice from the kit made, or a tool earned. */
const ROW = 4.5;
const STRIP = 8;
const NEW = 14;
/** Choices from the kit shown either side of the one in hand. */
const EITHER_SIDE = 2;

/**
 * The tools the player carries, on keys 1 – 9 and then 0 in the order they were earned, and which of them is in hand.
 * The row is seen for a few seconds when a number is pressed; the pack (ui/pack) shows everything, and what is in
 * hand is always in the corner.
 */
export class Toolbar {
  /** Called after a different tool or option is taken up. */
  onChange: (() => void) | null = null;
  private readonly expedition: Expedition;
  private readonly bar: HTMLElement;
  private readonly label: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly registry = new Map<FieldTool, Tool>();
  private readonly at = new Map<FieldTool, number>();
  private current: FieldTool | null = null;
  private shown = '';
  /** Earned, and not yet seen going into its place. */
  private readonly arriving: FieldTool[] = [];
  private hiding = 0;

  /** @param bar where the slots go; its parent is shown and hidden */
  constructor(bar: HTMLElement, label: HTMLElement, expedition: Expedition) {
    this.bar = bar;
    this.label = label;
    this.strip = document.createElement('div');
    this.strip.className = 'kit-strip';
    bar.after(this.strip);
    this.expedition = expedition;
    for (const t of TOOLS) this.registry.set(t.id, { id: t.id });
  }

  /** Says what a tool does. Registering the same id again replaces it, so each system can bring its own. */
  register(tool: Tool): void {
    const held = this.current === tool.id;
    if (held) this.registry.get(tool.id)?.deselect?.();
    this.registry.set(tool.id, tool);
    if (held) tool.select?.();
    this.shown = '';
    this.sync();
  }

  /** Carried tools in the order of their keys. */
  get carried(): FieldTool[] {
    return [...this.expedition.tools].filter((t) => this.registry.has(t)).slice(0, 10);
  }

  get tool(): Tool | null {
    return this.current ? this.registry.get(this.current)! : null;
  }

  get selected(): FieldTool | null {
    return this.current;
  }

  get option(): ToolOption | null {
    const options = this.tool?.options;
    return options?.[this.at.get(this.current!) ?? 0] ?? null;
  }

  /** The key that takes a tool up, or null if it is not carried. */
  keyFor(tool: string): string | null {
    const i = this.carried.indexOf(tool as FieldTool);
    return i < 0 ? null : String((i + 1) % 10);
  }

  /** Handles a digit key. Returns whether there was a tool on it. */
  key(code: string): boolean {
    const digit = /^Digit(\d)$/.exec(code);
    if (!digit) return false;
    const tool = this.carried[(Number(digit[1]) + 9) % 10];
    if (!tool) return false;
    this.reveal('row', ROW);
    this.take(tool);
    return true;
  }

  /** Takes a tool up as the player does, by its key or out of the pack. */
  take(tool: FieldTool): void {
    if (tool === this.current) return this.tool!.again?.();
    this.select(tool);
    if (this.current === tool) this.tool!.taken?.();
  }

  /** Shows the row of tools, or the choices either side of the one in hand, for a while. */
  reveal(what: 'row' | 'strip', seconds = STRIP): void {
    const { wrap } = this;
    wrap.classList.toggle('show-row', what === 'row');
    wrap.classList.toggle('show-kit', what === 'strip');
    wrap.classList.add('out');
    clearTimeout(this.hiding);
    this.hiding = window.setTimeout(() => wrap.classList.remove('out'), seconds * 1000);
  }

  /** Puts the row away at once, for something that wants its place. */
  tuck(): void {
    this.wrap.classList.remove('out');
  }

  select(tool: FieldTool | null): void {
    if (tool === this.current || (tool && !this.carried.includes(tool))) return;
    this.tool?.deselect?.();
    this.current = tool;
    this.tool?.select?.();
    this.render();
    this.onChange?.();
  }

  /** Steps to the next option, or with `byGroup` to the first of the next kind. */
  cycle(dir: number, byGroup = false): boolean {
    const options = this.tool?.options;
    if (!dir || !options || !this.current) return false;
    const from = this.at.get(this.current) ?? 0;
    let to = (from + dir + options.length) % options.length;
    if (byGroup) while (to !== from && (options[to].group === options[from].group || options[(to + options.length - 1) % options.length].group === options[to].group)) to = (to + dir + options.length) % options.length;
    this.at.set(this.current, to);
    this.render();
    this.reveal('strip');
    this.onChange?.();
    return true;
  }

  choose(option: string): void {
    const i = this.tool?.options?.findIndex((o) => o.id === option) ?? -1;
    if (i < 0) return;
    this.at.set(this.current!, i);
    this.render();
    this.reveal('strip');
    this.onChange?.();
  }

  /** Brings the bar into line with what is carried. Cheap when nothing has changed. */
  sync(): void {
    const { carried } = this;
    if (this.current && !carried.includes(this.current)) this.select(null);
    if (carried.join() !== this.shown) this.render();
  }

  /** A tool has just been earned. It is seen going into its place at the next free moment; see {@link arrive}. */
  welcome(tool: FieldTool): void {
    this.sync();
    if (this.carried.includes(tool)) this.arriving.push(tool);
  }

  /** Call when the player has eyes to spare. Returns the tools now seen joining the row. */
  arrive(): FieldTool[] {
    const list = this.arriving.splice(0);
    for (const tool of list) {
      const slot = this.bar.querySelector<HTMLElement>(`[data-tool="${tool}"]`);
      slot?.classList.add('joined');
      setTimeout(() => slot?.classList.remove('joined'), NEW * 1000);
    }
    if (list.length) this.reveal('row', NEW);
    return list;
  }

  private get wrap(): HTMLElement {
    return this.bar.parentElement!;
  }

  private render(): void {
    const { carried, current, tool, option } = this;
    const state = carried.join();
    if (state !== this.shown) {
      this.shown = state;
      this.bar.innerHTML = carried.map((id, i) => `<div class="slot" data-tool="${id}" data-slot="${i}"><span class="glyph">${picture(id, { size: 52 })}</span><span class="key">${loopKey(i)}</span></div>`).join('');
    }
    this.bar.querySelectorAll<HTMLElement>('.slot').forEach((s) => s.classList.toggle('active', s.dataset.tool === current));
    this.label.textContent = option?.label ?? (tool ? (tool.name ?? toolRecord(tool.id)!.name) : '');
    this.renderStrip();
  }

  /** What is on either side of the thing in hand, with the keys that step to it. */
  private renderStrip(): void {
    const options = this.tool?.options;
    if (!options) {
      this.strip.innerHTML = '';
      return;
    }
    const at = this.at.get(this.current!) ?? 0;
    const cell = (by: number) => {
      const o = options[(at + by + options.length) % options.length];
      return `<span class="choice" data-by="${by}">${picture(o.id, { size: by ? 40 : 58 })}</span>`;
    };
    const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => cell(from + i)).join('');
    this.strip.innerHTML = `${run(-EITHER_SIDE, -1)}<kbd class="pk-key">[</kbd>${cell(0)}<kbd class="pk-key">]</kbd>${run(1, EITHER_SIDE)}<span class="tray-key"><kbd class="pk-key">Q</kbd>tray</span>`;
  }
}
