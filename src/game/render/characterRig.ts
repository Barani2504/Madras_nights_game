import * as THREE from 'three';
import type { CharacterRig } from './threeModels';
import {
  advanceLocomotionKinematics,
  clamp,
  computeFootPlantingPose,
  computeHeadAndEyeLookAt,
  computeNaturalStrideLength,
  computeTurnAndAccelLean,
  createLocomotionKinematicsState,
  dampValue,
  type FootPlantingResult,
  type HeadLookAtResult,
  type LocalVelocity,
  type LocomotionGait,
  type LocomotionKinematicsState,
  type TurnAndAccelLeanResult,
  type TwoBoneIkResult,
} from './locomotionKinematics';

/**
 * Stage 3: Layered Humanoid Character Animation Controller
 *
 * 3-Layer Animation Architecture (zero per-frame allocations):
 * - Layer 0 (Lower Body Locomotion + Two-Bone Leg IK):
 *     Smooth gait state machine (idle -> start -> walk -> jog -> sprint -> stop + turn_in_place),
 *     stride-length matched phase integration (eliminating foot sliding), strafe vs forward
 *     velocity decomposition, and analytical two-bone leg IK + pelvis drop on terrain slopes.
 * - Layer 1 (Spine Dynamics, Breathing & Look-At):
 *     Acceleration pitch lean, cornering bank roll, strafe lean, pelvis/shoulder counter-twist,
 *     ambient chest breathing, and anatomically clamped head/eye look-at with shoulder lead.
 * - Layer 2 (Additive Upper-Body Actions):
 *     Weapon-specific combat holds (fists, pipe, pistol, two-handed shotgun/SMG low-ready & aim),
 *     spring-damped recoil kickback, melee torso whip, umbrella, police call, social crowd actions,
 *     and vehicle enter/exit reach pose — layered cleanly over moving legs.
 *
 * Drives BOTH skinned GLB AnimationMixers (with smooth cross-fades & velocity-matched timeScale)
 * and procedural 7.5-heads anatomical rigs. Low / Software-GL tiers automatically fall back to the
 * lightweight single-pass locomotion path (`layeredAnimEnabled: false`).
 */

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'dodge_roll'
  | 'aim_shoot'
  | 'melee_swing'
  | 'panic_flee'
  | 'hit_stagger'
  | 'drive_sit'
  | 'fall'
  | 'vault_jump'
  | 'sleep_pavement'
  | 'queue_wait'
  | 'tea_sip'
  | 'crouch_hide';

export type PedestrianIdleStyle =
  | 'breathe'
  | 'chat_nod'
  | 'vendor_wave'
  | 'bus_wait'
  | 'look_around';

export interface CharacterAnimInput {
  speed: number;
  walkCycle: number;
  worldTime: number;
  entityId: number;
  isDodging: boolean;
  meleeSwingTimer: number;
  shootAnimTimer: number;
  hitFlash: number;
  isPanicking: boolean;
  isCallingPolice: boolean;
  hasUmbrella: boolean;
  dt: number;
  isSeated?: boolean;
  isFallen?: boolean;
  /** True when carrying a two-handed weapon (shotgun / SMG) for authentic dual-arm tactical hold. */
  twoHandedWeapon?: boolean;
  /** Optional Stage 5 social schedule activity driving distinct pedestrian animations. */
  socialActivity?: 'none' | 'chat' | 'queue' | 'tea_sip' | 'vendor' | 'sleep';
  /** Optional jump / vault air elevation (wu). */
  airHeight?: number;
  /** Stage 3: World velocity for strafe vs forward velocity decomposition. */
  vx?: number;
  vy?: number;
  /** Stage 3: Character facing angle (rad) for turn-rate banking & strafe projection. */
  facingAngle?: number;
  /** Stage 3: Desired head look-at yaw offset relative to facingAngle (rad). */
  lookAtYawOffset?: number;
  /** Stage 3: Desired head look-at pitch offset (rad, positive = look up). */
  lookAtPitchOffset?: number;
  /** Stage 3: Terrain ground slope (rise/run) along character forward axis. */
  slopeForward?: number;
  /** Stage 3: Terrain ground slope (rise/run) along character right axis. */
  slopeRight?: number;
  /** Stage 3: Quality-tier switch for two-bone leg IK + terrain foot planting (default true). */
  footIkEnabled?: boolean;
  /** Stage 3: Quality-tier switch for full 3-layer state machine & look-at (default true). */
  layeredAnimEnabled?: boolean;
  /** Stage 3: Optional weapon ID for distinct upper-body carry/aim silhouettes. */
  weaponId?: string;
  /** Stage 3: True when actively aiming (e.g. holding fire / gamepad aim). */
  isAiming?: boolean;
  /** Stage 3: Brief reach/step timer after exiting or entering a vehicle. */
  vehicleInteractTimer?: number;
  /** Stage 3: Respect reduced motion accessibility setting (calms head bob & banking). */
  reducedMotion?: boolean;
  /** True when Kai is actively concealed inside a GTA-style police hiding spot. */
  isHidden?: boolean;
}

export interface CharacterAnimStateData {
  state: CharacterAnimState;
  gait: LocomotionGait;
  blendMove: number;
  blendAim: number;
  blendPanic: number;
  blendStrafe: number;
  recoil: number;
  weaponRecoilKick: number;
  headYaw: number;
  headPitch: number;
  headBobY: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  pelvisYaw: number;
  pelvisRoll: number;
  pelvisDropY: number;
  shoulderYaw: number;
  shoulderPitch: number;
  chestBreathScale: number;
  leftLegZ: number;
  rightLegZ: number;
  leftLegX: number;
  rightLegX: number;
  leftKneeZ: number;
  rightKneeZ: number;
  leftArmZ: number;
  rightArmZ: number;
  leftArmX: number;
  rightArmX: number;
  leftArmY: number;
  rightArmY: number;
  leftElbowZ: number;
  rightElbowZ: number;
  /** Blended gun kinematics & motion-effect channels (zero-GC). */
  weaponKickBack: number;
  weaponPitchKick: number;
  slideBlowback: number;
  pumpOffset: number;
  equipTimer: number;
  pumpCycleTimer: number;
  muzzleFlashTimer: number;
  muzzleFlashScale: number;
  meleeTrailOpacity: number;
  comboParity: number;
  prevShootTimer: number;
  prevMeleeTimer: number;
  lastWeaponId: string;
  bodyBobY: number;
  bodyElevY: number;
  bodyPitch: number;
  bodyRoll: number;
  dodgeSpinPhase: number;
  activeGlbClipName: string;
  kinematics: LocomotionKinematicsState;
}

export interface WeaponKinematicsStep {
  weaponKickBack: number;
  weaponPitchKick: number;
  slideBlowback: number;
  pumpOffset: number;
  equipDipRad: number;
  muzzleFlashScale: number;
  meleeTrailOpacity: number;
}

/**
 * Pure deterministic solver computing weapon equip dip, 3-stage recoil recovery,
 * pistol/SMG blowback slide travel, shotgun pump-action forend cycle, and muzzle flash scale.
 */
