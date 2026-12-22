import { describe, expect, it } from 'vitest';
import {
  CHENNAI_MAJOR_CORRIDORS,
  CHENNAI_TALL_BUILDINGS,
  DEFAULT_CHENNAI_PERIOD,
  GCC_ROAD_INVENTORY,
  computeGccRoadGapStats,
  computeHighRiseAllRoundSetbackM,
  computeTncdbrEnvelope,
  getMajorCorridorsForPeriod,
  getTallBuildingsForPeriod,
} from '../world/chennaiPeriodData';
import {
  CHENNAI_METRO_LINES,
  getMetroNetworkForPeriod,
  getOperationalMetroLines,
  getUnderConstructionMetroLines,
} from '../world/chennaiMetroData';
import { buildExtrudedOsmBuildings } from '../world/chennaiBuildings';
import type { OsmBuildingFootprint, OsmRoadPolyline } from '../world/chennaiGeoLoader';

describe('Greater Chennai Period Toggle (1987 vs 2026), GCC Inventory, TNCDBR & Metro', () => {
  it('defaults to historically authentic 1987 Madras period', () => {
    expect(DEFAULT_CHENNAI_PERIOD).toBe('1987');
  });

  it('matches official GCC municipal road inventory and OSM gap stats', () => {
    expect(GCC_ROAD_INVENTORY.busRouteRoads + GCC_ROAD_INVENTORY.interiorRoads).toBe(
      GCC_ROAD_INVENTORY.totalMunicipalRoads
    );
    expect(GCC_ROAD_INVENTORY.totalMunicipalRoads).toBe(36_466);
    expect(GCC_ROAD_INVENTORY.totalLengthKm).toBeCloseTo(6_072.45, 2);

    const gap = computeGccRoadGapStats(23_258);
    expect(gap.missingInteriorStreets).toBe(13_208);
    expect(gap.recommendedLayoutWidthM(100)).toBe(7.2);
    expect(gap.recommendedLayoutWidthM(180)).toBe(10.0);
    expect(gap.recommendedLayoutWidthM(320)).toBe(12.0);
  });

  it('includes all 14 PDF major arterials, radials, bypass & ORR with real widths', () => {
    expect(CHENNAI_MAJOR_CORRIDORS.length).toBe(14);
    const byId = new Map(CHENNAI_MAJOR_CORRIDORS.map((c) => [c.id, c]));
    expect(byId.get('chennai_orr')?.widthMeters).toBe(122);
    expect(byId.get('pallavaram_thoraipakkam')?.widthMeters).toBe(61);
    expect(byId.get('chennai_bypass')?.widthMeters).toBe(42);
    expect(byId.get('omr_it_expressway')?.widthMeters).toBe(36);
    expect(byId.get('gwt_nh4')?.widthMeters).toBe(28);

    const c1987 = getMajorCorridorsForPeriod('1987');
    const c2026 = getMajorCorridorsForPeriod('2026');
    expect(c1987.length).toBeLessThan(c2026.length);
    expect(c1987.some((c) => c.id === 'chennai_orr')).toBe(false);
    expect(c1987.some((c) => c.id === 'omr_it_expressway')).toBe(false);
    expect(c1987.some((c) => c.id === 'anna_salai_nh45')).toBe(true);
  });

  it('computes TNCDBR 2019 (2026 norms) road-width height, setback, and FSI rules accurately', () => {
    expect(computeTncdbrEnvelope(7, '1987')).toMatchObject({
      frontSetbackM: 1.5,
      maxHeightM: 12,
      maxFloors: 3,
      fsi: 1.5,
      highRiseAllowed: false,
    });
    expect(computeTncdbrEnvelope(10, '1987')).toMatchObject({
      frontSetbackM: 3.0,
      maxHeightM: 12,
    });
    expect(computeTncdbrEnvelope(15, '1987')).toMatchObject({
      frontSetbackM: 3.0,
      maxHeightM: 15,
      fsi: 2.5,
      specialUse: 'community_hall',
    });
    expect(computeTncdbrEnvelope(15, '2026')).toMatchObject({
      frontSetbackM: 3.0,
      maxHeightM: 19.5,
      fsi: 2.5,
    });
    expect(computeTncdbrEnvelope(12, '2026').fsi).toBe(2.0);
    expect(computeTncdbrEnvelope(20, '1987')).toMatchObject({
      frontSetbackM: 4.5,
      maxHeightM: 19.5,
      fsi: 3.25,
      highRiseAllowed: false,
      specialUse: 'mall_or_star_hotel',
    });
    expect(computeTncdbrEnvelope(20, '2026').highRiseAllowed).toBe(true);
    expect(computeTncdbrEnvelope(40, '1987')).toMatchObject({
      frontSetbackM: 6.0,
      maxHeightM: 54,
      maxFloors: 15,
      highRiseAllowed: false,
    });
    expect(computeTncdbrEnvelope(40, '2026')).toMatchObject({
      frontSetbackM: 6.0,
      maxHeightM: 172,
      highRiseAllowed: true,
    });

    expect(computeHighRiseAllRoundSetbackM(28)).toBe(7);
    expect(computeHighRiseAllRoundSetbackM(36)).toBe(8);
    expect(computeHighRiseAllRoundSetbackM(172)).toBe(20);
  });

  it('caps tall buildings to LIC Building (54 m) in 1987 and unlocks 2020s & UC towers in 2026', () => {
    const t1987 = getTallBuildingsForPeriod('1987');
    expect(t1987.length).toBe(1);
    expect(t1987[0].id).toBe('lic_building');
    expect(t1987[0].heightM).toBe(54);
    expect(t1987[0].floors).toBe(15);

    const t2026 = getTallBuildingsForPeriod('2026');
    expect(t2026.length).toBe(CHENNAI_TALL_BUILDINGS.length);
    const uc = t2026.filter((b) => b.status === 'under_construction');
    expect(uc.map((b) => b.id)).toEqual([
      'casagrand_mercury_2',
      'spr_binny_sky',
      'highliving_c',
      'brigade_altius',
      'brigade_icon',
    ]);
    expect(t2026.some((b) => b.id === 'highliving_h' && b.heightM === 172)).toBe(true);
  });

  it('gates Chennai Metro Phase 1 & Phase 2 strictly behind 2026 mode', () => {
    expect(getMetroNetworkForPeriod('1987')).toEqual([]);
    expect(getOperationalMetroLines('1987')).toEqual([]);
    expect(getUnderConstructionMetroLines('1987')).toEqual([]);

    const op = getOperationalMetroLines('2026');
    expect(op.length).toBe(2);
    const blue = op.find((l) => l.id === 'blue')!;
    const green = op.find((l) => l.id === 'green')!;
    expect(blue.colorHex).toBe('#3281c4');
    expect(blue.stations.length).toBe(26);
    expect(green.stations.length).toBe(17);
    expect(blue.stations.some((s) => s.name === 'Chennai Central' && s.interchange)).toBe(true);
    expect(blue.stations.some((s) => s.name === 'Arignar Anna Alandur' && s.interchange)).toBe(true);
    expect(blue.stations.some((s) => s.name === 'Wimco Nagar Depot' && s.depot)).toBe(true);
    expect(green.stations.some((s) => s.name === 'Koyambedu' && s.depot)).toBe(true);

    const uc = getUnderConstructionMetroLines('2026');
    expect(uc.map((l) => l.id)).toEqual(['corridor3', 'corridor4', 'corridor5']);
    expect(CHENNAI_METRO_LINES.length).toBe(5);
  });

  it('enforces TNCDBR height caps & zero groundY in buildExtrudedOsmBuildings', () => {
    const fp: OsmBuildingFootprint = {
      centroidX: 10,
      centroidZ: 10,
      heightMeters: 140,
      levels: 40,
      isCore: true,
      pointCount: 4,
      points: new Float32Array([0, 0, 20, 0, 20, 20, 0, 20]),
    };
    const wideRoad: OsmRoadPolyline = {
      roadClass: 'arterial',
      widthMeters: 40,
      oneway: false,
      name: 'Anna Salai',
      pointCount: 2,
      points: new Float32Array([-50, 10, 50, 10]),
    };
    const narrowRoad: OsmRoadPolyline = {
      roadClass: 'local',
      widthMeters: 7,
      oneway: false,
      name: 'Side Lane',
      pointCount: 2,
      points: new Float32Array([-50, 10, 50, 10]),
    };

    const [b1987Wide] = buildExtrudedOsmBuildings([fp], 1.35, [wideRoad], '1987');
    expect(b1987Wide.groundY).toBe(0);
    expect(b1987Wide.levels).toBeLessThanOrEqual(15);
    expect(b1987Wide.heightWu).toBeLessThanOrEqual(54 * 1.35 + 0.01);
    expect(b1987Wide.archetype).not.toBe('it_glass_tower');

    const [b1987Narrow] = buildExtrudedOsmBuildings([fp], 1.35, [narrowRoad], '1987');
    expect(b1987Narrow.levels).toBeLessThanOrEqual(3);
    expect(b1987Narrow.heightWu).toBeLessThanOrEqual(12 * 1.35 + 0.01);

    const [b2026Wide] = buildExtrudedOsmBuildings([fp], 1.35, [wideRoad], '2026');
    expect(b2026Wide.groundY).toBe(0);
    expect(b2026Wide.levels).toBe(40);
    expect(b2026Wide.heightWu).toBeCloseTo(140 * 1.35, 1);
  });
});
