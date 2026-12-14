import * as THREE from 'three';
import type { BuildingRect } from '../types';
import {
  CameraCollisionResult,
  MIN_CAMERA_GROUND_CLEARANCE,
  resolveCameraBuildingCollision,
} from './viceCamera';

/**
 * cameraOcclusion.ts — Stage 2 Camera Readability System:
 *
 * 1. Multi-Occluder Ray/Sphere Collision & Avoidance (Buildings + Vehicles + Tall Props):
 *    - Tests the camera boom against parked/moving vehicles (oriented 3D bounding boxes)
 *      and tall static street props (bus stops, tea stalls, transformers, shade trees, lamp posts).
 *    - Evaluates smart evasions (lift over vehicle roof, sideways slide around occluder,
 *      or safe pull-in) so the on-foot player stays framed instead of disappearing behind cars.
 * 2. Near-Large-Object Auto-Adjust:
 *    - Detects nearby walls, trucks/buses/cars, and tall kiosks around the on-foot player
 *      and gently biases camera elevation + shoulder side away from the closest obstacle.
 * 3. GPU Screen-Door Dither-Clip Occlusion Fade (onBeforeCompile):
 *    - Patches vehicle & tall-prop PBR materials with a shared world-space sightline cylinder
 *      uniform block. Fragments strictly between the camera eye and Kai's torso smoothly
 *      dither-clip away using a crisp 4x4 Bayer screen-door pattern (zero transparent sort bugs,
 *      zero extra render passes, disabled on Low/Software-GL).
 *
 * Zero per-frame heap allocations in hot loops; 100% deterministic.
 */

export interface CameraVehicleOccluder {
  id: number;
  x: number;
  /** Base ground elevation of the vehicle (world Y). */
  y: number;
  /** World Z (2D sim Y). */
  z: number;
  halfLength: number;
  halfWidth: number;
  height: number;
  /** Heading in 2D sim radians (cos = +X, sin = +Z). */
  yaw: number;
}

export interface CameraPropOccluder {
  x: number;
  /** Base ground elevation of the prop (world Y). */
  y: number;
  /** World Z (2D sim Y). */
  z: number;
  radius: number;
  height: number;
}

export interface CameraObstacleResult {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  /** Fraction of original horizontal boom kept (1 = clear, 0.36..0.99 = pulled in). */
  pullbackT: number;
  /** Applied lateral evasion offset along camera right vector (wu). */
  sideSlide: number;
  /** Applied upward lift offset above desired eyeY (wu). */
  liftOffset: number;
  /** True when a vehicle or tall prop intersected the initial sightline. */
  hitDynamicOrProp: boolean;
  /** Count of vehicles intersecting the sightline written into `occludedVehicleIds`. */
  occludedVehicleCount: number;
  /** Reused scratch array of vehicle IDs currently between camera and player. */
  occludedVehicleIds: number[];
  /** Number of tall props currently between camera and player. */
  occludedPropCount: number;
}

export interface NearLargeObjectAdjust {
  /** Extra height lift (wu) when standing close to vehicles/walls/tall props. */
  extraHeight: number;
  /** Lateral shoulder bias (wu, negative = left, positive = right) pushing away from tight flank. */
  shoulderBias: number;
  /** 0..1 tightness factor for diagnostics. */
  tightness: number;
}

export interface CameraDitherUniforms {
  uCamFadeEnabled: { value: number };
  uCamEyePos: { value: THREE.Vector3 };
  uCamTargetPos: { value: THREE.Vector3 };
  uCamFadeRadius: { value: number };
}

export function createCameraObstacleResult(): CameraObstacleResult {
  return {
    eyeX: 0,
    eyeY: 0,
    eyeZ: 0,
    pullbackT: 1,
    sideSlide: 0,
    liftOffset: 0,
    hitDynamicOrProp: false,
    occludedVehicleCount: 0,
    occludedVehicleIds: [],
    occludedPropCount: 0,
  };
}

