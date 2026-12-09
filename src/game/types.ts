export type GameScreen =
  | 'TITLE'
  | 'PLAYING'
  | 'CUTSCENE'
  | 'PAUSED'
  | 'MISSION_PASSED'
  | 'WASTED'
  | 'BUSTED'
  | 'FINALE';

export type DistrictId = 'harbour_row' | 'old_town' | 'film_street' | 'marina_hills';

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

export interface DialogueLine {
  speaker: CharacterId;
  speakerName: string;
  expression: Expression;
  text: string;
  stageDirection?: string;
}

export type WeaponId = 'fists' | 'pipe' | 'pistol' | 'smg';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: number;
  range: number;
  cooldown: number; // seconds
  spread: number; // radians
  isMelee: boolean;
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
  | 'gold_truck';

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
}

export type ObjectiveType =
  | 'GO_TO'
  | 'ENTER_VEHICLE'
  | 'KILL_TARGET'
  | 'DELIVER'
  | 'ESCAPE_WANTED'
  | 'SURVIVE_TIME'
  | 'INTERACT'
  | 'RACE_CHECKPOINTS';

export interface ObjectiveData {
  type: ObjectiveType;
  text: string;
  targetMarker: string;
  /** Optional secondary checkpoints for races or multi-stop deliveries */
  waypoints?: string[];
  /** Number of enemies to spawn, seconds to survive, or wanted stars to trigger */
  value?: number;
  /** Optional wanted level set when objective starts */
  triggerWanted?: number;
  /** Spawn vehicle kind if mission provides one */
  spawnVehicle?: VehicleKind;
  /** Optional enemy archetype label */
  enemyGroup?: 'loan_sharks' | 'zafar_gang' | 'rathnavel_guards' | 'police' | 'boss_rathnavel';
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
  nextMissionId?: string;
}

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
}

export interface LandmarkMarker {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  y: number;
  icon?: 'garage' | 'radio' | 'cinema' | 'club' | 'dock' | 'lighthouse' | 'villa' | 'bazaar' | 'prison' | 'police';
}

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

export interface GameSettings {
  crtScanlines: boolean;
  rainIntensity: 'light' | 'monsoon' | 'storm';
  muted: boolean;
  radioEnabled: boolean;
  sandboxUnlockAll: boolean;
}

export interface SaveState {
  cash: number;
  completedMissionIds: string[];
  currentMissionIndex: number; // 0..24
  unlockedWeapons: WeaponId[];
  collectedReels: string[];
  completedJumps: string[];
  respect: number;
  epilogueChoice?: 'drive_out' | 'stay_rebuild';
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  armour: number;
  maxArmour: number;
  cash: number;
  wantedLevel: number; // 0..5
  wantedCooldownPct: number; // 0..1
  weapon: WeaponId;
  unlockedWeapons: WeaponId[];
  district: DistrictId;
  districtLabel: string;
  inVehicle: boolean;
  vehicleName: string;
  vehicleSpeedKmh: number;
  vehicleHpPct: number;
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
    kind: 'enemy' | 'police' | 'ally' | 'target' | 'vehicle' | 'reel';
  }>;
  reelsCount: number;
  totalReels: number;
  jumpsCount: number;
  totalJumps: number;
  toastText: string | null;
  bossHpPct: number | null;
  bossName: string | null;
}
