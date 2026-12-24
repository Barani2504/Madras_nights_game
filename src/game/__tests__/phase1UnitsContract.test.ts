import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CORE_WU_PER_METER,
  HUMAN_REFERENCES,
  MACRO_WU_PER_METER,
  STREET_REFERENCES,
  VEHICLE_HEIGHT_REFERENCES,
  WU_PER_METER,
  createHumanMetrics,
  kmhToMps,
  kmhToWuPerSec,
  metersToWu,
  mpsToWuPerSec,
  wuToMeters,
} from '../world/units';
import { createDebugScaleMarker } from '../debug/scaleDebugTools';

describe('Phase 1 — Canonical Units Contract (units.ts)', () => {
  it('anchors macro (1.35 wu/m) and core (13.5 wu/m) scale consistently with worldCoords', () => {
    expect(MACRO_WU_PER_METER).toBe(1.35);
    expect(CORE_WU_PER_METER).toBe(WU_PER_METER);
    expect(CORE_WU_PER_METER).toBe(13.5);
    expect(CORE_WU_PER_METER / MACRO_WU_PER_METER).toBeCloseTo(10, 6);

    expect(wuToMeters(metersToWu(12.5))).toBeCloseTo(12.5, 6);
    expect(wuToMeters(metersToWu(12.5, CORE_WU_PER_METER), CORE_WU_PER_METER)).toBeCloseTo(12.5, 6);
    expect(kmhToMps(36)).toBeCloseTo(10, 6);
    expect(mpsToWuPerSec(10)).toBeCloseTo(13.5, 6);
    expect(kmhToWuPerSec(36)).toBeCloseTo(13.5, 6);
  });

  it('labels every reference dimension with an explicit source or ESTIMATE tag', () => {
    const allRefs = [
      ...Object.values(HUMAN_REFERENCES),
      ...Object.values(STREET_REFERENCES),
      ...Object.values(VEHICLE_HEIGHT_REFERENCES),
    ];
    for (const dim of allRefs) {
      expect(dim.value).toBeGreaterThan(0);
      expect(dim.source.trim().length).toBeGreaterThan(10);
      if (dim.isEstimate) {
        expect(dim.source.toUpperCase()).toContain('ESTIMATE');
      }
    }
  });

  it('maintains sane proportions across male, female, and child human metrics', () => {
    const male = createHumanMetrics(HUMAN_REFERENCES.adultMaleHeightM.value);
    const female = createHumanMetrics(HUMAN_REFERENCES.adultFemaleHeightM.value);
    const child = createHumanMetrics(HUMAN_REFERENCES.childHeightM.value);

    expect(male.heightM).toBeCloseTo(1.65, 3);
    expect(male.heightWu).toBeCloseTo(1.65 * 1.35, 4);
    expect(female.heightM).toBeCloseTo(1.53, 3);
    expect(child.heightM).toBeCloseTo(1.2, 3);

    expect(male.eyeHeightM).toBeLessThan(male.heightM);
    expect(male.eyeHeightM).toBeGreaterThan(male.heightM * 0.88);
    expect(male.capsuleRadiusM).toBeGreaterThan(0.2);
    expect(male.capsuleRadiusM).toBeLessThan(0.45);
    expect(male.walkSpeedWuPerSec).toBeLessThan(male.jogSpeedWuPerSec);
    expect(male.jogSpeedWuPerSec).toBeLessThan(male.sprintSpeedWuPerSec);
  });

  it('keeps doors, floors, kerbs, footpaths, lanes, platforms, and vehicles proportionate to a 1.65 m adult', () => {
    const maleH = HUMAN_REFERENCES.adultMaleHeightM.value;
    expect(STREET_REFERENCES.doorHeightM.value).toBeGreaterThan(maleH);
    expect(STREET_REFERENCES.residentialFloorM.value).toBeGreaterThan(STREET_REFERENCES.doorHeightM.value);
    expect(STREET_REFERENCES.shopGroundFloorM.value).toBeGreaterThan(STREET_REFERENCES.residentialFloorM.value);

    expect(STREET_REFERENCES.compoundWallMinM.value).toBeGreaterThanOrEqual(1.5);
    expect(STREET_REFERENCES.compoundWallMaxM.value).toBeLessThanOrEqual(1.8);
    expect(STREET_REFERENCES.kerbHeightM.value).toBeCloseTo(0.15, 3);
    expect(STREET_REFERENCES.minFootpathWidthM.value).toBeGreaterThanOrEqual(1.8);
    expect(STREET_REFERENCES.trafficLaneMinM.value).toBeGreaterThanOrEqual(3.0);
    expect(STREET_REFERENCES.trafficLaneMaxM.value).toBeLessThanOrEqual(3.5);

    expect(STREET_REFERENCES.suburbanPlatformHeightM.value).toBeGreaterThan(0.7);
    expect(STREET_REFERENCES.suburbanPlatformHeightM.value).toBeLessThan(1.0);
    expect(STREET_REFERENCES.metroPlatformHeightM.value).toBeGreaterThan(STREET_REFERENCES.suburbanPlatformHeightM.value);

    expect(VEHICLE_HEIGHT_REFERENCES.motorcycleM.value).toBeLessThan(maleH);
    expect(VEHICLE_HEIGHT_REFERENCES.sedanM.value).toBeLessThan(maleH);
    expect(VEHICLE_HEIGHT_REFERENCES.autoRickshawM.value).toBeGreaterThan(maleH);
    expect(VEHICLE_HEIGHT_REFERENCES.cityBusM.value).toBeGreaterThan(STREET_REFERENCES.doorHeightM.value);
  });

  it('builds a grounded 1.65 m debug scale marker and 5.0 m metric ruler at exact macro world units', () => {
    const marker = createDebugScaleMarker({ wuPerMeter: MACRO_WU_PER_METER, rulerHeightMeters: 5.0 });
    marker.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(marker);

    expect(marker.userData.referenceHeightM).toBe(1.65);
    expect(marker.userData.rulerHeightM).toBe(5.0);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.05);
    expect(box.max.y).toBeCloseTo(5.0 * MACRO_WU_PER_METER, 1);
  });
});