export function createNearLargeObjectAdjust(): NearLargeObjectAdjust {
  return {
    extraHeight: 0,
    shoulderBias: 0,
    tightness: 0,
  };
}

// Reusable module-scope scratch structs (zero per-frame allocations)
const _bldgScratch: CameraCollisionResult = { eyeX: 0, eyeY: 0, eyeZ: 0, pullbackT: 1 };
const _candidateBldgScratch: CameraCollisionResult = { eyeX: 0, eyeY: 0, eyeZ: 0, pullbackT: 1 };

/**
 * Tests a 3D line segment P(t) = A + t*(B - A), t in [tMin, tMax], against an oriented
 * vertical vehicle box (OBB in XZ, [y, y + height] in Y) inflated by `sphereRadius`.
 * Returns earliest entry `t` in [tMin, tMax], or -1 if no intersection.
 */
export function intersectSegmentVehicleObb(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  veh: CameraVehicleOccluder,
  sphereRadius: number,
  tMin = 0.08,
  tMax = 0.98
): number {
  const cos = Math.cos(veh.yaw);
  const sin = Math.sin(veh.yaw);

  // Transform segment endpoints into vehicle local space (local X = forward, local Z = right)
  const relAx = ax - veh.x;
  const relAz = az - veh.z;
  const lax = relAx * cos + relAz * sin;
  const laz = -relAx * sin + relAz * cos;

  const relBx = bx - veh.x;
  const relBz = bz - veh.z;
  const lbx = relBx * cos + relBz * sin;
  const lbz = -relBx * sin + relBz * cos;

  const dLx = lbx - lax;
  const dLy = by - ay;
  const dLz = lbz - laz;

  const hx = veh.halfLength + sphereRadius;
  const hz = veh.halfWidth + sphereRadius;
  const minY = veh.y - sphereRadius * 0.4;
  const maxY = veh.y + veh.height + sphereRadius;

  let t0 = tMin;
  let t1 = tMax;

  // X slab
  if (Math.abs(dLx) < 1e-6) {
    if (lax < -hx || lax > hx) return -1;
  } else {
    const inv = 1 / dLx;
    let tx1 = (-hx - lax) * inv;
    let tx2 = (hx - lax) * inv;
    if (tx1 > tx2) {
      const tmp = tx1;
      tx1 = tx2;
      tx2 = tmp;
    }
    t0 = Math.max(t0, tx1);
    t1 = Math.min(t1, tx2);
    if (t0 > t1) return -1;
  }

  // Z slab
  if (Math.abs(dLz) < 1e-6) {
    if (laz < -hz || laz > hz) return -1;
  } else {
    const inv = 1 / dLz;
    let tz1 = (-hz - laz) * inv;
    let tz2 = (hz - laz) * inv;
    if (tz1 > tz2) {
      const tmp = tz1;
      tz1 = tz2;
      tz2 = tmp;
    }
    t0 = Math.max(t0, tz1);
    t1 = Math.min(t1, tz2);
    if (t0 > t1) return -1;
  }

  // Y slab
  if (Math.abs(dLy) < 1e-6) {
    if (ay < minY || ay > maxY) return -1;
  } else {
    const inv = 1 / dLy;
    let ty1 = (minY - ay) * inv;
    let ty2 = (maxY - ay) * inv;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
    }
    t0 = Math.max(t0, ty1);
    t1 = Math.min(t1, ty2);
    if (t0 > t1) return -1;
  }

  return t0 <= t1 ? t0 : -1;
}

/**
 * Tests a 3D line segment P(t) = A + t*(B - A), t in [tMin, tMax], against a vertical
 * cylinder prop inflated by `sphereRadius`. Returns earliest hit `t` or -1.
 */
