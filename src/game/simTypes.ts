import { CharacterSpriteVariant } from './assets/palette';
import { SpatialHashGrid } from './spatialGrid';
import { EnvironmentState } from './systems/environment';
import type { HidingSpot } from './systems/hidingPlaces';
import type { TrainSimState } from './systems/trainSimulation';
import {
  BuildingRect,
  EnemyArchetype,
  GameSettings,
  KaiOutfitId,
  SaveState,
  ShopEntrance,
  VehicleKind,
  WeaponId,
} from './types';

export type EngineMode = 'TITLE_DEMO' | 'PLAYING' | 'PAUSED' | 'CUTSCENE';
export type TimeOfDay = 'night' | 'dawn' | 'monsoon_storm' | 'sunrise';
export type PedestrianState = 'wander' | 'flee' | 'cower' | 'call_police';
export type TacticalRole = 'assault' | 'flank_left' | 'flank_right' | 'cover';

export interface PlayerState {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  prevAngle: number;
  hp: number;
  maxHp: number;
  armour: number;
  maxArmour: number;
  weapon: WeaponId;
  attackCooldown: number;
  meleeSwingTimer: number;
  shootAnimTimer?: number;
  hitFlash: number;
  vehicleId: number | null;
  walkCycle: number;
  dodgeTimer?: number;
  dodgeCooldown?: number;
  dodgeDirX?: number;
  dodgeDirY?: number;
  /** Stage 3: True while holding fire/aim for upper-body combat stance & strafe locomotion. */
  isAiming?: boolean;
  /** Stage 3: Brief reach/step-out timer (s) after exiting a vehicle. */
  vehicleInteractTimer?: number;
  /** True while concealed from police inside a hiding spot or walk-in interior refuge. */
  isHidden?: boolean;
  /** Active Chennai Suburban Railway ride/drive mode. */
  trainMode?: 'none' | 'passenger' | 'driver';
  boardedTrainId?: string | null;
  /** Magazine/clip ammo currently loaded per firearm weapon. */
  ammoInClip?: Partial<Record<WeaponId, number>>;
  /** Reserve ammo pool per firearm/thrown weapon. */
  reserveAmmo?: Partial<Record<WeaponId, number>>;
  /** Seconds remaining on active weapon reload (>0 blocks firing). */
  reloadTimer?: number;
  /** Weapon currently being reloaded. */
  reloadingWeapon?: WeaponId | null;
  /** Light arcade sprint stamina (0..maxStamina). */
  stamina?: number;
  maxStamina?: number;
  /** Brief recovery breather if stamina fully depletes. */
  exhaustedTimer?: number;
}

export interface CameraState {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  shake: number;
  demoTime: number;
}

export type SocialActivity = 'none' | 'chat' | 'queue' | 'tea_sip' | 'vendor' | 'sleep';
export type EmergencyResponderKind = 'ambulance' | 'fire_engine';

export interface ActiveInteriorState {
  shopId: string;
  shopKind: ShopEntrance['kind'];
  shopName: string;
  originX: number;
  originY: number;
  exitWorldX: number;
  exitWorldY: number;
  exitWorldAngle: number;
  roomWidth: number;
  roomDepth: number;
  counterX: number;
  counterY: number;
  exitDoorX: number;
  exitDoorY: number;
}

export interface VehicleEntity {
  id: number;
  kind: VehicleKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  prevAngle: number;
  hp: number;
  maxHp: number;
  isTraffic: boolean;
  isPolice: boolean;
  isMissionVehicle?: boolean;
  isRoadblock?: boolean;
  driverIsPlayer: boolean;
  airTimer: number;
  sirenPhase: number;
  aiLaneDir: number; // 0:E, 1:S, 2:W, 3:N
  aiTurnCooldown: number;
  laneEdgeId?: number;
  laneProgress?: number;
  hornCooldown?: number;
  tiresPopped?: boolean;
  turboTuned?: boolean;
  hitFlash: number;
  /** Stage 5: Smooth swinging door animation timer (seconds remaining > 0 swings driver door open). */
  doorOpenTimer?: number;
  /** Stage 5: Lateral lane offset (wu) used for overtaking slower vehicles & Bajaj auto weaving. */
  laneOffset?: number;
  /** Stage 5: Target lateral lane offset during overtake / weave maneuvers. */
  targetLaneOffset?: number;
  /** Stage 5: Remaining overtake duration (seconds). */
  overtakeTimer?: number;
  /** Stage 5: Dwell timer when an MTC bus / van pauses at a roadside bus stop. */
  busStopTimer?: number;
  /** Stage 5: Consecutive seconds spent stuck in a traffic jam (drives honk escalation & alternate lane search). */
  jamTimer?: number;
  /** Stage 5: Emergency responder flag (Ambulance / Fire Engine) responding to crashes/fires. */
  responderKind?: EmergencyResponderKind;
  responderTargetX?: number;
  responderTargetY?: number;
  responderDwellTimer?: number;
  /** Physical front-wheel rack steer angle in radians (>0 right, <0 left). Works at 0 speed & reverse. */
  steerAngle?: number;
  /** True while handbrake is actively locking the rear wheels. */
  handbrakeActive?: boolean;
  /** Combined longitudinal + lateral tyre slip intensity (0..1). */
  wheelSlip?: number;
  /** Extra driven rear-wheel spin multiplier during hard throttle launch / burnout (>=1). */
  burnoutSpin?: number;
  /** Independent deterministic wobble phase for popped/deflated tyres. */
  poppedWobblePhase?: number;
  /** True once HP hits 0 and the vehicle has exploded into a scorched wreck. */
  isWrecked?: boolean;
  /** Countdown seconds while engine is engulfed in flames (<=25% HP) before detonation. */
  burningTimer?: number;
}

