import { DEFAULT_KEY_BINDINGS, sanitizeKeyBindings } from './accessibility';
import {
  ColorblindMode,
  DistrictId,
  GameSettings,
  GraphicsEffectToggles,
  KaiOutfitId,
  QualityPreset,
  SaveSlotId,
  SaveSlotMetadata,
  SaveState,
  TouchControlsMode,
  VehicleKind,
  ViceCameraPreset,
  WeaponId,
} from './types';
import { DEFAULT_PLAYER_STATS } from './systems/statsAndAppearance';
import { chennaiLatLonToMacroWorld } from './world/worldCoords';

export const SAVE_KEY = 'marina_nights_save_v1';
export const SAVE_SLOT_PREFIX = 'marina_nights_slot_v3_';
export const ACTIVE_SLOT_KEY = 'marina_nights_active_slot_v3';
export const SETTINGS_KEY = 'marina_nights_settings_v1';
export const CURRENT_SAVE_VERSION = 4;
export const CURRENT_SETTINGS_VERSION = 2;

const LEGACY_DISTRICT_TO_CHENNAI: Record<
  string,
  { id: DistrictId; lat: number; lon: number }
> = {
  harbour_row: { id: 'george_town', lat: 13.0955, lon: 80.2835 },
  old_town: { id: 'mylapore', lat: 13.0338, lon: 80.2699 },
  film_street: { id: 't_nagar', lat: 13.0418, lon: 80.2341 },
  marina_hills: { id: 'marina', lat: 13.0500, lon: 80.2824 },
};

/**
 * One-time migration from invented legacy marina grid saves (unversioned or old 4-district IDs)
 * to Greater Chennai real coordinates (`version = 2`). Preserves cash, weapons, outfits, and
 * stored vehicles while resetting legacy mission progress and dropping player at district centre.
 */
export function migrateLegacySaveToChennai(save: SaveState & { district?: string }): SaveState {
  const mapped = save.district ? LEGACY_DISTRICT_TO_CHENNAI[save.district] : undefined;
  const fallbackPt = chennaiLatLonToMacroWorld(13.0500, 80.2824);
  const pt = mapped ? chennaiLatLonToMacroWorld(mapped.lat, mapped.lon) : fallbackPt;
  return {
    ...save,
    version: CURRENT_SAVE_VERSION,
    district: mapped ? mapped.id : 'marina',
    playerX: pt.x,
    playerZ: pt.z,
    completedMissionIds: [],
    currentMissionIndex: 0,
    unlockedRegions: save.unlockedRegions ?? ['marina_mylapore'],
    unlockAllRegionsCheat: Boolean(save.unlockAllRegionsCheat),
    discoveredFastTravelIds: save.discoveredFastTravelIds ?? ['ft_auto_marina', 'ft_auto_mylapore'],
  };
}

export const SAVE_SLOTS: readonly SaveSlotId[] = ['slot_1', 'slot_2', 'slot_3', 'autosave'];
export const MANUAL_SAVE_SLOTS: readonly SaveSlotId[] = ['slot_1', 'slot_2', 'slot_3'];

export const SAVE_SLOT_LABELS: Record<SaveSlotId, string> = {
  slot_1: 'Slot 1',
  slot_2: 'Slot 2',
  slot_3: 'Slot 3',
  autosave: 'Autosave',
};

export interface SaveEnvelope {
  version: number;
  slotId: SaveSlotId;
  savedAt: string;
  label: string;
  data: SaveState;
}

const VALID_WEAPONS: readonly WeaponId[] = [
  'fists',
  'pipe',
  'pistol',
  'smg',
  'shotgun',
  'molotov',
  'grenade',
];
const VALID_OUTFITS: readonly KaiOutfitId[] = ['kai', 'kai_pink', 'kai_amber', 'kai_stealth'];
const VALID_VEHICLES: readonly VehicleKind[] = [
  'rusty_sedan',
  'auto_rickshaw',
  'taxi',
  'sports_coupe',
  'police_cruiser',
  'armoured_van',
  'scooter',
  'gold_truck',
  'speedboat',
];

