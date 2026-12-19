import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHENNAI_PERF_BUDGETS,
  SCREENSHOT_SPOTS,
  getBenchmarkScenario,
} from '../bench/benchmarkHarness';
import { buildChennaiFlowField, isWithinPedestrianStreamRadius, sampleFlowDirection } from '../systems/chennaiPedestrianFlow';
import { TrafficGraph } from '../systems/trafficGraph';
import { buildExtrudedOsmBuildings, extractRealLandmarkMatches } from '../world/chennaiBuildings';
import {
  type ChennaiGeoMeta,
  type WardPopulationData,
  decodeBuildingsLayer,
  decodeFootpathsLayer,
  decodeLanduseLayer,
  decodeRailLayer,
  decodeRoadsLayer,
  decodeWaterLayer,
  parseMng1Binary,
} from '../world/chennaiGeoLoader';
import { computeOsmLevelCrossings, evaluateRailLodTier, summarizeOsmRailRoutes } from '../world/chennaiRailAndWater';
import { classifyOsmHighway, filterProceduralInfillWithoutOsmOverlap } from '../world/cityGenerator';
import { WorldQuadtree, classifyQuadtreeDistanceTier } from '../world/quadtreeStreaming';
import {
  CHENNAI_CENTROID_LAT,
  CHENNAI_CENTROID_LON,
  DEFAULT_WORLD_SCALE,
  FLOATING_ORIGIN_CLAMP_WU,
  FLOATING_ORIGIN_REBASE_WU,
  REAL_CHENNAI_POIS,
  chennaiLatLonToMacroWorld,
  chennaiMetersToLatLon,
  createFloatingOriginState,
  latLonToChennaiMeters,
  rebaseFloatingOrigin,
} from '../world/worldCoords';

const GEO_DIR = path.join(process.cwd(), 'public', 'geo');

function readMng1(filename: string) {
  const buf = fs.readFileSync(path.join(GEO_DIR, filename));
  return parseMng1Binary(buf.buffer, buf.byteOffset, buf.byteLength);
}