export interface NpcEntity {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  prevAngle: number;
  hp: number;
  maxHp: number;
  role: 'civilian' | 'enemy' | 'police' | 'ally' | 'boss';
  spriteVariant?: CharacterSpriteVariant;
  name?: string;
  shirtColor: string;
  hasUmbrella: boolean;
  umbrellaColor: string;
  umbrellaIndex?: number;
  weapon: WeaponId;
  fireCooldown: number;
  aiTimer: number;
  windupTimer: number;
  hitFlash: number;
  shootAnimTimer?: number;
  walkCycle?: number;
  targetX: number;
  targetY: number;
  isMissionTarget?: boolean;
  pedState?: PedestrianState;
  pedStateTimer?: number;
  callReported?: boolean;
  path?: Array<{ x: number; y: number }>;
  pathIdx?: number;
  pathCooldown?: number;
  tacticalRole?: TacticalRole;
  inCover?: boolean;
  archetype?: EnemyArchetype;
  bossPhase?: number;
  bossMolotovCooldown?: number;
  sniperCharge?: number;
  isStealthGuard?: boolean;
  visionRange?: number;
  visionHalfAngle?: number;
  alertLevel?: number;
  patrolPoints?: Array<{ x: number; y: number }>;
  patrolIdx?: number;
  isVip?: boolean;
  isFollowTarget?: boolean;
  followWaypoints?: Array<{ x: number; y: number }>;
  followIdx?: number;
  /** Stage 5: Daily schedule home anchor & active social activity pose. */
  scheduleHomeX?: number;
  scheduleHomeY?: number;
  socialActivity?: SocialActivity;
  /** Stage 5: Distance-based AI simulation LOD (0=full, 1=simplified). */
  aiLod?: 0 | 1;
  /** Stage 5: Jaywalking / roadside cow hazard marker that traffic yields to momentarily. */
  isRoadObstacle?: boolean;
}

export interface SpikeStripEntity {
  id: number;
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  triggered: boolean;
}

export interface DownedBody {
  x: number;
  y: number;
  variant: CharacterSpriteVariant;
  life: number;
  maxLife: number;
}

export interface MuzzleFlashLight {
  x: number;
  y: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
}

export interface PuddleRipple {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

export interface BulletEntity {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  damage: number;
  fromPlayerOrAlly: boolean;
  life: number;
  color: string;
}

export interface ThrownProjectile {
  id: number;
  kind: 'molotov' | 'grenade';
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  fuse: number;
  fromPlayer: boolean;
}

export interface FireZone {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  damageTick: number;
  fromPlayer: boolean;
}

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  kind?: 'dot' | 'smoke' | 'spark';
}

export interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
}

export interface WorldCollision {
  buildingGrid: SpatialHashGrid<BuildingRect>;
  collidesBuilding: (x: number, y: number, r: number) => boolean;
  isBlockedForFoot: (x: number, y: number, r: number) => boolean;
  isBlockedForVehicle: (x: number, y: number, r: number) => boolean;
  isBlockedForBoat?: (x: number, y: number, r: number) => boolean;
  findSafeSpotNear: (x: number, y: number) => { x: number; y: number };
}

export interface RenderWorldState {
  mode: EngineMode;
  worldTime: number;
  timeOfDay: TimeOfDay;
  environment: EnvironmentState;
  settings: GameSettings;
  save: SaveState;
  player: PlayerState;
  playerOutfit: KaiOutfitId;
  cam: CameraState;
  wantedLevel: number;
  hasActiveMission: boolean;
  waypoint: { x: number; y: number } | null;
  hasCustomWaypoint: boolean;
  mouseScreenX: number;
  mouseScreenY: number;
  vehicles: readonly VehicleEntity[];
  npcs: readonly NpcEntity[];
  spikeStrips: readonly SpikeStripEntity[];
  shops: readonly ShopEntrance[];
  downedBodies: readonly DownedBody[];
  muzzleFlashes: readonly MuzzleFlashLight[];
  puddleRipples: readonly PuddleRipple[];
  bullets: readonly BulletEntity[];
  thrownProjectiles?: readonly ThrownProjectile[];
  fireZones?: readonly FireZone[];
  particles: readonly ParticleEntity[];
  skids: readonly SkidMark[];
  raindrops: readonly RainDrop[];
  activeInterior?: ActiveInteriorState | null;
  policeSearchZone?: { x: number; y: number; radius: number; active: boolean } | null;
  hidingSpots?: readonly HidingSpot[];
  playerHidden?: boolean;
  train?: TrainSimState | null;
  secondaryTrain?: TrainSimState | null;
  benchmarkPose?: {
    eyeX: number;
    eyeY: number;
    eyeZ: number;
    targetX: number;
    targetY: number;
    targetZ: number;
    fov: number;
  } | null;
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + normalizeAngle(b - a) * t;
}
