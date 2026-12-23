import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE_POPULATION_CAPS,
  PEDESTRIAN_AND_TRAFFIC_RULES,
  ZONE_LIVING_PROFILES,
  crowdMultiplierAtHour,
  getTransitScheduleState,
  resolveEntityLodState,
} from '../world/livingCity';
import {
  CHENNAI_INTERIOR_CELLS,
  type ChennaiInteriorKind as InteriorKind,
  getChennaiInteriorByKind as getInteriorByKind,
} from '../world/chennaiInteriors';

describe('Stage 5 — Living-City Depth per Zone, Adaptive Caps, Schedules & 8 Interior Cells', () => {
  it('models authentic 24-hour crowd curves across Z0..Z7 and 1987 vs 2026 OMR', () => {
    expect(ZONE_LIVING_PROFILES.length).toBe(8);
    // Marina Promenade (Z2) peaks at sunrise/evening, quiet at 02:00
    expect(crowdMultiplierAtHour(2, 17, '1987')).toBeGreaterThan(crowdMultiplierAtHour(2, 2, '1987'));
    expect(crowdMultiplierAtHour(2, 6, '1987')).toBeGreaterThan(crowdMultiplierAtHour(2, 12, '1987'));
    // George Town traders (Z1) surge at dawn (07:00)
    expect(crowdMultiplierAtHour(1, 7, '1987')).toBeGreaterThan(crowdMultiplierAtHour(1, 22, '1987'));
    // OMR IT Corridor (Z6) is quiet in 1987 and busy in 2026 office hours
    expect(crowdMultiplierAtHour(6, 9, '2026')).toBeGreaterThan(crowdMultiplierAtHour(6, 9, '1987') * 2.5);
  });

  it('scales adaptive NPC/vehicle caps cleanly by quality tier and enforces distance LOD', () => {
    expect(ADAPTIVE_POPULATION_CAPS.low.maxNpcs).toBeLessThan(ADAPTIVE_POPULATION_CAPS.medium.maxNpcs);
    expect(ADAPTIVE_POPULATION_CAPS.medium.maxNpcs).toBeLessThan(ADAPTIVE_POPULATION_CAPS.high.maxNpcs);
    expect(resolveEntityLodState(80, 'low')).toBe('full_ai');
    expect(resolveEntityLodState(200, 'low')).toBe('simple');
    expect(resolveEntityLodState(500, 'low')).toBe('despawn');
    expect(PEDESTRIAN_AND_TRAFFIC_RULES.leftHandTraffic).toBe(true);
    expect(PEDESTRIAN_AND_TRAFFIC_RULES.expectedOsmFootpathCount).toBe(1007);
  });

  it('runs suburban rail in both eras and gates CMRL Metro schedule strictly to 2026', () => {
    expect(getTransitScheduleState('suburban_rail', 9, 15, '1987').active).toBe(true);
    expect(getTransitScheduleState('suburban_rail', 2, 0, '1987').active).toBe(false);
    expect(getTransitScheduleState('metro', 9, 15, '1987').active).toBe(false);
    expect(getTransitScheduleState('metro', 9, 15, '2026').active).toBe(true);
    expect(getTransitScheduleState('metro', 9, 15, '2026').headwayMin).toBeLessThan(
      getTransitScheduleState('metro', 14, 15, '2026').headwayMin
    );
  });

  it('defines all 8 required interior cells with valid dimensions and interactive hooks', () => {
    expect(CHENNAI_INTERIOR_CELLS.length).toBe(8);
    const required: InteriorKind[] = [
      'garage',
      'tea_shop',
      'cinema_lobby',
      'police_station',
      'hospital',
      'gym',
      'barber',
      'clothing_store',
    ];
    for (const kind of required) {
      const cell = getInteriorByKind(kind);
      expect(cell).toBeDefined();
      expect(cell.roomSizeM.w).toBeGreaterThan(0);
      expect(cell.roomSizeM.d).toBeGreaterThan(0);
      expect(cell.roomSizeM.h).toBeGreaterThan(0);
      expect(cell.interactiveIds.length).toBeGreaterThanOrEqual(1);
      expect(cell.exteriorLat).toBeGreaterThanOrEqual(12.8);
      expect(cell.exteriorLon).toBeGreaterThanOrEqual(80.05);
    }
  });
});
