import { MarinaAudio } from './audio';
import type { ChennaiPeriod } from './world/chennaiPeriodData';
import { fetchMetroLayer } from './world/chennaiGeoLoader';
import { computeMetroFareInr, findNearestMetroStation } from './world/chennaiMetroData';
import type {
  BenchmarkCameraPose,
  BenchmarkScenarioSpec,
  ScreenshotSpotSpec,
} from './bench/benchmarkHarness';
import { MAIN_MISSIONS, SIDE_MISSIONS } from './missions';
import { Renderer } from './render/renderer';
import { ThreeRenderer } from './render/threeRenderer';
import {
  QualityPresetSpec,
  QualityTierId,
  RenderDebugStats,
  resolveQualityPreset,
} from './render/qualityPresets';
import { WORLD_UNITS_PER_METER, worldSpeedToKmh } from './scale';
import {
  cameraRelativeMove,
  cycleViceCameraPreset,
  VICE_CAMERA_PRESET_LABELS,
} from './render/viceCamera';
import {
  type OnFootMovementOutput,
  stepOnFootMovementCurve,
} from './render/locomotionKinematics';
import {
  computeVehicleGearAndRpm,
  type VehicleDrivetrainReadout,
} from './render/vehicleRig';
import { SeededRng } from './rng';
import { DEFAULT_SAVE, DEFAULT_SETTINGS, computeCompletionStats } from './save';
import {
  BulletEntity,
  CameraState,
  DownedBody,
  EngineMode,
  FireZone,
  MuzzleFlashLight,
  NpcEntity,
  ParticleEntity,
  PlayerState,
  PuddleRipple,
  RainDrop,
  RenderWorldState,
  SkidMark,
  SpikeStripEntity,
  ThrownProjectile,
  TimeOfDay,
  VehicleEntity,
  WorldCollision,
} from './simTypes';
import { AiSystem } from './systems/ai';
import {
  buildChennaiFlowField,
  type ChennaiFlowField,
} from './systems/chennaiPedestrianFlow';
import {
  CombatHooks,
  CombatSystem,
  ensurePlayerWeaponAmmo,
  grantPlayerAmmo,
  startPlayerReload,
  updatePlayerReload,
} from './systems/combat';
import { CutsceneDirector } from './systems/cutsceneDirector';
import { EnvironmentState, EnvironmentSystem } from './systems/environment';
import { InputManager } from './systems/input';
import { MissionRunner, MissionStepHooks } from './systems/missionRunner';
import { NavGrid } from './systems/navGrid';
import { SpawnerSystem } from './systems/spawner';
import { TrafficGraph } from './systems/trafficGraph';
import {
  type ChennaiWorldData,
  createOfflineChennaiWorldData,
  loadRealChennaiWorld,
  MARINA_BEACH_SPAWN,
} from './world/chennaiWorldBoot';
import type { WardPopulationData } from './world/chennaiGeoLoader';
import { coreToMacroWorld, macroToCoreWorld } from './render/chennaiMap2D';
import type {
  PlayableChennaiHudState,
  PlayableChennaiInput,
} from './world/chennaiPlayableController';
import { CHENNAI_ORIGIN_METERS, chennaiLatLonToMacroWorld, worldToLatLon } from './world/worldCoords';
import { CHENNAI_CAMPAIGN_1987 } from './missions/chennaiCampaign1987';
import { LANDMARK_BY_ID } from './world/landmarks';
import {
  CHENNAI_FAST_TRAVEL_NODES,
  computeFastTravelQuote,
  type FastTravelNode,
  type FastTravelQuote,
} from './world/fastTravel';
import { type RegionId } from './world/regions';
import { evaluateRegionAccess } from './world/regionUnlocks';
import {
  DEFAULT_PLAYER_STATS,
  applyFoodMeal,
  applyGymSession,
  type PlayerProgressionStats,
} from './systems/statsAndAppearance';
import { purchaseProperty } from './systems/propertiesAndTurf';
import type { QaCheatAction } from './systems/qaCheats';
import { VehiclePhysicsSystem } from './systems/vehiclePhysics';
import {
  findNearestHidingSpot,
  resolveSafeHidingSpots,
  type HidingSpot,
} from './systems/hidingPlaces';
import { ActiveInteriorState } from './simTypes';
import {
  countEmergencyResponders,
  resolveAdaptivePopulationCaps,
  selectEmergencyResponderKind,
} from './systems/worldSimulation';
import {
  createActiveInteriorState,
  getInteriorSpawnPosition,
  INTERIOR_CELL_SPECS,
  isBlockedInsideInterior,
  isNearInteriorCounter,
  isNearInteriorExit,
} from './world/interiors';
import { isNavigableRiverWater, isWaterBlockedForLand } from './world/terrainHeight';
import { WantedSystem } from './systems/wantedSystem';
import {
  createInitialTrainState,
  createWestSuburbanTrainState,
  fastSkipTrainToNextStation,
  findNearestBoardableTrainCar,
  resolveTrainCollisions,
  stepTrainSimulation,
  type TrainDriveControls,
  type TrainSimState,
} from './systems/trainSimulation';
import { getStarResponseProfile, type CrimeKind } from './systems/policeRules';
import { getDistrictLabel, I18nKey, t } from './i18n';
import {
  ControlAction,
  DialogueLine,
  GameSettings,
  HudSnapshot,
  KaiOutfitId,
  MissionData,
  MusicIntensity,
  SaveState,
  ShopEntrance,
  VehicleKind,
  WeaponId,
} from './types';
import {
  BAY_EAST_X,
  BUILDING_GRID,
  DISTRICT_LABELS,
  FILM_REELS,
  GAS_STATION_SERVICE_BAY,
  getDistrictAt,
  LANDMARKS,
  LIGHTHOUSE_PIER,
  RADIO_STATIONS,
  SEA_START_Y,
  SHOPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WEAPONS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './worldData';

export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 5;

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionPassed: (mission: MissionData, cashEarned: number, goldEarned?: boolean) => void;
  onPlayerDown: (
    reason: 'WASTED' | 'BUSTED' | 'MISSION_FAILED',
    failDetail?: string,
    hasCheckpoint?: boolean
  ) => void;
  onSaveChanged: (save: SaveState) => void;
  onAutosave?: (save: SaveState) => void;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onOpenShop?: (shop: ShopEntrance) => void;
  onStartOutroCutscene: (mission: MissionData, goldEarned?: boolean) => void;
  onSettingsChanged?: (settings: GameSettings) => void;
}

/**
 * Thin fixed-timestep coordinator wiring Input, Spawner, VehiclePhysics, Combat,
 * AI, WantedSystem, MissionRunner, SpatialHashGrid collision, SeededRng, and Renderer.
 */
