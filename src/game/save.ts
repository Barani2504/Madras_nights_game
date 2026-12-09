import { GameSettings, SaveState } from './types';

const SAVE_KEY = 'marina_nights_save_v1';
const SETTINGS_KEY = 'marina_nights_settings_v1';

export const DEFAULT_SAVE: SaveState = {
  cash: 150,
  completedMissionIds: [],
  currentMissionIndex: 0,
  unlockedWeapons: ['fists'],
  collectedReels: [],
  completedJumps: [],
  respect: 0,
};

export const DEFAULT_SETTINGS: GameSettings = {
  crtScanlines: false,
  rainIntensity: 'monsoon',
  muted: false,
  radioEnabled: true,
  sandboxUnlockAll: false,
};

export function loadSaveState(): SaveState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      completedMissionIds: Array.isArray(parsed.completedMissionIds) ? parsed.completedMissionIds : [],
      unlockedWeapons: Array.isArray(parsed.unlockedWeapons) && parsed.unlockedWeapons.length > 0
        ? parsed.unlockedWeapons
        : ['fists'],
      collectedReels: Array.isArray(parsed.collectedReels) ? parsed.collectedReels : [],
      completedJumps: Array.isArray(parsed.completedJumps) ? parsed.completedJumps : [],
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function hasSavedProgress(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    return (parsed.completedMissionIds?.length ?? 0) > 0 || (parsed.cash ?? 0) > 150;
  } catch {
    return false;
  }
}

export function persistSaveState(state: SaveState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function resetSaveState(): SaveState {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
  return { ...DEFAULT_SAVE };
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function persistSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