export function evaluateWeaponKinematics(
  weaponId: string,
  recoil: number,
  pumpCycleTimer: number,
  equipTimer: number,
  muzzleFlashTimer: number,
  meleeSwingTimer: number,
  out: WeaponKinematicsStep
): WeaponKinematicsStep {
  const isShotgun = weaponId === 'shotgun';
  const isSmg = weaponId === 'smg';
  const isPistol = weaponId === 'pistol';
  const isFirearm = isShotgun || isSmg || isPistol;

  const kickScale = isShotgun ? 1.65 : isSmg ? 0.72 : isPistol ? 0.92 : 0.35;
  const pitchScale = isShotgun ? 0.36 : isSmg ? 0.14 : isPistol ? 0.22 : 0.08;

  out.weaponKickBack = recoil * kickScale;
  out.weaponPitchKick = recoil * pitchScale;

  // Crisp slide / bolt blowback along -X on pistol & SMG shots
  out.slideBlowback = isPistol ? recoil * 1.55 : isSmg ? recoil * 1.35 : 0;

  // Shotgun pump-action forend pulls smoothly back & forward between 0.06s..0.32s after firing
  if (isShotgun && pumpCycleTimer > 0.01 && pumpCycleTimer < 0.28) {
    const u = clamp(1 - pumpCycleTimer / 0.28, 0, 1);
    out.pumpOffset = Math.sin(u * Math.PI) * 2.55;
  } else {
    out.pumpOffset = 0;
  }

  // Smooth equip/draw arm dip when switching weapons (0.24s)
  if (equipTimer > 0.001) {
    const eqU = clamp(1 - equipTimer / 0.24, 0, 1);
    out.equipDipRad = Math.sin(eqU * Math.PI) * 0.78;
  } else {
    out.equipDipRad = 0;
  }

  // 3D star-cone muzzle flash scale for firearms (~55ms crisp pop)
  if (isFirearm && muzzleFlashTimer > 0.001) {
    const mfU = clamp(muzzleFlashTimer / 0.055, 0, 1);
    const gunSize = isShotgun ? 1.55 : isSmg ? 1.12 : 0.95;
    out.muzzleFlashScale = (0.45 + mfU * 0.65) * gunSize;
  } else {
    out.muzzleFlashScale = 0;
  }

  // Curved swing-arc motion ribbon opacity during melee strikes
  if (meleeSwingTimer > 0.01) {
    const arcU = clamp(meleeSwingTimer / 0.2, 0, 1);
    out.meleeTrailOpacity = Math.sin(arcU * Math.PI) * (weaponId === 'pipe' ? 0.68 : 0.42);
  } else {
    out.meleeTrailOpacity = 0;
  }

  return out;
}

