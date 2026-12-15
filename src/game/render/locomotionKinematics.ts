/**
 * Stage 3: Pure Locomotion Kinematics, Layered Gait State Machine & Two-Bone Leg IK
 *
 * Zero per-frame allocations (all solvers mutate caller-supplied output structs),
 * 100% deterministic (zero Math.random), and physically tuned to Marina Nights'
 * 7.5-heads anatomical rig (pelvis y=11.4 wu, hip y=11.05 wu, L1=5.35 wu, L2=5.24 wu;
 * 13.5 wu = 1.0 m).
 */

export type LocomotionGait =
  | 'idle'
  | 'start'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'stop'
  | 'turn_in_place';

export interface LocalVelocity {
  forward: number;
  strafe: number;
  speed: number;
  /** True when lateral velocity dominates (e.g. strafing while aiming). */
  isStrafing: boolean;
  /** -1 = moving backward, +1 = moving forward */
  forwardSign: number;
}

export interface LocomotionKinematicsState {
  gait: LocomotionGait;
  gaitTime: number;
  smoothedSpeed: number;
  smoothedForward: number;
  smoothedStrafe: number;
  forwardAccel: number;
  turnRate: number;
  stridePhase: number;
  prevFacingAngle: number;
  hasPrevFacing: boolean;
  prevSpeed: number;
  turnInPlaceTimer: number;
  turnInPlaceDir: number;
  startImpulse: number;
  stopImpulse: number;
  leftContact: number;
  rightContact: number;
  /** 1 = left foot struck ground this step, 2 = right foot struck ground, 0 = none */
  footstepEvent: 0 | 1 | 2;
  /** Tracks which half-cycle last triggered a contact event */
  lastFootParity: number;
}

export interface TwoBoneIkResult {
  hipAngleZ: number;
  kneeAngleZ: number;
  reachableDist: number;
  extensionRatio: number;
}

export interface FootPlantingResult {
  pelvisDropY: number;
  leftLegZ: number;
  rightLegZ: number;
  leftLegX: number;
  rightLegX: number;
  leftKneeZ: number;
  rightKneeZ: number;
  leftFootHeight: number;
  rightFootHeight: number;
}

export interface TurnAndAccelLeanResult {
  accelPitch: number;
  bankRoll: number;
  strafeRoll: number;
}

export interface HeadLookAtResult {
  headYaw: number;
  headPitch: number;
  shoulderFollowYaw: number;
  eyeYawBias: number;
}

export interface OnFootMovementInput {
  curVx: number;
  curVy: number;
  curAngle: number;
  inputX: number;
  inputY: number;
  sprinting: boolean;
  aiming: boolean;
  aimAngle: number;
  dt: number;
}

export interface OnFootMovementOutput {
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  walkCycleDelta: number;
}

/** Rig bone lengths matching threeModels.ts (unscaled bodyGroup space, wu). */
export const RIG_HIP_REST_Y = 11.05;
export const RIG_THIGH_LEN = 5.35;
export const RIG_SHIN_SOLE_LEN = 5.24;
export const RIG_LEG_MAX_REACH = RIG_THIGH_LEN + RIG_SHIN_SOLE_LEN; // 10.59 wu
export const RIG_HIP_HALF_WIDTH = 1.18;

/** Speed thresholds (wu/s @ 13.5 wu/m). */
export const GAIT_WALK_ENTER = 12;
export const GAIT_JOG_ENTER = 92;
export const GAIT_SPRINT_ENTER = 172;

