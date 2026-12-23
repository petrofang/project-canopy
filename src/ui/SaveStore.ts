const SAVE_KEY = 'canopy.save.v3';
const TUTORIAL_KEY = 'canopy.tutorialDone.fp';
const SETTINGS_KEY = 'canopy.settings';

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
