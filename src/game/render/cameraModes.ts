import { getGroundHeight } from '../world/terrainHeight';
import { legacyToWorldX, legacyToWorldY } from '../world/worldCoords';

/**
 * Cinematic Camera Modes, Sunrise Coastal Fly-Over & Stage 2 Camera Feel Kinematics
 *
 * Extends the third-person chase camera (`viceCamera.ts`) with:
 *  - Cinematic Title Screen Sunrise Fly-Over gliding over Marina Beach, Harbour Row cranes,
 *    Indo-Saracenic heritage domes, and the Mount Road skyline
 *  - Unified dynamic FOV: quadratic vehicle speed FOV, sprint FOV boost, aim zoom tightening
 *  - Movement look-ahead vector so the view leads into player motion & corners
 *  - Subtle roll lean into turns/sprints (strictly zeroed when `reducedMotion` is active)
 *  - Critically-damped 3D spring follow for organic weight without overshoot
 *  - Trauma-squared directional impact shake & organic vibration (strictly zeroed on `reducedMotion`)
 */

export interface FlyoverPose {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  fov: number;
}

interface FlyoverWaypoint {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

function mkFlyover(
  lx: number,
  lyAbove: number,
  lz: number,
  tx: number,
  tyAbove: number,
  tz: number
): FlyoverWaypoint {
  const eyeX = legacyToWorldX(lx);
  const eyeZ = legacyToWorldY(lz);
  const targetX = legacyToWorldX(tx);
  const targetZ = legacyToWorldY(tz);
  return {
    eyeX,
    eyeY: Math.max(24, getGroundHeight(eyeX, eyeZ)) + lyAbove,
    eyeZ,
    targetX,
    targetY: Math.max(0, getGroundHeight(targetX, targetZ)) + tyAbove,
    targetZ,
  };
}

const SUNRISE_FLYOVER_WAYPOINTS: readonly FlyoverWaypoint[] = [
  // 1. Marina Beach promenade sweeping past kattumaram catamarans & coastal statues toward lighthouse
  mkFlyover(3920, 118, 3440, 3150, 42, 2820),
  // 2. Harbour Row port cranes & Indo-Saracenic Central Jail domes
  mkFlyover(1180, 146, 3120, 1620, 54, 2240),
  // 3. Old Town bazaar & Mount Road LIC skyline anchor
  mkFlyover(1520, 168, 1260, 2560, 72, 1380),
  // 4. Film Street Tamil cinema hoardings & Mylapore gopuram toward Bay of Bengal
  mkFlyover(3180, 134, 1140, 3720, 48, 2240),
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Evaluates a seamless closed Catmull-Rom spline fly-over of 1987 Madras for the Title Screen.
 */
export function evaluateTitleFlyoverPose(worldTime: number): FlyoverPose {
  const n = SUNRISE_FLYOVER_WAYPOINTS.length;
  const cycleSeconds = 48;
  const u = (((worldTime % cycleSeconds) + cycleSeconds) % cycleSeconds) / cycleSeconds;
  const scaled = u * n;
  const i1 = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);
  const i0 = (i1 - 1 + n) % n;
  const i2 = (i1 + 1) % n;
  const i3 = (i1 + 2) % n;

  const w0 = SUNRISE_FLYOVER_WAYPOINTS[i0];
  const w1 = SUNRISE_FLYOVER_WAYPOINTS[i1];
  const w2 = SUNRISE_FLYOVER_WAYPOINTS[i2];
  const w3 = SUNRISE_FLYOVER_WAYPOINTS[i3];

  return {
    eyeX: catmullRom(w0.eyeX, w1.eyeX, w2.eyeX, w3.eyeX, t),
    eyeY: catmullRom(w0.eyeY, w1.eyeY, w2.eyeY, w3.eyeY, t),
    eyeZ: catmullRom(w0.eyeZ, w1.eyeZ, w2.eyeZ, w3.eyeZ, t),
    targetX: catmullRom(w0.targetX, w1.targetX, w2.targetX, w3.targetX, t),
    targetY: catmullRom(w0.targetY, w1.targetY, w2.targetY, w3.targetY, t),
    targetZ: catmullRom(w0.targetZ, w1.targetZ, w2.targetZ, w3.targetZ, t),
    fov: 54 + Math.sin(worldTime * 0.25) * 2.5,
  };
}

/**
 * Computes unified dynamic cinematic FOV:
 *  - Driving: smooth quadratic speed widening (+0..11 deg)
 *  - On foot: gentle walk widening (+0..1.8 deg) + sprint FOV punch (+4.5 deg total when sprinting)
 *  - Aiming/firing on foot: tightens ~9 deg (floor 48 deg) for focused over-the-shoulder sightlines
 *  - Reduced motion (`settings.screenShake === false`): strictly locked to `baseFov`
 */
export function computeDynamicFov(
  baseFov: number,
  inVehicle: boolean,
  speedRatio: number,
  isAiming: boolean,
  reducedMotion: boolean,
  isSprinting = false
): number {
  if (reducedMotion) return baseFov;
  if (isAiming && !inVehicle) {
    return Math.max(48, baseFov - 9);
  }
  const clamped = Math.max(0, Math.min(1, speedRatio));
  if (inVehicle) {
    return Math.min(76, baseFov + clamped * clamped * 11);
  }
  const footBoost = isSprinting ? 1.5 + clamped * 3.5 : clamped * 2.2;
  return Math.min(74, baseFov + footBoost);
}

export interface CameraJitterVec2 {
  x: number;
  y: number;
}

/**
 * Computes subtle organic road/footstep camera vibration (always 0 if `reducedMotion` is enabled).
 * Pass an optional `out` object to stay allocation-free in the per-frame render loop.
 */
export function computeOrganicCameraJitter(
  worldTime: number,
  inVehicle: boolean,
  speedRatio: number,
  reducedMotion: boolean,
  out?: CameraJitterVec2
): CameraJitterVec2 {
  let x = 0;
  let y = 0;
  if (!reducedMotion && speedRatio >= 0.16) {
    const amp = inVehicle ? speedRatio * 0.30 : speedRatio * 0.13;
    x = Math.sin(worldTime * 19.7) * amp;
    y = Math.cos(worldTime * 27.3) * amp * 0.75;
  }
  if (out) {
    out.x = x;
    out.y = y;
    return out;
  }
  return { x, y };
}

export interface CameraLookAheadVec2 {
  x: number;
  z: number;
}

/**
 * Computes movement look-ahead offset in world XZ so the camera leads into the player's
 * actual travel direction (on foot: up to 14 wu; in vehicle: up to 28 wu).
 */
export function computeMovementLookAhead(
  vx: number,
  vy: number,
  inVehicle: boolean,
  referenceSpeed: number,
  out?: CameraLookAheadVec2
): CameraLookAheadVec2 {
  const spd = Math.hypot(vx, vy);
  const safeRef = Math.max(1, referenceSpeed);
  let lx = 0;
  let lz = 0;
  if (spd > 6) {
    const ratio = Math.min(1, spd / safeRef);
    const maxLead = inVehicle ? 28 : 14;
    // Smooth cubic ease-out so gentle walks lead subtly and sprints/driving open the road ahead
    const lead = maxLead * (ratio * (1.35 - 0.35 * ratio));
    lx = (vx / spd) * lead;
    lz = (vy / spd) * lead;
  }
  if (out) {
    out.x = lx;
    out.z = lz;
    return out;
  }
  return { x: lx, z: lz };
}

/**
 * Computes subtle camera roll lean (radians) into turns while sprinting or cornering at speed.
 * Strictly returns 0 when `reducedMotion` is enabled.
 */
export function computeCameraRollLean(
  yawRateRadPerSec: number,
  speedRatio: number,
  inVehicle: boolean,
  isSprinting: boolean,
  reducedMotion: boolean
): number {
  if (reducedMotion) return 0;
  const clampedSpd = Math.max(0, Math.min(1, speedRatio));
  if (clampedSpd < 0.15) return 0;
  const maxRoll = inVehicle ? 0.032 : isSprinting ? 0.026 : 0.014; // ~1.8 deg car / ~1.5 deg sprint
  const clampedRate = Math.max(-3.5, Math.min(3.5, yawRateRadPerSec));
  return Math.max(-maxRoll, Math.min(maxRoll, -clampedRate * clampedSpd * (inVehicle ? 0.014 : 0.011)));
}

export interface ImpactShakeSample {
  x: number;
  y: number;
  rollRad: number;
}

/**
 * Computes trauma-squared multi-frequency impact camera shake (position + subtle roll punch)
 * for gunfire, collisions, and explosions. Strictly zeroed when `reducedMotion` is enabled.
 */
export function computeImpactShakeOffset(
  worldTime: number,
  rawShake: number,
  reducedMotion: boolean,
  out?: ImpactShakeSample
): ImpactShakeSample {
  let x = 0;
  let y = 0;
  let rollRad = 0;
  if (!reducedMotion && rawShake > 0.005) {
    // Normalize typical engine shake (0..18) into [0..1] trauma and apply quadratic curve
    const trauma = Math.max(0, Math.min(1, rawShake / 12));
    const power = trauma * trauma;
    const posAmp = Math.min(8.5, rawShake * 0.42 + power * 3.2);
    x = (Math.sin(worldTime * 89.3) * 0.65 + Math.cos(worldTime * 143.7) * 0.35) * posAmp;
    y = (Math.cos(worldTime * 77.1) * 0.7 + Math.sin(worldTime * 131.9) * 0.3) * posAmp * 0.8;
    rollRad = Math.sin(worldTime * 61.7) * power * 0.028;
  }
  if (out) {
    out.x = x;
    out.y = y;
    out.rollRad = rollRad;
    return out;
  }
  return { x, y, rollRad };
}

// ============================================================================
// CRITICALLY-DAMPED 3D SPRING FOLLOW (allocation-free, frame-rate independent)
// ============================================================================

export interface CameraSpringState3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export function createCameraSpring3D(x = 0, y = 0, z = 0): CameraSpringState3D {
  return { x, y, z, vx: 0, vy: 0, vz: 0 };
}

export function resetCameraSpring3D(state: CameraSpringState3D, x: number, y: number, z: number): void {
  state.x = x;
  state.y = y;
  state.z = z;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
}

/**
 * Exact analytical critically-damped spring step along one axis (no overshoot, unconditionally
 * stable for any dt > 0, zero allocations). `omega` is angular stiffness (rad/s, e.g. 9..16).
 */
export function stepSpringDamper1D(
  current: number,
  velocity: number,
  target: number,
  omega: number,
  dt: number
): [number, number] {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const safeOmega = Math.max(0.5, omega);
  const delta = current - target;
  const temp = (velocity + safeOmega * delta) * safeDt;
  const exp = Math.exp(-safeOmega * safeDt);
  const nextVal = target + (delta + temp) * exp;
  const nextVel = (velocity - safeOmega * temp) * exp;
  return [nextVal, nextVel];
}

/**
 * Advances a 3D critically-damped camera spring in-place (zero allocations).
 */
export function stepCameraSpring3D(
  state: CameraSpringState3D,
  targetX: number,
  targetY: number,
  targetZ: number,
  omega: number,
  dt: number
): CameraSpringState3D {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const safeOmega = Math.max(0.5, omega);
  const exp = Math.exp(-safeOmega * safeDt);

  const dx = state.x - targetX;
  const tx = (state.vx + safeOmega * dx) * safeDt;
  state.x = targetX + (dx + tx) * exp;
  state.vx = (state.vx - safeOmega * tx) * exp;

  const dy = state.y - targetY;
  const ty = (state.vy + safeOmega * dy) * safeDt;
  state.y = targetY + (dy + ty) * exp;
  state.vy = (state.vy - safeOmega * ty) * exp;

  const dz = state.z - targetZ;
  const tz = (state.vz + safeOmega * dz) * safeDt;
  state.z = targetZ + (dz + tz) * exp;
  state.vz = (state.vz - safeOmega * tz) * exp;

  return state;
}