export function createLocomotionKinematicsState(): LocomotionKinematicsState {
  return {
    gait: 'idle',
    gaitTime: 0,
    smoothedSpeed: 0,
    smoothedForward: 0,
    smoothedStrafe: 0,
    forwardAccel: 0,
    turnRate: 0,
    stridePhase: 0,
    prevFacingAngle: 0,
    hasPrevFacing: false,
    prevSpeed: 0,
    turnInPlaceTimer: 0,
    turnInPlaceDir: 0,
    startImpulse: 0,
    stopImpulse: 0,
    leftContact: 1,
    rightContact: 1,
    footstepEvent: 0,
    lastFootParity: 0,
  };
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampAngleRad(current: number, target: number, lambda: number, dt: number): number {
  const diff = wrapAngleRad(target - current);
  return wrapAngleRad(current + diff * (1 - Math.exp(-lambda * dt)));
}

/**
 * Projects world velocity (vx, vy) onto character facing angle.
 * Local +X = forward, local +Z = right (in sim 2D: right vector is (-sin a, cos a)).
 */
export function decomposeLocalVelocity(
  vx: number,
  vy: number,
  facingAngle: number,
  out: LocalVelocity
): LocalVelocity {
  const cosA = Math.cos(facingAngle);
  const sinA = Math.sin(facingAngle);
  const forward = vx * cosA + vy * sinA;
  const strafe = -vx * sinA + vy * cosA;
  const speed = Math.hypot(vx, vy);
  out.forward = forward;
  out.strafe = strafe;
  out.speed = speed;
  out.isStrafing = speed > 10 && Math.abs(strafe) > Math.abs(forward) * 0.58;
  out.forwardSign = forward < -8 ? -1 : 1;
  return out;
}

/**
 * Returns the physical half-cycle step length (wu per single footstep, i.e., pi radians)
 * matched to locomotion speed so feet plant cleanly on the ground with zero foot-sliding.
 */
export function computeNaturalStrideLength(speed: number): number {
  const s = Math.max(0, speed);
  if (s <= 80) {
    // Walk: 0.72m -> 1.08m step length (9.7 .. 14.6 wu)
    const t = s / 80;
    return 9.7 + t * 4.9;
  }
  if (s <= 170) {
    // Jog: 1.08m -> 1.52m step length (14.6 .. 20.5 wu)
    const t = (s - 80) / 90;
    return 14.6 + t * 5.9;
  }
  // Sprint: 1.52m -> 2.02m step length (20.5 .. 27.3 wu)
  const t = Math.min(1, (s - 170) / 95);
  return 20.5 + t * 6.8;
}

/**
 * Advances the layered locomotion state machine (idle -> start -> walk -> jog -> sprint -> stop
 * + turn_in_place) and integrates stride-length-matched gait phase.
 */
export function advanceLocomotionKinematics(
  kin: LocomotionKinematicsState,
  vx: number,
  vy: number,
  facingAngle: number,
  dt: number,
  canMove: boolean,
  velScratch: LocalVelocity
): LocomotionKinematicsState {
  const safeDt = clamp(dt, 0.004, 0.05);
  decomposeLocalVelocity(vx, vy, facingAngle, velScratch);
  const rawSpeed = canMove ? velScratch.speed : 0;
  const rawForward = canMove ? velScratch.forward : 0;
  const rawStrafe = canMove ? velScratch.strafe : 0;

  // Angular turn rate (rad/s) with wrap handling
  let instantTurnRate = 0;
  if (kin.hasPrevFacing) {
    const dAngle = wrapAngleRad(facingAngle - kin.prevFacingAngle);
    instantTurnRate = clamp(dAngle / safeDt, -12, 12);
  }
  kin.prevFacingAngle = facingAngle;
  kin.hasPrevFacing = true;
  kin.turnRate = dampValue(kin.turnRate, instantTurnRate, 14, safeDt);

  // Acceleration along velocity magnitude
  const instantAccel = clamp((rawSpeed - kin.prevSpeed) / safeDt, -700, 700);
  kin.prevSpeed = rawSpeed;
  kin.forwardAccel = dampValue(kin.forwardAccel, instantAccel, 12, safeDt);

  kin.smoothedSpeed = dampValue(kin.smoothedSpeed, rawSpeed, 14, safeDt);
  kin.smoothedForward = dampValue(kin.smoothedForward, rawForward, 14, safeDt);
  kin.smoothedStrafe = dampValue(kin.smoothedStrafe, rawStrafe, 14, safeDt);

  // Detect launch (start) and braking (stop) impulses
  if (kin.gait === 'idle' || kin.gait === 'turn_in_place' || kin.gait === 'stop') {
    if (rawSpeed > GAIT_WALK_ENTER && kin.forwardAccel > 85) {
      kin.startImpulse = 1.0;
    }
  }
  if (kin.smoothedSpeed > 32 && rawSpeed < GAIT_WALK_ENTER && kin.forwardAccel < -120) {
    kin.stopImpulse = Math.min(1.0, kin.smoothedSpeed / 150);
  }
  kin.startImpulse = Math.max(0, kin.startImpulse - safeDt * 4.5);
  kin.stopImpulse = Math.max(0, kin.stopImpulse - safeDt * 4.0);

  // Detect stationary turn-in-place
  if (rawSpeed < GAIT_WALK_ENTER && canMove) {
    if (Math.abs(kin.turnRate) > 1.35) {
      kin.turnInPlaceTimer = 0.24;
      kin.turnInPlaceDir = kin.turnRate >= 0 ? 1 : -1;
    } else {
      kin.turnInPlaceTimer = Math.max(0, kin.turnInPlaceTimer - safeDt);
    }
  } else {
    kin.turnInPlaceTimer = 0;
  }

  // Gait state transitions with hysteresis to prevent rapid chatter
  const prevGait = kin.gait;
  let nextGait: LocomotionGait = prevGait;
  if (!canMove) {
    nextGait = 'idle';
  } else if (rawSpeed >= GAIT_SPRINT_ENTER || (prevGait === 'sprint' && rawSpeed >= GAIT_SPRINT_ENTER - 16)) {
    nextGait = 'sprint';
  } else if (rawSpeed >= GAIT_JOG_ENTER || (prevGait === 'jog' && rawSpeed >= GAIT_JOG_ENTER - 14)) {
    nextGait = 'jog';
  } else if (rawSpeed >= GAIT_WALK_ENTER || (prevGait === 'walk' && rawSpeed >= GAIT_WALK_ENTER - 4)) {
    nextGait = kin.startImpulse > 0.35 && prevGait !== 'walk' && prevGait !== 'jog' && prevGait !== 'sprint'
      ? 'start'
      : 'walk';
  } else if (kin.stopImpulse > 0.18) {
    nextGait = 'stop';
  } else if (kin.turnInPlaceTimer > 0.02) {
    nextGait = 'turn_in_place';
  } else {
    nextGait = 'idle';
  }

  if (nextGait !== prevGait) {
    kin.gait = nextGait;
    kin.gaitTime = 0;
  } else {
    kin.gaitTime += safeDt;
  }

  // Zero-slide stride-length matched phase integration
  kin.footstepEvent = 0;
  if (canMove && kin.smoothedSpeed > 6) {
    const strideLen = computeNaturalStrideLength(kin.smoothedSpeed);
    const dirSign = velScratch.forwardSign;
    const dPhase = ((kin.smoothedSpeed * safeDt) / strideLen) * Math.PI * dirSign;
    kin.stridePhase += dPhase;

    // Contact weights: left foot planted when sin(phase) >= 0 (backstroke), right when <= 0
    const s = Math.sin(kin.stridePhase);
    const c = Math.cos(kin.stridePhase);
    kin.leftContact = clamp(0.5 - c * 0.75, 0, 1);
    kin.rightContact = clamp(0.5 + c * 0.75, 0, 1);

    const parity = Math.floor(kin.stridePhase / Math.PI);
    if (parity !== kin.lastFootParity) {
      kin.footstepEvent = (Math.abs(parity) % 2 === 0 ? 1 : 2) as 1 | 2;
      kin.lastFootParity = parity;
    }
    // Keep sin/cos precision clean over long sessions
    if (Math.abs(kin.stridePhase) > 10000) {
      kin.stridePhase = kin.stridePhase % (Math.PI * 2);
      kin.lastFootParity = Math.floor(kin.stridePhase / Math.PI);
    }
    void s;
  } else if (kin.gait === 'turn_in_place') {
    // Quick shuffle step phase while turning on the spot
    kin.stridePhase += safeDt * 9.5 * (kin.turnInPlaceDir || 1);
    const c = Math.cos(kin.stridePhase);
    kin.leftContact = clamp(0.5 - c * 0.5, 0.2, 1);
    kin.rightContact = clamp(0.5 + c * 0.5, 0.2, 1);
  } else {
    kin.leftContact = dampValue(kin.leftContact, 1, 14, safeDt);
    kin.rightContact = dampValue(kin.rightContact, 1, 14, safeDt);
  }

  return kin;
}

/**
 * Analytical two-bone leg IK in the sagittal (X-forward, Y-up) plane.
 *
 * Coordinate convention matching threeModels.ts:
 * - Hip origin is (0, 0). Straight down is (0, -L).
 * - Foot target is (targetForwardX, targetDownY) where targetDownY > 0 means BELOW the hip.
 * - Positive `hipAngleZ` swings the thigh FORWARD (+X).
 * - Negative `kneeAngleZ` bends the knee BACKWARD (anatomical flexion).
 */
export function solveTwoBoneLegIk(
  targetForwardX: number,
  targetDownY: number,
  upperLen: number,
  lowerLen: number,
  out: TwoBoneIkResult
): TwoBoneIkResult {
  const safeDownY = Math.max(0.8, targetDownY);
  const rawDist = Math.hypot(targetForwardX, safeDownY);
  const minDist = Math.max(1.2, Math.abs(upperLen - lowerLen) + 0.35);
  // Prevent full hyperextension pop (softly cap at 99.2% of max reach)
  const maxDist = (upperLen + lowerLen) * 0.992;
  const dist = clamp(rawDist, minDist, maxDist);

  // Angle from straight-down (-Y) toward forward (+X)
  const targetAngle = Math.atan2(targetForwardX, safeDownY);

  // Law of cosines for internal hip offset angle alpha and knee interior angle beta
  const cosAlpha = clamp(
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist),
    -1,
    1
  );
  const alpha = Math.acos(cosAlpha);

  const cosBeta = clamp(
    (upperLen * upperLen + lowerLen * lowerLen - dist * dist) / (2 * upperLen * lowerLen),
    -1,
    1
  );
  const beta = Math.acos(cosBeta);

  // Knee bends backward (negative Z), so thigh pitches forward by +alpha relative to target line
  const hipAngleZ = clamp(targetAngle + alpha, -1.35, 1.55);
  const kneeFlexion = clamp(Math.PI - beta, 0.04, 2.15);

  out.hipAngleZ = hipAngleZ;
  out.kneeAngleZ = -kneeFlexion;
  out.reachableDist = dist;
  out.extensionRatio = dist / (upperLen + lowerLen);
  return out;
}

