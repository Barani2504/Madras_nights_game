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
  | 'fall';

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
  shoulderYaw: number;
  chestBreathScale: number;
  leftLegZ: number;
  rightLegZ: number;
  leftKneeZ: number;
  rightKneeZ: number;
  leftArmZ: number;
  rightArmZ: number;
  leftElbowZ: number;
  rightElbowZ: number;
  bodyBobY: number;
  bodyElevY: number;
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
    shoulderYaw: 0,
    chestBreathScale: 1,
    leftLegZ: 0,
    rightLegZ: 0,
    leftKneeZ: 0,
    rightKneeZ: 0,
    leftArmZ: 0,
    rightArmZ: 0,
    leftElbowZ: 0,
    rightElbowZ: 0,
    bodyBobY: 0,
    bodyElevY: 0,
    activeGlbClipName: '',
  };
}

export function resolveCharacterAnimState(input: CharacterAnimInput): CharacterAnimState {
  if (input.isFallen) return 'fall';
  if (input.isSeated) return 'drive_sit';
  if (input.isDodging) return 'dodge_roll';
  if (input.meleeSwingTimer > 0) return 'melee_swing';
  if (input.hitFlash > 0.08) return 'hit_stagger';
  if (input.isPanicking) return 'panic_flee';
  if (input.shootAnimTimer > 0) return 'aim_shoot';
  if (input.speed > 175) return 'sprint';
  if (input.speed > 105) return 'run';
  if (input.speed > 12) return 'walk';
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
              : state === 'fall' || state === 'hit_stagger'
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

  const moving = input.speed > 12 && !input.isSeated && !input.isFallen;
  const moveTarget = moving ? Math.min(1, input.speed / 165) : 0;
  const aimTarget = input.shootAnimTimer > 0 ? 1 : 0;
  const panicTarget = input.isPanicking ? 1 : 0;

  data.blendMove = damp(data.blendMove, moveTarget, 12, dt);
  data.blendAim = damp(data.blendAim, aimTarget, 16, dt);
  data.blendPanic = damp(data.blendPanic, panicTarget, 10, dt);

  const cycle = input.walkCycle * 1.48;
  const strideAmp =
    nextState === 'sprint'
      ? 0.84
      : nextState === 'run' || nextState === 'panic_flee'
        ? 0.68
        : 0.44;
  const legSwing = Math.sin(cycle) * strideAmp * data.blendMove;
  const strideBob = Math.abs(Math.cos(cycle)) * (nextState === 'sprint' ? 1.05 : 0.72) * data.blendMove;

  // Secondary knee bend on swing-through phase (prevents stiff mannequin straight-leg walk!)
  const kneeAmp = nextState === 'sprint' ? 0.92 : nextState === 'run' ? 0.74 : 0.46;
  const targetLeftKnee = -Math.max(0, -Math.cos(cycle)) * kneeAmp * data.blendMove;
  const targetRightKnee = -Math.max(0, Math.cos(cycle)) * kneeAmp * data.blendMove;

  // Idle ambient breathing & subtle Madras pedestrian behaviors
  const idleStyle = pickPedestrianIdleStyle(input.entityId);
  const idlePhase = input.worldTime * 2.25 + input.entityId * 1.37;
  const idleBreathe = Math.sin(idlePhase) * 0.2 * (1 - data.blendMove);
  const chestBreathScale = 1.0 + Math.sin(idlePhase) * 0.022 * (1 - data.blendMove * 0.5);

  let targetHeadYaw = Math.sin(input.worldTime * 0.85 + input.entityId * 2.1) * 0.24 * (1 - data.blendMove);
  let targetHeadPitch = 0;
  let idleRightArm = 0;
  let idleLeftArm = 0;

  if (!moving && !input.isPanicking && input.shootAnimTimer <= 0 && !input.isSeated) {
    if (idleStyle === 'chat_nod') {
      targetHeadPitch = Math.sin(input.worldTime * 3.8 + input.entityId) * 0.14;
      idleRightArm = 0.25 + Math.sin(input.worldTime * 3.1 + input.entityId) * 0.18;
    } else if (idleStyle === 'vendor_wave') {
      idleRightArm = 0.72 + Math.sin(input.worldTime * 4.4 + input.entityId) * 0.28;
    } else if (idleStyle === 'bus_wait') {
      targetHeadYaw = Math.sin(input.worldTime * 0.55 + input.entityId) * 0.48;
    } else if (idleStyle === 'look_around') {
      targetHeadYaw = Math.sin(input.worldTime * 1.25 + input.entityId) * 0.56;
    }
  }

  if (input.isCallingPolice) {
    idleRightArm = 1.35;
    targetHeadPitch = -0.1;
  }

  // Locomotion & combat arms + natural elbow flexion
  const walkLeftArm = -legSwing * 0.76 + idleLeftArm * (1 - data.blendMove);
  const walkRightArm = legSwing * 0.76 + idleRightArm * (1 - data.blendMove);

  let targetLeftArm = walkLeftArm;
  let targetRightArm = walkRightArm;
  let targetLeftElbow = 0.14 + Math.max(0, -Math.sin(cycle)) * 0.44 * data.blendMove;
  let targetRightElbow = 0.14 + Math.max(0, Math.sin(cycle)) * 0.44 * data.blendMove;

  if (input.hasUmbrella) {
    targetLeftArm = 0.85;
    targetLeftElbow = 0.65;
  }

  if (data.blendPanic > 0.05) {
    const flail = Math.sin(input.worldTime * 15 + input.entityId) * 0.42;
    targetLeftArm = targetLeftArm * (1 - data.blendPanic) + (1.85 + flail) * data.blendPanic;
    targetRightArm = targetRightArm * (1 - data.blendPanic) + (1.85 - flail) * data.blendPanic;
    targetLeftElbow = 0.55;
    targetRightElbow = 0.55;
  }

  if (input.meleeSwingTimer > 0) {
    targetRightArm = 2.05 * Math.sin((input.meleeSwingTimer / 0.2) * Math.PI);
    targetRightElbow = 0.45;
  } else if (data.blendAim > 0.05) {
    const recoilKick = input.shootAnimTimer > 0.08 ? 0.22 : 0;
    targetRightArm = targetRightArm * (1 - data.blendAim) + (1.52 + recoilKick) * data.blendAim;
    targetRightElbow = 0.18;
  }

  // Natural human pelvis + shoulder counter-rotation during walk/run!
  const targetPelvisYaw = moving ? -Math.sin(cycle) * 0.15 * data.blendMove : 0;
  let targetShoulderYaw = moving ? Math.sin(cycle) * 0.24 * data.blendMove : 0;

  let targetTorsoPitch = moving ? -Math.min(0.22, input.speed / 950) : 0;
  let targetTorsoYaw = moving ? Math.sin(cycle) * 0.14 * data.blendMove : 0;
  let targetBodyElev = 0;

  if (input.isDodging) {
    targetTorsoPitch = -0.74;
    targetBodyElev = 2.4;
  } else if (nextState === 'hit_stagger') {
    targetTorsoPitch = 0.28;
    targetHeadPitch = 0.24;
  } else if (input.meleeSwingTimer > 0) {
    targetTorsoYaw = Math.sin((input.meleeSwingTimer / 0.2) * Math.PI) * 0.52;
    targetShoulderYaw = targetTorsoYaw * 0.6;
  } else if (nextState === 'drive_sit') {
    targetLeftArm = 0.95;
    targetRightArm = 0.95;
    targetLeftElbow = 0.55;
    targetRightElbow = 0.55;
    targetBodyElev = -4.2;
  }

  data.leftLegZ = damp(data.leftLegZ, nextState === 'drive_sit' ? 1.35 : legSwing, 18, dt);
  data.rightLegZ = damp(data.rightLegZ, nextState === 'drive_sit' ? 1.35 : -legSwing, 18, dt);
  data.leftKneeZ = damp(data.leftKneeZ, nextState === 'drive_sit' ? -1.35 : targetLeftKnee, 18, dt);
  data.rightKneeZ = damp(data.rightKneeZ, nextState === 'drive_sit' ? -1.35 : targetRightKnee, 18, dt);
  data.leftArmZ = damp(data.leftArmZ, targetLeftArm, 16, dt);
  data.rightArmZ = damp(data.rightArmZ, targetRightArm, 18, dt);
  data.leftElbowZ = damp(data.leftElbowZ, targetLeftElbow, 16, dt);
  data.rightElbowZ = damp(data.rightElbowZ, targetRightElbow, 16, dt);
  data.pelvisYaw = damp(data.pelvisYaw, targetPelvisYaw, 15, dt);
  data.shoulderYaw = damp(data.shoulderYaw, targetShoulderYaw, 15, dt);
  data.torsoPitch = damp(data.torsoPitch, targetTorsoPitch, 14, dt);
  data.torsoYaw = damp(data.torsoYaw, targetTorsoYaw, 14, dt);
  data.headYaw = damp(data.headYaw, targetHeadYaw, 10, dt);
  data.headPitch = damp(data.headPitch, targetHeadPitch, 10, dt);
  data.headBobY = Math.sin(cycle * 2) * 0.16 * data.blendMove;
  data.chestBreathScale = chestBreathScale;
  data.bodyBobY = strideBob + idleBreathe;
  data.bodyElevY = damp(data.bodyElevY, targetBodyElev, 16, dt);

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
      return data;
    }

    // 2. Procedural 7.5-heads anatomical rig path
    rig.pelvisGroup.rotation.y = data.pelvisYaw;
    rig.leftLeg.rotation.z = data.leftLegZ;
    rig.rightLeg.rotation.z = data.rightLegZ;
    rig.leftKnee.rotation.z = data.leftKneeZ;
    rig.rightKnee.rotation.z = data.rightKneeZ;

    rig.torsoGroup.position.y = 10.6 + data.bodyBobY;
    rig.torsoGroup.rotation.y = data.torsoYaw;
    rig.torsoGroup.rotation.z = data.torsoPitch;
    rig.torsoGroup.scale.set(data.chestBreathScale, 1, 1);

    rig.shoulderGroup.rotation.y = data.shoulderYaw;
    rig.leftArm.rotation.z = data.leftArmZ;
    rig.rightArm.rotation.z = data.rightArmZ;
    rig.leftElbow.rotation.z = data.leftElbowZ;
    rig.rightElbow.rotation.z = data.rightElbowZ;

    rig.headGroup.position.y = 1.45 + data.headBobY;
    rig.headGroup.rotation.y = data.headYaw;
    rig.headGroup.rotation.z = data.headPitch;
    rig.bodyGroup.position.y = data.bodyElevY;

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
