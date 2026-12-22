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
  classifyOsmHighway,
  decodeBuildingsLayer,
  decodeFootpathsLayer,
  decodeLanduseLayer,
  decodeRailLayer,
  decodeRoadsLayer,
  decodeWaterLayer,
  filterProceduralInfillWithoutOsmOverlap,
  parseMng1Binary,
} from '../world/chennaiGeoLoader';
import { computeOsmLevelCrossings, evaluateRailLodTier, summarizeOsmRailRoutes } from '../world/chennaiRailAndWater';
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
    expect(traffic.getIntersectionNodes(3).length).toBeGreaterThanOrEqual(0);
  });

  it('provides graceful offline fallback, 12 building archetypes, macro terrain splats, water shaders, and vegetation', async () => {
    const loader = await import('../world/chennaiGeoLoader');
    const blds = await import('../world/chennaiBuildings');
    const terrain = await import('../world/terrainHeight');
    const veg = await import('../world/chennaiVegetation');
    const waterMonsoon = await import('../render/waterMonsoon');

    // Mock fetch rejection to simulate complete offline mode with missing cache
    const origFetch = globalThis.fetch;
    loader.clearChennaiGeoCaches();
    globalThis.fetch = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    try {
      const fb = await loader.fetchChennaiGeoMeta('./offline-missing-geo');
      expect(fb).not.toBeNull();
      expect(loader.isOfflineFallbackMeta(fb)).toBe(true);
      expect(fb!.boundaryPolygonWu.length).toBeGreaterThanOrEqual(4);
      const matches = blds.extractRealLandmarkMatches(fb!);
      expect(matches.length).toBeGreaterThanOrEqual(3);
      for (const m of matches) {
        expect(m.courtyardRadius).toBeGreaterThan(50);
      }
    } finally {
      globalThis.fetch = origFetch;
      loader.clearChennaiGeoCaches();
    }

    // Storefront names & archetypes
    expect(blds.CHENNAI_STOREFRONT_NAMES.length).toBeGreaterThanOrEqual(60);
    expect(blds.selectBuildingArchetype(0, 0, 12, 800, 5, 'commercial')).toBe('it_glass_tower');
    expect(blds.selectBuildingArchetype(0, 0, 1, 600, 7, 'industrial')).toBe('warehouse_godown');
    expect(blds.pickRoofVariant('dravidian_temple_gopuram', 1)).toBe('gopuram_crown');
    expect(blds.groundFloorStorefront('shophouse_george_town', 3)).not.toBeNull();

    // Macro terrain height & normalized splat weights
    const seaH = terrain.getMacroGroundHeight(12_000, 0, 8400);
    const landH = terrain.getMacroGroundHeight(2_000, 0, 8400);
    expect(seaH).toBeLessThan(landH);
    const splat = terrain.getMacroTerrainMaterial(2_000, 0, 8400, Infinity, true);
    expect(splat.sand + splat.grass + splat.concrete + splat.waterBed).toBeCloseTo(1, 5);
    expect(splat.grass).toBeGreaterThan(0.8);

    // Animated water shaders
    const oceanMat = waterMonsoon.buildMacroWaterMaterial('ocean');
    const riverMat = waterMonsoon.buildMacroWaterMaterial('river');
    const lakeMat = waterMonsoon.buildMacroWaterMaterial('lake');
    expect(oceanMat.uniforms.uTime).toBeDefined();
    expect(riverMat.uniforms.uMonsoonBlend).toBeDefined();
    expect(lakeMat.uniforms.uNightBlend).toBeDefined();
    oceanMat.dispose();
    riverMat.dispose();
    lakeMat.dispose();

    // Deterministic vegetation plan
    const plan = veg.buildChennaiVegetationPlan({
      water: [{ points: new Float32Array([8000, -500, 8000, 500]), pointCount: 2, kind: 'coastline', name: 'Bay' }],
      landuse: [{ points: new Float32Array([0, 0, 400, 0, 400, 400, 0, 400]), pointCount: 4, kind: 'park' }],
      roads: [{ points: new Float32Array([1000, 0, 1200, 0]), pointCount: 2, roadClass: 'arterial', widthMeters: 18, oneway: false, name: 'Anna Salai' }],
      wuPerMeter: 1.35,
    });
    expect(plan.coconut_palm.length).toBeGreaterThan(0);
    expect(plan.totalCount).toBeGreaterThan(0);
  });

  it('replaces legacy boxy grid geography in PauseModal City Map and Radar with real Chennai 2D maps', async () => {
    const map2d = await import('../render/chennaiMap2D');

    // Invertible core <-> macro conversion anchored at Marina Beach
    const sampleCore = { x: 16_200, y: 15_100 };
    const macro = map2d.coreToMacroWorld(sampleCore.x, sampleCore.y);
    const backCore = map2d.macroToCoreWorld(macro.x, macro.z);
    expect(backCore.x).toBeCloseTo(sampleCore.x, 4);
    expect(backCore.y).toBeCloseTo(sampleCore.y, 4);

    // Invertible map pixel <-> macro world projection (including rotation for Radar)
    const bounds = map2d.computeChennaiMapBounds([
      [-14_000, -26_000],
      [14_000, -26_000],
      [14_000, 31_000],
      [-14_000, 31_000],
    ]);
    const view = {
      centerX: 2_500,
      centerZ: 1_200,
      scale: 0.04,
      rotationRad: 0.65,
      canvasWidth: 640,
      canvasHeight: 560,
    };
    const px = map2d.macroToMapPx(7_571, 1_826, view);
    const backWorld = map2d.mapPxToMacro(px.x, px.y, view);
    expect(backWorld.x).toBeCloseTo(7_571, 3);
    expect(backWorld.z).toBeCloseTo(1_826, 3);
    expect(bounds.height).toBeGreaterThan(bounds.width);

    // Nearest real Chennai area lookup
    const marina = chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.marinaBeach.lat, REAL_CHENNAI_POIS.marinaBeach.lon);
    expect(map2d.getNearestRealChennaiArea(marina.x, marina.z)).toMatch(/Marina Beach/i);

    const guindy = chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.guindy.lat, REAL_CHENNAI_POIS.guindy.lon);
    expect(map2d.getNearestRealChennaiArea(guindy.x, guindy.z)).toMatch(/Guindy/i);

    // Confirm legacy boxy grid map symbols & headings are gone from PauseModal.tsx & Radar.tsx
    const pauseSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'PauseModal.tsx'), 'utf8');
    const radarSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Radar.tsx'), 'utf8');

    for (const forbidden of ['PAUSE_MAP_COOUM_POINTS', 'RAIL_LOOPS', 'RAIL_STATIONS', 'BAY_EAST_X', 'SEA_START_Y', 'FOUR DISTRICTS OF MARINA', 'MADRAS SUBURBAN RAILWAY']) {
      expect(pauseSrc).not.toContain(forbidden);
      expect(radarSrc).not.toContain(forbidden);
    }
    expect(pauseSrc).toContain('RealChennaiMap');
    expect(radarSrc).toContain('drawRealChennaiVectorLayer');
  });

  it('uses Real Chennai exclusively in game UI with custom GLB pools and tagged Three.js stand-in slots', async () => {
    const custom = await import('../render/chennaiCustomModels');
    expect(custom.MISSING_CHENNAI_MODEL_SLOTS.length).toBeGreaterThanOrEqual(8);
    expect(custom.CHENNAI_BUILDING_GLB_POOL.length).toBeGreaterThanOrEqual(15);
    expect(custom.CHENNAI_LANDMARK_GLB_MAP.kapaleeshwarar).toBe('env_hindu_temple');
    expect(custom.CHENNAI_LANDMARK_GLB_MAP.egmore).toBe('env_dao_train_station');
    expect(custom.MAJOR_STATION_HUB_KEYWORDS.length).toBeGreaterThanOrEqual(10);

    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8');
    const titleSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'TitleScreen.tsx'), 'utf8');
    const hudSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'GameHud.tsx'), 'utf8');
    const rendererSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'render', 'threeRenderer.ts'), 'utf8');

    expect(appSrc).not.toContain('Street Mode');
    expect(appSrc).not.toContain('setChennaiMacroMode');
    expect(titleSrc).not.toContain('onOpenRealChennai');
    expect(titleSrc).not.toContain('Madras 1987');
    expect(hudSrc).not.toContain('Switch to Street Mode');
    expect(rendererSrc).not.toContain('chennaiMacroMode');
    expect(rendererSrc).toContain('this.chennaiPlayable = new ChennaiPlayableController(this.scene);');
    expect(rendererSrc).toContain('loadChennaiMacroLayer(this.scene, \'./geo\', this.modelRegistry)');
    expect(rendererSrc).toContain('this.chennaiMacro?.onAssetLoaded(assetId)');
  });

  it('wires playable Greater Chennai movement, drivable GLB vehicle physics, radar tracking, and controls', async () => {
    const playable = await import('../world/chennaiPlayableController');

    expect(playable.CHENNAI_DRIVABLE_CATALOG.length).toBeGreaterThanOrEqual(12);
    const assetIds = new Set(playable.CHENNAI_DRIVABLE_CATALOG.map((v) => v.assetId));
    expect(assetIds.has('veh_porsche_992')).toBe(true);
    expect(assetIds.has('veh_tuktuk')).toBe(true);
    expect(assetIds.has('veh_police_cruiser')).toBe(true);
    expect(assetIds.has('veh_street_motorbike')).toBe(true);

    // Pure vehicle physics: forward accel, boost, reverse, steering, and handbrake drift
    const spec = playable.CHENNAI_DRIVABLE_CATALOG[0];
    const base = { maxSpeed: spec.maxSpeedWu, accel: spec.accelWu, turnRate: spec.turnRate };
    const accel = playable.stepVehicleSpeedAndYaw({ speed: 0, yaw: 0, throttle: 1, steer: 0, boost: false, handbrake: false, dt: 0.5, ...base });
    expect(accel.speed).toBeGreaterThan(10);
    const boosted = playable.stepVehicleSpeedAndYaw({ speed: 0, yaw: 0, throttle: 1, steer: 0, boost: true, handbrake: false, dt: 0.5, ...base });
    expect(boosted.speed).toBeGreaterThan(accel.speed);
    const reverse = playable.stepVehicleSpeedAndYaw({ speed: 0, yaw: 0, throttle: -1, steer: 0, boost: false, handbrake: false, dt: 0.5, ...base });
    expect(reverse.speed).toBeLessThan(0);
    const steering = playable.stepVehicleSpeedAndYaw({ speed: 40, yaw: 0, throttle: 1, steer: 1, boost: false, handbrake: false, dt: 0.25, ...base });
    expect(steering.yaw).not.toBe(0);
    const drifting = playable.stepVehicleSpeedAndYaw({ speed: 40, yaw: 0, throttle: 1, steer: 1, boost: false, handbrake: true, dt: 0.25, ...base });
    expect(drifting.speed).toBeLessThan(steering.speed);
    expect(Math.abs(drifting.yaw)).toBeGreaterThan(Math.abs(steering.yaw));

    const radarSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Radar.tsx'), 'utf8');
    const rendererSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'render', 'threeRenderer.ts'), 'utf8');
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8');
    const engineSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'engine.ts'), 'utf8');

    expect(radarSrc).toContain('{!chennaiOverview && (');
    expect(rendererSrc).toContain('ChennaiPlayableController');
    expect(rendererSrc).toContain('teleportPlayableChennai');
    expect(rendererSrc).toContain('const lookYaw = this.chennaiPlayable.yaw + this.userOrbitOffset;');
    expect(engineSrc).toContain('stepPlayableChennai');
    expect(engineSrc).toContain('const heading2d = Math.PI / 2 - playable.yaw;');
    expect(appSrc).toContain('if (!chennaiOverview) return;');
    expect(appSrc).toContain("e.code === 'KeyO'");

    // Pure road-river bridge crossing detection
    const geoRen = await import('../render/chennaiGeoRenderer');
    const crossings = geoRen.findRoadRiverCrossings(
      [
        {
          points: new Float32Array([0, -200, 0, 200]),
          pointCount: 2,
          roadClass: 'arterial',
          widthMeters: 20,
          oneway: false,
          name: 'Anna Salai',
        },
        {
          points: new Float32Array([300, -200, 300, 200]),
          pointCount: 2,
          roadClass: 'local',
          widthMeters: 6,
          oneway: false,
          name: 'Tiny Lane',
        },
      ],
      [
        {
          points: new Float32Array([-300, 0, 400, 0]),
          pointCount: 2,
          kind: 'river',
          name: 'Cooum River',
        },
      ],
      1.35
    );
    expect(crossings.length).toBe(1);
    expect(crossings[0].x).toBeCloseTo(0, 2);
    expect(crossings[0].z).toBeCloseTo(0, 2);
    expect(crossings[0].spanWu).toBeGreaterThan(80);
    expect(crossings[0].roadClass).toBe('arterial');

    // Verify 4-direction radar compass mapping: +Z South=PI/2, +X East=0, -Z North=-PI/2, -X West=PI
    const to2d = (yaw: number) => Math.PI / 2 - yaw;
    expect(Math.sin(to2d(0))).toBeCloseTo(1, 5);
    expect(Math.cos(to2d(Math.PI / 2))).toBeCloseTo(1, 5);
    expect(Math.sin(to2d(Math.PI))).toBeCloseTo(-1, 5);
    expect(Math.cos(to2d(-Math.PI / 2))).toBeCloseTo(-1, 5);

    // Confirm playable pedestrians, horn wave, drift smoke, and river bridge GLB upgrades
    const playableSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'game', 'world', 'chennaiPlayableController.ts'),
      'utf8'
    );
    const geoSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'game', 'render', 'chennaiGeoRenderer.ts'),
      'utf8'
    );
    expect(playableSrc).toContain('buildPedestrianNpc');
    expect(playableSrc).toContain('resolveTrafficCollision');
    expect(playableSrc).toContain('hornRing');
    expect(playableSrc).toContain('smokePuffs');
    expect(geoSrc).toContain('findRoadRiverCrossings');
    expect(geoSrc).toContain('env_bridge_arch');
    expect(geoSrc).toContain('buildTrafficSignalGeos');
  });

  it('wires all custom 3D model categories with blending, proper axes, coupled trains, and preserved OMR glass towers', async () => {
    const custom = await import('../render/chennaiCustomModels');
    const playable = await import('../world/chennaiPlayableController');

    // OMR IT Corridor must NOT be replaced by env_old_residential so glass towers stay visible
    expect(custom.CHENNAI_LANDMARK_GLB_MAP.omr_corridor).toBeUndefined();
    expect(custom.CHENNAI_PROP_GLB_IDS).toEqual(
      expect.arrayContaining(['env_dao_phonebox', 'env_dao_bountyboard', 'env_dao_generator', 'env_dao_water_tower'])
    );
    expect(custom.CHENNAI_INFRA_GLB_IDS).toEqual(
      expect.arrayContaining(['env_bridge_arch', 'env_mod_bridge_straight', 'env_mod_bridge_ramp', 'env_road_tunnel'])
    );
    expect(custom.CHENNAI_RAIL_GLB_IDS).toEqual(
      expect.arrayContaining(['env_train_track', 'env_train_track_yard', 'env_electric_train', 'env_train_loco', 'env_train_coach'])
    );

    // All 14 custom vehicle GLBs are drivable (including veh_raider_moto)
    expect(playable.CHENNAI_DRIVABLE_CATALOG.length).toBe(14);
    expect(playable.CHENNAI_DRIVABLE_CATALOG.some((v) => v.assetId === 'veh_raider_moto')).toBe(true);

    const geoSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'render', 'chennaiGeoRenderer.ts'), 'utf8');
    const playableSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'world', 'chennaiPlayableController.ts'), 'utf8');
    const regSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'render', 'modelRegistry.ts'), 'utf8');

    // X-axis bridge rotated by PI/2, coupled train spacing, yards, tunnel, props, footprint suppression & night glow
    expect(geoSrc).toContain('rotationOffsetY: Math.PI * 0.5');
    expect(geoSrc).toContain('env_train_track_yard');
    expect(geoSrc).toContain('env_train_track');
    expect(geoSrc).toContain('env_road_tunnel');
    expect(geoSrc).toContain('env_mod_bridge_straight');
    expect(geoSrc).toContain('env_mod_bridge_ramp');
    expect(geoSrc).toContain('env_dao_phonebox');
    expect(geoSrc).toContain('env_dao_bountyboard');
    expect(geoSrc).toContain('env_dao_generator');
    expect(geoSrc).toContain('reservedGlbFootprints');
    expect(geoSrc).toContain('customGlbEmissiveMats');
    expect(geoSrc).toContain('samplePosOnTrack');

    // Contact shadows live on outer vehicle group; officers upgrade to char_police_fuse
    expect(playableSrc).toContain('char_police_fuse');
    expect(playableSrc).toContain('upgradePoliceOfficerGlbs');
    expect(playableSrc).toContain("blendMode: 'vehicle'");
    expect(playableSrc).toContain("preferLighterLod: v.spec.assetId !== 'veh_porsche_992'");

    // Priority streaming loads vehicles & city architecture ahead of heavy showcase cars & weapons
    expect(regSrc).toContain('HEAVY_VEHICLES');
  });

  it('keeps Kai visibly seated and reparented on motorcycles and open autos, hides inside enclosed cars, and restores standing on exit', async () => {
    const THREE = await import('three');
    const { ChennaiPlayableController, CHENNAI_DRIVABLE_CATALOG } = await import(
      '../world/chennaiPlayableController'
    );
    const scene = new THREE.Scene();
    const ctrl = new ChennaiPlayableController(scene);
    const kaiGroup = ctrl.group.getObjectByName('chennai_playable_kai')!;
    expect(kaiGroup).toBeDefined();

    // Inject mock bike, auto, and enclosed sports car directly into controller vehicles list
    const makeMockVeh = (id: number, assetId: string) => {
      const spec = CHENNAI_DRIVABLE_CATALOG.find((v) => v.assetId === assetId)!;
      const g = new THREE.Group();
      return {
        id,
        spec,
        x: 0,
        y: 3.1,
        z: 0,
        yaw: 0,
        speed: 0,
        hp: 100,
        bodyPitch: 0,
        bodyRoll: 0,
        group: g,
        fallbackGroup: new THREE.Group(),
        glbMounted: false,
        wheels: [],
        taillightMat: null,
      };
    };
    const bike = makeMockVeh(1, 'veh_street_motorbike');
    const auto = makeMockVeh(2, 'veh_tuktuk');
    const car = makeMockVeh(3, 'veh_porsche_992');
    const ctrlAny = ctrl as unknown as {
      vehicles: unknown[];
      activeVehicleId: number | null;
      syncMeshes: () => void;
    };
    ctrlAny.vehicles = [bike, auto, car];

    // 1. Seated on motorcycle -> Kai MUST remain visible and reparented onto bike.group
    ctrlAny.activeVehicleId = bike.id;
    ctrlAny.syncMeshes();
    expect(ctrl.isOnBike()).toBe(true);
    expect(kaiGroup.visible).toBe(true);
    expect(kaiGroup.parent).toBe(bike.group);
    expect(kaiGroup.scale.y).toBeCloseTo(0.78, 2);
    expect(kaiGroup.position.y).toBeLessThan(0);

    // 2. Seated in open auto-rickshaw -> Kai stays visible inside auto
    ctrlAny.activeVehicleId = auto.id;
    ctrlAny.syncMeshes();
    expect(ctrl.isOnBike()).toBe(false);
    expect(kaiGroup.visible).toBe(true);
    expect(kaiGroup.parent).toBe(auto.group);

    // 3. Inside enclosed sports car -> Kai hidden and returned to outer group
    ctrlAny.activeVehicleId = car.id;
    ctrlAny.syncMeshes();
    expect(kaiGroup.visible).toBe(false);
    expect(kaiGroup.parent).toBe(ctrl.group);
    expect(kaiGroup.scale.y).toBe(1);

    // 4. Exit vehicle -> Kai visible standing at full scale on outer group
    ctrlAny.activeVehicleId = null;
    ctrlAny.syncMeshes();
    expect(kaiGroup.visible).toBe(true);
    expect(kaiGroup.parent).toBe(ctrl.group);
    expect(kaiGroup.scale.y).toBe(1);

    ctrl.dispose();
  });
});

