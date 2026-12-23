import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHENNAI_ZONES, getZoneAt, zoneForLatLon } from '../world/chennaiRegions';
import {
  ROAD_HASH_CELL_SIZE_WU,
  RoadSpatialHash,
  classifyChennaiRoadClass,
  computeRoadCharacter,
  getRoadHalfWidthWu,
  isOnMarinaBeachSand,
  synthesizeAllSectorInfill,
  synthesizeResidentialPlots,
  synthesizeStreetWall,
} from '../world/urbanMorphology';
import { decodeBuildingsLayer, decodeRoadsLayer, parseMng1Binary } from '../world/chennaiGeoLoader';
import { buildExtrudedOsmBuildings } from '../world/chennaiBuildings';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';
import {
  SECTOR_PERF_BUDGETS,
  STREET_DETAIL_RADIUS_METERS,
  shouldRebuildStreetDetail,
} from '../world/quadtreeStreaming';
import { SCREENSHOT_SPOTS } from '../bench/benchmarkHarness';

const GEO_DIR = path.resolve(process.cwd(), 'public/geo');

function readMng1(name: string) {
  const raw = fs.readFileSync(path.join(GEO_DIR, name));
  return parseMng1Binary(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}

describe('Chennai Regional Partitioning (Z0-Z7) & O(1) RoadSpatialHash', () => {
  it('classifies T. Nagar (Z0), George Town (Z1), Marina (Z2), and OMR Perungudi (Z6)', () => {
    expect(CHENNAI_ZONES.length).toBe(8);
    const tNagar = chennaiLatLonToMacroWorld(13.0418, 80.2341);
    const georgeTown = chennaiLatLonToMacroWorld(13.0955, 80.2835);
    const marina = chennaiLatLonToMacroWorld(13.0500, 80.2824);
    const omrPerungudi = chennaiLatLonToMacroWorld(12.9615, 80.2435);

    expect(getZoneAt(tNagar.x, tNagar.z).id).toBe(0);
    expect(getZoneAt(georgeTown.x, georgeTown.z).id).toBe(1);
    expect(getZoneAt(marina.x, marina.z).id).toBe(2);
    expect(getZoneAt(omrPerungudi.x, omrPerungudi.z).id).toBe(6);
    expect(zoneForLatLon(13.0780, 80.2616).id).toBe(3); // Egmore Transit Core
  });

  it('indexes real roads.bin in 81 wu RoadSpatialHash with Usman Road >= 9 m and Anna Salai >= 24 m', () => {
    expect(ROAD_HASH_CELL_SIZE_WU).toBe(81);
    const roads = decodeRoadsLayer(readMng1('roads.bin'));
    const hash = new RoadSpatialHash(81);
    let usmanMaxW = 0;
    let annaMaxW = 0;

    for (const r of roads) {
      const zId = (r.zoneId ?? 0) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
      const ch = computeRoadCharacter({
        name: r.name,
        osmClass: r.roadClass,
        widthMeters: r.widthMeters,
        isOneway: r.oneway,
        zoneId: zId,
      });
      if (/usman road/i.test(r.name)) usmanMaxW = Math.max(usmanMaxW, r.widthMeters);
      if (/anna salai|mount road/i.test(r.name)) annaMaxW = Math.max(annaMaxW, r.widthMeters);
      for (let i = 0; i < r.pointCount - 1; i++) {
        const ax = r.points[i * 2];
        const az = r.points[i * 2 + 1];
        const bx = r.points[(i + 1) * 2];
        const bz = r.points[(i + 1) * 2 + 1];
        hash.insert({
          ax,
          az,
          bx,
          bz,
          widthM: r.widthMeters,
          roadClass: r.roadClass,
          chennaiClass: ch.roadClass,
          name: r.name,
          tangentYaw: Math.atan2(bx - ax, bz - az),
          surface: ch.surface,
          zoneId: zId,
        });
      }
    }

    expect(hash.cellCount).toBeGreaterThan(1000);
    expect(usmanMaxW).toBeGreaterThanOrEqual(9);
    expect(annaMaxW).toBeGreaterThanOrEqual(24);
    expect(classifyChennaiRoadClass('ORR | Chennai Outer Ring Road', 'arterial', 122)).toBe('ARTERIAL_CORRIDOR');

    // Cross-section morphology flags: arterial has median & sidewalk; LANE has neither
    const artChar = computeRoadCharacter({
      name: 'Anna Salai',
      osmClass: 'arterial',
      widthMeters: 30,
      isOneway: false,
      zoneId: 0,
    });
    expect(artChar.roadClass).toBe('ARTERIAL_CORRIDOR');
    expect(artChar.hasMedian).toBe(true);
    expect(artChar.hasSidewalk).toBe(true);

    const laneChar = computeRoadCharacter({
      name: 'Back Lane',
      osmClass: 'local',
      widthMeters: 5.5,
      isOneway: false,
      zoneId: 1,
    });
    expect(laneChar.roadClass).toBe('LANE');
    expect(laneChar.hasMedian).toBe(false);
    expect(laneChar.hasSidewalk).toBe(false);

    // Buildings near Anna Salai segments must orient yawRad along road tangent (not all 0)
    const annaRoad = roads.find((r) => /anna salai|mount road/i.test(r.name) && r.pointCount >= 2)!;
    const buildings = decodeBuildingsLayer(readMng1('buildings.bin'));
    const nearAnna = buildings.filter((b) => {
      const m = hash.findNearest(b.centroidX, b.centroidZ, 120 * 1.35);
      return m !== null && /anna salai|mount road/i.test(m.name);
    });
    expect(annaRoad).toBeDefined();
    expect(nearAnna.length).toBeGreaterThan(5);
    const extruded = buildExtrudedOsmBuildings(
      nearAnna.slice(0, 60),
      1.35,
      (cx, cz) => {
        const m = hash.findNearest(cx, cz, 120 * 1.35);
        if (!m) return null;
        return {
          widthMeters: m.widthM,
          yawRad: m.tangentYaw,
          roadClass: m.roadClass,
          name: m.name,
        };
      },
      '1987'
    );
    const nonZeroYaw = extruded.filter((b) => Math.abs(b.yawRad) > 0.05).length;
    expect(nonZeroYaw).toBeGreaterThanOrEqual(Math.min(8, extruded.length));
  });

  it('synthesizes continuous party-wall shophouses along 1 km of Usman Road (T. Nagar) with signboards', () => {
    const wuPerM = 1.35;
    const tNagarZone = CHENNAI_ZONES[0];
    const usmanPolyline = {
      name: 'Usman Road',
      widthMeters: 16,
      pointCount: 2,
      points: new Float32Array([0, 0, 0, 1000 * wuPerM]),
    };
    const rdChar = computeRoadCharacter({
      name: 'Usman Road',
      osmClass: 'collector',
      widthMeters: 16,
      isOneway: false,
      zoneId: 0,
    });
    const wall = synthesizeStreetWall(usmanPolyline, rdChar, tNagarZone, {
      wuPerMeter: wuPerM,
      maxCount: 400,
    });
    const sideA = wall.filter((b) => b.side === 1);
    const sideB = wall.filter((b) => b.side === -1);
    expect(sideA.length).toBeGreaterThanOrEqual(60);
    expect(sideB.length).toBeGreaterThanOrEqual(60);
    expect(wall.every((b) => !b.hasCompoundWall && b.hasSignboard)).toBe(true);

    // Verify contiguous spacing (max gap <= 6 m) along side A
    const sortedA = [...sideA].sort((a, b) => a.cz - b.cz);
    let maxGapM = 0;
    for (let i = 1; i < sortedA.length; i++) {
      const prevEnd = sortedA[i - 1].cz + sortedA[i - 1].w * 0.5;
      const curStart = sortedA[i].cz - sortedA[i].w * 0.5;
      const gapM = Math.max(0, (curStart - prevEnd) / wuPerM);
      if (gapM > maxGapM) maxGapM = gapM;
    }
    expect(maxGapM).toBeLessThanOrEqual(6);

    // T. Nagar 200 m radius density check (>= 150 buildings + >= 20 signboards within 300 m)
    const usmanCross = {
      name: 'South Usman Road',
      widthMeters: 16,
      pointCount: 2,
      points: new Float32Array([-300 * wuPerM, 500 * wuPerM, 300 * wuPerM, 500 * wuPerM]),
    };
    const wall2 = synthesizeStreetWall(usmanCross, rdChar, tNagarZone, {
      wuPerMeter: wuPerM,
      maxCount: 300,
    });
    const combined = [...wall, ...wall2];
    const focusZ = 500 * wuPerM;
    const within200 = combined.filter((b) => Math.hypot(b.cx, b.cz - focusZ) <= 200 * wuPerM);
    const signsWithin300 = combined.filter((b) => b.hasSignboard && Math.hypot(b.cx, b.cz - focusZ) <= 300 * wuPerM);
    expect(within200.length).toBeGreaterThanOrEqual(150);
    expect(signsWithin300.length).toBeGreaterThanOrEqual(20);
  });

  it('synthesizes >= 30 residential plots per 500 m in Anna Nagar (Z4) & Velachery (Z5) with y=0 trees & 1.8 m walls', () => {
    const wuPerM = 1.35;
    const road500m = {
      name: '2nd Avenue Cross Street',
      widthMeters: 9,
      pointCount: 2,
      points: new Float32Array([0, 0, 500 * wuPerM, 0]),
    };
    const rdChar = computeRoadCharacter({
      name: road500m.name,
      osmClass: 'local',
      widthMeters: 9,
      isOneway: false,
      zoneId: 4,
    });
    const plotsZ4 = synthesizeResidentialPlots(road500m, rdChar, CHENNAI_ZONES[4], {
      wuPerMeter: wuPerM,
      period: '1987',
      maxCount: 200,
    });
    expect(plotsZ4.length).toBeGreaterThanOrEqual(30);
    expect(plotsZ4.every((p) => p.compoundWall.heightM === 1.8)).toBe(true);
    expect(plotsZ4.every((p) => p.treePos.y === 0)).toBe(true);
    expect(plotsZ4.every((p) => p.heightM <= 12.01)).toBe(true); // TNCDBR cap for 9 m road in 1987

    const plotsZ5 = synthesizeResidentialPlots(road500m, rdChar, CHENNAI_ZONES[5], {
      wuPerMeter: wuPerM,
      period: '1987',
      maxCount: 200,
    });
    expect(plotsZ5.length).toBeGreaterThanOrEqual(30);
    // Corner shops are rare on quiet residential lanes
    const cornerCount = plotsZ5.filter((p) => p.isCornerShop).length;
    expect(cornerCount).toBeLessThanOrEqual(4);
  });

  it('defines sector streaming budgets, 300 m rebuild threshold, and all 8 zone benchmark spots', () => {
    expect(STREET_DETAIL_RADIUS_METERS).toBe(1_200);
    expect(SECTOR_PERF_BUDGETS.tier0.maxDrawCalls).toBe(800);
    expect(SECTOR_PERF_BUDGETS.tier0.maxTriangles).toBe(2_000_000);
    expect(SECTOR_PERF_BUDGETS.tier1.maxDrawCalls).toBe(400);
    expect(SECTOR_PERF_BUDGETS.overview.maxDrawCalls).toBe(200);

    expect(shouldRebuildStreetDetail(0, 0, 200 * 1.35, 0, 1.35)).toBe(false);
    expect(shouldRebuildStreetDetail(0, 0, 320 * 1.35, 0, 1.35)).toBe(true);

    const spotIds = new Set(SCREENSHOT_SPOTS.map((s) => s.id));
    for (const id of [
      'zone0_tnagar',
      'zone1_georgetown',
      'zone2_marina',
      'zone3_egmore_central',
      'zone4_annanagar',
      'zone5_saidapet_slum',
      'zone6_omr_perungudi',
      'zone7_orr',
    ] as const) {
      expect(spotIds.has(id)).toBe(true);
    }
  });

  it('keeps canonical getRoadHalfWidthWu monotonic and prevents oneway dual-carriageway inflation', () => {
    const wu = 1.35;
    const art18Two = getRoadHalfWidthWu({ roadClass: 'arterial', widthMeters: 18, oneway: false }, wu);
    const art30Two = getRoadHalfWidthWu({ roadClass: 'arterial', widthMeters: 30, oneway: false }, wu);
    const art32Two = getRoadHalfWidthWu({ roadClass: 'arterial', widthMeters: 32, oneway: false }, wu);
    expect(art18Two).toBeLessThan(art30Two);
    expect(art30Two).toBeLessThan(art32Two);
    expect(art18Two / wu).toBeCloseTo(9.0, 2);
    expect(art30Two / wu).toBeCloseTo(15.0, 2);

    const art20One = getRoadHalfWidthWu({ roadClass: 'arterial', widthMeters: 20, oneway: true }, wu);
    const art20Two = getRoadHalfWidthWu({ roadClass: 'arterial', widthMeters: 20, oneway: false }, wu);
    expect(art20One).toBeLessThan(art20Two);
    expect(art20One / wu).toBeCloseTo(7.2, 2);

    const col = getRoadHalfWidthWu({ roadClass: 'collector', widthMeters: 13, oneway: false }, wu);
    const locStreet = getRoadHalfWidthWu({ roadClass: 'local', widthMeters: 8, oneway: false }, wu);
    const locLane = getRoadHalfWidthWu({ roadClass: 'local', widthMeters: 4, oneway: false }, wu);
    expect(col).toBeGreaterThan(locStreet);
    expect(locStreet).toBeGreaterThan(locLane);
  });

  it('populates sparse outer sectors Z4-Z7 via synthesizeAllSectorInfill with 1987 cap <= 54 m and open Marina Beach sand', () => {
    const roads = decodeRoadsLayer(readMng1('roads.bin'));
    const infill1987 = synthesizeAllSectorInfill(roads, {
      wuPerMeter: 1.35,
      period: '1987',
      getZoneId: (x, z) => getZoneAt(x, z, 1.35).id,
    });
    const byZone1987 = new Int32Array(8);
    for (const b of infill1987) {
      byZone1987[b.zoneId]++;
      expect(b.heightM).toBeLessThanOrEqual(54.01);
      if (b.zoneId === 2) {
        expect(isOnMarinaBeachSand(b.cx, b.cz, 1.35)).toBe(false);
      }
      if (b.zoneId === 6) {
        expect(b.archetype).not.toBe('it_glass_tower');
      }
    }
    expect(byZone1987[4]).toBeGreaterThanOrEqual(1500);
    expect(byZone1987[5]).toBeGreaterThanOrEqual(1500);
    expect(byZone1987[6]).toBeGreaterThanOrEqual(1500);
    expect(byZone1987[7]).toBeGreaterThanOrEqual(1500);

    const infill2026 = synthesizeAllSectorInfill(roads, {
      wuPerMeter: 1.35,
      period: '2026',
      zoneQuotas: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 200, 7: 0 },
      getZoneId: (x, z) => getZoneAt(x, z, 1.35).id,
    });
    expect(infill2026.some((b) => b.zoneId === 6 && b.archetype === 'it_glass_tower')).toBe(true);
  });
});