export function intersectSegmentPropCylinder(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  prop: CameraPropOccluder,
  sphereRadius: number,
  tMin = 0.08,
  tMax = 0.98
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const r = prop.radius + sphereRadius;
  const minY = prop.y - sphereRadius * 0.35;
  const maxY = prop.y + prop.height + sphereRadius;

  // Quick Y-range rejection
  const segMinY = ay < by ? ay : by;
  const segMaxY = ay > by ? ay : by;
  if (segMaxY < minY || segMinY > maxY) return -1;

  // 2D XZ ray-circle intersection
  const fx = ax - prop.x;
  const fz = az - prop.z;
  const a = dx * dx + dz * dz;
  if (a < 1e-6) {
    if (fx * fx + fz * fz <= r * r) {
      return ay >= minY && ay <= maxY ? tMin : -1;
    }
    return -1;
  }
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;

  const sqrtDisc = Math.sqrt(disc);
  const inv2a = 0.5 / a;
  let tc0 = (-b - sqrtDisc) * inv2a;
  let tc1 = (-b + sqrtDisc) * inv2a;
  if (tc0 > tc1) {
    const tmp = tc0;
    tc0 = tc1;
    tc1 = tmp;
  }

  let t0 = Math.max(tMin, tc0);
  let t1 = Math.min(tMax, tc1);
  if (t0 > t1) return -1;

  // Clip against Y slab
  if (Math.abs(dy) < 1e-6) {
    if (ay < minY || ay > maxY) return -1;
  } else {
    const inv = 1 / dy;
    let ty1 = (minY - ay) * inv;
    let ty2 = (maxY - ay) * inv;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
    }
    t0 = Math.max(t0, ty1);
    t1 = Math.min(t1, ty2);
    if (t0 > t1) return -1;
  }

  return t0 <= t1 ? t0 : -1;
}

/**
 * Evaluates whether a candidate eye position has a clear sightline from the player's
 * chest/head anchor to the eye across buildings, vehicles, and tall props.
 */
function countSightlineHits(
  anchorX: number,
  anchorMidY: number,
  anchorZ: number,
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  buildings: readonly BuildingRect[],
  vehicles: readonly CameraVehicleOccluder[],
  props: readonly CameraPropOccluder[],
  sphereRadius: number,
  minGroundY: number
): number {
  let hits = 0;
  const bRes = resolveCameraBuildingCollision(
    anchorX,
    anchorZ,
    eyeX,
    eyeY,
    eyeZ,
    buildings,
    _candidateBldgScratch,
    minGroundY
  );
  if (bRes.pullbackT < 0.995) hits += 3;

  for (let i = 0; i < vehicles.length; i++) {
    const t = intersectSegmentVehicleObb(
      anchorX,
      anchorMidY,
      anchorZ,
      eyeX,
      eyeY,
      eyeZ,
      vehicles[i],
      sphereRadius
    );
    if (t >= 0) hits += 2;
  }
  for (let i = 0; i < props.length; i++) {
    const t = intersectSegmentPropCylinder(
      anchorX,
      anchorMidY,
      anchorZ,
      eyeX,
      eyeY,
      eyeZ,
      props[i],
      sphereRadius * 0.85
    );
    if (t >= 0) hits += 1;
  }
  return hits;
}

/**
 * Full multi-occluder camera collision resolver:
 *  1. Pulls in for solid building facades via `resolveCameraBuildingCollision`.
 *  2. Tests the boom against nearby vehicles (OBB) and tall props (cylinders).
 *  3. If a vehicle or prop blocks the player, prefers lifting above the roof/hood or
 *     sliding sideways along the camera right vector so the player remains framed at
 *     comfortable size; only pulls in closely when boxed in on all sides.
 *  4. Records any remaining vehicles/props intersecting the final sightline so the
 *     GPU dither-clip shader smoothly fades them instead of letting them block Kai.
 */
