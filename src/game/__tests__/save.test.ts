import { describe, expect, it } from 'vitest';
import { SeededRng } from '../rng';
import {
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVE,
  hasSavedProgress,
  loadSaveState,
  migrateSaveState,
  persistSaveState,
  resetSaveState,
} from '../save';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('Save & Migration System', () => {
  it('migrates legacy v0/v1 saves with aliased fields and missing version', () => {
    const legacyRaw = {
      money: 2450,
      missionsCompleted: ['m01_gate_open', 'm02_static_on_the_line', 'm01_gate_open'],
      unlockedWeapons: ['pistol', 'invalid_laser'],
      collectedReels: ['reel_1', 'reel_1'],
    };

    const migrated = migrateSaveState(legacyRaw);
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.cash).toBe(2450);
    // Legacy unversioned saves reset mission progress on migration to real Chennai (v2)
    expect(migrated.completedMissionIds).toEqual([]);
    expect(migrated.currentMissionIndex).toBe(0);
    expect(migrated.district).toBe('marina');
    expect(migrated.unlockedWeapons).toEqual(['fists', 'pistol']);
    expect(migrated.collectedReels).toEqual(['reel_1']);
    expect(migrated.respect).toBe(100);
  });

  it('recovers gracefully from corrupted or negative save values', () => {
    const corrupted = {
      version: CURRENT_SAVE_VERSION,
      cash: -999,
      currentMissionIndex: 999,
      unlockedWeapons: [],
      epilogueChoice: 'bogus_choice',
    };

    const migrated = migrateSaveState(corrupted);
    expect(migrated.cash).toBe(0);
    expect(migrated.currentMissionIndex).toBe(24);
    expect(migrated.unlockedWeapons).toEqual(['fists']);
    expect(migrated.epilogueChoice).toBeUndefined();

    expect(migrateSaveState(null)).toEqual(DEFAULT_SAVE);
  });

  it('persists, loads, detects progress, and resets via Storage interface', () => {
    const storage = createMemoryStorage();
    expect(hasSavedProgress(storage)).toBe(false);

    persistSaveState(
      {
        ...DEFAULT_SAVE,
        cash: 3200,
        completedMissionIds: ['m01_gate_open'],
        currentMissionIndex: 1,
        epilogueChoice: 'stay_rebuild',
      },
      storage
    );

    expect(hasSavedProgress(storage)).toBe(true);
    const loaded = loadSaveState(storage);
    expect(loaded.version).toBe(CURRENT_SAVE_VERSION);
    expect(loaded.cash).toBe(3200);
    expect(loaded.epilogueChoice).toBe('stay_rebuild');

    const fresh = resetSaveState(storage);
    expect(fresh).toEqual(DEFAULT_SAVE);
    expect(hasSavedProgress(storage)).toBe(false);
  });
});

describe('SeededRng', () => {
  it('produces identical deterministic sequences for identical seeds', () => {
    const a = new SeededRng(19870815);
    const b = new SeededRng(19870815);

    const seqA = Array.from({ length: 12 }, () => a.next());
    const seqB = Array.from({ length: 12 }, () => b.next());
    expect(seqA).toEqual(seqB);

    a.reset();
    expect(a.next()).toBe(seqA[0]);
  });
});