describe('Real Chennai Open Geodata, Scale, Quadtree Streaming, OSM Traffic/Rail & Licensing', () => {
  it('supports WorldScale, invertible equirectangular projection, and floating-origin rebasing every 10,000 wu', () => {
    expect(DEFAULT_WORLD_SCALE.macroWuPerMeter).toBe(1.35);
    expect(DEFAULT_WORLD_SCALE.coreWuPerMeter).toBe(13.5);
    expect(DEFAULT_WORLD_SCALE.coreBounds.length).toBe(4);
    expect(FLOATING_ORIGIN_REBASE_WU).toBe(10_000);
    expect(FLOATING_ORIGIN_CLAMP_WU).toBe(50_000);

    // Invertible lat/lon <-> local metres for real landmarks
    const m = latLonToChennaiMeters(REAL_CHENNAI_POIS.kapaleeshwarar.lat, REAL_CHENNAI_POIS.kapaleeshwarar.lon);
    const back = chennaiMetersToLatLon(m.x, m.z);
    expect(back.lat).toBeCloseTo(REAL_CHENNAI_POIS.kapaleeshwarar.lat, 5);
    expect(back.lon).toBeCloseTo(REAL_CHENNAI_POIS.kapaleeshwarar.lon, 5);

    const origin = createFloatingOriginState();
    expect(rebaseFloatingOrigin(origin, 4000, 3000)).toBe(false);
    expect(origin.rebaseCount).toBe(0);

    expect(rebaseFloatingOrigin(origin, 12_500, -14_200)).toBe(true);
    expect(origin.rebaseCount).toBe(1);
    expect(Math.abs(12_500 - origin.offsetX)).toBeLessThanOrEqual(5_000);
    expect(Math.abs(-14_200 - origin.offsetZ)).toBeLessThanOrEqual(5_000);
  });

  it('classifies quadtree LOD tiers (<=300m, <=1km, <=5km, >5km) and rail LOD tiers', () => {
    expect(classifyQuadtreeDistanceTier(150)).toBe(0);
    expect(classifyQuadtreeDistanceTier(750)).toBe(1);
    expect(classifyQuadtreeDistanceTier(3_200)).toBe(2);
    expect(classifyQuadtreeDistanceTier(9_500)).toBe(3);

    const qt = new WorldQuadtree(-20_000, -30_000, 20_000, 30_000, 1.35, 6);
    const plan = qt.evaluate(0, 0);
    expect(plan.tier0.length).toBeGreaterThan(0);
    expect(plan.tier1.length).toBeGreaterThan(0);
    expect(plan.tier2.length).toBeGreaterThan(0);
    expect(plan.tier3.length).toBeGreaterThan(0);

    expect(evaluateRailLodTier(200)).toBe(0);
    expect(evaluateRailLodTier(1_200)).toBe(1);
    expect(evaluateRailLodTier(4_000)).toBe(2);
  });

  it('classifies OSM highways, avoids procedural road overlap, and exposes new bench spots & budgets', () => {
    expect(classifyOsmHighway('primary')).toBe('arterial');
    expect(classifyOsmHighway('secondary')).toBe('collector');
    expect(classifyOsmHighway('residential')).toBe('local');
    expect(classifyOsmHighway('footway')).toBe('pedestrian');

    const infill = filterProceduralInfillWithoutOsmOverlap(
      [
        { name: 'overlap', x: 100, y: 100, w: 200, h: 100, orientation: 'h' },
        { name: 'gap', x: 2000, y: 2000, w: 200, h: 100, orientation: 'h' },
      ],
      [{ minX: 50, minZ: 50, maxX: 350, maxZ: 250 }]
    );
    expect(infill.map((r) => r.name)).toEqual(['gap']);

    expect(CHENNAI_PERF_BUDGETS.maxDrawCallsHigh).toBe(800);
    expect(CHENNAI_PERF_BUDGETS.maxTriangles).toBe(2_500_000);
    expect(CHENNAI_PERF_BUDGETS.maxVramMb).toBe(1_536);

    expect(getBenchmarkScenario('full_city_overview').targetNpcs).toBeGreaterThanOrEqual(500);
    expect(getBenchmarkScenario('full_city_overview').mode).toBe('macro');
    expect(getBenchmarkScenario('george_town_dense').targetNpcs).toBeGreaterThanOrEqual(1000);
    expect(getBenchmarkScenario('george_town_dense').mode).toBe('macro');

    const spotMap = new Map(SCREENSHOT_SPOTS.map((s) => [s.id, s]));
    const expectedRealCoords: Array<[string, { lat: number; lon: number }]> = [
      ['marina_beach_real', REAL_CHENNAI_POIS.marinaBeach],
      ['kapaleeshwarar', REAL_CHENNAI_POIS.kapaleeshwarar],
      ['egmore', REAL_CHENNAI_POIS.egmoreStation],
      ['guindy', REAL_CHENNAI_POIS.guindy],
      ['OMR_corridor', REAL_CHENNAI_POIS.omrCorridor],
    ];
    for (const [id, poi] of expectedRealCoords) {
      const spot = spotMap.get(id as never);
      expect(spot).toBeDefined();
      expect(spot?.mode).toBe('macro');
      const expected = chennaiLatLonToMacroWorld(poi.lat, poi.lon);
      expect(spot!.focusX).toBeCloseTo(expected.x, 2);
      expect(spot!.focusY).toBeCloseTo(expected.z, 2);
      expect(spot!.pose.targetX).toBeCloseTo(expected.x, 2);
      expect(spot!.pose.targetZ).toBeCloseTo(expected.z, 2);
    }
    expect(CHENNAI_CENTROID_LAT).toBeCloseTo(13.062105, 5);
    expect(CHENNAI_CENTROID_LON).toBeCloseTo(80.230681, 5);

    // Attribution & LICENSES.md must exist
    expect(fs.existsSync(path.join(process.cwd(), 'LICENSES.md'))).toBe(true);
    expect(fs.readFileSync(path.join(process.cwd(), 'LICENSES.md'), 'utf8')).toContain(
      'OpenStreetMap contributors'
    );
  });

  it('parses compiled real Chennai MNG1 binary layers when public/geo/ artifacts are present', () => {
    const metaPath = path.join(GEO_DIR, 'chennai_geo_meta.json');
    if (!fs.existsSync(metaPath)) return;

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ChennaiGeoMeta;
    expect(meta.boundary.vertices).toBeGreaterThan(100);
    expect(meta.boundary.areaKm2).toBeGreaterThan(150);
    expect(meta.boundary.bboxLatLon.maxLat).toBeGreaterThan(13.15);
    expect(meta.boundary.bboxLatLon.minLat).toBeLessThan(13.02);

    const matches = extractRealLandmarkMatches(meta);
    expect(matches.find((m) => m.key === 'kapaleeshwarar')?.assetId).toBe('env_hindu_temple');
    expect(matches.find((m) => m.key === 'egmore')?.assetId).toBe('env_dao_train_station');

    const roads = decodeRoadsLayer(readMng1('roads.bin'));
    const footpaths = decodeFootpathsLayer(readMng1('footpaths.bin'));
    const buildings = decodeBuildingsLayer(readMng1('buildings.bin'));
    const water = decodeWaterLayer(readMng1('water.bin'));
    const rail = decodeRailLayer(readMng1('rail.bin'));
    const pop = JSON.parse(
      fs.readFileSync(path.join(GEO_DIR, 'ward_population.json'), 'utf8')
    ) as WardPopulationData;

    expect(roads.length).toBeGreaterThan(100);
    expect(water.length).toBeGreaterThan(10);
    expect(rail.tracks.length).toBeGreaterThan(10);
    expect(rail.stations.length).toBeGreaterThan(5);

    const traffic = TrafficGraph.fromOsmRoads(roads.slice(0, 800), meta.worldScale.macroWuPerMeter);
    expect(traffic.nodes.length).toBeGreaterThan(50);
    expect(traffic.edges.length).toBeGreaterThan(50);

    const summaries = summarizeOsmRailRoutes(rail.tracks, rail.stations);
    expect(summaries.some((s) => s.trackSegments > 0)).toBe(true);

    const crossings = computeOsmLevelCrossings(rail.tracks, roads.slice(0, 1200));
    expect(Array.isArray(crossings)).toBe(true);

    const extruded = buildExtrudedOsmBuildings(buildings.slice(0, 500), meta.worldScale.macroWuPerMeter);
    for (const b of extruded) {
      if (!b.isCore) {
        expect(b.levels).toBeLessThanOrEqual(15);
        expect(b.useReservedCustomLandmark).toBe(false);
        expect(b.groundY).toBe(0);
      }
    }

    const landuse = decodeLanduseLayer(readMng1('landuse.bin'));
    expect(landuse.polygons.some((p) => p.kind === 'park')).toBe(true);
    expect(landuse.pois.length).toBeGreaterThan(50);
    expect(water.some((w) => w.kind === 'water_poly')).toBe(true);

    const field = buildChennaiFlowField({
      minX: -15_000,
      minZ: -20_000,
      maxX: 15_000,
      maxZ: 20_000,
      wuPerMeter: meta.worldScale.macroWuPerMeter,
      originMeters: meta.boundary.centroidMeters,
      footpaths: footpaths.slice(0, 1000),
      water: water.slice(0, 300),
      rail: rail.tracks.slice(0, 300),
      wardPopulation: pop,
    });
    const out = { x: 0, z: 0 };
    expect(typeof sampleFlowDirection(field, 0, 0, out)).toBe('boolean');
    expect(isWithinPedestrianStreamRadius(0, 0, 500, 0, 1.35)).toBe(true);
    expect(isWithinPedestrianStreamRadius(0, 0, 5000, 0, 1.35)).toBe(false);
  });
});
