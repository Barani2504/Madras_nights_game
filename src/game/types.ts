export type GameScreen =
  | 'TITLE'
  | 'PLAYING'
  | 'CUTSCENE'
  | 'PAUSED'
  | 'MISSION_PASSED'
  | 'MISSION_FAILED'
  | 'WASTED'
  | 'BUSTED'
  | 'FINALE';

export type DistrictId =
  | 'george_town'
  | 'egmore'
  | 'nungambakkam'
  | 'mylapore'
  | 'santhome'
  | 'marina'
  | 't_nagar'
  | 'teynampet'
  | 'anna_nagar'
  | 'adyar'
  | 'guindy'
  | 'velachery'
  | 'omr'
  | 'royapuram'
  | 'harbour';

export type CharacterId =
  | 'kai'
  | 'meena'
  | 'rathnavel'
  | 'dev'
  | 'rosie'
  | 'gears'
  | 'zafar'
  | 'naidu'
  | 'guard'
  | 'shopkeeper';

export type Expression = 'neutral' | 'tense' | 'warm';
export type LocaleId = 'en' | 'ta' | 'hi';
export type TextSpeed = 'slow' | 'normal' | 'fast' | 'instant';
export type MusicIntensity = 'calm' | 'tension' | 'chase';

export interface CutsceneActorMove {
  actorId: string;
  name?: string;
  role?: 'ally' | 'enemy' | 'police' | 'boss' | 'civilian';
  shirtColor?: string;
  fromOffset?: { x: number; y: number };
  toOffset: { x: number; y: number };
  speed?: number;
}

export interface DialogueLine {
  speaker: CharacterId;
  speakerName: string;
  expression: Expression;
  text: string;
  stageDirection?: string;
  /** Optional landmark ID for live cutscene camera pan */
  cameraTarget?: string;
  /** Optional offset from camera target */
  cameraOffset?: { x: number; y: number };
  /** Optional screen shake impulse when line begins */
  screenShake?: number;
  /** Optional visual transition when entering this line */
  transition?: 'cut' | 'fade' | 'flash';
  /** Optional scripted NPC movements in live world during this beat */
  actorMoves?: CutsceneActorMove[];
}

export type WeaponId =
  | 'fists'
  | 'pipe'
  | 'pistol'
  | 'smg'
  | 'shotgun'
  | 'molotov'
  | 'grenade';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: number;
  range: number;
  cooldown: number; // seconds
  spread: number; // radians
  isMelee: boolean;
  isThrown?: boolean;
  pellets?: number;
  ammoPerClip: number;
  color: string;
}

export type VehicleKind =
  | 'rusty_sedan'
  | 'auto_rickshaw'
  | 'taxi'
  | 'sports_coupe'
  | 'police_cruiser'
  | 'armoured_van'
  | 'scooter'
  | 'gold_truck'
  | 'speedboat';

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  width: number;
  length: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  grip: number;
  driftGrip: number;
  maxHp: number;
  primaryColor: string;
  accentColor: string;
  hasSiren?: boolean;
  isBoat?: boolean;
}

export type EnemyArchetype =
  | 'grunt'
  | 'bruiser'
  | 'sniper'
  | 'enforcer'
  | 'boss_captain'
  | 'boss_rathnavel';

export type ObjectiveType =
  | 'GO_TO'
  | 'ENTER_VEHICLE'
  | 'KILL_TARGET'
  | 'DELIVER'
  | 'ESCAPE_WANTED'
  | 'SURVIVE_TIME'
  | 'INTERACT'
  | 'RACE_CHECKPOINTS'
  | 'STEALTH'
  | 'DEFEND_WAVES'
  | 'ESCORT'
  | 'FOLLOW'
  | 'TIMED_MULTI_DELIVERY';

export interface GoldMedalCriteria {
  description: string;
  maxTimeSec?: number;
  minHpPct?: number;
  noSpotted?: boolean;
  maxWanted?: number;
}

