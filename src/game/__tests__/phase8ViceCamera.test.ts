import { describe, expect, it } from 'vitest';
import {
  cameraRelativeMove,
  computeChaseCameraPose,
  cycleViceCameraPreset,
  dampAngle,
  resolveCameraBuildingCollision,
  VICE_CAMERA_PRESETS,
} from '../render/viceCamera';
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

describe('Phase 8: GTA Vice City 3D Third-Person Chase Camera', () => {
  it('maps camera-relative WASD input accurately across cardinal camera yaws', () => {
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

    // Diagonal input is clamped to unit magnitude
    const diag = cameraRelativeMove(1, -1, 0.7);
    expect(Math.hypot(diag.x, diag.y)).toBeLessThanOrEqual(1.0001);
  });

  it('places chase camera behind the player/vehicle and expands FOV at high vehicle speeds', () => {
    const footPose = computeChaseCameraPose({
      anchorX: 500,
      anchorY: 800,
      yaw: 0, // facing East
      inVehicle: false,
      speedRatio: 0,
      preset: 'chase_close',
    });

    // Camera eye should be West (behind) of anchor, looking East (ahead) of anchor
    expect(footPose.eyeX).toBeLessThan(500);
    expect(footPose.targetX).toBeGreaterThan(500);
    expect(footPose.eyeY).toBeGreaterThan(footPose.targetY);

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

    // High speed pulls camera further back and widens dynamic FOV
    expect(fastCar.eyeX).toBeLessThan(slowCar.eyeX);
    expect(fastCar.fov).toBeGreaterThan(slowCar.fov);
  });

  it('pulls the camera forward and lifts it when a building occludes the camera boom', () => {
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

    const resolved = resolveCameraBuildingCollision(500, 800, 340, 48, 800, [blocker]);
    // Pulled closer toward anchorX = 500 and lifted above initial eyeY = 48
    expect(resolved.eyeX).toBeGreaterThan(340);
    expect(resolved.eyeX).toBeLessThan(500);
    expect(resolved.eyeY).toBeGreaterThan(48);

    // No pull-in when clear
    const clear = resolveCameraBuildingCollision(500, 800, 340, 48, 800, []);
    expect(clear.eyeX).toBe(340);
    expect(clear.eyeY).toBe(48);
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

  it('defaults settings to 3D Vice City third-person view and sanitizes invalid persisted values', () => {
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

    const validTopDown = loadSettings(
      makeMemoryStorage({
        [SETTINGS_KEY]: JSON.stringify({
          cameraMode: 'top_down',
          cameraPreset: 'cinematic_low',
        }),
      })
    );
    expect(validTopDown.cameraMode).toBe('top_down');
    expect(validTopDown.cameraPreset).toBe('cinematic_low');
  });
});
