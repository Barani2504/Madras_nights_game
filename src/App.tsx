import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BenchmarkOverlay } from './components/BenchmarkOverlay';
import { CheatCodeBuffer } from './game/world/chennaiAircraft';
import { ChennaiWorldModal } from './components/ChennaiWorldModal';
import { resolveQaCheat } from './game/systems/qaCheats';
import { DEFAULT_PLAYER_STATS } from './game/systems/statsAndAppearance';
import { CutsceneOverlay } from './components/CutsceneOverlay';
import { DebugOverlay } from './components/DebugOverlay';
import { GameHud } from './components/GameHud';
import { LoadingScreen } from './components/LoadingScreen';
import { PauseModal, PauseTab } from './components/PauseModal';
import { OfflineIndicator } from './components/PWAInstallModal';
import {
  FinaleOverlay,
  MissionPassedOverlay,
  PlayerDownOverlay,
} from './components/ResultOverlays';
import { ShopModal, ShopViewState } from './components/ShopModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import type { AssetPreloadProgress } from './game/assets';
import { MarinaAudio } from './game/audio';
import { parseBenchmarkConfig } from './game/bench/benchmarkHarness';
import { MarinaEngine } from './game/engine';
import { MAIN_MISSIONS } from './game/missions';
import type { RenderDebugStats } from './game/render/qualityPresets';
import { ThreeRenderer } from './game/render/threeRenderer';
import {
  autosaveState,
  DEFAULT_SAVE,
  deleteSlotSave,
  getActiveSlotId,
  hasAnySavedSlot,
  importSlotJson,
  listSaveSlots,
  loadSettings,
  loadSlotSave,
  persistSettings,
  saveToSlot,
  setActiveSlotId,
} from './game/save';
import {
  ControlAction,
  DialogueLine,
  GameScreen,
  GameSettings,
  HudSnapshot,
  KaiOutfitId,
  MissionData,
  SaveSlotId,
  SaveSlotMetadata,
  SaveState,
  ShopEntrance,
  VehicleKind,
  WeaponId,
} from './game/types';
import { FILM_REELS, RADIO_STATIONS, STUNT_RAMPS } from './game/worldData';
import {
  chennaiLatLonToMacroWorld,
  REAL_CHENNAI_POIS,
} from './game/world/worldCoords';

const REAL_CHENNAI_STOPS = [
  { id: 'overview', label: 'City Overview', x: 0, z: 0, dist: 12_000 },
  {
    id: 'marina',
    label: 'Marina Beach',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.marinaBeach.lat, REAL_CHENNAI_POIS.marinaBeach.lon),
    dist: 2_600,
  },
  {
    id: 'kapaleeshwarar',
    label: 'Kapaleeshwarar',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.kapaleeshwarar.lat, REAL_CHENNAI_POIS.kapaleeshwarar.lon),
    dist: 1_900,
  },
  {
    id: 'egmore',
    label: 'Egmore Station',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.egmoreStation.lat, REAL_CHENNAI_POIS.egmoreStation.lon),
    dist: 2_200,
  },
  {
    id: 'george_town',
    label: 'George Town',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.georgeTown.lat, REAL_CHENNAI_POIS.georgeTown.lon),
    dist: 2_400,
  },
  {
    id: 'guindy',
    label: 'Guindy',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.guindy.lat, REAL_CHENNAI_POIS.guindy.lon),
    dist: 2_600,
  },
  {
    id: 'omr',
    label: 'OMR Corridor',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.omrCorridor.lat, REAL_CHENNAI_POIS.omrCorridor.lon),
    dist: 3_400,
  },
] as const;

const INITIAL_HUD: HudSnapshot = {
  health: 100,
  maxHealth: 100,
  armour: 50,
  maxArmour: 100,
  cash: 150,
  wantedLevel: 0,
  wantedCooldownPct: 0,
  weapon: 'fists',
  unlockedWeapons: ['fists'],
  district: 'marina',
  districtLabel: 'Marina & Chepauk',
  inVehicle: false,
  vehicleName: '',
  vehicleSpeedKmh: 0,
  vehicleHpPct: 100,
  nearbyPrompt: null,
  activeMissionTitle: null,
  activeMissionAct: 0,
  objectiveText: null,
  objectiveProgress: null,
  timerSeconds: null,
  radioStation: RADIO_STATIONS[0],
  radioPopupTimer: 0,
  playerX: 520,
  playerY: 1835,
  playerAngle: 0,
  waypointX: null,
  waypointY: null,
  customWaypoint: null,
  minimapBlips: [],
  reelsCount: 0,
  totalReels: FILM_REELS.length,
  jumpsCount: 0,
  totalJumps: STUNT_RAMPS.length,
  toastText: null,
  bossHpPct: null,
  bossName: null,
  wantedPhase: 'clear',
  arrestProgress: 0,
  completionPct: 0,
  clockLabel: '21:15',
  weatherLabel: 'Monsoon Mist',
  rendererKind: 'webgl3d',
  isSoftwareGl: false,
  cameraMode: 'third_person',
  cameraPreset: 'chase_close',
  cameraYaw: 0,
};