export const DEFAULT_SAVE: SaveState = {
  version: CURRENT_SAVE_VERSION,
  cash: 150,
  completedMissionIds: [],
  completedSideIds: [],
  goldMedalMissionIds: [],
  currentMissionIndex: 0,
  unlockedWeapons: ['fists'],
  collectedReels: [],
  completedJumps: [],
  respect: 0,
  storedVehicles: ['rusty_sedan'],
  ownedOutfits: ['kai'],
  equippedOutfit: 'kai',
  gamePeriod: '1987',
  unlockedRegions: ['marina_mylapore'],
  unlockAllRegionsCheat: false,
  discoveredFastTravelIds: ['ft_auto_marina', 'ft_auto_mylapore'],
  playerStats: { ...DEFAULT_PLAYER_STATS },
  hairstyleId: 'classic_side_part',
  ownedPropertyIds: [],
  capturedTurfIds: [],
  collectibleIds: [],
  completedSchools: [],
};

export const DEFAULT_SETTINGS: GameSettings = {
  settingsVersion: CURRENT_SETTINGS_VERSION,
  crtScanlines: false,
  rainIntensity: 'monsoon',
  muted: false,
  radioEnabled: true,
  sandboxUnlockAll: false,
  cameraMode: 'third_person',
  cameraPreset: 'chase_close',
  cameraShoulderOffset: 'right',
  qualityPreset: 'auto',
  graphicsEffects: {},
  locale: 'en',
  subtitlesEnabled: true,
  subtitleSize: 'normal',
  textSpeed: 'normal',
  masterVolume: 0.85,
  musicVolume: 0.75,
  sfxVolume: 0.9,
  radioVolume: 0.8,
  screenShake: true,
  colorblindMode: 'none',
  reducedFlashing: false,
  touchControls: 'auto',
  gamePeriod: '1987',
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

function sanitizeWeapons(raw: unknown): WeaponId[] {
  if (!Array.isArray(raw)) return ['fists'];
  const valid = raw.filter(
    (w): w is WeaponId => typeof w === 'string' && VALID_WEAPONS.includes(w as WeaponId)
  );
  if (!valid.includes('fists')) valid.unshift('fists');
  return Array.from(new Set(valid));
}

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter((item): item is string => typeof item === 'string')));
}

function clampUnit(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, Math.round(val * 100) / 100));
}

/**
 * Migrates legacy (v0/v1/v2/unversioned) or partially corrupted save objects to CURRENT_SAVE_VERSION (v3).
 * Also unwraps SaveEnvelope objects seamlessly if passed directly.
 */