export class MarinaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly audio: MarinaAudio;
  private readonly callbacks: EngineCallbacks;
  private readonly rng: SeededRng;
  private readonly renderer: Renderer;
  private readonly collision: WorldCollision;

  private readonly input: InputManager;
  private readonly navGrid: NavGrid;
  private readonly trafficGraph: TrafficGraph;
  private readonly spawner: SpawnerSystem;
  private readonly vehiclePhysics: VehiclePhysicsSystem;
  private readonly combat: CombatSystem;
  private readonly ai: AiSystem;
  private chennaiWorld: ChennaiWorldData;
  private chennaiFlowField: ChennaiFlowField | null = null;
  private osmTrafficGraph: TrafficGraph | null = null;
  private osmRailNetwork: {
    tracks: ChennaiWorldData['rail']['tracks'];
    stations: ChennaiWorldData['rail']['stations'];
    levelCrossings: ChennaiWorldData['levelCrossings'];
    routeSummary: ChennaiWorldData['routeSummary'];
  } | null = null;
  private chennaiGeoLoaded = false;
  private chennaiGeoPromise: Promise<boolean> | null = null;
  private readonly wanted: WantedSystem;
  private readonly missionRunner: MissionRunner;
  private readonly environment: EnvironmentSystem;
  private readonly cutsceneDirector: CutsceneDirector;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private hudEmitAccum = 0;
  private puddleSpawnAccum = 0;
  private ambientHornCooldown = 0;

  private mode: EngineMode = 'TITLE_DEMO';
  private settings: GameSettings;
  private save: SaveState;
  private collectedReelSet: Set<string> = new Set();
  private envState: EnvironmentState;

  private readonly player: PlayerState = {
    x: MARINA_BEACH_SPAWN.x,
    y: MARINA_BEACH_SPAWN.z,
    prevX: MARINA_BEACH_SPAWN.x,
    prevY: MARINA_BEACH_SPAWN.z,
    vx: 0,
    vy: 0,
    angle: MARINA_BEACH_SPAWN.yaw,
    prevAngle: MARINA_BEACH_SPAWN.yaw,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    shootAnimTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeDirX: 1,
    dodgeDirY: 0,
    trainMode: 'none',
    boardedTrainId: null,
    ammoInClip: {},
    reserveAmmo: {},
    reloadTimer: 0,
    reloadingWeapon: null,
    stamina: 100,
    maxStamina: 100,
    exhaustedTimer: 0,
  };

  private readonly cam: CameraState = {
    x: MARINA_BEACH_SPAWN.x,
    y: MARINA_BEACH_SPAWN.z,
    prevX: MARINA_BEACH_SPAWN.x,
    prevY: MARINA_BEACH_SPAWN.z,
    shake: 0,
    demoTime: 0,
  };

  public get playerX(): number {
    return this.player.x;
  }

  public get playerZ(): number {
    return this.player.y;
  }

  /** Headless boot helper verifying the default world is real Greater Chennai at Marina Beach. */
  public static async bootForTest(): Promise<MarinaEngine> {
    const noopCanvas = {
      width: 1280,
      height: 720,
      clientWidth: 1280,
      clientHeight: 720,
      addEventListener: () => {},
      removeEventListener: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
      requestPointerLock: () => {},
      style: {},
    } as unknown as HTMLCanvasElement;
    const noopAudio = new MarinaAudio();
    const stubRenderer: Renderer = {
      kind: 'webgl3d',
      resize: () => {},
      getViewportSize: () => ({ width: 1280, height: 720 }),
      render: () => {},
      dispose: () => {},
    };
    const engine = new MarinaEngine(
      noopCanvas,
      noopAudio,
      { ...DEFAULT_SAVE },
      { ...DEFAULT_SETTINGS },
      {
        onHudUpdate: () => {},
        onMissionPassed: () => {},
        onPlayerDown: () => {},
        onSaveChanged: () => {},
        onAutosave: () => {},
        onTogglePause: () => {},
        onToggleMap: () => {},
        onStartOutroCutscene: () => {},
      },
      stubRenderer
    );
    engine.chennaiWorld = await loadRealChennaiWorld('./geo');
    return engine;
  }

  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private weaponWheelOpen = false;
  private worldTime = 0;
  private timeOfDay: TimeOfDay = 'night';

  private radioIndex = 0;
  private radioPopupTimer = 0;
  private hudEmitTimer = 0;
  private toastText: string | null = null;
  private toastTimer = 0;
  private subtitleSpeaker: string | null = null;
  private subtitleText: string | null = null;
  private subtitleTimer = 0;
  private autosaveAccum = 0;
  private autosavePulse = 0;
  private customWaypoint: { x: number; y: number } | null = null;

  private readonly vehicles: VehicleEntity[] = [];
  private readonly npcs: NpcEntity[] = [];
  private readonly spikeStrips: SpikeStripEntity[] = [];
  private readonly downedBodies: DownedBody[] = [];
  private readonly muzzleFlashes: MuzzleFlashLight[] = [];
  private readonly drivetrainScratch: VehicleDrivetrainReadout = {
    gear: 'N',
    gearIndex: 0,
    rpmPct: 0.12,
    isRedline: false,
  };
  private readonly puddleRipples: PuddleRipple[] = [];
  private readonly bullets: BulletEntity[] = [];
  private readonly thrownProjectiles: ThrownProjectile[] = [];
  private readonly fireZones: FireZone[] = [];
  private readonly particles: ParticleEntity[] = [];
  private readonly skids: SkidMark[] = [];
  private raindrops: RainDrop[] = [];

  // Stage 0 Benchmark Harness State (zero per-frame allocations)
  private benchmarkActive = false;
  private benchmarkPose: BenchmarkCameraPose | null = null;
  private lastCpuSimMs = 0;
  private readonly onFootMoveScratch: OnFootMovementOutput = {
    vx: 0,
    vy: 0,
    angle: 0,
    speed: 0,
    walkCycleDelta: 0,
  };

  // Stage 5 Enterable 3D Interior State & Emergency Dispatch Cooldown
  private activeInterior: ActiveInteriorState | null = null;
  private emergencyDispatchCooldown = 0;
  private gasStationToastCooldown = 0;
  private readonly train: TrainSimState = createInitialTrainState();
  private readonly secondaryTrain: TrainSimState = createWestSuburbanTrainState();
  private readonly trainsPair: [TrainSimState, TrainSimState] = [this.train, this.secondaryTrain];
  private readonly trainDriveControlsScratch: TrainDriveControls = {
    throttle: 0,
    emergencyBrake: false,
    hornPressed: false,
  };
  private readonly hidingSpots: HidingSpot[];

  private readonly boundResize: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    audio: MarinaAudio,
    initialSave: SaveState,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks,
    renderer?: Renderer,
    seed = 19870815
  ) {
    this.canvas = canvas;
    this.audio = audio;
    this.callbacks = callbacks;
    this.save = { ...initialSave };
    this.collectedReelSet = new Set(this.save.collectedReels);
    this.settings = { ...initialSettings, cameraMode: 'third_person' };

    this.rng = new SeededRng(seed);
    this.renderer =
      renderer ??
      new ThreeRenderer(
        canvas,
        Math.max(320, canvas.clientWidth || window.innerWidth),
        Math.max(240, canvas.clientHeight || window.innerHeight),
        Math.min(window.devicePixelRatio || 1, 2)
      );
    // AUDIT-ONLY: bind live engine/renderer refs only when `?audit=1` installed the hook
    if (typeof window !== 'undefined') {
      const bind = (window as unknown as Record<string, unknown>).__MARINA_AUDIT_BIND__;
      if (typeof bind === 'function') {
        (bind as (engine: unknown, renderer: unknown) => void)(this, this.renderer);
      }
    }
    this.collision = this.createWorldCollision();
    this.hidingSpots = resolveSafeHidingSpots(this.collision.findSafeSpotNear);

    this.chennaiWorld = createOfflineChennaiWorldData();
    this.navGrid = new NavGrid({
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      seaStartY: SEA_START_Y,
      bayEastX: BAY_EAST_X,
      cellSize: 256,
      roads: [],
      buildingGrid: BUILDING_GRID,
      lighthousePier: LIGHTHOUSE_PIER,
    });
    this.trafficGraph = this.chennaiWorld.trafficGraph;

    this.spawner = new SpawnerSystem(this.rng, this.collision, this.trafficGraph, this.navGrid);
    this.vehiclePhysics = new VehiclePhysicsSystem(this.rng, this.collision, this.trafficGraph);
    this.combat = new CombatSystem(this.rng, this.collision);
    this.ai = new AiSystem(this.rng, this.collision, this.navGrid);
    this.wanted = new WantedSystem(this.rng);
    this.missionRunner = new MissionRunner(this.rng, LANDMARKS);
    this.cutsceneDirector = new CutsceneDirector(LANDMARKS);
    this.environment = new EnvironmentSystem(this.rng);
    this.environment.syncFromSettings(this.settings);
    this.envState = this.environment.getState();

    // Non-blocking real Greater Chennai geodata loader (OSM flow field, rail network, traffic graph)
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      void this.enableRealChennaiGeoData('./geo');
    }

    this.input = new InputManager(
      canvas,
      {
        getMode: () => this.mode,
        onUnlockAudio: () => {
          this.audio.unlock();
          void this.audio.loadAudioManifest();
        },
        onTogglePause: () => this.callbacks.onTogglePause(),
        onToggleMap: () => this.callbacks.onToggleMap(),
        onCycleRadio: () => {
          if (
            this.player.vehicleId === null &&
            WEAPONS[this.player.weapon].ammoPerClip > 0 &&
            !WEAPONS[this.player.weapon].isMelee &&
            startPlayerReload(this.player)
          ) {
            this.showToast(`Reloading ${WEAPONS[this.player.weapon].name}...`);
            return;
          }
          this.cycleRadio();
        },
        onHorn: () => {
          if (!this.renderer.getChennaiOverview?.()) {
            this.renderer.honkChennaiVehicle?.();
            this.audio.playHorn();
            return;
          }
          if (this.player.trainMode === 'driver') {
            this.audio.playTrainHorn({ x: this.player.x, y: this.player.y });
            this.spawnBurst(this.player.x, this.player.y, '#ffd166', 6, 85);
          } else if (this.player.vehicleId !== null) {
            this.audio.playHorn();
            this.spawnBurst(this.player.x, this.player.y, '#ffd166', 5, 70);
          }
        },
        onInteractOrVehicle: () => this.handleInteractOrVehicle(),
        onBoardTrainPassenger: () => this.handleTrainPassengerInteract(),
        onTrainFastSkip: () => this.handleTrainFastSkip(),
        onCycleWeapon: (dir) => {
          const list = this.save.unlockedWeapons;
          if (list.length <= 1) return;
          const idx = list.indexOf(this.player.weapon);
          const next = list[(idx + dir + list.length) % list.length];
          if (next) this.selectWeapon(next);
        },
        onSelectWeapon: (w) => this.selectWeapon(w),
        onDodgeRoll: () => this.triggerDodgeRoll(),
        onCycleCamera: () => this.cycleCameraPreset(),
        onCameraOrbit: (deltaYaw, deltaPitch) => {
          this.renderer.adjustCameraOrbit?.(deltaYaw, deltaPitch);
        },
      },
      this.settings.keyBindings
    );

    this.initRaindrops();
    this.spawner.seedInitialVehicles(this.vehicles);

    this.boundResize = this.handleResize.bind(this);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.boundResize);
      this.handleResize();
    }

    this.lastTimestamp = performance.now();
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  public dispose(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.boundResize);
    }
    this.input.dispose();
    this.renderer.dispose();
  }

  public setMode(mode: EngineMode): void {
    this.mode = mode;
    if (mode !== 'PLAYING') {
      this.input.clearHeld();
    }
    if (mode !== 'CUTSCENE' && this.cutsceneDirector.active) {
      this.cutsceneDirector.endScene(this.npcs);
    }
    this.emitHud();
  }

  public startCutscene(defaultMarkerId: string, firstLine: DialogueLine | undefined): void {
    this.mode = 'CUTSCENE';
    this.input.clearHeld();
    this.audio.setMusicIntensity('calm');
    this.cutsceneDirector.startScene(defaultMarkerId, firstLine, this.cam, this.npcs);
    this.emitHud();
  }

  public advanceCutsceneBeat(line: DialogueLine): void {
    this.cutsceneDirector.applyBeat(line, this.cam, this.npcs, false);
  }

  public endCutscene(): void {
    this.cutsceneDirector.endScene(this.npcs);
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.input.setKeyBindings(settings.keyBindings);
    this.audio.setMuted(settings.muted);
    this.audio.setRadioEnabled(settings.radioEnabled);
    this.audio.setVolumes({
      master: settings.masterVolume,
      music: settings.musicVolume,
      sfx: settings.sfxVolume,
      radio: settings.radioVolume,
    });
    if (settings.screenShake === false) {
      this.cam.shake = 0;
    }
    if (settings.gamePeriod) {
      this.renderer.setChennaiPeriod?.(settings.gamePeriod);
    }
    this.environment.syncFromSettings(settings);
    this.envState = this.environment.getState();
    this.audio.setWeatherAudio(this.envState.rainAudioGain, this.envState.rainAudioFreq);
    this.emitHud();
  }

  public cycleCameraPreset(): void {
    const nextPreset = cycleViceCameraPreset(this.settings.cameraPreset ?? 'chase_close');
    const next: GameSettings = {
      ...this.settings,
      cameraMode: 'third_person',
      cameraPreset: nextPreset,
    };
    this.settings = next;
    this.callbacks.onSettingsChanged?.(next);
    this.showToast(`Camera: ${VICE_CAMERA_PRESET_LABELS[nextPreset]}`);
    this.emitHud();
  }

  public setVirtualStick(x: number, y: number): void {
    this.input.setVirtualStick(x, y);
  }

  public setVirtualAction(action: ControlAction, pressed: boolean): void {
    this.input.setVirtualAction(action, pressed);
  }

  public triggerVirtualAction(action: ControlAction): void {
    this.input.triggerVirtualPulse(action);
  }

  public triggerAutosavePulse(): void {
    this.autosavePulse = 2.6;
    this.emitHud();
  }

  public updateSave(save: SaveState): void {
    this.save = { ...save };
    this.collectedReelSet = new Set(this.save.collectedReels);
    if (!this.save.unlockedWeapons.includes(this.player.weapon)) {
      this.player.weapon = this.save.unlockedWeapons[0] || 'fists';
    }
    this.emitHud();
  }

  public setCustomWaypoint(pt: { x: number; y: number } | null): void {
    this.customWaypoint = pt;
    if (pt) {
      const m = coreToMacroWorld(pt.x, pt.y);
      this.renderer.setPlayableChennaiWaypoint?.({ x: m.x, z: m.z });
    } else {
      this.renderer.setPlayableChennaiWaypoint?.(null);
    }
    this.emitHud();
  }

  public cycleRadio(): void {
    this.audio.unlock();
    void this.audio.loadAudioManifest();
    this.radioIndex = (this.radioIndex + 1) % RADIO_STATIONS.length;
    const station = RADIO_STATIONS[this.radioIndex];
    this.audio.setStation(station.id);
    this.radioPopupTimer = 4.0;
    const subKey = `radio.sub.${station.id}` as I18nKey;
    this.showSubtitle(station.name, t(this.settings.locale, subKey), 5.2);
    this.emitHud();
  }

  private showSubtitle(speaker: string, text: string, duration = 4.4): void {
    this.subtitleSpeaker = speaker;
    this.subtitleText = text;
    this.subtitleTimer = duration;
  }

  public selectWeapon(w: WeaponId): void {
    if (this.save.unlockedWeapons.includes(w)) {
      this.player.weapon = w;
      this.emitHud();
    }
  }

  public respawnAtGarage(): void {
    this.clearTrainBoarding();
    const garage = LANDMARKS.gears_garage;
    this.teleportPlayer(garage.x, garage.y);
    this.snapCamera(garage.x, garage.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = 50;
    this.player.vehicleId = null;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.clearNonCivilians();
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    this.spawner.ensureNearbyVehicle(this.vehicles, garage.x - 55, garage.y + 45, 'rusty_sedan');
    this.showToast("Back at Gears' Garage · Free Roam");
    this.emitHud();
  }

  public respawnAtHospital(): void {
    this.clearTrainBoarding();
    const hospital = LANDMARKS.marina_hospital ?? LANDMARKS.gears_garage;
    const spot = this.collision.findSafeSpotNear(hospital.x, hospital.y + 40);
    this.teleportPlayer(spot.x, spot.y);
    this.snapCamera(spot.x, spot.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = 25;
    this.player.vehicleId = null;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.clearNonCivilians();
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    const medicalFee = Math.min(this.save.cash, 100);
    this.save = { ...this.save, cash: this.save.cash - medicalFee };
    this.callbacks.onSaveChanged({ ...this.save });
    this.spawner.ensureNearbyVehicle(this.vehicles, spot.x + 65, spot.y + 20, 'taxi');
    this.showToast(`Discharged from Marina General Hospital (-₹${medicalFee})`);
    this.emitHud();
  }

  public respawnAtPoliceStation(): void {
    this.clearTrainBoarding();
    const depot = LANDMARKS.police_depot ?? LANDMARKS.gears_garage;
    const spot = this.collision.findSafeSpotNear(depot.x, depot.y + 40);
    this.teleportPlayer(spot.x, spot.y);
    this.snapCamera(spot.x, spot.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = 25;
    this.player.vehicleId = null;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.clearNonCivilians();
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    const bailFee = Math.min(this.save.cash, 150);
    this.save = { ...this.save, cash: this.save.cash - bailFee };
    this.callbacks.onSaveChanged({ ...this.save });
    this.spawner.ensureNearbyVehicle(this.vehicles, spot.x - 65, spot.y + 20, 'rusty_sedan');
    this.showToast(`Released from Harbour Police Depot (-₹${bailFee} bail)`);
    this.emitHud();
  }

  public getShopViewState(): {
    cash: number;
    hp: number;
    maxHp: number;
    armour: number;
    maxArmour: number;
    wantedLevel: number;
    unlockedWeapons: WeaponId[];
    storedVehicles: VehicleKind[];
    ownedOutfits: KaiOutfitId[];
    equippedOutfit: KaiOutfitId;
    activeVehicle: {
      kind: VehicleKind;
      name: string;
      hpPct: number;
      tiresPopped: boolean;
      turboTuned: boolean;
    } | null;
  } {
    const veh = this.getActiveOrNearbyVehicle();
    return {
      cash: this.save.cash,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      armour: Math.round(this.player.armour),
      maxArmour: this.player.maxArmour,
      wantedLevel: this.wanted.level,
      unlockedWeapons: [...this.save.unlockedWeapons],
      storedVehicles: [...(this.save.storedVehicles ?? ['rusty_sedan'])],
      ownedOutfits: [...(this.save.ownedOutfits ?? ['kai'])],
      equippedOutfit: this.save.equippedOutfit ?? 'kai',
      activeVehicle: veh
        ? {
            kind: veh.kind,
            name: VEHICLE_SPECS[veh.kind].name,
            hpPct: Math.round((veh.hp / veh.maxHp) * 100),
            tiresPopped: Boolean(veh.tiresPopped),
            turboTuned: Boolean(veh.turboTuned),
          }
        : null,
    };
  }

  public setWeaponWheelOpen(open: boolean): void {
    this.weaponWheelOpen = open;
  }

  public safehouseSaveAndRest(): void {
    this.player.hp = this.player.maxHp;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.showToast("Game Saved & Rested at Gears' Garage");
    this.emitHud();
  }

  public safehouseStoreCurrentVehicle(): void {
    const veh = this.getActiveOrNearbyVehicle();
    if (!veh) return;
    const current = [...(this.save.storedVehicles ?? ['rusty_sedan'])];
    if (current.length >= 4) {
      current.shift();
    }
    current.push(veh.kind);
    this.save = { ...this.save, storedVehicles: current };
    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.showToast(`Stored ${VEHICLE_SPECS[veh.kind].name} in Gears' Garage`);
    this.emitHud();
  }

  public safehouseRetrieveVehicle(kind: VehicleKind): void {
    const garage = LANDMARKS.gears_garage;
    const spawnPt = this.collision.findSafeSpotNear(garage.x + 76, garage.y + 30);
    const v = this.spawner.spawnVehicle(this.vehicles, kind, spawnPt.x, spawnPt.y, 0, false, false);
    this.audio.playPickup();
    this.spawnBurst(v.x, v.y, '#00e5ff', 10, 90);
    this.showToast(`${VEHICLE_SPECS[kind].name} rolled out to driveway`);
    this.emitHud();
  }

  public buyWeaponShopItem(
    item: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit'
  ): void {
    const costs: Record<typeof item, number> = {
      pipe: 150,
      pistol: 450,
      smg: 1100,
      shotgun: 850,
      molotov: 350,
      grenade: 500,
      armour: 250,
      medkit: 120,
    };
    const cost = costs[item];
    if (this.save.cash < cost) return;

    if (item === 'armour') {
      if (this.player.armour >= this.player.maxArmour) return;
      this.player.armour = this.player.maxArmour;
      this.save = { ...this.save, cash: this.save.cash - cost };
      this.showToast('Kevlar Vest Equipped · Armour 100%');
    } else if (item === 'medkit') {
      if (this.player.hp >= this.player.maxHp) return;
      this.player.hp = this.player.maxHp;
      this.save = { ...this.save, cash: this.save.cash - cost };
      this.showToast('Monsoon Medkit Applied · Health 100%');
    } else {
      if (this.save.unlockedWeapons.includes(item)) {
        // Already owned: top up reserve ammo / thrown stack cleanly
        if (WEAPONS[item].ammoPerClip > 0) {
          this.save = { ...this.save, cash: this.save.cash - Math.round(cost * 0.4) };
          grantPlayerAmmo(this.player, item, WEAPONS[item].ammoPerClip * 3);
          this.showToast(`Ammo Refilled · ${WEAPONS[item].name}`);
        } else {
          return;
        }
      } else {
        this.save = {
          ...this.save,
          cash: this.save.cash - cost,
          unlockedWeapons: [...this.save.unlockedWeapons, item],
        };
        this.player.weapon = item;
        ensurePlayerWeaponAmmo(this.player, item);
        this.showToast(`Purchased ${WEAPONS[item].name}`);
      }
    }

    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.emitHud();
  }

  public performGarageService(service: 'repair' | 'respray' | 'turbo'): void {
    const veh = this.getActiveOrNearbyVehicle();
    if (!veh) return;
    const costs: Record<typeof service, number> = { repair: 120, respray: 300, turbo: 650 };
    const cost = costs[service];
    if (this.save.cash < cost) return;
    if (service === 'turbo' && veh.turboTuned) return;

    this.save = { ...this.save, cash: this.save.cash - cost };
    veh.hp = veh.maxHp;
    veh.tiresPopped = false;

    if (service === 'respray') {
      this.wanted.reset();
      this.spikeStrips.length = 0;
      this.showToast('Midnight Respray Complete · Wanted Heat Cleared!');
    } else if (service === 'turbo') {
      veh.turboTuned = true;
      this.showToast(`Stage-2 Turbo Installed on ${VEHICLE_SPECS[veh.kind].name}!`);
    } else {
      this.showToast(`${VEHICLE_SPECS[veh.kind].name} Repaired & Fresh Tires Fitted`);
    }

    this.audio.playPickup();
    this.spawnBurst(veh.x, veh.y, '#ff9e3d', 12, 110);
    this.callbacks.onSaveChanged({ ...this.save });
    this.emitHud();
  }

  public selectOrBuyOutfit(outfitId: KaiOutfitId, cost: number): void {
    const owned = [...(this.save.ownedOutfits ?? ['kai'])];
    let nextCash = this.save.cash;
    if (!owned.includes(outfitId)) {
      if (nextCash < cost) return;
      nextCash -= cost;
      owned.push(outfitId);
    }
    this.save = {
      ...this.save,
      cash: nextCash,
      ownedOutfits: owned,
      equippedOutfit: outfitId,
    };
    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.showToast('New Street Look Equipped!');
    this.emitHud();
  }

  private getActiveOrNearbyVehicle(): VehicleEntity | null {
    if (this.player.vehicleId !== null) {
      return this.vehicles.find((v) => v.id === this.player.vehicleId) ?? null;
    }
    let best: VehicleEntity | null = null;
    let bestD = 185;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.player.x, v.y - this.player.y);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private findNearbyShop(): ShopEntrance | null {
    const inVeh = this.player.vehicleId !== null;
    for (const shop of SHOPS) {
      if (inVeh && shop.kind !== 'garage' && shop.kind !== 'safehouse') continue;
      if (Math.hypot(this.player.x - shop.x, this.player.y - shop.y) <= shop.radius) {
        return shop;
      }
    }
    return null;
  }

  public getActiveInterior(): ActiveInteriorState | null {
    return this.activeInterior;
  }

  public enterInterior(shop: ShopEntrance): ActiveInteriorState {
    const interior = createActiveInteriorState(shop, this.player.x, this.player.y, this.player.angle);
    this.activeInterior = interior;
    const spawn = getInteriorSpawnPosition(interior);
    this.teleportPlayer(spawn.x, spawn.y);
    this.player.angle = -Math.PI / 2;
    this.player.prevAngle = -Math.PI / 2;
    this.snapCamera(spawn.x, spawn.y);
    this.audio.playPickup();
    this.showToast(`Entered ${shop.name}`);
    this.emitHud();
    return interior;
  }

  public exitInterior(): boolean {
    if (!this.activeInterior) return false;
    const exitX = this.activeInterior.exitWorldX;
    const exitY = this.activeInterior.exitWorldY;
    const exitAngle = this.activeInterior.exitWorldAngle;
    const name = this.activeInterior.shopName;
    this.activeInterior = null;
    this.teleportPlayer(exitX, exitY);
    this.player.angle = exitAngle;
    this.player.prevAngle = exitAngle;
    this.snapCamera(exitX, exitY);
    this.audio.playPickup();
    this.showToast(`Stepped outside ${name}`);
    this.emitHud();
    return true;
  }

  private getActiveSimQuality(): QualityPresetSpec {
    const hwCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
    return resolveQualityPreset(
      this.settings.qualityPreset ?? 'auto',
      Boolean(this.renderer.isSoftwareGl),
      hwCores,
      this.settings.graphicsEffects
    );
  }

  private tryDispatchEmergencyResponder(
    x: number,
    y: number,
    incidentKind: 'crash' | 'explosion' | 'gunfire',
    simQ: QualityPresetSpec
  ): void {
    if (!simQ.emergencyRespondersEnabled || this.benchmarkActive || this.activeInterior) return;
    if (this.emergencyDispatchCooldown > 0) return;
    if (countEmergencyResponders(this.vehicles) >= 2) return;
    const kind = selectEmergencyResponderKind(incidentKind);
    this.spawner.spawnEmergencyResponder(this.vehicles, kind, x, y);
    this.emergencyDispatchCooldown = 14;
    this.showToast(
      kind === 'fire_engine'
        ? 'Chennai Fire Brigade Dispatched!'
        : 'Chennai Ambulance En Route!'
    );
  }

  public startMission(mission: MissionData): void {
    this.activeInterior = null;
    this.clearTrainBoarding();
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.timeOfDay = mission.timeOfDay ?? 'night';
    this.environment.setMissionTimeLock(mission.timeOfDay ?? null);
    this.envState = this.environment.getState();
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 65);
    this.player.vehicleId = null;
    this.player.dodgeTimer = 0;
    this.player.dodgeCooldown = 0;
    this.clearNonCivilians();

    const startLm = LANDMARKS[mission.startMarker] ?? LANDMARKS.gears_garage;
    const safeStart = this.collision.findSafeSpotNear(startLm.x, startLm.y);
    this.teleportPlayer(safeStart.x, safeStart.y);
    this.snapCamera(safeStart.x, safeStart.y);

    if (mission.id !== 'm01_gate_open') {
      const defaultRide: VehicleKind =
        mission.act >= 4 ? 'armoured_van' : mission.act >= 2 ? 'sports_coupe' : 'rusty_sedan';
      this.spawner.ensureNearbyVehicle(
        this.vehicles,
        safeStart.x + 72,
        safeStart.y + 24,
        defaultRide
      );
    }

    if (mission.id === 'm02_static_on_the_line' && !this.save.unlockedWeapons.includes('pipe')) {
      this.grantWeapon('pipe');
    }
    if (mission.number >= 3 && !this.save.unlockedWeapons.includes('pistol')) {
      this.grantWeapon('pistol');
    }
    if (mission.number >= 8 && !this.save.unlockedWeapons.includes('smg')) {
      this.grantWeapon('smg');
    }
    if (mission.number >= 11 && !this.save.unlockedWeapons.includes('molotov')) {
      this.grantWeapon('molotov');
    }
    if (mission.number >= 12 && !this.save.unlockedWeapons.includes('shotgun')) {
      this.grantWeapon('shotgun');
    }
    if (mission.number >= 19 && !this.save.unlockedWeapons.includes('grenade')) {
      this.grantWeapon('grenade');
    }

    this.missionRunner.start(mission, this.player, this.getMissionHooks());
    this.emitHud();
  }

  public retryMissionFromCheckpoint(): boolean {
    if (!this.missionRunner.hasCheckpointRetry()) return false;
    this.clearTrainBoarding();
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 65);
    this.player.vehicleId = null;
    this.player.dodgeTimer = 0;
    this.player.dodgeCooldown = 0;
    this.clearNonCivilians();

    const result = this.missionRunner.retryFromCheckpoint(this.player, this.getMissionHooks());
    if (!result) return false;

    const cpLm = LANDMARKS[result.checkpointMarker] ?? LANDMARKS[result.mission.startMarker] ?? LANDMARKS.gears_garage;
    const safePt = this.collision.findSafeSpotNear(cpLm.x, cpLm.y);
    this.teleportPlayer(safePt.x, safePt.y);
    this.snapCamera(safePt.x, safePt.y);
    const defaultRide: VehicleKind =
      result.mission.act >= 4
        ? 'armoured_van'
        : result.mission.act >= 2
          ? 'sports_coupe'
          : 'rusty_sedan';
    this.spawner.ensureNearbyVehicle(this.vehicles, safePt.x + 70, safePt.y + 24, defaultRide);
    this.timeOfDay = result.mission.timeOfDay ?? 'night';
    this.environment.setMissionTimeLock(result.mission.timeOfDay ?? null);
    this.envState = this.environment.getState();
    this.mode = 'PLAYING';
    this.showToast(`Resumed ${result.mission.title} from Checkpoint`);
    this.emitHud();
    return true;
  }

  public startFreeRoam(): void {
    this.clearTrainBoarding();
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    const garage = LANDMARKS.gears_garage;
    const spot = this.collision.findSafeSpotNear(garage.x, garage.y);
    this.teleportPlayer(spot.x, spot.y);
    this.snapCamera(spot.x, spot.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 60);
    this.player.vehicleId = null;
    this.spawner.ensureNearbyVehicle(this.vehicles, spot.x - 65, spot.y + 28, 'sports_coupe');
    this.showToast('Free Roam in Marina · Open Mission Log (Esc) anytime');
    this.emitHud();
  }

  // =========================================================
  // FIXED-TIMESTEP LOOP + INTERPOLATED RENDER
  // =========================================================
  private loop = (timestamp: number): void => {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const frameDt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);

    // Poll Gamepad API every frame (including PAUSED for Start/Select resume)
    this.input.pollGamepad();

    if (this.mode === 'TITLE_DEMO' || this.mode === 'PLAYING' || this.mode === 'CUTSCENE') {
      this.accumulator += frameDt;
      let steps = 0;
      const simStart = performance.now();
      while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this.capturePreviousTransforms();
        if (this.mode === 'TITLE_DEMO') {
          this.stepTitleDemo(FIXED_DT);
        } else if (this.mode === 'CUTSCENE') {
          this.stepCutscene(FIXED_DT);
        } else {
          this.stepPlaying(FIXED_DT);
        }
        this.accumulator -= FIXED_DT;
        steps++;
      }
      if (steps > 0) {
        this.lastCpuSimMs = (performance.now() - simStart) / steps;
      }
      if (steps >= MAX_SUBSTEPS) {
        this.accumulator = 0;
      }

      const alpha = this.accumulator / FIXED_DT;
      this.renderer.render(this.buildRenderState(), alpha);
    } else {
      // PAUSED: render cleanly at exact current state (alpha = 1)
      this.lastCpuSimMs = 0;
      this.renderer.render(this.buildRenderState(), 1);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  // =========================================================
  // STAGE 0 DETERMINISTIC BENCHMARK HARNESS CONTROLS (?bench=1)
  // =========================================================
  public getLastCpuSimMs(): number {
    return this.lastCpuSimMs;
  }

  public getEntityCounts(): { npcs: number; vehicles: number } {
    return { npcs: this.npcs.length, vehicles: this.vehicles.length };
  }

  public setBenchmarkPose(pose: BenchmarkCameraPose | null): void {
    this.benchmarkPose = pose;
    if (pose) {
      this.cam.x = pose.targetX;
      this.cam.y = pose.targetZ;
      this.cam.prevX = pose.targetX;
      this.cam.prevY = pose.targetZ;
    }
  }

  public setBenchmarkQualityTier(tier: QualityTierId): void {
    this.settings = {
      ...this.settings,
      qualityPreset: tier,
      graphicsEffects: {},
    };
  }

  public applyBenchmarkScenario(
    spec: BenchmarkScenarioSpec,
    seed: number
  ): { spawnedNpcs: number; spawnedVehicles: number } {
    this.benchmarkActive = true;
    this.mode = 'PLAYING';
    this.missionRunner.clear();
    this.wanted.reset();
    this.player.vehicleId = null;
    this.player.x = spec.focusX;
    this.player.y = spec.focusY;
    this.player.prevX = spec.focusX;
    this.player.prevY = spec.focusY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.cam.x = spec.focusX;
    this.cam.y = spec.focusY;
    this.cam.prevX = spec.focusX;
    this.cam.prevY = spec.focusY;
    this.cam.shake = 0;
    this.environment.setBenchmarkOverride(spec.clockHours, spec.weather);
    this.envState = this.environment.getState();
    return this.spawner.populateBenchmarkEntities(
      this.vehicles,
      this.npcs,
      spec.focusX,
      spec.focusY,
      spec.targetNpcs,
      spec.targetVehicles,
      seed
    );
  }

  public applyScreenshotSpot(
    spot: ScreenshotSpotSpec,
    seed: number
  ): { spawnedNpcs: number; spawnedVehicles: number } {
    this.benchmarkActive = true;
    this.mode = 'PLAYING';
    this.missionRunner.clear();
    this.wanted.reset();
    if (spot.wantedLevel > 0) {
      this.wanted.setLevel(spot.wantedLevel);
    }
    this.player.vehicleId = null;
    this.player.x = spot.focusX;
    this.player.y = spot.focusY;
    this.player.prevX = spot.focusX;
    this.player.prevY = spot.focusY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.cam.x = spot.pose.targetX;
    this.cam.y = spot.pose.targetZ;
    this.cam.prevX = spot.pose.targetX;
    this.cam.prevY = spot.pose.targetZ;
    this.cam.shake = 0;
    this.environment.setBenchmarkOverride(spot.clockHours, spot.weather);
    this.envState = this.environment.getState();
    this.setBenchmarkPose(spot.pose);

    const spawned = this.spawner.populateBenchmarkEntities(
      this.vehicles,
      this.npcs,
      spot.focusX,
      spot.focusY,
      spot.targetNpcs,
      spot.targetVehicles,
      seed
    );

    // Guarantee a framed police cruiser with active siren in wanted screenshot spots
    if (spot.wantedLevel > 0) {
      const policeCar = this.vehicles.find((v) => v.isPolice) ?? this.vehicles[0];
      if (policeCar) {
        policeCar.kind = 'police_cruiser';
        policeCar.isPolice = true;
        policeCar.sirenPhase = 0.85;
        policeCar.x = spot.pose.targetX;
        policeCar.y = spot.pose.targetZ;
        policeCar.prevX = policeCar.x;
        policeCar.prevY = policeCar.y;
        policeCar.vx = 0;
        policeCar.vy = 0;
        policeCar.angle = Math.atan2(
          spot.pose.targetZ - spot.pose.eyeZ,
          spot.pose.targetX - spot.pose.eyeX
        );
        policeCar.prevAngle = policeCar.angle;
      }
    }
    return spawned;
  }

  /**
   * Synchronously renders the current frame and immediately extracts a PNG data URL
   * from the WebGL2 framebuffer (safe even when preserveDrawingBuffer is false).
   */
  public captureFramePng(): string | null {
    this.renderer.render(this.buildRenderState(), 1);
    return this.renderer.captureCanvasPng?.() ?? null;
  }

  public clearBenchmarkMode(): void {
    this.benchmarkActive = false;
    this.benchmarkPose = null;
    this.wanted.reset();
    this.environment.clearBenchmarkOverride();
    this.envState = this.environment.getState();
  }

  /**
   * Loads the default real Greater Chennai Corporation world (`public/geo/`) via
   * `loadRealChennaiWorld()`, upgrading `this.chennaiWorld`, OSM `TrafficGraph`,
   * rail corridors/crossings, and the pedestrian `ChennaiFlowField`.
   */
  public enableRealChennaiGeoData(baseUrl = './geo'): Promise<boolean> {
    if (this.chennaiGeoLoaded) return Promise.resolve(true);
    if (this.chennaiGeoPromise) return this.chennaiGeoPromise;
    if (typeof fetch !== 'function') return Promise.resolve(false);
    this.chennaiGeoPromise = (async () => {
      try {
        const [world, popRes] = await Promise.all([
          loadRealChennaiWorld(baseUrl),
          fetch(`${baseUrl}/ward_population.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        this.chennaiWorld = world;
        this.osmTrafficGraph = world.trafficGraph;
        this.osmRailNetwork = {
          tracks: world.rail.tracks,
          stations: world.rail.stations,
          levelCrossings: world.levelCrossings,
          routeSummary: world.routeSummary,
        };
        const meta = world.meta;
        if (world.isOfflineFallback) {
          this.showToast('Offline mode: showing cached Chennai fallback map');
        }
        const wuPerM = meta.worldScale.macroWuPerMeter || 1.35;
        let minX = -16_000, minZ = -30_000, maxX = 16_000, maxZ = 30_000;
        if (meta.boundaryPolygonWu.length >= 3) {
          minX = Infinity; minZ = Infinity; maxX = -Infinity; maxZ = -Infinity;
          for (let i = 0; i < meta.boundaryPolygonWu.length; i++) {
            const [bx, bz] = meta.boundaryPolygonWu[i];
            if (bx < minX) minX = bx;
            if (bx > maxX) maxX = bx;
            if (bz < minZ) minZ = bz;
            if (bz > maxZ) maxZ = bz;
          }
        }
        this.chennaiFlowField = buildChennaiFlowField({
          minX,
          minZ,
          maxX,
          maxZ,
          wuPerMeter: wuPerM,
          originMeters: CHENNAI_ORIGIN_METERS,
          footpaths: world.footpaths,
          water: world.water,
          rail: world.rail.tracks,
          wardPopulation: popRes as WardPopulationData | null,
        });
        this.chennaiGeoLoaded = true;
        return true;
      } catch {
        this.chennaiGeoPromise = null;
        this.showToast('Offline: geo data unavailable — using fallback map');
        return false;
      }
    })();
    return this.chennaiGeoPromise;
  }

  public getChennaiGeoStatus(): {
    loaded: boolean;
    osmTrafficEdges: number;
    osmRailStations: number;
    osmLevelCrossings: number;
    flowCells: number;
  } {
    return {
      loaded: this.chennaiGeoLoaded,
      osmTrafficEdges: this.osmTrafficGraph ? this.osmTrafficGraph.edges.length : 0,
      osmRailStations: this.osmRailNetwork ? this.osmRailNetwork.stations.length : 0,
      osmLevelCrossings: this.osmRailNetwork ? this.osmRailNetwork.levelCrossings.length : 0,
      flowCells: this.chennaiFlowField ? this.chennaiFlowField.cells.length : 0,
    };
  }

  public ensureChennaiMacroLoaded(): Promise<boolean> {
    return this.renderer.ensureChennaiMacroLoaded?.() ?? Promise.resolve(false);
  }

  public setChennaiMacroFocus(x: number, z: number, distance?: number): void {
    this.renderer.setChennaiMacroFocus?.(x, z, distance);
  }

  public getChennaiMacroFocus(): { x: number; z: number; distance: number } | null {
    return this.renderer.getChennaiMacroFocus?.() ?? null;
  }

  public panChennaiMacro(dx: number, dz: number): void {
    this.renderer.panChennaiMacro?.(dx, dz);
  }

  public zoomChennaiMacro(factor: number): void {
    this.renderer.zoomChennaiMacro?.(factor);
  }

  public stepPlayableChennai(dt: number, input: PlayableChennaiInput): void {
    this.renderer.stepPlayableChennai?.(dt, input);
  }

  public setChennaiPeriod(period: ChennaiPeriod): void {
    this.renderer.setChennaiPeriod?.(period);
    if (period === '2026') {
      this.showToast('2026 Modern Chennai · Metro, MRTS & Towers');
      if (typeof fetch === 'function') {
        void fetchMetroLayer('./geo').then((metro) => {
          if (!metro && this.getChennaiPeriod() === '2026') {
            this.showToast('Metro data not cached yet');
          }
        });
      }
    } else {
      this.showToast('1987 Madras · Period-Authentic Skyline');
    }
    this.emitHud();
  }

  /** Fast-travels between CMRL Metro stations in 2026 mode with fare deduction. */
  public rideChennaiMetroTo(targetX: number, targetZ: number, stationHops = 4): boolean {
    if (this.getChennaiPeriod() !== '2026') {
      this.showToast('Metro did not exist in 1987 Madras');
      return false;
    }
    const dest = findNearestMetroStation(targetX, targetZ, '2026', 1200);
    if (!dest) {
      this.showToast('No operational Metro station nearby');
      return false;
    }
    const fare = computeMetroFareInr(stationHops);
    if (this.save.cash < fare) {
      this.showToast(`Insufficient cash for Metro fare (₹${fare})`);
      return false;
    }
    this.save.cash -= fare;
    this.renderer.teleportPlayableChennai?.(dest.x, dest.z, false);
    this.showToast(`Next stop: ${dest.station.name} (−₹${fare})`);
    this.emitHud();
    return true;
  }

  public getChennaiPeriod(): ChennaiPeriod {
    return this.renderer.getChennaiPeriod?.() ?? '1987';
  }

  public setChennaiOverview(enabled: boolean): void {
    this.renderer.setChennaiOverview?.(enabled);
    this.emitHud();
  }

  public getChennaiOverview(): boolean {
    return this.renderer.getChennaiOverview?.() ?? false;
  }

  public toggleChennaiVehicle(): { entered: boolean; name: string } | null {
    const res = this.renderer.toggleChennaiVehicle?.() ?? null;
    if (res) {
      this.showToast(res.entered ? `Driving ${res.name}` : `Exited ${res.name}`);
      this.emitHud();
    }
    return res;
  }

  /** GTA-style cheat code handler: summons a flyable Helicopter or Aeroplane right ahead of Kai. */
  public summonChennaiAircraft(kind: 'helicopter' | 'aeroplane'): string | null {
    const name = this.renderer.summonChennaiAircraft?.(kind) ?? null;
    if (name) {
      this.showToast(`CHEAT ACTIVATED: ${name} · Press F to fly (Space climb, Shift descend)`);
      this.audio.playHorn();
      this.emitHud();
    }
    return name;
  }

  public honkChennaiVehicle(): void {
    this.renderer.honkChennaiVehicle?.();
    this.audio.playHorn();
  }

  public getSaveSnapshot(): SaveState {
    return { ...this.save };
  }

  private persistCurrentSave(): void {
    this.callbacks.onSaveChanged({ ...this.save });
  }

  /** Returns live period-aware fast-travel nodes with INR fares from the player's current position. */
  public getFastTravelOptions(): Array<{ node: FastTravelNode; quote: FastTravelQuote }> {
    const period = this.getChennaiPeriod();
    const unlocked = (this.save.unlockedRegions ?? ['marina_mylapore']) as RegionId[];
    const cheat = Boolean(this.save.unlockAllRegionsCheat);
    const focus = this.renderer.getChennaiMacroFocus?.();
    const px = focus?.x ?? this.playerX;
    const pz = focus?.z ?? this.playerZ;
    const ll = worldToLatLon(px, pz, 1.35, CHENNAI_ORIGIN_METERS);
    return CHENNAI_FAST_TRAVEL_NODES.filter((n) => n.era === 'both' || period === '2026').map((node) => ({
      node,
      quote: computeFastTravelQuote(ll.lat, ll.lon, node, this.save.cash, period, unlocked, cheat),
    }));
  }

  public travelToFastTravelNode(nodeId: string): boolean {
    const target = CHENNAI_FAST_TRAVEL_NODES.find((n) => n.id === nodeId);
    if (!target) return false;
    const period = this.getChennaiPeriod();
    const unlocked = (this.save.unlockedRegions ?? ['marina_mylapore']) as RegionId[];
    const cheat = Boolean(this.save.unlockAllRegionsCheat);
    const focus = this.renderer.getChennaiMacroFocus?.();
    const ll = worldToLatLon(focus?.x ?? this.playerX, focus?.z ?? this.playerZ, 1.35, CHENNAI_ORIGIN_METERS);
    const quote = computeFastTravelQuote(ll.lat, ll.lon, target, this.save.cash, period, unlocked, cheat);
    if (!quote.allowed) {
      this.showToast(quote.reason ?? 'Route unavailable');
      this.emitHud();
      return false;
    }
    this.save.cash -= quote.fareInr;
    const discovered = new Set(this.save.discoveredFastTravelIds ?? []);
    discovered.add(target.id);
    this.save.discoveredFastTravelIds = Array.from(discovered);
    const dest = chennaiLatLonToMacroWorld(target.lat, target.lon, 1.35);
    this.renderer.teleportPlayableChennai?.(dest.x, dest.z, false);
    this.showToast(`Arrived: ${target.nameEn} (−₹${quote.fareInr})`);
    this.persistCurrentSave?.();
    this.emitHud();
    return true;
  }

  /** Evaluates soft bridge/checkpoint barriers at world `(x, z)` and returns bilingual toast if locked. */
  public checkRegionBarrierAt(x: number, z: number): { allowed: boolean; toastMessage: string | null } {
    const unlocked = (this.save.unlockedRegions ?? ['marina_mylapore']) as RegionId[];
    const res = evaluateRegionAccess(x, z, unlocked, Boolean(this.save.unlockAllRegionsCheat));
    if (!res.allowed && res.toastMessage) {
      this.showToast(res.toastMessage);
    }
    return { allowed: res.allowed, toastMessage: res.toastMessage };
  }

  public getPlayerStats(): PlayerProgressionStats {
    return { ...(this.save.playerStats ?? DEFAULT_PLAYER_STATS) };
  }

  public doGymActivity(activity: 'treadmill' | 'weights' | 'boxing'): PlayerProgressionStats {
    const next = applyGymSession(this.getPlayerStats(), activity);
    this.save.playerStats = next;
    this.showToast(`Gym complete (${activity}) · Fitness ${next.fitness} · Muscle ${next.muscle} · Stamina ${next.stamina}`);
    this.persistCurrentSave?.();
    this.emitHud();
    return next;
  }

  public buyFoodMeal(meal: 'idli_sambar' | 'filter_coffee' | 'biryani' | 'street_bajji'): boolean {
    const res = applyFoodMeal(this.getPlayerStats(), meal);
    if (this.save.cash < res.costInr) {
      this.showToast(`Need ₹${res.costInr} for ${meal.replace('_', ' ')}`);
      return false;
    }
    this.save.cash -= res.costInr;
    this.save.playerStats = res.stats;
    this.showToast(`Meal enjoyed (−₹${res.costInr}) · +${res.healthGain} HP`);
    this.persistCurrentSave?.();
    this.emitHud();
    return true;
  }

  public buyChennaiProperty(propertyId: string): { ok: boolean; reason?: string } {
    const res = purchaseProperty(this.save.ownedPropertyIds ?? [], this.save.cash, propertyId);
    if (!res.ok) {
      this.showToast(res.reason ?? 'Cannot purchase property');
      return { ok: false, reason: res.reason };
    }
    this.save.ownedPropertyIds = res.ownedIds;
    this.save.cash = res.cashInr;
    this.showToast('Property purchased! Passive daily income active.');
    this.persistCurrentSave?.();
    this.emitHud();
    return { ok: true };
  }

  public pinCampaignMission(missionId: string): boolean {
    const mission = CHENNAI_CAMPAIGN_1987.find((m) => m.id === missionId);
    if (!mission) return false;
    const lm = LANDMARK_BY_ID[mission.startLandmarkId];
    if (!lm) return false;
    const pt = chennaiLatLonToMacroWorld(lm.lat, lm.lon, 1.35);
    this.renderer.setPlayableChennaiWaypoint?.({ x: pt.x, z: pt.z });
    this.showToast(`Pinned: ${mission.title} (${lm.nameEn})`);
    this.emitHud();
    return true;
  }

  /** Executes conflict-free QA & aircraft cheat codes. */
  public applyQaCheat(action: QaCheatAction): boolean {
    if (action === 'summon_helicopter') {
      return Boolean(this.summonChennaiAircraft('helicopter'));
    }
    if (action === 'summon_aeroplane') {
      return Boolean(this.summonChennaiAircraft('aeroplane'));
    }
    if (action === 'unlock_all_regions') {
      this.save.unlockAllRegionsCheat = true;
      this.showToast('QA CHEAT: All Chennai Regions Unlocked!');
      this.persistCurrentSave?.();
      this.emitHud();
      return true;
    }
    if (action === 'toggle_period') {
      const next = this.getChennaiPeriod() === '1987' ? '2026' : '1987';
      this.setChennaiPeriod(next);
      this.showToast(`QA CHEAT: Switched Era to ${next === '2026' ? '2026 Modern' : '1987 Madras'}`);
      return true;
    }
    if (action === 'max_stats') {
      this.save.playerStats = {
        fitness: 100,
        muscle: 100,
        stamina: 100,
        drivingSkill: 100,
        weaponSkill: 100,
        respect: 100,
      };
      this.showToast('QA CHEAT: All RPG Stats Maxed (100/100)!');
      this.persistCurrentSave?.();
      this.emitHud();
      return true;
    }
    return false;
  }

  public teleportPlayableChennai(x: number, z: number, overview = false): void {
    this.renderer.teleportPlayableChennai?.(x, z, overview);
    this.emitHud();
  }

  public setPlayableChennaiWaypoint(pt: { x: number; z: number } | null): void {
    this.renderer.setPlayableChennaiWaypoint?.(pt);
    this.emitHud();
  }

  public getPlayableChennaiHud(): PlayableChennaiHudState | null {
    return this.renderer.getPlayableChennaiHud?.() ?? null;
  }

  /**
   * Executes one deterministic fixed-timestep playing tick (used by headless CPU benchmarks & tests).
   */
  public stepDeterministicTick(dt = FIXED_DT): number {
    const t0 = performance.now();
    this.capturePreviousTransforms();
    this.stepPlaying(dt);
    const elapsed = performance.now() - t0;
    this.lastCpuSimMs = elapsed;
    return elapsed;
  }

  private capturePreviousTransforms(): void {
    this.player.prevX = this.player.x;
    this.player.prevY = this.player.y;
    this.player.prevAngle = this.player.angle;
    this.cam.prevX = this.cam.x;
    this.cam.prevY = this.cam.y;

    for (const v of this.vehicles) {
      v.prevX = v.x;
      v.prevY = v.y;
      v.prevAngle = v.angle;
    }
    for (const n of this.npcs) {
      n.prevX = n.x;
      n.prevY = n.y;
      n.prevAngle = n.angle;
    }
    for (const b of this.bullets) {
      b.prevX = b.x;
      b.prevY = b.y;
    }
  }

  private stepTitleDemo(dt: number): void {
    this.worldTime += dt;
    this.cam.demoTime += dt;
    const t = this.cam.demoTime * 0.12;
    const stops = [
      LANDMARKS.regal_cinema ?? { x: 3500, y: 1000 },
      LANDMARKS.neon_lotus ?? { x: 4200, y: 1400 },
      LANDMARKS.commissioner_villa ?? { x: 4300, y: 2700 },
      LANDMARKS.lighthouse ?? { x: 568, y: 3650 },
      LANDMARKS.zafar_fort ?? { x: 1180, y: 820 },
    ];
    const seg = Math.floor(t) % stops.length;
    const next = (seg + 1) % stops.length;
    const frac = t - Math.floor(t);
    const smooth = frac * frac * (3 - 2 * frac);
    this.cam.x = stops[seg].x + (stops[next].x - stops[seg].x) * smooth;
    this.cam.y = stops[seg].y + (stops[next].y - stops[seg].y) * smooth;

    this.spawner.updateAmbientTrafficAndPedestrians(dt, this.cam, this.vehicles, this.npcs);
    this.envState = this.environment.update(dt * 0.2, this.settings);
    stepTrainSimulation(dt, this.train, this.envState.nightLightStrength);
    stepTrainSimulation(dt, this.secondaryTrain, this.envState.nightLightStrength);
    this.updateRain(dt);
    this.updateEffects(dt);
  }

  private stepCutscene(dt: number): void {
    this.worldTime += dt;
    this.cutsceneDirector.update(dt, this.cam, this.npcs);
    if (this.settings.screenShake === false) {
      this.cam.shake = 0;
    }
    this.audio.setListenerPosition(this.cam.x, this.cam.y);
    this.audio.setDistrictAmbience(getDistrictAt(this.cam.x, this.cam.y));
    this.envState = this.environment.update(dt * 0.15, this.settings);
    this.audio.setWeatherAudio(this.envState.rainAudioGain, this.envState.rainAudioFreq);
    this.renderer.setChennaiRaining?.(
      this.envState.weather === 'drizzle' || this.envState.weather === 'heavy_monsoon'
    );
    if (this.envState.thunderTriggerIntensity > 0) {
      this.audio.playThunder(this.envState.thunderTriggerIntensity);
    }
    this.updateRain(dt);
    this.updateEffects(dt);
  }

  private computeMusicIntensity(): MusicIntensity {
    const obj = this.missionRunner.getCurrentObjective();
    const hasBoss = this.npcs.some((n) => n.role === 'boss');
    if (
      this.wanted.level >= 3 ||
      hasBoss ||
      obj?.type === 'RACE_CHECKPOINTS' ||
      obj?.type === 'TIMED_MULTI_DELIVERY' ||
      obj?.type === 'FOLLOW'
    ) {
      return 'chase';
    }
    const stealthAlert = this.npcs.some((n) => n.isStealthGuard && (n.alertLevel ?? 0) >= 20);
    const nearbyHostile = this.npcs.some(
      (n) =>
        (n.role === 'enemy' || (n.role === 'police' && this.wanted.level > 0)) &&
        Math.hypot(n.x - this.player.x, n.y - this.player.y) < 520
    );
    if (
      this.wanted.level >= 1 ||
      stealthAlert ||
      nearbyHostile ||
      obj?.type === 'DEFEND_WAVES' ||
      obj?.type === 'ESCORT'
    ) {
      return 'tension';
    }
    return 'calm';
  }

  private stepPlaying(rawDt: number): void {
    this.worldTime += rawDt;
    if (this.ambientHornCooldown > 0) {
      this.ambientHornCooldown = Math.max(0, this.ambientHornCooldown - rawDt);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateRain(rawDt * 0.25);
      return;
    }

    let dt = rawDt;
    if (this.weaponWheelOpen) {
      dt = rawDt * 0.25;
    } else if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      dt = rawDt * 0.38;
    }

    if (this.radioPopupTimer > 0) this.radioPopupTimer = Math.max(0, this.radioPopupTimer - rawDt);
    if (this.toastTimer > 0) {
      this.toastTimer -= rawDt;
      if (this.toastTimer <= 0) this.toastText = null;
    }
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= rawDt;
      if (this.subtitleTimer <= 0) {
        this.subtitleText = null;
        this.subtitleSpeaker = null;
      }
    }

    this.envState = this.environment.update(rawDt, this.settings);
    this.audio.setListenerPosition(this.player.x, this.player.y);
    this.audio.setDistrictAmbience(getDistrictAt(this.player.x, this.player.y));
    this.audio.setMusicIntensity(this.computeMusicIntensity());
    this.audio.setWeatherAudio(this.envState.rainAudioGain, this.envState.rainAudioFreq);
    this.renderer.setChennaiRaining?.(
      this.envState.weather === 'drizzle' || this.envState.weather === 'heavy_monsoon'
    );
    if (this.envState.thunderTriggerIntensity > 0) {
      this.audio.playThunder(this.envState.thunderTriggerIntensity);
    }

    const combatHooks = this.getCombatHooks();
    const simQ = this.getActiveSimQuality();
    if (this.emergencyDispatchCooldown > 0) {
      this.emergencyDispatchCooldown = Math.max(0, this.emergencyDispatchCooldown - rawDt);
    }
    if (this.gasStationToastCooldown > 0) {
      this.gasStationToastCooldown = Math.max(0, this.gasStationToastCooldown - rawDt);
    }
    const searchZone = this.wanted.getSearchZone();

    {
      const move = this.input.getMoveVector();
      const input: PlayableChennaiInput = {
        forward: this.input.isActionHeld('moveUp'),
        backward: this.input.isActionHeld('moveDown'),
        left: this.input.isActionHeld('moveLeft'),
        right: this.input.isActionHeld('moveRight'),
        sprint: this.input.isActionHeld('sprint'),
        handbrake: this.input.isActionHeld('handbrake'),
        stickX: Math.abs(move.x) > 0.05 ? move.x : undefined,
        stickY: Math.abs(move.y) > 0.05 ? move.y : undefined,
      };
      this.renderer.stepPlayableChennai?.(dt, input);
      this.hudEmitTimer = (this.hudEmitTimer ?? 0) + rawDt;
      if (this.hudEmitTimer >= 0.065) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }
      return;
    }

    this.updatePlayer(dt, combatHooks);
    this.vehiclePhysics.update(
      dt,
      this.player,
      this.cam,
      this.wanted.level,
      this.vehicles,
      this.npcs,
      {
        isKeyHeld: (k) => this.input.isHeld(k),
        getDriveInput: () => this.input.getDriveInput(),
        onCrashAudio: (i) => this.audio.playCrash(i, { x: this.player.x, y: this.player.y }),
        onHitstop: (d) => {
          this.hitstopTimer = Math.max(this.hitstopTimer, d);
        },
        onAddSkid: (x1, y1, x2, y2) => this.addSkid(x1, y1, x2, y2),
        onSpawnParticle: (x, y, vx, vy, sz, col, life, kind) =>
          this.spawnParticle(x, y, vx, vy, sz, col, life, kind),
        onSpawnBurst: (x, y, col, cnt, spd, kind) => this.spawnBurst(x, y, col, cnt, spd, kind),
        onDamageNpc: (npc, dmg, byPlayer) =>
          this.combat.damageNpc(npc, dmg, byPlayer, this.cam, this.npcs, combatHooks),
        onAddWantedHeat: (amt) => this.wanted.addHeat(amt, () => this.audio.playSirenChirp()),
        onReportCrime: (crime, cx, cy, witnessed, policeOnScene) =>
          this.reportCrime(crime, cx, cy, witnessed, policeOnScene),
        onTrafficHorn: (hx, hy) => {
          if (this.ambientHornCooldown <= 0) {
            this.ambientHornCooldown = 3.2;
            this.audio.playHorn({ x: hx, y: hy });
          }
        },
        onCrashAlert: (x, y) => {
          this.ai.alertPedestrians(this.npcs, x, y, 270, 'crash');
          this.tryDispatchEmergencyResponder(x, y, 'crash', simQ);
        },
        onSpikeStripHit: (veh) => {
          if (veh.driverIsPlayer) {
            this.showToast('SPIKE STRIP! Tires Punctured — Visit Marina Custom Garage');
            this.showSubtitle('POLICE DISPATCH', 'Target tires spiked! Move in for the arrest.', 4.0);
          }
        },
        onVehicleDestroyed: (veh, byPlayer) => {
          this.audio.playExplosion();
          this.spawnBurst(veh.x, veh.y, '#ff9e3d', 22, 220, 'spark');
          this.spawnBurst(veh.x, veh.y, '#475569', 14, 120, 'smoke');
          if (veh.id === this.player.vehicleId) {
            this.player.vehicleId = null;
          }
          if (byPlayer) {
            this.reportCrime(
              veh.isPolice ? 'destroy_police_vehicle' : 'vehicle_explosion',
              veh.x,
              veh.y,
              true,
              veh.isPolice
            );
          }
        },
      },
      this.worldTime,
      this.spikeStrips,
      {
        smartTrafficEnabled: simQ.smartTrafficEnabled,
        searchZone,
        rainIntensity: this.envState.rainDensity,
        trains: this.trainsPair,
      }
    );
    if (!this.activeInterior) {
      const drive = this.input.getDriveInput();
      for (let i = 0; i < this.trainsPair.length; i++) {
        const tr = this.trainsPair[i];
        const isDriven =
          tr.playerMode === 'driver' &&
          this.player.trainMode === 'driver' &&
          this.player.boardedTrainId === tr.id;
        let ctrl: TrainDriveControls | undefined;
        if (isDriven) {
          this.trainDriveControlsScratch.throttle = drive.throttle;
          this.trainDriveControlsScratch.emergencyBrake = drive.handbrake;
          this.trainDriveControlsScratch.hornPressed = this.input.isHeld('h');
          ctrl = this.trainDriveControlsScratch;
        }
        stepTrainSimulation(
          dt,
          tr,
          this.envState.nightLightStrength,
          {
            onTrainHorn: (hx, hy) => {
              this.audio.playTrainHorn({ x: hx, y: hy });
            },
            onStationArrive: (_sx, _sy, name) => {
              if (
                this.player.trainMode &&
                this.player.trainMode !== 'none' &&
                this.player.boardedTrainId === tr.id &&
                name
              ) {
                this.showToast(`${tr.lineName} · Stopped at ${name}`);
              }
            },
            onTrainDerail: (derailedTrain) => {
              this.audio.playExplosion({ x: derailedTrain.x, y: derailedTrain.y });
              this.spawnBurst(derailedTrain.x, derailedTrain.y, '#ff6b4a', 24, 210, 'spark');
              this.cam.shake = Math.max(this.cam.shake, 24);
              if (this.player.boardedTrainId === derailedTrain.id) {
                this.exitTrain(true);
                this.combat.damagePlayer(this.player, this.cam, 18, combatHooks);
                this.showToast('TRAIN DERAILED ON CURVE! Slow down before tight bends!');
              }
            },
          },
          ctrl
        );
        resolveTrainCollisions(tr, this.vehicles, this.player, {
          onCrashImpact: (cx, cy, isPlayer, dmg) => {
            const spd = Math.abs(tr.speedS);
            if (spd > 28 || isPlayer) {
              this.audio.playCrash(Math.min(1, spd / 420 + 0.35), { x: cx, y: cy });
              this.spawnBurst(cx, cy, '#ffd166', 10, 120, 'spark');
            }
            if (isPlayer) {
              this.cam.shake = Math.max(this.cam.shake, Math.min(18, 8 + dmg * 0.4));
            }
          },
        });
      }

      // Functional Anna Salai Gas Station & Service Bay (slowly repairs & restores punctured tyres)
      if (this.player.vehicleId !== null) {
        const activeVehId = this.player.vehicleId;
        for (let vi = 0; vi < this.vehicles.length; vi++) {
          const veh = this.vehicles[vi];
          if (veh.id !== activeVehId) continue;
          const spec = VEHICLE_SPECS[veh.kind];
          const spd = Math.hypot(veh.vx, veh.vy);
          const dist = Math.hypot(veh.x - GAS_STATION_SERVICE_BAY.x, veh.y - GAS_STATION_SERVICE_BAY.y);
          if (
            dist <= GAS_STATION_SERVICE_BAY.radius &&
            spd < 95 &&
            (veh.hp < spec.maxHp || veh.tiresPopped)
          ) {
            veh.hp = Math.min(spec.maxHp, veh.hp + dt * 36);
            if (veh.tiresPopped) veh.tiresPopped = false;
            if (Math.random() < dt * 4) {
              this.spawnParticle(veh.x, veh.y, 0, -24, 5, '#00e5ff', 0.45, 'spark');
            }
            if (this.gasStationToastCooldown <= 0) {
              this.audio.playPickup();
              this.showToast(`${GAS_STATION_SERVICE_BAY.name} · Servicing Vehicle`);
              this.gasStationToastCooldown = 4.5;
            }
          }
          break;
        }
      }
    }
    if (!this.benchmarkActive && !this.activeInterior) {
      const pop = resolveAdaptivePopulationCaps(
        simQ.maxAmbientPedestrians,
        simQ.maxAmbientTraffic,
        this.envState.clockHours
      );
      this.spawner.updateAmbientTrafficAndPedestrians(dt, this.cam, this.vehicles, this.npcs, {
        maxTraffic: pop.targetTraffic,
        maxPedestrians: pop.targetPedestrians,
        rainIntensity: this.envState.rainDensity,
      });
    }
    this.ai.update(
      dt,
      this.worldTime,
      this.player,
      this.npcs,
      {
        onFireNpcBullet: (npc, friendly, offset, opts) =>
          this.combat.fireNpcBullet(npc, friendly, this.bullets, combatHooks, offset, opts),
        onMeleeDamagePlayer: (dmg) => this.combat.damagePlayer(this.player, this.cam, dmg, combatHooks),
        onPedestrianReportedCrime: (rx, ry) => {
          const res = this.reportCrime('witness_report', rx, ry, true, false);
          if (res.accepted) {
            this.showToast(
              res.escalated
                ? 'Witness Called Police · 1★ Units Dispatched'
                : 'Witness Updated Police on Your Location!'
            );
          }
        },
        onStealthSpotted: (guard) => {
          this.missionRunner.notifyStealthSpotted(guard, this.npcs, this.getMissionHooks());
        },
        onBossPhaseChange: (boss, newPhase) => {
          this.cam.shake = Math.max(this.cam.shake, 10);
          this.spawnBurst(boss.x, boss.y, '#ffd166', 20, 170, 'spark');
          this.audio.playExplosion({ x: boss.x, y: boss.y });
          this.showToast(`${boss.name ?? 'BOSS'} · PHASE ${newPhase}!`);
          const line =
            boss.archetype === 'boss_rathnavel'
              ? newPhase === 2
                ? 'Send the dock guards! Burn the pier if you have to!'
                : 'You think you can bury the Maharaja, Karthik?!'
              : 'Lock down the crates! Box Devaraj against the water!';
          this.showSubtitle(boss.name ?? 'BOSS', line, 4.5);
          if (newPhase === 2) {
            this.spawner.spawnMissionEnemies(this.npcs, boss.x, boss.y, 2, 'rathnavel_guards');
          }
        },
        onBossThrowMolotov: (boss, angle) => {
          this.combat.throwProjectile(
            'molotov',
            boss.x,
            boss.y,
            angle,
            false,
            this.thrownProjectiles,
            310
          );
        },
      },
      {
        clockHours: this.envState.clockHours,
        rainIntensity: this.envState.rainDensity,
        socialSchedulesEnabled: simQ.socialSchedulesEnabled,
        searchZone,
        wantedLevel: this.wanted.level,
        flowField: this.chennaiFlowField,
        streamFocusX: this.cam.x,
        streamFocusZ: this.cam.y,
      }
    );
    this.combat.updateBullets(
      dt,
      this.player,
      this.cam,
      this.npcs,
      this.bullets,
      combatHooks,
      this.vehicles
    );
    this.combat.updateThrownAndFire(
      dt,
      this.player,
      this.cam,
      this.npcs,
      this.thrownProjectiles,
      this.fireZones,
      combatHooks,
      this.vehicles
    );
    this.updateParticles(dt);
    this.updateEffects(rawDt);

    this.wanted.update(
      dt,
      this.player,
      this.vehicles,
      this.npcs,
      {
        lockedHeat: this.missionRunner.activeMission?.id === 'm25_last_broadcast',
        hasLineOfSight: (x1, y1, x2, y2) => this.hasBuildingLineOfSight(x1, y1, x2, y2),
        hidingSpots: this.hidingSpots,
        inInterior: this.activeInterior !== null,
        onEnteredHideout: (name) => this.showToast(`Hidden in ${name} · Stay Low!`),
        onSirenChirp: () => this.audio.playSirenChirp(),
        onHeatCleared: () => this.showToast('Wanted Level Cleared · Evaded Police'),
        onPlayerBusted: () => {
          this.clearTrainBoarding();
          this.audio.playWastedSting();
          this.input.clearHeld();
          this.mode = 'PAUSED';
          if (this.missionRunner.activeMission) {
            this.missionRunner.failCurrentMission('Arrested by Marina Police.');
          }
          this.callbacks.onPlayerDown(
            'BUSTED',
            'Arrested by Marina Police.',
            this.missionRunner.hasCheckpointRetry()
          );
        },
        onSpawnPoliceCruiser: (x, y, angle) => {
          const prof = getStarResponseProfile(this.wanted.level);
          const roadSpot = this.trafficGraph.pickEdgeNearRing(
            this.player.x,
            this.player.y,
            prof.spawnMinDistWu,
            prof.spawnMaxDistWu,
            this.rng
          );
          if (roadSpot) {
            const heading = Math.atan2(this.player.y - roadSpot.y, this.player.x - roadSpot.x);
            this.spawner.spawnVehicle(
              this.vehicles,
              'police_cruiser',
              roadSpot.x,
              roadSpot.y,
              heading,
              false
            );
          } else {
            this.spawner.spawnVehicle(this.vehicles, 'police_cruiser', x, y, angle, false);
          }
        },
        onSpawnArmouredVan: (x, y, angle) => {
          const prof = getStarResponseProfile(this.wanted.level);
          const roadSpot = this.trafficGraph.pickEdgeNearRing(
            this.player.x,
            this.player.y,
            prof.spawnMinDistWu,
            prof.spawnMaxDistWu + 80,
            this.rng
          );
          const van = roadSpot
            ? this.spawner.spawnVehicle(
                this.vehicles,
                'armoured_van',
                roadSpot.x,
                roadSpot.y,
                Math.atan2(this.player.y - roadSpot.y, this.player.x - roadSpot.x),
                false
              )
            : this.spawner.spawnVehicle(this.vehicles, 'armoured_van', x, y, angle, false);
          van.isPolice = true;
        },
        onSpawnPoliceOfficer: (x, y, weapon, hp) => {
          this.spawner.spawnPoliceOfficer(
            this.npcs,
            x,
            y,
            this.player.x,
            this.player.y,
            undefined,
            weapon,
            hp
          );
        },
        onBackupDispatched: (district, stars, label) => {
          this.showSubtitle(
            'POLICE DISPATCH',
            `${label ?? `Code ${stars}`} rolling into ${DISTRICT_LABELS[district]} — establish perimeter!`,
            3.6
          );
        },
        onDeployRoadblock: (px, py, pvx, pvy, stars = 3) => {
          const site = this.trafficGraph.findRoadblockSiteAhead(px, py, pvx, pvy, 560);
          if (site) {
            this.spawner.spawnRoadblock(
              this.vehicles,
              this.npcs,
              this.spikeStrips,
              site.x,
              site.y,
              site.roadAngle,
              site.crossAngle,
              px,
              py,
              stars
            );
            this.showToast(
              stars >= 4
                ? 'TACTICAL ARMOURED ROADBLOCK AHEAD!'
                : 'POLICE ROADBLOCK & SPIKE STRIP AHEAD!'
            );
          }
        },
      },
      this.spikeStrips
    );

    this.updateCollectiblesAndStunts();
    this.missionRunner.update(
      dt,
      this.player,
      this.wanted.level,
      this.npcs,
      this.save,
      this.getMissionHooks()
    );
    this.updateRain(rawDt);

    // Sync simulation world anchor (3D camera framing is owned by ThreeRenderer/viceCamera.ts)
    if (!this.benchmarkPose) {
      this.cam.x = this.player.x;
      this.cam.y = this.player.y;
    }
    this.cam.shake =
      this.settings.screenShake === false ? 0 : Math.max(0, this.cam.shake - rawDt * 28);

    if (this.autosavePulse > 0) {
      this.autosavePulse = Math.max(0, this.autosavePulse - rawDt);
    }
    this.autosaveAccum += rawDt;
    if (this.autosaveAccum >= 45) {
      this.autosaveAccum = 0;
      this.autosavePulse = 2.6;
      this.callbacks.onAutosave?.({ ...this.save });
    }

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private triggerDodgeRoll(): void {
    if (this.player.vehicleId !== null) return;
    if ((this.player.dodgeCooldown ?? 0) > 0) return;

    const rawMove = this.input.getMoveVector();
    const move = cameraRelativeMove(rawMove.x, rawMove.y, this.renderer.getCameraYaw?.() ?? 0);
    let dx = move.x;
    let dy = move.y;

    const mag = Math.hypot(dx, dy);
    if (mag > 0.1) {
      dx /= mag;
      dy /= mag;
    } else {
      dx = Math.cos(this.player.angle);
      dy = Math.sin(this.player.angle);
    }

    this.player.dodgeDirX = dx;
    this.player.dodgeDirY = dy;
    this.player.dodgeTimer = 0.28;
    this.player.dodgeCooldown = 1.05;
    this.audio.playStuntWhoosh();
    this.spawnBurst(this.player.x, this.player.y, '#00e5ff', 9, 130, 'spark');
  }

  private updatePlayer(dt: number, combatHooks: CombatHooks): void {
    this.player.attackCooldown = Math.max(0, this.player.attackCooldown - dt);
    this.player.meleeSwingTimer = Math.max(0, this.player.meleeSwingTimer - dt);
    this.player.shootAnimTimer = Math.max(0, (this.player.shootAnimTimer ?? 0) - dt);
    this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);
    this.player.dodgeTimer = Math.max(0, (this.player.dodgeTimer ?? 0) - dt);
    this.player.dodgeCooldown = Math.max(0, (this.player.dodgeCooldown ?? 0) - dt);
    this.player.vehicleInteractTimer = Math.max(0, (this.player.vehicleInteractTimer ?? 0) - dt);

    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (!v) {
        this.player.vehicleId = null;
      } else {
        this.player.x = v.x;
        this.player.y = v.y;
        this.player.vx = v.vx;
        this.player.vy = v.vy;
        this.player.angle = v.angle;
        this.player.isAiming = false;
        return;
      }
    }

    if (this.player.trainMode && this.player.trainMode !== 'none') {
      const tr = this.getBoardedTrain();
      if (!tr) {
        this.clearTrainBoarding();
      } else {
        const car = tr.cars[Math.min(tr.boardedCarIndex, tr.cars.length - 1)] ?? tr.cars[0];
        this.player.x = car.x;
        this.player.y = car.z;
        this.player.angle = Math.PI * 0.5 - car.yaw;
        this.player.vx = Math.sin(car.yaw) * tr.speedS;
        this.player.vy = Math.cos(car.yaw) * tr.speedS;
        this.player.isAiming = false;
        return;
      }
    }

    const rawMove = this.input.getMoveVector();
    const camYaw = this.renderer.getCameraYaw?.() ?? 0;
    const move = cameraRelativeMove(rawMove.x, rawMove.y, camYaw);
    const ix = move.x;
    const iy = move.y;

    // Optional Q/E manual keyboard orbit (strafe auto-follow is handled cleanly by ThreeRenderer after 1.5s idle)
    const orbitLeft = this.input.isHeld('q') ? -1 : 0;
    const orbitRight = this.input.isHeld('e') ? 1 : 0;
    if (orbitLeft !== 0 || orbitRight !== 0) {
      this.renderer.adjustCameraOrbit?.((orbitLeft + orbitRight) * dt * 2.1, 0);
    }

    const padAim = this.input.getAimVector();
    const isAiming = Boolean(padAim) || this.input.isActionHeld('fire') || (this.player.shootAnimTimer ?? 0) > 0;
    this.player.isAiming = isAiming;

    let aimAngle = camYaw;
    if (padAim) {
      const aimVec = cameraRelativeMove(padAim.x, padAim.y, camYaw);
      aimAngle = Math.atan2(aimVec.y, aimVec.x);
    }

    if ((this.player.dodgeTimer ?? 0) > 0) {
      this.player.vx = (this.player.dodgeDirX ?? Math.cos(this.player.angle)) * 395;
      this.player.vy = (this.player.dodgeDirY ?? Math.sin(this.player.angle)) * 395;
      this.player.walkCycle += dt * 18;
    } else {
      // Light arcade sprint stamina + weapon reload tick
      const maxStamina = this.player.maxStamina ?? 100;
      let stamina = this.player.stamina ?? maxStamina;
      let exhausted = Math.max(0, (this.player.exhaustedTimer ?? 0) - dt);
      const isMoving = Math.hypot(ix, iy) > 0.1;
      const wantsSprint = this.input.isActionHeld('sprint') && !isAiming && isMoving && exhausted <= 0;
      const sprinting = wantsSprint && stamina > 1;
      if (sprinting) {
        stamina = Math.max(0, stamina - 22 * dt);
        if (stamina <= 0) exhausted = 0.6;
      } else {
        stamina = Math.min(maxStamina, stamina + (isMoving ? 34 : 48) * dt);
      }
      this.player.stamina = stamina;
      this.player.maxStamina = maxStamina;
      this.player.exhaustedTimer = exhausted;

      updatePlayerReload(dt, this.player);

      stepOnFootMovementCurve(
        {
          curVx: this.player.vx,
          curVy: this.player.vy,
          curAngle: this.player.angle,
          inputX: ix,
          inputY: iy,
          sprinting,
          aiming: isAiming,
          aimAngle,
          dt,
        },
        this.onFootMoveScratch
      );
      this.player.vx = this.onFootMoveScratch.vx;
      this.player.vy = this.onFootMoveScratch.vy;
      this.player.angle = this.onFootMoveScratch.angle;
      this.player.walkCycle += this.onFootMoveScratch.walkCycleDelta;
    }

    const nextX = this.player.x + this.player.vx * dt;
    const nextY = this.player.y + this.player.vy * dt;
    if (this.activeInterior) {
      if (!isBlockedInsideInterior(this.activeInterior, nextX, this.player.y, 12)) this.player.x = nextX;
      if (!isBlockedInsideInterior(this.activeInterior, this.player.x, nextY, 12)) this.player.y = nextY;
    } else {
      if (!this.collision.isBlockedForFoot(nextX, this.player.y, 12)) this.player.x = nextX;
      if (!this.collision.isBlockedForFoot(this.player.x, nextY, 12)) this.player.y = nextY;

      // Subtle motion dust / monsoon splash puffs on brisk sprint strides & dodge rolls
      const footSpd = Math.hypot(this.player.vx, this.player.vy);
      const isRolling = (this.player.dodgeTimer ?? 0) > 0;
      if ((footSpd > 175 || isRolling) && this.rng.chance(isRolling ? 0.42 : 0.16)) {
        const wetGround = this.envState.rainDensity > 0.15;
        this.spawnParticle(
          this.player.x - this.player.vx * 0.03 + this.rng.range(-5, 5),
          this.player.y - this.player.vy * 0.03 + this.rng.range(-5, 5),
          -this.player.vx * 0.12 + this.rng.range(-14, 14),
          -this.player.vy * 0.12 + this.rng.range(-14, 14),
          wetGround ? 2.4 : this.rng.range(3.2, 5.2),
          wetGround ? '#a5f3fc' : 'rgba(210, 198, 178, 0.36)',
          wetGround ? 0.22 : 0.34,
          wetGround ? 'dot' : 'smoke'
        );
      }
    }

    if (
      !this.activeInterior &&
      this.input.isActionHeld('fire') &&
      this.player.attackCooldown <= 0 &&
      (this.player.dodgeTimer ?? 0) <= 0
    ) {
      this.combat.performPlayerAttack(
        this.player,
        this.cam,
        this.wanted.level,
        this.npcs,
        this.bullets,
        combatHooks,
        this.thrownProjectiles,
        this.vehicles
      );
    }
  }

  private handleInteractOrVehicle(): void {
    if (!this.renderer.getChennaiOverview?.()) {
      const svc = this.renderer.triggerChennaiService?.();
      if (svc) {
        if (svc.kind === 'safehouse') {
          this.player.hp = this.player.maxHp;
          this.player.armour = this.player.maxArmour;
          this.player.stamina = this.player.maxStamina ?? 100;
          this.wanted.reset();
          this.autosavePulse = 2.6;
          this.callbacks.onAutosave?.({ ...this.save });
        } else if (svc.kind === 'tea_stall') {
          this.player.hp = this.player.maxHp;
          this.player.stamina = this.player.maxStamina ?? 100;
        } else if (svc.kind === 'garage' && svc.repairedVehicle) {
          this.wanted.reset();
        } else if (svc.kind === 'arms') {
          for (const wid of this.save.unlockedWeapons) {
            if (wid === 'fists' || wid === 'pipe') continue;
            const clip = WEAPONS[wid].ammoPerClip;
            grantPlayerAmmo(this.player, wid, clip * 4);
          }
        }
        this.audio.playPickup();
        this.showToast(svc.message);
        this.emitHud();
        return;
      }
      this.toggleChennaiVehicle();
      return;
    }
    // Stage 5: Inside a 3D Interior Cell — interact with Shopkeeper Counter or Exit Door
    if (this.activeInterior) {
      if (isNearInteriorExit(this.activeInterior, this.player.x, this.player.y)) {
        this.exitInterior();
        return;
      }
      if (isNearInteriorCounter(this.activeInterior, this.player.x, this.player.y) && this.callbacks.onOpenShop) {
        const shop = SHOPS.find((s) => s.id === this.activeInterior?.shopId);
        if (shop) {
          this.input.clearHeld();
          this.mode = 'PAUSED';
          this.callbacks.onOpenShop(shop);
          this.emitHud();
        }
        return;
      }
      // Allow pressing F anywhere inside if standing near doorway edge
      return;
    }

    const missionHooks = this.getMissionHooks();
    if (this.missionRunner.tryCompleteInteract(this.player, this.save, missionHooks)) {
      this.emitHud();
      return;
    }

    const nearbyShop = this.findNearbyShop();
    if (nearbyShop) {
      // On foot: walk straight into the real 3D interior room! Driving in a car opens garage service directly.
      if (this.player.vehicleId === null) {
        this.enterInterior(nearbyShop);
        return;
      }
      if (this.callbacks.onOpenShop) {
        this.input.clearHeld();
        this.mode = 'PAUSED';
        this.callbacks.onOpenShop(nearbyShop);
        this.emitHud();
        return;
      }
    }

    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (v) {
        v.driverIsPlayer = false;
        v.doorOpenTimer = 0.65;
        const spec = VEHICLE_SPECS[v.kind];
        const exitX = spec.isBoat ? Math.min(v.x, BAY_EAST_X - 45) : v.x + Math.cos(v.angle - Math.PI / 2) * 34;
        const exitY = spec.isBoat ? Math.min(v.y, SEA_START_Y - 38) : v.y + Math.sin(v.angle - Math.PI / 2) * 34;
        const spot = this.collision.findSafeSpotNear(exitX, exitY);
        this.teleportPlayer(spot.x, spot.y);
      }
      this.player.vehicleId = null;
      this.player.vehicleInteractTimer = 0.25;
      this.emitHud();
      return;
    }

    if (this.player.trainMode && this.player.trainMode !== 'none') {
      this.exitTrain();
      return;
    }

    let closest: VehicleEntity | null = null;
    let bestDist = Infinity;
    for (const v of this.vehicles) {
      const limit = VEHICLE_SPECS[v.kind].isBoat ? 124 : 78;
      const d = Math.hypot(v.x - this.player.x, v.y - this.player.y);
      if (d < limit && d < bestDist) {
        bestDist = d;
        closest = v;
      }
    }
    const trainMatch = findNearestBoardableTrainCar(this.player.x, this.player.y, this.trainsPair);
    if (trainMatch && (!closest || trainMatch.dist <= bestDist)) {
      const tr = trainMatch.train;
      tr.playerMode = 'driver';
      tr.boardedCarIndex = 0;
      this.player.trainMode = 'driver';
      this.player.boardedTrainId = tr.id;
      this.player.isAiming = false;
      this.audio.playTrainHorn({ x: tr.x, y: tr.y });
      this.audio.playPickup();
      this.showToast(`Driving ${tr.lineName} Cab · W/S Throttle · SPACE E-Brake · H Horn`);
      this.emitHud();
      return;
    }
    if (closest) {
      const wasTraffic = closest.isTraffic;
      closest.driverIsPlayer = true;
      closest.isTraffic = false;
      closest.doorOpenTimer = 0.65;
      this.player.vehicleId = closest.id;
      this.audio.playPickup();
      if (closest.isPolice) {
        this.reportCrime('steal_police_vehicle', closest.x, closest.y, true, true);
      } else if (wasTraffic) {
        const copNearby =
          this.npcs.some(
            (n) =>
              n.role === 'police' &&
              Math.hypot(n.x - closest.x, n.y - closest.y) < 340 &&
              this.hasBuildingLineOfSight(n.x, n.y, closest.x, closest.y)
          ) ||
          this.vehicles.some(
            (v) =>
              v.isPolice &&
              !v.driverIsPlayer &&
              Math.hypot(v.x - closest.x, v.y - closest.y) < 380 &&
              this.hasBuildingLineOfSight(v.x, v.y, closest.x, closest.y)
          );
        const witnessed =
          copNearby ||
          this.npcs.some(
            (n) =>
              n.role === 'civilian' &&
              Math.hypot(n.x - closest.x, n.y - closest.y) < 300 &&
              this.hasBuildingLineOfSight(n.x, n.y, closest.x, closest.y)
          );
        if (witnessed) {
          this.reportCrime('car_theft', closest.x, closest.y, true, copNearby);
        }
      }
      this.missionRunner.notifyEnteredVehicle(closest.kind, this.player, this.save, missionHooks);
      this.emitHud();
    }
  }

  private getBoardedTrain(): TrainSimState | null {
    if (!this.player.trainMode || this.player.trainMode === 'none') return null;
    for (let i = 0; i < this.trainsPair.length; i++) {
      if (this.trainsPair[i].id === this.player.boardedTrainId) {
        return this.trainsPair[i];
      }
    }
    return null;
  }

  private clearTrainBoarding(): void {
    this.player.trainMode = 'none';
    this.player.boardedTrainId = null;
    for (let i = 0; i < this.trainsPair.length; i++) {
      this.trainsPair[i].playerMode = 'none';
      this.trainsPair[i].boardedCarIndex = 0;
    }
  }

  private exitTrain(derailed = false): void {
    const tr = this.getBoardedTrain();
    const car = tr
      ? (tr.cars[Math.min(tr.boardedCarIndex, tr.cars.length - 1)] ?? tr.cars[0])
      : null;
    if (car) {
      const cosY = Math.cos(car.yaw);
      const sinY = Math.sin(car.yaw);
      const rightX = car.x + cosY * 72;
      const rightY = car.z - sinY * 72;
      const leftX = car.x - cosY * 72;
      const leftY = car.z + sinY * 72;
      const candX = !this.collision.isBlockedForFoot(rightX, rightY, 12) ? rightX : leftX;
      const candY = !this.collision.isBlockedForFoot(rightX, rightY, 12) ? rightY : leftY;
      const spot = this.collision.findSafeSpotNear(candX, candY);
      this.teleportPlayer(spot.x, spot.y);
      this.player.angle = Math.PI * 0.5 - car.yaw;
      this.player.prevAngle = this.player.angle;
    }
    this.clearTrainBoarding();
    this.player.vehicleInteractTimer = 0.25;
    if (!derailed) {
      this.showToast('Disembarked Madras Suburban Train');
    }
    this.emitHud();
  }

  private handleTrainPassengerInteract(): boolean {
    if (this.activeInterior || this.player.vehicleId !== null) return false;
    if (this.player.trainMode && this.player.trainMode !== 'none') {
      this.exitTrain();
      return true;
    }
    const match = findNearestBoardableTrainCar(this.player.x, this.player.y, this.trainsPair);
    if (!match) return false;
    const tr = match.train;
    const carIdx = match.isLocomotive ? Math.min(1, tr.cars.length - 1) : match.carIndex;
    tr.playerMode = 'passenger';
    tr.boardedCarIndex = carIdx;
    this.player.trainMode = 'passenger';
    this.player.boardedTrainId = tr.id;
    this.player.isAiming = false;
    this.audio.playPickup();
    this.showToast(`Boarded ${tr.lineName} Coach · [SPACE] Skip to Next Station`);
    this.emitHud();
    return true;
  }

  private handleTrainFastSkip(): void {
    if (this.player.trainMode !== 'passenger') return;
    const tr = this.getBoardedTrain();
    if (!tr) return;
    const arrived = fastSkipTrainToNextStation(tr, this.player, {
      onStationArrive: (sx, sy, name) => {
        this.audio.playTrainHorn({ x: sx, y: sy });
        this.audio.playPickup();
        if (name) {
          this.showToast(`Arrived at ${name}`);
        }
      },
    });
    if (arrived) {
      this.snapCamera(this.player.x, this.player.y);
      this.emitHud();
    }
  }

  private updateCollectiblesAndStunts(): void {
    for (const reel of FILM_REELS) {
      if (this.collectedReelSet.has(reel.id)) continue;
      if (Math.hypot(this.player.x - reel.x, this.player.y - reel.y) < 34) {
        this.collectedReelSet.add(reel.id);
        this.save = {
          ...this.save,
          collectedReels: [...this.save.collectedReels, reel.id],
          cash: this.save.cash + 250,
        };
        this.audio.playPickup();
        this.spawnBurst(reel.x, reel.y, '#ffd166', 14, 130);
        this.showToast(
          `Film Reel Found (${this.save.collectedReels.length}/${FILM_REELS.length}) · +₹250`
        );
        this.callbacks.onSaveChanged({ ...this.save });
      }
    }

    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (v && v.airTimer <= 0 && Math.hypot(v.vx, v.vy) > 220) {
        for (const ramp of STUNT_RAMPS) {
          if (Math.hypot(v.x - ramp.x, v.y - ramp.y) < 36) {
            v.airTimer = 0.85;
            this.slowMoTimer = 0.65;
            this.audio.playStuntWhoosh();
            this.spawnBurst(v.x, v.y, '#00e5ff', 16, 160);
            const firstTime = !this.save.completedJumps.includes(ramp.id);
            if (firstTime) {
              this.save = {
                ...this.save,
                completedJumps: [...this.save.completedJumps, ramp.id],
                cash: this.save.cash + 400,
              };
              this.callbacks.onSaveChanged({ ...this.save });
            }
            this.showToast(
              firstTime ? `STUNT JUMP: ${ramp.name} · +₹400` : `AIRTIME: ${ramp.name}!`
            );
            break;
          }
        }
      }
    }
  }

  // =========================================================
  // HELPERS, COLLISION, PARTICLES & HOOK FACTORIES
  // =========================================================
  private createWorldCollision(): WorldCollision {
    const collidesBuilding = (x: number, y: number, r: number): boolean =>
      BUILDING_GRID.collidesCircle(x, y, r);

    const pier = LIGHTHOUSE_PIER;
    const pierMaxY = pier ? pier.y + pier.h - 12 : SEA_START_Y + 460;

    const isInLighthousePier = (x: number, y: number): boolean => {
      if (!pier) return false;
      return x >= pier.x - 8 && x <= pier.x + pier.w + 8 && y >= SEA_START_Y - 30 && y <= pierMaxY;
    };

    const isBlockedForFoot = (x: number, y: number, r: number): boolean => {
      if (x < 120 || x > BAY_EAST_X - 18 || y < 140) return true;
      if (y > SEA_START_Y - 12 && !isInLighthousePier(x, y)) return true;
      if (y > pierMaxY) return true;
      if (isWaterBlockedForLand(x, y, r * 0.5)) return true;
      return collidesBuilding(x, y, r);
    };

    const isBlockedForVehicle = (x: number, y: number, r: number): boolean => {
      if (x < 130 || x > BAY_EAST_X - 24 || y < 150) return true;
      if (y > SEA_START_Y - 14 && !isInLighthousePier(x, y)) return true;
      if (y > pierMaxY - 15) return true;
      if (isWaterBlockedForLand(x, y, r * 0.45)) return true;
      return collidesBuilding(x, y, r);
    };

    const isBlockedForBoat = (x: number, y: number, r: number): boolean => {
      if (x < 60 || x > WORLD_WIDTH - 60 || y < 140 || y > WORLD_HEIGHT - 60) return true;
      // Boats may navigate open Bay of Bengal / South Sea AND sail west into the Cooum River estuary!
      const inOpenSea = y >= SEA_START_Y + r || x >= BAY_EAST_X + r;
      const inRiverEstuary = isNavigableRiverWater(x, y, r);
      if (!inOpenSea && !inRiverEstuary) return true;
      // Avoid clipping through the solid Lighthouse Pier structure
      if (
        pier &&
        x >= pier.x - r &&
        x <= pier.x + pier.w + r &&
        y >= pier.y - r &&
        y <= pier.y + pier.h + r
      ) {
        return true;
      }
      return false;
    };

    const findSafeSpotNear = (x: number, y: number): { x: number; y: number } => {
      const clampedX = Math.max(160, Math.min(BAY_EAST_X - 40, x));
      const clampedY = Math.max(180, Math.min(WORLD_HEIGHT - 80, y));
      if (!collidesBuilding(clampedX, clampedY, 22) && !isWaterBlockedForLand(clampedX, clampedY, 16)) {
        return { x: clampedX, y: clampedY };
      }
      for (let r = 36; r <= 360; r += 36) {
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          const tx = clampedX + Math.cos(a) * r;
          const ty = clampedY + Math.sin(a) * r;
          if (
            tx > 150 &&
            tx < BAY_EAST_X - 30 &&
            ty > 170 &&
            ty < SEA_START_Y - 20 &&
            !isWaterBlockedForLand(tx, ty, 16) &&
            !collidesBuilding(tx, ty, 24)
          ) {
            return { x: tx, y: ty };
          }
        }
      }
      const fallback = LANDMARKS.gears_garage;
      return fallback ? { x: fallback.x, y: fallback.y } : { x: 1180, y: 2480 };
    };

    return {
      buildingGrid: BUILDING_GRID,
      collidesBuilding,
      isBlockedForFoot,
      isBlockedForVehicle,
      isBlockedForBoat,
      findSafeSpotNear,
    };
  }

  /**
   * Zero-GC building raycast used by WantedSystem for real GTA V-style police line-of-sight.
   */
  private hasBuildingLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 18) return true;
    const steps = Math.max(2, Math.min(20, Math.ceil(dist / 24)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.collision.collidesBuilding(x1 + dx * t, y1 + dy * t, 6)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Routes gameplay crimes through GTA-style severity & witness rules and emits police dispatch subtitles.
   */
  private reportCrime(
    crime: CrimeKind,
    x: number,
    y: number,
    witnessed: boolean,
    explicitPoliceOnScene?: boolean
  ) {
    const policeOnScene =
      explicitPoliceOnScene ??
      (this.npcs.some(
        (n) =>
          n.role === 'police' &&
          Math.hypot(n.x - x, n.y - y) < 360 &&
          this.hasBuildingLineOfSight(n.x, n.y, x, y)
      ) ||
        this.vehicles.some(
          (v) =>
            v.isPolice &&
            !v.driverIsPlayer &&
            Math.hypot(v.x - x, v.y - y) < 400 &&
            this.hasBuildingLineOfSight(v.x, v.y, x, y)
        ));

    const res = this.wanted.reportCrime(
      crime,
      {
        x,
        y,
        witnessed,
        policeOnScene,
        worldTime: this.worldTime,
        playerVehicleId: this.player.vehicleId,
      },
      () => this.audio.playSirenChirp({ x, y })
    );
    if (res.accepted && res.escalated) {
      const profile = getStarResponseProfile(res.level);
      const statusHint =
        this.wanted.phase === 'dispatching' ? 'Units En Route' : profile.title;
      this.showSubtitle('POLICE DISPATCH', `${res.dispatchLabel} (${statusHint})`, 3.6);
    }
    return res;
  }

  private getCombatHooks(): CombatHooks {
    return {
      onMeleeAudio: (heavy) => this.audio.playMelee(heavy),
      onGunshotAudio: (isSmg) => {
        this.audio.playGunshot(isSmg);
        this.ai.alertPedestrians(this.npcs, this.player.x, this.player.y, 440, 'gunfire');
      },
      onHitAudio: () => this.audio.playHit(),
      onExplosionAudio: () => {
        this.audio.playExplosion();
        this.ai.alertPedestrians(this.npcs, this.player.x, this.player.y, 560, 'gunfire');
        this.tryDispatchEmergencyResponder(this.player.x, this.player.y, 'explosion', this.getActiveSimQuality());
      },
      onWastedAudio: () => this.audio.playWastedSting(),
      onHitstop: (d) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, d);
      },
      onSlowMo: (d) => {
        this.slowMoTimer = Math.max(this.slowMoTimer, d);
      },
      onSpawnBurst: (x, y, col, cnt, spd, kind) => this.spawnBurst(x, y, col, cnt, spd, kind),
      onMuzzleFlash: (x, y, color, radius = 78) => {
        if (this.muzzleFlashes.length > 24) this.muzzleFlashes.shift();
        this.muzzleFlashes.push({ x, y, color, radius, life: 0.085, maxLife: 0.085 });
        // Crisp gunsmoke wisp + ejected brass shell casing glint at the muzzle
        this.spawnParticle(
          x,
          y,
          this.rng.range(-18, 18),
          this.rng.range(-18, 18),
          this.rng.range(3.6, 6.2),
          'rgba(220, 226, 232, 0.42)',
          this.rng.range(0.24, 0.42),
          'smoke'
        );
        const ejectAng = this.player.angle + Math.PI * 0.5 + this.rng.range(-0.35, 0.35);
        this.spawnParticle(
          x,
          y,
          Math.cos(ejectAng) * this.rng.range(38, 62),
          Math.sin(ejectAng) * this.rng.range(38, 62),
          2.1,
          '#f6d365',
          0.26,
          'spark'
        );
      },
      onNpcKilled: (npc) => {
        if (this.downedBodies.length > 28) this.downedBodies.shift();
        const variant =
          npc.spriteVariant ??
          (npc.role === 'boss'
            ? 'boss_rathnavel'
            : npc.role === 'police'
              ? 'police'
              : npc.role === 'ally'
                ? 'ally'
                : npc.role === 'enemy'
                  ? 'enemy_guard'
                  : 'civilian_a');
        this.downedBodies.push({ x: npc.x, y: npc.y, variant, life: 12, maxLife: 12 });
        if (npc.role === 'enemy' || npc.role === 'boss') {
          const dropWeapon = this.player.weapon;
          if (WEAPONS[dropWeapon].ammoPerClip > 0 && !WEAPONS[dropWeapon].isMelee) {
            grantPlayerAmmo(this.player, dropWeapon, WEAPONS[dropWeapon].ammoPerClip);
          }
        }
        this.spawner.releaseNpc(npc);
      },
      hasLineOfSight: (x1, y1, x2, y2) => this.hasBuildingLineOfSight(x1, y1, x2, y2),
      onVehicleDestroyed: (veh) => {
        if (veh.id === this.player.vehicleId) {
          this.player.vehicleId = null;
        }
      },
      onVipKilled: (vip) => {
        this.missionRunner.notifyVipKilled(vip, this.getMissionHooks());
      },
      onAddWantedHeat: (amt) => this.wanted.addHeat(amt, () => this.audio.playSirenChirp()),
      onReportCrime: (crime, cx, cy, witnessed, policeOnScene) =>
        this.reportCrime(crime, cx, cy, witnessed, policeOnScene),
      onMissionTargetKilled: () => this.missionRunner.notifyTargetKilled(),
      onCashEarned: (amt) => {
        this.save.cash += amt;
      },
      onPlayerWasted: () => {
        this.clearTrainBoarding();
        this.input.clearHeld();
        this.mode = 'PAUSED';
        if (this.missionRunner.activeMission) {
          this.missionRunner.failCurrentMission('Kai was Wasted in action.');
        }
        this.callbacks.onPlayerDown(
          'WASTED',
          'Kai was Wasted in action.',
          this.missionRunner.hasCheckpointRetry()
        );
      },
    };
  }

  private getMissionHooks(): MissionStepHooks {
    return {
      onTriggerWanted: (stars) => {
        if (stars > this.wanted.level) {
          this.wanted.setLevel(stars, () => this.audio.playSirenChirp());
        }
      },
      onSpawnMissionVehicle: (x, y, kind) => {
        this.spawner.ensureNearbyVehicle(this.vehicles, x, y, kind);
      },
      onSpawnMissionEnemies: (x, y, count, group) => {
        this.spawner.spawnMissionEnemies(this.npcs, x, y, count, group);
      },
      onSpawnMissionAllies: (x, y, count) => {
        this.spawner.spawnMissionAllies(this.npcs, x, y, count);
      },
      onSpawnStealthGuards: (x, y, count) => {
        this.spawner.spawnStealthGuards(this.npcs, x, y, count);
      },
      onSpawnVip: (x, y, name) => {
        this.spawner.spawnVip(this.npcs, x, y, name);
      },
      onSpawnFollowTarget: (sx, sy, wps, name) => {
        this.spawner.spawnFollowTarget(this.npcs, sx, sy, wps, name);
      },
      onClearMissionNpcs: () => {
        this.clearNonCivilians();
      },
      onObjectiveAudio: () => this.audio.playPickup(),
      onSpawnBurst: (x, y, col, cnt, spd) => this.spawnBurst(x, y, col, cnt, spd),
      onToast: (t) => this.showToast(t),
      onTimeExpired: () => {
        // Handled through onMissionFailed so fail reason & checkpoint retry are preserved
      },
      onMissionFailed: (reason) => {
        this.audio.playWastedSting();
        this.input.clearHeld();
        this.mode = 'PAUSED';
        this.callbacks.onPlayerDown(
          'MISSION_FAILED',
          reason,
          this.missionRunner.hasCheckpointRetry()
        );
      },
      onMissionFinished: (completed, updatedSave, goldEarned = false) => {
        this.wanted.reset();
        this.clearNonCivilians();
        if (completed.unlocksWeapon) {
          this.player.weapon = completed.unlocksWeapon;
        }
        if (completed.id === 's03_beat_cop') {
          this.player.armour = this.player.maxArmour;
        }
        this.save = updatedSave;
        this.callbacks.onSaveChanged({ ...this.save });
        this.audio.playMissionPassed();

        const totalReward = completed.rewardCash + (goldEarned ? 500 : 0);
        if (completed.outroCutscene && completed.outroCutscene.length > 0) {
          this.callbacks.onStartOutroCutscene(completed, goldEarned);
        } else {
          this.callbacks.onMissionPassed(completed, totalReward, goldEarned);
        }
        this.emitHud();
      },
    };
  }

  private handleResize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.resize(w, h, dpr);
  }

  private teleportPlayer(x: number, y: number): void {
    this.player.x = x;
    this.player.y = y;
    this.player.prevX = x;
    this.player.prevY = y;
    this.player.vx = 0;
    this.player.vy = 0;
  }

  private snapCamera(x: number, y: number): void {
    this.cam.x = x;
    this.cam.y = y;
    this.cam.prevX = x;
    this.cam.prevY = y;
  }

  private clearNonCivilians(): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].role !== 'civilian') {
        const [removed] = this.npcs.splice(i, 1);
        this.spawner.releaseNpc(removed);
      }
    }
  }

  private grantWeapon(w: WeaponId): void {
    if (!this.save.unlockedWeapons.includes(w)) {
      this.save = {
        ...this.save,
        unlockedWeapons: [...this.save.unlockedWeapons, w],
      };
      this.player.weapon = w;
      this.callbacks.onSaveChanged({ ...this.save });
      this.showToast(`Unlocked: ${WEAPONS[w].name}`);
    }
  }

  private showToast(text: string): void {
    this.toastText = text;
    this.toastTimer = 3.6;
  }

  private initRaindrops(): void {
    // Keep a full pool of 190 raindrops so dynamic weather changes scale smoothly via envState.rainDensity
    this.raindrops = [];
    for (let i = 0; i < 190; i++) {
      this.raindrops.push({
        x: this.rng.range(0, 1920),
        y: this.rng.range(0, 1080),
        len: this.rng.range(12, 30),
        speed: this.rng.range(520, 820),
      });
    }
  }

  private updateRain(dt: number): void {
    const vp = this.renderer.getViewportSize();
    const windX = this.envState.rainWindX;
    for (const r of this.raindrops) {
      r.x += windX * dt;
      r.y += r.speed * dt;
      if (r.y > vp.height + 30) {
        r.y = -20;
        r.x = this.rng.range(0, vp.width + 200);
      }
      if (r.x < -40) r.x = vp.width + 40;
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }

    for (let i = this.downedBodies.length - 1; i >= 0; i--) {
      this.downedBodies[i].life -= dt;
      if (this.downedBodies[i].life <= 0) this.downedBodies.splice(i, 1);
    }

    for (let i = this.puddleRipples.length - 1; i >= 0; i--) {
      this.puddleRipples[i].life -= dt;
      if (this.puddleRipples[i].life <= 0) this.puddleRipples.splice(i, 1);
    }

    // Spawn rain puddle ripples within a fixed world radius around the active camera anchor
    if (this.envState.puddleRate > 0) {
      this.puddleSpawnAccum += dt * this.envState.puddleRate;
      while (this.puddleSpawnAccum >= 1) {
        this.puddleSpawnAccum -= 1;
        if (this.puddleRipples.length < 48) {
          const rx = this.cam.x + this.rng.range(-540, 540);
          const ry = this.cam.y + this.rng.range(-540, 540);
          if (!this.collision.collidesBuilding(rx, ry, 8)) {
            this.puddleRipples.push({ x: rx, y: ry, life: 0.65, maxLife: 0.65 });
          }
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.skids.length - 1; i >= 0; i--) {
      this.skids[i].alpha -= dt * 0.08;
      if (this.skids[i].alpha <= 0.02) this.skids.splice(i, 1);
    }
  }

  private addSkid(x1: number, y1: number, x2: number, y2: number): void {
    if (this.skids.length > 260) this.skids.shift();
    this.skids.push({ x1, y1, x2, y2, alpha: 0.48 });
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    life: number,
    kind: 'dot' | 'smoke' | 'spark' = 'dot'
  ): void {
    if (this.particles.length > 260) this.particles.shift();
    this.particles.push({ x, y, vx, vy, size, color, life, maxLife: life, kind });
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    kind: 'dot' | 'smoke' | 'spark' = 'dot'
  ): void {
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const spd = this.rng.range(0.3, 1.0) * speed;
      const sz = kind === 'smoke' ? this.rng.range(7, 12) : this.rng.range(2, 5.5);
      const life = kind === 'smoke' ? this.rng.range(0.4, 0.72) : this.rng.range(0.22, 0.55);
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, sz, color, life, kind);
    }
  }

  private getCurrentWaypoint(): { x: number; y: number } | null {
    return this.missionRunner.getCurrentWaypoint(this.player, this.npcs) ?? this.customWaypoint;
  }

  private buildRenderState(): RenderWorldState {
    return {
      mode: this.mode,
      worldTime: this.worldTime,
      timeOfDay: this.timeOfDay,
      environment: this.envState,
      settings: this.settings,
      save: this.save,
      player: this.player,
      playerOutfit: this.save.equippedOutfit ?? 'kai',
      cam: this.cam,
      wantedLevel: this.wanted.level,
      hasActiveMission: this.missionRunner.activeMission !== null,
      waypoint: this.getCurrentWaypoint(),
      hasCustomWaypoint: this.customWaypoint !== null,
      mouseScreenX: this.input.mouseScreenX,
      mouseScreenY: this.input.mouseScreenY,
      vehicles: this.vehicles,
      npcs: this.npcs,
      spikeStrips: this.spikeStrips,
      shops: SHOPS,
      downedBodies: this.downedBodies,
      muzzleFlashes: this.muzzleFlashes,
      puddleRipples: this.puddleRipples,
      bullets: this.bullets,
      thrownProjectiles: this.thrownProjectiles,
      fireZones: this.fireZones,
      particles: this.particles,
      skids: this.skids,
      raindrops: this.raindrops,
      activeInterior: this.activeInterior,
      policeSearchZone: this.wanted.getSearchZone(),
      hidingSpots: this.hidingSpots,
      playerHidden: this.wanted.playerHidden,
      train: this.train,
      secondaryTrain: this.secondaryTrain,
      benchmarkPose: this.benchmarkPose,
    };
  }

  private emitHud(): void {
    const distId = this.activeInterior
      ? getDistrictAt(this.activeInterior.exitWorldX, this.activeInterior.exitWorldY)
      : getDistrictAt(this.player.x, this.player.y);
    const activeVeh =
      this.player.vehicleId !== null
        ? this.vehicles.find((v) => v.id === this.player.vehicleId) ?? null
        : null;

    const obj = this.missionRunner.getCurrentObjective();
    let nearbyPrompt: string | null = null;
    if (this.activeInterior) {
      const spec = INTERIOR_CELL_SPECS[this.activeInterior.shopKind];
      if (isNearInteriorExit(this.activeInterior, this.player.x, this.player.y)) {
        nearbyPrompt = `Press F · Step Outside onto ${DISTRICT_LABELS[distId]}`;
      } else if (isNearInteriorCounter(this.activeInterior, this.player.x, this.player.y)) {
        nearbyPrompt = `Press F · ${spec.counterActionLabel}`;
      } else {
        nearbyPrompt = `Inside ${this.activeInterior.shopName} · Walk to Counter or Green Exit Door`;
      }
    }
    if (!nearbyPrompt && obj && (obj.type === 'INTERACT' || obj.type === 'STEALTH')) {
      const lm = LANDMARKS[obj.targetMarker];
      if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 110) {
        nearbyPrompt = `Press F to interact · ${lm.name}`;
      }
    }
    if (!nearbyPrompt) {
      const nearShop = this.findNearbyShop();
      if (nearShop) {
        nearbyPrompt = activeVeh
          ? `Press F · Drive into ${nearShop.name}`
          : `Press F · Enter ${nearShop.name}`;
      }
    }
    const boardedTrain = this.getBoardedTrain();
    if (!nearbyPrompt && boardedTrain) {
      nearbyPrompt =
        this.player.trainMode === 'driver'
          ? 'W/S Throttle/Reverse · SPACE E-Brake · H Horn · V Camera · F Exit Cab'
          : 'SPACE Skip to Next Station · V Camera · E / F Exit Train';
    }
    if (!nearbyPrompt && this.player.vehicleId === null) {
      const nearTrain = findNearestBoardableTrainCar(this.player.x, this.player.y, this.trainsPair);
      const nearVeh = this.vehicles.find((v) => {
        const limit = VEHICLE_SPECS[v.kind].isBoat ? 120 : 76;
        return Math.hypot(v.x - this.player.x, v.y - this.player.y) < limit;
      });
      const nearVehDist = nearVeh
        ? Math.hypot(nearVeh.x - this.player.x, nearVeh.y - this.player.y)
        : Infinity;
      if (nearTrain && nearTrain.dist <= nearVehDist) {
        nearbyPrompt = `Press E to Board ${nearTrain.train.lineName} · Press F to Drive Locomotive`;
      } else if (nearVeh) {
        const action = VEHICLE_SPECS[nearVeh.kind].isBoat ? 'board' : 'drive';
        nearbyPrompt = `Press F to ${action} ${VEHICLE_SPECS[nearVeh.kind].name}`;
      }
    } else if (!nearbyPrompt && activeVeh) {
      nearbyPrompt = VEHICLE_SPECS[activeVeh.kind].isBoat
        ? 'WASD Pilot Boat · Space Brake · V Camera · F Dock & Exit'
        : 'Space Drift · H Horn · V Camera · F Exit Vehicle';
    }

    const wp = this.getCurrentWaypoint();
    const blips: HudSnapshot['minimapBlips'] = [];
    for (const n of this.npcs) {
      if (n.role === 'enemy' || n.role === 'boss') blips.push({ x: n.x, y: n.y, kind: 'enemy' });
      else if (n.role === 'police') blips.push({ x: n.x, y: n.y, angle: n.angle, kind: 'police' });
      else if (n.isFollowTarget) blips.push({ x: n.x, y: n.y, kind: 'target' });
      else if (n.role === 'ally') blips.push({ x: n.x, y: n.y, kind: 'ally' });
    }
    for (const v of this.vehicles) {
      if (v.isPolice && !v.driverIsPlayer && this.wanted.level > 0) {
        blips.push({ x: v.x, y: v.y, angle: v.angle, kind: 'police' });
      }
    }
    if (this.wanted.level > 0) {
      for (const h of this.hidingSpots) {
        blips.push({ x: h.x, y: h.y, kind: 'hideout' });
      }
    }
    for (const r of FILM_REELS) {
      if (!this.collectedReelSet.has(r.id)) {
        blips.push({ x: r.x, y: r.y, kind: 'reel' });
      }
    }

    const boss = this.npcs.find((n) => n.role === 'boss');
    const vip = this.npcs.find((n) => n.isVip);
    const hasStealthGuards = this.npcs.some((n) => n.isStealthGuard);
    const stealthAlertPct = hasStealthGuards
      ? Math.round(
          this.npcs.reduce((m, n) => (n.isStealthGuard ? Math.max(m, n.alertLevel ?? 0) : m), 0)
        )
      : null;

    const completion = computeCompletionStats(this.save, {
      storyTotal: MAIN_MISSIONS.length,
      sideTotal: SIDE_MISSIONS.length,
      reelsTotal: FILM_REELS.length,
      jumpsTotal: STUNT_RAMPS.length,
      goldTotal: [...MAIN_MISSIONS, ...SIDE_MISSIONS].filter((m) => Boolean(m.goldCriteria)).length,
    });

    let vehicleSpeedKmh = 0;
    let vehicleRpmPct = 0.12;
    let vehicleGear = 'N';
    let vehicleRedline = false;
    let vehicleSteer = 0;
    let vehicleBraking = false;
    let vehicleHandbrake = false;
    let vehicleDrifting = false;
    let vehicleIsBoat = false;
    if (activeVeh) {
      const spec = VEHICLE_SPECS[activeVeh.kind];
      const cosA = Math.cos(activeVeh.angle);
      const sinA = Math.sin(activeVeh.angle);
      const fwdSpd = activeVeh.vx * cosA + activeVeh.vy * sinA;
      const latSpd = -activeVeh.vx * sinA + activeVeh.vy * cosA;
      const absSpd = Math.hypot(activeVeh.vx, activeVeh.vy);
      vehicleSpeedKmh = worldSpeedToKmh(absSpd);
      const maxKmh = worldSpeedToKmh(spec.maxSpeed);
      const isRev = fwdSpd < -8;
      vehicleHandbrake = Boolean(activeVeh.handbrakeActive);
      vehicleIsBoat = Boolean(spec.isBoat);
      vehicleDrifting =
        !vehicleIsBoat && (Math.abs(latSpd) > 54 || (vehicleHandbrake && absSpd > 85));
      vehicleBraking =
        (this.input.isActionHeld('moveDown') && fwdSpd > 10) || isRev || vehicleHandbrake;
      vehicleSteer = Math.max(-1, Math.min(1, (activeVeh.steerAngle ?? 0) / 0.52));

      computeVehicleGearAndRpm(
        vehicleSpeedKmh,
        maxKmh,
        isRev,
        vehicleHandbrake,
        activeVeh.burnoutSpin ?? 1,
        vehicleIsBoat,
        this.drivetrainScratch
      );
      vehicleRpmPct = this.drivetrainScratch.rpmPct;
      vehicleGear = this.drivetrainScratch.gear;
      vehicleRedline = this.drivetrainScratch.isRedline;
    }

    const sz = this.wanted.getSearchZone();
    const nearestHide =
      this.wanted.level > 0
        ? findNearestHidingSpot(
            this.player.x,
            this.player.y,
            activeVeh !== null,
            this.hidingSpots
          )
        : null;
    const playable = this.renderer.getPlayableChennaiHud?.() ?? null;
    if (playable) {
      const corePos = macroToCoreWorld(playable.x, playable.z);
      const speedKmh = playable.speedKmh;
      const inVeh = playable.inVehicle;
      const maxKmh = 140;
      const ratio = inVeh ? Math.min(1, speedKmh / maxKmh) : 0;
      const gear = !inVeh
        ? 'N'
        : speedKmh < 1
          ? 'N'
          : ratio < 0.2
            ? '1'
            : ratio < 0.4
              ? '2'
              : ratio < 0.6
                ? '3'
                : ratio < 0.8
                  ? '4'
                  : '5';
      const streetRaw = playable.streetName?.trim() || '';
      const areaRaw = playable.areaLabel?.trim() || '';
      const streetLabel = !streetRaw
        ? areaRaw
        : areaRaw.toLowerCase().includes(streetRaw.toLowerCase())
          ? areaRaw
          : streetRaw.toLowerCase().includes(areaRaw.toLowerCase())
            ? streetRaw
            : `${areaRaw} · ${streetRaw}`;
      const heading2d = Math.PI / 2 - playable.yaw;
      vehicleSpeedKmh = speedKmh;
      vehicleRpmPct = inVeh ? Math.min(0.98, 0.14 + ((ratio * 5) % 1) * 0.72) : 0.12;
      vehicleGear = gear;
      vehicleRedline = inVeh && vehicleRpmPct > 0.88;
      vehicleHandbrake = inVeh && this.input.isActionHeld('handbrake');
      vehicleDrifting = vehicleHandbrake && speedKmh > 25;
      vehicleBraking = inVeh && this.input.isActionHeld('moveDown') && speedKmh > 5;
      nearbyPrompt = playable.nearbyPrompt;

      this.callbacks.onHudUpdate({
        health: Math.round(this.player.hp),
        maxHealth: this.player.maxHp,
        armour: Math.round(this.player.armour),
        maxArmour: this.player.maxArmour,
        cash: this.save.cash,
        wantedLevel: this.wanted.level,
        wantedCooldownPct: this.wanted.getCooldownPct(),
        wantedPhase: this.wanted.phase,
        arrestProgress: this.wanted.arrestProgress,
        vehicleHiddenFromPolice: false,
        playerHidden: false,
        activeHideoutName: null,
        hideoutCompromised: false,
        hideoutVehicleTooLarge: false,
        nearestHideout: null,
        policeSearchZone: null,
        weapon: this.player.weapon,
        unlockedWeapons: this.save.unlockedWeapons,
        district: distId,
        districtLabel: streetLabel,
        inVehicle: inVeh,
        vehicleName: inVeh ? playable.vehicleName : '',
        vehicleSpeedKmh,
        vehicleHpPct: playable.vehicleHpPct,
        vehicleRpmPct,
        vehicleGear,
        vehicleRedline,
        vehicleSteer: 0,
        vehicleBraking,
        vehicleHandbrake,
        vehicleDrifting,
        vehicleIsBoat: false,
        nearbyPrompt,
        activeMissionTitle: null,
        activeMissionAct: 0,
        objectiveText: null,
        objectiveProgress: null,
        timerSeconds: null,
        radioStation: RADIO_STATIONS[this.radioIndex],
        radioPopupTimer: this.radioPopupTimer,
        playerX: corePos.x,
        playerY: corePos.y,
        playerAngle: heading2d,
        waypointX: this.customWaypoint?.x ?? null,
        waypointY: this.customWaypoint?.y ?? null,
        customWaypoint: this.customWaypoint,
        minimapBlips: playable.radarBlips.map((b) => {
          const coreBlip = macroToCoreWorld(b.x, b.z);
          return {
            x: coreBlip.x,
            y: coreBlip.y,
            angle: typeof b.yaw === 'number' ? Math.PI / 2 - b.yaw : undefined,
            kind: b.kind,
          };
        }),
        reelsCount: this.save.collectedReels.length,
        totalReels: FILM_REELS.length,
        jumpsCount: this.save.completedJumps.length,
        totalJumps: STUNT_RAMPS.length,
        toastText: this.toastText,
        bossHpPct: null,
        bossName: null,
        bossPhase: null,
        stealthAlertPct: null,
        vipHpPct: null,
        vipName: null,
        dodgeCooldownPct: 0,
        goldHint: null,
        completionPct: completion.totalPct,
        clockLabel: this.envState.clockLabel,
        weatherLabel: this.envState.weatherLabel,
        rendererKind: this.renderer.kind,
        isSoftwareGl: Boolean(this.renderer.isSoftwareGl),
        cameraMode: 'third_person',
        cameraPreset: this.settings.cameraPreset ?? 'chase_close',
        cameraYaw: heading2d,
        subtitleText: this.subtitleText,
        subtitleSpeaker: this.subtitleSpeaker,
        musicIntensity: this.audio.getMusicIntensity(),
        gamepadConnected: this.input.gamepadConnected,
        autosavePulse: this.autosavePulse,
        trainStatus: null,
        trainsMini: [],
      });
      return;
    }

    this.callbacks.onHudUpdate({
      health: Math.round(this.player.hp),
      maxHealth: this.player.maxHp,
      armour: Math.round(this.player.armour),
      maxArmour: this.player.maxArmour,
      cash: this.save.cash,
      wantedLevel: this.wanted.level,
      wantedCooldownPct: this.wanted.getCooldownPct(),
      wantedPhase: this.wanted.phase,
      arrestProgress: this.wanted.arrestProgress,
      vehicleHiddenFromPolice: this.wanted.vehicleHiddenFromPolice,
      playerHidden: this.wanted.playerHidden,
      activeHideoutName: this.wanted.activeHideoutName,
      hideoutCompromised: this.wanted.hideoutCompromised,
      hideoutVehicleTooLarge: this.wanted.hideoutVehicleTooLarge,
      nearestHideout: nearestHide
        ? {
            name: nearestHide.spot.name,
            x: nearestHide.spot.x,
            y: nearestHide.spot.y,
            distMeters: Math.max(1, Math.round(nearestHide.dist / WORLD_UNITS_PER_METER)),
          }
        : null,
      policeSearchZone:
        this.wanted.level > 0 && sz.active
          ? { x: sz.x, y: sz.y, radius: sz.radius, active: true }
          : null,
      weapon: this.player.weapon,
      unlockedWeapons: this.save.unlockedWeapons,
      district: distId,
      districtLabel: getDistrictLabel(this.settings.locale, distId),
      inVehicle: activeVeh !== null,
      vehicleName: activeVeh ? VEHICLE_SPECS[activeVeh.kind].name : '',
      vehicleSpeedKmh,
      vehicleHpPct: activeVeh ? Math.round((activeVeh.hp / activeVeh.maxHp) * 100) : 100,
      vehicleRpmPct,
      vehicleGear,
      vehicleRedline,
      vehicleSteer,
      vehicleBraking,
      vehicleHandbrake,
      vehicleDrifting,
      vehicleIsBoat,
      nearbyPrompt,
      activeMissionTitle: this.missionRunner.activeMission?.title ?? null,
      activeMissionAct: this.missionRunner.activeMission?.act ?? 0,
      objectiveText: obj?.text ?? null,
      objectiveProgress: this.missionRunner.getObjectiveProgressText(this.npcs, this.wanted.level),
      timerSeconds:
        this.missionRunner.missionTimer !== null
          ? Math.ceil(Math.max(0, this.missionRunner.missionTimer))
          : null,
      radioStation: RADIO_STATIONS[this.radioIndex],
      radioPopupTimer: this.radioPopupTimer,
      playerX: this.player.x,
      playerY: this.player.y,
      playerAngle: this.player.angle,
      waypointX: wp?.x ?? null,
      waypointY: wp?.y ?? null,
      customWaypoint: this.customWaypoint,
      minimapBlips: blips,
      reelsCount: this.save.collectedReels.length,
      totalReels: FILM_REELS.length,
      jumpsCount: this.save.completedJumps.length,
      totalJumps: STUNT_RAMPS.length,
      toastText: this.toastText,
      bossHpPct: boss ? Math.max(0, Math.round((boss.hp / boss.maxHp) * 100)) : null,
      bossName: boss?.name ?? null,
      bossPhase: boss?.bossPhase ?? null,
      stealthAlertPct,
      vipHpPct: vip ? Math.max(0, Math.round((vip.hp / vip.maxHp) * 100)) : null,
      vipName: vip?.name ?? null,
      dodgeCooldownPct: Math.min(1, (this.player.dodgeCooldown ?? 0) / 1.05),
      goldHint: this.missionRunner.activeMission?.goldCriteria?.description ?? null,
      completionPct: completion.totalPct,
      clockLabel: this.envState.clockLabel,
      weatherLabel: this.envState.weatherLabel,
      rendererKind: this.renderer.kind,
      isSoftwareGl: Boolean(this.renderer.isSoftwareGl),
      cameraMode: 'third_person',
      cameraPreset: this.settings.cameraPreset ?? 'chase_close',
      cameraYaw: this.renderer.getCameraYaw?.() ?? this.player.angle,
      subtitleText: this.subtitleText,
      subtitleSpeaker: this.subtitleSpeaker,
      musicIntensity: this.audio.getMusicIntensity(),
      gamepadConnected: this.input.gamepadConnected,
      autosavePulse: this.autosavePulse,
      trainStatus: boardedTrain
        ? {
            mode: this.player.trainMode === 'driver' ? 'driver' : 'passenger',
            lineName: boardedTrain.lineName,
            speedKmh: worldSpeedToKmh(Math.abs(boardedTrain.speedS)),
            stationName: boardedTrain.currentStationName,
            nextStationName: boardedTrain.nextStationName,
            nextStationCode: boardedTrain.nextStationCode,
            overspeed: boardedTrain.overspeedWarning,
            derailed: boardedTrain.derailedTimer > 0,
            stoppedAtStation: boardedTrain.stationStoppedAt,
          }
        : null,
      trainsMini: this.trainsPair.map((tr) => ({
        id: tr.id,
        colorHex: tr.colorHex,
        cars: tr.cars.map((c) => ({ x: c.x, y: c.z, yaw: c.yaw })),
      })),
    });
  }

  public getDebugStats(): RenderDebugStats | null {
    return this.renderer.getDebugStats?.() ?? null;
  }
}