/**
 * Evaluates full two-bone foot-planted leg pose for both legs given:
 * - stride phase & blend weight
 * - forward & strafe local speeds
 * - terrain forward & right slopes (rise / run, e.g. from getGroundHeight)
 * - gait state (idle, start, walk, jog, sprint, stop, turn_in_place)
 *
 * Automatically drops the pelvis on hills/stairs so the downhill foot reaches the
 * ground cleanly without floating or over-extending.
 */
export function computeFootPlantingPose(
  stridePhase: number,
  moveBlend: number,
  forwardSpeed: number,
  strafeSpeed: number,
  gait: LocomotionGait,
  slopeForward: number,
  slopeRight: number,
  turnInPlaceWeight: number,
  ikScratch: TwoBoneIkResult,
  out: FootPlantingResult
): FootPlantingResult {
  const safeSlopeF = clamp(slopeForward, -0.58, 0.58);
  const safeSlopeR = clamp(slopeRight, -0.58, 0.58);

  // Horizontal foot reach amplitude tuned so normal walking takes a full natural human stride
  // (swinging both cleanly forward for heel-strike AND backward for push-off!)
  const speedMag = Math.hypot(forwardSpeed, strafeSpeed);
  const strideIntensity = clamp(moveBlend * 2.15, 0, 1);
  const halfStride =
    gait === 'sprint'
      ? 6.6
      : gait === 'jog'
        ? 5.6
        : gait === 'start'
          ? 4.4
          : gait === 'stop'
            ? 3.0
            : 4.35;

  const forwardRatio = speedMag > 8 ? clamp(forwardSpeed / speedMag, -1, 1) : 1;
  const strafeRatio = speedMag > 8 ? clamp(strafeSpeed / speedMag, -1, 1) : 0;

  const effReach = halfStride * strideIntensity * Math.max(0.35, Math.abs(forwardRatio));
  const liftAmp =
    gait === 'sprint'
      ? 3.45
      : gait === 'jog'
        ? 2.55
        : gait === 'turn_in_place'
          ? 1.05
          : 1.45;

  // Foot longitudinal displacement: sin(phase) for left, -sin(phase) for right
  const sinP = Math.sin(stridePhase);
  const cosP = Math.cos(stridePhase);

  // Swing lift peaks smoothly in mid-swing while stance foot stays planted flat on the ground
  const leftSwing = Math.max(0, cosP);
  const rightSwing = Math.max(0, -cosP);

  let leftFootX = sinP * effReach;
  let rightFootX = -sinP * effReach;

  // Turn-in-place subtle alternating step lift
  const turnLiftL = turnInPlaceWeight * Math.max(0, Math.sin(stridePhase)) * 1.15;
  const turnLiftR = turnInPlaceWeight * Math.max(0, -Math.sin(stridePhase)) * 1.15;

  // Stop bracing stance (slight front/back stagger when braking hard)
  if (gait === 'stop') {
    leftFootX += 1.65;
    rightFootX -= 1.35;
  }

  const leftFootLift = leftSwing * liftAmp * strideIntensity + turnLiftL;
  const rightFootLift = rightSwing * liftAmp * strideIntensity + turnLiftR;

  // Ground elevation offset at each foot's local (x, z) relative to character root
  // Local left foot z = -RIG_HIP_HALF_WIDTH, right foot z = +RIG_HIP_HALF_WIDTH
  const leftGroundDeltaY = leftFootX * safeSlopeF - RIG_HIP_HALF_WIDTH * safeSlopeR;
  const rightGroundDeltaY = rightFootX * safeSlopeF + RIG_HIP_HALF_WIDTH * safeSlopeR;

  // Required pelvis drop so the lowest ground-contact foot stays comfortably reachable
  const minGroundY = Math.min(leftGroundDeltaY, rightGroundDeltaY);
  const slopePelvisDrop = Math.min(0, minGroundY) - Math.abs(safeSlopeF) * 0.45;
  // Upright posture during walk/idle (no zombie squat!); athletic lower center on jog/sprint
  const gaitCrouch =
    gait === 'sprint'
      ? -0.58
      : gait === 'jog'
        ? -0.28
        : gait === 'stop'
          ? -0.42
          : gait === 'start'
            ? -0.22
            : 0;
  const pelvisDropY = clamp(slopePelvisDrop + gaitCrouch, -3.2, 0.2);

  // Rest distance from hip pivot to ground sole contact is RIG_LEG_MAX_REACH (10.59 wu)
  const hipHeight = RIG_LEG_MAX_REACH * 0.996 + pelvisDropY;
  const leftDownY = Math.max(2.6, hipHeight - leftGroundDeltaY - leftFootLift);
  const rightDownY = Math.max(2.6, hipHeight - rightGroundDeltaY - rightFootLift);

  solveTwoBoneLegIk(leftFootX, leftDownY, RIG_THIGH_LEN, RIG_SHIN_SOLE_LEN, ikScratch);
  const leftLegZ = ikScratch.hipAngleZ;
  const leftKneeZ = ikScratch.kneeAngleZ;

  solveTwoBoneLegIk(rightFootX, rightDownY, RIG_THIGH_LEN, RIG_SHIN_SOLE_LEN, ikScratch);
  const rightLegZ = ikScratch.hipAngleZ;
  const rightKneeZ = ikScratch.kneeAngleZ;

  // Lateral hip abduction for strafing sideways (so character actually side-steps!)
  const strafeStep = sinP * strafeRatio * 0.36 * strideIntensity;
  const leftLegX = clamp(strafeStep, -0.38, 0.38);
  const rightLegX = clamp(-strafeStep, -0.38, 0.38);

  out.pelvisDropY = pelvisDropY;
  out.leftLegZ = leftLegZ;
  out.rightLegZ = rightLegZ;
  out.leftLegX = leftLegX;
  out.rightLegX = rightLegX;
  out.leftKneeZ = leftKneeZ;
  out.rightKneeZ = rightKneeZ;
  out.leftFootHeight = leftFootLift;
  out.rightFootHeight = rightFootLift;
  return out;
}