export function resolveCameraObstacles(
  params: {
    anchorX: number;
    anchorY: number;
    anchorElevation: number;
    eyeX: number;
    eyeY: number;
    eyeZ: number;
    cameraYaw: number;
    buildings: readonly BuildingRect[];
    vehicles: readonly CameraVehicleOccluder[];
    props: readonly CameraPropOccluder[];
    minGroundY?: number;
    sphereRadius?: number;
    inVehicle?: boolean;
  },
  out?: CameraObstacleResult
): CameraObstacleResult {
  const res = out ?? createCameraObstacleResult();
  const minGround = Math.max(MIN_CAMERA_GROUND_CLEARANCE, params.minGroundY ?? MIN_CAMERA_GROUND_CLEARANCE);
  const sphereR = params.sphereRadius ?? 5.5;
  const anchorMidY = params.anchorElevation + (params.inVehicle ? 15 : 17);

  // Step 1: Hard building collision pull-in
  const bldg = resolveCameraBuildingCollision(
    params.anchorX,
    params.anchorY,
    params.eyeX,
    params.eyeY,
    params.eyeZ,
    params.buildings,
    _bldgScratch,
    minGround
  );

  let bestX = bldg.eyeX;
  let bestY = bldg.eyeY;
  let bestZ = bldg.eyeZ;
  let bestPullT = bldg.pullbackT;
  let appliedSide = 0;
  let appliedLift = Math.max(0, bldg.eyeY - params.eyeY);

  // Step 2: Check vehicles & tall props on the post-building boom
  let earliestObstacleT = 1;
  let tallestOccludingTop = 0;
  let hitObstacle = false;

  for (let i = 0; i < params.vehicles.length; i++) {
    const v = params.vehicles[i];
    const t = intersectSegmentVehicleObb(
      params.anchorX,
      anchorMidY,
      params.anchorY,
      bestX,
      bestY,
      bestZ,
      v,
      sphereR
    );
    if (t >= 0) {
      hitObstacle = true;
      if (t < earliestObstacleT) earliestObstacleT = t;
      const vTop = v.y + v.height;
      if (vTop > tallestOccludingTop) tallestOccludingTop = vTop;
    }
  }

  for (let i = 0; i < params.props.length; i++) {
    const p = params.props[i];
    const t = intersectSegmentPropCylinder(
      params.anchorX,
      anchorMidY,
      params.anchorY,
      bestX,
      bestY,
      bestZ,
      p,
      sphereR * 0.85
    );
    if (t >= 0) {
      hitObstacle = true;
      if (t < earliestObstacleT) earliestObstacleT = t;
      const pTop = p.y + p.height;
      if (pTop > tallestOccludingTop) tallestOccludingTop = pTop;
    }
  }

  // Step 3: Smart Evasion (lift over parked car roof, or slide sideways, or safe pull-in)
  if (hitObstacle && !params.inVehicle) {
    const rightX = -Math.sin(params.cameraYaw);
    const rightZ = Math.cos(params.cameraYaw);

    // Candidate A: Lift camera above the blocking vehicle / prop roof (+14..26 wu)
    const neededLift = Math.max(14, Math.min(28, tallestOccludingTop + 12 - bestY));
    const liftY = Math.max(minGround, bestY + neededLift);
    const liftHits = countSightlineHits(
      params.anchorX,
      anchorMidY,
      params.anchorY,
      bestX,
      liftY,
      bestZ,
      params.buildings,
      params.vehicles,
      params.props,
      sphereR * 0.9,
      minGround
    );

    // Candidate B: Slide right (+18 wu) with modest lift (+8 wu)
    const slideDist = 18;
    const rx = bestX + rightX * slideDist;
    const rz = bestZ + rightZ * slideDist;
    const ry = Math.max(minGround, bestY + 8);
    const rightHits = countSightlineHits(
      params.anchorX,
      anchorMidY,
      params.anchorY,
      rx,
      ry,
      rz,
      params.buildings,
      params.vehicles,
      params.props,
      sphereR * 0.9,
      minGround
    );

    // Candidate C: Slide left (-18 wu) with modest lift (+8 wu)
    const lx = bestX - rightX * slideDist;
    const lz = bestZ - rightZ * slideDist;
    const ly = Math.max(minGround, bestY + 8);
    const leftHits = countSightlineHits(
      params.anchorX,
      anchorMidY,
      params.anchorY,
      lx,
      ly,
      lz,
      params.buildings,
      params.vehicles,
      params.props,
      sphereR * 0.9,
      minGround
    );

    if (liftHits === 0) {
      bestY = liftY;
      appliedLift = Math.max(0, bestY - params.eyeY);
    } else if (rightHits === 0) {
      bestX = rx;
      bestY = ry;
      bestZ = rz;
      appliedSide = slideDist;
      appliedLift = Math.max(0, bestY - params.eyeY);
    } else if (leftHits === 0) {
      bestX = lx;
      bestY = ly;
      bestZ = lz;
      appliedSide = -slideDist;
      appliedLift = Math.max(0, bestY - params.eyeY);
    } else {
      // Boxed in: pick lowest-hit evasion + gentle pull-in (never closer than 0.42 boom)
      const pullT = Math.max(0.42, Math.min(bestPullT, earliestObstacleT - 0.04));
      if (rightHits < liftHits && rightHits <= leftHits) {
        bestX = params.anchorX + (rx - params.anchorX) * Math.max(0.7, pullT);
        bestZ = params.anchorY + (rz - params.anchorY) * Math.max(0.7, pullT);
        bestY = Math.max(minGround, ry + 6);
        appliedSide = slideDist * Math.max(0.7, pullT);
      } else if (leftHits < liftHits) {
        bestX = params.anchorX + (lx - params.anchorX) * Math.max(0.7, pullT);
        bestZ = params.anchorY + (lz - params.anchorY) * Math.max(0.7, pullT);
        bestY = Math.max(minGround, ly + 6);
        appliedSide = -slideDist * Math.max(0.7, pullT);
      } else {
        bestX = params.anchorX + (bestX - params.anchorX) * pullT;
        bestZ = params.anchorY + (bestZ - params.anchorY) * pullT;
        bestY = Math.max(minGround, bestY + Math.min(22, (1 - pullT) * 26 + 8));
        bestPullT = pullT;
      }
      appliedLift = Math.max(0, bestY - params.eyeY);
    }
  } else if (hitObstacle && params.inVehicle) {
    // While driving, lift gently above blocking traffic/arches instead of jarring side slides
    bestY = Math.max(minGround, bestY + 10);
    appliedLift = Math.max(0, bestY - params.eyeY);
  }

  // Step 4: Record any vehicles / props still overlapping the final sightline (for dither-clip fade)
  let occVehCount = 0;
  for (let i = 0; i < params.vehicles.length; i++) {
    const v = params.vehicles[i];
    const t = intersectSegmentVehicleObb(
      params.anchorX,
      anchorMidY,
      params.anchorY,
      bestX,
      bestY,
      bestZ,
      v,
      sphereR * 1.15
    );
    if (t >= 0) {
      res.occludedVehicleIds[occVehCount++] = v.id;
    }
  }
  res.occludedVehicleIds.length = occVehCount;

  let occPropCount = 0;
  for (let i = 0; i < params.props.length; i++) {
    const t = intersectSegmentPropCylinder(
      params.anchorX,
      anchorMidY,
      params.anchorY,
      bestX,
      bestY,
      bestZ,
      params.props[i],
      sphereR * 1.1
    );
    if (t >= 0) occPropCount++;
  }

  res.eyeX = bestX;
  res.eyeY = Math.max(minGround, bestY);
  res.eyeZ = bestZ;
  res.pullbackT = bestPullT;
  res.sideSlide = appliedSide;
  res.liftOffset = appliedLift;
  res.hitDynamicOrProp = hitObstacle;
  res.occludedVehicleCount = occVehCount;
  res.occludedPropCount = occPropCount;
  return res;
}

