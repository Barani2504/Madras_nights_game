import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import type { BuildingRect } from '../types';
import type { CameraState, PlayerState, VehicleEntity, WorldCollision } from '../simTypes';
import { SpatialHashGrid } from '../spatialGrid';
import { ThreeModelFactory } from '../render/threeModels';
import {
  computeAckermannWheelSteer,
  computeWheelAngularStep,
  VehicleSuspensionController,
} from '../render/vehicleRig';
import {
  computeMaxFrontSteerRad,
  VehiclePhysicsSystem,
  type VehiclePhysicsHooks,
} from '../systems/vehiclePhysics';

function makeOpenCollision(): WorldCollision {
  return {
    buildingGrid: new SpatialHashGrid<BuildingRect>(256),
    collidesBuilding: () => false,
    isBlockedForFoot: () => false,
    isBlockedForVehicle: () => false,
    isBlockedForBoat: () => false,
    findSafeSpotNear: (x, y) => ({ x, y }),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 1000,
    y: 1000,
    prevX: 1000,
    prevY: 1000,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: 1,
    walkCycle: 0,
    ...overrides,
  };
}

function makeVehicle(overrides: Partial<VehicleEntity> = {}): VehicleEntity {
  return {
    id: 1,
    kind: 'sports_coupe',
    x: 1000,
    y: 1000,
    prevX: 1000,
    prevY: 1000,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 120,
    maxHp: 120,
    isTraffic: false,
    isPolice: false,
    driverIsPlayer: true,
    airTimer: 0,
    sirenPhase: 0,
    aiLaneDir: 0,
    aiTurnCooldown: 0,
    hitFlash: 0,
    steerAngle: 0,
    handbrakeActive: false,
    wheelSlip: 0,
    burnoutSpin: 1,
    poppedWobblePhase: 0,
    ...overrides,
  };
}

function makeCamera(): CameraState {
  return { x: 1000, y: 1000, prevX: 1000, prevY: 1000, shake: 0, demoTime: 0 };
}

function makeDummyShadowTex(): THREE.CanvasTexture {
  return new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement);
}

function makeHooks(
  driveInput: { throttle: number; steer: number; handbrake: boolean }
): VehiclePhysicsHooks {
  return {
    isKeyHeld: () => false,
    getDriveInput: () => driveInput,
    onCrashAudio: vi.fn(),
    onHitstop: vi.fn(),
    onAddSkid: vi.fn(),
    onSpawnParticle: vi.fn(),
    onSpawnBurst: vi.fn(),
    onDamageNpc: vi.fn(),
    onAddWantedHeat: vi.fn(),
    onReportCrime: vi.fn(),
  };
}