export interface ObjectiveData {
  type: ObjectiveType;
  text: string;
  targetMarker: string;
  /** Optional secondary checkpoints for races or multi-stop deliveries */
  waypoints?: string[];
  /** Number of enemies to spawn, seconds to survive, or wanted stars to trigger */
  value?: number;
  /** Number of waves for DEFEND_WAVES */
  waves?: number;
  /** Marks this objective as a mission checkpoint */
  checkpoint?: boolean;
  /** If true, getting spotted during STEALTH immediately fails the mission */
  failOnSpotted?: boolean;
  /** VIP / follow target display name */
  vipName?: string;
  /** Max allowed distance before losing the FOLLOW target */
  followMaxDist?: number;
  /** Optional wanted level set when objective starts */
  triggerWanted?: number;
  /** Spawn vehicle kind if mission provides one */
  spawnVehicle?: VehicleKind;
  /** Optional enemy archetype label */
  enemyGroup?:
    | 'loan_sharks'
    | 'zafar_gang'
    | 'rathnavel_guards'
    | 'police'
    | 'boss_captain'
    | 'boss_rathnavel';
  /** Optional ally assistance (e.g., Zafar's men in Port Siege) */
  withAllies?: boolean;
  /** Optional time limit in seconds */
  timeLimit?: number;
}

export interface MissionData {
  id: string;
  number: number; // 1..25 for main, 101+ for side
  act: 1 | 2 | 3 | 4 | 5 | 0; // 0 = side activity
  title: string;
  subtitle: string;
  district: DistrictId;
  startMarker: string;
  isSide?: boolean;
  timeOfDay?: 'night' | 'dawn' | 'monsoon_storm' | 'sunrise';
  introCutscene: DialogueLine[];
  outroCutscene?: DialogueLine[];
  objectives: ObjectiveData[];
  rewardCash: number;
  unlocksWeapon?: WeaponId;
  goldCriteria?: GoldMedalCriteria;
  nextMissionId?: string;
}

export type MadrasBuildingTypology =
  | 'shophouse'
  | 'indo_saracenic'
  | 'apartment'
  | 'warehouse'
  | 'temple_gopuram'
  | 'cinema_hall'
  | 'slum_hut'
  | 'tea_stall';

export interface BuildingRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  district: DistrictId;
  roofColor: string;
  wallColor: string;
  heightOffset: number;
  label?: string;
  neonSign?: {
    text: string;
    subText?: string; // second script decorative detail
    color: string;
    side: 'top' | 'bottom' | 'left' | 'right';
  };
  hasPosters?: boolean;
  isTeaStall?: boolean;
  isLandmark?: boolean;
  /** True when generated procedurally for the expanded 1.54 km x 1.54 km city chunks. */
  isProcedural?: boolean;
  /** 1987 Madras architectural typology for procedural & modular rendering. */
  typology?: MadrasBuildingTypology;
  /** 256 m streaming chunk key ("cx,cy"). */
  chunkKey?: string;
}

export interface LandmarkMarker {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  y: number;
  icon?: 'garage' | 'radio' | 'cinema' | 'club' | 'dock' | 'lighthouse' | 'villa' | 'bazaar' | 'prison' | 'police';
}

export type ShopKind = 'safehouse' | 'weapon' | 'garage' | 'clothing';

export interface ShopEntrance {
  id: string;
  kind: ShopKind;
  name: string;
  subtitle: string;
  district: DistrictId;
  x: number;
  y: number;
  color: string;
  accent: string;
  radius: number;
}

export type KaiOutfitId = 'kai' | 'kai_pink' | 'kai_amber' | 'kai_stealth';

export interface StuntRamp {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
}

export interface FilmReelSpot {
  id: string;
  x: number;
  y: number;
  district: DistrictId;
}

export interface StreetLamp {
  x: number;
  y: number;
  color: string;
}

export interface LaundryLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RadioStation {
  id: string;
  name: string;
  freq: string;
  host: string;
  genre: string;
  accent: string;
}

export type ControlAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'interact'
  | 'fire'
  | 'sprint'
  | 'dodge'
  | 'handbrake'
  | 'weaponNext'
  | 'radioNext'
  | 'horn'
  | 'pause'
  | 'map';

export type KeyBindings = Record<ControlAction, string>;

export type ColorblindMode = 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia';
export type TouchControlsMode = 'auto' | 'on' | 'off';
export type SaveSlotId = 'slot_1' | 'slot_2' | 'slot_3' | 'autosave';
export type CameraViewMode = 'third_person';
export type ViceCameraPreset = 'chase_close' | 'chase_far' | 'cinematic_low' | 'tactical_high';
export type QualityPreset = 'auto' | 'low' | 'medium' | 'high' | 'ultra';

