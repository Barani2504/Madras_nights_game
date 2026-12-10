/**
 * viceCamera.ts — Pure deterministic math for GTA Vice City-style third-person chase camera,
 * camera-relative movement, and building occlusion pull-in.
 *
 * World coordinate convention (2D sim -> 3D Three.js):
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

export const PRESET_SPECS: Record<ViceCameraPreset, PresetSpec> = {
  // True GTA Vice City / GTA IV street-level behind-the-back & low bumper car chase
  chase_close: {
    footDistance: 62,
    footHeight: 28,
    footLookAhead: 96,
    footLookHeight: 20,
    footShoulderOffset: 8,
    carDistance: 108,
    carHeight: 36,
    carLookAhead: 122,
    carLookHeight: 19,
    fov: 62,
  },
  // Classic GTA Wide Chase — slightly further back for high-speed avenue visibility
  chase_far: {
    footDistance: 94,
    footHeight: 38,
    footLookAhead: 108,
    footLookHeight: 20,
    footShoulderOffset: 7,
    carDistance: 148,
    carHeight: 48,
    carLookAhead: 138,
    carLookHeight: 20,
    fov: 65,
  },
  // Low Cinematic Street / Bumper Cam — dramatic sky & towering 1987 Madras skyline
  cinematic_low: {
    footDistance: 48,
    footHeight: 23,
    footLookAhead: 112,
    footLookHeight: 19,
    footShoulderOffset: 10,
    carDistance: 84,
    carHeight: 25,
    carLookAhead: 140,
    carLookHeight: 17,
    fov: 68,
  },
  // Classic High Overhead Tactical View
  tactical_high: {
    footDistance: 215,
    footHeight: 225,
    footLookAhead: 42,
    footLookHeight: 12,
    footShoulderOffset: 0,
    carDistance: 275,
    carHeight: 280,
    carLookAhead: 65,
    carLookHeight: 12,
    fov: 52,
  },
};

export function cycleViceCameraPreset(current: ViceCameraPreset): ViceCameraPreset {
  const idx = VICE_CAMERA_PRESETS.indexOf(current);
  return VICE_CAMERA_PRESETS[(idx + 1) % VICE_CAMERA_PRESETS.length];
}

/**
 * Converts screen-space WASD input (`ix` right+, `iy` down+) into world 2D movement
 * relative to the third-person camera yaw (where `cameraYaw` is the direction the camera
 * looks forward in 2D world radians: 0 = East, +PI/2 = South).
 *
 * Pressing W (`iy = -1`) always moves forward into the screen along `cameraYaw`.
 * Pressing D (`ix = +1`) strafes right (`cameraYaw + PI/2`).
 */
export function cameraRelativeMove(
  ix: number,
  iy: number,
  cameraYaw: number
): { x: number; y: number } {
  const forward = -iy; // W is iy = -1 -> forward = +1
  const right = ix;    // D is ix = +1 -> right = +1
  const cos = Math.cos(cameraYaw);
  const sin = Math.sin(cameraYaw);
  // Forward vector in 2D world: (cos, sin)
  // Right vector in 2D world (90 deg clockwise when +Y is South): (-sin, cos)
  const wx = cos * forward - sin * right;
  const wy = sin * forward + cos * right;
  const mag = Math.hypot(wx, wy);
  if (mag > 1) {
    return { x: wx / mag, y: wy / mag };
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

export function computeChaseCameraPose(params: {
  anchorX: number;
  anchorY: number;
  anchorElevation?: number;
  yaw: number;
  inVehicle: boolean;
  speedRatio: number; // 0..1
  preset: ViceCameraPreset;
  pitchOffset?: number; // radians, optional user vertical offset
}): ChaseCameraPose {
  const spec = PRESET_SPECS[params.preset] ?? PRESET_SPECS.chase_close;
  const speed = Math.max(0, Math.min(1, params.speedRatio));
  const elev = params.anchorElevation ?? 0;

  const baseDist = params.inVehicle
    ? spec.carDistance + speed * 32
    : spec.footDistance;
  const baseHeight = params.inVehicle
    ? spec.carHeight + speed * 10
    : spec.footHeight;
  const lookAhead = params.inVehicle
    ? spec.carLookAhead + speed * 36
    : spec.footLookAhead;
  const lookHeight = params.inVehicle ? spec.carLookHeight : spec.footLookHeight;
  const shoulder = params.inVehicle ? 0 : spec.footShoulderOffset;

  const pitchAdd = Math.max(-0.22, Math.min(0.45, params.pitchOffset ?? 0));
  const cos = Math.cos(params.yaw);
  const sin = Math.sin(params.yaw);
  // Right vector in (x, z) plane = (-sin, cos)
  const rightX = -sin;
  const rightZ = cos;

  const eyeX = params.anchorX - cos * baseDist + rightX * shoulder;
  const eyeZ = params.anchorY - sin * baseDist + rightZ * shoulder;
  const eyeY = Math.max(18, elev + baseHeight + baseDist * Math.sin(pitchAdd));

  const targetX = params.anchorX + cos * lookAhead + rightX * (shoulder * 0.45);
  const targetZ = params.anchorY + sin * lookAhead + rightZ * (shoulder * 0.45);
  const targetY = elev + lookHeight;

  const fov = spec.fov + (params.inVehicle ? speed * 7 : 0);

  return { eyeX, eyeY, eyeZ, targetX, targetY, targetZ, fov };
}

/**
 * Pulls the chase camera slightly inward / upward if the straight line from the anchor
 * to the camera eye passes inside a tall building footprint.
 */
export function resolveCameraBuildingCollision(
  anchorX: number,
  anchorY: number,
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  buildings: readonly BuildingRect[]
): { eyeX: number; eyeY: number; eyeZ: number } {
  let minT = 1;
  const dx = eyeX - anchorX;
  const dz = eyeZ - anchorY;
  const pad = 10;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const bTop = 76 + b.heightOffset * 4.2;
    if (eyeY > bTop + 16) continue;

    // Slab intersection in 2D XZ plane for segment t in [0.15, 1]
    const minX = b.x - pad;
    const maxX = b.x + b.w + pad;
    const minZ = b.y - pad;
    const maxZ = b.y + b.h + pad;

    let t0 = 0.15;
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
      minT = Math.max(0.32, t0 - 0.04);
    }
  }

  if (minT >= 0.999) {
    return { eyeX, eyeY, eyeZ };
  }

  const lift = (1 - minT) * 28;
  return {
    eyeX: anchorX + dx * minT,
    eyeY: eyeY + lift,
    eyeZ: anchorY + dz * minT,
  };
}

/**
 * Exponentially damps an angle in radians along the shortest arc.
 */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * (1 - Math.exp(-lambda * dt)));
}
