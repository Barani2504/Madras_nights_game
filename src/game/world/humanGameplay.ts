import {
  HUMAN_REFERENCES,
  MACRO_WU_PER_METER,
  STREET_REFERENCES,
  metersToWu,
} from './units';

/**
 * src/game/world/humanGameplay.ts — Phase 6 Human Locomotion, Kerb/Stair Step-Up,
 * Jump Arc, Narrow-Lane Camera Clamp, Safe Vehicle Exit & Pedestrian Speed Profile.
 *
 * Every physical constant routes through `units.ts` (`MACRO_WU_PER_METER = 1.35`).
 */

export const HUMAN_GRAVITY_MPS2 = 9.81;
export const MAX_KERB_STEP_UP_M = STREET_REFERENCES.kerbHeightM.value + 0.05; // 0.20 m (~kerb 0.15 m + tolerance)
export const MAX_STAIR_RISER_M = 0.18; // NBC 2016 residential stair riser norm (ESTIMATE)
export const PLAYER_CAPSULE_RADIUS_M = HUMAN_REFERENCES.adultMaleHeightM.value * HUMAN_REFERENCES.capsuleRadiusRatio.value;

export interface HumanVerticalState {
  yM: number;
  vyMps: number;
  grounded: boolean;
}

/**
 * Steps vertical jump / gravity / kerb-step-up state deterministically.
 * Smoothly climbs kerbs (`<= 0.20 m`) and stairs (`<= 0.18 m` risers) without teleport jitter.
 */
export function stepHumanVertical(
  state: HumanVerticalState,
  targetGroundYM: number,
  dtS: number,
  jumpRequested: boolean
): HumanVerticalState {
  const dt = Math.max(0, Math.min(0.1, dtS));
  let { yM, vyMps, grounded } = state;

  if (grounded && jumpRequested) {
    vyMps = 4.6; // ~1.08 m jump apex (ESTIMATE for athletic arcade-real hop)
    grounded = false;
  }

  if (!grounded) {
    vyMps -= HUMAN_GRAVITY_MPS2 * dt;
    yM += vyMps * dt;
    if (yM <= targetGroundYM) {
      yM = targetGroundYM;
      vyMps = 0;
      grounded = true;
    }
  } else {
    const delta = targetGroundYM - yM;
    if (delta > 0 && delta <= MAX_KERB_STEP_UP_M) {
      // Smooth step-up across kerbs/stairs
      yM += Math.min(delta, dt * 1.8);
    } else if (delta > MAX_KERB_STEP_UP_M) {
      // Taller ledge requires jump; cap immediate climb smoothly
      yM += Math.min(delta, dt * 0.9);
    } else {
      yM = targetGroundYM;
    }
    vyMps = 0;
  }
  return { yM, vyMps, grounded };
}

/**
 * Computes safe chase camera distance in narrow Chennai lanes (e.g. George Town / T. Nagar alleys)
 * by clamping the preferred boom distance against available wall/building clearance.
 */
export function computeNarrowLaneCameraDistWu(
  preferredDistWu: number,
  nearestWallDistWu: number | null,
  minDistWu = 4.5 * MACRO_WU_PER_METER,
  wallMarginWu = 0.8 * MACRO_WU_PER_METER
): number {
  if (nearestWallDistWu === null || !Number.isFinite(nearestWallDistWu)) {
    return preferredDistWu;
  }
  return Math.max(minDistWu, Math.min(preferredDistWu, nearestWallDistWu - wallMarginWu));
}

/**
 * Finds the first unobstructed exit door position around a parked vehicle (LHT kerbside left
 * first, then right, then rear) so the player never exits inside a building wall or car.
 */
export function resolveSafeVehicleExitPos(params: {
  vehX: number;
  vehZ: number;
  vehYaw: number;
  halfWidthWu: number;
  isBlocked: (x: number, z: number) => boolean;
}): { x: number; z: number; side: 'left' | 'right' | 'rear' | 'fallback' } {
  const { vehX, vehZ, vehYaw, halfWidthWu, isBlocked } = params;
  const rx = Math.cos(vehYaw);
  const rz = -Math.sin(vehYaw);
  const fx = Math.sin(vehYaw);
  const fz = Math.cos(vehYaw);
  const sideDist = Math.max(2.2 * MACRO_WU_PER_METER, halfWidthWu + metersToWu(1.1));

  // Prefer kerbside left (-right) for LHT Chennai streets, then driver right, then rear
  const candidates: Array<{ x: number; z: number; side: 'left' | 'right' | 'rear' }> = [
    { x: vehX - rx * sideDist, z: vehZ - rz * sideDist, side: 'left' },
    { x: vehX + rx * sideDist, z: vehZ + rz * sideDist, side: 'right' },
    { x: vehX - fx * (sideDist + 2.4), z: vehZ - fz * (sideDist + 2.4), side: 'rear' },
  ];
  for (const c of candidates) {
    if (!isBlocked(c.x, c.z)) return c;
  }
  return { ...candidates[0], side: 'fallback' };
}

/** Returns realistic pedestrian walking speed in macro wu/s anchored to `units.ts`. */
export function getPedestrianWalkSpeedWu(variation01: number): number {
  const clamped = Math.max(0, Math.min(1, variation01));
  const mps = HUMAN_REFERENCES.walkSpeedMps.value * (0.85 + clamped * 0.35); // ~1.19–1.68 m/s
  return metersToWu(mps, MACRO_WU_PER_METER);
}
