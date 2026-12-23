const SAVE_KEY = 'canopy.save.v3';
/** A save that could not be read is copied here before the next autosave takes its place. */
const DAMAGED_KEY = 'canopy.save.damaged';
const TUTORIAL_KEY = 'canopy.tutorialDone.fp';
const TUTORIAL_STEP_KEY = 'canopy.tutorialStep';
const SETTINGS_KEY = 'canopy.settings';
const HINTS_KEY = 'canopy.hints';
const shownHints = new Set<string>();

export interface ExpeditionSave {
  sim: string;
  player: { x: number; z: number; yaw: number; pitch: number };
  phase: number;
  /** Logbook, cases, tools and places (see nature/Expedition). */
  field?: string;
  /** Where the light camp stands; null or missing while it is packed (see nature/Campsite). */
  camp?: { x: number; z: number; yaw: number } | null;
  /** Bearings, lessons and the state of the compass (see nature/Wayfinding). */
  wayfinding?: string;
  /** Trail cameras, their cards and the album (see nature/TrailCamBook). */
  trailcam?: string;
  /** What the player has pencilled on the paper map (see ui/map/MapNotes). */
  map?: string;
  /** Where the field book lies open, and what in it has been looked at (see ui/book). */
  book?: string;
  /** Weather signs noticed (see ui/Almanac). */
  signs?: string;
  /** The great moments witnessed, and when each last came (see nature/Wonders). */
  wonders?: string;
}

export interface Settings {
  sensitivity: number;
  volume: number;
  quality: 'low' | 'medium' | 'high';
  /** Guided shows directions on screen; orienteering leaves them to the compass, the sun and the player. */
  wayfinding: 'orienteering' | 'guided';
}

const DEFAULT_SETTINGS: Settings = { sensitivity: 1, volume: 0.8, quality: 'medium', wayfinding: 'orienteering' };

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const SaveStore = {
  hasSave(): boolean {
    return !!storage()?.getItem(SAVE_KEY);
  },
  read(): ExpeditionSave | null {
    try {
      const raw = storage()?.getItem(SAVE_KEY);
      return raw ? (JSON.parse(raw) as ExpeditionSave) : null;
    } catch {
      return null;
    }
  },
  /** Whether the notes in a save, not only the valley, can be made out. */
  legible(save: ExpeditionSave | null): boolean {
    try {
      const field = save?.field ? (JSON.parse(save.field) as { logbook?: string }) : {};
      if (field?.logbook) JSON.parse(field.logbook);
      return !!save && !!field;
    } catch {
      return false;
    }
  },
  /** Copies the stored save out of the way of the next one. */
  setAside(): boolean {
    try {
      const raw = storage()?.getItem(SAVE_KEY);
      if (!raw) return false;
      storage()?.setItem(DAMAGED_KEY, raw);
      return true;
    } catch {
      return false;
    }
  },
  write(save: ExpeditionSave): boolean {
    try {
      storage()?.setItem(SAVE_KEY, JSON.stringify(save));
      return true;
    } catch {
      return false;
    }
  },
  get tutorialDone(): boolean {
    return storage()?.getItem(TUTORIAL_KEY) === '1';
  },
  set tutorialDone(done: boolean) {
    if (done) storage()?.setItem(TUTORIAL_KEY, '1');
    else storage()?.removeItem(TUTORIAL_KEY);
  },
  /** Step the opening lessons had reached, or null if none are under way. */
  get tutorialStep(): number | null {
    const at = Number.parseInt(storage()?.getItem(TUTORIAL_STEP_KEY) ?? '', 10);
    return at >= 0 ? at : null;
  },
  set tutorialStep(at: number | null) {
    if (at === null) storage()?.removeItem(TUTORIAL_STEP_KEY);
    else storage()?.setItem(TUTORIAL_STEP_KEY, String(at));
  },
  /** Whether a one-time hint is still to be shown; asking marks it as shown. */
  firstTime(hint: string): boolean {
    try {
      for (const h of JSON.parse(storage()?.getItem(HINTS_KEY) ?? '[]') as string[]) shownHints.add(h);
    } catch {
      // Unreadable: rely on this session's memory.
    }
    if (shownHints.has(hint)) return false;
    shownHints.add(hint);
    try {
      storage()?.setItem(HINTS_KEY, JSON.stringify([...shownHints]));
    } catch {
      // Storage full or blocked; the hint may return next session.
    }
    return true;
  },
  get settings(): Settings {
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? '{}') };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  },
  set settings(s: Settings) {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(s));
  },
};
