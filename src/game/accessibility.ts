import { ColorblindMode, ControlAction, KeyBindings } from './types';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  moveUp: 'w',
  moveDown: 's',
  moveLeft: 'a',
  moveRight: 'd',
  interact: 'f',
  fire: ' ',
  sprint: 'shift',
  dodge: 'c',
  handbrake: ' ',
  weaponNext: 'q',
  radioNext: 'r',
  horn: 'h',
  pause: 'escape',
  map: 'm',
};

export const CONTROL_ACTION_ORDER: readonly ControlAction[] = [
  'moveUp',
  'moveDown',
  'moveLeft',
  'moveRight',
  'interact',
  'fire',
  'sprint',
  'dodge',
  'handbrake',
  'weaponNext',
  'radioNext',
  'horn',
  'map',
  'pause',
];

export const CONTROL_ACTION_LABELS: Record<ControlAction, { label: string; hint: string }> = {
  moveUp: { label: 'Move Up / Accelerate', hint: 'Walk north or throttle vehicle' },
  moveDown: { label: 'Move Down / Brake', hint: 'Walk south or brake / reverse' },
  moveLeft: { label: 'Move Left / Steer Left', hint: 'Walk west or turn left' },
  moveRight: { label: 'Move Right / Steer Right', hint: 'Walk east or turn right' },
  interact: { label: 'Interact / Enter Vehicle', hint: 'Enter/exit cars, boats, shops & objectives' },
  fire: { label: 'Attack / Fire (Keyboard)', hint: 'Also Left Mouse Button' },
  sprint: { label: 'Sprint', hint: 'Run faster on foot' },
  dodge: { label: 'Dodge Roll', hint: 'Also Right Mouse Button' },
  handbrake: { label: 'Handbrake / Drift', hint: 'Tight drift turns while driving' },
  weaponNext: { label: 'Cycle Weapon', hint: 'Also Mouse Wheel / keys 1–7' },
  radioNext: { label: 'Switch Radio Station', hint: 'Cycle FM stations' },
  horn: { label: 'Vehicle Horn', hint: 'Honk while driving' },
  map: { label: 'City Map', hint: 'Open full Marina GPS map' },
  pause: { label: 'Pause / Menu', hint: 'Open pause & mission log' },
};

export function normalizeKeyName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === 'spacebar' || lower === 'space') return ' ';
  if (lower === 'esc') return 'escape';
  return lower;
}

export function formatKeyLabel(key: string): string {
  const k = normalizeKeyName(key);
  if (k === ' ') return 'SPACE';
  if (k === 'escape') return 'ESC';
  if (k === 'shift') return 'SHIFT';
  if (k === 'control') return 'CTRL';
  if (k === 'arrowup') return '↑';
  if (k === 'arrowdown') return '↓';
  if (k === 'arrowleft') return '←';
  if (k === 'arrowright') return '→';
  if (k === 'enter') return 'ENTER';
  if (k === 'tab') return 'TAB';
  return k.length === 1 ? k.toUpperCase() : k.toUpperCase();
}

export function sanitizeKeyBindings(raw: unknown): KeyBindings {
  const result: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  if (!raw || typeof raw !== 'object') return result;
  const rec = raw as Record<string, unknown>;
  for (const action of CONTROL_ACTION_ORDER) {
    const val = rec[action];
    if (typeof val === 'string' && val.length > 0 && val.length <= 16) {
      result[action] = normalizeKeyName(val);
    }
  }
  return result;
}

export interface AccessiblePalette {
  health: string;
  healthLow: string;
  armour: string;
  enemy: string;
  police: string;
  ally: string;
  target: string;
  waypointMission: string;
  waypointCustom: string;
  gold: string;
  stealthSafe: string;
  stealthWarn: string;
  stealthAlert: string;
  sirenPrimaryHex: number;
  sirenSecondaryHex: number;
  sirenPrimaryRgba: string;
  sirenSecondaryRgba: string;
  wantedSteady: string;
}

