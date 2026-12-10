import { describe, expect, it } from 'vitest';
import {
  createVehicleSuspensionState,
  stepVehicleSuspension,
  SUSPENSION_PROFILES,
  VehicleKinematicsResult,
} from '../render/vehicleRig';
import {
  createCharacterAnimData,
  pickPedestrianIdleStyle,
  resolveCharacterAnimState,
  stepCharacterAnimation,
} from '../render/characterRig';
import {
  computeWetSurfaceParams,
  evaluateGerstnerWave,
  evaluateMonsoonLightning,
} from '../render/waterMonsoon';
import { computeSolarPosition } from '../render/solarPosition';
import {
  computeDynamicFov,
  computeOrganicCameraJitter,
  evaluateTitleFlyoverPose,
} from '../render/cameraModes';
import { isSpotClearOfRoadsAndBuildings } from '../render/madrasStreetLife';
import { BUILDINGS } from '../worldData';

describe('Phase 10: Second-Order Vehicle Suspension Kinematics', () => {
  it('pitches nose down under hard braking and settles cleanly', () => {
    const state = createVehicleSuspensionState(0);
    const out: VehicleKinematicsResult = {
      pitch: 0,
      roll: 0,
      heaveOffset: 0,
      steerAngle: 0,
      isBraking: false,
      isReversing: false,
      accel: 0,
    };

    // Establish cruising speed
    state.prevSpeed = 240;
    for (let i = 0; i < 6; i++) {
      stepVehicleSuspension(
        state,
        {
          kind: 'rusty_sedan',
          signedSpeed: 240 - (i + 1) * 28,
          angle: 0,
          hpRatio: 1,
          isBoat: false,
          inAir: false,
          worldTime: i * 0.016,
          vehicleId: 1,
          dt: 0.016,
        },
        out
      );
    }

    expect(out.isBraking).toBe(true);
    expect(out.pitch).toBeLessThan(0);
    expect(Math.abs(out.pitch)).toBeLessThanOrEqual(SUSPENSION_PROFILES.rusty_sedan.maxPitchRad * 1.35);

    // Hold steady speed so pitch damps back toward 0
    for (let i = 0; i < 90; i++) {
      stepVehicleSuspension(
        state,
        {
          kind: 'rusty_sedan',
          signedSpeed: 72,
          angle: 0,
          hpRatio: 1,
          isBoat: false,
          inAir: false,
          worldTime: 1 + i * 0.016,
          vehicleId: 1,
          dt: 0.016,
        },
        out
      );
    }
    expect(Math.abs(out.pitch)).toBeLessThan(0.01);
  });

  it('leans Bajaj Chetak scooter inward into corners while sedan leans outward', () => {
    const scooterSt = createVehicleSuspensionState(0);
    const sedanSt = createVehicleSuspensionState(0);
    const scooterOut: VehicleKinematicsResult = {
      pitch: 0,
      roll: 0,
      heaveOffset: 0,
      steerAngle: 0,
      isBraking: false,
      isReversing: false,
      accel: 0,
    };
    const sedanOut: VehicleKinematicsResult = { ...scooterOut };

    for (let i = 1; i <= 10; i++) {
      const angle = i * 0.04;
      stepVehicleSuspension(
        scooterSt,
        {
          kind: 'scooter',
          signedSpeed: 180,
          angle,
          hpRatio: 1,
          isBoat: false,
          inAir: false,
          worldTime: i * 0.016,
          vehicleId: 2,
          dt: 0.016,
        },
        scooterOut
      );
      stepVehicleSuspension(
        sedanSt,
        {
          kind: 'taxi',
          signedSpeed: 180,
          angle,
          hpRatio: 1,
          isBoat: false,
          inAir: false,
          worldTime: i * 0.016,
          vehicleId: 3,
          dt: 0.016,
        },
        sedanOut
      );
    }

    // Opposite roll signs prove inward two-wheeler lean vs outward 4-wheeler body roll
    expect(Math.sign(scooterOut.roll)).toBe(-Math.sign(sedanOut.roll));
    expect(Math.abs(scooterOut.roll)).toBeGreaterThan(0.01);
  });

  it('detects reverse gear cleanly for reverse lamp switching', () => {
    const st = createVehicleSuspensionState(0);
    const out: VehicleKinematicsResult = {
      pitch: 0,
      roll: 0,
      heaveOffset: 0,
      steerAngle: 0,
      isBraking: false,
      isReversing: false,
      accel: 0,
    };
    stepVehicleSuspension(
      st,
      {
        kind: 'auto_rickshaw',
        signedSpeed: -45,
        angle: 0,
        hpRatio: 0.9,
        isBoat: false,
        inAir: false,
        worldTime: 0.5,
        vehicleId: 4,
        dt: 0.016,
      },
      out
    );
    expect(out.isReversing).toBe(true);
    expect(out.isBraking).toBe(true);
  });
});

