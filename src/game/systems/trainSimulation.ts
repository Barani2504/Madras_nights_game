import type { PlayerState, VehicleEntity } from '../simTypes';
import { VEHICLE_SPECS } from '../worldData';
import { getBaseTerrainHeight } from '../world/terrainHeight';
import {
  RAIL_CORRIDOR_MAX_Y,
  RAIL_CORRIDOR_MIN_Y,
  RAIL_CORRIDOR_X,
  RAIL_STATION_STOP_Y,
  RAIL_TRAIN_HALF_WIDTH_WU,
  RAIL_TRAIN_LENGTH_WU,
} from '../world/madrasCustomWorld';
import {
  EAST_LOOP_STATION_STOPS,
  RAIL_CAR_HALF_LEN_WU,
  RAIL_CAR_HALF_WIDTH_WU,
  RAIL_LEVEL_CROSSINGS,
  RAIL_LOOPS,
  RAIL_TRAIN_CAR_ASSETS,
  WEST_LOOP_STATION_STOPS,
  computeArticulatedCarPoses,
  forwardArcDistance,
  getNetworkRailElevation,
  sampleRailLoopAtDistance,
  signedShortestArcDelta,
  wrapLoopS,
  type ArticulatedCarPose,
  type RailLevelCrossingSpec,
  type RailLoopId,
  type RailSamplePoint,
} from '../world/madrasRailNetwork';

export type PlayerTrainMode = 'none' | 'passenger' | 'driver';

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
  /** Signed tangent speed along loop arc (+ = CCW forward, - = reverse). */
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
  headlightsOn: boolean;
  crossingWarningActive: boolean;
  stationPassCooldown: number;
  /** Pre-allocated articulated car transforms (`loco + 3 coaches`). */
  cars: ArticulatedCarPose[];
  /** Active player control mode when riding/driving this train. */
  playerMode: PlayerTrainMode;
  boardedCarIndex: number;
  overspeedWarning: boolean;
  overspeedTimer: number;
  derailedTimer: number;
}

export interface TrainDriveControls {
  throttle: number; // -1..+1
  emergencyBrake: boolean;
  hornPressed?: boolean;
}

export interface TrainStepHooks {
  onTrainHorn?: (x: number, y: number) => void;
  onStationArrive?: (x: number, y: number, stationName?: string) => void;
  onTrainDerail?: (train: TrainSimState) => void;
  onCrashImpact?: (
    x: number,
    y: number,
    isPlayer: boolean,
    damage: number
  ) => void;
}

export interface CrossingGateState {
  closure: number; // 0 = open, 1 = lowered across road
  active: boolean;
}

export interface BoardableTrainMatch {
  train: TrainSimState;
  carIndex: number;
  isLocomotive: boolean;
  dist: number;
  carX: number;
  carY: number;
  carYaw: number;
}

export const TRAIN_CRUISE_SPEED_WU = 460;
export const TRAIN_PLAYER_MAX_SPEED_WU = 575;
export const TRAIN_CURVE_WARN_SPEED_WU = 430;
export const TRAIN_CURVE_DERAIL_SPEED_WU = 505;
export const TRAIN_MIN_CENTER_Y = RAIL_CORRIDOR_MIN_Y + RAIL_TRAIN_LENGTH_WU * 0.56;
export const TRAIN_MAX_CENTER_Y = RAIL_CORRIDOR_MAX_Y - RAIL_TRAIN_LENGTH_WU * 0.56;
export const TRAIN_TRESTLE_DECK_HEIGHT = 52;

const _sampleScratch: RailSamplePoint = {
  x: 0,
  y3: 0,
  z: 0,
  tx: 0,
  tz: 1,
  yaw: 0,
  pitch: 0,
  curvature: 0,
  isCurve: false,
};

function getStopsForLoop(loopId: RailLoopId) {
  return loopId === 'east_express' ? EAST_LOOP_STATION_STOPS : WEST_LOOP_STATION_STOPS;
}

function getShortCode(stationId: string): string {
  switch (stationId) {
    case 'egmore_central':
    case 'egmore_central_w':
      return 'MS';
    case 'mylapore_junction':
      return 'MYL';
    case 'harbour_row_mrts':
      return 'HRB';
    case 'marina_mrts':
      return 'MRT';
    case 'marina_film_street':
      return 'MBH';
    case 'perambur_yard':
      return 'PER';
    case 'nungambakkam_halt':
      return 'NBK';
    case 'kilpauk_west':
      return 'KLP';
    case 'guindy_junction':
      return 'GDY';
    default:
      return 'MR';
  }
}