interface ActiveCutscene {
  mission: MissionData;
  lines: DialogueLine[];
  phase: 'intro' | 'outro';
  goldEarned?: boolean;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MarinaEngine | null>(null);
  const audioRef = useRef<MarinaAudio | null>(null);
  const benchConfig = useMemo(
    () =>
      parseBenchmarkConfig(typeof window !== 'undefined' ? window.location.search : ''),
    []
  );
  const [benchOpen, setBenchOpen] = useState<boolean>(() => benchConfig.enabled);

  const [screen, setScreen] = useState<GameScreen>('TITLE');
  const [pauseTab, setPauseTab] = useState<PauseTab>('missions');
  const [activeSlotId, setActiveSlot] = useState<SaveSlotId>(() => getActiveSlotId());
  const [saveSlots, setSaveSlots] = useState<SaveSlotMetadata[]>(() => listSaveSlots());
  const [save, setSave] = useState<SaveState>(() => loadSlotSave(getActiveSlotId()));
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hasSave, setHasSave] = useState<boolean>(() => hasAnySavedSlot());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const [activeCutscene, setActiveCutscene] = useState<ActiveCutscene | null>(null);
  const [activeShop, setActiveShop] = useState<ShopEntrance | null>(null);
  const [shopViewState, setShopViewState] = useState<ShopViewState | null>(null);
  const [lastMission, setLastMission] = useState<MissionData | null>(null);
  const [passedInfo, setPassedInfo] = useState<{
    mission: MissionData;
    cash: number;
    goldEarned?: boolean;
  } | null>(null);
  const [downInfo, setDownInfo] = useState<{
    failDetail?: string;
    hasCheckpoint: boolean;
  }>({ hasCheckpoint: false });
  const [loadingProgress, setLoadingProgress] = useState<AssetPreloadProgress>({
    stage: 'Initializing Greater Chennai 3D...',
    percent: 4,
  });
  const [assetsReady, setAssetsReady] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugStats, setDebugStats] = useState<RenderDebugStats | null>(null);
  const [threeError, setThreeError] = useState<string | null>(null);
  const [chennaiOverview, setChennaiOverview] = useState<boolean>(false);
  const [chennaiPeriod, setChennaiPeriod] = useState<'1987' | '2026'>(
    () => loadSettings().gamePeriod ?? '1987'
  );
  const [chennaiDockOpen, setChennaiDockOpen] = useState<boolean>(false);
  const [cityHubOpen, setCityHubOpen] = useState<boolean>(false);
  const [activeChennaiStop, setActiveChennaiStop] = useState<string>('marina');
  const [rendererStatus, setRendererStatus] = useState<{
    kind: 'webgl3d';
    isSoftwareGl: boolean;
  }>({ kind: 'webgl3d', isSoftwareGl: false });

  // Refs for stable callbacks inside engine
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const saveRef = useRef<SaveState>(save);
  saveRef.current = save;
  const activeSlotRef = useRef<SaveSlotId>(activeSlotId);
  activeSlotRef.current = activeSlotId;
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;

  // Keep top-left Era badge synchronized if engine period changes externally (cheats, audit hook, save load)
  useEffect(() => {
    const id = window.setInterval(() => {
      const engPeriod = engineRef.current?.getChennaiPeriod?.();
      if (engPeriod && engPeriod !== chennaiPeriod) {
        setChennaiPeriod(engPeriod);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [chennaiPeriod]);

  const refreshSlots = useCallback(() => {
    setSaveSlots(listSaveSlots());
    setHasSave(hasAnySavedSlot());
  }, []);

  const launchMission = useCallback((mission: MissionData) => {
    audioRef.current?.unlock();
    void audioRef.current?.loadAudioManifest();
    setLastMission(mission);
    if (mission.introCutscene && mission.introCutscene.length > 0) {
      engineRef.current?.startCutscene(mission.startMarker, mission.introCutscene[0]);
      setActiveCutscene({
        mission,
        lines: mission.introCutscene,
        phase: 'intro',
      });
      setScreen('CUTSCENE');
    } else {
      engineRef.current?.startMission(mission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    }
  }, []);

  // Initialize Three.js 3D WebGL renderer directly (3D-only)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let engineInstance: MarinaEngine | null = null;
    let audioInstance: MarinaAudio | null = null;

    const boot = async () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
      const h = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      setThreeError(null);
      setLoadingProgress({ stage: 'Initializing WebGL2 renderer...', percent: 25 });

      let activeRenderer: ThreeRenderer;
      try {
        activeRenderer = new ThreeRenderer(canvas, w, h, dpr);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error('[ThreeRenderer failed]', err);
        if (!cancelled) {
          setThreeError(message);
          setAssetsReady(true);
        }
        return;
      }

      if (cancelled) {
        activeRenderer.dispose();
        return;
      }

      setRendererStatus({
        kind: activeRenderer.kind,
        isSoftwareGl: Boolean(activeRenderer.isSoftwareGl),
      });

      const audio = new MarinaAudio();
      audio.setMuted(settingsRef.current.muted);
      audio.setRadioEnabled(settingsRef.current.radioEnabled);
      audio.setVolumes({
        master: settingsRef.current.masterVolume,
        music: settingsRef.current.musicVolume,
        sfx: settingsRef.current.sfxVolume,
        radio: settingsRef.current.radioVolume,
      });
      audioRef.current = audio;
      audioInstance = audio;

      const engine = new MarinaEngine(
        canvas,
        audio,
        saveRef.current,
        settingsRef.current,
        {
          onHudUpdate: (snap) => setHud(snap),
          onMissionPassed: (mission, cashEarned, goldEarned) => {
            engine.setMode('PAUSED');
            if (mission.id === 'm25_last_broadcast') {
              setScreen('FINALE');
            } else {
              setPassedInfo({ mission, cash: cashEarned, goldEarned });
              setScreen('MISSION_PASSED');
            }
          },
          onStartOutroCutscene: (mission, goldEarned) => {
            const outroLines = mission.outroCutscene ?? [];
            engine.startCutscene(
              mission.objectives[mission.objectives.length - 1]?.targetMarker ?? mission.startMarker,
              outroLines[0]
            );
            setActiveCutscene({
              mission,
              lines: outroLines,
              phase: 'outro',
              goldEarned,
            });
            setScreen('CUTSCENE');
          },
          onPlayerDown: (reason, failDetail, hasCheckpoint) => {
            setDownInfo({ failDetail, hasCheckpoint: Boolean(hasCheckpoint) });
            setScreen(reason);
          },
          onSaveChanged: (nextSave) => {
            setSave(nextSave);
            const targetSlot =
              activeSlotRef.current === 'autosave' ? 'slot_1' : activeSlotRef.current;
            saveToSlot(targetSlot, nextSave);
            autosaveState(nextSave);
            engine.triggerAutosavePulse();
            setSaveSlots(listSaveSlots());
            setHasSave(true);
          },
          onAutosave: (nextSave) => {
            autosaveState(nextSave);
            setSaveSlots(listSaveSlots());
          },
          onTogglePause: () => {
            if (screenRef.current === 'PLAYING') {
              setPauseTab('missions');
              engine.setMode('PAUSED');
              setScreen('PAUSED');
            }
          },
          onToggleMap: () => {
            if (screenRef.current === 'PLAYING') {
              setPauseTab('map');
              engine.setMode('PAUSED');
              setScreen('PAUSED');
            }
          },
          onOpenShop: (shop) => {
            if (screenRef.current === 'PLAYING') {
              engine.setMode('PAUSED');
              setActiveShop(shop);
              setShopViewState(engine.getShopViewState());
            }
          },
          onSettingsChanged: (nextSettings) => {
            setSettings(nextSettings);
            persistSettings(nextSettings);
          },
        },
        activeRenderer
      );

      if (screenRef.current === 'PLAYING') {
        engine.setMode('PLAYING');
      } else if (screenRef.current !== 'TITLE') {
        engine.setMode('PAUSED');
      }

      engineRef.current = engine;
      engineInstance = engine;
      // Boot straight into the default Real Greater Chennai 3D City (Marina Beach spawn)
      const marina = chennaiLatLonToMacroWorld(
        REAL_CHENNAI_POIS.marinaBeach.lat,
        REAL_CHENNAI_POIS.marinaBeach.lon
      );
      engine.teleportPlayableChennai(marina.x, marina.z, false);

      let geoOk = false;
      let macroOk = false;
      try {
        setLoadingProgress({ stage: 'Loading Chennai roads, coastline & rail...', percent: 58 });
        geoOk = await engine.enableRealChennaiGeoData('./geo');
      } catch (err) {
        console.warn('[Marina Nights] Geo data fallback:', err);
      }
      if (cancelled) return;

      try {
        setLoadingProgress({ stage: 'Streaming Chennai 3D buildings & landmarks...', percent: 82 });
        macroOk = await engine.ensureChennaiMacroLoaded();
      } catch (err) {
        console.warn('[Marina Nights] Macro world fallback:', err);
      }
      if (cancelled) return;

      setLoadingProgress({
        stage:
          geoOk && macroOk
            ? 'Welcome to Greater Chennai'
            : 'Offline fallback map ready',
        percent: 100,
      });
      setAssetsReady(true);
    };

    void boot();

    return () => {
      cancelled = true;
      engineInstance?.dispose();
      audioInstance?.dispose();
      engineRef.current = null;
      audioRef.current = null;
    };
  }, []);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    persistSettings(next);
    engineRef.current?.updateSettings(next);
    if (next.gamePeriod) {
      setChennaiPeriod(next.gamePeriod);
      engineRef.current?.setChennaiPeriod(next.gamePeriod);
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      persistSettings(next);
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleNewGame = useCallback(
    (slotId?: SaveSlotId) => {
      audioRef.current?.unlock();
      const targetSlot: SaveSlotId =
        slotId && slotId !== 'autosave'
          ? slotId
          : activeSlotRef.current === 'autosave'
            ? 'slot_1'
            : activeSlotRef.current;
      const fresh: SaveState = {
        ...DEFAULT_SAVE,
        completedMissionIds: [],
        completedSideIds: [],
        goldMedalMissionIds: [],
        unlockedWeapons: ['fists'],
        collectedReels: [],
        completedJumps: [],
        storedVehicles: ['rusty_sedan'],
        ownedOutfits: ['kai'],
      };
      setActiveShop(null);
      setShopViewState(null);
      setActiveCutscene(null);
      setPassedInfo(null);
      setChennaiOverview(false);
      setActiveSlot(targetSlot);
      setActiveSlotId(targetSlot);
      saveToSlot(targetSlot, fresh);
      autosaveState(fresh);
      setSave(fresh);
      refreshSlots();
      engineRef.current?.updateSave(fresh);
      launchMission(MAIN_MISSIONS[0]);
    },
    [launchMission, refreshSlots]
  );

  const handleLoadSlot = useCallback(
    (slotId: SaveSlotId) => {
      audioRef.current?.unlock();
      const loaded = loadSlotSave(slotId);
      setActiveShop(null);
      setShopViewState(null);
      setActiveCutscene(null);
      setPassedInfo(null);
      setChennaiOverview(false);
      setActiveSlot(slotId);
      setActiveSlotId(slotId);
      setSave(loaded);
      engineRef.current?.updateSave(loaded);
      refreshSlots();
      const idx = Math.min(MAIN_MISSIONS.length - 1, loaded.currentMissionIndex);
      launchMission(MAIN_MISSIONS[idx]);
    },
    [launchMission, refreshSlots]
  );

  const handleSaveToSlot = useCallback(
    (slotId: SaveSlotId) => {
      if (slotId === 'autosave') return;
      saveToSlot(slotId, saveRef.current);
      setActiveSlot(slotId);
      setActiveSlotId(slotId);
      engineRef.current?.triggerAutosavePulse();
      refreshSlots();
    },
    [refreshSlots]
  );

  const handleDeleteSlot = useCallback(
    (slotId: SaveSlotId) => {
      deleteSlotSave(slotId);
      refreshSlots();
    },
    [refreshSlots]
  );

  const handleImportSlot = useCallback(
    (slotId: SaveSlotId, rawJson: string): boolean => {
      const imported = importSlotJson(slotId, rawJson);
      if (!imported) return false;
      setActiveSlot(slotId);
      setActiveSlotId(slotId);
      setSave(imported);
      engineRef.current?.updateSave(imported);
      refreshSlots();
      return true;
    },
    [refreshSlots]
  );

  const handleContinueStory = useCallback(() => {
    audioRef.current?.unlock();
    setActiveShop(null);
    setShopViewState(null);
    setActiveCutscene(null);
    setPassedInfo(null);
    setChennaiOverview(false);
    const idx = Math.min(MAIN_MISSIONS.length - 1, save.currentMissionIndex);
    launchMission(MAIN_MISSIONS[idx]);
  }, [launchMission, save.currentMissionIndex]);

  const handleFreeRoam = useCallback((preservePosition = false) => {
    audioRef.current?.unlock();
    setActiveShop(null);
    setShopViewState(null);
    setActiveCutscene(null);
    setPassedInfo(null);
    setLastMission(null);
    setChennaiOverview(false);
    engineRef.current?.startFreeRoam();
    engineRef.current?.setChennaiOverview(false);
    if (!preservePosition) {
      const marina = chennaiLatLonToMacroWorld(
        REAL_CHENNAI_POIS.marinaBeach.lat,
        REAL_CHENNAI_POIS.marinaBeach.lon
      );
      setActiveChennaiStop('marina');
      engineRef.current?.teleportPlayableChennai(marina.x, marina.z, false);
    }
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleToggleChennaiPeriod = useCallback(() => {
    setChennaiPeriod((prev) => {
      const next: '1987' | '2026' = prev === '1987' ? '2026' : '1987';
      engineRef.current?.setChennaiPeriod(next);
      setSettings((s) => {
        const updated = { ...s, gamePeriod: next };
        persistSettings(updated);
        return updated;
      });
      return next;
    });
  }, []);

  const handleToggleChennaiView = useCallback(() => {
    setChennaiOverview((prev) => {
      const next = !prev;
      engineRef.current?.setChennaiOverview(next);
      setActiveChennaiStop(next ? 'overview' : 'marina');
      return next;
    });
  }, []);

  const handleJumpToChennaiSpot = useCallback((x: number, z: number, dist = 1_400) => {
    audioRef.current?.unlock();
    const isOverview = dist >= 8_000;
    setChennaiOverview(isOverview);
    setActiveChennaiStop(isOverview ? 'overview' : 'custom');
    engineRef.current?.teleportPlayableChennai(x, z, isOverview);
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleCutsceneComplete = useCallback(() => {
    if (!activeCutscene) return;
    const { mission, phase } = activeCutscene;
    setActiveCutscene(null);
    engineRef.current?.endCutscene();

    if (phase === 'intro') {
      engineRef.current?.startMission(mission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      engineRef.current?.setMode('PAUSED');
      // Outro complete -> show Finale for Mission 25, or Mission Passed tally
      if (mission.id === 'm25_last_broadcast') {
        setScreen('FINALE');
      } else {
        const bonus = activeCutscene.goldEarned ? 500 : 0;
        setPassedInfo({
          mission,
          cash: mission.rewardCash + bonus,
          goldEarned: activeCutscene.goldEarned,
        });
        setScreen('MISSION_PASSED');
      }
    }
  }, [activeCutscene]);

  const handleCutsceneLineChange = useCallback((line: DialogueLine) => {
    engineRef.current?.advanceCutsceneBeat(line);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleNextMission = useCallback(() => {
    const nextId = passedInfo?.mission.nextMissionId;
    setPassedInfo(null);
    const nextMission = MAIN_MISSIONS.find((m) => m.id === nextId);
    if (nextMission) {
      launchMission(nextMission);
    } else {
      handleFreeRoam();
    }
  }, [passedInfo, launchMission, handleFreeRoam]);

  const handleRetryCheckpoint = useCallback(() => {
    const resumed = engineRef.current?.retryMissionFromCheckpoint();
    if (resumed) {
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else if (lastMission) {
      engineRef.current?.startMission(lastMission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      handleFreeRoam();
    }
  }, [lastMission, handleFreeRoam]);

  const handleRetryMission = useCallback(() => {
    if (lastMission) {
      engineRef.current?.startMission(lastMission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      handleFreeRoam();
    }
  }, [lastMission, handleFreeRoam]);

  const handleRespawnRecovery = useCallback(() => {
    setLastMission(null);
    if (screenRef.current === 'BUSTED') {
      engineRef.current?.respawnAtPoliceStation();
    } else if (screenRef.current === 'WASTED') {
      engineRef.current?.respawnAtHospital();
    } else {
      engineRef.current?.startFreeRoam();
    }
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const refreshShopState = useCallback(() => {
    if (engineRef.current) {
      setShopViewState(engineRef.current.getShopViewState());
    }
  }, []);

  const handleCloseShop = useCallback(() => {
    setActiveShop(null);
    setShopViewState(null);
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleSafehouseSave = useCallback(() => {
    engineRef.current?.safehouseSaveAndRest();
    refreshShopState();
  }, [refreshShopState]);

  const handleStoreVehicle = useCallback(() => {
    engineRef.current?.safehouseStoreCurrentVehicle();
    refreshShopState();
  }, [refreshShopState]);

  const handleRetrieveVehicle = useCallback(
    (kind: VehicleKind) => {
      engineRef.current?.safehouseRetrieveVehicle(kind);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleBuyWeaponItem = useCallback(
    (
      item: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit'
    ) => {
      engineRef.current?.buyWeaponShopItem(item);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleGarageService = useCallback(
    (service: 'repair' | 'respray' | 'turbo') => {
      engineRef.current?.performGarageService(service);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleSelectOutfit = useCallback(
    (outfitId: KaiOutfitId, cost: number) => {
      engineRef.current?.selectOrBuyOutfit(outfitId, cost);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleResetSave = useCallback(() => {
    const slotToClear = activeSlotRef.current;
    deleteSlotSave(slotToClear);
    deleteSlotSave('autosave');
    const fresh: SaveState = {
      ...DEFAULT_SAVE,
      completedMissionIds: [],
      completedSideIds: [],
      goldMedalMissionIds: [],
      unlockedWeapons: ['fists'],
      collectedReels: [],
      completedJumps: [],
      storedVehicles: ['rusty_sedan'],
      ownedOutfits: ['kai'],
    };
    const persistSlot: SaveSlotId = slotToClear === 'autosave' ? 'slot_1' : slotToClear;
    saveToSlot(persistSlot, fresh);
    setActiveShop(null);
    setShopViewState(null);
    setActiveCutscene(null);
    setPassedInfo(null);
    setSave(fresh);
    setSaveSlots(listSaveSlots());
    setHasSave(hasAnySavedSlot());
    engineRef.current?.updateSave(fresh);
    engineRef.current?.setMode('TITLE_DEMO');
    setScreen('TITLE');
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.setMode('TITLE_DEMO');
    refreshSlots();
    setScreen('TITLE');
  }, [refreshSlots]);

  const handleSelectEpilogue = useCallback(
    (choice: 'drive_out' | 'stay_rebuild') => {
      const updated: SaveState = { ...save, epilogueChoice: choice };
      setSave(updated);
      const targetSlot = activeSlotRef.current === 'autosave' ? 'slot_1' : activeSlotRef.current;
      saveToSlot(targetSlot, updated);
      autosaveState(updated);
      refreshSlots();
      engineRef.current?.updateSave(updated);
    },
    [save, refreshSlots]
  );

  const handleSelectWeapon = useCallback((w: WeaponId) => {
    engineRef.current?.selectWeapon(w);
  }, []);

  const handleWeaponWheelToggle = useCallback((open: boolean) => {
    engineRef.current?.setWeaponWheelOpen(open);
  }, []);

  const handleTouchStick = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualStick(x, y);
  }, []);

  const handleTouchHold = useCallback((action: ControlAction, pressed: boolean) => {
    engineRef.current?.setVirtualAction(action, pressed);
  }, []);

  const handleTouchTap = useCallback((action: ControlAction) => {
    engineRef.current?.triggerVirtualAction(action);
  }, []);

  // F3 toggle for live 3D graphics & astronomical solar telemetry overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'F3') {
        e.preventDefault();
        setDebugOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Interactive camera controls: O toggles Street Chase Cam vs Aerial City Overview (C stays Roll/Dodge).
  // WASD/Arrows pan ONLY in Aerial City Overview and never fire while a shop modal is open.
  useEffect(() => {
    if (screen !== 'PLAYING' || activeShop !== null) return;
    const cheatBuf = new CheatCodeBuffer();
    let qaTail = '';
    const onWheel = (e: WheelEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('button, input, select')) return;
      engineRef.current?.zoomChennaiMacro(e.deltaY > 0 ? 1.14 : 0.88);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select')) return;
      const cheatMatch = cheatBuf.pushKey(e.key);
      if (cheatMatch) {
        engineRef.current?.summonChennaiAircraft(cheatMatch.kind);
        return;
      }
      if (/^[a-zA-Z]$/.test(e.key)) {
        qaTail = (qaTail + e.key.toUpperCase()).slice(-8);
        const qa = resolveQaCheat(qaTail);
        if (qa && (qa.action === 'unlock_all_regions' || qa.action === 'toggle_period' || qa.action === 'max_stats')) {
          qaTail = '';
          engineRef.current?.applyQaCheat(qa.action);
          if (qa.action === 'toggle_period') {
            setChennaiPeriod(engineRef.current?.getChennaiPeriod() ?? '1987');
          }
          setSave((prev) => ({ ...prev, ...(engineRef.current?.getSaveSnapshot?.() ?? {}) }));
          return;
        }
      }
      if (e.code === 'KeyO') {
        handleToggleChennaiView();
        return;
      }
      if (!chennaiOverview) return;
      const step = 420;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        engineRef.current?.panChennaiMacro(0, -step);
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        engineRef.current?.panChennaiMacro(0, step);
      } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        engineRef.current?.panChennaiMacro(-step, 0);
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        engineRef.current?.panChennaiMacro(step, 0);
      } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        engineRef.current?.zoomChennaiMacro(0.82);
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        engineRef.current?.zoomChennaiMacro(1.22);
      }
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [screen, activeShop, chennaiOverview, handleToggleChennaiView]);

  // Poll GPU & solar telemetry at 4 Hz only when the F3 overlay is open
  useEffect(() => {
    if (!debugOpen) {
      setDebugStats(null);
      return;
    }
    const sample = () => {
      setDebugStats(engineRef.current?.getDebugStats() ?? null);
    };
    sample();
    const timer = window.setInterval(sample, 250);
    return () => window.clearInterval(timer);
  }, [debugOpen]);

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#060d14]">
      {/* Isolated Full-Viewport 60fps 3D WebGL Canvas Container */}
      <div className="absolute inset-0">
        <canvas ref={canvasRef} className="block w-full h-full cursor-crosshair" />
      </div>

      {/* Boot-time 3D Loading Screen */}
      {!assetsReady && <LoadingScreen progress={loadingProgress} />}

      {/* WebGL 3D Initialization Error Overlay */}
      {threeError && (
        <div
          role="alert"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040a11]/95 p-6 text-[#eef6f8]"
        >
          <div className="max-w-lg w-full rounded-xl bg-[#0a1520] border border-rose-500/60 p-6 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <div className="text-rose-400 font-display text-xl uppercase tracking-wide">
              3D WebGL Renderer Unavailable
            </div>
            <p className="text-xs font-mono-num text-rose-100/90 leading-relaxed">
              {threeError}
            </p>
            <p className="text-xs text-slate-400">
              Marina Nights requires WebGL 3D hardware acceleration. Please enable WebGL in your
              browser settings and reload.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-[#04101a] text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Reload 3D Engine
            </button>
          </div>
        </div>
      )}

      {/* Subtle Soft Vignette */}
      <div className="fixed inset-0 pointer-events-none mn-vignette z-[5]" />

      {/* Toggleable CRT Scanlines Overlay */}
      {settings.crtScanlines && (
        <div className="fixed inset-0 pointer-events-none mn-scanlines z-[6]" />
      )}

      {/* Title Screen over Live Looping 3D Night-City Scene */}
      {assetsReady && !threeError && !benchOpen && screen === 'TITLE' && (
        <TitleScreen
          hasSave={hasSave}
          muted={settings.muted}
          locale={settings.locale}
          activeSlotId={activeSlotId}
          saveSlots={saveSlots}
          rendererKind={rendererStatus.kind}
          cameraPreset={settings.cameraPreset ?? 'chase_close'}
          isSoftwareGl={rendererStatus.isSoftwareGl}
          onContinue={handleContinueStory}
          onNewGame={handleNewGame}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onFreeRoam={handleFreeRoam}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Active Gameplay HUD & Touch Controls */}
      {screen === 'PLAYING' && (
        <>
          <GameHud
            hud={hud}
            muted={settings.muted}
            settings={settings}
            onTogglePause={() => {
              setPauseTab('missions');
              engineRef.current?.setMode('PAUSED');
              setScreen('PAUSED');
            }}
            onToggleMap={() => {
              setPauseTab('map');
              engineRef.current?.setMode('PAUSED');
              setScreen('PAUSED');
            }}
            onCycleRadio={() => engineRef.current?.cycleRadio()}
            onCycleCamera={() => engineRef.current?.cycleCameraPreset()}
            onToggleMute={handleToggleMute}
            onSelectWeapon={handleSelectWeapon}
            onWeaponWheelToggle={handleWeaponWheelToggle}
            realChennaiActive={true}
            chennaiOverview={chennaiOverview}
            gamePeriod={chennaiPeriod}
            disableShortcuts={activeShop !== null}
            onToggleRealChennai={handleToggleChennaiView}
          />
          {!benchOpen && (
            <div className="fixed top-[106px] left-3 sm:left-4 z-20 flex flex-col items-start gap-2 max-w-[92vw]">
              {chennaiDockOpen && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#070b12]/92 border border-cyan-400/30 shadow-[0_12px_36px_rgba(0,0,0,0.65)]">
                  {REAL_CHENNAI_STOPS.map((stop) => (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => {
                        const isOverview = stop.id === 'overview';
                        setActiveChennaiStop(stop.id);
                        setChennaiOverview(isOverview);
                        engineRef.current?.teleportPlayableChennai(stop.x, stop.z, isOverview);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        activeChennaiStop === stop.id
                          ? 'bg-cyan-400 text-[#04101a] font-semibold'
                          : 'bg-white/6 hover:bg-white/14 text-slate-200'
                      }`}
                    >
                      {stop.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleToggleChennaiView}
                    className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-400/20 hover:bg-amber-400/35 border border-amber-300/40 text-amber-200 cursor-pointer whitespace-nowrap"
                  >
                    {chennaiOverview ? 'Street Cam' : 'City Overview'}
                  </button>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleChennaiPeriod}
                  title="Toggle 1987 Madras (default) vs 2026 Modern Chennai (Metro, MRTS, high-rise towers)"
                  className={`px-2.5 py-1.5 rounded-md border text-[11px] font-mono-num uppercase tracking-wider cursor-pointer whitespace-nowrap shadow-[0_6px_20px_rgba(0,0,0,0.55)] transition-colors ${
                    chennaiPeriod === '2026'
                      ? 'bg-sky-500/25 hover:bg-sky-500/40 border-sky-300/60 text-sky-100'
                      : 'bg-amber-950/80 hover:bg-amber-900/80 border-amber-400/45 text-amber-200'
                  }`}
                >
                  {chennaiPeriod === '2026' ? '2026 · Modern' : '1987 · Madras'}
                </button>
                <button
                  type="button"
                  onClick={() => setCityHubOpen(true)}
                  className="px-3 py-1.5 rounded-md bg-pink-600/25 hover:bg-pink-500/40 border border-pink-400/45 text-[11px] font-mono-num uppercase tracking-wider text-pink-100 cursor-pointer whitespace-nowrap shadow-[0_6px_20px_rgba(0,0,0,0.55)]"
                >
                  City Hub
                </button>
                <button
                  type="button"
                  onClick={() => setChennaiDockOpen((v) => !v)}
                  className="px-3.5 py-1.5 rounded-md bg-[#070b12]/88 hover:bg-[#101c2d] border border-cyan-400/35 text-[11px] font-mono-num uppercase tracking-wider text-cyan-200 cursor-pointer whitespace-nowrap shadow-[0_6px_20px_rgba(0,0,0,0.55)]"
                >
                  {chennaiDockOpen ? 'Hide Chennai Spots' : 'Chennai Spots · 444 km²'}
                </button>
              </div>
            </div>
          )}
          <ChennaiWorldModal
            open={cityHubOpen}
            onClose={() => setCityHubOpen(false)}
            cashInr={save.cash}
            period={chennaiPeriod}
            stats={save.playerStats ?? DEFAULT_PLAYER_STATS}
            ownedPropertyIds={save.ownedPropertyIds ?? []}
            capturedTurfIds={save.capturedTurfIds ?? []}
            collectibleIds={save.collectibleIds ?? []}
            fastTravelOptions={engineRef.current?.getFastTravelOptions() ?? []}
            onFastTravel={(id) => {
              engineRef.current?.travelToFastTravelNode(id);
              setSave((prev) => ({ ...prev, ...(engineRef.current?.getSaveSnapshot?.() ?? {}) }));
            }}
            onGym={(act) => {
              engineRef.current?.doGymActivity(act);
              setSave((prev) => ({ ...prev, ...(engineRef.current?.getSaveSnapshot?.() ?? {}) }));
            }}
            onMeal={(meal) => {
              engineRef.current?.buyFoodMeal(meal);
              setSave((prev) => ({ ...prev, ...(engineRef.current?.getSaveSnapshot?.() ?? {}) }));
            }}
            onBuyProperty={(propId) => {
              engineRef.current?.buyChennaiProperty(propId);
              setSave((prev) => ({ ...prev, ...(engineRef.current?.getSaveSnapshot?.() ?? {}) }));
            }}
            onPinMission={(missionId) => {
              engineRef.current?.pinCampaignMission(missionId);
            }}
          />
          <TouchControls
            mode={settings.touchControls ?? 'auto'}
            inVehicle={hud.inVehicle}
            onStickChange={handleTouchStick}
            onHoldAction={handleTouchHold}
            onTapAction={handleTouchTap}
          />
        </>
      )}

      {/* Optional F3 3D Graphics, Exposure & Per-Pass Bisect Overlay (off by default) */}
      <DebugOverlay
        visible={debugOpen}
        stats={debugStats}
        rendererKind={rendererStatus.kind}
        cameraPreset={settings.cameraPreset ?? 'chase_close'}
        isSoftwareGl={rendererStatus.isSoftwareGl}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
      />

      {/* Live Cutscenes (Camera Pans, Scripted NPCs, Shake, Transitions & Skippable) */}
      {screen === 'CUTSCENE' && activeCutscene && (
        <CutsceneOverlay
          missionTitle={activeCutscene.mission.title}
          missionSubtitle={activeCutscene.mission.subtitle}
          lines={activeCutscene.lines}
          locale={settings.locale}
          textSpeed={settings.textSpeed}
          subtitlesEnabled={settings.subtitlesEnabled}
          subtitleSize={settings.subtitleSize}
          reducedFlashing={settings.reducedFlashing}
          onLineChange={handleCutsceneLineChange}
          onTypeTick={() => audioRef.current?.playTypeTick()}
          onComplete={handleCutsceneComplete}
        />
      )}

      {/* Pause Menu / City Map / Mission Log / Controls / Save Slots / Settings */}
      {screen === 'PAUSED' && (
        <PauseModal
          initialTab={pauseTab}
          hud={hud}
          save={save}
          settings={settings}
          activeSlotId={activeSlotId}
          saveSlots={saveSlots}
          onClose={handleResume}
          onStartMission={(m) => launchMission(m)}
          onFreeRoam={() => handleFreeRoam(true)}
          onSetCustomWaypoint={(pt) => engineRef.current?.setCustomWaypoint(pt)}
          onUpdateSettings={handleUpdateSettings}
          onSaveToSlot={handleSaveToSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onImportSlot={handleImportSlot}
          onResetSave={handleResetSave}
          onReturnTitle={handleReturnTitle}
          realChennaiMode={true}
          onJumpToChennaiSpot={handleJumpToChennaiSpot}
        />
      )}

      {/* MISSION PASSED Reward Tally */}
      {screen === 'MISSION_PASSED' && passedInfo && (
        <MissionPassedOverlay
          mission={passedInfo.mission}
          cashEarned={passedInfo.cash}
          goldEarned={passedInfo.goldEarned}
          locale={settings.locale}
          hasNextMission={Boolean(passedInfo.mission.nextMissionId)}
          onNextMission={handleNextMission}
          onFreeRoam={() => {
            setPassedInfo(null);
            handleFreeRoam();
          }}
        />
      )}

      {/* Shop / Safehouse Modal */}
      {activeShop && shopViewState && (
        <ShopModal
          shop={activeShop}
          state={shopViewState}
          onClose={handleCloseShop}
          onSafehouseSave={handleSafehouseSave}
          onStoreVehicle={handleStoreVehicle}
          onRetrieveVehicle={handleRetrieveVehicle}
          onBuyWeaponItem={handleBuyWeaponItem}
          onGarageService={handleGarageService}
          onSelectOutfit={handleSelectOutfit}
        />
      )}

      {/* WASTED / BUSTED / MISSION FAILED */}
      {(screen === 'WASTED' || screen === 'BUSTED' || screen === 'MISSION_FAILED') && (
        <PlayerDownOverlay
          kind={screen}
          failReason={downInfo.failDetail}
          locale={settings.locale}
          hasActiveMission={lastMission !== null}
          hasCheckpoint={downInfo.hasCheckpoint}
          onRetryCheckpoint={handleRetryCheckpoint}
          onRetryMission={handleRetryMission}
          onRespawnRecovery={handleRespawnRecovery}
        />
      )}

      {/* Canonical Sunrise Finale + Epilogue Choice */}
      {screen === 'FINALE' && (
        <FinaleOverlay
          choice={save.epilogueChoice}
          totalCash={save.cash}
          onSelectChoice={handleSelectEpilogue}
          onContinueFreeRoam={handleFreeRoam}
        />
      )}

      {/* Stage 0 Deterministic Benchmark Mode (?bench=1 only) */}
      {benchOpen && assetsReady && (
        <BenchmarkOverlay
          config={benchConfig}
          engine={engineRef.current}
          isSoftwareGl={rendererStatus.isSoftwareGl}
          onExit={() => setBenchOpen(false)}
        />
      )}

      {/* Non-intrusive offline connectivity badge when PWA runs offline */}
      <OfflineIndicator />
    </div>
  );
}
