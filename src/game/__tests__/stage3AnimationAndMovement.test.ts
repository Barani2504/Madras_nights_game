import { describe, expect, it } from 'vitest';
import {
  advanceLocomotionKinematics,
  computeFootPlantingPose,
  computeHeadAndEyeLookAt,
  computeNaturalStrideLength,
  computeTurnAndAccelLean,
  createLocomotionKinematicsState,
  decomposeLocalVelocity,
  RIG_SHIN_SOLE_LEN,
  RIG_THIGH_LEN,
  solveTwoBoneLegIk,
  stepOnFootMovementCurve,
} from '../render/locomotionKinematics';
import { createCharacterAnimData, stepCharacterAnimation } from '../render/characterRig';
import { resolveQualityPreset } from '../render/qualityPresets';

describe('Stage 3: Locomotion Kinematics, Foot IK & Layered Animation', () => {
  it('decomposes world velocity into local forward and strafe components', () => {
    const out = { forward: 0, strafe: 0, speed: 0, isStrafing: false, forwardSign: 1 };

    // Facing East (+X), moving East -> pure forward
    decomposeLocalVelocity(120, 0, 0, out);
    expect(out.forward).toBeCloseTo(120, 4);
    expect(out.strafe).toBeCloseTo(0, 4);
    expect(out.isStrafing).toBe(false);
    expect(out.forwardSign).toBe(1);

    // Facing East (+X), moving South (+Y) -> pure right strafe
    decomposeLocalVelocity(0, 110, 0, out);
    expect(out.forward).toBeCloseTo(0, 4);
    expect(out.strafe).toBeCloseTo(110, 4);
    expect(out.isStrafing).toBe(true);

    // Facing East (+X), backing up West (-X) -> negative forward sign
    decomposeLocalVelocity(-85, 0, 0, out);
    expect(out.forward).toBeCloseTo(-85, 4);
    expect(out.forwardSign).toBe(-1);
  });

  it('scales natural stride length monotonically from walk to jog to sprint', () => {
    const walkStride = computeNaturalStrideLength(55);
    const jogStride = computeNaturalStrideLength(135);
    const sprintStride = computeNaturalStrideLength(215);

    expect(walkStride).toBeGreaterThan(9.5);
    expect(jogStride).toBeGreaterThan(walkStride);
    expect(sprintStride).toBeGreaterThan(jogStride);
    expect(sprintStride).toBeLessThan(30);
  });

  it('transitions cleanly through idle -> start -> walk -> jog -> sprint -> stop -> turn_in_place', () => {
    const kin = createLocomotionKinematicsState();
    const vel = { forward: 0, strafe: 0, speed: 0, isStrafing: false, forwardSign: 1 };

    // Idle
    advanceLocomotionKinematics(kin, 0, 0, 0, 1 / 60, true, vel);
    expect(kin.gait).toBe('idle');

    // Sudden launch -> start
    advanceLocomotionKinematics(kin, 65, 0, 0, 1 / 60, true, vel);
    expect(['start', 'walk']).toContain(kin.gait);

    // Sustained walk
    for (let i = 0; i < 20; i++) {
      advanceLocomotionKinematics(kin, 65, 0, 0, 1 / 60, true, vel);
    }
    expect(kin.gait).toBe('walk');

    // Jog
    for (let i = 0; i < 15; i++) {
      advanceLocomotionKinematics(kin, 138, 0, 0, 1 / 60, true, vel);
    }
    expect(kin.gait).toBe('jog');

    // Sprint
    for (let i = 0; i < 15; i++) {
      advanceLocomotionKinematics(kin, 212, 0, 0, 1 / 60, true, vel);
    }
    expect(kin.gait).toBe('sprint');
    expect(kin.stridePhase).toBeGreaterThan(2.0);

    // Hard brake -> stop
    advanceLocomotionKinematics(kin, 0, 0, 0, 1 / 60, true, vel);
    expect(kin.gait).toBe('stop');

    // Settle back to idle
    for (let i = 0; i < 30; i++) {
      advanceLocomotionKinematics(kin, 0, 0, 0, 1 / 60, true, vel);
    }
    expect(kin.gait).toBe('idle');

    // Rapid stationary rotation -> turn_in_place
    let ang = 0;
    for (let i = 0; i < 10; i++) {
      ang += 0.08; // ~4.8 rad/s
      advanceLocomotionKinematics(kin, 0, 0, ang, 1 / 60, true, vel);
    }
    expect(kin.gait).toBe('turn_in_place');
  });

  it('solves analytical two-bone leg IK accurately and enforces anatomical knee flexion', () => {
    const ik = { hipAngleZ: 0, kneeAngleZ: 0, reachableDist: 0, extensionRatio: 0 };
    const targetX = 3.2;
    const targetDownY = 8.4;

    solveTwoBoneLegIk(targetX, targetDownY, RIG_THIGH_LEN, RIG_SHIN_SOLE_LEN, ik);

    // Knee bends backward (negative Z in rig space)
    expect(ik.kneeAngleZ).toBeLessThan(-0.04);

    // Forward kinematics check: thigh + shin tip must hit (targetX, targetDownY)
    const fx =
      RIG_THIGH_LEN * Math.sin(ik.hipAngleZ) +
      RIG_SHIN_SOLE_LEN * Math.sin(ik.hipAngleZ + ik.kneeAngleZ);
    const fy =
      RIG_THIGH_LEN * Math.cos(ik.hipAngleZ) +
      RIG_SHIN_SOLE_LEN * Math.cos(ik.hipAngleZ + ik.kneeAngleZ);
    expect(fx).toBeCloseTo(targetX, 2);
    expect(fy).toBeCloseTo(targetDownY, 2);

    // Beyond max reach must softly clamp without NaN
    solveTwoBoneLegIk(12, 18, RIG_THIGH_LEN, RIG_SHIN_SOLE_LEN, ik);
    expect(Number.isFinite(ik.hipAngleZ)).toBe(true);
    expect(Number.isFinite(ik.kneeAngleZ)).toBe(true);
    expect(ik.extensionRatio).toBeLessThanOrEqual(0.993);
  });

  it('drops pelvis on sloped terrain and produces lateral hip abduction while strafing', () => {
    const ik = { hipAngleZ: 0, kneeAngleZ: 0, reachableDist: 0, extensionRatio: 0 };
    const flat = {
      pelvisDropY: 0,
      leftLegZ: 0,
      rightLegZ: 0,
      leftLegX: 0,
      rightLegX: 0,
      leftKneeZ: 0,
      rightKneeZ: 0,
      leftFootHeight: 0,
      rightFootHeight: 0,
    };
    const sloped = { ...flat };

    computeFootPlantingPose(Math.PI * 0.5, 1, 120, 0, 'jog', 0, 0, 0, ik, flat);
    computeFootPlantingPose(Math.PI * 0.5, 1, 120, 0, 'jog', 0.35, 0.15, 0, ik, sloped);

    // Steep slope must lower the pelvis more than flat ground so the downhill foot stays planted
    expect(sloped.pelvisDropY).toBeLessThan(flat.pelvisDropY);
    expect(sloped.leftKneeZ).toBeLessThan(0);
    expect(sloped.rightKneeZ).toBeLessThan(0);

    // Strafing right produces opposing lateral hip abduction angles
    const strafe = { ...flat };
    computeFootPlantingPose(Math.PI * 0.5, 1, 0, 125, 'walk', 0, 0, 0, ik, strafe);
    expect(Math.abs(strafe.leftLegX)).toBeGreaterThan(0.15);
    expect(strafe.leftLegX).toBeCloseTo(-strafe.rightLegX, 4);
  });

  it('computes dynamic turn banking, acceleration lean, and clamped head look-at', () => {
    const lean = { accelPitch: 0, bankRoll: 0, strafeRoll: 0 };
    computeTurnAndAccelLean(260, 2.4, 190, 0, lean);
    expect(lean.accelPitch).toBeLessThan(0); // forward pitch lean on acceleration
    expect(lean.bankRoll).toBeGreaterThan(0.05); // banks into turn

    const brakeLean = { accelPitch: 0, bankRoll: 0, strafeRoll: 0 };
    computeTurnAndAccelLean(-300, 0, 80, 0, brakeLean);
    expect(brakeLean.accelPitch).toBeGreaterThan(0); // slight lean back on braking

    const look = { headYaw: 0, headPitch: 0, shoulderFollowYaw: 0, eyeYawBias: 0 };
    computeHeadAndEyeLookAt(1.8, 0.9, 60, false, look);
    expect(Math.abs(look.headYaw)).toBeLessThanOrEqual(0.85);
    expect(look.headPitch).toBeLessThanOrEqual(0.42);
    expect(Math.abs(look.shoulderFollowYaw)).toBeGreaterThan(0.05);
  });

  it('accelerates, decelerates cleanly to zero, and turns smoothly via on-foot movement curve', () => {
    const out = { vx: 0, vy: 0, angle: 0, speed: 0, walkCycleDelta: 0 };
    let vx = 0;
    let vy = 0;
    let angle = 0;

    // 1 tick acceleration should ramp up smoothly, not jump instantly to 218
    stepOnFootMovementCurve(
      { curVx: vx, curVy: vy, curAngle: angle, inputX: 1, inputY: 0, sprinting: true, aiming: false, aimAngle: 0, dt: 1 / 60 },
      out
    );
    expect(out.speed).toBeGreaterThan(15);
    expect(out.speed).toBeLessThan(60);

    // 15 ticks reaches sprint speed
    for (let i = 0; i < 15; i++) {
      stepOnFootMovementCurve(
        { curVx: vx, curVy: vy, curAngle: angle, inputX: 1, inputY: 0, sprinting: true, aiming: false, aimAngle: 0, dt: 1 / 60 },
        out
      );
      vx = out.vx;
      vy = out.vy;
      angle = out.angle;
    }
    expect(out.speed).toBeGreaterThan(210);
    expect(out.walkCycleDelta).toBeGreaterThan(0.35);

    // Release input -> crisp deceleration to exact zero
    for (let i = 0; i < 12; i++) {
      stepOnFootMovementCurve(
        { curVx: vx, curVy: vy, curAngle: angle, inputX: 0, inputY: 0, sprinting: false, aiming: false, aimAngle: 0, dt: 1 / 60 },
        out
      );
      vx = out.vx;
      vy = out.vy;
      angle = out.angle;
    }
    expect(out.speed).toBe(0);
    expect(out.vx).toBe(0);
    expect(out.vy).toBe(0);
  });

  it('layers upper-body weapon aim & recoil over moving legs and respects Low/SoftGL quality switches', () => {
    const highData = createCharacterAnimData();
    const lowData = createCharacterAnimData();

    for (let i = 0; i < 20; i++) {
      stepCharacterAnimation(highData, {
        speed: 140,
        walkCycle: i * 0.4,
        worldTime: i * (1 / 60),
        entityId: -1,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0.14,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        twoHandedWeapon: true,
        weaponId: 'shotgun',
        isAiming: true,
        vx: 140,
        vy: 0,
        facingAngle: 0,
        slopeForward: 0.28,
        slopeRight: 0,
        footIkEnabled: true,
        layeredAnimEnabled: true,
        dt: 1 / 60,
      });

      stepCharacterAnimation(lowData, {
        speed: 140,
        walkCycle: i * 0.4,
        worldTime: i * (1 / 60),
        entityId: 5,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        slopeForward: 0.28,
        footIkEnabled: false,
        layeredAnimEnabled: false,
        dt: 1 / 60,
      });
    }

    // High tier: both arms raised for two-handed aim + recoil + pelvis dropped for slope while legs keep cycling
    expect(highData.rightArmZ).toBeGreaterThan(1.3);
    expect(highData.leftArmZ).toBeGreaterThan(1.1);
    expect(highData.weaponRecoilKick).toBeGreaterThan(0.15);
    expect(highData.pelvisDropY).toBeLessThan(-0.3);
    expect(Math.abs(highData.leftLegZ - highData.rightLegZ)).toBeGreaterThan(0.05);

    // Low tier: skips pelvis drop / foot IK to stay lightweight
    expect(lowData.pelvisDropY).toBe(0);

    // Quality preset gating verification
    const soft = resolveQualityPreset('high', true);
    const low = resolveQualityPreset('low', false);
    const med = resolveQualityPreset('medium', false);
    const high = resolveQualityPreset('high', false);
    expect(soft.footIkEnabled).toBe(false);
    expect(soft.layeredCharAnimEnabled).toBe(false);
    expect(low.footIkEnabled).toBe(false);
    expect(low.layeredCharAnimEnabled).toBe(false);
    expect(med.footIkEnabled).toBe(true);
    expect(med.layeredCharAnimEnabled).toBe(true);
    expect(high.footIkEnabled).toBe(true);
    expect(high.layeredCharAnimEnabled).toBe(true);
  });
});
