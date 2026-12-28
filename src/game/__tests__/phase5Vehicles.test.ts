import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_VEHICLE_SPEC_LIST,
  VEHICLE_SPECS,
  computeSuspensionOffsetM,
  computeTwoWheelerLeanRad,
  wheelAngularVelocityRadPerSec,
} from '../world/vehicleSpecs';

describe('Phase 5 — Canonical Vehicle Specs, Handling Physics & GLB Source Integrity', () => {
  it('defines all 16 required vehicle types with LHT drive side and explicit source provenance', () => {
    const requiredIds = [
      'mtc_bus',
      'auto_rickshaw',
      'hatchback',
      'sedan',
      'suv',
      'scooter',
      'motorcycle',
      'police_harley',
      'porsche_992',
      'alfa_stradale',
      'van',
      'lorry',
      'emu',
      'metro_train',
      'helicopter',
      'aeroplane',
    ];
    expect(ALL_VEHICLE_SPEC_LIST.map((v) => v.id).sort()).toEqual([...requiredIds].sort());

    for (const v of ALL_VEHICLE_SPEC_LIST) {
      expect(v.lengthM).toBeGreaterThan(1.5);
      expect(v.widthM).toBeGreaterThan(0.6);
      expect(v.heightM).toBeGreaterThan(0.9);
      expect(v.wheelbaseM).toBeGreaterThan(1.0);
      expect(v.wheelRadiusM).toBeGreaterThan(0.15);
      expect(v.massKg).toBeGreaterThan(100);
      expect(v.powerKw).toBeGreaterThan(5);
      expect(v.topSpeedKmh).toBeGreaterThan(50);
      expect(v.accelMps2).toBeGreaterThan(0.5);
      expect(v.brakeMps2).toBeGreaterThan(0.5);
      expect(v.turningCircleM).toBeGreaterThan(3);
      expect(v.seats).toBeGreaterThanOrEqual(1);
      expect(v.doorPositionsLocal.length).toBeGreaterThanOrEqual(1);
      expect(v.soundProfile.length).toBeGreaterThan(3);
      expect(v.driveSide).toBe('LHT');
      expect(v.source.length).toBeGreaterThan(10);
    }
  });

  it('matches Porsche 992 Carrera nominal dimensions (~4.52 x 1.85 x 1.30 m)', () => {
    const p = VEHICLE_SPECS.porsche_992;
    expect(p.lengthM).toBeCloseTo(4.52, 1);
    expect(p.widthM).toBeCloseTo(1.85, 1);
    expect(p.heightM).toBeCloseTo(1.3, 1);
  });

  it('differentiates handling clearly between vehicle categories', () => {
    expect(VEHICLE_SPECS.porsche_992.accelMps2).toBeGreaterThan(VEHICLE_SPECS.sedan.accelMps2 * 1.8);
    expect(VEHICLE_SPECS.sedan.accelMps2).toBeGreaterThan(VEHICLE_SPECS.mtc_bus.accelMps2 * 1.8);
    expect(VEHICLE_SPECS.mtc_bus.turningCircleM).toBeGreaterThan(VEHICLE_SPECS.hatchback.turningCircleM * 1.8);
    expect(VEHICLE_SPECS.auto_rickshaw.turningCircleM).toBeLessThan(VEHICLE_SPECS.hatchback.turningCircleM);
    expect(VEHICLE_SPECS.motorcycle.canLean).toBe(true);
    expect(VEHICLE_SPECS.scooter.canLean).toBe(true);
    expect(VEHICLE_SPECS.sedan.canLean).toBe(false);
    expect(VEHICLE_SPECS.helicopter.hasRotorOrProp).toBe(true);
    expect(VEHICLE_SPECS.aeroplane.hasRotorOrProp).toBe(true);
  });

  it('computes consistent wheel angular velocity, two-wheeler lean, and suspension offset', () => {
    const w = wheelAngularVelocityRadPerSec(10, 0.34);
    expect(w).toBeCloseTo(10 / 0.34, 4);

    const leanRight = computeTwoWheelerLeanRad(12, 0.08, 1.38);
    expect(leanRight).toBeGreaterThan(0);
    expect(leanRight).toBeLessThanOrEqual((38 * Math.PI) / 180 + 1e-6);

    const leanLeft = computeTwoWheelerLeanRad(12, -0.08, 1.38);
    expect(leanLeft).toBeCloseTo(-leanRight, 6);

    expect(computeSuspensionOffsetM(3500, 35000)).toBeCloseTo(0.1, 4);
    expect(computeSuspensionOffsetM(20000, 35000)).toBe(0.12);
  });

  it('keeps vehicle GLB winding fixed and DoubleSide removed from opaque body panels in source', () => {
    const auditPath = path.join(process.cwd(), 'reports', 'phase5_vehicle_glb_audit.json');
    expect(fs.existsSync(auditPath)).toBe(true);
    const audit = JSON.parse(fs.readFileSync(auditPath, 'utf-8'));
    const porsche = audit.vehicles.find((v: { file: string }) => v.file === 'veh_porsche_992_lod0.glb');
    expect(porsche).toBeDefined();
    expect(porsche.flippedPct).toBeLessThan(5.0);
    expect(porsche.nodes).toContain('wheel_FL');
    expect(porsche.nodes).toContain('wheel_FR');
    expect(porsche.nodes).toContain('wheel_RL');
    expect(porsche.nodes).toContain('wheel_RR');

    const src = fs.readFileSync(path.join(process.cwd(), 'src/game/render/chennaiCustomModels.ts'), 'utf-8');
    expect(src).toContain('std.side = THREE.FrontSide;');
  });
});
