const SAVE_KEY = 'canopy.save.v2';
const TUTORIAL_KEY = 'canopy.tutorialDone';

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
  read(): string | null {
    return storage()?.getItem(SAVE_KEY) ?? null;
  },
  write(json: string): boolean {
    try {
      storage()?.setItem(SAVE_KEY, json);
      return true;
    } catch {
      return false;
    }
  },
  clear(): void {
    storage()?.removeItem(SAVE_KEY);
  },
  get tutorialDone(): boolean {
    return storage()?.getItem(TUTORIAL_KEY) === '1';
  },
  set tutorialDone(done: boolean) {
    if (done) storage()?.setItem(TUTORIAL_KEY, '1');
    else storage()?.removeItem(TUTORIAL_KEY);
  },
};
