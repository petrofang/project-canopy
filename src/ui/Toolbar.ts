import type { Expedition } from '../nature/Expedition';
import type { FieldTool } from '../nature/Field';
import { TOOLS, toolRecord } from '../nature/Toolkit';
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
  /** SVG markup or a single character. Defaults to a drawn icon. */
  glyph?: string;
  /** Taken up, and put down. */
  select?(): void;
  deselect?(): void;
  /** Its key pressed while it is already in hand. */
  again?(): void;
  /** Left mouse or E, pressed and let go. */
  use?(): void;
  release?(): void;
  /** What using it now would do, shown under the reticle. */
  prompt?(): { label: string; valid: boolean } | null;
  options?: readonly ToolOption[];
}

const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/** Pencil drawings, one line thick. */
const GLYPHS: Record<FieldTool, string> = {
  binoculars: icon('<circle cx="6.6" cy="15.6" r="4.1"/><circle cx="17.4" cy="15.6" r="4.1"/><path d="M3.4 13 6 5.4h3.4l1.2 8M20.6 13 18 5.4h-3.4l-1.2 8M10.7 9.6h2.6M10.7 14.8q1.3-1 2.6 0"/>'),
  net: icon('<path d="M13.5 10.5 21 3M4 9.6c2.6-2.8 7.6-2.8 10 .6M4 9.6c-1 4.4.4 9 3.4 11.2 3.6-1.6 6.6-6 6.6-10.6M4 9.6c2.6 2 7.4 2.6 10 .6M5 14.6l7.6.8M8.6 11.3l-1 9"/>'),
  corer: icon('<path d="M7.5 3.5h9M12 3.5v5M10.2 8.5h3.6v10.5L12 21.5l-1.8-2.5zM10.2 12h3.6M10.2 15.5h3.6"/>'),
  borer: icon('<path d="M3 6.5h11M8.5 6.5l0 3M7.3 9.5h2.4v8.5L8.5 21.5 7.3 18zM7.3 12.5l2.4 1.4M7.3 15.5l2.4 1.4"/><circle cx="18" cy="15" r="4"/><circle cx="18" cy="15" r="2.2"/><circle cx="18" cy="15" r=".5"/>'),
  loupe: icon('<circle cx="10" cy="9.5" r="6"/><circle cx="10" cy="9.5" r="4.3"/><path d="M14.4 13.8 20.5 20M13.6 14.8 19.4 21.2M7.6 8.2q1-1.7 2.7-1.8"/>'),
  tape: icon('<circle cx="9.5" cy="10" r="6.5"/><circle cx="9.5" cy="10" r="1.6"/><path d="M9.5 16.5H21v3M12.5 16.5v1.6M15.3 16.5v1.6M18.1 16.5v1.6"/>'),
  ear: icon('<path d="M3.5 14.5 15 5q5 1.6 5.5 9.5L6 17.5zM15 5q-1.5 5.5 5.5 9.5M3.5 14.5q-1.5 2 .5 3.4L6 17.5"/>'),
  tracks: icon('<path d="M3.5 17.5h17v4h-17zM6.3 17.5v2M9.1 17.5v1.3M11.9 17.5v2M14.7 17.5v1.3M17.5 17.5v2"/><path d="M9 13.2q3-3.4 6 0-1.4 1.7-3 1.2-1.6.5-3-1.2z"/><ellipse cx="7.3" cy="9" rx="1.2" ry="1.8"/><ellipse cx="10.5" cy="6.6" rx="1.2" ry="1.9"/><ellipse cx="13.7" cy="6.6" rx="1.2" ry="1.9"/><ellipse cx="16.8" cy="9" rx="1.2" ry="1.8"/>'),
  camera: icon('<rect x="6" y="5" width="12" height="14" rx="1.5"/><circle cx="12" cy="12.7" r="2.7"/><path d="M8.5 8h7M6 7.5 2.5 6.7M6 16.5l-3.5.8M18 7.5l3.5-.8M18 16.5l3.5.8"/>'),
  kit: icon('<path d="M12 13.5V21M12 13.5q-6 .5-6.5-5.5 6 0 6.5 5.5zM12 11q0-6.5 6.8-7-.5 7-6.8 7zM5 21h14"/>'),
};

/**
 * The tools in the player's hands, which are empty to begin with. It starts nearly empty and grows by one slot at a time, in the order they are
 * earned, on keys 1 – 9 and then 0. Nothing is shown of what is not yet carried.
 */
export class Toolbar {
  /** Called after a different tool or option is taken up. */
  onChange: (() => void) | null = null;
  private readonly expedition: Expedition;
  private readonly bar: HTMLElement;
  private readonly label: HTMLElement;
  private readonly registry = new Map<FieldTool, Tool>();
  private readonly at = new Map<FieldTool, number>();
  private current: FieldTool | null = null;
  private shown = '';

  /** @param bar where the slots go, in front of anything already there */
  constructor(bar: HTMLElement, label: HTMLElement, expedition: Expedition) {
    this.bar = bar;
    this.label = label;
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
    if (tool && tool === this.current) this.tool!.again?.();
    else if (tool) this.select(tool);
    return !!tool;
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
    this.onChange?.();
    return true;
  }

  choose(option: string): void {
    const i = this.tool?.options?.findIndex((o) => o.id === option) ?? -1;
    if (i < 0) return;
    this.at.set(this.current!, i);
    this.render();
    this.onChange?.();
  }

  /** Brings the bar into line with what is carried. Cheap when nothing has changed. */
  sync(): void {
    const { carried } = this;
    if (this.current && !carried.includes(this.current)) this.select(null);
    if (carried.join() !== this.shown) this.render();
  }

  /** A tool has just been earned: it slides into the bar, and stays lit for a while. */
  welcome(tool: FieldTool): void {
    this.sync();
    const slot = this.bar.querySelector<HTMLElement>(`[data-tool="${tool}"]`);
    if (!slot) return;
    slot.classList.add('joined');
    setTimeout(() => slot.classList.remove('joined'), 14000);
  }

  private render(): void {
    const { carried, current } = this;
    const state = carried.join();
    if (state !== this.shown) {
      this.shown = state;
      this.bar.querySelectorAll('.slot[data-tool]').forEach((s) => s.remove());
      const html = carried.map((id, i) => {
        const tool = this.registry.get(id)!;
        const name = tool.name ?? toolRecord(id)!.name;
        return `<div class="slot" data-tool="${id}" data-slot="${i}" title="${name}"><span class="key">${(i + 1) % 10}</span><span class="glyph">${tool.glyph ?? GLYPHS[id]}</span></div>`;
      }).join('');
      this.bar.insertAdjacentHTML('afterbegin', html);
    }
    this.bar.querySelectorAll<HTMLElement>('.slot[data-tool]').forEach((s) => s.classList.toggle('active', s.dataset.tool === current));
    const tool = this.tool;
    const { option } = this;
    const name = tool ? (tool.name ?? toolRecord(tool.id)!.name) : '';
    this.label.innerHTML = option ? `<span class="muted">${name}:</span> ${option.label} <span class="muted small">· scroll or <kbd>[</kbd> <kbd>]</kbd> to change, <kbd>Q</kbd> for the next kind</span>` : name;
  }
}

/** The drawing used for a tool on cards and in the logbook. */
export const toolGlyph = (tool: string): string => GLYPHS[tool as FieldTool] ?? '';
