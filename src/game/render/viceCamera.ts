/**
 * viceCamera.ts — Pure deterministic, allocation-free math for GTA Vice City-style
 * third-person chase camera, camera-relative movement, and building occlusion pull-in.
 *
 * World coordinate convention (2D sim -> 3D Three.js, 13.5 world units = 1 metre):
 *   x3 = x2 (East)
 *   z3 = y2 (South)
 *   y3 = elevation (Up)
 *   Forward direction for 2D angle `a`: (cos(a), 0, sin(a))
 */

import { normalizeAngle } from '../simTypes';
import type { BuildingRect } from '../types';

export type ViceCameraPreset = 'chase_close' | 'chase_far' | 'cinematic_low' | 'tactical_high';

export const VICE_CAMERA_PRESETS: readonly ViceCameraPreset[] = [
  'chase_close',
  'chase_far',
  'cinematic_low',
  'tactical_high',
];

export const VICE_CAMERA_PRESET_LABELS: Record<ViceCameraPreset, string> = {
  chase_close: 'Vice Chase',
  chase_far: 'Wide Chase',
  cinematic_low: 'Street Low',
  tactical_high: 'High Cam',
};

export interface PresetSpec {
  footDistance: number;
  footHeight: number;
  footLookAhead: number;
  footLookHeight: number;
  footShoulderOffset: number;
  carDistance: number;
  carHeight: number;
  carLookAhead: number;
  carLookHeight: number;
  fov: number;
}

/**
 * Calibrated against Kai's 26.5 wu (~1.96 m) rig and 1987 Madras street geometry
 * (13.5 world units = 1 metre).
 */
export const PRESET_SPECS: Record<ViceCameraPreset, PresetSpec> = {
  // Classic GTA street-level third-person chase camera (Stage 2 raised slightly for parked-car clearance):
  // ~13.6 deg downward pitch, Kai frames at ~42% of screen height (within 35-45% readability band),
  // open perspective of Madras streets, lamps, traffic, buildings, and horizon ahead.
  chase_close: {
    footDistance: 45, // ~3.33 m behind Kai so ~25.5 wu rig fills ~42% screen height at 62 deg FOV
    footHeight: 35.5, // ~2.63 m eye height — clears parked car hoods while staying grounded
    footLookAhead: 44, // ~3.26 m ahead down the street; paired with heights gives ~13.6 deg downward pitch
    footLookHeight: 14.0, // Upper-torso focal plane keeping Kai clearly readable above curbs & cars
    footShoulderOffset: 0, // Base preset spec remains centered; configurable shoulder offset applied via params.shoulderOffset
    carDistance: 102, // ~7.55 m behind vehicle center — clearly wider than on-foot distance
    carHeight: 46, // ~3.40 m elevation to clear Ambassador / truck roofs and read oncoming traffic
    carLookAhead: 70, // Looks down the avenue ahead for high-speed corner visibility
    carLookHeight: 13.5, // Hood-level focal point giving ~10.8 deg downward pitch while driving
    fov: 62, // Moderate 60-70 deg perspective FOV; dynamic speed/sprint/aim FOV applied in cameraModes.ts
  },
  // Wide Chase — pulled further back for high-speed avenue & multi-lane awareness
  chase_far: {
    footDistance: 58, // ~4.3 m behind Kai for wider alley / combat awareness (~33% screen height)
    footHeight: 44, // Slightly elevated for ~14.8 deg downward view over traffic
    footLookAhead: 48, // Balanced forward horizon sightline
    footLookHeight: 14, // Keeps Kai grounded in the lower half
    footShoulderOffset: 0, // Configurable shoulder offset applied via params.shoulderOffset
    carDistance: 138, // Wide driving view for multi-car police chases
    carHeight: 56, // Elevated over roof racks and oncoming buses
    carLookAhead: 88, // Extended forward look-ahead at highway speeds
    carLookHeight: 13, // Keeps horizon clean above roofs
    fov: 64, // Moderate wide perspective
  },
  // Low Cinematic Street / Bumper Cam — dramatic sky & towering 1987 Madras skyline
  cinematic_low: {
    footDistance: 38, // Close behind Kai for cinematic street presence
    footHeight: 25, // Low shoulder-level camera emphasizing tall Indo-Saracenic facades
    footLookAhead: 56, // Shallow ~7.3 deg pitch showing more sky and hoarding billboards
    footLookHeight: 13, // Mid-chest focal target
    footShoulderOffset: 5, // Subtle cinematic right-shoulder offset
    carDistance: 80, // Low tight bumper chase
    carHeight: 30, // Low roofline perspective for intense speed sensation
    carLookAhead: 95, // Long forward road sightline
    carLookHeight: 12, // Low road vanishing point
    fov: 68, // Slightly wider cinematic lens
  },
  // Classic High Overhead Tactical View (still full 3D perspective)
  tactical_high: {
    footDistance: 185, // Pulled back for rooftop tactical overview
    footHeight: 210, // High elevation looking steeply down at intersections
    footLookAhead: 36, // Short look-ahead for steep overhead angle
    footLookHeight: 12, // Ground-level anchor focus
    footShoulderOffset: 0, // Centered overhead
    carDistance: 245, // Wide overhead pursuit framing
    carHeight: 265, // Clears tallest shophouse blocks
    carLookAhead: 58, // Forward driving lead
    carLookHeight: 12, // Street anchor focus
    fov: 54, // Tighter telephoto FOV to minimize edge distortion from above
  },
};

