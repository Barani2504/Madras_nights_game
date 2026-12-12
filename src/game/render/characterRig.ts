import * as THREE from 'three';
import type { CharacterRig } from './threeModels';

/**
 * Blend-Tree Humanoid Character Animation Controller (Phase 11 Realistic Upgrade)
 *
 * Smoothly drives BOTH:
 * 1. Skinned GLB AnimationMixers (idle / walk / run / drive_sit / aim / punch / fall)
 *    with velocity-matched `timeScale` to eliminate foot sliding.
 * 2. Upgraded procedural 7.5-heads anatomical rigs with pelvis + shoulder counter-rotation,
 *    natural knee & elbow bend, arm counter-swing, head bob, and subtle idle chest breathing.
 *
 * Zero per-frame allocations (reuses pooled AnimPoseState per character ID).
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
  | 'tea_sip';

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
}

export interface CharacterAnimStateData {
  state: CharacterAnimState;
  blendMove: number;
  blendAim: number;
  blendPanic: number;
  recoil: number;
  headYaw: number;
  headPitch: number;
  headBobY: number;
  torsoPitch: number;
  torsoYaw: number;
  pelvisYaw: number;
  pelvisRoll: number;
  shoulderYaw: number;
  chestBreathScale: number;
  leftLegZ: number;
  rightLegZ: number;
  leftKneeZ: number;
  rightKneeZ: number;
  leftArmZ: number;
  rightArmZ: number;
  leftArmX: number;
  rightArmX: number;
  leftElbowZ: number;
  rightElbowZ: number;
  bodyBobY: number;
  bodyElevY: number;
  bodyPitch: number;
  bodyRoll: number;
  dodgeSpinPhase: number;
  activeGlbClipName: string;
}

export function createCharacterAnimData(): CharacterAnimStateData {
  return {
    state: 'idle',
    blendMove: 0,
    blendAim: 0,
    blendPanic: 0,
    recoil: 0,
    headYaw: 0,
    headPitch: 0,
    headBobY: 0,
    torsoPitch: 0,
    torsoYaw: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    shoulderYaw: 0,
    chestBreathScale: 1,
    leftLegZ: 0,
    rightLegZ: 0,
    leftKneeZ: 0,
    rightKneeZ: 0,
    leftArmZ: 0,
    rightArmZ: 0,
    leftArmX: 0,
    rightArmX: 0,
    leftElbowZ: 0,
    rightElbowZ: 0,
    bodyBobY: 0,
    bodyElevY: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    dodgeSpinPhase: 0,
    activeGlbClipName: '',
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
    return Math.max(0.55, Math.min(1.65, speed / 78));
  }
  if (state === 'run' || state === 'sprint' || state === 'panic_flee') {
    return Math.max(0.75, Math.min(1.85, speed / 155));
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

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Pure kinematic blend-tree evaluation (mutates `data` in-place, zero GC).
 */
