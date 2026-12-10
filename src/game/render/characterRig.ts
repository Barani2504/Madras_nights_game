import type { CharacterRig } from './threeModels';

/**
 * Blend-Tree Humanoid Character Animation Controller (Phase 4.1)
 *
 * Smoothly blends between:
 *  - idle (breathing + subtle head glance / vendor wave / chatter)
 *  - walk (relaxed Madras stride + natural arm counter-swing)
 *  - run / sprint (athletic forward lean, higher knee lift, crisp torso twist)
 *  - dodge_roll (tucked evasive roll impulse)
 *  - aim_shoot (combat stance with recoil kick & raised weapon arm)
 *  - melee_swing (upper-body strike twist)
 *  - panic_flee (raised flailing arms & urgent lean)
 *  - hit_stagger (brief knockback torso recoil)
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
  | 'hit_stagger';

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
}

export interface CharacterAnimStateData {
  state: CharacterAnimState;
  blendMove: number;
  blendAim: number;
  blendPanic: number;
  recoil: number;
  headYaw: number;
  headPitch: number;
  torsoPitch: number;
  torsoYaw: number;
  leftLegZ: number;
  rightLegZ: number;
  leftArmZ: number;
  rightArmZ: number;
  bodyBobY: number;
  bodyElevY: number;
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
    torsoPitch: 0,
    torsoYaw: 0,
    leftLegZ: 0,
    rightLegZ: 0,
    leftArmZ: 0,
    rightArmZ: 0,
    bodyBobY: 0,
    bodyElevY: 0,
  };
}

export function resolveCharacterAnimState(input: CharacterAnimInput): CharacterAnimState {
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

  const moving = input.speed > 12;
  const moveTarget = moving ? Math.min(1, input.speed / 165) : 0;
  const aimTarget = input.shootAnimTimer > 0 ? 1 : 0;
  const panicTarget = input.isPanicking ? 1 : 0;

  data.blendMove = damp(data.blendMove, moveTarget, 12, dt);
  data.blendAim = damp(data.blendAim, aimTarget, 16, dt);
  data.blendPanic = damp(data.blendPanic, panicTarget, 10, dt);

  const cycle = input.walkCycle * 1.48;
  const strideAmp =
    nextState === 'sprint'
      ? 0.86
      : nextState === 'run' || nextState === 'panic_flee'
        ? 0.72
        : 0.46;
  const legSwing = Math.sin(cycle) * strideAmp * data.blendMove;
  const strideBob = Math.abs(Math.cos(cycle)) * (nextState === 'sprint' ? 1.15 : 0.82) * data.blendMove;

  // Idle ambient behaviour per NPC
  const idleStyle = pickPedestrianIdleStyle(input.entityId);
  const idlePhase = input.worldTime * 2.3 + input.entityId * 1.37;
  const idleBreathe = Math.sin(idlePhase) * 0.22 * (1 - data.blendMove);

  let targetHeadYaw = Math.sin(input.worldTime * 0.85 + input.entityId * 2.1) * 0.24 * (1 - data.blendMove);
  let targetHeadPitch = 0;
  let idleRightArm = 0;
  let idleLeftArm = 0;

  if (!moving && !input.isPanicking && input.shootAnimTimer <= 0) {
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
    idleRightArm = 1.35; // holding phone to ear
    targetHeadPitch = -0.1;
  }

  // Locomotion & combat arms
  const walkLeftArm = -legSwing * 0.78 + idleLeftArm * (1 - data.blendMove);
  const walkRightArm = legSwing * 0.78 + idleRightArm * (1 - data.blendMove);

  let targetLeftArm = walkLeftArm;
  let targetRightArm = walkRightArm;

  if (input.hasUmbrella) {
    targetLeftArm = 0.85; // holding monsoon umbrella upright
  }

  if (data.blendPanic > 0.05) {
    const flail = Math.sin(input.worldTime * 15 + input.entityId) * 0.42;
    targetLeftArm = targetLeftArm * (1 - data.blendPanic) + (1.85 + flail) * data.blendPanic;
    targetRightArm = targetRightArm * (1 - data.blendPanic) + (1.85 - flail) * data.blendPanic;
  }

  if (input.meleeSwingTimer > 0) {
    targetRightArm = 2.05 * Math.sin((input.meleeSwingTimer / 0.2) * Math.PI);
  } else if (data.blendAim > 0.05) {
    const recoilKick = input.shootAnimTimer > 0.08 ? 0.22 : 0;
    targetRightArm = targetRightArm * (1 - data.blendAim) + (1.52 + recoilKick) * data.blendAim;
  }

  // Forward lean, dodge tuck, hit stagger
  let targetTorsoPitch = moving ? -Math.min(0.22, input.speed / 950) : 0;
  let targetTorsoYaw = moving ? Math.sin(cycle) * 0.16 * data.blendMove : 0;
  let targetBodyElev = 0;

  if (input.isDodging) {
    targetTorsoPitch = -0.74;
    targetBodyElev = 2.4;
  } else if (nextState === 'hit_stagger') {
    targetTorsoPitch = 0.28;
    targetHeadPitch = 0.24;
  } else if (input.meleeSwingTimer > 0) {
    targetTorsoYaw = Math.sin((input.meleeSwingTimer / 0.2) * Math.PI) * 0.52;
  }

  data.leftLegZ = damp(data.leftLegZ, legSwing, 18, dt);
  data.rightLegZ = damp(data.rightLegZ, -legSwing, 18, dt);
  data.leftArmZ = damp(data.leftArmZ, targetLeftArm, 16, dt);
  data.rightArmZ = damp(data.rightArmZ, targetRightArm, 18, dt);
  data.torsoPitch = damp(data.torsoPitch, targetTorsoPitch, 14, dt);
  data.torsoYaw = damp(data.torsoYaw, targetTorsoYaw, 14, dt);
  data.headYaw = damp(data.headYaw, targetHeadYaw, 10, dt);
  data.headPitch = damp(data.headPitch, targetHeadPitch, 10, dt);
  data.bodyBobY = strideBob + idleBreathe;
  data.bodyElevY = damp(data.bodyElevY, targetBodyElev, 16, dt);

  return data;
}

/**
 * Pooled character animation controller managing Kai & all NPC CharacterRigs with zero GC.
 */
export class CharacterAnimController {
  private readonly states = new Map<number, CharacterAnimStateData>();

  public applyToRig(rig: CharacterRig, input: CharacterAnimInput): CharacterAnimStateData {
    let data = this.states.get(input.entityId);
    if (!data) {
      data = createCharacterAnimData();
      this.states.set(input.entityId, data);
    }

    stepCharacterAnimation(data, input);

    rig.leftLeg.rotation.z = data.leftLegZ;
    rig.rightLeg.rotation.z = data.rightLegZ;
    rig.leftArm.rotation.z = data.leftArmZ;
    rig.rightArm.rotation.z = data.rightArmZ;
    rig.torsoGroup.position.y = 10.2 + data.bodyBobY;
    rig.torsoGroup.rotation.y = data.torsoYaw;
    rig.torsoGroup.rotation.z = data.torsoPitch;
    rig.headGroup.rotation.y = data.headYaw;
    rig.headGroup.rotation.z = data.headPitch;
    rig.bodyGroup.position.y = data.bodyElevY;

    return data;
  }

  public prune(activeIds: Set<number>): void {
    for (const id of this.states.keys()) {
      if (id !== -1 && !activeIds.has(id)) {
        this.states.delete(id);
      }
    }
  }

  public clear(): void {
    this.states.clear();
  }
}
