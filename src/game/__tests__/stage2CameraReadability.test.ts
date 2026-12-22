import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CameraPropOccluder,
  CameraVehicleOccluder,
  computeNearLargeObjectAdjust,
  createCameraObstacleResult,
  createNearLargeObjectAdjust,
  getSharedCameraDitherUniforms,
  intersectSegmentPropCylinder,
  intersectSegmentVehicleObb,
  patchCameraDitherFade,
  resolveCameraObstacles,
  updateSharedCameraDitherUniforms,
} from '../render/cameraOcclusion';
import {
  computeChaseCameraPose,
  computePlayerScreenHeightRatio,
  PRESET_SPECS,
  SHOULDER_OFFSET_WU,
} from '../render/viceCamera';
import {
  computeCameraRollLean,
  computeDynamicFov,
  computeImpactShakeOffset,
  computeMovementLookAhead,
  createCameraSpring3D,
  resetCameraSpring3D,
  stepCameraSpring3D,
  stepSpringDamper1D,
} from '../render/cameraModes';
import { resolveQualityPreset } from '../render/qualityPresets';
import { DEFAULT_SETTINGS, loadSettings, SETTINGS_KEY } from '../save';
import type { BuildingRect } from '../types';

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, val);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe('Stage 2 Camera Readability — Multi-Occluder Collision & Dither-Clip Fade', () => {
  it('detects oriented vehicle OBB and tall prop cylinder intersections cleanly', () => {
    const parkedCar: CameraVehicleOccluder = {
      id: 42,
      x: 478,
      y: 0,
      z: 800,
      halfLength: 26,
      halfWidth: 13,
      height: 24,
      yaw: Math.PI / 2, // parked perpendicular across the camera sightline
    };

    // Sightline from player (500, 17, 800) to camera eye (455, 22, 800) cuts right through parkedCar
    const hitT = intersectSegmentVehicleObb(500, 17, 800, 455, 22, 800, parkedCar, 4.5);
    expect(hitT).toBeGreaterThan(0.08);
    expect(hitT).toBeLessThan(0.95);

    // Clear sightline far above car roof misses cleanly
    const clearT = intersectSegmentVehicleObb(500, 45, 800, 455, 50, 800, parkedCar, 4.5);
    expect(clearT).toBe(-1);

    const busStop: CameraPropOccluder = { x: 476, y: 0, z: 800, radius: 14, height: 24 };
    const propHit = intersectSegmentPropCylinder(500, 16, 800, 450, 20, 800, busStop, 4.0);
    expect(propHit).toBeGreaterThan(0.08);
    expect(propHit).toBeLessThan(0.95);

    const propMiss = intersectSegmentPropCylinder(500, 16, 840, 450, 20, 840, busStop, 4.0);
    expect(propMiss).toBe(-1);
  });

  it('evades a parked car blocking on-foot Kai by lifting or sliding sideways, and tracks remaining occluders for dither fade', () => {
    const blockingVan: CameraVehicleOccluder = {
      id: 7,
      x: 478,
      y: 0,
      z: 800,
      halfLength: 30,
      halfWidth: 15,
      height: 28,
      yaw: Math.PI / 2,
    };

    const scratch = createCameraObstacleResult();
    const resolved = resolveCameraObstacles(
      {
        anchorX: 500,
        anchorY: 800,
        anchorElevation: 0,
        eyeX: 455,
        eyeY: 26,
        eyeZ: 800,
        cameraYaw: 0,
        buildings: [],
        vehicles: [blockingVan],
        props: [],
        inVehicle: false,
      },
      scratch
    );

    expect(resolved).toBe(scratch);
    expect(resolved.hitDynamicOrProp).toBe(true);
    // Camera lifts over the van roof or slides laterally rather than leaving eye stuck inside the van
    expect(resolved.eyeY > 36 || Math.abs(resolved.sideSlide) > 10).toBe(true);
    expect(resolved.pullbackT).toBeGreaterThanOrEqual(0.36);

    // When boxed in on top and sides by a tall van + side buildings, remaining occluder ID is recorded for dither fade
    const wallLeft: BuildingRect = {
      id: 'w_l',
      x: 420,
      y: 720,
      w: 90,
      h: 65,
      wallColor: '#222',
      roofColor: '#333',
      district: 'george_town',
      heightOffset: 14,
    };
    const wallRight: BuildingRect = {
      id: 'w_r',
      x: 420,
      y: 815,
      w: 90,
      h: 65,
      wallColor: '#222',
      roofColor: '#333',
      district: 'george_town',
      heightOffset: 14,
    };
    const tallTruck: CameraVehicleOccluder = {
      id: 99,
      x: 486,
      y: 0,
      z: 800,
      halfLength: 22,
      halfWidth: 16,
      height: 75,
      yaw: 0,
    };
    const boxed = resolveCameraObstacles(
      {
        anchorX: 500,
        anchorY: 800,
        anchorElevation: 0,
        eyeX: 455,
        eyeY: 26,
        eyeZ: 800,
        cameraYaw: 0,
        buildings: [wallLeft, wallRight],
        vehicles: [tallTruck],
        props: [],
        inVehicle: false,
      },
      scratch
    );
    expect(boxed.hitDynamicOrProp).toBe(true);
    expect(boxed.occludedVehicleCount).toBeGreaterThanOrEqual(1);
    expect(boxed.occludedVehicleIds).toContain(99);
  });

  it('auto-adjusts camera height and lateral shoulder bias when standing next to large parked vehicles or walls', () => {
    const rightSideTruck: CameraVehicleOccluder = {
      id: 12,
      x: 500,
      y: 0,
      z: 822, // to the right of Kai when facing East (yaw = 0, right = +Z)
      halfLength: 26,
      halfWidth: 12,
      height: 26,
      yaw: 0,
    };

    const scratch = createNearLargeObjectAdjust();
    const adj = computeNearLargeObjectAdjust(500, 800, 0, [], [rightSideTruck], [], scratch);
    expect(adj).toBe(scratch);
    expect(adj.extraHeight).toBeGreaterThan(2);
    // Truck on right flank pushes shoulder bias negative (leftward) to open sightline
    expect(adj.shoulderBias).toBeLessThan(-1);

    const open = computeNearLargeObjectAdjust(500, 800, 0, [], [], [], scratch);
    expect(open.extraHeight).toBe(0);
    expect(open.shoulderBias).toBe(0);
  });

  it('gates GPU screen-door dither-clip fade by quality tier and updates shared uniforms cleanly', () => {
    expect(resolveQualityPreset('low', false, 4).cameraOcclusionFadeEnabled).toBe(false);
    expect(resolveQualityPreset('high', true, 8).cameraOcclusionFadeEnabled).toBe(false); // SoftGL
    expect(resolveQualityPreset('medium', false, 8).cameraOcclusionFadeEnabled).toBe(true);
    expect(resolveQualityPreset('high', false, 8).cameraOcclusionFadeEnabled).toBe(true);

    const mat = new THREE.MeshStandardMaterial({ color: 0x334455 });
    patchCameraDitherFade(mat);
    expect((mat.userData as { marinaCamDitherPatched?: boolean }).marinaCamDitherPatched).toBe(true);

    updateSharedCameraDitherUniforms(true, 455, 36, 800, 500, 16.5, 800, 14.5);
    const u = getSharedCameraDitherUniforms();
    expect(u.uCamFadeEnabled.value).toBe(1);
    expect(u.uCamEyePos.value.x).toBe(455);
    expect(u.uCamTargetPos.value.y).toBe(16.5);

    updateSharedCameraDitherUniforms(false, 0, 0, 0, 0, 0, 0);
    expect(u.uCamFadeEnabled.value).toBe(0);
    mat.dispose();
  });
});

