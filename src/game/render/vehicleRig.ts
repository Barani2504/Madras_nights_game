import type { VehicleKind } from '../types';
import type { VehicleRig } from './threeModels';

/**
 * Per-vehicle spring-damper suspension & chassis kinematics for 1987 Madras vehicles.
 *
 * Uses second-order damped harmonic oscillators (pitch, roll, heave) tuned per vehicle class:
 * - Bajaj RE Auto-Rickshaw: lively 3-wheel cornering lean & bouncy short wheelbase
 * - Bajaj Chetak Scooter: bikes lean *into* turns like real two-wheelers
 * - Hindustan Ambassador / Taxi: plush 1980s leaf-spring pitch & gentle wallow
 * - Contessa Sports Coupe: tight low-slung dampers with crisp braking dive
 * - Armoured Van / Tata 1210 Lorry: heavy body roll & low-frequency diesel idle vibration
 * - Coastal Speedboat: planing bow rise & Bay of Bengal wave swell
 *
 * Strictly zero per-frame allocations (mutates pre-allocated state slots on VehicleRig or pool Map).
 */

export interface VehicleDrivetrainReadout {
  /** Display gear label: 'R', 'N', '1', '2', '3', '4', '5', or 'FWD' for boats. */
  gear: string;
  /** Numeric gear index (-1 = R, 0 = N, 1..5 = forward gears). */
  gearIndex: number;
  /** Normalized tachometer RPM in [0..1], idle ~0.12, redline >= 0.88. */
  rpmPct: number;
  /** True when tachometer is in the amber/crimson redline shift band. */
  isRedline: boolean;
}

const GEAR_SPEED_BOUNDS = [0, 0.2, 0.4, 0.62, 0.82, 0.99] as const;

/**
 * Pure deterministic 5-speed transmission & engine RPM synthesizer shared between
 * chassis shift-kick kinematics and the animated car cockpit tachometer HUD.
 * Zero allocations when `out` is provided.
 */
export function computeVehicleGearAndRpm(
  speedKmh: number,
  maxSpeedKmh: number,
  isReversing: boolean,
  handbrakeActive: boolean,
  burnoutSpin: number,
  isBoat: boolean,
  out?: VehicleDrivetrainReadout
): VehicleDrivetrainReadout {
  const target = out ?? { gear: 'N', gearIndex: 0, rpmPct: 0.12, isRedline: false };
  const absKmh = Math.max(0, Math.abs(speedKmh));
  const topKmh = Math.max(45, maxSpeedKmh);
  const normSpd = Math.min(1.08, absKmh / topKmh);

  if (isBoat) {
    target.gear = isReversing ? 'R' : absKmh < 2 ? 'N' : 'F';
    target.gearIndex = isReversing ? -1 : absKmh < 2 ? 0 : 1;
    target.rpmPct = Math.min(0.98, 0.14 + normSpd * 0.82);
    target.isRedline = target.rpmPct >= 0.88;
    return target;
  }

  if (isReversing && absKmh > 1.5) {
    target.gear = 'R';
    target.gearIndex = -1;
    target.rpmPct = Math.min(0.92, 0.22 + (absKmh / (topKmh * 0.35)) * 0.65);
    target.isRedline = target.rpmPct >= 0.86;
    return target;
  }

  if (absKmh < 1.5 && burnoutSpin <= 1.05) {
    target.gear = 'N';
    target.gearIndex = 0;
    target.rpmPct = handbrakeActive ? 0.28 : 0.12;
    target.isRedline = false;
    return target;
  }

  let gearIdx = 1;
  for (let g = 1; g <= 5; g++) {
    if (normSpd <= GEAR_SPEED_BOUNDS[g]) {
      gearIdx = g;
      break;
    }
    gearIdx = 5;
  }

  const lowBound = GEAR_SPEED_BOUNDS[gearIdx - 1];
  const highBound = GEAR_SPEED_BOUNDS[gearIdx];
  const gearProgress = Math.max(0, Math.min(1, (normSpd - lowBound) / Math.max(0.05, highBound - lowBound)));

  // Authentic sawtooth RPM curve: drops to ~0.40 on upshift, climbs briskly to ~0.94 redline
  const floorRpm = gearIdx === 1 ? 0.18 : 0.42;
  const spinFlare = Math.max(0, burnoutSpin - 1) * 0.32 + (handbrakeActive && absKmh > 18 ? 0.18 : 0);
  const rpm = Math.min(0.98, floorRpm + gearProgress * (0.94 - floorRpm) + spinFlare);

  target.gear = String(gearIdx);
  target.gearIndex = gearIdx;
  target.rpmPct = rpm;
  target.isRedline = rpm >= 0.86;
  return target;
}