// Reusable zero-GC module-level scratch structs for hot-loop animation evaluation
const VEL_SCRATCH: LocalVelocity = {
  forward: 0,
  strafe: 0,
  speed: 0,
  isStrafing: false,
  forwardSign: 1,
};
const IK_SCRATCH: TwoBoneIkResult = {
  hipAngleZ: 0,
  kneeAngleZ: 0,
  reachableDist: 10.59,
  extensionRatio: 1,
};
const FOOT_SCRATCH: FootPlantingResult = {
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
const LEAN_SCRATCH: TurnAndAccelLeanResult = {
  accelPitch: 0,
  bankRoll: 0,
  strafeRoll: 0,
};
const LOOK_SCRATCH: HeadLookAtResult = {
  headYaw: 0,
  headPitch: 0,
  shoulderFollowYaw: 0,
  eyeYawBias: 0,
};

const WEAPON_KIN_SCRATCH: WeaponKinematicsStep = {
  weaponKickBack: 0,
  weaponPitchKick: 0,
  slideBlowback: 0,
  pumpOffset: 0,
  equipDipRad: 0,
  muzzleFlashScale: 0,
  meleeTrailOpacity: 0,
};

export function createCharacterAnimData(): CharacterAnimStateData {
  return {
    state: 'idle',
    gait: 'idle',
    blendMove: 0,
    blendAim: 0,
    blendPanic: 0,
    blendStrafe: 0,
    recoil: 0,
    weaponRecoilKick: 0,
    headYaw: 0,
    headPitch: 0,
    headBobY: 0,
    torsoPitch: 0,
    torsoYaw: 0,
    torsoRoll: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    pelvisDropY: 0,
    shoulderYaw: 0,
    shoulderPitch: 0,
    chestBreathScale: 1,
    leftLegZ: 0,
    rightLegZ: 0,
    leftLegX: 0,
    rightLegX: 0,
    leftKneeZ: 0,
    rightKneeZ: 0,
    leftArmZ: 0,
    rightArmZ: 0,
    leftArmX: 0,
    rightArmX: 0,
    leftArmY: 0,
    rightArmY: 0,
    leftElbowZ: 0,
    rightElbowZ: 0,
    weaponKickBack: 0,
    weaponPitchKick: 0,
    slideBlowback: 0,
    pumpOffset: 0,
    equipTimer: 0,
    pumpCycleTimer: 0,
    muzzleFlashTimer: 0,
    muzzleFlashScale: 0,
    meleeTrailOpacity: 0,
    comboParity: 0,
    prevShootTimer: 0,
    prevMeleeTimer: 0,
    lastWeaponId: '',
    bodyBobY: 0,
    bodyElevY: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    dodgeSpinPhase: 0,
    activeGlbClipName: '',
    kinematics: createLocomotionKinematicsState(),
  };
}

export function resolveCharacterAnimState(input: CharacterAnimInput): CharacterAnimState {
  if (input.isFallen) return 'fall';
  if (input.isSeated) return 'drive_sit';
  if (input.isDodging) return 'dodge_roll';
  if ((input.airHeight ?? 0) > 2.5) return 'vault_jump';
  if (input.meleeSwingTimer > 0) return 'melee_swing';
  if (input.hitFlash > 0.08) return 'hit_stagger';
  if (input.isPanicking) return 'panic_flee';
  if (input.shootAnimTimer > 0) return 'aim_shoot';
  if (input.isHidden && input.speed <= 75) return 'crouch_hide';
  if (input.speed > 175) return 'sprint';
  if (input.speed > 105) return 'run';
  if (input.speed > 12) return 'walk';
  if (input.socialActivity === 'sleep') return 'sleep_pavement';
  if (input.socialActivity === 'tea_sip') return 'tea_sip';
  if (input.socialActivity === 'queue') return 'queue_wait';
  return 'idle';
}

export function pickPedestrianIdleStyle(entityId: number): PedestrianIdleStyle {
  const styles: readonly PedestrianIdleStyle[] = [
    'breathe',
    'chat_nod',
    'vendor_wave',
    'bus_wait',
    'look_around',
  ];
  return styles[Math.abs(entityId) % styles.length];
}

/**
 * Computes velocity-matched GLB animation timeScale to prevent foot sliding.
 */
export function computeGlbClipTimeScale(state: CharacterAnimState, speed: number): number {
  if (state === 'walk') {
    const stride = computeNaturalStrideLength(speed);
    const refRate = 78 / computeNaturalStrideLength(78);
    return clamp((speed / stride) / refRate, 0.55, 1.65);
  }
  if (state === 'run' || state === 'sprint' || state === 'panic_flee') {
    const stride = computeNaturalStrideLength(speed);
    const refRate = 155 / computeNaturalStrideLength(155);
    return clamp((speed / stride) / refRate, 0.75, 1.85);
  }
  return 1.0;
}

function findMatchingGlbClip(
  clips: THREE.AnimationClip[],
  state: CharacterAnimState
): THREE.AnimationClip | null {
  if (clips.length === 0) return null;
  const preferred: readonly string[] =
    state === 'walk'
      ? ['walk', 'locomotion', 'move']
      : state === 'run' || state === 'sprint' || state === 'panic_flee'
        ? ['run', 'sprint', 'jog', 'walk']
        : state === 'drive_sit'
          ? ['drive', 'sit', 'seated', 'idle']
          : state === 'aim_shoot'
            ? ['aim', 'shoot', 'fire', 'idle']
            : state === 'melee_swing'
              ? ['punch', 'melee', 'attack', 'swing']
              : state === 'fall' || state === 'hit_stagger' || state === 'sleep_pavement'
                ? ['fall', 'death', 'hit', 'stagger', 'idle']
                : ['idle', 'breathe', 'stand'];

  for (const key of preferred) {
    for (let i = 0; i < clips.length; i++) {
      if (clips[i].name.toLowerCase().includes(key)) {
        return clips[i];
      }
    }
  }
  return clips[0] ?? null;
}

/**
 * Pure layered kinematic & analytical two-bone leg IK evaluation (mutates `data` in-place, zero GC).
 */
export function stepCharacterAnimation(
  data: CharacterAnimStateData,
  input: CharacterAnimInput
): CharacterAnimStateData {
  const dt = clamp(input.dt, 0.004, 0.05);
  const nextState = resolveCharacterAnimState(input);
  data.state = nextState;

  const layeredEnabled = input.layeredAnimEnabled !== false;
  const footIkEnabled = layeredEnabled && input.footIkEnabled !== false;
  const motionScale = input.reducedMotion ? 0.45 : 1.0;

  const canMove =
    !input.isSeated &&
    !input.isFallen &&
    !input.isDodging &&
    nextState !== 'sleep_pavement' &&
    nextState !== 'vault_jump';

  const facingAngle = input.facingAngle ?? 0;
  const vx = input.vx !== undefined ? input.vx : Math.cos(facingAngle) * input.speed;
  const vy = input.vy !== undefined ? input.vy : Math.sin(facingAngle) * input.speed;

  // ---------------------------------------------------------------------------
  // LAYER 0: Lower-Body Locomotion State Machine + Stride-Matched Phase + Foot IK
  // ---------------------------------------------------------------------------
  let cycle: number;
  let gait: LocomotionGait;
  let isStrafing = false;
  let strafeSpeed = 0;
  let forwardSpeed = input.speed;
  let forwardAccel = 0;
  let turnRate = 0;
  let turnInPlaceWeight = 0;

  if (layeredEnabled) {
    advanceLocomotionKinematics(data.kinematics, vx, vy, facingAngle, dt, canMove, VEL_SCRATCH);
    gait = data.kinematics.gait;
    data.gait = gait;
    cycle = data.kinematics.stridePhase;
    isStrafing = VEL_SCRATCH.isStrafing;
    strafeSpeed = data.kinematics.smoothedStrafe;
    forwardSpeed = data.kinematics.smoothedForward;
    forwardAccel = data.kinematics.forwardAccel;
    turnRate = data.kinematics.turnRate;
    turnInPlaceWeight = clamp(data.kinematics.turnInPlaceTimer / 0.24, 0, 1);
  } else {
    gait =
      !canMove || input.speed <= 12
        ? 'idle'
        : input.speed > 175
          ? 'sprint'
          : input.speed > 105
            ? 'jog'
            : 'walk';
    data.gait = gait;
    cycle = input.walkCycle * 1.48;
  }

  const moving =
    canMove &&
    (input.speed > 12 || (layeredEnabled && data.kinematics.smoothedSpeed > 12));
  const effSpeed = layeredEnabled ? Math.max(input.speed, data.kinematics.smoothedSpeed) : input.speed;
  const moveTarget = moving ? clamp(effSpeed / 165, 0, 1) : 0;
  const aimTarget = input.shootAnimTimer > 0 || input.isAiming ? 1 : 0;
  const panicTarget = input.isPanicking ? 1 : 0;
  const strafeTarget = isStrafing && moving ? clamp(Math.abs(strafeSpeed) / 120, 0, 1) : 0;

  data.blendMove = dampValue(data.blendMove, moveTarget, 12, dt);
  data.blendAim = dampValue(data.blendAim, aimTarget, 16, dt);
  data.blendPanic = dampValue(data.blendPanic, panicTarget, 10, dt);
  data.blendStrafe = dampValue(data.blendStrafe, strafeTarget, 12, dt);

  let targetLeftLeg: number;
  let targetRightLeg: number;
  let targetLeftLegX = 0;
  let targetRightLegX = 0;
  let finalLeftKnee: number;
  let finalRightKnee: number;
  let targetPelvisDropY = 0;
  let strideBob: number;

  if (footIkEnabled && canMove) {
    computeFootPlantingPose(
      cycle,
      data.blendMove,
      forwardSpeed,
      strafeSpeed,
      gait,
      input.slopeForward ?? 0,
      input.slopeRight ?? 0,
      turnInPlaceWeight,
      IK_SCRATCH,
      FOOT_SCRATCH
    );
    targetLeftLeg = FOOT_SCRATCH.leftLegZ;
    targetRightLeg = FOOT_SCRATCH.rightLegZ;
    targetLeftLegX = FOOT_SCRATCH.leftLegX;
    targetRightLegX = FOOT_SCRATCH.rightLegX;
    finalLeftKnee = FOOT_SCRATCH.leftKneeZ;
    finalRightKnee = FOOT_SCRATCH.rightKneeZ;
    targetPelvisDropY = FOOT_SCRATCH.pelvisDropY;
    const bobAmp = gait === 'sprint' ? 1.05 : gait === 'jog' ? 0.78 : 0.48;
    strideBob = Math.abs(Math.cos(cycle)) * bobAmp * data.blendMove * motionScale;
  } else {
    // Lightweight single-pass trigonometric locomotion (Low / Software-GL / LOD1+ fallback)
    const strideAmp =
      nextState === 'sprint'
        ? 0.88
        : nextState === 'run' || nextState === 'panic_flee'
          ? 0.72
          : 0.48;
    const legSwing = Math.sin(cycle) * strideAmp * data.blendMove;
    const kneeAmp = nextState === 'sprint' ? 0.96 : nextState === 'run' ? 0.78 : 0.50;
    targetLeftLeg = legSwing;
    targetRightLeg = -legSwing;
    finalLeftKnee = -Math.max(0, -Math.cos(cycle)) * kneeAmp * data.blendMove;
    finalRightKnee = -Math.max(0, Math.cos(cycle)) * kneeAmp * data.blendMove;
    strideBob =
      Math.abs(Math.cos(cycle)) *
      (nextState === 'sprint' ? 1.12 : 0.78) *
      data.blendMove *
      motionScale;
  }

  // ---------------------------------------------------------------------------
  // LAYER 1: Spine Dynamics, Breathing, Turn/Accel Lean & Head/Eye Look-At
  // ---------------------------------------------------------------------------
  const idleStyle = pickPedestrianIdleStyle(input.entityId);
  const breathRate = moving ? 3.2 : 2.15;
  const idlePhase = input.worldTime * breathRate + input.entityId * 1.37;
  const idleBreathe = Math.sin(idlePhase) * 0.19 * (1 - data.blendMove * 0.65);
  const chestBreathScale =
    1.0 + Math.sin(idlePhase) * (moving ? 0.028 : 0.024) * (1 - data.blendMove * 0.35);

  let targetHeadYaw =
    Math.sin(input.worldTime * 0.85 + input.entityId * 2.1) * 0.24 * (1 - data.blendMove);
  let targetHeadPitch = 0;
  let lookShoulderLead = 0;

  if (layeredEnabled && (input.lookAtYawOffset !== undefined || input.lookAtPitchOffset !== undefined)) {
    computeHeadAndEyeLookAt(
      input.lookAtYawOffset ?? 0,
      input.lookAtPitchOffset ?? 0,
      effSpeed,
      data.blendAim > 0.25,
      LOOK_SCRATCH
    );
    targetHeadYaw = LOOK_SCRATCH.headYaw;
    targetHeadPitch = LOOK_SCRATCH.headPitch;
    lookShoulderLead = LOOK_SCRATCH.shoulderFollowYaw;
  }

  let idleRightArm = 0;
  let idleLeftArm = 0;
  let targetLeftArmX = 0.04;
  let targetRightArmX = -0.04;

  if (!moving && !input.isPanicking && input.shootAnimTimer <= 0 && !input.isSeated) {
    if (input.socialActivity === 'tea_sip') {
      const sipWave = Math.max(0, Math.sin(input.worldTime * 1.6 + input.entityId));
      idleRightArm = 0.45 + sipWave * 0.68;
      targetHeadPitch = -sipWave * 0.16;
    } else if (input.socialActivity === 'queue') {
      targetHeadYaw = Math.sin(input.worldTime * 0.7 + input.entityId) * 0.44;
      idleLeftArm = 0.04;
    } else if (input.socialActivity === 'chat' || idleStyle === 'chat_nod') {
      // Natural conversational nod with relaxed hands near sides (never zombie reaching!)
      targetHeadPitch = Math.sin(input.worldTime * 3.4 + input.entityId) * 0.12;
      idleRightArm = 0.09 + Math.sin(input.worldTime * 2.6 + input.entityId) * 0.08;
      idleLeftArm = 0.05 + Math.cos(input.worldTime * 2.2 + input.entityId) * 0.05;
    } else if (input.socialActivity === 'vendor' || idleStyle === 'vendor_wave') {
      idleRightArm = 0.34 + Math.sin(input.worldTime * 3.8 + input.entityId) * 0.18;
      targetRightArmX = -0.14;
    } else if (idleStyle === 'bus_wait') {
      targetHeadYaw = Math.sin(input.worldTime * 0.55 + input.entityId) * 0.42;
    } else if (idleStyle === 'look_around') {
      targetHeadYaw = Math.sin(input.worldTime * 1.15 + input.entityId) * 0.48;
    }
  }

  if (input.isCallingPolice) {
    idleRightArm = 1.42;
    targetRightArmX = 0.22;
    targetHeadPitch = -0.12;
  }

  // Dynamic turn banking, acceleration pitch lean & strafe roll
  let accelPitch = 0;
  let bankRoll = 0;
  let strafeRoll = 0;
  if (layeredEnabled && canMove) {
    computeTurnAndAccelLean(forwardAccel, turnRate, effSpeed, strafeSpeed, LEAN_SCRATCH);
    accelPitch = LEAN_SCRATCH.accelPitch * motionScale;
    bankRoll = LEAN_SCRATCH.bankRoll * motionScale;
    strafeRoll = LEAN_SCRATCH.strafeRoll * motionScale;
  }

  // Natural pelvis + shoulder counter-rotation scaled by full walk stride intensity (not sluggish sprint fraction)
  const strideNorm = clamp(data.blendMove * 2.15, 0, 1);
  const legSwingScalar =
    Math.sin(cycle) *
    (gait === 'sprint' ? 0.92 : gait === 'jog' ? 0.74 : 0.50) *
    strideNorm;
  const strafePelvisBias = isStrafing ? clamp(strafeSpeed / 150, -1, 1) * 0.28 * data.blendStrafe : 0;
  const idleWeightShiftRoll = !moving && canMove ? Math.sin(idlePhase * 0.45) * 0.028 : 0;
  const targetPelvisYaw = moving
    ? -Math.sin(cycle) * (gait === 'sprint' ? 0.18 : gait === 'jog' ? 0.14 : 0.10) * strideNorm + strafePelvisBias
    : turnInPlaceWeight * data.kinematics.turnInPlaceDir * 0.16;
  const targetPelvisRoll = moving
    ? Math.cos(cycle) * (gait === 'sprint' ? 0.062 : 0.042) * strideNorm + strafeRoll * 0.5
    : idleWeightShiftRoll;
  let targetShoulderYaw =
    (moving ? Math.sin(cycle) * (gait === 'sprint' ? 0.28 : gait === 'jog' ? 0.21 : 0.14) * strideNorm - strafePelvisBias * 0.55 : 0) +
    lookShoulderLead;

  const baseForwardLean = moving
    ? gait === 'sprint'
      ? -0.21
      : gait === 'jog'
        ? -0.12
        : -0.04 * strideNorm
    : 0;
  let targetTorsoPitch = baseForwardLean + accelPitch;
  let targetTorsoYaw = moving ? Math.sin(cycle) * 0.11 * strideNorm : 0;
  let targetTorsoRoll = bankRoll + strafeRoll;
  let targetShoulderPitch = Math.sin(idlePhase) * 0.022 * (1 - strideNorm * 0.5);

  // ---------------------------------------------------------------------------
  // LAYER 2: Additive Upper-Body Actions (Weapons, Recoil, Melee, Umbrella, Vehicle)
  // ---------------------------------------------------------------------------
  // Real human arm counter-swing: left arm swings forward opposite right leg (and vice versa)
  const armCounterAmp = gait === 'sprint' ? 1.04 : gait === 'jog' ? 0.92 : 0.78;
  const walkLeftArm = -legSwingScalar * armCounterAmp + idleLeftArm * (1 - strideNorm);
  const walkRightArm = legSwingScalar * armCounterAmp + idleRightArm * (1 - strideNorm);

  let targetLeftArm = walkLeftArm;
  let targetRightArm = walkRightArm;

  // Natural human elbows: relaxed straight (~0.08 rad) in idle & backswing, soft bend on forward walk swing,
  // athletic bent pump on jog & sprint!
  const baseElbow = !moving
    ? 0.07
    : gait === 'sprint'
      ? 0.86
      : gait === 'jog'
        ? 0.58
        : 0.08;
  const swingElbowGain = gait === 'sprint' ? 0.36 : gait === 'jog' ? 0.38 : 0.28;
  let targetLeftElbow = baseElbow + Math.max(0, -Math.sin(cycle)) * swingElbowGain * strideNorm;
  let targetRightElbow = baseElbow + Math.max(0, Math.sin(cycle)) * swingElbowGain * strideNorm;

  if (input.hasUmbrella) {
    targetLeftArm = 0.85;
    targetLeftElbow = 0.65;
  }

  if (data.blendPanic > 0.05) {
    // Realistic panicked sprint arm pump (running hard, looking back) rather than stiff zombie arms overhead
    const panicDrive = Math.sin(cycle) * 0.85;
    targetLeftArm = targetLeftArm * (1 - data.blendPanic) + (-panicDrive + 0.28) * data.blendPanic;
    targetRightArm = targetRightArm * (1 - data.blendPanic) + (panicDrive + 0.28) * data.blendPanic;
    targetLeftElbow = 1.05;
    targetRightElbow = 1.05;
  }

  // Spring-damped weapon recoil impulse, equip draw, slide blowback, shotgun pump & muzzle flash
  const curWeapon = input.weaponId ?? (input.twoHandedWeapon ? 'shotgun' : 'fists');
  if (curWeapon !== data.lastWeaponId) {
    if (data.lastWeaponId !== '' && curWeapon !== 'fists') {
      data.equipTimer = 0.24;
    }
    data.lastWeaponId = curWeapon;
    data.pumpCycleTimer = 0;
  }
  data.equipTimer = Math.max(0, data.equipTimer - dt);
  data.pumpCycleTimer = Math.max(0, data.pumpCycleTimer - dt);
  data.muzzleFlashTimer = Math.max(0, data.muzzleFlashTimer - dt);

  // Detect fresh shot trigger (shootAnimTimer rising edge)
  const freshShot = input.shootAnimTimer > data.prevShootTimer + 0.025;
  if (freshShot) {
    data.muzzleFlashTimer = 0.055;
    if (curWeapon === 'shotgun') {
      data.pumpCycleTimer = 0.34;
    }
  }
  data.prevShootTimer = input.shootAnimTimer;

  // Detect fresh melee strike to alternate forehand/backhand combo swings fluidly
  if (input.meleeSwingTimer > data.prevMeleeTimer + 0.025) {
    data.comboParity = data.comboParity === 0 ? 1 : 0;
  }
  data.prevMeleeTimer = input.meleeSwingTimer;

  const recoilTarget = input.shootAnimTimer > 0.065 ? 1.0 : 0.0;
  data.recoil = dampValue(data.recoil, recoilTarget, recoilTarget > 0 ? 38 : 13, dt);
  const weaponRecoilKick = data.recoil * (input.twoHandedWeapon ? 0.36 : 0.24);

  evaluateWeaponKinematics(
    curWeapon,
    data.recoil,
    data.pumpCycleTimer,
    data.equipTimer,
    data.muzzleFlashTimer,
    input.meleeSwingTimer,
    WEAPON_KIN_SCRATCH
  );

  const isMeleeWeapon = curWeapon === 'pipe' || curWeapon === 'fists';
  const isThrownWeapon = curWeapon === 'molotov' || curWeapon === 'grenade';
  let targetLeftArmY = 0;
  let targetRightArmY = 0;
  const pumpPullRatio = WEAPON_KIN_SCRATCH.pumpOffset / 2.55;

  if (input.meleeSwingTimer > 0) {
    // Alternating fluid forehand / backhand combo arc with shoulder sweep & follow-through
    const u = clamp(1 - input.meleeSwingTimer / 0.2, 0, 1);
    const swingArc = Math.sin(u * Math.PI);
    const sweep = (u - 0.5) * 2; // -1 windup -> +1 follow-through
    const dirSign = data.comboParity === 0 ? 1 : -1;
    targetRightArm = 1.65 + swingArc * 0.65;
    targetRightElbow = 0.34 + (1 - swingArc) * 0.42;
    targetRightArmX = 0.26 * dirSign;
    targetRightArmY = sweep * 0.85 * dirSign;
    targetLeftArm = -0.32 * swingArc + 0.38;
    targetLeftElbow = 0.72;
    targetLeftArmY = -0.25 * dirSign;
  } else if (data.blendAim > 0.05) {
    const w = data.blendAim;
    if (isThrownWeapon) {
      targetRightArm = targetRightArm * (1 - w) + (2.08 - weaponRecoilKick) * w;
      targetRightElbow = 0.64;
      targetRightArmY = -0.18 * w;
      targetLeftArm = targetLeftArm * (1 - w) + 0.56 * w;
      targetLeftArmY = 0.16 * w;
    } else {
      const equipDip = input.shootAnimTimer > 0.01 ? 0 : WEAPON_KIN_SCRATCH.equipDipRad;
      targetRightArm = targetRightArm * (1 - w) + (1.46 + weaponRecoilKick * 0.85 - equipDip) * w;
      targetRightElbow = 0.12 + weaponRecoilKick * 0.34 + equipDip * 0.35;
      targetShoulderPitch += weaponRecoilKick * 0.42 * w;
      if (input.twoHandedWeapon) {
        // Two-handed shotgun / SMG shouldered tactical grip with left arm tracking pump forend!
        const pumpElbowPull = pumpPullRatio * 0.46;
        const pumpShoulderPull = pumpPullRatio * 0.24;
        targetRightArmY = 0.14 * w;
        targetRightArmX = -0.1 * w;
        targetLeftArm =
          targetLeftArm * (1 - w) + (1.36 + weaponRecoilKick * 0.65 - pumpShoulderPull - equipDip * 0.5) * w;
        targetLeftElbow = 0.48 + pumpElbowPull;
        targetLeftArmX = -0.34 * w;
        targetLeftArmY = -(0.54 + pumpPullRatio * 0.08) * w;
        targetShoulderYaw -= 0.18 * w; // slight athletic blading
      } else {
        // Authentic two-handed Weaver/isosceles support-hand pistol grip
        targetRightArmY = 0.18 * w;
        targetLeftArm = targetLeftArm * (1 - w) + (1.32 + weaponRecoilKick * 0.42 - equipDip * 0.45) * w;
        targetLeftElbow = 0.34;
        targetLeftArmX = -0.26 * w;
        targetLeftArmY = -0.44 * w;
      }
    }
  } else if (input.twoHandedWeapon && canMove) {
    // Low-ready tactical carry for shotgun/SMG with both hands cradling receiver & forend
    const equipDip = WEAPON_KIN_SCRATCH.equipDipRad;
    const strideSway = Math.sin(cycle) * 0.08 * data.blendMove;
    targetRightArm = 0.56 + strideSway - equipDip * 0.5;
    targetRightElbow = 0.72;
    targetRightArmY = 0.16;
    targetLeftArm = 0.54 - strideSway * 0.6;
    targetLeftElbow = 0.82;
    targetLeftArmX = -0.28;
    targetLeftArmY = -0.48;
  } else if (curWeapon === 'pipe' && canMove && !input.isPanicking) {
    // Distinct iron pipe carry at side-ready with natural arm swing
    targetRightArm = targetRightArm * 0.45 + 0.38 - WEAPON_KIN_SCRATCH.equipDipRad * 0.5;
    targetRightElbow = 0.52;
    targetRightArmX = -0.1;
  } else if (!isMeleeWeapon && curWeapon !== 'fists' && canMove && !input.isPanicking) {
    // Pistol / throwable low-ready carry
    targetRightArm = targetRightArm * 0.45 + 0.32 - WEAPON_KIN_SCRATCH.equipDipRad * 0.5;
    targetRightElbow = 0.48;
  }

  // Brief vehicle step-out / door-reach upper-body pose
  if ((input.vehicleInteractTimer ?? 0) > 0.01 && canMove) {
    const reachW = clamp((input.vehicleInteractTimer ?? 0) / 0.25, 0, 1);
    targetLeftArm = targetLeftArm * (1 - reachW) + 1.05 * reachW;
    targetLeftElbow = 0.45;
    targetLeftArmY = -0.22 * reachW;
    targetTorsoYaw += 0.22 * reachW;
  }

  let targetBodyElev = input.airHeight ? Math.min(28, input.airHeight) : 0;
  let targetBodyPitch = 0;
  let targetBodyRoll = bankRoll * 0.35;

  // Full-body override states (dodge roll, fall, sleep, vault, stagger, drive)
  if (input.isDodging) {
    data.dodgeSpinPhase += dt * 15.5;
    targetBodyPitch = -Math.min(Math.PI * 2, data.dodgeSpinPhase);
    targetTorsoPitch = -0.55;
    targetBodyElev = 2.8 + Math.sin(Math.min(Math.PI, data.dodgeSpinPhase * 0.5)) * 2.4;
    targetPelvisDropY = 0;
    targetLeftLeg = 1.1;
    targetRightLeg = 0.9;
    targetLeftLegX = 0;
    targetRightLegX = 0;
    finalLeftKnee = -1.35;
    finalRightKnee = -1.25;
  } else {
    data.dodgeSpinPhase = 0;
    if (nextState === 'fall') {
      targetBodyPitch = -Math.PI * 0.48;
      targetBodyRoll = (input.entityId % 2 === 0 ? 1 : -1) * 0.26;
      targetBodyElev = -9.6;
      targetPelvisDropY = 0;
      targetLeftArm = 0.45;
      targetRightArm = -0.35;
      targetLeftLeg = 0.22;
      targetRightLeg = -0.18;
      targetLeftLegX = 0;
      targetRightLegX = 0;
      finalLeftKnee = -0.45;
      finalRightKnee = -0.32;
    } else if (nextState === 'sleep_pavement') {
      targetBodyPitch = Math.PI * 0.48;
      targetBodyRoll = 0.85;
      targetBodyElev = -9.8;
      targetPelvisDropY = 0;
      targetLeftLeg = 0.85;
      targetRightLeg = 0.72;
      targetLeftLegX = 0;
      targetRightLegX = 0;
      finalLeftKnee = -1.1;
      finalRightKnee = -0.95;
      targetLeftArm = 0.6;
      targetRightArm = 0.45;
    } else if (nextState === 'vault_jump') {
      targetTorsoPitch = -0.25;
      targetPelvisDropY = 0;
      targetLeftLeg = 0.85;
      targetRightLeg = -0.45;
      targetLeftLegX = 0;
      targetRightLegX = 0;
      finalLeftKnee = -0.95;
      finalRightKnee = -0.65;
      targetLeftArm = -0.65;
      targetRightArm = 0.85;
    } else if (nextState === 'hit_stagger') {
      targetTorsoPitch = 0.3;
      targetHeadPitch = 0.26;
    } else if (input.meleeSwingTimer > 0) {
      targetTorsoYaw = Math.sin((input.meleeSwingTimer / 0.2) * Math.PI) * 0.55;
      targetShoulderYaw = targetTorsoYaw * 0.62;
    } else if (nextState === 'drive_sit') {
      targetLeftArm = 0.95;
      targetRightArm = 0.95;
      targetLeftElbow = 0.55;
      targetRightElbow = 0.55;
      targetBodyElev = -4.2;
      targetPelvisDropY = 0;
      targetLeftLeg = 1.35;
      targetRightLeg = 1.35;
      targetLeftLegX = 0;
      targetRightLegX = 0;
      finalLeftKnee = -1.35;
      finalRightKnee = -1.35;
    } else if (nextState === 'crouch_hide') {
      // GTA-style low stealth crouch behind crates, bushes, or alley cover
      targetPelvisDropY -= 4.2;
      targetTorsoPitch = -0.34;
      targetHeadPitch = 0.22;
      targetLeftLeg = Math.max(0.68, targetLeftLeg * 0.5 + 0.72);
      targetRightLeg = Math.max(0.58, targetRightLeg * 0.5 + 0.62);
      finalLeftKnee = -1.18;
      finalRightKnee = -1.08;
      targetLeftArm = 0.48;
      targetRightArm = 0.52;
      targetLeftElbow = 0.88;
      targetRightElbow = 0.88;
      targetLeftArmX = -0.18;
      targetRightArmX = 0.16;
    }
  }

  // Smooth exponential damping across all joint & weapon channels (crisp limb tracking without stride attenuation)
  data.leftLegZ = dampValue(data.leftLegZ, targetLeftLeg, 36, dt);
  data.rightLegZ = dampValue(data.rightLegZ, targetRightLeg, 36, dt);
  data.leftLegX = dampValue(data.leftLegX, targetLeftLegX, 26, dt);
  data.rightLegX = dampValue(data.rightLegX, targetRightLegX, 26, dt);
  data.leftKneeZ = dampValue(data.leftKneeZ, finalLeftKnee, 36, dt);
  data.rightKneeZ = dampValue(data.rightKneeZ, finalRightKnee, 36, dt);
  data.leftArmZ = dampValue(data.leftArmZ, targetLeftArm, 32, dt);
  data.rightArmZ = dampValue(data.rightArmZ, targetRightArm, 32, dt);
  data.leftArmX = dampValue(data.leftArmX, targetLeftArmX, 20, dt);
  data.rightArmX = dampValue(data.rightArmX, targetRightArmX, 20, dt);
  data.leftArmY = dampValue(data.leftArmY, targetLeftArmY, 22, dt);
  data.rightArmY = dampValue(data.rightArmY, targetRightArmY, 22, dt);
  data.leftElbowZ = dampValue(data.leftElbowZ, targetLeftElbow, 28, dt);
  data.rightElbowZ = dampValue(data.rightElbowZ, targetRightElbow, 28, dt);
  data.pelvisYaw = dampValue(data.pelvisYaw, targetPelvisYaw, 15, dt);
  data.pelvisRoll = dampValue(data.pelvisRoll, targetPelvisRoll, 15, dt);
  data.pelvisDropY = dampValue(data.pelvisDropY, targetPelvisDropY, 16, dt);
  data.shoulderYaw = dampValue(data.shoulderYaw, targetShoulderYaw, 15, dt);
  data.shoulderPitch = dampValue(data.shoulderPitch, targetShoulderPitch, 18, dt);
  data.torsoPitch = dampValue(data.torsoPitch, targetTorsoPitch, 14, dt);
  data.torsoYaw = dampValue(data.torsoYaw, targetTorsoYaw, 14, dt);
  data.torsoRoll = dampValue(data.torsoRoll, targetTorsoRoll, 12, dt);
  data.headYaw = dampValue(data.headYaw, targetHeadYaw, 11, dt);
  data.headPitch = dampValue(data.headPitch, targetHeadPitch, 11, dt);
  data.headBobY = Math.sin(cycle * 2) * 0.15 * data.blendMove * motionScale;
  data.chestBreathScale = chestBreathScale;
  data.weaponRecoilKick = weaponRecoilKick;
  data.weaponKickBack = dampValue(data.weaponKickBack, WEAPON_KIN_SCRATCH.weaponKickBack, 28, dt);
  data.weaponPitchKick = dampValue(data.weaponPitchKick, WEAPON_KIN_SCRATCH.weaponPitchKick, 24, dt);
  data.slideBlowback = dampValue(data.slideBlowback, WEAPON_KIN_SCRATCH.slideBlowback, 42, dt);
  data.pumpOffset = dampValue(data.pumpOffset, WEAPON_KIN_SCRATCH.pumpOffset, 28, dt);
  data.muzzleFlashScale = WEAPON_KIN_SCRATCH.muzzleFlashScale;
  data.meleeTrailOpacity = WEAPON_KIN_SCRATCH.meleeTrailOpacity;
  data.bodyBobY = strideBob + idleBreathe;
  data.bodyElevY = dampValue(data.bodyElevY, targetBodyElev, 16, dt);
  data.bodyPitch = input.isDodging ? targetBodyPitch : dampValue(data.bodyPitch, targetBodyPitch, 14, dt);
  data.bodyRoll = dampValue(data.bodyRoll, targetBodyRoll, 12, dt);

  return data;
}

/**
 * Pooled character animation controller managing Kai & all NPC CharacterRigs with zero GC.
 * Supports both skinned GLB AnimationMixers and upgraded procedural anatomical rigs.
 */
export class CharacterAnimController {
  private readonly states = new Map<number, CharacterAnimStateData>();
  private readonly activeActions = new Map<number, THREE.AnimationAction>();

  public applyToRig(rig: CharacterRig, input: CharacterAnimInput): CharacterAnimStateData {
    let data = this.states.get(input.entityId);
    if (!data) {
      data = createCharacterAnimData();
      this.states.set(input.entityId, data);
    }

    stepCharacterAnimation(data, input);

    // 1. Skinned GLB AnimationMixer path (smooth crossfade & velocity-matched timeScale)
    if (rig.isGlbReplaced && rig.glbMixer && rig.glbClips && rig.glbClips.length > 0) {
      const targetClip = findMatchingGlbClip(rig.glbClips, data.state);
      if (targetClip) {
        const nextAction = rig.glbMixer.clipAction(targetClip);
        const prevAction = this.activeActions.get(input.entityId);
        if (prevAction !== nextAction) {
          const fadeSec =
            data.state === 'aim_shoot' || data.state === 'melee_swing' || data.state === 'hit_stagger'
              ? 0.12
              : 0.2;
          nextAction.reset().setEffectiveWeight(1).play();
          if (prevAction) {
            prevAction.crossFadeTo(nextAction, fadeSec, false);
          }
          this.activeActions.set(input.entityId, nextAction);
          data.activeGlbClipName = targetClip.name;
        }
        nextAction.timeScale = computeGlbClipTimeScale(data.state, input.speed);
      }
      rig.glbMixer.update(clamp(input.dt, 0.004, 0.05));
      rig.bodyGroup.position.y = data.bodyElevY + data.pelvisDropY * 0.5;
      rig.bodyGroup.rotation.z = data.bodyPitch;
      rig.bodyGroup.rotation.x = data.bodyRoll;
      return data;
    }

    // 1b. Auto-rigged SkinnedMesh GLB procedural bone-driver path (drives all 13 humanoid bones cleanly!)
    if (rig.isGlbReplaced && rig.glbBoneSets && rig.glbBoneSets.length > 0) {
      const worldToMeters = 1 / 13.5;
      const crouchBias = data.state === 'crouch_hide' ? 1 : 0;
      // Drops T-pose arms ~82 deg right alongside the ribcage (natural human resting posture, zero zombie spread)
      const aPoseDrop = 1.43;

      for (let i = 0; i < rig.glbBoneSets.length; i++) {
        const b = rig.glbBoneSets[i];
        if (b.hips) {
          b.hips.position.y =
            b.hipsRestY + (data.pelvisDropY + data.bodyBobY * 0.36) * worldToMeters;
          b.hips.rotation.set(0, data.pelvisYaw, -data.pelvisRoll);
        }
        if (b.spine) {
          b.spine.rotation.set(
            -data.torsoPitch * 0.52,
            data.torsoYaw * 0.52,
            -data.torsoRoll * 0.52
          );
        }
        if (b.chest) {
          b.chest.rotation.set(
            -data.torsoPitch * 0.48 - data.shoulderPitch,
            data.shoulderYaw * 0.65,
            -data.torsoRoll * 0.48
          );
          b.chest.scale.set(1, 1, data.chestBreathScale);
        }
        if (b.head) {
          // Slight stabilizing counter-pitch keeps head level while running
          b.head.rotation.set(-data.headPitch + data.torsoPitch * 0.35, data.headYaw, 0);
        }
        if (b.thighL) {
          b.thighL.rotation.set(-data.leftLegZ, 0, data.leftLegX);
        }
        if (b.shinL) {
          b.shinL.rotation.set(Math.max(0.03, -data.leftKneeZ), 0, 0);
        }
        if (b.thighR) {
          b.thighR.rotation.set(-data.rightLegZ, 0, data.rightLegX);
        }
        if (b.shinR) {
          b.shinR.rotation.set(Math.max(0.03, -data.rightKneeZ), 0, 0);
        }
        if (b.armL) {
          // Order 'XYZ': Rz drops T-pose +X arm flush to side, Ry angles inward, Rx swings forward (+Z) / back (-Z)
          const rollL = -aPoseDrop + data.leftArmX * 0.45 + crouchBias * 0.14;
          b.armL.rotation.set(-data.leftArmZ, data.leftArmY * 0.72, rollL);
        }
        if (b.forearmL) {
          b.forearmL.rotation.set(0, -Math.max(0.05, data.leftElbowZ), 0);
        }
        if (b.armR) {
          // Order 'XYZ': Rz drops T-pose -X arm flush to side, Ry angles inward, Rx swings forward (+Z) / back (-Z)
          const rollR = aPoseDrop + data.rightArmX * 0.45 - crouchBias * 0.14;
          b.armR.rotation.set(-data.rightArmZ, data.rightArmY * 0.72, rollR);
        }
        if (b.forearmR) {
          b.forearmR.rotation.set(0, Math.max(0.05, data.rightElbowZ), 0);
        }
      }

      // Keep weapon recoil kickback, moving gun slide/bolt/pump, muzzle flash & melee trail alive on GLB rigs!
      const wScale = rig.weaponGroup.scale.x || 1;
      rig.weaponGroup.position.x = data.weaponKickBack * wScale;
      rig.weaponGroup.rotation.set(Math.PI / 2, Math.PI, data.weaponPitchKick);
      if (rig.weaponSlideMesh) rig.weaponSlideMesh.position.x = 2.22 - data.slideBlowback;
      if (rig.weaponSmgBoltMesh) rig.weaponSmgBoltMesh.position.x = 3.6 - data.slideBlowback;
      if (rig.weaponShotgunPumpMesh) rig.weaponShotgunPumpMesh.position.x = 6.65 - data.pumpOffset;
      if (rig.weaponMuzzleFlash && rig.weaponMuzzleFlashMat) {
        const showFlash = data.muzzleFlashScale > 0.02 && rig.weaponGroup.visible;
        rig.weaponMuzzleFlash.visible = showFlash;
        if (showFlash) {
          const s = data.muzzleFlashScale;
          rig.weaponMuzzleFlash.scale.set(s * 1.15, s, s);
          rig.weaponMuzzleFlash.rotation.x = (input.worldTime * 47 + input.entityId * 1.7) % (Math.PI * 2);
          rig.weaponMuzzleFlashMat.opacity = clamp(0.65 + s * 0.25, 0.4, 0.96);
        }
      }
      if (rig.meleeTrailMesh && rig.meleeTrailMat) {
        rig.meleeTrailMesh.visible = data.meleeTrailOpacity > 0.02;
        if (rig.meleeTrailMesh.visible) {
          rig.meleeTrailMat.opacity = data.meleeTrailOpacity;
        }
      }

      rig.bodyGroup.position.y = data.bodyElevY;
      rig.bodyGroup.rotation.z = data.bodyPitch;
      rig.bodyGroup.rotation.x = data.bodyRoll;
      return data;
    }

    // 2. Procedural 7.5-heads athletic anatomical rig path
    rig.pelvisGroup.position.y = 11.4 + data.pelvisDropY + data.bodyBobY * 0.35;
    rig.pelvisGroup.rotation.y = data.pelvisYaw;
    rig.pelvisGroup.rotation.x = data.pelvisRoll;
    rig.leftLeg.rotation.z = data.leftLegZ;
    rig.rightLeg.rotation.z = data.rightLegZ;
    rig.leftLeg.rotation.x = data.leftLegX;
    rig.rightLeg.rotation.x = data.rightLegX;
    rig.leftKnee.rotation.z = data.leftKneeZ;
    rig.rightKnee.rotation.z = data.rightKneeZ;

    rig.torsoGroup.position.y = 11.4 + data.pelvisDropY + data.bodyBobY;
    rig.torsoGroup.rotation.y = data.torsoYaw;
    rig.torsoGroup.rotation.z = data.torsoPitch;
    rig.torsoGroup.rotation.x = data.torsoRoll;
    rig.torsoGroup.scale.set(data.chestBreathScale, 1, 1);

    rig.shoulderGroup.rotation.y = data.shoulderYaw;
    rig.shoulderGroup.rotation.z = data.shoulderPitch;
    rig.leftArm.rotation.z = data.leftArmZ;
    rig.rightArm.rotation.z = data.rightArmZ;
    rig.leftArm.rotation.x = data.leftArmX;
    rig.rightArm.rotation.x = data.rightArmX;
    rig.leftArm.rotation.y = data.leftArmY;
    rig.rightArm.rotation.y = data.rightArmY;
    rig.leftElbow.rotation.z = data.leftElbowZ;
    rig.rightElbow.rotation.z = data.rightElbowZ;

    // Weapon sits inside articulated rightHandSocket at local (0,0,0) -> apply recoil kickback & muzzle climb
    const isHandParented = rig.weaponGroup.parent === rig.rightHandSocket;
    rig.weaponGroup.position.x = (isHandParented ? 0 : 2.8) - data.weaponKickBack;
    rig.weaponGroup.rotation.z = data.weaponPitchKick;

    // Animate moving gun sub-parts: pistol top slide, SMG bolt, and shotgun wooden pump forend
    if (rig.weaponSlideMesh) {
      rig.weaponSlideMesh.position.x = 2.22 - data.slideBlowback;
    }
    if (rig.weaponSmgBoltMesh) {
      rig.weaponSmgBoltMesh.position.x = 3.6 - data.slideBlowback;
    }
    if (rig.weaponShotgunPumpMesh) {
      rig.weaponShotgunPumpMesh.position.x = 6.65 - data.pumpOffset;
    }

    // Dynamic 3D star-cone muzzle flash anchored directly to gun barrel tip
    if (rig.weaponMuzzleFlash && rig.weaponMuzzleFlashMat) {
      const showFlash = data.muzzleFlashScale > 0.02 && rig.weaponGroup.visible;
      rig.weaponMuzzleFlash.visible = showFlash;
      if (showFlash) {
        const s = data.muzzleFlashScale;
        rig.weaponMuzzleFlash.scale.set(s * 1.15, s, s);
        rig.weaponMuzzleFlash.rotation.x = (input.worldTime * 47 + input.entityId * 1.7) % (Math.PI * 2);
        rig.weaponMuzzleFlashMat.opacity = clamp(0.65 + s * 0.25, 0.4, 0.96);
      }
    }

    // Translucent curved melee swing-arc trail on punches & iron pipe combos
    if (rig.meleeTrailMesh && rig.meleeTrailMat) {
      const showTrail = data.meleeTrailOpacity > 0.02;
      rig.meleeTrailMesh.visible = showTrail;
      if (showTrail) {
        rig.meleeTrailMat.opacity = data.meleeTrailOpacity;
        rig.meleeTrailMesh.scale.setScalar(data.lastWeaponId === 'pipe' ? 1.15 : 0.72);
        rig.meleeTrailMesh.rotation.z = data.comboParity === 0 ? 0.2 : -0.2;
      }
    }

    rig.headGroup.position.y = 1.35 + data.headBobY;
    rig.headGroup.rotation.y = data.headYaw;
    rig.headGroup.rotation.z = data.headPitch;
    rig.bodyGroup.position.y = data.bodyElevY;
    rig.bodyGroup.rotation.z = data.bodyPitch;
    rig.bodyGroup.rotation.x = data.bodyRoll;

    return data;
  }

  public prune(activeIds: Set<number>): void {
    for (const id of this.states.keys()) {
      if (id !== -1 && !activeIds.has(id)) {
        this.states.delete(id);
        this.activeActions.delete(id);
      }
    }
  }

  public clear(): void {
    this.states.clear();
    this.activeActions.clear();
  }
}