export function stepCharacterAnimation(
  data: CharacterAnimStateData,
  input: CharacterAnimInput
): CharacterAnimStateData {
  const dt = Math.min(0.05, Math.max(0.004, input.dt));
  const nextState = resolveCharacterAnimState(input);
  data.state = nextState;

  const moving =
    input.speed > 12 &&
    !input.isSeated &&
    !input.isFallen &&
    nextState !== 'sleep_pavement';
  const moveTarget = moving ? Math.min(1, input.speed / 165) : 0;
  const aimTarget = input.shootAnimTimer > 0 ? 1 : 0;
  const panicTarget = input.isPanicking ? 1 : 0;

  data.blendMove = damp(data.blendMove, moveTarget, 12, dt);
  data.blendAim = damp(data.blendAim, aimTarget, 16, dt);
  data.blendPanic = damp(data.blendPanic, panicTarget, 10, dt);

  const cycle = input.walkCycle * 1.48;
  const strideAmp =
    nextState === 'sprint'
      ? 0.88
      : nextState === 'run' || nextState === 'panic_flee'
        ? 0.72
        : 0.48;
  const legSwing = Math.sin(cycle) * strideAmp * data.blendMove;
  const strideBob = Math.abs(Math.cos(cycle)) * (nextState === 'sprint' ? 1.12 : 0.78) * data.blendMove;

  // Secondary knee bend on swing-through phase (prevents stiff straight-leg mannequin walk!)
  const kneeAmp = nextState === 'sprint' ? 0.96 : nextState === 'run' ? 0.78 : 0.50;
  const targetLeftKnee = -Math.max(0, -Math.cos(cycle)) * kneeAmp * data.blendMove;
  const targetRightKnee = -Math.max(0, Math.cos(cycle)) * kneeAmp * data.blendMove;

  // Idle ambient breathing & subtle Madras pedestrian behaviors
  const idleStyle = pickPedestrianIdleStyle(input.entityId);
  const idlePhase = input.worldTime * 2.25 + input.entityId * 1.37;
  const idleBreathe = Math.sin(idlePhase) * 0.18 * (1 - data.blendMove);
  const chestBreathScale = 1.0 + Math.sin(idlePhase) * 0.024 * (1 - data.blendMove * 0.5);

  let targetHeadYaw = Math.sin(input.worldTime * 0.85 + input.entityId * 2.1) * 0.24 * (1 - data.blendMove);
  let targetHeadPitch = 0;
  let idleRightArm = 0;
  let idleLeftArm = 0;
  let targetLeftArmX = 0.06; // subtle natural outward hang
  let targetRightArmX = -0.06;

  if (!moving && !input.isPanicking && input.shootAnimTimer <= 0 && !input.isSeated) {
    if (input.socialActivity === 'tea_sip') {
      // Sipping hot Madras filter coffee / cutting chai at tea stall
      const sipWave = Math.max(0, Math.sin(input.worldTime * 1.6 + input.entityId));
      idleRightArm = 0.45 + sipWave * 0.72;
      targetHeadPitch = -sipWave * 0.16;
    } else if (input.socialActivity === 'queue') {
      // Subtle impatient weight shift & looking down the road for the MTC bus
      targetHeadYaw = Math.sin(input.worldTime * 0.7 + input.entityId) * 0.52;
      idleLeftArm = 0.18;
    } else if (input.socialActivity === 'chat' || idleStyle === 'chat_nod') {
      targetHeadPitch = Math.sin(input.worldTime * 3.8 + input.entityId) * 0.14;
      idleRightArm = 0.28 + Math.sin(input.worldTime * 3.1 + input.entityId) * 0.22;
      idleLeftArm = 0.16 + Math.cos(input.worldTime * 2.6 + input.entityId) * 0.14;
    } else if (input.socialActivity === 'vendor' || idleStyle === 'vendor_wave') {
      idleRightArm = 0.78 + Math.sin(input.worldTime * 4.4 + input.entityId) * 0.3;
    } else if (idleStyle === 'bus_wait') {
      targetHeadYaw = Math.sin(input.worldTime * 0.55 + input.entityId) * 0.48;
    } else if (idleStyle === 'look_around') {
      targetHeadYaw = Math.sin(input.worldTime * 1.25 + input.entityId) * 0.56;
    }
  }

  if (input.isCallingPolice) {
    idleRightArm = 1.42;
    targetRightArmX = 0.22;
    targetHeadPitch = -0.12;
  }

  // Locomotion & combat arms + natural elbow flexion
  const walkLeftArm = -legSwing * 0.78 + idleLeftArm * (1 - data.blendMove);
  const walkRightArm = legSwing * 0.78 + idleRightArm * (1 - data.blendMove);

  let targetLeftArm = walkLeftArm;
  let targetRightArm = walkRightArm;
  let targetLeftElbow = 0.16 + Math.max(0, -Math.sin(cycle)) * 0.48 * data.blendMove;
  let targetRightElbow = 0.16 + Math.max(0, Math.sin(cycle)) * 0.48 * data.blendMove;

  if (input.hasUmbrella) {
    targetLeftArm = 0.85;
    targetLeftElbow = 0.65;
  }

  if (data.blendPanic > 0.05) {
    const flail = Math.sin(input.worldTime * 15 + input.entityId) * 0.44;
    targetLeftArm = targetLeftArm * (1 - data.blendPanic) + (1.92 + flail) * data.blendPanic;
    targetRightArm = targetRightArm * (1 - data.blendPanic) + (1.92 - flail) * data.blendPanic;
    targetLeftElbow = 0.58;
    targetRightElbow = 0.58;
  }

  if (input.meleeSwingTimer > 0) {
    targetRightArm = 2.15 * Math.sin((input.meleeSwingTimer / 0.2) * Math.PI);
    targetRightElbow = 0.48;
    targetRightArmX = 0.28;
  } else if (data.blendAim > 0.05) {
    const recoilKick = input.shootAnimTimer > 0.08 ? 0.24 : 0;
    targetRightArm = targetRightArm * (1 - data.blendAim) + (1.52 + recoilKick) * data.blendAim;
    targetRightElbow = 0.18;
    if (input.twoHandedWeapon) {
      // Authentic two-handed rifle / pump-shotgun / SMG support grip
      targetLeftArm = targetLeftArm * (1 - data.blendAim) + (1.36 + recoilKick * 0.7) * data.blendAim;
      targetLeftElbow = 0.55;
      targetLeftArmX = -0.34 * data.blendAim;
    }
  } else if (input.twoHandedWeapon && !input.isSeated && !input.isFallen && !input.isDodging) {
    // Low-ready tactical carry for shotgun/SMG when not actively firing
    targetRightArm = targetRightArm * 0.35 + 0.62;
    targetRightElbow = 0.65;
    targetLeftArm = targetLeftArm * 0.35 + 0.52;
    targetLeftElbow = 0.72;
    targetLeftArmX = -0.24;
  }

  // Natural human pelvis + shoulder counter-rotation + lateral hip sway during walk/run
  const targetPelvisYaw = moving ? -Math.sin(cycle) * 0.16 * data.blendMove : 0;
  const targetPelvisRoll = moving ? Math.cos(cycle) * 0.055 * data.blendMove : 0;
  let targetShoulderYaw = moving ? Math.sin(cycle) * 0.26 * data.blendMove : 0;

  let targetTorsoPitch = moving ? -Math.min(0.24, input.speed / 920) : 0;
  let targetTorsoYaw = moving ? Math.sin(cycle) * 0.14 * data.blendMove : 0;
  let targetBodyElev = input.airHeight ? Math.min(28, input.airHeight) : 0;
  let targetBodyPitch = 0;
  let targetBodyRoll = 0;
  let targetLeftLeg = legSwing;
  let targetRightLeg = -legSwing;
  let finalLeftKnee = targetLeftKnee;
  let finalRightKnee = targetRightKnee;

  if (input.isDodging) {
    // Smooth 360-degree tucked tactical combat roll
    data.dodgeSpinPhase += dt * 15.5;
    targetBodyPitch = -Math.min(Math.PI * 2, data.dodgeSpinPhase);
    targetTorsoPitch = -0.55;
    targetBodyElev = 2.8 + Math.sin(Math.min(Math.PI, data.dodgeSpinPhase * 0.5)) * 2.4;
    targetLeftLeg = 1.1;
    targetRightLeg = 0.9;
    finalLeftKnee = -1.35;
    finalRightKnee = -1.25;
  } else {
    data.dodgeSpinPhase = 0;
    if (nextState === 'fall') {
      // Ragdoll-lite death slump onto pavement
      targetBodyPitch = -Math.PI * 0.48;
      targetBodyRoll = (input.entityId % 2 === 0 ? 1 : -1) * 0.26;
      targetBodyElev = -9.6;
      targetLeftArm = 0.45;
      targetRightArm = -0.35;
      targetLeftLeg = 0.22;
      targetRightLeg = -0.18;
      finalLeftKnee = -0.45;
      finalRightKnee = -0.32;
    } else if (nextState === 'sleep_pavement') {
      // Pavement night sleeper curled on side
      targetBodyPitch = Math.PI * 0.48;
      targetBodyRoll = 0.85;
      targetBodyElev = -9.8;
      targetLeftLeg = 0.85;
      targetRightLeg = 0.72;
      finalLeftKnee = -1.1;
      finalRightKnee = -0.95;
      targetLeftArm = 0.6;
      targetRightArm = 0.45;
    } else if (nextState === 'vault_jump') {
      targetTorsoPitch = -0.25;
      targetLeftLeg = 0.85;
      targetRightLeg = -0.45;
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
      targetLeftLeg = 1.35;
      targetRightLeg = 1.35;
      finalLeftKnee = -1.35;
      finalRightKnee = -1.35;
    }
  }

  data.leftLegZ = damp(data.leftLegZ, targetLeftLeg, 18, dt);
  data.rightLegZ = damp(data.rightLegZ, targetRightLeg, 18, dt);
  data.leftKneeZ = damp(data.leftKneeZ, finalLeftKnee, 18, dt);
  data.rightKneeZ = damp(data.rightKneeZ, finalRightKnee, 18, dt);
  data.leftArmZ = damp(data.leftArmZ, targetLeftArm, 16, dt);
  data.rightArmZ = damp(data.rightArmZ, targetRightArm, 18, dt);
  data.leftArmX = damp(data.leftArmX, targetLeftArmX, 14, dt);
  data.rightArmX = damp(data.rightArmX, targetRightArmX, 14, dt);
  data.leftElbowZ = damp(data.leftElbowZ, targetLeftElbow, 16, dt);
  data.rightElbowZ = damp(data.rightElbowZ, targetRightElbow, 16, dt);
  data.pelvisYaw = damp(data.pelvisYaw, targetPelvisYaw, 15, dt);
  data.pelvisRoll = damp(data.pelvisRoll, targetPelvisRoll, 15, dt);
  data.shoulderYaw = damp(data.shoulderYaw, targetShoulderYaw, 15, dt);
  data.torsoPitch = damp(data.torsoPitch, targetTorsoPitch, 14, dt);
  data.torsoYaw = damp(data.torsoYaw, targetTorsoYaw, 14, dt);
  data.headYaw = damp(data.headYaw, targetHeadYaw, 10, dt);
  data.headPitch = damp(data.headPitch, targetHeadPitch, 10, dt);
  data.headBobY = Math.sin(cycle * 2) * 0.16 * data.blendMove;
  data.chestBreathScale = chestBreathScale;
  data.bodyBobY = strideBob + idleBreathe;
  data.bodyElevY = damp(data.bodyElevY, targetBodyElev, 16, dt);
  data.bodyPitch = input.isDodging ? targetBodyPitch : damp(data.bodyPitch, targetBodyPitch, 14, dt);
  data.bodyRoll = damp(data.bodyRoll, targetBodyRoll, 12, dt);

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

    // 1. Skinned GLB AnimationMixer path (velocity-matched to avoid foot sliding)
    if (rig.isGlbReplaced && rig.glbMixer && rig.glbClips && rig.glbClips.length > 0) {
      const targetClip = findMatchingGlbClip(rig.glbClips, data.state);
      if (targetClip) {
        const nextAction = rig.glbMixer.clipAction(targetClip);
        const prevAction = this.activeActions.get(input.entityId);
        if (prevAction !== nextAction) {
          nextAction.reset().setEffectiveWeight(1).play();
          if (prevAction) {
            prevAction.crossFadeTo(nextAction, 0.18, false);
          }
          this.activeActions.set(input.entityId, nextAction);
          data.activeGlbClipName = targetClip.name;
        }
        nextAction.timeScale = computeGlbClipTimeScale(data.state, input.speed);
      }
      rig.glbMixer.update(Math.min(0.05, Math.max(0.004, input.dt)));
      rig.bodyGroup.position.y = data.bodyElevY;
      rig.bodyGroup.rotation.z = data.bodyPitch;
      rig.bodyGroup.rotation.x = data.bodyRoll;
      return data;
    }

    // 2. Procedural 7.5-heads athletic anatomical rig path
    rig.pelvisGroup.rotation.y = data.pelvisYaw;
    rig.pelvisGroup.rotation.x = data.pelvisRoll;
    rig.leftLeg.rotation.z = data.leftLegZ;
    rig.rightLeg.rotation.z = data.rightLegZ;
    rig.leftKnee.rotation.z = data.leftKneeZ;
    rig.rightKnee.rotation.z = data.rightKneeZ;

    rig.torsoGroup.position.y = 11.4 + data.bodyBobY;
    rig.torsoGroup.rotation.y = data.torsoYaw;
    rig.torsoGroup.rotation.z = data.torsoPitch;
    rig.torsoGroup.scale.set(data.chestBreathScale, 1, 1);

    rig.shoulderGroup.rotation.y = data.shoulderYaw;
    rig.leftArm.rotation.z = data.leftArmZ;
    rig.rightArm.rotation.z = data.rightArmZ;
    rig.leftArm.rotation.x = data.leftArmX;
    rig.rightArm.rotation.x = data.rightArmX;
    rig.leftElbow.rotation.z = data.leftElbowZ;
    rig.rightElbow.rotation.z = data.rightElbowZ;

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