export interface SuspensionProfile {
  pitchStiffness: number;
  pitchDamping: number;
  rollStiffness: number;
  rollDamping: number;
  heaveStiffness: number;
  heaveDamping: number;
  maxPitchRad: number;
  maxRollRad: number;
  /** Positive leans outward (cars/trucks); negative leans inward into corner (scooter/bike). */
  rollSign: number;
  pitchAccelScale: number;
  rollYawScale: number;
  idleRumbleAmp: number;
  idleRumbleHz: number;
  roadBumpAmp: number;
}

export const SUSPENSION_PROFILES: Record<VehicleKind, SuspensionProfile> = {
  rusty_sedan: {
    pitchStiffness: 54,
    pitchDamping: 8.5,
    rollStiffness: 46,
    rollDamping: 7.8,
    heaveStiffness: 72,
    heaveDamping: 10.5,
    maxPitchRad: 0.095,
    maxRollRad: 0.13,
    rollSign: 1,
    pitchAccelScale: 0.00024,
    rollYawScale: 0.056,
    idleRumbleAmp: 0.22,
    idleRumbleHz: 26,
    roadBumpAmp: 0.55,
  },
  taxi: {
    pitchStiffness: 58,
    pitchDamping: 9.0,
    rollStiffness: 50,
    rollDamping: 8.2,
    heaveStiffness: 76,
    heaveDamping: 11.0,
    maxPitchRad: 0.09,
    maxRollRad: 0.125,
    rollSign: 1,
    pitchAccelScale: 0.00022,
    rollYawScale: 0.054,
    idleRumbleAmp: 0.18,
    idleRumbleHz: 28,
    roadBumpAmp: 0.5,
  },
  sports_coupe: {
    pitchStiffness: 96,
    pitchDamping: 14.0,
    rollStiffness: 92,
    rollDamping: 13.5,
    heaveStiffness: 115,
    heaveDamping: 15.0,
    maxPitchRad: 0.068,
    maxRollRad: 0.085,
    rollSign: 1,
    pitchAccelScale: 0.00016,
    rollYawScale: 0.038,
    idleRumbleAmp: 0.12,
    idleRumbleHz: 34,
    roadBumpAmp: 0.34,
  },
  police_cruiser: {
    pitchStiffness: 78,
    pitchDamping: 11.8,
    rollStiffness: 74,
    rollDamping: 11.2,
    heaveStiffness: 95,
    heaveDamping: 13.2,
    maxPitchRad: 0.082,
    maxRollRad: 0.105,
    rollSign: 1,
    pitchAccelScale: 0.0002,
    rollYawScale: 0.046,
    idleRumbleAmp: 0.16,
    idleRumbleHz: 30,
    roadBumpAmp: 0.42,
  },
  auto_rickshaw: {
    pitchStiffness: 42,
    pitchDamping: 6.4,
    rollStiffness: 36,
    rollDamping: 5.8,
    heaveStiffness: 60,
    heaveDamping: 8.2,
    maxPitchRad: 0.115,
    maxRollRad: 0.17,
    rollSign: 1,
    pitchAccelScale: 0.0003,
    rollYawScale: 0.075,
    idleRumbleAmp: 0.32,
    idleRumbleHz: 38,
    roadBumpAmp: 0.72,
  },
  scooter: {
    pitchStiffness: 70,
    pitchDamping: 10.5,
    rollStiffness: 64,
    rollDamping: 9.2,
    heaveStiffness: 88,
    heaveDamping: 12.0,
    maxPitchRad: 0.09,
    maxRollRad: 0.34,
    // Two-wheelers lean INTO the corner!
    rollSign: -1,
    pitchAccelScale: 0.00022,
    rollYawScale: 0.16,
    idleRumbleAmp: 0.25,
    idleRumbleHz: 42,
    roadBumpAmp: 0.48,
  },
  armoured_van: {
    pitchStiffness: 48,
    pitchDamping: 8.8,
    rollStiffness: 40,
    rollDamping: 7.4,
    heaveStiffness: 65,
    heaveDamping: 10.0,
    maxPitchRad: 0.095,
    maxRollRad: 0.14,
    rollSign: 1,
    pitchAccelScale: 0.00025,
    rollYawScale: 0.064,
    idleRumbleAmp: 0.28,
    idleRumbleHz: 20,
    roadBumpAmp: 0.45,
  },
  gold_truck: {
    pitchStiffness: 40,
    pitchDamping: 7.6,
    rollStiffness: 34,
    rollDamping: 6.6,
    heaveStiffness: 56,
    heaveDamping: 9.0,
    maxPitchRad: 0.105,
    maxRollRad: 0.155,
    rollSign: 1,
    pitchAccelScale: 0.00028,
    rollYawScale: 0.072,
    idleRumbleAmp: 0.34,
    idleRumbleHz: 18,
    roadBumpAmp: 0.5,
  },
  speedboat: {
    pitchStiffness: 32,
    pitchDamping: 5.2,
    rollStiffness: 28,
    rollDamping: 4.8,
    heaveStiffness: 36,
    heaveDamping: 5.5,
    maxPitchRad: 0.19,
    maxRollRad: 0.22,
    rollSign: -0.8,
    pitchAccelScale: 0.00022,
    rollYawScale: 0.085,
    idleRumbleAmp: 0.16,
    idleRumbleHz: 22,
    roadBumpAmp: 0.9,
  },
};

