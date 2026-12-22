import type { PlayerState, VehicleEntity } from '../simTypes';
import type { ArticulatedCarPose, RailLoopId } from '../world/madrasRailNetwork';
import { LANDMARKS } from '../worldData';

export type PlayerTrainMode = 'none' | 'passenger' | 'driver';

export interface TrainCarState {
  readonly index: number;
  readonly assetId: 'env_train_loco' | 'env_train_coach';
  readonly isLocomotive: boolean;
  x: number;
  y3: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface TrainSimState {
  id: string;
  loopId: RailLoopId;
  lineName: string;
  colorHex: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  speedY: number;
  speedS: number;
  direction: 1 | -1;
  s: number;
  prevS: number;
  yaw: number;
  prevYaw: number;
  pitch: number;
  isCurve: boolean;
  curvature: number;
  dwellTimer: number;
  stationStoppedAt: boolean;
  currentStationName: string | null;
  nextStationName: string;
  nextStationCode: string;
  nextStationDistWu: number;
  hornCooldown: number;
  headlightOn: boolean;
  overspeedWarning: boolean;
  derailedTimer: number;
  cars: TrainCarState[];
  carPoses: ArticulatedCarPose[];
  carPrevPoses: ArticulatedCarPose[];
  carIds: string[];
  playerMode: PlayerTrainMode;
  boardedCarIndex: number;
  throttle: number;
  brake: number;
}

export interface TrainDriveControls {
  throttle: number;
  emergencyBrake: boolean;
  hornPressed: boolean;
}

export interface TrainSimHooks {
  onTrainHorn?: (x: number, y: number) => void;
  onStationArrive?: (x: number, y: number, stationName: string) => void;
  onTrainDerail?: (train: TrainSimState) => void;
}

export interface TrainCollisionHooks {
  onCrashImpact?: (x: number, y: number, isPlayer: boolean, dmg: number) => void;
}

export interface CrossingGateState {
  crossingId: string;
  closed: boolean;
  closureRatio: number;
  lightBlink: boolean;
  nearestTrainDistWu: number;
}

function makeTrain(
  id: string,
  loopId: RailLoopId,
  lineName: string,
  colorHex: string,
  x: number,
  z: number,
  nextStationName: string,
  nextStationCode: string
): TrainSimState {
  const pose: ArticulatedCarPose = { x, y3: 0, z, yaw: 0, pitch: 0 };
  const car: TrainCarState = {
    index: 0,
    assetId: 'env_train_loco',
    isLocomotive: true,
    x,
    y3: 0,
    z,
    yaw: 0,
    pitch: 0,
  };
  return {
    id,
    loopId,
    lineName,
    colorHex,
    x,
    y: z,
    prevX: x,
    prevY: z,
    speedY: 0,
    speedS: 0,
    direction: 1,
    s: 0,
    prevS: 0,
    yaw: 0,
    prevYaw: 0,
    pitch: 0,
    isCurve: false,
    curvature: 0,
    dwellTimer: 0,
    stationStoppedAt: true,
    currentStationName: nextStationName,
    nextStationName,
    nextStationCode,
    nextStationDistWu: 0,
    hornCooldown: 0,
    headlightOn: true,
    overspeedWarning: false,
    derailedTimer: 0,
    cars: [car],
    carPoses: [pose],
    carPrevPoses: [pose],
    carIds: [`${id}_loco`],
    playerMode: 'none',
    boardedCarIndex: 0,
    throttle: 0,
    brake: 0,
  };
}

export function createInitialTrainState(): TrainSimState {
  const st = LANDMARKS.egmore_station;
  return makeTrain('train_mrts', 'mrts', 'Chennai MRTS Corridor', '#00e5ff', st.x, st.y, 'Chennai Egmore', 'MS');
}

export function createWestSuburbanTrainState(): TrainSimState {
  const st = LANDMARKS.chennai_central;
  return makeTrain(
    'train_suburban',
    'beach_tambaram',
    'Beach – Tambaram Suburban',
    '#22c55e',
    st.x,
    st.y,
    'Chennai Central',
    'MAS'
  );
}

export function stepTrainSimulation(
  dt: number,
  train: TrainSimState,
  nightLightStrength: number,
  hooks?: TrainSimHooks,
  controls?: TrainDriveControls
): void {
  train.prevX = train.x;
  train.prevY = train.y;
  train.prevS = train.s;
  train.prevYaw = train.yaw;
  train.headlightOn = nightLightStrength > 0.25;
  if (train.hornCooldown > 0) train.hornCooldown = Math.max(0, train.hornCooldown - dt);
  if (controls?.hornPressed && train.hornCooldown <= 0) {
    train.hornCooldown = 1.6;
    hooks?.onTrainHorn?.(train.x, train.y);
  }
}

export function resolveTrainCollisions(
  _train: TrainSimState,
  _vehicles: readonly VehicleEntity[],
  _player: PlayerState,
  _hooks?: TrainCollisionHooks
): void {
  // Real Chennai rail collisions are driven from OSM tracks inside chennaiPlayableController
}

export function findNearestBoardableTrainCar(
  _px: number,
  _py: number,
  _trains: readonly (TrainSimState | null | undefined)[]
): {
  train: TrainSimState;
  carIndex: number;
  isLocomotive: boolean;
  dist: number;
  x: number;
  y: number;
} | null {
  return null;
}

export function fastSkipTrainToNextStation(
  train: TrainSimState,
  _player: PlayerState,
  hooks?: TrainSimHooks
): boolean {
  hooks?.onStationArrive?.(train.x, train.y, train.nextStationName);
  return false;
}

export function evaluateCrossingStates(
  _trains: readonly (TrainSimState | null | undefined)[],
  _worldTime: number
): CrossingGateState[] {
  return [];
}

export function isBlockedByLevelCrossing(
  _x: number,
  _y: number,
  _dirXOrTrains?: number | readonly (TrainSimState | null | undefined)[],
  _dirY?: number,
  _trains?: readonly (TrainSimState | null | undefined)[]
): boolean {
  return false;
}

export function getRailwayDeckElevation(_x: number, _z: number): number | null {
  return null;
}