/**
 * Auto-adjusts on-foot camera height and shoulder bias when Kai stands close to large
 * objects (parked cars, trucks, bus stops, or alley walls), preventing cramped framing.
 */
export function computeNearLargeObjectAdjust(
  anchorX: number,
  anchorZ: number,
  cameraYaw: number,
  buildings: readonly BuildingRect[],
  vehicles: readonly CameraVehicleOccluder[],
  props: readonly CameraPropOccluder[],
  out?: NearLargeObjectAdjust
): NearLargeObjectAdjust {
  const res = out ?? createNearLargeObjectAdjust();
  const rightX = -Math.sin(cameraYaw);
  const rightZ = Math.cos(cameraYaw);

  let maxProximity = 0;
  let leftPressure = 0;
  let rightPressure = 0;

  // Check nearby vehicles within 68 wu
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (v.height < 14) continue;
    const dx = v.x - anchorX;
    const dz = v.z - anchorZ;
    const effR = Math.max(v.halfLength, v.halfWidth);
    const dist = Math.hypot(dx, dz) - effR;
    if (dist < 46) {
      const p = Math.max(0, Math.min(1, (46 - dist) / 46));
      if (p > maxProximity) maxProximity = p;
      const sideDot = dx * rightX + dz * rightZ;
      if (sideDot >= 0) rightPressure += p;
      else leftPressure += p;
    }
  }

  // Check nearby buildings within 42 wu
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const cx = Math.max(b.x, Math.min(anchorX, b.x + b.w));
    const cz = Math.max(b.y, Math.min(anchorZ, b.y + b.h));
    const dx = cx - anchorX;
    const dz = cz - anchorZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 42) {
      const p = Math.max(0, Math.min(1, (42 - dist) / 42));
      if (p * 0.85 > maxProximity) maxProximity = p * 0.85;
      const sideDot = dx * rightX + dz * rightZ;
      if (sideDot >= 0) rightPressure += p * 0.9;
      else leftPressure += p * 0.9;
    }
  }

  // Check tall static props (height >= 16 wu) within 38 wu
  for (let i = 0; i < props.length; i++) {
    const pr = props[i];
    if (pr.height < 16) continue;
    const dx = pr.x - anchorX;
    const dz = pr.z - anchorZ;
    const dist = Math.hypot(dx, dz) - pr.radius;
    if (dist < 38) {
      const p = Math.max(0, Math.min(1, (38 - dist) / 38)) * 0.7;
      if (p > maxProximity) maxProximity = p;
      const sideDot = dx * rightX + dz * rightZ;
      if (sideDot >= 0) rightPressure += p * 0.7;
      else leftPressure += p * 0.7;
    }
  }

  // Push shoulder away from the tighter flank (positive rightPressure -> shift left [-])
  const netLateral = Math.max(-1, Math.min(1, leftPressure - rightPressure));
  res.extraHeight = maxProximity * 9.5;
  res.shoulderBias = netLateral * 6.5;
  res.tightness = maxProximity;
  return res;
}

