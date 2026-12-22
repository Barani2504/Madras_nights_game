import { describe, expect, it } from 'vitest';
import {
  frontSetbackMeters,
  fsiForRoadWidth,
  layoutStreetMinWidth,
  maxBuildingHeightMeters,
  sideRearSetbackMeters,
  specialUseMinRoadWidth,
} from '../world/tncdbrRules';
import {
  CHENNAI_TALL_BUILDINGS,
  getTallBuildingsForPeriod,
} from '../world/chennaiPeriodData';
import { buildExtrudedOsmBuildings } from '../world/chennaiBuildings';
import type { OsmBuildingFootprint, OsmRoadPolyline } from '../world/chennaiGeoLoader';

describe('TNCDBR Rules & Period-Aware Chennai Skyline (1987 vs 2026)', () => {
  it('enforces road-width max building heights for 1987 and 2026', () => {
    expect(maxBuildingHeightMeters(8, '1987')).toBeLessThanOrEqual(12);
    expect(maxBuildingHeightMeters(11, '1987')).toBeLessThanOrEqual(12);
    expect(maxBuildingHeightMeters(15, '1987')).toBe(15);
    expect(maxBuildingHeightMeters(15, '2026')).toBe(19.5);
    expect(maxBuildingHeightMeters(20, '1987')).toBeLessThanOrEqual(19.5);
    expect(maxBuildingHeightMeters(40, '1987')).toBe(54);
    expect(maxBuildingHeightMeters(40, '2026')).toBeGreaterThanOrEqual(172);
  });

  it('computes front and side/rear setbacks matching the TNCDBR table', () => {
    expect(frontSetbackMeters(8)).toBe(1.5);
    expect(frontSetbackMeters(12)).toBe(3.0);
    expect(frontSetbackMeters(20)).toBe(4.5);
    expect(frontSetbackMeters(36)).toBe(6.0);

    expect(sideRearSetbackMeters(7)).toBe(1.0);
    expect(sideRearSetbackMeters(10)).toBe(1.5);
    expect(sideRearSetbackMeters(14)).toBe(2.5);
    expect(sideRearSetbackMeters(18)).toBe(3.0);
    expect(sideRearSetbackMeters(25)).toBe(7.0);
    expect(sideRearSetbackMeters(36)).toBe(8.0);
    expect(sideRearSetbackMeters(180)).toBe(20.0);
  });

  it('computes FSI, special-use minimum road widths, and layout street widths', () => {
    expect(fsiForRoadWidth(12)).toBe(2.0);
    expect(fsiForRoadWidth(15)).toBe(2.5);
    expect(fsiForRoadWidth(18)).toBe(3.25);

    expect(specialUseMinRoadWidth('single_screen_cinema')).toBe(12);
    expect(specialUseMinRoadWidth('kalyana_mandapam')).toBe(15);
    expect(specialUseMinRoadWidth('star_hotel')).toBe(18);
    expect(specialUseMinRoadWidth('multiplex')).toBe(18);
    expect(specialUseMinRoadWidth('mall')).toBe(18);

    expect(layoutStreetMinWidth(90)).toBe(7.2);
    expect(layoutStreetMinWidth(180)).toBe(10.0);
    expect(layoutStreetMinWidth(320)).toBe(12.0);
  });

  it('caps 1987 skyline at 54 m (LIC Building) with zero 100 m+ towers', () => {
    const t1987 = getTallBuildingsForPeriod('1987');
    expect(t1987.length).toBeGreaterThanOrEqual(1);
    expect(t1987.some((b) => b.id === 'lic_building' && b.heightM === 54)).toBe(true);
    expect(t1987.every((b) => b.heightM <= 54)).toBe(true);
    expect(t1987.some((b) => b.heightM >= 100)).toBe(false);
  });

  it('includes 172 m Highliving Tower-H and 130 m TCS Signature Tower in 2026', () => {
    const t2026 = getTallBuildingsForPeriod('2026');
    expect(t2026.length).toBe(CHENNAI_TALL_BUILDINGS.length);
    expect(t2026.some((b) => b.name.includes('Highliving District Tower-H') && b.heightM === 172)).toBe(true);
    expect(t2026.some((b) => b.name.includes('TCS Signature Tower') && b.heightM === 130)).toBe(true);
    expect(t2026.some((b) => b.id === 'bollineni_zion' && b.heightM === 108)).toBe(true);
    expect(t2026.some((b) => b.id === 'brigade_icon' && b.heightM === 88 && b.status === 'under_construction')).toBe(true);
    expect(t2026.some((b) => b.id === 'ampa_hilife_taj' && b.heightM === 101)).toBe(true);
    expect(t2026.some((b) => b.id === 'radiance_eternity' && b.heightM === 78.5)).toBe(true);
    expect(t2026.some((b) => b.id === 'casagrand_massimo' && b.heightM === 72.45)).toBe(true);
    expect(t2026.some((b) => b.id === 'asv_alwarpet' && b.heightM === 80)).toBe(true);
    expect(t2026.some((b) => b.id === 'asta_rk_salai' && b.heightM === 91.95)).toBe(true);
    expect(t2026.some((b) => b.id === 'lic_building' && b.heightM === 54)).toBe(true);
    expect(t2026.some((b) => b.id === 'hyatt_regency' && b.heightM === 71)).toBe(true);
  });

  it('flags tncdbrCapApplied when OSM building height exceeds TNCDBR cap', () => {
    const tallFp: OsmBuildingFootprint = {
      centroidX: 0,
      centroidZ: 0,
      heightMeters: 120,
      levels: 35,
      isCore: true,
      pointCount: 4,
      points: new Float32Array([-10, -10, 10, -10, 10, 10, -10, 10]),
    };
    const narrowRd: OsmRoadPolyline = {
      roadClass: 'local',
      widthMeters: 8,
      oneway: false,
      name: 'Narrow Street',
      pointCount: 2,
      points: new Float32Array([-30, 0, 30, 0]),
    };
    const [b1987] = buildExtrudedOsmBuildings([tallFp], 1.35, [narrowRd], '1987');
    expect(b1987.tncdbrCapApplied).toBe(true);
    expect(b1987.heightWu).toBeLessThanOrEqual(12 * 1.35 + 0.01);
  });
});
