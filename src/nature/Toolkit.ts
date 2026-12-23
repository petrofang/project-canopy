/**
 * The ten tools of the trade, in the order a naturalist might come by them. Each is earned from one site and
 * needed at the next, so the toolbar fills as the valley opens. Pure data and rules; src/ui/Toolbar.ts shows them.
 */
import toolsData from '../data/tools.json';
import type { FieldTool } from './Field';
import type { GameMode } from '../sim/Types';

export interface ToolRecord {
  id: FieldTool;
  name: string;
  /** A name short enough for the label under it in the pack. */
  short: string;
  /** What it is for, in one plain line. */
  what: string;
  /** What E does with it in hand. */
  use: string;
  /** What it is and how to use it. */
  gives: string;
  /** What it lets a person notice. */
  notice: string;
}

export const TOOLS = toolsData.tools as readonly ToolRecord[];
export const toolRecord = (id: string): ToolRecord | undefined => TOOLS.find((t) => t.id === id);
export const isTool = (id: string): id is FieldTool => !!toolRecord(id);

/** What the player sets out with. The sandbox keeps nothing back. */
export function startingTools(mode: GameMode = 'naturalist'): FieldTool[] {
  const { start } = toolsData;
  return (mode === 'naturalist' ? start.naturalist : mode === 'expedition' || mode === 'campaign' ? start.expedition : start.sandbox) as FieldTool[];
}