/**
 * Computes natural dynamic spine/body lean from forward acceleration, cornering turn rate,
 * and lateral strafe speed.
 */
export function computeTurnAndAccelLean(
  forwardAccel: number,
  turnRate: number,
  speed: number,
  strafeSpeed: number,
  out: TurnAndAccelLeanResult
): TurnAndAccelLeanResult {
  // Positive accel -> lean forward (negative pitch Z in rig coords); braking -> slight lean back
  const accelPitch = clamp(-forwardAccel * 0.00052, -0.16, 0.14);
  // Banking into curved sprints/jogs proportional to speed * yawRate
  const speedNorm = clamp(speed / 190, 0, 1.15);
  const bankRoll = clamp(turnRate * speedNorm * 0.055, -0.22, 0.22);
  // Subtle lean into lateral strafe
  const strafeRoll = clamp((strafeSpeed / 160) * 0.085, -0.1, 0.1);

  out.accelPitch = accelPitch;
  out.bankRoll = bankRoll;
  out.strafeRoll = strafeRoll;
  return out;
}

/**
 * Computes anatomically clamped head yaw/pitch, subtle shoulder lead, and eye gaze offset
 * for natural look-at toward camera, aim point, or points of interest.
 */
export function computeHeadAndEyeLookAt(
  targetYawOffset: number,
  targetPitchOffset: number,
  speed: number,
  isAiming: boolean,
  out: HeadLookAtResult
): HeadLookAtResult {
  const wrappedYaw = wrapAngleRad(targetYawOffset);
  // Reduce look-behind neck twist when sprinting fast unless aiming
  const maxYaw = isAiming ? 0.58 : speed > 165 ? 0.52 : 0.84;
  // Soft dead-zone attenuation when target is directly behind the character (> 135 deg)
  const behindFactor = Math.abs(wrappedYaw) > 2.35 && !isAiming ? 0.2 : 1.0;
  const clampedYaw = clamp(wrappedYaw * behindFactor, -maxYaw, maxYaw);
  const clampedPitch = clamp(targetPitchOffset, -0.36, 0.42);

  out.headYaw = clampedYaw;
  out.headPitch = clampedPitch;
  out.shoulderFollowYaw = clampedYaw * (isAiming ? 0.35 : 0.22);
  out.eyeYawBias = clamp(wrappedYaw - clampedYaw, -0.22, 0.22);
  return out;
}