describe('Stage 2 Camera Readability — Framing (35–45%), Shoulder Offset & Camera Feel', () => {
  it('frames on-foot Kai at 35–45% of screen height on default chase_close and applies configurable shoulder offset', () => {
    const spec = PRESET_SPECS.chase_close;
    const poseCenter = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0,
      inVehicle: false,
      speedRatio: 0,
      preset: 'chase_close',
    });

    // Kai athletic rig height = 25.5 wu (~1.89 m); camera-to-player-mid 3D distance
    const distToPlayer = Math.hypot(
      500 - poseCenter.eyeX,
      13 - poseCenter.eyeY,
      800 - poseCenter.eyeZ
    );
    const heightRatio = computePlayerScreenHeightRatio(25.5, distToPlayer, poseCenter.fov);
    expect(heightRatio).toBeGreaterThanOrEqual(0.35);
    expect(heightRatio).toBeLessThanOrEqual(0.45);
    expect(spec.footHeight).toBeGreaterThanOrEqual(35);

    // Configurable right / left shoulder offset shifts eye laterally along right vector (+Z / -Z for yaw=0)
    const poseRight = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0,
      inVehicle: false,
      speedRatio: 0,
      preset: 'chase_close',
      shoulderOffset: SHOULDER_OFFSET_WU.right,
    });
    const poseLeft = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0,
      inVehicle: false,
      speedRatio: 0,
      preset: 'chase_close',
      shoulderOffset: SHOULDER_OFFSET_WU.left,
    });
    expect(poseRight.eyeZ).toBeCloseTo(800 + SHOULDER_OFFSET_WU.right, 4);
    expect(poseLeft.eyeZ).toBeCloseTo(800 + SHOULDER_OFFSET_WU.left, 4);

    // Aim zoom pulls boom closer on foot
    const poseAim = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0,
      inVehicle: false,
      speedRatio: 0,
      preset: 'chase_close',
      shoulderOffset: SHOULDER_OFFSET_WU.right,
      aimBlend: 1,
    });
    expect(500 - poseAim.eyeX).toBeLessThan(500 - poseRight.eyeX);

    // Save/load backward compatibility for cameraShoulderOffset
    expect(DEFAULT_SETTINGS.cameraShoulderOffset).toBe('right');
    const migrated = loadSettings(makeMemoryStorage({ [SETTINGS_KEY]: JSON.stringify({ cameraMode: 'third_person' }) }));
    expect(migrated.cameraShoulderOffset).toBe('right');
    const customLeft = loadSettings(
      makeMemoryStorage({ [SETTINGS_KEY]: JSON.stringify({ cameraShoulderOffset: 'left' }) })
    );
    expect(customLeft.cameraShoulderOffset).toBe('left');
  });

  it('provides movement look-ahead, sprint/aim/vehicle FOV, roll lean, impact shake, and critically-damped spring follow while respecting reducedMotion', () => {
    // 1. Movement look-ahead leads into velocity direction without allocating when scratch is passed
    const leadScratch = { x: 0, z: 0 };
    const footLead = computeMovementLookAhead(180, 0, false, 210, leadScratch);
    expect(footLead).toBe(leadScratch);
    expect(footLead.x).toBeGreaterThan(8);
    expect(footLead.z).toBeCloseTo(0, 5);

    const carLead = computeMovementLookAhead(0, 320, true, 360, leadScratch);
    expect(carLead.z).toBeGreaterThan(footLead.x);

    // 2. Dynamic FOV: sprint > walk > aim zoom, and reducedMotion locks strictly to baseFov
    const baseFov = 62;
    const walkFov = computeDynamicFov(baseFov, false, 0.5, false, false, false);
    const sprintFov = computeDynamicFov(baseFov, false, 0.9, false, false, true);
    const aimFov = computeDynamicFov(baseFov, false, 0, true, false, false);
    const carFastFov = computeDynamicFov(baseFov, true, 1.0, false, false, false);
    expect(sprintFov).toBeGreaterThan(walkFov);
    expect(aimFov).toBeLessThan(baseFov);
    expect(carFastFov).toBeGreaterThan(sprintFov);
    expect(computeDynamicFov(baseFov, false, 1.0, false, true, true)).toBe(baseFov);
    expect(computeDynamicFov(baseFov, false, 0, true, true, false)).toBe(baseFov);

    // 3. Roll lean & trauma-squared impact shake strictly respect reducedMotion
    const turnLean = computeCameraRollLean(1.8, 0.9, false, true, false);
    expect(Math.abs(turnLean)).toBeGreaterThan(0.005);
    expect(Math.abs(turnLean)).toBeLessThanOrEqual(0.03);
    expect(computeCameraRollLean(1.8, 0.9, false, true, true)).toBe(0);

    const shakeScratch = { x: 0, y: 0, rollRad: 0 };
    const hitShake = computeImpactShakeOffset(1.23, 8, false, shakeScratch);
    expect(hitShake).toBe(shakeScratch);
    expect(Math.hypot(hitShake.x, hitShake.y)).toBeGreaterThan(0.5);
    const noShake = computeImpactShakeOffset(1.23, 8, true, shakeScratch);
    expect(noShake.x).toBe(0);
    expect(noShake.y).toBe(0);
    expect(noShake.rollRad).toBe(0);

    // 4. Critically-damped spring converges monotonically without overshoot
    const [val1, vel1] = stepSpringDamper1D(0, 0, 100, 12, 1 / 60);
    expect(val1).toBeGreaterThan(0);
    expect(val1).toBeLessThan(100);
    expect(vel1).toBeGreaterThan(0);

    const spring = createCameraSpring3D(0, 0, 0);
    for (let i = 0; i < 60; i++) {
      stepCameraSpring3D(spring, 100, 40, -60, 12, 1 / 60);
      expect(spring.x).toBeLessThanOrEqual(100.001);
      expect(spring.y).toBeLessThanOrEqual(40.001);
      expect(spring.z).toBeGreaterThanOrEqual(-60.001);
    }
    expect(spring.x).toBeCloseTo(100, 1);
    expect(spring.y).toBeCloseTo(40, 1);
    expect(spring.z).toBeCloseTo(-60, 1);

    resetCameraSpring3D(spring, 10, 20, 30);
    expect(spring.x).toBe(10);
    expect(spring.vx).toBe(0);
  });
});
