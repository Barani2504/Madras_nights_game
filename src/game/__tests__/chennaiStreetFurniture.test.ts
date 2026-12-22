import { describe, expect, it } from 'vitest';
import {
  CHENNAI_DIRECTION_SIGNS,
  buildDirectionSignPlacements,
  generateSidewalkTreePits,
  generateStreetLampsAlongRoad,
  lampSpacingMetersForRoadClass,
} from '../world/chennaiStreetFurniture';

describe('Chennai Street Furniture, Grounding & Bilingual Direction Signs', () => {
  it('places >= 20 grounded cobra-head lamps per 1 km of BRR / arterial corridor', () => {
    const wuPerM = 1.35;
    const road1km = {
      name: 'Anna Salai BRR',
      roadClass: 'collector' as const,
      widthMeters: 16,
      pointCount: 2,
      points: new Float32Array([0, 0, 1000 * wuPerM, 0]),
    };

    expect(lampSpacingMetersForRoadClass('arterial')).toBe(30);
    expect(lampSpacingMetersForRoadClass('collector')).toBe(40);
    expect(lampSpacingMetersForRoadClass('local')).toBe(50);

    const lamps = generateStreetLampsAlongRoad(road1km, wuPerM, 0);
    expect(lamps.length).toBeGreaterThanOrEqual(20);
    expect(lamps.every((l) => Math.abs(l.y) <= 0.1)).toBe(true);
    // Every lamp strictly outside carriageway half-width
    expect(lamps.every((l) => Math.abs(l.z) > 8 * wuPerM)).toBe(true);
  });

  it('places zero floating trees and keeps every sidewalk tree pit outside asphalt', () => {
    const wuPerM = 1.35;
    const road500m = {
      name: 'Kamarajar Salai',
      roadClass: 'arterial' as const,
      widthMeters: 24,
      pointCount: 2,
      points: new Float32Array([0, 0, 0, 500 * wuPerM]),
    };
    const pits = generateSidewalkTreePits(road500m, wuPerM, 'coconut_palm');
    expect(pits.length).toBeGreaterThanOrEqual(15);
    expect(pits.every((p) => Math.abs(p.y) <= 0.5)).toBe(true);
    expect(pits.every((p) => Math.abs(p.x) > 12 * wuPerM)).toBe(true);
  });

  it('includes all 5 bilingual English + Tamil major-junction direction signs grounded at y=0', () => {
    const signs = buildDirectionSignPlacements(1.35);
    expect(signs.length).toBe(5);
    const enLabels = CHENNAI_DIRECTION_SIGNS.map((s) => s.labelEn);
    expect(enLabels).toEqual(['T. NAGAR', 'MYLAPORE', 'EGMORE', 'GUINDY', 'OMR']);
    expect(signs.every((s) => s.labelTa.length > 0 && Math.abs(s.y) <= 0.1)).toBe(true);
  });
});