export function migrateSaveState(raw: unknown): SaveState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SAVE, unlockedWeapons: [...DEFAULT_SAVE.unlockedWeapons] };
  }

  let record = raw as Record<string, unknown>;
  // Unwrap v3 SaveEnvelope if provided directly
  if (record.data && typeof record.data === 'object' && 'slotId' in record) {
    record = record.data as Record<string, unknown>;
  }

  const rawVersion = typeof record.version === 'number' ? record.version : 1;

  // Legacy v0/v1 compatibility: support old field aliases like `money` or `missionsCompleted`
  const cashSource =
    typeof record.cash === 'number'
      ? record.cash
      : typeof record.money === 'number'
        ? record.money
        : DEFAULT_SAVE.cash;
  const cash = Number.isFinite(cashSource) ? Math.max(0, Math.floor(cashSource)) : DEFAULT_SAVE.cash;

  const completedMissionIds = sanitizeStringArray(
    record.completedMissionIds ?? record.missionsCompleted
  );
  const completedSideIds = sanitizeStringArray(record.completedSideIds);
  const goldMedalMissionIds = sanitizeStringArray(record.goldMedalMissionIds);

  // Clamp mission index within 0..24 and sync forward if legacy save has completed missions
  const rawIndex =
    typeof record.currentMissionIndex === 'number' && Number.isFinite(record.currentMissionIndex)
      ? Math.floor(record.currentMissionIndex)
      : completedMissionIds.length;
  const currentMissionIndex = Math.max(0, Math.min(24, rawIndex));

  const unlockedWeapons = sanitizeWeapons(record.unlockedWeapons);
  const collectedReels = sanitizeStringArray(record.collectedReels);
  const completedJumps = sanitizeStringArray(record.completedJumps);

  const respectSource =
    typeof record.respect === 'number' && Number.isFinite(record.respect)
      ? Math.max(0, Math.floor(record.respect))
      : rawVersion < 2
        ? completedMissionIds.length * 50
        : 0;

  const storedVehicles: VehicleKind[] = Array.isArray(record.storedVehicles)
    ? record.storedVehicles
        .filter((v): v is VehicleKind => typeof v === 'string' && VALID_VEHICLES.includes(v as VehicleKind))
        .slice(0, 4)
    : ['rusty_sedan'];

  const ownedOutfitsRaw: KaiOutfitId[] = Array.isArray(record.ownedOutfits)
    ? record.ownedOutfits.filter(
        (o): o is KaiOutfitId => typeof o === 'string' && VALID_OUTFITS.includes(o as KaiOutfitId)
      )
    : ['kai'];
  if (!ownedOutfitsRaw.includes('kai')) ownedOutfitsRaw.unshift('kai');
  const ownedOutfits = Array.from(new Set(ownedOutfitsRaw));

  const equippedOutfit: KaiOutfitId =
    typeof record.equippedOutfit === 'string' && ownedOutfits.includes(record.equippedOutfit as KaiOutfitId)
      ? (record.equippedOutfit as KaiOutfitId)
      : 'kai';

  const epilogueChoice =
    record.epilogueChoice === 'drive_out' || record.epilogueChoice === 'stay_rebuild'
      ? record.epilogueChoice
      : undefined;

  const baseSave: SaveState = {
    version: typeof record.version === 'number' ? record.version : CURRENT_SAVE_VERSION,
    cash,
    completedMissionIds,
    completedSideIds,
    goldMedalMissionIds,
    currentMissionIndex,
    unlockedWeapons,
    collectedReels,
    completedJumps,
    respect: respectSource,
    storedVehicles,
    ownedOutfits,
    equippedOutfit,
    ...(typeof record.district === 'string' ? { district: record.district as DistrictId } : {}),
    ...(typeof record.playerX === 'number' && Number.isFinite(record.playerX) ? { playerX: record.playerX } : {}),
    ...(typeof record.playerZ === 'number' && Number.isFinite(record.playerZ) ? { playerZ: record.playerZ } : {}),
    ...(epilogueChoice ? { epilogueChoice } : {}),
    gamePeriod: record.gamePeriod === '2026' ? '2026' : '1987',
    ...(Array.isArray(record.unlockedSafehouses)
      ? { unlockedSafehouses: sanitizeStringArray(record.unlockedSafehouses) }
      : {}),
    ...(Array.isArray(record.completedStoryActs)
      ? { completedStoryActs: sanitizeStringArray(record.completedStoryActs) }
      : {}),
    unlockedRegions: Array.isArray(record.unlockedRegions)
      ? Array.from(new Set(['marina_mylapore', ...sanitizeStringArray(record.unlockedRegions)]))
      : ['marina_mylapore'],
    unlockAllRegionsCheat: Boolean(record.unlockAllRegionsCheat),
    discoveredFastTravelIds: Array.isArray(record.discoveredFastTravelIds)
      ? sanitizeStringArray(record.discoveredFastTravelIds)
      : ['ft_auto_marina', 'ft_auto_mylapore'],
    playerStats:
      record.playerStats && typeof record.playerStats === 'object'
        ? {
            fitness: Number((record.playerStats as Record<string, unknown>).fitness ?? DEFAULT_PLAYER_STATS.fitness),
            muscle: Number((record.playerStats as Record<string, unknown>).muscle ?? DEFAULT_PLAYER_STATS.muscle),
            stamina: Number((record.playerStats as Record<string, unknown>).stamina ?? DEFAULT_PLAYER_STATS.stamina),
            drivingSkill: Number((record.playerStats as Record<string, unknown>).drivingSkill ?? DEFAULT_PLAYER_STATS.drivingSkill),
            weaponSkill: Number((record.playerStats as Record<string, unknown>).weaponSkill ?? DEFAULT_PLAYER_STATS.weaponSkill),
            respect: Number((record.playerStats as Record<string, unknown>).respect ?? DEFAULT_PLAYER_STATS.respect),
          }
        : { ...DEFAULT_PLAYER_STATS },
    hairstyleId: typeof record.hairstyleId === 'string' ? record.hairstyleId : 'classic_side_part',
    ownedPropertyIds: Array.isArray(record.ownedPropertyIds) ? sanitizeStringArray(record.ownedPropertyIds) : [],
    capturedTurfIds: Array.isArray(record.capturedTurfIds) ? sanitizeStringArray(record.capturedTurfIds) : [],
    collectibleIds: Array.isArray(record.collectibleIds) ? sanitizeStringArray(record.collectibleIds) : [],
    completedSchools: Array.isArray(record.completedSchools) ? sanitizeStringArray(record.completedSchools) : [],
    ...(record.bestRaceTimesSec && typeof record.bestRaceTimesSec === 'object'
      ? {
          bestRaceTimesSec: Object.fromEntries(
            Object.entries(record.bestRaceTimesSec as Record<string, unknown>).filter(
              (pair): pair is [string, number] =>
                typeof pair[1] === 'number' && Number.isFinite(pair[1]) && pair[1] > 0
            )
          ),
        }
      : {}),
  };

  if (
    record.version === undefined ||
    (typeof record.version === 'number' && record.version < 2) ||
    (typeof record.district === 'string' && record.district in LEGACY_DISTRICT_TO_CHENNAI)
  ) {
    return migrateLegacySaveToChennai(baseSave);
  }
  return { ...baseSave, version: CURRENT_SAVE_VERSION };
}

