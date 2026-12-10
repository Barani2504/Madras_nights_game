/**
 * Cinematic Camera Modes, Sunrise Coastal Fly-Over & Speed-FOV Kinematics (Phase 4.3)
 *
 * Extends the existing GTA Vice City chase camera (`viceCamera.ts`) with:
 *  - Cinematic Title Screen Sunrise Fly-Over gliding over Marina Beach, Harbour Row cranes,
 *    Indo-Saracenic heritage domes, and the Mount Road skyline
 *  - Speed-responsive dynamic FOV widening when driving at high speed
 *  - Subtle driving look-ahead along vehicle velocity vector
 *  - Organic road/sprint handheld micro-shake (strictly zeroed when `reducedMotion` is on)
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

const SUNRISE_FLYOVER_WAYPOINTS: readonly FlyoverWaypoint[] = [
  // 1. Marina Beach promenade sweeping past kattumaram catamarans toward lighthouse
  { eyeX: 3920, eyeY: 118, eyeZ: 3440, targetX: 3150, targetY: 42, targetZ: 2820 },
  // 2. Harbour Row port cranes & Indo-Saracenic Central Jail domes
  { eyeX: 1180, eyeY: 146, eyeZ: 3120, targetX: 1620, targetY: 54, targetZ: 2240 },
  // 3. Old Town bazaar & Mount Road LIC skyline anchor
  { eyeX: 1520, eyeY: 168, eyeZ: 1260, targetX: 2560, targetY: 72, targetZ: 1380 },
  // 4. Film Street Tamil cinema hoardings & Mylapore gopuram toward Bay of Bengal
  { eyeX: 3180, eyeY: 134, eyeZ: 1140, targetX: 3720, targetY: 48, targetZ: 2240 },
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
 * Computes dynamic cinematic FOV: widens smoothly with driving speed or sprinting,
 * and respects reducedMotion by staying locked to baseFov.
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
    return Math.max(44, baseFov - 7.5);
  }
  const clamped = Math.max(0, Math.min(1, speedRatio));
  const boost = inVehicle ? clamped * clamped * 11.5 : clamped * 3.5;
  return Math.min(78, baseFov + boost);
}

/**
 * Computes subtle organic road/footstep camera vibration (always 0 if reducedMotion is enabled).
 */
export function computeOrganicCameraJitter(
  worldTime: number,
  inVehicle: boolean,
  speedRatio: number,
  reducedMotion: boolean
): { x: number; y: number } {
  if (reducedMotion || speedRatio < 0.12) {
    return { x: 0, y: 0 };
  }
  const amp = inVehicle ? speedRatio * 0.55 : speedRatio * 0.28;
  return {
    x: Math.sin(worldTime * 19.7) * amp,
    y: Math.cos(worldTime * 27.3) * amp * 0.8,
  };
}
