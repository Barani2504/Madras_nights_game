import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KEY_BINDINGS,
  formatKeyLabel,
  getAccessiblePalette,
  sanitizeKeyBindings,
} from '../accessibility';
import { MarinaAudio } from '../audio';
import {
  autosaveState,
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVE,
  DEFAULT_SETTINGS,
  deleteSlotSave,
  exportSlotJson,
  getActiveSlotId,
  hasAnySavedSlot,
  importSlotJson,
  listSaveSlots,
  loadSettings,
  loadSlotSave,
  persistSettings,
  SAVE_KEY,
  saveToSlot,
  setActiveSlotId,
} from '../save';
import { InputManager } from '../systems/input';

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

function createFakeCanvasAndWindow() {
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  const fakeWindow = {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((f) => f !== fn)
      );
    },
    dispatch: (type: string, event: unknown) => {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
  };

  const canvas = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  } as unknown as HTMLCanvasElement;

  return { fakeWindow, canvas };
}

describe('Phase 6 — Accessibility Palette & Key Rebinding', () => {
  it('provides distinct high-contrast palettes for deuteranopia, protanopia, and tritanopia', () => {
    const standard = getAccessiblePalette('none');
    const deut = getAccessiblePalette('deuteranopia');
    const prot = getAccessiblePalette('protanopia');
    const trit = getAccessiblePalette('tritanopia');

    expect(deut.enemy).not.toBe(standard.enemy);
    expect(deut.ally).not.toBe(deut.enemy);
    expect(prot.enemy).not.toBe(prot.ally);
    expect(trit.police).not.toBe(trit.enemy);
    expect(deut.sirenPrimaryHex).not.toBe(deut.sirenSecondaryHex);
  });

  it('sanitizes key bindings and formats key labels cleanly', () => {
    const sanitized = sanitizeKeyBindings({
      moveUp: 'I',
      fire: 'Spacebar',
      pause: 'Esc',
      dodge: 12345, // invalid -> falls back to default
    });

    expect(sanitized.moveUp).toBe('i');
    expect(sanitized.fire).toBe(' ');
    expect(sanitized.pause).toBe('escape');
    expect(sanitized.dodge).toBe(DEFAULT_KEY_BINDINGS.dodge);
    expect(formatKeyLabel(' ')).toBe('SPACE');
    expect(formatKeyLabel('arrowup')).toBe('↑');
    expect(formatKeyLabel('f')).toBe('F');
  });

  it('handles custom keybindings, virtual touch controls, and Gamepad API polling in InputManager', () => {
    const { fakeWindow, canvas } = createFakeCanvasAndWindow();
    const prevWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = fakeWindow;

    const onInteract = vi.fn();
    const onDodge = vi.fn();
    const onCycleRadio = vi.fn();
    const onPause = vi.fn();

    const input = new InputManager(
      canvas,
      {
        getMode: () => 'PLAYING',
        onUnlockAudio: vi.fn(),
        onTogglePause: onPause,
        onToggleMap: vi.fn(),
        onCycleRadio: onCycleRadio,
        onHorn: vi.fn(),
        onInteractOrVehicle: onInteract,
        onCycleWeapon: vi.fn(),
        onSelectWeapon: vi.fn(),
        onDodgeRoll: onDodge,
      },
      {
        ...DEFAULT_KEY_BINDINGS,
        moveUp: 'i',
        interact: 'g',
        dodge: 'v',
      }
    );

    // Custom keydown triggers rebound interact & movement
    fakeWindow.dispatch('keydown', { key: 'g', repeat: false, preventDefault: vi.fn() });
    expect(onInteract).toHaveBeenCalledTimes(1);

    fakeWindow.dispatch('keydown', { key: 'i', repeat: false, preventDefault: vi.fn() });
    expect(input.getMoveVector().y).toBe(-1);
    fakeWindow.dispatch('keyup', { key: 'i' });
    expect(input.getMoveVector().y).toBe(0);

    // Virtual touch stick + discrete pulse
    input.setVirtualStick(0.8, -0.6);
    const vMove = input.getMoveVector();
    expect(vMove.x).toBeCloseTo(0.8, 2);
    expect(vMove.y).toBeCloseTo(-0.6, 2);
    input.triggerVirtualPulse('dodge');
    expect(onDodge).toHaveBeenCalledTimes(1);
    input.setVirtualStick(0, 0);

    // Gamepad API polling (left stick, right stick aim, RT fire, RB radio)
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 }));
    buttons[5] = { pressed: true, touched: true, value: 1 }; // RB -> cycle radio
    buttons[7] = { pressed: true, touched: true, value: 0.9 }; // RT -> fire/throttle
    const mockPad = {
      id: 'Marina Test Controller',
      index: 0,
      connected: true,
      axes: [0.75, 0, 0, -1],
      buttons,
      mapping: 'standard',
      timestamp: 100,
    } as unknown as Gamepad;

    input.pollGamepad([mockPad]);
    expect(input.gamepadConnected).toBe(true);
    expect(input.isActionHeld('fire')).toBe(true);
    expect(input.getDriveInput().throttle).toBeGreaterThan(0.7);
    expect(input.getAimVector()?.y).toBeLessThan(-0.9);
    expect(onCycleRadio).toHaveBeenCalledTimes(1);

    // Edge-trigger debounce: holding RB on next frame should NOT double-trigger radio
    input.pollGamepad([mockPad]);
    expect(onCycleRadio).toHaveBeenCalledTimes(1);

    input.dispose();
    (globalThis as unknown as { window: unknown }).window = prevWindow;
  });
});