export function migrateSaveEnvelope(raw: unknown, slotId: SaveSlotId): SaveEnvelope | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const data = migrateSaveState('data' in rec && rec.data ? rec.data : rec);
  const savedAt =
    typeof rec.savedAt === 'string' && !Number.isNaN(Date.parse(rec.savedAt))
      ? rec.savedAt
      : new Date().toISOString();
  const label =
    typeof rec.label === 'string' && rec.label.trim().length > 0
      ? rec.label.trim().slice(0, 40)
      : SAVE_SLOT_LABELS[slotId];

  return {
    version: CURRENT_SAVE_VERSION,
    slotId,
    savedAt,
    label,
    data,
  };
}

export interface CompletionStats {
  totalPct: number;
  storyDone: number;
  storyTotal: number;
  sideDone: number;
  sideTotal: number;
  reelsDone: number;
  reelsTotal: number;
  jumpsDone: number;
  jumpsTotal: number;
  goldDone: number;
  goldTotal: number;
}

export function computeCompletionStats(
  save: SaveState,
  totals?: {
    storyTotal?: number;
    sideTotal?: number;
    reelsTotal?: number;
    jumpsTotal?: number;
    goldTotal?: number;
  }
): CompletionStats {
  const storyTotal = totals?.storyTotal ?? 25;
  const sideTotal = totals?.sideTotal ?? 9;
  const reelsTotal = totals?.reelsTotal ?? 50;
  const jumpsTotal = totals?.jumpsTotal ?? 25;
  const goldTotal = totals?.goldTotal ?? 12;

  const storyDone = Math.min(storyTotal, save.completedMissionIds.length);
  const sideDone = Math.min(sideTotal, (save.completedSideIds ?? []).length);
  const reelsDone = Math.min(reelsTotal, save.collectedReels.length);
  const jumpsDone = Math.min(jumpsTotal, save.completedJumps.length);
  const goldDone = Math.min(goldTotal, (save.goldMedalMissionIds ?? []).length);

  const weighted =
    (storyDone / Math.max(1, storyTotal)) * 40 +
    (sideDone / Math.max(1, sideTotal)) * 15 +
    (reelsDone / Math.max(1, reelsTotal)) * 15 +
    (jumpsDone / Math.max(1, jumpsTotal)) * 15 +
    (goldDone / Math.max(1, goldTotal)) * 15;

  return {
    totalPct: Math.min(100, Math.round(weighted * 10) / 10),
    storyDone,
    storyTotal,
    sideDone,
    sideTotal,
    reelsDone,
    reelsTotal,
    jumpsDone,
    jumpsTotal,
    goldDone,
    goldTotal,
  };
}

function slotKey(slotId: SaveSlotId): string {
  return `${SAVE_SLOT_PREFIX}${slotId}`;
}