/**
 * Stage 3 on-foot movement feel curve:
 * - Responsive launch acceleration curve (~1550 wu/s^2) instead of instant step velocity
 * - Crisp natural braking deceleration (~1850 wu/s^2) so stops have weight without feeling slippery
 * - Smooth sprint speed ramp (walk/jog 148 wu/s -> sprint 218 wu/s)
 * - Natural damped facing turn rate while running, instant responsive facing when aiming/firing
 * - Stride-matched walkCycle delta for legacy consumers
 */
export function stepOnFootMovementCurve(
  input: OnFootMovementInput,
  out: OnFootMovementOutput
): OnFootMovementOutput {
  const dt = clamp(input.dt, 0.001, 0.05);
  const mag = Math.hypot(input.inputX, input.inputY);
  const maxSpeed = input.sprinting ? 218 : 148;
  const targetVx = mag > 0.05 ? (input.inputX / Math.max(1, mag)) * maxSpeed * Math.min(1, mag) : 0;
  const targetVy = mag > 0.05 ? (input.inputY / Math.max(1, mag)) * maxSpeed * Math.min(1, mag) : 0;

  // Faster braking when releasing stick/keys than launching, snappy directional pivot
  const dvx = targetVx - input.curVx;
  const dvy = targetVy - input.curVy;
  const dvMag = Math.hypot(dvx, dvy);
  const isBraking = mag <= 0.05;
  const accelRate = isBraking ? 1850 : input.sprinting ? 1480 : 1620;
  const maxDelta = accelRate * dt;

  let vx: number;
  let vy: number;
  if (dvMag <= maxDelta) {
    vx = targetVx;
    vy = targetVy;
  } else {
    const scale = maxDelta / dvMag;
    vx = input.curVx + dvx * scale;
    vy = input.curVy + dvy * scale;
  }

  // Zero-out micro-creep once virtually stopped
  const speed = Math.hypot(vx, vy);
  if (isBraking && speed < 3.5) {
    vx = 0;
    vy = 0;
  }

  // Facing rotation: snappy while aiming, fluid weighted turn while running
  let angle = input.curAngle;
  if (input.aiming) {
    angle = dampAngleRad(input.curAngle, input.aimAngle, 28, dt);
  } else if (mag > 0.1) {
    const moveAngle = Math.atan2(input.inputY, input.inputX);
    // Slightly faster pivot from standstill so taps feel responsive
    const turnLambda = speed < 65 ? 20 : 13.5;
    angle = dampAngleRad(input.curAngle, moveAngle, turnLambda, dt);
  }

  const finalSpeed = Math.hypot(vx, vy);
  const strideLen = computeNaturalStrideLength(finalSpeed);
  const walkCycleDelta = finalSpeed > 6 ? ((finalSpeed * dt) / strideLen) * Math.PI : 0;

  out.vx = vx;
  out.vy = vy;
  out.angle = angle;
  out.speed = finalSpeed;
  out.walkCycleDelta = walkCycleDelta;
  return out;
}
