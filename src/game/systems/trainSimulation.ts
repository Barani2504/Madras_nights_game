import type { PlayerState, VehicleEntity } from '../simTypes';
import { VEHICLE_SPECS } from '../worldData';
import {
  RAIL_CORRIDOR_MAX_Y,
  RAIL_CORRIDOR_MIN_Y,
  RAIL_CORRIDOR_X,
  RAIL_LEVEL_CROSSING_YS,
  RAIL_STATION_STOP_Y,
  RAIL_TRAIN_HALF_WIDTH_WU,
  RAIL_TRAIN_LENGTH_WU,
} from '../world/madrasCustomWorld';
import { getBaseTerrainHeight } from '../world/terrainHeight';

export interface TrainSimState {
  x: number;
  y: number;
  prevY: number;
  speedY: number;
  direction: 1 | -1;
  dwellTimer: number;
  stationStoppedAt: boolean;
  hornCooldown: number;
  headlightsOn: boolean;
  crossingWarningActive: boolean;
  /** Internal cooldown so the train doesn't repeatedly re-stop immediately upon departing Egmore Station. */
  stationPassCooldown: number;
}

export const TRAIN_CRUISE_SPEED_WU = 460;
export const TRAIN_MIN_CENTER_Y = RAIL_CORRIDOR_MIN_Y + RAIL_TRAIN_LENGTH_WU * 0.56;
export const TRAIN_MAX_CENTER_Y = RAIL_CORRIDOR_MAX_Y - RAIL_TRAIN_LENGTH_WU * 0.56;
export const TRAIN_TRESTLE_DECK_HEIGHT = 52;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes continuous world Y elevation of the railway bed & electric train,
 * ramping smoothly onto a steel trestle viaduct across the Cooum River (y = 5400..7120).
 */
export function getRailwayDeckElevation(y: number): number {
  const baseH = Math.max(2, getBaseTerrainHeight(RAIL_CORRIDOR_X, y) + 0.5);
  if (y <= 5400 || y >= 7120) return baseH;
  const rampIn = smoothstep(5400, 5860, y);
  const rampOut = 1 - smoothstep(6660, 7120, y);
  const bridgeFactor = Math.min(rampIn, rampOut);
  const landAnchorH = Math.max(2, getBaseTerrainHeight(RAIL_CORRIDOR_X, 5400) + 0.5);
  return landAnchorH + (TRAIN_TRESTLE_DECK_HEIGHT - landAnchorH) * bridgeFactor;
}

export function createInitialTrainState(): TrainSimState {
  return {
    x: RAIL_CORRIDOR_X,
    y: RAIL_STATION_STOP_Y - 1250,
    prevY: RAIL_STATION_STOP_Y - 1250,
    speedY: TRAIN_CRUISE_SPEED_WU * 0.65,
    direction: 1,
    dwellTimer: 0,
    stationStoppedAt: false,
    hornCooldown: 0,
    headlightsOn: true,
    crossingWarningActive: false,
    stationPassCooldown: 0,
  };
}

export interface TrainStepHooks {
  onTrainHorn?: (x: number, y: number) => void;
  onStationArrive?: (x: number, y: number) => void;
  onCrashImpact?: (
    x: number,
    y: number,
    isPlayer: boolean,
    damage: number
  ) => void;
}

/**
 * Advances the Madras Suburban ER-9P Electric Train deterministically along RAIL_CORRIDOR_X.
 * Smoothly brakes into Egmore Central Station and north/south termini, pauses for passengers,
 * and signals level crossings whenever approaching E-W arterial intersections.
 */