/** Clamped manual vertical pitch limits (radians): lets players tilt up at towers or down at streets safely. */
export const MIN_USER_PITCH_RAD = -0.18; // Look upward toward Madras skyline without dipping underground
export const MAX_USER_PITCH_RAD = 0.36; // Look downward without flipping overhead
/** Minimum clearance above local ground / bridge elevation so camera never clips beneath the asphalt. */
export const MIN_CAMERA_GROUND_CLEARANCE = 12;

export type CameraShoulderMode = 'left' | 'center' | 'right';

export const SHOULDER_OFFSET_WU: Record<CameraShoulderMode, number> = {
  left: -9.5,
  center: 0,
  right: 9.5,
};

/**
 * Computes the fraction of vertical viewport height occupied by a character of height
 * `characterHeightWu` at 3D distance `cameraDistWu` under vertical FOV `fovDeg`.
 */
export function computePlayerScreenHeightRatio(
  characterHeightWu: number,
  cameraDistWu: number,
  fovDeg: number
): number {
  const safeDist = Math.max(1, cameraDistWu);
  const halfFovRad = (Math.max(15, Math.min(120, fovDeg)) * Math.PI) / 360;
  const fullFrustumHeight = 2 * safeDist * Math.tan(halfFovRad);
  return characterHeightWu / Math.max(1e-4, fullFrustumHeight);
}

export function cycleViceCameraPreset(current: ViceCameraPreset): ViceCameraPreset {
  const idx = VICE_CAMERA_PRESETS.indexOf(current);
  return VICE_CAMERA_PRESETS[(idx + 1) % VICE_CAMERA_PRESETS.length];
}

export interface MoveVec2 {
  x: number;
  y: number;
}

/**
 * Converts screen-space WASD input (`ix` right+, `iy` down+) into world 2D movement
 * relative to the third-person camera yaw (where `cameraYaw` is the direction the camera
 * looks forward in 2D world radians: 0 = East, +PI/2 = South).
 *
 * Pressing W (`iy = -1`) always moves forward into the screen along `cameraYaw`.
 * Pressing D (`ix = +1`) strafes right (`cameraYaw + PI/2`).
 * Pass an optional `out` object to avoid per-frame allocations in hot loops.
 */
export function cameraRelativeMove(
  ix: number,
  iy: number,
  cameraYaw: number,
  out?: MoveVec2
): MoveVec2 {
  const forward = -iy; // W is iy = -1 -> forward = +1
  const right = ix; // D is ix = +1 -> right = +1
  const cos = Math.cos(cameraYaw);
  const sin = Math.sin(cameraYaw);
  // Forward vector in 2D world: (cos, sin)
  // Right vector in 2D world (90 deg clockwise when +Y is South): (-sin, cos)
  let wx = cos * forward - sin * right;
  let wy = sin * forward + cos * right;
  const mag = Math.hypot(wx, wy);
  if (mag > 1) {
    wx /= mag;
    wy /= mag;
  }
  if (out) {
    out.x = wx;
    out.y = wy;
    return out;
  }
  return { x: wx, y: wy };
}

