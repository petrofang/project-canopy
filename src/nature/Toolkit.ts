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
  /** What it is and how to use it. */
  gives: string;
  /** What it lets a person notice. */
  notice: string;
  /** A system that must exist before anybody is handed this tool. Remove it from tools.json once it does. */
  awaits?: string;
}

const ALL = toolsData.tools as ToolRecord[];
/** The tools that work in this version of the game. */
export const TOOLS: readonly ToolRecord[] = ALL.filter((t) => !t.awaits);
export const isLive = (id: string): id is FieldTool => TOOLS.some((t) => t.id === id);
export const toolRecord = (id: string): ToolRecord | undefined => ALL.find((t) => t.id === id);

/** What the player sets out with. The sandbox keeps nothing back. */
export function startingTools(mode: GameMode = 'naturalist'): FieldTool[] {
  const { start } = toolsData;
  return (mode === 'naturalist' ? start.naturalist : mode === 'expedition' || mode === 'campaign' ? start.expedition : start.sandbox).filter(isLive);
}