export function stepTrainSimulation(
  dt: number,
  train: TrainSimState,
  nightLightStrength: number,
  hooks?: TrainStepHooks
): void {
  train.prevY = train.y;
  train.headlightsOn = nightLightStrength > 0.14 || train.crossingWarningActive;
  if (train.hornCooldown > 0) train.hornCooldown = Math.max(0, train.hornCooldown - dt);
  if (train.stationPassCooldown > 0) {
    train.stationPassCooldown = Math.max(0, train.stationPassCooldown - dt);
  }

  if (train.dwellTimer > 0) {
    train.dwellTimer = Math.max(0, train.dwellTimer - dt);
    train.speedY = 0;
    if (train.dwellTimer <= 0) {
      if (train.y >= TRAIN_MAX_CENTER_Y - 40) {
        train.direction = -1;
      } else if (train.y <= TRAIN_MIN_CENTER_Y + 40) {
        train.direction = 1;
      } else if (train.stationStoppedAt) {
        train.stationPassCooldown = 10.0;
      }
      train.stationStoppedAt = false;
      hooks?.onTrainHorn?.(train.x, train.y);
      train.hornCooldown = 5.0;
    }
    train.crossingWarningActive = isTrainNearAnyCrossing(train.y, 1350);
    return;
  }

  // Distance ahead to next scheduled stop (terminus OR Egmore Central Station)
  const terminusY = train.direction > 0 ? TRAIN_MAX_CENTER_Y : TRAIN_MIN_CENTER_Y;
  const distToTerminus = (terminusY - train.y) * train.direction;

  let targetStopDist = distToTerminus;
  let stoppingAtStation = false;

  if (train.stationPassCooldown <= 0) {
    const distToStation = (RAIL_STATION_STOP_Y - train.y) * train.direction;
    if (distToStation >= -18 && distToStation < targetStopDist) {
      targetStopDist = distToStation;
      stoppingAtStation = true;
    }
  }

  const brakeWindow = 760;
  let desiredSpeed = TRAIN_CRUISE_SPEED_WU;
  if (targetStopDist <= brakeWindow) {
    const frac = Math.max(0, Math.min(1, targetStopDist / brakeWindow));
    desiredSpeed = Math.max(42, TRAIN_CRUISE_SPEED_WU * Math.sqrt(frac));
  }

  const absSpeed = Math.abs(train.speedY);
  const nextAbsSpeed =
    absSpeed < desiredSpeed
      ? Math.min(desiredSpeed, absSpeed + 145 * dt)
      : Math.max(desiredSpeed, absSpeed - 195 * dt);

  train.speedY = nextAbsSpeed * train.direction;
  train.y += train.speedY * dt;

  if (targetStopDist <= 14 || train.y <= TRAIN_MIN_CENTER_Y || train.y >= TRAIN_MAX_CENTER_Y) {
    if (train.y <= TRAIN_MIN_CENTER_Y) {
      train.y = TRAIN_MIN_CENTER_Y;
      train.stationStoppedAt = false;
      train.dwellTimer = 3.6;
    } else if (train.y >= TRAIN_MAX_CENTER_Y) {
      train.y = TRAIN_MAX_CENTER_Y;
      train.stationStoppedAt = false;
      train.dwellTimer = 3.6;
    } else if (stoppingAtStation) {
      train.y = RAIL_STATION_STOP_Y;
      train.stationStoppedAt = true;
      train.dwellTimer = 5.5;
      hooks?.onStationArrive?.(train.x, train.y);
    }
    train.speedY = 0;
  }

  train.crossingWarningActive = isTrainNearAnyCrossing(train.y, 1450);
  if (train.crossingWarningActive && train.hornCooldown <= 0) {
    hooks?.onTrainHorn?.(train.x, train.y);
    train.hornCooldown = 7.5;
  }
}

export function isTrainNearAnyCrossing(trainCenterY: number, thresholdWu = 1400): boolean {
  const halfLen = RAIL_TRAIN_LENGTH_WU * 0.5;
  for (let i = 0; i < RAIL_LEVEL_CROSSING_YS.length; i++) {
    const cy = RAIL_LEVEL_CROSSING_YS[i];
    if (Math.abs(cy - trainCenterY) <= halfLen + thresholdWu) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves solid physical collisions between the ER-9P Electric Train and vehicles / on-foot player,
 * pushing impacted entities cleanly out of the railway corridor with momentum & damage.
 */
export function resolveTrainCollisions(
  train: TrainSimState,
  vehicles: VehicleEntity[],
  player: PlayerState,
  hooks?: TrainStepHooks
): void {
  const halfLen = RAIL_TRAIN_LENGTH_WU * 0.5;
  const trainSpd = Math.abs(train.speedY);
  const impactScale = 0.25 + (trainSpd / TRAIN_CRUISE_SPEED_WU) * 0.95;

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    const spec = VEHICLE_SPECS[v.kind];
    if (spec.isBoat) continue;
    const hitX = RAIL_TRAIN_HALF_WIDTH_WU + spec.width * 0.45;
    const hitY = halfLen + spec.length * 0.42;
    const dx = v.x - train.x;
    const dy = v.y - train.y;
    if (Math.abs(dx) < hitX && Math.abs(dy) < hitY) {
      const pushDir = dx >= 0 ? 1 : -1;
      v.x = train.x + pushDir * (hitX + 4);
      v.vx = pushDir * Math.max(210, trainSpd * 0.72);
      v.vy += train.speedY * 0.35;
      const dmg = Math.round(18 * impactScale);
      v.hp = Math.max(1, v.hp - dmg);
      v.hitFlash = 0.22;
      hooks?.onCrashImpact?.(v.x, v.y, v.driverIsPlayer, dmg);
    }
  }

  if (player.vehicleId === null) {
    const playerHitX = RAIL_TRAIN_HALF_WIDTH_WU + 12;
    const playerHitY = halfLen + 14;
    const pdx = player.x - train.x;
    const pdy = player.y - train.y;
    if (Math.abs(pdx) < playerHitX && Math.abs(pdy) < playerHitY) {
      const pushDir = pdx >= 0 ? 1 : -1;
      player.x = train.x + pushDir * (playerHitX + 5);
      player.vx = pushDir * Math.max(180, trainSpd * 0.55);
      player.vy += train.speedY * 0.25;
      if (player.hitFlash <= 0 && trainSpd > 35) {
        const pDmg = Math.round(16 * impactScale);
        player.hp = Math.max(1, player.hp - pDmg);
        player.hitFlash = 0.45;
        hooks?.onCrashImpact?.(player.x, player.y, true, pDmg);
      }
    }
  }
}