/**
 * Computes desired 3D camera eye position and look-at target for Vice City third-person view.
 */
export interface ChaseCameraPose {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  fov: number;
}

export function computeChaseCameraPose(
  params: {
    anchorX: number;
    anchorY: number;
    anchorElevation?: number;
    yaw: number;
    inVehicle: boolean;
    speedRatio: number; // 0..1
    preset: ViceCameraPreset;
    pitchOffset?: number; // radians, optional user vertical offset
    /** Optional configurable on-foot shoulder offset in world units (-15..+15). */
    shoulderOffset?: number;
    /** Optional dynamic height lift (e.g. near-large-object auto-adjust). */
    extraHeight?: number;
    /** Optional 0..1 aim zoom blend that pulls boom slightly tighter over the shoulder. */
    aimBlend?: number;
  },
  out?: ChaseCameraPose
): ChaseCameraPose {
  const spec = PRESET_SPECS[params.preset] ?? PRESET_SPECS.chase_close;
  const speed = Math.max(0, Math.min(1, params.speedRatio));
  const elev = params.anchorElevation ?? 0;
  const aim = params.inVehicle ? 0 : Math.max(0, Math.min(1, params.aimBlend ?? 0));
  const extraH = params.inVehicle ? 0 : Math.max(0, Math.min(16, params.extraHeight ?? 0));

  // High-speed driving smoothly pulls the boom back (+26 wu) and extends road look-ahead (+30 wu);
  // on-foot aim pulls the boom gently closer (-9 wu) for crisp over-the-shoulder aiming.
  const baseDist = params.inVehicle
    ? spec.carDistance + speed * 26
    : Math.max(28, spec.footDistance - aim * 9);
  const baseHeight = params.inVehicle
    ? spec.carHeight + speed * 8
    : spec.footHeight + extraH - aim * 3.2;
  const lookAhead = params.inVehicle
    ? spec.carLookAhead + speed * 30
    : spec.footLookAhead + aim * 22;
  const lookHeight = params.inVehicle ? spec.carLookHeight : spec.footLookHeight + aim * 3.5;

  // Configurable shoulder offset on foot (tactical_high stays centered overhead)
  const rawShoulder =
    params.inVehicle || params.preset === 'tactical_high'
      ? 0
      : (params.shoulderOffset !== undefined ? params.shoulderOffset : spec.footShoulderOffset);
  const aimShoulderBoost =
    aim > 0.01 && !params.inVehicle && params.preset !== 'tactical_high'
      ? (rawShoulder < -0.5 ? -3.2 : 3.2) * aim
      : 0;
  const shoulder = Math.max(-16, Math.min(16, rawShoulder + aimShoulderBoost));

  const pitchAdd = Math.max(
    MIN_USER_PITCH_RAD,
    Math.min(MAX_USER_PITCH_RAD, params.pitchOffset ?? 0)
  );
  const cos = Math.cos(params.yaw);
  const sin = Math.sin(params.yaw);
  // Right vector in (x, z) plane = (-sin, cos)
  const rightX = -sin;
  const rightZ = cos;

  const eyeX = params.anchorX - cos * baseDist + rightX * shoulder;
  const eyeZ = params.anchorY - sin * baseDist + rightZ * shoulder;
  const minEyeY = Math.max(MIN_CAMERA_GROUND_CLEARANCE, elev + MIN_CAMERA_GROUND_CLEARANCE);
  const eyeY = Math.max(minEyeY, elev + baseHeight + baseDist * Math.sin(pitchAdd));

  const targetX = params.anchorX + cos * lookAhead + rightX * (shoulder * 0.55);
  const targetZ = params.anchorY + sin * lookAhead + rightZ * (shoulder * 0.55);
  // Gently shift look height opposite to user pitch so tilting camera up/down feels natural
  const targetY = Math.max(4, elev + lookHeight - lookAhead * Math.sin(pitchAdd) * 0.35);

  // Base FOV stays pure here; dynamic speed/sprint/aim FOV is applied once in computeDynamicFov()
  // so widening is never double-counted.
  const fov = spec.fov;

  if (out) {
    out.eyeX = eyeX;
    out.eyeY = eyeY;
    out.eyeZ = eyeZ;
    out.targetX = targetX;
    out.targetY = targetY;
    out.targetZ = targetZ;
    out.fov = fov;
    return out;
  }

  return { eyeX, eyeY, eyeZ, targetX, targetY, targetZ, fov };
}