export function getActiveSlotId(storage: Pick<Storage, 'getItem'> = localStorage): SaveSlotId {
  try {
    const raw = storage.getItem(ACTIVE_SLOT_KEY);
    if (raw === 'slot_1' || raw === 'slot_2' || raw === 'slot_3' || raw === 'autosave') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'slot_1';
}

export function setActiveSlotId(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'setItem'> = localStorage
): void {
  try {
    storage.setItem(ACTIVE_SLOT_KEY, slotId);
  } catch {
    // ignore
  }
}

/**
 * Automatically migrates a pre-Phase-6 single-key save (`marina_nights_save_v1`) into `slot_1`
 * if `slot_1` has not yet been created.
 */
export function ensureLegacySaveMigrated(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): void {
  try {
    if (storage.getItem(slotKey('slot_1'))) return;
    const legacyRaw = storage.getItem(SAVE_KEY);
    if (!legacyRaw) return;
    const parsed = JSON.parse(legacyRaw);
    const migrated = migrateSaveState(parsed);
    const hasProgress =
      migrated.completedMissionIds.length > 0 ||
      migrated.cash > DEFAULT_SAVE.cash ||
      migrated.collectedReels.length > 0 ||
      migrated.completedJumps.length > 0;
    if (!hasProgress) return;
    const envelope: SaveEnvelope = {
      version: CURRENT_SAVE_VERSION,
      slotId: 'slot_1',
      savedAt: new Date().toISOString(),
      label: SAVE_SLOT_LABELS.slot_1,
      data: migrated,
    };
    storage.setItem(slotKey('slot_1'), JSON.stringify(envelope));
  } catch {
    // ignore corrupted legacy data
  }
}

function buildSlotMetadata(slotId: SaveSlotId, env: SaveEnvelope | null): SaveSlotMetadata {
  if (!env) {
    return {
      slotId,
      version: CURRENT_SAVE_VERSION,
      savedAt: null,
      label: SAVE_SLOT_LABELS[slotId],
      isEmpty: true,
      isAutosave: slotId === 'autosave',
      cash: DEFAULT_SAVE.cash,
      completedMissions: 0,
      currentMissionIndex: 0,
      completionPct: 0,
    };
  }
  const stats = computeCompletionStats(env.data);
  return {
    slotId,
    version: env.version,
    savedAt: env.savedAt,
    label: env.label,
    isEmpty: false,
    isAutosave: slotId === 'autosave',
    cash: env.data.cash,
    completedMissions: env.data.completedMissionIds.length,
    currentMissionIndex: env.data.currentMissionIndex,
    completionPct: stats.totalPct,
  };
}

export function listSaveSlots(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): SaveSlotMetadata[] {
  ensureLegacySaveMigrated(storage);
  return SAVE_SLOTS.map((slotId) => {
    try {
      const raw = storage.getItem(slotKey(slotId));
      if (!raw) return buildSlotMetadata(slotId, null);
      const env = migrateSaveEnvelope(JSON.parse(raw), slotId);
      return buildSlotMetadata(slotId, env);
    } catch {
      return buildSlotMetadata(slotId, null);
    }
  });
}

export function loadSlotSave(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): SaveState {
  ensureLegacySaveMigrated(storage);
  try {
    const raw = storage.getItem(slotKey(slotId));
    if (!raw) return migrateSaveState(null);
    const env = migrateSaveEnvelope(JSON.parse(raw), slotId);
    return env ? env.data : migrateSaveState(null);
  } catch {
    return migrateSaveState(null);
  }
}

export function saveToSlot(
  slotId: SaveSlotId,
  state: SaveState,
  storage: Pick<Storage, 'setItem'> = localStorage,
  label?: string
): SaveSlotMetadata {
  const normalized = migrateSaveState(state);
  const envelope: SaveEnvelope = {
    version: CURRENT_SAVE_VERSION,
    slotId,
    savedAt: new Date().toISOString(),
    label: label?.trim() || SAVE_SLOT_LABELS[slotId],
    data: normalized,
  };
  try {
    storage.setItem(slotKey(slotId), JSON.stringify(envelope));
    // Also keep legacy key mirrored for single-key tools
    if (slotId !== 'autosave') {
      storage.setItem(SAVE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // ignore storage quota errors
  }
  return buildSlotMetadata(slotId, envelope);
}

export function autosaveState(
  state: SaveState,
  storage: Pick<Storage, 'setItem'> = localStorage
): SaveSlotMetadata {
  return saveToSlot('autosave', state, storage, 'Autosave');
}

export function deleteSlotSave(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'removeItem'> = localStorage
): void {
  try {
    storage.removeItem(slotKey(slotId));
  } catch {
    // ignore
  }
}

export function hasAnySavedSlot(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): boolean {
  return listSaveSlots(storage).some((s) => !s.isEmpty);
}

export function exportSlotJson(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): string {
  const data = loadSlotSave(slotId, storage);
  const envelope: SaveEnvelope = {
    version: CURRENT_SAVE_VERSION,
    slotId,
    savedAt: new Date().toISOString(),
    label: SAVE_SLOT_LABELS[slotId],
    data,
  };
  return JSON.stringify(envelope, null, 2);
}

export function importSlotJson(
  slotId: SaveSlotId,
  rawJson: string,
  storage: Pick<Storage, 'setItem'> = localStorage
): SaveState | null {
  try {
    const parsed = JSON.parse(rawJson);
    const env = migrateSaveEnvelope(parsed, slotId);
    if (!env) return null;
    saveToSlot(slotId, env.data, storage, env.label);
    return env.data;
  } catch {
    return null;
  }
}

export function loadSaveState(storage: Pick<Storage, 'getItem'> = localStorage): SaveState {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return migrateSaveState(null);
    return migrateSaveState(JSON.parse(raw));
  } catch {
    return migrateSaveState(null);
  }
}

export function hasSavedProgress(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return false;
    const parsed = migrateSaveState(JSON.parse(raw));
    return parsed.completedMissionIds.length > 0 || parsed.cash > DEFAULT_SAVE.cash;
  } catch {
    return false;
  }
}

export function persistSaveState(
  state: SaveState,
  storage: Pick<Storage, 'setItem'> = localStorage
): void {
  try {
    const normalized = migrateSaveState(state);
    storage.setItem(SAVE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage quota errors
  }
}

export function resetSaveState(storage: Pick<Storage, 'removeItem'> = localStorage): SaveState {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
  return migrateSaveState(null);
}

export function sanitizeGraphicsEffects(raw: unknown): GraphicsEffectToggles {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: GraphicsEffectToggles = {};
  if (typeof src.cascadedShadows === 'boolean') out.cascadedShadows = src.cascadedShadows;
  if (typeof src.softShadows === 'boolean') out.softShadows = src.softShadows;
  if (typeof src.nightCityLights === 'boolean') out.nightCityLights = src.nightCityLights;
  if (typeof src.irradianceProbes === 'boolean') out.irradianceProbes = src.irradianceProbes;
  if (typeof src.ssao === 'boolean') out.ssao = src.ssao;
  if (typeof src.ssr === 'boolean') out.ssr = src.ssr;
  if (typeof src.volumetricFog === 'boolean') out.volumetricFog = src.volumetricFog;
  if (typeof src.godRays === 'boolean') out.godRays = src.godRays;
  if (typeof src.windFoliage === 'boolean') out.windFoliage = src.windFoliage;
  if (typeof src.interiorParallax === 'boolean') out.interiorParallax = src.interiorParallax;
  if (typeof src.worldDecals === 'boolean') out.worldDecals = src.worldDecals;
  if (typeof src.taa === 'boolean') out.taa = src.taa;
  if (typeof src.motionBlur === 'boolean') out.motionBlur = src.motionBlur;
  if (typeof src.depthOfField === 'boolean') out.depthOfField = src.depthOfField;
  if (typeof src.colorLut === 'boolean') out.colorLut = src.colorLut;
  if (typeof src.bloom === 'boolean') out.bloom = src.bloom;
  return out;
}

export function loadSettings(
  storage: Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'setItem'>> = localStorage
): GameSettings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const cbModes: readonly ColorblindMode[] = ['none', 'deuteranopia', 'protanopia', 'tritanopia'];
    const touchModes: readonly TouchControlsMode[] = ['auto', 'on', 'off'];
    const camPresets: readonly ViceCameraPreset[] = [
      'chase_close',
      'chase_far',
      'cinematic_low',
      'tactical_high',
    ];
    const qualityPresets: readonly QualityPreset[] = ['auto', 'low', 'medium', 'high', 'ultra'];

    const storedVersion =
      typeof parsed.settingsVersion === 'number' && Number.isFinite(parsed.settingsVersion)
        ? parsed.settingsVersion
        : 1;
    const rawCameraMode = (parsed as { cameraMode?: unknown }).cameraMode;
    const needsMigration =
      storedVersion < CURRENT_SETTINGS_VERSION || rawCameraMode !== 'third_person';

    const normalized: GameSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      settingsVersion: CURRENT_SETTINGS_VERSION,
      cameraMode: 'third_person',
      cameraPreset:
        typeof parsed.cameraPreset === 'string' &&
        camPresets.includes(parsed.cameraPreset as ViceCameraPreset)
          ? (parsed.cameraPreset as ViceCameraPreset)
          : DEFAULT_SETTINGS.cameraPreset,
      cameraShoulderOffset:
        parsed.cameraShoulderOffset === 'left' ||
        parsed.cameraShoulderOffset === 'center' ||
        parsed.cameraShoulderOffset === 'right'
          ? parsed.cameraShoulderOffset
          : DEFAULT_SETTINGS.cameraShoulderOffset,
      qualityPreset:
        typeof parsed.qualityPreset === 'string' &&
        qualityPresets.includes(parsed.qualityPreset as QualityPreset)
          ? (parsed.qualityPreset as QualityPreset)
          : DEFAULT_SETTINGS.qualityPreset,
      graphicsEffects: sanitizeGraphicsEffects(parsed.graphicsEffects),
      rainIntensity:
        parsed.rainIntensity === 'light' ||
        parsed.rainIntensity === 'monsoon' ||
        parsed.rainIntensity === 'storm'
          ? parsed.rainIntensity
          : DEFAULT_SETTINGS.rainIntensity,
      locale:
        parsed.locale === 'en' || parsed.locale === 'ta' || parsed.locale === 'hi'
          ? parsed.locale
          : DEFAULT_SETTINGS.locale,
      subtitlesEnabled:
        typeof parsed.subtitlesEnabled === 'boolean'
          ? parsed.subtitlesEnabled
          : DEFAULT_SETTINGS.subtitlesEnabled,
      subtitleSize:
        parsed.subtitleSize === 'normal' || parsed.subtitleSize === 'large'
          ? parsed.subtitleSize
          : DEFAULT_SETTINGS.subtitleSize,
      textSpeed:
        parsed.textSpeed === 'slow' ||
        parsed.textSpeed === 'normal' ||
        parsed.textSpeed === 'fast' ||
        parsed.textSpeed === 'instant'
          ? parsed.textSpeed
          : DEFAULT_SETTINGS.textSpeed,
      masterVolume: clampUnit(parsed.masterVolume, DEFAULT_SETTINGS.masterVolume ?? 0.85),
      musicVolume: clampUnit(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume ?? 0.75),
      sfxVolume: clampUnit(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume ?? 0.9),
      radioVolume: clampUnit(parsed.radioVolume, DEFAULT_SETTINGS.radioVolume ?? 0.8),
      screenShake:
        typeof parsed.screenShake === 'boolean' ? parsed.screenShake : DEFAULT_SETTINGS.screenShake,
      colorblindMode:
        typeof parsed.colorblindMode === 'string' &&
        cbModes.includes(parsed.colorblindMode as ColorblindMode)
          ? (parsed.colorblindMode as ColorblindMode)
          : DEFAULT_SETTINGS.colorblindMode,
      reducedFlashing:
        typeof parsed.reducedFlashing === 'boolean'
          ? parsed.reducedFlashing
          : DEFAULT_SETTINGS.reducedFlashing,
      touchControls:
        typeof parsed.touchControls === 'string' &&
        touchModes.includes(parsed.touchControls as TouchControlsMode)
          ? (parsed.touchControls as TouchControlsMode)
          : DEFAULT_SETTINGS.touchControls,
      gamePeriod: parsed.gamePeriod === '2026' ? '2026' : '1987',
      keyBindings: sanitizeKeyBindings(parsed.keyBindings),
    };

    if (needsMigration && typeof storage.setItem === 'function') {
      try {
        storage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
      } catch {
        // ignore storage quota errors during migration
      }
    }
    return normalized;
  } catch {
    return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
  }
}

export function persistSettings(
  settings: GameSettings,
  storage: Pick<Storage, 'setItem'> = localStorage
): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