describe('Vehicle Tyres Physics & 3D Wheel Rigging', () => {
  it('builds a clean 3-node wheel hierarchy so tyres roll purely around the horizontal Z axle', () => {
    const factory = new ThreeModelFactory(makeDummyShadowTex());
    const rig = factory.createVehicle('sports_coupe', false, 11);

    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);

    for (const spinPivot of rig.wheels) {
      // Spin pivot has zero X rotation so rotation.z rolls forward cleanly (never coin-tumbling!)
      expect(spinPivot.rotation.x).toBe(0);
      expect(typeof spinPivot.userData.wheelRadius).toBe('number');
      expect(spinPivot.parent).not.toBeNull();
      expect(spinPivot.parent!.userData.baseY).toBeCloseTo(
        spinPivot.userData.wheelRadius as number,
        4
      );
      // Child tyre mesh holds the static PI/2 X alignment
      const tyreMesh = spinPivot.children[0];
      expect(tyreMesh.rotation.x).toBeCloseTo(Math.PI / 2, 5);
    }

    const susp = new VehicleSuspensionController();
    susp.applyToRig(1, rig, 120, 0, 1, false, false, 1.0, 0, 0.05, {
      steerAngle: 0,
      handbrakeActive: false,
      tiresPopped: false,
      burnoutSpin: 1,
    });

    for (const spinPivot of rig.wheels) {
      const r = spinPivot.userData.wheelRadius as number;
      expect(spinPivot.rotation.z).toBeCloseTo(-(120 * 0.05) / r, 4);
      expect(spinPivot.rotation.x).toBe(0);
    }

    factory.dispose();
  });

  it('computes radius-matched wheel angular steps, rear handbrake lock, and burnout spin', () => {
    const dt = 0.1;
    const speed = 112;
    // Larger radius rolls fewer radians for the same road speed (zero slip)
    const smallStep = computeWheelAngularStep(speed, 4.0, dt, true, false, 1);
    const largeStep = computeWheelAngularStep(speed, 8.0, dt, true, false, 1);
    expect(smallStep).toBeCloseTo((speed * dt) / 4.0, 5);
    expect(largeStep).toBeCloseTo(smallStep * 0.5, 5);

    // Handbrake locks rear wheels to 0 while front wheels keep rolling
    expect(computeWheelAngularStep(speed, 5.6, dt, false, true, 1)).toBe(0);
    expect(computeWheelAngularStep(speed, 5.6, dt, true, true, 1)).toBeGreaterThan(0);

    // Burnout multiplies driven rear wheel spin without inflating front wheel rolling speed
    const rearBurnout = computeWheelAngularStep(speed, 5.6, dt, false, false, 2.2);
    const frontBurnout = computeWheelAngularStep(speed, 5.6, dt, true, false, 2.2);
    expect(rearBurnout).toBeCloseTo(frontBurnout * 2.2, 5);
  });

  it('applies true Ackermann steering geometry (inner wheel turns sharper than outer)', () => {
    // Right turn (Three.js yaw < 0): right wheel (+1) is inside, left wheel (-1) is outside
    const rightTurnInner = computeAckermannWheelSteer(-0.3, 1);
    const rightTurnOuter = computeAckermannWheelSteer(-0.3, -1);
    expect(Math.abs(rightTurnInner)).toBeGreaterThan(Math.abs(rightTurnOuter));
    expect(rightTurnInner).toBeLessThan(0);
    expect(rightTurnOuter).toBeLessThan(0);

    // Left turn (Three.js yaw > 0): left wheel (-1) is inside, right wheel (+1) is outside
    const leftTurnInner = computeAckermannWheelSteer(0.3, -1);
    const leftTurnOuter = computeAckermannWheelSteer(0.3, 1);
    expect(Math.abs(leftTurnInner)).toBeGreaterThan(Math.abs(leftTurnOuter));

    // Center wheel (scooter / auto-rickshaw) tracks exact base angle
    expect(computeAckermannWheelSteer(0.3, 0)).toBeCloseTo(0.3, 5);
  });

  it('reduces maximum front-wheel lock smoothly as speed increases', () => {
    const lowSpeedLock = computeMaxFrontSteerRad(0, 320);
    const midSpeedLock = computeMaxFrontSteerRad(160, 320);
    const topSpeedLock = computeMaxFrontSteerRad(320, 320);
    expect(lowSpeedLock).toBeCloseTo(0.52, 3);
    expect(midSpeedLock).toBeLessThan(lowSpeedLock);
    expect(topSpeedLock).toBeCloseTo(0.26, 3);
  });

  it('turns front wheels while stationary or reversing and brakes smoothly before engaging reverse', () => {
    const physics = new VehiclePhysicsSystem(new SeededRng(5), makeOpenCollision());
    const player = makePlayer();
    const cam = makeCamera();
    const v = makeVehicle({ vx: 0, vy: 0 });

    // Stationary steering right -> steerAngle turns positive even at 0 speed!
    const steerRightHooks = makeHooks({ throttle: 0, steer: 1, handbrake: false });
    for (let i = 0; i < 15; i++) {
      physics.update(1 / 60, player, cam, 0, [v], [], steerRightHooks, i / 60);
    }
    expect(v.steerAngle).toBeGreaterThan(0.35);

    // Moving forward fast then holding S/Down -> hydraulic brakes decelerate to 0 without snapping straight into reverse
    v.vx = 180;
    v.vy = 0;
    const brakeHooks = makeHooks({ throttle: -1, steer: 0, handbrake: false });
    physics.update(1 / 60, player, cam, 0, [v], [], brakeHooks, 1.0);
    expect(v.vx).toBeLessThan(180);
    expect(v.vx).toBeGreaterThan(0);

    // Once stopped, holding S/Down engages reverse smoothly and steering right keeps steerAngle > 0
    v.vx = 0;
    const reverseSteerHooks = makeHooks({ throttle: -1, steer: 1, handbrake: false });
    for (let i = 0; i < 20; i++) {
      physics.update(1 / 60, player, cam, 0, [v], [], reverseSteerHooks, 2 + i / 60);
    }
    expect(v.vx).toBeLessThan(-10);
    expect(v.steerAngle).toBeGreaterThan(0.3);
  });

  it('wobbles popped civilian tyres independently of sirenPhase and keeps all 4 deflated tyres grounded', () => {
    const physics = new VehiclePhysicsSystem(new SeededRng(9), makeOpenCollision());
    const player = makePlayer();
    const cam = makeCamera();
    const v = makeVehicle({ isPolice: false, sirenPhase: 0, vx: 140, tiresPopped: true });
    const hooks = makeHooks({ throttle: 1, steer: 0, handbrake: false });

    for (let i = 0; i < 15; i++) {
      physics.update(1 / 60, player, cam, 0, [v], [], hooks, i / 60);
    }
    expect(v.sirenPhase).toBe(0);
    expect(v.poppedWobblePhase).toBeGreaterThan(0.5);

    // Dry road drifting/popped tyres must NOT emit cyan rain water spray (#a5f3fc)
    const particleCalls = (hooks.onSpawnParticle as ReturnType<typeof vi.fn>).mock.calls;
    for (const call of particleCalls) {
      expect(call[5]).not.toBe('#a5f3fc');
    }

    // Visual deflation lowers ALL 4 wheel mount pivots (front AND rear) to exact road contact height
    const factory = new ThreeModelFactory(makeDummyShadowTex());
    const rig = factory.createVehicle('rusty_sedan', false, 3);
    const susp = new VehicleSuspensionController();

    susp.applyToRig(1, rig, 100, 0, 1, false, false, 1.0, 0, 0.05, {
      steerAngle: 0,
      handbrakeActive: false,
      tiresPopped: true,
    });
    for (const spinPivot of rig.wheels) {
      const mount = spinPivot.parent!;
      const baseY = mount.userData.baseY as number;
      expect(mount.scale.y).toBeCloseTo(0.84, 3);
      expect(mount.position.y).toBeCloseTo(baseY * 0.84, 3);
    }

    // Repairing tyres restores all 4 wheels cleanly
    susp.applyToRig(1, rig, 100, 0, 1, false, false, 1.1, 0, 0.05, {
      steerAngle: 0,
      handbrakeActive: false,
      tiresPopped: false,
    });
    for (const spinPivot of rig.wheels) {
      const mount = spinPivot.parent!;
      const baseY = mount.userData.baseY as number;
      expect(mount.scale.y).toBe(1);
      expect(mount.position.y).toBeCloseTo(baseY, 3);
      expect(spinPivot.rotation.x).toBe(0);
    }

    factory.dispose();
  });
});