describe('Phase 10: Humanoid Blend-Tree Character Animation', () => {
  it('resolves priority state transitions across locomotion, combat, panic, and dodge', () => {
    const base = {
      speed: 0,
      walkCycle: 1,
      worldTime: 2,
      entityId: 7,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      dt: 0.016,
    };

    expect(resolveCharacterAnimState(base)).toBe('idle');
    expect(resolveCharacterAnimState({ ...base, speed: 55 })).toBe('walk');
    expect(resolveCharacterAnimState({ ...base, speed: 135 })).toBe('run');
    expect(resolveCharacterAnimState({ ...base, speed: 210 })).toBe('sprint');
    expect(resolveCharacterAnimState({ ...base, shootAnimTimer: 0.12 })).toBe('aim_shoot');
    expect(resolveCharacterAnimState({ ...base, isPanicking: true })).toBe('panic_flee');
    expect(resolveCharacterAnimState({ ...base, hitFlash: 0.15 })).toBe('hit_stagger');
    expect(resolveCharacterAnimState({ ...base, meleeSwingTimer: 0.1 })).toBe('melee_swing');
    expect(resolveCharacterAnimState({ ...base, isDodging: true, meleeSwingTimer: 0.1 })).toBe('dodge_roll');
  });

  it('blends limb angles smoothly without NaN and assigns deterministic idle styles', () => {
    const anim = createCharacterAnimData();
    for (let i = 0; i < 20; i++) {
      stepCharacterAnimation(anim, {
        speed: 190,
        walkCycle: i * 0.25,
        worldTime: i * 0.016,
        entityId: 12,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        dt: 0.016,
      });
    }
    expect(anim.state).toBe('sprint');
    expect(anim.blendMove).toBeGreaterThan(0.8);
    expect(Number.isFinite(anim.leftLegZ)).toBe(true);
    expect(Number.isFinite(anim.torsoPitch)).toBe(true);
    expect(anim.torsoPitch).toBeLessThan(0); // forward sprint lean
    expect(pickPedestrianIdleStyle(42)).toBe(pickPedestrianIdleStyle(42));
  });
});

describe('Phase 10: Gerstner Ocean, Monsoon Wetness & Storm Lightning', () => {
  it('computes bounded Gerstner ocean height and finite surface slopes', () => {
    const sample = evaluateGerstnerWave(4300, 2100, 12.5);
    expect(Math.abs(sample.height)).toBeLessThanOrEqual(2.5);
    expect(Number.isFinite(sample.slopeX)).toBe(true);
    expect(Number.isFinite(sample.slopeZ)).toBe(true);
  });

  it('drops road roughness and raises reflections progressively from clear -> drizzle -> heavy_monsoon', () => {
    const sun = computeSolarPosition(14.0);
    const clear = computeWetSurfaceParams('clear', sun);
    const drizzle = computeWetSurfaceParams('drizzle', sun);
    const monsoon = computeWetSurfaceParams('heavy_monsoon', sun);

    expect(monsoon.roadRoughness).toBeLessThan(drizzle.roadRoughness);
    expect(drizzle.roadRoughness).toBeLessThan(clear.roadRoughness);
    expect(monsoon.roadEnvIntensity).toBeGreaterThan(clear.roadEnvIntensity);
  });

  it('fires deterministic lightning only in heavy_monsoon and obeys reducedFlashing', () => {
    expect(evaluateMonsoonLightning('clear', 0.07, false)).toBe(0);
    expect(evaluateMonsoonLightning('drizzle', 0.07, false)).toBe(0);
    expect(evaluateMonsoonLightning('heavy_monsoon', 0.07, true)).toBe(0);
    expect(evaluateMonsoonLightning('heavy_monsoon', 0.07, false)).toBeGreaterThan(0.8);
  });
});

describe('Phase 10: Cinematic Camera Modes & Street Life Placement', () => {
  it('loops the Title Screen Madras fly-over smoothly and scales FOV with speed', () => {
    const start = evaluateTitleFlyoverPose(0);
    const loopEnd = evaluateTitleFlyoverPose(48);
    expect(start.eyeX).toBeCloseTo(loopEnd.eyeX, 4);
    expect(start.eyeY).toBeGreaterThan(80);

    const idleFov = computeDynamicFov(58, true, 0, false, false);
    const fastFov = computeDynamicFov(58, true, 1.0, false, false);
    const aimFov = computeDynamicFov(58, false, 0.2, true, false);
    const lockedFov = computeDynamicFov(58, true, 1.0, false, true);

    expect(fastFov).toBeGreaterThan(idleFov + 8);
    expect(aimFov).toBeLessThan(idleFov);
    expect(lockedFov).toBe(58);

    const noJitter = computeOrganicCameraJitter(4.2, true, 0.9, true);
    expect(noJitter.x).toBe(0);
    expect(noJitter.y).toBe(0);
  });

  it('rejects street-life placement inside existing building footprints', () => {
    const first = BUILDINGS[0];
    expect(isSpotClearOfRoadsAndBuildings(first.x + first.w * 0.5, first.y + first.h * 0.5)).toBe(
      false
    );
  });
});