export interface GraphicsEffectToggles {
  /** 3-cascade sun/moon shadow maps with stable texel snapping (Medium/High/Ultra). */
  cascadedShadows?: boolean;
  /** Contact-hardening PCSS-style soft shadows (High/Ultra only). */
  softShadows?: boolean;
  /** 100+ night city lights (prioritized real PointLight pool + instanced road light-pool decals & glow sprites). */
  nightCityLights?: boolean;
  /** Regional irradiance probe zones + hemisphere/ambient bounce fill. */
  irradianceProbes?: boolean;
  /** Screen-space horizon ambient occlusion (GTAO) for grounded contact shadows. */
  ssao?: boolean;
  /** Wet-road & monsoon puddle screen-space reflections (SSR). */
  ssr?: boolean;
  /** Stage 3: Height-based exponential volumetric coastal fog & Mie horizon haze. */
  volumetricFog?: boolean;
  /** Stage 3: Screen-space radial sun/moon crepuscular light shafts (god rays). */
  godRays?: boolean;
  /** Stage 3: GPU vertex-shader monsoon wind sway & frond flutter on coastal palms. */
  windFoliage?: boolean;
  /** Stage 4: 3D interior room parallax mapping inside building facade windows + street micro-detail. */
  interiorParallax?: boolean;
  /** Stage 4: Instanced Madras road wear decals (oil, tar patches, manholes) & dynamic scorch/impact marks. */
  worldDecals?: boolean;
  /** Stage 5: Reprojected neighborhood-clamped Temporal Anti-Aliasing (TAA). */
  taa?: boolean;
  /** Stage 5: Camera-velocity & high-speed driving motion blur. */
  motionBlur?: boolean;
  /** Stage 5: Cinematic Depth-of-Field bokeh (cutscenes, title flyover & soft distance falloff). */
  depthOfField?: boolean;
  /** Stage 5: 1987 Madras 3D filmic color grading LUT & anamorphic lens streaks. */
  colorLut?: boolean;
  /** HDR UnrealBloom + modern cinematic post-processing chain. */
  bloom?: boolean;
}

export interface SaveSlotMetadata {
  slotId: SaveSlotId;
  version: number;
  savedAt: string | null;
  label: string;
  isEmpty: boolean;
  isAutosave: boolean;
  cash: number;
  completedMissions: number;
  currentMissionIndex: number;
  completionPct: number;
}

export interface GameSettings {
  /** Schema version for automatic migration of legacy persisted defaults (v2 = 3D third_person default). */
  settingsVersion?: number;
  crtScanlines: boolean;
  rainIntensity: 'light' | 'monsoon' | 'storm';
  muted: boolean;
  radioEnabled: boolean;
  sandboxUnlockAll: boolean;
  /** Primary camera perspective (3D Vice City behind-the-back chase camera). */
  cameraMode?: CameraViewMode;
  /** Active 3D chase camera distance/angle preset (cycled with V). */
  cameraPreset?: ViceCameraPreset;
  /** Configurable on-foot over-the-shoulder offset ('left' | 'center' | 'right'). */
  cameraShoulderOffset?: 'left' | 'center' | 'right';
  /** Graphics quality preset controlling shadows, pixel ratio, bloom, and dynamic light budget. */
  qualityPreset?: QualityPreset;
  /** Per-effect graphics overrides; undefined fields inherit from the active qualityPreset. */
  graphicsEffects?: GraphicsEffectToggles;
  locale?: LocaleId;
  subtitlesEnabled?: boolean;
  subtitleSize?: 'normal' | 'large';
  textSpeed?: TextSpeed;
  masterVolume?: number; // 0..1
  musicVolume?: number; // 0..1
  sfxVolume?: number; // 0..1
  radioVolume?: number; // 0..1
  screenShake?: boolean;
  colorblindMode?: ColorblindMode;
  reducedFlashing?: boolean;
  touchControls?: TouchControlsMode;
  /** Historical world era: '1987' Madras classic (default) vs '2026' Modern Chennai (Metro, MRTS, towers). */
  gamePeriod?: '1987' | '2026';
  keyBindings?: KeyBindings;
}