function findNextStationAlongLoop(
  loopId: RailLoopId,
  s: number,
  travelSign: 1 | -1
): { id: string; name: string; code: string; stopS: number; dist: number } {
  const stops = getStopsForLoop(loopId);
  const total = RAIL_LOOPS[loopId].totalLength;
  let best = stops[0];
  let bestDist = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const st = stops[i];
    const d =
      travelSign >= 0
        ? forwardArcDistance(loopId, s, st.stopS)
        : forwardArcDistance(loopId, st.stopS, s);
    // Treat stops within 18 wu behind as the current stop; pick ahead stop > 20 wu unless braking into it
    const effDist = d < 18 && d > 0 ? d : d;
    if (effDist < bestDist) {
      bestDist = effDist;
      best = st;
    }
  }
  if (!Number.isFinite(bestDist)) bestDist = total * 0.25;
  return {
    id: best.id,
    name: best.name,
    code: getShortCode(best.id),
    stopS: best.stopS,
    dist: bestDist,
  };
}

/**
 * Continuous world Y elevation of the railway bed & electric train across any loop point `(x, z)`
 * (preserves single-arg signature `getRailwayDeckElevation(y)` for backwards compatibility!).
 */
export function getRailwayDeckElevation(z: number, x = RAIL_CORRIDOR_X): number {
  return getNetworkRailElevation(x, z);
}

function buildTrainAtLoopS(
  id: string,
  loopId: RailLoopId,
  initialS: number,
  initialSpeed: number
): TrainSimState {
  const loop = RAIL_LOOPS[loopId];
  const s = wrapLoopS(loopId, initialS);
  const pt = sampleRailLoopAtDistance(loopId, s, _sampleScratch);
  const cars: ArticulatedCarPose[] = RAIL_TRAIN_CAR_ASSETS.map(() => ({
    x: pt.x,
    y3: pt.y3,
    z: pt.z,
    yaw: pt.yaw,
    pitch: pt.pitch,
  }));
  computeArticulatedCarPoses(loopId, s, 1, cars);
  const nextSt = findNextStationAlongLoop(loopId, s, 1);

  return {
    id,
    loopId,
    lineName: loop.name,
    colorHex: loop.colorHex,
    x: pt.x,
    y: pt.z,
    prevX: pt.x,
    prevY: pt.z,
    speedY: initialSpeed,
    speedS: initialSpeed,
    direction: 1,
    s,
    prevS: s,
    yaw: pt.yaw,
    prevYaw: pt.yaw,
    pitch: pt.pitch,
    isCurve: pt.isCurve,
    curvature: pt.curvature,
    dwellTimer: 0,
    stationStoppedAt: false,
    currentStationName: null,
    nextStationName: nextSt.name,
    nextStationCode: nextSt.code,
    nextStationDistWu: nextSt.dist,
    hornCooldown: 0,
    headlightsOn: true,
    crossingWarningActive: false,
    stationPassCooldown: 0,
    cars,
    playerMode: 'none',
    boardedCarIndex: 0,
    overspeedWarning: false,
    overspeedTimer: 0,
    derailedTimer: 0,
  };
}

export function createInitialTrainState(): TrainSimState {
  // Starts 1250 wu north of Egmore Central Terminal heading South (+Z) so it smoothly pulls into MS Station!
  const egmoreStopS = EAST_LOOP_STATION_STOPS[0].stopS;
  const startS = wrapLoopS('east_express', egmoreStopS - 1250);
  const st = buildTrainAtLoopS('train_east_express', 'east_express', startS, TRAIN_CRUISE_SPEED_WU * 0.65);
  // Ensure exact starting Y compatibility (`RAIL_STATION_STOP_Y - 1250`)
  st.x = RAIL_CORRIDOR_X;
  st.y = RAIL_STATION_STOP_Y - 1250;
  st.prevX = st.x;
  st.prevY = st.y;
  return st;
}

export function createWestSuburbanTrainState(): TrainSimState {
  // Second active consist serving Kilpauk West <-> Nungambakkam <-> Egmore Platform 1
  const klpStopS = WEST_LOOP_STATION_STOPS[1].stopS;
  const startS = wrapLoopS('west_suburban', klpStopS - 950);
  return buildTrainAtLoopS('train_west_suburban', 'west_suburban', startS, TRAIN_CRUISE_SPEED_WU * 0.8);
}