export interface CameraCollisionResult {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  /** Fraction of the original camera boom kept (1 = unobstructed, 0.30..0.99 = pulled in). */
  pullbackT: number;
}

/**
 * Pulls the chase camera inward and lifts it slightly if the straight line from the anchor
 * to the camera eye intersects a building footprint, while strictly clamping above ground.
 * Pass an optional `out` struct for allocation-free per-frame execution.
 */
export function resolveCameraBuildingCollision(
  anchorX: number,
  anchorY: number,
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  buildings: readonly BuildingRect[],
  out?: CameraCollisionResult,
  minGroundY = MIN_CAMERA_GROUND_CLEARANCE
): CameraCollisionResult {
  let minT = 1;
  const dx = eyeX - anchorX;
  const dz = eyeZ - anchorY;
  // 14 wu wall clearance (~1.0 m) keeps camera lens + near clip plane well outside facades & chajjas
  const pad = 14;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    // Match cityBuilder.ts / threeRenderer.ts extruded height (`82 + heightOffset * 4.6`) + roof parapet
    const bTop = 82 + b.heightOffset * 4.6 + 22;
    if (eyeY > bTop) continue;

    // Slab intersection in 2D XZ plane for segment t in [0.12, minT]
    const minX = b.x - pad;
    const maxX = b.x + b.w + pad;
    const minZ = b.y - pad;
    const maxZ = b.y + b.h + pad;

    let t0 = 0.12;
    let t1 = minT;

    if (Math.abs(dx) < 1e-6) {
      if (anchorX < minX || anchorX > maxX) continue;
    } else {
      const inv = 1 / dx;
      let tx1 = (minX - anchorX) * inv;
      let tx2 = (maxX - anchorX) * inv;
      if (tx1 > tx2) {
        const tmp = tx1;
        tx1 = tx2;
        tx2 = tmp;
      }
      t0 = Math.max(t0, tx1);
      t1 = Math.min(t1, tx2);
      if (t0 > t1) continue;
    }

    if (Math.abs(dz) < 1e-6) {
      if (anchorY < minZ || anchorY > maxZ) continue;
    } else {
      const inv = 1 / dz;
      let tz1 = (minZ - anchorY) * inv;
      let tz2 = (maxZ - anchorY) * inv;
      if (tz1 > tz2) {
        const tmp = tz1;
        tz1 = tz2;
        tz2 = tmp;
      }
      t0 = Math.max(t0, tz1);
      t1 = Math.min(t1, tz2);
      if (t0 > t1) continue;
    }

    if (t0 < minT) {
      // Pull slightly in front of wall entry; never collapse closer than 30% of boom so player stays readable
      minT = Math.max(0.3, t0 - 0.05);
    }
  }

  const clampedGround = Math.max(MIN_CAMERA_GROUND_CLEARANCE, minGroundY);
  const resX = minT >= 0.999 ? eyeX : anchorX + dx * minT;
  const resZ = minT >= 0.999 ? eyeZ : anchorY + dz * minT;
  // Gentle upward lift when pulled close to a wall so Kai isn't obscured by the camera boom
  const lift = minT >= 0.999 ? 0 : (1 - minT) * 20;
  const resY = Math.max(clampedGround, eyeY + lift);

  if (out) {
    out.eyeX = resX;
    out.eyeY = resY;
    out.eyeZ = resZ;
    out.pullbackT = minT;
    return out;
  }

  return {
    eyeX: resX,
    eyeY: resY,
    eyeZ: resZ,
    pullbackT: minT,
  };
}

/**
 * Exponentially damps an angle in radians along the shortest arc.
 */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * (1 - Math.exp(-lambda * dt)));
}