export interface SaveState {
  version?: number;
  district?: DistrictId;
  playerX?: number;
  playerZ?: number;
  cash: number;
  completedMissionIds: string[];
  completedSideIds?: string[];
  goldMedalMissionIds?: string[];
  currentMissionIndex: number; // 0..24
  unlockedWeapons: WeaponId[];
  collectedReels: string[];
  completedJumps: string[];
  respect: number;
  storedVehicles?: VehicleKind[];
  ownedOutfits?: KaiOutfitId[];
  equippedOutfit?: KaiOutfitId;
  epilogueChoice?: 'drive_out' | 'stay_rebuild';
  /** Historical world era persisted per save slot (defaults to '1987'). */
  gamePeriod?: '1987' | '2026';
  /** Unlocked Greater Chennai safehouse IDs (Z0..Z7). */
  unlockedSafehouses?: string[];
  /** Best checkpoint street-race times in seconds keyed by race ID. */
  bestRaceTimesSec?: Record<string, number>;
  /** Completed Greater Chennai GTA-style story act IDs. */
  completedStoryActs?: string[];
  /** Unlocked playable Greater Chennai region IDs (Stage 1 progressive unlock). */
  unlockedRegions?: string[];
  /** Debug/QA cheat override unlocking all regions regardless of chapter progress. */
  unlockAllRegionsCheat?: boolean;
  /** Discovered fast-travel node IDs. */
  discoveredFastTravelIds?: string[];
  /** Stage 4 RPG progression stats (0..100). */
  playerStats?: {
    fitness: number;
    muscle: number;
    stamina: number;
    drivingSkill: number;
    weaponSkill: number;
    respect: number;
  };
  /** Active hairstyle ID from barbers. */
  hairstyleId?: string;
  /** Owned buyable properties/shops/workshops/garages. */
  ownedPropertyIds?: string[];
  /** Captured fictional turf zone IDs. */
  capturedTurfIds?: string[];
  /** Collected Stage 4 regional collectibles (60 total). */
  collectibleIds?: string[];
  /** Completed training schools (driving_school / flight_school). */
  completedSchools?: string[];
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  armour: number;
  maxArmour: number;
  cash: number;
  wantedLevel: number; // 0..5
  wantedCooldownPct: number; // 0..1
  wantedPhase?: 'clear' | 'dispatching' | 'pursuit' | 'searching' | 'evading';
  arrestProgress?: number; // 0..1
  vehicleHiddenFromPolice?: boolean;
  playerHidden?: boolean;
  activeHideoutName?: string | null;
  hideoutCompromised?: boolean;
  hideoutVehicleTooLarge?: boolean;
  nearestHideout?: { name: string; x: number; y: number; distMeters: number } | null;
  policeSearchZone?: { x: number; y: number; radius: number; active: boolean } | null;
  weapon: WeaponId;
  unlockedWeapons: WeaponId[];
  district: DistrictId;
  districtLabel: string;
  inVehicle: boolean;
  vehicleName: string;
  vehicleSpeedKmh: number;
  vehicleHpPct: number;
  vehicleRpmPct?: number;
  vehicleGear?: string;
  vehicleRedline?: boolean;
  vehicleSteer?: number;
  vehicleBraking?: boolean;
  vehicleHandbrake?: boolean;
  vehicleDrifting?: boolean;
  vehicleIsBoat?: boolean;
  nearbyPrompt: string | null;
  activeMissionTitle: string | null;
  activeMissionAct: number;
  objectiveText: string | null;
  objectiveProgress: string | null;
  timerSeconds: number | null;
  radioStation: RadioStation;
  radioPopupTimer: number;
  playerX: number;
  playerY: number;
  playerAngle: number;
  waypointX: number | null;
  waypointY: number | null;
  customWaypoint: { x: number; y: number } | null;
  minimapBlips: Array<{
    x: number;
    y: number;
    angle?: number;
    kind: 'enemy' | 'police' | 'ally' | 'target' | 'vehicle' | 'reel' | 'hideout';
  }>;
  reelsCount: number;
  totalReels: number;
  jumpsCount: number;
  totalJumps: number;
  toastText: string | null;
  bossHpPct: number | null;
  bossName: string | null;
  bossPhase?: number | null;
  stealthAlertPct?: number | null;
  vipHpPct?: number | null;
  vipName?: string | null;
  dodgeCooldownPct?: number;
  goldHint?: string | null;
  completionPct?: number;
  clockLabel?: string;
  weatherLabel?: string;
  rendererKind?: 'webgl3d';
  isSoftwareGl?: boolean;
  cameraMode?: CameraViewMode;
  cameraPreset?: ViceCameraPreset;
  cameraYaw?: number;
  subtitleText?: string | null;
  subtitleSpeaker?: string | null;
  musicIntensity?: MusicIntensity;
  gamepadConnected?: boolean;
  autosavePulse?: number;
  activeSlotId?: SaveSlotId;
  trainStatus?: {
    mode: 'passenger' | 'driver';
    lineName: string;
    speedKmh: number;
    stationName: string | null;
    nextStationName: string;
    nextStationCode: string;
    overspeed: boolean;
    derailed: boolean;
    stoppedAtStation: boolean;
  } | null;
  trainsMini?: Array<{
    id: string;
    colorHex: string;
    cars: Array<{ x: number; y: number; yaw: number }>;
  }>;
}