function isTrainNearCrossingSpec(train: TrainSimState, c: RailLevelCrossingSpec): boolean {
  for (let i = 0; i < c.stopSs.length; i++) {
    const entry = c.stopSs[i];
    if (entry.loopId !== train.loopId) continue;
    const travelSign: 1 | -1 = train.speedS >= -5 ? 1 : -1;
    const aheadDist =
      travelSign >= 0
        ? forwardArcDistance(train.loopId, train.s, entry.s)
        : forwardArcDistance(train.loopId, entry.s, train.s);
    const tailDist =
      travelSign >= 0
        ? forwardArcDistance(train.loopId, entry.s, train.s)
        : forwardArcDistance(train.loopId, train.s, entry.s);
    if (aheadDist <= 1380 || tailDist <= 1120) {
      return true;
    }
  }
  return false;
}

export function isTrainNearAnyCrossingForLoop(train: TrainSimState): boolean {
  for (let i = 0; i < RAIL_LEVEL_CROSSINGS.length; i++) {
    if (isTrainNearCrossingSpec(train, RAIL_LEVEL_CROSSINGS[i])) {
      return true;
    }
  }
  return false;
}

/** Backwards-compatible Y-only crossing proximity helper. */
export function isTrainNearAnyCrossing(trainCenterY: number, thresholdWu = 1400): boolean {
  const halfLen = RAIL_TRAIN_LENGTH_WU * 0.5;
  for (let i = 0; i < RAIL_LEVEL_CROSSINGS.length; i++) {
    const c = RAIL_LEVEL_CROSSINGS[i];
    if (c.roadOrientation === 'h' && Math.abs(c.z - trainCenterY) <= halfLen + thresholdWu) {
      return true;
    }
  }
  return false;
}

/**
 * Computes gate closure (0..1) for every level crossing with zero heap allocations.
 */
export function evaluateCrossingStates(
  dt: number,
  trains: readonly TrainSimState[],
  outGates: CrossingGateState[]
): void {
  for (let i = 0; i < RAIL_LEVEL_CROSSINGS.length; i++) {
    const c = RAIL_LEVEL_CROSSINGS[i];
    let triggered = false;
    for (let t = 0; t < trains.length; t++) {
      if (isTrainNearCrossingSpec(trains[t], c)) {
        triggered = true;
        break;
      }
    }
    if (!outGates[i]) {
      outGates[i] = { closure: triggered ? 1 : 0, active: triggered };
    } else {
      outGates[i].active = triggered;
      const target = triggered ? 1 : 0;
      const rate = triggered ? 2.6 : 1.9;
      const cur = outGates[i].closure;
      if (cur < target) outGates[i].closure = Math.min(target, cur + rate * dt);
      else if (cur > target) outGates[i].closure = Math.max(target, cur - rate * dt);
    }
  }
}

/**
 * Checks whether an AI ground traffic vehicle heading `(dirX, dirY)` should halt cleanly
 * behind a lowered or warning level-crossing boom barrier. Never traps vehicles already inside tracks.
 */
