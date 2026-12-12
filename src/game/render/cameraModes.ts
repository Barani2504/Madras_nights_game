import { getGroundHeight } from '../world/terrainHeight';
import { legacyToWorldX, legacyToWorldY } from '../world/worldCoords';

/**
 * Cinematic Camera Modes, Sunrise Coastal Fly-Over & Speed-FOV Kinematics (Phase 4.3)
 *
 * Extends the existing GTA Vice City chase camera (`viceCamera.ts`) with:
 *  - Cinematic Title Screen Sunrise Fly-Over gliding over Marina Beach, Harbour Row cranes,
 *    Indo-Saracenic heritage domes, and the Mount Road skyline
 *  - Single unified speed-responsive dynamic FOV widening when driving at high speed
 *  - Subtle organic road/sprint handheld micro-shake (strictly zeroed when `reducedMotion` is on)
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
 * Computes unified dynamic cinematic FOV: widens smoothly with driving speed (+0..10 deg)
 * or sprinting (+0..2.5 deg), narrows slightly while firing on foot, and stays locked to
 * `baseFov` when `reducedMotion` (`settings.screenShake === false`) is active.
 */
export function computeDynamicFov(
  baseFov: number,
  inVehicle: boolean,
  speedRatio: number,
  isAiming: boolean,
  reducedMotion: boolean
): number {
  if (reducedMotion) return baseFov;
  if (isAiming && !inVehicle) {
    // Tightens ~6 deg when firing on foot for cleaner sightline without disorienting zoom
    return Math.max(48, baseFov - 6);
  }
  const clamped = Math.max(0, Math.min(1, speedRatio));
  // Smooth quadratic speed curve in cars (+10 deg max) and subtle linear widening on foot (+2.5 deg max)
  const boost = inVehicle ? clamped * clamped * 10 : clamped * 2.5;
  return Math.min(76, baseFov + boost);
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
    // Restrained micro-vibration so streets feel alive without inducing jitter
    const amp = inVehicle ? speedRatio * 0.32 : speedRatio * 0.14;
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
