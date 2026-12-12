import { describe, expect, it } from 'vitest';
import rawMarinaMap from '../data/marinaMap.json';
import { validateMapJson } from '../mapLoader';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import type { MadrasBuildingTypology } from '../types';
import {
  computeStreamedChunks,
  createChunkStreamDiffScratch,
} from '../world/chunkStreamer';
import { generateExpandedMadrasCity } from '../world/cityGenerator';
import {
  COOUM_CANAL,
  ELEVATED_DECKS,
  getBaseTerrainHeight,
  getElevatedDeckHeight,
  getGroundHeight,
  getGroundHeightMeters,
  getGroundNormal,
  getGroundPitchRoll,
  getTerrainSurfaceKind,
  isOnBridgeOrFlyover,
} from '../world/terrainHeight';
import {
  CHUNK_SIZE_METERS,
  CHUNK_SIZE_WU,
  chunkKeyAtWorldPos,
  chunkKeyFromCoord,
  CORE_CITY_BOUNDS,
  EXPANDED_BAY_EAST_X,
  EXPANDED_SEA_START_Y,
  EXPANDED_WORLD_HEIGHT,
  EXPANDED_WORLD_WIDTH,
  isInsideCoreCityBounds,
  LEGACY_OFFSET_X,
  LEGACY_OFFSET_Y,
  legacyToWorldX,
  legacyToWorldY,
  migrateLegacyPoint,
  migrateMarinaMapData,
  parseChunkKey,
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Y,
  worldToChunkCoord,
  worldToLegacyX,
  worldToLegacyY,
  WU_PER_METER,
} from '../world/worldCoords';
import {
  CORE_BUILDINGS,
  CORE_ROADS,
  MARINA_BEACH_SLICE,
  MARINA_MAP,
  PROCEDURAL_BUILDINGS,
  PROCEDURAL_ROADS,
  PROCEDURAL_TYPOLOGY_COUNTS,
  ROADS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';

describe('Stage 1 — World Scale, Coordinate Migration & Chunk Grid', () => {
  it('expands playable world to >= 1.5 km x 1.5 km divided into 6x6 chunks of 256 m', () => {
    const widthMeters = EXPANDED_WORLD_WIDTH / WU_PER_METER;
    const heightMeters = EXPANDED_WORLD_HEIGHT / WU_PER_METER;
    expect(CHUNK_SIZE_METERS).toBe(256);
    expect(CHUNK_SIZE_WU).toBeCloseTo(256 * 13.5, 5);
    expect(WORLD_CHUNKS_X).toBe(6);
    expect(WORLD_CHUNKS_Y).toBe(6);
    expect(widthMeters).toBeGreaterThanOrEqual(1500);
    expect(heightMeters).toBeGreaterThanOrEqual(1500);
    expect(WORLD_WIDTH).toBe(EXPANDED_WORLD_WIDTH);
    expect(WORLD_HEIGHT).toBe(EXPANDED_WORLD_HEIGHT);
  });

  it('legacyToWorld and worldToLegacy form an exact invertible translation', () => {
    const samples = [
      { x: 0, y: 0 },
      { x: 2960, y: 1260 },
      { x: 4860, y: 3320 },
      { x: 1400, y: 2480 },
    ];
    for (const s of samples) {
      const wx = legacyToWorldX(s.x);
      const wy = legacyToWorldY(s.y);
      expect(wx).toBe(s.x + LEGACY_OFFSET_X);
      expect(wy).toBe(s.y + LEGACY_OFFSET_Y);
      expect(worldToLegacyX(wx)).toBe(s.x);
      expect(worldToLegacyY(wy)).toBe(s.y);
      expect(migrateLegacyPoint(s.x, s.y)).toEqual({ x: wx, y: wy });
    }
  });

  it('clamps worldToChunkCoord cleanly and parses chunk keys round-trip', () => {
    const scratch = { cx: -1, cy: -1 };
    const neg = worldToChunkCoord(-500, -100, scratch);
    expect(neg).toBe(scratch);
    expect(neg).toEqual({ cx: 0, cy: 0 });

    const hi = worldToChunkCoord(EXPANDED_WORLD_WIDTH + 999, EXPANDED_WORLD_HEIGHT + 999, scratch);
    expect(hi).toEqual({ cx: WORLD_CHUNKS_X - 1, cy: WORLD_CHUNKS_Y - 1 });

    const key = chunkKeyAtWorldPos(CHUNK_SIZE_WU * 2.5, CHUNK_SIZE_WU * 4.2);
    expect(key).toBe('2,4');
    expect(chunkKeyFromCoord(2, 4)).toBe('2,4');
    expect(parseChunkKey(key)).toEqual({ cx: 2, cy: 4 });
    expect(parseChunkKey('invalid')).toEqual({ cx: 0, cy: 0 });
  });

  it('migrateMarinaMapData preserves all 6 core landmarks and is idempotent', () => {
    const legacy = validateMapJson(rawMarinaMap);
    const migrated = migrateMarinaMapData(legacy);
    const migratedAgain = migrateMarinaMapData(migrated);

    expect(migratedAgain).toBe(migrated);
    expect(migrated.width).toBe(EXPANDED_WORLD_WIDTH);
    expect(migrated.height).toBe(EXPANDED_WORLD_HEIGHT);
    expect(migrated.landmarks.length).toBe(legacy.landmarks.length);

    const landmarkIds = new Set(MARINA_MAP.landmarks.map((lm) => lm.id));
    for (const expectedId of [
      'lighthouse',
      'sundari_dock',
      'regal_cinema',
      'commissioner_villa',
      'zafar_fort',
      'gears_garage',
    ]) {
      expect(landmarkIds.has(expectedId)).toBe(true);
    }

    expect(
      isInsideCoreCityBounds(
        (CORE_CITY_BOUNDS.minX + CORE_CITY_BOUNDS.maxX) * 0.5,
        (CORE_CITY_BOUNDS.minY + CORE_CITY_BOUNDS.maxY) * 0.5
      )
    ).toBe(true);
    expect(isInsideCoreCityBounds(500, 500)).toBe(false);
  });
});

describe('Stage 1 — Shared Terrain Heightfield, Normals & Elevated Bridge/Flyover Decks', () => {
  it('evaluates deterministic terrain elevation across NW hills, urban terrace, Marina Beach slope, seabed, and Cooum Canal', () => {
    const hillH = getBaseTerrainHeight(1600, 1600);
    const urbanH = getBaseTerrainHeight(9000, 9000);
    const promenadeH = getBaseTerrainHeight(EXPANDED_BAY_EAST_X - 380, 12000);
    const beachMidH = getBaseTerrainHeight(EXPANDED_BAY_EAST_X - 150, 12000);
    const offshoreH = getBaseTerrainHeight(EXPANDED_BAY_EAST_X + 260, 12000);
    const canalH = getBaseTerrainHeight(4000, COOUM_CANAL.centerY);

    expect(hillH).toBe(getBaseTerrainHeight(1600, 1600));
    expect(hillH).toBeGreaterThan(urbanH);
    expect(promenadeH).toBeGreaterThan(beachMidH);
    expect(beachMidH).toBeGreaterThan(offshoreH);
    expect(offshoreH).toBeLessThan(-2);
    expect(canalH).toBeLessThan(0);
    expect(getGroundHeightMeters(1600, 1600)).toBeCloseTo(
      getGroundHeight(1600, 1600) / WU_PER_METER,
      6
    );
  });

  it('elevates Anna Flyover and Cooum Canal Bridge smoothly above base terrain', () => {
    const anna = ELEVATED_DECKS.find((d) => d.id === 'anna_flyover');
    const cooum = ELEVATED_DECKS.find((d) => d.id === 'cooum_canal_bridge');
    expect(anna).toBeDefined();
    expect(cooum).toBeDefined();

    for (const deck of [anna!, cooum!]) {
      const midX = deck.x + deck.w * 0.5;
      const midY = deck.y + deck.h * 0.5;
      const baseH = getBaseTerrainHeight(midX, midY);
      const deckH = getElevatedDeckHeight(midX, midY);

      expect(deckH).not.toBeNull();
      expect(isOnBridgeOrFlyover(midX, midY)).toBe(true);
      expect(getGroundHeight(midX, midY)).toBeCloseTo(deckH!, 5);
      expect(deckH!).toBeGreaterThan(baseH + 35);

      // Start of ramp blends smoothly from base terrain
      const rampStartX = deck.orientation === 'h' ? deck.x + 1 : midX;
      const rampStartY = deck.orientation === 'h' ? midY : deck.y + 1;
      const startH = getGroundHeight(rampStartX, rampStartY);
      expect(Math.abs(startH - getBaseTerrainHeight(rampStartX, rampStartY))).toBeLessThan(2);
    }

    expect(isOnBridgeOrFlyover(1600, 1600)).toBe(false);
  });

  it('computes unit surface normals and bounded slope-aware vehicle pitch/roll with zero-GC scratch reuse', () => {
    const normalOut = { nx: 0, ny: 0, nz: 0 };
    const n = getGroundNormal(EXPANDED_BAY_EAST_X - 180, 12000, normalOut);
    expect(n).toBe(normalOut);
    expect(Math.hypot(n.nx, n.ny, n.nz)).toBeCloseTo(1, 5);
    expect(n.ny).toBeGreaterThan(0.8);
    // Beach slopes down toward +X (Bay of Bengal), so normal tilts slightly +X
    expect(n.nx).toBeGreaterThan(0);

    // Climbing the Anna Flyover approach ramp heading East (+X) should produce positive pitch (nose UP)
    const anna = ELEVATED_DECKS.find((d) => d.id === 'anna_flyover')!;
    const prOut = { pitch: 0, roll: 0 };
    const climb = getGroundPitchRoll(
      anna.x + anna.rampLength * 0.45,
      anna.y + anna.h * 0.5,
      0, // heading East (+X)
      prOut
    );
    expect(climb).toBe(prOut);
    expect(climb.pitch).toBeGreaterThan(0.03);
    expect(Math.abs(climb.pitch)).toBeLessThanOrEqual(0.35);
    expect(Math.abs(climb.roll)).toBeLessThanOrEqual(0.35);

    // Descending the same ramp heading West (-X) should produce negative pitch (nose DOWN)
    const descend = getGroundPitchRoll(
      anna.x + anna.rampLength * 0.45,
      anna.y + anna.h * 0.5,
      Math.PI,
      prOut
    );
    expect(descend.pitch).toBeLessThan(-0.03);
  });

  it('classifies all 7 terrain surface kinds across the map', () => {
    expect(getTerrainSurfaceKind(EXPANDED_BAY_EAST_X + 120, 12000)).toBe('water');
    expect(getTerrainSurfaceKind(4000, COOUM_CANAL.centerY)).toBe('canal');
    expect(getTerrainSurfaceKind(LEGACY_OFFSET_X + 1200, EXPANDED_SEA_START_Y - 120)).toBe(
      'harbour'
    );
    expect(getTerrainSurfaceKind(EXPANDED_BAY_EAST_X - 140, 11000)).toBe('sand');
    expect(getTerrainSurfaceKind(EXPANDED_BAY_EAST_X - 360, 11000)).toBe('promenade');
    expect(getTerrainSurfaceKind(1600, 1600)).toBe('hill_grass');
    expect(getTerrainSurfaceKind(9000, 9000)).toBe('urban');
  });
});

describe('Stage 1 — Deterministic 1987 Madras City Generator & Marina Beach Vertical Slice', () => {
  it('is 100% deterministic across repeated generation runs', () => {
    const runA = generateExpandedMadrasCity(CORE_ROADS, CORE_BUILDINGS);
    const runB = generateExpandedMadrasCity(CORE_ROADS, CORE_BUILDINGS);

    expect(runA.roads.length).toBe(runB.roads.length);
    expect(runA.buildings.length).toBe(runB.buildings.length);
    expect(runA.streetLamps.length).toBe(runB.streetLamps.length);
    expect(runA.palmTrees.length).toBe(runB.palmTrees.length);
    expect(runA.typologyCounts).toEqual(runB.typologyCounts);
    expect(runA.buildings[0]).toEqual(runB.buildings[0]);
    expect(runA.buildings[runA.buildings.length - 1]).toEqual(
      runB.buildings[runB.buildings.length - 1]
    );
    expect(runA.marinaBeachSlice.vendorStalls).toEqual(runB.marinaBeachSlice.vendorStalls);
  });

  it('produces zero building-road overlaps for every generated building against all roads', () => {
    expect(PROCEDURAL_BUILDINGS.length).toBeGreaterThan(200);
    expect(PROCEDURAL_ROADS.length).toBeGreaterThan(30);

    let overlaps = 0;
    for (let i = 0; i < PROCEDURAL_BUILDINGS.length; i++) {
      const b = PROCEDURAL_BUILDINGS[i];
      for (let j = 0; j < ROADS.length; j++) {
        const r = ROADS[j];
        if (b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y) {
          overlaps++;
        }
      }
    }
    expect(overlaps).toBe(0);
  });

  it('populates all 8 1987 Madras building typologies and full road hierarchy', () => {
    const typologies: MadrasBuildingTypology[] = [
      'shophouse',
      'indo_saracenic',
      'apartment',
      'warehouse',
      'temple_gopuram',
      'cinema_hall',
      'slum_hut',
      'tea_stall',
    ];
    for (const t of typologies) {
      expect(PROCEDURAL_TYPOLOGY_COUNTS[t]).toBeGreaterThan(0);
    }

    const roadClasses = new Set(ROADS.map((r) => r.roadClass));
    expect(roadClasses.has('arterial')).toBe(true);
    expect(roadClasses.has('collector')).toBe(true);
    expect(roadClasses.has('alley')).toBe(true);
    expect(roadClasses.has('flyover')).toBe(true);
    expect(roadClasses.has('bridge')).toBe(true);
  });

  it('delivers the finished Marina Beach Vertical Slice with statues, stalls, kattumarams, and promenade', () => {
    const monumentStyles = new Set(MARINA_BEACH_SLICE.monuments.map((m) => m.style));
    expect(monumentStyles.has('kannagi')).toBe(true);
    expect(monumentStyles.has('gandhi')).toBe(true);
    expect(monumentStyles.has('triumph_labour')).toBe(true);
    expect(MARINA_BEACH_SLICE.vendorStalls.length).toBeGreaterThanOrEqual(12);
    expect(MARINA_BEACH_SLICE.fishingBoats.length).toBeGreaterThanOrEqual(10);
    expect(MARINA_BEACH_SLICE.promenadeSegments.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Stage 1 — 256 m Chunk Residency Hysteresis & Quality Tier Presets', () => {
  it('loads expected neighborhoods, clamps to 6x6 world bounds, and obeys hysteresis without thrashing', () => {
    const loaded = new Set<string>();
    const scratch = createChunkStreamDiffScratch();

    // Focus at center of chunk (2, 2) with loadRadius=1, unloadRadius=2 -> 3x3 = 9 chunks
    const d1 = computeStreamedChunks(
      CHUNK_SIZE_WU * 2.5,
      CHUNK_SIZE_WU * 2.5,
      1,
      2,
      loaded,
      scratch
    );
    expect(d1).toBe(scratch);
    expect(d1.centerCx).toBe(2);
    expect(d1.centerCy).toBe(2);
    expect(d1.toLoad.length).toBe(9);
    expect(d1.toUnload.length).toBe(0);
    for (const k of d1.toLoad) loaded.add(k);

    // Move 1 chunk East to (3, 2): loads 3 new chunks (cx=4), unloads 0 thanks to unloadRadius=2 hysteresis!
    const d2 = computeStreamedChunks(
      CHUNK_SIZE_WU * 3.5,
      CHUNK_SIZE_WU * 2.5,
      1,
      2,
      loaded,
      scratch
    );
    expect(d2.toLoad.length).toBe(3);
    expect(d2.toUnload.length).toBe(0);
    for (const k of d2.toLoad) loaded.add(k);

    // Move another chunk East to (4, 2): chunks at cx=1 are now Chebyshev distance 3 > unloadRadius(2) -> unloaded!
    const d3 = computeStreamedChunks(
      CHUNK_SIZE_WU * 4.5,
      CHUNK_SIZE_WU * 2.5,
      1,
      2,
      loaded,
      scratch
    );
    expect(d3.toUnload.length).toBe(3);
    expect(d3.toUnload.every((k) => parseChunkKey(k).cx === 1)).toBe(true);
    for (const k of d3.toUnload) loaded.delete(k);
    for (const k of d3.toLoad) loaded.add(k);

    // Every loaded key remains strictly inside [0..5] x [0..5]
    for (const k of loaded) {
      const { cx, cy } = parseChunkKey(k);
      expect(cx).toBeGreaterThanOrEqual(0);
      expect(cx).toBeLessThan(WORLD_CHUNKS_X);
      expect(cy).toBeGreaterThanOrEqual(0);
      expect(cy).toBeLessThan(WORLD_CHUNKS_Y);
    }
  });

  it('keeps Low and Software-GL lightweight while scaling chunk radius and terrain tessellation across presets', () => {
    const low = QUALITY_PRESET_SPECS.low;
    const med = QUALITY_PRESET_SPECS.medium;
    const high = QUALITY_PRESET_SPECS.high;
    const ultra = QUALITY_PRESET_SPECS.ultra;
    const soft = resolveQualityPreset('ultra', true);

    expect(low.chunkLoadRadius).toBe(1);
    expect(low.terrainSegmentsPerChunk).toBe(10);
    expect(low.slopePitchRollEnabled).toBe(false);

    expect(soft.chunkLoadRadius).toBe(1);
    expect(soft.terrainSegmentsPerChunk).toBe(10);
    expect(soft.slopePitchRollEnabled).toBe(false);

    expect(med.slopePitchRollEnabled).toBe(true);
    expect(high.chunkLoadRadius).toBeGreaterThan(low.chunkLoadRadius);
    expect(ultra.chunkLoadRadius).toBeGreaterThanOrEqual(high.chunkLoadRadius);
    expect(ultra.terrainSegmentsPerChunk).toBeGreaterThan(high.terrainSegmentsPerChunk);
  });
});