// ============================================================================
// GPU SCREEN-DOOR DITHER-CLIP OCCLUSION FADE (shared uniform block + patcher)
// ============================================================================

const SHARED_DITHER_UNIFORMS: CameraDitherUniforms = {
  uCamFadeEnabled: { value: 0 },
  uCamEyePos: { value: new THREE.Vector3() },
  uCamTargetPos: { value: new THREE.Vector3() },
  uCamFadeRadius: { value: 14.5 },
};

export function getSharedCameraDitherUniforms(): CameraDitherUniforms {
  return SHARED_DITHER_UNIFORMS;
}

export function updateSharedCameraDitherUniforms(
  enabled: boolean,
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  radius = 14.5
): void {
  SHARED_DITHER_UNIFORMS.uCamFadeEnabled.value = enabled ? 1 : 0;
  if (!enabled) return;
  SHARED_DITHER_UNIFORMS.uCamEyePos.value.set(eyeX, eyeY, eyeZ);
  SHARED_DITHER_UNIFORMS.uCamTargetPos.value.set(targetX, targetY, targetZ);
  SHARED_DITHER_UNIFORMS.uCamFadeRadius.value = radius;
}

const DITHER_FADE_VERT_HEADER = `
varying vec3 vCamFadeWorldPos;
`;

const DITHER_FADE_VERT_BODY = `
#include <project_vertex>
#ifdef USE_INSTANCING
  vCamFadeWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vCamFadeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
`;