export const COLORBLIND_LABELS: Record<ColorblindMode, { label: string; desc: string }> = {
  none: { label: 'Standard', desc: 'Original Neon Monsoon 1987 palette' },
  deuteranopia: { label: 'Deuteranopia', desc: 'Red-green safe (amber / cobalt / magenta contrast)' },
  protanopia: { label: 'Protanopia', desc: 'Red-weak safe (gold / cyan / violet contrast)' },
  tritanopia: { label: 'Tritanopia', desc: 'Blue-yellow safe (coral / teal / ivory contrast)' },
};

const PALETTES: Record<ColorblindMode, AccessiblePalette> = {
  none: {
    health: '#ff2e88',
    healthLow: '#ff3b5c',
    armour: '#00e5ff',
    enemy: '#ff2e88',
    police: '#38bdf8',
    ally: '#10b981',
    target: '#ffd166',
    waypointMission: '#00e5ff',
    waypointCustom: '#ffd166',
    gold: '#ffd166',
    stealthSafe: '#00e5ff',
    stealthWarn: '#ffd166',
    stealthAlert: '#ff2e88',
    sirenPrimaryHex: 0xff2850,
    sirenSecondaryHex: 0x1eafff,
    sirenPrimaryRgba: 'rgba(255,40,80,0.34)',
    sirenSecondaryRgba: 'rgba(30,175,255,0.34)',
    wantedSteady: '#ffd166',
  },
  deuteranopia: {
    // Okabe-Ito inspired high-contrast blue / orange / sky / white-gold (no red-green confusion)
    health: '#e69f00',
    healthLow: '#d55e00',
    armour: '#56b4e9',
    enemy: '#d55e00',
    police: '#56b4e9',
    ally: '#f0e442',
    target: '#ffffff',
    waypointMission: '#56b4e9',
    waypointCustom: '#f0e442',
    gold: '#f0e442',
    stealthSafe: '#56b4e9',
    stealthWarn: '#f0e442',
    stealthAlert: '#d55e00',
    sirenPrimaryHex: 0xe69f00,
    sirenSecondaryHex: 0x56b4e9,
    sirenPrimaryRgba: 'rgba(230,159,0,0.34)',
    sirenSecondaryRgba: 'rgba(86,180,233,0.34)',
    wantedSteady: '#f0e442',
  },
  protanopia: {
    // High-contrast gold / cyan / indigo-violet / ivory
    health: '#f5b800',
    healthLow: '#ff8c00',
    armour: '#00d4ff',
    enemy: '#ff8c00',
    police: '#38bdf8',
    ally: '#a78bfa',
    target: '#fef08a',
    waypointMission: '#00d4ff',
    waypointCustom: '#fef08a',
    gold: '#fef08a',
    stealthSafe: '#00d4ff',
    stealthWarn: '#fef08a',
    stealthAlert: '#ff8c00',
    sirenPrimaryHex: 0xf5b800,
    sirenSecondaryHex: 0x38bdf8,
    sirenPrimaryRgba: 'rgba(245,184,0,0.34)',
    sirenSecondaryRgba: 'rgba(56,189,248,0.34)',
    wantedSteady: '#fef08a',
  },
  tritanopia: {
    // High-contrast vermilion-pink / bright cyan-teal / ivory (no blue-yellow confusion)
    health: '#ff4d6d',
    healthLow: '#ff1f4b',
    armour: '#2dd4bf',
    enemy: '#ff4d6d',
    police: '#2dd4bf',
    ally: '#f8fafc',
    target: '#fda4af',
    waypointMission: '#2dd4bf',
    waypointCustom: '#fda4af',
    gold: '#f8fafc',
    stealthSafe: '#2dd4bf',
    stealthWarn: '#fda4af',
    stealthAlert: '#ff1f4b',
    sirenPrimaryHex: 0xff4d6d,
    sirenSecondaryHex: 0x2dd4bf,
    sirenPrimaryRgba: 'rgba(255,77,109,0.34)',
    sirenSecondaryRgba: 'rgba(45,212,191,0.34)',
    wantedSteady: '#fda4af',
  },
};

export function getAccessiblePalette(mode: ColorblindMode | undefined): AccessiblePalette {
  return PALETTES[mode ?? 'none'] ?? PALETTES.none;
}