export interface VehicleSuspensionState {
  pitch: number;
  pitchVel: number;
  roll: number;
  rollVel: number;
  heave: number;
  heaveVel: number;
  steerAngle: number;
  prevSpeed: number;
  prevAngle: number;
  damageWarp: number;
}

export function createVehicleSuspensionState(initialAngle = 0): VehicleSuspensionState {
  return {
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    heave: 0,
    heaveVel: 0,
    steerAngle: 0,
    prevSpeed: 0,
    prevAngle: initialAngle,
    damageWarp: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export interface VehicleKinematicsInput {
  kind: VehicleKind;
  signedSpeed: number;
  angle: number;
  hpRatio: number;
  isBoat: boolean;
  inAir: boolean;
  worldTime: number;
  vehicleId: number;
  dt: number;
  /** Physical front-wheel rack steer angle in sim coords (>0 right, <0 left). */
  physicalSteerAngle?: number;
  /** True while handbrake is engaged (locks rear wheels + lights brake lamps). */
  handbrakeActive?: boolean;
}

/**
 * Pure Ackermann steering solver for front wheels in Three.js local coordinates:
 * - `baseSteerYawRad` is negative for right turns (+Z) and positive for left turns (-Z).
 * - `wheelSide` is +1 (right wheel at +Z), -1 (left wheel at -Z), or 0 (center front wheel).
 * The inside wheel turns ~12% tighter and the outside wheel ~10% shallower, matching real steering geometry.
 */
export function computeAckermannWheelSteer(baseSteerYawRad: number, wheelSide: number): number {
  if (wheelSide === 0 || Math.abs(baseSteerYawRad) < 1e-4) return baseSteerYawRad;
  // Turning right (yaw < 0): right wheel (+1) is inside; turning left (yaw > 0): left wheel (-1) is inside.
  const isInsideWheel = (baseSteerYawRad < 0 && wheelSide > 0) || (baseSteerYawRad > 0 && wheelSide < 0);
  return clamp(baseSteerYawRad * (isInsideWheel ? 1.12 : 0.9), -0.62, 0.62);
}

/**
 * Pure physically-matched tyre rolling angular step (radians):
 * - Matches angular velocity `omega = v / R` to each tyre's actual radius (zero ground slip).
 * - Locks rear tyres (`0 rad`) when the handbrake is engaged.
 * - Multiplies rear driven-wheel spin during hard throttle launches / burnouts.
 */
export function computeWheelAngularStep(
  signedSpeed: number,
  wheelRadius: number,
  dt: number,
  isFront: boolean,
  handbrakeActive: boolean,
  burnoutSpin = 1
): number {
  if (!isFront && handbrakeActive) return 0;
  const safeRadius = Math.max(1.5, wheelRadius);
  const spinMul = !isFront ? Math.max(1, burnoutSpin) : 1;
  return (signedSpeed * spinMul * dt) / safeRadius;
}

export interface VehicleKinematicsResult {
  pitch: number;
  roll: number;
  heaveOffset: number;
  steerAngle: number;
  isBraking: boolean;
  isReversing: boolean;
  accel: number;
  indicatorDir?: -1 | 0 | 1;
  indicatorOn?: boolean;
}

/**
 * Pure second-order spring-damper suspension step (mutates `state` in-place for zero GC).
 */
export function stepVehicleSuspension(
  state: VehicleSuspensionState,
  input: VehicleKinematicsInput,
  out: VehicleKinematicsResult
): VehicleKinematicsResult {
  const dt = clamp(input.dt, 0.004, 0.05);
  const profile = SUSPENSION_PROFILES[input.kind] ?? SUSPENSION_PROFILES.rusty_sedan;
  const absSpd = Math.abs(input.signedSpeed);

  const accel = (input.signedSpeed - state.prevSpeed) / dt;
  const yawRate = normalizeAngleRad(input.angle - state.prevAngle) / dt;
  state.prevSpeed = input.signedSpeed;
  state.prevAngle = input.angle;

  // Target equilibrium pitch & roll
  let targetPitch: number;
  if (input.isBoat) {
    // Bow rises as hull planes over water + gentle swell oscillation
    const planing = clamp((absSpd / 280) * 0.14, 0, profile.maxPitchRad);
    const swell = Math.sin(input.worldTime * 2.4 + input.vehicleId * 1.7) * 0.028;
    targetPitch = planing + swell;
  } else if (input.inAir) {
    targetPitch = 0.08;
  } else {
    targetPitch = clamp(accel * profile.pitchAccelScale, -profile.maxPitchRad, profile.maxPitchRad);
  }

  const speedFactor = clamp(absSpd / 165, 0, 1.15);
  const targetRoll = clamp(
    -yawRate * speedFactor * profile.rollYawScale * profile.rollSign,
    -profile.maxRollRad,
    profile.maxRollRad
  );

  // Subtle Madras tarmac road micro-bumps + engine idle rumble (deterministic sine harmonic)
  const bumpPhase = input.worldTime * (6.5 + absSpd * 0.055) + input.vehicleId * 2.13;
  const roadBump = input.inAir
    ? 0
    : Math.sin(bumpPhase) * Math.cos(bumpPhase * 0.61) * profile.roadBumpAmp * clamp(absSpd / 180, 0, 1);
  const idleRumble =
    Math.sin(input.worldTime * profile.idleRumbleHz + input.vehicleId) *
    profile.idleRumbleAmp *
    (1 - clamp(absSpd / 120, 0, 0.7));
  const targetHeave = roadBump + idleRumble + Math.abs(state.pitch) * 2.4;

  // Semi-implicit Euler integration for crisp, unconditional spring stability
  const pitchAcc = (targetPitch - state.pitch) * profile.pitchStiffness - state.pitchVel * profile.pitchDamping;
  state.pitchVel += pitchAcc * dt;
  state.pitch = clamp(state.pitch + state.pitchVel * dt, -profile.maxPitchRad * 1.35, profile.maxPitchRad * 1.35);

  const rollAcc = (targetRoll - state.roll) * profile.rollStiffness - state.rollVel * profile.rollDamping;
  state.rollVel += rollAcc * dt;
  state.roll = clamp(state.roll + state.rollVel * dt, -profile.maxRollRad * 1.35, profile.maxRollRad * 1.35);

  const heaveAcc = (targetHeave - state.heave) * profile.heaveStiffness - state.heaveVel * profile.heaveDamping;
  state.heaveVel += heaveAcc * dt;
  state.heave = clamp(state.heave + state.heaveVel * dt, -2.5, 4.5);

  // Smooth front-wheel steering angle (prefer true physical rack steer so stationary & reverse turning match!)
  const targetSteer =
    input.physicalSteerAngle !== undefined
      ? clamp(-input.physicalSteerAngle, -0.54, 0.54)
      : clamp(-yawRate * 0.26, -0.45, 0.45);
  state.steerAngle += (targetSteer - state.steerAngle) * (1 - Math.exp(-15 * dt));

  // Subtle damaged chassis droop when HP < 40%
  const targetDamageWarp = input.hpRatio < 0.4 ? (0.4 - input.hpRatio) * 0.08 : 0;
  state.damageWarp += (targetDamageWarp - state.damageWarp) * (1 - Math.exp(-6 * dt));

  const isReversing = input.signedSpeed < -10;
  const isBraking =
    Boolean(input.handbrakeActive) || (accel < -110 && absSpd > 22) || isReversing;

  // Blinking amber turn indicator when actively steering a corner (> 0.14 rad)
  const indicatorDir: -1 | 0 | 1 =
    !input.isBoat && absSpd > 16
      ? state.steerAngle > 0.14
        ? -1
        : state.steerAngle < -0.14
          ? 1
          : 0
      : 0;
  const indicatorOn =
    indicatorDir !== 0 && Math.sin(input.worldTime * 13.8 + input.vehicleId * 0.7) > 0;

  out.pitch = state.pitch;
  out.roll = state.roll + state.damageWarp;
  out.heaveOffset = state.heave;
  out.steerAngle = state.steerAngle;
  out.isBraking = isBraking;
  out.isReversing = isReversing;
  out.accel = accel;
  out.indicatorDir = indicatorDir;
  out.indicatorOn = indicatorOn;
  return out;
}

/**
 * Dynamically enhances car paint clearcoat & environment reflections during Madras drizzle/monsoon.
 * Strictly zero per-frame allocations.
 */
export function applyVehicleWetPaint(rig: VehicleRig, wetness: number): void {
  const wet = clamp(wetness, 0, 1);
  rig.chassisMat.clearcoat = rig.baseClearcoat + (1.0 - rig.baseClearcoat) * wet * 0.82;
  rig.chassisMat.clearcoatRoughness = Math.max(
    0.04,
    rig.baseClearcoatRoughness * (1 - wet * 0.62)
  );
  rig.chassisMat.roughness = Math.max(0.14, rig.baseRoughness * (1 - wet * 0.34));
  rig.chassisMat.envMapIntensity = 0.78 + wet * 0.42;
}

export type VehicleDamageTier = 0 | 1 | 2 | 3;

/**
 * Pure deterministic vehicle damage visual tier:
 *  - 0: Intact (> 70% HP)
 *  - 1: Scuffed / dented (40–70% HP)
 *  - 2: Heavy damage — cracked windshield & sputtering left headlight (15–40% HP)
 *  - 3: Critical / charred chassis & dead headlights (<= 15% HP)
 */
export function computeVehicleDamageTier(hpRatio: number): VehicleDamageTier {
  if (hpRatio > 0.7) return 0;
  if (hpRatio > 0.4) return 1;
  if (hpRatio > 0.15) return 2;
  return 3;
}

/**
 * Applies progressive damage visuals to chassis clearcoat/paint tint, lazy-cloned cracked glass,
 * and deterministic headlight sputter. Strictly zero per-frame allocations on intact cars.
 */
export function applyVehicleDamageVisuals(
  rig: VehicleRig,
  hpRatio: number,
  worldTime: number,
  vehicleId: number,
  headlightsRequested: boolean,
  enabled: boolean
): VehicleDamageTier {
  const tier: VehicleDamageTier = enabled ? computeVehicleDamageTier(hpRatio) : 0;

  if (tier !== rig.damageTier) {
    rig.damageTier = tier;

    if (tier === 0) {
      rig.chassisMat.color.copy(rig.baseColor);
    } else if (tier === 1) {
      rig.chassisMat.color.copy(rig.baseColor).multiplyScalar(0.86);
      rig.chassisMat.roughness = Math.min(0.88, rig.chassisMat.roughness + 0.16);
      rig.chassisMat.clearcoat = Math.max(0.25, rig.chassisMat.clearcoat * 0.65);
    } else if (tier === 2) {
      rig.chassisMat.color.copy(rig.baseColor).multiplyScalar(0.68);
      rig.chassisMat.roughness = Math.min(0.92, rig.chassisMat.roughness + 0.3);
      rig.chassisMat.clearcoat = Math.max(0.08, rig.chassisMat.clearcoat * 0.3);
    } else {
      rig.chassisMat.color.copy(rig.baseColor).multiplyScalar(0.46);
      rig.chassisMat.roughness = 0.94;
      rig.chassisMat.clearcoat = 0.0;
    }

    // Lazily clone shared glass material ONLY when a vehicle enters heavy damage (tier >= 2)
    if (tier >= 2 && !rig.glassClonedForDamage && rig.glassMeshes.length > 0) {
      const crackedGlass = rig.glassMat.clone();
      rig.glassMat = crackedGlass;
      rig.glassClonedForDamage = true;
      for (let i = 0; i < rig.glassMeshes.length; i++) {
        rig.glassMeshes[i].material = crackedGlass;
      }
    }
    if (rig.glassClonedForDamage) {
      if (tier >= 3) {
        rig.glassMat.opacity = 0.72;
        rig.glassMat.roughness = 0.58;
        rig.glassMat.clearcoat = 0.15;
      } else if (tier === 2) {
        rig.glassMat.opacity = 0.56;
        rig.glassMat.roughness = 0.38;
        rig.glassMat.clearcoat = 0.4;
      } else {
        rig.glassMat.opacity = 0.35;
        rig.glassMat.roughness = 0.06;
        rig.glassMat.clearcoat = 1.0;
      }
    }
  } else if (tier > 0) {
    // Preserve duller roughness/clearcoat after applyVehicleWetPaint runs each frame
    if (tier === 1) {
      rig.chassisMat.roughness = Math.min(0.88, rig.chassisMat.roughness + 0.16);
      rig.chassisMat.clearcoat = Math.max(0.25, rig.chassisMat.clearcoat * 0.65);
    } else if (tier === 2) {
      rig.chassisMat.roughness = Math.min(0.92, rig.chassisMat.roughness + 0.3);
      rig.chassisMat.clearcoat = Math.max(0.08, rig.chassisMat.clearcoat * 0.3);
    } else {
      rig.chassisMat.roughness = 0.94;
      rig.chassisMat.clearcoat = 0.0;
    }
  }

  // Headlight beam damage response (deterministic flicker, zero Math.random())
  for (let i = 0; i < rig.headlightCones.length; i++) {
    if (!headlightsRequested) {
      rig.headlightCones[i].visible = false;
    } else if (tier >= 3) {
      // Critical damage: occasional sputter on one lamp only
      const sputter = i === 0 && Math.sin(worldTime * 29 + vehicleId * 3.1) > 0.82;
      rig.headlightCones[i].visible = sputter;
    } else if (tier === 2 && i === 0) {
      // Heavy damage: left headlamp flickers intermittently
      rig.headlightCones[i].visible = Math.sin(worldTime * 19 + vehicleId * 2.3) > -0.15;
    } else {
      rig.headlightCones[i].visible = true;
    }
  }

  return tier;
}

/**
 * Pooled suspension controller managing all active 3D VehicleRigs with zero per-frame allocations.
 */
export class VehicleSuspensionController {
  private readonly states = new Map<number, VehicleSuspensionState>();
  private readonly scratchResult: VehicleKinematicsResult = {
    pitch: 0,
    roll: 0,
    heaveOffset: 0,
    steerAngle: 0,
    isBraking: false,
    isReversing: false,
    accel: 0,
  };

  public applyToRig(
    vehicleId: number,
    rig: VehicleRig,
    signedSpeed: number,
    vAngle: number,
    hpRatio: number,
    isBoat: boolean,
    inAir: boolean,
    worldTime: number,
    nightLightStrength: number,
    dt: number,
    tyreState?: {
      steerAngle?: number;
      handbrakeActive?: boolean;
      tiresPopped?: boolean;
      burnoutSpin?: number;
    }
  ): VehicleKinematicsResult {
    let st = this.states.get(vehicleId);
    if (!st) {
      st = createVehicleSuspensionState(vAngle);
      this.states.set(vehicleId, st);
    }

    const handbrakeActive = Boolean(tyreState?.handbrakeActive);
    const tiresPopped = Boolean(tyreState?.tiresPopped);
    const burnoutSpin = tyreState?.burnoutSpin ?? 1;

    const res = stepVehicleSuspension(
      st,
      {
        kind: rig.isTwoWheeler ? 'scooter' : rig.kind,
        signedSpeed,
        angle: vAngle,
        hpRatio,
        isBoat,
        inAir,
        worldTime,
        vehicleId,
        dt,
        physicalSteerAngle: tyreState?.steerAngle,
        handbrakeActive,
      },
      this.scratchResult
    );

    // Keep legacy fields mirrored for external callers
    rig.prevSpeed = st.prevSpeed;
    rig.prevAngle = st.prevAngle;
    rig.suspPitch = res.pitch;
    rig.suspRoll = res.roll;
    rig.steerAngle = res.steerAngle;

    // Apply physical spring suspension to chassis bodyPivot (wheels stay planted on road!)
    const poppedDrop = !isBoat && tiresPopped ? -0.95 : 0;
    rig.bodyPivot.rotation.set(res.roll, 0, res.pitch);
    rig.bodyPivot.position.y = res.heaveOffset + poppedDrop;

    // Roll each wheel purely around its horizontal Z axle at its exact radius-matched speed
    const absSpd = Math.abs(signedSpeed);
    for (let i = 0; i < rig.wheels.length; i++) {
      const wheelPivot = rig.wheels[i];
      const radius =
        typeof wheelPivot.userData?.wheelRadius === 'number' ? wheelPivot.userData.wheelRadius : 5.6;
      const isFront = Boolean(wheelPivot.userData?.isFront);
      const deltaSpin = computeWheelAngularStep(
        signedSpeed,
        radius,
        dt,
        isFront,
        handbrakeActive,
        burnoutSpin
      );
      wheelPivot.rotation.z -= deltaSpin;

      // Visibly deflate & wobble popped tyres on the rim; keep ALL wheels (front & rear) planted on y = 0
      const mountPivot = wheelPivot.parent;
      const hasMountBaseY = typeof mountPivot?.userData?.baseY === 'number';
      if (tiresPopped && !isBoat) {
        const wobble = absSpd > 8 ? Math.sin(wheelPivot.rotation.z * 1.5 + i * 1.7) * 0.08 : 0;
        if (hasMountBaseY && mountPivot) {
          const baseY = mountPivot.userData.baseY as number;
          mountPivot.scale.set(1.02, 0.84, 1.02);
          mountPivot.position.y = baseY * 0.84;
          if (wheelPivot.scale.y !== 1) wheelPivot.scale.set(1, 1, 1);
        } else {
          wheelPivot.scale.set(1.03, 0.82, 1.03);
        }
        wheelPivot.rotation.x = wobble;
      } else {
        if (hasMountBaseY && mountPivot) {
          const baseY = mountPivot.userData.baseY as number;
          if (mountPivot.scale.y !== 1) mountPivot.scale.set(1, 1, 1);
          if (mountPivot.position.y !== baseY) mountPivot.position.y = baseY;
        }
        if (wheelPivot.scale.y !== 1) wheelPivot.scale.set(1, 1, 1);
        if (wheelPivot.rotation.x !== 0) wheelPivot.rotation.x = 0;
      }
    }

    // Apply Ackermann steering geometry to front wheel pivots
    for (let i = 0; i < rig.frontWheelPivots.length; i++) {
      const pivot = rig.frontWheelPivots[i];
      const side = typeof pivot.userData?.wheelSide === 'number' ? pivot.userData.wheelSide : 0;
      pivot.rotation.y = computeAckermannWheelSteer(res.steerAngle, side);
    }

    // Rotate RHD steering wheel and smoothly animate seated driver arms & cornering head/torso lean
    if (rig.steeringWheel) {
      rig.steeringWheel.rotation.x = -res.steerAngle * 2.55;
    }
    if (rig.driverArmL && rig.driverArmR) {
      // Positive rotZ reaches forward toward the steering wheel; opposing arm push-pull tracks steering!
      rig.driverArmL.rotation.z = 1.12 - res.steerAngle * 0.28;
      rig.driverArmR.rotation.z = 1.12 + res.steerAngle * 0.28;
      rig.driverArmL.rotation.y = -res.steerAngle * 0.22;
      rig.driverArmR.rotation.y = -res.steerAngle * 0.22;
    }
    if (rig.driverGroup && rig.driverGroup.visible) {
      // Driver glances organically into corners & braces with chassis pitch/roll
      rig.driverGroup.rotation.y = res.steerAngle * 0.42;
      rig.driverGroup.rotation.x = -res.roll * 0.45;
      rig.driverGroup.rotation.z = -res.pitch * 0.35;
    }

    // Smooth front door swing open/close with cubic ease + subtle high-speed/damaged door rattle
    if (rig.leftDoorPivot || rig.rightDoorPivot) {
      const targetDoor = rig.doorOpenAmount ?? 0;
      const clampedDoor = clamp(targetDoor, 0, 1);
      const easedDoor = clampedDoor * clampedDoor * (3 - 2 * clampedDoor);
      const speedRattle =
        !isBoat && clampedDoor < 0.05 && absSpd > 90 && hpRatio < 0.72
          ? Math.sin(worldTime * 34 + vehicleId * 2.1) * 0.032 * (1 - hpRatio)
          : 0;
      const swingRad = easedDoor * 0.94 + speedRattle;
      if (rig.rightDoorPivot) {
        // Indian RHD driver door swings outward on +Z side (right side of +X forward chassis)
        rig.rightDoorPivot.rotation.y = -swingRad;
      }
      if (rig.leftDoorPivot) {
        rig.leftDoorPivot.rotation.y = swingRad * 0.25;
      }
    }

    // Dynamic brake/reverse lamp flare (Stage 1: capped emissive preserves red/amber hue without whiteout bloom)
    if (res.isReversing) {
      rig.brakeLightMat.color.setHex(0xffe6cc);
      rig.brakeLightMat.emissive.setHex(0xffc999);
      rig.brakeLightMat.emissiveIntensity = 1.35;
    } else {
      rig.brakeLightMat.color.setHex(0x520b12);
      rig.brakeLightMat.emissive.setHex(0xff1e33);
      rig.brakeLightMat.emissiveIntensity = res.isBraking
        ? 1.55
        : 0.32 + nightLightStrength * 0.55;
    }

    // Blinking amber turn indicators (left -1 / right +1)
    const leftBlink = res.indicatorOn && res.indicatorDir === -1;
    const rightBlink = res.indicatorOn && res.indicatorDir === 1;
    rig.indicatorLeftMat.emissiveIntensity = leftBlink ? 1.45 : 0.04;
    rig.indicatorRightMat.emissiveIntensity = rightBlink ? 1.45 : 0.04;

    return res;
  }

  public prune(activeIds: Set<number>): void {
    for (const id of this.states.keys()) {
      if (!activeIds.has(id)) {
        this.states.delete(id);
      }
    }
  }

  public clear(): void {
    this.states.clear();
  }
}