describe('Phase 6 — Multi-Slot Saves, Autosave, Migrations & Settings', () => {
  it('auto-migrates legacy single-key saves into slot_1 and supports 3 slots + autosave', () => {
    const storage = createMemoryStorage();
    // Pre-Phase-6 legacy save in SAVE_KEY
    storage.setItem(
      SAVE_KEY,
      JSON.stringify({
        money: 4800,
        missionsCompleted: ['m01_gate_open', 'm02_static_on_the_line'],
        unlockedWeapons: ['pistol'],
      })
    );

    const slots = listSaveSlots(storage);
    expect(slots).toHaveLength(4);
    expect(slots[0].slotId).toBe('slot_1');
    expect(slots[0].isEmpty).toBe(false);
    expect(slots[0].version).toBe(CURRENT_SAVE_VERSION);
    expect(slots[0].cash).toBe(4800);
    // Unversioned legacy save resets mission progress on migration to real Chennai (v2)
    expect(slots[0].completedMissions).toBe(0);
    expect(slots[1].isEmpty).toBe(true);

    // Save distinct campaign to slot_2 and autosave
    saveToSlot(
      'slot_2',
      {
        ...DEFAULT_SAVE,
        cash: 12500,
        completedMissionIds: ['m01_gate_open', 'm02_static_on_the_line', 'm03_maharaja_offer'],
        currentMissionIndex: 3,
      },
      storage
    );
    autosaveState({ ...DEFAULT_SAVE, cash: 9999 }, storage);
    setActiveSlotId('slot_2', storage);

    expect(getActiveSlotId(storage)).toBe('slot_2');
    expect(loadSlotSave('slot_2', storage).cash).toBe(12500);
    expect(loadSlotSave('autosave', storage).cash).toBe(9999);
    expect(hasAnySavedSlot(storage)).toBe(true);

    // Export and import JSON into slot_3
    const exported = exportSlotJson('slot_2', storage);
    const imported = importSlotJson('slot_3', exported, storage);
    expect(imported).not.toBeNull();
    expect(imported?.cash).toBe(12500);
    expect(loadSlotSave('slot_3', storage).completedMissionIds).toHaveLength(3);

    // Reject corrupted JSON import safely
    expect(importSlotJson('slot_3', '{not valid json', storage)).toBeNull();

    // Delete slot_2 cleanly
    deleteSlotSave('slot_2', storage);
    const afterDelete = listSaveSlots(storage);
    expect(afterDelete.find((s) => s.slotId === 'slot_2')?.isEmpty).toBe(true);
  });

  it('persists and clamps Phase 6 volume sliders, accessibility flags, and keybindings', () => {
    const storage = createMemoryStorage();
    persistSettings(
      {
        ...DEFAULT_SETTINGS,
        masterVolume: 0.65,
        musicVolume: 0.4,
        sfxVolume: 1.5, // should clamp to 1.0
        radioVolume: -0.2, // should clamp to 0.0
        screenShake: false,
        reducedFlashing: true,
        colorblindMode: 'deuteranopia',
        touchControls: 'on',
        keyBindings: { ...DEFAULT_KEY_BINDINGS, interact: 'e' },
      },
      storage
    );

    const loaded = loadSettings(storage);
    expect(loaded.masterVolume).toBe(0.65);
    expect(loaded.musicVolume).toBe(0.4);
    expect(loaded.sfxVolume).toBe(1);
    expect(loaded.radioVolume).toBe(0);
    expect(loaded.screenShake).toBe(false);
    expect(loaded.reducedFlashing).toBe(true);
    expect(loaded.colorblindMode).toBe('deuteranopia');
    expect(loaded.touchControls).toBe('on');
    expect(loaded.keyBindings?.interact).toBe('e');
  });

  it('clamps and tracks master/music/sfx/radio volumes in MarinaAudio', () => {
    const audio = new MarinaAudio();
    audio.setVolumes({ master: 0.5, music: 0.25, sfx: 2.0, radio: -1 });
    expect(audio.getVolumes()).toEqual({
      master: 0.5,
      music: 0.25,
      sfx: 1,
      radio: 0,
    });
    audio.dispose();
  });
});
