import { describe, expect, it } from 'vitest';
import {
  cameraRelativeMove,
  computeChaseCameraPose,
  cycleViceCameraPreset,
  dampAngle,
  MIN_CAMERA_GROUND_CLEARANCE,
  PRESET_SPECS,
  resolveCameraBuildingCollision,
  VICE_CAMERA_PRESETS,
} from '../render/viceCamera';
import { computeDynamicFov, computeOrganicCameraJitter } from '../render/cameraModes';
import { CURRENT_SETTINGS_VERSION, DEFAULT_SETTINGS, loadSettings, SETTINGS_KEY } from '../save';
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

describe('Phase 8: GTA Vice City 3D Third-Person Chase Camera', () => {
  it('maps camera-relative WASD input accurately across cardinal camera yaws (including zero-GC out param)', () => {
    // Facing East (yaw = 0): W (iy = -1) moves East (+1, 0), D (ix = +1) moves South (0, +1)
    const eastForward = cameraRelativeMove(0, -1, 0);
    expect(eastForward.x).toBeCloseTo(1, 5);
    expect(eastForward.y).toBeCloseTo(0, 5);

    const eastRight = cameraRelativeMove(1, 0, 0);
    expect(eastRight.x).toBeCloseTo(0, 5);
    expect(eastRight.y).toBeCloseTo(1, 5);

    // Facing South (yaw = +PI/2): W moves South (0, +1), D moves West (-1, 0)
    const southForward = cameraRelativeMove(0, -1, Math.PI / 2);
    expect(southForward.x).toBeCloseTo(0, 5);
    expect(southForward.y).toBeCloseTo(1, 5);

    const southRight = cameraRelativeMove(1, 0, Math.PI / 2);
    expect(southRight.x).toBeCloseTo(-1, 5);
    expect(southRight.y).toBeCloseTo(0, 5);

    // Diagonal input is clamped to unit magnitude and reuses caller-provided `out` object
    const scratch = { x: 0, y: 0 };
    const diag = cameraRelativeMove(1, -1, 0.7, scratch);
    expect(diag).toBe(scratch);
    expect(Math.hypot(diag.x, diag.y)).toBeLessThanOrEqual(1.0001);
  });

  it('frames chase_close behind Kai with 12-20 deg downward pitch, centered alignment, and 60-70 deg FOV', () => {
    const footPose = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0, // facing East (+X)
      inVehicle: false,
      speedRatio: 0,
      preset: 'chase_close',
    });

    // Behind Kai (-X), centered horizontally (Z = anchorY), above ground, looking ahead (+X)
    expect(footPose.eyeX).toBeLessThan(500);
    expect(footPose.eyeZ).toBeCloseTo(800, 5);
    expect(footPose.targetX).toBeGreaterThan(500);
    expect(footPose.eyeY).toBeGreaterThanOrEqual(MIN_CAMERA_GROUND_CLEARANCE);
    expect(footPose.eyeY).toBeGreaterThan(footPose.targetY);

    // Downward pitch angle must match the GTA Vice City 12-20 deg street perspective
    const horizDist = Math.hypot(
      footPose.targetX - footPose.eyeX,
      footPose.targetZ - footPose.eyeZ
    );
    const pitchDeg = (Math.atan2(footPose.eyeY - footPose.targetY, horizDist) * 180) / Math.PI;
    expect(pitchDeg).toBeGreaterThanOrEqual(12);
    expect(pitchDeg).toBeLessThanOrEqual(20);

    // Moderate perspective FOV (60-70 deg)
    expect(footPose.fov).toBeGreaterThanOrEqual(60);
    expect(footPose.fov).toBeLessThanOrEqual(70);
    expect(PRESET_SPECS.chase_close.footShoulderOffset).toBe(0);
  });

  it('places car camera further back and higher than foot camera and widens dynamic FOV with speed', () => {
    const footPose = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0,
      inVehicle: false,
      speedRatio: 0,
      preset: 'chase_close',
    });
    const slowCar = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0,
      inVehicle: true,
      speedRatio: 0,
      preset: 'chase_close',
    });
    const fastCar = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0,
      inVehicle: true,
      speedRatio: 1,
      preset: 'chase_close',
    });

    // Car camera is further back and higher than foot camera
    expect(500 - slowCar.eyeX).toBeGreaterThan(500 - footPose.eyeX);
    expect(slowCar.eyeY).toBeGreaterThan(footPose.eyeY);

    // High speed pulls the car camera further back and widens unified dynamic FOV
    expect(fastCar.eyeX).toBeLessThan(slowCar.eyeX);
    const slowFov = computeDynamicFov(slowCar.fov, true, 0, false, false);
    const fastFov = computeDynamicFov(fastCar.fov, true, 1, false, false);
    expect(fastFov).toBeGreaterThan(slowFov);

    // Reduced motion locks FOV and suppresses organic camera jitter
    const lockedFov = computeDynamicFov(fastCar.fov, true, 1, false, true);
    expect(lockedFov).toBe(fastCar.fov);
    const reducedJitter = computeOrganicCameraJitter(12.5, true, 1, true);
    expect(reducedJitter.x).toBe(0);
    expect(reducedJitter.y).toBe(0);
  });

  it('pulls the camera forward, lifts it on building collision, and clamps safely above ground', () => {
    const blocker: BuildingRect = {
      id: 'b_test_wall',
      x: 380,
      y: 740,
      w: 80,
      h: 120,
      wallColor: '#1b2b3b',
      roofColor: '#25394d',
      district: 'harbour_row',
      heightOffset: 16,
    };

    const scratch = { eyeX: 0, eyeY: 0, eyeZ: 0, pullbackT: 1 };
    const resolved = resolveCameraBuildingCollision(500, 800, 340, 36, 800, [blocker], scratch);
    expect(resolved).toBe(scratch);
    // Pulled closer toward anchorX = 500, lifted above initial eyeY = 36, pullbackT < 1
    expect(resolved.eyeX).toBeGreaterThan(340);
    expect(resolved.eyeX).toBeLessThan(500);
    expect(resolved.eyeY).toBeGreaterThan(36);
    expect(resolved.pullbackT).toBeLessThan(1);

    // No pull-in when clear, and ground clamp prevents negative / sub-asphalt camera Y
    const clear = resolveCameraBuildingCollision(500, 800, 340, 2, 800, []);
    expect(clear.eyeX).toBe(340);
    expect(clear.eyeY).toBeGreaterThanOrEqual(MIN_CAMERA_GROUND_CLEARANCE);
    expect(clear.pullbackT).toBe(1);
  });

  it('cycles seamlessly through all 4 Vice City camera presets and wraps around', () => {
    let current = VICE_CAMERA_PRESETS[0];
    const visited = new Set<string>([current]);
    for (let i = 0; i < VICE_CAMERA_PRESETS.length - 1; i++) {
      current = cycleViceCameraPreset(current);
      visited.add(current);
    }
    expect(visited.size).toBe(VICE_CAMERA_PRESETS.length);
    expect(cycleViceCameraPreset(current)).toBe(VICE_CAMERA_PRESETS[0]);
  });

  it('damps angles across the -PI / +PI wrap boundary along the shortest arc', () => {
    const next = dampAngle(Math.PI - 0.1, -Math.PI + 0.1, 10, 0.05);
    // Should step toward PI / -PI rather than sweeping back through 0
    expect(Math.abs(next)).toBeGreaterThan(2.9);
  });

  it('locks settings to 3D Vice City third-person view and migrates legacy 2D values', () => {
    expect(DEFAULT_SETTINGS.cameraMode).toBe('third_person');
    expect(DEFAULT_SETTINGS.cameraPreset).toBe('chase_close');

    const empty = loadSettings(makeMemoryStorage());
    expect(empty.cameraMode).toBe('third_person');
    expect(empty.cameraPreset).toBe('chase_close');

    const corrupted = loadSettings(
      makeMemoryStorage({
        [SETTINGS_KEY]: JSON.stringify({
          cameraMode: 'first_person_broken',
          cameraPreset: 'invalid_preset',
        }),
      })
    );
    expect(corrupted.cameraMode).toBe('third_person');
    expect(corrupted.cameraPreset).toBe('chase_close');

    // Any legacy stored top_down setting is unconditionally migrated to 3D third_person
    const legacyTopDown = loadSettings(
      makeMemoryStorage({
        [SETTINGS_KEY]: JSON.stringify({
          cameraMode: 'top_down',
          cameraPreset: 'cinematic_low',
        }),
      })
    );
    expect(legacyTopDown.settingsVersion).toBe(CURRENT_SETTINGS_VERSION);
    expect(legacyTopDown.cameraMode).toBe('third_person');
    expect(legacyTopDown.cameraPreset).toBe('cinematic_low');
  });
});