const DITHER_FADE_FRAG_HEADER = `
uniform float uCamFadeEnabled;
uniform vec3 uCamEyePos;
uniform vec3 uCamTargetPos;
uniform float uCamFadeRadius;
varying vec3 vCamFadeWorldPos;

float marinaCamBayer4x4(vec2 p) {
  int x = int(mod(floor(p.x), 4.0));
  int y = int(mod(floor(p.y), 4.0));
  int idx = y * 4 + x;
  if (idx == 0) return 0.0625;
  if (idx == 1) return 0.5625;
  if (idx == 2) return 0.1875;
  if (idx == 3) return 0.6875;
  if (idx == 4) return 0.8125;
  if (idx == 5) return 0.3125;
  if (idx == 6) return 0.9375;
  if (idx == 7) return 0.4375;
  if (idx == 8) return 0.2500;
  if (idx == 9) return 0.7500;
  if (idx == 10) return 0.1250;
  if (idx == 11) return 0.6250;
  if (idx == 12) return 1.0000;
  if (idx == 13) return 0.5000;
  if (idx == 14) return 0.8750;
  return 0.3750;
}
`;

const DITHER_FADE_FRAG_BODY = `
#include <clipping_planes_fragment>
if (uCamFadeEnabled > 0.5) {
  vec3 camSeg = uCamTargetPos - uCamEyePos;
  float camSegLenSq = max(1.0, dot(camSeg, camSeg));
  float camT = dot(vCamFadeWorldPos - uCamEyePos, camSeg) / camSegLenSq;
  if (camT > 0.04 && camT < 0.88) {
    vec3 closestPt = uCamEyePos + camSeg * camT;
    float radialDist = length(vCamFadeWorldPos - closestPt);
    float endSoft = smoothstep(0.04, 0.16, camT) * (1.0 - smoothstep(0.72, 0.88, camT));
    float radialSoft = 1.0 - smoothstep(uCamFadeRadius * 0.35, uCamFadeRadius, radialDist);
    float fadeAlpha = clamp(radialSoft * endSoft * 0.84, 0.0, 0.84);
    if (fadeAlpha > 0.02 && fadeAlpha > marinaCamBayer4x4(gl_FragCoord.xy)) {
      discard;
    }
  }
}
`;

/**
 * Patches a Standard/Physical Three.js material (including InstancedMesh materials)
 * with screen-door Bayer dither-clip occlusion fading when between the camera and player.
 * Preserves any existing `onBeforeCompile` hook (e.g., wind sway or CSM shaders).
 */
export function patchCameraDitherFade(material: THREE.Material): void {
  if ((material.userData as { marinaCamDitherPatched?: boolean }).marinaCamDitherPatched) {
    return;
  }
  (material.userData as { marinaCamDitherPatched?: boolean }).marinaCamDitherPatched = true;

  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : material.type;
    return `${base}_camdither_v1`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile(shader, renderer);
    }
    shader.uniforms.uCamFadeEnabled = SHARED_DITHER_UNIFORMS.uCamFadeEnabled;
    shader.uniforms.uCamEyePos = SHARED_DITHER_UNIFORMS.uCamEyePos;
    shader.uniforms.uCamTargetPos = SHARED_DITHER_UNIFORMS.uCamTargetPos;
    shader.uniforms.uCamFadeRadius = SHARED_DITHER_UNIFORMS.uCamFadeRadius;

    if (!shader.vertexShader.includes('vCamFadeWorldPos')) {
      shader.vertexShader = `${DITHER_FADE_VERT_HEADER}\n${shader.vertexShader}`.replace(
        '#include <project_vertex>',
        DITHER_FADE_VERT_BODY
      );
    }
    if (!shader.fragmentShader.includes('marinaCamBayer4x4')) {
      shader.fragmentShader = `${DITHER_FADE_FRAG_HEADER}\n${shader.fragmentShader}`.replace(
        '#include <clipping_planes_fragment>',
        DITHER_FADE_FRAG_BODY
      );
    }
  };
  material.needsUpdate = true;
}