export function isBlockedByLevelCrossing(
  vx: number,
  vy: number,
  dirX: number,
  dirY: number,
  trains: readonly TrainSimState[]
): boolean {
  if (trains.length === 0) return false;
  for (let i = 0; i < RAIL_LEVEL_CROSSINGS.length; i++) {
    const c = RAIL_LEVEL_CROSSINGS[i];
    let triggered = false;
    for (let t = 0; t < trains.length; t++) {
      if (isTrainNearCrossingSpec(trains[t], c)) {
        triggered = true;
        break;
      }
    }
    if (!triggered) continue;

    if (c.roadOrientation === 'h') {
      if (Math.abs(dirX) < 0.45) continue;
      if (Math.abs(vy - c.z) > 95) continue;
      const distBefore = (c.x - vx) * Math.sign(dirX);
      if (distBefore >= c.gateSideOffset - 18 && distBefore <= c.gateSideOffset + 190) {
        return true;
      }
    } else {
      if (Math.abs(dirY) < 0.45) continue;
      if (Math.abs(vx - c.x) > 95) continue;
      const distBefore = (c.z - vy) * Math.sign(dirY);
      if (distBefore >= c.gateSideOffset - 18 && distBefore <= c.gateSideOffset + 190) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Fast-skips a passenger-mode train directly to its next scheduled suburban railway station!
 */
export function fastSkipTrainToNextStation(
  train: TrainSimState,
  player: PlayerState,
  hooks?: TrainStepHooks
): string | null {
  if (train.playerMode !== 'passenger') return null;
  const stops = getStopsForLoop(train.loopId);
  const travelSign: 1 | -1 = train.direction;
  let chosen = stops[0];
  let minDist = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const st = stops[i];
    const d =
      travelSign >= 0
        ? forwardArcDistance(train.loopId, train.s, st.stopS)
        : forwardArcDistance(train.loopId, st.stopS, train.s);
    if (d > 40 && d < minDist) {
      minDist = d;
      chosen = st;
    }
  }

  train.s = wrapLoopS(train.loopId, chosen.stopS);
  train.prevS = train.s;
  train.speedS = 0;
  train.speedY = 0;
  train.dwellTimer = 5.2;
  train.stationStoppedAt = true;
  train.currentStationName = chosen.name;
  train.stationPassCooldown = 0;

  const pt = sampleRailLoopAtDistance(train.loopId, train.s, _sampleScratch);
  train.x = pt.x;
  train.y = pt.z;
  train.prevX = pt.x;
  train.prevY = pt.z;
  train.yaw = pt.yaw;
  train.prevYaw = pt.yaw;
  train.pitch = pt.pitch;
  train.isCurve = pt.isCurve;
  train.curvature = pt.curvature;
  computeArticulatedCarPoses(train.loopId, train.s, travelSign, train.cars);

  const nextInfo = findNextStationAlongLoop(train.loopId, train.s + travelSign * 30, travelSign);
  train.nextStationName = nextInfo.name;
  train.nextStationCode = nextInfo.code;
  train.nextStationDistWu = nextInfo.dist;

  const car = train.cars[Math.min(train.boardedCarIndex, train.cars.length - 1)] ?? train.cars[0];
  player.x = car.x;
  player.y = car.z;
  player.prevX = car.x;
  player.prevY = car.z;
  const playerHeading = Math.PI * 0.5 - car.yaw;
  player.angle = playerHeading;
  player.prevAngle = playerHeading;
  player.vx = 0;
  player.vy = 0;

  hooks?.onStationArrive?.(train.x, train.y, chosen.name);
  return chosen.name;
}

/**
 * Finds the closest articulated train car near world `(px, py)` so the player can
 * `[E]` board as passenger or `[F]` hijack & drive the locomotive cab.
 */
export function findNearestBoardableTrainCar(
  px: number,
  py: number,
  trains: readonly TrainSimState[],
  maxDist = 132
): BoardableTrainMatch | null {
  let best: BoardableTrainMatch | null = null;
  let bestDist = maxDist;

  for (let t = 0; t < trains.length; t++) {
    const tr = trains[t];
    if (tr.derailedTimer > 0) continue;
    for (let c = 0; c < tr.cars.length; c++) {
      const car = tr.cars[c];
      const cosY = Math.cos(car.yaw);
      const sinY = Math.sin(car.yaw);
      // Forward along car in 2D sim (x, y=z3) is (sinY, cosY) since yaw = atan2(tx, tz)
      const dx = px - car.x;
      const dy = py - car.z;
      const fwdProj = dx * sinY + dy * cosY;
      const sideProj = dx * cosY - dy * sinY;
      const clampFwd = Math.max(-RAIL_CAR_HALF_LEN_WU, Math.min(RAIL_CAR_HALF_LEN_WU, fwdProj));
      const clampSide = Math.max(-RAIL_CAR_HALF_WIDTH_WU, Math.min(RAIL_CAR_HALF_WIDTH_WU, sideProj));
      const edgeDist = Math.hypot(fwdProj - clampFwd, sideProj - clampSide);
      if (edgeDist < bestDist) {
        bestDist = edgeDist;
        best = {
          train: tr,
          carIndex: c,
          isLocomotive: c === 0,
          dist: edgeDist,
          carX: car.x,
          carY: car.z,
          carYaw: car.yaw,
        };
      }
    }
  }
  return best;
}

/**
 * Advances a single 4-car articulated suburban train along its closed citywide loop.
 * Supports AI scheduled station service, `[E]` passenger rides, AND `[F]` full GTA:SA cab driving
 * with speed/reverse/e-brake, dual air horn, and realistic high-speed curve derailment!
 */
export function stepTrainSimulation(
  dt: number,
  train: TrainSimState,
  nightLightStrength: number,
  hooks?: TrainStepHooks,
  driverControls?: TrainDriveControls
): void {
  train.prevX = train.x;
  train.prevY = train.y;
  train.prevS = train.s;
  train.prevYaw = train.yaw;
  train.headlightsOn = nightLightStrength > 0.14 || train.crossingWarningActive || train.playerMode !== 'none';

  if (train.hornCooldown > 0) train.hornCooldown = Math.max(0, train.hornCooldown - dt);
  if (train.stationPassCooldown > 0) train.stationPassCooldown = Math.max(0, train.stationPassCooldown - dt);

  if (train.derailedTimer > 0) {
    train.derailedTimer = Math.max(0, train.derailedTimer - dt);
    train.speedS *= Math.exp(-3.8 * dt);
    train.speedY = train.speedS;
    train.overspeedWarning = false;
    train.overspeedTimer = 0;
    if (Math.abs(train.speedS) < 4) train.speedS = 0;
    return;
  }

  // =========================================================================
  // A. PLAYER CAB DRIVING MODE (GTA: San Andreas Train Controls)
  // =========================================================================
  if (train.playerMode === 'driver') {
    train.dwellTimer = 0;
    train.stationStoppedAt = false;
    const throttle = driverControls?.throttle ?? 0;
    const eBrake = Boolean(driverControls?.emergencyBrake);

    if (eBrake) {
      if (train.speedS > 0) train.speedS = Math.max(0, train.speedS - 490 * dt);
      else if (train.speedS < 0) train.speedS = Math.min(0, train.speedS + 490 * dt);
    } else if (throttle > 0.05) {
      const accel = train.speedS < 0 ? 340 : 210;
      train.speedS = Math.min(TRAIN_PLAYER_MAX_SPEED_WU, train.speedS + accel * throttle * dt);
    } else if (throttle < -0.05) {
      const decel = train.speedS > 0 ? 340 : 165;
      train.speedS = Math.max(-245, train.speedS + decel * throttle * dt);
    } else {
      // Heavy steel rail momentum — coasts far smoothly!
      if (Math.abs(train.speedS) > 1) {
        const drag = 28 * dt;
        train.speedS =
          train.speedS > 0 ? Math.max(0, train.speedS - drag) : Math.min(0, train.speedS + drag);
      } else {
        train.speedS = 0;
      }
    }

    if (driverControls?.hornPressed && train.hornCooldown <= 0) {
      hooks?.onTrainHorn?.(train.x, train.y);
      train.hornCooldown = 0.7;
    }

    train.s = wrapLoopS(train.loopId, train.s + train.speedS * dt);
    const travelSign: 1 | -1 = train.speedS >= -2 ? 1 : -1;
    train.direction = travelSign;

    const pt = sampleRailLoopAtDistance(train.loopId, train.s, _sampleScratch);
    train.x = pt.x;
    train.y = pt.z;
    train.yaw = pt.yaw;
    train.pitch = pt.pitch;
    train.isCurve = pt.isCurve;
    train.curvature = pt.curvature;
    train.speedY = train.speedS * pt.tz;

    const absSpd = Math.abs(train.speedS);
    // Curve overspeed warning + derailment physics
    const aheadPt = sampleRailLoopAtDistance(
      train.loopId,
      train.s + travelSign * 340,
      undefined
    );
    const nearCurve = pt.isCurve || aheadPt.isCurve;
    train.overspeedWarning = nearCurve && absSpd > TRAIN_CURVE_WARN_SPEED_WU;
    if (pt.isCurve && absSpd > TRAIN_CURVE_DERAIL_SPEED_WU) {
      train.overspeedTimer += dt;
      if (train.overspeedTimer >= 0.75) {
        train.derailedTimer = 2.6;
        train.overspeedWarning = false;
        hooks?.onTrainDerail?.(train);
      }
    } else {
      train.overspeedTimer = Math.max(0, train.overspeedTimer - dt * 1.5);
    }

    computeArticulatedCarPoses(train.loopId, train.s, 1, train.cars);
    const stops = getStopsForLoop(train.loopId);
    let stoppedName: string | null = null;
    for (let i = 0; i < stops.length; i++) {
      if (absSpd < 18 && Math.abs(signedShortestArcDelta(train.loopId, train.s, stops[i].stopS)) < 110) {
        stoppedName = stops[i].name;
        break;
      }
    }
    train.currentStationName = stoppedName;
    const nextInfo = findNextStationAlongLoop(train.loopId, train.s + 24, 1);
    train.nextStationName = nextInfo.name;
    train.nextStationCode = nextInfo.code;
    train.nextStationDistWu = nextInfo.dist;
    train.crossingWarningActive = isTrainNearAnyCrossingForLoop(train);
    return;
  }

  // =========================================================================
  // B. AUTOMATED / PASSENGER SERVICE MODE (Closed Loop + Scheduled Stops)
  // =========================================================================
  train.overspeedWarning = false;
  train.overspeedTimer = 0;
  train.direction = 1;

  if (train.dwellTimer > 0) {
    train.dwellTimer = Math.max(0, train.dwellTimer - dt);
    train.speedS = 0;
    train.speedY = 0;
    if (train.dwellTimer <= 0) {
      if (train.stationStoppedAt) {
        train.stationPassCooldown = 8.5;
      }
      train.stationStoppedAt = false;
      train.currentStationName = null;
      hooks?.onTrainHorn?.(train.x, train.y);
      train.hornCooldown = 5.0;
    }
    const nextInfo = findNextStationAlongLoop(train.loopId, train.s + 30, 1);
    train.nextStationName = nextInfo.name;
    train.nextStationCode = nextInfo.code;
    train.nextStationDistWu = nextInfo.dist;
    train.crossingWarningActive = isTrainNearAnyCrossingForLoop(train);
    return;
  }

  const stops = getStopsForLoop(train.loopId);
  let targetStopDist = Infinity;
  let targetStop = stops[0];

  if (train.stationPassCooldown <= 0) {
    for (let i = 0; i < stops.length; i++) {
      const st = stops[i];
      const d = forwardArcDistance(train.loopId, train.s, st.stopS);
      if (d < targetStopDist) {
        targetStopDist = d;
        targetStop = st;
      }
    }
  } else {
    const info = findNextStationAlongLoop(train.loopId, train.s + 30, 1);
    targetStopDist = info.dist;
  }

  const brakeWindow = 760;
  const maxStraightCruise = train.isCurve ? TRAIN_CRUISE_SPEED_WU * 0.78 : TRAIN_CRUISE_SPEED_WU;
  let desiredSpeed = maxStraightCruise;
  if (train.stationPassCooldown <= 0 && targetStopDist <= brakeWindow) {
    const frac = Math.max(0, Math.min(1, targetStopDist / brakeWindow));
    desiredSpeed = Math.max(42, TRAIN_CRUISE_SPEED_WU * Math.sqrt(frac));
  }

  const absSpeed = Math.abs(train.speedS);
  const nextAbsSpeed =
    absSpeed < desiredSpeed
      ? Math.min(desiredSpeed, absSpeed + 145 * dt)
      : Math.max(desiredSpeed, absSpeed - 195 * dt);

  train.speedS = nextAbsSpeed;
  const stepDist = nextAbsSpeed * dt;
  const prevDistToTarget = forwardArcDistance(train.loopId, train.s, targetStop.stopS);
  train.s = wrapLoopS(train.loopId, train.s + stepDist);

  if (train.stationPassCooldown <= 0 && (prevDistToTarget <= 14 || (prevDistToTarget < 120 && prevDistToTarget <= stepDist + 6))) {
    train.s = wrapLoopS(train.loopId, targetStop.stopS);
    train.speedS = 0;
    train.speedY = 0;
    train.stationStoppedAt = true;
    train.dwellTimer = 5.5;
    train.currentStationName = targetStop.name;
    hooks?.onStationArrive?.(targetStop.x, targetStop.z, targetStop.name);
  }

  const pt = sampleRailLoopAtDistance(train.loopId, train.s, _sampleScratch);
  train.x = pt.x;
  train.y = pt.z;
  train.yaw = pt.yaw;
  train.pitch = pt.pitch;
  train.isCurve = pt.isCurve;
  train.curvature = pt.curvature;
  train.speedY = train.speedS * pt.tz;

  computeArticulatedCarPoses(train.loopId, train.s, 1, train.cars);

  const nextInfo = findNextStationAlongLoop(train.loopId, train.s + 24, 1);
  train.nextStationName = nextInfo.name;
  train.nextStationCode = nextInfo.code;
  train.nextStationDistWu = nextInfo.dist;

  train.crossingWarningActive = isTrainNearAnyCrossingForLoop(train);
  if (train.crossingWarningActive && train.hornCooldown <= 0) {
    hooks?.onTrainHorn?.(train.x, train.y);
    train.hornCooldown = 7.5;
  }
}

/**
 * Resolves solid articulated OBB collisions across ALL 4 train cars vs. vehicles & on-foot player.
 * Heavy 300-ton EMU rams cars cleanly out of the tracks with sparks & heavy impact damage!
 */
export function resolveTrainCollisions(
  train: TrainSimState,
  vehicles: VehicleEntity[],
  player: PlayerState,
  hooks?: TrainStepHooks
): void {
  const trainSpd = Math.max(Math.abs(train.speedS), Math.abs(train.speedY));
  const impactScale = 0.28 + (trainSpd / TRAIN_CRUISE_SPEED_WU) * 1.1;

  for (let ci = 0; ci < train.cars.length; ci++) {
    const car = train.cars[ci];
    const cosY = Math.cos(car.yaw);
    const sinY = Math.sin(car.yaw);

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const spec = VEHICLE_SPECS[v.kind];
      if (spec.isBoat) continue;
      // Skip vehicles driving safely underneath an elevated railway viaduct (e.g. Marina MRTS at 108 wu)
      if (car.y3 - getBaseTerrainHeight(v.x, v.y) > 42) continue;
      const hitW = RAIL_CAR_HALF_WIDTH_WU + spec.width * 0.45;
      const hitL = RAIL_CAR_HALF_LEN_WU + spec.length * 0.42;

      const dx = v.x - car.x;
      const dy = v.y - car.z;
      const localFwd = dx * sinY + dy * cosY;
      const localSide = dx * cosY - dy * sinY;

      if (Math.abs(localSide) < hitW && Math.abs(localFwd) < hitL) {
        const pushSign = localSide >= 0 ? 1 : -1;
        const pushDist = hitW + 6 - Math.abs(localSide);
        v.x += cosY * pushSign * pushDist;
        v.y -= sinY * pushSign * pushDist;

        const throwLat = pushSign * Math.max(220, trainSpd * 0.78);
        const throwFwd = Math.sign(train.speedS || train.speedY || 1) * trainSpd * 0.42;
        v.vx = cosY * throwLat + sinY * throwFwd;
        v.vy = -sinY * throwLat + cosY * throwFwd;

        const dmg = Math.round(22 * impactScale);
        v.hp = Math.max(1, v.hp - dmg);
        v.hitFlash = 0.24;
        hooks?.onCrashImpact?.(v.x, v.y, v.driverIsPlayer, dmg);
      }
    }

    if (
      player.vehicleId === null &&
      (player.trainMode === undefined || player.trainMode === 'none') &&
      car.y3 - getBaseTerrainHeight(player.x, player.y) <= 42
    ) {
      const pHitW = RAIL_TRAIN_HALF_WIDTH_WU + 12;
      const pHitL = RAIL_CAR_HALF_LEN_WU + 12;
      const pdx = player.x - car.x;
      const pdy = player.y - car.z;
      const pFwd = pdx * sinY + pdy * cosY;
      const pSide = pdx * cosY - pdy * sinY;

      if (Math.abs(pSide) < pHitW && Math.abs(pFwd) < pHitL) {
        const pushSign = pSide >= 0 ? 1 : -1;
        const pushDist = pHitW + 7 - Math.abs(pSide);
        player.x += cosY * pushSign * pushDist;
        player.y -= sinY * pushSign * pushDist;
        const throwLat = pushSign * Math.max(185, trainSpd * 0.6);
        player.vx = cosY * throwLat;
        player.vy = -sinY * throwLat;
        if (player.hitFlash <= 0 && trainSpd > 35) {
          const pDmg = Math.round(18 * impactScale);
          player.hp = Math.max(1, player.hp - pDmg);
          player.hitFlash = 0.45;
          hooks?.onCrashImpact?.(player.x, player.y, true, pDmg);
        }
      }
    }
  }
}
